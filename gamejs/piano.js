// DOM 요소들
const video = document.getElementById("video");
const canvas = document.getElementById("canvas");
const ctx = canvas.getContext("2d");
const threeCanvas = document.getElementById("threeCanvas");

// Three.js 설정
let scene, camera, renderer;
let pianoKeys = []; // 건반 객체 배열
let pressedKeys = new Set(); // 눌린 건반 추적

// MediaPipe 변수
let hands = null;
let cameraMediaPipe = null;

// 캔버스 크기 설정
canvas.width = 1200;
canvas.height = 800;

// 피아노 음표 (C4부터 시작, 2옥타브)
const NOTES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const OCTAVES = [4, 5]; // 4옥타브와 5옥타브
const WHITE_KEYS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
const BLACK_KEYS = ['C#', 'D#', 'F#', 'G#', 'A#'];

// Web Audio API 설정
let audioContext;
let oscillators = {}; // 각 건반별 오실레이터

// Three.js 초기화
function initThreeJS() {
    scene = new THREE.Scene();
    scene.background = null; // 투명 배경
    
    // 카메라 설정 (원근 투영) - 건반이 화면 하단 중앙에 보이도록
    camera = new THREE.PerspectiveCamera(75, 1200 / 800, 0.1, 1000);
    // 하단 배치 + 여백 조금 (상단 버튼이 가려지지 않도록)
    camera.position.set(0, 3.5, 10.0);
    camera.lookAt(0, -0.2, -0.5);
    
    // 렌더러 설정
    renderer = new THREE.WebGLRenderer({ 
        canvas: threeCanvas,
        alpha: true,
        antialias: true 
    });
    renderer.setSize(1200, 800);
    renderer.setClearColor(0x000000, 0); // 투명 배경
    renderer.shadowMap.enabled = false;
    
    // 조명 추가
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.7);
    scene.add(ambientLight);
    
    const directionalLight = new THREE.DirectionalLight(0xffffff, 0.9);
    directionalLight.position.set(5, 10, 5);
    scene.add(directionalLight);
    
    // 건반 생성
    createPiano();
    
    // 애니메이션 루프
    animate();
}

// 피아노 건반 생성
function createPiano() {
    const whiteKeyWidth = 1.8; // 크기 확대
    const whiteKeyHeight = 0.8;
    const whiteKeyDepth = 4.5;
    const blackKeyWidth = 1.1;
    const blackKeyHeight = 0.25;
    const blackKeyDepth = 3.0;
    
    // 전체 건반 너비 계산 (2옥타브)
    const whiteKeysPerOctave = 7;
    const totalWhiteKeys = OCTAVES.length * whiteKeysPerOctave;
    const octaveSpacing = 12.6; // 옥타브 간격도 확대
    
    // canvas 너비(1200px)에 맞게 건반 크기 계산
    const cameraDistance = 8;
    const fov = 75;
    const aspect = 1200 / 800;
    const visibleWidth = 2 * Math.tan((fov * Math.PI / 180) / 2) * cameraDistance * aspect;
    
    // 전체 건반이 화면 너비에 맞도록 스케일 계산
    const currentTotalWidth = totalWhiteKeys * whiteKeyWidth + (OCTAVES.length - 1) * octaveSpacing;
    const scaleFactor = visibleWidth * 0.98 / currentTotalWidth; // 98% 너비 사용 (더 크게)
    
    // 건반 크기 조정
    const scaledWhiteKeyWidth = whiteKeyWidth * scaleFactor;
    const scaledBlackKeyWidth = blackKeyWidth * scaleFactor;
    const scaledOctaveSpacing = octaveSpacing * scaleFactor;
    
    const totalWidth = totalWhiteKeys * scaledWhiteKeyWidth + (OCTAVES.length - 1) * scaledOctaveSpacing;
    const startX = -totalWidth / 3; // 중앙 정렬
    
    let keyIndex = 0;
    
    // 각 옥타브에 대해 건반 생성
    OCTAVES.forEach((octave, octaveIndex) => {
        let whiteKeyX = startX + (octaveIndex * scaledOctaveSpacing);
        
        NOTES.forEach((note, noteIndex) => {
            const isWhiteKey = WHITE_KEYS.includes(note);
            
            if (isWhiteKey) {
                // 흰 건반 생성
                const geometry = new THREE.BoxGeometry(scaledWhiteKeyWidth, whiteKeyHeight, whiteKeyDepth);
                const material = new THREE.MeshStandardMaterial({ 
                    color: 0xffffff,
                    metalness: 0.1,
                    roughness: 0.8
                });
                const key = new THREE.Mesh(geometry, material);
                key.position.set(whiteKeyX, -7, 0);
                key.castShadow = false;
                key.receiveShadow = false;
                
                // 건반 정보 저장
                key.userData = {
                    type: 'white',
                    note: note,
                    octave: octave,
                    keyIndex: keyIndex,
                    originalY: -7,
                    pressed: false
                };
                
                scene.add(key);
                pianoKeys.push(key);
                
                whiteKeyX += scaledWhiteKeyWidth;
                keyIndex++;
            } else {
                // 검은 건반 생성 (흰 건반 위에)
                const geometry = new THREE.BoxGeometry(scaledBlackKeyWidth, blackKeyHeight, blackKeyDepth);
                const material = new THREE.MeshStandardMaterial({ 
                    color: 0x1a1a1a,
                    metalness: 0.3,
                    roughness: 0.5
                });
                const key = new THREE.Mesh(geometry, material);
                
                // 검은 건반 위치 계산 (흰 건반 사이)
                const whiteKeyCount = NOTES.slice(0, noteIndex).filter(n => WHITE_KEYS.includes(n)).length;
                const blackKeyX = startX + (octaveIndex * scaledOctaveSpacing) + (whiteKeyCount * scaledWhiteKeyWidth) + (scaledWhiteKeyWidth * 0.65);
                
                key.position.set(blackKeyX, -7 + whiteKeyHeight / 2 + blackKeyHeight / 2, -0.3);
                key.castShadow = false;
                key.receiveShadow = false;
                
                // 건반 정보 저장
                key.userData = {
                    type: 'black',
                    note: note,
                    octave: octave,
                    keyIndex: keyIndex,
                    originalY: -7 + whiteKeyHeight / 2 + blackKeyHeight / 2,
                    pressed: false
                };
                
                scene.add(key);
                pianoKeys.push(key);
                keyIndex++;
            }
        });
    });
}

