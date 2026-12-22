// 운영자 화면: 로그인, 숙소 관리(등록·수정·숨김·삭제), 실측 입력과 E등급 추천, 대기 신청·송객 기록
import { PURPOSES, REGIONS, STATUSES, CARRIERS, DEFAULT_PLACES, SIGNAL, E_GRADES, P_GRADES } from './data.js';
import { esc, recommendEGrade, isHttpsUrl, makeBookingCode, slugify, toCsv, priceText } from './logic.js';
import * as store from './store.js';

const main = document.getElementById('main');
let tab = 'stays';

async function boot() {
  const admin = await store.getAdmin();
  if (!admin) return renderLogin();
  if (admin.notAdmin) {
    main.innerHTML = `<section class="panel glass"><h2>운영자 권한이 없습니다</h2><p>${esc(admin.email)} 계정은 운영자로 등록되지 않았습니다.</p>
      <button class="btn btn-ghost" id="out">로그아웃</button></section>`;
    document.getElementById('out').onclick = async () => (await store.signOut(), boot());
    return;
  }
  renderShell(admin);
}

function renderLogin() {
  main.innerHTML = `
    <section class="panel glass" style="max-width:420px;margin:0 auto 14px">
      <h2>운영자 로그인</h2>
      ${
        store.isLocal
          ? `<p class="banner">로컬 모드입니다. Supabase를 연결하지 않아 이 브라우저에만 저장되며, 비밀번호 확인 없이 들어갑니다. 배포 전에 반드시 Supabase를 연결해 주세요.</p>
             <button class="btn btn-primary btn-block" id="local-in">로컬 모드로 들어가기</button>`
          : `<form id="login" class="form">
              <label>이메일<input name="email" type="email" autocomplete="username" required /></label>
              <label>비밀번호<input name="pw" type="password" autocomplete="current-password" required /></label>
              <p class="error" id="lerr" role="alert"></p>
              <button class="btn btn-primary btn-block">로그인</button>
            </form>`
      }
    </section>`;
  document.getElementById('local-in')?.addEventListener('click', async () => (await store.signIn(), boot()));
  document.getElementById('login')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target;
    try {
      await store.signIn(f.elements.email.value.trim(), f.elements.pw.value);
      boot();
    } catch (ex) {
      document.getElementById('lerr').textContent = ex.message;
    }
  });
}

function renderShell(admin) {
  main.innerHTML = `
    <section class="panel glass">
      <div class="admin-bar">
        <strong>${esc(admin.email)}</strong>
        <button class="btn btn-ghost btn-sm" id="out">로그아웃</button>
      </div>
      ${store.isLocal ? '<p class="banner" style="margin:10px 0 0">로컬 모드: 이 브라우저에만 저장됩니다.</p>' : ''}
    </section>
    <div class="tabs" role="tablist">
      ${[['stays', '숙소'], ['wait', '대기 신청'], ['ref', '송객 기록']]
        .map(([k, l]) => `<button class="btn btn-ghost btn-sm" role="tab" data-tab="${k}" aria-selected="${tab === k}">${l}</button>`)
        .join('')}
    </div>
    <div id="pane"></div>`;
  document.getElementById('out').onclick = async () => (await store.signOut(), boot());
  main.querySelectorAll('[data-tab]').forEach((b) =>
    b.addEventListener('click', () => {
      tab = b.dataset.tab;
      main.querySelectorAll('[data-tab]').forEach((x) => x.setAttribute('aria-selected', String(x === b)));
      drawTab();
    }),
  );
  drawTab();
}

function drawTab() {
  const pane = document.getElementById('pane');
  pane.innerHTML = '<p class="muted">불러오는 중…</p>';
  const fn = { stays: drawStays, wait: drawWaitlist, ref: drawReferrals }[tab];
  fn(pane).catch((e) => {
    console.error(e);
    pane.innerHTML = `<p class="error">불러오지 못했습니다: ${esc(e.message)}</p>`;
  });
}

