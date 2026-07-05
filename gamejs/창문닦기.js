const video = document.getElementById("video");
const canvas = document.getElementById("canvas");
const ctx = canvas.getContext("2d");

// 캔버스 해상도 설정 (고화질)
canvas.width = 1280;
canvas.height = 720;
const scoreEl = document.getElementById("score");
const timerEl = document.getElementById("timer");
const retryBtn = document.getElementById("retryBtn");
const rankingBox = document.getElementById("ranking");

// 닦아내는 효과를 위한 마스크 캔버스
const maskCanvas = document.createElement('canvas');
maskCanvas.width = canvas.width;
maskCanvas.height = canvas.height;
const maskCtx = maskCanvas.getContext('2d');

// ✨ 추가된 부분: 픽셀 계산을 위한 보이지 않는 캔버스
const checkCanvas = document.createElement('canvas');
checkCanvas.width = canvas.width;
checkCanvas.height = canvas.height;
// willReadFrequently 옵션으로 픽셀 데이터 읽기 성능을 최적화합니다.
const checkCtx = checkCanvas.getContext('2d', { willReadFrequently: true });


// Firebase 설정 - v9 모듈 시스템 사용
let db = null;
let gameRef = null;

// Firebase 초기화
async function initFirebase() {
    try {
        const { db: firestoreDb, collection, doc } = await import("../FEGjs/firebase-config.js");
        db = firestoreDb;
        gameRef = collection(doc(db, "scoreboard", "reach_game"), "entries");
        console.log('Firebase 초기화 완료');
    } catch (error) {
        console.warn('Firebase 초기화 실패:', error);
    }
}

// Firebase 초기화 실행
initFirebase();

// 리소스
const cleanSound = new Audio("../mp3/창문 닦는소리.mp3");
cleanSound.volume = 0.6;

// 변수
let score = 0;
let smudges = [];
// let smudgePass = {}; // smudgePass는 더 이상 사용하지 않으므로 삭제
let timeLeft = 90; // 90초로 통일
let gameStartTime = null; // 게임 시작 시간

// ===== Timer & Game Flow Fix =====
let timerInterval = null;
let isGameRunning = false;

// 먼지 이미지 설정
let dustImage = new Image();
dustImage.src = '../image/dust.png'; // 먼지 이미지
let dustImageReady = false;
dustImage.onload = () => { dustImageReady = true; };
let lastHandPositions = {};

// 손 기능 분석 통계 추적
let handFunctionStats = {
  left: {
    frames: 0,              // 왼손 감지 프레임 수
    maxHeight: 0,           // 최대 높이 (Y 좌표, 낮을수록 위)
    minHeight: 1,           // 최소 높이
    avgHeight: 0,           // 평균 높이
    heightSum: 0,           // 높이 합계
    maxFingerExtension: 0,  // 최대 손가락 확장 거리
    avgFingerExtension: 0,  // 평균 손가락 확장 거리
    extensionSum: 0,        // 확장 거리 합계
    movementRange: 0        // 움직임 범위 (maxHeight - minHeight)
  },
  right: {
    frames: 0,
    maxHeight: 0,
    minHeight: 1,
    avgHeight: 0,
    heightSum: 0,
    maxFingerExtension: 0,
    avgFingerExtension: 0,
    extensionSum: 0,
    movementRange: 0
  }
};

// 손가락 확장 거리 계산 함수
function calculateFingerExtension(landmarks) {
  if (!landmarks || landmarks.length < 21) return 0;
  
  // 엄지와 검지 사이 거리
  const thumbTip = landmarks[4];
  const indexTip = landmarks[8];
  const distance1 = Math.sqrt(
    Math.pow(thumbTip.x - indexTip.x, 2) + 
    Math.pow(thumbTip.y - indexTip.y, 2)
  );
  
  // 검지와 중지 사이 거리
  const middleTip = landmarks[12];
  const distance2 = Math.sqrt(
    Math.pow(indexTip.x - middleTip.x, 2) + 
    Math.pow(indexTip.y - middleTip.y, 2)
  );
  
  // 평균 확장 거리
  return (distance1 + distance2) / 2;
}
let currentDifficulty = 'normal'; // 현재 난이도

// 난이도별 설정
const difficultySettings = {
    easy: {
        timeLimit: 90,        // 90초로 통일
        towelWidth: 60,       // 손수건 크기 1.5배 (40 → 60)
        towelHeight: 60,      // 손수건 크기 1.5배 (40 → 60)
        smudgeTargetWidth: 800, // 매우 큰 먼지 영역
        smudgeTargetHeight: 300, // 매우 큰 먼지 영역
        smudgeParts: 8,        // 적은 먼지 조각 (단순)
        smudgeRadius: 80,      // 큰 먼지 조각
        smudgeSpread: 300,     // 좁은 분산 (쉽게 닦임)
        brushSize: 60,        // 브러시 크기 1.5배 (40 → 60)
        scoreMultiplier: 1,
        clearThreshold: 0.1    // 10%만 닦으면 클리어
    },
    normal: {
        timeLimit: 30,         // 테스트용 30초로 통일
        towelWidth: 90,       // 손수건 크기 1.5배 (60 → 90)
        towelHeight: 67.5,    // 손수건 크기 1.5배 (45 → 67.5)
        smudgeTargetWidth: 550, // 중간 먼지 영역
        smudgeTargetHeight: 180, // 중간 먼지 영역
        smudgeParts: 15,       // 중간 먼지 조각
        smudgeRadius: 50,      // 중간 먼지 조각
        smudgeSpread: 500,     // 중간 분산
        brushSize: 112.5,     // 브러시 크기 1.5배 (75 → 112.5)
        scoreMultiplier: 1.5,
        clearThreshold: 0.05   // 5%만 닦으면 클리어
    },
    hard: {
        timeLimit: 30,         // 테스트용 30초로 통일
        towelWidth: 45,        // 손수건 크기 1.5배 (30 → 45)
        towelHeight: 33.75,    // 손수건 크기 1.5배 (22.5 → 33.75)
        smudgeTargetWidth: 350, // 작은 먼지 영역
        smudgeTargetHeight: 120, // 작은 먼지 영역
        smudgeParts: 25,       // 많은 먼지 조각 (복잡)
        smudgeRadius: 30,      // 작은 먼지 조각
        smudgeSpread: 700,     // 넓은 분산 (어려움)
        brushSize: 37.5,       // 브러시 크기 1.5배 (25 → 37.5)
        scoreMultiplier: 2,
        clearThreshold: 0.02   // 2%만 남아야 클리어 (매우 어려움)
    }
};

