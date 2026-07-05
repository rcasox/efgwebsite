/**
 * GEO-VECTOR TERMINAL (Stardust)
 * MediaPipe HandLandmarker: V=지구 소환/숨김 · 손 펼침 3초=크기 고정/해제
 */
console.log("[GEO-VECTOR TERMINAL] 로드됨");
const DEBUG_LOG = true;
function log(...args) {
  if (DEBUG_LOG) console.log("[Stardust]", ...args);
}

const video = document.getElementById("video");
const canvas = document.getElementById("canvas");
const handOverlay = document.getElementById("hand-overlay");
if (!video || !canvas) {
  console.error("[Stardust] video 또는 canvas를 찾을 수 없습니다. stardust.html 페이지인지 확인하세요.");
} else {
  log("DOM 요소 확인됨 (video, canvas)");
}
const ctx = canvas ? canvas.getContext("2d") : null;
const overlayCtx = handOverlay ? handOverlay.getContext("2d") : null;

let handLandmarker = null;
let animationId = null;
let lastVideoTime = -1;

// ——— 3D 지구만 ———
const EARTH = { name: "지구", nameEn: "Earth", color: 0x2244aa, size: 0.65 };
let scene3d, camera3d, renderer3d, planetMeshes = [], currentPlanetIndex = -1;
let planetNameCardEl;

// 손 간격 → 행성 크기 (양손이 멀수록 행성 커짐)
let currentPlanetScale = 1;
const PLANET_SCALE_MIN = 0.35;
const PLANET_SCALE_MAX = 2.2;
const HAND_DISTANCE_SMOOTH = 0.12;
// 손 펼친 채 3초 유지 → 그 순간 크기 고정 (다시 3초 유지 시 해제)
let earthSizeLocked = false;
let lockedPlanetScale = 1;
let spreadHoldStartTime = null;
const SIZE_LOCK_HOLD_MS = 3000;

// V자 제스처 (검지·중지 펴고 나머지 접기)
const INDEX_TIP = 8, INDEX_PIP = 6, MIDDLE_TIP = 12, MIDDLE_PIP = 10;
const RING_TIP = 16, RING_PIP = 14, PINKY_TIP = 20, PINKY_PIP = 18;
const V_HOLD_FRAMES = 8;
let vHoldCount = 0;
let vTriggeredThisSession = false;

// 지구 등장 이펙트
let earthSpawnStartTime = 0;
const EARTH_SPAWN_DURATION_MS = 520;
let earthTriggerSparkle = false;

// 지구 회전 (고정 속도)
const EARTH_ROTATION_SPEED = 0.008;

// 대한민국 위·경도 (지구본 위 실제 위치 투영용)
const KOREA_LAT = 36;
const KOREA_LON = 128;
// 지구 안 보일 때 폴백 타겟 (미사일 등)
const KOREA_X_RATIO = 0.68;
const KOREA_Y_RATIO = 0.42;

// 검지 핀 = 좌표 표시, 검지 3초 유지 = 그 위치로 미사일 발사
let coordinateImgEl = null;
let missileCanvasEl = null;
let missileImg = null;
let coordinateImg = null;
let missileCooldownUntil = 0;
const MISSILE_COOLDOWN_MS = 3200;
const INDEX_HOLD_TARGET_MS = 3000;
const INDEX_STILL_THRESHOLD = 0.035;
let indexHoldStartTime = null;
let indexHoldStartPos = null;
let customMissileTarget = null;
const MISSILE_FLIGHT_MS = 1800;
const EXPLOSION_DURATION_MS = 900;
const MISSILE_TRAIL_MAX = 42;
const BARAGE_COUNT = 6;
const BARAGE_STAGGER_MS = 120;

let coordinatePinned = false;
let bothFistHoldStart = null;
const FIST_HOLD_STOP_MS = 3000;
let earthRotationFrozen = false;
let missileLaunches = [];
let explosions = [];

// 손가락 끝 랜드마크 인덱스 (엄지, 검지, 중지, 약지, 새끼)
const FINGER_TIP_INDICES = [4, 8, 12, 16, 20];
const TRAIL_LENGTH = 32;

// 손별 꼬리 저장: [handIndex][fingerIndex][] = { x, y }
const trails = [
  Array.from({ length: 5 }, () => []),
  Array.from({ length: 5 }, () => [])
];

// 파티클 풀
const particles = [];
const MAX_PARTICLES = 380;
const SPAWN_PER_FINGER = 2;
const PARTICLE_LIFE = 90;
const PARTICLE_SPEED = 0.8;

// 손 스타일: 터미널/홀로그램 (시안·그린)
const HAND_HUES = { left: 150, right: 174 };
const HAND_SAT = 85;
const HAND_LIGHT = 72;

function resizeCanvas() {
  const wrapper = document.querySelector(".game-wrapper");
  if (!wrapper) return;
  let w = wrapper.clientWidth || 1200;
  let h = wrapper.clientHeight || 800;
  if (w <= 0) w = 1200;
  if (h <= 0) h = 800;
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  if (handOverlay && (handOverlay.width !== w || handOverlay.height !== h)) {
    handOverlay.width = w;
    handOverlay.height = h;
  }
  const mc = document.getElementById("missileCanvas");
  if (mc && (mc.width !== w || mc.height !== h)) {
    mc.width = w;
    mc.height = h;
  }
}

function landmarkToCanvas(lm, handIndex) {
  const w = canvas.width;
  const h = canvas.height;
  return {
    x: (1 - lm.x) * w,
    y: lm.y * h
  };
}

