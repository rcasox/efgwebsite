// DOM 요소들
const video = document.getElementById("video");
const canvas = document.getElementById("canvas");
const ctx = canvas.getContext("2d");

// MediaPipe 변수 (Pose = 몸전체)
let pose = null;
let camera = null;

const CANVAS_ASPECT = 1200 / 800;
const CANVAS_MIN_W = 320;

function isNarrowViewport() {
    return typeof window !== 'undefined' && window.matchMedia('(max-width: 900px)').matches;
}

function isCoarsePointer() {
    return typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches;
}

/**
 * MediaPipe Pose 옵션 — 모바일(좁은 화면·터치)에서는 가벼운 모델·임계값 완화
 * (반응형: 창 크기 바뀌면 applyMediaPipeOptionsForViewport에서 재적용)
 */
function getMediaPipeOptions() {
    const mobileLike = isNarrowViewport() || isCoarsePointer();
    return {
        modelComplexity: mobileLike ? 0 : 1,
        smoothLandmarks: true,
        minDetectionConfidence: mobileLike ? 0.6 : 0.7,
        minTrackingConfidence: mobileLike ? 0.6 : 0.7
    };
}

function applyMediaPipeOptionsForViewport() {
    if (!pose || typeof pose.setOptions !== 'function') return;
    try {
        pose.setOptions(getMediaPipeOptions());
    } catch (e) {
        console.warn('MediaPipe setOptions:', e);
    }
}

/** 게임 래퍼(화면)에 맞춰 캔버스 내부 해상도 조정 — 반응형 레이아웃과 동기 */
function syncCanvasToWrapper() {
    if (!canvas) return;
    const wrap = document.querySelector('.game-wrapper');
    if (!wrap) {
        canvas.width = 1200;
        canvas.height = 800;
        return;
    }
    const r = wrap.getBoundingClientRect();
    let w = Math.floor(r.width);
    let h = Math.floor(r.height);
    if (w < 80 || h < 80) {
        w = 1200;
        h = 800;
    } else if (isNarrowViewport()) {
        /**
         * 모바일: 래퍼는 세로(예: 9:16)인데 3:2로 캔버스만 자르면
         * 내부 픽셀(3:2) ≠ CSS 표시(세로) → 스케일이 어긋져 스켈레톤이 안 맞음.
         * 래퍼와 동일 비율로 캔버스 내부 해상도를 둔다 (video/canvas CSS 100% 동일).
         */
        const maxW = 960;
        if (w > maxW) {
            const s = maxW / w;
            w = maxW;
            h = Math.max(1, Math.floor(h * s));
        }
        w = Math.max(CANVAS_MIN_W, w);
        h = Math.max(1, h);
    } else {
        if (w / h > CANVAS_ASPECT) w = Math.round(h * CANVAS_ASPECT);
        else h = Math.round(w / CANVAS_ASPECT);
        w = Math.max(CANVAS_MIN_W, Math.min(w, 1280));
        h = Math.round(w * 800 / 1200);
    }
    if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
    }
}

canvas.width = 1200;
canvas.height = 800;

// 측정 모드: 'static' = 정적 자세, 'gait' = 보행
let currentMode = 'static';

// 측정 타이머: 측정시작 누르면 이 시간만큼만 데이터 수집, 화면에는 카운트다운 표시
const MEASURE_DURATION_SEC = 10;
/** 정면 측정 종료 후 측면 측정 전 대기(초) — 자세 전환 시간 */
const BETWEEN_PHASE_PAUSE_SEC = 2;

let isMeasuring = false;           // UI·버튼: 전체 시퀀스(정면+측면 또는 보행 1회) 진행 중
let isRecording = false;           // 실제 랜드마크 누적 구간(10초 카운트다운 중일 때만 true)
let measureTimerInterval = null;
let measureTimeLeft = MEASURE_DURATION_SEC;
/** 정적 자세: 'idle' | 'front' | 'side' | 보행 시에는 사용 안 함 */
let measureSequencePhase = 'idle';

function createEmptyPostureMetrics() {
    return {
        frameCount: 0,
        forwardAngles: [],
        lateralAngles: [],
        centerXs: [],
        centerYs: [],
        shoulderHeightDiffs: [],
        hipHeightDiffs: [],
        trunkTwistAngles: [],
        headLateralDevs: [],
        armLengthL: [],
        armLengthR: [],
        elbowAngleL: [],
        elbowAngleR: [],
        kneeAngleL: [],
        kneeAngleR: [],
        comX: [],
        comY: []
    };
}

let postureMetricsFront = createEmptyPostureMetrics();
let postureMetricsSide = createEmptyPostureMetrics();

/** 현재 누적 대상 버킷 (정면/측면/보행은 정면만) */
function getActivePostureMetrics() {
    if (currentMode === 'gait') return postureMetricsFront;
    if (measureSequencePhase === 'side') return postureMetricsSide;
    return postureMetricsFront;
}

// 보행 분석용 (gait 모드일 때만 누적)
const gaitMetrics = {
    stepCount: 0,
    stepCountL: 0,   // 왼발 착지 횟수
    stepCountR: 0,   // 오른발 착지 횟수
    lastLowerFoot: null,  // 'left' | 'right'
    ankleDiffThreshold: 0.015  // y 차이 이하면 노이즈로 무시
};

function resetMetrics() {
    postureMetricsFront = createEmptyPostureMetrics();
    postureMetricsSide = createEmptyPostureMetrics();
    gaitMetrics.stepCount = 0;
    gaitMetrics.stepCountL = 0;
    gaitMetrics.stepCountR = 0;
    gaitMetrics.lastLowerFoot = null;
}

/** 몸만 연결 (얼굴 0~10 제외) */
function getBodyConnections() {
    return (typeof POSE_CONNECTIONS !== 'undefined' && POSE_CONNECTIONS)
        ? POSE_CONNECTIONS.filter(([a, b]) => a >= 11 && b >= 11)
        : [];
}

/** 몸 랜드마크만 그리기 (11~32) */
function drawBodyLandmarks(ctx, landmarks, style) {
    if (!landmarks) return;
    for (let i = 11; i <= 32; i++) {
        if (!landmarks[i]) continue;
        const x = landmarks[i].x * ctx.canvas.width;
        const y = landmarks[i].y * ctx.canvas.height;
        ctx.fillStyle = style?.color || '#00fff2';
        ctx.beginPath();
        ctx.arc(x, y, style?.radius ?? 3, 0, Math.PI * 2);
        ctx.fill();
    }
}