// URL 파라미터에서 난이도 읽기
const urlParams = new URLSearchParams(window.location.search);
const difficultyFromUrl = urlParams.get('difficulty');

// 난이도에 따른 설정 적용
let settings;
if (difficultyFromUrl && difficultySettings[difficultyFromUrl]) {
    settings = difficultySettings[difficultyFromUrl];
    console.log(`URL에서 받은 난이도: ${difficultyFromUrl}`);
} else {
    settings = difficultySettings.normal; // 기본값
    console.log('기본 난이도 사용: normal');
}

// ✨ 수정된 부분: 픽셀 수를 세는 도우미 함수
function countPixels(context) {
    const imageData = context.getImageData(0, 0, context.canvas.width, context.canvas.height);
    const data = imageData.data;
    let pixelCount = 0;
    // data 배열은 [R, G, B, A, R, G, B, A, ...] 형태로 구성됨
    // A(알파) 값만 확인하여 투명하지 않은 픽셀 수를 셈
    for (let i = 3; i < data.length; i += 4) {
        if (data[i] > 0) { // 알파 값이 0보다 크면 보이는 픽셀
            pixelCount++;
        }
    }
    return pixelCount;
}

// 얼룩 생성 (먼지의 초기 픽셀 수를 계산하여 저장)
function createSmudge() {
    const marginX = 50;   // 여백을 더 줄여서 화면 가장자리까지 활용
    const marginY = 80;   // 상하 여백은 약간 늘려서 안정감 확보
    
    const x = Math.random() * (canvas.width - marginX * 2) + marginX;
    const y = Math.random() * (canvas.height - marginY * 2) + marginY;

    const cloudParts = [];
    for (let i = 0; i < settings.smudgeParts; i++) {  // 난이도별 먼지 조각 수
        const radius = settings.smudgeRadius + Math.random() * 20;  // 난이도별 반지름 (변화폭 줄임)
        cloudParts.push({
            offsetX: (Math.random() - 0.5) * settings.smudgeSpread,  // 난이도별 분산 범위
            offsetY: (Math.random() - 0.5) * (settings.smudgeSpread * 0.3),  // 상하는 조금 줄여서 더 길쭉한 모양
            radius: radius
        });
    }
    
    const newSmudge = { x, y, cloudParts, initialPixelCount: 0 };

    // 1. 계산용 캔버스에 새로 만든 먼지를 그려서 초기 픽셀 수를 계산
    checkCtx.clearRect(0, 0, checkCanvas.width, checkCanvas.height);
    drawSingleSmudge(checkCtx, newSmudge); // 계산용 캔버스에 먼지 그리기
    newSmudge.initialPixelCount = countPixels(checkCtx); // 픽셀 수 계산하여 저장

    smudges.push(newSmudge);
    maskCtx.clearRect(0, 0, maskCanvas.width, maskCanvas.height);
}

// 가상의 손수건 그리기
function drawVirtualTowel(x, y) {
    ctx.save();
    // ... (내용 동일, 변경 없음)
    const towelWidth = settings.towelWidth;
    const towelHeight = settings.towelHeight;
    
    ctx.fillStyle = 'rgba(0, 0, 0, 0.15)';
    ctx.fillRect(x - towelWidth/2 + 3, y - towelHeight/2 + 3, towelWidth, towelHeight);
    
    const gradient = ctx.createLinearGradient(x - towelWidth/2, y - towelHeight/2, x + towelWidth/2, y + towelHeight/2);
    gradient.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
    gradient.addColorStop(1, 'rgba(230, 230, 230, 0.9)');
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.roundRect(x - towelWidth/2, y - towelHeight/2, towelWidth, towelHeight, 8);
    ctx.fill();
    
    ctx.strokeStyle = 'rgba(180, 180, 180, 0.9)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(x - towelWidth/2, y - towelHeight/2, towelWidth, towelHeight, 8);
    ctx.stroke();

    ctx.restore();
}

// ✨ 수정된 부분: 단일 먼지를 특정 컨텍스트에 그리는 함수
function drawSingleSmudge(targetCtx, smudge) {
    const x = targetCtx.canvas.width - smudge.x;
    const y = smudge.y;
    
    // 이미지가 로드되었으면 이미지 사용, 아니면 기존 방식 사용
    if (dustImageReady && dustImage.complete) {
        targetCtx.save();
        targetCtx.globalAlpha = 0.7;
        
        for (const part of smudge.cloudParts) {
            // 이미지를 원본 비율로 그리기
            targetCtx.save();
            targetCtx.translate(x + part.offsetX, y + part.offsetY);
            
            // 이미지 크기 조정
            const imageSize = part.radius * 2;
            targetCtx.drawImage(dustImage, -imageSize/2, -imageSize/2, imageSize, imageSize);
            targetCtx.restore();
        }
        targetCtx.restore();
    } else {
        // 기존 방식 (이미지가 로드되지 않았을 때)
        targetCtx.fillStyle = `rgba(64, 48, 32, 0.7)`;
        targetCtx.beginPath();
        for (const part of smudge.cloudParts) {
            // 완전한 원형으로 그리기 (arc 사용)
            targetCtx.moveTo(x + part.offsetX + part.radius, y + part.offsetY);
            targetCtx.arc(x + part.offsetX, y + part.offsetY, part.radius, 0, Math.PI * 2);
        }
        targetCtx.fill();
    }
}


