const video = document.getElementById("video");
const canvas = document.getElementById("canvas");
const ctx = canvas.getContext("2d");
const retryBtn = document.getElementById("retryBtn");
const scoreText = document.getElementById("score");
const timerText = document.getElementById("timer");
const startScreen = document.getElementById("startScreen");
const startBtn = document.getElementById("startBtn");
const showGuideBtn = document.getElementById("showGuideBtn");
const guideScreen = document.getElementById("guideScreen");
const rankingBtn = document.getElementById("rankingBtn");
const rankingBox = document.getElementById("ranking");

let balls = [];
let particles = [];
let score = 0;
let isGameOver = false;
let isPlaying = false;
let player = { x: 600, y: 400, r: 30 };
let timeLeft;
let ballSpawnTimer;
let gameTimer;
let alreadySaved = false;
let activeCamera = null;

// 난이도 설정
const difficultySettings = {
    easy: {
        ballSpeed: 3,
        ballSpawnRate: 2000,
        ballSize: 14,       // (증가) 타겟 더 크게
        scoreMultiplier: 1,
        maxBalls: 5,
        playerSize: 6,      // 5 → 6으로 증가
        timeLimit: 90
    },
    normal: {
        ballSpeed: 4,
        ballSpawnRate: 1500,
        ballSize: 16,       // (증가) 타겟 더 크게
        scoreMultiplier: 1.5,
        maxBalls: 7,
        playerSize: 5,      // 4 → 5로 증가
        timeLimit: 90
    },
    hard: {
        ballSpeed: 5,
        ballSpawnRate: 1000,
        ballSize: 18,       // (증가) 타겟 더 크게
        scoreMultiplier: 2,
        maxBalls: 10,
        playerSize: 4,      // 3 → 4로 증가
        timeLimit: 90
    }
};

// URL에서 난이도 가져오기
const urlParams = new URLSearchParams(window.location.search);
const currentDifficulty = urlParams.get('difficulty') || 'normal';
const settings = difficultySettings[currentDifficulty];

function getStageSize() {
    const wrapper = document.querySelector('.game-wrapper');
    if (wrapper) {
        const w = Math.floor(wrapper.clientWidth || 0);
        const h = Math.floor(wrapper.clientHeight || 0);
        if (w > 0 && h > 0) return { width: w, height: h };
    }
    const vv = window.visualViewport;
    return {
        width: Math.max(1, Math.floor(vv?.width || window.innerWidth || 1280)),
        height: Math.max(1, Math.floor(vv?.height || window.innerHeight || 720)),
    };
}

function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
}

let lastCanvasSize = { width: canvas.width || 1280, height: canvas.height || 720 };

function setCanvasSize() {
    const { width, height } = getStageSize();
    lastCanvasSize = { width: canvas.width || width, height: canvas.height || height };
    canvas.width = width;
    canvas.height = height;
    canvas.style.width = '100%';
    canvas.style.height = '100%';
}

function applyResizeToGameObjects(oldWidth, oldHeight) {
    if (!isPlaying || !oldWidth || !oldHeight) return;

    const scaleX = canvas.width / oldWidth;
    const scaleY = canvas.height / oldHeight;
    const playerRadius = player.size || player.r || 20;

    player.x = clamp(player.x * scaleX, playerRadius, canvas.width - playerRadius);
    player.y = clamp(player.y * scaleY, playerRadius, canvas.height - playerRadius);

    if (Array.isArray(balls) && balls.length > 0) {
        balls.forEach((ballObj) => {
            if (!ballObj) return;
            const radius = ballObj.size || 10;
            ballObj.x = clamp(ballObj.x * scaleX, radius, canvas.width - radius);
            ballObj.y = clamp(ballObj.y * scaleY, radius, canvas.height - radius);
        });
    }
}

function handleResize() {
    const old = { ...lastCanvasSize };
    setCanvasSize();
    applyResizeToGameObjects(old.width, old.height);
}

setCanvasSize();
window.addEventListener('resize', handleResize);
if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', handleResize, { passive: true });
}

// 에러 처리 함수
function handleError(error) {
    console.error('에러 발생:', error);
    alert('오류가 발생했습니다. 페이지를 새로고침해주세요.');
}

