function initSearch() {
  const suggestions = [
    { text: "파킨슨병 개요", url: "overview.html" },
    { text: "파킨슨병 진단", url: "diagnosis.html" },
    { text: "식이요법", url: "diet.html" },
    { text: "일상 습관", url: "aaa.html" },
    { text: "스트레칭", url: "bbb.html" },
    { text: "자가 테스트", url: "ccc.html" },
    { text: "의사 인터뷰", url: "ddd.html" },
    { text: "논문 요약", url: "eee.html" },
    { text: "극복 사례", url: "fff.html" },
    { text: "환자 인터뷰", url: "ggg.html" },
    { text: "게임하기", url: "fotal.html" },
    { text: "Q&A", url: "hhh.html" }
  ];

  const input = document.getElementById("search-input");
  const list = document.getElementById("autocomplete-list");
  const button = document.getElementById("search-btn");
  let filtered = [];

  if (!input || !list || !button) {
    console.warn("⛔ 검색 관련 요소가 누락됨. ID 확인 필요");
    return;
  }

  input.addEventListener("input", () => {
    const value = input.value.toLowerCase();
    list.innerHTML = "";

    if (!value) return;

    filtered = suggestions.filter(item =>
      item.text.replace(/\s/g, '').toLowerCase().includes(value.replace(/\s/g, '').toLowerCase())
    );

    if (filtered.length === 0) {
      const li = document.createElement("li");
      li.textContent = "검색 결과 없음";
      li.style.color = "#999";
      list.appendChild(li);
      return;
    }

    filtered.forEach(item => {
      const li = document.createElement("li");
      li.textContent = item.text;
      li.onclick = () => {
        window.location.href = item.url;
      };
      list.appendChild(li);
    });
  });

  input.addEventListener("keydown", e => {
    if (e.key === "Enter" && filtered.length > 0) {
      e.preventDefault();
      window.location.href = filtered[0].url;
    }
  });

  button.addEventListener("click", () => {
    if (filtered.length > 0) {
      window.location.href = filtered[0].url;
    }
  });

  input.addEventListener("blur", () => {
    setTimeout(() => (list.innerHTML = ""), 150);
  });
}
