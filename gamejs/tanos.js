// DOM 요소들
const video = document.getElementById("video");
const canvas = document.getElementById("canvas");
const ctx = canvas.getContext("2d");

// MediaPipe 변수
let hands = null;
let faceMesh = null;
let camera = null;
let lastFaceLandmarks = null;

// 건틀렛 이미지 (팔·손에 맞춰 오버레이)
const gauntletImg = new Image();
gauntletImg.src = "../image/건틀렛1.webp";
let gauntletLoaded = false;
gauntletImg.onload = () => { gauntletLoaded = true; };

// 타노스 얼굴 이미지 (얼굴 위 오버레이)
const thanosFaceImg = new Image();
thanosFaceImg.src = "../image/타노스얼굴1.png";
let thanosFaceLoaded = false;
thanosFaceImg.onload = () => { thanosFaceLoaded = true; };

// 건틀렛 위치 보정 (아래로 내리기)
const GAUNTLET_OFFSET_Y = 200;
// 건틀렛 크기 보정 (1보다 크면 더 크게)
const GAUNTLET_SIZE_SCALE = 1.35;

// 오른손으로 1~6 이미지 집기
let grabbedImageIndex = null;
let grabbedClone = null;
const leftImages = () => document.querySelectorAll('.screen-left-images img');
const wrapperEl = () => document.querySelector('.game-wrapper');
const grabbedLayer = () => document.querySelector('.grabbed-image-layer');

// 캔버스 크기 설정
canvas.width = 1200;
canvas.height = 800;

// 랜드마크를 캔버스 그리기 좌표로 (미러: 비디오 왼쪽이 화면 오른쪽)
function toCanvas(x, y) {
    return {
        x: x * canvas.width,
        y: y * canvas.height
    };
}

// 두 점 거리
function dist(a, b) {
    return Math.hypot(b.x - a.x, b.y - a.y);
}

// 검지 끝(8)과 엄지 끝(4) 거리 (정규화 0~1)
function getPinchDistance(landmarks) {
    if (!landmarks || landmarks.length < 21) return 1;
    const indexTip = landmarks[8];
    const thumbTip = landmarks[4];
    return Math.hypot(indexTip.x - thumbTip.x, indexTip.y - thumbTip.y);
}

// 닿으면 집기 (엄지·검지 가까우면 true)
const PINCH_GRAB_THRESHOLD = 0.065;
// 떼면 놓기 (엄지·검지 멀어지면 true) — 여유 두어서 따라오다가 안 없어지게
const PINCH_RELEASE_THRESHOLD = 0.12;

function isPinchGrab(landmarks) {
    return getPinchDistance(landmarks) < PINCH_GRAB_THRESHOLD;
}

function isPinchRelease(landmarks) {
    return getPinchDistance(landmarks) > PINCH_RELEASE_THRESHOLD;
}

// 오른손 위치를 wrapper 기준 픽셀 좌표로 (검지 끝 기준)
function getRightHandPos(landmarks) {
    if (!landmarks || landmarks.length < 21) return null;
    const wrapper = wrapperEl();
    if (!wrapper) return null;
    const r = wrapper.getBoundingClientRect();
    const x = landmarks[8].x;
    const y = landmarks[8].y;
    return {
        x: r.left + (1 - x) * r.width,
        y: r.top + y * r.height
    };
}

// 손바닥 중심 기준 위치 (잡은 이미지가 손을 부드럽게 따라가도록)
function getHandFollowPos(landmarks) {
    if (!landmarks || landmarks.length < 21) return null;
    const wrapper = wrapperEl();
    if (!wrapper) return null;
    const r = wrapper.getBoundingClientRect();
    const cx = (landmarks[0].x + landmarks[5].x + landmarks[9].x + landmarks[13].x + landmarks[17].x) / 5;
    const cy = (landmarks[0].y + landmarks[5].y + landmarks[9].y + landmarks[13].y + landmarks[17].y) / 5;
    return {
        x: r.left + (1 - cx) * r.width,
        y: r.top + cy * r.height
    };
}

// 손 위치가 이미지 영역 안인지
function isOverImage(handPos, imgEl) {
    if (!handPos || !imgEl) return false;
    const r = imgEl.getBoundingClientRect();
    return handPos.x >= r.left && handPos.x <= r.right && handPos.y >= r.top && handPos.y <= r.bottom;
}

