// Firebase 컬렉션 생성 스크립트
import { 
  db, 
  doc, 
  setDoc, 
  serverTimestamp 
} from "./firebase-config.js";
import { collection } from "https://www.gstatic.com/firebasejs/9.22.1/firebase-firestore.js";

// 컬렉션 생성 함수들
export async function createInitialCollections() {
  try {
    console.log("🔥 Firebase 컬렉션 생성 시작...");
    
    // 1. 게임 카테고리 컬렉션 생성
    await createGameCategories();
    
    // 2. 게임 정보 컬렉션 생성
    await createGameInfo();
    
    // 3. 시스템 설정 컬렉션 생성
    await createSystemSettings();
    
    // 4. 업적 정의 컬렉션 생성
    await createAchievementDefinitions();
    
    console.log("✅ 모든 컬렉션 생성 완료!");
    
  } catch (error) {
    console.error("❌ 컬렉션 생성 중 오류:", error);
  }
}

// 게임 카테고리 생성
async function createGameCategories() {
  console.log("🎯 게임 카테고리 생성 시작...");
  
  // 먼저 system 컬렉션 생성
  await setDoc(doc(db, "system", "gameCategories"), {
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  });
  
  const categories = [
    {
      id: "balance",
      name: "균형감각",
      description: "균형과 자세를 향상시키는 게임들",
      icon: "⚖️",
      color: "#00fff2",
      isActive: true
    },
    {
      id: "coordination",
      name: "협응력",
      description: "손과 눈의 협응력을 기르는 게임들",
      icon: "🎯",
      color: "#ff6b6b",
      isActive: true
    },
    {
      id: "strength",
      name: "근력강화",
      description: "근력을 키우는 게임들",
      icon: "💪",
      color: "#4ecdc4",
      isActive: true
    },
    {
      id: "flexibility",
      name: "유연성",
      description: "유연성을 향상시키는 게임들",
      icon: "🧘",
      color: "#45b7d1",
      isActive: true
    }
  ];

  // 각 카테고리를 별도 문서로 생성
  for (const category of categories) {
    await setDoc(doc(db, "system", "gameCategories", category.id), {
      ...category,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });
    console.log(`✅ 게임 카테고리 생성: ${category.name}`);
  }
}

// 게임 정보 생성
async function createGameInfo() {
  const games = [
    {
      id: "가위바위보",
      name: "가위바위보 게임",
      description: "손 제스처를 인식하여 로봇과 가위바위보를 하는 게임",
      category: "coordination",
      difficulty: "normal",
      tags: ["손인식", "제스처", "반응속도"],
      instructions: "로봇이 보여주는 제스처를 정확하게 따라하세요!",
      imageUrl: "/image/Rock paper scissors.jpg",
      isActive: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      statistics: {
        totalPlays: 0,
        averageScore: 0,
        totalPlayers: 0,
        rating: 0
      }
    },
    {
      id: "발차기맞추기",
      name: "발차기 맞추기 게임",
      description: "발로 타겟을 정확하게 맞춰서 점수를 획득하는 게임",
      category: "strength",
      difficulty: "normal",
      tags: ["발인식", "타겟", "정확도"],
      instructions: "빛나는 타겟 위에 발을 가져다 대세요!",
      imageUrl: "/image/kick.jpg",
      isActive: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      statistics: {
        totalPlays: 0,
        averageScore: 0,
        totalPlayers: 0,
        rating: 0
      }
    },
    {
      id: "벽돌깨기",
      name: "벽돌 깨기 게임",
      description: "몸을 움직여 공으로 벽돌을 깨는 게임",
      category: "coordination",
      difficulty: "normal",
      tags: ["전신인식", "공", "벽돌"],
      instructions: "몸을 좌우로 움직여 패들로 공을 받아내세요!",
      imageUrl: "/image/Brick breaking.jpg",
      isActive: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      statistics: {
        totalPlays: 0,
        averageScore: 0,
        totalPlayers: 0,
        rating: 0
      }
    },
    {
      id: "블록쌓기",
      name: "블록쌓기 게임",
      description: "안정적인 자세를 유지하여 블록을 쌓는 게임",
      category: "balance",
      difficulty: "normal",
      tags: ["자세", "균형", "인내심"],
      instructions: "균형잡힌 자세를 유지하세요!",
      imageUrl: "/image/block_stack.jpg",
      isActive: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      statistics: {
        totalPlays: 0,
        averageScore: 0,
        totalPlayers: 0,
        rating: 0
      }
    },
    {
      id: "상자옮기기",
      name: "상자 옮기기 게임",
      description: "손으로 상자를 잡아 목표 지점까지 옮기는 게임",
      category: "coordination",
      difficulty: "normal",
      tags: ["손인식", "물체이동", "정확도"],
      instructions: "상자를 손으로 잡아 목표 지점까지 옮기세요!",
      imageUrl: "/image/상자옮기기.jpg",
      isActive: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      statistics: {
        totalPlays: 0,
        averageScore: 0,
        totalPlayers: 0,
        rating: 0
      }
    },
    {
      id: "손뻗기",
      name: "표적에 손 뻗기",
      description: "표적을 향해 정확하게 손을 뻗어 점수를 획득하는 게임",
      category: "coordination",
      difficulty: "normal",
      tags: ["손인식", "표적", "정확도"],
      instructions: "표적을 향해 손을 정확하게 뻗어주세요!",
      imageUrl: "/image/target_game.jpg",
      isActive: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      statistics: {
        totalPlays: 0,
        averageScore: 0,
        totalPlayers: 0,
        rating: 0
      }
    },
    {
      id: "양손터치게임",
      name: "양손 교차 터치 게임",
      description: "양손을 교차하여 표적을 터치하는 게임",
      category: "coordination",
      difficulty: "normal",
      tags: ["양손", "교차", "협응력"],
      instructions: "왼손과 오른손을 교차하여 표적을 터치하세요!",
      imageUrl: "/image/Touch with both hands.jpg",
      isActive: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      statistics: {
        totalPlays: 0,
        averageScore: 0,
        totalPlayers: 0,
        rating: 0
      }
    },
    {
      id: "축구공",
      name: "축구공 지키기 게임",
      description: "축구공이 골대에 들어가지 않도록 몸으로 막는 게임",
      category: "strength",
      difficulty: "normal",
      tags: ["전신인식", "축구", "방어"],
      instructions: "몸을 좌우로 움직여 축구공을 막으세요!",
      imageUrl: "/image/축구공.jpg",
      isActive: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      statistics: {
        totalPlays: 0,
        averageScore: 0,
        totalPlayers: 0,
        rating: 0
      }
    },
    {
      id: "창문닦기",
      name: "창문 닦기 게임",
      description: "더러운 창문을 깨끗하게 닦아서 점수를 획득하는 게임",
      category: "coordination",
      difficulty: "normal",
      tags: ["손인식", "창문", "청소"],
      instructions: "손을 움직여 창문을 닦는 동작을 취하세요!",
      imageUrl: "/image/window.jpg",
      isActive: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      statistics: {
        totalPlays: 0,
        averageScore: 0,
        totalPlayers: 0,
        rating: 0
      }
    },
    {
      id: "타겟터치게임",
      name: "타겟 맞추기 게임",
      description: "화면에 나타나는 타겟을 정확하게 터치하는 게임",
      category: "coordination",
      difficulty: "normal",
      tags: ["손인식", "타겟", "정확도"],
      instructions: "손을 뻗어 타겟을 터치하세요!",
      imageUrl: "/image/target_game.jpg",
      isActive: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      statistics: {
        totalPlays: 0,
        averageScore: 0,
        totalPlayers: 0,
        rating: 0
      }
    },
    {
      id: "코스모스히어로",
      name: "코스모스 히어로",
      description: "빛나는 행성들을 손으로 터치하여 우주의 에너지를 모으는 게임",
      category: "coordination",
      difficulty: "normal",
      tags: ["손인식", "행성", "에너지"],
      instructions: "빛나는 행성 위에 손을 가져다 대면 에너지가 모입니다!",
      imageUrl: "/image/planet_game.jpg",
      isActive: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      statistics: {
        totalPlays: 0,
        averageScore: 0,
        totalPlayers: 0,
        rating: 0
      }
    }
  ];

  for (const game of games) {
    await setDoc(doc(db, "games", game.id), game);
    console.log(`✅ 게임 정보 생성: ${game.name}`);
  }
}

