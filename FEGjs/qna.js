// Firebase 호환성 레이어 사용

// XSS 방지를 위한 HTML 이스케이프 함수
function escapeHtml(text) {
    if (text == null) return '';
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

// 챗봇 지식 베이스
const chatbotKnowledge = {
  // 인사말
  '인사': {
    keywords: ['안녕', '안녕하세요', '하이', 'hi', 'hello', '좋은', '아침', '저녁', '오후', '밤'],
    response: `안녕하세요! 😊 EFG 재활 게임 센터 어시스턴트입니다!

오늘은 어떤 도움이 필요하신가요? 
게임에 대해 궁금한 점이나 일상적인 이야기도 언제든지 해주세요!`
  },

  // 감정 표현
  '감정': {
    keywords: ['고마워', '감사', '고맙', '감사해', '사랑', '좋아', '싫어', '화나', '슬퍼', '기뻐'],
    response: `정말 감사합니다! 😊 
사용자분의 소중한 피드백이 저에게는 큰 힘이 됩니다.

더 도움이 되는 어시스턴트가 되도록 열심히 노력하겠습니다! 💪`
  },

  // 날씨/시간
  '날씨시간': {
    keywords: ['날씨', '비', '눈', '맑', '흐림', '춥', '덥', '시간', '몇시', '오늘', '내일'],
    response: `오늘 날씨가 어떤지 궁금하시군요! 🌤️

날씨가 좋으면 재활 운동하기에 딱 좋은 날이에요! 
실내에서도 EFG 게임으로 충분히 운동할 수 있답니다. 🎮

혹시 게임을 하면서 몸도 움직이고 싶으시다면 추천해드릴 게임이 있어요!`
  },

  // 게임 관련
  '게임': {
    keywords: ['게임', '플레이', '게임방법', '게임플레이', '게임시작', '게임종료'],
    response: `🎮 <strong>EFG 재활 게임 센터</strong><br><br>

<strong>📱 과일 자르기 게임</strong><br>
• 손 움직임과 반응 속도 향상<br>
• 과일을 정확하게 자르는 게임<br>
• 난이도별 단계 제공<br><br>

<strong>⚖️ 균형 게임</strong><br>
• 균형감각과 집중력 향상<br>
• 몸의 중심을 잡는 운동<br>
• 점진적 난이도 증가<br><br>

<strong>🎯 타겟 게임</strong><br>
• 손-눈 협응력 향상<br>
• 정확한 타겟팅 연습<br>
• 다양한 난이도 설정<br><br>

<strong>💡 게임 플레이 팁</strong><br>
• 편안한 자세로 시작하세요<br>
• 정확한 동작을 천천히 연습하세요<br>
• 규칙적으로 플레이하면 효과가 좋습니다`
  },

  // 계정 관리
  '계정': {
    keywords: ['계정', '로그인', '회원가입', '비밀번호', '프로필', '설정'],
    response: `👤 <strong>계정 관리 안내</strong><br><br>

<strong>🔐 로그인/회원가입</strong><br>
• 이메일과 비밀번호로 간편 가입<br>
• 소셜 로그인 지원 (Google, Facebook)<br>
• 비밀번호 찾기 기능 제공<br><br>

<strong>👤 프로필 관리</strong><br>
• 닉네임 변경 가능<br>
• 프로필 이미지 업로드<br>
• 게임 기록 및 통계 확인<br><br>

<strong>⚙️ 설정</strong><br>
• 알림 설정<br>
• 개인정보 관리<br>
• 계정 보안 설정<br><br>

<strong>💡 계정 보안 팁</strong><br>
• 강력한 비밀번호 사용<br>
• 정기적인 비밀번호 변경<br>
• 로그인 기록 확인`
  },

  // 커뮤니티
  '커뮤니티': {
    keywords: ['커뮤니티', '게시글', '댓글', '글쓰기', '소통', '공유'],
    response: `💬 <strong>커뮤니티 이용 방법</strong><br><br>

<strong>📝 게시글 작성</strong><br>
• 로그인 후 글쓰기 버튼 클릭<br>
• 제목과 내용을 자유롭게 작성<br>
• 카테고리별 분류 가능<br><br>

<strong>💬 댓글 시스템</strong><br>
• 게시글에 댓글 작성 가능<br>
• 좋아요 기능으로 소통<br>
• 사용자별 프로필 확인<br><br>

<strong>🔍 검색 및 필터</strong><br>
• 키워드 검색 기능<br>
• 카테고리별 필터링<br>
• 인기순, 최신순 정렬<br><br>

<strong>👥 소통 규칙</strong><br>
• 서로를 배려하는 댓글 작성<br>
• 건전한 소통 문화 조성<br>
• 스팸 및 부적절한 내용 금지`
  },

  // 재활 운동
  '재활': {
    keywords: ['재활', '운동', '치료', '건강', '회복', '의학'],
    response: `🏥 <strong>재활 운동 정보</strong><br><br>

<strong>🎯 재활 운동의 목적</strong><br>
• 신체 기능 회복 및 향상<br>
• 일상생활 활동 능력 증진<br>
• 삶의 질 향상<br><br>

<strong>💪 운동 효과</strong><br>
• 근력 및 지구력 향상<br>
• 균형감각 및 협응력 증진<br>
• 심폐기능 강화<br><br>

<strong>⚠️ 주의사항</strong><br>
• 전문의와 상담 후 시작<br>
• 개인 능력에 맞는 운동 강도<br>
• 통증 시 즉시 중단<br><br>

<strong>💡 운동 팁</strong><br>
• 규칙적인 운동 습관<br>
• 충분한 휴식과 영양<br>
• 점진적 난이도 증가`
  },

  // 기술 지원
  '기술': {
    keywords: ['기술', '오류', '버그', '문제', '지원', '도움'],
    response: `🔧 <strong>기술적 문제 해결</strong><br><br>

<strong>📱 일반적인 문제</strong><br>
• 페이지 로딩이 느린 경우<br>
• 게임이 실행되지 않는 경우<br>
• 로그인이 안 되는 경우<br><br>

<strong>🛠️ 해결 방법</strong><br>
• 브라우저 새로고침<br>
• 캐시 및 쿠키 삭제<br>
• 다른 브라우저로 시도<br><br>

<strong>📞 추가 지원</strong><br>
• 위 방법으로 해결되지 않는 경우<br>
• 직접 문의 폼을 이용해 주세요<br>
• 상세한 오류 내용을 포함해 주시면 빠른 해결이 가능합니다`
  },

  // 일상 대화
  '일상': {
    keywords: ['어떻게', '뭐해', '뭐하', '지내', '잘', '못', '힘들', '피곤', '졸려', '배고파', '목마르'],
    response: `저는 항상 사용자분들을 도와드리기 위해 열심히 일하고 있어요! 😊

혹시 피곤하시거나 힘드시다면, 가벼운 재활 게임으로 스트레스를 풀어보는 것도 좋을 것 같아요! 🎮

무엇이든 편하게 말씀해 주세요. 제가 도와드릴 수 있는 일이 있다면 최선을 다하겠습니다! 💪`
  },

  // 질문/궁금증
  '질문': {
    keywords: ['뭐', '무엇', '어떤', '어디', '언제', '왜', '어떻게', '궁금', '모르', '알려'],
    response: `궁금한 점이 있으시군요! 🤔

EFG 재활 게임 센터에 대해 궁금한 것이나, 게임 플레이 방법, 계정 관리 등 무엇이든 물어보세요!

구체적으로 말씀해 주시면 더 정확하고 도움이 되는 답변을 드릴 수 있어요! 😊`
  },

  // 기본 응답
  '기본': {
    keywords: [],
    response: `안녕하세요! EFG 재활 게임 센터 어시스턴트입니다. 🎮<br><br>

어떤 도움이 필요하신지 구체적으로 말씀해 주시면 더 정확한 답변을 드릴 수 있습니다.<br><br>

<strong>💡 자주 묻는 질문</strong><br>
• 게임 플레이 방법<br>
• 계정 관리<br>
• 커뮤니티 이용<br>
• 재활 운동 정보<br>
• 기술적 문제 해결<br><br>

또는 아래 빠른 질문 버튼을 클릭해 보세요!`
  }
};

// 메시지 전송 함수
window.sendMessage = function() {
  const input = document.getElementById('chat-input');
  const message = input.value.trim();
  
  if (!message) return;
  
  // 사용자 메시지 추가
  addMessage(message, 'user');
  input.value = '';
  
  // 챗봇 응답 생성
  setTimeout(() => {
    const response = generateResponse(message);
    addMessage(response, 'bot');
  }, 1000);
};

// 빠른 질문 함수
window.askQuickQuestion = function(question) {
  addMessage(question, 'user');
  
  setTimeout(() => {
    const response = generateResponse(question);
    addMessage(response, 'bot');
  }, 1000);
};

// 메시지 추가 함수
function addMessage(content, sender) {
  const chatMessages = document.getElementById('chat-messages');
  const messageDiv = document.createElement('div');
  const messageClass = sender === 'user' ? 'user-message' : 'bot-message';
  
  messageDiv.className = `message ${messageClass}`;
  
  const time = new Date();
  const timeString = formatTime(time);
  
  // 사용자 메시지는 이스케이프, 봇 메시지는 HTML 허용 (이미 안전한 응답)
  const safeContent = sender === 'user' ? escapeHtml(content) : content;
  const safeTimeString = escapeHtml(timeString);
  
  messageDiv.innerHTML = `
    <div class="message-content">${safeContent}</div>
    <div class="message-time">${safeTimeString}</div>
  `;
  
  chatMessages.appendChild(messageDiv);
  chatMessages.scrollTop = chatMessages.scrollHeight;
}

// 응답 생성 함수
function generateResponse(userMessage) {
  const message = userMessage.toLowerCase();
  
  // 특별한 인사말 처리
  if (message.includes('안녕') || message.includes('하이') || message.includes('hello')) {
    return `안녕하세요! 😊 반가워요!
    
오늘은 어떤 도움이 필요하신가요? 
게임에 대해 궁금한 점이나 그냥 이야기하고 싶은 것이 있으시면 언제든지 말씀해 주세요!`;
  }
  
  // 감사 표현 처리
  if (message.includes('고마') || message.includes('감사') || message.includes('사랑')) {
    return `정말 감사합니다! 😊 
사용자분의 소중한 말씀이 저에게는 큰 힘이 됩니다.
더 도움이 되는 어시스턴트가 되도록 열심히 노력하겠습니다! 💪`;
  }
  
  // 키워드 매칭
  for (const category in chatbotKnowledge) {
    if (category === '기본') continue;
    
    const keywords = chatbotKnowledge[category].keywords;
    for (const keyword of keywords) {
      if (message.includes(keyword)) {
        return chatbotKnowledge[category].response;
      }
    }
  }
  
  // 특정 질문에 대한 구체적 답변
  if (message.includes('과일') || message.includes('자르기')) {
    return `🍎 <strong>과일 자르기 게임 가이드</strong><br><br>

<strong>🎯 게임 목표</strong><br>
과일을 정확하게 자르면서 점수를 얻는 게임입니다.<br><br>

<strong>🎮 조작 방법</strong><br>
• 마우스로 과일을 클릭하여 자르기<br>
• 정확한 타이밍이 중요합니다<br>
• 연속으로 자르면 콤보 점수!<br><br>

<strong>💡 게임 팁</strong><br>
• 과일이 떨어지는 패턴을 파악하세요<br>
• 빠른 반응보다는 정확한 타이밍이 중요합니다<br>
• 콤보를 유지하면 높은 점수를 얻을 수 있어요!`;
  }
  
  if (message.includes('균형') || message.includes('밸런스')) {
    return `⚖️ <strong>균형 게임 가이드</strong><br><br>

<strong>🎯 게임 목표</strong><br>
화면의 균형을 맞추는 게임입니다.<br><br>

<strong>🎮 조작 방법</strong><br>
• 마우스나 터치로 균형 조절<br>
• 화면의 기울기를 조절하여 균형 유지<br>
• 시간이 지날수록 난이도가 증가합니다<br><br>

<strong>💡 게임 팁</strong><br>
• 천천히 조절하세요<br>
• 균형점을 찾는 것이 중요합니다<br>
• 급하게 움직이면 오히려 불안정해집니다!`;
  }
  
  if (message.includes('타겟') || message.includes('목표')) {
    return `🎯 <strong>타겟 게임 가이드</strong><br><br>

<strong>🎯 게임 목표</strong><br>
화면에 나타나는 타겟을 정확하게 맞추는 게임입니다.<br><br>

<strong>🎮 조작 방법</strong><br>
• 마우스로 타겟을 클릭<br>
• 정확한 위치에 클릭해야 점수 획득<br>
• 시간 제한이 있습니다<br><br>

<strong>💡 게임 팁</strong><br>
• 타겟이 나타나는 패턴을 파악하세요<br>
• 빠른 반응이 중요합니다
• 정확도가 높을수록 높은 점수를 얻을 수 있어요!`;
  }
  
  if (message.includes('로그인') || message.includes('가입')) {
    return `🔐 **로그인/회원가입 가이드**

📝 **회원가입**
1. 회원가입 버튼 클릭
2. 이메일과 비밀번호 입력
3. 닉네임 설정
4. 약관 동의 후 가입 완료

🔑 **로그인**
1. 이메일과 비밀번호 입력
2. 로그인 버튼 클릭
3. 로그인 상태 유지 옵션 선택 가능

💡 **팁**
• 비밀번호는 안전하게 보관하세요
• 로그인 상태 유지를 체크하면 편리합니다
• 비밀번호를 잊어버린 경우 '비밀번호 찾기'를 이용하세요!`;
  }
  
  if (message.includes('커뮤니티') || message.includes('게시글')) {
    return `💬 **커뮤니티 이용 가이드**

📝 **게시글 작성**
1. 커뮤니티 페이지 접속
2. '글쓰기' 버튼 클릭
3. 제목과 내용 작성
4. 게시하기 버튼 클릭

💬 **댓글 작성**
1. 게시글 하단 댓글 입력창 사용
2. 댓글 내용 입력 후 전송
3. 다른 사용자와 소통 가능

🔍 **게시글 찾기**
• 검색창에 키워드 입력
• 카테고리별 필터링
• 인기순, 최신순 정렬 가능

💡 **팁**
• 건전한 소통 문화를 만들어주세요
• 서로를 배려하는 댓글을 작성해주세요!`;
  }
  
  // 기본 응답
  return chatbotKnowledge['기본'].response;
}

// 시간 포맷 함수
function formatTime(date) {
  const now = new Date();
  const diff = now - date;
  
  if (diff < 60000) return '방금 전';
  if (diff < 3600000) return `${Math.floor(diff / 60000)}분 전`;
  if (diff < 86400000) return `${Math.floor(diff / 3600000)}시간 전`;
  return date.toLocaleDateString();
}

// Enter 키 이벤트
document.addEventListener('DOMContentLoaded', () => {
  const chatInput = document.getElementById('chat-input');
  
  chatInput.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') {
      sendMessage();
    }
  });

  // 로그인 상태 확인 및 자동 입력
  checkLoginStatusAndFillForm();
});

