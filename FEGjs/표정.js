// 얼굴 분석 시스템 - 파킨슨병 관련 특징 감지
// ⚠️ 연구 및 모니터링 목적으로만 사용, 의료진단 대체 불가

// DOM 요소들
const video = document.getElementById('video');
const canvas = document.getElementById('canvas');
const ctx = canvas ? canvas.getContext('2d') : null;
const startBtn = document.getElementById('startBtn');
const stopBtn = document.getElementById('stopBtn');
const resetBtn = document.getElementById('resetBtn');
const status = document.getElementById('status');

// 차트 요소들
const dataChart = document.getElementById('dataChart');
const chartCtx = dataChart ? dataChart.getContext('2d') : null;

// 분석 결과 표시 요소들
const blinkRateElement = document.getElementById('blinkRate');
const expressionVarElement = document.getElementById('expressionVar');
const tremorLevelElement = document.getElementById('tremorLevel');
const symmetryScoreElement = document.getElementById('symmetryScore');
const riskLevelElement = document.getElementById('riskLevel');
const riskDescriptionElement = document.getElementById('riskDescription');
const recommendationsListElement = document.getElementById('recommendationsList');

// 분석 상태 변수들
let isAnalyzing = false;
let faceMesh;
let camera;
let analysisStartTime = 0;
let frameCount = 0;
const MEASUREMENT_DURATION_MS = 60 * 1000; // 60초 (연구 권장)
let autoStopTimerId = null;
let countdownIntervalId = null;

// 파킨슨병 관련 지표 데이터 (연구 지표: FACS·히포미미아·서동·운동 대칭성)
let parkinsonData = {
    blinkHistory: [],
    expressionHistory: [],       // 표정 진폭 (baseline 대비 변위, 저하=히포미미아)
    expressionVelocityHistory: [], // 표정 속도 (거리/초, 저하=얼굴 서동)
    tremorHistory: [],           // 미세 움직임 (고주파 지터, DB 저장용)
    symmetryHistory: [],         // 운동 대칭성 (좌우 움직임 비대칭)
    lastBlinkTime: 0,
    blinkCount: 0,
    isBlinking: false,
    baselineFace: null,
    previousLandmarks: null,
    previousFrameTime: 0,
    leftMovementCumul: 0,
    rightMovementCumul: 0
};

// 차트 데이터
let chartData = {
    timeLabels: [],
    blinkData: [],
    expressionData: [],
    tremorData: [],
    symmetryData: [],
    maxDataPoints: 60, // 더 많은 데이터 포인트로 부드러운 곡선
    
    // 부드러운 애니메이션을 위한 실시간 보간 데이터
    smoothData: {
        blink: [],
        expression: [],
        tremor: [],
        symmetry: []
    },
    
    // 이동 평균을 위한 버퍼
    movingAverage: {
        blink: [],
        expression: [],
        tremor: [],
        symmetry: [],
        windowSize: 5
    },
    
    lastUpdateTime: 0,
    animationId: null
};

// 연구 기반 정상 범위 (문헌: 자발 깜빡임 15~20/분, 히포미미아·서동·운동 대칭성)
const NORMAL_RANGES = {
    blinkRate: { min: 15, max: 20 },           // 분당 자발 깜빡임 (PD에서 감소)
    interBlinkIntervalMs: { max: 4000 },       // 깜빡임 간격 상한 (PD에서 증가)
    expressionAmplitude: { min: 15, max: 50 }, // 표정 진폭 (저하=히포미미아)
    expressionVelocity: { min: 20 },           // 표정 속도 0~100 (저하=얼굴 서동)
    microMovementLevel: { max: 10 },            // 미세 움직임 % (DB 보조 지표)
    motorSymmetryScore: { min: 85 }            // 운동 대칭성 % (좌우 움직임)
};

// MediaPipe Face Mesh 초기화
function initializeFaceMesh() {
    faceMesh = new FaceMesh({
        locateFile: (file) => {
            return `https://cdn.jsdelivr.net/npm/@mediapipe/face_mesh/${file}`;
        }
    });

    faceMesh.setOptions({
        maxNumFaces: 1,
        refineLandmarks: true,
        minDetectionConfidence: 0.5,
        minTrackingConfidence: 0.5
    });

    faceMesh.onResults(onFaceResults);
}

// 얼굴 감지 결과 처리
function onFaceResults(results) {
    if (!isAnalyzing) return;

    // 캔버스 크기 고정 (CSS와 동일하게)
    canvas.width = 800;
    canvas.height = 600;

    // 카메라 영상 그리기 (거울 모드)
    ctx.save();
    ctx.scale(-1, 1);
    ctx.translate(-canvas.width, 0);
    ctx.drawImage(results.image, 0, 0, canvas.width, canvas.height);
    ctx.restore();

    if (results.multiFaceLandmarks && results.multiFaceLandmarks.length > 0) {
        const landmarks = results.multiFaceLandmarks[0];
        
        // 얼굴 랜드마크 그리기
        drawFaceLandmarks(landmarks);
        
        // 파킨슨병 관련 분석 수행
        analyzeParkinsonIndicators(landmarks);
        
        frameCount++;
    }

    // UI 업데이트 (0.2초마다 - 극도로 부드러운 업데이트)
    if (frameCount % 6 === 0) {
        updateAnalysisDisplay();
    }
}

// 얼굴 랜드마크 그리기
function drawFaceLandmarks(landmarks) {
    ctx.save();
    ctx.scale(-1, 1);
    ctx.translate(-canvas.width, 0);

    // 얼굴 윤곽선 그리기
    ctx.strokeStyle = '#00fff2';
    ctx.lineWidth = 1;
    ctx.beginPath();

    // 얼굴 전체 윤곽
    const faceOval = [
        10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288,
        397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136,
        172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109
    ];

    faceOval.forEach((index, i) => {
        const landmark = landmarks[index];
        if (landmark) {
            const x = landmark.x * canvas.width;
            const y = landmark.y * canvas.height;
            if (i === 0) {
                ctx.moveTo(x, y);
            } else {
                ctx.lineTo(x, y);
            }
        }
    });
    ctx.closePath();
    ctx.stroke();

    // 눈 그리기
    drawEye(landmarks, [33, 7, 163, 144, 145, 153, 154, 155, 133, 173, 157, 158, 159, 160, 161, 246], '#ff6b6b'); // 왼쪽 눈
    drawEye(landmarks, [362, 382, 381, 380, 374, 373, 390, 249, 263, 466, 388, 387, 386, 385, 384, 398], '#ff6b6b'); // 오른쪽 눈

    // 입 그리기
    drawMouth(landmarks);

    // 코 그리기
    drawNose(landmarks);

    ctx.restore();
}

// 눈 그리기
function drawEye(landmarks, indices, color) {
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    
    indices.forEach((index, i) => {
        const landmark = landmarks[index];
        if (landmark) {
            const x = landmark.x * canvas.width;
            const y = landmark.y * canvas.height;
            if (i === 0) {
                ctx.moveTo(x, y);
            } else {
                ctx.lineTo(x, y);
            }
        }
    });
    ctx.closePath();
    ctx.stroke();
}

