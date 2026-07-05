/**
 * 사용자 컨디션 기반 난이도 자동 조정 시스템
 * 사용자의 최근 게임 성과를 분석하여 적절한 난이도를 추천합니다.
 */

import { 
  db, 
  doc, 
  getDoc, 
  collection, 
  query, 
  where, 
  orderBy, 
  limit, 
  getDocs,
  serverTimestamp,
  setDoc,
  updateDoc,
  auth
} from "./firebase-config.js";

/**
 * 사용자의 컨디션 상태를 평가합니다.
 * @param {string} userId - 사용자 ID
 * @param {string} gameId - 게임 ID
 * @returns {Promise<Object>} 컨디션 평가 결과
 */
export async function evaluateUserCondition(userId, gameId) {
  try {
    // 최근 10게임의 기록 가져오기
    const recentRecords = await getRecentGameRecords(userId, gameId, 10);
    
    if (recentRecords.length === 0) {
      // 게임 기록이 없으면 기본값 반환
      return {
        condition: 'normal',
        confidence: 0,
        recommendedDifficulty: 'normal',
        reason: '게임 기록이 없어 기본 난이도를 추천합니다.'
      };
    }

    // 사용자의 전체 통계 가져오기
    const userStats = await getUserGameStatistics(userId, gameId);
    
    // 컨디션 평가 지표 계산
    const metrics = calculateConditionMetrics(recentRecords, userStats);
    
    // 컨디션 상태 결정
    const condition = determineCondition(metrics);
    
    // 추천 난이도 결정
    const recommendedDifficulty = recommendDifficulty(condition, metrics, recentRecords);
    
    // 컨디션 데이터 저장
    await saveConditionData(userId, gameId, {
      condition,
      metrics,
      recommendedDifficulty,
      evaluatedAt: serverTimestamp()
    });
    
    return {
      condition,
      confidence: metrics.confidence,
      recommendedDifficulty,
      metrics,
      reason: getConditionReason(condition, metrics)
    };
    
  } catch (error) {
    console.error('컨디션 평가 중 오류:', error);
    // 오류 발생 시 기본값 반환
    return {
      condition: 'normal',
      confidence: 0,
      recommendedDifficulty: 'normal',
      reason: '컨디션 평가 중 오류가 발생했습니다.'
    };
  }
}

/**
 * 최근 게임 기록을 가져옵니다.
 * @param {string} userId - 사용자 ID
 * @param {string} gameId - 게임 ID
 * @param {number} limitCount - 가져올 기록 수
 * @returns {Promise<Array>} 게임 기록 배열
 */
async function getRecentGameRecords(userId, gameId, limitCount = 10) {
  try {
    const recordsRef = collection(db, 'users', userId, 'gameRecords', gameId, 'records');
    const q = query(recordsRef, orderBy('playedAt', 'desc'), limit(limitCount));
    const snapshot = await getDocs(q);
    
    return snapshot.docs.map(doc => ({
      id: doc.id,
      ...doc.data()
    }));
  } catch (error) {
    console.error('게임 기록 조회 중 오류:', error);
    return [];
  }
}

/**
 * 사용자 게임 통계를 가져옵니다.
 * @param {string} userId - 사용자 ID
 * @param {string} gameId - 게임 ID
 * @returns {Promise<Object>} 사용자 통계
 */
async function getUserGameStatistics(userId, gameId) {
  try {
    const statsRef = doc(db, 'users', userId, 'gameRecords', gameId);
    const statsDoc = await getDoc(statsRef);
    
    if (statsDoc.exists()) {
      return statsDoc.data();
    } else {
      return {
        totalGames: 0,
        totalScore: 0,
        bestScore: 0,
        averageScore: 0
      };
    }
  } catch (error) {
    console.error('사용자 통계 조회 중 오류:', error);
    return {
      totalGames: 0,
      totalScore: 0,
      bestScore: 0,
      averageScore: 0
    };
  }
}

/**
 * 컨디션 평가 지표를 계산합니다.
 * @param {Array} recentRecords - 최근 게임 기록
 * @param {Object} userStats - 사용자 전체 통계
 * @returns {Object} 평가 지표
 */
