/**
 * 나루토 — 얼굴 표정 인식
 * MediaPipe Face Mesh
 */
const video = document.getElementById("video");
const canvas = document.getElementById("canvas");
const ctx = canvas.getContext("2d");
const gameWrapper = document.querySelector(".game-wrapper");
const statusText = document.getElementById("statusText");

let camera = null;
let faceMesh = null;
let hands = null;
let latestFaceLandmarks = null;
let latestHandLandmarks = null;
let latestVideoImage = null;
let currentExpression = "대기 중";

// 꼬리.png — 윙크할 때마다 하나씩 추가
const tailImage = new Image();
tailImage.onerror = () => console.warn("꼬리.png 로드 실패");
tailImage.src = "../image/꼬리.png";
let tailCount = 0;
let leftEyeClosedPrev = false;
let rightEyeClosedPrev = false;
const WINK_EYE_THRESHOLD = 0.022;
const WINK_OTHER_EYE_MIN = 0.006;
const MAX_TAILS = 9;
const WINK_COOLDOWN_MS = 5000;
let lastWinkAt = 0;

// Face Mesh 랜드마크 인덱스 (MediaPipe 468 포인트)
const LANDMARKS = {
  MOUTH_LEFT: 61,
  MOUTH_RIGHT: 291,
  UPPER_LIP: 13,
  LOWER_LIP: 14,
  LEFT_EYE_TOP: 159,
  LEFT_EYE_BOTTOM: 145,
  RIGHT_EYE_TOP: 386,
  RIGHT_EYE_BOTTOM: 374,
  NOSE_TIP: 4,
  CHIN: 152,
};

// 표정 판별 임계값 (정규화 좌표 0~1 기준)
const EXPRESSION = {
  SMILE_MOUTH_STRETCH: 0.08,
  MOUTH_OPEN: 0.04,
  EYE_OPEN: 0.02,
  EYEBROW_RAISE: 0.015,
};
const SMOOTH_FRAMES = 4;
let expressionHistory = [];