// 입 그리기
function drawMouth(landmarks) {
    const mouthIndices = [61, 84, 17, 314, 405, 320, 307, 375, 321, 308, 324, 318];
    ctx.strokeStyle = '#4ecdc4';
    ctx.lineWidth = 2;
    ctx.beginPath();
    
    mouthIndices.forEach((index, i) => {
        const landmark = landmarks[index];
        if (landmark) {
            const x = landmark.x * canvas.width;
            const y = landmark.y * canvas.height;
            if (i === 0) {
                ctx.moveTo(x, y);
            } else {
                ctx.lineTo(x, y);
            }
        }
    });
    ctx.closePath();
    ctx.stroke();
}

// 코 그리기
function drawNose(landmarks) {
    const noseIndices = [1, 2, 5, 4, 6, 19, 94, 125, 141, 235, 236, 3, 51, 48, 115, 131, 134, 102, 49, 220, 305, 291, 303, 267, 269, 270, 267, 271, 272];
    ctx.strokeStyle = '#45b7d1';
    ctx.lineWidth = 1.5;
    
    for (let i = 0; i < noseIndices.length - 1; i++) {
        const start = landmarks[noseIndices[i]];
        const end = landmarks[noseIndices[i + 1]];
        
        if (start && end) {
            ctx.beginPath();
            ctx.moveTo(start.x * canvas.width, start.y * canvas.height);
            ctx.lineTo(end.x * canvas.width, end.y * canvas.height);
            ctx.stroke();
        }
    }
}

// 파킨슨병 관련 지표 분석
function analyzeParkinsonIndicators(landmarks) {
    // 1. 눈 깜빡임 감지
    detectBlink(landmarks);
    
    // 2. 표정 변화량 측정
    measureExpressionVariance(landmarks);
    
    // 3. 미세 떨림 감지
    detectTremor(landmarks);
    
    // 4. 운동 대칭성 분석 (좌우 움직임)
    analyzeMotorAsymmetry(landmarks);
    
    // 이전 프레임 데이터 저장
    parkinsonData.previousLandmarks = landmarks;
}

// 눈 깜빡임 감지
function detectBlink(landmarks) {
    // 왼쪽 눈 좌표들
    const leftEyeTop = landmarks[159];      // 왼쪽 눈 위
    const leftEyeBottom = landmarks[145];   // 왼쪽 눈 아래
    const leftEyeLeft = landmarks[33];      // 왼쪽 눈 왼쪽 끝
    const leftEyeRight = landmarks[133];    // 왼쪽 눈 오른쪽 끝

    // 오른쪽 눈 좌표들
    const rightEyeTop = landmarks[386];     // 오른쪽 눈 위
    const rightEyeBottom = landmarks[374];  // 오른쪽 눈 아래
    const rightEyeLeft = landmarks[362];    // 오른쪽 눈 왼쪽 끝
    const rightEyeRight = landmarks[263];   // 오른쪽 눈 오른쪽 끝

    if (!leftEyeTop || !leftEyeBottom || !leftEyeLeft || !leftEyeRight ||
        !rightEyeTop || !rightEyeBottom || !rightEyeLeft || !rightEyeRight) return;

    // EAR (Eye Aspect Ratio) 정확한 계산
    function calculateEAR(eyeTop, eyeBottom, eyeLeft, eyeRight) {
        const height = Math.abs(eyeTop.y - eyeBottom.y);
        const width = Math.abs(eyeLeft.x - eyeRight.x);
        return height / width;
    }

    const leftEAR = calculateEAR(leftEyeTop, leftEyeBottom, leftEyeLeft, leftEyeRight);
    const rightEAR = calculateEAR(rightEyeTop, rightEyeBottom, rightEyeLeft, rightEyeRight);
    const avgEAR = (leftEAR + rightEAR) / 2;

    // 깜빡임 임계값 (EAR이 0.15 이하면 깜빡임으로 판정)
    const blinkThreshold = 0.15;

    const currentTime = Date.now();
    
    // 깜빡임 상태 추적
    if (!parkinsonData.isBlinking && avgEAR < blinkThreshold) {
        // 깜빡임 시작 (중복 방지를 위해 최소 간격 설정)
        if (currentTime - parkinsonData.lastBlinkTime > 500) {
            parkinsonData.isBlinking = true;
            parkinsonData.blinkCount++;
            parkinsonData.lastBlinkTime = currentTime;
            parkinsonData.blinkHistory.push(currentTime);
            
            // 디버깅용 로그
            console.log(`깜빡임 감지! EAR: ${avgEAR.toFixed(3)}, 총 횟수: ${parkinsonData.blinkCount}`);
        }
    } else if (parkinsonData.isBlinking && avgEAR > blinkThreshold + 0.05) {
        // 깜빡임 끝 (히스테리시스 적용)
        parkinsonData.isBlinking = false;
    }

    // 1분 이전 데이터 제거
    const oneMinuteAgo = currentTime - 60000;
    parkinsonData.blinkHistory = parkinsonData.blinkHistory.filter(time => time > oneMinuteAgo);
}

// 표정 변화량 측정
function measureExpressionVariance(landmarks) {
    if (!parkinsonData.baselineFace) {
        // 첫 번째 프레임을 기준점으로 설정
        parkinsonData.baselineFace = landmarks.map(landmark => ({...landmark}));
        return;
    }

    // 주요 표정 관련 포인트들
    const expressionPoints = [
        61, 84, 17, 314, 405, 320, 307, 375, // 입
        33, 7, 163, 144, 145, 153, 154, 155, // 왼쪽 눈
        362, 382, 381, 380, 374, 373, 390, 249, // 오른쪽 눈
        9, 10, 151, // 눈썹
    ];

    let totalVariance = 0;
    let validPoints = 0;

    expressionPoints.forEach(index => {
        const current = landmarks[index];
        const baseline = parkinsonData.baselineFace[index];
        
        if (current && baseline) {
            const distance = Math.sqrt(
                Math.pow(current.x - baseline.x, 2) + 
                Math.pow(current.y - baseline.y, 2)
            );
            totalVariance += distance;
            validPoints++;
        }
    });

    if (validPoints > 0) {
        const amplitude = (totalVariance / validPoints) * 1000; // 표정 진폭 (연구: 저하=히포미미아)
        parkinsonData.expressionHistory.push({
            time: Date.now(),
            variance: amplitude
        });

        // 표정 속도 (프레임 간 변위/시간 → 저하=얼굴 서동)
        const now = Date.now();
        if (parkinsonData.previousLandmarks && parkinsonData.previousFrameTime > 0) {
            const dtSec = (now - parkinsonData.previousFrameTime) / 1000;
            if (dtSec > 0) {
                let moveSum = 0;
                expressionPoints.forEach(index => {
                    const cur = landmarks[index];
                    const prev = parkinsonData.previousLandmarks[index];
                    if (cur && prev) {
                        moveSum += Math.sqrt(
                            Math.pow(cur.x - prev.x, 2) + Math.pow(cur.y - prev.y, 2)
                        );
                    }
                });
                const velocityRaw = (moveSum / validPoints) / dtSec;
                parkinsonData.expressionVelocityHistory.push({
                    time: now,
                    velocity: velocityRaw
                });
                const fiveMinAgo = now - 300000;
                parkinsonData.expressionVelocityHistory = parkinsonData.expressionVelocityHistory.filter(
                    d => d.time > fiveMinAgo
                );
            }
        }
    }
    parkinsonData.previousFrameTime = Date.now();

    // 5분 이전 데이터 제거
    const fiveMinutesAgo = Date.now() - 300000;
    parkinsonData.expressionHistory = parkinsonData.expressionHistory.filter(
        data => data.time > fiveMinutesAgo
    );
}

