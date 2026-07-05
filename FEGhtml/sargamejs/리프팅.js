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

let balls = [];
let score = 0;
let timeLeft = 30;
let isPlaying = false;
let gameTimer;
let ballSpawnTimer;
let lastBallSide = 'right'; // 마지막에 생성된 공의 위치

// 게임 상태 변수 추가
let gameStartTime;
let totalCuts = 0;
let successfulCuts = 0;
let missedCuts = 0;
let gameDifficulty = 'normal';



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

// ✅ 공 클래스
class Ball {
  constructor(side = 'left') {
    // 좌우 번갈아가며 생성
    if (side === 'left') {
      this.x = canvas.width * 0.25; // 왼쪽 1/4 지점
    } else {
      this.x = canvas.width * 0.75; // 오른쪽 3/4 지점
    }
    this.y = -50; // 화면 위에서 시작
    this.r = settings.fruitSize / 2;
    this.speedY = Math.random() * settings.fruitSpeed + settings.fruitSpeed;
    this.rotation = 0;
    this.rotationSpeed = (Math.random() - 0.5) * 0.1;
    this.color = this.getRandomColor();
    this.trail = [];
    this.side = side; // 어느 쪽에서 떨어졌는지 기록
  }

  getRandomColor() {
    const colors = ['#FF6B6B', '#4ECDC4', '#45B7D1', '#96CEB4', '#FFEEAD', '#FF9F43', '#10AC84'];
    return colors[Math.floor(Math.random() * colors.length)];
  }

  update() {
    this.y += this.speedY;
    this.speedY += settings.gravity;
    this.rotation += this.rotationSpeed;
    
    // 트레일 효과 업데이트
    this.trail.push({ x: this.x, y: this.y });
    if (this.trail.length > 8) this.trail.shift();
  }

  draw() {
    // 트레일 그리기
    this.trail.forEach((pos, i) => {
      const alpha = i / this.trail.length * 0.4;
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, this.r * 0.8, 0, Math.PI * 2);
      ctx.fillStyle = `${this.color}${Math.floor(alpha * 255).toString(16).padStart(2, '0')}`;
      ctx.fill();
    });

    // 공 그리기
    ctx.save();
    ctx.translate(this.x, this.y);
    ctx.rotate(this.rotation);
    
    // 공의 그림자
    ctx.beginPath();
    ctx.arc(0, this.r * 0.1, this.r * 0.9, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.2)';
    ctx.fill();
    
    // 공의 본체
    ctx.beginPath();
    ctx.arc(0, 0, this.r, 0, Math.PI * 2);
    ctx.fillStyle = this.color;
    ctx.fill();
    
    // 공의 하이라이트
    const gradient = ctx.createRadialGradient(
      -this.r/3, -this.r/3, 0,
      0, 0, this.r
    );
    gradient.addColorStop(0, 'rgba(255, 255, 255, 0.6)');
    gradient.addColorStop(0.7, 'rgba(255, 255, 255, 0.2)');
    gradient.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = gradient;
    ctx.fill();
    
    // 공의 테두리
    ctx.beginPath();
    ctx.arc(0, 0, this.r, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.3)';
    ctx.lineWidth = 2;
    ctx.stroke();
    
    // 좌우 구분 표시
    ctx.fillStyle = this.side === 'left' ? '#FF6B6B' : '#4ECDC4';
    ctx.font = 'bold 16px Arial';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(this.side === 'left' ? 'L' : 'R', 0, 0);
    
    ctx.restore();
  }
}

// ✅ 파티클 클래스
class Particle {
  constructor(x, y, color) {
    this.x = x;
    this.y = y;
    this.color = color;
    this.size = Math.random() * 3 + 2;
    this.speedX = (Math.random() - 0.5) * 8;
    this.speedY = (Math.random() - 0.5) * 8;
    this.alpha = 1;
  }

