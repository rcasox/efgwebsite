const video = document.getElementById("video");
const canvas = document.getElementById("canvas");
const ctx = canvas.getContext("2d");

const scoreText = document.getElementById("score");
const timerText = document.getElementById("timer");
const rankEl = document.getElementById("ranking");
const startScreen = document.getElementById("startScreen");
const startBtn = document.getElementById("startBtn");
const retryBtn = document.getElementById("retryBtn");
const rankingBtn = document.getElementById("rankingBtn");
const guideScreen = document.getElementById("guideScreen");
const closeGuideBtn = document.getElementById("closeGuideBtn");

// 레벨 표시 UI 요소 (동적 생성)
let levelDisplayElement = null;
let levelUpGlowElement = null;

let score = 0;
let elapsedTime = 0; // 경과 시간 (밀리초)
let isPlaying = false;
let gameTimer;
let totalDistance = 0; // 총 이동 거리 (미터)

// ========== Three.js 3D 배경 시스템 ==========
let scene, camera3D, renderer;
let snowParticles = [];
let trees = [];
let terrainChunks = [];
let playerSpeed = 0; // 외부에서 조절 가능한 속도 변수 (MediaPipe 팔 휘두르기로 제어)
// 카메라 떨림 효과 제거됨
// let headBobbingOffset = 0; // 카메라 흔들림 오프셋
// let bobbingTime = 0; // 흔들림 시간

// ========== 하향 스트로크 및 연타 가속 시스템 ==========
let lastDownstrokeTime = { left: 0, right: 0 }; // 마지막으로 팔을 내린 시간 (밀리초)
let currentSpeed = 0; // 현재 속도 (누적 가속)
let speedBoost = 0; // 연타 가속 보너스
let targetSpeed = 0; // 목표 속도 (lerp용)
// 카메라 떨림 효과 제거됨
// let downstrokeShake = 0; // 하향 스트로크 시 카메라 흔들림 강도
const FRICTION = 0.995; // 자연스러운 감속 계수 (더 느린 감속)
const MIN_STROKE_INTERVAL = 100; // 최소 스트로크 간격 (밀리초)
const MAX_STROKE_INTERVAL = 1000; // 최대 스트로크 간격 (밀리초)
const BASE_SPEED = 0.5; // 기본 속도 (가만히 있을 때)
const MAX_SPEED = 5.0; // 최대 속도 제한
const MAX_KMH = 99; // 최대 속도 99KM/h
const SPEED_TO_KMH_RATIO = MAX_KMH / MAX_SPEED; // 속도를 KM/h로 변환하는 비율 (99 / 5.0 = 19.8)

// ========== 레벨 시스템 ==========
let strokeCount = 0; // 하향 스트로크 카운트
let speedLevel = 1; // 현재 속도 레벨 (기본값 1)
let previousSpeedLevel = 1; // 이전 레벨 (레벨업 감지용)
let levelUpGlow = 0; // 레벨업 시 화면 테두리 빛나는 효과 강도 (0~1)
let speedLevelMaintainMode = true; // 동작 멈춤 시 speedLevel 유지 여부 (true: 유지, false: 단계적 감소)
let lastActionTime = Date.now(); // 마지막 동작 시간
const ACTION_TIMEOUT = 2000; // 동작 없음 판단 시간 (2초)

// ========== 상급 난이도: 곡선 슬로프 및 상체 기울기 제어 ==========
// gameDifficulty는 나중에 URL 파라미터에서 설정됨
let curvedPath = null; // 곡선 경로 (CatmullRomCurve3)
let currentPathPosition = 0; // 현재 경로 위치 (0~1)
let pathOffset = 0; // 경로 오프셋 (속도에 따라 증가)
let shoulderTilt = 0; // 상체 기울기 (-1 ~ 1, 왼쪽 기울기: 음수, 오른쪽 기울기: 양수)
let skiLateralPosition = 0; // 스키 플레이트의 좌우 위치
let previousShoulderY = { left: null, right: null }; // 이전 프레임의 어깨 Y 좌표

// ========== 성능 최적화: 재사용 가능한 객체들 (가비지 컬렉션 방지) ==========
const reusableMatrix = new THREE.Matrix4(); // 나무 인스턴스 업데이트용
const reusableVector3 = new THREE.Vector3(); // 벡터 계산용
const reusablePerpendicular = new THREE.Vector3(); // 곡선 경로 수직 벡터용
const reusableLateralOffset = new THREE.Vector3(); // 좌우 오프셋 계산용
const reusableScaleVector = new THREE.Vector3(); // 스케일 벡터용

// ========== MediaPipe 손 랜드마크 ==========
let handLandmarks = null; // MediaPipe 손 랜드마크 데이터 (전역 변수)
let handHandedness = null; // MediaPipe 손 구분 데이터 (Left/Right)

// Three.js 초기화
function initThreeJS() {
    if (typeof THREE === 'undefined') {
        // Three.js 로드 확인 (console.log 제거)
        return;
    }
    
    const container = document.getElementById('threejs-container');
    if (!container) {
        // Three.js 컨테이너 확인 (console.log 제거)
        return;
    }
    
    // 이미 초기화되었다면 중복 초기화 방지
    if (scene) {
        // Three.js 이미 초기화됨 (console.log 제거)
        return;
    }

    // Scene 생성
    scene = new THREE.Scene();
    
    // 스카이박스 생성 (눈 덮인 산이 보이는 고해상도 배경)
    createSkybox();
    
    // Fog 효과 추가 (멀리 있는 길은 안개 속으로 사라지게, 발밑은 선명하게)
    scene.fog = new THREE.FogExp2(0xffffff, 0.02); // 안개 밀도 조절
    
    // 카메라 설정 (1인칭 스키 시점 - 상급 난이도용)
    const aspect = container.clientWidth / container.clientHeight;
    camera3D = new THREE.PerspectiveCamera(75, aspect, 0.1, 1000);
    // 카메라를 지형에서 충분히 띄워서 내려다보게
    camera3D.position.set(0, 10, 30);
    // 정면 멀리 곡선의 끝을 바라보게 설정
    camera3D.lookAt(0, 0, -100);
    // 가까운 물체가 잘리지 않게 설정
    camera3D.near = 0.1;
    camera3D.far = 1000;
    // 프로젝션 매트릭스 업데이트
    camera3D.updateProjectionMatrix();
    
    // Renderer 생성
    renderer = new THREE.WebGLRenderer({ 
        alpha: false, // 투명도 비활성화 (배경이 보이도록)
        antialias: true,
        powerPreference: "high-performance"
    });
    
    // 컨테이너 크기 확실하게 설정
    const width = container.clientWidth || 1200;
    const height = container.clientHeight || 800;
    
    renderer.setSize(width, height);
    renderer.setPixelRatio(window.devicePixelRatio || 1);
    // 하늘 배경색을 더 짙게 해서 하얀 눈길과 지평선이 만나는 지점을 명확하게
    renderer.setClearColor(0x005588, 1); // 더 짙은 파란색 배경
    scene.background = new THREE.Color(0x005588); // Scene 배경도 설정
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    
    // 컨테이너에 추가 (기존 요소가 있으면 제거)
    const existingCanvas = container.querySelector('canvas');
    if (existingCanvas) {
        container.removeChild(existingCanvas);
    }
    container.appendChild(renderer.domElement);
    
    // Three.js Renderer 생성 (console.log 제거)
    
    // 조명 설정 (지면 입체감 및 그림자 강화)
    // AmbientLight: 강도를 낮춰서 그림자가 확실히 보이게
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.3); // 강도 낮춤
    scene.add(ambientLight);
    
    // DirectionalLight: 태양광 역할 - 사선 위쪽에서 강하게 비춤 (그림자 생성)
    const directionalLight = new THREE.DirectionalLight(0xffffff, 2.0); // 강도 증가
    directionalLight.position.set(20, 30, 15); // 사선 위쪽에서 비춤
    directionalLight.castShadow = true;
    directionalLight.shadow.mapSize.width = 2048;
    directionalLight.shadow.mapSize.height = 2048;
    directionalLight.shadow.camera.near = 0.5;
    directionalLight.shadow.camera.far = 200;
    directionalLight.shadow.camera.left = -100;
    directionalLight.shadow.camera.right = 100;
    directionalLight.shadow.camera.top = 100;
    directionalLight.shadow.camera.bottom = -100;
    // 바닥을 직접 비추도록 타겟 설정
    directionalLight.target.position.set(0, 0, -50);
    scene.add(directionalLight);
    scene.add(directionalLight.target);
    
    // 디버깅 헬퍼 완전 삭제 (CameraHelper, AxesHelper 등 모든 헬퍼 제거)
    // 화면에 보이는 디버깅 가이드라인들을 모두 제거하여 진짜 게임 화면만 남김
    const removeHelpers = () => {
        const helpersToRemove = [];
        scene.traverse((child) => {
            const childType = child.type || child.constructor.name || '';
            // 모든 Helper 타입 완전히 제거
            if (childType.includes('Helper') || 
                childType === 'AxesHelper' || 
                childType === 'CameraHelper' ||
                childType === 'GridHelper' ||
                childType === 'BoxHelper' ||
                childType === 'WireframeHelper' ||
                childType === 'BoundingBoxHelper') {
                helpersToRemove.push(child);
            }
        });
        helpersToRemove.forEach(helper => {
            // 부모에서 제거
            if (helper.parent) {
                helper.parent.remove(helper);
            } else {
                scene.remove(helper);
            }
            // 메모리 해제
            if (helper.dispose) helper.dispose();
            if (helper.geometry) helper.geometry.dispose();
            if (helper.material) {
                if (Array.isArray(helper.material)) {
                    helper.material.forEach(mat => mat.dispose());
                } else {
                    helper.material.dispose();
                }
            }
        });
    };
    
    // 초기화 시점에 헬퍼 완전히 제거
    removeHelpers();
    
    // 혹시 나중에 추가되는 경우를 대비하여 scene에 헬퍼 제거 함수 저장
    scene.userData.removeHelpers = removeHelpers;
    
    // 난이도에 따라 지형 생성 (상급: 곡선 경로, 하급/중급: 직선 경로)
    if (gameDifficulty === 'hard') {
        // 상급 난이도: 곡선 슬로프 생성
        createCurvedPath();
        createCurvedTerrain();
        // 상급 난이도에서는 경계선 라인 제거 (곡선 지형의 망사가 경로를 보여줌)
    } else {
        // 하급/중급 난이도: 직선 경로
        createSnowTerrain();
        // 스키 코스 경계선 및 망사 패턴 생성
        createSkiCourseLines();
    }
    
    // 스키 플레이트 생성 (화면 하단 양쪽에 배치)
    createSkiPlates();
    
    // 눈 덮인 나무들 생성
    createTrees();
    
    // 눈 내리는 파티클 시스템 생성 (카메라 쪽으로 다가오게) - 주석처리
    // createSnowfall();
    
    // 무한 지형 초기화
    initInfiniteTerrain();
    
    // 리사이즈 이벤트
    window.addEventListener('resize', onWindowResize);
    
    // 애니메이션 루프 시작 (이미 실행 중이면 중복 방지)
    if (!animationFrameId) {
        animate();
    }
    
    // Three.js 3D 배경 초기화 완료 (console.log 제거)
}

// SimplexNoise 구현 (더 부드러운 노이즈)
function noise(x, y) {
    const n = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
    return n - Math.floor(n);
}

function smoothNoise(x, y) {
    const intX = Math.floor(x);
    const intY = Math.floor(y);
    const fracX = x - intX;
    const fracY = y - intY;
    
    const v1 = noise(intX, intY);
    const v2 = noise(intX + 1, intY);
    const v3 = noise(intX, intY + 1);
    const v4 = noise(intX + 1, intY + 1);
    
    // 부드러운 보간
    const i1 = v1 * (1 - fracX) + v2 * fracX;
    const i2 = v3 * (1 - fracX) + v4 * fracX;
    
    return i1 * (1 - fracY) + i2 * fracY;
}

function simplexNoise(x, y, octaves = 6) {
    let value = 0;
    let amplitude = 1;
    let frequency = 0.03;
    let maxValue = 0;
    
    for (let i = 0; i < octaves; i++) {
        value += smoothNoise(x * frequency, y * frequency) * amplitude;
        maxValue += amplitude;
        amplitude *= 0.5;
        frequency *= 2;
    }
    
    return value / maxValue;
}

// 스카이박스 생성 (짙은 파란색 하늘 - 지평선 부근에 하얀색)
function createSkybox() {
    const skyGeometry = new THREE.BoxGeometry(1000, 1000, 1000);
    
    // 그라데이션 쉐이더: 위로 갈수록 진한 파란색, 지평선 부근은 하얀색
    const skyShaderMaterial = new THREE.ShaderMaterial({
        uniforms: {
            topColor: { value: new THREE.Color(0x005588) }, // 더 짙은 파란색
            bottomColor: { value: new THREE.Color(0xffffff) }, // 지평선 부근 하얀색
            offset: { value: 0.3 },
            exponent: { value: 0.8 }
        },
        vertexShader: `
            varying vec3 vWorldPosition;
            void main() {
                vec4 worldPosition = modelMatrix * vec4(position, 1.0);
                vWorldPosition = worldPosition.xyz;
                gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            }
        `,
        fragmentShader: `
            uniform vec3 topColor;
            uniform vec3 bottomColor;
            uniform float offset;
            uniform float exponent;
            varying vec3 vWorldPosition;
            void main() {
                float h = normalize(vWorldPosition).y;
                float f = pow(max(0.0, h + offset), exponent);
                // 먼 곳은 하얗고 위로 갈수록 진한 파란색
                gl_FragColor = vec4(mix(bottomColor, topColor, f), 1.0);
            }
        `,
        side: THREE.BackSide
    });
    
    const skyBox = new THREE.Mesh(skyGeometry, skyShaderMaterial);
    scene.add(skyBox);
}