// 미세 떨림 감지 (미세 움직임, DB 보조 지표)
function detectTremor(landmarks) {
    if (!parkinsonData.previousLandmarks) return;

    // 떨림에 민감한 부위들 (입술, 턱, 눈꺼풀)
    const tremorPoints = [
        13, 14, 15, 16, 17, 18, // 상순
        61, 84, 17, 314, 405, 320, // 입꼬리
        175, 199, 200, 3, 51, 48, // 하순
        33, 7, 163, 144, 145, 153, // 왼쪽 눈꺼풀
        362, 382, 381, 380, 374, 373 // 오른쪽 눈꺼풀
    ];

    let tremorSum = 0;
    let validPoints = 0;

    tremorPoints.forEach(index => {
        const current = landmarks[index];
        const previous = parkinsonData.previousLandmarks[index];
        
        if (current && previous) {
            const movement = Math.sqrt(
                Math.pow(current.x - previous.x, 2) + 
                Math.pow(current.y - previous.y, 2)
            );
            tremorSum += movement;
            validPoints++;
        }
    });

    if (validPoints > 0) {
        const tremorLevel = (tremorSum / validPoints) * 10000; // 스케일링
        parkinsonData.tremorHistory.push({
            time: Date.now(),
            level: tremorLevel
        });

        // 30초 이전 데이터 제거
        const thirtySecondsAgo = Date.now() - 30000;
        parkinsonData.tremorHistory = parkinsonData.tremorHistory.filter(
            data => data.time > thirtySecondsAgo
        );
    }
}

// 운동 대칭성 분석 (연구: 좌우 움직임 차이, PD에서 한쪽 편 우세)
const LEFT_FACE_INDICES = [33, 133, 61, 172, 205];   // 눈·입꼬리·뺨·턱
const RIGHT_FACE_INDICES = [362, 263, 291, 397, 425];

function analyzeMotorAsymmetry(landmarks) {
    if (!parkinsonData.previousLandmarks) return;

    let leftMove = 0;
    LEFT_FACE_INDICES.forEach(index => {
        const cur = landmarks[index];
        const prev = parkinsonData.previousLandmarks[index];
        if (cur && prev) {
            leftMove += Math.sqrt(
                Math.pow(cur.x - prev.x, 2) + Math.pow(cur.y - prev.y, 2)
            );
        }
    });
    let rightMove = 0;
    RIGHT_FACE_INDICES.forEach(index => {
        const cur = landmarks[index];
        const prev = parkinsonData.previousLandmarks[index];
        if (cur && prev) {
            rightMove += Math.sqrt(
                Math.pow(cur.x - prev.x, 2) + Math.pow(cur.y - prev.y, 2)
            );
        }
    });

    parkinsonData.leftMovementCumul += leftMove;
    parkinsonData.rightMovementCumul += rightMove;

    const L = parkinsonData.leftMovementCumul;
    const R = parkinsonData.rightMovementCumul;
    const total = L + R + 1e-6;
    const asymmetry = 100 * Math.abs(L - R) / total;
    const motorSymmetryScore = Math.max(0, 100 - asymmetry);

    parkinsonData.symmetryHistory.push({
        time: Date.now(),
        score: motorSymmetryScore
    });

    const oneMinuteAgo = Date.now() - 60000;
    parkinsonData.symmetryHistory = parkinsonData.symmetryHistory.filter(
        data => data.time > oneMinuteAgo
    );
}

// 실시간 차트 그리기
function drawChart() {
    const width = dataChart.width;
    const height = dataChart.height;
    const padding = 40;
    const chartWidth = width - padding * 2;
    const chartHeight = height - padding * 2;

    // 캔버스 클리어
    chartCtx.clearRect(0, 0, width, height);

    // 배경
    chartCtx.fillStyle = '#ffffff';
    chartCtx.fillRect(0, 0, width, height);

    // 데이터가 없으면 기본 메시지 표시
    if (chartData.timeLabels.length === 0) {
        chartCtx.fillStyle = '#6c757d';
        chartCtx.font = '14px Segoe UI';
        chartCtx.textAlign = 'center';
        chartCtx.fillText('분석 데이터 수집 중...', width / 2, height / 2);
        return;
    }

    // 축 그리기
    chartCtx.strokeStyle = '#dee2e6';
    chartCtx.lineWidth = 1;
    
    // Y축
    chartCtx.beginPath();
    chartCtx.moveTo(padding, padding);
    chartCtx.lineTo(padding, height - padding);
    chartCtx.stroke();
    
    // X축
    chartCtx.beginPath();
    chartCtx.moveTo(padding, height - padding);
    chartCtx.lineTo(width - padding, height - padding);
    chartCtx.stroke();

    // 격자선 그리기
    chartCtx.strokeStyle = '#f8f9fa';
    chartCtx.lineWidth = 0.5;
    
    // 수직 격자선
    for (let i = 1; i < 6; i++) {
        const x = padding + (chartWidth / 5) * i;
        chartCtx.beginPath();
        chartCtx.moveTo(x, padding);
        chartCtx.lineTo(x, height - padding);
        chartCtx.stroke();
    }
    
    // 수평 격자선
    for (let i = 1; i < 5; i++) {
        const y = padding + (chartHeight / 4) * i;
        chartCtx.beginPath();
        chartCtx.moveTo(padding, y);
        chartCtx.lineTo(width - padding, y);
        chartCtx.stroke();
    }

    // 데이터 선 그리기 (자연스러운 스플라인 곡선)
    if (chartData.timeLabels.length > 1) {
        drawSmoothDataLine(chartData.smoothData.blink, '#3498db', '눈 깜빡임', 0, 30);
        drawSmoothDataLine(chartData.smoothData.expression, '#27ae60', '표정 진폭', 0, 50);
        drawSmoothDataLine(chartData.smoothData.tremor, '#e74c3c', '표정 속도', 0, 100);
        drawSmoothDataLine(chartData.smoothData.symmetry, '#f39c12', '운동 대칭성', 80, 100);
    }

    // 범례 그리기
    drawLegend();
}

