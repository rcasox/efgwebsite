// 게임 통계 관리 시스템
import { 
  doc, 
  getDoc, 
  setDoc, 
  updateDoc, 
  increment, 
  serverTimestamp,
  writeBatch,
  collection,
  query,
  orderBy,
  limit,
  getDocs
} from "https://www.gstatic.com/firebasejs/9.22.1/firebase-firestore.js";
import { db } from "./firebase-config.js";

// 게임 통계 업데이트
export async function updateGameStatistics(gameId, score, userId, displayName) {
  try {
    const batch = writeBatch(db);
    
    // 게임 통계 문서 참조
    const gameStatsRef = doc(db, 'games', gameId, 'statistics');
    
    // 기존 통계 가져오기
    const gameStatsDoc = await getDoc(gameStatsRef);
    const currentStats = gameStatsDoc.exists() ? gameStatsDoc.data() : {
      totalPlayers: 0,
      totalGames: 0,
      totalScore: 0,
      averageScore: 0,
      topScore: 0,
      topPlayer: null,
      lastUpdated: null
    };
    
    // 새로운 통계 계산
    const newTotalGames = currentStats.totalGames + 1;
    const newTotalScore = currentStats.totalScore + score;
    const newAverageScore = Math.round(newTotalScore / newTotalGames);
    const isNewTopScore = score > currentStats.topScore;
    
    // 통계 업데이트
    const updatedStats = {
      totalGames: newTotalGames,
      totalScore: newTotalScore,
      averageScore: newAverageScore,
      lastUpdated: serverTimestamp()
    };
    
    // 최고 점수 업데이트
    if (isNewTopScore) {
      updatedStats.topScore = score;
      updatedStats.topPlayer = {
        userId,
        displayName,
        achievedAt: serverTimestamp()
      };
    }
    
    // 배치에 추가
    batch.set(gameStatsRef, updatedStats, { merge: true });
    
    // 일일 통계 업데이트
    const today = new Date().toISOString().split('T')[0];
    const dailyStatsRef = doc(db, 'games', gameId, 'dailyStats', today);
    
    const dailyStatsDoc = await getDoc(dailyStatsRef);
    const currentDailyStats = dailyStatsDoc.exists() ? dailyStatsDoc.data() : {
      date: today,
      totalGames: 0,
      totalScore: 0,
      averageScore: 0,
      topScore: 0,
      topPlayer: null
    };
    
    const newDailyTotalGames = currentDailyStats.totalGames + 1;
    const newDailyTotalScore = currentDailyStats.totalScore + score;
    const newDailyAverageScore = Math.round(newDailyTotalScore / newDailyTotalGames);
    const isNewDailyTopScore = score > currentDailyStats.topScore;
    
    const updatedDailyStats = {
      date: today,
      totalGames: newDailyTotalGames,
      totalScore: newDailyTotalScore,
      averageScore: newDailyAverageScore,
      lastUpdated: serverTimestamp()
    };
    
    if (isNewDailyTopScore) {
      updatedDailyStats.topScore = score;
      updatedDailyStats.topPlayer = {
        userId,
        displayName,
        achievedAt: serverTimestamp()
      };
    }
    
    batch.set(dailyStatsRef, updatedDailyStats, { merge: true });
    
    // 주간 통계 업데이트
    const weekStart = getWeekStart(today);
    const weeklyStatsRef = doc(db, 'games', gameId, 'weeklyStats', weekStart);
    
    const weeklyStatsDoc = await getDoc(weeklyStatsRef);
    const currentWeeklyStats = weeklyStatsDoc.exists() ? weeklyStatsDoc.data() : {
      weekStart,
      totalGames: 0,
      totalScore: 0,
      averageScore: 0,
      topScore: 0,
      topPlayer: null
    };
    
    const newWeeklyTotalGames = currentWeeklyStats.totalGames + 1;
    const newWeeklyTotalScore = currentWeeklyStats.totalScore + score;
    const newWeeklyAverageScore = Math.round(newWeeklyTotalScore / newWeeklyTotalGames);
    const isNewWeeklyTopScore = score > currentWeeklyStats.topScore;
    
    const updatedWeeklyStats = {
      weekStart,
      totalGames: newWeeklyTotalGames,
      totalScore: newWeeklyTotalScore,
      averageScore: newWeeklyAverageScore,
      lastUpdated: serverTimestamp()
    };
    
    if (isNewWeeklyTopScore) {
      updatedWeeklyStats.topScore = score;
      updatedWeeklyStats.topPlayer = {
        userId,
        displayName,
        achievedAt: serverTimestamp()
      };
    }
    
    batch.set(weeklyStatsRef, updatedWeeklyStats, { merge: true });
    
    // 배치 실행
    await batch.commit();
    
    return {
      success: true,
      message: '게임 통계가 업데이트되었습니다.',
      isNewTopScore,
      isNewDailyTopScore,
      isNewWeeklyTopScore
    };
    
  } catch (error) {
    console.error('게임 통계 업데이트 중 오류:', error);
    throw new Error('게임 통계 업데이트에 실패했습니다.');
  }
}

