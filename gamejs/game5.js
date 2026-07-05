// game5 전용 스크립트 (현재 비워둠)

const video = document.getElementById("video");
const canvas = document.getElementById("canvas");
const ctx = canvas.getContext("2d");

function getStageSize() {
    const wrapper = document.querySelector('.game-wrapper');
    if (wrapper) {
        const w = Math.floor(wrapper.clientWidth || 0);
        const h = Math.floor(wrapper.clientHeight || 0);
        if (w > 0 && h > 0) return { width: w, height: h };
    }
    const vv = window.visualViewport;
    return {
        width: Math.max(1, Math.floor(vv?.width || window.innerWidth || 1280)),
        height: Math.max(1, Math.floor(vv?.height || window.innerHeight || 720)),
    };
}

function isMobileViewport() {
    const { width } = getStageSize();
    return width <= 900;
}

function isCoarsePointer() {
    return typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches;
}

/** 기준 해상도(1280×720) 대비 스케일 — 먼지·손수건·브러시를 모바일에 맞춤 */
let layoutScale = 1;

function updateLayoutScale() {
    const w = canvas.width || 1280;
    const h = canvas.height || 720;
    layoutScale = Math.max(0.22, Math.min(2.2, Math.min(w / 1280, h / 720)));
}

function px(base) {
    return Math.max(1, Math.round(base * layoutScale));
}

function setCanvasSize() {
    const { width, height } = getStageSize();
    canvas.width = width;
    canvas.height = height;
    maskCanvas.width = width;
    maskCanvas.height = height;
    checkCanvas.width = width;
    checkCanvas.height = height;
    ctx.imageSmoothingEnabled = true;
    try {
        ctx.imageSmoothingQuality = 'high';
    } catch (_) {}
    updateLayoutScale();
}
const scoreEl = document.getElementById("score");
const timerEl = document.getElementById("timer");
const retryBtn = document.getElementById("retryBtn");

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

// 초기 캔버스 크기 설정 + 리사이즈/회전 대응
setCanvasSize();

// 현재 사용자 정보
let currentUserInfo = {
    uid: null,
    displayName: null
};

// Firebase 인증 상태 감지
async function initUserAuth() {
    try {
        const { auth, onAuthStateChanged } = await import("../FEGjs/firebase-config.js");
        onAuthStateChanged(auth, (user) => {
            if (user) {
                currentUserInfo.uid = user.uid;
                currentUserInfo.displayName = user.displayName || user.email?.split('@')[0] || '사용자';
                console.log('로그인 사용자:', currentUserInfo.displayName, currentUserInfo.uid);
            } else {
                currentUserInfo.uid = null;
                currentUserInfo.displayName = null;
                console.log('로그인 안됨 - 익명 사용자');
            }
        });
    } catch (error) {
        console.warn('Firebase 인증 초기화 실패:', error);
    }
}

// 인증 초기화 실행
initUserAuth();

// 현재 사용자 ID 가져오기
function getCurrentUserId() {
    // Firebase 인증된 사용자 ID
    if (currentUserInfo.uid) {
        return currentUserInfo.uid;
    }
    // 로컬 스토리지에서 익명 ID
    let anonId = localStorage.getItem('anonymous_user_id');
    if (!anonId) {
        anonId = 'anon_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);
        localStorage.setItem('anonymous_user_id', anonId);
    }
    return anonId;
}

// 현재 사용자 이름 가져오기
function getCurrentUserName() {
    return currentUserInfo.displayName || '익명';
}

// 리소스
const cleanSound = new Audio("../mp3/창문 닦는소리.mp3");
cleanSound.volume = 0.6;

// 변수
let score = 0;
let smudges = [];
// let smudgePass = {}; // smudgePass는 더 이상 사용하지 않으므로 삭제
let timeLeft = 90;
let lastHandPositions = {};
// currentDifficulty는 레벨 설정 후 결정됨

// ===== Timer & Game Flow Fix =====
let timerInterval = null;
let isGameRunning = false;