/**
 * object-fit: cover 기준으로 정규 랜드마크 → 캔버스 내부 픽셀에 맞는 정규 좌표.
 * (비디오·캔버스가 같은 래퍼에 100% + cover 이므로 표시 박스 크기는 동일)
 */
function transformLandmarksForObjectFitCover(landmarks, videoEl, canvasEl) {
    if (!landmarks || !videoEl || !canvasEl) return landmarks;
    const vw = videoEl.videoWidth;
    const vh = videoEl.videoHeight;
    const cw = canvasEl.width;
    const ch = canvasEl.height;
    if (!vw || !vh || !cw || !ch) return landmarks;
    const scale = Math.max(cw / vw, ch / vh);
    const ox = (cw - vw * scale) / 2;
    const oy = (ch - vh * scale) / 2;
    return landmarks.map(function (lm) {
        const px = lm.x * vw * scale + ox;
        const py = lm.y * vh * scale + oy;
        return {
            x: px / cw,
            y: py / ch,
            z: lm.z,
            visibility: lm.visibility
        };
    });
}

// MediaPipe 초기화 (Pose)
async function initializeMediaPipe() {
    try {
        console.log('MediaPipe Pose 초기화 시작...');
        
        pose = new Pose({
            locateFile: (file) => {
                return `https://cdn.jsdelivr.net/npm/@mediapipe/pose/${file}`;
            }
        });
        
        pose.setOptions(getMediaPipeOptions());
        
        pose.onResults((results) => {
            ctx.save();
            ctx.clearRect(0, 0, canvas.width, canvas.height);
            /* 미러는 canvas CSS scaleX(-1)만 사용 (video와 동일). ctx.scale 제거로 cover 좌표와 일치 */

            if (results.poseLandmarks) {
                const drawLm = transformLandmarksForObjectFitCover(results.poseLandmarks, video, canvas);
                const bodyConn = getBodyConnections();
                const lw = Math.max(2, Math.min(6, canvas.width / 220));
                const pr = Math.max(2.5, Math.min(8, canvas.width / 160));
                if (bodyConn.length) drawConnectors(ctx, drawLm, bodyConn, {
                    color: '#00fff2',
                    lineWidth: lw
                });
                drawBodyLandmarks(ctx, drawLm, { color: '#00fff2', radius: pr });

                // 자세 지표 누적 (원본 정규 좌표 — 분석 일관성)
                updatePostureMetrics(results.poseLandmarks);
            }
            ctx.restore();
        });
        
        console.log('✅ MediaPipe Pose 초기화 완료!');
        return true;
    } catch (error) {
        console.error('❌ MediaPipe Pose 초기화 실패:', error);
        return false;
    }
}

/**
 * 캔버스 크기에 맞춰 카메라 스트림을 다시 맞춤 — 회전·반응형 리사이즈 시 필요
 */
async function createAndStartCamera() {
    if (!pose) return;
    syncCanvasToWrapper();
    const cw = canvas.width;
    const ch = canvas.height;
    if (camera) {
        try {
            camera.stop();
        } catch (e) {
            console.warn('camera.stop', e);
        }
        camera = null;
    }
    if (video) {
        video.setAttribute('playsinline', '');
        video.playsInline = true;
        video.muted = true;
    }
    camera = new Camera(video, {
        onFrame: async () => {
            if (pose) {
                await pose.send({ image: video });
            }
        },
        width: cw,
        height: ch
    });
    await camera.start();
}

// 카메라 시작
async function startCamera() {
    try {
        // 카메라 장치 확인
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
            showError('이 브라우저는 카메라를 지원하지 않습니다. Chrome, Edge, Firefox를 사용해주세요.');
            return;
        }

        await new Promise(function (resolve) {
            requestAnimationFrame(function () { requestAnimationFrame(resolve); });
        });
        syncCanvasToWrapper();

        if (!pose) {
            const success = await initializeMediaPipe();
            if (!success) {
                showError('MediaPipe Pose 초기화에 실패했습니다.');
                return;
            }
        }

        await createAndStartCamera();
        console.log('✅ 카메라 시작 완료!');
    } catch (error) {
        console.error('❌ 카메라 시작 실패:', error);
        let errorMsg = '카메라 오류: ';
        if (error.name === 'NotAllowedError') errorMsg += '카메라 권한이 거부되었습니다. 브라우저 주소창의 카메라 아이콘을 클릭하여 권한을 허용해주세요.';
        else if (error.name === 'NotFoundError') errorMsg += '카메라를 찾을 수 없습니다. 카메라가 연결되어 있는지 확인해주세요.';
        else if (error.name === 'NotReadableError') errorMsg += '카메라가 다른 프로그램에서 사용 중입니다.';
        else errorMsg += error.message || '알 수 없는 오류가 발생했습니다.';
        showError(errorMsg);
    }
}

// 에러 표시
function showError(message) {
    const error = document.createElement('div');
    error.className = 'error';
    error.textContent = message;
    document.querySelector('.game-wrapper').appendChild(error);
}

/** 세 점 p1-p2-p3에서 p2 꼭짓점 각도 (도) */
function angleDeg(p1, p2, p3) {
    const v1 = { x: p1.x - p2.x, y: p1.y - p2.y };
    const v2 = { x: p3.x - p2.x, y: p3.y - p2.y };
    const l1 = Math.hypot(v1.x, v1.y);
    const l2 = Math.hypot(v2.x, v2.y);
    if (l1 < 1e-5 || l2 < 1e-5) return null;
    const dot = (v1.x * v2.x + v1.y * v2.y) / (l1 * l2);
    return Math.acos(Math.max(-1, Math.min(1, dot))) * 180 / Math.PI;
}

