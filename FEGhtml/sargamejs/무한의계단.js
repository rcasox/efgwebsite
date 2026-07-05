// 무한의 계단 게임 - 새로 시작
// 플레이어 고정, 월드가 반대 방향으로 스크롤되는 방식

// 게임 상수
const TILE_WIDTH = 160;  // 계단 가로 크기
const TILE_HEIGHT = 64;  // 계단 세로 크기
const SCROLL_DURATION = 200; // 스크롤 애니메이션 시간
const INITIAL_STAIRS = 400; // 초기 계단 개수

// 게임 상태
let gameState = {
    isActive: false,
    score: 0,
    combo: 0,
    maxCombo: 0,
    needDir: 'L', // 현재 요구 방향
    currentDir: 'L', // 현재 플레이어 방향 (스쿼트로 올라갈 방향)
    stepIndex: 0,
    worldOffset: { x: 0, y: 0 },
    targetOffset: { x: 0, y: 0 },
    isScrolling: false,
    path: [], // L/R 턴 시퀀스
    tiles: [], // 활성 타일들
    tilePool: [], // 타일 풀
    lastSquatTime: 0, // 마지막 스쿼트 감지 시간
    lastDirectionChangeTime: 0, // 마지막 방향 전환 시간
    gameOverTimer: 0, // 게임 오버 타이머 (5초)
    gameOverTimerId: null, // 타이머 ID
    timerDeadline: null, // === [2] deadline 방식 타이머 ===
    squatDetectedTime: 0, // 스쿼트 감지 시점의 타이머 시간
    perfect30Streak: 0 // 30점 연속 성공 횟수
};

// 스크롤 애니메이션
let scrollAnimation = {
    startTime: 0,
    startOffset: { x: 0, y: 0 },
    targetOffset: { x: 0, y: 0 },
    isAnimating: false
};

// MediaPipe 설정
let pose = null;
let camera = null;

// === [G1] Ghost state ===
const ghost = {
  enabled: true,       // 고스트 모드 전체 ON/OFF (데이터 없으면 자동 OFF)
  data: null,          // { t0, stepTimes[], timeScores?, lr? }
  startMs: null,       // 이번 판에서 고스트 시작 시각 (플레이어 첫 스쿼트와 동기화)
  idx: -1,             // 현재 재생된 마지막 고스트 스텝 인덱스
  el: null             // 화면에 표시할 고스트 마커 엘리먼트
};

// 플레이어 첫 스쿼트 시각(이번 판 기준)
let playerStartMs = null;

// 직전 플레이에서 기록할 버퍼 (이번 판 진행 중에 채우고 endGame()에서 저장)
let replayRecorder = {
  firstSquatMs: null,   // 이번 판 첫 스쿼트 시각(performance.now)
  stepTimes: [],        // 첫 스쿼트 기준 경과(ms) 배열
  timeScores: [],       // 선택: 시간점수 스냅샷
  lr: []                // 선택: L/R(연출용)
};

// === [G2] Save/Load ghost replay to localStorage ===
function saveGhostReplay() {
  if (replayRecorder.firstSquatMs == null || replayRecorder.stepTimes.length === 0) return;
  const ghostReplay = {
    t0: replayRecorder.firstSquatMs,
    stepTimes: replayRecorder.stepTimes,
    timeScores: replayRecorder.timeScores,
    lr: replayRecorder.lr
  };
  try {
    localStorage.setItem('ghostReplay:last', JSON.stringify(ghostReplay));
    // console.log('고스트 저장 완료', ghostReplay);
  } catch (e) { console.warn('고스트 저장 실패:', e); }
}

function loadGhostReplay() {
  try {
    const raw = localStorage.getItem('ghostReplay:last');
    if (!raw) {
      ghost.enabled = false;
      ghost.data = null;
      return;
    }
    ghost.data = JSON.parse(raw);
    ghost.enabled = !!(ghost.data && Array.isArray(ghost.data.stepTimes) && ghost.data.stepTimes.length);
  } catch (e) {
    console.warn('고스트 로드 실패:', e);
    ghost.enabled = false;
    ghost.data = null;
  }
}

// DOM 요소
const gameContainer = document.getElementById('gameContainer');
const worldContainer = document.getElementById('worldContainer');
const playerCharacter = document.getElementById('playerCharacter');
const playerVideo = document.getElementById('playerVideo');
const cameraBackground = document.getElementById('cameraBackground');
const scoreDisplay = document.getElementById('scoreDisplay');
const comboDisplay = document.getElementById('comboDisplay');
const directionDisplay = document.getElementById('directionDisplay');
const startScreen = document.getElementById('startScreen');
const gameOver = document.getElementById('gameOver');
const finalStats = document.getElementById('finalStats');
const keyboardTestUI = document.getElementById('keyboardTestUI');
const timerGauge = document.getElementById('timerGauge');
const timerBar = document.getElementById('timerBar');
const directionIndicator = document.getElementById('directionIndicator');

// 키보드 테스트 모드
let keyboardTestMode = false;

// === [3] Pose 처리 프레임 스로틀 (30fps) 적용 ===
let lastPoseTs = 0;
const poseIntervalMs = 33; // 30fps 정도

// === [5] 파티클 풀링 + animationend로 자동 반환 ===
const particlePool = [];

// === [6] UI 노드 재사용: 시간점수 박스 재활용 ===
const timeScoreBox = document.createElement('div');

// === [7] 카메라 단일 초기화 (중복 start 방지) ===
let cameraStarted = false;

// === [9] 디버그 로그 플래그 ===
const DEBUG = false;
const log = (...a) => { if (DEBUG) console.log('[stairs]', ...a); };

