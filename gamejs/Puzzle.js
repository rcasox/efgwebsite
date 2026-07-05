// DOM 요소들
const video = document.getElementById("video");
const canvas = document.getElementById("canvas");
const ctx = canvas.getContext("2d");
const threeCanvas = document.getElementById("threeCanvas");

// Three.js 설정
let scene, camera, renderer;
let puzzleFrame = null; // 퍼즐 틀
let puzzlePieces = []; // 퍼즐 조각 배열
let placedPieces = new Set(); // 배치된 조각 추적
let selectedPiece = null; // 현재 선택된 조각
let fingerPosition = null; // 손가락 위치

// MediaPipe 변수
let hands = null;
let cameraMediaPipe = null;

// 힌트 변수
let isHintActive = false;
let slotNumberSprites = []; // 슬롯 번호 스프라이트
let pieceNumberSprites = []; // 조각 번호 스프라이트

// 캔버스 크기 설정
canvas.width = 1200;
canvas.height = 800;

// 퍼즐 설정
// 난이도별 설정
function getPuzzleConfig(level) {
    if (level === 1) {
        return {
            size: 2,      // 2x2 퍼즐
            pieceSize: 2.5,  // 조각 크기
            spacing: 1.0     // 조각 간격 (1.0 = 기본)
        };
    } else if (level === 2) {
        return {
            size: 3,      // 3x3 퍼즐
            pieceSize: 2.0,  // 조각 크기
            spacing: 1.0     // 조각 간격
        };
    } else if (level === 3) {
        return {
            size: 4,      // 4x4 퍼즐
            pieceSize: 2.0,  // 조각 크기 (더 크게)
            spacing: 1.2     // 조각 간격 넓게 (1.2 = 더 넓게 분리)
        };
    } else {
        // 난이도 4 이상은 난이도 3과 동일
        return {
            size: 4,
            pieceSize: 2.0,
            spacing: 1.2
        };
    }
}

// 기본값 (난이도 1: 2x2)
let PUZZLE_SIZE = 2;
let PIECE_SIZE = 2.5;
let FRAME_SIZE = PUZZLE_SIZE * PIECE_SIZE;

// 게임 상태
let currentLevel = 1; // 현재 레벨
let isPuzzleComplete = false; // 퍼즐 완성 여부
let dropTimer = null; // 드랍 타이머
let dropStartTime = null; // 드랍 시작 시간
let isInDropZone = false; // 드랍 존에 있는지 여부
let gaugeElement = null; // 게이지 UI 요소
let wasGripping = false; // 이전 프레임의 집기 상태
let lastHintToggleTime = 0; // 마지막 힌트 토글 시간
const HINT_TOGGLE_COOLDOWN = 2000; // 2초 쿨다운 (밀리초) - 중복 터치 방지

// Three.js 초기화
function initThreeJS() {
    scene = new THREE.Scene();
    scene.background = null; // 투명 배경
    
    // 카메라 설정 - 평면으로 보이도록 위에서 내려다보기
    camera = new THREE.PerspectiveCamera(75, 1200 / 800, 0.1, 1000);
    camera.position.set(0, 12, 0); // 위에서 내려다보기
    camera.lookAt(0, 0, 0);
    
    // 렌더러 설정
    renderer = new THREE.WebGLRenderer({ 
        canvas: threeCanvas,
        alpha: true,
        antialias: true 
    });
    renderer.setSize(1200, 800);
    renderer.setClearColor(0x000000, 0);
    renderer.shadowMap.enabled = false;
    renderer.sortObjects = true; // renderOrder를 사용하기 위해 활성화
    
    // 조명 추가
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.7);
    scene.add(ambientLight);
    
    const directionalLight = new THREE.DirectionalLight(0xffffff, 0.9);
    directionalLight.position.set(0, 10, 0); // 위에서 내려다보는 조명
    scene.add(directionalLight);
    
    // 퍼즐 틀 생성
    createPuzzleFrame();
    
    // 퍼즐 조각 생성
    createPuzzlePieces();
    
    // 애니메이션 루프
    animate();
}

// 퍼즐 틀 생성
function createPuzzleFrame() {
    const frameGroup = new THREE.Group();
    
    // 난이도별 설정 적용
    const config = getPuzzleConfig(currentLevel);
    PUZZLE_SIZE = config.size;
    PIECE_SIZE = config.pieceSize;
    FRAME_SIZE = PUZZLE_SIZE * PIECE_SIZE * config.spacing;
    
    // 모든 난이도에서 네모 퍼즐판 사용
    createSquarePuzzleFrame(frameGroup);
    
    // 틀을 화면 중앙에 평면으로 배치
    frameGroup.position.set(0, 0, 0);
    scene.add(frameGroup);
    puzzleFrame = frameGroup;
    
    // 각 조각의 올바른 위치 계산 (틀 내부)
    createPuzzleSlots();
}

// 네모 퍼즐판 생성
function createSquarePuzzleFrame(frameGroup) {
    // 틀의 바닥 (회색) - 평면으로 변경
    const floorGeometry = new THREE.PlaneGeometry(FRAME_SIZE, FRAME_SIZE);
    const floorMaterial = new THREE.MeshStandardMaterial({ 
        color: 0x888888,
        roughness: 0.8
    });
    const floor = new THREE.Mesh(floorGeometry, floorMaterial);
    floor.rotation.x = -Math.PI / 2; // 평면을 수평으로
    floor.position.y = 0;
    floor.receiveShadow = true;
    floor.renderOrder = 0; // 퍼즐 조각보다 아래에 렌더링
    frameGroup.add(floor);
    
    // 틀의 테두리 (검은색) - 평면에 맞게 얇게
    const borderHeight = 0.1; // 테두리 높이
    const borderThickness = 0.15;
    
    // 상하좌우 테두리
    const borders = [
        { pos: [0, borderHeight/2, FRAME_SIZE/2], size: [FRAME_SIZE, borderHeight, borderThickness] }, // 위
        { pos: [0, borderHeight/2, -FRAME_SIZE/2], size: [FRAME_SIZE, borderHeight, borderThickness] }, // 아래
        { pos: [FRAME_SIZE/2, borderHeight/2, 0], size: [borderThickness, borderHeight, FRAME_SIZE] }, // 오른쪽
        { pos: [-FRAME_SIZE/2, borderHeight/2, 0], size: [borderThickness, borderHeight, FRAME_SIZE] } // 왼쪽
    ];
    
    const borderMaterial = new THREE.MeshStandardMaterial({ color: 0x333333 });
    borders.forEach(border => {
        const borderGeometry = new THREE.BoxGeometry(...border.size);
        const borderMesh = new THREE.Mesh(borderGeometry, borderMaterial);
        borderMesh.position.set(...border.pos);
        borderMesh.renderOrder = 0; // 퍼즐 조각보다 아래에 렌더링
        frameGroup.add(borderMesh);
    });
}

