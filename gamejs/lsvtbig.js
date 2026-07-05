// DOM 요소들
const video = document.getElementById("video");
const canvas = document.getElementById("canvas");
const ctx = canvas.getContext("2d");

// MediaPipe 변수 (Pose = 몸전체)
let pose = null;
let camera = null;
// LSVT BIG 운동 정의 (7가지) — 1번은 6단계 시퀀스
const LSVT_BIG_EXERCISES = [
    { id: 'motion_1', name: '1번 운동 바닥에서 천장 손 뻗기', instruction: '6단계 시퀀스를 순서대로 수행하세요.' },
    { id: 'side_to_side', name: '2번 옆에서 옆으로 팔 뻗기', instruction: '몸을 왼쪽·오른쪽으로 크게 기울여 무게를 옮기세요.' },
    { id: 'arms_perpendicular', name: '3번 앞으로 발 내딛기', instruction: '한 발씩 앞으로 크게 내딛어 보세요.' },
    { id: 'sit_to_stand', name: '4번 옆으로 발 내딛기', instruction: '한 발씩 옆으로 크게 내딛어 보세요.' },
    { id: 'hip_flexion', name: '5번 뒤로 발 내딛기', instruction: '한 발씩 뒤로 크게 내딛어 보세요.' },
    { id: 'trunk_rotation', name: '6번 앞,뒤로 흔들면서 팔 뻗기', instruction: '앞·뒤로 흔들면서 팔을 뻗어 보세요.' },
    { id: 'big_arms', name: '7번 몸통 돌리면서 옆으로 발 내딛기', instruction: '몸통을 돌리면서 옆으로 발을 내딛어 보세요.' }
];

// 인원 설정 (드롭다운, 1~4명)
let selectedNumPeople = 1;
// 포즈 감지 체수 로그용 (변할 때만 출력)
let lastLoggedPoseCount = -1;

// 다인(2~4명) 인식용
let cocoModel = null;
let poseInstances = [];       // Pose 인스턴스 최대 4개
let poseResults = [];        // [{ bounds: {x,y,w,h}, landmarks }, ...]
let personBoxes = [];        // COCO-SSD 검출 결과 (bbox: [x,y,w,h])
let offscreenCanvas = null;
let offscreenCtx = null;
let cropCanvases = [];
let multiFrameCount = 0;
const MULTI_POSE_COLORS = ['#ff0000', '#ff4444', '#ff6666', '#ff8888']; // 기본 빨간 계열, 정상각도 시 초록은 판정에서 적용
let multiPersonPreloadPromise = null; // 2~4명 선택 시 미리 로드해 두기 위한 Promise
let multiPersonInFlight = false;      // 다인 Pose 추론 중이면 true, onFrame이 기다리지 않음

// 운동 상태
let currentExerciseId = null;
let reps = 0;
let phase = {};  // 운동별 phase (0, 1, 2...)
let lastLandmarks = null;
let feedbackCooldown = 0;
// 1번 동작: 스텝 성공 시 포즈 색상(초록)용
let lastMotion1StepOk = false;
// 1번 동작 전용: currentStep(1~6), 단계 유지 프레임 수, 목표 10회
let motion1Step = 1;
let motion1StepHoldFrames = 0;
const MOTION1_HOLD_FRAMES = 10;
const MOTION1_TARGET_REPS = 10;

// 다인 모드: 인당 반복/phase (인덱스 0~3)
let repsPerPerson = [0, 0, 0, 0];
let phasePerPerson = [{}, {}, {}, {}];
let motion1StepPerPerson = [1, 1, 1, 1];
let motion1StepHoldFramesPerPerson = [0, 0, 0, 0];
let feedbackCooldownPerPerson = [0, 0, 0, 0];

// 객체별 메트릭 (가동범위 등) — 인덱스 0 = 1인, 0~3 = 다인
let personMetrics = []; // [{ shoulder, elbowL, elbowR, wristLY, wristRY, reps }, ...]
let scorePanelShown = false; // 10회 달성 후 점수 패널 한 번만 표시

function initPersonMetrics() {
    personMetrics = [];
    for (let i = 0; i < 4; i++) {
        personMetrics.push({
            shoulder: { minX: 1, maxX: 0, minY: 1, maxY: 0 },
            elbowL: { min: 180, max: 0 },
            elbowR: { min: 180, max: 0 },
            wristLY: { min: 1, max: 0 },
            wristRY: { min: 1, max: 0 },
            reps: 0
        });
    }
    scorePanelShown = false;
}

/** 랜드마크로 해당 객체 메트릭 갱신 (min/max 누적) */
function updatePersonMetrics(personIndex, lm) {
    if (!lm || personIndex < 0 || personIndex >= personMetrics.length) return;
    const m = personMetrics[personIndex];
    const ls = getLm(lm, L.left_shoulder), rs = getLm(lm, L.right_shoulder);
    const le = getLm(lm, L.left_elbow), re = getLm(lm, L.right_elbow);
    const lw = getLm(lm, L.left_wrist), rw = getLm(lm, L.right_wrist);
    if (ls && rs) {
        const cx = (ls.x + rs.x) / 2, cy = (ls.y + rs.y) / 2;
        m.shoulder.minX = Math.min(m.shoulder.minX, cx); m.shoulder.maxX = Math.max(m.shoulder.maxX, cx);
        m.shoulder.minY = Math.min(m.shoulder.minY, cy); m.shoulder.maxY = Math.max(m.shoulder.maxY, cy);
    }
    const aL = elbowAngleDeg(lm, 'left'), aR = elbowAngleDeg(lm, 'right');
    if (aL != null) { m.elbowL.min = Math.min(m.elbowL.min, aL); m.elbowL.max = Math.max(m.elbowL.max, aL); }
    if (aR != null) { m.elbowR.min = Math.min(m.elbowR.min, aR); m.elbowR.max = Math.max(m.elbowR.max, aR); }
    if (lw) { m.wristLY.min = Math.min(m.wristLY.min, lw.y); m.wristLY.max = Math.max(m.wristLY.max, lw.y); }
    if (rw) { m.wristRY.min = Math.min(m.wristRY.min, rw.y); m.wristRY.max = Math.max(m.wristRY.max, rw.y); }
}

