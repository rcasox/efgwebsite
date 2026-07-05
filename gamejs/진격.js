/**
 * 진격 — 손 깨무는 동작으로 변신 on/off (손을 입에 대고 입 벌리기)
 * MediaPipe Face Mesh + Hands
 */
const video = document.getElementById("video");
const canvas = document.getElementById("canvas");
const ctx = canvas.getContext("2d");
const gameWrapper = document.querySelector(".game-wrapper");

let faceMesh = null;
let hands = null;
let camera = null;

const headImage = new Image();
headImage.src = "../image/진격머리.png";
const bodyImage = new Image();
bodyImage.src = "../image/진격몸통.png";
const lightningImage = new Image();
lightningImage.src = "../image/번개1.gif";

const transformOverlay = document.getElementById("transformOverlay");
const transformLightningImg = document.getElementById("transformLightningImg");
const bodyLightningOverlay = document.getElementById("bodyLightningOverlay");
const breathOverlay = document.getElementById("breathOverlay");
const breathImg = document.getElementById("breathImg");
const LIGHTNING_GIF_PATH = "../image/번개1.gif";
const BREATH_GIF_PATH = "../image/진격입김.gif";
const BREATH_DURATION_MS = 2200;
const SOUND_THRESHOLD = 0.015;
const SOUND_HOLD_FRAMES = 4;
const BREATH_SIZE_RATIO = 0.92;

let latestFaceLandmarks = null;
let latestHandLandmarks = null;
let latestVideoImage = null;

const HAND_TO_MOUTH_THRESHOLD = 0.18;
const MOUTH_OPEN_THRESHOLD = 0.018;
const HAND_NEAR_MOUTH_HOLD_MS = 650;
const TOGGLE_COOLDOWN_MS = 800;
const TRANSFORM_DURATION_MS = 1000;
const LIGHTNING_ON_MS = 1000;
const LIGHTNING_OFF_MS = 2000;
const LIGHTNING_CYCLE_MS = LIGHTNING_ON_MS + LIGHTNING_OFF_MS;
const LIGHTNING_COUNT = 5;
const LIGHTNING_PHASE_STAGGER_MS = 600;
const HAND_CONNECTIONS = [[0,1],[1,2],[2,3],[3,4],[0,5],[5,6],[6,7],[7,8],[0,9],[9,10],[10,11],[11,12],[0,13],[13,14],[14,15],[15,16],[0,17],[17,18],[18,19],[19,20],[5,9],[9,13],[13,17]];

let costumeOn = false;
let costumeOnStartTime = 0;
let handNearMouthPrev = false;
let handNearMouthStartTime = 0;
let lastToggleAt = 0;
let transformStartTime = 0;
let breathEffectUntil = 0;
let audioContext = null;
let audioAnalyser = null;
let soundHoldCount = 0;
let audioStream = null;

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

function dist(a, b) {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

const FACE_HEAD_LANDMARKS = [4, 10, 152, 234, 454];
const NOSE_IDX = 4;

function getFaceBounds(landmarks) {
  if (!landmarks || landmarks.length < 460) return null;
  let minX = 1, minY = 1, maxX = 0, maxY = 0;
  for (const i of FACE_HEAD_LANDMARKS) {
    const p = landmarks[i];
    if (!p) continue;
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y);
    maxY = Math.max(maxY, p.y);
  }
  const cw = canvas.width;
  const ch = canvas.height;
  return {
    left: minX * cw,
    right: maxX * cw,
    top: minY * ch,
    bottom: maxY * ch,
    width: (maxX - minX) * cw,
    height: (maxY - minY) * ch,
  };
}

function getMouthPosition(landmarks, cw, ch) {
  if (!landmarks || landmarks.length < 468) return null;
  const face = getFaceBounds(landmarks);
  if (!face) return null;
  const mouthX = (face.left + face.right) / 2;
  const mouthY = face.top + face.height * 0.78;
  return { x: mouthX, y: mouthY };
}

