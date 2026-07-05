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

let score = 0;
let timeLeft = 90;
let isPlaying = false;
let gameTimer;

// 게임 상태 변수 추가
let gameStartTime;
let totalCuts = 0;
let successfulCuts = 0;
let missedCuts = 0;
let gameDifficulty = 'normal';

// 입력 판정 관련 변수 (타겟 제거로 미사용, 향후 재사용 가능)
let showClapFeedback = false;
let clapFeedbackTime = 0;

// DOM 실좌표 방식 (뷰포트 기준 1:1 매칭)
// 오프셋 제거하여 화면에 보이는 위치와 히트박스가 정확히 일치하도록 함

function isMobileViewport() {
  return window.innerWidth <= 768;
}

function getStageSize() {
  const wrapper = document.querySelector('.game-wrapper');
  const viewport = window.visualViewport;

  let width = wrapper ? wrapper.clientWidth : (window.innerWidth || 1200);
  let height = wrapper ? wrapper.clientHeight : (window.innerHeight || 800);

  if (viewport && isMobileViewport()) {
    if (!wrapper) {
      width = viewport.width;
      height = viewport.height;
    } else {
      width = Math.min(width, viewport.width);
      height = Math.min(height, viewport.height);
    }
  }

  return {
    width: Math.max(1, Math.round(width || 1200)),
    height: Math.max(1, Math.round(height || 800)),
  };
}

function setCanvasSize() {
  const { width, height } = getStageSize();
  canvas.width = width;
  canvas.height = height;
}

function updateHudText() {
  if (isMobileViewport()) {
    scoreText.textContent = `${score}점`;
    timerText.textContent = `${timeLeft}초`;
  } else {
    scoreText.textContent = `점수: ${score}`;
    timerText.textContent = `남은 시간: ${timeLeft}초`;
  }
}



// 캔버스 크기 설정
setCanvasSize();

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

// 파워업 상태 변수들
let paddleExpanded = false;
let paddleExpandTimer = 0;
let bombBallActive = false;
let bombBallTimer = 0;
const POWERUP_DURATION = 10000; // 10초

function updateBrickMetrics() {
  const stageW = canvas.width;
  const stageH = canvas.height;

  brickPadding = Math.max(4, Math.round(stageW * 0.008));
  brickHeight = Math.max(14, Math.round(stageH * 0.03));
  brickOffsetTop = Math.max(60, Math.round(stageH * 0.1));

  const sideMargin = Math.max(8, Math.round(stageW * 0.03));
  brickWidth = Math.max(
    16,
    Math.floor((stageW - sideMargin * 2 - (brickCols - 1) * brickPadding) / brickCols)
  );

  const totalBrickWidth = brickCols * brickWidth + (brickCols - 1) * brickPadding;
  brickOffsetLeft = Math.max(4, Math.floor((stageW - totalBrickWidth) / 2));
}

function clampObjectsIntoView() {
  if (paddle) {
    const currentPaddleWidth = paddleExpanded ? paddle.w * 2 : paddle.w;
    paddle.x = Math.max(currentPaddleWidth / 2, Math.min(canvas.width - currentPaddleWidth / 2, paddle.x));
    paddle.y = Math.max(paddle.h / 2 + 10, Math.min(canvas.height - 20, paddle.y));
  }

  if (ball) {
    ball.x = Math.max(ball.r, Math.min(canvas.width - ball.r, ball.x));
    ball.y = Math.max(ball.r, Math.min(canvas.height - ball.r, ball.y));
  }

  balls.forEach((b) => {
    if (!b) return;
    b.x = Math.max(b.r, Math.min(canvas.width - b.r, b.x));
    b.y = Math.max(b.r, Math.min(canvas.height - b.r, b.y));
  });

  powerups.forEach((powerup) => {
    if (!powerup) return;
    powerup.x = Math.max(powerup.size, Math.min(canvas.width - powerup.size, powerup.x));
    powerup.y = Math.max(powerup.size, Math.min(canvas.height - powerup.size, powerup.y));
  });
}

function getBallRespawnY() {
  return Math.min(canvas.height - 110, Math.max(140, canvas.height * 0.78));
}