  update() {
    this.x += this.speedX;
    this.y += this.speedY;
    this.alpha -= 0.02;
    this.speedX *= 0.99;
    this.speedY *= 0.99;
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

let particles = [];

// ✅ 공 생성 (좌우 번갈아가며)
function spawnBall() {
  if (isPlaying && balls.length < settings.maxFruits) {
    // 좌우 번갈아가며 생성
    lastBallSide = lastBallSide === 'left' ? 'right' : 'left';
    balls.push(new Ball(lastBallSide));
  }
}

// ✅ 사이드 런지 자세 감지 함수
function detectSideLunge(poseLandmarks) {
    if (!poseLandmarks) return { isLeftLunge: false, isRightLunge: false };
    
    const leftHip = poseLandmarks[23];
    const rightHip = poseLandmarks[24];
    const leftKnee = poseLandmarks[25];
    const rightKnee = poseLandmarks[26];
    const leftAnkle = poseLandmarks[27];
    const rightAnkle = poseLandmarks[28];
    
    if (!leftHip || !rightHip || !leftKnee || !rightKnee || !leftAnkle || !rightAnkle) {
        return { isLeftLunge: false, isRightLunge: false };
    }
    
    // 무릎 각도 계산
    const leftKneeAngle = calculateAngle(leftHip, leftKnee, leftAnkle);
    const rightKneeAngle = calculateAngle(rightHip, rightKnee, rightAnkle);
    
    // 엉덩이 너비 기준으로 사이드 런지 판정
    const hipWidth = Math.abs(leftHip.x - rightHip.x);
    const normalHipWidth = 0.2; // 정상적인 엉덩이 너비 (정규화된 값)
    
    // 왼쪽 사이드 런지: 왼쪽 무릎이 구부러지고 오른쪽 다리가 뻗어짐
    const isLeftLunge = leftKneeAngle < 120 && rightKneeAngle > 150 && hipWidth > normalHipWidth * 1.3;
    
    // 오른쪽 사이드 런지: 오른쪽 무릎이 구부러지고 왼쪽 다리가 뻗어짐  
    const isRightLunge = rightKneeAngle < 120 && leftKneeAngle > 150 && hipWidth > normalHipWidth * 1.3;
    
    return { isLeftLunge, isRightLunge };
}

// ✅ 충돌 회피 판정 (사이드 런지로 타겟 피하기)
function checkCollision(poseLandmarks) {
    if (!poseLandmarks) return;
    
    const lungeState = detectSideLunge(poseLandmarks);
    
    balls = balls.filter(ball => {
        // 공이 화면 밖으로 나가면 성공 (피했음)
        if (ball.y > canvas.height + ball.r) {
            score += 5; // 피하기 성공 점수
            scoreText.textContent = `점수: ${score}`;
            successfulCuts++;
            totalCuts++;
            return false; // 공 제거
        }
        
        // 공이 플레이어 중앙 영역에 있는지 확인
        const playerCenterX = canvas.width / 2;
        const dangerZone = 100; // 위험 구역 반경
        
        if (Math.abs(ball.x - playerCenterX) < dangerZone && ball.y > canvas.height * 0.6) {
            // 위험 구역에서 사이드 런지를 했는지 확인
            if (ball.x < playerCenterX && lungeState.isRightLunge) {
                // 왼쪽에서 오는 공을 오른쪽 런지로 피함
                score += 10; // 완벽한 회피 보너스
                scoreText.textContent = `점수: ${score}`;
                
                // 파티클 효과 생성
                for (let i = 0; i < 15; i++) {
                    particles.push(new Particle(ball.x, ball.y, '#00FF00'));
                }
                
                successfulCuts++;
                totalCuts++;
                return false; // 공 제거
            } else if (ball.x > playerCenterX && lungeState.isLeftLunge) {
                // 오른쪽에서 오는 공을 왼쪽 런지로 피함
                score += 10; // 완벽한 회피 보너스
                scoreText.textContent = `점수: ${score}`;
                
                // 파티클 효과 생성
                for (let i = 0; i < 15; i++) {
                    particles.push(new Particle(ball.x, ball.y, '#00FF00'));
                }
                
                successfulCuts++;
                totalCuts++;
                return false; // 공 제거
            } else if (!lungeState.isLeftLunge && !lungeState.isRightLunge) {
                // 위험 구역에서 피하지 못함 (실패)
                missedCuts++;
                totalCuts++;
                
                // 실패 파티클 효과
                for (let i = 0; i < 10; i++) {
                    particles.push(new Particle(ball.x, ball.y, '#FF0000'));
                }
                
                return false; // 공 제거
            }
        }
        
        return true; // 공 유지
    });
}

// ✅ 게임 시작
function startGame() {
  isPlaying = true;
  score = 0;
  timeLeft = settings.timeLimit;
  balls = [];
  particles = [];
  lastBallSide = 'right'; // 오른쪽부터 시작
  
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
  if (ballSpawnTimer) clearInterval(ballSpawnTimer);
  if (gameTimer) clearInterval(gameTimer);
  
  // 공 생성 타이머
  ballSpawnTimer = setInterval(spawnBall, settings.fruitSpawnRate);
  
  // 게임 타이머
  gameTimer = setInterval(() => {
    timeLeft--;
    timerText.textContent = "남은 시간: " + timeLeft + "초";
    
    if (timeLeft <= 0) {
      endGame();
    }
  }, 1000);
}

// ✅ 게임 종료
function endGame() {
  isPlaying = false;
  clearInterval(gameTimer);
  clearInterval(ballSpawnTimer);
  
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
    balls = [];
    particles = [];
    lastBallSide = 'right'; // 오른쪽부터 시작
    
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
  selfieMode: true,  // 거울모드 활성화
});

pose.onResults((results) => {
  ctx.save();
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  
  if (isPlaying) {
    // 공 업데이트 및 그리기
    balls = balls.filter(ball => ball.y < canvas.height + ball.r);
    balls.forEach(ball => {
      ball.update();
      ball.draw();
    });
    
    // 파티클 업데이트 및 그리기
    particles = particles.filter(p => p.alpha > 0);
    particles.forEach(particle => {
      particle.update();
      particle.draw();
    });
  }

  if (results.poseLandmarks) {
    checkCollision(results.poseLandmarks);
    
    // 사이드 런지 자세 감지
    const lungeState = detectSideLunge(results.poseLandmarks);
    
    // 하지 랜드마크들
    const landmarks = results.poseLandmarks;
    const legConnections = [
      [23, 25], // 왼쪽 엉덩이 - 왼쪽 무릎
      [24, 26], // 오른쪽 엉덩이 - 오른쪽 무릎
      [25, 27], // 왼쪽 무릎 - 왼쪽 발목
      [26, 28], // 오른쪽 무릎 - 오른쪽 발목
      [27, 29], // 왼쪽 발목 - 왼쪽 발가락
      [28, 30], // 오른쪽 발목 - 오른쪽 발가락
      [27, 31], // 왼쪽 발목 - 왼쪽 발뒤꿈치
      [28, 32], // 오른쪽 발목 - 오른쪽 발뒤꿈치
      [29, 31], // 왼쪽 발가락 - 왼쪽 발뒤꿈치
      [30, 32]  // 오른쪽 발가락 - 오른쪽 발뒤꿈치
    ];
    
    // 사이드 런지 상태에 따른 색상 결정
    let poseColor = "#00fff2"; // 기본 파란색
    if (lungeState.isLeftLunge) {
      poseColor = "#00FF00"; // 왼쪽 런지 - 초록색
    } else if (lungeState.isRightLunge) {
      poseColor = "#FF6B6B"; // 오른쪽 런지 - 빨간색
    }
    
    // 하지 연결선 그리기
    ctx.strokeStyle = poseColor;
    ctx.lineWidth = 3;
    ctx.lineCap = "round";
    
    legConnections.forEach(([startIdx, endIdx]) => {
      const startPoint = landmarks[startIdx];
      const endPoint = landmarks[endIdx];
      
      if (startPoint && endPoint) {
        // 하지 연결선도 왼쪽으로 조정 (오프셋 적용)
        const startX = (startPoint.x * canvas.width) - 120; // 120픽셀 왼쪽으로 이동
        const startY = startPoint.y * canvas.height;
        const endX = (endPoint.x * canvas.width) - 120; // 120픽셀 왼쪽으로 이동
        const endY = endPoint.y * canvas.height;
        
        ctx.beginPath();
        ctx.moveTo(startX, startY);
        ctx.lineTo(endX, endY);
        ctx.stroke();
      }
    });
    
    // 하지 랜드마크 점들 그리기
    const legPoints = [
      { idx: 23, label: "L Hip", color: "#FF6B6B" },    // 왼쪽 엉덩이
      { idx: 24, label: "R Hip", color: "#4ECDC4" },    // 오른쪽 엉덩이
      { idx: 25, label: "L Knee", color: "#45B7D1" },   // 왼쪽 무릎
      { idx: 26, label: "R Knee", color: "#96CEB4" },   // 오른쪽 무릎
      { idx: 27, label: "L Ankle", color: "#FFEEAD" },  // 왼쪽 발목
      { idx: 28, label: "R Ankle", color: "#FF9F43" },  // 오른쪽 발목
      { idx: 29, label: "L Toe", color: "#10AC84" },    // 왼쪽 발가락
      { idx: 30, label: "R Toe", color: "#FF6B6B" },    // 오른쪽 발가락
      { idx: 31, label: "L Heel", color: "#4ECDC4" },   // 왼쪽 발뒤꿈치
      { idx: 32, label: "R Heel", color: "#45B7D1" }    // 오른쪽 발뒤꿈치
    ];
    
    legPoints.forEach(({ idx, label, color }) => {
      const point = landmarks[idx];
      if (point) {
        // 무릎 랜드마크를 왼쪽으로 조정 (오프셋 적용)
        const x = (point.x * canvas.width) - 120; // 120픽셀 왼쪽으로 이동
        const y = point.y * canvas.height;
        
        // 하지 점 그리기
        ctx.beginPath();
        ctx.arc(x, y, 6, 0, Math.PI * 2);
        ctx.fillStyle = color;
        ctx.fill();
        
        // 하지 점 테두리
        ctx.beginPath();
        ctx.arc(x, y, 6, 0, Math.PI * 2);
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 2;
        ctx.stroke();
        
        // 하지 라벨 (작게)
        ctx.fillStyle = color;
        ctx.font = "10px Arial";
        ctx.textAlign = "center";
        ctx.fillText(label, x, y - 12);
      }
    });
    
    // 사이드 런지 상태 메시지 표시
    if (lungeState.isLeftLunge) {
      ctx.fillStyle = "#00FF00";
      ctx.font = "bold 24px Arial";
      ctx.textAlign = "center";
      ctx.fillText("왼쪽 런지! ←", canvas.width / 2, 50);
    } else if (lungeState.isRightLunge) {
      ctx.fillStyle = "#FF6B6B";
      ctx.font = "bold 24px Arial";
      ctx.textAlign = "center";
      ctx.fillText("오른쪽 런지! →", canvas.width / 2, 50);
    } else {
      ctx.fillStyle = "#FFFFFF";
      ctx.font = "bold 20px Arial";
      ctx.textAlign = "center";
      ctx.fillText("사이드 런지로 타겟을 피하세요!", canvas.width / 2, 50);
    }
    
    // 위험 구역 표시
    const playerCenterX = canvas.width / 2;
    const dangerZone = 100;
    ctx.strokeStyle = "rgba(255, 0, 0, 0.3)";
    ctx.lineWidth = 2;
    ctx.setLineDash([10, 10]);
    ctx.strokeRect(playerCenterX - dangerZone, canvas.height * 0.6, dangerZone * 2, canvas.height * 0.4);
    ctx.setLineDash([]);
  }

  ctx.restore();
});

// ✅ 카메라 시작
const camera = new Camera(video, {
  onFrame: async () => await pose.send({ image: video }),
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

