// node meal/rules.test.js — 규칙 엔진 점검 (프레임워크 없음)
const assert = require('assert');
const R = require('./rules.js');
const RECIPES = require('./recipes.js');

const today = '2026-11-30';
const base = { today, ageMonths: 13, restrictions: [], tried: [] };
let n = 0;
function t(name, fn) { fn(); n++; console.log('ok -', name); }
function lot(o) { return Object.assign({ id: 'L' + Math.random(), name: '두부', qty: 1, unit: '모', location: 'fridge', expiry: '2026-12-10', processed: false, labelChecked: false, verified: true, status: 'active' }, o); }

t('정상 재고는 ok', () => assert.strictEqual(R.evaluateLot(lot({ name: '당근' }), base).state, 'ok'));
t('기한 경과는 exclude', () => assert.strictEqual(R.evaluateLot(lot({ expiry: '2026-11-29' }), base).state, 'exclude'));
t('기한 당일은 사용 가능·임박', () => { const e = R.evaluateLot(lot({ expiry: today }), base); assert.strictEqual(e.state, 'ok'); assert(e.soon); });
t('기한 없음은 쓸 때 확인(check)', () => assert.strictEqual(R.evaluateLot(lot({ expiry: '' }), base).state, 'check'));
t('가공식품 라벨 미확인은 쓸 때 확인(check)', () => assert.strictEqual(R.evaluateLot(lot({ processed: true }), base).state, 'check'));
t('가공식품 라벨 확인하면 ok', () => assert.strictEqual(R.evaluateLot(lot({ processed: true, labelChecked: true }), base).state, 'ok'));
t('개봉 후 사용기한 미입력은 쓸 때 확인(check)', () => assert.strictEqual(R.evaluateLot(lot({ openedDate: today }), base).state, 'check'));
t('개봉 후 사용기한 입력하면 ok', () => assert.strictEqual(R.evaluateLot(lot({ openedDate: today, useBy: '2026-12-03' }), base).state, 'ok'));
t('사용기한이 표시기한보다 빠르면 그쪽 적용', () => assert.strictEqual(R.evaluateLot(lot({ useBy: '2026-11-29' }), base).state, 'exclude'));
t('위치 미확인은 hold', () => assert.strictEqual(R.evaluateLot(lot({ location: '' }), base).state, 'hold'));
t('해동 이력 + 냉동은 hold', () => assert.strictEqual(R.evaluateLot(lot({ thawDate: today, location: 'freezer' }), base).state, 'hold'));
t('조리 음식은 쓸 때 확인(check)', () => assert.strictEqual(R.evaluateLot(lot({ cookedDate: today, expiry: '' }), base).state, 'check'));
t('입력 미확인(OCR)은 쓸 때 확인(check)', () => assert.strictEqual(R.evaluateLot(lot({ verified: false }), base).state, 'check'));
t('사용 완료는 gone', () => assert.strictEqual(R.evaluateLot(lot({ status: 'used' }), base).state, 'gone'));
t('12개월 미만 꿀 제외', () => assert.strictEqual(R.evaluateLot(lot({ name: '아카시아 꿀' }), Object.assign({}, base, { ageMonths: 11 })).state, 'exclude'));
t('13개월 꿀은 이 규칙으로 제외하지 않음', () => assert.notStrictEqual(R.evaluateLot(lot({ name: '아카시아 꿀' }), base).state, 'exclude'));
t('우유 알레르기: 카제인 포함 상품 제외', () => {
  const ctx = Object.assign({}, base, { restrictions: [{ type: 'allergen', key: 'milk', kind: 'diagnosed' }] });
  assert.strictEqual(R.evaluateLot(lot({ name: '카제인 단백 쿠키' }), ctx).state, 'exclude');
});
t('라벨에서 확인한 유발물질 태그도 제외 근거', () => {
  const ctx = Object.assign({}, base, { restrictions: [{ type: 'allergen', key: 'peanut', kind: 'suspected' }] });
  assert.strictEqual(R.evaluateLot(lot({ name: '과자', allergens: ['peanut'], processed: true, labelChecked: true }), ctx).state, 'exclude');
});
t('비선호는 제외하지 않음', () => {
  const ctx = Object.assign({}, base, { restrictions: [{ type: 'text', text: '두부', kind: 'dislike' }] });
  assert.strictEqual(R.evaluateLot(lot(), ctx).state, 'ok');
});
t('사용자 지정 금기 텍스트', () => {
  const ctx = Object.assign({}, base, { restrictions: [{ type: 'text', text: '돼지', kind: 'taboo' }] });
  assert.strictEqual(R.evaluateLot(lot({ name: '돼지고기 안심' }), ctx).state, 'exclude');
});
t('알레르기 별칭 감지', () => {
  assert(R.detectAllergens('난백 가루').includes('egg'));
  assert(R.detectAllergens('유청 단백').includes('milk'));
  assert(R.detectAllergens('달걀, 우유, 새우 함유').length >= 3);
  assert(R.detectAllergens('게 함유').includes('crab'));
  assert(!R.detectAllergens('무게 300g').includes('crab'));
});

