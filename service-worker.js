const CACHE_NAME = 'efg-v1.2.0';
const STATIC_CACHE = 'efg-static-v1.2.0';
const DYNAMIC_CACHE = 'efg-dynamic-v1.2.0';

// 캐시할 정적 파일들
const STATIC_FILES = [
  '/',
  '/index.html',
  '/FEGhtml/newfotalu.html',
  '/FEGhtml/fotal.html',
  '/FEGhtml/profile.html',
  '/FEGhtml/community.html',
  '/FEGhtml/write.html',
  '/FEGhtml/QnA.html',
  '/FEGcss/header.css',
  '/FEGcss/profile.css',
  '/FEGcss/community.css',
  '/FEGcss/write.css',
  '/FEGcss/QnA.css',
  '/FEGjs/firebase-config.js',
  '/FEGjs/profile.js',
  '/FEGjs/community.js',
  '/FEGjs/write.js',
  '/FEGjs/qna.js',
  '/manifest.json',
  '/image/FEG1.jpg',
  '/image/FEG2.jpg',
  '/image/FEG3.jpg',
  '/image/FEG4.jpg',
  '/image/FEG5.jpg',
  '/image/planet_game.jpg',
  '/image/balance_game.jpg',
  '/image/fruit_game.jpg',
  '/image/kick.jpg',
  '/image/light_path.jpg',
  '/image/Graident Ai Robot.jpg',
  '/image/konyang_hospital.jpg'
];

// 게임 파일들
const GAME_FILES = [
  '/gamehtml/3.html',
  '/gamehtml/11.html',
  '/gamejs/3.js',
  '/gamejs/11.js'
];

// 설치 시 정적 파일들 캐시
self.addEventListener('install', event => {
  console.log('Service Worker 설치 중...');
  event.waitUntil(
    caches.open(STATIC_CACHE)
      .then(cache => {
        console.log('정적 파일들 캐시 중...');
        // 개별 파일을 하나씩 추가하여 일부 실패해도 계속 진행
        return Promise.allSettled(
          STATIC_FILES.map(url => 
            cache.add(url).catch(error => {
              console.warn(`파일 캐시 실패 (무시): ${url}`, error);
              return null; // 실패해도 계속 진행
            })
          )
        );
      })
      .then(() => {
        console.log('정적 파일 캐시 완료');
        return caches.open(DYNAMIC_CACHE);
      })
      .then(cache => {
        console.log('게임 파일들 캐시 중...');
        // 개별 파일을 하나씩 추가하여 일부 실패해도 계속 진행
        return Promise.allSettled(
          GAME_FILES.map(url => 
            cache.add(url).catch(error => {
              console.warn(`게임 파일 캐시 실패 (무시): ${url}`, error);
              return null; // 실패해도 계속 진행
            })
          )
        );
      })
      .then(() => {
        console.log('게임 파일 캐시 완료');
        return self.skipWaiting();
      })
      .catch(error => {
        console.error('캐시 실패:', error);
        // 오류가 발생해도 Service Worker는 활성화
        return self.skipWaiting();
      })
  );
});

// 활성화 시 이전 캐시 정리
self.addEventListener('activate', event => {
  console.log('Service Worker 활성화 중...');
  event.waitUntil(
    caches.keys().then(cacheNames => {
      return Promise.all(
        cacheNames.map(cacheName => {
          if (cacheName !== STATIC_CACHE && cacheName !== DYNAMIC_CACHE) {
            console.log('이전 캐시 삭제:', cacheName);
            return caches.delete(cacheName);
          }
        })
      );
    }).then(() => {
      console.log('Service Worker 활성화 완료');
      return self.clients.claim();
    })
  );
});