// 눈 질감 바닥면 생성 (직선 스키 코스)
function createSnowTerrain() {
    // 폭은 좁고 길이는 아주 긴 직사각형 바닥 (직선 코스)
    const geometry = new THREE.PlaneGeometry(60, 2000, 20, 100);
    const positions = geometry.attributes.position;
    
    // 스키 경로 중앙과 외곽 구분 (Half-pipe 형태)
    for (let i = 0; i < positions.count; i++) {
        const x = positions.getX(i);
        const z = positions.getY(i); // PlaneGeometry는 Y가 높이
        
        // 경로 중앙 폭 20 정도는 낮고 매끄럽게, 바깥쪽은 눈이 쌓인 것처럼 높게
        const pathWidth = 17.5; // 스키 경로 폭 (15~20의 중간값)
        const distanceFromCenter = Math.abs(x);
        
        // Half-pipe 형태: 경로 중앙은 낮고, 바깥쪽으로 갈수록 높아짐
        let halfPipeHeight = 0;
        let noiseIntensity = 0; // 노이즈 강도
        if (distanceFromCenter > pathWidth / 2) {
            // 경로 바깥쪽: 눈이 쌓인 것처럼 높게 + 노이즈로 입체감
            const outsideDistance = distanceFromCenter - pathWidth / 2;
            halfPipeHeight = Math.pow(outsideDistance / 10, 2) * 3; // 바깥쪽으로 갈수록 높아짐
            noiseIntensity = 1.5; // 바깥쪽은 노이즈 강하게 (눈 언덕 느낌)
        } else {
            // 경로 중앙: 매끄럽고 낮게 (노이즈 최소화)
            halfPipeHeight = 0;
            noiseIntensity = 0.2; // 중앙은 노이즈 약하게 (매끄러운 코스)
        }
        
        // 노이즈로 자연스러운 굴곡 (코스 바깥쪽은 더 강하게)
        const noiseValue = simplexNoise(x * 0.1, z * 0.05, 3);
        const heightOffset = noiseValue * noiseIntensity; // 코스 위치에 따라 노이즈 강도 조절
        
        // 내리막길 효과 (Z가 클수록 약간 낮아짐)
        const downhill = -z * 0.02;
        
        positions.setY(i, halfPipeHeight + heightOffset + downhill);
    }
    
    // 노멀 벡터 재계산 (조명 반응을 위해 - 명암 효과)
    geometry.computeVertexNormals();
    
    // 스키 자국이나 체크무늬 텍스처를 위한 UV 좌표 생성
    const uvs = geometry.attributes.uv;
    for (let i = 0; i < uvs.count; i++) {
        const u = uvs.getX(i);
        const v = uvs.getY(i);
        // 체크무늬 패턴을 위한 UV 조정
        uvs.setXY(i, u * 10, v * 50);
    }
    
    // 실제 눈 덮인 슬로프 재질
    const material = new THREE.MeshStandardMaterial({
        color: 0xf0f8ff, // 약간의 푸른빛이 도는 흰색
        roughness: 0.8,  // 눈의 질감
        metalness: 0.0,  // 눈은 금속성이 없음
        wireframe: false,
        emissive: 0x000000,
        emissiveIntensity: 0
    });
    
    // 스키 자국 텍스처 효과를 위한 쉐이더 추가 (속도에 따라 흐르는 효과)
    material.onBeforeCompile = function(shader) {
        // Vertex shader에 vUv 선언 추가
        if (shader.vertexShader.includes('#include <uv_pars_vertex>')) {
            shader.vertexShader = shader.vertexShader.replace(
                '#include <uv_pars_vertex>',
                `
                #include <uv_pars_vertex>
                varying vec2 vUv;
                uniform float time;
                `
            );
        } else {
            shader.vertexShader = shader.vertexShader.replace(
                '#include <common>',
                `
                #include <common>
                varying vec2 vUv;
                uniform float time;
                `
            );
        }
        
        // main() 함수 안에서 vUv 할당
        shader.vertexShader = shader.vertexShader.replace(
            '#include <uv_vertex>',
            `
            #include <uv_vertex>
            vUv = uv;
            `
        );
        
        // Fragment shader에 vUv 선언 추가
        if (shader.fragmentShader.includes('#include <uv_pars_fragment>')) {
            shader.fragmentShader = shader.fragmentShader.replace(
                '#include <uv_pars_fragment>',
                `
                #include <uv_pars_fragment>
                varying vec2 vUv;
                uniform float time;
                `
            );
        } else {
            shader.fragmentShader = shader.fragmentShader.replace(
                '#include <common>',
                `
                #include <common>
                varying vec2 vUv;
                uniform float time;
                `
            );
        }
        
        shader.fragmentShader = shader.fragmentShader.replace(
            '#include <color_fragment>',
            `
            #include <color_fragment>
            // 경로 중앙에 스키 자국 (속도에 따라 흐르는 효과)
            float pathWidth = 17.5; // 스키 경로 폭
            float xPos = (vUv.x - 0.5) * 60.0; // X 좌표를 실제 위치로 변환
            float distanceFromCenter = abs(xPos);
            
            // 속도에 따라 스키 자국이 흐르는 효과
            float trackOffset = time * 0.1; // 속도에 따라 조정 가능
            float trackV = mod(vUv.y + trackOffset, 1.0);
            
            // 경로 중앙에 두 개의 스키 자국 선 (좌우 각각)
            float trackLeft = 1.0 - smoothstep(2.0, 4.0, abs(xPos + 5.0)); // 왼쪽 자국
            float trackRight = 1.0 - smoothstep(2.0, 4.0, abs(xPos - 5.0)); // 오른쪽 자국
            float skiTracks = (trackLeft + trackRight) * 0.3; // 스키 자국 강도
            
            // 스키 자국 패턴 (반복)
            float trackPattern = step(0.95, mod(trackV * 20.0, 1.0)); // 세로 줄무늬 패턴
            skiTracks *= trackPattern;
            
            // 레인 안쪽을 경계선 색으로 채우기 (직선 경로: 네온 블루)
            if (distanceFromCenter < pathWidth / 2.0) {
                // 경계선 색상 (네온 블루: 0x00ffff -> vec3(0.0, 1.0, 1.0))
                vec3 laneColor = vec3(0.0, 1.0, 1.0); // 네온 블루
                // 레인 안쪽을 경계선 색으로 채우되, 스키 자국은 약간 어두운 색으로
                diffuseColor.rgb = mix(laneColor, vec3(0.9, 0.92, 0.95), skiTracks);
            }
            `
        );
        
        // time uniform 추가
        shader.uniforms.time = { value: 0 };
        
        // 쉐이더 참조 저장 (나중에 time 업데이트용)
        material.userData.shader = shader;
    };
    
    const terrain = new THREE.Mesh(geometry, material);
    // 바닥 위치 고정: 발밑에 깔리게
    terrain.position.set(0, 0, 0);
    // 바닥이 수평으로 눕게
    terrain.rotation.x = -Math.PI / 2;
    terrain.receiveShadow = true;
    terrain.castShadow = true;
    scene.add(terrain);
    
    // 참조 저장
    scene.userData.snowTerrain = terrain;
    scene.userData.snowTerrainMaterial = material; // 나중에 time 업데이트용
}

// 곡선 경로 생성 (상급 난이도용)
function createCurvedPath() {
    // 완만한 S자 형태의 곡선 경로 생성 (CatmullRomCurve3 사용)
    const pathLength = 2000;
    const curvePoints = [];
    const segments = 50; // 곡선 세그먼트 수 대폭 증가 (매우 부드러운 곡선)
    
    // 완만한 S자 형태의 곡선을 만들기 위한 제어점들
    for (let i = 0; i <= segments; i++) {
        const t = i / segments;
        const z = -pathLength / 2 + t * pathLength;
        // 완만한 S자 형태: 왼쪽 -> 오른쪽 -> 왼쪽 -> 오른쪽 (더 부드럽게)
        const x = Math.sin(t * Math.PI * 2) * 12; // 좌우로 최대 12 단위 이동 (완만하게)
        const y = 0; // 높이는 0 (바닥에 정확히 안착)
        curvePoints.push(new THREE.Vector3(x, y, z));
    }
    
    // CatmullRomCurve3로 부드러운 곡선 생성
    curvedPath = new THREE.CatmullRomCurve3(curvePoints);
    curvedPath.closed = false; // 닫힌 곡선 아님
    
    // 곡선 경로 라인은 제거 (지형의 망사가 경로를 보여줌)
    // 파란색 가이드라인 제거로 화면을 깨끗하게
    
    // 참조 저장
    scene.userData.curvedPath = curvedPath;
}

// 곡선 지형 생성 (상급 난이도용) - 망사 형태로 재구축
function createCurvedTerrain() {
    if (!curvedPath) {
        createCurvedPath();
    }
    
    const pathLength = 2000;
    const width = 15; // 코스 폭 (좌우 10~15m 범위)
    const segmentsX = 30; // 세그먼트 수 증가 (더 매끄러운 곡선)
    const segmentsZ = 200; // 곡선을 따라 더 많은 세그먼트 (매우 부드러운 곡선)
    
    // 곡선을 따라 지형 생성 (PlaneGeometry 사용)
    const geometry = new THREE.PlaneGeometry(width, pathLength, segmentsX, segmentsZ);
    const positions = geometry.attributes.position;
    
    for (let i = 0; i < positions.count; i++) {
        const x = positions.getX(i);
        const z = positions.getY(i); // PlaneGeometry는 Y가 높이
        
        // 곡선 경로를 따라 위치 계산
        const t = (z + pathLength / 2) / pathLength; // 0 ~ 1
        const pathPoint = curvedPath.getPoint(t);
        const pathTangent = curvedPath.getTangent(t);
        
        // 곡선 경로를 기준으로 좌우 오프셋 계산
        const lateralOffset = x; // -width/2 ~ width/2
        const perpendicular = new THREE.Vector3(-pathTangent.z, 0, pathTangent.x).normalize();
        
        // 최종 위치 계산
        const finalX = pathPoint.x + perpendicular.x * lateralOffset;
        const finalZ = pathPoint.z + perpendicular.z * lateralOffset;
        const finalY = 0; // position.y = 0에 정확히 안착
        
        // Half-pipe 형태 높이 계산 (약간의 입체감만)
        const distanceFromCenter = Math.abs(lateralOffset);
        let halfPipeHeight = 0;
        if (distanceFromCenter > width / 2) {
            const outsideDistance = distanceFromCenter - width / 2;
            halfPipeHeight = Math.pow(outsideDistance / 10, 2) * 2; // 약간의 높이만
        }
        
        // 내리막길 효과 (약간만)
        const downhill = -t * pathLength * 0.01;
        
        // 노이즈로 자연스러운 눈 질감 추가
        const noiseValue = simplexNoise(finalX * 0.1, finalZ * 0.05, 3);
        const snowTexture = noiseValue * 0.1; // 미세한 눈 질감
        
        // 위치 업데이트 (y = 0에 정확히 안착)
        positions.setX(i, finalX);
        positions.setY(i, finalY + halfPipeHeight + downhill + snowTexture);
        positions.setZ(i, finalZ);
    }
    
    geometry.computeVertexNormals();
    
    // UV 좌표 생성 (스키 자국 텍스처용)
    const uvs = geometry.attributes.uv;
    for (let i = 0; i < uvs.count; i++) {
        const u = uvs.getX(i);
        const v = uvs.getY(i);
        // 스키 자국 패턴을 위한 UV 조정
        uvs.setXY(i, u * 10, v * 50);
    }
    
    // 실제 눈 덮인 슬로프 재질 (wireframe: false)
    const material = new THREE.MeshStandardMaterial({
        color: 0xf0f8ff, // 약간의 푸른빛이 도는 흰색
        roughness: 0.8,  // 눈의 질감
        metalness: 0.0,  // 눈은 금속성이 없음
        wireframe: false, // 실제 눈 덮인 슬로프처럼
        emissive: 0x000000,
        emissiveIntensity: 0
    });
    
    // 스키 자국 텍스처 효과를 위한 쉐이더 추가
    material.onBeforeCompile = function(shader) {
        // Vertex shader에 vUv 선언 추가
        if (shader.vertexShader.includes('#include <uv_pars_vertex>')) {
            shader.vertexShader = shader.vertexShader.replace(
                '#include <uv_pars_vertex>',
                `
                #include <uv_pars_vertex>
                varying vec2 vUv;
                uniform float time;
                `
            );
        } else {
            shader.vertexShader = shader.vertexShader.replace(
                '#include <common>',
                `
                #include <common>
                varying vec2 vUv;
                uniform float time;
                `
            );
        }
        
        // main() 함수 안에서 vUv 할당
        shader.vertexShader = shader.vertexShader.replace(
            '#include <uv_vertex>',
            `
            #include <uv_vertex>
            vUv = uv;
            `
        );
        
        // Fragment shader에 vUv 선언 추가
        if (shader.fragmentShader.includes('#include <uv_pars_fragment>')) {
            shader.fragmentShader = shader.fragmentShader.replace(
                '#include <uv_pars_fragment>',
                `
                #include <uv_pars_fragment>
                varying vec2 vUv;
                uniform float time;
                `
            );
        } else {
            shader.fragmentShader = shader.fragmentShader.replace(
                '#include <common>',
                `
                #include <common>
                varying vec2 vUv;
                uniform float time;
                `
            );
        }
        
        // Fragment shader에 스키 자국 텍스처 추가
        shader.fragmentShader = shader.fragmentShader.replace(
            '#include <color_fragment>',
            `
            #include <color_fragment>
            // 경로 중앙에 스키 자국 (속도에 따라 흐르는 효과)
            float pathWidth = 15.0; // 스키 경로 폭
            float xPos = (vUv.x - 0.5) * 15.0; // X 좌표를 실제 위치로 변환
            float distanceFromCenter = abs(xPos);
            
            // 속도에 따라 스키 자국이 흐르는 효과 (time uniform 사용)
            float trackOffset = time * 0.1; // 속도에 따라 조정 가능
            float trackV = mod(vUv.y + trackOffset, 1.0);
            
            // 경로 중앙에 두 개의 스키 자국 선 (좌우 각각)
            float trackLeft = 1.0 - smoothstep(1.5, 3.0, abs(xPos + 3.0)); // 왼쪽 자국
            float trackRight = 1.0 - smoothstep(1.5, 3.0, abs(xPos - 3.0)); // 오른쪽 자국
            float skiTracks = (trackLeft + trackRight) * 0.3; // 스키 자국 강도
            
            // 스키 자국 패턴 (반복)
            float trackPattern = step(0.95, mod(trackV * 20.0, 1.0)); // 세로 줄무늬 패턴
            skiTracks *= trackPattern;
            
            // 레인 안쪽을 경계선 색으로 채우기 (곡선 경로: 오렌지색)
            if (distanceFromCenter < pathWidth / 2.0) {
                // 경계선 색상 (오렌지색: 0xff6600 -> vec3(1.0, 0.4, 0.0))
                vec3 laneColor = vec3(1.0, 0.4, 0.0); // 오렌지색
                // 레인 안쪽을 경계선 색으로 채우되, 스키 자국은 약간 어두운 색으로
                diffuseColor.rgb = mix(laneColor, vec3(0.9, 0.92, 0.95), skiTracks);
            }
            `
        );
        
        // time uniform 추가
        shader.uniforms.time = { value: 0 };
        
        // 쉐이더 참조 저장 (나중에 time 업데이트용)
        material.userData.shader = shader;
    };
    
    const terrain = new THREE.Mesh(geometry, material);
    terrain.rotation.x = -Math.PI / 2;
    terrain.position.set(0, 0, 0); // position.y = 0에 정확히 안착 (카메라 위를 덮지 않음)
    terrain.receiveShadow = true; // 그림자 받기
    terrain.castShadow = true; // 그림자 생성
    scene.add(terrain);
    
    // 곡선 경로 경계선 추가 (오렌지색 안전 그물망)
    createCurvedPathBoundaries(curvedPath, width, pathLength);
    
    scene.userData.curvedTerrain = terrain;
    scene.userData.curvedTerrainMaterial = material; // 나중에 time 업데이트용
}

