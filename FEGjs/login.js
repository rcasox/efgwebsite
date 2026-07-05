// 로그인 및 회원가입 페이지
import { 
  loginUser, 
  registerUser, 
  validateEmail, 
  validatePassword, 
  validateNickname 
} from "./auth-utils.js";

// 페이지 로드 시 초기화
document.addEventListener('DOMContentLoaded', () => {
  console.log('로그인 페이지 초기화 시작');
  
  // 이전 페이지 정보 저장
  savePreviousPage();
  
  // 폼 이벤트 리스너 등록
  setupFormListeners();
  
  // 탭 전환 기능 설정
  setupTabSwitching();
  
  // 입력 필드 포커스 효과
  setupInputFocusEffects();
  
  // Enter 키 이벤트 처리
  setupEnterKeyHandling();
  
  // 소셜 로그인 및 기타 버튼 이벤트
  setupAdditionalButtons();
});

// 이전 페이지 정보 저장
function savePreviousPage() {
  // URL 파라미터에서 이전 페이지 정보 확인
  const urlParams = new URLSearchParams(window.location.search);
  const fromPage = urlParams.get('from');
  const fromPremiumPopup = urlParams.get('fromPremiumPopup');
  
  if (fromPage) {
    sessionStorage.setItem('loginRedirectPage', fromPage);
    console.log('이전 페이지 정보 저장:', fromPage);
  } else {
    // referrer가 있으면 저장
    if (document.referrer && document.referrer !== window.location.href) {
      const referrer = new URL(document.referrer);
      if (referrer.pathname.includes('community') || referrer.pathname.includes('write')) {
        sessionStorage.setItem('loginRedirectPage', 'community');
        console.log('referrer에서 커뮤니티 페이지 감지');
      }
    }
  }
  
  // 프리미엄 팝업을 통해 온 경우 저장
  if (fromPremiumPopup === 'true') {
    sessionStorage.setItem('fromPremiumPopup', 'true');
    console.log('프리미엄 팝업을 통한 회원가입 플래그 저장');
  }
}

// 로그인 후 리다이렉트할 페이지 결정
function getRedirectPage() {
  const redirectPage = sessionStorage.getItem('loginRedirectPage');
  
  if (redirectPage === 'community' || redirectPage === 'write') {
    return '../FEGhtml/community.html';
  } else if (redirectPage === 'fotal') {
    return '../FEGhtml/fotal.html';
  } else if (redirectPage) {
    return redirectPage;
  } else {
    // 기본값은 홈페이지
    return '../FEGhtml/fotal.html';
  }
}

// 탭 전환 기능 설정
function setupTabSwitching() {
  const tabButtons = document.querySelectorAll('.tab-btn');
  
  tabButtons.forEach(btn => {
    btn.addEventListener('click', () => {
      const targetTab = btn.dataset.tab;
      console.log('탭 전환:', targetTab);
      
      // 탭 버튼 활성화
      tabButtons.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      
      // 폼 박스 전환
      const loginBox = document.getElementById('loginBox');
      const signupBox = document.getElementById('signupBox');
      
      if (targetTab === 'login') {
        loginBox.classList.add('active');
        signupBox.classList.remove('active');
      } else {
        signupBox.classList.add('active');
        loginBox.classList.remove('active');
      }
    });
  });
}

// 폼 이벤트 리스너 설정
function setupFormListeners() {
  // 로그인 폼
  const loginForm = document.getElementById('loginForm');
  if (loginForm) {
    console.log('로그인 폼 이벤트 리스너 등록');
    loginForm.addEventListener('submit', handleLogin);
  }
  // 로그인 폼이 없는 페이지는 정상이므로 오류 출력하지 않음

  // 회원가입 폼
  const signupForm = document.getElementById('signupForm');
  if (signupForm) {
    console.log('회원가입 폼 이벤트 리스너 등록');
    signupForm.addEventListener('submit', handleSignup);
  }
  // 회원가입 폼이 없는 페이지는 정상이므로 오류 출력하지 않음
}

