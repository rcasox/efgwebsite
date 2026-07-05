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
let timeLeft = 30;
let isPlaying = false;
let gameTimer;

// 게임 상태 변수 추가
let gameStartTime;
let totalCuts = 0;
let successfulCuts = 0;
let missedCuts = 0;
let gameDifficulty = 'normal';

// 장애물 회피 게임 변수
let obstacles = [];
let playerPosition = 'center'; // 'left', 'center', 'right'
let isLunging = false;
let lungeDirection = null;
let obstacleSpawnTimer;
let level = 1;
let survivalTime = 0;

// 운동 패턴 변수
let exercisePattern = ['right', 'center', 'left', 'center']; // 운동 순서
let currentPatternIndex = 0;
let exerciseStats = {
  right: 0,
  center: 0, 
  left: 0,
  total: 0
};
let nextExerciseDirection = 'right';
let isWaitingForCorrectPosition = false;
let exerciseStartTime = null;
let correctPositionTime = 0;



// 캔버스 크기 설정
canvas.width = 1200;
canvas.height = 800;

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

// 난이도 설정
const difficultySettings = {
    easy: {
        fruitSpeed: 2,
        fruitSpawnRate: 3000,  // 3초마다 생성
        fruitSize: 100,
        scoreMultiplier: 1,
        gravity: 0.1,
        maxFruits: 5,
        timeLimit: 45
    },
    normal: {
        fruitSpeed: 3,
        fruitSpawnRate: 2500,  // 2.5초마다 생성
        fruitSize: 80,
        scoreMultiplier: 1.5,
        gravity: 0.15,
        maxFruits: 7,
        timeLimit: 30
    },
    hard: {
        fruitSpeed: 4,
        fruitSpawnRate: 2000,  // 2초마다 생성
        fruitSize: 60,
        scoreMultiplier: 2,
        gravity: 0.2,
        maxFruits: 10,
        timeLimit: 20
    }
};

const difficultyDescriptions = {
    easy: "공이 천천히 떨어지고 크기가 큽니다. 3초마다 좌우 번갈아 생성됩니다.",
    normal: "적당한 속도와 크기로 균형잡힌 게임플레이를 제공합니다. 2.5초마다 생성됩니다.",
    hard: "공이 빠르게 떨어지고 크기가 작습니다. 2초마다 생성되어 빠른 리액션이 필요합니다!"
};

// URL에서 난이도 가져오기
const urlParams = new URLSearchParams(window.location.search);
const currentDifficulty = urlParams.get('difficulty') || 'normal';
const settings = difficultySettings[currentDifficulty];

// gameDifficulty 변수 업데이트
gameDifficulty = currentDifficulty;


// ✅ 최적화된 파티클 클래스
class Particle {
  constructor(x, y, color, type = 'normal') {
    this.x = x;
    this.y = y;
    this.color = color;
    this.type = type;
    this.size = Math.random() * 3 + 2; // 크기 감소
    this.speedX = (Math.random() - 0.5) * 8; // 속도 감소
    this.speedY = (Math.random() - 0.5) * 8;
    this.alpha = 1;
    this.rotation = 0; // 회전 비활성화
    this.rotationSpeed = 0;
    this.gravity = type === 'spark' ? -0.05 : 0.05; // 중력 감소
    this.life = 1;
    this.maxLife = type === 'trail' ? 20 : 40; // 수명 감소
  }

  update() {
    this.x += this.speedX;
    this.y += this.speedY;
    this.speedY += this.gravity;
    this.life--;
    this.alpha = this.life / this.maxLife;
    this.speedX *= 0.99; // 마찰 감소
    this.speedY *= 0.99;
    
    if (this.type === 'spark') {
      this.size *= 0.99;
    }
  }