// 이동 평균 계산 (노이즈 제거)
function calculateMovingAverage(dataArray, windowSize) {
    if (dataArray.length < windowSize) return dataArray[dataArray.length - 1] || 0;
    
    const recentData = dataArray.slice(-windowSize);
    const sum = recentData.reduce((acc, val) => acc + val, 0);
    return sum / windowSize;
}

// 부드러운 보간 함수 (지수 이동 평균)
function exponentialSmoothing(current, target, alpha = 0.3) {
    return current + alpha * (target - current);
}

// 자연스러운 스플라인 보간
function catmullRomSpline(p0, p1, p2, p3, t) {
    const t2 = t * t;
    const t3 = t2 * t;
    
    return 0.5 * (
        (2 * p1) +
        (-p0 + p2) * t +
        (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
        (-p0 + 3 * p1 - 3 * p2 + p3) * t3
    );
}

// 부드러운 이징 함수들
function easeOutCubic(t) {
    return 1 - Math.pow(1 - t, 3);
}

function easeInOutSine(t) {
    return -(Math.cos(Math.PI * t) - 1) / 2;
}

// 자연스러운 곡선 그리기 (스플라인 보간 사용)
function drawSmoothDataLine(data, color, label, minValue, maxValue) {
    if (data.length < 2) return;

    const width = dataChart.width;
    const height = dataChart.height;
    const padding = 40;
    const chartWidth = width - padding * 2;
    const chartHeight = height - padding * 2;

    // 데이터 정규화 및 좌표 변환
    const points = data.map((value, i) => {
        const x = padding + (chartWidth / (chartData.maxDataPoints - 1)) * i;
        const normalizedValue = Math.max(0, Math.min(1, (value - minValue) / (maxValue - minValue)));
        const y = height - padding - (normalizedValue * chartHeight);
        return { x, y, value };
    });

    // 그라디언트 효과
    const gradient = chartCtx.createLinearGradient(0, padding, 0, height - padding);
    gradient.addColorStop(0, color + '40'); // 40% 투명도
    gradient.addColorStop(1, color + '10'); // 10% 투명도

    // 영역 채우기 (부드러운 그라디언트)
    chartCtx.fillStyle = gradient;
    chartCtx.beginPath();
    
    if (points.length >= 4) {
        // 스플라인 곡선으로 매우 부드러운 라인
        chartCtx.moveTo(points[0].x, height - padding);
        chartCtx.lineTo(points[0].x, points[0].y);
        
        // Catmull-Rom 스플라인으로 자연스러운 곡선
        for (let i = 1; i < points.length - 2; i++) {
            const segments = 20; // 세그먼트 수 증가로 더 부드럽게
            for (let t = 0; t <= 1; t += 1/segments) {
                const x = catmullRomSpline(
                    points[Math.max(0, i-1)].x,
                    points[i].x,
                    points[i+1].x,
                    points[Math.min(points.length-1, i+2)].x,
                    t
                );
                const y = catmullRomSpline(
                    points[Math.max(0, i-1)].y,
                    points[i].y,
                    points[i+1].y,
                    points[Math.min(points.length-1, i+2)].y,
                    t
                );
                chartCtx.lineTo(x, y);
            }
        }
        
        chartCtx.lineTo(points[points.length-1].x, points[points.length-1].y);
        chartCtx.lineTo(points[points.length-1].x, height - padding);
        chartCtx.closePath();
        chartCtx.fill();
    }

    // 라인 그리기
    chartCtx.strokeStyle = color;
    chartCtx.lineWidth = 2.5;
    chartCtx.lineCap = 'round';
    chartCtx.lineJoin = 'round';
    chartCtx.beginPath();

    if (points.length >= 4) {
        chartCtx.moveTo(points[0].x, points[0].y);
        
        // 매우 부드러운 스플라인 곡선
        for (let i = 1; i < points.length - 2; i++) {
            const segments = 30; // 더 많은 세그먼트로 극도로 부드럽게
            for (let t = 0; t <= 1; t += 1/segments) {
                const x = catmullRomSpline(
                    points[Math.max(0, i-1)].x,
                    points[i].x,
                    points[i+1].x,
                    points[Math.min(points.length-1, i+2)].x,
                    t
                );
                const y = catmullRomSpline(
                    points[Math.max(0, i-1)].y,
                    points[i].y,
                    points[i+1].y,
                    points[Math.min(points.length-1, i+2)].y,
                    t
                );
                chartCtx.lineTo(x, y);
            }
        }
    } else {
        // 포인트가 적을 때는 기본 라인
        points.forEach((point, i) => {
            if (i === 0) {
                chartCtx.moveTo(point.x, point.y);
            } else {
                chartCtx.lineTo(point.x, point.y);
            }
        });
    }

    chartCtx.stroke();

    // 데이터 포인트 그리기 (펄스 애니메이션)
    const currentTime = Date.now();
    points.forEach((point, i) => {
        const isLatest = i === points.length - 1;
        const pulseScale = isLatest ? 1 + 0.3 * Math.sin(currentTime * 0.005) : 1;
        const baseRadius = isLatest ? 5 : 3;
        const radius = baseRadius * pulseScale;
        const alpha = isLatest ? 1 : 0.6;
        
        // 외곽 링 (현재 값만)
        if (isLatest) {
            chartCtx.globalAlpha = 0.3;
            chartCtx.fillStyle = color;
            chartCtx.beginPath();
            chartCtx.arc(point.x, point.y, radius + 3, 0, Math.PI * 2);
            chartCtx.fill();
        }
        
        // 메인 포인트
        chartCtx.globalAlpha = alpha;
        chartCtx.fillStyle = '#ffffff';
        chartCtx.beginPath();
        chartCtx.arc(point.x, point.y, radius, 0, Math.PI * 2);
        chartCtx.fill();
        
        chartCtx.strokeStyle = color;
        chartCtx.lineWidth = 2;
        chartCtx.stroke();
        
        chartCtx.globalAlpha = 1;
    });
}

// 범례 그리기
function drawLegend() {
    const legends = [
        { color: '#3498db', label: '눈 깜빡임' },
        { color: '#27ae60', label: '표정 진폭' },
        { color: '#e74c3c', label: '표정 속도' },
        { color: '#f39c12', label: '운동 대칭성' }
    ];

    chartCtx.font = '12px Segoe UI';
    chartCtx.textAlign = 'left';

    legends.forEach((legend, index) => {
        const x = 10;
        const y = 20 + index * 20;

        // 색상 박스
        chartCtx.fillStyle = legend.color;
        chartCtx.fillRect(x, y - 8, 12, 12);

        // 텍스트
        chartCtx.fillStyle = '#2c3e50';
        chartCtx.fillText(legend.label, x + 18, y + 2);
    });
}

// 실시간 부드러운 차트 업데이트
function startSmoothChartAnimation() {
    function animate() {
        drawChart();
        chartData.animationId = requestAnimationFrame(animate);
    }
    
    if (!chartData.animationId) {
        animate();
    }
}

function stopSmoothChartAnimation() {
    if (chartData.animationId) {
        cancelAnimationFrame(chartData.animationId);
        chartData.animationId = null;
    }
}

// 부드러운 데이터 업데이트 (이동 평균 + 지수 스무딩, 연구 지표)
function updateChartData(blinkRate, expressionAmplitude, expressionVelocity, motorSymmetryScore) {
    const currentTime = Date.now();
    const timeLabel = new Date().toLocaleTimeString().slice(-8, -3);

    // 원본 데이터에 추가
    chartData.timeLabels.push(timeLabel);
    chartData.blinkData.push(blinkRate);
    chartData.expressionData.push(expressionAmplitude);
    chartData.tremorData.push(expressionVelocity);
    chartData.symmetryData.push(motorSymmetryScore);

    // 이동 평균 버퍼 업데이트
    chartData.movingAverage.blink.push(blinkRate);
    chartData.movingAverage.expression.push(expressionAmplitude);
    chartData.movingAverage.tremor.push(expressionVelocity);
    chartData.movingAverage.symmetry.push(motorSymmetryScore);

    // 이동 평균 계산 (노이즈 제거)
    const smoothedBlink = calculateMovingAverage(chartData.movingAverage.blink, chartData.movingAverage.windowSize);
    const smoothedExpression = calculateMovingAverage(chartData.movingAverage.expression, chartData.movingAverage.windowSize);
    const smoothedTremor = calculateMovingAverage(chartData.movingAverage.tremor, chartData.movingAverage.windowSize);
    const smoothedSymmetry = calculateMovingAverage(chartData.movingAverage.symmetry, chartData.movingAverage.windowSize);

    // 부드러운 데이터 업데이트 (지수 스무딩)
    const alpha = 0.4; // 스무딩 계수 (낮을수록 더 부드러움)
    
    if (chartData.smoothData.blink.length === 0) {
        // 첫 번째 데이터
        chartData.smoothData.blink.push(smoothedBlink);
        chartData.smoothData.expression.push(smoothedExpression);
        chartData.smoothData.tremor.push(smoothedTremor);
        chartData.smoothData.symmetry.push(smoothedSymmetry);
    } else {
        // 지수 스무딩 적용
        const lastBlink = chartData.smoothData.blink[chartData.smoothData.blink.length - 1];
        const lastExpression = chartData.smoothData.expression[chartData.smoothData.expression.length - 1];
        const lastTremor = chartData.smoothData.tremor[chartData.smoothData.tremor.length - 1];
        const lastSymmetry = chartData.smoothData.symmetry[chartData.smoothData.symmetry.length - 1];

        chartData.smoothData.blink.push(exponentialSmoothing(lastBlink, smoothedBlink, alpha));
        chartData.smoothData.expression.push(exponentialSmoothing(lastExpression, smoothedExpression, alpha));
        chartData.smoothData.tremor.push(exponentialSmoothing(lastTremor, smoothedTremor, alpha));
        chartData.smoothData.symmetry.push(exponentialSmoothing(lastSymmetry, smoothedSymmetry, alpha));
    }

    // 최대 데이터 포인트 수 유지
    if (chartData.timeLabels.length > chartData.maxDataPoints) {
        chartData.timeLabels.shift();
        chartData.blinkData.shift();
        chartData.expressionData.shift();
        chartData.tremorData.shift();
        chartData.symmetryData.shift();
        
        chartData.smoothData.blink.shift();
        chartData.smoothData.expression.shift();
        chartData.smoothData.tremor.shift();
        chartData.smoothData.symmetry.shift();
        
        // 이동 평균 버퍼도 정리
        if (chartData.movingAverage.blink.length > chartData.movingAverage.windowSize * 2) {
            chartData.movingAverage.blink.shift();
            chartData.movingAverage.expression.shift();
            chartData.movingAverage.tremor.shift();
            chartData.movingAverage.symmetry.shift();
        }
    }

    chartData.lastUpdateTime = currentTime;
}

// 분석 결과 UI 업데이트 (연구 지표)
function updateAnalysisDisplay() {
    const currentTime = Date.now();
    const durationSeconds = (currentTime - analysisStartTime) / 1000;

    // 1. 눈 깜빡임 (분당, 연구: PD에서 감소)
    const blinkCount = parkinsonData.blinkHistory.length;
    const blinkRate = durationSeconds > 0 ? Math.round((blinkCount * 60) / durationSeconds) : 0;
    blinkRateElement.textContent = blinkRate;
    updateIndicatorBar('blinkBar', blinkRate, NORMAL_RANGES.blinkRate.min, NORMAL_RANGES.blinkRate.max);

    // 2. 표정 진폭 (히포미미아: 저하=의심)
    let expressionAmplitude = 0;
    if (parkinsonData.expressionHistory.length > 0) {
        const sum = parkinsonData.expressionHistory.reduce((acc, data) => acc + data.variance, 0);
        expressionAmplitude = sum / parkinsonData.expressionHistory.length;
    }
    expressionVarElement.textContent = Math.round(expressionAmplitude);
    updateIndicatorBar('expressionBar', expressionAmplitude, NORMAL_RANGES.expressionAmplitude.min, NORMAL_RANGES.expressionAmplitude.max);

    // 3. 표정 속도 (얼굴 서동: 저하=의심, 0~100 스케일)
    let expressionVelocity = 0;
    if (parkinsonData.expressionVelocityHistory.length > 0) {
        const sum = parkinsonData.expressionVelocityHistory.reduce((acc, data) => acc + data.velocity, 0);
        const meanRaw = sum / parkinsonData.expressionVelocityHistory.length;
        expressionVelocity = Math.min(100, Math.round(meanRaw * 500)); // 스케일링
    }
    tremorLevelElement.textContent = expressionVelocity;
    updateIndicatorBar('tremorBar', expressionVelocity, 0, 100);

    // 4. 운동 대칭성 (좌우 움직임, 연구: 한쪽 편 우세=의심)
    let motorSymmetryScore = 100;
    if (parkinsonData.symmetryHistory.length > 0) {
        const sum = parkinsonData.symmetryHistory.reduce((acc, data) => acc + data.score, 0);
        motorSymmetryScore = sum / parkinsonData.symmetryHistory.length;
    }
    symmetryScoreElement.textContent = Math.round(motorSymmetryScore) + '%';
    updateIndicatorBar('symmetryBar', motorSymmetryScore, NORMAL_RANGES.motorSymmetryScore.min, 100);

    // 5. 종합 위험도 (연구 지표 기준)
    let microMovementLevel = 0;
    if (parkinsonData.tremorHistory.length > 0) {
        const sum = parkinsonData.tremorHistory.reduce((acc, data) => acc + data.level, 0);
        microMovementLevel = sum / parkinsonData.tremorHistory.length;
    }
    updateRiskAssessment(blinkRate, expressionAmplitude, expressionVelocity, motorSymmetryScore, microMovementLevel);

    // 6. 차트 데이터
    updateChartData(blinkRate, expressionAmplitude, expressionVelocity, motorSymmetryScore);
}

// 지표 바 업데이트
function updateIndicatorBar(barId, value, min, max) {
    const bar = document.getElementById(barId);
    let percentage;
    
    if (barId === 'tremorBar') {
        // 표정 속도: 높을수록 좋음 (서동이면 낮음)
        percentage = Math.min((value / max) * 100, 100);
    } else if (barId === 'symmetryBar') {
        // 운동 대칭성: 높을수록 좋음
        percentage = Math.max(((value - min) / (max - min)) * 100, 0);
    } else {
        // 깜빡임·표정 진폭: 정상 범위 내일수록 좋음
        if (value < min) {
            percentage = (value / min) * 50;
        } else if (value > max) {
            percentage = 50 + ((value - max) / max) * 50;
        } else {
            percentage = 50;
        }
    }
    
    if (bar) bar.style.width = Math.min(percentage, 100) + '%';
}

// 종합 위험도 평가 (연구 지표 기준)
function updateRiskAssessment(blinkRate, expressionAmplitude, expressionVelocity, motorSymmetryScore, microMovementLevel) {
    let riskScore = 0;
    let riskFactors = [];

    if (blinkRate < NORMAL_RANGES.blinkRate.min) {
        riskScore += 2;
        riskFactors.push('자발 눈 깜빡임 감소');
    } else if (blinkRate > NORMAL_RANGES.blinkRate.max) {
        riskScore += 1;
        riskFactors.push('눈 깜빡임 빈도 증가');
    }

    if (expressionAmplitude < NORMAL_RANGES.expressionAmplitude.min) {
        riskScore += 3;
        riskFactors.push('표정 진폭 감소 (히포미미아)');
    }

    if (expressionVelocity < NORMAL_RANGES.expressionVelocity.min) {
        riskScore += 2;
        riskFactors.push('표정 속도 감소 (얼굴 서동)');
    }

    if (motorSymmetryScore < NORMAL_RANGES.motorSymmetryScore.min) {
        riskScore += 1;
        riskFactors.push('운동 대칭성 감소');
    }

    if (microMovementLevel > NORMAL_RANGES.microMovementLevel.max) {
        riskScore += 1;
        riskFactors.push('미세 움직임 증가');
    }

    // 위험도 레벨 결정
    let riskLevel, riskClass, riskDescription;
    
    if (riskScore === 0) {
        riskLevel = '정상 범위 - 특이사항 없음';
        riskClass = 'risk-low';
        riskDescription = '현재 측정된 지표들이 모두 정상 범위 내에 있습니다.';
    } else if (riskScore <= 2) {
        riskLevel = '경미한 주의 - 관찰 필요';
        riskClass = 'risk-medium';
        riskDescription = `일부 지표에서 경미한 변화가 관찰됩니다: ${riskFactors.join(', ')}`;
    } else {
        riskLevel = '전문의 상담 권장';
        riskClass = 'risk-high';
        riskDescription = `여러 지표에서 주의가 필요한 변화가 관찰됩니다: ${riskFactors.join(', ')}. 신경과 전문의 상담을 권장합니다.`;
    }

    // UI 업데이트
    riskLevelElement.textContent = riskLevel;
    riskLevelElement.className = `risk-level ${riskClass}`;
    riskDescriptionElement.textContent = riskDescription;

    // 권장사항 업데이트
    updateRecommendations(riskScore, riskFactors);
}

// 권장사항 업데이트
function updateRecommendations(riskScore, riskFactors) {
    const recommendations = [];

    if (riskScore === 0) {
        recommendations.push('정기적인 건강검진을 받으시기 바랍니다.');
        recommendations.push('균형잡힌 식단과 규칙적인 운동을 유지하세요.');
        recommendations.push('충분한 수면을 취하시기 바랍니다.');
        recommendations.push('스트레스 관리에 신경쓰시기 바랍니다.');
    } else {
        recommendations.push('신경과 전문의 상담을 권장합니다.');
        recommendations.push('정기적인 신경학적 검사를 받으시기 바랍니다.');
        
        if (riskFactors.includes('표정 변화 감소 (마스크 페이스)')) {
            recommendations.push('얼굴 근육 운동을 시도해보세요.');
            recommendations.push('거울을 보며 의식적으로 표정을 만들어보세요.');
        }
        
        if (riskFactors.includes('미세 떨림 증가')) {
            recommendations.push('카페인 섭취를 줄여보세요.');
            recommendations.push('스트레스와 피로를 관리하세요.');
        }
        
        if (riskFactors.includes('눈 깜빡임 빈도 감소')) {
            recommendations.push('의식적으로 눈을 자주 깜빡여보세요.');
            recommendations.push('눈 건조증이 있는지 확인해보세요.');
        }
    }

    // HTML 업데이트
    recommendationsListElement.innerHTML = recommendations
        .map(rec => `<li>${rec}</li>`)
        .join('');
}

// 카메라 시작
async function startCamera() {
    try {
        // 카메라 장치가 있는지 확인
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
            throw new Error('이 브라우저는 카메라를 지원하지 않습니다.');
        }

        const stream = await navigator.mediaDevices.getUserMedia({
            video: {
                width: { ideal: 1280 },
                height: { ideal: 720 },
                facingMode: 'user'
            }
        });
        
        video.srcObject = stream;
        
        // 비디오가 로드되면 캔버스 크기 설정 (고정 크기)
        video.onloadedmetadata = () => {
            canvas.width = 800;
            canvas.height = 600;
        };
        
        return true;
    } catch (error) {
        console.error('카메라 접근 오류:', error);
        
        // 오류 유형별 메시지
        let errorMessage = '❌ 카메라 접근 오류: ';
        
        if (error.name === 'NotAllowedError' || error.name === 'PermissionDeniedError') {
            errorMessage += '카메라 권한이 거부되었습니다. 브라우저 주소창의 카메라 아이콘을 클릭하여 권한을 허용해주세요.';
        } else if (error.name === 'NotFoundError' || error.name === 'DevicesNotFoundError') {
            errorMessage += '카메라를 찾을 수 없습니다. 카메라가 연결되어 있는지 확인해주세요.';
        } else if (error.name === 'NotReadableError' || error.name === 'TrackStartError') {
            errorMessage += '카메라가 다른 프로그램에서 사용 중입니다. 다른 프로그램을 종료하고 다시 시도해주세요.';
        } else if (error.name === 'OverconstrainedError' || error.name === 'ConstraintNotSatisfiedError') {
            errorMessage += '카메라 설정을 지원하지 않습니다. 다른 카메라를 시도해보세요.';
        } else if (error.name === 'TypeError') {
            errorMessage += '브라우저가 카메라를 지원하지 않습니다. Chrome, Edge, Firefox 등을 사용해주세요.';
        } else if (error.message) {
            errorMessage += error.message;
        } else {
            errorMessage += '알 수 없는 오류가 발생했습니다. 페이지를 새로고침하고 다시 시도해주세요.';
        }
        
        status.textContent = errorMessage;
        status.className = 'status ready';
        
        // HTTPS 여부 확인
        if (location.protocol !== 'https:' && location.hostname !== 'localhost' && location.hostname !== '127.0.0.1') {
            status.textContent += ' (참고: HTTPS 연결에서만 카메라를 사용할 수 있습니다)';
        }
        
        return false;
    }
}

