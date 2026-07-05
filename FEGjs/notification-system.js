// 실시간 알림 시스템
import { 
  doc, 
  setDoc, 
  getDoc, 
  updateDoc, 
  onSnapshot,
  collection,
  query,
  where,
  orderBy,
  limit,
  serverTimestamp,
  writeBatch
} from "https://www.gstatic.com/firebasejs/9.22.1/firebase-firestore.js";
import { db } from "./firebase-config.js";
import { getCurrentUser } from "./auth-utils.js";

// 알림 타입 정의
export const NOTIFICATION_TYPES = {
  ACHIEVEMENT: 'achievement',
  NEW_RECORD: 'new_record',
  RANKING_UPDATE: 'ranking_update',
  SYSTEM: 'system',
  FRIEND_REQUEST: 'friend_request',
  GAME_INVITE: 'game_invite'
};

// 알림 우선순위
export const NOTIFICATION_PRIORITY = {
  LOW: 'low',
  MEDIUM: 'medium',
  HIGH: 'high',
  URGENT: 'urgent'
};

// 알림 클래스
class Notification {
  constructor(type, title, message, data = {}, priority = NOTIFICATION_PRIORITY.MEDIUM) {
    this.id = this.generateId();
    this.type = type;
    this.title = title;
    this.message = message;
    this.data = data;
    this.priority = priority;
    this.read = false;
    this.createdAt = serverTimestamp();
    this.expiresAt = null;
  }

  generateId() {
    return Date.now().toString(36) + Math.random().toString(36).substr(2);
  }

  // 만료 시간 설정
  setExpiration(hours) {
    const expirationDate = new Date();
    expirationDate.setHours(expirationDate.getHours() + hours);
    this.expiresAt = expirationDate;
  }
}

// 알림 관리자 클래스
class NotificationManager {
  constructor() {
    this.notifications = [];
    this.unreadCount = 0;
    this.listeners = [];
    this.currentUser = null;
    this.unsubscribe = null;
  }

  // 초기화
  async initialize() {
    this.currentUser = getCurrentUser();
    if (!this.currentUser) {
      console.warn('사용자가 로그인되지 않았습니다.');
      return;
    }

    await this.loadNotifications();
    this.startListening();
    this.setupBrowserNotifications();
  }

