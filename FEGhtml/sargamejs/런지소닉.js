// 게임 상태 변수
let isGameActive = false;
let score = 0;
let combo = 0;
let maxCombo = 0;
let totalNotes = 0;
let hitNotes = 0;
let gameTimer;
let musicStartTime;
let currentTime = 0;

// 키보드 테스트 모드
let keyboardTestMode = false;

// 파티클 리사이즈 리스너 중복 방지
let __particleResizeBound = false;

// RAF id 관리
let __rafId = null;

// === AudioContext Singleton ===
let __audioContext = null;
function getAudioContext() {
  if (!__audioContext) {
    __audioContext = new (window.AudioContext || window.webkitAudioContext)();
  }
  return __audioContext;
}

// 피드백 시스템 변수 (3단계)
let perfectCount = 0;
let goodCount = 0;
let missCount = 0;
let streakCount = 0;
let lastJudgment = null;
let screenShakeIntensity = 0;
let particleSystem = [];
let achievementSystem = {
    firstPerfect: false,
    combo10: false,
    combo20: false,
    perfectStreak: false,
    noMiss: false
};

// 런지 감지 변수
let playerPosition = 'center'; // 'left', 'left_forward', 'right_forward', 'right'
let isLunging = false;
let lungeDirection = null;

// 노트 시스템
let notes = [];
let noteSpeed = 1.5; // 노트 떨어지는 속도 (느리게 조정)
let nextNoteTime = 0;

// 수정된 3단계 판정 시스템 (MISS는 선 지난 후에만)
const JUDGMENT_WINDOW = {
    PERFECT: 200,  // ±200ms (매우 엄격)
    GOOD: 400,     // ±400ms (보통)
    MISS: 0        // 0ms (MISS는 선 지난 후에만)
};

// 점수 시스템 (3단계)
const SCORE_VALUES = {
    PERFECT: 300,
    GOOD: 150,
    MISS: 0
};

// 피드백 시스템 상수 (3단계)
const FEEDBACK_CONFIG = {
    SCREEN_SHAKE: {
        PERFECT: 0,
        GOOD: 3,
        MISS: 6
    },
    PARTICLE_COUNT: {
        PERFECT: 20,
        GOOD: 8,
        MISS: 0
    },
    COMBO_MILESTONES: [5, 10, 15, 20, 25, 30],
    ACHIEVEMENT_MESSAGES: {
        firstPerfect: "🎉 첫 번째 PERFECT!",
        combo10: "🔥 10콤보 달성!",
        combo20: "⚡ 20콤보 달성!",
        perfectStreak: "💎 연속 PERFECT!",
        noMiss: "🏆 완벽한 세션!"
    }
};

// DOM 요소
const video = document.getElementById('video');
const gameContainer = document.getElementById('gameContainer');
const scoreDisplay = document.getElementById('scoreDisplay');
const comboDisplay = document.getElementById('comboDisplay');
const accuracyDisplay = document.getElementById('accuracyDisplay');
const lungeStatus = document.getElementById('lungeStatus');
const startScreen = document.getElementById('startScreen');
const gameOver = document.getElementById('gameOver');
const finalStats = document.getElementById('finalStats');
const progressBar = document.getElementById('progressBar');

// 파킨슨 환자를 위한 재활 치료 패턴 (매우 느린 BPM 60)
const SONG_PATTERN = [
    // 시간(초), 레인(0=왼쪽런지, 1=왼발앞으로, 2=오른발앞으로, 3=오른쪽런지)
    { time: 8.0, lane: 1 },   // 왼발앞으로 (시작은 안전하게)
    { time: 12.0, lane: 0 },  // 왼쪽 런지 (충분한 시간)
    { time: 16.0, lane: 2 },  // 오른발앞으로
    { time: 20.0, lane: 3 },  // 오른쪽 런지
    { time: 24.0, lane: 1 },  // 왼발앞으로
    { time: 28.0, lane: 0 },  // 왼쪽 런지
    { time: 32.0, lane: 2 },  // 오른발앞으로
    { time: 36.0, lane: 3 },  // 오른쪽 런지
    { time: 40.0, lane: 1 },  // 왼발앞으로
    { time: 44.0, lane: 0 },  // 왼쪽 런지
    { time: 48.0, lane: 2 },  // 오른발앞으로
    { time: 52.0, lane: 3 },  // 오른쪽 런지
    { time: 56.0, lane: 1 },  // 왼발앞으로 (마무리)
];