function evalAll(lots, ctx) { const m = {}; lots.forEach(l => { m[l.id] = R.evaluateLot(l, ctx); }); return m; }
const tried = ['쌀', '두부', '애호박', '당근', '브로콜리'].map(name => ({ name, status: 'ok' }));
t('재료 충족 시 레시피 ok', () => {
  const ctx = Object.assign({}, base, { tried });
  const lots = [lot({ name: '쌀' }), lot({ name: '두부' }), lot({ name: '애호박' }), lot({ name: '당근' })];
  const r = R.evaluateRecipe(RECIPES[0], lots, evalAll(lots, ctx), ctx);
  assert.strictEqual(r.state, 'ok', JSON.stringify(r.reasons));
});
t('재료 부족은 missing', () => {
  const ctx = Object.assign({}, base, { tried });
  const lots = [lot({ name: '쌀' })];
  assert.strictEqual(R.evaluateRecipe(RECIPES[0], lots, evalAll(lots, ctx), ctx).state, 'missing');
});
t('쓸 때 확인 재고가 든 레시피는 check', () => {
  const ctx = Object.assign({}, base, { tried });
  const lots = [lot({ name: '쌀' }), lot({ name: '두부', expiry: '' }), lot({ name: '애호박' }), lot({ name: '당근' })];
  assert.strictEqual(R.evaluateRecipe(RECIPES[0], lots, evalAll(lots, ctx), ctx).state, 'check');
});
t('제한 식품이 든 레시피는 재고 유무와 무관하게 exclude', () => {
  const ctx = Object.assign({}, base, { tried, restrictions: [{ type: 'allergen', key: 'soy', kind: 'diagnosed' }] });
  const lots = [lot({ name: '쌀' }), lot({ name: '두부' }), lot({ name: '애호박' }), lot({ name: '당근' })];
  assert.strictEqual(R.evaluateRecipe(RECIPES[0], lots, evalAll(lots, ctx), ctx).state, 'exclude');
});
t('새 식품 2가지 이상이면 hold', () => {
  const ctx = Object.assign({}, base, { tried: [{ name: '쌀', status: 'ok' }] });
  const lots = [lot({ name: '쌀' }), lot({ name: '두부' }), lot({ name: '애호박' }), lot({ name: '당근' })];
  const r = R.evaluateRecipe(RECIPES[0], lots, evalAll(lots, ctx), ctx);
  assert.strictEqual(r.state, 'hold');
  assert(r.reasons.some(x => x.code === 'new-multi'));
});
t('관찰 기간 중 다른 새 식품은 hold', () => {
  const tr = ['쌀', '두부', '애호박'].map(name => ({ name, status: 'ok' })).concat([{ name: '달걀', status: 'observing', observeUntil: '2026-12-02' }]);
  const ctx = Object.assign({}, base, { tried: tr });
  const lots = [lot({ name: '쌀' }), lot({ name: '두부' }), lot({ name: '애호박' }), lot({ name: '당근' })];
  assert(R.evaluateRecipe(RECIPES[0], lots, evalAll(lots, ctx), ctx).reasons.some(x => x.code === 'new-observing'));
});
t('조미 단어는 hold', () => {
  assert(R.scanRecipeText('간장을 넣고 볶는다', base).some(x => x.code === 'seasoning'));
  assert(R.scanRecipeText('통땅콩을 올린다', base).some(x => x.code === 'choke'));
});
t('기본 레시피에는 조미·질식 단어가 없다', () => {
  RECIPES.forEach(r => {
    const txt = [r.name].concat(r.steps).join(' ');
    assert.deepStrictEqual(R.scanRecipeText(txt, base).filter(x => x.code === 'seasoning' || x.code === 'choke'), [], r.name);
  });
});