  // 알림 로드
  async loadNotifications() {
    try {
      const notificationsRef = collection(db, 'users', this.currentUser.uid, 'notifications');
      const q = query(notificationsRef, orderBy('createdAt', 'desc'), limit(50));
      
      const snapshot = await getDocs(q);
      this.notifications = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      }));
      
      this.updateUnreadCount();
      this.notifyListeners();
      
    } catch (error) {
      console.error('알림 로드 중 오류:', error);
    }
  }

  // 실시간 알림 감지
  startListening() {
    if (!this.currentUser) return;

    const notificationsRef = collection(db, 'users', this.currentUser.uid, 'notifications');
    const q = query(notificationsRef, orderBy('createdAt', 'desc'), limit(50));
    
    this.unsubscribe = onSnapshot(q, (snapshot) => {
      this.notifications = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      }));
      
      this.updateUnreadCount();
      this.notifyListeners();
      
      // 새 알림이 있다면 브라우저 알림 표시
      snapshot.docChanges().forEach(change => {
        if (change.type === 'added') {
          const notification = change.doc.data();
          this.showBrowserNotification(notification);
        }
      });
    });
  }

  // 브라우저 알림 설정
  setupBrowserNotifications() {
    if ('Notification' in window) {
      if (Notification.permission === 'default') {
        Notification.requestPermission();
      }
    }
  }

  // 브라우저 알림 표시
  showBrowserNotification(notification) {
    if ('Notification' in window && Notification.permission === 'granted') {
      const browserNotification = new Notification(notification.title, {
        body: notification.message,
        icon: '/image/notification-icon.png', // 알림 아이콘 경로
        badge: '/image/badge-icon.png',
        tag: notification.id,
        requireInteraction: notification.priority === NOTIFICATION_PRIORITY.URGENT
      });

      // 알림 클릭 이벤트
      browserNotification.onclick = () => {
        window.focus();
        this.markAsRead(notification.id);
        browserNotification.close();
      };

      // 자동 닫기 (긴급하지 않은 알림)
      if (notification.priority !== NOTIFICATION_PRIORITY.URGENT) {
        setTimeout(() => {
          browserNotification.close();
        }, 5000);
      }
    }
  }

  // 알림 생성
  async createNotification(notification) {
    try {
      if (!this.currentUser) {
        throw new Error('사용자가 로그인되지 않았습니다.');
      }

      const notificationRef = doc(db, 'users', this.currentUser.uid, 'notifications', notification.id);
      await setDoc(notificationRef, notification);

      return { success: true, notificationId: notification.id };
      
    } catch (error) {
      console.error('알림 생성 중 오류:', error);
      throw error;
    }
  }

  // 여러 알림 생성 (배치)
  async createMultipleNotifications(notifications) {
    try {
      if (!this.currentUser) {
        throw new Error('사용자가 로그인되지 않았습니다.');
      }

      const batch = writeBatch(db);
      
      notifications.forEach(notification => {
        const notificationRef = doc(db, 'users', this.currentUser.uid, 'notifications', notification.id);
        batch.set(notificationRef, notification);
      });

      await batch.commit();
      
      return { success: true, count: notifications.length };
      
    } catch (error) {
      console.error('여러 알림 생성 중 오류:', error);
      throw error;
    }
  }

  // 알림 읽음 처리
  async markAsRead(notificationId) {
    try {
      if (!this.currentUser) return;

      const notificationRef = doc(db, 'users', this.currentUser.uid, 'notifications', notificationId);
      await updateDoc(notificationRef, { read: true });
      
      // 로컬 상태 업데이트
      const notification = this.notifications.find(n => n.id === notificationId);
      if (notification) {
        notification.read = true;
        this.updateUnreadCount();
        this.notifyListeners();
      }
      
    } catch (error) {
      console.error('알림 읽음 처리 중 오류:', error);
    }
  }

  // 모든 알림 읽음 처리
  async markAllAsRead() {
    try {
      if (!this.currentUser) return;

      const batch = writeBatch(db);
      
      this.notifications.forEach(notification => {
        if (!notification.read) {
          const notificationRef = doc(db, 'users', this.currentUser.uid, 'notifications', notification.id);
          batch.update(notificationRef, { read: true });
          notification.read = true;
        }
      });

      await batch.commit();
      
      this.updateUnreadCount();
      this.notifyListeners();
      
    } catch (error) {
      console.error('모든 알림 읽음 처리 중 오류:', error);
    }
  }

  // 알림 삭제
  async deleteNotification(notificationId) {
    try {
      if (!this.currentUser) return;

      const notificationRef = doc(db, 'users', this.currentUser.uid, 'notifications', notificationId);
      await deleteDoc(notificationRef);
      
      // 로컬 상태 업데이트
      this.notifications = this.notifications.filter(n => n.id !== notificationId);
      this.updateUnreadCount();
      this.notifyListeners();
      
    } catch (error) {
      console.error('알림 삭제 중 오류:', error);
    }
  }

  // 만료된 알림 정리
  async cleanupExpiredNotifications() {
    try {
      if (!this.currentUser) return;

      const now = new Date();
      const expiredNotifications = this.notifications.filter(n => 
        n.expiresAt && new Date(n.expiresAt.toDate()) < now
      );

      if (expiredNotifications.length > 0) {
        const batch = writeBatch(db);
        
        expiredNotifications.forEach(notification => {
          const notificationRef = doc(db, 'users', this.currentUser.uid, 'notifications', notification.id);
          batch.delete(notificationRef);
        });

        await batch.commit();
        
        // 로컬 상태 업데이트
        this.notifications = this.notifications.filter(n => 
          !n.expiresAt || new Date(n.expiresAt.toDate()) >= now
        );
        
        this.updateUnreadCount();
        this.notifyListeners();
      }
      
    } catch (error) {
      console.error('만료된 알림 정리 중 오류:', error);
    }
  }

  // 읽지 않은 알림 수 업데이트
  updateUnreadCount() {
    this.unreadCount = this.notifications.filter(n => !n.read).length;
  }

  // 리스너 등록
  addListener(callback) {
    this.listeners.push(callback);
    return () => {
      this.listeners = this.listeners.filter(l => l !== callback);
    };
  }

  // 리스너들에게 알림
  notifyListeners() {
    this.listeners.forEach(callback => {
      callback({
        notifications: this.notifications,
        unreadCount: this.unreadCount
      });
    });
  }

  // 알림 가져오기
  getNotifications(filter = {}) {
    let filtered = [...this.notifications];

    // 타입별 필터링
    if (filter.type) {
      filtered = filtered.filter(n => n.type === filter.type);
    }

    // 읽음 상태별 필터링
    if (filter.read !== undefined) {
      filtered = filtered.filter(n => n.read === filter.read);
    }

    // 우선순위별 필터링
    if (filter.priority) {
      filtered = filtered.filter(n => n.priority === filter.priority);
    }

    // 정렬
    if (filter.sortBy === 'priority') {
      const priorityOrder = {
        [NOTIFICATION_PRIORITY.URGENT]: 4,
        [NOTIFICATION_PRIORITY.HIGH]: 3,
        [NOTIFICATION_PRIORITY.MEDIUM]: 2,
        [NOTIFICATION_PRIORITY.LOW]: 1
      };
      
      filtered.sort((a, b) => priorityOrder[b.priority] - priorityOrder[a.priority]);
    } else {
      // 기본적으로 생성 시간순 정렬
      filtered.sort((a, b) => b.createdAt - a.createdAt);
    }

    return filtered;
  }

  // 정리
  cleanup() {
    if (this.unsubscribe) {
      this.unsubscribe();
    }
    this.listeners = [];
  }
}

