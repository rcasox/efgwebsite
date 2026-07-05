const functions = require('firebase-functions');
const admin = require('firebase-admin');
const axios = require('axios');
const path = require('path');
const fs = require('fs');

admin.initializeApp();

// [보안 및 Rate Limiting 로직 - 기존과 동일하게 유지]
const rateLimitStore = new Map();
const blockedIPs = new Set(); 
function checkRateLimit(identifier, maxRequests, windowMs) {
    const now = Date.now();
    const key = `${identifier}_${Math.floor(now / windowMs)}`;
    if (blockedIPs.has(identifier)) return false;
    if (!rateLimitStore.has(key)) {
        rateLimitStore.set(key, { count: 0, resetTime: now + windowMs });
    }
    const record = rateLimitStore.get(key);
    record.count++;
    return record.count <= maxRequests;
}

// 전화번호 형식 검증 함수 (숫자만 남은 상태에서 체크)
function validatePhoneNumber(cleanedPhone) {
    if (!cleanedPhone || typeof cleanedPhone !== 'string') return false;
    
    // 한국 번호: 11자리(01012345678) 또는 10자리(구형 0111234567)
    if (cleanedPhone.length === 11) {
        // 11자리: 010, 011, 016, 017, 018, 019로 시작
        return /^01[0-9]\d{8}$/.test(cleanedPhone);
    } else if (cleanedPhone.length === 10) {
        // 10자리: 011, 016, 017, 018, 019로 시작 (구형 번호)
        return /^01[1-9]\d{7}$/.test(cleanedPhone);
    }
    
    return false;
}

// 인증번호 형식 검증
function validateCode(code) {
    if (!code || typeof code !== 'string') return false;
    // 4-6자리 숫자
    return /^[0-9]{4,6}$/.test(code);
}