// 시스템 설정 생성
async function createSystemSettings() {
  const systemSettings = {
    maintenance: false,
    version: "1.0.0",
    features: {
      games: true,
      community: true,
      appointments: true,
      achievements: true,
      rankings: true
    },
    announcements: [
      {
        id: "welcome",
        title: "코스모스 히어로에 오신 것을 환영합니다!",
        content: "재활치료 게임을 통해 건강한 삶을 만들어가세요.",
        createdAt: serverTimestamp(),
        isActive: true
      }
    ],
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  };

  await setDoc(doc(db, "system", "settings"), systemSettings);
  console.log("✅ 시스템 설정 생성 완료");
}

// 업적 정의 생성
async function createAchievementDefinitions() {
  const achievements = [
    {
      id: "first_win",
      name: "첫 승리",
      description: "게임에서 처음으로 승리했습니다",
      icon: "🏆",
      category: "game",
      requirements: {
        type: "first_win",
        count: 1
      },
      rewards: {
        exp: 100,
        badge: "first_win_badge"
      }
    },
    {
      id: "combo_master",
      name: "콤보 마스터",
      description: "연속으로 10번 성공했습니다",
      icon: "🔥",
      category: "game",
      requirements: {
        type: "combo",
        count: 10
      },
      rewards: {
        exp: 200,
        badge: "combo_master_badge"
      }
    },
    {
      id: "speed_demon",
      name: "스피드 데몬",
      description: "30초 내에 게임을 클리어했습니다",
      icon: "⚡",
      category: "game",
      requirements: {
        type: "speed_clear",
        timeLimit: 30
      },
      rewards: {
        exp: 300,
        badge: "speed_demon_badge"
      }
    },
    {
      id: "perfectionist",
      name: "완벽주의자",
      description: "게임에서 만점을 획득했습니다",
      icon: "💎",
      category: "game",
      requirements: {
        type: "perfect_score",
        score: 100
      },
      rewards: {
        exp: 500,
        badge: "perfectionist_badge"
      }
    }
  ];

  for (const achievement of achievements) {
    await setDoc(doc(db, "system", "achievementDefinitions", achievement.id), {
      ...achievement,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });
    console.log(`✅ 업적 정의 생성: ${achievement.name}`);
  }
}

// 컬렉션 생성 실행
if (typeof window !== 'undefined') {
  window.createFirebaseCollections = createInitialCollections;
}
