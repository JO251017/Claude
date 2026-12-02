/* 기본 레시피 샘플 — 보호자가 검토한 뒤 사용하는 예시이며 안전을 보증하지 않는다.
 * 양념(소금·설탕·간장 등)은 쓰지 않고, 질감·크기는 앱의 "현재 질감" 설정에 맞춰 보호자가 조절한다. */
(function (root) {
  'use strict';
  var HEAT = '고기·달걀은 속까지 충분히 익힌다(육류는 중심온도 75℃에서 1분 이상).';
  var RECIPES = [
    { id: 'r-tofu-rice', slot: '저녁', name: '두부 채소 진밥', minutes: 20,
      ingredients: [
        { label: '쌀·밥', match: ['쌀', '밥'], amount: '한 끼 분량' },
        { label: '두부', match: ['두부'], amount: '1/4모' },
        { label: '애호박', match: ['애호박', '호박'], amount: '2~3cm' },
        { label: '당근', match: ['당근'], amount: '2~3cm' }],
      steps: ['쌀이나 밥에 물을 넉넉히 붓고 부드러워질 때까지 끓여 진밥을 만든다.',
        '애호박과 당근은 잘게 썰어 완전히 무르도록 푹 익힌다.',
        '두부는 끓는 물에 데친 뒤 으깬다.',
        '재료를 모두 섞어 한소끔 끓인다.',
        '아이의 현재 질감 설정에 맞게 크기와 무르기를 조절하고, 한 김 식힌 뒤 온도를 확인한다.'] },
    { id: 'r-beef-zucchini', slot: '저녁', name: '소고기 애호박 진밥', minutes: 25,
      ingredients: [
        { label: '쌀·밥', match: ['쌀', '밥'], amount: '한 끼 분량' },
        { label: '소고기', match: ['소고기', '쇠고기'], amount: '20g' },
        { label: '애호박', match: ['애호박', '호박'], amount: '2~3cm' }],
      steps: ['소고기는 찬물에 잠시 담가 핏물을 빼고 곱게 다진다.',
        '쌀이나 밥에 물을 붓고 끓이다가 소고기와 잘게 썬 애호박을 넣는다.',
        '재료가 완전히 무를 때까지 끓인다. ' + HEAT,
        '아이의 현재 질감 설정에 맞게 조절하고, 식혀서 온도를 확인한다.'] },
    { id: 'r-chicken-potato', slot: '저녁', name: '닭고기 감자 수프', minutes: 25,
      ingredients: [
        { label: '닭고기', match: ['닭고기', '닭가슴살'], amount: '20g' },
        { label: '감자', match: ['감자'], amount: '1/3개' },
        { label: '양파', match: ['양파'], amount: '1/8개' }],
      steps: ['감자와 양파는 잘게 썰고 닭고기는 곱게 다진다.',
        '물에 모든 재료를 넣고 푹 끓인다. ' + HEAT,
        '아이의 현재 질감 설정에 맞게 으깨거나 갈아 농도를 맞춘다.',
        '식혀서 온도를 확인한다.'] },
    { id: 'r-egg-steam', name: '달걀 채소찜', minutes: 15,
      ingredients: [
        { label: '달걀', match: ['달걀', '계란'], amount: '1개' },
        { label: '브로콜리', match: ['브로콜리'], amount: '작은 송이 1~2개' }],
      steps: ['브로콜리를 푹 삶아 곱게 다진다.',
        '달걀을 풀어 물을 약간 섞고 브로콜리를 넣는다.',
        '내열 용기에 담아 속까지 완전히 익도록 찐다. ' + HEAT,
        '식힌 뒤 현재 질감 설정에 맞게 자르거나 으깬다.'] },
    { id: 'r-sweetpotato-banana', name: '고구마 바나나 으깸', minutes: 20,
      ingredients: [
        { label: '고구마', match: ['고구마'], amount: '1/3개' },
        { label: '바나나', match: ['바나나'], amount: '1/3개' }],
      steps: ['고구마를 껍질째 푹 쪄서 껍질을 벗긴다.',
        '고구마와 바나나를 함께 으깬다.',
        '아이의 현재 질감 설정에 맞게 물을 조금 섞어 농도를 조절한다.'] },
    { id: 'r-broccoli-tofu', name: '브로콜리 두부 으깸', minutes: 15,
      ingredients: [
        { label: '두부', match: ['두부'], amount: '1/4모' },
        { label: '브로콜리', match: ['브로콜리'], amount: '작은 송이 2개' }],
      steps: ['브로콜리를 푹 삶아 잘게 다진다.',
        '두부를 끓는 물에 데쳐 으깬다.',
        '두 재료를 섞고 현재 질감 설정에 맞게 크기를 조절한다.'] },
    { id: 'r-oat-banana', slot: '아침', name: '오트밀 바나나 죽', minutes: 10,
      ingredients: [
        { label: '오트밀', match: ['오트밀', '귀리'], amount: '2큰술' },
        { label: '바나나', match: ['바나나'], amount: '1/2개' }],
      steps: ['오트밀에 물을 붓고 부드럽게 퍼질 때까지 끓인다.',
        '바나나를 으깨 넣고 한 번 더 저어 섞는다.',
        '아이의 현재 질감 설정에 맞게 농도를 조절하고 식혀서 온도를 확인한다.'] },
    { id: 'r-pumpkin-beef', slot: '저녁', name: '단호박 소고기 죽', minutes: 30,
      ingredients: [
        { label: '쌀·밥', match: ['쌀', '밥'], amount: '한 끼 분량' },
        { label: '단호박', match: ['단호박'], amount: '3cm' },
        { label: '소고기', match: ['소고기', '쇠고기'], amount: '20g' }],
      steps: ['단호박은 껍질과 씨를 제거해 푹 쪄서 으깬다.',
        '소고기는 핏물을 빼고 곱게 다진다.',
        '쌀이나 밥에 물과 소고기를 넣고 끓이다가 단호박을 넣어 섞는다. ' + HEAT,
        '아이의 현재 질감 설정에 맞게 조절하고 식혀서 온도를 확인한다.'] }
  ];
  root.RECIPES = RECIPES;
  if (typeof module !== 'undefined' && module.exports) module.exports = RECIPES;
})(typeof window !== 'undefined' ? window : globalThis);