// 로그인 상태 확인 및 폼 자동 입력 함수
function checkLoginStatusAndFillForm() {
  console.log('로그인 상태 확인 시작...');
  
  // Firebase v8 호환성 레이어 사용
  if (window.firebase && window.firebase.auth) {
    const auth = window.firebase.auth();
    
    auth.onAuthStateChanged((user) => {
      const nameInput = document.getElementById('name');
      const emailInput = document.getElementById('email');
      
      console.log('Auth 상태 변경:', user);
      
      if (user && nameInput && emailInput) {
        console.log('로그인된 사용자 정보:', user);
        console.log('사용자 이메일:', user.email);
        console.log('사용자 displayName:', user.displayName);
        
        // 이메일 자동 입력
        emailInput.value = user.email || '';
        emailInput.readOnly = true;
        emailInput.style.backgroundColor = '#f8f9fa';
        emailInput.style.color = '#666';
        
        // 이름 자동 입력 (displayName이 있으면 사용, 없으면 이메일에서 추출)
        let userName = user.displayName;
        if (!userName && user.email) {
          userName = user.email.split('@')[0];
        }
        
        if (userName) {
          nameInput.value = userName;
          nameInput.readOnly = true;
          nameInput.style.backgroundColor = '#f8f9fa';
          nameInput.style.color = '#666';
        }
        
        // 로그인된 사용자임을 표시
        const nameLabel = nameInput.previousElementSibling;
        const emailLabel = emailInput.previousElementSibling;
        
        if (nameLabel && nameLabel.tagName === 'LABEL') {
          nameLabel.innerHTML = '이름 <span style="color: #666; font-size: 12px;">(자동 입력됨)</span>';
        }
        
        if (emailLabel && emailLabel.tagName === 'LABEL') {
          emailLabel.innerHTML = '이메일 <span style="color: #666; font-size: 12px;">(자동 입력됨)</span>';
        }
        
        console.log('폼 자동 입력 완료');
        
      } else {
        console.log('로그인되지 않은 사용자 또는 폼 요소 없음');
        // 로그인되지 않은 경우 기본 상태로 유지
        if (nameInput) {
          nameInput.readOnly = false;
          nameInput.style.backgroundColor = '';
          nameInput.style.color = '';
          nameInput.value = '';
        }
        
        if (emailInput) {
          emailInput.readOnly = false;
          emailInput.style.backgroundColor = '';
          emailInput.style.color = '';
          emailInput.value = '';
        }
        
        // 라벨 원래대로 복원
        const nameLabel = nameInput?.previousElementSibling;
        const emailLabel = emailInput?.previousElementSibling;
        
        if (nameLabel && nameLabel.tagName === 'LABEL') {
          nameLabel.innerHTML = '이름';
        }
        
        if (emailLabel && emailLabel.tagName === 'LABEL') {
          emailLabel.innerHTML = '이메일';
        }
      }
    });
  } else {
    console.error('Firebase Auth가 로드되지 않았습니다.');
    // 일정 시간 후 다시 시도
    setTimeout(() => {
      console.log('Firebase Auth 재시도...');
      checkLoginStatusAndFillForm();
    }, 1000);
  }
}

