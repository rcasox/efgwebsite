/**
 * 머신러닝 기반 개인 맞춤형 난이도 자동 조정 시스템
 * 환자의 누적된 오류율, 피로도 데이터를 분석하여 게임 난이도를 자동으로 결정합니다.
 * 재활 효과를 극대화하는 개인 맞춤형 시스템입니다.
 */

import { 
  db, 
  doc, 
  getDoc, 
  collection, 
  query, 
  orderBy, 
  limit, 
  getDocs,
  serverTimestamp,
  setDoc,
  updateDoc,
  auth
} from "./firebase-config.js";

/**
 * 머신러닝 모델을 사용하여 최적 난이도를 결정합니다.
 * @param {string} userId - 사용자 ID
 * @param {string} gameId - 게임 ID
 * @returns {Promise<Object>} ML 기반 난이도 결정 결과
 */
export async function determineOptimalDifficulty(userId, gameId) {
  try {
    // 사용자의 누적 게임 데이터 수집
    const gameData = await collectUserGameData(userId, gameId);
    
    if (gameData.totalGames < 3) {
      // 데이터가 부족하면 기본 난이도 반환
      return {
        difficulty: 'normal',
        confidence: 0,
        reason: '게임 데이터가 부족하여 기본 난이도를 사용합니다. (최소 3게임 필요)',
        mlModel: null
      };
    }

    // 오류율 및 피로도 지표 계산
    const metrics = calculateMLMetrics(gameData);
    
    // 머신러닝 모델로 난이도 예측
    const mlResult = predictDifficultyWithML(metrics);
    
    // 난이도 변수 자동 결정
    const difficultyParams = calculateDifficultyParameters(mlResult, metrics);
    
    // ML 모델 결과 저장
    await saveMLModelResult(userId, gameId, {
      metrics,
      mlResult,
      difficultyParams,
      predictedAt: serverTimestamp()
    });
    
    return {
      difficulty: mlResult.difficulty,
      confidence: mlResult.confidence,
      difficultyParams,
      metrics,
      mlModel: mlResult.model,
      reason: getMLReason(mlResult, metrics)
    };
    
  } catch (error) {
    console.error('ML 난이도 결정 중 오류:', error);
    return {
      difficulty: 'normal',
      confidence: 0,
      reason: 'ML 분석 중 오류가 발생했습니다.',
      mlModel: null
    };
  }
}

/**
 * 사용자의 게임 데이터를 수집합니다.
 * @param {string} userId - 사용자 ID
 * @param {string} gameId - 게임 ID
 * @returns {Promise<Object>} 수집된 게임 데이터
 */
async function collectUserGameData(userId, gameId) {
  try {
    // 최근 30게임의 상세 기록 가져오기
    const recordsRef = collection(db, 'users', userId, 'gameRecords', gameId, 'records');
    const q = query(recordsRef, orderBy('playedAt', 'desc'), limit(30));
    const snapshot = await getDocs(q);
    
    const records = snapshot.docs.map(doc => ({
      id: doc.id,
      ...doc.data()
    }));
    
    // 전체 통계 가져오기
    const statsRef = doc(db, 'users', userId, 'gameRecords', gameId);
    const statsDoc = await getDoc(statsRef);
    const stats = statsDoc.exists() ? statsDoc.data() : {
      totalGames: 0,
      totalScore: 0,
      bestScore: 0,
      averageScore: 0
    };
    
    return {
      records,
      totalGames: stats.totalGames || records.length,
      averageScore: stats.averageScore || 0,
      bestScore: stats.bestScore || 0
    };
  } catch (error) {
    console.error('게임 데이터 수집 중 오류:', error);
    return {
      records: [],
      totalGames: 0,
      averageScore: 0,
      bestScore: 0
    };
  }
}

/**
 * 머신러닝을 위한 지표를 계산합니다.
 * @param {Object} gameData - 게임 데이터
 * @returns {Object} ML 지표
 */