// MediaPipe 초기화 함수
async function initializeMediaPipe() {
    try {
        const pose = new Pose({
            locateFile: (file) => {
                return `https://cdn.jsdelivr.net/npm/@mediapipe/pose/${file}`;
            }
        });

        pose.setOptions({
            modelComplexity: 1, // 모델 복잡도 증가로 정확도 향상
            smoothLandmarks: true,
            minDetectionConfidence: 0.7, // 감지 신뢰도 증가
            minTrackingConfidence: 0.7   // 추적 신뢰도 증가
        });

        pose.onResults((results) => {
            if (results.poseLandmarks && isPlaying) {
                const nose = results.poseLandmarks[0];
                player.x = (1 - nose.x) * canvas.width;
                player.y = nose.y * canvas.height;
            }
        });

        // 실제 화면 크기에 맞춘 카메라 설정
        const { width: displayWidth, height: displayHeight } = getStageSize();
        
        // 카메라 장치 확인
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
            throw new Error('이 브라우저는 카메라를 지원하지 않습니다. Chrome, Edge, Firefox를 사용해주세요.');
        }
        
        const camera = new Camera(video, {
            onFrame: async () => {
                if (isPlaying) {
                    try {
                        await pose.send({image: video});
                    } catch (error) {
                        console.warn('⚠️ Pose 처리 오류:', error);
                    }
                }
            },
            width: displayWidth,
            height: displayHeight,
            facingMode: 'user'
        });

        return camera;
    } catch (error) {
        // 상세한 오류 메시지로 handleError 호출
        let errorMsg = '카메라 오류: ';
        if (error.name === 'NotAllowedError') errorMsg = '카메라 권한이 거부되었습니다. 브라우저 주소창의 카메라 아이콘을 클릭하여 권한을 허용해주세요.';
        else if (error.name === 'NotFoundError') errorMsg = '카메라를 찾을 수 없습니다. 카메라가 연결되어 있는지 확인해주세요.';
        else if (error.name === 'NotReadableError') errorMsg = '카메라가 다른 프로그램에서 사용 중입니다.';
        else errorMsg = error.message || '알 수 없는 오류가 발생했습니다.';
        
        handleError(new Error(errorMsg));
        return null;
    }
}

// 점수 저장 함수
async function saveScore(score) {
    if (alreadySaved) return;
    
    try {
        const scores = JSON.parse(localStorage.getItem('ballGameScores')) || [];
        const playerName = localStorage.getItem("playerName") || "플레이어";
        
        scores.push({
            name: playerName,
            score: score,
            timestamp: Date.now()
        });
        
        // 점수 내림차순 정렬
        scores.sort((a, b) => b.score - a.score);
        
        // 상위 5개만 저장
        const topScores = scores.slice(0, 5);
        localStorage.setItem('ballGameScores', JSON.stringify(topScores));
        
        alreadySaved = true;
        showRanking();
        
        // Firebase에 점수 저장 (꽃3.js, 11.js와 동일한 방식)
        try {
            // Firebase Auth에서 현재 사용자 확인
            if (window.firebase && window.firebase.auth && window.firebase.auth().currentUser) {
                const user = window.firebase.auth().currentUser;
                console.log('로그인된 사용자:', user.uid);
                
                // 상세 게임 기록 저장
                await saveDetailedGameRecord(user.uid, {
                    gameName: '공 피하기',
                    score: score,
                    difficulty: currentDifficulty,
                    playTime: timeLeft,
                    timestamp: new Date().toISOString()
                });
            } else {
                // 로컬 스토리지에서 사용자 정보 확인
                const userInfo = localStorage.getItem('userInfo');
                if (userInfo) {
                    const userData = JSON.parse(userInfo);
                    console.log('로컬 사용자 정보:', userData);
                    
                    // uid가 있으면 Firebase에 저장 시도
                    if (userData.uid) {
                        await saveDetailedGameRecord(userData.uid, {
                            gameName: '공 피하기',
                            score: score,
                            difficulty: currentDifficulty,
                            playTime: timeLeft,
                            timestamp: new Date().toISOString()
                        });
                    }
                } else {
                    console.log('게스트 사용자 - 점수 저장 안됨');
                }
            }
        } catch (error) {
            console.error('Firebase 저장 중 오류 발생:', error);
        }
    } catch (error) {
        console.error("점수 저장 중 오류 발생:", error);
    }
}