// SMS 인증번호 발송 함수
exports.sendVerificationSMS = functions
    .runWith({ 
        timeoutSeconds: 30, 
        memory: '256MB',
        vpcConnectorEgressSettings: 'ALL_TRAFFIC' // VPC 커넥터를 통한 모든 트래픽 강제
    })
    .https.onCall(async (data, context) => {
        // Rate Limiting 적용
        const identifier = context.auth?.uid || context.rawRequest?.ip || 'anonymous';
        if (!checkRateLimit(identifier, 5, 60000)) {
            throw new functions.https.HttpsError('resource-exhausted', '요청이 너무 많습니다.');
        }

        // [핵심 수정] 하이픈(-), 공백 등 숫자가 아닌 모든 문자를 제거하여 규격을 맞춤
        const rawPhone = String(data.phone || "");
        const phoneNumber = rawPhone.replace(/[^0-9]/g, ''); 
        const code = String(data.code || "").trim();

        console.log(`[DEBUG] 입력번호: ${rawPhone} -> 가공번호: ${phoneNumber}`);

        // 전화번호 형식 검증
        if (!validatePhoneNumber(phoneNumber)) {
            console.error(`⚠️ 잘못된 전화번호 형식: ${phoneNumber}`);
            throw new functions.https.HttpsError('invalid-argument', '올바른 전화번호 형식이 아닙니다.');
        }
        
        // 인증번호 형식 검증
        if (!validateCode(code)) {
            console.error(`⚠️ 잘못된 인증번호 형식: ${code}`);
            throw new functions.https.HttpsError('invalid-argument', '올바른 인증번호 형식이 아닙니다.');
        }

        // 알리고 API 설정
        const ALIGO_API_KEY = functions.config().aligo?.api_key || process.env.ALIGO_API_KEY;
        const ALIGO_USER_ID = functions.config().aligo?.user_id || process.env.ALIGO_USER_ID;
        
        // 발신번호 강제 고정: 알리고에 등록된 공식 발신번호 (하이픈 없는 숫자로 하드코딩)
        // 변수나 설정값이 아닌 직접 하드코딩하여 변경 불가능하게 고정
        const ALIGO_SENDER = '01095722522';
        
        // 발신번호 검증: 하드코딩된 값과 일치하는지 확인
        if (ALIGO_SENDER !== '01095722522') {
            console.error('❌ 발신번호가 예상과 다릅니다:', ALIGO_SENDER);
            throw new functions.https.HttpsError('internal', '발신번호 설정 오류');
        }
        
        const message = `[EFG] 인증번호는 ${code}입니다.`;

        try {
            const FormData = require('form-data');
            const formData = new FormData();
            formData.append('key', ALIGO_API_KEY);
            formData.append('user_id', ALIGO_USER_ID);
            // sender 파라미터에 하드코딩된 발신번호 직접 사용 (변수 참조 최소화)
            formData.append('sender', '01095722522'); // 하드코딩 강제
            formData.append('receiver', phoneNumber);
            formData.append('msg', message);
            
            // 실제 발송 모드로 전환
            formData.append('testmode_yn', 'N'); 

            const response = await axios.post('https://apis.aligo.in/send/', formData, {
                headers: formData.getHeaders()
            });

            console.log('[DEBUG] Aligo API 전체 응답:', JSON.stringify(response.data, null, 2));
            console.log('[DEBUG] result_code:', response.data?.result_code);
            console.log('[DEBUG] message:', response.data?.message || response.data?.msg);
            console.log('[DEBUG] success_cnt:', response.data?.success_cnt);
            console.log('[DEBUG] error_cnt:', response.data?.error_cnt);

            // Aligo API 응답 코드 확인
            const resultCode = response.data?.result_code;
            const resultMessage = response.data?.message || response.data?.msg || '알 수 없는 오류';
            const successCnt = response.data?.success_cnt || 0;
            const errorCnt = response.data?.error_cnt || 0;

            // result_code가 '1'이면 성공, 하지만 실제 발송 여부도 확인
            if (resultCode === '1') {
                if (successCnt > 0) {
                    console.log(`✅ SMS 발송 성공 - 성공: ${successCnt}건, 실패: ${errorCnt}건`);
                    return { success: true, message: '인증번호가 발송되었습니다.' };
                } else if (errorCnt > 0) {
                    console.error(`⚠️ SMS 발송 실패 - 성공: ${successCnt}건, 실패: ${errorCnt}건`);
                    throw new Error(`SMS 발송에 실패했습니다. (실패 건수: ${errorCnt})`);
                } else {
                    // result_code는 1이지만 성공/실패 건수 정보가 없는 경우
                    console.log('✅ Aligo API 응답: 성공 (건수 정보 없음)');
                    return { success: true, message: '인증번호가 발송되었습니다.' };
                }
            } else {
                // result_code가 '1'이 아닌 경우 - 상세 에러 로깅
                const errorDetails = {
                    result_code: resultCode,
                    message: resultMessage,
                    success_cnt: successCnt,
                    error_cnt: errorCnt,
                    msg_id: response.data?.msg_id,
                    msg_type: response.data?.msg_type,
                    full_response: JSON.stringify(response.data, null, 2)
                };
                console.error('❌ Aligo API 오류 상세:', errorDetails);
                throw new Error(`SMS 발송 실패: ${resultMessage} (코드: ${resultCode}, 성공: ${successCnt}건, 실패: ${errorCnt}건)`);
            }
        } catch (error) {
            console.error('[ERROR] SMS 발송 실패 상세:', {
                message: error.message,
                response: error.response?.data,
                status: error.response?.status,
                stack: error.stack
            });

            // 이미 HttpsError인 경우 그대로 throw
            if (error instanceof functions.https.HttpsError) {
                throw error;
            }

            // Axios 에러인 경우
            if (error.response) {
                const errorData = error.response.data;
                const errorCode = errorData?.result_code || error.response.status;
                const errorMsg = errorData?.message || errorData?.msg || error.message;
                
                throw new functions.https.HttpsError('internal', `SMS 발송 실패: ${errorMsg} (코드: ${errorCode})`);
            }

            // 기타 에러
            throw new functions.https.HttpsError('internal', error.message || 'SMS 발송에 실패했습니다.');
        }
    });

