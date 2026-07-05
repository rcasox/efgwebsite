class ThemeManager {
    constructor() {
        this.currentTheme = localStorage.getItem('theme') || 'light';
        this.init();
    }

    init() {
        // 저장된 테마 적용
        this.applyTheme(this.currentTheme);
        
        // 테마 전환 버튼 생성
        this.createThemeToggle();
    }

    createThemeToggle() {
        const themeToggle = document.createElement('div');
        themeToggle.className = 'theme-toggle';
        themeToggle.innerHTML = `
            <button class="theme-button" aria-label="테마 변경" title="테마 변경">
                <i class="fas ${this.currentTheme === 'light' ? 'fa-moon' : 'fa-sun'}"></i>
            </button>
        `;

        document.body.appendChild(themeToggle);

        // 이벤트 리스너 추가
        const themeButton = themeToggle.querySelector('.theme-button');

        themeButton.addEventListener('click', () => {
            this.currentTheme = this.currentTheme === 'light' ? 'dark' : 'light';
            this.applyTheme(this.currentTheme);
            localStorage.setItem('theme', this.currentTheme);
        });
    }

    applyTheme(theme) {
        document.documentElement.setAttribute('data-theme', theme);
        const icon = document.querySelector('.theme-button i');
        if (icon) {
            icon.className = `fas ${theme === 'light' ? 'fa-moon' : 'fa-sun'}`;
        }
    }
}

// 테마 매니저 인스턴스 생성
const themeManager = new ThemeManager(); 