// 사과 모양 퍼즐판 생성
function createApplePuzzleFrame(frameGroup) {
    const appleRadius = FRAME_SIZE * 0.6; // 사과 반지름
    const segments = 32; // 원형 세그먼트 수
    
    // 사과 모양 Shape 생성 (위쪽이 약간 들어간 타원형)
    const appleShape = new THREE.Shape();
    
    // 사과 윤곽선 그리기 (타원형 기반, 위쪽이 약간 들어감)
    const points = [];
    for (let i = 0; i <= segments; i++) {
        const angle = (i / segments) * Math.PI * 2;
        let radius = appleRadius;
        
        // 위쪽 부분(0도 근처)을 약간 들어가게
        if (angle < Math.PI / 6 || angle > Math.PI * 11 / 6) {
            radius *= 0.85; // 위쪽 30도는 약간 작게
        }
        
        const x = Math.cos(angle) * radius;
        const y = Math.sin(angle) * radius;
        
        if (i === 0) {
            appleShape.moveTo(x, y);
        } else {
            appleShape.lineTo(x, y);
        }
        points.push({ x, y });
    }
    appleShape.closePath();
    
    // 사과 바닥 생성
    const floorGeometry = new THREE.ShapeGeometry(appleShape);
    const floorMaterial = new THREE.MeshStandardMaterial({ 
        color: 0xff6b6b, // 사과 빨간색
        roughness: 0.8
    });
    const floor = new THREE.Mesh(floorGeometry, floorMaterial);
    floor.rotation.x = -Math.PI / 2; // 평면을 수평으로
    floor.position.y = 0;
    floor.receiveShadow = true;
    floor.renderOrder = 0;
    frameGroup.add(floor);
    
    // 사과 테두리 생성 (원형 테두리)
    const borderHeight = 0.1;
    const borderThickness = 0.15;
    
    // 원형 테두리 (여러 개의 작은 박스로 구성)
    const borderSegments = 32;
    const borderMaterial = new THREE.MeshStandardMaterial({ color: 0x8b0000 }); // 진한 빨강
    
    for (let i = 0; i < borderSegments; i++) {
        const angle = (i / borderSegments) * Math.PI * 2;
        let radius = appleRadius;
        
        // 위쪽 부분은 약간 작게
        if (angle < Math.PI / 6 || angle > Math.PI * 11 / 6) {
            radius *= 0.85;
        }
        
        const x = Math.cos(angle) * radius;
        const z = Math.sin(angle) * radius;
        
        // 테두리 박스 생성
        const borderGeometry = new THREE.BoxGeometry(borderThickness, borderHeight, borderThickness);
        const borderMesh = new THREE.Mesh(borderGeometry, borderMaterial);
        borderMesh.position.set(x, borderHeight/2, z);
        borderMesh.rotation.y = angle;
        borderMesh.renderOrder = 0;
        frameGroup.add(borderMesh);
    }
    
    // 사과 줄기 추가 (위쪽 중앙)
    const stemGeometry = new THREE.CylinderGeometry(0.1, 0.1, 0.3, 8);
    const stemMaterial = new THREE.MeshStandardMaterial({ color: 0x8b4513 }); // 갈색
    const stem = new THREE.Mesh(stemGeometry, stemMaterial);
    stem.position.set(0, 0.2, appleRadius * 0.85);
    stem.rotation.z = Math.PI / 6; // 약간 기울임
    frameGroup.add(stem);
}

// 퍼즐 슬롯 생성
function createPuzzleSlots() {
    window.puzzleSlots = [];
    // 어르신들이 구분하기 쉬운 명확한 색상
    const baseColors = [
        0xff0000, // 빨강 - 명확한 빨강
        0x0000ff, // 파랑 - 명확한 파랑
        0xffff00, // 노랑 - 명확한 노랑
        0x00ff00, // 초록 - 명확한 초록
        0xff8800, // 주황 - 명확한 주황
        0x8800ff, // 보라 - 명확한 보라
        0xff00ff, // 분홍 - 명확한 분홍
        0x00ffff, // 하늘색 - 명확한 하늘색
        0xff0088, // 자홍 - 명확한 자홍
        0x8b4513, // 갈색
        0xff1493, // 딥핑크
        0x00ced1, // 다크터키즈
        0xff6347, // 토마토
        0x9370db, // 미디엄퍼플
        0x20b2aa, // 라이트시그린
        0xffd700, // 골드
        0xdc143c, // 크림슨
        0x00fa9a, // 미디엄스프링그린
        0xff69b4, // 핫핑크
        0x4682b4, // 스틸블루
        0x32cd32, // 라임그린
        0xff4500, // 오렌지레드
        0x9932cc, // 다크바이올렛
        0x00bfff, // 딥스카이블루
        0xff1493  // 딥핑크
    ];
    
    // 색상을 랜덤하게 섞기 (새로운 퍼즐마다 다른 배치)
    const shuffledColors = [...baseColors].sort(() => Math.random() - 0.5);
    
    // 조각 수만큼 색상 배열 생성 (반복 사용)
    const totalPieces = PUZZLE_SIZE * PUZZLE_SIZE;
    const colors = [];
    for (let i = 0; i < totalPieces; i++) {
        colors.push(shuffledColors[i % shuffledColors.length]);
    }
    
    // 난이도에 따라 다른 배치 방식
    if (currentLevel === 1) {
        // 난이도 1: 네모 그리드 배치
        for (let row = 0; row < PUZZLE_SIZE; row++) {
            for (let col = 0; col < PUZZLE_SIZE; col++) {
                const i = row * PUZZLE_SIZE + col;
                const x = (col - (PUZZLE_SIZE - 1) / 2) * PIECE_SIZE;
                const z = (row - (PUZZLE_SIZE - 1) / 2) * PIECE_SIZE;
                const slotColor = colors[i] || 0xffffff;
                
                puzzleSlots.push({
                    row,
                    col,
                    x: x,
                    y: 0.15,
                    z: z,
                    occupied: false,
                    color: slotColor
                });
                
                createSlotGuide(x, z, slotColor, i);
            }
        }
    } else if (currentLevel === 2) {
        // 난이도 2: 3x3 네모 그리드 배치
        for (let row = 0; row < PUZZLE_SIZE; row++) {
            for (let col = 0; col < PUZZLE_SIZE; col++) {
                const i = row * PUZZLE_SIZE + col;
                const x = (col - (PUZZLE_SIZE - 1) / 2) * PIECE_SIZE;
                const z = (row - (PUZZLE_SIZE - 1) / 2) * PIECE_SIZE;
                const slotColor = colors[i] || 0xffffff;
                
                puzzleSlots.push({
                    row,
                    col,
                    x: x,
                    y: 0.15,
                    z: z,
                    occupied: false,
                    color: slotColor
                });
                
                createSlotGuide(x, z, slotColor, i);
            }
        }
    } else if (currentLevel === 3) {
        // 난이도 3: 4x4 넓은 간격 네모 그리드 배치 (점선 가이드가 확실히 분리되도록)
        const config = getPuzzleConfig(currentLevel);
        const spacing = config.spacing; // 조각 간격 (넓게)
        
        for (let row = 0; row < PUZZLE_SIZE; row++) {
            for (let col = 0; col < PUZZLE_SIZE; col++) {
                const i = row * PUZZLE_SIZE + col;
                // 넓은 간격으로 배치 (간격을 spacing으로 조절)
                const x = (col - (PUZZLE_SIZE - 1) / 2) * PIECE_SIZE * spacing;
                const z = (row - (PUZZLE_SIZE - 1) / 2) * PIECE_SIZE * spacing;
                const slotColor = colors[i % colors.length] || 0xffffff; // 색상 반복 사용
                
                puzzleSlots.push({
                    row,
                    col,
                    x: x,
                    y: 0.15,
                    z: z,
                    occupied: false,
                    color: slotColor
                });
                
                createSlotGuide(x, z, slotColor, i);
            }
        }
    }
}