/** 가동범위 등 점수 텍스트 생성 (0~100% 스타일) */
function getPersonScoreSummary(personIndex) {
    if (personIndex >= personMetrics.length) return null;
    const m = personMetrics[personIndex];
    const parts = [];
    const shoulderSpanX = m.shoulder.maxX - m.shoulder.minX, shoulderSpanY = m.shoulder.maxY - m.shoulder.minY;
    const shoulderRange = Math.sqrt(shoulderSpanX * shoulderSpanX + shoulderSpanY * shoulderSpanY);
    if (shoulderRange > 0.01) {
        const pct = Math.min(100, Math.round(shoulderRange * 400));
        parts.push('어깨 가동범위 ' + pct + '%');
    }
    const elbowLRange = m.elbowL.max - m.elbowL.min, elbowRRange = m.elbowR.max - m.elbowR.min;
    if (elbowLRange > 5 || elbowRRange > 5) {
        const avg = (elbowLRange + elbowRRange) / 2;
        const pct = Math.min(100, Math.round(avg / 1.8));
        parts.push('팔꿈치 가동범위 ' + pct + '%');
    }
    const wristLYRange = m.wristLY.max - m.wristLY.min, wristRYRange = m.wristRY.max - m.wristRY.min;
    if (wristLYRange > 0.02 || wristRYRange > 0.02) {
        const avg = ((m.wristLY.max - m.wristLY.min) + (m.wristRY.max - m.wristRY.min)) / 2;
        const pct = Math.min(100, Math.round(avg * 500));
        parts.push('손목 상하 움직임 ' + pct + '%');
    }
    return parts.length ? parts.join(', ') : '가동범위 데이터 수집 중';
}

// 캔버스 크기 설정
canvas.width = 1200;
canvas.height = 800;

// 랜드마크 인덱스 (MediaPipe Pose)
const L = {
    nose: 0, left_shoulder: 11, right_shoulder: 12, left_elbow: 13, right_elbow: 14,
    left_wrist: 15, right_wrist: 16, left_hip: 23, right_hip: 24,
    left_knee: 25, right_knee: 26, left_ankle: 27, right_ankle: 28
};
// 포즈에서 손 그리기 제외 (손목 다음 세 점: 왼/오른 새끼·검지·엄지 = 17~22)
const POSE_HAND_INDICES = [17, 18, 19, 20, 21, 22];
// Pose 손 랜드마크: 15=L손목 16=R손목, 17=L새끼 18=R새끼, 19=L검지 20=R검지, 21=L엄지 22=R엄지

function getLm(lm, i) { return lm && lm[i] ? { x: lm[i].x, y: lm[i].y, z: lm[i].z, v: lm[i].visibility } : null; }

/** 손 펴짐/모임 (Hand 없이 Pose만 사용). 검지-새끼 거리를 어깨너비로 나눈 비율. */
function getHandSpreadRatio(lm, side) {
    if (!lm) return null;
    const wrist = getLm(lm, side === 'left' ? 15 : 16);
    const pinky = getLm(lm, side === 'left' ? 17 : 18);
    const index = getLm(lm, side === 'left' ? 19 : 20);
    const ls = getLm(lm, 11), rs = getLm(lm, 12);
    if (!wrist || !pinky || !index || !ls || !rs) return null;
    const spread = vecLen(vecSub(index, pinky));
    const shoulderW = vecLen(vecSub(rs, ls));
    if (shoulderW < 1e-5) return null;
    return spread / shoulderW;
}

/** 손이 펴져 있는지 (비율이 임계값 이상). 기본 임계값은 대략 손 펴진 상태. */
function isHandSpread(lm, side, minRatio = 0.07) {
    const r = getHandSpreadRatio(lm, side);
    return r != null && r >= minRatio;
}

/** 손이 모여 있는지(주먹 등). 비율이 임계값 미만. */
function isHandClosed(lm, side, maxRatio = 0.05) {
    const r = getHandSpreadRatio(lm, side);
    return r != null && r <= maxRatio;
}

