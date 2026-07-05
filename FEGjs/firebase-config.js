// Firebase 설정 및 초기화
import { initializeApp } from "https://www.gstatic.com/firebasejs/9.22.1/firebase-app.js";
import { 
  getAuth, 
  signInWithEmailAndPassword, 
  createUserWithEmailAndPassword, 
  updateProfile,
  signOut,
  onAuthStateChanged,
  signInAnonymously
} from "https://www.gstatic.com/firebasejs/9.22.1/firebase-auth.js";
import { 
  getFirestore, 
  doc, 
  setDoc, 
  getDoc, 
  serverTimestamp,
  collection,
  addDoc,
  getDocs,
  query,
  where,
  orderBy,
  limit,
  startAfter,
  onSnapshot,
  updateDoc,
  deleteDoc,
  increment,
  writeBatch,
  Timestamp
} from "https://www.gstatic.com/firebasejs/9.22.1/firebase-firestore.js";
import { getStorage } from "https://www.gstatic.com/firebasejs/9.22.1/firebase-storage.js";
import { getAnalytics } from "https://www.gstatic.com/firebasejs/9.22.1/firebase-analytics.js";
import { getFunctions, httpsCallable } from "https://www.gstatic.com/firebasejs/9.22.1/firebase-functions.js";

// Firebase 설정
const firebaseConfig = {
  apiKey: "AIzaSyA3NZoccnex-wiwMNNOf20Gk6vywcIY3mo",
  authDomain: "luy99-72fd4.firebaseapp.com",
  projectId: "luy99-72fd4",
  storageBucket: "luy99-72fd4.firebasestorage.app",
  messagingSenderId: "979065809066",
  appId: "1:979065809066:web:bcadc59d37efc5ffbe08d3",
  measurementId: "G-DDP8QC81G3"
};

// Firebase 앱 초기화
const app = initializeApp(firebaseConfig);

// Firebase 서비스 초기화
const auth = getAuth(app);
const db = getFirestore(app);
const storage = getStorage(app);

// Analytics 초기화 - 안전하게 처리
let analytics = null;
try {
  // 브라우저 환경에서만 Analytics 초기화
  if (typeof window !== 'undefined' && window.location.protocol === 'https:') {
    analytics = getAnalytics(app);
    // 개발 환경에서만 로그 출력
    if (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') {
      console.log('✅ Firebase Analytics 초기화 성공');
    }
  } else {
    // 개발 환경에서만 로그 출력
    if (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') {
      console.log('ℹ️ Analytics는 HTTPS 환경에서만 초기화됩니다');
    }
  }
} catch (error) {
  // 에러는 항상 로그 (중요)
  console.warn('⚠️ Firebase Analytics 초기화 실패:', error);
  // Analytics 실패 시에도 다른 서비스는 정상 작동
}

// Firebase 서비스 내보내기
export { 
  app, 
  auth, 
  db, 
  storage, 
  analytics,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  updateProfile,
  signOut,
  onAuthStateChanged,
  signInAnonymously,
  doc,
  setDoc,
  getDoc,
  serverTimestamp,
  collection,
  addDoc,
  getDocs,
  query,
  where,
  orderBy,
  limit,
  startAfter,
  onSnapshot,
  updateDoc,
  deleteDoc,
  increment,
  Timestamp,
  getFunctions,
  httpsCallable
};

// 기본 Firebase 인스턴스 (legacy 코드 호환용)
export const firebase = {
  auth: () => auth,
  firestore: () => db,
  storage: () => storage
};

