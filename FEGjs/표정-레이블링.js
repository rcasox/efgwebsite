/**
 * 표정 분석 레이블링 (2단계) - 관리자 전용
 * faceAnalysis 컬렉션 문서에 학습용 레이블(label, labeledAt, labeledBy)을 붙입니다.
 */

const ADMIN_EMAIL = 'efg_korea@naver.com';
const LABELS = [
  { value: 'normal', label: '정상', class: 'normal' },
  { value: 'suspicious', label: '의심', class: 'suspicious' },
  { value: 'high_risk', label: '고위험', class: 'high_risk' }
];

let auth, db, collection, getDocs, query, orderBy, limit, doc, updateDoc, serverTimestamp, onAuthStateChanged;
let allDocs = [];
let currentFilter = 'all';

function showStatus(msg, type = 'info') {
  const el = document.getElementById('statusMsg');
  if (!el) return;
  el.textContent = msg;
  el.className = 'status-msg ' + type;
  el.style.display = msg ? 'block' : 'none';
}

function hideStatus() {
  showStatus('');
}

function isAdmin(user) {
  return user && user.email === ADMIN_EMAIL;
}

function formatDate(timestamp) {
  if (!timestamp || !timestamp.toDate) return '-';
  const d = timestamp.toDate();
  return d.toLocaleString('ko-KR', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit'
  });
}

function filterDocs() {
  if (currentFilter === 'unlabeled') {
    return allDocs.filter(d => !d.label || !LABELS.some(l => l.value === d.label));
  }
  if (currentFilter === 'labeled') {
    return allDocs.filter(d => d.label && LABELS.some(l => l.value === d.label));
  }
  return allDocs;
}

function renderCard(data) {
  const card = document.createElement('div');
  card.className = 'card';
  card.dataset.id = data.id;

  const metrics = [
    ['측정시간', data.durationSeconds != null ? data.durationSeconds + '초' : '-'],
    ['깜빡임/분', data.blinkRatePerMin != null ? data.blinkRatePerMin : '-'],
    ['표정진폭', data.expressionAmplitude != null ? data.expressionAmplitude : '-'],
    ['표정속도', data.expressionVelocity != null ? data.expressionVelocity : '-'],
    ['운동대칭', data.motorSymmetryScore != null ? data.motorSymmetryScore + '%' : '-'],
    ['위험도', data.riskClass || '-']
  ];

  const labeledAt = data.labeledAt ? formatDate(data.labeledAt) : '';

  card.innerHTML = `
    <div class="card-header">
      <span class="card-id">${data.id}</span>
      <span class="card-date">${formatDate(data.createdAt)}</span>
    </div>
    <div class="card-metrics">
      ${metrics.map(([name, val]) => `<div class="metric"><span>${name}:</span> ${val}</div>`).join('')}
    </div>
    <div class="card-actions">
      ${LABELS.map(l => `
        <button type="button" class="label-btn ${l.class}" data-label="${l.value}" ${data.label === l.value ? ' data-saved="1"' : ''}>${l.label}</button>
      `).join('')}
      ${data.label ? `<span class="current-label">현재: ${LABELS.find(l => l.value === data.label)?.label || data.label}${labeledAt ? ' (' + labeledAt + ')' : ''}</span>` : ''}
    </div>
  `;

  card.querySelectorAll('.label-btn').forEach(btn => {
    btn.addEventListener('click', () => setLabel(data.id, btn.dataset.label));
  });

  return card;
}

function applyFilterDisplay() {
  const list = document.getElementById('listContainer');
  const filtered = filterDocs();
  list.innerHTML = '';
  if (filtered.length === 0) {
    list.innerHTML = '<div class="empty">표시할 항목이 없습니다.</div>';
    return;
  }
  filtered.forEach(d => list.appendChild(renderCard(d)));
}

async function setLabel(docId, label) {
  try {
    const { doc: docFn, updateDoc: updateDocFn, serverTimestamp: serverTimestampFn } = await import('./firebase-config.js');
    const ref = docFn(db, 'faceAnalysis', docId);
    await updateDocFn(ref, {
      label,
      labeledAt: serverTimestampFn(),
      labeledBy: auth.currentUser.uid
    });
    const doc = allDocs.find(d => d.id === docId);
    if (doc) {
      doc.label = label;
      doc.labeledAt = { toDate: () => new Date() };
      doc.labeledBy = auth.currentUser.uid;
    }
    applyFilterDisplay();
    showStatus(`레이블 저장됨: ${LABELS.find(l => l.value === label)?.label}`, 'success');
    setTimeout(hideStatus, 2000);
  } catch (e) {
    console.error(e);
    showStatus('저장 실패: ' + (e.message || e), 'error');
  }
}

