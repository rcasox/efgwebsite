// DOM 요소들
const video = document.getElementById("video");
const canvas = document.getElementById("canvas");
const ctx = canvas.getContext("2d");

const W = 1200;
const H = 800;
canvas.width = W;
canvas.height = H;

// MediaPipe 변수
let hands = null;
let camera = null;

const HAND_CONNECTIONS = [[0,1],[1,2],[2,3],[3,4],[0,5],[5,6],[6,7],[7,8],[0,9],[9,10],[10,11],[11,12],[0,13],[13,14],[14,15],[15,16],[0,17],[17,18],[18,19],[19,20],[5,9],[9,13],[13,17]];

// 입자 (개수 많을수록 손이 더 촘촘·3D처럼 보임)
const PARTICLE_COUNT = 200;
const PARTICLE_RADIUS = 3.2;
// 손 모양일 때만 HAND_CONNECTIONS로 연결, 흩어졌을 때는 거리 기준
const CONNECT_DISTANCE = 52;   // 손 없을 때(기존 입자) 연결 거리
const HAND_LANDMARK_COUNT = 21;
const HAND_FOLLOW_LERP = 0.26;
const HAND_Z_SCALE = 680;      // z 스케일 ↑ = 앞뒤 차이 커져 3D감
const PERSPECTIVE_STRENGTH = 0.42; // 뒤쪽 입자를 중앙으로 당겨 원근감 (0=없음, 클수록 3D)
const RETURN_STRENGTH = 0.72;
const RETURN_CAP = 16;
const OPEN_HAND_THRESHOLD = 0.22; // 이하면 손 완전히 핀 상태 → 입자 흩어짐, 이상이면 손 모양 따라감

let particles = [];

function initParticles() {
    particles = [];
    for (let i = 0; i < PARTICLE_COUNT; i++) {
        const ix = Math.random() * W;
        const iy = Math.random() * H;
        particles.push({
            x: ix,
            y: iy,
            vx: 0,
            vy: 0,
            initX: ix,
            initY: iy,
            handLandmarkIndex: i % HAND_LANDMARK_COUNT,
            offsetX: (Math.random() - 0.5) * 10,
            offsetY: (Math.random() - 0.5) * 10,
            z: 0
        });
    }
}
initParticles();

// 주먹 정도 0(완전 펼침) ~ 1(완전 쥠)
function getHandClosedness(landmarks) {
    if (!landmarks || landmarks.length < 21) return 0;
    const palm = landmarks[9];
    const tips = [4, 8, 12, 16, 20];
    let sum = 0;
    for (const i of tips) {
        const t = landmarks[i];
        sum += Math.hypot(t.x - palm.x, t.y - palm.y);
    }
    const avgDist = sum / tips.length;
    if (avgDist <= 0.06) return 1;
    if (avgDist >= 0.2) return 0;
    return 1 - (avgDist - 0.06) / (0.2 - 0.06);
}

// 손 랜드마크 21개를 캔버스 좌표 + 깊이로 변환
function landmarksToCanvas(landmarks) {
    if (!landmarks || landmarks.length < HAND_LANDMARK_COUNT) return null;
    return landmarks.slice(0, HAND_LANDMARK_COUNT).map(lm => ({
        x: (1 - lm.x) * W,
        y: lm.y * H,
        z: (lm.z != null ? lm.z : 0) * HAND_Z_SCALE
    }));
}

