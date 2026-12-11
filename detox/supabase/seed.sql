-- 예시 숙소 6곳(모두 가상). schema.sql 실행 후 SQL Editor에서 실행. js/data.js에서 생성됨.

with s as (
  insert into stays (slug, name, status, hidden, region, area, lat, lng, price_min, price_max, purposes, has_wifi, wifi_can_off, has_tv, p_grade, e_grade, detox_kit, summary, package_items, directions, emergency, good_for, not_for, booking_url, contact, booking_code, measured_at)
  values ('solbaram-cabin', '솔바람 오두막', '예시', false, '강원', '홍천군', 37.7, 128.1, 140000, 180000, array['solo', 'walk']::text[], false, false, false, 'P1', 'E3', true, '잣나무 숲 끝자락의 독채 오두막. 객실에서는 통신 3사 중 2곳이 잡히지 않습니다.', array['휴대폰 보관함(체크인 때 직접 잠금)', '비상 연락 카드', '종이 지도·필기구·필름 카메라 대여']::text[], '홍천 시내에서 차로 약 25분. 마지막 1.5km는 비포장 길입니다.', '관리동 유선 전화를 24시간 쓸 수 있습니다. 관리동 앞 벤치에서는 통신 3사 모두 신호가 잡힙니다.', array['며칠 동안 알림 없이 지내고 싶은 분', '숲길을 혼자 오래 걷고 싶은 분']::text[], array['업무 연락을 꼭 받아야 하는 분', '편의점이 가까워야 하는 분']::text[], 'https://example.com/booking/solbaram-cabin', '033-000-0000 (예시)', 'SOL-101', '2026-11-20'::date)
  returning id
)
insert into signal_measurements (stay_id, place, carrier, status, mbps)
select s.id, v.place, v.carrier, v.status, v.mbps from s, (values
  ('객실', 'SKT', 'none', 0::numeric),
  ('객실', 'KT', 'weak', 1.2::numeric),
  ('객실', 'LG U+', 'none', 0::numeric),
  ('공용 공간', 'SKT', 'weak', 3.4::numeric),
  ('공용 공간', 'KT', 'ok', 18.5::numeric),
  ('공용 공간', 'LG U+', 'weak', 2.1::numeric),
  ('주차장', 'SKT', 'ok', 24::numeric),
  ('주차장', 'KT', 'ok', 31.2::numeric),
  ('주차장', 'LG U+', 'ok', 19.8::numeric)
) as v(place, carrier, status, mbps);

with s as (
  insert into stays (slug, name, status, hidden, region, area, lat, lng, price_min, price_max, purposes, has_wifi, wifi_can_off, has_tv, p_grade, e_grade, detox_kit, summary, package_items, directions, emergency, good_for, not_for, booking_url, contact, booking_code, measured_at)
  values ('mulangae-hanok', '물안개 한옥', '예시', false, '경기', '가평군', 37.8, 127.45, 160000, 220000, array['solo', 'meditate']::text[], true, true, false, 'P2', 'E1', true, '계곡 옆 작은 한옥. TV가 없고 Wi-Fi는 객실 스위치로 끌 수 있습니다. 아침 차담을 숙소에서 운영합니다.', array['아침 차담(숙소 운영, 30분)', '필사 노트', '휴대폰 보관 주머니']::text[], '가평역에서 택시로 약 15분.', '안채에 주인이 상주합니다. 객실을 포함한 모든 곳에서 통신 3사가 잡힙니다.', array['완전히 끊기보다 스스로 끄는 연습을 하고 싶은 분', '차와 조용한 아침을 좋아하는 분']::text[], array['통신이 아예 안 되는 곳을 찾는 분']::text[], 'https://example.com/booking/mulangae-hanok', '031-000-0000 (예시)', 'MUL-202', '2026-11-14'::date)
  returning id
)
insert into signal_measurements (stay_id, place, carrier, status, mbps)
select s.id, v.place, v.carrier, v.status, v.mbps from s, (values
  ('객실', 'SKT', 'ok', 42.1::numeric),
  ('객실', 'KT', 'ok', 55::numeric),
  ('객실', 'LG U+', 'ok', 38.7::numeric),
  ('공용 공간', 'SKT', 'ok', 60.3::numeric),
  ('공용 공간', 'KT', 'ok', 71.8::numeric),
  ('공용 공간', 'LG U+', 'ok', 49.2::numeric),
  ('주차장', 'SKT', 'ok', 80.5::numeric),
  ('주차장', 'KT', 'ok', 92.4::numeric),
  ('주차장', 'LG U+', 'ok', 77::numeric)
) as v(place, carrier, status, mbps);