  draw() {
    ctx.save();
    ctx.globalAlpha = this.alpha;
    
    if (this.type === 'spark') {
      // 간단한 별 모양
      ctx.fillStyle = this.color;
      ctx.beginPath();
      ctx.arc(this.x, this.y, this.size, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // 기본 원형 파티클 (그라데이션 제거)
      ctx.fillStyle = this.color;
      ctx.beginPath();
      ctx.arc(this.x, this.y, this.size, 0, Math.PI * 2);
      ctx.fill();
    }
    
    ctx.restore();
  }
  
  drawStar(cx, cy, spikes, outerRadius, innerRadius) {
    let rot = Math.PI / 2 * 3;
    let x = cx;
    let y = cy;
    const step = Math.PI / spikes;
    
    ctx.beginPath();
    ctx.moveTo(cx, cy - outerRadius);
    
    for (let i = 0; i < spikes; i++) {
      x = cx + Math.cos(rot) * outerRadius;
      y = cy + Math.sin(rot) * outerRadius;
      ctx.lineTo(x, y);
      rot += step;
      
      x = cx + Math.cos(rot) * innerRadius;
      y = cy + Math.sin(rot) * innerRadius;
      ctx.lineTo(x, y);
      rot += step;
    }
    
    ctx.lineTo(cx, cy - outerRadius);
    ctx.closePath();
    ctx.fill();
  }
  
  isDead() {
    return this.life <= 0 || this.alpha <= 0;
  }
}

let particles = [];
const MAX_PARTICLES = 150; // 파티클 최대 개수 제한


// ✅ 무릎 각도 계산 함수
function calculateAngle(point1, point2, point3) {
  const vector1 = {
    x: point1.x - point2.x,
    y: point1.y - point2.y
  };
  const vector2 = {
    x: point3.x - point2.x,
    y: point3.y - point2.y
  };
  
  const dot = vector1.x * vector2.x + vector1.y * vector2.y;
  const mag1 = Math.sqrt(vector1.x * vector1.x + vector1.y * vector1.y);
  const mag2 = Math.sqrt(vector2.x * vector2.x + vector2.y * vector2.y);
  
  const angle = Math.acos(dot / (mag1 * mag2));
  return (angle * 180) / Math.PI;
}

// ✅ 사이드 런지 감지 함수
function detectSideLunge(landmarks) {
  if (!landmarks || landmarks.length === 0) return { isLunging: false, direction: null };
  
  // 주요 관절 포인트
  const leftHip = landmarks[23];
  const rightHip = landmarks[24];
  const leftKnee = landmarks[25];
  const rightKnee = landmarks[26];
  const leftAnkle = landmarks[27];
  const rightAnkle = landmarks[28];
  const leftShoulder = landmarks[11];
  const rightShoulder = landmarks[12];
  
  if (!leftHip || !rightHip || !leftKnee || !rightKnee || !leftAnkle || !rightAnkle) {
    return { isLunging: false, direction: null };
  }
  
  // 어깨 중심점 계산
  const shoulderCenterX = (leftShoulder.x + rightShoulder.x) / 2;
  
  // 엉덩이 중심점 계산
  const hipCenterX = (leftHip.x + rightHip.x) / 2;
  
  // 좌우 런지 판정
  const leftKneeAngle = calculateAngle(leftHip, leftKnee, leftAnkle);
  const rightKneeAngle = calculateAngle(rightHip, rightKnee, rightAnkle);
  
  // 런지 임계값 (게임 친화적으로 완화)
  const lungeAngleThreshold = 135; // 더 자연스러운 각도
  const bodyShiftThreshold = 0.04; // 작은 이동도 인식
  
  // 몸의 좌우 기울기 계산
  const bodyShift = shoulderCenterX - hipCenterX;
  
  // 왼쪽 런지 감지 (OR 조건으로 완화)
  const leftLungeCondition1 = leftKneeAngle < lungeAngleThreshold && rightKneeAngle > 130;
  const leftLungeCondition2 = bodyShift < -bodyShiftThreshold;
  
  if (leftLungeCondition1 || leftLungeCondition2) {
    return { isLunging: true, direction: 'left' };
  }
  
  // 오른쪽 런지 감지 (OR 조건으로 완화)
  const rightLungeCondition1 = rightKneeAngle < lungeAngleThreshold && leftKneeAngle > 130;
  const rightLungeCondition2 = bodyShift > bodyShiftThreshold;
  
  if (rightLungeCondition1 || rightLungeCondition2) {
    return { isLunging: true, direction: 'right' };
  }
  
  return { isLunging: false, direction: null };
}

// ✅ 향상된 장애물 클래스
class Obstacle {
  constructor(lane) {
    this.lane = lane; // 0: left, 1: center, 2: right
    this.x = (lane + 0.5) * (canvas.width / 3);
    this.y = -60;
    this.width = 50;
    this.height = 50;
    this.speed = Math.max(3, 5 + (level * 0.3));
    this.rotation = 0;
    this.rotationSpeed = 0.1;
    this.pulsePhase = Math.random() * Math.PI * 2;
    this.trailParticles = [];
    
    // 레벨에 따른 장애물 타입
    this.type = Math.random() < 0.1 + (level * 0.02) ? 'mega' : 'normal';
    if (this.type === 'mega') {
      this.width = 70;
      this.height = 70;
      this.speed *= 0.8;
    }
  }
  
  update() {
    this.y += this.speed;
    this.rotation += this.rotationSpeed;
    this.pulsePhase += 0.2;
    
    // 꼬리 파티클 생성 (확률 감소)
    if (Math.random() < 0.1 && this.trailParticles.length < 3) {
      const color = this.type === 'mega' ? '#ff6b9d' : '#ff4757';
      this.trailParticles.push(new Particle(
        this.x,
        this.y,
        color,
        'trail'
      ));
    }
    
    // 꼬리 파티클 업데이트
    this.trailParticles = this.trailParticles.filter(particle => {
      particle.update();
      return !particle.isDead();
    });
  }
  
  draw() {
    ctx.save();
    
    // 꼬리 파티클 그리기
    this.trailParticles.forEach(particle => particle.draw());
    
    ctx.translate(this.x, this.y);
    ctx.rotate(this.rotation);
    
    // 맥가 장애물 효과
    if (this.type === 'mega') {
      ctx.shadowBlur = 20;
      ctx.shadowColor = '#ff6b9d';
      
      // 전기 효과
      for (let i = 0; i < 3; i++) {
        ctx.strokeStyle = `rgba(255, 107, 157, ${0.3 - i * 0.1})`;
        ctx.lineWidth = 8 - i * 2;
        ctx.beginPath();
        ctx.roundRect(-this.width/2 - i*3, -this.height/2 - i*3, 
                     this.width + i*6, this.height + i*6, 15 + i*2);
        ctx.stroke();
      }
    }
    
    // 메인 장애물 모양
    const pulseSize = 1 + Math.sin(this.pulsePhase) * 0.1;
    const currentWidth = this.width * pulseSize;
    const currentHeight = this.height * pulseSize;
    
    // 그라데이션 배경
    const gradient = ctx.createRadialGradient(0, 0, 0, 0, 0, currentWidth/2);
    if (this.type === 'mega') {
      gradient.addColorStop(0, '#ff6b9d');
      gradient.addColorStop(0.7, '#ff4757');
      gradient.addColorStop(1, '#c44569');
    } else {
      gradient.addColorStop(0, '#ff4757');
      gradient.addColorStop(0.7, '#c44569');
      gradient.addColorStop(1, '#8b2635');
    }
    
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.roundRect(-currentWidth/2, -currentHeight/2, currentWidth, currentHeight, 15);
    ctx.fill();
    
    // 테두리 글로우
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 3;
    ctx.shadowBlur = 10;
    ctx.shadowColor = '#ffffff';
    ctx.stroke();
    
    // 장애물 아이콘
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#ffffff';
    ctx.font = this.type === 'mega' ? '40px Arial' : '30px Arial';
    ctx.textAlign = 'center';
    const icon = this.type === 'mega' ? '🔥' : '💥';
    ctx.fillText(icon, 0, 8);
    
    ctx.restore();
  }
  