// 자세 지표 업데이트 (뽑을 수 있는 값 전부) — 누적 구간(isRecording)일 때만
function updatePostureMetrics(landmarks) {
    if (!isRecording) return;
    const postureMetrics = getActivePostureMetrics();
    const nose = landmarks[0];
    const ls = landmarks[11], rs = landmarks[12];
    const le = landmarks[13], re = landmarks[14];
    const lw = landmarks[15], rw = landmarks[16];
    const lh = landmarks[23], rh = landmarks[24];
    const lk = landmarks[25], rk = landmarks[26];
    const la = landmarks[27], ra = landmarks[28];
    if (!ls || !rs || !lh || !rh) return;

    const shoulderCenter = { x: (ls.x + rs.x) / 2, y: (ls.y + rs.y) / 2 };
    const hipCenter = { x: (lh.x + rh.x) / 2, y: (lh.y + rh.y) / 2 };
    const com = { x: (shoulderCenter.x + hipCenter.x) / 2, y: (shoulderCenter.y + hipCenter.y) / 2 };

    // 1) 앞굽음
    const vx = shoulderCenter.x - hipCenter.x, vy = shoulderCenter.y - hipCenter.y;
    const len = Math.hypot(vx, vy);
    if (len > 1e-5) {
        const dot = (vx * 0 + vy * (-1)) / len;
        postureMetrics.forwardAngles.push(Math.max(0, Math.acos(Math.max(-1, Math.min(1, dot))) * 180 / Math.PI));
    }

    // 2) 어깨 좌우 기울기
    const dx = rs.x - ls.x, dy = rs.y - ls.y;
    const lenSh = Math.hypot(dx, dy);
    if (lenSh > 1e-5)
        postureMetrics.lateralAngles.push(Math.atan2(dy, dx) * 180 / Math.PI);

    postureMetrics.centerXs.push(shoulderCenter.x);
    postureMetrics.centerYs.push(shoulderCenter.y);
    postureMetrics.comX.push(com.x);
    postureMetrics.comY.push(com.y);

    // 3) 어깨 높이 차이 (왼 - 오른, 정규화 y)
    postureMetrics.shoulderHeightDiffs.push(ls.y - rs.y);
    postureMetrics.hipHeightDiffs.push(lh.y - rh.y);

    // 4) 몸통 비틀림: 어깨선과 골반선 각도 차이
    const hipDx = rh.x - lh.x, hipDy = rh.y - lh.y;
    const lenHip = Math.hypot(hipDx, hipDy);
    if (lenSh > 1e-5 && lenHip > 1e-5) {
        const aSh = Math.atan2(dy, dx);
        const aHip = Math.atan2(hipDy, hipDx);
        let twist = (aSh - aHip) * 180 / Math.PI;
        if (twist > 180) twist -= 360;
        if (twist < -180) twist += 360;
        postureMetrics.trunkTwistAngles.push(twist);
    }

    // 5) 머리 좌우 치우침
    if (nose)
        postureMetrics.headLateralDevs.push(nose.x - shoulderCenter.x);

    // 6) 팔 길이 (어깨-손목)
    if (lw) postureMetrics.armLengthL.push(Math.hypot(ls.x - lw.x, ls.y - lw.y));
    if (rw) postureMetrics.armLengthR.push(Math.hypot(rs.x - rw.x, rs.y - rw.y));

    // 7) 팔꿈치 각도
    if (le && lw) {
        const a = angleDeg(ls, le, lw);
        if (a != null) postureMetrics.elbowAngleL.push(a);
    }
    if (re && rw) {
        const a = angleDeg(rs, re, rw);
        if (a != null) postureMetrics.elbowAngleR.push(a);
    }

    // 8) 무릎 각도
    if (lk && la) {
        const a = angleDeg(lh, lk, la);
        if (a != null) postureMetrics.kneeAngleL.push(a);
    }
    if (rk && ra) {
        const a = angleDeg(rh, rk, ra);
        if (a != null) postureMetrics.kneeAngleR.push(a);
    }

    // 9) 보행 모드: 발 위치로 걸음 감지 (y가 클수록 화면에서 아래 = 착지에 가까움)
    if (currentMode === 'gait' && la && ra) {
        const th = gaitMetrics.ankleDiffThreshold;
        let lower = null;
        if (la.y > ra.y + th) lower = 'left';
        else if (ra.y > la.y + th) lower = 'right';
        if (lower && gaitMetrics.lastLowerFoot !== null && gaitMetrics.lastLowerFoot !== lower) {
            gaitMetrics.stepCount += 1;
            if (lower === 'left') gaitMetrics.stepCountL += 1;
            else gaitMetrics.stepCountR += 1;
        }
        if (lower) gaitMetrics.lastLowerFoot = lower;
    }

    postureMetrics.frameCount += 1;
}

function computePostureSummary(pm) {
    const postureMetrics = pm || postureMetricsFront;
    const n = postureMetrics.frameCount;
    const avg = arr => (arr.length ? arr.reduce((s, v) => s + v, 0) / arr.length : null);
    const std = arr => {
        if (!arr.length) return null;
        const m = avg(arr);
        const v = arr.reduce((s, x) => s + (x - m) ** 2, 0) / arr.length;
        return Math.sqrt(v);
    };
    const avgAbs = arr => (arr.length ? avg(arr.map(Math.abs)) : null);
    const maxArr = arr => (arr.length ? Math.max(...arr) : null);
    const minArr = arr => (arr.length ? Math.min(...arr) : null);

    const centerXs = postureMetrics.centerXs;
    const centerYs = postureMetrics.centerYs;
    let swayVelX = null, swayVelY = null;
    if (centerXs.length > 1) {
        const diffsX = [], diffsY = [];
        for (let i = 1; i < centerXs.length; i++) {
            diffsX.push(Math.abs(centerXs[i] - centerXs[i - 1]));
            diffsY.push(Math.abs(centerYs[i] - centerYs[i - 1]));
        }
        swayVelX = avg(diffsX);
        swayVelY = avg(diffsY);
    }

    return {
        frames: n,
        forwardAvg: postureMetrics.forwardAngles.length ? avg(postureMetrics.forwardAngles) : null,
        forwardMax: maxArr(postureMetrics.forwardAngles),
        forwardMin: minArr(postureMetrics.forwardAngles),
        lateralAvgAbs: avgAbs(postureMetrics.lateralAngles),
        lateralAvg: postureMetrics.lateralAngles.length ? avg(postureMetrics.lateralAngles) : null,
        swayStdX: std(postureMetrics.centerXs),
        swayStdY: std(postureMetrics.centerYs),
        swayVelX,
        swayVelY,
        shoulderHeightDiffAvg: postureMetrics.shoulderHeightDiffs.length ? avg(postureMetrics.shoulderHeightDiffs) : null,
        shoulderHeightDiffAbs: avgAbs(postureMetrics.shoulderHeightDiffs),
        hipHeightDiffAvg: postureMetrics.hipHeightDiffs.length ? avg(postureMetrics.hipHeightDiffs) : null,
        hipHeightDiffAbs: avgAbs(postureMetrics.hipHeightDiffs),
        trunkTwistAvg: postureMetrics.trunkTwistAngles.length ? avg(postureMetrics.trunkTwistAngles) : null,
        trunkTwistAbs: avgAbs(postureMetrics.trunkTwistAngles),
        headLateralAvg: postureMetrics.headLateralDevs.length ? avg(postureMetrics.headLateralDevs) : null,
        headLateralAbs: avgAbs(postureMetrics.headLateralDevs),
        armLengthLAvg: avg(postureMetrics.armLengthL),
        armLengthRAvg: avg(postureMetrics.armLengthR),
        armLengthRatio: (postureMetrics.armLengthL.length && postureMetrics.armLengthR.length)
            ? avg(postureMetrics.armLengthL) / Math.max(1e-5, avg(postureMetrics.armLengthR))
            : null,
        elbowLAvg: avg(postureMetrics.elbowAngleL),
        elbowRAvg: avg(postureMetrics.elbowAngleR),
        elbowLMin: minArr(postureMetrics.elbowAngleL),
        elbowRMin: minArr(postureMetrics.elbowAngleR),
        kneeLAvg: avg(postureMetrics.kneeAngleL),
        kneeRAvg: avg(postureMetrics.kneeAngleR),
        comSwayStdX: std(postureMetrics.comX),
        comSwayStdY: std(postureMetrics.comY),
        gait: currentMode === 'gait' ? (function () {
            const n = postureMetrics.frameCount;
            const dur = n > 0 ? n / 30 : 0;
            const steps = gaitMetrics.stepCount;
            return {
                stepCount: steps,
                stepCountL: gaitMetrics.stepCountL,
                stepCountR: gaitMetrics.stepCountR,
                durationSec: dur,
                cadence: dur > 0 ? (steps / dur) * 60 : null
            };
        })() : null
    };
}