async function ensureCamera() {
    if (cameraStarted) return;
    initializePose();
    await startCamera();
    cameraStarted = true;
}
timeScoreBox.className = 'time-score-display';
Object.assign(timeScoreBox.style, {
    position: 'absolute',
    top: '20px', right: '20px',
    background: 'rgba(0,0,0,0.7)',
    padding: '10px 15px',
    borderRadius: '10px',
    fontSize: '1.2rem', fontWeight: '700',
    color: '#fff', zIndex: '100'
});
document.getElementById('gameContainer').appendChild(timeScoreBox);

function updateTimeScoreBox() {
    if (!gameState.timerDeadline) { timeScoreBox.style.display = 'none'; return; }
    const s = calculateTimeBasedScore();
    timeScoreBox.style.display = 'block';
    timeScoreBox.textContent = `시간점수: ${s}점`;
    timeScoreBox.style.border = `2px solid ${s === 30 ? '#44ff44' : s === 20 ? '#ffaa44' : '#ff4444'}`;
}

function getParticle(cls) {
    return particlePool.pop() || Object.assign(document.createElement('div'), { className: `particle ${cls}` });
}

function releaseParticle(p) {
    p.onanimationend = null;
    p.remove();
    particlePool.push(p);
}

function createBurst(cls, count, radiusBase, radiusRnd) {
    const rect = playerCharacter.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;

    for (let i = 0; i < count; i++) {
        const p = getParticle(cls);
        const angle = Math.random() * Math.PI * 2;
        const r = radiusBase + Math.random() * radiusRnd;
        p.style.left = `${cx + Math.cos(angle)*r}px`;
        p.style.top  = `${cy + Math.sin(angle)*r}px`;
        p.onanimationend = () => releaseParticle(p);
        document.body.appendChild(p);
    }
}

// 오디오 컨텍스트
let __audioContext = null;
function getAudioContext() {
    if (!__audioContext) {
        __audioContext = new (window.AudioContext || window.webkitAudioContext)();
    }
    return __audioContext;
}

// 사운드 재생
function playSound(frequency, duration, volume = 0.3) {
    try {
        const audioContext = getAudioContext();
        const oscillator = audioContext.createOscillator();
        const gainNode = audioContext.createGain();
        
        oscillator.connect(gainNode);
        gainNode.connect(audioContext.destination);
        
        oscillator.frequency.setValueAtTime(frequency, audioContext.currentTime);
        oscillator.type = 'sine';
        
        gainNode.gain.setValueAtTime(0, audioContext.currentTime);
        gainNode.gain.linearRampToValueAtTime(volume, audioContext.currentTime + 0.01);
        gainNode.gain.exponentialRampToValueAtTime(0.01, audioContext.currentTime + duration);
        
        oscillator.start(audioContext.currentTime);
        oscillator.stop(audioContext.currentTime + duration);
    } catch (error) {
        console.warn('사운드 재생 실패:', error);
    }
}

// === [2] 타이머 setTimeout 제거 → deadline 방식으로 변경 ===
function resetGameOverTimer() {
    gameState.timerDeadline = performance.now() + 5000;
    updateTimerGauge();
}

// 타이머 게이지 업데이트
function updateTimerGauge() {
    if (!timerBar) return;
    
    // === [2] deadline 방식 타이머 처리 ===
    if (!gameState.timerDeadline) {
        timerBar.style.width = '0%';
        return;
    }
    
    const percentage = (gameState.gameOverTimer / 5.0) * 100;
    timerBar.style.width = percentage + '%';
    
    // 위험 구간 (1초 이하)에서 빨간색
    if (gameState.gameOverTimer <= 1.0) {
        timerBar.style.backgroundColor = '#ff4444';
    } else if (gameState.gameOverTimer <= 2.5) {
        timerBar.style.backgroundColor = '#ffaa44';
    } else {
        timerBar.style.backgroundColor = '#44ff44';
    }
}

// 타이머 감소 (게임 루프에서 호출)
// === [2] 타이머 deadline 방식으로 변경 ===
function updateGameOverTimer(nowMs) {
    if (!gameState.isActive || !gameState.timerDeadline) return;
    const remain = Math.max(0, (gameState.timerDeadline - nowMs) / 1000);
    gameState.gameOverTimer = remain;
    updateTimerGauge();
    if (remain <= 0) endGame();
}

// 스텝 벡터 계산 - 핵심 로직
function computeStepVector(dir) {
    // L이면 왼쪽으로 계단 생성 (플레이어가 왼쪽으로 올라감)
    // R이면 오른쪽으로 계단 생성 (플레이어가 오른쪽으로 올라감)
    if (dir === 'L') {
        return { x: -TILE_WIDTH, y: -TILE_HEIGHT };
    } else if (dir === 'R') {
        return { x: TILE_WIDTH, y: -TILE_HEIGHT };
    }
    return { x: 0, y: 0 };
}

// 경로 생성
function generatePath(length) {
    const path = [];
    for (let i = 0; i < length; i++) {
        path.push(Math.random() < 0.5 ? 'L' : 'R');
    }
    return path;
}

// 타일 생성
function createTile(x, y) {
    let tile = gameState.tilePool.pop();
    if (!tile) {
        tile = document.createElement('div');
        tile.className = 'stair-tile';
    }
    
    tile.style.left = x + 'px';
    tile.style.top = y + 'px';
    tile.style.display = 'block';
    
    worldContainer.appendChild(tile);
    return tile;
}

// 타일 회수
function recycleTile(tile) {
    if (tile && tile.parentNode) {
        tile.parentNode.removeChild(tile);
        tile.style.display = 'none';
        gameState.tilePool.push(tile);
    }
}

// 모든 타일 초기화
function clearAllTiles() {
    gameState.tiles.forEach(tile => {
        if (tile && tile.parentNode) {
            tile.parentNode.removeChild(tile);
        }
    });
    gameState.tiles = [];
    gameState.tilePool = [];
    console.log('모든 계단 초기화 완료');
}