with s as (
  insert into stays (slug, name, status, hidden, region, area, lat, lng, price_min, price_max, purposes, has_wifi, wifi_can_off, has_tv, p_grade, e_grade, detox_kit, summary, package_items, directions, emergency, good_for, not_for, booking_url, contact, booking_code, measured_at)
  values ('neurin-deulpan', '느린 들판 스테이', '예시', false, '충청', '괴산군', 36.8, 127.8, 110000, 150000, array['couple']::text[], false, false, false, 'P0', 'E2', false, '논과 산이 보이는 2인 독채. Wi-Fi가 없고 객실에서는 한 통신사 신호가 약합니다.', array['별도 구성 없음(공간만 제공)']::text[], '괴산 시외버스터미널에서 차로 약 20분.', '마당 평상에서 통신 3사 모두 통화가 됩니다. 주인 연락처가 객실에 있습니다.', array['둘이서 휴대폰을 내려놓고 대화하고 싶은 분']::text[], array['프로그램이나 안내가 필요한 분']::text[], null, '043-000-0000 (예시)', 'NEU-303', '2026-11-08'::date)
  returning id
)
insert into signal_measurements (stay_id, place, carrier, status, mbps)
select s.id, v.place, v.carrier, v.status, v.mbps from s, (values
  ('객실', 'SKT', 'ok', 12.4::numeric),
  ('객실', 'KT', 'weak', 2.8::numeric),
  ('객실', 'LG U+', 'ok', 9.6::numeric),
  ('공용 공간', 'SKT', 'ok', 20.1::numeric),
  ('공용 공간', 'KT', 'ok', 8.3::numeric),
  ('공용 공간', 'LG U+', 'ok', 15.5::numeric),
  ('주차장', 'SKT', 'ok', 35::numeric),
  ('주차장', 'KT', 'ok', 22.7::numeric),
  ('주차장', 'LG U+', 'ok', 28.9::numeric)
) as v(place, carrier, status, mbps);

with s as (
  insert into stays (slug, name, status, hidden, region, area, lat, lng, price_min, price_max, purposes, has_wifi, wifi_can_off, has_tv, p_grade, e_grade, detox_kit, summary, package_items, directions, emergency, good_for, not_for, booking_url, contact, booking_code, measured_at)
  values ('sangeuneul-retreat', '산그늘 수련원', '예시', false, '강원', '인제군', 38.05, 128.2, 190000, 260000, array['meditate', 'walk']::text[], false, false, false, 'P3', 'E3', true, '골짜기 안쪽의 수련원. 진행자와 함께하는 1박 2일 시간표가 있습니다. 객실에서는 통신 3사가 모두 잡히지 않습니다.', array['진행자와 함께하는 아침 걷기·저녁 명상(숙소 운영)', '하루 시간표 안내지', '휴대폰 보관함']::text[], '인제 읍내에서 차로 약 35분. 겨울에는 체인이 필요할 수 있습니다.', '사무동 유선 전화와 사무동 앞마당(통신 3사 가능)을 이용할 수 있습니다.', array['정해진 일과를 따라가고 싶은 분', '혼자 결심하기 어려운 분']::text[], array['자유롭게 쉬고 싶은 분', '단체 일정이 부담스러운 분']::text[], 'https://example.com/booking/sangeuneul-retreat', '033-000-0001 (예시)', 'SAN-404', '2026-10-30'::date)
  returning id
)
insert into signal_measurements (stay_id, place, carrier, status, mbps)
select s.id, v.place, v.carrier, v.status, v.mbps from s, (values
  ('객실', 'SKT', 'none', 0::numeric),
  ('객실', 'KT', 'none', 0::numeric),
  ('객실', 'LG U+', 'none', 0::numeric),
  ('공용 공간', 'SKT', 'none', 0::numeric),
  ('공용 공간', 'KT', 'weak', 0.8::numeric),
  ('공용 공간', 'LG U+', 'none', 0::numeric),
  ('주차장', 'SKT', 'weak', 4.5::numeric),
  ('주차장', 'KT', 'ok', 12::numeric),
  ('주차장', 'LG U+', 'weak', 3.1::numeric)
) as v(place, carrier, status, mbps);