t('AI 답변 파싱: 코드·형식 검사', () => {
  const map = { I1: { id: 'a', name: '두부' }, I2: { id: 'b', name: '쌀' } };
  const ans = '설명입니다\n```json\n{"menus":[{"name":"두부죽","minutes":15,"ingredients":[{"id":"I1","amount":"1/4모"},{"id":"I2","amount":"1컵"}],"steps":["끓인다"]},{"name":"가짜","ingredients":[{"id":"I9"}],"steps":["x"]}]}\n```';
  const r = R.parseAiAnswer(ans, map);
  assert(r.ok); assert.strictEqual(r.menus.length, 1); assert.strictEqual(r.rejected.length, 1);
  assert.strictEqual(R.parseAiAnswer('아무 말', map).ok, false);
});
t('프롬프트에 아이 이름·알레르기 이력이 들어가지 않는다', () => {
  const p = R.buildRecipePrompt({ ageMonths: 13, textureLabel: '잘게 다진', allowed: [{ code: 'I1', name: '두부', qty: 1, unit: '모', location: '냉장', days: 1 }], triedNames: ['쌀'], recent: [], count: 5, maxMinutes: 30 });
  assert(p.includes('I1 | 두부')); assert(!/알레르기 진단|진단/.test(p.replace('의학적 조언이나 안전 보증 문구', '')));
});
console.log('\n' + n + '개 통과');
t2();
function t2() {
  const ctx = Object.assign({}, base, { restrictions: [{ type: 'allergen', key: 'peanut', kind: 'diagnosed' }] });
  assert.strictEqual(R.evaluateLot(lot({ name: '쌀과자', processed: true, labelChecked: true, mayContain: ['peanut'] }), ctx).state, 'hold');
  console.log('ok - 혼입 가능 문구는 hold');
}
(function () {
  const fridge = (temp) => ({ today, ageMonths: 13, restrictions: [], tried: [], temps: { fridge: { temp }, freezer: { temp: -20 } } });
  const L = (o) => lot(o);
  assert.strictEqual(R.evaluateLot(L({}), fridge(3)).state, 'ok');
  assert.strictEqual(R.evaluateLot(L({}), fridge(4)).state, 'ok');
  assert.strictEqual(R.evaluateLot(L({}), fridge(4.5)).state, 'hold');
  assert(R.evaluateLot(L({}), fridge(4.5)).reasons.some(r => r.code === 'temp' && /5℃/.test(r.text)));
  assert.strictEqual(R.evaluateLot(L({}), fridge(8)).state, 'hold');
  assert.strictEqual(R.evaluateLot(L({ location: 'freezer' }), { ...fridge(3), temps: { freezer: { temp: -15 } } }).state, 'hold');
  assert.strictEqual(R.evaluateLot(L({ location: 'freezer' }), { ...fridge(3), temps: { freezer: { temp: -18 } } }).state, 'ok');
  assert.strictEqual(R.evaluateLot(L({ location: 'room' }), fridge(20)).state, 'ok');
  console.log('ok - 냉장고 온도: 4℃ 이하 정상, 초과 시 보류, 냉동 -18℃ 기준, 실온 제외');
})();
(function () {
  const none = { today, ageMonths: 13, restrictions: [], tried: [] };
  assert.strictEqual(R.evaluateLot(lot({ processed: true }), none).state, 'check');                   // 기본(쉬운 모드): 제한 없으면 쓸 때 확인
  const withR = { ...none, restrictions: [{ type: 'text', text: '땅콩', kind: 'suspected' }] };
  assert.strictEqual(R.evaluateLot(lot({ processed: true }), withR).state, 'hold');                   // 제한이 등록되면 라벨 확인 전 추천 안 함
  assert.strictEqual(R.evaluateLot(lot({ processed: true }), { ...none, labelMode: 'strict' }).state, 'hold');  // 엄격 모드
  const dis = { ...none, restrictions: [{ type: 'text', text: '두부', kind: 'dislike' }] };
  assert.strictEqual(R.evaluateLot(lot({ processed: true }), dis).state, 'check');                   // 비선호는 제한이 아님
  assert.strictEqual(R.evaluateLot(lot({ processed: true, labelChecked: true }), none).state, 'ok');
  console.log('ok - 라벨: 기본은 쓸 때 확인, 제한 등록·엄격 모드면 먼저 확인(hold)');
})();
(function () {
  const c = { today, ageMonths: 13, restrictions: [], tried: [] };
  // 오늘 이미 확인했으면 다시 묻지 않는다(checkedOn). 내일은 다시 묻는다.
  assert.strictEqual(R.evaluateLot(lot({ expiry: '', processed: true, checkedOn: today }), c).state, 'ok');
  assert.strictEqual(R.evaluateLot(lot({ expiry: '', processed: true, checkedOn: R.addDays(today, -1) }), c).state, 'check');
  // 확인해도 위험 신호는 못 지운다: 기한 경과·온도·제한
  assert.strictEqual(R.evaluateLot(lot({ expiry: R.addDays(today, -1), checkedOn: today }), c).state, 'exclude');
  assert.strictEqual(R.evaluateLot(lot({ expiry: '', checkedOn: today }), { ...c, temps: { fridge: { temp: 8 } } }).state, 'hold');
  assert.strictEqual(R.evaluateLot(lot({ name: '우유', expiry: '', checkedOn: today }), { ...c, restrictions: [{ type: 'allergen', key: 'milk', kind: 'diagnosed' }] }).state, 'exclude');
  // 레시피: 쓸 때 확인 재고가 든 메뉴는 추천하되 state=check, 확인 대상 목록을 돌려준다
  const lots = [lot({ name: '쌀' }), lot({ name: '두부', expiry: '' }), lot({ name: '애호박' }), lot({ name: '당근' })];
  const ctx2 = { ...c, tried: ['쌀', '두부', '애호박', '당근'].map(name => ({ name, status: 'ok' })) };
  const r = R.evaluateRecipe(RECIPES[0], lots, evalAll(lots, ctx2), ctx2);
  assert.strictEqual(r.state, 'check'); assert.deepStrictEqual(r.checkItems.map(x => x.label), ['두부']);
  console.log('ok - 쓸 때 확인: 오늘 확인하면 통과, 위험 신호는 확인으로 못 지움, 메뉴는 check로 추천');
})();
(function () {
  const c13 = { today, ageMonths: 13, restrictions: [], tried: [] };
  assert(R.scanRecipeText('방울토마토를 올린다', c13).some(x => x.code === 'texture'));
  assert(R.scanRecipeText('떡을 넣는다', c13).some(x => x.code === 'texture'));
  assert(R.scanRecipeText('소시지를 볶는다', c13).some(x => x.code === 'texture'));
  assert(R.scanRecipeText('고춧가루를 뿌린다', c13).some(x => x.code === 'seasoning'));
  assert.deepStrictEqual(R.scanRecipeText('방울토마토', { today, ageMonths: 48, restrictions: [], tried: [] }).filter(x => x.code === 'texture'), []);
  const g13 = R.guideFor(13), g20 = R.guideFor(20);
  assert(g13.some(g => /0\.7~1cm/.test(g.text)) && !g20.some(g => /0\.7~1cm/.test(g.text)));
  assert(g13.every(g => R.SRC[g.src]), '모든 안내에 출처가 있어야 함');
  assert(R.sizeHintFor(13).length > 0);
  console.log('ok - 월령별 안내: 13개월에는 완료기(0.7~1cm), 20개월에는 제외. 모든 문장에 출처');
})();
(function () {
  const c = { today, ageMonths: 13, restrictions: [], tried: [], temps: {} };
  const meat = (o) => lot({ name: '소고기', expiry: '', purchaseDate: today, location: 'fridge', ...o });
  // 소고기: 받은 날 + 2일 → 오늘은 사용 가능·추정·임박
  let e = R.evaluateLot(meat(), c);
  assert.strictEqual(e.state, 'ok'); assert(e.estimated); assert.strictEqual(e.expiryDate, R.addDays(today, 2)); assert(e.soon);
  // 3일 전에 받았으면 추정 기한 경과 → 제외
  e = R.evaluateLot(meat({ purchaseDate: R.addDays(today, -3) }), c);
  assert.strictEqual(e.state, 'exclude'); assert(e.reasons.some(r => /추정 기한 경과/.test(r.text)));
  // 포장 소비기한이 있으면 그 값이 우선(추정 아님)
  e = R.evaluateLot(meat({ expiry: R.addDays(today, 5) }), c);
  assert(!e.estimated); assert.strictEqual(e.expiryDate, R.addDays(today, 5));
  // 생선 1일 / 다진 소고기 1일 / 달걀 7일 / 냉동 소고기 30일
  assert.strictEqual(R.estimateShelf(meat({ name: '고등어' })).days, 1);
  assert.strictEqual(R.estimateShelf(meat({ name: '다진 소고기' })).days, 1);
  assert.strictEqual(R.estimateShelf(meat({ name: '달걀' })).days, 7);
  assert.strictEqual(R.estimateShelf(meat({ location: 'freezer' })).days, 30);
  assert.strictEqual(R.estimateShelf(meat({ name: '달걀', location: 'freezer' })), null);
  // 추정하지 않는 경우: 가공식품·개봉·해동·조리·채소·두부·위치없음·받은 날 없음
  assert.strictEqual(R.estimateShelf(meat({ processed: true })), null);
  assert.strictEqual(R.estimateShelf(meat({ openedDate: today })), null);
  assert.strictEqual(R.estimateShelf(meat({ thawDate: today })), null);
  assert.strictEqual(R.estimateShelf(meat({ name: '소고기 장조림' })), null);
  assert.strictEqual(R.estimateShelf(meat({ name: '애호박' })), null);
  assert.strictEqual(R.estimateShelf(meat({ name: '두부' })), null);
  assert.strictEqual(R.estimateShelf(meat({ location: 'room' })), null);
  assert.strictEqual(R.estimateShelf(meat({ purchaseDate: '' })), null);
  // 추정 대상이 아니면 여전히 기한 입력 필요(hold)
  assert.strictEqual(R.evaluateLot(meat({ name: '애호박' }), c).state, 'check');
  // 설정에서 끄면 추정 안 함
  assert.strictEqual(R.evaluateLot(meat(), { ...c, estimateExpiry: false }).state, 'check');
  // 냉장고 온도 초과면 추정 기한이 있어도 보류
  assert.strictEqual(R.evaluateLot(meat(), { ...c, temps: { fridge: { temp: 7 } } }).state, 'hold');
  console.log('ok - 받은 날 기준 기한 추정: 소고기 2일·생선 1일·달걀 7일·냉동 30일, 제외 조건, 우선순위, 온도 연동');
})();
(function () {
  const m = (name) => lot({ name, expiry: '', purchaseDate: today, location: 'fridge' });
  assert.strictEqual(R.estimateShelf(m('국산 소고기 국거리 300g')).days, 2);
  assert.strictEqual(R.estimateShelf(m('소고기 볶음용')).days, 2);
  assert.strictEqual(R.estimateShelf(m('한우 장조림')), null);
  assert.strictEqual(R.estimateShelf(m('양념 소불고기')), null);
  console.log('ok - "국산"·"볶음용"은 날고기로 추정, 장조림·양념육은 제외');
})();
(function () {
  const T = '2026-11-30';
  const P = (x) => R.parseLooseDate(x, T);
  assert.strictEqual(P('1205'), '2026-12-05');
  assert.strictEqual(P('12/5'), '2026-12-05');
  assert.strictEqual(P('12.05'), '2026-12-05');
  assert.strictEqual(P('26.12.05'), '2026-12-05');
  assert.strictEqual(P('2026-12-05'), '2026-12-05');
  assert.strictEqual(P('20261205'), '2026-12-05');
  assert.strictEqual(P('261205'), '2026-12-05');
  assert.strictEqual(P('12월 5일'), '2026-12-05');
  assert.strictEqual(P('125'), '2027-01-25');            // 3자리는 M DD → 1월 25일: 60일 넘게 지난 날짜라 내년으로
  assert.strictEqual(P('0105'), '2027-01-05');           // 연도 생략 + 이미 많이 지난 달 → 내년
  assert.strictEqual(P('1125'), '2026-11-25');           // 5일 전은 그대로(이미 지난 기한 감지용)
  assert.strictEqual(P('1331'), null); assert.strictEqual(P('0230'), null); assert.strictEqual(P(''), null); assert.strictEqual(P('abc'), null);
  console.log('ok - 날짜 빠른 입력: 1205·12/5·26.12.05·20261205·12월 5일, 잘못된 날짜는 거부, 연도 생략 처리');
})();
(function () {
  const c = { today, ageMonths: 13, restrictions: [], tried: [], produceDays: 5, temps: {} };
  const v = (name, o) => lot({ name, expiry: '', purchaseDate: today, location: 'fridge', ...o });
  // 채소 기본값: 설정 시 받은 날 + 5일, 미설정(0)이면 확인 필요
  let e = R.evaluateLot(v('애호박'), c);
  assert.strictEqual(e.state, 'ok'); assert(e.estimated); assert.strictEqual(e.expiryDate, R.addDays(today, 5));
  assert.strictEqual(R.evaluateLot(v('애호박'), { ...c, produceDays: 0 }).state, 'check');
  assert(R.isProduce('무') && R.isProduce('국산 당근 500g') && !R.isProduce('두부') && !R.isProduce('무항생제 닭가슴살'));
  assert.strictEqual(R.evaluateLot(v('냉동 애호박', { location: 'freezer' }), c).state, 'check');  // 냉동 채소는 추정 안 함
  // 공식 자료가 있는 품목이 채소 기본값보다 우선(소고기는 2일)
  assert.strictEqual(R.estimateShelf(v('소고기 당근 볶음용'), { produceDays: 5 }).days, 2);
  // 가공식품 채소(예: 당근 주스)는 기본값 미적용
  assert.strictEqual(R.estimateShelf(v('당근 주스', { processed: true }), { produceDays: 5 }), null);
  console.log('ok - 채소·과일 기본 보관일: 설정 시 자동, 미설정이면 확인 필요, 냉동·가공식품 제외, 공식 자료 품목 우선');
})();
(function () {
  const v = (o) => lot({ name: '풀무원 국산 두부 300g', expiry: '', purchaseDate: today, location: 'fridge', processed: true, labelChecked: true, ...o });
  let h = {};
  const rec = (days) => { h = R.recordShelf(h, v({ purchaseDate: '2026-11-01', expiry: R.addDays('2026-11-01', days) })); };
  rec(10); rec(12);
  const c = (history) => ({ today, ageMonths: 13, restrictions: [], tried: [], shelfHistory: history, temps: {} });
  assert.strictEqual(R.evaluateLot(v(), c(h)).state, 'check');                 // 기록 2번: 아직 추정 안 함
  rec(9);                                                                      // 3번째 기록
  let e = R.evaluateLot(v(), c(h));
  assert.strictEqual(e.state, 'ok'); assert(e.estimated); assert.strictEqual(e.expiryDate, R.addDays(today, 9));   // 가장 짧은 9일
  assert(/내 기록 기반/.test(e.reasons.find(r => r.code === 'estimated').text));
  // 같은 상품이라도 용량이 다른 이름이면 같은 키로 묶인다 / 다른 상품은 별개
  assert.strictEqual(R.estimateShelf(v({ name: '풀무원 국산 두부 500g' }), { history: h }).days, 9);
  assert.strictEqual(R.estimateShelf(v({ name: '연두부' }), { history: h }), null);
  // 끄면 추정 안 함 / 포장 날짜 입력하면 그 값 우선
  assert.strictEqual(R.evaluateLot(v(), { ...c(h), learnShelf: false }).state, 'check');
  assert(!R.evaluateLot(v({ expiry: R.addDays(today, 20) }), c(h)).estimated);
  // 비정상 기록(음수·너무 큼)은 무시
  assert.deepStrictEqual(R.recordShelf({}, v({ purchaseDate: '2026-11-10', expiry: '2026-11-01' })), {});
  console.log('ok - 내 기록 기반 추정: 3회 이상·가장 짧은 값, 이름 정규화, 끄기·직접 입력 우선');
})();