// 슬롯 가이드 생성 (점선으로 표시)
function createSlotGuide(x, z, color, slotIndex) {
    const guideGroup = new THREE.Group();
    const guideHeight = 0.02; // 가이드 높이 (바닥 위에 살짝)
    
    // 난이도에 따라 가이드 크기 조정 (난이도 3은 더 크게)
    let guideSizeRatio = 0.9;
    if (currentLevel === 3) {
        guideSizeRatio = 0.85; // 난이도 3은 조각보다 조금 작게 (더 명확한 분리)
    }
    const pieceSize = PIECE_SIZE * guideSizeRatio;
    const edgesGeometry = new THREE.BoxGeometry(pieceSize, 0.05, pieceSize);
    
    const edges = new THREE.EdgesGeometry(edgesGeometry);
    
    // 점선 재질 (해당 조각의 색상으로) - 어르신들이 보기 쉽도록 더 선명하게
    // 난이도 3은 선 두께와 점선 크기를 더 크게
    const lineWidth = currentLevel === 3 ? 4 : 3;
    const dashSize = currentLevel === 3 ? 0.2 : 0.15;
    const lineMaterial = new THREE.LineDashedMaterial({
        color: color,
        linewidth: lineWidth, // 난이도 3은 선 두께 증가
        dashSize: dashSize, // 난이도 3은 점선 크기 증가
        gapSize: 0.05,
        transparent: true,
        opacity: currentLevel === 3 ? 0.8 : 0.7 // 난이도 3은 더 선명하게
    });
    
    // 점선을 만들기 위해 LineSegments 사용
    const line = new THREE.LineSegments(edges, lineMaterial);
    line.computeLineDistances(); // 점선을 위해 필요
    line.position.set(x, guideHeight, z);
    line.renderOrder = 0.3; // 퍼즐판 위, 조각 아래
    
    guideGroup.add(line);
    
    // 퍼즐을 집었을 때 "이 조각은 여기로" 표시용 (기본 숨김)
    const indicatorSize = pieceSize * 1.05;
    const indicatorGeo = new THREE.PlaneGeometry(indicatorSize, indicatorSize);
    const indicatorMat = new THREE.MeshBasicMaterial({
        color: 0xffff00,
        transparent: true,
        opacity: 0.45,
        depthTest: true,
        depthWrite: false
    });
    const targetIndicator = new THREE.Mesh(indicatorGeo, indicatorMat);
    targetIndicator.rotation.x = -Math.PI / 2;
    targetIndicator.position.set(x, guideHeight + 0.01, z);
    targetIndicator.visible = false;
    targetIndicator.renderOrder = 0.28;
    guideGroup.add(targetIndicator);
    
    scene.add(guideGroup);
    
    // 가이드 정보 저장 (나중에 조각이 배치되면 숨기기 위해)
    guideGroup.userData = {
        slotIndex: slotIndex,
        color: color,
        isOccupied: false,
        targetIndicator: targetIndicator
    };
    
    // 가이드 그룹을 전역에서 접근 가능하도록 저장
    if (!window.slotGuides) {
        window.slotGuides = [];
    }
    window.slotGuides.push(guideGroup);
}

