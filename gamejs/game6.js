const video = document.getElementById("video");
const canvas = document.getElementById("canvas");
const ctx = canvas.getContext("2d");
const startScreen = document.getElementById("startScreen");
const startBtn = document.getElementById("startBtn");
const difficultyBtns = document.querySelectorAll('.difficulty-btn');
const scoreText = document.getElementById("score");
const comboText = document.getElementById("combo");
const timerText = document.getElementById("timer");
const rankingBox = document.getElementById("ranking");
const comboEffect = document.getElementById("comboEffect");

function getStageSize() {
    const container = document.getElementById('gameContainer');
    if (container) {
        const w = Math.floor(container.clientWidth || 0);
        const h = Math.floor(container.clientHeight || 0);
        if (w > 0 && h > 0) return { width: w, height: h };
    }
    const vv = window.visualViewport;
    return {
        width: Math.max(1, Math.floor(vv?.width || window.innerWidth || 1200)),
        height: Math.max(1, Math.floor(vv?.height || window.innerHeight || 800)),
    };
}

function isMobileViewport() {
    const { width } = getStageSize();
    return width <= 900;
}

function isCoarsePointer() {
    return typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches;
}

let lastCanvasSize = { width: canvas.width || 1200, height: canvas.height || 800 };

function setCanvasSize() {
    const { width, height } = getStageSize();
    lastCanvasSize = { width: canvas.width || width, height: canvas.height || height };
    canvas.width = width;
    canvas.height = height;
    ctx.imageSmoothingEnabled = true;
    try {
        ctx.imageSmoothingQuality = 'high';
    } catch (_) {}
}

function getHitRadius() {
    // 모바일에서 약간 더 관대하게
    return settings.hitRadius * (isMobileViewport() ? 1.25 : 1);
}

// 오디오 요소
const hitSound = document.getElementById("hitSound");
const comboSound = document.getElementById("comboSound");
const bgm = document.getElementById("bgm");

// Firebase 설정은 HTML에서 중앙화된 설정을 사용

// 난이도 설정
const difficultySettings = {
    easy: {
        planetSpeed: 0.008,
        targetCount: 1,
        comboTimeWindow: 3000,
        hitRadius: 35,
        scoreMultiplier: 1,
        maxPlanets: 5,
        spawnInterval: 2000,
        planetSize: { min: 30, max: 50 },
        planetHealth: 1
    },
    normal: {
        planetSpeed: 0.012,
        targetCount: 2,
        comboTimeWindow: 2000,
        hitRadius: 30,
        scoreMultiplier: 1.5,
        maxPlanets: 7,
        spawnInterval: 1500,
        planetSize: { min: 25, max: 45 },
        planetHealth: 2
    },
    hard: {
        planetSpeed: 0.016,
        targetCount: 3,
        comboTimeWindow: 1500,
        hitRadius: 25,
        scoreMultiplier: 2,
        maxPlanets: 10,
        spawnInterval: 1000,
        planetSize: { min: 20, max: 40 },
        planetHealth: 3
    }
};

// 난이도 설명
const difficultyDescriptions = {
    easy: {
        title: "초보자 모드",
        description: "행성이 천천히 움직이고 크기가 큽니다. 초보자에게 적합합니다.",
        guide: "• 행성 이동 속도: 매우 느림\n• 행성 크기: 매우 큼\n• 목표 행성 수: 1개\n• 콤보 시간: 3초\n• 점수 배율: x1"
    },
    normal: {
        title: "중급자 모드",
        description: "적당한 속도와 크기로 균형잡힌 게임플레이를 제공합니다.",
        guide: "• 행성 이동 속도: 보통\n• 행성 크기: 보통\n• 목표 행성 수: 2개\n• 콤보 시간: 2초\n• 점수 배율: x1.5"
    },
    hard: {
        title: "상급자 모드",
        description: "빠른 속도와 작은 행성으로 고난도 도전을 즐길 수 있습니다.",
        guide: "• 행성 이동 속도: 매우 빠름\n• 행성 크기: 매우 작음\n• 목표 행성 수: 3개\n• 콤보 시간: 1.5초\n• 점수 배율: x2"
    }
};

// URL에서 난이도 가져오기
const urlParams = new URLSearchParams(window.location.search);
const currentDifficulty = urlParams.get('difficulty') || 'normal';
const settings = difficultySettings[currentDifficulty];

// 초기 캔버스 크기 맞춤 (stars/planets 생성 전에 적용)
setCanvasSize();

// 별 클래스
class Star {
    constructor() {
        this.x = Math.random() * canvas.width;
        this.y = Math.random() * canvas.height;
        this.size = Math.random() * 2 + 1;
        this.twinkleSpeed = Math.random() * 0.02 + 0.01;
        this.phase = Math.random() * Math.PI * 2;
    }