// 초기 계단 생성
function spawnInitialStairs() {
    const startX = window.innerWidth / 2 - TILE_WIDTH / 2;
    const startY = window.innerHeight - TILE_HEIGHT;
    
    let currentX = startX;
    let currentY = startY;
    
    // 첫 번째 계단 (시작점)
    const firstTile = createTile(currentX, currentY);
    gameState.tiles.push(firstTile);
    
    // 나머지 계단들
    for (let i = 1; i < INITIAL_STAIRS; i++) {
        const dir = gameState.path[i-1] || 'L';
        const stepVector = computeStepVector(dir);
        currentX += stepVector.x;
        currentY += stepVector.y;
        
        const tile = createTile(currentX, currentY);
        gameState.tiles.push(tile);
    }
}

// 다음 계단 추가
function appendNextStair() {
    if (gameState.tiles.length === 0) return;
    
    const lastTile = gameState.tiles[gameState.tiles.length - 1];
    const lastX = parseInt(lastTile.style.left);
    const lastY = parseInt(lastTile.style.top);
    
    const dir = gameState.path[gameState.stepIndex] || 'L';
    const stepVector = computeStepVector(dir);
    
    const newX = lastX + stepVector.x;
    const newY = lastY + stepVector.y;
    
    const tile = createTile(newX, newY);
    gameState.tiles.push(tile);
    
    console.log(`새 계단 추가: 방향=${dir}, stepIndex=${gameState.stepIndex}, 위치=(${newX}, ${newY})`);
}

// 타일 정리
// === [1] cleanupTiles 수정: 월드 오프셋 반영하여 메모리 누수 방지 ===
function cleanupTiles() {
    const screenH = window.innerHeight;
    const offY = gameState.worldOffset.y;
    const rmIdx = [];

    gameState.tiles.forEach((tile, i) => {
        const tileY = parseInt(tile.style.top, 10) + offY;
        if (tileY > screenH + TILE_HEIGHT * 2) rmIdx.push(i);
    });

    for (let i = rmIdx.length - 1; i >= 0; i--) {
        recycleTile(gameState.tiles[rmIdx[i]]);
        gameState.tiles.splice(rmIdx[i], 1);
    }
}

// 스크롤 애니메이션 시작
function startScrollAnimation(targetOffset) {
    scrollAnimation.startTime = Date.now();
    scrollAnimation.startOffset = { ...gameState.worldOffset };
    scrollAnimation.targetOffset = { ...targetOffset };
    scrollAnimation.isAnimating = true;
    gameState.isScrolling = true;
}

// 이징 함수
function easeOutCubic(t) {
    return 1 - Math.pow(1 - t, 3);
}

// 스크롤 애니메이션 업데이트
function updateScrollAnimation() {
    if (!scrollAnimation.isAnimating) return;
    
    const elapsed = Date.now() - scrollAnimation.startTime;
    const progress = Math.min(elapsed / SCROLL_DURATION, 1);
    const easedProgress = easeOutCubic(progress);
    
    gameState.worldOffset.x = scrollAnimation.startOffset.x + 
        (scrollAnimation.targetOffset.x - scrollAnimation.startOffset.x) * easedProgress;
    gameState.worldOffset.y = scrollAnimation.startOffset.y + 
        (scrollAnimation.targetOffset.y - scrollAnimation.startOffset.y) * easedProgress;
    
    // === [4] GPU 성능 향상: translate3d + will-change 적용 ===
    // === [10] 드리프트 방지: worldOffset 정수화 ===
    gameState.worldOffset.x = Math.round(gameState.worldOffset.x);
    gameState.worldOffset.y = Math.round(gameState.worldOffset.y);
    worldContainer.style.transform = `translate3d(${gameState.worldOffset.x}px, ${gameState.worldOffset.y}px, 0)`;
    
    if (progress >= 1) {
        scrollAnimation.isAnimating = false;
        gameState.isScrolling = false;
        onScrollEnd();
    }
}

// 시간 기반 점수 계산
function calculateTimeBasedScore() {
    // 스쿼트 감지 시점의 타이머 시간 사용
    const remainingTime = gameState.squatDetectedTime;
    
    // 디버그 로그 제거 (성능 최적화)
    // console.log(`점수 계산: 감지시점 타이머=${remainingTime.toFixed(2)}초`);
    
    if (remainingTime >= 2.5) {
        return 30; // 5초~2.5초: 30점
    } else if (remainingTime >= 1.0) {
        return 20; // 2.5초~1초: 20점
    } else {
        return 10; // 1초~0초: 10점
    }
}

// 스크롤 완료 처리
function onScrollEnd() {
    // 시간 기반 점수 계산
    const timeScore = calculateTimeBasedScore();
    gameState.score += timeScore;
    gameState.combo += 1;
    gameState.maxCombo = Math.max(gameState.maxCombo, gameState.combo);
    
    // 다음 요구 방향 설정 (stepIndex 증가 전에 설정)
    if (gameState.stepIndex + 1 < gameState.path.length) {
        gameState.needDir = gameState.path[gameState.stepIndex + 1];
    } else {
        // 경로 재생성
        gameState.path = generatePath(50);
        gameState.stepIndex = 0;
        gameState.needDir = gameState.path[0];
        console.log('경로 재생성:', gameState.path.slice(0, 5).join(','));
    }
    
    gameState.stepIndex += 1; // stepIndex는 마지막에 증가
    
    // UI 업데이트
    updateUI();
    
    // 타일 정리 및 새 타일 추가
    cleanupTiles();
    appendNextStair();
    
    // === [G8] 앞쪽 타일 프리페치 ===
    ensureFrontBuffer(60);
    
    // 성공 사운드 (점수에 따라 다른 음높이)
    const soundFreq = timeScore === 30 ? 1000 : timeScore === 20 ? 800 : 600;
    playSound(soundFreq, 0.2, 0.3);
    
    // 디버그 로그 제거 (성능 최적화)
    // console.log(`스크롤 완료! 시간점수: ${timeScore}, 총점수: ${gameState.score}, 콤보: ${gameState.combo}, 다음방향: ${gameState.needDir}`);
}

