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
const soundToggleBtn = document.getElementById("soundToggleBtn");

// 모바일 감지 함수 (가장 먼저 정의)
function isMobile() {
    return window.innerWidth <= 768;
}

// 가로 모드 감지 함수
function isLandscape() {
    return window.innerWidth > window.innerHeight;
}

// 모바일에서 화면 크기 가져오기 (안전 영역 고려)
function getMobileScreenSize() {
    if (!isMobile()) {
        return { width: window.innerWidth, height: window.innerHeight };
    }
    // 모바일에서는 동적 뷰포트 높이 사용
    const width = window.innerWidth || window.visualViewport?.width || screen.width;
    const height = window.innerHeight || window.visualViewport?.height || screen.height;
    return { width, height };
}

// 캔버스 크기 조정 함수 (가로 모드 고려)
function resizeCanvas() {
    const wrapper = document.querySelector('.game-wrapper');
    if (!wrapper) return;
    
    const video = document.getElementById('video');
    const mobile = isMobile();
    const landscape = isLandscape();
    
    if (mobile) {
    // 모바일: 동적 뷰포트(주소창/안전영역 변화)까지 반영
    const { width, height } = getMobileScreenSize();
    canvas.width = Math.floor(width);
    canvas.height = Math.floor(height);
        
        console.log('📱 캔버스 크기 조정 (모바일):', {
            mode: landscape ? '가로' : '세로',
            canvas: `${canvas.width}x${canvas.height}`,
      screen: `${width}x${height}`
        });
    } else {
        // PC: 고정 크기
        canvas.width = 1200;
        canvas.height = 800;
    }

  // 렌더링 품질 기본값
  ctx.imageSmoothingEnabled = true;
  try {
    ctx.imageSmoothingQuality = 'high';
  } catch (_) {
    // 일부 브라우저는 imageSmoothingQuality 미지원
  }
}

let mosquitoes = [];
let particles = []; // 피 파티클 배열
let score = 0;
let timeLeft = 90; // 90초로 통일
let isPlaying = false;
let gameTimer;
let mosquitoSpawnTimer;

// 사운드 시스템
let mosquitoFlySound; // 모기 날아다니는 소리
let hitSound; // 모기 잡을 때 소리
let soundEnabled = true; // 사운드 활성화 상태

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

// 박수 판정을 위한 변수들
let lastClapTime = 0; // (미사용 예정) 하위 호환
let clapCooldown = 100; // (미사용 예정)
let clapThreshold = 0.4; // (미사용 예정)
let showClapFeedback = false;
let clapFeedbackTime = 0;

// 모기 놓침 피드백 변수
let missFeedback = {
    show: false,
    message: '',
    x: 0,
    y: 0,
    time: 0,
    duration: 2000 // 2초간 표시
};

// 주먹(쥐기) 판정용 변수
let lastGrabTime = 0;
let grabCooldown = 50; // 연속 판정 방지 (더 빠른 반응)
// 난이도별 주먹 판정 임계값 및 히트 반경 계수
const FIST_THRESHOLD_BASE = 0.15; // 더 빡센 주먹 판정 (기존 0.20)
const HIT_RADIUS_MULT_BASE = 1.8;  // 히트박스 축소 (기존 2.2)
// 손 구분 반전 (미러링/디바이스에 따라 Left/Right가 바뀌는 경우 사용)
const INVERT_HANDEDNESS = true;

// 미디어파이프 좌표 오프셋 설정 (가로 모드 최적화)
const MP_OFFSET_X = 0; // X축 오프셋 (픽셀)
const MP_OFFSET_Y = 0;  // Y축 오프셋 (픽셀)

// 가로 모드에서 좌표 보정을 위한 함수
function getVideoDisplaySize() {
    const video = document.getElementById('video');
    if (!video) return { width: 0, height: 0 };
    
    // 비디오 요소의 실제 표시 크기 (CSS로 조정된 크기)
    const videoRect = video.getBoundingClientRect();
    return {
        displayWidth: videoRect.width,
        displayHeight: videoRect.height,
        videoWidth: video.videoWidth || 0,
        videoHeight: video.videoHeight || 0
    };
}

// 사용자 정의 모기 이미지 설정
const USE_MOSQUITO_IMAGE = true;
// 두 종류 이미지 경로 (안드로이드 메인-image 폴더 기준)
const MOSQUITO1_IMAGE_SRC = '../image/mosquito1.png';
const MOSQUITO2_IMAGE_SRC = '../image/mosquito2.png';
const mosquitoImg1 = new Image();
const mosquitoImg2 = new Image();
mosquitoImg1.src = MOSQUITO1_IMAGE_SRC;
mosquitoImg2.src = MOSQUITO2_IMAGE_SRC;
let mosquitoImg1Ready = false;
let mosquitoImg2Ready = false;
mosquitoImg1.onload = () => { mosquitoImg1Ready = true; };
mosquitoImg2.onload = () => { mosquitoImg2Ready = true; };

// 사운드 초기화 함수
function initSounds() {
  try {
    // 모기 날아다니는 소리 (AnyConv.com__videoplayback.mp3 사용)
    mosquitoFlySound = new Audio('../mp3/AnyConv.com__videoplayback.mp3');
    mosquitoFlySound.volume = 0.3; // 볼륨 조절
    mosquitoFlySound.loop = true; // 반복 재생
    
    // 모기 잡을 때 소리 (videoplayback.mp3 사용)
    hitSound = new Audio('../mp3/videoplayback.mp3');
    hitSound.volume = 0.7; // 볼륨 조절
    hitSound.loop = false;
    // 사운드 미리 로드하여 지연 최소화
    hitSound.load();
    
    console.log('사운드 시스템 초기화 완료');
  } catch (error) {
    console.log('사운드 초기화 실패:', error);
    soundEnabled = false;
  }
}

// 모기 날아다니는 소리 재생 함수
function playMosquitoFlySound() {
  if (soundEnabled && mosquitoFlySound) {
    try {
      mosquitoFlySound.play().catch(e => console.log('모기 날아다니는 소리 재생 실패:', e));
    } catch (error) {
      console.log('모기 날아다니는 소리 재생 오류:', error);
    }
  }
}

// 모기 날아다니는 소리 정지 함수
function stopMosquitoFlySound() {
  if (mosquitoFlySound) {
    try {
      mosquitoFlySound.pause();
      mosquitoFlySound.currentTime = 0;
    } catch (error) {
      console.log('모기 날아다니는 소리 정지 오류:', error);
    }
  }
}

// 모기 잡을 때 소리 재생 함수
function playHitSound() {
  if (soundEnabled && hitSound) {
    try {
      hitSound.currentTime = 0; // 처음부터 재생
      hitSound.play().catch(e => console.log('히트 소리 재생 실패:', e));
    } catch (error) {
      console.log('히트 소리 재생 오류:', error);
    }
  }
}

