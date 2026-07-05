const video = document.getElementById("video");
const canvas = document.getElementById("canvas");
const ctx = canvas.getContext("2d");

const scoreText = document.getElementById("score");
const timerText = document.getElementById("timer");
const rankEl = document.getElementById("ranking");
const startScreen = document.getElementById("startScreen");
const startBtn = document.getElementById("startBtn");
const retryBtn = document.getElementById("retryBtn");
const rankingBtn = document.getElementById("rankingBtn");
const guideScreen = document.getElementById("guideScreen");
const closeGuideBtn = document.getElementById("closeGuideBtn");

function isMobileViewport() {
  const width = Math.floor(window.visualViewport?.width || window.innerWidth || 1200);
  return width <= 768;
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
  if (!isMobileViewport()) return;
  // 모바일에서 너무 큰 여백/간격을 줄여 화면에 잘 맞도록 조정
  brickOffsetLeft = Math.max(10, Math.floor(canvas.width * 0.04));
  brickOffsetTop = Math.max(55, Math.floor(canvas.height * 0.10));
  brickPadding = Math.max(6, Math.floor(canvas.width * 0.008));
  brickHeight = Math.max(16, Math.min(24, Math.floor(canvas.height * 0.03)));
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
    ball.x = clamp(ball.x, (ball.r || 10), canvas.width - (ball.r || 10));
    ball.y = clamp(ball.y, (ball.r || 10), canvas.height - (ball.r || 10));
  }

  if (Array.isArray(balls) && balls.length > 0) {
    balls.forEach((b) => {
      if (!b) return;
      const r = b.r || b.size || 10;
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
  updateTargetCircleLayout();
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


// 벽돌깨기 오브젝트들
let bricks = [];
let brickRows = 5;
let brickCols = 10;
let brickWidth = 0;
let brickHeight = 24;
let brickPadding = 10;
let brickOffsetTop = 80;
let brickOffsetLeft = 40;

let ball = null;
let balls = []; // 멀티볼을 위한 공 배열
let paddle = null;
let particles = []; // 파티클 배열
let powerups = []; // 파워업 아이템 배열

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

// 파워업 상태 변수들
let paddleExpanded = false;
let paddleExpandTimer = 0;
let bombBallActive = false;
let bombBallTimer = 0;
const POWERUP_DURATION = 10000; // 10초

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

// 🎁 파워업 아이템 클래스 (고품질)
class PowerupItem {
  constructor(x, y, type) {
    this.x = x;
    this.y = y;
    this.type = type; // 'multiball', 'expand', 'bomb'
    this.vy = 1.5; // 떨어지는 속도 (더 천천히)
    this.vx = (Math.random() - 0.5) * 2; // 좌우 흔들림
    this.size = 35; // 크기 증가
    this.collected = false;
    this.pulseTimer = 0;
    this.sparkleTimer = 0;
    this.rotation = 0;
    this.rotationSpeed = 0.05;
    this.bounceHeight = 0;
    this.bounceSpeed = 0.1;
    this.glowIntensity = 0;
    this.sparkles = []; // 반짝이 파티클들
    
    // 파워업별 고품질 색상과 효과
    this.colors = {
      multiball: {
        primary: '#ff4444',
        secondary: '#ff8888',
        glow: '#ff0000',
        shadow: 'rgba(255, 68, 68, 0.5)'
      },
      expand: {
        primary: '#44ff44',
        secondary: '#88ff88',
        glow: '#00ff00',
        shadow: 'rgba(68, 255, 68, 0.5)'
      },
      bomb: {
        primary: '#ffaa00',
        secondary: '#ffcc44',
        glow: '#ff8800',
        shadow: 'rgba(255, 170, 0, 0.5)'
      }
    };
    
    // 초기 반짝이 생성
    this.createSparkles();
  }
  
  // 반짝이 파티클 생성
  createSparkles() {
    for (let i = 0; i < 8; i++) {
      this.sparkles.push({
        x: (Math.random() - 0.5) * this.size,
        y: (Math.random() - 0.5) * this.size,
        life: Math.random(),
        maxLife: Math.random() * 0.5 + 0.5,
        speed: Math.random() * 0.02 + 0.01
      });
    }
  }
  
  update() {
    // 물리 업데이트
    this.x += this.vx;
    this.y += this.vy;
    this.vx *= 0.98; // 공기 저항
    
    // 애니메이션 타이머들
    this.pulseTimer += 0.08;
    this.sparkleTimer += 0.15;
    this.rotation += this.rotationSpeed;
    this.bounceHeight = Math.sin(this.pulseTimer * 2) * 3;
    this.glowIntensity = (Math.sin(this.pulseTimer * 3) + 1) * 0.5;
    
    // 반짝이 업데이트
    this.sparkles.forEach(sparkle => {
      sparkle.life -= sparkle.speed;
      if (sparkle.life <= 0) {
        sparkle.life = sparkle.maxLife;
        sparkle.x = (Math.random() - 0.5) * this.size;
        sparkle.y = (Math.random() - 0.5) * this.size;
      }
    });
    
    // 화면 밖으로 나가면 제거
    if (this.y > canvas.height + this.size) {
      this.collected = true;
    }
  }
  
  draw() {
    if (this.collected) return;
    
    ctx.save();
    
    const colors = this.colors[this.type];
    const currentY = this.y + this.bounceHeight;
    
    // 펄스 효과
    const pulse = 1 + Math.sin(this.pulseTimer) * 0.15;
    const size = this.size * pulse;
    
    // 회전 적용
    ctx.translate(this.x, currentY);
    ctx.rotate(this.rotation);
    
    // 외부 글로우 효과
    const glowSize = size + 20 + this.glowIntensity * 10;
    const gradient = ctx.createRadialGradient(0, 0, size/2, 0, 0, glowSize/2);
    gradient.addColorStop(0, colors.shadow);
    gradient.addColorStop(0.7, 'rgba(255, 255, 255, 0.1)');
    gradient.addColorStop(1, 'transparent');
    
    ctx.fillStyle = gradient;
    ctx.fillRect(-glowSize/2, -glowSize/2, glowSize, glowSize);
    
    // 메인 그라데이션 박스
    const mainGradient = ctx.createLinearGradient(-size/2, -size/2, size/2, size/2);
    mainGradient.addColorStop(0, colors.secondary);
    mainGradient.addColorStop(0.5, colors.primary);
    mainGradient.addColorStop(1, colors.primary);
    
    ctx.fillStyle = mainGradient;
    ctx.fillRect(-size/2, -size/2, size, size);
    
    // 테두리 효과
    ctx.strokeStyle = colors.glow;
    ctx.lineWidth = 2 + this.glowIntensity * 2;
    ctx.strokeRect(-size/2, -size/2, size, size);
    
    // 반짝이 파티클들
    this.sparkles.forEach(sparkle => {
      const alpha = sparkle.life;
      if (alpha > 0) {
        ctx.fillStyle = `rgba(255, 255, 255, ${alpha})`;
        ctx.fillRect(sparkle.x - 1, sparkle.y - 1, 2, 2);
      }
    });
    
    // 하이라이트 효과
    const highlightGradient = ctx.createLinearGradient(-size/2, -size/2, 0, 0);
    highlightGradient.addColorStop(0, 'rgba(255, 255, 255, 0.8)');
    highlightGradient.addColorStop(1, 'rgba(255, 255, 255, 0.2)');
    
    ctx.fillStyle = highlightGradient;
    ctx.fillRect(-size/2, -size/2, size/2, size/2);
    
    // 고품질 아이콘 그리기
    ctx.fillStyle = 'white';
    ctx.shadowColor = 'rgba(0, 0, 0, 0.8)';
    ctx.shadowBlur = 4;
    ctx.font = 'bold 18px Arial';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    
    let icon = '';
    switch(this.type) {
      case 'multiball': icon = '●●●'; break;
      case 'expand': icon = '↔'; break;
      case 'bomb': icon = '💥'; break;
    }
    
    ctx.fillText(icon, 0, 0);
    
    ctx.restore();
  }
  
  checkCollision(handX, handY) {
    const distance = Math.sqrt(
      Math.pow(handX - this.x, 2) + 
      Math.pow(handY - this.y, 2)
    );
    return distance < this.size;
  }
  
  // 패들과의 충돌 감지
  checkPaddleCollision(paddle) {
    // 확장 패들 고려
    const currentPaddleWidth = paddleExpanded ? paddle.w * 2 : paddle.w;
    
    // 패들 영역
    const paddleLeft = paddle.x - currentPaddleWidth / 2;
    const paddleRight = paddle.x + currentPaddleWidth / 2;
    const paddleTop = paddle.y - paddle.h / 2;
    const paddleBottom = paddle.y + paddle.h / 2;
    
    // 파워업 영역
    const powerupLeft = this.x - this.size / 2;
    const powerupRight = this.x + this.size / 2;
    const powerupTop = this.y - this.size / 2;
    const powerupBottom = this.y + this.size / 2;
    
    // AABB 충돌 감지
    return (powerupLeft < paddleRight && 
            powerupRight > paddleLeft && 
            powerupTop < paddleBottom && 
            powerupBottom > paddleTop);
  }
}

// 🎁 파워업 활성화 함수들 (안전한 방식)
function activatePowerup(type) {
  try {
    console.log(`🎁 파워업 활성화 시도: ${type}`);
    
    switch(type) {
      case 'multiball':
        activateMultiball();
        break;
      case 'expand':
        activateExpandPaddle();
        break;
      case 'bomb':
        activateBombBall();
        break;
      default:
        console.warn(`⚠️ 알 수 없는 파워업 타입: ${type}`);
    }
  } catch (error) {
    console.error(`❌ 파워업 활성화 실패 (${type}):`, error);
  }
}

// 🔴 멀티볼 활성화 (안전한 방식)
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
        r: 10,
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

// 📏 확장 패들 활성화 (안전한 방식)
function activateExpandPaddle() {
  try {
    // 이미 확장되어 있으면 중복 방지
    if (paddleExpanded) {
      console.log('⚠️ 확장 패들이 이미 활성화되어 있습니다.');
      return;
    }
    
    paddleExpanded = true;
    paddleExpandTimer = Date.now();
    console.log('✅ 확장 패들 활성화!');
  } catch (error) {
    console.error('❌ 확장 패들 활성화 실패:', error);
  }
}

// 💥 폭탄 공 활성화 (안전한 방식)
function activateBombBall() {
  try {
    // 이미 폭탄 공이 활성화되어 있으면 중복 방지
    if (bombBallActive) {
      console.log('⚠️ 폭탄 공이 이미 활성화되어 있습니다.');
      return;
    }
    
    bombBallActive = true;
    bombBallTimer = Date.now();
    console.log('✅ 폭탄 공 활성화!');
  } catch (error) {
    console.error('❌ 폭탄 공 활성화 실패:', error);
  }
}

// 파워업 생성 (벽돌이 깨질 때 30% 확률) - 성능 최적화
function createPowerup(x, y) {
  // 파워업 개수 제한 (최대 5개)
  if (powerups.length >= 5) {
    return; // 파워업이 너무 많으면 생성하지 않음
  }
  
  if (Math.random() < 0.3) { // 30% 확률로 감소
    const types = ['multiball', 'expand', 'bomb'];
    const randomType = types[Math.floor(Math.random() * types.length)];
    const powerup = new PowerupItem(x, y, randomType);
    powerups.push(powerup);
    
    // 파워업 생성 시 화려한 파티클 효과 (파티클 개수 제한)
    createPowerupSpawnEffect(x, y, randomType);
    console.log(`✨ 파워업 생성: ${randomType} at (${x}, ${y})`);
  }
}

// 파워업 생성 시 스폰 효과 (성능 최적화)
function createPowerupSpawnEffect(x, y, type) {
  const colors = {
    multiball: '#ff4444',
    expand: '#44ff44', 
    bomb: '#ffaa00'
  };
  
  // 스폰 파티클 생성 (개수 제한)
  const particleCount = Math.min(6, 12); // 파티클 개수 제한
  for (let i = 0; i < particleCount; i++) {
    const angle = (i / particleCount) * Math.PI * 2;
    const speed = 3 + Math.random() * 2;
    const particle = new BrickParticle(x, y, colors[type]);
    particle.vx = Math.cos(angle) * speed;
    particle.vy = Math.sin(angle) * speed;
    particle.life = 1.0;
    particle.decay = 0.02;
    particle.size = 4;
    particles.push(particle);
  }
}

// 파워업 획득 시 수집 효과 (성능 최적화)
function createPowerupCollectEffect(x, y, type) {
  const colors = {
    multiball: '#ff4444',
    expand: '#44ff44', 
    bomb: '#ffaa00'
  };
  
  // 폭발형 파티클 효과 (개수 제한)
  const explosionCount = Math.min(10, 20); // 파티클 개수 제한
  for (let i = 0; i < explosionCount; i++) {
    const angle = Math.random() * Math.PI * 2;
    const speed = 2 + Math.random() * 4;
    const particle = new BrickParticle(x, y, colors[type]);
    particle.vx = Math.cos(angle) * speed;
    particle.vy = Math.sin(angle) * speed - 2; // 위쪽으로 더 많이
    particle.life = 1.5;
    particle.decay = 0.015;
    particle.size = 6 + Math.random() * 4;
    particles.push(particle);
  }
  
  // 별 모양 파티클 추가 (개수 제한)
  const starCount = Math.min(4, 8); // 파티클 개수 제한
  for (let i = 0; i < starCount; i++) {
    const angle = (i / starCount) * Math.PI * 2;
    const speed = 5;
    const particle = new BrickParticle(x, y, '#ffffff');
    particle.vx = Math.cos(angle) * speed;
    particle.vy = Math.sin(angle) * speed;
    particle.life = 1.0;
    particle.decay = 0.03;
    particle.size = 3;
    particles.push(particle);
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

// 💥 주변 벽돌 파괴 함수 (폭탄 공 효과)
function destroyNearbyBricks(centerRow, centerCol, radius) {
  for (let r = Math.max(0, centerRow - radius); r <= Math.min(brickRows - 1, centerRow + radius); r++) {
    for (let c = Math.max(0, centerCol - radius); c <= Math.min(brickCols - 1, centerCol + radius); c++) {
      if (r === centerRow && c === centerCol) continue; // 중심 벽돌은 이미 파괴됨
      
      const brick = bricks[r][c];
      if (brick && brick.alive) {
        // 폭발 파티클 생성
        createBrickParticles(brick.x, brick.y, brick.w, brick.h, brick.color);
        
        // 벽돌 사운드 재생
        playBrickSound();
        
        brick.alive = false;
        score += 5; // 폭탄으로 파괴된 벽돌은 절반 점수
      }
    }
  }
}

function initLevel() {
  // 모바일에서 오프셋/패딩/벽돌 높이 등을 화면에 맞게 조정
  updateBrickLayoutVars();
  // 화면 크기에 맞춰 벽돌 폭 계산
  brickWidth = Math.floor((canvas.width - brickOffsetLeft * 2 - (brickCols - 1) * brickPadding) / brickCols);

  bricks = [];
  for (let r = 0; r < brickRows; r++) {
    const row = [];
    for (let c = 0; c < brickCols; c++) {
      row.push({ x: 0, y: 0, w: brickWidth, h: brickHeight, alive: true, color: getBrickColor(r) });
    }
    bricks.push(row);
  }

  // 공 초기화
  ball = {
    x: canvas.width / 2,
    y: canvas.height - 150,
    r: 10,
    vx: 4 * (Math.random() > 0.5 ? 1 : -1),
    vy: -5
  };

  // 패들 초기화 (손으로 제어, 기본 위치 가운데)
  paddle = {
    x: canvas.width / 2,
    y: canvas.height - 60,
    w: Math.max(120, Math.floor(canvas.width * 0.18)),
    h: 16,
    minWidth: 80,  // 최소 크기
    maxWidth: Math.floor(canvas.width * 0.3), // 최대 크기
    defaultWidth: Math.max(120, Math.floor(canvas.width * 0.18)) // 기본 크기
  };
}

function getBrickColor(row) {
  const palette = ['#00d1ff', '#00ffd1', '#ffd400', '#ff8a00', '#ff4d4d'];
  return palette[row % palette.length];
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
      ctx.fillStyle = b.color;
      ctx.fillRect(bx, by, b.w, b.h);
      // 하이라이트 테두리
      ctx.strokeStyle = 'rgba(255,255,255,0.4)';
      ctx.lineWidth = 2;
      ctx.strokeRect(bx + 1, by + 1, b.w - 2, b.h - 2);
    }
  }
}

function drawPaddle() {
  // 확장 패들 파워업 적용
  let currentWidth = paddle.w;
  if (paddleExpanded) {
    currentWidth = paddle.w * 2; // 2배 확장
    
    // 파워업 시간 체크
    if (Date.now() - paddleExpandTimer > POWERUP_DURATION) {
      paddleExpanded = false;
    }
  }
  
  // 양손 상태에 따른 패들 색상 변경
  let paddleColor = '#00fff2'; // 기본 색상
  if (paddleExpanded) {
    paddleColor = '#44ff44'; // 확장 시 초록색
  } else if (bothHandsDetected) {
    paddleColor = '#FFD700'; // 양손 감지 시 금색
  }
  
  ctx.fillStyle = paddleColor;
  ctx.fillRect(paddle.x - currentWidth / 2, paddle.y - paddle.h / 2, currentWidth, paddle.h);
  
  // 양손 감지 시 추가 효과
  if (bothHandsDetected) {
    ctx.strokeStyle = 'rgba(255, 215, 0, 0.8)';
    ctx.lineWidth = 3;
    ctx.strokeRect(paddle.x - paddle.w / 2, paddle.y - paddle.h / 2, paddle.w, paddle.h);
  }
}

function drawBall(ballObj = ball) {
  if (!ballObj) return;
  
  ctx.beginPath();
  ctx.arc(ballObj.x, ballObj.y, ballObj.r || ballObj.size, 0, Math.PI * 2);
  
  // 폭탄 공 효과
  if (bombBallActive) {
    ctx.fillStyle = '#ffaa00'; // 주황색
    ctx.shadowColor = '#ff4400';
    ctx.shadowBlur = 10;
  } else {
    ctx.fillStyle = ballObj.color || '#ffffff';
    ctx.shadowBlur = 0;
  }
  
  ctx.fill();
  ctx.shadowBlur = 0; // 그림자 리셋
}

function updateBall() {
  // 멀티볼 모드
  if (balls.length > 0) {
    for (let i = balls.length - 1; i >= 0; i--) {
      const currentBall = balls[i];
      updateSingleBall(currentBall);
      
      // 공이 화면 아래로 떨어지면 제거
      if (currentBall.y > canvas.height + currentBall.size) {
        balls.splice(i, 1);
      }
    }
    
    // 모든 공이 사라지면 게임 오버
    if (balls.length === 0) {
      endGame();
    }
    return;
  }
  
  // 단일 공 모드
  if (!ball) return;
  updateSingleBall(ball);
}

function updateSingleBall(ball) {
  ball.x += ball.vx;
  ball.y += ball.vy;

  // 벽 충돌
  if (ball.x < ball.r) { ball.x = ball.r; ball.vx *= -1; }
  if (ball.x > canvas.width - ball.r) { ball.x = canvas.width - ball.r; ball.vx *= -1; }
  if (ball.y < ball.r) { ball.y = ball.r; ball.vy *= -1; }

  // 패들 충돌 (확장 파워업 고려)
  let currentPaddleWidth = paddleExpanded ? paddle.w * 2 : paddle.w;
  
  if (ball.y + ball.r >= paddle.y - paddle.h / 2 &&
      ball.y - ball.r <= paddle.y + paddle.h / 2) {
    if (ball.x >= paddle.x - currentPaddleWidth / 2 && ball.x <= paddle.x + currentPaddleWidth / 2) {
      // 반사 각도: 패들 중심으로부터의 비율에 따라 조정
      const hitPos = (ball.x - paddle.x) / (currentPaddleWidth / 2); // -1 ~ 1
      const speed = Math.sqrt(ball.vx * ball.vx + ball.vy * ball.vy);
      const maxAngle = Math.PI / 3; // 60도
      const angle = hitPos * maxAngle;
      ball.vx = speed * Math.sin(angle);
      ball.vy = -Math.abs(speed * Math.cos(angle));
      ball.y = paddle.y - paddle.h / 2 - ball.r - 1;
    }
  }

  // 바닥 떨어짐
  if (ball.y > canvas.height + ball.r) {
    // 라이프 개념 없이 즉시 리스폰
    ball.x = canvas.width / 2;
    ball.y = canvas.height - 150;
    ball.vx = 4 * (Math.random() > 0.5 ? 1 : -1);
    ball.vy = -5;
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
        
        // 벽돌 파괴 파티클 생성
        createBrickParticles(b.x, b.y, b.w, b.h, b.color);
        
        // 벽돌 사운드 재생
        playBrickSound();
        
        // 파워업 생성 (20% 확률)
        createPowerup(b.x + b.w/2, b.y + b.h/2);
        
        // 폭탄 공 효과 (주변 벽돌도 파괴)
        if (bombBallActive) {
          destroyNearbyBricks(r, c, 1); // 반경 1 범위의 벽돌 파괴
          
          // 폭탄 공 파워업 시간 체크
          if (Date.now() - bombBallTimer > POWERUP_DURATION) {
            bombBallActive = false;
          }
        }
        
        b.alive = false;
        score += 10;
        scoreText.textContent = `점수: ${score}점`;
        break outer;
      }
    }
  }

  // 클리어 시 다음 레벨(행 증가)
  if (aliveCount === 0) {
    brickRows = Math.min(8, brickRows + 1);
    initLevel();
  }
}

// 로컬 스토리지에서 점수 관리
function saveScore(name, score) {
  try {
    let scores = JSON.parse(localStorage.getItem('fruitGameScores')) || [];
    scores.push({
      name: name || "익명",
      score: score,
      timestamp: new Date().getTime()
    });
    
    // 점수 내림차순 정렬
    scores.sort((a, b) => b.score - a.score);
    
    // 상위 100개만 저장
    scores = scores.slice(0, 100);
    
    localStorage.setItem('fruitGameScores', JSON.stringify(scores));
    showRanking();
  } catch (error) {
    console.error("점수 저장 오류:", error);
  }
}

// 랭킹 표시
function showRanking() {
  try {
    let scores = JSON.parse(localStorage.getItem('fruitGameScores')) || [];
    let html = "";
    
    // 상위 5개만 표시
    scores.slice(0, 5).forEach((data, index) => {
      html += `
        <div class="ranking-item">
          <div>${data.name}</div>
          <div>${data.score}점</div>
        </div>
      `;
    });
    
    rankEl.innerHTML = `
      <div class="ranking-title">🏆 TOP 5</div>
      ${html}
    `;
  } catch (error) {
    console.error("랭킹 표시 오류:", error);
    rankEl.innerHTML = "<div class='ranking-title'>랭킹 로딩 실패</div>";
  }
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

// 원형 타겟 감지 관련 변수
let targetDetectionActive = false;
let targetDetectionStartTime = 0;
let targetDetectionDuration = 3000; // 3초
let handInTarget = false;
let targetDetectionInterval = null;

// 원형 타겟 설정 (캔버스 크기 기반 동적 계산)
// var 사용: 초기 setCanvasSize() 호출이 먼저 실행돼도 TDZ 오류 방지
var targetCircle = {
  radius: 80,
  leftX: 0,
  rightX: 0,
  y: 0,
};

function updateTargetCircleLayout() {
  const mobile = isMobileViewport();
  const minDim = Math.min(canvas.width || 1200, canvas.height || 800);
  const radius = mobile
    ? clamp(Math.floor(minDim * 0.12), 45, 70)
    : clamp(Math.floor(minDim * 0.10), 60, 90);

  const margin = radius + 12;
  // 화면 중앙부(상단 쪽)에 배치하되, 화면 밖으로 나가지 않게 클램프
  const y = clamp(Math.floor((canvas.height || 800) * 0.30), margin, (canvas.height || 800) - margin);
  const leftX = clamp(Math.floor((canvas.width || 1200) * 0.70), margin, (canvas.width || 1200) - margin);
  const rightX = clamp(Math.floor((canvas.width || 1200) * 0.30), margin, (canvas.width || 1200) - margin);

  targetCircle = { radius, leftX, rightX, y };
}

// 원형 타겟 그리기 함수
function drawTargetCircles() {
  // 캔버스 크기/회전에 따라 타겟 위치 갱신
  updateTargetCircleLayout();

  // 왼쪽 원 그리기
  ctx.beginPath();
  ctx.arc(targetCircle.leftX, targetCircle.y, targetCircle.radius, 0, Math.PI * 2);
  ctx.strokeStyle = '#00fff2';
  ctx.lineWidth = 4;
  ctx.stroke();
  
  // 왼쪽 원 내부 (반투명)
  ctx.beginPath();
  ctx.arc(targetCircle.leftX, targetCircle.y, targetCircle.radius, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(0, 255, 242, 0.1)';
  ctx.fill();
  
  // 오른쪽 원 그리기
  ctx.beginPath();
  ctx.arc(targetCircle.rightX, targetCircle.y, targetCircle.radius, 0, Math.PI * 2);
  ctx.strokeStyle = '#00fff2';
  ctx.lineWidth = 4;
  ctx.stroke();
  
  // 오른쪽 원 내부 (반투명)
  ctx.beginPath();
  ctx.arc(targetCircle.rightX, targetCircle.y, targetCircle.radius, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(0, 255, 242, 0.1)';
  ctx.fill();
  
  // 원 안에 "L", "R" 텍스트 표시 (좌우 반전)
  ctx.fillStyle = '#00fff2';
  ctx.font = `bold ${Math.max(18, Math.floor(targetCircle.radius * 0.35))}px Arial`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.scale(-1, 1); // 좌우 반전
  ctx.fillText('L', -targetCircle.leftX, targetCircle.y);
  ctx.fillText('R', -targetCircle.rightX, targetCircle.y);
  ctx.scale(-1, 1); // 원래대로 복원
}

// 원형 타겟 감지 함수들
function startTargetDetection() {
  console.log('🎯 원형 타겟 감지 시작 - 함수 진입');
  
  try {
    targetDetectionActive = true;
    targetDetectionStartTime = Date.now();
    handInTarget = false;
    console.log('✅ 변수 초기화 완료');
    
    // 다른 UI 요소들 숨기기
    const startScreen = document.getElementById('startScreen');
    const statusPanel = document.querySelector('.status-panel');
    
    if (startScreen) startScreen.style.display = 'none';
    if (statusPanel) statusPanel.style.display = 'none';
    
    // 오버레이 표시
    const overlay = document.getElementById('targetDetectionOverlay');
    console.log('오버레이 요소:', overlay);
    
    if (overlay) {
      overlay.style.display = 'flex';
      console.log('✅ 원형 타겟 감지 오버레이 표시됨');
    } else {
      console.error('❌ 원형 타겟 감지 오버레이를 찾을 수 없습니다');
      // 오버레이가 없어도 계속 진행
    }
    
    // 감지 시작
    targetDetectionInterval = setInterval(updateTargetDetection, 50);
    console.log('✅ 원형 타겟 감지 인터벌 시작됨');
    
  } catch (error) {
    console.error('❌ startTargetDetection 오류:', error);
  }
}

function updateTargetDetection() {
  if (!targetDetectionActive) return;
  
  const currentTime = Date.now();
  const elapsed = currentTime - targetDetectionStartTime;
  
  // 손이 원 안에 있는지 확인
  checkHandInTarget();
  
  if (handInTarget) {
    // 손이 원 안에 있는 상태에서 진행률 업데이트
    const progress = Math.min(elapsed / targetDetectionDuration, 1);
    const progressBar = document.getElementById('progressBar');
    const countdownDisplay = document.getElementById('countdownDisplay');
    
    if (progressBar) {
      progressBar.style.width = (progress * 100) + '%';
    }
    
    // 카운트다운 업데이트 (1초마다)
    const remainingTime = targetDetectionDuration - elapsed;
    if (countdownDisplay) {
      if (remainingTime > 2000) {
        countdownDisplay.textContent = '3';
      } else if (remainingTime > 1000) {
        countdownDisplay.textContent = '2';
      } else if (remainingTime > 0) {
        countdownDisplay.textContent = '1';
      }
    }
    
    // 3초 완료 시 게임 시작
    if (elapsed >= targetDetectionDuration) {
      console.log('🎉 3초 완료! 게임 시작');
      completeTargetDetection();
    }
  } else {
    // 손이 원 밖으로 나간 경우 타이머 리셋
    targetDetectionStartTime = Date.now();
    console.log('⏰ 손이 원 밖으로 나감 - 타이머 리셋');
    
    // 게이지 바와 카운트다운 리셋
    const progressBar = document.getElementById('progressBar');
    const countdownDisplay = document.getElementById('countdownDisplay');
    
    if (progressBar) {
      progressBar.style.width = '0%';
    }
    if (countdownDisplay) {
      countdownDisplay.textContent = '3';
    }
  }
}

function checkHandInTarget() {
  updateTargetCircleLayout();
  // 실좌표 DOM 방식으로 양손이 모두 원 안에 있는지 확인
  if (window.handsResults && window.handsResults.multiHandLandmarks) {
    const landmarks = window.handsResults.multiHandLandmarks;
    
    console.log(`🎯 캘리브레이션 디버깅: 감지된 손 개수 = ${landmarks.length}`);
    
    if (landmarks.length >= 2) {
      // 양손이 모두 감지된 경우
      let leftHandInTarget = false;
      let rightHandInTarget = false;
      
      for (let i = 0; i < landmarks.length; i++) {
        const hand = landmarks[i];
        const centerX = hand.reduce((sum, p) => sum + p.x, 0) / hand.length;
        const centerY = hand.reduce((sum, p) => sum + p.y, 0) / hand.length;
        
        // MediaPipe 방식: 타겟터치와 동일한 좌표 변환
        const handX = centerX * canvas.width;
        const handY = centerY * canvas.height;
        
        console.log(`🎯 손 ${i+1} 위치: (${handX.toFixed(1)}, ${handY.toFixed(1)})`);
        
        // 왼쪽 원과 오른쪽 원 거리 계산
        const leftDistance = Math.sqrt(
          Math.pow(handX - targetCircle.leftX, 2) + Math.pow(handY - targetCircle.y, 2)
        );
        const rightDistance = Math.sqrt(
          Math.pow(handX - targetCircle.rightX, 2) + Math.pow(handY - targetCircle.y, 2)
        );
        
        console.log(`🎯 손 ${i+1} 거리: 왼쪽원=${leftDistance.toFixed(1)}, 오른쪽원=${rightDistance.toFixed(1)} (반지름=${targetCircle.radius})`);
        console.log(`🎯 타겟 위치: 왼쪽(${targetCircle.leftX}, ${targetCircle.y}), 오른쪽(${targetCircle.rightX}, ${targetCircle.y})`);
        
        // 각 손이 해당하는 원 안에 있는지 확인
        if (i === 0) { // 첫 번째 손 (왼손으로 가정) - R 원
          leftHandInTarget = leftDistance <= targetCircle.radius;
          console.log(`🎯 첫 번째 손 (왼손) - R 원 안에 있음: ${leftHandInTarget}`);
        } else { // 두 번째 손 (오른손으로 가정) - L 원
          rightHandInTarget = rightDistance <= targetCircle.radius;
          console.log(`🎯 두 번째 손 (오른손) - L 원 안에 있음: ${rightHandInTarget}`);
        }
      }
      
      // 양손이 모두 각각의 원 안에 있어야 함
      handInTarget = leftHandInTarget && rightHandInTarget;
      
      console.log(`🎯 최종 결과: 왼손=${leftHandInTarget}, 오른손=${rightHandInTarget}, 양손모두=${handInTarget}`);
      
      // 디버깅: 1초마다 상태 출력
      if (Math.floor(Date.now() / 1000) !== Math.floor((Date.now() - 50) / 1000)) {
        console.log(`🎯 원형 타겟 감지: 왼손=${leftHandInTarget}, 오른손=${rightHandInTarget}, 양손모두=${handInTarget}`);
      }
    } else {
      handInTarget = false;
      if (Math.floor(Date.now() / 1000) !== Math.floor((Date.now() - 50) / 1000)) {
        console.log(`❌ 양손이 감지되지 않음 (현재: ${landmarks.length}개)`);
      }
    }
  } else {
    handInTarget = false;
    if (Math.floor(Date.now() / 1000) !== Math.floor((Date.now() - 50) / 1000)) {
      console.log('❌ MediaPipe Hands 결과 없음');
    }
  }
}

function completeTargetDetection() {
  console.log('✅ 원형 타겟 감지 완료 - 게임 시작');
  targetDetectionActive = false;
  
  if (targetDetectionInterval) {
    clearInterval(targetDetectionInterval);
    targetDetectionInterval = null;
  }
  
  // 오버레이 숨기기
  const overlay = document.getElementById('targetDetectionOverlay');
  if (overlay) {
    overlay.style.display = 'none';
  }
  
  // 숨겨진 UI 요소들 다시 표시
  const statusPanel = document.querySelector('.status-panel');
  if (statusPanel) statusPanel.style.display = 'flex';
  
  // 실제 게임 시작
  startGame();
}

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
  particles = []; // 파티클 초기화
  powerups = []; // 파워업 초기화
  balls = []; // 멀티볼 초기화
  
  // 파워업 상태 리셋
  paddleExpanded = false;
  paddleExpandTimer = 0;
  bombBallActive = false;
  bombBallTimer = 0;
  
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
  
  scoreText.textContent = "점수: 0점";
  startScreen.style.display = "none";
  retryBtn.style.display = "none";
  rankEl.classList.remove('show');  // 랭킹 숨기기
  
  // 게임 타이머 (안전한 방식으로)
  gameTimer = setInterval(() => {
    if (!isPlaying) {
      clearInterval(gameTimer);
      return;
    }
    
    timeLeft--;
    timerText.textContent = "남은 시간: " + timeLeft + "초";
    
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
  
  // 타이머 정리
  if (gameTimer) {
    clearInterval(gameTimer);
    gameTimer = null;
  }
  
  // 메모리 정리
  particles = [];
  powerups = [];
  balls = [];
  
  // 파워업 상태 리셋
  paddleExpanded = false;
  bombBallActive = false;
  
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

  // 점수 저장 처리
  if (userName) {
    console.log('💾 로그인된 사용자 점수 저장:', userName, score);
    saveScore(userName, score);
    rankEl.classList.add('show');  // 랭킹 표시
  } else {
    // 로그인되지 않은 사용자인 경우 이름 입력 요청
    const name = prompt("이름을 입력하세요:");
    if (name && name.trim()) {
      saveScore(name.trim(), score);
      rankEl.classList.add('show');  // 랭킹 표시
    }
  }
  
  // 게임 종료 버튼 표시
  setTimeout(() => {
    showGameEndButtons();
  }, 500); // 약간의 지연을 두어 안정성 확보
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

// ✅ 게임 종료 후 버튼들 표시
function showGameEndButtons() {
  console.log('showGameEndButtons 함수 호출됨'); // 디버깅용
  
  // 기존 다시하기 버튼 숨기기
  retryBtn.style.display = "none";
  
  // 버튼 컨테이너 생성
  const buttonContainer = document.createElement('div');
  buttonContainer.className = 'game-end-buttons';
  buttonContainer.style.cssText = `
    position: fixed;
    top: 50%;
    left: 50%;
    transform: translate(-50%, -50%);
    display: flex;
    flex-direction: row;
    gap: 30px;
    align-items: center;
    z-index: 9999;
    background: rgba(0, 0, 0, 0.8);
    padding: 30px 40px;
    border-radius: 20px;
    border: 2px solid rgba(0, 255, 242, 0.3);
    backdrop-filter: blur(10px);
  `;
  
  // 다시하기 버튼
  const retryBtnNew = document.createElement('button');
  retryBtnNew.textContent = '다시하기';
  retryBtnNew.className = 'retry-btn-new';
  retryBtnNew.style.cssText = `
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
    min-width: 200px;
  `;
  retryBtnNew.onmouseover = () => {
    retryBtnNew.style.transform = 'scale(1.05)';
    retryBtnNew.style.boxShadow = '0 6px 20px rgba(240,147,251,0.4)';
  };
  retryBtnNew.onmouseout = () => {
    retryBtnNew.style.transform = 'scale(1)';
    retryBtnNew.style.boxShadow = '0 4px 15px rgba(0,0,0,0.2)';
  };
  retryBtnNew.onclick = () => {
    // 가이드 표시 여부 체크
    const shouldShowGuide = checkShouldShowGuide();
    if (shouldShowGuide) {
      showGuide();
    } else {
      // 가이드 없이 바로 원형 타겟 감지 시작
      startTargetDetection();
    }
    
    // 버튼 컨테이너 제거
    buttonContainer.remove();
  };
  
  // 게임선택 버튼
  const gameSelectBtn = document.createElement('button');
  gameSelectBtn.textContent = '게임선택';
  gameSelectBtn.className = 'game-select-btn';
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
    min-width: 200px;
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
  
  // 버튼들을 컨테이너에 추가
  buttonContainer.appendChild(retryBtnNew);
  buttonContainer.appendChild(gameSelectBtn);
  
  // 컨테이너를 화면에 추가 (확실하게 body에 직접 추가)
  document.body.appendChild(buttonContainer);
  console.log('게임 종료 버튼들이 화면에 추가됨');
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

      // 원형 타겟 그리기 (타겟 감지 중일 때만)
      if (targetDetectionActive) {
        drawTargetCircles();
      }

      // 손 위치 초기화
      leftHandX = null;
      rightHandX = null;
      bothHandsDetected = false;

      // 손 기능 분석 통계 추적 (게임 중일 때만)
      if (isPlaying && results.multiHandLandmarks) {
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
        
      } else if (leftHandX !== null || rightHandX !== null) {
        // 한 손만 감지된 경우
        bothHandsDetected = false;
        const singleHandX = leftHandX !== null ? leftHandX : rightHandX;
        paddle.x = Math.max(paddle.w / 2, Math.min(canvas.width - paddle.w / 2, singleHandX));
        
        // 기본 크기로 복원
        paddle.w = paddle.defaultWidth;
      }
    }
  } else {
    // 손이 감지되지 않은 경우
    bothHandsDetected = false;
    if (paddle) {
      paddle.w = paddle.defaultWidth;
    }
  }

  // 게임 오브젝트 그리기/업데이트
  if (isPlaying) {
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
    
    // 파워업 아이템 업데이트 및 그리기 (성능 최적화)
    // 파워업 개수 제한 (최대 3개)
    if (powerups.length > 3) {
      powerups = powerups.slice(-3); // 최신 3개만 유지
    }
    
    // 수집된 파워업 제거 및 업데이트
    powerups = powerups.filter(powerup => {
      if (powerup.collected) return false;
      try {
        powerup.update();
        powerup.draw();
        return true;
      } catch (error) {
        console.warn('⚠️ 파워업 업데이트 오류:', error);
        return false;
      }
    });
      
    // 파워업 충돌 감지 (성능 최적화)
    powerups.forEach(powerup => {
      try {
        // 패들과 파워업 충돌 감지
        if (paddle && powerup.checkPaddleCollision(paddle)) {
          // 파워업 획득 시 화려한 효과
          createPowerupCollectEffect(powerup.x, powerup.y, powerup.type);
          activatePowerup(powerup.type);
          powerup.collected = true;
          console.log(`🎉 패들로 파워업 획득: ${powerup.type}!`);
        }
        
        // 손과 파워업 충돌 감지 (보조적)
        if (results.multiHandLandmarks) {
          for (let i = 0; i < results.multiHandLandmarks.length; i++) {
            const landmarks = results.multiHandLandmarks[i];
            const centerX = landmarks.reduce((sum, p) => sum + p.x, 0) / landmarks.length;
            const centerY = landmarks.reduce((sum, p) => sum + p.y, 0) / landmarks.length;
            const handX = centerX * canvas.width;
            const handY = centerY * canvas.height;
            
            if (powerup.checkCollision(handX, handY)) {
              // 파워업 획득 시 화려한 효과
              createPowerupCollectEffect(powerup.x, powerup.y, powerup.type);
              activatePowerup(powerup.type);
              powerup.collected = true;
              console.log(`🎉 손으로 파워업 획득: ${powerup.type}!`);
            }
          }
        }
      } catch (error) {
        console.warn('⚠️ 파워업 충돌 감지 오류:', error);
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

// ✅ 이벤트 리스너
startBtn.onclick = () => {
  console.log('🎮 게임 시작 버튼 클릭됨');
  try {
    // 가이드 표시 여부 체크
    const shouldShowGuide = checkShouldShowGuide();
    console.log('가이드 표시 여부:', shouldShowGuide);
    
    if (shouldShowGuide) {
      // 가이드 화면 표시
      console.log('가이드 화면 표시');
      showGuide();
    } else {
      // 가이드 없이 원형 타겟 감지 시작
      console.log('가이드 없이 원형 타겟 감지 시작');
      showDifficultyDescription();
      console.log('startTargetDetection 함수 호출 전');
      startTargetDetection();
      console.log('startTargetDetection 함수 호출 후');
    }
  } catch (error) {
    console.error("게임 시작 오류:", error);
    // 오류 시 원형 타겟 감지 시작
    console.log('오류 발생, 원형 타겟 감지 시작');
    showDifficultyDescription();
    startTargetDetection();
  }
};

// 가이드 닫기 버튼 이벤트 리스너
closeGuideBtn.onclick = () => {
  console.log('가이드 닫기 버튼 클릭됨');
  hideGuide();
  // 가이드에서 게임 시작 버튼을 눌렀을 때 원형 타겟 감지 시작
  console.log('가이드에서 원형 타겟 감지 시작');
  showDifficultyDescription();
  
  // 원형 타겟 감지 오버레이 직접 표시
  const overlay = document.getElementById('targetDetectionOverlay');
  if (overlay) {
    overlay.style.display = 'flex';
    console.log('✅ 원형 타겟 감지 오버레이 직접 표시됨');
  } else {
    console.error('❌ 원형 타겟 감지 오버레이를 찾을 수 없습니다');
  }
  
  startTargetDetection();
};

retryBtn.addEventListener('click', () => {
  startScreen.style.display = "flex";
  retryBtn.style.display = "none";
});

// 랭킹 토글 버튼
rankingBtn.addEventListener('click', () => {
  rankEl.classList.toggle('show');
});

// 초기 랭킹 표시 (숨김 상태로)
showRanking();

// 가이드 표시 여부 확인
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

// 가이드 화면 보여주기
function showGuide() {
    guideScreen.style.display = "flex";
    setTimeout(() => {
        guideScreen.style.opacity = "1";
    }, 10);
    
    // 가이드에 "오늘 하루 보지 않기" 체크박스 추가
    addDontShowTodayOption();
}

// 가이드 화면 숨기기
function hideGuide() {
    guideScreen.style.opacity = "0";
    setTimeout(() => {
        guideScreen.style.display = "none";
    }, 500);
}

// "오늘 하루 보지 않기" 옵션 추가
function addDontShowTodayOption() {
    // 이미 추가되어 있으면 중복 방지
    if (document.getElementById('dontShowTodayContainer')) {
        return;
    }
    
    const dontShowContainer = document.createElement('div');
    dontShowContainer.id = 'dontShowTodayContainer';
    dontShowContainer.style.cssText = `
        margin-top: 20px;
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 10px;
        color: #00fff2;
        font-size: 16px;
    `;
    
    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.id = 'dontShowTodayCheckbox';
    checkbox.style.cssText = `
        width: 18px;
        height: 18px;
        cursor: pointer;
        accent-color: #00fff2;
    `;
    
    const label = document.createElement('label');
    label.htmlFor = 'dontShowTodayCheckbox';
    label.textContent = '오늘 하루 가이드 보지 않기';
    label.style.cssText = `
        cursor: pointer;
        user-select: none;
    `;
    
    // 체크박스 이벤트
    checkbox.addEventListener('change', function() {
        const today = new Date().toDateString();
        if (this.checked) {
            localStorage.setItem('dontShowGuideToday', 'true');
            localStorage.setItem('lastDontShowDate', today);
        } else {
            localStorage.removeItem('dontShowGuideToday');
            localStorage.removeItem('lastDontShowDate');
        }
    });
    
    dontShowContainer.appendChild(checkbox);
    dontShowContainer.appendChild(label);
    
    // 시작 버튼 앞에 추가
    const startButton = document.getElementById('closeGuideBtn');
    if (startButton && startButton.parentNode) {
        startButton.parentNode.insertBefore(dontShowContainer, startButton);
    }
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


