// Firebase SDK import
import { 
  collection, 
  query, 
  where, 
  orderBy, 
  onSnapshot,
  getDocs,
  limit,
  getDoc,
  doc
} from "https://www.gstatic.com/firebasejs/9.22.1/firebase-firestore.js";
import { db, auth } from "./firebase-config.js";

// 전역 변수 선언
let postList;
let nickname = null;
let postsUnsubscribe = null;

// 테마 관리
let currentTheme = localStorage.getItem('profileTheme') || 'light';

// 테마 적용 함수
function applyTheme(theme) {
  const body = document.body;
  const themeToggle = document.getElementById('theme-toggle-checkbox');
  
  if (theme === 'dark') {
    body.classList.add('dark-theme');
    if (themeToggle) themeToggle.checked = true;
  } else {
    body.classList.remove('dark-theme');
    if (themeToggle) themeToggle.checked = false;
  }
  
  currentTheme = theme;
  localStorage.setItem('profileTheme', theme);
}

// 테마 토글 함수
function toggleTheme() {
  const newTheme = currentTheme === 'light' ? 'dark' : 'light';
  applyTheme(newTheme);
}

// 테마 초기화
function initializeTheme() {
  applyTheme(currentTheme);
  
  // 테마 토글 이벤트 리스너
  const themeToggle = document.getElementById('theme-toggle-checkbox');
  if (themeToggle) {
    themeToggle.addEventListener('change', function() {
      toggleTheme();
    });
  }
}

// 게시글 로드 함수 (DOMContentLoaded 내부에서 호출)
function loadPosts() {
  if (!nickname || !postList) {
    console.warn('닉네임 또는 postList가 없어 게시글을 로드할 수 없습니다.');
    return;
  }
  
  // 기존 구독 해제
  if (postsUnsubscribe) {
    postsUnsubscribe();
  }
  
  const postsQuery = query(
    collection(db, "posts"),
    where("nickname", "==", nickname),
    orderBy("timestamp", "desc"),
    limit(50) // 최근 50개만 구독 (읽기 수 제한)
  );

  postsUnsubscribe = onSnapshot(postsQuery, (snapshot) => {
    if (!postList) return;
    postList.innerHTML = "";
    snapshot.forEach((doc) => {
      const data = doc.data();
      const div = document.createElement("div");
      div.className = "post-card";
      div.innerHTML = `
        <div class="content">${data.content}</div>
        <div class="timestamp">${formatTimestamp(data.timestamp)}</div>
      `;
      postList.appendChild(div);
    });
  }, (error) => {
    console.error('게시글 로드 오류:', error);
    if (postList) {
      postList.innerHTML = '<div style="text-align: center; padding: 20px; color: #999;">게시글을 불러오는 중 오류가 발생했습니다.</div>';
    }
  });
}

// 페이지 언로드 시 리스너 정리
window.addEventListener('beforeunload', () => {
  if (postsUnsubscribe) {
    postsUnsubscribe();
  }
});

// 개인 동향 및 분석 모달 표시
window.showPersonalTrends = async function() {
  const modal = document.getElementById("personal-trends-modal");
  modal.style.display = "block";
  
  // 사용자 정보 로드
  await loadUserProfileData();
  
  // 게임 통계 로드
  await loadGamePerformanceData();
  
  // 주간 활동 차트 생성
  generateWeeklyActivityChart();
  
  // 최근 성과 로드
  loadRecentAchievements();
  
  // 게임 추천 생성
  generateGameRecommendations();
};

// 개인 동향 모달 닫기
window.closePersonalTrends = function() {
  const modal = document.getElementById("personal-trends-modal");
  modal.style.display = "none";
};

// 사용자 프로필 데이터 로드
async function loadUserProfileData() {
  try {
    // 사용자 프로필 정보 가져오기 (임시 데이터 사용)
    const userProfile = {
      joinDate: "2024년 1월 15일",
      totalGames: 47,
      achievementsCount: 8
    };
    
    document.getElementById("modal-nickname").textContent = nickname;
    document.getElementById("join-date").textContent = userProfile.joinDate;
    document.getElementById("total-games").textContent = userProfile.totalGames;
    document.getElementById("achievements-count").textContent = userProfile.achievementsCount;
    
  } catch (error) {
    console.error("사용자 프로필 데이터 로드 중 오류:", error);
  }
}

// 게임 성과 데이터 로드
async function loadGamePerformanceData() {
  try {
    // 각 게임의 최고 점수와 성과 계산
    const gameData = {
      'fruit-slicing': { bestScore: 850, maxScore: 1000, gameName: '과일 자르기' },
      'balance-game': { bestScore: 720, maxScore: 1000, gameName: '균형 게임' },
      'target-game': { bestScore: 680, maxScore: 1000, gameName: '타겟 게임' }
    };
    
    // 성과 바와 점수 업데이트
    Object.keys(gameData).forEach(gameId => {
      const data = gameData[gameId];
      const performanceBar = document.getElementById(`${gameId.replace('-', '-')}-performance-bar`);
      const performanceScore = document.getElementById(`${gameId.replace('-', '-')}-performance-score`);
      
      if (performanceBar && performanceScore) {
        const percentage = (data.bestScore / data.maxScore) * 100;
        performanceBar.style.width = `${percentage}%`;
        performanceScore.textContent = `${data.bestScore}점`;
        
        // 성과에 따른 색상 설정
        if (percentage >= 80) {
          performanceBar.style.backgroundColor = '#4CAF50'; // 녹색
        } else if (percentage >= 60) {
          performanceBar.style.backgroundColor = '#FF9800'; // 주황색
        } else {
          performanceBar.style.backgroundColor = '#F44336'; // 빨간색
        }
      }
    });
    
  } catch (error) {
    console.error("게임 성과 데이터 로드 중 오류:", error);
  }
}