// ---------- 벡터/각도 유틸 (효율적 계산) ----------
function vecSub(a, b) { return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z }; }
function vecLenSq(v) { return v.x * v.x + v.y * v.y + v.z * v.z; }
function vecLen(v) { return Math.sqrt(vecLenSq(v)); }
function dot(a, b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
/** 어깨-팔꿈치-손목 기준 팔꿈치 각도(도). 직선=180, 접힌=90 */
function elbowAngleDeg(lm, side) {
    const s = side === 'left' ? L.left_shoulder : L.right_shoulder;
    const e = side === 'left' ? L.left_elbow : L.right_elbow;
    const w = side === 'left' ? L.left_wrist : L.right_wrist;
    const ps = getLm(lm, s), pe = getLm(lm, e), pw = getLm(lm, w);
    if (!ps || !pe || !pw) return null;
    const se = vecSub(pe, ps), ew = vecSub(pw, pe);
    const l1 = vecLen(se), l2 = vecLen(ew);
    if (l1 < 1e-5 || l2 < 1e-5) return null;
    const cosA = dot(se, ew) / (l1 * l2);
    const rad = Math.acos(Math.max(-1, Math.min(1, cosA)));
    return rad * (180 / Math.PI);
}

// [1번 운동 스텝 주석 처리]
// const MOTION1_STEP_LABELS = [
//     '양팔을 정면으로 곧게 뻗어 주세요. (어깨-팔꿈치-손목 일직선)',
//     '손바닥이 바닥을 향하도록 돌려 주세요.',
//     '손바닥을 위(천장)를 향하도록 돌려 주세요.',
//     '양팔을 좌우로 벌려 T자 모양을 만드세요. 손바닥은 정면.',
//     '팔꿈치를 안으로 접고 주먹을 쥐세요. (이두근 수축)',
//     '팔을 다시 옆으로 펴고 손바닥을 펴 주세요.'
// ];

// 1번 동작 카운트: 팔꿈치 180°(펴짐) → 60°(접힘) 시 1회, ±20°
const MOTION1_EXTENDED_MIN = 160;  // 180 - 20
const MOTION1_EXTENDED_MAX = 200;  // 180 + 20
const MOTION1_FLEXED_MIN = 40;     // 60 - 20
const MOTION1_FLEXED_MAX = 80;     // 60 + 20

// ---------- 운동별 판정 ----------
function checkMotion1(lm) {
    const leftAngle = elbowAngleDeg(lm, 'left'), rightAngle = elbowAngleDeg(lm, 'right');
    if (leftAngle == null || rightAngle == null) return { rep: false, stepOk: false, feedback: '팔이 카메라에 보이게 해 주세요.', step: 1, stepLabel: '' };

    const extended = (a) => (a >= MOTION1_EXTENDED_MIN && a <= MOTION1_EXTENDED_MAX);
    const flexed = (a) => (a >= MOTION1_FLEXED_MIN && a <= MOTION1_FLEXED_MAX);
    const bothExtended = extended(leftAngle) && extended(rightAngle);
    const bothFlexed = flexed(leftAngle) && flexed(rightAngle);

    let p = phase['motion_1'] ?? 0;
    if (p === 0 && bothFlexed) {
        phase['motion_1'] = 1;
        return { rep: true, stepOk: true, feedback: '좋아요! 👍', step: 1, stepLabel: '' };
    }
    if (p === 1 && bothExtended) phase['motion_1'] = 0;

    if (bothFlexed) return { rep: false, stepOk: true, feedback: '팔을 다시 펴 주세요.', step: 1, stepLabel: '' };
    if (bothExtended) return { rep: false, stepOk: true, feedback: '팔꿈치를 접어 주세요. (180°→60°)', step: 1, stepLabel: '' };
    return { rep: false, stepOk: false, feedback: '양팔을 펴서(180°±20°) 시작한 뒤, 접었다(60°±20°) 펴면 1회입니다.', step: 1, stepLabel: '' };
}

function checkSideToSide(lm) {
    const lw = getLm(lm, L.left_wrist), rw = getLm(lm, L.right_wrist);
    const ls = getLm(lm, L.left_shoulder), rs = getLm(lm, L.right_shoulder);
    if (!lw || !rw || !ls || !rs || (lw.v !== undefined && (lw.v < 0.5 || rw.v < 0.5))) return { rep: false, feedback: '손목과 어깨가 보이도록 서 주세요.' };
    const upThreshold = 0.12;
    const bothUp = (lw.y < ls.y - upThreshold) && (rw.y < rs.y - upThreshold);
    const bothDown = (lw.y > ls.y + upThreshold) && (rw.y > rs.y + upThreshold);
    let p = phase['floor_to_ceiling'] || 0;
    if (p === 0 && bothUp) phase['floor_to_ceiling'] = 1;
    else if (p === 1 && bothDown) { phase['floor_to_ceiling'] = 0; return { rep: true, feedback: '크게! 👍' }; }
    if (bothUp) return { rep: false, feedback: '좋아요! 이제 크게 내리세요.' };
    return { rep: false, feedback: '양손을 크게 올렸다 내리세요.' };
}

function checkSideToSide(lm) {
    const ls = getLm(lm, L.left_shoulder), rs = getLm(lm, L.right_shoulder);
    if (!ls || !rs) return { rep: false, feedback: '어깨가 보이도록 서 주세요.' };
    const centerX = (ls.x + rs.x) / 2;
    let p = phase['side_to_side'] ?? 0;
    if (p === 0 && centerX < 0.4) phase['side_to_side'] = 1;
    else if (p === 1 && centerX > 0.6) { phase['side_to_side'] = 0; return { rep: true, feedback: '크게! 👍' }; }
    else if (p === 0 && centerX > 0.6) phase['side_to_side'] = 2;
    else if (p === 2 && centerX < 0.4) { phase['side_to_side'] = 0; return { rep: true, feedback: '크게! 👍' }; }
    return { rep: false, feedback: '몸을 왼쪽·오른쪽으로 크게 기울여 보세요.' };
}

/** 3번: 양팔을 몸통과 수직으로 벌림. 수직이면 stepOk: true → 초록색 */
function checkArmsPerpendicular(lm) {
    const ls = getLm(lm, L.left_shoulder), rs = getLm(lm, L.right_shoulder);
    const le = getLm(lm, L.left_elbow), re = getLm(lm, L.right_elbow);
    const lw = getLm(lm, L.left_wrist), rw = getLm(lm, L.right_wrist);
    if (!ls || !rs || !le || !re || !lw || !rw) return { rep: false, stepOk: false, feedback: '어깨·팔꿈치·손목이 보이도록 서 주세요.' };
    const leftAngle = elbowAngleDeg(lm, 'left'), rightAngle = elbowAngleDeg(lm, 'right');
    if (leftAngle == null || rightAngle == null) return { rep: false, stepOk: false, feedback: '팔이 카메라에 보이게 해 주세요.' };
    const armStraightEnough = (a) => (a != null && a >= 120 && a <= 200);
    const bothStraight = armStraightEnough(leftAngle) && armStraightEnough(rightAngle);
    const shoulderCenterX = (ls.x + rs.x) / 2, shoulderCenterY = (ls.y + rs.y) / 2;
    const leftWristLeft = lw.x < ls.x, rightWristRight = rw.x > rs.x;
    const wristsOutToSides = lw.x < shoulderCenterX - 0.02 && rw.x > shoulderCenterX + 0.02;
    const wristsNearShoulderHeight = Math.abs(lw.y - shoulderCenterY) < 0.22 && Math.abs(rw.y - shoulderCenterY) < 0.22;
    const ok = (leftWristLeft && rightWristRight && bothStraight) || (wristsOutToSides && bothStraight);
    const perpendicular = ok && wristsNearShoulderHeight;
    if (perpendicular) return { rep: false, stepOk: true, feedback: '좋아요! 몸통과 수직으로 잘 벌리셨습니다.' };
    return { rep: false, stepOk: false, feedback: '양팔을 몸통과 수직이 되게 옆으로 벌려 주세요.' };
}

function checkSitToStand(lm) {
    const lh = getLm(lm, L.left_hip), rh = getLm(lm, L.right_hip);
    const lk = getLm(lm, L.left_knee), rk = getLm(lm, L.right_knee);
    if (!lh || !rh || !lk || !rk) return { rep: false, feedback: '엉덩이·무릎이 보이도록 하세요.' };
    const hipY = (lh.y + rh.y) / 2, kneeY = (lk.y + rk.y) / 2;
    const standing = hipY < kneeY - 0.05;
    const sitting = hipY > kneeY + 0.03;
    let p = phase['sit_to_stand'] ?? 0;
    if (p === 0 && sitting) phase['sit_to_stand'] = 1;
    else if (p === 1 && standing) { phase['sit_to_stand'] = 0; return { rep: true, feedback: '크게! 👍' }; }
    if (standing) return { rep: false, feedback: '좋아요! 이제 앉았다가 다시 일어나세요.' };
    return { rep: false, feedback: '앉았다가 크게 일어서 보세요.' };
}

function checkHipFlexion(lm) {
    const lk = getLm(lm, L.left_knee), rk = getLm(lm, L.right_knee);
    const lh = getLm(lm, L.left_hip), rh = getLm(lm, L.right_hip);
    if (!lk || !rk || !lh || !rh) return { rep: false, feedback: '무릎·엉덩이가 보이도록 서 주세요.' };
    const leftUp = lk.y < lh.y - 0.08, rightUp = rk.y < rh.y - 0.08;
    let p = phase['hip_flexion'] ?? 0;
    if (p === 0 && leftUp) phase['hip_flexion'] = 1;
    else if (p === 1 && rightUp) { phase['hip_flexion'] = 0; return { rep: true, feedback: '크게! 👍' }; }
    else if (p === 0 && rightUp) phase['hip_flexion'] = 2;
    else if (p === 2 && leftUp) { phase['hip_flexion'] = 0; return { rep: true, feedback: '크게! 👍' }; }
    return { rep: false, feedback: '무릎을 번갈아 크게 들어 올리세요.' };
}

function checkTrunkRotation(lm) {
    const ls = getLm(lm, L.left_shoulder), rs = getLm(lm, L.right_shoulder);
    const lh = getLm(lm, L.left_hip), rh = getLm(lm, L.right_hip);
    if (!ls || !rs || !lh || !rh) return { rep: false, feedback: '어깨·엉덩이가 보이도록 서 주세요.' };
    const shoulderAngle = Math.atan2(rs.y - ls.y, rs.x - ls.x);
    const hipAngle = Math.atan2(rh.y - lh.y, rh.x - lh.x);
    let diff = (shoulderAngle - hipAngle) * (180 / Math.PI);
    if (diff > 180) diff -= 360; if (diff < -180) diff += 360;
    const leftRot = diff > 12, rightRot = diff < -12;
    let p = phase['trunk_rotation'] ?? 0;
    if (p === 0 && leftRot) phase['trunk_rotation'] = 1;
    else if (p === 1 && rightRot) { phase['trunk_rotation'] = 0; return { rep: true, feedback: '크게! 👍' }; }
    else if (p === 0 && rightRot) phase['trunk_rotation'] = 2;
    else if (p === 2 && leftRot) { phase['trunk_rotation'] = 0; return { rep: true, feedback: '크게! 👍' }; }
    return { rep: false, feedback: '상체를 왼쪽·오른쪽으로 크게 돌려 보세요.' };
}

function checkBigArms(lm) {
    const lw = getLm(lm, L.left_wrist), rw = getLm(lm, L.right_wrist);
    const ls = getLm(lm, L.left_shoulder), rs = getLm(lm, L.right_shoulder);
    if (!lw || !rw || !ls || !rs) return { rep: false, feedback: '손목과 어깨가 보이도록 서 주세요.' };
    const spread = Math.abs(lw.x - rw.x);
    const narrow = Math.abs(ls.x - rs.x) * 1.4;
    const armsOut = spread > narrow;
    const armsIn = spread < narrow * 0.7;
    let p = phase['big_arms'] ?? 0;
    if (p === 0 && armsOut) phase['big_arms'] = 1;
    else if (p === 1 && armsIn) { phase['big_arms'] = 0; return { rep: true, feedback: '크게! 👍' }; }
    if (armsOut) return { rep: false, feedback: '좋아요! 이제 팔을 모으세요.' };
    return { rep: false, feedback: '양팔을 옆으로 크게 벌렸다 모으세요.' };
}

const CHECKERS = {
    motion_1: checkMotion1,
    side_to_side: checkSideToSide,
    arms_perpendicular: checkArmsPerpendicular,
    sit_to_stand: checkSitToStand,
    hip_flexion: checkHipFlexion,
    trunk_rotation: checkTrunkRotation,
    big_arms: checkBigArms
};

// ---------- UI ----------
function buildExerciseList() {
    const list = document.getElementById('exerciseList');
    if (!list) return;
    list.innerHTML = '';
    LSVT_BIG_EXERCISES.forEach((ex, idx) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'exercise-btn';
        btn.textContent = ex.name;
        btn.style.cssText = 'padding: 14px 20px; font-size: 1em; background: rgba(0,255,242,0.2); color: #00fff2; border: 2px solid rgba(0,255,242,0.5); border-radius: 12px; cursor: pointer; transition: all 0.3s; text-align: left;';
        btn.addEventListener('click', () => selectExercise(ex.id));
        list.appendChild(btn);
    });
}