// 상세 게임 기록 저장 (꽃3.js, 11.js와 동일한 방식)
async function saveDetailedGameRecord(userId, gameData) {
    console.log('🔥 saveDetailedGameRecord 함수 호출됨:', { userId, score: gameData.score });
    try {
        // Firebase v8 호환성 확인
        if (!window.firebase || !window.firebase.firestore) {
            console.warn('⚠️ Firebase Firestore를 사용할 수 없습니다.');
            return;
        }
        
        const db = window.firebase.firestore();
        
        console.log('✅ Firebase 확인 완료, 저장 시작...');
        
        // 먼저 필요한 문서들을 읽어옴 (배치 작업 전에)
        const gameId = 'ball_dodge_game'; // 공 피하기 게임 ID
        const statsRef = db.collection('users').doc(userId).collection('gameRecords').doc(gameId);
        const profileRef = db.collection('users').doc(userId).collection('profile').doc('basic');
        
        // 병렬로 읽기 작업 수행
        const [statsDoc, profileDoc] = await Promise.all([
            statsRef.get(),
            profileRef.get()
        ]);
        
        // 배치 작업 시작
        const batch = db.batch();
        
        // 1. 게임 기록 저장 (fotal 포탈 표시용: users/uid/gameRecords/gameId/records)
        const recordId = Date.now().toString() + '_' + Math.random().toString(36).substr(2, 9);
        const gameRecordRef = db.collection('users').doc(userId).collection('gameRecords').doc(gameId).collection('records').doc(recordId);
        batch.set(gameRecordRef, {
            ...gameData,
            createdAt: window.firebase.firestore.FieldValue.serverTimestamp()
        });
        
        // 2. 사용자 게임 통계 업데이트
        const currentStats = statsDoc.exists ? statsDoc.data() : {
            totalGames: 0,
            totalScore: 0,
            bestScore: 0,
            averageScore: 0
        };
        
        const newTotalGames = currentStats.totalGames + 1;
        const newTotalScore = (currentStats.totalScore || 0) + gameData.score;
        const newBestScore = Math.max(currentStats.bestScore || 0, gameData.score);
        const newAverageScore = Math.round(newTotalScore / newTotalGames);
        
        batch.set(statsRef, {
            totalGames: newTotalGames,
            totalScore: newTotalScore,
            bestScore: newBestScore,
            averageScore: newAverageScore,
            lastPlayed: window.firebase.firestore.FieldValue.serverTimestamp()
        }, { merge: true });
        
        // 3. 포인트 업데이트 (점수를 포인트로 누적)
        const currentPoints = profileDoc.exists && profileDoc.data().points 
            ? profileDoc.data().points 
            : 0;
        const currentAvailableScore = profileDoc.exists && profileDoc.data().availableScore
            ? profileDoc.data().availableScore
            : 0;
        
        const pointsToAdd = gameData.score; // 1점 = 1포인트
        const newTotalPoints = currentPoints + pointsToAdd;
        const newAvailableScore = currentAvailableScore + pointsToAdd; // availableScore도 함께 업데이트
        
        // 프로필 문서가 없으면 생성하면서 포인트도 설정, 있으면 포인트만 업데이트
        if (!profileDoc.exists) {
            batch.set(profileRef, {
                points: newTotalPoints,
                availableScore: newAvailableScore,
                createdAt: window.firebase.firestore.FieldValue.serverTimestamp(),
                lastPointsUpdate: window.firebase.firestore.FieldValue.serverTimestamp()
            }, { merge: true });
        } else {
            batch.update(profileRef, {
                points: newTotalPoints,
                availableScore: newAvailableScore,
                lastPointsUpdate: window.firebase.firestore.FieldValue.serverTimestamp()
            });
        }
        
        // 5. registeredUsers 컬렉션의 totalScore 및 gameScores 업데이트 (랭킹용)
        try {
            const registeredUserRef = db.collection('registeredUsers').doc(userId);
            const registeredUserDoc = await registeredUserRef.get();
            
            if (registeredUserDoc.exists) {
                const userData = registeredUserDoc.data();
                const currentTotalScore = userData.totalScore !== undefined ? userData.totalScore : 0;
                const newTotalScore = currentTotalScore + gameData.score;
                
                // 게임별 점수 업데이트
                const gameScores = userData.gameScores || {};
                const currentGameScore = gameScores[gameId] || 0;
                const newGameScore = Math.max(currentGameScore, gameData.score); // 최고 점수만 저장
                gameScores[gameId] = newGameScore;
                
                console.log(`📊 registeredUsers 업데이트: ${userId}, 게임: ${gameId}, 현재 점수: ${currentGameScore}, 추가 점수: ${gameData.score}, 새 점수: ${newGameScore}, 총점: ${newTotalScore}`);
                
                // totalScore와 gameScores 필드 업데이트
                batch.set(registeredUserRef, {
                    totalScore: newTotalScore,
                    gameScores: gameScores,
                    lastGamePlayed: window.firebase.firestore.FieldValue.serverTimestamp()
                }, { merge: true });
            } else {
                console.warn(`⚠️ registeredUsers 문서가 존재하지 않음: ${userId}`);
                // 문서가 없으면 생성
                if (profileDoc.exists) {
                    const profileData = profileDoc.data();
                    console.log(`📝 registeredUsers 문서 생성 시도: ${userId}`);
                    batch.set(registeredUserRef, {
                        nickname: profileData.nickname || profileData.name || '사용자',
                        email: profileData.email || '',
                        name: profileData.name || profileData.nickname || '사용자',
                        totalScore: gameData.score,
                        gameScores: { [gameId]: gameData.score },
                        registeredAt: window.firebase.firestore.FieldValue.serverTimestamp(),
                        isActive: true,
                        lastGamePlayed: window.firebase.firestore.FieldValue.serverTimestamp()
                    }, { merge: true });
                }
            }
        } catch (error) {
            console.error('❌ registeredUsers 업데이트 오류:', error);
            console.error('에러 상세:', error.message, error.code);
        }
        
        // 6. 전체 통계 업데이트 (게임 플레이 수 증가)
        try {
            const statisticsRef = db.collection('statistics').doc('global');
            const statisticsDoc = await statisticsRef.get();
            
            if (statisticsDoc.exists) {
                const currentStats = statisticsDoc.data();
                const currentGamePlays = currentStats.totalGamePlays || 0;
                batch.update(statisticsRef, {
                    totalGamePlays: window.firebase.firestore.FieldValue.increment(1),
                    lastUpdated: window.firebase.firestore.FieldValue.serverTimestamp()
                });
                console.log(`📈 전체 통계 업데이트: 게임 플레이 수 ${currentGamePlays} → ${currentGamePlays + 1}`);
            } else {
                // 문서가 없으면 생성
                batch.set(statisticsRef, {
                    totalGamePlays: 1,
                    lastUpdated: window.firebase.firestore.FieldValue.serverTimestamp()
                }, { merge: true });
                console.log('📈 전체 통계 문서 생성: 게임 플레이 수 1');
            }
        } catch (error) {
            console.error('❌ 통계 업데이트 오류:', error);
            // 통계 업데이트 실패는 게임 기록 저장을 막지 않음
        }
        
        // 배치 실행
        await batch.commit();
        
        console.log('✅ 게임 기록, 통계, 포인트 저장 완료:', {
            userId: userId,
            score: gameData.score,
            pointsAdded: pointsToAdd,
            totalPoints: newTotalPoints,
            availableScore: newAvailableScore,
            totalGames: newTotalGames,
            totalScore: newTotalScore,
            profilePath: `users/${userId}/profile/basic`
        });
        
        // 저장 후 즉시 확인
        const verifyProfileDoc = await profileRef.get();
        if (verifyProfileDoc.exists) {
            const savedData = verifyProfileDoc.data();
            console.log('🔍 저장 확인 - 현재 포인트:', savedData.points, 'availableScore:', savedData.availableScore);
        } else {
            console.warn('⚠️ 프로필 문서가 여전히 존재하지 않습니다.');
        }
    } catch (error) {
        console.error('❌ 게임 기록 저장 실패:', error);
        console.error('에러 상세:', error.message, error.stack);
    }
}

