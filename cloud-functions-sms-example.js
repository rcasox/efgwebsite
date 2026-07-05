// Firebase Cloud Functions를 사용한 SMS 발신 예제
// 이 파일은 참고용이며, 실제로는 Firebase Functions 폴더에 배포해야 합니다.

// 설치 필요 패키지:
// npm install firebase-functions firebase-admin twilio
// 또는
// npm install firebase-functions firebase-admin @aws-sdk/client-sns (AWS SNS 사용 시)

const functions = require('firebase-functions');
const admin = require('firebase-admin');
admin.initializeApp();

// Twilio를 사용한 SMS 발신 (예제)
// const twilio = require('twilio');
// const client = twilio(process.env.TWILIO_ACCOUNT_SID, process.env.TWILIO_AUTH_TOKEN);

// 관리자 핸드폰 번호 (환경 변수로 설정 권장)
const ADMIN_PHONE = '+821012345678'; // 실제 번호로 변경 필요

// 가족 지원 프로그램 등록 시 SMS 발신
exports.notifyFamilySupportProgram = functions.firestore
  .document('familySupportPrograms/{programId}')
  .onCreate(async (snap, context) => {
    const data = snap.data();
    
    // 승인 대기 상태일 때만 알림
    if (data.status === 'pending') {
      const message = `[EFG 관리자 알림]\n새 가족 지원 프로그램이 등록되었습니다.\n\n기관: ${data.organizationName || '익명'}\n제목: ${data.programTitle || '제목 없음'}\n\n어드민 페이지에서 확인해주세요.`;
      
      // Twilio를 사용한 SMS 발신 (예제)
      // try {
      //   await client.messages.create({
      //     body: message,
      //     from: process.env.TWILIO_PHONE_NUMBER,
      //     to: ADMIN_PHONE
      //   });
      //   console.log('SMS 발신 성공:', ADMIN_PHONE);
      // } catch (error) {
      //   console.error('SMS 발신 실패:', error);
      // }
      
      // 또는 HTTP 요청을 통한 SMS 발신 (예: 카카오 알림톡, 네이버 클라우드 플랫폼 등)
      // const axios = require('axios');
      // try {
      //   await axios.post('YOUR_SMS_API_ENDPOINT', {
      //     phone: ADMIN_PHONE,
      //     message: message
      //   });
      // } catch (error) {
      //   console.error('SMS 발신 실패:', error);
      // }
      
      console.log('가족 지원 프로그램 알림:', message);
      return null;
    }
  });

// 환우회 모임 등록 시 SMS 발신
exports.notifyPatientCommunityMeeting = functions.firestore
  .document('patientCommunityMeetings/{meetingId}')
  .onCreate(async (snap, context) => {
    const data = snap.data();
    
    // 승인 대기 상태일 때만 알림
    if (data.status === 'pending') {
      const message = `[EFG 관리자 알림]\n새 환우회 모임이 등록되었습니다.\n\n기관: ${data.organizationName || '익명'}\n제목: ${data.meetingTitle || '제목 없음'}\n\n어드민 페이지에서 확인해주세요.`;
      
      // SMS 발신 로직 (위와 동일)
      console.log('환우회 모임 알림:', message);
      return null;
    }
  });

// 광고 제안 등록 시 SMS 발신
exports.notifyAdvertisementInquiry = functions.firestore
  .document('partnershipInquiries/{inquiryId}')
  .onCreate(async (snap, context) => {
    const data = snap.data();
    
    // 광고 제안이고 검토 대기 상태일 때만 알림
    if (data.partnershipType === 'advertisement' && data.status === 'pending') {
      const message = `[EFG 관리자 알림]\n새 광고 제안이 등록되었습니다.\n\n회사: ${data.company || '익명'}\n담당자: ${data.contact || '-'}\n연락처: ${data.phone || '-'}\n\n어드민 페이지에서 확인해주세요.`;
      
      // SMS 발신 로직 (위와 동일)
      console.log('광고 제안 알림:', message);
      return null;
    }
  });

// 통합 알림 함수 (모든 제안을 한 번에 처리)
exports.notifyNewProposal = functions.firestore
  .document('{collection}/{docId}')
  .onCreate(async (snap, context) => {
    const collection = context.params.collection;
    const data = snap.data();
    
    let message = '';
    let title = '';
    
    // 컬렉션별로 메시지 구성
    if (collection === 'familySupportPrograms' && data.status === 'pending') {
      title = '새 가족 지원 프로그램';
      message = `기관: ${data.organizationName || '익명'}\n제목: ${data.programTitle || '제목 없음'}`;
    } else if (collection === 'patientCommunityMeetings' && data.status === 'pending') {
      title = '새 환우회 모임';
      message = `기관: ${data.organizationName || '익명'}\n제목: ${data.meetingTitle || '제목 없음'}`;
    } else if (collection === 'partnershipInquiries' && data.partnershipType === 'advertisement' && data.status === 'pending') {
      title = '새 광고 제안';
      message = `회사: ${data.company || '익명'}\n담당자: ${data.contact || '-'}`;
    } else {
      return null; // 알림 대상이 아님
    }
    
    const fullMessage = `[EFG 관리자 알림]\n${title}이(가) 등록되었습니다.\n\n${message}\n\n어드민 페이지에서 확인해주세요.`;
    
    // SMS 발신
    // 실제 SMS 발신 코드는 위의 예제를 참고하여 구현
    
    console.log('새 제안 알림:', fullMessage);
    return null;
  });

// 사용 방법:
// 1. Firebase CLI 설치: npm install -g firebase-tools
// 2. Firebase 로그인: firebase login
// 3. 프로젝트 초기화: firebase init functions
// 4. 위 코드를 functions/index.js에 추가
// 5. 필요한 패키지 설치: cd functions && npm install
// 6. 배포: firebase deploy --only functions
//
// 환경 변수 설정 (Twilio 사용 시):
// firebase functions:config:set twilio.account_sid="YOUR_ACCOUNT_SID"
// firebase functions:config:set twilio.auth_token="YOUR_AUTH_TOKEN"
// firebase functions:config:set twilio.phone_number="YOUR_PHONE_NUMBER"
// firebase functions:config:set admin.phone="YOUR_ADMIN_PHONE"