/** 어깨·골반·몸통 등 "어느 쪽이 올라갔는지" 직관적 한 줄 요약 (보고서용) */
function getIntuitiveSummaryLines(s, labelPrefix) {
    const prefix = labelPrefix ? `[${labelPrefix}] ` : '';
    const lines = [];
    const th = 0.018;  // 정규화 좌표 기준, 이 이상이면 "차이 있음"으로 표시

    // 상체 앞으로 숙임
    if (s.forwardAvg != null) {
        if (s.forwardAvg > 18)
            lines.push(prefix + '상체: 앞으로 꾸부정한 경향이 있습니다.');
        else if (s.forwardAvg > 10)
            lines.push(prefix + '상체: 다소 앞으로 기울어진 편입니다.');
        else
            lines.push(prefix + '상체: 비교적 똑바른 편입니다.');
    }

    // 어깨: shoulderHeightDiff = 왼y - 오른y, 양수 = 왼쪽이 아래 = 오른쪽 어깨가 올라가 있음
    if (s.shoulderHeightDiffAvg != null) {
        const v = s.shoulderHeightDiffAvg;
        if (Math.abs(v) < th)
            lines.push(prefix + '어깨: 좌우 높이가 비슷합니다.');
        else if (v > 0)
            lines.push(prefix + '어깨: 오른쪽 어깨가 왼쪽보다 올라가 있습니다.');
        else
            lines.push(prefix + '어깨: 왼쪽 어깨가 오른쪽보다 올라가 있습니다.');
    }

    // 골반: hipHeightDiff = 왼y - 오른y, 양수 = 왼쪽이 아래 = 오른쪽 골반이 올라가 있음
    if (s.hipHeightDiffAvg != null) {
        const v = s.hipHeightDiffAvg;
        if (Math.abs(v) < th)
            lines.push(prefix + '골반: 좌우 높이가 비슷합니다.');
        else if (v > 0)
            lines.push(prefix + '골반: 오른쪽 골반이 왼쪽보다 올라가 있습니다.');
        else
            lines.push(prefix + '골반: 왼쪽 골반이 오른쪽보다 올라가 있습니다.');
    }

    // 몸통 비틀림
    if (s.trunkTwistAbs != null && s.trunkTwistAvg != null) {
        if (s.trunkTwistAbs < 3)
            lines.push(prefix + '몸통: 비틀림이 거의 없습니다.');
        else if (s.trunkTwistAvg > 0)
            lines.push(prefix + '몸통: 상체가 오른쪽으로 비틀어진 경향이 있습니다.');
        else
            lines.push(prefix + '몸통: 상체가 왼쪽으로 비틀어진 경향이 있습니다.');
    }

    // 머리 좌우 치우침: headLateral = 코x - 어깨중심x, 양수 = 머리가 오른쪽으로
    if (s.headLateralAbs != null && s.headLateralAbs > 0.02) {
        if (s.headLateralAvg != null && s.headLateralAvg > 0)
            lines.push(prefix + '머리: 머리가 오른쪽으로 치우쳐 있습니다.');
        else
            lines.push(prefix + '머리: 머리가 왼쪽으로 치우쳐 있습니다.');
    } else if (s.headLateralAvg != null) {
        lines.push(prefix + '머리: 중심에 가깝게 유지되고 있습니다.');
    }

    return lines;
}

/**
 * 어르신용「쉽게 보기」— 숫자·각도 없이 짧은 일상어만 (정면 / 측면 구분)
 * 측면에서는 좌우 비대칭 해석을 약하게 하고 앞굽음·무릎·안정성 위주
 */
function getElderSimpleLines(s, isSide) {
    const lines = [];
    const th = 0.018;
    if (s.frames < 10) {
        return ['이 구간은 측정이 짧아요. 잠시 쉬었다가 같은 자세로 다시 측정해 주세요.'];
    }

    if (s.forwardAvg != null) {
        if (s.forwardAvg > 18) lines.push('상체가 앞으로 숙여진 편이에요.');
        else if (s.forwardAvg > 10) lines.push('상체가 조금 앞으로 기울어진 편이에요.');
        else lines.push('등은 비교적 똑바른 편이에요.');
    }

    if (!isSide) {
        if (s.shoulderHeightDiffAvg != null) {
            const v = s.shoulderHeightDiffAvg;
            if (Math.abs(v) < th) lines.push('어깨 높이는 좌우가 비슷해요.');
            else if (v > 0) lines.push('오른쪽 어깨가 조금 더 올라가 있어요.');
            else lines.push('왼쪽 어깨가 조금 더 올라가 있어요.');
        }
        if (s.hipHeightDiffAvg != null) {
            const v = s.hipHeightDiffAvg;
            if (Math.abs(v) < th) lines.push('골반 높이도 좌우가 비슷해요.');
            else if (v > 0) lines.push('오른쪽 골반이 조금 더 올라가 있어요.');
            else lines.push('왼쪽 골반이 조금 더 올라가 있어요.');
        }
        if (s.trunkTwistAbs != null && s.trunkTwistAvg != null) {
            if (s.trunkTwistAbs < 3) lines.push('몸통은 크게 비틀어지지 않아요.');
            else if (s.trunkTwistAvg > 0) lines.push('몸통이 오른쪽으로 조금 비틀어진 편이에요.');
            else lines.push('몸통이 왼쪽으로 조금 비틀어진 편이에요.');
        }
        if (s.headLateralAbs != null && s.headLateralAbs > 0.02) {
            if (s.headLateralAvg != null && s.headLateralAvg > 0)
                lines.push('머리가 오른쪽으로 조금 치우쳐 있어요.');
            else lines.push('머리가 왼쪽으로 조금 치우쳐 있어요.');
        } else if (s.headLateralAvg != null) {
            lines.push('머리는 가운데 쪽에 가깝게 있어요.');
        }
        const sway = (s.swayStdX != null ? s.swayStdX : 0) + (s.swayStdY != null ? s.swayStdY : 0);
        if (s.swayStdX != null || s.swayStdY != null) {
            if (sway > 0.08) lines.push('서 있을 때 몸이 조금 흔들리는 편이에요.');
            else lines.push('서 있을 때 자세가 비교적 안정적이에요.');
        }
    } else {
        if (s.kneeLAvg != null && s.kneeRAvg != null) {
            const diff = Math.abs(s.kneeLAvg - s.kneeRAvg);
            if (diff > 15) lines.push('양쪽 무릎 굽힘 차이가 조금 있어요.');
            else lines.push('무릎 굽힘은 양쪽이 비슷한 편이에요.');
        }
        const sway = (s.swayStdX != null ? s.swayStdX : 0) + (s.swayStdY != null ? s.swayStdY : 0);
        if (s.swayStdX != null || s.swayStdY != null) {
            if (sway > 0.08) lines.push('옆에서 봐도 몸이 조금 흔들리는 편이에요.');
            else lines.push('옆에서 봐도 비교적 안정적이에요.');
        }
    }

    return lines.length ? lines : ['이 구간에서는 특별히 걱정할 만한 모습은 크지 않아 보여요.'];
}