// 메인 캔버스에 모든 먼지를 그리는 함수
function drawSmudges() {
    for (let s of smudges) {
        drawSingleSmudge(ctx, s);
    }
}

// 손으로 닦기 (픽셀 기반으로 클리어 여부 확인)
function checkCleaning(hands) {
    if (smudges.length === 0) return;

    const s = smudges[0];

    for (let handIndex = 0; handIndex < hands.length; handIndex++) {
        const hand = hands[handIndex];
        // 손끝(손가락 끝) 위치 계산 - 검지 끝 (landmark 8)
        const indexFingerTip = hand[8];
        const fingerTipX = indexFingerTip.x;
        const fingerTipY = indexFingerTip.y;
        
        const x = (1 - fingerTipX) * canvas.width;
        const y = fingerTipY * canvas.height;

        const towelLeft = x - settings.towelWidth / 2;
        const towelRight = x + settings.towelWidth / 2;
        const towelTop = y - settings.towelHeight / 2;
        const towelBottom = y + settings.towelHeight / 2;

        const smudgeLeft = s.x - settings.smudgeTargetWidth / 2;
        const smudgeRight = s.x + settings.smudgeTargetWidth / 2;
        const smudgeTop = s.y - settings.smudgeTargetHeight / 2;
        const smudgeBottom = s.y + settings.smudgeTargetHeight / 2;

        if (towelLeft < smudgeRight && towelRight > smudgeLeft && towelTop < smudgeBottom && towelBottom > smudgeTop) {
            const handId = `hand_${handIndex}`;
            const currentPos = { x, y };
            
            if (lastHandPositions[handId]) {
                const lastPos = lastHandPositions[handId];
                const distance = Math.sqrt(Math.pow(currentPos.x - lastPos.x, 2) + Math.pow(currentPos.y - lastPos.y, 2));
                
                if (distance > 5) {
                    const mirroredLastX = canvas.width - lastPos.x;
                    const mirroredCurrentX = canvas.width - currentPos.x;

                    maskCtx.beginPath();
                    maskCtx.moveTo(mirroredLastX, lastPos.y);
                    maskCtx.lineTo(mirroredCurrentX, currentPos.y);
                    maskCtx.strokeStyle = 'white';
                    maskCtx.lineWidth = settings.brushSize;  // 난이도별 브러시 크기
                    maskCtx.lineCap = 'round';
                    maskCtx.lineJoin = 'round';
                    maskCtx.stroke();
                    
                    if (Math.random() < 0.1) cleanSound.play(); // 소리는 간헐적으로 재생

                    // --- ✨ 수정된 부분: 픽셀을 계산하여 90% 이상 닦였는지 확인 ---
                    // 1. 계산용 캔버스에 현재 먼지를 그림
                    checkCtx.clearRect(0, 0, checkCanvas.width, checkCanvas.height);
                    drawSingleSmudge(checkCtx, s);

                    // 2. 닦아낸 마스크를 적용
                    checkCtx.globalCompositeOperation = 'destination-out';
                    checkCtx.drawImage(maskCanvas, 0, 0);
                    checkCtx.globalCompositeOperation = 'source-over';

                    // 3. 남은 픽셀 수를 계산
                    const remainingPixels = countPixels(checkCtx);

                    // 4. 난이도별 클리어 임계값 적용
                    if (remainingPixels < s.initialPixelCount * settings.clearThreshold) {
                        score += Math.round(10 * settings.scoreMultiplier); // 난이도별 점수 배수
                        scoreEl.textContent = "점수: " + score;
                        smudges.splice(0, 1);
                        break; 
                    }
                }
            }
            lastHandPositions[handId] = currentPos;
        }
    }
}

// Mediapipe 설정
const hands = new Hands({ locateFile: file => `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}` });
hands.setOptions({ maxNumHands: 2, modelComplexity: 1, minDetectionConfidence: 0.7, minTrackingConfidence: 0.7 });

