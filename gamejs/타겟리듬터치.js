        // DOM 요소들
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
        const bgm = document.getElementById('bgm');
        if (bgm) {
            bgm.volume = 0.5; // 원하면 0~1로 조절
            bgm.muted = true; // 초기에는 음소거 상태
        }
        
        // 게임 상태 변수
        let score = 0;
        let timeLeft = 90;
        let isPlaying = false;
        let gameStartTime = null; // 게임 시작 시간
        let gameTimer;
        let touchTimestamps = []; // << 추가
        let totalTargetsSpawned = 0; // << 추가
        let successfulTouches = 0;   // << 추가
        
        // ===== AI 난이도 시스템 =====
        const AI_API_URL = 'http://127.0.0.1:8000/api/v1/difficulty/recommend';
        
        // AI 추천 난이도 API 호출
        async function fetchWithTimeout(url, options = {}, timeoutMs = 2500) {
            const controller = new AbortController();
            const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
            try {
                const res = await fetch(url, { ...options, signal: controller.signal });
                return res;
            } catch (error) {
                // 네트워크 에러나 타임아웃 에러를 조용히 처리
                if (error.name === 'AbortError') {
                    console.warn('⏱️ API 호출 타임아웃:', url);
                } else if (error.name === 'TypeError' && error.message.includes('fetch')) {
                    console.warn('🌐 API 서버 연결 실패 (서버가 실행 중이지 않을 수 있습니다):', url);
                } else {
                    console.warn('⚠️ API 호출 실패:', error);
                }
                throw error; // 상위로 전달하여 처리
            } finally {
                clearTimeout(timeoutId);
            }
        }
        
        async function getRecommendedDifficulty(gameResult) {
            try {
                const response = await fetchWithTimeout(AI_API_URL, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(gameResult)
                }, 2500);
                if (response.ok) {
                    const data = await response.json();
                    console.log('✅ AI 추천 난이도:', data);
                    return data;
                } else {
                    console.warn('⚠️ AI API 응답 오류:', response.status);
                }
            } catch (error) {
                // fetchWithTimeout에서 이미 로그를 출력했으므로 여기서는 조용히 처리
                // 서버가 없어도 게임은 정상 진행되어야 함
            }
            return null;
        }
        
        // 현재 사용자 정보
        let currentUserInfo = { uid: null, displayName: null };
        
        // Firebase 인증 상태 감지
        async function initUserAuth() {
            try {
                const { auth, onAuthStateChanged } = await import("../FEGjs/firebase-config.js");
                onAuthStateChanged(auth, (user) => {
                    if (user) {
                        currentUserInfo.uid = user.uid;
                        currentUserInfo.displayName = user.displayName || user.email?.split('@')[0] || '사용자';
                        console.log('로그인 사용자:', currentUserInfo.displayName);
                    }
                });
            } catch (error) {
                console.warn('Firebase 인증 초기화 실패:', error);
            }
        }
        initUserAuth();
        
        function getCurrentUserId() {
            if (currentUserInfo.uid) return currentUserInfo.uid;
            let anonId = localStorage.getItem('anonymous_user_id');
            if (!anonId) {
                anonId = 'anon_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);
                localStorage.setItem('anonymous_user_id', anonId);
            }
            return anonId;
        }
        
        function getCurrentUserName() {
            return currentUserInfo.displayName || '익명';
        }
        
        // 레벨 1~10 설정
        function getLevelSettings(level) {
            level = Math.max(1, Math.min(10, level));
            const t = (level - 1) / 9;
            
            return {
                level: level,
                timeLimit: 90,           // 90초로 통일
                targetSpawnInterval: Math.round(900 - t * 400), // 900ms(레벨1) ~ 500ms(레벨10)
                targetRadius: Math.round(80 - t * 30),        // 80(레벨1) ~ 50(레벨10)
                scoreMultiplier: 1 + t * 1                    // 1배(레벨1) ~ 2배(레벨10)
            };
        }
        
        // URL 파라미터에서 레벨 읽기
        const urlParams = new URLSearchParams(window.location.search);
        const levelFromUrl = urlParams.get('level');
        const difficultyFromUrl = urlParams.get('difficulty');
        
        const difficultyToLevel = { 'easy': 3, 'normal': 5, 'hard': 8 };
        
        let currentLevel = 5;
        if (levelFromUrl) {
            currentLevel = parseInt(levelFromUrl) || 5;
        } else if (difficultyFromUrl && difficultyToLevel[difficultyFromUrl]) {
            currentLevel = difficultyToLevel[difficultyFromUrl];
        } else {
            const recommendedLevel = localStorage.getItem('recommended_level_touch');
            if (recommendedLevel) currentLevel = parseInt(recommendedLevel) || 5;
        }
        
        let levelSettings = getLevelSettings(currentLevel);
        console.log(`현재 레벨: ${currentLevel}`, levelSettings);
        
        // 실시간 난이도 조절 변수
        let performanceHistory = [];
        let lastAdjustTime = 0;
        let consecutiveLevelDowns = 0;
        
        // 성공/실패 기록
        function recordPerformance(success) {
            performanceHistory.push({ success, time: Date.now() });
            if (performanceHistory.length > 20) performanceHistory.shift();
        }
        
        // 10초마다 실시간 난이도 체크
        function checkRealtimeDifficultyAdjustment() {
            const now = Date.now();
            if (now - lastAdjustTime < 10000) return; // 10초마다
            if (performanceHistory.length < 5) return;
            
            const recentPerformance = performanceHistory.slice(-10);
            const successCount = recentPerformance.filter(p => p.success).length;
            const successRate = successCount / recentPerformance.length;
            
            lastAdjustTime = now;
            
            // 레벨 1에서 성공률 50% 미만이면 휴식 권유
            if (currentLevel === 1 && successRate < 0.5) {
                showRestSuggestion();
                return;
            }
            
            if (successRate >= 0.85 && currentLevel < 10) {
                // 아주 잘하면 레벨 업
                const newLevel = Math.min(10, currentLevel + (successRate >= 0.95 ? 2 : 1));
                applyRealtimeLevelChange(newLevel, `잘하고 있어요! 레벨 ${newLevel}로 UP! 🎉`);
                consecutiveLevelDowns = 0;
            } else if (successRate < 0.4 && currentLevel > 1) {
                // 힘들면 레벨 다운
                const newLevel = Math.max(1, currentLevel - 1);
                applyRealtimeLevelChange(newLevel, `레벨 ${newLevel}로 조정합니다 💪`);
                consecutiveLevelDowns++;
                
                if (consecutiveLevelDowns >= 2 && currentLevel <= 2) {
                    showRestSuggestion();
                }
            }
        }
        
        // 실시간 레벨 변경 적용
        function applyRealtimeLevelChange(newLevel, message) {
            currentLevel = newLevel;
            levelSettings = getLevelSettings(currentLevel);
            showToast(message);
            console.log(`실시간 레벨 조정: ${newLevel}`, levelSettings);
        }
        
        // 토스트 메시지
        function showToast(message) {
            const toast = document.createElement('div');
            toast.style.cssText = `
                position: fixed; top: 20%; left: 50%; transform: translateX(-50%);
                background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
                color: white; padding: 15px 30px; border-radius: 25px;
                font-size: 18px; font-weight: bold; z-index: 10000;
                animation: slideDown 0.5s ease;
            `;
            toast.textContent = message;
            document.body.appendChild(toast);
            setTimeout(() => toast.remove(), 3000);
        }
        
        // 휴식 권유 팝업
        function showRestSuggestion() {
            const overlay = document.createElement('div');
            overlay.id = 'restSuggestionOverlay';
            overlay.style.cssText = `
                position: fixed; top: 0; left: 0; width: 100%; height: 100%;
                background: rgba(0,0,0,0.8); z-index: 10000;
                display: flex; justify-content: center; align-items: center;
            `;
            overlay.innerHTML = `
                <div style="background: linear-gradient(135deg, #1a1a2e 0%, #16213e 100%);
                    padding: 40px; border-radius: 20px; text-align: center; max-width: 400px;
                    border: 2px solid #00fff2;">
                    <h2 style="color: #00fff2; margin-bottom: 20px;">😊 잠시 쉬어가세요!</h2>
                    <p style="color: white; margin-bottom: 30px; line-height: 1.6;">
                        조금 힘들어 보여요.<br>잠시 휴식을 취하고 다시 도전해보는 건 어떨까요?
                    </p>
                    <div style="display: flex; gap: 15px; justify-content: center;">
                        <button onclick="restartGame()" style="padding: 12px 25px; background: #00fff2;
                            color: #1a1a2e; border: none; border-radius: 10px; font-weight: bold;
                            cursor: pointer;">🔄 다시 시작</button>
                        <button onclick="goToGameSelection()" style="padding: 12px 25px; background: #667eea;
                            color: white; border: none; border-radius: 10px; font-weight: bold;
                            cursor: pointer;">🎮 게임 선택</button>
                        <button onclick="document.getElementById('restSuggestionOverlay').remove()"
                            style="padding: 12px 25px; background: #444; color: white; border: none;
                            border-radius: 10px; cursor: pointer;">계속하기</button>
                    </div>
                </div>
            `;
            document.body.appendChild(overlay);
        }
        
        // 게임 재시작
        function restartGame() {
            const overlay = document.getElementById('restSuggestionOverlay');
            if (overlay) overlay.remove();
            const recommendedLevel = localStorage.getItem('recommended_level_touch') || currentLevel;
            window.location.href = `타겟리듬터치.html?level=${recommendedLevel}`;
        }
        
        // 게임 선택으로 이동
        function goToGameSelection() {
            window.location.href = '../FEGhtml/fotal.html';
        }
        
        // ===== 타겟 위치 AI 데이터 수집 =====
        let touchData = []; // 터치 데이터 수집
        
        // 화면을 9개 영역으로 나눔
        // [0][1][2]  (상단: 왼쪽, 중앙, 오른쪽)
        // 8x6 그리드 = 48개 영역 (0~47)
        const GRID_W = 8;
        const GRID_H = 6;
        const TOTAL_ZONES = GRID_W * GRID_H; // 48
        
        let zoneStats = {
            success: new Array(TOTAL_ZONES).fill(0),
            fail: new Array(TOTAL_ZONES).fill(0),
            reactionTime: Array(TOTAL_ZONES).fill(null).map(() => [])
        };
        
        // 좌표를 영역 인덱스로 변환 (8x6 그리드)
        // 그리드: 8열 x 6행 = 48개 영역 (0~47)
        function getZoneIndex(x, y) {
            const grid_w = 8;
            const grid_h = 6;
            const col = Math.floor((x / canvas.width) * grid_w);
            const row = Math.floor((y / canvas.height) * grid_h);
            // 범위 제한 (0~47)
            const clampedCol = Math.max(0, Math.min(grid_w - 1, col));
            const clampedRow = Math.max(0, Math.min(grid_h - 1, row));
            return clampedRow * grid_w + clampedCol;
        }
        
        // zoneIdx를 row, col로 변환
        function zoneIdxToRowCol(zoneIdx) {
            const grid_w = 8;
            const row = Math.floor(zoneIdx / grid_w);
            const col = zoneIdx % grid_w;
            return { row, col };
        }
        
        // 약한 영역 분석
        function analyzeWeakZones() {
            const weakZones = [];
            for (let i = 0; i < TOTAL_ZONES; i++) {
                const total = zoneStats.success[i] + zoneStats.fail[i];
                if (total >= 3) { // 최소 3번 이상 시도한 영역만
                    const successRate = zoneStats.success[i] / total;
                    if (successRate < 0.5) { // 50% 미만 성공률
                        const { row, col } = zoneIdxToRowCol(i);
                        weakZones.push({
                            zone: i,
                            row: row,
                            col: col,
                            successRate: successRate,
                            avgReactionTime: zoneStats.reactionTime[i].length > 0 
                                ? zoneStats.reactionTime[i].reduce((a,b) => a+b, 0) / zoneStats.reactionTime[i].length 
                                : 0
                        });
                    }
                }
            }
            return weakZones.sort((a,b) => a.successRate - b.successRate);
        }
        
        // 강한 영역 분석 (타겟 생성 줄일 영역)
        function analyzeStrongZones() {
            const strongZones = [];
            for (let i = 0; i < 9; i++) {
                const total = zoneStats.success[i] + zoneStats.fail[i];
                if (total >= 3) {
                    const successRate = zoneStats.success[i] / total;
                    if (successRate >= 0.8) { // 80% 이상 성공률
                        strongZones.push({ zone: i, successRate: successRate });
                    }
                }
            }
            return strongZones;
        }
        
        // 손별 통계
        // 손 기능 분석 통계 추적
        let handFunctionStats = {
          left: {
            frames: 0,              // 왼손 감지 프레임 수
            maxHeight: 0,           // 최대 높이 (Y 좌표, 낮을수록 위)
            minHeight: 1,           // 최소 높이
            avgHeight: 0,           // 평균 높이
            heightSum: 0,           // 높이 합계
            maxFingerExtension: 0,  // 최대 손가락 확장 거리
            avgFingerExtension: 0,  // 평균 손가락 확장 거리
            extensionSum: 0,        // 확장 거리 합계
            movementRange: 0        // 움직임 범위 (maxHeight - minHeight)
          },
          right: {
            frames: 0,
            maxHeight: 0,
            minHeight: 1,
            avgHeight: 0,
            heightSum: 0,
            maxFingerExtension: 0,
            avgFingerExtension: 0,
            extensionSum: 0,
            movementRange: 0
          }
        };

        // 손가락 확장 거리 계산 함수
        function calculateFingerExtension(landmarks) {
          if (!landmarks || landmarks.length < 21) return 0;
          
          // 엄지와 검지 사이 거리
          const thumbTip = landmarks[4];
          const indexTip = landmarks[8];
          const distance1 = Math.sqrt(
            Math.pow(thumbTip.x - indexTip.x, 2) + 
            Math.pow(thumbTip.y - indexTip.y, 2)
          );
          
          // 검지와 중지 사이 거리
          const middleTip = landmarks[12];
          const distance2 = Math.sqrt(
            Math.pow(indexTip.x - middleTip.x, 2) + 
            Math.pow(indexTip.y - middleTip.y, 2)
          );
          
          // 평균 확장 거리
          return (distance1 + distance2) / 2;
        }

        let handStats = {
            left: { success: 0, fail: 0 },
            right: { success: 0, fail: 0 }
        };
        
        // AI 기반 타겟 위치 조절
        function adjustTargetPosition(originalX, originalY) {
            const weakZones = analyzeWeakZones();
            const strongZones = analyzeStrongZones();
            const margin = getTargetSafeMargin(levelSettings?.targetRadius || 80);
            
            // 충분한 데이터가 없으면 원래 위치 반환
            if (weakZones.length === 0 && strongZones.length === 0) {
                return { x: originalX, y: originalY };
            }
            
            // 20% 확률로 약한 영역에 타겟 생성 (훈련 목적)
            if (weakZones.length > 0 && Math.random() < 0.2) {
                const weakZone = weakZones[0]; // 가장 약한 영역
                const zoneX = (weakZone.zone % 3) * (canvas.width / 3) + canvas.width / 6;
                const zoneY = Math.floor(weakZone.zone / 3) * (canvas.height / 3) + canvas.height / 6;
                
                // 약간의 랜덤 오프셋 추가
                const offsetX = (Math.random() - 0.5) * (canvas.width / 6);
                const offsetY = (Math.random() - 0.5) * (canvas.height / 6);
                
                console.log(`AI: 약한 영역(${weakZone.zone})에 타겟 생성 - 성공률 ${(weakZone.successRate * 100).toFixed(0)}%`);
                return { 
                    x: Math.max(margin, Math.min(canvas.width - margin, zoneX + offsetX)), 
                    y: Math.max(margin, Math.min(canvas.height - margin, zoneY + offsetY)) 
                };
            }
            
            return { x: originalX, y: originalY };
        }
        
        
        
        // 타겟 관련 변수
        let targets = [];
        let targetSpawnTimer = 0;
        let targetSpawnInterval = 500; // 0.5초마다 타겟 생성
        let currentTargetIndex = 0;
        
        // 첫 게임 여부 확인 (localStorage 사용)
        function isFirstGame() {
            const hasPlayed = localStorage.getItem('target_rhythm_has_played');
            return !hasPlayed || hasPlayed === 'false';
        }
        
        function markGamePlayed() {
            localStorage.setItem('target_rhythm_has_played', 'true');
        }
        
        // 하드코딩된 타겟 시퀀스 (첫 게임용)
        const hardcodedTargetSequence = [
            'right_shoulder_down', 'A_right', 'left_up', 'A_left', 'right_up', 'A_right', 'left_shoulder_down', 'A_left',  // 어깨→멀리(상단) 패턴
            'left_middle_end', 'A_right', 'left_shoulder_down', 'A_left', 'right_shoulder_down', 'A_right', 'left_up', 'A_left',  // 중간→어깨→어깨→멀리 패턴
            'right_up', 'A_right', 'left_end_middle', 'A_right', 'left_shoulder_down', 'A_left', 'right_shoulder_down', 'A_right',  // 멀리(상단)→중간→어깨→어깨 패턴
            'left_up', 'A_left', 'right_shoulder_down', 'A_right', 'left_middle_end', 'A_right', 'left_shoulder_down', 'A_left',  // 멀리(상단)→어깨→중간→어깨 패턴
            'right_shoulder_down', 'A_right', 'left_up', 'A_left', 'right_up', 'A_right', 'left_end_middle', 'A_right',  // 어깨→멀리(상단)→멀리(상단)→중간 패턴
            'left_shoulder_down', 'A_left', 'right_up', 'A_right', 'left_middle_end', 'A_right', 'right_shoulder_down', 'A_right',  // 어깨→멀리(상단)→중간→어깨 패턴
            'right_up', 'A_right', 'left_shoulder_down', 'A_left', 'right_shoulder_down', 'A_right', 'left_up', 'A_left',  // 멀리(상단)→어깨→어깨→멀리(상단) 패턴
        ];
        
        // 히트맵 기반 약한 영역 데이터
        let heatmapWeakZones = [];
        let heatmapAnalysisLoaded = false;
        
        // 게임 모드 (약한 영역 집중 / 균형 / 도전)
        let currentGameMode = localStorage.getItem('target_rhythm_game_mode') || 'weak'; // 기본값: 약한 영역 집중
        
        // 히트맵 분석 데이터 로드
        async function loadHeatmapAnalysis() {
            // 게임 시작 시마다 히트맵 데이터 새로 로드 (최신 데이터 반영)
            heatmapAnalysisLoaded = false;
            heatmapWeakZones = []; // 초기화
            
            try {
                const userId = getCurrentUserId();
                if (!userId) {
                    console.warn('⚠️ 사용자 ID가 없어 히트맵 분석을 건너뜁니다.');
                    heatmapAnalysisLoaded = true;
                    return;
                }
                
                const API_URL = 'http://127.0.0.1:8000/api/v1/heatmap/analysis';
                
                // 타임아웃 처리 포함 (5초로 증가)
                const response = await fetchWithTimeout(`${API_URL}/${userId}`, {
                    method: 'GET',
                    headers: { 'Content-Type': 'application/json' }
                }, 5000);
                
                if (response.ok) {
                    const data = await response.json();
                    if (data.status === 'success' && data.weak_zones && data.weak_zones.length > 0) {
                        heatmapWeakZones = data.weak_zones;
                        console.log(`✅ 히트맵 분석 로드 완료: 약한 영역 ${heatmapWeakZones.length}개`);
                        heatmapAnalysisLoaded = true;
                    } else {
                        console.log('ℹ️ 히트맵 데이터가 없거나 약한 영역이 없습니다. 랜덤 타겟 생성 모드로 전환.');
                        heatmapAnalysisLoaded = true; // 재시도 방지
                    }
                } else {
                    console.warn('⚠️ 히트맵 분석 API 응답 오류:', response.status);
                    heatmapAnalysisLoaded = true; // 재시도 방지
                }
            } catch (error) {
                // fetchWithTimeout에서 이미 로그를 출력했으므로 여기서는 조용히 처리
                // 서버가 없어도 게임은 정상 진행되어야 함 (랜덤 모드로 전환)
                console.log('ℹ️ 히트맵 분석 서버 연결 실패. 랜덤 타겟 생성 모드로 전환.');
                heatmapAnalysisLoaded = true; // 재시도 방지
            }
        }
        
        // 히트맵 기반 타겟 위치 생성
        function generateTargetFromHeatmap() {
            const grid_w = 8;
            const grid_h = 6;
            const margin = getTargetSafeMargin(levelSettings?.targetRadius || 80);
            
            // 타겟 타입 랜덤 선택 (왼손/오른손 균형)
            const targetTypes = ['A_left', 'A_right', 'left_up', 'right_up', 'left_shoulder_down', 'right_shoulder_down'];
            const randomType = targetTypes[Math.floor(Math.random() * targetTypes.length)];
            
            // 모드별 타겟 생성 전략
            if (currentGameMode === 'weak') {
                // 약한 영역 집중 모드: 약한 영역에 타겟 70% 생성
                if (heatmapWeakZones.length > 0 && Math.random() < 0.7) {
                    const weakZone = heatmapWeakZones[Math.floor(Math.random() * heatmapWeakZones.length)];
                    const row = weakZone.row;
                    const col = weakZone.col;
                    
                    const cellWidth = canvas.width / grid_w;
                    const cellHeight = canvas.height / grid_h;
                    const centerX = (col + 0.5) * cellWidth;
                    const centerY = (row + 0.5) * cellHeight;
                    
                    const offsetX = (Math.random() - 0.5) * cellWidth * 0.6;
                    const offsetY = (Math.random() - 0.5) * cellHeight * 0.6;
                    
                    const x = Math.max(margin, Math.min(canvas.width - margin, centerX + offsetX));
                    const y = Math.max(margin, Math.min(canvas.height - margin, centerY + offsetY));
                    
                    console.log(`🎯 [약한 영역 집중] 타겟 생성: (${row+1}행, ${col+1}열), 터치 수: ${weakZone.touch_count}`);
                    return { x, y, type: randomType };
                }
            } else if (currentGameMode === 'balanced') {
                // 균형 모드: 전체 영역 균등 분배 (랜덤)
                const x = margin + Math.random() * (canvas.width - 2 * margin);
                const y = margin + Math.random() * (canvas.height - 2 * margin);
                console.log(`🎯 [균형 모드] 랜덤 타겟 생성`);
                return { x, y, type: randomType };
            } else if (currentGameMode === 'challenge') {
                // 도전 모드: 강한 영역(약한 영역이 아닌 곳)에 타겟 생성
                // 약한 영역을 제외한 영역에 타겟 생성
                const weakZoneIndices = new Set(heatmapWeakZones.map(z => z.zone_index));
                const allZones = [];
                
                for (let row = 0; row < grid_h; row++) {
                    for (let col = 0; col < grid_w; col++) {
                        const zoneIdx = row * grid_w + col;
                        if (!weakZoneIndices.has(zoneIdx)) {
                            allZones.push({ row, col, zoneIdx });
                        }
                    }
                }
                
                if (allZones.length > 0 && Math.random() < 0.7) {
                    // 강한 영역 중 랜덤 선택
                    const strongZone = allZones[Math.floor(Math.random() * allZones.length)];
                    const row = strongZone.row;
                    const col = strongZone.col;
                    
                    const cellWidth = canvas.width / grid_w;
                    const cellHeight = canvas.height / grid_h;
                    const centerX = (col + 0.5) * cellWidth;
                    const centerY = (row + 0.5) * cellHeight;
                    
                    const offsetX = (Math.random() - 0.5) * cellWidth * 0.6;
                    const offsetY = (Math.random() - 0.5) * cellHeight * 0.6;
                    
                    const x = Math.max(margin, Math.min(canvas.width - margin, centerX + offsetX));
                    const y = Math.max(margin, Math.min(canvas.height - margin, centerY + offsetY));
                    
                    console.log(`🎯 [도전 모드] 강한 영역 타겟 생성: (${row+1}행, ${col+1}열)`);
                    return { x, y, type: randomType };
                }
            }
            
            // 기본: 전체 영역에서 랜덤 생성
            const x = margin + Math.random() * (canvas.width - 2 * margin);
            const y = margin + Math.random() * (canvas.height - 2 * margin);
            console.log(`🎯 랜덤 타겟 생성: 타입: ${randomType}`);
            return { x, y, type: randomType };
        }
        
        let targetSequence = hardcodedTargetSequence; // 기본값은 하드코딩 시퀀스
        
        // MediaPipe 변수
        let hands = null;
        let camera = null;

        // ===== 3.js와 동일한 모바일/가로세로/캔버스 리사이즈 =====
        function isMobile() {
            return window.innerWidth <= 768;
        }

        function isLandscape() {
            return window.innerWidth > window.innerHeight;
        }

        function getMobileScreenSize() {
            if (!isMobile()) {
                return { width: window.innerWidth, height: window.innerHeight };
            }
            const width = window.innerWidth || window.visualViewport?.width || screen.width;
            const height = window.innerHeight || window.visualViewport?.height || screen.height;
            return { width, height };
        }

        function resizeCanvas() {
            const wrapper = document.querySelector('.game-wrapper');
            if (!wrapper) return;

            const mobile = isMobile();
            const landscape = isLandscape();

            if (mobile) {
                const { width, height } = getMobileScreenSize();
                canvas.width = Math.floor(width);
                canvas.height = Math.floor(height);

                console.log('📱 캔버스 크기 조정 (모바일):', {
                    mode: landscape ? '가로' : '세로',
                    canvas: `${canvas.width}x${canvas.height}`,
                    screen: `${width}x${height}`
                });
            } else {
                canvas.width = 1200;
                canvas.height = 800;
            }

            ctx.imageSmoothingEnabled = true;
            try {
                ctx.imageSmoothingQuality = 'high';
            } catch (_) {
                // 일부 브라우저는 imageSmoothingQuality 미지원
            }
        }

        function getTargetSafeMargin(radius = (levelSettings?.targetRadius || 80)) {
            const guideExtra = 55;
            const minScreen = Math.min(canvas.width || 1200, canvas.height || 800);
            const maxAllowed = Math.max(20, Math.floor(minScreen / 2) - 10);
            return Math.min(maxAllowed, Math.max(radius + guideExtra, 60));
        }

        function clampTargetToCanvas(target, margin = getTargetSafeMargin(target?.radius)) {
            if (!target) return;
            target.x = Math.max(margin, Math.min((canvas.width || 1) - margin, target.x));
            target.y = Math.max(margin, Math.min((canvas.height || 1) - margin, target.y));
        }

        function clampAllTargetsToCanvas() {
            targets.forEach((target) => clampTargetToCanvas(target));
        }

        // 캔버스 크기 설정 (3.js와 동일)
        resizeCanvas();

        window.addEventListener('resize', () => {
            resizeCanvas();
            clampAllTargetsToCanvas();
        });

        window.addEventListener('orientationchange', () => {
            setTimeout(() => {
                resizeCanvas();
                clampAllTargetsToCanvas();
            }, 120);
        });
        
        // 로딩 표시
        function showLoading(message) {
            const loading = document.createElement('div');
            loading.className = 'loading';
            loading.textContent = message;
            document.querySelector('.game-wrapper').appendChild(loading);
            return loading;
        }
        
        // 에러 표시
        function showError(message) {
            const error = document.createElement('div');
            error.className = 'error';
            error.textContent = message;
            document.querySelector('.game-wrapper').appendChild(error);
            return error;
        }
        
        // 로딩/에러 제거
        function removeElement(className) {
            const element = document.querySelector('.' + className);
            if (element) element.remove();
        }
        
        // MediaPipe 초기화
        async function initializeMediaPipe() {
            try {
                console.log('MediaPipe 초기화 시작...');
                
                // Hands 초기화
                hands = new Hands({
                        locateFile: (file) => {
                        return `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`;
                    }
                });
                
                hands.setOptions({
                    maxNumHands: 2,
                    modelComplexity: 1,
                    minDetectionConfidence: 0.7,
                    minTrackingConfidence: 0.7,
                });
                
                console.log('MediaPipe 초기화 완료!');
                return true;
            } catch (error) {
                console.error('MediaPipe 초기화 실패:', error);
                return false;
            }
        }
        
        (function wireBgmUnlock(){
            const starters = [startBtn, document.getElementById('showGuideBtn'), document.getElementById('startGameBtn')].filter(Boolean);
            starters.forEach(el=>{
              el.addEventListener('click', ()=>{
                if (!bgm) return;
                bgm.muted = false;
                bgm.play().catch(()=>{}); // iOS/모바일 자동재생 제한 우회
              }, { once:true });
            });
          })();
        
        // 타겟 클래스
        class Target {
            constructor(x, y, type, radius = (levelSettings?.targetRadius || 80)) {
                this.x = x;
                this.y = y;
                this.radius = radius;
                this.type = type; // 'right' 또는 'left'
                this.alpha = 1;
                this.pulseSize = 0;
                this.pulseSpeed = 0.1;
                this.perfectTiming = true; // 완벽한 타이밍인지 확인
                this.createdTime = Date.now(); // 생성 시간
                this.lifeTime = 2000; // 생존 시간 (2초 = 2000ms)
            }
            
            update() {
                this.pulseSize = Math.sin(Date.now() * this.pulseSpeed) * 5;
                
                // 생존 시간 체크
                const currentTime = Date.now();
                const elapsedTime = currentTime - this.createdTime;
                const remainingTime = this.lifeTime - elapsedTime;
                
                // 남은 시간에 따라 알파값 조정 (0.5초 카운트다운)
                if (remainingTime <= 0) {
                    this.alpha = 0; // 완전히 사라짐
                } else if (remainingTime <= 100) { // 마지막 0.1초는 깜빡임
                    this.alpha = Math.sin(Date.now() * 0.02) * 0.5 + 0.5;
                } else {
                    // 남은 시간에 따라 점진적으로 투명해짐
                    this.alpha = Math.max(0.3, remainingTime / this.lifeTime);
                }
            }
            
            draw(ctx) {
                ctx.save();
                
                // 펄스 효과
                const pulseRadius = this.radius + this.pulseSize;
                
                // 타겟 타입에 따른 색깔 설정
                let targetColor = "#00fff2"; // 기본 색깔
                if (this.type === 'right_shoulder_down') {
                    targetColor = "#ff4444"; // 오른쪽 어깨 살짝 아래 - 빨간색
                } else if (this.type === 'left_shoulder_down') {
                    targetColor = "#4444ff"; // 왼손 어깨 살짝 아래 - 파란색
                } else if (this.type === 'left_middle_end') {
                    targetColor = "#ff4444"; // 왼쪽 중간 끝쪽 - 빨간색
                } else if (this.type === 'left_up') {
                    targetColor = "#4444ff"; // 왼쪽 위 - 파란색
                } else if (this.type === 'right_up') {
                    targetColor = "#ff4444"; // 오른쪽 위 - 빨간색
                } else if (this.type === 'left_end_middle') {
                    targetColor = "#ff4444"; // 왼쪽 끝 중간 - 빨간색
                } else if (this.type === 'A_left') {
                    targetColor = "#4444ff"; // A_left - 파란색 (왼손용)
                } else if (this.type === 'A_right') {
                    targetColor = "#ff4444"; // A_right - 빨간색 (오른손용)
                }
                
                // 남은 시간 계산
                const currentTime = Date.now();
                const elapsedTime = currentTime - this.createdTime;
                const remainingTime = this.lifeTime - elapsedTime;
                const timeRatio = Math.max(0, remainingTime / this.lifeTime);
                
                // 외부 원 (타이밍 가이드) - 남은 시간에 따라 크기 변화
                ctx.beginPath();
                const guideRadius = pulseRadius + 20 + (1 - timeRatio) * 30; // 시간이 지날수록 커짐
                ctx.arc(this.x, this.y, guideRadius, 0, Math.PI * 2);
                ctx.strokeStyle = `${targetColor}4D`; // 투명도 추가
                ctx.lineWidth = 3;
                ctx.stroke();
                
                // 메인 타겟
                ctx.beginPath();
                ctx.arc(this.x, this.y, this.radius, 0, Math.PI * 2);
                ctx.fillStyle = `rgba(255, 255, 255, ${this.alpha})`;
                ctx.fill();
                ctx.strokeStyle = `${targetColor}`;
                ctx.lineWidth = 4;
                ctx.stroke();
                
                // 중앙 점
                ctx.beginPath();
                ctx.arc(this.x, this.y, 8, 0, Math.PI * 2);
                ctx.fillStyle = `${targetColor}`;
                ctx.fill();
                
                // 남은 시간 표시 (0.3초 이하일 때)
                if (remainingTime <= 300 && remainingTime > 0) {
                    ctx.save(); // 텍스트 전용 변환을 위한 save
                    
                    // 텍스트를 다시 뒤집어서 정상적으로 보이게 함
                    ctx.scale(-1, 1);
                    ctx.fillStyle = `rgba(255, 255, 255, ${this.alpha})`;
                    ctx.font = 'bold 16px Arial';
                    ctx.textAlign = 'center';
                    ctx.textBaseline = 'middle';
                    const timeText = Math.ceil(remainingTime / 100) / 10 + 's';
                    ctx.fillText(timeText, -this.x, this.y - this.radius - 20); // x 좌표를 음수로
                    
                    ctx.restore(); // 텍스트 변환 복원
                }
                
                ctx.restore();
            }
            
            isClicked(handX, handY) {
                const distance = Math.sqrt((this.x - handX) ** 2 + (this.y - handY) ** 2);
                return distance < this.radius;
            }
        }
        
        // 🎵 레벨별 음악 설정
        function setupDifficultyMusic() {
            // 레벨에 따른 음악 선택
            let musicFile = '../mp3/1.mp3'; // 기본
            let bpmInfo = '84 BPM';
            
            if (currentLevel <= 3) {
                musicFile = '../mp3/song4.mp3';
                bpmInfo = '75 BPM (쉬움)';
            } else if (currentLevel <= 6) {
                musicFile = '../mp3/1.mp3';
                bpmInfo = '84 BPM (보통)';
            } else {
                musicFile = '../mp3/WSV.mp3';
                bpmInfo = '116 BPM (어려움)';
            }
            
            if (bgm) {
                bgm.src = musicFile;
                console.log(`🎵 레벨 ${currentLevel}: ${bpmInfo}`);
                bgm.load();
                bgm.addEventListener('canplaythrough', () => {
                    console.log('🎵 음악 로드 완료!');
                    if (isPlaying) {
                        bgm.currentTime = 0;
                        bgm.play().catch(e => console.log('음악 재생 실패:', e));
                    }
                }, { once: true });
            }
            
            // 레벨 설정 적용
            targetSpawnInterval = levelSettings.targetSpawnInterval;
            timeLeft = levelSettings.timeLimit;
            
            console.log(`⏱️ 타겟 간격: ${targetSpawnInterval}ms, 시간: ${timeLeft}초`);
        }

        // 게임 시작
        async function startGame() {
            isPlaying = true;
            score = 0;
            timeLeft = 90; // 90초로 통일
            gameStartTime = Date.now(); // 게임 시작 시간 저장
            
            // 첫 게임 여부 확인
            const isFirst = isFirstGame();
            
            // 첫 게임이 아니면 히트맵 분석 로드 (await로 완료 대기)
            if (!isFirst) {
                // 히트맵 분석 데이터 로드 완료 대기
                await loadHeatmapAnalysis();
                console.log('📊 히트맵 기반 타겟 생성 모드');
                if (heatmapWeakZones.length > 0) {
                    console.log(`✅ 약한 영역 ${heatmapWeakZones.length}개 로드 완료`);
                } else {
                    console.log('ℹ️ 약한 영역 데이터가 없어 랜덤 타겟 생성 모드로 전환');
                }
            } else {
                console.log('🎮 첫 게임: 하드코딩된 타겟 시퀀스 사용');
            }
            
            // 🎵 게임 시작 시 음악 재생 활성화
            if (bgm) {
                bgm.muted = false; // 음소거 해제
            }
            
            // 🎵 난이도별 음악 설정
            setupDifficultyMusic();
            
            // 타겟 관련 초기화
            targets = [];
            targetSpawnTimer = 0;
            currentTargetIndex = 0;
            touchTimestamps = []; // << 추가: 배열 초기화
            totalTargetsSpawned = 0; // << 추가
            successfulTouches = 0;   // << 추가
            
            // 첫 게임이면 하드코딩 시퀀스, 아니면 히트맵 기반
            if (isFirst) {
                targetSequence = hardcodedTargetSequence;
            } else {
                // 히트맵 기반 모드에서는 시퀀스가 필요 없음 (동적 생성)
                targetSequence = [];
            }
            
            // 손 기능 분석 통계 초기화
            handFunctionStats = {
                left: {
                    frames: 0,
                    maxHeight: 0,
                    minHeight: 1,
                    avgHeight: 0,
                    heightSum: 0,
                    maxFingerExtension: 0,
                    avgFingerExtension: 0,
                    extensionSum: 0,
                    movementRange: 0
                },
                right: {
                    frames: 0,
                    maxHeight: 0,
                    minHeight: 1,
                    avgHeight: 0,
                    heightSum: 0,
                    maxFingerExtension: 0,
                    avgFingerExtension: 0,
                    extensionSum: 0,
                    movementRange: 0
                }
            };
            
            scoreText.textContent = "점수: 0";
            startScreen.style.display = "none";
            retryBtn.style.display = "none";
            rankEl.classList.remove('show');
            
            // 이전 타이머 제거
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
        
        // 게임 종료
        async function endGame() {
            console.log("1. endGame 함수 실행 시작!");
            
            // 첫 게임이 끝났으면 플래그 설정
            if (isFirstGame()) {
                markGamePlayed();
                console.log('✅ 첫 게임 완료! 다음 게임부터 히트맵 기반 타겟 생성 모드로 전환됩니다.');
            }
            isPlaying = false;
            clearInterval(gameTimer);
            
            // 🎵 게임 종료 시 음악 정지 및 음소거
            if (bgm) { 
                try { 
                    bgm.pause(); 
                    bgm.currentTime = 0; 
                    bgm.muted = true;
                } catch(_){}
            }
        
            let averageTouchTime = 0;
            if (touchTimestamps.length > 1) {
                let totalInterval = 0;
                for (let i = 1; i < touchTimestamps.length; i++) {
                    totalInterval += touchTimestamps[i] - touchTimestamps[i-1];
                }
                averageTouchTime = (totalInterval / (touchTimestamps.length - 1) / 1000).toFixed(2);
            }
        
            let accuracy = 0;
            if (totalTargetsSpawned > 0) {
                accuracy = ((successfulTouches / totalTargetsSpawned) * 100).toFixed(1);
            }
            
            // AI 추천 난이도 받기 (서버 스키마로 표준화)
            const playTime = gameStartTime ? Math.round((Date.now() - gameStartTime) / 1000) : 0;
            const normalizedTime = Math.min(1, playTime / Math.max(1, (levelSettings?.timeLimit || 90)));
            const normalizedAccuracy = Math.min(1, parseFloat(accuracy) / 100);
            const gameResult = {
                user_id: getCurrentUserId(),
                user_name: getCurrentUserName(),
                game_id: 3, // 타겟/터치 계열 게임 ID (서버 int 스키마)
                actual_success: parseFloat(accuracy) >= 60 ? 1 : 0,
                normalized_time: normalizedTime,
                normalized_accuracy: normalizedAccuracy,
                current_level: currentLevel,
                level_speed: currentLevel / 10,
                level_size: currentLevel / 10,
                normalized_jitter: 0.5
            };
            
            const aiRecommendation = await getRecommendedDifficulty(gameResult);
            if (aiRecommendation && aiRecommendation.recommended_level) {
                localStorage.setItem('recommended_level_touch', aiRecommendation.recommended_level);
                console.log(`다음 추천 레벨: ${aiRecommendation.recommended_level}`);
            } else {
                // Fallback: AI 서버 실패/지연 시 마지막 추천값 유지 (없으면 현재 레벨)
                if (!localStorage.getItem('recommended_level_touch')) {
                    localStorage.setItem('recommended_level_touch', String(currentLevel));
                }
            }
        
            // 2. 결과 알림
            
        
            // 로그인된 사용자인지 확인
            let userName = null;
            
            try {
                // Firebase Auth에서 현재 사용자 확인
                if (window.firebase && window.firebase.auth && window.firebase.auth().currentUser) {
                    const user = window.firebase.auth().currentUser;
                    userName = user.displayName || user.email.split('@')[0];
                    console.log('로그인된 사용자:', userName);
                    
                    // 손 기능 분석 통계 계산
                    const leftStats = handFunctionStats.left;
                    const rightStats = handFunctionStats.right;
                    
                    if (leftStats.frames > 0) {
                        leftStats.avgHeight = leftStats.heightSum / leftStats.frames;
                        leftStats.avgFingerExtension = leftStats.extensionSum / leftStats.frames;
                        leftStats.movementRange = leftStats.maxHeight - leftStats.minHeight;
                    }
                    
                    if (rightStats.frames > 0) {
                        rightStats.avgHeight = rightStats.heightSum / rightStats.frames;
                        rightStats.avgFingerExtension = rightStats.extensionSum / rightStats.frames;
                        rightStats.movementRange = rightStats.maxHeight - rightStats.minHeight;
                    }
                    
                    // 좌우 손 기능 비교 분석
                    let handFunctionAnalysis = null;
                    if (leftStats.frames > 10 && rightStats.frames > 10) {
                        const heightDiff = leftStats.avgHeight - rightStats.avgHeight;
                        const heightDiffPercent = Math.abs(heightDiff) / Math.max(leftStats.avgHeight, rightStats.avgHeight) * 100;
                        const rangeDiff = leftStats.movementRange - rightStats.movementRange;
                        const rangeDiffPercent = Math.abs(rangeDiff) / Math.max(leftStats.movementRange || 0.01, rightStats.movementRange || 0.01) * 100;
                        const extensionDiff = leftStats.avgFingerExtension - rightStats.avgFingerExtension;
                        const extensionDiffPercent = Math.abs(extensionDiff) / Math.max(leftStats.avgFingerExtension || 0.01, rightStats.avgFingerExtension || 0.01) * 100;
                        
                        handFunctionAnalysis = {
                            left: {
                                avgHeight: leftStats.avgHeight,
                                movementRange: leftStats.movementRange,
                                avgFingerExtension: leftStats.avgFingerExtension,
                                maxFingerExtension: leftStats.maxFingerExtension,
                                frames: leftStats.frames
                            },
                            right: {
                                avgHeight: rightStats.avgHeight,
                                movementRange: rightStats.movementRange,
                                avgFingerExtension: rightStats.avgFingerExtension,
                                maxFingerExtension: rightStats.maxFingerExtension,
                                frames: rightStats.frames
                            },
                            comparison: {
                                heightDiff: heightDiff,
                                heightDiffPercent: heightDiffPercent,
                                rangeDiff: rangeDiff,
                                rangeDiffPercent: rangeDiffPercent,
                                extensionDiff: extensionDiff,
                                extensionDiffPercent: extensionDiffPercent,
                                weakerHand: (leftStats.avgHeight > rightStats.avgHeight && 
                                            leftStats.movementRange < rightStats.movementRange) ? 'left' :
                                           (rightStats.avgHeight > leftStats.avgHeight && 
                                            rightStats.movementRange < leftStats.movementRange) ? 'right' : null
                            }
                        };
                    }
                    
                    // 상세 게임 기록 저장 (포인트 누적 포함)
                    const playTime = gameStartTime ? Math.round((Date.now() - gameStartTime) / 1000) : 0;
                    await saveDetailedGameRecord(user.uid, {
                        gameName: '타겟 리듬 터치',
                        handFunctionAnalysis: handFunctionAnalysis,
                        score: score,
                        playTime: playTime,
                        accuracy: parseFloat(accuracy || 0),
                        averageTouchTime: parseFloat(averageTouchTime || 0),
                        successfulTouches: successfulTouches || 0,
                        totalTargetsSpawned: totalTargetsSpawned || 0,
                        timestamp: new Date().toISOString(),
                        // AI 영역별 통계 데이터
                        zoneStats: {
                            success: zoneStats.success,
                            fail: zoneStats.fail
                        },
                        handStats: handStats
                    });
                    
                    // 일별 히트맵 스냅샷 저장
                    await saveDailyHeatmapSnapshot(user.uid);
                } else {
                    // 로컬 스토리지에서 사용자 정보 확인
                    const userInfo = localStorage.getItem('userInfo');
                    if (userInfo) {
                        const userData = JSON.parse(userInfo);
                        userName = userData.displayName || userData.username || userData.email?.split('@')[0];
                        console.log('로컬 사용자 정보:', userData);
                        
                        // uid가 있으면 Firebase에 저장 시도
                        if (userData.uid) {
                            // 손 기능 분석 통계 계산
                            const leftStats = handFunctionStats.left;
                            const rightStats = handFunctionStats.right;
                            
                            if (leftStats.frames > 0) {
                                leftStats.avgHeight = leftStats.heightSum / leftStats.frames;
                                leftStats.avgFingerExtension = leftStats.extensionSum / leftStats.frames;
                                leftStats.movementRange = leftStats.maxHeight - leftStats.minHeight;
                            }
                            
                            if (rightStats.frames > 0) {
                                rightStats.avgHeight = rightStats.heightSum / rightStats.frames;
                                rightStats.avgFingerExtension = rightStats.extensionSum / rightStats.frames;
                                rightStats.movementRange = rightStats.maxHeight - rightStats.minHeight;
                            }
                            
                            // 좌우 손 기능 비교 분석
                            let handFunctionAnalysis = null;
                            if (leftStats.frames > 10 && rightStats.frames > 10) {
                                const heightDiff = leftStats.avgHeight - rightStats.avgHeight;
                                const heightDiffPercent = Math.abs(heightDiff) / Math.max(leftStats.avgHeight, rightStats.avgHeight) * 100;
                                const rangeDiff = leftStats.movementRange - rightStats.movementRange;
                                const rangeDiffPercent = Math.abs(rangeDiff) / Math.max(leftStats.movementRange || 0.01, rightStats.movementRange || 0.01) * 100;
                                const extensionDiff = leftStats.avgFingerExtension - rightStats.avgFingerExtension;
                                const extensionDiffPercent = Math.abs(extensionDiff) / Math.max(leftStats.avgFingerExtension || 0.01, rightStats.avgFingerExtension || 0.01) * 100;
                                
                                handFunctionAnalysis = {
                                    left: {
                                        avgHeight: leftStats.avgHeight,
                                        movementRange: leftStats.movementRange,
                                        avgFingerExtension: leftStats.avgFingerExtension,
                                        maxFingerExtension: leftStats.maxFingerExtension,
                                        frames: leftStats.frames
                                    },
                                    right: {
                                        avgHeight: rightStats.avgHeight,
                                        movementRange: rightStats.movementRange,
                                        avgFingerExtension: rightStats.avgFingerExtension,
                                        maxFingerExtension: rightStats.maxFingerExtension,
                                        frames: rightStats.frames
                                    },
                                    comparison: {
                                        heightDiff: heightDiff,
                                        heightDiffPercent: heightDiffPercent,
                                        rangeDiff: rangeDiff,
                                        rangeDiffPercent: rangeDiffPercent,
                                        extensionDiff: extensionDiff,
                                        extensionDiffPercent: extensionDiffPercent,
                                        weakerHand: (leftStats.avgHeight > rightStats.avgHeight && 
                                                    leftStats.movementRange < rightStats.movementRange) ? 'left' :
                                                   (rightStats.avgHeight > leftStats.avgHeight && 
                                                    rightStats.movementRange < leftStats.movementRange) ? 'right' : null
                                    }
                                };
                            }
                            
                            const playTime = gameStartTime ? Math.round((Date.now() - gameStartTime) / 1000) : 0;
                            await saveDetailedGameRecord(userData.uid, {
                                gameName: '타겟 리듬 터치',
                                handFunctionAnalysis: handFunctionAnalysis,
                                score: score,
                                playTime: playTime,
                                accuracy: parseFloat(accuracy || 0),
                                averageTouchTime: parseFloat(averageTouchTime || 0),
                                successfulTouches: successfulTouches || 0,
                                totalTargetsSpawned: totalTargetsSpawned || 0,
                                timestamp: new Date().toISOString(),
                                // AI 영역별 통계 데이터
                                zoneStats: {
                                    success: zoneStats.success,
                                    fail: zoneStats.fail
                                },
                                handStats: handStats
                            });
                        }
                    }
                }
            } catch (error) {
                console.log('사용자 정보 확인 중 오류:', error);
            }
        
            if (userName) {
                // 로그인된 사용자인 경우 자동으로 점수 저장
                console.log('로그인된 사용자 점수 저장:', userName, score);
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
            
            // 3판 제한 체크 및 구독 유도
            await checkAndHandleGameLimit();
            
            showGameEndButtons(averageTouchTime, accuracy); // << 이렇게 수정!
        }
        
        // 일일 게임 횟수 체크 및 구독 유도
        async function checkAndHandleGameLimit() {
            try {
                const { auth, db, doc, getDoc, setDoc, serverTimestamp, collection } = await import("../FEGjs/firebase-config.js");
                
                // 오늘 날짜 문자열 생성
                function getTodayDateString() {
                    const today = new Date();
                    return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
                }
                
                // 일일 게임 횟수 가져오기
                async function getDailyGameCount() {
                    try {
                        const user = auth.currentUser;
                        const today = getTodayDateString();
                        
                        if (!user || !user.uid || typeof user.uid !== 'string' || user.uid.trim() === '') {
                            const savedDate = localStorage.getItem('lastGameDate');
                            if (savedDate === today) {
                                return parseInt(localStorage.getItem('dailyGameCount') || '0', 10);
                            }
                            return 0;
                        }
                        
                        // Firebase v9 방식: doc()에 경로 세그먼트를 직접 전달
                        const dailyCountRef = doc(db, 'users', user.uid, 'dailyGameCount', today);
                        const dailyCountDoc = await getDoc(dailyCountRef);
                        
                        if (dailyCountDoc.exists()) {
                            return dailyCountDoc.data().count || 0;
                        }
                        return 0;
                    } catch (error) {
                        console.error('일일 게임 횟수 가져오기 오류:', error);
                        const today = getTodayDateString();
                        const savedDate = localStorage.getItem('lastGameDate');
                        if (savedDate === today) {
                            return parseInt(localStorage.getItem('dailyGameCount') || '0', 10);
                        }
                        return 0;
                    }
                }
                
                // 일일 게임 횟수 증가
                async function incrementDailyGameCount() {
                    try {
                        const user = auth.currentUser;
                        const today = getTodayDateString();
                        
                        if (!user || !user.uid) {
                            const savedDate = localStorage.getItem('lastGameDate');
                            if (savedDate === today) {
                                const currentCount = parseInt(localStorage.getItem('dailyGameCount') || '0', 10);
                                localStorage.setItem('dailyGameCount', String(currentCount + 1));
                            } else {
                                localStorage.setItem('lastGameDate', today);
                                localStorage.setItem('dailyGameCount', '1');
                            }
                            return;
                        }
                        
                        // user.uid 검증
                        if (typeof user.uid !== 'string' || user.uid.trim() === '') {
                            console.warn('⚠️ 유효한 사용자 ID가 없어 일일 게임 횟수를 로컬 스토리지에만 저장합니다.');
                            const savedDate = localStorage.getItem('lastGameDate');
                            if (savedDate === today) {
                                const currentCount = parseInt(localStorage.getItem('dailyGameCount') || '0', 10);
                                localStorage.setItem('dailyGameCount', String(currentCount + 1));
                            } else {
                                localStorage.setItem('lastGameDate', today);
                                localStorage.setItem('dailyGameCount', '1');
                            }
                            return;
                        }
                        
                        // Firebase v9 방식: doc()에 경로 세그먼트를 직접 전달
                        const dailyCountRef = doc(db, 'users', user.uid, 'dailyGameCount', today);
                        const dailyCountDoc = await getDoc(dailyCountRef);
                        
                        if (dailyCountDoc.exists()) {
                            const currentCount = dailyCountDoc.data().count || 0;
                            await setDoc(dailyCountRef, {
                                count: currentCount + 1,
                                lastPlayedAt: serverTimestamp(),
                                updatedAt: serverTimestamp()
                            }, { merge: true });
                        } else {
                            await setDoc(dailyCountRef, {
                                count: 1,
                                date: today,
                                lastPlayedAt: serverTimestamp(),
                                createdAt: serverTimestamp(),
                                updatedAt: serverTimestamp()
                            });
                        }
                        
                        localStorage.setItem('lastGameDate', today);
                        const newCount = (dailyCountDoc.exists() ? (dailyCountDoc.data().count || 0) : 0) + 1;
                        localStorage.setItem('dailyGameCount', String(newCount));
                    } catch (error) {
                        console.error('일일 게임 횟수 증가 오류:', error);
                        const today = getTodayDateString();
                        const savedDate = localStorage.getItem('lastGameDate');
                        if (savedDate === today) {
                            const currentCount = parseInt(localStorage.getItem('dailyGameCount') || '0', 10);
                            localStorage.setItem('dailyGameCount', String(currentCount + 1));
                        } else {
                            localStorage.setItem('lastGameDate', today);
                            localStorage.setItem('dailyGameCount', '1');
                        }
                    }
                }
                
                // 구독 상태 확인
                async function getUserSubscriptionStatus() {
                    try {
                        const user = auth.currentUser;
                        
                        if (!user) {
                            return localStorage.getItem('userSubscriptionStatus') || 'free';
                        }
                        
                        const userDocRef = doc(db, 'users', user.uid, 'profile', 'basic');
                        const userDoc = await getDoc(userDocRef);
                        
                        if (userDoc.exists()) {
                            const userData = userDoc.data();
                            return userData.subscriptionStatus || 'free';
                        }
                        
                        return 'free';
                    } catch (error) {
                        console.error('구독 상태 확인 오류:', error);
                        return localStorage.getItem('userSubscriptionStatus') || 'free';
                    }
                }
                
                // 게임 횟수 증가
                await incrementDailyGameCount();
                
                // 현재 게임 횟수 확인
                const currentCount = await getDailyGameCount();
                const subscriptionStatus = await getUserSubscriptionStatus();
                
                // 구독하지 않은 사용자이고 3판 이상 플레이한 경우
                if (subscriptionStatus === 'free' && currentCount >= 3) {
                    // 구독 유도 모달 표시
                    const shouldSubscribe = confirm('하루 3판의 무료 게임을 모두 사용하셨습니다.\n프리미엄 구독을 하시면 무제한으로 게임을 즐기실 수 있습니다.\n구독 페이지로 이동하시겠습니까?');
                    if (shouldSubscribe) {
                        window.location.href = '../FEGhtml/fotal.html?fromGame=true';
                    }
                }
            } catch (error) {
                console.error('게임 제한 체크 오류:', error);
            }
        }
        
        // 히트맵 영역 카운트 증가 함수
        // zoneIdx를 row, col로 변환하여 Firestore의 user_heatmaps 컬렉션 업데이트
        async function bumpZone(userId, handType, zoneIdx, amount = 1) {
            try {
                // Firebase v9 모듈 import
                const { db, doc, getDoc, setDoc, updateDoc, serverTimestamp } = await import("../FEGjs/firebase-config.js");
                
                if (!db) {
                    console.warn('⚠️ Firebase Firestore를 사용할 수 없습니다.');
                    return;
                }
                
                // zoneIdx를 row, col로 변환
                const { row, col } = zoneIdxToRowCol(zoneIdx);
                const grid_w = 8;
                const grid_h = 6;
                
                // 문서 참조
                const heatmapRef = doc(db, "user_heatmaps", userId);
                
                // 기존 문서 가져오기
                const heatmapDoc = await getDoc(heatmapRef);
                
                if (heatmapDoc.exists()) {
                    // 기존 문서가 있으면 업데이트
                    const currentData = heatmapDoc.data();
                    
                    // 초기화 확인
                    if (!currentData[handType]) {
                        currentData[handType] = {};
                    }
                    if (!currentData[handType][row]) {
                        currentData[handType][row] = { row: new Array(grid_w).fill(0) };
                    }
                    if (!currentData[handType][row].row) {
                        currentData[handType][row].row = new Array(grid_w).fill(0);
                    }
                    
                    // 값 증가
                    const currentValue = currentData[handType][row].row[col] || 0;
                    const newValue = currentValue + amount;
                    
                    // 업데이트 (특정 위치만 업데이트)
                    const updatePath = `${handType}.${row}.row.${col}`;
                    await updateDoc(heatmapRef, {
                        [updatePath]: newValue,
                        grid_w: grid_w,
                        grid_h: grid_h,
                        timestamp: serverTimestamp()
                    });
                    
                    console.log(`✅ 히트맵 업데이트: ${handType}[${row}][${col}] = ${newValue} (기존: ${currentValue}, 증가: ${amount})`);
                } else {
                    // 새 문서 생성
                    const initialGrid = Array(grid_h).fill(null).map(() => 
                        Array(grid_w).fill(0)
                    );
                    
                    // 해당 위치에 값 설정
                    initialGrid[row][col] = amount;
                    
                    // Firestore 맵 형태로 변환
                    const heatmapData = {
                        grid_w: grid_w,
                        grid_h: grid_h,
                        [handType]: {},
                        timestamp: serverTimestamp()
                    };
                    
                    // 각 행을 맵 형태로 저장
                    for (let r = 0; r < grid_h; r++) {
                        heatmapData[handType][r] = {
                            row: initialGrid[r]
                        };
                    }
                    
                    await setDoc(heatmapRef, heatmapData);
                    console.log(`✅ 히트맵 문서 생성: ${handType}[${row}][${col}] = ${amount}`);
                }
            } catch (error) {
                console.error('❌ bumpZone 오류:', error);
                throw error;
            }
        }
        
        // 일별 히트맵 스냅샷 저장
        async function saveDailyHeatmapSnapshot(userId) {
            try {
                // userId 검증
                if (!userId || typeof userId !== 'string' || userId.trim() === '') {
                    console.warn('⚠️ 유효한 사용자 ID가 없어 일별 히트맵 스냅샷을 저장하지 않습니다.');
                    return;
                }
                
                // Firebase v9 모듈 import
                const { db, doc, getDoc, setDoc, serverTimestamp } = await import("../FEGjs/firebase-config.js");
                
                if (!db) {
                    console.warn('⚠️ Firebase Firestore를 사용할 수 없습니다.');
                    return;
                }
                
                // 현재 히트맵 데이터 가져오기
                const heatmapRef = doc(db, "user_heatmaps", userId);
                const heatmapDoc = await getDoc(heatmapRef);
                
                if (!heatmapDoc.exists()) {
                    console.log('ℹ️ 히트맵 데이터가 없어 일별 스냅샷을 저장하지 않습니다.');
                    return;
                }
                
                const heatmapData = heatmapDoc.data();
                
                // 오늘 날짜 (YYYY-MM-DD 형식)
                const today = new Date();
                const dateStr = today.toISOString().split('T')[0]; // YYYY-MM-DD
                
                // 일별 스냅샷 저장 경로: user_heatmaps_daily/{userId}/daily/{date}
                const snapshotRef = doc(db, "user_heatmaps_daily", userId, "daily", dateStr);
                
                // 스냅샷 데이터 준비
                const snapshotData = {
                    date: dateStr,
                    left: heatmapData.left || {},
                    right: heatmapData.right || {},
                    grid_w: heatmapData.grid_w || 8,
                    grid_h: heatmapData.grid_h || 6,
                    timestamp: serverTimestamp(),
                    created_at: serverTimestamp()
                };
                
                // merge=True로 설정하여 같은 날짜에 여러 번 저장해도 덮어쓰기
                await setDoc(snapshotRef, snapshotData, { merge: true });
                
                console.log(`✅ 일별 히트맵 스냅샷 저장 완료: ${userId}, 날짜: ${dateStr}`);
                
            } catch (error) {
                console.error('❌ 일별 히트맵 스냅샷 저장 오류:', error);
                // 오류가 발생해도 게임 종료는 정상적으로 진행되도록 함
            }
        }
        
        // 상세 게임 기록 저장 (포인트 누적 포함)
        async function saveDetailedGameRecord(userId, gameData) {
            console.log('🔥 saveDetailedGameRecord 함수 호출됨:', { userId, score: gameData?.score });
            
            // userId 검증
            if (!userId || typeof userId !== 'string' || userId.trim() === '') {
                console.warn('⚠️ 유효한 사용자 ID가 없어 게임 기록을 저장하지 않습니다.');
                return;
            }
            
            try {
                // Firebase v8 호환성 확인
                if (!window.firebase || !window.firebase.firestore) {
                    console.warn('⚠️ Firebase Firestore를 사용할 수 없습니다.');
                    return;
                }
                
                const db = window.firebase.firestore();
                
                console.log('✅ Firebase 확인 완료, 저장 시작...');
                
                // 먼저 필요한 문서들을 읽어옴 (배치 작업 전에)
                const gameId = 'target_rhythm_touch'; // 타겟 리듬 터치 게임 ID
                
                // 다른 게임 파일들과 동일한 직접 체이닝 방식 사용
                // 통계는 gameStats 컬렉션에 저장 (두더지.js와 동일한 패턴)
                const statsRef = db.collection('users').doc(userId).collection('gameStats').doc(gameId);
                const profileRef = db.collection('users').doc(userId).collection('profile').doc('basic');
                
                // 병렬로 읽기 작업 수행
                const [statsDoc, profileDoc] = await Promise.all([
                    statsRef.get(),
                    profileRef.get()
                ]);
                
                // 배치 작업 시작
                const batch = db.batch();
                
                // 1. 게임 기록 저장 (fotal 포탈 표시용: users/uid/gameRecords/target_rhythm/records)
                const gameIdForFotal = 'target_rhythm';
                const recordId = Date.now().toString() + '_' + Math.random().toString(36).substr(2, 9);
                const gameRecordRef = db.collection('users').doc(userId).collection('gameRecords').doc(gameIdForFotal).collection('records').doc(recordId);
                batch.set(gameRecordRef, {
                    ...gameData,
                    createdAt: window.firebase.firestore.FieldValue.serverTimestamp()
                });
                
                // 2. 사용자 게임 통계 업데이트 (안전하게 처리)
                const statsData = statsDoc.exists ? statsDoc.data() : null;
                const currentStats = statsData || {
                    totalGames: 0,
                    totalScore: 0,
                    bestScore: 0,
                    averageScore: 0,
                    lastPlayed: null
                };
                
                // 안전하게 값 가져오기 (undefined 방지)
                const currentTotalGames = currentStats.totalGames || 0;
                const currentTotalScore = currentStats.totalScore || 0;
                const currentBestScore = currentStats.bestScore || 0;
                
                const newTotalGames = currentTotalGames + 1;
                const newTotalScore = currentTotalScore + (gameData.score || 0);
                const newBestScore = Math.max(currentBestScore, gameData.score || 0);
                const newAverageScore = newTotalGames > 0 ? Math.round(newTotalScore / newTotalGames) : 0;
                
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
                        const newGameScore = currentGameScore + gameData.score;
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
                        // 문서가 없으면 생성 (기본 정보는 회원가입 시 생성되어야 하지만, 혹시 모를 경우를 대비)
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
                    console.error('에러 상세:', error.message || error.toString(), error.code || '');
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
                console.error('에러 상세:', error.message || error.toString(), error.stack || '');
                if (error.fileName || error.lineNumber) {
                    console.error('에러 위치:', error.fileName || '알 수 없음', error.lineNumber || '알 수 없음');
                }
            }
        }
        
        // 점수 저장
        function saveScore(name, score) {
            try {
                let scores = JSON.parse(localStorage.getItem('fingerGameScores')) || [];
                scores.push({
                    name: name || "익명",
                    score: score,
                    timestamp: new Date().getTime()
                });
                
                scores.sort((a, b) => b.score - a.score);
                scores = scores.slice(0, 100);
                
                localStorage.setItem('fingerGameScores', JSON.stringify(scores));
                showRanking();
            } catch (error) {
                console.error("점수 저장 오류:", error);
            }
        }
        
        // 랭킹 표시
        async function showRanking() {
            try {
                rankEl.innerHTML = `<div class="ranking-title">🏆 TOP 5</div><div style="text-align:center;padding:20px;">로딩중...</div>`;
                
                // Firebase에서 전체 랭킹 가져오기
                if (window.firebase && window.firebase.firestore) {
                    const db = window.firebase.firestore();
                    
                    // 인증된 사용자만 users 컬렉션 전체 읽기 가능
                    // 비로그인 사용자는 로컬 랭킹만 표시
                    if (window.firebase.auth && window.firebase.auth().currentUser) {
                        try {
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
                                
                                try {
                                    const recordsRef = db.collection('users').doc(userId).collection('gameRecords');
                                    const recordsSnapshot = await recordsRef.where('gameName', '==', '타겟 리듬 터치').orderBy('score', 'desc').limit(1).get();
                                    
                                    if (!recordsSnapshot.empty) {
                                        const bestRecord = recordsSnapshot.docs[0].data();
                                        allScores.push({
                                            name: userName,
                                            score: bestRecord.score || 0
                                        });
                                    }
                                } catch (e) {
                                    // 개별 사용자 기록 조회 실패는 무시
                                }
                            }
                            
                            allScores.sort((a, b) => b.score - a.score);
                            const top5 = allScores.slice(0, 5);
                            
                            if (top5.length > 0) {
                                let html = "";
                                top5.forEach(({name, score}, index) => {
                                    const medal = index === 0 ? '🥇' : index === 1 ? '🥈' : index === 2 ? '🥉' : '';
                                    html += `<div class="ranking-item"><div>${medal} ${name}</div><div>점수: ${score}</div></div>`;
                                });
                                rankEl.innerHTML = `<div class="ranking-title">🏆 TOP 5</div>${html}`;
                                return;
                            }
                        } catch (firebaseError) {
                            console.warn("Firebase 랭킹 로드 실패, 로컬 랭킹 표시:", firebaseError);
                        }
                    }
                }
                
                // Firebase 실패 시 또는 비로그인 사용자는 로컬 랭킹
                let scores = JSON.parse(localStorage.getItem('fingerGameScores')) || [];
                let html = "";
                
                scores.slice(0, 5).forEach((data, index) => {
                    html += `<div class="ranking-item"><div>${data.name}</div><div>점수: ${data.score}</div></div>`;
                });
                
                rankEl.innerHTML = `<div class="ranking-title">🏆 TOP 5</div>${html || '<div style="text-align:center;padding:20px;color:#888;">기록이 없습니다</div>'}`;
            } catch (error) {
                console.error("랭킹 표시 오류:", error);
                rankEl.innerHTML = "<div class='ranking-title'>랭킹 로딩 실패</div>";
            }
        }
        
        // 게임 종료 후 버튼들 표시
        function showGameEndButtons(avgTime, acc) {
            console.log('showGameEndButtons 함수 호출됨'); // 디버깅용
            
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
        
            
        
                // --- [추가] 게임 결과 표시 UI 생성 ---
                const resultContainer = document.createElement('div');
                resultContainer.style.cssText = `
                    color: white;
                    text-align: center;
                    margin-bottom: 20px; // 버튼과 간격 주기
                    font-size: 20px;
                    font-weight: bold;
                `;
                
                // 최종 점수 표시
                const finalScoreEl = document.createElement('div');
                finalScoreEl.textContent = `🏆 최종 점수: ${score}점`;
                finalScoreEl.style.cssText = `font-size: 28px; margin-bottom: 25px; color: #00fff2;`;
        
            
                // 평균 터치 시간 표시
                const avgTimeEl = document.createElement('p');
                avgTimeEl.textContent = `평균 터치 시간: ${avgTime}초`;
                avgTimeEl.style.margin = '0 0 10px 0'; // 위아래 간격 조절
            
                // 정확도 표시
                const accuracyEl = document.createElement('p');
                accuracyEl.textContent = `정확도: ${acc}%`;
                accuracyEl.style.margin = '0';
                
                // 컨테이너에 결과 요소들 추가
                
                resultContainer.appendChild(finalScoreEl);
                resultContainer.appendChild(avgTimeEl);
                resultContainer.appendChild(accuracyEl);
        
                const actionButtonContainer = document.createElement('div');
                actionButtonContainer.style.cssText = `
                display: flex;
                flex-direction: row;
                gap: 30px;
            `;
        
            
            // document.body는 현재 웹페이지 전체를 의미합니다.
            document.body.appendChild(resultContainer);
            document.body.appendChild(actionButtonContainer); // 버튼 컨테이너도 추가해야 보입니다.
                // --- [여기까지 추가] ---
            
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
                // 가이드 표시 여부 체크
                const shouldShowGuide = checkShouldShowGuide();
                if (shouldShowGuide) {
                    showGuide();
                } else {
                    // 가이드 없이 바로 게임 시작
                    startGame();
                }
                
                // 버튼 컨테이너 제거
                buttonContainer.remove();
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
        
            
            buttonContainer.appendChild(resultContainer); // << [수정] 결과 UI를 먼저 추가
            buttonContainer.appendChild(actionButtonContainer); // << [수정] 버튼들을 담은 컨테이너 추가
        
            // 컨테이너를 화면에 추가 (확실하게 body에 직접 추가)
            document.body.appendChild(buttonContainer);
            console.log('게임 종료 버튼들이 화면에 추가됨');
        }
        
        // 카메라 시작
        async function startCamera() {
            try {
                // 카메라 장치 확인
                if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
                    removeElement('loading');
                    showError('이 브라우저는 카메라를 지원하지 않습니다. Chrome, Edge, Firefox를 사용해주세요.');
                    return;
                }
                
                // MediaPipe 초기화
                const mediaPipeInitialized = await initializeMediaPipe();
                if (!mediaPipeInitialized) {
                    removeElement('loading');
                    showError('MediaPipe 초기화 실패');
                    return;
                }
                
                // 이벤트 리스너 설정
                setupEventListeners();
                
                // 카메라 시작
                const mobile = isMobile();
                const landscape = isLandscape();
                const viewport = getMobileScreenSize();

                let cameraWidth, cameraHeight;
                if (mobile) {
                    if (landscape) {
                        cameraWidth = Math.min(1280, viewport.width);
                        cameraHeight = Math.min(720, viewport.height);
                        const ratio = 16 / 9;
                        if (cameraWidth / cameraHeight > ratio) {
                            cameraWidth = Math.round(cameraHeight * ratio);
                        } else {
                            cameraHeight = Math.round(cameraWidth / ratio);
                        }
                    } else {
                        cameraWidth = Math.min(640, viewport.width);
                        cameraHeight = Math.min(480, viewport.height);
                    }
                } else {
                    cameraWidth = 1200;
                    cameraHeight = 800;
                }

                console.log('📷 카메라 초기화:', {
                    device: mobile ? '모바일' : 'PC',
                    mode: landscape ? '가로' : '세로',
                    resolution: `${cameraWidth}x${cameraHeight}`
                });

                camera = new Camera(video, {
                    onFrame: async () => {
                        if (hands) {
                            try {
                                await hands.send({ image: video });
                                
                                // 게임 중일 때 타겟 생성 타이머 업데이트
                                if (isPlaying) {
                                    targetSpawnTimer += 16; // 약 60fps 기준
                                    if (targetSpawnTimer >= targetSpawnInterval) {
                                        spawnTarget();
                                        targetSpawnTimer = 0;
                                    }
                                    // 실시간 난이도 조절 체크
                                    checkRealtimeDifficultyAdjustment();
                                }
                            } catch (error) {
                                console.error('MediaPipe 처리 오류:', error);
                            }
                        }
                    },
                    width: cameraWidth,
                    height: cameraHeight,
                });
                
                await camera.start();
                removeElement('loading');
                console.log('카메라 시작 완료!');
                
            } catch (error) {
                console.error('카메라 시작 실패:', error);
                removeElement('loading');
                let errorMsg = '카메라 오류: ';
                if (error.name === 'NotAllowedError') errorMsg = '카메라 권한이 거부되었습니다. 브라우저 주소창의 카메라 아이콘을 클릭하여 권한을 허용해주세요.';
                else if (error.name === 'NotFoundError') errorMsg = '카메라를 찾을 수 없습니다. 카메라가 연결되어 있는지 확인해주세요.';
                else if (error.name === 'NotReadableError') errorMsg = '카메라가 다른 프로그램에서 사용 중입니다.';
                else errorMsg = error.message || '알 수 없는 오류가 발생했습니다.';
                showError(errorMsg);
            }
        }
        
        // 타겟 생성 함수
        function spawnTarget() {
            let x, y, type;
            const spawnRadius = levelSettings?.targetRadius || 80;
            const margin = getTargetSafeMargin(spawnRadius);
            
            // 첫 게임인지 확인
            const isFirst = isFirstGame();
            
            if (isFirst) {
                // 첫 게임: 하드코딩된 시퀀스 사용
                type = targetSequence[currentTargetIndex];
                
                // 각 타입별로 영역을 정의하고 그 영역 내에서 랜덤하게 위치 생성
                if (type === 'right_shoulder_down') {
                    // 오른쪽 영역 하단: x는 오른쪽 1/3, y는 하단 1/3
                    x = canvas.width * (0.15 + Math.random() * 0.25); // 15%~40%
                    y = canvas.height * (0.55 + Math.random() * 0.3); // 55%~85%
                } else if (type === 'left_shoulder_down') {
                    // 왼쪽 영역 하단: x는 왼쪽 1/3, y는 하단 1/3
                    x = canvas.width * (0.6 + Math.random() * 0.25); // 60%~85%
                    y = canvas.height * (0.55 + Math.random() * 0.3); // 55%~85%
                } else if (type === 'left_middle_end') {
                    // 왼쪽 영역 중앙: x는 왼쪽 끝, y는 중앙
                    x = canvas.width * (0.65 + Math.random() * 0.3); // 65%~95%
                    y = canvas.height * (0.35 + Math.random() * 0.3); // 35%~65%
                } else if (type === 'left_up') {
                    // 왼쪽 영역 상단: x는 왼쪽 1/3, y는 상단 1/3
                    x = canvas.width * (0.55 + Math.random() * 0.35); // 55%~90%
                    y = canvas.height * (0.05 + Math.random() * 0.35); // 5%~40%
                } else if (type === 'right_up') {
                    // 오른쪽 영역 상단: x는 오른쪽 1/3, y는 상단 1/3
                    x = canvas.width * (0.1 + Math.random() * 0.35); // 10%~45%
                    y = canvas.height * (0.05 + Math.random() * 0.35); // 5%~40%
                } else if (type === 'left_end_middle') {
                    // 왼쪽 끝 중앙: x는 왼쪽 끝, y는 중앙
                    x = canvas.width * (0.6 + Math.random() * 0.3); // 60%~90%
                    y = canvas.height * (0.35 + Math.random() * 0.3); // 35%~65%
                } else if (type === 'A_left') {
                    // 중앙~오른쪽 하단 영역: 랜덤
                    x = canvas.width * (0.45 + Math.random() * 0.4); // 45%~85%
                    y = canvas.height * (0.7 + Math.random() * 0.25); // 70%~95%
                } else if (type === 'A_right') {
                    // 중앙~왼쪽 하단 영역: 랜덤
                    x = canvas.width * (0.15 + Math.random() * 0.4); // 15%~55%
                    y = canvas.height * (0.7 + Math.random() * 0.25); // 70%~95%
                }
                
                // 화면 경계 체크 및 조정
                x = Math.max(margin, Math.min(canvas.width - margin, x));
                y = Math.max(margin, Math.min(canvas.height - margin, y));
                
                // 다음 타겟 인덱스로 이동
                currentTargetIndex = (currentTargetIndex + 1) % targetSequence.length;
            } else {
                // 두 번째 게임부터: 히트맵 기반 타겟 생성
                const heatmapTarget = generateTargetFromHeatmap();
                x = heatmapTarget.x;
                y = heatmapTarget.y;
                type = heatmapTarget.type;
            }
            
            // AI 기반 위치 조절 (첫 게임에서만 사용)
            if (isFirst) {
                const adjusted = adjustTargetPosition(x, y);
                x = adjusted.x;
                y = adjusted.y;
            }
            
            const target = new Target(x, y, type, spawnRadius);
            clampTargetToCanvas(target, margin);
            target.spawnTime = Date.now(); // 생성 시간 기록
            targets.push(target);
        
            totalTargetsSpawned++; // << 추가
        }
        
        // 타겟 업데이트 및 그리기
        function updateAndDrawTargets() {
            for (let i = targets.length - 1; i >= 0; i--) {
                const target = targets[i];
                target.update();
                target.draw(ctx);
                
                // 타겟이 생존 시간을 초과했거나 완전히 투명해지면 제거
                const currentTime = Date.now();
                const elapsedTime = currentTime - target.createdTime;
                if (elapsedTime >= target.lifeTime || target.alpha <= 0) {
                    // 놓친 타겟 - 실패로 기록
                    const zoneIdx = getZoneIndex(target.x, target.y);
                    zoneStats.fail[zoneIdx]++;
                    recordPerformance(false); // 실시간 난이도 조절용 실패 기록
                    targets.splice(i, 1);
                }
            }
        }
        
        // 손 터치 감지
        function checkHandTouch(handLandmarks, handColor) {
            if (!isPlaying || targets.length === 0) return;
            
            // 손바닥 중심점 계산 (더 정확한 손 위치)
            const wrist = handLandmarks[0]; // 손목
            const middleBase = handLandmarks[9]; // 중지 기저부
            const ringBase = handLandmarks[13]; // 약지 기저부
            const pinkyBase = handLandmarks[17]; // 소지 기저부
            const indexTip = handLandmarks[8]; // 검지 끝
            
            // 3.js 방식으로 간단하게 손 위치 계산 (검지 끝 사용)
            let handX = indexTip.x * canvas.width;
            let handY = indexTip.y * canvas.height; 
            
            // 디버깅: 손 위치와 타겟 위치 출력
            if (targets.length > 0) {
                const distance = Math.sqrt((targets[0].x - handX) ** 2 + (targets[0].y - handY) ** 2);
                console.log('손 위치:', handX, handY, '손 색깔:', handColor);
                console.log('타겟 위치:', targets[0].x, targets[0].y, '타겟 타입:', targets[0].type);
                console.log('거리:', distance, '반지름:', targets[0].radius);
                console.log('충돌 여부:', distance < targets[0].radius);
            }
            
            for (let i = targets.length - 1; i >= 0; i--) {
                const target = targets[i];
                if (target.isClicked(handX, handY)) {
                    // 손 색깔과 타겟 색깔 매칭 확인
                    const canTouch = canHandTouchTarget(handColor, target.type);
                    console.log('충돌 감지! 손 색깔:', handColor, '타겟 타입:', target.type, '매칭 가능:', canTouch);
                    
                    if (canTouch) {
                        // 점수 계산 (타이밍에 따라)
                        let points = 0;
                        if (target.perfectTiming) {
                            points = 10; // 완벽한 타이밍
                        } else {
                            points = 5; // 보통 타이밍
                        }
                        successfulTouches++; // << 이 코드 추가!
                        touchTimestamps.push(Date.now()); // << 추가: 터치 성공 시간 기록
                        
                        // 타겟 위치 AI 데이터 수집
                        const zoneIdx = getZoneIndex(target.x, target.y);
                        zoneStats.success[zoneIdx]++;

                        const handSide = (handColor === "#ff4444") ? "right" : "left";
                        const userId = getCurrentUserId();
                        bumpZone(userId, handSide, zoneIdx, 1)
                            .then(() => console.log("✅ bumpZone 저장 성공", handSide, zoneIdx))
                            .catch((err) => console.log("❌ bumpZone 저장 실패", err));
                        if (target.spawnTime) {
                            zoneStats.reactionTime[zoneIdx].push(Date.now() - target.spawnTime);
                        }
                        // 손별 통계
                        if (handColor === "#ff4444") handStats.right.success++;
                        else if (handColor === "#4444ff") handStats.left.success++;
                        
                        // 실시간 난이도 조절용 성공 기록
                        recordPerformance(true);
        
                    
                        
                        score += points;
                        scoreText.textContent = "점수: " + score;
                        
                        // 타겟 제거
                        targets.splice(i, 1);
                        break;
                    }
                    // 매칭되지 않으면 터치 무시
                }
            }
        }
        
        // 손 색깔과 타겟 타입 매칭 확인
        function canHandTouchTarget(handColor, targetType) {
            // 빨간 손 (#ff4444)은 빨간 타겟만 터치 가능
            if (handColor === "#ff4444") {
                return targetType === 'right_shoulder_down' || targetType === 'right_up' || targetType === 'left_middle_end' || targetType === 'left_end_middle' || targetType === 'A_right';
            }
            // 파란 손 (#4444ff)은 파란 타겟만 터치 가능
            else if (handColor === "#4444ff") {
                return targetType === 'left_shoulder_down' || targetType === 'left_up' || targetType === 'A_left';
            }
            // 기본 색깔은 모든 타겟 터치 가능 (기존 동작 유지)
            return true;
        }
        
        const MP_OFFSET_PX = 50;  // 원하는 값으로 조절
        
        // 이벤트 리스너 설정
        function setupEventListeners() {
            // Hands 결과 처리
            hands.onResults((results) => {
                // 변환 전에 캔버스 클리어
                ctx.clearRect(0, 0, canvas.width, canvas.height);
        
        ctx.save();
        ctx.scale(-1, 1);
        ctx.translate(-canvas.width, 0);
        // ctx.translate(100, 0); // 이중 오프셋 제거
        
        // 타겟 업데이트 및 그리기
        if (isPlaying) {
            updateAndDrawTargets();
        }
        
        // 손 기능 분석 통계 추적 (게임 중일 때만)
        if (isPlaying && results.multiHandLandmarks) {
            for (let i = 0; i < results.multiHandLandmarks.length; i++) {
                const landmarks = results.multiHandLandmarks[i];
                if (!landmarks || landmarks.length < 21) continue;
                
                // 손 구분
                let isRightHand = false;
                if (results.multiHandedness && results.multiHandedness[i]) {
                    const handedness = results.multiHandedness[i].label;
                    isRightHand = (handedness === "Right");
                } else {
                    isRightHand = (i === 0);
                }
                
                const handStats = isRightHand ? handFunctionStats.right : handFunctionStats.left;
                
                // 손목 위치 (Y 좌표 - 낮을수록 위로 올라간 것)
                const wrist = landmarks[0];
                const wristY = wrist.y;
                
                // 손가락 확장 거리 계산
                const fingerExtension = calculateFingerExtension(landmarks);
                
                // 통계 업데이트
                handStats.frames++;
                handStats.heightSum += wristY;
                handStats.extensionSum += fingerExtension;
                
                // 최대/최소 높이 업데이트
                if (wristY < handStats.minHeight) handStats.minHeight = wristY;
                if (wristY > handStats.maxHeight) handStats.maxHeight = wristY;
                
                // 최대 손가락 확장 거리 업데이트
                if (fingerExtension > handStats.maxFingerExtension) {
                    handStats.maxFingerExtension = fingerExtension;
                }
            }
        }

        if (results.multiHandLandmarks) {
            // 미디어파이프 시각화만 왼쪽으로 밀려 보이게 하는 오프셋(px)
            const MP_OFFSET_PX = 0; // ← 필요하면 40~160 등으로 조절
        
            for (let i = 0; i < results.multiHandLandmarks.length; i++) {
                const landmarks = results.multiHandLandmarks[i];
                const handedness = results.multiHandedness[i];
        
                // 손 구분에 따른 색깔 설정
                let handColor = "#00fff2"; // 기본 색깔
                if (handedness && handedness.label) {
                    if (handedness.label === "Left") {
                        handColor = "#ff4444"; // 왼손은 빨간색
                    } else if (handedness.label === "Right") {
                        handColor = "#4444ff"; // 오른손은 파란색
                    }
                }
        
                // === 시각화만 이동 (판정에는 영향 없음) ===
                ctx.save();
                ctx.translate(MP_OFFSET_PX, 0); // 거울모드에서 +x는 화면의 "왼쪽"으로 이동
                drawConnectors(ctx, landmarks, HAND_CONNECTIONS, { color: handColor, lineWidth: 2 });
                drawLandmarks(ctx, landmarks, { color: handColor, radius: 3 });
                ctx.restore();
        
                // 손 터치 감지 (원본 좌표 사용 → 이동 영향 없음)
                checkHandTouch(landmarks, handColor);
            }
        }
        
        ctx.restore();
        
            });
        }
        
        // 가이드 및 게임 시작 시스템 (즉시 실행)
        function initializeUI() {
            const startScreen = document.getElementById("startScreen");
            const guideScreen = document.getElementById("guideScreen");
            const showGuideBtn = document.getElementById("showGuideBtn");
            const startGameBtn = document.getElementById("startGameBtn");
        
            // 초기 화면 설정
            if (startScreen) startScreen.style.display = 'flex';
            if (guideScreen) guideScreen.style.display = 'none';
            
            // 게임 모드 선택 이벤트 리스너
            const modeCards = document.querySelectorAll('.mode-card');
            modeCards.forEach(card => {
                card.addEventListener('click', function() {
                    // 모든 카드에서 selected 클래스 제거
                    modeCards.forEach(c => c.classList.remove('selected'));
                    // 클릭한 카드에 selected 클래스 추가
                    this.classList.add('selected');
                    // 모드 저장
                    const mode = this.getAttribute('data-mode');
                    currentGameMode = mode;
                    localStorage.setItem('target_rhythm_game_mode', mode);
                    console.log(`✅ 게임 모드 선택: ${mode}`);
                });
            });
            
            // 저장된 모드로 초기 선택
            const savedMode = localStorage.getItem('target_rhythm_game_mode') || 'weak';
            currentGameMode = savedMode;
            const savedModeCard = document.querySelector(`.mode-card[data-mode="${savedMode}"]`);
            if (savedModeCard) {
                savedModeCard.classList.add('selected');
            }
        
            // 가이드 화면 표시 버튼
            if (showGuideBtn) {
                showGuideBtn.onclick = () => {
                    startScreen.style.display = 'none';
                    guideScreen.style.display = 'flex';
                    // 가이드 화면 등장 애니메이션
                    guideScreen.style.opacity = '0';
                    setTimeout(() => {
                        guideScreen.style.opacity = '1';
                    }, 100);
                };
            }
        
            // 게임 시작 버튼
            if (startGameBtn) {
                startGameBtn.onclick = () => {
                    guideScreen.style.opacity = '0';
                    setTimeout(() => {
                        guideScreen.style.display = 'none';
                        startGame();
                    }, 500);
                };
            }
        }
        
        // DOM이 준비되면 UI 초기화
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', initializeUI);
        } else {
            initializeUI(); // 이미 로드된 경우 즉시 실행
        }
        
        retryBtn.addEventListener('click', () => {
            startScreen.style.display = "flex";
            retryBtn.style.display = "none";
            
            // 게임선택 버튼 제거
            const gameSelectBtn = document.querySelector('button[onclick*="fotal.html"]');
            if (gameSelectBtn) gameSelectBtn.remove();
        });
        
        rankingBtn.addEventListener('click', () => {
            rankEl.classList.toggle('show');
        });
        
        // 가이드 표시 여부 확인
        function checkShouldShowGuide() {
            const today = new Date().toDateString(); // 오늘 날짜 문자열
            const dontShowToday = localStorage.getItem('dontShowGuideToday_knee');
            const lastDontShowDate = localStorage.getItem('lastDontShowDate_knee');
            
            console.log('가이드 체크:', { today, dontShowToday, lastDontShowDate }); // 디버깅
            
            // 오늘 날짜와 저장된 날짜가 같고, 보지 않기가 체크되어 있으면 false
            if (dontShowToday === 'true' && lastDontShowDate === today) {
                console.log('오늘 하루 가이드 보지 않기 설정으로 가이드 숨김');
                return false;
            }
            
            // 날짜가 바뀌었으면 설정 초기화
            if (lastDontShowDate !== today) {
                localStorage.removeItem('dontShowGuideToday_knee');
                localStorage.removeItem('lastDontShowDate_knee');
                console.log('날짜가 바뀌어 가이드 설정 초기화');
            }
            
            console.log('가이드를 표시합니다');
            return true;
        }
        
        // 가이드 화면 보여주기
        function showGuide() {
            const guideScreen = document.getElementById("guideScreen");
            if (guideScreen) {
                guideScreen.style.display = "flex";
                setTimeout(() => {
                    guideScreen.style.opacity = "1";
                }, 10);
                
                // 가이드에 "오늘 하루 보지 않기" 체크박스 추가
                addDontShowTodayOption();
            }
        }
        
        // 가이드 화면 숨기기
        function hideGuide() {
            const guideScreen = document.getElementById("guideScreen");
            if (guideScreen) {
                guideScreen.style.opacity = "0";
                setTimeout(() => {
                    guideScreen.style.display = "none";
                }, 500);
            }
        }
        
        // "오늘 하루 보지 않기" 옵션 추가
        function addDontShowTodayOption() {
            // 이미 추가되어 있으면 중복 방지
            if (document.getElementById('dontShowTodayContainer_knee')) {
                return;
            }
            
            const dontShowContainer = document.createElement('div');
            dontShowContainer.id = 'dontShowTodayContainer_knee';
            dontShowContainer.style.cssText = `
                margin-top: 20px;
                display: flex;
                align-items: center;
                justify-content: center;
                gap: 10px;
                color: #00fff2;
                font-size: 16px;
            `;
            
            const checkbox = document.createElement('input');
            checkbox.type = 'checkbox';
            checkbox.id = 'dontShowTodayCheckbox_knee';
            checkbox.style.cssText = `
                width: 18px;
                height: 18px;
                cursor: pointer;
                accent-color: #00fff2;
            `;
            
            const label = document.createElement('label');
            label.htmlFor = 'dontShowTodayCheckbox_knee';
            label.textContent = '오늘 하루 가이드 보지 않기';
            label.style.cssText = `
                cursor: pointer;
                user-select: none;
            `;
            
            // 체크박스 이벤트
            checkbox.addEventListener('change', function() {
                const today = new Date().toDateString();
                if (this.checked) {
                    localStorage.setItem('dontShowGuideToday_knee', 'true');
                    localStorage.setItem('lastDontShowDate_knee', today);
                } else {
                    localStorage.removeItem('dontShowGuideToday_knee');
                    localStorage.removeItem('lastDontShowDate_knee');
                }
            });
            
            dontShowContainer.appendChild(checkbox);
            dontShowContainer.appendChild(label);
            
            // 시작 버튼 앞에 추가
            const startButton = document.getElementById('startGameBtn');
            if (startButton && startButton.parentNode) {
                startButton.parentNode.insertBefore(dontShowContainer, startButton);
            }
        }
        
        // 게임 시작 버튼 이벤트 리스너 설정
        document.addEventListener('DOMContentLoaded', function() {
            const showGuideBtn = document.getElementById("showGuideBtn");
            const startGameBtn = document.getElementById("startGameBtn");
            
            // 메인 시작 버튼
            if (showGuideBtn) {
                showGuideBtn.onclick = () => {
                    try {
                        // 가이드 표시 여부 체크
                        const shouldShowGuide = checkShouldShowGuide();
                        if (shouldShowGuide) {
                            // 가이드 화면 표시
                            showGuide();
                        } else {
                            // 가이드 없이 바로 게임 시작
                            startGame();
                        }
                    } catch (error) {
                        console.error("게임 시작 오류:", error);
                        // 오류 시 바로 게임 시작
                        startGame();
                    }
                };
            }
            
            // 가이드에서 게임 시작 버튼
            if (startGameBtn) {
                startGameBtn.onclick = () => {
                    hideGuide();
                    // 가이드에서 게임 시작 버튼을 눌렀을 때 바로 게임 시작
                    startGame();
                };
            }
        });
        
        // 초기화
        showRanking();
        
        // 3.js처럼 즉시 카메라 시작
        console.log('카메라 즉시 시작 중...');
        startCamera();
        
        