    update(deltaTime) {
        this.phase += this.twinkleSpeed * deltaTime;
    }

    draw() {
        const opacity = (Math.sin(this.phase) + 1) * 0.5;
        ctx.fillStyle = `rgba(255, 255, 255, ${opacity})`;
        ctx.beginPath();
        ctx.arc(this.x, this.y, this.size, 0, Math.PI * 2);
        ctx.fill();
    }
}

// 행성 클래스
class Planet {
    constructor(orbitRadius, angle, color) {
        this.orbitRadius = orbitRadius;
        this.angle = angle;
        this.baseColor = color;
        this.color = color;
        this.isTarget = false;
        this.scale = 1;
        this.glowIntensity = 0;
        this.hit = false;
        this.pulsePhase = Math.random() * Math.PI * 2;
        this.size = Math.random() * (settings.planetSize.max - settings.planetSize.min) + settings.planetSize.min;
    }

    update(deltaTime) {
        this.angle += settings.planetSpeed;
        this.pulsePhase += deltaTime * 0.005;
        
        if (this.isTarget) {
            this.glowIntensity = (Math.sin(this.pulsePhase) + 1) * 0.7;
            this.scale = 1 + this.glowIntensity * 0.3;
            
            // 타겟 행성의 색상을 더 밝고 화려하게
            const hue = (Math.sin(this.pulsePhase) * 30) + 180;
            const saturation = 100;
            const lightness = 50 + (Math.sin(this.pulsePhase) * 20);
            this.color = `hsl(${hue}, ${saturation}%, ${lightness}%)`;
        } else {
            this.color = this.baseColor;
        }
    }

    draw() {
        const x = canvas.width/2 + this.orbitRadius * Math.cos(this.angle);
        const y = canvas.height/2 + this.orbitRadius * Math.sin(this.angle);

        // 궤도 그리기
        ctx.beginPath();
        ctx.arc(canvas.width/2, canvas.height/2, this.orbitRadius, 0, Math.PI * 2);
        ctx.strokeStyle = this.isTarget 
            ? `rgba(0, 255, 242, ${0.4 + this.glowIntensity * 0.6})`
            : 'rgba(0, 255, 242, 0.1)';
        ctx.lineWidth = this.isTarget ? 3 : 1;
        ctx.stroke();

        // 타겟 행성 그림자 효과
        if (this.isTarget) {
            ctx.shadowColor = this.color;
            ctx.shadowBlur = 30;
            ctx.shadowOffsetX = 0;
            ctx.shadowOffsetY = 0;
        }

        // 발광 효과
        if (this.isTarget) {
            // 외부 발광
            const gradient1 = ctx.createRadialGradient(x, y, 0, x, y, this.size * 2 * this.scale);
            gradient1.addColorStop(0, `rgba(0, 255, 242, ${0.7 * this.glowIntensity})`);
            gradient1.addColorStop(0.5, `rgba(0, 255, 242, ${0.3 * this.glowIntensity})`);
            gradient1.addColorStop(1, 'rgba(0, 255, 242, 0)');
            ctx.fillStyle = gradient1;
            ctx.beginPath();
            ctx.arc(x, y, this.size * 2 * this.scale, 0, Math.PI * 2);
            ctx.fill();

            // 내부 발광
            const gradient2 = ctx.createRadialGradient(x, y, 0, x, y, this.size * this.scale);
            gradient2.addColorStop(0, `rgba(255, 255, 255, ${0.9 * this.glowIntensity})`);
            gradient2.addColorStop(0.5, `rgba(0, 255, 242, ${0.6 * this.glowIntensity})`);
            gradient2.addColorStop(1, `rgba(0, 255, 242, ${0.3 * this.glowIntensity})`);
            ctx.fillStyle = gradient2;
            ctx.beginPath();
            ctx.arc(x, y, this.size * this.scale, 0, Math.PI * 2);
            ctx.fill();
        }

        // 행성 본체
        ctx.beginPath();
        ctx.arc(x, y, this.size * this.scale * 0.8, 0, Math.PI * 2);
        ctx.fillStyle = this.color;
        ctx.fill();

        // 행성 테두리
        ctx.strokeStyle = this.isTarget 
            ? `rgba(255, 255, 255, ${0.8 + this.glowIntensity * 0.2})`
            : 'rgba(255, 255, 255, 0.5)';
        ctx.lineWidth = this.isTarget ? 3 : 2;
        ctx.stroke();

        // 그림자 효과 초기화
        ctx.shadowBlur = 0;
        ctx.shadowOffsetX = 0;
        ctx.shadowOffsetY = 0;

        return {x, y};
    }
}

