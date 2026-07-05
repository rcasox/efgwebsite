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
        
        // 손떨림 감지 변수
        let handPositionHistory = []; // 손 위치 히스토리 (최근 N개 프레임)
        const MAX_HISTORY = 60; // 최근 60프레임 저장 (약 1초, 더 많은 데이터로 정확도 향상)
        let velocityHistory = []; // 속도 히스토리 (가속도 계산용)
        let tremorScore = 0; // 떨림 점수 누적
        let totalTremorMeasurements = 0; // 전체 측정 횟수
        let averageTremor = 0; // 평균 떨림 정도 (0-100, 높을수록 떨림 심함)
        let tremorLevel = 0; // 손떨림 % (0-100, 높을수록 떨림 심함)
        
        // MediaPipe 변수
        let hands = null;
        let camera = null;
        
        // 캔버스 크기 설정
        canvas.width = 1200;
        canvas.height = 800;
        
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
        
        // 손 위치 추적 및 떨림 감지
        function updateHandPosition(results) {
            if (!results.multiHandLandmarks || results.multiHandLandmarks.length === 0) {
                handPosition = null;
                return;
            }
            
            // 첫 번째 손의 검지 끝 사용
            const hand = results.multiHandLandmarks[0];
            const indexFinger = hand[8]; // 검지 끝
            
            // 좌표 변환 (MediaPipe는 0-1 범위, 캔버스는 픽셀)
            const newPosition = {
                x: (1 - indexFinger.x) * canvas.width,
                y: indexFinger.y * canvas.height,
                timestamp: Date.now()
            };
            
            // 이전 위치와 비교하여 떨림 감지
            if (handPosition) {
                detectTremor(handPosition, newPosition);
            }
            
            handPosition = newPosition;
            
            // 위치 히스토리에 추가
            handPositionHistory.push(newPosition);
            if (handPositionHistory.length > MAX_HISTORY) {
                handPositionHistory.shift(); // 오래된 데이터 제거
            }
        }
        
        // 손떨림 감지 함수 (미세한 떨림도 감지하도록 개선)
        function detectTremor(oldPos, newPos) {
            if (!isPlaying) return;
            
            // 위치 변화 거리 계산
            const distance = Math.sqrt(
                Math.pow(newPos.x - oldPos.x, 2) + 
                Math.pow(newPos.y - oldPos.y, 2)
            );
            
            // 시간 차이 계산 (밀리초)
            const timeDiff = newPos.timestamp - oldPos.timestamp;
            if (timeDiff <= 0) return; // 유효하지 않은 시간 차이
            
            // 속도 계산 (픽셀/초)
            const velocity = (distance / timeDiff) * 1000;
            
            // 속도 히스토리에 추가 (가속도 계산용)
            velocityHistory.push(velocity);
            if (velocityHistory.length > 20) {
                velocityHistory.shift();
            }
            
            // 가속도 계산 (속도의 변화율) - 미세한 떨림 감지에 중요
            let acceleration = 0;
            if (velocityHistory.length >= 2) {
                const recentVelocities = velocityHistory.slice(-5);
                const avgVelocity = recentVelocities.reduce((a, b) => a + b, 0) / recentVelocities.length;
                const velocityVariance = recentVelocities.reduce((sum, v) => sum + Math.pow(v - avgVelocity, 2), 0) / recentVelocities.length;
                acceleration = Math.sqrt(velocityVariance); // 속도 변동성 = 가속도 지표
            }
            
            // 거리 기반 가중치 (미세한 떨림에 더 높은 가중치)
            let distanceWeight = 1;
            if (distance < 3) {
                distanceWeight = 5; // 매우 미세한 떨림 (0-3px)
            } else if (distance < 5) {
                distanceWeight = 4; // 미세한 떨림 (3-5px)
            } else if (distance < 10) {
                distanceWeight = 3; // 작은 떨림 (5-10px)
            } else if (distance < 20) {
                distanceWeight = 2; // 보통 떨림 (10-20px)
            } else {
                distanceWeight = 0.5; // 큰 움직임은 떨림이 아닐 가능성 높음
            }
            
            // 속도 기반 가중치 (빠른 작은 움직임 = 떨림)
            let velocityWeight = 1;
            if (velocity > 0 && velocity < 50) {
                velocityWeight = 3; // 작은 속도도 민감하게 감지
            } else if (velocity >= 50 && velocity < 100) {
                velocityWeight = 2;
            } else if (velocity >= 100) {
                velocityWeight = 1.5; // 큰 속도는 의도적 움직임일 수 있음
            }
            
            // 가속도 기반 가중치 (속도 변화가 크면 떨림 가능성 높음)
            const accelerationWeight = acceleration > 0 ? Math.min(3, 1 + acceleration / 20) : 1;
            
            // 종합 떨림 값 계산 (거리, 속도, 가속도 모두 고려)
            const tremorValue = distance * distanceWeight * velocityWeight * accelerationWeight;
            
            // 떨림 정도 누적 (떨림이 심할수록 높은 값)
            tremorScore += tremorValue;
            totalTremorMeasurements++;
            
            // 평균 떨림 정도 계산
            averageTremor = tremorScore / totalTremorMeasurements;
            
            // 손떨림 % 계산 (0-100 범위, 떨림이 심할수록 높은 값)
            // 더 민감한 스케일링: 작은 값도 감지하도록 조정
            // 경험적 값: 평균 tremorValue 5 = 약 10% 떨림
            tremorLevel = Math.min(100, (averageTremor / 5) * 10);
            
            // 점수 계산: 떨림이 적을수록 높은 점수 (100 - 떨림%)
            // 떨림 0% = 100점, 떨림 100% = 0점
            score = Math.floor(100 - tremorLevel);
            updateScore();
        }
        
        // 게임 렌더링
        function render() {
            ctx.clearRect(0, 0, canvas.width, canvas.height);
            
            if (!isPlaying) return;
            
            // 손 위치 표시
            if (handPosition) {
                // 떨림 정도에 따라 색상 변경
                const tremorPercent = tremorLevel / 100;
                const colorIntensity = Math.min(255, tremorPercent * 255);
                const color = `rgb(${255 - colorIntensity}, ${colorIntensity}, 0)`;
                
                ctx.save();
                // 떨림 정도 표시 원
                ctx.fillStyle = color;
                ctx.globalAlpha = 0.5;
                ctx.beginPath();
                ctx.arc(handPosition.x, handPosition.y, 60, 0, Math.PI * 2);
                ctx.fill();
                
                // 손 위치 표시
                ctx.globalAlpha = 1;
                ctx.fillStyle = '#ffffff';
                ctx.beginPath();
                ctx.arc(handPosition.x, handPosition.y, 10, 0, Math.PI * 2);
                ctx.fill();
                
                // 떨림 정도 텍스트 표시
                ctx.fillStyle = '#00fff2';
                ctx.font = 'bold 20px Arial';
                ctx.textAlign = 'center';
                ctx.fillText(
                    `떨림: ${tremorLevel.toFixed(1)}%`, 
                    handPosition.x, 
                    handPosition.y - 80
                );
                
                ctx.restore();
            }
            
            // 중앙에 안내 텍스트 표시
            ctx.save();
            ctx.fillStyle = '#00fff2';
            ctx.font = 'bold 24px Arial';
            ctx.textAlign = 'center';
            ctx.fillText('손을 가만히 유지하세요', canvas.width / 2, 100);
            ctx.restore();
        }
        
        // 게임 루프 (MediaPipe 콜백에서 호출)
        function updateGame() {
            if (!isPlaying) return;
            
            // 손 위치 히스토리를 이용한 추가 떨림 분석
            if (handPositionHistory.length >= 10) {
                analyzeTremorPattern();
            }
        }
        
        // 떨림 패턴 분석 (히스토리 기반, 미세한 떨림도 감지)
        function analyzeTremorPattern() {
            if (handPositionHistory.length < 15) return; // 더 많은 데이터 필요
            
            // 최근 20개 프레임의 위치 변화 분석 (더 많은 샘플로 정확도 향상)
            const recentPositions = handPositionHistory.slice(-20);
            
            // 평균 위치 계산
            const avgX = recentPositions.reduce((sum, p) => sum + p.x, 0) / recentPositions.length;
            const avgY = recentPositions.reduce((sum, p) => sum + p.y, 0) / recentPositions.length;
            
            // 표준편차 계산 (더 정확한 변동성 측정)
            let sumSquaredDiff = 0;
            recentPositions.forEach(pos => {
                const distance = Math.sqrt(
                    Math.pow(pos.x - avgX, 2) + 
                    Math.pow(pos.y - avgY, 2)
                );
                sumSquaredDiff += Math.pow(distance, 2);
            });
            const variance = sumSquaredDiff / recentPositions.length;
            const stdDev = Math.sqrt(variance); // 표준편차
            
            // 변동계수 계산 (평균 대비 변동성, 미세한 떨림 감지에 유용)
            const meanDistance = recentPositions.reduce((sum, pos) => {
                return sum + Math.sqrt(Math.pow(pos.x - avgX, 2) + Math.pow(pos.y - avgY, 2));
            }, 0) / recentPositions.length;
            const coefficientOfVariation = meanDistance > 0 ? (stdDev / meanDistance) * 100 : 0;
            
            // 주파수 분석 (떨림은 보통 4-12Hz 범위)
            let oscillationCount = 0;
            if (recentPositions.length >= 10) {
                let directionChanges = 0;
                for (let i = 1; i < recentPositions.length - 1; i++) {
                    const prev = recentPositions[i - 1];
                    const curr = recentPositions[i];
                    const next = recentPositions[i + 1];
                    
                    const dir1 = Math.atan2(curr.y - prev.y, curr.x - prev.x);
                    const dir2 = Math.atan2(next.y - curr.y, next.x - curr.x);
                    const angleDiff = Math.abs(dir2 - dir1);
                    if (angleDiff > Math.PI / 3) { // 60도 이상 방향 변화 = 진동
                        directionChanges++;
                    }
                }
                oscillationCount = directionChanges;
            }
            
            // 종합 떨림 정도 계산
            // 1. 표준편차 기반 (0-100)
            const stdDevPercent = Math.min(100, (stdDev / 3) * 10); // 3픽셀 = 10%
            
            // 2. 변동계수 기반 (미세한 떨림 감지)
            const cvPercent = Math.min(100, coefficientOfVariation * 2);
            
            // 3. 진동 패턴 기반
            const oscillationPercent = Math.min(100, oscillationCount * 5);
            
            // 종합 점수 (가중 평균)
            const variationPercent = (stdDevPercent * 0.5) + (cvPercent * 0.3) + (oscillationPercent * 0.2);
            
            // 떨림 % 업데이트 (기존 값과 가중 평균, 기존 값에 더 높은 가중치)
            tremorLevel = (tremorLevel * 0.6) + (variationPercent * 0.4);
            
            // 점수 계산: 떨림이 적을수록 높은 점수 (100 - 떨림%)
            // 떨림 0% = 100점, 떨림 100% = 0점
            score = Math.floor(100 - tremorLevel);
            updateScore();
        }
        
        // 게임 시작
        async function startGame() {
            console.log('🎮 테스트 시작!');
            
            // 초기화
            score = 0;
            timeLeft = 90;
            isPlaying = true;
            gameStartTime = Date.now();
            
            // 손떨림 감지 변수 초기화
            handPositionHistory = [];
            velocityHistory = [];
            tremorScore = 0;
            totalTremorMeasurements = 0;
            averageTremor = 0;
            tremorLevel = 0;
            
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
                    
                    await saveDetailedGameRecord(userId, {
                        gameName: '손떨림 체크',
                        score: score, // 손떨림 %와 동일
                        playTime: playTime,
                        tremorLevel: tremorLevel.toFixed(2), // 떨림 정도 (%)
                        averageTremor: averageTremor.toFixed(2),
                        totalMeasurements: totalTremorMeasurements,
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
                const gameId = 'basic_game';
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
                
                // 3. 사용자 프로필에 포인트 및 availableScore 업데이트 (kibon.html 점수는 반영하지 않음)
                // kibon.html의 점수는 fotal.html에 반영하지 않도록 주석 처리
                /*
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
                */
                
                // 배치 실행
                await batch.commit();
                
                console.log('✅ 게임 기록 저장 완료! (kibon.html 점수는 fotal.html에 반영되지 않음)');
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
                await db.collection('basicGameRanking').add({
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
                const scores = JSON.parse(localStorage.getItem('basicGameScores') || '[]');
                scores.push({
                    name: name,
                    score: score,
                    timestamp: Date.now()
                });
                // 점수 내림차순 정렬 후 상위 100개만 저장
                scores.sort((a, b) => b.score - a.score);
                const topScores = scores.slice(0, 100);
                localStorage.setItem('basicGameScores', JSON.stringify(topScores));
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
                const snapshot = await db.collection('basicGameRanking')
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
                const scores = JSON.parse(localStorage.getItem('basicGameScores') || '[]');
                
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
            finalScoreEl.style.cssText = `font-size: 28px; margin-bottom: 15px; color: #00fff2;`;
            
            // 떨림 정도 표시
            const tremorStatusEl = document.createElement('div');
            tremorStatusEl.style.cssText = `font-size: 20px; margin-bottom: 15px; color: ${tremorLevel < 30 ? '#4ade80' : tremorLevel < 60 ? '#fbbf24' : '#ef4444'};`;
            
            let tremorStatus = '';
            if (tremorLevel < 20) {
                tremorStatus = '✅ 매우 안정적';
            } else if (tremorLevel < 40) {
                tremorStatus = '✅ 안정적';
            } else if (tremorLevel < 60) {
                tremorStatus = '⚠️ 보통';
            } else if (tremorLevel < 80) {
                tremorStatus = '⚠️ 떨림 있음';
            } else {
                tremorStatus = '❌ 떨림 심함';
            }
            
            tremorStatusEl.textContent = `손떨림 정도: ${tremorLevel.toFixed(1)}% (${tremorStatus})`;
            
            resultContainer.appendChild(finalScoreEl);
            resultContainer.appendChild(tremorStatusEl);
            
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

