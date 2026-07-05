// DOM 요소들
const video = document.getElementById("video");
const canvas = document.getElementById("canvas");
const ctx = canvas.getContext("2d");
const gameWrapper = document.querySelector(".game-wrapper");

// MediaPipe 변수
let hands = null;
let faceMesh = null;
let camera = null;

// 얼굴 따라갈 기본 캐릭터 이미지 (기본: 콩.png)
const beanImage = new Image();
beanImage.src = "../image/콩.png";

// 여우 괴물 소환 (콘 제스처 시 타겟 조준 후 달려듦 → 도착 후 다른 스프라이트)
const foxMonsterDashImage = new Image();   // 달려드는 동안: 여우괴물 2.png
foxMonsterDashImage.src = "../image/여우괴물 5.png";
const foxMonsterArrivedImage = new Image(); // 목표 도착 후: 여우.png (도착 시 서 있는 포즈)
foxMonsterArrivedImage.src = "../image/여우.png";
const MONSTER_SUMMON_DURATION_MS = 600;  // 타겟으로 달려드는 시간
const MONSTER_VISIBLE_MS = 2500;         // 괴물 표시 후 리셋까지
const MONSTER_TRANSITION_MS = 140;       // 달리기 → 도착 크로스페이드 시간
let monsterSummonStart = 0;              // 소환 시작 시각 (0 = 비활성)
let monsterTarget = null;                // { x, y } 캔버스 픽셀 (거울 좌표계)
let monsterTargetPersonBox = null;       // 타겟 인물 bbox — 입에 가리면 물림 처리
let bittenPersonBoxes = [];             // 물린 사람들 영역 [{ left, top, right, bottom }, ...] — 매 프레임 제거해 계속 사라지게
// 여우괴물 이미지 내 입 영역 (정규화 0~1). 입이 상체를 가릴 판정용
const FOX_MOUTH_IN_IMAGE = { x: 0.15, y: 0.42, w: 0.7, h: 0.56 };

// 객체 탐지 (COCO-SSD): 필터 쓴 사람 제외한 '다른 사람' 타겟용
let cocoModel = null;
let personBoxes = [];                    // [{ bbox: [x,y,w,h], score }, ...] 비디오 픽셀 좌표
let offscreenCanvas = null;
let offscreenCtx = null;
let detectFrameCount = 0;
const DETECT_EVERY_N_FRAMES = 18;

// 최신 결과 저장 (얼굴 + 손 한 번에 그리기)
let latestFaceLandmarks = null;
let latestHandLandmarks = null;
let latestVideoImage = null; // multiply 시 배경으로 쓸 비디오 프레임

// 캔버스 크기 (모바일 반응형: 래퍼 기준, 최소/최대 제한)
function getGameSize() {
    const fallbackW = window.innerWidth || 1200;
    const fallbackH = window.innerHeight || 800;
    if (!gameWrapper) return { width: Math.min(1200, fallbackW), height: Math.min(800, fallbackH) };
    const w = gameWrapper.clientWidth || fallbackW;
    const h = gameWrapper.clientHeight || fallbackH;
    return {
        width: Math.max(320, Math.min(1200, w)),
        height: Math.max(240, Math.min(800, h)),
    };
}
function applyGameSize() {
    const { width, height } = getGameSize();
    if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
        return true;
    }
    return false;
}
applyGameSize();

// 캐릭터 이미지에서 눈 위치 비율 (크기 계산용), 중앙 기준점 비율 (위치용)
const CHAR_LEFT_EYE_RATIO = { x: 0.35, y: 0.4 };
const CHAR_RIGHT_EYE_RATIO = { x: 0.65, y: 0.4 };
const CHAR_CENTER_RATIO = { x: 0.5, y: 0.42 };      // 이 점이 LANDMARK_CENTER(코끝)에 오도록 위치
const BEAN_SIZE_SCALE = 1.75;                        // 콩 이미지 크기 배율
// MediaPipe Face Mesh: 눈(159,386)=크기, 코끝(4)=위치 기준(중앙으로 맞출 때)
const LANDMARK_LEFT_EYE = 159;
const LANDMARK_RIGHT_EYE = 386;
const LANDMARK_CENTER = 4;                           // 코끝 — 이 점 기준으로 이미지 중앙 정렬
const FACE_BBOX_LANDMARKS = [4, 10, 152, 234, 454]; // 코, 이마쪽, 턱, 왼/오 얼굴