/** 보행 모드: 숫자 없이 짧은 말만 */
function getElderGaitSimpleLines(s) {
    if (s.frames < 10) {
        return ['걸음 측정이 짧아요. 전신이 보이게 천천히 다시 걸어 주세요.'];
    }
    const lines = [];
    if (s.forwardAvg != null) {
        if (s.forwardAvg > 18) lines.push('걸을 때 상체가 앞으로 숙여진 편이에요.');
        else if (s.forwardAvg > 10) lines.push('걸을 때 상체가 조금 앞으로 기울어진 편이에요.');
        else lines.push('걸을 때 상체가 비교적 곧은 편이에요.');
    }
    if (s.gait) {
        const g = s.gait;
        if (g.stepCount != null && g.stepCount > 0) {
            lines.push('이번에 걸음이 여러 번 잡혔어요.');
        } else {
            lines.push('걸음이 잘 안 잡혔을 수 있어요. 발이 잘 보이게 걸어 주세요.');
        }
    }
    const sway = (s.swayStdX != null ? s.swayStdX : 0) + (s.swayStdY != null ? s.swayStdY : 0);
    if (s.swayStdX != null || s.swayStdY != null) {
        if (sway > 0.1) lines.push('걸을 때 몸이 조금 흔들리는 편이에요.');
        else lines.push('걸을 때 몸 움직임은 비교적 안정적인 편이에요.');
    }
    return lines.length ? lines : ['걸음 모습은 대체로 무난해 보여요.'];
}

function fillElderBulletList(listId, lineTexts) {
    const ul = document.getElementById(listId);
    if (!ul) return;
    ul.innerHTML = '';
    lineTexts.forEach(function (text) {
        const li = document.createElement('li');
        li.textContent = text;
        ul.appendChild(li);
    });
}

function fillElderSimpleBlock(sFront, sSide) {
    const grid = document.getElementById('reportElderGrid');
    const gaitBox = document.getElementById('reportElderGaitSimple');
    if (currentMode === 'gait') {
        if (grid) grid.style.display = 'none';
        if (gaitBox) {
            gaitBox.style.display = 'block';
            fillElderBulletList('reportElderGaitList', getElderGaitSimpleLines(sFront));
        }
        return;
    }
    if (grid) grid.style.display = 'grid';
    if (gaitBox) gaitBox.style.display = 'none';
    fillElderBulletList('reportElderFrontList', getElderSimpleLines(sFront, false));
    fillElderBulletList('reportElderSideList', getElderSimpleLines(sSide, true));
}

/** 단일 구간(정면 또는 측면) 요약 — 항목 생성 */
function buildSummaryItemsForSegment(s, prefix) {
    const items = [];
    let forwardLevel = '양호', symmetryLevel = '양호', swayLevel = '양호';
    let forwardText = '', symmetryText = '', swayText = '';

    if (s.frames < 10) {
        return {
            overall: prefix + '측정 시간이 짧아 충분한 데이터가 수집되지 않았습니다. 카메라에 전신이 보이도록 서서 해당 구간을 다시 측정해 주세요.',
            items: []
        };
    }

    if (s.forwardAvg != null) {
        if (s.forwardAvg > 20) {
            forwardLevel = '주의';
            forwardText = '상체가 앞으로 숙여진 경향이 있습니다. 일상에서 허리·목 통증이 있거나 균형이 불안하면 병원에서 자세 검사를 받아 보시는 것을 권합니다.';
        } else if (s.forwardAvg > 12) {
            forwardLevel = '양호';
            forwardText = '다소 앞으로 기울어진 자세가 관찰되었으나, 큰 이상 범위는 아닙니다.';
        } else {
            forwardText = '전방 자세가 비교적 수직에 가깝게 유지되고 있습니다.';
        }
        items.push({ label: prefix + '전방 자세(앞굽음)', level: forwardLevel, text: forwardText });
    }

    const asym = (s.lateralAvgAbs != null ? s.lateralAvgAbs : 0) + (s.shoulderHeightDiffAbs != null ? s.shoulderHeightDiffAbs * 100 : 0) + (s.hipHeightDiffAbs != null ? s.hipHeightDiffAbs * 100 : 0) + (s.trunkTwistAbs != null ? s.trunkTwistAbs * 0.1 : 0);
    if (s.lateralAvgAbs != null || s.shoulderHeightDiffAbs != null) {
        if (asym > 8) {
            symmetryLevel = '주의';
            symmetryText = '어깨나 골반의 좌우 높이 차이·기울기가 다소 있습니다. 한쪽으로 치우친 자세가 습관화되지 않았는지 확인해 보시고, 불편하면 병원 상담을 권합니다.';
        } else {
            symmetryText = '좌우 대칭이 비교적 양호한 편입니다.';
        }
        items.push({ label: prefix + '좌우 대칭', level: symmetryLevel, text: symmetryText });
    }

    const sway = (s.swayStdX != null ? s.swayStdX : 0) + (s.swayStdY != null ? s.swayStdY : 0);
    if (s.swayStdX != null || s.swayStdY != null) {
        if (sway > 0.08) {
            swayLevel = '주의';
            swayText = '서 있을 때 상체 흔들림이 다소 있는 편으로 관찰되었습니다. 낙상 예방을 위해 평소 균형 운동을 해 보시고, 불안정감이 크면 병원에서 검사를 받아 보시는 것이 좋습니다.';
        } else {
            swayText = '서 있을 때 자세가 비교적 안정적으로 유지되고 있습니다.';
        }
        items.push({ label: prefix + '자세 안정성(흔들림)', level: swayLevel, text: swayText });
    }

    const cautionCount = [forwardLevel, symmetryLevel, swayLevel].filter(l => l === '주의').length;
    let overall = '';
    if (cautionCount === 0)
        overall = prefix + '측정 구간에서 전방 자세, 좌우 대칭, 자세 안정성이 모두 양호한 편으로 나왔습니다. 위 수치는 참고용이며, 증상이 있으면 병원에서 정확한 검사를 받으시기 바랍니다.';
    else if (cautionCount >= 2)
        overall = prefix + '전방 자세·좌우 대칭·자세 안정성 중 일부에서 주의가 필요한 소견이 있습니다. 아래 요약을 참고하시고, 불편하시면 병원에서 자세·균형 검사를 받아 보시기를 권합니다.';
    else
        overall = prefix + '전반적으로 자세는 양호한 편이나, 일부 항목에서 참고할 만한 소견이 있습니다. 아래 요약과 상세 수치를 참고하시고, 필요 시 병원 상담을 받으시기 바랍니다.';

    return { overall, items };
}