// 분석 시작
async function startAnalysis() {
    if (isAnalyzing) return;

    const cameraStarted = await startCamera();
    if (!cameraStarted) return;

    isAnalyzing = true;
    analysisStartTime = Date.now();
    frameCount = 0;

    // 데이터 초기화
    resetAnalysisData();

    // MediaPipe 카메라 시작
    camera = new Camera(video, {
        onFrame: async () => {
            if (isAnalyzing) {
                await faceMesh.send({ image: video });
            }
        },
        width: 800,
        height: 600
    });
    
    camera.start();

    // 부드러운 차트 애니메이션 시작
    startSmoothChartAnimation();

    // UI 상태 업데이트
    status.textContent = '60초 동안 측정합니다... 남은 시간 1:00';
    status.className = 'status analyzing';
    startBtn.disabled = true;
    stopBtn.disabled = false;

    // 60초 후 자동 종료 및 저장
    clearAutoStopTimers();
    autoStopTimerId = setTimeout(() => {
        if (isAnalyzing) stopAnalysis();
    }, MEASUREMENT_DURATION_MS);

    // 남은 시간 카운트다운 (1초마다)
    countdownIntervalId = setInterval(() => {
        if (!isAnalyzing || !status) return;
        const elapsed = Date.now() - analysisStartTime;
        const remainingMs = Math.max(0, MEASUREMENT_DURATION_MS - elapsed);
        const sec = Math.ceil(remainingMs / 1000);
        status.textContent = '60초 동안 측정합니다... 남은 시간 0:' + (sec < 10 ? '0' : '') + sec;
        if (remainingMs <= 0 && countdownIntervalId) {
            clearInterval(countdownIntervalId);
            countdownIntervalId = null;
        }
    }, 1000);
}