function updateParticles(handLandmarksCanvas) {
    if (!handLandmarksCanvas) {
        for (const p of particles) {
            const dx = p.initX - p.x;
            const dy = p.initY - p.y;
            const dist = Math.hypot(dx, dy) || 0.001;
            const f = RETURN_STRENGTH * (1 + 180 / dist);
            const ax = (dx / dist) * Math.min(f, RETURN_CAP);
            const ay = (dy / dist) * Math.min(f, RETURN_CAP);
            p.vx += ax;
            p.vy += ay;
            p.vx *= 0.78;
            p.vy *= 0.78;
            p.x += p.vx;
            p.y += p.vy;
            p.z = 0;
            if (p.x < 0 || p.x > W) { p.x = Math.max(0, Math.min(W, p.x)); p.vx *= -0.4; }
            if (p.y < 0 || p.y > H) { p.y = Math.max(0, Math.min(H, p.y)); p.vy *= -0.4; }
        }
        return;
    }
    const pts = handLandmarksCanvas;
    let cx = 0, cy = 0;
    for (let k = 0; k < pts.length; k++) {
        cx += pts[k].x;
        cy += pts[k].y;
    }
    cx /= pts.length;
    cy /= pts.length;
    const shiftX = W / 2 - cx;
    const shiftY = H / 2 - cy;
    for (const p of particles) {
        const i = p.handLandmarkIndex;
        if (i >= pts.length) continue;
        const t = pts[i];
        const tx = t.x + p.offsetX + shiftX;
        const ty = t.y + p.offsetY + shiftY;
        const tz = t.z;
        p.x += (tx - p.x) * HAND_FOLLOW_LERP;
        p.y += (ty - p.y) * HAND_FOLLOW_LERP;
        p.z = tz;
        p.vx = 0;
        p.vy = 0;
    }
}