/** 숫자를 바탕으로 "귀하의 상태" 요약 문구 생성 (참고용) */
function getUserFacingSummary(s, sSide) {
    if (sSide != null && currentMode === 'static') {
        const a = buildSummaryItemsForSegment(s, '【정면】 ');
        const b = buildSummaryItemsForSegment(sSide, '【측면】 ');
        const items = a.items.concat(b.items);
        const overall = '정면·측면 각각 약 10초씩 측정한 결과입니다.\n\n' + a.overall + '\n\n' + b.overall;
        return { overall, items };
    }
    return buildSummaryItemsForSegment(s, '');
}

function fillReportMetricsFields(s, suffix, fmt) {
    const sfx = suffix || '';
    const set = (id, val) => { const e = document.getElementById(id + sfx); if (e) e.textContent = val; };
    set('reportForwardAvg', fmt(s.forwardAvg, '°'));
    set('reportForwardMax', fmt(s.forwardMax, '°'));
    set('reportForwardMin', fmt(s.forwardMin, '°'));
    set('reportLateralAvg', fmt(s.lateralAvgAbs, '°'));
    set('reportLateralRaw', fmt(s.lateralAvg, '°'));
    set('reportSwayStdX', fmt(s.swayStdX, ''));
    set('reportSwayStdY', fmt(s.swayStdY, ''));
    set('reportSwayVelX', fmt(s.swayVelX, ''));
    set('reportSwayVelY', fmt(s.swayVelY, ''));
    set('reportShoulderHeightDiff', fmt(s.shoulderHeightDiffAvg, ''));
    set('reportShoulderHeightDiffAbs', fmt(s.shoulderHeightDiffAbs, ''));
    set('reportHipHeightDiff', fmt(s.hipHeightDiffAvg, ''));
    set('reportHipHeightDiffAbs', fmt(s.hipHeightDiffAbs, ''));
    set('reportTrunkTwistAvg', fmt(s.trunkTwistAvg, '°'));
    set('reportTrunkTwistAbs', fmt(s.trunkTwistAbs, '°'));
    set('reportHeadLateralAvg', fmt(s.headLateralAvg, ''));
    set('reportHeadLateralAbs', fmt(s.headLateralAbs, ''));
    set('reportArmLengthL', fmt(s.armLengthLAvg, ''));
    set('reportArmLengthR', fmt(s.armLengthRAvg, ''));
    set('reportArmLengthRatio', fmt(s.armLengthRatio, ''));
    set('reportElbowLAvg', fmt(s.elbowLAvg, '°'));
    set('reportElbowRAvg', fmt(s.elbowRAvg, '°'));
    set('reportElbowLMin', fmt(s.elbowLMin, '°'));
    set('reportElbowRMin', fmt(s.elbowRMin, '°'));
    set('reportKneeLAvg', fmt(s.kneeLAvg, '°'));
    set('reportKneeRAvg', fmt(s.kneeRAvg, '°'));
    set('reportComSwayStdX', fmt(s.comSwayStdX, ''));
    set('reportComSwayStdY', fmt(s.comSwayStdY, ''));
    set('reportFrames', s.frames ? String(s.frames) : '-');
}

