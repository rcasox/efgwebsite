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
let timeLeft = 999; // 과일 따기 게임은 더 긴 시간
let isPlaying = false;
let gameTimer;
let fruitSpawnTimer;

// 과일 관련 변수
let fruits = [];
let lastCrossPosition = { leftHand: null, rightHand: null, leftFoot: null, rightFoot: null };
let crossActionActive = false;
let crossActionStartTime = 0;
let lastFruitSide = 'left'; // 마지막에 생성된 과일 위치

// 수확 단계 관리
let harvestedFruits = []; // 수확했지만 아직 바구니에 안 넣은 과일
let basketActionActive = false;
let basketActionStartTime = 0;

// 게임 상태 변수
let gameStartTime;
let totalFruits = 0;
let pickedFruits = 0;
let missedFruits = 0;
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

// // 난이도 설정 (과일 따기 게임용)
const difficultySettings = {
    easy: {
        fruitSpawnRate: 4000,  // 사용 안함 (세트 완료 후 자동 생성)
        fruitSize: 80,
        scoreMultiplier: 1,
        maxFruits: 10, // 여유있게 설정
        timeLimit: 90,
        crossHoldTime: 1000    // 크로스 자세 유지 시간 (ms)
    },
    normal: {
        fruitSpawnRate: 3000,  // 사용 안함
        fruitSize: 70,
        scoreMultiplier: 1.5,
        maxFruits: 10,
        timeLimit: 999,
        crossHoldTime: 800
    },
    hard: {
        fruitSpawnRate: 2000,  // 사용 안함
        fruitSize: 60,
        scoreMultiplier: 2,
        maxFruits: 10,
        timeLimit: 45,
        crossHoldTime: 600
    }
};

const difficultyDescriptions = {
    easy: "과일이 천천히 나타나고 크기가 큽니다. 크로스 자세를 1초간 유지하면 됩니다.",
    normal: "적당한 속도와 크기로 균형잡힌 게임플레이를 제공합니다. 0.8초간 유지 필요.",
    hard: "과일이 빠르게 나타나고 크기가 작습니다. 0.6초간 정확한 크로스 자세 유지 필요!"
};

// URL에서 난이도 가져오기
const urlParams = new URLSearchParams(window.location.search);
const currentDifficulty = urlParams.get('difficulty') || 'normal';
const settings = difficultySettings[currentDifficulty];

// gameDifficulty 변수 업데이트
gameDifficulty = currentDifficulty;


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

// 이미지 로딩 변수
let leftImage = null;
let rightImage = null;
let leftBasketImage = null;
let rightBasketImage = null;
let imagesLoaded = false;

// 이미지 로딩 함수
function loadImages() {
  return new Promise((resolve) => {
    let loadedCount = 0;
    const totalImages = 4; // 나무 2개 + 바구니 2개
    
    // 왼쪽 이미지 로드
    leftImage = new Image();
    leftImage.onload = () => {
      console.log('왼쪽 나무 이미지 로드 완료');
      loadedCount++;
      if (loadedCount === totalImages) {
        imagesLoaded = true;
        console.log('모든 이미지 로드 완료');
        resolve();
      }
    };
    leftImage.onerror = () => {
      console.error('왼쪽 나무 이미지 로드 실패:', leftImage.src);
      loadedCount++;
      if (loadedCount === totalImages) {
        imagesLoaded = true;
        resolve();
      }
    };
    leftImage.src = '../image/tree.png'; // 상위 폴더의 image 폴더
    
    // 오른쪽 이미지 로드 (같은 이미지 사용하거나 다른 이미지)
    rightImage = new Image();
    rightImage.onload = () => {
      console.log('오른쪽 나무 이미지 로드 완료');
      loadedCount++;
      if (loadedCount === totalImages) {
        imagesLoaded = true;
        console.log('모든 이미지 로드 완료');
        resolve();
      }
    };
    rightImage.onerror = () => {
      console.error('오른쪽 나무 이미지 로드 실패:', rightImage.src);
      loadedCount++;
      if (loadedCount === totalImages) {
        imagesLoaded = true;
        resolve();
      }
    };
    rightImage.src = '../image/tree.png'; // 상위 폴더의 image 폴더
    
    // 왼쪽 바구니 이미지 로드
    leftBasketImage = new Image();
    leftBasketImage.onload = () => {
      console.log('왼쪽 바구니 이미지 로드 완료');
      loadedCount++;
      if (loadedCount === totalImages) {
        imagesLoaded = true;
        console.log('모든 이미지 로드 완료');
        resolve();
      }
    };
    leftBasketImage.onerror = () => {
      console.error('왼쪽 바구니 이미지 로드 실패:', leftBasketImage.src);
      loadedCount++;
      if (loadedCount === totalImages) {
        imagesLoaded = true;
        resolve();
      }
    };
    leftBasketImage.src = '../image/basket.png'; // 바구니 이미지
    
    // 오른쪽 바구니 이미지 로드
    rightBasketImage = new Image();
    rightBasketImage.onload = () => {
      console.log('오른쪽 바구니 이미지 로드 완료');
      loadedCount++;
      if (loadedCount === totalImages) {
        imagesLoaded = true;
        console.log('모든 이미지 로드 완료');
        resolve();
      }
    };
    rightBasketImage.onerror = () => {
      console.error('오른쪽 바구니 이미지 로드 실패:', rightBasketImage.src);
      loadedCount++;
      if (loadedCount === totalImages) {
        imagesLoaded = true;
        resolve();
      }
    };
    rightBasketImage.src = '../image/basket.png'; // 바구니 이미지
  });
}

