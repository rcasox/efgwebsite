/**
 * MediaPipe Hands + Rapier.js + Three.js
 * - Physical proxy: Kinematic rigid bodies at hand landmarks (colliders)
 * - Jelly monster: Dynamic bodies with BallJoint, reacts to hits
 * - Particle explosion: InstancedMesh on high hand speed / impact
 * - Dark scene, neon lighting; webcam bottom-left
 */
import RAPIER from "https://cdn.jsdelivr.net/npm/@dimforge/rapier3d-compat@0.18.2/rapier.mjs";

const THREE = window.THREE;
if (!THREE) throw new Error("Three.js not loaded");

const PROXY_RADIUS = 0.06;
const PROXY_INDICES = [0, 4, 8, 12, 16, 20];
const JELLY_COUNT = 7;
const JELLY_RADIUS = 0.18;
const JELLY_REST_LENGTH = 0.35;
const WORLD_SCALE = 10;
const HAND_PLANE_Z = -4;
const EXPLOSION_SPEED_THRESHOLD = 0.4;
const EXPLOSION_COOLDOWN_MS = 400;
const PARTICLE_COUNT = 8000;
const GRAVITY = { x: 0, y: -14, z: 0 };

let RAPIER_API = null;
let scene, camera, renderer, videoEl;
let world, proxyBodies, jellyBodies, jellyMeshes;
let hands, cameraInstance;
let particleMesh, particlePositions, particleVelocities, particleAlive;
let lastHandPos, lastHandTime, explosionCooldownUntil = 0;

function toWorld(xNorm, yNorm, zNorm = 0) {
    const x = (xNorm - 0.5) * WORLD_SCALE;
    const y = (0.5 - yNorm) * WORLD_SCALE * 0.75;
    const z = HAND_PLANE_Z - (zNorm || 0) * 2;
    return { x, y, z };
}

function initRapier() {
    return RAPIER.init({}).then(() => {
        RAPIER_API = RAPIER;
        world = new RAPIER_API.World(GRAVITY);
    });
}

function createProxyBodies() {
    proxyBodies = [];
    for (let i = 0; i < PROXY_INDICES.length; i++) {
        const bodyDesc = RAPIER_API.RigidBodyDesc.kinematicPositionBased();
        const body = world.createRigidBody(bodyDesc);
        const colliderDesc = RAPIER_API.ColliderDesc.ball(PROXY_RADIUS);
        world.createCollider(colliderDesc, body);
        body.setNextKinematicTranslation({ x: -100, y: 0, z: 0 });
        body.setNextKinematicRotation({ x: 0, y: 0, z: 0, w: 1 });
        proxyBodies.push(body);
    }
}

function createJellyBodies() {
    jellyBodies = [];
    const positions = [
        [0, 0, HAND_PLANE_Z],
        [0.25, 0.1, HAND_PLANE_Z - 0.2],
        [-0.2, 0.15, HAND_PLANE_Z - 0.15],
        [0.1, -0.25, HAND_PLANE_Z],
        [-0.15, -0.2, HAND_PLANE_Z + 0.1],
        [0.3, -0.05, HAND_PLANE_Z + 0.2],
        [-0.25, 0.05, HAND_PLANE_Z + 0.15],
    ];
    for (let i = 0; i < JELLY_COUNT; i++) {
        const [x, y, z] = positions[i];
        const bodyDesc = RAPIER_API.RigidBodyDesc.dynamic()
            .setTranslation(x, y, z)
            .setLinearDamping(0.4)
            .setAngularDamping(0.6);
        const body = world.createRigidBody(bodyDesc);
        const colliderDesc = RAPIER_API.ColliderDesc.ball(JELLY_RADIUS)
            .setRestitution(0.3)
            .setFriction(0.4)
            .setDensity(80);
        world.createCollider(colliderDesc, body);
        jellyBodies.push(body);
    }
    for (let i = 0; i < JELLY_COUNT; i++) {
        for (let j = i + 1; j < JELLY_COUNT; j++) {
            const a = jellyBodies[i];
            const b = jellyBodies[j];
            const posA = a.translation();
            const posB = b.translation();
            const dx = posB.x - posA.x;
            const dy = posB.y - posA.y;
            const dz = posB.z - posA.z;
            const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
            if (dist > JELLY_REST_LENGTH * 1.8) continue;
            const anchor1 = { x: 0, y: 0, z: 0 };
            const anchor2 = { x: -dx, y: -dy, z: -dz };
            const params = RAPIER_API.JointData.spherical(anchor1, anchor2);
            world.createImpulseJoint(params, a, b, true);
        }
    }
}

