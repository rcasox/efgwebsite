function initHeaderEvents() {
    console.log('initHeaderEvents 호출됨');
    
    // DOM 요소가 실제로 존재하는지 확인
    const checkElement = (selector) => {
        const elem = document.querySelector(selector);
        if (!elem) console.warn(`요소를 찾을 수 없음: ${selector}`);
        return elem;
    };
    
    // 검색 자동완성 초기화 (search.js의 initSearch 사용)
    if (typeof initSearch === 'function') {
        initSearch();
    }
    
    // 검색 토글
    const searchToggle = checkElement('.search-toggle');
    const searchOverlay = checkElement('.search-overlay');
    const searchClose = checkElement('.search-close');
    const searchInput = checkElement('.search-input');
    
    console.log('검색 요소:', { searchToggle, searchOverlay, searchClose, searchInput });

    if (searchToggle && searchOverlay) {
        searchToggle.addEventListener('click', function() {
            searchOverlay.classList.add('active');
            setTimeout(() => searchInput?.focus(), 300);
            document.body.classList.add('no-scroll');
        });
    }

    if (searchClose && searchOverlay) {
        searchClose.addEventListener('click', function() {
            searchOverlay.classList.remove('active');
            document.body.classList.remove('no-scroll');
        });
    }

    // 검색 오버레이 외부 클릭
    if (searchOverlay) {
        searchOverlay.addEventListener('click', function(e) {
            if (e.target === searchOverlay) {
                searchOverlay.classList.remove('active');
                document.body.classList.remove('no-scroll');
            }
        });
    }

    // 모바일 메뉴 토글
    const mobileToggle = checkElement('.mobile-toggle');
    const mobileMenu = checkElement('.mobile-fullscreen-menu');
    const mobileCloseBtn = checkElement('.mobile-close-btn');
    
    console.log('모바일 요소:', { mobileToggle, mobileMenu, mobileCloseBtn });

    if (mobileToggle && mobileMenu) {
        console.log('모바일 토글 이벤트 연결');
        // 기존 이벤트 리스너 제거 후 새로 추가 (중복 방지)
        const newToggle = mobileToggle.cloneNode(true);
        mobileToggle.parentNode.replaceChild(newToggle, mobileToggle);
        
        newToggle.addEventListener('click', function(e) {
            e.preventDefault();
            e.stopPropagation();
            console.log('모바일 토글 클릭됨');
            this.classList.toggle('active');
            mobileMenu.classList.toggle('active');
            document.body.classList.toggle('no-scroll');
        });
    } else {
        console.warn('모바일 토글 또는 메뉴를 찾을 수 없음');
    }

    // 모바일 메뉴 닫기 버튼
    if (mobileCloseBtn && mobileMenu && mobileToggle) {
        mobileCloseBtn.addEventListener('click', function() {
            mobileMenu.classList.remove('active');
            mobileToggle.classList.remove('active');
            document.body.classList.remove('no-scroll');
        });
    }

    // 모바일 서브메뉴 토글
    const mobileNavLinks = document.querySelectorAll('.mobile-nav-link');
    console.log(`모바일 네비 링크 개수: ${mobileNavLinks.length}`);
    
    mobileNavLinks.forEach((link, index) => {
        const parent = link.closest('.mobile-nav-item');
        const submenu = parent ? parent.querySelector('.mobile-submenu') : null;
        
        if (submenu) {
            console.log(`서브메뉴 발견 (인덱스 ${index}):`, link.textContent.trim());
            
            // 기존 이벤트 제거를 위해 클론 생성
            const newLink = link.cloneNode(true);
            link.parentNode.replaceChild(newLink, link);
            
            newLink.addEventListener('click', function(e) {
                e.preventDefault();
                e.stopPropagation();
                console.log('서브메뉴 클릭됨:', this.textContent.trim());
                
                const parentItem = this.closest('.mobile-nav-item');
                if (parentItem) {
                    parentItem.classList.toggle('active');
                    console.log('서브메뉴 토글:', parentItem.classList.contains('active') ? '열림' : '닫힘');
                }
            });
        }
    });

    // 스크롤 시 헤더 스타일 변경
    let lastScroll = 0;
    const header = document.querySelector('.header-modern');
    
    window.addEventListener('scroll', function() {
        const currentScroll = window.pageYOffset;
        
        if (currentScroll > 50) {
            header?.classList.add('scrolled');
        } else {
            header?.classList.remove('scrolled');
        }
        
        // 모바일에서는 헤더 숨김 기능 비활성화 (fixed 상태 유지)
        const isMobile = window.innerWidth <= 768;
        
        if (!isMobile && currentScroll > lastScroll && currentScroll > 200) {
            header?.classList.add('hidden');
        } else {
            header?.classList.remove('hidden');
        }
        
        lastScroll = currentScroll;
    });

    // ESC 키로 메뉴/검색 닫기
    document.addEventListener('keydown', function(e) {
        if (e.key === 'Escape') {
            if (searchOverlay?.classList.contains('active')) {
                searchOverlay.classList.remove('active');
                document.body.classList.remove('no-scroll');
            }
            if (mobileMenu?.classList.contains('active')) {
                mobileMenu.classList.remove('active');
                mobileToggle?.classList.remove('active');
                document.body.classList.remove('no-scroll');
            }
        }
    });
}

// header가 로드되면 이벤트 초기화
window.addEventListener('headerLoaded', function() {
    console.log('headerLoaded 이벤트 수신');
    initHeaderEvents();
});

// DOMContentLoaded 시점에 header가 이미 존재하는지 확인
document.addEventListener('DOMContentLoaded', function() {
    // header-placeholder가 이미 내용을 가지고 있으면 초기화
    const headerPlaceholder = document.getElementById('header-placeholder');
    if (headerPlaceholder && headerPlaceholder.innerHTML.trim() !== '') {
        console.log('DOMContentLoaded: header 이미 로드됨, 초기화');
        initHeaderEvents();
    } else {
        console.log('DOMContentLoaded: header 로드 대기 중...');
    }
});
