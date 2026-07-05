import { auth, onAuthStateChanged } from "./firebase-config.js";

onAuthStateChanged(auth, user => {
  const greetingEl = document.getElementById("userGreeting");
  if (user) {
    const name = user.displayName || user.email;
    greetingEl.textContent = `${name}님, 환영합니다!`;
  } else {
    greetingEl.textContent = `로그인이 필요합니다.`;
  }
});
