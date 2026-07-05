// 런지 상태 체크 JavaScript
let isDetecting = false;
let pose = null;
let camera = null;

// DOM 요소
const video = document.getElementById('video');
const canvas = document.getElementById('canvas');
const ctx = canvas.getContext('2d');
const startBtn = document.getElementById('startBtn');
const stopBtn = document.getElementById('stopBtn');
const currentAction = document.getElementById('currentAction');
const leftKneeAngle = document.getElementById('leftKneeAngle');
const rightKneeAngle = document.getElementById('rightKneeAngle');
const lateralGap = document.getElementById('lateralGap');
const detectionStatus = document.getElementById('detectionStatus');
const debugText = document.getElementById('debugText');

// MediaPipe Pose 설정
function initializePose() {
    console.log('MediaPipe Pose 초기화 시작...');
    
    try {
        pose = new Pose({
            locateFile: (file) => {
                console.log('MediaPipe 파일 로드:', file);
                return `https://cdn.jsdelivr.net/npm/@mediapipe/pose/${file}`;
            }
        });

        pose.setOptions({
            modelComplexity: 1,  // 복잡도를 1로 낮춤 (안정성 우선)
            smoothLandmarks: true,
            enableSegmentation: false,
            smoothSegmentation: false,
            minDetectionConfidence: 0.5,  // 기본값으로 복원
            minTrackingConfidence: 0.5    // 기본값으로 복원
        });

        pose.onResults((results) => {
            console.log('MediaPipe 결과 수신:', results);
            onResults(results);
        });
        
        console.log('MediaPipe Pose 초기화 완료');
    } catch (error) {
        console.error('MediaPipe 초기화 실패:', error);
    }
}

// 각도 계산 함수 (안전한 버전)
function calculateAngle(a, b, c) {
    // 랜드마크 존재 여부 확인
    if (!a || !b || !c || 
        typeof a.x === 'undefined' || typeof a.y === 'undefined' ||
        typeof b.x === 'undefined' || typeof b.y === 'undefined' ||
        typeof c.x === 'undefined' || typeof c.y === 'undefined') {
        console.warn('calculateAngle: 랜드마크 데이터가 불완전합니다', { a, b, c });
        return 180; // 기본값 반환
    }
    
    const radians = Math.atan2(c.y - b.y, c.x - b.x) - Math.atan2(a.y - b.y, a.x - b.x);
    let angle = Math.abs(radians * 180.0 / Math.PI);
    if (angle > 180.0) {
        angle = 360 - angle;
    }
    return angle;
}

