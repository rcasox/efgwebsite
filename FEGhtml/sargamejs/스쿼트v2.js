const video = document.getElementById("video");
const canvas = document.getElementById("canvas");
const ctx = canvas.getContext("2d");

// 미니 맵 관련 요소
const miniMapCanvas = document.getElementById("miniMapCanvas");
const miniMapCtx = miniMapCanvas.getContext("2d");
const miniMapContainer = document.getElementById("miniMapContainer");

const scoreText = document.getElementById("score");
const timerText = document.getElementById("timer");
const rankEl = document.getElementById("ranking");
const startScreen = document.getElementById("startScreen");
const startBtn = document.getElementById("startBtn");
const retryBtn = document.getElementById("retryBtn");
const rankingBtn = document.getElementById("rankingBtn");
const guideScreen = document.getElementById("guideScreen");
const closeGuideBtn = document.getElementById("closeGuideBtn");
const bgm = document.getElementById("bgm");

let score = 0;
let timeLeft = 60; // 매트로놈 게임은 더 긴 시간
let isPlaying = false;
let gameTimer;
let metronomeTimer;

// 매트로놈 관련 변수
let currentBPM = 60; // 기본 BPM (분당 박자 수)
let beatInterval = 0; // 박자 간격 (ms)
let lastBeatTime = 0;
let nextBeatTime = 0;
let beatCount = 0;
let isSquatDown = false;
let squatStartTime = 0;
let perfectSquats = 0;
let totalBeats = 0;

// 게임 상태 변수
let gameStartTime;
let gameDifficulty = 'normal';

// 매트로놈 시각적 요소
let beatCircleSize = 50;
let beatCircleMaxSize = 100;
let beatAnimation = 0;



// 캔버스 크기 설정
canvas.width = 1200;
canvas.height = 800;

// 미니 맵 캔버스 크기 설정 (컨테이너 크기에 맞춤)
function resizeMiniMap() {
    const container = miniMapContainer;
    const rect = container.getBoundingClientRect();
    miniMapCanvas.width = rect.width;
    miniMapCanvas.height = rect.height;
}
resizeMiniMap();
window.addEventListener('resize', resizeMiniMap);

// 미니 맵 확대/축소 기능
let isMiniMapExpanded = false;
miniMapContainer.addEventListener('click', () => {
    isMiniMapExpanded = !isMiniMapExpanded;
    if (isMiniMapExpanded) {
        miniMapContainer.classList.add('expanded');
        resizeMiniMap();
    } else {
        miniMapContainer.classList.remove('expanded');
        resizeMiniMap();
    }
});

// 매트로놈 BPM 설정 함수
function setBPM(bpm) {
    currentBPM = bpm;
    beatInterval = 60000 / bpm; // BPM을 밀리초 간격으로 변환
    console.log(`BPM 설정: ${bpm}, 박자 간격: ${beatInterval}ms`);
}

// 매트로놈 시작 함수
function startMetronome() {
    setBPM(currentBPM);
    lastBeatTime = performance.now();
    nextBeatTime = lastBeatTime + beatInterval;
    beatCount = 0;
    
    // 매트로놈 타이머 시작
    metronomeTimer = setInterval(() => {
        const currentTime = performance.now();
        if (currentTime >= nextBeatTime) {
            onBeat();
            nextBeatTime += beatInterval;
            beatCount++;
        }
    }, 10); // 10ms마다 체크
}

// 매트로놈 정지 함수
function stopMetronome() {
    if (metronomeTimer) {
        clearInterval(metronomeTimer);
        metronomeTimer = null;
    }
}