function calculateMLMetrics(gameData) {
  const { records, totalGames, averageScore } = gameData;
  
  if (records.length === 0) {
    return {
      errorRate: 0.5,
      fatigueLevel: 0.5,
      performanceTrend: 0,
      consistency: 0.5,
      reactionTime: 0.5,
      playDuration: 0
    };
  }

  // 1. 오류율 계산 (누적 평균)
  let totalErrors = 0;
  let totalAttempts = 0;
  let recentErrorRate = 0;
  let recentAttempts = 0;
  
  // 최근 10게임과 전체 게임 분리
  const recentGames = records.slice(0, 10);
  const allGames = records;
  
  allGames.forEach(record => {
    const missed = record.missedCuts || 0;
    const total = record.totalCuts || 1;
    totalErrors += missed;
    totalAttempts += total;
  });
  
  recentGames.forEach(record => {
    const missed = record.missedCuts || 0;
    const total = record.totalCuts || 1;
    recentErrorRate += missed;
    recentAttempts += total;
  });
  
  const cumulativeErrorRate = totalAttempts > 0 ? totalErrors / totalAttempts : 0.5;
  const recentErrorRateValue = recentAttempts > 0 ? recentErrorRate / recentAttempts : cumulativeErrorRate;
  
  // 2. 피로도 계산 (연속 플레이 시간, 반응 속도, 정확도 저하)
  let totalPlayTime = 0;
  let recentPlayTime = 0;
  let performanceDecline = 0;
  
  // 시간대별 성과 분석
  const timeSlots = [];
  records.forEach((record, index) => {
    const playTime = record.playTime || 0;
    const accuracy = record.accuracy || 0;
    totalPlayTime += playTime;
    
    if (index < 10) {
      recentPlayTime += playTime;
      timeSlots.push({
        time: playTime,
        accuracy,
        index
      });
    }
  });
  
  // 성과 저하 패턴 분석
  if (timeSlots.length >= 3) {
    const earlyAvg = timeSlots.slice(0, 3).reduce((sum, s) => sum + s.accuracy, 0) / 3;
    const lateAvg = timeSlots.slice(-3).reduce((sum, s) => sum + s.accuracy, 0) / 3;
    performanceDecline = Math.max(0, (earlyAvg - lateAvg) / 100);
  }
  
  // 평균 플레이 시간 기반 피로도
  const avgPlayTime = records.length > 0 ? totalPlayTime / records.length : 0;
  const recentAvgPlayTime = recentGames.length > 0 ? recentPlayTime / recentGames.length : 0;
  
  // 피로도 계산 (플레이 시간이 길수록, 성과 저하가 클수록 높음)
  const fatigueFromTime = Math.min(1, (recentAvgPlayTime / 300)); // 5분 기준
  const fatigueFromDecline = Math.min(1, performanceDecline * 2);
  const fatigueLevel = (fatigueFromTime * 0.6 + fatigueFromDecline * 0.4);
  
  // 3. 성과 추세 분석
  let performanceTrend = 0;
  if (records.length >= 6) {
    const firstHalf = records.slice(0, 3);
    const secondHalf = records.slice(3, 6);
    const firstAvg = firstHalf.reduce((sum, r) => sum + (r.accuracy || 0), 0) / 3;
    const secondAvg = secondHalf.reduce((sum, r) => sum + (r.accuracy || 0), 0) / 3;
    performanceTrend = (secondAvg - firstAvg) / 100; // -1 ~ 1
  }
  
  // 4. 일관성 계산 (표준편차 기반)
  const accuracies = records.map(r => r.accuracy || 0).filter(a => a > 0);
  let consistency = 0.5;
  if (accuracies.length >= 3) {
    const mean = accuracies.reduce((sum, a) => sum + a, 0) / accuracies.length;
    const variance = accuracies.reduce((sum, a) => sum + Math.pow(a - mean, 2), 0) / accuracies.length;
    const stdDev = Math.sqrt(variance);
    consistency = Math.max(0, Math.min(1, 1 - (stdDev / 100))); // 표준편차가 작을수록 일관성 높음
  }
  
  // 5. 반응 속도 (tempo 기반)
  const tempos = records.map(r => r.tempo || 0).filter(t => t > 0);
  const avgTempo = tempos.length > 0 ? tempos.reduce((sum, t) => sum + t, 0) / tempos.length : 30;
  const normalizedReactionTime = Math.min(1, Math.max(0, (60 - avgTempo) / 60)); // 분당 60회 기준
  
  return {
    errorRate: cumulativeErrorRate,
    recentErrorRate: recentErrorRateValue,
    fatigueLevel,
    performanceTrend,
    consistency,
    reactionTime: normalizedReactionTime,
    playDuration: avgPlayTime,
    totalGames: records.length,
    averageAccuracy: accuracies.length > 0 ? accuracies.reduce((sum, a) => sum + a, 0) / accuracies.length : 0
  };
}

