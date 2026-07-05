// 고품질 꽃잎 애니메이션 CSS 추가
const petalAnimationStyle = document.createElement('style');
petalAnimationStyle.textContent = `
  @keyframes petalFloat {
    0%, 100% { 
      transform: translate(-50%, -50%) rotate(360deg) scale(1) translateY(0px);
    }
    25% { 
      transform: translate(-50%, -50%) rotate(362deg) scale(1.02) translateY(-2px);
    }
    50% { 
      transform: translate(-50%, -50%) rotate(358deg) scale(0.98) translateY(-1px);
    }
    75% { 
      transform: translate(-50%, -50%) rotate(361deg) scale(1.01) translateY(-3px);
    }
  }
  
  @keyframes petalGlow {
    0%, 100% { 
      filter: drop-shadow(0 4px 12px rgba(255, 107, 157, 0.3));
    }
    50% { 
      filter: drop-shadow(0 6px 20px rgba(255, 107, 157, 0.5));
    }
  }
  
  .petal:hover {
    animation: petalGlow 1.5s ease-in-out infinite !important;
    transform: translate(-50%, -50%) rotate(360deg) scale(1.1) !important;
  }
`;
document.head.appendChild(petalAnimationStyle);

const video = document.getElementById("video");
const canvas = document.getElementById("canvas");
const ctx = canvas.getContext("2d");

const scoreText = document.getElementById("score");
const timerText = document.getElementById("timer");
const rankEl = document.getElementById("ranking");
const startScreen = document.getElementById("startScreen");
const startBtn = document.getElementById("startBtn");
const showGuideBtn = document.getElementById("showGuideBtn");
const retryBtn = document.getElementById("retryBtn");
const rankingBtn = document.getElementById("rankingBtn");
const guideScreen = document.getElementById("guideScreen");

let score = 0;
let timeLeft = 90;
let isPlaying = false;
let gameTimer;
let isWaitingForBothHands = false; // 양손 감지 대기 상태
let currentGameColor = 'pink'; // 현재 게임 색상 ('pink' 또는 'blue')

// 손 구분 관련 변수
let leftHandX = null;
let rightHandX = null;
let bothHandsDetected = false;
let currentHandType = null; // 'left' 또는 'right'

// 게임 상태 변수 추가
let gameStartTime;
let totalCuts = 0;
let successfulCuts = 0;
let missedCuts = 0;
let gameDifficulty = 'normal';

// 입력 판정 관련 변수 (타겟 제거로 미사용, 향후 재사용 가능)
let showClapFeedback = false;
let clapFeedbackTime = 0;
const ENABLE_VERBOSE_DEBUG = false;

function debugLog(...args) {
  if (ENABLE_VERBOSE_DEBUG) {
    console.log(...args);
  }
}

// 미디어파이프 좌표 오프셋 설정 (필요하면 40~160 등으로 조절)
const MP_OFFSET_X = 0; // X축 오프셋 (픽셀)
const MP_OFFSET_Y = 0;  // Y축 오프셋 (픽셀)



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

function updateStatusText() {
  const roundedScore = Math.round(score);
  if (isMobileViewport()) {
    scoreText.textContent = `${roundedScore}점`;
    timerText.textContent = `${timeLeft}초`;
  } else {
    scoreText.textContent = `점수: ${roundedScore}`;
    timerText.textContent = `남은 시간: ${timeLeft}초`;
  }
}

function getFlowerLayoutMetrics() {
  const container = document.querySelector('.flower-container');
  const width = container?.clientWidth || 560;
  const height = container?.clientHeight || 560;
  const minSide = Math.min(width, height);
  const mobile = isMobileViewport();

  const basePadding = mobile ? 14 : 24;
  const maxByWidth = Math.max(30, Math.floor((width - basePadding * 2) / 5) - 6);
  const baseSize = Math.round(minSide * (mobile ? 0.105 : 0.14));
  const numberSize = Math.max(mobile ? 32 : 42, Math.min(mobile ? 68 : 80, baseSize, maxByWidth));
  const numberFont = Math.max(20, Math.min(36, Math.round(numberSize * 0.45)));
  const touchRadius = Math.max(58, Math.min(108, Math.round(numberSize * 1.38)));
  const petalSize = Math.max(30, Math.round(numberSize * 0.88));
  const radius = Math.max(minSide * 0.24, Math.min(width * 0.40, height * (mobile ? 0.44 : 0.40)));
  const centerY = height * (mobile ? 0.75 : 0.82);
  const edgePadding = Math.max(basePadding, Math.round(numberSize * 0.55));

  return { numberSize, numberFont, touchRadius, petalSize, radius, centerY, edgePadding, width, height };
}

// 캔버스 크기 설정
setCanvasSize();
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
    easy: "꽃잎이 천천히 나타나고 크기가 큽니다. 45초의 여유로운 시간이 주어집니다.",
    normal: "적당한 속도와 크기로 균형잡힌 게임플레이를 제공합니다.",
    hard: "꽃잎이 빠르게 나타나고 크기가 작습니다. 20초 안에 높은 점수에 도전하세요!"
};

// 꽃v2는 이지 난이도로 고정
const currentDifficulty = 'easy';
const settings = difficultySettings[currentDifficulty];

// gameDifficulty 변수 업데이트
gameDifficulty = currentDifficulty;

// 타겟(꽃잎) 관련 코드

// 파티클 관련 코드 제거됨

// 타겟 스폰 제거됨

// 입력 판정 제거됨

// 판정/충돌 로직 제거됨

