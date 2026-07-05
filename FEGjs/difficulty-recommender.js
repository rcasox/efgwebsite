// 게임 난이도 자동 추천 시스템 (머신러닝 기반)
import { 
    auth, 
    db,
    collection,
    query,
    where,
    orderBy,
    limit,
    getDocs,
    doc,
    getDoc,
    setDoc,
    serverTimestamp
} from "./firebase-config.js";

// 게임별 난이도 기준점 (게임마다 점수 범위가 다름)
const GAME_DIFFICULTY_THRESHOLDS = {
    'mole_game': { // 두더지 잡기
        easy: { min: 0, max: 500 },
        normal: { min: 500, max: 1500 },
        hard: { min: 1500, max: Infinity }
    },
    'target_rhythm': { // 터치 팡팡
        easy: { min: 0, max: 800 },
        normal: { min: 800, max: 2000 },
        hard: { min: 2000, max: Infinity }
    },
    'mosquito_game': { // 모기 헌터
        easy: { min: 0, max: 600 },
        normal: { min: 600, max: 1500 },
        hard: { min: 1500, max: Infinity }
    },
    'flower_game': { // 꽃 피는 손길
        easy: { min: 0, max: 700 },
        normal: { min: 700, max: 1800 },
        hard: { min: 1800, max: Infinity }
    },
    'brick_game': { // 깨요깨요
        easy: { min: 0, max: 1000 },
        normal: { min: 1000, max: 3000 },
        hard: { min: 3000, max: Infinity }
    },
    'brick_game_hyper': { // 깨요깨요 하이퍼
        easy: { min: 0, max: 1500 },
        normal: { min: 1500, max: 4000 },
        hard: { min: 4000, max: Infinity }
    },
    'window_wipe': { // 먼지 싹싹
        easy: { min: 0, max: 500 },
        normal: { min: 500, max: 1200 },
        hard: { min: 1200, max: Infinity }
    },
    'reaction_stick': { // 리액션 스틱
        easy: { min: 0, max: 600 },
        normal: { min: 600, max: 1500 },
        hard: { min: 1500, max: Infinity }
    },
    'target_rhythm_touch': { // 타겟 리듬 터치
        easy: { min: 0, max: 800 },
        normal: { min: 800, max: 2000 },
        hard: { min: 2000, max: Infinity }
    },
    'reach_game': { // 창문 닦기 게임
        easy: { min: 0, max: 500 },
        normal: { min: 500, max: 1200 },
        hard: { min: 1200, max: Infinity }
    },
    'cosmos_hero': { // 코스모스 히어로
        easy: { min: 0, max: 100 },
        normal: { min: 100, max: 300 },
        hard: { min: 300, max: Infinity }
    },
    'ball_avoid_game': { // 공 피하기 게임
        easy: { min: 0, max: 500 },
        normal: { min: 500, max: 1500 },
        hard: { min: 1500, max: Infinity }
    }
};