function selectExercise(id) {
    const numEl = document.getElementById('numPeopleSelect');
    if (numEl) selectedNumPeople = Math.min(4, Math.max(1, parseInt(numEl.value, 10) || 1));
    currentExerciseId = id;
    reps = 0;
    phase = {};
    initPersonMetrics();
    repsPerPerson = [0, 0, 0, 0];
    phasePerPerson = [{}, {}, {}, {}];
    motion1StepPerPerson = [1, 1, 1, 1];
    motion1StepHoldFramesPerPerson = [0, 0, 0, 0];
    feedbackCooldownPerPerson = [0, 0, 0, 0];
    // [1번 운동 스텝] if (id === 'motion_1') { motion1Step = 1; motion1StepHoldFrames = 0; lastMotion1StepOk = false; }
    const ex = LSVT_BIG_EXERCISES.find(e => e.id === id);
    console.log('[LSVT] 운동 선택', { exerciseId: id, name: ex?.name, 인원: selectedNumPeople });
    document.getElementById('startScreen').style.display = 'none';
    document.getElementById('exercisePanel').style.display = 'block';
    document.getElementById('exerciseName').textContent = ex.name;
    document.getElementById('exerciseInstruction').textContent = ex.instruction; // [1번 스텝] (id === 'motion_1' ? 'Step 1/6: ' + MOTION1_STEP_LABELS[0] : ex.instruction)
    document.getElementById('exerciseFeedback').textContent = '';
    document.getElementById('repCounterWrap').style.display = 'flex';
    document.getElementById('repCounter').textContent = '0';
    const suffixEl = document.getElementById('repCounterSuffix');
    if (suffixEl) suffixEl.textContent = '회'; // [1번 스텝] (id === 'motion_1' ? '/10' : '회')
    document.getElementById('statusText').textContent = ex.name;
    if (selectedNumPeople > 1) {
        document.getElementById('exerciseFeedback').textContent = '다인 모드 준비 중... (COCO-SSD·Pose 로딩)';
        document.getElementById('exerciseFeedback').style.color = '#00fff2';
        (async () => {
            await ensureMultiPersonReady();
            const fb = document.getElementById('exerciseFeedback');
            if (fb) { fb.textContent = ''; fb.style.color = ''; }
            await startCamera();
        })();
    } else {
        startCamera();
    }
}