// 로그인 처리
async function handleLogin(e) {
  e.preventDefault();
  console.log('로그인 시도');
  
  try {
    const email = document.getElementById('loginEmail').value.trim();
    const password = document.getElementById('loginPassword').value.trim();
    const rememberMeElement = document.getElementById('rememberMe');
    const rememberMe = rememberMeElement ? rememberMeElement.checked : false;

    // 유효성 검사
    if (!email) {
      showNotification('이메일을 입력해주세요.', 'error');
      return;
    }

    if (!password) {
      showNotification('비밀번호를 입력해주세요.', 'error');
      return;
    }

    if (!validateEmail(email)) {
      showNotification('올바른 이메일 형식을 입력해주세요.', 'error');
      return;
    }

    const passwordValidation = validatePassword(password);
    if (!passwordValidation.valid) {
      showNotification(passwordValidation.message, 'error');
      return;
    }

    // 로그인 시도
    const result = await loginUser(email, password);
    console.log('로그인 결과:', result);

    if (result.success) {
      // 로그인 상태 유지 설정
      if (rememberMe) {
        localStorage.setItem('rememberLogin', 'true');
      }
      
      // 리다이렉트할 페이지 결정
      const redirectPage = getRedirectPage();
      console.log('로그인 후 리다이렉트:', redirectPage);
      
      // 성공 후 바로 페이지로 이동
      window.location.href = redirectPage;
    } else {
      showNotification(result.error, 'error');
    }

  } catch (error) {
    // 오류 메시지만 사용자에게 표시, 콘솔 오류는 출력하지 않음
    const errorMessage = error.message || '로그인 처리 중 오류가 발생했습니다.';
    showNotification(errorMessage, 'error');
  }
}

// 회원가입 처리
async function handleSignup(e) {
  e.preventDefault();
  console.log('회원가입 시도');
  
  try {
    const nickname = document.getElementById('signupNickname').value.trim();
    const email = document.getElementById('signupEmail').value.trim();
    const password = document.getElementById('signupPassword').value.trim();
    const passwordConfirm = document.getElementById('signupPasswordConfirm').value.trim();
    const agreeTermsElement = document.getElementById('agreeTerms');
    const agreeTerms = agreeTermsElement ? agreeTermsElement.checked : false;

    // 유효성 검사
    if (!nickname) {
      showNotification('닉네임을 입력해주세요.', 'error');
      return;
    }

    if (!email) {
      showNotification('이메일을 입력해주세요.', 'error');
      return;
    }

    if (!password) {
      showNotification('비밀번호를 입력해주세요.', 'error');
      return;
    }

    if (!passwordConfirm) {
      showNotification('비밀번호 확인을 입력해주세요.', 'error');
      return;
    }

    if (password !== passwordConfirm) {
      showNotification('비밀번호가 일치하지 않습니다.', 'error');
      return;
    }

    if (!agreeTerms) {
      showNotification('이용약관에 동의해주세요.', 'error');
      return;
    }

    const nicknameValidation = validateNickname(nickname);
    if (!nicknameValidation.valid) {
      showNotification(nicknameValidation.message, 'error');
      return;
    }

    if (!validateEmail(email)) {
      showNotification('올바른 이메일 형식을 입력해주세요.', 'error');
      return;
    }

    const passwordValidation = validatePassword(password);
    if (!passwordValidation.valid) {
      showNotification(passwordValidation.message, 'error');
      return;
    }

    // 회원가입 시도
    showNotification('회원가입 중...', 'info');
    
    const result = await registerUser(email, password, nickname);
    console.log('회원가입 결과:', result);

    if (result.success) {
      showNotification(result.message, 'success');
      
      // 프리미엄 팝업을 통해 온 경우 Firebase에 저장
      const fromPremiumPopup = sessionStorage.getItem('fromPremiumPopup');
      if (fromPremiumPopup === 'true') {
        try {
          const { auth, db, doc, setDoc, serverTimestamp } = await import("./firebase-config.js");
          const user = auth.currentUser;
          if (user) {
            const userDocRef = doc(db, 'users', user.uid, 'profile', 'basic');
            await setDoc(userDocRef, {
              fromPremiumPopup: true,
              fromPremiumPopupAt: serverTimestamp()
            }, { merge: true });
            console.log('프리미엄 팝업을 통한 회원가입 플래그 저장 완료');
          }
        } catch (error) {
          console.error('프리미엄 팝업 플래그 저장 오류:', error);
        }
      }
      
      // 회원가입 성공 후 자동 로그인되므로 바로 리다이렉트
      setTimeout(() => {
        const redirectPage = getRedirectPage();
        const fromPremiumPopup = sessionStorage.getItem('fromPremiumPopup');
        // fotal.html로 리다이렉트하는 경우 signupSuccess 파라미터 추가
        if (redirectPage.includes('fotal.html') || redirectPage.includes('index.html')) {
          const separator = redirectPage.includes('?') ? '&' : '?';
          let redirectUrl = redirectPage + separator + 'signupSuccess=true';
          if (fromPremiumPopup === 'true') {
            redirectUrl += '&fromPremiumPopup=true';
          }
          window.location.href = redirectUrl;
        } else {
          let redirectUrl = redirectPage + '?signupSuccess=true';
          if (fromPremiumPopup === 'true') {
            redirectUrl += '&fromPremiumPopup=true';
          }
          window.location.href = redirectUrl;
        }
        // sessionStorage 정리
        sessionStorage.removeItem('fromPremiumPopup');
      }, 1500);
    } else {
      showNotification(result.error, 'error');
      
      // 제안사항이 있는 경우 추가 안내
      if (result.suggestion === '로그인') {
        setTimeout(() => {
          showNotification('이미 계정이 있으시다면 로그인 탭을 이용해주세요.', 'info');
        }, 2000);
      }
    }

  } catch (error) {
    console.error('회원가입 처리 중 오류:', error);
    showNotification('회원가입 처리 중 오류가 발생했습니다.', 'error');
  }
}