// 게임 기록 분석 함수
export async function analyzeGamePerformance(gameId) {
    try {
        const user = auth.currentUser;
        if (!user) {
            console.log('사용자가 로그인하지 않았습니다.');
            return null;
        }

        // 최근 20개 기록 가져오기
        const records = [];
        
        // 방법 1: 서브컬렉션에서 가져오기
        try {
            const recordsRef = collection(db, 'users', user.uid, 'gameRecords', gameId, 'records');
            const recordsSnapshot = await getDocs(recordsRef);
            const seenKeys = new Set(); // 중복 제거용
            
            recordsSnapshot.forEach(doc => {
                const data = doc.data();
                if (data.score !== undefined) {
                    let timestamp = null;
                    if (data.createdAt) {
                        timestamp = data.createdAt.toDate ? data.createdAt.toDate() : new Date(data.createdAt);
                    } else if (data.timestamp) {
                        timestamp = data.timestamp.toDate ? data.timestamp.toDate() : new Date(data.timestamp);
                    } else if (data.playedAt) {
                        timestamp = data.playedAt.toDate ? data.playedAt.toDate() : new Date(data.playedAt);
                    }
                    if (timestamp) {
                        // 중복 제거: 같은 점수와 같은 시간(초 단위)의 기록은 제외
                        const key = `${data.score}-${Math.floor(timestamp.getTime() / 1000)}`;
                        if (!seenKeys.has(key)) {
                            seenKeys.add(key);
                            records.push({
                                score: Number(data.score) || 0,
                                timestamp: timestamp
                            });
                        }
                    }
                }
            });
            
            console.log(`${gameId} 게임 기록 로드: ${records.length}개 (서브컬렉션에서)`);
        } catch (error) {
            console.warn(`${gameId} 서브컬렉션 로드 실패:`, error);
            // 서브컬렉션이 없을 수 있으므로 계속 진행
        }
        
        // 방법 2: gameRecords 컬렉션에서 직접 가져오기
        try {
            const allGameRecordsRef = collection(db, 'users', user.uid, 'gameRecords');
            const allRecordsSnapshot = await getDocs(allGameRecordsRef);
            
            const gameNameToId = {
                '타겟 리듬 터치': 'target_rhythm_touch',
                '모기 헌터 게임': 'mosquito_game',
                '꽃 피는 손길': 'flower_game',
                '벽돌 깨기 게임': 'brick_game',
                '벽돌 깨기 하이퍼': 'brick_game_hyper',
                '창문 닦기 게임': 'reach_game',
                '리액션 스틱 게임': 'reaction_stick',
                '두더지 잡기 게임': 'mole_game',
                '코스모스 히어로': 'cosmos_hero',
                '공 피하기 게임': 'ball_avoid_game'
            };
            
            const seenKeys = new Set(); // 중복 제거용
            
            allRecordsSnapshot.forEach(docSnapshot => {
                const data = docSnapshot.data();
                // gameName으로 매핑하거나, doc.id가 gameId와 일치하는 경우
                const mappedGameId = data.gameName ? gameNameToId[data.gameName] : null;
                const isMatchingGame = (mappedGameId === gameId) || (docSnapshot.id === gameId);
                
                if (isMatchingGame && data.score !== undefined) {
                    let timestamp = null;
                    if (data.createdAt) {
                        timestamp = data.createdAt.toDate ? data.createdAt.toDate() : new Date(data.createdAt);
                    } else if (data.timestamp) {
                        timestamp = data.timestamp.toDate ? data.timestamp.toDate() : new Date(data.timestamp);
                    } else if (data.playedAt) {
                        timestamp = data.playedAt.toDate ? data.playedAt.toDate() : new Date(data.playedAt);
                    }
                    if (timestamp) {
                        // 중복 제거: 같은 점수와 같은 시간(초 단위)의 기록은 제외
                        const key = `${data.score}-${Math.floor(timestamp.getTime() / 1000)}`;
                        if (!seenKeys.has(key)) {
                            seenKeys.add(key);
                            records.push({
                                score: Number(data.score) || 0,
                                timestamp: timestamp
                            });
                        }
                    }
                }
            });
            
            console.log(`${gameId} 게임 기록 로드: ${records.length}개 (메인 컬렉션에서)`);
        } catch (error) {
            console.warn('전체 게임 기록 로드 실패:', error);
        }
        
        // 방법 3: gameRecords/{gameId} 문서에서 직접 가져오기 (일부 게임은 여기에 저장됨)
        if (records.length === 0) {
            try {
                const gameRecordRef = doc(db, 'users', user.uid, 'gameRecords', gameId);
                const gameRecordDoc = await getDoc(gameRecordRef);
                
                if (gameRecordDoc.exists()) {
                    const data = gameRecordDoc.data();
                    // gameRecords/{gameId} 문서에 직접 저장된 경우
                    if (data.score !== undefined) {
                        let timestamp = null;
                        if (data.createdAt) {
                            timestamp = data.createdAt.toDate ? data.createdAt.toDate() : new Date(data.createdAt);
                        } else if (data.timestamp) {
                            timestamp = data.timestamp.toDate ? data.timestamp.toDate() : new Date(data.timestamp);
                        } else if (data.playedAt) {
                            timestamp = data.playedAt.toDate ? data.playedAt.toDate() : new Date(data.playedAt);
                        } else {
                            timestamp = new Date(); // 기본값
                        }
                        records.push({
                            score: Number(data.score) || 0,
                            timestamp: timestamp
                        });
                    }
                }
                
                console.log(`${gameId} 게임 기록 로드: ${records.length}개 (gameRecords 문서에서)`);
            } catch (error) {
                console.warn(`${gameId} gameRecords 문서 로드 실패:`, error);
            }
        }

        // 최종 중복 제거 (같은 점수와 같은 시간의 기록)
        const uniqueRecords = [];
        const finalSeenKeys = new Set();
        records.forEach(record => {
            const key = `${record.score}-${Math.floor(record.timestamp.getTime() / 1000)}`;
            if (!finalSeenKeys.has(key)) {
                finalSeenKeys.add(key);
                uniqueRecords.push(record);
            }
        });
        
        if (uniqueRecords.length === 0) {
            return {
                averageScore: 0,
                recentAverage: 0,
                trend: 'stable',
                recommendedDifficulty: 'normal',
                confidence: 0.3,
                recordCount: 0
            };
        }

        // 시간순 정렬
        uniqueRecords.sort((a, b) => a.timestamp - b.timestamp);
        
        console.log(`${gameId} 최종 기록 수: ${uniqueRecords.length}개 (중복 제거 후)`);
        
        // 최근 10개만 사용
        const recentRecords = uniqueRecords.slice(-10);
        const allScores = uniqueRecords.map(r => r.score);
        const recentScores = recentRecords.map(r => r.score);

        // 통계 계산
        const averageScore = allScores.reduce((sum, s) => sum + s, 0) / allScores.length;
        const recentAverage = recentScores.reduce((sum, s) => sum + s, 0) / recentScores.length;
        
        // 표준편차 계산
        const variance = allScores.reduce((sum, s) => sum + Math.pow(s - averageScore, 2), 0) / allScores.length;
        const standardDeviation = Math.sqrt(variance);
        
        // 추세 계산 (여러 방법으로 종합 판단)
        let trend = 'stable';
        let trendScore = 0; // 추세 점수 (양수면 향상, 음수면 하락)
        
        // 방법 1: 최근 5개 vs 이전 5개 비교
        const trendScores = uniqueRecords.slice(-10);
        if (trendScores.length >= 6) {
            const olderAvg = trendScores.slice(0, 5).reduce((sum, r) => sum + r.score, 0) / 5;
            const newerAvg = trendScores.slice(-5).reduce((sum, r) => sum + r.score, 0) / 5;
            if (olderAvg > 0) {
                const trendChange = ((newerAvg - olderAvg) / olderAvg) * 100;
                trendScore += trendChange; // 추세 점수 누적
            }
        }

        // 방법 2: 최근 기록의 전반부 vs 후반부 비교
        if (recentScores.length >= 3) {
            const firstHalf = recentScores.slice(0, Math.floor(recentScores.length / 2));
            const secondHalf = recentScores.slice(Math.floor(recentScores.length / 2));
            const firstAvg = firstHalf.reduce((sum, s) => sum + s, 0) / firstHalf.length;
            const secondAvg = secondHalf.reduce((sum, s) => sum + s, 0) / secondHalf.length;
            if (firstAvg > 0) {
                const change = ((secondAvg - firstAvg) / firstAvg) * 100;
                trendScore += change; // 추세 점수 누적
            }
        }
        
        // 방법 3: 선형 추세 분석 (최근 기록들의 전반적인 기울기)
        if (recentScores.length >= 3) {
            // 선형 회귀로 기울기 계산
            const n = recentScores.length;
            let sumX = 0, sumY = 0, sumXY = 0, sumX2 = 0;
            for (let i = 0; i < n; i++) {
                const x = i;
                const y = recentScores[i];
                sumX += x;
                sumY += y;
                sumXY += x * y;
                sumX2 += x * x;
            }
            const slope = (n * sumXY - sumX * sumY) / (n * sumX2 - sumX * sumX);
            const avgY = sumY / n;
            if (avgY > 0) {
                const slopePercent = (slope / avgY) * 100;
                trendScore += slopePercent * 2; // 선형 추세는 가중치 2배
            }
        }
        
        // 추세 점수 기반으로 최종 추세 결정
        // 임계값을 낮춰서 더 민감하게 반응하도록 수정
        if (trendScore > 10) {
            trend = 'improving';
        } else if (trendScore < -10) {
            trend = 'declining';
        } else {
            trend = 'stable';
        }

        // 난이도 추천
        const recommendedDifficulty = recommendDifficulty(gameId, recentAverage, trend, standardDeviation);
        
        // 신뢰도 계산 (기록이 많을수록, 일관성이 높을수록 신뢰도 높음)
        const consistency = standardDeviation / (averageScore || 1); // 변동계수
        const recordCountRatio = Math.min(uniqueRecords.length / 20, 1); // 최대 20개 기준
        const confidence = Math.min(0.3 + (1 - consistency) * 0.4 + recordCountRatio * 0.3, 1.0);

        return {
            averageScore,
            recentAverage,
            standardDeviation,
            trend,
            recommendedDifficulty,
            confidence,
            recordCount: uniqueRecords.length,
            bestScore: Math.max(...allScores),
            worstScore: Math.min(...allScores)
        };
    } catch (error) {
        console.error('게임 성능 분석 오류:', error);
        return null;
    }
}

