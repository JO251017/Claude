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
    { id: 'stock', label: '재고', icon: '<rect x="5" y="2" width="14" height="20" rx="2"/><path d="M5 10h14M9 6v2M9 13v3"/>' },
    { id: 'log', label: '기록', icon: '<path d="M5 4h14v16H5z"/><path d="M9 9h6M9 13h6M9 17h3"/>' },
    { id: 'settings', label: '설정', icon: '<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>' }
  ];

  // ---------------- 상태 ----------------
  function defaults() {
    return {
      v: 1, setupDone: false, deviceName: '',
      child: { nick: '', birth: '', texture: '' },
      restrictions: [], restrictionsReviewed: false, tried: [], lots: [], aliases: {},
      candidates: [], plan: {}, logs: [], reactions: [], lastPrompt: null,
      temps: [], shelfHistory: {}, createdAt: new Date().toISOString(),
      settings: { groqKey: '', obsDays: 3, notify: false, lastNotified: '', tempEveryDays: 7, labelMode: 'easy', imgConsent: false, backupEveryDays: 7, lastBackup: '', backupSnooze: '', persisted: false, estimateExpiry: true, produceDays: 0, learnShelf: true, baseDays: {} }
    };
  }
  var S = load();
  function load() {
    var d = defaults();
    try {
      var raw = localStorage.getItem(KEY);
      if (!raw) return d;
      var o = JSON.parse(raw);
      var m = Object.assign(d, o);
      m.child = Object.assign(defaults().child, o.child);
      m.settings = Object.assign(defaults().settings, o.settings);
      return m;
    } catch (e) {
      try { localStorage.setItem(KEY + '.corrupt', localStorage.getItem(KEY) || ''); } catch (e2) { /* 무시 */ }
      return d;
    }
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(S)); }
    catch (e) { toast('저장 공간이 부족하거나 저장이 막혀 있습니다. 백업을 내려받아 주세요.'); }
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
      temps: { fridge: latestTemp('fridge'), freezer: latestTemp('freezer') }, labelMode: S.settings.labelMode === 'strict' ? 'strict' : 'easy', estimateExpiry: S.settings.estimateExpiry !== false,
      produceDays: S.settings.produceDays, shelfHistory: S.shelfHistory, learnShelf: S.settings.learnShelf !== false
    };
  }
  function agoText(iso) {
    var ms = Date.now() - new Date(iso).getTime();
    var h = Math.floor(ms / 3600000);
    if (h < 1) return '방금';
    if (h < 24) return h + '시간 전';
    return Math.floor(h / 24) + '일 전';
  }
  // 재고 = 베이스·남은 재료·직접 넣은 것. 장보기에서 가져온 원재료(kind 'raw')는 메모일 뿐이라 추천·판정에 쓰지 않는다.
  function activeLots() { return S.lots.filter(function (l) { return l.kind !== 'raw' && l.status !== 'used' && l.status !== 'discarded' && l.qty > 0; }); }
  function rawLots() { return S.lots.filter(function (l) { return l.kind === 'raw' && l.status !== 'used' && l.status !== 'discarded' && l.qty > 0; }); }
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
    return allRecipes().filter(function (rc) { return !slot || !rc.slot || rc.slot === slot; }).map(function (rc) {
      var ev = R.evaluateRecipe(rc, lots, evals, c), score = ev.soonCount * 3;
      ev.ingredients.forEach(function (i) { if (i.lot && evals[i.lot.id] && evals[i.lot.id].days != null && evals[i.lot.id].days <= 5) score += 1; });
      if (recent.indexOf(rc.name) >= 0) score -= 5;
      if (ev.state === 'check') score -= 1;
      ev.ingredients.forEach(function (i) { if (i.lot && i.lot.leftoverOn) score += 2; });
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
        var bad = (p.ingredients || []).filter(function (i) { return i.lotId && (!evals[i.lotId] || ['hold', 'exclude', 'gone'].indexOf(evals[i.lotId].state) >= 0); });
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
  }
  function head(title, sub, action) {
    return h('div', { class: 'page-head' }, h('div', null, h('h1', null, title), sub ? h('div', { class: 'sub' }, sub) : null), action || null);
  }

  // ---------------- 오늘 ----------------
  function renderToday() {
    var c = ctx();
    var age = c.ageMonths == null ? '' : ' · ' + c.ageMonths + '개월';
    screen.appendChild(head('오늘', fmtDate(c.today) + age, btn('먹이는 방법', 'small', guideSheet)));
    var bd = backupDue();
    if (bd != null && S.settings.backupSnooze !== c.today) {
      screen.appendChild(h('div', { class: 'card warn' }, h('h3', null, '백업할 때가 됐어요'),
        h('p', { class: 'small' }, S.settings.lastBackup ? '마지막 백업이 ' + bd + '일 전이에요.' : '아직 백업한 적이 없어요. 휴대폰을 바꾸거나 앱 데이터가 지워지면 기록이 사라질 수 있어요.'),
        h('div', { class: 'btn-row' }, btn('지금 백업', 'primary', exportData), btn('내일 알려줘', '', function () { mutate(function (st) { st.settings.backupSnooze = today(); }); }))));
    }

    if (!S.restrictionsReviewed && !S.restrictions.length) {
      screen.appendChild(h('div', { class: 'card warn' }, h('h3', null, '알레르기·금기를 먼저 확인해 주세요'),
        h('p', { class: 'small' }, '진단된 알레르기, 의심되는 반응, 가족 금기를 등록하면 추천 전에 검사합니다. 없다면 "없음 확인"을 눌러 주세요.'),
        h('div', { class: 'btn-row' }, btn('추가하기', 'primary', function () { restrictionSheet(); }),
          btn('없음 확인', '', function () { mutate(function (s) { s.restrictionsReviewed = true; }); }))));
    }
    var ws = warnings();
    if (ws.length) {
      var wc = h('div', { class: 'card ' + (ws.some(function (w) { return w.level === 'danger'; }) ? 'danger' : 'warn') }, h('h3', null, '확인이 필요해요'));
      var ul = h('ul', { class: 'list' });
      ws.forEach(function (w) { ul.appendChild(h('li', null, h('button', { type: 'button', class: 'lot', onclick: function () { go(w.go); } }, h('span', { class: 'grow small' }, w.text), badge('', '보기')))); });
      wc.appendChild(ul); screen.appendChild(wc);
    }
    var obs = observing();
    if (obs.length) {
      screen.appendChild(h('div', { class: 'card' }, h('h3', null, '새 식품 관찰 중'),
        obs.map(function (t) { return h('p', { class: 'small' }, t.name + ' — ' + fmtDate(t.observeUntil) + '까지 관찰. 이 기간에는 다른 새 식품이 든 메뉴를 추천하지 않아요.'); })));
    }

    screen.appendChild(h('h2', null, '오늘 식단'));
    var day = S.plan[c.today] || {};
    SLOTS.forEach(function (sl) { screen.appendChild(slotCard(c.today, sl, day[sl])); });

    var emptySlot = SLOTS.filter(function (sl) { return !day[sl]; })[0];
    var ranked = rankAll(emptySlot), oks = ranked.filter(usable);
    if (emptySlot) {
      screen.appendChild(h('h2', null, '추천 후보 · ' + emptySlot + ' (' + R.MEAL_PLAN.slots[emptySlot].label + ')'));
      if (!oks.length) {
        var holdN = ranked.filter(function (x) { return x.ev.state === 'hold'; }).length;
        screen.appendChild(h('div', { class: 'card' }, h('p', null, '지금 바로 추천할 수 있는 메뉴가 없어요.'),
          h('p', { class: 'small muted' }, holdN ? '확인 대기 재고를 처리하면 추천할 수 있는 메뉴가 ' + holdN + '개 있어요.' : '재고를 추가하거나 외부 AI 후보를 받아오세요.'),
          h('div', { class: 'btn-row' }, btn('재고 확인하기', 'primary', function () { go('stock'); }))));
      }
      oks.slice(0, 3).forEach(function (x) { screen.appendChild(recipeCard(x, c.today, emptySlot)); });
    }
    screen.appendChild(h('p', { class: 'small muted' }, '"사용 가능"·"쓸 때 확인"은 앱이 입력된 정보와 규칙으로 확인한 결과이며 안전을 보증하지 않습니다. 최종 판단은 보호자와 의료진이 합니다.'));
  }

  function slotCard(date, slot, p) {
    if (!p) {
      return h('div', { class: 'card' }, h('div', { class: 'row between' }, h('div', null, h('h3', null, slot), h('div', { class: 'small muted' }, '아직 정하지 않았어요')),
        btn('메뉴 고르기', 'small', function () { pickMenu(date, slot); })));
    }
    return h('div', { class: 'card' }, h('div', { class: 'row between' }, h('div', { class: 'grow' }, h('h3', null, slot + ' · ' + p.name),
      h('div', { class: 'small muted' }, (p.status === 'cooked' ? '조리 완료' : (p.by || '보호자') + ' 승인') + ' · ' + p.minutes + '분')),
      badge(p.status === 'cooked' ? 'ok' : 'hold', p.status === 'cooked' ? '완료' : '승인됨')),
      h('div', { class: 'btn-row' }, p.status === 'approved' ? btn('조리 시작', 'primary', function () { startCook(date, slot); }) : btn('기록 보기', '', function () { go('log'); }),
        btn('자세히', '', function () { planDetail(date, slot); })));
  }

  function recipeCard(x, date, slot) {
    var rc = x.recipe;
    var reasonLines = [];
    if (x.ev.soonCount) reasonLines.push('소비기한 임박 재료를 먼저 쓰는 메뉴');
    if (x.ev.ingredients.some(function (i) { return i.lot && i.lot.leftoverOn; })) reasonLines.push('남은 재료를 먼저 쓰는 메뉴');
    return h('div', { class: 'card' }, h('div', { class: 'row between' }, h('h3', null, rc.name), h('span', { class: 'small muted' }, rc.minutes + '분')),
      h('div', { class: 'chips', style: 'margin:8px 0' }, x.ev.ingredients.map(function (i) { return h('span', { class: 'badge ' + (i.state === 'ok' ? 'ok' : 'hold') }, i.label + (i.lot ? ' ' + expLabel(evalLots()[i.lot.id].days) : '')); })),
      x.ev.checkItems && x.ev.checkItems.length ? h('div', { class: 'small', style: 'color:var(--warn)' }, '쓸 때 확인: ' + x.ev.checkItems.map(function (c) { return c.label; }).join(', ')) : null,
      reasonLines.length ? h('div', { class: 'small' }, reasonLines.join(' · ')) : null,
      rc.source === 'ai-paste' ? h('div', { class: 'small muted' }, '외부 AI 후보 · 앱이 규칙으로 다시 검사했어요') : h('div', { class: 'small muted' }, '기본 샘플 레시피 · 보호자 검토 필요'),
      h('div', { class: 'btn-row' }, btn('자세히', '', function () { recipeDetail(x, date, slot); }),
        btn('이 메뉴로 승인', 'primary', function () { approve(date, slot, rc); })));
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
        card.querySelectorAll('button').forEach(function (bt) { if (bt.textContent === '이 메뉴로 승인') bt.addEventListener('click', function () { s.close(); }); });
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

  function approve(date, slot, rc, confirmed) {
    var c = ctx(), evals = evalLots();
    var ev = R.evaluateRecipe(rc, activeLots(), evals, c); // 승인 시점에 다시 검사
    if (ev.state === 'check' && !confirmed) { useCheckSheet(ev, function () { approve(date, slot, rc, true); }); return; }
    if (ev.state !== 'ok') { toast('승인할 수 없어요: ' + (ev.reasons.filter(function (r) { return r.level !== 'info'; })[0] || { text: '재료 확인 필요' }).text); return; }
    mutate(function (s) {
      s.plan[date] = s.plan[date] || {};
      s.plan[date][slot] = {
        recipeId: rc.id, name: rc.name, minutes: rc.minutes, steps: rc.steps.slice(), status: 'approved',
        ingredients: ev.ingredients.map(function (i, idx) { return { label: i.label, lotId: i.lot ? i.lot.id : null, lotName: i.lot ? i.lot.name : '', amount: rc.ingredients[idx].amount || '' }; }),
        by: s.deviceName || '보호자', at: new Date().toISOString(), ruleset: R.RULESET.version,
        history: [{ at: new Date().toISOString(), by: s.deviceName || '보호자', action: '승인' }]
      };
    });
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
        var needDate = reasons.some(function (r) { return r.code === 'no-date'; });
        var ok = checkRow('포장을 확인했어요', false, function () { sync(); });
        var ld = needDate ? looseDate('', { label: '소비기한(선택)', hint: '알면 숫자로 (예: 1205). 지난 날짜면 승인이 막혀요' }) : null;
        rows.push({ lot: l, ok: ok, ld: ld });
        b.appendChild(h('div', { class: 'card' }, h('div', { class: 'row between' }, h('strong', null, l.name), h('span', { class: 'small muted' }, fmtQty(l) + ' · ' + (LOC[l.location] || ''))),
          h('ul', { class: 'small' }, reasons.map(function (r) { return h('li', null, r.text); })),
          ld ? h('div', { class: 'stack' }, ld.el, h('div', null, dateCamButton(ld))) : null, ok.el));
      });
      var go = btn('확인했고 승인', 'primary block', function () {
        var t = today();
        if (rows.some(function (r) { return r.ld && r.ld.invalid(); })) { toast('날짜를 확인하세요'); return; }
        s.close();
        mutate(function (st) {
          rows.forEach(function (r) {
            var l = st.lots.filter(function (x) { return x.id === r.lot.id; })[0]; if (!l) return;
            l.checkedOn = t;
            var d = r.ld && r.ld.get(); if (d) { l.expiry = d; learnFrom(st, [l]); }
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

  // 베이스(큐브·소분)와 남은 재료를 재고로 넣는다. 기한은 보호자가 정한 날수이며 공식 수치가 아니다.
  function baseSheet(mode, prefill) {
    var pf = prefill || {}, isBase = mode === 'base';
    openSheet(isBase ? '베이스 만들기' : '남은 재료 추가', function (b, s) {
      var name = inp('text', pf.name || '', { placeholder: isBase ? '예: 소고기 큐브' : '예: 애호박 반 개', 'aria-label': '이름' });
      var qty = inp('number', 1, { min: '0', step: '0.5', inputmode: 'decimal', 'aria-label': '수량' });
      var unit = select(UNITS.map(function (u) { return [u, u]; }), isBase ? '개' : '개', { 'aria-label': '단위' });
      var loc = select([['freezer', '냉동'], ['fridge', '냉장'], ['room', '실온']], isBase ? 'freezer' : 'fridge', { 'aria-label': '보관 위치' });
      var made = inp('date', today(), { max: today(), 'aria-label': isBase ? '만든 날' : '남긴 날' });
      var days = inp('number', '', { min: '1', step: '1', inputmode: 'numeric', placeholder: '예: 14', 'aria-label': '먹일 수 있는 기간(일)' });
      var ld = looseDate('', { label: '사용기한(선택)', hint: '알면 숫자로 (예: 1205). 비우면 쓸 때 확인해요' });
      function fillDays() { var k = R.normalizeName(name.value), v = (S.settings.baseDays || {})[k]; if (v && !days.value) days.value = v; }
      name.addEventListener('change', fillDays); fillDays();
      b.appendChild(h('p', { class: 'small muted' }, isBase ? '장본 재료가 아니라 우리가 만들어 두는 베이스를 재고로 관리해요. 같은 이름의 재료가 들어간 메뉴(예: "소고기" 큐브 → 소고기 메뉴)에 연결돼요.' : '쓰다 남은 재료예요. 다음 추천에서 먼저 쓰는 메뉴가 위로 올라와요.'));
      b.appendChild(field('이름', name));
      b.appendChild(h('div', { class: 'two' }, field('수량', qty), field('단위', unit)));
      b.appendChild(h('div', { class: 'two' }, field('보관 위치', loc), field(isBase ? '만든 날' : '남긴 날', made)));
      if (isBase) b.appendChild(field('먹일 수 있는 기간(일)', days, '내가 정한 기준이에요(공식 수치 아님). 한 번 정하면 같은 이름은 기억해요. 만든 날 + 이 기간이 기한이 돼요.'));
      else b.appendChild(h('div', { class: 'field' }, ld.el));
      b.appendChild(h('div', { class: 'btn-row' }, btn('닫기', '', s.close), btn('재고에 넣기', 'primary', function () {
        var nm = name.value.trim(), q = parseFloat(qty.value), n = parseInt(days.value, 10);
        if (!nm) { toast('이름을 입력하세요'); return; }
        if (!(q > 0)) { toast('수량을 확인하세요'); return; }
        if (!R.parseYmd(made.value)) { toast('날짜를 확인하세요'); return; }
        if (isBase && !(n > 0)) { toast('먹일 수 있는 기간(일)을 정해 주세요'); return; }
        if (!isBase && ld.invalid()) { toast('사용기한을 확인하세요'); return; }
        s.close();
        mutate(function (st) {
          var lot = { id: uid(), name: nm, brand: '', size: '', qty: q, unit: unit.value, location: loc.value, purchaseDate: made.value, expiry: isBase ? R.addDays(made.value, n) : '', expiryType: isBase ? 'self' : '', openedDate: isBase ? '' : made.value, useBy: isBase ? '' : ld.get(), thawDate: '', cookedDate: '', processed: false, labelChecked: false, allergens: R.detectAllergens(nm), mayContain: [], verified: true, status: 'active', source: mode, kind: mode, leftoverOn: isBase ? '' : today() };
          st.lots.push(lot);
          if (isBase) { st.settings.baseDays = st.settings.baseDays || {}; st.settings.baseDays[R.normalizeName(nm)] = n; }
          if (pf.rawId) st.lots.forEach(function (l) { if (l.id === pf.rawId) { l.status = 'used'; l.qty = 0; } });
        });
        toast(isBase ? '베이스를 재고에 넣었어요' : '남은 재료를 넣었어요. 다음 추천에서 먼저 써요');
      })));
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
          btn('바꾸기', '', function () { s.close(); mutate(function (st) { delete st.plan[date][slot]; if (!Object.keys(st.plan[date]).length) delete st.plan[date]; }); pickMenu(date, slot); }),
          btn('삭제', '', function () { s.close(); mutate(function (st) { delete st.plan[date][slot]; if (!Object.keys(st.plan[date]).length) delete st.plan[date]; }); })));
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
        var warn = p.ingredients.filter(function (i) { return i.lotId && (!evals[i.lotId] || ['hold', 'exclude', 'gone'].indexOf(evals[i.lotId].state) >= 0); });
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
      var amount = 'normal', decs = {}, leftover = false;
      b.appendChild(h('p', { class: 'small muted' }, '쓴 만큼 재고에서 빼요. 양을 모르면 그대로 두고 나중에 "냉장고 훑어보기"에서 맞춰도 돼요.'));
      var list = h('ul', { class: 'list' });
      p.ingredients.forEach(function (i) {
        var lot = S.lots.filter(function (l) { return l.id === i.lotId; })[0];
        if (!lot) return;
        var numUnit = ['g', 'ml', 'kg', 'L'].indexOf(lot.unit) >= 0;
        decs[lot.id] = numUnit ? 0 : Math.min(1, lot.qty);
        var val = h('strong', null, String(decs[lot.id]));
        function step(d) { decs[lot.id] = Math.max(0, Math.min(lot.qty, Math.round((decs[lot.id] + d) * 10) / 10)); val.textContent = String(decs[lot.id]); }
        list.appendChild(h('li', null, h('div', { class: 'row between' }, h('div', { class: 'grow' }, h('div', null, lot.name), h('div', { class: 'small muted' }, '남은 양 ' + fmtQty(lot))),
          h('div', { class: 'row' }, btn('−', 'small', function () { step(-(numUnit ? 10 : 0.5)); }, { 'aria-label': lot.name + ' 줄이기' }), val, btn('+', 'small', function () { step(numUnit ? 10 : 0.5); }, { 'aria-label': lot.name + ' 늘리기' }),
            btn('다 씀', 'small', function () { decs[lot.id] = lot.qty; val.textContent = String(lot.qty); })))));
      });
      b.appendChild(h('div', { class: 'card' }, h('h3', null, '쓴 재료'), list.children.length ? list : h('p', { class: 'small muted' }, '재고와 연결된 재료가 없어요.')));
      var amt = h('div', { class: 'chips' });
      function drawAmt() { amt.textContent = ''; Object.keys(AMOUNTS).forEach(function (k) { amt.appendChild(chip(AMOUNTS[k], amount === k, function () { amount = k; drawAmt(); })); }); }
      drawAmt();
      b.appendChild(h('div', { class: 'card' }, h('h3', null, '아이가 먹은 양'), amt, h('p', { class: 'small muted' }, '정해진 양을 강요하지 않아요. 식욕과 성장 상태에 맞춰 기록만 해요.')));
      var lo = checkRow('남은 음식이 있어요', false, function () { leftover = lo.input.checked; luBox.style.display = leftover ? 'block' : 'none'; });
      var luDate = inp('date', '', { min: today() });
      var luBox = h('div', { style: 'display:none' }, field('먹일 기한 (보호자 입력)', luDate, '남은 음식의 공식 보관 기간 수치는 확인하지 못했어요. 냉장 보관이 가능한 경우에만 남기고, 먹일 기한을 직접 정해 주세요. 비워두면 사용 전까지 "확인 필요"로 남아요.'));
      b.appendChild(h('div', { class: 'card' }, lo.el, luBox));
      b.appendChild(h('div', { class: 'btn-row' }, btn('나중에', '', s.close), btn('저장', 'primary', function () {
        s.close();
        mutate(function (st) {
          st.lots.forEach(function (l) { if (decs[l.id] != null && decs[l.id] > 0) { l.qty = Math.round((l.qty - decs[l.id]) * 10) / 10; if (l.qty <= 0) { l.qty = 0; l.status = 'used'; } else { l.leftoverOn = today(); } } });
          var pp = st.plan[date][slot]; pp.status = 'cooked'; pp.history.push({ at: new Date().toISOString(), by: st.deviceName || '보호자', action: '조리 완료' });
          st.logs.push({ id: uid(), date: today(), slot: slot, menu: p.name, amount: amount, foods: p.ingredients.map(function (i) { return i.label; }) });
          if (amount !== 'refused') p.ingredients.forEach(function (i) {
            if (!R.foodTried(i.label, st.tried)) st.tried.push({ name: i.label, first: today(), status: 'observing', observeUntil: R.addDays(today(), st.settings.obsDays) });
          });
          if (leftover) st.lots.push({ id: uid(), name: p.name + ' (남은 음식)', brand: '', size: '', qty: 1, unit: '개', location: 'fridge', purchaseDate: '', expiry: '', expiryType: '', openedDate: '', useBy: luDate.value || '', thawDate: '', cookedDate: today(), processed: false, labelChecked: false, allergens: [], mayContain: [], verified: true, status: 'active', source: 'cooked' });
        });
        toast('기록했어요');
      })));
    });
  }

  // ---------------- 식단(주간) ----------------
  function renderPlan() {
    screen.appendChild(head('식단', '주간 검토·승인'));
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
    screen.appendChild(h('h2', null, '이번 주'));
    for (var i = 0; i < 7; i++) {
      (function (off) {
        var date = R.addDays(today(), off), day = S.plan[date] || {};
        var card = h('div', { class: 'card' }, h('h3', null, dayLabel(off)));
        SLOTS.forEach(function (sl) {
          var p = day[sl];
          card.appendChild(h('button', { type: 'button', class: 'lot', style: 'padding:8px 0;min-height:44px;align-items:center', onclick: function () { p ? planDetail(date, sl) : pickMenu(date, sl); } },
            h('span', { class: 'small muted', style: 'width:34px' }, sl), h('span', { class: 'grow ' + (p ? '' : 'muted') }, p ? p.name : '비어 있음'),
            p ? badge(p.status === 'cooked' ? 'ok' : 'hold', p.status === 'cooked' ? '완료' : '승인') : badge('', '+')));
        });
        screen.appendChild(card);
      })(i);
    }
    screen.appendChild(btn('이번 주 식단 공유하기', 'block', function () {
      var lines = ['[이번 주 아기 식단]'];
      for (var k = 0; k < 7; k++) { var d = R.addDays(today(), k), dd = S.plan[d] || {}; var row = SLOTS.map(function (sl) { return dd[sl] ? sl + ' ' + dd[sl].name + (dd[sl].status === 'approved' ? '' : '(완료)') : null; }).filter(Boolean); if (row.length) lines.push(fmtDate(d) + ': ' + row.join(' / ')); }
      if (lines.length === 1) { toast('승인된 식단이 없어요'); return; }
      shareText('이번 주 아기 식단', lines.join('\n'));
    }));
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
  function renderStock() {
    var evals = evalLots(), lots = activeLots();
    screen.appendChild(head('재고', lots.length + '개 품목', btn('+ 추가', 'primary small', addMenu)));
    screen.appendChild(tempCard());
    var counts = { hold: 0, soon: 0, expired: 0 };
    lots.forEach(function (l) { var e = evals[l.id]; if (e.state === 'hold') counts.hold++; if (e.soon) counts.soon++; if (e.expired) counts.expired++; });
    var fs = [['all', '전체'], ['fridge', '냉장'], ['freezer', '냉동'], ['room', '실온'], ['hold', '확인 필요 ' + counts.hold], ['soon', '임박 ' + counts.soon], ['expired', '기한 경과 ' + counts.expired]];
    var chips = h('div', { class: 'chips scroll', role: 'group', 'aria-label': '재고 필터' });
    fs.forEach(function (f) { chips.appendChild(chip(f[1], stockFilter === f[0], function () { stockFilter = f[0]; render(); })); });
    screen.appendChild(chips);
    if (counts.hold > 0) {
      screen.appendChild(h('div', { class: 'card warn' }, h('div', { class: 'row between' }, h('div', { class: 'grow' }, h('strong', null, '확인 필요 ' + counts.hold + '개'),
        h('div', { class: 'small' }, '소비기한·보관 위치·라벨이 비어 있으면 추천에서 빠져요.')), btn('한꺼번에 처리', 'primary small', holdSheet))));
    }
    var shown = lots.filter(function (l) {
      var e = evals[l.id];
      if (stockFilter === 'all') return true;
      if (stockFilter === 'hold') return e.state === 'hold';
      if (stockFilter === 'soon') return e.soon;
      if (stockFilter === 'expired') return e.expired;
      return l.location === stockFilter;
    }).sort(function (a, b) {
      var ea = evals[a.id].expiryDate || '9999', eb = evals[b.id].expiryDate || '9999';
      return ea < eb ? -1 : ea > eb ? 1 : 0;
    });
    if (!shown.length) {
      screen.appendChild(h('div', { class: 'empty' }, h('p', null, lots.length ? '해당하는 재고가 없어요.' : '아직 재고가 없어요.'), lots.length ? null : btn('베이스 만들기', 'primary', function () { baseSheet('base'); })));
    } else {
      var ul = h('ul', { class: 'list card' });
      shown.forEach(function (l) {
        var e = evals[l.id];
        ul.appendChild(h('li', null, h('button', { type: 'button', class: 'lot', onclick: function () { lotSheet(l.id); } },
          h('div', { class: 'grow' }, h('div', { class: 'row between' }, h('strong', { class: 'ellipsis' }, l.name), h('span', { class: 'qty' }, fmtQty(l))),
            h('div', { class: 'small muted' }, [LOC[l.location] || '위치 미확인', e.expiryDate ? (e.estimated ? '추정 ' : '') + expLabel(e.days) : '기한 미입력', l.size].filter(Boolean).join(' · ')),
            e.state !== 'ok' && e.reasons.length ? h('div', { class: 'reasons ' + (e.state === 'exclude' ? 'bad' : '') }, e.reasons.slice(0, 2).map(function (r) { return r.text; }).join(' / ')) : null),
          stateBadge(e))));
      });
      screen.appendChild(ul);
    }
    var raws = rawLots();
    if (raws.length) {
      var d = h('details', { class: 'card' }, h('summary', null, '장본 재료 메모 (' + raws.length + ') — 재고 아님'));
      d.appendChild(h('p', { class: 'small muted' }, '메뉴 추천에는 쓰이지 않아요. 큐브·소분으로 만들면 "베이스 만들기"로 재고에 넣으세요.'));
      raws.forEach(function (l) {
        d.appendChild(h('div', { class: 'row between', style: 'margin-top:8px' }, h('span', { class: 'grow' }, l.name + ' · ' + fmtQty(l)),
          btn('베이스로', 'small', function () { baseSheet('base', { name: l.name, rawId: l.id }); }),
          btn('삭제', 'small', function () { mutate(function (st) { st.lots = st.lots.filter(function (x) { return x.id !== l.id; }); }); })));
      });
      screen.appendChild(d);
    }
    if (lots.length) screen.appendChild(btn('냉장고 훑어보기', 'block', sweepSheet));
  }

  function addMenu() {
    openSheet('재고 추가', function (b, s) {
      [['베이스 만들기', '큐브·소분해 둔 재료 (이게 기본 재고예요)', function () { baseSheet('base'); }], ['남은 재료 추가', '쓰다 남은 재료를 다음 식단에 먼저 쓰기', function () { baseSheet('leftover'); }], ['장보기 내역 → 장본 재료 메모', '주문 내역을 메모로만 저장 (재고 아님)', orderSheet], ['직접 추가', '상품 하나를 입력', function () { lotSheet(null); }], ['냉장고 훑어보기', '남은 양·폐기 한 번에 맞추기', sweepSheet]].forEach(function (m) {
        b.appendChild(h('button', { type: 'button', class: 'card lot', style: 'padding:14px;min-height:64px', onclick: function () { s.close(); m[2](); } }, h('div', { class: 'grow' }, h('strong', null, m[0]), h('div', { class: 'small muted' }, m[1]))));
      });
    });
  }

  function orderSheet(prefill) {
    openSheet('장보기 내역 → 장본 재료 메모', function (b, s) {
      var ta = h('textarea', { rows: '8', placeholder: '여기에 붙여넣기', 'aria-label': '주문내역 텍스트' });
      if (typeof prefill === 'string') ta.value = prefill;
      b.appendChild(h('div', { class: 'card' }, h('h3', null, '붙여넣는 방법'), h('ol', { class: 'small', style: 'padding-left:18px' },
        h('li', null, '쿠팡·오아시스·네이버 앱에서 주문 상세 화면을 스크린샷으로 찍어요.'),
        h('li', null, 'iPhone: 사진에서 글자를 길게 눌러 "복사" · Android: Google 렌즈(또는 삼성 기본 기능)로 텍스트 복사.'),
        h('li', null, '또는 주문 확인 알림톡·이메일 글을 복사해요.'),
        h('li', null, '아래에 붙여넣고 "정리하기"를 눌러요.')), h('p', { class: 'small muted' }, '주소·전화·카드·결제 줄은 정리 전에 자동으로 지워요. 쇼핑몰 비밀번호는 필요하지 않아요.')));
      var review = h('div', { class: 'stack' });
      b.appendChild(shotSection(function (rows, via, store) { showRows(rows, via, store); }));
      b.appendChild(btn('클립보드의 글자 붙여넣기', 'block', function () {
        if (!navigator.clipboard || !navigator.clipboard.readText) { toast('이 브라우저는 자동 붙여넣기를 지원하지 않아요. 아래 칸에 직접 붙여넣어 주세요'); return; }
        navigator.clipboard.readText().then(function (t) {
          if (!t.trim()) { toast('클립보드가 비어 있어요'); return; }
          ta.value = t; showRows(R.parseOrderText(t, S.aliases), '클립보드에서 가져옴 · 기기에서 정리');
        }, function () { toast('붙여넣기 권한이 없어요. 아래 칸에 직접 붙여넣어 주세요'); });
      }));
      b.appendChild(h('div', { class: 'field' }, h('label', { for: 'ordta' }, '또는 글자로 붙여넣기'), (ta.id = 'ordta', ta)));
      function showRows(rows, via, store) {
        review.textContent = '';
        if (!rows.length) { review.appendChild(h('p', { class: 'muted' }, '상품 줄을 찾지 못했어요. 상품명이 있는 줄만 붙여넣어 보세요.')); return; }
        var recv = inp('date', today(), { max: today(), 'aria-label': '받은 날' });
        var storeName = { coupang: '쿠팡', oasis: '오아시스', naver: '네이버' }[store || R.detectStore(ta.value)] || '';
        var state = rows.map(function (r) {
          return Object.assign({ use: r.status !== 'cancelled', loc: (r.alias && r.alias.location) || r.aiLoc || 'fridge', processed: r.alias ? r.alias.processed : (r.aiFresh != null ? !r.aiFresh : R.guessProcessed(r.name)), expiry: '', unit: (r.alias && r.alias.unit) || '개' }, r);
        });
        var head = h('div', { class: 'card' }, storeName ? h('p', { class: 'small' }, badge('ok', storeName + ' 주문으로 보여요')) : null,
          h('p', { class: 'small muted' }, via + ' · ' + rows.length + '줄. 체크된 줄만 메모에 넣어요(재고 아님).'),
          h('p', { class: 'small' }, '이름과 개수만 맞으면 돼요. 재고는 "베이스 만들기"로 만든 것만 쓰이고, 이 메모는 장볼 때 참고용이에요.'),
          h('div', { class: 'row' }, h('span', { class: 'small', style: 'white-space:nowrap' }, '받은 날'), recv));
        review.appendChild(head);
        state.forEach(function (r) {
          var use = checkRow('', r.use, function () { r.use = use.input.checked; });
          use.input.setAttribute('aria-label', '이 상품을 재고에 넣기');
          var name = inp('text', r.name, { 'aria-label': '상품명', oninput: function () { r.name = name.value; } });
          var qty = inp('number', r.qty, { min: '0', step: '0.5', inputmode: 'decimal', 'aria-label': '수량', style: 'max-width:90px', oninput: function () { r.qty = parseFloat(qty.value) || 0; } });
          var unit = select(UNITS.map(function (u) { return [u, u]; }), r.unit, { 'aria-label': '단위', onchange: function () { r.unit = unit.value; } });
          var loc = select([['fridge', '냉장'], ['freezer', '냉동'], ['room', '실온']], r.loc, { 'aria-label': '보관 위치', onchange: function () { r.loc = loc.value; } });
          var proc = checkRow('가공식품(라벨 확인 필요)', r.processed, function () { r.processed = proc.input.checked; });
          var ld = looseDate('', { label: '소비기한(선택)', hint: '알면 숫자로 (예: 1205)', onchange: function () { r.expiry = ld.get(); } });
          var tags = [];
          if (r.status === 'cancelled') tags.push(badge('exclude', '취소·품절 — 기본으로 빠져 있어요'));
          if (r.status === 'substituted') tags.push(badge('hold', '대체 상품 — 받은 상품인지 확인'));
          if (r.alias) tags.push(badge('ok', '학습된 상품'));
          else if (r.aiLoc || r.aiFresh != null) tags.push(badge('hold', 'AI 분류 — 확인하세요'));
          else if (r.confidence === 'low') tags.push(badge('hold', '인식 불확실'));
          review.appendChild(h('div', { class: 'card' }, h('div', { class: 'row' }, use.el, h('div', { class: 'grow' }, name), qty),
            tags.length || r.size || r.brand ? h('div', { class: 'chips', style: 'margin:6px 0' }, tags, r.size ? badge('', r.size) : null, r.brand ? badge('', r.brand) : null) : null,
            h('details', { style: 'margin-top:6px' }, h('summary', { class: 'small' }, '자세히 (단위·보관 위치·가공식품·소비기한)'),
              h('div', { class: 'two', style: 'margin-top:8px' }, unit, loc), proc.el, ld.el))
          );
        });
        review.appendChild(btn('메모에 넣기', 'primary block', function () {
          var picked = state.filter(function (r) { return r.use && r.name.trim() && r.qty > 0; });
          if (!picked.length) { toast('넣을 상품을 선택하세요'); return; }
          if (!R.parseYmd(recv.value)) { toast('받은 날을 확인하세요'); return; }
          var rd = recv.value;
          s.close();
          mutate(function (st) {
            var added = picked.map(function (r) {
              var lotObj = { id: uid(), name: r.name.trim(), brand: r.brand, size: r.size, qty: r.qty, unit: r.unit, location: r.loc, purchaseDate: rd, expiry: r.expiry, expiryType: '', openedDate: '', useBy: '', thawDate: '', cookedDate: '', processed: r.processed, labelChecked: false, allergens: R.detectAllergens(r.name), mayContain: [], verified: true, status: 'active', source: 'order', kind: 'raw', raw: r.raw.slice(0, 80) };
              st.lots.push(lotObj);
              if (r.key) st.aliases[r.key] = { name: r.name.trim(), processed: r.processed, location: r.loc, unit: r.unit };
              return lotObj;
            });
            learnFrom(st, added);
          });
          toast(picked.length + '개를 장본 재료 메모에 넣었어요. 큐브·소분으로 만들면 "베이스 만들기"로 재고에 넣으세요.');
        }));
      }
      b.appendChild(h('div', { class: 'btn-row' }, btn('정리하기', 'primary', function () {
        if (!ta.value.trim()) { toast('내용을 붙여넣어 주세요'); return; }
        showRows(R.parseOrderText(ta.value, S.aliases), '기기에서 정리');
      }), S.settings.groqKey ? btn('AI로 정리', '', function () { aiParse(ta.value, showRows, s); }) : null));
      b.appendChild(review);
      if (typeof prefill === 'string' && prefill.trim()) showRows(R.parseOrderText(prefill, S.aliases), '단축어로 가져옴 · 기기에서 정리');
    });
  }

  function aiParse(text, showRows) {
    var safe = R.scrubPII(text);
    toast('AI로 정리하는 중…');
    var ctl = new AbortController(), timer = setTimeout(function () { ctl.abort(); }, 25000);
    fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST', signal: ctl.signal,
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + S.settings.groqKey },
      body: JSON.stringify({
        model: 'openai/gpt-oss-120b', temperature: 0,
        messages: [
          { role: 'system', content: '한국 쇼핑몰 주문내역 텍스트에서 식품 상품만 추출해 JSON 하나로만 답하세요. 형식: {"store":"coupang|oasis|naver|unknown","items":[{"name":"상품명(브랜드·규격 제외)","brand":"","size":"300g","qty":1,"status":"normal|cancelled|substituted","storage":"fridge|freezer|room","fresh":true}]}. storage와 fresh는 상품 종류로 추정(fresh=가공하지 않은 단일 재료). 없는 정보는 비우고 절대 지어내지 마세요. 취소·품절·환불은 cancelled, 대체상품은 substituted.' },
          { role: 'user', content: safe }
        ]
      })
    }).then(function (res) { if (!res.ok) throw new Error('HTTP ' + res.status); return res.json(); }).then(function (data) {
      clearTimeout(timer);
      var j = R.extractJson(data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content);
      if (!j || !Array.isArray(j.items)) throw new Error('형식 오류');
      var rows = itemsToRows(j.items);
      showRows(rows, 'AI로 정리 (결과는 반드시 확인하세요)');
    }).catch(function () {
      clearTimeout(timer);
      toast('AI 정리에 실패해 기기에서 정리했어요');
      showRows(R.parseOrderText(text, S.aliases), '기기에서 정리');
    });
  }

  function lotSheet(id) {
    var lot = id ? S.lots.filter(function (l) { return l.id === id; })[0] : null;
    var isNew = !lot;
    var d = lot ? Object.assign({}, lot, { allergens: (lot.allergens || []).slice(), mayContain: (lot.mayContain || []).slice() }) : { id: uid(), name: '', brand: '', size: '', qty: 1, unit: '개', location: 'fridge', purchaseDate: today(), expiry: '', openedDate: '', useBy: '', thawDate: '', cookedDate: '', processed: false, labelChecked: false, allergens: [], mayContain: [], verified: true, status: 'active', source: 'manual' };
    openSheet(isNew ? '재고 추가' : d.name, function (b, s) {
      if (!isNew) {
        var ev = R.evaluateLot(d, ctx());
        b.appendChild(h('div', { class: 'card ' + (ev.state === 'ok' ? 'ok' : ev.state === 'exclude' ? 'danger' : 'warn') }, h('div', { class: 'row between' }, h('strong', null, '앱 판정'), stateBadge(ev)),
          ev.reasons.length ? h('ul', { class: 'small' }, ev.reasons.map(function (r) { return h('li', null, r.text); })) : h('p', { class: 'small' }, '규칙에 걸린 항목 없음 (안전 보증 아님)')));
      }
      var name = inp('text', d.name, { placeholder: '예: 두부' }), brand = inp('text', d.brand), size = inp('text', d.size, { placeholder: '300g' });
      var qty = inp('number', d.qty, { min: '0', step: '0.5', inputmode: 'decimal' }), unit = select(UNITS.map(function (u) { return [u, u]; }), d.unit);
      var loc = select([['', '선택'], ['fridge', '냉장'], ['freezer', '냉동'], ['room', '실온']], d.location);
      var buy = inp('date', d.purchaseDate), exp = looseDate(d.expiry, { label: '소비기한', hint: '포장 날짜를 숫자로 (예: 1205)' }), opened = inp('date', d.openedDate), useBy = looseDate(d.useBy, { label: '개봉 후 사용기한' }), thaw = inp('date', d.thawDate), cooked = inp('date', d.cookedDate);
      var proc = checkRow('가공식품(라벨 확인 필요)', d.processed, function () { d.processed = proc.input.checked; });
      b.appendChild(field('상품명', name)); b.appendChild(h('div', { class: 'two' }, field('브랜드', brand), field('규격', size)));
      b.appendChild(h('div', { class: 'two' }, field('수량', qty), field('단위', unit)));
      b.appendChild(field('보관 위치', loc, '실제 냉장고 온도는 앱이 알 수 없어요. 식약처는 냉장 4℃ 이하(자료에 따라 5℃ 이하), 냉동 -18℃ 이하를 안내해요.'));
      b.appendChild(h('div', { class: 'two' }, field('받은 날(구매일)', buy), h('div', { class: 'field' }, h('label', null, '소비기한(포장 표시)'), exp.el, h('div', { style: 'margin-top:6px' }, dateCamButton(exp)))));
      b.appendChild(h('div', { class: 'two' }, field('개봉일', opened), h('div', { class: 'field' }, h('label', null, '개봉 후 사용기한'), useBy.el)));
      b.appendChild(h('p', { class: 'small muted' }, '개봉 후 기한은 포장 안내를 보고 직접 입력해 주세요. 공식 일반 기준이 없어 앱이 정하지 않아요.'));
      b.appendChild(h('div', { class: 'two' }, field('해동일', thaw), field('조리일', cooked)));
      b.appendChild(proc.el);
      var lab = h('div', { class: 'card' }, h('div', { class: 'row between' }, h('div', null, h('strong', null, '라벨 확인'), h('div', { class: 'small muted', id: 'labstat' }, labText())), btn('확인하기', 'small', function () { labelSheet(d, function () { document.getElementById('labstat').textContent = labText(); }); })));
      function labText() { return (d.labelChecked ? '확인함' : '미확인') + (d.allergens.length ? ' · ' + d.allergens.map(function (k) { return R.ALLERGEN_BY_KEY[k].label; }).join(', ') : ''); }
      b.appendChild(lab);
      b.appendChild(h('div', { class: 'btn-row' }, btn('저장', 'primary', function () {
        if (!name.value.trim()) { toast('상품명을 입력하세요'); return; }
        var dates = [buy, opened, thaw, cooked].every(function (x) { return !x.value || R.parseYmd(x.value); }) && !exp.invalid() && !useBy.invalid();
        if (!dates) { toast('날짜를 확인하세요 (소비기한은 예: 1205)'); return; }
        Object.assign(d, { name: name.value.trim(), brand: brand.value.trim(), size: size.value.trim(), qty: parseFloat(qty.value) || 0, unit: unit.value, location: loc.value, purchaseDate: buy.value, expiry: exp.get(), openedDate: opened.value, useBy: useBy.get(), thawDate: thaw.value, cookedDate: cooked.value, processed: proc.input.checked });
        if (d.qty <= 0) d.status = 'used';
        d.allergens = Array.from(new Set(d.allergens.concat(R.detectAllergens(d.name))));
        s.close();
        mutate(function (st) { if (isNew) st.lots.push(d); else st.lots[st.lots.map(function (l) { return l.id; }).indexOf(d.id)] = d; learnFrom(st, [d]); });
      })));
      if (!isNew) b.appendChild(h('div', { class: 'btn-row' }, btn('사용 완료', '', function () { s.close(); mutate(function (st) { var l = st.lots.filter(function (x) { return x.id === d.id; })[0]; l.status = 'used'; }); }),
        btn('폐기', '', function () { s.close(); mutate(function (st) { var l = st.lots.filter(function (x) { return x.id === d.id; })[0]; l.status = 'discarded'; }); }),
        btn('삭제', '', function () { confirmSheet('삭제할까요?', d.name + ' 기록을 완전히 지워요.', '삭제', function () { s.close(); mutate(function (st) { st.lots = st.lots.filter(function (x) { return x.id !== d.id; }); }); }, true); })));
    });
  }

  function labelSheet(d, done) {
    openSheet('라벨 확인', function (b, s) {
      var objUrl = null;
      var preview = h('img', { alt: '라벨 사진 미리보기', style: 'width:100%;border-radius:12px;display:none' });
      var file = h('input', { type: 'file', accept: 'image/*', capture: 'environment', 'aria-label': '라벨 사진 찍기', onchange: function () {
        if (objUrl) URL.revokeObjectURL(objUrl);
        if (file.files[0]) { objUrl = URL.createObjectURL(file.files[0]); preview.src = objUrl; preview.style.display = 'block'; }
      } });
      b.appendChild(h('div', { class: 'card' }, h('p', { class: 'small' }, '원재료명과 알레르기 표시, "같은 제조시설" 문구를 확인해요. 사진은 비교용으로만 보여 주고 저장하지 않아요.'), file, preview));
      var ta = h('textarea', { rows: '4', placeholder: '원재료 문구를 붙여넣거나 입력 (선택)', 'aria-label': '원재료 문구' });
      var found = h('div', { class: 'small' });
      b.appendChild(field('원재료 문구', ta));
      var has = d.allergens.slice(), may = d.mayContain.slice();
      var tagBox = h('div', { class: 'chips' }), mayBox = h('div', { class: 'chips' });
      function drawTags() {
        tagBox.textContent = ''; mayBox.textContent = '';
        R.ALLERGENS.forEach(function (a) {
          tagBox.appendChild(chip(a.label, has.indexOf(a.key) >= 0, function () { has = has.indexOf(a.key) >= 0 ? has.filter(function (k) { return k !== a.key; }) : has.concat(a.key); drawTags(); }));
          mayBox.appendChild(chip(a.label, may.indexOf(a.key) >= 0, function () { may = may.indexOf(a.key) >= 0 ? may.filter(function (k) { return k !== a.key; }) : may.concat(a.key); drawTags(); }));
        });
      }
      drawTags();
      b.appendChild(btn('문구에서 유발 성분 찾기', 'block', function () {
        var f = R.detectAllergens(ta.value);
        has = Array.from(new Set(has.concat(f))); drawTags();
        found.textContent = f.length ? '찾은 성분: ' + f.map(function (k) { return R.ALLERGEN_BY_KEY[k].label; }).join(', ') + ' (별칭 사전 기준 — 라벨 원문과 직접 비교하세요)' : '사전에서 찾은 성분이 없어요. 라벨 원문을 직접 확인하세요.';
      }));
      b.appendChild(found);
      b.appendChild(h('div', { class: 'field' }, h('div', { class: 'label' }, '함유 성분 (표시된 알레르기 유발물질 19종)'), tagBox));
      b.appendChild(h('div', { class: 'field' }, h('div', { class: 'label' }, '혼입 가능 문구가 있는 성분 ("같은 제조시설에서 제조")'), mayBox));
      var ok = checkRow('라벨을 직접 확인했어요', d.labelChecked, function () {});
      b.appendChild(ok.el);
      b.appendChild(h('div', { class: 'btn-row' }, btn('취소', '', function () { if (objUrl) URL.revokeObjectURL(objUrl); s.close(); }),
        btn('적용', 'primary', function () {
          if (!ok.input.checked) { toast('라벨을 직접 확인했다면 체크해 주세요'); return; }
          d.allergens = has; d.mayContain = may; d.labelChecked = true; d.labelDate = today();
          if (objUrl) URL.revokeObjectURL(objUrl);
          s.close(); done();
        })));
    });
  }

  function sweepSheet() {
    openSheet('냉장고 훑어보기', function (b, s) {
      b.appendChild(h('p', { class: 'small muted' }, '실제 냉장고와 비교해 주세요. 없으면 "소진", 상했거나 기한이 지났으면 "폐기"를 눌러요.'));
      var list = h('ul', { class: 'list card' });
      var lots = activeLots().sort(function (a, c) { return (a.location || '').localeCompare(c.location || ''); });
      lots.forEach(function (l) {
        var row = h('li', null, h('div', { class: 'row between' }, h('div', { class: 'grow' }, h('strong', null, l.name), h('div', { class: 'small muted' }, (LOC[l.location] || '위치 미확인') + ' · ' + fmtQty(l))),
          h('div', { class: 'row' }, btn('소진', 'small', function () { mutate2(l.id, 'used'); }), btn('폐기', 'small', function () { mutate2(l.id, 'discarded'); }))));
        list.appendChild(row);
        function mutate2(lid, status) { S.lots.forEach(function (x) { if (x.id === lid) x.status = status; }); save(); row.style.display = 'none'; renderTabbar(); }
      });
      b.appendChild(list);
      b.appendChild(btn('끝내기', 'primary block', function () { s.close(); render(); }));
    });
  }

  // ---------------- 기록 ----------------
  function renderLog() {
    screen.appendChild(head('기록', '섭취·새 식품·반응'));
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
  function renderSettings() {
    screen.appendChild(head('설정'));
    var c = ctx();
    screen.appendChild(h('div', { class: 'card' }, h('div', { class: 'row between' }, h('div', null, h('h3', null, S.child.nick || '우리 아이'), h('div', { class: 'small muted' }, (c.ageMonths != null ? c.ageMonths + '개월 · ' : '') + '질감: ' + (TEXTURES[S.child.texture] || '미설정'))), btn('수정', 'small', function () { profileSheet(false); }))));
    screen.appendChild(h('h2', null, '알레르기·금기·선호'));
    var rc = h('div', { class: 'card' });
    if (!S.restrictions.length) rc.appendChild(h('p', { class: 'small muted' }, S.restrictionsReviewed ? '등록된 항목이 없어요 (없음으로 확인함).' : '아직 등록하지 않았어요.'));
    else {
      var ul = h('ul', { class: 'list' });
      S.restrictions.forEach(function (r) {
        ul.appendChild(h('li', null, h('button', { type: 'button', class: 'lot', onclick: function () { restrictionSheet(r); } }, h('div', { class: 'grow' }, h('strong', null, R.restrictionLabel(r)), h('div', { class: 'small muted' }, R.KIND_LABEL[r.kind] + (r.basis ? ' · ' + r.basis : '') + (r.note ? ' · ' + r.note : ''))), r.active === false ? badge('', '꺼짐') : badge(r.kind === 'dislike' ? '' : 'exclude', r.kind === 'dislike' ? '비선호' : '제외'))));
      });
      rc.appendChild(ul);
    }
    rc.appendChild(h('div', { class: 'btn-row' }, btn('추가', 'primary', function () { restrictionSheet(); })));
    rc.appendChild(h('p', { class: 'small muted', style: 'margin-top:10px' }, '아직 반응이 없다면 비워 두세요. 새 음식을 먹고 이상이 생기면 기록 탭의 "반응 기록"이 그 음식을 자동으로 이 목록에 넣고 추천에서 빼요. 의료진 진단을 받으면 구분을 "진단된 알레르기"로 바꿀 수 있어요.'));
    var est = checkRow('포장 표시가 없는 날고기·생선·달걀은 받은 날 기준으로 기한 추정', S.settings.estimateExpiry !== false, function () { var v = est.input.checked; mutate(function (st) { st.settings.estimateExpiry = v; }); });
    var estCard = h('div', { class: 'card' }, est.el, h('p', { class: 'small muted' }, '출처에 보관일수가 있는 품목만 추정해요(소고기·돼지·닭 2일, 생선 1일, 다진 고기 1일, 달걀 7일, 냉동 소고기 30일·돼지·닭·생선 15일). 포장 소비기한을 입력하면 그 값이 우선하고, 가공식품·개봉·해동·조리한 음식은 추정하지 않아요. 자세한 출처는 "안전 규칙"에서 볼 수 있어요.'));
    var lp = select([['easy', '쓸 때 확인 (기본)'], ['strict', '넣을 때 확인 (엄격)']], S.settings.labelMode === 'strict' ? 'strict' : 'easy', { 'aria-label': '가공식품 라벨 확인 시점', onchange: function (e) { var v = e.target.value; mutate(function (st) { st.settings.labelMode = v; }); } });
    rc.appendChild(field('가공식품 라벨 확인 시점', lp, '기본은 메뉴를 승인할 때 쓸 재료만 한 번 확인해요. 알레르기·금기를 등록하면 라벨 확인 전에는 자동으로 추천에서 빠져요. "넣을 때 확인"으로 바꾸면 라벨 확인 전 모든 가공식품을 보류해요.'));
    screen.appendChild(rc);
    screen.appendChild(h('h2', null, '기한 추정'));
    screen.appendChild(estCard);
    var pd = select([['0', '사용 안 함 (직접 정함)'], ['3', '받은 날 + 3일'], ['5', '받은 날 + 5일'], ['7', '받은 날 + 7일']], String(S.settings.produceDays), { 'aria-label': '채소·과일 기본 보관일', onchange: function (e) { var v = +e.target.value; mutate(function (st) { st.settings.produceDays = v; }); } });
    var lr = checkRow('자주 사는 상품은 이전 입력 기록으로 기한 추정', S.settings.learnShelf !== false, function () { var v = lr.input.checked; mutate(function (st) { st.settings.learnShelf = v; }); });
    screen.appendChild(h('div', { class: 'card' }, field('채소·과일 기본 보관일', pd, '채소·과일은 공식 가정용 보관일수를 확인하지 못해, 보호자가 한 번 정한 기준을 씁니다(공식 수치 아님).'), lr.el,
      h('p', { class: 'small muted' }, '같은 상품의 소비기한을 3번 이상 입력하면, 받은 날부터 소비기한까지 가장 짧았던 일수로 다음 구매의 기한을 추정해요. 제품마다 날짜가 다를 수 있어 "내 기록 기반 추정"으로 표시하고, 포장 날짜를 입력하면 그 값이 우선해요.')));

    screen.appendChild(h('h2', null, '먹어본 식품'));
    var tc = h('div', { class: 'card' }, h('p', { class: 'small muted' }, '새 식품 판정에 쓰여요. 눌러서 목록에서 뺄 수 있어요.'));
    var chipsEl = h('div', { class: 'chips' });
    S.tried.forEach(function (t) { chipsEl.appendChild(chip(t.name + (t.status === 'observing' ? ' (관찰)' : t.status === 'reaction' ? ' (반응)' : ''), t.status !== 'reaction', function () { confirmSheet('목록에서 뺄까요?', t.name + ' 을(를) 먹어본 식품에서 뺍니다.', '빼기', function () { mutate(function (s) { s.tried = s.tried.filter(function (x) { return x !== t && x.name !== t.name; }); }); }); })); });
    tc.appendChild(chipsEl);
    var add = inp('text', '', { placeholder: '식품 이름', 'aria-label': '먹어본 식품 추가' });
    tc.appendChild(h('div', { class: 'row', style: 'margin-top:10px' }, add, btn('추가', 'small', function () { var v = add.value.trim(); if (v) mutate(function (s) { if (!R.foodTried(v, s.tried)) s.tried.push({ name: v, first: '', status: 'ok' }); }); })));
    screen.appendChild(tc);

    screen.appendChild(h('h2', null, '먹이는 방법'));
    screen.appendChild(h('div', { class: 'card' }, h('p', { class: 'small' }, '개월 구간별 크기·질감·조리·먹이는 방법을 공식 자료 문장과 출처로 보여줘요.'), btn('월령별 가이드 보기', 'block', guideSheet)));
    screen.appendChild(h('h2', null, '안전 규칙'));
    screen.appendChild(h('div', { class: 'card' }, h('p', { class: 'small' }, '추천과 재고 판정에 쓰는 규칙과 출처예요. 규칙 버전 ' + R.RULESET.version + ' · 확인일 ' + R.RULESET.checkedOn), btn('규칙과 출처 보기', 'block', rulesSheet)));

    screen.appendChild(h('h2', null, 'AI 정리 (선택)'));
    var key = inp('password', S.settings.groqKey, { placeholder: 'Groq API 키 (선택)', 'aria-label': 'Groq API 키', autocomplete: 'off' });
    screen.appendChild(h('div', { class: 'card' }, h('p', { class: 'small muted' }, '장보기 텍스트를 AI로 정리할 때만 써요. 키는 이 기기에만 저장돼요. 보내기 전에 주소·전화·결제 줄은 지우고, 사진은 보내지 않아요. Groq 콘솔의 Data Controls에서 Zero Data Retention을 켜 두세요. 키가 없으면 기기 안에서 정리해요.'), key,
      h('div', { class: 'btn-row' }, btn('키 저장', '', function () { mutate(function (s) { s.settings.groqKey = key.value.trim(); }); toast('저장했어요'); }), btn('키 삭제', '', function () { key.value = ''; mutate(function (s) { s.settings.groqKey = ''; }); }))));

    screen.appendChild(h('h2', null, '알림'));
    var notifyOn = checkRow('기한 임박·경과 알림 (앱을 열 때)', S.settings.notify, function () {
      if (notifyOn.input.checked) {
        if (!('Notification' in window)) { toast('이 브라우저는 알림을 지원하지 않아요'); notifyOn.input.checked = false; return; }
        Notification.requestPermission().then(function (p) { mutate(function (s) { s.settings.notify = p === 'granted'; }); if (p !== 'granted') toast('알림 권한이 허용되지 않았어요'); });
      } else mutate(function (s) { s.settings.notify = false; });
    });
    screen.appendChild(h('div', { class: 'card' }, notifyOn.el, h('p', { class: 'small muted' }, '앱이 꺼져 있을 때의 알림은 아직 지원하지 않아요. 앱을 열면 경고가 오늘 화면에 표시돼요.'),
      field('냉장고 온도 기록 알림 주기', select([['3', '3일'], ['7', '7일'], ['14', '14일']], String(S.settings.tempEveryDays), { 'aria-label': '온도 기록 알림 주기', onchange: function (e) { var v = +e.target.value; mutate(function (st) { st.settings.tempEveryDays = v; }); } }), '재고가 있는 보관 위치의 온도를 이 기간 넘게 기록하지 않으면 알려줘요. 기간은 앱 설정값이에요.'),
      field('새 식품 관찰 기간(일)', select([['3', '3일'], ['5', '5일'], ['7', '7일']], String(S.settings.obsDays), { onchange: function (e) { var v = +e.target.value; mutate(function (s) { s.settings.obsDays = v; }); } }), '질병관리청은 약 3~7일 관찰을 안내해요.')));

    screen.appendChild(h('h2', null, '가족 공유·백업'));
    var every = select([['0', '알림 끄기'], ['3', '3일마다'], ['7', '7일마다'], ['14', '14일마다'], ['30', '30일마다']], String(S.settings.backupEveryDays), { 'aria-label': '백업 알림 주기', onchange: function (e) { var v = +e.target.value; mutate(function (st) { st.settings.backupEveryDays = v; }); } });
    screen.appendChild(h('div', { class: 'card' }, h('p', { class: 'small muted' }, '두 휴대폰 사이의 실시간 동기화는 이 버전에 없어요(서버가 필요해요). 지금은 백업 파일로 옮기고, 식단은 공유 기능으로 보낼 수 있어요.'),
      h('p', { class: 'small' }, S.settings.lastBackup ? '마지막 백업: ' + agoText(S.settings.lastBackup) : '아직 백업한 적이 없어요.'),
      h('div', { class: 'btn-row' }, btn('백업 내보내기', 'primary', exportData), btn('백업 가져오기', '', importSheet)),
      h('div', { style: 'margin-top:12px' }, field('백업 알림 주기', every, '앱을 열 때 오늘 화면에 알려줘요. 공유 시트에서 "파일에 저장"을 고르면 iCloud Drive에 저장할 수 있어요.')),
      btn('달력에 반복 백업 알림 추가', 'block', icsReminder),
      h('p', { class: 'small muted', style: 'margin-top:8px' }, '앱을 열지 않아도 달력이 알려줘요. 홈 화면에 설치한 앱에서 파일이 열리는지는 기기에서 확인이 필요해요.'),
      h('p', { class: 'small muted' }, '저장 공간 보호: ' + (S.settings.persisted ? '요청이 허용됐어요.' : '허용되지 않았거나 확인하지 못했어요. 브라우저가 공간이 부족할 때 앱 데이터를 지울 수 있으니 정기 백업을 꼭 해 주세요.'))));
    screen.appendChild(h('div', { class: 'card' }, h('h3', null, '데이터 삭제'), h('p', { class: 'small muted' }, '이 기기에 저장된 모든 정보를 지워요.'), btn('모두 삭제', 'danger block', function () { confirmSheet('모두 삭제할까요?', '프로필, 재고, 기록이 모두 지워지고 되돌릴 수 없어요. 먼저 백업을 내보내는 걸 권해요.', '삭제', function () { try { localStorage.removeItem(KEY); } catch (e) { /* 무시 */ } S = defaults(); render(); profileSheet(true); }, true); })));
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
        mutate(function (st) { var i = st.restrictions.map(function (x) { return x.id; }).indexOf(item.id); if (i >= 0) st.restrictions[i] = item; else st.restrictions.push(item); st.restrictionsReviewed = true; });
      }), isNew ? null : btn('삭제', '', function () { confirmSheet('삭제할까요?', '이 제한을 지우면 해당 식품이 다시 추천될 수 있어요.', '삭제', function () { s.close(); mutate(function (st) { st.restrictions = st.restrictions.filter(function (x) { return x.id !== d.id; }); }); }, true); })));
    });
  }

  function rulesSheet() {
    openSheet('안전 규칙과 출처', function (b) {
      b.appendChild(h('p', { class: 'small muted' }, '규칙 버전 ' + R.RULESET.version + ' · 확인일 ' + R.RULESET.checkedOn + '. "원문 대조 필요"는 2차 자료로 확인해 공식 원문과 비교하기 전인 항목이에요. 앱은 진단이나 의료 판단을 하지 않아요.'));
      R.RULES.forEach(function (r) {
        b.appendChild(h('div', { class: 'card' }, h('div', { class: 'row between' }, h('strong', null, r.type), r.src && R.SRC[r.src].verify ? badge('hold', '원문 대조 필요') : null),
          h('p', { class: 'small', style: 'margin-top:6px' }, r.text), h('p', { class: 'small' }, h('strong', null, '앱 적용: '), r.app), r.src ? srcLink(r.src) : h('span', { class: 'small muted' }, '공식 수치 없음'), r.src2 ? srcLink(r.src2) : null));
      });
    });
  }

  function exportData() {
    var data = JSON.stringify(Object.assign({}, S, { settings: Object.assign({}, S.settings, { groqKey: '' }) }), null, 1);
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
          var keep = S.settings.groqKey;
          s.close();
          S = Object.assign(defaults(), o); S.child = Object.assign(defaults().child, o.child); S.settings = Object.assign(defaults().settings, o.settings, { groqKey: keep });
          save(); render(); toast('가져왔어요');
        }
        if (file.files[0]) { var fr = new FileReader(); fr.onload = function () { apply(String(fr.result)); }; fr.readAsText(file.files[0]); }
        else if (ta.value.trim()) apply(ta.value);
        else toast('파일을 선택하거나 내용을 붙여넣으세요');
      }));
    });
  }


  // AI가 돌려준 상품 목록을 확인 화면용 줄로 바꾼다.
  function itemsToRows(items) {
    return items.map(function (it) {
      var name = String(it.name || '').trim(); if (name.length < 1) return null;
      var key = R.normalizeName(name), alias = S.aliases[key];
      return { raw: name, name: alias ? alias.name : name, brand: String(it.brand || ''), qty: Math.max(0, Number(it.qty) || 1), size: String(it.size || ''), status: ['cancelled', 'substituted'].indexOf(it.status) >= 0 ? it.status : 'normal', confidence: alias ? 'high' : 'mid', alias: alias || null, key: key,
        aiLoc: ['fridge', 'freezer', 'room'].indexOf(it.storage) >= 0 ? it.storage : null, aiFresh: typeof it.fresh === 'boolean' ? it.fresh : null };
    }).filter(Boolean);
  }

  // ---------------- 스크린샷 읽기 (AI 비전) ----------------
  // 선택한 이미지를 기기에서 자르고 줄여(EXIF 제거) 보호자가 동의한 경우에만 Groq(qwen/qwen3.8-27b)로 보낸다.
  function shotSection(onRows) {
    var box = h('div', { class: 'card' });
    var files = [];
    var list = h('div', { class: 'stack' });
    var consent = checkRow('선택한 이미지가 Groq 서버로 전송되는 것에 동의해요 (한 번만 물어요)', !!S.settings.imgConsent, function () { sendBtn.disabled = !(files.length && consent.input.checked && S.settings.groqKey); });
    var sendBtn = btn('AI로 읽기', 'primary block', function () { readShots(); });
    sendBtn.disabled = true;
    var pick = h('input', { type: 'file', accept: 'image/*', multiple: true, 'aria-label': '주문 화면 스크린샷 선택', onchange: function () {
      files = Array.prototype.slice.call(pick.files, 0, 2).map(function (f) { return { file: f, top: 0, bottom: 0 }; });
      if (pick.files.length > 2) toast('한 번에 2장까지만 읽어요 (무료 한도 때문이에요)');
      drawList();
      if (files.length && S.settings.imgConsent && S.settings.groqKey) readShots(); // 동의를 이미 한 경우 고르자마자 읽는다
    } });
    function drawList() {
      list.textContent = '';
      files.forEach(function (it) {
        var cv = h('canvas', { style: 'width:100%;max-height:45dvh;object-fit:contain;border-radius:10px;border:1px solid var(--line);background:#fff', role: 'img', 'aria-label': '전송될 이미지 미리보기' });
        var top = h('input', { type: 'range', min: '0', max: '70', value: String(it.top), 'aria-label': '위에서 자르기', oninput: function () { it.top = +top.value; paint(); } });
        var bot = h('input', { type: 'range', min: '0', max: '70', value: String(it.bottom), 'aria-label': '아래에서 자르기', oninput: function () { it.bottom = +bot.value; paint(); } });
        function paint() { cropToCanvas(it.file, it.top, it.bottom, 480, cv); }
        list.appendChild(h('div', { class: 'stack' }, cv, h('details', null, h('summary', { class: 'small' }, '이름·주소·결제 부분 자르기 (자른 뒤 "AI로 읽기")'), h('label', { class: 'small muted' }, '위에서 자르기 (주문자·주소·전화)'), top, h('label', { class: 'small muted' }, '아래에서 자르기 (결제·카드 정보)'), bot)));
        paint();
      });
      sendBtn.disabled = !(files.length && consent.input.checked && S.settings.groqKey);
    }
    function readShots() {
      if (!S.settings.groqKey) { toast('설정에서 Groq 키를 먼저 넣어 주세요'); return; }
      if (consent.input.checked && !S.settings.imgConsent) { S.settings.imgConsent = true; save(); }
      sendBtn.disabled = true; toast('AI가 읽는 중…');
      Promise.all(files.map(function (it) { return cropToDataUrl(it.file, it.top, it.bottom, 1280); })).then(function (urls) {
        var ctl = new AbortController(), timer = setTimeout(function () { ctl.abort(); }, 40000);
        return fetch('https://api.groq.com/openai/v1/chat/completions', {
          method: 'POST', signal: ctl.signal,
          headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + S.settings.groqKey },
          body: JSON.stringify({
            model: 'qwen/qwen3.8-27b', temperature: 0, max_completion_tokens: 1500, response_format: { type: 'json_object' },
            messages: [
              { role: 'system', content: '쇼핑몰 주문 화면 이미지에서 식품 상품 줄만 읽어 JSON 하나로만 답하세요. 형식: {"store":"coupang|oasis|naver|unknown","items":[{"name":"상품명(브랜드·규격 제외)","brand":"","size":"300g","qty":1,"status":"normal|cancelled|substituted","storage":"fridge|freezer|room","fresh":true}]}. store는 화면의 로고·문구로 판단하고 모르면 unknown. storage는 상품 종류와 화면의 냉장/냉동/로켓프레시 표시를 보고 추정. fresh는 가공하지 않은 단일 재료(날고기·생선·달걀·채소·과일·쌀)면 true, 포장 가공식품이면 false. 받는 사람 이름, 주소, 전화번호, 카드·결제 정보는 읽지도 출력하지도 마세요. 흐리거나 보이지 않는 글자는 추측하지 말고 비우세요. 취소·품절·환불은 cancelled, 대체상품은 substituted.' },
              { role: 'user', content: [{ type: 'text', text: '이 주문 화면의 상품 목록을 추출하세요.' }].concat(urls.map(function (u) { return { type: 'image_url', image_url: { url: u } }; })) }
            ]
          })
        }).then(function (res) {
          clearTimeout(timer);
          if (res.status === 429) throw new Error('rate');
          if (!res.ok) throw new Error('HTTP ' + res.status);
          return res.json();
        });
      }).then(function (data) {
        var j = R.extractJson(data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content);
        if (!j || !Array.isArray(j.items)) throw new Error('형식 오류');
        var rows = itemsToRows(j.items);
        if (!rows.length) { toast('상품을 읽지 못했어요. 글자로 붙여넣어 보세요'); sendBtn.disabled = false; return; }
        onRows(rows, 'AI가 스크린샷에서 읽음 (틀릴 수 있어요. 꼭 확인하세요)', ['coupang', 'oasis', 'naver'].indexOf(j.store) >= 0 ? j.store : null);
        box.scrollIntoView && box.scrollIntoView({ block: 'start' });
      }).catch(function (e) {
        sendBtn.disabled = false;
        toast(e.message === 'rate' ? '무료 한도에 걸렸어요. 1분 뒤 다시 시도하세요' : 'AI 읽기에 실패했어요. 글자로 붙여넣어 주세요');
      });
    }
    box.appendChild(h('h3', null, '스크린샷으로 읽기'));
    box.appendChild(h('p', { class: 'small muted' }, S.settings.groqKey
      ? '주문 화면 스크린샷을 고르면 AI가 상품 줄을 읽어요(처음 한 번만 동의). 이미지는 이 기기에서 줄여서(촬영 위치 정보 제거) 보내고, AI에게 이름·주소·결제 정보는 읽지 말라고 지시해요. 보이는 게 걱정되면 "자르기"를 쓰세요.'
      : '설정에서 Groq 키를 넣으면 스크린샷을 AI가 직접 읽어요. 키가 없어도 아래 글자 붙여넣기는 쓸 수 있어요.'));
    box.appendChild(pick); box.appendChild(list);
    if (S.settings.groqKey) { box.appendChild(consent.el); box.appendChild(sendBtn); }
    box.appendChild(h('details', { style: 'margin-top:10px' }, h('summary', { class: 'small' }, 'iPhone 단축어로 글자 복사하기 (선택, AI 없이)'),
      h('ol', { class: 'small', style: 'padding-left:18px' },
        h('li', null, '단축어 앱 → 새 단축어 → "공유 시트에 표시"를 켜고 받는 입력을 이미지로 설정'),
        h('li', null, '동작 추가: "이미지에서 텍스트 추출"'),
        h('li', null, '동작 추가: "클립보드에 복사"'),
        h('li', null, '스크린샷에서 공유 → 이 단축어를 실행한 뒤 이 앱으로 돌아와 "클립보드의 글자 붙여넣기"를 눌러요')),
      h('p', { class: 'small muted' }, '이미지는 기기 안에서만 처리돼서 밖으로 나가지 않아요. 단축어는 기기에서 직접 만들어 시험해야 하며 아직 확인하지 못했어요. 주의: iPhone에서 단축어의 "URL 열기"로 이 앱의 주소(#import64=…)를 열면 홈 화면 앱이 아니라 Safari로 열리고, Safari와 홈 화면 앱은 저장 공간이 따로라서 데이터가 다른 곳에 들어가요. 그래서 클립보드 방식을 권해요.')));
    return box;
  }

  function loadImage(file) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () { URL.revokeObjectURL(url); resolve(img); };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('이미지를 열 수 없어요')); };
      img.src = url;
    });
  }
  function cropToCanvas(file, topPct, botPct, maxW, canvas) {
    return loadImage(file).then(function (img) {
      var sy = Math.round(img.height * topPct / 100), sh = Math.max(20, Math.round(img.height * (100 - topPct - botPct) / 100));
      var scale = Math.min(1, maxW / img.width);
      canvas.width = Math.round(img.width * scale); canvas.height = Math.round(sh * scale);
      canvas.getContext('2d').drawImage(img, 0, sy, img.width, sh, 0, 0, canvas.width, canvas.height);
      return canvas;
    }).catch(function () { toast('이미지를 열 수 없어요'); });
  }
  function cropToDataUrl(file, topPct, botPct, maxW) {
    var cv = document.createElement('canvas');
    return cropToCanvas(file, topPct, botPct, maxW, cv).then(function (c) { return (c || cv).toDataURL('image/jpeg', 0.82); }); // 재인코딩으로 EXIF 제거
  }


  // 숫자 4자리(예: 1205)로 날짜를 넣는 입력칸. iPhone 날짜 휠보다 훨씬 빠르다.
  function looseDate(initialIso, opts) {
    var o = opts || {};
    var input = h('input', { type: 'text', inputmode: 'numeric', autocomplete: 'off', placeholder: o.placeholder || '예: 1205', 'aria-label': o.label || '날짜' });
    var note = h('div', { class: 'small muted', style: 'margin-top:4px' });
    var el = h('div', null, input, note);
    var api = { el: el, input: input, note: note };
    function refresh() {
      var raw = input.value.trim();
      note.style.color = '';
      if (!raw) { note.textContent = o.hint || ''; return; }
      var iso = R.parseLooseDate(raw, today());
      if (!iso) { note.textContent = '날짜를 알아보지 못했어요 (예: 1205, 12/5, 26.12.05)'; note.style.color = 'var(--danger)'; return; }
      var days = R.daysBetween(today(), iso);
      note.textContent = fmtDate(iso) + ' · ' + expLabel(days);
    }
    api.get = function () { var raw = input.value.trim(); return raw ? (R.parseLooseDate(raw, today()) || '') : ''; };
    api.invalid = function () { return !!input.value.trim() && !R.parseLooseDate(input.value.trim(), today()); };
    api.set = function (iso, why) { input.value = iso ? iso.slice(2).replace(/-/g, '.') : ''; refresh(); if (why) note.textContent += ' · ' + why; if (o.onchange) o.onchange(); };
    input.addEventListener('input', function () { refresh(); if (o.onchange) o.onchange(); });
    if (initialIso) api.set(initialIso); else refresh();
    return api;
  }

  // 포장의 날짜 부분을 사진으로 찍으면 AI가 소비기한을 읽어 입력칸에 채운다(보호자가 확인). Groq 키 필요.
  function dateCamButton(ld) {
    if (!S.settings.groqKey) return null;
    var file = h('input', { type: 'file', accept: 'image/*', capture: 'environment', style: 'display:none', 'aria-label': '포장 날짜 사진', onchange: function () {
      var f = file.files[0]; file.value = '';
      if (!f) return;
      if (!window.confirm('촬영한 사진이 Groq 서버로 전송돼요. 날짜 부분만 찍으셨나요? 계속할까요?')) return;
      toast('날짜를 읽는 중…');
      cropToDataUrl(f, 0, 0, 1024).then(function (url) {
        return fetch('https://api.groq.com/openai/v1/chat/completions', {
          method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + S.settings.groqKey },
          body: JSON.stringify({ model: 'qwen/qwen3.8-27b', temperature: 0, max_completion_tokens: 300, response_format: { type: 'json_object' },
            messages: [
              { role: 'system', content: '식품 포장 사진에서 소비기한 또는 유통기한 날짜만 읽어 JSON 하나로 답하세요: {"date":"YYYY-MM-DD 또는 null","kind":"expiry|manufactured|unknown"}. 제조일·포장일·생산일은 expiry가 아니므로 kind를 manufactured로 하고 date는 null. 연도가 보이지 않거나 글자가 흐리면 date는 null. 절대 추측하지 마세요.' },
              { role: 'user', content: [{ type: 'text', text: '소비기한(유통기한) 날짜를 읽어 주세요.' }, { type: 'image_url', image_url: { url: url } }] }] })
        });
      }).then(function (res) { if (res.status === 429) throw new Error('rate'); if (!res.ok) throw new Error('HTTP ' + res.status); return res.json(); }).then(function (data) {
        var j = R.extractJson(data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content) || {};
        var iso = typeof j.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(j.date) && j.kind === 'expiry' ? j.date : '';
        var d = iso ? R.daysBetween(today(), iso) : null;
        if (!iso || d == null || d < -60 || d > 800) { toast('소비기한을 읽지 못했어요. 직접 입력해 주세요'); return; }
        ld.set(iso, 'AI가 읽음 — 포장과 맞는지 확인하세요');
      }).catch(function (e) { toast(e.message === 'rate' ? '무료 한도에 걸렸어요. 1분 뒤 다시 시도하세요' : '날짜를 읽지 못했어요. 직접 입력해 주세요'); });
    } });
    return h('span', null, file, btn('날짜 사진', 'small', function () { file.click(); }, { 'aria-label': '포장 날짜 사진으로 읽기' }));
  }
  // 입력한 소비기한은 같은 상품의 다음 추정에 쓰이도록 기록한다.
  function learnFrom(state, lots) { lots.forEach(function (l) { if (l.expiry) state.shelfHistory = R.recordShelf(state.shelfHistory, l); }); }

  // 보관일수의 공식 수치가 없는 식품(채소·두부 등)은 앱이 날짜를 정하지 않고, 보호자가 상태를 보고 탭으로 정한다.
  function quickDateChips(ld, baseFn) {
    var c = h('div', { class: 'chips', style: 'margin-top:6px' }, h('span', { class: 'small muted', style: 'align-self:center' }, '내가 정한 기한:'));
    [3, 5, 7].forEach(function (n) {
      c.appendChild(chip('+' + n + '일', false, function () { ld.set(R.addDays(baseFn() || today(), n), '내가 정한 기한'); }));
    });
    return c;
  }

  // ---------------- 확인 필요 한꺼번에 처리 ----------------
  // 비어 있는 항목만 보여 주고, 보호자가 포장을 보고 직접 채운다. 앱은 기한을 대신 정하지 않는다.
  function holdSheet() {
    openSheet('확인 필요 처리', function (b, s) {
      var evals = evalLots();
      var items = activeLots().filter(function (l) { return evals[l.id].state === 'hold'; });
      if (!items.length) { b.appendChild(h('p', null, '확인이 필요한 재고가 없어요.')); return; }
      b.appendChild(h('p', { class: 'small muted' }, '포장을 보고 비어 있는 칸만 채워 주세요. 모르는 칸은 비워 두면 계속 "확인 필요"로 남아요. 앱이 기한을 대신 정하지 않아요.'));
      var edits = [];
      items.forEach(function (l) {
        var reasons = evals[l.id].reasons.filter(function (r) { return r.level === 'hold'; });
        var codes = reasons.map(function (r) { return r.code; });
        var card = h('div', { class: 'card' }, h('div', { class: 'row between' }, h('strong', null, l.name), h('span', { class: 'small muted' }, fmtQty(l))));
        var ed = { id: l.id };
        if (codes.indexOf('no-location') >= 0) { ed.loc = select([['', '선택'], ['fridge', '냉장'], ['freezer', '냉동'], ['room', '실온']], ''); card.appendChild(field('보관 위치', ed.loc)); }
        if (codes.indexOf('no-date') >= 0) { ed.exp = looseDate('', { label: l.name + ' 소비기한', hint: '포장 날짜를 숫자로 (예: 1205)' }); card.appendChild(h('div', { class: 'field' }, h('label', null, '소비기한 (포장에 적힌 날짜)'), ed.exp.el, h('div', { class: 'row wrap', style: 'margin-top:6px;gap:6px' }, dateCamButton(ed.exp))));
          card.appendChild(quickDateChips(ed.exp, function () { return l.purchaseDate; }));
          card.appendChild(h('div', { class: 'small muted' }, '공식 보관일수를 확인하지 못한 식품이라 앱이 추정하지 않아요. 포장 날짜를 입력하거나, 상태를 보고 직접 정해 주세요.')); }
        if (codes.indexOf('open-unknown') >= 0 || codes.indexOf('leftover') >= 0 || (codes.indexOf('no-date') >= 0 && l.openedDate)) {
          ed.useBy = looseDate('', { label: '사용기한' }); card.appendChild(h('div', { class: 'field' }, h('label', null, l.cookedDate ? '먹일 기한 (보호자가 정함)' : '개봉 후 사용기한 (포장 안내 확인)'), ed.useBy.el));
        }
        if (codes.indexOf('unverified') >= 0) { ed.ver = checkRow('입력 내용을 확인했어요', false, function () {}); card.appendChild(ed.ver.el); }
        var rest = reasons.filter(function (r) { return ['no-location', 'no-date', 'open-unknown', 'leftover', 'unverified'].indexOf(r.code) < 0; });
        rest.forEach(function (r) { card.appendChild(h('div', { class: 'reasons' }, r.text)); });
        if (codes.indexOf('label') >= 0 || codes.indexOf('may-contain') >= 0 || codes.indexOf('refreeze') >= 0) card.appendChild(btn('상세 열기 (라벨·해동 확인)', 'small', function () { s.close(); lotSheet(l.id); }));
        if (codes.indexOf('temp') >= 0) card.appendChild(btn('온도 기록하기', 'small', function () { s.close(); tempSheet(); }));
        b.appendChild(card); edits.push(ed);
      });
      b.appendChild(btn('저장', 'primary block', function () {
        var changed = 0;
        if (edits.some(function (e) { return (e.exp && e.exp.invalid()) || (e.useBy && e.useBy.invalid()); })) { toast('알아볼 수 없는 날짜가 있어요. 예: 1205'); return; }
        S.lots.forEach(function (l) {
          var ed = edits.filter(function (e) { return e.id === l.id; })[0];
          if (!ed) return;
          if (ed.loc && ed.loc.value) { l.location = ed.loc.value; changed++; }
          if (ed.exp && ed.exp.get()) { l.expiry = ed.exp.get(); changed++; learnFrom(S, [l]); }
          if (ed.useBy && ed.useBy.get()) { l.useBy = ed.useBy.get(); changed++; }
          if (ed.ver && ed.ver.input.checked) { l.verified = true; changed++; }
        });
        s.close(); save(); render();
        toast(changed ? '저장했어요. 아직 비어 있는 항목은 계속 확인 필요로 남아요' : '입력한 내용이 없어요');
      }));
    });
  }

  // ---------------- 냉장고 온도 ----------------
  function tempCard() {
    var fr = latestTemp('fridge'), fz = latestTemp('freezer');
    function line(label, t, max) {
      if (!t) return h('div', { class: 'row between' }, h('span', null, label), h('span', { class: 'small muted' }, '기록 없음'));
      return h('div', { class: 'row between' }, h('span', null, label + ' ' + t.temp + '℃'), h('span', { class: 'small' }, badge(t.temp > max ? 'exclude' : 'ok', t.temp > max ? '기준 초과' : '기준 이내'), ' ', h('span', { class: 'muted' }, agoText(t.at))));
    }
    return h('div', { class: 'card' }, h('div', { class: 'row between' }, h('h3', null, '냉장고 온도'), btn('온도 기록', 'small', tempSheet)),
      line('냉장', fr, 4), line('냉동', fz, -18),
      h('p', { class: 'small muted', style: 'margin-top:6px' }, '내부 온도계로 측정해 입력하세요. 냉장 4℃ 이하, 냉동 -18℃ 이하가 기준이에요(식약처). 입력한 값은 사용자가 직접 잰 기록이며 앱이 보관 상태를 보증하지는 않아요.'));
  }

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

  // 단축어(#import= / #import64=)로 넘어온 텍스트 열기
  function checkImportLink() {
    var m = /^#import(64)?=([\s\S]*)$/.exec(location.hash);
    if (!m) return;
    var text = '';
    try {
      if (m[1]) { var bin = atob(decodeURIComponent(m[2]).replace(/\s/g, '')); var bytes = Uint8Array.from(bin, function (ch) { return ch.charCodeAt(0); }); text = new TextDecoder('utf-8').decode(bytes); }
      else text = decodeURIComponent(m[2]);
    } catch (e) { toast('가져온 내용을 읽지 못했어요'); }
    try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { /* 무시 */ }
    if (text.trim()) { tab = 'stock'; render(); orderSheet(text); }
  }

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
  checkImportLink();
  window.addEventListener('hashchange', checkImportLink);
  try {
    if (S.setupDone && navigator.storage && navigator.storage.persist) navigator.storage.persist().then(function (ok) { if (S.settings.persisted !== ok) { S.settings.persisted = ok; save(); } });
  } catch (e) { /* 무시 */ }
  document.addEventListener('visibilitychange', function () { if (!document.hidden) { render(); maybeNotify(); } });
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(function () { /* 오프라인 캐시 없이 동작 */ });
})();