function handleViewportResize() {
  setCanvasSize();
  updateBrickMetrics();
  clampObjectsIntoView();
  updateHudText();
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
        speed: 0.02 + Math.random() * 0.02
      });
    }
  }
  
  update() {
    this.y += this.vy;
    this.x += this.vx;
    
    // 화면 경계 체크
    if (this.y > canvas.height - this.size) {
      this.y = canvas.height - this.size;
    }
    
    // 좌우 경계 체크
    if (this.x < this.size || this.x > canvas.width - this.size) {
      this.vx *= -1;
      this.x = Math.max(this.size, Math.min(canvas.width - this.size, this.x));
    }
    
    // 애니메이션 타이머 업데이트
    this.pulseTimer += 0.1;
    this.sparkleTimer += 0.05;
    this.rotation += this.rotationSpeed;
    this.bounceHeight = Math.sin(this.pulseTimer * 2) * 3;
    this.glowIntensity = Math.sin(this.pulseTimer * 3) * 0.5 + 0.5;
    
    // 반짝이 업데이트
    this.sparkles.forEach(sparkle => {
      sparkle.life -= sparkle.speed;
      if (sparkle.life <= 0) {
        sparkle.life = 1;
        sparkle.x = (Math.random() - 0.5) * this.size;
        sparkle.y = (Math.random() - 0.5) * this.size;
      }
    });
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
    ctx.font = `${size * 0.4}px Arial`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    
    const icons = {
      multiball: '⚡',
      expand: '⬆️',
      bomb: '💣'
    };
    
    ctx.fillText(icons[this.type] || '?', 0, 0);
    
    ctx.restore();
  }
  
  checkCollision(handX, handY) {
    const dx = this.x - handX;
    const dy = this.y - handY;
    const distance = Math.sqrt(dx * dx + dy * dy);
    return distance < this.size;
  }
  
  checkPaddleCollision(paddle) {
    // 패들 영역
    const paddleLeft = paddle.x - paddle.w / 2;
    const paddleRight = paddle.x + paddle.w / 2;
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

// 🎁 파워업 활성화 함수들
function activatePowerup(type) {
  switch(type) {
    case 'multiball':
      // 멀티볼 생성
      if (balls.length < 5) { // 최대 5개 공
        const newBall = {
          x: ball.x,
          y: ball.y,
          vx: (Math.random() - 0.5) * 8,
          vy: -Math.abs(ball.vy),
          r: ball.r
        };
        balls.push(newBall);
      }
      break;
      
    case 'expand':
      // 패들 확장
      paddleExpanded = true;
      paddleExpandTimer = Date.now() + POWERUP_DURATION;
      break;
      
    case 'bomb':
      // 폭탄 공 활성화
      bombBallActive = true;
      bombBallTimer = Date.now() + POWERUP_DURATION;
      break;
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
    bomb: '#ffaa44'
  };
  
  const color = colors[type] || '#ffffff';
  
  // 파티클 개수 제한 (성능 최적화)
  for (let i = 0; i < 8; i++) {
    particles.push({
      x: x,
      y: y,
      vx: (Math.random() - 0.5) * 8,
      vy: (Math.random() - 0.5) * 8,
      life: 30,
      maxLife: 30,
      color: color,
      size: 3 + Math.random() * 3
    });
  }
}

// 파워업 획득 시 수집 효과 (성능 최적화)
function createPowerupCollectEffect(x, y, type) {
  const colors = {
    multiball: '#ff4444',
    expand: '#44ff44',
    bomb: '#ffaa44'
  };
  
  const color = colors[type] || '#ffffff';
  
  // 파티클 개수 제한 (성능 최적화)
  for (let i = 0; i < 12; i++) {
    particles.push({
      x: x,
      y: y,
      vx: (Math.random() - 0.5) * 12,
      vy: (Math.random() - 0.5) * 12,
      life: 20,
      maxLife: 20,
      color: color,
      size: 2 + Math.random() * 4
    });
  }
}

function initLevel() {
  updateBrickMetrics();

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
    y: getBallRespawnY(),
    r: 10,
    vx: 4 * (Math.random() > 0.5 ? 1 : -1),
    vy: -5
  };

  // 패들 초기화 (손으로 제어, 기본 위치 가운데)
  paddle = {
    x: canvas.width / 2,
    y: Math.max(canvas.height - 60, canvas.height * 0.72),
    w: Math.max(120, Math.floor(canvas.width * 0.18)),
    h: 16
  };
}