// 전역 알림 관리자 인스턴스
export const notificationManager = new NotificationManager();

// 알림 생성 헬퍼 함수들
export async function createAchievementNotification(achievement) {
  const notification = new Notification(
    NOTIFICATION_TYPES.ACHIEVEMENT,
    '🏆 새로운 업적 달성!',
    `${achievement.name} 업적을 달성했습니다!`,
    { achievement },
    NOTIFICATION_PRIORITY.HIGH
  );
  
  return await notificationManager.createNotification(notification);
}

export async function createNewRecordNotification(gameName, score, previousBest) {
  const notification = new Notification(
    NOTIFICATION_TYPES.NEW_RECORD,
    '🎯 새로운 기록!',
    `${gameName}에서 ${score}점으로 새로운 최고 기록을 달성했습니다!`,
    { gameName, score, previousBest },
    NOTIFICATION_PRIORITY.HIGH
  );
  
  return await notificationManager.createNotification(notification);
}

export async function createRankingUpdateNotification(gameName, newRank, previousRank) {
  const notification = new Notification(
    NOTIFICATION_TYPES.RANKING_UPDATE,
    '📈 랭킹 업데이트!',
    `${gameName} 랭킹이 ${previousRank}위에서 ${newRank}위로 상승했습니다!`,
    { gameName, newRank, previousRank },
    NOTIFICATION_PRIORITY.MEDIUM
  );
  
  return await notificationManager.createNotification(notification);
}

export async function createSystemNotification(title, message, priority = NOTIFICATION_PRIORITY.MEDIUM) {
  const notification = new Notification(
    NOTIFICATION_TYPES.SYSTEM,
    title,
    message,
    {},
    priority
  );
  
  return await notificationManager.createNotification(notification);
}

// 자동 정리 스케줄러
setInterval(() => {
  notificationManager.cleanupExpiredNotifications();
}, 60000); // 1분마다 실행

// 페이지 언로드 시 정리
window.addEventListener('beforeunload', () => {
  notificationManager.cleanup();
});