// 스텝 트리거
function triggerStep(inputDir) {
    if (!gameState.isActive || gameState.isScrolling) {
        return;
    }
    
    // 디버그 로그 제거 (성능 최적화)
    // console.log(`입력: ${inputDir}, 요구: ${gameState.needDir}`);
    
    if (inputDir !== gameState.needDir) {
        // console.log(`오입력! 입력=${inputDir}, 요구=${gameState.needDir}`);
        return failStep();
    }
    
    // 정답 - 스크롤 시작
    const stepVector = computeStepVector(gameState.needDir);
    const newTargetOffset = {
        x: gameState.targetOffset.x - stepVector.x,
        y: gameState.targetOffset.y - stepVector.y
    };
    
    gameState.targetOffset = newTargetOffset;
    startScrollAnimation(newTargetOffset);
    
    // 플레이어 점프 애니메이션
    playerCharacter.classList.add('jumping');
    setTimeout(() => {
        playerCharacter.classList.remove('jumping');
    }, 200);
    
    // 스쿼트 이펙트
    createSquatEffect();
    showSquatText();
    
    // 30점 연속 성공 체크
    checkPerfect30Streak();
    
    // === [G5] 스텝 기록 ===
    recordStepSnapshot(gameState.currentDir); // 또는 expectedDir (연출용)
}

// 실패 처리
function failStep() {
    console.log('실패! 게임 오버');
    
    gameState.combo = 0;
    
    // 플레이어 흔들림
    playerCharacter.classList.add('shaking');
    setTimeout(() => {
        playerCharacter.classList.remove('shaking');
    }, 300);
    
    // 실패 사운드
    playSound(200, 0.5, 0.3);
    
    // 게임 오버
    setTimeout(() => {
        endGame();
    }, 500);
}

// 스쿼트 이펙트 생성
function createSquatEffect() {
    const effect = document.createElement('div');
    effect.className = 'squat-effect';
    
    const playerRect = playerCharacter.getBoundingClientRect();
    const gameRect = gameContainer.getBoundingClientRect();
    
    effect.style.left = (playerRect.left - gameRect.left + playerRect.width / 2) + 'px';
    effect.style.top = (playerRect.top - gameRect.top + playerRect.height / 2) + 'px';
    
    gameContainer.appendChild(effect);
    
    // 스쿼트 파티클 효과 추가
    createSquatParticles();
    
    setTimeout(() => {
        if (effect.parentNode) {
            effect.parentNode.removeChild(effect);
        }
    }, 500);
}

// === [5] 스쿼트 파티클 생성 (풀링 시스템) ===
function createSquatParticles() {
    createBurst('squat-particle', 8, 30, 20);
}

// 스쿼트 텍스트 표시
function showSquatText() {
    const existingText = document.querySelector('.squat-text');
    if (existingText) {
        existingText.remove();
    }
    
    const squatText = document.createElement('div');
    squatText.className = 'squat-text';
    squatText.textContent = '스텝!';
    
    gameContainer.appendChild(squatText);
    
    setTimeout(() => {
        if (squatText.parentNode) {
            squatText.parentNode.removeChild(squatText);
        }
    }, 1000);
}

// 방향 전환 이펙트
function showDirectionChange() {
    const effect = document.createElement('div');
    effect.className = 'direction-change-effect';
    effect.textContent = `방향 전환: ${gameState.currentDir === 'L' ? '왼쪽' : '오른쪽'}`;
    effect.style.cssText = `
        position: absolute;
        top: 50%;
        left: 50%;
        transform: translate(-50%, -50%);
        background: rgba(255, 215, 0, 0.9);
        color: #000;
        padding: 20px 30px;
        border-radius: 15px;
        font-size: 2rem;
        font-weight: 900;
        text-align: center;
        z-index: 200;
        animation: directionChangePulse 1s ease-out;
    `;
    
    // CSS 애니메이션 추가
    const style = document.createElement('style');
    style.textContent = `
        @keyframes directionChangePulse {
            0% { transform: translate(-50%, -50%) scale(0.5); opacity: 0; }
            50% { transform: translate(-50%, -50%) scale(1.2); opacity: 1; }
            100% { transform: translate(-50%, -50%) scale(1); opacity: 0; }
        }
    `;
    document.head.appendChild(style);
    
    document.getElementById('gameContainer').appendChild(effect);
    
    // 방향 전환 파티클 효과 추가
    createDirectionParticles();
    
    setTimeout(() => {
        if (effect.parentNode) {
            effect.parentNode.removeChild(effect);
        }
    }, 1000);
}

// === [5] 방향 전환 파티클 생성 (풀링 시스템) ===
function createDirectionParticles() {
    createBurst('direction-particle', 12, 50, 40);
}

// 30점 연속 성공 체크 및 특별 효과
function checkPerfect30Streak() {
    const currentScore = calculateTimeBasedScore();
    
    if (currentScore === 30) {
        gameState.perfect30Streak++;
        console.log(`30점 연속 성공: ${gameState.perfect30Streak}번째`);
        
        // 10번 이상 연속 성공 시 특별 효과
        if (gameState.perfect30Streak >= 50) {
            createGoldParticles();
            addPlayerGlow();
            console.log(`🔥 30점 ${gameState.perfect30Streak}연속! 황금 효과!`);
        }
    } else {
        // 30점이 아니면 연속 카운트 리셋
        if (gameState.perfect30Streak > 0) {
            console.log(`30점 연속 끊김: ${gameState.perfect30Streak}번에서 리셋`);
            gameState.perfect30Streak = 0;
            removePlayerGlow();
        }
    }
}