// ---- 끼니 구성: 아침 오트밀 / 점심 식판식 / 저녁 한 그릇, 한 끼 200~220g ----
(function () {
  const L = (name, id) => lot({ id, name });
  const lots = [L('오트밀', 'o'), L('소고기 큐브', 'b'), L('쌀 밥', 'r'), L('애호박 큐브', 'z'), L('닭고기', 'c')];
  const ev = Object.fromEntries(lots.map(l => [l.id, R.evaluateLot(l, base)]));
  const ing = (label) => ({ label, match: [label] });
  const run = (rc) => R.evaluateRecipe(Object.assign({ name: 'x', steps: ['익힌다'], source: 'ai-paste' }, rc), lots, ev, Object.assign({}, base, { tried: ['쌀', '소고기', '애호박', '오트밀', '닭고기'].map(n => ({ name: n, status: 'tried' })) }));
  const lunch = (o) => run(Object.assign({ slot: '점심', totalG: 210, ingredients: [ing('쌀'), ing('소고기'), ing('애호박')], dishes: [{ role: '밥', name: '진밥' }, { role: '국', name: '맑은 국' }, { role: '고기', name: '소고기 다짐' }, { role: '야채', name: '애호박' }] }, o));
  t('점심 식판식: 밥·국·고기·야채 + 소고기 + 210g은 통과', () => assert.strictEqual(lunch().state, 'ok'));
  t('점심: 국이 빠지면 추천에서 제외', () => { const e = lunch({ dishes: [{ role: '밥' }, { role: '고기', name: '소고기' }, { role: '야채' }] }); assert.strictEqual(e.state, 'missing'); assert(e.reasons.some(r => r.code === 'slot-roles')); });
  t('점심: 닭고기는 허용 고기(소·돼지·생선)가 아님', () => { const e = lunch({ ingredients: [ing('쌀'), ing('닭고기')], dishes: [{ role: '밥' }, { role: '국' }, { role: '고기', name: '닭고기' }, { role: '야채', name: '애호박' }] }); assert(e.reasons.some(r => r.code === 'slot-protein')); });
  t('분량 200~220g 밖이면 승인 때 확인, 경계값은 통과', () => { assert.strictEqual(lunch({ totalG: 150 }).state, 'check'); assert.strictEqual(lunch({ totalG: 200 }).state, 'ok'); assert.strictEqual(lunch({ totalG: 220 }).state, 'ok'); assert.strictEqual(lunch({ totalG: 221 }).state, 'check'); });
  t('AI 레시피는 분량이 없으면 확인, 샘플 레시피는 묻지 않음', () => { assert(lunch({ totalG: 0 }).reasons.some(r => r.code === 'amount-unknown')); assert(!lunch({ totalG: 0, source: 'sample' }).reasons.some(r => r.code === 'amount-unknown')); });
  t('아침은 오트밀 메뉴만', () => { assert.strictEqual(run({ slot: '아침', totalG: 210, ingredients: [ing('오트밀')] }).state, 'ok'); assert.strictEqual(run({ slot: '아침', totalG: 210, ingredients: [ing('쌀')] }).state, 'missing'); });
  t('저녁 한 그릇은 구성 제한 없이 분량만 확인', () => assert.strictEqual(run({ slot: '저녁', totalG: 210, ingredients: [ing('쌀'), ing('소고기')] }).state, 'ok'));
  t('요청문에 끼니 조건·분량·점심 구성이 들어감', () => {
    const p = R.buildRecipePrompt({ ageMonths: 13, textureLabel: '다진', allowed: [{ code: 'I1', name: '소고기 큐브', qty: 5, unit: '개', location: '냉동', days: 10 }], triedNames: [], recent: [], count: 3, maxMinutes: 30, slot: '점심' });
    assert(/200~220g/.test(p) && /밥·국·고기·야채/.test(p) && /소고기·돼지고기·생선/.test(p) && /totalG/.test(p));
    assert(!/totalG/.test(R.buildRecipePrompt({ ageMonths: 13, textureLabel: '', allowed: [], triedNames: [], recent: [], count: 1, maxMinutes: 20 })));
  });
  t('답변 파싱: totalG·dishes 보존', () => { const r = R.parseAiAnswer(JSON.stringify({ menus: [{ name: 'a', ingredients: [{ id: 'I1', amount: '40g' }], steps: ['s'], totalG: 212.4, dishes: [{ role: '밥', name: '진밥', g: 70 }] }] }), { I1: { id: 'x', name: '소고기' } }); assert.strictEqual(r.menus[0].totalG, 212); assert.strictEqual(r.menus[0].dishes[0].role, '밥'); });
})();