// 네트워크 요청 가로채기
self.addEventListener('fetch', event => {
  const { request } = event;
  const url = new URL(request.url);

  // Firebase 관련 요청은 네트워크 우선
  if (url.hostname.includes('firebase') || url.hostname.includes('googleapis')) {
    event.respondWith(
      fetch(request)
        .catch(error => {
          // 네트워크 실패 시 캐시에서 찾기
          return caches.match(request).then(cachedResponse => {
            if (cachedResponse) {
              return cachedResponse;
            }
            // 캐시에도 없으면 빈 응답 반환 (오류 방지)
            return new Response('', { 
              status: 404, 
              statusText: 'Not Found',
              headers: { 'Content-Type': 'text/plain' }
            });
          }).catch(() => {
            // 모든 시도 실패 시 빈 응답 반환
            return new Response('', { 
              status: 404, 
              statusText: 'Not Found',
              headers: { 'Content-Type': 'text/plain' }
            });
          });
        })
    );
    return;
  }

  // footer.html, header.html 같은 HTML 조각 파일들은 네트워크 우선 (캐시 방지)
  if (url.pathname.includes('footer.html') || url.pathname.includes('header.html')) {
    event.respondWith(
      fetch(request).catch(error => {
        console.log('HTML 조각 파일 로드 실패:', error);
        return new Response('', { status: 404, statusText: 'Not Found' });
      })
    );
    return;
  }

  // HTML 페이지 요청
  if (request.destination === 'document') {
    event.respondWith(
      caches.match(request)
        .then(cachedResponse => {
            if (cachedResponse) {
            // 백그라운드에서 최신 버전 확인
            fetch(request)
              .then(response => {
                if (response.status === 200 && response.type === 'basic') {
                  const responseClone = response.clone();
                  caches.open(DYNAMIC_CACHE).then(cache => {
                    cache.put(request, responseClone).catch(error => {
                      console.warn('캐시 저장 실패 (무시):', error);
                    });
                  }).catch(error => {
                    console.warn('캐시 열기 실패 (무시):', error);
                  });
                }
              })
              .catch(error => {
                // 네트워크 오류는 무시 (캐시된 버전 사용)
                console.log('백그라운드 업데이트 실패:', error);
              });
            return cachedResponse;
          }
          return fetch(request).then(response => {
            if (response.status === 200 && response.type === 'basic') {
              const responseClone = response.clone();
              caches.open(DYNAMIC_CACHE).then(cache => {
                cache.put(request, responseClone).catch(error => {
                  console.warn('캐시 저장 실패 (무시):', error);
                });
              }).catch(error => {
                console.warn('캐시 열기 실패 (무시):', error);
              });
            }
            return response;
          }).catch(error => {
            console.error('페이지 로드 실패:', error);
            return new Response('페이지를 로드할 수 없습니다.', { status: 503, statusText: 'Service Unavailable' });
          });
        })
        .catch(error => {
          console.error('캐시 매칭 실패:', error);
          return fetch(request).catch(() => {
            return new Response('페이지를 로드할 수 없습니다.', { status: 503, statusText: 'Service Unavailable' });
          });
        })
    );
    return;
  }

  // CSS, JS, 이미지 파일
  if (request.destination === 'style' || 
      request.destination === 'script' || 
      request.destination === 'image') {
    event.respondWith(
      caches.match(request)
        .then(cachedResponse => {
          if (cachedResponse) {
            return cachedResponse;
          }
          return fetch(request)
            .then(response => {
              // 응답이 성공적이고 캐시 가능한 경우에만 캐시에 저장
              if (response && response.status === 200 && response.type === 'basic') {
                const responseClone = response.clone();
                caches.open(DYNAMIC_CACHE).then(cache => {
                  cache.put(request, responseClone).catch(error => {
                    // 캐시 저장 실패는 조용히 무시
                  });
                }).catch(() => {
                  // 캐시 열기 실패는 조용히 무시
                });
              }
              return response;
            })
            .catch(error => {
              // 네트워크 오류 시 조용히 처리 (개발 환경에서만 로그)
              if (self.location.hostname === 'localhost' || self.location.hostname === '127.0.0.1') {
                console.warn('리소스 로드 실패 (무시):', request.url);
              }
              // 빈 응답 반환하여 오류 방지
              return new Response('', { 
                status: 404, 
                statusText: 'Not Found',
                headers: { 'Content-Type': 'text/plain' }
              });
            });
        })
        .catch(() => {
          // 캐시 매칭 실패 시 네트워크에서 가져오기 시도
          return fetch(request).catch(() => {
            // 네트워크도 실패하면 빈 응답 반환
            return new Response('', { 
              status: 404, 
              statusText: 'Not Found',
              headers: { 'Content-Type': 'text/plain' }
            });
          });
        })
    );
    return;
  }

  // 기타 요청은 네트워크 우선
  event.respondWith(
    fetch(request).catch(error => {
      // 네트워크 실패는 정상적인 상황 (오프라인, CORS 등)이므로 조용히 처리
      return caches.match(request).then(cachedResponse => {
        return cachedResponse || new Response('', { status: 404, statusText: 'Not Found' });
      });
    })
  );
});

