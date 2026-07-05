/**
 * Firebase 데이터베이스 구조 정의
 * 전체 시스템의 모든 기능을 위한 데이터 모델
 */

// 데이터베이스 컬렉션 및 문서 구조 정의
export const DB_STRUCTURE = {
  // 사용자 관련
  users: {
    // 기본 프로필
    profile: {
      basic: {
        nickname: 'string',
        email: 'string',
        createdAt: 'timestamp',
        level: 'number',
        currentExp: 'number',
        maxExp: 'number',
        lastLoginAt: 'timestamp'
      },
      detailed: {
        birthDate: 'string',
        carrier: 'string',
        phone: 'string',
        address: 'string',
        emergencyContact: 'string',
        medicalHistory: 'string',
        preferences: 'object'
      }
    },
    
    // 게임 기록
    gameRecords: {
      [gameId]: {
        records: {
          [recordId]: {
            score: 'number',
            difficulty: 'string',
            playTime: 'number',
            completedAt: 'timestamp',
            achievements: 'array'
          }
        }
      }
    },
    
    // 업적
    achievements: {
      [achievementId]: {
        name: 'string',
        description: 'string',
        icon: 'string',
        unlockedAt: 'timestamp',
        category: 'string'
      }
    },
    
    // 사용자 설정
    settings: {
      general: {
        language: 'string',
        theme: 'string',
        notifications: 'boolean',
        soundEnabled: 'boolean'
      },
      game: {
        defaultDifficulty: 'string',
        autoSave: 'boolean',
        tutorialEnabled: 'boolean'
      },
      privacy: {
        profileVisibility: 'string',
        showRankings: 'boolean',
        allowFriendRequests: 'boolean'
      }
    },
    
    // 게임 통계
    gameStats: {
      [gameId]: {
        totalPlays: 'number',
        totalScore: 'number',
        bestScore: 'number',
        averageScore: 'number',
        totalPlayTime: 'number',
        lastPlayed: 'timestamp',
        achievements: 'array'
      }
    },
    
    // 주간 진행상황
    weeklyProgress: {
      [weekId]: {
        startDate: 'timestamp',
        endDate: 'timestamp',
        gamesPlayed: 'number',
        totalScore: 'number',
        goalsCompleted: 'number',
        streakDays: 'number'
      }
    },
    
    // 예약 정보
    appointments: {
      [appointmentId]: {
        type: 'string', // 'consultation', 'therapy', 'evaluation'
        date: 'timestamp',
        duration: 'number', // minutes
        status: 'string', // 'scheduled', 'confirmed', 'completed', 'cancelled'
        notes: 'string',
        therapistId: 'string',
        location: 'string'
      }
    },
    
    // 알림 설정
    notifications: {
      [notificationId]: {
        type: 'string',
        title: 'string',
        message: 'string',
        read: 'boolean',
        createdAt: 'timestamp',
        scheduledFor: 'timestamp'
      }
    }
  },
  
  // 게임 관련
  games: {
    [gameId]: {
      name: 'string',
      description: 'string',
      category: 'string',
      difficulty: 'string',
      tags: 'array',
      instructions: 'string',
      imageUrl: 'string',
      isActive: 'boolean',
      createdAt: 'timestamp',
      updatedAt: 'timestamp',
      
      // 게임 통계
      statistics: {
        totalPlays: 'number',
        averageScore: 'number',
        totalPlayers: 'number',
        rating: 'number'
      },
      
      // 글로벌 랭킹
      globalRankings: {
        allTime: {
          records: {
            [recordId]: {
              userId: 'string',
              displayName: 'string',
              score: 'number',
              difficulty: 'string',
              achievedAt: 'timestamp'
            }
          }
        },
        daily: {
          records: {
            [recordId]: {
              userId: 'string',
              displayName: 'string',
              score: 'number',
              difficulty: 'string',
              achievedAt: 'timestamp'
            }
          }
        },
        weekly: {
          records: {
            [recordId]: {
              userId: 'string',
              displayName: 'string',
              score: 'number',
              difficulty: 'string',
              achievedAt: 'timestamp'
            }
          }
        }
      }
    }
  },
  
  // 커뮤니티 시스템
  posts: {
    [postId]: {
      authorId: 'string',
      authorName: 'string',
      title: 'string',
      content: 'string',
      category: 'string',
      tags: 'array',
      likes: 'number',
      views: 'number',
      createdAt: 'timestamp',
      updatedAt: 'timestamp',
      isEdited: 'boolean',
      status: 'string' // 'active', 'hidden', 'deleted'
    }
  },
  
  // 댓글
  comments: {
    [commentId]: {
      postId: 'string',
      authorId: 'string',
      authorName: 'string',
      content: 'string',
      likes: 'number',
      createdAt: 'timestamp',
      updatedAt: 'timestamp',
      isEdited: 'boolean',
      parentCommentId: 'string' // 대댓글용
    }
  },
  
  // 예약 시스템
  appointments: {
    [appointmentId]: {
      userId: 'string',
      userName: 'string',
      type: 'string',
      date: 'timestamp',
      duration: 'number',
      status: 'string',
      notes: 'string',
      therapistId: 'string',
      therapistName: 'string',
      location: 'string',
      createdAt: 'timestamp',
      updatedAt: 'timestamp'
    }
  },
  
  // 상담 시스템
  consultations: {
    [consultationId]: {
      userId: 'string',
      userName: 'string',
      type: 'string', // 'initial', 'followup', 'emergency'
      subject: 'string',
      message: 'string',
      status: 'string', // 'pending', 'in_progress', 'completed'
      assignedTo: 'string',
      priority: 'string', // 'low', 'medium', 'high', 'urgent'
      createdAt: 'timestamp',
      updatedAt: 'timestamp',
      resolvedAt: 'timestamp'
    }
  },
  
  // QnA 시스템
  qna: {
    [qnaId]: {
      userId: 'string',
      userName: 'string',
      category: 'string',
      subject: 'string',
      question: 'string',
      answer: 'string',
      answeredBy: 'string',
      status: 'string', // 'pending', 'answered', 'closed'
      createdAt: 'timestamp',
      answeredAt: 'timestamp',
      tags: 'array'
    }
  },
  
  // 알림 시스템
  notifications: {
    [notificationId]: {
      userId: 'string',
      type: 'string', // 'system', 'game', 'appointment', 'achievement'
      title: 'string',
      message: 'string',
      data: 'object',
      read: 'boolean',
      createdAt: 'timestamp',
      scheduledFor: 'timestamp',
      expiresAt: 'timestamp'
    }
  },
  
  // 시스템 관리
  system: {
    // 게임 카테고리
    gameCategories: {
      [categoryId]: {
        name: 'string',
        description: 'string',
        icon: 'string',
        color: 'string',
        isActive: 'boolean'
      }
    },
    
    // 운동 태그
    exerciseTags: {
      [tagId]: {
        name: 'string',
        category: 'string',
        description: 'string',
        difficulty: 'string'
      }
    },
    
    // 업적 정의
    achievementDefinitions: {
      [achievementId]: {
        name: 'string',
        description: 'string',
        icon: 'string',
        category: 'string',
        requirements: 'object',
        rewards: 'object'
      }
    },
    
    // 시스템 설정
    settings: {
      maintenance: 'boolean',
      version: 'string',
      features: 'object',
      announcements: 'array'
    }
  }
};