// ---- 큐브 베이스 조합 ----
(function () {
  const exp = '2026-12-14';
  const mk = (id, name, cubeG, qty, extra) => lot(Object.assign({ id, name, cubeG, qty, unit: '개', location: 'freezer', expiry: exp, kind: 'base' }, extra || {}));
  const lots = [mk('g1', '진밥 소분', 70, 8), mk('s1', '육수 큐브', 30, 10), mk('m1', '소고기 큐브', 20, 10), mk('m2', '닭고기 큐브', 20, 10), mk('v1', '애호박 큐브', 20, 10), mk('o1', '오트밀 큐브', 70, 6)];
  const ev = Object.fromEntries(lots.map(l => [l.id, R.evaluateLot(l, base)]));
  const sum = (r) => r.dishes.reduce((n, d) => n + d.g, 0);
  t('종류 추정: 육수·진밥·고기·야채·과일', () => { assert.strictEqual(R.guessCat('육수 큐브'), 'soup'); assert.strictEqual(R.guessCat('진밥 소분'), 'grain'); assert.strictEqual(R.guessCat('소고기 큐브'), 'meat'); assert.strictEqual(R.guessCat('애호박 큐브'), 'veg'); assert.strictEqual(R.guessCat('바나나 큐브'), 'fruit'); });
  t('점심 조합: 밥+국+고기(소·돼지·생선)+야채, 200~220g, 닭고기 제외', () => {
    const r = R.composeMenus('점심', lots, ev, {});
    assert.strictEqual(r.length, 1); const m = r[0];
    assert.deepStrictEqual(m.dishes.map(d => d.role), ['밥', '국', '고기', '야채']);
    assert(sum(m) >= 200 && sum(m) <= 220 && m.totalG === sum(m));
    assert(/소고기/.test(m.name) && !/닭고기/.test(m.name));
    const e = R.evaluateRecipe(m, lots, ev, Object.assign({}, base, { tried: ['진밥', '육수', '소고기', '애호박'].map(n => ({ name: n, status: 'tried' })) }));
    assert.strictEqual(e.state, 'ok');
  });
  t('저녁 한 그릇은 닭고기도 허용, 아침은 오트밀만', () => {
    assert(R.composeMenus('저녁', lots, ev, {}).some(m => /닭고기/.test(m.name)));
    const b = R.composeMenus('아침', lots, ev, {})[0]; assert(/오트밀/.test(b.name) && b.totalG >= 200 && b.totalG <= 220);
  });
  t('종류가 하나라도 없거나 g으로 범위를 못 맞추면 조합 없음', () => {
    assert.deepStrictEqual(R.composeMenus('점심', lots.filter(l => l.id !== 's1'), ev, {}), []);
    const big = lots.map(l => Object.assign({}, l, { cubeG: 500 })); assert.deepStrictEqual(R.composeMenus('저녁', big, ev, {}), []);
  });
  t('기한 지난 큐브는 조합에서 빠짐', () => {
    const l2 = lots.map(l => l.id === 'm1' ? Object.assign({}, l, { expiry: '2026-11-20' }) : l); const ev2 = Object.fromEntries(l2.map(l => [l.id, R.evaluateLot(l, base)]));
    assert(!R.composeMenus('저녁', l2, ev2, {}).some(m => /소고기/.test(m.name)));
  });
  t('조합 메뉴 재료는 lotId로 연결되고 개수를 가짐', () => { const m = R.composeMenus('점심', lots, ev, {})[0]; assert(m.ingredients.every(i => i.lotId && i.count >= 1)); });
})();