// 보고서 채우기 및 인쇄
function fillReport() {
    const sFront = computePostureSummary(postureMetricsFront);
    const sSide = computePostureSummary(postureMetricsSide);
    const fmt = (v, unit) => (v == null || isNaN(v)) ? '-' : `${Number(v).toFixed(2)}${unit || ''}`;

    const now = new Date();
    const dateText = now.toLocaleString('ko-KR', {
        year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit'
    });

    const el = id => document.getElementById(id);
    if (el('reportDate')) el('reportDate').textContent = `측정 일시: ${dateText}`;
    if (el('reportUserId')) el('reportUserId').textContent = '사용자: 익명';

    const condStatic = '정적 자세: 정면 약 10초 → 짧은 대기 → 측면 약 10초. 구도: 전신이 화면에 들어오도록, 카메라와 2~3 m. 정면은 카메라를 바라보고, 측면은 몸 옆면이 보이도록 서 주세요.';
    const condGait = '측정 시간: 약 10초(기본). 구도: 전신이 화면에 들어오도록 카메라 앞을 걸어주세요. 카메라와 2~3 m 거리 유지.';
    if (el('reportMeasureCondition')) el('reportMeasureCondition').textContent = currentMode === 'gait' ? condGait : condStatic;
    if (el('reportModeLabel')) el('reportModeLabel').textContent = currentMode === 'gait' ? '[보행 모드 측정]' : '[정적 자세: 정면 10초 + 측면 10초]';

    const gaitSection = el('reportGaitSection');
    if (gaitSection) gaitSection.style.display = currentMode === 'gait' ? 'block' : 'none';
    const sideSection = el('reportSectionSide');
    if (sideSection) sideSection.style.display = currentMode === 'gait' ? 'none' : 'block';

    if (currentMode === 'gait' && sFront.gait) {
        const g = sFront.gait;
        const setG = (id, val) => { const e = el(id); if (e) e.textContent = val; };
        setG('reportStepCount', g.stepCount != null ? String(g.stepCount) : '-');
        setG('reportStepL', g.stepCountL != null ? String(g.stepCountL) : '-');
        setG('reportStepR', g.stepCountR != null ? String(g.stepCountR) : '-');
        setG('reportCadence', g.cadence != null ? fmt(g.cadence, ' steps/min') : '-');
        setG('reportGaitDuration', g.durationSec != null ? fmt(g.durationSec, '초') : '-');
    }

    fillReportMetricsFields(sFront, '', fmt);
    if (currentMode === 'static') {
        fillReportMetricsFields(sSide, 'Side', fmt);
    }

    // 한눈에 보기 (어깨·골반 어느 쪽이 올라갔는지 등 직관적 문장)
    const intuitiveEl = el('reportIntuitiveList');
    if (intuitiveEl) {
        intuitiveEl.innerHTML = '';
        const addLines = (lines) => {
            lines.forEach(function (text) {
                const li = document.createElement('li');
                li.textContent = text;
                intuitiveEl.appendChild(li);
            });
        };
        if (currentMode === 'static') {
            if (sFront.frames >= 10) addLines(getIntuitiveSummaryLines(sFront, '정면'));
            else {
                const li = document.createElement('li');
                li.textContent = '[정면] 측정 프레임이 부족합니다. 정면 구간을 다시 측정해 주세요.';
                intuitiveEl.appendChild(li);
            }
            if (sSide.frames >= 10) addLines(getIntuitiveSummaryLines(sSide, '측면'));
            else {
                const li = document.createElement('li');
                li.textContent = '[측면] 측정 프레임이 부족합니다. 측면 구간을 다시 측정해 주세요.';
                intuitiveEl.appendChild(li);
            }
        } else {
            if (sFront.frames >= 10) addLines(getIntuitiveSummaryLines(sFront, ''));
            else {
                const li = document.createElement('li');
                li.textContent = '측정 시간이 짧아 직관적 해석을 생성할 수 없습니다. 10초 이상 측정 후 다시 보고서를 생성해 주세요.';
                intuitiveEl.appendChild(li);
            }
        }
    }

    fillElderSimpleBlock(sFront, sSide);

    const summary = getUserFacingSummary(sFront, currentMode === 'static' ? sSide : undefined);
    let overallText = summary.overall;
    if (currentMode === 'gait' && sFront.gait && sFront.gait.stepCount != null) {
        const g = sFront.gait;
        const cadenceStr = g.cadence != null ? `, 분당 약 ${Math.round(g.cadence)}걸음(캐던스)` : '';
        overallText = `보행 측정: 총 ${g.stepCount}걸음 (왼발 ${g.stepCountL || 0}, 오른발 ${g.stepCountR || 0})${cadenceStr}로 분석되었습니다. 아래 자세 지표는 걸음 동안의 포즈를 함께 반영한 참고용입니다.\n\n` + overallText;
    }
    if (el('reportSummaryOverall')) el('reportSummaryOverall').textContent = overallText;
    const listEl = el('reportSummaryList');
    if (listEl) {
        listEl.innerHTML = '';
        summary.items.forEach(function (item) {
            const div = document.createElement('div');
            div.className = 'report-summary-item';
            const level = item.level != null ? item.level : '';
            const levelPart = level ? ' (' + level + ')' : '';
            div.innerHTML = '<strong>' + item.label + '</strong>' + levelPart + '<br>' + item.text;
            listEl.appendChild(div);
        });
        if (summary.items.length === 0) listEl.innerHTML = '';
    }

    const commentEl = el('reportComment');
    if (commentEl) {
        let comment = '※ 전방 굴곡: 골반-어깨 축이 수직에서 앞으로 기울어진 정도. 정면에서는 좌우 대칭·비틀림 해석에, 측면에서는 앞굽음·무릎 각도 등 시상면 참고에 유리합니다.\n';
        comment += '※ 본 수치는 비디오 포즈 추정 기반 참고용이며, 최종 진단과 치료는 반드시 전문의 진료를 받으세요.';
        commentEl.textContent = comment;
    }

    collapseReportDetail();
}

/** 보고서「상세보기」접기 — 새 보고서 채울 때마다 호출 */
function collapseReportDetail() {
    const panel = document.getElementById('reportDetailPanel');
    const btn = document.getElementById('reportDetailToggle');
    if (panel) panel.hidden = true;
    if (btn) {
        btn.setAttribute('aria-expanded', 'false');
        const t = btn.querySelector('.report-detail-toggle-text');
        if (t) t.textContent = '상세보기';
        const ch = btn.querySelector('.report-detail-chevron');
        if (ch) ch.textContent = '▼';
    }
}

function bindReportDetailToggle() {
    const btn = document.getElementById('reportDetailToggle');
    const panel = document.getElementById('reportDetailPanel');
    if (!btn || !panel) return;
    btn.addEventListener('click', function () {
        const willExpand = panel.hidden;
        panel.hidden = !willExpand;
        btn.setAttribute('aria-expanded', willExpand ? 'true' : 'false');
        const t = btn.querySelector('.report-detail-toggle-text');
        if (t) t.textContent = willExpand ? '상세보기 접기' : '상세보기';
        const ch = btn.querySelector('.report-detail-chevron');
        if (ch) ch.textContent = willExpand ? '▲' : '▼';
    });
}

// 외부에서 호출할 보고서(PDF) 함수
function printBodyReport() {
    const report = document.getElementById('reportContainer');
    if (!report) return;
    fillReport();
    report.style.display = 'block';
    // 약간의 렌더링 시간 후 인쇄
    setTimeout(() => {
        window.print();
    }, 200);
}

// 전역에서 접근 가능하도록
window.printBodyReport = printBodyReport;

function setMeasureGuideForMode() {
    const guide = document.getElementById('measureGuide');
    if (!guide) return;
    if (currentMode === 'gait') {
        guide.innerHTML = '<strong>측정 방법 (보행)</strong><br>' +
            '측정 시간: 약 10초 동안 카메라 앞을 걸어주세요.<br>' +
            '구도: 전신이 화면에 들어오도록 걸어주세요. 카메라와 2~3 m 거리를 유지합니다.<br>' +
            '걷기: 정면을 향해 자연스럽게 걸으면 됩니다. 좌우로 왔다 갔다 걸어도 됩니다.';
    } else {
        guide.innerHTML = '<strong>측정 방법 (정적 자세: 정면 + 측면)</strong><br>' +
            '① 정면 약 10초: 카메라를 바라보고 가만히 서 주세요.<br>' +
            '② 잠시 후 측면 약 10초: 몸 옆면이 보이도록 돌아서 서 주세요. (총 약 20초 + 전환 시간)<br>' +
            '구도: 전신이 화면에 들어오도록, 카메라와 2~3 m 거리를 권장합니다.';
    }
}