// 런지 감지 함수 (개선된 버전)
function detectLunge(landmarks) {
    if (!landmarks || landmarks.length === 0) {
        return { isLunging: false, direction: null, confidence: 0 };
    }
    
    const leftHip = landmarks[23];
    const rightHip = landmarks[24];
    const leftKnee = landmarks[25];
    const rightKnee = landmarks[26];
    const leftAnkle = landmarks[27];
    const rightAnkle = landmarks[28];
    
    // 하체 부위 중 일부만 있어도 감지 시도 (더 관대하게)
    const hasLeftLeg = leftHip && leftKnee && leftAnkle;
    const hasRightLeg = rightHip && rightKnee && rightAnkle;
    
    if (!hasLeftLeg && !hasRightLeg) {
        return { isLunging: false, direction: null, confidence: 0 };
    }
    
    // 무릎 각도 계산 (안전하게)
    const leftKneeAngle = hasLeftLeg ? calculateAngle(leftHip, leftKnee, leftAnkle) : 180;
    const rightKneeAngle = hasRightLeg ? calculateAngle(rightHip, rightKnee, rightAnkle) : 180;
    
    // 앞으로 나간 다리 감지 (Z축) - 안전하게
    const leftFootForward = hasLeftLeg && hasRightLeg ? leftAnkle.z < rightAnkle.z - 0.05 : false;
    const rightFootForward = hasLeftLeg && hasRightLeg ? rightAnkle.z < leftAnkle.z - 0.05 : false;
    
    // 사이드 런지 감지 (X축) - 안전하게
    const lateralGapValue = hasLeftLeg && hasRightLeg ? Math.abs(leftAnkle.x - rightAnkle.x) : 0;
    const leftWider = hasLeftLeg && hasRightLeg ? (rightAnkle.x - leftAnkle.x) > 0.05 : false;
    const rightWider = hasLeftLeg && hasRightLeg ? (leftAnkle.x - rightAnkle.x) > 0.05 : false;
    
    // 감지 기준 (관대하게 설정)
    const sideLungeKneeThreshold = 170;
    const forwardLungeKneeThreshold = 160;
    
    // 측면 뷰 감지 (완전 옆으로 돌았을 때)
    const isSideView = detectSideView(landmarks);
    if (isSideView) {
        return detectSideViewLunge(landmarks, hasLeftLeg, hasRightLeg, leftKneeAngle, rightKneeAngle);
    }
    
    // 1) 왼발 사이드 런지
    if (leftWider && leftKneeAngle < sideLungeKneeThreshold) {
        return { 
            isLunging: true, 
            direction: 'left', 
            confidence: Math.max(0, (sideLungeKneeThreshold - leftKneeAngle) / sideLungeKneeThreshold)
        };
    }
    
    // 1-1) 왼발 사이드 런지 (대안)
    if (leftKneeAngle < 160 && lateralGapValue > 0.03) {
        return { 
            isLunging: true, 
            direction: 'left', 
            confidence: 0.7
        };
    }
    
    // 2) 오른발 사이드 런지
    if (rightWider && rightKneeAngle < sideLungeKneeThreshold) {
        return { 
            isLunging: true, 
            direction: 'right', 
            confidence: Math.max(0, (sideLungeKneeThreshold - rightKneeAngle) / sideLungeKneeThreshold)
        };
    }
    
    // 2-1) 오른발 사이드 런지 (대안)
    if (rightKneeAngle < 160 && lateralGapValue > 0.03) {
        return { 
            isLunging: true, 
            direction: 'right', 
            confidence: 0.7
        };
    }
    
    // 3) 정면 런지 방향 구별 (개선된 로직)
    const forwardLungeResult = detectForwardLungeDirection(landmarks, hasLeftLeg, hasRightLeg, leftKneeAngle, rightKneeAngle, leftFootForward, rightFootForward);
    if (forwardLungeResult.isLunging) {
        return forwardLungeResult;
    }
    
    return { isLunging: false, direction: null, confidence: 0 };
}

