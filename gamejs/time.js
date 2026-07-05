// DOM 요소들
const video = document.getElementById("video");
const canvas = document.getElementById("canvas");
const ctx = canvas.getContext("2d");

// MediaPipe 변수
let hands = null;
let camera = null;

// 주먹 감지 시 카메라 화면 일시 정지
let cameraFrozen = false;
let fistDetected = false;

// 한 번만 멈춤 발동 — true가 되면 이후엔 주먹을 쥐어도 다시 멈추지 않음
let effectActivated = false;

// 움직임 감지 후 반투명 트랜지션 (흑백 고정 화면 위에 실시간 반투명) — 시간 제한 없이 유지
let transitionMode = false;
let frozenFrameCanvas = null; // 멈춘 순간의 흑백 프레임 저장용

// ——— 멈춘 흑백 화면 투명도 (여기서 수정) ———
const FROZEN_OVERLAY = 0.12;   // 멈춘 순간 흑백 위 어두운 오버레이 (0=없음, 0.2=진함)
const FROZEN_LAYER_ALPHA = 1;  // 트랜지션 시 흑백 배경 불투명도 (1=완전 불투명, 0.7=70%)
const LIVE_VIDEO_ALPHA = 0.3;  // 고정: 전체 실시간 영상 (낮을수록 흑백이 잘 보임)
const LIVE_VIDEO_MOTION_ALPHA = 0.6; // 움직이는 부분만 추가로 더 불투명 (클수록 내가 잘 보임)

// 유체이탈 컨텐츠용 손 랜드마크 색 (은은한 영혼/유령 톤)
const HAND_LANDMARK_COLOR = '#c8d8f8'; // 연한 유령 블루
const HAND_CONNECTOR_COLOR = '#a8c0e8'; // 선은 조금 더 진하게

// 움직임 영역만 컬러로 쓰기 위한 보조 캔버스
const motionW = 240;  // 해상도 올리면 덜 깨져 보임 (120→240)
const motionH = 160;
let motionCanvas = null;
let tempVideoCanvas = null;
let tempMaskCanvas = null;

// 캔버스 크기 설정
canvas.width = 1200;
canvas.height = 800;

// 주먹(손 쥔 상태) 여부 판별 - 손가락이 완전히 접혀 있을 때만 주먹으로 간주
function isFist(landmarks) {
    if (!landmarks || landmarks.length < 21) return false;
    const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
    const wrist = landmarks[0];

    // 검지·중지·약지·새끼: 마디(MCP)와 손가락 끝(TIP) 인덱스
    const fingers = [
        { mcp: 5, tip: 8 },   // 검지
        { mcp: 9, tip: 12 },  // 중지
        { mcp: 13, tip: 16 }, // 약지
        { mcp: 17, tip: 20 }  // 새끼
    ];

    for (const f of fingers) {
        const tipToWrist = dist(landmarks[f.tip], wrist);
        const mcpToWrist = dist(landmarks[f.mcp], wrist);
        // 손가락이 완전히 접혀 있어야: 손가락 끝이 마디보다 손목에 더 가깝다
        if (tipToWrist >= mcpToWrist * 0.92) return false;
    }
    return true;
}

