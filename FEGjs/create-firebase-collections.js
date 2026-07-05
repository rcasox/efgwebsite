// Firebase 컬렉션 자동 생성 스크립트
import { db } from './firebase-config.js';
import { 
  collection, 
  doc, 
  setDoc, 
  serverTimestamp,
  writeBatch 
} from 'firebase/firestore';

// 초기 컬렉션 구조 생성
export async function createInitialCollections() {
  console.log('🔥 Firebase 컬렉션 생성 시작...');
  
  try {
    const batch = writeBatch(db);
    
    // 1. 사용자 컬렉션 템플릿 생성
    await createUserTemplate(batch);
    
    // 2. 게임 컬렉션 생성
    await createGameCollections(batch);
    
    // 3. 커뮤니티 컬렉션 생성
    await createCommunityCollections(batch);
    
    // 4. QnA 컬렉션 생성
    await createQnACollections(batch);
    
    // 5. 관리자 컬렉션 생성
    await createAdminCollections(batch);
    
    // 6. 시스템 설정 컬렉션 생성
    await createSystemCollections(batch);
    
    // 배치 커밋
    await batch.commit();
    
    console.log('✅ 모든 컬렉션이 성공적으로 생성되었습니다!');
    return { success: true, message: '컬렉션 생성 완료' };
    
  } catch (error) {
    console.error('❌ 컬렉션 생성 중 오류 발생:', error);
    return { success: false, error: error.message };
  }
}

// 1. 사용자 컬렉션 템플릿 생성
async function createUserTemplate(batch) {
  console.log('👤 사용자 컬렉션 템플릿 생성 중...');
  
  const userTemplate = {
    profile: {
      basic: {
        nickname: '새사용자',
        email: 'user@example.com',
        createdAt: serverTimestamp(),
        lastLogin: serverTimestamp(),
        level: 1,
        currentExp: 0,
        maxExp: 100,
        profileImage: '../image/FEG5.jpg'
      },
      detailed: {
        birthDate: '1990-01-01',
        carrier: '미설정',
        phone: '미설정',
        address: '미설정',
        emergencyContact: '미설정',
        medicalHistory: '미설정',
        diagnosis: '미설정',
        diagnosisDate: '미설정'
      }
    },
    settings: {
      general: {
        language: 'ko',
        theme: 'light',
        notifications: true,
        soundEnabled: true
      },
      game: {
        defaultDifficulty: 'normal',
        autoSave: true,
        tutorialEnabled: true
      },
      privacy: {
        profileVisibility: 'public',
        showRankings: true,
        allowFriendRequests: true
      }
    },
    gameRecords: {},
    gameStats: {},
    achievements: {},
    weeklyProgress: {},
    activityHistory: {
      activities: {},
      dailyStats: {},
      monthlyStats: {}
    },
    notifications: {},
    gameAnalytics: {
      performance: {},
      recommendations: {}
    }
  };
  
  const userTemplateRef = doc(db, 'users', 'template');
  batch.set(userTemplateRef, userTemplate);
  
  console.log('✅ 사용자 템플릿 생성 완료');
}

