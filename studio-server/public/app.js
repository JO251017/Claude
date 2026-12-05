'use strict';
/* 포토스튜디오 운영관리 — 서버 연동 버전
   데이터: 서버(SQLite + 파일 저장소). 이 파일은 화면과 서버 API 호출만 담당 */

const STATUSES = ['촬영 완료', '원본 업로드', '고객 셀렉 진행', '보정 작업 중', '수정 요청', '최종 검수', '납품 완료'];
// ANOR 스튜디오 촬영 메뉴 기준. 예전 값('아기·가족' 등)도 그대로 표시됨
const TYPES = ['프로필·증명', '웨딩 스냅', '가족·단체 프로필', '시즌 컨셉', '아기·반려동물', '기타'];
const SUBJECT_LABEL = { '프로필·증명': '규격·용도', '웨딩 스냅': '신랑·신부', '가족·단체 프로필': '가족·단체 이름', '시즌 컨셉': '컨셉·대상', '아기·반려동물': '이름', '아기·가족': '아기 이름', '결혼·웨딩': '신랑·신부', '반려동물': '반려동물 이름·견종', '증명사진': '규격·용도', '기타': '촬영 대상' };
const STEPS = ['사진 준비', '사진 셀렉', '보정 작업', '최종 검수', '납품 완료'];
const STEP_OF = { '촬영 완료': 0, '원본 업로드': 0, '고객 셀렉 진행': 1, '보정 작업 중': 2, '수정 요청': 2, '최종 검수': 3, '납품 완료': 4 };