// 곡선 경로 안전 펜스 생성 함수 (오렌지색 그물망 펜스 + 기둥)
function createCurvedPathBoundaries(path, width, pathLength) {
    const fenceHeight = 2.5; // 펜스 높이
    const segments = 200; // 부드러운 경계선
    const halfWidth = width / 2;
    const poleInterval = 10; // 기둥 간격
    
    // 오렌지색 그물망 펜스 재질 (반투명)
    const fenceMaterial = new THREE.MeshStandardMaterial({
        color: 0xff4500, // 오렌지색 (0xff4500)
        transparent: true,
        opacity: 0.85, // 반투명 (더 명확하게 보이도록 증가: 0.7 -> 0.85)
        side: THREE.DoubleSide,
        fog: true
    });
    
    // 그물망 패턴을 위한 쉐이더 수정
    fenceMaterial.onBeforeCompile = function(shader) {
        shader.vertexShader = shader.vertexShader.replace(
            '#include <common>',
            `
            #include <common>
            varying vec2 vUv;
            `
        );
        shader.vertexShader = shader.vertexShader.replace(
            '#include <uv_vertex>',
            `
            #include <uv_vertex>
            vUv = uv;
            `
        );
        
        shader.fragmentShader = shader.fragmentShader.replace(
            '#include <common>',
            `
            #include <common>
            varying vec2 vUv;
            `
        );
        
        shader.fragmentShader = shader.fragmentShader.replace(
            '#include <color_fragment>',
            `
            #include <color_fragment>
            // 그물망 패턴 (격자 무늬) - 더 명확하게
            float gridSize = 0.15; // 그물망 크기 (더 촘촘하게)
            vec2 grid = abs(fract(vUv * gridSize) - 0.5);
            // 그물망 선 두께 증가 (0.48 -> 0.45)
            float gridLine = smoothstep(0.45, 0.5, max(grid.x, grid.y));
            // 그물망 선은 거의 불투명하게, 나머지는 반투명하게
            diffuseColor.a = mix(0.2, 0.95, gridLine);
            // 그물망 선 부분은 더 밝게
            diffuseColor.rgb = mix(diffuseColor.rgb * 0.7, diffuseColor.rgb * 1.2, gridLine);
            `
        );
    };
    
    // 왼쪽 펜스 그룹 생성
    const leftFenceGroup = new THREE.Group();
    // 오른쪽 펜스 그룹 생성
    const rightFenceGroup = new THREE.Group();
    
    // 검은색 기둥 생성
    const poleGeometry = new THREE.CylinderGeometry(0.08, 0.08, fenceHeight, 8);
    const poleMaterial = new THREE.MeshStandardMaterial({
        color: 0x1a1a1a, // 검은색
        fog: true
    });
    
    const poleCount = Math.floor(pathLength / poleInterval);
    
    // 기둥과 기둥 사이에 그물망 펜스 조각 생성
    for (let i = 0; i <= poleCount; i++) {
        const t = i / poleCount;
        const pathPoint = path.getPoint(t);
        const pathTangent = path.getTangent(t);
        const perpendicular = new THREE.Vector3(-pathTangent.z, 0, pathTangent.x).normalize();
        
        // 왼쪽 기둥
        const leftPole = new THREE.Mesh(poleGeometry, poleMaterial);
        leftPole.position.set(
            pathPoint.x + perpendicular.x * -halfWidth,
            fenceHeight / 2,
            pathPoint.z + perpendicular.z * -halfWidth
        );
        leftPole.castShadow = true;
        leftFenceGroup.add(leftPole);
        
        // 오른쪽 기둥
        const rightPole = new THREE.Mesh(poleGeometry, poleMaterial);
        rightPole.position.set(
            pathPoint.x + perpendicular.x * halfWidth,
            fenceHeight / 2,
            pathPoint.z + perpendicular.z * halfWidth
        );
        rightPole.castShadow = true;
        rightFenceGroup.add(rightPole);
        
        // 기둥 사이에 그물망 펜스 조각 생성 (마지막 기둥이 아니면)
        if (i < poleCount) {
            const tMid = (i + 0.5) / poleCount; // 두 기둥 사이 중앙
            const midPathPoint = path.getPoint(tMid);
            const midPathTangent = path.getTangent(tMid);
            const midPerpendicular = new THREE.Vector3(-midPathTangent.z, 0, midPathTangent.x).normalize();
            
            // 펜스 조각의 길이 (곡선을 따라)
            const segmentLength = poleInterval;
            
            // 왼쪽 펜스 조각 (곡선을 따라 수직으로 세우기)
            // PlaneGeometry는 기본적으로 XY 평면이므로, YZ 평면으로 세우려면 Y축으로 회전
            // 첫 번째 파라미터는 X 방향(회전 후 Z 방향 = 길이), 두 번째는 Y 방향(높이)
            const leftFenceSegment = new THREE.Mesh(
                new THREE.PlaneGeometry(segmentLength, fenceHeight, 10, 10), // length, height 순서
                fenceMaterial
            );
            leftFenceSegment.position.set(
                midPathPoint.x + midPerpendicular.x * -halfWidth,
                fenceHeight / 2,
                midPathPoint.z + midPerpendicular.z * -halfWidth
            );
            // 곡선의 접선 방향으로 회전 (Y축 기준)
            const tangentAngle = Math.atan2(midPathTangent.x, midPathTangent.z);
            leftFenceSegment.rotation.y = tangentAngle + Math.PI / 2; // Y축으로 회전하여 YZ 평면으로 세우기
            leftFenceSegment.rotation.x = 0; // X축 회전 없음
            leftFenceGroup.add(leftFenceSegment);
            
            // 오른쪽 펜스 조각 (곡선을 따라 수직으로 세우기)
            const rightFenceSegment = new THREE.Mesh(
                new THREE.PlaneGeometry(segmentLength, fenceHeight, 10, 10), // length, height 순서
                fenceMaterial
            );
            rightFenceSegment.position.set(
                midPathPoint.x + midPerpendicular.x * halfWidth,
                fenceHeight / 2,
                midPathPoint.z + midPerpendicular.z * halfWidth
            );
            rightFenceSegment.rotation.y = tangentAngle - Math.PI / 2; // Y축으로 회전하여 YZ 평면으로 세우기
            rightFenceSegment.rotation.x = 0; // X축 회전 없음
            rightFenceGroup.add(rightFenceSegment);
        }
    }
    
    scene.add(leftFenceGroup);
    scene.add(rightFenceGroup);
    
    // 참조 저장
    scene.userData.curvedBoundaries = {
        left: leftFenceGroup,
        right: rightFenceGroup
    };
}

// 스키 코스 안전 펜스 생성 (오렌지색 그물망 펜스 + 기둥)
function createSkiCourseLines() {
    const courseWidth = 17.5; // 메인 코스 폭 (15~20의 중간값)
    const courseHalfWidth = courseWidth / 2;
    const lineLength = 2000; // 무한 트랙
    const fenceHeight = 2.5; // 펜스 높이
    const poleInterval = 10; // 기둥 간격
    const poleCount = Math.floor(lineLength / poleInterval);
    
    // 오렌지색 그물망 펜스 재질 (반투명)
    const fenceMaterial = new THREE.MeshStandardMaterial({
        color: 0xff4500, // 오렌지색 (0xff4500)
        transparent: true,
        opacity: 0.85, // 반투명 (더 명확하게 보이도록 증가: 0.7 -> 0.85)
        side: THREE.DoubleSide,
        fog: true
    });
    
    // 그물망 패턴을 위한 쉐이더 수정
    fenceMaterial.onBeforeCompile = function(shader) {
        shader.vertexShader = shader.vertexShader.replace(
            '#include <common>',
            `
            #include <common>
            varying vec2 vUv;
            `
        );
        shader.vertexShader = shader.vertexShader.replace(
            '#include <uv_vertex>',
            `
            #include <uv_vertex>
            vUv = uv;
            `
        );
        
        shader.fragmentShader = shader.fragmentShader.replace(
            '#include <common>',
            `
            #include <common>
            varying vec2 vUv;
            `
        );
        
        shader.fragmentShader = shader.fragmentShader.replace(
            '#include <color_fragment>',
            `
            #include <color_fragment>
            // 그물망 패턴 (격자 무늬) - 더 명확하게
            float gridSize = 0.15; // 그물망 크기 (더 촘촘하게)
            vec2 grid = abs(fract(vUv * gridSize) - 0.5);
            // 그물망 선 두께 증가 (0.48 -> 0.45)
            float gridLine = smoothstep(0.45, 0.5, max(grid.x, grid.y));
            // 그물망 선은 거의 불투명하게, 나머지는 반투명하게
            diffuseColor.a = mix(0.2, 0.95, gridLine);
            // 그물망 선 부분은 더 밝게
            diffuseColor.rgb = mix(diffuseColor.rgb * 0.7, diffuseColor.rgb * 1.2, gridLine);
            `
        );
    };
    
    // 왼쪽 펜스 그룹 생성
    const leftFenceGroup = new THREE.Group();
    // 오른쪽 펜스 그룹 생성
    const rightFenceGroup = new THREE.Group();
    
    // 검은색 기둥 생성
    const poleGeometry = new THREE.CylinderGeometry(0.08, 0.08, fenceHeight, 8);
    const poleMaterial = new THREE.MeshStandardMaterial({
        color: 0x1a1a1a, // 검은색
        fog: true
    });
    
    // 기둥과 기둥 사이에 그물망 펜스 조각 생성
    for (let i = 0; i <= poleCount; i++) {
        const z = -lineLength + i * poleInterval;
        
        // 왼쪽 기둥
        const leftPole = new THREE.Mesh(poleGeometry, poleMaterial);
        leftPole.position.set(-courseHalfWidth, fenceHeight / 2, z);
        leftPole.castShadow = true;
        leftFenceGroup.add(leftPole);
        
        // 오른쪽 기둥
        const rightPole = new THREE.Mesh(poleGeometry, poleMaterial);
        rightPole.position.set(courseHalfWidth, fenceHeight / 2, z);
        rightPole.castShadow = true;
        rightFenceGroup.add(rightPole);
        
        // 기둥 사이에 그물망 펜스 조각 생성 (마지막 기둥이 아니면)
        if (i < poleCount) {
            const fenceSegmentLength = poleInterval;
            const fenceZ = z + poleInterval / 2; // 두 기둥 사이 중앙
            
            // 왼쪽 펜스 조각 (수직으로 세우기)
            // PlaneGeometry는 기본적으로 XY 평면이므로, YZ 평면으로 세우려면 Y축으로 90도 회전
            // 첫 번째 파라미터는 X 방향(회전 후 Z 방향 = 길이), 두 번째는 Y 방향(높이)
            const leftFenceSegment = new THREE.Mesh(
                new THREE.PlaneGeometry(fenceSegmentLength, fenceHeight, 20, 10), // length, height 순서
                fenceMaterial
            );
            leftFenceSegment.position.set(-courseHalfWidth, fenceHeight / 2, fenceZ);
            leftFenceSegment.rotation.y = Math.PI / 2; // Y축으로 90도 회전하여 YZ 평면으로 세우기
            leftFenceSegment.rotation.x = 0; // X축 회전 없음
            leftFenceGroup.add(leftFenceSegment);
            
            // 오른쪽 펜스 조각 (수직으로 세우기)
            const rightFenceSegment = new THREE.Mesh(
                new THREE.PlaneGeometry(fenceSegmentLength, fenceHeight, 20, 10), // length, height 순서
                fenceMaterial
            );
            rightFenceSegment.position.set(courseHalfWidth, fenceHeight / 2, fenceZ);
            rightFenceSegment.rotation.y = -Math.PI / 2; // Y축으로 -90도 회전하여 YZ 평면으로 세우기
            rightFenceSegment.rotation.x = 0; // X축 회전 없음
            rightFenceGroup.add(rightFenceSegment);
        }
    }
    
    scene.add(leftFenceGroup);
    scene.add(rightFenceGroup);
    
    // 참조 저장
    scene.userData.courseLines = {
        leftFence: leftFenceGroup,
        rightFence: rightFenceGroup,
        offset: 0
    };
}

// 스키 플레이트 생성 (금속 광택 + 앞부분이 들린 곡선 형태)
function createSkiPlates() {
    const skiGroup = new THREE.Group();
    
    // 왼쪽 스키 플레이트 (곡선 형태)
    const leftSkiShape = new THREE.Shape();
    leftSkiShape.moveTo(-0.05, 0);
    leftSkiShape.lineTo(0.05, 0);
    leftSkiShape.lineTo(0.06, 1.2); // 앞부분이 살짝 들림
    leftSkiShape.lineTo(-0.04, 1.2);
    leftSkiShape.lineTo(-0.05, 0);
    
    const leftSkiExtrudeSettings = {
        depth: 0.03,
        bevelEnabled: true,
        bevelThickness: 0.01,
        bevelSize: 0.01,
        bevelSegments: 3
    };
    
    const leftSkiGeometry = new THREE.ExtrudeGeometry(leftSkiShape, leftSkiExtrudeSettings);
    leftSkiGeometry.rotateX(-Math.PI / 2);
    leftSkiGeometry.translate(0, 0, 1.25);
    
    const leftSkiMaterial = new THREE.MeshStandardMaterial({
        color: 0x2a2a2a, // 어두운 회색
        roughness: 0.1,  // 매우 낮은 roughness로 금속 광택
        metalness: 0.9,  // 높은 metalness로 금속 느낌
        emissive: 0x000000,
        emissiveIntensity: 0
    });
    
    const leftSki = new THREE.Mesh(leftSkiGeometry, leftSkiMaterial);
    // 스키 플레이트 위치 강제 고정 (화면 하단에 큼직하게)
    leftSki.position.set(-2, 0, 10); // 카메라 앞쪽 시야 안으로
    leftSki.scale.set(2, 1, 20); // 두께와 길이를 키워서 잘 보이게
    leftSki.rotation.x = 0.1; // 앞부분이 살짝 들린 각도
    leftSki.castShadow = true;
    leftSki.material.fog = false; // 안개 영향 제거
    skiGroup.add(leftSki);
    
    // 오른쪽 스키 플레이트 (동일한 형태)
    const rightSkiShape = new THREE.Shape();
    rightSkiShape.moveTo(-0.05, 0);
    rightSkiShape.lineTo(0.05, 0);
    rightSkiShape.lineTo(0.06, 1.2);
    rightSkiShape.lineTo(-0.04, 1.2);
    rightSkiShape.lineTo(-0.05, 0);
    
    const rightSkiGeometry = new THREE.ExtrudeGeometry(rightSkiShape, leftSkiExtrudeSettings);
    rightSkiGeometry.rotateX(-Math.PI / 2);
    rightSkiGeometry.translate(0, 0, 1.25);
    
    const rightSkiMaterial = new THREE.MeshStandardMaterial({
        color: 0x2a2a2a,
        roughness: 0.1,
        metalness: 0.9,
        emissive: 0x000000,
        emissiveIntensity: 0
    });
    
    const rightSki = new THREE.Mesh(rightSkiGeometry, rightSkiMaterial);
    // 스키 플레이트 위치 강제 고정 (화면 하단에 큼직하게)
    rightSki.position.set(2, 0, 10); // 카메라 앞쪽 시야 안으로
    rightSki.scale.set(2, 1, 20); // 두께와 길이를 키워서 잘 보이게
    rightSki.rotation.x = 0.1; // 앞부분이 살짝 들린 각도
    rightSki.castShadow = true;
    rightSki.material.fog = false; // 안개 영향 제거
    skiGroup.add(rightSki);
    
    // 스키 플레이트를 카메라에 부착 (항상 화면 하단에 보이도록)
    scene.add(skiGroup);
    scene.userData.skiPlates = skiGroup;
}


