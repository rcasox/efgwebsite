// 재활 진행도 예측 AI 시스템
// 시계열 데이터 분석을 통한 회복 예측 및 목표 달성 시간 계산

import { 
    auth, 
    db,
    collection,
    getDocs,
    doc,
    getDoc,
    query,
    where,
    orderBy,
    limit
} from "./firebase-config.js";

/**
 * 재활 진행도 예측 AI 클래스
 */
class RecoveryPredictionAI {
    constructor() {
        this.predictionWindow = 30; // 30일 예측
        this.minDataPoints = 5; // 최소 5일 데이터 필요
    }

    /**
     * 사용자의 게임 기록을 시계열 데이터로 변환
     */
    async loadTimeSeriesData(gameId = null, days = 90) {
        try {
            const user = auth.currentUser;
            if (!user) {
                console.log('사용자가 로그인하지 않았습니다.');
                return null;
            }

            const records = [];
            const cutoffDate = new Date();
            cutoffDate.setDate(cutoffDate.getDate() - days);

            // 서브컬렉션에서 기록 가져오기 (limit 추가로 읽기 수 제한)
            if (gameId) {
                try {
                    const recordsRef = collection(db, 'users', user.uid, 'gameRecords', gameId, 'records');
                    // 최근 200개만 가져오기 (읽기 수 제한)
                    const recordsQuery = query(recordsRef, limit(200));
                    const recordsSnapshot = await getDocs(recordsQuery);
                    
                    recordsSnapshot.forEach(doc => {
                        const data = doc.data();
                        if (data.score !== undefined) {
                            let timestamp = null;
                            if (data.createdAt) {
                                timestamp = data.createdAt.toDate ? data.createdAt.toDate() : new Date(data.createdAt);
                            } else if (data.timestamp) {
                                timestamp = data.timestamp.toDate ? data.timestamp.toDate() : new Date(data.timestamp);
                            }
                            
                            if (timestamp && timestamp >= cutoffDate) {
                                records.push({
                                    score: Number(data.score) || 0,
                                    date: timestamp,
                                    gameId: gameId
                                });
                            }
                        }
                    });
                } catch (error) {
                    console.warn(`${gameId} 서브컬렉션 로드 실패:`, error);
                }
            } else {
                // 모든 게임 기록 가져오기
                try {
                    const allGameRecordsRef = collection(db, 'users', user.uid, 'gameRecords');
                    const allRecordsSnapshot = await getDocs(allGameRecordsRef);
                    
                    allRecordsSnapshot.forEach(doc => {
                        const data = doc.data();
                        if (data.score !== undefined && data.gameName) {
                            let timestamp = null;
                            if (data.createdAt) {
                                timestamp = data.createdAt.toDate ? data.createdAt.toDate() : new Date(data.createdAt);
                            } else if (data.timestamp) {
                                timestamp = data.timestamp.toDate ? data.timestamp.toDate() : new Date(data.timestamp);
                            }
                            
                            if (timestamp && timestamp >= cutoffDate) {
                                records.push({
                                    score: Number(data.score) || 0,
                                    date: timestamp,
                                    gameName: data.gameName
                                });
                            }
                        }
                    });
                } catch (error) {
                    console.warn('전체 게임 기록 로드 실패:', error);
                }
            }

            // 날짜별로 그룹화 및 평균 계산
            const dailyData = this.groupByDate(records);
            
            return {
                rawRecords: records,
                dailyData: dailyData,
                totalDays: dailyData.length,
                dateRange: {
                    start: dailyData.length > 0 ? dailyData[0].date : null,
                    end: dailyData.length > 0 ? dailyData[dailyData.length - 1].date : null
                }
            };
        } catch (error) {
            console.error('시계열 데이터 로드 오류:', error);
            return null;
        }
    }

    /**
     * 기록을 날짜별로 그룹화
     */
    groupByDate(records) {
        const grouped = {};
        
        records.forEach(record => {
            const dateKey = this.getDateKey(record.date);
            if (!grouped[dateKey]) {
                grouped[dateKey] = {
                    date: new Date(record.date.getFullYear(), record.date.getMonth(), record.date.getDate()),
                    scores: [],
                    count: 0
                };
            }
            grouped[dateKey].scores.push(record.score);
            grouped[dateKey].count++;
        });

        // 날짜별 평균 점수 계산
        const dailyData = Object.values(grouped)
            .map(item => ({
                date: item.date,
                averageScore: item.scores.reduce((sum, s) => sum + s, 0) / item.scores.length,
                maxScore: Math.max(...item.scores),
                minScore: Math.min(...item.scores),
                playCount: item.count,
                totalScore: item.scores.reduce((sum, s) => sum + s, 0)
            }))
            .sort((a, b) => a.date - b.date);

        return dailyData;
    }

    /**
     * 날짜를 키로 변환 (YYYY-MM-DD)
     */
    getDateKey(date) {
        const d = new Date(date);
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    }