// 퍼즐 조각 생성
function createPuzzlePieces() {
    // puzzleSlots에서 색상 정보 가져오기
    const colors = puzzleSlots.map(slot => slot.color);
    
    // 퍼즐판 주변에 배치 (판 뒤에는 배치하지 않음)
    const frameMargin = FRAME_SIZE / 2 + 1; // 퍼즐판 테두리 밖
    const spread = 6; // 퍼즐 조각들이 퍼져있는 범위
    const pieceHeight = 0.2; // 조각 높이
    const baseY = 0.15; // 조각 기본 Y 위치 (퍼즐판 위, 평면 기준)
    
    for (let i = 0; i < PUZZLE_SIZE * PUZZLE_SIZE; i++) {
        const row = Math.floor(i / PUZZLE_SIZE);
        const col = i % PUZZLE_SIZE;
        const color = colors[i] || 0xffffff;
        
        // 조각 생성 - 모든 난이도에서 네모 조각 사용
        const pieceHeight = 0.2; // 조각 높이
        const geometry = new THREE.BoxGeometry(PIECE_SIZE * 0.9, pieceHeight, PIECE_SIZE * 0.9);
        
        const material = new THREE.MeshStandardMaterial({ 
            color: color,
            metalness: 0.1, // 금속감 감소로 색상이 더 선명하게
            roughness: 0.3, // 거칠기 감소로 더 밝고 선명하게
            emissive: color, // 자체 발광 효과로 색상이 더 밝게
            emissiveIntensity: 0.2 // 발광 강도
        });
        const piece = new THREE.Mesh(geometry, material);
        
        piece.renderOrder = 1; // 퍼즐판보다 위에 렌더링
        
        // 퍼즐판 주변에만 배치 (판 내부에는 배치하지 않음, 겹치지 않도록)
        let randomX, randomZ;
        const minDistance = frameMargin; // 퍼즐판 테두리 밖 최소 거리
        const pieceSpacing = PIECE_SIZE * 1.2; // 조각 간 최소 거리 (겹치지 않도록)
        const maxAttempts = 100; // 최대 시도 횟수
        
        let attempts = 0;
        let positionFound = false;
        
        while (!positionFound && attempts < maxAttempts) {
            attempts++;
            
            // 판 주변에 배치 (4방향 중 하나 선택)
            const side = Math.floor(Math.random() * 4);
            const distance = minDistance + Math.random() * 2; // 판에서 1~3 거리
            
            switch(side) {
                case 0: // 위쪽
                    randomX = (Math.random() - 0.5) * FRAME_SIZE;
                    randomZ = distance;
                    break;
                case 1: // 아래쪽
                    randomX = (Math.random() - 0.5) * FRAME_SIZE;
                    randomZ = -distance;
                    break;
                case 2: // 오른쪽
                    randomX = distance;
                    randomZ = (Math.random() - 0.5) * FRAME_SIZE;
                    break;
                case 3: // 왼쪽
                    randomX = -distance;
                    randomZ = (Math.random() - 0.5) * FRAME_SIZE;
                    break;
            }
            
            // 이미 배치된 조각들과의 거리 확인
            let tooClose = false;
            for (let j = 0; j < puzzlePieces.length; j++) {
                const existingPiece = puzzlePieces[j];
                const dx = randomX - existingPiece.position.x;
                const dz = randomZ - existingPiece.position.z;
                const distance = Math.sqrt(dx * dx + dz * dz);
                
                if (distance < pieceSpacing) {
                    tooClose = true;
                    break;
                }
            }
            
            // 충분한 거리가 있으면 위치 확정
            if (!tooClose) {
                positionFound = true;
            }
        }
        
        // 최대 시도 횟수를 초과하면 강제로 배치 (겹칠 수 있지만 최소한 배치는 됨)
        if (!positionFound) {
            // 가장 멀리 떨어진 위치에 배치
            const side = Math.floor(i % 4);
            const distance = minDistance + 2;
            
            switch(side) {
                case 0: // 위쪽
                    randomX = (i % 3 - 1) * PIECE_SIZE * 1.5;
                    randomZ = distance;
                    break;
                case 1: // 아래쪽
                    randomX = (i % 3 - 1) * PIECE_SIZE * 1.5;
                    randomZ = -distance;
                    break;
                case 2: // 오른쪽
                    randomX = distance;
                    randomZ = (i % 3 - 1) * PIECE_SIZE * 1.5;
                    break;
                case 3: // 왼쪽
                    randomX = -distance;
                    randomZ = (i % 3 - 1) * PIECE_SIZE * 1.5;
                    break;
            }
        }
        
        // 조각들이 겹치지 않도록 Y 위치는 동일하게 유지
        const pieceY = baseY + pieceHeight / 2; // 조각 중심이 Y 위치
        
        piece.position.set(randomX, pieceY, randomZ);
        
        // 3D로 보이도록 약간의 랜덤 회전
        piece.rotation.x = (Math.random() - 0.5) * 0.2; // 약간의 X 회전
        piece.rotation.y = Math.random() * Math.PI * 2; // Y 회전
        piece.rotation.z = (Math.random() - 0.5) * 0.2; // 약간의 Z 회전
        
        // 조각 정보 저장 (틀 모양에 맞게 매핑)
        piece.userData = {
            id: i,
            row: row,
            col: col,
            correctX: puzzleSlots[i].x,
            correctY: puzzleSlots[i].y,
            correctZ: puzzleSlots[i].z,
            correctColor: puzzleSlots[i].color, // 올바른 위치의 색상
            currentColor: color, // 현재 조각의 색상
            originalPosition: { x: randomX, y: pieceY, z: randomZ },
            originalRotation: { x: piece.rotation.x, y: piece.rotation.y, z: piece.rotation.z },
            isPlaced: false,
            isSelected: false
        };
        
        scene.add(piece);
        puzzlePieces.push(piece);
    }
}

// 애니메이션 루프
function animate() {
    requestAnimationFrame(animate);
    
    // 힌트가 활성화되어 있으면 조각 번호 위치 업데이트
    if (isHintActive) {
        updatePieceNumbers();
    }
    
    // 선택된 조각을 손가락 위치로 이동
    if (selectedPiece && fingerPosition) {
        const worldPos = screenToWorld(fingerPosition.x, fingerPosition.y);
        if (worldPos) {
            const pieceHeight = 0.2;
            selectedPiece.position.x = worldPos.x;
            selectedPiece.position.y = 0.2 + pieceHeight / 2; // 조각이 항상 퍼즐판보다 위에 오도록
            selectedPiece.position.z = worldPos.z;
            // 선택된 조각은 다른 조각들보다 위에 보이도록
            selectedPiece.position.y += 0.1;
            
            // 올바른 위치 근처에 있는지 확인 (3초 유지 로직)
            checkDropZone(selectedPiece);
        }
    }
    
    renderer.render(scene, camera);
}

// 게이지 표시
function showGauge(piece) {
    if (!piece || !fingerPosition) return;
    
    // 게이지가 이미 있으면 제거
    if (gaugeElement) {
        hideGauge();
    }
    
    // 게이지 UI 생성
    gaugeElement = document.createElement('div');
    gaugeElement.id = 'dropGauge';
    gaugeElement.style.cssText = `
        position: fixed;
        width: 200px;
        height: 30px;
        background: rgba(0, 0, 0, 0.7);
        border: 3px solid #ffffff;
        border-radius: 15px;
        overflow: hidden;
        z-index: 10000;
        pointer-events: none;
    `;
    
    // 게이지 배경
    const gaugeBg = document.createElement('div');
    gaugeBg.style.cssText = `
        position: absolute;
        top: 0;
        left: 0;
        width: 100%;
        height: 100%;
        background: rgba(255, 255, 255, 0.2);
    `;
    gaugeElement.appendChild(gaugeBg);
    
    // 게이지 채움
    const gaugeFill = document.createElement('div');
    gaugeFill.id = 'gaugeFill';
    gaugeFill.style.cssText = `
        position: absolute;
        top: 0;
        left: 0;
        width: 0%;
        height: 100%;
        background: linear-gradient(90deg, #00ff00, #00cc00);
        transition: width 0.1s linear;
        box-shadow: 0 0 10px rgba(0, 255, 0, 0.5);
    `;
    gaugeElement.appendChild(gaugeFill);
    
    // 게이지 텍스트
    const gaugeText = document.createElement('div');
    gaugeText.style.cssText = `
        position: absolute;
        top: 50%;
        left: 50%;
        transform: translate(-50%, -50%);
        color: #ffffff;
        font-size: 16px;
        font-weight: bold;
        text-shadow: 2px 2px 4px rgba(0, 0, 0, 0.8);
        z-index: 1;
    `;
    gaugeText.textContent = '배치 중...';
    gaugeElement.appendChild(gaugeText);
    
    document.body.appendChild(gaugeElement);
    
    // 초기 위치 설정
    updateGaugePosition(piece);
}

// 게이지 위치 업데이트
function updateGaugePosition(piece) {
    if (!gaugeElement || !piece || !fingerPosition) return;
    
    // 손가락 위치를 화면 좌표로 변환
    const screenX = fingerPosition.x;
    const screenY = fingerPosition.y - 100; // 조각 위에 표시
    
    gaugeElement.style.left = `${screenX - 100}px`; // 게이지 너비의 절반
    gaugeElement.style.top = `${screenY}px`;
}