// 정면 런지 방향 구별 함수
function detectForwardLungeDirection(landmarks, hasLeftLeg, hasRightLeg, leftKneeAngle, rightKneeAngle, leftFootForward, rightFootForward) {
    console.log('정면 런지 방향 구별 시도');
    
    // 기본 감지 기준
    const forwardLungeKneeThreshold = 160;
    
    // 1) Z축 기반 감지 (앞으로 나간 다리)
    if (leftFootForward && hasLeftLeg && leftKneeAngle < forwardLungeKneeThreshold) {
        console.log('Z축 기반: 왼발 앞으로 런지 감지');
        return { 
            isLunging: true, 
            direction: 'left_forward', 
            confidence: Math.max(0, (forwardLungeKneeThreshold - leftKneeAngle) / forwardLungeKneeThreshold)
        };
    }
    
    if (rightFootForward && hasRightLeg && rightKneeAngle < forwardLungeKneeThreshold) {
        console.log('Z축 기반: 오른발 앞으로 런지 감지');
        return { 
            isLunging: true, 
            direction: 'right_forward', 
            confidence: Math.max(0, (forwardLungeKneeThreshold - rightKneeAngle) / forwardLungeKneeThreshold)
        };
    }
    
    // 2) 무릎 각도 기반 감지 (더 정확한 방향 구별)
    const leftKneeBent = hasLeftLeg && leftKneeAngle < forwardLungeKneeThreshold;
    const rightKneeBent = hasRightLeg && rightKneeAngle < forwardLungeKneeThreshold;
    
    if (leftKneeBent && !rightKneeBent) {
        console.log('무릎 각도 기반: 왼발 앞으로 런지 감지');
        return { 
            isLunging: true, 
            direction: 'left_forward', 
            confidence: Math.max(0, (forwardLungeKneeThreshold - leftKneeAngle) / forwardLungeKneeThreshold)
        };
    }
    
    if (rightKneeBent && !leftKneeBent) {
        console.log('무릎 각도 기반: 오른발 앞으로 런지 감지');
        return { 
            isLunging: true, 
            direction: 'right_forward', 
            confidence: Math.max(0, (forwardLungeKneeThreshold - rightKneeAngle) / forwardLungeKneeThreshold)
        };
    }
    
    // 3) 상대적 무릎 각도 비교 (더 정교한 구별)
    if (leftKneeBent && rightKneeBent) {
        const leftAngleDiff = forwardLungeKneeThreshold - leftKneeAngle;
        const rightAngleDiff = forwardLungeKneeThreshold - rightKneeAngle;
        
        if (leftAngleDiff > rightAngleDiff + 5) { // 5도 이상 차이
            console.log('상대적 각도: 왼발이 더 굽혀짐 - 왼발 앞으로 런지');
            return { 
                isLunging: true, 
                direction: 'left_forward', 
                confidence: Math.max(0, leftAngleDiff / forwardLungeKneeThreshold)
            };
        } else if (rightAngleDiff > leftAngleDiff + 5) {
            console.log('상대적 각도: 오른발이 더 굽혀짐 - 오른발 앞으로 런지');
            return { 
                isLunging: true, 
                direction: 'right_forward', 
                confidence: Math.max(0, rightAngleDiff / forwardLungeKneeThreshold)
            };
        }
    }
    
    // 4) 발목 위치 기반 감지 (X축 미세 조정)
    if (hasLeftLeg && hasRightLeg) {
        const leftAnkle = landmarks[27];
        const rightAnkle = landmarks[28];
        
        if (leftAnkle && rightAnkle && 
            typeof leftAnkle.x !== 'undefined' && typeof rightAnkle.x !== 'undefined') {
            
            const ankleXDiff = leftAnkle.x - rightAnkle.x;
            const leftKneeBent = leftKneeAngle < forwardLungeKneeThreshold;
            const rightKneeBent = rightKneeAngle < forwardLungeKneeThreshold;
            
            // 왼발이 더 앞에 있고 왼쪽 무릎이 굽혀짐
            if (ankleXDiff > 0.02 && leftKneeBent) {
                console.log('발목 위치: 왼발이 더 앞에 있음 - 왼발 앞으로 런지');
                return { 
                    isLunging: true, 
                    direction: 'left_forward', 
                    confidence: Math.max(0, (forwardLungeKneeThreshold - leftKneeAngle) / forwardLungeKneeThreshold)
                };
            }
            
            // 오른발이 더 앞에 있고 오른쪽 무릎이 굽혀짐
            if (ankleXDiff < -0.02 && rightKneeBent) {
                console.log('발목 위치: 오른발이 더 앞에 있음 - 오른발 앞으로 런지');
                return { 
                    isLunging: true, 
                    direction: 'right_forward', 
                    confidence: Math.max(0, (forwardLungeKneeThreshold - rightKneeAngle) / forwardLungeKneeThreshold)
                };
            }
        }
    }
    
    return { isLunging: false, direction: null, confidence: 0 };
}