function dist(a, b) {
    return Math.hypot(b.x - a.x, b.y - a.y);
}

/** 얼굴 랜드마크로 머리+상체 영역 bbox (캔버스 픽셀, 거울 좌표계) */
function getFaceUpperBodyBounds(landmarks) {
    if (!landmarks || landmarks.length < 460) return null;
    let minX = 1, minY = 1, maxX = 0, maxY = 0;
    for (const i of FACE_BBOX_LANDMARKS) {
        const p = landmarks[i];
        if (!p) continue;
        minX = Math.min(minX, p.x);
        maxX = Math.max(maxX, p.x);
        minY = Math.min(minY, p.y);
        maxY = Math.max(maxY, p.y);
    }
    const cw = canvas.width;
    const ch = canvas.height;
    const pad = 0.12; // 상체로 약간 확장
    const h = (maxY - minY) * (1 + pad);
    return {
        left: minX * cw,
        right: maxX * cw,
        top: minY * ch,
        bottom: Math.min(1, minY + h) * ch,
    };
}

/** 머리+상체 중심 (캔버스 픽셀, 거울 좌표계) — 괴물 조준 타겟 */
function getFaceUpperBodyCenter(landmarks) {
    const b = getFaceUpperBodyBounds(landmarks);
    if (!b) return null;
    return {
        x: (b.left + b.right) / 2,
        y: (b.top + b.bottom) / 2,
    };
}

// ---------- COCO-SSD: 필터 쓴 사람 제외, 가장 가까운 사람(상체) 타겟 ----------
async function initCocoSSD() {
    if (typeof cocoSsd !== "undefined" && !cocoModel) {
        try {
            cocoModel = await cocoSsd.load({ base: "mobilenet_v2" });
            console.log("[콩] COCO-SSD 로드 완료 (여우 괴물 타겟용)");
        } catch (e) {
            console.warn("[콩] COCO-SSD 로드 실패:", e);
        }
    }
    return cocoModel;
}

/** COCO bbox [x,y,w,h] → { left, top, right, bottom } (비디오/캔버스와 동일 좌표계) */
function bboxToRect(bbox) {
    const [x, y, w, h] = bbox;
    return { left: x, top: y, right: x + w, bottom: y + h };
}

/** 두 사각형 겹침 넓이 */
function overlapArea(a, b) {
    const x1 = Math.max(a.left, b.left), x2 = Math.min(a.right, b.right);
    const y1 = Math.max(a.top, b.top), y2 = Math.min(a.bottom, b.bottom);
    if (x1 >= x2 || y1 >= y2) return 0;
    return (x2 - x1) * (y2 - y1);
}

/**
 * 필터 쓴 사람(얼굴 추적) 제외, 가장 가까운 다른 사람의 상체 중심 + bbox 반환.
 * @returns {{ center: {x,y}, bbox: { left, top, right, bottom } } | null}
 */
