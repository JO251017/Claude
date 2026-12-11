// 고객 화면: 목록(#/), 상세(#/stay/슬러그), 대기 신청(#/waitlist?stay=슬러그)
import { PURPOSES, REGIONS, CITIES, CARRIERS, SIGNAL, E_GRADES, P_GRADES } from './data.js';
import { esc, estimateMinutes, formatMinutes, priceText, filterAndSort, isMeasured, isHttpsUrl } from './logic.js';
import * as store from './store.js';

const main = document.getElementById('main');
const LS_FROM = 'detox.from.v1';
const LS_FILTER = 'detox.filter.v1';

const purposeLabel = (id) => PURPOSES.find((p) => p.id === id)?.label || id;

// ---------- 출발 위치 ----------
function loadFrom() {
  try {
    const v = JSON.parse(localStorage.getItem(LS_FROM));
    if (v && typeof v.lat === 'number') return v;
  } catch {}
  return { ...CITIES[0], kind: 'city' };
}
let from = loadFrom();
const saveFrom = () => localStorage.setItem(LS_FROM, JSON.stringify(from));

// ---------- 필터 상태 ----------
const defaults = { q: '', purpose: '', maxMin: 0, regions: [], minE: '', price: '', kit: false, measuredOnly: false, sort: 'recommend' };
let opt = { ...defaults };
try {
  opt = { ...defaults, ...JSON.parse(sessionStorage.getItem(LS_FILTER) || '{}') };
} catch {}
const saveOpt = () => sessionStorage.setItem(LS_FILTER, JSON.stringify(opt));

let staysCache = null;
async function stays() {
  if (!staysCache) staysCache = await store.listStays();
  return staysCache;
}

// ---------- 공통 조각 ----------
const badgeE = (g) => `<span class="badge badge-e" data-e="${esc(g)}" title="${esc(E_GRADES[g] || '')}">통신 ${esc(g)}</span>`;
const badgeP = (g) => `<span class="badge badge-p" title="${esc(P_GRADES[g] || '')}">프로그램 ${esc(g)}</span>`;
const exampleTag = (s) => (s.status === '예시' ? '<span class="tag-example">예시</span>' : '');

function travelText(s) {
  const min = estimateMinutes(from, s);
  return min == null ? '' : `${esc(from.name)}에서 ${formatMinutes(min)}`;
}