// 기존 나무 위치에 이미지 그리기
function drawSideImages() {
  if (!imagesLoaded) {
    console.log('이미지 로딩 중...');
    return;
  }
  
  const imageWidth = 825;  // 이미지 너비 (550 * 1.5)
  const imageHeight = 1125; // 이미지 높이 (750 * 1.5)
  
  // 왼쪽 이미지 (과일 위치에 맞춤)
  const leftX = canvas.width * GAME_CONFIG.FRUIT_POSITIONS.LEFT - imageWidth / 2; // 왼쪽 과일 중앙
  const leftY = canvas.height * GAME_CONFIG.BASKET_POSITIONS.Y - imageHeight + 180; // 바구니 위에서 조금 내려서 시작
  
  // 오른쪽 이미지 (과일 위치에 맞춤)
  const rightX = canvas.width * GAME_CONFIG.FRUIT_POSITIONS.RIGHT - imageWidth / 2; // 오른쪽 과일 중앙
  const rightY = canvas.height * GAME_CONFIG.BASKET_POSITIONS.Y - imageHeight + 180; // 바구니 위에서 조금 내려서 시작
  
  console.log('이미지 그리기 시도:', { leftX, leftY, rightX, rightY, imageWidth, imageHeight });
  
  // 왼쪽 이미지 그리기
  if (leftImage && leftImage.complete) {
    console.log('왼쪽 이미지 그리기');
    ctx.drawImage(leftImage, leftX, leftY, imageWidth, imageHeight);
  } else {
    console.log('왼쪽 이미지 없음');
  }
  
  // 오른쪽 이미지 그리기
  if (rightImage && rightImage.complete) {
    console.log('오른쪽 이미지 그리기');
    ctx.drawImage(rightImage, rightX, rightY, imageWidth, imageHeight);
  } else {
    console.log('오른쪽 이미지 없음');
  }
}

// 게임 상수 정의
const GAME_CONFIG = {
  FRUIT_POSITIONS: {
    LEFT: 0.85,   // 왼쪽 과일
    RIGHT: 0.15,  // 오른쪽 과일
    Y: 0.25       // 과일 높이 (고정)
  },
  BASKET_POSITIONS: {
    LEFT: 0.8,    // 왼쪽 바구니
    RIGHT: 0.2,   // 오른쪽 바구니
    Y: 0.85,      // 바구니 높이
    RADIUS: 80    // 바구니 상호작용 반지름
  }
};


// ✅ 과일 클래스
class Fruit {
  constructor(side) {
    // 과일 위치 설정 (거울모드 보정)
    if (side === 'left') {
      this.x = canvas.width * GAME_CONFIG.FRUIT_POSITIONS.LEFT;
      this.y = canvas.height * GAME_CONFIG.FRUIT_POSITIONS.Y;
      this.side = 'left';
    } else {
      this.x = canvas.width * GAME_CONFIG.FRUIT_POSITIONS.RIGHT;
      this.y = canvas.height * GAME_CONFIG.FRUIT_POSITIONS.Y;
      this.side = 'right';
    }
    
    this.size = settings.fruitSize;
    this.color = this.getRandomFruitColor();
    this.type = this.getRandomFruitType();
    this.picked = false;
    this.harvested = false; // 수확됨 (손에 들고 있음)
    this.inBasket = false; // 바구니에 넣음
    this.fadeAlpha = 1;
    this.bobOffset = Math.random() * Math.PI * 2; // 살짝 흔들리는 효과
    this.bobSpeed = 0.02;
    this.followHand = null; // 'left' 또는 'right' - 어느 손을 따라갈지
    this.groupId = null; // 같은 그룹의 과일들 (동시에 수확해야 함)
    this.groupHoldTimer = null; // 그룹 홀딩 타이머
    this.groupHoldStartTime = 0; // 그룹 홀딩 시작 시간
    this.isHandInside = false; // 손이 과일 안에 있는지
  }

  getRandomFruitColor() {
    const colors = ['#FF6B6B', '#4ECDC4', '#45B7D1', '#96CEB4', '#FFEEAD', '#FF9F43', '#10AC84'];
    return colors[Math.floor(Math.random() * colors.length)];
  }

  getRandomFruitType() {
    const types = ['🍎', '🍊', '🍌', '🍇', '🍓', '🥝', '🍑'];
    return types[Math.floor(Math.random() * types.length)];
  }

  update(poseLandmarks) {
    // 살짝 위아래로 흔들리는 효과
    this.bobOffset += this.bobSpeed;
    
    if (this.inBasket) {
      // 바구니에 들어가면 사라짐
      this.fadeAlpha -= 0.05;
      this.size *= 0.95; // 작아지면서 사라짐
    } else if (this.harvested && poseLandmarks) {
      // 수확된 과일은 손을 따라다님
      const wrist = this.followHand === 'left' ? poseLandmarks[15] : poseLandmarks[16];
      if (wrist) {
        this.x = wrist.x * canvas.width;
        this.y = wrist.y * canvas.height;
      }
    }
  }