// 레벨 1~10 기반 난이도 설정
// 레벨이 높을수록: 시간 짧음, 손수건 작음, 먼지 많음
function getLevelSettings(level) {
    // 레벨 범위 제한 (1~10)
    level = Math.max(1, Math.min(10, level));
    
    // 레벨에 따른 설정값 계산 (선형 보간)
    const t = (level - 1) / 9; // 0 ~ 1
    
    return {
        level: level,
        timeLimit: 90,        // 90초로 통일
        towelWidth: Math.round(130 - t * 65),        // 130(레벨1) ~ 65(레벨10) — 손수건 표시 크기
        towelHeight: Math.round(130 - t * 65),       // 동일
        smudgeTargetWidth: Math.round(500 - t * 200), // 500(레벨1) ~ 300(레벨10)
        smudgeTargetHeight: Math.round(700 - t * 300), // 700(레벨1) ~ 400(레벨10)
        smudgeParts: Math.round(5 + t * 15),         // 5개(레벨1) ~ 20개(레벨10)
        smudgeRadius: Math.round(100 - t * 60),      // 100(레벨1) ~ 40(레벨10)
        smudgeSpread: Math.round(200 + t * 400),     // 200(레벨1) ~ 600(레벨10)
        brushSize: Math.round(150 - t * 78),         // 150(레벨1) ~ 72(레벨10) — 마스크 닦기 선 두께
        scoreMultiplier: 1 + t * 1,                  // 1배(레벨1) ~ 2배(레벨10)
        clearThreshold: 0.30                         // 30% 닦으면 클리어
    };
}

// 기존 easy/normal/hard를 레벨로 매핑
const difficultyToLevel = {
    'easy': 3,
    'normal': 5,
    'hard': 8
};

// URL 파라미터에서 난이도 읽기
const urlParams = new URLSearchParams(window.location.search);
const difficultyFromUrl = urlParams.get('difficulty');
const levelFromUrl = urlParams.get('level');

// 현재 레벨 결정
let currentLevel = 5; // 기본 레벨

// 1. URL에서 level 파라미터 확인
if (levelFromUrl) {
    currentLevel = parseInt(levelFromUrl) || 5;
    console.log(`URL에서 받은 레벨: ${currentLevel}`);
}
// 2. URL에서 difficulty 파라미터 확인
else if (difficultyFromUrl && difficultyToLevel[difficultyFromUrl]) {
    currentLevel = difficultyToLevel[difficultyFromUrl];
    console.log(`URL에서 받은 난이도(${difficultyFromUrl}) → 레벨 ${currentLevel}`);
}
else {
    console.log('기본 레벨 사용:', currentLevel);
}

// 레벨에 따른 설정 적용
let settings = getLevelSettings(currentLevel);
let currentDifficulty = currentLevel <= 3 ? 'easy' : (currentLevel <= 6 ? 'normal' : 'hard');
console.log(`현재 레벨: ${currentLevel}, 설정:`, settings);