// ---------- 숙소 목록 ----------
async function drawStays(pane) {
  const stays = await store.listStays({ includeHidden: true });
  pane.innerHTML = `
    <section class="panel glass">
      <div class="admin-bar"><h2>숙소 ${stays.length}곳</h2>
        <div class="row-actions">
          ${store.isLocal ? '<button class="btn btn-ghost btn-sm" id="reset">예시 데이터로 되돌리기</button>' : ''}
          <button class="btn btn-primary btn-sm" id="new">새 숙소 등록</button>
        </div>
      </div>
      <div class="table-wrap"><table class="admin-table">
        <thead><tr><th>이름</th><th>상태</th><th>등급</th><th>공개</th><th></th></tr></thead>
        <tbody>
          ${stays
            .map(
              (s) => `<tr>
              <td><strong>${esc(s.name)}</strong><br /><span class="muted">${esc(s.region)} ${esc(s.area || '')} · ${esc(priceText(s))}</span></td>
              <td>${esc(s.status)}</td>
              <td>${esc(s.eGrade)} / ${esc(s.pGrade)}</td>
              <td>${s.hidden ? '숨김' : '공개'}</td>
              <td><div class="row-actions">
                <button class="btn btn-ghost btn-sm" data-edit="${esc(s.id)}">수정</button>
                <button class="btn btn-ghost btn-sm" data-hide="${esc(s.id)}">${s.hidden ? '공개' : '숨김'}</button>
                <button class="btn btn-danger btn-sm" data-del="${esc(s.id)}">삭제</button>
              </div></td></tr>`,
            )
            .join('')}
        </tbody>
      </table></div>
    </section>`;
  const byId = (id) => stays.find((s) => s.id === id);
  pane.querySelector('#new').onclick = () => drawEditor(pane, null);
  pane.querySelector('#reset')?.addEventListener('click', () => {
    if (confirm('숙소 데이터를 처음 예시 6곳으로 되돌릴까요? 직접 등록·수정한 숙소는 사라집니다.')) {
      store.resetLocalData();
      drawTab();
    }
  });
  pane.querySelectorAll('[data-edit]').forEach((b) => (b.onclick = () => drawEditor(pane, byId(b.dataset.edit))));
  pane.querySelectorAll('[data-hide]').forEach(
    (b) =>
      (b.onclick = async () => {
        const s = byId(b.dataset.hide);
        await store.saveStay({ ...s, hidden: !s.hidden });
        drawTab();
      }),
  );
  pane.querySelectorAll('[data-del]').forEach(
    (b) =>
      (b.onclick = async () => {
        const s = byId(b.dataset.del);
        if (!confirm(`'${s.name}'을(를) 삭제할까요? 실측값도 함께 지워지고 되돌릴 수 없습니다.`)) return;
        await store.deleteStay(s.id);
        drawTab();
      }),
  );
}

// ---------- 숙소 등록·수정 ----------
function blankStay() {
  return {
    id: '', slug: '', name: '', status: '협업 전', hidden: false, region: '강원', area: '', lat: '', lng: '',
    priceMin: '', priceMax: '', purposes: [], hasWifi: true, wifiCanOff: false, hasTv: true, pGrade: 'P0', eGrade: '측정 전',
    detoxKit: false, summary: '', packageItems: [], directions: '', emergency: '', goodFor: [], notFor: [],
    bookingUrl: '', contact: '', bookingCode: makeBookingCode(), measuredAt: '', measurements: [],
  };
}

