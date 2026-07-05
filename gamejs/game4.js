// game4 전용 스크립트 (현재 비워둠)

const video = document.getElementById("video");
const canvas = document.getElementById("canvas");
const ctx = canvas.getContext("2d");

const scoreText = document.getElementById("score");
const timerText = document.getElementById("timer");
const startScreen = document.getElementById("startScreen");
const retryBtn = document.getElementById("retryBtn");
const guideScreen = document.getElementById("guideScreen");
const gameWrapper = document.querySelector(".game-wrapper");
const gamePauseBtn = document.getElementById("gamePauseBtn");
const introCloseBtn = document.getElementById("introCloseBtn");
const pauseScreen = document.getElementById("pauseScreen");
const pauseResumeBtn = document.getElementById("pauseResumeBtn");
const pauseExitBtn = document.getElementById("pauseExitBtn");

function setIntroActive(active) {
  if (gameWrapper) gameWrapper.classList.toggle("intro-active", !!active);
}

function setGuideActive(active) {
  if (gameWrapper) gameWrapper.classList.toggle("guide-active", !!active);
}

function openGuideScreen() {
  if (startScreen) startScreen.style.display = "none";
  setIntroActive(false);
  if (!guideScreen) return;
  guideScreen.style.display = "flex";
  setGuideActive(true);
  guideScreen.style.opacity = "0";
  setTimeout(() => { guideScreen.style.opacity = "1"; }, 50);
}

function closeGuideToIntro() {
  if (guideScreen) {
    guideScreen.style.opacity = "0";
    setTimeout(() => {
      guideScreen.style.display = "none";
      setGuideActive(false);
    }, 300);
  }
  if (startScreen) {
    startScreen.style.display = "flex";
    setIntroActive(true);
  }
}

let countdownActive = false;

function runStartCountdown() {
  return new Promise((resolve) => {
    const overlay = document.getElementById("gameCountdown");
    const numberEl = document.getElementById("countdownNumber");
    if (!overlay || !numberEl) {
      resolve();
      return;
    }
    countdownActive = true;
    overlay.style.display = "flex";
    overlay.setAttribute("aria-hidden", "false");
    const sequence = [3, 2, 1];
    let step = 0;
    const tick = () => {
      if (step >= sequence.length) {
        overlay.style.display = "none";
        overlay.setAttribute("aria-hidden", "true");
        countdownActive = false;
        resolve();
        return;
      }
      numberEl.textContent = String(sequence[step]);
      numberEl.style.animation = "none";
      void numberEl.offsetWidth;
      numberEl.style.animation = "";
      step += 1;
      setTimeout(tick, 1000);
    };
    tick();
  });
}

async function beginGameWithCountdown() {
  if (countdownActive || isPlaying) return;
  if (guideScreen && guideScreen.style.display !== "none") {
    hideGuide();
    await new Promise((r) => setTimeout(r, 360));
  }
  await runStartCountdown();
  startGame();
}

let isPaused = false;

function formatHudScore(value) {
  return Number(value || 0).toLocaleString("ko-KR");
}