// 파티클 클래스
class Particle {
    constructor(x, y, color) {
        this.x = x;
        this.y = y;
        this.color = color;
        this.velocity = {
            x: (Math.random() - 0.5) * 8,
            y: (Math.random() - 0.5) * 8
        };
        this.alpha = 1;
        this.size = Math.random() * 3 + 2;
    }

    update() {
        this.x += this.velocity.x;
        this.y += this.velocity.y;
        this.alpha -= 0.02;
        this.velocity.x *= 0.99;
        this.velocity.y *= 0.99;
    }

    draw() {
        ctx.save();
        ctx.globalAlpha = this.alpha;
        ctx.beginPath();
        ctx.arc(this.x, this.y, this.size, 0, Math.PI * 2);
        ctx.fillStyle = this.color;
        ctx.fill();
        ctx.restore();
    }
}

// 게임 상태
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

const gameState = {
    isPlaying: false,
    isPaused: false,
    isMuted: false,
    score: 0,
    combo: 1,
    maxCombo: 1,
    timeLeft: 90,
    lastComboTime: 0,
    difficulty: 'normal',  // 기본 난이도를 normal로 고정
    particles: [],
    stars: Array.from({ length: 50 }, () => new Star())
};

let hands = [];  // 전역 변수로 선언

// 게임 초기화
const planets = [];
const colors = [
    '#FF6B6B', '#4ECDC4', '#45B7D1', 
    '#96CEB4', '#FFEEAD', '#D4A5A5'
];
let orbitRadii = [100, 150, 200, 250, 300, 350];

function updateOrbitRadii() {
    const minDim = Math.min(canvas.width || 1200, canvas.height || 800);
    const maxOrbit = Math.floor(minDim * (isMobileViewport() ? 0.34 : 0.42));
    const minOrbit = Math.floor(maxOrbit * 0.35);
    const step = (maxOrbit - minOrbit) / 5;
    orbitRadii = Array.from({ length: 6 }, (_, i) => Math.max(40, Math.floor(minOrbit + step * i)));
}

function handleResize() {
    const oldWidth = canvas.width || 1200;
    const oldHeight = canvas.height || 800;
    setCanvasSize();
    updateOrbitRadii();

    // 배경 별은 새 캔버스에 맞게 재생성 (간단/안전)
    if (gameState && Array.isArray(gameState.stars)) {
        const starCount = gameState.stars.length || 100;
        gameState.stars = Array.from({ length: starCount }, () => new Star());
    }

    // 행성 궤도 반경은 새 orbitRadii에 맞춤 (각도/상태 유지)
    if (Array.isArray(planets) && planets.length === 6) {
        for (let i = 0; i < planets.length; i++) {
            planets[i].orbitRadius = orbitRadii[i] || planets[i].orbitRadius;
        }
    }

    // 파티클은 화면이 크게 바뀌면 어색하므로 정리
    if (gameState && Array.isArray(gameState.particles)) {
        gameState.particles = [];
    }
}

function initGame() {
    // 게임 상태 초기화
    gameState.score = 0;
    gameState.combo = 1;
    gameState.maxCombo = 1;
    gameState.timeLeft = 90;
    gameState.isPlaying = true;
    gameState.particles = [];
    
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
    
    // 현재 선택된 난이도의 설정 적용
    const settings = difficultySettings[gameState.difficulty];

    // 화면 크기에 맞게 궤도 반경 갱신
    setCanvasSize();
    updateOrbitRadii();
    
    // 행성 초기화
    planets.length = 0;
    for (let i = 0; i < 6; i++) {
        planets.push(new Planet(
            orbitRadii[i],
            Math.random() * Math.PI * 2,
            colors[i]
        ));
    }
    
    // 별 생성
    gameState.stars = [];
    for (let i = 0; i < 100; i++) {
        gameState.stars.push(new Star());
    }
    
    // 초기 타겟 설정
    selectNewTargets();
    
    // UI 업데이트
    updateUI();
}

// 새로운 타겟 선택
function selectNewTargets() {
    const targetCount = settings.targetCount;
    planets.forEach(p => {
        p.isTarget = false;
        p.hit = false;
    });
    const shuffled = [...planets].sort(() => Math.random() - 0.5);
    shuffled.slice(0, targetCount).forEach(p => p.isTarget = true);
}

// UI 업데이트
function updateUI() {
    scoreText.textContent = `점수: ${gameState.score}점`;
    comboText.textContent = `x${gameState.combo}`;
    timerText.textContent = `남은시간: ${gameState.timeLeft}초`;
}

// 콤보 효과 표시
function showComboEffect() {
    comboEffect.textContent = `${gameState.combo} COMBO!`;
    comboEffect.style.opacity = '1';
    comboEffect.style.transform = 'translate(-50%, -50%) scale(1.5)';
    setTimeout(() => {
        comboEffect.style.opacity = '0';
        comboEffect.style.transform = 'translate(-50%, -50%) scale(1)';
    }, 500);
}