function updateExerciseUI(feedback, addRep, extra) {
    const fbEl = document.getElementById('exerciseFeedback');
    const repEl = document.getElementById('repCounter');
    const instEl = document.getElementById('exerciseInstruction');
    if (fbEl) fbEl.textContent = feedback || '';
    if (addRep && repEl) {
        reps += 1;
        if (personMetrics[0]) personMetrics[0].reps = reps;
        repEl.textContent = String(reps);
        console.log('[LSVT] 반복 카운트', { 운동: currentExerciseId, 반복: reps });
        // [1번 운동 스텝] if (currentExerciseId === 'motion_1' && reps >= MOTION1_TARGET_REPS && fbEl) fbEl.textContent = '10회 완료! 👍';
        if (reps >= 10 && !scorePanelShown) {
            scorePanelShown = true;
            showScorePanel();
        }
    }
    // [1번 운동 스텝] if (extra && extra.step != null && extra.stepLabel && instEl && currentExerciseId === 'motion_1') { instEl.textContent = 'Step ' + extra.step + '/6: ' + extra.stepLabel; }
}

function showScorePanel() {
    const panel = document.getElementById('scoreSummaryPanel');
    const body = document.getElementById('scoreSummaryBody');
    if (!panel || !body) return;
    body.innerHTML = '';
    const n = selectedNumPeople === 1 ? 1 : Math.min(selectedNumPeople, poseResults.filter(r => r && r.landmarks).length);
    for (let i = 0; i < n; i++) {
        const summary = getPersonScoreSummary(i);
        const repCount = (personMetrics[i] && personMetrics[i].reps != null) ? personMetrics[i].reps : reps;
        const row = document.createElement('div');
        row.className = 'score-summary-row';
        row.innerHTML = '<strong>참가자 ' + (i + 1) + '</strong> · 반복 ' + repCount + '회<br><span class="score-metrics">' + (summary || '-') + '</span>';
        body.appendChild(row);
    }
    panel.classList.add('show');
}