// 난이도 추천 알고리즘
function recommendDifficulty(gameId, averageScore, trend, standardDeviation) {
    const thresholds = GAME_DIFFICULTY_THRESHOLDS[gameId];
    if (!thresholds) {
        // 기본값 (게임별 기준이 없으면)
        if (averageScore < 500) return 'easy';
        if (averageScore < 1500) return 'normal';
        return 'hard';
    }

    // 현재 평균 점수 기반 난이도
    let baseDifficulty = 'normal';
    if (averageScore < thresholds.normal.min) {
        baseDifficulty = 'easy';
    } else if (averageScore >= thresholds.hard.min) {
        baseDifficulty = 'hard';
    }

    // 추세 기반 조정
    if (trend === 'improving' && baseDifficulty !== 'hard') {
        // 실력이 향상되면 난이도 상향
        if (baseDifficulty === 'easy') baseDifficulty = 'normal';
        else if (baseDifficulty === 'normal') baseDifficulty = 'hard';
    } else if (trend === 'declining' && baseDifficulty !== 'easy') {
        // 실력이 하락하면 난이도 하향
        if (baseDifficulty === 'hard') baseDifficulty = 'normal';
        else if (baseDifficulty === 'normal') baseDifficulty = 'easy';
    }

    // 변동성이 크면 (표준편차가 평균의 50% 이상) 난이도 유지 또는 하향
    const coefficientOfVariation = standardDeviation / (averageScore || 1);
    if (coefficientOfVariation > 0.5 && baseDifficulty !== 'easy') {
        if (baseDifficulty === 'hard') baseDifficulty = 'normal';
    }

    return baseDifficulty;
}