// 게이지 업데이트 (진행률)
function updateGauge(piece) {
    if (!gaugeElement || !dropStartTime) return;
    
    const elapsed = Date.now() - dropStartTime;
    const progress = Math.min(100, (elapsed / 3000) * 100); // 3초 = 100%
    
    const gaugeFill = document.getElementById('gaugeFill');
    if (gaugeFill) {
        gaugeFill.style.width = `${progress}%`;
    }
    
    // 위치 업데이트
    updateGaugePosition(piece);
}

// 게이지 숨기기
function hideGauge() {
    if (gaugeElement) {
        gaugeElement.remove();
        gaugeElement = null;
    }
}

// 드랍 존 체크 (3초 유지 로직)
function checkDropZone(piece) {
    if (!piece || piece.userData.isPlaced) return;
    
    const threshold = 0.4; // 허용 오차
    const dx = Math.abs(piece.position.x - (puzzleFrame.position.x + piece.userData.correctX));
    const dy = Math.abs(piece.position.y - (puzzleFrame.position.y + piece.userData.correctY + 0.1));
    const dz = Math.abs(piece.position.z - (puzzleFrame.position.z + piece.userData.correctZ));
    
    const isInZone = dx < threshold && dy < threshold && dz < threshold;
    
    if (isInZone) {
        // 올바른 위치 근처에 있음
        if (!isInDropZone) {
            // 처음 드랍 존에 들어옴
            isInDropZone = true;
            dropStartTime = Date.now();
            
            // 게이지 표시
            showGauge(piece);
            
            // 3초 후 자동 드랍
            if (dropTimer) {
                clearInterval(dropTimer);
            }
            dropTimer = setTimeout(() => {
                if (selectedPiece === piece && isInDropZone) {
                    // 3초간 유지되었으므로 자동 드랍
                    autoDropPiece(piece);
                }
            }, 3000);
        } else {
            // 게이지 업데이트
            updateGauge(piece);
        }
    } else {
        // 드랍 존을 벗어남
        if (isInDropZone) {
            isInDropZone = false;
            dropStartTime = null;
            if (dropTimer) {
                clearInterval(dropTimer);
                dropTimer = null;
            }
            // 게이지 숨기기
            hideGauge();
        }
    }
}

// 자동 드랍 (3초 유지 후)
function autoDropPiece(piece) {
    if (!piece || piece.userData.isPlaced) return;
    
    // 드랍 타이머 정리
    if (dropTimer) {
        clearInterval(dropTimer);
        dropTimer = null;
    }
    isInDropZone = false;
    dropStartTime = null;
    
    // 게이지 숨기기
    hideGauge();
    
    // 올바른 위치에 배치
    const pieceHeight = 0.2;
    const isCorrectColor = piece.userData.currentColor === piece.userData.correctColor;
    
    piece.position.set(
        puzzleFrame.position.x + piece.userData.correctX,
        puzzleFrame.position.y + piece.userData.correctY + pieceHeight / 2,
        puzzleFrame.position.z + piece.userData.correctZ
    );
    piece.rotation.set(0, 0, 0);
    piece.userData.isPlaced = true;
    
    // 배치 후에도 기존 색상 유지
    piece.material.color.setHex(piece.userData.currentColor);
    if (isCorrectColor) {
        placedPieces.add(piece);
        
        // 퍼즐 완성 체크
        checkPuzzleComplete();
    }
    
    if (selectedPiece === piece) {
        selectedPiece = null;
    }
    piece.userData.isSelected = false;
    hideTargetSlotIndicator();
}

// 화면 좌표를 3D 월드 좌표로 변환
function screenToWorld(screenX, screenY) {
    const raycaster = new THREE.Raycaster();
    const mouse = new THREE.Vector3(
        (screenX / 1200) * 2 - 1,
        -(screenY / 800) * 2 + 1,
        0.5
    );
    
    raycaster.setFromCamera(mouse, camera);
    
    // 퍼즐 조각이 있는 평면과의 교차점 계산 (y = 0.2, 퍼즐판 위)
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.2);
    const intersectPoint = new THREE.Vector3();
    const hasIntersection = raycaster.ray.intersectPlane(plane, intersectPoint);
    
    if (hasIntersection) {
        return intersectPoint;
    }
    return null;
}

// 퍼즐 조각과 손가락 충돌 감지
function checkPieceCollision(fingerPos) {
    const raycaster = new THREE.Raycaster();
    const mouse = new THREE.Vector2(
        (fingerPos.x / 1200) * 2 - 1,
        -(fingerPos.y / 800) * 2 + 1
    );
    
    raycaster.setFromCamera(mouse, camera);
    
    // 배치되지 않은 조각들만 체크
    const availablePieces = puzzlePieces.filter(p => !p.userData.isPlaced);
    const intersects = raycaster.intersectObjects(availablePieces, false);
    
    if (intersects.length > 0) {
        return intersects[0].object;
    }
    
    return null;
}

// 조각이 올바른 위치에 있는지 확인
function checkPiecePlacement(piece) {
    if (piece.userData.isPlaced) return false;
    
    const threshold = 0.4; // 허용 오차 (평면이므로 조금 더 관대하게)
    const dx = Math.abs(piece.position.x - (puzzleFrame.position.x + piece.userData.correctX));
    const dy = Math.abs(piece.position.y - (puzzleFrame.position.y + piece.userData.correctY));
    const dz = Math.abs(piece.position.z - (puzzleFrame.position.z + piece.userData.correctZ));
    
    if (dx < threshold && dy < threshold && dz < threshold) {
        // 올바른 위치에 배치 (색상도 확인)
        const pieceHeight = 0.2;
        const isCorrectColor = piece.userData.currentColor === piece.userData.correctColor;
        
        piece.position.set(
            puzzleFrame.position.x + piece.userData.correctX,
            puzzleFrame.position.y + piece.userData.correctY + pieceHeight / 2, // 조각 중심이 올바른 위치
            puzzleFrame.position.z + piece.userData.correctZ
        );
        piece.rotation.set(0, 0, 0); // 모든 조각은 회전 없음
        piece.userData.isPlaced = true;
        
        // 배치 후에도 기존 색상 유지
        piece.material.color.setHex(piece.userData.currentColor);
        if (isCorrectColor) {
            placedPieces.add(piece);
            
            // 해당 슬롯의 가이드 숨기기
            if (window.slotGuides) {
                const guide = window.slotGuides.find(g => g.userData.slotIndex === piece.userData.id);
                if (guide) {
                    guide.visible = false; // 가이드 숨기기
                    guide.userData.isOccupied = true;
                }
            }
            
            // 성공한 조각의 힌트 번호 제거
            if (isHintActive) {
                // 배치된 조각의 번호 제거
                pieceNumberSprites = pieceNumberSprites.filter(({ sprite, piece: p }) => {
                    if (p === piece) {
                        scene.remove(sprite);
                        sprite.material.dispose();
                        sprite.material.map.dispose();
                        return false;
                    }
                    return true;
                });
                
                // 해당 슬롯의 번호 제거
                const slotIndex = piece.userData.id;
                slotNumberSprites = slotNumberSprites.filter((sprite, index) => {
                    if (index === slotIndex) {
                        scene.remove(sprite);
                        sprite.material.dispose();
                        sprite.material.map.dispose();
                        return false;
                    }
                    return true;
                });
            }
            
            // 퍼즐 완성 체크
            checkPuzzleComplete();
        }
        return true;
    }
    
    return false;
}