function isHandNearMouth(faceLandmarks, handLandmarks) {
  if (!faceLandmarks || faceLandmarks.length < 10 || !handLandmarks || handLandmarks.length < 21) return false;
  const nose = faceLandmarks[NOSE_IDX];
  if (!nose) return false;
  const palm = handLandmarks[9];
  const wrist = handLandmarks[0];
  const ref = palm || wrist;
  if (!ref) return false;
  const d = dist(nose, ref);
  return d < HAND_TO_MOUTH_THRESHOLD;
}

function isMouthOpen(faceLandmarks) {
  if (!faceLandmarks || faceLandmarks.length < 15) return false;
  const upper = faceLandmarks[13];
  const lower = faceLandmarks[14];
  if (!upper || !lower) return false;
  return lower.y - upper.y > MOUTH_OPEN_THRESHOLD;
}

function drawHandsTitanStyle(ctx, handLandmarks, cw, ch) {
  if (!handLandmarks || handLandmarks.length === 0) return;

  const FINGER_TIPS = [4, 8, 12, 16, 20];

  for (const landmarks of handLandmarks) {
    if (!landmarks || landmarks.length < 21) continue;

    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    for (const [i, j] of HAND_CONNECTIONS) {
      const a = landmarks[i];
      const b = landmarks[j];
      if (!a || !b) continue;
      const x1 = a.x * cw, y1 = a.y * ch, x2 = b.x * cw, y2 = b.y * ch;

      ctx.shadowColor = "rgba(211, 84, 0, 0.9)";
      ctx.shadowBlur = 18;
      ctx.strokeStyle = "rgba(192, 57, 43, 0.5)";
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();

      ctx.shadowBlur = 10;
      ctx.strokeStyle = "#d35400";
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();

      ctx.shadowBlur = 0;
      ctx.strokeStyle = "#f39c12";
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }

    for (let idx = 0; idx < landmarks.length; idx++) {
      const p = landmarks[idx];
      if (!p) continue;
      const px = p.x * cw, py = p.y * ch;
      const isTip = FINGER_TIPS.includes(idx);
      const r = isTip ? 5 : 4;
      const rOuter = r + 4;

      ctx.shadowColor = "rgba(243, 156, 18, 0.8)";
      ctx.shadowBlur = 14;
      ctx.fillStyle = "rgba(192, 57, 43, 0.4)";
      ctx.beginPath();
      ctx.arc(px, py, rOuter, 0, Math.PI * 2);
      ctx.fill();

      ctx.shadowBlur = 6;
      const grad = ctx.createRadialGradient(px, py, 0, px, py, r);
      grad.addColorStop(0, "#f39c12");
      grad.addColorStop(0.5, "#e67e22");
      grad.addColorStop(1, "#c0392b");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.fill();

      ctx.shadowBlur = 0;
      ctx.fillStyle = "rgba(255, 255, 255, 0.6)";
      ctx.beginPath();
      ctx.arc(px - r * 0.25, py - r * 0.25, r * 0.35, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.shadowBlur = 0;
  }
}

function drawAll() {
  ctx.save();
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.scale(-1, 1);
  ctx.translate(-canvas.width, 0);

  const cw = canvas.width;
  const ch = canvas.height;

  let handBiteNow = false;
  if (latestFaceLandmarks && latestHandLandmarks) {
    let handNear = false;
    for (let i = 0; i < latestHandLandmarks.length; i++) {
      if (isHandNearMouth(latestFaceLandmarks, latestHandLandmarks[i])) {
        handNear = true;
        break;
      }
    }
    handBiteNow = handNear && isMouthOpen(latestFaceLandmarks);
  }
  const now = Date.now();
  if (handBiteNow && !handNearMouthPrev) {
    handNearMouthStartTime = now;
  }
  if (!handBiteNow) {
    handNearMouthStartTime = 0;
  }
  if (handBiteNow && handNearMouthStartTime > 0 && now - lastToggleAt >= TOGGLE_COOLDOWN_MS && !costumeOn) {
    const holdElapsed = now - handNearMouthStartTime;
    if (transformStartTime === 0 && holdElapsed >= HAND_NEAR_MOUTH_HOLD_MS) {
      transformStartTime = now;
      lastToggleAt = now;
      handNearMouthStartTime = 0;
      if (transformOverlay) transformOverlay.style.display = "flex";
      if (transformLightningImg) {
        transformLightningImg.src = LIGHTNING_GIF_PATH + "?t=" + now;
      }
    }
  }
  handNearMouthPrev = handBiteNow;

  if (audioAnalyser && breathEffectUntil <= now) {
    const data = new Uint8Array(audioAnalyser.frequencyBinCount);
    audioAnalyser.getByteFrequencyData(data);
    let sum = 0;
    for (let i = 0; i < data.length; i++) sum += data[i];
    const avg = sum / data.length / 255;
    if (avg > SOUND_THRESHOLD) {
      soundHoldCount++;
      if (soundHoldCount >= SOUND_HOLD_FRAMES) {
        breathEffectUntil = now + BREATH_DURATION_MS;
        soundHoldCount = 0;
        if (breathImg) breathImg.src = BREATH_GIF_PATH + "?t=" + now;
      }
    } else {
      soundHoldCount = 0;
    }
  }

  if (transformStartTime > 0) {
    const elapsed = now - transformStartTime;
    if (elapsed >= TRANSFORM_DURATION_MS) {
      costumeOn = true;
      costumeOnStartTime = Date.now();
      transformStartTime = 0;
      if (transformOverlay) transformOverlay.style.display = "none";
    }
  }

  if (latestVideoImage) {
    ctx.drawImage(latestVideoImage, 0, 0, cw, ch);
  }

  if (costumeOn && latestFaceLandmarks) {
    const face = getFaceBounds(latestFaceLandmarks);
    if (face) {
      const faceW = face.width;
      const faceH = face.height;
      const centerX = (face.left + face.right) / 2;

      const headScale = 1.65;
      const headW = faceW * headScale;
      const headH = faceH * headScale;
      const headX = centerX - headW / 2;
      const headY = face.top - faceH * 0.4;

      const bodyW = faceW * 6.2;
      const bodyY = headY + headH - faceH * 0.45;
      const spaceBelowHead = Math.max(faceH * 2, ch - bodyY);
      const bodyH = Math.min(faceH * 6.5, spaceBelowHead);
      const bodyX = centerX - bodyW / 2;
      const bodyCenterY = bodyY + bodyH / 2;

      if (bodyImage.complete && bodyImage.naturalWidth) {
        ctx.drawImage(bodyImage, 0, 0, bodyImage.naturalWidth, bodyImage.naturalHeight, bodyX, bodyY, bodyW, bodyH);
      }
      if (headImage.complete && headImage.naturalWidth) {
        ctx.drawImage(headImage, 0, 0, headImage.naturalWidth, headImage.naturalHeight, headX, headY, headW, headH);
      }

      if (bodyLightningOverlay) {
        const screenCenterX = cw - centerX;
        const charCenterY = (headY + bodyCenterY) / 2;
        const radiusX = (bodyW + headW) * 0.35;
        const radiusY = (bodyH + headH) * 0.28;
        const itemSize = Math.max(faceW * 0.9, 48);
        const elapsedSinceCostume = costumeOnStartTime > 0 ? now - costumeOnStartTime : 0;
        bodyLightningOverlay.style.display = "block";
        const items = bodyLightningOverlay.querySelectorAll(".body-lightning-item");
        for (let i = 0; i < items.length && i < LIGHTNING_COUNT; i++) {
          const phase = i * LIGHTNING_PHASE_STAGGER_MS;
          const inCycle = (elapsedSinceCostume + phase) % LIGHTNING_CYCLE_MS;
          const visible = inCycle < LIGHTNING_ON_MS;
          const angle = (i / LIGHTNING_COUNT) * Math.PI * 2 - Math.PI / 2;
          const px = screenCenterX + Math.cos(angle) * radiusX;
          const py = charCenterY + Math.sin(angle) * radiusY;
          const el = items[i];
          el.style.left = (px - itemSize / 2) + "px";
          el.style.top = (py - itemSize / 2) + "px";
          el.style.width = itemSize + "px";
          el.style.height = itemSize + "px";
          el.style.visibility = visible ? "visible" : "hidden";
          el.style.opacity = visible ? "1" : "0";
        }
      }
    }
  } else {
    if (bodyLightningOverlay) bodyLightningOverlay.style.display = "none";
    costumeOnStartTime = 0;
  }

  if (latestHandLandmarks && latestHandLandmarks.length > 0) {
    drawHandsTitanStyle(ctx, latestHandLandmarks, cw, ch);
  }

  if (breathOverlay && breathImg) {
    if (breathEffectUntil > now && costumeOn && latestFaceLandmarks) {
      const face = getFaceBounds(latestFaceLandmarks);
      if (face) {
        const centerX = (face.left + face.right) / 2;
        const headBackY = face.top - face.height * 0.35;
        const size = Math.max(cw, ch) * BREATH_SIZE_RATIO;
        const screenX = cw - centerX;
        breathOverlay.style.display = "flex";
        breathOverlay.style.left = (screenX - size / 2) + "px";
        breathOverlay.style.top = (headBackY - size * 0.5) + "px";
        breathOverlay.style.width = size + "px";
        breathOverlay.style.height = size + "px";
      }
    } else {
      breathOverlay.style.display = "none";
    }
  }

  ctx.restore();
}

async function initializeMediaPipe() {
  try {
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
      locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/hands@0.4.1646424915/${file}`,
    });
    hands.setOptions({
      maxNumHands: 2,
      modelComplexity: 1,
      minDetectionConfidence: 0.6,
      minTrackingConfidence: 0.6,
    });
    hands.onResults((results) => {
      latestHandLandmarks = results.multiHandLandmarks || null;
      drawAll();
    });

    return true;
  } catch (e) {
    console.error("MediaPipe 초기화 실패:", e);
    return false;
  }
}

function showError(msg) {
  const el = document.createElement("div");
  el.className = "error";
  el.textContent = msg;
  if (gameWrapper) gameWrapper.appendChild(el);
}

async function initAudioForBreath() {
  if (audioAnalyser) return;
  try {
    audioStream = await navigator.mediaDevices.getUserMedia({ audio: true });
    audioContext = new (window.AudioContext || window.webkitAudioContext)();
    const src = audioContext.createMediaStreamSource(audioStream);
    audioAnalyser = audioContext.createAnalyser();
    audioAnalyser.fftSize = 256;
    audioAnalyser.smoothingTimeConstant = 0.6;
    src.connect(audioAnalyser);
  } catch (e) {
    console.warn("입김 효과용 마이크 사용 불가:", e.message);
  }
}

async function startCamera() {
  if (!navigator.mediaDevices?.getUserMedia) {
    showError("이 브라우저는 카메라를 지원하지 않습니다.");
    return;
  }
  if (!faceMesh && !(await initializeMediaPipe())) {
    showError("MediaPipe 초기화에 실패했습니다.");
    return;
  }
  await initAudioForBreath();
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
    if (e.name === "NotAllowedError") showError("카메라 권한을 허용해 주세요.");
    else if (e.name === "NotFoundError") showError("카메라를 찾을 수 없습니다.");
    else showError("카메라 오류: " + (e.message || "알 수 없음"));
  }
}

let resizeTimeout = null;
function onResize() {
  if (resizeTimeout) clearTimeout(resizeTimeout);
  resizeTimeout = setTimeout(() => {
    const changed = applyGameSize();
    if (changed && camera) {
      if (typeof camera.stop === "function") camera.stop();
      startCamera();
    } else {
      drawAll();
    }
  }, 300);
}
window.addEventListener("resize", onResize);
if (window.visualViewport) window.visualViewport.addEventListener("resize", onResize);

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", () => { applyGameSize(); startCamera(); });
} else {
  startCamera();
}
