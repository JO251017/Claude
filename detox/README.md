# 디스어피어 · 디지털 디톡스 숙소 큐레이션 MVP

숙소의 통신 상태를 직접 잰 등급으로 디지털 디톡스 숙소를 소개하고, 예약은 숙소로 넘기는 웹앱입니다.
결제 기능은 없고, 숙박과 체험을 묶어 팔지 않습니다.

## 바로 실행(로컬 모드)

```bash
cd detox
python3 -m http.server 8000
# 브라우저에서 http://localhost:8000 (고객), http://localhost:8000/admin.html (운영자)
```

- `js/config.js`가 비어 있으면 **로컬 모드**입니다. 예시 숙소 6곳으로 시작하고, 모든 입력은 그 브라우저의 localStorage에만 저장됩니다.
- 로컬 모드의 운영자 화면은 비밀번호 없이 들어갑니다. 배포 전에 반드시 Supabase를 연결하세요.
- ES 모듈을 쓰므로 `index.html`을 파일로 직접 열면 동작하지 않습니다. 위처럼 간단한 서버로 여세요.

## 상단 숲 사진

`img/forest.jpg`는 AI로 생성한 안개 낀 숲 이미지(1920×1080, Canva 생성)입니다. 파일이 없으면 숲색 그라데이션이 대신 나오고, 하단에 "AI로 생성한 이미지" 문구가 있습니다.

## 파일 구성

| 파일 | 역할 |
|---|---|
| `index.html`, `js/app.js` | 고객 화면: 목록·필터·정렬, 상세, 예약 연결, 대기 신청 |
| `admin.html`, `js/admin.js` | 운영자 화면: 숙소 등록·수정·숨김·삭제, 실측 입력과 E등급 추천, 대기 신청·송객 기록 CSV |
| `js/data.js` | 목적·출발 도시·등급 기준, 예시 숙소 6곳(가상) |
| `js/logic.js` | E등급 추천, 이동 시간 추정, 필터·정렬, CSV |
| `js/store.js` | 데이터 계층(Supabase 또는 localStorage) |
| `supabase/schema.sql` | 테이블 5개와 RLS 정책 |
| `supabase/seed.sql` | 예시 숙소 6곳 입력 |

## 규칙

- **E등급(통신)** E0 3사 정상·Wi-Fi·TV 있음 / E1 TV 없음 또는 Wi-Fi 끌 수 있음 / E2 Wi-Fi 없음, 객실에서 1곳 이상 약함 / E3 Wi-Fi 없음, 객실에서 2곳 이상 안 됨 / 측정 전. 추천은 '객실' 행 기준이고, 운영자가 최종 등급을 고릅니다.
- **P등급(프로그램)** P0 공간만 / P1 보관함·비상 카드·아날로그 키트 / P2 숙소 운영 프로그램 / P3 시간표·진행자. E와 P는 합산하지 않습니다.
- **이동 시간** 직선거리 × 1.3(도로 보정) ÷ 시속 70km + 10분. 화면에 "직선거리 기준 추정"으로 표시합니다.
- **예약 연결** https 주소만 허용합니다. 클릭하면 `referral_clicks`에 숙소·예약 코드가 기록됩니다. 실제 예약 건수는 숙소가 알려 주는 예약 코드로 정산합니다.
- 치유·효능·안전을 보장하는 표현은 쓰지 않습니다.

## Supabase 연결(배포 전, 계정 생성 필요)

1. Supabase에서 무료 프로젝트를 만듭니다. 무료 플랜은 1주일 동안 활동이 없으면 일시정지됩니다.
2. SQL Editor에서 `supabase/schema.sql` → `supabase/seed.sql` 순서로 실행합니다.
3. Authentication > Users에서 운영자 계정을 만들고, `schema.sql` 맨 아래 주석의 `insert into admins ...`를 실행합니다.
4. Project Settings > API의 URL과 anon 키를 `js/config.js`에 넣습니다. service_role 키는 넣지 않습니다.

## 배포(Render 정적 사이트)

New > Static Site, 저장소 연결, Root Directory `detox`, Build Command 비움, Publish Directory `.`.