// ---- 부족한 큐브 알림 ----
(function () {
  const mk = (id, name, cubeG, qty) => lot({ id, name, cubeG, qty, unit: '개', location: 'freezer', expiry: '2026-12-14', kind: 'base' });
  const lots = [mk('g1', '진밥 소분', 70, 8), mk('s1', '육수 큐브', 30, 10), mk('v1', '애호박 큐브', 20, 10)];
  const ev = Object.fromEntries(lots.map(l => [l.id, R.evaluateLot(l, base)]));
  t('조합이 안 되면 비어 있는 역할을 알려 줌', () => {
    assert.deepStrictEqual(R.composeGaps('점심', lots, ev), ['고기·생선 큐브(소·돼지·생선)']);
    assert.deepStrictEqual(R.composeGaps('저녁', lots, ev), ['고기·생선 큐브']);
    assert.deepStrictEqual(R.composeGaps('아침', lots, ev), ['오트밀 큐브']);
  });
})();

// ---- 메뉴 구성(뿐이 책 구성 방식 참고): 반찬 선택 역할·간식 끼니 ----
(function () {
  const mk = (id, name, cubeG, qty, cat) => lot({ id, name, cubeG, qty, unit: '개', location: 'freezer', expiry: '2026-12-14', kind: 'base', cat });
  const lots = [mk('g1', '진밥 소분', 70, 8, 'grain'), mk('s1', '육수 큐브', 30, 10, 'soup'), mk('m1', '소고기 큐브', 20, 10, 'meat'), mk('v1', '애호박 큐브', 20, 10, 'veg')];
  const ev = (ls) => Object.fromEntries(ls.map(l => [l.id, R.evaluateLot(l, base)]));
  t('반찬 큐브가 없어도 점심은 조합된다(반찬은 선택 역할)', () => {
    const r = R.composeMenus('점심', lots, ev(lots), {}); assert.strictEqual(r.length, 1);
    assert.deepStrictEqual(r[0].dishes.map(d => d.role), ['밥', '국', '고기', '야채']);
    assert.deepStrictEqual(R.composeGaps('점심', lots, ev(lots)), []);
  });
  t('반찬 큐브가 있으면 점심 식판에 함께 담고 200~220g를 지킨다', () => {
    const ls = lots.concat([mk('d1', '달걀찜 큐브', 30, 6, 'side')]); const r = R.composeMenus('점심', ls, ev(ls), { limit: 5 });
    const withSide = r.find(m => m.dishes.some(d => d.role === '반찬')); assert(withSide, JSON.stringify(r.map(m => m.name)));
    assert(withSide.totalG >= 200 && withSide.totalG <= 220);
  });
  t('간식 끼니: 과일·간식 큐브 1개, 분량 범위 없음', () => {
    const ls = [mk('f1', '바나나 큐브', 30, 5, 'fruit'), mk('k1', '고구마 간식 큐브', 40, 5, 'snack')]; const r = R.composeMenus('간식', ls, ev(ls), {});
    assert(r.length >= 1 && r[0].ingredients.length === 1 && r[0].ingredients[0].count === 1);
    assert.strictEqual(R.evaluateRecipe(r[0], ls, ev(ls), Object.assign({}, base, { tried: [{ name: '바나나', status: 'tried' }, { name: '고구마', status: 'tried' }] })).state, 'ok');
    assert.deepStrictEqual(R.composeGaps('간식', [], {}), ['간식·과일 큐브']);
  });
  t('종류 추정: 반찬·간식', () => { assert.strictEqual(R.guessCat('달걀찜 큐브'), 'side'); assert.strictEqual(R.guessCat('고구마 간식 큐브'), 'snack'); assert.strictEqual(R.guessCat('소고기 큐브'), 'meat'); });
})();