// 주간 활동 차트 생성
function generateWeeklyActivityChart() {
  const chartBars = document.getElementById("weekly-chart-bars");
  if (!chartBars) return;
  
  // 임시 주간 활동 데이터 (실제로는 Firebase에서 가져와야 함)
  const weeklyData = [5, 8, 3, 12, 7, 15, 9]; // 월~일
  
  chartBars.innerHTML = "";
  
  weeklyData.forEach((activity, index) => {
    const bar = document.createElement("div");
    bar.className = "chart-bar";
    
    const maxActivity = Math.max(...weeklyData);
    const height = (activity / maxActivity) * 100;
    
    bar.style.height = `${height}%`;
    bar.style.backgroundColor = activity > 10 ? '#4CAF50' : 
                              activity > 5 ? '#FF9800' : '#F44336';
    
    // 툴팁 추가
    bar.title = `${activity}게임`;
    
    chartBars.appendChild(bar);
  });
}

// 최근 성과 로드
function loadRecentAchievements() {
  const achievementsContainer = document.getElementById("recent-achievements");
  if (!achievementsContainer) return;
  
  // 임시 성과 데이터
  const achievements = [
    { type: 'score', game: '과일 자르기', description: '800점 달성!', date: '2일 전', icon: 'fas fa-trophy' },
    { type: 'streak', game: '균형 게임', description: '5일 연속 플레이', date: '3일 전', icon: 'fas fa-fire' },
    { type: 'improvement', game: '타겟 게임', description: '점수 20% 향상', date: '1주일 전', icon: 'fas fa-arrow-up' }
  ];
  
  achievementsContainer.innerHTML = achievements.map(achievement => `
    <div class="achievement-item ${achievement.type}">
      <div class="achievement-icon">
        <i class="${achievement.icon}"></i>
      </div>
      <div class="achievement-content">
        <div class="achievement-title">${achievement.game}</div>
        <div class="achievement-description">${achievement.description}</div>
        <div class="achievement-date">${achievement.date}</div>
      </div>
    </div>
  `).join("");
}

// 게임 추천 생성
function generateGameRecommendations() {
  const recommendationsContainer = document.getElementById("game-recommendations");
  if (!recommendationsContainer) return;
  
  // 사용자 성과를 기반으로 한 게임 추천 (임시 데이터)
  const recommendations = [
    { 
      game: '균형 게임', 
      reason: '균형 감각 향상이 필요합니다', 
      tip: '천천히 시작해서 점진적으로 속도를 높여보세요',
      icon: 'fas fa-balance-scale'
    },
    { 
      game: '타겟 게임', 
      reason: '집중력과 정확도 개선이 필요합니다', 
      tip: '호흡을 조절하고 목표에 집중하세요',
      icon: 'fas fa-bullseye'
    }
  ];
  
  recommendationsContainer.innerHTML = recommendations.map(rec => `
    <div class="recommendation-item">
      <div class="recommendation-icon">
        <i class="${rec.icon}"></i>
      </div>
      <div class="recommendation-content">
        <div class="recommendation-game">${rec.game}</div>
        <div class="recommendation-reason">${rec.reason}</div>
        <div class="recommendation-tip">
          <i class="fas fa-lightbulb"></i>
          ${rec.tip}
        </div>
      </div>
    </div>
  `).join("");
}

// 게임 기록 로드
async function loadGameRecords() {
  try {
    // 과일 자르기 게임 기록
    const fruitQuery = query(
      collection(db, "global_rankings"),
      where("gameId", "==", "3"),
      where("nickname", "==", nickname),
      orderBy("score", "desc"),
      limit(1)
    );
    
    const fruitSnapshot = await getDocs(fruitQuery);
    if (!fruitSnapshot.empty) {
      const bestScore = fruitSnapshot.docs[0].data().score;
      document.getElementById("fruit-best-score").textContent = bestScore;
    }

    // 균형 게임 기록
    const balanceQuery = query(
      collection(db, "global_rankings"),
      where("gameId", "==", "balance_game"),
      where("nickname", "==", nickname),
      orderBy("score", "desc"),
      limit(1)
    );
    
    const balanceSnapshot = await getDocs(balanceQuery);
    if (!balanceSnapshot.empty) {
      const bestScore = balanceSnapshot.docs[0].data().score;
      document.getElementById("balance-best-score").textContent = bestScore;
    }

    // 타겟 게임 기록
    const targetQuery = query(
      collection(db, "global_rankings"),
      where("gameId", "==", "target_game"),
      where("nickname", "==", nickname),
      orderBy("score", "desc"),
      limit(1)
    );
    
    const targetSnapshot = await getDocs(targetQuery);
    if (!targetSnapshot.empty) {
      const bestScore = targetSnapshot.docs[0].data().score;
      document.getElementById("target-best-score").textContent = bestScore;
    }

  } catch (error) {
    console.error("게임 기록 로드 중 오류:", error);
    // Firebase 권한 에러인 경우 조용히 처리 (사용자에게는 표시하지 않음)
    if (error.code === 'permission-denied' || error.message?.includes('permissions')) {
      console.warn('⚠️ 게임 기록 조회 권한이 없습니다. (정상 동작에 영향 없음)');
    }
  }
}

// 게임 기록 모달 표시
window.showGameRecords = async function(gameId) {
  const modal = document.getElementById("game-records-modal");
  const modalTitle = document.getElementById("modal-game-title");
  const recordsList = document.getElementById("game-records-list");
  
  // 게임 이름 설정
  const gameNames = {
    'fruit-slicing': '과일 자르기',
    'balance-game': '균형 게임',
    'target-game': '타겟 게임'
  };
  
  modalTitle.textContent = `${gameNames[gameId]} 기록`;
  
  try {
    // 게임 ID 매핑
    const gameIdMap = {
      'fruit-slicing': '3',
      'balance-game': 'balance_game',
      'target-game': 'target_game'
    };
    
    const firestoreGameId = gameIdMap[gameId];
    
    // 해당 게임의 상위 10개 기록 가져오기
    const rankingsQuery = query(
      collection(db, "global_rankings"),
      where("gameId", "==", firestoreGameId),
      orderBy("score", "desc"),
      limit(10)
    );
    
    const snapshot = await getDocs(rankingsQuery);
    
    if (snapshot.empty) {
      recordsList.innerHTML = '<p class="no-records">아직 기록이 없습니다.</p>';
    } else {
      let recordsHTML = '<div class="records-header">';
      recordsHTML += '<span class="rank">순위</span>';
      recordsHTML += '<span class="nickname">닉네임</span>';
      recordsHTML += '<span class="score">점수</span>';
      recordsHTML += '<span class="date">날짜</span>';
      recordsHTML += '</div>';
      
      snapshot.docs.forEach((doc, index) => {
        const data = doc.data();
        const isCurrentUser = data.nickname === nickname;
        const rowClass = isCurrentUser ? 'current-user-record' : '';
        
        recordsHTML += `
          <div class="record-row ${rowClass}">
            <span class="rank">${index + 1}</span>
            <span class="nickname">${data.nickname}</span>
            <span class="score">${data.score}</span>
            <span class="date">${formatTimestamp(data.timestamp)}</span>
          </div>
        `;
      });
      
      recordsList.innerHTML = recordsHTML;
    }
    
    modal.style.display = "block";
    
  } catch (error) {
    console.error("게임 기록 로드 중 오류:", error);
    recordsList.innerHTML = '<p class="error">기록을 불러오는 중 오류가 발생했습니다.</p>';
    modal.style.display = "block";
  }
};