// 나무들 배치 (InstancedMesh로 최적화 - 로우 폴리 스타일)
function createTrees() {
    const treeCount = 200; // 나무 개수 대폭 증가 (40 -> 200)
    const lineLength = 2000; // 무한 트랙
    
    // 줄기 재질 (로우 폴리 스타일: flatShading)
    const trunkMaterial = new THREE.MeshStandardMaterial({ 
        color: 0x8B4513, // 갈색
        flatShading: true, // 로우 폴리 느낌
        fog: true
    });
    
    // 나뭇잎 재질 (하얀색, 로우 폴리 스타일) - 색상 변경
    const foliageMaterial = new THREE.MeshStandardMaterial({ 
        color: 0xffffff, // 하얀색 (원래 눈 색상)
        flatShading: true, // 로우 폴리 느낌
        fog: true
    });
    
    // 눈 재질 (짙은 초록색, 로우 폴리 스타일) - 색상 변경
    const snowMaterial = new THREE.MeshStandardMaterial({ 
        color: 0x2d5016, // 짙은 초록색 (원래 나뭇잎 색상)
        flatShading: true, // 로우 폴리 느낌
        fog: true
    });
    
    // InstancedMesh로 최적화 (줄기 - 낮은 세그먼트로 각진 느낌, 크기 증가)
    const trunkInstances = new THREE.InstancedMesh(
        new THREE.CylinderGeometry(0.3, 0.45, 3, 6), // 높이 2 -> 3으로 증가, 반지름도 증가
        trunkMaterial,
        treeCount
    );
    
    // 나뭇잎 층별 InstancedMesh (3~4개 층)
    const foliageLayers = [];
    const snowLayers = [];
    const layerCount = 4; // 4개 층
    const layerHeights = [2.25, 4.2, 5.7, 6.75]; // 각 층의 높이 (1.5배 증가)
    const layerRadii = [1.8, 1.5, 1.2, 0.9]; // 각 층의 반지름 (1.5배 증가)
    const layerHeights_cone = [2.25, 1.8, 1.5, 1.2]; // 각 층의 원뿔 높이 (1.5배 증가)
    
    for (let layer = 0; layer < layerCount; layer++) {
        // 나뭇잎 층 (짙은 초록색 원뿔)
        const foliageLayer = new THREE.InstancedMesh(
            new THREE.ConeGeometry(layerRadii[layer], layerHeights_cone[layer], 6), // 세그먼트 6으로 각진 느낌
            foliageMaterial,
            treeCount
        );
        foliageLayers.push(foliageLayer);
        
        // 눈 층 (하얀색 원뿔, 나뭇잎보다 약간 크게)
        const snowLayer = new THREE.InstancedMesh(
            new THREE.ConeGeometry(layerRadii[layer] * 1.1, layerHeights_cone[layer] * 0.3, 6), // 눈은 얇게
            snowMaterial,
            treeCount
        );
        snowLayers.push(snowLayer);
    }
    
    const treePositions = [];
    const initMatrix = new THREE.Matrix4(); // 초기화용 (한 번만 사용)
    const initScaleVector = new THREE.Vector3(); // 초기화용 스케일 벡터
    
    // 나무 위치 생성 (펜스 바로 뒤쪽으로 빽빽하게)
    for (let i = 0; i < treeCount; i++) {
        const side = Math.random() < 0.5 ? -1 : 1;
        // 경로 양옆(X축 -15 이하, +15 이상)에 더 빽빽하게 배치
        const x = side * (15 + Math.random() * 12); // -15 이하 또는 +15 이상, 범위 확대
        const z = -lineLength / 2 + (i / treeCount) * lineLength + Math.random() * 5; // 무한 트랙
        
        // 랜덤 크기 (1.2 ~ 1.95) - 더 크게
        const scale = 1.2 + Math.random() * 0.75;
        
        // 랜덤 회전
        const rotationY = Math.random() * Math.PI * 2;
        
        // 위치 저장
        treePositions.push({ x, z, scale, rotationY });
        
        // 줄기 인스턴스 설정 (재사용 객체 사용)
        initMatrix.makeRotationY(rotationY);
        initMatrix.setPosition(x, 0, z);
        initScaleVector.set(scale, scale, scale);
        initMatrix.scale(initScaleVector);
        trunkInstances.setMatrixAt(i, initMatrix);
        
        // 각 나뭇잎 층 인스턴스 설정
        for (let layer = 0; layer < layerCount; layer++) {
            const baseY = layerHeights[layer] * scale; // 각 층의 기본 높이
            
            // 나뭇잎 층
            initMatrix.makeRotationY(rotationY);
            initMatrix.setPosition(x, baseY, z);
            initMatrix.scale(initScaleVector);
            foliageLayers[layer].setMatrixAt(i, initMatrix);
            
            // 눈 층 (나뭇잎 위에)
            initMatrix.makeRotationY(rotationY);
            initMatrix.setPosition(x, baseY + layerHeights_cone[layer] * scale * 0.5, z);
            initMatrix.scale(initScaleVector);
            snowLayers[layer].setMatrixAt(i, initMatrix);
        }
    }
    
    // 모든 인스턴스 업데이트
    trunkInstances.instanceMatrix.needsUpdate = true;
    trunkInstances.castShadow = true;
    trunkInstances.frustumCulled = true;
    scene.add(trunkInstances);
    
    for (let layer = 0; layer < layerCount; layer++) {
        foliageLayers[layer].instanceMatrix.needsUpdate = true;
        foliageLayers[layer].castShadow = true;
        foliageLayers[layer].frustumCulled = true;
        scene.add(foliageLayers[layer]);
        
        snowLayers[layer].instanceMatrix.needsUpdate = true;
        snowLayers[layer].castShadow = true;
        snowLayers[layer].frustumCulled = true;
        scene.add(snowLayers[layer]);
    }
    
    // 참조 저장 (애니메이션 루프에서 업데이트용)
    scene.userData.treeInstances = {
        trunks: trunkInstances,
        foliageLayers: foliageLayers,
        snowLayers: snowLayers,
        positions: treePositions,
        layerCount: layerCount,
        layerHeights: layerHeights,
        layerHeights_cone: layerHeights_cone
    };
    
    // 기존 trees 배열은 호환성을 위해 유지 (빈 배열)
    trees = [];
}

// 눈 내리는 파티클 시스템 (Three.js 공식 패턴: BufferGeometry + Points 최적화) - 주석처리
/*function createSnowfall() {
    const particleCount = 5000; // 더 많은 파티클 (최적화로 가능)
    const geometry = new THREE.BufferGeometry();
    
    // 위치 배열
    const positions = new Float32Array(particleCount * 3);
    // 속도 배열 (업데이트용)
    const velocities = new Float32Array(particleCount * 3);
    // 크기 배열 (각 눈송이마다 다른 크기)
    const sizes = new Float32Array(particleCount);
    
    for (let i = 0; i < particleCount; i++) {
        const i3 = i * 3;
        
        // 초기 위치 (카메라 뒤쪽에 배치하여 카메라 쪽으로 다가오게)
        positions[i3] = (Math.random() - 0.5) * 200;     // X
        positions[i3 + 1] = Math.random() * 100 + 10;     // Y (높이)
        positions[i3 + 2] = -50 - Math.random() * 100;     // Z (카메라 뒤쪽)
        
        // 속도 (카메라 쪽으로 빠르게 쏟아지도록)
        velocities[i3] = (Math.random() - 0.5) * 0.5;    // X 방향 바람
        velocities[i3 + 1] = -Math.random() * 0.5 - 0.3; // Y 방향 낙하 속도 (더 빠름)
        velocities[i3 + 2] = 1.5 + Math.random() * 1.0;   // Z 방향 (카메라 쪽으로 빠르게)
        
        // 크기 (작은 눈송이부터 큰 눈송이까지)
        sizes[i] = Math.random() * 0.15 + 0.05;
    }
    
    // BufferGeometry에 속성 추가
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('size', new THREE.BufferAttribute(sizes, 1));
    
    // 쉐이더를 사용한 최적화된 파티클 머티리얼
    const material = new THREE.ShaderMaterial({
        uniforms: {
            time: { value: 0 },
            pixelRatio: { value: window.devicePixelRatio || 1 }
        },
        vertexShader: `
            attribute float size;
            uniform float time;
            uniform float pixelRatio;
            varying float vOpacity;
            
            void main() {
                vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
                
                // 거리에 따라 크기 조정
                float distance = length(mvPosition.xyz);
                float adjustedSize = size * pixelRatio * (300.0 / distance);
                
                gl_PointSize = adjustedSize;
                gl_Position = projectionMatrix * mvPosition;
                
                // 거리에 따라 투명도 조정
                vOpacity = 1.0 - smoothstep(50.0, 200.0, distance);
            }
        `,
        fragmentShader: `
            varying float vOpacity;
            
            void main() {
                // 원형 눈송이 모양
                vec2 center = gl_PointCoord - vec2(0.5);
                float dist = length(center);
                
                if (dist > 0.5) discard;
                
                // 부드러운 가장자리
                float alpha = 1.0 - smoothstep(0.3, 0.5, dist);
                alpha *= vOpacity;
                
                gl_FragColor = vec4(1.0, 1.0, 1.0, alpha);
            }
        `,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false
    });
    
    const particles = new THREE.Points(geometry, material);
    scene.add(particles);
    
    // 업데이트를 위한 참조 저장
    scene.userData.snowParticles = particles;
    scene.userData.snowVelocities = velocities;
    scene.userData.snowPositions = positions;
    scene.userData.snowMaterial = material;
}*/

// 무한 지형 시스템
let terrainOffset = 0;
const terrainChunkSize = 50;

function initInfiniteTerrain() {
    // 초기 지형 청크 생성
    for (let i = -2; i <= 2; i++) {
        createTerrainChunk(i * terrainChunkSize);
    }
}

function createTerrainChunk(zOffset) {
    // 직선 코스 - 폭은 좁고 길이는 아주 긴 직사각형
    const width = 60;
    const height = terrainChunkSize;
    const segmentsX = 20;
    const segmentsZ = 10;
    
    const geometry = new THREE.PlaneGeometry(width, height, segmentsX, segmentsZ);
    const positions = geometry.attributes.position;
    
    // 스키 경로 중앙과 외곽 구분 (Half-pipe 형태)
    for (let i = 0; i < positions.count; i++) {
        const x = positions.getX(i);
        const z = positions.getY(i); // PlaneGeometry는 Y가 높이
        
        // 경로 중앙 폭 20 정도는 낮고 매끄럽게, 바깥쪽은 눈이 쌓인 것처럼 높게
        const pathWidth = 17.5; // 스키 경로 폭 (15~20의 중간값)
        const distanceFromCenter = Math.abs(x);
        
        // Half-pipe 형태: 경로 중앙은 낮고, 바깥쪽으로 갈수록 높아짐
        let halfPipeHeight = 0;
        let noiseIntensity = 0; // 노이즈 강도
        if (distanceFromCenter > pathWidth / 2) {
            // 경로 바깥쪽: 눈이 쌓인 것처럼 높게 + 노이즈로 입체감
            const outsideDistance = distanceFromCenter - pathWidth / 2;
            halfPipeHeight = Math.pow(outsideDistance / 10, 2) * 3; // 바깥쪽으로 갈수록 높아짐
            noiseIntensity = 1.5; // 바깥쪽은 노이즈 강하게 (눈 언덕 느낌)
        } else {
            // 경로 중앙: 매끄럽고 낮게 (노이즈 최소화)
            halfPipeHeight = 0;
            noiseIntensity = 0.2; // 중앙은 노이즈 약하게 (매끄러운 코스)
        }
        
        // 노이즈로 자연스러운 굴곡 (코스 바깥쪽은 더 강하게)
        const noiseValue = simplexNoise(x * 0.1, (z + zOffset) * 0.05, 3);
        const heightOffset = noiseValue * noiseIntensity; // 코스 위치에 따라 노이즈 강도 조절
        
        // 내리막길 효과 (Z가 클수록 약간 낮아짐)
        const downhill = -(z + zOffset) * 0.02;
        
        positions.setY(i, halfPipeHeight + heightOffset + downhill);
    }
    
    // 노멀 벡터 재계산 (조명 반응을 위해 - 명암 효과)
    geometry.computeVertexNormals();
    
    // MeshStandardMaterial 사용 (눈 입자가 반짝이는 느낌)
    const material = new THREE.MeshStandardMaterial({
        color: 0xffffff, // 순백색
        roughness: 0.8,  // 높은 roughness로 빛을 받았을 때 눈 입자가 반짝이는 느낌
        metalness: 0.1,  // 약간의 metalness로 반사 효과
        wireframe: false
    });
    
    const chunk = new THREE.Mesh(geometry, material);
    chunk.rotation.x = -Math.PI / 2;
    chunk.position.z = zOffset;
    chunk.position.y = 0;
    chunk.receiveShadow = true;
    chunk.castShadow = true;
    
    scene.add(chunk);
    terrainChunks.push({ mesh: chunk, zOffset: zOffset });
}

// 애니메이션 루프 (항상 실행)
let animationFrameId = null;
let isAnimating = false;