// ---- 질병관리청 권고: 직접 만든 큐브 냉동 1주일·냉장 24시간 ----
(function () {
  const c = Object.assign({}, base);
  const mk = (o) => lot(Object.assign({ name: '소고기 큐브', kind: 'base', location: 'freezer', purchaseDate: '2026-11-25', expiry: '2026-12-20', cubeG: 20 }, o));
  t('냉동 큐브 7일 이내는 정상, 8일부터 쓸 때 확인', () => {
    assert.strictEqual(R.evaluateLot(mk({ purchaseDate: '2026-11-23' }), c).state, 'ok');   // 7일
    const e = R.evaluateLot(mk({ purchaseDate: '2026-11-22' }), c);                         // 8일
    assert.strictEqual(e.state, 'check'); assert(e.reasons.some(r => r.code === 'cube-age' && r.src === 'kdcaStorage'));
  });
  t('냉장 큐브는 1일 넘으면 확인, 확인한 날에는 다시 묻지 않음, 사용자가 정한 기한이 더 우선하는 경우 제외', () => {
    assert.strictEqual(R.evaluateLot(mk({ location: 'fridge', purchaseDate: '2026-11-29' }), c).state, 'ok');   // 1일
    assert.strictEqual(R.evaluateLot(mk({ location: 'fridge', purchaseDate: '2026-11-28' }), c).state, 'check'); // 2일
    assert.strictEqual(R.evaluateLot(mk({ purchaseDate: '2026-11-10', checkedOn: today }), c).state, 'ok');
    assert.strictEqual(R.evaluateLot(mk({ purchaseDate: '2026-11-10', expiry: '2026-11-20' }), c).state, 'exclude');
  });
  t('만든 날이 없는 재고는 이 규칙을 적용하지 않음', () => assert.strictEqual(R.evaluateLot(lot({ kind: 'base', location: 'freezer', purchaseDate: '' }), c).state, 'ok'));
})();

