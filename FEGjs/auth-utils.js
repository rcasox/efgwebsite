// 사용자 인증 관리 유틸리티
import { 
  signInWithEmailAndPassword, 
  createUserWithEmailAndPassword, 
  updateProfile,
  signOut,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/9.22.1/firebase-auth.js";
import { doc, setDoc, getDoc, serverTimestamp } from "https://www.gstatic.com/firebasejs/9.22.1/firebase-firestore.js";
import { auth, db } from "./firebase-config.js";

// 에러 메시지 한국어 변환
const errorMessages = {
  'auth/user-not-found': '등록되지 않은 이메일입니다.',
  'auth/wrong-password': '비밀번호가 올바르지 않습니다.',
  'auth/email-already-in-use': '이미 사용 중인 이메일입니다.',
  'auth/weak-password': '비밀번호가 너무 약합니다.',
  'auth/invalid-email': '올바르지 않은 이메일 형식입니다.',
  'auth/too-many-requests': '너무 많은 로그인 시도가 있었습니다. 잠시 후 다시 시도해주세요.',
  'auth/network-request-failed': '네트워크 연결을 확인해주세요.',
  'default': '알 수 없는 오류가 발생했습니다.'
};

// 에러 메시지 변환 함수
function getErrorMessage(errorCode) {
  return errorMessages[errorCode] || errorMessages['default'];
}

// 로그인 함수
export async function loginUser(email, password) {
  try {
    const userCredential = await signInWithEmailAndPassword(auth, email, password);
    const user = userCredential.user;
    
    // 마지막 로그인 시간 업데이트
    await updateLastLoginTime(user.uid);
    
    return {
      success: true,
      user: {
        uid: user.uid,
        email: user.email,
        displayName: user.displayName
      },
      message: '로그인 성공!'
    };
    
  } catch (error) {
    console.error('로그인 오류:', error);
    return {
      success: false,
      error: getErrorMessage(error.code),
      code: error.code
    };
  }
}

// 회원가입 함수
export async function registerUser(email, password, nickname) {
  try {
    // 이메일 중복 체크 (Firebase Auth에서 자동으로 처리되지만, 더 나은 사용자 경험을 위해)
    const userCredential = await createUserWithEmailAndPassword(auth, email, password);
    const user = userCredential.user;
    
    // 프로필 업데이트
    await updateProfile(user, { displayName: nickname });
    
    // 사용자 프로필 문서 생성
    await createUserProfile(user.uid, {
      nickname,
      email,
      createdAt: serverTimestamp(),
      lastLogin: serverTimestamp(),
      level: 1,
      currentExp: 0,
      maxExp: 100
    });
    
    return {
      success: true,
      user: {
        uid: user.uid,
        email: user.email,
        displayName: nickname
      },
      message: '회원가입 성공!'
    };
    
  } catch (error) {
    console.error('회원가입 오류:', error);
    
    // 특정 오류에 대한 더 자세한 안내
    if (error.code === 'auth/email-already-in-use') {
      return {
        success: false,
        error: '이미 사용 중인 이메일입니다. 다른 이메일을 사용하거나 로그인을 시도해주세요.',
        code: error.code,
        suggestion: '로그인'
      };
    }
    
    if (error.code === 'auth/weak-password') {
      return {
        success: false,
        error: '비밀번호가 너무 약합니다. 영문, 숫자, 특수문자를 조합하여 8자 이상으로 설정해주세요.',
        code: error.code,
        suggestion: '비밀번호 변경'
      };
    }
    
    return {
      success: false,
      error: getErrorMessage(error.code),
      code: error.code
    };
  }
}

// 로그아웃 함수
export async function logoutUser() {
  try {
    await signOut(auth);
    return {
      success: true,
      message: '로그아웃 되었습니다.'
    };
  } catch (error) {
    console.error('로그아웃 오류:', error);
    return {
      success: false,
      error: '로그아웃 중 오류가 발생했습니다.'
    };
  }
}

// 사용자 프로필 생성
async function createUserProfile(userId, profileData) {
  try {
    const userProfileRef = doc(db, 'users', userId, 'profile', 'basic');
    await setDoc(userProfileRef, profileData);
    
    // 기본 게임 통계 초기화
    const gameIds = ['cosmos_hero', 'fruit_game', 'shape_game', 'ball_game'];
    await Promise.all(gameIds.map(async (gameId) => {
      const gameStatsRef = doc(db, 'users', userId, 'gameRecords', gameId);
      await setDoc(gameStatsRef, {
        totalGames: 0,
        totalScore: 0,
        bestScore: 0,
        averageScore: 0,
        firstPlayed: serverTimestamp(),
        lastPlayed: null
      });
    }));
    
  } catch (error) {
    console.error('사용자 프로필 생성 오류:', error);
    throw error;
  }
}

// 마지막 로그인 시간 업데이트
async function updateLastLoginTime(userId) {
  try {
    const userProfileRef = doc(db, 'users', userId, 'profile', 'basic');
    await setDoc(userProfileRef, {
      lastLogin: serverTimestamp()
    }, { merge: true });
  } catch (error) {
    console.error('로그인 시간 업데이트 오류:', error);
    // 로그인 시간 업데이트 실패는 로그인을 막지 않음
  }
}

// 현재 사용자 정보 가져오기
export function getCurrentUser() {
  return auth.currentUser;
}

// 인증 상태 변경 감지
export function onAuthStateChange(callback) {
  return onAuthStateChanged(auth, callback);
}

// 사용자 프로필 정보 가져오기
export async function getUserProfile(userId) {
  try {
    const profileRef = doc(db, 'users', userId, 'profile', 'basic');
    const profileDoc = await getDoc(profileRef);
    
    if (profileDoc.exists()) {
      return profileDoc.data();
    } else {
      return null;
    }
  } catch (error) {
    console.error('사용자 프로필 조회 오류:', error);
    return null;
  }
}

// 이메일 유효성 검사
export function validateEmail(email) {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email);
}

