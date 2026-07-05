document.addEventListener("DOMContentLoaded", () => {
  const form = document.getElementById("updrsForm");

  form.addEventListener("submit", function (e) {
    e.preventDefault();

    const scores = Array(25).fill(0);
    let unanswered = [];

    for (let i = 1; i <= 25; i++) {
      const question = document.querySelector(`.question:nth-of-type(${i})`);
      const selected = document.querySelector(`input[name="q${i}"]:checked`);

      if (selected) {
        scores[i - 1] = parseInt(selected.value);
        if (question) question.classList.remove("error");
      } else {
        unanswered.push(i);
        if (question) question.classList.add("error");
      }
    }

    if (unanswered.length > 0) {
      const firstMissed = document.querySelector(".question.error");
      firstMissed?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }

    // 영역별 평균 점수 계산
    const domains = [
      scores.slice(0, 5),
      scores.slice(5, 10),
      scores.slice(10, 15),
      scores.slice(15, 20),
      scores.slice(20, 25)
    ];

    const avgScores = domains.map(domain =>
      (domain.reduce((a, b) => a + b, 0) / 5).toFixed(1)
    );

    // 결과 페이지로 이동
    const params = new URLSearchParams({
      d1: avgScores[0],
      d2: avgScores[1],
      d3: avgScores[2],
      d4: avgScores[3],
      d5: avgScores[4]
    });

    window.location.href = `result.html?${params.toString()}`;
  });

  // ✅ 라디오 체크 시 빨간 테두리 자동 제거
  document.querySelectorAll('input[type="radio"]').forEach(radio => {
    radio.addEventListener("change", () => {
      const name = radio.name;
      const question = radio.closest(".question");
      if (document.querySelector(`input[name="${name}"]:checked`)) {
        question?.classList.remove("error");
      }
    });
  });
});