// 메인 렌더링 루프
hands.onResults((results) => {
    ctx.save();
    ctx.scale(-1, 1);
    ctx.translate(-canvas.width, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    drawSmudges();

    ctx.globalCompositeOperation = 'destination-out';
    ctx.drawImage(maskCanvas, 0, 0);
    
    ctx.globalCompositeOperation = 'source-over';

    // 손 기능 분석 통계 추적 (게임 중일 때만)
    if (isGameRunning && results.multiHandLandmarks) {
        for (let i = 0; i < results.multiHandLandmarks.length; i++) {
            const landmarks = results.multiHandLandmarks[i];
            if (!landmarks || landmarks.length < 21) continue;
            
            // 손 구분
            let isRightHand = false;
            if (results.multiHandedness && results.multiHandedness[i]) {
                const handedness = results.multiHandedness[i].label;
                isRightHand = (handedness === "Right");
            } else {
                isRightHand = (i === 0);
            }
            
            const handStats = isRightHand ? handFunctionStats.right : handFunctionStats.left;
            
            // 손목 위치 (Y 좌표 - 낮을수록 위로 올라간 것)
            const wrist = landmarks[0];
            const wristY = wrist.y;
            
            // 손가락 확장 거리 계산
            const fingerExtension = calculateFingerExtension(landmarks);
            
            // 통계 업데이트
            handStats.frames++;
            handStats.heightSum += wristY;
            handStats.extensionSum += fingerExtension;
            
            // 최대/최소 높이 업데이트
            if (wristY < handStats.minHeight) handStats.minHeight = wristY;
            if (wristY > handStats.maxHeight) handStats.maxHeight = wristY;
            
            // 최대 손가락 확장 거리 업데이트
            if (fingerExtension > handStats.maxFingerExtension) {
                handStats.maxFingerExtension = fingerExtension;
            }
        }
    }

    if (results.multiHandLandmarks) {
        checkCleaning(results.multiHandLandmarks);

        for (let lm of results.multiHandLandmarks) {
            // 손끝(손가락 끝) 위치 계산 - 검지 끝 (landmark 8)
            const indexFingerTip = lm[8];
            const fingerTipX = indexFingerTip.x;
            const fingerTipY = indexFingerTip.y;
            
            const x = (1 - fingerTipX) * canvas.width;
            const y = fingerTipY * canvas.height;
            
            drawVirtualTowel(canvas.width - x, y);
        }
    }

    if (smudges.length === 0 && timeLeft > 0) {
        createSmudge();
    }

    ctx.restore();
});

// 카메라 설정
const camera = new Camera(video, {
    onFrame: async () => {
        try {
            await hands.send({ image: video });
        } catch (error) {
            console.warn('⚠️ 카메라 프레임 처리 오류:', error);
        }
    },
    width: 1280,
    height: 720
});

// 카메라 시작 (오류 처리 포함)
(async () => {
    try {
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
            alert('이 브라우저는 카메라를 지원하지 않습니다. Chrome, Edge, Firefox를 사용해주세요.');
            return;
        }
        await camera.start();
        console.log('✅ 카메라 시작 완료');
    } catch (error) {
        console.error('❌ 카메라 시작 실패:', error);
        let errorMsg = '카메라 오류: ';
        if (error.name === 'NotAllowedError') errorMsg += '카메라 권한이 거부되었습니다. 브라우저 주소창의 카메라 아이콘을 클릭하여 권한을 허용해주세요.';
        else if (error.name === 'NotFoundError') errorMsg += '카메라를 찾을 수 없습니다. 카메라가 연결되어 있는지 확인해주세요.';
        else if (error.name === 'NotReadableError') errorMsg += '카메라가 다른 프로그램에서 사용 중입니다.';
        else errorMsg += error.message || '알 수 없는 오류가 발생했습니다.';
        alert(errorMsg);
    }
})();

// 게임은 난이도 선택 후에 시작됩니다