function getTargetPersonForMonster() {
    const cw = canvas.width;
    const ch = canvas.height;
    const faceBox = latestFaceLandmarks ? getFaceUpperBodyBounds(latestFaceLandmarks) : null;
    const persons = personBoxes
        .filter((p) => p && p.bbox && p.bbox[2] >= 40 && p.bbox[3] >= 40)
        .map((p) => ({ bbox: p.bbox, rect: bboxToRect(p.bbox), score: p.score || 0 }));
    if (persons.length === 0) return null;
    // 필터 쓴 사람 = 얼굴 bbox와 겹침이 가장 큰 사람 → 제외
    let others = persons;
    if (faceBox) {
        const withOverlap = persons.map((p) => ({ ...p, overlap: overlapArea(p.rect, faceBox) }));
        const maxOverlap = Math.max(...withOverlap.map((o) => o.overlap), 0);
        if (maxOverlap > 0) {
            const filterWearerIndex = withOverlap.findIndex((o) => o.overlap === maxOverlap);
            others = withOverlap.filter((_, i) => i !== filterWearerIndex);
        }
    }
    if (others.length === 0) return null;
    // 가장 가까운 사람 = bbox 넓이가 큰 순 (화면에 크게 보일수록 가까움)
    others.sort((a, b) => (b.rect.right - b.rect.left) * (b.rect.bottom - b.rect.top) - (a.rect.right - a.rect.left) * (a.rect.bottom - a.rect.top));
    const target = others[0];
    const r = target.rect;
    const topThird = r.top + (r.bottom - r.top) * 0.4; // 상체: 위 40% 기준
    return {
        center: { x: (r.left + r.right) / 2, y: (r.top + topThird) / 2 },
        bbox: { left: r.left, top: r.top, right: r.right, bottom: r.bottom },
    };
}

function runPersonDetection() {
    if (!cocoModel || !offscreenCanvas || !offscreenCtx) return;
    cocoModel
        .detect(offscreenCanvas)
        .then((predictions) => {
            personBoxes = predictions
                .filter((p) => p.class === "person")
                .map((p) => ({ bbox: p.bbox, score: p.score }));
        })
        .catch(() => {});
}

// ========== 여우 머리(콘) 제스처 인식 (MediaPipe Hands) ==========
// Landmark 인덱스: Thumb TIP=4, Index MCP=5 TIP=8, Middle TIP=12, Ring TIP=16, Pinky MCP=17 TIP=20
const KON_THRESHOLD = 0.05; // 중지/약지 끝 ↔ 엄지 끝 Euclidean 거리 임계값 (정규화 0~1)
const KON_EXTENDED_MARGIN = 0.02; // 검지/새끼 "펴짐" 허용 (Tip Y가 MCP보다 이만큼 이상 작아야 함)
let lastKonDetectedAt = 0;
const KON_CALLBACK_COOLDOWN_MS = 5000; // 콘 제스처 후 여우 소환 쿨다운 (5초)
let konEffectUntil = 0; // 화면 이펙트 표시 종료 시각

/**
 * 단일 손 랜드마크로 '콘'(여우 머리) 제스처 여부 판별
 * @param {Array} landmarks - MediaPipe Hand 21 landmarks (x,y,z 정규화 0~1)
 * @returns {boolean}
 */
function isKonGesture(landmarks) {
    if (!landmarks || landmarks.length < 21) return false;
    const thumbTip = landmarks[4];
    const indexMCP = landmarks[5], indexTip = landmarks[8];
    const middleTip = landmarks[12];
    const ringTip = landmarks[16];
    const pinkyMCP = landmarks[17], pinkyTip = landmarks[20];
    if (!thumbTip || !indexMCP || !indexTip || !middleTip || !ringTip || !pinkyMCP || !pinkyTip) return false;

    // 1) 검지 완전히 펴짐: Tip의 Y가 MCP보다 작음 (화면 위쪽 = 작은 Y)
    if (indexTip.y >= indexMCP.y - KON_EXTENDED_MARGIN) return false;
    // 2) 새끼손가락 완전히 펴짐
    if (pinkyTip.y >= pinkyMCP.y - KON_EXTENDED_MARGIN) return false;
    // 3) 중지 끝이 엄지 끝과 임계 거리 이내
    if (dist(middleTip, thumbTip) > KON_THRESHOLD) return false;
    // 4) 약지 끝이 엄지 끝과 임계 거리 이내
    if (dist(ringTip, thumbTip) > KON_THRESHOLD) return false;

    return true;
}

/**
 * 콘 제스처 감지 시 호출할 콜백 (콘솔 + 이펙트 등)
 * @param {Function} [callback] - (handIndex?: number) => void
 */
function setOnKonDetected(callback) {
    window._onKonDetected = callback;
}