    /**
     * 선형 회귀를 사용한 간단한 예측
     */
    linearRegression(data) {
        if (data.length < 2) return null;

        const n = data.length;
        let sumX = 0, sumY = 0, sumXY = 0, sumX2 = 0;

        data.forEach((point, index) => {
            const x = index; // 시간 인덱스
            const y = point.averageScore;
            sumX += x;
            sumY += y;
            sumXY += x * y;
            sumX2 += x * x;
        });

        const slope = (n * sumXY - sumX * sumY) / (n * sumX2 - sumX * sumX);
        const intercept = (sumY - slope * sumX) / n;

        return { slope, intercept };
    }

    /**
     * 이동 평균 기반 예측 (더 안정적)
     */
    movingAveragePrediction(data, window = null) {
        // 데이터가 적으면 사용 가능한 모든 데이터 사용
        const actualWindow = window || Math.min(7, data.length);
        if (data.length < 2) return null;

        const recentData = data.slice(-actualWindow);
        const avgScore = recentData.reduce((sum, d) => sum + d.averageScore, 0) / recentData.length;
        
        // 최근 추세 계산
        const trend = this.calculateTrend(recentData);
        
        return {
            currentAverage: avgScore,
            trend: trend,
            predictedNext: avgScore + trend
        };
    }

    /**
     * 추세 계산 (최근 데이터의 변화율)
     */
    calculateTrend(data) {
        if (data.length < 2) return 0;

        const firstHalf = data.slice(0, Math.floor(data.length / 2));
        const secondHalf = data.slice(Math.floor(data.length / 2));
        
        const firstAvg = firstHalf.reduce((sum, d) => sum + d.averageScore, 0) / firstHalf.length;
        const secondAvg = secondHalf.reduce((sum, d) => sum + d.averageScore, 0) / secondHalf.length;
        
        return (secondAvg - firstAvg) / firstHalf.length; // 일일 변화율
    }

    /**
     * 재활 진행도 예측
     */
    async predictRecoveryProgress(gameId = null, targetScore = null) {
        try {
            const timeSeriesData = await this.loadTimeSeriesData(gameId);
            
            if (!timeSeriesData || timeSeriesData.dailyData.length < this.minDataPoints) {
                return {
                    success: false,
                    message: `최소 ${this.minDataPoints}일 이상의 데이터가 필요합니다. (현재: ${timeSeriesData?.dailyData.length || 0}일)`,
                    data: null
                };
            }

            const dailyData = timeSeriesData.dailyData;
            
            // 선형 회귀 예측
            const linearModel = this.linearRegression(dailyData);
            
            // 이동 평균 예측
            const movingAvg = this.movingAveragePrediction(dailyData);
            
            // 현재 진행도 계산
            const currentProgress = this.calculateProgress(dailyData);
            
            // 목표 달성 예상 시간 계산
            const targetAchievement = targetScore ? 
                this.predictTargetAchievement(dailyData, targetScore, linearModel) : null;

            // 향후 30일 예측 데이터 생성
            const futurePredictions = this.generateFuturePredictions(
                dailyData, 
                linearModel, 
                movingAvg,
                this.predictionWindow
            );

            return {
                success: true,
                currentProgress: currentProgress,
                predictions: futurePredictions,
                targetAchievement: targetAchievement,
                statistics: {
                    currentAverage: dailyData[dailyData.length - 1].averageScore,
                    bestScore: Math.max(...dailyData.map(d => d.maxScore)),
                    improvementRate: this.calculateImprovementRate(dailyData),
                    consistency: this.calculateConsistency(dailyData),
                    trend: movingAvg?.trend || 0
                },
                model: {
                    linear: linearModel,
                    movingAverage: movingAvg
                }
            };
        } catch (error) {
            console.error('재활 진행도 예측 오류:', error);
            return {
                success: false,
                message: '예측 중 오류가 발생했습니다.',
                error: error.message
            };
        }
    }

    /**
     * 현재 진행도 계산 (0-100%)
     */
    calculateProgress(dailyData) {
        if (dailyData.length < 2) return 0;

        // 데이터가 적으면 사용 가능한 데이터로 계산
        const halfPoint = Math.floor(dailyData.length / 2);
        const firstHalf = dailyData.slice(0, Math.max(1, halfPoint));
        const lastHalf = dailyData.slice(halfPoint);

        const firstAvg = firstHalf.reduce((sum, d) => sum + d.averageScore, 0) / firstHalf.length;
        const lastAvg = lastHalf.reduce((sum, d) => sum + d.averageScore, 0) / lastHalf.length;

        if (firstAvg === 0) return 100; // 시작 점수가 0이면 100% 진행

        const improvement = ((lastAvg - firstAvg) / firstAvg) * 100;
        return Math.max(0, Math.min(100, 50 + improvement)); // 50% 기준으로 조정
    }

