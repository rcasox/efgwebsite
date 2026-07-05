// Firebase SDK import - 에러 처리 및 재시도 로직 포함
let firebaseModules = null;
let currentUserNickname = null;
let currentPage = 1;
let postsPerPage = 10;
let lastVisible = null;
let currentSort = 'latest';
let currentCategory = 'all';
let searchQuery = '';

// Firebase 함수들을 전역으로 사용할 수 있도록 변수 선언
let auth, db, collection, query, where, orderBy, onSnapshot, doc, getDoc, updateDoc, deleteDoc, addDoc, setDoc, serverTimestamp, limit, startAfter, getDocs, onAuthStateChanged;

// ============================================
// 공통 유틸리티 함수 (중복 제거)
// ============================================

/**
 * XSS 방지를 위한 HTML 이스케이프 함수
 */
function escapeHtml(text) {
  if (text == null) return '';
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

/**
 * 타임스탬프를 상대 시간 문자열로 변환
 */
function formatTimestamp(timestamp) {
  if (!timestamp) return "방금 전";
  const date = timestamp.toDate ? timestamp.toDate() : timestamp;
  const now = new Date();
  const diffMin = Math.floor((now - date) / (1000 * 60));
  if (diffMin < 1) return "방금 전";
  if (diffMin < 60) return `${diffMin}분 전`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour}시간 전`;
  const diffDay = Math.floor(diffHour / 24);
  if (diffDay < 7) return `${diffDay}일 전`;
  return date.toLocaleDateString();
}

// 구독 상태 캐시 (같은 페이지 로드 중 중복 읽기 방지)
const subscriptionStatusCache = new Map();

// 관리자 이메일
const ADMIN_EMAIL = 'efg_korea@naver.com';

// 관리자 여부 확인 함수
function isAdminUser(email) {
  return email && email.toLowerCase() === ADMIN_EMAIL.toLowerCase();
}

// 사용자 이메일 확인 함수 (authorId를 통해)
async function getUserEmail(userId) {
  if (!userId || userId.startsWith('anonymous_')) {
    return null;
  }
  
  try {
    // 먼저 profile/basic에서 이메일 확인
    const userDocRef = doc(db, 'users', userId, 'profile', 'basic');
    const userDoc = await getDoc(userDocRef);
    if (userDoc.exists()) {
      const email = userDoc.data().email;
      if (email) {
        return email;
      }
    }
    
    // profile/basic에 이메일이 없으면 Firebase Auth에서 확인 시도
    // (하지만 클라이언트에서는 다른 사용자의 Auth 정보를 직접 가져올 수 없으므로 null 반환)
  } catch (error) {
    console.error('사용자 이메일 확인 오류:', error);
  }
  return null;
}

/**
 * 사용자 구독 상태 확인 함수 (캐싱 적용)
 */
async function checkUserSubscriptionStatus(userId) {
  if (!userId || userId.startsWith('anonymous_')) {
    return false;
  }
  
  // 캐시 확인
  if (subscriptionStatusCache.has(userId)) {
    return subscriptionStatusCache.get(userId);
  }
  
  try {
    const userDocRef = doc(db, 'users', userId, 'profile', 'basic');
    const userDoc = await getDoc(userDocRef);
    
    let isSubscribed = false;
    if (userDoc.exists()) {
      const userData = userDoc.data();
      // 구독 중이거나 무료 체험 중인 경우
      isSubscribed = userData.subscriptionStatus === 'premium' || userData.isFreeTrial === true;
    }
    
    // 캐시에 저장
    subscriptionStatusCache.set(userId, isSubscribed);
    return isSubscribed;
  } catch (error) {
    console.error('구독 상태 확인 오류:', error);
    subscriptionStatusCache.set(userId, false); // 오류 시 false 캐싱
    return false;
  }
}

/**
 * 배치로 구독 상태 확인 (여러 사용자 ID를 한 번에 처리)
 */
async function checkUserSubscriptionStatusBatch(userIds) {
  const uniqueUserIds = [...new Set(userIds.filter(id => id && !id.startsWith('anonymous_')))];
  const uncachedIds = uniqueUserIds.filter(id => !subscriptionStatusCache.has(id));
  
  if (uncachedIds.length === 0) {
    // 모두 캐시에 있으면 캐시에서 반환
    return uniqueUserIds.map(id => subscriptionStatusCache.get(id) || false);
  }
  
  // 캐시에 없는 ID들만 배치로 읽기
  const checks = uncachedIds.map(async (userId) => {
    try {
      const userDocRef = doc(db, 'users', userId, 'profile', 'basic');
      const userDoc = await getDoc(userDocRef);
      
      let isSubscribed = false;
      if (userDoc.exists()) {
        const userData = userDoc.data();
        isSubscribed = userData.subscriptionStatus === 'premium' || userData.isFreeTrial === true;
      }
      
      subscriptionStatusCache.set(userId, isSubscribed);
      return { userId, isSubscribed };
    } catch (error) {
      console.error(`구독 상태 확인 오류 (${userId}):`, error);
      subscriptionStatusCache.set(userId, false);
      return { userId, isSubscribed: false };
    }
  });
  
  const results = await Promise.all(checks);
  const resultMap = new Map(results.map(r => [r.userId, r.isSubscribed]));
  
  // 캐시된 결과와 합치기
  return uniqueUserIds.map(id => {
    if (resultMap.has(id)) {
      return resultMap.get(id);
    }
    return subscriptionStatusCache.get(id) || false;
  });
}

/**
 * 현재 사용자 닉네임 가져오기 (공통 유틸리티)
 * 캐시를 사용하여 성능 최적화
 */
function getCurrentUserNickname() {
  // 캐시된 닉네임이 있으면 반환
  if (currentUserNickname) {
    return currentUserNickname;
  }
  
  // Firebase Auth 상태 확인
  if (auth && auth.currentUser) {
    const user = auth.currentUser;
    const nickname = user.displayName || user.email?.split('@')[0] || user.email;
    currentUserNickname = nickname; // 캐시 저장
    return nickname;
  }
  
  // 로컬 스토리지에서 사용자 정보 확인
  const userInfo = localStorage.getItem('userInfo');
  if (userInfo) {
    try {
      const userData = JSON.parse(userInfo);
      const nickname = userData.displayName || userData.email?.split('@')[0] || userData.email;
      if (nickname) {
        currentUserNickname = nickname; // 캐시 저장
      }
      return nickname;
    } catch (error) {
      console.error('로컬 스토리지 사용자 정보 파싱 오류:', error);
    }
  }
  
  // v8 호환성 레이어 확인
  if (window.firebase && window.firebase.auth) {
    const authInstance = window.firebase.auth();
    if (authInstance.currentUser) {
      const user = authInstance.currentUser;
      const nickname = user.displayName || user.email?.split('@')[0] || user.email;
      currentUserNickname = nickname; // 캐시 저장
      return nickname;
    }
  }
  
  return null;
}

// 초기 로드 플래그
let isInitialLoad = true;

// 즉시 전역 함수들 정의 (DOM 로드 전에)
// 좋아요 기능 (하위 컬렉션 방식으로 변경 - 동시성 제어 및 보안 강화)
window.likePost = async function(postId, btn) {
  console.log('likePost 호출됨:', postId);
  
  // Firebase가 로드되지 않았다면 대기 및 재시도
  if (!db || !auth || !doc || !getDoc || !setDoc || !deleteDoc || !serverTimestamp) {
    console.log('Firebase 모듈이 아직 로드되지 않음, 로딩 시도 중...');
    
    // Firebase 모듈이 아직 로드되지 않았다면 로드 시도
    if (!firebaseModules) {
      const loaded = await loadFirebaseModules();
      if (!loaded) {
        alert('잠시 후 다시 시도해주세요.');
        return;
      }
    }
    
    // 모듈이 로드되었지만 변수에 할당되지 않았다면 할당
    if (firebaseModules && (!db || !auth || !doc || !getDoc || !setDoc || !deleteDoc || !serverTimestamp)) {
      try {
        ({ auth, db, collection, query, where, orderBy, onSnapshot, doc, getDoc, updateDoc, deleteDoc, addDoc, setDoc, serverTimestamp, limit, startAfter, getDocs, onAuthStateChanged } = firebaseModules);
        console.log('Firebase 모듈 변수 할당 완료');
      } catch (error) {
        console.error('Firebase 모듈 변수 할당 실패:', error);
        alert('잠시 후 다시 시도해주세요.');
        return;
      }
    }
    
    // 여전히 로드되지 않았다면 오류
    if (!db || !auth || !doc || !getDoc || !setDoc || !deleteDoc || !serverTimestamp) {
      console.error('Firebase 모듈 로드 실패:', { db: !!db, auth: !!auth, doc: !!doc, getDoc: !!getDoc, setDoc: !!setDoc, deleteDoc: !!deleteDoc, serverTimestamp: !!serverTimestamp });
      alert('잠시 후 다시 시도해주세요.');
      return;
    }
  }
  
  // 사용자 인증 상태 확인
  const currentUser = auth.currentUser;
  console.log('현재 인증된 사용자:', currentUser);
  
  if (!currentUser) {
    alert("좋아요를 누르려면 로그인이 필요합니다.");
    return;
  }
  
  const userId = currentUser.uid;
  const likeRef = doc(db, "posts", postId, "likes", userId);
  
  try {
    console.log('좋아요 처리 시작...');
    
    // 좋아요 문서 존재 여부 확인
    const likeDoc = await getDoc(likeRef);
    const hasLiked = likeDoc.exists();
    
    console.log('좋아요 상태:', { hasLiked, userId });

    if (hasLiked) {
      // 좋아요 취소: 하위 컬렉션 문서 삭제
      console.log('좋아요 취소 중...');
      await deleteDoc(likeRef);
      btn.classList.remove('liked');
      
      // 좋아요 수 업데이트 (하위 컬렉션에서 다시 집계)
      const newLikeCount = await getLikeCount(postId);
      const countElement = btn.querySelector('.count');
      if (countElement) {
        countElement.textContent = newLikeCount;
      }
      console.log('좋아요 취소 완료');
    } else {
      // 좋아요 추가: 하위 컬렉션에 문서 생성
      console.log('좋아요 추가 중...');
      await setDoc(likeRef, {
        userId: userId,
        createdAt: serverTimestamp()
      });
      btn.classList.add('liked');
      
      // 좋아요 수 업데이트 (하위 컬렉션에서 다시 집계)
      const newLikeCount = await getLikeCount(postId);
      const countElement = btn.querySelector('.count');
      if (countElement) {
        countElement.textContent = newLikeCount;
      }
      console.log('좋아요 추가 완료');
    }
  } catch (error) {
    console.error('좋아요 처리 실패:', error);
    console.error('에러 상세:', error.message);
    alert(`좋아요 처리에 실패했습니다: ${error.message}`);
  }
};

// 좋아요 수 집계 함수 (하위 컬렉션에서)
async function getLikeCount(postId) {
  try {
    if (!db || !collection || !getDocs) return 0;
    const likesRef = collection(db, "posts", postId, "likes");
    const likesSnapshot = await getDocs(likesRef);
    return likesSnapshot.size;
  } catch (error) {
    console.error('좋아요 수 집계 실패:', error);
    return 0;
  }
}

// 사용자가 좋아요를 눌렀는지 확인하는 함수
async function hasUserLiked(postId, userId) {
  try {
    if (!db || !doc || !getDoc || !userId) return false;
    const likeRef = doc(db, "posts", postId, "likes", userId);
    const likeDoc = await getDoc(likeRef);
    return likeDoc.exists();
  } catch (error) {
    console.error('좋아요 상태 확인 실패:', error);
    return false;
  }
}

window.toggleComments = function(postId) {
  console.log('toggleComments 호출됨:', postId);
  
  const commentSection = document.getElementById(`comment-section-${postId}`);
  if (!commentSection) {
    console.error(`댓글 섹션을 찾을 수 없습니다: comment-section-${postId}`);
    return;
  }

  const isHidden = commentSection.style.display === 'none' || commentSection.style.display === '';
  console.log(`댓글 섹션 현재 상태: ${commentSection.style.display}, 숨겨짐: ${isHidden}`);

  if (isHidden) {
    commentSection.style.display = 'block';
    console.log(`댓글 섹션 표시, 댓글 로딩 시작`);
    if (typeof loadComments === 'function') {
      loadComments(postId);
    }
  } else {
    commentSection.style.display = 'none';
    console.log(`댓글 섹션 숨김`);
  }
};

window.submitComment = async function(postId) {
  console.log('submitComment 호출됨:', postId);
  
  try {
    const input = document.getElementById(`comment-input-${postId}`);
    const commentText = input.value.trim();
    if (!commentText) {
      console.log('댓글 내용이 비어있음');
      return;
    }

    // Firebase가 로드되지 않았다면 대기
    if (!db || !auth) {
      console.log('Firebase 대기 중...');
      alert('잠시 후 다시 시도해주세요.');
      return;
    }

    // 사용자 인증 상태 확인
    const currentUser = auth.currentUser;
    console.log('현재 인증된 사용자:', currentUser);
    
    if (!currentUser) {
      alert("댓글을 작성하려면 로그인이 필요합니다.");
      return;
    }

    const userNickname = getCurrentUserNickname();
    console.log('현재 사용자 닉네임:', userNickname);
    
    if (!userNickname) {
      alert("사용자 정보를 찾을 수 없습니다. 다시 로그인해주세요.");
      return;
    }

    console.log('댓글 저장 시작...');
    
    // 게시글 존재 확인
    const postRef = doc(db, "posts", postId);
    const postSnap = await getDoc(postRef);
    
    if (!postSnap.exists()) {
      console.error('게시글을 찾을 수 없습니다:', postId);
      alert('게시글을 찾을 수 없습니다.');
      return;
    }
    
    const post = postSnap.data();

    // 댓글 생성
    console.log('댓글 데이터 저장 중...');
    await addDoc(collection(db, "comments"), {
      postId: postId,
      authorId: currentUser.uid,
      nickname: userNickname,
      comment: commentText,
      timestamp: serverTimestamp()
    });

    // 게시글의 댓글 수 업데이트
    console.log('댓글 수 업데이트 중...');
    await updateDoc(postRef, {
      commentCount: (post.commentCount || 0) + 1
    });

    console.log('댓글 저장 성공');
    input.value = '';
    
    // 댓글 섹션 자동으로 열기
    const commentSection = document.getElementById(`comment-section-${postId}`);
    if (commentSection) {
      commentSection.style.display = 'block';
    }
    
    // 댓글 목록 새로고침 (요소가 존재할 때만)
    if (typeof loadComments === 'function') {
      // 약간의 지연을 두어 DOM 업데이트 대기
      setTimeout(() => {
        loadComments(postId);
      }, 100);
    }
    
  } catch (error) {
    console.error("댓글 저장 실패:", error);
    console.error('에러 상세:', error.message);
    alert(`댓글 저장에 실패했습니다: ${error.message}`);
  }
};

// Firebase 모듈 로딩 함수
async function loadFirebaseModules() {
  try {
    const modules = await import("./firebase-config.js?v=" + Date.now());
    firebaseModules = modules;
    console.log('Firebase 모듈 로딩 성공');
    return true;
  } catch (error) {
    console.error('Firebase 모듈 로딩 실패:', error);
    return false;
  }
}

// Firebase 모듈 재시도 로딩
async function retryFirebaseLoad(maxRetries = 3) {
  for (let i = 0; i < maxRetries; i++) {
    console.log(`Firebase 모듈 로딩 재시도 ${i + 1}/${maxRetries}`);
    const success = await loadFirebaseModules();
    if (success) return true;
    
    // 재시도 전 대기
    await new Promise(resolve => setTimeout(resolve, 1000 * (i + 1)));
  }
  return false;
}

// DOM 요소 초기화
async function initializeCommunity() {
  // Firebase 모듈 로딩 확인
  if (!firebaseModules) {
    const firebaseLoaded = await retryFirebaseLoad();
    if (!firebaseLoaded) {
      console.error('Firebase 모듈을 로드할 수 없습니다.');
      showErrorMessage('서비스 연결에 실패했습니다. 페이지를 새로고침해주세요.');
      return;
    }
  }
  
  // Firebase 모듈에서 필요한 함수들 추출하여 전역 변수에 할당
  ({ auth, db, collection, query, where, orderBy, onSnapshot, doc, getDoc, updateDoc, deleteDoc, addDoc, setDoc, serverTimestamp, limit, startAfter, getDocs, onAuthStateChanged } = firebaseModules);

  try {
    // 검색 기능 초기화
    const searchInput = document.getElementById('search-input');
    const searchBtn = document.getElementById('search-btn');
    
    if (searchBtn && searchInput) {
      searchBtn.addEventListener('click', () => {
        searchQuery = searchInput.value.trim();
        resetAndLoadPosts();
      });

      searchInput.addEventListener('keypress', (e) => {
        if (e.key === 'Enter') {
          searchQuery = searchInput.value.trim();
          resetAndLoadPosts();
        }
      });
    }

    // 정렬 옵션 초기화
    const sortSelect = document.getElementById('sort-by');
    if (sortSelect) {
      sortSelect.addEventListener('change', () => {
        currentSort = sortSelect.value;
        resetAndLoadPosts();
      });
    }

    // 카테고리 필터 제거됨

    // 스크롤 버튼 초기화
    const scrollBtn = document.getElementById('scroll-to-top');
    if (scrollBtn) {
      window.addEventListener('scroll', () => {
        if (window.pageYOffset > 300) {
          scrollBtn.classList.add('visible');
        } else {
          scrollBtn.classList.remove('visible');
        }
      });

      scrollBtn.addEventListener('click', () => {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
    }

    // 글 작성 버튼 초기화
    setupWriteButton();
    
    // Firebase Auth 상태 감지 설정
    onAuthStateChanged(auth, (user) => {
      console.log('Auth 상태 변경됨:', user ? '로그인' : '로그아웃');
      
      if (user) {
        currentUserNickname = user.displayName || user.email;
        console.log('사용자 로그인:', currentUserNickname);
      } else {
        // 로컬 스토리지에서 사용자 정보 확인
        const userInfo = localStorage.getItem('userInfo');
        if (userInfo) {
          try {
            const userData = JSON.parse(userInfo);
            currentUserNickname = userData.displayName || userData.email;
            console.log('로컬 스토리지 사용자:', currentUserNickname);
          } catch (error) {
            console.error('로컬 스토리지 사용자 정보 파싱 오류:', error);
            currentUserNickname = null;
          }
        } else {
          currentUserNickname = null;
          console.log('사용자 로그아웃');
        }
      }
      
      // 초기 로드일 때만 게시글 로딩
      if (isInitialLoad) {
        console.log('초기 로드 - 게시글 로딩 시작');
        isInitialLoad = false;
        loadPosts();
      } else {
        console.log('사용자 상태 변경 - 게시글 새로고침 없음');
      }
    });
    
    // 초기 게시글 로딩 (onAuthStateChanged에서도 호출하므로 주석 처리)
    // loadPosts();
    
  } catch (error) {
    console.error('커뮤니티 초기화 오류:', error);
    showErrorMessage('페이지 초기화에 실패했습니다.');
  }
}

// 에러 메시지 표시
function showErrorMessage(message) {
  const postList = document.getElementById('post-list');
  if (postList) {
    postList.innerHTML = `
      <div class="error-message">
        <i class="fas fa-exclamation-triangle"></i>
        <p>${message}</p>
        <button onclick="location.reload()" class="retry-btn">다시 시도</button>
      </div>
    `;
  }
}

// 페이지 로드 시 초기화
document.addEventListener('DOMContentLoaded', async () => {
  try {
    console.log('DOM 로드 완료, Firebase 모듈 로딩 시작...');
    
    // Firebase 모듈 로딩
    const firebaseLoaded = await retryFirebaseLoad();
    if (!firebaseLoaded) {
      console.error('Firebase 모듈 로딩 실패');
      showErrorMessage('서비스 연결에 실패했습니다. 페이지를 새로고침해주세요.');
      return;
    }
    
    console.log('Firebase 모듈 로딩 성공, 커뮤니티 초기화 시작...');
    
    // 헤더 로딩 완료 후 커뮤니티 초기화
    setTimeout(() => {
      initializeCommunity();
    }, 300);
    
  } catch (error) {
    console.error('페이지 초기화 실패:', error);
    showErrorMessage('페이지 로딩에 실패했습니다. 새로고침해주세요.');
  }
});

// 페이지 완전 로드 후에도 확인 (백업)
window.addEventListener('load', () => {
  if (!firebaseModules) {
    console.log('백업 초기화 시작...');
    setTimeout(async () => {
      const firebaseLoaded = await retryFirebaseLoad();
      if (firebaseLoaded) {
        initializeCommunity();
      }
    }, 1000);
  }
});

// 글 작성 버튼 설정
function setupWriteButton() {
  const writeBtn = document.querySelector('.write-btn');
  if (writeBtn) {
    writeBtn.addEventListener('click', handleWriteButtonClick);
  }
}

// 글 작성 버튼 클릭 처리
function handleWriteButtonClick() {
  // 로그인 상태 확인 (Firebase 인증 상태와 로컬 스토리지 모두 확인)
  const isLoggedIn = currentUserNickname || localStorage.getItem('userInfo');
  
  if (isLoggedIn) {
    // 로그인된 경우 글 작성 페이지로 이동
    window.location.href = 'write.html';
  } else {
    // 로그인되지 않은 경우 게임 로그인 페이지로 이동 (이전 페이지 정보 포함)
    const confirmed = confirm('글을 작성하려면 로그인이 필요합니다. 로그인 페이지로 이동하시겠습니까?');
    if (confirmed) {
      window.location.href = 'game-login.html?from=community';
    }
  }
}

// getCurrentUserNickname 함수는 파일 상단의 공통 유틸리티로 이동됨 (중복 제거 완료)

// onAuthStateChanged는 initializeCommunity 함수에서 호출됨

function resetAndLoadPosts() {
  currentPage = 1;
  lastVisible = null;
  const postList = document.getElementById("post-list");
  postList.innerHTML = '<div id="loading-spinner" class="loading-spinner"><i class="fas fa-spinner fa-spin"></i></div>';
  loadPosts().catch(error => {
    console.error("게시글 로딩 중 오류 발생:", error);
    postList.innerHTML = '<div class="error-message">게시글을 불러오는 중 문제가 발생했습니다.</div>';
  });
}

// URL 파라미터에서 postId를 읽어서 해당 글을 찾아서 스크롤하는 함수
function scrollToPost(postId) {
  if (!postId) return;
  
  // 게시글이 로드될 때까지 대기
  const checkInterval = setInterval(() => {
    const postCard = document.querySelector(`[data-post-id="${postId}"]`);
    if (postCard) {
      clearInterval(checkInterval);
      postCard.scrollIntoView({ behavior: 'smooth', block: 'center' });
      // 강조 표시
      postCard.style.border = '3px solid #3498db';
      postCard.style.boxShadow = '0 0 20px rgba(52, 152, 219, 0.5)';
      setTimeout(() => {
        postCard.style.border = '';
        postCard.style.boxShadow = '';
      }, 3000);
    }
  }, 100);
  
  // 5초 후에도 찾지 못하면 중단
  setTimeout(() => {
    clearInterval(checkInterval);
  }, 5000);
}

async function loadPosts() {
  try {
    console.log('loadPosts 함수 시작');
    
    // Firebase 모듈 로딩 확인
    if (!db || !collection || !query || !orderBy || !getDocs) {
      console.log('Firebase 모듈이 아직 로드되지 않음, 대기 중...');
      return;
    }
    
    const postList = document.getElementById("post-list");
    if (!postList) {
      console.error('post-list 엘리먼트를 찾을 수 없음');
      return;
    }
    
    console.log('게시글 쿼리 생성 중...');
    // 최근 200개 게시글만 실시간 구독 (limit 추가로 읽기 수 대폭 감소)
    const postsRef = collection(db, "posts");
    
    // limit을 사용하여 최근 200개만 가져오기 (읽기 수 최적화)
    // 인덱스 오류 방지를 위해 orderBy는 사용하지 않음
    // 필터링과 정렬은 모두 클라이언트 사이드에서 처리
    let postsQuery;
    try {
      // limit만 적용 (orderBy 없이)
      postsQuery = query(postsRef, limit(200));
    } catch (error) {
      console.warn('query 생성 실패, 전체 구독:', error);
      postsQuery = postsRef;
    }
    
    const unsubscribe = onSnapshot(postsQuery, async (snapshot) => {
      // 로딩 스피너 제거
      const loadingSpinner = document.getElementById("loading-spinner");
      if (loadingSpinner) {
        loadingSpinner.remove();
      }

      if (currentPage === 1) {
        postList.innerHTML = "";
      }

      // 클라이언트 사이드 필터링 및 정렬 (항상 적용)
      let filteredDocs = [];
      snapshot.forEach((docSnap) => {
        const post = docSnap.data();
        const id = docSnap.id;

        if (!post) return; // 유효하지 않은 데이터는 건너뛰기

        // 카테고리 필터링 제거됨 (모든 카테고리 표시)

        // 검색어 필터링
        if (searchQuery) {
          const searchLower = searchQuery.toLowerCase();
          const contentLower = (post.content || '').toLowerCase();
          const titleLower = (post.title || '').toLowerCase();
          if (!contentLower.includes(searchLower) && !titleLower.includes(searchLower)) {
            return;
          }
        }

        filteredDocs.push({ id, post, docSnap });
      });

      // 클라이언트 사이드 정렬
      // 주의: popular 정렬은 좋아요 수를 하위 컬렉션에서 집계해야 하므로
      // 게시글 로드 후 정렬하도록 변경 (아래에서 처리)
      switch(currentSort) {
        case 'popular':
          // 좋아요 수는 하위 컬렉션에서 집계하므로 게시글 로드 후 정렬
          // 여기서는 기본 정렬만 수행
          break;
        case 'comments':
          filteredDocs.sort((a, b) => (b.post.commentCount || 0) - (a.post.commentCount || 0));
          break;
        default:
          // timestamp로 정렬 (이미 서버에서 정렬됨, 하지만 클라이언트에서도 정렬)
          filteredDocs.sort((a, b) => {
            const aTime = a.post.timestamp?.toMillis ? a.post.timestamp.toMillis() : 0;
            const bTime = b.post.timestamp?.toMillis ? b.post.timestamp.toMillis() : 0;
            return bTime - aTime;
          });
          break;
      }

      // 페이지네이션 적용
      const startIndex = (currentPage - 1) * postsPerPage;
      const endIndex = startIndex + postsPerPage;
      const paginatedDocs = filteredDocs.slice(startIndex, endIndex);

      if (paginatedDocs.length === 0) {
        if (currentPage === 1) {
          if (searchQuery) {
            postList.innerHTML = '<div class="no-posts">검색 결과가 없습니다.</div>';
          } else {
            postList.innerHTML = '<div class="no-posts">게시글이 없습니다.</div>';
          }
        }
        return;
      }

      // lastVisible 업데이트 (페이지네이션용)
      if (filteredDocs.length > endIndex) {
        lastVisible = snapshot.docs[snapshot.docs.length - 1];
      } else {
        lastVisible = null;
      }

      // 게시글과 좋아요 정보를 병렬로 로드 (성능 최적화)
      // onSnapshot 콜백 내에서 비동기 작업을 처리하기 위해 즉시 실행 함수 사용
      (async () => {
        try {
          // 먼저 모든 게시글의 좋아요 정보와 구독 상태를 배치로 가져오기
          const authorIds = paginatedDocs
            .map(item => item.post.authorId)
            .filter(id => id && !id.startsWith('anonymous_'));
          
          // 구독 상태를 배치로 확인
          const subscriptionStatuses = authorIds.length > 0 
            ? await checkUserSubscriptionStatusBatch(authorIds).catch(() => authorIds.map(() => false))
            : [];
          const subscriptionMap = new Map();
          authorIds.forEach((authorId, index) => {
            subscriptionMap.set(authorId, subscriptionStatuses[index] || false);
          });
          
          // 관리자 여부 확인 (이메일을 배치로 가져오기)
          const adminEmailMap = new Map();
          if (authorIds.length > 0) {
            const emailChecks = authorIds.map(async (authorId) => {
              const email = await getUserEmail(authorId);
              const isAdmin = isAdminUser(email);
              if (isAdmin) {
                console.log('관리자 확인:', authorId, email);
              }
              return { authorId, email, isAdmin };
            });
            const emailResults = await Promise.all(emailChecks);
            emailResults.forEach(({ authorId, email, isAdmin }) => {
              adminEmailMap.set(authorId, isAdmin);
              if (isAdmin) {
                console.log('관리자 맵에 추가:', authorId, email);
              }
            });
          }
          
          const postsWithLikes = await Promise.all(
            paginatedDocs.map(async (item) => {
              const post = item.post;
              const id = item.id;
              const currentUserId = auth.currentUser?.uid || null;
              
              // 좋아요 수와 좋아요 상태를 병렬로 가져오기 (오류 시 기본값 사용)
              let likeCount = 0;
              let userLiked = false;
              let isSubscribed = false;
              
              try {
                const [countResult, likedResult] = await Promise.all([
                  getLikeCount(id).catch(() => 0),
                  currentUserId ? hasUserLiked(id, currentUserId).catch(() => false) : Promise.resolve(false)
                ]);
                likeCount = countResult || 0;
                userLiked = likedResult || false;
                // 구독 상태는 배치로 가져온 결과 사용
                isSubscribed = post.authorId ? (subscriptionMap.get(post.authorId) || false) : false;
              } catch (error) {
                // 권한 오류 시 기존 게시글 데이터의 likes 필드 사용 (하위 호환성)
                console.warn(`게시글 ${id}의 좋아요 정보 로드 실패, 기본값 사용:`, error);
                likeCount = post.likes || 0;
                userLiked = (post.likedBy || []).includes(getCurrentUserNickname());
                isSubscribed = post.authorId ? (subscriptionMap.get(post.authorId) || false) : false;
              }
              
              return {
                id,
                post,
                likeCount,
                userLiked,
                isSubscribed,
                isAdmin: post.authorId ? (adminEmailMap.get(post.authorId) || false) : false
              };
            })
          );

          // popular 정렬인 경우 좋아요 수로 재정렬
          if (currentSort === 'popular') {
            postsWithLikes.sort((a, b) => b.likeCount - a.likeCount);
          }

          postsWithLikes.forEach(({ id, post, likeCount, userLiked, isSubscribed, isAdmin }) => {
        const div = document.createElement("div");
        div.className = "post-card";
        div.setAttribute("data-post-id", id); // postId를 data 속성으로 추가

        div.innerHTML = `
          <div class="post-header">
            <div class="post-info">
              <div class="nickname">
                ${escapeHtml(post.nickname || '익명')}
                ${isAdmin ? '<span class="admin-badge">관리자</span>' : ''}
                ${isSubscribed ? '<span class="subscription-badge"><i class="fas fa-crown"></i></span>' : ''}
              </div>
              <div class="timestamp">${formatTimestamp(post.timestamp)}</div>
            </div>
            ${post.authorId === (auth.currentUser?.uid || null) ? 
              `<div class="post-actions-menu" style="display: flex; gap: 5px; align-items: center;">
                <button onclick="event.stopPropagation(); editPostFromCommunity('${id}', \`${(post.content || '').replace(/`/g, '\\`').replace(/\$/g, '\\$')}\`)" 
                        style="padding: 5px 10px; background: #3498db; color: white; border: none; border-radius: 4px; cursor: pointer; font-size: 0.8em; transition: all 0.3s ease;"
                        onmouseover="this.style.backgroundColor='#2980b9';"
                        onmouseout="this.style.backgroundColor='#3498db';">
                  <i class="fas fa-edit"></i> 수정
                </button>
                <button onclick="event.stopPropagation(); deletePostFromCommunity('${id}')" 
                        style="padding: 5px 10px; background: #e74c3c; color: white; border: none; border-radius: 4px; cursor: pointer; font-size: 0.8em; transition: all 0.3s ease;"
                        onmouseover="this.style.backgroundColor='#c0392b';"
                        onmouseout="this.style.backgroundColor='#e74c3c';">
                  <i class="fas fa-trash"></i> 삭제
                </button>
              </div>` : 
              ""
            }
          </div>
          <div class="post-content">${escapeHtml(post.content || '')}</div>
          <div class="post-actions">
            <button class="action-btn like-btn ${userLiked ? 'liked' : ''}" 
                    onclick="likePost('${id}', this)">
              <i class="fas fa-heart"></i> 
              <span class="count">${likeCount}</span>
            </button>
            <button class="action-btn comment-btn" onclick="toggleComments('${id}')">
              <i class="fas fa-comment"></i>
              <span class="count">${post.commentCount || 0}</span>
            </button>
          </div>
          <div class="comment-section" id="comment-section-${id}" style="display: none;">
            <div class="comment-box">
              <input type="text" placeholder="댓글을 입력하세요" id="comment-input-${id}" />
              <button onclick="submitComment('${id}')">
                <i class="fas fa-paper-plane"></i>
              </button>
            </div>
            <div class="comment-list" id="comment-list-${id}"></div>
          </div>
        `;

        postList.appendChild(div);
        });

        updatePagination();
        
        // URL 파라미터에서 postId를 읽어서 해당 글으로 스크롤
        const urlParams = new URLSearchParams(window.location.search);
        const postId = urlParams.get('postId');
        if (postId) {
          console.log('URL 파라미터에서 postId 발견:', postId);
          // 게시글이 렌더링된 후 스크롤
          setTimeout(() => {
            scrollToPost(postId);
          }, 500);
        }
        } catch (error) {
          console.error('게시글 로드 중 오류:', error);
          // 오류 발생 시에도 기본 게시글 정보는 표시
          paginatedDocs.forEach((item) => {
            const post = item.post;
            const id = item.id;
            const div = document.createElement("div");
            div.className = "post-card";
            div.setAttribute("data-post-id", id);
            div.innerHTML = `
              <div class="post-header">
                <div class="post-info">
                  <div class="nickname">${escapeHtml(post.nickname || '익명')}</div>
                  <div class="timestamp">${formatTimestamp(post.timestamp)}</div>
                </div>
              </div>
              <div class="post-content">${escapeHtml(post.content || '')}</div>
              <div class="post-actions">
                <button class="action-btn like-btn" onclick="likePost('${id}', this)">
                  <i class="fas fa-heart"></i> 
                  <span class="count">${post.likes || 0}</span>
                </button>
                <button class="action-btn comment-btn" onclick="toggleComments('${id}')">
                  <i class="fas fa-comment"></i>
                  <span class="count">${post.commentCount || 0}</span>
                </button>
              </div>
            `;
            postList.appendChild(div);
          });
        }
      })(); // 즉시 실행 비동기 함수 종료
    }, (error) => {
      // 에러 처리
      console.error("게시글 로딩 중 오류 발생:", error);
      const loadingSpinner = document.getElementById("loading-spinner");
      if (loadingSpinner) {
        loadingSpinner.remove();
      }
      const postList = document.getElementById("post-list");
      if (postList) {
        postList.innerHTML = '<div class="error-message">게시글을 불러오는 중 문제가 발생했습니다. 페이지를 새로고침해주세요.</div>';
      }
    });

    // 컴포넌트가 언마운트될 때 구독 해제
    return () => unsubscribe();
  } catch (error) {
    console.error("게시글 로딩 중 오류 발생:", error);
    const postList = document.getElementById("post-list");
    const loadingSpinner = document.getElementById("loading-spinner");
    if (loadingSpinner) {
      loadingSpinner.remove();
    }
    postList.innerHTML = '<div class="error-message">게시글을 불러오는 중 문제가 발생했습니다.</div>';
  }
}

// 페이지네이션 업데이트
function updatePagination() {
  const pagination = document.querySelector('.pagination');
  const prevBtn = document.getElementById('prev-page');
  const nextBtn = document.getElementById('next-page');
  const pageNumbers = document.getElementById('page-numbers');

  prevBtn.disabled = currentPage === 1;
  
  prevBtn.addEventListener('click', () => {
    if (currentPage > 1) {
      currentPage--;
      loadPosts();
    }
  });

  nextBtn.addEventListener('click', () => {
    currentPage++;
    loadPosts();
  });

  // 페이지 번호 업데이트
  pageNumbers.innerHTML = `<span>페이지 ${currentPage}</span>`;
}

// 모든 댓글 표시 함수
window.showAllComments = function(postId) {
  loadComments(postId, true);
};

// 중복 함수 제거됨 (상단 241번 줄에서 정의)

// 댓글 로드 함수
async function loadComments(postId, showAll = false) {
  console.log(`=== 댓글 로딩 시작: ${postId} ===`);
  
  try {
    const commentList = document.getElementById(`comment-list-${postId}`);
    if (!commentList) {
      // 요소가 없으면 조용히 반환 (오류 로그 제거)
      // 댓글 섹션이 아직 열리지 않았거나 DOM이 업데이트되지 않은 경우
      return;
    }

    console.log(`댓글 목록 요소 찾음:`, commentList);

    // 로딩 표시
    commentList.innerHTML = '<div class="comment-loading">댓글을 불러오는 중...</div>';

    // timestamp 필드가 null일 수 있으므로 기본 쿼리 사용
    let q;
    try {
      q = query(
        collection(db, "comments"),
        where("postId", "==", postId),
        orderBy("timestamp", "asc"),
        limit(100) // 최근 100개 댓글만 (읽기 수 제한)
      );
    } catch (error) {
      // timestamp 인덱스 문제가 있으면 기본 쿼리 사용 (limit 추가)
      console.log("timestamp 정렬 실패, 기본 쿼리 사용:", error);
      q = query(
        collection(db, "comments"),
        where("postId", "==", postId),
        limit(100) // 최근 100개 댓글만 (읽기 수 제한)
      );
    }

    const snapshot = await getDocs(q);
    const comments = [];
    
    snapshot.forEach((doc) => {
      const c = doc.data();
      const id = doc.id;
      if (c.postId === postId) { // 추가 검증
        comments.push({ ...c, id });
      }
    });

    // timestamp가 있는 경우에만 정렬
    if (comments.length > 0 && comments[0].timestamp) {
      comments.sort((a, b) => {
        const timeA = a.timestamp?.toDate ? a.timestamp.toDate() : new Date(a.timestamp || 0);
        const timeB = b.timestamp?.toDate ? b.timestamp.toDate() : new Date(b.timestamp || 0);
        return timeA - timeB;
      });
    }

    console.log(`게시글 ${postId}의 댓글 ${comments.length}개 로드됨:`, comments);

    // 댓글 표시 로직
    let displayComments = comments;
    let hasMore = false;

    if (!showAll && comments.length > 2) {
      displayComments = comments.slice(0, 2);
      hasMore = true;
    }

    // 댓글 목록 렌더링
    commentList.innerHTML = "";
    
    if (comments.length === 0) {
      commentList.innerHTML = '<div class="no-comments">아직 댓글이 없습니다.</div>';
      return;
    }

    // 댓글 작성자들의 구독 상태를 병렬로 확인
    // 댓글 작성자들의 구독 상태를 배치로 확인
    const commentAuthorIds = displayComments
      .map(c => c.authorId)
      .filter(id => id && !id.startsWith('anonymous_'));
    
    const commentSubscriptionStatuses = commentAuthorIds.length > 0
      ? await checkUserSubscriptionStatusBatch(commentAuthorIds).catch(() => commentAuthorIds.map(() => false))
      : [];
    const commentSubscriptionMap = new Map();
    commentAuthorIds.forEach((authorId, index) => {
      commentSubscriptionMap.set(authorId, commentSubscriptionStatuses[index] || false);
    });
    
    // 댓글 작성자들의 관리자 여부 확인
    const commentAdminMap = new Map();
    if (commentAuthorIds.length > 0) {
      const emailChecks = commentAuthorIds.map(async (authorId) => {
        const email = await getUserEmail(authorId);
        return { authorId, isAdmin: isAdminUser(email) };
      });
      const emailResults = await Promise.all(emailChecks);
      emailResults.forEach(({ authorId, isAdmin }) => {
        commentAdminMap.set(authorId, isAdmin);
      });
    }
    
    const commentsWithSubscription = displayComments.map((c) => {
      const isSubscribed = c.authorId ? (commentSubscriptionMap.get(c.authorId) || false) : false;
      const isAdmin = c.authorId ? (commentAdminMap.get(c.authorId) || false) : false;
      return { ...c, isSubscribed, isAdmin };
    });

    commentsWithSubscription.forEach((c) => {
      const commentDiv = document.createElement("div");
      commentDiv.className = "comment-item";

      const canDelete = c.authorId === (auth.currentUser?.uid || 'anonymous');

      commentDiv.innerHTML = `
        <div class="comment-content">
          <strong class="comment-nickname">
            ${escapeHtml(c.nickname || '알 수 없음')}
            ${c.isAdmin ? '<span class="admin-badge">관리자</span>' : ''}
            ${c.isSubscribed ? '<span class="subscription-badge"><i class="fas fa-crown"></i></span>' : ''}
          </strong>
          <span class="comment-text">${escapeHtml(c.comment || '')}</span>
          ${canDelete ? `<button class="comment-delete" onclick="deleteComment('${c.id}', '${postId}')">🗑</button>` : ""}
        </div>
        <div class="comment-timestamp">${c.timestamp ? formatTimestamp(c.timestamp) : '시간 정보 없음'}</div>
      `;

      commentList.appendChild(commentDiv);
    });

    // 더보기 버튼 처리
    if (hasMore && !showAll) {
      const showMoreDiv = document.createElement("div");
      showMoreDiv.className = "show-more-container";
      showMoreDiv.innerHTML = `
        <button class="show-more-btn" onclick="showAllComments('${postId}')">
          댓글 ${comments.length - 2}개 더보기
        </button>
      `;
      commentList.appendChild(showMoreDiv);
    }

  } catch (error) {
    console.error("댓글 로딩 중 오류:", error);
    const commentList = document.getElementById(`comment-list-${postId}`);
    if (commentList) {
      // XSS 방지를 위한 이스케이프 처리
      const escapedError = escapeHtml(error.message || '알 수 없는 오류');
      commentList.innerHTML = '<div class="comment-error">댓글을 불러오는 중 오류가 발생했습니다: ' + escapedError + '</div>';
    }
  }
}

window.deleteComment = async function(commentId, postId) {
  try {
    const sure = confirm("정말로 이 댓글을 삭제하시겠습니까?");
    if (!sure) return;

    // 댓글 데이터 확인
    const commentRef = doc(db, "comments", commentId);
    const commentSnap = await getDoc(commentRef);
    const comment = commentSnap.data();

    if (!comment) {
      alert("댓글을 찾을 수 없습니다.");
      return;
    }

    // 본인 댓글인지 확인
    const currentUserId = auth.currentUser?.uid || 'anonymous';
    if (comment.authorId !== currentUserId) {
      alert("본인이 작성한 댓글만 삭제할 수 있습니다.");
      return;
    }

    const postRef = doc(db, "posts", postId);
    const postSnap = await getDoc(postRef);
    const post = postSnap.data();

    await Promise.all([
      deleteDoc(commentRef),
      updateDoc(postRef, {
        commentCount: Math.max((post.commentCount || 0) - 1, 0)
      })
    ]);

    // 댓글 삭제 후 해당 게시글의 댓글을 다시 로드
    loadComments(postId);
    
    // 게시글의 댓글 수도 업데이트
    const commentBtn = document.querySelector(`#comment-section-${postId} .comment-btn .count`);
    if (commentBtn) {
      const newCount = Math.max((post.commentCount || 0) - 1, 0);
      commentBtn.textContent = newCount;
    }

  } catch (error) {
    console.error("댓글 삭제 실패:", error);
    alert("댓글 삭제에 실패했습니다: " + error.message);
  }
};

