// Firebase 데이터베이스 유틸리티 함수들
import { 
  collection, 
  doc, 
  addDoc, 
  getDoc, 
  getDocs, 
  updateDoc, 
  deleteDoc, 
  query, 
  where, 
  orderBy, 
  limit, 
  serverTimestamp,
  onSnapshot,
  writeBatch
} from "https://www.gstatic.com/firebasejs/9.22.1/firebase-firestore.js";
import { auth, db } from "../FEGjs/firebase-config.js";

// 에러 처리 유틸리티
class FirebaseError extends Error {
  constructor(message, code, details) {
    super(message);
    this.name = 'FirebaseError';
    this.code = code;
    this.details = details;
  }
}

// 인증 상태 확인
function checkAuth() {
  if (!auth.currentUser) {
    throw new FirebaseError('로그인이 필요합니다.', 'AUTH_REQUIRED');
  }
  return auth.currentUser;
}

// 게임 기록 저장
export async function saveGameRecord(gameId, record) {
  try {
    const user = checkAuth();
    
    const batch = writeBatch(db);
    
    // 개인 기록 저장
    const personalRecordRef = doc(collection(db, 'users', user.uid, 'gameRecords', gameId, 'records'));
    batch.set(personalRecordRef, {
      ...record,
      playedAt: serverTimestamp(),
      userId: user.uid
    });
    
    // 전체 랭킹에 기록 저장
    const globalRecordRef = doc(collection(db, 'games', gameId, 'globalRankings', 'allTime', 'records'));
    batch.set(globalRecordRef, {
      ...record,
      userId: user.uid,
      displayName: user.displayName || '익명',
      achievedAt: serverTimestamp()
    });
    
    // 일일 랭킹에도 저장
    const today = new Date().toISOString().split('T')[0];
    const dailyRecordRef = doc(collection(db, 'games', gameId, 'globalRankings', 'daily', today, 'records'));
    batch.set(dailyRecordRef, {
      ...record,
      userId: user.uid,
      displayName: user.displayName || '익명',
      achievedAt: serverTimestamp()
    });
    
    await batch.commit();
    
    // 사용자 통계 업데이트
    await updateUserGameStats(user.uid, gameId, record.score);
    
    return { success: true, message: '게임 기록이 저장되었습니다.' };
    
  } catch (error) {
    console.error('게임 기록 저장 중 오류:', error);
    throw new FirebaseError(
      '게임 기록 저장에 실패했습니다.', 
      'SAVE_FAILED', 
      error.message
    );
  }
}

// 개인 게임 기록 조회
export async function getPersonalGameRecords(gameId, limitCount = 10) {
  try {
    const user = checkAuth();
    
    const recordsRef = collection(db, 'users', user.uid, 'gameRecords', gameId, 'records');
    const q = query(recordsRef, orderBy('playedAt', 'desc'), limit(limitCount));
    
    const snapshot = await getDocs(q);
    
    return snapshot.docs.map(doc => ({
      id: doc.id,
      ...doc.data()
    }));
    
  } catch (error) {
    console.error('개인 기록 조회 중 오류:', error);
    throw new FirebaseError(
      '개인 기록 조회에 실패했습니다.', 
      'FETCH_FAILED', 
      error.message
    );
  }
}

// 전체 랭킹 조회
export async function getGlobalRankings(gameId, rankingType = 'allTime', limitCount = 10) {
  try {
    const rankingsRef = collection(db, 'games', gameId, 'globalRankings', rankingType, 'records');
    const q = query(rankingsRef, orderBy('score', 'desc'), limit(limitCount));
    
    const snapshot = await getDocs(q);
    
    return snapshot.docs.map(doc => ({
      id: doc.id,
      ...doc.data()
    }));
    
  } catch (error) {
    console.error('전체 랭킹 조회 중 오류:', error);
    throw new FirebaseError(
      '랭킹 조회에 실패했습니다.', 
      'FETCH_FAILED', 
      error.message
    );
  }
}