// 퍼즐 완성 체크
function checkPuzzleComplete() {
    if (isPuzzleComplete) return; // 이미 완성된 경우 무시
    
    // 모든 조각이 올바른 위치에 배치되었는지 확인
    const allPiecesPlaced = puzzlePieces.every(piece => {
        return piece.userData.isPlaced && 
               piece.userData.currentColor === piece.userData.correctColor;
    });
    
    if (allPiecesPlaced && puzzlePieces.length > 0) {
        isPuzzleComplete = true;
        showSuccessMessage();
    }
}

// 성공 메시지 표시
function showSuccessMessage() {
    // 성공 시 즉시 퍼즐판 초기화 (퍼즐 조각 제거)
    clearPuzzleBoard();
    
    // 성공 메시지 UI 생성
    const successDiv = document.createElement('div');
    successDiv.id = 'successMessage';
    successDiv.style.cssText = `
        position: fixed;
        top: 50%;
        left: 50%;
        transform: translate(-50%, -50%);
        background: rgba(0, 0, 0, 0.9);
        color: #00ff00;
        padding: 40px 60px;
        border-radius: 20px;
        border: 3px solid #00ff00;
        font-size: 3em;
        font-weight: bold;
        text-align: center;
        z-index: 10000;
        box-shadow: 0 0 50px rgba(0, 255, 0, 0.5);
        animation: pulse 1s infinite;
    `;
    
    // 애니메이션 추가
    const style = document.createElement('style');
    style.textContent = `
        @keyframes pulse {
            0%, 100% { transform: translate(-50%, -50%) scale(1); }
            50% { transform: translate(-50%, -50%) scale(1.1); }
        }
    `;
    document.head.appendChild(style);
    
    successDiv.innerHTML = `
        <div style="font-size: 1.2em; margin-bottom: 20px;">🎉 성공! 🎉</div>
        <div style="font-size: 0.6em; color: #ffffff; margin-top: 20px;">
            다음 퍼즐로 이동합니다...
        </div>
    `;
    
    document.body.appendChild(successDiv);
    
    // 5초 후 다음 퍼즐로 전환
    setTimeout(() => {
        successDiv.remove();
        nextPuzzle();
    }, 5000);
}

// 퍼즐판 초기화 (조각 제거)
function clearPuzzleBoard() {
    // 모든 퍼즐 조각 제거
    puzzlePieces.forEach(piece => {
        if (piece && piece.parent) {
            scene.remove(piece);
        }
    });
    puzzlePieces = [];
    placedPieces.clear();
    
    // 선택된 조각 해제
    if (selectedPiece) {
        selectedPiece.userData.isSelected = false;
        selectedPiece = null;
    }
    
    // 게이지 정리
    hideGauge();
    
    // 타이머 정리
    if (dropTimer) {
        clearTimeout(dropTimer);
        dropTimer = null;
    }
    dropStartTime = null;
    isInDropZone = false;
    
    // 퍼즐판은 유지 (틀만 남김)
    // 점선 가이드도 유지
}

// 다음 퍼즐로 전환
function nextPuzzle() {
    currentLevel++;
    isPuzzleComplete = false;
    
    // 힌트 정리
    if (isHintActive) {
        hideHint();
    }
    
    // 게이지 정리
    hideGauge();
    
    // 타이머 정리
    if (dropTimer) {
        clearTimeout(dropTimer);
        dropTimer = null;
    }
    dropStartTime = null;
    isInDropZone = false;
    
    // 선택된 조각 해제
    if (selectedPiece) {
        selectedPiece.userData.isSelected = false;
        selectedPiece = null;
    }
    
    // 현재 씬 정리 (조명은 유지)
    const lights = [];
    scene.children.forEach(child => {
        if (child instanceof THREE.Light || child instanceof THREE.AmbientLight || child instanceof THREE.DirectionalLight) {
            lights.push(child);
        } else {
            scene.remove(child);
        }
    });
    
    // 배열 초기화
    puzzlePieces = [];
    placedPieces.clear();
    puzzleFrame = null;
    window.puzzleSlots = []; // 슬롯 초기화
    window.slotGuides = []; // 가이드 초기화
    
    // 조명 다시 추가 (이미 있으면 추가하지 않음)
    if (lights.length === 0) {
        const ambientLight = new THREE.AmbientLight(0xffffff, 0.7);
        scene.add(ambientLight);
        
        const directionalLight = new THREE.DirectionalLight(0xffffff, 0.9);
        directionalLight.position.set(0, 10, 0);
        scene.add(directionalLight);
    }
    
    // 새로운 퍼즐 생성 (새로운 색상 배치)
    createPuzzleFrame();
    createPuzzlePieces();
    
    console.log(`새로운 퍼즐 생성 완료! 레벨: ${currentLevel}`);
}

// 조각을 집었을 때 해당 슬롯에 표시
function showTargetSlotIndicator(slotIndex) {
    if (!window.slotGuides) return;
    window.slotGuides.forEach(guide => {
        const ind = guide.userData.targetIndicator;
        if (ind) {
            ind.visible = (guide.userData.slotIndex === slotIndex && !guide.userData.isOccupied);
        }
    });
}

function hideTargetSlotIndicator() {
    if (!window.slotGuides) return;
    window.slotGuides.forEach(guide => {
        const ind = guide.userData.targetIndicator;
        if (ind) ind.visible = false;
    });
}

// 조각 선택
function selectPiece(piece) {
    if (selectedPiece) {
        selectedPiece.userData.isSelected = false;
    }
    
    selectedPiece = piece;
    if (piece) {
        piece.userData.isSelected = true;
        showTargetSlotIndicator(piece.userData.id);
    } else {
        hideTargetSlotIndicator();
    }
}

// 조각 놓기 (드랍 판정 없이 단순 해제)
function releasePiece() {
    if (selectedPiece) {
        selectedPiece.userData.isSelected = false;
        hideTargetSlotIndicator();
        if (dropTimer) {
            clearInterval(dropTimer);
            dropTimer = null;
        }
        dropStartTime = null;
        isInDropZone = false;
        hideGauge();
        selectedPiece = null;
    }
}