function clearAutoStopTimers() {
    if (autoStopTimerId) {
        clearTimeout(autoStopTimerId);
        autoStopTimerId = null;
    }
    if (countdownIntervalId) {
        clearInterval(countdownIntervalId);
        countdownIntervalId = null;
    }
}

// 현재 분석 결과 요약 (연구 지표, DB 저장용)
function getCurrentAnalysisSummary() {
    const durationSeconds = analysisStartTime ? (Date.now() - analysisStartTime) / 1000 : 0;
    const blinkCount = parkinsonData.blinkHistory.length;
    const blinkRatePerMin = durationSeconds > 0 ? Math.round((blinkCount * 60) / durationSeconds) : 0;

    // 연구: 깜빡임 간격 증가(PD)
    let meanInterBlinkIntervalMs = 0;
    if (parkinsonData.blinkHistory.length >= 2) {
        const times = parkinsonData.blinkHistory.slice().sort((a, b) => a - b);
        meanInterBlinkIntervalMs = Math.round((times[times.length - 1] - times[0]) / (times.length - 1));
    }

    let expressionAmplitude = 0;
    if (parkinsonData.expressionHistory.length > 0) {
        const sum = parkinsonData.expressionHistory.reduce((acc, data) => acc + data.variance, 0);
        expressionAmplitude = Math.round(sum / parkinsonData.expressionHistory.length);
    }

    let expressionVelocity = 0;
    if (parkinsonData.expressionVelocityHistory.length > 0) {
        const sum = parkinsonData.expressionVelocityHistory.reduce((acc, data) => acc + data.velocity, 0);
        const meanRaw = sum / parkinsonData.expressionVelocityHistory.length;
        expressionVelocity = Math.min(100, Math.round(meanRaw * 500));
    }

    let motorSymmetryScore = 100;
    if (parkinsonData.symmetryHistory.length > 0) {
        const sum = parkinsonData.symmetryHistory.reduce((acc, data) => acc + data.score, 0);
        motorSymmetryScore = Math.round(sum / parkinsonData.symmetryHistory.length);
    }

    let microMovementLevel = 0;
    if (parkinsonData.tremorHistory.length > 0) {
        const sum = parkinsonData.tremorHistory.reduce((acc, data) => acc + data.level, 0);
        microMovementLevel = Math.round(sum / parkinsonData.tremorHistory.length);
    }

    const riskClass = riskLevelElement && riskLevelElement.className.includes('risk-high') ? 'high'
        : riskLevelElement && riskLevelElement.className.includes('risk-medium') ? 'medium'
        : 'low';
    const riskLevelText = riskLevelElement ? riskLevelElement.textContent : '';

    return {
        durationSeconds: Math.round(durationSeconds * 10) / 10,
        blinkCount,
        blinkRatePerMin,
        meanInterBlinkIntervalMs,
        expressionAmplitude,
        expressionVelocity,
        motorSymmetryScore,
        microMovementLevel,
        riskLevel: riskLevelText,
        riskClass,
        frameCount,
        timeLabels: chartData.timeLabels.slice(-30),
        blinkData: chartData.blinkData.slice(-30),
        expressionAmplitudeData: chartData.expressionData.slice(-30),
        expressionVelocityData: chartData.tremorData.slice(-30),
        motorSymmetryData: chartData.symmetryData.slice(-30)
    };
}