// 랭킹 표시 함수
async function showRanking() {
    try {
        rankingBox.classList.add("show");
        rankingBox.innerHTML = '<div class="ranking-title">🏆 TOP 5</div><div style="text-align:center;padding:20px;">로딩중...</div>';
        
        // Firebase에서 전체 랭킹 가져오기
        if (window.firebase && window.firebase.firestore) {
            const db = window.firebase.firestore();
            const usersSnapshot = await db.collection('users').get();
            
            const allScores = [];
            
            for (const userDoc of usersSnapshot.docs) {
                const userId = userDoc.id;
                const userData = userDoc.data();
                let userName = userData.displayName || userData.nickname || userData.name;
                if (!userName && userData.email) {
                    userName = userData.email.split('@')[0];
                }
                if (!userName) userName = '플레이어';
                
                // ball_dodge_game 기록 조회
                try {
                    const recordsRef = db.collection('users').doc(userId).collection('gameRecords');
                    const recordsSnapshot = await recordsRef.where('gameType', '==', 'ball_dodge_game').orderBy('score', 'desc').limit(1).get();
                    
                    if (!recordsSnapshot.empty) {
                        const bestRecord = recordsSnapshot.docs[0].data();
                        allScores.push({
                            name: userName,
                            score: bestRecord.score || 0
                        });
                    }
                } catch (e) {
                    // 권한 오류 무시
                }
            }
            
            // 점수순 정렬
            allScores.sort((a, b) => b.score - a.score);
            const top5 = allScores.slice(0, 5);
            
            if (top5.length > 0) {
                let html = '<div class="ranking-title">🏆 TOP 5</div>';
                top5.forEach(({name, score}, index) => {
                    const medal = index === 0 ? '🥇' : index === 1 ? '🥈' : index === 2 ? '🥉' : '';
                    html += `
                        <div class="ranking-item">
                            <div>${medal} ${name}</div>
                            <div>${score}점</div>
                        </div>
                    `;
                });
                rankingBox.innerHTML = html;
                return;
            }
        }
        
        // Firebase 실패 시 로컬 랭킹 표시
        const scores = JSON.parse(localStorage.getItem('ballGameScores')) || [];
        let html = '<div class="ranking-title">🏆 TOP 5</div>';
        
        if (scores.length === 0) {
            html += '<div style="text-align:center;padding:20px;color:#888;">기록이 없습니다</div>';
        } else {
            scores.forEach(({name, score}) => {
                html += `
                    <div class="ranking-item">
                        <div>${name}</div>
                        <div>${score}점</div>
                    </div>
                `;
            });
        }
        
        rankingBox.innerHTML = html;
    } catch (error) {
        console.error("랭킹 로딩 중 오류 발생:", error);
        // 오류 시 로컬 랭킹
        const scores = JSON.parse(localStorage.getItem('ballGameScores')) || [];
        let html = '<div class="ranking-title">🏆 TOP 5</div>';
        scores.forEach(({name, score}) => {
            html += `<div class="ranking-item"><div>${name}</div><div>${score}점</div></div>`;
        });
        rankingBox.innerHTML = html;
    }
}