// 조각 드랍 (검지와 엄지가 벌어질 때)
function dropPiece() {
    if (!selectedPiece) return;
    
    selectedPiece.userData.isSelected = false;
    hideTargetSlotIndicator();
    if (dropTimer) {
        clearTimeout(dropTimer);
        dropTimer = null;
    }
    dropStartTime = null;
    isInDropZone = false;
    hideGauge();
    
    // 현재 위치에서 올바른 퍼즐판 위치 확인
    const threshold = 0.4; // 허용 오차
    const dx = Math.abs(selectedPiece.position.x - (puzzleFrame.position.x + selectedPiece.userData.correctX));
    const dy = Math.abs(selectedPiece.position.y - (puzzleFrame.position.y + selectedPiece.userData.correctY + 0.1));
    const dz = Math.abs(selectedPiece.position.z - (puzzleFrame.position.z + selectedPiece.userData.correctZ));
    
    const isInCorrectPosition = dx < threshold && dy < threshold && dz < threshold;
    const isCorrectColor = selectedPiece.userData.currentColor === selectedPiece.userData.correctColor;
    
    if (isInCorrectPosition && isCorrectColor) {
        // 올바른 위치에 올바른 색상이면 맞춤 판정
        const pieceHeight = 0.2;
        selectedPiece.position.set(
            puzzleFrame.position.x + selectedPiece.userData.correctX,
            puzzleFrame.position.y + selectedPiece.userData.correctY + pieceHeight / 2,
            puzzleFrame.position.z + selectedPiece.userData.correctZ
        );
        selectedPiece.rotation.set(0, 0, 0); // 모든 조각은 회전 없음
        selectedPiece.userData.isPlaced = true;
        selectedPiece.material.color.setHex(selectedPiece.userData.currentColor); // 기존 색상 유지
        placedPieces.add(selectedPiece);
        
        // 해당 슬롯의 가이드 숨기기
        if (window.slotGuides) {
            const guide = window.slotGuides.find(g => g.userData.slotIndex === selectedPiece.userData.id);
            if (guide) {
                guide.visible = false; // 가이드 숨기기
                guide.userData.isOccupied = true;
            }
        }
        
        // 성공한 조각의 힌트 번호 제거
        if (isHintActive) {
            // 배치된 조각의 번호 제거
            pieceNumberSprites = pieceNumberSprites.filter(({ sprite, piece }) => {
                if (piece === selectedPiece) {
                    scene.remove(sprite);
                    sprite.material.dispose();
                    sprite.material.map.dispose();
                    return false;
                }
                return true;
            });
            
            // 해당 슬롯의 번호 제거
            const slotIndex = selectedPiece.userData.id;
            slotNumberSprites = slotNumberSprites.filter((sprite, index) => {
                if (index === slotIndex) {
                    scene.remove(sprite);
                    sprite.material.dispose();
                    sprite.material.map.dispose();
                    return false;
                }
                return true;
            });
        }
        
        // 퍼즐 완성 체좀 
        checkPuzzleComplete();
    } else {
        // 올바른 위치가 아니면 현재 위치에 그대로 드롭
        // Y 위치만 바닥에 맞춤 (조각이 떠있지 않도록)
        const pieceHeight = 0.2;
        const baseY = 0.1; // 퍼즐판 높이
        selectedPiece.position.y = baseY + pieceHeight / 2;
        
        // 회전은 그대로 유지 (사용자가 놓은 각도 유지)
        // 회전 복원하지 않음
    }
    
    selectedPiece = null;
}

