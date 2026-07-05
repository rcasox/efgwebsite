/**
 * CYBORG HUD — 실시간 사이보그 인터페이스
 * 손바닥 펼치면 손가락 마디마다 홀로그램 노드 + 생체 신호 HUD
 * 허공 스와이프 → 갤러리 사진 넘기기 (아이언맨 스타일)
 */
const video = document.getElementById("video");
const canvas = document.getElementById("canvas");
const loadingEl = document.getElementById("loading");
const hudPanel = document.getElementById("hudPanel");
const bpmEl = document.getElementById("bpm");
const tempEl = document.getElementById("temp");
const statusEl = document.getElementById("status");
const galleryImg = document.getElementById("galleryImg");

const ctx = canvas ? canvas.getContext("2d") : null;

let handLandmarker = null;
let animationId = null;

const HAND_CONNECTIONS = [[0,1],[1,2],[2,3],[3,4],[0,5],[5,6],[6,7],[7,8],[0,9],[9,10],[10,11],[11,12],[0,13],[13,14],[14,15],[15,16],[0,17],[17,18],[18,19],[19,20],[5,9],[9,13],[13,17]];
const PALM_IDX = 9;
const INDEX_TIP = 8;

const GALLERY_TAP_FRAMES = 10;
const GALLERY_TAP_COOLDOWN_MS = 900;
let galleryTapFrames = 0;
let galleryTapCooldownUntil = 0;

const NODE_RADIUS = 6;
const LINE_WIDTH = 1.2;
const HUD_OFFSET_Y = 80;
const SWIPE_THRESHOLD = 0.06;
const SWIPE_COOLDOWN_MS = 400;

// 갤러리: 아래 URL을 본인 사진 경로로 바꾸면 스와이프 시 넘어갑니다
const GALLERY_IMAGES = [
  "https://picsum.photos/400/300?random=1",
  "https://picsum.photos/400/300?random=2",
  "https://picsum.photos/400/300?random=3",
  "https://picsum.photos/400/300?random=4",
  "https://picsum.photos/400/300?random=5"
];

let galleryIndex = 0;
let lastPalmX = null;
let lastPalmTime = 0;
let hudPalmX = 0;
let hudPalmY = 0;
let handVisible = false;
let bpmValue = 72;
let tempValue = 36.5;
let lastHudUpdate = 0;
const HUD_UPDATE_INTERVAL_MS = 600;

function resizeCanvas() {
  if (!canvas) return;
  const wrap = document.querySelector(".wrap");
  const w = wrap ? wrap.clientWidth : window.innerWidth;
  const h = wrap ? wrap.clientHeight : window.innerHeight;
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
}

function toCanvas(x, y, w, h) {
  return { x: (1 - x) * w, y: y * h };
}

function drawHologram(landmarks, w, h, handIdx) {
  if (!ctx || !landmarks || landmarks.length < 21) return;
  const points = landmarks.map((lm) => toCanvas(lm.x, lm.y, w, h));

  ctx.strokeStyle = "rgba(0, 255, 200, 0.35)";
  ctx.lineWidth = LINE_WIDTH;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  HAND_CONNECTIONS.forEach(([i, j]) => {
    const a = points[i];
    const b = points[j];
    if (!a || !b) return;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  });

  const hue = handIdx === 0 ? 170 : 140;
  points.forEach((p, i) => {
    const r = i === PALM_IDX ? NODE_RADIUS * 1.4 : NODE_RADIUS;
    const grad = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r * 2);
    grad.addColorStop(0, `hsla(${hue}, 100%, 70%, 0.95)`);
    grad.addColorStop(0.5, `hsla(${hue}, 90%, 55%, 0.5)`);
    grad.addColorStop(1, "transparent");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(p.x, p.y, r * 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = `hsla(${hue}, 100%, 80%, 0.9)`;
    ctx.beginPath();
    ctx.arc(p.x, p.y, r * 0.6, 0, Math.PI * 2);
    ctx.fill();
  });

  const palm = points[PALM_IDX];
  if (palm) {
    hudPalmX = palm.x;
    hudPalmY = palm.y;
  }
}

