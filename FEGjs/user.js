// ✅ Firebase 연동
import {
  db,
  doc,
  getDoc,
  collection,
  query,
  where,
  getDocs
} from "./firebase-config.js";

const params = new URLSearchParams(location.search);
const uid = params.get("uid");

const nicknameEl = document.getElementById("nickname");
const bioEl = document.getElementById("bio");
const postContainer = document.getElementById("user-posts");

async function loadUserProfile() {
  const ref = doc(db, "users", uid);
  const snap = await getDoc(ref);
  if (snap.exists()) {
    const data = snap.data();
    nicknameEl.textContent = data.nickname || "";
    bioEl.textContent = data.bio || "";
  } else {
    nicknameEl.textContent = "사용자를 찾을 수 없습니다.";
    bioEl.textContent = "";
  }
}

async function loadUserPosts() {
  const q = query(collection(db, "communityPosts"), where("authorUid", "==", uid));
  const snap = await getDocs(q);
  postContainer.innerHTML = "";

  if (snap.empty) {
    postContainer.innerHTML = "<p>작성한 글이 없습니다.</p>";
    return;
  }

  snap.forEach((doc) => {
    const post = doc.data();
    const div = document.createElement("div");
    div.className = "post-card";
    div.onclick = () => location.href = `post.html?id=${doc.id}`;
    div.innerHTML = `
      <div class="post-title">${post.title}</div>
      <div class="post-meta">
        <span>${new Date(post.timestamp?.seconds * 1000).toLocaleDateString()}</span>
      </div>
    `;
    postContainer.appendChild(div);
  });
}

loadUserProfile();
loadUserPosts();