// 주 시작일 계산 (월요일 기준)
function getWeekStart(dateString) {
  const date = new Date(dateString);
  const day = date.getDay();
  const diff = date.getDate() - day + (day === 0 ? -6 : 1); // 월요일이 1, 일요일이 0
  const monday = new Date(date.setDate(diff));
  return monday.toISOString().split('T')[0];
}

// 게임 통계 조회
export async function getGameStatistics(gameId, period = 'allTime') {
  try {
    let statsRef;
    
    switch (period) {
      case 'daily':
        const today = new Date().toISOString().split('T')[0];
        statsRef = doc(db, 'games', gameId, 'dailyStats', today);
        break;
      case 'weekly':
        const weekStart = getWeekStart(new Date().toISOString().split('T')[0]);
        statsRef = doc(db, 'games', gameId, 'weeklyStats', weekStart);
        break;
      case 'monthly':
        const monthStart = new Date().toISOString().slice(0, 7) + '-01';
        statsRef = doc(db, 'games', gameId, 'monthlyStats', monthStart);
        break;
      default:
        statsRef = doc(db, 'games', gameId, 'statistics');
    }
    
    const statsDoc = await getDoc(statsRef);
    
    if (statsDoc.exists()) {
      return statsDoc.data();
    } else {
      return {
        totalGames: 0,
        totalScore: 0,
        averageScore: 0,
        topScore: 0,
        topPlayer: null
      };
    }
    
  } catch (error) {
    console.error('게임 통계 조회 중 오류:', error);
    throw new Error('게임 통계 조회에 실패했습니다.');
  }
}

// 게임 랭킹 조회
export async function getGameRankings(gameId, period = 'allTime', limitCount = 10) {
  try {
    let rankingsRef;
    
    switch (period) {
      case 'daily':
        const today = new Date().toISOString().split('T')[0];
        rankingsRef = collection(db, 'games', gameId, 'globalRankings', 'daily', today, 'records');
        break;
      case 'weekly':
        const weekStart = getWeekStart(new Date().toISOString().split('T')[0]);
        rankingsRef = collection(db, 'games', gameId, 'globalRankings', 'weekly', weekStart, 'records');
        break;
      default:
        rankingsRef = collection(db, 'games', gameId, 'globalRankings', 'allTime', 'records');
    }
    
    const q = query(rankingsRef, orderBy('score', 'desc'), limit(limitCount));
    const snapshot = await getDocs(q);
    
    return snapshot.docs.map(doc => ({
      id: doc.id,
      ...doc.data()
    }));
    
  } catch (error) {
    console.error('게임 랭킹 조회 중 오류:', error);
    throw new Error('게임 랭킹 조회에 실패했습니다.');
  }
}