function updateHudPanel() {
  if (!hudPanel || !bpmEl || !tempEl || !statusEl) return;
  if (!handVisible) {
    hudPanel.classList.remove("visible");
    return;
  }
  hudPanel.classList.add("visible");
  hudPanel.style.left = `${Math.max(12, Math.min(window.innerWidth - 200, hudPalmX - 90))}px`;
  hudPanel.style.top = `${Math.max(12, Math.min(window.innerHeight - 120, hudPalmY + HUD_OFFSET_Y))}px`;
  const now = Date.now();
  if (now - lastHudUpdate >= HUD_UPDATE_INTERVAL_MS) {
    lastHudUpdate = now;
    bpmValue = Math.max(65, Math.min(82, bpmValue + (Math.random() - 0.5) * 6));
    tempValue = (parseFloat(tempValue) + (Math.random() - 0.5) * 0.3).toFixed(1);
    bpmEl.textContent = Math.round(bpmValue) + " bpm";
    tempEl.textContent = tempValue + " °C";
    statusEl.textContent = "NOMINAL";
  }
}

function setGalleryImage(index) {
  const i = ((index % GALLERY_IMAGES.length) + GALLERY_IMAGES.length) % GALLERY_IMAGES.length;
  galleryIndex = i;
  if (galleryImg) galleryImg.src = GALLERY_IMAGES[i];
}

function onSwipe(direction) {
  const now = Date.now();
  if (now - lastPalmTime < SWIPE_COOLDOWN_MS) return;
  lastPalmTime = now;
  if (direction > 0) setGalleryImage(galleryIndex + 1);
  else setGalleryImage(galleryIndex - 1);
}

function drawFrame(results) {
  if (!ctx || !video || !canvas.width) return;
  resizeCanvas();
  const w = canvas.width;
  const h = canvas.height;

  ctx.save();
  ctx.scale(-1, 1);
  ctx.translate(-w, 0);
  ctx.drawImage(video, 0, 0, w, h);
  ctx.restore();

  const landmarks = results.landmarks ?? results.multiHandLandmarks ?? [];
  handVisible = Array.isArray(landmarks) && landmarks.length > 0;

  const firstHand = Array.isArray(landmarks) && landmarks[0];
  const hasValidHand = firstHand && firstHand.length >= 21 && firstHand[PALM_IDX];
  if (handVisible && hasValidHand) {
    const palm = firstHand[PALM_IDX];
    if (typeof palm.x === "number") {
      const palmX = palm.x;
      const now = Date.now();
      if (lastPalmX !== null && now - lastPalmTime > 80) {
        const delta = palmX - lastPalmX;
        if (delta > SWIPE_THRESHOLD) onSwipe(1);
        else if (delta < -SWIPE_THRESHOLD) onSwipe(-1);
      }
      lastPalmX = palmX;
    }
    landmarks.forEach((lm, handIdx) => {
      if (lm && lm.length >= 21) drawHologram(lm, w, h, handIdx);
    });
  } else {
    lastPalmX = null;
  }

  updateHudPanel();

  if (touchpad && handVisible && firstHand && firstHand[INDEX_TIP]) {
    const now = Date.now();
    if (now >= galleryTapCooldownUntil) {
      const tip = firstHand[INDEX_TIP];
      const px = (1 - tip.x) * w;
      const py = tip.y * h;
      const wrap = document.querySelector(".wrap");
      if (wrap) {
        const wrapR = wrap.getBoundingClientRect();
        let hitItem = null;
        touchpad.querySelectorAll(".touchpad-item").forEach((el) => {
          const r = el.getBoundingClientRect();
          const ix = r.left - wrapR.left;
          const iy = r.top - wrapR.top;
          if (px >= ix && px <= ix + r.width && py >= iy && py <= iy + r.height) hitItem = el;
        });
        if (hitItem) {
          galleryTapFrames++;
          if (galleryTapFrames >= GALLERY_TAP_FRAMES) {
            const id = hitItem.getAttribute("data-panel");
            if (id && PANELS[id]?.classList.contains("open")) closeAllPanels();
            else if (id) openPanel(id);
            galleryTapCooldownUntil = now + GALLERY_TAP_COOLDOWN_MS;
            galleryTapFrames = 0;
          }
        } else {
          galleryTapFrames = 0;
        }
      }
    } else {
      galleryTapFrames = 0;
    }
  } else {
    galleryTapFrames = 0;
  }
}