// 레벨 표시 업데이트
const levelDisplay = document.getElementById('levelDisplay');
if (levelDisplay) {
    levelDisplay.textContent = `레벨: ${currentLevel}`;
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

// 얼룩 생성 (대칭으로 먼지 생성)
function createSmudge() {
    const gap = px(50);
    const marginX = px(50);
    const marginY = px(80);
    const centerX = canvas.width / 2; // 중앙선 위치
    
    // 왼쪽 또는 오른쪽 중 랜덤 선택
    const isLeftSide = Math.random() < 0.5;
    
    // 선택된 쪽의 영역에서 랜덤 위치 생성
    let x, y;
    if (isLeftSide) {
        x = Math.random() * Math.max(8, centerX - marginX - gap) + marginX;
    } else {
        x = Math.random() * Math.max(8, centerX - marginX - gap) + centerX + gap;
    }
    y = Math.random() * (canvas.height - marginY * 2) + marginY;

    const cloudParts = [];
    for (let i = 0; i < settings.smudgeParts; i++) {  // 난이도별 먼지 조각 수
        const radius = px(settings.smudgeRadius) + Math.random() * px(20);
        cloudParts.push({
            offsetX: (Math.random() - 0.5) * (px(settings.smudgeSpread) * 0.3),
            offsetY: (Math.random() - 0.5) * px(settings.smudgeSpread),
            radius: radius
        });
    }
    
    // 첫 번째 먼지 (원본)
    const newSmudge1 = { x, y, cloudParts, initialPixelCount: 0, side: isLeftSide ? 'left' : 'right' };

    // 1. 계산용 캔버스에 새로 만든 먼지를 그려서 초기 픽셀 수를 계산
    checkCtx.clearRect(0, 0, checkCanvas.width, checkCanvas.height);
    drawSingleSmudge(checkCtx, newSmudge1); // 계산용 캔버스에 먼지 그리기
    newSmudge1.initialPixelCount = countPixels(checkCtx); // 픽셀 수 계산하여 저장

    smudges.push(newSmudge1);
    
    // 대칭 먼지 생성 (반대편에)
    const mirrorX = isLeftSide ? 
        centerX + (centerX - x) :  // 왼쪽이면 오른쪽에 대칭
        centerX - (x - centerX);   // 오른쪽이면 왼쪽에 대칭
    
    // 대칭 먼지의 클라우드 파트들도 X축 대칭으로 조정
    const mirrorCloudParts = cloudParts.map(part => ({
        ...part,
        offsetX: -part.offsetX  // X축 반전
    }));
    
    const newSmudge2 = { 
        x: mirrorX, 
        y, 
        cloudParts: mirrorCloudParts, 
        initialPixelCount: newSmudge1.initialPixelCount, // 같은 픽셀 수
        side: isLeftSide ? 'right' : 'left' 
    };
    
    smudges.push(newSmudge2);
    
    maskCtx.clearRect(0, 0, maskCanvas.width, maskCanvas.height);
}

// 가상의 손수건 그리기 (이미지 기반)
function drawVirtualTowel(x, y) {
    ctx.save();
    
    const towelWidth = px(settings.towelWidth);
    const towelHeight = px(settings.towelHeight);
    
    if (hitboxImage) {
        // 히트박스 이미지 기반 손수건 그리기
        ctx.globalAlpha = 0.3;
        ctx.drawImage(hitboxImage, x - towelWidth/2, y - towelHeight/2, towelWidth, towelHeight);
        ctx.globalAlpha = 1.0;
    } else {
        // 이미지가 로드되지 않았을 때는 기존 방식 사용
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
    }

    ctx.restore();
}

// 먼지 이미지 로드
let dustImage = null;
const dustImg = new Image();
dustImg.onload = function() {
    dustImage = dustImg;
    console.log('먼지 이미지 로드 완료');
};
dustImg.src = '../image/dust.png'; // 먼지 이미지 경로

// 히트박스 이미지 로드
let hitboxImage = null;
const hitboxImg = new Image();
hitboxImg.onload = function() {
    hitboxImage = hitboxImg;
    console.log('히트박스 이미지 로드 완료');
};
hitboxImg.onerror = function() {
    console.warn('히트박스 이미지를 찾을 수 없습니다. 기본 동작으로 진행합니다.');
    hitboxImage = null; // 이미지가 없어도 게임은 계속 진행
};
hitboxImg.src = '../image/hitbox.png'; // 히트박스 이미지 경로

// ✨ 수정된 부분: 단일 먼지를 특정 컨텍스트에 그리는 함수 (이미지 기반)
function drawSingleSmudge(targetCtx, smudge) {
    const x = targetCtx.canvas.width - smudge.x;
    const y = smudge.y;
    
    if (dustImage) {
        // 이미지 기반 먼지 그리기
        for (const part of smudge.cloudParts) {
            const partX = x + part.offsetX - part.radius;
            const partY = y + part.offsetY - part.radius;
            const partSize = part.radius * 2;
            
            targetCtx.save();
            targetCtx.globalAlpha = 0.8;
            targetCtx.drawImage(dustImage, partX, partY, partSize, partSize);
            targetCtx.restore();
        }
    } else {
        // 이미지가 로드되지 않았을 때는 기존 방식 사용
        targetCtx.fillStyle = `rgba(64, 48, 32, 0.7)`;
        targetCtx.beginPath();
        for (const part of smudge.cloudParts) {
            // 세로로 긴 타원형으로 그리기
            targetCtx.save();
            targetCtx.translate(x + part.offsetX, y + part.offsetY);
            targetCtx.scale(0.6, 1.8); // 가로는 0.6배, 세로는 1.8배로 세로로 길게
            targetCtx.moveTo(part.radius, 0);
            targetCtx.arc(0, 0, part.radius, 0, Math.PI * 2);
            targetCtx.restore();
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

// 가운데 가상의 선 그리기 (지워지지 않음)
function drawCenterLine() {
    ctx.save();
    
    // 중앙선 위치
    const centerX = canvas.width / 2;
    
    // 그라데이션 효과로 예쁜 선 만들기
    const gradient = ctx.createLinearGradient(centerX - 3, 0, centerX + 3, 0);
    gradient.addColorStop(0, 'rgba(255, 255, 255, 0)');
    gradient.addColorStop(0.3, 'rgba(255, 255, 255, 0.8)');
    gradient.addColorStop(0.5, 'rgba(255, 255, 255, 1)');
    gradient.addColorStop(0.7, 'rgba(255, 255, 255, 0.8)');
    gradient.addColorStop(1, 'rgba(255, 255, 255, 0)');
    
    // 중앙선만 그리기
    ctx.fillStyle = gradient;
    ctx.fillRect(centerX - 3, 0, 6, canvas.height);
    
    ctx.restore();
}

// 손으로 닦기 (각 먼지를 개별적으로 처리)
function checkCleaning(hands, handedness) {
    if (smudges.length === 0) return;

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

        // MediaPipe의 handedness로 실제 왼손/오른손 구분 (미러링 때문에 반대)
        const handLabel = handedness[handIndex].label; // "Left" 또는 "Right"
        const isRightHand = handLabel === "Left"; // 미러링으로 인해 반대
        
        // 각 먼지와 개별적으로 충돌 검사 (손과 먼지의 위치가 같은 쪽일 때만)
        for (let smudgeIndex = smudges.length - 1; smudgeIndex >= 0; smudgeIndex--) {
            const s = smudges[smudgeIndex];
            
            // 먼지와 손이 같은 쪽에 있는지 확인
            const smudgeIsOnRight = s.side === 'right';
            if (isRightHand !== smudgeIsOnRight) {
                continue; // 다른 쪽 먼지는 건드릴 수 없음
            }
            
            const stw = px(settings.smudgeTargetWidth);
            const sth = px(settings.smudgeTargetHeight);
            const smudgeLeft = s.x - stw / 2;
            const smudgeRight = s.x + stw / 2;
            const smudgeTop = s.y - sth / 2;
            const smudgeBottom = s.y + sth / 2;

            if (towelLeft < smudgeRight && towelRight > smudgeLeft && towelTop < smudgeBottom && towelBottom > smudgeTop) {
                const handId = `hand_${handIndex}`;
                const currentPos = { x, y };
                
                if (lastHandPositions[handId]) {
                    const lastPos = lastHandPositions[handId];
                    const distance = Math.sqrt(Math.pow(currentPos.x - lastPos.x, 2) + Math.pow(currentPos.y - lastPos.y, 2));
                    const moveThreshold = Math.max(1, Math.floor(2 * layoutScale));
                    
                    if (distance > moveThreshold) {
                        const mirroredLastX = canvas.width - lastPos.x;
                        const mirroredCurrentX = canvas.width - currentPos.x;

                        const brushSize = Math.max(px(settings.brushSize), Math.max(6, px(10)));
                        const strokeCount = Math.max(1, Math.ceil(brushSize / 10));
                        
                        for (let i = 0; i < strokeCount; i++) {
                            maskCtx.beginPath();
                            maskCtx.moveTo(mirroredLastX, lastPos.y);
                            maskCtx.lineTo(mirroredCurrentX, currentPos.y);
                            maskCtx.strokeStyle = 'white';
                            maskCtx.lineWidth = brushSize;
                            maskCtx.lineCap = 'round';
                            maskCtx.lineJoin = 'round';
                            maskCtx.stroke();
                        }
                        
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
                            smudges.splice(smudgeIndex, 1); // 해당 먼지만 제거

                            break; 
                        }
                    }
                }
                lastHandPositions[handId] = currentPos;
            }
        }
    }
}

// Mediapipe 설정
const hands = new Hands({ locateFile: file => `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}` });

function applyHandsOptionsForViewport() {
    if (!hands || typeof hands.setOptions !== 'function') return;
    const mobileLike = isMobileViewport() || isCoarsePointer();
    hands.setOptions({
        maxNumHands: 2,
        modelComplexity: mobileLike ? 0 : 1,
        minDetectionConfidence: mobileLike ? 0.6 : 0.7,
        minTrackingConfidence: mobileLike ? 0.6 : 0.7
    });
}
applyHandsOptionsForViewport();

let layoutRefreshTimer = null;

async function refreshCameraAfterLayoutChange() {
    const prevW = canvas.width;
    const prevH = canvas.height;
    setCanvasSize();
    applyHandsOptionsForViewport();
    if (canvas.width === prevW && canvas.height === prevH) return;
    if (camera) {
        try {
            camera.stop();
        } catch (_) {}
        camera = null;
    }
    await startCamera();
    if (typeof isGameRunning !== 'undefined' && isGameRunning && timeLeft > 0) {
        smudges = [];
        lastHandPositions = {};
        if (typeof createSmudge === 'function') createSmudge();
    }
}

function scheduleGameLayoutRefresh() {
    clearTimeout(layoutRefreshTimer);
    layoutRefreshTimer = setTimeout(function () {
        refreshCameraAfterLayoutChange().catch(function (e) {
            console.warn('레이아웃 후 카메라 갱신:', e);
        });
    }, 320);
}

window.addEventListener('resize', scheduleGameLayoutRefresh);
if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', scheduleGameLayoutRefresh, { passive: true });
}
window.addEventListener('orientationchange', function () {
    setTimeout(scheduleGameLayoutRefresh, 200);
});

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
    
    // 가운데 가상의 선 그리기 (마스크 적용 후 - 지워지지 않음)
    drawCenterLine();

    if (results.multiHandLandmarks) {
        checkCleaning(results.multiHandLandmarks, results.multiHandedness);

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

// 카메라 설정 (화면 크기 기반 동적)
let camera = null;

function getCameraSize() {
    const { width: sw, height: sh } = getStageSize();
    if (sw < 8 || sh < 8) return { width: 1280, height: 720 };
    const aspect = sw / sh;
    const maxLong = isMobileViewport() || isCoarsePointer() ? 720 : 1280;
    let w;
    let h;
    if (aspect >= 1) {
        w = Math.min(maxLong, Math.max(480, sw));
        h = Math.round(w / aspect);
    } else {
        h = Math.min(maxLong, Math.max(480, sh));
        w = Math.round(h * aspect);
    }
    w = Math.max(2, Math.floor(w / 2) * 2);
    h = Math.max(2, Math.floor(h / 2) * 2);
    return { width: w, height: h };
}

function createCamera() {
    const { width, height } = getCameraSize();
    return new Camera(video, {
        onFrame: async () => {
            try {
                await hands.send({ image: video });
            } catch (error) {
                console.warn('⚠️ 카메라 프레임 처리 오류:', error);
            }
        },
        width,
        height
    });
}

async function startCamera() {
    try {
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
            alert('이 브라우저는 카메라를 지원하지 않습니다. Chrome, Edge, Firefox를 사용해주세요.');
            return;
        }
        setCanvasSize();
        camera = createCamera();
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
}

startCamera();

// 게임은 난이도 선택 후에 시작됩니다

// 일일 게임 횟수 체크 및 구독 유도
async function checkAndHandleGameLimit() {
    try {
        const { auth, db, doc, getDoc, setDoc, serverTimestamp } = await import("../FEGjs/firebase-config.js");
        
        // 오늘 날짜 문자열 생성
        function getTodayDateString() {
            const today = new Date();
            return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
        }
        
        // 일일 게임 횟수 가져오기
        async function getDailyGameCount() {
            try {
                const user = auth.currentUser;
                const today = getTodayDateString();
                
                if (!user) {
                    const savedDate = localStorage.getItem('lastGameDate');
                    if (savedDate === today) {
                        return parseInt(localStorage.getItem('dailyGameCount') || '0', 10);
                    }
                    return 0;
                }
                
                const dailyCountRef = doc(db, 'users', user.uid, 'dailyGameCount', today);
                const dailyCountDoc = await getDoc(dailyCountRef);
                
                if (dailyCountDoc.exists()) {
                    return dailyCountDoc.data().count || 0;
                }
                return 0;
            } catch (error) {
                console.error('일일 게임 횟수 가져오기 오류:', error);
                const today = getTodayDateString();
                const savedDate = localStorage.getItem('lastGameDate');
                if (savedDate === today) {
                    return parseInt(localStorage.getItem('dailyGameCount') || '0', 10);
                }
                return 0;
            }
        }
        
        // 일일 게임 횟수 증가
        async function incrementDailyGameCount() {
            try {
                const user = auth.currentUser;
                const today = getTodayDateString();
                
                if (!user) {
                    const savedDate = localStorage.getItem('lastGameDate');
                    if (savedDate === today) {
                        const currentCount = parseInt(localStorage.getItem('dailyGameCount') || '0', 10);
                        localStorage.setItem('dailyGameCount', String(currentCount + 1));
                    } else {
                        localStorage.setItem('lastGameDate', today);
                        localStorage.setItem('dailyGameCount', '1');
                    }
                    return;
                }
                
                const dailyCountRef = doc(db, 'users', user.uid, 'dailyGameCount', today);
                const dailyCountDoc = await getDoc(dailyCountRef);
                
                if (dailyCountDoc.exists()) {
                    const currentCount = dailyCountDoc.data().count || 0;
                    await setDoc(dailyCountRef, {
                        count: currentCount + 1,
                        lastPlayedAt: serverTimestamp(),
                        updatedAt: serverTimestamp()
                    }, { merge: true });
                } else {
                    await setDoc(dailyCountRef, {
                        count: 1,
                        date: today,
                        lastPlayedAt: serverTimestamp(),
                        createdAt: serverTimestamp(),
                        updatedAt: serverTimestamp()
                    });
                }
                
                localStorage.setItem('lastGameDate', today);
                const newCount = (dailyCountDoc.exists() ? (dailyCountDoc.data().count || 0) : 0) + 1;
                localStorage.setItem('dailyGameCount', String(newCount));
            } catch (error) {
                console.error('일일 게임 횟수 증가 오류:', error);
                const today = getTodayDateString();
                const savedDate = localStorage.getItem('lastGameDate');
                if (savedDate === today) {
                    const currentCount = parseInt(localStorage.getItem('dailyGameCount') || '0', 10);
                    localStorage.setItem('dailyGameCount', String(currentCount + 1));
                } else {
                    localStorage.setItem('lastGameDate', today);
                    localStorage.setItem('dailyGameCount', '1');
                }
            }
        }
        
        // 구독 상태 확인
        async function getUserSubscriptionStatus() {
            try {
                const user = auth.currentUser;
                
                if (!user) {
                    return localStorage.getItem('userSubscriptionStatus') || 'free';
                }
                
                const userDocRef = doc(db, 'users', user.uid, 'profile', 'basic');
                const userDoc = await getDoc(userDocRef);
                
                if (userDoc.exists()) {
                    const userData = userDoc.data();
                    return userData.subscriptionStatus || 'free';
                }
                
                return 'free';
            } catch (error) {
                console.error('구독 상태 확인 오류:', error);
                return localStorage.getItem('userSubscriptionStatus') || 'free';
            }
        }
        
        // 게임 횟수 증가
        await incrementDailyGameCount();
        
        // 현재 게임 횟수 확인
        const currentCount = await getDailyGameCount();
        const subscriptionStatus = await getUserSubscriptionStatus();
        
        // 구독하지 않은 사용자이고 3판 이상 플레이한 경우
        if (subscriptionStatus === 'free' && currentCount >= 3) {
            // 구독 유도 모달 표시
            const shouldSubscribe = confirm('하루 3판의 무료 게임을 모두 사용하셨습니다.\n프리미엄 구독을 하시면 무제한으로 게임을 즐기실 수 있습니다.\n구독 페이지로 이동하시겠습니까?');
            if (shouldSubscribe) {
                window.location.href = '../FEGhtml/fotal.html?fromGame=true';
            }
        }
    } catch (error) {
        console.error('게임 제한 체크 오류:', error);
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
    retryBtnNew.onclick = () => { location.reload(); };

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

retryBtn.onclick = () => { location.reload(); };

// 가이드 표시 여부 확인 함수
function checkShouldShowGuide() {
    const today = new Date().toDateString(); // 오늘 날짜 문자열
    const dontShowToday = localStorage.getItem('dontShowGuideToday');
    const lastDontShowDate = localStorage.getItem('lastDontShowDate');
    
    console.log('가이드 체크:', { today, dontShowToday, lastDontShowDate }); // 디버깅
    
    // 오늘 날짜와 저장된 날짜가 같고, 보지 않기가 체크되어 있으면 false
    if (dontShowToday === 'true' && lastDontShowDate === today) {
        console.log('오늘 하루 가이드 보지 않기 설정으로 가이드 숨김');
        return false;
    }
    
    // 날짜가 바뀌었으면 설정 초기화
    if (lastDontShowDate && lastDontShowDate !== today) {
        localStorage.removeItem('dontShowGuideToday');
        localStorage.removeItem('lastDontShowDate');
        console.log('날짜가 바뀌어 가이드 설정 초기화');
    }
    
    console.log('가이드를 표시합니다');
    return true;
}

// 페이지 로드 시 이벤트 리스너 설정
document.addEventListener('DOMContentLoaded', function() {
    // URL 파라미터가 있으면 가이드 체크 후 게임 시작
    if (difficultyFromUrl || levelFromUrl) {
        const shouldShowGuide = checkShouldShowGuide();
        if (shouldShowGuide) {
            // 초기 화면 숨기고 가이드 표시
            const startScreen = document.getElementById('startScreen');
            const guideScreen = document.getElementById('guideScreen');
            if (startScreen) {
                startScreen.style.display = 'none';
            }
            if (guideScreen) {
                guideScreen.style.display = 'flex';
                guideScreen.style.opacity = '0';
                setTimeout(() => {
                    guideScreen.style.opacity = '1';
                }, 100);
            }
        } else {
            // 가이드 없이 바로 게임 시작
            console.log(`URL 파라미터로 받은 레벨 ${currentLevel}로 바로 게임 시작`);
            const startScreen = document.getElementById('startScreen');
            const guideScreen = document.getElementById('guideScreen');
            if (startScreen) startScreen.style.display = 'none';
            if (guideScreen) guideScreen.style.display = 'none';
            startGameDirectly();
        }
    } else {
        // URL 파라미터가 없으면 초기 화면 표시
        const startScreen = document.getElementById('startScreen');
        const guideScreen = document.getElementById('guideScreen');
        if (startScreen) startScreen.style.display = 'flex';
        if (guideScreen) guideScreen.style.display = 'none';
    }
    
    
    const showGuideBtn = document.getElementById('showGuideBtn');
    if (showGuideBtn) {
        showGuideBtn.addEventListener('click', () => {
            const startScreen = document.getElementById('startScreen');
            const guideScreen = document.getElementById('guideScreen');
            if (startScreen) startScreen.style.display = 'none';
            if (guideScreen) {
                guideScreen.style.display = 'flex';
                guideScreen.style.opacity = '0';
                setTimeout(() => {
                    guideScreen.style.opacity = '1';
                }, 100);
            }
        });
    }
    
    const startBtn = document.getElementById('startBtn');
    if (startBtn) {
        startBtn.addEventListener('click', () => {
            // 체크박스 상태 확인
            const dontShowTodayCheckbox = document.getElementById('dontShowToday');
            if (dontShowTodayCheckbox && dontShowTodayCheckbox.checked) {
                // 오늘 날짜 저장
                const today = new Date().toDateString();
                localStorage.setItem('dontShowGuideToday', 'true');
                localStorage.setItem('lastDontShowDate', today);
                console.log('오늘 하루 가이드 보지 않기 설정 저장:', today);
            }
            
            const guideScreen = document.getElementById('guideScreen');
            
            // URL 파라미터가 있으면 바로 게임 시작
            if (difficultyFromUrl || levelFromUrl) {
                if (guideScreen) {
                    guideScreen.style.opacity = '0';
                    setTimeout(() => {
                        guideScreen.style.display = 'none';
                        startGameDirectly();
                    }, 500);
                } else {
                    startGameDirectly();
                }
            } else {
                if (guideScreen) {
                    guideScreen.style.opacity = '0';
                    setTimeout(() => {
                        guideScreen.style.display = 'none';
                        startGameAfterGuide();
                    }, 500);
                } else {
                    startGameAfterGuide();
                }
            }
        });
    }
});

// ===== Timer & Game Flow Fix =====
function startGame() {
  // 점수/상태 초기화가 필요하다면 여기서 수행
  // 예: score = 0; smudges = []; createSmudge(); 등

  if (isGameRunning) return; // 중복 시작 방지
  isGameRunning = true;

  // 난이도 세팅이 있다면 그 값을 우선 사용
  timeLeft = (typeof settings !== 'undefined' && settings.timeLimit) ? settings.timeLimit : (timeLeft || 90);
  if (timerEl) timerEl.textContent = `남은시간: ${Math.floor(timeLeft)}초`;

  // 기존 타이머 제거
  if (timerInterval) clearInterval(timerInterval);

  // 0.1초 단위로 감소
  timerInterval = setInterval(() => {
    if (!isGameRunning) return;

    timeLeft = Math.max(0, +(timeLeft - 0.1).toFixed(1));
    if (timerEl) timerEl.textContent = `남은시간: ${Math.floor(timeLeft)}초`;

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

async function endGame() {
  if (!isGameRunning) return;
  isGameRunning = false;

  if (timerInterval) {
    clearInterval(timerInterval);
    timerInterval = null;
  }

  if (timerEl) timerEl.textContent = `남은시간: 0초`;

  await checkAndHandleGameLimit();
  showGameEndButtons();
}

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
      if (timerEl) timerEl.textContent = `남은시간: ${Math.floor(timeLeft)}초`;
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
    
    currentDifficulty = difficultyFromUrl || (currentLevel <= 3 ? 'easy' : (currentLevel <= 6 ? 'normal' : 'hard'));
    
    // 시간 초기화
    timeLeft = settings.timeLimit;
    timerEl.textContent = `남은시간: ${timeLeft}초`;
    
    // 점수 초기화
    score = 0;
    scoreEl.textContent = "점수: 0";
    
    // 기존 먼지 제거
    smudges = [];
    
    // 화면 전환 (시작 화면과 가이드 화면 숨기고 게임 화면 표시)
    const startScreen = document.getElementById('startScreen');
    const guideScreen = document.getElementById('guideScreen');
    if (startScreen) startScreen.style.display = 'none';
    if (guideScreen) guideScreen.style.display = 'none';
    
    // game-wrapper는 항상 표시되어 있으므로 별도로 표시할 필요 없음
    
    // 첫 먼지 생성
    createSmudge();
    
    // 새로운 startGame 함수 호출
    startGame();
    
    console.log(`🎮 레벨 ${currentLevel} (${currentDifficulty || 'normal'}) 난이도로 게임 시작!`);
    console.log(`⏰ 시간: ${settings.timeLimit}초`);
    console.log(`🧽 손수건 크기: ${settings.towelWidth}x${settings.towelHeight}px`);
    console.log(`🧹 먼지 영역: ${settings.smudgeTargetWidth}x${settings.smudgeTargetHeight}px`);
    console.log(`🔢 먼지 조각 수: ${settings.smudgeParts}개`);
    console.log(`🖌️ 브러시 크기: ${settings.brushSize}px`);
    console.log(`✅ 클리어 임계값: ${Math.round(settings.clearThreshold * 100)}%`);
    console.log(`💰 점수 배수: ${settings.scoreMultiplier}x`);
}

/** 가이드 후 바로 시작 — 현재 레벨(URL·기본값) 그대로 사용 */
function startGameAfterGuide() {
    settings = getLevelSettings(currentLevel);
    currentDifficulty = currentLevel <= 3 ? 'easy' : (currentLevel <= 6 ? 'normal' : 'hard');
    if (levelDisplay) levelDisplay.textContent = `레벨: ${currentLevel}`;
    timeLeft = settings.timeLimit;
    if (timerEl) timerEl.textContent = `남은시간: ${timeLeft}초`;
    score = 0;
    if (scoreEl) scoreEl.textContent = '점수: 0';
    smudges = [];
    createSmudge();
    startGame();
    console.log(`게임 시작 (레벨 ${currentLevel})`);
}