/* ───────── 유틸 ───────── */
const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36);
const newToken = () => { const a = new Uint8Array(16); crypto.getRandomValues(a); return [...a].map(b => b.toString(16).padStart(2, '0')).join(''); };
const pad = n => String(n).padStart(2, '0');
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const todayStr = () => ymd(new Date());
const addDays = (s, n) => { const d = new Date(s + 'T00:00:00'); d.setDate(d.getDate() + n); return ymd(d); };
const daysBetween = (a, b) => Math.round((new Date(b + 'T00:00:00') - new Date(a + 'T00:00:00')) / 864e5);
const fmtDate = s => (s ? s.replace(/-/g, '.') : '-');
const fmtTime = t => { const d = new Date(t); return `${pad(d.getMonth() + 1)}.${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const fmtSize = n => (n > 1048576 ? (n / 1048576).toFixed(1) + 'MB' : Math.max(1, Math.round(n / 1024)) + 'KB');
const ageMonths = (birth, at) => {
  if (!birth || !at) return null;
  const b = new Date(birth), a = new Date(at);
  let m = (a.getFullYear() - b.getFullYear()) * 12 + a.getMonth() - b.getMonth();
  if (a.getDate() < b.getDate()) m--;
  return m < 0 ? null : m;
};

/** DOM 생성 헬퍼 — 문자열은 항상 텍스트 노드로만 삽입(XSS 방지) */
function h(tag, props, ...kids) {
  const e = document.createElement(tag);
  let value;
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k === 'value') value = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v === true ? '' : v);
  }
  put(e, ...kids);
  if (value !== undefined) e.value = value;
  return e;
}
/** 자식 추가 — 배열은 펼치고 null·false는 건너뜀 (Element.append는 false를 문자열로 넣음) */
function put(el, ...kids) {
  for (const c of kids.flat(Infinity)) if (c != null && c !== false) el.append(c.nodeType ? c : document.createTextNode(c));
  return el;
}
let toastTimer;
function toast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg; t.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 2800);
}

/* ───────── 서버 통신 ───────── */
let ME = null;
let S = { customers: [], projects: [], activity: [], usage: 0 };
const snaps = new Map(), revs = new Map();
const hist = (text, by = 'studio') => ({ at: Date.now(), text, by });
async function api(url, { method = 'GET', body, raw, headers = {} } = {}) {
  const r = await fetch(url, {
    method, credentials: 'same-origin',
    headers: { 'X-Requested-With': 'studio', ...(body !== undefined && !raw ? { 'Content-Type': 'application/json' } : {}), ...headers },
    body: body === undefined ? undefined : raw ? body : JSON.stringify(body),
  });
  let data = null; try { data = await r.json(); } catch (e) { /* 본문 없음 */ }
  if (!r.ok) throw Object.assign(new Error((data && data.error) || '요청에 실패했어요'), { status: r.status, data });
  return data;
}
const me = () => ME;
const D = () => S;
async function loadAll() {
  const d = await api('/api/data');
  snaps.clear(); revs.clear();
  const strip = (list, kind) => list.map(x => { const { _rev, ...doc } = x; revs.set(doc.id, _rev); snaps.set(doc.id, { kind, js: JSON.stringify(doc) }); return doc; });
  S = { customers: strip(d.customers, 'customer'), projects: strip(d.projects, 'project'), activity: d.activity, usage: d.usage, views: d.views || {} };
}
/** 변경된 문서만 서버에 저장 (기존 코드는 객체를 바꾼 뒤 save()만 호출) */
let saving = Promise.resolve();
function save() { saving = saving.then(flush); return saving; }
async function flush() {
  const cur = new Map();
  S.customers.forEach(d => cur.set(d.id, ['customer', d])); S.projects.forEach(d => cur.set(d.id, ['project', d]));
  try {
    for (const [id, [kind, d]] of cur) {
      const js = JSON.stringify(d); if (snaps.get(id)?.js === js) continue;
      const r = await api(`/api/docs/${kind}/${id}`, { method: 'PUT', body: { doc: d, rev: revs.get(id) || 0 } });
      revs.set(id, r.rev); snaps.set(id, { kind, js });
    }
    for (const [id, s] of [...snaps]) if (!cur.has(id)) { await api(`/api/docs/${s.kind}/${id}`, { method: 'DELETE' }); snaps.delete(id); revs.delete(id); }
  } catch (e) {
    if (e.status === 409 && e.data && e.data.rev) { toast('다른 곳에서 먼저 바뀐 내용이 있어 새로 불러왔어요'); await loadAll().catch(() => {}); render(); }
    else if (e.status === 401) { ME = null; render(); }
    else toast('저장하지 못했어요: ' + e.message);
  }
}

/* 사진 파일 */
const adminFileUrl = (fid, thumb, dl) => `/api/files/${fid}?` + (thumb ? 'thumb=1&' : '') + (dl ? 'dl=' + encodeURIComponent(dl) : '');
let fileUrl = adminFileUrl;
const dropFile = fid => api('/api/files/' + fid, { method: 'DELETE' }).catch(() => {});
const lazyImg = (fid, alt, thumb = true) => h('img', { alt, loading: 'lazy', src: fileUrl(fid, thumb) });
async function makeThumb(blob, max = 720) {
  const bmp = await createImageBitmap(blob);
  const s = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  const out = { w: bmp.width, h: bmp.height, thumb: await new Promise(r => c.toBlob(r, 'image/jpeg', 0.82)) };
  bmp.close && bmp.close();
  return out;
}
async function storeImage(file) {
  const { thumb, w, h: hh } = await makeThumb(file);
  const bin = { 'Content-Type': 'application/octet-stream' };
  const { id } = await api('/api/files', { method: 'POST', body: file, raw: true, headers: bin });
  await api(`/api/files/${id}/thumb`, { method: 'PUT', body: thumb, raw: true, headers: bin });
  return { fid: id, w, h: hh, size: file.size, name: file.name };
}
function download(fid, name) {
  const a = h('a', { href: fileUrl(fid, false, name || 'photo') });
  document.body.append(a); a.click(); a.remove();
}

/* ───────── 인증 ───────── */
async function boot() { try { ME = await api('/api/me'); await loadAll(); } catch (e) { ME = null; } }
async function logout() { await api('/api/logout', { method: 'POST' }).catch(() => {}); ME = null; S = { customers: [], projects: [], activity: [], usage: 0 }; location.hash = '#/'; render(); }

/* ───────── 공통 UI ───────── */
function statusBadge(s) { return h('span', { class: 'badge st' + STATUSES.indexOf(s) }, s); }
function dueBadge(p) {
  if (!p.dueDate || p.status === '납품 완료') return null;
  const d = daysBetween(todayStr(), p.dueDate);
  if (d < 0) return h('span', { class: 'badge late' }, `납기 ${-d}일 지연`);
  if (d <= 3) return h('span', { class: 'badge late' }, d === 0 ? '오늘 납기' : `D-${d}`);
  return h('span', { class: 'badge' }, `납기 D-${d}`);
}
function shell(active, ...content) {
  const nav = [['', '대시보드'], ['customers', '고객'], ['projects', '프로젝트'], ['guide', '사용 가이드'], ['settings', '설정']];
  return h('div', { class: 'shell' },
    h('aside', { class: 'side' },
      h('a', { class: 'brand', href: '#/' }, h('span', { class: 'wordmark' }, me().studio), h('span', { class: 'brand-text' }, h('small', null, 'Studio manager'))),
      h('nav', { 'aria-label': '주 메뉴' }, nav.map(([k, t], n) => h('a', { href: '#/' + k, 'aria-current': active === k ? 'page' : null }, h('i', null, '0' + (n + 1)), t))),
      h('div', { class: 'foot' }, h('p', { class: 'motto' }, '자연스러운 순간을', h('br'), '진심으로 기록합니다.'), !ME.demo && h('button', { class: 'ghost', onclick: logout }, '로그아웃'))),
    h('main', { class: 'main', id: 'main' }, content));
}
function formDialog({ title, fields, values = {}, submit = '저장', onSubmit }) {
  const dlg = h('dialog', { class: 'modal', 'aria-label': title });
  const form = h('form', { class: 'in', novalidate: true });
  form.append(h('h2', null, title));
  for (const f of fields) {
    const id = 'f_' + f.name; let input;
    if (f.type === 'select') input = h('select', { id, name: f.name, value: values[f.name] }, f.options.map(o => h('option', { value: o.v ?? o }, o.t ?? o)));
    else if (f.type === 'textarea') input = h('textarea', { id, name: f.name, rows: 3 }, values[f.name] || '');
    else input = h('input', { id, name: f.name, type: f.type || 'text', required: f.required, value: values[f.name] ?? '', placeholder: f.placeholder, autocomplete: 'off' });
    form.append(h('label', { class: 'field', for: id }, h('span', null, f.label + (f.required ? ' *' : '')), input));
  }
  form.append(h('div', { class: 'btns' }, h('button', { type: 'button', onclick: () => dlg.close() }, '취소'), h('button', { type: 'submit', class: 'primary' }, submit)));
  form.addEventListener('submit', async e => {
    e.preventDefault();
    if (!form.reportValidity()) return;
    if (await onSubmit(Object.fromEntries(new FormData(form))) !== false) dlg.close();
  });
  dlg.append(form); dlg.addEventListener('close', () => dlg.remove());
  document.body.append(dlg); dlg.showModal();
}
function lightbox(items, start, build, onClose) {
  let i = start;
  const dlg = h('dialog', { class: 'lb', 'aria-label': '사진 보기' });
  const img = h('img', { alt: '' }), ttl = h('div', { class: 'ttl' }), side = h('div', { class: 'lb-side' });
  const go = d => { i = (i + d + items.length) % items.length; show(); };
  async function show() {
    const it = items[i];
    ttl.textContent = `${i + 1} / ${items.length} · ${it.name}`; img.alt = it.name; img.removeAttribute('src');
    img.src = fileUrl(it.fid, false);
    const redo = () => { side.replaceChildren(); build(it, side, redo); };
    redo();
  }
  dlg.append(
    h('div', { class: 'stage' }, img, ttl,
      items.length > 1 && h('button', { class: 'lb-nav prev', 'aria-label': '이전 사진', onclick: () => go(-1) }, '‹'),
      items.length > 1 && h('button', { class: 'lb-nav next', 'aria-label': '다음 사진', onclick: () => go(1) }, '›')),
    side, h('button', { class: 'lb-close', 'aria-label': '닫기', onclick: () => dlg.close() }, '✕'));
  dlg.addEventListener('keydown', e => {
    if (/TEXTAREA|INPUT/.test(e.target.tagName) || items.length < 2) return;
    if (e.key === 'ArrowLeft') go(-1); else if (e.key === 'ArrowRight') go(1);
  });
  dlg.addEventListener('close', () => { dlg.remove(); onClose && onClose(); });
  document.body.append(dlg); dlg.showModal(); show();
}
function copyText(input) {
  input.select();
  (navigator.clipboard ? navigator.clipboard.writeText(input.value) : Promise.reject()).catch(() => document.execCommand('copy')).then(() => toast('복사했어요'), () => toast('복사했어요'));
}

/* ───────── 로그인 / 가입 ───────── */
async function authView() {
  const cfg = await api('/api/config').catch(() => ({}));
  let mode = 'login';
  const box = h('main', { class: 'auth', id: 'main' });
  function draw() {
    const err = h('p', { class: 'muted', role: 'alert', style: 'color:var(--danger)' });
    const field = (label, name, type, ac) => h('label', { class: 'field' }, h('span', null, label), h('input', { name, type, required: true, autocomplete: ac }));
    const form = h('form', { novalidate: true },
      mode === 'signup' && field('스튜디오 이름 *', 'studio', 'text', 'organization'),
      field('이메일 *', 'email', 'email', 'email'),
      field(mode === 'signup' ? '비밀번호 (8자 이상) *' : '비밀번호 *', 'pw', 'password', mode === 'signup' ? 'new-password' : 'current-password'),
      mode === 'signup' && cfg.signupCode && field('가입 코드 *', 'code', 'text', 'off'),
      err, h('button', { class: 'primary', type: 'submit', style: 'width:100%' }, mode === 'signup' ? '스튜디오 시작하기' : '로그인'));
    form.addEventListener('submit', async e => {
      e.preventDefault(); if (!form.reportValidity()) return;
      try {
        await api(mode === 'signup' ? '/api/signup' : '/api/login', { method: 'POST', body: Object.fromEntries(new FormData(form)) });
        await boot(); location.hash = '#/'; render();
      } catch (ex) { err.textContent = ex.message; }
    });
    box.replaceChildren(
      h('span', { class: 'wordmark' }, 'ANOR STUDIO.'),
      h('div', { class: 'logo-big' }, '자연스러운 순간을', h('br'), h('em', null, '진심으로'), ' 기록합니다.'),
      h('p', { class: 'muted', style: 'margin-bottom:1.6rem' }, '셀렉부터 보정 요청, 납품까지 링크 하나로.'),
      h('div', { class: 'card' },
        h('div', { class: 'tabs' }, [['login', '로그인'], ['signup', '가입']].map(([k, t]) => h('button', { 'aria-pressed': String(mode === k), onclick: () => { mode = k; draw(); } }, t))), form));
  }
  draw(); return box;
}

/* ───────── 대시보드 ───────── */
function openReqCount(p) { return p.photos.reduce((n, ph) => n + ph.reqs.filter(r => !r.done).length, 0); }
function welcomeCard(A) {
  if (localStorage.getItem('ps.hideWelcome')) return null;
  const first = A.projects[0], at = first ? '#/p/' + first.id : '#/projects';
  const steps = [
    ['고객 등록하기 — 촬영을 예약한 분의 이름과 연락처', '#/customers', A.customers.length > 0],
    ['프로젝트 만들기 — 촬영 한 건이 프로젝트 하나예요', '#/projects', A.projects.length > 0],
    ['촬영 사진 올리기', at, A.projects.some(p => p.photos.length)],
    ['고객에게 셀렉 열고 링크 보내기', at, A.projects.some(p => STEP_OF[p.status] >= 1)],
    ['보정본 올리고 납품 완료 처리하기', at, A.projects.some(p => p.status === '납품 완료')]];
  const doneN = steps.filter(x => x[2]).length;
  if (doneN === steps.length) return null;
  return h('section', { class: 'card welcome', 'aria-label': '시작 가이드' },
    h('p', { class: 'eyebrow', style: 'color:#d9a47f' }, 'Getting started'),
    h('h2', null, `시작 가이드 ${doneN}/${steps.length}`),
    h('p', { class: 'muted' }, '처음이라면 이 순서대로 한 번 해 보세요. 한 번 해 보면 다음부터는 금방이에요.'),
    h('ol', { class: 'todo' }, steps.map(([t, href, ok]) => h('li', { class: ok ? 'done' : '' }, h('a', { href }, t)))),
    h('div', { class: 'btns' },
      !A.customers.length && h('button', { onclick: addSample }, '샘플로 먼저 체험해 보기'),
      h('button', { onclick: () => { location.hash = '#/guide'; } }, '사용 가이드 보기'),
      h('button', { class: 'ghost', onclick: () => { localStorage.setItem('ps.hideWelcome', '1'); render(); } }, '이 안내 숨기기')));
}
function dashboard() {
  const { customers, projects, activity } = D();
  const active = projects.filter(p => p.status !== '납품 완료');
  const late = active.filter(p => p.dueDate && p.dueDate < todayStr());
  const reqs = projects.reduce((n, p) => n + openReqCount(p), 0);
  const stat = (n, t, warn) => h('div', { class: 'stat' + (warn && n ? ' warn' : '') }, h('b', null, n), t);
  return shell('',
    h('div', { class: 'head' }, h('div', { style: 'display:block' }, h('p', { class: 'eyebrow' }, `Today · ${fmtDate(todayStr())}`), h('h1', null, '오늘의 작업실')), h('div', null,
      h('button', { onclick: () => customerForm() }, '+ 고객'), h('button', { class: 'primary', onclick: () => projectForm() }, '+ 프로젝트'))),
    welcomeCard(D()),
    h('div', { class: 'stats' }, stat(active.length, '진행 중 프로젝트'), stat(late.length, '납기 지연', true),
      stat(projects.filter(p => p.status === '고객 셀렉 진행').length, '고객 셀렉 대기'), stat(reqs, '처리할 보정 요청', true)),
    h('div', { class: 'card' }, h('h2', null, '작업 진행 현황'),
      h('div', { class: 'board' }, STATUSES.map(s => {
        const list = projects.filter(p => p.status === s);
        return h('div', { class: 'col' }, h('h3', null, s, h('span', { class: 'muted' }, list.length)),
          list.map(p => h('a', { class: 'pcard', href: '#/p/' + p.id }, p.title, h('small', null, customers.find(c => c.id === p.customerId)?.name || '-'), dueBadge(p))));
      }))),
    h('div', { class: 'card' }, h('h2', null, '최근 활동'),
      activity.length ? h('ul', { class: 'list' }, activity.slice(0, 8).map(a => h('li', null, h('a', { class: 'grow', href: '#/p/' + a.pid }, a.text), h('span', { class: 'muted' }, fmtTime(a.at)))))
        : h('p', { class: 'muted' }, '고객 셀렉 제출, 수정 요청 같은 활동이 여기에 표시돼요.')));
}

/* ───────── 고객 ───────── */
const CUSTOMER_FIELDS = [
  { name: 'name', label: '이름', required: true }, { name: 'phone', label: '연락처', type: 'tel' }, { name: 'email', label: '이메일', type: 'email' },
  { name: 'tier', label: '분류', type: 'select', options: ['신규', '재방문', 'VIP'] }, { name: 'memo', label: '메모', type: 'textarea' }];
function customerForm(c) {
  formDialog({ title: c ? '고객 수정' : '고객 등록', fields: CUSTOMER_FIELDS, values: c || { tier: '신규' }, onSubmit: v => {
    if (c) Object.assign(c, v); else D().customers.push({ id: uid(), ...v, logs: [], created: Date.now() });
    save(); render();
  } });
}
function customersView() {
  const { customers, projects } = D();
  const q = h('input', { type: 'search', placeholder: '이름·연락처 검색', 'aria-label': '고객 검색', value: customersView.q || '' });
  const list = h('ul', { class: 'list' });
  const draw = () => {
    customersView.q = q.value; const k = q.value.trim().toLowerCase();
    const rows = customers.filter(c => !k || (c.name + c.phone).toLowerCase().includes(k));
    list.replaceChildren(...(rows.length ? rows.map(c => {
      const ps = projects.filter(p => p.customerId === c.id);
      const last = ps.map(p => p.shootDate).filter(Boolean).sort().pop();
      return h('li', null, h('div', { class: 'grow' }, h('a', { class: 'title', href: '#/c/' + c.id }, c.name), h('div', { class: 'muted' }, [c.phone, `프로젝트 ${ps.length}건`, last && `마지막 촬영 ${fmtDate(last)}`].filter(Boolean).join(' · '))), h('span', { class: 'badge' }, c.tier));
    }) : [h('li', { class: 'empty' }, customers.length ? '검색 결과가 없어요' : '등록된 고객이 없어요')]));
  };
  q.addEventListener('input', draw); draw();
  return shell('customers', h('div', { class: 'head' }, h('h1', null, '고객'), h('button', { class: 'primary', onclick: () => customerForm() }, '+ 고객 등록')), h('div', { class: 'card' }, h('div', { class: 'toolbar' }, q), list));
}
function customerView(id) {
  const A = D(), c = A.customers.find(x => x.id === id);
  if (!c) return shell('customers', h('p', null, '고객을 찾을 수 없어요.'));
  const ps = A.projects.filter(p => p.customerId === id);
  const logIn = h('input', { placeholder: '상담 내용을 입력하세요', 'aria-label': '상담 이력 추가' });
  const addLog = () => { if (!logIn.value.trim()) return; c.logs.unshift({ at: Date.now(), text: logIn.value.trim() }); save(); render(); };
  return shell('customers',
    h('div', { class: 'head' }, h('h1', null, c.name), h('div', null,
      h('button', { onclick: () => customerForm(c) }, '수정'),
      h('button', { class: 'danger', onclick: () => {
        if (ps.length) return toast('프로젝트가 있는 고객은 삭제할 수 없어요');
        if (confirm(`${c.name} 고객을 삭제할까요?`)) { A.customers.splice(A.customers.indexOf(c), 1); save(); location.hash = '#/customers'; }
      } }, '삭제'), h('button', { class: 'primary', onclick: () => projectForm(null, c.id) }, '+ 프로젝트'))),
    h('div', { class: 'card' }, h('p', null, [c.phone, c.email].filter(Boolean).join(' · ') || '연락처 없음', ' ', h('span', { class: 'badge' }, c.tier)), c.memo && h('p', { class: 'muted' }, c.memo)),
    h('div', { class: 'card' }, h('h2', null, '촬영 이력'), ps.length ? h('ul', { class: 'list' }, ps.map(p => h('li', null,
      h('div', { class: 'grow' }, h('a', { class: 'title', href: '#/p/' + p.id }, p.title), h('div', { class: 'muted' }, `${p.type} · 촬영 ${fmtDate(p.shootDate)}`)), statusBadge(p.status)))) : h('p', { class: 'muted' }, '아직 촬영 이력이 없어요.')),
    h('div', { class: 'card' }, h('h2', null, '상담 이력'),
      h('div', { class: 'linkbox' }, logIn, h('button', { onclick: addLog }, '기록')),
      h('ul', { class: 'list' }, c.logs.map(l => h('li', null, h('span', { class: 'grow' }, l.text), h('span', { class: 'muted' }, fmtTime(l.at)))))));
}

/* ───────── 프로젝트 목록 / 생성 ───────── */
function projectForm(p, customerId) {
  const A = D();
  if (!A.customers.length) { toast('먼저 고객을 등록해 주세요'); return customerForm(); }
  const fields = [
    { name: 'customerId', label: '고객', type: 'select', options: A.customers.map(c => ({ v: c.id, t: c.name })) },
    { name: 'title', label: '프로젝트명', required: true, placeholder: '예: 100일 촬영' },
    { name: 'type', label: '촬영 유형', type: 'select', options: TYPES },
    { name: 'subject', label: '촬영 대상 (아기·반려동물 이름, 신랑·신부, 규격 등)' },
    { name: 'birth', label: '아기·반려동물 생일 (선택)', type: 'date' },
    { name: 'shootDate', label: '촬영일', type: 'date' }, { name: 'dueDate', label: '납품 예정일', type: 'date' },
    { name: 'assignee', label: '담당자' }, { name: 'retainUntil', label: '사진 보관 만료일 (선택)', type: 'date' },
    { name: 'memo', label: '콘셉트·요청 메모', type: 'textarea' }];
  formDialog({ title: p ? '프로젝트 정보 수정' : '프로젝트 만들기', fields, values: p || { customerId: customerId || A.customers[0].id, type: TYPES[0], shootDate: todayStr(), dueDate: addDays(todayStr(), 14), retainUntil: addDays(todayStr(), 120) }, onSubmit: v => {
    if (p) Object.assign(p, v);
    else { const np = { id: uid(), ...v, status: '촬영 완료', token: newToken(), linkOn: true, linkPin: '', linkExpires: addDays(todayStr(), 60), allowOriginal: false, maxSelect: 0, photos: [], history: [hist('프로젝트 생성')], created: Date.now() }; A.projects.push(np); p = np; }
    save(); location.hash = '#/p/' + p.id; render();
  } });
}
function projectsView() {
  const { customers, projects } = D();
  const f = projectsView.f || (projectsView.f = { s: '', q: '' });
  const sel = h('select', { 'aria-label': '상태 필터', value: f.s }, h('option', { value: '' }, '모든 상태'), STATUSES.map(s => h('option', { value: s }, s)));
  const q = h('input', { type: 'search', placeholder: '프로젝트·고객 검색', 'aria-label': '프로젝트 검색', value: f.q });
  const list = h('ul', { class: 'list' });
  const draw = () => {
    f.s = sel.value; f.q = q.value; const k = q.value.trim().toLowerCase();
    const rows = projects.filter(p => (!f.s || p.status === f.s) && (!k || (p.title + (customers.find(c => c.id === p.customerId)?.name || '')).toLowerCase().includes(k))).sort((a, b) => b.created - a.created);
    list.replaceChildren(...(rows.length ? rows.map(p => h('li', null,
      h('div', { class: 'grow' }, h('a', { class: 'title', href: '#/p/' + p.id }, p.title), h('div', { class: 'muted' }, `${customers.find(c => c.id === p.customerId)?.name || '-'} · ${p.type} · 사진 ${p.photos.length}장 · 촬영 ${fmtDate(p.shootDate)}`)),
      dueBadge(p), statusBadge(p.status))) : [h('li', { class: 'empty' }, '프로젝트가 없어요')]));
  };
  sel.addEventListener('change', draw); q.addEventListener('input', draw); draw();
  return shell('projects', h('div', { class: 'head' }, h('h1', null, '프로젝트'), h('button', { class: 'primary', onclick: () => projectForm() }, '+ 프로젝트 만들기')), h('div', { class: 'card' }, h('div', { class: 'toolbar' }, q, sel), list));
}

/* ───────── 프로젝트 상세 ───────── */
let photoFilter = 'all';
const normName = n => n.replace(/\.[^.]+$/, '').toLowerCase().replace(/[-_ ]?(edit|edited|final|retouch|보정본|보정|수정)\d*$/, '');
async function runUpload(label, files, worker) {
  const list = [...files].filter(f => f.type.startsWith('image/'));
  if (!list.length) return toast('이미지 파일만 올릴 수 있어요');
  let ok = 0; const bad = [];
  for (let i = 0; i < list.length; i++) {
    toast(`${label} ${i + 1}/${list.length}`);
    try { if (await worker(list[i]) !== false) ok++; } catch (e) { bad.push(list[i].name); }
  }
  save();
  toast(bad.length ? `${ok}장 완료, ${bad.length}장은 올리지 못했어요 (${bad[0]} …)` : `${ok}장 ${label} 완료`);
  return ok;
}
async function addOriginals(p, files) {
  const ok = await runUpload('업로드', files, async f => {
    p.photos.push({ id: uid(), ...(await storeImage(f)), fav: false, sel: false, note: '', reqs: [], finals: [] });
  });
  if (ok && p.status === '촬영 완료') { p.status = '원본 업로드'; p.history.push(hist('원본 업로드 → 상태: 원본 업로드')); save(); }
  render();
}
async function addFinal(p, ph, file) {
  const s = await storeImage(file);
  ph.finals.push({ id: uid(), fid: s.fid, name: s.name, v: ph.finals.length + 1, at: Date.now() });
  p.history.push(hist(`보정본 v${ph.finals.length} 업로드 (${ph.name})`));
}
async function bulkFinals(p, files) {
  const index = new Map(p.photos.map(ph => [normName(ph.name), ph]));
  const miss = [];
  const ok = await runUpload('보정본 업로드', files, async f => {
    const ph = index.get(normName(f.name));
    if (!ph) { miss.push(f.name); return false; }
    await addFinal(p, ph, f);
  });
  if (miss.length) toast(`${ok || 0}장 반영, 원본과 이름이 맞지 않는 ${miss.length}장은 건너뛰었어요`);
  render();
}
function deletePhotoFiles(ph) { dropFile(ph.fid); ph.finals.forEach(f => dropFile(f.fid)); }

function adminPhotoPanel(p, ph, side, redo) {
  const row = (...c) => h('div', { class: 'row' }, c);
  const reqIn = h('input', { placeholder: '작업 메모 추가', 'aria-label': '작업 메모' });
  const fileIn = h('input', { type: 'file', accept: 'image/*', 'aria-label': '보정본 파일 선택' });
  put(side, 
    h('p', { class: 'muted' }, `${ph.w}×${ph.h} · ${fmtSize(ph.size)}`),
    row(ph.fav && h('span', { class: 'badge st1' }, '♥ 즐겨찾기'), ph.sel && h('span', { class: 'badge st3' }, '✓ 보정 대상')),
    ph.note && h('p', { class: 'muted' }, '고객 메모(작성 중): ' + ph.note),
    h('h4', null, '보정 요청 · 작업 항목'),
    ph.reqs.length ? ph.reqs.map(r => h('label', { class: 'check' + (r.done ? ' done' : '') }, h('input', { type: 'checkbox', checked: r.done, onchange: e => { r.done = e.target.checked; save(); redo(); } }),
      h('span', null, r.text, h('br'), h('small', { class: 'muted' }, `${r.by === 'customer' ? '고객' : '스튜디오'} · ${fmtTime(r.at)}`)))) : h('p', { class: 'muted' }, '요청이 없어요'),
    h('div', { class: 'linkbox' }, reqIn, h('button', { class: 'small', onclick: () => { if (!reqIn.value.trim()) return; ph.reqs.push({ id: uid(), text: reqIn.value.trim(), at: Date.now(), by: 'studio', done: false }); save(); redo(); } }, '추가')),
    h('h4', { style: 'margin-top:1rem' }, '보정본 버전'),
    ph.finals.length ? h('ul', { class: 'list' }, ph.finals.map(f => h('li', null, h('span', { class: 'grow' }, `v${f.v} · ${f.name}`, h('br'), h('small', { class: 'muted' }, fmtTime(f.at))), h('button', { class: 'small', onclick: () => download(f.fid, f.name) }, '받기')))) : h('p', { class: 'muted' }, '아직 없어요'),
    h('label', { class: 'field' }, h('span', null, '새 보정본 업로드'), fileIn),
    row(h('button', { class: 'small', onclick: () => download(ph.fid, ph.name) }, '원본 받기'),
      h('button', { class: 'small danger', onclick: () => {
        if (!confirm('이 사진과 보정본을 삭제할까요?')) return;
        p.photos.splice(p.photos.indexOf(ph), 1); deletePhotoFiles(ph); p.history.push(hist(`사진 삭제 (${ph.name})`)); save(); document.querySelector('dialog.lb')?.close();
      } }, '사진 삭제')));
  fileIn.addEventListener('change', async () => {
    if (!fileIn.files[0]) return;
    try { await addFinal(p, ph, fileIn.files[0]); save(); toast('보정본을 올렸어요'); redo(); } catch (e) { toast('올리지 못했어요. 이미지 파일인지 확인해 주세요'); }
  });
}
function projectView(id) {
  const A = D(), p = A.projects.find(x => x.id === id);
  if (!p) return shell('projects', h('p', null, '프로젝트를 찾을 수 없어요.'));
  const cu = A.customers.find(c => c.id === p.customerId);
  const selected = p.photos.filter(x => x.sel), done = selected.filter(x => x.finals.length);
  const link = (ME.publicUrl || location.origin) + '/#/g/' + p.token;
  const months = ageMonths(p.birth, p.shootDate);
  const setStatus = (s, why) => { if (s === p.status) return; p.status = s; p.history.push(hist(`상태 변경 → ${s}${why ? ` (${why})` : ''}`)); save(); render(); };
  const filters = { all: '전체', sel: '선택됨', fav: '즐겨찾기', req: '보정 요청', fin: '보정본 있음' };
  const shown = p.photos.filter(x => ({ all: true, sel: x.sel, fav: x.fav, req: x.reqs.some(r => !r.done), fin: x.finals.length > 0 })[photoFilter]);
  const picker = h('input', { type: 'file', accept: 'image/*', multiple: true, hidden: true, onchange: e => addOriginals(p, e.target.files) });
  const finPicker = h('input', { type: 'file', accept: 'image/*', multiple: true, hidden: true, onchange: e => bulkFinals(p, e.target.files) });
  const drop = h('div', { class: 'drop' }, '사진을 여기에 끌어다 놓거나 ', h('button', { onclick: () => picker.click() }, '원본 사진 선택'), ' ', h('button', { onclick: () => finPicker.click(), disabled: !p.photos.length }, '보정본 일괄 업로드(파일명 매칭)'));
  ['dragover', 'dragenter'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('over'); }));
  ['dragleave', 'drop'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove('over'); }));
  drop.addEventListener('drop', e => addOriginals(p, e.dataTransfer.files));
  const linkIn = h('input', { value: link, readonly: true, 'aria-label': '고객 전용 링크' });
  const nextHint = (() => {
    if (p.status === '원본 업로드' && p.photos.length) return ['고객에게 셀렉 열기', '고객 셀렉 진행'];
    if (p.status === '보정 작업 중' && selected.length && done.length === selected.length) return ['최종 검수로 이동', '최종 검수'];
    if (p.status === '최종 검수') return ['납품 완료 처리', '납품 완료'];
    if (p.status === '수정 요청' && !openReqCount(p)) return ['최종 검수로 이동', '최종 검수'];
    return null;
  })();
  return shell('projects',
    h('div', { class: 'head' }, h('div', null, h('h1', { style: 'margin:0' }, p.title), statusBadge(p.status), dueBadge(p)), h('div', null,
      h('button', { onclick: () => projectForm(p) }, '정보 수정'),
      h('button', { class: 'danger', onclick: () => { if (confirm('프로젝트와 모든 사진을 삭제할까요? 되돌릴 수 없어요.')) { p.photos.forEach(deletePhotoFiles); A.projects.splice(A.projects.indexOf(p), 1); save(); location.hash = '#/projects'; } } }, '삭제'))),
    h('p', { class: 'muted' }, [cu && cu.name, p.type, p.subject, months != null && `촬영 시 ${months}개월`, `촬영 ${fmtDate(p.shootDate)}`, p.assignee && `담당 ${p.assignee}`].filter(Boolean).join(' · '), cu && h('a', { href: '#/c/' + cu.id, style: 'margin-left:.5rem' }, '고객 보기')),
    p.memo && h('p', null, p.memo),
    nextBanner(p, selected.length, openReqCount(p)),
    h('div', { class: 'grid2' },
      h('section', { class: 'card', 'aria-label': '사진' }, h('h2', null, `사진 ${p.photos.length}장`), drop, picker, finPicker,
        p.photos.length > 0 && h('div', { class: 'chips' }, Object.entries(filters).map(([k, t]) => h('button', { class: 'small', 'aria-pressed': String(photoFilter === k), onclick: () => { photoFilter = k; render(); } }, t))),
        shown.length ? h('div', { class: 'photos' }, shown.map(ph => {
          const open = ph.reqs.filter(r => !r.done).length;
          return h('div', { class: 'tile' + (ph.sel ? ' on' : '') },
            h('button', { class: 'open', 'aria-label': `${ph.name} 열기`, onclick: () => lightbox(shown, shown.indexOf(ph), (it, side, redo) => adminPhotoPanel(p, it, side, redo), render) }, lazyImg(ph.fid, ph.name)),
            h('span', { class: 'no' }, p.photos.indexOf(ph) + 1), h('div', { class: 'tags' }, ph.fav && h('span', { class: 'tag' }, '♥'), ph.sel && h('span', { class: 'tag g' }, '✓ 선택'), open > 0 && h('span', { class: 'tag' }, `요청 ${open}`), ph.finals.length > 0 && h('span', { class: 'tag g' }, `보정 v${ph.finals.length}`)));
        })) : h('p', { class: 'empty' }, p.photos.length ? '조건에 맞는 사진이 없어요' : '아직 올린 사진이 없어요. 위 점선 영역에 사진을 놓아 보세요')),
      h('div', null,
        h('section', { class: 'card', 'aria-label': '진행' }, h('h2', null, '작업 진행'),
          h('label', { class: 'field' }, h('span', null, '상태'), h('select', { onchange: e => setStatus(e.target.value), value: p.status }, STATUSES.map(s => h('option', { value: s }, s)))),
          nextHint && h('button', { class: 'primary', style: 'width:100%;margin-bottom:.75rem', onclick: () => {
            if (nextHint[1] === '고객 셀렉 진행' && !p.photos.length) return toast('사진을 먼저 올려 주세요');
            setStatus(nextHint[1]);
          } }, nextHint[0]),
          h('p', { class: 'muted' }, `고객 선택 ${selected.length}장 · 보정 완료 ${done.length}/${selected.length}`),
          h('div', { class: 'bar', role: 'progressbar', 'aria-valuenow': selected.length ? Math.round(done.length / selected.length * 100) : 0, 'aria-valuemin': 0, 'aria-valuemax': 100 }, h('i', { style: `width:${selected.length ? done.length / selected.length * 100 : 0}%` })),
          h('p', { class: 'muted' }, `미처리 보정 요청 ${openReqCount(p)}건`)),
        h('section', { class: 'card', 'aria-label': '고객 링크' }, h('h2', null, '고객 전용 링크'),
          h('div', { class: 'linkbox' }, linkIn, h('button', { onclick: () => copyText(linkIn) }, '복사')),
          (() => { const v = D().views[p.id]; return h('p', { class: 'muted' }, v ? `고객 열람 ${v.n}회 · 마지막 ${fmtTime(v.last)}` : '아직 고객이 링크를 열지 않았어요'); })(),
          h('button', { class: 'small', style: 'margin-bottom:.6rem', onclick: () => {
            const msg = `[${me().studio}] ${cu ? cu.name.replace(/ \(샘플\)$/, '') + '님, ' : ''}촬영 사진이 준비되었어요.\n아래 링크에서 사진을 보고 골라 주세요.\n${link}` + (p.linkExpires ? `\n(링크 사용 기한: ${fmtDate(p.linkExpires)}까지)` : '') + (p.linkPin ? '\n비밀번호는 따로 보내드릴게요.' : '');
            navigator.clipboard?.writeText(msg).then(() => toast('카톡에 붙여넣을 안내 문구를 복사했어요'), () => toast('복사하지 못했어요'));
          } }, '안내 문구 복사'),
          h('div', { class: 'secure' }, h('h4', null, '링크 보안'),
            h('label', { class: 'field' }, h('span', null, '비밀번호 (숫자 4~8자리, 비우면 없음)'),
              h('input', { inputmode: 'numeric', autocomplete: 'off', maxlength: 8, value: p.linkPin || '', placeholder: '예: 고객 전화번호 뒷자리', onchange: e => {
                const v = e.target.value.trim();
                if (v && !/^\d{4,8}$/.test(v)) { e.target.value = p.linkPin || ''; return toast('숫자 4~8자리로 정해 주세요'); }
                p.linkPin = v; p.history.push(hist(v ? '링크 비밀번호 설정' : '링크 비밀번호 해제')); save(); render();
              } })),
            h('label', { class: 'field' }, h('span', null, '링크 사용 기한 (비우면 무기한)'),
              h('input', { type: 'date', value: p.linkExpires || '', min: todayStr(), onchange: e => { p.linkExpires = e.target.value; p.history.push(hist(p.linkExpires ? `링크 기한 ${fmtDate(p.linkExpires)}까지` : '링크 기한 해제')); save(); render(); } })),
            h('p', { class: 'muted' }, p.linkPin ? '비밀번호는 링크와 다른 메시지로 보내면 더 안전해요.' : '비밀번호를 걸면 링크가 다른 사람에게 전달돼도 사진을 볼 수 없어요.')),
          !ME.publicUrl && /^(localhost|127\.|192\.168\.|10\.)/.test(location.hostname) && h('p', { class: 'muted' }, '지금 주소는 내부용이에요. 고객에게 보내려면 설정에서 공개 주소를 입력하세요.'),
          h('div', { class: 'chips' }, h('a', { href: '#/g/' + p.token, target: '_blank', rel: 'noopener' }, '고객 화면 미리보기'),
            h('button', { class: 'small', onclick: () => { if (confirm('새 링크를 만들면 이전 링크는 즉시 막혀요.')) { p.token = newToken(); p.history.push(hist('고객 링크 재발급')); save(); render(); } } }, '링크 재발급')),
          h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: p.linkOn, onchange: e => { p.linkOn = e.target.checked; p.history.push(hist(p.linkOn ? '고객 링크 공개' : '고객 링크 비공개')); save(); } }), h('span', null, '링크 공개')),
          h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: p.allowOriginal, onchange: e => { p.allowOriginal = e.target.checked; save(); } }), h('span', null, '납품 시 원본 다운로드 허용')),
          h('label', { class: 'field', style: 'margin-top:.5rem' }, h('span', null, '고객 선택 가능 장수 (0 = 제한 없음)'), h('input', { type: 'number', min: 0, value: p.maxSelect, onchange: e => { p.maxSelect = Math.max(0, +e.target.value || 0); save(); } })),
          p.retainUntil && h('p', { class: 'muted' }, `사진 보관 만료일 ${fmtDate(p.retainUntil)}`)),
        h('section', { class: 'card', 'aria-label': '이력' }, h('h2', null, '진행 이력'), h('ul', { class: 'hist' }, [...p.history].reverse().slice(0, 30).map(x => h('li', null, `${fmtTime(x.at)} ${x.by === 'customer' ? '[고객] ' : ''}${x.text}`)))))));
}
/* ───────── 사용 가이드 ───────── */
function guideView() {
  const li = (...t) => h('li', null, ...t);
  return shell('guide',
    h('div', { class: 'head' }, h('div', { style: 'display:block' }, h('p', { class: 'eyebrow' }, 'Guide'), h('h1', null, '사용 가이드'))),
    h('div', { class: 'card guide' }, h('h2', null, '한눈에 보는 흐름'),
      h('div', { class: 'flow' }, [['01', '사진 업로드'], ['02', '셀렉 열기'], ['03', '고객이 선택'], ['04', '보정 작업'], ['05', '보정본 업로드'], ['06', '납품 완료']].map(([n, t]) => h('div', null, h('b', null, n), t))),
      h('p', null, '사진을 압축 파일로 보내고 카톡으로 "3번, 7번이요" 답을 받던 과정을, 고객 전용 링크 하나로 바꾸는 도구예요. 보정은 지금 쓰시는 포토샵·라이트룸에서 그대로 하시면 돼요.')),
    h('div', { class: 'card guide' }, h('h2', null, '촬영 한 건 진행하기'),
      h('h3', null, '1. 고객과 프로젝트 만들기'),
      h('ol', null, li("왼쪽 '고객' → '+ 고객 등록'으로 이름·연락처를 적어요."), li("'프로젝트' → '+ 프로젝트 만들기'에서 고객·촬영 유형·촬영일·납품 예정일을 정해요. 아기 촬영이면 생일을 넣으면 촬영 시 월령이 자동 계산돼요.")),
      h('h3', null, '2. 사진 올리기'),
      h('ol', null, li('프로젝트 화면의 점선 영역에 촬영 원본을 한꺼번에 끌어다 놓아요. (JPG·PNG 등 이미지, 한 장 300MB까지)'), li('올리는 동안 창을 닫지 마세요. 사진이 많으면 몇 분 걸릴 수 있어요.')),
      h('h3', null, '3. 고객에게 셀렉 열고 링크 보내기'),
      h('ol', null, li("오른쪽 '고객에게 셀렉 열기'를 누르면 고객이 사진을 볼 수 있게 돼요. (누르기 전에는 고객에게 '준비 중'으로만 보여요)"), li("'고객 전용 링크'를 복사해 카톡·문자로 보내세요. 앱 설치도 로그인도 필요 없어요."), li("고객이 너무 많이 고르지 않게 하려면 '고객 선택 가능 장수'를 정해 두세요."), li("보내기 전에 '고객 화면 미리보기'로 고객이 보는 모습을 확인할 수 있어요."), li("'안내 문구 복사'를 누르면 인사말과 링크가 함께 복사돼 카톡에 바로 붙여넣을 수 있어요.")),
      h('h3', null, '링크 보안 (구글 드라이브 링크 공유와 비슷해요)'),
      h('ul', null, li('링크 주소는 추측할 수 없는 긴 무작위 문자예요. 링크를 아는 사람만 열 수 있고, 검색엔진에도 나오지 않아요.'), li("'비밀번호'를 정하면 링크가 다른 사람에게 전달돼도 비밀번호 없이는 사진을 볼 수 없어요. 고객 전화번호 뒷자리처럼 고객이 기억하기 쉬운 숫자를 쓰고, 링크와 따로 보내세요."), li("'링크 사용 기한'이 지나면 자동으로 막혀요. 새 프로젝트는 60일로 정해져 있고 언제든 바꿀 수 있어요."), li("링크가 잘못 전달됐다면 '링크 재발급'을 누르세요. 이전 링크는 바로 막혀요."), li("고객이 링크를 언제, 몇 번 열었는지 링크 카드와 대시보드 '최근 활동'에서 볼 수 있어요.")),
      h('h3', null, '4. 고객 선택 받기'),
      h('ul', null, li('고객은 ♥로 즐겨찾기, ✓로 보정할 사진을 고르고, 사진을 눌러 크게 보며 사진별 보정 요청을 적어요.'), li("'셀렉 제출하기'를 누르면 상태가 '보정 작업 중'으로 바뀌고 대시보드 '최근 활동'에 알림이 떠요. 제출 뒤에는 고객이 바꿀 수 없어요.")),
      h('h3', null, '5. 보정하고 보정본 올리기'),
      h('ul', null, li("프로젝트 화면에서 '선택됨' 필터로 고객이 고른 사진만 모아 볼 수 있어요."), li('사진을 누르면 고객의 보정 요청이 작업 항목으로 보여요. 끝내면 체크하세요.'), li("보정본은 사진마다 올려도 되고, '보정본 일괄 업로드'로 한 번에 올려도 돼요. 이때 파일명이 원본과 같아야 짝이 맞아요. 예: 원본 IMG_001.jpg → 보정본 IMG_001.jpg 또는 IMG_001_edit.jpg"), li('다시 올리면 v2, v3으로 버전이 쌓여요. 고객에게는 가장 최신 버전이 보여요.')),
      h('h3', null, '6. 납품하기'),
      h('ul', null, li("모든 선택 사진에 보정본이 올라가면 '최종 검수로 이동' 버튼이 나타나요. 확인 후 '납품 완료 처리'를 누르면 고객이 같은 링크에서 보정본을 내려받아요."), li("원본도 주려면 '납품 시 원본 다운로드 허용'을 켜세요. 기본은 꺼져 있어요."), li("납품 뒤 고객이 '수정 요청'을 보내면 상태가 자동으로 '수정 요청'이 돼요. 처리하고 다시 납품 완료로 바꾸면 돼요."))),
    h('div', { class: 'card guide' }, h('h2', null, '자주 묻는 질문'),
      h('details', null, h('summary', null, '고객이 링크를 못 열어요'), h('p', null, "프로젝트의 '링크 공개'가 켜져 있는지, 링크를 새로 발급(재발급)하지 않았는지 확인하세요. 재발급하면 이전 링크는 바로 막혀요.")),
      h('details', null, h('summary', null, '고객이 실수로 제출했어요'), h('p', null, "상태 칸에서 '고객 셀렉 진행'으로 되돌리면 고객이 다시 고를 수 있어요. 이미 보정 요청으로 바뀐 내용은 사진을 눌러 확인하세요.")),
      h('details', null, h('summary', null, '사진을 잘못 올렸어요'), h('p', null, "사진을 눌러 '사진 삭제'를 하면 보정본까지 함께 지워져요.")),
      h('details', null, h('summary', null, '링크는 어디서 열려요?'), h('p', null, '링크를 받은 사람은 휴대폰·PC 어디서든 열 수 있어요. 단, 이 프로그램이 인터넷에 올라가 있어야 해요. 내 컴퓨터에서만 켜 둔 경우에는 같은 컴퓨터에서만 열려요.')),
      h('details', null, h('summary', null, '사진은 언제까지 보관되나요?'), h('p', null, "프로젝트 정보의 '사진 보관 만료일'을 정해 두고, 설정의 '만료된 사진 삭제'를 누르면 지난 프로젝트의 사진 파일이 지워져요. 자동으로 지워지지는 않아요.")),
      h('details', null, h('summary', null, '사진 편집도 되나요?'), h('p', null, '아니요. 보정은 쓰시던 프로그램에서 하고, 이곳은 고객 응대·셀렉·보정 요청 정리·납품을 맡아요.'))));
}
function nextBanner(p, selected, openReqs) {
  const info = {
    '촬영 완료': ['① 사진을 올려 주세요', '아래 사진 영역에 촬영 원본을 끌어다 놓으면 돼요. 이미지 파일(JPG·PNG 등)만 올라가요.'],
    '원본 업로드': ['② 사진이 준비되면 고객에게 셀렉을 열어 주세요', "오른쪽 '고객에게 셀렉 열기' 버튼을 누르면 고객이 사진을 볼 수 있어요."],
    '고객 셀렉 진행': ['③ 고객에게 링크를 보내 주세요', "오른쪽 '고객 전용 링크'를 복사해 카톡·문자로 보내세요. 고객이 제출하면 대시보드 '최근 활동'에 알려 드려요."],
    '보정 작업 중': [`④ 고객이 고른 ${selected}장을 보정해 주세요`, "보정은 쓰시던 프로그램에서 하고, 사진을 눌러 보정본을 올리거나 '보정본 일괄 업로드'를 쓰세요."],
    '수정 요청': [`⑤ 수정 요청 ${openReqs}건을 처리해 주세요`, '사진을 눌러 요청을 확인하고, 수정한 보정본을 올린 뒤 요청에 체크하세요.'],
    '최종 검수': ['⑥ 마지막으로 확인하고 납품해 주세요', "문제가 없으면 오른쪽 '납품 완료 처리'를 누르세요. 고객이 바로 내려받을 수 있어요."],
    '납품 완료': ['✓ 납품이 끝났어요', '고객은 같은 링크에서 보정본을 받을 수 있어요. 수정 요청이 오면 상태가 자동으로 바뀌어요.'],
  }[p.status];
  return h('div', { class: 'next' + (p.status === '납품 완료' ? ' fin' : '') }, h('div', { class: 't' }, h('b', null, info[0]), h('div', { class: 'muted' }, info[1])));
}

/* ───────── 설정 ───────── */
function settingsView() {
  const A = D();
  const expired = A.projects.filter(p => p.retainUntil && p.retainUntil < todayStr() && p.photos.length);
  const patch = async body => { try { ME = await api('/api/me', { method: 'PATCH', body }); toast('저장했어요'); return true; } catch (e) { toast(e.message); return false; } };
  return shell('settings', h('h1', null, '설정'),
    h('div', { class: 'card' }, h('h2', null, '스튜디오'),
      h('label', { class: 'field' }, h('span', null, '스튜디오 이름'), h('input', { value: ME.studio, onchange: async e => { if (await patch({ studio: e.target.value })) render(); } })),
      h('label', { class: 'field' }, h('span', null, '공개 주소 (고객 링크의 앞부분)'), h('input', { value: ME.publicUrl, placeholder: 'https://studio.example.com', onchange: e => patch({ publicUrl: e.target.value }) })),
      h('p', { class: 'muted' }, ME.email)),
    h('div', { class: 'card' }, h('h2', null, '저장공간 · 보관 정책'),
      h('p', { class: 'muted' }, `서버에 저장된 사진 ${fmtSize(A.usage)}`),
      h('p', null, `보관 만료일이 지난 프로젝트: ${expired.length}건`),
      h('button', { class: 'danger', disabled: !expired.length, onclick: () => {
        if (!confirm(`만료된 ${expired.length}개 프로젝트의 사진 파일을 모두 삭제할까요? 되돌릴 수 없어요.`)) return;
        expired.forEach(p => { p.photos.forEach(deletePhotoFiles); p.photos = []; p.history.push(hist('보관 기간 만료로 사진 삭제')); }); save(); render();
      } }, '만료된 사진 삭제')),
    h('div', { class: 'card' }, h('h2', null, '데이터'), h('div', { class: 'chips' },
      h('button', { onclick: addSample }, '샘플 데이터 넣기'),
      h('button', { class: 'danger', onclick: () => {
        if (!confirm('이 계정의 고객·프로젝트·사진을 모두 삭제할까요?')) return;
        A.projects.forEach(p => p.photos.forEach(deletePhotoFiles)); A.customers = []; A.projects = []; save(); render();
      } }, '내 데이터 모두 삭제'))));
}

/* ───────── 샘플 데이터 ───────── */
async function addSample() {
  const A = D(); toast('샘플을 만드는 중…');
  const colors = [['#e8dccb', '#c9b49a'], ['#d7d3c4', '#9fa58e'], ['#efe6da', '#d2bfa8'], ['#cfc6bb', '#8f8579'], ['#e6ddd3', '#b9a48f'], ['#dcd8cc', '#a9ad9b'], ['#f1e9de', '#cbb59c'], ['#d9d0c6', '#9b8f82']]; // 자연광·필름 톤
  const c = { id: uid(), name: '이서윤 (샘플)', phone: '010-0000-0000', email: '', tier: '신규', memo: '샘플 고객', logs: [{ at: Date.now(), text: '웨딩 스냅 상담 — 자연광, 꾸밈없는 분위기 희망' }], created: Date.now() };
  const p = { id: uid(), customerId: c.id, title: '서윤·도현 웨딩 스냅 (샘플)', type: '웨딩 스냅', subject: '서윤 · 도현', birth: '', shootDate: todayStr(), dueDate: addDays(todayStr(), 10), assignee: '원장', retainUntil: addDays(todayStr(), 120), memo: '자연광 야외 + 실내 1컷, 드레스 2벌', status: '고객 셀렉 진행', token: newToken(), linkOn: true, allowOriginal: false, maxSelect: 0, photos: [], history: [hist('샘플 프로젝트 생성')], created: Date.now() };
  for (let i = 0; i < colors.length; i++) {
    const cv = document.createElement('canvas'); cv.width = 1600; cv.height = 1067; const g = cv.getContext('2d');
    const gr = g.createLinearGradient(0, 0, 1600, 1067); gr.addColorStop(0, colors[i][0]); gr.addColorStop(1, colors[i][1]);
    g.fillStyle = gr; g.fillRect(0, 0, 1600, 1067); g.fillStyle = 'rgba(255,255,255,.85)'; g.font = '300px Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(i + 1), 800, 500);
    g.font = '60px sans-serif'; g.fillText('SAMPLE', 800, 820);
    const blob = await new Promise(r => cv.toBlob(r, 'image/jpeg', 0.9));
    blob.name = `IMG_${String(i + 1).padStart(3, '0')}.jpg`;
    const s = await storeImage(new File([blob], blob.name, { type: 'image/jpeg' }));
    p.photos.push({ id: uid(), ...s, fav: false, sel: false, note: '', reqs: [], finals: [] });
  }
  A.customers.push(c); A.projects.push(p); save();
  location.hash = '#/p/' + p.id; render();
}

/* ───────── 고객 전용 갤러리 (서버 API, 링크 토큰으로만 접근) ───────── */
async function galleryView(token) {
  let g;
  try { g = await api('/api/g/' + token); } catch (e) {
    const [t, d] = e.status === 410 ? ['링크 사용 기한이 지났어요', '사진이 더 필요하시면 스튜디오에 문의해 주세요.'] : e.status === 429 ? ['잠시 후 다시 열어 주세요', e.message] : ['열 수 없는 링크예요', '주소가 바뀌었거나 스튜디오에서 비공개로 바꿨어요. 스튜디오에 문의해 주세요.'];
    return h('main', { class: 'notice', id: 'main' }, h('h1', null, t), h('p', { class: 'muted' }, d));
  }
  if (g.locked) {
    document.title = g.studio;
    const err = h('p', { class: 'muted', role: 'alert' });
    const input = h('input', { inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: 8, 'aria-label': '비밀번호', placeholder: '숫자 비밀번호', style: 'text-align:center;letter-spacing:.4em;font-size:1.2rem' });
    const form = h('form', { class: 'pin' }, input, h('button', { class: 'primary', type: 'submit' }, '사진 보기'), err);
    form.addEventListener('submit', async ev => {
      ev.preventDefault();
      try { await api(`/api/g/${token}/unlock`, { method: 'POST', body: { pin: input.value.trim() } }); render(); }
      catch (ex) { err.textContent = ex.message; input.select(); }
    });
    setTimeout(() => input.focus(), 50);
    return h('main', { class: 'cust', id: 'main' }, h('header', null, h('span', { class: 'wordmark' }, g.studio), h('h1', null, '비공개 갤러리'),
      h('p', { class: 'muted' }, '스튜디오에서 받은 비밀번호를 입력해 주세요.')), form);
  }
  fileUrl = (fid, thumb, dl) => `/api/g/${token}/file/${fid}?` + (thumb ? 'thumb=1&' : '') + (dl ? 'dl=' + encodeURIComponent(dl) : '');
  const p = g.project, step = STEP_OF[p.status];
  const post = (path, body) => api(`/api/g/${token}/${path}`, { method: 'POST', body: body || {} });
  document.title = `${p.title} · ${g.studio}`;
  const head = h('header', null, h('span', { class: 'wordmark' }, g.studio), h('p', { class: 'eyebrow' }, p.type || 'Photography'), h('h1', null, p.title),
    h('ol', { class: 'steps', 'aria-label': '진행 단계' }, STEPS.map((s, i) => h('li', { class: i < step ? 'past' : i === step ? 'now' : '', 'aria-current': i === step ? 'step' : null }, s))),
    g.expires && h('p', { class: 'muted', style: 'margin-top:.8rem;font-size:.8rem' }, `이 링크는 ${fmtDate(g.expires)}까지 열 수 있어요`));
  const main = h('main', { class: 'cust', id: 'main' }, head);

  if (p.status === '고객 셀렉 진행') {
    const max = +p.maxSelect || 0; let filter = 'all'; const refreshers = [];
    const count = h('strong'), submit = h('button', { class: 'primary' }, '셀렉 제출하기');
    const upd = () => {
      const n = p.photos.filter(x => x.sel).length;
      count.textContent = `선택 ${n}장${max ? ` / 최대 ${max}장` : ''}`; submit.disabled = n === 0; refreshers.forEach(fn => fn());
    };
    const toggle = async (ph, key) => {
      if (key === 'sel' && !ph.sel && max && p.photos.filter(x => x.sel).length >= max) return toast(`최대 ${max}장까지 선택할 수 있어요`);
      ph[key] = !ph[key]; upd();
      try { await post('photo/' + ph.id, { [key]: ph[key] }); } catch (e) { ph[key] = !ph[key]; upd(); toast(e.message); }
    };
    const saveNote = (ph, text) => { ph.note = text; post('photo/' + ph.id, { note: text }).catch(e => toast(e.message)); };
    const grid = h('div', { class: 'photos' });
    const chips = h('div', { class: 'chips' });
    const drawGrid = () => {
      refreshers.length = 0;
      const shown = p.photos.filter(x => filter === 'all' || x[filter]);
      grid.replaceChildren(...shown.map(ph => {
        const favB = h('button', { 'aria-label': `${ph.name} 즐겨찾기`, onclick: () => toggle(ph, 'fav') }, '♥');
        const selB = h('button', { 'aria-label': `${ph.name} 보정 대상으로 선택`, onclick: () => toggle(ph, 'sel') }, '✓');
        const tile = h('div', { class: 'tile' }, h('button', { class: 'open', 'aria-label': `${ph.name} 크게 보기`, onclick: () => lightbox(shown, shown.indexOf(ph), (it, side, redo) => customerPanel(it, side, redo, toggle, saveNote), upd) }, lazyImg(ph.fid, ph.name)), h('span', { class: 'no' }, p.photos.indexOf(ph) + 1), h('div', { class: 'acts' }, favB, selB));
        const r = () => { favB.setAttribute('aria-pressed', ph.fav); selB.setAttribute('aria-pressed', ph.sel); tile.classList.toggle('on', ph.sel); };
        refreshers.push(r); r(); return tile;
      }));
      if (!shown.length) grid.append(h('p', { class: 'empty' }, '해당하는 사진이 없어요'));
    };
    chips.append(...[['all', '전체'], ['sel', '선택'], ['fav', '즐겨찾기']].map(([k, t]) => h('button', { class: 'small', 'aria-pressed': String(filter === k), onclick: e => { filter = k; chips.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b === e.currentTarget))); drawGrid(); upd(); } }, t)));
    submit.addEventListener('click', async () => {
      const n = p.photos.filter(x => x.sel).length;
      if (!confirm(`선택한 ${n}장을 스튜디오에 보낼까요?\n보낸 뒤에는 선택을 바꿀 수 없어요.`)) return;
      try { await post('submit'); render(); } catch (e) { toast(e.message); }
    });
    put(main, h('p', { class: 'lead' }, '마음에 드는 사진에 ♥(즐겨찾기), 보정을 원하는 사진에 ✓를 눌러 주세요. 사진을 눌러 크게 보면 보정 요청도 남길 수 있어요.'), chips, grid, h('div', { class: 'dock' }, count, submit));
    drawGrid(); upd();
  } else if (p.status === '납품 완료') {
    const finals = p.photos.filter(x => x.finals.length).map(x => { const f = x.finals[x.finals.length - 1]; return { ...x, fid: f.fid, name: f.name, orig: x }; });
    const deliveredPanel = (it, side) => {
      const ta = h('textarea', { rows: 4, placeholder: '수정이 필요한 부분을 적어 주세요', 'aria-label': '수정 요청 내용' });
      put(side, h('h4', null, it.name), h('div', { class: 'row' }, h('button', { onclick: () => download(it.fid, it.name) }, '다운로드'), p.allowOriginal && h('button', { onclick: () => download(it.orig.fid, it.orig.name) }, '원본 다운로드')),
        h('h4', null, '수정 요청'), ta, h('button', { class: 'primary', style: 'margin-top:.5rem', onclick: async () => {
          if (!ta.value.trim()) return toast('요청 내용을 입력해 주세요');
          try { await post('request', { pid: it.orig.id, text: ta.value.trim() }); } catch (e) { return toast(e.message); }
          document.querySelector('dialog.lb')?.close(); toast('수정 요청을 보냈어요'); render();
        } }, '수정 요청 보내기'));
    };
    put(main, h('p', { class: 'lead' }, '최종 보정본이 도착했어요. 마음에 들지 않는 사진은 수정 요청을 남길 수 있어요.'),
      h('div', { class: 'chips', style: 'justify-content:center' }, h('button', { class: 'primary', disabled: !finals.length, onclick: async () => { for (const x of finals) { download(x.fid, x.name); await new Promise(r => setTimeout(r, 400)); } } }, `전체 다운로드 (${finals.length}장)`)),
      finals.length ? h('div', { class: 'photos' }, finals.map((x, i) => h('div', { class: 'tile' }, h('button', { class: 'open', 'aria-label': `${x.name} 크게 보기`, onclick: () => lightbox(finals, i, (it, side) => deliveredPanel(it, side), null) }, lazyImg(x.fid, x.name))))) : h('p', { class: 'empty' }, '보정본이 아직 없어요'));
  } else if (step === 0) {
    put(main, h('div', { class: 'notice', style: 'margin:6vh auto' }, h('h2', null, '사진을 준비하고 있어요'), h('p', { class: 'muted' }, '준비가 끝나면 이 링크에서 사진을 고르실 수 있어요. 잠시만 기다려 주세요.')));
  } else {
    const mine = p.photos.filter(x => x.sel); const reqs = p.photos.flatMap(x => x.reqs.filter(r => r.by === 'customer').map(r => ({ ...r, name: x.name })));
    const msg = { '보정 작업 중': '선택해 주신 사진을 보정하고 있어요.', '수정 요청': '수정 요청을 확인하고 작업 중이에요.', '최종 검수': '보정이 끝나 최종 검수 중이에요. 곧 전달드릴게요.' }[p.status];
    put(main, h('div', { class: 'card', style: 'text-align:center' }, h('h2', null, msg), h('p', { class: 'muted' }, `선택한 사진 ${mine.length}장`)),
      mine.length > 0 && h('div', { class: 'photos' }, mine.map(ph => h('div', { class: 'tile' }, lazyImg(ph.fid, ph.name)))),
      reqs.length > 0 && h('div', { class: 'card', style: 'margin-top:1rem' }, h('h2', null, '보낸 요청'), h('ul', { class: 'list' }, reqs.map(r => h('li', null, h('span', { class: 'grow' }, `${r.name}: ${r.text}`), h('span', { class: 'badge ' + (r.done ? 'st6' : 'st2') }, r.done ? '완료' : '처리 중'))))));
  }
  put(main, h('footer', { class: 'cust-foot' }, h('span', { class: 'wordmark' }, g.studio), 'Wedding & Profile Photography'));
  return main;
}
function customerPanel(ph, side, redo, toggle, saveNote) {
  const ta = h('textarea', { rows: 5, placeholder: '예: 피부 톤을 밝게, 배경 정리해 주세요', 'aria-label': '보정 요청 메모', value: ph.note, onchange: e => saveNote(ph, e.target.value) });
  const favB = h('button', { 'aria-pressed': String(ph.fav), onclick: () => { toggle(ph, 'fav'); redo(); } }, '♥ 즐겨찾기');
  const selB = h('button', { 'aria-pressed': String(ph.sel), onclick: () => { toggle(ph, 'sel'); redo(); } }, '✓ 보정 대상');
  put(side, h('div', { class: 'row' }, favB, selB), h('h4', null, '이 사진의 보정 요청'), ta, h('p', { class: 'muted' }, '보정 대상으로 선택한 사진에만 요청이 전달돼요.'));
}

/* ───────── 라우터 ───────── */
function view(node) { document.getElementById('app').replaceChildren(node); }
/** fresh=true: 서버에서 최신 데이터를 다시 불러옴 (화면 이동·창 복귀 시) */
async function render(fresh) {
  const [a, b] = location.hash.replace(/^#\/?/, '').split('/');
  const y = window.scrollY;
  document.body.dataset.mode = a === 'g' ? 'gallery' : '';
  if (a === 'g') { view(await galleryView(b)); window.scrollTo(0, y); return; }
  fileUrl = adminFileUrl;
  document.title = '포토스튜디오 운영관리';
  if (!ME) return view(await authView());
  if (fresh) {
    await saving;
    try { await loadAll(); } catch (e) { if (e.status === 401) { ME = null; return view(await authView()); } toast('서버에 연결할 수 없어요'); }
  }
  const routes = { '': dashboard, customers: customersView, projects: projectsView, settings: settingsView, guide: guideView, c: () => customerView(b), p: () => projectView(b) };
  view(await (routes[a] || dashboard)());
  window.scrollTo(0, y);
}
window.addEventListener('hashchange', () => { window.scrollTo(0, 0); render(true); });
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && ME && !location.hash.startsWith('#/g/') && !document.querySelector('dialog[open]')) render(true);
});
boot().then(() => render());