with s as (
  insert into stays (slug, name, status, hidden, region, area, lat, lng, price_min, price_max, purposes, has_wifi, wifi_can_off, has_tv, p_grade, e_grade, detox_kit, summary, package_items, directions, emergency, good_for, not_for, booking_url, contact, booking_code, measured_at)
  values ('hosu-small-house', '호숫가 작은 집', '예시', false, '충청', '제천시', 37, 128.15, 130000, 170000, array['couple', 'solo']::text[], false, false, false, 'P1', '측정 전', true, '호수가 보이는 작은 독채. 통신 실측은 아직 하지 않았습니다.', array['휴대폰 보관함', '비상 연락 카드', '보드게임·책 몇 권']::text[], '제천역에서 차로 약 30분.', '실측 전이라 신호 되는 곳은 확인 필요입니다. 주인 연락처가 객실에 있습니다.', array['호수 풍경을 보며 조용히 지내고 싶은 분']::text[], array['통신 상태를 미리 확실히 알아야 하는 분']::text[], 'https://example.com/booking/hosu-small-house', '043-000-0001 (예시)', 'HOS-505', null)
  returning id
)
select id from s;

with s as (
  insert into stays (slug, name, status, hidden, region, area, lat, lng, price_min, price_max, purposes, has_wifi, wifi_can_off, has_tv, p_grade, e_grade, detox_kit, summary, package_items, directions, emergency, good_for, not_for, booking_url, contact, booking_code, measured_at)
  values ('supgil-annex', '숲길 별채', '예시', false, '경기', '양평군', 37.5, 127.6, 90000, 120000, array['solo']::text[], true, false, true, 'P1', 'E0', true, '서울에서 가까운 별채. 통신은 잘 되지만 휴대폰 보관함과 아날로그 키트로 스스로 쉬어 보는 곳입니다.', array['휴대폰 보관함', '아날로그 키트(엽서·색연필·퍼즐)']::text[], '양수역에서 차로 약 10분.', '모든 곳에서 통신 3사가 잡힙니다.', array['디지털 디톡스를 처음 해 보는 분', '가까운 곳에서 짧게 쉬고 싶은 분']::text[], array['통신이 끊기는 환경을 원하는 분']::text[], 'https://example.com/booking/supgil-annex', '031-000-0001 (예시)', 'SUP-606', '2026-11-25'::date)
  returning id
)
insert into signal_measurements (stay_id, place, carrier, status, mbps)
select s.id, v.place, v.carrier, v.status, v.mbps from s, (values
  ('객실', 'SKT', 'ok', 88.2::numeric),
  ('객실', 'KT', 'ok', 95.4::numeric),
  ('객실', 'LG U+', 'ok', 76.1::numeric),
  ('공용 공간', 'SKT', 'ok', 90::numeric),
  ('공용 공간', 'KT', 'ok', 101.3::numeric),
  ('공용 공간', 'LG U+', 'ok', 80.6::numeric),
  ('주차장', 'SKT', 'ok', 120.5::numeric),
  ('주차장', 'KT', 'ok', 130.2::numeric),
  ('주차장', 'LG U+', 'ok', 110.8::numeric)
) as v(place, carrier, status, mbps);