function animate() {
    animationFrameId = requestAnimationFrame(animate);
    
    if (!scene || !camera3D || !renderer) {
        // Three.js가 초기화되지 않았으면 계속 시도
        return;
    }
    
    // 디버깅 헬퍼 제거 (성능 최적화: 매 프레임이 아닌 필요시에만 실행)
    // 주석 처리: 매 프레임 체크는 성능 부하가 있으므로 필요시에만 활성화
    // if (scene.userData.removeHelpers) {
    //     scene.userData.removeHelpers();
    // }
    
    // 렌더링은 항상 실행 (게임 중이 아니어도 배경은 보여야 함)
    try {
        renderer.render(scene, camera3D);
    } catch (error) {
        // Three.js 렌더링 오류 (console.log 제거)
        return;
    }
    
    // 하급 난이도: 기본으로 앞으로 가게 설정 - 주석처리 (0KM/h부터 시작)
    // if (isPlaying && gameDifficulty === 'easy' && currentSpeed === 0 && playerSpeed === 0) {
    //     currentSpeed = 5.0; // 하급 난이도 기본 속도 (더 빠르게)
    // }
    
    // 자연스러운 감속 (팔을 젓지 않는 동안)
    if (isPlaying) {
        // 동작 멈춤 감지
        const timeSinceLastAction = Date.now() - lastActionTime;
        if (timeSinceLastAction > ACTION_TIMEOUT) {
            // 동작이 멈추면 속도가 서서히 줄어듦
            currentSpeed *= 0.99; // 느린 감속
            
            // speedLevelMaintainMode에 따라 레벨 처리
            if (!speedLevelMaintainMode) {
                // 단계적으로 레벨 감소 (매 3초마다 1씩 감소, 최소 1)
                if (timeSinceLastAction > ACTION_TIMEOUT + 3000 && speedLevel > 1) {
                    const levelDecreaseInterval = Math.floor((timeSinceLastAction - ACTION_TIMEOUT) / 3000);
                    speedLevel = Math.max(1, previousSpeedLevel - levelDecreaseInterval);
                }
            }
            // speedLevelMaintainMode가 true면 레벨 유지
        }
        
        // 레벨에 따른 기본 속도 및 최대 속도 조정
        const levelBaseSpeed = getBaseSpeedForLevel(speedLevel);
        const levelMaxSpeed = getMaxSpeedForLevel(speedLevel);
        
        // speedBoost를 currentSpeed에 반영
        currentSpeed = currentSpeed + speedBoost;
        
        // 최대 속도 제한 (레벨에 따라 증가)
        currentSpeed = Math.min(currentSpeed, levelMaxSpeed);
        
        // 감속 적용 (눈 위에서 미끄러지듯)
        currentSpeed *= FRICTION;
        
        // 최소 속도는 레벨에 따른 BASE_SPEED (가만히 있어도 기본 속도 유지)
        currentSpeed = Math.max(levelBaseSpeed, currentSpeed);
        
        // 속도 변화를 부드럽게 적용 (lerp: 0.5초 동안 목표 속도까지)
        // 초기화: targetSpeed가 0이면 currentSpeed로 설정
        if (targetSpeed === 0 && currentSpeed > 0) {
            targetSpeed = currentSpeed;
        }
        const lerpFactor = 0.05; // 약 0.5초 동안 부드럽게 (60fps 기준)
        targetSpeed = THREE.MathUtils.lerp(targetSpeed, currentSpeed, lerpFactor);
        currentSpeed = targetSpeed;
        
        // 연타 가속도도 서서히 감소
        speedBoost *= 0.98; // 더 느린 감소
        speedBoost = Math.max(0, speedBoost); // 음수 방지
        
        // 최종 속도 적용
        setPlayerSpeed(currentSpeed);
        
        // 레벨업 이펙트 감소 및 업데이트 - 주석처리
        // if (levelUpGlow > 0) {
        //     levelUpGlow -= 0.02;
        //     levelUpGlow = Math.max(0, levelUpGlow);
        //     updateLevelUpGlow();
        // }
        
        // 속도 표시 업데이트 (매 프레임 업데이트하여 실시간 속도 표시)
        updateLevelDisplay();
    }
    
    // 속도에 따라 지형과 나무가 뒤로 흐르게 (전진감 극대화) - KM/h에 비례하여 체감 속도 조정
    if (isPlaying && playerSpeed > 0) {
        // 속도를 KM/h로 변환하여 체감 속도 조정 (0~99KM/h에 비례)
        const kmh = Math.min(MAX_KMH, currentSpeed * SPEED_TO_KMH_RATIO);
        // KM/h에 비례하여 이동 속도 조정 (99KM/h일 때 최대 속도)
        const speedMultiplier = kmh / MAX_KMH; // 0~1 범위
        const moveSpeed = playerSpeed * 0.02 * (1 + speedMultiplier * 2); // 속도가 높을수록 더 빠르게
        terrainOffset += moveSpeed;
        
        // 이동 거리 업데이트 (KM/h를 m/s로 변환하여 거리 계산)
        // 1KM/h = 1000m / 3600s = 0.2778 m/s
        // 프레임당 시간은 약 16.67ms (60fps 기준) = 0.01667초
        const mps = kmh * 0.2778; // m/s
        const frameTime = 0.01667; // 초 (60fps 기준)
        totalDistance += mps * frameTime; // 미터 단위로 거리 증가
        
        // 망사 패턴 제거됨
        // 카메라 떨림 효과 제거됨
        
        // 상급 난이도: 상체 기울기 기반 좌우 이동 및 곡선 경로 처리
        if (gameDifficulty === 'hard') {
            // 상체 기울기에 따라 좌우 이동 (기울기가 클수록 빠르게)
            const lateralSpeed = shoulderTilt * 0.5; // 좌우 이동 속도
            skiLateralPosition += lateralSpeed;
            
            // 좌우 이동 범위 제한 (슬로프 밖으로 나가지 않게: x = -10 ~ 10)
            skiLateralPosition = Math.max(-10, Math.min(10, skiLateralPosition));
            
            // 곡선 경로를 따라 이동 - KM/h에 비례하여 체감 속도 조정
            const kmh = Math.min(MAX_KMH, currentSpeed * SPEED_TO_KMH_RATIO);
            const speedMultiplier = kmh / MAX_KMH;
            pathOffset += playerSpeed * 0.02 * (1 + speedMultiplier * 2);
            currentPathPosition = (pathOffset / 2000) % 1; // 0 ~ 1 범위로 순환
            
            if (curvedPath) {
                // 곡선 경로상의 현재 위치 계산
                const pathPoint = curvedPath.getPoint(currentPathPosition);
                const pathTangent = curvedPath.getTangent(currentPathPosition);
                
                // 곡선의 접선 방향으로 스키 플레이트 각도 계산
                const tangentAngle = Math.atan2(pathTangent.x, pathTangent.z);
                
                // 상체 기울기에 따른 회전 가중치 (곡선 안쪽으로 더 날카롭게 파고들기)
                const tiltWeight = Math.abs(shoulderTilt) * 0.3; // 상체 기울기 가중치 (0~0.3)
                const targetAngle = tangentAngle + (shoulderTilt * tiltWeight); // 곡선 안쪽으로 회전
                
                // 상체 기울기에 따른 좌우 오프셋 적용 (재사용 객체 사용)
                reusablePerpendicular.set(-pathTangent.z, 0, pathTangent.x).normalize();
                reusableLateralOffset.copy(reusablePerpendicular).multiplyScalar(skiLateralPosition);
                
                // 카메라 위치 설정 (곡선 경로를 따라, 지형에서 충분히 띄워서)
                const baseY = 10; // 카메라 높이 (지형에서 충분히 띄움)
                camera3D.position.x = pathPoint.x + reusableLateralOffset.x;
                camera3D.position.y = baseY; // 떨림 효과 제거
                camera3D.position.z = pathPoint.z + reusableLateralOffset.z;
                
                // 상체 기울기에 따라 화면 전체가 부드럽게 기울어지는 효과
                const tiltAngle = shoulderTilt * 0.1; // 기울기 각도 (라디안)
                camera3D.rotation.z = THREE.MathUtils.lerp(camera3D.rotation.z, tiltAngle, 0.1);
                
                // 정면 멀리 곡선의 끝을 바라보도록
                camera3D.lookAt(pathPoint.x, 0, pathPoint.z - 100);
                
                // 스키 플레이트도 곡선 경로를 따라 이동 및 회전
                if (scene.userData.skiPlates) {
                    scene.userData.skiPlates.position.x = pathPoint.x + reusableLateralOffset.x;
                    scene.userData.skiPlates.position.z = pathPoint.z + reusableLateralOffset.z;
                    
                    // 곡선의 접선 방향으로 스키 플레이트 각도 자동 회전
                    scene.userData.skiPlates.rotation.y = THREE.MathUtils.lerp(
                        scene.userData.skiPlates.rotation.y,
                        targetAngle,
                        0.15 // 부드러운 회전
                    );
                }
            }
        } else {
            // 하급/중급 난이도: 직선 경로
            // 상체 기울기에 따라 좌우 이동 (기울기가 클수록 빠르게)
            const lateralSpeed = shoulderTilt * 0.3; // 좌우 이동 속도 (상급보다 느리게)
            skiLateralPosition += lateralSpeed;
            
            // 좌우 이동 범위 제한 (-5 ~ 5)
            skiLateralPosition = Math.max(-5, Math.min(5, skiLateralPosition));
            
            // 카메라 위치 설정 (직선 코스)
            const baseY = 10; // 기본 높이 (지형에서 충분히 띄움)
            const baseZ = 30; // 카메라 z 위치 (뒤로 30)
            camera3D.position.x = skiLateralPosition; // 상체 기울기에 따라 좌우 이동 (x = -10 ~ 10)
            camera3D.position.y = baseY; // 떨림 효과 제거
            camera3D.position.z = baseZ; // 카메라 z 위치 유지
            // 상체 기울기에 따라 화면 전체가 부드럽게 기울어지는 효과
            const tiltAngle = shoulderTilt * 0.1; // 기울기 각도 (라디안)
            camera3D.rotation.z = THREE.MathUtils.lerp(camera3D.rotation.z, tiltAngle, 0.1);
            // 정면 멀리 곡선의 끝을 바라보게 설정
            camera3D.lookAt(skiLateralPosition, 0, -100);
            
            // 스키 플레이트도 좌우 이동 (직선 경로에서는 회전 없음)
            if (scene.userData.skiPlates) {
                scene.userData.skiPlates.position.x = skiLateralPosition;
                // 직선 경로에서는 회전 각도 0으로 유지
                scene.userData.skiPlates.rotation.y = THREE.MathUtils.lerp(
                    scene.userData.skiPlates.rotation.y,
                    0,
                    0.15
                );
            }
        }
    }
    
    // 속도에 관계없이 지형 청크 업데이트 (무한 지형 - 뒤로 흐름) - 성능 최적화
    if (isPlaying && playerSpeed > 0) {
        // 지형 청크 업데이트 (무한 지형 - 뒤로 흐름)
        // 성능 최적화: forEach 대신 for 루프 사용 (약간의 성능 향상)
        const chunkCount = terrainChunks.length;
        for (let chunkIdx = 0; chunkIdx < chunkCount; chunkIdx++) {
            const chunk = terrainChunks[chunkIdx];
            chunk.mesh.position.z = chunk.zOffset + terrainOffset;
            
            // 뒤로 너무 가면 앞으로 이동 (무한 반복)
            if (chunk.mesh.position.z > 50) {
                chunk.zOffset -= terrainChunkSize * 5;
                // 지형 재생성 (직선 코스 - 폭 60)
                const width = 60;
                const height = terrainChunkSize;
                const segmentsX = 20;
                const segmentsZ = 10;
                const geometry = new THREE.PlaneGeometry(width, height, segmentsX, segmentsZ);
                const positions = geometry.attributes.position;
                
                // 성능 최적화: 상수값 미리 계산
                const pathWidth = 17.5; // 스키 경로 폭 (15~20의 중간값)
                const pathWidthHalf = pathWidth / 2;
                const noiseScaleX = 0.1;
                const noiseScaleZ = 0.05;
                const heightOffsetScale = 0.5;
                const downhillScale = 0.02;
                
                for (let i = 0; i < positions.count; i++) {
                    const x = positions.getX(i);
                    const z = positions.getY(i);
                    // 스키 경로 중앙과 외곽 구분 (Half-pipe 형태)
                    const distanceFromCenter = Math.abs(x);
                    
                    // Half-pipe 형태: 경로 중앙은 낮고, 바깥쪽으로 갈수록 높아짐
                    let halfPipeHeight = 0;
                    if (distanceFromCenter > pathWidthHalf) {
                        const outsideDistance = distanceFromCenter - pathWidthHalf;
                        halfPipeHeight = Math.pow(outsideDistance / 10, 2) * 3;
                    }
                    
                    const noiseValue = simplexNoise(x * noiseScaleX, (z + chunk.zOffset) * noiseScaleZ, 3);
                    const heightOffset = noiseValue * heightOffsetScale;
                    const downhill = -(z + chunk.zOffset) * downhillScale;
                    positions.setY(i, halfPipeHeight + heightOffset + downhill);
                }
                geometry.computeVertexNormals();
                
                // 바닥 색상을 순백색으로 유지 (눈 입자가 반짝이는 느낌)
                const chunkMaterial = new THREE.MeshStandardMaterial({
                    color: 0xffffff, // 순백색
                    roughness: 0.8,  // 높은 roughness로 빛을 받았을 때 눈 입자가 반짝이는 느낌
                    metalness: 0.1,  // 약간의 metalness로 반사 효과
                    wireframe: false
                });
                
                // 이전 geometry와 material dispose 처리 (메모리 누수 방지)
                if (chunk.mesh.geometry) {
                    chunk.mesh.geometry.dispose();
                }
                if (chunk.mesh.material) {
                    chunk.mesh.material.dispose();
                }
                chunk.mesh.geometry = geometry;
                chunk.mesh.material = chunkMaterial;
            }
        }
        
        // 나무들도 함께 뒤로 흐르게 이동 (InstancedMesh) - 성능 최적화: 재사용 객체 사용
        if (scene.userData.treeInstances) {
            const { trunks, foliageLayers, snowLayers, positions, layerCount, layerHeights, layerHeights_cone } = scene.userData.treeInstances;
            const lineLength = 2000;
            
            // KM/h에 비례하여 나무 이동 속도 조정
            const kmh = Math.min(MAX_KMH, currentSpeed * SPEED_TO_KMH_RATIO);
            const speedMultiplier = kmh / MAX_KMH;
            positions.forEach((pos, i) => {
                pos.z += playerSpeed * 0.02 * (1 + speedMultiplier * 2);
                
                // 뒤로 너무 가면 앞으로 이동
                if (pos.z > 50) {
                    pos.z = -lineLength / 2 - Math.random() * 100;
                    // 나무 위치 재조정 (경로 양옆 X축 -15 이하, +15 이상)
                    const side = Math.random() < 0.5 ? -1 : 1;
                    pos.x = side * (15 + Math.random() * 12);
                    pos.scale = 0.8 + Math.random() * 0.5;
                    pos.rotationY = Math.random() * Math.PI * 2;
                }
                
                // 줄기 인스턴스 업데이트 (재사용 객체 사용)
                reusableMatrix.makeRotationY(pos.rotationY);
                reusableMatrix.setPosition(pos.x, 0, pos.z);
                reusableScaleVector.set(pos.scale, pos.scale, pos.scale);
                reusableMatrix.scale(reusableScaleVector);
                trunks.setMatrixAt(i, reusableMatrix);
                
                // 각 나뭇잎 층 인스턴스 업데이트
                for (let layer = 0; layer < layerCount; layer++) {
                    const baseY = layerHeights[layer] * pos.scale; // 각 층의 기본 높이
                    
                    // 나뭇잎 층
                    reusableMatrix.makeRotationY(pos.rotationY);
                    reusableMatrix.setPosition(pos.x, baseY, pos.z);
                    reusableMatrix.scale(reusableScaleVector);
                    foliageLayers[layer].setMatrixAt(i, reusableMatrix);
                    
                    // 눈 층 (나뭇잎 위에)
                    reusableMatrix.makeRotationY(pos.rotationY);
                    reusableMatrix.setPosition(pos.x, baseY + layerHeights_cone[layer] * pos.scale * 0.5, pos.z);
                    reusableMatrix.scale(reusableScaleVector);
                    snowLayers[layer].setMatrixAt(i, reusableMatrix);
                }
            });
            
            // 모든 인스턴스 매트릭스 업데이트
            trunks.instanceMatrix.needsUpdate = true;
            for (let layer = 0; layer < layerCount; layer++) {
                foliageLayers[layer].instanceMatrix.needsUpdate = true;
                snowLayers[layer].instanceMatrix.needsUpdate = true;
            }
        }
        
        // 기존 trees 배열 (호환성 유지) - 성능 최적화: forEach 대신 for 루프
        if (trees.length > 0) {
            const treeCount = trees.length;
            const kmh = Math.min(MAX_KMH, currentSpeed * SPEED_TO_KMH_RATIO);
            const speedMultiplier = kmh / MAX_KMH;
            const speedDelta = playerSpeed * 0.02 * (1 + speedMultiplier * 2);
            for (let i = 0; i < treeCount; i++) {
                const tree = trees[i];
                tree.position.z += speedDelta;
                
                // 뒤로 너무 가면 앞으로 이동
                if (tree.position.z > 50) {
                    tree.position.z -= 200;
                    // 나무 위치 재조정 (경로 양옆 X축 -15 이하, +15 이상)
                    const side = Math.random() < 0.5 ? -1 : 1;
                    tree.position.x = side * (15 + Math.random() * 8); // -15 이하 또는 +15 이상
                }
            }
        }
        
        // 펜스도 함께 뒤로 흐르게 이동 (직선 경로) - 성능 최적화: forEach 대신 for 루프
        if (scene.userData.courseLines) {
            const { leftFence, rightFence } = scene.userData.courseLines;
            const lineLength = 2000;
            const kmh = Math.min(MAX_KMH, currentSpeed * SPEED_TO_KMH_RATIO);
            const speedMultiplier = kmh / MAX_KMH;
            const speedDelta = playerSpeed * 0.02 * (1 + speedMultiplier * 2);
            
            if (leftFence && leftFence.children) {
                const children = leftFence.children;
                for (let i = 0; i < children.length; i++) {
                    const child = children[i];
                    child.position.z += speedDelta;
                    
                    // 뒤로 너무 가면 앞으로 이동
                    if (child.position.z > 50) {
                        child.position.z -= lineLength;
                    }
                }
            }
            
            if (rightFence && rightFence.children) {
                const children = rightFence.children;
                for (let i = 0; i < children.length; i++) {
                    const child = children[i];
                    child.position.z += speedDelta;
                    
                    // 뒤로 너무 가면 앞으로 이동
                    if (child.position.z > 50) {
                        child.position.z -= lineLength;
                    }
                }
            }
        }
        
        // 펜스도 함께 뒤로 흐르게 이동 (곡선 경로) - 성능 최적화: forEach 대신 for 루프
        if (scene.userData.curvedBoundaries) {
            const { left, right } = scene.userData.curvedBoundaries;
            const pathLength = 2000;
            const kmh = Math.min(MAX_KMH, currentSpeed * SPEED_TO_KMH_RATIO);
            const speedMultiplier = kmh / MAX_KMH;
            const speedDelta = playerSpeed * 0.02 * (1 + speedMultiplier * 2);
            
            if (left && left.children) {
                const children = left.children;
                for (let i = 0; i < children.length; i++) {
                    const child = children[i];
                    child.position.z += speedDelta;
                    
                    // 뒤로 너무 가면 앞으로 이동
                    if (child.position.z > 50) {
                        child.position.z -= pathLength;
                    }
                }
            }
            
            if (right && right.children) {
                const children = right.children;
                for (let i = 0; i < children.length; i++) {
                    const child = children[i];
                    child.position.z += speedDelta;
                    
                    // 뒤로 너무 가면 앞으로 이동
                    if (child.position.z > 50) {
                        child.position.z -= pathLength;
                    }
                }
            }
        }
    } else {
        // 정지 시 카메라 위치 (직선 코스)
        camera3D.position.y = 10; // 지형에서 충분히 띄움 (떨림 효과 제거)
        camera3D.position.z = 30; // 카메라 z 위치 유지 (뒤로 30)
        // 정면 멀리 곡선의 끝을 바라보게 설정
        camera3D.lookAt(0, 0, -100);
    }
    
    // 스키 플레이트는 카메라 하단 좌우 양옆에 고정 (스키를 타고 있는 느낌)
    // 스키 플레이트를 카메라 바로 앞에 고정 (1인칭 시점 - 크게 보이도록)
    if (scene.userData.skiPlates) {
        scene.userData.skiPlates.position.set(
            camera3D.position.x,
            0, // 발밑 위치
            10 // 스키 플레이트와 동기화 (z: 10)
        );
        scene.userData.skiPlates.rotation.x = 0;
        scene.userData.skiPlates.rotation.y = 0;
        scene.userData.skiPlates.rotation.z = 0;
    }
    
    // 눈 내리는 효과 업데이트 (최적화된 버전) - 성능 최적화: 조건부 업데이트 및 계산 최소화 - 주석처리
    // if (isPlaying && scene.userData.snowParticles && scene.userData.snowVelocities) {
    //     const positions = scene.userData.snowParticles.geometry.attributes.position;
    //     const velocities = scene.userData.snowVelocities;
    //     const positionArray = positions.array;
    //     const velocityMultiplier = 0.15;
    //     const speedMultiplier = playerSpeed > 0 ? playerSpeed * 0.08 : 0;
    //     
    //     // 속도에 따라 위치 업데이트 (카메라 쪽으로 빠르게 쏟아지게)
    //     // 성능 최적화: 루프 내부 계산 최소화
    //     for (let i = 0; i < positionArray.length; i += 3) {
    //         // 위치 업데이트 (더 빠른 속도)
    //         positionArray[i] += velocities[i] * velocityMultiplier;     // X
    //         positionArray[i + 1] += velocities[i + 1] * velocityMultiplier; // Y
    //         positionArray[i + 2] += velocities[i + 2] * velocityMultiplier + speedMultiplier; // Z (카메라 쪽으로 빠르게)
    //         
    //         // 카메라 앞을 지나가면 뒤로 이동 (무한 반복)
    //         if (positionArray[i + 2] > 15) {
    //             positionArray[i + 2] = -80 - Math.random() * 30;
    //             positionArray[i] = (Math.random() - 0.5) * 200;
    //             positionArray[i + 1] = Math.random() * 100 + 20;
    //         }
    //         
    //         // 바닥에 닿으면 다시 위로
    //         if (positionArray[i + 1] < -5) {
    //             positionArray[i + 1] = 100 + Math.random() * 20;
    //         }
    //     }
    //     
    //     positions.needsUpdate = true;
    // }
    // 
    // // 눈 파티클 쉐이더 시간 업데이트
    // if (scene.userData.snowParticles && scene.userData.snowParticles.material.uniforms) {
    //     scene.userData.snowParticles.material.uniforms.time.value += 0.01;
    // }
    
    // 스키 자국 텍스처 시간 업데이트 (속도에 따라 동기화)
    // 곡선 경로의 스키 자국 텍스처
    if (scene.userData.curvedTerrainMaterial && scene.userData.curvedTerrainMaterial.userData.shader) {
        const shader = scene.userData.curvedTerrainMaterial.userData.shader;
        if (shader.uniforms && shader.uniforms.time) {
            // currentSpeed에 비례하여 스키 자국이 흐르는 속도 조절
            const speedFactor = isPlaying ? currentSpeed : 0;
            shader.uniforms.time.value += speedFactor * 0.01; // 속도에 비례한 텍스처 흐름
        }
    }
    
    // 직선 경로의 스키 자국 텍스처도 업데이트
    if (scene.userData.snowTerrainMaterial && scene.userData.snowTerrainMaterial.userData.shader) {
        const shader = scene.userData.snowTerrainMaterial.userData.shader;
        if (shader.uniforms && shader.uniforms.time) {
            const speedFactor = isPlaying ? currentSpeed : 0;
            shader.uniforms.time.value += speedFactor * 0.01;
        }
    }
}