// 이미지 잡기
function grabImage(index, handPos) {
    const imgs = leftImages();
    const img = imgs[index - 1];
    if (!img || !grabbedLayer()) return;
    grabbedImageIndex = index;
    img.style.visibility = 'hidden';
    const clone = img.cloneNode(true);
    clone.style.position = 'fixed';
    clone.style.left = (handPos.x - 40) + 'px';
    clone.style.top = (handPos.y - 40) + 'px';
    clone.style.margin = '0';
    clone.style.width = '80px';
    clone.style.height = 'auto';
    clone.style.zIndex = '9999';
    grabbedLayer().appendChild(clone);
    grabbedClone = clone;
}

// 이미지 놓기
function releaseImage() {
    if (grabbedImageIndex === null) return;
    const imgs = leftImages();
    const img = imgs[grabbedImageIndex - 1];
    if (img) img.style.visibility = '';
    if (grabbedClone && grabbedClone.parentNode) grabbedClone.parentNode.removeChild(grabbedClone);
    grabbedClone = null;
    grabbedImageIndex = null;
}

// 손·팔에 맞춰 건틀렛 그리기 (한 손)
function drawGauntlet(landmarks, handedness) {
    if (!gauntletLoaded || !landmarks || landmarks.length < 21) return;
    const wrist = toCanvas(landmarks[0].x, landmarks[0].y);
    const middleMcp = toCanvas(landmarks[9].x, landmarks[9].y);
    const middleTip = toCanvas(landmarks[12].x, landmarks[12].y);
    const indexMcp = toCanvas(landmarks[5].x, landmarks[5].y);
    const pinkyMcp = toCanvas(landmarks[17].x, landmarks[17].y);

    // 손목~손바닥(마디) 거리로 크기 계산 → 주먹 쥐어도 크기 유지
    const palmLength = dist(wrist, middleMcp);
    const palmWidth = dist(indexMcp, pinkyMcp);
    const imgW = gauntletImg.naturalWidth;
    const imgH = gauntletImg.naturalHeight;
    const scale = Math.max(palmLength * 2.2 / imgH, palmWidth * 1.8 / imgW) * GAUNTLET_SIZE_SCALE;

    // 손목→손바닥 방향에 맞춰 세로로 서도록 각도 (이미지 위쪽이 손가락 방향)
    const angle = Math.atan2(
        middleMcp.x - wrist.x,
        wrist.y - middleMcp.y
    );

    ctx.save();
    ctx.translate(wrist.x, wrist.y + GAUNTLET_OFFSET_Y);
    ctx.rotate(angle);
    if (handedness === "Left") ctx.scale(-1, 1);
    ctx.drawImage(
        gauntletImg,
        -imgW * scale / 2, -imgH * scale,
        imgW * scale, imgH * scale
    );
    ctx.restore();
}

// 얼굴 bbox용 랜드마크 인덱스 (MediaPipe: 코끝, 이마/코 위, 턱, 왼쪽 볼, 오른쪽 볼)
const FACE_BOX_LANDMARKS = [4, 10, 152, 234, 454];
// 타노스 얼굴 위치 보정 (화면 기준 오른쪽+: 양수, 왼쪽: 음수)
const THANOS_FACE_OFFSET_X = 0;

// 얼굴 랜드마크로 bbox 계산 후 타노스 얼굴 이미지 그리기 (ctx는 이미 거울 모드)
// 비디오도 scaleX(-1) 거울이므로, 캔버스 좌표를 비디오 화면 위치에 맞춤
function drawThanosFace() {
    if (!thanosFaceLoaded || !thanosFaceImg.naturalWidth || !lastFaceLandmarks || lastFaceLandmarks.length < 460) return;
    const w = canvas.width;
    const h = canvas.height;
    let minX = 1, maxX = 0, minY = 1, maxY = 0;
    for (const i of FACE_BOX_LANDMARKS) {
        const p = lastFaceLandmarks[i];
        if (!p) continue;
        minX = Math.min(minX, p.x);
        maxX = Math.max(maxX, p.x);
        minY = Math.min(minY, p.y);
        maxY = Math.max(maxY, p.y);
    }
    const faceW = maxX - minX;
    const faceH = maxY - minY;
    if (faceW <= 0 || faceH <= 0) return;
    const pad = 0.2;
    const boxW = faceW * (1 + pad * 2);
    const boxH = faceH * (1 + pad * 2);
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    const nw = thanosFaceImg.naturalWidth;
    const nh = thanosFaceImg.naturalHeight;
    const scale = Math.max(boxW * w / nw, boxH * h / nh);
    const width = nw * scale;
    const height = nh * scale;
    // 거울 모드: 비디오의 (cx,cy)가 화면에서 (1-cx)*w에 보이므로, 캔버스 좌표는 center = cx*w
    const left = cx * w - width / 2 + THANOS_FACE_OFFSET_X;
    const top = cy * h - height / 2;
    // 거울에 맞춰 같은 방향으로 그리기 (양수 width)
    ctx.drawImage(thanosFaceImg, 0, 0, nw, nh, left, top, width, height);
}

