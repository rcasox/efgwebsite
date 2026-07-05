function submitQnA(event) {
  event.preventDefault(); // 새로고침 방지

  document.getElementById("qna-form").reset(); // 폼 리셋

  document.activeElement.blur(); // 버튼 애니메이션 상태 초기화
}