// Firestore faceAnalysis 컬렉션에 저장 (연구 지표 필드) → 저장 후 예측 호출용 docId 반환
async function saveAnalysisToFirestore(summary) {
    try {
        const { auth, db, collection, addDoc, doc, updateDoc, serverTimestamp } = await import("../FEGjs/firebase-config.js");
        const user = auth.currentUser;
        const docData = {
            userId: user ? user.uid : null,
            createdAt: serverTimestamp(),
            durationSeconds: summary.durationSeconds,
            frameCount: summary.frameCount,
            blinkCount: summary.blinkCount,
            blinkRatePerMin: summary.blinkRatePerMin,
            meanInterBlinkIntervalMs: summary.meanInterBlinkIntervalMs,
            expressionAmplitude: summary.expressionAmplitude,
            expressionVelocity: summary.expressionVelocity,
            motorSymmetryScore: summary.motorSymmetryScore,
            microMovementLevel: summary.microMovementLevel,
            riskLevel: summary.riskLevel,
            riskClass: summary.riskClass,
            chartSummary: {
                timeLabels: summary.timeLabels,
                blinkData: summary.blinkData,
                expressionAmplitudeData: summary.expressionAmplitudeData,
                expressionVelocityData: summary.expressionVelocityData,
                motorSymmetryData: summary.motorSymmetryData
            }
        };
        const faceAnalysisRef = collection(db, 'faceAnalysis');
        const ref = await addDoc(faceAnalysisRef, docData);
        return ref.id;
    } catch (err) {
        console.warn('표정 분석 결과 저장 실패:', err);
        return null;
    }
}