// 측면 뷰 감지 함수
function detectSideView(landmarks) {
    if (!landmarks || landmarks.length === 0) return false;
    
    // 어깨와 엉덩이의 상대적 위치로 측면 뷰 판단
    const leftShoulder = landmarks[11];
    const rightShoulder = landmarks[12];
    const leftHip = landmarks[23];
    const rightHip = landmarks[24];
    
    // 랜드마크 존재 여부와 좌표 유효성 확인
    if (!leftShoulder || !rightShoulder || !leftHip || !rightHip ||
        typeof leftShoulder.y === 'undefined' || typeof rightShoulder.y === 'undefined' ||
        typeof leftHip.y === 'undefined' || typeof rightHip.y === 'undefined') {
        return false;
    }
    
    // 어깨와 엉덩이의 Y축 차이가 작으면 측면 뷰
    const shoulderYDiff = Math.abs(leftShoulder.y - rightShoulder.y);
    const hipYDiff = Math.abs(leftHip.y - rightHip.y);
    
    // 측면 뷰 판단 기준
    const isSideView = shoulderYDiff < 0.1 && hipYDiff < 0.1;
    
    console.log(`측면 뷰 감지: 어깨Y차이=${shoulderYDiff.toFixed(3)}, 엉덩이Y차이=${hipYDiff.toFixed(3)}, 측면뷰=${isSideView}`);
    
    return isSideView;
}

// 측면 뷰 런지 감지 함수
function detectSideViewLunge(landmarks, hasLeftLeg, hasRightLeg, leftKneeAngle, rightKneeAngle) {
    console.log('측면 뷰 런지 감지 시도');
    
    // 측면 뷰에서는 무릎 각도만으로 판단
    const sideViewThreshold = 160; // 측면 뷰에서는 더 관대하게
    
    // 왼쪽 다리 런지 감지
    if (hasLeftLeg && leftKneeAngle < sideViewThreshold) {
        console.log('측면 뷰: 왼발 런지 감지');
        return { 
            isLunging: true, 
            direction: 'left', 
            confidence: Math.max(0, (sideViewThreshold - leftKneeAngle) / sideViewThreshold)
        };
    }
    
    // 오른쪽 다리 런지 감지
    if (hasRightLeg && rightKneeAngle < sideViewThreshold) {
        console.log('측면 뷰: 오른발 런지 감지');
        return { 
            isLunging: true, 
            direction: 'right', 
            confidence: Math.max(0, (sideViewThreshold - rightKneeAngle) / sideViewThreshold)
        };
    }
    
    return { isLunging: false, direction: null, confidence: 0 };
}

// 포즈 결과 처리
function onResults(results) {
    if (!isDetecting) {
        console.log('감지 비활성화 상태');
        return;
    }
    
    console.log('포즈 결과 처리 중...', results);
    
    // 캔버스 크기 설정
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    
    // 캔버스 지우기
    ctx.save();
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    
    // 좌우 반전 (비디오와 동일하게)
    ctx.scale(-1, 1);
    ctx.translate(-canvas.width, 0);
    
    // 포즈 랜드마크 그리기
    if (results.poseLandmarks && results.poseLandmarks.length > 0) {
        console.log('포즈 랜드마크 감지됨:', results.poseLandmarks.length, '개');
        
        // MediaPipe 포즈 연결선 그리기
        drawConnectors(ctx, results.poseLandmarks, POSE_CONNECTIONS, { 
            color: '#00FF00', 
            lineWidth: 3 
        });
        
        // MediaPipe 포즈 랜드마크 그리기
        drawLandmarks(ctx, results.poseLandmarks, { 
            color: '#FF0000', 
            lineWidth: 2,
            radius: 4
        });
        
        // 하체 부위 강조 표시
        highlightLowerBody(ctx, results.poseLandmarks);
        
        // 런지 감지
        const lungeResult = detectLunge(results.poseLandmarks);
        console.log('런지 감지 결과:', lungeResult);
        updateUI(lungeResult, results.poseLandmarks);
        
        // 런지 상태에 따른 추가 시각화
        drawLungeVisualization(ctx, results.poseLandmarks, lungeResult);
    } else {
        console.log('포즈 랜드마크 없음');
        // 포즈가 감지되지 않을 때 UI 업데이트
        updateUI({ isLunging: false, direction: null, confidence: 0 }, []);
    }
    
    ctx.restore();
}