// ✅ 폼 제출 처리
document.addEventListener('DOMContentLoaded', () => {
  const qnaForm = document.getElementById('qna-form');
  
  if (qnaForm) {
    qnaForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      
      const name = document.getElementById('name').value.trim();
      const email = document.getElementById('email').value.trim();
      const title = document.getElementById('subject').value.trim();
      const message = document.getElementById('message').value.trim();
      
      try {
        // Firebase v8 호환성 레이어 사용
        const db = window.firebase.firestore();
        const auth = window.firebase.auth();
        
        // 현재 로그인된 사용자 정보 가져오기
        let userId = null;
        if (auth && auth.currentUser) {
          userId = auth.currentUser.uid;
        }
        
        await db.collection("qna").add({
          name,
          email,
          title,
          message,
          userId: userId, // 사용자 ID 추가
          status: 'pending', // 기본 상태
          timestamp: db.FieldValue.serverTimestamp()
        });
        
        alert('문의가 성공적으로 제출되었습니다!');
        qnaForm.reset();
        
        // 로그인된 사용자라면 다시 자동 입력
        checkLoginStatusAndFillForm();
        
      } catch (error) {
        console.error("문의 제출 실패:", error);
        alert('문의 제출에 실패했습니다. 다시 시도해 주세요.');
      }
    });
  }
});
  