// 윈도우 리사이즈 처리
function onWindowResize() {
    const container = document.getElementById('threejs-container');
    if (!container || !camera3D || !renderer) return;
    
    const width = container.clientWidth || 1200;
    const height = container.clientHeight || 800;
    
    if (width > 0 && height > 0) {
        camera3D.aspect = width / height;
        camera3D.updateProjectionMatrix();
        renderer.setSize(width, height);
        renderer.setPixelRatio(window.devicePixelRatio || 1);
        // Three.js 리사이즈 (console.log 제거)
    }
}

// 속도 설정 함수 (외부에서 호출 가능)
function setPlayerSpeed(speed) {
    playerSpeed = Math.max(0, Math.min(speed, 10)); // 0-10 범위로 제한
}

// 상체 기울기 감지 함수 (상급 난이도용)
function detectShoulderTilt(poseLandmarks) {
    if (!poseLandmarks || !isPlaying) return;
    
    // 어깨 랜드마크 가져오기
    const leftShoulder = poseLandmarks[11];
    const rightShoulder = poseLandmarks[12];
    
    if (!leftShoulder || !rightShoulder) {
        // 어깨가 감지되지 않으면 기울기 초기화
        shoulderTilt = 0;
        return;
    }
    
    // 양쪽 어깨의 높낮이 차이 계산 (Y 좌표가 클수록 아래쪽)
    // 왼쪽 어깨가 높으면 (Y가 작으면) 왼쪽으로 기울기 (음수)
    // 오른쪽 어깨가 높으면 (Y가 작으면) 오른쪽으로 기울기 (양수)
    const tiltValue = rightShoulder.y - leftShoulder.y; // -1 ~ 1 범위
    
    // 이전 프레임과의 차이를 계산하여 부드럽게 업데이트
    if (previousShoulderY.left !== null && previousShoulderY.right !== null) {
        const deltaLeft = leftShoulder.y - previousShoulderY.left;
        const deltaRight = rightShoulder.y - previousShoulderY.right;
        const tiltDelta = deltaRight - deltaLeft;
        
        // 기울기 변화량에 가중치 적용 (기울기가 클수록 빠르게 반응)
        const tiltWeight = Math.abs(tiltValue) * 2; // 0 ~ 2 범위
        shoulderTilt = THREE.MathUtils.lerp(shoulderTilt, tiltValue * tiltWeight, 0.1);
        
        // -1 ~ 1 범위로 제한
        shoulderTilt = Math.max(-1, Math.min(1, shoulderTilt));
    } else {
        // 첫 프레임
        shoulderTilt = tiltValue;
    }
    
    // 이전 어깨 Y 좌표 저장
    previousShoulderY.left = leftShoulder.y;
    previousShoulderY.right = rightShoulder.y;
}

// 팔 휘두르기 감지 및 속도 조절 함수 (MediaPipe 포즈 데이터 기반)
// 하향 스트로크만 감지하고, 빠른 연타 시 가속도 누적
function detectArmSwing(poseLandmarks) {
    if (!poseLandmarks || !isPlaying) return;
    
    // 어깨, 팔꿈치, 손목 좌표 가져오기
    const leftShoulder = poseLandmarks[11];
    const rightShoulder = poseLandmarks[12];
    const leftElbow = poseLandmarks[13];
    const rightElbow = poseLandmarks[14];
    const leftWrist = poseLandmarks[15];
    const rightWrist = poseLandmarks[16];
    
    if (!leftShoulder || !rightShoulder || !leftElbow || !rightElbow || 
        !leftWrist || !rightWrist) {
        return;
    }
    
    // 이전 프레임의 손목 위치 초기화
    if (!detectArmSwing.lastLeftWrist) {
        detectArmSwing.lastLeftWrist = { x: leftWrist.x, y: leftWrist.y };
        detectArmSwing.lastRightWrist = { x: rightWrist.x, y: rightWrist.y };
        return;
    }
    
    const currentTime = Date.now();
    
    // 왼손 하향 스트로크 감지 (prevY < currentY: 손이 위에서 아래로 내려갈 때)
    const leftDeltaY = leftWrist.y - detectArmSwing.lastLeftWrist.y;
    if (leftDeltaY > 0.01) { // 하향 스트로크 (임계값 0.01)
        const leftInterval = currentTime - lastDownstrokeTime.left;
        
        // 연타 가속 로직: 간격이 짧을수록 더 큰 가속도
        if (leftInterval > 0 && leftInterval < MAX_STROKE_INTERVAL) {
            // 간격이 짧을수록 (빠를수록) 더 큰 boost 값
            const intervalRatio = 1 - (leftInterval / MAX_STROKE_INTERVAL); // 0 ~ 1
            const comboBoost = intervalRatio * 0.5; // 최대 0.5의 추가 가속도
            speedBoost += comboBoost;
            
            // 하향 스트로크 속도에 비례한 기본 가속도
            const strokeSpeed = Math.min(leftDeltaY * 100, 1.0); // 최대 1.0
            currentSpeed += strokeSpeed * 0.3; // 기본 가속도
            
            // 카메라 떨림 효과 제거됨
            
            // 스트로크 카운트 증가 및 레벨 체크
            strokeCount++;
            lastActionTime = currentTime; // 마지막 동작 시간 업데이트
            checkLevelUp();
        }
        
        lastDownstrokeTime.left = currentTime;
    }
    
    // 오른손 하향 스트로크 감지
    const rightDeltaY = rightWrist.y - detectArmSwing.lastRightWrist.y;
    if (rightDeltaY > 0.01) { // 하향 스트로크
        const rightInterval = currentTime - lastDownstrokeTime.right;
        
        // 연타 가속 로직
        if (rightInterval > 0 && rightInterval < MAX_STROKE_INTERVAL) {
            const intervalRatio = 1 - (rightInterval / MAX_STROKE_INTERVAL);
            const comboBoost = intervalRatio * 0.5;
            speedBoost += comboBoost;
            
            const strokeSpeed = Math.min(rightDeltaY * 100, 1.0);
            currentSpeed += strokeSpeed * 0.3;
            
            // 카메라 떨림 효과 제거됨
            
            // 스트로크 카운트 증가 및 레벨 체크
            strokeCount++;
            lastActionTime = currentTime; // 마지막 동작 시간 업데이트
            checkLevelUp();
        }
        
        lastDownstrokeTime.right = currentTime;
    }
    
    // 이전 위치 저장
    detectArmSwing.lastLeftWrist = { x: leftWrist.x, y: leftWrist.y };
    detectArmSwing.lastRightWrist = { x: rightWrist.x, y: rightWrist.y };
}

// 초기화
detectArmSwing.lastLeftWrist = null;
detectArmSwing.lastRightWrist = null;

// 레벨 표시 UI 생성 함수 (최적화: 미리 생성하고 재사용)
function createLevelDisplay() {
    if (levelDisplayElement) return; // 이미 생성되어 있으면 반환
    
    // 레벨 표시 요소 생성 (미리 생성) - 좌측 상단 배치
    levelDisplayElement = document.createElement('div');
    levelDisplayElement.id = 'levelDisplay';
    levelDisplayElement.style.cssText = `
        position: fixed;
        top: 20px;
        left: 30px;
        background: rgba(0, 0, 0, 0.7);
        color: #00fff2;
        padding: 10px 20px;
        border-radius: 10px;
        font-size: 18px;
        font-weight: bold;
        z-index: 1000;
        display: flex;
        align-items: center;
        gap: 10px;
    `;
    
    // 텍스트 요소 미리 생성 (innerHTML 대신) - 세로 배치로 변경
    levelDisplayElement.style.flexDirection = 'column';
    levelDisplayElement.style.alignItems = 'flex-start';
    levelDisplayElement.style.gap = '5px';
    
    // 속도 표시
    const speedContainer = document.createElement('div');
    speedContainer.style.cssText = 'display: flex; align-items: center; gap: 10px;';
    const speedLabelSpan = document.createElement('span');
    speedLabelSpan.textContent = '속도';
    const speedValueSpan = document.createElement('span');
    speedValueSpan.style.cssText = 'color: #00ff00; font-size: 24px; font-weight: bold;';
    speedValueSpan.id = 'speedValue';
    speedContainer.appendChild(speedLabelSpan);
    speedContainer.appendChild(speedValueSpan);
    
    // 거리 표시 추가
    const distanceContainer = document.createElement('div');
    distanceContainer.style.cssText = 'display: flex; align-items: center; gap: 10px;';
    const distanceLabelSpan = document.createElement('span');
    distanceLabelSpan.textContent = '거리';
    const distanceValueSpan = document.createElement('span');
    distanceValueSpan.style.cssText = 'color: #00fff2; font-size: 20px; font-weight: bold;';
    distanceValueSpan.id = 'distanceValue';
    distanceContainer.appendChild(distanceLabelSpan);
    distanceContainer.appendChild(distanceValueSpan);
    
    levelDisplayElement.appendChild(speedContainer);
    levelDisplayElement.appendChild(distanceContainer);
    document.body.appendChild(levelDisplayElement);
    
    // 레벨업 이펙트 요소 생성 (화면 테두리) - 주석처리
    // levelUpGlowElement = document.createElement('div');
    // levelUpGlowElement.id = 'levelUpGlow';
    // levelUpGlowElement.style.cssText = `
    //     position: fixed;
    //     top: 0;
    //     left: 0;
    //     width: 100%;
    //     height: 100%;
    //     pointer-events: none;
    //     z-index: 999;
    //     box-shadow: inset 0 0 0 0 rgba(0, 255, 242, 0);
    //     transition: box-shadow 0.3s ease;
    // `;
    // document.body.appendChild(levelUpGlowElement);
    
    updateLevelDisplay();
}