// 애니메이션 루프
function animate() {
    requestAnimationFrame(animate);
    renderer.render(scene, camera);
}

// Web Audio API 초기화
function initAudio() {
    try {
        audioContext = new (window.AudioContext || window.webkitAudioContext)();
        console.log('✅ Audio Context 초기화 완료');
    } catch (error) {
        console.error('❌ Audio Context 초기화 실패:', error);
    }
}

// 피아노 음 생성 함수
function getNoteFrequency(note, octave) {
    // A4 = 440Hz 기준
    const A4_FREQ = 440;
    const noteIndex = NOTES.indexOf(note);
    const semitonesFromA4 = (octave - 4) * 12 + (noteIndex - 9); // A는 인덱스 9
    return A4_FREQ * Math.pow(2, semitonesFromA4 / 12);
}

// 건반 누르기
function pressKey(key) {
    if (key.userData.pressed) return;
    
    key.userData.pressed = true;
    pressedKeys.add(key.userData.keyIndex);
    
    // 건반 시각적 효과 (아래로 이동)
    key.position.y = key.userData.originalY - 0.05;
    
    // 음 재생
    const frequency = getNoteFrequency(key.userData.note, key.userData.octave);
    playNote(key.userData.keyIndex, frequency);
}

// 건반 놓기
function releaseKey(key) {
    if (!key.userData.pressed) return;
    
    key.userData.pressed = false;
    pressedKeys.delete(key.userData.keyIndex);
    
    // 건반 원래 위치로
    key.position.y = key.userData.originalY;
    
    // 음 정지
    stopNote(key.userData.keyIndex);
}

// 음 재생
function playNote(keyIndex, frequency) {
    if (oscillators[keyIndex]) {
        return; // 이미 재생 중
    }
    
    try {
        const oscillator = audioContext.createOscillator();
        const gainNode = audioContext.createGain();
        
        oscillator.type = 'sine';
        oscillator.frequency.value = frequency;
        
        gainNode.gain.setValueAtTime(0.3, audioContext.currentTime);
        gainNode.gain.exponentialRampToValueAtTime(0.01, audioContext.currentTime + 0.5);
        
        oscillator.connect(gainNode);
        gainNode.connect(audioContext.destination);
        
        oscillator.start();
        oscillators[keyIndex] = { oscillator, gainNode };
    } catch (error) {
        console.error('음 재생 실패:', error);
    }
}