function calculateConditionMetrics(recentRecords, userStats) {
  if (recentRecords.length === 0) {
    return {
      recentAverageScore: 0,
      overallAverageScore: 0,
      scoreTrend: 0,
      successRate: 0,
      consecutiveFailures: 0,
      confidence: 0
    };
  }

  // 최근 게임들의 평균 점수
  const recentScores = recentRecords
    .filter(record => record.score !== undefined)
    .map(record => record.score);
  const recentAverageScore = recentScores.length > 0 
    ? recentScores.reduce((sum, score) => sum + score, 0) / recentScores.length 
    : 0;

  // 전체 평균 점수
  const overallAverageScore = userStats.averageScore || 0;

  // 점수 추세 (최근 3게임 vs 그 이전 3게)
  let scoreTrend = 0;
  if (recentScores.length >= 6) {
    const recent3 = recentScores.slice(0, 3);
    const previous3 = recentScores.slice(3, 6);
    const recent3Avg = recent3.reduce((sum, s) => sum + s, 0) / 3;
    const previous3Avg = previous3.reduce((sum, s) => sum + s, 0) / 3;
    scoreTrend = recent3Avg - previous3Avg;
  } else if (recentScores.length >= 3) {
    const recent3 = recentScores.slice(0, 3);
    const recent3Avg = recentScores.slice(0, 3).reduce((sum, s) => sum + s, 0) / 3;
    scoreTrend = recent3Avg - overallAverageScore;
  }

  // 성공률 계산 (점수가 평균의 70% 이상이면 성공으로 간주)
  const successThreshold = overallAverageScore * 0.7;
  const successfulGames = recentScores.filter(score => score >= successThreshold).length;
  const successRate = recentScores.length > 0 ? successfulGames / recentScores.length : 0;

  // 연속 실패 횟수
  let consecutiveFailures = 0;
  for (let i = 0; i < recentScores.length; i++) {
    if (recentScores[i] < successThreshold) {
      consecutiveFailures++;
    } else {
      break;
    }
  }

  // 신뢰도 계산 (기록이 많을수록, 최근 기록일수록 높음)
  const confidence = Math.min(1, recentRecords.length / 10);

  return {
    recentAverageScore,
    overallAverageScore,
    scoreTrend,
    successRate,
    consecutiveFailures,
    confidence,
    recentScores
  };
}

/**
 * 컨디션 상태를 결정합니다.
 * @param {Object} metrics - 평가 지표
 * @returns {string} 컨디션 상태 ('excellent', 'good', 'normal', 'poor', 'bad')
 */
function determineCondition(metrics) {
  const { recentAverageScore, overallAverageScore, scoreTrend, successRate, consecutiveFailures } = metrics;

  // 연속 실패가 많으면 나쁜 컨디션
  if (consecutiveFailures >= 3) {
    return 'bad';
  }
  if (consecutiveFailures >= 2) {
    return 'poor';
  }

  // 성공률 기반 평가
  if (successRate >= 0.8 && recentAverageScore > overallAverageScore * 1.2) {
    return 'excellent';
  }
  if (successRate >= 0.6 && recentAverageScore > overallAverageScore * 1.1) {
    return 'good';
  }
  if (successRate < 0.4 || recentAverageScore < overallAverageScore * 0.8) {
    return 'poor';
  }
  if (successRate < 0.3 || recentAverageScore < overallAverageScore * 0.7) {
    return 'bad';
  }

  // 점수 추세 기반 평가
  if (scoreTrend > overallAverageScore * 0.2) {
    return 'good';
  }
  if (scoreTrend < -overallAverageScore * 0.2) {
    return 'poor';
  }

  return 'normal';
}

/**
 * 추천 난이도를 결정합니다.
 * @param {string} condition - 컨디션 상태
 * @param {Object} metrics - 평가 지표
 * @param {Array} recentRecords - 최근 게임 기록
 * @returns {string} 추천 난이도 ('easy', 'normal', 'hard')
 */
function recommendDifficulty(condition, metrics, recentRecords) {
  // 최근 게임에서 사용한 난이도 확인
  const recentDifficulties = recentRecords
    .filter(record => record.difficulty)
    .map(record => record.difficulty);
  
  const lastDifficulty = recentDifficulties[0] || 'normal';

  // 컨디션에 따른 난이도 조정
  switch (condition) {
    case 'excellent':
      // 매우 좋은 컨디션: 한 단계 상승 (hard가 최대)
      if (lastDifficulty === 'easy') return 'normal';
      if (lastDifficulty === 'normal') return 'hard';
      return 'hard';
      
    case 'good':
      // 좋은 컨디션: 현재 난이도 유지 또는 약간 상승
      if (lastDifficulty === 'easy') return 'normal';
      return lastDifficulty;
      
    case 'normal':
      // 보통 컨디션: 현재 난이도 유지
      return lastDifficulty;
      
    case 'poor':
      // 나쁜 컨디션: 한 단계 하락
      if (lastDifficulty === 'hard') return 'normal';
      if (lastDifficulty === 'normal') return 'easy';
      return 'easy';
      
    case 'bad':
      // 매우 나쁜 컨디션: easy로 설정
      return 'easy';
      
    default:
      return 'normal';
  }
}

/**
 * 컨디션 평가 이유를 반환합니다.
 * @param {string} condition - 컨디션 상태
 * @param {Object} metrics - 평가 지표
 * @returns {string} 평가 이유
 */
function getConditionReason(condition, metrics) {
  const { recentAverageScore, overallAverageScore, successRate, consecutiveFailures } = metrics;
  
  switch (condition) {
    case 'excellent':
      return `최근 성과가 평균보다 ${Math.round((recentAverageScore / overallAverageScore - 1) * 100)}% 높고, 성공률이 ${Math.round(successRate * 100)}%입니다. 난이도를 높여 도전해보세요!`;
      
    case 'good':
      return `최근 성과가 평균보다 좋고, 성공률이 ${Math.round(successRate * 100)}%입니다. 현재 난이도가 적합합니다.`;
      
    case 'normal':
      return `평균적인 성과를 보이고 있습니다. 현재 난이도를 유지하는 것이 좋습니다.`;
      
    case 'poor':
      return `최근 성과가 평균보다 낮고, ${consecutiveFailures > 0 ? `연속 ${consecutiveFailures}회 실패했습니다.` : ''} 난이도를 낮춰 안정적으로 플레이하세요.`;
      
    case 'bad':
      return `최근 성과가 크게 저하되었고, 연속 ${consecutiveFailures}회 실패했습니다. 쉬운 난이도로 다시 시작하는 것을 권장합니다.`;
      
    default:
      return '컨디션을 평가할 수 없습니다.';
  }
}