/**
 * 머신러닝 모델로 난이도를 예측합니다.
 * 선형 회귀 및 의사결정 트리 기반 하이브리드 모델
 * @param {Object} metrics - ML 지표
 * @returns {Object} 예측 결과
 */
function predictDifficultyWithML(metrics) {
  const {
    errorRate,
    recentErrorRate,
    fatigueLevel,
    performanceTrend,
    consistency,
    reactionTime,
    averageAccuracy
  } = metrics;
  
  // 1. 선형 회귀 기반 점수 계산
  // 각 지표에 가중치를 부여하여 난이도 점수 계산
  const weights = {
    errorRate: -0.3,        // 오류율이 높을수록 난이도 낮춤
    recentErrorRate: -0.4,   // 최근 오류율이 더 중요
    fatigueLevel: -0.2,      // 피로도가 높을수록 난이도 낮춤
    performanceTrend: 0.3,   // 성과 추세가 좋을수록 난이도 높임
    consistency: 0.2,        // 일관성이 높을수록 난이도 높임
    reactionTime: -0.1,      // 반응 속도가 느릴수록 난이도 낮춤
    averageAccuracy: 0.3    // 평균 정확도가 높을수록 난이도 높임
  };
  
  // 정규화된 점수 계산 (-1 ~ 1)
  let difficultyScore = 
    (errorRate * weights.errorRate) +
    (recentErrorRate * weights.recentErrorRate) +
    (fatigueLevel * weights.fatigueLevel) +
    (performanceTrend * weights.performanceTrend) +
    (consistency * weights.consistency) +
    (reactionTime * weights.reactionTime) +
    ((averageAccuracy / 100) * weights.averageAccuracy);
  
  // 2. 의사결정 트리 기반 규칙 적용
  let decisionTreeAdjustment = 0;
  
  // 규칙 1: 오류율이 매우 높으면 (70% 이상) 무조건 쉬움
  if (recentErrorRate > 0.7) {
    decisionTreeAdjustment = -0.5;
  }
  // 규칙 2: 피로도가 매우 높으면 (80% 이상) 난이도 낮춤
  else if (fatigueLevel > 0.8) {
    decisionTreeAdjustment = -0.3;
  }
  // 규칙 3: 정확도가 90% 이상이고 일관성도 높으면 난이도 높임
  else if (averageAccuracy > 90 && consistency > 0.7) {
    decisionTreeAdjustment = 0.4;
  }
  // 규칙 4: 성과 추세가 급격히 개선되면 난이도 높임
  else if (performanceTrend > 0.3) {
    decisionTreeAdjustment = 0.3;
  }
  // 규칙 5: 오류율이 낮고(30% 미만) 피로도도 낮으면 난이도 높임
  else if (recentErrorRate < 0.3 && fatigueLevel < 0.4) {
    decisionTreeAdjustment = 0.2;
  }
  
  // 최종 점수 계산
  const finalScore = difficultyScore + decisionTreeAdjustment;
  
  // 3. 난이도 결정 (점수를 난이도로 변환)
  let difficulty;
  let confidence;
  
  if (finalScore < -0.4) {
    difficulty = 'easy';
    confidence = Math.min(1, Math.abs(finalScore));
  } else if (finalScore < 0.2) {
    difficulty = 'normal';
    confidence = 0.7;
  } else {
    difficulty = 'hard';
    confidence = Math.min(1, finalScore);
  }
  
  // 신뢰도 조정 (데이터가 많을수록 신뢰도 높음)
  const dataConfidence = Math.min(1, metrics.totalGames / 20);
  confidence = (confidence * 0.7) + (dataConfidence * 0.3);
  
  return {
    difficulty,
    confidence,
    score: finalScore,
    model: 'hybrid_linear_decision_tree',
    weights,
    decisionTreeAdjustment
  };
}

/**
 * 난이도 변수를 자동으로 계산합니다.
 * @param {Object} mlResult - ML 예측 결과
 * @param {Object} metrics - 지표
 * @returns {Object} 난이도 변수
 */