// 게임 종료 시
async function endGame() {
    console.log('🏁 endGame 함수 호출됨');
    let userName = null;
    let userId = null;
    
    try {
        // Firebase Auth에서 현재 사용자 확인 (v8 호환성)
        if (window.firebase && window.firebase.auth && window.firebase.auth().currentUser) {
            const user = window.firebase.auth().currentUser;
            userName = user.displayName || user.email.split('@')[0];
            userId = user.uid;
            console.log('✅ 로그인된 사용자:', userName);
            
            // 상세 게임 기록 저장 (포인트 누적 포함)
            const playTime = gameStartTime ? Math.round((Date.now() - gameStartTime) / 1000) : 0;
            // 손 기능 분석 통계 계산
            const leftStats = handFunctionStats.left;
            const rightStats = handFunctionStats.right;
            
            if (leftStats.frames > 0) {
                leftStats.avgHeight = leftStats.heightSum / leftStats.frames;
                leftStats.avgFingerExtension = leftStats.extensionSum / leftStats.frames;
                leftStats.movementRange = leftStats.maxHeight - leftStats.minHeight;
            }
            
            if (rightStats.frames > 0) {
                rightStats.avgHeight = rightStats.heightSum / rightStats.frames;
                rightStats.avgFingerExtension = rightStats.extensionSum / rightStats.frames;
                rightStats.movementRange = rightStats.maxHeight - rightStats.minHeight;
            }
            
            // 좌우 손 기능 비교 분석
            let handFunctionAnalysis = null;
            if (leftStats.frames > 10 && rightStats.frames > 10) {
                const heightDiff = leftStats.avgHeight - rightStats.avgHeight;
                const heightDiffPercent = Math.abs(heightDiff) / Math.max(leftStats.avgHeight, rightStats.avgHeight) * 100;
                const rangeDiff = leftStats.movementRange - rightStats.movementRange;
                const rangeDiffPercent = Math.abs(rangeDiff) / Math.max(leftStats.movementRange || 0.01, rightStats.movementRange || 0.01) * 100;
                const extensionDiff = leftStats.avgFingerExtension - rightStats.avgFingerExtension;
                const extensionDiffPercent = Math.abs(extensionDiff) / Math.max(leftStats.avgFingerExtension || 0.01, rightStats.avgFingerExtension || 0.01) * 100;
                
                handFunctionAnalysis = {
                    left: {
                        avgHeight: leftStats.avgHeight,
                        movementRange: leftStats.movementRange,
                        avgFingerExtension: leftStats.avgFingerExtension,
                        maxFingerExtension: leftStats.maxFingerExtension,
                        frames: leftStats.frames
                    },
                    right: {
                        avgHeight: rightStats.avgHeight,
                        movementRange: rightStats.movementRange,
                        avgFingerExtension: rightStats.avgFingerExtension,
                        maxFingerExtension: rightStats.maxFingerExtension,
                        frames: rightStats.frames
                    },
                    comparison: {
                        heightDiff: heightDiff,
                        heightDiffPercent: heightDiffPercent,
                        rangeDiff: rangeDiff,
                        rangeDiffPercent: rangeDiffPercent,
                        extensionDiff: extensionDiff,
                        extensionDiffPercent: extensionDiffPercent,
                        weakerHand: (leftStats.avgHeight > rightStats.avgHeight && 
                                    leftStats.movementRange < rightStats.movementRange) ? 'left' :
                                   (rightStats.avgHeight > leftStats.avgHeight && 
                                    rightStats.movementRange < leftStats.movementRange) ? 'right' : null
                    }
                };
            }
            
            await saveDetailedGameRecord(user.uid, {
                gameName: '창문 닦기 게임',
                handFunctionAnalysis: handFunctionAnalysis,
                score: score,
                playTime: playTime,
                timestamp: new Date().toISOString()
            });
        } else {
            // 로컬 스토리지에서 사용자 정보 확인
            // 1. localStorage에서 직접 uid 확인
            const storedUid = localStorage.getItem('uid');
            if (storedUid) {
                userId = storedUid;
                console.log('📱 localStorage에서 uid 확인:', userId);
            }
            
            // 2. userInfo에서 확인
            const userInfo = localStorage.getItem('userInfo');
            if (userInfo) {
                const parsedInfo = JSON.parse(userInfo);
                userName = parsedInfo.displayName || parsedInfo.username || parsedInfo.email?.split('@')[0];
                console.log('📱 로컬 사용자 정보:', parsedInfo);
                
                // userInfo에 uid가 있으면 우선 사용
                if (parsedInfo.uid) {
                    userId = parsedInfo.uid;
                }
            }
            
            // uid가 있으면 Firebase에 저장 시도
            if (userId) {
                const playTime = gameStartTime ? Math.round((Date.now() - gameStartTime) / 1000) : 0;
                // 손 기능 분석 통계 계산
                const leftStats = handFunctionStats.left;
                const rightStats = handFunctionStats.right;
                
                if (leftStats.frames > 0) {
                    leftStats.avgHeight = leftStats.heightSum / leftStats.frames;
                    leftStats.avgFingerExtension = leftStats.extensionSum / leftStats.frames;
                    leftStats.movementRange = leftStats.maxHeight - leftStats.minHeight;
                }
                
                if (rightStats.frames > 0) {
                    rightStats.avgHeight = rightStats.heightSum / rightStats.frames;
                    rightStats.avgFingerExtension = rightStats.extensionSum / rightStats.frames;
                    rightStats.movementRange = rightStats.maxHeight - rightStats.minHeight;
                }
                
                // 좌우 손 기능 비교 분석
                let handFunctionAnalysis = null;
                if (leftStats.frames > 10 && rightStats.frames > 10) {
                    const heightDiff = leftStats.avgHeight - rightStats.avgHeight;
                    const heightDiffPercent = Math.abs(heightDiff) / Math.max(leftStats.avgHeight, rightStats.avgHeight) * 100;
                    const rangeDiff = leftStats.movementRange - rightStats.movementRange;
                    const rangeDiffPercent = Math.abs(rangeDiff) / Math.max(leftStats.movementRange || 0.01, rightStats.movementRange || 0.01) * 100;
                    const extensionDiff = leftStats.avgFingerExtension - rightStats.avgFingerExtension;
                    const extensionDiffPercent = Math.abs(extensionDiff) / Math.max(leftStats.avgFingerExtension || 0.01, rightStats.avgFingerExtension || 0.01) * 100;
                    
                    handFunctionAnalysis = {
                        left: {
                            avgHeight: leftStats.avgHeight,
                            movementRange: leftStats.movementRange,
                            avgFingerExtension: leftStats.avgFingerExtension,
                            maxFingerExtension: leftStats.maxFingerExtension,
                            frames: leftStats.frames
                        },
                        right: {
                            avgHeight: rightStats.avgHeight,
                            movementRange: rightStats.movementRange,
                            avgFingerExtension: rightStats.avgFingerExtension,
                            maxFingerExtension: rightStats.maxFingerExtension,
                            frames: rightStats.frames
                        },
                        comparison: {
                            heightDiff: heightDiff,
                            heightDiffPercent: heightDiffPercent,
                            rangeDiff: rangeDiff,
                            rangeDiffPercent: rangeDiffPercent,
                            extensionDiff: extensionDiff,
                            extensionDiffPercent: extensionDiffPercent,
                            weakerHand: (leftStats.avgHeight > rightStats.avgHeight && 
                                        leftStats.movementRange < rightStats.movementRange) ? 'left' :
                                       (rightStats.avgHeight > leftStats.avgHeight && 
                                        rightStats.movementRange < leftStats.movementRange) ? 'right' : null
                        }
                    };
                }
                
                await saveDetailedGameRecord(userId, {
                    gameName: '창문 닦기 게임',
                    handFunctionAnalysis: handFunctionAnalysis,
                    score: score,
                    playTime: playTime,
                    timestamp: new Date().toISOString()
                });
                console.log('✅ localStorage uid로 게임 기록 저장 시도:', userId);
            } else {
                console.warn('⚠️ uid를 찾을 수 없습니다. 로컬 스토리지를 확인하세요.');
            }
        }
    } catch (error) {
        console.warn('⚠️ 사용자 정보 확인 중 오류:', error);
    }

    // 랭킹 점수 저장 (기존 로직 유지)
    if (userName) {
        if (gameRef) {
            const { addDoc, serverTimestamp } = await import("../FEGjs/firebase-config.js");
            await addDoc(gameRef, { name: userName, score, timestamp: serverTimestamp() });
        }
    } else {
        const name = prompt("이름을 입력하세요:");
        if (name && gameRef) {
            const { addDoc, serverTimestamp } = await import("../FEGjs/firebase-config.js");
            await addDoc(gameRef, { name, score, timestamp: serverTimestamp() });
        }
    }
    
    showRanking();
    showGameEndButtons();
}