// 2. 게임 컬렉션 생성
async function createGameCollections(batch) {
  console.log('🎮 게임 컬렉션 생성 중...');
  
  const games = [
    {
      id: '3',
      name: '과일 썰기 게임',
      englishName: 'Fruit Slicing Game',
      description: '손 떨림을 조절하고 미세한 움직임을 개선하는 훈련 게임',
      category: '재활',
      difficulty: 'easy',
      targetUsers: ['파킨슨', '일반'],
      instructions: '과일이 떨어지기 전에 정확하게 자르세요',
      imageUrl: '../image/fruit_game.jpg'
    },
    {
      id: '4',
      name: '도형 그리기 게임',
      englishName: 'Shape Drawing Game',
      description: '전신 균형감각과 보행 능력을 향상시키는 운동 게임',
      category: '균형',
      difficulty: 'medium',
      targetUsers: ['파킨슨', '일반'],
      instructions: '화면에 나타나는 도형을 따라 그리세요',
      imageUrl: '../image/shape_game.jpg'
    },
    {
      id: '11',
      name: '리듬 게임',
      englishName: 'Rhythm Game',
      description: '음악에 맞춰 움직이며 전신 협응력을 향상시키는 게임',
      category: '협응력',
      difficulty: 'hard',
      targetUsers: ['파킨슨', '일반'],
      instructions: '음악의 리듬에 맞춰 버튼을 누르세요',
      imageUrl: '../image/planet_game.jpg'
    },
    {
      id: 'crosstouch',
      name: '크로스 터치 챌린지',
      englishName: 'Cross Touch Challenge',
      description: '양손 교차 운동으로 뇌 활성화와 협응력을 향상시키는 게임',
      category: '뇌활성화',
      difficulty: 'medium',
      targetUsers: ['파킨슨', '일반'],
      instructions: '양손을 교차하여 표시되는 위치를 터치하세요',
      imageUrl: '../image/Touch with both hands.jpg'
    },
    {
      id: '가위바위보',
      name: '가위바위보 게임',
      englishName: 'Rock Paper Scissors Game',
      description: '음악에 맞춰 움직이며 전신 협응력을 향상시키는 게임',
      category: '협응력',
      difficulty: 'hard',
      targetUsers: ['파킨슨', '일반'],
      instructions: 'AI와 가위바위보를 하고 승리하세요',
      imageUrl: '../image/Rock paper scissors.jpg'
    },
    {
      id: '공피하기',
      name: '공 피하기 게임',
      englishName: 'Ball Dodge Game',
      description: '반응 속도와 회피 능력을 향상시키는 게임',
      category: '반응속도',
      difficulty: 'medium',
      targetUsers: ['파킨슨', '일반'],
      instructions: '떨어지는 공을 피하세요',
      imageUrl: '../image/ball_game.jpg'
    },
    {
      id: '타겟터치게임',
      name: '타겟 터치 게임',
      englishName: 'Target Touch Game',
      description: '손-눈 협응력을 향상시키는 게임',
      category: '협응력',
      difficulty: 'easy',
      targetUsers: ['파킨슨', '일반'],
      instructions: '화면에 나타나는 타겟을 정확히 터치하세요',
      imageUrl: '../image/target_game.jpg'
    },
    {
      id: '창문닦끼',
      name: '창문 닦기 게임',
      englishName: 'Window Cleaning Game',
      description: '손의 정밀한 움직임을 훈련하는 게임',
      category: '정밀동작',
      difficulty: 'medium',
      targetUsers: ['파킨슨', '일반'],
      instructions: '창문을 깨끗하게 닦으세요',
      imageUrl: '../image/window.jpg'
    },
    {
      id: '축구공',
      name: '축구공 게임',
      englishName: 'Soccer Ball Game',
      description: '발의 정확성과 힘 조절을 훈련하는 게임',
      category: '하체운동',
      difficulty: 'medium',
      targetUsers: ['파킨슨', '일반'],
      instructions: '축구공을 골대에 정확히 넣으세요',
      imageUrl: '../image/축구공.jpg'
    },
    {
      id: '양손터치게임',
      name: '양손 터치 게임',
      englishName: 'Both Hands Touch Game',
      description: '양손 협응력을 향상시키는 게임',
      category: '협응력',
      difficulty: 'medium',
      targetUsers: ['파킨슨', '일반'],
      instructions: '양손으로 동시에 표시되는 위치를 터치하세요',
      imageUrl: '../image/Touch with both hands.jpg'
    },
    {
      id: '손뻗기',
      name: '손 뻗기 게임',
      englishName: 'Hand Stretching Game',
      description: '상지 근력과 유연성을 향상시키는 게임',
      category: '상지운동',
      difficulty: 'easy',
      targetUsers: ['파킨슨', '일반'],
      instructions: '화면에 표시되는 방향으로 손을 뻗으세요',
      imageUrl: '../image/left.png'
    },
    {
      id: '상자옮기기',
      name: '상자 옮기기 게임',
      englishName: 'Box Moving Game',
      description: '물체 조작 능력과 계획성을 향상시키는 게임',
      category: '인지능력',
      difficulty: 'medium',
      targetUsers: ['파킨슨', '일반'],
      instructions: '상자를 목표 위치로 옮기세요',
      imageUrl: '../image/block_stack.jpg'
    },
    {
      id: '블록쌓기',
      name: '블록 쌓기 게임',
      englishName: 'Block Stacking Game',
      description: '공간 인식과 정밀한 조작 능력을 향상시키는 게임',
      category: '공간인식',
      difficulty: 'medium',
      targetUsers: ['파킨슨', '일반'],
      instructions: '블록을 높게 쌓으세요',
      imageUrl: '../image/block_stack.jpg'
    },
    {
      id: '벽돌깨기',
      name: '벽돌 깨기 게임',
      englishName: 'Brick Breaking Game',
      description: '반응 속도와 정확성을 향상시키는 게임',
      category: '반응속도',
      difficulty: 'hard',
      targetUsers: ['파킨슨', '일반'],
      instructions: '공을 이용해 모든 벽돌을 깨세요',
      imageUrl: '../image/Brick breaking.jpg'
    },
    {
      id: '발차기맞추기',
      name: '발차기 맞추기 게임',
      englishName: 'Kick Target Game',
      description: '하체 근력과 정확성을 향상시키는 게임',
      category: '하체운동',
      difficulty: 'medium',
      targetUsers: ['파킨슨', '일반'],
      instructions: '발로 표시되는 타겟을 정확히 맞추세요',
      imageUrl: '../image/kick.jpg'
    },
    {
      id: '무릎각도보석수집',
      name: '무릎 각도 보석 수집',
      englishName: 'Knee Angle Gem Collection',
      description: '무릎 관절의 각도를 조절하는 훈련 게임',
      category: '관절운동',
      difficulty: 'easy',
      targetUsers: ['파킨슨', '일반'],
      instructions: '무릎 각도를 조절하여 보석을 수집하세요',
      imageUrl: '../image/knee_game.jpg'
    },
    {
      id: '빛의 길 따라 걷기',
      name: '빛의 길 따라 걷기',
      englishName: 'Follow the Light Path',
      description: '균형감각과 보행 능력을 향상시키는 게임',
      category: '보행훈련',
      difficulty: 'medium',
      targetUsers: ['파킨슨', '일반'],
      instructions: '빛이 표시하는 길을 따라 걷으세요',
      imageUrl: '../image/light_path.jpg'
    },
    {
      id: '가상 장애물 뛰어넘기',
      name: '가상 장애물 뛰어넘기',
      englishName: 'Virtual Obstacle Jump',
      description: '점프 능력과 타이밍을 향상시키는 게임',
      category: '점프훈련',
      difficulty: 'hard',
      targetUsers: ['파킨슨', '일반'],
      instructions: '가상 장애물을 뛰어넘으세요',
      imageUrl: '../image/balance_game.jpg'
    }
  ];
  
  for (const game of games) {
    const gameRef = doc(db, 'games', game.id);
    const gameData = {
      ...game,
      isActive: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      statistics: {
        totalPlays: 0,
        totalPlayers: 0,
        averageScore: 0,
        bestScore: 0,
        topPlayer: null,
        lastUpdated: serverTimestamp()
      },
      dailyStats: {}
    };
    
    batch.set(gameRef, gameData);
  }
  
  console.log(`✅ ${games.length}개 게임 컬렉션 생성 완료`);
}

