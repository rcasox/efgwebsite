        // DOM 요소들
        const video = document.getElementById("video");
        const canvas = document.getElementById("canvas");
        const ctx = canvas.getContext("2d");
        
        const scoreText = document.getElementById("score");
        const timerText = document.getElementById("timer");
        const rankEl = document.getElementById("ranking");
        const startScreen = document.getElementById("startScreen");
        const retryBtn = document.getElementById("retryBtn");
        const rankingBtn = document.getElementById("rankingBtn");
        const bgm = document.getElementById('bgm');
        if (bgm) {
            bgm.volume = 0.5;
            bgm.muted = true;
        }
        
        // 게임 상태 변수
        let score = 0;
        let timeLeft = 90;
        let isPlaying = false;
        let gameStartTime = null;
        let gameTimer;
        let handPosition = null; // 손 위치
        
        // 스틱 관련 변수
        const STICK_LENGTH = 100; // 스틱 길이
        const STICK_WIDTH = 15; // 스틱 너비
        const STICK_FALL_SPEED = 10; // 스틱 낙하 속도 (더 빠르게)
        const TOUCH_RADIUS = 60; // 손이 닿아야 하는 반경
        
        let sticks = []; // 현재 화면의 스틱들
        let stickSpawnTimer = 0;
        let stickSpawnInterval = 1200; // 1.2초마다 새 스틱 생성
        let successfulReactions = 0;
        let missedReactions = 0;
        
        // MediaPipe 변수
        let hands = null;
        let camera = null;
        
        // 캔버스 크기 설정
        canvas.width = 1200;
        canvas.height = 800;
        
        // 스틱 클래스
        class Stick {
            constructor() {
                // 화면 상단 랜덤 위치에서 시작
                this.x = Math.random() * (canvas.width - 100) + 50;
                this.y = -50; // 화면 위에서 시작
                this.angle = Math.PI / 2; // 일자로 떨어지도록 수직 각도 고정 (90도)
                this.length = STICK_LENGTH;
                this.isTouched = false; // 손이 닿았는지
                this.touchedTime = null; // 닿은 시간
                this.createdTime = Date.now();
                this.lifeTime = 5000; // 생존 시간 (5초)
                this.fallSpeed = STICK_FALL_SPEED + Math.random() * 2; // 낙하 속도 (약간의 랜덤, 더 빠르게)
                
                // 랜덤 색상
                const colors = [
                    '#00fff2', '#00ff88', '#88ff00', '#ffff00',
                    '#ff8800', '#ff0088', '#8800ff', '#0088ff',
                    '#ff4444', '#44ff44', '#4444ff', '#ffff44'
                ];
                this.color = colors[Math.floor(Math.random() * colors.length)];
            }
            
            update() {
                if (this.isTouched) return;
                
                // 중력 효과로 아래로 떨어짐
                this.y += this.fallSpeed;
            }
            
            draw(ctx) {
                if (this.isTouched) return; // 닿은 스틱은 그리지 않음
                
                // 스틱의 중심점 계산
                const centerX = this.x;
                const centerY = this.y;
                
                // 일자로 떨어지는 스틱 (수직)의 끝점 계산
                const halfLength = this.length / 2;
                const endX1 = centerX; // 수직이므로 X는 동일
                const endY1 = centerY - halfLength; // 위쪽 끝
                const endX2 = centerX; // 수직이므로 X는 동일
                const endY2 = centerY + halfLength; // 아래쪽 끝
                
                // 스틱 그리기
                ctx.save();
                ctx.strokeStyle = this.color;
                ctx.lineWidth = STICK_WIDTH;
                ctx.lineCap = 'round';
                ctx.shadowBlur = 15;
                ctx.shadowColor = this.color;
                
                ctx.beginPath();
                ctx.moveTo(endX1, endY1);
                ctx.lineTo(endX2, endY2);
                ctx.stroke();
                
                // 스틱 양 끝 부분 강조
                ctx.fillStyle = this.color;
                ctx.beginPath();
                ctx.arc(endX1, endY1, STICK_WIDTH / 2, 0, Math.PI * 2);
                ctx.fill();
                ctx.beginPath();
                ctx.arc(endX2, endY2, STICK_WIDTH / 2, 0, Math.PI * 2);
                ctx.fill();
                
                ctx.restore();
            }
            
            getCenterPosition() {
                return {
                    x: this.x,
                    y: this.y
                };
            }
            
            checkCollision(handPos) {
                if (!handPos || this.isTouched) return false;
                
                // 화면 밖으로 나갔는지 확인
                if (this.y > canvas.height + 50) {
                    return false;
                }
                
                const centerPos = this.getCenterPosition();
                const distance = Math.sqrt(
                    Math.pow(handPos.x - centerPos.x, 2) + 
                    Math.pow(handPos.y - centerPos.y, 2)
                );
                
                return distance < TOUCH_RADIUS;
            }
            
            touch() {
                if (this.isTouched) return;
                
                this.isTouched = true;
                this.touchedTime = Date.now();
                
                // 반응 속도에 따른 점수 계산
                const reactionTime = this.touchedTime - this.createdTime;
                const maxScore = 100;
                let points = Math.max(10, maxScore - Math.floor(reactionTime / 20));
                
                // 완벽한 타이밍 보너스 (1초 이내)
                if (reactionTime < 1000) {
                    points += 50;
                }
                
                // 높은 위치에서 잡으면 보너스
                const heightBonus = Math.max(0, (canvas.height - this.y) / canvas.height * 30);
                points += Math.floor(heightBonus);
                
                score += points;
                successfulReactions++;
                updateScore();
                
                console.log(`✅ 스틱 반응 성공! 반응 시간: ${reactionTime}ms, 점수: ${points}점`);
            }
        }
        
        // 점수 업데이트
        function updateScore() {
            if (scoreText) {
                scoreText.textContent = `점수: ${score}`;
            }
        }
        
        // 타이머 업데이트
        function updateTimer() {
            if (timerText) {
                timerText.textContent = `남은 시간: ${timeLeft}초`;
            }
        }
        
        // 스틱 생성
        function spawnStick() {
            const stick = new Stick();
            sticks.push(stick);
            console.log(`🎯 새 스틱 생성: 위치 (${stick.x.toFixed(0)}, ${stick.y.toFixed(0)})`);
        }
        
        // 손 위치 추적
        function updateHandPosition(results) {
            if (!results.multiHandLandmarks || results.multiHandLandmarks.length === 0) {
                handPosition = null;
                return;
            }
            
            // 첫 번째 손의 검지 끝 사용
            const hand = results.multiHandLandmarks[0];
            const indexFinger = hand[8]; // 검지 끝
            
            // 좌표 변환 (MediaPipe는 0-1 범위, 캔버스는 픽셀)
            handPosition = {
                x: (1 - indexFinger.x) * canvas.width,
                y: indexFinger.y * canvas.height
            };
        }
        
        // 충돌 감지
        function checkCollisions() {
            if (!handPosition) return;
            
            sticks.forEach(stick => {
                if (stick.checkCollision(handPosition)) {
                    stick.touch();
                }
            });
        }
        
        // 스틱 업데이트 및 제거
        function updateSticks() {
            const currentTime = Date.now();
            
            sticks = sticks.filter(stick => {
                // 생존 시간 초과 또는 닿은 스틱은 제거
                if (stick.isTouched) {
                    return false;
                }
                
                // 화면 밖으로 나간 스틱 제거
                if (stick.y > canvas.height + 100) {
                    missedReactions++;
                    return false;
                }
                
                const elapsed = currentTime - stick.createdTime;
                if (elapsed > stick.lifeTime) {
                    missedReactions++;
                    return false;
                }
                
                stick.update();
                return true;
            });
        }
        
        // 게임 렌더링
        function render() {
            ctx.clearRect(0, 0, canvas.width, canvas.height);
            
            if (!isPlaying) return;
            
            // 스틱 그리기
            sticks.forEach(stick => {
                stick.draw(ctx);
            });
            
            // 손 위치 표시
            if (handPosition) {
                ctx.save();
                ctx.fillStyle = '#ff4444';
                ctx.globalAlpha = 0.7;
                ctx.beginPath();
                ctx.arc(handPosition.x, handPosition.y, TOUCH_RADIUS, 0, Math.PI * 2);
                ctx.fill();
                ctx.globalAlpha = 1;
                ctx.fillStyle = '#ffffff';
                ctx.beginPath();
                ctx.arc(handPosition.x, handPosition.y, 10, 0, Math.PI * 2);
                ctx.fill();
                ctx.restore();
            }
        }
        
        // 게임 루프 (MediaPipe 콜백에서 호출)
        function updateGame() {
            if (!isPlaying) return;
            
            updateSticks();
            checkCollisions();
            
            // 스틱 생성 타이머
            stickSpawnTimer++;
            if (stickSpawnTimer >= stickSpawnInterval / 16) { // 60fps 가정
                spawnStick();
                stickSpawnTimer = 0;
                
                // 시간이 지날수록 생성 간격 감소 (난이도 증가)
                if (stickSpawnInterval > 600) {
                    stickSpawnInterval -= 15;
                }
            }
        }
        
        // 게임 시작
        async function startGame() {
            console.log('🎮 게임 시작!');
            
            // 초기화
            score = 0;
            timeLeft = 90;
            isPlaying = true;
            gameStartTime = Date.now();
            sticks = [];
            stickSpawnTimer = 0;
            stickSpawnInterval = 1500;
            successfulReactions = 0;
            missedReactions = 0;
            
            updateScore();
            updateTimer();
            
            // 시작 화면 숨기기
            if (startScreen) {
                startScreen.style.display = 'none';
            }
            
            // BGM 재생
            if (bgm) {
                bgm.muted = false;
                bgm.play().catch(() => {});
            }
            
            // 게임 타이머 시작
            gameTimer = setInterval(() => {
                timeLeft--;
                updateTimer();
                
                if (timeLeft <= 0) {
                    endGame();
                }
            }, 1000);
            
            // 게임 시작 (게임 루프는 MediaPipe 콜백에서 처리)
        }
        
        // 게임 종료
        async function endGame() {
            console.log('🏁 게임 종료!');
            
            isPlaying = false;
            clearInterval(gameTimer);
            
            if (bgm) {
                bgm.pause();
            }
            
            // Firebase에 점수 저장
            let userId = null;
            let userName = null;
            
            try {
                // Firebase Auth 확인
                const user = window.firebase.auth().currentUser;
                if (user) {
                    userId = user.uid;
                    userName = user.displayName || user.email;
                    console.log('✅ Firebase 사용자 확인:', userName);
                } else {
                    // localStorage에서 uid 확인
                    const userInfo = localStorage.getItem('userInfo');
                    if (userInfo) {
                        try {
                            const parsed = JSON.parse(userInfo);
                            userId = parsed.uid;
                            userName = parsed.displayName || parsed.email || '게스트';
                            console.log('✅ localStorage 사용자 확인:', userName);
                        } catch (e) {
                            console.warn('⚠️ localStorage 파싱 실패');
                        }
                    }
                }
                
                // 게임 기록 저장
                if (userId) {
                    const playTime = 90 - timeLeft;
                    const accuracy = successfulReactions + missedReactions > 0 
                        ? (successfulReactions / (successfulReactions + missedReactions) * 100).toFixed(1)
                        : 0;
                    
                    await saveDetailedGameRecord(userId, {
                        gameName: '리액션 스틱 게임',
                        score: score,
                        playTime: playTime,
                        accuracy: parseFloat(accuracy),
                        successfulReactions: successfulReactions,
                        missedReactions: missedReactions,
                        totalReactions: successfulReactions + missedReactions,
                        timestamp: new Date().toISOString()
                    });
                }
                
                // 점수 저장 (랭킹용)
                if (userName) {
                    saveScore(userName, score);
                    if (rankEl) {
                        rankEl.classList.add('show');
                    }
                } else {
                    const name = prompt("이름을 입력하세요:");
                    if (name && name.trim()) {
                        saveScore(name.trim(), score);
                        if (rankEl) {
                            rankEl.classList.add('show');
                        }
                    }
                }
            } catch (error) {
                console.error('❌ 게임 종료 처리 오류:', error);
            }
            
            showGameEndButtons();
        }
        
        // 상세 게임 기록 저장
        async function saveDetailedGameRecord(userId, gameData) {
            try {
                console.log('💾 게임 기록 저장 시작:', userId, gameData);
                
                const db = window.firebase.firestore();
                const FieldValue = window.firebase.firestore.FieldValue;
                
                // 게임 ID
                const gameId = 'reaction_stick';
                const gameRecordId = Date.now().toString();
                
                // 배치 작업으로 여러 문서 업데이트
                const batch = db.batch();
                
                // 1. 게임 기록 저장
                const recordRef = db.collection('users')
                    .doc(userId)
                    .collection('gameRecords')
                    .doc(gameId)
                    .collection('records')
                    .doc(gameRecordId);
                
                batch.set(recordRef, {
                    ...gameData,
                    createdAt: FieldValue.serverTimestamp()
                });
                
                // 2. 사용자 게임 통계 업데이트
                const statsRef = db.collection('users')
                    .doc(userId)
                    .collection('gameStats')
                    .doc(gameId);
                
                const statsDoc = await statsRef.get();
                const currentStats = statsDoc.exists ? statsDoc.data() : {
                    totalGames: 0,
                    totalScore: 0,
                    bestScore: 0,
                    averageScore: 0,
                    lastPlayed: null
                };
                
                const newTotalGames = (currentStats.totalGames || 0) + 1;
                const newTotalScore = (currentStats.totalScore || 0) + gameData.score;
                const newBestScore = Math.max(currentStats.bestScore || 0, gameData.score);
                const newAverageScore = Math.floor(newTotalScore / newTotalGames);
                
                batch.set(statsRef, {
                    totalGames: newTotalGames,
                    totalScore: newTotalScore,
                    bestScore: newBestScore,
                    averageScore: newAverageScore,
                    lastPlayed: FieldValue.serverTimestamp(),
                    updatedAt: FieldValue.serverTimestamp()
                }, { merge: true });
                
                // 3. 사용자 프로필에 포인트 및 availableScore 업데이트
                const profileRef = db.collection('users')
                    .doc(userId)
                    .collection('profile')
                    .doc('basic');
                
                const profileDoc = await profileRef.get();
                const currentProfile = profileDoc.exists ? profileDoc.data() : {
                    points: 0,
                    availableScore: 0
                };
                
                const pointsToAdd = gameData.score; // 점수 = 포인트
                const newPoints = (currentProfile.points || 0) + pointsToAdd;
                const newAvailableScore = (currentProfile.availableScore || 0) + pointsToAdd;
                
                batch.set(profileRef, {
                    points: newPoints,
                    availableScore: newAvailableScore,
                    updatedAt: FieldValue.serverTimestamp()
                }, { merge: true });
                
                // 4. registeredUsers 컬렉션의 totalScore 및 gameScores 업데이트 (랭킹용)
                try {
                    const registeredUserRef = db.collection('registeredUsers').doc(userId);
                    const registeredUserDoc = await registeredUserRef.get();
                    
                    if (registeredUserDoc.exists) {
                        const userData = registeredUserDoc.data();
                        const currentTotalScore = userData.totalScore !== undefined ? userData.totalScore : 0;
                        const newTotalScore = currentTotalScore + gameData.score;
                        
                        // 게임별 점수 업데이트 (랭킹용 - 최고 점수만 저장)
                        const gameScores = userData.gameScores || {};
                        const currentGameScore = gameScores[gameId] || 0;
                        const newGameScore = Math.max(currentGameScore, gameData.score); // 최고 점수만 저장
                        gameScores[gameId] = newGameScore;
                        
                        console.log(`📊 registeredUsers 업데이트: ${userId}, 게임: ${gameId}, 현재 점수: ${currentGameScore}, 추가 점수: ${gameData.score}, 새 점수: ${newGameScore}, 총점: ${newTotalScore}`);
                        
                        // totalScore와 gameScores 필드 업데이트
                        batch.set(registeredUserRef, {
                            totalScore: newTotalScore,
                            gameScores: gameScores,
                            lastGamePlayed: FieldValue.serverTimestamp()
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
                                registeredAt: FieldValue.serverTimestamp(),
                                isActive: true,
                                lastGamePlayed: FieldValue.serverTimestamp()
                            }, { merge: true });
                        }
                    }
                } catch (error) {
                    console.error('❌ registeredUsers 업데이트 오류:', error);
                    console.error('에러 상세:', error.message, error.code);
                }
                
                // 배치 실행
                await batch.commit();
                
                console.log('✅ 게임 기록 저장 완료!', {
                    pointsAdded: pointsToAdd,
                    totalPoints: newPoints,
                    availableScore: newAvailableScore
                });
            } catch (error) {
                console.error('❌ 게임 기록 저장 실패:', error);
            }
        }
        
        // 점수 저장 (랭킹용)
        async function saveScore(name, score) {
            try {
                // Firebase가 제대로 초기화되었는지 확인
                if (!window.firebase || !window.firebase.firestore) {
                    console.warn('⚠️ Firebase가 초기화되지 않았습니다. 로컬 스토리지에 저장합니다.');
                    saveScoreToLocal(name, score);
                    return;
                }
                
                const db = window.firebase.firestore();
                await db.collection('reactionStickRanking').add({
                    name: name,
                    score: score,
                    timestamp: window.firebase.firestore.FieldValue.serverTimestamp()
                });
                console.log('✅ 랭킹 저장 완료:', name, score);
                showRanking();
            } catch (error) {
                console.error('❌ 랭킹 저장 실패:', error);
                console.warn('⚠️ 로컬 스토리지에 대체 저장합니다.');
                // Firestore 저장 실패 시 로컬 스토리지에 저장
                saveScoreToLocal(name, score);
            }
        }
        
        // 로컬 스토리지에 점수 저장 (폴백)
        function saveScoreToLocal(name, score) {
            try {
                const scores = JSON.parse(localStorage.getItem('reactionStickScores') || '[]');
                scores.push({
                    name: name,
                    score: score,
                    timestamp: Date.now()
                });
                // 점수 내림차순 정렬 후 상위 100개만 저장
                scores.sort((a, b) => b.score - a.score);
                const topScores = scores.slice(0, 100);
                localStorage.setItem('reactionStickScores', JSON.stringify(topScores));
                console.log('✅ 로컬 스토리지에 점수 저장 완료');
                showRankingFromLocal();
            } catch (error) {
                console.error('❌ 로컬 스토리지 저장도 실패:', error);
            }
        }
        
        // 랭킹 표시
        async function showRanking() {
            try {
                // Firebase가 제대로 초기화되었는지 확인
                if (!window.firebase || !window.firebase.firestore) {
                    console.warn('⚠️ Firebase가 초기화되지 않았습니다. 로컬 랭킹을 표시합니다.');
                    showRankingFromLocal();
                    return;
                }
                
                const db = window.firebase.firestore();
                const snapshot = await db.collection('reactionStickRanking')
                    .orderBy('score', 'desc')
                    .limit(10)
                    .get();
                
                if (rankEl) {
                    rankEl.innerHTML = '<div class="ranking-title">🏆 랭킹</div>';
                    if (snapshot.empty) {
                        // Firestore에 데이터가 없으면 로컬 랭킹 표시
                        showRankingFromLocal();
                        return;
                    }
                    
                    const docsArray = Array.from(snapshot.docs);
                    docsArray.forEach((doc, idx) => {
                        const data = doc.data();
                        const rankNumber = Number(idx) + 1;
                        const playerName = String(data.name || '익명').trim();
                        const playerScore = Number(data.score) || 0;
                        
                        if (isNaN(rankNumber)) {
                            console.error('❌ 순위 번호가 NaN입니다:', idx, typeof idx);
                            return;
                        }
                        
                        const item = document.createElement('div');
                        item.className = 'ranking-item';
                        item.textContent = `${rankNumber}. ${playerName}: ${playerScore}점`;
                        rankEl.appendChild(item);
                    });
                }
            } catch (error) {
                console.error('❌ 랭킹 불러오기 실패:', error);
                // 오류 발생 시 로컬 랭킹 표시
                showRankingFromLocal();
            }
        }
        
        // 로컬 스토리지에서 랭킹 표시
        function showRankingFromLocal() {
            try {
                const scores = JSON.parse(localStorage.getItem('reactionStickScores') || '[]');
                
                if (rankEl) {
                    rankEl.innerHTML = '<div class="ranking-title">🏆 랭킹 (로컬)</div>';
                    
                    if (scores.length === 0) {
                        const item = document.createElement('div');
                        item.className = 'ranking-item';
                        item.textContent = '랭킹 데이터가 없습니다.';
                        rankEl.appendChild(item);
                        return;
                    }
                    
                    const topScores = scores.slice(0, 10);
                    topScores.forEach((scoreData, idx) => {
                        const rankNumber = Number(idx) + 1;
                        const playerName = String(scoreData.name || '익명').trim();
                        const playerScore = Number(scoreData.score) || 0;
                        
                        if (isNaN(rankNumber)) {
                            console.error('❌ 순위 번호가 NaN입니다:', idx, typeof idx);
                            return;
                        }
                        
                        const item = document.createElement('div');
                        item.className = 'ranking-item';
                        item.textContent = `${rankNumber}. ${playerName}: ${playerScore}점`;
                        rankEl.appendChild(item);
                    });
                }
            } catch (error) {
                console.error('❌ 로컬 랭킹 불러오기 실패:', error);
            }
        }
        
        // 게임 종료 버튼 표시
        function showGameEndButtons() {
            console.log('showGameEndButtons 함수 호출됨');
            
            // 기존 다시하기 버튼 숨기기
            if (retryBtn) {
                retryBtn.style.display = "none";
            }
            
            // 버튼 컨테이너 생성
            const buttonContainer = document.createElement('div');
            buttonContainer.className = 'game-end-buttons';
            buttonContainer.style.cssText = `
                position: fixed;
                top: 50%;
                left: 50%;
                transform: translate(-50%, -50%);
                display: flex;
                flex-direction: row;
                gap: 30px;
                align-items: center;
                z-index: 9999;
                background: rgba(0, 0, 0, 0.8);
                padding: 30px 40px;
                border-radius: 20px;
                border: 2px solid rgba(0, 255, 242, 0.3);
                backdrop-filter: blur(10px);
            `;
            
            // 게임 결과 표시 UI 생성
            const resultContainer = document.createElement('div');
            resultContainer.style.cssText = `
                color: white;
                text-align: center;
                margin-bottom: 20px;
                font-size: 20px;
                font-weight: bold;
            `;
            
            // 최종 점수 표시
            const finalScoreEl = document.createElement('div');
            finalScoreEl.textContent = `🏆 최종 점수: ${score}점`;
            finalScoreEl.style.cssText = `font-size: 28px; margin-bottom: 25px; color: #00fff2;`;
            
            // 통계 표시
            const accuracy = successfulReactions + missedReactions > 0 
                ? ((successfulReactions / (successfulReactions + missedReactions)) * 100).toFixed(1)
                : 0;
            
            const statsEl = document.createElement('div');
            statsEl.style.cssText = `font-size: 18px; margin-bottom: 15px;`;
            statsEl.innerHTML = `
                <p>성공한 반응: ${successfulReactions}회</p>
                <p>놓친 반응: ${missedReactions}회</p>
                <p>정확도: ${accuracy}%</p>
            `;
            
            resultContainer.appendChild(finalScoreEl);
            resultContainer.appendChild(statsEl);
            
            const actionButtonContainer = document.createElement('div');
            actionButtonContainer.style.cssText = `
                display: flex;
                flex-direction: row;
                gap: 30px;
            `;
            
            // 다시하기 버튼
            const retryBtnNew = document.createElement('button');
            retryBtnNew.textContent = '다시하기';
            retryBtnNew.className = 'retry-btn-new';
            retryBtnNew.style.cssText = `
                background: linear-gradient(45deg, #f093fb, #f5576c);
                color: white;
                border: none;
                padding: 15px 40px;
                border-radius: 25px;
                font-size: 18px;
                font-weight: bold;
                cursor: pointer;
                box-shadow: 0 4px 15px rgba(0,0,0,0.2);
                transition: all 0.3s ease;
                min-width: 200px;
            `;
            retryBtnNew.onmouseover = () => {
                retryBtnNew.style.transform = 'scale(1.05)';
                retryBtnNew.style.boxShadow = '0 6px 20px rgba(240,147,251,0.4)';
            };
            retryBtnNew.onmouseout = () => {
                retryBtnNew.style.transform = 'scale(1)';
                retryBtnNew.style.boxShadow = '0 4px 15px rgba(0,0,0,0.2)';
            };
            retryBtnNew.onclick = () => {
                location.reload();
            };
            
            // 게임선택 버튼
            const gameSelectBtn = document.createElement('button');
            gameSelectBtn.textContent = '게임선택';
            gameSelectBtn.className = 'game-select-btn';
            gameSelectBtn.style.cssText = `
                background: linear-gradient(45deg, #4facfe, #00f2fe);
                color: white;
                border: none;
                padding: 15px 40px;
                border-radius: 25px;
                font-size: 18px;
                font-weight: bold;
                cursor: pointer;
                box-shadow: 0 4px 15px rgba(0,0,0,0.2);
                transition: all 0.3s ease;
                min-width: 200px;
            `;
            gameSelectBtn.onmouseover = () => {
                gameSelectBtn.style.transform = 'scale(1.05)';
                gameSelectBtn.style.boxShadow = '0 6px 20px rgba(79,172,254,0.4)';
            };
            gameSelectBtn.onmouseout = () => {
                gameSelectBtn.style.transform = 'scale(1)';
                gameSelectBtn.style.boxShadow = '0 4px 15px rgba(0,0,0,0.2)';
            };
            gameSelectBtn.onclick = () => {
                window.location.href = '../FEGhtml/fotal.html?fromGame=true';
            };
            
            // 버튼들을 컨테이너에 추가
            actionButtonContainer.appendChild(retryBtnNew);
            actionButtonContainer.appendChild(gameSelectBtn);
            
            buttonContainer.appendChild(resultContainer);
            buttonContainer.appendChild(actionButtonContainer);
            
            // 컨테이너를 화면에 추가
            document.body.appendChild(buttonContainer);
            console.log('게임 종료 버튼들이 화면에 추가됨');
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
                    maxNumHands: 1, // 한 손만 필요
                    modelComplexity: 1,
                    minDetectionConfidence: 0.7,
                    minTrackingConfidence: 0.7,
                });
                
                hands.onResults((results) => {
                    updateHandPosition(results);
                    
                    // 게임 상태 업데이트
                    updateGame();
                    
                    // 게임 렌더링
                    render();
                    
                    // 손 랜드마크 그리기 (게임 위에)
                    ctx.save();
                    ctx.scale(-1, 1);
                    ctx.translate(-canvas.width, 0);
                    
                    if (results.multiHandLandmarks) {
                        for (const landmarks of results.multiHandLandmarks) {
                            drawConnectors(ctx, landmarks, HAND_CONNECTIONS, { color: '#00fff2', lineWidth: 2 });
                            drawLandmarks(ctx, landmarks, { color: '#00fff2', radius: 3 });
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
                
                camera = new Camera(video, {
                    onFrame: async () => {
                        if (hands) {
                            await hands.send({ image: video });
                        }
                    },
                    width: 1200,
                    height: 800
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
        
        // 에러 표시
        function showError(message) {
            const error = document.createElement('div');
            error.className = 'error';
            error.textContent = message;
            document.querySelector('.game-wrapper').appendChild(error);
        }
        
        // 가이드 표시/숨김
        function showGuide() {
            const guideScreen = document.getElementById('guideScreen');
            if (guideScreen) {
                guideScreen.style.display = 'flex';
                setTimeout(() => {
                    guideScreen.style.opacity = '1';
                }, 10);
            }
        }
        
        function hideGuide() {
            const guideScreen = document.getElementById('guideScreen');
            if (guideScreen) {
                guideScreen.style.opacity = '0';
                setTimeout(() => {
                    guideScreen.style.display = 'none';
                }, 500);
            }
        }
        
        // 이벤트 리스너
        document.addEventListener('DOMContentLoaded', function() {
            const showGuideBtn = document.getElementById("showGuideBtn");
            const startGameBtn = document.getElementById("startGameBtn");
            
            if (showGuideBtn) {
                showGuideBtn.onclick = () => {
                    showGuide();
                };
            }
            
            if (startGameBtn) {
                startGameBtn.onclick = () => {
                    hideGuide();
                    startGame();
                };
            }
            
            if (retryBtn) {
                retryBtn.onclick = () => {
                    location.reload();
                };
            }
            
            if (rankingBtn) {
                rankingBtn.onclick = () => {
                    if (rankEl) {
                        rankEl.classList.toggle('show');
                        if (rankEl.classList.contains('show')) {
                            showRanking();
                        }
                    }
                };
            }
        });
        
        // BGM 언락
        (function wireBgmUnlock(){
            const starters = [document.getElementById('showGuideBtn'), document.getElementById('startGameBtn')].filter(Boolean);
            starters.forEach(el=>{
              el.addEventListener('click', ()=>{
                if (!bgm) return;
                bgm.muted = false;
                bgm.play().catch(()=>{});
              }, { once:true });
            });
        })();
        
        // 초기화
        showRanking();
        startCamera();

