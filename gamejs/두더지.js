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
        
        // 두더지 게임 관련 변수
        const GRID_ROWS = 3;
        const GRID_COLS = 3;
        const HOLE_SIZE = 150; // 구멍 크기
        const MOLE_SIZE = 120; // 두더지 크기
        const HOLE_SPACING = 20; // 구멍 간 간격
        const TOUCH_RADIUS = 80; // 손이 닿아야 하는 반경
        
        let moles = []; // 현재 나타난 두더지들
        let moleSpawnTimer = 0;
        let moleSpawnInterval = 1000; // 1초마다 두더지 생성 시도
        let successfulCatches = 0;
        let missedCatches = 0;
        let combo = 0; // 콤보 카운트
        let particles = []; // 파티클 효과
        let lastCatchTime = 0; // 마지막 잡은 시간 (콤보 계산용)
        
        // MediaPipe 변수
        let hands = null;
        let camera = null;
        
        // 캔버스 크기 설정 (먼저 설정)
        canvas.width = 1200;
        canvas.height = 800;
        
        // 그리드 전체 너비와 높이 계산
        const GRID_WIDTH = (GRID_COLS * HOLE_SIZE) + ((GRID_COLS - 1) * HOLE_SPACING);
        const GRID_HEIGHT = (GRID_ROWS * HOLE_SIZE) + ((GRID_ROWS - 1) * HOLE_SPACING);
        
        // 화면 정중앙에 배치 (캔버스 크기 설정 후)
        const GRID_START_X = (canvas.width - GRID_WIDTH) / 2;
        const GRID_START_Y = (canvas.height - GRID_HEIGHT) / 2;
        
        // 파티클 클래스
        class Particle {
            constructor(x, y, type = 'normal') {
                this.x = x;
                this.y = y;
                this.vx = (Math.random() - 0.5) * 8;
                this.vy = (Math.random() - 0.5) * 8 - 2;
                this.life = 1.0;
                this.decay = 0.02;
                this.size = type === 'golden' ? 8 : 5;
                this.color = type === 'golden' ? '#FFD700' : '#00fff2';
                this.type = type;
            }
            
            update() {
                this.x += this.vx;
                this.y += this.vy;
                this.vy += 0.3; // 중력
                this.life -= this.decay;
            }
            
            draw(ctx) {
                ctx.save();
                ctx.globalAlpha = this.life;
                ctx.fillStyle = this.color;
                ctx.shadowBlur = 10;
                ctx.shadowColor = this.color;
                ctx.beginPath();
                ctx.arc(this.x, this.y, this.size, 0, Math.PI * 2);
                ctx.fill();
                ctx.restore();
            }
        }
        
        // 두더지 클래스
        class Mole {
            constructor(row, col, isGolden = false) {
                this.row = row;
                this.col = col;
                this.x = GRID_START_X + col * (HOLE_SIZE + HOLE_SPACING) + HOLE_SIZE / 2;
                this.y = GRID_START_Y + row * (HOLE_SIZE + HOLE_SPACING) + HOLE_SIZE / 2;
                this.isVisible = true;
                this.isCaught = false;
                this.createdTime = Date.now();
                this.lifeTime = isGolden ? 3000 : 2000; // 골든 두더지는 더 오래
                this.popupProgress = 0; // 나타나는 애니메이션 진행도 (0~1)
                this.popupSpeed = 0.12; // 나타나는 속도 (더 부드럽게)
                this.isGolden = isGolden; // 골든 두더지 여부
                this.bobOffset = 0; // 위아래 흔들림
                this.bobSpeed = 0.05;
                this.rotation = 0; // 회전 애니메이션
            }
            
            update() {
                if (this.isCaught) return;
                
                // 나타나는 애니메이션
                if (this.popupProgress < 1) {
                    this.popupProgress = Math.min(1, this.popupProgress + this.popupSpeed);
                }
                
                // 위아래 흔들림 애니메이션
                this.bobOffset = Math.sin(Date.now() * this.bobSpeed) * 5;
                
                // 골든 두더지는 회전
                if (this.isGolden) {
                    this.rotation += 0.05;
                }
                
                // 생존 시간 체크
                const elapsed = Date.now() - this.createdTime;
                if (elapsed > this.lifeTime) {
                    this.isVisible = false;
                    missedCatches++;
                    combo = 0; // 콤보 리셋
                    playSound('miss'); // 놓친 사운드
                }
            }
            
            draw(ctx) {
                if (!this.isVisible || this.isCaught) return;
                
                const currentSize = MOLE_SIZE * this.popupProgress;
                const offsetY = HOLE_SIZE * (1 - this.popupProgress) * 0.5; // 아래에서 올라오는 효과
                const finalY = this.y - offsetY + this.bobOffset;
                
                ctx.save();
                ctx.translate(this.x, finalY);
                if (this.isGolden) {
                    ctx.rotate(this.rotation);
                }
                
                // 골든 두더지 광택 효과
                if (this.isGolden) {
                    const glowGradient = ctx.createRadialGradient(0, -currentSize * 0.3, 0, 0, 0, currentSize);
                    glowGradient.addColorStop(0, 'rgba(255, 215, 0, 0.6)');
                    glowGradient.addColorStop(0.5, 'rgba(255, 215, 0, 0.3)');
                    glowGradient.addColorStop(1, 'rgba(255, 215, 0, 0)');
                    ctx.fillStyle = glowGradient;
                    ctx.beginPath();
                    ctx.arc(0, -currentSize * 0.3, currentSize * 0.6, 0, Math.PI * 2);
                    ctx.fill();
                }
                
                // 그림자 (더 부드럽게)
                ctx.fillStyle = 'rgba(0, 0, 0, 0.4)';
                ctx.beginPath();
                ctx.ellipse(0, currentSize / 2 + 5, currentSize * 0.8, currentSize * 0.3, 0, 0, Math.PI * 2);
                ctx.fill();
                
                // 두더지 몸체 (더 세밀한 그라데이션)
                const bodyGradient = ctx.createRadialGradient(
                    0, -currentSize * 0.3, 0,
                    0, 0, currentSize
                );
                if (this.isGolden) {
                    bodyGradient.addColorStop(0, '#FFD700');
                    bodyGradient.addColorStop(0.5, '#FFA500');
                    bodyGradient.addColorStop(1, '#FF8C00');
                } else {
                    bodyGradient.addColorStop(0, '#A0522D');
                    bodyGradient.addColorStop(0.5, '#8B4513');
                    bodyGradient.addColorStop(0.8, '#654321');
                    bodyGradient.addColorStop(1, '#3D2817');
                }
                
                ctx.fillStyle = bodyGradient;
                ctx.beginPath();
                ctx.ellipse(0, 0, currentSize * 0.5, currentSize * 0.6, 0, 0, Math.PI * 2);
                ctx.fill();
                
                // 몸체 하이라이트
                ctx.fillStyle = this.isGolden ? 'rgba(255, 255, 200, 0.4)' : 'rgba(255, 255, 255, 0.2)';
                ctx.beginPath();
                ctx.ellipse(-currentSize * 0.15, -currentSize * 0.2, currentSize * 0.2, currentSize * 0.3, 0, 0, Math.PI * 2);
                ctx.fill();
                
                // 두더지 머리 (더 입체적으로)
                const headGradient = ctx.createRadialGradient(
                    0, -currentSize * 0.3, 0,
                    0, -currentSize * 0.3, currentSize * 0.4
                );
                if (this.isGolden) {
                    headGradient.addColorStop(0, '#FFE55C');
                    headGradient.addColorStop(1, '#FFD700');
                } else {
                    headGradient.addColorStop(0, '#CD853F');
                    headGradient.addColorStop(1, '#8B4513');
                }
                
                ctx.fillStyle = headGradient;
                ctx.beginPath();
                ctx.arc(0, -currentSize * 0.3, currentSize * 0.4, 0, Math.PI * 2);
                ctx.fill();
                
                // 머리 하이라이트
                ctx.fillStyle = 'rgba(255, 255, 255, 0.3)';
                ctx.beginPath();
                ctx.arc(-currentSize * 0.1, -currentSize * 0.4, currentSize * 0.15, 0, Math.PI * 2);
                ctx.fill();
                
                // 눈 (더 생동감 있게)
                ctx.fillStyle = '#fff';
                ctx.shadowBlur = 5;
                ctx.shadowColor = '#fff';
                ctx.beginPath();
                ctx.arc(-currentSize * 0.15, -currentSize * 0.4, currentSize * 0.1, 0, Math.PI * 2);
                ctx.arc(currentSize * 0.15, -currentSize * 0.4, currentSize * 0.1, 0, Math.PI * 2);
                ctx.fill();
                ctx.shadowBlur = 0;
                
                // 눈동자
                ctx.fillStyle = '#000';
                ctx.beginPath();
                ctx.arc(-currentSize * 0.15, -currentSize * 0.4, currentSize * 0.06, 0, Math.PI * 2);
                ctx.arc(currentSize * 0.15, -currentSize * 0.4, currentSize * 0.06, 0, Math.PI * 2);
                ctx.fill();
                
                // 눈 하이라이트
                ctx.fillStyle = '#fff';
                ctx.beginPath();
                ctx.arc(-currentSize * 0.12, -currentSize * 0.42, currentSize * 0.03, 0, Math.PI * 2);
                ctx.arc(currentSize * 0.18, -currentSize * 0.42, currentSize * 0.03, 0, Math.PI * 2);
                ctx.fill();
                
                // 코 (더 입체적으로)
                const noseGradient = ctx.createRadialGradient(0, -currentSize * 0.35, 0, 0, -currentSize * 0.35, currentSize * 0.08);
                noseGradient.addColorStop(0, '#FF69B4');
                noseGradient.addColorStop(1, '#FF1493');
                ctx.fillStyle = noseGradient;
                ctx.beginPath();
                ctx.arc(0, -currentSize * 0.35, currentSize * 0.08, 0, Math.PI * 2);
                ctx.fill();
                
                // 코 하이라이트
                ctx.fillStyle = 'rgba(255, 255, 255, 0.6)';
                ctx.beginPath();
                ctx.arc(-currentSize * 0.02, -currentSize * 0.37, currentSize * 0.03, 0, Math.PI * 2);
                ctx.fill();
                
                // 골든 두더지 별 표시
                if (this.isGolden) {
                    ctx.fillStyle = '#FFD700';
                    ctx.strokeStyle = '#FFA500';
                    ctx.lineWidth = 2;
                    ctx.shadowBlur = 15;
                    ctx.shadowColor = '#FFD700';
                    for (let i = 0; i < 5; i++) {
                        const angle = (Math.PI * 2 / 5) * i - Math.PI / 2;
                        const starX = Math.cos(angle) * currentSize * 0.6;
                        const starY = Math.sin(angle) * currentSize * 0.6;
                        ctx.beginPath();
                        ctx.arc(starX, starY, 5, 0, Math.PI * 2);
                        ctx.fill();
                        ctx.stroke();
                    }
                    ctx.shadowBlur = 0;
                }
                
                ctx.restore();
            }
            
            checkCollision(handPos) {
                if (!handPos || this.isCaught || !this.isVisible) return false;
                
                // 두더지가 완전히 나타난 후에만 충돌 감지
                if (this.popupProgress < 0.8) return false;
                
                const currentSize = MOLE_SIZE * this.popupProgress;
                const offsetY = HOLE_SIZE * (1 - this.popupProgress) * 0.5;
                const moleY = this.y - offsetY;
                
                const distance = Math.sqrt(
                    Math.pow(handPos.x - this.x, 2) + 
                    Math.pow(handPos.y - moleY, 2)
                );
                
                return distance < (currentSize / 2 + TOUCH_RADIUS);
            }
            
            catch() {
                if (this.isCaught) return;
                
                this.isCaught = true;
                this.isVisible = false;
                
                // 반응 속도에 따른 점수 계산
                const reactionTime = Date.now() - this.createdTime;
                const maxScore = this.isGolden ? 200 : 100;
                let points = Math.max(10, maxScore - Math.floor(reactionTime / 20));
                
                // 빠르게 잡으면 보너스 (0.5초 이내)
                if (reactionTime < 500) {
                    points += this.isGolden ? 100 : 50;
                }
                
                // 콤보 보너스
                const timeSinceLastCatch = Date.now() - lastCatchTime;
                if (timeSinceLastCatch < 2000) { // 2초 이내에 잡으면 콤보
                    combo++;
                    const comboBonus = Math.min(combo * 10, 100); // 최대 100점 보너스
                    points += comboBonus;
                } else {
                    combo = 1; // 콤보 초기화
                }
                lastCatchTime = Date.now();
                
                // 골든 두더지 보너스
                if (this.isGolden) {
                    points = Math.floor(points * 1.5);
                }
                
                score += points;
                successfulCatches++;
                updateScore();
                
                // 파티클 효과 생성
                createParticles(this.x, this.y - HOLE_SIZE * 0.3, this.isGolden);
                
                // 사운드 효과 (간단한 beep 사운드)
                playSound(this.isGolden ? 'golden' : 'catch');
                
                console.log(`✅ 두더지 잡기 성공! 반응 시간: ${reactionTime}ms, 점수: ${points}점, 콤보: ${combo}`);
            }
        }
        
        // 점수 업데이트
        function updateScore() {
            if (scoreText) {
                let scoreDisplay = `점수: ${score}`;
                if (combo > 1) {
                    scoreDisplay += ` | 콤보: x${combo}`;
                    scoreText.classList.add('combo-active');
                } else {
                    scoreText.classList.remove('combo-active');
                }
                scoreText.textContent = scoreDisplay;
            }
        }
        
        // 타이머 업데이트
        function updateTimer() {
            if (timerText) {
                timerText.textContent = `남은 시간: ${timeLeft}초`;
            }
        }
        
        // 파티클 생성
        function createParticles(x, y, isGolden = false) {
            const particleCount = isGolden ? 20 : 12;
            for (let i = 0; i < particleCount; i++) {
                particles.push(new Particle(x, y, isGolden ? 'golden' : 'normal'));
            }
        }
        
        // 파티클 업데이트
        function updateParticles() {
            particles = particles.filter(particle => {
                particle.update();
                return particle.life > 0;
            });
        }
        
        // 파티클 그리기
        function drawParticles(ctx) {
            particles.forEach(particle => {
                particle.draw(ctx);
            });
        }
        
        // 사운드 재생 (간단한 Web Audio API 사용)
        function playSound(type) {
            try {
                const audioContext = new (window.AudioContext || window.webkitAudioContext)();
                const oscillator = audioContext.createOscillator();
                const gainNode = audioContext.createGain();
                
                oscillator.connect(gainNode);
                gainNode.connect(audioContext.destination);
                
                if (type === 'golden') {
                    oscillator.frequency.setValueAtTime(800, audioContext.currentTime);
                    oscillator.frequency.exponentialRampToValueAtTime(1200, audioContext.currentTime + 0.1);
                } else if (type === 'catch') {
                    oscillator.frequency.setValueAtTime(400, audioContext.currentTime);
                    oscillator.frequency.exponentialRampToValueAtTime(600, audioContext.currentTime + 0.05);
                } else if (type === 'miss') {
                    oscillator.frequency.setValueAtTime(200, audioContext.currentTime);
                    oscillator.frequency.exponentialRampToValueAtTime(150, audioContext.currentTime + 0.1);
                }
                
                oscillator.type = 'sine';
                gainNode.gain.setValueAtTime(0.1, audioContext.currentTime);
                gainNode.gain.exponentialRampToValueAtTime(0.01, audioContext.currentTime + 0.2);
                
                oscillator.start(audioContext.currentTime);
                oscillator.stop(audioContext.currentTime + 0.2);
            } catch (error) {
                // 사운드 재생 실패 시 무시
            }
        }
        
        // 두더지 생성
        function spawnMole() {
            // 이미 두더지가 있는 구멍 찾기
            const occupiedHoles = new Set();
            moles.forEach(mole => {
                if (mole.isVisible && !mole.isCaught) {
                    occupiedHoles.add(`${mole.row}-${mole.col}`);
                }
            });
            
            // 비어있는 구멍 찾기
            const availableHoles = [];
            for (let row = 0; row < GRID_ROWS; row++) {
                for (let col = 0; col < GRID_COLS; col++) {
                    if (!occupiedHoles.has(`${row}-${col}`)) {
                        availableHoles.push({ row, col });
                    }
                }
            }
            
            // 비어있는 구멍이 있으면 랜덤하게 두더지 생성
            if (availableHoles.length > 0) {
                const randomHole = availableHoles[Math.floor(Math.random() * availableHoles.length)];
                // 10% 확률로 골든 두더지 생성
                const isGolden = Math.random() < 0.1;
                const mole = new Mole(randomHole.row, randomHole.col, isGolden);
                moles.push(mole);
                console.log(`🦫 ${isGolden ? '✨ 골든 ' : ''}두더지 생성: 위치 (${randomHole.row}, ${randomHole.col})`);
            }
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
            
            moles.forEach(mole => {
                if (mole.checkCollision(handPosition)) {
                    mole.catch();
                }
            });
        }
        
        // 두더지 업데이트 및 제거
        function updateMoles() {
            moles = moles.filter(mole => {
                mole.update();
                return mole.isVisible || !mole.isCaught; // 보이거나 잡히지 않았으면 유지
            });
        }
        
        // 3x3 그리드 그리기 (개선된 버전)
        function drawGrid() {
            ctx.save();
            
            // 배경 흙 텍스처
            const groundGradient = ctx.createLinearGradient(
                GRID_START_X, GRID_START_Y,
                GRID_START_X, GRID_START_Y + GRID_HEIGHT
            );
            groundGradient.addColorStop(0, '#8B7355');
            groundGradient.addColorStop(0.5, '#6B5B4F');
            groundGradient.addColorStop(1, '#4A3E35');
            ctx.fillStyle = groundGradient;
            ctx.fillRect(
                GRID_START_X - HOLE_SPACING,
                GRID_START_Y - HOLE_SPACING,
                GRID_WIDTH + HOLE_SPACING * 2,
                GRID_HEIGHT + HOLE_SPACING * 2
            );
            
            for (let row = 0; row < GRID_ROWS; row++) {
                for (let col = 0; col < GRID_COLS; col++) {
                    const x = GRID_START_X + col * (HOLE_SIZE + HOLE_SPACING);
                    const y = GRID_START_Y + row * (HOLE_SIZE + HOLE_SPACING);
                    const centerX = x + HOLE_SIZE / 2;
                    const centerY = y + HOLE_SIZE / 2;
                    
                    // 구멍 외곽 (더 입체적으로)
                    const holeGradient = ctx.createRadialGradient(
                        centerX, centerY, 0,
                        centerX, centerY, HOLE_SIZE / 2
                    );
                    holeGradient.addColorStop(0, '#2A1F1A');
                    holeGradient.addColorStop(0.7, '#1A1510');
                    holeGradient.addColorStop(1, '#0A0500');
                    
                    ctx.fillStyle = holeGradient;
                    ctx.beginPath();
                    ctx.ellipse(
                        centerX, 
                        centerY, 
                        HOLE_SIZE / 2, 
                        HOLE_SIZE / 2 * 0.7, 
                        0, 0, Math.PI * 2
                    );
                    ctx.fill();
                    
                    // 구멍 테두리 (그림자 효과)
                    ctx.strokeStyle = '#1A1510';
                    ctx.lineWidth = 4;
                    ctx.shadowBlur = 10;
                    ctx.shadowColor = 'rgba(0, 0, 0, 0.8)';
                    ctx.beginPath();
                    ctx.ellipse(
                        centerX, 
                        centerY, 
                        HOLE_SIZE / 2, 
                        HOLE_SIZE / 2 * 0.7, 
                        0, 0, Math.PI * 2
                    );
                    ctx.stroke();
                    ctx.shadowBlur = 0;
                    
                    // 구멍 내부 하이라이트 (깊이감)
                    ctx.fillStyle = 'rgba(139, 115, 85, 0.3)';
                    ctx.beginPath();
                    ctx.ellipse(
                        centerX, 
                        centerY - 10, 
                        HOLE_SIZE / 2 * 0.7, 
                        HOLE_SIZE / 2 * 0.5, 
                        0, 0, Math.PI * 2
                    );
                    ctx.fill();
                    
                    // 구멍 가장자리 하이라이트
                    ctx.strokeStyle = 'rgba(139, 115, 85, 0.5)';
                    ctx.lineWidth = 2;
                    ctx.beginPath();
                    ctx.ellipse(
                        centerX, 
                        centerY, 
                        HOLE_SIZE / 2 * 0.95, 
                        HOLE_SIZE / 2 * 0.65, 
                        0, 0, Math.PI * 2
                    );
                    ctx.stroke();
                }
            }
            
            ctx.restore();
        }
        
        // 콤보 표시
        function drawCombo(ctx) {
            if (combo > 1) {
                ctx.save();
                ctx.font = 'bold 30px Noto Sans KR';
                ctx.fillStyle = '#FFD700';
                ctx.strokeStyle = '#FF8C00';
                ctx.lineWidth = 3;
                ctx.textAlign = 'center';
                ctx.shadowBlur = 15;
                ctx.shadowColor = '#FFD700';
                const comboText = `COMBO x${combo}!`;
                ctx.strokeText(comboText, canvas.width / 2, 100);
                ctx.fillText(comboText, canvas.width / 2, 100);
                ctx.restore();
            }
        }
        
        // 게임 렌더링
        function render() {
            ctx.clearRect(0, 0, canvas.width, canvas.height);
            
            if (!isPlaying) return;
            
            // 그리드 그리기
            drawGrid();
            
            // 두더지 그리기
            moles.forEach(mole => {
                mole.draw(ctx);
            });
            
            // 파티클 그리기
            drawParticles(ctx);
            
            // 콤보 표시
            drawCombo(ctx);
            
            // 손 위치 표시 (개선된 버전)
            if (handPosition) {
                ctx.save();
                // 외곽 원 (펄스 효과)
                const pulseSize = TOUCH_RADIUS + Math.sin(Date.now() * 0.01) * 5;
                const gradient = ctx.createRadialGradient(
                    handPosition.x, handPosition.y, 0,
                    handPosition.x, handPosition.y, pulseSize
                );
                gradient.addColorStop(0, 'rgba(255, 68, 68, 0.3)');
                gradient.addColorStop(0.5, 'rgba(255, 68, 68, 0.1)');
                gradient.addColorStop(1, 'rgba(255, 68, 68, 0)');
                ctx.fillStyle = gradient;
                ctx.beginPath();
                ctx.arc(handPosition.x, handPosition.y, pulseSize, 0, Math.PI * 2);
                ctx.fill();
                
                // 내부 원
                ctx.fillStyle = '#ff4444';
                ctx.globalAlpha = 0.6;
                ctx.beginPath();
                ctx.arc(handPosition.x, handPosition.y, TOUCH_RADIUS, 0, Math.PI * 2);
                ctx.fill();
                ctx.globalAlpha = 1;
                
                // 중심점
                ctx.fillStyle = '#ffffff';
                ctx.shadowBlur = 10;
                ctx.shadowColor = '#ff4444';
                ctx.beginPath();
                ctx.arc(handPosition.x, handPosition.y, 12, 0, Math.PI * 2);
                ctx.fill();
                ctx.shadowBlur = 0;
                ctx.restore();
            }
        }
        
        // 게임 루프 (MediaPipe 콜백에서 호출)
        function updateGame() {
            if (!isPlaying) return;
            
            updateMoles();
            updateParticles();
            checkCollisions();
            
            // 두더지 생성 타이머
            moleSpawnTimer++;
            if (moleSpawnTimer >= moleSpawnInterval / 16) { // 60fps 가정
                spawnMole();
                moleSpawnTimer = 0;
                
                // 시간이 지날수록 생성 간격 감소 (난이도 증가)
                if (moleSpawnInterval > 500) {
                    moleSpawnInterval -= 10;
                }
            }
            
            // 콤보 시간 체크 (2초 이상 안 잡으면 콤보 리셋)
            if (Date.now() - lastCatchTime > 2000 && combo > 0) {
                combo = 0;
            }
        }
        
        // 게임 시작
        async function startGame() {
            console.log('🎮 게임 시작!');
            
            // 난이도 자동 로드 시도
            let gameDifficulty = 'normal';
            try {
                const { loadDifficultyPreference } = await import("../FEGjs/difficulty-recommender.js");
                gameDifficulty = await loadDifficultyPreference('mole_game');
                console.log(`🎯 자동 난이도 로드: ${gameDifficulty}`);
            } catch (error) {
                console.warn('난이도 자동 로드 실패, 기본값 사용:', error);
            }
            
            // 난이도에 따른 게임 설정 조정
            const difficultySettings = {
                easy: { timeLimit: 90, moleSpawnInterval: 1200, moleLifeTime: 2500 },
                normal: { timeLimit: 90, moleSpawnInterval: 1000, moleLifeTime: 2000 },
                hard: { timeLimit: 90, moleSpawnInterval: 700, moleLifeTime: 1500 }
            };
            const settings = difficultySettings[gameDifficulty] || difficultySettings.normal;
            
            // 초기화
            score = 0;
            timeLeft = settings.timeLimit;
            isPlaying = true;
            gameStartTime = Date.now();
            moles = [];
            moleSpawnTimer = 0;
            moleSpawnInterval = settings.moleSpawnInterval;
            successfulCatches = 0;
            missedCatches = 0;
            combo = 0;
            particles = [];
            lastCatchTime = 0;
            
            // Mole 클래스의 lifeTime도 업데이트
            Mole.prototype.lifeTime = settings.moleLifeTime;
            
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
                    const accuracy = successfulCatches + missedCatches > 0 
                        ? (successfulCatches / (successfulCatches + missedCatches) * 100).toFixed(1)
                        : 0;
                    
                    await saveDetailedGameRecord(userId, {
                        gameName: '두더지 잡기 게임',
                        score: score,
                        playTime: playTime,
                        accuracy: parseFloat(accuracy),
                        successfulCatches: successfulCatches,
                        missedCatches: missedCatches,
                        totalMoles: successfulCatches + missedCatches,
                        timestamp: new Date().toISOString()
                    });
                    
                    // 난이도 자동 업데이트
                    try {
                        const { updateDifficultyAfterGame } = await import("../FEGjs/difficulty-recommender.js");
                        await updateDifficultyAfterGame('mole_game', score);
                    } catch (error) {
                        console.warn('난이도 자동 업데이트 실패:', error);
                    }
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
                const gameId = 'mole_game';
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
                await db.collection('moleGameRanking').add({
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
                const scores = JSON.parse(localStorage.getItem('moleGameScores') || '[]');
                scores.push({
                    name: name,
                    score: score,
                    timestamp: Date.now()
                });
                // 점수 내림차순 정렬 후 상위 100개만 저장
                scores.sort((a, b) => b.score - a.score);
                const topScores = scores.slice(0, 100);
                localStorage.setItem('moleGameScores', JSON.stringify(topScores));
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
                const snapshot = await db.collection('moleGameRanking')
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
                const scores = JSON.parse(localStorage.getItem('moleGameScores') || '[]');
                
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
                flex-direction: column;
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
            const accuracy = successfulCatches + missedCatches > 0 
                ? ((successfulCatches / (successfulCatches + missedCatches)) * 100).toFixed(1)
                : 0;
            
            const statsEl = document.createElement('div');
            statsEl.style.cssText = `font-size: 18px; margin-bottom: 15px;`;
            statsEl.innerHTML = `
                <p>잡은 두더지: ${successfulCatches}마리</p>
                <p>놓친 두더지: ${missedCatches}마리</p>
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