// === [5] 황금 파티클 생성 (풀링 시스템) ===
function createGoldParticles() {
    createBurst('gold-particle', 15, 40, 30);
}

// 플레이어 빛나는 효과 추가
function addPlayerGlow() {
    // 기존 빛나는 효과 제거
    removePlayerGlow();
    
    const glow = document.createElement('div');
    glow.className = 'player-glow';
    glow.id = 'playerGlow';
    
    playerCharacter.appendChild(glow);
}

// 플레이어 빛나는 효과 제거
function removePlayerGlow() {
    const existingGlow = document.getElementById('playerGlow');
    if (existingGlow && existingGlow.parentNode) {
        existingGlow.parentNode.removeChild(existingGlow);
    }
}

// UI 업데이트
function updateUI() {
    scoreDisplay.textContent = `점수: ${gameState.score}`;
    comboDisplay.textContent = `콤보: ${gameState.combo}`;
    directionDisplay.textContent = `현재 방향: ${gameState.currentDir === 'L' ? '왼쪽' : '오른쪽'}`;
    directionIndicator.textContent = gameState.currentDir === 'L' ? '←' : '→';
    console.log(`화살표 업데이트: ${gameState.currentDir} -> ${directionIndicator.textContent}`);
    
    // === [6] UI 노드 재사용: 시간점수 박스 재활용 ===
    updateTimeScoreBox();
}

// MediaPipe Pose 설정
function initializePose() {
    console.log('MediaPipe Pose 초기화 시작...');
    
    try {
        pose = new Pose({
            locateFile: (file) => {
                return `https://cdn.jsdelivr.net/npm/@mediapipe/pose/${file}`;
            }
        });

        pose.setOptions({
            modelComplexity: 0, // 0으로 변경 (가장 빠름)
            smoothLandmarks: false, // 스무딩 비활성화 (성능 향상)
            enableSegmentation: false,
            smoothSegmentation: false,
            minDetectionConfidence: 0.3, // 0.3으로 낮춤 (더 빠른 감지)
            minTrackingConfidence: 0.3 // 0.3으로 낮춤 (더 빠른 추적)
        });

        pose.onResults((results) => {
            onResults(results);
        });
        
        console.log('MediaPipe Pose 초기화 완료');
    } catch (error) {
        console.error('MediaPipe 초기화 실패:', error);
    }
}

// 각도 계산
function calculateAngle(a, b, c) {
    if (!a || !b || !c || 
        typeof a.x === 'undefined' || typeof a.y === 'undefined' ||
        typeof b.x === 'undefined' || typeof b.y === 'undefined' ||
        typeof c.x === 'undefined' || typeof c.y === 'undefined') {
        return 180;
    }
    
    const radians = Math.atan2(c.y - b.y, c.x - b.x) - Math.atan2(a.y - b.y, a.x - b.x);
    let angle = Math.abs(radians * 180.0 / Math.PI);
    if (angle > 180.0) {
        angle = 360 - angle;
    }
    return angle;
}

// T자 자세 감지 (방향 전환 + 중복처리 방지)
function detectTShape(landmarks) {
    if (!landmarks || landmarks.length === 0) {
        return false;
    }
    
    // 중복처리 방지: 1초 쿨다운
    const currentTime = Date.now();
    if (currentTime - gameState.lastDirectionChangeTime < 1000) {
        return false; // 1초 이내면 무시
    }
    
    const leftShoulder = landmarks[11];
    const rightShoulder = landmarks[12];
    const leftElbow = landmarks[13];
    const rightElbow = landmarks[14];
    const leftWrist = landmarks[15];
    const rightWrist = landmarks[16];
    const leftHip = landmarks[23];
    const rightHip = landmarks[24];
    
    if (!leftShoulder || !rightShoulder || !leftElbow || !rightElbow || 
        !leftWrist || !rightWrist || !leftHip || !rightHip) {
        return false;
    }
    
    // 양팔이 수평으로 벌어져 있는지 확인
    const leftArmAngle = calculateAngle(leftShoulder, leftElbow, leftWrist);
    const rightArmAngle = calculateAngle(rightShoulder, rightElbow, rightWrist);
    
    // 어깨와 팔꿈치, 손목이 거의 일직선 (T자) - 기준 완화
    const armStraightThreshold = 150; // 150도 이상이면 팔이 쭉 뻗음 (160→150)
    const leftArmStraight = leftArmAngle > armStraightThreshold;
    const rightArmStraight = rightArmAngle > armStraightThreshold;
    
    // 양팔이 모두 쭉 뻗어있고, 어깨보다 높게 올라가 있으면 T자 - 기준 완화
    const leftArmUp = leftWrist.y < leftShoulder.y + 50; // 50px 여유 (기존: 정확히 어깨 위)
    const rightArmUp = rightWrist.y < rightShoulder.y + 50; // 50px 여유
    
    const isTShape = leftArmStraight && rightArmStraight && leftArmUp && rightArmUp;
    
    if (isTShape) {
        // 방향 전환 감지 시간 기록
        gameState.lastDirectionChangeTime = currentTime;
    }
    
    return isTShape;
}