// 하체 부위 강조 표시
function highlightLowerBody(ctx, landmarks) {
    const leftHip = landmarks[23];
    const rightHip = landmarks[24];
    const leftKnee = landmarks[25];
    const rightKnee = landmarks[26];
    const leftAnkle = landmarks[27];
    const rightAnkle = landmarks[28];
    
    if (!leftHip || !rightHip || !leftKnee || !rightKnee || !leftAnkle || !rightAnkle) return;
    
    // 하체 부위 원으로 강조
    const hipColor = '#4ECDC4';
    const kneeColor = '#FF6B6B';
    const ankleColor = '#FFD700';
    
    // 엉덩이 강조
    drawCircle(ctx, leftHip, 8, hipColor);
    drawCircle(ctx, rightHip, 8, hipColor);
    
    // 무릎 강조
    drawCircle(ctx, leftKnee, 6, kneeColor);
    drawCircle(ctx, rightKnee, 6, kneeColor);
    
    // 발목 강조
    drawCircle(ctx, leftAnkle, 5, ankleColor);
    drawCircle(ctx, rightAnkle, 5, ankleColor);
    
    // 무릎-발목 연결선 (런지 감지용)
    ctx.strokeStyle = '#FFA500';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(leftKnee.x * canvas.width, leftKnee.y * canvas.height);
    ctx.lineTo(leftAnkle.x * canvas.width, leftAnkle.y * canvas.height);
    ctx.moveTo(rightKnee.x * canvas.width, rightKnee.y * canvas.height);
    ctx.lineTo(rightAnkle.x * canvas.width, rightAnkle.y * canvas.height);
    ctx.stroke();
}

// 원 그리기 헬퍼 함수
function drawCircle(ctx, landmark, radius, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(landmark.x * canvas.width, landmark.y * canvas.height, radius, 0, 2 * Math.PI);
    ctx.fill();
    
    // 테두리
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 1;
    ctx.stroke();
}

// 런지 상태 시각화
function drawLungeVisualization(ctx, landmarks, lungeResult) {
    if (!lungeResult.isLunging) return;
    
    const leftHip = landmarks[23];
    const rightHip = landmarks[24];
    const leftKnee = landmarks[25];
    const rightKnee = landmarks[26];
    const leftAnkle = landmarks[27];
    const rightAnkle = landmarks[28];
    
    if (!leftHip || !rightHip || !leftKnee || !rightKnee || !leftAnkle || !rightAnkle) return;
    
    // 런지 방향에 따른 색상
    let color = '#00FF00';
    let targetKnee, targetAnkle;
    
    switch(lungeResult.direction) {
        case 'left':
            color = '#FF6B9D';
            targetKnee = leftKnee;
            targetAnkle = leftAnkle;
            break;
        case 'right':
            color = '#2ED573';
            targetKnee = rightKnee;
            targetAnkle = rightAnkle;
            break;
        case 'left_forward':
            color = '#4ECDC4';
            targetKnee = leftKnee;
            targetAnkle = leftAnkle;
            break;
        case 'right_forward':
            color = '#4ECDC4';
            targetKnee = rightKnee;
            targetAnkle = rightAnkle;
            break;
    }
    
    // 런지 감지된 다리 강조
    ctx.strokeStyle = color;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(targetKnee.x * canvas.width, targetKnee.y * canvas.height);
    ctx.lineTo(targetAnkle.x * canvas.width, targetAnkle.y * canvas.height);
    ctx.stroke();
    
    // 신뢰도에 따른 펄스 효과
    const pulseSize = 10 + (lungeResult.confidence * 10);
    ctx.strokeStyle = color;
    ctx.lineWidth = 3;
    ctx.setLineDash([5, 5]);
    ctx.beginPath();
    ctx.arc(targetKnee.x * canvas.width, targetKnee.y * canvas.height, pulseSize, 0, 2 * Math.PI);
    ctx.stroke();
    ctx.setLineDash([]);
    
    // 상태 텍스트 표시
    const actionNames = {
        'left': '왼발 사이드 런지',
        'right': '오른발 사이드 런지',
        'left_forward': '왼발 앞으로 런지',
        'right_forward': '오른발 앞으로 런지'
    };
    
    const text = actionNames[lungeResult.direction] || '런지 감지';
    const confidence = Math.round(lungeResult.confidence * 100);
    
    // 텍스트 배경
    ctx.fillStyle = 'rgba(0, 0, 0, 0.7)';
    ctx.fillRect(10, 10, 300, 60);
    
    // 텍스트
    ctx.fillStyle = color;
    ctx.font = 'bold 16px Arial';
    ctx.fillText(text, 20, 30);
    ctx.fillText(`신뢰도: ${confidence}%`, 20, 50);
}