// 속도 및 거리 표시 업데이트 함수 (KM/h 단위로 표시)
function updateLevelDisplay() {
    if (!levelDisplayElement) return;
    
    // 속도 표시
    const speedValueSpan = document.getElementById('speedValue');
    if (speedValueSpan) {
        // currentSpeed를 0~99KM/h 범위로 변환
        const kmh = Math.min(MAX_KMH, Math.max(0, Math.round(currentSpeed * SPEED_TO_KMH_RATIO)));
        speedValueSpan.textContent = kmh + 'KM/h';
    }
    
    // 거리 표시
    const distanceValueSpan = document.getElementById('distanceValue');
    if (distanceValueSpan) {
        // 총 이동 거리를 미터 단위로 표시 (소수점 1자리)
        distanceValueSpan.textContent = totalDistance.toFixed(1) + 'M';
    }
}

// 레벨업 이펙트 업데이트 함수 - 주석처리
/*function updateLevelUpGlow() {
    if (!levelUpGlowElement) return;
    
    if (levelUpGlow > 0) {
        const glowIntensity = levelUpGlow * 50; // 최대 50px
        const glowColor = `rgba(0, 255, 242, ${levelUpGlow * 0.8})`;
        levelUpGlowElement.style.boxShadow = `inset 0 0 ${glowIntensity}px ${glowIntensity}px ${glowColor}`;
    } else {
        levelUpGlowElement.style.boxShadow = 'inset 0 0 0 0 rgba(0, 255, 242, 0)';
    }
}*/

// 레벨업 체크 함수 (최적화: console.log 제거)
function checkLevelUp() {
    // strokeCount가 10의 배수가 되면 레벨 증가
    if (strokeCount > 0 && strokeCount % 10 === 0) {
        previousSpeedLevel = speedLevel;
        speedLevel++;
        // levelUpGlow = 1.0; // 레벨업 이펙트 시작 - 주석처리
        
        // 레벨업 시 눈 입자 양 증가 (점진적 처리로 성능 부하 분산) - 주석처리
        // 즉시 실행하지 않고, 다음 몇 프레임에 걸쳐 점진적으로 증가
        // 이렇게 하면 레벨업 직후 렉이 발생하지 않음
        // setTimeout(() => {
        //     updateSnowParticleCount();
        // }, 100); // 레벨업 후 100ms 지연 (게임 플레이에 영향 없음)
        
        // UI 업데이트 (textContent만 변경)
        updateLevelDisplay();
    }
}

// 레벨에 따른 기본 속도 계산
function getBaseSpeedForLevel(level) {
    return BASE_SPEED + (level - 1) * 0.2; // 레벨당 0.2씩 증가
}

// 레벨에 따른 최대 속도 계산
function getMaxSpeedForLevel(level) {
    return MAX_SPEED + (level - 1) * 0.5; // 레벨당 0.5씩 증가
}

// 눈 입자 양 업데이트 함수 (최적화: 점진적 증가로 성능 부하 분산) - 주석처리
// let particleUpdatePending = false; // 파티클 업데이트 중복 방지 플래그
// let targetParticleCount = 5000; // 목표 파티클 수

/*function updateSnowParticleCount() {
    if (!scene || !scene.userData.snowParticles || particleUpdatePending) return;
    
    const baseParticleCount = 5000;
    const levelMultiplier = 1 + (speedLevel - 1) * 0.2; // 레벨당 20% 증가
    targetParticleCount = Math.floor(baseParticleCount * levelMultiplier);
    
    // 파티클 수가 실제로 변경될 때만 업데이트 (불필요한 작업 방지)
    const particles = scene.userData.snowParticles;
    const geometry = particles.geometry;
    const currentCount = geometry.attributes.position.count;
    
    if (targetParticleCount === currentCount || targetParticleCount <= 0) {
        return; // 변경 불필요
    }
    
    // 성능 최적화: 파티클 수 증가를 여러 프레임에 걸쳐 점진적으로 처리
    // 레벨업 직후 즉시 실행하지 않고, 다음 몇 프레임에 걸쳐 분산 처리
    particleUpdatePending = true;
    
    // 다음 프레임에 실행 (레벨업 시점의 부하 분산)
    requestAnimationFrame(() => {
        if (!scene || !scene.userData.snowParticles) {
            particleUpdatePending = false;
            return;
        }
        
        // 파티클 수가 크게 증가하는 경우, 점진적으로 증가
        const particles = scene.userData.snowParticles;
        const geometry = particles.geometry;
        const currentCount = geometry.attributes.position.count;
        const increaseAmount = targetParticleCount - currentCount;
        
        // 한 번에 최대 1000개씩만 증가 (성능 부하 분산)
        const stepSize = Math.min(1000, Math.abs(increaseAmount));
        const newCount = increaseAmount > 0 
            ? currentCount + stepSize 
            : Math.max(5000, currentCount - stepSize);
        
        if (newCount !== currentCount && newCount > 0) {
            // 새로운 geometry 생성
            const newGeometry = new THREE.BufferGeometry();
            const positions = new Float32Array(newCount * 3);
            const velocities = new Float32Array(newCount * 3);
            const sizes = new Float32Array(newCount);
            
            // 기존 파티클 데이터 재사용
            const oldPositions = geometry.attributes.position;
            const oldVelocities = scene.userData.snowVelocities;
            
            // 성능 최적화: 기존 데이터 재사용 우선
            for (let i = 0; i < newCount; i++) {
                const i3 = i * 3;
                
                if (i < currentCount && oldPositions) {
                    // 기존 파티클 재사용
                    positions[i3] = oldPositions.getX(i);
                    positions[i3 + 1] = oldPositions.getY(i);
                    positions[i3 + 2] = oldPositions.getZ(i);
                    
                    if (oldVelocities && i3 < oldVelocities.length) {
                        velocities[i3] = oldVelocities[i3];
                        velocities[i3 + 1] = oldVelocities[i3 + 1];
                        velocities[i3 + 2] = oldVelocities[i3 + 2];
                    } else {
                        velocities[i3] = (Math.random() - 0.5) * 0.5;
                        velocities[i3 + 1] = -Math.random() * 0.5 - 0.3;
                        velocities[i3 + 2] = 1.5 + Math.random() * 1.0;
                    }
                } else {
                    // 새로운 파티클 생성
                    positions[i3] = (Math.random() - 0.5) * 200;
                    positions[i3 + 1] = Math.random() * 100 + 10;
                    positions[i3 + 2] = -50 - Math.random() * 100;
                    
                    velocities[i3] = (Math.random() - 0.5) * 0.5;
                    velocities[i3 + 1] = -Math.random() * 0.5 - 0.3;
                    velocities[i3 + 2] = 1.5 + Math.random() * 1.0;
                }
                
                sizes[i] = Math.random() * 0.15 + 0.05;
            }
            
            newGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
            newGeometry.setAttribute('size', new THREE.BufferAttribute(sizes, 1));
            
            // 기존 geometry dispose 처리
            if (particles.geometry) {
                particles.geometry.dispose();
            }
            particles.geometry = newGeometry;
            
            // 속도 배열 업데이트
            scene.userData.snowVelocities = velocities;
            scene.userData.snowPositions = positions;
            
            // 목표 파티클 수에 도달하지 않았으면 다음 프레임에 계속 증가
            if (newCount < targetParticleCount) {
                particleUpdatePending = false; // 다음 프레임에 계속 진행
                // requestAnimationFrame(() => updateSnowParticleCount());
            } else {
                particleUpdatePending = false; // 완료
            }
        } else {
            particleUpdatePending = false;
        }
    });
}*/

// Three.js 로드 확인 및 초기화
function checkThreeJSAndInit() {
    if (typeof THREE === 'undefined') {
        // Three.js 라이브러리 로드 확인 (console.log 제거)
        // Three.js가 로드될 때까지 재시도
        setTimeout(checkThreeJSAndInit, 100);
        return;
    }
    
    // DOM이 준비될 때까지 대기
    const container = document.getElementById('threejs-container');
    if (!container) {
        // Three.js 컨테이너 확인 (console.log 제거)
        setTimeout(checkThreeJSAndInit, 100);
        return;
    }
    
    // 컨테이너가 보이는지 확인
    if (container.clientWidth === 0 || container.clientHeight === 0) {
        // Three.js 컨테이너 크기 확인 (console.log 제거)
        setTimeout(checkThreeJSAndInit, 100);
        return;
    }
    
    // 초기화 실행
    setTimeout(() => {
        initThreeJS();
    }, 200); // 충분한 지연으로 모든 리소스 로드 보장
}

// 페이지 로드 완료 후 초기화 시도
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
        checkThreeJSAndInit();
    });
} else {
    // 이미 로드되었으면 바로 시도
    checkThreeJSAndInit();
}

// 게임 상태 변수
let gameStartTime;
let gameDifficulty = 'normal';



// 캔버스 크기 설정 (우측 상단 작은 미러 창 크기)
canvas.width = 240;
canvas.height = 180;

// 매트로놈 관련 코드 제거됨

// 로컬 스토리지에서 점수 관리
function saveScore(name, score) {
  try {
    let scores = JSON.parse(localStorage.getItem('fruitGameScores')) || [];
    scores.push({
      name: name || "익명",
      score: score,
      timestamp: new Date().getTime()
    });
    
    // 점수 내림차순 정렬
    scores.sort((a, b) => b.score - a.score);
    
    // 상위 100개만 저장
    scores = scores.slice(0, 100);
    
    localStorage.setItem('fruitGameScores', JSON.stringify(scores));
    showRanking();
  } catch (error) {
    // 점수 저장 오류 (console.log 제거)
  }
}

// 랭킹 표시
function showRanking() {
  try {
    let scores = JSON.parse(localStorage.getItem('fruitGameScores')) || [];
    let html = "";
    
    // 상위 5개만 표시
    scores.slice(0, 5).forEach((data, index) => {
      html += `
        <div class="ranking-item">
          <div>${data.name}</div>
          <div>점수: ${data.score}</div>
        </div>
      `;
    });
    
    rankEl.innerHTML = `
      <div class="ranking-title">🏆 TOP 5</div>
      ${html}
    `;
  } catch (error) {
    // 랭킹 표시 오류 (console.log 제거)
    rankEl.innerHTML = "<div class='ranking-title'>랭킹 로딩 실패</div>";
  }
}

// 난이도 설정
const difficultySettings = {
    easy: {
        timeLimit: 90,  // 더 긴 시간
        scoreMultiplier: 1
    },
    normal: {
        timeLimit: 60,
        scoreMultiplier: 1.5
    },
    hard: {
        timeLimit: 45,
        scoreMultiplier: 2
    }
};

const difficultyDescriptions = {
    easy: "편안한 난이도로 스키를 즐길 수 있습니다.",
    normal: "균형잡힌 난이도로 적당한 운동 강도를 제공합니다.",
    hard: "높은 집중력과 정확성이 필요합니다!"
};

// 무릎 각도 계산 함수
function calculateAngle(point1, point2, point3) {
    const vector1 = {
        x: point1.x - point2.x,
        y: point1.y - point2.y
    };
    const vector2 = {
        x: point3.x - point2.x,
        y: point3.y - point2.y
    };
    
    const dot = vector1.x * vector2.x + vector1.y * vector2.y;
    const mag1 = Math.sqrt(vector1.x * vector1.x + vector1.y * vector1.y);
    const mag2 = Math.sqrt(vector2.x * vector2.x + vector2.y * vector2.y);
    
    const angle = Math.acos(dot / (mag1 * mag2));
    return (angle * 180) / Math.PI;
}

// 스쿼트 자세 감지 함수
function detectSquat(poseLandmarks) {
    if (!poseLandmarks) return { isSquat: false, squatDepth: 0 };
    
    const leftHip = poseLandmarks[23];
    const rightHip = poseLandmarks[24];
    const leftKnee = poseLandmarks[25];
    const rightKnee = poseLandmarks[26];
    const leftAnkle = poseLandmarks[27];
    const rightAnkle = poseLandmarks[28];
    
    if (!leftHip || !rightHip || !leftKnee || !rightKnee || !leftAnkle || !rightAnkle) {
        return { isSquat: false, squatDepth: 0 };
    }
    
    // 무릎 각도 계산
    const leftKneeAngle = calculateAngle(leftHip, leftKnee, leftAnkle);
    const rightKneeAngle = calculateAngle(rightHip, rightKnee, rightAnkle);
    const avgKneeAngle = (leftKneeAngle + rightKneeAngle) / 2;
    
    // 엉덩이 높이 (Y 좌표가 클수록 아래쪽)
    const hipHeight = (leftHip.y + rightHip.y) / 2;
    
    // 스쿼트 판정: 무릎 각도가 120도 미만이면 스쿼트
    const isSquat = avgKneeAngle < 120;
    
    // 스쿼트 깊이 계산 (0-1 범위)
    const squatDepth = Math.max(0, Math.min(1, (180 - avgKneeAngle) / 90));
    
    return { isSquat, squatDepth, kneeAngle: avgKneeAngle, hipHeight };
}

// URL에서 난이도 가져오기
const urlParams = new URLSearchParams(window.location.search);
const difficultyParam = urlParams.get('difficulty') || 'medium';
// 난이도 매핑: easy -> easy, medium -> normal, hard -> hard
const difficultyMap = {
    'easy': 'easy',
    'medium': 'normal',
    'hard': 'hard'
};
const currentDifficulty = difficultyMap[difficultyParam] || 'normal';
const settings = difficultySettings[currentDifficulty] || difficultySettings['normal'];

// gameDifficulty 변수 업데이트
gameDifficulty = currentDifficulty;


// ✅ 파티클 클래스
class Particle {
  constructor(x, y, color) {
    this.x = x;
    this.y = y;
    this.color = color;
    this.size = Math.random() * 3 + 2;
    this.speedX = (Math.random() - 0.5) * 8;
    this.speedY = (Math.random() - 0.5) * 8;
    this.alpha = 1;
  }

  update() {
    this.x += this.speedX;
    this.y += this.speedY;
    this.alpha -= 0.02;
    this.speedX *= 0.99;
    this.speedY *= 0.99;
  }

  draw() {
    ctx.save();
    ctx.globalAlpha = this.alpha;
    ctx.beginPath();
    ctx.arc(this.x, this.y, this.size, 0, Math.PI * 2);
    ctx.fillStyle = this.color;
    ctx.fill();
    ctx.restore();
  }
}

let particles = [];


// 매트로놈 관련 함수 제거됨


