// 데이터 계층: Supabase 설정이 있으면 Supabase, 없으면 localStorage(로컬 모드)
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';
import { SEED_STAYS } from './data.js';

export const isLocal = !(SUPABASE_URL && SUPABASE_ANON_KEY);

let sbPromise = null;
function sb() {
  if (!sbPromise) {
    sbPromise = import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm').then((mod) =>
      mod.createClient(SUPABASE_URL, SUPABASE_ANON_KEY),
    );
  }
  return sbPromise;
}

// ---------- 로컬 모드 ----------
const K = { stays: 'detox.stays.v1', wait: 'detox.waitlist.v1', ref: 'detox.referrals.v1', admin: 'detox.localAdmin.v1' };
const read = (k, d) => {
  try {
    const v = JSON.parse(localStorage.getItem(k));
    return v ?? d;
  } catch {
    return d;
  }
};
const write = (k, v) => localStorage.setItem(k, JSON.stringify(v));
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random());

function localStays() {
  let s = read(K.stays, null);
  if (!s) {
    s = structuredClone(SEED_STAYS);
    write(K.stays, s);
  }
  return s;
}

// ---------- Supabase 열 이름 변환 ----------
const FIELDS = {
  id: 'id', slug: 'slug', name: 'name', status: 'status', hidden: 'hidden', region: 'region', area: 'area',
  lat: 'lat', lng: 'lng', priceMin: 'price_min', priceMax: 'price_max', purposes: 'purposes', hasWifi: 'has_wifi',
  wifiCanOff: 'wifi_can_off', hasTv: 'has_tv', pGrade: 'p_grade', eGrade: 'e_grade', detoxKit: 'detox_kit',
  summary: 'summary', packageItems: 'package_items', directions: 'directions', emergency: 'emergency',
  goodFor: 'good_for', notFor: 'not_for', bookingUrl: 'booking_url', contact: 'contact', bookingCode: 'booking_code',
  measuredAt: 'measured_at',
};
function fromRow(r) {
  const o = {};
  for (const [js, col] of Object.entries(FIELDS)) o[js] = r[col];
  o.measuredAt = o.measuredAt || '';
  o.measurements = (r.signal_measurements || []).map((x) => ({ place: x.place, carrier: x.carrier, status: x.status, mbps: x.mbps }));
  return o;
}
function toRow(s) {
  const r = {};
  for (const [js, col] of Object.entries(FIELDS)) if (js !== 'id' || s.id) r[col] = s[js];
  r.measured_at = s.measuredAt || null;
  r.booking_url = s.bookingUrl || null;
  return r;
}
async function must(p) {
  const { data, error } = await p;
  if (error) throw new Error(error.message);
  return data;
}

// ---------- 공개 API ----------
export async function listStays({ includeHidden = false } = {}) {
  if (isLocal) return localStays().filter((s) => includeHidden || !s.hidden);
  const c = await sb();
  let q = c.from('stays').select('*, signal_measurements(*)').order('created_at');
  if (!includeHidden) q = q.eq('hidden', false);
  return (await must(q)).map(fromRow);
}

export async function getStay(slug) {
  if (isLocal) return localStays().find((s) => s.slug === slug && !s.hidden) || null;
  const c = await sb();
  const rows = await must(c.from('stays').select('*, signal_measurements(*)').eq('slug', slug).limit(1));
  return rows[0] ? fromRow(rows[0]) : null;
}

export async function saveStay(stay) {
  if (isLocal) {
    const all = localStays();
    if (!stay.id) stay.id = uid();
    const i = all.findIndex((s) => s.id === stay.id);
    if (i >= 0) all[i] = stay;
    else all.push(stay);
    write(K.stays, all);
    return stay;
  }
  const c = await sb();
  const saved = (await must(c.from('stays').upsert(toRow(stay)).select()))[0];
  await must(c.from('signal_measurements').delete().eq('stay_id', saved.id));
  if (stay.measurements.length) {
    await must(
      c.from('signal_measurements').insert(
        stay.measurements.map((x) => ({ stay_id: saved.id, place: x.place, carrier: x.carrier, status: x.status, mbps: x.mbps })),
      ),
    );
  }
  return { ...stay, id: saved.id };
}

export async function deleteStay(id) {
  if (isLocal) return write(K.stays, localStays().filter((s) => s.id !== id));
  const c = await sb();
  await must(c.from('stays').delete().eq('id', id));
}

export async function addWaitlist(entry) {
  const row = { ...entry, createdAt: new Date().toISOString() };
  if (isLocal) {
    const all = read(K.wait, []);
    all.push({ id: uid(), ...row });
    write(K.wait, all);
    return;
  }
  const c = await sb();
  // 공개 방문자는 insert만 가능(조회 불가)하므로 select 하지 않는다
  await must(
    c.from('waitlist').insert({
      stay_id: entry.stayId || null, stay_name: entry.stayName || null, purpose: entry.purpose, period: entry.period,
      party_size: entry.partySize, contact_type: entry.contactType, contact: entry.contact, consent: entry.consent,
    }),
  );
}

export async function listWaitlist() {
  if (isLocal) return read(K.wait, []).slice().reverse();
  const c = await sb();
  const rows = await must(c.from('waitlist').select('*').order('created_at', { ascending: false }));
  return rows.map((r) => ({
    id: r.id, stayId: r.stay_id, stayName: r.stay_name, purpose: r.purpose, period: r.period, partySize: r.party_size,
    contactType: r.contact_type, contact: r.contact, consent: r.consent, createdAt: r.created_at,
  }));
}

export async function logReferral(stay) {
  try {
    if (isLocal) {
      const all = read(K.ref, []);
      all.push({ id: uid(), stayId: stay.id, stayName: stay.name, bookingCode: stay.bookingCode, createdAt: new Date().toISOString() });
      write(K.ref, all);
      return;
    }
    const c = await sb();
    await c.from('referral_clicks').insert({ stay_id: stay.id, booking_code: stay.bookingCode });
  } catch {
    // 기록 실패가 예약 이동을 막지 않게 한다
  }
}

export async function listReferrals() {
  if (isLocal) return read(K.ref, []).slice().reverse();
  const c = await sb();
  const rows = await must(c.from('referral_clicks').select('*, stays(name)').order('created_at', { ascending: false }));
  return rows.map((r) => ({ id: r.id, stayId: r.stay_id, stayName: r.stays?.name, bookingCode: r.booking_code, createdAt: r.created_at }));
}

// ---------- 운영자 인증 ----------
export async function getAdmin() {
  if (isLocal) return read(K.admin, false) ? { email: '로컬 모드 운영자' } : null;
  const c = await sb();
  const { data } = await c.auth.getSession();
  if (!data.session) return null;
  const ok = await c.from('admins').select('user_id').eq('user_id', data.session.user.id).maybeSingle();
  return ok.data ? { email: data.session.user.email } : { email: data.session.user.email, notAdmin: true };
}

export async function signIn(email, password) {
  if (isLocal) {
    write(K.admin, true);
    return;
  }
  const c = await sb();
  const { error } = await c.auth.signInWithPassword({ email, password });
  if (error) throw new Error('이메일 또는 비밀번호를 확인해 주세요.');
}

export async function signOut() {
  if (isLocal) return localStorage.removeItem(K.admin);
  const c = await sb();
  await c.auth.signOut();
}

export function resetLocalData() {
  localStorage.removeItem(K.stays);
}