  draw() {
    ctx.save();
    ctx.globalAlpha = this.fadeAlpha;
    
    const currentY = this.y + Math.sin(this.bobOffset) * 5;
    
    // 과일 그림자 제거 (깔끔한 디자인을 위해)
    
    // 홀딩 게이지 표시 (수확 중일 때)
    if (!this.harvested && !this.picked && this.groupHoldTimer) {
      const currentTime = performance.now();
      const holdTime = currentTime - this.groupHoldStartTime;
      const progress = Math.min(holdTime / settings.crossHoldTime, 1);
      
      // 배경 원 (회색)
      ctx.beginPath();
      ctx.arc(this.x, currentY, this.size / 2 + 15, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.3)';
      ctx.lineWidth = 8;
      ctx.stroke();
      
      // 진행 중인 원 게이지 (초록색)
      ctx.beginPath();
      ctx.arc(this.x, currentY, this.size / 2 + 15, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * progress));
      ctx.strokeStyle = '#00FF00';
      ctx.lineWidth = 8;
      ctx.lineCap = 'round';
      ctx.stroke();
      
      // 빛나는 효과
      ctx.shadowBlur = 15;
      ctx.shadowColor = '#00FF00';
      ctx.beginPath();
      ctx.arc(this.x, currentY, this.size / 2 + 15, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * progress));
      ctx.strokeStyle = '#00FF00';
      ctx.lineWidth = 8;
      ctx.lineCap = 'round';
      ctx.stroke();
      ctx.shadowBlur = 0;
      
      // 진행률 텍스트 (거울모드 보정)
      ctx.save();
      ctx.scale(-1, 1);
      ctx.fillStyle = '#00FF00';
      ctx.font = 'bold 18px Arial';
      ctx.textAlign = 'center';
      ctx.fillText(`${(progress * 100).toFixed(0)}%`, -this.x, currentY - this.size / 2 - 30);
      ctx.restore();
    }
    
    // 과일 배경 (손이 안에 있으면 초록색으로 변경)
    ctx.beginPath();
    ctx.arc(this.x, currentY, this.size / 2, 0, Math.PI * 2);
    
    if (!this.harvested && !this.picked && this.isHandInside) {
      // 손이 과일 안에 있을 때 - 초록색 그라디언트
      const greenGradient = ctx.createRadialGradient(
        this.x, currentY, 0,
        this.x, currentY, this.size / 2
      );
      greenGradient.addColorStop(0, '#90EE90');
      greenGradient.addColorStop(0.5, '#00FF00');
      greenGradient.addColorStop(1, '#32CD32');
      ctx.fillStyle = greenGradient;
      
      // 빛나는 효과
      ctx.shadowBlur = 20;
      ctx.shadowColor = '#00FF00';
    } else {
      // 기본 색상
      ctx.fillStyle = this.color;
    }
    ctx.fill();
    ctx.shadowBlur = 0;
    
    // 과일 이모지 (거울모드 보정)
    ctx.save();
    ctx.translate(this.x, currentY);
    ctx.scale(-1, 1); // 이모지만 다시 뒤집어서 정상적으로 보이게
    ctx.font = `${this.size * 0.8}px Arial`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(this.type, 0, 0);
    ctx.restore();
    
    // 과일 테두리 (손이 안에 있으면 초록색)
    ctx.beginPath();
    ctx.arc(this.x, currentY, this.size / 2, 0, Math.PI * 2);
    if (!this.harvested && !this.picked && this.isHandInside) {
      ctx.strokeStyle = '#00FF00';
      ctx.lineWidth = 5;
      ctx.shadowBlur = 15;
      ctx.shadowColor = '#00FF00';
    } else {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.8)';
      ctx.lineWidth = 3;
    }
    ctx.stroke();
    ctx.shadowBlur = 0;
    
    // 과일이 수확되지 않은 경우 라벨 표시
    if (!this.harvested && !this.picked) {
      ctx.save();
      ctx.scale(-1, 1);
      
      // 손이 안에 있으면 라벨도 초록색
      if (this.isHandInside) {
        ctx.fillStyle = '#00FF00';
        ctx.shadowBlur = 10;
        ctx.shadowColor = '#00FF00';
      } else {
        ctx.fillStyle = '#FFFFFF';
      }
      
      ctx.font = 'bold 16px Arial';
      ctx.textAlign = 'center';
      ctx.fillText(this.side === 'left' ? '왼손' : '오른손', -this.x, currentY + this.size / 2 + 25);
      ctx.shadowBlur = 0;
      ctx.restore();
    }
    
    ctx.restore();
  }
}

// 과일 생성 함수 (양쪽 동시 생성 - 이전 세트 완료 후에만)
function spawnFruit() {
  if (!isPlaying) return;
  
  // 현재 진행 중인 과일이 있는지 확인 (수확 안됨, 수확됨, 바구니 안됨)
  const hasActiveSet = fruits.some(f => !f.inBasket);
  
  // 이전 세트를 완료했거나 처음이면 새 과일 생성
  if (!hasActiveSet && fruits.length < settings.maxFruits) {
    // 양쪽 과일 동시 생성 (오버헤드 프레스용)
    const leftFruit = new Fruit('left');
    const rightFruit = new Fruit('right');
    
    // 같은 그룹으로 묶기 (동시에 수확해야 함)
    const groupId = Date.now();
    leftFruit.groupId = groupId;
    rightFruit.groupId = groupId;
    
    fruits.push(leftFruit);
    fruits.push(rightFruit);
    totalFruits += 2;
    
    console.log('새로운 과일 세트 생성! 그룹ID:', groupId);
    console.log('왼쪽 과일 위치:', leftFruit.x, leftFruit.y);
    console.log('오른쪽 과일 위치:', rightFruit.x, rightFruit.y);
  }
}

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