/**
 * 컨디션 데이터를 저장합니다.
 * @param {string} userId - 사용자 ID
 * @param {string} gameId - 게임 ID
 * @param {Object} conditionData - 컨디션 데이터
 */
async function saveConditionData(userId, gameId, conditionData) {
  try {
    const conditionRef = doc(db, 'users', userId, 'gameRecords', gameId, 'condition');
    await setDoc(conditionRef, conditionData, { merge: true });
  } catch (error) {
    console.error('컨디션 데이터 저장 중 오류:', error);
  }
}

/**
 * 게임 시작 시 자동으로 난이도를 조정합니다.
 * @param {string} gameId - 게임 ID
 * @param {string} defaultDifficulty - 기본 난이도 (URL 파라미터 등에서 가져온 값)
 * @returns {Promise<string>} 조정된 난이도
 */
export async function getAutoAdjustedDifficulty(gameId, defaultDifficulty = 'normal') {
  try {
    const user = auth.currentUser;
    if (!user) {
      // 로그인하지 않은 경우 기본 난이도 반환
      return defaultDifficulty;
    }

    // 컨디션 평가
    const conditionResult = await evaluateUserCondition(user.uid, gameId);
    
    // 자동 조정이 활성화되어 있는지 확인
    const userSettings = await getUserSettings(user.uid);
    const autoAdjustEnabled = userSettings?.game?.autoDifficultyAdjust ?? true;
    
    if (!autoAdjustEnabled) {
      return defaultDifficulty;
    }

    // 컨디션 기반 난이도 반환
    return conditionResult.recommendedDifficulty;
    
  } catch (error) {
    console.error('자동 난이도 조정 중 오류:', error);
    return defaultDifficulty;
  }
}

/**
 * 사용자 설정을 가져옵니다.
 * @param {string} userId - 사용자 ID
 * @returns {Promise<Object>} 사용자 설정
 */
async function getUserSettings(userId) {
  try {
    const settingsRef = doc(db, 'users', userId, 'settings');
    const settingsDoc = await getDoc(settingsRef);
    
    if (settingsDoc.exists()) {
      return settingsDoc.data();
    } else {
      return {
        game: {
          autoDifficultyAdjust: true
        }
      };
    }
  } catch (error) {
    console.error('사용자 설정 조회 중 오류:', error);
    return {
      game: {
        autoDifficultyAdjust: true
      }
    };
  }
}

/**
 * 게임 종료 후 컨디션 데이터를 업데이트합니다.
 * @param {string} gameId - 게임 ID
 * @param {number} score - 게임 점수
 * @param {string} difficulty - 사용한 난이도
 */
export async function updateConditionAfterGame(gameId, score, difficulty) {
  try {
    const user = auth.currentUser;
    if (!user) {
      return;
    }

    // 게임 기록 저장 (난이도 포함)
    const recordRef = doc(collection(db, 'users', user.uid, 'gameRecords', gameId, 'records'));
    await setDoc(recordRef, {
      score,
      difficulty,
      playedAt: serverTimestamp(),
      userId: user.uid
    });

    // 사용자 통계 업데이트
    const statsRef = doc(db, 'users', user.uid, 'gameRecords', gameId);
    const statsDoc = await getDoc(statsRef);
    const currentStats = statsDoc.exists() ? statsDoc.data() : {
      totalGames: 0,
      totalScore: 0,
      bestScore: 0,
      averageScore: 0
    };

    const newTotalGames = currentStats.totalGames + 1;
    const newTotalScore = currentStats.totalScore + score;
    const newBestScore = Math.max(currentStats.bestScore, score);
    const newAverageScore = Math.round(newTotalScore / newTotalGames);

    await setDoc(statsRef, {
      totalGames: newTotalGames,
      totalScore: newTotalScore,
      bestScore: newBestScore,
      averageScore: newAverageScore,
      lastPlayed: serverTimestamp()
    }, { merge: true });

  } catch (error) {
    console.error('게임 종료 후 컨디션 업데이트 중 오류:', error);
  }
}

/**
 * 컨디션 정보를 가져옵니다 (UI 표시용).
 * @param {string} gameId - 게임 ID
 * @returns {Promise<Object>} 컨디션 정보
 */
export async function getConditionInfo(gameId) {
  try {
    const user = auth.currentUser;
    if (!user) {
      return null;
    }

    return await evaluateUserCondition(user.uid, gameId);
  } catch (error) {
    console.error('컨디션 정보 조회 중 오류:', error);
    return null;
  }
}