// ✅ 게임 시작
function startGame() {
  isPlaying = true;
  score = 0;
  timeLeft = settings.timeLimit;
  
  // 게임 통계 초기화
  gameStartTime = Date.now();
  totalCuts = 0;
  successfulCuts = 0;
  missedCuts = 0;
  
  // 랜덤 순서 초기화
  shuffleOrder();
  currentTargetIndex = 0;
  // 터치 순서는 항상 1번부터 시작 (랜덤 배치와 무관)
  currentTargetNumber = 1;
  console.log('🎯 게임 시작 - 터치해야 할 첫 번째 숫자:', currentTargetNumber);
  // 화면 표시 숫자도 같은 랜덤 순서로 재배치
  currentOrder = [...targetOrder];
  renderNumbersByOrder(currentOrder);
  
  console.log('게임 시작 - 랜덤 순서:', targetOrder);
  console.log('첫 번째 타겟:', currentTargetNumber);
  
  // 수술 숨기기
  const centerStamen = document.getElementById('centerStamen');
  if (centerStamen) {
    centerStamen.style.display = 'none';
  }
  
  // 양손 대기 상태 리셋
  isWaitingForBothHands = false;
  
  // 첫 게임은 핑크색으로 시작
  currentGameColor = 'pink';
  
  updateStatusText();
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
    updateStatusText();
    
    if (timeLeft <= 0) {
      console.log('시간이 다 되었습니다. 게임을 종료합니다.');
      endGame();
    }
  }, 1000);

  // 첫 타겟 하이라이트
  setTimeout(() => {
    highlightNextTarget();
  }, 100);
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