function convertResults(detectionResult) {
  if (!detectionResult) return { landmarks: [] };
  const list = detectionResult.landmarks ?? detectionResult.handLandmarks ?? [];
  return { landmarks: Array.isArray(list) ? list : [] };
}

async function initMediaPipe() {
  try {
    const mod = await import("https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs");
    const HandLandmarker = mod.HandLandmarker;
    const FilesetResolver = mod.FilesetResolver;
    if (!HandLandmarker || !FilesetResolver) return false;
    const vision = await FilesetResolver.forVisionTasks(
      "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm"
    );
    handLandmarker = await HandLandmarker.createFromOptions(vision, {
      baseOptions: {
        modelAssetPath: "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task"
      },
      numHands: 2,
      runningMode: "VIDEO"
    });
    return true;
  } catch (e) {
    console.error("Cyborg MediaPipe init error:", e);
    return false;
  }
}

async function startCamera() {
  if (!navigator.mediaDevices?.getUserMedia) {
    if (loadingEl) loadingEl.textContent = "CAMERA NOT SUPPORTED";
    return;
  }
  if (!handLandmarker) {
    if (loadingEl) loadingEl.textContent = "LOADING HAND TRACKING...";
    const ok = await initMediaPipe();
    if (!ok) {
      if (loadingEl) loadingEl.textContent = "INIT FAILED";
      return;
    }
  }
  try {
    resizeCanvas();
    setGalleryImage(0);
    const stream = await navigator.mediaDevices.getUserMedia({
      video: {
        width: { ideal: 1920, min: 1280 },
        height: { ideal: 1080, min: 720 },
        frameRate: { ideal: 30 }
      }
    });
    video.srcObject = stream;
    await video.play();
    if (loadingEl) loadingEl.style.display = "none";

    let lastTime = -1;
    function onFrame() {
      if (!handLandmarker || !video.videoWidth) {
        animationId = requestAnimationFrame(onFrame);
        return;
      }
      const now = performance.now() / 1000;
      try {
        const result = handLandmarker.detectForVideo(video, now);
        const converted = convertResults(result);
        drawFrame(converted);
      } catch (_) {}
      animationId = requestAnimationFrame(onFrame);
    }
    onFrame();
  } catch (e) {
    console.error(e);
    if (loadingEl) {
      loadingEl.style.display = "";
      loadingEl.textContent = e.name === "NotAllowedError" ? "ALLOW CAMERA" : "CAMERA ERROR";
    }
  }
}

const galleryPanel = document.getElementById("galleryPanel");
const panelKakao = document.getElementById("panelKakao");
const panelMenu = document.getElementById("panelMenu");
const touchpad = document.getElementById("touchpad");
const PANELS = { gallery: galleryPanel, kakao: panelKakao, menu: panelMenu };

function openPanel(panelId) {
  const target = PANELS[panelId];
  if (!target) return;
  Object.values(PANELS).forEach((p) => { if (p) p.classList.remove("open"); });
  target.classList.add("open");
  if (panelId === "gallery" && galleryImg && !galleryImg.src) setGalleryImage(0);
  const items = touchpad ? touchpad.querySelectorAll(".touchpad-item") : [];
  items.forEach((el) => {
    el.classList.toggle("active", el.getAttribute("data-panel") === panelId);
  });
}

function closeAllPanels() {
  Object.values(PANELS).forEach((p) => { if (p) p.classList.remove("open"); });
  touchpad?.querySelectorAll(".touchpad-item").forEach((el) => el.classList.remove("active"));
}

if (touchpad) {
  touchpad.querySelectorAll(".touchpad-item").forEach((el) => {
    el.addEventListener("click", () => {
      const id = el.getAttribute("data-panel");
      if (!id) return;
      const panel = PANELS[id];
      if (panel?.classList.contains("open")) closeAllPanels();
      else openPanel(id);
    });
  });
}

if (video && canvas && ctx) {
  if (document.readyState === "complete") startCamera();
  else window.addEventListener("load", startCamera);
}
window.addEventListener("resize", resizeCanvas);