    /**
     * 목표 점수 달성 예상 시간 계산
     */
    predictTargetAchievement(dailyData, targetScore, linearModel) {
        if (!linearModel || linearModel.slope <= 0) {
            return {
                achievable: false,
                message: '현재 추세로는 목표 달성이 어렵습니다.'
            };
        }

        const lastData = dailyData[dailyData.length - 1];
        const currentScore = lastData.averageScore;
        
        if (currentScore >= targetScore) {
            return {
                achievable: true,
                days: 0,
                message: '이미 목표를 달성했습니다! 🎉'
            };
        }

        const scoreGap = targetScore - currentScore;
        const daysNeeded = Math.ceil(scoreGap / linearModel.slope);
        const targetDate = new Date(lastData.date);
        targetDate.setDate(targetDate.getDate() + daysNeeded);

        return {
            achievable: true,
            days: daysNeeded,
            targetDate: targetDate,
            message: `약 ${daysNeeded}일 후 목표 달성 예상 (${targetDate.toLocaleDateString('ko-KR')})`
        };
    }

    /**
     * 향후 예측 데이터 생성
     */
    generateFuturePredictions(dailyData, linearModel, movingAvg, days) {
        const predictions = [];
        const lastDate = new Date(dailyData[dailyData.length - 1].date);
        const lastScore = dailyData[dailyData.length - 1].averageScore;

        for (let i = 1; i <= days; i++) {
            const futureDate = new Date(lastDate);
            futureDate.setDate(futureDate.getDate() + i);

            // 선형 회귀 예측
            const linearPrediction = linearModel ? 
                linearModel.intercept + linearModel.slope * (dailyData.length + i - 1) : null;

            // 이동 평균 기반 예측
            const movingPrediction = movingAvg ? 
                lastScore + movingAvg.trend * i : null;

            // 두 예측의 평균 (더 안정적)
            const finalPrediction = linearPrediction && movingPrediction ?
                (linearPrediction + movingPrediction) / 2 : 
                (linearPrediction || movingPrediction || lastScore);

            predictions.push({
                date: futureDate,
                predictedScore: Math.max(0, finalPrediction), // 음수 방지
                confidence: this.calculateConfidence(dailyData.length, i)
            });
        }

        return predictions;
    }

    /**
     * 예측 신뢰도 계산
     */
    calculateConfidence(dataPoints, daysAhead) {
        // 데이터가 많을수록, 예측 기간이 짧을수록 신뢰도 높음
        // 5일 데이터부터 시작하여 신뢰도 계산 (5일 = 0.5, 30일 이상 = 1.0)
        const dataConfidence = Math.min(1, Math.max(0.5, dataPoints / 30)); // 5일 이상이면 최소 50% 신뢰도
        const timeConfidence = Math.max(0.3, 1 - (daysAhead / 60)); // 60일 이후는 30% 신뢰도
        
        return (dataConfidence * 0.6 + timeConfidence * 0.4);
    }

    /**
     * 개선율 계산 (%)
     */
    calculateImprovementRate(dailyData) {
        if (dailyData.length < 2) return 0;

        // 데이터가 적으면 사용 가능한 데이터로 계산
        const halfPoint = Math.floor(dailyData.length / 2);
        const firstHalf = dailyData.slice(0, Math.max(1, halfPoint));
        const lastHalf = dailyData.slice(halfPoint);

        const firstAvg = firstHalf.reduce((sum, d) => sum + d.averageScore, 0) / firstHalf.length;
        const lastAvg = lastHalf.reduce((sum, d) => sum + d.averageScore, 0) / lastHalf.length;

        if (firstAvg === 0) return 0;
        return ((lastAvg - firstAvg) / firstAvg) * 100;
    }

    /**
     * 일관성 계산 (표준편차 기반)
     */
    calculateConsistency(dailyData) {
        if (dailyData.length < 2) return 0;

        const scores = dailyData.map(d => d.averageScore);
        const avg = scores.reduce((sum, s) => sum + s, 0) / scores.length;
        const variance = scores.reduce((sum, s) => sum + Math.pow(s - avg, 2), 0) / scores.length;
        const stdDev = Math.sqrt(variance);

        // 변동계수 (낮을수록 일관성 높음)
        const coefficientOfVariation = avg > 0 ? stdDev / avg : 1;
        
        // 일관성 점수 (0-100, 높을수록 일관성 높음)
        return Math.max(0, Math.min(100, (1 - coefficientOfVariation) * 100));
    }
}

// 싱글톤 인스턴스 생성
const recoveryPredictionAI = new RecoveryPredictionAI();

// 주요 함수 export
export async function predictRecoveryProgress(gameId = null, targetScore = null) {
    return await recoveryPredictionAI.predictRecoveryProgress(gameId, targetScore);
}

export async function loadTimeSeriesData(gameId = null, days = 90) {
    return await recoveryPredictionAI.loadTimeSeriesData(gameId, days);
}

export { RecoveryPredictionAI };