// 사운드 토글 함수
function toggleSound() {
  soundEnabled = !soundEnabled;
  if (soundEnabled) {
    if (soundToggleBtn) {
      soundToggleBtn.textContent = '🔊 소리 켜기';
      soundToggleBtn.style.background = 'linear-gradient(45deg, #ff6b6b, #ff8e8e)';
    }
    // 게임 중이면 모기 날아다니는 소리 재시작
    if (isPlaying) {
      playMosquitoFlySound();
    }
  } else {
    if (soundToggleBtn) {
      soundToggleBtn.textContent = '🔇 소리 끄기';
      soundToggleBtn.style.background = 'linear-gradient(45deg, #666, #888)';
    }
    // 모기 날아다니는 소리 정지
    stopMosquitoFlySound();
  }
}


// 초기 캔버스 크기 설정
resizeCanvas();

// 화면 크기 변경 및 방향 변경 감지
window.addEventListener('resize', () => {
    resizeCanvas();
});

// 모바일 주소창/키보드 등으로 visualViewport가 변할 때도 캔버스 보정
if (window.visualViewport) {
  window.visualViewport.addEventListener('resize', () => {
    resizeCanvas();
  }, { passive: true });
}

// 방향 변경 감지 (모바일)
window.addEventListener('orientationchange', () => {
    setTimeout(() => {
        resizeCanvas();
        // 게임 중이면 캔버스 재조정
        if (isPlaying) {
            console.log('🔄 화면 방향 변경 감지, 캔버스 재조정');
        }
    }, 100);
});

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

// PC/모바일 기반 난이도 설정
function getDifficultySettings() {
    const mobile = isMobile();
    
    // PC 버전 설정
    const pcSettings = {
        easy: {
            fruitSpeed: 1,
            fruitSpawnRate: 2000,
            fruitSize: 200,
            scoreMultiplier: 1,
            gravity: 0.1,
            maxMosquitoes: 5,
            timeLimit: 90
        },
        normal: {
            fruitSpeed: 3,
            fruitSpawnRate: 1500,
            fruitSize: 120,
            scoreMultiplier: 1.5,
            gravity: 0.15,
            maxMosquitoes: 7,
            timeLimit: 90
        },
        hard: {
            fruitSpeed: 4,
            fruitSpawnRate: 3000,
            fruitSize: 100,
            scoreMultiplier: 2,
            gravity: 0.2,
            maxMosquitoes: 6,
            timeLimit: 90
        }
    };
    
    // 모바일 버전 설정 (화면 크기에 맞게 조정)
    const mobileSettings = {
        easy: {
            fruitSpeed: 0.8, // 모바일에서는 조금 더 느리게
            fruitSpawnRate: 2000,
            fruitSize: 150, // 모바일에서는 조금 더 작게
            scoreMultiplier: 1,
            gravity: 0.1,
            maxMosquitoes: 4, // 모바일에서는 적게
            timeLimit: 90
        },
        normal: {
            fruitSpeed: 2.5, // 모바일에서는 조금 더 느리게
            fruitSpawnRate: 1500,
            fruitSize: 90, // 모바일에서는 조금 더 작게
            scoreMultiplier: 1.5,
            gravity: 0.15,
            maxMosquitoes: 5, // 모바일에서는 적게
            timeLimit: 90
        },
        hard: {
            fruitSpeed: 3.5, // 모바일에서는 조금 더 느리게
            fruitSpawnRate: 3000,
            fruitSize: 75, // 모바일에서는 조금 더 작게
            scoreMultiplier: 2,
            gravity: 0.2,
            maxMosquitoes: 4, // 모바일에서는 적게
            timeLimit: 90
        }
    };
    
    return mobile ? mobileSettings : pcSettings;
}

// 난이도 설정 (동적으로 가져오기)
const difficultySettings = getDifficultySettings();

const difficultyDescriptions = {
    easy: "모기가 천천히 날아다니고 크기가 큽니다. 180초의 여유로운 시간이 주어집니다.",
    normal: "적당한 속도와 크기로 균형잡힌 게임플레이를 제공합니다.",
    hard: "모기가 빠르게 날아다니고 크기가 작습니다. 180초 안에 높은 점수에 도전하세요!"
};

// URL에서 난이도 가져오기
const urlParams = new URLSearchParams(window.location.search);
let currentDifficulty = urlParams.get('difficulty') || 'normal';

// 난이도 설정 (초기값) - PC/모바일 자동 감지
let settings = getDifficultySettings()[currentDifficulty];
gameDifficulty = currentDifficulty;

// 화면 크기 변경 시 설정 재계산
window.addEventListener('resize', () => {
    const newSettings = getDifficultySettings();
    const currentSettings = newSettings[currentDifficulty];
    if (currentSettings) {
        // 기존 설정 유지하되, PC/모바일 전환 시에만 업데이트
        const wasMobile = isMobile();
        settings = currentSettings;
        console.log('🔄 PC/모바일 설정 업데이트:', wasMobile ? '모바일' : 'PC');
    }
});

// ML 기반 자동 난이도 조정 (비동기)
(async function initializeDifficulty() {
  try {
    // ML 난이도 조정 모듈 동적 import
    const { getMLAdjustedDifficulty } = await import('../FEGjs/ml-difficulty-adapter.js');
    
    // 자동 난이도 조정 (URL 파라미터가 없을 때만)
    if (!urlParams.get('difficulty')) {
      const mlSettings = await getMLAdjustedDifficulty('mosquito_game', settings);
      
      if (mlSettings && mlSettings.difficulty) {
        currentDifficulty = mlSettings.difficulty;
        gameDifficulty = currentDifficulty;
        
        // ML 기반 미세 조정된 설정 적용 (PC/모바일 자동 감지)
        settings = {
          ...getDifficultySettings()[currentDifficulty],
          ...mlSettings
        };
        
        console.log('🤖 ML 기반 난이도 자동 조정:', {
          difficulty: currentDifficulty,
          mlScore: mlSettings.mlScore,
          adjustments: mlSettings.adjustments
        });
      } else {
        // ML 실패 시 컨디션 기반 조정 시도
        try {
          const { getAutoAdjustedDifficulty } = await import('../FEGjs/condition-adapter.js');
          const adjustedDifficulty = await getAutoAdjustedDifficulty('mosquito_game', currentDifficulty);
          if (adjustedDifficulty !== currentDifficulty) {
            currentDifficulty = adjustedDifficulty;
            settings = getDifficultySettings()[currentDifficulty];
            gameDifficulty = currentDifficulty;
            console.log('🎯 컨디션 기반 자동 난이도 조정:', currentDifficulty);
          }
        } catch (conditionError) {
          console.log('컨디션 기반 조정 실패:', conditionError);
        }
      }
    }
  } catch (error) {
    console.log('ML 난이도 조정 모듈 로드 실패, 기본 난이도 사용:', error);
  } finally {
    // 게임 초기화가 완료된 후 실행할 함수들
    if (typeof window.gameInitialized === 'function') {
      window.gameInitialized();
    }
  }
})();