// ---------- 목록 ----------
async function renderList() {
  const all = await stays();
  main.innerHTML = `
    <section class="panel glass from-panel" aria-label="출발 위치">
      <div class="from-row">
        <label for="from-city">출발</label>
        <select id="from-city">
          ${from.kind === 'geo' ? '<option value="__geo" selected>현재 위치</option>' : ''}
          ${CITIES.map((c) => `<option value="${esc(c.name)}" ${from.kind === 'city' && from.name === c.name ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
        </select>
        <button type="button" class="btn btn-ghost" id="use-geo">현재 위치 사용</button>
      </div>
      <p class="hint" id="geo-msg">이동 시간은 직선거리 기준 추정입니다(도로 보정 1.3배, 평균 시속 70km). 실제 경로와 다를 수 있습니다.</p>
    </section>

    <section class="panel glass" aria-label="검색과 필터">
      <div class="search-row">
        <label class="sr-only" for="q">숙소 검색</label>
        <input id="q" type="search" placeholder="지역, 숙소 이름, 키워드로 찾기" value="${esc(opt.q)}" />
      </div>
      <div class="chips" role="group" aria-label="목적">
        ${PURPOSES.map((p) => `<button type="button" class="chip" data-purpose="${p.id}" aria-pressed="${opt.purpose === p.id}">${esc(p.label)}</button>`).join('')}
      </div>
      <details class="filters" ${hasFilters() ? 'open' : ''}>
        <summary>필터 ${hasFilters() ? '<span class="dot" aria-label="적용 중"></span>' : ''}</summary>
        <div class="filter-grid">
          <fieldset>
            <legend>이동 시간</legend>
            ${[[0, '전체'], [60, '1시간 이내'], [90, '1시간 30분 이내'], [120, '2시간 이내']]
              .map(([v, l]) => `<label class="opt"><input type="radio" name="maxMin" value="${v}" ${Number(opt.maxMin) === v ? 'checked' : ''}/> ${l}</label>`)
              .join('')}
          </fieldset>
          <fieldset>
            <legend>권역</legend>
            ${REGIONS.map((r) => `<label class="opt"><input type="checkbox" name="region" value="${r}" ${opt.regions.includes(r) ? 'checked' : ''}/> ${r}</label>`).join('')}
          </fieldset>
          <fieldset>
            <legend>통신 등급</legend>
            <select name="minE" aria-label="통신 등급">
              ${[['', '전체'], ['1', 'E1 이상'], ['2', 'E2 이상'], ['3', 'E3만']]
                .map(([v, l]) => `<option value="${v}" ${String(opt.minE) === v ? 'selected' : ''}>${l}</option>`)
                .join('')}
            </select>
          </fieldset>
          <fieldset>
            <legend>1박 가격대</legend>
            <select name="price" aria-label="1박 가격대">
              ${[['', '전체'], ['low', '12만 원 미만'], ['mid', '12만~18만 원'], ['high', '18만 원 이상']]
                .map(([v, l]) => `<option value="${v}" ${opt.price === v ? 'selected' : ''}>${l}</option>`)
                .join('')}
            </select>
          </fieldset>
          <fieldset>
            <legend>그 밖에</legend>
            <label class="opt"><input type="checkbox" name="kit" ${opt.kit ? 'checked' : ''}/> 디톡스 키트 있음</label>
            <label class="opt"><input type="checkbox" name="measuredOnly" ${opt.measuredOnly ? 'checked' : ''}/> 실측 완료만</label>
          </fieldset>
        </div>
        <button type="button" class="btn btn-ghost btn-sm" id="reset">필터 초기화</button>
      </details>
      <div class="sort-row">
        <span id="count" aria-live="polite"></span>
        <label class="sr-only" for="sort">정렬</label>
        <select id="sort">
          ${[['recommend', '추천순'], ['near', '가까운 순'], ['strong', '끊김 강한 순'], ['price', '가격 낮은 순']]
            .map(([v, l]) => `<option value="${v}" ${opt.sort === v ? 'selected' : ''}>${l}</option>`)
            .join('')}
        </select>
      </div>
    </section>

    <ul class="cards" id="cards"></ul>

    <section class="panel glass legend" aria-label="등급 안내">
      <h2>등급은 이렇게 매깁니다</h2>
      <p class="hint">통신 등급(E)과 프로그램 등급(P)은 따로 표시하고 합산하지 않습니다.</p>
      <div class="legend-grid">
        <dl>${Object.entries(E_GRADES).map(([k, v]) => `<dt>${badgeE(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>
        <dl>${Object.entries(P_GRADES).map(([k, v]) => `<dt>${badgeP(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>
      </div>
    </section>
  `;

  const draw = () => {
    const list = filterAndSort(all, opt, from);
    document.getElementById('count').textContent = `숙소 ${list.length}곳`;
    const ul = document.getElementById('cards');
    ul.innerHTML = list.length
      ? list
          .map(
            (s) => `
        <li>
          <a class="card glass" href="#/stay/${encodeURIComponent(s.slug)}">
            <div class="card-top">
              <h3>${esc(s.name)} ${exampleTag(s)}</h3>
              <p class="muted">${esc(s.region)} ${esc(s.area || '')}${s._min != null ? ` · ${esc(from.name)}에서 ${formatMinutes(s._min)}` : ''}</p>
            </div>
            <div class="badges">${badgeE(s.eGrade)} ${badgeP(s.pGrade)} ${s.detoxKit ? '<span class="badge badge-soft">키트</span>' : ''} ${
              isMeasured(s) ? '' : '<span class="badge badge-soft">실측 전</span>'
            }</div>
            <p class="card-summary">${esc(s.summary || '')}</p>
            <p class="card-foot"><span>${esc(priceText(s))}</span><span class="muted">${(s.purposes || []).map(purposeLabel).map(esc).join(' · ')}</span></p>
          </a>
        </li>`,
          )
          .join('')
      : '<li class="empty glass">조건에 맞는 숙소가 없습니다. 필터를 줄여 보세요.</li>';
  };
  draw();

  const update = (patch) => {
    opt = { ...opt, ...patch };
    saveOpt();
    draw();
  };
  document.getElementById('q').addEventListener('input', (e) => update({ q: e.target.value }));
  main.querySelectorAll('.chip').forEach((b) =>
    b.addEventListener('click', () => {
      const id = b.dataset.purpose;
      const next = opt.purpose === id ? '' : id;
      main.querySelectorAll('.chip').forEach((c) => c.setAttribute('aria-pressed', String(c.dataset.purpose === next)));
      update({ purpose: next });
    }),
  );
  const filters = main.querySelector('.filters');
  filters.addEventListener('change', () => {
    update({
      maxMin: Number(filters.querySelector('input[name=maxMin]:checked')?.value || 0),
      regions: [...filters.querySelectorAll('input[name=region]:checked')].map((x) => x.value),
      minE: filters.querySelector('select[name=minE]').value,
      price: filters.querySelector('select[name=price]').value,
      kit: filters.querySelector('input[name=kit]').checked,
      measuredOnly: filters.querySelector('input[name=measuredOnly]').checked,
    });
  });
  document.getElementById('reset').addEventListener('click', () => {
    opt = { ...defaults, q: opt.q, purpose: opt.purpose, sort: opt.sort };
    saveOpt();
    renderList();
  });
  document.getElementById('sort').addEventListener('change', (e) => update({ sort: e.target.value }));

  document.getElementById('from-city').addEventListener('change', (e) => {
    if (e.target.value === '__geo') return;
    const c = CITIES.find((x) => x.name === e.target.value);
    from = { ...c, kind: 'city' };
    saveFrom();
    renderList();
  });
  document.getElementById('use-geo').addEventListener('click', () => {
    const msg = document.getElementById('geo-msg');
    if (!('geolocation' in navigator)) {
      msg.textContent = '이 브라우저는 위치 기능을 지원하지 않습니다. 출발 도시를 골라 주세요.';
      return;
    }
    msg.textContent = '위치를 확인하는 중입니다…';
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        from = { name: '현재 위치', lat: pos.coords.latitude, lng: pos.coords.longitude, kind: 'geo' };
        saveFrom();
        renderList();
      },
      () => {
        msg.textContent = '위치를 가져오지 못했습니다. 위 목록에서 출발 도시를 골라 주세요.';
      },
      { timeout: 10000, maximumAge: 600000 },
    );
  });
}

function hasFilters() {
  return Boolean(opt.maxMin || opt.regions.length || opt.minE || opt.price || opt.kit || opt.measuredOnly);
}

// ---------- 상세 ----------
async function renderDetail(slug) {
  const s = (await stays()).find((x) => x.slug === slug) || (await store.getStay(slug));
  if (!s) {
    main.innerHTML = `<section class="panel glass"><h2>숙소를 찾을 수 없습니다</h2><p><a href="#/">목록으로 돌아가기</a></p></section>`;
    return;
  }
  document.title = `${s.name} · 디스어피어`;
  const places = [...new Set((s.measurements || []).map((m) => m.place))];
  const cell = (place, carrier) => {
    const m = s.measurements.find((x) => x.place === place && x.carrier === carrier);
    if (!m) return '<td class="muted">-</td>';
    const speed = m.status === 'none' ? '' : `<span class="mbps">${esc(m.mbps)}Mbps</span>`;
    return `<td><span class="sig sig-${esc(m.status)}">${esc(SIGNAL[m.status] || m.status)}</span>${speed}</td>`;
  };
  const list = (arr) => (arr && arr.length ? `<ul class="list">${arr.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : '<p class="muted">정보 없음</p>');
  const canBook = isHttpsUrl(s.bookingUrl);

  main.innerHTML = `
    <p class="back"><a href="#/">← 목록</a></p>
    <article class="detail">
      <section class="panel glass">
        <h2 class="detail-title">${esc(s.name)} ${exampleTag(s)}</h2>
        <p class="muted">${esc(s.region)} ${esc(s.area || '')} · ${esc(priceText(s))}${travelText(s) ? ` · ${travelText(s)}(추정)` : ''}</p>
        <p>${esc(s.summary || '')}</p>
        <div class="grade-boxes">
          <div class="grade-box">${badgeE(s.eGrade)}<p>${esc(E_GRADES[s.eGrade] || '')}</p></div>
          <div class="grade-box">${badgeP(s.pGrade)}<p>${esc(P_GRADES[s.pGrade] || '')}</p></div>
        </div>
        <ul class="facts">
          <li>Wi-Fi: <strong>${s.hasWifi ? (s.wifiCanOff ? '있음(끌 수 있음)' : '있음') : '없음'}</strong></li>
          <li>TV: <strong>${s.hasTv ? '있음' : '없음'}</strong></li>
          <li>디톡스 키트: <strong>${s.detoxKit ? '있음' : '없음'}</strong></li>
        </ul>
      </section>

      <section class="panel glass">
        <h3>장소별 통신 실측</h3>
        ${
          places.length
            ? `<p class="hint">측정일 ${esc(s.measuredAt || '확인 필요')} · 통화 가능 여부와 내려받기 속도</p>
          <div class="table-wrap"><table class="signal">
            <thead><tr><th scope="col">장소</th>${CARRIERS.map((c) => `<th scope="col">${c}</th>`).join('')}</tr></thead>
            <tbody>${places.map((p) => `<tr><th scope="row">${esc(p)}</th>${CARRIERS.map((c) => cell(p, c)).join('')}</tr>`).join('')}</tbody>
          </table></div>`
            : '<p class="muted">아직 직접 재지 않았습니다. 실측 후 등급을 매기겠습니다.</p>'
        }
      </section>

      <section class="panel glass">
        <h3>디톡스 구성</h3>
        ${list(s.packageItems)}
        <p class="hint">숙박과 구성은 숙소가 직접 제공합니다. 이 서비스는 상품을 판매하지 않습니다.</p>
      </section>

      <section class="panel glass two-col">
        <div><h3>가는 길</h3><p>${esc(s.directions || '정보 없음')}</p></div>
        <div><h3>비상 연락·신호 되는 곳</h3><p>${esc(s.emergency || '정보 없음')}</p></div>
      </section>

      <section class="panel glass two-col">
        <div><h3>이런 분께 맞습니다</h3>${list(s.goodFor)}</div>
        <div><h3>이런 분께는 안 맞습니다</h3>${list(s.notFor)}</div>
      </section>

      <section class="panel glass book" id="book">
        <h3>예약은 숙소에서 합니다</h3>
        <p>예약할 때 아래 <strong>예약 코드</strong>를 숙소에 알려 주세요. 요금과 조건은 숙소 안내를 따릅니다.</p>
        <p class="code-box"><span>예약 코드</span><strong id="code">${esc(s.bookingCode)}</strong>
          <button type="button" class="btn btn-ghost btn-sm" id="copy">복사</button></p>
        ${
          canBook
            ? `<a class="btn btn-primary btn-block" id="go-book" href="${esc(s.bookingUrl)}" target="_blank" rel="noopener noreferrer">숙소에서 예약하기 ↗</a>
               <p class="hint">숙소의 예약 페이지가 새 창으로 열립니다.${s.status === '예시' ? ' 예시 숙소라 실제 예약 페이지가 아닙니다.' : ''}</p>`
            : `<p class="contact">예약 페이지가 없는 숙소입니다. 연락처: <strong>${esc(s.contact || '확인 필요')}</strong></p>`
        }
        ${canBook && s.contact ? `<p class="hint">연락처: ${esc(s.contact)}</p>` : ''}
        <a class="btn btn-ghost btn-block" href="#/waitlist?stay=${encodeURIComponent(s.slug)}">원하는 날짜가 없나요? 대기 신청하기</a>
      </section>
    </article>
  `;
  window.scrollTo(0, 0);

  document.getElementById('copy').addEventListener('click', async (e) => {
    try {
      await navigator.clipboard.writeText(s.bookingCode);
      e.target.textContent = '복사됨';
    } catch {
      e.target.textContent = '직접 적어 주세요';
    }
  });
  document.getElementById('go-book')?.addEventListener('click', () => store.logReferral(s));
}

// ---------- 대기 신청 ----------
async function renderWaitlist(params) {
  const all = await stays();
  const pre = params.get('stay') || '';
  main.innerHTML = `
    <p class="back"><a href="${pre ? `#/stay/${encodeURIComponent(pre)}` : '#/'}">← 돌아가기</a></p>
    <section class="panel glass">
      <h2>대기 신청</h2>
      <p class="muted">원하는 시기에 자리가 나거나 비슷한 숙소가 생기면 연락드립니다. 로그인은 필요 없습니다.</p>
      <form id="wform" class="form" novalidate>
        <label>관심 숙소
          <select name="stay">
            <option value="">아직 정하지 않았어요</option>
            ${all.map((s) => `<option value="${esc(s.slug)}" ${s.slug === pre ? 'selected' : ''}>${esc(s.name)}${s.status === '예시' ? ' (예시)' : ''}</option>`).join('')}
          </select>
        </label>
        <label>목적
          <select name="purpose" required>
            <option value="">골라 주세요</option>
            ${PURPOSES.map((p) => `<option value="${esc(p.label)}">${esc(p.label)}</option>`).join('')}
          </select>
        </label>
        <label>시기
          <input name="period" type="text" maxlength="60" placeholder="예: 2027년 1월 주말" required />
        </label>
        <label>인원
          <input name="party" type="number" min="1" max="20" value="1" inputmode="numeric" required />
        </label>
        <fieldset class="inline">
          <legend>연락받을 방법</legend>
          <label class="opt"><input type="radio" name="ctype" value="email" checked /> 이메일</label>
          <label class="opt"><input type="radio" name="ctype" value="phone" /> 휴대폰</label>
        </fieldset>
        <label><span id="contact-label">이메일 주소</span>
          <input name="contact" type="email" maxlength="100" autocomplete="email" required />
        </label>
        <div class="consent">
          <label class="opt"><input type="checkbox" name="consent" required /> 연락처 저장에 동의합니다(필수)</label>
          <p class="hint">수집 항목: 이메일 또는 휴대폰 번호, 관심 숙소·목적·시기·인원 / 목적: 대기 숙소 안내 연락 / 보유 기간: 신청일로부터 1년(요청 시 즉시 삭제). 동의하지 않으면 신청할 수 없습니다.</p>
        </div>
        <p class="error" id="werr" role="alert"></p>
        <button class="btn btn-primary btn-block" type="submit">대기 신청하기</button>
      </form>
    </section>
  `;
  const f = document.getElementById('wform');
  const contact = f.elements.contact;
  f.querySelectorAll('input[name=ctype]').forEach((r) =>
    r.addEventListener('change', () => {
      const phone = f.elements.ctype.value === 'phone';
      document.getElementById('contact-label').textContent = phone ? '휴대폰 번호' : '이메일 주소';
      contact.type = phone ? 'tel' : 'email';
      contact.autocomplete = phone ? 'tel' : 'email';
      contact.placeholder = phone ? '010-0000-0000' : '';
    }),
  );
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const err = document.getElementById('werr');
    const type = f.elements.ctype.value;
    const value = contact.value.trim();
    const okContact = type === 'email' ? /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) : /^01[016789]-?\d{3,4}-?\d{4}$/.test(value);
    const party = Number(f.elements.party.value);
    if (!f.elements.purpose.value) return (err.textContent = '목적을 골라 주세요.');
    if (!f.elements.period.value.trim()) return (err.textContent = '희망 시기를 적어 주세요.');
    if (!(party >= 1 && party <= 20)) return (err.textContent = '인원은 1~20명으로 적어 주세요.');
    if (!okContact) return (err.textContent = type === 'email' ? '이메일 주소를 확인해 주세요.' : '휴대폰 번호를 확인해 주세요(예: 010-1234-5678).');
    if (!f.elements.consent.checked) return (err.textContent = '연락처 저장에 동의해 주셔야 신청할 수 있습니다.');
    err.textContent = '';
    const stay = all.find((s) => s.slug === f.elements.stay.value);
    const btn = f.querySelector('button[type=submit]');
    btn.disabled = true;
    try {
      await store.addWaitlist({
        stayId: stay?.id || null, stayName: stay?.name || '', purpose: f.elements.purpose.value, period: f.elements.period.value.trim(),
        partySize: party, contactType: type, contact: value, consent: true,
      });
      f.outerHTML = `<div class="done"><h3>신청을 받았습니다</h3><p>자리가 나면 남겨 주신 연락처로 알려 드리겠습니다.</p><p><a class="btn btn-ghost" href="#/">목록으로</a></p></div>`;
    } catch (ex) {
      btn.disabled = false;
      err.textContent = '저장하지 못했습니다. 잠시 후 다시 시도해 주세요.';
    }
  });
}

// ---------- 라우터 ----------
async function route() {
  const hash = location.hash.slice(1) || '/';
  const [path, qs] = hash.split('?');
  const params = new URLSearchParams(qs || '');
  document.title = '디스어피어 · 통신 상태를 직접 잰 디지털 디톡스 숙소';
  try {
    if (path.startsWith('/stay/')) await renderDetail(decodeURIComponent(path.slice(6)));
    else if (path === '/waitlist') await renderWaitlist(params);
    else await renderList();
  } catch (e) {
    console.error(e);
    main.innerHTML = `<section class="panel glass"><h2>불러오지 못했습니다</h2><p class="muted">잠시 후 다시 시도해 주세요.</p></section>`;
  }
}
window.addEventListener('hashchange', route);
route();