function triggerKonDetected(handIndex) {
    const now = Date.now();
    if (now - lastKonDetectedAt < KON_CALLBACK_COOLDOWN_MS) return;
    lastKonDetectedAt = now;
    console.log("Kon Gesture Detected");
    konEffectUntil = now + 800; // 0.8초 동안 이펙트 표시
    // 여우 괴물 소환: 필터 쓴 사람 제외, 객체 탐지로 가장 가까운 다른 사람 상체 조준
    monsterSummonStart = now;
    const targetPerson = getTargetPersonForMonster();
    if (targetPerson) {
        monsterTarget = targetPerson.center;
        monsterTargetPersonBox = targetPerson.bbox;
    } else {
        monsterTarget = (latestFaceLandmarks && getFaceUpperBodyCenter(latestFaceLandmarks)) || {
            x: canvas.width / 2,
            y: canvas.height / 2,
        };
        monsterTargetPersonBox = null;
    }
    if (typeof window._onKonDetected === "function") {
        try {
            window._onKonDetected(handIndex);
        } catch (e) {
            console.warn("onKonDetected error:", e);
        }
    }
}

// 얼굴에 콩.png 그리기 — 크기는 눈(159,386), 위치는 코끝(4) 기준으로 중앙 정렬
function drawBeanOnFace(landmarks) {
    if (!landmarks || landmarks.length < 6 || !beanImage.complete || !beanImage.naturalWidth) return;
    const leftEye = landmarks[LANDMARK_LEFT_EYE];
    const rightEye = landmarks[LANDMARK_RIGHT_EYE];
    const centerPt = landmarks[LANDMARK_CENTER]; // 4 = 코끝
    if (!leftEye || !rightEye || !centerPt) return;

    const cw = canvas.width;
    const ch = canvas.height;
    const nw = beanImage.naturalWidth;
    const nh = beanImage.naturalHeight;

    const leftEyeX = leftEye.x * cw, leftEyeY = leftEye.y * ch;
    const rightEyeX = rightEye.x * cw, rightEyeY = rightEye.y * ch;
    const centerX = centerPt.x * cw, centerY = centerPt.y * ch;

    const targetDist = dist({ x: leftEyeX, y: leftEyeY }, { x: rightEyeX, y: rightEyeY });
    const charEyeDist = dist(
        { x: CHAR_LEFT_EYE_RATIO.x * nw, y: CHAR_LEFT_EYE_RATIO.y * nh },
        { x: CHAR_RIGHT_EYE_RATIO.x * nw, y: CHAR_RIGHT_EYE_RATIO.y * nh }
    );
    if (charEyeDist < 1e-6) return;
    const scale = (targetDist / charEyeDist) * BEAN_SIZE_SCALE;

    const destWidth = nw * scale;
    const destHeight = nh * scale;
    // 캐릭터의 CHAR_CENTER_RATIO 지점이 코끝(4번)에 오도록 위치 → 얼굴 중앙으로 정렬
    const destX = centerX - CHAR_CENTER_RATIO.x * destWidth;
    const destY = centerY - CHAR_CENTER_RATIO.y * destHeight;

    ctx.drawImage(beanImage, 0, 0, nw, nh, destX, destY, destWidth, destHeight);
}

