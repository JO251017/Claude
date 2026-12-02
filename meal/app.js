/* 아기 식단·재고 — 화면과 상태. 안전 판정은 rules.js의 명시적 규칙만 사용한다.
 * 사용자 입력(상품명·메모 등)은 모두 textContent로만 DOM에 넣는다. */
(function () {
  'use strict';
  var R = window.Rules;
  var RECIPES = window.RECIPES || [];
  var KEY = 'babymeal.v1';

  var LOC = { fridge: '냉장', freezer: '냉동', room: '실온' };
  var TEXTURES = { mash: '곱게 으깬 · 퓌레', minced: '잘게 다진', soft: '부드러운 한입 크기', family: '가족식에 가깝게(잘게 자름)' };
  var SLOTS = ['아침', '점심', '저녁'];
  function refreshSlots() { SLOTS.length = 0; ['아침', '점심', '저녁'].concat(S.settings.snack ? ['간식'] : []).forEach(function (x) { SLOTS.push(x); }); }
  var AMOUNTS = { little: '조금', normal: '보통', much: '많이', refused: '거부' };
  var UNITS = ['개', '팩', '봉', '통', '병', '모', '단', 'g', 'ml'];
  var COMMON_FOODS = ['쌀', '감자', '고구마', '당근', '애호박', '단호박', '브로콜리', '양파', '시금치', '두부', '소고기', '닭고기', '달걀', '바나나', '사과', '배', '오트밀', '요거트', '밀가루', '생선', '새우'];
  var SYMPTOMS = [
    { id: 'skin', text: '두드러기·발진·가려움', level: 'mild' },
    { id: 'gi', text: '구토·복통·설사', level: 'mild' },
    { id: 'swell', text: '입술·얼굴·혀 붓기', level: 'severe' },
    { id: 'breath', text: '기침·쌕쌕거림·호흡곤란', level: 'severe' },
    { id: 'limp', text: '축 처짐·의식 흐림', level: 'severe' }
  ];
  var NAV = [
    { id: 'today', label: '오늘', icon: '<path d="M3 11l9-8 9 8"/><path d="M5 10v10h14V10"/>' },
    { id: 'plan', label: '식단', icon: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>' },
    { id: 'stock', label: '재고', icon: '<rect x="5" y="2" width="14" height="20" rx="2"/><path d="M5 10h14M9 6v2M9 13v3"/>' }
  ];

  var ICON_CAM = '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>';
  var ICON_PLUS = '<path d="M12 5v14M5 12h14"/>', ICON_SET = '<path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/>';

  // ---------------- 상태 ----------------
  function defaults() {
    return {
      v: 1, setupDone: false, deviceName: '',
      child: { nick: '', birth: '', texture: '' },
      restrictions: [], restrictionsReviewed: false, tried: [], lots: [],
      candidates: [], plan: {}, logs: [], reactions: [], lastPrompt: null,
      temps: [], shelfHistory: {}, sync: { code: '', rev: 0, last: '', status: '' }, meta: { t: {}, del: {} }, createdAt: new Date().toISOString(),
      settings: { groqKey: '', obsDays: 3, notify: false, lastNotified: '', tempEveryDays: 7, labelMode: 'easy', backupEveryDays: 7, lastBackup: '', backupSnooze: '', persisted: false, baseDays: {}, snack: false, imgConsent: false }
    };
  }
  var S = load();
  refreshSlots();
  function load() {
    var d = defaults();
    try {
      var raw = localStorage.getItem(KEY);
      if (!raw) return d;
      var o = JSON.parse(raw);
      var m = Object.assign(d, o);
      m.child = Object.assign(defaults().child, o.child);
      m.settings = Object.assign(defaults().settings, o.settings);
      m.sync = Object.assign(defaults().sync, o.sync); m.meta = o.meta && o.meta.t ? o.meta : defaults().meta;
      return m;
    } catch (e) {
      try { localStorage.setItem(KEY + '.corrupt', localStorage.getItem(KEY) || ''); } catch (e2) { /* 무시 */ }
      return d;
    }
  }
  function save() {
    try { stampChanges(); } catch (e) { /* 동기화 표시 실패는 저장을 막지 않는다 */ }
    try { localStorage.setItem(KEY, JSON.stringify(S)); }
    catch (e) { toast('저장 공간이 부족하거나 저장이 막혀 있습니다. 백업을 내려받아 주세요.'); }
    if (!applyingRemote) scheduleSync();
  }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
  function today() { return R.ymd(new Date()); }
  function mutate(fn) { fn(S); save(); render(); }

  function latestTemp(loc) {
    var arr = S.temps.filter(function (t) { return t.loc === loc; }).sort(function (a, b) { return a.at < b.at ? 1 : a.at > b.at ? -1 : 0; });
    return arr[0] || null;
  }
  function ctx() {
    return {
      today: today(), ageMonths: S.child.birth ? R.ageMonths(S.child.birth, today()) : null, restrictions: S.restrictions, tried: S.tried,
      temps: { fridge: latestTemp('fridge'), freezer: latestTemp('freezer') }, labelMode: S.settings.labelMode === 'strict' ? 'strict' : 'easy',
      shelfHistory: S.shelfHistory
    };
  }
  function agoText(iso) {
    var ms = Date.now() - new Date(iso).getTime();
    var h = Math.floor(ms / 3600000);
    if (h < 1) return '방금';
    if (h < 24) return h + '시간 전';
    return Math.floor(h / 24) + '일 전';
  }
  // 재고 = 큐브로 소분해 둔 베이스. (예전 버전의 장보기 메모 kind 'raw'는 재고에서 제외)
  function activeLots() { return S.lots.filter(function (l) { return l.kind !== 'raw' && l.status !== 'used' && l.status !== 'discarded' && l.qty > 0; }); }
  // 승인한 식단이 쓰는 재료 중 지금 문제가 생긴 것(기한 경과·보류·폐기). 승인 때 이미 뺀 재고(소진)는 문제로 보지 않는다.
  function planBad(p) {
    var evals = evalLots();
    return (p.ingredients || []).filter(function (i) {
      if (!i.lotId) return false;
      var l = S.lots.filter(function (x) { return x.id === i.lotId; })[0];
      return !l || l.status === 'discarded' || ['hold', 'exclude'].indexOf((evals[i.lotId] || {}).state) >= 0;
    });
  }
  // 식단을 승인하면 쓸 양만큼 재고에서 자동으로 빼고, 바꾸거나 지우면 되돌린다.
  function restorePlan(st, p) {
    (p.ingredients || []).forEach(function (i) {
      if (!(i.deducted > 0)) return;
      var l = st.lots.filter(function (x) { return x.id === i.lotId; })[0];
      if (l && l.status !== 'discarded') { l.qty = Math.round((l.qty + i.deducted) * 10) / 10; l.status = 'active'; }
    });
  }
  function evalLots() {
    var c = ctx(), m = {};
    S.lots.forEach(function (l) { m[l.id] = R.evaluateLot(l, c); });
    return m;
  }

  // ---------------- DOM 도우미 ----------------
  function h(tag, attrs) {
    var el = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      var v = attrs[k];
      if (v == null || v === false) return;
      if (k === 'class') el.className = v;
      else if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), v);
      else if (k === 'value' || k === 'checked' || k === 'disabled') el[k] = v;
      else if (v === true) el.setAttribute(k, '');
      else el.setAttribute(k, v);
    });
    for (var i = 2; i < arguments.length; i++) append(el, arguments[i]);
    return el;
  }
  function append(el, c) {
    if (c == null || c === false) return;
    if (Array.isArray(c)) c.forEach(function (x) { append(el, x); });
    else if (c.nodeType) el.appendChild(c);
    else el.appendChild(document.createTextNode(String(c)));
  }
  function svg(inner) {
    var s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true');
    s.innerHTML = inner; // 정적 아이콘 문자열만 사용
    return s;
  }
  var toastTimer;
  function toast(msg) {
    var t = document.getElementById('toast');
    t.textContent = msg; t.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.classList.remove('show'); }, 2800);
  }
  function fmtDate(str) {
    var d = R.parseYmd(str); if (!d) return '';
    return (d.getMonth() + 1) + '월 ' + d.getDate() + '일 (' + '일월화수목금토'[d.getDay()] + ')';
  }
  function dayLabel(offset) { return offset === 0 ? '오늘' : offset === 1 ? '내일' : fmtDate(R.addDays(today(), offset)); }
  function expLabel(days) {
    if (days == null) return '기한 미입력';
    if (days < 0) return (-days) + '일 경과';
    if (days === 0) return '오늘까지';
    return 'D-' + days;
  }
  function fmtQty(l) { return (Math.round(l.qty * 10) / 10) + (l.unit || ''); }
  function badge(cls, text) { return h('span', { class: 'badge ' + cls }, text); }
  function stateBadge(ev) {
    if (ev.state === 'ok') return h('span', null, badge('ok', '사용 가능'), ev.estimated ? [' ', badge('', '추정')] : null, ev.soon ? [' ', badge('soon', '임박')] : null);
    if (ev.state === 'check') return h('span', null, badge('hold', '쓸 때 확인'), ev.estimated ? [' ', badge('', '추정')] : null);
    if (ev.state === 'hold') return badge('hold', '확인 필요');
    if (ev.state === 'exclude') return badge('exclude', '제외');
    return badge('', '소진');
  }
  function btn(text, cls, onclick, extra) {
    return h('button', Object.assign({ type: 'button', class: 'btn ' + (cls || ''), onclick: onclick }, extra || {}), text);
  }
  function field(label, input, hint) {
    var id = 'f' + uid();
    if (input.tagName && !input.id) input.id = id;
    return h('div', { class: 'field' }, h('label', { for: input.id }, label), input, hint ? h('div', { class: 'hint' }, hint) : null);
  }
  function inp(type, value, attrs) { return h('input', Object.assign({ type: type, value: value == null ? '' : value, autocomplete: 'off' }, attrs || {})); }
  function select(opts, value, attrs) {
    var s = h('select', attrs || {});
    opts.forEach(function (o) { var op = h('option', { value: o[0] }, o[1]); s.appendChild(op); });
    s.value = value == null ? '' : value;
    return s;
  }
  function checkRow(label, checked, onchange) {
    var cb = h('input', { type: 'checkbox', checked: !!checked, onchange: onchange });
    return { el: h('label', { class: 'check' }, cb, h('span', null, label)), input: cb };
  }
  function chip(text, pressed, onclick) {
    return h('button', { type: 'button', class: 'chip', 'aria-pressed': pressed ? 'true' : 'false', onclick: onclick }, text);
  }
  function srcLink(key) {
    var s = R.SRC[key]; if (!s) return null;
    return h('span', { class: 'src small muted' }, s.org + ' · ', h('a', { href: s.url, target: '_blank', rel: 'noopener noreferrer' }, s.title), ' · ' + s.date + (s.verify ? ' · 원문 대조 필요' : ''));
  }

  // 하단 시트
  var layer = document.getElementById('layer');
  var sheetStack = [];
  function openSheet(title, build, opts) {
    var o = opts || {};
    var opener = document.activeElement;
    var body = h('div', { class: 'stack' });
    var sheet = h('div', { class: 'sheet', role: 'dialog', 'aria-modal': 'true', 'aria-label': title, tabindex: '-1' });
    var scrim = h('div', { class: 'scrim' }, sheet);
    function close() {
      if (!scrim.parentNode) return;
      layer.removeChild(scrim);
      sheetStack = sheetStack.filter(function (x) { return x !== api; });
      document.removeEventListener('keydown', onKey);
      if (opener && opener.focus && document.body.contains(opener)) opener.focus();
    }
    function onKey(e) { if (e.key === 'Escape' && sheetStack[sheetStack.length - 1] === api && !o.locked) close(); }
    var head = h('div', { class: 'sheet-head' }, h('h2', null, title), o.locked ? null : btn('닫기', 'ghost small', close));
    sheet.appendChild(head); sheet.appendChild(body);
    scrim.addEventListener('click', function (e) { if (e.target === scrim && !o.locked) close(); });
    var api = { close: close, body: body, sheet: sheet };
    sheetStack.push(api);
    document.addEventListener('keydown', onKey);
    layer.appendChild(scrim);
    build(body, api);
    sheet.focus();
    return api;
  }
  function confirmSheet(title, text, okText, onOk, danger) {
    openSheet(title, function (b, s) {
      b.appendChild(h('p', null, text));
      b.appendChild(h('div', { class: 'btn-row' }, btn('취소', '', s.close), btn(okText, danger ? 'danger' : 'primary', function () { s.close(); onOk(); })));
    });
  }
  function copyText(text, okMsg) {
    function fallback() {
      var ta = h('textarea', { 'aria-hidden': 'true', style: 'position:fixed;opacity:0;top:0' }, text);
      document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); toast(okMsg || '복사했습니다'); } catch (e) { toast('복사하지 못했습니다. 글을 길게 눌러 직접 복사하세요.'); }
      document.body.removeChild(ta);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(function () { toast(okMsg || '복사했습니다'); }, fallback);
    else fallback();
  }
  function shareText(title, text) {
    if (navigator.share) navigator.share({ title: title, text: text }).catch(function () { /* 취소 */ });
    else copyText(text, '클립보드에 복사했습니다. 메신저에 붙여넣으세요.');
  }

  // ---------------- 계산 ----------------
  function recentMealNames(days) {
    var from = R.addDays(today(), -days), out = [];
    S.logs.forEach(function (l) { if (l.date >= from && l.menu) out.push(l.menu); });
    return out;
  }
  function allRecipes() { return RECIPES.concat(S.candidates); }
  function dislikes() { return S.restrictions.filter(function (r) { return r.kind === 'dislike' && r.active !== false; }); }
  function usable(x) { return x.ev.state === 'ok' || x.ev.state === 'check'; }
  function rankAll(slot) {
    var c = ctx(), evals = evalLots(), lots = activeLots(), recent = recentMealNames(3), dl = dislikes();
    var composed = slot ? R.composeMenus(slot, lots, evals, { recent: recentMealNames(3), limit: 3 }) : [];
    return composed.concat(allRecipes().filter(function (rc) { return !slot || !rc.slot || rc.slot === slot; })).map(function (rc) {
      var ev = R.evaluateRecipe(rc, lots, evals, c), score = ev.soonCount * 3;
      ev.ingredients.forEach(function (i) { if (i.lot && evals[i.lot.id] && evals[i.lot.id].days != null && evals[i.lot.id].days <= 5) score += 1; });
      if (recent.indexOf(rc.name) >= 0) score -= 5;
      if (ev.state === 'check') score -= 1;
      dl.forEach(function (r) { if (rc.ingredients.some(function (i) { return (r.type === 'allergen' ? R.detectAllergens(i.label).indexOf(r.key) >= 0 : i.label.indexOf(r.text) >= 0); })) score -= 3; });
      return { recipe: rc, ev: ev, score: score };
    }).sort(function (a, b) { return b.score - a.score; });
  }
  function warnings() {
    var out = [], evals = evalLots(), c = ctx();
    var expired = [], soon = [], hold = 0;
    S.lots.forEach(function (l) {
      var e = evals[l.id]; if (e.gone) return;
      if (e.expired) expired.push(l.name);
      else if (e.soon && (e.state === 'ok' || e.state === 'check')) soon.push(l.name + '(' + expLabel(e.days) + ')');
      if (e.state === 'hold') hold++;
    });
    var restricted = activeLots().filter(function (l) { return evals[l.id].reasons.some(function (r) { return r.code === 'restriction'; }); }).map(function (l) { return l.name; });
    if (restricted.length) out.push({ level: 'danger', text: '알레르기·금기에 해당하는 베이스 ' + restricted.length + '개: ' + restricted.slice(0, 3).join(', ') + ' — 먹이지 않도록 확인하세요.', go: 'stock' });
    if (expired.length) out.push({ level: 'danger', text: '기한이 지난 재고 ' + expired.length + '개: ' + expired.slice(0, 3).join(', ') + ' — 폐기 여부를 확인하세요.', go: 'stock' });
    if (soon.length) out.push({ level: 'warn', text: '기한 임박: ' + soon.slice(0, 3).join(', '), go: 'stock' });
    if (hold) out.push({ level: 'warn', text: '확인 대기 재고 ' + hold + '개는 확인 전까지 추천에서 빠집니다.', go: 'stock' });
    [['fridge', '냉장고', 4], ['freezer', '냉동고', -18]].forEach(function (z) {
      var t = latestTemp(z[0]), has = activeLots().some(function (l) { return l.location === z[0]; });
      if (t && t.temp > z[2]) out.push({ level: 'danger', text: z[1] + ' 온도 ' + t.temp + '℃ (' + agoText(t.at) + ' 측정) — 기준(' + z[2] + '℃ 이하) 초과. 다시 측정해 입력하세요. 그 전까지 ' + LOC[z[0]] + ' 재고는 확인 필요로 보류돼요.', go: 'stock' });
      else if (has && (!t || (Date.now() - new Date(t.at).getTime()) / 86400000 > S.settings.tempEveryDays)) out.push({ level: 'warn', text: t ? z[1] + ' 온도를 ' + Math.floor((Date.now() - new Date(t.at).getTime()) / 86400000) + '일째 기록하지 않았어요.' : z[1] + ' 온도를 아직 기록하지 않았어요. 내부 온도계로 측정해 입력하세요.', go: 'stock' });
    });
    Object.keys(S.plan).forEach(function (d) {
      if (d < c.today || R.daysBetween(c.today, d) > 2) return;
      SLOTS.forEach(function (sl) {
        var p = S.plan[d][sl]; if (!p || p.status !== 'approved') return;
        var bad = planBad(p);
        if (bad.length) out.push({ level: 'warn', text: fmtDate(d) + ' ' + sl + ' "' + p.name + '" 재료 확인 필요: ' + bad.map(function (i) { return i.label; }).join(', '), go: 'plan' });
      });
    });
    return out;
  }
  function observing() {
    var t = today();
    return S.tried.filter(function (x) { return x.status === 'observing' && x.observeUntil && x.observeUntil >= t; });
  }

  // ---------------- 라우터 ----------------
  var tab = 'today';
  var screen = document.getElementById('screen');
  function go(t) { tab = t; render(); window.scrollTo(0, 0); screen.focus({ preventScroll: true }); }
  function renderTabbar() {
    var bar = document.getElementById('tabbar'); bar.textContent = '';
    var ev = evalLots();
    var hold = Object.keys(ev).filter(function (id) { return ev[id].state === 'hold'; }).length;
    var tabs = h('div', { class: 'tabs' });
    NAV.forEach(function (n) {
      var b = h('button', { type: 'button', 'aria-current': tab === n.id ? 'page' : null, onclick: function () { go(n.id); } }, svg(n.icon), n.label);
      if (n.id === 'stock' && hold > 0) b.appendChild(h('span', { class: 'dot', 'aria-label': '확인 대기 ' + hold + '개' }, String(hold)));
      tabs.appendChild(b);
    });
    bar.appendChild(tabs);
  }
  function render() {
    screen.textContent = '';
    ({ today: renderToday, plan: renderPlan, stock: renderStock, log: renderLog, settings: renderSettings })[tab]();
    renderTabbar();
    refreshers = refreshers.filter(function (f) { return f(); });
  }
  var refreshers = []; // 열려 있는 시트가 화면 갱신 때 함께 다시 그려지도록(true를 돌려주면 계속 유지)
  function iconBtn(icon, label, onclick) { return h('button', { type: 'button', class: 'icon-btn', 'aria-label': label, onclick: onclick }, svg(icon)); }
  // 설정·기록처럼 탭 밖에 있는 화면: 왼쪽 위에 되돌아가기
  function pageHead(title, sub) { return h('div', null, btn('‹ 오늘', 'ghost small', function () { go('today'); }), head(title, sub)); }
  function head(title, sub, action) {
    return h('div', { class: 'page-head' }, h('div', null, h('h1', null, title), sub ? h('div', { class: 'sub' }, sub) : null), action || null);
  }

  // ---------------- 오늘 ----------------
  // 알림은 위험 신호만 눈에 띄게, 나머지는 한 줄로 모은다.
  function notices() {
    var out = warnings().map(function (w) { return { level: w.level, text: w.text, label: '보기', act: function () { go(w.go); } }; });
    var bd = backupDue();
    if (bd != null && S.settings.backupSnooze !== today()) out.push({ level: 'info', text: S.settings.lastBackup ? '마지막 백업이 ' + bd + '일 전이에요' : '아직 백업한 적이 없어요', label: '백업', act: backupSheet,
      extra: [['내일 알려줘', function () { mutate(function (st) { st.settings.backupSnooze = today(); }); }]] });
    return out;
  }
  function allergyLine() {
    var act = S.restrictions.filter(function (r) { return r.active !== false && r.kind !== 'dislike'; }).map(R.restrictionLabel);
    var obs = observing().map(function (t) { return t.name; });
    var unrev = !S.restrictionsReviewed && !S.restrictions.length;
    var txt = '알레르기·금기: ' + (act.length ? act.join(', ') : (unrev ? '미확인 — 눌러서 확인' : '없음')) + (obs.length ? ' · 관찰 중: ' + obs.join(', ') : '');
    return h('button', { type: 'button', class: 'card notice' + (unrev ? ' warn' : ''), onclick: restrictionsSheet }, h('span', { class: 'grow small' }, txt), h('span', { class: 'chev', 'aria-hidden': 'true' }, '›'));
  }
  // 알레르기·금기에 걸리는 베이스를 넣거나 금기를 새로 등록했을 때 띄우는 경고
  function restrictionAlert(lot, reasons) {
    openSheet('알레르기·금기 경고', function (b, s) {
      b.appendChild(h('div', { class: 'card danger' }, h('strong', null, lot.name), h('ul', { class: 'small' }, reasons.map(function (r) { return h('li', null, r.text); })),
        h('p', { class: 'small' }, '이 베이스는 식단 추천에서 빠지고, 먹이지 않도록 재고에 빨간 표시로 남아요. 원재료를 다시 확인하세요.')));
      b.appendChild(h('div', { class: 'btn-row' }, btn('알겠어요', 'primary', s.close), btn('이 베이스 삭제', 'danger', function () { s.close(); mutate(function (st) { st.lots = st.lots.filter(function (x) { return x.id !== lot.id; }); }); })));
    });
  }
  function noticeSheet() {
    openSheet('확인할 것', function (b, s) {
      var ns = notices();
      if (!ns.length) { b.appendChild(h('p', { class: 'muted' }, '확인할 것이 없어요.')); return; }
      var ul = h('ul', { class: 'list card' });
      ns.forEach(function (n) {
        ul.appendChild(h('li', null, h('div', { class: n.level === 'danger' ? 'reasons bad' : 'small' }, n.text),
          h('div', { class: 'btn-row' }, btn(n.label, 'small', function () { s.close(); n.act(); }), (n.extra || []).map(function (x) { return btn(x[0], 'small', function () { s.close(); x[1](); }); }))));
      });
      b.appendChild(ul);
    });
  }
  function addSheet() {
    openSheet('기록', function (b, s) {
      [['반응 기록', '먹고 나서 이상이 있었어요', function () { reactionSheet(''); }], ['먹은 것 기록', '식단 밖에서 먹은 것', mealSheet], ['기록 보기', '최근 식사·반응', function () { go('log'); }],
        ['병원 상담용 요약', '진료 때 보여 줄 요약', summarySheet], ['응급 증상이 의심돼요', '호흡곤란·축 처짐 등', emergencySheet]].forEach(function (m) {
        b.appendChild(h('button', { type: 'button', class: 'card lot', style: 'padding:14px;min-height:60px', onclick: function () { s.close(); m[2](); } }, h('div', { class: 'grow' }, h('strong', null, m[0]), h('div', { class: 'small muted' }, m[1]))));
      });
    });
  }
  function shortLabel(s) { return String(s).replace(/\s*(큐브|소분)$/, ''); }
  function recipeSummary(rc) {
    if (rc.source === 'compose') return rc.totalG + 'g · ' + rc.ingredients.map(function (i) { return shortLabel(i.label) + ' ' + i.count; }).join(' · ');
    return rc.minutes + '분 · ' + rc.ingredients.map(function (i) { return i.label; }).join(' · ');
  }
  function renderToday() {
    var c = ctx();
    var age = c.ageMonths == null ? '' : ' · ' + c.ageMonths + '개월';
    screen.appendChild(head('오늘', fmtDate(c.today) + age, h('div', { class: 'row', style: 'gap:6px' }, iconBtn(ICON_PLUS, '기록 추가', addSheet), iconBtn(ICON_SET, '설정', function () { go('settings'); }))));
    screen.appendChild(allergyLine());
    var ns = notices(), danger = ns.filter(function (n) { return n.level === 'danger'; }), rest = ns.length - danger.length;
    if (danger.length) screen.appendChild(h('button', { type: 'button', class: 'card danger notice', onclick: noticeSheet }, h('span', { class: 'grow small' }, danger[0].text + (danger.length > 1 ? ' 외 ' + (danger.length - 1) + '개' : '')), badge('exclude', '확인')));
    if (rest > 0) screen.appendChild(h('button', { type: 'button', class: 'card notice', onclick: noticeSheet }, h('span', { class: 'grow small' }, '확인할 것 ' + rest + '개'), h('span', { class: 'chev', 'aria-hidden': 'true' }, '›')));

    var day = S.plan[c.today] || {};
    var heroSlot = SLOTS.filter(function (sl) { return !day[sl] || day[sl].status !== 'cooked'; })[0];
    if (!heroSlot) {
      screen.appendChild(h('div', { class: 'card hero' }, h('h2', { style: 'margin:0' }, '오늘 식사를 모두 마쳤어요'), h('p', { class: 'small muted' }, '내일 식단은 식단 탭에서 정할 수 있어요.'), btn('식단 보기', '', function () { go('plan'); })));
    } else {
      var tag = R.MEAL_PLAN.slots[heroSlot].label, hp = day[heroSlot];
      if (hp) {
        screen.appendChild(h('div', { class: 'card hero' }, h('div', { class: 'small muted' }, heroSlot + ' · ' + tag), h('h2', { class: 'hero-t' }, hp.name), h('div', { class: 'small muted' }, slotLine(hp) + (hp.totalG ? ' · ' + hp.totalG + 'g' : '')),
          h('div', { class: 'stack', style: 'margin-top:14px' }, btn('조리 시작', 'primary block', function () { startCook(c.today, heroSlot); }), btn('자세히', 'ghost block', function () { planDetail(c.today, heroSlot); }))));
      } else {
        var ranked = rankAll(heroSlot), top = ranked.filter(usable)[0];
        if (top) {
          screen.appendChild(h('div', { class: 'card hero' }, h('div', { class: 'small muted' }, '다음 끼니 · ' + heroSlot + ' · ' + tag), h('h2', { class: 'hero-t' }, top.recipe.name), h('div', { class: 'small muted' }, recipeSummary(top.recipe)),
            top.ev.checkItems && top.ev.checkItems.length ? h('div', { class: 'small', style: 'color:var(--warn)' }, '쓸 때 확인: ' + top.ev.checkItems.map(function (x) { return x.label; }).join(', ')) : null,
            h('div', { class: 'stack', style: 'margin-top:14px' }, btn('승인', 'primary block', function () { approve(c.today, heroSlot, top.recipe); }),
              h('div', { class: 'row', style: 'gap:6px' }, btn('자세히', 'ghost', function () { recipeDetail(top, c.today, heroSlot); }), btn('다른 메뉴', 'ghost', function () { pickMenu(c.today, heroSlot); })))));
        } else {
          screen.appendChild(h('div', { class: 'card hero' }, h('div', { class: 'small muted' }, '다음 끼니 · ' + heroSlot + ' · ' + tag), h('h2', { class: 'hero-t' }, '추천할 메뉴가 없어요'),
            h('p', { class: 'small muted' }, R.MEAL_PLAN.slots[heroSlot].rule + ' 구성에 맞는 큐브가 모자라요.'),
            h('div', { class: 'stack', style: 'margin-top:10px' }, btn('베이스 추가', 'primary block', function () { baseSheet(); }), btn('이유 보기', 'ghost block', function () { pickMenu(c.today, heroSlot); }))));
        }
      }
    }
    var ul = h('ul', { class: 'list card' });
    SLOTS.forEach(function (sl) {
      if (sl === heroSlot) return;
      var p = day[sl];
      ul.appendChild(h('li', null, h('button', { type: 'button', class: 'lot', style: 'align-items:center;min-height:44px', onclick: function () { dayDetail(c.today); } },
        h('span', { class: 'small muted', style: 'width:34px' }, sl), h('span', { class: 'grow ' + (p ? '' : 'muted') }, p ? p.name : '비어 있음'), p ? badge(p.status === 'cooked' ? 'ok' : 'hold', p.status === 'cooked' ? '완료' : '승인') : null)));
    });
    if (ul.children.length) screen.appendChild(ul);
  }

  function recipeCard(x, date, slot) {
    var rc = x.recipe;
    return h('div', { class: 'card' }, h('button', { type: 'button', class: 'lot', onclick: function () { recipeDetail(x, date, slot); } },
      h('div', { class: 'grow' }, h('strong', null, rc.name), h('div', { class: 'small muted' }, recipeSummary(rc)),
        x.ev.checkItems && x.ev.checkItems.length ? h('div', { class: 'small', style: 'color:var(--warn)' }, '쓸 때 확인: ' + x.ev.checkItems.map(function (c) { return c.label; }).join(', ')) : null),
      h('span', { class: 'chev', 'aria-hidden': 'true' }, '›')),
      h('div', { class: 'btn-row' }, btn('승인', 'primary', function () { approve(date, slot, rc); })));
  }

  // ---------------- 메뉴 선택·승인 ----------------
  function pickMenu(date, slot) {
    openSheet(fmtDate(date) + ' ' + slot, function (b, s) {
      var ranked = rankAll(slot);
      b.appendChild(h('p', { class: 'small muted' }, slot + ': ' + R.MEAL_PLAN.slots[slot].rule + ' · 한 끼 ' + R.MEAL_PLAN.min + '~' + R.MEAL_PLAN.max + R.MEAL_PLAN.unit));
      var oks = ranked.filter(usable);
      var holds = ranked.filter(function (x) { return x.ev.state === 'hold'; });
      var miss = ranked.filter(function (x) { return x.ev.state === 'missing'; });
      var excl = ranked.filter(function (x) { return x.ev.state === 'exclude'; });
      b.appendChild(h('h3', null, '추천 가능 (' + oks.length + ')'));
      if (!oks.length) b.appendChild(h('p', { class: 'muted small' }, '지금 추천할 수 있는 메뉴가 없어요.'));
      oks.forEach(function (x) {
        var card = recipeCard(x, date, slot);
        card.querySelectorAll('button').forEach(function (bt) { if (bt.textContent === '승인') bt.addEventListener('click', function () { s.close(); }); });
        b.appendChild(card);
      });
      [['확인하면 추천 가능', holds], ['재료 부족', miss]].forEach(function (g) {
        if (!g[1].length) return;
        var d = h('details', { class: 'card' }, h('summary', null, g[0] + ' (' + g[1].length + ')'));
        g[1].forEach(function (x) {
          d.appendChild(h('div', { class: 'small', style: 'margin-top:10px' }, h('strong', null, x.recipe.name), h('div', { class: 'reasons' }, x.ev.reasons.slice(0, 3).map(function (r) { return r.text; }).join(' / '))));
        });
        b.appendChild(d);
      });
      if (excl.length) b.appendChild(h('p', { class: 'small muted' }, '제한 설정·연령 규칙으로 제외한 메뉴 ' + excl.length + '개는 표시하지 않아요.'));
    });
  }

  function recipeDetail(x, date, slot) {
    var rc = x.recipe;
    openSheet(rc.name, function (b, s) {
      b.appendChild(h('div', { class: 'card' }, h('h3', null, '재료'), h('ul', { class: 'list' }, x.ev.ingredients.map(function (i, idx) {
        var ev = i.lot ? evalLots()[i.lot.id] : null, amt = rc.ingredients[idx].amount;
        return h('li', null, h('div', { class: 'row between' }, h('span', null, i.label + (amt ? ' · ' + amt : '')),
          badge(i.state === 'ok' ? 'ok' : 'hold', i.state === 'ok' ? '재고 있음' : i.state === 'check' ? '쓸 때 확인' : i.state === 'hold' ? '확인 필요' : '재고 없음')),
          i.lot ? h('div', { class: 'small muted' }, i.lot.name + ' · ' + (LOC[i.lot.location] || '위치 미확인') + ' · ' + expLabel(ev.days)) : null);
      }))));
      b.appendChild(h('div', { class: 'card' }, h('h3', null, '조리 순서'), h('ol', { style: 'padding-left:20px' }, rc.steps.map(function (st) { return h('li', { style: 'margin:6px 0' }, st); }))));
      b.appendChild(h('div', { class: 'card' }, h('h3', null, '검사 결과'),
        h('p', { class: 'small' }, '질감: ' + (TEXTURES[S.child.texture] || '미설정') + ' (보호자 설정) — 월령으로 자동 결정하지 않아요. 개월 구간별 크기·질감 안내는 아래에서 볼 수 있어요.'), btn('크기·질감 안내 보기', 'small', guideSheet),
        x.ev.newFoods.length ? h('p', { class: 'small' }, '새 식품: ' + x.ev.newFoods.join(', ')) : h('p', { class: 'small' }, '새 식품 없음'),
        x.ev.reasons.length ? h('ul', { class: 'small' }, x.ev.reasons.map(function (r) { return h('li', null, r.text); })) : h('p', { class: 'small' }, '앱 규칙에 걸린 항목 없음 (안전 보증 아님)'),
        h('p', { class: 'small muted' }, '규칙 버전 ' + R.RULESET.version)));
      if (date) b.appendChild(h('div', { class: 'btn-row' }, btn('닫기', '', s.close), usable(x) ? btn('이 메뉴로 승인', 'primary', function () { s.close(); approve(date, slot, rc); }) : null));
    });
  }

  // 승인한 식단을 계획에 넣고 쓸 개수만큼 재고에서 뺀다(이미 승인된 끼니는 먼저 되돌린다).
  function placePlan(s, date, slot, rc, ings) {
    s.plan[date] = s.plan[date] || {};
    if (s.plan[date][slot] && s.plan[date][slot].status === 'approved') restorePlan(s, s.plan[date][slot]);
    var by = s.deviceName || '보호자', now = new Date().toISOString();
    var entry = {
      recipeId: rc.id, name: rc.name, minutes: rc.minutes, steps: rc.steps.slice(), status: 'approved', totalG: rc.totalG || 0,
      ingredients: ings.map(function (i) { return { label: i.label, lotId: i.lotId, lotName: i.lotName, amount: i.amount, count: i.count, deducted: 0 }; }),
      by: by, at: now, ruleset: R.RULESET.version, history: [{ at: now, by: by, action: '승인' }]
    };
    s.plan[date][slot] = entry;
    entry.ingredients.forEach(function (i) {
      var l = i.lotId && s.lots.filter(function (x) { return x.id === i.lotId; })[0]; if (!l) return;
      i.deducted = Math.min(i.count, l.qty); l.qty = Math.round((l.qty - i.deducted) * 10) / 10; if (l.qty <= 0) { l.qty = 0; l.status = 'used'; }
    });
  }
  function approve(date, slot, rc, confirmed) {
    var c = ctx(), evals = evalLots();
    var ev = R.evaluateRecipe(rc, activeLots(), evals, c); // 승인 시점에 다시 검사
    if (ev.state === 'check' && !confirmed) { useCheckSheet(ev, function () { approve(date, slot, rc, true); }); return; }
    if (ev.state !== 'ok') { toast('승인할 수 없어요: ' + (ev.reasons.filter(function (r) { return r.level !== 'info'; })[0] || { text: '재료 확인 필요' }).text); return; }
    var ings = ev.ingredients.map(function (i, idx) { return { label: i.label, lotId: i.lot ? i.lot.id : null, lotName: i.lot ? i.lot.name : '', amount: rc.ingredients[idx].amount || '', count: rc.ingredients[idx].count || 1 }; });
    mutate(function (s) { placePlan(s, date, slot, rc, ings); });
    toast(fmtDate(date) + ' ' + slot + ' 메뉴를 승인했어요');
  }

  // 쓸 때 확인: 승인하려는 메뉴에 실제로 쓰는 재료만, 보호자가 포장을 보고 탭으로 확인한다.
  function useCheckSheet(ev, done) {
    openSheet('쓰기 전에 확인', function (b, s) {
      var evals = evalLots(), rows = [];
      b.appendChild(h('p', { class: 'small muted' }, '이 메뉴에 쓰는 재료만 물어봐요. 포장을 보고 소비기한이 남았고 상태가 괜찮은지 확인해 주세요.'));
      ev.checkItems.forEach(function (it) {
        var l = it.lot, e = evals[l.id];
        var reasons = e.reasons.filter(function (r) { return r.level === 'check'; });
        var ok = checkRow('포장을 확인했어요', false, function () { sync(); });
        rows.push({ lot: l, ok: ok });
        b.appendChild(h('div', { class: 'card' }, h('div', { class: 'row between' }, h('strong', null, l.name), h('span', { class: 'small muted' }, fmtQty(l) + ' · ' + (LOC[l.location] || ''))),
          h('ul', { class: 'small' }, reasons.map(function (r) { return h('li', null, r.text); })),
          ok.el));
      });
      var go = btn('확인했고 승인', 'primary block', function () {
        var t = today();
        s.close();
        mutate(function (st) {
          rows.forEach(function (r) {
            var l = st.lots.filter(function (x) { return x.id === r.lot.id; })[0]; if (!l) return;
            l.checkedOn = t;
          });
        });
        done();
      });
      go.disabled = true;
      function sync() { go.disabled = !rows.every(function (r) { return r.ok.input.checked; }); }
      b.appendChild(btn('모두 확인했어요', 'block', function () { rows.forEach(function (r) { r.ok.input.checked = true; }); sync(); }));
      b.appendChild(h('p', { class: 'small muted' }, '기한이 지났거나 알레르기·냉장고 온도·재냉동 문제가 있으면 확인해도 승인되지 않아요.'));
      b.appendChild(go);
    });
  }

  // ---------------- 베이스 추가 (입력 최소화) ----------------
  var BASE_PRESETS = { meat: ['소고기', '돼지고기', '닭고기', '흰살생선', '달걀', '두부'], veg: ['애호박', '당근', '브로콜리', '감자', '단호박', '시금치', '양파', '무', '가지', '고구마', '양배추'], grain: ['진밥 소분', '오트밀 큐브'], soup: ['육수 큐브', '야채 육수 큐브'], side: ['달걀찜 큐브', '두부 반찬 큐브'], fruit: ['바나나', '사과'], snack: ['고구마 간식 큐브', '과일 퓨레 큐브'] };
  var BASE_G = { grain: 70, soup: 30, meat: 20, veg: 20, side: 30, fruit: 20, snack: 30 };
  function presetName(p) { return /큐브|소분/.test(p) ? p : p + ' 큐브'; }
  // 전에 만든 베이스를 자주 만든 순서로(같은 이름은 하나로). 기간을 알 수 있는 것만 한 번에 추가할 수 있다.
  function frequentBases() {
    var m = {};
    S.lots.filter(function (l) { return l.kind === 'base'; }).forEach(function (l) {
      var k = R.normalizeName(l.name), e = m[k] || (m[k] = { n: 0, l: l });
      e.n++; if ((l.purchaseDate || '') >= (e.l.purchaseDate || '')) e.l = l;
    });
    return Object.keys(m).map(function (k) { return m[k]; }).sort(function (a, b) { return b.n - a.n || ((b.l.purchaseDate || '') > (a.l.purchaseDate || '') ? 1 : -1); });
  }
  // 질병관리청 권고: 조리한 이유식은 냉동 1주일·냉장 24시간 이내. 이를 넘기는 기간은 기본값으로 쓰지 않는다.
  function limitDays(loc) { return loc === 'fridge' ? 1 : loc === 'room' ? 999 : 7; }
  function capDays(n, loc) { return Math.min(n || 0, limitDays(loc)); }
  function daysOf(l) { return (S.settings.baseDays || {})[R.normalizeName(l.name)] || ((l.purchaseDate && l.expiry) ? R.daysBetween(l.purchaseDate, l.expiry) : 0); }
  function defaultDaysFor(cat) {
    var l = S.lots.filter(function (x) { return x.kind === 'base' && R.catOf(x) === cat && daysOf(x) > 0; }).sort(function (a, b) { return (b.purchaseDate || '') > (a.purchaseDate || '') ? 1 : -1; })[0];
    return l ? Math.min(daysOf(l), 7) : 7;
  }
  // 저장 공통 처리: 항목 만들기/고치기, 이름별 기간 기억, 금기 경고
  function saveBase(edit, f, n) {
    var savedId = null;
    mutate(function (st) {
      var cur = edit && st.lots.filter(function (x) { return x.id === edit.id; })[0];
      var full = Object.assign({ brand: '', size: '', unit: '개', expiryType: 'self', openedDate: '', useBy: '', thawDate: '', cookedDate: '', processed: false, labelChecked: false, allergens: R.detectAllergens(f.name), mayContain: [], verified: true, status: 'active', kind: 'base', expiry: R.addDays(f.purchaseDate, n), madeQty: f.qty }, f);
      if (cur) { full.mayContain = cur.mayContain || []; Object.assign(cur, full); savedId = cur.id; } else { savedId = uid(); st.lots.push(Object.assign({ id: savedId, source: 'base' }, full)); }
      st.settings.baseDays = st.settings.baseDays || {}; st.settings.baseDays[R.normalizeName(f.name)] = n;
    });
    var nl = S.lots.filter(function (x) { return x.id === savedId; })[0];
    if (nl) { var hit = R.evaluateLot(nl, ctx()).reasons.filter(function (r) { return r.code === 'restriction'; }); if (hit.length) restrictionAlert(nl, hit); }
  }
  function quickAddBase(l, n) {
    var loc = l.location || 'freezer', d = capDays(daysOf(l), loc), cut = daysOf(l) > d;
    saveBase(null, { name: l.name, qty: n, cat: R.catOf(l), cubeG: l.cubeG, location: loc, purchaseDate: today() }, d);
    toast(l.name + ' ' + n + '개를 넣었어요' + (cut ? ' (기간은 질병관리청 권고에 맞춰 ' + d + '일로)' : ''));
  }
  // 숫자 칩: 눌러서 입력칸을 채운다(직접 입력도 가능)
  function numChips(values, input, unit) {
    var box = h('div', { class: 'chips' });
    input.classList.add('num-in'); input.placeholder = '직접';
    function draw() {
      Array.prototype.slice.call(box.children).forEach(function (c) { if (c !== input) box.removeChild(c); });
      values.forEach(function (v) { box.insertBefore(chip(v + (unit || ''), String(input.value) === String(v), function () { input.value = v; draw(); }), input); });
    }
    box.appendChild(input); input.addEventListener('input', draw); draw(); box.redraw = draw; return box;
  }
  function baseSheet(prefill, edit) {
    var pf = edit ? { name: edit.name, cat: R.catOf(edit), cubeG: edit.cubeG, qty: edit.qty, days: daysOf(edit) || '', location: edit.location } : (prefill || {});
    openSheet(edit ? '베이스 수정' : '베이스 추가', function (b, s) {
      var cat = pf.cat || '', catTouched = !!pf.cat;
      var name = inp('text', pf.name || '', { placeholder: '이름 (예: 소고기 큐브)', 'aria-label': '이름' });
      var gram = inp('number', pf.cubeG || '', { min: '1', step: '1', inputmode: 'numeric', placeholder: 'g', 'aria-label': '1개당 g' });
      var qty = inp('number', pf.qty || '', { min: '1', step: '1', inputmode: 'numeric', placeholder: '개수', 'aria-label': '개수' });
      var made = inp('date', (edit && edit.purchaseDate) || today(), { max: today(), 'aria-label': '만든 날' });
      var days = inp('number', pf.days || '', { min: '1', step: '1', inputmode: 'numeric', placeholder: '일', 'aria-label': '먹일 수 있는 기간(일)' });
      var loc = select([['freezer', '냉동'], ['fridge', '냉장'], ['room', '실온']], pf.location || 'freezer', { 'aria-label': '보관 위치' });

      if (!edit && !prefill) b.appendChild(btn('화이트보드 사진으로 한꺼번에 정리', 'block', function () { s.close(); boardSheet(); }));
      // 1) 자주 만드는 베이스: 개수만 탭하면 바로 추가
      var freq = edit || prefill ? [] : frequentBases().filter(function (e) { return daysOf(e.l) > 0 && e.l.cubeG > 0; }).slice(0, 6);
      if (freq.length) {
        var ul = h('ul', { class: 'list card' });
        freq.forEach(function (e) {
          var l = e.l, hint = l.madeQty || 10, opts = [];
          [hint, 5, 10, 15].forEach(function (v) { if (opts.indexOf(v) < 0 && opts.length < 3) opts.push(v); });
          ul.appendChild(h('li', null, h('div', { class: 'row between' }, h('div', { class: 'grow' }, h('strong', null, l.name), h('div', { class: 'small muted' }, l.cubeG + 'g · ' + capDays(daysOf(l), l.location) + '일 · ' + e.n + '번 만듦')),
            h('div', { class: 'row', style: 'gap:6px' }, opts.map(function (v) { return btn(v + '개', 'small', function () { s.close(); quickAddBase(l, v); }, { 'aria-label': l.name + ' ' + v + '개 바로 추가' }); })))));
        });
        b.appendChild(h('div', { class: 'field' }, h('div', { class: 'label' }, '자주 만드는 베이스 — 개수를 누르면 바로 추가'), ul));
        b.appendChild(h('div', { class: 'label', style: 'margin-top:4px' }, '새 베이스'));
      }

      // 2) 새 베이스: 종류 → 추천 이름 → 숫자 칩
      var catBox = h('div', { class: 'chips' }), presetBox = h('div', { class: 'chips' });
      function drawPresets() {
        presetBox.textContent = '';
        (BASE_PRESETS[cat] || []).forEach(function (p) { presetBox.appendChild(chip(p, R.normalizeName(name.value) === R.normalizeName(presetName(p)), function () { pickPreset(p); })); });
      }
      function drawCat() {
        catBox.textContent = '';
        R.CATS.forEach(function (c) { catBox.appendChild(chip(c[1], cat === c[0], function () { cat = c[0]; catTouched = true; drawCat(); if (!gram.value) { gram.value = BASE_G[cat]; gchips.redraw(); } if (!days.value) { days.value = defaultDaysFor(cat); dchips.redraw(); } })); });
        drawPresets();
      }
      function pickPreset(p) {
        name.value = presetName(p); gram.value = BASE_G[cat] || gram.value; gchips.redraw();
        var d = (S.settings.baseDays || {})[R.normalizeName(name.value)] || defaultDaysFor(cat); if (d) days.value = capDays(d, loc.value); dchips.redraw(); refreshLimit();
        drawPresets(); qty.focus();
      }
      var limitNote = h('div', { class: 'small muted', style: 'margin-top:6px' });
      function refreshLimit() {
        var n = parseInt(days.value, 10), lim = limitDays(loc.value);
        var over = n > lim;
        limitNote.style.color = over ? 'var(--danger)' : '';
        limitNote.textContent = over ? '질병관리청은 조리한 이유식을 ' + (loc.value === 'fridge' ? '냉장 24시간' : '냉동 1주일') + ' 이내에 먹도록 권해요. 이 기간을 넘기면 "쓸 때 확인"이 떠요.' : '질병관리청 권고: 조리한 이유식은 냉동 1주일·냉장 24시간 이내.';
      }
      var gchips = numChips([10, 20, 30, 50, 70], gram, 'g'), qchips = numChips([5, 10, 15, 20], qty, '개'), dchips = numChips([1, 3, 5, 7], days, '일');
      days.addEventListener('input', refreshLimit); loc.addEventListener('change', refreshLimit); setTimeout(refreshLimit, 0);
      name.addEventListener('input', function () { if (!catTouched && name.value.trim()) { cat = R.guessCat(name.value); drawCat(); } else drawPresets(); });
      drawCat();
      b.appendChild(h('div', { class: 'field' }, h('div', { class: 'label' }, '종류'), catBox, presetBox));
      b.appendChild(field('이름', name));
      b.appendChild(h('div', { class: 'field' }, h('div', { class: 'label' }, '1개당 g'), gchips));
      b.appendChild(h('div', { class: 'field' }, h('div', { class: 'label' }, '개수'), qchips));
      b.appendChild(h('div', { class: 'field' }, h('div', { class: 'label' }, '먹일 수 있는 기간 (내가 정하는 기준)'), dchips, limitNote));
      b.appendChild(h('details', edit ? { open: 'open' } : null, h('summary', { class: 'small' }, '만든 날 · 보관 위치 (보통 오늘·냉동)'), h('div', { class: 'two' }, field('만든 날', made), field('보관 위치', loc))));
      b.appendChild(h('div', { class: 'btn-row' }, btn('닫기', '', s.close), btn(edit ? '저장' : '재고에 넣기', 'primary', function () {
        var nm = name.value.trim(), q = parseInt(qty.value, 10), g = parseInt(gram.value, 10), n = parseInt(days.value, 10);
        if (!nm) { toast('이름을 입력하거나 추천 이름을 누르세요'); return; }
        if (!cat) { toast('종류를 골라 주세요'); return; }
        if (!(g > 0)) { toast('1개당 g을 정해 주세요'); return; }
        if (!(q > 0)) { toast('개수를 정해 주세요'); return; }
        if (!R.parseYmd(made.value)) { toast('날짜를 확인하세요'); return; }
        if (!(n > 0)) { toast('먹일 수 있는 기간(일)을 정해 주세요'); return; }
        s.close();
        saveBase(edit, { name: nm, qty: q, cat: cat, cubeG: g, location: loc.value, purchaseDate: made.value }, n);
        toast(edit ? '고쳤어요' : '베이스를 재고에 넣었어요');
      })));
      if (edit) b.appendChild(h('div', { class: 'btn-row' }, btn('또 만들기', '', function () { s.close(); baseSheet(remakeOf(edit)); }), btn('다 씀', '', function () { s.close(); mutate(function (st) { st.lots.forEach(function (l) { if (l.id === edit.id) l.status = 'used'; }); }); }),
        btn('폐기', '', function () { s.close(); mutate(function (st) { st.lots.forEach(function (l) { if (l.id === edit.id) l.status = 'discarded'; }); }); }),
        btn('삭제', '', function () { confirmSheet('삭제할까요?', edit.name + ' 기록을 완전히 지워요.', '삭제', function () { s.close(); mutate(function (st) { st.lots = st.lots.filter(function (x) { return x.id !== edit.id; }); }); }, true); })));
    });
  }

  // ---------------- 화이트보드 사진으로 재고 정리 ----------------
  // 소분한 큐브를 적어 둔 화이트보드를 찍으면 AI가 줄마다 읽고, 앱이 현재 재고와 맞춰 확인 화면을 보여 준다.
  var GROQ_VISION_MODEL = 'qwen/qwen3.8-27b';
  function imageToDataUrl(file, maxSide) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () {
        URL.revokeObjectURL(url);
        var sc = Math.min(1, maxSide / Math.max(img.width, img.height)), cv = document.createElement('canvas');
        cv.width = Math.max(1, Math.round(img.width * sc)); cv.height = Math.max(1, Math.round(img.height * sc));
        cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
        resolve(cv.toDataURL('image/jpeg', 0.85)); // 다시 인코딩하면 촬영 위치 등 EXIF가 빠진다
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('image')); };
      img.src = url;
    });
  }
  function readBoardPhotos(files) {
    if (!S.settings.groqKey) return Promise.reject(new Error('nokey'));
    return Promise.all(files.map(function (f) { return imageToDataUrl(f, 1600); })).then(function (urls) {
      var ctl = new AbortController(), timer = setTimeout(function () { ctl.abort(); }, 45000);
      return fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST', signal: ctl.signal, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + S.settings.groqKey },
        body: JSON.stringify({ model: GROQ_VISION_MODEL, temperature: 0, max_completion_tokens: 2000, response_format: { type: 'json_object' },
          messages: [{ role: 'user', content: [{ type: 'text', text: R.buildBoardPrompt() }].concat(urls.map(function (u) { return { type: 'image_url', image_url: { url: u } }; })) }] })
      }).then(function (res) {
        clearTimeout(timer);
        if (res.status === 429) throw new Error('rate');
        if (res.status === 401 || res.status === 403) throw new Error('auth');
        if (!res.ok) throw new Error('http');
        return res.json();
      });
    }).then(function (data) {
      var j = R.extractJson(data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content);
      if (!j) throw new Error('format');
      return j;
    });
  }
  function boardRowFrom(r) {
    var cat = R.guessCat(r.name), loc = r.loc || 'freezer';
    var nm = (r.mode === 'new' && /^(meat|veg|fruit)$/.test(cat) && !/큐브|소분/.test(r.name)) ? r.name + ' 큐브' : r.name;
    var d = (S.settings.baseDays || {})[R.normalizeName(nm)] || defaultDaysFor(cat) || 7;
    return { use: true, key: r.key, name: nm, qty: r.qty || (r.have || 1), cubeG: r.cubeG || BASE_G[cat] || 20, made: r.made || '', loc: loc, cat: cat, days: capDays(d, loc), sure: r.sure, mode: r.mode, have: r.have };
  }
  function restrictionAlertMany(lots) {
    openSheet('알레르기·금기 경고', function (b, s) {
      lots.forEach(function (x) { b.appendChild(h('div', { class: 'card danger' }, h('strong', null, x.lot.name), h('ul', { class: 'small' }, x.reasons.map(function (r) { return h('li', null, r.text); })))); });
      b.appendChild(h('p', { class: 'small' }, '이 베이스는 식단 추천에서 빠지고 재고에 빨간 표시로 남아요. 원재료를 다시 확인하세요.'));
      b.appendChild(btn('알겠어요', 'primary block', s.close));
    });
  }
  // 확인 화면의 결과를 재고에 반영: 없던 것은 추가, 개수가 다르면 맞추고(줄이면 오래된 것부터), 보드에 없는 재고는 선택 시 다 씀 처리
  function applyBoard(rows, retireKeys) {
    var madeIds = [], t0 = today();
    mutate(function (st) {
      st.settings.baseDays = st.settings.baseDays || {};
      rows.filter(function (r) { return r.use && r.name.trim() && r.qty > 0; }).forEach(function (r) {
        var key = R.boardKey(r.name);
        var act = st.lots.filter(function (l) { return l.kind !== 'raw' && l.status !== 'used' && l.status !== 'discarded' && l.qty > 0 && R.boardKey(l.name) === key; })
          .sort(function (a, c) { return (a.purchaseDate || '') < (c.purchaseDate || '') ? -1 : 1; });
        var have = act.reduce(function (n, l) { return n + l.qty; }, 0);
        function add(q) {
          var nm = r.name.trim(), m = r.made || t0, id = uid();
          st.lots.push({ id: id, name: nm, brand: '', size: '', qty: q, unit: '개', cat: r.cat, cubeG: r.cubeG, location: r.loc, purchaseDate: m, expiry: R.addDays(m, r.days), expiryType: 'self', openedDate: '', useBy: '', thawDate: '', cookedDate: '', processed: false, labelChecked: false, allergens: R.detectAllergens(nm), mayContain: [], verified: true, status: 'active', kind: 'base', source: 'board', madeQty: q });
          st.settings.baseDays[R.normalizeName(nm)] = r.days; madeIds.push(id);
        }
        if (!have) add(r.qty);
        else if (r.qty > have) add(r.qty - have);
        else if (r.qty < have) {
          var cut = have - r.qty;
          act.forEach(function (l) { if (cut <= 0) return; var d = Math.min(l.qty, cut); l.qty = Math.round((l.qty - d) * 10) / 10; cut -= d; if (l.qty <= 0) { l.qty = 0; l.status = 'used'; } });
        }
      });
      (retireKeys || []).forEach(function (key) { st.lots.forEach(function (l) { if (l.kind !== 'raw' && l.status === 'active' && l.qty > 0 && R.boardKey(l.name) === key) { l.qty = 0; l.status = 'used'; } }); });
    });
    var c = ctx(), hits = S.lots.filter(function (l) { return madeIds.indexOf(l.id) >= 0; }).map(function (l) { return { lot: l, reasons: R.evaluateLot(l, c).reasons.filter(function (r) { return r.code === 'restriction'; }) }; }).filter(function (x) { return x.reasons.length; });
    if (hits.length) restrictionAlertMany(hits);
  }
  function aiKeySheet() {
    openSheet('AI 사진 읽기 설정', function (b, s) {
      var key = inp('password', S.settings.groqKey || '', { placeholder: 'Groq API 키', 'aria-label': 'Groq API 키', autocomplete: 'off' });
      b.appendChild(h('p', { class: 'small muted' }, '화이트보드 사진을 AI(Groq, 무료)가 읽을 때만 써요. console.groq.com에서 무료 키를 만들고, Data Controls에서 Zero Data Retention을 켜 두세요. 키는 가족 코드로 암호화돼 두 폰에 함께 저장돼서 한 번만 넣으면 돼요(가족 동기화를 켠 경우).'));
      b.appendChild(field('Groq API 키', key));
      b.appendChild(h('div', { class: 'btn-row' }, btn('저장', 'primary', function () { var v = key.value.trim(); s.close(); mutate(function (st) { st.settings.groqKey = v; }); toast(v ? '저장했어요' : '키를 지웠어요'); }),
        S.settings.groqKey ? btn('키 삭제', '', function () { s.close(); mutate(function (st) { st.settings.groqKey = ''; }); toast('키를 지웠어요'); }) : null));
    });
  }
  function boardSheet() {
    openSheet('화이트보드로 재고 정리', function (b, s) {
      var wrap = h('div', { class: 'stack' }); b.appendChild(wrap);
      var files = [], rows = null, missing = [], retire = false, busy = false, status = '';
      function setResult(json) {
        var rec = R.reconcileBoard(R.normalizeBoardItems(json, today()), activeLots());
        if (!rec.rows.length) { status = '목록을 찾지 못했어요. 글씨가 크게 나오도록 다시 찍어 보세요.'; return false; }
        rows = rec.rows.map(boardRowFrom); missing = rec.missing; retire = false; return true;
      }
      function errText(e) { return { nokey: 'AI 키를 먼저 넣어 주세요', rate: '무료 한도에 걸렸어요. 1분 뒤 다시 시도하세요', auth: 'AI 키가 맞지 않아요', format: 'AI 답을 읽지 못했어요. 다시 시도하세요', image: '사진을 열 수 없어요' }[e && e.message] || '읽지 못했어요. 네트워크를 확인하고 다시 시도하세요'; }
      function run() {
        busy = true; status = '사진을 읽는 중… (10~30초)'; draw();
        readBoardPhotos(files).then(function (json) { busy = false; status = ''; setResult(json); draw(); }, function (e) { busy = false; status = errText(e); draw(); });
      }
      function pick(input) {
        var f = Array.prototype.slice.call(input.files, 0, 2); input.value = '';
        if (!f.length) return;
        files = f; status = '';
        if (S.settings.groqKey && S.settings.imgConsent) run(); else draw();
      }
      function fileBtn(label, cls, capture, multiple) {
        var inpEl = h('input', { type: 'file', accept: 'image/*', style: 'display:none', 'aria-label': label, onchange: function () { pick(inpEl); } });
        if (capture) inpEl.setAttribute('capture', 'environment');
        if (multiple) inpEl.multiple = true;
        return h('label', { class: 'btn ' + cls }, label, inpEl);
      }
      function drawInput() {
        wrap.appendChild(h('p', { class: 'small muted' }, '냉동실 소분 목록을 적은 화이트보드를 찍어 주세요(글씨가 크게, 2장까지). AI가 읽고 현재 재고와 맞춰 보여 줘요. 적용 전에 확인하실 수 있어요.'));
        if (!S.settings.groqKey) {
          var key = inp('password', '', { placeholder: 'Groq API 키 붙여넣기', 'aria-label': 'Groq API 키', autocomplete: 'off' });
          wrap.appendChild(h('div', { class: 'card warn' }, h('strong', null, 'AI 키가 필요해요 (한 번만)'), h('p', { class: 'small' }, 'console.groq.com에서 무료 키를 만들어 붙여넣어 주세요. 가족 동기화를 켜 두면 다른 폰에도 함께 저장돼요.'), key,
            h('div', { class: 'btn-row' }, btn('저장', 'primary', function () { var v = key.value.trim(); if (!v) { toast('키를 붙여넣어 주세요'); return; } S.settings.groqKey = v; save(); draw(); }))));
        } else if (!S.settings.imgConsent) {
          var cons = checkRow('사진이 Groq 서버로 전송되는 것에 동의해요 (한 번만 묻고, 화이트보드 외 개인 정보가 찍히지 않게 해요)', false, function () { S.settings.imgConsent = cons.input.checked; save(); if (files.length && S.settings.imgConsent) run(); });
          wrap.appendChild(h('div', { class: 'card' }, cons.el));
        }
        wrap.appendChild(h('div', { class: 'stack' }, fileBtn('사진 찍기', 'primary block', true, false), fileBtn('앨범에서 고르기', 'block', false, true)));
        if (files.length) {
          var th = h('div', { class: 'row wrap' });
          files.forEach(function (f) { var u = URL.createObjectURL(f); th.appendChild(h('img', { src: u, alt: '선택한 사진', style: 'width:96px;height:96px;object-fit:cover;border-radius:10px;border:1px solid var(--line)', onload: function () { URL.revokeObjectURL(u); } })); });
          wrap.appendChild(th);
          if (!busy && S.settings.groqKey && S.settings.imgConsent) wrap.appendChild(btn('다시 읽기', 'block', run));
        }
        if (status) wrap.appendChild(h('div', { class: 'card ' + (busy ? '' : 'warn'), role: 'status' }, status));
        var ta = h('textarea', { rows: '4', placeholder: '외부 AI의 답(JSON)을 여기에 붙여넣기', 'aria-label': '외부 AI 답변' });
        wrap.appendChild(h('details', null, h('summary', { class: 'small' }, 'AI 키 없이 읽기 (ChatGPT 등에 직접 사진 첨부)'),
          h('p', { class: 'small muted' }, '1) 요청문을 복사해 AI 앱에 붙여넣고 사진을 첨부해요 2) 받은 답(JSON)을 아래에 붙여넣어요.'),
          btn('요청문 복사', 'small', function () { copyText(R.buildBoardPrompt(), '요청문을 복사했어요'); }), h('div', { style: 'margin-top:8px' }, ta),
          btn('답변 적용', 'block', function () { var j = R.extractJson(ta.value); if (!j) { toast('JSON을 읽지 못했어요'); return; } if (setResult(j)) draw(); else draw(); })));
        wrap.appendChild(btn('직접 입력하러 가기', 'ghost block', function () { s.close(); baseSheet(); }));
      }
      function drawReview() {
        var nNew = rows.filter(function (r) { return r.mode === 'new'; }).length, nAdj = rows.filter(function (r) { return r.mode === 'adjust'; }).length, nUnsure = rows.filter(function (r) { return !r.sure; }).length;
        wrap.appendChild(h('p', { class: 'small' }, rows.length + '줄을 읽었어요 · 새 항목 ' + nNew + ' · 개수 맞춤 ' + nAdj + (nUnsure ? ' · 확인할 것 ' + nUnsure : '') + '. 틀린 곳만 고치고 적용을 누르세요.'));
        var list = h('div', { class: 'stack' });
        rows.forEach(function (r) {
          var use = checkRow('', r.use, function () { r.use = use.input.checked; }); use.input.setAttribute('aria-label', r.name + ' 적용');
          var name = inp('text', r.name, { 'aria-label': '이름', oninput: function () { r.name = name.value; } });
          var qty = inp('number', r.qty, { min: '1', step: '1', inputmode: 'numeric', 'aria-label': r.name + ' 개수', style: 'max-width:84px', oninput: function () { r.qty = parseInt(qty.value, 10) || 0; } });
          var cat = select(R.CATS.map(function (c) { return [c[0], c[1]]; }), r.cat, { 'aria-label': '종류', onchange: function () { r.cat = cat.value; } });
          var gram = inp('number', r.cubeG, { min: '1', inputmode: 'numeric', 'aria-label': '1개당 g', oninput: function () { r.cubeG = parseInt(gram.value, 10) || r.cubeG; } });
          var made = inp('date', r.made, { max: today(), 'aria-label': '만든 날', onchange: function () { r.made = made.value; } });
          var days = inp('number', r.days, { min: '1', inputmode: 'numeric', 'aria-label': '먹일 수 있는 기간(일)', oninput: function () { r.days = parseInt(days.value, 10) || r.days; } });
          var loc = select([['freezer', '냉동'], ['fridge', '냉장'], ['room', '실온']], r.loc, { 'aria-label': '보관 위치', onchange: function () { r.loc = loc.value; } });
          var tag = r.mode === 'new' ? badge('ok', '새 항목') : r.mode === 'adjust' ? badge('hold', '개수 맞춤 ' + r.have + '→' + r.qty) : badge('', '그대로 ' + r.have + '개');
          list.appendChild(h('div', { class: 'card' }, h('div', { class: 'row' }, use.el, h('div', { class: 'grow' }, name), qty),
            h('div', { class: 'chips', style: 'margin:6px 0' }, tag, r.sure ? null : badge('hold', '확인하세요')),
            r.mode === 'new' ? h('details', null, h('summary', { class: 'small' }, '자세히 (종류·g·만든 날·기간·위치)'), h('div', { class: 'two', style: 'margin-top:8px' }, field('종류', cat), field('1개당 g', gram)), h('div', { class: 'two' }, field('만든 날(비우면 오늘)', made), field('기간(일)', days)), field('보관 위치', loc)) : null));
        });
        wrap.appendChild(list);
        if (missing.length) {
          var rt = checkRow('보드에 없는 재고 ' + missing.length + '종은 다 쓴 것으로 정리 (' + missing.slice(0, 4).map(function (m) { return m.name; }).join(', ') + (missing.length > 4 ? ' 외' : '') + ')', retire, function () { retire = rt.input.checked; });
          wrap.appendChild(h('div', { class: 'card' }, rt.el, h('p', { class: 'small muted' }, '보드가 전부일 때만 체크하세요. 체크하지 않으면 그대로 남아요.')));
        }
        wrap.appendChild(h('div', { class: 'btn-row' }, btn('다시 찍기', '', function () { rows = null; files = []; draw(); }), btn('재고에 적용', 'primary', function () {
          if (!rows.some(function (r) { return r.use && r.name.trim() && r.qty > 0; })) { toast('적용할 줄이 없어요'); return; }
          s.close(); applyBoard(rows, retire ? missing.map(function (m) { return m.key; }) : []); toast('재고에 정리했어요');
        })));
      }
      function draw() { wrap.textContent = ''; if (rows) drawReview(); else drawInput(); }
      draw();
    });
  }

  function planDetail(date, slot) {
    var p = (S.plan[date] || {})[slot]; if (!p) return;
    openSheet(fmtDate(date) + ' ' + slot, function (b, s) {
      b.appendChild(h('div', { class: 'card' }, h('h3', null, p.name), h('p', { class: 'small muted' }, p.by + ' 승인 · ' + new Date(p.at).toLocaleString('ko-KR') + ' · 규칙 ' + p.ruleset),
        h('ul', { class: 'small' }, p.ingredients.map(function (i) { return h('li', null, i.label + (i.amount ? ' · ' + i.amount : '') + (i.lotName ? ' (' + i.lotName + ')' : '')); }))));
      b.appendChild(h('div', { class: 'card' }, h('h3', null, '조리 순서'), h('ol', { style: 'padding-left:20px' }, p.steps.map(function (st) { return h('li', { style: 'margin:6px 0' }, st); }))));
      b.appendChild(h('div', { class: 'card' }, h('h3', null, '변경 이력'), p.history.map(function (x) { return h('p', { class: 'small' }, new Date(x.at).toLocaleString('ko-KR') + ' · ' + x.by + ' · ' + x.action); })));
      if (p.status === 'approved') {
        b.appendChild(h('div', { class: 'btn-row' }, btn('조리 시작', 'primary', function () { s.close(); startCook(date, slot); }),
          btn('바꾸기', '', function () { s.close(); mutate(function (st) { restorePlan(st, st.plan[date][slot]); delete st.plan[date][slot]; if (!Object.keys(st.plan[date]).length) delete st.plan[date]; }); pickMenu(date, slot); }),
          btn('삭제', '', function () { s.close(); mutate(function (st) { restorePlan(st, st.plan[date][slot]); delete st.plan[date][slot]; if (!Object.keys(st.plan[date]).length) delete st.plan[date]; }); })));
      }
    });
  }

  // ---------------- 조리 모드 ----------------
  var wakeLock = null;
  function startCook(date, slot) {
    var p = S.plan[date][slot], step = -1; // -1 = 준비 화면
    var evals = evalLots();
    var el = h('div', { class: 'full', role: 'dialog', 'aria-modal': 'true', 'aria-label': p.name + ' 조리' });
    layer.appendChild(el);
    try { if (navigator.wakeLock) navigator.wakeLock.request('screen').then(function (l) { wakeLock = l; }, function () {}); } catch (e) { /* 무시 */ }
    function end() {
      if (el.parentNode) layer.removeChild(el);
      try { if (wakeLock) { wakeLock.release(); wakeLock = null; } } catch (e) { /* 무시 */ }
    }
    function draw() {
      el.textContent = '';
      var total = p.steps.length;
      el.appendChild(h('div', { class: 'row between' }, h('strong', null, p.name), btn('나가기', 'ghost small', end)));
      el.appendChild(h('div', { class: 'progress', style: 'margin:12px 0' }, h('i', { style: 'width:' + Math.round(((step + 1) / (total + 1)) * 100) + '%' })));
      if (step < 0) {
        var warn = planBad(p);
        var newF = S.tried;
        el.appendChild(h('h2', { style: 'margin-top:4px' }, '준비'));
        if (warn.length) el.appendChild(h('div', { class: 'card danger' }, h('h3', null, '재료를 다시 확인하세요'), h('p', { class: 'small' }, warn.map(function (i) { return i.label; }).join(', ') + ' — 승인 뒤 재고 상태가 바뀌었어요. 쓰기 전에 기한과 상태를 확인하세요.')));
        el.appendChild(h('div', { class: 'card' }, h('h3', null, '재료'), h('ul', { class: 'list' }, p.ingredients.map(function (i) { return h('li', null, i.label + (i.amount ? ' · ' + i.amount : '')); }))));
        var nf = p.ingredients.filter(function (i) { return !R.foodTried(i.label, newF); }).map(function (i) { return i.label; });
        el.appendChild(h('div', { class: 'card' }, h('h3', null, '조리 전 확인'), h('ul', { class: 'small' },
          h('li', null, '질감: ' + (TEXTURES[S.child.texture] || '미설정') + ' (보호자 설정). 크기와 무르기를 맞춰 주세요. ', h('button', { type: 'button', class: 'btn ghost small', onclick: guideSheet }, '크기 안내')),
          h('li', null, '소금·설탕·간장 등으로 간하지 않아요.'),
          h('li', null, '먹이기 전에 온도를 확인하세요.'),
          nf.length ? h('li', null, '새 식품(' + nf.join(', ') + '): 오늘부터 ' + S.settings.obsDays + '일간 반응을 관찰해요.') : null)));
        el.appendChild(h('div', { class: 'btn-row' }, btn('시작', 'primary', function () { step = 0; draw(); })));
      } else {
        el.appendChild(h('div', { class: 'cook-meta' }, (step + 1) + ' / ' + total));
        el.appendChild(h('div', { class: 'cook-step', role: 'status' }, p.steps[step]));
        el.appendChild(h('div', { class: 'btn-row' }, btn('이전', '', function () { step = step - 1; draw(); }),
          step < total - 1 ? btn('다음', 'primary', function () { step++; draw(); }) : btn('조리 완료', 'primary', function () { end(); finishCook(date, slot); })));
      }
    }
    draw();
  }

  function finishCook(date, slot) {
    var p = S.plan[date][slot];
    openSheet('조리 완료', function (b, s) {
      var amount = 'normal';
      b.appendChild(h('p', { class: 'small muted' }, '재고는 식단을 승인할 때 쓸 양만큼 이미 뺐어요. 여기서는 아이가 먹은 양만 기록해요.'));
      var amt = h('div', { class: 'chips' });
      function drawAmt() { amt.textContent = ''; Object.keys(AMOUNTS).forEach(function (k) { amt.appendChild(chip(AMOUNTS[k], amount === k, function () { amount = k; drawAmt(); })); }); }
      drawAmt();
      b.appendChild(h('div', { class: 'card' }, h('h3', null, '아이가 먹은 양'), amt, h('p', { class: 'small muted' }, '정해진 양을 강요하지 않아요. 식욕과 성장 상태에 맞춰 기록만 해요.')));
      b.appendChild(h('div', { class: 'btn-row' }, btn('나중에', '', s.close), btn('저장', 'primary', function () {
        s.close();
        mutate(function (st) {
          var pp = st.plan[date][slot]; pp.status = 'cooked'; pp.history.push({ at: new Date().toISOString(), by: st.deviceName || '보호자', action: '조리 완료' });
          st.logs.push({ id: uid(), date: today(), slot: slot, menu: p.name, amount: amount, foods: p.ingredients.map(function (i) { return i.label; }) });
          if (amount !== 'refused') p.ingredients.forEach(function (i) {
            if (!R.foodTried(i.label, st.tried)) st.tried.push({ name: i.label, first: today(), status: 'observing', observeUntil: R.addDays(today(), st.settings.obsDays) });
          });
        });
        toast('기록했어요');
      })));
    });
  }

  // ---------------- 식단(주간) ----------------
  function renderPlan() {
    screen.appendChild(head('식단', '날짜를 누르면 끼니별로 정해요'));
    screen.appendChild(calendarView());
    screen.appendChild(h('div', { class: 'card' }, h('div', { class: 'row between' }, h('div', { class: 'grow' }, h('h3', null, '자동으로 식단 짜기'), h('div', { class: 'small muted' }, '재고 큐브로 하루·일주·2주치를 한 번에')), btn('짜기', 'primary small', function () { autoPlanSheet(7); }))));
    screen.appendChild(h('div', { class: 'card' }, h('h3', null, '외부 AI로 이번 주 후보 받기'),
      h('p', { class: 'small muted' }, '앱이 만든 요청문을 ChatGPT 등에 붙여넣고, 받은 답을 다시 붙여넣어요. 주 1회면 충분해요.'),
      h('div', { class: 'btn-row' }, btn('1. 요청문 만들기', 'primary', promptSheet), btn('2. 답변 붙여넣기', '', pasteSheet))));
    if (S.candidates.length) {
      var c = ctx(), evals = evalLots(), lots = activeLots();
      screen.appendChild(h('h2', null, '후보함 (' + S.candidates.length + ')'));
      S.candidates.forEach(function (rc) {
        var ev = R.evaluateRecipe(rc, lots, evals, c);
        screen.appendChild(h('div', { class: 'card' }, h('div', { class: 'row between' }, h('h3', null, rc.name), badge(ev.state === 'ok' ? 'ok' : ev.state === 'exclude' ? 'exclude' : 'hold', ev.state === 'ok' ? '추천 가능' : ev.state === 'check' ? '쓸 때 확인' : ev.state === 'exclude' ? '제외' : ev.state === 'missing' ? '재료 부족' : '확인 필요')),
          ev.state !== 'ok' && ev.state !== 'check' ? h('div', { class: 'reasons' }, ev.reasons.slice(0, 2).map(function (r) { return r.text; }).join(' / ')) : null,
          h('div', { class: 'btn-row' }, btn('자세히', '', function () { recipeDetail({ recipe: rc, ev: ev }, null, null); }),
            btn('삭제', '', function () { mutate(function (s) { s.candidates = s.candidates.filter(function (x) { return x.id !== rc.id; }); }); }))));
      });
    }
    screen.appendChild(btn('이번 주 식단 공유하기', 'block', function () {
      var lines = ['[이번 주 아기 식단]'];
      for (var k = 0; k < 7; k++) { var d = R.addDays(today(), k), dd = S.plan[d] || {}; var row = SLOTS.map(function (sl) { return dd[sl] ? sl + ' ' + dd[sl].name + (dd[sl].status === 'approved' ? '' : '(완료)') : null; }).filter(Boolean); if (row.length) lines.push(fmtDate(d) + ': ' + row.join(' / ')); }
      if (lines.length === 1) { toast('승인된 식단이 없어요'); return; }
      shareText('이번 주 아기 식단', lines.join('\n'));
    }));
  }

  // ---------------- 자동 식단·부족 예고 ----------------
  // 재고를 복사해 날짜별로 끼니를 채워 본다(기한·새 식품 규칙은 그날 기준으로 검사). 실제 재고는 바꾸지 않는다.
  function simulatePlan(startDate, days) {
    var base = ctx();
    var lots = activeLots().map(function (l) { return Object.assign({}, l); });
    var tried = S.tried.map(function (t) { return Object.assign({}, t); });
    var recent = recentMealNames(3), items = [], gaps = [];
    for (var d = 0; d < days; d++) {
      var date = R.addDays(startDate, d);
      SLOTS.forEach(function (slot) {
        var have = (S.plan[date] || {})[slot];
        if (have) { recent.push(have.name); return; }
        var c = Object.assign({}, base, { today: date, tried: tried }), evals = {};
        lots.forEach(function (l) { evals[l.id] = R.evaluateLot(l, c); });
        var pick = null;
        R.composeMenus(slot, lots, evals, { recent: recent, limit: 5 }).some(function (rc) {
          var ev = R.evaluateRecipe(rc, lots, evals, c);
          if (ev.state === 'ok' || ev.state === 'check') { pick = { recipe: rc, ev: ev }; return true; }
          return false;
        });
        if (!pick) { gaps.push({ date: date, slot: slot, missing: R.composeGaps(slot, lots, evals) }); return; }
        pick.recipe.ingredients.forEach(function (ing) { var l = lots.filter(function (x) { return x.id === ing.lotId; })[0]; if (l) l.qty = Math.max(0, l.qty - ing.count); });
        pick.ev.newFoods.forEach(function (n) { tried.push({ name: n, status: 'observing', observeUntil: R.addDays(date, S.settings.obsDays) }); });
        recent.push(pick.recipe.name);
        items.push({ date: date, slot: slot, recipe: pick.recipe, ev: pick.ev });
      });
    }
    return { items: items, gaps: gaps };
  }
  // 부족한 큐브를 종류별로 센다. 예: { '고기·생선 큐브': ['점심', '저녁'] }
  function gapSummary(gaps) {
    var m = {};
    gaps.forEach(function (g) { (g.missing.length ? g.missing : ['분량(200~220g)을 맞출 큐브']).forEach(function (k) { m[k] = m[k] || {}; m[k][g.slot] = (m[k][g.slot] || 0) + 1; }); });
    return Object.keys(m).map(function (k) { var n = 0, sl = Object.keys(m[k]); sl.forEach(function (s) { n += m[k][s]; }); return { role: k, slots: sl.join('·'), count: n }; });
  }
  function autoPlanSheet(initialDays) {
    openSheet('자동으로 식단 짜기', function (b, s) {
      var days = initialDays || 7, ack = false;
      var wrap = h('div', { class: 'stack' }); b.appendChild(wrap);
      function draw() {
        wrap.textContent = '';
        var chipsEl = h('div', { class: 'chips' });
        [[1, '하루치'], [7, '일주치'], [14, '2주치']].forEach(function (o) { chipsEl.appendChild(chip(o[1], days === o[0], function () { days = o[0]; ack = false; draw(); })); });
        wrap.appendChild(chipsEl);
        var sim = simulatePlan(today(), days), sum = gapSummary(sim.gaps), needCheck = sim.items.filter(function (x) { return x.ev.checkItems && x.ev.checkItems.length; });
        wrap.appendChild(h('p', { class: 'small' }, '오늘부터 ' + days + '일, 비어 있는 끼니 ' + (sim.items.length + sim.gaps.length) + '끼 중 ' + sim.items.length + '끼를 채웠어요. 기한·알레르기·새 식품 규칙은 그날 기준으로 검사했어요.'));
        if (sum.length) wrap.appendChild(h('div', { class: 'card warn' }, h('strong', null, '모자라는 큐브'), h('ul', { class: 'small' }, sum.map(function (g) { return h('li', null, g.role + ' — ' + g.slots + ' ' + g.count + '끼'); }))));
        var byDay = {};
        sim.items.forEach(function (x) { (byDay[x.date] = byDay[x.date] || {})[x.slot] = x.recipe.name; });
        sim.gaps.forEach(function (g) { (byDay[g.date] = byDay[g.date] || {})[g.slot] = null; });
        var ul = h('ul', { class: 'list card' });
        Object.keys(byDay).sort().forEach(function (date) {
          ul.appendChild(h('li', null, h('strong', { class: 'small' }, fmtDate(date)), SLOTS.filter(function (sl) { return sl in byDay[date]; }).map(function (sl) {
            var nm = byDay[date][sl]; return h('div', { class: 'wk-s' }, h('i', { class: 'cal-m ' + (nm ? 'plan' : '') }, sl[0]), h('span', { class: 'ellipsis ' + (nm ? '' : 'reasons') }, nm || '큐브 부족'));
          })));
        });
        if (ul.children.length) wrap.appendChild(ul); else wrap.appendChild(h('p', { class: 'muted' }, '채울 끼니가 없어요.'));
        var ok = null;
        if (needCheck.length) { ok = checkRow('쓸 때 확인이 필요한 재료(' + needCheck.length + '끼)를 확인했어요', ack, function () { ack = ok.input.checked; go2.disabled = !ack; }); wrap.appendChild(ok.el); }
        var go2 = btn(sim.items.length + '끼 승인하고 적용', 'primary block', function () {
          s.close();
          mutate(function (st) {
            sim.items.forEach(function (x) { placePlan(st, x.date, x.slot, x.recipe, x.recipe.ingredients.map(function (i) { return { label: i.label, lotId: i.lotId, lotName: i.label, amount: i.amount, count: i.count }; })); });
          });
          toast(sim.items.length + '끼를 승인했어요. 재고에서 쓸 개수를 뺐어요');
        });
        go2.disabled = !sim.items.length || (needCheck.length > 0 && !ack);
        wrap.appendChild(go2);
        wrap.appendChild(h('p', { class: 'small muted' }, '적용하면 보호자가 승인한 것으로 기록돼요. 날짜를 눌러 끼니별로 바꾸거나 지우면 재고가 돌아와요.'));
      }
      draw();
    });
  }

  // ---------------- 식단 달력 ----------------
  var calMonth = today().slice(0, 7), calWeek = today();
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function setCalView(v) { mutate(function (st) { st.settings.calView = v; }); }
  function markClass(p) { return p ? (p.status === 'cooked' ? 'done' : 'plan') : ''; }
  function calendarView() {
    var week = S.settings.calView === 'week', t = today(), box = h('div', { class: 'card' });
    var seg = h('div', { class: 'seg', role: 'group', 'aria-label': '보기 방식' }, [['month', '월간'], ['week', '주간']].map(function (o) {
      return h('button', { type: 'button', 'aria-pressed': String((o[0] === 'week') === week), onclick: function () { setCalView(o[0]); } }, o[1]);
    }));
    box.appendChild(h('div', { class: 'row between' }, seg, btn('오늘', 'small', function () { calMonth = t.slice(0, 7); calWeek = t; render(); })));
    var planned = 0, cooked = 0;
    function count(date) { var pl = S.plan[date] || {}; SLOTS.forEach(function (sl) { if (pl[sl]) { planned++; if (pl[sl].status === 'cooked') cooked++; } }); }
    if (!week) {
      var y = +calMonth.slice(0, 4), m = +calMonth.slice(5, 7), first = new Date(y, m - 1, 1).getDay(), dim = new Date(y, m, 0).getDate();
      var shift = function (n) { var d = new Date(y, m - 1 + n, 1); calMonth = d.getFullYear() + '-' + pad2(d.getMonth() + 1); render(); };
      box.appendChild(h('div', { class: 'row between', style: 'margin-top:10px' }, btn('‹', 'small', function () { shift(-1); }, { 'aria-label': '이전 달' }), h('strong', null, y + '년 ' + m + '월'), btn('›', 'small', function () { shift(1); }, { 'aria-label': '다음 달' })));
      var grid = h('div', { class: 'cal', role: 'grid', 'aria-label': y + '년 ' + m + '월 식단 달력' });
      '일월화수목금토'.split('').forEach(function (w) { grid.appendChild(h('div', { class: 'cal-w', role: 'columnheader' }, w)); });
      for (var k = 0; k < first; k++) grid.appendChild(h('div', { class: 'cal-e' }));
      for (var d = 1; d <= dim; d++) {
        (function (day) {
          var date = y + '-' + pad2(m) + '-' + pad2(day), pl = S.plan[date] || {}, label = [];
          count(date);
          var marks = SLOTS.map(function (sl) { var p = pl[sl]; label.push(sl + ' ' + (p ? (p.status === 'cooked' ? '완료' : '승인') : '없음')); return h('i', { class: 'cal-m ' + markClass(p) }, sl[0]); });
          grid.appendChild(h('button', { type: 'button', class: 'cal-d' + (date === t ? ' today' : ''), role: 'gridcell', 'aria-label': m + '월 ' + day + '일, ' + label.join(', '), onclick: function () { dayDetail(date); } },
            h('span', { class: 'cal-n' }, String(day)), h('span', { class: 'cal-ms' }, marks)));
        })(d);
      }
      box.appendChild(grid);
      box.appendChild(h('div', { class: 'small muted', style: 'margin-top:10px' }, '표시: ', h('i', { class: 'cal-m plan' }, '승인'), ' ', h('i', { class: 'cal-m done' }, '완료'), ' ', h('i', { class: 'cal-m' }, '없음')));
      box.appendChild(h('div', { class: 'small', style: 'margin-top:6px' }, m + '월 식단 ' + planned + '끼 중 완료 ' + cooked + '끼'));
    } else {
      var start = R.addDays(calWeek, -R.parseYmd(calWeek).getDay()), end = R.addDays(start, 6);
      var sh = function (n) { calWeek = R.addDays(calWeek, n * 7); render(); };
      var sd = R.parseYmd(start), ed = R.parseYmd(end);
      box.appendChild(h('div', { class: 'row between', style: 'margin-top:10px' }, btn('‹', 'small', function () { sh(-1); }, { 'aria-label': '이전 주' }),
        h('strong', null, (sd.getMonth() + 1) + '월 ' + sd.getDate() + '일 ~ ' + (ed.getMonth() + 1) + '월 ' + ed.getDate() + '일'), btn('›', 'small', function () { sh(1); }, { 'aria-label': '다음 주' })));
      var list = h('div', { class: 'stack', style: 'margin-top:10px' });
      for (var n = 0; n < 7; n++) {
        (function (date) {
          count(date);
          var pl = S.plan[date] || {};
          list.appendChild(h('button', { type: 'button', class: 'wk-d' + (date === t ? ' today' : ''), onclick: function () { dayDetail(date); } },
            h('span', { class: 'wk-h' }, fmtDate(date) + (date === t ? ' · 오늘' : '')),
            SLOTS.map(function (sl) {
              var p = pl[sl];
              return h('span', { class: 'wk-s' }, h('i', { class: 'cal-m ' + markClass(p) }, sl[0]), h('span', { class: 'ellipsis ' + (p ? '' : 'muted') }, p ? p.name : '비어 있음'));
            })));
        })(R.addDays(start, n));
      }
      box.appendChild(list);
      box.appendChild(h('div', { class: 'small', style: 'margin-top:10px' }, '이번 주 식단 ' + planned + '끼 중 완료 ' + cooked + '끼'));
    }
    return box;
  }
  function slotLine(p) {
    return (p.ingredients || []).map(function (i) { return i.label + (i.deducted ? ' ' + i.deducted + '개' : ''); }).join(' · ');
  }
  function dayDetail(date) {
    openSheet(fmtDate(date) + (date === today() ? ' · 오늘' : ''), function (b, s) {
      var wrap = h('div', { class: 'stack' }); b.appendChild(wrap);
      function draw() {
        if (!wrap.isConnected) return false;
        wrap.textContent = '';
        var day = S.plan[date] || {};
        SLOTS.forEach(function (sl) {
          var p = day[sl], tag = R.MEAL_PLAN.slots[sl].label;
          if (!p) {
            wrap.appendChild(h('div', { class: 'card' }, h('div', { class: 'row between' }, h('div', { class: 'grow' }, h('h3', null, sl + ' · ' + tag), h('div', { class: 'small muted' }, '아직 정하지 않았어요')),
              btn('메뉴 고르기', 'primary small', function () { pickMenu(date, sl); }))));
            return;
          }
          wrap.appendChild(h('div', { class: 'card' }, h('div', { class: 'row between' }, h('div', { class: 'grow' }, h('h3', null, sl + ' · ' + p.name), h('div', { class: 'small muted' }, slotLine(p) + (p.totalG ? ' · ' + p.totalG + 'g' : ''))),
            badge(p.status === 'cooked' ? 'ok' : 'hold', p.status === 'cooked' ? '완료' : '승인')),
            h('div', { class: 'btn-row' }, p.status === 'approved' ? btn('조리 시작', 'primary', function () { s.close(); startCook(date, sl); }) : btn('기록 보기', '', function () { s.close(); go('log'); }),
              btn('자세히', '', function () { planDetail(date, sl); }))));
        });
        return true;
      }
      draw(); refreshers.push(draw);
    });
  }

  function promptSheet() {
    openSheet('외부 AI에 보낼 요청문', function (b, s) {
      var count = 5, mins = 30, pslot = (SLOTS.filter(function (sl) { return !(S.plan[today()] || {})[sl]; })[0]) || '점심';
      var out = h('textarea', { readonly: true, rows: '12', 'aria-label': '요청문' });
      var info = h('p', { class: 'small muted' });
      function build() {
        var c = ctx(), evals = evalLots();
        var oks = activeLots().filter(function (l) { return evals[l.id].state === 'ok' || evals[l.id].state === 'check'; });
        if (!oks.length) { out.value = ''; info.textContent = '사용 가능한 재료가 없어요. 재고의 "확인 필요" 항목을 먼저 처리하세요.'; return; }
        var map = {}, allowed = oks.map(function (l, i) { var code = 'I' + (i + 1); map[code] = l.id; return { code: code, name: l.name + (l.size ? ' ' + l.size : ''), qty: Math.round(l.qty * 10) / 10, unit: l.unit, location: LOC[l.location], days: evals[l.id].days }; });
        out.value = R.buildRecipePrompt({ ageMonths: c.ageMonths == null ? '?' : c.ageMonths, textureLabel: TEXTURES[S.child.texture] || '보호자 미설정', allowed: allowed, triedNames: S.tried.filter(function (t) { return t.status !== 'reaction'; }).map(function (t) { return t.name; }), recent: recentMealNames(7), count: count, maxMinutes: mins, slot: pslot, sizeHint: R.sizeHintFor(c.ageMonths) });
        S.lastPrompt = { at: new Date().toISOString(), codes: map, slot: pslot }; save();
        info.textContent = '재료 ' + oks.length + '가지. 아이 이름·생년월일·알레르기 정보는 포함하지 않았어요.';
      }
      var cc = h('div', { class: 'chips' }), mc = h('div', { class: 'chips' }), sc = h('div', { class: 'chips' });
      function drawOpts() {
        cc.textContent = ''; mc.textContent = ''; sc.textContent = '';
        SLOTS.forEach(function (sl) { sc.appendChild(chip(sl + ' · ' + R.MEAL_PLAN.slots[sl].label, pslot === sl, function () { pslot = sl; drawOpts(); build(); })); });
        [3, 5, 7].forEach(function (n) { cc.appendChild(chip(n + '개', count === n, function () { count = n; drawOpts(); build(); })); });
        [20, 30, 45].forEach(function (n) { mc.appendChild(chip(n + '분 이내', mins === n, function () { mins = n; drawOpts(); build(); })); });
      }
      drawOpts();
      b.appendChild(h('div', { class: 'field' }, h('div', { class: 'label' }, '끼니 (한 끼 ' + R.MEAL_PLAN.min + '~' + R.MEAL_PLAN.max + R.MEAL_PLAN.unit + ')'), sc));
      b.appendChild(h('div', { class: 'field' }, h('div', { class: 'label' }, '메뉴 개수'), cc));
      b.appendChild(h('div', { class: 'field' }, h('div', { class: 'label' }, '조리 시간'), mc));
      b.appendChild(info); b.appendChild(out);
      b.appendChild(h('div', { class: 'btn-row' }, btn('복사하기', 'primary', function () { if (out.value) copyText(out.value, '요청문을 복사했어요. AI 앱에 붙여넣으세요.'); }), btn('공유로 보내기', '', function () { if (out.value) shareText('아기 식단 요청문', out.value); })));
      b.appendChild(h('p', { class: 'small muted' }, '사용하는 AI 앱의 설정에서 대화를 학습에 쓰지 않도록 꺼 두세요. 답을 받으면 "답변 붙여넣기"로 돌아오세요. 요청 뒤 재고가 바뀌면 승인할 때 다시 검사해요.'));
      build();
    });
  }

  var SCHEMA_HELP = '방금 답변을 설명 없이 아래 JSON 하나로만 다시 출력해 주세요. ingredients의 id는 [허용 재료]의 코드만 쓰세요.\n{"menus":[{"name":"메뉴 이름","minutes":20,"ingredients":[{"id":"I1","amount":"1/4모"}],"steps":["1단계","2단계"]}]}';
  function pasteSheet() {
    openSheet('외부 AI 답변 붙여넣기', function (b, s) {
      if (!S.lastPrompt) { b.appendChild(h('p', null, '먼저 "요청문 만들기"로 요청문을 만들어 주세요.')); return; }
      var ta = h('textarea', { rows: '8', placeholder: 'AI의 답변을 붙여넣으세요', 'aria-label': '답변' });
      var result = h('div', { class: 'stack' });
      var pending = null;
      b.appendChild(h('div', { class: 'field' }, h('label', { for: 'pasteans' }, '답변'), (ta.id = 'pasteans', ta)));
      b.appendChild(btn('검사하기', 'primary block', function () {
        result.textContent = ''; pending = null;
        var map = {};
        Object.keys(S.lastPrompt.codes).forEach(function (code) { var lot = S.lots.filter(function (l) { return l.id === S.lastPrompt.codes[code]; })[0]; if (lot) map[code] = lot; });
        var parsed = R.parseAiAnswer(ta.value, map);
        if (!parsed.ok) {
          result.appendChild(h('div', { class: 'card danger' }, h('p', null, parsed.error), btn('형식 수정 요청 복사', 'small', function () { copyText(SCHEMA_HELP, '복사했어요. AI에게 다시 보내세요.'); })));
          return;
        }
        var c = ctx(), evals = evalLots(), lots = activeLots(), good = [], rejected = parsed.rejected.map(function (r) { return { name: r.name, why: r.why }; });
        parsed.menus.forEach(function (m) {
          var rc = { id: 'c-' + uid(), name: m.name, minutes: m.minutes, ingredients: m.ingredients, steps: m.steps, source: 'ai-paste', slot: (S.lastPrompt && S.lastPrompt.slot) || '', totalG: m.totalG, dishes: m.dishes };
          var ev = R.evaluateRecipe(rc, lots, evals, c);
          if (ev.state === 'exclude') rejected.push({ name: m.name, why: ev.reasons.map(function (r) { return r.text; }) });
          else good.push({ rc: rc, ev: ev });
        });
        pending = good.map(function (g) { return g.rc; });
        result.appendChild(h('div', { class: 'card ' + (good.length ? 'ok' : 'warn') }, h('h3', null, '검사 결과'), h('p', { class: 'small' }, '후보함에 넣을 수 있음 ' + good.length + '개 · 제외 ' + rejected.length + '개')));
        good.forEach(function (g) { result.appendChild(h('div', { class: 'card' }, h('div', { class: 'row between' }, h('strong', null, g.rc.name), badge(g.ev.state === 'ok' ? 'ok' : 'hold', g.ev.state === 'ok' ? '추천 가능' : g.ev.state === 'check' ? '쓸 때 확인' : g.ev.state === 'missing' ? '재료 부족' : '확인 필요')), g.ev.state !== 'ok' && g.ev.state !== 'check' ? h('div', { class: 'reasons' }, g.ev.reasons.slice(0, 2).map(function (r) { return r.text; }).join(' / ')) : null)); });
        rejected.forEach(function (r) { result.appendChild(h('div', { class: 'card danger' }, h('strong', null, r.name + ' — 제외'), h('div', { class: 'small' }, r.why.join(' / ')))); });
        if (good.length) result.appendChild(btn('후보함에 넣기', 'primary block', function () { var add = pending; s.close(); mutate(function (st) { st.candidates = add.concat(st.candidates).slice(0, 30); }); toast('후보함에 ' + add.length + '개를 넣었어요. 승인 전에는 식단으로 확정되지 않아요.'); }));
      }));
      b.appendChild(result);
    });
  }

  // ---------------- 재고 ----------------
  var stockFilter = 'all';
  function tempLine() {
    var fr = latestTemp('fridge'), fz = latestTemp('freezer');
    var bad = (fr && fr.temp > 4) || (fz && fz.temp > -18);
    var txt = (fr || fz) ? '냉장 ' + (fr ? fr.temp + '℃' : '-') + ' · 냉동 ' + (fz ? fz.temp + '℃' : '-') : '냉장고 온도 기록 없음';
    return h('button', { type: 'button', class: 'card notice' + (bad ? ' danger' : ''), onclick: tempSheet }, h('span', { class: 'grow small' }, txt), bad ? badge('exclude', '기준 초과') : h('span', { class: 'small muted' }, '기록'), h('span', { class: 'chev', 'aria-hidden': 'true' }, '›'));
  }
  function stepLot(id, d) {
    mutate(function (st) {
      st.lots.forEach(function (l) { if (l.id !== id) return; l.qty = Math.max(0, Math.round((l.qty + d) * 10) / 10); if (l.qty <= 0) { l.qty = 0; l.status = 'used'; } });
    });
  }
  function remakeOf(l) { var d = (S.settings.baseDays || {})[R.normalizeName(l.name)] || (l.purchaseDate && l.expiry ? R.daysBetween(l.purchaseDate, l.expiry) : ''); return { name: l.name, cat: R.catOf(l), cubeG: l.cubeG, location: l.location, days: d ? capDays(d, l.location) : '' }; }
  // 왼쪽으로 밀면 "다 씀·폐기·또 만듦"이 나온다. 탭하면 수정.
  var SWIPE_W = 196;
  function lotRow(l, e) {
    var open = false, x0 = null, y0 = null, dx = 0;
    var row = h('div', { class: 'swipe-row' });
    var li = h('li', { class: 'swipe' }, h('div', { class: 'swipe-actions' },
      btn('다 씀', 'small', function () { mutate(function (st) { st.lots.forEach(function (x) { if (x.id === l.id) x.status = 'used'; }); }); }),
      btn('폐기', 'danger small', function () { mutate(function (st) { st.lots.forEach(function (x) { if (x.id === l.id) x.status = 'discarded'; }); }); }),
      btn('또 만듦', 'small', function () { baseSheet(remakeOf(l)); })), row);
    function pos(v) { row.style.transform = 'translateX(' + v + 'px)'; }
    row.addEventListener('touchstart', function (ev) { x0 = ev.touches[0].clientX; y0 = ev.touches[0].clientY; dx = 0; row.style.transition = 'none'; }, { passive: true });
    row.addEventListener('touchmove', function (ev) {
      if (x0 == null) return;
      var mx = ev.touches[0].clientX - x0, my = ev.touches[0].clientY - y0;
      if (Math.abs(mx) < Math.abs(my)) return;
      dx = mx; pos(Math.max(-SWIPE_W, Math.min(0, (open ? -SWIPE_W : 0) + mx)));
    }, { passive: true });
    row.addEventListener('touchend', function () {
      row.style.transition = ''; if (x0 == null) return; x0 = null;
      open = open ? dx < 40 : dx < -50; pos(open ? -SWIPE_W : 0);
    });
    row.appendChild(h('button', { type: 'button', class: 'lot', style: 'min-height:48px;align-items:center', onclick: function () { if (open) { open = false; pos(0); } else lotSheet(l.id); } },
      h('div', { class: 'grow' }, h('strong', { class: 'ellipsis' }, l.name),
        h('div', { class: 'small muted' }, [l.cubeG ? l.cubeG + 'g' : '', LOC[l.location] || '', e.expiryDate ? expLabel(e.days) : '기한 미입력'].filter(Boolean).join(' · ')),
        (e.state !== 'ok' && e.state !== 'check' && e.reasons.length) || e.reasons.some(function (r) { return r.code === 'cube-age'; }) ? h('div', { class: 'reasons ' + (e.state === 'exclude' ? 'bad' : '') }, e.reasons.filter(function (r) { return r.level !== 'info'; }).slice(0, 1).map(function (r) { return r.text; }).join('')) : null)));
    row.appendChild(h('div', { class: 'stepper' }, btn('−', 'small', function () { stepLot(l.id, -1); }, { 'aria-label': l.name + ' 1개 줄이기' }), h('span', { class: 'qty' }, fmtQty(l)), btn('+', 'small', function () { stepLot(l.id, 1); }, { 'aria-label': l.name + ' 1개 늘리기' })));
    return li;
  }
  function renderStock() {
    var evals = evalLots(), lots = activeLots();
    screen.appendChild(head('재고', lots.length + '종', h('div', { class: 'row', style: 'gap:6px' }, iconBtn(ICON_CAM, '화이트보드 사진으로 정리', boardSheet), btn('+ 베이스', 'primary small', function () { baseSheet(); }))));
    screen.appendChild(tempLine());
    var counts = { hold: 0, soon: 0 };
    lots.forEach(function (l) { var e = evals[l.id]; if (e.state === 'hold') counts.hold++; if (e.soon || e.expired) counts.soon++; });
    if (lots.length) {
      var sum = gapSummary(simulatePlan(today(), 7).gaps);
      if (sum.length) screen.appendChild(h('button', { type: 'button', class: 'card notice warn', onclick: function () { autoPlanSheet(7); } },
        h('span', { class: 'grow small' }, '이번 주 모자랄 큐브: ' + sum.map(function (g) { return g.role.replace(/ 큐브.*$/, '').replace(/\(.*\)/, ''); }).join(', ')), h('span', { class: 'chev', 'aria-hidden': 'true' }, '›')));
    }
    var chips = h('div', { class: 'chips', role: 'group', 'aria-label': '재고 필터' });
    [['all', '전체'], ['soon', '임박·경과 ' + counts.soon], ['hold', '확인 필요 ' + counts.hold]].forEach(function (f) { chips.appendChild(chip(f[1], stockFilter === f[0], function () { stockFilter = f[0]; render(); })); });
    screen.appendChild(chips);
    var shown = lots.filter(function (l) {
      var e = evals[l.id];
      if (stockFilter === 'hold') return e.state === 'hold';
      if (stockFilter === 'soon') return e.soon || e.expired;
      return true;
    }).sort(function (a, b) {
      var ea = evals[a.id].expiryDate || '9999', eb = evals[b.id].expiryDate || '9999';
      return ea < eb ? -1 : ea > eb ? 1 : 0;
    });
    if (!shown.length) {
      screen.appendChild(h('div', { class: 'empty' }, h('p', null, lots.length ? '해당하는 재고가 없어요.' : '아직 재고가 없어요.'), lots.length ? null : btn('베이스 추가', 'primary', function () { baseSheet(); })));
      return;
    }
    R.CATS.forEach(function (c) {
      var inCat = shown.filter(function (l) { return R.catOf(l) === c[0]; });
      if (!inCat.length) return;
      screen.appendChild(h('h2', null, c[1]));
      var ul = h('ul', { class: 'list card' });
      inCat.forEach(function (l) { ul.appendChild(lotRow(l, evals[l.id])); });
      screen.appendChild(ul);
    });
    screen.appendChild(h('p', { class: 'small muted' }, '+ − 로 개수를 맞추고, 왼쪽으로 밀면 "다 씀·폐기"가 나와요. 식단을 승인하면 쓸 개수는 자동으로 빠져요.'));
  }

  function lotSheet(id) {
    var lot = S.lots.filter(function (l) { return l.id === id; })[0];
    if (lot) baseSheet(null, lot);
  }

  // ---------------- 기록 ----------------
  function renderLog() {
    screen.appendChild(pageHead('기록', '섭취·새 식품·반응'));
    screen.appendChild(h('div', { class: 'card', style: 'border-color:#e9b8b2' }, h('div', { class: 'row between' }, h('div', null, h('strong', null, '응급 증상이 의심돼요'), h('div', { class: 'small muted' }, '호흡곤란·축 처짐·입술/혀 붓기')), btn('응급 안내', 'danger', emergencySheet))));
    var obs = observing();
    if (obs.length) {
      screen.appendChild(h('h2', null, '새 식품 관찰 중'));
      obs.forEach(function (t) {
        screen.appendChild(h('div', { class: 'card' }, h('strong', null, t.name), h('div', { class: 'small muted' }, '처음 먹은 날 ' + fmtDate(t.first) + ' · ' + fmtDate(t.observeUntil) + '까지 관찰'),
          h('div', { class: 'btn-row' }, btn('이상 없음, 관찰 종료', '', function () { mutate(function (s) { s.tried.forEach(function (x) { if (x.name === t.name) { x.status = 'ok'; } }); }); }), btn('반응 기록', 'primary', function () { reactionSheet(t.name); }))));
      });
    }
    screen.appendChild(h('div', { class: 'btn-row' }, btn('먹은 것 기록', 'primary', mealSheet), btn('반응 기록', '', function () { reactionSheet(''); })));
    screen.appendChild(h('div', { class: 'btn-row' }, btn('병원 상담용 요약', '', summarySheet)));
    screen.appendChild(h('h2', null, '최근 기록'));
    var items = S.logs.map(function (l) { return { date: l.date, kind: 'meal', l: l, id: l.id }; }).concat(S.reactions.map(function (r) { return { date: r.date, kind: 'reaction', l: r, id: r.id }; }))
      .sort(function (a, c) { return a.date < c.date ? 1 : a.date > c.date ? -1 : 0; }).slice(0, 20);
    if (!items.length) screen.appendChild(h('div', { class: 'empty' }, '아직 기록이 없어요.'));
    else {
      var ul = h('ul', { class: 'list card' });
      items.forEach(function (it) {
        ul.appendChild(h('li', null, it.kind === 'meal'
          ? h('div', { class: 'row between' }, h('div', { class: 'grow' }, h('strong', null, it.l.menu), h('div', { class: 'small muted' }, fmtDate(it.l.date) + ' ' + (it.l.slot || ''))), badge(it.l.amount === 'refused' ? 'hold' : 'ok', AMOUNTS[it.l.amount] || ''))
          : h('div', null, h('div', { class: 'row between' }, h('strong', null, '반응: ' + it.l.food), badge('exclude', '반응')), h('div', { class: 'small muted' }, fmtDate(it.l.date) + ' · ' + it.l.symptoms.join(', ')), it.l.note ? h('div', { class: 'small' }, it.l.note) : null)));
      });
      screen.appendChild(ul);
    }
  }

  function mealSheet() {
    openSheet('먹은 것 기록', function (b, s) {
      var slot = SLOTS[1], amount = 'normal';
      var menu = inp('text', '', { placeholder: '예: 두부 채소 진밥' });
      var sc = h('div', { class: 'chips' }), ac = h('div', { class: 'chips' });
      function draw() { sc.textContent = ''; ac.textContent = ''; SLOTS.forEach(function (x) { sc.appendChild(chip(x, slot === x, function () { slot = x; draw(); })); }); Object.keys(AMOUNTS).forEach(function (k) { ac.appendChild(chip(AMOUNTS[k], amount === k, function () { amount = k; draw(); })); }); }
      draw();
      b.appendChild(h('div', { class: 'field' }, h('div', { class: 'label' }, '끼니'), sc)); b.appendChild(field('메뉴·음식', menu)); b.appendChild(h('div', { class: 'field' }, h('div', { class: 'label' }, '먹은 양'), ac));
      b.appendChild(btn('저장', 'primary block', function () {
        if (!menu.value.trim()) { toast('음식을 입력하세요'); return; }
        s.close(); mutate(function (st) { st.logs.push({ id: uid(), date: today(), slot: slot, menu: menu.value.trim(), amount: amount, foods: [] }); });
      }));
    });
  }

  function emergencySheet() {
    openSheet('응급 안내', function (b, s) {
      b.appendChild(h('div', { class: 'card danger' }, h('h3', null, '이런 증상이면 지금 119'), h('p', null, '호흡곤란, 쌕쌕거림, 축 처짐·의식 흐림, 입술·혀·목 붓기, 실신'),
        h('a', { class: 'btn danger block', href: 'tel:119' }, '119에 전화')));
      b.appendChild(h('div', { class: 'card' }, h('h3', null, '아나필락시스 응급처치 (질병관리청)'),
        h('ol', { style: 'padding-left:20px' }, ['가능한 원인을 제거하거나 중단합니다.', '평평한 곳에 눕히고 의식·맥박·호흡을 확인합니다.', '119에 신속히 연락하고 주변에 도움을 요청합니다.', '자가주사용 에피네프린이 있으면 허벅지 바깥쪽에 근육주사합니다.', '다리를 올려 심장과 뇌로 가는 혈액을 유지합니다.', '증상이 좋아져도 2차 반응이 올 수 있으니 반드시 응급실로 갑니다.'].map(function (x) { return h('li', { style: 'margin:6px 0' }, x); })),
        h('p', { class: 'small muted' }, '응급처치 뒤 6~12시간 이내에 후기 반응이 나타날 수 있어요.'), srcLink('kdcaAnaphylaxis')));
      b.appendChild(h('div', { class: 'card danger' }, h('h3', null, '음식이 목에 걸렸을 때 (질식)'),
        h('p', { class: 'small' }, '아이가 말을 못 하고, 얼굴이 자주색으로 변하거나 헐떡거리는 소리를 내면 기도가 막혔다고 의심하고 즉시 119에 신고한 뒤 119의 지시에 따라 응급처치를 합니다.'),
        h('p', { class: 'small' }, h('strong', null, '영유아: '), '① 얼굴을 아래로 향하게 하고 손 아랫부분으로 등을 5회 두드림 ② 얼굴을 위로 향하게 하고 가슴 중앙을 중지와 약지로 깊게 5번 누름 ③ 이물질이 나올 때까지 두 동작을 반복'),
        h('p', { class: 'small' }, h('strong', null, '유아: '), '① 보호자가 무릎을 세워 허벅지에 아이를 엎드리게 함 ② 등을 두드리거나 명치를 압박'),
        h('p', { class: 'small' }, '손가락을 입에 넣으면 절대 안 됩니다. 아이의 월령에 맞는 방법은 119 안내를 따르세요.'), srcLink('mfdsChokeGuide')));
      b.appendChild(h('p', { class: 'small muted' }, '이 앱은 진단하지 않아요. 증상이 가볍더라도 반복되면 먹은 음식과 시간을 기록해 의료진과 상담하세요.'));
    });
  }

  function reactionSheet(food) {
    openSheet('반응 기록', function (b, s) {
      var foodIn = inp('text', food, { placeholder: '의심되는 음식' }), note = h('textarea', { rows: '3', 'aria-label': '메모' }), picked = [];
      var warn = h('div');
      var sym = h('div');
      SYMPTOMS.forEach(function (x) {
        var c = checkRow(x.text, false, function () {
          picked = SYMPTOMS.filter(function (y) { return y.cb.input.checked; }); x.cb = c;
          var severe = picked.some(function (y) { return y.level === 'severe'; });
          warn.textContent = '';
          if (severe) warn.appendChild(h('div', { class: 'card danger' }, h('h3', null, '지금 119에 연락하세요'), h('p', { class: 'small' }, '호흡곤란·축 처짐·입술/혀 붓기는 응급일 수 있어요. 먼저 원인을 멈추고 119에 전화한 뒤 이 기록은 나중에 남겨도 돼요.'), h('a', { class: 'btn danger block', href: 'tel:119' }, '119에 전화')));
          else if (picked.length) warn.appendChild(h('div', { class: 'card warn' }, h('p', { class: 'small' }, '증상이 반복되거나 걱정되면 의료진과 상담하세요. 앱은 진단하지 않고 같은 음식을 다시 먹이도록 권하지 않아요.')));
        });
        x.cb = c; sym.appendChild(c.el);
      });
      b.appendChild(warn); b.appendChild(field('음식', foodIn));
      b.appendChild(h('div', { class: 'field' }, h('div', { class: 'label' }, '증상'), sym)); b.appendChild(field('메모 (먹은 시각, 증상이 시작된 시간 등)', note));
      b.appendChild(h('div', { class: 'btn-row' }, btn('응급 안내', '', emergencySheet), btn('저장', 'primary', function () {
        var f = foodIn.value.trim(); var syms = SYMPTOMS.filter(function (y) { return y.cb.input.checked; });
        if (!f || !syms.length) { toast('음식과 증상을 선택하세요'); return; }
        s.close();
        mutate(function (st) {
          st.reactions.push({ id: uid(), date: today(), food: f, symptoms: syms.map(function (y) { return y.text; }), note: note.value.trim(), severe: syms.some(function (y) { return y.level === 'severe'; }) });
          st.tried.forEach(function (x) { if (x.name === f) { x.status = 'reaction'; } });
          if (!st.restrictions.some(function (r) { return r.type === 'text' && r.text === f; })) st.restrictions.push({ id: uid(), type: 'text', text: f, kind: 'suspected', basis: '보호자 관찰', note: '반응 기록에서 자동 등록 (' + today() + ')', active: true });
          st.restrictionsReviewed = true;
        });
        toast('기록했고, 이 음식은 추천에서 제외했어요. 의료진 상담을 권해요.');
      })));
    });
  }

  // ---------------- 설정 ----------------
  // ---------------- 설정 (iOS 설정 앱식 목록) ----------------
  function iosRow(label, value, onclick, danger) {
    return h('li', null, h('button', { type: 'button', class: 'lot ios-row', onclick: onclick }, h('span', { class: 'grow' + (danger ? ' danger-text' : '') }, label),
      value ? h('span', { class: 'small muted' }, value) : null, h('span', { class: 'chev', 'aria-hidden': 'true' }, '›')));
  }
  function iosGroup(title, rows, footer) {
    var d = h('div', null, title ? h('h2', null, title) : null, h('ul', { class: 'list card' }, rows));
    if (footer) d.appendChild(h('p', { class: 'small muted foot' }, footer));
    return d;
  }
  function renderSettings() {
    screen.appendChild(pageHead('설정'));
    var c = ctx();
    screen.appendChild(iosGroup('', [iosRow('아이 프로필', (S.child.nick || '우리 아이') + (c.ageMonths != null ? ' · ' + c.ageMonths + '개월' : ''), function () { profileSheet(false); })]));
    screen.appendChild(iosGroup('식단', [
      iosRow('간식 끼니', S.settings.snack ? '사용' : '사용 안 함', function () { mutate(function (st) { st.settings.snack = !st.settings.snack; }); refreshSlots(); render(); toast(S.settings.snack ? '간식 끼니를 켰어요 (과일·간식 큐브 1개)' : '간식 끼니를 껐어요'); })],
      '아침 오트밀 · 점심 식판식(밥+국+고기+야채, 반찬은 선택) · 저녁 한 그릇 · 한 끼 200~220g. 간식은 켜면 과일·간식 큐브 1개로 짜요.'));
    screen.appendChild(iosGroup('안전', [
      iosRow('알레르기·금기', S.restrictions.length ? S.restrictions.length + '개' : (S.restrictionsReviewed ? '없음' : '미확인'), restrictionsSheet),
      iosRow('먹어본 식품', S.tried.length + '개', triedSheet),
      iosRow('월령별 먹이는 방법', '', guideSheet),
      iosRow('안전 규칙·출처·안내', '', rulesSheet)]));
    screen.appendChild(iosGroup('데이터', [
      iosRow('AI 사진 읽기(화이트보드)', S.settings.groqKey ? '키 있음' : '키 없음', aiKeySheet),
      iosRow('가족 동기화', S.sync && S.sync.code ? (S.sync.status === '동기화됨' && S.sync.last ? agoText(S.sync.last) : (S.sync.status || '연결됨')) : '꺼짐', syncSheet),
      iosRow('백업·복원', S.settings.lastBackup ? agoText(S.settings.lastBackup) : '백업 없음', backupSheet),
      iosRow('모든 데이터 삭제', '', function () { confirmSheet('모두 삭제할까요?', '프로필, 재고, 기록이 모두 지워지고 되돌릴 수 없어요. 먼저 백업을 내보내는 걸 권해요.', '삭제', function () { try { localStorage.removeItem(KEY); } catch (e) { /* 무시 */ } S = defaults(); render(); profileSheet(true); }, true); }, true)],
      '두 휴대폰 사이의 실시간 동기화는 아직 없어요. 백업 파일로 옮겨요.'));
  }
  // 시트가 열려 있는 동안 상태가 바뀌면 같은 시트를 다시 그린다.
  function liveSheet(title, draw) {
    openSheet(title, function (b, s) {
      var wrap = h('div', { class: 'stack' }); b.appendChild(wrap);
      function run() { if (!wrap.isConnected) return false; wrap.textContent = ''; draw(wrap, s); return true; }
      run(); refreshers.push(run);
    });
  }
  function restrictionsSheet() {
    liveSheet('알레르기·금기·선호', function (w) {
      if (!S.restrictions.length) w.appendChild(h('p', { class: 'small muted' }, S.restrictionsReviewed ? '등록된 항목이 없어요 (없음으로 확인함).' : '아직 등록하지 않았어요.'));
      else {
        var ul = h('ul', { class: 'list card' });
        S.restrictions.forEach(function (r) {
          ul.appendChild(h('li', null, h('button', { type: 'button', class: 'lot', onclick: function () { restrictionSheet(r); } }, h('div', { class: 'grow' }, h('strong', null, R.restrictionLabel(r)), h('div', { class: 'small muted' }, R.KIND_LABEL[r.kind] + (r.basis ? ' · ' + r.basis : '') + (r.note ? ' · ' + r.note : ''))), r.active === false ? badge('', '꺼짐') : badge(r.kind === 'dislike' ? '' : 'exclude', r.kind === 'dislike' ? '비선호' : '제외'))));
        });
        w.appendChild(ul);
      }
      w.appendChild(h('div', { class: 'btn-row' }, btn('추가', 'primary', function () { restrictionSheet(); }), !S.restrictionsReviewed && !S.restrictions.length ? btn('없음 확인', '', function () { mutate(function (st) { st.restrictionsReviewed = true; }); }) : null));
      w.appendChild(h('p', { class: 'small muted' }, '아직 반응이 없다면 비워 두세요. 새 음식을 먹고 이상이 생겨 "반응 기록"을 남기면 그 음식이 이 목록에 자동으로 들어가고 추천에서 빠져요. 의료진 진단을 받으면 구분을 "진단된 알레르기"로 바꿀 수 있어요.'));
    });
  }
  function triedSheet() {
    liveSheet('먹어본 식품', function (w) {
      w.appendChild(h('p', { class: 'small muted' }, '새 식품 판정에 쓰여요. 눌러서 목록에서 뺄 수 있어요.'));
      var chipsEl = h('div', { class: 'chips' });
      S.tried.forEach(function (t) { chipsEl.appendChild(chip(t.name + (t.status === 'observing' ? ' (관찰)' : t.status === 'reaction' ? ' (반응)' : ''), t.status !== 'reaction', function () { confirmSheet('목록에서 뺄까요?', t.name + ' 을(를) 먹어본 식품에서 뺍니다.', '빼기', function () { mutate(function (s) { s.tried = s.tried.filter(function (x) { return x !== t && x.name !== t.name; }); }); }); })); });
      w.appendChild(chipsEl);
      var add = inp('text', '', { placeholder: '식품 이름', 'aria-label': '먹어본 식품 추가' });
      w.appendChild(h('div', { class: 'row' }, add, btn('추가', 'small', function () { var v = add.value.trim(); if (v) mutate(function (s) { if (!R.foodTried(v, s.tried)) s.tried.push({ name: v, first: '', status: 'ok' }); }); })));
    });
  }
  function backupSheet() {
    openSheet('백업·복원', function (b) {
      b.appendChild(h('p', { class: 'small' }, S.settings.lastBackup ? '마지막 백업: ' + agoText(S.settings.lastBackup) : '아직 백업한 적이 없어요.'));
      b.appendChild(h('div', { class: 'btn-row' }, btn('백업 내보내기', 'primary', exportData), btn('백업 가져오기', '', importSheet)));
      b.appendChild(btn('달력에 반복 백업 알림 추가', 'block', icsReminder));
      b.appendChild(h('p', { class: 'small muted' }, '일주일에 한 번쯤 백업하세요. 공유 시트에서 "파일에 저장"을 고르면 iCloud Drive에 저장돼요. 앱을 열지 않아도 달력이 알려줘요(홈 화면 앱에서 파일이 열리는지는 기기에서 확인이 필요해요).'));
      b.appendChild(h('p', { class: 'small muted' }, '저장 공간 보호: ' + (S.settings.persisted ? '요청이 허용됐어요.' : '허용되지 않았거나 확인하지 못했어요. 브라우저가 공간이 부족할 때 앱 데이터를 지울 수 있으니 정기 백업을 꼭 해 주세요.')));
    });
  }

  function profileSheet(first) {
    openSheet(first ? '처음 설정' : '아이 프로필', function (b, s) {
      var nick = inp('text', S.child.nick, { placeholder: '별명(선택)' });
      var birth = inp('date', S.child.birth, { max: today() });
      var tex = select([['', '선택하세요']].concat(Object.keys(TEXTURES).map(function (k) { return [k, TEXTURES[k]]; })), S.child.texture);
      var me = inp('text', S.deviceName, { placeholder: '예: 엄마' });
      b.appendChild(field('아이 별명', nick)); b.appendChild(field('생년월일', birth, '월령 계산에만 쓰고 외부로 보내지 않아요.'));
      b.appendChild(field('지금 먹는 질감', tex, '월령으로 정하지 않고 실제로 먹는 질감을 보호자가 골라 주세요. 월령별 크기·질감 안내는 저장 후 "먹이는 방법"에서 볼 수 있어요.'));
      b.appendChild(field('이 기기 사용자 이름', me, '식단 승인 기록에 표시돼요.'));
      var tried = (S.tried || []).map(function (t) { return t.name; });
      var tc = h('div', { class: 'chips' });
      if (first) {
        b.appendChild(h('div', { class: 'field' }, h('div', { class: 'label' }, '이미 먹어 본 식품 (해당되는 것만 눌러요)'), tc));
        var draw = function () { tc.textContent = ''; COMMON_FOODS.forEach(function (f) { tc.appendChild(chip(f, tried.indexOf(f) >= 0, function () { tried = tried.indexOf(f) >= 0 ? tried.filter(function (x) { return x !== f; }) : tried.concat(f); draw(); })); }); }; draw();
        b.appendChild(h('p', { class: 'small muted' }, '알레르기·금기는 저장한 뒤 오늘 화면에서 등록해요.'));
      }
      b.appendChild(btn('저장', 'primary block', function () {
        if (!birth.value || !R.parseYmd(birth.value)) { toast('생년월일을 입력하세요'); return; }
        if (!tex.value) { toast('현재 질감을 선택하세요'); return; }
        s.close();
        mutate(function (st) {
          st.child = { nick: nick.value.trim(), birth: birth.value, texture: tex.value }; st.deviceName = me.value.trim(); st.setupDone = true;
          if (first) tried.forEach(function (f) { if (!R.foodTried(f, st.tried)) st.tried.push({ name: f, first: '', status: 'ok' }); });
        });
      }));
    }, { locked: first });
  }

  function restrictionSheet(r) {
    var isNew = !r;
    var d = r ? Object.assign({}, r) : { id: uid(), type: 'allergen', key: 'egg', text: '', kind: 'diagnosed', basis: '의료진 진단', note: '', active: true };
    openSheet(isNew ? '제한 추가' : '제한 수정', function (b, s) {
      var kind = select(Object.keys(R.KIND_LABEL).map(function (k) { return [k, R.KIND_LABEL[k]]; }), d.kind);
      var typeSel = select([['allergen', '알레르기 유발물질 19종에서 고르기'], ['text', '직접 입력']], d.type);
      var key = select(R.ALLERGENS.map(function (a) { return [a.key, a.label]; }), d.key);
      var text = inp('text', d.text, { placeholder: '예: 돼지고기, 곶감' });
      var basis = select([['의료진 진단', '의료진 진단'], ['보호자 관찰', '보호자 관찰'], ['가족 방침·종교', '가족 방침·종교'], ['선호', '선호']], d.basis);
      var note = inp('text', d.note, { placeholder: '메모(선택)' });
      var act = checkRow('적용 중', d.active !== false, function () {});
      var keyF = field('유발물질', key), textF = field('식품', text);
      function sync() { keyF.style.display = typeSel.value === 'allergen' ? '' : 'none'; textF.style.display = typeSel.value === 'text' ? '' : 'none'; }
      typeSel.addEventListener('change', sync);
      b.appendChild(field('구분', kind, '진단·의심·상담 필요·금기는 추천에서 제외돼요. "의료진 상담 필요"는 상담 전까지 추천하지 않아요.'));
      b.appendChild(field('종류', typeSel)); b.appendChild(keyF); b.appendChild(textF); sync();
      b.appendChild(field('근거', basis)); b.appendChild(field('메모', note)); b.appendChild(act.el);
      if (!isNew && (d.kind === 'suspected' || d.kind === 'consult')) b.appendChild(btn('의료진 진단을 받았어요 → 진단으로 바꾸기', 'block', function () { kind.value = 'diagnosed'; basis.value = '의료진 진단'; toast('구분을 바꿨어요. 저장을 눌러 확정하세요'); }));
      b.appendChild(h('div', { class: 'btn-row' }, btn('저장', 'primary', function () {
        var item = { id: d.id, type: typeSel.value, key: key.value, text: text.value.trim(), kind: kind.value, basis: basis.value, note: note.value.trim(), active: act.input.checked };
        if (item.type === 'text' && !item.text) { toast('식품 이름을 입력하세요'); return; }
        s.close();
        setTimeout(function () { var hits = activeLots().filter(function (l) { return R.evaluateLot(l, ctx()).reasons.some(function (r) { return r.code === 'restriction'; }); }); if (hits.length) toast('이 금기에 해당하는 베이스 ' + hits.length + '개: ' + hits.slice(0, 2).map(function (l) { return l.name; }).join(', ') + ' — 재고에 빨간 표시로 남아요'); }, 400);
        mutate(function (st) { var i = st.restrictions.map(function (x) { return x.id; }).indexOf(item.id); if (i >= 0) st.restrictions[i] = item; else st.restrictions.push(item); st.restrictionsReviewed = true; });
      }), isNew ? null : btn('삭제', '', function () { confirmSheet('삭제할까요?', '이 제한을 지우면 해당 식품이 다시 추천될 수 있어요.', '삭제', function () { s.close(); mutate(function (st) { st.restrictions = st.restrictions.filter(function (x) { return x.id !== d.id; }); }); }, true); })));
    });
  }

  function rulesSheet() {
    openSheet('안전 규칙과 출처', function (b) {
      b.appendChild(h('div', { class: 'card warn' }, h('strong', null, '안전 안내'), h('p', { class: 'small' }, '"사용 가능"·"쓸 때 확인" 표시는 앱이 입력된 정보와 규칙으로 확인한 결과이며 안전을 보증하지 않습니다. 최종 판단은 보호자와 의료진이 합니다. 식단 구성(아침 오트밀·점심 식판식·저녁 한 그릇, 한 끼 200~220g)과 큐브 보관 기간은 보호자가 정한 기준이며 공식 수치가 아닙니다.')));
      b.appendChild(h('p', { class: 'small muted' }, '규칙 버전 ' + R.RULESET.version + ' · 확인일 ' + R.RULESET.checkedOn + '. "원문 대조 필요"는 2차 자료로 확인해 공식 원문과 비교하기 전인 항목이에요. 앱은 진단이나 의료 판단을 하지 않아요.'));
      R.RULES.forEach(function (r) {
        b.appendChild(h('div', { class: 'card' }, h('div', { class: 'row between' }, h('strong', null, r.type), r.src && R.SRC[r.src].verify ? badge('hold', '원문 대조 필요') : null),
          h('p', { class: 'small', style: 'margin-top:6px' }, r.text), h('p', { class: 'small' }, h('strong', null, '앱 적용: '), r.app), r.src ? srcLink(r.src) : h('span', { class: 'small muted' }, '공식 수치 없음'), r.src2 ? srcLink(r.src2) : null));
      });
    });
  }

  function exportData() {
    var data = JSON.stringify(Object.assign({}, S, { settings: Object.assign({}, S.settings, { groqKey: '' }), sync: { code: '', rev: 0, last: '', status: '' } }), null, 1);
    var name = 'baby-meal-backup-' + today() + '.json';
    function done() { S.settings.lastBackup = new Date().toISOString(); save(); render(); toast('백업했어요 (AI 키는 제외)'); }
    try {
      var file = new File([data], name, { type: 'application/json' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        // 공유 시트에서 "파일에 저장"(iCloud Drive 등)을 고르면 완료로 기록한다. 취소하면 기록하지 않는다.
        navigator.share({ files: [file], title: '아기 식단 백업' }).then(done, function () { /* 취소 */ });
        return;
      }
    } catch (e) { /* 아래 다운로드로 */ }
    var a = h('a', { href: URL.createObjectURL(new Blob([data], { type: 'application/json' })), download: name });
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    done();
  }
  function backupDue() {
    var every = S.settings.backupEveryDays;
    if (!every || !S.setupDone) return null;
    var base = S.settings.lastBackup || S.createdAt || new Date().toISOString();
    var days = Math.floor((Date.now() - new Date(base).getTime()) / 86400000);
    return days >= every ? days : null;
  }
  function icsReminder() {
    var every = S.settings.backupEveryDays || 7, d = new Date();
    d.setDate(d.getDate() + 1);
    function p2(n) { return (n < 10 ? '0' : '') + n; }
    var stamp = d.getFullYear() + p2(d.getMonth() + 1) + p2(d.getDate());
    var rule = every <= 3 ? 'FREQ=DAILY;INTERVAL=' + every : every === 7 ? 'FREQ=WEEKLY' : every === 14 ? 'FREQ=WEEKLY;INTERVAL=2' : 'FREQ=MONTHLY';
    var ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//baby-meal//KO', 'BEGIN:VEVENT', 'UID:babymeal-backup-' + uid() + '@local', 'DTSTAMP:' + stamp + 'T000000Z',
      'DTSTART:' + stamp + 'T200000', 'RRULE:' + rule, 'SUMMARY:아기 식단 앱 백업', 'DESCRIPTION:앱 > 설정 > 백업 내보내기 > 파일에 저장', 'BEGIN:VALARM', 'TRIGGER:PT0S', 'ACTION:DISPLAY', 'DESCRIPTION:아기 식단 앱 백업', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
    var a = h('a', { href: URL.createObjectURL(new Blob([ics], { type: 'text/calendar' })), download: 'baby-meal-backup-reminder.ics' });
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    toast('달력 파일을 열어 "추가"를 눌러 주세요');
  }
  function importSheet() {
    openSheet('백업 가져오기', function (b, s) {
      b.appendChild(h('p', { class: 'small muted' }, '가져오면 이 기기의 현재 데이터가 백업 내용으로 바뀌어요.'));
      var file = h('input', { type: 'file', accept: 'application/json,.json', 'aria-label': '백업 파일' });
      var ta = h('textarea', { rows: '4', placeholder: '또는 백업 내용을 붙여넣기', 'aria-label': '백업 내용' });
      b.appendChild(file); b.appendChild(ta);
      b.appendChild(btn('가져오기', 'primary block', function () {
        function apply(text) {
          var o; try { o = JSON.parse(text); } catch (e) { toast('파일을 읽지 못했어요'); return; }
          if (!o || o.v !== 1 || !Array.isArray(o.lots)) { toast('이 앱의 백업 파일이 아니에요'); return; }
          var keep = S.settings.groqKey, keepSync = S.sync;
          s.close();
          S = Object.assign(defaults(), o); S.child = Object.assign(defaults().child, o.child); S.settings = Object.assign(defaults().settings, o.settings, { groqKey: keep });
          S.sync = keepSync; S.meta = o.meta && o.meta.t ? o.meta : defaults().meta; lastSer = null;
          save(); render(); toast('가져왔어요');
        }
        if (file.files[0]) { var fr = new FileReader(); fr.onload = function () { apply(String(fr.result)); }; fr.readAsText(file.files[0]); }
        else if (ta.value.trim()) apply(ta.value);
        else toast('파일을 선택하거나 내용을 붙여넣으세요');
      }));
    });
  }


  // AI가 돌려준 상품 목록을 확인 화면용 줄로 바꾼다.
  // ---------------- 냉장고 온도 ----------------
  function tempSheet() {
    openSheet('냉장고 온도 기록', function (b, s) {
      var fr = inp('text', '', { inputmode: 'decimal', placeholder: '예: 3.5', 'aria-label': '냉장 온도(℃)' });
      var fz = inp('text', '', { inputmode: 'decimal', placeholder: '예: 18', 'aria-label': '냉동 온도(영하 숫자만)' });
      function chips(target, vals, fmt) {
        var c = h('div', { class: 'chips', style: 'margin-top:8px' });
        vals.forEach(function (v) { c.appendChild(chip(fmt(v), false, function () { target.value = String(Math.abs(v)); })); });
        return c;
      }
      b.appendChild(h('div', { class: 'field' }, h('label', { for: 'tfr' }, '냉장실 (℃)'), (fr.id = 'tfr', fr), chips(fr, [2, 3, 4, 5, 6, 8], function (v) { return v + '℃'; })));
      b.appendChild(h('div', { class: 'field' }, h('label', { for: 'tfz' }, '냉동실 (영하 ℃, 숫자만 입력: 18 → -18℃)'), (fz.id = 'tfz', fz), chips(fz, [-15, -18, -20, -22, -25], function (v) { return v + '℃'; })));
      b.appendChild(h('p', { class: 'small muted' }, 'iPhone 숫자 키패드에는 마이너스가 없어서 냉동은 숫자만 넣고 자동으로 영하로 저장해요. 한쪽만 입력해도 돼요.'));
      b.appendChild(btn('저장', 'primary block', function () {
        var out = [];
        function num(v) { var n = parseFloat(String(v).replace(',', '.').replace(/[^0-9.\-]/g, '')); return isNaN(n) ? null : n; }
        var a = fr.value.trim() ? num(fr.value) : undefined, c = fz.value.trim() ? num(fz.value) : undefined;
        if (a === null || (a !== undefined && (a < 0 || a > 25))) { toast('냉장 온도는 0~25℃ 사이로 입력하세요'); return; }
        if (c === null || (c !== undefined && Math.abs(c) > 40)) { toast('냉동 온도는 숫자만(예: 18) 입력하세요'); return; }
        if (a === undefined && c === undefined) { toast('온도를 입력하세요'); return; }
        var at = new Date().toISOString();
        if (a !== undefined) out.push({ id: uid(), loc: 'fridge', temp: Math.round(a * 10) / 10, at: at, by: S.deviceName || '' });
        if (c !== undefined) out.push({ id: uid(), loc: 'freezer', temp: -Math.abs(Math.round(c * 10) / 10), at: at, by: S.deviceName || '' });
        s.close();
        mutate(function (st) { st.temps = st.temps.concat(out).slice(-200); });
        var bad = out.filter(function (t) { return (t.loc === 'fridge' && t.temp > 4) || (t.loc === 'freezer' && t.temp > -18); });
        toast(bad.length ? '기준을 넘었어요. 해당 위치 재고를 "확인 필요"로 보류했어요. 온도를 낮춘 뒤 다시 측정하세요.' : '기록했어요');
      }));
      var hist = S.temps.slice().sort(function (x, y) { return x.at < y.at ? 1 : -1; }).slice(0, 8);
      if (hist.length) {
        var ul = h('ul', { class: 'list card' });
        hist.forEach(function (t) {
          ul.appendChild(h('li', null, h('div', { class: 'row between' }, h('span', { class: 'small' }, (t.loc === 'fridge' ? '냉장 ' : '냉동 ') + t.temp + '℃ · ' + new Date(t.at).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })),
            btn('삭제', 'ghost small', function () { s.close(); mutate(function (st) { st.temps = st.temps.filter(function (x) { return x.id !== t.id; }); }); }))));
        });
        b.appendChild(h('h3', null, '최근 기록')); b.appendChild(ul);
      }
      b.appendChild(srcLink('mfdsFridge'));
    });
  }

  // ---------------- 월령별 먹이는 방법 ----------------
  function guideSheet() {
    var age = ctx().ageMonths;
    openSheet('먹이는 방법 가이드', function (b) {
      b.appendChild(h('div', { class: 'card' }, h('h3', null, age == null ? '월령 미설정' : '지금 ' + age + '개월'),
        h('p', { class: 'small' }, '공식 자료 문장을 월령 구간별로 보여줘요. 출처 대부분이 어린이집 단체급식 기준이라 가정에서는 아이의 발달과 보호자 판단에 맞춰 조절하세요. 질감은 월령으로 자동 결정하지 않고, 설정에서 보호자가 고른 값(' + (TEXTURES[S.child.texture] || '미설정') + ')만 써요.')));
      if (age == null || age < 12 || age > 35) {
        b.appendChild(h('div', { class: 'card warn' }, h('p', { class: 'small' }, age == null ? '생년월일을 먼저 설정하세요.' : '이 가이드는 12~35개월 자료만 담고 있어요. ' + age + '개월 구간의 안내는 확인하지 못했어요(데이터 없음). 이유식 단계 자료를 별도로 확인하세요.')));
        return;
      }
      var rows = R.guideFor(age);
      R.GUIDE_TOPICS.forEach(function (topic) {
        var items = rows.filter(function (g) { return g.topic === topic; });
        if (!items.length) return;
        var ul = h('ul', { class: 'list' });
        items.forEach(function (g) {
          ul.appendChild(h('li', null, h('div', null, g.text), g.note ? h('div', { class: 'small', style: 'margin-top:4px;color:var(--warn)' }, g.note) : null,
            h('div', { class: 'small muted', style: 'margin-top:4px' }, badge('', g.min + '~' + g.max + '개월'), ' ', srcLink(g.src))));
        });
        b.appendChild(h('div', { class: 'card' }, h('h3', { style: 'margin-bottom:8px' }, topic), ul));
      });
      b.appendChild(h('div', { class: 'btn-row' }, btn('응급 안내(질식 포함)', 'danger', emergencySheet)));
    });
  }

  // ---------------- 병원 상담용 요약 ----------------
  function summarySheet() {
    var c = ctx(), lines = ['[아기 식사·반응 요약] ' + c.today + ' 기준', '- 월령: ' + (c.ageMonths == null ? '미설정' : c.ageMonths + '개월') + ' (생년월일은 포함하지 않음)'];
    var intro = S.tried.filter(function (t) { return t.first; }).sort(function (a, b2) { return a.first < b2.first ? -1 : 1; });
    lines.push('- 새 식품 도입 이력: ' + (intro.length ? intro.map(function (t) { return t.name + '(' + t.first + (t.status === 'observing' ? ', 관찰 중' : t.status === 'reaction' ? ', 반응' : '') + ')'; }).join(', ') : '기록 없음'));
    var rx = S.reactions.slice().sort(function (a, b2) { return a.date < b2.date ? -1 : 1; });
    lines.push('- 반응 기록: ' + (rx.length ? '' : '없음'));
    rx.forEach(function (r) { lines.push('  · ' + r.date + ' ' + r.food + ' — ' + r.symptoms.join(', ') + (r.note ? ' / ' + r.note : '')); });
    var rs = S.restrictions.filter(function (r) { return r.active !== false; });
    lines.push('- 등록된 제한: ' + (rs.length ? rs.map(function (r) { return R.restrictionLabel(r) + '(' + R.KIND_LABEL[r.kind] + ')'; }).join(', ') : '없음'));
    lines.push('※ 보호자가 앱에 기록한 내용이며 진단이 아닙니다.');
    var text = lines.join('\n');
    openSheet('병원 상담용 요약', function (b) {
      b.appendChild(h('p', { class: 'small muted' }, '진료 때 보여주거나 메시지로 보낼 수 있어요. 아이 이름과 생년월일은 넣지 않았어요.'));
      b.appendChild(h('textarea', { readonly: true, rows: '12', 'aria-label': '요약' }, text));
      b.appendChild(h('div', { class: 'btn-row' }, btn('복사', 'primary', function () { copyText(text, '복사했어요'); }), btn('공유', '', function () { shareText('아기 식사·반응 요약', text); })));
    });
  }

  // ---------------- 가족 동기화 (iPhone·Android) ----------------
  // 폰이 데이터를 가족 코드로 암호화해 서버에 올리고, 다른 폰은 받아서 항목별로 병합한다.
  // 서버는 암호문만 저장하므로 내용을 읽을 수 없다. 같은 항목을 동시에 고치면 나중에 고친 쪽이 이긴다.
  var SYNC_URL = 'https://baby-meal-sync.onrender.com';
  var syncing = false, syncTimer = null, applyingRemote = false, lastSer = null, keyCache = {};
  function syncUrl() { return (S.sync && S.sync.url) || SYNC_URL; }
  function entitiesOf(st) {
    var m = {};
    m['child'] = st.child; m['flags'] = { restrictionsReviewed: !!st.restrictionsReviewed }; m['basedays'] = (st.settings && st.settings.baseDays) || {}; m['ai'] = { key: (st.settings && st.settings.groqKey) || '' };
    st.lots.forEach(function (l) { m['lot:' + l.id] = l; });
    Object.keys(st.plan || {}).forEach(function (d) { Object.keys(st.plan[d]).forEach(function (sl) { m['plan:' + d + '|' + sl] = st.plan[d][sl]; }); });
    st.restrictions.forEach(function (r) { m['res:' + r.id] = r; });
    st.tried.forEach(function (t) { m['tried:' + R.normalizeName(t.name)] = t; });
    st.logs.forEach(function (x) { m['log:' + x.id] = x; });
    st.reactions.forEach(function (x) { m['rx:' + x.id] = x; });
    st.temps.forEach(function (x) { m['temp:' + x.id] = x; });
    st.candidates.forEach(function (x) { m['cand:' + x.id] = x; });
    return m;
  }
  function serialize(m) { var o = {}; Object.keys(m).forEach(function (k) { o[k] = JSON.stringify(m[k]); }); return o; }
  // 저장할 때마다 바뀐 항목에 시각을 찍고, 지워진 항목은 삭제 표시(tombstone)를 남긴다.
  function stampChanges() {
    S.meta = S.meta || { t: {}, del: {} };
    var ser = serialize(entitiesOf(S)), now = Date.now();
    if (lastSer && !applyingRemote) {
      Object.keys(ser).forEach(function (k) { if (lastSer[k] !== ser[k]) { S.meta.t[k] = now; delete S.meta.del[k]; } });
      Object.keys(lastSer).forEach(function (k) { if (!(k in ser)) { S.meta.del[k] = now; delete S.meta.t[k]; } });
    } else if (!lastSer) {
      Object.keys(ser).forEach(function (k) { if (!S.meta.t[k]) S.meta.t[k] = 1; });
    }
    lastSer = ser;
  }
  function mergeRemote(rem) {
    var local = entitiesOf(S), t = S.meta.t, del = S.meta.del, keys = {};
    [Object.keys(local), Object.keys(rem.ents), Object.keys(del), Object.keys(rem.del || {})].forEach(function (arr) { arr.forEach(function (k) { keys[k] = 1; }); });
    var out = { ents: {}, t: {}, del: {} };
    Object.keys(keys).forEach(function (k) {
      var le = k in local, re = k in rem.ents, lt = le ? (t[k] || 1) : 0, rt = re ? ((rem.t || {})[k] || 1) : 0;
      var dt = Math.max(del[k] || 0, (rem.del || {})[k] || 0);
      if (dt > Math.max(lt, rt)) { out.del[k] = dt; return; }
      if (!le && !re) return;
      if (le && lt >= rt) { out.ents[k] = local[k]; out.t[k] = lt; } else { out.ents[k] = rem.ents[k]; out.t[k] = rt; }
    });
    return out;
  }
  function sameStamps(a, b) {
    var ka = Object.keys(a.t || {}), kb = Object.keys(b.t || {});
    if (ka.length !== kb.length) return false;
    for (var i = 0; i < ka.length; i++) if (a.t[ka[i]] !== (b.t || {})[ka[i]]) return false;
    var da = Object.keys(a.del || {}), db = Object.keys(b.del || {});
    if (da.length !== db.length) return false;
    for (var j = 0; j < da.length; j++) if (a.del[da[j]] !== (b.del || {})[da[j]]) return false;
    return true;
  }
  function applyMerged(m) {
    var ents = m.ents, order = function (arr, prefix, idf) {
      var have = {}, out = [];
      arr.forEach(function (x) { var k = prefix + idf(x); if (ents[k]) { out.push(ents[k]); have[k] = 1; } });
      Object.keys(ents).filter(function (k) { return k.indexOf(prefix) === 0 && !have[k]; }).sort().forEach(function (k) { out.push(ents[k]); });
      return out;
    };
    S.child = Object.assign(defaults().child, ents['child'] || S.child);
    if (ents['flags']) S.restrictionsReviewed = !!ents['flags'].restrictionsReviewed;
    S.settings.baseDays = ents['basedays'] || S.settings.baseDays || {};
    if (ents['ai']) S.settings.groqKey = ents['ai'].key || '';
    S.lots = order(S.lots, 'lot:', function (x) { return x.id; });
    S.restrictions = order(S.restrictions, 'res:', function (x) { return x.id; });
    S.tried = order(S.tried, 'tried:', function (x) { return R.normalizeName(x.name); });
    S.logs = order(S.logs, 'log:', function (x) { return x.id; });
    S.reactions = order(S.reactions, 'rx:', function (x) { return x.id; });
    S.temps = order(S.temps, 'temp:', function (x) { return x.id; });
    S.candidates = order(S.candidates, 'cand:', function (x) { return x.id; });
    S.plan = {};
    Object.keys(ents).filter(function (k) { return k.indexOf('plan:') === 0; }).forEach(function (k) { var p = k.slice(5).split('|'); (S.plan[p[0]] = S.plan[p[0]] || {})[p[1]] = ents[k]; });
    S.meta = { t: m.t, del: m.del };
    applyingRemote = true; try { save(); } finally { applyingRemote = false; }
  }
  // --- 암호화 (AES-GCM, 키는 가족 코드에서 PBKDF2로 만든다) ---
  function b64(buf) { var s = '', b = new Uint8Array(buf); for (var i = 0; i < b.length; i++) s += String.fromCharCode(b[i]); return btoa(s); }
  function unb64(str) { var s = atob(str), b = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); return b; }
  function hex(buf) { return Array.prototype.map.call(new Uint8Array(buf), function (x) { return (x < 16 ? '0' : '') + x.toString(16); }).join(''); }
  function syncKeys(code) {
    if (keyCache[code]) return keyCache[code];
    var enc = new TextEncoder(), sub = crypto.subtle;
    keyCache[code] = sub.digest('SHA-256', enc.encode('babymeal-id:' + code)).then(function (idBuf) {
      return sub.importKey('raw', enc.encode(code), 'PBKDF2', false, ['deriveKey']).then(function (base) {
        return sub.deriveKey({ name: 'PBKDF2', salt: enc.encode('babymeal-sync-v1'), iterations: 100000, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
      }).then(function (key) { return { id: hex(idBuf), key: key }; });
    });
    return keyCache[code];
  }
  function encryptJson(key, obj) {
    var iv = crypto.getRandomValues(new Uint8Array(12));
    return crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, key, new TextEncoder().encode(JSON.stringify(obj))).then(function (ct) {
      var all = new Uint8Array(12 + ct.byteLength); all.set(iv, 0); all.set(new Uint8Array(ct), 12); return b64(all);
    });
  }
  function decryptJson(key, blob) {
    var all = unb64(blob);
    return crypto.subtle.decrypt({ name: 'AES-GCM', iv: all.slice(0, 12) }, key, all.slice(12)).then(function (pt) { return JSON.parse(new TextDecoder().decode(pt)); });
  }
  function syncFetch(method, id, body) {
    var ctl = new AbortController(), timer = setTimeout(function () { ctl.abort(); }, 60000); // 무료 서버는 깨어나는 데 시간이 걸릴 수 있다
    return fetch(syncUrl() + '/v1/state/' + id, { method: method, signal: ctl.signal, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined })
      .then(function (res) { clearTimeout(timer); return res.json().then(function (j) { return { status: res.status, json: j }; }); }, function (e) { clearTimeout(timer); throw e; });
  }
  function setSyncStatus(txt, ok) { S.sync.status = txt; if (ok) S.sync.last = new Date().toISOString(); try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* 무시 */ } }
  function syncNow() {
    if (!S.sync || !S.sync.code || syncing) return Promise.resolve();
    if (!(window.crypto && crypto.subtle)) { setSyncStatus('이 브라우저는 동기화를 지원하지 않아요'); return Promise.resolve(); }
    syncing = true; var before = JSON.stringify(S.meta && S.meta.t);
    return syncKeys(S.sync.code).then(function (k) {
      var attempt = 0;
      function round() {
        return syncFetch('GET', k.id).then(function (r) {
          var haveRemote = r.status === 200 && r.json.blob;
          return (haveRemote ? decryptJson(k.key, r.json.blob) : Promise.resolve({ ents: {}, t: {}, del: {} })).then(function (rem) {
            var merged = mergeRemote(rem); applyMerged(merged);
            if (haveRemote && sameStamps(rem, merged)) { S.sync.rev = r.json.rev; return; }
            return encryptJson(k.key, { v: 1, ents: merged.ents, t: merged.t, del: merged.del }).then(function (blob) {
              return syncFetch('PUT', k.id, { baseRev: haveRemote ? r.json.rev : 0, blob: blob }).then(function (p) {
                if (p.status === 200) { S.sync.rev = p.json.rev; return; }
                if (p.status === 409 && ++attempt < 4) return round();
                throw new Error('push ' + p.status);
              });
            });
          });
        });
      }
      return round();
    }).then(function () {
      setSyncStatus('동기화됨', true);
      if (JSON.stringify(S.meta && S.meta.t) !== before && !sheetStack.length) render();
    }).catch(function (e) {
      setSyncStatus(e && e.name === 'OperationError' ? '가족 코드가 맞지 않아요' : '연결하지 못했어요 (나중에 다시 시도해요)');
    }).then(function () { syncing = false; });
  }
  function scheduleSync(ms) {
    if (!S.sync || !S.sync.code) return;
    clearTimeout(syncTimer); syncTimer = setTimeout(syncNow, ms == null ? 3000 : ms);
  }
  function newFamilyCode() {
    var al = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', b = crypto.getRandomValues(new Uint8Array(16)), s = '';
    for (var i = 0; i < 16; i++) s += al[b[i] % al.length];
    return s;
  }
  function fmtCode(c) { return c.replace(/(.{4})(?=.)/g, '$1-'); }
  function normCode(v) { return String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); }
  function syncSheet() {
    liveSheet('가족 동기화', function (w, s) {
      var on = !!(S.sync && S.sync.code);
      w.appendChild(h('p', { class: 'small muted' }, '두 휴대폰(iPhone·Android)의 재고·식단·기록을 같은 가족 코드로 맞춰요. 데이터는 코드로 암호화돼 서버에는 암호문만 저장돼요.'));
      if (!on) {
        w.appendChild(btn('새 가족 코드 만들기', 'primary block', function () {
          var code = newFamilyCode();
          mutate(function (st) { st.sync = Object.assign(st.sync || {}, { code: code, rev: 0, last: '', status: '' }); });
          syncNow().then(function () { render(); });
          toast('가족 코드를 만들었어요. 다른 폰에서 이 코드를 입력하세요');
        }));
        var inCode = inp('text', '', { placeholder: 'XXXX-XXXX-XXXX-XXXX', 'aria-label': '가족 코드', autocapitalize: 'characters', autocomplete: 'off' });
        w.appendChild(h('div', { class: 'card' }, h('strong', null, '이미 만든 코드가 있어요'), h('div', { class: 'field', style: 'margin-top:8px' }, inCode),
          btn('코드로 연결', 'block', function () {
            var c = normCode(inCode.value);
            if (c.length !== 16) { toast('코드는 16자예요 (예: XXXX-XXXX-XXXX-XXXX)'); return; }
            mutate(function (st) { st.sync = Object.assign(st.sync || {}, { code: c, rev: 0, last: '', status: '' }); });
            syncNow().then(function () { toast(S.sync.status || ''); render(); });
          }), h('p', { class: 'small muted' }, '이 폰에 이미 있는 데이터는 가족 데이터와 합쳐져요(지워지지 않아요).')));
      } else {
        w.appendChild(h('div', { class: 'card' }, h('div', { class: 'small muted' }, '가족 코드'), h('div', { class: 'code' }, fmtCode(S.sync.code)),
          h('div', { class: 'btn-row' }, btn('복사', '', function () { copyText(fmtCode(S.sync.code), '코드를 복사했어요'); }), btn('공유', '', function () { shareText('아기 식단 가족 코드', fmtCode(S.sync.code)); })),
          h('p', { class: 'small muted' }, '이 코드를 아는 사람은 가족 데이터를 볼 수 있어요. 가족에게만 보내세요.')));
        w.appendChild(h('div', { class: 'card' }, h('div', { class: 'row between' }, h('strong', null, S.sync.status || '아직 동기화하지 않았어요'), S.sync.last ? h('span', { class: 'small muted' }, agoText(S.sync.last)) : null),
          h('div', { class: 'btn-row' }, btn('지금 동기화', 'primary', function () { syncNow().then(function () { render(); }); }),
            btn('연결 해제', '', function () { confirmSheet('연결을 끊을까요?', '이 폰의 데이터는 그대로 두고 동기화만 멈춰요. 서버의 가족 데이터는 남아 있어요.', '끊기', function () { mutate(function (st) { st.sync = Object.assign(st.sync || {}, { code: '', rev: 0, last: '', status: '' }); }); }, true); }))));
      }
      w.appendChild(h('p', { class: 'small muted' }, '같은 항목을 두 폰에서 동시에 고치면 나중에 고친 쪽이 남아요. 무료 서버라 첫 동기화는 1분쯤 걸릴 수 있어요.'));
    });
  }

  function stampInit() {
    S.meta = S.meta || { t: {}, del: {} };
    var ser = serialize(entitiesOf(S));
    Object.keys(ser).forEach(function (k) { if (!S.meta.t[k]) S.meta.t[k] = 1; });
    lastSer = ser;
  }
  stampInit();

  // ---------------- 시작 ----------------
  function maybeNotify() {
    try {
      if (!S.settings.notify || !('Notification' in window) || Notification.permission !== 'granted' || S.settings.lastNotified === today()) return;
      var ws = warnings().filter(function (w) { return w.level === 'danger' || /임박/.test(w.text); });
      if (!ws.length) return;
      S.settings.lastNotified = today(); save();
      var title = '아기 식단', opts = { body: ws[0].text, icon: 'icons/icon-192.png' };
      if (navigator.serviceWorker && navigator.serviceWorker.ready) navigator.serviceWorker.ready.then(function (reg) { reg.showNotification(title, opts); });
      else new Notification(title, opts);
    } catch (e) { /* 무시 */ }
  }

  render();
  if (!S.setupDone) profileSheet(true);
  maybeNotify();
  try {
    if (S.setupDone && navigator.storage && navigator.storage.persist) navigator.storage.persist().then(function (ok) { if (S.settings.persisted !== ok) { S.settings.persisted = ok; save(); } });
  } catch (e) { /* 무시 */ }
  document.addEventListener('visibilitychange', function () { if (!document.hidden) { render(); maybeNotify(); scheduleSync(300); } });
  window.addEventListener('online', function () { scheduleSync(500); });
  setInterval(function () { if (!document.hidden) scheduleSync(0); }, 45000);
  scheduleSync(800);
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(function () { /* 오프라인 캐시 없이 동작 */ });
})();
