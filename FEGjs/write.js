// 게시글 작성/수정 페이지
import { 
  collection, 
  addDoc, 
  doc, 
  updateDoc, 
  serverTimestamp,
  onSnapshot,
  query,
  where,
  orderBy,
  deleteDoc
} from "https://www.gstatic.com/firebasejs/9.22.1/firebase-firestore.js";
import { db, auth } from "./firebase-config.js";

// XSS 방지를 위한 HTML 이스케이프 함수
function escapeHtml(text) {
    if (text == null) return '';
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

// 전역 변수
let currentUser = null;
let editId = null;

// 페이지 로드 시 초기화
document.addEventListener('DOMContentLoaded', async () => {
  // 사용자 인증 상태 확인
  auth.onAuthStateChanged((user) => {
    if (user) {
      currentUser = user.displayName || user.email;
      console.log('현재 사용자:', currentUser);
      // 로그인된 경우 사용자 정보 표시
      updateUserDisplay();
    } else {
      console.log('로그인되지 않음');
      // 로컬 스토리지에서 사용자 정보 확인
      const userInfo = localStorage.getItem('userInfo');
      if (userInfo) {
        try {
          const userData = JSON.parse(userInfo);
          currentUser = userData.displayName || userData.email;
          console.log('로컬 스토리지 사용자:', currentUser);
          updateUserDisplay();
        } catch (error) {
          console.error('로컬 스토리지 사용자 정보 파싱 오류:', error);
          currentUser = null;
          updateUserDisplay();
        }
      } else {
        currentUser = null;
        updateUserDisplay();
      }
    }
  });

  // 수정 모드인지 확인
  editId = sessionStorage.getItem("editPostId");
  if (editId) {
    const editContent = sessionStorage.getItem("editPostContent");
    if (editContent) {
      document.getElementById("content").value = editContent;
      document.getElementById("submitBtn").textContent = "수정하기";
    }
  }

  // 폼 제출 이벤트 리스너
  document.getElementById("postForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    
    // 로그인 체크 (Firebase 인증 상태와 로컬 스토리지 모두 확인)
    const isLoggedIn = auth.currentUser || localStorage.getItem('userInfo');
    if (!isLoggedIn) {
      alert("글을 작성하려면 로그인이 필요합니다. 로그인 페이지로 이동합니다.");
      // 이전 페이지 정보를 포함하여 게임 로그인 페이지로 이동
      window.location.href = 'game-login.html?from=write';
      return;
    }
    
    const submitBtn = document.getElementById("submitBtn");
    submitBtn.disabled = true;
    submitBtn.textContent = "처리 중...";

    try {
      const content = document.getElementById("content").value.trim();
      const nickname = currentUser; // 닉네임을 현재 로그인된 사용자 닉네임으로 설정

      if (!content) {
        alert("내용을 입력해주세요.");
        submitBtn.disabled = false;
        submitBtn.textContent = editId ? "수정하기" : "게시하기";
        return;
      }

      if (!nickname) { // 닉네임이 없으면 (로그인 안 된 경우)
        alert("닉네임을 입력해주세요."); // 이 경로는 로그인 체크로 인해 거의 발생하지 않음
        submitBtn.disabled = false;
        submitBtn.textContent = editId ? "수정하기" : "게시하기";
        return;
      }

      if (editId) {
        // 수정
        const postRef = doc(db, "posts", editId);
        await updateDoc(postRef, {
          content,
          nickname,
          lastModified: serverTimestamp()
        });
        sessionStorage.removeItem("editPostId");
        sessionStorage.removeItem("editPostContent");
        alert("게시글이 수정되었습니다!");
      } else {
        // 새 글 작성
        await addDoc(collection(db, "posts"), {
          authorId: auth.currentUser.uid, // 사용자 ID 추가
          nickname: nickname,
          content,
          likes: 0,
          likedBy: [],
          commentCount: 0,
          timestamp: serverTimestamp(),
          searchableContent: content.toLowerCase().split(" ")
        });
        alert("게시글이 등록되었습니다!");
      }
      window.location.href = "community.html";
    } catch (error) {
      console.error("글 저장 오류:", error);
      alert("글 저장에 실패했습니다. 다시 시도해주세요.");
      submitBtn.disabled = false;
      submitBtn.textContent = editId ? "수정하기" : "게시하기";
    }
  });
});

// 취소 버튼 처리
window.goBack = function() {
  const confirmed = confirm("작성 중인 내용이 사라집니다. 정말 취소하시겠습니까?");
  if (confirmed) {
    sessionStorage.removeItem("editPostId");
    sessionStorage.removeItem("editPostContent");
    window.location.href = "community.html";
  }
};