function spawnParticle(px, py, handIndex) {
  if (particles.length >= MAX_PARTICLES) return;
  const hue = HAND_HUES[handIndex === 0 ? "right" : "left"];
  const angle = Math.random() * Math.PI * 2;
  const speed = PARTICLE_SPEED * (0.4 + Math.random() * 0.8);
  particles.push({
    x: px,
    y: py,
    vx: Math.cos(angle) * speed,
    vy: -Math.abs(Math.sin(angle)) * speed - 0.3,
    life: PARTICLE_LIFE,
    maxLife: PARTICLE_LIFE,
    size: 1.5 + Math.random() * 2.5,
    hue: hue + (Math.random() - 0.5) * 25,
    sat: HAND_SAT,
    light: HAND_LIGHT
  });
}

function spawnSparkleBurst(cx, cy) {
  const count = 55;
  const life = 45;
  for (let i = 0; i < count && particles.length < MAX_PARTICLES; i++) {
    const angle = (Math.PI * 2 * i) / count + Math.random() * 0.5;
    const speed = 2.2 + Math.random() * 2.5;
    particles.push({
      x: cx + (Math.random() - 0.5) * 20,
      y: cy + (Math.random() - 0.5) * 20,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      life,
      maxLife: life,
      size: 2.5 + Math.random() * 4,
      hue: 165 + Math.random() * 25,
      sat: HAND_SAT,
      light: HAND_LIGHT
    });
  }
}

function updateParticles() {
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.x += p.vx;
    p.y += p.vy;
    p.vy += 0.008;
    p.life--;
    if (p.life <= 0) {
      particles.splice(i, 1);
    }
  }
}

function drawParticles(useCtx) {
  const c = useCtx || ctx;
  if (!c) return;
  for (const p of particles) {
    const t = 1 - p.life / p.maxLife;
    const alpha = Math.max(0, 1 - t * 1.2) * 0.88;
    const light = p.light != null ? p.light : 78;
    const sat = p.sat != null ? p.sat : 80;
    c.save();
    c.globalAlpha = alpha;
    c.shadowBlur = 10;
    c.shadowColor = `hsla(${p.hue}, ${sat}%, ${light}%, 0.85)`;
    c.fillStyle = `hsla(${p.hue}, ${sat}%, ${light}%, ${alpha})`;
    c.beginPath();
    c.arc(p.x, p.y, p.size, 0, Math.PI * 2);
    c.fill();
    c.restore();
  }
}

function pushTrail(handIdx, fingerIdx, x, y) {
  const arr = trails[handIdx][fingerIdx];
  const last = arr[arr.length - 1];
  if (last) {
    const dx = x - last.x;
    const dy = y - last.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 1) return;
    const steps = Math.min(5, Math.floor(dist / 4));
    for (let s = 1; s <= steps; s++) {
      const t = s / steps;
      arr.push({
        x: last.x + dx * t,
        y: last.y + dy * t
      });
    }
  }
  arr.push({ x, y });
  while (arr.length > TRAIL_LENGTH) arr.shift();
}

function drawTrails(useCtx) {
  const c = useCtx || ctx;
  if (!c) return;
  for (let handIdx = 0; handIdx < 2; handIdx++) {
    const hue = handIdx === 0 ? HAND_HUES.right : HAND_HUES.left;
    for (let fingerIdx = 0; fingerIdx < 5; fingerIdx++) {
      const arr = trails[handIdx][fingerIdx];
      if (arr.length < 2) continue;
      c.save();
      c.lineCap = "round";
      c.lineJoin = "round";
      for (let i = 1; i < arr.length; i++) {
        const a = arr[i - 1];
        const b = arr[i];
        const t = i / arr.length;
        const alpha = 0.5 + t * t * 0.45;
        const lw = 1 + t * 1.8;
        c.globalAlpha = alpha;
        c.strokeStyle = `hsla(${hue}, ${HAND_SAT}%, ${HAND_LIGHT}%, ${alpha})`;
        c.lineWidth = lw;
        c.shadowBlur = 6;
        c.shadowColor = `hsla(${hue}, ${HAND_SAT}%, 60%, 0.5)`;
        c.beginPath();
        c.moveTo(a.x, a.y);
        c.lineTo(b.x, b.y);
        c.stroke();
      }
      c.restore();
    }
  }
}

function drawFingerGlow(handIdx, x, y, useCtx) {
  const c = useCtx || ctx;
  if (!c) return;
  const hue = handIdx === 0 ? HAND_HUES.right : HAND_HUES.left;
  const g = c.createRadialGradient(x, y, 0, x, y, 28);
  g.addColorStop(0, `hsla(${hue}, ${HAND_SAT}%, 90%, 0.5)`);
  g.addColorStop(0.4, `hsla(${hue}, ${HAND_SAT}%, ${HAND_LIGHT}%, 0.15)`);
  g.addColorStop(1, "transparent");
  c.fillStyle = g;
  c.beginPath();
  c.arc(x, y, 28, 0, Math.PI * 2);
  c.fill();
  c.strokeStyle = `hsla(${hue}, ${HAND_SAT}%, ${HAND_LIGHT}%, 0.6)`;
  c.lineWidth = 1.2;
  c.beginPath();
  c.arc(x, y, 6, 0, Math.PI * 2);
  c.stroke();
}

const HAND_CONNECTIONS = [[0,1],[1,2],[2,3],[3,4],[0,5],[5,6],[6,7],[7,8],[0,9],[9,10],[10,11],[11,12],[0,13],[13,14],[14,15],[15,16],[0,17],[17,18],[18,19],[19,20],[5,9],[9,13],[13,17]];
function drawHandSkeleton(results, useCtx) {
  const c = useCtx || ctx;
  if (!c || !results.multiHandLandmarks) return;
  results.multiHandLandmarks.forEach((landmarks, handIdx) => {
    const isLeft = results.multiHandedness?.[handIdx]?.label === "Left";
    const hue = isLeft ? HAND_HUES.left : HAND_HUES.right;
    c.save();
    c.strokeStyle = `hsla(${hue}, ${HAND_SAT}%, ${HAND_LIGHT}%, 0.35)`;
    c.lineWidth = 1.2;
    c.lineCap = "round";
    c.lineJoin = "round";
    HAND_CONNECTIONS.forEach(([i, j]) => {
      const a = landmarks[i];
      const b = landmarks[j];
      if (!a || !b) return;
      const pa = landmarkToCanvas(a, handIdx);
      const pb = landmarkToCanvas(b, handIdx);
      c.beginPath();
      c.moveTo(pa.x, pa.y);
      c.lineTo(pb.x, pb.y);
      c.stroke();
    });
    c.restore();
  });
}