function closeScorePanel() {
    const panel = document.getElementById('scoreSummaryPanel');
    if (panel) panel.classList.remove('show');
}

function goNextExercise() {
    console.log('[LSVT] 다음 운동 / 종료 → 시작 화면');
    currentExerciseId = null;
    exercisePanelShowCircle = false;
    closeScorePanel();
    var contentEl = document.getElementById('exercisePanelContent');
    var circleEl = document.getElementById('exercisePanelCircle');
    if (contentEl) contentEl.style.display = 'block';
    if (circleEl) circleEl.style.display = 'none';
    document.getElementById('exercisePanel').style.display = 'none';
    document.getElementById('repCounterWrap').style.display = 'none';
    document.getElementById('startScreen').style.display = 'flex';
    document.getElementById('statusText').textContent = 'LSVT BIG';
    if (camera) camera.stop();
}

function goEndExercise() {
    goNextExercise();
}

// ---------- 다인 인식: COCO-SSD + Pose N개 ----------
async function initCocoSSD() {
    if (typeof cocoSsd !== 'undefined' && !cocoModel) {
        try {
            cocoModel = await cocoSsd.load({ base: 'mobilenet_v2' });
            console.log('[LSVT] COCO-SSD 로드 완료 (다인 검출용)');
        } catch (e) {
            console.warn('[LSVT] COCO-SSD 로드 실패, 1명만 사용:', e);
        }
    }
    return cocoModel;
}

/** 다인 모드용 리소스(COCO-SSD + Pose 4개) 준비. 미리 호출해 두면 시작 시 덜 느림. */
async function ensureMultiPersonReady() {
    if (cocoModel && poseInstances.length >= 4) return;
    if (multiPersonPreloadPromise) return multiPersonPreloadPromise;
    multiPersonPreloadPromise = (async () => {
        await initCocoSSD();
        await initMultiPose();
        console.log('[LSVT] 다인 모드 리소스 준비 완료');
    })();
    return multiPersonPreloadPromise;
}