// 게임 시작 함수
async function startGame() {
    try {
        isPlaying = true;
        isGameOver = false;
        startScreen.style.display = "none";
        guideScreen.style.display = "none";
        rankingBox.classList.remove('show');
        score = 0;
        balls = [];
        particles = [];
        timeLeft = 0; // 0에서 시작하여 증가
        alreadySaved = false;
        
        // Canvas 실제 해상도를 현재 화면 크기에 맞춤
        setCanvasSize();
        const { width: displayWidth, height: displayHeight } = getStageSize();
        
        player = {
            x: canvas.width / 2,
            y: canvas.height / 2,
            size: settings.playerSize,
            speed: 5
        };
        
        scoreText.textContent = "0점";
        timerText.textContent = `${timeLeft}초`;

        // 기존 카메라가 있으면 정리 후 재시작
        if (activeCamera) {
            try {
                activeCamera.stop();
            } catch (_) {}
            activeCamera = null;
        }
        
        const camera = await initializeMediaPipe();
        if (camera) {
            activeCamera = camera;
            // 카메라 품질 개선 설정
            if (video.srcObject && video.srcObject.getVideoTracks) {
                const track = video.srcObject.getVideoTracks()[0];
                if (track && track.getCapabilities) {
                    const capabilities = track.getCapabilities();
                    if (capabilities.width && capabilities.height) {
                        const idealWidth = Math.min(displayWidth, 1920);
                        const idealHeight = Math.min(displayHeight, 1080);
                        
                        track.applyConstraints({
                            width: { ideal: idealWidth },
                            height: { ideal: idealHeight },
                            frameRate: { ideal: 30 }
                        });
                    }
                }
            }
            
            try {
                await camera.start();
            } catch (error) {
                let errorMsg = '카메라 시작 오류: ';
                if (error.name === 'NotAllowedError') errorMsg += '카메라 권한이 거부되었습니다. 브라우저 주소창의 카메라 아이콘을 클릭하여 권한을 허용해주세요.';
                else if (error.name === 'NotFoundError') errorMsg += '카메라를 찾을 수 없습니다. 카메라가 연결되어 있는지 확인해주세요.';
                else if (error.name === 'NotReadableError') errorMsg += '카메라가 다른 프로그램에서 사용 중입니다.';
                else errorMsg += error.message || '알 수 없는 오류가 발생했습니다.';
                throw new Error(errorMsg);
            }
        }
        
        // 이전 타이머 제거
        if (ballSpawnTimer) clearInterval(ballSpawnTimer);
        if (gameTimer) clearInterval(gameTimer);

        // 공 생성 타이머
        ballSpawnTimer = setInterval(() => {
            if (balls.length < settings.maxBalls) {
                balls.push(new Ball());
            }
        }, settings.ballSpawnRate);

        // 게임 타이머 (0에서 증가)
        gameTimer = setInterval(() => {
            if (!isGameOver) {
                timeLeft++;
                timerText.textContent = `${timeLeft}초`;
                score++;
                scoreText.textContent = `${score}점`;
                
                if (timeLeft >= settings.timeLimit) {
                    gameOver();
                }
            }
        }, 1000);
        
        // 게임 루프 시작
        loop();
    } catch (error) {
        handleError(error);
    }
}