// 사용자 프로필 업데이트
export async function updateUserProfile(profileData) {
  try {
    const user = checkAuth();
    
    const profileRef = doc(db, 'users', user.uid, 'profile', 'basic');
    
    await updateDoc(profileRef, {
      ...profileData,
      updatedAt: serverTimestamp()
    }, { merge: true });
    
    return { success: true, message: '프로필이 업데이트되었습니다.' };
    
  } catch (error) {
    console.error('프로필 업데이트 중 오류:', error);
    throw new FirebaseError(
      '프로필 업데이트에 실패했습니다.', 
      'UPDATE_FAILED', 
      error.message
    );
  }
}

// 게임별 최고 기록 조회
export async function getPersonalBestRecords() {
  try {
    const user = checkAuth();
    
    const gameIds = ['cosmos_hero', 'fruit_game', 'shape_game', 'ball_game'];
    const bestRecords = {};
    
    await Promise.all(gameIds.map(async (gameId) => {
      try {
        const recordsRef = collection(db, 'users', user.uid, 'gameRecords', gameId, 'records');
        const q = query(recordsRef, orderBy('score', 'desc'), limit(1));
        const snapshot = await getDocs(q);
        
        if (!snapshot.empty) {
          bestRecords[gameId] = {
            id: snapshot.docs[0].id,
            ...snapshot.docs[0].data()
          };
        }
      } catch (error) {
        console.warn(`${gameId} 최고 기록 조회 실패:`, error);
      }
    }));
    
    return bestRecords;
    
  } catch (error) {
    console.error('최고 기록 조회 중 오류:', error);
    throw new FirebaseError(
      '최고 기록 조회에 실패했습니다.', 
      'FETCH_FAILED', 
      error.message
    );
  }
}

// 사용자 게임 통계 업데이트
async function updateUserGameStats(userId, gameId, score) {
  try {
    const statsRef = doc(db, 'users', userId, 'gameRecords', gameId);
    
    // 기존 통계 가져오기
    const statsDoc = await getDoc(statsRef);
    const currentStats = statsDoc.exists() ? statsDoc.data() : {
      totalGames: 0,
      totalScore: 0,
      bestScore: 0,
      averageScore: 0
    };
    
    // 새로운 통계 계산
    const newTotalGames = currentStats.totalGames + 1;
    const newTotalScore = currentStats.totalScore + score;
    const newBestScore = Math.max(currentStats.bestScore, score);
    const newAverageScore = Math.round(newTotalScore / newTotalGames);
    
    // 통계 업데이트
    await updateDoc(statsRef, {
      totalGames: newTotalGames,
      totalScore: newTotalScore,
      bestScore: newBestScore,
      averageScore: newAverageScore,
      lastPlayed: serverTimestamp()
    }, { merge: true });
    
  } catch (error) {
    console.error('사용자 통계 업데이트 중 오류:', error);
    // 통계 업데이트 실패는 게임 기록 저장을 막지 않음
  }
}

// 실시간 게임 기록 구독
export function subscribeToGameRecords(gameId, callback) {
  try {
    const user = checkAuth();
    
    const recordsRef = collection(db, 'users', user.uid, 'gameRecords', gameId, 'records');
    const q = query(recordsRef, orderBy('playedAt', 'desc'), limit(5));
    
    return onSnapshot(q, (snapshot) => {
      const records = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      }));
      callback(records);
    });
    
  } catch (error) {
    console.error('실시간 구독 중 오류:', error);
    throw new FirebaseError(
      '실시간 구독에 실패했습니다.', 
      'SUBSCRIPTION_FAILED', 
      error.message
    );
  }
}

// 게임 통계 조회
export async function getGameStatistics(gameId) {
  try {
    const statsRef = doc(db, 'games', gameId, 'statistics');
    const statsDoc = await getDoc(statsRef);
    
    if (statsDoc.exists()) {
      return statsDoc.data();
    } else {
      return {
        totalPlayers: 0,
        totalGames: 0,
        averageScore: 0,
        topScore: 0
      };
    }
    
  } catch (error) {
    console.error('게임 통계 조회 중 오류:', error);
    throw new FirebaseError(
      '게임 통계 조회에 실패했습니다.', 
      'FETCH_FAILED', 
      error.message
    );
  }
} 