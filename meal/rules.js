/*
 * 안전 판정 규칙 엔진 (AI 미사용, 검토 가능한 명시적 규칙)
 * - 알레르기·금기, 소비기한, 라벨 확인, 새 식품 도입, 질식 주의 단어를 판정한다.
 * - 불확실하거나 확인되지 않은 항목은 "안전"으로 보지 않고 hold(확인 대기)로 둔다.
 * - 브라우저와 Node 양쪽에서 쓸 수 있다.
 */
(function (root) {
  'use strict';

  var RULESET = { version: '2026-11-30.1', checkedOn: '2026-11-30' };

  // 출처 (기관·자료명·링크·기준일). verify=true는 2차 자료로만 확인해 원문 대조가 필요한 항목.
  var SRC = {
    kdcaWeaning: {
      org: '질병관리청 국가건강정보포털', title: '이유기보충식(이유식)',
      url: 'https://health.kdca.go.kr/healthinfo/biz/health/gnrlzHealthInfo/gnrlzHealthInfo/gnrlzHealthInfoView.do?cntnts_sn=5470',
      date: '업데이트 2026-05-12'
    },
    kdcaInfant: {
      org: '질병관리청 국가건강정보포털', title: '식이영양(영유아)',
      url: 'https://health.kdca.go.kr/healthinfo/biz/health/gnrlzHealthInfo/gnrlzHealthInfo/gnrlzHealthInfoView.do?cntnts_sn=5212',
      date: '업데이트 2026-07-07'
    },
    kdcaAnaphylaxis: {
      org: '질병관리청 국가건강정보포털', title: '아나필락시스',
      url: 'https://health.kdca.go.kr/healthinfo/biz/health/gnrlzHealthInfo/gnrlzHealthInfo/gnrlzHealthInfoView.do?cntnts_sn=6684',
      date: '업데이트 2026-05-06'
    },
    mfdsLabel: {
      org: '식품의약품안전처(법제처)', title: '식품 등의 표시·광고에 관한 법률 시행규칙 별표 2',
      url: 'https://www.law.go.kr/flDownload.do?bylClsCd=110201&flSeq=156389291',
      date: '개정 2024-12-30'
    },
    mfdsExpiry: {
      org: '식품의약품안전처 식품안전나라', title: '소비기한 표시제',
      url: 'https://www.foodsafetykorea.go.kr/portal/board/boardDetail.do?bbs_no=bbs001&menu_grp=MENU_NEW01&menu_no=3120&ntctxt_no=1093173',
      date: '2023-02-01'
    },
    mfdsStorage: {
      org: '식품의약품안전처 식품안전나라', title: '소비기한 도입에 따른 올바른 식품 보관방법(소비자편)',
      url: 'https://www.foodsafetykorea.go.kr/portal/board/boardDetail.do?bbs_no=bbs109&menu_grp=MENU_NEW05&menu_no=2873&ntctxt_no=1098866',
      date: '2024-03-25'
    },
    mfdsHeat: {
      org: '식품의약품안전처', title: '지속되는 폭염, 식중독 예방수칙 준수 당부(보도자료)',
      url: 'https://www.isafe.go.kr/DATA/bbs/86/20250804092747634.pdf',
      date: '2025-08-01'
    },
    mfdsHoney: {
      org: '식품의약품안전처', title: '1세 미만 영아에게 벌꿀을 먹이지 마세요(영아 보툴리누스증)',
      url: 'https://mfds.go.kr/brd/m_227/view.do?seq=27318',
      date: '2017-05-15', verify: true
    },
    mfdsGuideline: {
      org: '식품의약품안전처', title: '영유아 단체급식 가이드라인 — 1인 1회 적정 배식량(단계별 이유식 주요내용)',
      url: 'https://mfds.go.kr/brd/m_227/down.do?brd_id=data0018&data_tp=A&file_seq=2&seq=14587',
      date: '2021년 자료(중앙급식관리지원센터 2022-01-10 안내문 기준) · 단체급식용'
    },
    childcare2025: {
      org: '중앙급식관리지원센터(어린이급식관리지원센터)', title: '어린이급식관리지원센터 식단 운영·관리 지침 개정',
      url: 'https://sejong.childcare.go.kr/ccef/community/common/DownloadBoardFile.jsp?ATCHMNFLSEQ=1&BBSGB=47&BID=209866',
      date: '2025-07-14 게시 · 어린이집 단체급식용(가정 적용은 보호자 판단)'
    },
    centerMenu2023: {
      org: '중앙급식관리지원센터(지역센터 배포)', title: '2023년 2월 식단 안내 및 조리지시서 — 만 1~2세 조리시 주의사항',
      url: 'https://central.childcare.go.kr/ccef/community/common/DownloadBoardFile.jsp?ATCHMNFLSEQ=1&BBSGB=549&BID=186983',
      date: '2023-01-19 · 단체급식용'
    },
    mfdsChokeGuide: {
      org: '식품의약품안전처 식품안전나라(어린이급식관리지원센터·질병관리청 자료)', title: '영유아 질식사고 예방 방법',
      url: 'https://www.foodsafetykorea.go.kr/portal/board/boardDetail.do?bbs_no=bbs001&menu_grp=MENU_NEW01&menu_no=3120&ntctxt_no=1094785',
      date: '2023-06-02'
    },
    mfdsShelf: {
      org: '식품의약품안전처 식품안전나라', title: '식중독 예방을 위한 권장 온도가 있다면서요? — 식품별 최대 냉장보관(5℃) 시간',
      url: 'https://www.foodsafetykorea.go.kr/portal/board/boardDetail.do?bbs_no=bbs001&menu_grp=MENU_NEW01&menu_no=3120&ntctxt_no=21793',
      date: '2014-11-26 (오래된 자료)'
    },
    gumiShelf: {
      org: '구미시 통합건강증진센터(지자체)', title: '안전한 식탁 — 식품별 보관 요령 및 보관기간',
      url: 'http://www.gumi.go.kr/health/contents.do?mid=0310030000',
      date: '게시일 확인 필요 · 보관온도 냉장 4℃ 기준'
    },
    kdcaStorage: {
      org: '질병관리청 국가건강정보포털', title: '식이영양(영유아) — 조리한 이유식은 냉장 24시간·냉동 1주일 이내, 1회분씩 소분, 해동한 것 재냉동 금지, 남은 것 재사용 금지',
      url: 'https://health.kdca.go.kr/healthinfo/biz/health/gnrlzHealthInfo/gnrlzHealthInfo/gnrlzHealthInfoView.do?cntnts_sn=5212',
      date: '2020-05-14 게시 · 2026-12-01 확인'
    },
    mfdsFridge: {
      org: '식품의약품안전처 식품안전나라', title: '음식점 식중독 예방 — 냉장·냉동 보관(냉장 4℃ 이하, 냉동 -18℃ 이하, 내부 온도계 설치)',
      url: 'https://www.foodsafetykorea.go.kr/portalmobile/content/detail.do?bbs_no=bbs427&ntctxt_no=1069310',
      date: '게시일 확인 필요 · 영업자용 안내'
    }
  };

  // 규칙 목록(화면 표시용). type: 공식 권고 / 제품 표시 / 제도 / 개별 판단 / 앱 보수 규칙
  var RULES = [
    { id: 'cube-storage', type: '공식 권고', src: 'kdcaStorage',
      text: '조리한 이유식(재료 포함)은 가능한 빨리 먹이고, 냉장 보관은 24시간 이내, 냉동 보관은 1주일 이내에 먹는 것이 좋다. 냉동할 때는 조리 날짜를 적고 1회분씩 나누며, 한 번 해동한 것은 다시 얼리지 않고 남은 것은 재사용하지 않는다.',
      app: '베이스를 만든 지 냉동 7일(냉장 1일)이 넘으면 "쓸 때 확인"으로 표시해요. 먹일 수 있는 기간은 보호자가 정하지만 이 권고를 넘기면 경고해요.' },
    { id: 'new-food', type: '공식 권고', src: 'kdcaWeaning',
      text: '새 음식은 한 번에 한 가지씩 주고, 시작한 뒤 약 3~7일간 알레르기 반응 등을 관찰한다.',
      app: '관찰 기간(기본 3일) 중에는 다른 새 식품이 든 메뉴를 추천하지 않고, 새 식품이 2가지 이상 든 메뉴도 보류한다.' },
    { id: 'no-delay', type: '공식 권고', src: 'kdcaInfant',
      text: '특별한 이유 없이 알레르기 유발 가능 식품을 무조건 늦게 먹일 필요는 없다. 이미 반응이 있었거나 심한 아토피·가족력이 있으면 도입 전 의료진과 상담한다.',
      app: '앱이 식품 도입 시기를 임의로 늦추지 않는다. 보호자가 "상담 필요"로 표시한 식품은 추천에서 제외한다.' },
    { id: 'suspect', type: '공식 권고', src: 'kdcaInfant',
      text: '알레르기가 의심되면 해당 음식을 일단 먹이지 말고, 먹은 음식과 증상 시점을 기록해 의료진과 상담한다. 보호자가 임의로 여러 음식을 제한하면 영양이 부족해질 수 있다.',
      app: '반응을 기록하면 그 식품을 추천에서 제외한다. 앱은 진단하지 않고 재섭취를 권하지 않는다.' },
    { id: 'emergency', type: '공식 권고', src: 'kdcaAnaphylaxis',
      text: '호흡곤란·축 처짐·의식 저하 등은 응급이다. 원인 제거 → 눕히고 의식·호흡 확인 → 119 신고 → 자가주사용 에피네프린이 있으면 허벅지 바깥쪽 근육주사 → 다리 올리기 → 응급실 이송. 후기 반응이 6~12시간 내 올 수 있다.',
      app: '반응 기록 화면과 응급 안내 버튼에 같은 내용을 고정 문구로 표시한다.' },
    { id: 'label-allergen', type: '제품 표시', src: 'mfdsLabel',
      text: '가공식품은 알레르기 유발물질 19종(알류, 우유, 메밀, 땅콩, 대두, 밀, 고등어, 게, 새우, 돼지고기, 복숭아, 토마토, 아황산류, 호두, 닭고기, 쇠고기, 오징어, 조개류, 잣)을 원재료 표시란 근처에 표시해야 하고, 같은 제조시설 사용 시 혼입 가능 문구도 표시한다.',
      app: '가공식품은 보호자가 라벨을 확인하기 전에는 추천하지 않는다(확인 대기).' },
    { id: 'label-names', type: '공식 권고', src: 'kdcaInfant',
      text: '라벨의 작은 글씨까지 읽고, 다른 이름(우유=카제인·유청, 달걀=난백·난황·알부민)과 "같은 제조시설" 문구도 확인한다.',
      app: '라벨 확인 화면에서 원재료 문구를 붙여넣으면 별칭 사전으로 유발 성분을 찾아 표시한다. 사전은 보조 수단이며 최종 확인은 보호자가 한다.' },
    { id: 'expiry', type: '제도', src: 'mfdsExpiry',
      text: '소비기한은 표시된 보관방법을 지켰을 때 섭취해도 안전에 이상이 없는 기한이다. 기준 온도는 냉장 0~10℃, 냉동 -18℃ 이하, 실온 1~35℃이며 기한이 지난 제품은 섭취하지 않는다.',
      app: '포장 표시 기한이 지난 재고는 제외하고 경고한다. 기한 표시가 없으면 확인 대기로 둔다.' },
    { id: 'storage', type: '공식 권고', src: 'mfdsStorage',
      text: '냉장 보관은 4℃ 이하, 냉동은 -18℃ 이하로 설정하고 냉장고는 용량의 70% 이하로 채운다. (출처 간 차이: 식약처 보도자료는 냉장 5℃ 이하로 안내)',
      app: '두 기준이 다르므로 보수적으로 4℃ 이하를 안내한다. 실제 냉장고 온도를 알 수 없으므로 "안전하다"는 표현은 쓰지 않는다.' },
    { id: 'leftover', type: '공식 권고', src: 'mfdsHeat',
      text: '음식은 한 번에 먹을 만큼 준비하고, 남은 음식은 냉장 보관이 가능한 경우가 아니면 폐기한다. 다시 먹을 때는 충분히 재가열한다. 육류는 중심온도 75℃에서 1분 이상, 어패류는 85℃에서 1분 이상 가열한다.',
      app: '남은 음식 보관 가능 기간의 공식 수치는 확인하지 못했다(데이터 없음). 보호자가 먹일 기한을 직접 입력해야 사용 가능으로 본다.' },
    { id: 'refreeze', type: '제품 표시', src: 'mfdsLabel',
      text: '냉동제품에는 "이미 냉동되었으니 해동 후 다시 냉동하지 마십시오" 표시 의무가 있다.',
      app: '해동일이 기록된 재고를 냉동으로 옮기려 하면 보류한다.' },
    { id: 'honey', type: '공식 권고', src: 'mfdsGuideline',
      text: '식약처 영유아 단체급식 가이드라인은 후기 이유식(9~11개월) 단계에서 꿀·시판 우유·사탕 등의 제공을 금지한다. 식약처 별도 자료는 1세 미만 영아에게 벌꿀을 먹이지 않도록 안내한다(영아 보툴리누스증).',
      app: '12개월 미만이면 꿀이 든 재료·메뉴를 제외한다. 13개월 이상은 이 규칙으로 제외하지 않는다.' },
    { id: 'salt-sugar', type: '공식 권고', src: 'mfdsGuideline',
      text: '소금·설탕 등 조미료는 후기(9~11개월)까지 전혀 쓰지 않는 것이 원칙이고, 완료기(12~15개월)에는 성인 분량의 1/2 이하로 최대한 줄인다. 질병관리청도 처음부터 달고 짠 맛에 길들지 않도록 하고 설탕·주스·가당 음료를 피하도록 안내한다.',
      app: '설탕·소금·간장·고춧가루 등 조미 단어가 든 메뉴는 보류하고 보호자 확인을 받는다.' },
    { id: 'choke', type: '공식 권고', src: 'kdcaWeaning',
      text: '기도를 막아 질식을 일으킬 수 있는 고형식(땅콩, 포도알, 익히지 않은 당근)은 피한다. 식약처·어린이급식관리지원센터는 12~35개월에 둥글고 매끄러운 음식(방울토마토·포도·메추리알)은 세로로 작게 썰어 껍질을 벗기고, 딱딱한 음식(견과류·콩)과 찰기 있는 음식(떡)은 제공하지 않도록 안내한다.',
      app: '해당 단어가 든 재료·메뉴는 보류한다. 견과류는 출처마다 안내가 달라(질병관리청: 돌 무렵 도입 / 급식 지침: 만 1~2세 제공 안 함) 통째·알갱이 형태를 추천하지 않는다.' },
    { id: 'size', type: '공식 권고', src: 'mfdsGuideline',
      text: '완료기(12~15개월)는 재료를 0.7~1cm 정도로 잘게 썰어 조리하고 기도가 막히지 않도록 주의한다. 1~2세 급식 지침: 볶음밥 채소 1×1cm 이하, 나물 2cm 이하, 쌈채소 3×3cm, 소시지 1cm 미만.',
      app: '"먹이는 방법" 화면에 개월 구간별로 표시한다. 크기는 어린이집 단체급식 기준이라 가정에서는 보호자가 아이에 맞춰 조절한다.' },
    { id: 'fridge-temp', type: '공식 권고', src: 'mfdsFridge',
      text: '냉장고 온도는 4℃ 이하, 냉동고는 -18℃ 이하가 적당하고 내부 온도를 정확히 측정할 수 있는 온도계를 설치해 확인한다. (식약처 보도자료는 냉장 5℃ 이하로 안내 — 자료 간 차이)',
      app: '보호자가 입력한 최근 온도가 냉장 4℃ 초과 또는 냉동 -18℃ 초과이면 해당 보관 위치의 재고를 "확인 필요"로 보류한다. 새로 측정한 정상 온도를 입력하면 풀린다.' },
    { id: 'texture', type: '개별 판단', src: 'kdcaWeaning',
      text: '모든 아이에게 똑같이 적용할 절대적 지침은 없고, 공식 권고를 바탕으로 아이의 개별 상황에 맞춰 제공한다.',
      app: '월령으로 질감·크기를 자동 결정하지 않는다. 보호자가 설정한 "현재 질감"만 사용한다.' },
    { id: 'shelf-estimate', type: '앱 추정(출처 기반)', src: 'mfdsShelf', src2: 'gumiShelf',
      text: '포장에 소비기한이 없는 신선 날식품은 공식·지자체 자료의 최대 냉장보관 기간으로 추정한다: 익히지 않은 식육·어패류 1~2일(식약처 2014, 5℃), 쇠고기 냉장 3일·돼지·닭 2일·생선 1일·달걀 7일(구미시 보건소, 4℃). 냉동은 쇠고기 1개월, 돼지·닭·생선 15일(구미시).',
      app: '받은 날(재고 입력일)을 기준으로 출처들 중 가장 짧은 값을 쓴다(소고기 2일, 돼지·닭 2일, 생선 1일, 다진 고기 1일, 달걀 7일, 냉동 소고기 30일·돼지·닭·생선 15일). 포장된 가공식품·개봉·해동·조리한 음식은 추정하지 않는다. 포장의 소비기한을 입력하면 그 값이 우선하며, 냉장고 온도가 기준을 넘으면 추정도 보류된다.' },
    { id: 'produce-default', type: '앱 추정(보호자 설정)', src: null,
      text: '채소·과일은 가정용 보관일수의 공식 수치를 확인하지 못했다(데이터 없음).',
      app: '보호자가 설정에서 한 번 정한 "채소·과일 기본 보관일(예: 5일)"을 받은 날에 더해 기한으로 쓴다. 공식 수치가 아니라 보호자의 기준이며, 상태가 이상하면 날짜와 상관없이 쓰지 않는다.' },
    { id: 'learned-shelf', type: '앱 추정(내 기록)', src: null,
      text: '같은 상품을 3번 이상 소비기한과 함께 입력한 기록이 있으면, 받은 날부터 소비기한까지 남은 일수 중 가장 짧은 값을 쓴다.',
      app: '자주 사는 두부·우유 등의 날짜 입력을 줄이기 위한 보조 추정이다. 공식 수치가 아니고 제품마다 날짜가 다를 수 있으므로 "내 기록 기반 추정"으로 표시하고, 포장 날짜를 입력하면 그 값이 우선한다. 설정에서 끌 수 있다.' },
    { id: 'unknown-open', type: '앱 보수 규칙', src: null,
      text: '개봉 후 사용기한의 일반 공식 수치는 확인하지 못했다(데이터 없음).',
      app: '개봉한 재고는 포장 안내를 보고 보호자가 사용기한을 입력해야 사용 가능으로 본다.' }
  ];

  // 알레르기 유발물질 19종과 보조 별칭(보수적으로 넓게 잡음 → 오탐은 보류로 처리)
  var ALLERGENS = [
    { key: 'egg', label: '알류(달걀)', words: ['알류', '달걀', '계란', '난백', '난황', '알부민', '메추리알', '오리알', '마요네즈', '에그'] },
    { key: 'milk', label: '우유', words: ['우유', '카제인', '유청', '치즈', '요거트', '요구르트', '버터', '분유', '크림', '연유', '유당', '락토'] },
    { key: 'buckwheat', label: '메밀', words: ['메밀'] },
    { key: 'peanut', label: '땅콩', words: ['땅콩', '피넛'] },
    { key: 'soy', label: '대두(콩)', words: ['대두', '콩', '두부', '두유', '된장', '간장', '청국장', '레시틴'] },
    { key: 'wheat', label: '밀', words: ['밀가루', '소맥', '글루텐', '빵', '국수', '파스타', '라면', '수제비', '쿠키', '과자'], exact: ['밀'] },
    { key: 'mackerel', label: '고등어', words: ['고등어'] },
    { key: 'crab', label: '게', words: ['꽃게', '대게', '게살', '게맛살', '게장', '크랩', '홍게'], label19: /(^|[\s,()·、/])게(\s|,|\)|함유|$)/ },
    { key: 'shrimp', label: '새우', words: ['새우'] },
    { key: 'pork', label: '돼지고기', words: ['돼지', '삼겹', '목살', '햄', '베이컨', '소시지'] },
    { key: 'peach', label: '복숭아', words: ['복숭아', '백도', '황도'] },
    { key: 'tomato', label: '토마토', words: ['토마토', '케첩', '케찹'] },
    { key: 'sulfite', label: '아황산류', words: ['아황산', '이산화황', '메타중아황산'] },
    { key: 'walnut', label: '호두', words: ['호두'] },
    { key: 'chicken', label: '닭고기', words: ['닭', '치킨'] },
    { key: 'beef', label: '쇠고기', words: ['쇠고기', '소고기', '한우', '우둔', '사태'] },
    { key: 'squid', label: '오징어', words: ['오징어'] },
    { key: 'shellfish', label: '조개류', words: ['조개', '굴', '전복', '홍합', '바지락', '모시조개'] },
    { key: 'pinenut', label: '잣', words: ['잣'] }
  ];
  var ALLERGEN_BY_KEY = {};
  ALLERGENS.forEach(function (a) { ALLERGEN_BY_KEY[a.key] = a; });

  var KIND_LABEL = {
    diagnosed: '진단된 알레르기', suspected: '의심 반응', consult: '의료진 상담 필요',
    taboo: '가족 금기·종교', dislike: '비선호'
  };

  var SEASONING = ['소금', '설탕', '간장', '된장', '고추장', '고춧가루', '케첩', '케찹', '마요네즈', '시럽', '올리고당', '조미료', '다시다', '굴소스', '참치액', '액젓', '쌈장', '미원', '맛소금'];
  // 12~35개월 급식 지침(2025)과 식단 안내(2023)에서 주의·제외를 안내한 형태. 단어에 걸리면 보류하고 보호자가 크기·조리를 확인한다.
  var TEXTURE_WORDS = [
    { words: ['방울토마토', '메추리알'], text: '둥글고 매끄러운 음식 — 세로로 작게 썰고 껍질 제거', src: 'childcare2025' },
    { words: ['떡', '찹쌀떡', '새알심', '경단', '인절미'], text: '찰기 있는 음식 — 12~35개월 급식 지침은 제공하지 않음', src: 'childcare2025' },
    { words: ['젤리', '사탕'], text: '기도를 막으면 틈이 생기지 않는 형태 — 제공하지 않음', src: 'childcare2025' },
    { words: ['진미채', '콩조림'], text: '소화·저작이 어려워 1~2세 급식 지침이 제외한 음식', src: 'childcare2025' },
    { words: ['소시지', '비엔나'], text: '1cm 미만으로 잘게 잘라야 하는 음식', src: 'childcare2025' }
  ];
  var CHOKE = ['통땅콩', '땅콩', '포도', '생당근', '날당근', '익히지 않은 당근', '견과', '호두', '잣', '아몬드', '캐슈'];

  // ---------- 날짜 ----------
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function ymd(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function parseYmd(s) {
    if (!s) return null;
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s));
    if (!m) return null;
    return new Date(+m[1], +m[2] - 1, +m[3]);
  }
  function daysBetween(fromStr, toStr) {
    var a = parseYmd(fromStr), b = parseYmd(toStr);
    if (!a || !b) return null;
    return Math.round((b - a) / 86400000);
  }
  function addDays(str, n) {
    var d = parseYmd(str); d.setDate(d.getDate() + n); return ymd(d);
  }
  function ageMonths(birthStr, todayStr) {
    var b = parseYmd(birthStr), t = parseYmd(todayStr);
    if (!b || !t) return null;
    var m = (t.getFullYear() - b.getFullYear()) * 12 + (t.getMonth() - b.getMonth());
    if (t.getDate() < b.getDate()) m -= 1;
    return Math.max(0, m);
  }

  // ---------- 이름·알레르기 ----------
  function normalizeName(s) {
    return String(s || '').toLowerCase()
      .replace(/\[[^\]]*\]|\([^)]*\)/g, ' ')
      .replace(/\d+(\.\d+)?\s*(kg|g|ml|l|리터|입|구|개|팩|봉|통|병|박스|세트)/gi, ' ')
      .replace(/[^0-9a-z가-힣]/g, '');
  }

  function wordsMatch(text, a) {
    var t = String(text || '');
    var i;
    for (i = 0; i < a.words.length; i++) if (t.indexOf(a.words[i]) >= 0) return true;
    if (a.exact) {
      for (i = 0; i < a.exact.length; i++) {
        var re = new RegExp('(^|[\\s,()·、/])' + a.exact[i] + '(\\s|,|\\)|함유|$)');
        if (re.test(t)) return true;
      }
    }
    if (a.label19 && a.label19.test(t)) return true;
    return false;
  }

  // 텍스트(상품명·원재료 문구·조리 설명)에서 유발물질 키를 찾는다.
  function detectAllergens(text) {
    var out = [];
    ALLERGENS.forEach(function (a) { if (wordsMatch(text, a)) out.push(a.key); });
    return out;
  }

  function containsAny(text, list) {
    var t = String(text || '');
    for (var i = 0; i < list.length; i++) if (t.indexOf(list[i]) >= 0) return list[i];
    return null;
  }

  function restrictionLabel(r) {
    if (r.type === 'allergen') return (ALLERGEN_BY_KEY[r.key] || { label: r.key }).label;
    return r.text;
  }

  // 이름·텍스트 한 줄이 제한/연령 규칙에 걸리는지. level: exclude | hold
  function checkText(text, ctx, opts) {
    var out = [];
    var t = String(text || '');
    var o = opts || {};
    if (ctx.ageMonths != null && ctx.ageMonths < 12 && /꿀|벌꿀|허니/.test(t)) {
      out.push({ level: 'exclude', code: 'honey', text: '12개월 미만에게 꿀 금지', src: 'mfdsHoney' });
    }
    var detected = detectAllergens(t);
    (ctx.restrictions || []).forEach(function (r) {
      if (r.active === false || r.kind === 'dislike') return;
      var hit = false;
      if (r.type === 'allergen') hit = detected.indexOf(r.key) >= 0 || (o.tags || []).indexOf(r.key) >= 0;
      else hit = !!r.text && t.indexOf(r.text) >= 0;
      if (hit) out.push({ level: 'exclude', code: 'restriction', text: KIND_LABEL[r.kind] + ': ' + restrictionLabel(r) + ' 포함', src: 'kdcaInfant' });
    });
    return out;
  }

  function scanRecipeText(text, ctx) {
    var out = checkText(text, ctx);
    var s = containsAny(text, SEASONING);
    if (s) out.push({ level: 'hold', code: 'seasoning', text: '조미 재료(' + s + ') 언급 — 간·당 주의, 보호자 확인', src: 'kdcaWeaning' });
    var c = containsAny(text, CHOKE);
    if (c) out.push({ level: 'hold', code: 'choke', text: '질식 주의 재료(' + c + ') — 통째 형태 금지, 보호자 확인', src: 'kdcaWeaning' });
    if (ctx.ageMonths == null || ctx.ageMonths <= 35) {
      TEXTURE_WORDS.forEach(function (g) {
        var w = containsAny(text, g.words);
        if (w) out.push({ level: 'hold', code: 'texture', text: w + ': ' + g.text, src: g.src });
      });
    }
    return out;
  }

  // ---------- 재고 로트 판정 ----------
  function effectiveExpiry(lot) {
    var ds = [lot.expiry, lot.useBy].filter(Boolean).sort();
    return ds[0] || null;
  }

  function evaluateLot(lot, ctx) {
    var res = { state: 'ok', reasons: [], days: null, soon: false, expired: false, gone: false };
    function add(level, code, text, src) {
      res.reasons.push({ level: level, code: code, text: text, src: src || null });
      if (level === 'exclude') res.state = 'exclude';
      else if (level === 'hold' && res.state !== 'exclude') res.state = 'hold';
      else if (level === 'check' && res.state === 'ok') res.state = 'check';
    }
    // 쓸 때 확인: 기한·라벨처럼 보호자가 포장을 보면 해결되는 항목. 오늘 이미 확인했으면(checkedOn) 다시 묻지 않는다.
    function chk(code, text, src) { if (lot.checkedOn === ctx.today) return; add('check', code, text, src); }
    if (lot.status === 'used' || lot.status === 'discarded' || !(lot.qty > 0)) {
      res.gone = true; res.state = 'gone';
      res.reasons.push({ level: 'gone', code: 'gone', text: lot.status === 'discarded' ? '폐기됨' : '사용 완료', src: null });
      return res;
    }
    var printed = effectiveExpiry(lot);
    var est = (!printed && ctx.estimateExpiry !== false) ? estimateShelf(lot, { produceDays: ctx.produceDays, history: ctx.shelfHistory, learn: ctx.learnShelf }) : null;
    var exp = printed || (est && est.date);
    res.expiryDate = exp || null; res.estimated = !!est; res.est = est;
    if (exp) {
      res.days = daysBetween(ctx.today, exp);
      if (res.days < 0) { res.expired = true; add('exclude', 'expired', (est ? '추정 기한 경과 (받은 날 ' + est.received + ' + ' + est.days + '일)' : '기한 경과 (' + exp + ')'), est ? ((est.cat.srcs && est.cat.srcs[0]) || null) : 'mfdsExpiry'); }
      else if (res.days <= 2) res.soon = true;
      if (est) res.reasons.push({ level: 'info', code: 'estimated', text: '포장 날짜를 입력하지 않아 받은 날(' + est.received + ') 기준으로 추정한 기한이에요: ' + est.cat.label + (est.guardian || est.learned ? ' — ' : ' ' + (est.loc === 'fridge' ? '냉장' : '냉동') + ' ' + est.days + '일 — ') + est.cat.note, src: (est.cat.srcs && est.cat.srcs[0]) || null });
    }
    checkText(lot.name, ctx, { tags: lot.allergens }).forEach(function (r) { add(r.level, r.code, r.text, r.src); });
    (lot.mayContain || []).forEach(function (k) {
      (ctx.restrictions || []).forEach(function (r) {
        if (r.type === 'allergen' && r.key === k && r.active !== false && r.kind !== 'dislike') {
          add('hold', 'may-contain', '라벨의 혼입 가능 문구(' + ((ALLERGEN_BY_KEY[k] || {}).label || k) + ') — 보호자 판단 필요', 'mfdsLabel');
        }
      });
    });
    if (!lot.location) add('hold', 'no-location', '보관 위치 미확인', 'mfdsStorage');
    var restricted = (ctx.restrictions || []).some(function (r) { return r.active !== false && r.kind !== 'dislike'; });
    var tr = ctx.temps && ctx.temps[lot.location];
    if (tr && lot.location === 'fridge' && tr.temp > 4) add('hold', 'temp', '냉장고 온도 ' + tr.temp + '℃ (4℃ 이하 권장' + (tr.temp <= 5 ? ', 자료에 따라 5℃ 이하' : '') + ') — 보관 상태 확인 필요', 'mfdsFridge');
    if (tr && lot.location === 'freezer' && tr.temp > -18) add('hold', 'temp', '냉동고 온도 ' + tr.temp + '℃ (-18℃ 이하 권장) — 보관 상태 확인 필요', 'mfdsFridge');
    if (lot.processed && !lot.labelChecked) {
      // 알레르기·금기가 등록돼 있거나 엄격 모드면 라벨 확인 전에는 추천하지 않는다. 아니면 쓸 때 확인한다.
      if (restricted || ctx.labelMode === 'strict') add('hold', 'label', '가공식품 — 라벨(원재료·알레르기 표시) 확인 필요', 'mfdsLabel');
      else chk('label', '가공식품 — 쓰기 전에 원재료·알레르기 표시를 확인하세요', 'mfdsLabel');
    }
    // 직접 만든 큐브: 질병관리청 권고(냉동 1주일, 냉장 24시간)를 넘긴 경우
    if (lot.kind === 'base' && lot.purchaseDate && (lot.location === 'freezer' || lot.location === 'fridge')) {
      var made = daysBetween(lot.purchaseDate, ctx.today), lim = lot.location === 'freezer' ? 7 : 1;
      if (made > lim) chk('cube-age', '만든 지 ' + made + '일 — 질병관리청은 ' + (lot.location === 'freezer' ? '냉동 1주일' : '냉장 24시간') + ' 이내 섭취를 권해요', 'kdcaStorage');
    }
    if (!lot.expiry && !lot.useBy && !est) chk('no-date', '쓰기 전에 포장의 소비기한이 지나지 않았는지 확인하세요', 'mfdsExpiry');
    else if (lot.openedDate && !lot.useBy) chk('open-unknown', '개봉한 식품 — 쓰기 전에 포장 안내의 사용기한을 확인하세요');
    if (lot.thawDate && lot.location === 'freezer') add('hold', 'refreeze', '해동 이력이 있는데 냉동 보관으로 표시됨 — 재냉동 금지', 'mfdsLabel');
    if (lot.cookedDate && !lot.useBy) chk('leftover', '남은 음식 — 쓰기 전에 보관 상태와 시간을 확인하세요', 'mfdsHeat');
    if (lot.verified === false) chk('unverified', '입력 내용을 확인하세요');
    return res;
  }

  // ---------- 레시피 판정 ----------
  function foodTried(name, tried) {
    var n = normalizeName(name);
    if (!n) return false;
    return (tried || []).some(function (t) {
      var tn = normalizeName(t.name);
      return tn && (n.indexOf(tn) >= 0 || tn.indexOf(n) >= 0);
    });
  }

  // ---------- 끼니 구성(보호자 설정) ----------
  // 공식 수치가 아니라 보호자가 정한 식단 틀이다. 한 끼 분량은 g으로 가정한다.
  var MEAL_PLAN = {
    min: 200, max: 220, unit: 'g',
    slots: {
      '아침': { label: '오트밀', rule: '오트밀 한 그릇' },
      '점심': { label: '식판식', rule: '밥 + 국 + 고기(소고기·돼지고기·생선 중 하나) + 야채 (+ 반찬 선택)', roles: ['밥', '국', '고기', '야채'] },
      '저녁': { label: '한 그릇 요리', rule: '한 그릇으로 완결되는 요리(밥·고기·야채가 한 그릇에)' },
      '간식': { label: '간식', rule: '과일·간식 큐브 1개', range: [0, 100000], single: true }
    }
  };
  var PROTEIN_RE = /소고기|쇠고기|한우|돼지|생선|대구|명태|가자미|연어|조기|흰살/;
  function slotFit(recipe) {
    var out = [], sl = recipe.slot && MEAL_PLAN.slots[recipe.slot];
    if (!sl || recipe.slot === '간식') return out;
    var names = (recipe.ingredients || []).map(function (i) { return i.label; }).join(' ') + ' ' + (recipe.name || '');
    if (recipe.slot === '아침' && !/오트밀|귀리/.test(names)) out.push({ level: 'missing', code: 'slot-oat', text: '아침은 오트밀 메뉴만 추천해요' });
    if (recipe.slot === '점심') {
      var roles = (recipe.dishes || []).map(function (d) { return d.role; });
      var lack = sl.roles.filter(function (r) { return roles.indexOf(r) < 0; });
      if (lack.length) out.push({ level: 'missing', code: 'slot-roles', text: '점심은 밥·국·고기·야채가 모두 있어야 해요 (빠짐: ' + lack.join(', ') + ')' });
      var meat = (recipe.dishes || []).filter(function (d) { return d.role === '고기'; }).map(function (d) { return d.name; }).join(' ') + ' ' + names;
      if (!PROTEIN_RE.test(meat)) out.push({ level: 'missing', code: 'slot-protein', text: '점심 고기는 소고기·돼지고기·생선 중에서만 써요' });
    }
    var g = Number(recipe.totalG);
    if (!(g > 0)) { if (recipe.source === 'ai-paste') out.push({ level: 'check', code: 'amount-unknown', text: '한 끼 분량(' + MEAL_PLAN.min + '~' + MEAL_PLAN.max + MEAL_PLAN.unit + ')이 적혀 있지 않아요 — 승인할 때 확인하세요' }); }
    else if (g < MEAL_PLAN.min || g > MEAL_PLAN.max) out.push({ level: 'check', code: 'amount', text: '한 끼 분량 ' + g + MEAL_PLAN.unit + ' — 목표 ' + MEAL_PLAN.min + '~' + MEAL_PLAN.max + MEAL_PLAN.unit + '를 벗어나요' });
    return out;
  }

  // ---------- 큐브 베이스 조합 ----------
  // 모든 재고를 큐브로 소분해 두므로, 끼니 구성(탄수화물+단백질+채소 뼈대에 국·반찬을 더함)에 맞게 큐브를 골라 한 끼 분량(200~220g)으로 조합한다.
  var CATS = [['grain', '곡류·밥'], ['soup', '국물·육수'], ['meat', '고기·생선'], ['veg', '야채'], ['side', '반찬'], ['fruit', '과일'], ['snack', '간식']];
  function guessCat(name) {
    var n = String(name || '');
    if (/육수|국물|사골|멸치|다시/.test(n)) return 'soup';
    if (/오트밀|귀리|진밥|죽|밥|쌀|국수|미음/.test(n)) return 'grain';
    if (/(국|탕)( |$)/.test(n.replace(/큐브|소분/g,'').trim() + ' ')) return 'soup';   // 소고기무국·미역국처럼 건더기가 든 국
    if (/간식|쿠키|팬케이크|핑거|떡/.test(n)) return 'snack';
    if (/반찬|무침|나물|찜|조림/.test(n)) return 'side';
    if (/소고기|쇠고기|돼지|생선|대구|명태|가자미|연어|조기|닭|고기|달걀|계란|두부/.test(n)) return 'meat';
    if (/바나나|사과|배|딸기|과일|블루베리|복숭아/.test(n)) return 'fruit';
    return 'veg';
  }
  function catOf(l) { return l.cat || guessCat(l.name); }
  var COMPOSE = {
    '아침': [{ role: '오트밀', cat: 'grain', only: /오트밀|귀리/, share: 1 }],
    '점심': [{ role: '밥', cat: 'grain', not: /오트밀|귀리/, share: 0.35 }, { role: '국', cat: 'soup', share: 0.25 }, { role: '고기', cat: 'meat', only: PROTEIN_RE, share: 0.2 }, { role: '야채', cat: 'veg', share: 0.2 }, { role: '반찬', cat: 'side', share: 0.1, optional: true }],
    '저녁': [{ role: '밥', cat: 'grain', not: /오트밀|귀리/, share: 0.4 }, { role: '고기', cat: 'meat', share: 0.3 }, { role: '야채', cat: 'veg', share: 0.3 }],
    '간식': [{ role: '간식', cats: ['snack', 'fruit'], share: 1 }]
  };
  function poolsFor(slot, lots, evals) {
    var roles = COMPOSE[slot] || [];
    var usable = lots.filter(function (l) { var e = evals[l.id]; return e && (e.state === 'ok' || e.state === 'check') && l.cubeG > 0; });
    return roles.map(function (r) {
      var cats = r.cats || [r.cat];
      return usable.filter(function (l) { return cats.indexOf(catOf(l)) >= 0 && (!r.only || r.only.test(l.name)) && (!r.not || !r.not.test(l.name)); })
        .sort(function (a, b) { var da = evals[a.id].days, db = evals[b.id].days; return (da == null ? 999 : da) - (db == null ? 999 : db); }).slice(0, 3);
    });
  }
  // 조합이 안 될 때 비어 있는 역할(예: 고기·생선 큐브 없음)을 알려 준다. 선택 역할(반찬)은 없어도 된다.
  var ROLE_TEXT = { '오트밀': '오트밀 큐브', '밥': '밥(곡류) 큐브', '국': '국물·육수 큐브', '고기': '고기·생선 큐브', '야채': '야채 큐브', '반찬': '반찬 큐브', '간식': '간식·과일 큐브' };
  function composeGaps(slot, lots, evals) {
    var roles = COMPOSE[slot] || [], pools = poolsFor(slot, lots, evals), miss = [];
    roles.forEach(function (r, i) { if (!r.optional && !pools[i].length) miss.push(ROLE_TEXT[r.role] + (slot === '점심' && r.role === '고기' ? '(소·돼지·생선)' : '')); });
    return miss;
  }
  function composeMenus(slot, lots, evals, opts) {
    var o = opts || {}, allRoles = COMPOSE[slot], sl = MEAL_PLAN.slots[slot] || {};
    if (!allRoles) return [];
    var rng = sl.range || [MEAL_PLAN.min, MEAL_PLAN.max], target = sl.range ? 0 : (MEAL_PLAN.min + MEAL_PLAN.max) / 2, maxN = sl.single ? 1 : 8;
    var allPools = poolsFor(slot, lots, evals);
    var req = [], withOpt = [];
    allRoles.forEach(function (r, i) { if (!r.optional) req.push(i); });
    if (req.some(function (i) { return !allPools[i].length; })) return [];
    var optIdx = []; allRoles.forEach(function (r, i) { if (r.optional && allPools[i].length) optIdx.push(i); });
    var variants = [req]; if (optIdx.length) variants.push(req.concat(optIdx));
    var out = [];
    variants.forEach(function (idxs, vi) {
      var roles = idxs.map(function (i) { return allRoles[i]; }), pools = idxs.map(function (i) { return allPools[i]; });
      var combos = [[]];
      pools.forEach(function (p) { var nx = []; combos.forEach(function (c) { p.forEach(function (l) { nx.push(c.concat([l])); }); }); combos = nx; });
      combos.forEach(function (c) {
        var best = null, counts = [];
        (function rec(i, total, cost) {
          if (i === c.length) { if (total >= rng[0] && total <= rng[1] && (!best || cost < best.cost)) best = { cost: cost, counts: counts.slice() }; return; }
          for (var n = 1; n <= Math.min(Math.floor(c[i].qty), maxN); n++) {
            var g = n * c[i].cubeG; if (total + g > rng[1]) break;
            counts[i] = n; rec(i + 1, total + g, cost + Math.abs(g - roles[i].share * target));
          }
        })(0, 0, 0);
        if (!best) return;
        var score = vi ? 1 : 0, total = 0;
        c.forEach(function (l, k) { var d = evals[l.id].days; if (d != null && d <= 3) score += 3; total += best.counts[k] * l.cubeG; });
        var name = c.map(function (l) { return l.name; }).join(' + ');
        if ((o.recent || []).indexOf(name) >= 0) score -= 5;
        score -= best.cost / 100;
        var heat = roles.some(function (r) { return r.cat === 'meat'; });
        out.push({ score: score, keyIdx: Math.max(0, roles.map(function (r) { return r.cat; }).indexOf('meat')), recipe: {
          id: 'cmp-' + slot + '-' + c.map(function (l) { return l.id; }).join('-'), name: name, slot: slot, minutes: 10, source: 'compose', totalG: total,
          dishes: c.map(function (l, k) { return { role: roles[k].role, name: l.name, g: best.counts[k] * l.cubeG }; }),
          ingredients: c.map(function (l, k) { return { label: l.name, lotId: l.id, match: [l.name], amount: best.counts[k] + '개 (' + (best.counts[k] * l.cubeG) + 'g)', count: best.counts[k] }; }),
          steps: ['냉동 큐브를 꺼내 냄비나 전자레인지에서 속까지 데운다.' + (heat ? ' 고기·생선 큐브는 중심까지 충분히 다시 가열한다(중심온도 75℃ 1분 이상).' : ''),
            slot === '점심' ? '밥·국·고기·야채(·반찬)를 식판에 나눠 담는다.' : slot === '저녁' ? '모두 한 그릇에 담아 섞는다.' : '한 그릇에 담는다.',
            '식힌 뒤 온도를 확인하고 먹인다. 해동한 큐브는 다시 얼리지 않는다.'] } });
      });
    });
    out.sort(function (a, b) { return b.score - a.score; });
    var seen = {}, res = [];
    out.forEach(function (x) { var k = x.recipe.ingredients[x.keyIdx].lotId; if (!seen[k] && res.length < (o.limit || 3)) { seen[k] = 1; res.push(x.recipe); } });
    return res;
  }

  function evaluateRecipe(recipe, lots, evals, ctx) {
    var res = { state: 'ok', reasons: [], ingredients: [], soonCount: 0, newFoods: [], checkItems: [] };
    function add(level, code, text, src) {
      res.reasons.push({ level: level, code: code, text: text, src: src || null });
      var rank = { ok: 0, check: 1, missing: 2, hold: 3, exclude: 4 };
      var target = level === 'exclude' ? 'exclude' : level === 'hold' ? 'hold' : level === 'check' ? 'check' : 'missing';
      if (rank[target] > rank[res.state]) res.state = target;
    }
    (recipe.ingredients || []).forEach(function (ing) {
      var info = { label: ing.label, state: 'missing', lot: null, reasons: [] };
      var pool = lots.filter(function (l) {
        if (ing.lotId) return l.id === ing.lotId;
        return (ing.match || [ing.label]).some(function (m) { return normalizeName(l.name).indexOf(normalizeName(m)) >= 0; });
      });
      function byDays(a, b) {
        var da = evals[a.id].days, db = evals[b.id].days;
        return (da == null ? 999 : da) - (db == null ? 999 : db);
      }
      var oks = pool.filter(function (l) { return evals[l.id] && evals[l.id].state === 'ok'; }).sort(byDays);
      var checks = pool.filter(function (l) { return evals[l.id] && evals[l.id].state === 'check'; }).sort(byDays);
      if (oks.length) {
        info.state = 'ok'; info.lot = oks[0];
        if (evals[oks[0].id].soon) res.soonCount++;
      } else if (checks.length) {
        info.state = 'check'; info.lot = checks[0]; info.reasons = evals[checks[0].id].reasons;
        if (evals[checks[0].id].soon) res.soonCount++;
        res.checkItems.push({ label: ing.label, lot: checks[0] });
      } else {
        var held = pool.filter(function (l) { return evals[l.id] && evals[l.id].state === 'hold'; });
        var excl = pool.filter(function (l) { return evals[l.id] && evals[l.id].state === 'exclude'; });
        if (held.length) { info.state = 'hold'; info.reasons = evals[held[0].id].reasons; info.lot = held[0]; }
        else if (excl.length) { info.state = 'missing'; info.reasons = evals[excl[0].id].reasons; }
        else if (!ing.optional) info.state = 'missing';
        else info.state = 'ok';
      }
      // 재고와 무관하게 재료 이름 자체가 제한/연령 규칙에 걸리는지
      checkText(ing.label + ' ' + (info.lot ? info.lot.name : ''), ctx, { tags: info.lot ? info.lot.allergens : [] }).forEach(function (r) {
        add(r.level, r.code, ing.label + ': ' + r.text, r.src);
      });
      if (!ing.optional) {
        if (info.state === 'hold') add('hold', 'ing-hold', ing.label + ': 확인 대기 재고', null);
        else if (info.state === 'missing') add('missing', 'ing-missing', ing.label + ': 사용 가능한 재고 없음', null);
        else if (info.state === 'check') add('check', 'ing-check', ing.label + ': 쓸 때 포장 확인', null);
      }
      var nm = info.lot ? info.lot.name : ing.label;
      if (!foodTried(nm, ctx.tried) && !foodTried(ing.label, ctx.tried)) res.newFoods.push(ing.label);
      res.ingredients.push(info);
    });
    scanRecipeText([recipe.name, (recipe.steps || []).join(' '), (recipe.ingredients || []).map(function (i) { return i.amount || ''; }).join(' ')].join(' '), ctx)
      .forEach(function (r) { add(r.level, r.code, r.text, r.src); });
    slotFit(recipe).forEach(function (r) { add(r.level, r.code, r.text, null); });
    var observing = (ctx.tried || []).filter(function (t) { return t.status === 'observing' && t.observeUntil && t.observeUntil >= ctx.today; });
    if (res.newFoods.length >= 2) add('hold', 'new-multi', '새 식품이 2가지 이상(' + res.newFoods.join(', ') + ') — 한 번에 한 가지씩', 'kdcaWeaning');
    if (observing.length && res.newFoods.length) {
      add('hold', 'new-observing', '관찰 중인 새 식품(' + observing.map(function (t) { return t.name; }).join(', ') + ')이 있어 다른 새 식품(' + res.newFoods.join(', ') + ') 보류', 'kdcaWeaning');
    }
    return res;
  }

  // ---------- 화이트보드 사진 정리 ----------
  // 소분한 큐브 목록을 적은 화이트보드 사진을 AI가 읽은 결과(JSON)를 검사·정리하고, 현재 재고와 맞춰 본다.
  function boardKey(name) { return normalizeName(String(name || '').replace(/큐브|소분/g, '')); }
  function buildBoardPrompt() {
    return [
      '이 사진은 냉동실에 소분해 둔 큐브 목록을 적은 화이트보드입니다. 적힌 항목을 줄마다 읽어 JSON 하나로만 답하세요(설명 금지).',
      '형식: {"items":[{"name":"소고기","qty":10,"cubeG":20,"made":"2026-12-01","loc":"freezer","sure":true}],"unreadable":["읽지 못한 줄"]}',
      '- name: 적힌 재료·베이스 이름(예: 소고기, 애호박, 진밥, 육수). 이름만 쓰고 개수·날짜는 name에 넣지 마세요.',
      '- qty: 큐브 개수. 숫자로 적혀 있으면 그 값, 막대·점·바를 정(正)자로 센 표시면 센 값. 알 수 없으면 null.',
      '- cubeG: 1개당 g이 적혀 있을 때만(예: 20g → 20). 없으면 null.',
      '- made: 소분한 날짜가 적혀 있을 때만 YYYY-MM-DD. 연도가 없거나 불확실하면 null.',
      '- loc: 냉동/냉장 표시가 있을 때만 freezer 또는 fridge. 없으면 null.',
      '- sure: 글씨가 흐리거나 확실하지 않으면 false.',
      '- 취소선이 그어진 항목, 목록이 아닌 낙서는 제외하세요. 보이지 않는 글자는 추측하지 마세요.',
      '- 사람 이름·주소·전화번호 등 개인정보는 읽지도 출력하지도 마세요.'
    ].join('\n');
  }
  function normalizeBoardItems(data, today) {
    var items = data && Array.isArray(data.items) ? data.items : [], out = [], idx = {};
    items.forEach(function (it) {
      var name = String((it && it.name) || '').replace(/\s+/g, ' ').trim().slice(0, 30);
      if (!name) return;
      var qty = Math.round(Number(it.qty)), g = Number(it.cubeG), made = parseYmd(String(it.made || ''));
      var madeIso = made ? ymd(made) : '';
      if (madeIso && (madeIso > today || daysBetween(madeIso, today) > 60)) madeIso = '';
      var row = { name: name, key: boardKey(name), qty: qty > 0 && qty <= 99 ? qty : 0, cubeG: g >= 1 && g <= 500 ? Math.round(g) : null, made: madeIso,
        loc: ['freezer', 'fridge', 'room'].indexOf(it.loc) >= 0 ? it.loc : null, sure: it.sure !== false && qty > 0 && qty <= 99 };
      if (!row.key) return;
      if (idx[row.key] != null) { var o = out[idx[row.key]]; o.qty += row.qty; o.sure = o.sure && row.sure; return; }  // 같은 재료가 두 줄이면 합친다
      idx[row.key] = out.length; out.push(row);
    });
    return out;
  }
  // 현재 재고(활성 항목)와 맞춰 본다. mode: new(없던 것) / adjust(개수가 다름) / same. missing: 재고에는 있는데 보드에 없는 것
  function reconcileBoard(rows, lots) {
    var have = {}, names = {};
    lots.forEach(function (l) { var k = boardKey(l.name); have[k] = (have[k] || 0) + l.qty; names[k] = names[k] || l.name; });
    var seen = {};
    var mapped = rows.map(function (r) { seen[r.key] = 1; var h = have[r.key] || 0; return Object.assign({}, r, { have: h, mode: !h ? 'new' : (r.qty === h ? 'same' : 'adjust') }); });
    var missing = Object.keys(have).filter(function (k) { return !seen[k] && have[k] > 0; }).map(function (k) { return { key: k, name: names[k], qty: have[k] }; });
    return { rows: mapped, missing: missing };
  }

  // ---------- 외부 AI 프롬프트 / 답변 ----------
  function buildRecipePrompt(opts) {
    // opts: {ageMonths, textureLabel, allowed:[{code,name,qty,unit,location,days}], triedNames, recent:[], count, maxMinutes}
    var L = [];
    L.push('역할: 영유아 식단을 돕는 조리 도우미입니다. 의학적 조언이나 안전 보증 문구는 쓰지 마세요.');
    L.push('');
    L.push('[조건]');
    L.push('- 아기 월령: ' + opts.ageMonths + '개월');
    L.push('- 현재 질감(보호자 설정): ' + opts.textureLabel);
    L.push('- 메뉴 ' + opts.count + '개를 제안하세요. 조리 시간은 ' + opts.maxMinutes + '분 이내.');
    var sl = opts.slot && MEAL_PLAN.slots[opts.slot];
    if (sl) {
      L.push('- 끼니: ' + opts.slot + ' — ' + sl.label + ' (' + sl.rule + ')');
      if (opts.slot !== '간식') L.push('- 한 끼 총 분량은 ' + MEAL_PLAN.min + '~' + MEAL_PLAN.max + MEAL_PLAN.unit + '. 재료 amount는 g 단위 숫자로 쓰고 totalG에 합계를 적으세요.');
      if (opts.slot === '점심') L.push('- 점심은 dishes에 밥·국·고기·야채 네 가지를 각각 적으세요(role: 밥|국|고기|야채). 고기는 소고기·돼지고기·생선 중 하나만 쓰세요.');
      if (opts.slot === '아침') L.push('- 아침은 오트밀을 기본으로 하세요(오트밀이 [허용 재료]에 있을 때만).');
      if (opts.slot === '저녁') L.push('- 저녁은 한 그릇에 담기는 요리로 제안하세요.');
    }
    L.push('- 아래 [허용 재료] 목록의 재료만 사용하세요. 목록에 없는 재료, 소금·설탕·간장·꿀 등 조미료·양념·기름은 쓰지 마세요.');
    L.push('- 소비기한이 임박한 재료(표시)를 우선 사용하세요.');
    L.push('- [먹어본 식품]에 없는 재료는 새 식품입니다. 한 메뉴에 새 식품이 2가지 이상 들어가지 않게 하세요.');
    L.push('- 통땅콩, 포도알, 익히지 않은 당근 등 기도를 막을 수 있는 형태는 쓰지 마세요.');
    L.push('- 최근 먹은 메뉴와 겹치지 않게 하세요.');
    (opts.sizeHint || []).forEach(function (h) { L.push('- 크기 기준(공식 자료): ' + h); });
    L.push('- 조리 단계마다 재료를 썰 크기를 숫자(cm)로 적고, 각 단계는 한 가지 동작만 짧은 한 문장으로 쓰세요.');
    L.push('');
    L.push('[허용 재료] 코드 | 재료 | 수량 | 보관 | 기한');
    opts.allowed.forEach(function (a) {
      var d = a.days == null ? '표시 확인됨' : (a.days <= 2 ? 'D-' + a.days + ' (우선 사용)' : 'D-' + a.days);
      L.push(a.code + ' | ' + a.name + ' | ' + a.qty + (a.unit || '') + ' | ' + a.location + ' | ' + d);
    });
    L.push('');
    L.push('[먹어본 식품] ' + (opts.triedNames.length ? opts.triedNames.join(', ') : '(없음)'));
    L.push('[최근 먹은 메뉴] ' + (opts.recent.length ? opts.recent.join(', ') : '(없음)'));
    L.push('');
    L.push('[답변 형식] 설명 없이 아래 JSON 하나만 출력하세요. ingredients의 id는 반드시 [허용 재료]의 코드(I1, I2 …)만 쓰세요.');
    if (sl) L.push('{"menus":[{"name":"메뉴 이름","minutes":20,"totalG":210,"dishes":[{"role":"밥","name":"진밥","g":70}],"ingredients":[{"id":"I1","amount":"40g"}],"steps":["1단계 설명","2단계 설명"]}]}');
    else L.push('{"menus":[{"name":"메뉴 이름","minutes":20,"ingredients":[{"id":"I1","amount":"1/4모"}],"steps":["1단계 설명","2단계 설명"]}]}');
    return L.join('\n');
  }

  function extractJson(raw) {
    var s = String(raw || '').trim();
    var fence = /```(?:json)?\s*([\s\S]*?)```/i.exec(s);
    if (fence) s = fence[1].trim();
    var a = s.indexOf('{'), b = s.lastIndexOf('}');
    if (a < 0 || b <= a) return null;
    try { return JSON.parse(s.slice(a, b + 1)); } catch (e) { return null; }
  }

  // 외부 AI 답변을 검사해 후보로 변환. codeMap: {I1: lot}
  function parseAiAnswer(raw, codeMap) {
    var data = extractJson(raw);
    if (!data || !Array.isArray(data.menus)) return { ok: false, error: '형식을 읽지 못했습니다. JSON 하나만 붙여넣었는지 확인하거나 "형식 수정 요청"을 사용하세요.', menus: [], rejected: [] };
    var menus = [], rejected = [];
    data.menus.forEach(function (m, i) {
      var name = m && typeof m.name === 'string' ? m.name.trim() : '';
      var why = [];
      if (!name) why.push('메뉴 이름이 없음');
      if (!m || !Array.isArray(m.ingredients) || !m.ingredients.length) why.push('재료가 없음');
      if (!m || !Array.isArray(m.steps) || !m.steps.length) why.push('조리 단계가 없음');
      var ings = [];
      if (!why.length) {
        m.ingredients.forEach(function (ing) {
          var lot = ing && codeMap[String(ing.id).trim()];
          if (!lot) why.push('허용 목록에 없는 재료 코드(' + (ing && ing.id) + ')');
          else ings.push({ label: lot.name, lotId: lot.id, amount: String(ing.amount || '').slice(0, 40), match: [lot.name] });
        });
      }
      if (why.length) { rejected.push({ name: name || ('메뉴 ' + (i + 1)), why: why }); return; }
      menus.push({
        name: name.slice(0, 40),
        minutes: Math.max(1, Math.min(180, Number(m.minutes) || 20)),
        ingredients: ings,
        steps: m.steps.map(function (s) { return String(s).slice(0, 200); }).slice(0, 15),
        totalG: Number(m.totalG) > 0 ? Math.round(Number(m.totalG)) : 0,
        dishes: Array.isArray(m.dishes) ? m.dishes.slice(0, 8).map(function (d) { return { role: String((d && d.role) || '').slice(0, 6), name: String((d && d.name) || '').slice(0, 30), g: Number(d && d.g) || 0 }; }) : []
      });
    });
    return { ok: true, menus: menus, rejected: rejected };
  }


  // ---------- 월령별 먹이는 방법 (공식 자료 문장 기반, 개월 구간 min~max) ----------
  // 단체급식 지침은 어린이집 기준이라 가정에서는 보호자가 아이의 발달에 맞춰 조절한다.
  var GUIDE_TOPICS = ['질감·형태', '크기', '피할 음식·형태', '조리·간', '먹이는 방법'];
  var GUIDE = [
    { topic: '질감·형태', min: 12, max: 35, src: 'kdcaWeaning', text: '12개월이 되면 다른 가족이 먹는 음식을 함께 먹을 수 있습니다. 아이의 발달에 맞춰 단단한 정도를 단계적으로 늘립니다.' },
    { topic: '질감·형태', min: 12, max: 15, src: 'mfdsGuideline', text: '완료기(12~15개월)는 진밥(불린 쌀:물 = 1:2) 정도로, 어른 밥보다 약간 질척하게 조리합니다.' },
    { topic: '질감·형태', min: 12, max: 15, src: 'childcare2025', text: '12~15개월은 발달 상황에 따라 이유식 후기 식단을 쓰거나, 1세 음식보다 식재료를 더 작게 하고 조리법을 바꿔 제공합니다. 저작이 어렵거나 삼킴 주의 식품은 제외합니다.' },
    { topic: '질감·형태', min: 12, max: 35, src: 'childcare2025', text: '질긴 육류, 진미채무침, 콩조림, 질긴 조개·해산물, 매운 양념 메뉴는 1~2세가 소화·저작하기 어려워 제외합니다.' },
    { topic: '크기', min: 12, max: 15, src: 'mfdsGuideline', text: '재료를 0.7~1cm 정도로 잘게 썰어 조리하고, 기도가 막히지 않도록 주의합니다.' },
    { topic: '크기', min: 12, max: 35, src: 'childcare2025', text: '볶음밥·덮밥 채소는 1×1cm 이하로, 나물은 2cm 이하 길이로, 쌈채소는 3×3cm 정도로 썰어 숟가락으로 먹게 합니다. 상추는 목에 붙을 수 있어 주의합니다.' },
    { topic: '크기', min: 12, max: 35, src: 'childcare2025', text: '소시지는 1cm 미만으로 잘게 자릅니다.' },
    { topic: '크기', min: 12, max: 35, src: 'childcare2025', text: '매끄럽고 동글동글한 음식(방울토마토, 포도, 메추리알)은 세로 방향으로 작게 썰고 가급적 껍질을 벗겨 줍니다.' },
    { topic: '크기', min: 12, max: 35, src: 'centerMenu2023', text: '국 건더기는 먹기 쉽게 잘게 자르고, 면류는 잘게 잘라 숟가락으로 떠먹게 합니다. 빵·달걀·감자 간식은 작게 토막 냅니다.' },
    { topic: '피할 음식·형태', min: 12, max: 35, src: 'kdcaWeaning', text: '기도를 막아 질식을 일으킬 수 있는 고형식(땅콩, 포도알, 익히지 않은 당근)은 피합니다.' },
    { topic: '피할 음식·형태', min: 12, max: 35, src: 'childcare2025', text: '딱딱한 음식(콩, 땅콩 등 견과류)과 찰기 있는 음식(떡 등)은 제공하지 않습니다. 만 1~2세 견과류·콩류는 삼킴 주의로 제공하지 않는 것이 급식 지침입니다.', note: '출처 간 차이: 질병관리청은 견과류·갑각류를 돌 무렵 도입한다고 안내하고(알레르기 관점), 영유아 단체급식 가이드라인(완료기)은 견과류를 포함해 대부분의 식품을 섭취할 수 있다고 합니다. 앱은 통째·알갱이 형태를 추천하지 않으며, 도입은 보호자·의료진이 판단합니다.' },
    { topic: '피할 음식·형태', min: 12, max: 35, src: 'childcare2025', text: '젤리·찹쌀떡·새알심은 기도를 막으면 조금의 틈도 생기지 않아 특히 주의합니다. 고구마·강력분 빵은 음료 없이 주면 퍽퍽해 목이 멜 수 있습니다.' },
    { topic: '피할 음식·형태', min: 12, max: 35, src: 'centerMenu2023', text: '연근·우엉·오징어처럼 딱딱하고 질긴 음식은 데쳐서 살짝 무른 형태로 조리하고 먹기 좋은 크기로 썹니다. 생선은 가급적 순살을 쓰고 가시를 확인합니다.' },
    { topic: '조리·간', min: 12, max: 35, src: 'kdcaWeaning', text: '고기·계란·해산물은 완전히 익혀 먹입니다. 날것과 익힌 음식·조리기구를 분리하고, 음식이 준비되면 즉시(2시간 이내) 먹입니다.' },
    { topic: '조리·간', min: 12, max: 35, src: 'mfdsHeat', text: '육류는 중심온도 75℃에서 1분 이상, 어패류는 85℃에서 1분 이상 가열합니다.', note: '출처 간 차이: 식약처 어린이 급식관리지침서(2012)는 중심온도 74℃ 이상으로 안내합니다. 앱은 더 보수적인 75℃ 1분을 표시합니다.' },
    { topic: '조리·간', min: 12, max: 15, src: 'mfdsGuideline', text: '소금·설탕 등 조미료는 후기(9~11개월)까지 전혀 쓰지 않는 것이 원칙이고, 완료기(12~15개월)는 성인 분량의 1/2 이하로 최대한 줄여 씁니다. 고춧가루·고추장 같은 매운 양념은 쓰지 않습니다.' },
    { topic: '조리·간', min: 12, max: 35, src: 'kdcaWeaning', text: '처음부터 달고 짠 맛에 길들지 않도록 하고, 설탕·주스·가당 음료는 영양가 있는 음식에 대한 식욕을 떨어뜨리므로 피합니다.' },
    { topic: '조리·간', min: 12, max: 15, src: 'mfdsGuideline', text: '과일주스는 하루 1/2컵을 넘기지 않고, 기름지거나 짠 간식·인스턴트 간식은 줄입니다.' },
    { topic: '먹이는 방법', min: 12, max: 35, src: 'mfdsChokeGuide', text: '앉아서 먹이고 먹는 동안 항상 지켜봅니다. 누워 있을 때 먹이지 않고, 입에 음식을 넣고 뛰어놀거나 웃지 않게 하며, 입안에 음식이 있을 때 놀라게 하지 않습니다.' },
    { topic: '먹이는 방법', min: 12, max: 35, src: 'kdcaWeaning', text: '강요하지 않고 20~30분이 지나면 음식을 치웁니다. 새로운 음식을 거부하는 것은 당연하며 8~10번 시도해 봅니다. 배고픔·배부름 신호에 맞춰 필요한 만큼만 줍니다.' },
    { topic: '먹이는 방법', min: 12, max: 23, src: 'kdcaWeaning', text: '12~23개월은 하루 보충식 3~4회와 간식 1~2회가 평균적인 안내입니다. 한 끼 양은 250mL 컵의 3/4~1컵 정도로 안내하지만 모유 섭취량 등에 따라 달라 아이의 신호가 우선입니다.' }
  ];

  function guideFor(months) {
    var m = months == null ? 13 : months;
    return GUIDE.filter(function (g) { return m >= g.min && m <= g.max; });
  }
  // 외부 AI 요청문에 넣는 크기·형태 지시 (해당 월령의 출처 있는 문장만 사용)
  function sizeHintFor(months) {
    var hints = [];
    guideFor(months).forEach(function (g) {
      if (g.topic === '크기' && hints.length < 3) hints.push(g.text);
    });
    return hints;
  }


  // ---------- 받은 날 기준 기한 추정 (출처에 보관일수가 있는 신선 날식품만) ----------
  // 여러 출처 중 가장 짧은 값을 쓴다. 채소·과일·두부 등은 가정용 보관일수의 공식 수치를 확인하지 못해(데이터 없음) 추정하지 않는다.
  var PROCESSED_WORDS = ['햄', '소시지', '베이컨', '어묵', '통조림', '양념', '훈제', '튀김', '가공', '순대', '만두', '너겟', '장조림', '볶음밥', '밀키트', '완조리', '냉동식품'];
  var SHELF = [
    { key: 'ground', label: '다진·간 고기', words: ['다진', '다짐', '갈은', '분쇄', '민스'], fridge: 1, freezer: 15, srcs: ['mfdsShelf', 'gumiShelf'], note: '다진 고기 제품(햄버거 1~2일) 중 짧은 쪽' },
    { key: 'beef', label: '소고기', words: ['소고기', '쇠고기', '한우', '불고기', '등심', '안심', '채끝', '양지', '사태', '국거리', '우둔', '설도'], fridge: 2, freezer: 30, srcs: ['mfdsShelf', 'gumiShelf'], note: '식약처 1~2일, 구미시 3일(최장 5일) → 짧은 쪽 2일 / 냉동 1개월' },
    { key: 'pork', label: '돼지고기', words: ['돼지', '삼겹', '목살', '앞다리', '뒷다리', '항정'], fridge: 2, freezer: 15, srcs: ['mfdsShelf', 'gumiShelf'], note: '식약처 1~2일, 구미시 2일(최장 3일) / 냉동 15일' },
    { key: 'chicken', label: '닭고기', words: ['닭'], fridge: 2, freezer: 15, srcs: ['mfdsShelf', 'gumiShelf'], note: '식약처 1~2일, 구미시 2일(최장 3일) / 냉동 15일' },
    { key: 'fish', label: '생선·해산물', words: ['생선', '고등어', '연어', '삼치', '갈치', '대구', '조기', '가자미', '광어', '명태', '동태', '오징어', '새우', '조개', '꽃게', '바지락'], fridge: 1, freezer: 15, srcs: ['mfdsShelf', 'gumiShelf'], note: '식약처 1~2일, 구미시 1일(최장 2일) → 짧은 쪽 1일 / 냉동 15일' },
    { key: 'egg', label: '달걀', words: ['달걀', '계란'], fridge: 7, freezer: null, srcs: ['mfdsShelf', 'gumiShelf'], note: '식약처 3~5주, 구미시 7일(최장 2주) → 짧은 쪽 7일 / 냉동 보관 비권장' }
  ];

  function estimateShelf(lot, opts) {
    var o = opts || {};
    if (!lot) return null;
    if (lot.thawDate || lot.openedDate || lot.cookedDate) return null;
    var loc = lot.location;
    if (loc !== 'fridge' && loc !== 'freezer' && loc !== 'room') return null;
    var recv = lot.purchaseDate;
    if (!parseYmd(recv)) return null;
    var name = String(lot.name || '');
    // 1) 공식·지자체 자료에 보관일수가 있는 날식품
    if (!lot.processed && (loc === 'fridge' || loc === 'freezer') && !containsAny(name, PROCESSED_WORDS)) {
      for (var i = 0; i < SHELF.length; i++) {
        if (containsAny(name, SHELF[i].words)) {
          var d = loc === 'fridge' ? SHELF[i].fridge : SHELF[i].freezer;
          if (!d) return null;
          return { date: addDays(recv, d), days: d, cat: SHELF[i], loc: loc, received: recv };
        }
      }
    }
    // 2) 채소·과일: 보호자가 정한 기본 보관일
    if (!lot.processed && o.produceDays > 0 && loc !== 'freezer' && isProduce(name)) {
      return { date: addDays(recv, o.produceDays), days: o.produceDays, loc: loc, received: recv, guardian: true,
        cat: { label: '채소·과일 기본값', srcs: [], note: '보호자가 정한 기본 보관일 ' + o.produceDays + '일(공식 수치 아님)' } };
    }
    // 3) 같은 상품의 이전 입력 기록
    if (o.learn !== false && loc !== 'freezer') {
      var l = learnedShelf(lot, o.history);
      if (l) { l.loc = loc; l.received = recv; return l; }
    }
    return null;
  }

  // ---------- 날짜 빠른 입력: 1205, 12/5, 26.12.05, 20261205 ----------
  function parseLooseDate(text, todayStr) {
    var raw = String(text == null ? '' : text).trim();
    if (!raw) return null;
    var t = parseYmd(todayStr) || new Date();
    var y = t.getFullYear(), m, d, nums, digits = raw.replace(/\D/g, '');
    var parts = raw.split(/[.\-\/\s년월일]+/).filter(Boolean);
    if (parts.length >= 3) { nums = parts.map(Number); y = nums[0] < 100 ? 2000 + nums[0] : nums[0]; m = nums[1]; d = nums[2]; }
    else if (parts.length === 2) { nums = parts.map(Number); m = nums[0]; d = nums[1]; }
    else if (digits.length === 8) { y = +digits.slice(0, 4); m = +digits.slice(4, 6); d = +digits.slice(6, 8); }
    else if (digits.length === 6) { y = 2000 + +digits.slice(0, 2); m = +digits.slice(2, 4); d = +digits.slice(4, 6); }
    else if (digits.length === 4) { m = +digits.slice(0, 2); d = +digits.slice(2, 4); }
    else if (digits.length === 3) { m = +digits.slice(0, 1); d = +digits.slice(1, 3); }
    else return null;
    if (!(m >= 1 && m <= 12 && d >= 1 && d <= 31)) return null;
    var dt = new Date(y, m - 1, d);
    if (dt.getMonth() !== m - 1 || dt.getDate() !== d) return null;
    // 연도를 생략한 경우: 60일 넘게 지난 날짜면 내년으로 본다
    var yearGiven = parts.length >= 3 || digits.length === 8 || digits.length === 6;
    if (!yearGiven && (t - dt) / 86400000 > 60) dt = new Date(y + 1, m - 1, d);
    return ymd(dt);
  }

  // 채소·과일(공식 가정용 보관일수 없음 → 보호자 기본값 사용)
  var PRODUCE = ['애호박', '호박', '단호박', '당근', '양파', '감자', '고구마', '브로콜리', '시금치', '양배추', '오이', '파프리카', '버섯', '대파', '마늘', '콩나물', '상추', '깻잎', '배추', '가지', '토마토', '부추', '청경채', '아욱', '쑥갓', '비타민', '콜리플라워', '피망', '고추', '생강', '바나나', '사과', '귤', '딸기', '포도', '수박', '참외', '키위', '블루베리', '오렌지', '복숭아', '망고', '단감', '아보카도', '레몬'];
  var PRODUCE_ONE = ['무', '배', '감', '파'];
  function isProduce(name) {
    var n = String(name || '').replace(/\s+/g, '');
    if (!n) return false;
    if (PRODUCE_ONE.indexOf(n) >= 0) return true;
    for (var i = 0; i < PRODUCE.length; i++) if (n.indexOf(PRODUCE[i]) >= 0) return true;
    return false;
  }

  // ---------- 내 기록 기반 추정 ----------
  function shelfKey(name) { return normalizeName(name); }
  function recordShelf(history, lot) {
    var h = history || {};
    if (!lot || !lot.expiry || !parseYmd(lot.expiry) || !parseYmd(lot.purchaseDate)) return h;
    var days = daysBetween(lot.purchaseDate, lot.expiry);
    if (days == null || days < 0 || days > 400) return h;
    var key = shelfKey(lot.name); if (!key) return h;
    var arr = (h[key] || []).concat(days).slice(-5);
    var out = {}; Object.keys(h).forEach(function (k) { out[k] = h[k]; }); out[key] = arr;
    return out;
  }
  function learnedShelf(lot, history) {
    var arr = history && history[shelfKey(lot.name)];
    if (!arr || arr.length < 3) return null;
    var days = Math.min.apply(null, arr);
    return { date: addDays(lot.purchaseDate, days), days: days, learned: true, n: arr.length,
      cat: { label: '내 기록 기반', srcs: [], note: '같은 상품 ' + arr.length + '번 입력 기록 중 받은 날부터 소비기한까지 가장 짧았던 ' + days + '일' } };
  }

  var api = {
    RULESET: RULESET, SRC: SRC, RULES: RULES, ALLERGENS: ALLERGENS, ALLERGEN_BY_KEY: ALLERGEN_BY_KEY,
    KIND_LABEL: KIND_LABEL, SEASONING: SEASONING, CHOKE: CHOKE,
    MEAL_PLAN: MEAL_PLAN, slotFit: slotFit, CATS: CATS, guessCat: guessCat, catOf: catOf, composeMenus: composeMenus, composeGaps: composeGaps, ymd: ymd, parseYmd: parseYmd, daysBetween: daysBetween, addDays: addDays, ageMonths: ageMonths,
    normalizeName: normalizeName, detectAllergens: detectAllergens, checkText: checkText, scanRecipeText: scanRecipeText,
    evaluateLot: evaluateLot, estimateShelf: estimateShelf, parseLooseDate: parseLooseDate, isProduce: isProduce, recordShelf: recordShelf, learnedShelf: learnedShelf, SHELF: SHELF, evaluateRecipe: evaluateRecipe, effectiveExpiry: effectiveExpiry, foodTried: foodTried,
    GUIDE: GUIDE, GUIDE_TOPICS: GUIDE_TOPICS, guideFor: guideFor, sizeHintFor: sizeHintFor, TEXTURE_WORDS: TEXTURE_WORDS,
    buildRecipePrompt: buildRecipePrompt, boardKey: boardKey, buildBoardPrompt: buildBoardPrompt, normalizeBoardItems: normalizeBoardItems, reconcileBoard: reconcileBoard, extractJson: extractJson, parseAiAnswer: parseAiAnswer, restrictionLabel: restrictionLabel
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Rules = api;
})(typeof window !== 'undefined' ? window : globalThis);