// 게임 오버 함수
async function gameOver() {
    isGameOver = true;
    isPlaying = false;
    clearInterval(ballSpawnTimer);
    clearInterval(gameTimer);
    
    // 점수 저장
    await saveScore(score);
    
    // 게임 종료 화면 표시
    showGameEndScreen();
}

// 게임 종료 화면 표시
function showGameEndScreen() {
    // 기존 재시작 버튼 숨기기
    retryBtn.style.display = "none";
    
    // 게임 종료 메시지 표시
    const gameOverDiv = document.createElement('div');
    gameOverDiv.style.cssText = `
        position: fixed;
        top: 50%;
        left: 50%;
        transform: translate(-50%, -50%);
        background: rgba(0,0,0,0.9);
        color: white;
        padding: 40px;
        border-radius: 20px;
        text-align: center;
        z-index: 1000;
        border: 2px solid #00fff2;
        max-width: 90vw;
        width: auto;
        box-sizing: border-box;
    `;
    
    gameOverDiv.innerHTML = `
        <h2 style="color: #00fff2; margin-bottom: 20px;">게임 종료!</h2>
        <p style="font-size: 1.2em; margin-bottom: 10px;">최종 점수: ${score}</p>
        <p style="font-size: 1em; margin-bottom: 20px; color: #aaa;">생존 시간: ${timeLeft}초</p>
        <div style="display: flex; gap: 15px; justify-content: center; margin-top: 20px; flex-wrap: wrap;">
            <button onclick="location.reload()" style="
                background: linear-gradient(45deg, #00fff2, #0099ff);
                border: none;
                padding: 15px 30px;
                border-radius: 25px;
                color: black;
                font-size: 16px;
                cursor: pointer;
                font-weight: bold;
            ">다시 시작</button>
            <button onclick="window.location.href='../FEGhtml/fotal.html?fromGame=true'" style="
                background: linear-gradient(45deg, #4facfe, #00f2fe);
                border: none;
                padding: 15px 30px;
                border-radius: 25px;
                color: white;
                font-size: 16px;
                cursor: pointer;
                font-weight: bold;
            ">게임선택</button>
        </div>
    `;
    
    document.body.appendChild(gameOverDiv);
}