function drawAll() {
    ctx.save();
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.scale(-1, 1);
    ctx.translate(-canvas.width, 0);

    const cw = canvas.width;
    const ch = canvas.height;
    const now = Date.now();

    // 여우 괴물 표시 시간 종료 시 리셋 (물린 사람은 그대로 사라진 상태 유지)
    if (monsterSummonStart > 0 && now - monsterSummonStart >= MONSTER_VISIBLE_MS) {
        monsterSummonStart = 0;
        monsterTarget = null;
        monsterTargetPersonBox = null;
    }

    // 객체 탐지: N프레임마다 COCO-SSD로 person 검출 (필터 쓴 사람 제외 타겟용)
    if (latestVideoImage) {
        if (!offscreenCanvas) {
            offscreenCanvas = document.createElement("canvas");
            offscreenCanvas.width = cw;
            offscreenCanvas.height = ch;
            offscreenCtx = offscreenCanvas.getContext("2d");
        }
        detectFrameCount++;
        if (detectFrameCount % DETECT_EVERY_N_FRAMES === 0 && offscreenCtx && cocoModel) {
            offscreenCtx.drawImage(latestVideoImage, 0, 0, cw, ch);
            runPersonDetection();
        }
    }

    // 1) 배경
    ctx.fillStyle = "#1a1a2e";
    ctx.fillRect(0, 0, cw, ch);
    // 2) 인물(비디오 + 콩 필터)
    if (latestVideoImage) {
        ctx.drawImage(latestVideoImage, 0, 0, cw, ch);
    }
    if (latestFaceLandmarks) {
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = "source-over";
        drawBeanOnFace(latestFaceLandmarks);
        ctx.globalCompositeOperation = "source-over";
    }
    // 2-2) 물린 사람들은 매 프레임 해당 영역을 지워서 계속 사라진 상태 유지
    if (bittenPersonBoxes.length > 0) {
        ctx.save();
        ctx.globalCompositeOperation = "destination-out";
        for (const box of bittenPersonBoxes) {
            ctx.fillRect(box.left, box.top, box.right - box.left, box.bottom - box.top);
        }
        ctx.restore();
    }
    // 3) 손 랜드마크
    if (latestHandLandmarks) {
        for (const landmarks of latestHandLandmarks) {
            drawConnectors(ctx, landmarks, HAND_CONNECTIONS, { color: "#00fff2", lineWidth: 2 });
            drawLandmarks(ctx, landmarks, { color: "#00fff2", radius: 3 });
        }
    }

    // 4) 여우 괴물 소환: 달리기(여우괴물 2) → 도착(여우괴물) 크로스페이드 + 아이들 애니메이션
    const dashReady = foxMonsterDashImage.complete && foxMonsterDashImage.naturalWidth;
    const arrivedReady = foxMonsterArrivedImage.complete && foxMonsterArrivedImage.naturalWidth;
    if (monsterSummonStart > 0 && (dashReady || arrivedReady) && monsterTarget) {
        const elapsed = now - monsterSummonStart;
        const startX = cw / 2, startY = ch / 2;
        const mouth = FOX_MOUTH_IN_IMAGE;
        const mouthCenterX = mouth.x + mouth.w / 2;
        const mouthCenterY = mouth.y + mouth.h / 2;

        const isDashPhase = elapsed < MONSTER_SUMMON_DURATION_MS;
        const transitionStart = MONSTER_SUMMON_DURATION_MS;
        const transitionEnd = transitionStart + MONSTER_TRANSITION_MS;
        const isTransitionPhase = elapsed >= transitionStart && elapsed < transitionEnd;
        const isArrivedPhase = elapsed >= transitionStart;

        const t = Math.min(1, elapsed / MONSTER_SUMMON_DURATION_MS);
        const easeOut = 1 - (1 - t) * (1 - t);
        let curX = startX + (monsterTarget.x - startX) * easeOut;
        let curY = startY + (monsterTarget.y - startY) * easeOut;

        if (isDashPhase && dashReady) {
            const runBounce = Math.sin(elapsed * 0.018) * 6;
            curY += runBounce;
            const stretchX = 1 + (1 - t) * 0.12;
            const stretchY = 1.02 - (1 - t) * 0.04;
            var dashScale = 0.35 + (1 - 0.35) * easeOut;
            var mw = cw * 0.85 * dashScale * stretchX;
            var mh = ch * 0.9 * dashScale * stretchY;
        }
        if (isArrivedPhase && arrivedReady) {
            curX = monsterTarget.x;
            curY = monsterTarget.y;
            const arrivedElapsed = elapsed - transitionStart;
            const landDur = 120;
            const landT = Math.min(1, arrivedElapsed / landDur);
            const landScale = landT < 1 ? 0.92 + 0.08 * (1 - (1 - landT) * (1 - landT)) : 1;
            const idle = landScale * (1 + Math.sin(elapsed * 0.0035) * 0.025);
            var mw = cw * 0.85 * idle;
            var mh = ch * 0.9 * idle;
        }
        const drawX = curX - mouthCenterX * mw;
        const drawY = curY - mouthCenterY * mh;
        const mouthLeft = drawX + mouth.x * mw;
        const mouthTop = drawY + mouth.y * mh;
        const mouthRight = drawX + (mouth.x + mouth.w) * mw;
        const mouthBottom = drawY + (mouth.y + mouth.h) * mh;

        if (monsterTargetPersonBox &&
            monsterTargetPersonBox.left >= mouthLeft && monsterTargetPersonBox.right <= mouthRight &&
            monsterTargetPersonBox.top >= mouthTop && monsterTargetPersonBox.bottom <= mouthBottom) {
            const alreadyBitten = bittenPersonBoxes.some(
                (b) => b.left === monsterTargetPersonBox.left && b.top === monsterTargetPersonBox.top
            );
            if (!alreadyBitten) {
                bittenPersonBoxes.push({
                    left: monsterTargetPersonBox.left,
                    top: monsterTargetPersonBox.top,
                    right: monsterTargetPersonBox.right,
                    bottom: monsterTargetPersonBox.bottom,
                });
            }
            ctx.save();
            ctx.globalCompositeOperation = "destination-out";
            ctx.fillRect(
                monsterTargetPersonBox.left,
                monsterTargetPersonBox.top,
                monsterTargetPersonBox.right - monsterTargetPersonBox.left,
                monsterTargetPersonBox.bottom - monsterTargetPersonBox.top
            );
            ctx.restore();
        }

        if (isTransitionPhase && dashReady && arrivedReady) {
            const u = (elapsed - transitionStart) / MONSTER_TRANSITION_MS;
            const dashAlpha = 1 - u;
            const arrivedAlpha = u;
            const iwD = foxMonsterDashImage.naturalWidth;
            const ihD = foxMonsterDashImage.naturalHeight;
            const iwA = foxMonsterArrivedImage.naturalWidth;
            const ihA = foxMonsterArrivedImage.naturalHeight;
            const mwA = cw * 0.85;
            const mhA = ch * 0.9;
            const drawXA = monsterTarget.x - mouthCenterX * mwA;
            const drawYA = monsterTarget.y - mouthCenterY * mhA;
            ctx.save();
            ctx.globalCompositeOperation = "destination-out";
            ctx.drawImage(foxMonsterArrivedImage, 0, 0, iwA, ihA, drawXA, drawYA, mwA, mhA);
            ctx.restore();
            ctx.save();
            ctx.globalAlpha = dashAlpha;
            ctx.drawImage(foxMonsterDashImage, 0, 0, iwD, ihD, drawXA, drawYA, mwA, mhA);
            ctx.globalAlpha = 1;
            ctx.restore();
            ctx.save();
            ctx.globalAlpha = arrivedAlpha;
            ctx.drawImage(foxMonsterArrivedImage, 0, 0, iwA, ihA, drawXA, drawYA, mwA, mhA);
            ctx.globalAlpha = 1;
            ctx.restore();
        } else if (isDashPhase && dashReady) {
            const iw = foxMonsterDashImage.naturalWidth;
            const ih = foxMonsterDashImage.naturalHeight;
            ctx.save();
            ctx.globalCompositeOperation = "destination-out";
            ctx.drawImage(foxMonsterDashImage, 0, 0, iw, ih, drawX, drawY, mw, mh);
            ctx.restore();
            ctx.drawImage(foxMonsterDashImage, 0, 0, iw, ih, drawX, drawY, mw, mh);
        } else if (isArrivedPhase && arrivedReady) {
            const iw = foxMonsterArrivedImage.naturalWidth;
            const ih = foxMonsterArrivedImage.naturalHeight;
            ctx.save();
            ctx.globalCompositeOperation = "destination-out";
            ctx.drawImage(foxMonsterArrivedImage, 0, 0, iw, ih, drawX, drawY, mw, mh);
            ctx.restore();
            ctx.drawImage(foxMonsterArrivedImage, 0, 0, iw, ih, drawX, drawY, mw, mh);
        }
    }

    // 콘 제스처 감지 시 화면 이펙트 (텍스트만 정상 방향으로 표시하기 위해 거울 변환 일시 해제)
    if (now < konEffectUntil) {
        ctx.save();
        ctx.translate(canvas.width, 0);
        ctx.scale(-1, 1);
        ctx.font = "bold 48px 'Noto Sans KR', sans-serif";
        ctx.textAlign = "center";
        ctx.shadowColor = "#00fff2";
        ctx.shadowBlur = 20;
        ctx.fillStyle = "#00fff2";
        ctx.fillText("Kon!", canvas.width / 2, canvas.height / 2 - 20);
        ctx.fillStyle = "rgba(0,255,255,0.6)";
        ctx.font = "24px 'Noto Sans KR', sans-serif";
        ctx.fillText("여우 머리 감지", canvas.width / 2, canvas.height / 2 + 20);
        ctx.shadowBlur = 0;
        ctx.restore();
    }

    ctx.restore();
}