// ✅ 피 파티클 클래스
class BloodParticle {
  constructor(x, y) {
    this.x = x;
    this.y = y;
    this.vx = (Math.random() - 0.5) * 8; // 수평 속도
    this.vy = (Math.random() - 0.5) * 8; // 수직 속도
    this.life = 1.0; // 생명력 (1.0에서 0까지)
    this.decay = 0.02; // 생명력 감소 속도
    this.size = Math.random() * 4 + 2; // 크기 (2-6)
    this.color = `rgba(${Math.random() * 50 + 20}, 0, 0, ${this.life})`; // 어두운 빨간색
  }

  update() {
    this.x += this.vx;
    this.y += this.vy;
    this.life -= this.decay;
    this.vx *= 0.98; // 저항
    this.vy *= 0.98;
    this.vy += 0.2; // 중력 효과
    this.color = `rgba(${Math.random() * 50 + 20}, 0, 0, ${this.life})`;
  }

  draw() {
    if (this.life <= 0) return;
    
    ctx.save();
    ctx.globalAlpha = this.life;
    ctx.fillStyle = this.color;
    ctx.beginPath();
    ctx.arc(this.x, this.y, this.size, 0, Math.PI * 2);
    ctx.fill();
    
    // 피 방울 효과를 위한 추가 점들
    ctx.fillStyle = `rgba(40, 0, 0, ${this.life * 0.5})`;
    ctx.beginPath();
    ctx.arc(this.x + this.vx * 0.5, this.y + this.vy * 0.5, this.size * 0.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  isDead() {
    return this.life <= 0;
  }
}

// ✅ 피 파티클 생성 함수
function createBloodParticles(x, y) {
    const particleCount = 12; // 피 파티클 개수
    for (let i = 0; i < particleCount; i++) {
        particles.push(new BloodParticle(x, y));
    }
}

// ✅ 현실적인 모기 클래스
class Mosquito {
  constructor(type = null) {
    // 화면 중앙에 더 집중되도록 생성 (중앙 60% 영역)
    const centerX = canvas.width / 2;
    const centerY = canvas.height / 2;
    const rangeX = canvas.width * 0.3; // 화면 너비의 30%
    const rangeY = canvas.height * 0.3; // 화면 높이의 30%
    
    this.x = centerX + (Math.random() - 0.5) * rangeX;
    this.y = centerY + (Math.random() - 0.5) * rangeY;
    this.r = settings.fruitSize / 2;
    this.speedX = (Math.random() - 0.5) * settings.fruitSpeed * 2;
    this.speedY = (Math.random() - 0.5) * settings.fruitSpeed * 2;
    this.rotation = 0;
    this.rotationSpeed = (Math.random() - 0.5) * 0.3;
    this.trail = [];
    this.wingFlap = 0;
    this.wingSpeed = 0.4 + Math.random() * 0.3; // 날개 속도 변화
    this.bodyColor = this.getBodyColor();
    this.wingColor = 'rgba(200, 200, 200, 0.6)'; // 더 투명한 날개
    this.legColor = '#2F2F2F'; // 더 어두운 다리
    this.antennaeColor = '#1a1a1a';
    this.eyeColor = '#000000';
    this.stripeColor = 'rgba(0, 0, 0, 0.4)'; // 몸체 줄무늬
    this.hairColor = 'rgba(100, 100, 100, 0.8)'; // 털
    this.buzzSound = Math.random() * 0.1 + 0.05; // 윙윙 소리 주파수
    this.flightPattern = Math.random() * Math.PI * 2; // 비행 패턴
    this.flightRadius = 20 + Math.random() * 30; // 비행 반경
    this.originalX = this.x;
    this.originalY = this.y;
    this.zigzag = 0; // 지그재그 움직임
    this.zigzagSpeed = 0.1 + Math.random() * 0.1;
    
    // 모기 타입 (1, 2)
    this.type = type != null ? type : (Math.random() < 0.5 ? 1 : 2);
  }

  getBodyColor() {
    const colors = [
      '#FF0000', // 빨간색
      '#0000FF'  // 파란색
    ];
    return colors[Math.floor(Math.random() * colors.length)];
  }

  update() {
    // 현실적인 모기 비행 패턴
    this.zigzag += this.zigzagSpeed;
    this.flightPattern += 0.02;
    this.wingFlap += this.wingSpeed;
    
    // 지그재그 움직임 (실제 모기처럼)
    const zigzagOffset = Math.sin(this.zigzag) * 3;
    const circularOffset = Math.sin(this.flightPattern) * this.flightRadius;
    
    // 기본 움직임
    this.x += this.speedX + zigzagOffset;
    this.y += this.speedY + circularOffset * 0.5;
    
    // 날개 펄럭임에 따른 미세한 상하 움직임
    const wingBounce = Math.sin(this.wingFlap * 2) * 0.5;
    this.y += wingBounce;
    
    // 화면 경계에서 부드럽게 튕기고 중앙으로 유도
    if (this.x < this.r) {
      this.speedX = Math.abs(this.speedX) * 0.8;
      this.x = this.r;
      // 중앙으로 유도하는 힘 추가
      this.speedX += 0.5;
    }
    if (this.x > canvas.width - this.r) {
      this.speedX = -Math.abs(this.speedX) * 0.8;
      this.x = canvas.width - this.r;
      // 중앙으로 유도하는 힘 추가
      this.speedX -= 0.5;
    }
    if (this.y < this.r) {
      this.speedY = Math.abs(this.speedY) * 0.8;
      this.y = this.r;
      // 중앙으로 유도하는 힘 추가
      this.speedY += 0.5;
    }
    if (this.y > canvas.height - this.r) {
      this.speedY = -Math.abs(this.speedY) * 0.8;
      this.y = canvas.height - this.r;
      // 중앙으로 유도하는 힘 추가
      this.speedY -= 0.5;
    }
    
    // 중앙으로 유도하는 힘 (구석에 오래 머물지 않도록)
    const centerX = canvas.width / 2;
    const centerY = canvas.height / 2;
    const distanceFromCenter = Math.sqrt((this.x - centerX) ** 2 + (this.y - centerY) ** 2);
    const maxDistance = Math.min(canvas.width, canvas.height) * 0.4;
    
    if (distanceFromCenter > maxDistance) {
      const forceX = (centerX - this.x) * 0.01;
      const forceY = (centerY - this.y) * 0.01;
      this.speedX += forceX;
      this.speedY += forceY;
    }
    
    // 속도 감쇠 (공기 저항)
    this.speedX *= 0.999;
    this.speedY *= 0.999;
    
    // 최소 속도 유지
    if (Math.abs(this.speedX) < 0.1) {
      this.speedX = (Math.random() - 0.5) * 0.5;
    }
    if (Math.abs(this.speedY) < 0.1) {
      this.speedY = (Math.random() - 0.5) * 0.5;
    }
    
    // 트레일 효과 업데이트 (더 자연스럽게)
    this.trail.push({ 
      x: this.x, 
      y: this.y,
      alpha: 1.0,
      size: this.r * 0.2
    });
    if (this.trail.length > 8) this.trail.shift();
    
    // 트레일 페이드 아웃
    this.trail.forEach(point => {
      point.alpha *= 0.9;
      point.size *= 0.95;
    });
  }

  draw() {
    // 트레일 그리기 (더 자연스러운 비행 흔적)
    this.trail.forEach((point, i) => {
      if (point.alpha > 0.01) {
        ctx.beginPath();
        ctx.arc(point.x, point.y, point.size, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(100, 100, 100, ${point.alpha * 0.3})`;
        ctx.fill();
      }
    });

    // 모기 그리기
    ctx.save();
    ctx.translate(this.x, this.y);
    ctx.rotate(this.rotation);

    // 사용자 이미지가 준비되어 있으면 이미지로 렌더 (벡터 드로잉 스킵)
    if (USE_MOSQUITO_IMAGE && ((this.type === 1 && mosquitoImg1Ready) || (this.type === 2 && mosquitoImg2Ready))) {
      const w = this.r * 2;
      const h = this.r * 2;
      const img = this.type === 1 ? mosquitoImg1 : mosquitoImg2;
      ctx.drawImage(img, -w / 2, -h / 2, w, h);
      ctx.restore();
      return;
    }
    
    // 날개 그리기 (더 현실적인 펄럭임과 날개맥)
    const wingOffset = Math.sin(this.wingFlap) * 0.6;
    const wingSpeed = Math.sin(this.wingFlap * 2) * 0.3;
    
    ctx.strokeStyle = this.wingColor;
    ctx.fillStyle = this.wingColor;
    ctx.lineWidth = 1;
    
    // 왼쪽 날개 (더 세밀한 날개맥)
    ctx.save();
    ctx.translate(-this.r * 0.2, -this.r * 0.1);
    ctx.rotate(wingOffset + wingSpeed);
    ctx.beginPath();
    ctx.ellipse(0, 0, this.r * 0.6, this.r * 0.2, -0.3, 0, Math.PI * 2);
    ctx.stroke();
    
    // 날개맥 그리기
    ctx.strokeStyle = 'rgba(150, 150, 150, 0.4)';
    ctx.lineWidth = 0.5;
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.moveTo(-this.r * 0.3, -this.r * 0.1 + i * this.r * 0.1);
      ctx.lineTo(this.r * 0.3, -this.r * 0.1 + i * this.r * 0.1);
      ctx.stroke();
    }
    ctx.restore();
    
    // 오른쪽 날개 (더 세밀한 날개맥)
    ctx.save();
    ctx.translate(this.r * 0.2, -this.r * 0.1);
    ctx.rotate(-wingOffset - wingSpeed);
    ctx.beginPath();
    ctx.ellipse(0, 0, this.r * 0.6, this.r * 0.2, 0.3, 0, Math.PI * 2);
    ctx.stroke();
    
    // 날개맥 그리기
    ctx.strokeStyle = 'rgba(150, 150, 150, 0.4)';
    ctx.lineWidth = 0.5;
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.moveTo(-this.r * 0.3, -this.r * 0.1 + i * this.r * 0.1);
      ctx.lineTo(this.r * 0.3, -this.r * 0.1 + i * this.r * 0.1);
      ctx.stroke();
    }
    ctx.restore();
    
    // 모기 몸체 (더 날씬하고 모기다운 모습)
    ctx.fillStyle = this.bodyColor;
    
    // 가슴 부분 (더 작고 날씬하게)
    ctx.beginPath();
    ctx.ellipse(0, 0, this.r * 0.25, this.r * 0.12, 0, 0, Math.PI * 2);
    ctx.fill();
    
    // 배 부분 (매우 길고 가늘게 - 모기의 특징)
    for (let i = 0; i < 4; i++) {
      ctx.beginPath();
      ctx.ellipse(0, this.r * 0.15 + i * this.r * 0.12, this.r * 0.15 - i * this.r * 0.03, this.r * 0.08, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    
    // 머리 부분 (작고 둥글게)
    ctx.beginPath();
    ctx.ellipse(0, -this.r * 0.1, this.r * 0.15, this.r * 0.1, 0, 0, Math.PI * 2);
    ctx.fill();
    
    // 몸체 줄무늬 (더 현실적인 패턴)
    ctx.strokeStyle = this.stripeColor;
    ctx.lineWidth = 1;
    for (let i = 0; i < 4; i++) {
      ctx.beginPath();
      ctx.moveTo(-this.r * 0.2, -this.r * 0.1 + i * this.r * 0.1);
      ctx.lineTo(this.r * 0.2, -this.r * 0.1 + i * this.r * 0.1);
      ctx.stroke();
    }
    
    // 눈 그리기
    ctx.fillStyle = this.eyeColor;
    ctx.beginPath();
    ctx.arc(-this.r * 0.1, -this.r * 0.25, this.r * 0.05, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(this.r * 0.1, -this.r * 0.25, this.r * 0.05, 0, Math.PI * 2);
    ctx.fill();
    
    // 더듬이 그리기
    ctx.strokeStyle = this.antennaeColor;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-this.r * 0.15, -this.r * 0.3);
    ctx.lineTo(-this.r * 0.25, -this.r * 0.4);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(this.r * 0.15, -this.r * 0.3);
    ctx.lineTo(this.r * 0.25, -this.r * 0.4);
    ctx.stroke();
    
    // 더듬이 끝부분
    ctx.fillStyle = this.antennaeColor;
    ctx.beginPath();
    ctx.arc(-this.r * 0.25, -this.r * 0.4, this.r * 0.02, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(this.r * 0.25, -this.r * 0.4, this.r * 0.02, 0, Math.PI * 2);
    ctx.fill();
    
    // 다리 그리기 (더 가늘고 모기다운 모습)
    ctx.strokeStyle = this.legColor;
    ctx.lineWidth = 1;
    
    // 앞다리 (더 가늘고 길게)
    ctx.beginPath();
    ctx.moveTo(-this.r * 0.06, -this.r * 0.06);
    ctx.lineTo(-this.r * 0.3, -this.r * 0.2);
    ctx.lineTo(-this.r * 0.45, -this.r * 0.35);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(this.r * 0.06, -this.r * 0.06);
    ctx.lineTo(this.r * 0.3, -this.r * 0.2);
    ctx.lineTo(this.r * 0.45, -this.r * 0.35);
    ctx.stroke();
    
    // 중간다리 (더 가늘고 길게)
    ctx.beginPath();
    ctx.moveTo(-this.r * 0.06, 0);
    ctx.lineTo(-this.r * 0.35, -this.r * 0.15);
    ctx.lineTo(-this.r * 0.5, -this.r * 0.3);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(this.r * 0.06, 0);
    ctx.lineTo(this.r * 0.35, -this.r * 0.15);
    ctx.lineTo(this.r * 0.5, -this.r * 0.3);
    ctx.stroke();
    
    // 뒷다리 (더 가늘고 길게)
    ctx.beginPath();
    ctx.moveTo(-this.r * 0.06, this.r * 0.06);
    ctx.lineTo(-this.r * 0.38, -this.r * 0.05);
    ctx.lineTo(-this.r * 0.55, -this.r * 0.2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(this.r * 0.06, this.r * 0.06);
    ctx.lineTo(this.r * 0.38, -this.r * 0.05);
    ctx.lineTo(this.r * 0.55, -this.r * 0.2);
    ctx.stroke();
    
    // 입 부분 (흡혈관)
    ctx.strokeStyle = '#8B0000';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -this.r * 0.15);
    ctx.lineTo(0, -this.r * 0.35);
    ctx.stroke();
    
    // 몸체에 세로 줄무늬 (현실적인 모기 패턴)
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.3)';
    ctx.lineWidth = 1;
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.moveTo(-this.r * 0.2, -this.r * 0.1 + i * this.r * 0.1);
      ctx.lineTo(this.r * 0.2, -this.r * 0.1 + i * this.r * 0.1);
      ctx.stroke();
    }
    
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

// ✅ 모기 생성 (하드모드에서는 두 개 동시 생성)
let lastSpawnType = 2; // 직전 스폰 타입 (초기값 2로 두면 첫 스폰은 1)

function spawnMosquito() {
  if (isPlaying && mosquitoes.length < settings.maxMosquitoes) {
    if (gameDifficulty === 'hard') {
      // 하드모드: 빨간색(type 1)과 파란색(type 2) 모기를 동시에 생성
      // 하지만 최대 개수 제한을 고려하여 생성
      if (mosquitoes.length + 2 <= settings.maxMosquitoes) {
        mosquitoes.push(new Mosquito(1)); // 빨간색 모기
        mosquitoes.push(new Mosquito(2)); // 파란색 모기
      } else if (mosquitoes.length < settings.maxMosquitoes) {
        // 공간이 하나만 남은 경우 랜덤하게 하나만 생성
        const randomType = Math.random() < 0.5 ? 1 : 2;
        mosquitoes.push(new Mosquito(randomType));
      }
    } else {
      // 쉬움/보통 모드: 번갈아가며 하나씩 생성
      const nextType = lastSpawnType === 1 ? 2 : 1;
      mosquitoes.push(new Mosquito(nextType));
      lastSpawnType = nextType;
    }
  }
}

// ✅ 주먹(쥐기) 판정 함수 (한 손만으로 가능)
function detectGrab(singleHand, threshold = FIST_THRESHOLD_BASE) {
    if (!singleHand) return null;
    const now = Date.now();
    if (now - lastGrabTime < grabCooldown) return null;

    // 손목과 손가락 끝 좌표
    const wrist = singleHand[0];
    const tips = [singleHand[4], singleHand[8], singleHand[12], singleHand[16], singleHand[20]]; // 엄지 포함 5개 끝점

    // 손목-손가락끝 평균 거리 (정규화 좌표)
    let sum = 0;
    for (const t of tips) {
        const dx = t.x - wrist.x;
        const dy = t.y - wrist.y;
        sum += Math.sqrt(dx*dx + dy*dy);
    }
    const avgDist = sum / tips.length;

    if (avgDist < threshold) {
        lastGrabTime = now;
        return { x: singleHand[9].x, y: singleHand[9].y }; // 기준점: 중지 MCP 부근(손바닥 중심 대용)
    }
    return null;
}

// 정규화 좌표 → 캔버스 좌표 (손가락 공용)
function normToCanvas(normX, normY) {
    const mobile = isMobile();
    const landscape = isLandscape();
    const video = document.getElementById('video');
    if (mobile && video && video.videoWidth && video.videoHeight) {
        let correctionX = 1.0, correctionY = 1.0;
        if (landscape) {
            const videoAspect = video.videoWidth / video.videoHeight;
            const canvasAspect = canvas.width / canvas.height;
            if (Math.abs(videoAspect - canvasAspect) > 0.1) {
                if (videoAspect > canvasAspect) correctionX = canvasAspect / videoAspect;
                else correctionY = videoAspect / canvasAspect;
            }
        }
        let canvasX = normX * canvas.width * correctionX;
        let canvasY = normY * canvas.height * correctionY;
        if (landscape) {
            const scaleFactor = Math.min(canvas.width / 1200, canvas.height / 800);
            canvasX += MP_OFFSET_X * scaleFactor;
            canvasY += MP_OFFSET_Y * scaleFactor;
        }
        return { x: canvas.width - canvasX, y: canvasY };
    }
    return { x: canvas.width - (normX * canvas.width), y: normY * canvas.height };
}

// ✅ 손가락에 모기가 닿기만 해도 잡히는 판정 (주먹 불필요)
function checkCollision(hands, handednessList) {
    if (!hands || !hands.length) return;

    const TOUCH_RADIUS_MULT = 2.5;
    const FINGER_TIP_INDICES = [4, 8, 12, 16, 20];

    const handFingerPoints = [];
    for (let i = 0; i < hands.length; i++) {
        const hand = hands[i];
        if (!hand || hand.length < 21) continue;
        let grabHand = (handednessList && handednessList[i] && handednessList[i].label) ? handednessList[i].label : (i === 0 ? 'Right' : 'Left');
        if (INVERT_HANDEDNESS) grabHand = grabHand === 'Left' ? 'Right' : 'Left';
        const points = [];
        for (const idx of FINGER_TIP_INDICES) {
            const p = normToCanvas(hand[idx].x, hand[idx].y);
            points.push(p);
        }
        handFingerPoints.push({ hand: grabHand, points });
    }

    if (handFingerPoints.length === 0) return;

    mosquitoes = mosquitoes.filter(mosquito => {
        for (const { hand, points } of handFingerPoints) {
            const canCatch = (hand === 'Left' && mosquito.type === 1) || (hand === 'Right' && mosquito.type === 2);
            if (!canCatch) continue;
            const hitRadius = mosquito.r * TOUCH_RADIUS_MULT;
            for (const pt of points) {
                const dx = pt.x - mosquito.x;
                const dy = pt.y - mosquito.y;
                if (Math.sqrt(dx * dx + dy * dy) < hitRadius) {
                    playHitSound();
                    score += 10;
                    scoreText.textContent = `점수: ${score}`;
                    successfulCuts++;
                    totalCuts++;
                    createBloodParticles(mosquito.x, mosquito.y);
                    stopMosquitoFlySound();
                    setTimeout(() => {
                        if (isPlaying && mosquitoes.length === 0) {
                            spawnMosquito();
                            playMosquitoFlySound();
                        }
                    }, 400);
                    return false;
                }
            }
        }
        return true;
    });

    // 모기가 화면 밖으로 나가면 실패로 카운트
    mosquitoes = mosquitoes.filter(mosquito => {
        if (mosquito.x < -mosquito.r || mosquito.x > canvas.width + mosquito.r || 
            mosquito.y < -mosquito.r || mosquito.y > canvas.height + mosquito.r) {
            missedCuts++;
            totalCuts++;
            // 모기가 화면 밖으로 나간 경우 피드백 표시
            showMissFeedback(canvas.width / 2, canvas.height / 2, '모기가 도망갔습니다! 더 빠르게 잡아보세요!');
            // 모기가 나가면 사운드 정지
            stopMosquitoFlySound();
            setTimeout(() => {
                if (isPlaying && mosquitoes.length === 0) {
                    spawnMosquito();
                    // 모기가 다시 생성되면 사운드 재생
                    playMosquitoFlySound();
                }
            }, 300);
            return false;
        }
        return true;
    });
}

// 모기 놓침 피드백 표시 함수
function showMissFeedback(x, y, message) {
    missFeedback.show = true;
    missFeedback.message = message;
    missFeedback.x = x;
    missFeedback.y = y;
    missFeedback.time = Date.now();
}

// ✅ 게임 시작
function startGame() {
  // 게임 시작 시 캔버스 크기 재조정 (가로 모드 고려)
  resizeCanvas();
  
  isPlaying = true;
  score = 0;
  timeLeft = settings.timeLimit;
  mosquitoes = [];
  particles = [];
  
  // 사운드 시스템 초기화
  initSounds();
  
  // 모기 날아다니는 소리 시작
  playMosquitoFlySound();
  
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
  
  scoreText.textContent = "점수: 0";
  startScreen.style.display = "none";
  retryBtn.style.display = "none";
  rankEl.classList.remove('show');  // 랭킹 숨기기
  
  // 이전 타이머 제거
  if (mosquitoSpawnTimer) clearInterval(mosquitoSpawnTimer);
  if (gameTimer) clearInterval(gameTimer);
  
  // 첫 번째 모기 즉시 생성
  spawnMosquito();
  // 첫 모기 생성 시 사운드 재생
  playMosquitoFlySound();
  
  // 모기 생성 타이머 (하드모드에서는 주기적으로 모기 생성)
  if (gameDifficulty === 'hard') {
    mosquitoSpawnTimer = setInterval(() => {
      spawnMosquito();
      // 모기가 생성되면 사운드 재생
      playMosquitoFlySound();
    }, settings.fruitSpawnRate);
  }
  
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
  clearInterval(mosquitoSpawnTimer);
  
  // 모기 날아다니는 소리 정지
  stopMosquitoFlySound();
  
  // 게임 통계 계산
  const gameEndTime = Date.now();
  const playTime = Math.round((gameEndTime - gameStartTime) / 1000); // 초 단위
  const accuracy = totalCuts > 0 ? Math.round((successfulCuts / totalCuts) * 100) : 0;
  const tempo = totalCuts > 0 ? Math.round(totalCuts / (playTime / 60)) : 0; // 분당 컷 수
  
  // 로그인된 사용자인지 확인
  let userName = null;
  
  try {
    // Firebase Auth에서 현재 사용자 확인
    if (window.firebase && window.firebase.auth && window.firebase.auth().currentUser) {
      const user = window.firebase.auth().currentUser;
      userName = user.displayName || user.email.split('@')[0];
      console.log('로그인된 사용자:', userName);
      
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
        gameName: '모기 헌터 게임',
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
      
      // 컨디션 데이터 업데이트
      (async () => {
        try {
          const { updateConditionAfterGame } = await import('../FEGjs/condition-adapter.js');
          await updateConditionAfterGame('mosquito_game', score, gameDifficulty);
        } catch (error) {
          console.log('컨디션 업데이트 실패:', error);
        }
      })();
    } else {
      // 로컬 스토리지에서 사용자 정보 확인
      const userInfo = localStorage.getItem('userInfo');
      if (userInfo) {
        const userData = JSON.parse(userInfo);
        userName = userData.displayName || userData.username || userData.email?.split('@')[0];
        console.log('로컬 사용자 정보:', userData);
        
        // uid가 있으면 Firebase에 저장 시도
        if (userData.uid) {
          const playTime = gameStartTime ? Math.round((Date.now() - gameStartTime) / 1000) : 0;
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
          
          saveDetailedGameRecord(userData.uid, {
            gameName: '모기 헌터 게임',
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
          
          // ML 데이터 업데이트
          (async () => {
            try {
              const { updateMLDataAfterGame } = await import('../FEGjs/ml-difficulty-adapter.js');
              await updateMLDataAfterGame('mosquito_game', {
                score,
                accuracy,
                playTime,
                totalCuts,
                successfulCuts,
                missedCuts,
                tempo,
                difficulty: gameDifficulty
              });
            } catch (error) {
              console.log('ML 데이터 업데이트 실패:', error);
              // ML 실패 시 컨디션 업데이트 시도
              try {
                const { updateConditionAfterGame } = await import('../FEGjs/condition-adapter.js');
                await updateConditionAfterGame('mosquito_game', score, gameDifficulty);
              } catch (conditionError) {
                console.log('컨디션 업데이트 실패:', conditionError);
              }
            }
          })();
        }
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
  console.log('🔥 saveDetailedGameRecord 함수 호출됨:', { userId, score: gameData.score });
  try {
    // Firebase v8 호환성 확인 (window.firebase 또는 전역 firebase 모두 확인)
    const firebaseInstance = window.firebase || (typeof firebase !== 'undefined' ? firebase : null);
    if (!firebaseInstance || !firebaseInstance.firestore) {
      console.warn('⚠️ Firebase Firestore를 사용할 수 없습니다.');
      return;
    }
    
    const db = firebaseInstance.firestore();
    
    // db 객체가 올바른지 확인
    if (!db || typeof db.collection !== 'function') {
      console.error('❌ Firestore 인스턴스가 올바르지 않습니다:', db);
      return;
    }
    
    console.log('✅ Firebase 확인 완료, 저장 시작...');
    
    // 먼저 필요한 문서들을 읽어옴 (배치 작업 전에)
    const gameId = 'mosquito_game'; // 모기 헌터 게임 ID
    
    // 서브컬렉션 접근 확인
    if (typeof db.collection !== 'function') {
      console.error('❌ db.collection이 함수가 아닙니다:', typeof db.collection);
      return;
    }
    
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
      createdAt: firebaseInstance.firestore.FieldValue.serverTimestamp()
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
      lastPlayed: firebaseInstance.firestore.FieldValue.serverTimestamp()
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
        createdAt: firebaseInstance.firestore.FieldValue.serverTimestamp(),
        lastPointsUpdate: firebaseInstance.firestore.FieldValue.serverTimestamp()
      }, { merge: true });
    } else {
      batch.update(profileRef, {
        points: newTotalPoints,
        availableScore: newAvailableScore,
        lastPointsUpdate: firebaseInstance.firestore.FieldValue.serverTimestamp()
      });
    }
    
    // 4. registeredUsers 컬렉션의 totalScore 및 gameScores 업데이트 (랭킹용)
    try {
      const registeredUserRef = firebaseInstance.firestore().collection('registeredUsers').doc(userId);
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
          lastGamePlayed: firebaseInstance.firestore.FieldValue.serverTimestamp()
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
            registeredAt: firebaseInstance.firestore.FieldValue.serverTimestamp(),
            isActive: true,
            lastGamePlayed: firebaseInstance.firestore.FieldValue.serverTimestamp()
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
      totalScore: newTotalScore
    });
  } catch (error) {
    console.error('❌ 게임 기록 저장 실패:', error);
    console.error('에러 상세:', error.message, error.stack);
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
  
  if (isPlaying) {
    // 모기 업데이트 및 그리기
    mosquitoes = mosquitoes.filter(m => m.x > -m.r && m.x < canvas.width + m.r && 
                                      m.y > -m.r && m.y < canvas.height + m.r);
    mosquitoes.forEach(mosquito => {
      mosquito.update();
      mosquito.draw();
    });
    
    // 피 파티클 업데이트 및 그리기
    particles = particles.filter(p => !p.isDead());
    particles.forEach(particle => {
      particle.update();
      particle.draw();
    });
    
    // 잡기 피드백 (주먹)
    if (Date.now() - clapFeedbackTime < 200 && showClapFeedback) {
      ctx.save();
      ctx.scale(-1, 1);
      ctx.fillStyle = 'rgba(0, 255, 255, 0.35)';
      ctx.font = 'bold 48px Arial';
      ctx.textAlign = 'center';
      ctx.fillText('✊ 잡았다!', -canvas.width / 2, canvas.height / 2);
      ctx.restore();
    } else if (showClapFeedback) {
      showClapFeedback = false;
    }
    
    // 모기 놓침 피드백 표시
    if (missFeedback.show && Date.now() - missFeedback.time < missFeedback.duration) {
      const elapsed = Date.now() - missFeedback.time;
      const alpha = 1 - (elapsed / missFeedback.duration); // 페이드 아웃
      
      ctx.save();
      ctx.scale(-1, 1);
      
      // 배경 박스
      ctx.fillStyle = `rgba(255, 100, 100, ${alpha * 0.8})`;
      ctx.strokeStyle = `rgba(255, 0, 0, ${alpha})`;
      ctx.lineWidth = 3;
      
      // 텍스트 크기 측정
      ctx.font = 'bold 28px "Noto Sans KR", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const textMetrics = ctx.measureText(missFeedback.message);
      const textWidth = textMetrics.width;
      const textHeight = 40;
      const padding = 20;
      
      // 박스 그리기
      const boxX = -missFeedback.x;
      const boxY = missFeedback.y - 80; // 모기 위쪽에 표시
      const boxWidth = textWidth + padding * 2;
      const boxHeight = textHeight + padding * 2;
      
      ctx.fillRect(boxX - boxWidth / 2, boxY - boxHeight / 2, boxWidth, boxHeight);
      ctx.strokeRect(boxX - boxWidth / 2, boxY - boxHeight / 2, boxWidth, boxHeight);
      
      // 텍스트 그리기
      ctx.fillStyle = `rgba(255, 255, 255, ${alpha})`;
      ctx.fillText(missFeedback.message, boxX, boxY);
      
      // 화살표 표시 (모기 방향) - 미러링 고려
      ctx.strokeStyle = `rgba(255, 0, 0, ${alpha})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      const arrowStartX = boxX;
      const arrowStartY = boxY + boxHeight / 2;
      const arrowEndX = -missFeedback.x; // 미러링된 좌표
      const arrowEndY = missFeedback.y - 40;
      ctx.moveTo(arrowStartX, arrowStartY);
      ctx.lineTo(arrowEndX, arrowEndY);
      ctx.stroke();
      
      // 화살표 끝부분 그리기
      const angle = Math.atan2(arrowEndY - arrowStartY, arrowEndX - arrowStartX);
      ctx.beginPath();
      ctx.moveTo(arrowEndX, arrowEndY);
      ctx.lineTo(
        arrowEndX - Math.cos(angle - Math.PI / 6) * 10,
        arrowEndY - Math.sin(angle - Math.PI / 6) * 10
      );
      ctx.moveTo(arrowEndX, arrowEndY);
      ctx.lineTo(
        arrowEndX - Math.cos(angle + Math.PI / 6) * 10,
        arrowEndY - Math.sin(angle + Math.PI / 6) * 10
      );
      ctx.stroke();
      
      ctx.restore();
    } else if (missFeedback.show) {
      missFeedback.show = false;
    }
  }

  if (results.multiHandLandmarks) {
    checkCollision(results.multiHandLandmarks, results.multiHandedness);
    
    // 디버깅: 박수 위치 표시
    if (results.multiHandLandmarks.length >= 2) {
      const leftHand = results.multiHandLandmarks[0];
      const rightHand = results.multiHandLandmarks[1];
      
      // 더 정확한 손바닥 중심점 계산 (손가락 끝부분들만 사용)
      const leftIndexFinger = leftHand[8];   // 검지 끝
      const leftMiddleFinger = leftHand[12]; // 중지 끝
      const leftRingFinger = leftHand[16];   // 약지 끝
      const leftPinky = leftHand[20];        // 소지 끝
      
      const rightIndexFinger = rightHand[8];   // 검지 끝
      const rightMiddleFinger = rightHand[12]; // 중지 끝
      const rightRingFinger = rightHand[16];   // 약지 끝
      const rightPinky = rightHand[20];        // 소지 끝
      
      // 손바닥 중심점 (손가락 끝부분들의 중심)
      const leftPalmX = (leftIndexFinger.x + leftMiddleFinger.x + leftRingFinger.x + leftPinky.x) / 4;
      const leftPalmY = (leftIndexFinger.y + leftMiddleFinger.y + leftRingFinger.y + leftPinky.y) / 4;
      const rightPalmX = (rightIndexFinger.x + rightMiddleFinger.x + rightRingFinger.x + rightPinky.x) / 4;
      const rightPalmY = (rightIndexFinger.y + rightMiddleFinger.y + rightRingFinger.y + rightPinky.y) / 4;
      
      // 미디어파이프 좌표를 캔버스 좌표로 변환 (좌우 반전 고려 + 보정)
      const clapX = (1 - (leftPalmX + rightPalmX) / 2) * canvas.width;
      const clapY = (leftPalmY + rightPalmY) / 2 * canvas.height;
      
      // 좌표 보정 (미디어파이프 오차 보정)
      const correctedClapX = clapX + MP_OFFSET_X;
      const correctedClapY = clapY - MP_OFFSET_Y;
      
      // 디버깅용 색깔 원들은 제거 (미디어파이프 손 랜드마크만 표시)
    }
    
    for (let i = 0; i < results.multiHandLandmarks.length; i++) {
      const landmarks = results.multiHandLandmarks[i];
      
      // 손 구분: MediaPipe는 일반적으로 오른손을 먼저, 왼손을 나중에 인식
      // 하지만 더 정확한 구분을 위해 handedness 정보 사용
      let handColor = "#00fff2"; // 기본 색상
      
      if (results.multiHandedness && results.multiHandedness[i]) {
        const handedness = results.multiHandedness[i].label;
        if (handedness === "Right") {
          handColor = "#FF0000"; // 빨간색 (오른손)
        } else if (handedness === "Left") {
          handColor = "#0000FF"; // 파란색 (왼손)
        }
      } else {
        // handedness 정보가 없을 경우 순서로 구분
        if (i === 0) {
          handColor = "#FF0000"; // 첫 번째 손 - 빨간색 (보통 오른손)
        } else {
          handColor = "#0000FF"; // 두 번째 손 - 파란색 (보통 왼손)
        }
      }
      
      // 오프셋이 적용된 랜드마크 생성
      const offsetLandmarks = landmarks.map(landmark => {
        // 미디어파이프 좌표를 캔버스 좌표로 변환 후 오프셋 적용 (좌우 반전 없이)
        const canvasX = landmark.x * canvas.width;
        const canvasY = landmark.y * canvas.height;
        
        // 오프셋 적용
        const offsetX = canvasX + MP_OFFSET_X;
        const offsetY = canvasY - MP_OFFSET_Y;
        
        // 다시 정규화된 좌표로 변환
        return {
          x: offsetX / canvas.width,
          y: offsetY / canvas.height
        };
      });
      
      drawConnectors(ctx, offsetLandmarks, HAND_CONNECTIONS, 
        { color: handColor, lineWidth: 2 });
      drawLandmarks(ctx, offsetLandmarks, 
        { color: handColor, radius: 3 });
    }
  }

  ctx.restore();
});

// ✅ 카메라 시작 (PC/모바일/가로 모드 자동 감지)
function initializeCamera() {
    const mobile = isMobile();
    const landscape = isLandscape();
    
    let cameraWidth, cameraHeight;
    const viewport = getMobileScreenSize();
    
    if (mobile) {
        if (landscape) {
            // 모바일 가로 모드: 가로 해상도 우선
        cameraWidth = Math.min(1280, viewport.width);
        cameraHeight = Math.min(720, viewport.height);
        // 가로 모드에서는 16:9 비율을 "화면 안"에서 유지 (커지지 않게)
        const ratio = 16 / 9;
        if (cameraWidth / cameraHeight > ratio) {
          cameraWidth = Math.round(cameraHeight * ratio);
        } else {
          cameraHeight = Math.round(cameraWidth / ratio);
        }
        } else {
            // 모바일 세로 모드: 세로 해상도 우선
        cameraWidth = Math.min(640, viewport.width);
        cameraHeight = Math.min(480, viewport.height);
        }
    } else {
        // PC 버전: 고해상도
        cameraWidth = 1200;
        cameraHeight = 800;
    }
    
    console.log('📷 카메라 초기화:', {
        device: mobile ? '모바일' : 'PC',
        mode: landscape ? '가로' : '세로',
        resolution: `${cameraWidth}x${cameraHeight}`
    });
    
    const camera = new Camera(video, {
        onFrame: async () => {
            try {
                await hands.send({ image: video });
            } catch (error) {
                console.warn('⚠️ 카메라 프레임 처리 오류:', error);
            }
        },
        width: cameraWidth,
        height: cameraHeight,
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
    
    return camera;
}

const camera = initializeCamera();

// 화면 방향 변경 시 카메라 재초기화 (모바일)
window.addEventListener('orientationchange', () => {
    setTimeout(() => {
        if (isMobile() && camera) {
            console.log('🔄 화면 방향 변경, 카메라 재초기화');
            try {
                camera.stop();
            } catch (e) {
                console.log('카메라 정지 중 오류:', e);
            }
            // 카메라는 자동으로 재시작되므로 별도 처리 불필요
        }
    }, 500);
});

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

// 사운드 토글 버튼
if (soundToggleBtn) {
  soundToggleBtn.addEventListener('click', () => {
    toggleSound();
  });
}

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

// 컨디션 기반 난이도 조정 정보 표시
async function showConditionInfo() {
  try {
    const { getConditionInfo } = await import('../FEGjs/condition-adapter.js');
    const conditionInfo = await getConditionInfo('mosquito_game');
    
    if (!conditionInfo || !conditionInfo.recommendedDifficulty) {
      return;
    }
    
    // 난이도가 자동 조정되었을 때만 표시
    if (conditionInfo.recommendedDifficulty !== currentDifficulty) {
      const conditionBadge = document.createElement('div');
      conditionBadge.className = 'condition-badge';
      conditionBadge.style.cssText = `
        position: absolute;
        top: 20%;
        left: 50%;
        transform: translate(-50%, 0);
        background: rgba(52, 152, 219, 0.9);
        color: white;
        padding: 15px 25px;
        border-radius: 10px;
        font-size: 1em;
        text-align: center;
        z-index: 102;
        box-shadow: 0 4px 15px rgba(52, 152, 219, 0.3);
        max-width: 90%;
      `;
      
      const conditionEmoji = {
        'excellent': '🌟',
        'good': '👍',
        'normal': '😊',
        'poor': '😔',
        'bad': '😢'
      };
      
      const difficultyNames = {
        'easy': '쉬움',
        'normal': '보통',
        'hard': '어려움'
      };
      
      conditionBadge.innerHTML = `
        <div style="font-size: 1.3em; margin-bottom: 8px;">
          ${conditionEmoji[conditionInfo.condition] || '🎯'} 컨디션 기반 난이도 조정
        </div>
        <div style="font-size: 0.9em; opacity: 0.9;">
          추천 난이도: <strong>${difficultyNames[conditionInfo.recommendedDifficulty]}</strong>
        </div>
        <div style="font-size: 0.8em; margin-top: 5px; opacity: 0.8;">
          ${conditionInfo.reason || ''}
        </div>
      `;
      
      startScreen.appendChild(conditionBadge);
      
      // 5초 후 자동 제거
      setTimeout(() => {
        conditionBadge.style.opacity = '0';
        conditionBadge.style.transition = 'opacity 0.5s';
        setTimeout(() => conditionBadge.remove(), 500);
      }, 5000);
    }
  } catch (error) {
    console.log('컨디션 정보 표시 실패:', error);
  }
}

// 게임 초기화 완료 후 컨디션 정보 표시
window.gameInitialized = function() {
  showConditionInfo();
};


