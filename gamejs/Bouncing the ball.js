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

// 미디어파이프 좌표 오프셋 설정 (필요하면 40~160 등으로 조절)
const MP_OFFSET_X = 100; // X축 오프셋 (픽셀)
const MP_OFFSET_Y = 0;  // Y축 오프셋 (픽셀)



// 캔버스 크기 설정
canvas.width = 1200;
canvas.height = 800;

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
let paddle = null;
let particles = []; // 파티클 배열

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

// ✅ 벽돌 파괴 파티클 생성 함수
function createBrickParticles(x, y, width, height, color) {
  const particleCount = 15; // 파티클 개수
  for (let i = 0; i < particleCount; i++) {
    // 벽돌 영역 내에서 랜덤한 위치에서 파티클 생성
    const particleX = x + Math.random() * width;
    const particleY = y + Math.random() * height;
    particles.push(new BrickParticle(particleX, particleY, color));
  }
}

function initLevel() {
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
  // 양손 상태에 따른 패들 색상 변경
  let paddleColor = '#00fff2'; // 기본 색상
  if (bothHandsDetected) {
    paddleColor = '#FFD700'; // 양손 감지 시 금색
  }
  
  ctx.fillStyle = paddleColor;
  ctx.fillRect(paddle.x - paddle.w / 2, paddle.y - paddle.h / 2, paddle.w, paddle.h);
  
  // 양손 감지 시 추가 효과
  if (bothHandsDetected) {
    ctx.strokeStyle = 'rgba(255, 215, 0, 0.8)';
    ctx.lineWidth = 3;
    ctx.strokeRect(paddle.x - paddle.w / 2, paddle.y - paddle.h / 2, paddle.w, paddle.h);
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

  // 벽 충돌
  if (ball.x < ball.r) { ball.x = ball.r; ball.vx *= -1; }
  if (ball.x > canvas.width - ball.r) { ball.x = canvas.width - ball.r; ball.vx *= -1; }
  if (ball.y < ball.r) { ball.y = ball.r; ball.vy *= -1; }

  // 패들 충돌
  if (ball.y + ball.r >= paddle.y - paddle.h / 2 &&
      ball.y - ball.r <= paddle.y + paddle.h / 2) {
    if (ball.x >= paddle.x - paddle.w / 2 && ball.x <= paddle.x + paddle.w / 2) {
      // 반사 각도: 패들 중심으로부터의 비율에 따라 조정
      const hitPos = (ball.x - paddle.x) / (paddle.w / 2); // -1 ~ 1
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
        
        b.alive = false;
        score += 10;
        scoreText.textContent = `점수: ${score}`;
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
    easy:   { timeLimit: 90, scoreMultiplier: 1 },
    normal: { timeLimit: 90, scoreMultiplier: 1.5 },
    hard:   { timeLimit: 90, scoreMultiplier: 2 }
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
  isPlaying = true;
  score = 0;
  timeLeft = settings.timeLimit;
  particles = []; // 파티클 초기화
  initLevel();
  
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
  // 타겟 스폰 타이머 제거됨
  if (gameTimer) clearInterval(gameTimer);
  
  // 타겟 생성 제거됨
  
  // 타겟 생성 타이머 제거됨
  
  // 게임 타이머
  gameTimer = setInterval(() => {
    timeLeft--;
    timerText.textContent = "남은 시간: " + timeLeft + "초";
    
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
    // Firebase Auth에서 현재 사용자 확인
    if (firebase.auth().currentUser) {
      const user = firebase.auth().currentUser;
      userName = user.displayName || user.email.split('@')[0];
      console.log('로그인된 사용자:', userName);
      
      // 상세 게임 기록 저장
      saveDetailedGameRecord(user.uid, {
        gameName: '과일 썰기 게임',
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

// 상세 게임 기록 저장 (fotal 포탈 표시용: users/uid/gameRecords/gameId/records)
async function saveDetailedGameRecord(userId, gameData) {
  try {
    const db = firebase.firestore();
    const gameId = 'bouncing_ball'; // 바운싱 볼 게임 ID (fotal 표시용)
    const recordId = Date.now().toString() + '_' + Math.random().toString(36).substr(2, 9);
    await db.collection('users').doc(userId).collection('gameRecords').doc(gameId).collection('records').doc(recordId).set({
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

  // 손 위치 초기화
  leftHandX = null;
  rightHandX = null;
  bothHandsDetected = false;

  if (results.multiHandLandmarks) {
    const handPositions = [];
    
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

      // 손 중심 위치 계산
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
    updateBall();
    drawBricks();
    if (paddle) drawPaddle();
    if (ball) drawBall();
    
    // 파티클 업데이트 및 그리기
    particles = particles.filter(p => !p.isDead());
    particles.forEach(particle => {
      particle.update();
      particle.draw();
    });
  }

  ctx.restore();
});

// ✅ 카메라 시작
const camera = new Camera(video, {
  onFrame: async () => {
    try {
      await hands.send({ image: video });
    } catch (error) {
      console.warn('⚠️ 카메라 프레임 처리 오류:', error);
    }
  },
  width: 1200,
  height: 800,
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