// 사용자의 게임별 난이도 설정 저장
export async function saveDifficultyPreference(gameId, difficulty) {
    try {
        const user = auth.currentUser;
        if (!user) {
            console.log('사용자가 로그인하지 않았습니다.');
            return false;
        }

        try {
            const difficultyRef = doc(db, 'users', user.uid, 'gamePreferences', gameId);
            await setDoc(difficultyRef, {
                difficulty: difficulty,
                updatedAt: serverTimestamp(),
                autoAdjusted: true
            }, { merge: true });

            console.log(`✅ ${gameId} 난이도 설정 저장: ${difficulty}`);
            return true;
        } catch (permissionError) {
            // 권한 오류는 조용히 무시 (로컬 스토리지에 저장)
            console.warn('Firebase 저장 권한 오류, 로컬 스토리지에 저장:', permissionError);
            try {
                const localKey = `gameDifficulty_${gameId}`;
                localStorage.setItem(localKey, difficulty);
                return true;
            } catch (localError) {
                console.error('로컬 스토리지 저장 실패:', localError);
                return false;
            }
        }
    } catch (error) {
        console.error('난이도 설정 저장 오류:', error);
        return false;
    }
}

// 사용자의 게임별 난이도 설정 불러오기
export async function loadDifficultyPreference(gameId) {
    try {
        const user = auth.currentUser;
        if (!user) {
            return 'normal'; // 기본값
        }

        try {
            const difficultyRef = doc(db, 'users', user.uid, 'gamePreferences', gameId);
            const difficultyDoc = await getDoc(difficultyRef);
            
            if (difficultyDoc.exists()) {
                const data = difficultyDoc.data();
                return data.difficulty || 'normal';
            }
        } catch (permissionError) {
            // 권한 오류 발생 시 로컬 스토리지에서 확인
            console.warn('Firebase 읽기 권한 오류, 로컬 스토리지 확인:', permissionError);
            try {
                const localKey = `gameDifficulty_${gameId}`;
                const localDifficulty = localStorage.getItem(localKey);
                if (localDifficulty) {
                    return localDifficulty;
                }
            } catch (localError) {
                console.warn('로컬 스토리지 읽기 실패:', localError);
            }
            return 'normal';
        }

        // 저장된 설정이 없으면 분석 기반 추천 (권한이 있을 때만)
        try {
            const analysis = await analyzeGamePerformance(gameId);
            if (analysis && analysis.recommendedDifficulty) {
                // 추천 난이도 저장 시도 (권한이 있을 때만)
                try {
                    await saveDifficultyPreference(gameId, analysis.recommendedDifficulty);
                } catch (saveError) {
                    console.warn('난이도 설정 저장 권한 오류 (분석 결과만 반환):', saveError);
                }
                return analysis.recommendedDifficulty;
            }
        } catch (analysisError) {
            console.warn('게임 성능 분석 오류 (기본값 사용):', analysisError);
        }

        return 'normal'; // 기본값
    } catch (error) {
        console.error('난이도 설정 불러오기 오류:', error);
        return 'normal';
    }
}