// 상세 게임 기록 저장 (포인트 누적 포함)
async function saveDetailedGameRecord(userId, gameData) {
    console.log('🔥 saveDetailedGameRecord 함수 호출됨:', { userId, score: gameData.score });
    try {
        // Firebase v8 호환성 확인
        if (!window.firebase || !window.firebase.firestore) {
            console.warn('⚠️ Firebase Firestore를 사용할 수 없습니다.');
            return;
        }
        
        const db = window.firebase.firestore();
        
        console.log('✅ Firebase 확인 완료, 저장 시작...');
        
        // 먼저 필요한 문서들을 읽어옴 (배치 작업 전에) — fotal과 동일한 gameId 사용
        const gameId = 'window_wipe'; // 창문 닦기 게임 ID (fotal 표시용)
        const statsRef = db.collection('users').doc(userId).collection('gameRecords').doc(gameId);
        const profileRef = db.collection('users').doc(userId).collection('profile').doc('basic');
        
        // 병렬로 읽기 작업 수행
        const [statsDoc, profileDoc] = await Promise.all([
            statsRef.get(),
            profileRef.get()
        ]);
        
        // 배치 작업 시작
        const batch = db.batch();
        
        // 1. 게임 기록 저장 (fotal 포탈 표시용: users/uid/gameRecords/gameId/records)
        const recordId = Date.now().toString() + '_' + Math.random().toString(36).substr(2, 9);
        const gameRecordRef = db.collection('users').doc(userId).collection('gameRecords').doc(gameId).collection('records').doc(recordId);
        batch.set(gameRecordRef, {
            ...gameData,
            createdAt: window.firebase.firestore.FieldValue.serverTimestamp()
        });
        
        // 2. 사용자 게임 통계 업데이트
        
        const currentStats = statsDoc.exists ? statsDoc.data() : {
            totalGames: 0,
            totalScore: 0,
            bestScore: 0,
            averageScore: 0
        };
        
        const newTotalGames = currentStats.totalGames + 1;
        const newTotalScore = (currentStats.totalScore || 0) + gameData.score;
        const newBestScore = Math.max(currentStats.bestScore || 0, gameData.score);
        const newAverageScore = Math.round(newTotalScore / newTotalGames);
        
        batch.set(statsRef, {
            totalGames: newTotalGames,
            totalScore: newTotalScore,
            bestScore: newBestScore,
            averageScore: newAverageScore,
            lastPlayed: window.firebase.firestore.FieldValue.serverTimestamp()
        }, { merge: true });
        
        // 3. 포인트 업데이트 (점수를 포인트로 누적)
        
        const currentPoints = profileDoc.exists && profileDoc.data().points 
            ? profileDoc.data().points 
            : 0;
        const currentAvailableScore = profileDoc.exists && profileDoc.data().availableScore
            ? profileDoc.data().availableScore
            : 0;
        
        const pointsToAdd = gameData.score; // 1점 = 1포인트
        const newTotalPoints = currentPoints + pointsToAdd;
        const newAvailableScore = currentAvailableScore + pointsToAdd; // availableScore도 함께 업데이트
        
        // 프로필 문서가 없으면 생성하면서 포인트도 설정, 있으면 포인트만 업데이트
        if (!profileDoc.exists) {
            batch.set(profileRef, {
                points: newTotalPoints,
                availableScore: newAvailableScore,
                createdAt: window.firebase.firestore.FieldValue.serverTimestamp(),
                lastPointsUpdate: window.firebase.firestore.FieldValue.serverTimestamp()
            }, { merge: true });
        } else {
            batch.update(profileRef, {
                points: newTotalPoints,
                availableScore: newAvailableScore,
                lastPointsUpdate: window.firebase.firestore.FieldValue.serverTimestamp()
            });
        }
        
        // 5. registeredUsers 컬렉션의 totalScore 및 gameScores 업데이트 (랭킹용)
        try {
            const registeredUserRef = db.collection('registeredUsers').doc(userId);
            const registeredUserDoc = await registeredUserRef.get();
            
            if (registeredUserDoc.exists) {
                const userData = registeredUserDoc.data();
                const currentTotalScore = userData.totalScore !== undefined ? userData.totalScore : 0;
                const newTotalScore = currentTotalScore + gameData.score;
                
                // 게임별 점수 업데이트
                const gameScores = userData.gameScores || {};
                const currentGameScore = gameScores[gameId] || 0;
                const newGameScore = Math.max(currentGameScore, gameData.score); // 최고 점수만 저장
                gameScores[gameId] = newGameScore;
                
                console.log(`📊 registeredUsers 업데이트: ${userId}, 게임: ${gameId}, 현재 점수: ${currentGameScore}, 추가 점수: ${gameData.score}, 새 점수: ${newGameScore}, 총점: ${newTotalScore}`);
                
                // totalScore와 gameScores 필드 업데이트
                batch.set(registeredUserRef, {
                    totalScore: newTotalScore,
                    gameScores: gameScores,
                    lastGamePlayed: window.firebase.firestore.FieldValue.serverTimestamp()
                }, { merge: true });
            } else {
                console.warn(`⚠️ registeredUsers 문서가 존재하지 않음: ${userId}`);
                // 문서가 없으면 생성
                if (profileDoc.exists) {
                    const profileData = profileDoc.data();
                    console.log(`📝 registeredUsers 문서 생성 시도: ${userId}`);
                    batch.set(registeredUserRef, {
                        nickname: profileData.nickname || profileData.name || '사용자',
                        email: profileData.email || '',
                        name: profileData.name || profileData.nickname || '사용자',
                        totalScore: gameData.score,
                        gameScores: { [gameId]: gameData.score },
                        registeredAt: window.firebase.firestore.FieldValue.serverTimestamp(),
                        isActive: true,
                        lastGamePlayed: window.firebase.firestore.FieldValue.serverTimestamp()
                    }, { merge: true });
                }
            }
        } catch (error) {
            console.error('❌ registeredUsers 업데이트 오류:', error);
            console.error('에러 상세:', error.message, error.code);
        }
        
        // 6. 전체 통계 업데이트 (게임 플레이 수 증가)
        try {
            const statisticsRef = db.collection('statistics').doc('global');
            const statisticsDoc = await statisticsRef.get();
            
            if (statisticsDoc.exists) {
                const currentStats = statisticsDoc.data();
                const currentGamePlays = currentStats.totalGamePlays || 0;
                batch.update(statisticsRef, {
                    totalGamePlays: window.firebase.firestore.FieldValue.increment(1),
                    lastUpdated: window.firebase.firestore.FieldValue.serverTimestamp()
                });
                console.log(`📈 전체 통계 업데이트: 게임 플레이 수 ${currentGamePlays} → ${currentGamePlays + 1}`);
            } else {
                // 문서가 없으면 생성
                batch.set(statisticsRef, {
                    totalGamePlays: 1,
                    lastUpdated: window.firebase.firestore.FieldValue.serverTimestamp()
                }, { merge: true });
                console.log('📈 전체 통계 문서 생성: 게임 플레이 수 1');
            }
        } catch (error) {
            console.error('❌ 통계 업데이트 오류:', error);
            // 통계 업데이트 실패는 게임 기록 저장을 막지 않음
        }
        
        // 배치 실행
        await batch.commit();
        
        console.log('✅ 게임 기록, 통계, 포인트 저장 완료:', {
            userId: userId,
            score: gameData.score,
            pointsAdded: pointsToAdd,
            totalPoints: newTotalPoints,
            availableScore: newAvailableScore,
            totalGames: newTotalGames,
            totalScore: newTotalScore,
            profilePath: `users/${userId}/profile/basic`
        });
        
        // 저장 후 즉시 확인
        const verifyProfileDoc = await profileRef.get();
        if (verifyProfileDoc.exists) {
            const savedData = verifyProfileDoc.data();
            console.log('🔍 저장 확인 - 현재 포인트:', savedData.points, 'availableScore:', savedData.availableScore);
        } else {
            console.warn('⚠️ 프로필 문서가 여전히 존재하지 않습니다.');
        }
    } catch (error) {
        console.error('❌ 게임 기록 저장 실패:', error);
        console.error('에러 상세:', error.message, error.stack);
        console.error('에러 위치:', error.fileName, error.lineNumber);
    }
}