// 팔 들기 감지 함수 (왼팔 또는 오른팔 들기)
function detectCrossPosition(poseLandmarks) {
  if (!poseLandmarks) return { isCross: false, crossType: null };
  
  const leftWrist = poseLandmarks[15];   // 왼손목
  const rightWrist = poseLandmarks[16];  // 오른손목
  const leftShoulder = poseLandmarks[11]; // 왼어깨
  const rightShoulder = poseLandmarks[12]; // 오른어깨
  const nose = poseLandmarks[0];         // 코 (머리 높이 기준)
  
  if (!leftWrist || !rightWrist || !leftShoulder || !rightShoulder || !nose) {
    return { isCross: false, crossType: null };
  }
  
  // 손목이 머리(코)보다 높이 올라갔는지 확인 (오버헤드 프레스)
  const leftHandRaised = leftWrist.y < nose.y - 0.05; // 머리보다 위로
  const rightHandRaised = rightWrist.y < nose.y - 0.05;
  
  // 팔 들기 패턴 감지
  // 패턴 1: 왼팔 들기 (왼쪽 과일)
  if (leftHandRaised && !rightHandRaised) {
    return { isCross: true, crossType: 'leftHand', targetSide: 'left' };
  }
  
  // 패턴 2: 오른팔 들기 (오른쪽 과일)
  if (rightHandRaised && !leftHandRaised) {
    return { isCross: true, crossType: 'rightHand', targetSide: 'right' };
  }
  
  // 패턴 3: 양팔 들기 (양쪽 과일 모두)
  if (leftHandRaised && rightHandRaised) {
    return { isCross: true, crossType: 'bothHands', targetSide: 'both' };
  }
  
  return { isCross: false, crossType: null, targetSide: null };
}

// 과일 홀딩 및 바구니 체크 (양손 동시 홀딩)
function checkFruitPicking(poseLandmarks) {
  if (!isPlaying || !poseLandmarks) return;
  
  const currentTime = performance.now();
  const leftWrist = poseLandmarks[15];
  const rightWrist = poseLandmarks[16];
  
  if (!leftWrist || !rightWrist) return;
  
  // 그룹별로 과일 정리
  const fruitGroups = {};
  fruits.forEach(fruit => {
    if (!fruit.harvested && !fruit.picked && fruit.groupId) {
      if (!fruitGroups[fruit.groupId]) {
        fruitGroups[fruit.groupId] = [];
      }
      fruitGroups[fruit.groupId].push(fruit);
    }
  });
  
  // 각 그룹별로 양손 동시 홀딩 체크
  Object.keys(fruitGroups).forEach(groupId => {
    const group = fruitGroups[groupId];
    if (group.length !== 2) return; // 양쪽 과일이 모두 있어야 함
    
    const leftFruit = group.find(f => f.side === 'left');
    const rightFruit = group.find(f => f.side === 'right');
    
    if (!leftFruit || !rightFruit) return;
    
    // 왼손과 왼쪽 과일 거리
    const leftDistance = Math.sqrt(
      Math.pow((leftWrist.x * canvas.width) - leftFruit.x, 2) + 
      Math.pow((leftWrist.y * canvas.height) - leftFruit.y, 2)
    );
    
    // 오른손과 오른쪽 과일 거리
    const rightDistance = Math.sqrt(
      Math.pow((rightWrist.x * canvas.width) - rightFruit.x, 2) + 
      Math.pow((rightWrist.y * canvas.height) - rightFruit.y, 2)
    );
    
    // 손이 과일 안에 들어가야만 홀딩 가능 (더 어렵게)
    const harvestDistance = leftFruit.size / 2; // 과일 반지름 (과일 안쪽만)
    
    // 양손이 모두 각자의 과일 안에 있는지 확인
    const isLeftHandOnLeftFruit = leftDistance < harvestDistance;
    const isRightHandOnRightFruit = rightDistance < harvestDistance;
    
    // 과일 색상 변경 (손이 안에 들어가면 초록색)
    if (isLeftHandOnLeftFruit) {
      leftFruit.isHandInside = true;
    } else {
      leftFruit.isHandInside = false;
    }
    
    if (isRightHandOnRightFruit) {
      rightFruit.isHandInside = true;
    } else {
      rightFruit.isHandInside = false;
    }
    
    // 디버깅 로그 (너무 많으면 주석 처리)
    // console.log(`왼손-왼쪽과일 거리: ${leftDistance.toFixed(1)}, 오른손-오른쪽과일 거리: ${rightDistance.toFixed(1)}, 필요거리: ${harvestDistance.toFixed(1)}`);
    // console.log(`왼손 위치: ${isLeftHandOnLeftFruit}, 오른손 위치: ${isRightHandOnRightFruit}`);
    
    // 양손 모두 올려져 있을 때만 홀딩 진행
    if (isLeftHandOnLeftFruit && isRightHandOnRightFruit) {
      if (!leftFruit.groupHoldTimer) {
        // 그룹 홀딩 시작
        const startTime = currentTime;
        leftFruit.groupHoldTimer = startTime;
        leftFruit.groupHoldStartTime = startTime;
        rightFruit.groupHoldTimer = startTime;
        rightFruit.groupHoldStartTime = startTime;
        console.log('✅ 양손 홀딩 시작! 그룹ID:', groupId);
      } else {
        // 홀딩 유지 중
        const holdTime = currentTime - leftFruit.groupHoldStartTime;
        
        // 주기적으로 로그 출력 (0.2초마다)
        if (Math.floor(holdTime / 200) !== Math.floor((holdTime - 16) / 200)) {
          console.log(`🔄 홀딩 중: ${holdTime.toFixed(0)}ms / ${settings.crossHoldTime}ms (${(holdTime/settings.crossHoldTime*100).toFixed(0)}%)`);
        }
        
        if (holdTime >= settings.crossHoldTime) {
          // 1초 홀딩 완료 - 양쪽 동시 수확!
          leftFruit.harvested = true;
          leftFruit.followHand = 'left';
          rightFruit.harvested = true;
          rightFruit.followHand = 'right';
          
          console.log('🎉 양손 홀딩 완료! 과일 수확 성공!');
          
          // 양쪽 수확 파티클 효과
          for (let i = 0; i < 10; i++) {
            particles.push(new Particle(leftFruit.x, leftFruit.y, leftFruit.color));
            particles.push(new Particle(rightFruit.x, rightFruit.y, rightFruit.color));
          }
          
          // 홀딩 타이머 초기화
          leftFruit.groupHoldTimer = null;
          rightFruit.groupHoldTimer = null;
        }
      }
    } else {
      // 한 손이라도 떨어지면 홀딩 취소
      if (leftFruit.groupHoldTimer) {
        console.log('❌ 홀딩 취소됨 (한 손이 떨어짐) - 왼손OK:', isLeftHandOnLeftFruit, '오른손OK:', isRightHandOnRightFruit);
      }
      leftFruit.groupHoldTimer = null;
      rightFruit.groupHoldTimer = null;
    }
  });
  
  // 2단계: 바구니에 넣기 (양손 동시)
  checkBasketPlacement(poseLandmarks);
}