// 음 정지
function stopNote(keyIndex) {
    if (oscillators[keyIndex]) {
        try {
            oscillators[keyIndex].gainNode.gain.exponentialRampToValueAtTime(
                0.01, 
                audioContext.currentTime + 0.1
            );
            setTimeout(() => {
                if (oscillators[keyIndex]) {
                    oscillators[keyIndex].oscillator.stop();
                    delete oscillators[keyIndex];
                }
            }, 100);
        } catch (error) {
            console.error('음 정지 실패:', error);
        }
    }
}

// 건반과 손가락 충돌 감지
function checkKeyCollision(fingerPos) {
    const raycaster = new THREE.Raycaster();
    
    // 손가락 위치를 정규화된 화면 좌표로 변환 (-1 ~ 1)
    const mouse = new THREE.Vector2(
        (fingerPos.x / 1200) * 2 - 1,
        -(fingerPos.y / 800) * 2 + 1
    );
    
    raycaster.setFromCamera(mouse, camera);
    
    // 건반과의 교차점 찾기
    const intersects = raycaster.intersectObjects(pianoKeys, false);
    
    if (intersects.length > 0) {
        const hitKey = intersects[0].object;
        // 건반 위에 손가락이 있는지 확인 (Z 좌표 체크)
        if (intersects[0].point.z > hitKey.position.z - 2 && 
            intersects[0].point.z < hitKey.position.z + 2) {
            return hitKey;
        }
    }
    
    // 교차점이 없으면 건반 영역 내에 있는지 확인 (더 관대한 감지)
    for (let key of pianoKeys) {
        const keyWorldPos = new THREE.Vector3();
        key.getWorldPosition(keyWorldPos);
        
        // 건반의 화면 좌표 계산
        const screenPos = keyWorldPos.project(camera);
        const screenX = (screenPos.x * 0.5 + 0.5) * 1200;
        const screenY = (screenPos.y * -0.5 + 0.5) * 800;
        
        // 건반 크기에 따른 감지 영역
        const keyWidth = key.userData.type === 'white' ? 60 : 35;
        const keyHeight = 40;
        
        if (Math.abs(fingerPos.x - screenX) < keyWidth &&
            Math.abs(fingerPos.y - screenY) < keyHeight) {
            return key;
        }
    }
    
    return null;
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
                const activeFingers = new Set();
                
                for (const landmarks of results.multiHandLandmarks) {
                    // 손 연결선 그리기
                    drawConnectors(ctx, landmarks, HAND_CONNECTIONS, { 
                        color: '#00fff2', 
                        lineWidth: 2 
                    });
                    // 손 랜드마크 점 그리기
                    drawLandmarks(ctx, landmarks, { 
                        color: '#00fff2', 
                        radius: 3 
                    });
                    
                    // 손가락 끝 위치 추적 (검지, 중지, 약지, 소지)
                    const fingerTips = [
                        { index: 8, name: 'index' },   // 검지
                        { index: 12, name: 'middle' },  // 중지
                        { index: 16, name: 'ring' },   // 약지
                        { index: 20, name: 'pinky' }   // 소지
                    ];
                    
                    fingerTips.forEach(finger => {
                        const tip = landmarks[finger.index];
                        if (tip) {
                            // 좌표 변환 (MediaPipe는 0-1 범위, 캔버스는 픽셀)
                            const x = (1 - tip.x) * canvas.width;
                            const y = tip.y * canvas.height;
                            
                            // 건반 충돌 감지
                            const key = checkKeyCollision({ x, y });
                            if (key) {
                                pressKey(key);
                                activeFingers.add(key.userData.keyIndex);
                            }
                        }
                    });
                }
                
                // 더 이상 눌리지 않은 건반 해제
                pianoKeys.forEach(key => {
                    if (key.userData.pressed && !activeFingers.has(key.userData.keyIndex)) {
                        releaseKey(key);
                    }
                });
            } else {
                // 손이 감지되지 않으면 모든 건반 해제
                pianoKeys.forEach(key => {
                    if (key.userData.pressed) {
                        releaseKey(key);
                    }
                });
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
        
        cameraMediaPipe = new Camera(video, {
            onFrame: async () => {
                if (hands) {
                    await hands.send({ image: video });
                }
            },
            width: 1200,
            height: 800
        });
        
        await cameraMediaPipe.start();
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

// 초기화
initAudio();
initThreeJS();
startCamera();