// 전화번호 중복 확인 함수
exports.checkPhoneDuplicate = functions
    .runWith({
        timeoutSeconds: 10,
        memory: '256MB'
    })
    .https.onCall(async (data, context) => {
        // Rate Limiting
        const identifier = context.auth?.uid || context.rawRequest?.ip || 'anonymous';
        if (!checkRateLimit(identifier, 10, 60000)) { // 1분에 최대 10회
            throw new functions.https.HttpsError('resource-exhausted', '요청이 너무 많습니다. 잠시 후 다시 시도해주세요.');
        }
        
        // 전화번호 하이픈 제거
        const phone = String(data.phone || "").replace(/[^0-9]/g, '');
        
        if (!phone || !validatePhoneNumber(phone)) {
            throw new functions.https.HttpsError('invalid-argument', '올바른 전화번호 형식이 아닙니다.');
        }
        
        try {
            const db = admin.firestore();
            
            // 방법 1: registeredUsers 컬렉션에서 phone 필드 검색 (가장 빠름)
            const registeredUsersQuery = await db.collection('registeredUsers')
                .where('phone', '==', phone)
                .limit(1)
                .get();
            
            if (!registeredUsersQuery.empty) {
                return { duplicate: true };
            }
            
            // 방법 2: collectionGroup 쿼리로 모든 profile 컬렉션 검색
            // 모든 users/{userId}/profile/basic 문서를 검색
            const profileQuery = await db.collectionGroup('profile').get();
            
            // 각 profile 문서 중 'basic' 문서의 phone 필드 확인
            for (const profileDoc of profileQuery.docs) {
                // 문서 ID가 'basic'이고 phone 필드가 일치하는지 확인
                if (profileDoc.id === 'basic') {
                    const profileData = profileDoc.data();
                    if (profileData.phone === phone) {
                        return { duplicate: true };
                    }
                }
            }
            
            return { duplicate: false };
            
        } catch (error) {
            console.error('전화번호 중복 확인 오류:', error);
            throw new functions.https.HttpsError('internal', `전화번호 확인 중 오류가 발생했습니다: ${error.message}`);
        }
    });

// 새 환자(회원) 등록 시 관리자에게 SMS 알림 (010-9972-8161)
const ADMIN_NOTIFY_PHONE = '01099728161';

function sendAligoSMS(receiver, message) {
    const FormData = require('form-data');
    const ALIGO_API_KEY = functions.config().aligo?.api_key || process.env.ALIGO_API_KEY;
    const ALIGO_USER_ID = functions.config().aligo?.user_id || process.env.ALIGO_USER_ID;
    const ALIGO_SENDER = '01095722522';

    if (!ALIGO_API_KEY || !ALIGO_USER_ID) {
        console.warn('⚠️ Aligo API 설정이 없어 관리자 SMS 알림을 건너뜁니다.');
        return Promise.resolve({ success: false, reason: 'no_config' });
    }

    const formData = new FormData();
    formData.append('key', ALIGO_API_KEY);
    formData.append('user_id', ALIGO_USER_ID);
    formData.append('sender', ALIGO_SENDER);
    formData.append('receiver', receiver);
    formData.append('msg', message);
    formData.append('testmode_yn', 'N');

    return axios.post('https://apis.aligo.in/send/', formData, {
        headers: formData.getHeaders()
    }).then(res => {
        const resultCode = res.data?.result_code;
        const successCnt = res.data?.success_cnt || 0;
        if (resultCode === '1' && successCnt > 0) {
            console.log(`✅ 관리자 알림 SMS 발송 성공 (${receiver})`);
            return { success: true };
        }
        console.warn('⚠️ Aligo 응답:', res.data);
        return { success: false };
    }).catch(err => {
        console.error('관리자 알림 SMS 발송 실패:', err.message);
        return { success: false };
    });
}

exports.onNewPatientRegistered = functions
    .runWith({ timeoutSeconds: 30, memory: '256MB' })
    .firestore.document('registeredUsers/{userId}')
    .onCreate(async (snap, context) => {
        const userId = context.params.userId;
        const data = snap.data() || {};
        const name = data.name || data.nickname || '이름 없음';
        const message = `[EFG] 새 환자가 등록되었습니다. (${name}) 관리자 페이지에서 확인하세요.`;

        return sendAligoSMS(ADMIN_NOTIFY_PHONE, message);
    });