t('종류 추정: 건더기 든 국은 국물, 국수는 곡류, 고기 이름은 고기', () => {
  assert.strictEqual(R.guessCat('소고기무국 큐브'), 'soup'); assert.strictEqual(R.guessCat('미역국'), 'soup'); assert.strictEqual(R.guessCat('닭곰탕 소분'), 'soup');
  assert.strictEqual(R.guessCat('쌀국수'), 'grain'); assert.strictEqual(R.guessCat('소고기 큐브'), 'meat'); assert.strictEqual(R.guessCat('무 큐브'), 'veg');
});

// ---- 화이트보드 사진 정리 ----
(function () {
  t('보드 결과 정리: 이름·개수·g·날짜 검사, 같은 재료 합침, 이상한 값은 불확실 처리', () => {
    const rows = R.normalizeBoardItems({ items: [
      { name: ' 소고기 ', qty: 10, cubeG: 20, made: '2026-11-29', loc: 'freezer', sure: true },
      { name: '소고기 큐브', qty: 2 },                              // 같은 재료 → 합침
      { name: '애호박', qty: null },                                  // 개수 모름 → 불확실
      { name: '진밥', qty: 200, made: '2099-01-01', cubeG: 9999, loc: 'garage' }, // 범위 밖 값은 버림
      { name: '', qty: 3 }, { name: '육수', qty: 4, made: '2026-01-01' }   // 이름 없음 제외 / 60일 넘은 날짜는 버림
    ] }, today);
    assert.deepStrictEqual(rows.map(r => [r.name, r.qty]), [['소고기', 12], ['애호박', 0], ['진밥', 0], ['육수', 4]]);
    assert.strictEqual(rows[0].made, '2026-11-29'); assert.strictEqual(rows[0].cubeG, 20); assert.strictEqual(rows[0].sure, true);
    assert.strictEqual(rows[1].sure, false); assert.strictEqual(rows[2].made, ''); assert.strictEqual(rows[2].cubeG, null); assert.strictEqual(rows[2].loc, null); assert.strictEqual(rows[2].sure, false);
    assert.strictEqual(rows[3].made, '');
    assert.deepStrictEqual(R.normalizeBoardItems(null, today), []); assert.deepStrictEqual(R.normalizeBoardItems({ items: 'x' }, today), []);
  });
  t('재고와 맞춰 보기: 새 항목·개수 맞춤·같음·보드에 없는 재고', () => {
    const lots = [lot({ id: 'a', name: '소고기 큐브', qty: 6 }), lot({ id: 'b', name: '소고기 큐브', qty: 4 }), lot({ id: 'c', name: '애호박 큐브', qty: 5 }), lot({ id: 'd', name: '육수 큐브', qty: 3 })];
    const rows = R.normalizeBoardItems({ items: [{ name: '소고기', qty: 12 }, { name: '애호박', qty: 5 }, { name: '진밥', qty: 8 }] }, today);
    const r = R.reconcileBoard(rows, lots);
    assert.deepStrictEqual(r.rows.map(x => [x.name, x.mode, x.have]), [['소고기', 'adjust', 10], ['애호박', 'same', 5], ['진밥', 'new', 0]]);
    assert.deepStrictEqual(r.missing.map(m => [m.name, m.qty]), [['육수 큐브', 3]]);
  });
  t('보드 읽기 요청문: 형식·정(正)자·개인정보 금지', () => {
    const p = R.buildBoardPrompt();
    assert(/"items"/.test(p) && /정\(正\)자/.test(p) && /개인정보/.test(p) && /추측하지 마세요/.test(p));
  });
})();
