// ✅ Firebase 설정
import { db, collection, addDoc, serverTimestamp } from "./firebase-config.js";

const form = document.getElementById("writeForm");

form.addEventListener("submit", async (e) => {
  e.preventDefault();

  const title = document.getElementById("title").value.trim();
  const author = document.getElementById("author").value.trim();
  const content = document.getElementById("content").value.trim();

  if (!title || !author || !content) return alert("모든 항목을 작성해주세요.");

  try {
    await addDoc(collection(db, "communityPosts"), {
      title,
      author,
      content,
      timestamp: serverTimestamp(),
      likes: 0
    });
    alert("글이 성공적으로 등록되었습니다.");
    location.href = "community.html";
  } catch (err) {
    console.error("Error writing document: ", err);
    alert("글 등록에 실패했습니다.");
  }
});