// 파티클 생성
function createParticles(x, y, color) {
    for (let i = 0; i < 12; i++) {
        gameState.particles.push(new Particle(x, y, color));
    }
}

// MediaPipe 설정
const handsDetector = new Hands({
    locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/hands@0.4/${file}`
});

function applyHandsOptionsForViewport() {
    if (!handsDetector || typeof handsDetector.setOptions !== 'function') return;
    const mobileLike = isMobileViewport() || isCoarsePointer();
    handsDetector.setOptions({
        maxNumHands: 2,
        modelComplexity: mobileLike ? 0 : 1,
        minDetectionConfidence: mobileLike ? 0.6 : 0.7,
        minTrackingConfidence: mobileLike ? 0.6 : 0.7
    });
}
applyHandsOptionsForViewport();

handsDetector.onResults((results) => {
    // 손 기능 분석 통계 추적 (게임 중일 때만)
    if (gameState.isPlaying && results.multiHandLandmarks) {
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
        hands = results.multiHandLandmarks.map(landmarks => ({
            x: landmarks[9].x,  // 손바닥 중심점
            y: landmarks[9].y
        }));
    } else {
        hands = [];
    }
});

// 카메라 설정 (화면/방향 기반 동적)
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
                await handsDetector.send({ image: video });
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
            console.error('카메라를 지원하지 않는 브라우저입니다.');
            alert('이 브라우저는 카메라를 지원하지 않습니다. Chrome, Edge, Firefox를 사용해주세요.');
            return;
        }
        setCanvasSize();
        applyHandsOptionsForViewport();
        camera = createCamera();
        await camera.start();
        console.log("카메라가 성공적으로 시작되었습니다.");
        video.style.display = 'block';
    } catch (error) {
        console.error("카메라 시작 중 오류 발생:", error);
        let errorMsg = '카메라 오류: ';
        if (error.name === 'NotAllowedError') errorMsg += '카메라 권한이 거부되었습니다. 브라우저 주소창의 카메라 아이콘을 클릭하여 권한을 허용해주세요.';
        else if (error.name === 'NotFoundError') errorMsg += '카메라를 찾을 수 없습니다. 카메라가 연결되어 있는지 확인해주세요.';
        else if (error.name === 'NotReadableError') errorMsg += '카메라가 다른 프로그램에서 사용 중입니다.';
        else errorMsg += error.message || '알 수 없는 오류가 발생했습니다.';
        alert(errorMsg);
    }
}

let layoutRefreshTimer = null;

async function refreshCameraAfterLayoutChange() {
    const prevW = canvas.width;
    const prevH = canvas.height;
    handleResize();
    applyHandsOptionsForViewport();
    if (canvas.width === prevW && canvas.height === prevH) return;
    if (camera) {
        try {
            camera.stop();
        } catch (_) {}
        camera = null;
    }
    await startCamera();
}

function scheduleLayoutRefresh() {
    clearTimeout(layoutRefreshTimer);
    layoutRefreshTimer = setTimeout(() => {
        refreshCameraAfterLayoutChange().catch((e) =>
            console.warn('레이아웃 후 카메라 갱신:', e)
        );
    }, 320);
}

window.addEventListener('resize', scheduleLayoutRefresh);
if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', scheduleLayoutRefresh, { passive: true });
}
window.addEventListener('orientationchange', () => {
    setTimeout(scheduleLayoutRefresh, 200);
});

startCamera();

// 게임 루프 최적화
let lastFrameTime = 0;
const targetFrameRate = 30; // 목표 FPS
const frameInterval = 1000 / targetFrameRate;
let frameCount = 0;

function optimizedGameLoop(currentTime) {
    if (!lastFrameTime) lastFrameTime = currentTime;
    
    const deltaTime = currentTime - lastFrameTime;
    
    if (deltaTime >= frameInterval) {
        lastFrameTime = currentTime;
        frameCount++;
        
        if (!gameState.isPlaying || gameState.isPaused) {
            requestAnimationFrame(optimizedGameLoop);
            return;
        }

        // 캔버스 클리어
        ctx.clearRect(0, 0, canvas.width, canvas.height);

        // 별 업데이트 (2프레임마다 업데이트)
        if (frameCount % 2 === 0) {
            gameState.stars.forEach(star => {
                star.update(deltaTime);
                star.draw();
            });
        }

        // 행성 업데이트 및 그리기
        planets.forEach(planet => {
            planet.update(deltaTime);
            const pos = planet.draw();
            
            if (planet.isTarget && !planet.hit) {
                hands.forEach(hand => {
                    const dx = (1 - hand.x) * canvas.width - pos.x;
                    const dy = hand.y * canvas.height - pos.y;
                    const distance = Math.sqrt(dx * dx + dy * dy);
                    
                    if (distance < getHitRadius()) {
                        planet.hit = true;
                        handlePlanetHit(planet, pos);
                    }
                });
            }
        });

        // 파티클 최적화
        if (gameState.particles.length > 30) {  // 파티클 수 제한
            gameState.particles.length = 30;
        }
        
        gameState.particles = gameState.particles.filter(particle => particle.alpha > 0);
        
        // 파티클 업데이트 (3프레임마다 업데이트)
        if (frameCount % 3 === 0) {
            gameState.particles.forEach(particle => {
                particle.update();
                particle.draw();
            });
        }

        // 손 포인터 그리기
        hands.forEach(hand => {
            const x = (1 - hand.x) * canvas.width;
            const y = hand.y * canvas.height;
            
            // 외부 원
            ctx.beginPath();
            ctx.arc(x, y, 20, 0, Math.PI * 2);
            ctx.strokeStyle = 'rgba(0, 255, 242, 0.6)';
            ctx.lineWidth = 2;
            ctx.stroke();
            
            // 내부 원
            ctx.beginPath();
            ctx.arc(x, y, 5, 0, Math.PI * 2);
            ctx.fillStyle = '#00fff2';
            ctx.fill();
        });

        // frameCount 리셋 (메모리 누수 방지)
        if (frameCount > 1000) frameCount = 0;
    }

    requestAnimationFrame(optimizedGameLoop);
}

// 행성 히트 처리 함수
function handlePlanetHit(planet, pos) {
    const now = performance.now();
    const timeSinceLastHit = now - gameState.lastComboTime;

    if (timeSinceLastHit < settings.comboTimeWindow) {
        gameState.combo++;
        gameState.maxCombo = Math.max(gameState.maxCombo, gameState.combo);
        if (gameState.combo > 1) showComboEffect();
    } else {
        gameState.combo = 1;
    }

    gameState.lastComboTime = now;
    gameState.score += gameState.combo * settings.scoreMultiplier;

    // 파티클
    createParticles(pos.x, pos.y, planet.color);

    // 사운드
    if (!gameState.isMuted) {
        try {
            if (hitSound && hitSound.readyState >= 2) {
                hitSound.currentTime = 0;
                hitSound.play().catch(e => console.log('hitSound 재생 실패:', e));
            }
            if (gameState.combo > 1 && comboSound && comboSound.readyState >= 2) {
                comboSound.currentTime = 0;
                comboSound.play().catch(e => console.log('comboSound 재생 실패:', e));
            }
        } catch (e) {
            console.log('사운드 재생 오류:', e);
        }
    }

    updateUI();

    if (planets.every(p => !p.isTarget || p.hit)) {
        selectNewTargets();
    }
}

// Firebase 초기화 체크
let firebaseInitialized = false;

// 이벤트 리스너 설정
document.addEventListener('DOMContentLoaded', () => {
    // Firebase v8 compat SDK 확인
    if (typeof firebase !== 'undefined' && firebase.apps && firebase.apps.length > 0) {
        firebaseInitialized = true;
        console.log('✅ Firebase v8 compat SDK 사용 가능');
    } else {
        console.log('⚠️ Firebase를 사용할 수 없습니다. 기본 게임 모드로 실행됩니다.');
        firebaseInitialized = false;
    }
    
    // window.firebase에 firebase 객체 할당 (호환성)
    if (typeof firebase !== 'undefined') {
        window.firebase = firebase;
    }
    
    const startScreen = document.getElementById("startScreen");
    const guideScreen = document.getElementById("guideScreen");
    const showGuideBtn = document.getElementById("showGuideBtn");
    const startGameBtn = document.getElementById("startGameBtn");

    // 초기 화면 설정
    if (startScreen) startScreen.style.display = 'flex';
    if (guideScreen) guideScreen.style.display = 'none';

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
        if (lastDontShowDate !== today) {
            localStorage.removeItem('dontShowGuideToday');
            localStorage.removeItem('lastDontShowDate');
            console.log('날짜가 바뀌어 가이드 설정 초기화');
        }
        
        console.log('가이드를 표시합니다');
        return true;
    }

    // 가이드 화면 표시 버튼
    showGuideBtn.onclick = () => {
        // 가이드 표시 여부 체크
        const shouldShowGuide = checkShouldShowGuide();
        if (shouldShowGuide) {
            startScreen.style.display = 'none';
            guideScreen.style.display = 'flex';
            // 가이드 화면 등장 애니메이션
            guideScreen.style.opacity = '0';
            setTimeout(() => {
                guideScreen.style.opacity = '1';
            }, 100);
        } else {
            // 가이드 없이 바로 게임 시작
            startScreen.style.display = 'none';
            if (!gameState.isMuted) {
                try {
                    if (bgm && bgm.readyState >= 2) {
                        bgm.play().catch(e => console.log('bgm 재생 실패:', e));
                    }
                } catch (e) {
                    console.log('bgm 재생 오류:', e);
                }
            }
            initGame();
            startTimer();
            requestAnimationFrame(optimizedGameLoop);
        }
    };

    // 게임 시작 버튼
    startGameBtn.onclick = () => {
        // 체크박스 상태 확인
        const dontShowTodayCheckbox = document.getElementById('dontShowToday');
        if (dontShowTodayCheckbox && dontShowTodayCheckbox.checked) {
            // 오늘 날짜 저장
            const today = new Date().toDateString();
            localStorage.setItem('dontShowGuideToday', 'true');
            localStorage.setItem('lastDontShowDate', today);
            console.log('오늘 하루 가이드 보지 않기 설정 저장:', today);
        }
        
        guideScreen.style.opacity = '0';
        setTimeout(() => {
            guideScreen.style.display = 'none';
            if (!gameState.isMuted) {
                try {
                    if (bgm && bgm.readyState >= 2) {
                        bgm.play().catch(e => console.log('bgm 재생 실패:', e));
                    }
                } catch (e) {
                    console.log('bgm 재생 오류:', e);
                }
            }
            initGame();
            startTimer();
            requestAnimationFrame(optimizedGameLoop);
        }, 500);
    };

    // 하단 컨트롤(일시정지/소리) 버튼 UI 제거됨
    // 음소거/일시정지는 코드상 기본값(재생/무음 해제)을 그대로 사용

    // 타이머
    function startTimer() {
        const timerInterval = setInterval(() => {
            if (gameState.isPaused) return;
            
            gameState.timeLeft--;
            timerText.textContent = `남은시간: ${gameState.timeLeft}초`;
            
            if (gameState.timeLeft <= 0) {
                clearInterval(timerInterval);
                endGame();
            }
        }, 1000);
    }

    // 게임 종료
    async function endGame() {
        gameState.isPlaying = false;
        bgm.pause();
        bgm.currentTime = 0;
        
        try {
            // Firebase Auth에서 현재 사용자 확인
            if (window.firebase && window.firebase.auth && window.firebase.auth().currentUser) {
                const user = window.firebase.auth().currentUser;
                console.log('로그인된 사용자:', user.uid);
                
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
                
                // 상세 게임 기록 저장
                await saveDetailedGameRecord(user.uid, {
                    gameName: '코스모스 히어로',
                    handFunctionAnalysis: handFunctionAnalysis,
                    score: gameState.score,
                    maxCombo: gameState.maxCombo,
                    difficulty: gameState.difficulty,
                    playTime: 90 - gameState.timeLeft,
                    timestamp: new Date().toISOString()
                });
            } else {
                // 로컬 스토리지에서 사용자 정보 확인
                const userInfo = localStorage.getItem('userInfo');
                if (userInfo) {
                    const userData = JSON.parse(userInfo);
                    console.log('로컬 사용자 정보:', userData);
                    
                    // uid가 있으면 Firebase에 저장 시도
                    if (userData.uid) {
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
                        
                        await saveDetailedGameRecord(userData.uid, {
                            gameName: '코스모스 히어로',
                            handFunctionAnalysis: handFunctionAnalysis,
                            score: gameState.score,
                            maxCombo: gameState.maxCombo,
                            difficulty: gameState.difficulty,
                            playTime: 90 - gameState.timeLeft,
                            timestamp: new Date().toISOString()
                        });
                    }
                } else {
                    console.log('게스트 사용자 - 점수 저장 안됨');
                }
            }
        } catch (error) {
            console.error('게임 기록 저장 중 오류 발생:', error);
            console.error('에러 상세:', error.message, error.stack);
        }
        
        // 게임 종료 화면 표시
        showGameOverScreen();
    }
    
    // 상세 게임 기록 저장 (꽃3.js와 동일한 방식)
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
            
            // 먼저 필요한 문서들을 읽어옴 (배치 작업 전에)
            const gameId = 'cosmos_hero'; // 코스모스 히어로 게임 ID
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
                    const newGameScore = currentGameScore + gameData.score;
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
                    // 문서가 없으면 생성 (기본 정보는 회원가입 시 생성되어야 하지만, 혹시 모를 경우를 대비)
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
        }
    }
    
    // 게임 종료 화면 표시 (3.html 스타일 적용)
    function showGameOverScreen() {
        // 기존 게임 종료 화면 제거
        const existingOverlay = document.querySelector('.game-over-overlay');
        if (existingOverlay) {
            existingOverlay.remove();
        }
        
        // 게임 종료 오버레이 생성
        const gameOverOverlay = document.createElement('div');
        gameOverOverlay.className = 'game-over-overlay';
        gameOverOverlay.style.cssText = `
            position: fixed;
            top: 0;
            left: 0;
            width: 100%;
            height: 100%;
            background: rgba(0, 0, 0, 0.8);
            display: flex;
            justify-content: center;
            align-items: center;
            z-index: 9999;
        `;
        
        // 게임 종료 컨텐츠 박스
        const gameOverContent = document.createElement('div');
        gameOverContent.style.cssText = `
            background: rgba(0, 0, 0, 0.8);
            padding: 40px 50px;
            border-radius: 20px;
            border: 2px solid rgba(0, 255, 242, 0.3);
            backdrop-filter: blur(10px);
            text-align: center;
            min-width: 400px;
            box-shadow: 0 0 50px rgba(0, 255, 242, 0.2);
        `;
        
        // 제목
        const title = document.createElement('h2');
        title.textContent = '게임 종료!';
        title.style.cssText = `
            color: #00fff2;
            margin-bottom: 30px;
            font-size: 2.5em;
            text-shadow: 0 0 20px rgba(0, 255, 242, 0.5);
            margin-top: 0;
        `;
        
        // 통계 정보
        const statsDiv = document.createElement('div');
        statsDiv.style.cssText = `
            color: white;
            font-size: 1.3em;
            margin-bottom: 30px;
            line-height: 1.8;
        `;
        statsDiv.innerHTML = `
            <p style="margin: 10px 0;">최종 점수: <span style="color: #00fff2; font-weight: bold;">${gameState.score}</span></p>
            <p style="margin: 10px 0;">최대 콤보: <span style="color: #00fff2; font-weight: bold;">x${gameState.maxCombo}</span></p>
        `;
        
        // 버튼 컨테이너
        const buttonContainer = document.createElement('div');
        buttonContainer.style.cssText = `
            display: flex;
            flex-direction: row;
            gap: 20px;
            justify-content: center;
            align-items: center;
        `;
        
        // 다시 시작 버튼
        const retryBtn = document.createElement('button');
        retryBtn.textContent = '다시 시작';
        retryBtn.style.cssText = `
            background: linear-gradient(45deg, #f093fb, #f5576c);
            color: white;
            border: none;
            padding: 15px 40px;
            border-radius: 25px;
            font-size: 18px;
            font-weight: bold;
            cursor: pointer;
            box-shadow: 0 4px 15px rgba(0,0,0,0.2);
            transition: all 0.3s ease;
            min-width: 180px;
        `;
        retryBtn.onmouseover = () => {
            retryBtn.style.transform = 'scale(1.05)';
            retryBtn.style.boxShadow = '0 6px 20px rgba(240,147,251,0.4)';
        };
        retryBtn.onmouseout = () => {
            retryBtn.style.transform = 'scale(1)';
            retryBtn.style.boxShadow = '0 4px 15px rgba(0,0,0,0.2)';
        };
        retryBtn.onclick = () => {
            location.reload();
        };
        
        // 게임선택 버튼
        const gameSelectBtn = document.createElement('button');
        gameSelectBtn.textContent = '게임선택';
        gameSelectBtn.style.cssText = `
            background: linear-gradient(45deg, #4facfe, #00f2fe);
            color: white;
            border: none;
            padding: 15px 40px;
            border-radius: 25px;
            font-size: 18px;
            font-weight: bold;
            cursor: pointer;
            box-shadow: 0 4px 15px rgba(0,0,0,0.2);
            transition: all 0.3s ease;
            min-width: 180px;
        `;
        gameSelectBtn.onmouseover = () => {
            gameSelectBtn.style.transform = 'scale(1.05)';
            gameSelectBtn.style.boxShadow = '0 6px 20px rgba(79,172,254,0.4)';
        };
        gameSelectBtn.onmouseout = () => {
            gameSelectBtn.style.transform = 'scale(1)';
            gameSelectBtn.style.boxShadow = '0 4px 15px rgba(0,0,0,0.2)';
        };
        gameSelectBtn.onclick = () => {
            window.location.href = '../FEGhtml/fotal.html?fromGame=true';
        };
        
        // 요소 조립
        buttonContainer.appendChild(retryBtn);
        buttonContainer.appendChild(gameSelectBtn);
        gameOverContent.appendChild(title);
        gameOverContent.appendChild(statsDiv);
        gameOverContent.appendChild(buttonContainer);
        gameOverOverlay.appendChild(gameOverContent);
        
        // 화면에 추가
        document.body.appendChild(gameOverOverlay);
    }

    // 개인 기록 표시
    function showPersonalRecords(records) {
        let html = `<div class="ranking-title">🎮 나의 기록</div>`;
        records.forEach(record => {
            html += `
                <div class="ranking-item">
                    <div>점수: ${record.score} (${record.difficulty})</div>
                    <div>최대콤보: x${record.maxCombo}</div>
                    <div>플레이 시간: ${record.playTime}초</div>
                    <div class="record-date">${new Date(record.playedAt.toDate()).toLocaleString()}</div>
                </div>
            `;
        });
        
        const personalRankingBox = document.createElement('div');
        personalRankingBox.id = 'personalRanking';
        personalRankingBox.className = 'ranking-box';
        personalRankingBox.innerHTML = html;
        document.body.appendChild(personalRankingBox);
    }

    // 전체 랭킹 표시
    function showGlobalRankings(rankings) {
        let html = `<div class="ranking-title">🏆 전체 랭킹</div>`;
        rankings.forEach((record, index) => {
            html += `
                <div class="ranking-item">
                    <div>${index + 1}위 ${record.displayName}</div>
                    <div>점수: ${record.score} (${record.difficulty})</div>
                    <div>최대콤보: x${record.maxCombo}</div>
                </div>
            `;
        });
        rankingBox.innerHTML = html;
    }

    // 랭킹 표시
    async function showRanking() {
        try {
            rankingBox.innerHTML = '<div class="ranking-title">🏆 최고 점수</div><div style="text-align:center;padding:20px;">로딩중...</div>';
            
            // Firebase에서 전체 랭킹 가져오기
            if (window.firebase && window.firebase.firestore) {
                const db = window.firebase.firestore();
                
                // 인증된 사용자만 users 컬렉션 읽기 가능 (limit 추가로 읽기 수 제한)
                if (window.firebase.auth && window.firebase.auth().currentUser) {
                    try {
                        // 최근 200명만 가져오기 (읽기 수 제한 - 전체 컬렉션 읽기 방지)
                        const usersSnapshot = await db.collection('users').limit(200).get();
                        
                        const allScores = [];
                        
                        for (const userDoc of usersSnapshot.docs) {
                            const userId = userDoc.id;
                            const userData = userDoc.data();
                            let userName = userData.displayName || userData.nickname || userData.name;
                            if (!userName && userData.email) {
                                userName = userData.email.split('@')[0];
                            }
                            if (!userName) userName = '플레이어';
                            
                            try {
                                const recordsRef = db.collection('users').doc(userId).collection('gameRecords');
                                const recordsSnapshot = await recordsRef.where('gameName', '==', '코스모스 히어로').orderBy('score', 'desc').limit(1).get();
                                
                                if (!recordsSnapshot.empty) {
                                    const bestRecord = recordsSnapshot.docs[0].data();
                                    allScores.push({
                                        name: userName,
                                        score: bestRecord.score || 0,
                                        difficulty: bestRecord.difficulty || 'normal',
                                        maxCombo: bestRecord.maxCombo || 0
                                    });
                                }
                            } catch (e) {
                                // 개별 사용자 기록 조회 실패는 무시
                            }
                        }
                        
                        allScores.sort((a, b) => b.score - a.score);
                        const top5 = allScores.slice(0, 5);
                        
                        if (top5.length > 0) {
                            let html = `<div class="ranking-title">🏆 최고 점수</div>`;
                            top5.forEach(({name, score, difficulty, maxCombo}, index) => {
                                const medal = index === 0 ? '🥇' : index === 1 ? '🥈' : index === 2 ? '🥉' : '';
                                html += `
                                    <div class="ranking-item">
                                        <div>${medal} ${name}</div>
                                        <div>점수: ${score} (${difficulty})</div>
                                        <div>최대콤보: x${maxCombo}</div>
                                    </div>
                                `;
                            });
                            rankingBox.innerHTML = html;
                            return;
                        }
                    } catch (firebaseError) {
                        console.warn("Firebase 랭킹 로드 실패, 로컬 랭킹 표시:", firebaseError);
                    }
                }
            }
            
            // Firebase 실패 시 또는 비로그인 사용자는 로컬 랭킹
            let scores = JSON.parse(localStorage.getItem('cosmosHeroScores')) || [];
            let html = `<div class="ranking-title">🏆 최고 점수</div>`;
            
            scores.sort((a, b) => b.score - a.score);
            scores.slice(0, 5).forEach((data, index) => {
                const medal = index === 0 ? '🥇' : index === 1 ? '🥈' : index === 2 ? '🥉' : '';
                html += `
                    <div class="ranking-item">
                        <div>${medal} ${data.name || '플레이어'}</div>
                        <div>점수: ${data.score} (${data.difficulty || 'normal'})</div>
                        <div>최대콤보: x${data.maxCombo || 0}</div>
                    </div>
                `;
            });
            
            rankingBox.innerHTML = html || '<div style="text-align:center;padding:20px;color:#888;">기록이 없습니다</div>';
        } catch (error) {
            console.error("랭킹 표시 오류:", error);
            rankingBox.innerHTML = "<div class='ranking-title'>랭킹 로딩 실패</div>";
        }
    }

    // 초기 랭킹 표시
    showRanking();
});

