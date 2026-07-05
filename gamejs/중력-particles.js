/**
 * 왼쪽 상단: MediaPipe 손 랜드마크(21개) 기반 2000개 황금 입자
 * - Grip Strength: 손바닥 중심(0) ↔ 손가락 끝(4,8,12,16,20) 평균 거리 → 0(편 손)~1(주먹) 정규화
 * - 중력 응축: gripState²로 구 중심으로 빨려 들어가는 Lerp (GPU 셰이더)
 * - 발광: gripState↑ → 황금→흰색, emissive↑, 0.8 초과 시 구주변 Aura
 */
(function () {
    const VIEW_W = 320;
    const VIEW_H = 240;
    const PARTICLE_COUNT = 2000;
    const HAND_LANDMARK_COUNT = 21;
    const SPHERE_RADIUS = 0.75;
    const CLUSTER_OFFSET_SCALE = 0.012;
    const GRIP_DIST_MIN = 0.06;  // 이하면 주먹(1)
    const GRIP_DIST_MAX = 0.22;  // 이상이면 편 손(0)

    let scene, camera, renderer, points, material;
    let handTexture;
    let handTextureData;

    // Grip Strength: 랜드마크 0(손바닥 중심)과 4,8,12,16,20(손가락 끝) 평균 거리 → 멀면 0, 가까우면 1
    function getGripState(landmarks) {
        if (!landmarks || landmarks.length < 21) return 0;
        const palm = landmarks[0];
        const tips = [4, 8, 12, 16, 20];
        let sum = 0;
        for (const i of tips) {
            const t = landmarks[i];
            sum += Math.hypot(t.x - palm.x, t.y - palm.y);
        }
        const avgDist = sum / tips.length;
        const t = (avgDist - GRIP_DIST_MIN) / (GRIP_DIST_MAX - GRIP_DIST_MIN);
        return Math.max(0, Math.min(1, 1 - t));
    }

    function landmarkToView(lm) {
        return {
            x: 2 * lm.x - 1,
            y: 1 - 2 * lm.y,
            z: (lm.z != null ? lm.z : 0) * 1.4
        };
    }

    function init() {
        const container = document.getElementById("particleHandContainer");
        if (!container) return;

        const aspect = VIEW_W / VIEW_H;
        camera = new THREE.OrthographicCamera(-1 * aspect, 1 * aspect, 1, -1, -2, 2);
        camera.position.z = 1;
        scene = new THREE.Scene();

        // 21개 랜드마크 위치 전달용 텍스처 (RGB, 0-1 인코딩: 뷰 -1~1 → 0~1)
        handTextureData = new Uint8Array(HAND_LANDMARK_COUNT * 3);
        handTexture = new THREE.DataTexture(handTextureData, HAND_LANDMARK_COUNT, 1, THREE.RGBFormat);
        handTexture.needsUpdate = true;

        // 구 표면 위치 (주먹 시 응축 타깃)
        const spherePositions = new Float32Array(PARTICLE_COUNT * 3);
        const goldenRatio = (1 + Math.sqrt(5)) / 2;
        const angleIncrement = Math.PI * 2 * goldenRatio;
        for (let i = 0; i < PARTICLE_COUNT; i++) {
            const t = (i + 0.5) / PARTICLE_COUNT;
            const phi = Math.acos(1 - 2 * t);
            const theta = angleIncrement * i;
            const j = i * 3;
            spherePositions[j] = SPHERE_RADIUS * Math.sin(phi) * Math.cos(theta);
            spherePositions[j + 1] = SPHERE_RADIUS * Math.sin(phi) * Math.sin(theta);
            spherePositions[j + 2] = SPHERE_RADIUS * Math.cos(phi);
        }

        // 랜드마크 인덱스(0~20), 랜드마크 주변 밀집용 오프셋
        const landmarkIndices = new Float32Array(PARTICLE_COUNT);
        const offsets = new Float32Array(PARTICLE_COUNT * 3);
        for (let i = 0; i < PARTICLE_COUNT; i++) {
            landmarkIndices[i] = i % HAND_LANDMARK_COUNT;
            offsets[i * 3] = (Math.random() - 0.5) * 2 * CLUSTER_OFFSET_SCALE;
            offsets[i * 3 + 1] = (Math.random() - 0.5) * 2 * CLUSTER_OFFSET_SCALE;
            offsets[i * 3 + 2] = (Math.random() - 0.5) * 2 * CLUSTER_OFFSET_SCALE;
        }

        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute("position", new THREE.BufferAttribute(spherePositions, 3));
        geometry.setAttribute("landmarkIndex", new THREE.BufferAttribute(landmarkIndices, 1));
        geometry.setAttribute("offset", new THREE.BufferAttribute(offsets, 3));

        const vertexShader = `
            uniform float u_gripState;
            uniform sampler2D u_handPositions;
            attribute float landmarkIndex;
            attribute vec3 offset;
            varying float vDepth;
            varying float vGrip;
            void main() {
                float u = (landmarkIndex + 0.5) / 21.0;
                vec3 handPos = texture2D(u_handPositions, vec2(u, 0.5)).rgb * 2.0 - 1.0;
                vec3 spherePos = position;
                float lerp = u_gripState * u_gripState;
                vec3 pos = mix(handPos + offset, spherePos, lerp);
                vDepth = pos.z;
                vGrip = u_gripState;
                gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
                gl_PointSize = 4.0;
            }
        `;
        const fragmentShader = `
            varying float vDepth;
            varying float vGrip;
            void main() {
                float d = 0.5 + 0.5 * clamp(vDepth, -1.0, 1.0);
                vec3 gold = vec3(1.0, 0.85, 0.4);
                vec3 white = vec3(1.0, 1.0, 1.0);
                vec3 metallic = mix(vec3(0.3, 0.25, 0.1), vec3(1.0, 0.9, 0.5), d);
                float dist = length(gl_PointCoord - 0.5);
                float alpha = 1.0 - smoothstep(0.0, 0.5, dist);
                alpha *= 0.6 + 0.4 * d;
                vec3 baseCol = mix(gold, white, vGrip);
                vec3 col = mix(metallic, baseCol, 0.6 + 0.4 * vGrip);
                float emissiveIntensity = 0.4 + 0.6 * vGrip;
                float glow = exp(-dist * 2.5) * emissiveIntensity;
                col += baseCol * glow;
                if (vGrip > 0.8) {
                    float aura = exp(-dist * 1.2) * (vGrip - 0.8) * 2.5;
                    col += white * aura;
                    alpha += aura * 0.6;
                }
                gl_FragColor = vec4(col, min(1.0, alpha));
            }
        `;

        material = new THREE.ShaderMaterial({
            uniforms: {
                u_gripState: { value: 0 },
                u_handPositions: { value: handTexture }
            },
            vertexShader: vertexShader,
            fragmentShader: fragmentShader,
            transparent: true,
            depthWrite: false,
            blending: THREE.AdditiveBlending
        });

        points = new THREE.Points(geometry, material);
        scene.add(points);

        renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
        renderer.setSize(VIEW_W, VIEW_H);
        renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
        container.appendChild(renderer.domElement);

        function animate() {
            requestAnimationFrame(animate);
            if (renderer && scene && camera) renderer.render(scene, camera);
        }
        animate();
    }

    function updateHandTexture(landmarks) {
        if (!handTextureData || !landmarks || landmarks.length < HAND_LANDMARK_COUNT) return;
        for (let i = 0; i < HAND_LANDMARK_COUNT; i++) {
            const v = landmarkToView(landmarks[i]);
            handTextureData[i * 3] = Math.max(0, Math.min(255, (v.x + 1) * 0.5 * 255));
            handTextureData[i * 3 + 1] = Math.max(0, Math.min(255, (v.y + 1) * 0.5 * 255));
            handTextureData[i * 3 + 2] = Math.max(0, Math.min(255, (v.z + 1) * 0.5 * 255));
        }
        handTexture.needsUpdate = true;
    }

    window.updateParticleHand = function (landmarks, _closedness) {
        if (!material) return;
        const gripState = landmarks && landmarks.length >= HAND_LANDMARK_COUNT ? getGripState(landmarks) : 0;
        material.uniforms.u_gripState.value = gripState;
        if (landmarks && landmarks.length >= HAND_LANDMARK_COUNT) {
            updateHandTexture(landmarks);
        }
    };

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", init);
    } else {
        init();
    }
})();
