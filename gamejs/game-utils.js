// 게임 공통 유틸리티 함수
// 중복 코드 제거 및 재사용성 향상

/**
 * 점수 저장 함수 (게임별 localStorage 키 사용)
 * @param {string} storageKey - localStorage 키 (예: 'fruitGameScores')
 * @param {string} name - 플레이어 이름
 * @param {number} score - 점수
 * @param {Function} onComplete - 저장 완료 후 호출할 콜백 (예: showRanking)
 */
function saveGameScore(storageKey, name, score, onComplete) {
  try {
    let scores = JSON.parse(localStorage.getItem(storageKey)) || [];
    scores.push({
      name: name || "익명",
      score: score,
      timestamp: new Date().getTime()
    });
    
    // 점수 내림차순 정렬
    scores.sort((a, b) => b.score - a.score);
    
    // 상위 100개만 저장
    scores = scores.slice(0, 100);
    
    localStorage.setItem(storageKey, JSON.stringify(scores));
    
    // 콜백 호출 (showRanking 등)
    if (onComplete && typeof onComplete === 'function') {
      onComplete();
    }
  } catch (error) {
    console.error("점수 저장 오류:", error);
  }
}

/**
 * 랭킹 표시 함수 (게임별 localStorage 키 사용)
 * @param {string} storageKey - localStorage 키 (예: 'fruitGameScores')
 * @param {HTMLElement} rankElement - 랭킹을 표시할 DOM 요소
 * @param {number} topCount - 상위 몇 개까지 표시할지 (기본값: 5)
 */
function showGameRanking(storageKey, rankElement, topCount = 5) {
  try {
    if (!rankElement) {
      console.error("랭킹 요소를 찾을 수 없습니다.");
      return;
    }
    
    let scores = JSON.parse(localStorage.getItem(storageKey)) || [];
    let html = "";
    
    // 상위 N개만 표시
    scores.slice(0, topCount).forEach((data, index) => {
      html += `
        <div class="ranking-item">
          <div>${data.name}</div>
          <div>점수: ${data.score}</div>
        </div>
      `;
    });
    
    rankElement.innerHTML = `
      <div class="ranking-title">🏆 TOP ${topCount}</div>
      ${html}
    `;
  } catch (error) {
    console.error("랭킹 표시 오류:", error);
    if (rankElement) {
      rankElement.innerHTML = "<div class='ranking-title'>랭킹 로딩 실패</div>";
    }
  }
}

/**
 * 카메라 오류 메시지 생성
 * @param {Error} error - 카메라 오류 객체
 * @returns {string} - 사용자에게 표시할 메시지
 */
function getCameraErrorMessage(error) {
  let errorMessage = '❌ 카메라 접근 오류: ';
  
  if (error.name === 'NotAllowedError' || error.name === 'PermissionDeniedError') {
    errorMessage += '카메라 권한이 거부되었습니다. 브라우저 주소창의 카메라 아이콘을 클릭하여 권한을 허용해주세요.';
  } else if (error.name === 'NotFoundError' || error.name === 'DevicesNotFoundError') {
    errorMessage += '카메라를 찾을 수 없습니다. 카메라가 연결되어 있는지 확인해주세요.';
  } else if (error.name === 'NotReadableError' || error.name === 'TrackStartError') {
    errorMessage += '카메라가 다른 프로그램에서 사용 중입니다. 다른 프로그램을 종료하고 다시 시도해주세요.';
  } else if (error.name === 'OverconstrainedError' || error.name === 'ConstraintNotSatisfiedError') {
    errorMessage += '카메라 설정을 지원하지 않습니다. 다른 카메라를 시도해보세요.';
  } else if (error.name === 'TypeError') {
    errorMessage += '브라우저가 카메라를 지원하지 않습니다. Chrome, Edge, Firefox 등을 사용해주세요.';
  } else if (error.message) {
    errorMessage += error.message;
  } else {
    errorMessage += '알 수 없는 오류가 발생했습니다. 페이지를 새로고침하고 다시 시도해주세요.';
  }
  
  // HTTPS 여부 확인
  if (location.protocol !== 'https:' && location.hostname !== 'localhost' && location.hostname !== '127.0.0.1') {
    errorMessage += '\n\n⚠️ 참고: HTTPS 연결에서만 카메라를 사용할 수 있습니다.';
  }
  
  return errorMessage;
}

/**
 * 카메라 사용 가능 여부 확인
 * @returns {Promise<boolean>} - 카메라 사용 가능 여부
 */
async function checkCameraAvailability() {
  try {
    // 카메라 장치가 있는지 확인
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error('이 브라우저는 카메라를 지원하지 않습니다.');
    }
    
    // 카메라 장치 목록 확인
    const devices = await navigator.mediaDevices.enumerateDevices();
    const videoDevices = devices.filter(device => device.kind === 'videoinput');
    
    if (videoDevices.length === 0) {
      throw new Error('카메라 장치를 찾을 수 없습니다.');
    }
    
    return true;
  } catch (error) {
    console.error('카메라 확인 오류:', error);
    return false;
  }
}

/**
 * MediaPipe Camera 시작 래퍼 (오류 처리 포함)
 * @param {Camera} cameraInstance - MediaPipe Camera 인스턴스
 * @param {Function} onError - 오류 발생 시 호출할 콜백
 * @returns {Promise<boolean>} - 성공 여부
 */
async function startMediaPipeCamera(cameraInstance, onError) {
  try {
    if (!cameraInstance) {
      throw new Error('카메라 인스턴스가 없습니다.');
    }
    
    await cameraInstance.start();
    console.log('✅ 카메라 시작 완료!');
    return true;
  } catch (error) {
    console.error('❌ 카메라 시작 실패:', error);
    const errorMessage = getCameraErrorMessage(error);
    
    if (onError && typeof onError === 'function') {
      onError(errorMessage);
    } else {
      alert(errorMessage);
    }
    
    return false;
  }
}

// 전역으로 사용할 수 있도록 내보내기 (모듈 시스템 미사용 환경 대응)
if (typeof window !== 'undefined') {
  window.saveGameScore = saveGameScore;
  window.showGameRanking = showGameRanking;
  window.getCameraErrorMessage = getCameraErrorMessage;
  window.checkCameraAvailability = checkCameraAvailability;
  window.startMediaPipeCamera = startMediaPipeCamera;
}