// 사용자 게임 통계 조회
export async function getUserGameStatistics(userId, gameId) {
  try {
    const userStatsRef = doc(db, 'users', userId, 'gameRecords', gameId);
    const statsDoc = await getDoc(userStatsRef);
    
    if (statsDoc.exists()) {
      return statsDoc.data();
    } else {
      return {
        totalGames: 0,
        totalScore: 0,
        bestScore: 0,
        averageScore: 0,
        firstPlayed: null,
        lastPlayed: null
      };
    }
    
  } catch (error) {
    console.error('사용자 게임 통계 조회 중 오류:', error);
    throw new Error('사용자 게임 통계 조회에 실패했습니다.');
  }
}

// 전체 사용자 통계 요약
export async function getOverallUserStatistics(userId) {
  try {
    const gameIds = ['cosmos_hero', 'fruit_game', 'shape_game', 'ball_game'];
    const overallStats = {
      totalGames: 0,
      totalScore: 0,
      bestScore: 0,
      averageScore: 0,
      gamesPlayed: {},
      achievements: []
    };
    
    await Promise.all(gameIds.map(async (gameId) => {
      try {
        const gameStats = await getUserGameStatistics(userId, gameId);
        
        if (gameStats.totalGames > 0) {
          overallStats.totalGames += gameStats.totalGames;
          overallStats.totalScore += gameStats.totalScore;
          overallStats.bestScore = Math.max(overallStats.bestScore, gameStats.bestScore);
          overallStats.gamesPlayed[gameId] = gameStats;
        }
      } catch (error) {
        console.warn(`${gameId} 통계 조회 실패:`, error);
      }
    }));
    
    if (overallStats.totalGames > 0) {
      overallStats.averageScore = Math.round(overallStats.totalScore / overallStats.totalGames);
    }
    
    return overallStats;
    
  } catch (error) {
    console.error('전체 사용자 통계 조회 중 오류:', error);
    throw new Error('전체 사용자 통계 조회에 실패했습니다.');
  }
}

// 업적 시스템
export async function checkAndUpdateAchievements(userId, gameId, score) {
  try {
    const userStats = await getUserGameStatistics(userId, gameId);
    const achievements = [];
    
    // 첫 게임 플레이 업적
    if (userStats.totalGames === 1) {
      achievements.push({
        id: 'first_game',
        name: '첫 게임',
        description: '첫 번째 게임을 플레이했습니다!',
        unlockedAt: serverTimestamp(),
        icon: '🎮'
      });
    }
    
    // 점수 업적들
    if (score >= 100) {
      achievements.push({
        id: 'score_100',
        name: '백점 달성',
        description: '100점을 달성했습니다!',
        unlockedAt: serverTimestamp(),
        icon: '💯'
      });
    }
    
    if (score >= 500) {
      achievements.push({
        id: 'score_500',
        name: '오백점 달성',
        description: '500점을 달성했습니다!',
        unlockedAt: serverTimestamp(),
        icon: '🏆'
      });
    }
    
    if (score >= 1000) {
      achievements.push({
        id: 'score_1000',
        name: '천점 달성',
        description: '1000점을 달성했습니다!',
        unlockedAt: serverTimestamp(),
        icon: '👑'
      });
    }
    
    // 게임 수 업적들
    if (userStats.totalGames >= 10) {
      achievements.push({
        id: 'games_10',
        name: '열 게임',
        description: '10게임을 플레이했습니다!',
        unlockedAt: serverTimestamp(),
        icon: '🎯'
      });
    }
    
    if (userStats.totalGames >= 50) {
      achievements.push({
        id: 'games_50',
        name: '오십 게임',
        description: '50게임을 플레이했습니다!',
        unlockedAt: serverTimestamp(),
        icon: '🎪'
      });
    }
    
    // 새로운 업적이 있다면 저장
    if (achievements.length > 0) {
      const batch = writeBatch(db);
      
      achievements.forEach(achievement => {
        const achievementRef = doc(db, 'users', userId, 'achievements', achievement.id);
        batch.set(achievementRef, achievement, { merge: true });
      });
      
      await batch.commit();
    }
    
    return achievements;
    
  } catch (error) {
    console.error('업적 확인 및 업데이트 중 오류:', error);
    return [];
  }
}