// ✅ 게임 시작
function startGame() {
  isPlaying = true;
  score = 0;
  timeLeft = settings.timeLimit;
  particles = [];
  
  // 게임 통계 초기화
  gameStartTime = Date.now();
  
  // Three.js 배경 확인 (초기화되지 않았다면 재시도)
  if (!scene || !renderer || !camera3D) {
    // Three.js 재초기화 시도 (console.log 제거)
    // 기존 scene 정리
    if (scene) {
      while(scene.children.length > 0) {
        scene.remove(scene.children[0]);
      }
    }
    scene = null;
    camera3D = null;
    renderer = null;
    trees = [];
    terrainChunks = [];
    
    // 재초기화
    setTimeout(() => {
      checkThreeJSAndInit();
    }, 100);
  }
  
  // 초기 속도 설정
  // 게임 시작 시 속도 변수 초기화
  currentSpeed = 0;
  speedBoost = 0;
  targetSpeed = 0; // lerp용 목표 속도 초기화
  lastDownstrokeTime = { left: 0, right: 0 };
  totalDistance = 0; // 이동 거리 초기화
  setPlayerSpeed(0); // 초기 속도 0
  
  // 레벨 시스템 초기화
  strokeCount = 0;
  speedLevel = 1;
  previousSpeedLevel = 1;
  levelUpGlow = 0;
  lastActionTime = Date.now();
  
  // 레벨 표시 UI 생성 및 표시
  createLevelDisplay();
  updateLevelDisplay();
  if (levelDisplayElement) {
    levelDisplayElement.style.display = 'flex';
  }
  // 레벨업 이펙트 표시 - 주석처리
  // if (levelUpGlowElement) {
  //   levelUpGlowElement.style.display = 'block';
  // }
  
  scoreText.textContent = "점수: 0";
  startScreen.style.display = "none";
  retryBtn.style.display = "none";
  rankEl.classList.remove('show');  // 랭킹 숨기기
  
  // 이전 타이머들 제거
  if (gameTimer) clearInterval(gameTimer);
  
  // 게임 타이머
  gameTimer = setInterval(() => {
    timeLeft--;
    timerText.textContent = "남은 시간: " + timeLeft + "초";
    
    if (timeLeft <= 0) {
      endGame();
    }
  }, 1000);
}

// ✅ 게임 종료
function endGame() {
  isPlaying = false;
  clearInterval(gameTimer);
  // 매트로놈 제거됨
  
  // 속도 정지
  currentSpeed = 0;
  speedBoost = 0;
  targetSpeed = 0; // lerp용 목표 속도 초기화
  setPlayerSpeed(0);
  
  // 레벨 표시 숨기기
  if (levelDisplayElement) {
    levelDisplayElement.style.display = 'none';
  }
  // 레벨업 이펙트 숨기기 - 주석처리
  // if (levelUpGlowElement) {
  //   levelUpGlowElement.style.display = 'none';
  // }
  
  // 게임 통계 계산
  const gameEndTime = Date.now();
  const playTime = Math.round((gameEndTime - gameStartTime) / 1000); // 초 단위
  const accuracy = totalCuts > 0 ? Math.round((successfulCuts / totalCuts) * 100) : 0;
  const tempo = totalCuts > 0 ? Math.round(totalCuts / (playTime / 60)) : 0; // 분당 컷 수
  
  // 로그인된 사용자인지 확인
  let userName = null;
  
  try {
    // Firebase Auth에서 현재 사용자 확인
    if (firebase.auth().currentUser) {
      const user = firebase.auth().currentUser;
      userName = user.displayName || user.email.split('@')[0];
      // 로그인된 사용자 확인 (console.log 제거)
      
      // 상세 게임 기록 저장
      saveDetailedGameRecord(user.uid, {
        gameName: '무릎 리프팅 게임',
        score: score,
        playTime: playTime,
        accuracy: accuracy,
        tempo: tempo,
        totalCuts: totalCuts,
        successfulCuts: successfulCuts,
        missedCuts: missedCuts,
        difficulty: gameDifficulty,
        timestamp: new Date().toISOString()
      });
    } else {
      // 로컬 스토리지에서 사용자 정보 확인
      const userInfo = localStorage.getItem('userInfo');
      if (userInfo) {
        const userData = JSON.parse(userInfo);
        userName = userData.username || userData.email?.split('@')[0];
        // 로컬 사용자 정보 확인 (console.log 제거)
      }
    }
  } catch (error) {
    // 사용자 정보 확인 오류 (console.log 제거)
  }

  if (userName) {
    // 로그인된 사용자인 경우 자동으로 점수 저장
    // 로그인된 사용자 점수 저장 (console.log 제거)
    saveScore(userName, score);
    rankEl.classList.add('show');  // 랭킹 표시
  } else {
    // 로그인되지 않은 사용자인 경우 이름 입력 요청
    const name = prompt("이름을 입력하세요:");
    if (name) {
      saveScore(name, score);
      rankEl.classList.add('show');  // 랭킹 표시
    }
  }
  
  showGameEndButtons();
}

// 상세 게임 기록 저장
async function saveDetailedGameRecord(userId, gameData) {
  try {
    const db = firebase.firestore();
    
    // 게임 기록 컬렉션에 저장
    await db.collection('users').doc(userId).collection('gameRecords').add({
      ...gameData,
      createdAt: firebase.firestore.FieldValue.serverTimestamp()
    });
    
    // 상세 게임 기록 저장 완료 (console.log 제거)
  } catch (error) {
    // 게임 기록 저장 실패 (console.log 제거)
  }
}

// ✅ 게임 종료 후 버튼들 표시
function showGameEndButtons() {
  // 기존 다시하기 버튼 숨기기
  retryBtn.style.display = "none";
  
  // 게임선택 버튼 생성
  const gameSelectBtn = document.createElement('button');
  gameSelectBtn.textContent = '🎮 게임선택';
  gameSelectBtn.className = 'game-select-btn';
  gameSelectBtn.style.cssText = `
    background: linear-gradient(45deg, #667eea, #764ba2);
    color: white;
    border: none;
    padding: 15px 30px;
    border-radius: 25px;
    font-size: 16px;
    font-weight: bold;
    cursor: pointer;
    margin: 10px;
    box-shadow: 0 4px 15px rgba(0,0,0,0.2);
    transition: all 0.3s ease;
  `;
  gameSelectBtn.onclick = () => {
    window.location.href = '../FEGhtml/fotal.html';
  };
  
  // 다시하기 버튼 생성 (가이드 없이)
  const retryBtnNew = document.createElement('button');
  retryBtnNew.textContent = '🔄 다시하기';
  retryBtnNew.className = 'retry-btn-new';
  retryBtnNew.style.cssText = `
    background: linear-gradient(45deg, #f093fb, #f5576c);
    color: white;
    border: none;
    padding: 15px 30px;
    border-radius: 25px;
    font-size: 16px;
    font-weight: bold;
    cursor: pointer;
    margin: 10px;
    box-shadow: 0 4px 15px rgba(0,0,0,0.2);
    transition: all 0.3s ease;
  `;
  retryBtnNew.onclick = () => {
    // 가이드 화면 표시
    showGuide();
    
    // 게임 상태 초기화
    score = 0;
    isPlaying = true;
    particles = [];
    
    // 버튼들 숨기기
    gameSelectBtn.style.display = 'none';
    retryBtnNew.style.display = 'none';
  };
  
  // 버튼들을 화면에 추가
  const gameWrapper = document.getElementById('gameWrapper');
  if (gameWrapper) {
    gameWrapper.appendChild(gameSelectBtn);
    gameWrapper.appendChild(retryBtnNew);
  }
}

// ✅ Mediapipe Pose 설정
const pose = new Pose({
  locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/pose/${file}`,
});

pose.setOptions({
  modelComplexity: 1,
  smoothLandmarks: true,
  enableSegmentation: false,
  smoothSegmentation: true,
  minDetectionConfidence: 0.5,
  minTrackingConfidence: 0.5,
});

// ✅ Mediapipe Hands 설정
const hands = new Hands({
  locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`,
});

hands.setOptions({
  maxNumHands: 2,
  modelComplexity: 1,
  minDetectionConfidence: 0.3, // 감도 향상 (0.5 -> 0.3)
  minTrackingConfidence: 0.3,   // 감도 향상 (0.5 -> 0.3)
});

// MediaPipe Hands 결과 처리 (손 랜드마크를 전역 변수에 저장)
hands.onResults((results) => {
  // 데이터 유효성 검사: multiHandedness와 multiHandLandmarks가 모두 존재하고 길이가 0보다 클 때만 처리
  if (results.multiHandedness && results.multiHandedness.length > 0 && 
      results.multiHandLandmarks && results.multiHandLandmarks.length > 0) {
    
    handLandmarks = results.multiHandLandmarks; // 여러 손 지원
    handHandedness = results.multiHandedness; // Right/Left 구분
    
    // 명시적 객체 지정: label을 직접 대조해서 매칭
    results.multiHandedness.forEach((handedness, i) => {
      // 유효성 검사: landmarks가 존재하는지 확인
      if (!results.multiHandLandmarks || !results.multiHandLandmarks[i]) return;
      
      const landmarks = results.multiHandLandmarks[i];
      if (!landmarks || landmarks.length === 0) return;
      
      // 가상 손 모델 제거됨 - 손 랜드마크는 여전히 저장되지만 3D 모델은 표시하지 않음
    });
  } else {
    // 손이 감지되지 않으면 null로 설정
    handLandmarks = null;
    handHandedness = null;
  }
});

// MediaPipe 결과 처리 (Three.js 렌더링과 독립적으로 실행)
// 이 함수는 작은 미러 창(canvas)에만 그리므로 Three.js 배경 렌더링을 방해하지 않음
pose.onResults((results) => {
  // 작은 미러 창(canvas)에만 그리기 (Three.js와 독립적)
  ctx.save();
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  
  // 카메라 배경 그리기 (거울 모드)
  ctx.translate(canvas.width, 0);
  ctx.scale(-1, 1);
  ctx.drawImage(results.image, 0, 0, canvas.width, canvas.height);
  ctx.restore();
  
  // 게임 요소들을 위한 새로운 컨텍스트
  ctx.save();
  ctx.translate(canvas.width, 0);
  ctx.scale(-1, 1);
  
  if (isPlaying) {
    // 파티클 업데이트 및 그리기
    particles = particles.filter(p => p.alpha > 0);
    particles.forEach(particle => {
      particle.update();
      particle.draw();
    });
  }

   if (results.poseLandmarks) {
     // 팔 휘두르기 감지 및 속도 조절 (스키 게임)
     detectArmSwing(results.poseLandmarks);
     
     // 상체 기울기 감지 (상급 난이도용)
     if (gameDifficulty === 'hard') {
         detectShoulderTilt(results.poseLandmarks);
     }
     
     // 스쿼트 감지 (매트로놈 타이밍 체크 제거됨)
     const squatState = detectSquat(results.poseLandmarks);
     
     // 무릎 각도 계산
     const leftKnee = results.poseLandmarks[25];
     const rightKnee = results.poseLandmarks[26];
     const leftHip = results.poseLandmarks[23];
     const rightHip = results.poseLandmarks[24];
     const leftAnkle = results.poseLandmarks[27];
     const rightAnkle = results.poseLandmarks[28];
     
     let isSquatPosition = false;
     let poseColor = "#00fff2"; // 기본 파란색
     
     // 무릎 각도 계산 (90도 근처인지 확인)
     if (leftKnee && leftHip && leftAnkle && rightKnee && rightHip && rightAnkle) {
       const leftKneeAngle = calculateAngle(leftHip, leftKnee, leftAnkle);
       const rightKneeAngle = calculateAngle(rightHip, rightKnee, rightAnkle);
       
       // 무릎이 90도 근처 (80-100도)에 있으면 스쿼드 자세
       if ((leftKneeAngle >= 80 && leftKneeAngle <= 100) || 
           (rightKneeAngle >= 80 && rightKneeAngle <= 100)) {
         isSquatPosition = true;
         poseColor = "#00FF00"; // 초록색
       }
     }
     
     // 포즈 랜드마크를 캔버스 좌표로 변환 (오프셋 제거)
     const canvasLandmarks = results.poseLandmarks.map(landmark => ({
       x: landmark.x * canvas.width,
       y: landmark.y * canvas.height
     }));
     
     // 포즈 연결선 직접 그리기
     const poseConnections = [
       [11, 12], [11, 13], [11, 23], [12, 14], [12, 24], [13, 15], [14, 16],
       [15, 17], [16, 18], [15, 19], [16, 20], [15, 21], [16, 22],
       [17, 19], [18, 20], [19, 21], [20, 22], [23, 24], [23, 25], [24, 26],
       [25, 27], [26, 28], [27, 29], [28, 30], [27, 31], [28, 32],
       [29, 31], [30, 32]
     ];
     
     ctx.strokeStyle = poseColor;
     ctx.lineWidth = 3;
     ctx.lineCap = "round";
     
     poseConnections.forEach(([startIdx, endIdx]) => {
       const startPoint = canvasLandmarks[startIdx];
       const endPoint = canvasLandmarks[endIdx];
       
       if (startPoint && endPoint) {
         ctx.beginPath();
         ctx.moveTo(startPoint.x, startPoint.y);
         ctx.lineTo(endPoint.x, endPoint.y);
         ctx.stroke();
       }
     });
     
     // 포즈 랜드마크 직접 그리기
     canvasLandmarks.forEach((landmark, index) => {
       if (landmark) {
         ctx.beginPath();
         ctx.arc(landmark.x, landmark.y, 4, 0, Math.PI * 2);
         ctx.fillStyle = poseColor;
         ctx.fill();
         
         ctx.beginPath();
         ctx.arc(landmark.x, landmark.y, 4, 0, Math.PI * 2);
         ctx.strokeStyle = "#ffffff";
         ctx.lineWidth = 1;
         ctx.stroke();
       }
     });
     
     // 스쿼드 자세일 때 메시지 표시
     if (isSquatPosition) {
       ctx.fillStyle = "#00FF00";
       ctx.font = "bold 24px Arial";
       ctx.textAlign = "center";
       ctx.fillText("하체를 올리세요!", canvas.width / 2, 50);
     }
   }

  ctx.restore();
});

// ✅ 카메라 시작
const camera = new Camera(video, {
  onFrame: async () => {
    await pose.send({ image: video });
    await hands.send({ image: video }); // Hands도 함께 처리
  },
  width: 1200,
  height: 800,
});

camera.start();

// ✅ 이벤트 리스너
startBtn.onclick = () => {
  try {
    // 자동으로 가이드 화면 표시
    showGuide();
  } catch (error) {
    // 가이드 표시 오류 (console.log 제거)
    // 가이드 실패 시 바로 게임 시작
    showDifficultyDescription();
    startGame();
  }
};

// 가이드 닫기 버튼 이벤트 리스너
closeGuideBtn.onclick = () => {
  hideGuide();
  // 가이드에서 게임 시작 버튼을 눌렀을 때 바로 게임 시작
  showDifficultyDescription();
  startGame();
};

retryBtn.addEventListener('click', () => {
  startScreen.style.display = "flex";
  retryBtn.style.display = "none";
});

// 랭킹 토글 버튼
rankingBtn.addEventListener('click', () => {
  rankEl.classList.toggle('show');
});

// 초기 랭킹 표시 (숨김 상태로)
showRanking();

// 가이드 화면 보여주기
function showGuide() {
    guideScreen.style.display = "flex";
    setTimeout(() => {
        guideScreen.style.opacity = "1";
    }, 10);
}

// 가이드 화면 숨기기
function hideGuide() {
    guideScreen.style.opacity = "0";
    setTimeout(() => {
        guideScreen.style.display = "none";
    }, 500);
}

// 난이도 설명 표시
function showDifficultyDescription() {
    const description = document.createElement('div');
    description.className = 'difficulty-description';
    description.textContent = difficultyDescriptions[currentDifficulty];
    description.style.cssText = `
        position: absolute;
        top: 50%;
        left: 50%;
        transform: translate(-50%, 100px);
        background: rgba(0, 0, 0, 0.8);
        color: #00fff2;
        padding: 10px 20px;
        border-radius: 10px;
        font-size: 1.2em;
        text-align: center;
        z-index: 101;
        white-space: nowrap;
    `;
    startScreen.appendChild(description);
    
    // 3초 후 설명 제거
    setTimeout(() => {
        description.style.opacity = '0';
        setTimeout(() => description.remove(), 500);
    }, 3000);
}