// MediaPipe 초기화
async function initializeMediaPipe() {
    try {
        console.log('MediaPipe 초기화 시작...');

        hands = new Hands({
            locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/hands@0.4.1646424915/${file}`,
        });

        hands.setOptions({
            maxNumHands: 2,
            modelComplexity: 1,
            minDetectionConfidence: 0.7,
            minTrackingConfidence: 0.7,
        });

        hands.onResults((results) => {
            ctx.save();
            ctx.clearRect(0, 0, W, H);

            // 오른손 우선 (왼쪽 상단 파티클 뷰용)
            let hand = null;
            if (results.multiHandLandmarks && results.multiHandLandmarks.length > 0) {
                if (results.multiHandedness && results.multiHandedness.length > 0) {
                    const rightIdx = results.multiHandedness.findIndex(h => h.label === "Right");
                    hand = results.multiHandLandmarks[rightIdx >= 0 ? rightIdx : 0];
                } else {
                    hand = results.multiHandLandmarks[0];
                }
            }
            const closedness = hand ? getHandClosedness(hand) : 0;
            if (typeof window.updateParticleHand === "function") {
                window.updateParticleHand(hand ? hand.slice(0, 21) : null, closedness);
            }

            const handFullyOpen = closedness <= OPEN_HAND_THRESHOLD;
            const handLandmarksCanvas = hand && !handFullyOpen ? landmarksToCanvas(hand) : null;
            updateParticles(handLandmarksCanvas);

            const Z_MIN = -70;
            const Z_MAX = 70;
            const sorted = [...particles].sort((a, b) => a.z - b.z);
            const centerX = W / 2;
            const centerY = H / 2;
            function toScreen(px, py, pz) {
                const d = Math.max(0, Math.min(1, (pz - Z_MIN) / (Z_MAX - Z_MIN)));
                const scale = 1 - PERSPECTIVE_STRENGTH * (1 - d);
                return { x: centerX + (px - centerX) * scale, y: centerY + (py - centerY) * scale, depth: d };
            }

            // 1) 연결선: 손 모양일 때만 뼈대 기준, 아니면 거리 기준 (기존 입자)
            if (handLandmarksCanvas) {
                const byLandmark = [];
                for (let k = 0; k < HAND_LANDMARK_COUNT; k++) byLandmark[k] = [];
                for (const p of particles) {
                    if (p.handLandmarkIndex < HAND_LANDMARK_COUNT)
                        byLandmark[p.handLandmarkIndex].push(p);
                }
                for (const [i, j] of HAND_CONNECTIONS) {
                    const groupA = byLandmark[i] || [];
                    const groupB = byLandmark[j] || [];
                    for (const a of groupA) {
                        for (const b of groupB) {
                            const sa = toScreen(a.x, a.y, a.z);
                            const sb = toScreen(b.x, b.y, b.z);
                            const lineAlpha = 0.18 + 0.6 * (sa.depth + sb.depth) / 2;
                            ctx.strokeStyle = `rgba(255, 190, 70, ${lineAlpha})`;
                            ctx.lineWidth = 0.5 + 1.2 * (sa.depth + sb.depth) / 2;
                            ctx.beginPath();
                            ctx.moveTo(sa.x, sa.y);
                            ctx.lineTo(sb.x, sb.y);
                            ctx.stroke();
                        }
                    }
                }
            } else {
                ctx.strokeStyle = 'rgba(255, 190, 70, 0.4)';
                ctx.lineWidth = 1.2;
                ctx.beginPath();
                for (let i = 0; i < particles.length; i++) {
                    const a = particles[i];
                    for (let j = i + 1; j < particles.length; j++) {
                        const b = particles[j];
                        if (Math.hypot(b.x - a.x, b.y - a.y) < CONNECT_DISTANCE) {
                            ctx.moveTo(a.x, a.y);
                            ctx.lineTo(b.x, b.y);
                        }
                    }
                }
                ctx.stroke();
            }

            // 2) 입자 (원근 + 앞=크고 밝게, 뒤=작고 어둡게 → 3D 강하게)
            for (const p of sorted) {
                const depthFactor = Math.max(0, Math.min(1, (p.z - Z_MIN) / (Z_MAX - Z_MIN)));
                const s = handLandmarksCanvas ? toScreen(p.x, p.y, p.z) : { x: p.x, y: p.y, depth: 0.5 };
                const radius = PARTICLE_RADIUS * (0.06 + 0.94 * depthFactor);
                const alpha = handLandmarksCanvas ? (0.12 + 0.88 * depthFactor) : 0.85;
                ctx.shadowBlur = handLandmarksCanvas ? (2 + 20 * depthFactor) : 12;
                ctx.shadowColor = `rgba(255, 180, 50, ${alpha * 0.95})`;
                ctx.beginPath();
                ctx.arc(s.x, s.y, radius + 1.4, 0, Math.PI * 2);
                ctx.fillStyle = `rgba(255, 220, 100, ${alpha})`;
                ctx.fill();
            }
            ctx.shadowBlur = 0;
            for (const p of sorted) {
                const depthFactor = Math.max(0, Math.min(1, (p.z - Z_MIN) / (Z_MAX - Z_MIN)));
                const s = handLandmarksCanvas ? toScreen(p.x, p.y, p.z) : { x: p.x, y: p.y };
                const radius = PARTICLE_RADIUS * (0.06 + 0.94 * depthFactor);
                ctx.beginPath();
                ctx.arc(s.x, s.y, radius * 0.55, 0, Math.PI * 2);
                ctx.fillStyle = `rgba(255, 255, 240, ${handLandmarksCanvas ? (0.15 + 0.85 * depthFactor) : 0.9})`;
                ctx.fill();
            }

            ctx.translate(W, 0);
            ctx.scale(-1, 1);

            if (results.multiHandLandmarks) {
                for (const landmarks of results.multiHandLandmarks) {
                    drawConnectors(ctx, landmarks, HAND_CONNECTIONS, { color: 'rgba(0,255,242,0.35)', lineWidth: 1.5 });
                    drawLandmarks(ctx, landmarks, { color: 'rgba(0,255,242,0.4)', radius: 2 });
                }
            }

            ctx.restore();
        });

        console.log('✅ MediaPipe 초기화 완료!');
        return true;
    } catch (error) {
        console.error('❌ MediaPipe 초기화 실패:', error);
        return false;
    }
}

// 카메라 시작
async function startCamera() {
    try {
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

        camera = new Camera(video, {
            onFrame: async () => {
                if (hands) await hands.send({ image: video });
            },
            width: W,
            height: H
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

function showError(message) {
    const error = document.createElement('div');
    error.className = 'error';
    error.textContent = message;
    document.querySelector('.game-wrapper').appendChild(error);
}

startCamera();