// UI 업데이트
function updateUI(lungeResult, landmarks) {
    // 랜드마크 안전성 확인
    if (!landmarks || landmarks.length === 0) {
        console.log('랜드마크가 없어서 UI 업데이트 건너뜀');
        return;
    }
    
    const leftHip = landmarks[23];
    const rightHip = landmarks[24];
    const leftKnee = landmarks[25];
    const rightKnee = landmarks[26];
    const leftAnkle = landmarks[27];
    const rightAnkle = landmarks[28];
    
    // 무릎 각도 계산 (안전하게)
    const leftKneeAngleValue = (leftHip && leftKnee && leftAnkle) ? 
        calculateAngle(leftHip, leftKnee, leftAnkle) : 180;
    const rightKneeAngleValue = (rightHip && rightKnee && rightAnkle) ? 
        calculateAngle(rightHip, rightKnee, rightAnkle) : 180;
    
    // 좌우 폭 계산 (안전하게)
    const lateralGapValue = (leftAnkle && rightAnkle && 
        typeof leftAnkle.x !== 'undefined' && typeof rightAnkle.x !== 'undefined') ? 
        Math.abs(leftAnkle.x - rightAnkle.x) : 0;
    
    // UI 업데이트
    leftKneeAngle.textContent = `${leftKneeAngleValue.toFixed(1)}°`;
    rightKneeAngle.textContent = `${rightKneeAngleValue.toFixed(1)}°`;
    lateralGap.textContent = lateralGapValue.toFixed(3);
    
    // 현재 동작 표시
    if (lungeResult.isLunging) {
        const actionNames = {
            'left': '왼발 사이드 런지',
            'right': '오른발 사이드 런지',
            'left_forward': '왼발 앞으로 런지',
            'right_forward': '오른발 앞으로 런지'
        };
        
        currentAction.textContent = actionNames[lungeResult.direction] || '알 수 없는 동작';
        currentAction.className = 'status-value status-good';
        
        // 신뢰도에 따른 색상 변경
        if (lungeResult.confidence > 0.8) {
            currentAction.className = 'status-value status-perfect';
        } else if (lungeResult.confidence > 0.6) {
            currentAction.className = 'status-value status-good';
        } else {
            currentAction.className = 'status-value status-warning';
        }
        
        detectionStatus.textContent = `감지됨 (신뢰도: ${(lungeResult.confidence * 100).toFixed(1)}%)`;
        detectionStatus.className = 'status-value status-good';
    } else {
        currentAction.textContent = '중앙 대기';
        currentAction.className = 'status-value status-warning';
        detectionStatus.textContent = '감지 중...';
        detectionStatus.className = 'status-value status-warning';
    }
    
    // 측면 뷰 상태 확인 (안전하게)
    const isSideView = landmarks.length > 0 ? detectSideView(landmarks) : false;
    
    // 디버그 정보 업데이트
    updateDebugInfo(lungeResult, leftKneeAngleValue, rightKneeAngleValue, lateralGapValue, isSideView);
}