// 고정 프레임과 현재 프레임 비교 → 움직인 영역 마스크 생성 (움직이는 나만 더 불투명하게 쓰기 위함)
function buildMotionMask() {
    if (!motionCanvas) {
        motionCanvas = document.createElement('canvas');
        motionCanvas.width = motionW;
        motionCanvas.height = motionH;
        tempVideoCanvas = document.createElement('canvas');
        tempVideoCanvas.width = canvas.width;
        tempVideoCanvas.height = canvas.height;
        tempMaskCanvas = document.createElement('canvas');
        tempMaskCanvas.width = canvas.width;
        tempMaskCanvas.height = canvas.height;
    }
    const mCtx = motionCanvas.getContext('2d');
    const tCtx = tempVideoCanvas.getContext('2d');
    const maskCtx = tempMaskCanvas.getContext('2d');

    mCtx.drawImage(frozenFrameCanvas, 0, 0, motionW, motionH);
    const frozenData = mCtx.getImageData(0, 0, motionW, motionH);

    mCtx.save();
    mCtx.filter = 'grayscale(100%)';
    mCtx.scale(-1, 1);
    mCtx.translate(-motionW, 0);
    mCtx.drawImage(video, 0, 0, motionW, motionH);
    mCtx.restore();
    const currentData = mCtx.getImageData(0, 0, motionW, motionH);

    const thresh = 28;
    const maskData = mCtx.createImageData(motionW, motionH);
    for (let i = 0; i < motionW * motionH; i++) {
        const r = Math.abs(currentData.data[i * 4] - frozenData.data[i * 4]);
        const g = Math.abs(currentData.data[i * 4 + 1] - frozenData.data[i * 4 + 1]);
        const b = Math.abs(currentData.data[i * 4 + 2] - frozenData.data[i * 4 + 2]);
        const diff = (r + g + b) / 3;
        const v = diff > thresh ? 255 : 0;
        maskData.data[i * 4] = maskData.data[i * 4 + 1] = maskData.data[i * 4 + 2] = v;
        maskData.data[i * 4 + 3] = 255;
    }
    // 마스크 경계 부드럽게 (박스 블러 1회) → 깨짐 감소
    const r = 2;
    const tmp = new Uint8ClampedArray(maskData.data.length);
    for (let y = 0; y < motionH; y++) {
        for (let x = 0; x < motionW; x++) {
            let sum = 0, n = 0;
            for (let dy = -r; dy <= r; dy++) {
                for (let dx = -r; dx <= r; dx++) {
                    const nx = Math.max(0, Math.min(motionW - 1, x + dx));
                    const ny = Math.max(0, Math.min(motionH - 1, y + dy));
                    sum += maskData.data[(ny * motionW + nx) * 4];
                    n++;
                }
            }
            const i = (y * motionW + x) * 4;
            const v = Math.round(sum / n);
            tmp[i] = tmp[i + 1] = tmp[i + 2] = v;
            tmp[i + 3] = 255;
        }
    }
    maskData.data.set(tmp);
    mCtx.putImageData(maskData, 0, 0);

    maskCtx.clearRect(0, 0, canvas.width, canvas.height);
    maskCtx.imageSmoothingEnabled = true;
    maskCtx.imageSmoothingQuality = 'high';
    maskCtx.drawImage(motionCanvas, 0, 0, motionW, motionH, 0, 0, canvas.width, canvas.height);

    tCtx.save();
    tCtx.scale(-1, 1);
    tCtx.translate(-canvas.width, 0);
    tCtx.drawImage(video, 0, 0, canvas.width, canvas.height);
    tCtx.restore();

    const videoPixels = tCtx.getImageData(0, 0, canvas.width, canvas.height);
    const maskPixels = maskCtx.getImageData(0, 0, canvas.width, canvas.height);
    for (let i = 0; i < canvas.width * canvas.height; i++) {
        videoPixels.data[i * 4 + 3] = maskPixels.data[i * 4];
    }
    tCtx.putImageData(videoPixels, 0, 0);
}