// MediaPipe 초기화
async function initializeMediaPipe() {
    try {
        console.log('MediaPipe 초기화 시작...');
        
        hands = new Hands({
            locateFile: (file) => {
                return `https://cdn.jsdelivr.net/npm/@mediapipe/hands@0.4.1646424915/${file}`;
            }
        });
        
        hands.setOptions({
            maxNumHands: 2,
            modelComplexity: 1,
            minDetectionConfidence: 0.7,
            minTrackingConfidence: 0.7,
        });
        
        hands.onResults((results) => {
            // 캔버스 클리어
            ctx.save();
            ctx.clearRect(0, 0, canvas.width, canvas.height);
            
            // 손 랜드마크 그리기
            ctx.scale(-1, 1);
            ctx.translate(-canvas.width, 0);
            
            if (results.multiHandLandmarks) {
                let hasFinger = false;
                let isGripping = false; // 집기 상태
                
                for (const landmarks of results.multiHandLandmarks) {
                    // 손 연결선 그리기 (노인들이 자신의 손이라고 인식하기 쉬운 주황/살색)
                    drawConnectors(ctx, landmarks, HAND_CONNECTIONS, { 
                        color: '#FF8C42', // 밝은 주황색 - 피부색과 유사하여 자신의 손처럼 보임
                        lineWidth: 3 // 선 두께 증가로 더 잘 보이도록
                    });
                    // 손 랜드마크 점 그리기
                    drawLandmarks(ctx, landmarks, { 
                        color: '#FF6B35', // 진한 주황색 - 눈에 잘 띄면서도 손처럼 보임
                        radius: 5 // 점 크기 증가로 더 잘 보이도록
                    });
                    
                    // 검지 끝과 엄지 끝 위치 추적
                    const indexFinger = landmarks[8]; // 검지 끝
                    const thumbTip = landmarks[4]; // 엄지 끝
                    
                    if (indexFinger && thumbTip) {
                        const x = (1 - indexFinger.x) * canvas.width;
                        const y = indexFinger.y * canvas.height;
                        
                        fingerPosition = { x, y };
                        hasFinger = true;
                        
                        // 검지와 엄지 사이의 거리 계산 (집기 판정)
                        const thumbX = (1 - thumbTip.x) * canvas.width;
                        const thumbY = thumbTip.y * canvas.height;
                        const distance = Math.sqrt(
                            Math.pow(x - thumbX, 2) + 
                            Math.pow(y - thumbY, 2)
                        );
                        
                        // 거리 임계값 (픽셀 단위, 화면 크기에 따라 조정)
                        const gripThreshold = 50; // 50픽셀 이내면 집기 판정
                        isGripping = distance < gripThreshold;
                        
                        // 힌트 버튼 감지 (검지 끝이 버튼 위에 대면 토글, 2초 쿨다운)
                        const hintButton = document.getElementById('hintButton');
                        if (hintButton) {
                            const buttonRect = hintButton.getBoundingClientRect();
                            const gameWrapper = document.querySelector('.game-wrapper');
                            const wrapperRect = gameWrapper.getBoundingClientRect();
                            
                            // 게임 래퍼 내에서의 상대 좌표로 변환
                            const buttonX = buttonRect.left - wrapperRect.left;
                            const buttonY = buttonRect.top - wrapperRect.top;
                            const buttonWidth = buttonRect.width;
                            const buttonHeight = buttonRect.height;
                            
                            // 검지 끝이 힌트 버튼 영역에 있는지 확인
                            const isOverHintButton = (
                                x >= buttonX && 
                                x <= buttonX + buttonWidth &&
                                y >= buttonY && 
                                y <= buttonY + buttonHeight
                            );
                            
                            // 쿨다운 체크
                            const now = Date.now();
                            const timeSinceLastToggle = now - lastHintToggleTime;
                            
                            if (isOverHintButton && timeSinceLastToggle >= HINT_TOGGLE_COOLDOWN) {
                                // 버튼 위에 있고 쿨다운이 지났으면 토글
                                toggleHint();
                                lastHintToggleTime = now; // 토글 시간 기록
                            }
                        }
                        
                        // 집기 상태일 때만 퍼즐 조각 선택
                        if (isGripping) {
                            // 퍼즐 조각 충돌 감지
                            const piece = checkPieceCollision({ x, y });
                            if (piece) {
                                selectPiece(piece);
                            }
                            
                            // 이전에 집고 있었다면 계속 집고 있는 상태
                            wasGripping = true;
                        } else {
                            // 집지 않으면
                            if (wasGripping && selectedPiece) {
                                // 이전에 집고 있었다가 벌어졌으면 드랍 판정
                                dropPiece();
                            } else if (selectedPiece) {
                                // 계속 집지 않은 상태면 조각 놓기
                                releasePiece();
                            }
                            wasGripping = false;
                        }
                    }
                }
                
                if (!hasFinger) {
                    fingerPosition = null;
                    // 손이 없으면 드랍 판정
                    if (wasGripping && selectedPiece) {
                        dropPiece();
                    } else if (selectedPiece) {
                        releasePiece();
                    }
                    wasGripping = false;
                }
            } else {
                fingerPosition = null;
                releasePiece();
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
        if (!hands) {
            const success = await initializeMediaPipe();
            if (!success) {
                showError('MediaPipe 초기화에 실패했습니다.');
                return;
            }
        }
        
        cameraMediaPipe = new Camera(video, {
            onFrame: async () => {
                if (hands) {
                    await hands.send({ image: video });
                }
            },
            width: 1200,
            height: 800
        });
        
        cameraMediaPipe.start();
        console.log('✅ 카메라 시작 완료!');
    } catch (error) {
        console.error('❌ 카메라 시작 실패:', error);
        showError('카메라를 시작할 수 없습니다. 권한을 확인해주세요.');
    }
}

// 에러 표시
function showError(message) {
    const error = document.createElement('div');
    error.className = 'error';
    error.textContent = message;
    document.querySelector('.game-wrapper').appendChild(error);
}

// 번호 텍스트 스프라이트 생성
function createNumberSprite(number, color = 0xffffff) {
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    canvas.width = 256; // 크기 증가
    canvas.height = 256; // 크기 증가
    
    // 배경 원
    context.fillStyle = 'rgba(0, 0, 0, 0.8)';
    context.beginPath();
    context.arc(128, 128, 120, 0, Math.PI * 2); // 반지름 증가
    context.fill();
    
    // 테두리
    context.strokeStyle = `#${color.toString(16).padStart(6, '0')}`;
    context.lineWidth = 8; // 테두리 두께 증가
    context.stroke();
    
    // 텍스트
    context.fillStyle = `#${color.toString(16).padStart(6, '0')}`;
    context.font = 'bold 120px Arial'; // 폰트 크기 증가
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(number.toString(), 128, 128);
    
    const texture = new THREE.CanvasTexture(canvas);
    const spriteMaterial = new THREE.SpriteMaterial({ 
        map: texture,
        transparent: true,
        alphaTest: 0.1
    });
    const sprite = new THREE.Sprite(spriteMaterial);
    sprite.scale.set(1.0, 1.0, 1); // 스케일 증가
    
    return sprite;
}

// 힌트 표시/숨기기
function toggleHint() {
    isHintActive = !isHintActive;
    const hintButton = document.getElementById('hintButton');
    
    if (isHintActive) {
        hintButton.classList.add('active');
        hintButton.textContent = '힌트 끄기';
        showHint();
    } else {
        hintButton.classList.remove('active');
        hintButton.textContent = '힌트';
        hideHint();
    }
}

// 힌트 표시
function showHint() {
    // 기존 힌트 제거
    hideHint();
    
    // 슬롯에 번호 표시
    if (window.puzzleSlots && puzzleFrame) {
        window.puzzleSlots.forEach((slot, index) => {
            if (!slot.occupied) {
                const sprite = createNumberSprite(index + 1, slot.color);
                sprite.position.set(
                    puzzleFrame.position.x + slot.x,
                    puzzleFrame.position.y + slot.y + 0.3,
                    puzzleFrame.position.z + slot.z
                );
                sprite.renderOrder = 10; // 항상 위에 표시
                scene.add(sprite);
                slotNumberSprites.push(sprite);
            }
        });
    }
    
    // 조각에 번호 표시
    puzzlePieces.forEach((piece, index) => {
        if (!piece.userData.isPlaced) {
            // 조각의 올바른 위치 찾기
            const correctSlotIndex = piece.userData.id;
            const sprite = createNumberSprite(correctSlotIndex + 1, piece.userData.correctColor);
            sprite.position.copy(piece.position);
            sprite.position.y += 0.3; // 조각 위에 표시
            sprite.renderOrder = 10; // 항상 위에 표시
            scene.add(sprite);
            pieceNumberSprites.push({ sprite, piece });
        }
    });
}

// 힌트 숨기기
function hideHint() {
    // 슬롯 번호 제거
    slotNumberSprites.forEach(sprite => {
        scene.remove(sprite);
        sprite.material.dispose();
        sprite.material.map.dispose();
    });
    slotNumberSprites = [];
    
    // 조각 번호 제거
    pieceNumberSprites.forEach(({ sprite }) => {
        scene.remove(sprite);
        sprite.material.dispose();
        sprite.material.map.dispose();
    });
    pieceNumberSprites = [];
}

// 조각 번호 위치 업데이트 (조각이 움직일 때)
function updatePieceNumbers() {
    if (!isHintActive) return;
    
    pieceNumberSprites.forEach(({ sprite, piece }) => {
        if (piece && !piece.userData.isPlaced) {
            sprite.position.copy(piece.position);
            sprite.position.y += 0.3;
        }
    });
}

// 초기화
initThreeJS();

// 힌트 버튼 이벤트 리스너
document.addEventListener('DOMContentLoaded', () => {
    const hintButton = document.getElementById('hintButton');
    if (hintButton) {
        hintButton.addEventListener('click', toggleHint);
    }
});
startCamera();