// 3. 커뮤니티 컬렉션 생성
async function createCommunityCollections(batch) {
  console.log('💬 커뮤니티 컬렉션 생성 중...');
  
  // 게시글 템플릿
  const postTemplate = {
    authorId: 'template',
    authorName: '템플릿',
    authorNickname: '템플릿',
    title: '새 게시글',
    content: '게시글 내용을 입력하세요...',
    category: '일반',
    tags: [],
    likes: 0,
    views: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    isEdited: false,
    status: 'active',
    isPinned: false,
    featured: false
  };
  
  const postTemplateRef = doc(db, 'posts', 'template');
  batch.set(postTemplateRef, postTemplate);
  
  // 댓글 템플릿
  const commentTemplate = {
    postId: 'template',
    authorId: 'template',
    authorName: '템플릿',
    authorNickname: '템플릿',
    content: '댓글 내용을 입력하세요...',
    likes: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    isEdited: false,
    parentCommentId: null,
    replyTo: null,
    status: 'active'
  };
  
  const commentTemplateRef = doc(db, 'comments', 'template');
  batch.set(commentTemplateRef, commentTemplate);
  
  console.log('✅ 커뮤니티 컬렉션 생성 완료');
}

// 4. QnA 컬렉션 생성
async function createQnACollections(batch) {
  console.log('❓ QnA 컬렉션 생성 중...');
  
  // QnA 템플릿
  const qnaTemplate = {
    userId: 'template',
    userName: '템플릿',
    userEmail: 'template@example.com',
    category: '일반',
    subject: '새 질문',
    question: '질문 내용을 입력하세요...',
    answer: '',
    answeredBy: null,
    answeredByName: null,
    status: 'pending',
    priority: 'medium',
    tags: [],
    createdAt: serverTimestamp(),
    answeredAt: null,
    closedAt: null,
    rating: null
  };
  
  const qnaTemplateRef = doc(db, 'qna', 'template');
  batch.set(qnaTemplateRef, qnaTemplate);
  
  // 상담 템플릿
  const consultationTemplate = {
    userId: 'template',
    userName: '템플릿',
    userEmail: 'template@example.com',
    type: 'initial',
    subject: '새 상담',
    message: '상담 내용을 입력하세요...',
    status: 'pending',
    assignedTo: null,
    assignedToName: null,
    priority: 'medium',
    scheduledDate: null,
    duration: 30,
    notes: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    completedAt: null,
    rating: null
  };
  
  const consultationTemplateRef = doc(db, 'consultations', 'template');
  batch.set(consultationTemplateRef, consultationTemplate);
  
  // 건강 평가 템플릿
  const healthAssessmentTemplate = {
    userId: 'template',
    userName: '템플릿',
    assessmentType: '일반',
    questions: [],
    results: {
      status: '평가중',
      message: '평가가 진행 중입니다...',
      compatibility: 0,
      recommendations: [],
      riskLevel: 'low'
    },
    gameRecommendations: {
      easy: [],
      all: []
    },
    createdAt: serverTimestamp(),
    expiresAt: null
  };
  
  const healthAssessmentTemplateRef = doc(db, 'healthAssessments', 'template');
  batch.set(healthAssessmentTemplateRef, healthAssessmentTemplate);
  
  console.log('✅ QnA 컬렉션 생성 완료');
}