// 상세 게임 기록 저장
async function saveDetailedGameRecord(userId, gameData) {
  try {
    const db = firebase.firestore();
    
    // 게임 기록 저장 (fotal 포탈 표시용: users/uid/gameRecords/gameId/records)
    const gameId = 'flower_hand';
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
    // 빨간 점(손끝) 개수 세기
    let redDotCount = 0;
    for (let landmarks of results.multiHandLandmarks) {
      if (landmarks.length > 8) {
        redDotCount++;
      }
    }
    
    // 디버깅: 항상 상태 출력
    debugLog('매 프레임 - isWaitingForBothHands:', isWaitingForBothHands, '빨간 점 개수:', redDotCount, '손 개수:', results.multiHandLandmarks.length);
    
    // 디버깅: 항상 빨간 점 개수 출력
    if (isWaitingForBothHands) {
      debugLog('대기 중 - 빨간 점 개수:', redDotCount, '손 개수:', results.multiHandLandmarks.length);
    }
    
    // 빨간 점이 1개 이상 보이면 수술 생성 (10개 완성 후) - 조건 완화
    if (isWaitingForBothHands && redDotCount >= 1) {
      debugLog('빨간 점 2개 감지됨! 수술 생성 중...');
      debugLog('현재 빨간 점 개수:', redDotCount);
      
      // 수술 표시
      const centerStamen = document.getElementById('centerStamen');
      if (centerStamen) {
        centerStamen.style.display = 'flex';
        centerStamen.style.position = 'absolute';
        centerStamen.style.top = '50%';
        centerStamen.style.left = '50%';
        centerStamen.style.transform = 'translate(-50%, -50%)';
        centerStamen.style.zIndex = '10';
        centerStamen.style.width = '80px';
        centerStamen.style.height = '80px';
        centerStamen.style.borderRadius = '50%';
        centerStamen.style.background = 'linear-gradient(45deg, #ffd700, #ffed4e)';
        centerStamen.style.alignItems = 'center';
        centerStamen.style.justifyContent = 'center';
        centerStamen.style.fontSize = '2em';
        debugLog('수술 표시 완료');
      } else {
        debugLog('수술 요소를 찾을 수 없음');
      }
      
      // 꽃잎 휘날리기 효과
      createFlowerPetalEffect();
      
      // 상태 리셋
      isWaitingForBothHands = false;
      currentTargetNumber = 1;
      debugLog('꽃 완성! 🎉');
    }
    
    for (let i = 0; i < results.multiHandLandmarks.length; i++) {
      const landmarks = results.multiHandLandmarks[i];
      
      // 손 구분 (오른손 빨간색, 왼손 파란색)
      let handColor = "#00fff2";
      let isRightHand = false;
      
      if (results.multiHandedness && results.multiHandedness[i]) {
        const handedness = results.multiHandedness[i].label;
        if (handedness === "Right") {
          handColor = "#FF69B4"; // 분홍색 (오른손)
          isRightHand = true;
        } else if (handedness === "Left") {
          handColor = "#87CEEB"; // 하늘색 (왼손)
          isRightHand = false;
        }
      } else {
        // handedness 정보가 없을 경우 순서로 구분
        if (i === 0) {
          handColor = "#FF69B4"; // 첫 번째 손 - 분홍색 (보통 오른손)
          isRightHand = true;
        } else {
          handColor = "#87CEEB"; // 두 번째 손 - 하늘색 (보통 왼손)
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
      
      // 손가락 끝(인덱스)으로 숫자 터치 감지 (양손 대기 중이 아닐 때만)
      if (offsetLandmarks.length > 8 && !isWaitingForBothHands) {
        const indexFinger = offsetLandmarks[8]; // 인덱스 손가락 끝
        
        // 손가락(인덱스) 시각화 (캔버스 좌표)
        const fingerCanvasX = indexFinger.x * canvas.width;
        const fingerCanvasY = indexFinger.y * canvas.height;

        if (SHOW_HITBOX) {
          // 손가락 원
          ctx.fillStyle = handColor;
          ctx.beginPath();
          ctx.arc(fingerCanvasX, fingerCanvasY, 12, 0, Math.PI * 2);
          ctx.fill();

          // 손가락 히트박스(노란색)
          ctx.strokeStyle = 'rgba(255, 255, 0, 0.6)';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(fingerCanvasX, fingerCanvasY, 120, 0, Math.PI * 2);
          ctx.stroke();
        }

        // 터치 판정 (뷰포트 좌표계로 통일)
        checkNumberTouch({ x: indexFinger.x, y: indexFinger.y }, isRightHand);
      }
    }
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

// 게임 시작 화면에서 가이드 보기 버튼
if (showGuideBtn) {
  showGuideBtn.onclick = () => {
    showGuide();
  };
}

// 가이드 시작 버튼 이벤트 리스너
if (startBtn) {
  startBtn.onclick = () => {
    hideGuide();
    // 가이드에서 게임 시작 버튼을 눌렀을 때 바로 게임 시작
    showDifficultyDescription();
    startGame();
  };
}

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



// =============================
// 중앙 꽃 주위에 1~8 숫자 원형 배치 + 좌표 고정 관리
// =============================
(function(){})();

// 고정 좌표(컨테이너 좌표계) 관리
let circlePositions = []; // [{x,y}] length 8
// 수동 좌표 오버라이드 (컨테이너 좌표계 기준). 필요 시 값 채워 사용.
// 예) 2번 고정: { 2: { x: 300, y: 150 } }
const manualPositions = {};
let lastTouchTimeMs = 0;  // 다중 판정 방지용
let currentOrder = [1,2,3,4,5,6,7,8,9,10]; // 화면에 배치된 숫자 순서(좌표 슬롯 1→10에 배치된 라벨)

function computeCirclePositions() {
  const container = document.querySelector('.flower-container');
  const centerEl = document.getElementById('centerStamen');
  if (!container || !centerEl) return;

  const { width: containerWidth, height: containerHeight, radius, centerY, edgePadding, numberSize } = getFlowerLayoutMetrics();
  const centerX = containerWidth / 2;

  circlePositions = [];

  // 1~10번 반원 형태로 배치 (원래 방식 유지)
  for (let i = 1; i <= 10; i++) {
    const angle = Math.PI - (i - 1) * (Math.PI / 9);
    const rawX = centerX + radius * Math.cos(angle);
    const rawY = centerY - Math.abs(radius * Math.sin(angle));
    const x = Math.max(edgePadding, Math.min(containerWidth - edgePadding, rawX));
    const y = Math.max(edgePadding, Math.min(containerHeight - edgePadding, rawY));
    circlePositions.push({ x, y });
  }

  // 수동 좌표가 있으면 덮어쓰기
  Object.keys(manualPositions).forEach((k) => {
    const idx = parseInt(k, 10) - 1;
    const pos = manualPositions[k];
    if (idx >= 0 && idx < 10 && pos && typeof pos.x === 'number' && typeof pos.y === 'number') {
      circlePositions[idx] = { x: pos.x, y: pos.y };
    }
  });
}

// 콘솔에서 실시간 조정용 헬퍼 (예: setTargetPosition(2, 320, 160))
window.setTargetPosition = function(targetNumber, x, y) {
  try {
    if (typeof targetNumber !== 'number') targetNumber = parseInt(targetNumber, 10);
    if (targetNumber < 1 || targetNumber > 10) return;
    manualPositions[targetNumber] = { x, y };
    // 내부 좌표 갱신 및 DOM 재배치
    computeCirclePositions();
    const container = document.querySelector('.flower-container');
    if (!container) return;
    const el = container.querySelector(`[data-circle-number="${targetNumber}"]`);
    if (el) {
      el.style.left = x + 'px';
      el.style.top = y + 'px';
    }
  } catch (e) { console.warn('좌표 설정 오류', e); }
};
function renderNumbersByOrder(order) {
  const container = document.querySelector('.flower-container');
  if (!container) return;
  
  // order가 없으면 currentOrder 사용
  if (!order) {
    order = currentOrder || [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  }
  
  console.log('🎨 숫자 렌더링 시작 - 랜덤 순서:', order);
  
  // 기본 좌표 계산 (슬롯 좌표)
  computeCirclePositions();
  // 라벨별 좌표로 재매핑: labelPositions[label-1] = slotPosition[i-1]
  const labelPositions = new Array(10);
  for (let i = 1; i <= 10; i++) {
    const label = order[i - 1];
    labelPositions[label - 1] = circlePositions[i - 1];
  }
  // 전역 좌표를 라벨 기준으로 교체
  circlePositions = labelPositions;

  // 기존 숫자 제거 후 재생성
  container.querySelectorAll('.number-circle, [data-circle-number]').forEach(el => el.remove());
  for (let label = 1; label <= 10; label++) {
    const pos = circlePositions[label - 1];
    const { numberSize, numberFont } = getFlowerLayoutMetrics();
    const el = document.createElement('div');
    el.className = 'number-circle';
    el.setAttribute('data-circle-number', String(label));
    el.textContent = String(label);
    el.style.position = 'absolute';
    el.style.width = numberSize + 'px';
    el.style.height = numberSize + 'px';
    el.style.borderRadius = '50%';
    el.style.display = 'flex';
    el.style.alignItems = 'center';
    el.style.justifyContent = 'center';
    el.style.fontSize = numberFont + 'px';
    el.style.fontWeight = 'bold';
    el.style.color = '#1a1a2e';
    el.style.background = 'linear-gradient(45deg, #ffed4e, #ffd700)';
    el.style.boxShadow = '0 0 20px rgba(255, 237, 78, 0.6), inset 0 0 8px rgba(0,0,0,0.2)';
    el.style.textShadow = '0 1px 0 rgba(255,255,255,0.6)';
    el.style.transform = 'translate(-50%, -50%)';
    el.style.left = pos.x + 'px';
    el.style.top = pos.y + 'px';
    el.style.zIndex = '5';
    el.style.userSelect = 'none';
    el.style.pointerEvents = 'auto';
    el.style.cursor = 'pointer';
    container.appendChild(el);
  }
  
  console.log('✅ 숫자 렌더링 완료 - 첫 번째 타겟:', currentTargetNumber);
}

(function placeCircleNumbersAroundCenter() {
  try {
    const container = document.querySelector('.flower-container');
    const centerEl = document.getElementById('centerStamen');
    if (!container || !centerEl) return;
    // 최초 랜덤 순서로 렌더링
    shuffleOrder();
    currentOrder = [...targetOrder];
    currentTargetNumber = 1;
    currentTargetIndex = 0;
    renderNumbersByOrder(currentOrder);
    
  // 첫 번째 숫자 하이라이트 (랜덤 순서의 첫 번째)
  setTimeout(() => {
    highlightNextTarget();
  }, 100);
    
    // 창 크기 변화 시 좌표 재계산 및 재배치
    window.addEventListener('resize', () => {
      setCanvasSize();
      renderNumbersByOrder(currentOrder);
      updateStatusText();
    });

    window.addEventListener('orientationchange', () => {
      setTimeout(() => {
        setCanvasSize();
        renderNumbersByOrder(currentOrder);
        updateStatusText();
      }, 120);
    });
    
  } catch (e) {
    console.warn('원형 숫자 배치 중 오류:', e);
  }
})();

window.addEventListener('resize', () => {
  if (cameraRestartTimer) clearTimeout(cameraRestartTimer);
  cameraRestartTimer = setTimeout(() => {
    startCamera();
  }, 220);
});

if (window.visualViewport) {
  window.visualViewport.addEventListener('resize', () => {
    setCanvasSize();
    renderNumbersByOrder(currentOrder);
    updateStatusText();
  });
}

// 현재 터치해야 할 숫자 (1부터 시작)
let currentTargetNumber = 1;
// 랜덤 순서 관리
let targetOrder = [1,2,3,4,5,6,7,8,9,10];
let currentTargetIndex = 0;

function shuffleOrder() {
  // 1~10 숫자를 랜덤하게 섞어서 배치
  const numbers = [1,2,3,4,5,6,7,8,9,10];
  
  // Fisher-Yates 셔플 알고리즘
  for (let i = numbers.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [numbers[i], numbers[j]] = [numbers[j], numbers[i]];
  }
  
  targetOrder = numbers;
  console.log('새로운 랜덤 순서:', targetOrder);
}
// 손 좌표 좌우 반전 적용 여부 (비디오는 미러지만 좌표는 비미러일 때 사용)
const MIRROR_INPUT_X = true;
const SHOW_HITBOX = false; // 디버그 히트박스 표시 여부

// 손가락으로 숫자 터치 감지 함수
function checkNumberTouch(fingerPosition, isRightHand) {
  try {
    const numbers = document.querySelectorAll('[data-circle-number]');
    const container = document.querySelector('.flower-container');
    if (!container || numbers.length === 0) return;

    const containerRect = container.getBoundingClientRect();
    const canvasRect = canvas.getBoundingClientRect();
    
    // 손가락 정규좌표(0~1) → 캔버스 px → 뷰포트 px (미러 반영)
    const fingerCanvasX = fingerPosition.x * canvas.width;
    const fingerCanvasY = fingerPosition.y * canvas.height;
    const fingerViewportX = canvasRect.left + (MIRROR_INPUT_X ? (canvas.width - fingerCanvasX) : fingerCanvasX);
    const fingerViewportY = canvasRect.top + fingerCanvasY;


    // 디버깅: 콘솔에 손가락 위치 출력
    debugLog('손가락 위치(viewport):', {
      fingerViewportX, fingerViewportY, currentTarget: currentTargetNumber,
      canvasRect: { left: canvasRect.left, top: canvasRect.top, width: canvasRect.width, height: canvasRect.height }
    });

    numbers.forEach(numberEl => {
      const petalNumber = parseInt(numberEl.getAttribute('data-circle-number'));
      if (!petalNumber) return;

      // 타겟 DOM 중심 (뷰포트 기준)
      const numberRect = numberEl.getBoundingClientRect();
      const targetViewportX = numberRect.left + numberRect.width / 2;
      const targetViewportY = numberRect.top + numberRect.height / 2;

      // 거리 계산 (뷰포트 좌표계)
      const distance = Math.hypot(fingerViewportX - targetViewportX, fingerViewportY - targetViewportY);
      
      // 프레임 당 1회 판정 + 짧은 쿨다운
      const now = Date.now();
      const canJudge = (now - lastTouchTimeMs) > 150; // 150ms 쿨다운
      
      // 디버깅: 현재 타겟과 가까운 숫자만 출력 (콘솔 스팸 방지)
      if (petalNumber === currentTargetNumber || distance < 300) {
        debugLog(`🎯 ${petalNumber}번 숫자:`, {
          거리: Math.round(distance) + 'px',
          타겟: currentTargetNumber,
          랜덤순서: targetOrder,
          현재인덱스: currentTargetIndex,
          터치됨: numberEl.classList.contains('touched'),
          finger: [Math.round(fingerViewportX), Math.round(fingerViewportY)],
          target: [Math.round(targetViewportX), Math.round(targetViewportY)],
          히트박스범위: distance < getFlowerLayoutMetrics().touchRadius ? '✅ 범위내' : '❌ 범위밖'
        });
      }
      
      // 꽃잎 히트박스 시각화 (현재 타겟만) - 캔버스 좌표로 변환 후 그림
      if (petalNumber === currentTargetNumber && SHOW_HITBOX) {
        const relX = targetViewportX - canvasRect.left;
        const relY = targetViewportY - canvasRect.top;
        const canvasX = MIRROR_INPUT_X ? (canvas.width - relX) : relX;
        const canvasY = relY;
        
        ctx.strokeStyle = 'rgba(255, 0, 0, 0.7)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(canvasX, canvasY, getFlowerLayoutMetrics().touchRadius, 0, 2 * Math.PI);
        ctx.stroke();
        
        ctx.fillStyle = 'rgba(255, 0, 0, 0.8)';
        ctx.beginPath();
        ctx.arc(canvasX, canvasY, 5, 0, 2 * Math.PI);
        ctx.fill();
      }
      
      // 현재 타겟만 판정 (랜덤 순서의 현재 타겟)
      debugLog(`🔍 터치 감지 - 터치한 숫자: ${petalNumber}, 현재 타겟: ${currentTargetNumber}, 랜덤 순서: ${targetOrder}`);
      if (petalNumber === currentTargetNumber && canJudge && distance < getFlowerLayoutMetrics().touchRadius && !numberEl.classList.contains('touched')) {
        // 손 구분에 따른 터치 제한 (예: 홀수는 오른손, 짝수는 왼손)
        const shouldUseRightHand = (petalNumber % 2 === 1); // 1,3,5,7,9는 오른손, 2,4,6,8,10은 왼손
        const isCorrectHand = (shouldUseRightHand && isRightHand) || (!shouldUseRightHand && !isRightHand);
        
        if (isCorrectHand) {
          console.log(`터치 성공! 숫자 ${petalNumber} (${isRightHand ? '오른손' : '왼손'}) -> 다음 타겟 찾는 중...`);
          
          // 핑 사운드 재생
          playPingSound();
          
          numberEl.classList.add('touched');
          createPetalAtPosition(numberEl, petalNumber);
          removeNumber(numberEl);
          lastTouchTimeMs = now;
          
          // 점수 증가
          score += 10 * settings.scoreMultiplier;
          updateStatusText();
          
          // 다음 숫자로 (1→2→3→4→5→6→7→8→9→10 순서)
          currentTargetNumber = Math.min(currentTargetNumber + 1, 10);
          console.log(`다음 타겟: ${currentTargetNumber}`);
          
          // 10번 터치 완료 시 수술 생성
          if (petalNumber === 10) {
            console.log('10번 터치 완료! 수술 생성 + 꽃잎 터날리기');
            isWaitingForBothHands = true; // 양손 대기 상태로 전환
            const centerStamen = document.getElementById('centerStamen');
            if (centerStamen) {
              centerStamen.style.display = 'flex';
              console.log('수술 표시 완료');
            }
            createFlowerPetalEffect();
            return; // 더 이상 터치 감지 안함
          }
          
          if (currentTargetNumber > 10) {
            // 모든 숫자 완성
            console.log('모든 숫자 완성! 수술 생성 + 꽃잎 터날리기');
            const centerStamen = document.getElementById('centerStamen');
            if (centerStamen) {
              centerStamen.style.display = 'flex';
              console.log('수술 표시 완료');
            }
            createFlowerPetalEffect();
            return; // 더 이상 터치 감지 안함
          }
          
          highlightNextTarget();
        } else {
          console.log(`잘못된 손! 숫자 ${petalNumber}는 ${shouldUseRightHand ? '오른손' : '왼손'}으로 터치해야 합니다. 현재: ${isRightHand ? '오른손' : '왼손'}`);
        }
      }
    });
  } catch (e) {
    console.warn('손가락 터치 감지 중 오류:', e);
  }
}


// 다음 타겟 숫자 하이라이트
function highlightNextTarget() {
  try {
    console.log('🎯 하이라이트 시작 - 현재 타겟:', currentTargetNumber, '랜덤 순서:', targetOrder);
    console.log('🎯 하이라이트할 요소 찾기:', `[data-circle-number="${currentTargetNumber}"]`);
    
    // 모든 숫자의 하이라이트 제거
    const allNumbers = document.querySelectorAll('[data-circle-number]');
    allNumbers.forEach(el => {
      el.style.boxShadow = '0 0 20px rgba(255, 237, 78, 0.6), inset 0 0 8px rgba(0,0,0,0.2)';
      el.style.border = 'none';
    });

    // 현재 타겟 숫자만 하이라이트 (손 구분에 따라)
    const targetEl = document.querySelector(`[data-circle-number="${currentTargetNumber}"]`);
    if (targetEl) {
      const shouldUseRightHand = (currentTargetNumber % 2 === 1);
      
      if (shouldUseRightHand) {
        // 오른손용 - 분홍색
        targetEl.style.boxShadow = '0 0 30px rgba(255, 105, 180, 0.9), inset 0 0 8px rgba(0,0,0,0.2)';
        targetEl.style.border = '3px solid #FF69B4';
        targetEl.style.background = 'linear-gradient(45deg, #ff69b4, #ffb3d9)';
      } else {
        // 왼손용 - 하늘색
        targetEl.style.boxShadow = '0 0 30px rgba(135, 206, 235, 0.9), inset 0 0 8px rgba(0,0,0,0.2)';
        targetEl.style.border = '3px solid #87CEEB';
        targetEl.style.background = 'linear-gradient(45deg, #87ceeb, #b3e5fc)';
      }
      targetEl.style.transform = 'translate(-50%, -50%) scale(1.1)';
      console.log('✅ 타겟 하이라이트 완료:', currentTargetNumber);
    } else {
      console.log('❌ 타겟 요소를 찾을 수 없음:', currentTargetNumber);
    }
  } catch (e) {
    console.warn('타겟 하이라이트 중 오류:', e);
  }
}

// 숫자 제거 함수 (페이드아웃 애니메이션)
function removeNumber(numberEl) {
  numberEl.style.transition = 'all 0.5s ease';
  numberEl.style.opacity = '0';
  numberEl.style.transform = 'translate(-50%, -50%) scale(0)';
  
  setTimeout(() => {
    if (numberEl.parentNode) {
      numberEl.parentNode.removeChild(numberEl);
    }
  }, 500);
}

// 해당 위치에 꽃잎 생성 함수
function createPetalAtPosition(numberEl, petalNumber) {
  try {
    const container = document.querySelector('.flower-container');
    if (!container) return;
    const { petalSize, numberFont } = getFlowerLayoutMetrics();

    // 숫자 위치 가져오기
    const rect = numberEl.getBoundingClientRect();
    const containerRect = container.getBoundingClientRect();
    
    const x = rect.left - containerRect.left + rect.width / 2;
    const y = rect.top - containerRect.top + rect.height / 2;

    // 꽃잎 요소 생성
    const petal = document.createElement('div');
    petal.className = 'petal';
    petal.setAttribute('data-petal-number', petalNumber);
    
    // 고품질 꽃잎 스타일
    petal.style.position = 'absolute';
    petal.style.width = petalSize + 'px';
    petal.style.height = petalSize + 'px';
    petal.style.borderRadius = '50% 0 50% 0';
    petal.style.background = `
      radial-gradient(ellipse at 30% 30%, rgba(255, 255, 255, 0.8) 0%, transparent 50%),
      linear-gradient(135deg, #ff6b9d 0%, #ff8a80 25%, #ffab91 50%, #ffcc80 75%, #fff59d 100%)
    `;
    petal.style.boxShadow = `
      0 8px 32px rgba(255, 107, 157, 0.4),
      inset 0 2px 8px rgba(255, 255, 255, 0.3),
      inset 0 -2px 8px rgba(255, 107, 157, 0.2)
    `;
    petal.style.border = '2px solid rgba(255, 255, 255, 0.3)';
    petal.style.cursor = 'pointer';
    petal.style.transition = 'all 0.6s cubic-bezier(0.34, 1.56, 0.64, 1)';
    petal.style.display = 'flex';
    petal.style.alignItems = 'center';
    petal.style.justifyContent = 'center';
    petal.style.fontSize = Math.max(20, numberFont - 1) + 'px';
    petal.style.color = 'rgba(255, 255, 255, 0.9)';
    petal.style.textShadow = '2px 2px 8px rgba(0,0,0,0.3), 0 0 20px rgba(255,255,255,0.5)';
    petal.style.transform = 'translate(-50%, -50%) rotate(0deg)';
    petal.style.left = x + 'px';
    petal.style.top = y + 'px';
    petal.style.zIndex = '6';
    petal.style.userSelect = 'none';
    petal.style.opacity = '0';
    petal.style.scale = '0';
    petal.style.filter = 'drop-shadow(0 4px 12px rgba(255, 107, 157, 0.3))';

    // 꽃잎 번호 표시
    const numberSpan = document.createElement('span');
    numberSpan.className = 'petal-number';
    numberSpan.textContent = ''; // 꽃잎에도 숫자 표시 안함
    numberSpan.style.fontSize = Math.max(16, Math.round(numberFont * 0.8)) + 'px';
    numberSpan.style.fontWeight = 'bold';
    numberSpan.style.color = '#fff';
    numberSpan.style.textShadow = '2px 2px 4px rgba(0,0,0,0.8)';
    numberSpan.style.transition = 'all 0.3s ease';
    
    petal.appendChild(numberSpan);
    container.appendChild(petal);

    // 자연스러운 등장 애니메이션
    setTimeout(() => {
      petal.style.transition = 'all 0.6s cubic-bezier(0.34, 1.56, 0.64, 1)';
      petal.style.opacity = '1';
      petal.style.scale = '1';
      petal.style.transform = 'translate(-50%, -50%) rotate(360deg) scale(1.05)';
    }, 50);
    
    // 미세한 흔들림 애니메이션 추가
    setTimeout(() => {
      petal.style.transform = 'translate(-50%, -50%) rotate(360deg) scale(1)';
      petal.style.animation = 'petalFloat 3s ease-in-out infinite';
    }, 650);

    // 완성된 꽃잎으로 표시
    setTimeout(() => {
      petal.classList.add('completed');
      petal.style.background = 'linear-gradient(45deg, #4ecdc4, #44a08d)';
      petal.style.transform = 'translate(-50%, -50%) scale(1.1)';
      petal.style.boxShadow = '0 0 20px rgba(78, 205, 196, 0.5)';
    }, 700);

  } catch (e) {
    console.warn('꽃잎 생성 중 오류:', e);
  }
}

// 꽃잎 휘날리기 효과 함수
function createFlowerPetalEffect() {
  try {
    debugLog('꽃잎 휘날리기 함수 시작');
    
    // 샤랄라 요술봉 사운드 재생
    playMagicWandSound();
    
    const container = document.querySelector('.flower-container');
    if (!container) {
      debugLog('컨테이너를 찾을 수 없음');
      return;
    }
    debugLog('컨테이너 찾음:', container);

    const firstWaveCount = isMobileViewport() ? 40 : 100;
    const secondWaveCount = isMobileViewport() ? 20 : 50;
    const thirdWaveCount = isMobileViewport() ? 12 : 30;

    // 100개의 꽃잎 파티클 생성 (더 많이!)
    for (let i = 0; i < firstWaveCount; i++) {
      const petal = document.createElement('div');
      petal.style.position = 'absolute';
      
      // 다양한 크기의 꽃잎
      const sizes = [20, 25, 30, 35, 40];
      const size = sizes[Math.floor(Math.random() * sizes.length)];
      petal.style.width = size + 'px';
      petal.style.height = size + 'px';
      petal.style.borderRadius = '50% 0';
      
      // 더 다양한 색상과 그라데이션
      const colorSets = [
        { bg: 'linear-gradient(45deg, #ff6b6b, #ff8e8e)', shadow: 'rgba(255, 107, 107, 0.8)' },
        { bg: 'linear-gradient(45deg, #ffa502, #ffb84d)', shadow: 'rgba(255, 165, 2, 0.8)' },
        { bg: 'linear-gradient(45deg, #ff6348, #ff7a66)', shadow: 'rgba(255, 99, 72, 0.8)' },
        { bg: 'linear-gradient(45deg, #ff4757, #ff6b6b)', shadow: 'rgba(255, 71, 87, 0.8)' },
        { bg: 'linear-gradient(45deg, #ff3838, #ff5252)', shadow: 'rgba(255, 56, 56, 0.8)' },
        { bg: 'linear-gradient(45deg, #ff9ff3, #ffb3f5)', shadow: 'rgba(255, 159, 243, 0.8)' },
        { bg: 'linear-gradient(45deg, #f368e0, #f57ce0)', shadow: 'rgba(243, 104, 224, 0.8)' },
        { bg: 'linear-gradient(45deg, #ff6b9d, #ff8bb3)', shadow: 'rgba(255, 107, 157, 0.8)' },
        { bg: 'linear-gradient(45deg, #ffd700, #ffed4e)', shadow: 'rgba(255, 215, 0, 0.8)' },
        { bg: 'linear-gradient(45deg, #ff69b4, #ff85c0)', shadow: 'rgba(255, 105, 180, 0.8)' }
      ];
      const colorSet = colorSets[Math.floor(Math.random() * colorSets.length)];
      petal.style.background = colorSet.bg;
      petal.style.border = '2px solid rgba(255, 255, 255, 0.4)';
      petal.style.pointerEvents = 'none';
      petal.style.zIndex = '9999';
      petal.style.boxShadow = `0 4px 20px ${colorSet.shadow}`;
      
      // 중앙에서 시작
      const centerX = container.clientWidth / 2;
      const centerY = container.clientHeight / 2;
      petal.style.left = centerX + 'px';
      petal.style.top = centerY + 'px';
      petal.style.transform = 'translate(-50%, -50%)';
      petal.style.opacity = '1';
      
      container.appendChild(petal);
      debugLog(`꽃잎 ${i+1} 생성됨 - 위치: (${centerX}, ${centerY})`);
      
      // 더 복잡한 애니메이션 패턴
      const angle = Math.random() * 2 * Math.PI;
      const distance = 300 + Math.random() * 500; // 더 멀리
      const duration = 4000 + Math.random() * 3000; // 4-7초로 더 오래
      const rotationSpeed = 720 + Math.random() * 1440; // 더 많이 회전
      
      // 즉시 보이도록 강제 설정
      setTimeout(() => {
        petal.style.opacity = '1';
        petal.style.transform = 'translate(-50%, -50%) scale(1)';
      }, 10);
      
      // 더 복잡한 애니메이션 (중간에 방향 변경)
      petal.animate([
        { 
          transform: 'translate(-50%, -50%) rotate(0deg) scale(1)',
          opacity: 1
        },
        { 
          transform: `translate(-50%, -50%) translate(${Math.cos(angle) * distance * 0.3}px, ${Math.sin(angle) * distance * 0.3}px) rotate(${rotationSpeed * 0.3}deg) scale(1.2)`,
          opacity: 0.8
        },
        { 
          transform: `translate(-50%, -50%) translate(${Math.cos(angle) * distance}px, ${Math.sin(angle) * distance}px) rotate(${rotationSpeed}deg) scale(0.1)`,
          opacity: 0
        }
      ], {
        duration: duration,
        easing: 'cubic-bezier(0.25, 0.46, 0.45, 0.94)'
      }).onfinish = () => {
        if (petal.parentNode) {
          petal.parentNode.removeChild(petal);
        }
      };
    }
    
    // 1.5초 후에 추가로 50개 더 생성 (지속적인 효과)
    setTimeout(() => {
      for (let i = 0; i < secondWaveCount; i++) {
        const petal = document.createElement('div');
        petal.style.position = 'absolute';
        
        // 작은 크기의 꽃잎들
        const sizes = [15, 18, 22, 25];
        const size = sizes[Math.floor(Math.random() * sizes.length)];
        petal.style.width = size + 'px';
        petal.style.height = size + 'px';
        petal.style.borderRadius = '50% 0';
        
        // 더 밝고 화려한 색상
        const brightColors = [
          { bg: 'linear-gradient(45deg, #ff1493, #ff69b4)', shadow: 'rgba(255, 20, 147, 0.9)' },
          { bg: 'linear-gradient(45deg, #00ff7f, #7fff00)', shadow: 'rgba(0, 255, 127, 0.9)' },
          { bg: 'linear-gradient(45deg, #1e90ff, #87ceeb)', shadow: 'rgba(30, 144, 255, 0.9)' },
          { bg: 'linear-gradient(45deg, #ffd700, #ffff00)', shadow: 'rgba(255, 215, 0, 0.9)' },
          { bg: 'linear-gradient(45deg, #ff4500, #ff6347)', shadow: 'rgba(255, 69, 0, 0.9)' },
          { bg: 'linear-gradient(45deg, #da70d6, #ee82ee)', shadow: 'rgba(218, 112, 214, 0.9)' },
          { bg: 'linear-gradient(45deg, #00ced1, #40e0d0)', shadow: 'rgba(0, 206, 209, 0.9)' },
          { bg: 'linear-gradient(45deg, #ff8c00, #ffa500)', shadow: 'rgba(255, 140, 0, 0.9)' }
        ];
        const colorSet = brightColors[Math.floor(Math.random() * brightColors.length)];
        petal.style.background = colorSet.bg;
        petal.style.border = '2px solid rgba(255, 255, 255, 0.6)';
        petal.style.pointerEvents = 'none';
        petal.style.zIndex = '9999';
        petal.style.boxShadow = `0 3px 15px ${colorSet.shadow}`;
        
        const centerX = container.clientWidth / 2;
        const centerY = container.clientHeight / 2;
        petal.style.left = centerX + 'px';
        petal.style.top = centerY + 'px';
        petal.style.transform = 'translate(-50%, -50%)';
        petal.style.opacity = '1';
        
        container.appendChild(petal);
        
        // 나선형 애니메이션
        const angle = Math.random() * 2 * Math.PI;
        const distance = 200 + Math.random() * 400;
        const duration = 3000 + Math.random() * 2000;
        const spiralTurns = 3 + Math.random() * 4; // 3-7바퀴 나선
        
        setTimeout(() => {
          petal.style.opacity = '1';
          petal.style.transform = 'translate(-50%, -50%) scale(1)';
        }, 10);
        
        // 나선형 애니메이션 (여러 단계)
        petal.animate([
          { 
            transform: 'translate(-50%, -50%) rotate(0deg) scale(1)',
            opacity: 1
          },
          { 
            transform: `translate(-50%, -50%) translate(${Math.cos(angle) * distance * 0.2}px, ${Math.sin(angle) * distance * 0.2}px) rotate(${spiralTurns * 180}deg) scale(1.3)`,
            opacity: 0.9
          },
          { 
            transform: `translate(-50%, -50%) translate(${Math.cos(angle) * distance * 0.6}px, ${Math.sin(angle) * distance * 0.6}px) rotate(${spiralTurns * 360}deg) scale(0.8)`,
            opacity: 0.7
          },
          { 
            transform: `translate(-50%, -50%) translate(${Math.cos(angle) * distance}px, ${Math.sin(angle) * distance}px) rotate(${spiralTurns * 720}deg) scale(0.1)`,
            opacity: 0
          }
        ], {
          duration: duration,
          easing: 'cubic-bezier(0.25, 0.46, 0.45, 0.94)'
        }).onfinish = () => {
          if (petal.parentNode) {
            petal.parentNode.removeChild(petal);
          }
        };
      }
    }, 1500);
    
    // 3초 후에 마지막 웨이브 (별 모양 꽃잎들)
    setTimeout(() => {
      for (let i = 0; i < thirdWaveCount; i++) {
        const star = document.createElement('div');
        star.style.position = 'absolute';
        star.style.width = '30px';
        star.style.height = '30px';
        star.style.background = 'linear-gradient(45deg, #ffff00, #ffd700)';
        star.style.clipPath = 'polygon(50% 0%, 61% 35%, 98% 35%, 68% 57%, 79% 91%, 50% 70%, 21% 91%, 32% 57%, 2% 35%, 39% 35%)';
        star.style.pointerEvents = 'none';
        star.style.zIndex = '9999';
        star.style.boxShadow = '0 0 20px rgba(255, 255, 0, 0.8)';
        
        const centerX = container.clientWidth / 2;
        const centerY = container.clientHeight / 2;
        star.style.left = centerX + 'px';
        star.style.top = centerY + 'px';
        star.style.transform = 'translate(-50%, -50%)';
        star.style.opacity = '1';
        
        container.appendChild(star);
        
        const angle = Math.random() * 2 * Math.PI;
        const distance = 400 + Math.random() * 300;
        const duration = 2000 + Math.random() * 1000;
        
        setTimeout(() => {
          star.style.opacity = '1';
          star.style.transform = 'translate(-50%, -50%) scale(1)';
        }, 10);
        
        star.animate([
          { 
            transform: 'translate(-50%, -50%) rotate(0deg) scale(1)',
            opacity: 1
          },
          { 
            transform: `translate(-50%, -50%) translate(${Math.cos(angle) * distance}px, ${Math.sin(angle) * distance}px) rotate(1440deg) scale(0)`,
            opacity: 0
          }
        ], {
          duration: duration,
          easing: 'cubic-bezier(0.25, 0.46, 0.45, 0.94)'
        }).onfinish = () => {
          if (star.parentNode) {
            star.parentNode.removeChild(star);
          }
        };
      }
    }, 3000);
    
    // 10초 후에 게임 리셋 (꽃잎 효과 완료 후)
    // 첫 번째 웨이브: 4-7초, 두 번째 웨이브: 3-5초 (1.5초 후 시작), 세 번째 웨이브: 2-3초 (3초 후 시작)
    // 최대 8초 + 여유시간 2초 = 10초
    setTimeout(() => {
      console.log('꽃잎 효과 완료! 게임 리셋 시작');
      resetGame();
    }, 10000);
    console.log('꽃잎 휘날리기 완료');
  } catch (e) {
    console.warn('꽃잎 휘날리기 효과 중 오류:', e);
  }
}

// 샤랄라 요술봉 사운드 재생 함수
function playMagicWandSound() {
  try {
    const audio = new Audio('../mp3/샤랄라 요술봉 효과음.mp3');
    audio.volume = 0.7; // 볼륨 조절 (0.0 ~ 1.0)
    audio.play().catch(error => {
      console.warn('사운드 재생 실패:', error);
    });
    console.log('샤랄라 요술봉 사운드 재생');
  } catch (error) {
    console.warn('사운드 파일 로드 실패:', error);
  }
}

// 핑 사운드 재생 함수
function playPingSound() {
  try {
    const audio = new Audio('../mp3/핑.mp3');
    audio.volume = 0.5; // 볼륨 조절 (0.0 ~ 1.0)
    audio.play().catch(error => {
      console.warn('핑 사운드 재생 실패:', error);
    });
    console.log('핑 사운드 재생');
  } catch (error) {
    console.warn('핑 사운드 파일 로드 실패:', error);
  }
}

// 게임 리셋 함수
function resetGame() {
  try {
    console.log('게임 리셋 시작');
    
    // 기존 숫자들 제거 (두 가지 클래스 모두 확인)
    const existingNumbers = document.querySelectorAll('.number-circle, [data-circle-number]');
    existingNumbers.forEach(number => {
      if (number.parentNode) {
        number.parentNode.removeChild(number);
      }
    });
    
    // 기존 꽃잎들 제거
    const existingPetals = document.querySelectorAll('.petal');
    existingPetals.forEach(petal => {
      if (petal.parentNode) {
        petal.parentNode.removeChild(petal);
      }
    });
    
    // 수술 숨기기
    const centerStamen = document.getElementById('centerStamen');
    if (centerStamen) {
      centerStamen.style.display = 'none';
    }
    
    // 게임 상태 리셋
    currentTargetNumber = 1;
    currentTargetIndex = 0;
    isWaitingForBothHands = false;
    console.log('🔄 게임 리셋 - 첫 번째 타겟:', currentTargetNumber);
    
    // 게임 색상 교체 (핑크 ↔ 파랑)
    currentGameColor = currentGameColor === 'pink' ? 'blue' : 'pink';
    console.log(`새 게임 색상: ${currentGameColor}`);
    
    // 새로운 랜덤 숫자들 생성
    setTimeout(() => {
      console.log('새로운 랜덤 숫자들 생성');
      shuffleOrder();
      currentOrder = [...targetOrder];
      currentTargetNumber = 1;
      currentTargetIndex = 0;
      console.log('새 랜덤 순서:', targetOrder);
      console.log('첫 번째 타겟:', currentTargetNumber);
      renderNumbersByOrder(currentOrder);
      
      // 첫 번째 타겟 하이라이트
      setTimeout(() => {
        highlightNextTarget();
      }, 100);
    }, 500);
    
  } catch (e) {
    console.warn('게임 리셋 중 오류:', e);
  }
}