function createJellyMeshes() {
    jellyMeshes = [];
    const geometry = new THREE.SphereGeometry(JELLY_RADIUS, 16, 16);
    const material = new THREE.MeshStandardMaterial({
        color: 0x00ffcc,
        emissive: 0x00aa88,
        emissiveIntensity: 0.6,
        metalness: 0.2,
        roughness: 0.6,
    });
    for (let i = 0; i < JELLY_COUNT; i++) {
        const mesh = new THREE.Mesh(geometry, material.clone());
        scene.add(mesh);
        jellyMeshes.push(mesh);
    }
}

function createParticleExplosion() {
    const geometry = new THREE.SphereGeometry(0.04, 6, 6);
    const material = new THREE.MeshBasicMaterial({
        color: 0xffaa44,
        transparent: true,
        opacity: 0.9,
    });
    particleMesh = new THREE.InstancedMesh(geometry, material, PARTICLE_COUNT);
    particleMesh.count = 0;
    scene.add(particleMesh);

    particlePositions = new Float32Array(PARTICLE_COUNT * 3);
    particleVelocities = new Float32Array(PARTICLE_COUNT * 3);
    particleAlive = new Float32Array(PARTICLE_COUNT);
    const dummy = new THREE.Object3D();
    particleMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
}

function spawnExplosion(centerX, centerY, centerZ, power = 1) {
    const now = Date.now();
    if (now < explosionCooldownUntil) return;
    explosionCooldownUntil = now + EXPLOSION_COOLDOWN_MS;

    const count = Math.min(PARTICLE_COUNT, 3000 + Math.floor(power * 2000));
    particleMesh.count = count;

    for (let i = 0; i < count; i++) {
        const theta = Math.random() * Math.PI * 2;
        const phi = Math.acos(2 * Math.random() - 1);
        const r = 0.2 + Math.random() * 0.4;
        const v = 2 + Math.random() * 4 * power;
        particlePositions[i * 3] = centerX + r * Math.sin(phi) * Math.cos(theta);
        particlePositions[i * 3 + 1] = centerY + r * Math.sin(phi) * Math.sin(theta);
        particlePositions[i * 3 + 2] = centerZ + r * Math.cos(phi);
        particleVelocities[i * 3] = v * Math.sin(phi) * Math.cos(theta);
        particleVelocities[i * 3 + 1] = v * Math.sin(phi) * Math.sin(theta);
        particleVelocities[i * 3 + 2] = v * Math.cos(phi);
        particleAlive[i] = 1;
    }
}

function updateParticles(dt) {
    const dummy = new THREE.Object3D();
    const g = GRAVITY.y * dt;

    for (let i = 0; i < particleMesh.count; i++) {
        particleAlive[i] -= dt * 0.8;
        if (particleAlive[i] <= 0) continue;
        particleVelocities[i * 3 + 1] += g;
        particlePositions[i * 3] += particleVelocities[i * 3] * dt;
        particlePositions[i * 3 + 1] += particleVelocities[i * 3 + 1] * dt;
        particlePositions[i * 3 + 2] += particleVelocities[i * 3 + 2] * dt;

        dummy.position.set(
            particlePositions[i * 3],
            particlePositions[i * 3 + 1],
            particlePositions[i * 3 + 2]
        );
        dummy.scale.setScalar(Math.max(0.01, particleAlive[i]));
        dummy.updateMatrix();
        particleMesh.setMatrixAt(i, dummy.matrix);
    }
    particleMesh.instanceMatrix.needsUpdate = true;
}

