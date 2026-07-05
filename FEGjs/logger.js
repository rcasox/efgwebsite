// 프로덕션 환경 로깅 유틸리티
// 개발 환경에서만 콘솔 로그 출력

const isDevelopment = () => {
  // 개발 환경 판단
  return (
    window.location.hostname === 'localhost' ||
    window.location.hostname === '127.0.0.1' ||
    window.location.hostname.includes('localhost') ||
    window.location.protocol === 'http:' ||
    window.location.search.includes('debug=true')
  );
};

// 안전한 로거 객체
export const logger = {
  log: (...args) => {
    if (isDevelopment()) {
      console.log(...args);
    }
  },
  
  error: (...args) => {
    // 에러는 항상 로그 (프로덕션에서도 중요)
    console.error(...args);
  },
  
  warn: (...args) => {
    // 경고는 항상 로그
    console.warn(...args);
  },
  
  info: (...args) => {
    if (isDevelopment()) {
      console.info(...args);
    }
  },
  
  debug: (...args) => {
    if (isDevelopment()) {
      console.debug(...args);
    }
  }
};

// 전역으로 사용할 수 있도록 (모듈 시스템 미사용 환경 대응)
if (typeof window !== 'undefined') {
  window.logger = logger;
}