// 디버그 정보 업데이트
function updateDebugInfo(lungeResult, leftAngle, rightAngle, gap, isSideView) {
    const debugInfo = `
현재 시간: ${new Date().toLocaleTimeString()}
왼쪽 무릎 각도: ${leftAngle.toFixed(1)}°
오른쪽 무릎 각도: ${rightAngle.toFixed(1)}°
좌우 폭: ${gap.toFixed(3)}
런지 상태: ${lungeResult.isLunging ? '감지됨' : '감지 안됨'}
방향: ${lungeResult.direction || '없음'}
신뢰도: ${(lungeResult.confidence * 100).toFixed(1)}%
측면 뷰: ${isSideView ? 'YES' : 'NO'}
    `.trim();
    
    debugText.textContent = debugInfo;
}

// 카메라 시작
async function startCamera() {
    try {
        console.log('카메라 시작 시도...');
        
        if (!pose) {
            console.log('MediaPipe Pose 초기화 중...');
            initializePose();
        }
        
        // MediaPipe 초기화 완료 대기
        await new Promise(resolve => setTimeout(resolve, 1000));
        
        console.log('카메라 객체 생성 중...');
        camera = new Camera(video, {
            onFrame: async () => {
                if (isDetecting && pose) {
                    try {
                        await pose.send({ image: video });
                    } catch (error) {
                        console.error('MediaPipe 처리 오류:', error);
                    }
                }
            },
            width: 640,
            height: 480
        });
        
        console.log('카메라 시작 중...');
        await camera.start();
        isDetecting = true;
        
        startBtn.textContent = '감지 중...';
        startBtn.disabled = true;
        stopBtn.disabled = false;
        
        console.log('카메라 시작 완료');
        
        // 3초 후 MediaPipe 상태 확인
        setTimeout(() => {
            if (pose) {
                console.log('MediaPipe 상태: 정상');
            } else {
                console.error('MediaPipe 초기화 실패');
            }
        }, 3000);
        
    } catch (error) {
        console.error('카메라 시작 실패:', error);
        alert('카메라 시작에 실패했습니다. 카메라 권한을 확인해주세요.');
    }
}

// 카메라 중지
function stopCamera() {
    isDetecting = false;
    
    if (camera) {
        try {
            camera.stop();
        } catch (error) {
            console.warn('카메라 중지 중 오류:', error);
        }
    }
    
    startBtn.textContent = '카메라 시작';
    startBtn.disabled = false;
    stopBtn.disabled = true;
    
    // UI 초기화
    currentAction.textContent = '대기 중';
    currentAction.className = 'status-value status-warning';
    leftKneeAngle.textContent = '0°';
    rightKneeAngle.textContent = '0°';
    lateralGap.textContent = '0.000';
    detectionStatus.textContent = '감지 중...';
    detectionStatus.className = 'status-value status-warning';
    debugText.textContent = '카메라를 시작하면 실시간 정보가 표시됩니다...';
    
    console.log('카메라 중지됨');
}

// 이벤트 리스너
document.addEventListener('DOMContentLoaded', function() {
    startBtn.addEventListener('click', startCamera);
    stopBtn.addEventListener('click', stopCamera);
    
    // 초기 상태 설정
    stopBtn.disabled = true;
    
    console.log('런지 체크 시스템 초기화 완료');
});

// 에러 처리
window.addEventListener('error', function(event) {
    console.error('시스템 오류:', event.error);
    debugText.textContent = `오류 발생: ${event.error.message}`;
});

// 페이지 언로드 시 정리
window.addEventListener('beforeunload', function() {
    stopCamera();
});