window.toggleCommentMenu = function(commentId) {
  const menu = document.getElementById(`comment-menu-${commentId}`);
  const allMenus = document.querySelectorAll('.comment-menu');
  
  allMenus.forEach(m => {
    if (m.id !== `comment-menu-${commentId}`) {
      m.style.display = 'none';
    }
  });

  menu.style.display = menu.style.display === 'none' ? 'block' : 'none';
};

// formatTimestamp 함수는 파일 상단의 공통 유틸리티로 이동됨 (중복 제거)

window.goToProfile = function(nickname) {
  window.location.href = `profile.html?nickname=${encodeURIComponent(nickname)}`;
};

// 게시글 삭제 함수
window.deletePost = async function(postId) {
  try {
    await deleteDoc(doc(db, "posts", postId));
    alert("게시글이 삭제되었습니다.");
    // 페이지 새로고침
    window.location.reload();
  } catch (error) {
    console.error("게시글 삭제 실패:", error);
    alert("게시글 삭제에 실패했습니다.");
  }
};

// 게시글 수정 함수 (커뮤니티 페이지용)
window.editPostFromCommunity = function(postId, content) {
  sessionStorage.setItem("editPostId", postId);
  sessionStorage.setItem("editPostContent", content);
  window.location.href = 'write.html';
};

// 게시글 삭제 함수 (커뮤니티 페이지용)
window.deletePostFromCommunity = async function(postId) {
  try {
    if (!confirm('정말로 이 게시글을 삭제하시겠습니까?')) {
      return;
    }

    await deleteDoc(doc(db, "posts", postId));
    alert("게시글이 삭제되었습니다.");
    
    // 페이지 새로고침
    window.location.reload();
  } catch (error) {
    console.error("게시글 삭제 실패:", error);
    alert("게시글 삭제에 실패했습니다: " + error.message);
  }
};

// 기존 함수 유지 (하위 호환성)
window.showPostMenu = function(postId, content) {
  const options = ['수정', '삭제'];
  const choice = prompt(`게시글 옵션을 선택하세요:\n${options.map((opt, index) => `${index + 1}. ${opt}`).join('\n')}`);
  
  if (choice === '1') {
    // 수정
    editPostFromCommunity(postId, content);
  } else if (choice === '2') {
    // 삭제
    deletePostFromCommunity(postId);
  }
};