// 2단계: 바구니에 넣기 체크 (양손 동시에 바구니 위)
function checkBasketPlacement(poseLandmarks) {
  if (!poseLandmarks) return;
  
  const leftWrist = poseLandmarks[15];
  const rightWrist = poseLandmarks[16];
  
  if (!leftWrist || !rightWrist) return;
  
  
  const currentTime = performance.now();
  
  // 수확된 과일 그룹 확인 (양쪽 모두 수확됨)
  const harvestedGroups = {};
  fruits.forEach(fruit => {
    if (fruit.harvested && !fruit.inBasket && fruit.groupId) {
      if (!harvestedGroups[fruit.groupId]) {
        harvestedGroups[fruit.groupId] = [];
      }
      harvestedGroups[fruit.groupId].push(fruit);
    }
  });
  
  // 양쪽 모두 수확된 그룹이 있는지 확인
  let hasBothHarvested = false;
  Object.keys(harvestedGroups).forEach(groupId => {
    const group = harvestedGroups[groupId];
    if (group.length === 2) {
      hasBothHarvested = true;
    }
  });
  
  if (hasBothHarvested) {
    // 바구니 위치 (거울모드 보정)
    const leftBasketX = canvas.width * GAME_CONFIG.BASKET_POSITIONS.LEFT;
    const rightBasketX = canvas.width * GAME_CONFIG.BASKET_POSITIONS.RIGHT;
    const basketY = canvas.height * GAME_CONFIG.BASKET_POSITIONS.Y;
    const basketRadius = GAME_CONFIG.BASKET_POSITIONS.RADIUS;
    
    // 왼손이 왼쪽 바구니에 있는지
    const leftHandX = leftWrist.x * canvas.width;
    const leftHandY = leftWrist.y * canvas.height;
    const leftToLeftBasket = Math.sqrt(Math.pow(leftHandX - leftBasketX, 2) + Math.pow(leftHandY - basketY, 2));
    
    // 오른손이 오른쪽 바구니에 있는지
    const rightHandX = rightWrist.x * canvas.width;
    const rightHandY = rightWrist.y * canvas.height;
    const rightToRightBasket = Math.sqrt(Math.pow(rightHandX - rightBasketX, 2) + Math.pow(rightHandY - basketY, 2));
    
    
    // 양손 모두 각자의 바구니 위에 있어야 함
    const isBothHandsOnBaskets = leftToLeftBasket < basketRadius && rightToRightBasket < basketRadius;
    
    if (isBothHandsOnBaskets) {
      if (!basketActionActive) {
        basketActionActive = true;
        basketActionStartTime = currentTime;
      } else {
        const holdTime = currentTime - basketActionStartTime;
        
        if (holdTime >= settings.crossHoldTime) {
          // 양손 동시에 바구니에 넣기
          placeInBasket(poseLandmarks);
          basketActionActive = false;
        }
      }
    } else {
      basketActionActive = false;
    }
  } else {
    basketActionActive = false;
  }
}