// Ball 클래스
class Ball {
    constructor() {
        this.size = settings.ballSize;
        // 수직/수평 장애물 타입 결정 (기본 35% 확률로 수평)
        this.direction = Math.random() < 0.35 ? 'horizontal' : 'vertical';
        this.reset();
    }

    reset() {
        this.speed = settings.ballSpeed;
        if (this.direction === 'vertical') {
            this.x = Math.random() * canvas.width;
            this.y = -this.size;
            this.vx = 0;
            this.vy = this.speed;
        } else {
            // 수평 장애물: 화면 좌/우에서 진입, 임의의 Y 위치
            const fromLeft = Math.random() < 0.5;
            this.x = fromLeft ? -this.size : canvas.width + this.size;
            this.y = Math.random() * canvas.height;
            this.vx = fromLeft ? this.speed : -this.speed;
            this.vy = 0;
        }
        // 더 화려한 색상 조합
        const colors = [
            '#FF0000', // 빨강
            '#00FF00', // 라임
            '#0000FF', // 파랑
            '#FF00FF', // 마젠타
            '#FFFF00', // 노랑
            '#00FFFF'  // 시안
        ];
        this.color = colors[Math.floor(Math.random() * colors.length)];
    }

    update() {
        // 수직/수평 모두 지원
        this.x += this.vx ?? 0;
        this.y += this.vy ?? this.speed;
        
        // 화면 밖으로 나가면 리셋
        if (this.direction === 'vertical') {
            if (this.y > canvas.height + this.size) this.reset();
        } else {
            if (this.x < -this.size || this.x > canvas.width + this.size) this.reset();
        }
        
        const dx = this.x - player.x;
        const dy = this.y - player.y;
        const distance = Math.sqrt(dx * dx + dy * dy);
        
        if (distance < this.size + player.size) {
            gameOver();
        }
    }

    draw() {
        // 그림자 효과 (더 강하게)
        ctx.shadowBlur = 20;
        ctx.shadowColor = this.color;
        
        // 메인 원 (더 크게)
        ctx.beginPath();
        ctx.arc(this.x, this.y, this.size, 0, Math.PI * 2);
        ctx.fillStyle = this.color;
        ctx.fill();
        
        // 흰색 테두리 (더 두껍게)
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 3;
        ctx.stroke();
        
        // 안쪽 그라데이션 (더 선명하게)
        const gradient = ctx.createRadialGradient(
            this.x, this.y, 0,
            this.x, this.y, this.size
        );
        gradient.addColorStop(0, '#FFFFFF');
        gradient.addColorStop(0.4, this.color);
        gradient.addColorStop(1, this.color);
        
        ctx.beginPath();
        ctx.arc(this.x, this.y, this.size - 3, 0, Math.PI * 2);
        ctx.fillStyle = gradient;
        ctx.fill();
        
        // 외부 네온 링 (더 눈에 띄게)
        ctx.beginPath();
        ctx.arc(this.x, this.y, this.size + 2, 0, Math.PI * 2);
        ctx.strokeStyle = this.color;
        ctx.lineWidth = 2;
        ctx.stroke();
        
        // 네온 효과 초기화
        ctx.shadowBlur = 0;
    }
}