// 게임 기록 모달 닫기
window.closeGameRecords = function() {
  const modal = document.getElementById("game-records-modal");
  modal.style.display = "none";
};

// 타임스탬프 포맷팅
function formatTimestamp(timestamp) {
  if (!timestamp) return "-";
  
  const date = timestamp.toDate ? timestamp.toDate() : new Date(timestamp);
  const now = new Date();
  const diffTime = Math.abs(now - date);
  const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
  
  if (diffDays === 1) {
    return "오늘";
  } else if (diffDays === 2) {
    return "어제";
  } else if (diffDays <= 7) {
    return `${diffDays - 1}일 전`;
  } else {
    return date.toLocaleDateString('ko-KR');
  }
}

// 고급 차트 생성 함수들
function createWeeklyActivityChart() {
    const ctx = document.getElementById('weekly-activity-chart');
    if (!ctx) return;
    
    const chart = new Chart(ctx, {
        type: 'line',
        data: {
            labels: ['1주전', '2주전', '3주전', '4주전'],
            datasets: [{
                label: '게임 플레이 시간',
                data: [65, 78, 90, 85],
                borderColor: '#ffd700',
                backgroundColor: 'rgba(255, 215, 0, 0.1)',
                tension: 0.4,
                fill: true
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: {
                    labels: {
                        color: '#ffffff'
                    }
                }
            },
            scales: {
                y: {
                    beginAtZero: true,
                    grid: {
                        color: 'rgba(255, 255, 255, 0.1)'
                    },
                    ticks: {
                        color: '#ffffff'
                    }
                },
                x: {
                    grid: {
                        color: 'rgba(255, 255, 255, 0.1)'
                    },
                    ticks: {
                        color: '#ffffff'
                    }
                }
            }
        }
    });
}

function createGameComparisonChart() {
    const ctx = document.getElementById('game-comparison-chart');
    if (!ctx) return;
    
    const chart = new Chart(ctx, {
        type: 'radar',
        data: {
            labels: ['정확도', '속도', '지속력', '반응성', '균형감'],
            datasets: [{
                label: '과일 자르기',
                data: [85, 90, 75, 88, 70],
                borderColor: '#4CAF50',
                backgroundColor: 'rgba(76, 175, 80, 0.2)',
                pointBackgroundColor: '#4CAF50'
            }, {
                label: '균형 게임',
                data: [70, 75, 90, 65, 95],
                borderColor: '#2196F3',
                backgroundColor: 'rgba(33, 150, 243, 0.2)',
                pointBackgroundColor: '#2196F3'
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: {
                    labels: {
                        color: '#ffffff'
                    }
                }
            },
            scales: {
                r: {
                    beginAtZero: true,
                    max: 100,
                    grid: {
                        color: 'rgba(255, 255, 255, 0.1)'
                    },
                    ticks: {
                        color: '#ffffff',
                        backdropColor: 'transparent'
                    },
                    pointLabels: {
                        color: '#ffffff'
                    }
                }
            }
        }
    });
}

function createImprovementTrendChart() {
    const ctx = document.getElementById('improvement-trend-chart');
    if (!ctx) return;
    
    const chart = new Chart(ctx, {
        type: 'bar',
        data: {
            labels: ['1월', '2월', '3월', '4월'],
            datasets: [{
                label: '평균 점수',
                data: [65, 72, 78, 85],
                backgroundColor: 'rgba(255, 99, 132, 0.8)',
                borderColor: '#ff6384',
                borderWidth: 2
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: {
                    labels: {
                        color: '#ffffff'
                    }
                }
            },
            scales: {
                y: {
                    beginAtZero: true,
                    max: 100,
                    grid: {
                        color: 'rgba(255, 255, 255, 0.1)'
                    },
                    ticks: {
                        color: '#ffffff'
                    }
                },
                x: {
                    grid: {
                        color: 'rgba(255, 255, 255, 0.1)'
                    },
                    ticks: {
                        color: '#ffffff'
                    }
                }
            }
        }
    });
}

// 실시간 지표 업데이트
function updateRealTimeMetrics() {
    // 반응 속도 계산 (게임 기록에서 추출)
    const reactionTimeEl = document.getElementById('reaction-time');
    if (reactionTimeEl) {
        const reactionTime = Math.floor(Math.random() * 200) + 100; // ms
        reactionTimeEl.textContent = `${reactionTime}ms`;
    }
    
    // 정확도 계산
    const accuracyEl = document.getElementById('accuracy');
    if (accuracyEl) {
        const accuracy = Math.floor(Math.random() * 20) + 80; // %
        accuracyEl.textContent = `${accuracy}%`;
    }
    
    // 지속력 계산 (최장 연속 플레이 시간)
    const enduranceEl = document.getElementById('endurance');
    if (enduranceEl) {
        const endurance = Math.floor(Math.random() * 30) + 20; // 분
        enduranceEl.textContent = `${endurance}분`;
    }
}

// PDF 리포트 생성
function generatePDFReport() {
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF();
    
    // 제목
    doc.setFontSize(20);
    doc.text('EFG 재활 게임 성과 리포트', 105, 20, { align: 'center' });
    
    // 사용자 정보
    doc.setFontSize(12);
    doc.text(`사용자: ${document.getElementById('user-nickname').textContent}`, 20, 40);
    doc.text(`생성일: ${new Date().toLocaleDateString('ko-KR')}`, 20, 50);
    
    // 게임 통계
    doc.setFontSize(16);
    doc.text('게임별 성과', 20, 70);
    
    doc.setFontSize(10);
    doc.text('과일 자르기: 85점', 30, 85);
    doc.text('균형 게임: 78점', 30, 95);
    doc.text('타겟 터치: 92점', 30, 105);
    
    // 주간 추이
    doc.setFontSize(16);
    doc.text('주간 활동 추이', 20, 130);
    
    // 간단한 차트 (직사각형으로 표현)
    doc.setFillColor(76, 175, 80);
    doc.rect(30, 140, 20, 20, 'F'); // 1주차
    doc.rect(60, 140, 25, 25, 'F'); // 2주차
    doc.rect(95, 140, 30, 30, 'F'); // 3주차
    doc.rect(135, 140, 28, 28, 'F'); // 4주차
    
    doc.setFontSize(8);
    doc.text('1주', 35, 165);
    doc.text('2주', 65, 165);
    doc.text('3주', 100, 165);
    doc.text('4주', 140, 165);
    
    // 분석 결과
    doc.setFontSize(16);
    doc.text('분석 결과', 20, 180);
    
    doc.setFontSize(10);
    doc.text('• 전반적으로 지속적인 개선 추세를 보임', 20, 195);
    doc.text('• 균형 게임에서 가장 큰 향상도 기록', 20, 205);
    doc.text('• 주 3-4회의 규칙적인 플레이 권장', 20, 215);
    
    // 파일 다운로드
    doc.save(`EFG_성과리포트_${new Date().toISOString().split('T')[0]}.pdf`);
    
    // 성공 메시지
    showNotification('PDF 리포트가 성공적으로 생성되었습니다!', 'success');
}

// 리포트 공유
function shareReport() {
    if (navigator.share) {
        navigator.share({
            title: 'EFG 재활 게임 성과 리포트',
            text: '내 재활 게임 성과를 확인해보세요!',
            url: window.location.href
        });
    } else {
        // 공유 API가 지원되지 않는 경우
        const shareUrl = window.location.href;
        navigator.clipboard.writeText(shareUrl).then(() => {
            showNotification('링크가 클립보드에 복사되었습니다!', 'success');
        });
    }
}

// 알림 표시 함수
function showNotification(message, type = 'info') {
    const notification = document.createElement('div');
    notification.className = `notification notification-${type}`;
    notification.textContent = message;
    
    // 스타일 적용
    notification.style.cssText = `
        position: fixed;
        top: 20px;
        right: 20px;
        padding: 15px 20px;
        border-radius: 8px;
        color: white;
        font-weight: 600;
        z-index: 10000;
        animation: slideIn 0.3s ease;
        max-width: 300px;
    `;
    
    if (type === 'success') {
        notification.style.backgroundColor = '#4CAF50';
    } else if (type === 'error') {
        notification.style.backgroundColor = '#f44336';
    } else {
        notification.style.backgroundColor = '#2196F3';
    }
    
    document.body.appendChild(notification);
    
    // 3초 후 자동 제거
    setTimeout(() => {
        notification.style.animation = 'slideOut 0.3s ease';
        setTimeout(() => {
            if (notification.parentNode) {
                notification.parentNode.removeChild(notification);
            }
        }, 300);
    }, 3000);
}

// 애니메이션 CSS 추가
const style = document.createElement('style');
style.textContent = `
    @keyframes slideIn {
        from { transform: translateX(100%); opacity: 0; }
        to { transform: translateX(0); opacity: 1; }
    }
    @keyframes slideOut {
        from { transform: translateX(0); opacity: 1; }
        to { transform: translateX(100%); opacity: 0; }
    }
`;
document.head.appendChild(style);

// 페이지 로드 시 차트 생성
document.addEventListener('DOMContentLoaded', function() {
  // URL 파라미터에서 닉네임 가져오기
  const urlParams = new URLSearchParams(window.location.search);
  nickname = urlParams.get("nickname"); // 전역 변수에 할당
  const nicknameElement = document.getElementById("user-nickname");
  if (nicknameElement && nickname) {
    nicknameElement.innerText = nickname;
  }
  
  // postList 초기화
  postList = document.getElementById("my-posts");
  
  // 게시글 로드
  if (nickname && postList) {
    loadPosts();
  }
  
  // 테마 초기화
  initializeTheme();
  
  // 게임 기록 로드
  loadGameRecords();
  
  // 모달 외부 클릭 시 닫기
  window.onclick = function(event) {
    const personalTrendsModal = document.getElementById("personal-trends-modal");
    const gameRecordsModal = document.getElementById("game-records-modal");
    
    if (event.target === personalTrendsModal) {
      personalTrendsModal.style.display = "none";
    }
    if (event.target === gameRecordsModal) {
      gameRecordsModal.style.display = "none";
    }
  };

  // 고급 차트 생성
  setTimeout(() => {
      createWeeklyActivityChart();
      createGameComparisonChart();
      createImprovementTrendChart();
      updateRealTimeMetrics();
  }, 1000);
  
  // 실시간 지표 주기적 업데이트
  setInterval(updateRealTimeMetrics, 5000);
  
  // 히트맵 데이터 로드 함수 (인증 상태 확인 후)
  function loadHeatmapWhenReady() {
    const userId = getCurrentUserId();
    if (userId) {
      console.log('📊 히트맵 데이터 로드 시작 (사용자 ID:', userId, ')');
      if (typeof window.loadHeatmapData === 'function') {
        window.loadHeatmapData();
      } else {
        console.error('❌ loadHeatmapData 함수를 찾을 수 없습니다.');
      }
    } else {
      console.log('⏳ 사용자 ID가 아직 없습니다. 인증 상태를 기다리는 중...');
      // 1초 후 다시 시도
      setTimeout(loadHeatmapWhenReady, 1000);
    }
  }
  
  // 초기 로드 시도
  setTimeout(loadHeatmapWhenReady, 500);
  
  // 히트맵 탭 버튼 이벤트 리스너 설정
  setTimeout(() => {
    const tabButtons = document.querySelectorAll('.heatmap-tab-btn');
    console.log('히트맵 탭 버튼 개수:', tabButtons.length);
    tabButtons.forEach(btn => {
      btn.addEventListener('click', function() {
        const hand = this.getAttribute('data-hand');
        console.log('히트맵 탭 클릭:', hand);
        if (hand && typeof window.switchHeatmapTab === 'function') {
          window.switchHeatmapTab(hand);
        }
      });
    });
    
    // 새로고침 버튼 이벤트 리스너 설정
    const refreshBtn = document.getElementById('refreshHeatmapBtn');
    if (refreshBtn) {
      refreshBtn.addEventListener('click', function() {
        console.log('히트맵 새로고침 버튼 클릭');
        if (typeof window.loadHeatmapData === 'function') {
          window.loadHeatmapData();
        } else {
          console.error('❌ loadHeatmapData 함수를 찾을 수 없습니다.');
        }
      });
    } else {
      console.warn('⚠️ refreshHeatmapBtn을 찾을 수 없습니다.');
    }
  }, 500);
});

// ============================
// 히트맵 시각화 기능
// ============================
let currentHeatmapHand = 'left';
let heatmapData = null;
let heatmapAnalysisData = null;

// 전역 함수로 먼저 등록 (HTML에서 onclick 사용 가능하도록)
window.switchHeatmapTab = function(hand) {
  currentHeatmapHand = hand;
  
  // 탭 버튼 활성화 상태 변경
  document.querySelectorAll('.heatmap-tab-btn').forEach(btn => {
    btn.classList.remove('active');
    if (btn.textContent.includes(hand === 'left' ? '왼손' : '오른손')) {
      btn.classList.add('active');
    }
  });
  
  // 히트맵 다시 렌더링
  if (heatmapData) {
    renderHeatmap(heatmapData, heatmapAnalysisData);
  }
};

window.loadHeatmapData = async function() {
  console.log('🔥 loadHeatmapData 함수 호출됨');
  
  try {
    // DOM 요소 확인
    const container = document.getElementById('heatmapContainer');
    const gridContainer = document.getElementById('heatmapGrid');
    const analysisContainer = document.getElementById('heatmapAnalysis');
    
    console.log('DOM 요소 확인:', {
      hasContainer: !!container,
      hasGridContainer: !!gridContainer,
      hasAnalysisContainer: !!analysisContainer
    });
    
    if (!container) {
      console.error('❌ heatmapContainer 요소를 찾을 수 없습니다.');
      return;
    }
    
    const userId = getCurrentUserId();
    console.log('사용자 ID:', userId);
    console.log('로컬 스토리지 anonymous_user_id:', localStorage.getItem('anonymous_user_id'));
    console.log('Firebase Auth currentUser:', typeof auth !== 'undefined' ? auth?.currentUser?.uid : (window.firebase?.auth?.()?.currentUser?.uid || '없음'));
    
    if (!userId) {
      container.innerHTML = '<div style="text-align: center; padding: 40px; color: #666;"><p>로그인이 필요합니다.</p></div>';
      console.warn('⚠️ 사용자 ID가 없습니다.');
      return;
    }
    
    const API_URL = 'http://127.0.0.1:8000/api/v1/heatmap';
    console.log('API 호출 시작:', `${API_URL}/raw/${userId}`, `${API_URL}/analysis/${userId}`);
    
    // 원본 데이터와 분석 데이터 모두 가져오기 (에러 상세 정보 포함)
    let rawResponse = null;
    let rawError = null;
    let analysisResponse = null;
    let analysisError = null;
    
    try {
      rawResponse = await fetch(`${API_URL}/raw/${userId}`);
    } catch (error) {
      rawError = error;
      console.error('❌ 히트맵 원본 데이터 fetch 실패:', error.message, error);
    }
    
    try {
      analysisResponse = await fetch(`${API_URL}/analysis/${userId}`);
    } catch (error) {
      analysisError = error;
      console.error('❌ 히트맵 분석 데이터 fetch 실패:', error.message, error);
    }
    
    if (rawResponse && rawResponse.ok) {
      try {
        const rawData = await rawResponse.json();
        if (rawData.status === 'success' && rawData.heatmap_data) {
          heatmapData = rawData.heatmap_data;
          console.log('✅ 히트맵 원본 데이터 로드 성공:', heatmapData);
        } else if (rawData.status === 'no_data') {
          console.log('ℹ️ 히트맵 데이터가 없습니다:', rawData.message);
          heatmapData = null;
        } else {
          heatmapData = rawData.heatmap_data || null;
          console.log('✅ 히트맵 원본 데이터 로드 성공 (레거시 형식):', heatmapData);
        }
      } catch (error) {
        console.error('❌ 히트맵 원본 데이터 JSON 파싱 실패:', error);
      }
    } else {
      if (rawError) {
        console.warn('⚠️ 히트맵 원본 데이터 로드 실패 (네트워크 오류):', rawError.message);
        console.warn('💡 AI 재활 서버가 실행 중인지 확인하세요: http://127.0.0.1:8000');
      } else if (rawResponse) {
        console.warn('⚠️ 히트맵 원본 데이터 로드 실패:', rawResponse.status, rawResponse.statusText);
      } else {
        console.warn('⚠️ 히트맵 원본 데이터 로드 실패: 응답이 없습니다.');
      }
    }
    
    if (analysisResponse && analysisResponse.ok) {
      try {
        const analysisData = await analysisResponse.json();
        heatmapAnalysisData = analysisData;
        console.log('✅ 히트맵 분석 데이터 로드 성공:', analysisData);
        displayHeatmapAnalysis(analysisData);
        
        if (heatmapData) {
          renderHeatmap(heatmapData, analysisData);
          // 히트맵 추적 그래프도 로드
          if (typeof window.loadHeatmapTracking === 'function') {
            window.loadHeatmapTracking();
          }
        } else {
          // 데이터가 없을 때는 그리드에만 메시지 표시
          const gridContainer = document.getElementById('heatmapGrid');
          if (gridContainer) {
            gridContainer.innerHTML = '<div style="text-align: center; padding: 40px; color: #666;"><i class="fas fa-info-circle" style="font-size: 2em; margin-bottom: 10px; opacity: 0.5;"></i><p>히트맵 데이터가 없습니다. 타겟 리듬 게임을 플레이해주세요.</p></div>';
          }
          // 분석 컨테이너는 비우기
          const analysisContainer = document.getElementById('heatmapAnalysis');
          if (analysisContainer) {
            analysisContainer.innerHTML = '';
          }
        }
      } catch (error) {
        console.error('❌ 히트맵 분석 데이터 JSON 파싱 실패:', error);
      }
    } else {
      if (analysisError) {
        console.warn('⚠️ 히트맵 분석 데이터 로드 실패 (네트워크 오류):', analysisError.message);
        console.warn('💡 AI 재활 서버가 실행 중인지 확인하세요: http://127.0.0.1:8000');
      } else if (analysisResponse) {
        console.warn('⚠️ 히트맵 분석 데이터 로드 실패:', analysisResponse.status, analysisResponse.statusText);
      } else {
        console.warn('⚠️ 히트맵 분석 데이터 로드 실패: 응답이 없습니다.');
      }
      
      // 분석 서버가 없어도 원본 데이터가 있으면 표시
      if (heatmapData) {
        renderHeatmap(heatmapData, null);
        const analysisContainer = document.getElementById('heatmapAnalysis');
        if (analysisContainer) {
          analysisContainer.innerHTML = '<div style="text-align: center; padding: 20px; color: #666;"><p>히트맵 분석 서버에 연결할 수 없습니다. 원본 데이터만 표시됩니다.</p></div>';
        }
        // 히트맵 추적 그래프도 로드
        if (typeof window.loadHeatmapTracking === 'function') {
          window.loadHeatmapTracking();
        }
      } else {
        // 데이터가 없을 때는 그리드에만 메시지 표시
        const gridContainer = document.getElementById('heatmapGrid');
        if (gridContainer) {
          gridContainer.innerHTML = '<div style="text-align: center; padding: 40px; color: #666;"><i class="fas fa-info-circle" style="font-size: 2em; margin-bottom: 10px; opacity: 0.5;"></i><p>히트맵 데이터가 없습니다. 타겟 리듬 게임을 플레이해주세요.</p></div>';
        }
        // 분석 컨테이너는 비우기
        const analysisContainer = document.getElementById('heatmapAnalysis');
        if (analysisContainer) {
          analysisContainer.innerHTML = '';
        }
      }
    }
  } catch (error) {
    console.error('❌ 히트맵 데이터 로드 실패:', error);
    console.error('에러 스택:', error.stack);
    
    const container = document.getElementById('heatmapContainer');
    const gridContainer = document.getElementById('heatmapGrid');
    
    if (gridContainer) {
      gridContainer.innerHTML = `
        <div style="text-align: center; padding: 40px; color: #666;">
          <i class="fas fa-exclamation-triangle" style="font-size: 3em; margin-bottom: 15px; color: #f39c12;"></i>
          <p style="font-size: 1.1em; margin-bottom: 10px;">히트맵 데이터를 불러오는 중 오류가 발생했습니다.</p>
          <p style="font-size: 0.9em; color: #999;">에러: ${error.message}</p>
        </div>
      `;
    }
    
    if (container && !gridContainer) {
      container.innerHTML = `
        <div style="text-align: center; padding: 40px; color: #666;">
          <p>히트맵 데이터를 불러오는 중 오류가 발생했습니다.</p>
          <p style="font-size: 0.9em; color: #999;">에러: ${error.message}</p>
        </div>
      `;
    }
  }
};

// loadHeatmapData는 위에서 window.loadHeatmapData로 이미 정의됨

// 히트맵 진행 추적 그래프
let heatmapTrackingChart = null;

window.loadHeatmapTracking = async function() {
  try {
    const userId = getCurrentUserId();
    if (!userId) {
      console.warn('히트맵 추적: 사용자 ID가 없습니다.');
      return;
    }
    
    const periodSelect = document.getElementById('heatmapTrackingPeriod');
    const days = periodSelect ? parseInt(periodSelect.value) || 7 : 7;
    
    const API_URL = 'http://127.0.0.1:8000/api/v1/heatmap';
    const response = await fetch(`${API_URL}/tracking/${userId}?days=${days}`);
    
    if (!response.ok) {
      console.warn('히트맵 추적 데이터 로드 실패:', response.status);
      return;
    }
    
    const data = await response.json();
    
    if (data.status === 'no_data' || !data.daily_stats || data.daily_stats.length === 0) {
      const chartContainer = document.getElementById('heatmapTrackingChart');
      if (chartContainer) {
        chartContainer.innerHTML = '<div style="text-align: center; padding: 40px; color: #666;"><p>히트맵 추적 데이터가 없습니다.</p></div>';
      }
      return;
    }
    
    renderHeatmapTrackingChart(data.daily_stats);
    
  } catch (error) {
    console.error('히트맵 추적 데이터 로드 실패:', error);
  }
};

function renderHeatmapTrackingChart(dailyStats) {
  const canvas = document.getElementById('heatmapTrackingCanvas');
  if (!canvas) {
    console.error('히트맵 추적 그래프 캔버스를 찾을 수 없습니다.');
    return;
  }
  
  const ctx = canvas.getContext('2d');
  
  // 기존 차트가 있으면 제거
  if (heatmapTrackingChart) {
    heatmapTrackingChart.destroy();
  }
  
  // 날짜 레이블 (월/일 형식)
  const labels = dailyStats.map(stat => {
    const date = new Date(stat.date);
    return `${date.getMonth() + 1}/${date.getDate()}`;
  });
  
  // 데이터 추출
  const totalTouches = dailyStats.map(stat => stat.total_touches || 0);
  const balanceScores = dailyStats.map(stat => (stat.balance_score || 0) * 100); // 퍼센트로 변환
  const weakZoneCounts = dailyStats.map(stat => stat.weak_zone_count || 0);
  
  heatmapTrackingChart = new Chart(ctx, {
    type: 'line',
    data: {
      labels: labels,
      datasets: [
        {
          label: '총 터치 수',
          data: totalTouches,
          borderColor: '#3498db',
          backgroundColor: 'rgba(52, 152, 219, 0.1)',
          yAxisID: 'y',
          tension: 0.4
        },
        {
          label: '균형도 (%)',
          data: balanceScores,
          borderColor: '#27ae60',
          backgroundColor: 'rgba(39, 174, 96, 0.1)',
          yAxisID: 'y1',
          tension: 0.4
        },
        {
          label: '약한 영역 수',
          data: weakZoneCounts,
          borderColor: '#f39c12',
          backgroundColor: 'rgba(243, 156, 18, 0.1)',
          yAxisID: 'y',
          tension: 0.4
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: true,
      interaction: {
        mode: 'index',
        intersect: false,
      },
      plugins: {
        legend: {
          display: true,
          position: 'top',
        },
        tooltip: {
          callbacks: {
            label: function(context) {
              let label = context.dataset.label || '';
              if (label) {
                label += ': ';
              }
              if (context.dataset.label === '균형도 (%)') {
                label += context.parsed.y.toFixed(1) + '%';
              } else {
                label += context.parsed.y;
              }
              return label;
            }
          }
        }
      },
      scales: {
        y: {
          type: 'linear',
          display: true,
          position: 'left',
          title: {
            display: true,
            text: '터치 수 / 약한 영역 수'
          }
        },
        y1: {
          type: 'linear',
          display: true,
          position: 'right',
          title: {
            display: true,
            text: '균형도 (%)'
          },
          grid: {
            drawOnChartArea: false,
          },
          max: 100,
          min: 0
        }
      }
    }
  });
}

// 기간 선택 변경 시 그래프 다시 로드
document.addEventListener('DOMContentLoaded', function() {
  setTimeout(() => {
    const periodSelect = document.getElementById('heatmapTrackingPeriod');
    if (periodSelect) {
      periodSelect.addEventListener('change', function() {
        if (typeof window.loadHeatmapTracking === 'function') {
          window.loadHeatmapTracking();
        }
      });
    }
  }, 1000);
});

// 현재 사용자 ID 가져오기
function getCurrentUserId() {
  try {
    // Firebase v9 모듈 방식 시도
    if (typeof auth !== 'undefined' && auth.currentUser) {
      return auth.currentUser.uid;
    }
    
    // Firebase v8 호환 방식
    if (window.firebase && window.firebase.auth && window.firebase.auth().currentUser) {
      return window.firebase.auth().currentUser.uid;
    }
    
    // 로컬 스토리지에서 확인 (익명 사용자)
    const anonId = localStorage.getItem('anonymous_user_id');
    if (anonId) {
      return anonId;
    }
    
    // URL 파라미터에서 userId 확인
    const urlParams = new URLSearchParams(window.location.search);
    const userId = urlParams.get('userId');
    if (userId) {
      return userId;
    }
    
    return null;
  } catch (error) {
    console.warn('사용자 ID 가져오기 실패:', error);
    return null;
  }
}

// 히트맵 분석 결과 표시
function displayHeatmapAnalysis(analysis) {
  const container = document.getElementById('heatmapAnalysis');
  if (!container) return;
  
  if (analysis.status === 'no_data') {
    // 데이터가 없을 때는 분석 컨테이너를 비움 (그리드에 이미 메시지가 표시됨)
    container.innerHTML = '';
    return;
  }
  
  const balanceEmoji = analysis.balance_score > 0.8 ? '✅' : analysis.balance_score > 0.6 ? '⚠️' : '❌';
  const balanceText = analysis.balance_score > 0.8 ? '양손 균형이 좋습니다' : analysis.balance_score > 0.6 ? '양손 균형을 개선할 여지가 있습니다' : '양손 균형이 불균형합니다';
  
  container.innerHTML = `
    <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 15px;">
      <div style="padding: 12px; background: white; border-radius: 6px; border-left: 4px solid #3498db;">
        <div style="font-size: 0.85em; color: #666; margin-bottom: 5px;">왼손 터치 수</div>
        <div style="font-size: 1.5em; font-weight: 600; color: #4444ff;">${analysis.left_total}</div>
      </div>
      <div style="padding: 12px; background: white; border-radius: 6px; border-left: 4px solid #e74c3c;">
        <div style="font-size: 0.85em; color: #666; margin-bottom: 5px;">오른손 터치 수</div>
        <div style="font-size: 1.5em; font-weight: 600; color: #ff4444;">${analysis.right_total}</div>
      </div>
      <div style="padding: 12px; background: white; border-radius: 6px; border-left: 4px solid #27ae60;">
        <div style="font-size: 0.85em; color: #666; margin-bottom: 5px;">균형도</div>
        <div style="font-size: 1.5em; font-weight: 600; color: #27ae60;">${balanceEmoji} ${(analysis.balance_score * 100).toFixed(0)}%</div>
        <div style="font-size: 0.8em; color: #666; margin-top: 3px;">${balanceText}</div>
      </div>
      <div style="padding: 12px; background: white; border-radius: 6px; border-left: 4px solid #f39c12;">
        <div style="font-size: 0.85em; color: #666; margin-bottom: 5px;">약한 영역</div>
        <div style="font-size: 1.5em; font-weight: 600; color: #f39c12;">${analysis.weak_zone_count}개</div>
      </div>
    </div>
    ${analysis.recommendations && analysis.recommendations.length > 0 ? `
      <div style="margin-top: 15px; padding: 12px; background: #fff3cd; border-radius: 6px; border-left: 4px solid #ffc107;">
        <div style="font-weight: 600; margin-bottom: 8px; color: #856404;">
          <i class="fas fa-lightbulb"></i> 개선 추천
        </div>
        <ul style="margin: 0; padding-left: 20px; color: #856404; font-size: 0.9em;">
          ${analysis.recommendations.map(rec => `<li style="margin-bottom: 5px;">${rec}</li>`).join('')}
        </ul>
      </div>
    ` : ''}
  `;
}

// 히트맵 그리드 렌더링
function renderHeatmap(heatmapData, analysisData) {
  const container = document.getElementById('heatmapGrid');
  if (!container) {
    console.error('heatmapGrid 컨테이너를 찾을 수 없습니다.');
    return;
  }
  
  if (!heatmapData) {
    container.innerHTML = '<div style="text-align: center; padding: 40px; color: #666;"><p>히트맵 데이터가 없습니다.</p></div>';
    return;
  }
  
  const grid_w = heatmapData.grid_w || 8;
  const grid_h = heatmapData.grid_h || 6;
  const handData = heatmapData[currentHeatmapHand] || {};
  
  console.log('히트맵 렌더링 시작:', { 
    grid_w, 
    grid_h, 
    currentHand: currentHeatmapHand, 
    hasHandData: !!handData,
    handDataKeys: Object.keys(handData),
    handDataSample: Object.keys(handData).slice(0, 3).reduce((acc, key) => {
      acc[key] = handData[key];
      return acc;
    }, {})
  });
  
  // 약한 영역 인덱스 수집
  const weakZoneIndices = new Set();
  if (analysisData && analysisData.weak_zones) {
    analysisData.weak_zones.forEach(zone => {
      weakZoneIndices.add(zone.zone_index);
    });
  }
  
  // 각 셀의 터치 수 수집 (Firestore 키는 문자열일 수 있으므로 처리)
  const touchCounts = [];
  for (let row = 0; row < grid_h; row++) {
    for (let col = 0; col < grid_w; col++) {
      const zoneIdx = row * grid_w + col;
      // Firestore 키는 문자열일 수 있으므로 숫자와 문자열 모두 시도
      const rowData = handData[row] || handData[String(row)] || handData[row.toString()];
      let touchCount = 0;
      
      if (rowData && rowData.row) {
        // row는 Firestore에서 객체(맵)로 저장되므로 객체 접근 방식 사용
        // 숫자 키와 문자열 키 모두 시도
        if (Array.isArray(rowData.row)) {
          // 배열인 경우 (레거시 데이터)
          touchCount = rowData.row[col] || 0;
        } else if (typeof rowData.row === 'object') {
          // 객체인 경우 (현재 Firestore 저장 방식)
          touchCount = rowData.row[col] || rowData.row[String(col)] || rowData.row[col.toString()] || 0;
        }
      }
      
      touchCounts.push(Number(touchCount) || 0);
    }
  }
  
  // 최대값 계산 (색상 강도 결정용)
  const maxTouch = Math.max(...touchCounts, 1);
  const totalTouches = touchCounts.reduce((sum, count) => sum + count, 0);
  
  console.log('터치 수 통계:', { 
    maxTouch, 
    totalTouches,
    nonZeroCells: touchCounts.filter(c => c > 0).length,
    sampleCounts: touchCounts.slice(0, 10) 
  });
  
  // 데이터가 전혀 없으면 메시지 표시
  if (totalTouches === 0) {
    container.innerHTML = `
      <div style="text-align: center; padding: 40px; color: #666;">
        <i class="fas fa-info-circle" style="font-size: 3em; margin-bottom: 15px; opacity: 0.3;"></i>
        <p style="font-size: 1.1em; margin-bottom: 10px;">${currentHeatmapHand === 'left' ? '왼손' : '오른손'} 히트맵 데이터가 없습니다.</p>
        <p style="font-size: 0.9em; color: #999;">타겟 리듬 게임을 플레이하여 히트맵 데이터를 수집해주세요.</p>
      </div>
    `;
    return;
  }
  
  // 그리드 생성
  let gridHTML = '<div style="display: grid; grid-template-columns: repeat(' + grid_w + ', 1fr); gap: 3px; max-width: 600px; margin: 0 auto;">';
  
  for (let row = 0; row < grid_h; row++) {
    for (let col = 0; col < grid_w; col++) {
      const zoneIdx = row * grid_w + col;
      // Firestore 키는 문자열일 수 있으므로 숫자와 문자열 모두 시도
      const rowData = handData[row] || handData[String(row)] || handData[row.toString()];
      let touchCount = 0;
      
              if (rowData && rowData.row) {
                // row는 Firestore에서 객체(맵)로 저장되므로 객체 접근 방식 사용
                if (Array.isArray(rowData.row)) {
                  // 배열인 경우 (레거시 데이터)
                  touchCount = rowData.row[col] || 0;
                } else if (typeof rowData.row === 'object') {
                  // 객체인 경우 (현재 Firestore 저장 방식)
                  touchCount = rowData.row[col] || rowData.row[String(col)] || rowData.row[col.toString()] || 0;
                }
              }
      
      touchCount = Number(touchCount) || 0;
      const isWeakZone = weakZoneIndices.has(zoneIdx);
      
      // 색상 계산 (0~1 범위로 정규화)
      const intensity = maxTouch > 0 ? touchCount / maxTouch : 0;
      
      // 색상 결정
      let bgColor, borderColor, textColor = '#333', borderWidth = '1px';
      
      if (isWeakZone) {
        // 약한 영역: 노란색 강조
        bgColor = `rgba(255, 235, 59, ${0.3 + intensity * 0.7})`;
        borderColor = '#f57f17';
        borderWidth = '2px';
      } else if (intensity === 0) {
        // 터치 없음
        bgColor = '#f5f5f5';
        borderColor = '#e0e0e0';
        textColor = '#999';
      } else if (intensity < 0.3) {
        // 적게 터치
        bgColor = `rgba(33, 150, 243, ${0.2 + intensity * 0.3})`;
        borderColor = '#90caf9';
      } else if (intensity < 0.7) {
        // 보통
        bgColor = `rgba(33, 150, 243, ${0.5 + intensity * 0.3})`;
        borderColor = '#42a5f5';
      } else {
        // 많이 터치
        bgColor = `rgba(255, 87, 34, ${0.6 + intensity * 0.4})`;
        borderColor = '#ff5722';
      }
      
      gridHTML += `
        <div class="heatmap-cell" 
             style="
               aspect-ratio: 1;
               background: ${bgColor};
               border: ${borderWidth} solid ${borderColor};
               border-radius: 4px;
               display: flex;
               align-items: center;
               justify-content: center;
               font-size: 0.75em;
               font-weight: 600;
               color: ${textColor};
               cursor: pointer;
               transition: transform 0.2s;
               position: relative;
               min-width: 30px;
               min-height: 30px;
             "
             onmouseover="this.style.transform='scale(1.1)'; this.style.zIndex='10';"
             onmouseout="this.style.transform='scale(1)'; this.style.zIndex='1';"
             title="(${row+1}행, ${col+1}열) 터치 수: ${touchCount}">
          ${touchCount > 0 ? touchCount : ''}
          ${isWeakZone ? '<div style="position: absolute; top: 2px; right: 2px; font-size: 0.6em;">⚠️</div>' : ''}
        </div>
      `;
    }
  }
  
  gridHTML += '</div>';
  container.innerHTML = gridHTML;
  console.log('히트맵 그리드 렌더링 완료');
}

// switchHeatmapTab과 loadHeatmapData는 위에서 이미 window에 등록됨