// MediaPipe 초기화 (Face Mesh + Hands)
async function initializeMediaPipe() {
    try {
        console.log("MediaPipe 초기화 시작...");

        faceMesh = new FaceMesh({
            locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/face_mesh/${file}`,
        });
        faceMesh.setOptions({
            maxNumFaces: 1,
            refineLandmarks: true,
            minDetectionConfidence: 0.5,
            minTrackingConfidence: 0.5,
        });
        faceMesh.onResults((results) => {
            latestVideoImage = results.image || null;
            latestFaceLandmarks = results.multiFaceLandmarks?.[0] || null;
            drawAll();
        });

        hands = new Hands({
            locateFile: (file) =>
                `https://cdn.jsdelivr.net/npm/@mediapipe/hands@0.4.1646424915/${file}`,
        });
        hands.setOptions({
            maxNumHands: 2,
            modelComplexity: 1,
            minDetectionConfidence: 0.7,
            minTrackingConfidence: 0.7,
        });
        hands.onResults((results) => {
            latestHandLandmarks = results.multiHandLandmarks || null;
            if (latestHandLandmarks) {
                latestHandLandmarks.forEach((lm, i) => {
                    if (isKonGesture(lm)) triggerKonDetected(i);
                });
            }
            drawAll();
        });

        console.log("✅ MediaPipe 초기화 완료!");
        return true;
    } catch (error) {
        console.error("❌ MediaPipe 초기화 실패:", error);
        return false;
    }
}