// ========== 6단계: 표정 분석 예측 (진단/예측 모델) ==========
function loadModelConfig() {
    const configPath = path.join(__dirname, 'model_config.json');
    try {
        const raw = fs.readFileSync(configPath, 'utf8');
        return JSON.parse(raw);
    } catch (e) {
        return {
            type: 'rule_based',
            version: '1.0',
            classes: ['normal', 'suspicious', 'high_risk'],
            rules: {
                blinkRatePerMin: { min: 15, max: 20 },
                expressionAmplitude: { min: 15 },
                expressionVelocity: { min: 20 },
                motorSymmetryScore: { min: 85 }
            }
        };
    }
}

function predictRuleBased(config, features) {
    const rules = config.rules || {};
    let violations = 0;
    if (rules.blinkRatePerMin) {
        const v = features.blinkRatePerMin;
        if (typeof v === 'number' && (v < rules.blinkRatePerMin.min || v > (rules.blinkRatePerMin.max || 999))) violations++;
    }
    if (rules.expressionAmplitude && typeof features.expressionAmplitude === 'number' && features.expressionAmplitude < rules.expressionAmplitude.min) violations++;
    if (rules.expressionVelocity && typeof features.expressionVelocity === 'number' && features.expressionVelocity < rules.expressionVelocity.min) violations++;
    if (rules.motorSymmetryScore && typeof features.motorSymmetryScore === 'number' && features.motorSymmetryScore < rules.motorSymmetryScore.min) violations++;
    const classes = config.classes || ['normal', 'suspicious', 'high_risk'];
    let label, confidence;
    if (violations === 0) { label = classes[0]; confidence = 0.9; }
    else if (violations <= 2) { label = classes[1]; confidence = 0.75; }
    else { label = classes[2]; confidence = 0.8; }
    const probs = { [classes[0]]: violations === 0 ? 0.9 : 0.05, [classes[1]]: violations <= 2 ? 0.75 : 0.1, [classes[2]]: violations > 2 ? 0.8 : 0.05 };
    return { label, confidence, probabilities: probs };
}

function predictLogistic(config, features) {
    const order = config.featureOrder || [];
    const x = order.map(k => Number(features[k]) || 0);
    const mean = config.scaler.mean || [];
    const scale = config.scaler.scale || [];
    const xScaled = x.map((v, i) => (v - (mean[i] || 0)) / (scale[i] || 1));
    const intercept = config.intercept || [];
    const coef = config.coef || [];
    const classes = config.classes || ['normal', 'suspicious', 'high_risk'];
    const scores = (intercept).map((b, i) => b + xScaled.reduce((s, val, j) => s + (coef[i][j] || 0) * val, 0));
    const maxScore = Math.max(...scores);
    const expScores = scores.map(s => Math.exp(Math.min(s - maxScore, 700)));
    const sumExp = expScores.reduce((a, b) => a + b, 0);
    const probabilities = {};
    classes.forEach((c, i) => { probabilities[c] = expScores[i] / sumExp; });
    const idx = scores.indexOf(Math.max(...scores));
    const label = classes[idx];
    const confidence = probabilities[label] || 0;
    return { label, confidence, probabilities };
}

exports.predictFaceAnalysis = functions
    .runWith({ timeoutSeconds: 15, memory: '256MB' })
    .https.onCall(async (data, context) => {
        const config = loadModelConfig();
        const features = {
            blinkRatePerMin: data.blinkRatePerMin,
            meanInterBlinkIntervalMs: data.meanInterBlinkIntervalMs,
            expressionAmplitude: data.expressionAmplitude,
            expressionVelocity: data.expressionVelocity,
            motorSymmetryScore: data.motorSymmetryScore,
            microMovementLevel: data.microMovementLevel
        };
        let result;
        if (config.type === 'logistic') {
            result = predictLogistic(config, features);
        } else {
            result = predictRuleBased(config, features);
        }
        return result;
    });