function initThree() {
    const canvas = document.getElementById("threeCanvas");
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x050508);

    camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.1, 100);
    camera.position.set(0, 0, 6);
    camera.lookAt(0, 0, HAND_PLANE_Z);

    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

    const ambient = new THREE.AmbientLight(0x111122, 0.4);
    scene.add(ambient);
    const key = new THREE.DirectionalLight(0x00ffcc, 0.9);
    key.position.set(3, 4, 5);
    scene.add(key);
    const fill = new THREE.PointLight(0xff4488, 0.5, 20);
    fill.position.set(-4, 2, 0);
    scene.add(fill);
    const back = new THREE.PointLight(0x4488ff, 0.3, 15);
    back.position.set(0, -2, 2);
    scene.add(back);

    createJellyMeshes();
    createParticleExplosion();
}

function initMediaPipe() {
    videoEl = document.getElementById("video");
    hands = new Hands({
        locateFile: (file) =>
            `https://cdn.jsdelivr.net/npm/@mediapipe/hands@0.4.1646424915/${file}`,
    });
    hands.setOptions({
        maxNumHands: 1,
        modelComplexity: 0,
        minDetectionConfidence: 0.6,
        minTrackingConfidence: 0.5,
    });

    hands.onResults((results) => {
        if (!results.multiHandLandmarks || results.multiHandLandmarks.length === 0) {
            moveProxiesAway();
            lastHandPos = null;
            return;
        }
        const landmarks = results.multiHandLandmarks[0];
        const now = performance.now() / 1000;
        const palm = landmarks[0];
        const pos = toWorld(palm.x, palm.y, palm.z);
        if (lastHandPos && lastHandTime != null) {
            const dt = now - lastHandTime;
            if (dt > 0) {
                const vx = (pos.x - lastHandPos.x) / dt;
                const vy = (pos.y - lastHandPos.y) / dt;
                const vz = (pos.z - lastHandPos.z) / dt;
                const speed = Math.sqrt(vx * vx + vy * vy + vz * vz);
                if (speed > EXPLOSION_SPEED_THRESHOLD) {
                    const cx = (pos.x + lastHandPos.x) / 2;
                    const cy = (pos.y + lastHandPos.y) / 2;
                    const cz = (pos.z + lastHandPos.z) / 2;
                    spawnExplosion(cx, cy, cz, Math.min(1, speed / 1.2));
                }
            }
        }
        lastHandPos = { x: pos.x, y: pos.y, z: pos.z };
        lastHandTime = now;

        for (let i = 0; i < PROXY_INDICES.length; i++) {
            const lm = landmarks[PROXY_INDICES[i]];
            const w = toWorld(lm.x, lm.y, lm.z);
            proxyBodies[i].setNextKinematicTranslation(w);
            proxyBodies[i].setNextKinematicRotation({ x: 0, y: 0, z: 0, w: 1 });
        }
    });

    cameraInstance = new Camera(videoEl, {
        onFrame: async () => {
            if (hands) await hands.send({ image: videoEl });
        },
        width: 640,
        height: 480,
    });
    return cameraInstance.start();
}

function moveProxiesAway() {
    const far = { x: -100, y: 0, z: 0 };
    const rot = { x: 0, y: 0, z: 0, w: 1 };
    for (let i = 0; i < proxyBodies.length; i++) {
        proxyBodies[i].setNextKinematicTranslation(far);
        proxyBodies[i].setNextKinematicRotation(rot);
    }
}

let lastStep = 0;
function animate(t) {
    requestAnimationFrame(animate);
    const now = t * 0.001;
    const dt = Math.min(0.05, lastStep ? now - lastStep : 1 / 60);
    lastStep = now;

    world.step();
    for (let i = 0; i < JELLY_COUNT; i++) {
        const pos = jellyBodies[i].translation();
        jellyMeshes[i].position.set(pos.x, pos.y, pos.z);
    }
    updateParticles(dt);
    renderer.render(scene, camera);
}

function onResize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
}

async function main() {
    await initRapier();
    createProxyBodies();
    createJellyBodies();
    initThree();
    try {
        await initMediaPipe();
    } catch (e) {
        console.warn("MediaPipe/camera init failed:", e);
        moveProxiesAway();
    }
    window.addEventListener("resize", onResize);
    requestAnimationFrame(animate);
}

main();