function calculateDifficultyParameters(mlResult, metrics) {
  const { difficulty, score } = mlResult;
  const { errorRate, fatigueLevel, averageAccuracy } = metrics;
  
  // 기본 난이도 설정
  const baseSettings = {
    easy: {
      speed: 1.0,
      spawnRate: 2000,
      size: 1.2,
      tolerance: 30,
      timeLimit: 180
    },
    normal: {
      speed: 1.0,
      spawnRate: 1500,
      size: 1.0,
      tolerance: 20,
      timeLimit: 180
    },
    hard: {
      speed: 1.0,
      spawnRate: 1000,
      size: 0.8,
      tolerance: 10,
      timeLimit: 180
    }
  };
  
  const base = baseSettings[difficulty] || baseSettings.normal;
  
  // 미세 조정 (점수 기반)
  const adjustmentFactor = Math.abs(score) * 0.2; // 최대 20% 조정
  
  // 오류율과 피로도에 따른 동적 조정
  const errorAdjustment = errorRate > 0.5 ? -0.1 : 0;
  const fatigueAdjustment = fatigueLevel > 0.6 ? -0.1 : 0;
  
  return {
    speed: base.speed * (1 + adjustmentFactor + errorAdjustment + fatigueAdjustment),
    spawnRate: base.spawnRate * (1 - adjustmentFactor * 0.3),
    size: base.size * (1 + errorAdjustment * 0.2),
    tolerance: base.tolerance * (1 + errorAdjustment * 0.3),
    timeLimit: base.timeLimit,
    difficulty: difficulty,
    mlScore: score,
    adjustments: {
      errorAdjustment,
      fatigueAdjustment,
      mlAdjustment: adjustmentFactor
    }
  };
}

/**
 * ML 결과를 저장합니다.
 * @param {string} userId - 사용자 ID
 * @param {string} gameId - 게임 ID
 * @param {Object} mlData - ML 데이터
 */
async function saveMLModelResult(userId, gameId, mlData) {
  try {
    const mlRef = doc(db, 'users', userId, 'gameRecords', gameId, 'mlModel');
    await setDoc(mlRef, {
      ...mlData,
      updatedAt: serverTimestamp()
    }, { merge: true });
  } catch (error) {
    console.error('ML 모델 결과 저장 중 오류:', error);
  }
}

/**
 * ML 기반 이유를 반환합니다.
 * @param {Object} mlResult - ML 결과
 * @param {Object} metrics - 지표
 * @returns {string} 이유 설명
 */
function getMLReason(mlResult, metrics) {
  const { difficulty, score, model } = mlResult;
  const { errorRate, fatigueLevel, performanceTrend, averageAccuracy } = metrics;
  
  let reasons = [];
  
  if (errorRate > 0.5) {
    reasons.push(`오류율이 ${Math.round(errorRate * 100)}%로 높습니다`);
  }
  if (fatigueLevel > 0.6) {
    reasons.push(`피로도가 ${Math.round(fatigueLevel * 100)}%로 높습니다`);
  }
  if (performanceTrend > 0.2) {
    reasons.push('성과가 개선되고 있습니다');
  }
  if (averageAccuracy > 85) {
    reasons.push(`평균 정확도가 ${Math.round(averageAccuracy)}%로 우수합니다`);
  }
  
  const reasonText = reasons.length > 0 
    ? `ML 분석 결과: ${reasons.join(', ')}. ${difficulty.toUpperCase()} 난이도가 최적입니다.`
    : `ML 모델(${model})이 ${difficulty.toUpperCase()} 난이도를 추천합니다.`;
  
  return reasonText;
}

/**
 * 게임 시작 시 ML 기반 난이도를 가져옵니다.
 * @param {string} gameId - 게임 ID
 * @param {Object} defaultSettings - 기본 설정
 * @returns {Promise<Object>} 조정된 난이도 설정
 */