// 데이터 검증 스키마
export const VALIDATION_SCHEMAS = {
  userProfile: {
    nickname: { type: 'string', required: true, minLength: 2, maxLength: 20 },
    email: { type: 'string', required: true, pattern: 'email' },
    level: { type: 'number', required: true, min: 1, max: 100 },
    currentExp: { type: 'number', required: true, min: 0 },
    maxExp: { type: 'number', required: true, min: 100 }
  },
  
  gameRecord: {
    score: { type: 'number', required: true, min: 0 },
    difficulty: { type: 'string', required: true, enum: ['easy', 'normal', 'hard'] },
    playTime: { type: 'number', required: true, min: 0 },
    completedAt: { type: 'timestamp', required: true }
  },
  
  post: {
    title: { type: 'string', required: true, minLength: 1, maxLength: 100 },
    content: { type: 'string', required: true, minLength: 1, maxLength: 2000 },
    category: { type: 'string', required: true },
    tags: { type: 'array', maxLength: 10 }
  },
  
  appointment: {
    type: { type: 'string', required: true, enum: ['consultation', 'therapy', 'evaluation'] },
    date: { type: 'timestamp', required: true },
    duration: { type: 'number', required: true, min: 15, max: 480 },
    notes: { type: 'string', maxLength: 500 }
  }
};

// 기본값 정의
export const DEFAULT_VALUES = {
  userProfile: {
    level: 1,
    currentExp: 0,
    maxExp: 100,
    createdAt: 'serverTimestamp'
  },
  
  userSettings: {
    language: 'ko',
    theme: 'dark',
    notifications: true,
    soundEnabled: true,
    defaultDifficulty: 'normal',
    autoSave: true,
    tutorialEnabled: true,
    profileVisibility: 'public',
    showRankings: true,
    allowFriendRequests: true
  },
  
  gameStats: {
    totalPlays: 0,
    totalScore: 0,
    bestScore: 0,
    averageScore: 0,
    totalPlayTime: 0,
    lastPlayed: null
  }
};

// 컬렉션 경로 헬퍼 함수
export const COLLECTION_PATHS = {
  userProfile: (userId) => `users/${userId}/profile/basic`,
  userDetailedProfile: (userId) => `users/${userId}/profile/detailed`,
  userSettings: (userId) => `users/${userId}/settings`,
  userGameRecords: (userId, gameId) => `users/${userId}/gameRecords/${gameId}`,
  userGameStats: (userId, gameId) => `users/${userId}/gameStats/${gameId}`,
  userAchievements: (userId) => `users/${userId}/achievements`,
  userAppointments: (userId) => `users/${userId}/appointments`,
  userNotifications: (userId) => `users/${userId}/notifications`,
  
  gameInfo: (gameId) => `games/${gameId}`,
  gameStatistics: (gameId) => `games/${gameId}/statistics`,
  gameRankings: (gameId, rankingType) => `games/${gameId}/globalRankings/${rankingType}/records`,
  
  posts: () => 'posts',
  comments: () => 'comments',
  appointments: () => 'appointments',
  consultations: () => 'consultations',
  qna: () => 'qna',
  notifications: () => 'notifications',
  
  systemSettings: () => 'system/settings',
  gameCategories: () => 'system/gameCategories',
  exerciseTags: () => 'system/exerciseTags',
  achievementDefinitions: () => 'system/achievementDefinitions'
};

export default {
  DB_STRUCTURE,
  VALIDATION_SCHEMAS,
  DEFAULT_VALUES,
  COLLECTION_PATHS
};