function getBrickColor(row) {
  const palette = ['#00d1ff', '#00ffd1', '#ffd400', '#ff8a00', '#ff4d4d'];
  return palette[row % palette.length];
}

function drawBricks() {
  for (let r = 0; r < brickRows; r++) {
    for (let c = 0; c < brickCols; c++) {
      const b = bricks[r][c];
      if (!b.alive) continue;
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
    if (Date.now() > paddleExpandTimer) {
      paddleExpanded = false;
    }
  }
  
  // 기본 패들 그리기
  ctx.fillStyle = '#00fff2';
  ctx.fillRect(paddle.x - currentWidth / 2, paddle.y - paddle.h / 2, currentWidth, paddle.h);
  
  // 빠르게 움직일 때 확장된 히트박스 표시
  const paddleSpeedFactor = Math.abs(paddleVelocityY);
  if (paddleSpeedFactor > 1) { // 빠르게 움직일 때만
    const hitboxExpansion = Math.min(20, paddleSpeedFactor * 3);
    const expandedHeight = paddle.h + hitboxExpansion;
    const expandedWidth = paddle.w + hitboxExpansion;
    
    // 반투명한 확장 영역 표시
    ctx.fillStyle = 'rgba(0, 255, 242, 0.3)';
    ctx.fillRect(
      paddle.x - expandedWidth / 2, 
      paddle.y - expandedHeight / 2, 
      expandedWidth, 
      expandedHeight
    );
    
    // 테두리 효과
    ctx.strokeStyle = 'rgba(0, 255, 242, 0.6)';
    ctx.lineWidth = 2;
    ctx.strokeRect(
      paddle.x - expandedWidth / 2, 
      paddle.y - expandedHeight / 2, 
      expandedWidth, 
      expandedHeight
    );
  }
}

function drawBall() {
  ctx.beginPath();
  ctx.arc(ball.x, ball.y, ball.r, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
}

function updateBall() {
  if (!ball) return;
  ball.x += ball.vx;
  ball.y += ball.vy;
  
  // 멀티볼 업데이트
  balls.forEach(ball => {
    if (ball) {
      ball.x += ball.vx;
      ball.y += ball.vy;
      
      // 벽 충돌
      if (ball.x < ball.r) { ball.x = ball.r; ball.vx *= -1; }
      if (ball.x > canvas.width - ball.r) { ball.x = canvas.width - ball.r; ball.vx *= -1; }
      if (ball.y < ball.r) { ball.y = ball.r; ball.vy *= -1; }
      
      // 바닥 떨어짐
      if (ball.y > canvas.height + ball.r) {
        // 멀티볼 제거
        const index = balls.indexOf(ball);
        if (index > -1) {
          balls.splice(index, 1);
        }
      }
    }
  });

  // 벽 충돌
  if (ball.x < ball.r) { ball.x = ball.r; ball.vx *= -1; }
  if (ball.x > canvas.width - ball.r) { ball.x = canvas.width - ball.r; ball.vx *= -1; }
  if (ball.y < ball.r) { ball.y = ball.r; ball.vy *= -1; }

  // 패들 충돌 (움직임에 따른 히트박스 확장)
  // 패들이 빠르게 움직일 때 히트박스 확장
  const paddleSpeedFactor = Math.abs(paddleVelocityY);
  const hitboxExpansion = Math.min(20, paddleSpeedFactor * 3); // 최대 20픽셀까지 확장
  
  // 확장 패들 파워업 적용
  let currentPaddleWidth = paddle.w;
  if (paddleExpanded) {
    currentPaddleWidth = paddle.w * 2; // 2배 확장
  }
  
  const expandedHeight = paddle.h + hitboxExpansion;
  const expandedWidth = currentPaddleWidth + hitboxExpansion;
  
  if (ball.y + ball.r >= paddle.y - expandedHeight / 2 &&
      ball.y - ball.r <= paddle.y + expandedHeight / 2) {
    if (ball.x >= paddle.x - expandedWidth / 2 && ball.x <= paddle.x + expandedWidth / 2) {
      // 반사 각도: 패들 중심으로부터의 비율에 따라 조정
      const hitPos = (ball.x - paddle.x) / (currentPaddleWidth / 2); // -1 ~ 1
      let speed = Math.sqrt(ball.vx * ball.vx + ball.vy * ball.vy);
      
      // 패들의 Y축 속도에 따른 공 속도 증가/감소
      const velocityBonus = paddleVelocityY * -0.3; // 위로 올릴 때 음수이므로 -를 곱해서 양수로
      speed = Math.max(3, Math.min(15, speed + velocityBonus)); // 최소 3, 최대 15로 제한
      
      const maxAngle = Math.PI / 3; // 60도
      const angle = hitPos * maxAngle;
      ball.vx = speed * Math.sin(angle);
      ball.vy = -Math.abs(speed * Math.cos(angle)); // 항상 위쪽으로 (음수)
      
      // 패들이 위로 움직이고 있으면 추가 상승력 (더 강하게 위로)
      if (paddleVelocityY < -1) { // 위로 움직일 때
        ball.vy += paddleVelocityY * 0.3; // 패들 속도의 30%를 공에 전달 (음수 + 음수 = 더 큰 음수)
      }
      
      // 공이 확실히 위로 가도록 최소 상승 속도 보장
      ball.vy = Math.min(ball.vy, -3); // 최소 -3 이상의 상승 속도 보장
      
      ball.y = paddle.y - paddle.h / 2 - ball.r - 1;
    }
  }

  // 바닥 떨어짐
  if (ball.y > canvas.height + ball.r) {
    // 라이프 개념 없이 즉시 리스폰
    ball.x = canvas.width / 2;
    ball.y = getBallRespawnY();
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
        b.alive = false;
        score += 10;
        updateHudText();
        
        // 파워업 생성 (벽돌이 깨질 때 30% 확률)
        const bx = brickOffsetLeft + c * (brickWidth + brickPadding);
        const by = brickOffsetTop + r * (brickHeight + brickPadding);
        createPowerup(bx, by);
        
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
          <div>점수: ${data.score}</div>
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
    normal: "적당한 속도와 크기로 균형잡힌 게임플레이를 제공합니다.",
    hard: "모기가 빠르게 날아다니고 크기가 작습니다. 20초 안에 높은 점수에 도전하세요!"
};

// URL에서 난이도 가져오기
const urlParams = new URLSearchParams(window.location.search);
const currentDifficulty = urlParams.get('difficulty') || 'normal';
const settings = difficultySettings[currentDifficulty];

// gameDifficulty 변수 업데이트
gameDifficulty = currentDifficulty;

// 손 위치로 패들 제어를 위한 최신 손 중심 X, Y
let lastHandCenterX = canvas.width / 2;
let lastHandCenterY = Math.max(canvas.height - 60, canvas.height * 0.72);
let previousPaddleY = lastHandCenterY; // 이전 프레임의 패들 Y 위치
let paddleVelocityY = 0; // 패들의 Y축 속도

// 타겟(모기) 관련 코드 제거됨

// 파티클 관련 코드 제거됨

// 타겟 스폰 제거됨

// 입력 판정 제거됨

// 판정/충돌 로직 제거됨

// ✅ 게임 시작
function startGame() {
  isPlaying = true;
  score = 0;
  timeLeft = settings.timeLimit;
  initLevel();
  
  // 파워업 및 파티클 초기화
  powerups = [];
  particles = [];
  balls = []; // 멀티볼 초기화
  paddleExpanded = false;
  paddleExpandTimer = 0;
  bombBallActive = false;
  bombBallTimer = 0;
  
  // 패들 속도 변수 초기화
  previousPaddleY = Math.max(canvas.height - 60, canvas.height * 0.72);
  paddleVelocityY = 0;
  
  // 게임 통계 초기화
  gameStartTime = Date.now();
  totalCuts = 0;
  successfulCuts = 0;
  missedCuts = 0;
  
  updateHudText();
  startScreen.style.display = "none";
  retryBtn.style.display = "none";
  rankEl.classList.remove('show');  // 랭킹 숨기기
  
  // 이전 타이머 제거
  // 타겟 스폰 타이머 제거됨
  if (gameTimer) clearInterval(gameTimer);
  
  // 타겟 생성 제거됨
  
  // 타겟 생성 타이머 제거됨
  
  // 게임 타이머
  gameTimer = setInterval(() => {
    timeLeft--;
    updateHudText();
    
    if (timeLeft <= 0) {
      console.log('시간이 다 되었습니다. 게임을 종료합니다.');
      endGame();
    }
  }, 1000);
}

// ✅ 게임 종료
function endGame() {
  console.log('endGame 함수 호출됨'); // 디버깅용
  isPlaying = false;
  clearInterval(gameTimer);
  
  // 게임 통계 계산
  const gameEndTime = Date.now();
  const playTime = Math.round((gameEndTime - gameStartTime) / 1000); // 초 단위
  const accuracy = totalCuts > 0 ? Math.round((successfulCuts / totalCuts) * 100) : 0;
  const tempo = totalCuts > 0 ? Math.round(totalCuts / (playTime / 60)) : 0; // 분당 컷 수
  
  // 로그인된 사용자인지 확인
  let userName = null;
  
  try {
    // Firebase Auth에서 현재 사용자 확인 (v8 호환성)
    if (window.firebase && window.firebase.auth && window.firebase.auth().currentUser) {
      const user = window.firebase.auth().currentUser;
      userName = user.displayName || user.email.split('@')[0];
      console.log('✅ 로그인된 사용자:', userName);
      
      // 상세 게임 기록 저장
      saveDetailedGameRecord(user.uid, {
        gameName: '벽돌 깨기 하이퍼',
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
        saveDetailedGameRecord(userId, {
          gameName: '벽돌 깨기 하이퍼',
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

  if (userName) {
    // 로그인된 사용자인 경우 자동으로 점수 저장
    console.log('로그인된 사용자 점수 저장:', userName, score);
    saveScore(userName, score);
    rankEl.classList.add('show');  // 랭킹 표시
  } else {
    // 로그인되지 않은 사용자인 경우 이름 입력 요청
    const name = prompt("이름을 입력하세요:");
    if (name) {
      saveScore(name, score);
      rankEl.classList.add('show');  // 랭킹 표시
    }
  }
  
  showGameEndButtons();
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
    const gameId = 'brick_game_hyper'; // 벽돌 하이퍼 게임 ID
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
      // 가이드 없이 바로 게임 시작
      startGame();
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

// ✅ Mediapipe 설정
const hands = new Hands({
  locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`,
});

hands.setOptions({
  maxNumHands: 2,
  modelComplexity: 1,
  minDetectionConfidence: 0.7,
  minTrackingConfidence: 0.7,
});

hands.onResults((results) => {
  ctx.save();
  ctx.scale(-1, 1);
  ctx.translate(-canvas.width, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  if (results.multiHandLandmarks) {
    for (let landmarks of results.multiHandLandmarks) {
      // DOM 실좌표 방식: 오프셋 없이 원본 좌표 그대로 사용
      const offsetLandmarks = landmarks.map(landmark => {
        // 뷰포트 기준 실제 좌표 사용 (1:1 매칭)
        return { x: landmark.x, y: landmark.y };
      });
      drawConnectors(ctx, offsetLandmarks, HAND_CONNECTIONS, { color: "#00fff2", lineWidth: 2 });
      drawLandmarks(ctx, offsetLandmarks, { color: "#00fff2", radius: 3 });

      // 패들을 손 중심 x, y에 맞추기 (왼손/오른손 첫 번째 손 기준)
      if (paddle) {
        const centerX = offsetLandmarks.reduce((sum, p) => sum + p.x, 0) / offsetLandmarks.length;
        const centerY = offsetLandmarks.reduce((sum, p) => sum + p.y, 0) / offsetLandmarks.length;

        lastHandCenterX = centerX * canvas.width; // 반전 보정 제거
        const currentPaddleWidth = paddleExpanded ? paddle.w * 2 : paddle.w;
        // 수평 이동
        paddle.x = Math.max(currentPaddleWidth / 2, Math.min(canvas.width - currentPaddleWidth / 2, lastHandCenterX));

        // 수직 이동: 패들이 너무 위로 올라가 벽돌과 겹치지 않도록 하한을 둔다
        const desiredY = centerY * canvas.height;
        const minPaddleY = Math.max(paddle.h / 2 + 10, canvas.height * 0.6);
        const maxPaddleY = canvas.height - paddle.h;
        const newPaddleY = Math.max(minPaddleY, Math.min(maxPaddleY, desiredY));
        
        // 패들의 Y축 속도 계산 (현재 위치 - 이전 위치)
        paddleVelocityY = newPaddleY - previousPaddleY;
        
        // 속도 스무딩 (급격한 변화 방지)
        paddleVelocityY = paddleVelocityY * 0.8;
        
        // 이전 위치 업데이트
        previousPaddleY = paddle.y;
        
        lastHandCenterY = newPaddleY;
        paddle.y = lastHandCenterY;
      }
    }
  }

  // 게임 오브젝트 그리기/업데이트
  if (isPlaying) {
    updateBall();
    drawBricks();
    if (paddle) drawPaddle();
    if (ball) drawBall();
    
    // 멀티볼 그리기
    balls.forEach(ball => {
      if (ball) {
        ctx.beginPath();
        ctx.arc(ball.x, ball.y, ball.r, 0, Math.PI * 2);
        ctx.fillStyle = '#ffffff';
        ctx.fill();
      }
    });
    
    // 파티클 업데이트 및 그리기
    particles = particles.filter(p => p.life > 0);
    particles.forEach(particle => {
      particle.x += particle.vx;
      particle.y += particle.vy;
      particle.life--;
      
      // 파티클 그리기
      ctx.save();
      ctx.globalAlpha = particle.life / particle.maxLife;
      ctx.fillStyle = particle.color;
      ctx.beginPath();
      ctx.arc(particle.x, particle.y, particle.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });
    
    // 파워업 아이템 업데이트 및 그리기 (성능 최적화)
    // 파워업 개수 제한 (최대 3개)
    if (powerups.length > 3) {
      powerups = powerups.slice(-3); // 최신 3개만 유지
    }
    
    powerups = powerups.filter(p => !p.collected);
    powerups.forEach(powerup => {
      powerup.update();
      powerup.draw();
      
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
          const handX = landmarks.reduce((sum, p) => sum + p.x, 0) / landmarks.length * canvas.width;
          const handY = landmarks.reduce((sum, p) => sum + p.y, 0) / landmarks.length * canvas.height;
          
          if (powerup.checkCollision(handX, handY)) {
            // 파워업 획득 시 화려한 효과
            createPowerupCollectEffect(powerup.x, powerup.y, powerup.type);
            activatePowerup(powerup.type);
            powerup.collected = true;
            console.log(`🎉 손으로 파워업 획득: ${powerup.type}!`);
          }
        }
      }
    });
  }

  ctx.restore();
});

let activeCamera = null;
let cameraRestartTimer = null;

async function startCamera() {
  try {
    setCanvasSize();

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      alert('이 브라우저는 카메라를 지원하지 않습니다. Chrome, Edge, Firefox를 사용해주세요.');
      return;
    }

    if (activeCamera && typeof activeCamera.stop === 'function') {
      try {
        activeCamera.stop();
      } catch (stopError) {
        console.warn('기존 카메라 정리 경고:', stopError);
      }
    }

    const { width, height } = getStageSize();
    activeCamera = new Camera(video, {
      onFrame: async () => {
        try {
          await hands.send({ image: video });
        } catch (error) {
          console.warn('⚠️ 카메라 프레임 처리 오류:', error);
        }
      },
      width,
      height,
    });

    await activeCamera.start();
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

window.addEventListener('resize', () => {
  handleViewportResize();
  if (cameraRestartTimer) clearTimeout(cameraRestartTimer);
  cameraRestartTimer = setTimeout(() => {
    startCamera();
  }, 220);
});

window.addEventListener('orientationchange', () => {
  setTimeout(() => {
    handleViewportResize();
    startCamera();
  }, 140);
});

if (window.visualViewport) {
  window.visualViewport.addEventListener('resize', handleViewportResize);
}

// ✅ 이벤트 리스너
startBtn.onclick = () => {
  try {
    // 가이드 표시 여부 체크
    const shouldShowGuide = checkShouldShowGuide();
    if (shouldShowGuide) {
      // 가이드 화면 표시
      showGuide();
    } else {
      // 가이드 없이 바로 게임 시작
      showDifficultyDescription();
      startGame();
    }
  } catch (error) {
    console.error("게임 시작 오류:", error);
    // 오류 시 바로 게임 시작
    showDifficultyDescription();
    startGame();
  }
};

// 가이드 닫기 버튼 이벤트 리스너
closeGuideBtn.onclick = () => {
  hideGuide();
  // 가이드에서 게임 시작 버튼을 눌렀을 때 바로 게임 시작
  showDifficultyDescription();
  startGame();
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