// 카메라 시작
async function startCamera() {
    try {
        // 카메라 장치 확인
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
            showError('이 브라우저는 카메라를 지원하지 않습니다. Chrome, Edge, Firefox를 사용해주세요.');
            return;
        }

        if (!hands) {
            const success = await initializeMediaPipe();
            if (!success) {
                showError('MediaPipe 초기화에 실패했습니다.');
                return;
            }
        }
        if (!cocoModel) await initCocoSSD();

        applyGameSize();
        const { width, height } = getGameSize();
        camera = new Camera(video, {
            onFrame: async () => {
                if (faceMesh) await faceMesh.send({ image: video });
                if (hands) await hands.send({ image: video });
            },
            width,
            height,
        });
        await camera.start();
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

// 모바일/창 크기 변경 시 캔버스·카메라 재설정
let resizeTimeout = null;
function onResize() {
    if (resizeTimeout) clearTimeout(resizeTimeout);
    resizeTimeout = setTimeout(() => {
        const changed = applyGameSize();
        if (changed && camera) {
            if (typeof camera.stop === "function") camera.stop();
            startCamera();
        }
    }, 300);
}
window.addEventListener("resize", onResize);
if (window.visualViewport) window.visualViewport.addEventListener("resize", onResize);

// 초기화 (DOM 준비 후 크기 적용)
if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => { applyGameSize(); startCamera(); });
} else {
    startCamera();
}

// 콘 제스처 감지 시 커스텀 콜백 등록 예시 (선택)
// setOnKonDetected((handIndex) => { ... 이펙트, 사운드, 점수 등 ... });
