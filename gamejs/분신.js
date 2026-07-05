// DOM 요소들
const video = document.getElementById("video");
const canvas = document.getElementById("canvas");
const ctx = canvas.getContext("2d");

// MediaPipe 변수
let hands = null;
let camera = null;

// 캔버스 크기 설정
canvas.width = 1200;
canvas.height = 800;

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
            // 캔버스 클리어
            ctx.save();
            ctx.clearRect(0, 0, canvas.width, canvas.height);
            
            // 손 랜드마크 그리기 (비디오와 동일한 좌표계로 변환)
            ctx.scale(-1, 1);
            ctx.translate(-canvas.width, 0);
            
            if (results.multiHandLandmarks) {
                for (const landmarks of results.multiHandLandmarks) {
                    // 손 연결선 그리기
                    drawConnectors(ctx, landmarks, HAND_CONNECTIONS, { 
                        color: '#00fff2', 
                        lineWidth: 2 
                    });
                    // 손 랜드마크 점 그리기
                    drawLandmarks(ctx, landmarks, { 
                        color: '#00fff2', 
                        radius: 3 
                    });
                }
            }
            
            ctx.restore();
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