// 7단계: AI 예측 호출 및 문서·UI 반영
async function callPredictAndUpdate(docId, summary) {
    const section = document.getElementById('predictionSection');
    const levelEl = document.getElementById('predictionLevel');
    const descEl = document.getElementById('predictionDescription');
    if (!section || !levelEl || !descEl) return;
    try {
        const { app, getFunctions, httpsCallable } = await import("../FEGjs/firebase-config.js");
        const functions = getFunctions(app);
        const predictFaceAnalysis = httpsCallable(functions, 'predictFaceAnalysis');
        const payload = {
            blinkRatePerMin: summary.blinkRatePerMin,
            meanInterBlinkIntervalMs: summary.meanInterBlinkIntervalMs,
            expressionAmplitude: summary.expressionAmplitude,
            expressionVelocity: summary.expressionVelocity,
            motorSymmetryScore: summary.motorSymmetryScore,
            microMovementLevel: summary.microMovementLevel
        };
        const res = await predictFaceAnalysis(payload);
        const data = res.data || {};
        const label = data.label || 'normal';
        const confidence = data.confidence != null ? Math.round(data.confidence * 100) : 0;
        const labelText = { normal: '정상 범위', suspicious: '의심', high_risk: '고위험' }[label] || label;
        levelEl.textContent = `AI 예측: ${labelText} (${confidence}%)`;
        levelEl.className = 'risk-level risk-' + (label === 'high_risk' ? 'high' : label === 'suspicious' ? 'medium' : 'low');
        descEl.textContent = '서버 예측 모델 결과입니다. 참고용이며 의료 진단을 대체하지 않습니다.';
        section.style.display = 'block';
        if (docId) {
            const { auth, db, doc, updateDoc, serverTimestamp } = await import("../FEGjs/firebase-config.js");
            if (auth.currentUser) {
                try {
                    await updateDoc(doc(db, 'faceAnalysis', docId), {
                        predictionLabel: label,
                        predictionConfidence: confidence,
                        predictionAt: serverTimestamp()
                    });
                } catch (e) {
                    console.warn('예측 결과 문서 반영 실패:', e);
                }
            }
        }
    } catch (err) {
        console.warn('AI 예측 호출 실패:', err);
        levelEl.textContent = 'AI 예측: 호출 실패';
        levelEl.className = 'risk-level risk-low';
        descEl.textContent = '예측 서비스를 일시적으로 사용할 수 없습니다.';
        section.style.display = 'block';
    }
}

// 분석 중단
async function stopAnalysis() {
    isAnalyzing = false;
    clearAutoStopTimers();

    // 저장용 요약 먼저 생성 (데이터 초기화 전)
    const summary = getCurrentAnalysisSummary();
    const hadData = summary.durationSeconds > 0;

    // 부드러운 차트 애니메이션 중단
    stopSmoothChartAnimation();

    if (camera) {
        camera.stop();
    }

    if (video.srcObject) {
        const tracks = video.srcObject.getTracks();
        tracks.forEach(track => track.stop());
        video.srcObject = null;
    }

    // 캔버스 클리어
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // UI 상태 업데이트
    status.textContent = '분석이 중단되었습니다. 결과를 확인하세요.';
    status.className = 'status ready';
    startBtn.disabled = false;
    stopBtn.disabled = true;

    // DB 저장 및 7단계 예측 (분석을 한 번이라도 했을 때만)
    if (hadData) {
        status.textContent = '결과 저장 중...';
        const docId = await saveAnalysisToFirestore(summary);
        if (docId && status) {
            status.textContent = '결과가 저장되었습니다. AI 예측 중...';
            await callPredictAndUpdate(docId, summary);
            status.textContent = '분석이 중단되었습니다. 결과가 저장되었고 AI 예측이 완료되었습니다.';
        } else if (docId === null && status) {
            status.textContent = '분석이 중단되었습니다. (저장 실패 - 로그인/네트워크 확인)';
        } else if (status) {
            status.textContent = '분석이 중단되었습니다. 결과를 확인하세요.';
        }
    }
}

// 데이터 초기화
function resetAnalysisData() {
    parkinsonData = {
        blinkHistory: [],
        expressionHistory: [],
        expressionVelocityHistory: [],
        tremorHistory: [],
        symmetryHistory: [],
        lastBlinkTime: 0,
        blinkCount: 0,
        isBlinking: false,
        baselineFace: null,
        previousLandmarks: null,
        previousFrameTime: 0,
        leftMovementCumul: 0,
        rightMovementCumul: 0
    };

    // 차트 데이터 초기화
    chartData = {
        timeLabels: [],
        blinkData: [],
        expressionData: [],
        tremorData: [],
        symmetryData: [],
        maxDataPoints: 60, // 더 많은 데이터 포인트로 부드러운 곡선
        
        // 부드러운 애니메이션을 위한 실시간 보간 데이터
        smoothData: {
            blink: [],
            expression: [],
            tremor: [],
            symmetry: []
        },
        
        // 이동 평균을 위한 버퍼
        movingAverage: {
            blink: [],
            expression: [],
            tremor: [],
            symmetry: [],
            windowSize: 5
        },
        
        lastUpdateTime: 0,
        animationId: null
    };

    // UI 초기화
    blinkRateElement.textContent = '0';
    expressionVarElement.textContent = '0';
    tremorLevelElement.textContent = '0';
    symmetryScoreElement.textContent = '100%';
    
    document.getElementById('blinkBar').style.width = '0%';
    document.getElementById('expressionBar').style.width = '0%';
    document.getElementById('tremorBar').style.width = '0%';
    document.getElementById('symmetryBar').style.width = '100%';
    
    riskLevelElement.textContent = '정상 범위 - 특이사항 없음';
    riskLevelElement.className = 'risk-level risk-low';
    riskDescriptionElement.textContent = '분석을 시작하면 실시간으로 결과가 표시됩니다.';
    
    recommendationsListElement.innerHTML = `
        <li>정기적인 건강검진을 받으시기 바랍니다.</li>
        <li>균형잡힌 식단과 규칙적인 운동을 유지하세요.</li>
        <li>충분한 수면을 취하시기 바랍니다.</li>
    `;

    // 차트 초기화
    drawChart();
}

// 이벤트 리스너 등록
if (startBtn) startBtn.addEventListener('click', startAnalysis);
if (stopBtn) stopBtn.addEventListener('click', stopAnalysis);
if (resetBtn) resetBtn.addEventListener('click', () => {
    resetAnalysisData();
    if (status) {
        status.textContent = '데이터가 초기화되었습니다. 새로운 분석을 시작하세요.';
        status.className = 'status ready';
    }
});

// 초기화
document.addEventListener('DOMContentLoaded', () => {
    // 필수 DOM 요소 체크
    if (!video || !canvas || !ctx || !startBtn || !stopBtn || !status) {
        console.error('필수 DOM 요소를 찾을 수 없습니다.');
        if (status) {
            status.textContent = '페이지 요소를 찾을 수 없습니다. 페이지를 새로고침해주세요.';
            status.className = 'status error';
        }
        return;
    }
    
    initializeFaceMesh();
    resetAnalysisData();
    
    // 초기 버튼 상태
    startBtn.disabled = false;
    stopBtn.disabled = true;
});