// ——— 3D 행성 씬 ———
function initPlanetScene() {
  const container = document.getElementById("planet-scene");
  if (!container || typeof THREE === "undefined") return;
  let w = container.clientWidth || 0;
  let h = container.clientHeight || 0;
  if (w <= 0 || h <= 0) {
    const wrapper = document.querySelector(".game-wrapper");
    w = wrapper ? wrapper.clientWidth : 1200;
    h = wrapper ? wrapper.clientHeight : 800;
  }
  if (w <= 0) w = 1200;
  if (h <= 0) h = 800;
  scene3d = new THREE.Scene();
  camera3d = new THREE.PerspectiveCamera(50, w / h, 0.1, 100);
  camera3d.position.set(0, 0, 4);
  scene3d.add(camera3d);
  const light = new THREE.DirectionalLight(0xffffff, 1.4);
  light.position.set(2, 2, 3);
  scene3d.add(light);
  scene3d.add(new THREE.AmbientLight(0x8888cc, 0.6));
  renderer3d = new THREE.WebGLRenderer({ alpha: true, antialias: true });
  renderer3d.setSize(w, h);
  renderer3d.setClearColor(0x000000, 0);
  renderer3d.domElement.style.position = "absolute";
  renderer3d.domElement.style.top = "0";
  renderer3d.domElement.style.left = "0";
  renderer3d.domElement.style.width = "100%";
  renderer3d.domElement.style.height = "100%";
  renderer3d.domElement.style.pointerEvents = "none";
  container.appendChild(renderer3d.domElement);
  planetMeshes = [];
  const p = EARTH;
  const geo = new THREE.SphereGeometry(p.size, 64, 64);
  const mat = new THREE.MeshPhongMaterial({
    color: 0xffffff,
    shininess: 15,
    specular: 0x222222,
    emissive: 0x112233,
    emissiveIntensity: 0.05
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.userData.planetIndex = 0;
  mesh.visible = false;
  scene3d.add(mesh);
  planetMeshes.push(mesh);

  const loader = new THREE.TextureLoader();
  const tryUrls = [
    "../image/earth.jpg",
    "../image/earth_atmos_2048.jpg",
    "https://threejs.org/examples/textures/planets/earth_atmos_2048.jpg",
    "https://cdn.jsdelivr.net/gh/mrdoob/three.js@master/examples/textures/planets/earth_atmos_2048.jpg"
  ];
  function tryLoad(i) {
    if (i >= tryUrls.length) return;
    loader.load(
      tryUrls[i],
      (texture) => {
        if (mesh.material) {
          if (typeof THREE.SRGBColorSpace !== "undefined") texture.colorSpace = THREE.SRGBColorSpace;
          else if (typeof THREE.sRGBEncoding !== "undefined") texture.encoding = THREE.sRGBEncoding;
          mesh.material.map = texture;
          mesh.material.color.setHex(0xffffff);
          log("지구 텍스처 로드 완료:", tryUrls[i]);
        }
      },
      undefined,
      () => tryLoad(i + 1)
    );
  }
  tryLoad(0);

  planetNameCardEl = document.getElementById("planetNameCard");
  resizePlanetScene();
  animatePlanetScene();
  log("3D 지구 씬 초기화 완료");
}

function showEarth() {
  if (!planetMeshes.length) return;
  const mesh = planetMeshes[0];
  mesh.visible = true;
  mesh.position.set(0, 0, 0);
  mesh.scale.setScalar(0);
  earthSpawnStartTime = Date.now();
  earthTriggerSparkle = true;
  const flashEl = document.getElementById("earth-flash");
  if (flashEl) {
    flashEl.classList.remove("flash");
    flashEl.offsetHeight;
    flashEl.classList.add("flash");
    setTimeout(() => flashEl.classList.remove("flash"), 500);
  }
  currentPlanetIndex = 0;
  if (planetNameCardEl) {
    planetNameCardEl.textContent = "EARTH";
    planetNameCardEl.classList.add("show");
    setTimeout(() => planetNameCardEl.classList.remove("show"), 2500);
  }
}

function hideEarth() {
  if (!planetMeshes.length) return;
  planetMeshes[0].visible = false;
  currentPlanetIndex = -1;
  earthSizeLocked = false;
  spreadHoldStartTime = null;
  coordinatePinned = false;
  earthRotationFrozen = false;
  bothFistHoldStart = null;
}

function showSizeLockFeedback(locked) {
  const el = document.getElementById("size-lock-feedback");
  if (!el) return;
  el.textContent = locked ? "SIZE LOCK: ENGAGED" : "SIZE LOCK: RELEASED";
  el.classList.add("show");
  clearTimeout(showSizeLockFeedback._tid);
  showSizeLockFeedback._tid = setTimeout(() => el.classList.remove("show"), 2200);
}

function isVShape(landmarks) {
  if (!landmarks || landmarks.length < 21) return false;
  const indexExtended = landmarks[INDEX_TIP].y < landmarks[INDEX_PIP].y;
  const middleExtended = landmarks[MIDDLE_TIP].y < landmarks[MIDDLE_PIP].y;
  const ringClosed = landmarks[RING_TIP].y >= landmarks[RING_PIP].y - 0.02;
  const pinkyClosed = landmarks[PINKY_TIP].y >= landmarks[PINKY_PIP].y - 0.02;
  return indexExtended && middleExtended && ringClosed && pinkyClosed;
}

function isHandSpread(landmarks) {
  if (!landmarks || landmarks.length < 21) return false;
  const indexExtended = landmarks[INDEX_TIP].y < landmarks[INDEX_PIP].y;
  const middleExtended = landmarks[MIDDLE_TIP].y < landmarks[MIDDLE_PIP].y;
  const ringExtended = landmarks[RING_TIP].y < landmarks[RING_PIP].y;
  const pinkyExtended = landmarks[PINKY_TIP].y < landmarks[PINKY_PIP].y;
  return indexExtended && middleExtended && ringExtended && pinkyExtended;
}

function isHandFist(landmarks) {
  if (!landmarks || landmarks.length < 21) return false;
  const indexClosed = landmarks[INDEX_TIP].y >= landmarks[INDEX_PIP].y - 0.02;
  const middleClosed = landmarks[MIDDLE_TIP].y >= landmarks[MIDDLE_PIP].y - 0.02;
  const ringClosed = landmarks[RING_TIP].y >= landmarks[RING_PIP].y - 0.02;
  const pinkyClosed = landmarks[PINKY_TIP].y >= landmarks[PINKY_PIP].y - 0.02;
  return indexClosed && middleClosed && ringClosed && pinkyClosed;
}

function isIndexOnly(landmarks) {
  if (!landmarks || landmarks.length < 21) return false;
  const indexExtended = landmarks[INDEX_TIP].y < landmarks[INDEX_PIP].y;
  const middleClosed = landmarks[MIDDLE_TIP].y >= landmarks[MIDDLE_PIP].y - 0.02;
  const ringClosed = landmarks[RING_TIP].y >= landmarks[RING_PIP].y - 0.02;
  const pinkyClosed = landmarks[PINKY_TIP].y >= landmarks[PINKY_PIP].y - 0.02;
  return indexExtended && middleClosed && ringClosed && pinkyClosed;
}

/** 지구본 위 대한민국 위치를 화면 좌표로 투영. 보이면 { x, y }, 안 보이면 null 또는 폴백 */
function getKoreaPosition(w, h) {
  if (typeof THREE === "undefined" || !planetMeshes?.length || !camera3d) {
    return { x: w * KOREA_X_RATIO, y: h * KOREA_Y_RATIO };
  }
  const mesh = planetMeshes[0];
  if (!mesh || !mesh.visible) {
    return { x: w * KOREA_X_RATIO, y: h * KOREA_Y_RATIO };
  }
  const R = EARTH.size * (mesh.scale.x || 1);
  const latRad = (KOREA_LAT * Math.PI) / 180;
  const lonRad = (KOREA_LON * Math.PI) / 180;
  const x = R * Math.cos(latRad) * Math.cos(lonRad);
  const y = R * Math.sin(latRad);
  const z = R * Math.cos(latRad) * Math.sin(lonRad);
  const local = new THREE.Vector3(x, y, z);
  const world = local.clone().applyMatrix4(mesh.matrixWorld);
  const viewDir = new THREE.Vector3().subVectors(camera3d.position, world).normalize();
  const normal = world.clone().normalize();
  if (viewDir.dot(normal) <= 0) {
    return null;
  }
  const ndc = world.clone().project(camera3d);
  if (ndc.z < -1 || ndc.z > 1) return null;
  const container = document.getElementById("planet-scene");
  const rect = container ? container.getBoundingClientRect() : null;
  const sx = rect ? rect.left + (ndc.x + 1) * 0.5 * rect.width : (ndc.x + 1) * 0.5 * w;
  const sy = rect ? rect.top + (1 - ndc.y) * 0.5 * rect.height : (1 - ndc.y) * 0.5 * h;
  const wrapper = document.querySelector(".game-wrapper");
  const wr = wrapper ? wrapper.getBoundingClientRect() : null;
  if (wr && rect) {
    return { x: sx - wr.left, y: sy - wr.top };
  }
  return { x: (ndc.x + 1) * 0.5 * w, y: (1 - ndc.y) * 0.5 * h };
}

function getKoreaPositionForMissile(w, h) {
  const k = getKoreaPosition(w, h);
  if (k) return k;
  return { x: w * KOREA_X_RATIO, y: h * KOREA_Y_RATIO };
}

function ensureMissileElements() {
  if (!coordinateImgEl) coordinateImgEl = document.getElementById("coordinateImg");
  if (!missileCanvasEl) {
    missileCanvasEl = document.getElementById("missileCanvas");
    if (missileCanvasEl && !missileImg) {
      missileImg = new Image();
      missileImg.src = "../image/미사일.png";
      missileImg.onerror = () => { missileImg = null; };
    }
    if (coordinateImgEl && !coordinateImg) {
      coordinateImg = new Image();
      coordinateImg.src = "../image/좌표.png";
      coordinateImg.onerror = () => { coordinateImg = null; };
    }
  }
}

function drawCoordinateFallback(ctx, cx, cy) {
  if (!ctx) return;
  const r = 24;
  ctx.strokeStyle = "rgba(0, 229, 204, 0.95)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx - r - 6, cy);
  ctx.lineTo(cx + r + 6, cy);
  ctx.moveTo(cx, cy - r - 6);
  ctx.lineTo(cx, cy + r + 6);
  ctx.stroke();
}

function drawMissileSprite(ctx, x, y, angle, useImg, scale) {
  const s = typeof scale === "number" && scale > 0 ? scale : 1;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.scale(s, s);

  const bw = 22;
  const bh = 14;
  const glowLen = 28;

  ctx.globalCompositeOperation = "lighter";
  const g = ctx.createRadialGradient(-glowLen * 0.6, 0, 0, -glowLen * 0.6, 0, glowLen);
  g.addColorStop(0, "rgba(255, 180, 80, 0.85)");
  g.addColorStop(0.25, "rgba(255, 120, 40, 0.5)");
  g.addColorStop(0.5, "rgba(200, 80, 20, 0.2)");
  g.addColorStop(1, "transparent");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(-glowLen * 0.5, 0, glowLen, glowLen * 0.4, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.globalCompositeOperation = "source-over";
  ctx.shadowColor = "rgba(0, 229, 204, 0.6)";
  ctx.shadowBlur = 12;
  if (useImg && missileImg && missileImg.complete && missileImg.naturalWidth) {
    ctx.drawImage(missileImg, -bw, -bh, bw * 2, bh * 2);
  } else {
    ctx.fillStyle = "rgba(220, 235, 255, 0.98)";
    ctx.strokeStyle = "rgba(0, 229, 204, 0.95)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(bw * 0.6, 0);
    ctx.lineTo(-bw * 0.5, -bh * 0.5);
    ctx.lineTo(-bw * 0.35, 0);
    ctx.lineTo(-bw * 0.5, bh * 0.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  ctx.shadowBlur = 0;
  ctx.restore();
}

function drawSingleExplosion(mctx, ex, now) {
  const elapsed = now - ex.startTime;
  if (elapsed >= ex.duration) return false;
  const t = elapsed / ex.duration;
  const radius = ex.radius * (0.2 + t * 1.1);
  const alpha = (1 - t) * 0.95;
  const grad = mctx.createRadialGradient(ex.x, ex.y, 0, ex.x, ex.y, radius);
  grad.addColorStop(0, `rgba(255, 220, 100, ${alpha})`);
  grad.addColorStop(0.35, `rgba(255, 140, 40, ${alpha * 0.8})`);
  grad.addColorStop(0.7, `rgba(120, 50, 20, ${alpha * 0.4})`);
  grad.addColorStop(1, "transparent");
  mctx.fillStyle = grad;
  mctx.fillRect(ex.x - radius - 30, ex.y - radius - 30, (radius + 30) * 2, (radius + 30) * 2);
  const particles = ex.isMain ? 24 : 14;
  for (let i = 0; i < particles; i++) {
    const a = (i / particles) * Math.PI * 2 + t * 4;
    const r = radius * (0.2 + Math.random() * 0.8);
    const size = ex.isMain ? 2.5 + Math.random() * 2 : 1.5 + Math.random();
    mctx.fillStyle = `rgba(255, 180, 60, ${alpha * 0.9})`;
    mctx.beginPath();
    mctx.arc(ex.x + Math.cos(a) * r, ex.y + Math.sin(a) * r, size, 0, Math.PI * 2);
    mctx.fill();
  }
  return true;
}

function updateMissileAndExplosion(w, h) {
  if (!missileCanvasEl || w <= 0 || h <= 0) return;
  ensureMissileElements();
  const mctx = missileCanvasEl.getContext("2d");
  if (!mctx) return;
  mctx.clearRect(0, 0, w, h);
  const now = Date.now();
  const end = customMissileTarget || getKoreaPositionForMissile(w, h);

  for (let i = missileLaunches.length - 1; i >= 0; i--) {
    const m = missileLaunches[i];
    const flightElapsed = now - m.startTime;
    if (flightElapsed < 0) continue;
    if (flightElapsed >= MISSILE_FLIGHT_MS) {
      const impactX = end.x;
      const impactY = end.y;
      const isFirstImpact = explosions.length === 0;
      explosions.push({
        startTime: now,
        x: impactX,
        y: impactY,
        duration: EXPLOSION_DURATION_MS,
        radius: 55 + Math.random() * 25,
        isMain: isFirstImpact
      });
      if (isFirstImpact) {
        const flashEl = document.getElementById("earth-flash");
        if (flashEl) {
          flashEl.classList.remove("flash");
          flashEl.offsetHeight;
          flashEl.classList.add("flash");
          setTimeout(() => flashEl.classList.remove("flash"), 350);
        }
      }
      if (explosions.length === 1) {
        for (let j = 0; j < 3; j++) {
          const delay = 80 + j * 100;
          const ox = (Math.random() - 0.5) * 70;
          const oy = (Math.random() - 0.5) * 70;
          explosions.push({
            startTime: now + delay,
            x: impactX + ox,
            y: impactY + oy,
            duration: 650,
            radius: 35 + Math.random() * 20,
            isMain: false
          });
        }
      }
      missileLaunches.splice(i, 1);
      if (missileLaunches.length === 0) customMissileTarget = null;
      continue;
    }
    const t = flightElapsed / MISSILE_FLIGHT_MS;
    const ease = 1 - Math.pow(1 - t, 1.4);
    const ct = 1 - ease;
    const mx = ct * ct * m.startX + 2 * ct * ease * (m.ctrlX != null ? m.ctrlX : (m.startX + end.x) * 0.5) + ease * ease * end.x;
    const my = ct * ct * m.startY + 2 * ct * ease * (m.ctrlY != null ? m.ctrlY : (m.startY + end.y) * 0.5) + ease * ease * end.y;
    const dx = 2 * (1 - ease) * ((m.ctrlX != null ? m.ctrlX : (m.startX + end.x) * 0.5) - m.startX) + 2 * ease * (end.x - (m.ctrlX != null ? m.ctrlX : (m.startX + end.x) * 0.5));
    const dy = 2 * (1 - ease) * ((m.ctrlY != null ? m.ctrlY : (m.startY + end.y) * 0.5) - m.startY) + 2 * ease * (end.y - (m.ctrlY != null ? m.ctrlY : (m.startY + end.y) * 0.5));
    const angle = Math.atan2(dy, dx);
    m.trail.push({ x: mx, y: my });
    if (m.trail.length > MISSILE_TRAIL_MAX) m.trail.shift();
    if (m.trail.length >= 2) {
      mctx.lineCap = "round";
      mctx.lineJoin = "round";
      const trailLen = m.trail.length;
      for (let layer = 0; layer < 3; layer++) {
        const widthMul = layer === 0 ? 1.8 : layer === 1 ? 1.2 : 0.5;
        const alphaMul = layer === 0 ? 0.25 : layer === 1 ? 0.5 : 0.85;
        for (let j = 1; j < trailLen; j++) {
          const p0 = m.trail[j - 1];
          const p1 = m.trail[j];
          const trailT = j / trailLen;
          const alpha = (0.15 + trailT * 0.7) * alphaMul;
          const lw = (4 + trailT * 14) * widthMul;
          if (layer === 0) {
            mctx.strokeStyle = `rgba(80, 100, 140, ${alpha})`;
          } else if (layer === 1) {
            mctx.strokeStyle = `rgba(180, 220, 255, ${alpha})`;
          } else {
            mctx.strokeStyle = `rgba(255, 245, 220, ${alpha})`;
          }
          mctx.lineWidth = lw;
          mctx.beginPath();
          mctx.moveTo(p0.x, p0.y);
          mctx.lineTo(p1.x, p1.y);
          mctx.stroke();
        }
      }
    }
    drawMissileSprite(mctx, mx, my, angle, true, m.scale);
  }

  for (let i = explosions.length - 1; i >= 0; i--) {
    if (!drawSingleExplosion(mctx, explosions[i], now)) {
      explosions.splice(i, 1);
    }
  }
}

function getEarthSpawnScale(elapsedMs) {
  const t = Math.min(1, elapsedMs / EARTH_SPAWN_DURATION_MS);
  if (t < 0.2) return (t / 0.2) * 0.28;
  if (t < 0.5) return 0.28 + ((t - 0.2) / 0.3) * 0.95;
  if (t < 0.75) return 1.23 + ((t - 0.5) / 0.25) * 0.12;
  return 1.35 - ((t - 0.75) / 0.25) * 0.35;
}

function animatePlanetScene() {
  if (!renderer3d || !scene3d || !camera3d) return;
  requestAnimationFrame(animatePlanetScene);
  const baseScale = Math.max(PLANET_SCALE_MIN, Math.min(PLANET_SCALE_MAX, currentPlanetScale));
  const mesh = planetMeshes[0];
  if (mesh && mesh.visible) {
    if (earthSpawnStartTime > 0) {
      const elapsed = Date.now() - earthSpawnStartTime;
      if (elapsed >= EARTH_SPAWN_DURATION_MS) {
        earthSpawnStartTime = 0;
        mesh.scale.setScalar(baseScale);
      } else {
        const spawnScale = getEarthSpawnScale(elapsed);
        mesh.scale.setScalar(spawnScale * baseScale);
      }
    } else {
      mesh.scale.setScalar(baseScale);
    }
    if (!earthRotationFrozen) mesh.rotation.y += EARTH_ROTATION_SPEED;
  }
  renderer3d.render(scene3d, camera3d);
}

function resizePlanetScene() {
  const container = document.getElementById("planet-scene");
  if (!renderer3d || !container) return;
  const w = container.clientWidth;
  const h = container.clientHeight;
  if (w && h) {
    renderer3d.setSize(w, h);
    camera3d.aspect = w / h;
    camera3d.updateProjectionMatrix();
  }
}

function drawFrame(results) {
  if (!ctx || !video) return;
  resizeCanvas();
  const w = canvas.width;
  const h = canvas.height;
  if (video.readyState < 2) return;

  if (earthTriggerSparkle) {
    spawnSparkleBurst(w / 2, h / 2);
    earthTriggerSparkle = false;
  }

  ctx.save();
  ctx.scale(-1, 1);
  ctx.translate(-w, 0);
  ctx.drawImage(video, 0, 0, w, h);
  ctx.restore();

  const fingerGlowPoints = [];
  ensureMissileElements();

  let anyV = false;
  let anySpread = false;
  let anyIndexOnly = false;
  let bothFist = false;
  if (results.multiHandLandmarks) {
    if (results.multiHandLandmarks.length === 0) {
      for (let hi = 0; hi < 2; hi++) for (let fi = 0; fi < 5; fi++) trails[hi][fi].length = 0;
      particles.length = 0;
    }
    if (results.multiHandLandmarks.length >= 2) {
      const leftFist = results.multiHandedness?.some((h, i) => h?.label === "Left" && isHandFist(results.multiHandLandmarks[i]));
      const rightFist = results.multiHandedness?.some((h, i) => h?.label === "Right" && isHandFist(results.multiHandLandmarks[i]));
      bothFist = leftFist && rightFist;
    }
    results.multiHandLandmarks.forEach((landmarks) => {
      if (isHandSpread(landmarks)) anySpread = true;
      if (isIndexOnly(landmarks)) anyIndexOnly = true;
    });
    if (results.multiHandLandmarks.length >= 2 && currentPlanetIndex >= 0 && !earthSizeLocked) {
      const PALM_CENTER = 9;
      const a = results.multiHandLandmarks[0][PALM_CENTER];
      const b = results.multiHandLandmarks[1][PALM_CENTER];
      if (a && b) {
        const dx = a.x - b.x;
        const dy = a.y - b.y;
        const dist = Math.hypot(dx, dy);
        const normalizedDist = Math.min(1, Math.max(0, (dist - 0.08) / 0.6));
        const targetScale = PLANET_SCALE_MIN + normalizedDist * (PLANET_SCALE_MAX - PLANET_SCALE_MIN);
        currentPlanetScale += (targetScale - currentPlanetScale) * HAND_DISTANCE_SMOOTH;
      }
    } else if (!earthSizeLocked) {
      const targetScale = 1;
      currentPlanetScale += (targetScale - currentPlanetScale) * HAND_DISTANCE_SMOOTH;
    }
    if (currentPlanetIndex >= 0 && anySpread) {
      const now = Date.now();
      if (spreadHoldStartTime === null) spreadHoldStartTime = now;
      else if (now - spreadHoldStartTime >= SIZE_LOCK_HOLD_MS) {
        earthSizeLocked = !earthSizeLocked;
        if (earthSizeLocked) {
          lockedPlanetScale = currentPlanetScale;
          showSizeLockFeedback(true);
        } else showSizeLockFeedback(false);
        spreadHoldStartTime = null;
      }
    } else spreadHoldStartTime = null;
    results.multiHandLandmarks.forEach((landmarks, handIdx) => {
      if (isVShape(landmarks)) anyV = true;
      const isLeft = results.multiHandedness?.[handIdx]?.label === "Left";
      const trailHandIdx = isLeft ? 1 : 0;
      FINGER_TIP_INDICES.forEach((lmIdx, fingerIdx) => {
        const lm = landmarks[lmIdx];
        if (!lm) return;
        const { x, y } = landmarkToCanvas(lm, handIdx);
        pushTrail(trailHandIdx, fingerIdx, x, y);
        for (let s = 0; s < SPAWN_PER_FINGER; s++) spawnParticle(x, y, trailHandIdx);
        fingerGlowPoints.push({ trailHandIdx, x, y });
      });
    });
  } else {
    spreadHoldStartTime = null;
    bothFistHoldStart = null;
    for (let hi = 0; hi < 2; hi++) for (let fi = 0; fi < 5; fi++) trails[hi][fi].length = 0;
    particles.length = 0;
  }
  if (currentPlanetIndex >= 0 && bothFist) {
    const now = Date.now();
    if (bothFistHoldStart === null) bothFistHoldStart = now;
    else if (now - bothFistHoldStart >= FIST_HOLD_STOP_MS) {
      earthRotationFrozen = !earthRotationFrozen;
      bothFistHoldStart = null;
      const fb = document.getElementById("size-lock-feedback");
      if (fb) {
        fb.textContent = earthRotationFrozen ? "GLOBE: FROZEN" : "GLOBE: ROTATING";
        fb.classList.add("show");
        setTimeout(() => fb.classList.remove("show"), 2200);
      }
    }
  } else {
    bothFistHoldStart = null;
  }
  if (earthSizeLocked) currentPlanetScale = lockedPlanetScale;

  const now = Date.now();
  const koreaScreen = currentPlanetIndex >= 0 ? getKoreaPosition(w, h) : null;
  let indexTipCanvas = null;
  if (anyIndexOnly && results.multiHandLandmarks) {
    for (let i = 0; i < results.multiHandLandmarks.length; i++) {
      if (isIndexOnly(results.multiHandLandmarks[i])) {
        const tip = results.multiHandLandmarks[i][8];
        if (tip && typeof tip.x === "number") {
          indexTipCanvas = { x: (1 - tip.x) * w, y: tip.y * h };
          break;
        }
      }
    }
  }
  if (currentPlanetIndex >= 0 && anyIndexOnly && koreaScreen != null) coordinatePinned = true;
  if (currentPlanetIndex >= 0 && anyIndexOnly && indexTipCanvas) {
    const nx = 1 - indexTipCanvas.x / w;
    const ny = indexTipCanvas.y / h;
    if (indexHoldStartPos == null) {
      indexHoldStartTime = now;
      indexHoldStartPos = { x: nx, y: ny };
    } else {
      const dist = Math.hypot(nx - indexHoldStartPos.x, ny - indexHoldStartPos.y);
      if (dist > INDEX_STILL_THRESHOLD) {
        indexHoldStartTime = now;
        indexHoldStartPos = { x: nx, y: ny };
      } else if (now - indexHoldStartTime >= INDEX_HOLD_TARGET_MS && missileLaunches.length === 0 && explosions.length === 0 && now >= missileCooldownUntil) {
        customMissileTarget = { x: indexTipCanvas.x, y: indexTipCanvas.y };
        const tx = indexTipCanvas.x;
        const ty = indexTipCanvas.y;
        const margin = 40;
        const edges = [
          () => ({ x: margin + Math.random() * (w - 2 * margin), y: -margin }),
          () => ({ x: w + margin, y: margin + Math.random() * (h - 2 * margin) }),
          () => ({ x: margin + Math.random() * (w - 2 * margin), y: h + margin }),
          () => ({ x: -margin, y: margin + Math.random() * (h - 2 * margin) }),
          () => ({ x: margin + Math.random() * (w * 0.3), y: margin + Math.random() * (h * 0.3) }),
          () => ({ x: w - margin - Math.random() * (w * 0.3), y: margin + Math.random() * (h * 0.3) }),
          () => ({ x: w - margin - Math.random() * (w * 0.3), y: h - margin - Math.random() * (h * 0.3) }),
          () => ({ x: margin + Math.random() * (w * 0.3), y: h - margin - Math.random() * (h * 0.3) })
        ];
        for (let i = 0; i < BARAGE_COUNT; i++) {
          const start = edges[i % edges.length]();
          const midX = (start.x + tx) * 0.5 + (Math.random() - 0.5) * (w * 0.4);
          const midY = (start.y + ty) * 0.5 + (Math.random() - 0.5) * (h * 0.4);
          missileLaunches.push({
            startTime: now + i * BARAGE_STAGGER_MS,
            trail: [],
            startX: start.x,
            startY: start.y,
            ctrlX: midX,
            ctrlY: midY,
            scale: 0.88 + Math.random() * 0.28
          });
        }
        missileCooldownUntil = now + MISSILE_COOLDOWN_MS;
        indexHoldStartTime = null;
        indexHoldStartPos = null;
      }
    }
  } else {
    indexHoldStartTime = null;
    indexHoldStartPos = null;
  }
  const coordinateVisible = (customMissileTarget != null) || (currentPlanetIndex >= 0 && koreaScreen != null && coordinatePinned);
  const coordinatePos = customMissileTarget || (koreaScreen != null ? koreaScreen : null);
  if (coordinateImgEl) {
    if (coordinateVisible && coordinatePos) {
      coordinateImgEl.classList.add("show");
      coordinateImgEl.style.left = coordinatePos.x + "px";
      coordinateImgEl.style.top = coordinatePos.y + "px";
      coordinateImgEl.style.right = "auto";
      coordinateImgEl.style.bottom = "auto";
    } else {
      coordinateImgEl.classList.remove("show");
    }
  }

  updateMissileAndExplosion(w, h);

  if (anyV) {
    vHoldCount++;
    if (vHoldCount >= V_HOLD_FRAMES && !vTriggeredThisSession) {
      vTriggeredThisSession = true;
      if (currentPlanetIndex < 0) {
        showEarth();
        log("V 자세 → 지구 표시");
      } else {
        hideEarth();
        log("V 자세 → 지구 숨김");
      }
    }
  } else {
    vHoldCount = 0;
    vTriggeredThisSession = false;
  }

  updateParticles();

  if (overlayCtx) {
    overlayCtx.clearRect(0, 0, w, h);
    drawHandSkeleton(results, overlayCtx);
    drawTrails(overlayCtx);
    drawParticles(overlayCtx);
    fingerGlowPoints.forEach(({ trailHandIdx, x, y }) => drawFingerGlow(trailHandIdx, x, y, overlayCtx));
    if (coordinateVisible && coordinatePos) {
      if (!coordinateImg || !coordinateImg.complete || !coordinateImg.naturalWidth) {
        drawCoordinateFallback(overlayCtx, coordinatePos.x, coordinatePos.y);
      }
    }
  } else {
    drawHandSkeleton(results);
    drawTrails();
    drawParticles();
    fingerGlowPoints.forEach(({ trailHandIdx, x, y }) => drawFingerGlow(trailHandIdx, x, y));
  }
}

async function initializeMediaPipe() {
  try {
    log("MediaPipe tasks-vision HandLandmarker 로드 중...");
    const mod = await import("https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs");
    const HandLandmarker = mod.HandLandmarker;
    const FilesetResolver = mod.FilesetResolver;
    if (!HandLandmarker || !FilesetResolver) {
      console.error("MediaPipe 모듈에서 HandLandmarker/FilesetResolver를 찾을 수 없습니다.", mod);
      return false;
    }
    const wasmUrl = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm";
    const vision = await FilesetResolver.forVisionTasks(wasmUrl);
    handLandmarker = await HandLandmarker.createFromOptions(vision, {
      baseOptions: {
        modelAssetPath: "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task"
      },
      numHands: 2,
      runningMode: "VIDEO"
    });
    log("MediaPipe HandLandmarker 초기화 완료");
    return true;
  } catch (e) {
    console.error("MediaPipe 초기화 실패:", e);
    if (e && e.name === "ReferenceError" && e.message && e.message.includes("Hands")) {
      console.error("[Stardust] 브라우저 캐시 때문일 수 있습니다. Ctrl+Shift+R(강력 새로고침) 후 다시 시도하세요.");
    }
    return false;
  }
}

function convertResults(detectionResult) {
  if (!detectionResult || !detectionResult.landmarks) {
    return { multiHandLandmarks: [], multiHandedness: [] };
  }
  const multiHandLandmarks = detectionResult.landmarks;
  const rawHandedness = detectionResult.handedness || [];
  const multiHandedness = multiHandLandmarks.map((_, i) => {
    const h = rawHandedness[i];
    const label = (h && Array.isArray(h) && h[0] && h[0].categoryName) ? h[0].categoryName : (h && h.categoryName) ? h.categoryName : "Right";
    return { label };
  });
  return { multiHandLandmarks, multiHandedness };
}

function showError(msg) {
  const el = document.createElement("div");
  el.className = "error";
  el.textContent = msg;
  document.querySelector(".game-wrapper").appendChild(el);
}

async function startCamera() {
  log("startCamera 호출");
  if (!navigator.mediaDevices?.getUserMedia) {
    showError("이 브라우저는 카메라를 지원하지 않습니다.");
    return;
  }
  if (!handLandmarker) {
    const ok = await initializeMediaPipe();
    if (!ok) {
      showError("손 인식 초기화에 실패했습니다.");
      return;
    }
  }
  try {
    resizeCanvas();
    log("카메라 시작 시도, 크기:", canvas.width, "x", canvas.height);
    const stream = await navigator.mediaDevices.getUserMedia({
      video: {
        width: { ideal: 1920 },
        height: { ideal: 1080 },
        frameRate: { ideal: 30 }
      }
    });
    video.srcObject = stream;
    await video.play();
    log("카메라 시작 완료");
    lastVideoTime = -1;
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
      } catch (e) {
        if (DEBUG_LOG && e.message && !e.message.includes("timestamp")) console.warn("[Stardust] detectForVideo:", e.message);
      }
      animationId = requestAnimationFrame(onFrame);
    }
    onFrame();
  } catch (e) {
    console.error(e);
    if (e.name === "NotAllowedError")
      showError("카메라 권한을 허용해 주세요.");
    else if (e.name === "NotFoundError")
      showError("카메라를 찾을 수 없습니다.");
    else showError("카메라 오류: " + (e.message || "알 수 없음"));
  }
}

function boot() {
  log("boot() 실행");
  startCamera();
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => {
      log("DOMContentLoaded → initPlanetScene");
      initPlanetScene();
    });
  } else {
    setTimeout(() => {
      log("setTimeout → initPlanetScene");
      initPlanetScene();
    }, 100);
  }
}
window.addEventListener("resize", () => {
  resizeCanvas();
  if (typeof resizePlanetScene === "function") resizePlanetScene();
});
if (!video || !canvas || !ctx) {
  console.warn("[Stardust] video/canvas 없음 → boot 생략 (stardust.html에서 열어주세요)");
} else if (document.readyState === "complete") {
  log("readyState complete → boot() 호출");
  boot();
} else {
  log("readyState:", document.readyState, "→ load 이벤트 대기");
  window.addEventListener("load", () => {
    log("load 이벤트 → boot() 호출");
    boot();
  });
}