function bindModeButtons() {
    const btnStatic = document.getElementById('modeStatic');
    const btnGait = document.getElementById('modeGait');
    if (btnStatic) {
        btnStatic.addEventListener('click', function () {
            if (isMeasuring) return;
            currentMode = 'static';
            measureSequencePhase = 'idle';
            resetMetrics();
            setMeasureGuideForMode();
            btnStatic.classList.add('active');
            if (btnGait) btnGait.classList.remove('active');
        });
    }
    if (btnGait) {
        btnGait.addEventListener('click', function () {
            if (isMeasuring) return;
            currentMode = 'gait';
            measureSequencePhase = 'idle';
            resetMetrics();
            setMeasureGuideForMode();
            btnGait.classList.add('active');
            if (btnStatic) btnStatic.classList.remove('active');
        });
    }
}

function updateMeasureTimerDisplay(sec) {
    const el = document.getElementById('measureTimer');
    if (el) el.textContent = '남은 시간: ' + sec + '초';
}

function updateMeasurePhaseHint(text) {
    const h = document.getElementById('measurePhaseHint');
    if (h) h.textContent = text || '';
}

function clearMeasureTimer() {
    if (measureTimerInterval) {
        clearInterval(measureTimerInterval);
        measureTimerInterval = null;
    }
}

function finishMeasureSequenceUI() {
    isMeasuring = false;
    isRecording = false;
    measureSequencePhase = 'idle';
    const panel = document.querySelector('.status-panel');
    if (panel) panel.classList.remove('measuring');
    document.body.classList.remove('measuring');
    const btn = document.getElementById('measureStartBtn');
    if (btn) {
        btn.disabled = false;
        btn.textContent = '측정시작';
    }
    updateMeasureTimerDisplay(MEASURE_DURATION_SEC);
    updateMeasurePhaseHint('');
    clearMeasureTimer();

    // 메인에서 보고서 버튼 제거 — 측정 완료 시 결과 패널만 표시
    fillReport();
    const reportEl = document.getElementById('reportContainer');
    if (reportEl) {
        reportEl.style.display = 'block';
        reportEl.scrollTop = 0;
    }
}

/** 10초 누적 구간 (정면/측면/보행) */
function runRecordingPhase(phaseLabel, onComplete) {
    clearMeasureTimer();
    measureTimeLeft = MEASURE_DURATION_SEC;
    isRecording = true;
    updateMeasureTimerDisplay(measureTimeLeft);
    updateMeasurePhaseHint(phaseLabel || '');

    measureTimerInterval = setInterval(function () {
        measureTimeLeft -= 1;
        updateMeasureTimerDisplay(measureTimeLeft);
        if (measureTimeLeft <= 0) {
            clearInterval(measureTimerInterval);
            measureTimerInterval = null;
            isRecording = false;
            if (typeof onComplete === 'function') onComplete();
        }
    }, 1000);
}

function startStaticSidePhaseAfterPause() {
    measureSequencePhase = 'side';
    isRecording = false;
    let wait = BETWEEN_PHASE_PAUSE_SEC;
    updateMeasureTimerDisplay(wait);
    updateMeasurePhaseHint('측면을 향해 서 주세요. ' + wait + '초 후 측면 측정이 시작됩니다.');

    measureTimerInterval = setInterval(function () {
        wait -= 1;
        updateMeasureTimerDisplay(Math.max(0, wait));
        updateMeasurePhaseHint('측면을 향해 서 주세요. ' + Math.max(0, wait) + '초 후 측면 측정이 시작됩니다.');
        if (wait <= 0) {
            clearInterval(measureTimerInterval);
            measureTimerInterval = null;
            runRecordingPhase('2/2 측면: 옆면이 보이도록 서서 가만히 서 주세요.', finishMeasureSequenceUI);
        }
    }, 1000);
}

function startMeasureCountdown() {
    if (isMeasuring) return;
    clearMeasureTimer();

    const btn = document.getElementById('measureStartBtn');
    const panel = document.querySelector('.status-panel');
    if (btn) {
        btn.disabled = true;
        btn.textContent = '측정 중';
    }
    if (panel) panel.classList.add('measuring');
    document.body.classList.add('measuring');
    isMeasuring = true;

    if (currentMode === 'gait') {
        resetMetrics();
        measureSequencePhase = 'idle';
        runRecordingPhase('보행: 약 10초간 카메라 앞을 걸어 주세요.', finishMeasureSequenceUI);
        return;
    }

    resetMetrics();
    measureSequencePhase = 'front';
    runRecordingPhase('1/2 정면: 카메라를 정면으로 보고 서 주세요.', startStaticSidePhaseAfterPause);
}

function bindMeasureStartButton() {
    const btn = document.getElementById('measureStartBtn');
    if (btn) btn.addEventListener('click', startMeasureCountdown);
}

// 초기화
setMeasureGuideForMode();
bindModeButtons();
bindMeasureStartButton();
bindReportDetailToggle();

let layoutRefreshTimer = null;

/** 창·회전·주소창·래퍼 크기 변화 시 캔버스+카메라+MediaPipe 옵션 반응형 동기화 */
async function onLayoutRefresh() {
    syncCanvasToWrapper();
    if (isMeasuring) return;
    applyMediaPipeOptionsForViewport();
    if (!pose) return;
    try {
        await createAndStartCamera();
    } catch (e) {
        console.warn('레이아웃 반영 후 카메라 재시작 실패:', e);
    }
}

function scheduleLayoutRefresh() {
    clearTimeout(layoutRefreshTimer);
    layoutRefreshTimer = setTimeout(function () {
        onLayoutRefresh();
    }, 200);
}

window.addEventListener('resize', scheduleLayoutRefresh);
window.addEventListener('orientationchange', function () {
    setTimeout(scheduleLayoutRefresh, 350);
});

if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', scheduleLayoutRefresh);
}

(function attachGameWrapperResizeObserver() {
    const wrap = document.querySelector('.game-wrapper');
    if (wrap && typeof ResizeObserver !== 'undefined') {
        const ro = new ResizeObserver(function () {
            scheduleLayoutRefresh();
        });
        ro.observe(wrap);
    }
})();

startCamera();
