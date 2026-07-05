// 공통 유틸리티 함수 모음
// 중복 코드 제거 및 재사용성 향상

/**
 * XSS 방지를 위한 HTML 이스케이프 함수
 * @param {string} text - 이스케이프할 텍스트
 * @returns {string} 이스케이프된 HTML
 */
export function escapeHtml(text) {
  if (text == null) return '';
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

/**
 * 타임스탬프를 상대 시간 문자열로 변환
 * @param {Firebase.Timestamp|Date} timestamp - 변환할 타임스탬프
 * @returns {string} 상대 시간 문자열
 */
export function formatTimestamp(timestamp) {
  if (!timestamp) return "방금 전";
  
  let date;
  if (timestamp.toDate) {
    // Firebase Timestamp
    date = timestamp.toDate();
  } else if (timestamp instanceof Date) {
    date = timestamp;
  } else {
    return "방금 전";
  }
  
  const now = new Date();
  const diffMs = now - date;
  const diffMin = Math.floor(diffMs / (1000 * 60));
  
  if (diffMin < 1) return "방금 전";
  if (diffMin < 60) return `${diffMin}분 전`;
  
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour}시간 전`;
  
  const diffDay = Math.floor(diffHour / 24);
  if (diffDay < 7) return `${diffDay}일 전`;
  
  return date.toLocaleDateString('ko-KR');
}

/**
 * 알림 메시지 표시 함수
 * @param {string} message - 표시할 메시지
 * @param {string} type - 메시지 타입 ('success', 'error', 'info', 'warning')
 */
export function showNotification(message, type = 'info') {
  const notification = document.getElementById('notification');
  
  if (notification) {
    notification.textContent = message;
    notification.className = `notification ${type}`;
    notification.style.display = 'block';
    
    // 3초 후 자동 숨김
    setTimeout(() => {
      notification.style.display = 'none';
    }, 3000);
  } else {
    // fallback: 간단한 alert 사용
    alert(message);
  }
}

/**
 * 현재 사용자 닉네임 가져오기
 * @returns {string|null} 사용자 닉네임 또는 null
 */
export function getCurrentUserNickname() {
  // Firebase Auth에서 가져오기
  if (typeof auth !== 'undefined' && auth && auth.currentUser) {
    return auth.currentUser.displayName || auth.currentUser.email;
  }
  
  // 로컬 스토리지에서 가져오기
  const userInfo = localStorage.getItem('userInfo');
  if (userInfo) {
    try {
      const userData = JSON.parse(userInfo);
      return userData.displayName || userData.email || null;
    } catch (error) {
      console.error('로컬 스토리지 사용자 정보 파싱 오류:', error);
      return null;
    }
  }
  
  return null;
}

/**
 * 로그인 상태 확인
 * @returns {boolean} 로그인 여부
 */
export function checkLoginStatus() {
  // Firebase Auth 확인
  if (typeof auth !== 'undefined' && auth && auth.currentUser) {
    return true;
  }
  
  // 로컬 스토리지 확인
  return !!localStorage.getItem('userInfo');
}

/**
 * 로그인 필요 시 리다이렉트
 * @param {string} redirectPage - 리다이렉트할 페이지
 */
export function redirectToLoginIfNeeded(redirectPage = 'game-login.html') {
  if (!checkLoginStatus()) {
    alert("로그인이 필요합니다. 로그인 페이지로 이동합니다.");
    window.location.href = `${redirectPage}?from=${encodeURIComponent(window.location.pathname)}`;
    return true;
  }
  return false;
}