// 바구니에 과일 넣기 (양쪽 동시)
function placeInBasket(poseLandmarks) {
  const leftWrist = poseLandmarks[15];
  const rightWrist = poseLandmarks[16];
  
  // 바구니 위치 (거울모드 보정)
  const leftBasketX = canvas.width * GAME_CONFIG.BASKET_POSITIONS.LEFT;
  const rightBasketX = canvas.width * GAME_CONFIG.BASKET_POSITIONS.RIGHT;
  const basketY = canvas.height * GAME_CONFIG.BASKET_POSITIONS.Y;
  const basketRadius = GAME_CONFIG.BASKET_POSITIONS.RADIUS;
  
  // 수확된 과일 그룹 확인
  const harvestedGroups = {};
  fruits.forEach(fruit => {
    if (fruit.harvested && !fruit.inBasket && fruit.groupId) {
      if (!harvestedGroups[fruit.groupId]) {
        harvestedGroups[fruit.groupId] = [];
      }
      harvestedGroups[fruit.groupId].push(fruit);
    }
  });
  
  // 양쪽 모두 수확된 그룹만 바구니에 넣기
  Object.keys(harvestedGroups).forEach(groupId => {
    const group = harvestedGroups[groupId];
    if (group.length === 2) {
      const leftFruit = group.find(f => f.side === 'left');
      const rightFruit = group.find(f => f.side === 'right');
      
      if (leftFruit && rightFruit) {
        // 양쪽 과일 동시에 바구니에 넣기
        leftFruit.inBasket = true;
        leftFruit.picked = true;
        rightFruit.inBasket = true;
        rightFruit.picked = true;
        
        score += 40 * settings.scoreMultiplier; // 양쪽 동시니까 2배 점수
        pickedFruits += 2;
        scoreText.textContent = `점수: ${score}`;
        
        // 양쪽 바구니 파티클 효과
        for (let i = 0; i < 20; i++) {
          particles.push(new Particle(leftBasketX, basketY, leftFruit.color));
          particles.push(new Particle(rightBasketX, basketY, rightFruit.color));
        }
        
        // 세트 완료 후 잠시 후 새 과일 생성 (약간의 딜레이)
        setTimeout(() => {
          if (isPlaying) {
            spawnFruit();
          }
        }, 500); // 0.5초 후 새 과일 생성
      }
    }
  });
  
  // 바구니에 들어간 과일들 제거
  fruits = fruits.filter(fruit => !fruit.inBasket || fruit.fadeAlpha > 0);
}

// 바구니 그리기 (왼쪽, 오른쪽 두 개) - 거울모드 보정
function drawBasket() {
  const basketWidth = 150;
  const basketHeight = 120; // 세로 길이를 80에서 120으로 증가
  const basketY = canvas.height * GAME_CONFIG.BASKET_POSITIONS.Y;
  
  // 왼쪽 바구니 (거울모드에서는 화면 오른쪽)
  const leftBasketX = canvas.width * GAME_CONFIG.BASKET_POSITIONS.LEFT;
  drawSingleBasket(leftBasketX, basketY, basketWidth, basketHeight, '왼쪽 바구니', leftBasketImage);
  
  // 오른쪽 바구니 (거울모드에서는 화면 왼쪽)
  const rightBasketX = canvas.width * GAME_CONFIG.BASKET_POSITIONS.RIGHT;
  drawSingleBasket(rightBasketX, basketY, basketWidth, basketHeight, '오른쪽 바구니', rightBasketImage);
}

// 단일 바구니 그리기
function drawSingleBasket(basketX, basketY, basketWidth, basketHeight, label, basketImage) {
  ctx.save();
  
  // 바구니 홀딩 게이지 표시 (바구니에 넣는 중일 때)
  if (basketActionActive) {
    const currentTime = performance.now();
    const holdTime = currentTime - basketActionStartTime;
    const progress = Math.min(holdTime / settings.crossHoldTime, 1);
    
    const gaugeRadius = 100;
    
    // 배경 원 (회색)
    ctx.beginPath();
    ctx.arc(basketX, basketY - 50, gaugeRadius, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.3)';
    ctx.lineWidth = 10;
    ctx.stroke();
    
    // 진행 중인 원 게이지 (금색)
    ctx.beginPath();
    ctx.arc(basketX, basketY - 50, gaugeRadius, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * progress));
    ctx.strokeStyle = '#FFD700';
    ctx.lineWidth = 10;
    ctx.lineCap = 'round';
    ctx.stroke();
    
    // 빛나는 효과
    ctx.shadowBlur = 20;
    ctx.shadowColor = '#FFD700';
    ctx.beginPath();
    ctx.arc(basketX, basketY - 50, gaugeRadius, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * progress));
    ctx.strokeStyle = '#FFD700';
    ctx.lineWidth = 10;
    ctx.lineCap = 'round';
    ctx.stroke();
    ctx.shadowBlur = 0;
  }
  
  // 바구니 이미지가 있으면 이미지로 그리기
  if (basketImage && basketImage.complete) {
    ctx.drawImage(basketImage, basketX - basketWidth/2, basketY - basketHeight/2, basketWidth, basketHeight);
  } else {
    // 이미지가 없으면 기존 방식으로 그리기
    
    // 바구니 본체 (사다리꼴 모양)
    ctx.beginPath();
    ctx.moveTo(basketX - basketWidth / 2, basketY - basketHeight / 2);
    ctx.lineTo(basketX + basketWidth / 2, basketY - basketHeight / 2);
    ctx.lineTo(basketX + basketWidth / 3, basketY + basketHeight / 2);
    ctx.lineTo(basketX - basketWidth / 3, basketY + basketHeight / 2);
    ctx.closePath();
    
    // 바구니를 파란색 계열로 변경 (나무와 구별)
    const gradient = ctx.createLinearGradient(basketX, basketY - basketHeight / 2, basketX, basketY + basketHeight / 2);
    gradient.addColorStop(0, '#4A90E2'); // 밝은 파란색
    gradient.addColorStop(0.5, '#357ABD'); // 중간 파란색
    gradient.addColorStop(1, '#1E5F99'); // 어두운 파란색
    ctx.fillStyle = gradient;
    ctx.fill();
    
    // 바구니 테두리 (더 어두운 파란색)
    ctx.strokeStyle = '#1A4A73';
    ctx.lineWidth = 3;
    ctx.stroke();
    
    // 바구니 격자무늬 (어두운 파란색)
    for (let i = -2; i <= 2; i++) {
      ctx.beginPath();
      ctx.moveTo(basketX + i * 25, basketY - basketHeight / 2);
      ctx.lineTo(basketX + i * 15, basketY + basketHeight / 2);
      ctx.strokeStyle = '#1A4A73';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }
  
  // 바구니 텍스트 (거울모드 보정)
  ctx.save();
  ctx.scale(-1, 1);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 18px Arial';
  ctx.textAlign = 'center';
  ctx.fillText(`🧺 ${label}`, -basketX, basketY + basketHeight / 2 + 30);
  ctx.restore();
  
  ctx.restore();
}