// 비밀번호 유효성 검사 (보안 강화: 8자 이상)
export function validatePassword(password) {
  if (password.length < 8) {
    return { valid: false, message: '비밀번호는 최소 8자 이상이어야 합니다.' };
  }
  
  if (password.length > 128) {
    return { valid: false, message: '비밀번호는 128자 이하여야 합니다.' };
  }
  
  // 비밀번호 강도 검사 (선택사항이지만 권장)
  const hasNumber = /\d/.test(password);
  const hasLetter = /[a-zA-Z가-힣]/.test(password);
  
  if (!hasNumber || !hasLetter) {
    return { 
      valid: false, 
      message: '비밀번호는 영문/한글과 숫자를 조합하여 8자 이상이어야 합니다.' 
    };
  }
  
  return { valid: true, message: '유효한 비밀번호입니다.' };
}

// 닉네임 유효성 검사
export function validateNickname(nickname) {
  if (!nickname || nickname.trim().length === 0) {
    return { valid: false, message: '닉네임을 입력해주세요.' };
  }
  
  if (nickname.trim().length < 2) {
    return { valid: false, message: '닉네임은 최소 2자 이상이어야 합니다.' };
  }
  
  if (nickname.trim().length > 20) {
    return { valid: false, message: '닉네임은 20자 이하여야 합니다.' };
  }
  
  // 특수문자 제한 (한글, 영문, 숫자만 허용)
  const nicknameRegex = /^[가-힣a-zA-Z0-9]+$/;
  if (!nicknameRegex.test(nickname.trim())) {
    return { valid: false, message: '닉네임은 한글, 영문, 숫자만 사용 가능합니다.' };
  }
  
  return { valid: true, message: '유효한 닉네임입니다.' };
}

// 인증 상태 확인
export function isAuthenticated() {
  return !!auth.currentUser;
}

// 사용자 권한 확인 (관리자 등)
export async function checkUserRole(userId) {
  try {
    const userProfileRef = doc(db, 'users', userId, 'profile', 'basic');
    const profileDoc = await getDoc(userProfileRef);
    
    if (profileDoc.exists()) {
      const profile = profileDoc.data();
      return profile.role || 'user';
    }
    
    return 'user';
  } catch (error) {
    console.error('사용자 권한 확인 오류:', error);
    return 'user';
  }
}