// MediaPipe 초기화
async function initializeMediaPipe() {
    try {
        console.log('MediaPipe 초기화 시작...');
        
        hands = new Hands({
            locateFile: (file) => {
                return `https://cdn.jsdelivr.net/npm/@mediapipe/hands@0.4.1646424915/${file}`;
            }
        });
        
        hands.setOptions({
            maxNumHands: 2,
            modelComplexity: 1,
            minDetectionConfidence: 0.7,
            minTrackingConfidence: 0.7,
        });
        
        hands.onResults((results) => {
            // 주먹 감지: 한 손이라도 주먹이면 true
            fistDetected = false;
            if (results.multiHandLandmarks) {
                for (const lm of results.multiHandLandmarks) {
                    if (isFist(lm)) {
                        fistDetected = true;
                        break;
                    }
                }
            }

            // 주먹 쥔 상태에서 화면 고정: 이전 프레임 유지 (맨 처음 한 번만 적용)
            if (fistDetected && cameraFrozen) {
                return;
            }
            // 맨 처음 주먹 쥘 때만 멈춤 발동. 이미 한 번 발동됐으면 주먹 쥐어도 멈추지 않음
            if (fistDetected && !effectActivated) {
                effectActivated = true;
                cameraFrozen = true;
                // 현재 비디오 프레임을 캔버스에 그려서 고정 (미러링 + 흑백 필터)
                ctx.save();
                ctx.filter = 'grayscale(100%)';
                ctx.scale(-1, 1);
                ctx.translate(-canvas.width, 0);
                ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
                ctx.restore();
                // 멈춘 화면 위에 살짝 어두운 오버레이 (흑백 느낌 강화)
                ctx.fillStyle = 'rgba(0, 0, 0, ' + FROZEN_OVERLAY + ')';
                ctx.fillRect(0, 0, canvas.width, canvas.height);
            } else {
                if (cameraFrozen) {
                    // 주먹을 펼쳐서 멈춤 해제되는 순간 → 고정된 흑백 프레임 저장 후 트랜지션 시작
                    if (!frozenFrameCanvas) {
                        frozenFrameCanvas = document.createElement('canvas');
                        frozenFrameCanvas.width = canvas.width;
                        frozenFrameCanvas.height = canvas.height;
                    }
                    frozenFrameCanvas.getContext('2d').drawImage(canvas, 0, 0);
                    transitionMode = true;
                }
                cameraFrozen = false;
            }

            // 트랜지션 모드: 흑백은 LIVE_VIDEO_ALPHA(0.3)로 잘 보이게, 움직이는 나만 추가로 불투명
            if (transitionMode && frozenFrameCanvas) {
                ctx.save();
                ctx.globalAlpha = FROZEN_LAYER_ALPHA;
                ctx.drawImage(frozenFrameCanvas, 0, 0);
                ctx.restore();
                ctx.save();
                ctx.globalAlpha = LIVE_VIDEO_ALPHA;
                ctx.scale(-1, 1);
                ctx.translate(-canvas.width, 0);
                ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
                ctx.restore();
                buildMotionMask();
                ctx.save();
                ctx.globalAlpha = LIVE_VIDEO_MOTION_ALPHA;
                ctx.drawImage(tempVideoCanvas, 0, 0);
                ctx.restore();
                ctx.save();
                ctx.scale(-1, 1);
                ctx.translate(-canvas.width, 0);
                if (results.multiHandLandmarks) {
                    for (const landmarks of results.multiHandLandmarks) {
                        drawConnectors(ctx, landmarks, HAND_CONNECTIONS, { color: HAND_CONNECTOR_COLOR, lineWidth: 2 });
                        drawLandmarks(ctx, landmarks, { color: HAND_LANDMARK_COLOR, radius: 3 });
                    }
                }
                ctx.restore();
                return;
            }

            // 주먹이 아닐 때만 기존처럼 클리어 후 랜드마크만 그림 (비디오는 뒤쪽 레이어에 그대로 표시)
            if (!cameraFrozen) {
                ctx.save();
                ctx.clearRect(0, 0, canvas.width, canvas.height);
                ctx.scale(-1, 1);
                ctx.translate(-canvas.width, 0);

                if (results.multiHandLandmarks) {
                    for (const landmarks of results.multiHandLandmarks) {
                        drawConnectors(ctx, landmarks, HAND_CONNECTIONS, {
                            color: HAND_CONNECTOR_COLOR,
                            lineWidth: 2
                        });
                        drawLandmarks(ctx, landmarks, {
                            color: HAND_LANDMARK_COLOR,
                            radius: 3
                        });
                    }
                }
                ctx.restore();
            } else {
                // 고정된 화면 위에 랜드마크만 그리기
                ctx.save();
                ctx.scale(-1, 1);
                ctx.translate(-canvas.width, 0);
                if (results.multiHandLandmarks) {
                    for (const landmarks of results.multiHandLandmarks) {
                        drawConnectors(ctx, landmarks, HAND_CONNECTIONS, {
                            color: HAND_CONNECTOR_COLOR,
                            lineWidth: 2
                        });
                        drawLandmarks(ctx, landmarks, {
                            color: HAND_LANDMARK_COLOR,
                            radius: 3
                        });
                    }
                }
                ctx.restore();
            }
        });
        
        console.log('✅ MediaPipe 초기화 완료!');
        return true;
    } catch (error) {
        console.error('❌ MediaPipe 초기화 실패:', error);
        return false;
    }
}

// 카메라 시작
async function startCamera() {
    try {
        // 카메라 장치 확인
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
            showError('이 브라우저는 카메라를 지원하지 않습니다. Chrome, Edge, Firefox를 사용해주세요.');
            return;
        }

        if (!hands) {
            const success = await initializeMediaPipe();
            if (!success) {
                showError('MediaPipe 초기화에 실패했습니다.');
                return;
            }
        }
        
        camera = new Camera(video, {
            onFrame: async () => {
                if (hands) {
                    await hands.send({ image: video });
                }
            },
            width: 1200,
            height: 800
        });
        
        await camera.start();
        console.log('✅ 카메라 시작 완료!');
    } catch (error) {
        console.error('❌ 카메라 시작 실패:', error);
        let errorMsg = '카메라 오류: ';
        if (error.name === 'NotAllowedError') errorMsg += '카메라 권한이 거부되었습니다. 브라우저 주소창의 카메라 아이콘을 클릭하여 권한을 허용해주세요.';
        else if (error.name === 'NotFoundError') errorMsg += '카메라를 찾을 수 없습니다. 카메라가 연결되어 있는지 확인해주세요.';
        else if (error.name === 'NotReadableError') errorMsg += '카메라가 다른 프로그램에서 사용 중입니다.';
        else errorMsg += error.message || '알 수 없는 오류가 발생했습니다.';
        showError(errorMsg);
    }
}

// 에러 표시
function showError(message) {
    const error = document.createElement('div');
    error.className = 'error';
    error.textContent = message;
    document.querySelector('.game-wrapper').appendChild(error);
}

// 초기화
startCamera();