export async function getMLAdjustedDifficulty(gameId, defaultSettings = null) {
  try {
    const user = auth.currentUser;
    if (!user) {
      return defaultSettings || getDefaultDifficultySettings('normal');
    }

    // ML 기반 난이도 결정
    const mlResult = await determineOptimalDifficulty(user.uid, gameId);
    
    // 사용자 설정 확인
    const userSettings = await getUserSettings(user.uid);
    const mlEnabled = userSettings?.game?.mlDifficultyAdjust ?? true;
    
    if (!mlEnabled) {
      return defaultSettings || getDefaultDifficultySettings('normal');
    }

    // 난이도 변수 반환
    return mlResult.difficultyParams || getDefaultDifficultySettings(mlResult.difficulty);
    
  } catch (error) {
    console.error('ML 난이도 조정 중 오류:', error);
    return defaultSettings || getDefaultDifficultySettings('normal');
  }
}

/**
 * 기본 난이도 설정을 반환합니다.
 * @param {string} difficulty - 난이도
 * @returns {Object} 난이도 설정
 */
function getDefaultDifficultySettings(difficulty) {
  const settings = {
    easy: {
      speed: 1.0,
      spawnRate: 2000,
      size: 1.2,
      tolerance: 30,
      timeLimit: 180,
      difficulty: 'easy'
    },
    normal: {
      speed: 1.0,
      spawnRate: 1500,
      size: 1.0,
      tolerance: 20,
      timeLimit: 180,
      difficulty: 'normal'
    },
    hard: {
      speed: 1.0,
      spawnRate: 1000,
      size: 0.8,
      tolerance: 10,
      timeLimit: 180,
      difficulty: 'hard'
    }
  };
  
  return settings[difficulty] || settings.normal;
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
          mlDifficultyAdjust: true
        }
      };
    }
  } catch (error) {
    console.error('사용자 설정 조회 중 오류:', error);
    return {
      game: {
        mlDifficultyAdjust: true
      }
    };
  }
}

/**
 * 게임 종료 후 ML 데이터를 업데이트합니다.
 * @param {string} gameId - 게임 ID
 * @param {Object} gameResult - 게임 결과
 */
export async function updateMLDataAfterGame(gameId, gameResult) {
  try {
    const user = auth.currentUser;
    if (!user) {
      return;
    }

    const {
      score,
      accuracy,
      playTime,
      totalCuts,
      successfulCuts,
      missedCuts,
      tempo,
      difficulty
    } = gameResult;

    // 게임 기록 저장
    const recordRef = doc(collection(db, 'users', user.uid, 'gameRecords', gameId, 'records'));
    await setDoc(recordRef, {
      score,
      accuracy,
      playTime,
      totalCuts,
      successfulCuts,
      missedCuts,
      tempo,
      difficulty,
      playedAt: serverTimestamp(),
      userId: user.uid
    });

    // 통계 업데이트
    const statsRef = doc(db, 'users', user.uid, 'gameRecords', gameId);
    const statsDoc = await getDoc(statsRef);
    const currentStats = statsDoc.exists() ? statsDoc.data() : {
      totalGames: 0,
      totalScore: 0,
      bestScore: 0,
      averageScore: 0,
      totalAccuracy: 0,
      averageAccuracy: 0
    };

    const newTotalGames = currentStats.totalGames + 1;
    const newTotalScore = currentStats.totalScore + score;
    const newBestScore = Math.max(currentStats.bestScore, score);
    const newAverageScore = Math.round(newTotalScore / newTotalGames);
    const newTotalAccuracy = (currentStats.totalAccuracy || 0) + accuracy;
    const newAverageAccuracy = Math.round(newTotalAccuracy / newTotalGames);

    await setDoc(statsRef, {
      totalGames: newTotalGames,
      totalScore: newTotalScore,
      bestScore: newBestScore,
      averageScore: newAverageScore,
      totalAccuracy: newTotalAccuracy,
      averageAccuracy: newAverageAccuracy,
      lastPlayed: serverTimestamp()
    }, { merge: true });

  } catch (error) {
    console.error('ML 데이터 업데이트 중 오류:', error);
  }
}

/**
 * ML 분석 결과를 가져옵니다 (UI 표시용).
 * @param {string} gameId - 게임 ID
 * @returns {Promise<Object>} ML 분석 결과
 */
export async function getMLAnalysis(gameId) {
  try {
    const user = auth.currentUser;
    if (!user) {
      return null;
    }

    return await determineOptimalDifficulty(user.uid, gameId);
  } catch (error) {
    console.error('ML 분석 조회 중 오류:', error);
    return null;
  }
}