// 스쿼트 감지 (올라가기)
function detectSquat(landmarks) {
    if (!landmarks || landmarks.length === 0) {
        return null;
    }
    
    // 중복처리 방지: 1초 쿨다운
    const currentTime = Date.now();
    if (currentTime - gameState.lastSquatTime < 1000) {
        return null; // 1초 이내면 무시
    }
    
    const leftHip = landmarks[23];
    const rightHip = landmarks[24];
    const leftKnee = landmarks[25];
    const rightKnee = landmarks[26];
    const leftAnkle = landmarks[27];
    const rightAnkle = landmarks[28];
    
    if (!leftHip || !rightHip || !leftKnee || !rightKnee || !leftAnkle || !rightAnkle) {
        return null;
    }
    
    const leftKneeAngle = calculateAngle(leftHip, leftKnee, leftAnkle);
    const rightKneeAngle = calculateAngle(rightHip, rightKnee, rightAnkle);
    
    const squatThreshold = 130; // 120 → 130으로 완화 (더 널널하게)
    const leftSquat = leftKneeAngle < squatThreshold;
    const rightSquat = rightKneeAngle < squatThreshold;
    
    // 양쪽 무릎이 모두 굽혀져야 스쿼트로 인정
    if (leftSquat && rightSquat) {
        // 스쿼트 감지 시간 기록
        gameState.lastSquatTime = currentTime;
        
        // 스쿼트 감지 시점의 타이머 시간 저장 (점수 계산용)
        gameState.squatDetectedTime = gameState.gameOverTimer;
        
        // 첫 스쿼트인지 확인 (타이머가 아직 시작되지 않았을 때)
        if (gameState.gameOverTimerId === null) {
            // console.log('첫 스쿼트 감지! 타이머 시작');
        }
        
        // 게임 오버 타이머 리셋 (첫 스쿼트든 아니든)
        resetGameOverTimer();
        
        // === [G4] 첫 스쿼트 동기화 ===
        onFirstSquatSync();
        
        // 현재 플레이어 방향으로 올라가기
        return gameState.currentDir;
    }
    
    return null;
}

// 포즈 결과 처리
function onResults(results) {
    // 게임이 활성화되지 않았으면 완전히 무시
    if (!gameState.isActive) {
        return;
    }
    
    if (results.poseLandmarks && results.poseLandmarks.length > 0) {
        // T자 자세 감지 (방향 전환)
        if (detectTShape(results.poseLandmarks)) {
            // 방향 전환
            gameState.currentDir = gameState.currentDir === 'L' ? 'R' : 'L';
            // console.log(`방향 전환! 현재 방향: ${gameState.currentDir}`);
            
            // UI 업데이트 (화살표 포함)
            updateUI();
            
            // 방향 전환 이펙트
            showDirectionChange();
            return;
        }
        
        // 스쿼트 감지 (올라가기)
        const direction = detectSquat(results.poseLandmarks);
        if (direction) {
            triggerStep(direction);
        }
    }
}

// 카메라 시작
async function startCamera() {
    try {
        console.log('카메라 시작 시도...');
        
        // 기존 카메라가 있으면 정리
        if (camera) {
            try {
                camera.stop();
            } catch (error) {
                console.warn('기존 카메라 정리 중 오류:', error);
            }
        }
        
        if (!pose) {
            initializePose();
        }
        
        await new Promise(resolve => setTimeout(resolve, 1000));
        
        const stream = await navigator.mediaDevices.getUserMedia({
            video: { width: 640, height: 480 }
        });
        
        // 카메라 스트림을 배경과 플레이어 비디오에 모두 적용
        cameraBackground.srcObject = stream;
        playerVideo.srcObject = stream;
        
        // === [3] Pose 처리 프레임 스로틀 (30fps) 적용 ===
        camera = new Camera(cameraBackground, {
            onFrame: async () => {
                const now = performance.now();
                if (gameState.isActive && pose && now - lastPoseTs >= poseIntervalMs) {
                    lastPoseTs = now;
                    try { await pose.send({ image: cameraBackground }); } catch {}
                }
            },
            width: 640, height: 480
        });
        
        await camera.start();
        console.log('카메라 시작 완료');
        
    } catch (error) {
        console.error('카메라 시작 실패:', error);
        alert('카메라 시작에 실패했습니다. 카메라 권한을 확인해주세요.');
    }
}

// 게임 루프 (성능 최적화)
let lastFrameTime = 0;
const targetFPS = 60; // 30fps로 제한 (성능 향상)
const frameInterval = 1000 / targetFPS;

// === [2] gameLoop deadline 방식으로 변경 ===
function gameLoop(now = performance.now()) {
    if (!gameState.isActive) return;
    if (now - lastFrameTime < frameInterval) return requestAnimationFrame(gameLoop);
    lastFrameTime = now;

    updateScrollAnimation();
    updateGameOverTimer(now);
    updateGhost(now);
    updateGhostDiffUI(now);
    requestAnimationFrame(gameLoop);
}