// 5. 관리자 컬렉션 생성
async function createAdminCollections(batch) {
  console.log('⚙️ 관리자 컬렉션 생성 중...');
  
  // 관리자 템플릿
  const adminTemplate = {
    users: {
      profile: {},
      activities: {},
      reports: {},
      actions: {}
    },
    content: {
      posts: {},
      comments: {},
      qna: {}
    },
    games: {
      statistics: {},
      reports: {},
      maintenance: {}
    },
    system: {
      announcements: {},
      maintenance: {},
      analytics: {},
      settings: {}
    }
  };
  
  const adminTemplateRef = doc(db, 'admin', 'template');
  batch.set(adminTemplateRef, adminTemplate);
  
  console.log('✅ 관리자 컬렉션 생성 완료');
}

// 6. 시스템 설정 컬렉션 생성
async function createSystemCollections(batch) {
  console.log('🔧 시스템 컬렉션 생성 중...');
  
  // 시스템 설정
  const systemSettings = {
    maintenance: false,
    version: '1.0.0',
    features: {
      games: true,
      community: true,
      qna: true,
      analytics: true
    },
    announcements: [],
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  };
  
  const systemSettingsRef = doc(db, 'system', 'settings');
  batch.set(systemSettingsRef, systemSettings);
  
  // 게임 카테고리
  const gameCategories = [
    { id: 'rehabilitation', name: '재활', description: '재활 훈련 게임', icon: '🏥', color: '#2C6EAB' },
    { id: 'balance', name: '균형', description: '균형감각 향상 게임', icon: '⚖️', color: '#27AE60' },
    { id: 'coordination', name: '협응력', description: '손-눈 협응력 게임', icon: '🎯', color: '#E67E22' },
    { id: 'reaction', name: '반응속도', description: '반응 속도 향상 게임', icon: '⚡', color: '#E74C3C' },
    { id: 'cognitive', name: '인지능력', description: '인지 능력 향상 게임', icon: '🧠', color: '#9B59B6' }
  ];
  
  for (const category of gameCategories) {
    const categoryRef = doc(db, 'system', 'gameCategories', category.id);
    const categoryData = {
      ...category,
      isActive: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    };
    
    batch.set(categoryRef, categoryData);
  }
  
  // 운동 태그
  const exerciseTags = [
    { id: 'upper_body', name: '상지운동', category: 'rehabilitation', description: '상체 근력 향상', difficulty: 'easy' },
    { id: 'lower_body', name: '하지운동', category: 'rehabilitation', description: '하체 근력 향상', difficulty: 'medium' },
    { id: 'balance', name: '균형운동', category: 'balance', description: '균형감각 향상', difficulty: 'medium' },
    { id: 'coordination', name: '협응운동', category: 'coordination', description: '협응력 향상', difficulty: 'hard' },
    { id: 'cognitive', name: '인지운동', category: 'cognitive', description: '인지 능력 향상', difficulty: 'medium' }
  ];
  
  for (const tag of exerciseTags) {
    const tagRef = doc(db, 'system', 'exerciseTags', tag.id);
    const tagData = {
      ...tag,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    };
    
    batch.set(tagRef, tagData);
  }
  
  // 업적 정의
  const achievementDefinitions = [
    { id: 'first_win', name: '첫 승리', description: '첫 번째 게임에서 승리', icon: '🏆', category: 'game', requirements: { gamesPlayed: 1 }, rewards: { exp: 100 } },
    { id: 'speed_demon', name: '속도의 신', description: '빠른 속도로 게임 완료', icon: '⚡', category: 'game', requirements: { speed: 150 }, rewards: { exp: 200 } },
    { id: 'accuracy_master', name: '정확성 마스터', description: '높은 정확도로 게임 완료', icon: '🎯', category: 'game', requirements: { accuracy: 95 }, rewards: { exp: 300 } },
    { id: 'streak_king', name: '연속 달성왕', description: '7일 연속 게임 플레이', icon: '🔥', category: 'activity', requirements: { streakDays: 7 }, rewards: { exp: 500 } },
    { id: 'community_contributor', name: '커뮤니티 기여자', description: '10개 게시글 작성', icon: '✍️', category: 'community', requirements: { postsCreated: 10 }, rewards: { exp: 400 } }
  ];
  
  for (const achievement of achievementDefinitions) {
    const achievementRef = doc(db, 'system', 'achievementDefinitions', achievement.id);
    const achievementData = {
      ...achievement,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    };
    
    batch.set(achievementRef, achievementData);
  }
  
  console.log('✅ 시스템 컬렉션 생성 완료');
}

// 컬렉션 생성 실행 함수
export async function initializeFirebaseCollections() {
  console.log('🚀 Firebase 컬렉션 초기화 시작...');
  
  try {
    const result = await createInitialCollections();
    
    if (result.success) {
      console.log('🎉 Firebase 컬렉션 초기화 완료!');
      console.log('📊 생성된 컬렉션:');
      console.log('  - users (사용자 관리)');
      console.log('  - games (게임 시스템)');
      console.log('  - posts (커뮤니티)');
      console.log('  - qna (QnA & 상담)');
      console.log('  - admin (관리자)');
      console.log('  - system (시스템 설정)');
      
      return result;
    } else {
      console.error('❌ 컬렉션 초기화 실패:', result.error);
      return result;
    }
    
  } catch (error) {
    console.error('❌ 예상치 못한 오류:', error);
    return { success: false, error: error.message };
  }
}

// 개별 컬렉션 생성 함수들
export {
  createUserTemplate,
  createGameCollections,
  createCommunityCollections,
  createQnACollections,
  createAdminCollections,
  createSystemCollections
};

// 기본 내보내기
export default {
  initializeFirebaseCollections,
  createInitialCollections
};