// ✅ 게임 시작
function startGame() {
  isPlaying = true;
  score = 0;
  timeLeft = settings.timeLimit;
  particles = [];
  fruits = [];
  
  // 이미지 로딩 시작
  loadImages();
  
  // 크로스 자세 관련 초기화
  crossActionActive = false;
  crossActionStartTime = 0;
  basketActionActive = false;
  basketActionStartTime = 0;
  harvestedFruits = [];
  lastFruitSide = 'left'; // 과일 생성 위치 초기화
  
  // 게임 통계 초기화
  gameStartTime = Date.now();
  totalFruits = 0;
  pickedFruits = 0;
  missedFruits = 0;
  
  scoreText.textContent = "점수: 0";
  startScreen.style.display = "none";
  retryBtn.style.display = "none";
  rankEl.classList.remove('show');  // 랭킹 숨기기
  
  // 이전 타이머들 제거
  if (gameTimer) clearInterval(gameTimer);
  if (fruitSpawnTimer) clearInterval(fruitSpawnTimer);
  
  // 과일 생성 - 첫 세트는 즉시 생성
  spawnFruit();
  
  // 과일 생성 타이머 (주기적으로 체크)
  fruitSpawnTimer = setInterval(spawnFruit, 500); // 0.5초마다 체크
  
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
  if (fruitSpawnTimer) clearInterval(fruitSpawnTimer);
  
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
    window.location.href = '../fotal.html';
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
    // 버튼 컨테이너 제거
    const buttonContainer = document.querySelector('.game-end-buttons');
    if (buttonContainer) buttonContainer.remove();
    
    // 버튼들 숨기기
    gameSelectBtn.style.display = 'none';
    retryBtnNew.style.display = 'none';
    
    // 가이드 화면 표시
    showGuide();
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
    // 양쪽 이미지 그리기 (가장 먼저, 배경처럼)
    drawSideImages();
    
    // 바구니 그리기 (과일보다 먼저 그려서 뒤에 보이게)
    drawBasket();
    
    // 과일 업데이트 및 그리기
    fruits.forEach(fruit => {
      fruit.update(results.poseLandmarks);
      fruit.draw();
    });
    
    // 사라진 과일들 제거
    fruits = fruits.filter(fruit => fruit.fadeAlpha > 0);
    
    // 파티클 업데이트 및 그리기
    particles = particles.filter(p => p.alpha > 0);
    particles.forEach(particle => {
      particle.update();
      particle.draw();
    });
  }

   if (results.poseLandmarks) {
     // 과일 수확 체크
     checkFruitPicking(results.poseLandmarks);
     
     // 크로스 자세 감지
     const crossState = detectCrossPosition(results.poseLandmarks);
     
     // 포즈 색상 결정
     let poseColor = "#00fff2"; // 기본 파란색
     if (crossState.isCross) {
       poseColor = "#00FF00"; // 크로스 자세일 때 초록색
     }
     
     // 포즈 랜드마크를 캔버스 좌표로 변환
     const canvasLandmarks = results.poseLandmarks.map(landmark => ({
       x: landmark.x * canvas.width,
       y: landmark.y * canvas.height
     }));
     
     // 전신 포즈 연결선 그리기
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
     
     // 포즈 랜드마크 점 그리기 (얼굴 제외, 손목만)
     canvasLandmarks.forEach((landmark, index) => {
       if (landmark && (index === 15 || index === 16)) { // 손목만 표시
         const dotSize = 12;
         
         ctx.beginPath();
         ctx.arc(landmark.x, landmark.y, dotSize, 0, Math.PI * 2);
         ctx.fillStyle = poseColor;
         ctx.fill();
         
         ctx.beginPath();
         ctx.arc(landmark.x, landmark.y, dotSize, 0, Math.PI * 2);
         ctx.strokeStyle = "#ffffff";
         ctx.lineWidth = 3;
         ctx.stroke();
         
         // 손목 라벨 (거울모드 보정)
         ctx.save();
         ctx.scale(-1, 1);
         ctx.fillStyle = '#FFD700';
         ctx.font = 'bold 14px Arial';
         ctx.textAlign = 'center';
         ctx.fillText(index === 15 ? '왼손' : '오른손', -landmark.x, landmark.y - 20);
         ctx.restore();
       }
     });
     
    // 게임 상태 메시지 표시 (거울모드 보정)
    ctx.save();
    ctx.scale(-1, 1);
    
    // 양쪽 모두 수확된 그룹이 있는지 확인
    const harvestedGroups = {};
    fruits.forEach(fruit => {
      if (fruit.harvested && !fruit.inBasket && fruit.groupId) {
        if (!harvestedGroups[fruit.groupId]) {
          harvestedGroups[fruit.groupId] = [];
        }
        harvestedGroups[fruit.groupId].push(fruit);
      }
    });
    let hasBothHarvested = Object.values(harvestedGroups).some(g => g.length === 2);
    
    // 홀딩 중인 과일 그룹 확인
    const holdingGroups = {};
    fruits.forEach(fruit => {
      if (!fruit.harvested && !fruit.picked && fruit.groupHoldTimer && fruit.groupId) {
        if (!holdingGroups[fruit.groupId]) {
          holdingGroups[fruit.groupId] = [];
        }
        holdingGroups[fruit.groupId].push(fruit);
      }
    });
    let holdingGroup = Object.values(holdingGroups).find(g => g.length === 2);
    
    if (hasBothHarvested && basketActionActive) {
      // 2단계: 양손 동시에 바구니에 넣기
      const holdTime = (performance.now() - basketActionStartTime) / 1000;
      const requiredTime = settings.crossHoldTime / 1000;
      
      ctx.fillStyle = "#FFD700";
      ctx.font = "bold 24px Arial";
      ctx.textAlign = "center";
      ctx.fillText(`양손 바구니에 넣는 중 ${holdTime.toFixed(1)}/${requiredTime}초`, -canvas.width / 2, 50);
      
      // 진행 바 표시
      const barWidth = 200;
      const barHeight = 10;
      const barX = -canvas.width / 2 - barWidth / 2;
      const barY = 80;
      
      ctx.fillStyle = "rgba(255, 255, 255, 0.3)";
      ctx.fillRect(barX, barY, barWidth, barHeight);
      
      const progress = Math.min(holdTime / requiredTime, 1);
      ctx.fillStyle = "#FFD700";
      ctx.fillRect(barX, barY, barWidth * progress, barHeight);
    } else if (hasBothHarvested) {
      // 양쪽 수확했지만 아직 바구니에 안 넣음
      ctx.fillStyle = "#FFD700";
      ctx.font = "bold 20px Arial";
      ctx.textAlign = "center";
      ctx.fillText("양손을 각자의 바구니 위에 올려서 1초간 유지!", -canvas.width / 2, 50);
      ctx.font = "16px Arial";
      ctx.fillText("(왼손→왼쪽바구니, 오른손→오른쪽바구니)", -canvas.width / 2, 75);
    } else if (holdingGroup && holdingGroup.length === 2) {
      // 양손으로 과일 홀딩 중
      const holdTime = (performance.now() - holdingGroup[0].groupHoldStartTime) / 1000;
      const requiredTime = settings.crossHoldTime / 1000;
      
      ctx.fillStyle = "#00FF00";
      ctx.font = "bold 24px Arial";
      ctx.textAlign = "center";
      ctx.fillText(`양손으로 과일 수확 중 ${holdTime.toFixed(1)}/${requiredTime}초`, -canvas.width / 2, 50);
      
      // 진행 바 표시
      const barWidth = 200;
      const barHeight = 10;
      const barX = -canvas.width / 2 - barWidth / 2;
      const barY = 80;
      
      ctx.fillStyle = "rgba(255, 255, 255, 0.3)";
      ctx.fillRect(barX, barY, barWidth, barHeight);
      
      const progress = Math.min(holdTime / requiredTime, 1);
      ctx.fillStyle = "#00FF00";
      ctx.fillRect(barX, barY, barWidth * progress, barHeight);
    } else {
      // 과일이 없는 경우 (다음 세트 대기 중)
      const noFruits = fruits.length === 0;
      
      if (noFruits) {
        ctx.fillStyle = "#4ECDC4";
        ctx.font = "bold 20px Arial";
        ctx.textAlign = "center";
        ctx.fillText("다음 세트 준비 중...", -canvas.width / 2, 50);
      } else {
        ctx.fillStyle = "#FFFFFF";
        ctx.font = "bold 18px Arial";
        ctx.textAlign = "center";
        ctx.fillText("🏋️ 오버헤드 프레스: 양손을 양쪽 과일 위에 1초!", -canvas.width / 2, 50);
        ctx.font = "14px Arial";
        ctx.fillText("→ 양손을 양쪽 바구니 위에 1초!", -canvas.width / 2, 75);
      }
    }
    
    // 게임 정보 표시
    ctx.fillStyle = "#FFFFFF";
    ctx.font = "16px Arial";
    ctx.fillText(`완료한 세트: ${pickedFruits / 2}`, -canvas.width / 2, canvas.height - 30);
    
    ctx.restore();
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
const showGuideBtn = document.getElementById('showGuideBtn');
if (showGuideBtn) {
  showGuideBtn.onclick = () => {
    try {
      showGuide();
    } catch (error) {
      console.error("가이드 표시 오류:", error);
      startGame();
    }
  };
}

// 가이드 닫기 버튼 이벤트 리스너
if (closeGuideBtn) {
  closeGuideBtn.onclick = () => {
    hideGuide();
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

// 가이드 화면 보여주기
function showGuide() {
    const startScreen = document.getElementById('startScreen');
    const guideScreen = document.getElementById('guideScreen');
    if (startScreen) startScreen.style.display = 'none';
    if (guideScreen) {
        guideScreen.style.display = "flex";
        setTimeout(() => {
            guideScreen.style.opacity = "1";
        }, 10);
    }
}

// 가이드 화면 숨기기
function hideGuide() {
    const guideScreen = document.getElementById('guideScreen');
    if (guideScreen) {
        guideScreen.style.opacity = "0";
        setTimeout(() => {
            guideScreen.style.display = "none";
        }, 500);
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