// 로그인 탭으로 전환
function switchToLoginTab() {
  const loginTab = document.querySelector('[data-tab="login"]');
  const signupTab = document.querySelector('[data-tab="register"]');
  const loginBox = document.getElementById('loginBox');
  const signupBox = document.getElementById('signupBox');

  if (loginTab && signupTab && loginBox && signupBox) {
    // 탭 버튼 활성화
    loginTab.classList.add('active');
    signupTab.classList.remove('active');
    
    // 폼 박스 전환
    loginBox.classList.add('active');
    signupBox.classList.remove('active');
    
    // 입력 필드 초기화
    document.getElementById('signupNickname').value = '';
    document.getElementById('signupEmail').value = '';
    document.getElementById('signupPassword').value = '';
    document.getElementById('signupPasswordConfirm').value = '';
    const agreeTermsElement = document.getElementById('agreeTerms');
    if (agreeTermsElement) {
      agreeTermsElement.checked = false;
    }
  }
}

// 입력 필드 포커스 효과 설정
function setupInputFocusEffects() {
  const inputs = document.querySelectorAll('input[type="email"], input[type="password"], input[type="text"]');
  
  inputs.forEach(input => {
    input.addEventListener('focus', () => {
      input.parentElement.classList.add('focused');
    });
    
    input.addEventListener('blur', () => {
      if (!input.value) {
        input.parentElement.classList.remove('focused');
      }
    });
  });
}

// Enter 키 이벤트 처리 설정
function setupEnterKeyHandling() {
  document.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') {
      const activeElement = document.activeElement;
      
      if (activeElement && activeElement.closest('#loginBox')) {
        // 로그인 폼에서 Enter 키
        const loginForm = document.getElementById('loginForm');
        if (loginForm) {
          loginForm.dispatchEvent(new Event('submit'));
        }
      } else if (activeElement && activeElement.closest('#signupBox')) {
        // 회원가입 폼에서 Enter 키
        const signupForm = document.getElementById('signupForm');
        if (signupForm) {
          signupForm.dispatchEvent(new Event('submit'));
        }
      }
    }
  });
}

// 추가 버튼들 이벤트 설정
function setupAdditionalButtons() {
  // Google 로그인
  const googleBtn = document.querySelector('.google-btn');
  if (googleBtn) {
    googleBtn.addEventListener('click', () => {
      showNotification('Google 로그인은 준비 중입니다.', 'info');
    });
  }

  // Facebook 로그인
  const facebookBtn = document.querySelector('.facebook-btn');
  if (facebookBtn) {
    facebookBtn.addEventListener('click', () => {
      showNotification('Facebook 로그인은 준비 중입니다.', 'info');
    });
  }

  // 비밀번호 찾기 링크
  const forgotPasswordLink = document.querySelector('.forgot-password');
  if (forgotPasswordLink) {
    forgotPasswordLink.addEventListener('click', (e) => {
      e.preventDefault();
      showNotification('비밀번호 찾기 기능은 준비 중입니다.', 'info');
    });
  }
}

// 알림 메시지 표시 (HTML의 showNotification 함수와 통합)
function showNotification(message, type = 'info') {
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

// 디버깅을 위한 전역 함수
window.debugAuth = {
  showNotification,
  handleLogin,
  handleSignup,
  switchToLoginTab,
  setupTabSwitching,
  getRedirectPage,
  savePreviousPage
};