const SONG_DURATION = 60; // 60초 재활 세션

// MediaPipe Pose 설정
const pose = new Pose({
    locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/pose/${file}`
});

pose.setOptions({
    modelComplexity: 1,
    smoothLandmarks: true,
    enableSegmentation: false,
    smoothSegmentation: false,
    minDetectionConfidence: 0.5,
    minTrackingConfidence: 0.5
});

// 4방향 런지 감지 함수 (왼/오른 손 들기 → 왼/오른발 사이드 런지로 변경)
function detectHandAndHead(landmarks) {
    if (!landmarks || landmarks.length === 0) return { isLunging: false, direction: null };
    
    const leftShoulder = landmarks[11];
    const rightShoulder = landmarks[12];
    const leftHip = landmarks[23];
    const rightHip = landmarks[24];
    const leftKnee = landmarks[25];
    const rightKnee = landmarks[26];
    const leftAnkle = landmarks[27];
    const rightAnkle = landmarks[28];
    
    if (!leftHip || !rightHip || !leftKnee || !rightKnee || !leftAnkle || !rightAnkle) {
        return { isLunging: false, direction: null };
    }
    
    // 런지 감지 (무릎 각도와 발목 위치로 판단)
    const leftKneeAngle = calculateAngle(leftHip, leftKnee, leftAnkle);
    const rightKneeAngle = calculateAngle(rightHip, rightKnee, rightAnkle);
    
    // 앞으로 나간 다리 감지 (발목 z축의 상대적 위치)
    const leftFootForward = leftAnkle.z < rightAnkle.z - 0.05; // 왼발이 더 앞에
    const rightFootForward = rightAnkle.z < leftAnkle.z - 0.05; // 오른발이 더 앞에
    
    // 사이드 런지 감지 (발목의 x축 간격 + 해당쪽 무릎 각도) - 개선된 기준
    const lateralGap = Math.abs(leftAnkle.x - rightAnkle.x); // 좌우 폭 확장 정도
    const leftWider = (rightAnkle.x - leftAnkle.x) > 0.05;   // 5cm 차이로 완화 (왼발이 더 바깥쪽)
    const rightWider = (leftAnkle.x - rightAnkle.x) > 0.05;  // 5cm 차이로 완화 (오른발이 더 바깥쪽)

    // 감지 기준 (재활 친화적, 더 관대하게)
    const sideLungeKneeThreshold = 170; // 170도로 완화 (사이드 런지 시 해당쪽 무릎 각도)
    const forwardLungeKneeThreshold = 160; // 160도로 완화 (앞런지 시 무릎 각도)
    
    // 디버깅용 콘솔 출력
    console.log(`왼무릎 각도: ${leftKneeAngle.toFixed(1)}, 오른무릎 각도: ${rightKneeAngle.toFixed(1)}`);
    console.log(`왼/오른 발 앞으로: ${leftFootForward}/${rightFootForward}, 좌우 폭: ${lateralGap.toFixed(3)} (왼쪽 넓음: ${leftWider}, 오른쪽 넓음: ${rightWider})`);
    
    // 1) 왼발 사이드 런지 (개선된 감지)
    if (leftWider && leftKneeAngle < sideLungeKneeThreshold) {
        console.log('왼발 사이드 런지 감지!');
        return { isLunging: true, direction: 'left' };
    }
    
    // 1-1) 왼발 사이드 런지 (대안: 무릎 각도만으로도 감지)
    if (leftKneeAngle < 160 && lateralGap > 0.03) { // 더 관대한 기준
        console.log('왼발 사이드 런지 감지 (대안)!');
        return { isLunging: true, direction: 'left' };
    }

    // 2) 오른발 사이드 런지 (개선된 감지)
    if (rightWider && rightKneeAngle < sideLungeKneeThreshold) {
        console.log('오른발 사이드 런지 감지!');
        return { isLunging: true, direction: 'right' };
    }
    
    // 2-1) 오른발 사이드 런지 (대안: 무릎 각도만으로도 감지)
    if (rightKneeAngle < 160 && lateralGap > 0.03) { // 더 관대한 기준
        console.log('오른발 사이드 런지 감지 (대안)!');
        return { isLunging: true, direction: 'right' };
    }

    // 3) 왼발 앞으로 런지 (보조: 기존 전/후 런지 유지)
    if (leftFootForward || leftKneeAngle < forwardLungeKneeThreshold) {
        console.log('왼발 런지 감지!');
        return { isLunging: true, direction: 'left_forward' };
    }
    
    // 4) 오른발 앞으로 런지 (보조)
    if (rightFootForward || rightKneeAngle < forwardLungeKneeThreshold) {
        console.log('오른발 런지 감지!');
        return { isLunging: true, direction: 'right_forward' };
    }
    
    // 중앙 대기 (손을 들지 않고 런지하지 않은 상태)
    return { isLunging: false, direction: null };
}

// 각도 계산 함수
function calculateAngle(a, b, c) {
    const radians = Math.atan2(c.y - b.y, c.x - b.x) - Math.atan2(a.y - b.y, a.x - b.x);
    let angle = Math.abs(radians * 180.0 / Math.PI);
    if (angle > 180.0) {
        angle = 360 - angle;
    }
    return angle;
}

// 화면 진동 효과
function screenShake(intensity) {
    if (intensity <= 0) return;
    
    screenShakeIntensity = intensity;
    const gameContainer = document.getElementById('gameContainer');
    
    const shakeX = (Math.random() - 0.5) * intensity;
    const shakeY = (Math.random() - 0.5) * intensity;
    
    gameContainer.style.transform = `translate(${shakeX}px, ${shakeY}px)`;
    
    setTimeout(() => {
        gameContainer.style.transform = 'translate(0px, 0px)';
        screenShakeIntensity = 0;
    }, 100);
}

// 파티클 시스템 (3단계)
function createParticles(x, y, count, type) {
    const colors = {
        PERFECT: ['#FFD700', '#FFA500', '#FF6B6B'],
        GOOD: ['#4ECDC4', '#45B7D1', '#96CEB4'],
        MISS: ['#FF6B6B', '#FF8E8E', '#FFB3B3']
    };
    
    const particleColors = colors[type] || colors.GOOD;
    
    for (let i = 0; i < count; i++) {
        const particle = {
            x: x,
            y: y,
            vx: (Math.random() - 0.5) * 8,
            vy: (Math.random() - 0.5) * 8 - 2,
            life: 1.0,
            decay: 0.02 + Math.random() * 0.03,
            size: 3 + Math.random() * 4,
            color: particleColors[Math.floor(Math.random() * particleColors.length)]
        };
        particleSystem.push(particle);
    }
}

// 파티클 업데이트 및 렌더링
function updateParticles() {
    const canvas = document.getElementById('particleCanvas');
    if (!canvas) return;
    
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    
    for (let i = particleSystem.length - 1; i >= 0; i--) {
        const particle = particleSystem[i];
        
        particle.x += particle.vx;
        particle.y += particle.vy;
        particle.vy += 0.2; // 중력
        particle.life -= particle.decay;
        
        if (particle.life <= 0) {
            particleSystem.splice(i, 1);
            continue;
        }
        
        ctx.save();
        ctx.globalAlpha = particle.life;
        ctx.fillStyle = particle.color;
        ctx.beginPath();
        ctx.arc(particle.x, particle.y, particle.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
    }
}

// 성취 시스템
function checkAchievements(judgment) {
    // 첫 번째 PERFECT
    if (judgment === 'PERFECT' && !achievementSystem.firstPerfect) {
        achievementSystem.firstPerfect = true;
        showAchievement('firstPerfect');
    }
    
    // 콤보 달성
    if (combo === 10 && !achievementSystem.combo10) {
        achievementSystem.combo10 = true;
        showAchievement('combo10');
    }
    
    if (combo === 20 && !achievementSystem.combo20) {
        achievementSystem.combo20 = true;
        showAchievement('combo20');
    }
    
    // 연속 PERFECT (3회 이상)
    if (judgment === 'PERFECT') {
        streakCount++;
        if (streakCount >= 3 && !achievementSystem.perfectStreak) {
            achievementSystem.perfectStreak = true;
            showAchievement('perfectStreak');
        }
    } else {
        streakCount = 0;
    }
}

// 성취 표시
function showAchievement(achievementKey) {
    const message = FEEDBACK_CONFIG.ACHIEVEMENT_MESSAGES[achievementKey];
    if (!message) return;
    
    const achievementDiv = document.createElement('div');
    achievementDiv.className = 'achievement-notification';
    achievementDiv.textContent = message;
    achievementDiv.style.cssText = `
        position: fixed;
        top: 50%;
        left: 50%;
        transform: translate(-50%, -50%);
        background: linear-gradient(45deg, #FFD700, #FFA500);
        color: white;
        padding: 20px 40px;
        border-radius: 15px;
        font-size: 24px;
        font-weight: bold;
        z-index: 1000;
        box-shadow: 0 10px 30px rgba(255, 215, 0, 0.5);
        animation: achievementPop 2s ease-out forwards;
    `;
    
    // 애니메이션 CSS 추가
    if (!document.getElementById('achievementAnimation')) {
        const style = document.createElement('style');
        style.id = 'achievementAnimation';
        style.textContent = `
            @keyframes achievementPop {
                0% { transform: translate(-50%, -50%) scale(0.5); opacity: 0; }
                20% { transform: translate(-50%, -50%) scale(1.2); opacity: 1; }
                40% { transform: translate(-50%, -50%) scale(1); opacity: 1; }
                100% { transform: translate(-50%, -50%) scale(1); opacity: 0; }
            }
        `;
        document.head.appendChild(style);
    }
    
    document.body.appendChild(achievementDiv);
    
    setTimeout(() => {
        if (achievementDiv.parentNode) {
            achievementDiv.parentNode.removeChild(achievementDiv);
        }
    }, 2000);
}

function playSound(type) {
    const audioContext = getAudioContext();
    const now = audioContext.currentTime;

    const frequencies = {
        PERFECT: [523.25, 659.25, 783.99], // C5,E5,G5
        GOOD: [392, 493.88, 587.33],       // G4,B4,D5
        MISS: [220, 246.94]                // A3,B3
    };
    const freq = frequencies[type] || frequencies.GOOD;

    freq.forEach((frequency, idx) => {
        const osc = audioContext.createOscillator();
        const gain = audioContext.createGain();
        osc.connect(gain);
        gain.connect(audioContext.destination);

        osc.frequency.setValueAtTime(frequency, now);
        osc.type = 'sine';

        gain.gain.setValueAtTime(0, now);
        gain.gain.linearRampToValueAtTime(0.1, now + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);

        const offset = idx * 0.1;
        osc.start(now + offset);
        osc.stop(now + offset + 0.3);
    });
}

// 진동 피드백 (모바일) - 3단계
function vibrate(type) {
    if (!navigator.vibrate) return;
    
    const patterns = {
        PERFECT: [50],           // 짧고 부드러운 진동
        GOOD: [100],             // 중간 진동
        MISS: [200, 100, 200]    // 강한 진동 패턴
    };
    
    navigator.vibrate(patterns[type] || [100]);
}

// 콤보 밀스톤 표시
function showComboMilestone(comboValue) {
    const milestoneDiv = document.createElement('div');
    milestoneDiv.className = 'combo-milestone';
    milestoneDiv.textContent = `${comboValue} COMBO!`;
    milestoneDiv.style.cssText = `
        position: fixed;
        top: 20%;
        left: 50%;
        transform: translateX(-50%);
        background: linear-gradient(45deg, #FF6B6B, #4ECDC4);
        color: white;
        padding: 15px 30px;
        border-radius: 25px;
        font-size: 28px;
        font-weight: bold;
        z-index: 999;
        box-shadow: 0 8px 25px rgba(255, 107, 107, 0.4);
        animation: comboPop 1.5s ease-out forwards;
    `;
    
    // 애니메이션 CSS 추가
    if (!document.getElementById('comboAnimation')) {
        const style = document.createElement('style');
        style.id = 'comboAnimation';
        style.textContent = `
            @keyframes comboPop {
                0% { transform: translateX(-50%) scale(0.8); opacity: 0; }
                30% { transform: translateX(-50%) scale(1.1); opacity: 1; }
                70% { transform: translateX(-50%) scale(1); opacity: 1; }
                100% { transform: translateX(-50%) scale(1); opacity: 0; }
            }
        `;
        document.head.appendChild(style);
    }
    
    document.body.appendChild(milestoneDiv);
    
    setTimeout(() => {
        if (milestoneDiv.parentNode) {
            milestoneDiv.parentNode.removeChild(milestoneDiv);
        }
    }, 1500);
}

// 포즈 결과 처리
pose.onResults((results) => {
    if (!isGameActive) return;
    
    // 키보드 테스트 모드일 때는 카메라 입력 무시
    if (keyboardTestMode) return;
    
    const handLungeResult = detectHandAndHead(results.poseLandmarks);
    
    // 손과 런지 상태 업데이트
    if (handLungeResult.isLunging) {
        if (!isLunging || lungeDirection !== handLungeResult.direction) {
            isLunging = true;
            lungeDirection = handLungeResult.direction;
            updatePlayerPosition(handLungeResult.direction);
        }
    } else {
        // 손을 들지 않고 런지하지 않은 상태 (중앙 대기)
        if (isLunging || playerPosition !== 'center') {
            isLunging = false;
            lungeDirection = null;
            updatePlayerPosition('center');
        }
    }
    
    updateLungeStatus();
});

// 플레이어 위치 업데이트
function updatePlayerPosition(direction) {
    playerPosition = direction;
}

// 손과 런지 상태 UI 업데이트
function updateLungeStatus() {
    let statusText = '';
    let statusColor = '#667eea';
    
    switch(playerPosition) {
        case 'left':
            statusText = '왼발 사이드 런지';
            statusColor = '#ff6b9d';
            break;
        case 'left_forward':
            statusText = '왼발 앞으로 런지';
            statusColor = '#4ecdc4';
            break;
        case 'right_forward':
            statusText = '오른발 앞으로 런지';
            statusColor = '#4ecdc4';
            break;
        case 'right':
            statusText = '오른발 사이드 런지';
            statusColor = '#2ed573';
            break;
        case 'center':
        default:
            statusText = '중앙 대기';
            statusColor = '#667eea';
            break;
    }
    
    lungeStatus.textContent = statusText;
    lungeStatus.style.color = statusColor;
    
    // 디버깅용 콘솔 출력
    if (isGameActive) {
        console.log(`현재 위치: ${playerPosition}, 런지 상태: ${isLunging}`);
    }
}

// 노트 클래스
class Note {
    constructor(lane, targetTime) {
        this.lane = lane;
        this.targetTime = targetTime;
        this.element = this.createElement();
        this.hit = false;
        this.missed = false;
        
        // 파킨슨 환자를 위한 매우 느린 속도
        const fallTime = 6; // 6초 동안 떨어짐 (재활 치료용)
        this.startTime = targetTime - fallTime;
        
        this.startAnimation();
    }
    
    createElement() {
        const note = document.createElement('div');
        note.className = 'note';
        
        // 레인별 스타일링
        const laneClasses = ['left', 'left-forward', 'right-forward', 'right'];
        note.classList.add(laneClasses[this.lane]);
        
        // 위치 설정
        const laneWidth = 140;
        const laneSpacing = 10;
        note.style.left = (this.lane * (laneWidth + laneSpacing) + 10) + 'px';
        note.style.top = '-50px';
        
        document.querySelector('.lanes-container').appendChild(note);
        return note;
    }
    
    startAnimation() {
        const fallDuration = 6000; // 6초 (파킨슨 환자용)
        this.element.style.animationDuration = fallDuration + 'ms';
    }
    
    checkHit() {
        if (this.hit || this.missed) return null;

        const currentGameTime = (Date.now() - musicStartTime) / 1000;
        const timeErrorMs = (currentGameTime - this.targetTime) * 1000; // 부호 유지
        const absErr = Math.abs(timeErrorMs);

        // (선 근접 이펙트가 필요하면 소폭 임계값으로 표시)
        if (absErr <= 20 && !this.element.classList.contains('hit-zone')) {
            this.element.classList.add('hit-zone');
        }

        let requiredPosition;
        switch (this.lane) {
            case 0: requiredPosition = 'left'; break;
            case 1: requiredPosition = 'left_forward'; break;
            case 2: requiredPosition = 'right_forward'; break;
            case 3: requiredPosition = 'right'; break;
        }

        let judgment = null;
        if (absErr <= JUDGMENT_WINDOW.PERFECT && playerPosition === requiredPosition) {
            judgment = 'PERFECT';
        } else if (absErr <= JUDGMENT_WINDOW.GOOD && playerPosition === requiredPosition) {
            judgment = 'GOOD';
        } else {
            // MISS는 여기서 만들지 않음 (선을 지난 뒤 checkMiss에서만)
            return null;
        }

        this.hit = true;
        this.processHit(judgment);
        return judgment;
    }
    
    processHit(judgment) {
        // 점수 추가
        const points = SCORE_VALUES[judgment];
        score += points;
        
        // 통계 업데이트 (3단계)
        if (judgment === 'PERFECT') perfectCount++;
        else if (judgment === 'GOOD') goodCount++;
        else if (judgment === 'MISS') missCount++;
        
        // 콤보 처리
        if (judgment !== 'MISS') {
            combo++;
            maxCombo = Math.max(maxCombo, combo);
            hitNotes++;
        } else {
            combo = 0;
        }
        
        // 피드백 시스템 실행
        this.executeFeedback(judgment);
        
        // 성취 시스템 체크
        checkAchievements(judgment);
        
        // 히트 이펙트 생성
        this.createHitEffect(judgment);
        
        // 판정 텍스트 표시
        this.showJudgmentText(judgment);
        
        // 노트 제거
        this.remove();
        
        // UI 업데이트
        updateUI();
    }
    
    // 통합 피드백 실행
    executeFeedback(judgment) {
        const laneWidth = 140;
        const laneSpacing = 10;
        const x = this.lane * (laneWidth + laneSpacing) + laneWidth/2;
        const y = window.innerHeight - 150;
        
        // 1. 화면 진동
        screenShake(FEEDBACK_CONFIG.SCREEN_SHAKE[judgment]);
        
        // 2. 파티클 효과
        createParticles(x, y, FEEDBACK_CONFIG.PARTICLE_COUNT[judgment], judgment);
        
        // 3. 사운드 피드백
        playSound(judgment);
        
        // 4. 진동 피드백 (모바일)
        vibrate(judgment);
        
        // 5. 콤보 밀스톤 체크
        if (FEEDBACK_CONFIG.COMBO_MILESTONES.includes(combo)) {
            showComboMilestone(combo);
        }
    }
    
    createHitEffect(judgment) {
        const effect = document.createElement('div');
        effect.className = 'hit-effect';
        
        const laneWidth = 140;
        const laneSpacing = 10;
        const x = this.lane * (laneWidth + laneSpacing) + laneWidth/2;
        const y = window.innerHeight - 150; // 판정 라인 위치
        
        effect.style.left = x + 'px';
        effect.style.top = y + 'px';
        
        gameContainer.appendChild(effect);
        
        setTimeout(() => {
            if (effect.parentNode) {
                effect.parentNode.removeChild(effect);
            }
        }, 300);
    }
    
    showJudgmentText(judgment) {
        const existingText = document.querySelector('.judgment-text');
        if (existingText) {
            existingText.remove();
        }
        
        const judgmentText = document.createElement('div');
        judgmentText.className = `judgment-text judgment-${judgment.toLowerCase()}`;
        judgmentText.textContent = judgment;
        
        // 레인별로 판정 텍스트 위치 설정 (우측으로 이동)
        const laneWidth = 140;
        const laneSpacing = 10;
        const laneX = this.lane * (laneWidth + laneSpacing) + laneWidth/2 + 100; // +100px 우측 이동
        
        judgmentText.style.left = laneX + 'px';
        judgmentText.style.transform = 'translateX(-50%)';
        judgmentText.style.bottom = '200px';
        
        gameContainer.appendChild(judgmentText);
        
        // MISS는 0.5초만 표시, 다른 판정은 1초 표시
        const displayTime = judgment === 'MISS' ? 500 : 1000;
        setTimeout(() => {
            if (judgmentText.parentNode) {
                judgmentText.parentNode.removeChild(judgmentText);
            }
        }, displayTime);
    }
    
    checkMiss() {
        if (this.hit || this.missed) return false;

        const currentGameTime = (Date.now() - musicStartTime) / 1000;
        const timeErrorMs = (currentGameTime - this.targetTime) * 1000; // 부호 유지(양수=늦음)

        // GOOD 범위를 넘긴 "이후" + 선을 지난 뒤(양수)일 때만 MISS
        if (timeErrorMs > JUDGMENT_WINDOW.GOOD) {
            this.missed = true;
            this.processHit('MISS');
            return true;
        }
        return false;
    }
    
    remove() {
        if (this.element && this.element.parentNode) {
            this.element.parentNode.removeChild(this.element);
        }
    }
}

// 노트 생성
function createNote(lane, targetTime) {
    const note = new Note(lane, targetTime);
    notes.push(note);
    totalNotes++;
}


// 게임 시작
function startGame() {
    hideGuide();
    
    const startScreen = document.getElementById('startScreen');
    if (startScreen) startScreen.style.display = 'none';
    
    isGameActive = true;
    score = 0;
    combo = 0;
    maxCombo = 0;
    totalNotes = 0;
    hitNotes = 0;
    notes = [];
    currentTime = 0;
    
    // 피드백 시스템 초기화 (3단계)
    perfectCount = 0;
    goodCount = 0;
    missCount = 0;
    streakCount = 0;
    lastJudgment = null;
    screenShakeIntensity = 0;
    particleSystem = [];
    achievementSystem = {
        firstPerfect: false,
        combo10: false,
        combo20: false,
        perfectStreak: false,
        noMiss: false
    };
    
    // 파티클 캔버스 생성
    createParticleCanvas();
    
    // 음악 시작 시간 기록
    musicStartTime = Date.now();
    
    // 카메라 시작
    camera.start();
    
    // 노트 생성 스케줄링 (파킨슨 환자용)
    SONG_PATTERN.forEach(pattern => {
        setTimeout(() => {
            if (isGameActive) {
                createNote(pattern.lane, pattern.time);
            }
        }, (pattern.time - 6) * 1000); // 6초 전에 노트 생성 시작
    });
    
    // 게임 루프 시작
    gameLoop();
    
    // 게임 종료 타이머
    setTimeout(() => {
        if (isGameActive) {
            endGame();
        }
    }, SONG_DURATION * 1000);
}

function createParticleCanvas() {
    const existingCanvas = document.getElementById('particleCanvas');
    if (existingCanvas) existingCanvas.remove();

    const canvas = document.createElement('canvas');
    canvas.id = 'particleCanvas';
    canvas.style.cssText = `
        position: fixed;
        top: 0; left: 0;
        width: 100%; height: 100%;
        pointer-events: none;
        z-index: 100;
    `;
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    document.body.appendChild(canvas);

    if (!__particleResizeBound) {
        window.addEventListener('resize', () => {
            const c = document.getElementById('particleCanvas');
            if (!c) return;
            c.width = window.innerWidth;
            c.height = window.innerHeight;
        });
        __particleResizeBound = true;
    }
}

// 게임 루프
function gameLoop() {
    if (!isGameActive) return;
    
    currentTime = (Date.now() - musicStartTime) / 1000;
    
    // 진행률 업데이트
    const progress = Math.min((currentTime / SONG_DURATION) * 100, 100);
    progressBar.style.width = progress + '%';
    
    // 파티클 시스템 업데이트
    updateParticles();
    
    for (let i = notes.length - 1; i >= 0; i--) {
        const note = notes[i];
        const hitResult = note.checkHit();
        if (hitResult) continue;
        if (note.checkMiss()) {
            notes.splice(i, 1);
        }
    }
    
    // 완료된 노트 제거
    notes = notes.filter(note => !note.hit && !note.missed);
    
    __rafId = requestAnimationFrame(gameLoop);
}

// UI 업데이트
function updateUI() {
    scoreDisplay.textContent = `점수: ${score}`;
    comboDisplay.textContent = `콤보: ${combo}`;
    
    const accuracy = totalNotes > 0 ? Math.round((hitNotes / totalNotes) * 100) : 100;
    accuracyDisplay.textContent = `정확도: ${accuracy}%`;
}

// 게임 종료
function endGame() {
    isGameActive = false;

    if (__rafId) {
        cancelAnimationFrame(__rafId);
        __rafId = null;
    }

    try { camera.stop(); } catch (e) { console.warn('camera.stop() failed', e); }

    // 남은 노트 정리
    notes.forEach(note => note.remove());
    notes = [];
    
    // 파티클 캔버스 정리
    const particleCanvas = document.getElementById('particleCanvas');
    if (particleCanvas) {
        particleCanvas.remove();
    }
    
    // 최종 통계 계산
    const accuracy = totalNotes > 0 ? Math.round((hitNotes / totalNotes) * 100) : 100;
    const perfectRate = totalNotes > 0 ? Math.round((perfectCount / totalNotes) * 100) : 0;
    
    // 성취 체크 (완벽한 세션)
    if (missCount === 0 && totalNotes > 0) {
        achievementSystem.noMiss = true;
        showAchievement('noMiss');
    }
    
    finalStats.innerHTML = `
        <div style="text-align: center; color: #333;">
            <h2 style="color: #4ECDC4; margin-bottom: 20px;">🎉 세션 완료! 🎉</h2>
            <div style="background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); color: white; padding: 20px; border-radius: 15px; margin: 10px 0;">
                <h3>📊 최종 점수: ${score.toLocaleString()}</h3>
                <h3>🔥 최대 콤보: ${maxCombo}</h3>
                <h3>🎯 정확도: ${accuracy}%</h3>
            </div>
            <div style="background: #f8f9fa; padding: 15px; border-radius: 10px; margin: 10px 0;">
                <h4>📈 상세 통계</h4>
                <p>💎 PERFECT: ${perfectCount} (${perfectRate}%)</p>
                <p>👍 GOOD: ${goodCount}</p>
                <p>❌ MISS: ${missCount}</p>
                <p>🎵 총 노트: ${totalNotes}</p>
            </div>
            <div style="background: linear-gradient(45deg, #FFD700, #FFA500); color: white; padding: 10px; border-radius: 8px; margin: 10px 0;">
                <p><strong>🏆 성취: ${Object.values(achievementSystem).filter(a => a).length}/5 달성!</strong></p>
            </div>
        </div>
    `;
    
    gameOver.style.display = 'flex';
}

// 게임 재시작
function restartGame() {
    gameOver.style.display = 'none';
    showGuide();
}

// 메인으로 돌아가기
function goHome() {
    window.location.href = '../fotal.html';
}

// 가이드 화면 표시 (수정)
function showGuide() {
    const startScreen = document.getElementById('startScreen');
    const guideScreen = document.getElementById('guideScreen');
    
    console.log('가이드 표시:', startScreen, guideScreen);
    
    if (startScreen) startScreen.style.display = 'none';
    if (guideScreen) {
        guideScreen.style.display = 'flex';
        guideScreen.style.opacity = '0';
        setTimeout(() => {
            guideScreen.style.opacity = '1';
        }, 10);
    }
}

// 가이드 화면 숨기기 (수정)
function hideGuide() {
    const guideScreen = document.getElementById('guideScreen');
    if (guideScreen) {
        guideScreen.style.opacity = '0';
        setTimeout(() => {
            guideScreen.style.display = 'none';
        }, 500);
    }
}

// 가이드 버튼 이벤트 리스너
document.addEventListener('DOMContentLoaded', function() {
    const showGuideBtn = document.getElementById('showGuideBtn');
    const startGameBtn = document.getElementById('startGameBtn');
    
    console.log('이벤트 리스너 등록:', showGuideBtn, startGameBtn);
    
    if (showGuideBtn) {
        showGuideBtn.addEventListener('click', function() {
            console.log('showGuideBtn 클릭됨');
            showGuide();
        });
    }
    
    if (startGameBtn) {
        startGameBtn.addEventListener('click', function() {
            console.log('startGameBtn 클릭됨');
            try { getAudioContext().resume(); } catch (_) {}
            startGame();
        });
    }
});

// 카메라 설정
const camera = new Camera(video, {
    onFrame: async () => {
        if (isGameActive) {
            await pose.send({image: video});
        }
    },
    width: 640,
    height: 480
});

// 키보드 테스트 (개발용)
document.addEventListener('keydown', function(event) {
    if (!isGameActive) return;
    
    // T 키로 키보드 테스트 모드 토글
    if (event.code === 'KeyT') {
        keyboardTestMode = !keyboardTestMode;
        console.log('키보드 테스트 모드:', keyboardTestMode ? 'ON' : 'OFF');
        return;
    }
    
    // 키보드 테스트 모드가 아닐 때는 카메라 입력 우선
    if (!keyboardTestMode) return;
    
    switch(event.code) {
        case 'ArrowLeft':
        case 'KeyA':
            event.preventDefault();
            updatePlayerPosition('left');
            break;
        case 'ArrowRight':
        case 'KeyD':
            event.preventDefault();
            updatePlayerPosition('right');
            break;
        case 'ArrowUp':
        case 'KeyW':
            event.preventDefault();
            updatePlayerPosition('left_forward');
            break;
        case 'ArrowDown':
        case 'KeyS':
            event.preventDefault();
            updatePlayerPosition('right_forward');
            break;
        case 'Space':
            event.preventDefault();
            updatePlayerPosition('center');
            break;
    }
    updateLungeStatus();
});

// 초기화
document.addEventListener('DOMContentLoaded', function() {
    // 필수 DOM 가드
    if (!document.querySelector('.lanes-container')) {
        console.warn('Missing .lanes-container in DOM');
    }
    if (!progressBar) {
        console.warn('Missing #progressBar element');
    }
    if (!gameContainer) {
        console.warn('Missing #gameContainer element');
    }
    
    updateUI();
    updateLungeStatus();
});

// 에러 처리
window.addEventListener('error', function(event) {
    console.error('게임 오류:', event.error);
});