// 랭킹 표시
async function showRanking() {
    if (!gameRef) return;
    try {
        const { getDocs, query, orderBy, limit } = await import("../FEGjs/firebase-config.js");
        const q = query(gameRef, orderBy("score", "desc"), limit(5));
        const snapshot = await getDocs(q);
        let html = "<h3>🏆 TOP 5</h3>";
        snapshot.forEach(doc => {
            const { name, score } = doc.data();
            html += `<div>${name}: ${score}</div>`;
        });
        rankingBox.innerHTML = html;
    } catch (error) {
        console.error('랭킹 로드 실패:', error);
        rankingBox.innerHTML = "<h3>🏆 TOP 5</h3><div>랭킹을 불러올 수 없습니다</div>";
    }
}

// 게임 종료 후 버튼들 표시
function showGameEndButtons() {
    retryBtn.style.display = "none";
    const gameWrapper = document.querySelector('.game-wrapper');
    if (!gameWrapper) return;

    const gameSelectBtn = document.createElement('button');
    gameSelectBtn.textContent = '🎮 게임선택';
    gameSelectBtn.className = 'game-select-btn';
    gameSelectBtn.onclick = () => { window.location.href = '../FEGhtml/fotal.html?fromGame=true'; };
    
    const retryBtnNew = document.createElement('button');
    retryBtnNew.textContent = '🔄 다시하기';
    retryBtnNew.className = 'retry-btn-new';
    retryBtnNew.onclick = () => location.reload();

    gameWrapper.appendChild(gameSelectBtn);
    gameWrapper.appendChild(retryBtnNew);

    [gameSelectBtn, retryBtnNew].forEach((btn, index) => {
        btn.style.cssText = `
            background: linear-gradient(45deg, ${index === 0 ? '#667eea, #764ba2' : '#f093fb, #f5576c'});
            color: white; border: none; padding: 15px 30px; border-radius: 25px;
            font-size: 16px; font-weight: bold; cursor: pointer; margin: 10px;
            box-shadow: 0 4px 15px rgba(0,0,0,0.2); transition: all 0.3s ease;
        `;
    });
}

// 다시하기 (기존 버튼)
retryBtn.onclick = () => location.reload();

// 페이지 로드 시 이벤트 리스너 설정
document.addEventListener('DOMContentLoaded', function() {
    // URL 파라미터가 있으면 바로 게임 시작
    if (difficultyFromUrl && difficultySettings[difficultyFromUrl]) {
        console.log(`URL 파라미터로 받은 난이도 ${difficultyFromUrl}로 바로 게임 시작`);
        startGameDirectly();
        return;
    }
    
    const showGuideBtn = document.getElementById('showGuideBtn');
    if (showGuideBtn) {
        showGuideBtn.addEventListener('click', () => {
            document.getElementById('startScreen').style.display = 'none';
            document.getElementById('guideScreen').style.display = 'block';
        });
    }
    
    const startBtn = document.getElementById('startBtn');
    if (startBtn) {
        startBtn.addEventListener('click', () => {
            document.getElementById('guideScreen').style.display = 'none';
            document.getElementById('difficultyScreen').style.display = 'block';
        });
    }
    
    const difficultyBtns = document.querySelectorAll('.difficulty-btn');
    difficultyBtns.forEach(btn => {
        btn.addEventListener('click', function() {
            selectDifficulty(this.getAttribute('data-difficulty'));
        });
    });
});