// 사용자 상태에 따른 UI 업데이트
function updateUserDisplay() {
  const userInfoDiv = document.getElementById('userInfo');
  const loginPromptDiv = document.getElementById('loginPrompt');
  
  if (currentUser) {
    // 로그인된 경우
    if (userInfoDiv) userInfoDiv.style.display = 'block';
    if (loginPromptDiv) loginPromptDiv.style.display = 'none';
    
    // 사용자 정보 표시
    if (userInfoDiv) {
      const safeCurrentUser = escapeHtml(currentUser);
      userInfoDiv.innerHTML = `
        <div class="user-info">
          <span class="user-name">👤 ${safeCurrentUser}</span>
          <button onclick="logout()" class="logout-btn">로그아웃</button>
        </div>
      `;
    }
  } else {
    // 로그인되지 않은 경우
    if (userInfoDiv) userInfoDiv.style.display = 'none';
    if (loginPromptDiv) loginPromptDiv.style.display = 'block';
    
    // 로그인 안내 표시
    if (loginPromptDiv) {
      loginPromptDiv.innerHTML = `
        <div class="login-prompt">
          <p>📝 글을 작성하려면 로그인이 필요합니다.</p>
          <div class="login-buttons">
            <button onclick="goToLogin()" class="login-btn">로그인하기</button>
            <button onclick="goToRegister()" class="register-btn">회원가입</button>
          </div>
        </div>
      `;
    }
  }
}

// 게임 로그인 페이지로 이동 (이전 페이지 정보 포함)
window.goToLogin = function() {
  window.location.href = 'game-login.html?from=write';
};

// 회원가입 페이지로 이동 (이전 페이지 정보 포함)
window.goToRegister = function() {
  window.location.href = 'register.html?from=write';
};

// 로그아웃
window.logout = async function() {
  try {
    await auth.signOut();
    alert('로그아웃되었습니다.');
    window.location.reload();
  } catch (error) {
    console.error('로그아웃 오류:', error);
    alert('로그아웃 중 오류가 발생했습니다.');
  }
};

// 댓글 리스너 unsubscribe 저장 (페이지별로 관리)
const commentUnsubscribes = new Map();

// 댓글 로드 함수
function loadComments(postId) {
  const commentList = document.getElementById(`comment-list-${postId}`);
  if (!commentList) return;

  // 기존 리스너 정리 (중복 방지)
  if (commentUnsubscribes.has(postId)) {
    const oldUnsubscribe = commentUnsubscribes.get(postId);
    if (typeof oldUnsubscribe === 'function') {
      oldUnsubscribe();
    }
    commentUnsubscribes.delete(postId);
  }

  const q = query(
    collection(db, "comments"),
    where("postId", "==", postId),
    orderBy("timestamp"),
    limit(100) // 최근 100개만 구독 (읽기 수 제한)
  );

  const unsubscribe = onSnapshot(q, (snapshot) => {
    commentList.innerHTML = "";
    snapshot.forEach((doc) => {
      const c = doc.data();
      const id = doc.id;

      const commentDiv = document.createElement("div");
      commentDiv.className = "comment-item";

      const canDelete = c.nickname === currentUser;

      // XSS 방지를 위한 이스케이프 처리
      const safeNickname = escapeHtml(c.nickname || '익명');
      const safeComment = escapeHtml(c.comment || '');

      commentDiv.innerHTML = `
        <strong>${safeNickname}</strong>: ${safeComment}
        ${canDelete ? `<button class="comment-delete" onclick="deleteComment('${id}')">🗑</button>` : ""}
      `;

      commentList.appendChild(commentDiv);
    });
  }, (error) => {
    console.error('댓글 로드 오류:', error);
    commentList.innerHTML = '<div style="text-align: center; padding: 10px; color: #999;">댓글을 불러오는 중 오류가 발생했습니다.</div>';
  });

  // unsubscribe 저장
  commentUnsubscribes.set(postId, unsubscribe);
}

// 페이지 언로드 시 모든 댓글 리스너 정리
window.addEventListener('beforeunload', () => {
  commentUnsubscribes.forEach((unsubscribe) => {
    if (typeof unsubscribe === 'function') {
      unsubscribe();
    }
  });
  commentUnsubscribes.clear();
});

// 댓글 삭제 함수
window.deleteComment = async function(commentId) {
  const confirmDelete = confirm("정말로 댓글을 삭제하시겠습니까?");
  if (!confirmDelete) return;

  try {
    await deleteDoc(doc(db, "comments", commentId));
    alert("댓글이 삭제되었습니다.");
  } catch (err) {
    console.error("댓글 삭제 실패:", err);
    alert("댓글 삭제에 실패했습니다.");
  }
};