async function loadList() {
  const list = document.getElementById('listContainer');
  list.innerHTML = '<div class="loading">목록 불러오는 중...</div>';

  try {
    const q = query(
      collection(db, 'faceAnalysis'),
      orderBy('createdAt', 'desc'),
      limit(100)
    );
    const snap = await getDocs(q);
    allDocs = snap.docs.map(d => ({ id: d.id, ...d.data(), createdAt: d.data().createdAt }));
    applyFilterDisplay();
  } catch (e) {
    console.error(e);
    list.innerHTML = '<div class="empty">목록을 불러올 수 없습니다. 관리자 로그인 및 권한을 확인하세요.</div>';
    showStatus('목록 로드 실패: ' + (e.message || e), 'error');
  }
}

function exportLabeledCsv() {
  const labeled = allDocs.filter(d => d.label && LABELS.some(l => l.value === d.label));
  if (labeled.length === 0) {
    showStatus('레이블된 데이터가 없습니다. 먼저 레이블을 붙여 주세요.', 'error');
    return;
  }
  const headers = [
    'id', 'createdAt', 'durationSeconds', 'frameCount',
    'blinkRatePerMin', 'meanInterBlinkIntervalMs', 'expressionAmplitude', 'expressionVelocity',
    'motorSymmetryScore', 'microMovementLevel', 'riskClass', 'label'
  ];
  const rows = labeled.map(d => [
    d.id,
    d.createdAt && d.createdAt.toDate ? d.createdAt.toDate().toISOString() : '',
    d.durationSeconds ?? '',
    d.frameCount ?? '',
    d.blinkRatePerMin ?? '',
    d.meanInterBlinkIntervalMs ?? '',
    d.expressionAmplitude ?? '',
    d.expressionVelocity ?? '',
    d.motorSymmetryScore ?? '',
    d.microMovementLevel ?? '',
    d.riskClass ?? '',
    d.label ?? ''
  ]);
  const csv = [headers.join(','), ...rows.map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(','))].join('\n');
  const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `face_analysis_labeled_${new Date().toISOString().slice(0,10)}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
  showStatus(`레이블된 ${labeled.length}건 CSV 내보내기 완료.`, 'success');
  setTimeout(hideStatus, 3000);
}

function initToolbar() {
  document.querySelectorAll('.filter-btn').forEach(btn => {
    if (btn.id === 'btnRefresh') {
      btn.addEventListener('click', () => loadList());
      return;
    }
    if (btn.id === 'btnExportCsv') {
      btn.addEventListener('click', () => exportLabeledCsv());
      return;
    }
    const filter = btn.dataset.filter;
    if (!filter) return;
    btn.addEventListener('click', () => {
      currentFilter = filter;
      document.querySelectorAll('.filter-btn[data-filter]').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      applyFilterDisplay();
    });
  });
}

async function init() {
  try {
    const mod = await import('./firebase-config.js');
    auth = mod.auth;
    db = mod.db;
    collection = mod.collection;
    getDocs = mod.getDocs;
    query = mod.query;
    orderBy = mod.orderBy;
    limit = mod.limit;
    doc = mod.doc;
    updateDoc = mod.updateDoc;
    serverTimestamp = mod.serverTimestamp;
    onAuthStateChanged = mod.onAuthStateChanged;
  } catch (e) {
    document.getElementById('listContainer').innerHTML = '<div class="empty">Firebase 로드 실패</div>';
    showStatus('Firebase 설정을 불러올 수 없습니다.', 'error');
    return;
  }

  onAuthStateChanged(auth, async (user) => {
    if (!user) {
      document.getElementById('listContainer').innerHTML = '<div class="empty">로그인이 필요합니다.</div>';
      showStatus('관리자 계정으로 로그인해 주세요.', 'error');
      return;
    }
    if (!isAdmin(user)) {
      document.getElementById('listContainer').innerHTML = '<div class="empty">관리자만 접근할 수 있습니다.</div>';
      showStatus('권한이 없습니다. 관리자 이메일로 로그인해 주세요.', 'error');
      return;
    }
    hideStatus();
    initToolbar();
    await loadList();
  });
}

init();