// 게임 시작
function startGame() {
    startScreen.style.display = 'none';
    
    gameState.isActive = true;
    gameState.score = 0;
    gameState.combo = 0;
    gameState.maxCombo = 0;
    gameState.stepIndex = 0;
    gameState.worldOffset = { x: 0, y: 0 };
    gameState.targetOffset = { x: 0, y: 0 };
    gameState.isScrolling = false;
    gameState.path = generatePath(50);
    gameState.needDir = gameState.path[0];
    gameState.currentDir = gameState.path[0]; // 첫 계단 방향으로 초기화
    gameState.tiles = [];
    gameState.tilePool = [];
    gameState.lastSquatTime = 0;
    gameState.lastDirectionChangeTime = 0;
    gameState.gameOverTimer = 5.0; // 5초로 수정
    gameState.gameOverTimerId = null;
    gameState.squatDetectedTime = 0;
    gameState.perfect30Streak = 0;
    
    // === [2] deadline 타이머 초기화 ===
    gameState.timerDeadline = null;
    
    // === [G3] 고스트 초기화 ===
    replayRecorder = { firstSquatMs: null, stepTimes: [], timeScores: [], lr: [] };
    playerStartMs = null;
    ghost.startMs = null;
    ghost.idx = -1;
    
    loadGhostReplay();     // localStorage에서 직전 플레이 불러오기
    ensureGhostEl();       // 고스트 마커 준비
    
    // === [G10] 고스트 데이터 없음 안내 ===
    if (!ghost.enabled) {
      const notice = document.createElement('div');
      notice.textContent = '👻 첫 플레이입니다. 고스트가 없습니다.';
      notice.style.cssText = `
        position:absolute; top:30%; left:50%; transform:translateX(-50%);
        font-size:1rem; color:#9ad; background:rgba(0,0,0,.55);
        padding:12px 18px; border-radius:10px; border:1px solid #4ECDC4;
      `;
      gameContainer.appendChild(notice);
      setTimeout(()=>notice.remove(), 2000);
    }
    
    // 타이머 초기화 (기존 타이머 정리)
    if (gameState.gameOverTimerId) {
        clearTimeout(gameState.gameOverTimerId);
        gameState.gameOverTimerId = null;
    }
    
    spawnInitialStairs();
    updateUI();
    updateTimerGauge(); // 게이지 초기화 (0%로 설정)
    // 첫 스쿼트 완료 후 타이머 시작 (초기 타이머 시작 제거)
    
    // === [7] 카메라 단일 초기화 (중복 start 방지) ===
    ensureCamera();
    gameLoop();
    
    console.log('무한의 계단 게임 시작!');
}

// 게임 종료
function endGame() {
    gameState.isActive = false;
    
    // 타이머 정리 (기존 setTimeout 방식)
    if (gameState.gameOverTimerId) {
        clearTimeout(gameState.gameOverTimerId);
        gameState.gameOverTimerId = null;
    }
    
    // === [2] deadline 타이머 정리 ===
    gameState.timerDeadline = null;
    
    if (camera) {
        try {
            camera.stop();
        } catch (error) {
            console.warn('카메라 중지 중 오류:', error);
        }
    }
    
    if (__audioContext) {
        try {
            __audioContext.close();
            __audioContext = null;
        } catch (error) {
            console.warn('오디오 컨텍스트 정리 중 오류:', error);
        }
    }
    
    clearAllTiles();
    worldContainer.style.transform = 'translate3d(0px, 0px, 0)';
    updateTimerGauge(); // 게이지 초기화 (0%로 설정)
    
    finalStats.innerHTML = `
        최종 점수: ${gameState.score}<br>
        최고 콤보: ${gameState.maxCombo}
    `;
    
    gameOver.style.display = 'flex';
    
    // === [G6] 고스트 자동 저장 ===
    saveGhostReplay();
    
    console.log('게임 종료!');
}

// 게임 재시작
function restartGame() {
    gameOver.style.display = 'none';
    
    // === [7] 카메라 상태 초기화 ===
    cameraStarted = false;
    
    gameState.isActive = false;
    gameState.score = 0;
    gameState.combo = 0;
    gameState.maxCombo = 0;
    gameState.stepIndex = 0;
    gameState.worldOffset = { x: 0, y: 0 };
    gameState.targetOffset = { x: 0, y: 0 };
    gameState.isScrolling = false;
    gameState.tiles = [];
    gameState.tilePool = [];
    gameState.lastSquatTime = 0;
    gameState.lastDirectionChangeTime = 0;
    gameState.gameOverTimer = 5.0; // 5초로 수정
    gameState.gameOverTimerId = null;
    gameState.squatDetectedTime = 0;
    gameState.perfect30Streak = 0;
    
    // === [2] deadline 타이머 초기화 ===
    gameState.timerDeadline = null;
    
    scrollAnimation.isAnimating = false;
    worldContainer.style.transform = 'translate3d(0px, 0px, 0)';
    updateUI();
    updateTimerGauge(); // 게이지 초기화 (0%로 설정)
    
    // === [7] 카메라 재시작 (단일 초기화) ===
    ensureCamera();
    startGame();
}

// 메인으로 돌아가기
function goHome() {
    window.location.href = '../fotal.html';
}

// 키보드 테스트 모드
function toggleKeyboardTest() {
    keyboardTestMode = !keyboardTestMode;
    const status = keyboardTestMode ? 'ON' : 'OFF';
    console.log(`키보드 테스트 모드: ${status}`);
    
    keyboardTestUI.style.display = keyboardTestMode ? 'block' : 'none';
}

// === [G3] 고스트 마커 준비 ===
function ensureGhostEl() {
  if (ghost.el) return;
  const el = document.createElement('div');
  el.style.cssText = `
    position:absolute; width:40px; height:40px; border-radius:50%;
    border:3px solid rgba(0,255,255,.95); background:rgba(0,255,255,.25);
    box-shadow:0 0 12px rgba(0,255,255,.6);
    pointer-events:none; z-index:26; transform:translate(-9999px,-9999px);
  `;
  gameContainer.appendChild(el);
  ghost.el = el;
}

// === [G4] 첫 스쿼트 동기화 ===
function onFirstSquatSync() {
  const now = performance.now();
  if (playerStartMs == null) playerStartMs = now;

  // 리플레이 기록 시작 기준 시각
  if (replayRecorder.firstSquatMs == null) replayRecorder.firstSquatMs = now;

  // 고스트 데이터가 있으면 동시에 0에서 시작
  if (ghost.enabled && ghost.data && ghost.startMs == null) {
    ghost.startMs = now;
    ghost.idx = -1;
  }
}