async function initMultiPose() {
    if (poseInstances.length >= 4) return true;
    try {
        for (let i = poseInstances.length; i < 4; i++) {
            const p = new Pose({
                locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/pose/${file}`
            });
            p.setOptions({ modelComplexity: 0, smoothLandmarks: true, minDetectionConfidence: 0.5, minTrackingConfidence: 0.5 });
            const idx = i;
            p.onResults((results) => {
                const b = multiCropBounds[idx];
                poseResults[idx] = b ? { bounds: { x: b.x, y: b.y, w: b.w, h: b.h }, landmarks: results.poseLandmarks || null } : { bounds: null, landmarks: null };
                if (results.poseLandmarks && lastLoggedPoseCount !== currentPoseCount()) {
                    lastLoggedPoseCount = currentPoseCount();
                    console.log('[LSVT] MediaPipe 포즈 감지:', lastLoggedPoseCount + '체');
                }
                // 그리기는 multiPersonFrame에서 한 번만 (병렬 전송 후)
            });
            poseInstances.push(p);
        }
        console.log('[LSVT] 다인용 Pose 인스턴스 4개 준비 완료');
        return true;
    } catch (e) {
        console.error('[LSVT] 다인 Pose 초기화 실패:', e);
        return false;
    }
}

let multiCropBounds = [{}, {}, {}, {}];

function currentPoseCount() {
    return poseResults.filter(r => r && r.landmarks).length;
}

function runPersonDetection() {
    if (!cocoModel || !offscreenCanvas) return;
    cocoModel.detect(offscreenCanvas).then(predictions => {
        personBoxes = predictions
            .filter(p => p.class === 'person')
            .map(p => ({ bbox: p.bbox, score: p.score }))
            .sort((a, b) => (b.bbox[2] * b.bbox[3]) - (a.bbox[2] * a.bbox[3]))
            .slice(0, 4);
    }).catch(() => {});
}

async function multiPersonFrame() {
    if (!video) return;
    if (!offscreenCanvas) {
        offscreenCanvas = document.createElement('canvas');
        offscreenCanvas.width = 1200;
        offscreenCanvas.height = 800;
        offscreenCtx = offscreenCanvas.getContext('2d');
        while (cropCanvases.length < 4) cropCanvases.push(document.createElement('canvas'));
        poseResults = [{ bounds: null, landmarks: null }, { bounds: null, landmarks: null }, { bounds: null, landmarks: null }, { bounds: null, landmarks: null }];
        if (!cocoModel) await initCocoSSD();
        if (poseInstances.length < 4) await initMultiPose();
    }
    if (!offscreenCtx || poseInstances.length === 0) return;
    offscreenCtx.drawImage(video, 0, 0, offscreenCanvas.width, offscreenCanvas.height);
    multiFrameCount++;
    if (multiFrameCount % 15 === 0 && cocoModel) runPersonDetection();

    if (multiPersonInFlight) {
        drawAllMultiPose();
        return;
    }

    const pad = 20;
    const w = offscreenCanvas.width, h = offscreenCanvas.height;
    const n = Math.min(selectedNumPeople, personBoxes.length);
    const sendPromises = [];
    for (let i = 0; i < n; i++) {
        const box = personBoxes[i];
        if (!box || !box.bbox) continue;
        let [bx, by, bw, bh] = box.bbox;
        bx = Math.max(0, bx - pad);
        by = Math.max(0, by - pad);
        bw = Math.min(w - bx, bw + 2 * pad);
        bh = Math.min(h - by, bh + 2 * pad);
        if (bw < 64 || bh < 64) continue;
        const crop = cropCanvases[i];
        crop.width = bw;
        crop.height = bh;
        const cropCtx = crop.getContext('2d');
        cropCtx.drawImage(offscreenCanvas, bx, by, bw, bh, 0, 0, bw, bh);
        multiCropBounds[i] = { x: bx, y: by, w: bw, h: bh };
        sendPromises.push(poseInstances[i].send({ image: crop }).catch(() => {}));
    }
    if (sendPromises.length === 0) {
        drawAllMultiPose();
        return;
    }
    multiPersonInFlight = true;
    Promise.all(sendPromises).then(() => {
        multiPersonInFlight = false;
        drawAllMultiPose();
    });
    drawAllMultiPose();
}

function drawAllMultiPose() {
    if (!ctx || !offscreenCanvas) return;
    ctx.save();
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.scale(-1, 1);
    ctx.translate(-canvas.width, 0);
    ctx.drawImage(offscreenCanvas, 0, 0, canvas.width, canvas.height);
    const n = Math.min(selectedNumPeople, poseResults.length);
    for (let i = 0; i < n; i++) {
        const r = poseResults[i];
        if (!r || !r.bounds || !r.landmarks) continue;
        if (currentExerciseId && personMetrics[i]) {
            updatePersonMetrics(i, r.landmarks);
            personMetrics[i].reps = repsPerPerson[i];
        }
        let out = null;
        if (currentExerciseId && CHECKERS[currentExerciseId]) {
            const savedPhase = { ...phase };
            phase = { ...phasePerPerson[i] };
            out = CHECKERS[currentExerciseId](r.landmarks);
            phasePerPerson[i] = { ...phase };
            phase = savedPhase;
            if (feedbackCooldownPerPerson[i] > 0) feedbackCooldownPerPerson[i]--;
            if (out && out.rep && feedbackCooldownPerPerson[i] === 0) {
                feedbackCooldownPerPerson[i] = 20;
                repsPerPerson[i]++;
                if (personMetrics[i]) personMetrics[i].reps = repsPerPerson[i];
                if (repsPerPerson[i] >= 10 && !scorePanelShown) {
                    scorePanelShown = true;
                    showScorePanel();
                }
            }
        }
        const { x: bx, y: by, w: bw, h: bh } = r.bounds;
        const useStepOkColor = currentExerciseId === 'motion_1' || currentExerciseId === 'arms_perpendicular';
        const color = useStepOkColor && out && out.stepOk ? '#00ff00' : (MULTI_POSE_COLORS[i] || '#ff0000');
        const lmToCanvas = (lm) => ({
            x: bx + lm.x * bw,
            y: by + lm.y * bh
        });
        const conns = (typeof POSE_CONNECTIONS !== 'undefined' && POSE_CONNECTIONS)
            ? POSE_CONNECTIONS.filter(([a, b]) => !POSE_HAND_INDICES.includes(a) && !POSE_HAND_INDICES.includes(b))
            : [];
        conns.forEach(([a, b]) => {
            if (!r.landmarks[a] || !r.landmarks[b]) return;
            const p1 = lmToCanvas(r.landmarks[a]), p2 = lmToCanvas(r.landmarks[b]);
            ctx.strokeStyle = color;
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(p1.x, p1.y);
            ctx.lineTo(p2.x, p2.y);
            ctx.stroke();
        });
        r.landmarks.forEach((lm, k) => {
            if (POSE_HAND_INDICES.includes(k) || !lm) return;
            const p = lmToCanvas(lm);
            ctx.fillStyle = color;
            ctx.beginPath();
            ctx.arc(p.x, p.y, 3, 0, Math.PI * 2);
            ctx.fill();
        });
    }
    ctx.restore();
}

// ---------- MediaPipe 초기화 (Pose) ----------
async function initializeMediaPipe() {
    try {
        console.log('MediaPipe Pose 초기화 시작...');
        pose = new Pose({
            locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/pose/${file}`
        });
        pose.setOptions({
            modelComplexity: 1,
            smoothLandmarks: true,
            minDetectionConfidence: 0.7,
            minTrackingConfidence: 0.7,
        });
        pose.onResults((results) => {
            const poseCount = results.poseLandmarks ? 1 : 0;
            if (poseCount !== lastLoggedPoseCount) {
                lastLoggedPoseCount = poseCount;
                console.log('[LSVT] MediaPipe 포즈 감지:', poseCount + '체');
            }
            ctx.save();
            ctx.clearRect(0, 0, canvas.width, canvas.height);
            ctx.scale(-1, 1);
            ctx.translate(-canvas.width, 0);
            if (results.poseLandmarks) {
                const useStepOkColor = currentExerciseId === 'motion_1' || currentExerciseId === 'arms_perpendicular';
                let poseColor = '#ff0000'; // 기본: 빨간색
                let stepOk = false;
                let checkerOut = null;
                if (useStepOkColor && currentExerciseId && CHECKERS[currentExerciseId]) {
                    checkerOut = CHECKERS[currentExerciseId](results.poseLandmarks);
                    stepOk = !!checkerOut.stepOk;
                    poseColor = stepOk ? '#00ff00' : '#ff0000'; // 정상각도: 초록, 아니면 빨강
                }
                const poseConnectionsNoHands = (typeof POSE_CONNECTIONS !== 'undefined' && POSE_CONNECTIONS)
                    ? POSE_CONNECTIONS.filter(([a, b]) => !POSE_HAND_INDICES.includes(a) && !POSE_HAND_INDICES.includes(b))
                    : [];
                drawConnectors(ctx, results.poseLandmarks, poseConnectionsNoHands, { color: poseColor, lineWidth: 2 });
                results.poseLandmarks.forEach((lm, i) => {
                    if (POSE_HAND_INDICES.includes(i) || !lm) return;
                    const x = lm.x * canvas.width, y = lm.y * canvas.height;
                    ctx.fillStyle = poseColor;
                    ctx.beginPath();
                    ctx.arc(x, y, 3, 0, Math.PI * 2);
                    ctx.fill();
                });
                // [1번 운동 스텝] 1번일 때 팔꿈치/손목 강조 그리기
                // if (isMotion1) { const accent = stepOk ? '#00ff00' : '#ff4444'; [L.left_elbow, L.right_elbow, L.left_wrist, L.right_wrist].forEach((i) => { ... }); }
                lastLandmarks = results.poseLandmarks;
                if (currentExerciseId && personMetrics[0]) updatePersonMetrics(0, results.poseLandmarks);
                if (currentExerciseId && CHECKERS[currentExerciseId]) {
                    if (feedbackCooldown > 0) feedbackCooldown--;
                    else {
                        const out = checkerOut != null ? checkerOut : CHECKERS[currentExerciseId](results.poseLandmarks);
                        if (out) {
                            const didRep = !!out.rep;
                            updateExerciseUI(out.feedback, didRep, out.step != null ? { step: out.step, stepLabel: out.stepLabel } : null);
                            if (didRep) feedbackCooldown = 20;
                        }
                    }
                }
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

async function startCamera() {
    try {
        if (!navigator.mediaDevices?.getUserMedia) {
            showError('이 브라우저는 카메라를 지원하지 않습니다. Chrome, Edge, Firefox를 사용해주세요.');
            return;
        }
        if (!pose) {
            const success = await initializeMediaPipe();
            if (!success) {
                showError('MediaPipe Pose 초기화에 실패했습니다.');
                return;
            }
        }
        camera = new Camera(video, {
            onFrame: async () => {
                if (selectedNumPeople === 1) {
                    if (pose) await pose.send({ image: video });
                    return;
                }
                await multiPersonFrame();
            },
            width: 1200,
            height: 800
        });
        await camera.start();
        console.log('✅ 카메라 시작 완료! (인원:', selectedNumPeople + '명)');
    } catch (error) {
        console.error('❌ 카메라 시작 실패:', error);
        let errorMsg = '카메라 오류: ';
        if (error.name === 'NotAllowedError') {
            errorMsg += '카메라 권한이 거부되었습니다. 주소창 자물쇠에서 카메라를 허용해 주세요.';
        } else if (error.name === 'NotFoundError') {
            errorMsg += '카메라를 찾을 수 없습니다. 카메라가 연결되어 있는지, 다른 프로그램(줌·Teams 등)에서 사용 중이 아닌지 확인한 뒤 새로고침해 주세요.';
        } else if (error.name === 'NotReadableError') {
            errorMsg += '카메라가 다른 프로그램에서 사용 중이거나 접근할 수 없습니다. 다른 앱을 종료한 뒤 새로고침해 주세요.';
        } else {
            errorMsg += error.message || '알 수 없는 오류가 발생했습니다.';
        }
        showError(errorMsg);
    }
}

function showError(message) {
    const err = document.querySelector('.game-wrapper .error');
    if (err) err.remove();
    const error = document.createElement('div');
    error.className = 'error';
    error.textContent = message;
    document.querySelector('.game-wrapper').appendChild(error);
}

// 이벤트
document.getElementById('nextExerciseBtn')?.addEventListener('click', goNextExercise);
document.getElementById('endExerciseBtn')?.addEventListener('click', goEndExercise);

var exercisePanelShowCircle = false;
document.getElementById('exercisePanel')?.addEventListener('click', function (e) {
    var btnNext = document.getElementById('nextExerciseBtn');
    var btnEnd = document.getElementById('endExerciseBtn');
    if (btnNext && btnNext.contains(e.target)) return;
    if (btnEnd && btnEnd.contains(e.target)) return;
    var contentEl = document.getElementById('exercisePanelContent');
    var circleEl = document.getElementById('exercisePanelCircle');
    if (!contentEl || !circleEl) return;
    exercisePanelShowCircle = !exercisePanelShowCircle;
    contentEl.style.display = exercisePanelShowCircle ? 'none' : 'block';
    circleEl.style.display = exercisePanelShowCircle ? 'flex' : 'none';
});

document.getElementById('numPeopleSelect')?.addEventListener('change', function () {
    selectedNumPeople = Math.min(4, Math.max(1, parseInt(this.value, 10) || 1));
    console.log('[LSVT] 인원 변경:', selectedNumPeople + '명');
    if (selectedNumPeople > 1) ensureMultiPersonReady();
});

document.getElementById('closeScorePanelBtn')?.addEventListener('click', closeScorePanel);

// 초기화: 시작 화면만 표시, 카메라는 운동 선택 시 시작
buildExerciseList();