// 전역 객체에 할당 (기존 코드와의 호환성)
if (typeof window !== 'undefined') {
  // v8 스타일 API 완전 호환
  window.firebase = {
    auth: () => auth,
    firestore: () => {
      // v8 스타일 체이닝을 위한 헬퍼 함수
      const createCollection = (pathSegments) => {
        return {
          doc: (docId) => {
            // docId가 undefined이거나 빈 문자열이면 자동 생성 ID를 위한 특별한 객체 반환
            if (!docId || (typeof docId === 'string' && docId.trim() === '')) {
              // 자동 생성 ID를 위한 collection 참조 반환
              const collectionRef = collection(db, ...pathSegments);
              return {
                _isAutoId: true,
                _collectionRef: collectionRef,
                get: async () => {
                  throw new Error('Cannot get() on auto-generated document ID. Use add() instead.');
                },
                set: async (data, options) => {
                  // 자동 ID 생성
                  return await addDoc(collectionRef, data);
                },
                update: async (data) => {
                  throw new Error('Cannot update() on auto-generated document ID.');
                },
                collection: (subPath) => {
                  throw new Error('Cannot create subcollection on auto-generated document ID.');
                },
                // batch에서 사용할 수 있도록 collection 참조 노출
                _ref: collectionRef
              };
            }
            // 정상적인 docId가 있는 경우
            const newPathSegments = [...pathSegments, docId];
            // undefined나 null 필터링
            const filteredSegments = newPathSegments.filter(seg => seg !== undefined && seg !== null && seg !== '');
            const docRef = doc(db, ...filteredSegments);
            return {
              get: async () => {
                return await getDoc(docRef);
              },
              set: async (data, options) => {
                if (options && options.merge) {
                  return await setDoc(docRef, data, { merge: true });
                }
                return await setDoc(docRef, data);
              },
              update: async (data) => {
                return await updateDoc(docRef, data);
              },
              collection: (subPath) => {
                return createCollection([...newPathSegments, subPath]);
              },
              // batch에서 사용할 수 있도록 docRef 직접 노출
              _ref: docRef
            };
          },
          add: async (data) => {
            const collectionRef = collection(db, ...pathSegments);
            return await addDoc(collectionRef, data);
          },
          get: async () => {
            const collectionRef = collection(db, ...pathSegments);
            return await getDocs(collectionRef);
          }
        };
      };
      
      const instance = {
        collection: (path) => {
          return createCollection([path]);
        },
        batch: () => {
          const batchInstance = writeBatch(db);
          return {
            set: (ref, data, options) => {
              // 자동 생성 ID인 경우 (batch에서는 지원하지 않음, addDoc 사용 필요)
              if (ref._isAutoId && ref._collectionRef) {
                // batch에서는 자동 생성 ID를 직접 지원하지 않으므로
                // 임시 ID를 생성하여 사용
                const tempId = `temp_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
                const tempDocRef = doc(ref._collectionRef, tempId);
                if (options && options.merge) {
                  return batchInstance.set(tempDocRef, data, { merge: true });
                }
                return batchInstance.set(tempDocRef, data);
              }
              
              // ref가 _ref 속성을 가지고 있으면 사용, 아니면 ref 자체 사용
              const docRef = ref._ref || ref;
              if (options && options.merge) {
                return batchInstance.set(docRef, data, { merge: true });
              }
              return batchInstance.set(docRef, data);
            },
            update: (ref, data) => {
              const docRef = ref._ref || ref;
              return batchInstance.update(docRef, data);
            },
            commit: () => batchInstance.commit()
          };
        },
        FieldValue: {
          serverTimestamp: () => serverTimestamp(),
          increment: (n) => increment(n)
        }
      };
      return instance;
    },
    storage: () => storage,
    // v8 메서드 호환성
    initializeApp: () => console.log('✅ Firebase already initialized'), // 이미 초기화됨
    apps: [app] // 초기화 확인용
  };
  
  // firestore.FieldValue도 직접 접근 가능하도록 설정
  window.firebase.firestore.FieldValue = {
    serverTimestamp: () => serverTimestamp(),
    increment: (n) => increment(n)
  };
  
  // Auth 호환성
  const authInstance = window.firebase.auth();
  authInstance.currentUser = auth.currentUser;
  
  console.log('✅ Firebase v8 호환성 레이어 활성화');
}