// === [G5] 스텝 기록 유틸 ===
function recordStepSnapshot(dirForViz) {
  if (replayRecorder.firstSquatMs == null) return; // 첫 스쿼트 전이면 무시
  const now = performance.now();
  const elapsed = Math.max(0, now - replayRecorder.firstSquatMs); // ms
  replayRecorder.stepTimes.push(Math.round(elapsed));
  // 선택: 시간점수 스냅(현재 설계대로면 onScrollEnd에서 계산되므로, 직전 값 사용 or  calculateTimeBasedScore() 호출)
  const s = calculateTimeBasedScore ? calculateTimeBasedScore() : 0;
  replayRecorder.timeScores.push(s);
  // 선택: L/R 기록(연출용)
  if (dirForViz) replayRecorder.lr.push(dirForViz);
}

// === [G7] 루프에서 고스트 진행/렌더 ===
function updateGhost(now) {
  if (!ghost.enabled || !ghost.data || !ghost.data.stepTimes) return;
  if (ghost.startMs == null || !ghost.el) return;

  const elapsed = now - ghost.startMs;       // 이번 판에서 고스트 경과 시간(ms)
  const steps = ghost.data.stepTimes;

  // 현재 진행된 고스트 스텝 인덱스 갱신
  let i = ghost.idx;
  while (i + 1 < steps.length && steps[i + 1] <= elapsed) i++;
  ghost.idx = i;

  // 현재 맵의 같은 인덱스 타일에 "투영"해서 위치 표시
  const gIdx = Math.max(0, ghost.idx);
  const tile = gameState.tiles[gIdx];
  if (!tile) {
    ensureFrontBuffer(60); // 앞쪽 타일 여유 생성 (아래 [G8] 참고)
    return;
  }

  const tx = parseInt(tile.style.left, 10) + gameState.worldOffset.x + TILE_WIDTH/2 - 20;
  const ty = parseInt(tile.style.top, 10)  + gameState.worldOffset.y + TILE_HEIGHT/2 - 20;
  ghost.el.style.transform = `translate(${tx}px, ${ty}px)`;
}

// === [G8] 앞으로 충분히 생성되도록 버퍼 보장 ===
function ensureFrontBuffer(minAhead = 60) {
  // 현재 stepIndex 기준 앞으로 남은 타일 수
  const ahead = gameState.tiles.length - (gameState.stepIndex + 1);
  if (ahead >= minAhead) return;
  const need = minAhead - ahead;
  for (let k = 0; k < need; k++) appendNextStair();
}

// === [G9] 선택: 고스트 대비 +스텝/+ms 표시 ===
let ghostDiffBox = null;
function ensureGhostDiffBox() {
  if (ghostDiffBox) return;
  const el = document.createElement('div');
  el.style.cssText = `
    position:absolute; top:20px; right:20px; z-index:120;
    background:rgba(0,0,0,.65); color:#fff; padding:10px 14px;
    border-radius:10px; border:2px solid #4ECDC4; font-weight:700;
  `;
  gameContainer.appendChild(el);
  ghostDiffBox = el;
}

function updateGhostDiffUI(now) {
  if (!ghost.enabled || !ghost.data || ghost.startMs == null) { if (ghostDiffBox) ghostDiffBox.style.display='none'; return; }
  ensureGhostDiffBox();
  ghostDiffBox.style.display='block';

  const gIdx = Math.max(0, ghost.idx);
  const dStep = (gameState.stepIndex || 0) - gIdx;
  const dTime = (playerStartMs ? now - playerStartMs : 0) - (now - ghost.startMs);

  ghostDiffBox.textContent = `고스트 대비 ${dStep>=0?'+':''}${dStep} 스텝, ${(dTime>=0?'+':'')}${Math.round(dTime)} ms`;
}

// === [G10] 고스트 안전가드 ===
function updateGhost(now) {
  if (!ghost.enabled || !ghost.data || !ghost.data.stepTimes) return;
  if (ghost.startMs == null || !ghost.el) return;
  // ... 이하 동일
}

// 키보드 이벤트 처리
document.addEventListener('keydown', function(event) {
    if (event.code === 'Escape') {
        event.preventDefault();
        toggleKeyboardTest();
        return;
    }
    
    if (!gameState.isActive) return;
    
    if (keyboardTestMode) {
        if (event.code === 'KeyA' || event.code === 'KeyD' || event.code === 'Space') {
            event.preventDefault();
            
            // 키보드 입력 시점의 타이머 시간 저장 (점수 계산용)
            gameState.squatDetectedTime = gameState.gameOverTimer;
            console.log(`키보드 입력: 감지시점 타이머=${gameState.squatDetectedTime.toFixed(2)}초`);
            
            triggerStep(gameState.needDir);
        }
    }
});

// 이벤트 리스너
document.addEventListener('DOMContentLoaded', function() {
    const startBtn = document.getElementById('startBtn');
    
    if (startBtn) {
        startBtn.addEventListener('click', startGame);
    }
    
    // === [7] 카메라 단일 초기화 (중복 start 방지) ===
    ensureCamera();
    
    console.log('무한의 계단 게임 초기화 완료 - 게임 시작 전 (스쿼트 감지 안됨)');
});

// === [8] 탭 전환 시 타이머 일시정지 (선택사항) ===
document.addEventListener('visibilitychange', () => {
    if (document.hidden && gameState.timerDeadline) {
        gameState._remainMs = Math.max(0, gameState.timerDeadline - performance.now());
        gameState.timerDeadline = null;
    } else if (!document.hidden && gameState._remainMs != null) {
        gameState.timerDeadline = performance.now() + gameState._remainMs;
        gameState._remainMs = null;
    }
});

// 에러 처리
window.addEventListener('error', function(event) {
    console.error('게임 오류:', event.error);
});

// 페이지 언로드 시 정리
window.addEventListener('beforeunload', function() {
    if (gameState.isActive) {
        endGame();
    }
});