// 자동 난이도 업데이트 (게임 종료 후 호출)
export async function updateDifficultyAfterGame(gameId, finalScore) {
    try {
        const analysis = await analyzeGamePerformance(gameId);
        if (!analysis) return;

        // 최근 평균 점수와 현재 점수 비교
        const scoreRatio = finalScore / (analysis.recentAverage || 1);
        
        // 점수가 최근 평균의 1.5배 이상이면 난이도 상향 고려
        // 점수가 최근 평균의 0.7배 이하면 난이도 하향 고려
        let newDifficulty = analysis.recommendedDifficulty;
        
        if (scoreRatio >= 1.5 && analysis.recommendedDifficulty !== 'hard') {
            if (analysis.recommendedDifficulty === 'easy') {
                newDifficulty = 'normal';
            } else if (analysis.recommendedDifficulty === 'normal') {
                newDifficulty = 'hard';
            }
        } else if (scoreRatio <= 0.7 && analysis.recommendedDifficulty !== 'easy') {
            if (analysis.recommendedDifficulty === 'hard') {
                newDifficulty = 'normal';
            } else if (analysis.recommendedDifficulty === 'normal') {
                newDifficulty = 'easy';
            }
        }

        // 난이도가 변경되었으면 저장
        if (newDifficulty !== analysis.recommendedDifficulty) {
            await saveDifficultyPreference(gameId, newDifficulty);
            console.log(`🎯 난이도 자동 조정: ${analysis.recommendedDifficulty} → ${newDifficulty}`);
        }

        return newDifficulty;
    } catch (error) {
        console.error('난이도 자동 업데이트 오류:', error);
        return null;
    }
}