function getGameSize() {
  const w = gameWrapper ? gameWrapper.clientWidth : window.innerWidth;
  const h = gameWrapper ? gameWrapper.clientHeight : window.innerHeight;
  return {
    width: Math.max(320, Math.min(1200, w || 800)),
    height: Math.max(240, Math.min(800, h || 600)),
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

/**
 * 랜드마크로 표정 추정
 * @param {Array} landmarks - Face Mesh 468 랜드마크 (x, y, z 정규화)
 * @returns {string} 표정 라벨
 */
function getExpressionFromLandmarks(landmarks) {
  if (!landmarks || landmarks.length < 300) return "대기 중";

  const l = landmarks;
  const mouthLeft = l[LANDMARKS.MOUTH_LEFT];
  const mouthRight = l[LANDMARKS.MOUTH_RIGHT];
  const upperLip = l[LANDMARKS.UPPER_LIP];
  const lowerLip = l[LANDMARKS.LOWER_LIP];

  const mouthCenterY = (upperLip.y + lowerLip.y) / 2;
  const mouthCornersY = (mouthLeft.y + mouthRight.y) / 2;
  const mouthStretch = Math.abs(mouthRight.x - mouthLeft.x);
  const mouthOpen = lowerLip.y - upperLip.y;

  const leftEyeOpen = Math.abs(l[LANDMARKS.LEFT_EYE_TOP].y - l[LANDMARKS.LEFT_EYE_BOTTOM].y);
  const rightEyeOpen = Math.abs(l[LANDMARKS.RIGHT_EYE_TOP].y - l[LANDMARKS.RIGHT_EYE_BOTTOM].y);
  const eyesOpen = (leftEyeOpen + rightEyeOpen) / 2;

  const noseY = l[LANDMARKS.NOSE_TIP].y;
  const chinY = l[LANDMARKS.CHIN].y;
  const faceHeight = Math.abs(chinY - noseY) || 0.001;
  const mouthOpenNorm = mouthOpen / faceHeight;
  const eyesOpenNorm = eyesOpen / faceHeight;

  if (mouthCornersY < mouthCenterY - EXPRESSION.SMILE_MOUTH_STRETCH && mouthStretch > 0.15) {
    return "웃음";
  }
  if (mouthOpenNorm > EXPRESSION.MOUTH_OPEN && eyesOpenNorm > EXPRESSION.EYE_OPEN * 1.2) {
    return "놀람";
  }
  if (mouthOpenNorm > EXPRESSION.MOUTH_OPEN) {
    return "입 벌림";
  }
  if (mouthCornersY < mouthCenterY - EXPRESSION.SMILE_MOUTH_STRETCH * 0.7) {
    return "미소";
  }

  return "무표정";
}

/**
 * 눈 세로 거리로 감음 판단 (정규화 좌표)
 */
function getEyeOpenness(landmarks, topIdx, bottomIdx) {
  const t = landmarks[topIdx];
  const b = landmarks[bottomIdx];
  return t && b ? Math.abs(t.y - b.y) : 0;
}

/**
 * 윙크 감지 — 한쪽 눈만 감으면 tailCount 1 증가 (5초 딜레이)
 * 한쪽이 감기고 반대쪽이 떠 있어야 윙크로 인정
 */
function detectWink(landmarks) {
  if (!landmarks || landmarks.length < 400) return;
  const now = Date.now();
  const cooldownOk = lastWinkAt === 0 || now - lastWinkAt >= WINK_COOLDOWN_MS;

  const leftOpen = getEyeOpenness(landmarks, LANDMARKS.LEFT_EYE_TOP, LANDMARKS.LEFT_EYE_BOTTOM);
  const rightOpen = getEyeOpenness(landmarks, LANDMARKS.RIGHT_EYE_TOP, LANDMARKS.RIGHT_EYE_BOTTOM);
  const leftClosed = leftOpen < WINK_EYE_THRESHOLD;
  const rightClosed = rightOpen < WINK_EYE_THRESHOLD;
  const rightOpenEnough = rightOpen > WINK_OTHER_EYE_MIN;
  const leftOpenEnough = leftOpen > WINK_OTHER_EYE_MIN;

  if (cooldownOk && leftClosed && leftEyeClosedPrev === false && rightOpenEnough) {
    tailCount = Math.min(MAX_TAILS, tailCount + 1);
    lastWinkAt = now;
  }
  if (cooldownOk && rightClosed && rightEyeClosedPrev === false && leftOpenEnough) {
    tailCount = Math.min(MAX_TAILS, tailCount + 1);
    lastWinkAt = now;
  }

  leftEyeClosedPrev = leftClosed;
  rightEyeClosedPrev = rightClosed;
}

/**
 * 꼬리를 몸통 주위에 원형으로 배치 (현재 좌표계: 미러 적용됨)
 */
function drawTails(cw, ch, landmarks) {
  if (!tailImage.complete || !tailImage.naturalWidth || tailCount <= 0) return;
  const l = landmarks;
  const xs = l.map((p) => p.x);
  const ys = l.map((p) => p.y);
  const faceMinX = Math.min(...xs);
  const faceMaxX = Math.max(...xs);
  const faceMinY = Math.min(...ys);
  const faceMaxY = Math.max(...ys);
  const faceW = (faceMaxX - faceMinX) * cw;
  const faceH = (faceMaxY - faceMinY) * ch;
  const faceCenterX = (faceMinX + faceMaxX) / 2;
  const chinY = faceMaxY;
  const bodyCenterX = faceCenterX * cw;
  const bodyCenterY = chinY * ch + faceH * 0.7;

  const tailW = Math.max(180, faceW * 1.4);
  const tailH = (tailImage.naturalHeight / tailImage.naturalWidth) * tailW;
  const radius = Math.max(faceW * 0.9, faceH * 1.2);

  for (let i = 0; i < tailCount; i++) {
    const angle = (i / tailCount) * Math.PI * 2 - Math.PI / 2;
    const px = bodyCenterX + Math.cos(angle) * radius;
    const py = bodyCenterY + Math.sin(angle) * radius;
    const x = px - tailW / 2;
    const y = py - tailH / 2;
    ctx.drawImage(tailImage, x, y, tailW, tailH);
  }
}

function updateExpressionLabel(newLabel) {
  expressionHistory.push(newLabel);
  if (expressionHistory.length > SMOOTH_FRAMES) expressionHistory.shift();
  const counts = {};
  expressionHistory.forEach((e) => { counts[e] = (counts[e] || 0) + 1; });
  let best = "대기 중";
  let max = 0;
  Object.entries(counts).forEach(([label, n]) => {
    if (n > max) { max = n; best = label; }
  });
  currentExpression = best;
  if (statusText) {
    statusText.textContent = tailCount > 0
      ? "나루토 · " + currentExpression + " · 꼬리 " + tailCount
      : "나루토 · " + currentExpression;
  }
}

function draw() {
  const cw = canvas.width;
  const ch = canvas.height;
  ctx.save();
  ctx.clearRect(0, 0, cw, ch);

  if (latestVideoImage && latestVideoImage.width) {
    ctx.scale(-1, 1);
    ctx.translate(-cw, 0);
    ctx.drawImage(latestVideoImage, 0, 0, cw, ch);
  } else if (video.readyState >= 2 && video.videoWidth) {
    ctx.scale(-1, 1);
    ctx.translate(-cw, 0);
    ctx.drawImage(video, 0, 0, cw, ch);
  }

  if (latestFaceLandmarks && latestFaceLandmarks.length) {
    const label = getExpressionFromLandmarks(latestFaceLandmarks);
    updateExpressionLabel(label);
    detectWink(latestFaceLandmarks);

    // MediaPipe 얼굴 메시 그리기 (정규화 랜드마크 — drawing_utils가 캔버스 크기로 변환)
    const faceLandmarks = latestFaceLandmarks;
    const tessellation = typeof FACEMESH_TESSELATION !== "undefined"
      ? FACEMESH_TESSELATION
      : typeof FACE_MESH_TESSELATION !== "undefined"
        ? FACE_MESH_TESSELATION
        : null;

    if (typeof drawConnectors === "function" && tessellation && tessellation.length) {
      drawConnectors(ctx, faceLandmarks, tessellation, {
        color: "#FF8C00",
        lineWidth: 0.8,
      });
    }

    if (typeof drawLandmarks === "function") {
      drawLandmarks(ctx, faceLandmarks, {
        color: "#FFD700",
        fillColor: "#FF8C00",
        lineWidth: 0.5,
        radius: 1.2,
      });
    }

    // 윙크로 추가된 꼬리.png 그리기
    drawTails(cw, ch, latestFaceLandmarks);
  } else {
    updateExpressionLabel("대기 중");
  }

  if (latestHandLandmarks && latestHandLandmarks.length) {
    latestHandLandmarks.forEach((hand) => drawGauntlet(ctx, hand, cw, ch));
  }

  ctx.restore();
}

// 타노스 건틀렛 — 손등·손목 부위에 금색 + 인피니티 스톤 6개
const GAUNTLET_GEM_COLORS = ["#5B2C6F", "#1F618D", "#922B21", "#F4D03F", "#1E8449", "#E67E22"];
function drawGauntlet(ctx, hand, cw, ch) {
  const w = hand[0];
  const m = hand[9];
  const i = hand[5];
  const p = hand[17];
  if (!w || !m || !i || !p) return;
  const cx = (w.x + m.x) * 0.5 * cw;
  const cy = (w.y + m.y) * 0.5 * ch;
  const dx = (m.x - w.x) * cw;
  const dy = (m.y - w.y) * ch;
  const len = Math.hypot(dx, dy) || 1;
  const angle = Math.atan2(dy, dx);
  const handW = Math.hypot((i.x - p.x) * cw, (i.y - p.y) * ch) * 1.4;
  const handH = len * 1.3;

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angle);

  const gw = Math.max(handW, 80);
  const gh = Math.max(handH, 100);
  const r = Math.min(gw, gh) * 0.25;

  ctx.shadowColor = "rgba(212, 175, 55, 0.6)";
  ctx.shadowBlur = 12;
  ctx.fillStyle = "#D4AF37";
  ctx.strokeStyle = "#B8860B";
  ctx.lineWidth = 3;
  roundRect(ctx, -gw / 2, -gh / 2, gw, gh, r);
  ctx.fill();
  ctx.stroke();
  ctx.shadowBlur = 0;

  const gemR = Math.min(gw, gh) * 0.12;
  const row1y = -gh * 0.2;
  const row2y = gh * 0.15;
  GAUNTLET_GEM_COLORS.forEach((color, idx) => {
    const col = idx % 3;
    const row = idx < 3 ? 0 : 1;
    const tx = (col - 1) * gw * 0.28;
    const ty = row === 0 ? row1y : row2y;
    ctx.fillStyle = color;
    ctx.strokeStyle = "#1a1a1a";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(tx, ty, gemR, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "rgba(255,255,255,0.4)";
    ctx.beginPath();
    ctx.arc(tx - gemR * 0.3, ty - gemR * 0.3, gemR * 0.35, 0, Math.PI * 2);
    ctx.fill();
  });

  ctx.restore();
}
function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

async function initializeMediaPipe() {
  if (faceMesh && hands) return true;
  try {
    if (!faceMesh) {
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
        draw();
      });
    }
    if (!hands) {
      hands = new Hands({
        locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/hands@0.4.1646424915/${file}`,
      });
      hands.setOptions({
        maxNumHands: 2,
        modelComplexity: 1,
        minDetectionConfidence: 0.5,
        minTrackingConfidence: 0.5,
      });
      hands.onResults((results) => {
        latestVideoImage = results.image || latestVideoImage;
        latestHandLandmarks = results.multiHandLandmarks || null;
        draw();
      });
    }
    return true;
  } catch (e) {
    console.error("MediaPipe 초기화 실패:", e);
    return false;
  }
}

async function startCamera() {
  if (!navigator.mediaDevices?.getUserMedia) {
    if (statusText) statusText.textContent = "나루토 · 카메라 미지원";
    return;
  }
  if (!(await initializeMediaPipe())) {
    if (statusText) statusText.textContent = "나루토 · MediaPipe 실패";
    return;
  }
  try {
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
  } catch (e) {
    if (statusText) statusText.textContent = "나루토 · 카메라 오류";
    console.warn("카메라 오류:", e.message);
  }
}

window.addEventListener("resize", () => {
  applyGameSize();
  draw();
});

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", () => { startCamera(); });
} else {
  startCamera();
}