  isOffScreen() {
    return this.y > canvas.height + 100;
  }
  
  checkCollision(playerLane) {
    return this.lane === playerLane && this.y > canvas.height - 150 && this.y < canvas.height - 50;
  }
  
  getCollisionRadius() {
    return this.type === 'mega' ? 35 : 25;
  }
}

// ✅ 운동 패턴 기반 장애물 생성
function createObstacle() {
  if (!isPlaying) return;
  
  // 다음 운동 방향 결정
  const targetDirection = exercisePattern[currentPatternIndex];
  let targetLane;
  
  switch(targetDirection) {
    case 'left': targetLane = 0; break;
    case 'center': targetLane = 1; break;
    case 'right': targetLane = 2; break;
  }
  
  nextExerciseDirection = targetDirection;
  const obstacle = new Obstacle(targetLane);
  obstacles.push(obstacle);
  
  // 다음 패턴으로 이동
  currentPatternIndex = (currentPatternIndex + 1) % exercisePattern.length;
}

// ✅ 플레이어 위치 업데이트
function updatePlayerPosition(direction) {
  playerPosition = direction;
}

// ✅ 향상된 충돌 감지
function checkCollisions() {
  if (!isPlaying) return;
  
  const playerY = canvas.height - 100;
  const playerRadius = 32 + (isLunging ? 8 : 3);
  
  obstacles.forEach((obstacle, index) => {
    // 거리 기반 충돌 감지
    const dx = obstacle.x - playerDisplayX;
    const dy = obstacle.y - playerY;
    const distance = Math.sqrt(dx * dx + dy * dy);
    const collisionDistance = playerRadius + obstacle.getCollisionRadius();
    
    if (distance < collisionDistance) {
      // 충돌 발생!
      const isMega = obstacle.type === 'mega';
      createExplosion(obstacle.x, obstacle.y, isMega);
      obstacles.splice(index, 1); // 충돌한 장애물 제거
      endGame();
    }
  });
}

// ✅ 최적화된 폭발 효과
function createExplosion(x, y, isMega = false) {
  const particleCount = isMega ? 15 : 10; // 파티클 개수 감소
  const colors = isMega ? ['#ff6b9d', '#ff4757'] : ['#ff4757', '#ffa502'];
  
  // 파티클 최대 개수 체크
  if (particles.length > MAX_PARTICLES - particleCount) {
    particles.splice(0, particleCount); // 오래된 파티클 제거
  }
  
  // 메인 폭발 파티클
  for (let i = 0; i < particleCount; i++) {
    const color = colors[Math.floor(Math.random() * colors.length)];
    particles.push(new Particle(x, y, color, 'normal'));
  }
  
  // 충격파 이펙트
  createShockwave(x, y, isMega);
  
  // 화면 진동 효과
  const shakeIntensity = isMega ? 'screenShakeMega' : 'screenShake';
  canvas.style.animation = `${shakeIntensity} 0.6s ease-in-out`;
  setTimeout(() => {
    canvas.style.animation = '';
  }, 600);
}

// ✅ 충격파 효과
function createShockwave(x, y, isMega = false) {
  const shockwave = {
    x: x,
    y: y,
    radius: 0,
    maxRadius: isMega ? 150 : 100,
    alpha: 1,
    color: isMega ? '#ff6b9d' : '#ff4757'
  };
  
  const animateShockwave = () => {
    if (shockwave.radius < shockwave.maxRadius) {
      shockwave.radius += 8;
      shockwave.alpha = 1 - (shockwave.radius / shockwave.maxRadius);
      
      ctx.save();
      ctx.globalAlpha = shockwave.alpha;
      ctx.strokeStyle = shockwave.color;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(shockwave.x, shockwave.y, shockwave.radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      
      requestAnimationFrame(animateShockwave);
    }
  };
  
  animateShockwave();
}

// ✅ 운동 성공 처리
function handleExerciseSuccess(obstacle) {
  const requiredDirection = getDirectionFromLane(obstacle.lane);
  
  // 올바른 자세로 운동했는지 확인
  if (playerPosition === requiredDirection) {
    // 운동 성공!
    exerciseStats[requiredDirection]++;
    exerciseStats.total++;
    score += 100; // 올바른 운동 보너스
    
    // 성공 파티클 효과
    createSuccessEffect(obstacle.x, obstacle.y, requiredDirection);
    
    // 운동 시간 기록
    if (exerciseStartTime) {
      const exerciseTime = Date.now() - exerciseStartTime;
      if (exerciseTime >= 1000) { // 1초 이상 유지시 추가 보너스
        score += 50;
      }
    }
  } else {
    // 운동 실패 (잘못된 자세)
    score += 20; // 기본 점수만
    createMissEffect(obstacle.x, obstacle.y);
  }
}

// ✅ 최적화된 성공 효과
function createSuccessEffect(x, y, direction) {
  const colors = {
    'left': ['#ff6b9d'],
    'center': ['#4ecdc4'],
    'right': ['#2ed573']
  };
  
  const effectColor = colors[direction] || ['#ffffff'];
  
  // 파티클 최대 개수 체크
  if (particles.length > MAX_PARTICLES - 8) {
    particles.splice(0, 8);
  }
  
  for (let i = 0; i < 8; i++) { // 개수 감소
    particles.push(new Particle(x, y, effectColor[0], 'spark'));
  }
}

// ✅ 실패 효과
function createMissEffect(x, y) {
  for (let i = 0; i < 8; i++) {
    particles.push(new Particle(x, y, '#888888', 'normal'));
  }
}

// ✅ 레인에서 방향 변환
function getDirectionFromLane(lane) {
  switch(lane) {
    case 0: return 'left';
    case 1: return 'center';
    case 2: return 'right';
    default: return 'center';
  }
}

// ✅ 장애물 생성 시작
function startObstacleSpawning() {
  const spawnObstacle = () => {
    if (isPlaying) {
      createObstacle();
      
      // 운동 간격 (충분한 시간 제공)
      const nextSpawnTime = Math.max(2500, 4000 - (level * 200));
      obstacleSpawnTimer = setTimeout(spawnObstacle, nextSpawnTime);
    }
  };
  
  // 첫 장애물 생성
  obstacleSpawnTimer = setTimeout(spawnObstacle, 3000);
}


// ✅ 게임 시작
function startGame() {
  isPlaying = true;
  score = 0;
  timeLeft = settings.timeLimit;
  particles = [];
  obstacles = [];
  playerPosition = 'center';
  isLunging = false;
  lungeDirection = null;
  level = 1;
  survivalTime = 0;
  
  // 운동 패턴 초기화
  currentPatternIndex = 0;
  exerciseStats = { right: 0, center: 0, left: 0, total: 0 };
  nextExerciseDirection = exercisePattern[0];
  isWaitingForCorrectPosition = false;
  exerciseStartTime = null;
  correctPositionTime = 0;
  
  // 플레이어 위치 초기화
  playerDisplayX = canvas.width / 2;
  targetPlayerX = canvas.width / 2;
  
  // 게임 통계 초기화
  gameStartTime = Date.now();
  totalCuts = 0;
  successfulCuts = 0;
  missedCuts = 0;
  
  scoreText.textContent = "점수: 0";
  startScreen.style.display = "none";
  retryBtn.style.display = "none";
  rankEl.classList.remove('show');  // 랭킹 숨기기
  
  // 이전 타이머 제거
  if (gameTimer) clearInterval(gameTimer);
  if (obstacleSpawnTimer) clearTimeout(obstacleSpawnTimer);
  
  // 게임 타이머
  gameTimer = setInterval(() => {
    timeLeft--;
    survivalTime++;
    score += 10; // 생존 시간에 따른 점수
    
    // 레벨 업 (10초마다)
    if (survivalTime % 10 === 0) {
      level++;
    }
    
    scoreText.textContent = "점수: " + score + " | 레벨: " + level;
    timerText.textContent = "남은 시간: " + timeLeft + "초";
    
    if (timeLeft <= 0) {
      endGame();
    }
  }, 1000);
  
  // 장애물 생성 시작
  startObstacleSpawning();
}

// ✅ 게임 종료
function endGame() {
  isPlaying = false;
  clearInterval(gameTimer);
  clearTimeout(obstacleSpawnTimer);
  
  // 게임 통계 계산
  const gameEndTime = Date.now();
  const playTime = Math.round((gameEndTime - gameStartTime) / 1000); // 초 단위
  const accuracy = totalCuts > 0 ? Math.round((successfulCuts / totalCuts) * 100) : 0;
  const tempo = totalCuts > 0 ? Math.round(totalCuts / (playTime / 60)) : 0; // 분당 컷 수
  
  // 로그인된 사용자인지 확인
  let userName = null;
  
  try {
    // Firebase Auth에서 현재 사용자 확인
    if (firebase.auth().currentUser) {
      const user = firebase.auth().currentUser;
      userName = user.displayName || user.email.split('@')[0];
      console.log('로그인된 사용자:', userName);
      
      // 상세 게임 기록 저장
      saveDetailedGameRecord(user.uid, {
        gameName: '무릎 리프팅 게임',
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
      const userInfo = localStorage.getItem('userInfo');
      if (userInfo) {
        const userData = JSON.parse(userInfo);
        userName = userData.username || userData.email?.split('@')[0];
        console.log('로컬 사용자 정보:', userData);
      }
    }
  } catch (error) {
    console.log('사용자 정보 확인 중 오류:', error);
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

// 상세 게임 기록 저장
async function saveDetailedGameRecord(userId, gameData) {
  try {
    const db = firebase.firestore();
    
    // 게임 기록 컬렉션에 저장
    await db.collection('users').doc(userId).collection('gameRecords').add({
      ...gameData,
      createdAt: firebase.firestore.FieldValue.serverTimestamp()
    });
    
    console.log('상세 게임 기록 저장 완료:', gameData);
  } catch (error) {
    console.error('게임 기록 저장 실패:', error);
  }
}

// ✅ 게임 종료 후 버튼들 표시
function showGameEndButtons() {
  // 기존 다시하기 버튼 숨기기
  retryBtn.style.display = "none";
  
  // 게임선택 버튼 생성
  const gameSelectBtn = document.createElement('button');
  gameSelectBtn.textContent = '🎮 게임선택';
  gameSelectBtn.className = 'game-select-btn';
  gameSelectBtn.style.cssText = `
    background: linear-gradient(45deg, #667eea, #764ba2);
    color: white;
    border: none;
    padding: 15px 30px;
    border-radius: 25px;
    font-size: 16px;
    font-weight: bold;
    cursor: pointer;
    margin: 10px;
    box-shadow: 0 4px 15px rgba(0,0,0,0.2);
    transition: all 0.3s ease;
  `;
  gameSelectBtn.onclick = () => {
    window.location.href = '../FEGhtml/fotal.html';
  };
  
  // 다시하기 버튼 생성 (가이드 없이)
  const retryBtnNew = document.createElement('button');
  retryBtnNew.textContent = '🔄 다시하기';
  retryBtnNew.className = 'retry-btn-new';
  retryBtnNew.style.cssText = `
    background: linear-gradient(45deg, #f093fb, #f5576c);
    color: white;
    border: none;
    padding: 15px 30px;
    border-radius: 25px;
    font-size: 16px;
    font-weight: bold;
    cursor: pointer;
    margin: 10px;
    box-shadow: 0 4px 15px rgba(0,0,0,0.2);
    transition: all 0.3s ease;
  `;
  retryBtnNew.onclick = () => {
    // 가이드 화면 표시
    showGuide();
    
    // 게임 상태 초기화
    score = 0;
    isPlaying = true;
    particles = [];
    
    // 버튼들 숨기기
    gameSelectBtn.style.display = 'none';
    retryBtnNew.style.display = 'none';
  };
  
  // 버튼들을 화면에 추가
  const gameWrapper = document.getElementById('gameWrapper');
  if (gameWrapper) {
    gameWrapper.appendChild(gameSelectBtn);
    gameWrapper.appendChild(retryBtnNew);
  }
}

// ✅ Mediapipe Pose 설정
const pose = new Pose({
  locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/pose/${file}`,
});

pose.setOptions({
  modelComplexity: 1,
  smoothLandmarks: true,
  enableSegmentation: false,
  smoothSegmentation: true,
  minDetectionConfidence: 0.5,
  minTrackingConfidence: 0.5,
});

pose.onResults((results) => {
  ctx.save();
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  
  // 카메라 배경 그리기 (거울 모드)
  ctx.translate(canvas.width, 0);
  ctx.scale(-1, 1);
  ctx.drawImage(results.image, 0, 0, canvas.width, canvas.height);
  ctx.restore();
  
  // 게임 요소들을 위한 새로운 컨텍스트
  ctx.save();
  ctx.translate(canvas.width, 0);
  ctx.scale(-1, 1);
  
  if (isPlaying) {
    // 사이드 런지 감지
    const lungeResult = detectSideLunge(results.poseLandmarks);
    
    // 런지 상태 업데이트
    if (lungeResult.isLunging) {
      if (!isLunging || lungeDirection !== lungeResult.direction) {
        isLunging = true;
        lungeDirection = lungeResult.direction;
        updatePlayerPosition(lungeResult.direction);
        
        // 운동 시작 시간 기록
        if (!exerciseStartTime) {
          exerciseStartTime = Date.now();
        }
      }
    } else {
      if (isLunging) {
        isLunging = false;
        lungeDirection = null;
        updatePlayerPosition('center');
        
        // 운동 종료 시간 기록
        exerciseStartTime = null;
      }
    }
    
    // 장애물 업데이트 및 그리기
    obstacles = obstacles.filter(obstacle => {
      obstacle.update();
      obstacle.draw();
      
      if (obstacle.isOffScreen()) {
        // 운동 성공 처리
        handleExerciseSuccess(obstacle);
        return false;
      }
      return true;
    });
    
    // 충돌 감지
    checkCollisions();
    
    // 플레이어 위치 표시
    drawPlayerIndicator();
    
    // 레인 구분선 그리기
    drawLanes();
    
    // 최적화된 파티클 업데이트 및 그리기
    if (particles.length > 0) {
      // 배치 업데이트
      for (let i = particles.length - 1; i >= 0; i--) {
        const particle = particles[i];
        particle.update();
        
        if (particle.isDead()) {
          particles.splice(i, 1);
        } else {
          particle.draw();
        }
      }
      
      // 파티클 수 제한
      if (particles.length > MAX_PARTICLES) {
        particles.splice(0, particles.length - MAX_PARTICLES);
      }
    }
    
    // 배경 효과 추가
    drawBackgroundEffects();
    
    // 운동 가이드 표시
    drawExerciseGuide();
    
    // 운동 통계 표시
    drawExerciseStats();
  }

   if (results.poseLandmarks) {
     
     // 사이드 런지 감지 및 색상 결정
     const lungeResult = detectSideLunge(results.poseLandmarks);
     let poseColor = "#00fff2"; // 기본 파란색
     
     if (lungeResult.isLunging) {
       if (lungeResult.direction === 'left') {
         poseColor = "#ff6b9d"; // 분홍색 (왼쪽 런지)
       } else if (lungeResult.direction === 'right') {
         poseColor = "#4ecdc4"; // 청록색 (오른쪽 런지)
       }
     }
     
     // 포즈 랜드마크를 캔버스 좌표로 변환 (오프셋 제거)
     const canvasLandmarks = results.poseLandmarks.map(landmark => ({
       x: landmark.x * canvas.width,
       y: landmark.y * canvas.height
     }));
     
     // 포즈 연결선 직접 그리기
     const poseConnections = [
       [11, 12], [11, 13], [11, 23], [12, 14], [12, 24], [13, 15], [14, 16],
       [15, 17], [16, 18], [15, 19], [16, 20], [15, 21], [16, 22],
       [17, 19], [18, 20], [19, 21], [20, 22], [23, 24], [23, 25], [24, 26],
       [25, 27], [26, 28], [27, 29], [28, 30], [27, 31], [28, 32],
       [29, 31], [30, 32]
     ];
     
     ctx.strokeStyle = poseColor;
     ctx.lineWidth = 3;
     ctx.lineCap = "round";
     
     poseConnections.forEach(([startIdx, endIdx]) => {
       const startPoint = canvasLandmarks[startIdx];
       const endPoint = canvasLandmarks[endIdx];
       
       if (startPoint && endPoint) {
         ctx.beginPath();
         ctx.moveTo(startPoint.x, startPoint.y);
         ctx.lineTo(endPoint.x, endPoint.y);
         ctx.stroke();
       }
     });
     
     // 포즈 랜드마크 직접 그리기
     canvasLandmarks.forEach((landmark, index) => {
       if (landmark) {
         ctx.beginPath();
         ctx.arc(landmark.x, landmark.y, 4, 0, Math.PI * 2);
         ctx.fillStyle = poseColor;
         ctx.fill();
         
         ctx.beginPath();
         ctx.arc(landmark.x, landmark.y, 4, 0, Math.PI * 2);
         ctx.strokeStyle = "#ffffff";
         ctx.lineWidth = 1;
         ctx.stroke();
       }
     });
     
     // 런지 자세일 때 메시지 표시
     if (lungeResult.isLunging) {
       ctx.fillStyle = poseColor;
       ctx.font = "bold 24px Arial";
       ctx.textAlign = "center";
       const message = lungeResult.direction === 'left' ? '왼쪽 런지!' : '오른쪽 런지!';
       ctx.fillText(message, canvas.width / 2, 50);
     }
   }

  ctx.restore();
});

// ✅ 최적화된 배경 효과
let backgroundUpdateCounter = 0;
function drawBackgroundEffects() {
  // 배경 효과를 매 3프레임마다만 업데이트
  backgroundUpdateCounter++;
  if (backgroundUpdateCounter % 3 !== 0) return;
  
  ctx.save();
  
  // 간단한 그리드 (선 개수 감소)
  ctx.strokeStyle = `rgba(0, 255, 242, 0.1)`;
  ctx.lineWidth = 1;
  ctx.setLineDash([10, 20]);
  
  // 수직선 (개수 감소)
  for (let x = 0; x < canvas.width; x += 120) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, canvas.height);
    ctx.stroke();
  }
  
  // 레벨 배경 (단순화)
  if (level > 3) {
    ctx.fillStyle = `rgba(255, 71, 87, 0.03)`;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  
  ctx.restore();
}

// ✅ 플레이어 위치 표시 (애니메이션 포함)
let playerDisplayX = canvas.width / 2; // 실제 화면상 X 위치
let targetPlayerX = canvas.width / 2;   // 목표 X 위치

function drawPlayerIndicator() {
  const playerY = canvas.height - 100;
  
  // 목표 위치 설정
  switch(playerPosition) {
    case 'left':
      targetPlayerX = canvas.width / 6;
      break;
    case 'right':
      targetPlayerX = canvas.width * 5 / 6;
      break;
    case 'center':
    default:
      targetPlayerX = canvas.width / 2;
      break;
  }
  
  // 부드러운 이동 애니메이션 (lerp)
  const moveSpeed = 0.2;
  playerDisplayX += (targetPlayerX - playerDisplayX) * moveSpeed;
  
  ctx.save();
  
  // 런지 상태에 따른 색상과 크기 변화
  const baseSize = 32;
  const pulsePhase = Date.now() * 0.005;
  const playerSize = baseSize + (isLunging ? 8 : 3) + Math.sin(pulsePhase) * 3;
  
  // 단순화된 글로우 효과
  const mainColor = isLunging ? 
    (lungeDirection === 'left' ? '#ff6b9d' : '#4ecdc4') : '#4ecdc4';
    
  ctx.shadowColor = mainColor;
  ctx.shadowBlur = 15;
  ctx.fillStyle = mainColor;
  ctx.beginPath();
  ctx.arc(playerDisplayX, playerY, playerSize, 0, Math.PI * 2);
  ctx.fill();
  
  // 메인 플레이어 원
  ctx.shadowBlur = 0;
  const gradient = ctx.createRadialGradient(
    playerDisplayX, playerY - 8, 0,
    playerDisplayX, playerY, playerSize
  );
  
  if (isLunging) {
    const mainColor = lungeDirection === 'left' ? '#ff6b9d' : '#4ecdc4';
    gradient.addColorStop(0, '#ffffff');
    gradient.addColorStop(0.3, mainColor);
    gradient.addColorStop(1, mainColor + '80');
  } else {
    gradient.addColorStop(0, '#ffffff');
    gradient.addColorStop(0.3, '#4ecdc4');
    gradient.addColorStop(1, '#44a08d');
  }
  
  ctx.fillStyle = gradient;
  ctx.beginPath();
  ctx.arc(playerDisplayX, playerY, playerSize, 0, Math.PI * 2);
  ctx.fill();
  
  // 테두리 링
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(playerDisplayX, playerY, playerSize, 0, Math.PI * 2);
  ctx.stroke();
  
  // 외부 링 (런지 시에만)
  if (isLunging) {
    ctx.strokeStyle = lungeDirection === 'left' ? '#ff6b9d' : '#4ecdc4';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(playerDisplayX, playerY, playerSize + 8, 0, Math.PI * 2);
    ctx.stroke();
  }
  
  // 플레이어 이모지
  ctx.fillStyle = '#ffffff';
  ctx.font = `${isLunging ? 48 : 42}px Arial`;
  ctx.textAlign = 'center';
  ctx.shadowColor = '#000000';
  ctx.shadowBlur = 3;
  ctx.fillText('🏃‍♂️', playerDisplayX, playerY + 12);
  
  // 런지 방향 표시 화살표 (더 화려하게)
  if (isLunging) {
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#ffffff';
    ctx.font = '36px Arial';
    const arrow = lungeDirection === 'left' ? '←' : '→';
    
    // 화살표 글로우
    ctx.shadowColor = lungeDirection === 'left' ? '#ff6b9d' : '#4ecdc4';
    ctx.shadowBlur = 10;
    ctx.fillText(arrow, playerDisplayX, playerY - 55);
    
    // 움직임 트레일 파티클 생성 (확률 감소)
    if (Math.random() < 0.15 && particles.length < MAX_PARTICLES - 5) {
      const trailColor = lungeDirection === 'left' ? '#ff6b9d' : '#4ecdc4';
      particles.push(new Particle(
        playerDisplayX,
        playerY,
        trailColor,
        'trail'
      ));
    }
  }
  
  ctx.restore();
}

// ✅ 향상된 레인 구분선
function drawLanes() {
  ctx.save();
  
  const time = Date.now() * 0.002;
  const alpha = 0.4 + Math.sin(time) * 0.2;
  
  // 그라데이션 구분선
  const gradient1 = ctx.createLinearGradient(0, 0, 0, canvas.height);
  gradient1.addColorStop(0, `rgba(0, 255, 242, 0)`);
  gradient1.addColorStop(0.5, `rgba(0, 255, 242, ${alpha})`);
  gradient1.addColorStop(1, `rgba(0, 255, 242, 0)`);
  
  const gradient2 = ctx.createLinearGradient(0, 0, 0, canvas.height);
  gradient2.addColorStop(0, `rgba(68, 160, 141, 0)`);
  gradient2.addColorStop(0.5, `rgba(68, 160, 141, ${alpha})`);
  gradient2.addColorStop(1, `rgba(68, 160, 141, 0)`);
  
  ctx.lineWidth = 3;
  ctx.setLineDash([15, 10]);
  ctx.lineDashOffset = -time * 50; // 움직이는 점선 효과
  
  // 왼쪽 구분선
  ctx.strokeStyle = gradient1;
  ctx.beginPath();
  ctx.moveTo(canvas.width / 3, 0);
  ctx.lineTo(canvas.width / 3, canvas.height);
  ctx.stroke();
  
  // 오른쪽 구분선  
  ctx.strokeStyle = gradient2;
  ctx.beginPath();
  ctx.moveTo(canvas.width * 2 / 3, 0);
  ctx.lineTo(canvas.width * 2 / 3, canvas.height);
  ctx.stroke();
  
  // 레인 라벨 (상단)
  ctx.setLineDash([]);
  ctx.fillStyle = `rgba(255, 255, 255, ${alpha * 0.8})`;
  ctx.font = '16px Arial';
  ctx.textAlign = 'center';
  
  ctx.fillText('LEFT', canvas.width / 6, 30);
  ctx.fillText('CENTER', canvas.width / 2, 30);
  ctx.fillText('RIGHT', canvas.width * 5 / 6, 30);
  
  ctx.restore();
}

// ✅ 운동 가이드 표시
function drawExerciseGuide() {
  if (obstacles.length === 0) return;
  
  const nextObstacle = obstacles[0];
  const requiredDirection = getDirectionFromLane(nextObstacle.lane);
  
  ctx.save();
  
  // 다음 운동 방향 표시
  const guideY = 120;
  let guideX;
  let guideColor;
  let directionText;
  
  switch(requiredDirection) {
    case 'left':
      guideX = canvas.width / 6;
      guideColor = '#ff6b9d';
      directionText = '왼쪽 런지';
      break;
    case 'right':
      guideX = canvas.width * 5 / 6;
      guideColor = '#4ecdc4';
      directionText = '오른쪽 런지';
      break;
    case 'center':
    default:
      guideX = canvas.width / 2;
      guideColor = '#44a08d';
      directionText = '중앙 대기';
      break;
  }
  
  // 가이드 원 (펄스 효과)
  const pulsePhase = Date.now() * 0.008;
  const pulseSize = 40 + Math.sin(pulsePhase) * 8;
  
  // 글로우 효과
  ctx.shadowColor = guideColor;
  ctx.shadowBlur = 20;
  
  // 외부 링
  ctx.strokeStyle = guideColor + '80';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(guideX, guideY, pulseSize + 10, 0, Math.PI * 2);
  ctx.stroke();
  
  // 메인 원
  ctx.fillStyle = guideColor + '40';
  ctx.beginPath();
  ctx.arc(guideX, guideY, pulseSize, 0, Math.PI * 2);
  ctx.fill();
  
  ctx.strokeStyle = guideColor;
  ctx.lineWidth = 3;
  ctx.stroke();
  
  // 방향 화살표
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#ffffff';
  ctx.font = '36px Arial';
  ctx.textAlign = 'center';
  
  let arrow = '●';
  if (requiredDirection === 'left') arrow = '←';
  if (requiredDirection === 'right') arrow = '→';
  
  ctx.fillText(arrow, guideX, guideY + 10);
  
  // 텍스트 가이드
  ctx.fillStyle = guideColor;
  ctx.font = 'bold 18px Arial';
  ctx.fillText(directionText, guideX, guideY + 60);
  
  // 운동 패턴 표시 (상단 중앙)
  drawExercisePattern();
  
  ctx.restore();
}

// ✅ 운동 패턴 표시
function drawExercisePattern() {
  const patternY = 80;
  const startX = canvas.width / 2 - 120;
  
  ctx.save();
  ctx.font = 'bold 14px Arial';
  ctx.textAlign = 'center';
  
  exercisePattern.forEach((direction, index) => {
    const x = startX + index * 60;
    const isActive = index === currentPatternIndex;
    const isCompleted = index < currentPatternIndex;
    
    // 배경 원
    ctx.fillStyle = isActive ? '#4ecdc4' : (isCompleted ? '#44a08d' : 'rgba(255,255,255,0.2)');
    ctx.beginPath();
    ctx.arc(x, patternY, 20, 0, Math.PI * 2);
    ctx.fill();
    
    // 테두리
    ctx.strokeStyle = isActive ? '#ffffff' : '#888888';
    ctx.lineWidth = 2;
    ctx.stroke();
    
    // 방향 표시
    ctx.fillStyle = isActive ? '#000000' : '#ffffff';
    let symbol = '●';
    if (direction === 'left') symbol = 'L';
    if (direction === 'right') symbol = 'R';
    if (direction === 'center') symbol = 'C';
    
    ctx.fillText(symbol, x, patternY + 4);
  });
  
  ctx.restore();
}

// ✅ 운동 통계 표시
function drawExerciseStats() {
  ctx.save();
  
  const statsX = 50;
  const statsY = canvas.height - 150;
  
  // 배경
  ctx.fillStyle = 'rgba(0, 0, 0, 0.7)';
  ctx.roundRect(statsX - 20, statsY - 20, 200, 120, 10);
  ctx.fill();
  
  ctx.strokeStyle = '#4ecdc4';
  ctx.lineWidth = 2;
  ctx.stroke();
  
  // 제목
  ctx.fillStyle = '#4ecdc4';
  ctx.font = 'bold 16px Arial';
  ctx.textAlign = 'left';
  ctx.fillText('운동 통계', statsX, statsY);
  
  // 통계 정보
  ctx.font = '14px Arial';
  ctx.fillStyle = '#ffffff';
  
  ctx.fillText(`왼쪽: ${exerciseStats.left}회`, statsX, statsY + 25);
  ctx.fillText(`중앙: ${exerciseStats.center}회`, statsX, statsY + 45);
  ctx.fillText(`오른쪽: ${exerciseStats.right}회`, statsX, statsY + 65);
  ctx.fillText(`총 운동: ${exerciseStats.total}회`, statsX, statsY + 85);
  
  ctx.restore();
}

// ✅ 향상된 화면 효과 CSS
const enhancedStyle = document.createElement('style');
enhancedStyle.textContent = `
  @keyframes screenShake {
    0%, 100% { transform: translate(-50%, -50%) translateX(0) translateY(0); }
    10% { transform: translate(-50%, -50%) translateX(-3px) translateY(-2px); }
    20% { transform: translate(-50%, -50%) translateX(3px) translateY(2px); }
    30% { transform: translate(-50%, -50%) translateX(-2px) translateY(-3px); }
    40% { transform: translate(-50%, -50%) translateX(2px) translateY(3px); }
    50% { transform: translate(-50%, -50%) translateX(-3px) translateY(1px); }
    60% { transform: translate(-50%, -50%) translateX(3px) translateY(-1px); }
    70% { transform: translate(-50%, -50%) translateX(-1px) translateY(-2px); }
    80% { transform: translate(-50%, -50%) translateX(1px) translateY(2px); }
    90% { transform: translate(-50%, -50%) translateX(-1px) translateY(1px); }
  }
  
  @keyframes screenShakeMega {
    0%, 100% { transform: translate(-50%, -50%) translateX(0) translateY(0); }
    10% { transform: translate(-50%, -50%) translateX(-8px) translateY(-5px); }
    20% { transform: translate(-50%, -50%) translateX(8px) translateY(5px); }
    30% { transform: translate(-50%, -50%) translateX(-6px) translateY(-8px); }
    40% { transform: translate(-50%, -50%) translateX(6px) translateY(8px); }
    50% { transform: translate(-50%, -50%) translateX(-8px) translateY(3px); }
    60% { transform: translate(-50%, -50%) translateX(8px) translateY(-3px); }
    70% { transform: translate(-50%, -50%) translateX(-4px) translateY(-6px); }
    80% { transform: translate(-50%, -50%) translateX(4px) translateY(6px); }
    90% { transform: translate(-50%, -50%) translateX(-2px) translateY(3px); }
  }
  
  @keyframes pulseGlow {
    0%, 100% { box-shadow: 0 0 20px rgba(0, 255, 242, 0.3); }
    50% { box-shadow: 0 0 40px rgba(0, 255, 242, 0.8); }
  }
`;
document.head.appendChild(enhancedStyle);

// ✅ 카메라 시작
// 최적화된 카메라 설정
let frameSkipCounter = 0;
const camera = new Camera(video, {
  onFrame: async () => {
    // 매 2프레임마다만 포즈 감지 (성능 향상)
    frameSkipCounter++;
    if (frameSkipCounter % 2 === 0) {
      await pose.send({ image: video });
    }
  },
  width: 1200,
  height: 800,
});

camera.start();

// ✅ 이벤트 리스너
startBtn.onclick = () => {
  try {
    // 자동으로 가이드 화면 표시
    showGuide();
  } catch (error) {
    console.error("가이드 표시 오류:", error);
    // 가이드 실패 시 바로 게임 시작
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

// 가이드 화면 보여주기
function showGuide() {
    guideScreen.style.display = "flex";
    setTimeout(() => {
        guideScreen.style.opacity = "1";
    }, 10);
}

// 가이드 화면 숨기기
function hideGuide() {
    guideScreen.style.opacity = "0";
    setTimeout(() => {
        guideScreen.style.display = "none";
    }, 500);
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