// 그리기 함수
function draw() {
    // 더 선명한 렌더링을 위한 설정
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    
    // Canvas 해상도에 맞춘 클리어
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    
    // 플레이어 그리기
    ctx.shadowBlur = 25;        // 그림자 효과 강화
    ctx.shadowColor = '#00fff2';
    
    // 외부 네온 링 (더 크게)
    ctx.beginPath();
    ctx.arc(player.x, player.y, player.size + 6, 0, Math.PI * 2);
    ctx.strokeStyle = '#00fff2';
    ctx.lineWidth = 3;          // 선 두께 증가
    ctx.stroke();
    
    // 메인 원
    ctx.beginPath();
    ctx.arc(player.x, player.y, player.size, 0, Math.PI * 2);
    
    // 그라데이션 효과
    const gradient = ctx.createRadialGradient(
        player.x, player.y, 0,
        player.x, player.y, player.size
    );
    gradient.addColorStop(0, '#FFFFFF');
    gradient.addColorStop(0.3, '#00fff2');
    gradient.addColorStop(1, '#0066ff');
    
    ctx.fillStyle = gradient;
    ctx.fill();
    
    // 흰색 테두리 (더 두껍게)
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 3;          // 선 두께 증가
    ctx.stroke();
    
    // 네온 효과 초기화
    ctx.shadowBlur = 0;
    
    // 공 그리기
    balls.forEach(ball => ball.draw());
}

// 게임 루프
function loop() {
    if (!isGameOver) {
        balls.forEach(ball => ball.update());
        draw();
        // 더 부드러운 애니메이션을 위한 requestAnimationFrame
        requestAnimationFrame(loop);
    }
}

// 이벤트 리스너
// 가이드 표시 여부 확인 함수
function checkShouldShowGuide() {
    const today = new Date().toDateString(); // 오늘 날짜 문자열
    const dontShowToday = localStorage.getItem('dontShowGuideToday');
    const lastDontShowDate = localStorage.getItem('lastDontShowDate');
    
    console.log('가이드 체크:', { today, dontShowToday, lastDontShowDate }); // 디버깅
    
    // 오늘 날짜와 저장된 날짜가 같고, 보지 않기가 체크되어 있으면 false
    if (dontShowToday === 'true' && lastDontShowDate === today) {
        console.log('오늘 하루 가이드 보지 않기 설정으로 가이드 숨김');
        return false;
    }
    
    // 날짜가 바뀌었으면 설정 초기화
    if (lastDontShowDate !== today) {
        localStorage.removeItem('dontShowGuideToday');
        localStorage.removeItem('lastDontShowDate');
        console.log('날짜가 바뀌어 가이드 설정 초기화');
    }
    
    console.log('가이드를 표시합니다');
    return true;
}

showGuideBtn.addEventListener("click", () => {
    // 가이드 표시 여부 체크
    const shouldShowGuide = checkShouldShowGuide();
    if (shouldShowGuide) {
        startScreen.style.display = "none";
        guideScreen.style.display = "flex";
        guideScreen.style.opacity = "1";
    } else {
        // 가이드 없이 바로 게임 시작
        startScreen.style.display = "none";
        startGame();
    }
});

startBtn.addEventListener("click", () => {
    // 체크박스 상태 확인
    const dontShowTodayCheckbox = document.getElementById('dontShowToday');
    if (dontShowTodayCheckbox && dontShowTodayCheckbox.checked) {
        // 오늘 날짜 저장
        const today = new Date().toDateString();
        localStorage.setItem('dontShowGuideToday', 'true');
        localStorage.setItem('lastDontShowDate', today);
        console.log('오늘 하루 가이드 보지 않기 설정 저장:', today);
    }
    
    startGame();
});

retryBtn.addEventListener("click", () => {
    startScreen.style.display = "flex";
    retryBtn.style.display = "none";
    rankingBox.classList.remove('show');
    isPlaying = false;
    balls = [];
    particles = [];
    alreadySaved = false;
    score = 0;
    timeLeft = 0;
    scoreText.textContent = "0점";
    timerText.textContent = `${timeLeft}초`;
});

rankingBtn.addEventListener("click", () => {
    if (rankingBox.classList.contains("show")) {
        rankingBox.classList.remove("show");
    } else {
        showRanking();
    }
});

// 플레이어 이름이 없으면 설정
if (!localStorage.getItem("playerName")) {
    localStorage.setItem("playerName", "플레이어" + Math.floor(Math.random() * 1000));
}

// 초기 랭킹 표시 (숨김 상태로)
showRanking();