function drawEditor(pane, stay) {
  const s = stay ? structuredClone(stay) : blankStay();
  const places = [...new Set([...(s.measurements.length ? [] : DEFAULT_PLACES), ...s.measurements.map((m) => m.place)])];
  const lines = (arr) => esc((arr || []).join('\n'));
  const sel = (name, options, value) =>
    `<select name="${name}">${options.map((o) => `<option value="${esc(o)}" ${o === value ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>`;
  const mrow = (place) => `
    <tr data-place-row>
      <td><input name="place" value="${esc(place)}" aria-label="장소" /></td>
      ${CARRIERS.map((c) => {
        const m = s.measurements.find((x) => x.place === place && x.carrier === c) || {};
        return `<td><select data-c="${esc(c)}" data-k="status" aria-label="${esc(c)} 상태">
            <option value="">미측정</option>
            ${Object.entries(SIGNAL).map(([k, v]) => `<option value="${k}" ${m.status === k ? 'selected' : ''}>${v}</option>`).join('')}
          </select>
          <input class="mbps-in" data-c="${esc(c)}" data-k="mbps" type="number" step="0.1" min="0" placeholder="Mbps" value="${m.mbps ?? ''}" aria-label="${esc(c)} 속도" /></td>`;
      }).join('')}
      <td><button type="button" class="btn btn-ghost btn-sm" data-rm>빼기</button></td>
    </tr>`;

  pane.innerHTML = `
    <form id="edit" class="panel glass form" novalidate>
      <div class="admin-bar"><h2>${stay ? '숙소 수정' : '새 숙소 등록'}</h2><button type="button" class="btn btn-ghost btn-sm" id="cancel">목록으로</button></div>
      <div class="form-grid">
        <label>이름<input name="name" required value="${esc(s.name)}" /></label>
        <label>상태${sel('status', STATUSES, s.status)}</label>
        <label>권역${sel('region', REGIONS, s.region)}</label>
        <label>시·군<input name="area" value="${esc(s.area)}" placeholder="예: 홍천군" /></label>
        <label>위도<input name="lat" type="number" step="any" value="${esc(s.lat)}" placeholder="37.70" /></label>
        <label>경도<input name="lng" type="number" step="any" value="${esc(s.lng)}" placeholder="128.10" /></label>
        <label>1박 최저가(원)<input name="priceMin" type="number" min="0" step="1000" value="${esc(s.priceMin)}" /></label>
        <label>1박 최고가(원)<input name="priceMax" type="number" min="0" step="1000" value="${esc(s.priceMax)}" /></label>
        <fieldset class="full"><legend>목적</legend><div class="chips">
          ${PURPOSES.map((p) => `<label class="opt"><input type="checkbox" name="purposes" value="${p.id}" ${s.purposes.includes(p.id) ? 'checked' : ''}/> ${esc(p.label)}</label>`).join('')}
        </div></fieldset>
        <label class="full">한 줄 소개<textarea name="summary" maxlength="200">${esc(s.summary)}</textarea></label>
      </div>

      <h3>통신 환경</h3>
      <div class="form-grid">
        <label class="opt"><input type="checkbox" name="hasWifi" ${s.hasWifi ? 'checked' : ''}/> Wi-Fi 있음</label>
        <label class="opt"><input type="checkbox" name="wifiCanOff" ${s.wifiCanOff ? 'checked' : ''}/> Wi-Fi를 끌 수 있음</label>
        <label class="opt"><input type="checkbox" name="hasTv" ${s.hasTv ? 'checked' : ''}/> TV 있음</label>
        <label>측정일<input name="measuredAt" type="date" value="${esc(s.measuredAt)}" /></label>
      </div>
      <p class="hint">장소별로 통신 3사의 통화 가능 여부와 내려받기 속도(Mbps)를 적어 주세요. E등급 추천은 '객실' 행을 기준으로 합니다.</p>
      <div class="table-wrap"><table class="measure-grid">
        <thead><tr><th>장소</th>${CARRIERS.map((c) => `<th>${c}</th>`).join('')}<th></th></tr></thead>
        <tbody id="mbody">${places.map(mrow).join('')}</tbody>
      </table></div>
      <button type="button" class="btn btn-ghost btn-sm" id="add-place">장소 추가</button>

      <div class="rec-box" aria-live="polite">
        <span>추천 E등급: <strong id="rec"></strong> <span class="muted" id="rec-why"></span></span>
        <label style="display:flex;align-items:center;gap:6px">적용할 E등급 ${sel('eGrade', Object.keys(E_GRADES), s.eGrade)}</label>
        <button type="button" class="btn btn-ghost btn-sm" id="use-rec">추천값 적용</button>
      </div>

      <h3>프로그램·안내</h3>
      <div class="form-grid">
        <label>P등급${sel('pGrade', Object.keys(P_GRADES), s.pGrade)}</label>
        <label class="opt"><input type="checkbox" name="detoxKit" ${s.detoxKit ? 'checked' : ''}/> 디톡스 키트 있음</label>
        <label class="full">디톡스 구성(한 줄에 하나)<textarea name="packageItems">${lines(s.packageItems)}</textarea></label>
        <label class="full">가는 길<textarea name="directions">${esc(s.directions)}</textarea></label>
        <label class="full">비상 연락·신호 되는 곳<textarea name="emergency">${esc(s.emergency)}</textarea></label>
        <label>이런 분께(한 줄에 하나)<textarea name="goodFor">${lines(s.goodFor)}</textarea></label>
        <label>안 맞는 분(한 줄에 하나)<textarea name="notFor">${lines(s.notFor)}</textarea></label>
      </div>
      <p class="hint">치유·효능·안전을 보장하는 표현은 쓰지 마세요.</p>

      <h3>예약 연결</h3>
      <div class="form-grid">
        <label class="full">숙소 예약 페이지(https만)<input name="bookingUrl" type="url" value="${esc(s.bookingUrl)}" placeholder="https://" /></label>
        <label>연락처<input name="contact" value="${esc(s.contact)}" /></label>
        <label>예약 코드<input name="bookingCode" value="${esc(s.bookingCode)}" required /></label>
        <label class="opt"><input type="checkbox" name="hidden" ${s.hidden ? 'checked' : ''}/> 숨김(고객 화면에 안 보임)</label>
      </div>

      <p class="error" id="eerr" role="alert"></p>
      <div class="sticky-actions"><button class="btn btn-primary" type="submit">저장</button><button type="button" class="btn btn-ghost" id="cancel2">취소</button></div>
    </form>`;

  const f = pane.querySelector('#edit');
  const back = () => drawTab();
  f.querySelector('#cancel').onclick = back;
  f.querySelector('#cancel2').onclick = back;

  const readMeasurements = () => {
    const out = [];
    f.querySelectorAll('[data-place-row]').forEach((tr) => {
      const place = tr.querySelector('input[name=place]').value.trim();
      if (!place) return;
      for (const c of CARRIERS) {
        const status = tr.querySelector(`select[data-c="${c}"]`).value;
        if (!status) continue;
        const raw = tr.querySelector(`input[data-c="${c}"]`).value;
        out.push({ place, carrier: c, status, mbps: status === 'none' ? 0 : raw === '' ? null : Number(raw) });
      }
    });
    return out;
  };
  const refreshRec = () => {
    const r = recommendEGrade({ hasWifi: f.elements.hasWifi.checked, wifiCanOff: f.elements.wifiCanOff.checked, hasTv: f.elements.hasTv.checked, measurements: readMeasurements() });
    f.querySelector('#rec').textContent = r.grade;
    f.querySelector('#rec-why').textContent = `(${r.reason})`;
    return r;
  };
  const bindRows = () =>
    f.querySelectorAll('[data-rm]').forEach(
      (b) =>
        (b.onclick = () => {
          b.closest('tr').remove();
          refreshRec();
        }),
    );
  bindRows();
  f.querySelector('#add-place').onclick = () => {
    f.querySelector('#mbody').insertAdjacentHTML('beforeend', mrow(''));
    bindRows();
  };
  f.addEventListener('input', refreshRec);
  f.addEventListener('change', refreshRec);
  f.querySelector('#use-rec').onclick = () => (f.elements.eGrade.value = refreshRec().grade);
  refreshRec();

  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const err = f.querySelector('#eerr');
    const num = (v) => (v === '' ? null : Number(v));
    const split = (v) => v.split('\n').map((x) => x.trim()).filter(Boolean);
    const url = f.elements.bookingUrl.value.trim();
    if (!f.elements.name.value.trim()) return (err.textContent = '이름을 적어 주세요.');
    if (url && !isHttpsUrl(url)) return (err.textContent = '예약 페이지는 https:// 로 시작하는 주소만 넣을 수 있습니다.');
    const lat = num(f.elements.lat.value);
    const lng = num(f.elements.lng.value);
    if ((lat != null && (lat < 33 || lat > 39)) || (lng != null && (lng < 124 || lng > 132))) {
      return (err.textContent = '위도·경도가 국내 범위를 벗어났습니다. 다시 확인해 주세요.');
    }
    if (!f.elements.bookingCode.value.trim()) return (err.textContent = '예약 코드를 적어 주세요.');
    const measurements = readMeasurements();
    const next = {
      ...s,
      slug: s.slug || slugify(f.elements.name.value),
      name: f.elements.name.value.trim(),
      status: f.elements.status.value,
      region: f.elements.region.value,
      area: f.elements.area.value.trim(),
      lat,
      lng,
      priceMin: num(f.elements.priceMin.value),
      priceMax: num(f.elements.priceMax.value),
      purposes: [...f.querySelectorAll('input[name=purposes]:checked')].map((x) => x.value),
      summary: f.elements.summary.value.trim(),
      hasWifi: f.elements.hasWifi.checked,
      wifiCanOff: f.elements.wifiCanOff.checked,
      hasTv: f.elements.hasTv.checked,
      measuredAt: f.elements.measuredAt.value,
      measurements,
      eGrade: measurements.length ? f.elements.eGrade.value : '측정 전',
      pGrade: f.elements.pGrade.value,
      detoxKit: f.elements.detoxKit.checked,
      packageItems: split(f.elements.packageItems.value),
      directions: f.elements.directions.value.trim(),
      emergency: f.elements.emergency.value.trim(),
      goodFor: split(f.elements.goodFor.value),
      notFor: split(f.elements.notFor.value),
      bookingUrl: url,
      contact: f.elements.contact.value.trim(),
      bookingCode: f.elements.bookingCode.value.trim(),
      hidden: f.elements.hidden.checked,
    };
    const btn = f.querySelector('button[type=submit]');
    btn.disabled = true;
    try {
      await store.saveStay(next);
      back();
    } catch (ex) {
      btn.disabled = false;
      err.textContent = `저장하지 못했습니다: ${ex.message}`;
    }
  });
}

// ---------- 대기 신청 ----------
async function drawWaitlist(pane) {
  const rows = await store.listWaitlist();
  const counts = {};
  rows.forEach((r) => (counts[r.stayName || '미정'] = (counts[r.stayName || '미정'] || 0) + 1));
  const headers = [
    { label: '신청일시', get: (r) => new Date(r.createdAt).toLocaleString('ko-KR') },
    { label: '관심 숙소', get: (r) => r.stayName || '미정' },
    { label: '목적', key: 'purpose' },
    { label: '시기', key: 'period' },
    { label: '인원', key: 'partySize' },
    { label: '연락 방법', get: (r) => (r.contactType === 'phone' ? '휴대폰' : '이메일') },
    { label: '연락처', key: 'contact' },
    { label: '동의', get: (r) => (r.consent ? '동의' : '') },
  ];
  pane.innerHTML = `
    <section class="panel glass">
      <div class="admin-bar"><h2>대기 신청 ${rows.length}건</h2><button class="btn btn-primary btn-sm" id="csv" ${rows.length ? '' : 'disabled'}>CSV 내려받기</button></div>
      <div class="counts">${Object.entries(counts).map(([k, v]) => `<span>${esc(k)} <strong>${v}</strong>건</span>`).join('') || '<span class="muted">아직 신청이 없습니다</span>'}</div>
      <p class="hint">연락처는 개인정보입니다. 보유 기간(1년)이 지나거나 삭제 요청이 오면 지워 주세요.</p>
      <div class="table-wrap"><table class="admin-table">
        <thead><tr>${headers.map((h) => `<th>${h.label}</th>`).join('')}</tr></thead>
        <tbody>${rows.map((r) => `<tr>${headers.map((h) => `<td>${esc(h.get ? h.get(r) : r[h.key])}</td>`).join('')}</tr>`).join('')}</tbody>
      </table></div>
    </section>`;
  pane.querySelector('#csv').onclick = () => download(`대기신청_${new Date().toISOString().slice(0, 10)}.csv`, toCsv(rows, headers));
}

// ---------- 송객 기록 ----------
async function drawReferrals(pane) {
  const rows = await store.listReferrals();
  const counts = {};
  rows.forEach((r) => (counts[r.stayName || '삭제된 숙소'] = (counts[r.stayName || '삭제된 숙소'] || 0) + 1));
  const headers = [
    { label: '일시', get: (r) => new Date(r.createdAt).toLocaleString('ko-KR') },
    { label: '숙소', get: (r) => r.stayName || '삭제된 숙소' },
    { label: '예약 코드', key: 'bookingCode' },
  ];
  pane.innerHTML = `
    <section class="panel glass">
      <div class="admin-bar"><h2>'숙소에서 예약하기' 클릭 ${rows.length}건</h2><button class="btn btn-primary btn-sm" id="csv" ${rows.length ? '' : 'disabled'}>CSV 내려받기</button></div>
      <p class="hint">클릭 수는 송객 시도입니다. 실제 예약 건수는 숙소가 알려 주는 예약 코드 기준으로 정산합니다.</p>
      <div class="counts">${Object.entries(counts).map(([k, v]) => `<span>${esc(k)} <strong>${v}</strong>건</span>`).join('') || '<span class="muted">아직 기록이 없습니다</span>'}</div>
      <div class="table-wrap"><table class="admin-table">
        <thead><tr>${headers.map((h) => `<th>${h.label}</th>`).join('')}</tr></thead>
        <tbody>${rows.map((r) => `<tr>${headers.map((h) => `<td>${esc(h.get ? h.get(r) : r[h.key])}</td>`).join('')}</tr>`).join('')}</tbody>
      </table></div>
    </section>`;
  pane.querySelector('#csv').onclick = () => download(`송객기록_${new Date().toISOString().slice(0, 10)}.csv`, toCsv(rows, headers));
}

function download(name, text) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

boot();