// 박자 발생 시 호출되는 함수
function onBeat() {
    totalBeats++;
    beatAnimation = 1.0; // 애니메이션 시작
    
    // 메트로눔 비프음 제거됨 - 배경음악만 재생
    
    console.log(`박자 ${beatCount}: ${performance.now().toFixed(2)}ms`);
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

// 난이도 설정 (매트로놈 게임용)
const difficultySettings = {
    easy: {
        bpm: 40,        // 느린 BPM
        timeLimit: 90,  // 더 긴 시간
        perfectTiming: 200, // 완벽한 타이밍 허용 범위 (ms)
        goodTiming: 400,    // 좋은 타이밍 허용 범위 (ms)
        scoreMultiplier: 1
    },
    normal: {
        bpm: 60,        // 보통 BPM
        timeLimit: 60,
        perfectTiming: 150,
        goodTiming: 300,
        scoreMultiplier: 1.5
    },
    hard: {
        bpm: 80,       // 빠른 BPM
        timeLimit: 45,
        perfectTiming: 100,
        goodTiming: 200,
        scoreMultiplier: 2
    }
};

const difficultyDescriptions = {
    easy: "느린 리듬(60 BPM)으로 편안하게 스쿼트를 연습할 수 있습니다.",
    normal: "적당한 리듬(80 BPM)으로 균형잡힌 운동 강도를 제공합니다.",
    hard: "빠른 리듬(100 BPM)으로 높은 집중력과 정확성이 필요합니다!"
};

// 무릎 각도 계산 함수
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

// 스쿼트 자세 감지 함수 (더 유연한 인식)
function detectSquat(poseLandmarks) {
    if (!poseLandmarks) return { isSquat: false, squatDepth: 0 };
    
    const leftHip = poseLandmarks[23];
    const rightHip = poseLandmarks[24];
    const leftKnee = poseLandmarks[25];
    const rightKnee = poseLandmarks[26];
    const leftAnkle = poseLandmarks[27];
    const rightAnkle = poseLandmarks[28];
    
    // 일부 랜드마크만 있어도 인식 가능하도록 개선
    let kneeAngles = [];
    let hipHeights = [];
    
    // 왼쪽 다리 인식 가능 여부 확인
    if (leftHip && leftKnee && leftAnkle) {
    const leftKneeAngle = calculateAngle(leftHip, leftKnee, leftAnkle);
        kneeAngles.push(leftKneeAngle);
        hipHeights.push(leftHip.y);
    }
    
    // 오른쪽 다리 인식 가능 여부 확인
    if (rightHip && rightKnee && rightAnkle) {
    const rightKneeAngle = calculateAngle(rightHip, rightKnee, rightAnkle);
        kneeAngles.push(rightKneeAngle);
        hipHeights.push(rightHip.y);
    }
    
    // 최소한 한쪽 다리라도 인식되어야 함
    if (kneeAngles.length === 0) {
        return { isSquat: false, squatDepth: 0 };
    }
    
    // 평균 무릎 각도 계산
    const avgKneeAngle = kneeAngles.reduce((a, b) => a + b, 0) / kneeAngles.length;
    
    // 평균 엉덩이 높이 계산
    const hipHeight = hipHeights.length > 0 
        ? hipHeights.reduce((a, b) => a + b, 0) / hipHeights.length 
        : 0;
    
    // 스쿼트 판정: 무릎 각도가 120도 미만이면 스쿼트
    const isSquat = avgKneeAngle < 120;
    
    // 스쿼트 깊이 계산 (0-1 범위)
    const squatDepth = Math.max(0, Math.min(1, (180 - avgKneeAngle) / 90));
    
    return { isSquat, squatDepth, kneeAngle: avgKneeAngle, hipHeight };
}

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

// 화살표 이미지 로드
let arrowImage = new Image();
arrowImage.src = '../../image/arrow.png';
let arrowImageLoaded = false;
arrowImage.onload = () => {
    arrowImageLoaded = true;
    console.log('화살표 이미지 로드 완료');
};
arrowImage.onerror = () => {
    console.warn('화살표 이미지 로드 실패');
};

// DDR 노트 클래스 (3D 런웨이용 - 대각선 이동 및 크기 변화)
class DDRNote {
    constructor(lane) {
        this.lane = lane; // 0, 1, 2, 3 (4개 레인)
        this.progress = 0; // 진행률 (0.0 ~ 1.0)
        this.alpha = 1;
        this.isActive = true;
        this.isProcessed = false; // 판정 완료 여부 (중복 점수 방지)
        this.createdTime = Date.now();
        
        // 상단 시작점 (좁은 부분)
        const topWidth = canvas.width * 0.6;
        const topStartX = (canvas.width - topWidth) / 2;
        const laneTopWidth = topWidth / 4;
        this.topCenterX = topStartX + (laneTopWidth * lane) + (laneTopWidth / 2);
        this.topCenterY = 0;
        
        // 하단 끝점 (판정선 중앙) - 레인 정보를 사용하여 정확한 판정선 중앙 계산
        const judgmentLineY = canvas.height - 200;
        const bottomWidth = canvas.width * 0.9;
        const bottomStartX = (canvas.width - bottomWidth) / 2;
        const laneBottomWidth = bottomWidth / 4;
        
        // 각 레인의 판정선 위치 계산 (draw3DRunway와 동일한 로직)
        const topX1 = topStartX + (laneTopWidth * lane);
        const topX2 = topX1 + laneTopWidth;
        const bottomX1 = bottomStartX + (laneBottomWidth * lane);
        const bottomX2 = bottomX1 + laneBottomWidth;
        
        // 판정선에서의 레인 좌표 계산
        const judgmentX1 = topX1 + (bottomX1 - topX1) * (judgmentLineY / canvas.height);
        const judgmentX2 = topX2 + (bottomX2 - topX2) * (judgmentLineY / canvas.height);
        
        // 판정선 중앙 (정확한 위치)
        this.bottomCenterX = (judgmentX1 + judgmentX2) / 2;
        this.bottomCenterY = judgmentLineY;
        
        // 크기 범위 (상단 작게 → 하단 크게)
        this.minSize = 30; // 상단 크기
        this.maxSize = 80; // 하단 크기
        
        // DDR 방향별 색상: 왼쪽=빨강, 아래=노란색, 위=초록, 오른쪽=파랑
        this.directionColors = ['#FF0000', '#FFFF00', '#00FF00', '#0000FF']; // 빨강, 노랑, 초록, 파랑
        this.directionNames = ['왼쪽', '아래', '위', '오른쪽'];
        this.direction = this.directionNames[lane];
        this.arrowColor = this.directionColors[lane];
        
        // 폭발 효과 변수
        this.exploding = false;
        this.explosionTime = 0;
        this.explosionParticles = [];
    }
    
    update() {
        if (!isPlaying) return;
        
        // 폭발 효과 중이면 진행률 증가하지 않음
        if (this.exploding) {
            // 폭발 효과는 draw 함수에서 처리
            return;
        }
        
        // 진행률 증가 (noteSpeed 사용)
        const totalDistance = Math.abs(this.bottomCenterY - this.topCenterY);
        this.progress += noteSpeed / totalDistance;
        
        // 판정선을 지나치면 제거 (MISS 처리)
        if (this.progress >= 1.0) {
            this.isActive = false;
            this.isProcessed = true; // MISS 처리 완료 표시
            // MISS 시 콤보 초기화
            if (combo > 0) {
                combo = 0;
            }
        }
    }
    
    // 선형 보간 함수 (Lerp)
    lerp(start, end, t) {
        return start + (end - start) * t;
    }
    
    draw(ctx) {
        if (!this.isActive) return;
        
        ctx.save();
        ctx.globalAlpha = this.alpha;
        
        // 선형 보간으로 현재 위치 계산 (대각선 이동)
        const currentX = this.lerp(this.topCenterX, this.bottomCenterX, this.progress);
        const currentY = this.lerp(this.topCenterY, this.bottomCenterY, this.progress);
        
        // 크기 변화 (상단 작게 → 하단 크게)
        const currentSize = this.lerp(this.minSize, this.maxSize, this.progress);
        
        // 폭발 효과 중이면 폭발 그리기
        if (this.exploding) {
            this.drawExplosion(ctx, currentX, currentY, currentSize);
            return;
        }
        
        // 꼬리 효과 그리기 (화살표보다 먼저 그려야 뒤에 위치)
        this.drawTrail(ctx, currentX, currentY, currentSize);
        
        // DDR 스타일 화살표 그리기
        ctx.save();
        ctx.translate(currentX, currentY);
        
        // 화살표 방향에 따른 회전
        let rotation = 0;
        if (this.lane === 0) { // 왼쪽
            rotation = Math.PI; // 180도
        } else if (this.lane === 1) { // 아래
            rotation = Math.PI / 2; // 90도
        } else if (this.lane === 2) { // 위
            rotation = -Math.PI / 2; // -90도
        } else if (this.lane === 3) { // 오른쪽
            rotation = 0; // 0도
        }
        ctx.rotate(rotation);
        
        // 화살표 크기 조정
        const arrowScale = currentSize / 60;
        ctx.scale(arrowScale, arrowScale);
        
        // DDR 스타일 화살표 그리기 (굵은 테두리)
        const arrowSize = 60;
        
        // 배경 원 (색상 채우기)
        ctx.fillStyle = this.arrowColor;
        ctx.beginPath();
        ctx.arc(0, 0, arrowSize / 2, 0, Math.PI * 2);
        ctx.fill();
        
        // 굵은 검은색 테두리 (가독성)
        ctx.strokeStyle = '#000000';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.arc(0, 0, arrowSize / 2, 0, Math.PI * 2);
        ctx.stroke();
        
        ctx.restore();
        ctx.restore();
    }
    
    // 꼬리 효과 그리기 (3D 원근감 반영)
    drawTrail(ctx, currentX, currentY, currentSize) {
        const trailLength = 150; // 꼬리 길이 (픽셀)
        const trailSegments = 20; // 꼬리 세그먼트 수
        const trailColor = this.arrowColor;
        
        // 화살표가 내려오는 방향의 반대 방향 (위쪽)으로 꼬리 그리기
        // 현재 위치에서 위쪽으로 여러 점 계산
        const points = [];
        
        for (let i = 0; i <= trailSegments; i++) {
            const t = i / trailSegments; // 0.0 ~ 1.0
            const trailProgress = this.progress - (t * trailLength / Math.abs(this.bottomCenterY - this.topCenterY));
            
            // 진행률이 0보다 작으면 화면 밖이므로 건너뛰기
            if (trailProgress < 0) continue;
            
            // 꼬리 위치 계산 (원근감 반영)
            const trailX = this.lerp(this.topCenterX, this.bottomCenterX, trailProgress);
            const trailY = this.lerp(this.topCenterY, this.bottomCenterY, trailProgress);
            
            // 꼬리 크기 계산 (원근감에 따라 위쪽으로 갈수록 작아짐)
            const trailSize = this.lerp(this.minSize, this.maxSize, trailProgress);
            
            // 투명도 계산 (끝으로 갈수록 투명해짐)
            const alpha = (1 - t) * 0.8; // 최대 80% 투명도
            
            points.push({
                x: trailX,
                y: trailY,
                size: trailSize,
                alpha: alpha
            });
        }
        
        if (points.length < 2) return;
        
        // 꼬리 그리기 (사다리꼴 형태로 원근감 반영)
        ctx.save();
        
        // 레인 색상 추출
        const r = parseInt(trailColor.substr(1, 2), 16);
        const g = parseInt(trailColor.substr(3, 2), 16);
        const b = parseInt(trailColor.substr(5, 2), 16);
        
        // 각 세그먼트를 사다리꼴로 그리기
        for (let i = 0; i < points.length - 1; i++) {
            const p1 = points[i];
            const p2 = points[i + 1];
            
            // 세그먼트의 너비 계산 (원근감 반영)
            const width1 = p1.size * 0.8; // 현재 크기의 80%
            const width2 = p2.size * 0.8;
            
            // 레인 방향에 따른 꼬리 너비 조정
            // 레인의 기울기를 고려하여 좌우 너비 계산
            const laneTopWidth = canvas.width * 0.6 / 4;
            const laneBottomWidth = canvas.width * 0.9 / 4;
            const laneWidthAtP1 = this.lerp(laneTopWidth, laneBottomWidth, p1.y / canvas.height);
            const laneWidthAtP2 = this.lerp(laneTopWidth, laneBottomWidth, p2.y / canvas.height);
            
            // 꼬리 너비를 레인 너비에 맞춤
            const trailWidth1 = Math.min(width1, laneWidthAtP1 * 0.6);
            const trailWidth2 = Math.min(width2, laneWidthAtP2 * 0.6);
            
            // 그라데이션 생성
            const gradient = ctx.createLinearGradient(
                p1.x, p1.y,
                p2.x, p2.y
            );
            
            const alpha1 = p1.alpha;
            const alpha2 = p2.alpha;
            
            gradient.addColorStop(0, `rgba(${r}, ${g}, ${b}, ${alpha1})`);
            gradient.addColorStop(1, `rgba(${r}, ${g}, ${b}, ${alpha2})`);
            
            // 사다리꼴 형태로 꼬리 그리기
            ctx.fillStyle = gradient;
            ctx.beginPath();
            
            // 레인의 중심에서 좌우로 퍼지는 형태
            const offset1 = trailWidth1 / 2;
            const offset2 = trailWidth2 / 2;
            
            // 레인 방향에 따른 수직선 계산
            const dx = this.bottomCenterX - this.topCenterX;
            const dy = this.bottomCenterY - this.topCenterY;
            const angle = Math.atan2(dy, dx);
            const perpAngle = angle + Math.PI / 2; // 수직 각도
            
            // 사다리꼴의 4개 꼭짓점 계산
            const x1 = p1.x + Math.cos(perpAngle) * offset1;
            const y1 = p1.y + Math.sin(perpAngle) * offset1;
            const x2 = p1.x - Math.cos(perpAngle) * offset1;
            const y2 = p1.y - Math.sin(perpAngle) * offset1;
            const x3 = p2.x - Math.cos(perpAngle) * offset2;
            const y3 = p2.y - Math.sin(perpAngle) * offset2;
            const x4 = p2.x + Math.cos(perpAngle) * offset2;
            const y4 = p2.y + Math.sin(perpAngle) * offset2;
            
            ctx.moveTo(x1, y1);
            ctx.lineTo(x2, y2);
            ctx.lineTo(x3, y3);
            ctx.lineTo(x4, y4);
            ctx.closePath();
            ctx.fill();
        }
        
        ctx.restore();
    }
    
    // 폭발 효과 그리기
    drawExplosion(ctx, x, y, size) {
        this.explosionTime += 0.1;
        if (this.explosionTime > 1.0) {
            this.isActive = false;
            return;
        }
        
        const explosionSize = size * (1 + this.explosionTime * 2);
        const alpha = 1 - this.explosionTime;
        
        ctx.save();
        ctx.globalAlpha = alpha;
        
        // 폭발 원 (색상 퍼짐)
        const gradient = ctx.createRadialGradient(x, y, 0, x, y, explosionSize);
        gradient.addColorStop(0, this.arrowColor);
        gradient.addColorStop(0.5, this.arrowColor + '80');
        gradient.addColorStop(1, this.arrowColor + '00');
        
        ctx.fillStyle = gradient;
        ctx.beginPath();
        ctx.arc(x, y, explosionSize, 0, Math.PI * 2);
        ctx.fill();
        
        // 빛나는 효과
        ctx.strokeStyle = this.arrowColor;
        ctx.lineWidth = 10;
        ctx.shadowBlur = 30;
        ctx.shadowColor = this.arrowColor;
        
        for (let i = 0; i < 8; i++) {
            const angle = (Math.PI * 2 / 8) * i;
            const startX = x + Math.cos(angle) * (size / 2);
            const startY = y + Math.sin(angle) * (size / 2);
            const endX = x + Math.cos(angle) * explosionSize;
            const endY = y + Math.sin(angle) * explosionSize;
            
            ctx.beginPath();
            ctx.moveTo(startX, startY);
            ctx.lineTo(endX, endY);
            ctx.stroke();
        }
        
        ctx.shadowBlur = 0;
        ctx.restore();
    }
    
    // 폭발 효과 시작
    startExplosion() {
        this.exploding = true;
        this.explosionTime = 0;
    }
    
    getDistanceFromJudgmentLine() {
        const judgmentLineY = canvas.height - 200;
        const currentY = this.lerp(this.topCenterY, this.bottomCenterY, this.progress);
        return Math.abs(currentY - judgmentLineY);
    }
    
    isNearJudgmentLine(threshold = 80) {
        return this.getDistanceFromJudgmentLine() < threshold;
    }
    
    getCurrentX() {
        return this.lerp(this.topCenterX, this.bottomCenterX, this.progress);
    }
    
    getCurrentY() {
        return this.lerp(this.topCenterY, this.bottomCenterY, this.progress);
    }
}

// DDR 노트 배열
let ddrNotes = [];
let noteSpawnTimer = 0;
let noteSpawnInterval = 800; // 0.8초마다 노트 생성
let noteSpeed = 4; // 노트 떨어지는 속도 (어르신용 조절 가능)
let combo = 0; // 콤보 카운터
let maxCombo = 0; // 최대 콤보

// LSVT BIG: 좌우 교차 패턴을 위한 변수
let lastSpawnedLane = -1; // 마지막으로 생성된 레인

// 노트 생성 함수 (LSVT BIG: 좌우 교차 패턴 적용)
function spawnDDRNote() {
    if (!isPlaying) return;
    
    let targetLane;
    
    // LSVT BIG: 좌우 교차 패턴 (노란색 1번과 초록색 2번 번갈아)
    if (lastSpawnedLane === 1) {
        // 이전이 왼손 위(노랑)였으면 오른손 위(초록)로
        targetLane = 2;
    } else if (lastSpawnedLane === 2) {
        // 이전이 오른손 위(초록)였으면 왼손 위(노랑)로
        targetLane = 1;
    } else {
        // 처음이거나 다른 레인이었으면 랜덤하게 노랑(1) 또는 초록(2) 선택
        targetLane = Math.random() < 0.5 ? 1 : 2;
    }
    
    // 30% 확률로 다른 레인(빨강 0, 파랑 3)도 섞기 (다양성)
    if (Math.random() < 0.3) {
        targetLane = Math.random() < 0.5 ? 0 : 3;
    }
    
    lastSpawnedLane = targetLane;
    const note = new DDRNote(targetLane);
    ddrNotes.push(note);
}


// 3D 런웨이 그리기 함수
function draw3DRunway(ctx) {
    const judgmentLineY = canvas.height - 200;
    const numLanes = 4;
    const lanePositions = [];
    
    // 3D 원근감을 위한 설정
    const topWidth = canvas.width * 0.6; // 상단 너비
    const bottomWidth = canvas.width * 0.9; // 하단 너비
    const topY = 0;
    const bottomY = canvas.height;
    
    // 배경 그리기 (아주 어두운 색 - 고대비)
    const gradient = ctx.createLinearGradient(0, 0, 0, canvas.height);
    gradient.addColorStop(0, 'rgba(5, 5, 15, 1)');
    gradient.addColorStop(1, 'rgba(0, 0, 0, 1)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    
    // 격자무늬 그리기 (속도감 표현 - 더 밝게)
    ctx.strokeStyle = 'rgba(255, 255, 0, 0.3)'; // 네온 옐로우
    ctx.lineWidth = 1;
    for (let i = 0; i < 20; i++) {
        const y = (canvas.height / 20) * i;
        const width1 = topWidth + (bottomWidth - topWidth) * (y / canvas.height);
        const x1 = (canvas.width - width1) / 2;
        const x2 = x1 + width1;
        
        ctx.beginPath();
        ctx.moveTo(x1, y);
        ctx.lineTo(x2, y);
        ctx.stroke();
    }
    
    // 레인 그리기 (4개 레인, 사다리꼴 형태)
    const laneWidth = (bottomWidth - topWidth) / numLanes;
    
    for (let i = 0; i < numLanes; i++) {
        // 레인 경계 계산 (3D 원근감)
        const topX1 = (canvas.width - topWidth) / 2 + (topWidth / numLanes) * i;
        const topX2 = topX1 + (topWidth / numLanes);
        const bottomX1 = (canvas.width - bottomWidth) / 2 + (bottomWidth / numLanes) * i;
        const bottomX2 = bottomX1 + (bottomWidth / numLanes);
        
        // 레인 경계선 (DDR 스타일 색상: 왼쪽=빨강, 아래=노란색, 위=초록, 오른쪽=파랑)
        const ddrColors = ['#FF0000', '#FFFF00', '#00FF00', '#0000FF']; // 빨강, 노랑, 초록, 파랑
        const laneColor = ddrColors[i] || '#FFFF00';
        ctx.strokeStyle = laneColor;
        ctx.lineWidth = 3; // 더 굵게
        ctx.shadowBlur = 20; // 더 강한 빛
        ctx.shadowColor = laneColor;
        
        ctx.beginPath();
        ctx.moveTo(topX1, topY);
        ctx.lineTo(bottomX1, bottomY);
        ctx.stroke();
        
        if (i === numLanes - 1) {
            ctx.beginPath();
            ctx.moveTo(topX2, topY);
            ctx.lineTo(bottomX2, bottomY);
            ctx.stroke();
        }
        
        ctx.shadowBlur = 0;
        
        // 레인 바닥 색상 (화살표 색상과 일치)
        const judgmentLineY = canvas.height - 200;
        const laneBottomX1 = topX1 + (bottomX1 - topX1) * (judgmentLineY / canvas.height);
        const laneBottomX2 = topX2 + (bottomX2 - topX2) * (judgmentLineY / canvas.height);
        
        // 레인 바닥 배경 (반투명 색상)
        ctx.fillStyle = laneColor + '20'; // 20 = 약 12% 투명도
        ctx.fillRect(
            laneBottomX1,
            judgmentLineY - 10,
            laneBottomX2 - laneBottomX1,
            20
        );
        
        // 레인 정보 저장 (색상 포함)
        lanePositions.push({
            topX1, topX2, bottomX1, bottomX2,
            topY, bottomY, // 레인의 위쪽과 아래쪽 Y 좌표
            centerX: (topX1 + topX2) / 2 + ((bottomX1 + bottomX2) / 2 - (topX1 + topX2) / 2) * (judgmentLineY / canvas.height),
            width: (topX2 - topX1) + ((bottomX2 - bottomX1) - (topX2 - topX1)) * (judgmentLineY / canvas.height),
            color: laneColor // 레인 색상 저장
        });
    }
    
    // 판정선은 drawJudgmentLineWithFeedback 함수에서 별도로 그리기 (발 위치 피드백 포함)
    
    return lanePositions;
}

// 발 위치 감지 함수 (LEFT_ANKLE, RIGHT_ANKLE)
function detectFootPosition(poseLandmarks) {
    if (!poseLandmarks) return null;
    
    const leftAnkle = poseLandmarks[27];  // LEFT_ANKLE
    const rightAnkle = poseLandmarks[28]; // RIGHT_ANKLE
    
    if (!leftAnkle && !rightAnkle) return null;
    
    // 발목 좌표를 화면 좌표로 변환
    let ankleX = null;
    let ankleY = null;
    
    if (leftAnkle && rightAnkle) {
        // 양쪽 발목의 평균 사용
        ankleX = ((leftAnkle.x + rightAnkle.x) / 2) * canvas.width;
        ankleY = ((leftAnkle.y + rightAnkle.y) / 2) * canvas.height;
    } else if (leftAnkle) {
        ankleX = leftAnkle.x * canvas.width;
        ankleY = leftAnkle.y * canvas.height;
    } else if (rightAnkle) {
        ankleX = rightAnkle.x * canvas.width;
        ankleY = rightAnkle.y * canvas.height;
    }
    
    return { x: ankleX, y: ankleY };
}

// 상지 재활 모드: 손 위치 감지 함수 (WRIST, SHOULDER)
// 거울 모드 보정: 비디오가 scaleX(-1)로 좌우 반전되어 있으므로, MediaPipe 좌표를 화면 좌표로 변환
function detectHandPosition(poseLandmarks) {
    if (!poseLandmarks) return null;
    
    const leftShoulder = poseLandmarks[11];  // LEFT_SHOULDER
    const rightShoulder = poseLandmarks[12]; // RIGHT_SHOULDER
    const leftElbow = poseLandmarks[13];      // LEFT_ELBOW
    const rightElbow = poseLandmarks[14];     // RIGHT_ELBOW
    const leftWrist = poseLandmarks[15];      // LEFT_WRIST
    const rightWrist = poseLandmarks[16];     // RIGHT_WRIST
    
    // 최소한 어깨가 있어야 함 (손목은 없어도 됨 - 양 어깨만 감지될 수 있음)
    if (!leftShoulder && !rightShoulder) return null;
    
    // 좌표 변환: MediaPipe 정규화 좌표(0~1)를 픽셀 좌표로 변환
    // 거울 모드 보정: 비디오가 좌우 반전되어 있으므로 X 좌표를 반전
    let leftWristX = null, leftWristY = null;
    let rightWristX = null, rightWristY = null;
    let leftElbowX = null, leftElbowY = null;
    let rightElbowX = null, rightElbowY = null;
    let leftShoulderX = null, leftShoulderY = null;
    let rightShoulderX = null, rightShoulderY = null;
    
    if (leftWrist) {
        // X 좌표 반전: 화면상 왼쪽이 코드상 왼쪽이 되도록
        leftWristX = canvas.width - (leftWrist.x * canvas.width);
        leftWristY = leftWrist.y * canvas.height;
    }
    if (rightWrist) {
        // X 좌표 반전: 화면상 오른쪽이 코드상 오른쪽이 되도록
        rightWristX = canvas.width - (rightWrist.x * canvas.width);
        rightWristY = rightWrist.y * canvas.height;
    }
    if (leftElbow) {
        leftElbowX = canvas.width - (leftElbow.x * canvas.width);
        leftElbowY = leftElbow.y * canvas.height;
    }
    if (rightElbow) {
        rightElbowX = canvas.width - (rightElbow.x * canvas.width);
        rightElbowY = rightElbow.y * canvas.height;
    }
    if (leftShoulder) {
        leftShoulderX = canvas.width - (leftShoulder.x * canvas.width);
        leftShoulderY = leftShoulder.y * canvas.height;
    }
    if (rightShoulder) {
        rightShoulderX = canvas.width - (rightShoulder.x * canvas.width);
        rightShoulderY = rightShoulder.y * canvas.height;
    }
    
    return {
        leftWrist: leftWrist ? { x: leftWristX, y: leftWristY } : null,
        rightWrist: rightWrist ? { x: rightWristX, y: rightWristY } : null,
        leftElbow: leftElbow ? { x: leftElbowX, y: leftElbowY } : null,
        rightElbow: rightElbow ? { x: rightElbowX, y: rightElbowY } : null,
        leftShoulder: leftShoulder ? { x: leftShoulderX, y: leftShoulderY } : null,
        rightShoulder: rightShoulder ? { x: rightShoulderX, y: rightShoulderY } : null,
        hasOnlyShoulders: (!leftWrist && !rightWrist && !leftElbow && !rightElbow) && (leftShoulder || rightShoulder) // 양 어깨만 감지된 경우
    };
}

// LSVT BIG 원칙 적용: 대동작 판정 (Amplitude)
// 상지 재활 모드: 4가지 동작 판정 (LSVT BIG 원칙 적용)
function detectUpperBodyAction(handPos) {
    if (!handPos) return { action: -1, confidence: 0, amplitude: 0 };
    
    // LSVT BIG: 대동작 판정 기준
    const stretchThreshold = 100; // 손목이 몸통에서 100px 이상 멀어져야 함
    const liftThreshold = 60; // 손목이 어깨보다 60px 이상 위로 올라가야 함
    const elbowLiftThreshold = 40; // 팔꿈치가 어깨 높이 이상 올라가야 함
    
    // 0번 (빨강): 왼손 왼쪽으로 뻗기
    if (handPos.leftWrist && handPos.leftShoulder) {
        const diffX = handPos.leftWrist.x - handPos.leftShoulder.x;
        // LSVT BIG: 충분히 큰 동작만 인정 (100px 이상)
        if (diffX < -stretchThreshold) {
            const amplitude = Math.abs(diffX) / stretchThreshold;
            return { 
                action: 0, 
                confidence: amplitude,
                amplitude: amplitude,
                type: 'leftStretch'
            };
        }
    }
    
    // 1번 (노랑): 왼손 위로 들기 - LSVT BIG 원칙 적용
    if (handPos.leftWrist && handPos.leftShoulder && handPos.leftElbow) {
        const wristDiffY = handPos.leftShoulder.y - handPos.leftWrist.y; // 양수면 손목이 어깨 위
        const elbowDiffY = handPos.leftShoulder.y - handPos.leftElbow.y; // 양수면 팔꿈치가 어깨 위
        
        // LSVT BIG: 손목이 어깨 높이 이상이거나, 팔꿈치가 어깨 높이 이상일 때만 판정
        if (wristDiffY >= liftThreshold || elbowDiffY >= elbowLiftThreshold) {
            const amplitude = Math.max(wristDiffY / liftThreshold, elbowDiffY / elbowLiftThreshold);
            return { 
                action: 1, 
                confidence: amplitude,
                amplitude: amplitude,
                type: 'leftLift'
            };
        }
    }
    
    // 2번 (초록): 오른손 위로 들기 - LSVT BIG 원칙 적용
    if (handPos.rightWrist && handPos.rightShoulder && handPos.rightElbow) {
        const wristDiffY = handPos.rightShoulder.y - handPos.rightWrist.y; // 양수면 손목이 어깨 위
        const elbowDiffY = handPos.rightShoulder.y - handPos.rightElbow.y; // 양수면 팔꿈치가 어깨 위
        
        // LSVT BIG: 손목이 어깨 높이 이상이거나, 팔꿈치가 어깨 높이 이상일 때만 판정
        if (wristDiffY >= liftThreshold || elbowDiffY >= elbowLiftThreshold) {
            const amplitude = Math.max(wristDiffY / liftThreshold, elbowDiffY / elbowLiftThreshold);
            return { 
                action: 2, 
                confidence: amplitude,
                amplitude: amplitude,
                type: 'rightLift'
            };
        }
    }
    
    // 3번 (파랑): 오른손 오른쪽으로 뻗기
    if (handPos.rightWrist && handPos.rightShoulder) {
        const diffX = handPos.rightWrist.x - handPos.rightShoulder.x;
        // LSVT BIG: 충분히 큰 동작만 인정 (100px 이상)
        if (diffX > stretchThreshold) {
            const amplitude = diffX / stretchThreshold;
            return { 
                action: 3, 
                confidence: amplitude,
                amplitude: amplitude,
                type: 'rightStretch'
            };
        }
    }
    
    return { action: -1, confidence: 0, amplitude: 0 };
}

// 발이 레인 안에 있는지 판정 (80% 이상 들어오면 성공)
function getLaneFromFoot(footPos, lanePositions) {
    if (!footPos || !lanePositions || lanePositions.length === 0) return { lane: -1, overlap: 0 };
    
    const judgmentLineY = canvas.height - 200;
    const footX = footPos.x;
    
    // 판정선에서의 레인 위치 계산
    for (let i = 0; i < lanePositions.length; i++) {
        const lane = lanePositions[i];
        const judgmentX1 = lane.topX1 + (lane.bottomX1 - lane.topX1) * (judgmentLineY / canvas.height);
        const judgmentX2 = lane.topX2 + (lane.bottomX2 - lane.topX2) * (judgmentLineY / canvas.height);
        const laneWidth = judgmentX2 - judgmentX1;
        
        // 발이 레인 안에 있는지 확인
        if (footX >= judgmentX1 && footX <= judgmentX2) {
            // 레인 안에 완전히 들어옴
            return { lane: i, overlap: 1.0 };
        } else {
            // 레인 경계 근처에 있는지 확인 (80% 기준)
            const distanceToLeft = Math.abs(footX - judgmentX1);
            const distanceToRight = Math.abs(footX - judgmentX2);
            const minDistance = Math.min(distanceToLeft, distanceToRight);
            
            // 레인 너비의 20% 이내에 있으면 80% 이상으로 간주
            if (minDistance <= laneWidth * 0.2) {
                const overlap = 1.0 - (minDistance / (laneWidth * 0.2));
                if (overlap >= 0.8) {
                    return { lane: i, overlap: overlap };
                }
            }
        }
    }
    
    return { lane: -1, overlap: 0 };
}

// 레인 빛나는 효과 저장
let laneGlowEffects = [null, null, null, null]; // 4개 레인

// 레인 빛나는 효과 생성
function createLaneGlow(lane) {
    laneGlowEffects[lane] = {
        intensity: 1.0,
        time: 0
    };
}

// 레인 빛나는 효과 업데이트
function updateLaneGlows() {
    for (let i = 0; i < laneGlowEffects.length; i++) {
        if (laneGlowEffects[i]) {
            laneGlowEffects[i].time += 0.05;
            laneGlowEffects[i].intensity = Math.max(0, 1.0 - laneGlowEffects[i].time * 0.5);
            
            if (laneGlowEffects[i].intensity <= 0) {
                laneGlowEffects[i] = null;
            }
        }
    }
}

// 레인 빛나는 효과 그리기
function drawLaneGlows(ctx, lanePositions) {
    if (!lanePositions) return;
    
    const judgmentLineY = canvas.height - 200;
    const topWidth = canvas.width * 0.6;
    const bottomWidth = canvas.width * 0.9;
    
    for (let i = 0; i < laneGlowEffects.length; i++) {
        const glow = laneGlowEffects[i];
        if (!glow) continue;
        
        const lane = lanePositions[i];
        if (!lane) continue;
        
        // 레인 전체 영역 그리기
        const topX1 = lane.topX1;
        const topX2 = lane.topX2;
        const bottomX1 = lane.bottomX1;
        const bottomX2 = lane.bottomX2;
        
        // 레인 색상 가져오기 (DDR 스타일)
        const ddrColors = ['#FF0000', '#FFFF00', '#00FF00', '#0000FF']; // 빨강, 노랑, 초록, 파랑
        const laneColor = lane.color || ddrColors[i] || '#FFFF00';
        
        // 그라데이션으로 빛나는 효과 (레인 색상 사용)
        const gradient = ctx.createLinearGradient(
            (topX1 + topX2) / 2, 0,
            (bottomX1 + bottomX2) / 2, canvas.height
        );
        
        const alpha = glow.intensity * 0.3;
        // RGB 색상 추출
        const r = parseInt(laneColor.substr(1, 2), 16);
        const g = parseInt(laneColor.substr(3, 2), 16);
        const b = parseInt(laneColor.substr(5, 2), 16);
        
        gradient.addColorStop(0, `rgba(${r}, ${g}, ${b}, ${alpha})`);
        gradient.addColorStop(0.5, `rgba(${r}, ${g}, ${b}, ${alpha * 0.8})`);
        gradient.addColorStop(1, `rgba(${r}, ${g}, ${b}, ${alpha * 0.5})`);
        
        ctx.fillStyle = gradient;
        ctx.beginPath();
        ctx.moveTo(topX1, 0);
        ctx.lineTo(topX2, 0);
        ctx.lineTo(bottomX2, canvas.height);
        ctx.lineTo(bottomX1, canvas.height);
        ctx.closePath();
        ctx.fill();
        
        // 테두리 빛나는 효과 (레인 색상 사용)
        ctx.strokeStyle = laneColor;
        ctx.lineWidth = 4 + glow.intensity * 4;
        ctx.shadowBlur = 20 * glow.intensity;
        ctx.shadowColor = laneColor;
        
        ctx.beginPath();
        ctx.moveTo(topX1, 0);
        ctx.lineTo(bottomX1, canvas.height);
        ctx.stroke();
        
        if (i === lanePositions.length - 1) {
            ctx.beginPath();
            ctx.moveTo(topX2, 0);
            ctx.lineTo(bottomX2, canvas.height);
            ctx.stroke();
        }
        
        ctx.shadowBlur = 0;
    }
}

// DDR 노트 판정 함수 (발 위치 또는 상지 동작 기반, 어르신 맞춤형)
function checkDDRNoteHit(footPos, lanePositions, upperBodyAction = null) {
    if (!isPlaying || !lanePositions) return false;
    
    let laneInfo = { lane: -1, overlap: 0 };
    
    // 상지 재활 모드 우선 체크
    if (upperBodyAction && upperBodyAction.action !== -1) {
        laneInfo = { lane: upperBodyAction.action, overlap: 1.0 };
    } else if (footPos) {
        // 기존 발 위치 기반 판정
        laneInfo = getLaneFromFoot(footPos, lanePositions);
    }
    
    if (laneInfo.lane === -1 || laneInfo.overlap < 0.8) return false;
    
    const judgmentLineY = canvas.height - 200;
    const hitThreshold = 120; // 넉넉한 판정 범위 (세로로 길게, 어르신용)
    
    for (let i = ddrNotes.length - 1; i >= 0; i--) {
        const note = ddrNotes[i];
        
        // 이미 처리된 노트는 건너뛰기 (중복 점수 방지)
        if (note.isProcessed) continue;
        
        // 레인이 일치하고 판정선 근처에 있는지 확인
        if (note.lane === laneInfo.lane && note.isNearJudgmentLine(hitThreshold)) {
            const distance = note.getDistanceFromJudgmentLine();
            
            // 판정 (넉넉한 범위)
            let hit = false;
            let judgmentText = "";
            let judgmentColor = "";
            
            if (distance < 40) {
                // PERFECT
                score += 20 * settings.scoreMultiplier;
                combo++;
                if (combo > maxCombo) maxCombo = combo;
                judgmentText = "참 잘하셨어요!";
                judgmentColor = "#00FF00";
                hit = true;
            } else if (distance < 80) {
                // GREAT
                score += 15 * settings.scoreMultiplier;
                combo++;
                if (combo > maxCombo) maxCombo = combo;
                judgmentText = "훌륭해요!";
                judgmentColor = "#00CCFF";
                hit = true;
            } else if (distance < hitThreshold) {
                // GOOD
                score += 10 * settings.scoreMultiplier;
                combo++;
                judgmentText = "좋아요!";
                judgmentColor = "#FFA500";
                hit = true;
            }
            
            if (hit) {
                // 즉시 처리 완료 표시 (중복 점수 방지)
                note.isProcessed = true;
                
                // 폭발 효과 시작
                note.startExplosion();
                
                // 레인 빛나는 효과
                createLaneGlow(note.lane);
                
                // 판정 피드백
                const noteX = note.getCurrentX();
                createJudgmentFeedback(noteX, judgmentLineY, judgmentText, judgmentColor);
                scoreText.textContent = `점수: ${score}`;
                
                // 노트는 폭발 효과가 끝나면 자동으로 제거됨 (exploding 상태에서 제거)
                return true;
            }
        }
    }
    return false;
}

// 발 위치 기반 DDR 판정 (실시간)
let lastHitTime = 0;
const hitCooldown = 200; // 0.2초 쿨다운 (더 빠른 반응)
let currentLanePositions = null; // 현재 레인 위치 저장

// LSVT BIG: 유지 시간 (Hold) 추적
let actionHoldTimers = {
    0: null, // 빨강 (왼손 왼쪽 뻗기)
    1: null, // 노랑 (왼손 위)
    2: null, // 초록 (오른손 위)
    3: null  // 파랑 (오른손 오른쪽 뻗기)
};
const holdTimeRequired = 250; // 0.25초 (250ms) 유지 필요
let currentActiveLane = -1; // 현재 활성화된 레인 (상지 재활 모드용)

// 발목 기준점 및 밟기 시작 감지 변수
let baselineAnkleY = null; // 게임 시작 시 발목 Y 좌표 기준점
let baselineSetTime = 0; // 기준점 설정 시간
const baselineSetupDelay = 2000; // 게임 시작 후 2초 후 기준점 설정
const stepDownThreshold = 30; // 기준점보다 30px 이상 내려가야 밟기 시작으로 간주
const minStepDownFrames = 5; // 밟기 시작 상태가 5프레임 이상 유지되어야 판정
let isSteppingDown = false; // 현재 밟기 시작 상태인지
let stepDownFrameCount = 0; // 밟기 시작 상태 유지 프레임 수
let stepDownStartFrame = 0; // 밟기 시작한 프레임

function checkDDRFromPose(poseLandmarks) {
    if (!poseLandmarks || !isPlaying) return;
    
    const currentTime = Date.now();
    
    // 상지 재활 모드: 손 위치 감지 및 동작 판정
    const handPos = detectHandPosition(poseLandmarks);
    const upperBodyAction = handPos ? detectUpperBodyAction(handPos) : null;
    
    // LSVT BIG: 유지 시간 (Hold) 추적
    if (upperBodyAction && upperBodyAction.action !== -1) {
        const actionLane = upperBodyAction.action;
        
        // LSVT BIG: 대동작 판정 통과 (amplitude >= 1.0) 확인
        if (upperBodyAction.amplitude >= 1.0) {
            // 유지 시간 시작 또는 계속 유지
            if (actionHoldTimers[actionLane] === null) {
                // 유지 시작
                actionHoldTimers[actionLane] = currentTime;
            }
            // 유지 시간이 충분한지 확인 (0.25초 이상)
            else if (currentTime - actionHoldTimers[actionLane] >= holdTimeRequired) {
                // 유지 시간 충족 - 현재 활성 레인 업데이트
                currentActiveLane = actionLane;
            }
        } else {
            // 대동작 판정 실패 또는 동작이 작음 - 유지 시간 초기화
            actionHoldTimers[actionLane] = null;
            if (currentActiveLane === actionLane) {
                currentActiveLane = -1;
            }
        }
    } else {
        // 동작이 없으면 모든 유지 타이머 초기화
        for (let i = 0; i < 4; i++) {
            actionHoldTimers[i] = null;
        }
        currentActiveLane = -1;
    }
    
    // 발 위치 감지
    const footPos = detectFootPosition(poseLandmarks);
    
    // 상지 모드가 활성화되어 있고 유지 시간이 충족되었으면 상지 판정 우선 사용
    if (upperBodyAction && upperBodyAction.action !== -1 && currentActiveLane === upperBodyAction.action) {
        // 쿨다운 체크
        if (currentTime - lastHitTime < hitCooldown) return;
        
        // 상지 동작으로 판정 (유지 시간 충족된 경우만)
        if (checkDDRNoteHit(null, currentLanePositions, upperBodyAction)) {
            lastHitTime = currentTime;
            // 판정 성공 후 유지 타이머 초기화 (다음 동작을 위해)
            actionHoldTimers[upperBodyAction.action] = null;
        }
        return; // 상지 모드가 활성화되면 발 위치 판정은 건너뜀
    }
    
    // 기존 발 위치 기반 판정 (상지 모드가 비활성화된 경우)
    if (!footPos) return;
    
    // 기준점 설정 (게임 시작 후 2초 후, 아직 설정되지 않았을 때)
    if (baselineAnkleY === null && currentTime - baselineSetTime >= baselineSetupDelay) {
        baselineAnkleY = footPos.y;
        console.log('발목 기준점 설정:', baselineAnkleY);
    }
    
    // 기준점이 설정되지 않았으면 판정하지 않음
    if (baselineAnkleY === null || !currentLanePositions) return;
    
    // 밟기 시작 감지
    const ankleY = footPos.y;
    const isDown = ankleY > baselineAnkleY + stepDownThreshold; // 기준점보다 30px 이상 내려감
    
    if (isDown) {
        if (!isSteppingDown) {
            // 밟기 시작
            isSteppingDown = true;
            stepDownFrameCount = 1;
            stepDownStartFrame = Date.now();
        } else {
            // 밟기 시작 상태 유지
            stepDownFrameCount++;
        }
    } else {
        // 밟기 시작 상태 해제
        if (isSteppingDown) {
            isSteppingDown = false;
            stepDownFrameCount = 0;
        }
    }
    
    // 쿨다운 체크
    if (currentTime - lastHitTime < hitCooldown) return;
    
    // 발 위치로 판정 (밟기 시작 상태가 5프레임 이상 유지되었을 때만)
    if (isSteppingDown && stepDownFrameCount >= minStepDownFrames) {
        if (checkDDRNoteHit(footPos, currentLanePositions)) {
            lastHitTime = currentTime;
            // 판정 후 밟기 시작 상태 초기화
            isSteppingDown = false;
            stepDownFrameCount = 0;
        }
    }
}

// 매트로놈과 스쿼트 타이밍 체크 함수 (기존 로직 유지)
function checkSquatTiming(squatState) {
    if (!isPlaying) return;
    
    const currentTime = performance.now();
    const timeSinceLastBeat = currentTime - (nextBeatTime - beatInterval);
    const timeToNextBeat = nextBeatTime - currentTime;
    
    // 스쿼트 다운 감지
    if (squatState.isSquat && !isSquatDown) {
        isSquatDown = true;
        squatStartTime = currentTime;
        
        // 박자와의 타이밍 차이 계산
        const timingDiff = Math.min(Math.abs(timeSinceLastBeat), Math.abs(timeToNextBeat));
        
        if (timingDiff <= settings.perfectTiming) {
            // 완벽한 타이밍
            score += 20 * settings.scoreMultiplier;
            perfectSquats++;
            // createTimingFeedback(canvas.width / 2, canvas.height / 2, "PERFECT!", "#00FF00");
        } else if (timingDiff <= settings.goodTiming) {
            // 좋은 타이밍
            score += 10 * settings.scoreMultiplier;
            // createTimingFeedback(canvas.width / 2, canvas.height / 2, "GOOD!", "#FFA500");
        } // else {
            // 타이밍 실패
            // score += 2;
            // createTimingFeedback(canvas.width / 2, canvas.height / 2, "MISS", "#FF0000");
        // }
        
        scoreText.textContent = `점수: ${score}`;
    }
    
    // 스쿼트 업 감지
    if (!squatState.isSquat && isSquatDown) {
        isSquatDown = false;
    }
}

// 판정 피드백 생성 (화려한 애니메이션)
let judgmentFeedback = null;

function createJudgmentFeedback(x, y, text, color) {
    judgmentFeedback = {
        x: x,
        y: y,
        text: text,
        color: color,
        scale: 0.5,
        alpha: 1,
        time: 0
    };
    
    // 파티클 효과
    for (let i = 0; i < 20; i++) {
        particles.push(new Particle(x, y, color));
    }
}

// 판정 피드백 그리기 (어르신용 큰 글씨, 격려 문구)
function drawJudgmentFeedback(ctx) {
    if (!judgmentFeedback) return;
    
    const feedback = judgmentFeedback;
    feedback.time += 0.05;
    feedback.scale = 0.8 + Math.sin(feedback.time) * 0.4; // 더 큰 크기 변화
    feedback.alpha = Math.max(0, 1 - feedback.time * 0.4); // 더 오래 표시
    
    if (feedback.alpha <= 0) {
        judgmentFeedback = null;
        return;
    }
    
    ctx.save();
    ctx.globalAlpha = feedback.alpha;
    
    // 더 큰 글씨 (어르신용, 1.5배)
    const fontSize = 120 + feedback.scale * 45; // 기본 120px (80px * 1.5), 최대 165px
    ctx.font = `bold ${fontSize}px 'Noto Sans KR', Arial`; // 한글 폰트
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    
    // 텍스트 색상 및 스타일
    ctx.fillStyle = feedback.color;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 6; // 더 두꺼운 테두리
    
    // 강한 그림자 효과 (가독성 향상)
    ctx.shadowBlur = 30;
    ctx.shadowColor = feedback.color;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 0;
    
    // 텍스트 그리기 (여러 번 그려서 더 선명하게)
    ctx.fillText(feedback.text, feedback.x, feedback.y);
    ctx.strokeText(feedback.text, feedback.x, feedback.y);
    
    // 추가 빛나는 효과
    ctx.shadowBlur = 50;
    ctx.shadowColor = feedback.color;
    ctx.fillText(feedback.text, feedback.x, feedback.y);
    
    ctx.shadowBlur = 0;
    ctx.restore();
}

// 진행 바 그리기 (상단)
function drawProgressBar(ctx) {
    if (!isPlaying) return;
    
    const barHeight = 15; // 진행 바 높이
    const barY = 10; // 상단 여백
    const barWidth = canvas.width - 40; // 양쪽 여백 20px씩
    const barX = 20;
    
    // 전체 진행 바 배경 (어두운 색)
    ctx.fillStyle = 'rgba(50, 50, 50, 0.8)';
    ctx.fillRect(barX, barY, barWidth, barHeight);
    
    // 진행률 계산
    const progress = timeLeft / settings.timeLimit;
    const filledWidth = barWidth * progress;
    
    // 진행 바 (밝은 네온 색상)
    const progressGradient = ctx.createLinearGradient(barX, barY, barX + filledWidth, barY);
    progressGradient.addColorStop(0, '#00FF00'); // 네온 그린
    progressGradient.addColorStop(1, '#FFFF00'); // 네온 옐로우
    ctx.fillStyle = progressGradient;
    ctx.fillRect(barX, barY, filledWidth, barHeight);
    
    // 테두리
    ctx.strokeStyle = '#FFFF00';
    ctx.lineWidth = 2;
    ctx.strokeRect(barX, barY, barWidth, barHeight);
    
    // 빛나는 효과
    ctx.shadowBlur = 10;
    ctx.shadowColor = '#00FF00';
    ctx.fillRect(barX, barY, filledWidth, barHeight);
    ctx.shadowBlur = 0;
}

// 발 위치 표시 (판정선에 동그라미/화살표)
// 상지 재활 모드일 때는 손 위치를 판정선 하단에 표시
function drawFootPositionIndicator(ctx, footPos, lanePositions, handPos = null) {
    if (!lanePositions) return;
    
    const judgmentLineY = canvas.height - 200;
    let activeLaneIndex = -1;
    
    // 상지 재활 모드: currentActiveLane 사용 (판정된 레인이 있을 때)
    if (currentActiveLane >= 0 && currentActiveLane < 4) {
        activeLaneIndex = currentActiveLane;
    }
    // 발 위치 기반 판정
    else if (footPos) {
        const footLaneInfo = getLaneFromFoot(footPos, lanePositions);
        if (footLaneInfo.lane !== -1) {
            activeLaneIndex = footLaneInfo.lane;
        }
    }
    
    // 차렷 자세 또는 양 어깨만 감지된 경우: 판정선 아래 중앙에 회색 구 표시
    let laneCenterX;
    let laneColor;
    
    // 양 어깨만 감지된 경우 또는 차렷 자세: 판정선 아래 중앙
    if (activeLaneIndex === -1 || (handPos && handPos.hasOnlyShoulders)) {
        laneCenterX = canvas.width / 2;
        laneColor = '#CCCCCC'; // 회색 (기본 자세 또는 양 어깨만 감지)
    } else {
        // 활성 레인이 있을 때: 해당 레인 중심
        const lane = lanePositions[activeLaneIndex];
        if (!lane) return;
        
        // 판정선에서의 레인 중심 계산 (항상 레인 중심에 고정)
        const judgmentX1 = lane.topX1 + (lane.bottomX1 - lane.topX1) * (judgmentLineY / canvas.height);
        const judgmentX2 = lane.topX2 + (lane.bottomX2 - lane.topX2) * (judgmentLineY / canvas.height);
        
        // 항상 레인 중심에 구를 고정 (손 위치와 무관)
        laneCenterX = (judgmentX1 + judgmentX2) / 2;
        
        // 레인 색상 가져오기 (DDR 스타일: 0=빨강, 1=노랑, 2=초록, 3=파랑)
        const ddrColors = ['#FF0000', '#FFFF00', '#00FF00', '#0000FF'];
        laneColor = lane.color || ddrColors[activeLaneIndex] || '#FFFF00';
    }
    
    // RGB 색상 추출
    const r = parseInt(laneColor.substr(1, 2), 16);
    const g = parseInt(laneColor.substr(3, 2), 16);
    const b = parseInt(laneColor.substr(5, 2), 16);
    
    // 큰 동그라미 그리기 (반짝이는 효과)
    const circleRadius = 40;
    const pulseSize = Math.sin(Date.now() * 0.01) * 5; // 펄스 효과
    
    ctx.save();
    
    // 외부 빛나는 원 (레인 색상 사용)
    const outerGradient = ctx.createRadialGradient(
        laneCenterX, judgmentLineY,
        0,
        laneCenterX, judgmentLineY,
        circleRadius + pulseSize
    );
    outerGradient.addColorStop(0, `rgba(${r}, ${g}, ${b}, 0.8)`);
    outerGradient.addColorStop(0.5, `rgba(${r}, ${g}, ${b}, 0.4)`);
    outerGradient.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
    ctx.fillStyle = outerGradient;
    ctx.beginPath();
    ctx.arc(laneCenterX, judgmentLineY, circleRadius + pulseSize, 0, Math.PI * 2);
    ctx.fill();
    
    // 내부 밝은 원 (레인 색상 사용)
    ctx.fillStyle = laneColor;
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 4;
    ctx.shadowBlur = 20;
    ctx.shadowColor = laneColor;
    
    ctx.beginPath();
    ctx.arc(laneCenterX, judgmentLineY, circleRadius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    
    // 화살표 그리기 (위쪽 방향)
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.moveTo(laneCenterX, judgmentLineY - circleRadius + 10);
    ctx.lineTo(laneCenterX - 15, judgmentLineY - circleRadius + 25);
    ctx.lineTo(laneCenterX + 15, judgmentLineY - circleRadius + 25);
    ctx.closePath();
    ctx.fill();
    
    ctx.shadowBlur = 0;
    ctx.restore();
}

// 색상을 밝게 만드는 함수
function brightenColor(color) {
    const r = parseInt(color.substr(1, 2), 16);
    const g = parseInt(color.substr(3, 2), 16);
    const b = parseInt(color.substr(5, 2), 16);
    
    // 각 색상 값을 1.5배로 증가 (최대 255)
    const newR = Math.min(255, Math.floor(r * 1.5));
    const newG = Math.min(255, Math.floor(g * 1.5));
    const newB = Math.min(255, Math.floor(b * 1.5));
    
    return `#${newR.toString(16).padStart(2, '0')}${newG.toString(16).padStart(2, '0')}${newB.toString(16).padStart(2, '0')}`;
}

// 판정선 그리기 (매우 두껍고 밝게, 발 위치 피드백 포함)
function drawJudgmentLineWithFeedback(ctx, lanePositions, footPos) {
    const judgmentLineY = canvas.height - 200;
    const topWidth = canvas.width * 0.6;
    const bottomWidth = canvas.width * 0.9;
    
    const judgmentTopX1 = (canvas.width - topWidth) / 2;
    const judgmentTopX2 = judgmentTopX1 + topWidth;
    const judgmentBottomX1 = (canvas.width - bottomWidth) / 2;
    const judgmentBottomX2 = judgmentBottomX1 + bottomWidth;
    
    const judgmentX1 = judgmentTopX1 + (judgmentBottomX1 - judgmentTopX1) * (judgmentLineY / canvas.height);
    const judgmentX2 = judgmentTopX2 + (judgmentBottomX2 - judgmentTopX2) * (judgmentLineY / canvas.height);
    const judgmentWidth = judgmentX2 - judgmentX1;
    
    // 활성 레인 결정: 상지 재활 모드 우선, 없으면 발 위치 기반
    let activeLane = -1;
    
    // 상지 재활 모드: currentActiveLane 사용 (인덱스 직접 사용)
    if (currentActiveLane >= 0 && currentActiveLane < 4) {
        activeLane = currentActiveLane;
    }
    // 발 위치 기반 판정 (상지 모드가 비활성화된 경우)
    else if (footPos && lanePositions) {
        const footLaneInfo = getLaneFromFoot(footPos, lanePositions);
        if (footLaneInfo.lane !== -1 && footLaneInfo.overlap >= 0.8) {
            activeLane = footLaneInfo.lane;
        }
    }
    
    // 각 레인별로 판정선 그리기
    for (let i = 0; i < 4; i++) {
        const lane = lanePositions[i];
        if (!lane) continue;
        
        const laneJudgmentX1 = lane.topX1 + (lane.bottomX1 - lane.topX1) * (judgmentLineY / canvas.height);
        const laneJudgmentX2 = lane.topX2 + (lane.bottomX2 - lane.topX2) * (judgmentLineY / canvas.height);
        const laneWidth = laneJudgmentX2 - laneJudgmentX1;
        
        // 활성화 여부에 따라 색상과 두께 변경
        const isActive = (activeLane === i);
        // 레인 색상 사용 (DDR 스타일: 왼쪽=빨강, 아래=노란색, 위=초록, 오른쪽=파랑)
        const ddrColors = ['#FF0000', '#FFFF00', '#00FF00', '#0000FF']; // 빨강, 노랑, 초록, 파랑
        const laneColor = lane.color || ddrColors[i] || '#FFFF00';
        
        // 활성화 시 더 밝게
        const lineColor = isActive ? brightenColor(laneColor) : laneColor;
        const lineThickness = isActive ? 30 : 25; // 활성화 시 더 두껍게 (3배 이상)
        const glowIntensity = isActive ? 50 : 40; // 활성화 시 더 강한 글로우
        
        // RGB 색상 추출
        const r = parseInt(laneColor.substr(1, 2), 16);
        const g = parseInt(laneColor.substr(3, 2), 16);
        const b = parseInt(laneColor.substr(5, 2), 16);
        
        // 판정선을 사다리꼴 형태로 그리기 (레인 원근감 일치)
        // 판정선의 위쪽과 아래쪽 Y 좌표 계산
        const judgmentTopY = judgmentLineY - lineThickness / 2;
        const judgmentBottomY = judgmentLineY + lineThickness / 2;
        
        // 레인의 위쪽과 아래쪽 Y 좌표
        const laneTopY = lane.topY || 0;
        const laneBottomY = lane.bottomY || canvas.height;
        
        // 판정선의 위쪽과 아래쪽에서의 X 좌표 계산 (레인 기울기 반영)
        // 위쪽 X 좌표
        const t1 = (judgmentTopY - laneTopY) / (laneBottomY - laneTopY);
        const judgmentTopX1 = lane.topX1 + (lane.bottomX1 - lane.topX1) * t1;
        const judgmentTopX2 = lane.topX2 + (lane.bottomX2 - lane.topX2) * t1;
        // 아래쪽 X 좌표
        const t2 = (judgmentBottomY - laneTopY) / (laneBottomY - laneTopY);
        const judgmentBottomX1 = lane.topX1 + (lane.bottomX1 - lane.topX1) * t2;
        const judgmentBottomX2 = lane.topX2 + (lane.bottomX2 - lane.topX2) * t2;
        
        // 판정선 배경 (사다리꼴 형태, 레인 색상 사용)
        const bgAlpha = isActive ? 0.5 : 0.4;
        ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${bgAlpha})`;
        ctx.beginPath();
        ctx.moveTo(judgmentTopX1, judgmentTopY);
        ctx.lineTo(judgmentTopX2, judgmentTopY);
        ctx.lineTo(judgmentBottomX2, judgmentBottomY);
        ctx.lineTo(judgmentBottomX1, judgmentBottomY);
        ctx.closePath();
        ctx.fill();
        
        // 판정선 메인 라인 (사다리꼴 형태, 매우 두껍고 밝게)
        ctx.strokeStyle = lineColor;
        ctx.lineWidth = 3; // 테두리 두께
        ctx.shadowBlur = glowIntensity; // 강한 글로우 효과
        ctx.shadowColor = lineColor;
        ctx.shadowOffsetX = 0;
        ctx.shadowOffsetY = 0;
        
        ctx.beginPath();
        ctx.moveTo(judgmentTopX1, judgmentTopY);
        ctx.lineTo(judgmentTopX2, judgmentTopY);
        ctx.lineTo(judgmentBottomX2, judgmentBottomY);
        ctx.lineTo(judgmentBottomX1, judgmentBottomY);
        ctx.closePath();
        ctx.stroke();
        
        // 추가 빛나는 효과 (여러 레이어)
        if (isActive) {
            // 활성화 시 더 강한 빛
            ctx.shadowBlur = 70;
            ctx.lineWidth = 5;
            ctx.stroke();
        }
        
        // 중앙 강조선 (사다리꼴 형태, 더 밝게)
        const centerY = judgmentLineY;
        const tCenter = (centerY - laneTopY) / (laneBottomY - laneTopY);
        const centerX1 = lane.topX1 + (lane.bottomX1 - lane.topX1) * tCenter;
        const centerX2 = lane.topX2 + (lane.bottomX2 - lane.topX2) * tCenter;
        
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 3;
        ctx.shadowBlur = 20;
        ctx.shadowColor = '#FFFFFF';
        ctx.beginPath();
        ctx.moveTo(centerX1, centerY);
        ctx.lineTo(centerX2, centerY);
        ctx.stroke();
    }
    
    ctx.shadowBlur = 0;
}

// 타이밍 피드백 파티클 생성
function createTimingFeedback(x, y, text, color) {
    for (let i = 0; i < 10; i++) {
        particles.push(new Particle(x, y, color));
    }
}

// 매트로놈 함수 (시각적 요소 없음, 소리만)
function drawMetronome() {
    // 매트로놈은 소리만 나오고 시각적 표시는 없음
}


// ✅ 게임 시작
function startGame() {
    // LSVT BIG: 유지 타이머 초기화
    for (let i = 0; i < 4; i++) {
        actionHoldTimers[i] = null;
    }
    currentActiveLane = -1;
    lastSpawnedLane = -1; // 좌우 교차 패턴 초기화
  isPlaying = true;
  score = 0;
  timeLeft = settings.timeLimit;
  particles = [];
  ddrNotes = []; // DDR 노트 배열 초기화
  noteSpawnTimer = 0; // 노트 생성 타이머 초기화
  combo = 0; // 콤보 초기화
  maxCombo = 0; // 최대 콤보 초기화
  judgmentFeedback = null; // 판정 피드백 초기화
  laneGlowEffects = [null, null, null, null]; // 레인 빛나는 효과 초기화
  currentLanePositions = null; // 레인 위치 초기화
  
  // 매트로놈 관련 초기화
  currentBPM = settings.bpm;
  beatCount = 0;
  totalBeats = 0;
  perfectSquats = 0;
  isSquatDown = false;
  beatAnimation = 0;
  
  // 게임 통계 초기화
  gameStartTime = Date.now();
  
  // 발목 기준점 초기화
  baselineAnkleY = null;
  baselineSetTime = Date.now();
  isSteppingDown = false;
  stepDownFrameCount = 0;
  stepDownStartFrame = 0;
  
  scoreText.textContent = "점수: 0";
  startScreen.style.display = "none";
  retryBtn.style.display = "none";
  rankEl.classList.remove('show');  // 랭킹 숨기기
  
  // 배경음악 재생
  if (bgm) {
    bgm.volume = 0.5; // 볼륨 조절 (0~1)
    bgm.play().catch(error => {
      console.log('배경음악 재생 실패:', error);
    });
  }
  
  // 이전 타이머들 제거
  if (gameTimer) clearInterval(gameTimer);
  stopMetronome();
  
  // 매트로놈 시작
  startMetronome();
  
  // 게임 타이머
  gameTimer = setInterval(() => {
    timeLeft--;
    timerText.textContent = "남은 시간: " + timeLeft + "초";
    
    // 박자 애니메이션 감소
    if (beatAnimation > 0) {
      beatAnimation -= 0.05;
      beatAnimation = Math.max(0, beatAnimation);
    }
    
    if (timeLeft <= 0) {
      endGame();
    }
  }, 1000);
}

// ✅ 게임 종료
function endGame() {
  isPlaying = false;
  clearInterval(gameTimer);
  stopMetronome(); // 매트로놈 정지
  
  // 배경음악 정지
  if (bgm) {
    bgm.pause();
    bgm.currentTime = 0; // 처음으로 되돌리기
  }
  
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
  minDetectionConfidence: 0.3, // 더 낮은 값으로 설정하여 일부 신체 부위만 보여도 인식 가능
  minTrackingConfidence: 0.3,   // 더 낮은 값으로 설정하여 추적 유지
});

// 미니 맵에 스켈레톤 그리기 함수
function drawMiniMapSkeleton(results) {
    if (!video || video.readyState < 2 || !miniMapCanvas || !miniMapCtx) {
        return; // 비디오나 캔버스가 준비되지 않았으면 리턴
    }
    
    // 미니 맵 크기 재계산
    resizeMiniMap();
    
    miniMapCtx.save();
    miniMapCtx.clearRect(0, 0, miniMapCanvas.width, miniMapCanvas.height);
    
    // 비디오 비율 계산
    const videoAspect = video.videoWidth / video.videoHeight;
    const canvasAspect = miniMapCanvas.width / miniMapCanvas.height;
    
    let drawWidth = miniMapCanvas.width;
    let drawHeight = miniMapCanvas.height;
    let offsetX = 0;
    let offsetY = 0;
    
    if (videoAspect > canvasAspect) {
        drawHeight = miniMapCanvas.width / videoAspect;
        offsetY = (miniMapCanvas.height - drawHeight) / 2;
    } else {
        drawWidth = miniMapCanvas.height * videoAspect;
        offsetX = (miniMapCanvas.width - drawWidth) / 2;
    }
    
    // 비디오 이미지를 미니 맵에 그리기 (좌우 반전)
    try {
        miniMapCtx.save();
        miniMapCtx.scale(-1, 1);
        miniMapCtx.translate(-miniMapCanvas.width, 0);
        miniMapCtx.drawImage(video, 
            miniMapCanvas.width - offsetX - drawWidth, 
            offsetY, 
            drawWidth, 
            drawHeight);
        miniMapCtx.restore();
    } catch (e) {
        console.log('미니 맵 비디오 그리기 오류:', e);
        miniMapCtx.restore();
        return;
    }
    
    // 스켈레톤 그리기 (poseLandmarks가 있을 때만)
    if (results && results.poseLandmarks && results.poseLandmarks.length > 0) {
        miniMapCtx.save();
        miniMapCtx.scale(-1, 1);
        miniMapCtx.translate(-miniMapCanvas.width, 0);
        
        // MediaPipe 랜드마크는 정규화된 좌표(0~1)를 사용하므로 미니 맵 크기에 맞춰 변환
        // 비디오가 offsetX, offsetY에서 drawWidth, drawHeight로 그려지므로 그에 맞춰 변환
        const scaledLandmarks = results.poseLandmarks.map(landmark => {
            // 비디오 내에서의 실제 좌표를 미니 맵 좌표로 변환
            const videoX = landmark.x * drawWidth;
            const videoY = landmark.y * drawHeight;
            // 미니 맵에서의 실제 좌표
            const mapX = offsetX + videoX;
            const mapY = offsetY + videoY;
            // 정규화된 좌표로 변환 (drawConnectors는 정규화된 좌표를 받음)
            return {
                x: mapX / miniMapCanvas.width,
                y: mapY / miniMapCanvas.height,
                z: landmark.z,
                visibility: landmark.visibility
            };
        });
        
        // 전체 스켈레톤 연결선 그리기 (얼굴 랜드마크 제외)
        if (typeof drawConnectors !== 'undefined' && typeof POSE_CONNECTIONS !== 'undefined') {
            try {
                // 얼굴 랜드마크를 제외한 연결선만 그리기
                // POSE_CONNECTIONS에서 얼굴 관련 연결선 필터링
                const filteredConnections = POSE_CONNECTIONS.filter(([start, end]) => {
                    // 얼굴 영역 랜드마크 제외 (0-10번은 얼굴/머리 영역)
                    return start >= 11 && end >= 11;
                });
                
                drawConnectors(miniMapCtx, scaledLandmarks, filteredConnections, {
                    color: '#00fff2',
                    lineWidth: 2
                });
                
                // 다른 랜드마크 그리기 (얼굴 제외, 작게)
                // 얼굴 영역 랜드마크(0-10번) 제외
                const filteredLandmarks = scaledLandmarks.map((landmark, index) => {
                    if (index < 11) {
                        // 얼굴 영역 랜드마크는 visibility를 0으로 설정하여 그리지 않음
                        return { ...landmark, visibility: 0 };
                    }
                    return landmark;
                });
                
                drawLandmarks(miniMapCtx, filteredLandmarks, {
                    color: '#00fff2',
                    radius: 2
                });
            } catch (e) {
                console.log('drawConnectors 오류:', e);
                // drawing_utils 오류 시 수동으로 그리기
                drawManualSkeleton(miniMapCtx, scaledLandmarks, miniMapCanvas.width, miniMapCanvas.height);
            }
        } else {
            // drawing_utils가 없을 경우 수동으로 그리기
            drawManualSkeleton(miniMapCtx, scaledLandmarks, miniMapCanvas.width, miniMapCanvas.height);
        }
        
        // 발목 강조 (LEFT_ANKLE: 27, RIGHT_ANKLE: 28)
        const leftAnkle = results.poseLandmarks[27];
        const rightAnkle = results.poseLandmarks[28];
        
        if (leftAnkle && leftAnkle.visibility > 0.3) {
            // 좌우 반전된 좌표계이므로 x 좌표를 반전
            const x = miniMapCanvas.width - (offsetX + leftAnkle.x * drawWidth);
            const y = offsetY + leftAnkle.y * drawHeight;
            
            // 발목 주변 글로우 효과
            miniMapCtx.shadowBlur = 20;
            miniMapCtx.shadowColor = '#FFFF00';
            miniMapCtx.fillStyle = '#FFFF00'; // 노란색
            miniMapCtx.strokeStyle = '#000000';
            miniMapCtx.lineWidth = 4;
            miniMapCtx.beginPath();
            miniMapCtx.arc(x, y, 15, 0, Math.PI * 2);
            miniMapCtx.fill();
            miniMapCtx.stroke();
            miniMapCtx.shadowBlur = 0;
            
            // 내부 하이라이트
            miniMapCtx.fillStyle = '#FFFFFF';
            miniMapCtx.beginPath();
            miniMapCtx.arc(x, y, 8, 0, Math.PI * 2);
            miniMapCtx.fill();
        }
        
        if (rightAnkle && rightAnkle.visibility > 0.3) {
            // 좌우 반전된 좌표계이므로 x 좌표를 반전
            const x = miniMapCanvas.width - (offsetX + rightAnkle.x * drawWidth);
            const y = offsetY + rightAnkle.y * drawHeight;
            
            // 발목 주변 글로우 효과
            miniMapCtx.shadowBlur = 20;
            miniMapCtx.shadowColor = '#FFFF00';
            miniMapCtx.fillStyle = '#FFFF00'; // 노란색
            miniMapCtx.strokeStyle = '#000000';
            miniMapCtx.lineWidth = 4;
            miniMapCtx.beginPath();
            miniMapCtx.arc(x, y, 15, 0, Math.PI * 2);
            miniMapCtx.fill();
            miniMapCtx.stroke();
            miniMapCtx.shadowBlur = 0;
            
            // 내부 하이라이트
            miniMapCtx.fillStyle = '#FFFFFF';
            miniMapCtx.beginPath();
            miniMapCtx.arc(x, y, 8, 0, Math.PI * 2);
            miniMapCtx.fill();
        }
        
        miniMapCtx.restore();
    }
    
    miniMapCtx.restore();
}

// 수동 스켈레톤 그리기 함수 (좌우 반전된 컨텍스트에서 호출됨)
function drawManualSkeleton(ctx, landmarks, canvasWidth, canvasHeight) {
    ctx.strokeStyle = '#00fff2';
    ctx.lineWidth = 2;
    ctx.fillStyle = '#00fff2';
    
    // 주요 연결선 그리기 (어깨, 팔, 다리 등)
    const connections = [
        [11, 12], [11, 13], [13, 15], [12, 14], [14, 16], // 팔
        [23, 24], [23, 25], [25, 27], [24, 26], [26, 28], // 다리
        [11, 23], [12, 24], // 몸통
        [23, 24], [11, 12] // 어깨, 엉덩이
    ];
    
    connections.forEach(([start, end]) => {
        if (landmarks[start] && landmarks[end] && 
            landmarks[start].visibility > 0.3 && 
            landmarks[end].visibility > 0.3) {
            // 좌우 반전된 컨텍스트이므로 x 좌표를 반전
            const x1 = canvasWidth - (landmarks[start].x * canvasWidth);
            const y1 = landmarks[start].y * canvasHeight;
            const x2 = canvasWidth - (landmarks[end].x * canvasWidth);
            const y2 = landmarks[end].y * canvasHeight;
            
            ctx.beginPath();
            ctx.moveTo(x1, y1);
            ctx.lineTo(x2, y2);
            ctx.stroke();
        }
    });
    
    // 랜드마크 점 그리기 (얼굴 영역 제외)
    landmarks.forEach((landmark, index) => {
        // 얼굴 영역 랜드마크(0-10번) 제외
        if (index < 11) return;
        
        if (landmark.visibility > 0.3) {
            // 좌우 반전된 컨텍스트이므로 x 좌표를 반전
            const x = canvasWidth - (landmark.x * canvasWidth);
            const y = landmark.y * canvasHeight;
            ctx.beginPath();
            ctx.arc(x, y, 2, 0, Math.PI * 2);
            ctx.fill();
        }
    });
}

pose.onResults((results) => {
  // 미니 맵에 스켈레톤 그리기 (항상 호출)
  if (results) {
    drawMiniMapSkeleton(results);
  }
  
  ctx.save();
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  
  // 카메라 배경 제거 (3D 런웨이만 표시)
  
  // 게임 요소들을 위한 컨텍스트
  ctx.save();
  
  if (isPlaying) {
    // 3D 런웨이 그리기
    const lanePositions = draw3DRunway(ctx);
    
    // 레인 위치 저장 (판정에 사용)
    currentLanePositions = lanePositions;
    
    // 레인 빛나는 효과 업데이트
    updateLaneGlows();
    
    // 레인 빛나는 효과 그리기 (런웨이 위에)
    drawLaneGlows(ctx, lanePositions);
    
    // DDR 노트 생성 타이머
    noteSpawnTimer += 16; // 약 60fps 기준
    if (noteSpawnTimer >= noteSpawnInterval) {
      spawnDDRNote();
      noteSpawnTimer = 0;
    }
    
    // DDR 노트 업데이트 및 그리기
    ddrNotes.forEach(note => {
      note.update();
    });
    
    // 비활성화된 노트 제거 (MISS 또는 폭발 효과 완료)
    ddrNotes = ddrNotes.filter(note => note.isActive);
    
    // 활성 노트 그리기
    ddrNotes.forEach(note => {
      note.draw(ctx);
    });
    
    // 판정 피드백 그리기
    drawJudgmentFeedback(ctx);
    
    // 파티클 업데이트 및 그리기
    particles = particles.filter(p => p.alpha > 0);
    particles.forEach(particle => {
      particle.update();
      particle.draw();
    });
    
    // 진행 바 그리기 (상단)
    drawProgressBar(ctx);
  }

   if (results.poseLandmarks) {
     // 발 위치 감지
     const footPos = detectFootPosition(results.poseLandmarks);
     
     // 상지 재활 모드: 손 위치 감지
     const handPos = detectHandPosition(results.poseLandmarks);
     
     // DDR 노트 판정 (발목 좌표 기반 또는 상지 동작 기반)
     checkDDRFromPose(results.poseLandmarks);
     
     // 판정선 그리기 (발 위치 피드백 포함)
     if (isPlaying && currentLanePositions) {
       drawJudgmentLineWithFeedback(ctx, currentLanePositions, footPos);
       
       // 발 위치 표시 (판정선에 동그라미/화살표)
       // 상지 재활 모드일 때는 손 위치를 판정선 하단에 표시
       if (currentActiveLane >= 0 || footPos || handPos) {
         drawFootPositionIndicator(ctx, footPos, currentLanePositions, handPos);
       }
     }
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