// ===== Timer & Game Flow Fix =====
function startGame() {
  // 점수/상태 초기화가 필요하다면 여기서 수행
  // 예: score = 0; smudges = []; createSmudge(); 등

  if (isGameRunning) return; // 중복 시작 방지
  isGameRunning = true;
  gameStartTime = Date.now(); // 게임 시작 시간 저장
  
  // 손 기능 분석 통계 초기화
  handFunctionStats = {
    left: {
      frames: 0,
      maxHeight: 0,
      minHeight: 1,
      avgHeight: 0,
      heightSum: 0,
      maxFingerExtension: 0,
      avgFingerExtension: 0,
      extensionSum: 0,
      movementRange: 0
    },
    right: {
      frames: 0,
      maxHeight: 0,
      minHeight: 1,
      avgHeight: 0,
      heightSum: 0,
      maxFingerExtension: 0,
      avgFingerExtension: 0,
      extensionSum: 0,
      movementRange: 0
    }
  };

  // 난이도 세팅이 있다면 그 값을 우선 사용
  timeLeft = (typeof settings !== 'undefined' && settings.timeLimit) ? settings.timeLimit : (timeLeft || 60);
  if (timerEl) timerEl.textContent = `${Math.floor(timeLeft)}초`;

  // 기존 타이머 제거
  if (timerInterval) clearInterval(timerInterval);

  // 0.1초 단위로 감소
  timerInterval = setInterval(() => {
    if (!isGameRunning) return;

    timeLeft = Math.max(0, +(timeLeft - 0.1).toFixed(1));
    if (timerEl) timerEl.textContent = `${Math.floor(timeLeft)}초`;

    if (timeLeft <= 0) {
      clearInterval(timerInterval);
      endGame();
    }
  }, 100);

  // 재시작 버튼 숨기기
  if (typeof retryBtn !== 'undefined' && retryBtn) {
    retryBtn.style.display = "none";
  }
}

function endGame() {
  if (!isGameRunning) return;
  isGameRunning = false;

  if (timerInterval) {
    clearInterval(timerInterval);
    timerInterval = null;
  }

  if (timerEl) timerEl.textContent = `0초`;

  // 점수 업로드, 랭킹 갱신 등 후처리가 있다면 여기서 수행

  if (typeof retryBtn !== 'undefined' && retryBtn) {
    retryBtn.style.display = "block";
  }
}

// 재시작 버튼 연결 (DOM 로드 후 한 번만)
(function wireRetry() {
  if (typeof retryBtn !== 'undefined' && retryBtn) {
    retryBtn.addEventListener("click", () => {
      retryBtn.style.display = "none";
      startGame();
    }, { once: false });
  }
})();

// (선택) 탭 비활성화 시 일시정지/재개
document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    if (timerInterval) {
      clearInterval(timerInterval);
      timerInterval = null;
    }
  } else if (isGameRunning && !timerInterval && timeLeft > 0) {
    // 재가동
    timerInterval = setInterval(() => {
      if (!isGameRunning) return;
      timeLeft = Math.max(0, +(timeLeft - 0.1).toFixed(1));
      if (timerEl) timerEl.textContent = `${Math.floor(timeLeft)}초`;
      if (timeLeft <= 0) {
        clearInterval(timerInterval);
        endGame();
      }
    }, 100);
  }
});

// URL 파라미터로 바로 게임 시작하는 함수
function startGameDirectly() {
    console.log('URL 파라미터로 바로 게임 시작');
    
    // 현재 난이도 설정
    currentDifficulty = difficultyFromUrl;
    
    // 시간 초기화
    timeLeft = settings.timeLimit;
    timerEl.textContent = `남은 시간: ${timeLeft}초`;
    
    // 점수 초기화
    score = 0;
    scoreEl.textContent = "점수: 0";
    
    // 기존 먼지 제거
    smudges = [];
    
    // 화면 전환 (시작 화면과 가이드 화면 숨기고 게임 화면 표시)
    document.getElementById('startScreen').style.display = 'none';
    document.getElementById('guideScreen').style.display = 'none';
    document.getElementById('difficultyScreen').style.display = 'none';
    document.getElementById('gameWrapper').style.display = 'block';
    
    // 첫 먼지 생성
    createSmudge();
    
    // 새로운 startGame 함수 호출
    startGame();
    
    console.log(`🎮 ${currentDifficulty.toUpperCase()} 난이도로 게임 시작!`);
    console.log(`⏰ 시간: ${settings.timeLimit}초`);
    console.log(`🧽 손수건 크기: ${settings.towelWidth}x${settings.towelHeight}px`);
    console.log(`🧹 먼지 영역: ${settings.smudgeTargetWidth}x${settings.smudgeTargetHeight}px`);
    console.log(`🔢 먼지 조각 수: ${settings.smudgeParts}개`);
    console.log(`🖌️ 브러시 크기: ${settings.brushSize}px`);
    console.log(`✅ 클리어 임계값: ${Math.round(settings.clearThreshold * 100)}%`);
    console.log(`💰 점수 배수: ${settings.scoreMultiplier}x`);
}

// 난이도 선택 함수
function selectDifficulty(difficulty) {
    console.log('선택된 난이도:', difficulty);
    
    // 난이도 설정 적용
    currentDifficulty = difficulty;
    settings = difficultySettings[difficulty];
    
    // 시간 초기화
    timeLeft = settings.timeLimit;
    timerEl.textContent = `남은 시간: ${timeLeft}초`;
    
    // 점수 초기화
    score = 0;
    scoreEl.textContent = "점수: 0";
    
    // 기존 먼지 제거
    smudges = [];
    
    // 화면 전환
    document.getElementById('difficultyScreen').style.display = 'none';
    document.getElementById('gameWrapper').style.display = 'block';
    
    // 첫 먼지 생성
    createSmudge();
    
    // 새로운 startGame 함수 호출
    startGame();
    
    console.log(`🎮 ${difficulty.toUpperCase()} 난이도로 게임 시작!`);
    console.log(`⏰ 시간: ${settings.timeLimit}초`);
    console.log(`🧽 손수건 크기: ${settings.towelWidth}x${settings.towelHeight}px`);
    console.log(`🧹 먼지 영역: ${settings.smudgeTargetWidth}x${settings.smudgeTargetHeight}px`);
    console.log(`🔢 먼지 조각 수: ${settings.smudgeParts}개`);
    console.log(`🖌️ 브러시 크기: ${settings.brushSize}px`);
    console.log(`✅ 클리어 임계값: ${Math.round(settings.clearThreshold * 100)}%`);
    console.log(`💰 점수 배수: ${settings.scoreMultiplier}x`);
}