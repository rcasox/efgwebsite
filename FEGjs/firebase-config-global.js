// Firebase 설정 중앙화 - 전역 스크립트 버전
// 모든 HTML 파일에서 이 스크립트를 로드하여 사용

(function() {
  'use strict';
  
  // Firebase 설정 (중앙화)
  const FIREBASE_CONFIG = {
    apiKey: "AIzaSyA3NZoccnex-wiwMNNOf20Gk6vywcIY3mo",
    authDomain: "luy99-72fd4.firebaseapp.com",
    projectId: "luy99-72fd4",
    storageBucket: "luy99-72fd4.firebasestorage.app",
    messagingSenderId: "979065809066",
    appId: "1:979065809066:web:bcadc59d37efc5ffbe08d3",
    measurementId: "G-DDP8QC81G3"
  };
  
  // 이미 초기화되었는지 확인
  if (typeof firebase !== 'undefined' && firebase.apps && firebase.apps.length > 0) {
    console.log('✅ Firebase already initialized');
    return;
  }
  
  // Firebase v8 compat 버전 초기화 (기존 코드 호환성)
  if (typeof firebase !== 'undefined') {
    firebase.initializeApp(FIREBASE_CONFIG);
    console.log('✅ Firebase initialized from central config');
  } else {
    console.error('❌ Firebase SDK not loaded. Please load Firebase scripts before this file.');
  }
  
  // 전역 설정 객체 노출 (필요한 경우)
  window.FIREBASE_CONFIG = FIREBASE_CONFIG;
})();

