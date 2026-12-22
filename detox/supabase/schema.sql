-- 디지털 디톡스 숙소 큐레이션 MVP 스키마 (Supabase SQL Editor에 그대로 붙여 넣어 실행)
-- 공개 방문자(anon): 숨기지 않은 숙소·실측값 조회, 대기 신청·예약 클릭 기록 '쓰기'만 가능
-- 운영자(admins 테이블에 등록된 로그인 사용자): 전체 읽기·쓰기

create extension if not exists pgcrypto;

create table if not exists admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

create or replace function is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from admins where user_id = auth.uid());
$$;

create table if not exists stays (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  status text not null default '협업 전' check (status in ('예시', '협업 전', '협업 중')),
  hidden boolean not null default false,
  region text not null check (region in ('경기', '강원', '충청')),
  area text,
  lat double precision,
  lng double precision,
  price_min integer,
  price_max integer,
  purposes text[] not null default '{}',
  has_wifi boolean not null default true,
  wifi_can_off boolean not null default false,
  has_tv boolean not null default true,
  p_grade text not null default 'P0' check (p_grade in ('P0', 'P1', 'P2', 'P3')),
  e_grade text not null default '측정 전' check (e_grade in ('E0', 'E1', 'E2', 'E3', '측정 전')),
  detox_kit boolean not null default false,
  summary text,
  package_items text[] not null default '{}',
  directions text,
  emergency text,
  good_for text[] not null default '{}',
  not_for text[] not null default '{}',
  booking_url text check (booking_url is null or booking_url like 'https://%'),
  contact text,
  booking_code text not null,
  measured_at date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists signal_measurements (
  id uuid primary key default gen_random_uuid(),
  stay_id uuid not null references stays (id) on delete cascade,
  place text not null,
  carrier text not null check (carrier in ('SKT', 'KT', 'LG U+')),
  status text not null check (status in ('ok', 'weak', 'none')),
  mbps numeric(7, 1),
  created_at timestamptz not null default now()
);
create index if not exists signal_measurements_stay_idx on signal_measurements (stay_id);

create table if not exists waitlist (
  id uuid primary key default gen_random_uuid(),
  stay_id uuid references stays (id) on delete set null,
  stay_name text,
  purpose text,
  period text,
  party_size integer check (party_size between 1 and 20),
  contact_type text not null check (contact_type in ('email', 'phone')),
  contact text not null check (char_length(contact) between 5 and 100),
  consent boolean not null check (consent),
  created_at timestamptz not null default now()
);

create table if not exists referral_clicks (
  id uuid primary key default gen_random_uuid(),
  stay_id uuid references stays (id) on delete set null,
  booking_code text,
  created_at timestamptz not null default now()
);

alter table admins enable row level security;
alter table stays enable row level security;
alter table signal_measurements enable row level security;
alter table waitlist enable row level security;
alter table referral_clicks enable row level security;

-- admins: 본인 행만 조회(운영자 여부 확인용)
create policy "admins self read" on admins for select to authenticated using (user_id = auth.uid());

-- stays / signal_measurements
create policy "stays public read" on stays for select to anon, authenticated using (hidden = false or is_admin());
create policy "stays admin write" on stays for all to authenticated using (is_admin()) with check (is_admin());
create policy "signal public read" on signal_measurements for select to anon, authenticated
  using (exists (select 1 from stays s where s.id = stay_id and (s.hidden = false or is_admin())));
create policy "signal admin write" on signal_measurements for all to authenticated using (is_admin()) with check (is_admin());

-- waitlist: 누구나 쓰기, 운영자만 읽기·삭제
create policy "waitlist public insert" on waitlist for insert to anon, authenticated with check (consent);
create policy "waitlist admin read" on waitlist for select to authenticated using (is_admin());
create policy "waitlist admin delete" on waitlist for delete to authenticated using (is_admin());

-- referral_clicks: 누구나 쓰기, 운영자만 읽기
create policy "referral public insert" on referral_clicks for insert to anon, authenticated with check (true);
create policy "referral admin read" on referral_clicks for select to authenticated using (is_admin());

-- 운영자 등록: Authentication > Users에서 운영자 계정을 만든 뒤 아래를 실행
-- insert into admins (user_id) select id from auth.users where email = '운영자@이메일';
