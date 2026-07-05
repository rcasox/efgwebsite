        // DOM 요소들
        const video = document.getElementById("video");
        const canvas = document.getElementById("canvas");
        const ctx = canvas.getContext("2d");
        
        const scoreText = document.getElementById("score");
        const timerText = document.getElementById("timer");
        const gamePauseBtn = document.getElementById("gamePauseBtn");
        const startScreen = document.getElementById("startScreen");
        const gameWrapper = document.querySelector(".game-wrapper");
        const introCloseBtn = document.getElementById("introCloseBtn");
        const startBtn = document.getElementById("startBtn");
        const retryBtn = document.getElementById("retryBtn");

        const TARGET_IMG_RED = new Image();
        TARGET_IMG_RED.src = '../FEGhtml/image/' + encodeURIComponent('타겟 빨강.png');
        const TARGET_IMG_BLUE = new Image();
        TARGET_IMG_BLUE.src = '../FEGhtml/image/' + encodeURIComponent('타겟 파랑.png');

        const RED_TARGET_TYPES = new Set([
            'right_shoulder_down',
            'left_middle_end',
            'right_up',
            'left_end_middle',
            'A_right',
        ]);
        const BLUE_TARGET_TYPES = new Set([
            'left_shoulder_down',
            'left_up',
            'A_left',
        ]);

        function getTargetSprite(type) {
            if (RED_TARGET_TYPES.has(type)) return TARGET_IMG_RED;
            if (BLUE_TARGET_TYPES.has(type)) return TARGET_IMG_BLUE;
            return TARGET_IMG_BLUE;
        }

        function isTargetSpriteReady(img) {
            return img && img.complete && img.naturalWidth > 0;
        }

        function setIntroActive(active) {
            if (gameWrapper) {
                gameWrapper.classList.toggle("intro-active", !!active);
            }
        }

        function setGuideActive(active) {
            if (gameWrapper) {
                gameWrapper.classList.toggle("guide-active", !!active);
            }
        }

        function openGuideScreen() {
            const startScreenEl = document.getElementById("startScreen");
            const guideScreenEl = document.getElementById("guideScreen");
            if (startScreenEl) startScreenEl.style.display = "none";
            setIntroActive(false);
            if (!guideScreenEl) return;
            guideScreenEl.style.display = "flex";
            setGuideActive(true);
            guideScreenEl.style.opacity = "0";
            setTimeout(() => {
                guideScreenEl.style.opacity = "1";
            }, 50);
        }

        function closeGuideToIntro() {
            const guideScreenEl = document.getElementById("guideScreen");
            const startScreenEl = document.getElementById("startScreen");
            if (guideScreenEl) {
                guideScreenEl.style.opacity = "0";
                setTimeout(() => {
                    guideScreenEl.style.display = "none";
                    setGuideActive(false);
                }, 300);
            }
            if (startScreenEl) {
                startScreenEl.style.display = "flex";
                setIntroActive(true);
            }
        }

        let countdownActive = false;

        function runStartCountdown() {
            return new Promise((resolve) => {
                const overlay = document.getElementById("gameCountdown");
                const numberEl = document.getElementById("countdownNumber");
                if (!overlay || !numberEl) {
                    resolve();
                    return;
                }

                countdownActive = true;
                overlay.style.display = "flex";
                overlay.setAttribute("aria-hidden", "false");

                const sequence = [3, 2, 1];
                let step = 0;

                const tick = () => {
                    if (step >= sequence.length) {
                        overlay.style.display = "none";
                        overlay.setAttribute("aria-hidden", "true");
                        countdownActive = false;
                        resolve();
                        return;
                    }
                    numberEl.textContent = String(sequence[step]);
                    numberEl.style.animation = "none";
                    void numberEl.offsetWidth;
                    numberEl.style.animation = "";
                    step += 1;
                    setTimeout(tick, 1000);
                };

                tick();
            });
        }

        async function beginGameWithCountdown() {
            if (countdownActive || isPlaying) return;

            const guideScreenEl = document.getElementById("guideScreen");
            const guideVisible = guideScreenEl && guideScreenEl.style.display !== "none";
            if (guideVisible) {
                hideGuide();
                await new Promise((r) => setTimeout(r, 360));
            }

            await runStartCountdown();
            await startGame();
        }
        const bgm = document.getElementById('bgm');
        if (bgm) {
            bgm.volume = 0.5; // 원하면 0~1로 조절
            bgm.muted = true; // 초기에는 음소거 상태
        }
        
        /** 한 판 제한 시간(초) */
        const GAME_DURATION_SEC = 20;

        // 게임 상태 변수
        let score = 0;
        let timeLeft = GAME_DURATION_SEC;
        let isPlaying = false;
        let isPaused = false;

        function formatHudScore(value) {
            return Number(value || 0).toLocaleString("ko-KR");
        }

        function formatHudTime(seconds) {
            const sec = Math.max(0, Math.floor(seconds || 0));
            const m = Math.floor(sec / 60);
            const s = sec % 60;
            return `${m}:${String(s).padStart(2, "0")}`;
        }

        function updateHud() {
            if (scoreText) scoreText.textContent = formatHudScore(score);
            if (timerText) timerText.textContent = formatHudTime(timeLeft);
        }

        function setGamePlayingUi(active) {
            if (gameWrapper) {
                gameWrapper.classList.toggle("game-playing", !!active);
            }
        }

        const pauseScreen = document.getElementById("pauseScreen");
        const pauseResumeBtn = document.getElementById("pauseResumeBtn");
        const pauseExitBtn = document.getElementById("pauseExitBtn");

        function setPaused(paused) {
            isPaused = !!paused;
            if (gamePauseBtn) {
                gamePauseBtn.classList.toggle("is-paused", isPaused);
                gamePauseBtn.setAttribute("aria-label", isPaused ? "재개" : "일시정지");
            }
            if (bgm) {
                if (isPaused) {
                    try { bgm.pause(); } catch (_) {}
                } else if (isPlaying) {
                    try { bgm.play().catch(() => {}); } catch (_) {}
                }
            }
        }

        function showPauseScreen() {
            if (!pauseScreen) return;
            pauseScreen.style.display = "flex";
            pauseScreen.setAttribute("aria-hidden", "false");
            if (gameWrapper) gameWrapper.classList.add("pause-active");
        }

        function hidePauseScreen() {
            if (!pauseScreen) return;
            pauseScreen.style.display = "none";
            pauseScreen.setAttribute("aria-hidden", "true");
            if (gameWrapper) gameWrapper.classList.remove("pause-active");
        }

        function openPauseOverlay() {
            if (!isPlaying || countdownActive) return;
            setPaused(true);
            showPauseScreen();
        }

        function closePauseOverlay() {
            hidePauseScreen();
            setPaused(false);
        }

        function exitGameFromPause() {
            clearInterval(gameTimer);
            isPlaying = false;
            hidePauseScreen();
            setPaused(false);
            setGamePlayingUi(false);
            if (bgm) {
                try {
                    bgm.pause();
                    bgm.muted = true;
                } catch (_) {}
            }
            if (window.history.length > 1) {
                window.history.back();
            } else {
                window.location.href = "../FEGhtml/fotal.html";
            }
        }

        if (gamePauseBtn) {
            gamePauseBtn.addEventListener("click", () => {
                if (!isPlaying) return;
                if (isPaused) {
                    closePauseOverlay();
                } else {
                    openPauseOverlay();
                }
            });
        }

        if (pauseResumeBtn) {
            pauseResumeBtn.addEventListener("click", () => closePauseOverlay());
        }

        if (pauseExitBtn) {
            pauseExitBtn.addEventListener("click", () => exitGameFromPause());
        }
        let gameStartTime = null; // 게임 시작 시간
        let gameTimer;
        let touchTimestamps = []; // << 추가
        let totalTargetsSpawned = 0; // << 추가
        let successfulTouches = 0;   // << 추가
        
        // ===== AI 난이도 시스템 제거됨: 외부 AI 서버 미사용, 고정 레벨 로직만 사용 =====
        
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
                timeLimit: GAME_DURATION_SEC,
                targetSpawnInterval: Math.round(900 - t * 400), // 900ms(레벨1) ~ 500ms(레벨10)
                targetRadius: Math.round(80 - t * 30),        // 80(레벨1) ~ 50(레벨10)
                scoreMultiplier: 1 + t * 1                    // 1배(레벨1) ~ 2배(레벨10)
            };
        }
        
        // URL/AI/난이도 설정과 무관하게 고정 레벨 사용
        const urlParams = new URLSearchParams(window.location.search);
        let currentLevel = 5; // 고정 난이도 레벨 (원하면 여기 값만 바꾸면 됨)
        
        let levelSettings = getLevelSettings(currentLevel);
        console.log(`현재 레벨: ${currentLevel}`, levelSettings);
        
        // 실시간 난이도/휴식 권유/게임 선택 관련 로직 제거됨
        // (에러 방지를 위해 더미 함수만 유지)
        function recordPerformance(success) {}
        function checkRealtimeDifficultyAdjustment() {}
        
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

        /**
         * MediaPipe 정규화 좌표(0~1, 비디오 프레임 기준)를 캔버스 픽셀 좌표로 변환.
         * 비디오가 object-fit: cover로 캔버스를 채울 때 잘리는 영역을 반영해 어긋남 방지.
         * 모바일/가로모드 모두 반응형으로 정확한 위치 보장.
         */
        function videoToCanvasCoord(normX, normY) {
            const vw = video.videoWidth || 0;
            const vh = video.videoHeight || 0;
            const cw = canvas.width || 1;
            const ch = canvas.height || 1;
            if (!vw || !vh) {
                return { x: normX * cw, y: normY * ch };
            }
            const scale = Math.max(cw / vw, ch / vh);
            const scaledW = vw * scale;
            const scaledH = vh * scale;
            const offsetX = (scaledW - cw) / 2;
            const offsetY = (scaledH - ch) / 2;
            const canvasX = normX * scaledW - offsetX;
            const canvasY = normY * scaledH - offsetY;
            return { x: canvasX, y: canvasY };
        }

        /** 랜드마크 배열 전체를 캔버스 좌표계(0~1)로 변환 (drawLandmarks/drawConnectors용) */
        function landmarksToCanvasNorm(landmarks) {
            if (!landmarks || landmarks.length === 0) return landmarks;
            const cw = canvas.width || 1;
            const ch = canvas.height || 1;
            return landmarks.map((lm) => {
                const p = videoToCanvasCoord(lm.x, lm.y);
                return { ...lm, x: p.x / cw, y: p.y / ch };
            });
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

                const pulseRadius = this.radius + this.pulseSize;
                const sprite = getTargetSprite(this.type);
                const isRed = RED_TARGET_TYPES.has(this.type);
                const guideColor = isRed ? 'rgba(255, 68, 68, 0.35)' : 'rgba(68, 68, 255, 0.35)';

                const currentTime = Date.now();
                const elapsedTime = currentTime - this.createdTime;
                const remainingTime = this.lifeTime - elapsedTime;
                const timeRatio = Math.max(0, remainingTime / this.lifeTime);

                const guideRadius = pulseRadius + 20 + (1 - timeRatio) * 30;
                ctx.beginPath();
                ctx.arc(this.x, this.y, guideRadius, 0, Math.PI * 2);
                ctx.strokeStyle = guideColor;
                ctx.lineWidth = 3;
                ctx.stroke();

                const drawSize = pulseRadius * 2;
                ctx.globalAlpha = this.alpha;

                if (isTargetSpriteReady(sprite)) {
                    ctx.drawImage(
                        sprite,
                        this.x - drawSize / 2,
                        this.y - drawSize / 2,
                        drawSize,
                        drawSize
                    );
                } else {
                    ctx.beginPath();
                    ctx.arc(this.x, this.y, this.radius, 0, Math.PI * 2);
                    ctx.fillStyle = `rgba(255, 255, 255, ${this.alpha})`;
                    ctx.fill();
                    ctx.strokeStyle = isRed ? '#ff4444' : '#4444ff';
                    ctx.lineWidth = 4;
                    ctx.stroke();
                }

                ctx.globalAlpha = 1;

                if (remainingTime <= 300 && remainingTime > 0) {
                    ctx.save();
                    ctx.scale(-1, 1);
                    ctx.fillStyle = `rgba(255, 255, 255, ${this.alpha})`;
                    ctx.font = 'bold 16px Arial';
                    ctx.textAlign = 'center';
                    ctx.textBaseline = 'middle';
                    const timeText = Math.ceil(remainingTime / 100) / 10 + 's';
                    ctx.fillText(timeText, -this.x, this.y - this.radius - 20);
                    ctx.restore();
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
            timeLeft = levelSettings.timeLimit;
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
            
            setPaused(false);
            updateHud();
            startScreen.style.display = "none";
            setGamePlayingUi(true);
            setIntroActive(false);
            setGuideActive(false);
            const guideScreenEl = document.getElementById("guideScreen");
            if (guideScreenEl) guideScreenEl.style.display = "none";
            retryBtn.style.display = "none";
            
            // 이전 타이머 제거
            if (gameTimer) clearInterval(gameTimer);
            
            updateHud();

            // 게임 타이머
            gameTimer = setInterval(() => {
                if (isPaused) return;
                timeLeft--;
                updateHud();
                
                if (timeLeft <= 0) {
                    endGame();
                }
            }, 1000);
        }

        /**
         * Flutter 앱(WebView / iframe) 연동 — _mobilityFromGame 저장용 고정 스키마.
         * 키 5개·모두 number·전송은 반드시 JSON.stringify 문자열.
         */
        function buildEfgGameMetricsPayload() {
            const rtMs = [];
            for (let i = 0; i < zoneStats.reactionTime.length; i++) {
                const arr = zoneStats.reactionTime[i];
                for (let j = 0; j < arr.length; j++) rtMs.push(arr[j]);
            }

            let reactionTimeAvg = 0;
            let reactionTimeStd = 0;
            if (rtMs.length > 0) {
                const mean = rtMs.reduce((a, b) => a + b, 0) / rtMs.length;
                const variance = rtMs.reduce((s, x) => s + (x - mean) ** 2, 0) / rtMs.length;
                reactionTimeAvg = mean / 1000;
                reactionTimeStd = Math.sqrt(variance) / 1000;
            } else if (touchTimestamps.length > 1) {
                const gaps = [];
                for (let i = 1; i < touchTimestamps.length; i++) {
                    gaps.push(touchTimestamps[i] - touchTimestamps[i - 1]);
                }
                const mean = gaps.reduce((a, b) => a + b, 0) / gaps.length;
                const variance = gaps.reduce((s, x) => s + (x - mean) ** 2, 0) / gaps.length;
                reactionTimeAvg = mean / 1000;
                reactionTimeStd = Math.sqrt(variance) / 1000;
            }

            const accuracy = totalTargetsSpawned > 0
                ? successfulTouches / totalTargetsSpawned
                : 0;

            const leftSucc = handStats.left ? handStats.left.success : 0;
            const rightSucc = handStats.right ? handStats.right.success : 0;
            const totalSucc = leftSucc + rightSucc;
            const lrDiff = totalSucc > 0
                ? Math.abs(leftSucc - rightSucc) / totalSucc
                : 0;

            let fatigueDelta = 0;
            if (touchTimestamps.length >= 4) {
                const intervals = [];
                for (let i = 1; i < touchTimestamps.length; i++) {
                    intervals.push(touchTimestamps[i] - touchTimestamps[i - 1]);
                }
                const mid = Math.floor(intervals.length / 2);
                const firstPart = intervals.slice(0, mid);
                const secondPart = intervals.slice(mid);
                const avg1 = firstPart.reduce((a, b) => a + b, 0) / firstPart.length;
                const avg2 = secondPart.reduce((a, b) => a + b, 0) / secondPart.length;
                if (avg1 > 0) {
                    let r = (avg2 - avg1) / avg1;
                    if (r < 0) r = 0;
                    if (r > 1) r = 1;
                    fatigueDelta = r;
                }
            }

            const n = (v) => {
                const x = Number(v);
                if (!Number.isFinite(x)) return 0;
                return Math.round(x * 10000) / 10000;
            };

            return {
                reactionTimeAvg: n(reactionTimeAvg),
                reactionTimeStd: n(reactionTimeStd),
                accuracy: n(Math.min(1, Math.max(0, accuracy))),
                lrDiff: n(Math.min(1, Math.max(0, lrDiff))),
                fatigueDelta: n(Math.min(1, Math.max(0, fatigueDelta)))
            };
        }

        function sendEfgGameMetrics() {
            try {
                const payload = buildEfgGameMetricsPayload();
                const s = JSON.stringify(payload);
                if (typeof EfgGameMetrics !== 'undefined' && EfgGameMetrics && typeof EfgGameMetrics.postMessage === 'function') {
                    EfgGameMetrics.postMessage(s);
                }
                if (window.parent && window.parent !== window) {
                    window.parent.postMessage(s, '*');
                }
            } catch (err) {
                console.warn('EfgGameMetrics 전송:', err);
            }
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
            hidePauseScreen();
            setPaused(false);
            setGamePlayingUi(false);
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
            
            // 플레이 시간 계산 (결과 카드에 표시용)
            const playTime = gameStartTime ? Math.round((Date.now() - gameStartTime) / 1000) : 0;
            
            // 좌우 밸런스 계산 (성공 횟수 기준)
            const leftSucc = handStats.left?.success || 0;
            const rightSucc = handStats.right?.success || 0;
            const totalSucc = leftSucc + rightSucc;
            let leftRatio = 50;
            let rightRatio = 50;
            if (totalSucc > 0) {
                leftRatio = Math.round((leftSucc / totalSucc) * 100);
                rightRatio = 100 - leftRatio;
            }

            sendEfgGameMetrics();
            
            // 토스 느낌의 결과 화면 오버레이 표시
            showResultScreen({
                score,
                accuracy,
                averageTouchTime,
                playTime,
                leftRatio,
                rightRatio
            });
        }

        function formatResultScore(value) {
            return Number(value || 0).toLocaleString('ko-KR');
        }

        function getResultHeadline(accuracy) {
            const acc = parseFloat(accuracy || 0);
            if (acc >= 90) return '아주 잘하셨어요!';
            if (acc >= 70) return '잘하셨어요!';
            if (acc >= 50) return '좋아요!';
            return '수고하셨어요!';
        }

        // 결과 화면 (2번째 디자인: 어두운 오버레이 + 큰 점수 + 코인 + 버튼 2개)
        function showResultScreen({ score, accuracy }) {
            if (retryBtn) retryBtn.style.display = 'none';

            const existing = document.getElementById('resultOverlay');
            if (existing) existing.remove();

            const bestKey = 'target_rhythm_best_score';
            const prevBest = parseInt(localStorage.getItem(bestKey) || '0', 10);
            const isNewRecord = score > prevBest;
            if (isNewRecord) localStorage.setItem(bestKey, String(score));

            const overlay = document.createElement('div');
            overlay.id = 'resultOverlay';
            overlay.className = 'result-overlay';
            overlay.style.cssText = `
                position: fixed;
                inset: 0;
                z-index: 2000;
                display: flex;
                justify-content: center;
                align-items: center;
                background: rgba(0, 0, 0, 0.78);
                backdrop-filter: blur(10px);
                -webkit-backdrop-filter: blur(10px);
                padding: 24px 20px;
                box-sizing: border-box;
            `;

            const panel = document.createElement('div');
            panel.className = 'result-panel';
            panel.style.cssText = `
                width: 100%;
                max-width: 400px;
                text-align: center;
                color: #fff;
                font-family: 'Noto Sans KR', system-ui, -apple-system, BlinkMacSystemFont, sans-serif;
            `;

            const headline = document.createElement('h2');
            headline.textContent = getResultHeadline(accuracy);
            headline.style.cssText = `
                display: block;
                width: 100%;
                margin: 0 0 28px;
                padding: 0;
                text-align: center;
                font-size: clamp(1.75rem, 5vw, 2.25rem);
                font-weight: 800;
                letter-spacing: -0.02em;
            `;

            const scoreWrap = document.createElement('div');
            scoreWrap.style.cssText = `
                position: relative;
                display: inline-block;
                margin-bottom: 36px;
                max-width: 100%;
                overflow: visible;
                padding-left: ${isNewRecord ? '48px' : '0'};
            `;

            if (isNewRecord) {
                const badge = document.createElement('div');
                badge.textContent = '신기록\n달성';
                badge.style.cssText = `
                    position: absolute;
                    left: -96px;
                    top: -52px;
                    background: #ececec;
                    color: #111;
                    font-size: 1.15rem;
                    font-weight: 800;
                    line-height: 1.3;
                    padding: 16px 22px;
                    border-radius: 16px;
                    white-space: pre-line;
                    text-align: center;
                    box-shadow: 0 6px 20px rgba(0,0,0,0.3);
                    z-index: 2;
                    min-width: 88px;
                `;
                const tail = document.createElement('span');
                tail.style.cssText = `
                    position: absolute;
                    right: 18px;
                    bottom: -8px;
                    width: 16px;
                    height: 16px;
                    background: #ececec;
                    transform: rotate(45deg);
                    border-radius: 2px;
                `;
                badge.appendChild(tail);
                scoreWrap.appendChild(badge);
            }

            const scoreEl = document.createElement('div');
            scoreEl.textContent = formatResultScore(score);
            scoreEl.style.cssText = `
                font-size: clamp(2.5rem, 10vw, 3.5rem);
                font-weight: 800;
                line-height: 1.1;
                letter-spacing: -0.03em;
                word-break: break-all;
            `;
            scoreWrap.appendChild(scoreEl);

            const coinRow = document.createElement('div');
            coinRow.style.cssText = `
                display: flex;
                justify-content: space-between;
                align-items: center;
                width: 100%;
                margin-bottom: 40px;
                font-size: 1.05rem;
                font-weight: 600;
            `;
            const coinLabel = document.createElement('span');
            coinLabel.textContent = '획득 코인';
            const coinValue = document.createElement('span');
            coinValue.textContent = formatResultScore(score);
            coinRow.appendChild(coinLabel);
            coinRow.appendChild(coinValue);

            const actions = document.createElement('div');
            actions.style.cssText = `
                display: flex;
                gap: 12px;
                width: 100%;
            `;

            const retryButton = document.createElement('button');
            retryButton.type = 'button';
            retryButton.textContent = '다시하기';
            retryButton.style.cssText = `
                flex: 1;
                min-height: 52px;
                padding: 14px 20px;
                border: none;
                border-radius: 14px;
                background: #ffffff;
                color: #111;
                font-size: 1.05rem;
                font-weight: 700;
                cursor: pointer;
                font-family: inherit;
            `;
            retryButton.onclick = () => window.location.reload();

            const exitButton = document.createElement('button');
            exitButton.type = 'button';
            exitButton.textContent = '나가기';
            exitButton.style.cssText = `
                flex: 1;
                min-height: 52px;
                padding: 14px 20px;
                border: 1px solid rgba(255, 255, 255, 0.55);
                border-radius: 14px;
                background: rgba(255, 255, 255, 0.12);
                color: #fff;
                font-size: 1.05rem;
                font-weight: 700;
                cursor: pointer;
                font-family: inherit;
            `;
            exitButton.onclick = () => {
                if (window.history.length > 1) window.history.back();
                else window.location.href = '../FEGhtml/fotal.html';
            };

            actions.appendChild(retryButton);
            actions.appendChild(exitButton);

            panel.appendChild(headline);
            panel.appendChild(scoreWrap);
            panel.appendChild(coinRow);
            panel.appendChild(actions);
            overlay.appendChild(panel);
            document.body.appendChild(overlay);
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
        // bumpZone: 히트맵/Firebase 저장 기능 비활성화 (에러 방지를 위해 더미 함수로 대체)
        async function bumpZone(userId, handType, zoneIdx, amount = 1) {
            return;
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
            
            // 버튼/결과 오버레이 컨테이너 (모바일 최적화)
            const buttonContainer = document.createElement('div');
            buttonContainer.className = 'game-end-buttons';
            buttonContainer.style.cssText = `
                position: fixed;
                inset: 0;
                display: flex;
                justify-content: center;
                align-items: center;
                z-index: 9999;
                padding: 16px;
                box-sizing: border-box;
                background: rgba(0, 0, 0, 0.7);
            `;
        
            
        
                // --- [추가] 게임 결과 표시 UI 생성 ---
                const resultContainer = document.createElement('div');
                resultContainer.style.cssText = `
                    color: #ffffff;
                    text-align: center;
                    margin-bottom: 16px;
                    font-size: clamp(0.95rem, 2.5vw, 1.1rem);
                    font-weight: 600;
                `;
                
                // 최종 점수 표시
                const finalScoreEl = document.createElement('div');
                finalScoreEl.textContent = `🏆 최종 점수: ${score}점`;
                finalScoreEl.style.cssText = `
                    font-size: clamp(1.3rem, 3.5vw, 1.6rem);
                    margin-bottom: 12px;
                    color: #00fff2;
                    font-weight: 700;
                `;
        
            
                // 평균 터치 시간 표시
                const avgTimeEl = document.createElement('p');
                avgTimeEl.textContent = `평균 터치 시간: ${avgTime}초`;
                avgTimeEl.style.cssText = `
                    margin: 4px 0;
                    font-size: clamp(0.9rem, 2.3vw, 1rem);
                `;
            
                // 정확도 표시
                const accuracyEl = document.createElement('p');
                accuracyEl.textContent = `정확도: ${acc}%`;
                accuracyEl.style.cssText = `
                    margin: 0;
                    font-size: clamp(0.9rem, 2.3vw, 1rem);
                `;
                
                // 컨테이너에 결과 요소들 추가
                
                resultContainer.appendChild(finalScoreEl);
                resultContainer.appendChild(avgTimeEl);
                resultContainer.appendChild(accuracyEl);
        
                const actionButtonContainer = document.createElement('div');
                actionButtonContainer.style.cssText = `
                    display: flex;
                    flex-direction: row;
                    gap: 16px;
                    justify-content: center;
                    width: 100%;
                    max-width: 480px;
                `;
        
            
            // 다시하기 버튼
            const retryBtnNew = document.createElement('button');
            retryBtnNew.textContent = '다시하기';
            retryBtnNew.className = 'retry-btn-new';
            retryBtnNew.style.cssText = `
                background: #2d6a4f;
                color: #ffffff;
                border: none;
                padding: 14px 22px;
                border-radius: 999px;
                font-size: clamp(0.95rem, 2.5vw, 1.05rem);
                font-weight: 600;
                cursor: pointer;
                box-shadow: 0 4px 15px rgba(0,0,0,0.25);
                transition: transform 0.15s ease, box-shadow 0.15s ease;
                min-width: 140px;
                min-height: 44px;
                -webkit-tap-highlight-color: transparent;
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
                    beginGameWithCountdown();
                }
                
                // 버튼 컨테이너 제거
                buttonContainer.remove();
            };
            
            // 게임선택 버튼
            const gameSelectBtn = document.createElement('button');
            gameSelectBtn.textContent = '게임선택';
            gameSelectBtn.className = 'game-select-btn';
            gameSelectBtn.style.cssText = `
                background: #457b9d;
                color: #ffffff;
                border: none;
                padding: 14px 22px;
                border-radius: 999px;
                font-size: clamp(0.95rem, 2.5vw, 1.05rem);
                font-weight: 600;
                cursor: pointer;
                box-shadow: 0 4px 15px rgba(0,0,0,0.25);
                transition: transform 0.15s ease, box-shadow 0.15s ease;
                min-width: 140px;
                min-height: 44px;
                -webkit-tap-highlight-color: transparent;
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
        
            // 결과 + 버튼블록을 카드 형태로 합쳐서 중앙에 배치
            const card = document.createElement('div');
            card.style.cssText = `
                width: 100%;
                max-width: 420px;
                background: rgba(0, 0, 0, 0.85);
                border-radius: 18px;
                border: 1px solid rgba(0, 255, 242, 0.25);
                padding: 20px 18px 18px;
                box-shadow: 0 10px 40px rgba(0,0,0,0.5);
                box-sizing: border-box;
                display: flex;
                flex-direction: column;
                align-items: center;
                gap: 12px;
            `;
            card.appendChild(resultContainer);
            card.appendChild(actionButtonContainer);
        
            buttonContainer.appendChild(card);
        
            // 컨테이너를 화면에 추가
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
                
                // 카메라 해상도: 캔버스 비율에 맞춰 반응형 (모바일/가로 모두 일관되게)
                const viewport = getMobileScreenSize();
                const canvasW = canvas.width || viewport.width;
                const canvasH = canvas.height || viewport.height;
                const maxW = 1280;
                const maxH = 720;
                let cameraWidth = Math.min(maxW, canvasW, viewport.width);
                let cameraHeight = Math.min(maxH, canvasH, viewport.height);
                const canvasRatio = canvasW / canvasH;
                const camRatio = cameraWidth / cameraHeight;
                if (camRatio > canvasRatio) {
                    cameraHeight = Math.round(cameraWidth / canvasRatio);
                } else {
                    cameraWidth = Math.round(cameraHeight * canvasRatio);
                }
                cameraWidth = Math.max(320, Math.min(maxW, cameraWidth));
                cameraHeight = Math.max(240, Math.min(maxH, cameraHeight));

                console.log('📷 카메라 초기화 (반응형):', {
                    canvas: `${canvasW}x${canvasH}`,
                    resolution: `${cameraWidth}x${cameraHeight}`
                });

                camera = new Camera(video, {
                    onFrame: async () => {
                        if (hands) {
                            try {
                                await hands.send({ image: video });
                                
                                // 게임 중일 때 타겟 생성 타이머 업데이트
                                if (isPlaying && !isPaused) {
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
            if (!isPlaying || isPaused || targets.length === 0) return;
            
            // 손바닥 중심점 계산 (더 정확한 손 위치)
            const wrist = handLandmarks[0]; // 손목
            const middleBase = handLandmarks[9]; // 중지 기저부
            const ringBase = handLandmarks[13]; // 약지 기저부
            const pinkyBase = handLandmarks[17]; // 소지 기저부
            const indexTip = handLandmarks[8]; // 검지 끝
            
            // 비디오(cover) → 캔버스 좌표 변환으로 모바일/가로모드 어긋남 방지
            const tip = videoToCanvasCoord(indexTip.x, indexTip.y);
            let handX = tip.x;
            let handY = tip.y; 
            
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
                        updateHud();
                        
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
        if (isPlaying && !isPaused) {
            updateAndDrawTargets();
        }
        
        // 손 기능 분석 통계 추적 (게임 중일 때만)
        if (isPlaying && !isPaused && results.multiHandLandmarks) {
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
            for (let i = 0; i < results.multiHandLandmarks.length; i++) {
                const landmarks = results.multiHandLandmarks[i];
                const handedness = results.multiHandedness[i];
                // 반응형: 비디오-캔버스 비율 차이 보정 후 그리기 (어긋남/작아짐 방지)
                const canvasNormLandmarks = landmarksToCanvasNorm(landmarks);

                // 손 구분에 따른 색깔 설정
                let handColor = "#00fff2"; // 기본 색깔
                if (handedness && handedness.label) {
                    if (handedness.label === "Left") {
                        handColor = "#ff4444"; // 왼손은 빨간색
                    } else if (handedness.label === "Right") {
                        handColor = "#4444ff"; // 오른손은 파란색
                    }
                }

                ctx.save();
                drawConnectors(ctx, canvasNormLandmarks, HAND_CONNECTIONS, { color: handColor, lineWidth: 2 });
                drawLandmarks(ctx, canvasNormLandmarks, { color: handColor, radius: 3 });
                ctx.restore();

                // 손 터치 감지 (동일한 비디오→캔버스 변환 적용된 좌표 사용)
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
            const guideCloseBtn = document.getElementById("guideCloseBtn");
        
            // 초기 화면 설정
            if (startScreen) {
                startScreen.style.display = 'flex';
                setIntroActive(true);
            }
            if (guideScreen) {
                guideScreen.style.display = 'none';
                setGuideActive(false);
            }

            if (introCloseBtn) {
                introCloseBtn.onclick = () => {
                    if (window.history.length > 1) {
                        window.history.back();
                    } else {
                        window.location.href = '../FEGhtml/fotal.html';
                    }
                };
            }

            if (guideCloseBtn) {
                guideCloseBtn.onclick = () => closeGuideToIntro();
            }
            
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
        
            // 다음 → 가이드
            if (showGuideBtn) {
                showGuideBtn.onclick = () => openGuideScreen();
            }
        
            // 시작하기 → 3·2·1 카운트 후 게임
            if (startGameBtn) {
                startGameBtn.onclick = () => beginGameWithCountdown();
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
            setIntroActive(true);
            retryBtn.style.display = "none";
            
            // 게임선택 버튼 제거
            const gameSelectBtn = document.querySelector('button[onclick*="fotal.html"]');
            if (gameSelectBtn) gameSelectBtn.remove();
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
            openGuideScreen();
        }
        
        // 가이드 화면 숨기기
        function hideGuide() {
            const guideScreen = document.getElementById("guideScreen");
            if (guideScreen) {
                guideScreen.style.opacity = "0";
                setTimeout(() => {
                    guideScreen.style.display = "none";
                    setGuideActive(false);
                }, 350);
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
                            beginGameWithCountdown();
                        }
                    } catch (error) {
                        console.error("게임 시작 오류:", error);
                        beginGameWithCountdown();
                    }
                };
            }
            
            // 가이드에서 게임 시작 버튼
            if (startGameBtn) {
                startGameBtn.onclick = () => beginGameWithCountdown();
            }
        });
        
        // 초기화
        showRanking();
        
        // 3.js처럼 즉시 카메라 시작
        console.log('카메라 즉시 시작 중...');
        startCamera();
        
        