// MediaPipe 초기화
async function initializeMediaPipe() {
    try {
        console.log('MediaPipe 초기화 시작...');

        faceMesh = new FaceMesh({
            locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/face_mesh/${file}`,
        });
        faceMesh.setOptions({
            maxNumFaces: 1,
            refineLandmarks: true,
            minDetectionConfidence: 0.5,
            minTrackingConfidence: 0.5,
        });
        faceMesh.onResults((results) => {
            lastFaceLandmarks = results.multiFaceLandmarks?.[0] || null;
        });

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
            const wrapper = wrapperEl();
            const handednessList = results.multiHandedness || [];
            let rightHandLandmarks = null;
            let leftHandLandmarks = null;

            ctx.save();
            ctx.clearRect(0, 0, canvas.width, canvas.height);
            ctx.translate(canvas.width, 0);
            ctx.scale(-1, 1);

            if (results.multiHandLandmarks && results.multiHandLandmarks.length) {
                for (let i = 0; i < results.multiHandLandmarks.length; i++) {
                    const handedness = (handednessList[i] && handednessList[i].label) ? handednessList[i].label : "Right";
                    if (handedness === "Right") {
                        rightHandLandmarks = results.multiHandLandmarks[i];
                        drawConnectors(ctx, results.multiHandLandmarks[i], HAND_CONNECTIONS, { color: '#7c3aed', lineWidth: 2 });
                        drawLandmarks(ctx, results.multiHandLandmarks[i], { color: '#7c3aed', radius: 3 });
                    } else {
                        leftHandLandmarks = results.multiHandLandmarks[i];
                        drawGauntlet(results.multiHandLandmarks[i], handedness);
                    }
                }
            }

            if (thanosFaceLoaded) drawThanosFace();

            ctx.restore();

            // 오른손(화면 왼쪽 손 = MediaPipe 라벨 "Left")으로 1~6 이미지 집기/놓기
            const grabHand = leftHandLandmarks || rightHandLandmarks;
            if (grabbedImageIndex !== null && grabHand && isPinchRelease(grabHand)) {
                releaseImage();
            }
            if (grabbedImageIndex !== null && grabHand) {
                const followPos = getHandFollowPos(grabHand);
                if (grabbedClone && followPos) {
                    grabbedClone.style.left = (followPos.x - 40) + 'px';
                    grabbedClone.style.top = (followPos.y - 40) + 'px';
                }
            }
            if (grabHand && wrapper) {
                const handPos = getRightHandPos(grabHand);
                const isGrabbing = isPinchGrab(grabHand);

                if (grabbedImageIndex === null && isGrabbing && handPos) {
                    const imgs = leftImages();
                    for (let j = 0; j < imgs.length; j++) {
                        if (isOverImage(handPos, imgs[j])) {
                            grabImage(j + 1, handPos);
                            break;
                        }
                    }
                }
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
                if (faceMesh) await faceMesh.send({ image: video });
                if (hands) await hands.send({ image: video });
            },
            width: 1200,
            height: 800
        });

        await camera.start();
        console.log('✅ 카메라 시작 완료!');
    } catch (error) {
        console.error('❌ 카메라 시작 실패:', error);
        let errorMsg = '카메라 오류: ';
        if (error.name === 'NotAllowedError') errorMsg += '카메라 권한이 거부되었습니다.';
        else if (error.name === 'NotFoundError') errorMsg += '카메라를 찾을 수 없습니다.';
        else if (error.name === 'NotReadableError') errorMsg += '카메라가 다른 프로그램에서 사용 중입니다.';
        else errorMsg += error.message || '알 수 없는 오류가 발생했습니다.';
        showError(errorMsg);
    }
}

function showError(message) {
    const error = document.createElement('div');
    error.className = 'error';
    error.textContent = message;
    document.querySelector('.game-wrapper').appendChild(error);
}

startCamera();