function formatHudTime(seconds) {
  const sec = Math.max(0, Math.floor(seconds || 0));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

function updateHud() {
  if (scoreText) scoreText.textContent = formatHudScore(score);
  if (timerText) timerText.textContent = formatHudTime(timeLeft);
}

function setGamePlayingUi(active) {
  if (gameWrapper) gameWrapper.classList.toggle("game-playing", !!active);
}

function setPaused(paused) {
  isPaused = !!paused;
  if (gamePauseBtn) {
    gamePauseBtn.classList.toggle("is-paused", isPaused);
    gamePauseBtn.setAttribute("aria-label", isPaused ? "재개" : "일시정지");
  }
}

function showPauseScreen() {
  if (!pauseScreen) return;
  pauseScreen.style.display = "flex";
  pauseScreen.setAttribute("aria-hidden", "false");
  if (gameWrapper) gameWrapper.classList.add("pause-active");
}

function hidePauseScreen() {
  if (!pauseScreen) return;
  pauseScreen.style.display = "none";
  pauseScreen.setAttribute("aria-hidden", "true");
  if (gameWrapper) gameWrapper.classList.remove("pause-active");
}

function openPauseOverlay() {
  if (!isPlaying || countdownActive) return;
  setPaused(true);
  showPauseScreen();
}

function closePauseOverlay() {
  hidePauseScreen();
  setPaused(false);
}

function exitGameFromPause() {
  clearInterval(gameTimer);
  isPlaying = false;
  hidePauseScreen();
  setPaused(false);
  setGamePlayingUi(false);
  if (window.history.length > 1) {
    window.history.back();
  } else {
    window.location.href = "../FEGhtml/fotal.html";
  }
}

if (gamePauseBtn) {
  gamePauseBtn.addEventListener("click", () => {
    if (!isPlaying) return;
    if (isPaused) closePauseOverlay();
    else openPauseOverlay();
  });
}
if (pauseResumeBtn) pauseResumeBtn.addEventListener("click", () => closePauseOverlay());
if (pauseExitBtn) pauseExitBtn.addEventListener("click", () => exitGameFromPause());

function isMobileViewport() {
  const width = Math.floor(window.visualViewport?.width || window.innerWidth || 1200);
  const height = Math.floor(window.visualViewport?.height || window.innerHeight || 800);
  // 가로 모드에서는 width가 768 초과여도 짧은 높이로 모바일 판별 (앱 WebView)
  return width <= 768 || height <= 520;
}

function isLandscapeLayout() {
  const { width, height } = getStageSize();
  return width > height;
}

function getStageSize() {
  const wrapper = document.querySelector('.game-wrapper');
  if (wrapper) {
    const w = Math.floor(wrapper.clientWidth || 0);
    const h = Math.floor(wrapper.clientHeight || 0);
    if (w > 0 && h > 0) return { width: w, height: h };
  }
  const vv = window.visualViewport;
  return {
    width: Math.max(1, Math.floor(vv?.width || window.innerWidth || 1200)),
    height: Math.max(1, Math.floor(vv?.height || window.innerHeight || 800)),
  };
}

let lastCanvasSize = { width: 1200, height: 800 };

function updateBrickLayoutVars() {
  const w = canvas.width || 1200;
  const h = canvas.height || 800;
  const mobile = isMobileViewport();
  const landscape = isLandscapeLayout();

  // 상단 HUD(일시정지·점수·제한시간)와 겹치지 않도록 벽돌 영역을 아래로
  let hudReserve = 112;
  let topRatio = 0.14;
  if (landscape && (mobile || h <= 560)) {
    hudReserve = 88;
    topRatio = 0.20;
  } else if (landscape) {
    hudReserve = 100;
    topRatio = 0.12;
  } else if (mobile) {
    hudReserve = 132;
    topRatio = 0.16;
  }
  brickOffsetTop = Math.max(hudReserve, Math.floor(h * topRatio));
  brickOffsetLeft = Math.max(10, Math.floor(w * 0.04));

  if (mobile) {
    brickPadding = Math.max(5, Math.floor(w * 0.006));
  } else {
    brickPadding = Math.max(6, Math.floor(w * 0.008));
  }

  updateBrickGridDimensions();
}

function updateBrickGridDimensions() {
  const pad = brickPadding;
  const cols = brickCols;
  const rows = brickRows;
  const availW = Math.max(1, canvas.width - brickOffsetLeft * 2);
  const bottomReserve = Math.max(150, Math.floor(canvas.height * 0.22));
  const availH = Math.max(1, canvas.height - brickOffsetTop - bottomReserve);
  const aspect = getBrickImageAspect();

  brickWidth = Math.floor((availW - (cols - 1) * pad) / cols);
  brickHeight = Math.max(8, Math.floor(brickWidth * aspect));

  const totalH = rows * brickHeight + (rows - 1) * pad;
  if (totalH > availH) {
    brickHeight = Math.max(8, Math.floor((availH - (rows - 1) * pad) / rows));
    brickWidth = Math.max(8, Math.floor(brickHeight / aspect));
  }

  const totalW = cols * brickWidth + (cols - 1) * pad;
  brickOffsetLeft = Math.max(10, Math.floor((canvas.width - totalW) / 2));
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function applyResizeToGameObjects(oldWidth, oldHeight) {
  if (!oldWidth || !oldHeight) return;
  if (!isPlaying) return;

  const scaleX = canvas.width / oldWidth;
  const scaleY = canvas.height / oldHeight;

  if (ball) {
    ball.x *= scaleX;
    ball.y *= scaleY;
    ball.x = clamp(ball.x, (ball.r || BALL_RADIUS), canvas.width - (ball.r || BALL_RADIUS));
    ball.y = clamp(ball.y, (ball.r || BALL_RADIUS), canvas.height - (ball.r || BALL_RADIUS));
  }

  if (Array.isArray(balls) && balls.length > 0) {
    balls.forEach((b) => {
      if (!b) return;
      const r = b.r || b.size || BALL_RADIUS;
      b.x *= scaleX;
      b.y *= scaleY;
      b.x = clamp(b.x, r, canvas.width - r);
      b.y = clamp(b.y, r, canvas.height - r);
    });
  }

  if (paddle) {
    paddle.x *= scaleX;
    paddle.y = canvas.height - 60;
    const defaultWidth = Math.max(120, Math.floor(canvas.width * 0.18));
    paddle.defaultWidth = defaultWidth;
    paddle.maxWidth = Math.floor(canvas.width * 0.3);
    paddle.w = clamp(paddle.w * scaleX, paddle.minWidth || 80, paddle.maxWidth);
    paddle.x = clamp(paddle.x, paddle.w / 2, canvas.width - paddle.w / 2);
    syncPaddleHeightFromImage();
  }

  // 벽돌 폭 재계산 (alive 상태 유지)
  brickWidth = Math.floor((canvas.width - brickOffsetLeft * 2 - (brickCols - 1) * brickPadding) / brickCols);
  if (bricks && bricks.length) {
    for (let r = 0; r < bricks.length; r++) {
      for (let c = 0; c < bricks[r].length; c++) {
        if (!bricks[r][c]) continue;
        bricks[r][c].w = brickWidth;
        bricks[r][c].h = brickHeight;
      }
    }
  }
}

function setCanvasSize() {
  const { width, height } = getStageSize();
  const old = { ...lastCanvasSize };

  canvas.width = width;
  canvas.height = height;
  lastCanvasSize = { width, height };

  ctx.imageSmoothingEnabled = true;
  try {
    ctx.imageSmoothingQuality = 'high';
  } catch (_) {}

  updateBrickLayoutVars();
  applyResizeToGameObjects(old.width, old.height);
}

let score = 0;
let timeLeft = 90; // 90초로 통일
let isPlaying = false;
let gameTimer;

// 게임 상태 변수 추가
let gameStartTime;
let totalCuts = 0;
let successfulCuts = 0;
let missedCuts = 0;
let gameDifficulty = 'normal';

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

// 입력 판정 관련 변수 (타겟 제거로 미사용, 향후 재사용 가능)
let showClapFeedback = false;
let clapFeedbackTime = 0;

// 미디어파이프 좌표 오프셋 설정 (필요하면 40~160 등으로 조절)
const MP_OFFSET_X = 0; // X축 오프셋 (픽셀)
const MP_OFFSET_Y = 0;  // Y축 오프셋 (픽셀)


// 벽돌 이미지 (7×6 그리드)
const BRICK_TYPE = {
  normal: 'normal',
  bomb: 'bomb',
  dupe: 'dupe',
  elect: 'elect',
  count: 'count',
};

const COUNT_BRICK_START = 5;
const COUNT_BRICK_PLACE_COUNT = 4;

const BRICK_IMAGE_FILES = {
  normal: 'Type=Normal.png',
  bomb: 'Type=Bomb.png',
  dupe: 'Type=Dupe Block.png',
  elect: 'Type=Elect.png',
  count: 'Type=Count Block.png',
};

const PADDLE_IMAGE_FILE = '벽돌 패들.png';
const paddleImage = new Image();
paddleImage.src = '../FEGhtml/image/' + encodeURIComponent(PADDLE_IMAGE_FILE);
paddleImage.onload = () => syncPaddleHeightFromImage();

function isPaddleImageReady() {
  return paddleImage.complete && paddleImage.naturalWidth > 0;
}

function getPaddleImageAspect() {
  if (isPaddleImageReady()) {
    return paddleImage.naturalHeight / paddleImage.naturalWidth;
  }
  return 0.14;
}

function syncPaddleHeightFromImage() {
  if (!paddle) return;
  paddle.h = Math.max(10, Math.round(paddle.w * getPaddleImageAspect()));
}

const BRICK_IMAGES = {};
Object.keys(BRICK_IMAGE_FILES).forEach((type) => {
  const img = new Image();
  img.src = '../FEGhtml/image/' + encodeURIComponent(BRICK_IMAGE_FILES[type]);
  img.onload = () => {
    updateBrickLayoutVars();
    if (bricks && bricks.length) {
      for (let r = 0; r < brickRows; r++) {
        for (let c = 0; c < brickCols; c++) {
          if (bricks[r] && bricks[r][c]) {
            bricks[r][c].w = brickWidth;
            bricks[r][c].h = brickHeight;
          }
        }
      }
    }
  };
  BRICK_IMAGES[type] = img;
});

function isBrickImageReady(type = BRICK_TYPE.normal) {
  const img = BRICK_IMAGES[type];
  return img && img.complete && img.naturalWidth > 0;
}

function getBrickImageAspect() {
  if (isBrickImageReady(BRICK_TYPE.normal)) {
    const img = BRICK_IMAGES[BRICK_TYPE.normal];
    return img.naturalHeight / img.naturalWidth;
  }
  return 0.32;
}

function shuffleInPlace(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function createBrickCell(type = BRICK_TYPE.normal) {
  const cell = {
    x: 0,
    y: 0,
    w: brickWidth,
    h: brickHeight,
    alive: true,
    type,
    color: '#888',
  };
  if (type === BRICK_TYPE.count) {
    cell.hits = COUNT_BRICK_START;
  }
  return cell;
}

/** bomb/dupe/elect 각 3개 + count 4개 랜덤 배치 */
function assignRandomSpecialBricks() {
  const slots = [];
  for (let r = 0; r < brickRows; r++) {
    for (let c = 0; c < brickCols; c++) slots.push({ r, c });
  }
  shuffleInPlace(slots);

  const specialTypes = [
    BRICK_TYPE.bomb, BRICK_TYPE.bomb, BRICK_TYPE.bomb,
    BRICK_TYPE.dupe, BRICK_TYPE.dupe, BRICK_TYPE.dupe,
    BRICK_TYPE.elect, BRICK_TYPE.elect, BRICK_TYPE.elect,
  ];
  shuffleInPlace(specialTypes);

  let slotIndex = 0;
  for (let i = 0; i < specialTypes.length; i++) {
    const { r, c } = slots[slotIndex++];
    bricks[r][c].type = specialTypes[i];
  }

  for (let i = 0; i < COUNT_BRICK_PLACE_COUNT; i++) {
    const { r, c } = slots[slotIndex++];
    bricks[r][c].type = BRICK_TYPE.count;
    bricks[r][c].hits = COUNT_BRICK_START;
  }
}

function hitCountBrick(row, col) {
  const b = bricks[row] && bricks[row][col];
  if (!b || !b.alive || b.type !== BRICK_TYPE.count) return;

  playBrickSound();
  b.hits -= 1;
  score += 5;
  updateHud();

  if (b.hits <= 0) {
    createBrickParticles(b.x, b.y, b.w, b.h, b.color);
    b.alive = false;
    score += 5;
    updateHud();
  }
}

function destroyBrickAt(r, c) {
  const b = bricks[r] && bricks[r][c];
  if (!b || !b.alive) return false;

  createBrickParticles(b.x, b.y, b.w, b.h, b.color);
  playBrickSound();
  b.alive = false;
  score += 10;
  updateHud();
  return true;
}

/** 주변 1칸(3×3) 모든 벽돌 파괴 */
function triggerBombBrickEffect(centerRow, centerCol) {
  for (let r = centerRow - 1; r <= centerRow + 1; r++) {
    for (let c = centerCol - 1; c <= centerCol + 1; c++) {
      if (r < 0 || r >= brickRows || c < 0 || c >= brickCols) continue;
      destroyBrickAt(r, c);
    }
  }
}

/** 같은 가로·세로 줄 모든 벽돌에 1 피해(즉시 파괴) */
function triggerElectBrickEffect(centerRow, centerCol) {
  for (let c = 0; c < brickCols; c++) {
    destroyBrickAt(centerRow, c);
  }
  for (let r = 0; r < brickRows; r++) {
    if (r === centerRow) continue;
    destroyBrickAt(r, centerCol);
  }
}

function resolveBrickHit(row, col) {
  const b = bricks[row][col];
  if (!b || !b.alive) return;

  switch (b.type) {
    case BRICK_TYPE.bomb:
      triggerBombBrickEffect(row, col);
      break;
    case BRICK_TYPE.elect:
      triggerElectBrickEffect(row, col);
      break;
    case BRICK_TYPE.dupe:
      destroyBrickAt(row, col);
      activateMultiball();
      break;
    case BRICK_TYPE.count:
      hitCountBrick(row, col);
      break;
    default:
      destroyBrickAt(row, col);
      break;
  }
}

// 벽돌깨기 오브젝트들
let bricks = [];
let brickRows = 6;
let brickCols = 7;
let brickWidth = 0;
let brickHeight = 24;
let brickPadding = 10;
let brickOffsetTop = 120;
let brickOffsetLeft = 40;

const BALL_RADIUS = 8;

let ball = null;
let balls = []; // 멀티볼을 위한 공 배열
let paddle = null;
let particles = []; // 파티클 배열

// 캔버스 크기 설정 (모바일/데스크톱 모두 현재 화면에 맞춤)
// ※ TDZ(Temporal Dead Zone) 방지를 위해 brick/ball/paddle 선언 이후에 실행
setCanvasSize();

window.addEventListener('resize', () => {
  setCanvasSize();
});

if (window.visualViewport) {
  window.visualViewport.addEventListener('resize', () => {
    setCanvasSize();
  }, { passive: true });
}

// ✅ 벽돌 파괴 파티클 클래스
class BrickParticle {
  constructor(x, y, color) {
    this.x = x;
    this.y = y;
    this.vx = (Math.random() - 0.5) * 12; // 수평 속도
    this.vy = (Math.random() - 0.5) * 12 - 3; // 수직 속도 (위쪽으로)
    this.life = 1.0; // 생명력 (1.0에서 0까지)
    this.decay = 0.015; // 생명력 감소 속도
    this.size = Math.random() * 6 + 3; // 크기 (3-9)
    this.color = color; // 벽돌 색상
    this.gravity = 0.3; // 중력
    this.bounce = 0.7; // 바운스 계수
    this.rotation = Math.random() * Math.PI * 2; // 회전각
    this.rotationSpeed = (Math.random() - 0.5) * 0.3; // 회전 속도
  }

  update() {
    this.x += this.vx;
    this.y += this.vy;
    this.vy += this.gravity; // 중력 적용
    this.life -= this.decay;
    this.rotation += this.rotationSpeed;
    
    // 공기 저항
    this.vx *= 0.99;
    this.vy *= 0.99;
    
    // 바닥에서 바운스
    if (this.y > canvas.height - this.size) {
      this.y = canvas.height - this.size;
      this.vy *= -this.bounce;
      this.vx *= 0.8; // 마찰
    }
    
    // 벽에서 바운스
    if (this.x < this.size || this.x > canvas.width - this.size) {
      this.vx *= -this.bounce;
      this.x = Math.max(this.size, Math.min(canvas.width - this.size, this.x));
    }
  }

  draw() {
    if (this.life <= 0) return;
    
    ctx.save();
    ctx.globalAlpha = this.life;
    ctx.translate(this.x, this.y);
    ctx.rotate(this.rotation);
    
    // 벽돌 조각 그리기 (사각형)
    ctx.fillStyle = this.color;
    ctx.fillRect(-this.size/2, -this.size/2, this.size, this.size);
    
    // 하이라이트 효과
    ctx.fillStyle = 'rgba(255, 255, 255, 0.3)';
    ctx.fillRect(-this.size/2, -this.size/2, this.size/3, this.size/3);
    
    ctx.restore();
  }

  isDead() {
    return this.life <= 0;
  }
}

// ✅ 벽돌 파괴 파티클 생성 함수 (성능 최적화)
function createBrickParticles(x, y, width, height, color) {
  // 파티클 개수 제한 (최대 200개)
  if (particles.length > 200) {
    // 오래된 파티클부터 제거
    particles.splice(0, particles.length - 150);
  }
  
  const particleCount = Math.min(8, 15); // 파티클 개수 제한
  for (let i = 0; i < particleCount; i++) {
    // 벽돌 영역 내에서 랜덤한 위치에서 파티클 생성
    const particleX = x + Math.random() * width;
    const particleY = y + Math.random() * height;
    particles.push(new BrickParticle(particleX, particleY, color));
  }
}

// 🔴 멀티볼 활성화 (Dupe Block 전용)
function activateMultiball() {
  try {
    // 이미 멀티볼이 활성화되어 있으면 중복 방지
    if (balls.length > 1) {
      console.log('⚠️ 멀티볼이 이미 활성화되어 있습니다.');
      return;
    }
    
    // ball이 null인 경우 기본 공 생성
    if (!ball) {
      ball = {
        x: canvas.width / 2,
        y: canvas.height - 150,
        r: BALL_RADIUS,
        vx: 4 * (Math.random() > 0.5 ? 1 : -1),
        vy: -5,
        color: '#ffffff'
      };
    }
    
    if (balls.length === 0 && ball) {
      balls.push(ball); // 기존 공을 배열에 추가
    }
    
    // 추가 공 2개 생성 (최대 3개로 제한)
    const maxBalls = 3;
    const ballsToAdd = Math.min(2, maxBalls - balls.length);
    
    for (let i = 0; i < ballsToAdd; i++) {
      const newBall = {
        x: ball.x + (Math.random() - 0.5) * 100,
        y: ball.y,
        vx: (Math.random() - 0.5) * 8,
        vy: ball.vy + (Math.random() - 0.5) * 2,
        r: ball.r, // 반지름
        size: ball.r, // 크기 (호환성)
        color: ball.color || '#ffffff'
      };
      balls.push(newBall);
    }
    
    ball = null; // 단일 공 비활성화
    console.log('✅ 멀티볼 활성화! 공 개수:', balls.length);
  } catch (error) {
    console.error('❌ 멀티볼 활성화 실패:', error);
  }
}

// 벽돌 사운드 재생 함수
function playBrickSound() {
  try {
    const audio = new Audio('../mp3/벽돌.mp3');
    audio.volume = 0.6; // 볼륨 조절 (0.0 ~ 1.0)
    audio.play().catch(error => {
      console.warn('벽돌 사운드 재생 실패:', error);
    });
    console.log('벽돌 사운드 재생');
  } catch (error) {
    console.warn('벽돌 사운드 파일 로드 실패:', error);
  }
}

function initLevel() {
  updateBrickLayoutVars();

  bricks = [];
  for (let r = 0; r < brickRows; r++) {
    const row = [];
    for (let c = 0; c < brickCols; c++) {
      row.push(createBrickCell(BRICK_TYPE.normal));
    }
    bricks.push(row);
  }
  assignRandomSpecialBricks();

  // 공 초기화
  ball = {
    x: canvas.width / 2,
    y: canvas.height - 150,
    r: BALL_RADIUS,
    vx: 4 * (Math.random() > 0.5 ? 1 : -1),
    vy: -5
  };

  // 패들 초기화 (손으로 제어, 기본 위치 가운데)
  const defaultWidth = Math.max(120, Math.floor(canvas.width * 0.18));
  paddle = {
    x: canvas.width / 2,
    y: canvas.height - 60,
    w: defaultWidth,
    h: Math.max(10, Math.round(defaultWidth * getPaddleImageAspect())),
    minWidth: 80,
    maxWidth: Math.floor(canvas.width * 0.3),
    defaultWidth,
  };
  syncPaddleHeightFromImage();
}

const COUNT_BRICK_FILL = '#d3d3d3';

/** Count Block: PNG 배경만 쓰고, 가운데 박힌 5는 지운 뒤 hits만 표시 */
function drawCountBrick(b, bx, by) {
  const countSprite = BRICK_IMAGES[BRICK_TYPE.count];
  if (countSprite && isBrickImageReady(BRICK_TYPE.count)) {
    ctx.drawImage(countSprite, bx, by, b.w, b.h);
  } else {
    ctx.fillStyle = COUNT_BRICK_FILL;
    ctx.fillRect(bx, by, b.w, b.h);
  }

  const padX = b.w * 0.2;
  const padY = b.h * 0.15;
  const maskX = bx + padX;
  const maskY = by + padY;
  const maskW = b.w - padX * 2;
  const maskH = b.h - padY * 2;
  ctx.fillStyle = COUNT_BRICK_FILL;
  if (typeof ctx.roundRect === 'function') {
    ctx.beginPath();
    ctx.roundRect(maskX, maskY, maskW, maskH, Math.min(8, maskH * 0.35));
    ctx.fill();
  } else {
    ctx.fillRect(maskX, maskY, maskW, maskH);
  }

  if (b.hits > 0) {
    ctx.save();
    ctx.translate(bx + b.w / 2, by + b.h / 2);
    ctx.scale(-1, 1);
    ctx.fillStyle = '#111';
    ctx.font = `800 ${Math.max(14, Math.floor(b.h * 0.52))}px Arial, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(b.hits), 0, 0);
    ctx.restore();
  }
}

function drawBricks() {
  // bricks 배열이 초기화되었는지 확인
  if (!bricks || bricks.length === 0) {
    console.warn('⚠️ bricks 배열이 초기화되지 않음, initLevel() 호출');
    initLevel();
    return;
  }
  
  for (let r = 0; r < brickRows; r++) {
    for (let c = 0; c < brickCols; c++) {
      const b = bricks[r][c];
      if (!b || !b.alive) continue;
      const bx = brickOffsetLeft + c * (brickWidth + brickPadding);
      const by = brickOffsetTop + r * (brickHeight + brickPadding);
      b.x = bx; b.y = by;
      b.w = brickWidth;
      b.h = brickHeight;

      const sprite = BRICK_IMAGES[b.type] || BRICK_IMAGES[BRICK_TYPE.normal];

      if (b.type === BRICK_TYPE.count) {
        drawCountBrick(b, bx, by);
      } else if (sprite && isBrickImageReady(b.type)) {
        ctx.drawImage(sprite, bx, by, b.w, b.h);
      } else if (isBrickImageReady(BRICK_TYPE.normal)) {
        ctx.drawImage(BRICK_IMAGES[BRICK_TYPE.normal], bx, by, b.w, b.h);
      } else {
        ctx.fillStyle = b.color || '#555';
        ctx.fillRect(bx, by, b.w, b.h);
      }
    }
  }
}

function drawPaddle() {
  if (!paddle) return;

  const px = paddle.x - paddle.w / 2;
  const py = paddle.y - paddle.h / 2;

  if (isPaddleImageReady()) {
    ctx.drawImage(paddleImage, px, py, paddle.w, paddle.h);
  } else {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(px, py, paddle.w, paddle.h);
  }

  if (bothHandsDetected) {
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 215, 0, 0.85)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    if (typeof ctx.roundRect === 'function') {
      ctx.roundRect(px, py, paddle.w, paddle.h, paddle.h / 2);
    } else {
      ctx.rect(px, py, paddle.w, paddle.h);
    }
    ctx.stroke();
    ctx.restore();
  }
}

function drawBall(ballObj = ball) {
  if (!ballObj) return;
  
  ctx.beginPath();
  ctx.arc(ballObj.x, ballObj.y, ballObj.r || ballObj.size, 0, Math.PI * 2);
  ctx.fillStyle = ballObj.color || '#ffffff';
  ctx.fill();
}

function isBallBelowPaddle(ballObj) {
  if (!paddle || !ballObj) return false;
  const r = ballObj.r || ballObj.size || BALL_RADIUS;
  return ballObj.y - r > paddle.y + paddle.h / 2;
}

function updateBall() {
  // 멀티볼 모드
  if (balls.length > 0) {
    for (let i = balls.length - 1; i >= 0; i--) {
      const currentBall = balls[i];
      const isOut = updateSingleBall(currentBall);
      if (isOut || isBallBelowPaddle(currentBall)) {
        balls.splice(i, 1);
      }
    }

    if (balls.length === 0) {
      endGame();
    }
    return;
  }

  // 단일 공 모드
  if (!ball) return;
  const isOut = updateSingleBall(ball);
  if (isOut || isBallBelowPaddle(ball)) {
    ball = null;
    endGame();
  }
}

/** @returns {boolean} 패들 아래로 떨어져 아웃이면 true */
function updateSingleBall(ball) {
  ball.x += ball.vx;
  ball.y += ball.vy;

  // 벽 충돌
  if (ball.x < ball.r) { ball.x = ball.r; ball.vx *= -1; }
  if (ball.x > canvas.width - ball.r) { ball.x = canvas.width - ball.r; ball.vx *= -1; }
  if (ball.y < ball.r) { ball.y = ball.r; ball.vy *= -1; }

  if (ball.y + ball.r >= paddle.y - paddle.h / 2 &&
      ball.y - ball.r <= paddle.y + paddle.h / 2) {
    if (ball.x >= paddle.x - paddle.w / 2 && ball.x <= paddle.x + paddle.w / 2) {
      const hitPos = (ball.x - paddle.x) / (paddle.w / 2);
      const speed = Math.sqrt(ball.vx * ball.vx + ball.vy * ball.vy);
      const maxAngle = Math.PI / 3; // 60도
      const angle = hitPos * maxAngle;
      ball.vx = speed * Math.sin(angle);
      ball.vy = -Math.abs(speed * Math.cos(angle));
      ball.y = paddle.y - paddle.h / 2 - ball.r - 1;
    }
  }

  const r = ball.r || ball.size || BALL_RADIUS;
  if (paddle && ball.y - r > paddle.y + paddle.h / 2) {
    return true;
  }

  // 벽돌 충돌
  let aliveCount = 0;
  outer: for (let r = 0; r < brickRows; r++) {
    for (let c = 0; c < brickCols; c++) {
      const b = bricks[r][c];
      if (!b.alive) continue;
      aliveCount++;
      if (ball.x + ball.r > b.x && ball.x - ball.r < b.x + b.w &&
          ball.y + ball.r > b.y && ball.y - ball.r < b.y + b.h) {
        // 충돌 방향 계산(단순)
        const overlapLeft = (ball.x + ball.r) - b.x;
        const overlapRight = (b.x + b.w) - (ball.x - ball.r);
        const overlapTop = (ball.y + ball.r) - b.y;
        const overlapBottom = (b.y + b.h) - (ball.y - ball.r);
        const minOverlap = Math.min(overlapLeft, overlapRight, overlapTop, overlapBottom);
        if (minOverlap === overlapLeft) ball.vx = -Math.abs(ball.vx);
        else if (minOverlap === overlapRight) ball.vx = Math.abs(ball.vx);
        else if (minOverlap === overlapTop) ball.vy = -Math.abs(ball.vy);
        else ball.vy = Math.abs(ball.vy);
        
        resolveBrickHit(r, c);
        break outer;
      }
    }
  }

  // 클리어 시 다음 레벨(행 증가)
  if (aliveCount === 0) {
    initLevel();
  }

  return false;
}

// 난이도 설정 (타겟 제거 후 기본 타이머/점수만 사용)
const difficultySettings = {
    easy:   { timeLimit: 90, scoreMultiplier: 1 }, // 90초로 통일
    normal: { timeLimit: 90, scoreMultiplier: 1.5 }, // 90초로 통일
    hard:   { timeLimit: 90, scoreMultiplier: 2 } // 90초로 통일
};

const difficultyDescriptions = {
    easy: "모기가 천천히 날아다니고 크기가 큽니다. 45초의 여유로운 시간이 주어집니다.",
    
    hard: "모기가 빠르게 날아다니고 크기가 작습니다. 20초 안에 높은 점수에 도전하세요!"
};

// URL에서 난이도 가져오기
let urlParams, currentDifficulty, settings;

try {
  urlParams = new URLSearchParams(window.location.search);
  currentDifficulty = urlParams.get('difficulty') || 'normal';
  settings = difficultySettings[currentDifficulty];
  console.log('✅ 설정 로드 완료:', currentDifficulty, settings);
} catch (error) {
  console.error('❌ 설정 로드 실패:', error);
  currentDifficulty = 'normal';
  settings = difficultySettings[currentDifficulty];
}

// gameDifficulty 변수 업데이트
gameDifficulty = currentDifficulty;

// 손 위치로 패들 제어를 위한 변수들
let lastHandCenterX = canvas.width / 2;
let leftHandX = null;
let rightHandX = null;
let bothHandsDetected = false;

// 타겟(모기) 관련 코드 제거됨

// 파티클 관련 코드 제거됨

// 타겟 스폰 제거됨

// 입력 판정 제거됨

// 판정/충돌 로직 제거됨

// ✅ 게임 시작
function startGame() {
  console.log('🎮 게임 시작 함수 호출됨');

  // 시작 시 현재 화면 크기에 맞춰 캔버스/레이아웃 최신화
  setCanvasSize();
  
  // settings가 정의되었는지 확인
  if (!settings) {
    console.error('❌ settings가 정의되지 않음, 기본값 사용');
    settings = difficultySettings.normal;
  }
  
  // 이전 게임 상태 완전 정리
  if (gameTimer) {
    clearInterval(gameTimer);
    gameTimer = null;
  }
  
  isPlaying = true;
  score = 0;
  timeLeft = settings.timeLimit;
  particles = [];
  balls = [];

  // 손 인식 상태 리셋
  leftHandX = null;
  rightHandX = null;
  bothHandsDetected = false;
  
  try {
    initLevel();
    console.log('✅ 레벨 초기화 완료');
  } catch (error) {
    console.error('❌ 레벨 초기화 실패:', error);
    return;
  }
  
  // 게임 통계 초기화
  gameStartTime = Date.now();
  totalCuts = 0;
  successfulCuts = 0;
  missedCuts = 0;
  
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
  
  updateHud();
  setGamePlayingUi(true);
  startScreen.style.display = "none";
  retryBtn.style.display = "none";
  
  // 게임 타이머 (안전한 방식으로)
  gameTimer = setInterval(() => {
    if (!isPlaying) {
      clearInterval(gameTimer);
      return;
    }
    if (isPaused) return;
    
    timeLeft--;
    updateHud();
    
    if (timeLeft <= 0) {
      console.log('⏰ 시간이 다 되었습니다. 게임을 종료합니다.');
      endGame();
    }
  }, 1000);
  
  console.log('✅ 게임 시작 완료');
}

// ✅ 게임 종료
function endGame() {
  console.log('🏁 게임 종료 함수 호출됨');
  
  // 게임 상태 안전하게 종료
  isPlaying = false;
  setGamePlayingUi(false);
  setPaused(false);
  hidePauseScreen();
  
  // 타이머 정리
  if (gameTimer) {
    clearInterval(gameTimer);
    gameTimer = null;
  }
  
  // 메모리 정리
  particles = [];
  balls = [];

  // 게임 통계 계산
  const gameEndTime = Date.now();
  const playTime = Math.round((gameEndTime - gameStartTime) / 1000); // 초 단위
  const accuracy = totalCuts > 0 ? Math.round((successfulCuts / totalCuts) * 100) : 0;
  const tempo = totalCuts > 0 ? Math.round(totalCuts / (playTime / 60)) : 0; // 분당 컷 수
  
  console.log(`📊 게임 통계 - 점수: ${score}, 플레이시간: ${playTime}초, 정확도: ${accuracy}%`);
  
  // 로그인된 사용자인지 확인 (안전한 방식)
  let userName = null;
  
  try {
    // Firebase Auth에서 현재 사용자 확인 (v8 호환성)
    if (window.firebase && window.firebase.auth && window.firebase.auth().currentUser) {
      const user = window.firebase.auth().currentUser;
      userName = user.displayName || user.email.split('@')[0];
      console.log('✅ 로그인된 사용자:', userName);
      
      // 손 기능 분석 통계 계산
      const leftStats = handFunctionStats.left;
      const rightStats = handFunctionStats.right;
      
      // 평균 높이 및 확장 거리 계산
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
        // 평균 높이 비교 (낮을수록 위로 올라간 것)
        const heightDiff = leftStats.avgHeight - rightStats.avgHeight;
        const heightDiffPercent = Math.abs(heightDiff) / Math.max(leftStats.avgHeight, rightStats.avgHeight) * 100;
        
        // 움직임 범위 비교
        const rangeDiff = leftStats.movementRange - rightStats.movementRange;
        const rangeDiffPercent = Math.abs(rangeDiff) / Math.max(leftStats.movementRange || 0.01, rightStats.movementRange || 0.01) * 100;
        
        // 손가락 확장 비교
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
            // 약한 부위 판단 (높이가 높고, 움직임 범위가 작고, 확장이 적은 쪽)
            weakerHand: (leftStats.avgHeight > rightStats.avgHeight && 
                        leftStats.movementRange < rightStats.movementRange) ? 'left' :
                       (rightStats.avgHeight > leftStats.avgHeight && 
                        rightStats.movementRange < leftStats.movementRange) ? 'right' : null
          }
        };
      }
      
      // 상세 게임 기록 저장
      saveDetailedGameRecord(user.uid, {
        gameName: '벽돌 깨기 게임',
        handFunctionAnalysis: handFunctionAnalysis,
        score: score,
        playTime: playTime,
        accuracy: accuracy,
        tempo: tempo,
        totalCuts: totalCuts,
        successfulCuts: successfulCuts,
        missedCuts: missedCuts,
        difficulty: gameDifficulty,
        timestamp: new Date().toISOString()
      });
    } else {
      // 로컬 스토리지에서 사용자 정보 확인
      let userId = null;
      
      // 1. localStorage에서 직접 uid 확인
      const storedUid = localStorage.getItem('uid');
      if (storedUid) {
        userId = storedUid;
        console.log('📱 localStorage에서 uid 확인:', userId);
      }
      
      // 2. userInfo에서 확인
      const userInfo = localStorage.getItem('userInfo');
      if (userInfo) {
        const userData = JSON.parse(userInfo);
        userName = userData.displayName || userData.username || userData.email?.split('@')[0];
        console.log('📱 로컬 사용자 정보:', userData);
        
        // userInfo에 uid가 있으면 우선 사용
        if (userData.uid) {
          userId = userData.uid;
        }
      }
      
      // uid가 있으면 Firebase에 저장 시도
      if (userId) {
        const playTime = Math.round((Date.now() - gameStartTime) / 1000);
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
        
        saveDetailedGameRecord(userId, {
          gameName: '벽돌 깨기 게임',
          handFunctionAnalysis: handFunctionAnalysis,
          score: score,
          playTime: playTime,
          accuracy: accuracy,
          tempo: tempo,
          totalCuts: totalCuts,
          successfulCuts: successfulCuts,
          missedCuts: missedCuts,
          difficulty: gameDifficulty,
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

  setTimeout(() => {
    showResultScreen({ score, accuracy });
  }, 300);
}

function formatResultScore(value) {
  return Number(value || 0).toLocaleString('ko-KR');
}

function getResultHeadline(accuracy, finalScore) {
  const acc = parseFloat(accuracy || 0);
  if (acc > 0) {
    if (acc >= 90) return '아주 잘하셨어요!';
    if (acc >= 70) return '잘하셨어요!';
    if (acc >= 50) return '좋아요!';
    return '수고하셨어요!';
  }
  const s = Number(finalScore || 0);
  if (s >= 800) return '아주 잘하셨어요!';
  if (s >= 400) return '잘하셨어요!';
  if (s >= 150) return '좋아요!';
  return '수고하셨어요!';
}

/** game1과 동일 스타일 결과 화면 */
function showResultScreen({ score: finalScore, accuracy }) {
  if (retryBtn) retryBtn.style.display = 'none';

  document.querySelectorAll('.game-end-buttons').forEach((el) => el.remove());
  const existing = document.getElementById('resultOverlay');
  if (existing) existing.remove();

  const bestKey = 'brick_breaker_best_score';
  const prevBest = parseInt(localStorage.getItem(bestKey) || '0', 10);
  const isNewRecord = finalScore > prevBest;
  if (isNewRecord) localStorage.setItem(bestKey, String(finalScore));

  const overlay = document.createElement('div');
  overlay.id = 'resultOverlay';
  overlay.className = 'result-overlay';
  overlay.style.cssText = `
    position: fixed;
    inset: 0;
    z-index: 2000;
    display: flex;
    justify-content: center;
    align-items: center;
    background: rgba(0, 0, 0, 0.78);
    backdrop-filter: blur(10px);
    -webkit-backdrop-filter: blur(10px);
    padding: 24px 20px;
    box-sizing: border-box;
  `;

  const panel = document.createElement('div');
  panel.className = 'result-panel';
  panel.style.cssText = `
    width: 100%;
    max-width: 400px;
    margin: 0 auto;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    text-align: center;
    color: #fff;
    font-family: 'Noto Sans KR', system-ui, -apple-system, BlinkMacSystemFont, sans-serif;
  `;

  const headline = document.createElement('h2');
  headline.textContent = getResultHeadline(accuracy, finalScore);
  headline.style.cssText = `
    display: block;
    width: 100%;
    margin: 0 0 28px;
    padding: 0;
    text-align: center;
    align-self: center;
    font-size: clamp(1.75rem, 5vw, 2.25rem);
    font-weight: 800;
    letter-spacing: -0.02em;
    line-height: 1.3;
  `;

  const scoreWrap = document.createElement('div');
  scoreWrap.style.cssText = `
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    width: 100%;
    margin: 0 auto 36px;
    overflow: visible;
  `;

  if (isNewRecord) {
    const badge = document.createElement('div');
    badge.textContent = '신기록\n달성';
    badge.style.cssText = `
      position: relative;
      margin: 0 auto 20px;
      background: #ececec;
      color: #111;
      font-size: 1.15rem;
      font-weight: 800;
      line-height: 1.3;
      padding: 16px 22px;
      border-radius: 16px;
      white-space: pre-line;
      text-align: center;
      box-shadow: 0 6px 20px rgba(0,0,0,0.3);
      z-index: 2;
      min-width: 88px;
    `;
    const tail = document.createElement('span');
    tail.style.cssText = `
      position: absolute;
      right: 18px;
      bottom: -8px;
      width: 16px;
      height: 16px;
      background: #ececec;
      transform: rotate(45deg);
      border-radius: 2px;
    `;
    badge.appendChild(tail);
    scoreWrap.appendChild(badge);
  }

  const scoreEl = document.createElement('div');
  scoreEl.textContent = formatResultScore(finalScore);
  scoreEl.style.cssText = `
    width: 100%;
    text-align: center;
    font-size: clamp(2.5rem, 10vw, 3.5rem);
    font-weight: 800;
    line-height: 1.1;
    letter-spacing: -0.03em;
    word-break: break-all;
  `;
  scoreWrap.appendChild(scoreEl);

  const coinRow = document.createElement('div');
  coinRow.style.cssText = `
    display: flex;
    justify-content: space-between;
    align-items: center;
    width: 100%;
    margin-bottom: 40px;
    font-size: 1.05rem;
    font-weight: 600;
  `;
  const coinLabel = document.createElement('span');
  coinLabel.textContent = '획득 코인';
  const coinValue = document.createElement('span');
  coinValue.textContent = formatResultScore(finalScore);
  coinRow.appendChild(coinLabel);
  coinRow.appendChild(coinValue);

  const actions = document.createElement('div');
  actions.style.cssText = `
    display: flex;
    gap: 12px;
    width: 100%;
  `;

  const retryButton = document.createElement('button');
  retryButton.type = 'button';
  retryButton.textContent = '다시하기';
  retryButton.style.cssText = `
    flex: 1;
    min-height: 52px;
    padding: 14px 20px;
    border: none;
    border-radius: 14px;
    background: #ffffff;
    color: #111;
    font-size: 1.05rem;
    font-weight: 700;
    cursor: pointer;
    font-family: inherit;
  `;
  retryButton.onclick = () => window.location.reload();

  const exitButton = document.createElement('button');
  exitButton.type = 'button';
  exitButton.textContent = '나가기';
  exitButton.style.cssText = `
    flex: 1;
    min-height: 52px;
    padding: 14px 20px;
    border: 1px solid rgba(255, 255, 255, 0.55);
    border-radius: 14px;
    background: rgba(255, 255, 255, 0.12);
    color: #fff;
    font-size: 1.05rem;
    font-weight: 700;
    cursor: pointer;
    font-family: inherit;
  `;
  exitButton.onclick = () => {
    if (window.history.length > 1) window.history.back();
    else window.location.href = '../FEGhtml/fotal.html';
  };

  actions.appendChild(retryButton);
  actions.appendChild(exitButton);

  panel.appendChild(headline);
  panel.appendChild(scoreWrap);
  panel.appendChild(coinRow);
  panel.appendChild(actions);
  overlay.appendChild(panel);
  document.body.appendChild(overlay);
}

// 상세 게임 기록 저장 (안전한 방식)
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
    const gameId = 'brick_game'; // 벽돌 게임 ID
    const statsRef = db.collection('users').doc(userId).collection('gameRecords').doc(gameId);
    const profileRef = db.collection('users').doc(userId).collection('profile').doc('basic');
    
    // 병렬로 읽기 작업 수행
    const [statsDoc, profileDoc] = await Promise.all([
      statsRef.get(),
      profileRef.get()
    ]);
    
    // 배치 작업 시작
    const batch = db.batch();
    
    // 1. 게임 기록 컬렉션에 저장 (직접 컬렉션)
    const gameRecordRef = db.collection('users').doc(userId).collection('gameRecords').doc();
    batch.set(gameRecordRef, {
      ...gameData,
      gameId: gameId, // 게임 ID 추가
      playedAt: window.firebase.firestore.FieldValue.serverTimestamp(), // playedAt 필드 추가
      createdAt: window.firebase.firestore.FieldValue.serverTimestamp()
    });
    
    // 2. 게임 기록 서브컬렉션에도 저장 (미션 시스템 호환)
    const subRecordRef = db.collection('users').doc(userId).collection('gameRecords').doc(gameId).collection('records').doc();
    batch.set(subRecordRef, {
      ...gameData,
      gameId: gameId,
      playedAt: window.firebase.firestore.FieldValue.serverTimestamp(), // playedAt 필드 추가
      createdAt: window.firebase.firestore.FieldValue.serverTimestamp(),
      userId: userId
    });
    
    // 3. 사용자 게임 통계 업데이트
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
    
    // 4. 포인트 업데이트 (점수를 포인트로 누적)
    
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
        // 문서가 없으면 생성 (기본 정보는 회원가입 시 생성되어야 하지만, 혹시 모를 경우를 대비)
        const profileData = profileDoc.exists ? profileDoc.data() : {};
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
    } catch (error) {
      console.error('❌ registeredUsers 업데이트 오류:', error);
      console.error('에러 상세:', error.message, error.code);
      console.error('스택:', error.stack);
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
    try {
      await batch.commit();
      console.log('✅ 배치 커밋 완료');
      
      // registeredUsers 업데이트 확인
      const verifyRegisteredUser = await db.collection('registeredUsers').doc(userId).get();
      if (verifyRegisteredUser.exists) {
        const registeredData = verifyRegisteredUser.data();
        console.log('🔍 registeredUsers 확인 - totalScore:', registeredData.totalScore);
      } else {
        console.warn('⚠️ registeredUsers 문서가 여전히 존재하지 않습니다.');
      }
    } catch (batchError) {
      console.error('❌ 배치 커밋 실패:', batchError);
      console.error('에러 상세:', batchError.message, batchError.code);
      throw batchError; // 에러를 다시 던져서 상위에서 처리할 수 있도록
    }
    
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

// ✅ Mediapipe 설정 (오류 처리 포함)
let hands = null;

try {
  hands = new Hands({
    locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`,
  });

  hands.setOptions({
    maxNumHands: 2,
    modelComplexity: 1,
    minDetectionConfidence: 0.7,
    minTrackingConfidence: 0.7,
  });
  
  console.log('✅ MediaPipe Hands 초기화 성공');
} catch (error) {
  console.error('❌ MediaPipe Hands 초기화 실패:', error);
  // MediaPipe 실패 시 대체 처리
  alert('손 인식 기능을 사용할 수 없습니다. 카메라 권한을 확인해주세요.');
}

// MediaPipe 결과 처리 (안전한 방식)
if (hands) {
  hands.onResults((results) => {
    try {
      // results가 유효한지 확인
      if (!results) {
        console.warn('⚠️ MediaPipe results가 null/undefined');
        return;
      }
      
      // 양손 감지를 위해 결과를 전역 변수에 저장
      window.handsResults = results;
      
      ctx.save();
      ctx.scale(-1, 1);
      ctx.translate(-canvas.width, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      // 손 위치 초기화
      leftHandX = null;
      rightHandX = null;
      bothHandsDetected = false;

      // 손 기능 분석 통계 추적 (게임 중일 때만)
      if (isPlaying && !isPaused && results.multiHandLandmarks) {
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
    const handPositions = [];
    
    // MediaPipe 방식: 타겟터치와 동일한 좌표 변환
    
    for (let i = 0; i < results.multiHandLandmarks.length; i++) {
      const landmarks = results.multiHandLandmarks[i];
      
      // 손 구분 (오른손 빨간색, 왼손 파란색)
      let handColor = "#00fff2";
      let isRightHand = false;
      
      if (results.multiHandedness && results.multiHandedness[i]) {
        const handedness = results.multiHandedness[i].label;
        if (handedness === "Right") {
          handColor = "#FF0000"; // 빨간색 (오른손)
          isRightHand = true;
        } else if (handedness === "Left") {
          handColor = "#0000FF"; // 파란색 (왼손)
          isRightHand = false;
        }
      } else {
        // handedness 정보가 없을 경우 순서로 구분
        if (i === 0) {
          handColor = "#FF0000"; // 첫 번째 손 - 빨간색 (보통 오른손)
          isRightHand = true;
        } else {
          handColor = "#0000FF"; // 두 번째 손 - 파란색 (보통 왼손)
          isRightHand = false;
        }
      }
      
      // 오프셋이 적용된 랜드마크 생성
      const offsetLandmarks = landmarks.map(landmark => {
        const canvasX = landmark.x * canvas.width;
        const canvasY = landmark.y * canvas.height;
        const offsetX = canvasX + MP_OFFSET_X;
        const offsetY = canvasY - MP_OFFSET_Y;
        return { x: offsetX / canvas.width, y: offsetY / canvas.height };
      });
      
      drawConnectors(ctx, offsetLandmarks, HAND_CONNECTIONS, { color: handColor, lineWidth: 2 });
      drawLandmarks(ctx, offsetLandmarks, { color: handColor, radius: 3 });

      // 손 중심 위치 계산 (MediaPipe 방식)
      const centerX = offsetLandmarks.reduce((sum, p) => sum + p.x, 0) / offsetLandmarks.length;
      const handX = centerX * canvas.width;
      
      // 손 위치 저장
      if (isRightHand) {
        rightHandX = handX;
      } else {
        leftHandX = handX;
      }
      
      handPositions.push({ x: handX, isRight: isRightHand });
    }

    // 패들 제어 로직
    if (paddle) {
      if (leftHandX !== null && rightHandX !== null) {
        // 양손이 모두 감지된 경우
        bothHandsDetected = true;
        
        // 양손의 평균 위치로 패들 이동
        const avgX = (leftHandX + rightHandX) / 2;
        paddle.x = Math.max(paddle.w / 2, Math.min(canvas.width - paddle.w / 2, avgX));
        
        // 양손 거리에 따른 패들 크기 조절
        const handDistance = Math.abs(rightHandX - leftHandX);
        const minDistance = 50;  // 최소 거리
        const maxDistance = 300; // 최대 거리
        
        // 거리를 0-1 범위로 정규화
        const normalizedDistance = Math.max(0, Math.min(1, (handDistance - minDistance) / (maxDistance - minDistance)));
        
        // 패들 크기 계산 (거리에 비례)
        paddle.w = paddle.minWidth + (paddle.maxWidth - paddle.minWidth) * normalizedDistance;
        syncPaddleHeightFromImage();
      } else if (leftHandX !== null || rightHandX !== null) {
        // 한 손만 감지된 경우
        bothHandsDetected = false;
        const singleHandX = leftHandX !== null ? leftHandX : rightHandX;
        paddle.x = Math.max(paddle.w / 2, Math.min(canvas.width - paddle.w / 2, singleHandX));
        
        // 기본 크기로 복원
        paddle.w = paddle.defaultWidth;
        syncPaddleHeightFromImage();
      }
    }
  } else {
    // 손이 감지되지 않은 경우
    bothHandsDetected = false;
    if (paddle) {
      paddle.w = paddle.defaultWidth;
      syncPaddleHeightFromImage();
    }
  }

  // 게임 오브젝트 그리기/업데이트
  if (isPlaying && !isPaused) {
    try {
      updateBall();
      drawBricks();
      if (paddle) drawPaddle();
      if (ball) drawBall();
    } catch (error) {
      console.error('❌ 게임 오브젝트 렌더링 오류:', error);
    }
    
    // 멀티볼 그리기
    balls.forEach(ball => drawBall(ball));
    
    // 파티클 업데이트 및 그리기 (성능 최적화)
    // 파티클 개수 제한 (최대 50개로 더 엄격하게)
    if (particles.length > 50) {
      particles = particles.slice(-50); // 최신 50개만 유지
    }
    
    // 죽은 파티클 제거 및 업데이트
    particles = particles.filter(p => {
      if (p.isDead()) return false;
      try {
        p.update();
        p.draw();
        return true;
      } catch (error) {
        console.warn('⚠️ 파티클 업데이트 오류:', error);
        return false;
      }
    });
    
  }

      ctx.restore();
    } catch (error) {
      console.error('❌ MediaPipe 결과 처리 중 오류:', error);
      ctx.restore();
    }
  });
}

// ✅ 카메라 시작 (안전한 방식)
let camera = null;

function getCameraSize() {
  const { width: stageWidth, height: stageHeight } = getStageSize();
  const landscape = stageWidth > stageHeight;
  if (isMobileViewport()) {
    if (landscape) {
      return { width: Math.min(1280, stageWidth), height: Math.min(720, stageHeight) };
    }
    return { width: Math.min(720, stageWidth), height: Math.min(1280, stageHeight) };
  }
  return { width: 1200, height: 800 };
}

function createCamera() {
  const { width, height } = getCameraSize();
  return new Camera(video, {
    onFrame: async () => {
      try {
        await hands.send({ image: video });
      } catch (error) {
        console.warn('⚠️ MediaPipe 프레임 처리 오류:', error);
      }
    },
    width,
    height,
  });
}

async function startCamera() {
  try {
    // 카메라 장치 확인
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      alert('이 브라우저는 카메라를 지원하지 않습니다. Chrome, Edge, Firefox를 사용해주세요.');
      return;
    }

    setCanvasSize();
    camera = createCamera();
    await camera.start();
    console.log('✅ 카메라 시작 성공');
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

if (hands) {
  (async () => {
    try {
      await startCamera();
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
} else {
  console.warn('⚠️ MediaPipe가 초기화되지 않아 카메라를 시작할 수 없습니다.');
}

// 모바일 회전 시 캔버스 갱신 + 카메라 재시작
window.addEventListener('orientationchange', () => {
  if (!isMobileViewport()) return;
  setTimeout(async () => {
    setCanvasSize();
    if (!camera) return;
    try {
      camera.stop();
    } catch (_) {}
    camera = null;
    await startCamera();
  }, 300);
});

function initializeUI() {
  if (startScreen) {
    startScreen.style.display = "flex";
    setIntroActive(true);
  }
  if (guideScreen) {
    guideScreen.style.display = "none";
    setGuideActive(false);
  }
  if (introCloseBtn) {
    introCloseBtn.onclick = () => {
      if (window.history.length > 1) {
        window.history.back();
      } else {
        window.location.href = "../FEGhtml/fotal.html";
      }
    };
  }
  const guideCloseBtn = document.getElementById("guideCloseBtn");
  if (guideCloseBtn) guideCloseBtn.onclick = () => closeGuideToIntro();

  const showGuideBtn = document.getElementById("showGuideBtn");
  if (showGuideBtn) {
    showGuideBtn.onclick = () => {
      try {
        showGuide();
      } catch (error) {
        console.error("게임 시작 오류:", error);
        beginGameWithCountdown();
      }
    };
  }

  const startGameBtn = document.getElementById("startGameBtn");
  if (startGameBtn) startGameBtn.onclick = () => beginGameWithCountdown();

  updateHud();
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initializeUI);
} else {
  initializeUI();
}

retryBtn.addEventListener('click', () => {
  startScreen.style.display = "flex";
  setIntroActive(true);
  setGamePlayingUi(false);
  retryBtn.style.display = "none";
});

// 가이드 화면 보여주기
function showGuide() {
    openGuideScreen();
}

// 가이드 화면 숨기기
function hideGuide() {
    if (!guideScreen) return;
    guideScreen.style.opacity = "0";
    setTimeout(() => {
        guideScreen.style.display = "none";
        setGuideActive(false);
    }, 350);
}

// 난이도 설명 표시
function showDifficultyDescription() {
    const description = document.createElement('div');
    description.className = 'difficulty-description';
    description.textContent = difficultyDescriptions[currentDifficulty];
    description.style.cssText = `
        position: absolute;
        top: 50%;
        left: 50%;
        transform: translate(-50%, 100px);
        background: rgba(0, 0, 0, 0.8);
        color: #00fff2;
        padding: 10px 20px;
        border-radius: 10px;
        font-size: 1.2em;
        text-align: center;
        z-index: 101;
        white-space: nowrap;
    `;
    startScreen.appendChild(description);
    
    // 3초 후 설명 제거
    setTimeout(() => {
        description.style.opacity = '0';
        setTimeout(() => description.remove(), 500);
    }, 3000);
}