// 백그라운드 동기화 (PWA 설치 후)
self.addEventListener('sync', event => {
  console.log('백그라운드 동기화:', event.tag);
  
  if (event.tag === 'background-sync') {
    event.waitUntil(
      // 게임 기록 동기화
      syncGameRecords()
    );
  }
});

// 게임 기록 동기화
async function syncGameRecords() {
  try {
    // IndexedDB에서 오프라인 데이터 확인
    const offlineRecords = await getOfflineRecords();
    
    if (offlineRecords.length > 0) {
      console.log('오프라인 게임 기록 동기화 중...');
      
      // Firebase에 업로드
      for (const record of offlineRecords) {
        await uploadGameRecord(record);
      }
      
      // 동기화 완료 알림
      self.registration.showNotification('동기화 완료', {
        body: '오프라인 게임 기록이 동기화되었습니다.',
        icon: '../image/FEG1.jpg',
        badge: '../image/FEG2.jpg'
      });
    }
  } catch (error) {
    console.error('동기화 실패:', error);
  }
}

// 오프라인 데이터 가져오기 (IndexedDB)
async function getOfflineRecords() {
  // 실제 구현에서는 IndexedDB 사용
  return [];
}

// 게임 기록 업로드
async function uploadGameRecord(record) {
  // 실제 구현에서는 Firebase 업로드
  console.log('게임 기록 업로드:', record);
}

// 푸시 알림 처리
self.addEventListener('push', event => {
  console.log('푸시 알림 수신:', event);
  
  const options = {
    body: event.data ? event.data.text() : '새로운 알림이 있습니다.',
    icon: '../image/FEG1.jpg',
    badge: '../image/FEG2.jpg',
    vibrate: [200, 100, 200],
    data: {
      dateOfArrival: Date.now(),
      primaryKey: 1
    },
    actions: [
      {
        action: 'explore',
        title: '확인하기',
        icon: '../image/FEG3.jpg'
      },
      {
        action: 'close',
        title: '닫기',
        icon: '../image/FEG4.jpg'
      }
    ]
  };

  event.waitUntil(
    self.registration.showNotification('EFG 알림', options)
  );
});

// 알림 클릭 처리
self.addEventListener('notificationclick', event => {
  console.log('알림 클릭:', event);
  
  event.notification.close();

  if (event.action === 'explore') {
    event.waitUntil(
      clients.openWindow('/FEGhtml/newfotalu.html')
    );
  }
});

// 메시지 처리
self.addEventListener('message', event => {
  // 개발 환경에서만 로그 출력 (프로덕션에서는 로그 제거)
  // console.log('Service Worker 메시지 수신:', event.data);
  
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
  
  if (event.data && event.data.type === 'GET_VERSION') {
    event.ports[0].postMessage({ version: CACHE_NAME });
  }
}); 