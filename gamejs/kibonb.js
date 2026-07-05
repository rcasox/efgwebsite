// DOM 요소들
const video = document.getElementById("video");
const canvas = document.getElementById("canvas");
const ctx = canvas.getContext("2d");

// MediaPipe 변수 (Pose = 몸전체)
let pose = null;
let camera = null;

// 캔버스 크기 설정
canvas.width = 1200;
canvas.height = 800;

/** 몸만 연결 (얼굴 0~10 제외) */
function getBodyConnections() {
    return (typeof POSE_CONNECTIONS !== 'undefined' && POSE_CONNECTIONS)
        ? POSE_CONNECTIONS.filter(([a, b]) => a >= 11 && b >= 11)
        : [];
}

/** 몸 랜드마크만 그리기 (11~32) */
function drawBodyLandmarks(ctx, landmarks, style) {
    if (!landmarks) return;
    for (let i = 11; i <= 32; i++) {
        if (!landmarks[i]) continue;
        const x = landmarks[i].x * ctx.canvas.width;
        const y = landmarks[i].y * ctx.canvas.height;
        ctx.fillStyle = style?.color || '#00fff2';
        ctx.beginPath();
        ctx.arc(x, y, style?.radius ?? 3, 0, Math.PI * 2);
        ctx.fill();
    }
}

// MediaPipe 초기화 (Pose)
async function initializeMediaPipe() {
    try {
        console.log('MediaPipe Pose 초기화 시작...');
        
        pose = new Pose({
            locateFile: (file) => {
                return `https://cdn.jsdelivr.net/npm/@mediapipe/pose/${file}`;
            }
        });
        
        pose.setOptions({
            modelComplexity: 1,
            smoothLandmarks: true,
            minDetectionConfidence: 0.7,
            minTrackingConfidence: 0.7,
        });
        
        pose.onResults((results) => {
            ctx.save();
            ctx.clearRect(0, 0, canvas.width, canvas.height);
            
            ctx.scale(-1, 1);
            ctx.translate(-canvas.width, 0);
            
            if (results.poseLandmarks) {
                const bodyConn = getBodyConnections();
                if (bodyConn.length) drawConnectors(ctx, results.poseLandmarks, bodyConn, {
                    color: '#00fff2',
                    lineWidth: 2
                });
                drawBodyLandmarks(ctx, results.poseLandmarks, { color: '#00fff2', radius: 3 });
            }
            ctx.restore();
        });
        
        console.log('✅ MediaPipe Pose 초기화 완료!');
        return true;
    } catch (error) {
        console.error('❌ MediaPipe Pose 초기화 실패:', error);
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

        if (!pose) {
            const success = await initializeMediaPipe();
            if (!success) {
                showError('MediaPipe Pose 초기화에 실패했습니다.');
                return;
            }
        }
        
        camera = new Camera(video, {
            onFrame: async () => {
                if (pose) {
                    await pose.send({ image: video });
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
