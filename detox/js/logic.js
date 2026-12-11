// 등급 추천, 이동 시간 추정, 표시 도우미

const E_ORDER = { '측정 전': -1, E0: 0, E1: 1, E2: 2, E3: 3 };
export const eRank = (g) => E_ORDER[g] ?? -1;
export const pRank = (g) => Number(String(g || 'P0').slice(1)) || 0;

// 실측값과 Wi-Fi·TV 정보로 E등급을 추천한다. 근거 문장도 함께 돌려준다.
export function recommendEGrade(stay) {
  const ms = stay.measurements || [];
  if (ms.length === 0) return { grade: '측정 전', reason: '실측값이 없습니다.' };

  const room = ms.filter((x) => x.place === '객실');
  const roomNone = room.filter((x) => x.status === 'none').length;
  const roomNotOk = room.filter((x) => x.status !== 'ok').length;

  if (!stay.hasWifi) {
    if (roomNone >= 2) return { grade: 'E3', reason: `Wi-Fi 없음, 객실에서 ${roomNone}곳 안 됨` };
    if (roomNotOk >= 1) return { grade: 'E2', reason: `Wi-Fi 없음, 객실에서 ${roomNotOk}곳 약함 또는 안 됨` };
    return { grade: 'E1', reason: 'Wi-Fi는 없지만 객실에서 통신 3사가 모두 정상' };
  }
  if (!stay.hasTv || stay.wifiCanOff) {
    const why = [!stay.hasTv && 'TV 없음', stay.wifiCanOff && 'Wi-Fi를 끌 수 있음'].filter(Boolean).join(', ');
    return { grade: 'E1', reason: why };
  }
  return { grade: 'E0', reason: 'Wi-Fi·TV 있음' };
}

export const isMeasured = (stay) => (stay.measurements || []).length > 0;

// 두 좌표 사이 직선거리(km)
export function distanceKm(a, b) {
  const R = 6371;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

// 직선거리 × 도로 보정 1.3 ÷ 평균 시속 70km + 출발·도착 10분
export const ROAD_FACTOR = 1.3;
export const AVG_KMH = 70;
export function estimateMinutes(from, stay) {
  if (!from || stay.lat == null || stay.lng == null) return null;
  const km = distanceKm(from, { lat: Number(stay.lat), lng: Number(stay.lng) });
  return Math.round(((km * ROAD_FACTOR) / AVG_KMH) * 60 + 10);
}

export function formatMinutes(min) {
  if (min == null) return '';
  const h = Math.floor(min / 60);
  const mm = Math.round((min % 60) / 10) * 10;
  if (h === 0) return `약 ${Math.max(mm, 10)}분`;
  if (mm === 60) return `약 ${h + 1}시간`;
  return mm ? `약 ${h}시간 ${mm}분` : `약 ${h}시간`;
}

export function formatWon(n) {
  if (!n) return '';
  const man = n / 10000;
  return `${Number.isInteger(man) ? man : man.toFixed(1)}만 원`;
}

export function priceText(stay) {
  if (!stay.priceMin && !stay.priceMax) return '가격 문의';
  if (stay.priceMin && stay.priceMax && stay.priceMin !== stay.priceMax) {
    return `1박 ${formatWon(stay.priceMin)}~${formatWon(stay.priceMax)}`;
  }
  return `1박 ${formatWon(stay.priceMin || stay.priceMax)}`;
}

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

export function isHttpsUrl(u) {
  try {
    return new URL(u).protocol === 'https:';
  } catch {
    return false;
  }
}

export function makeBookingCode(name) {
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  let s = '';
  for (let i = 0; i < 3; i++) s += letters[Math.floor(Math.random() * letters.length)];
  return `${s}-${Math.floor(100 + Math.random() * 900)}`;
}

export function slugify(name) {
  const base = String(name || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  return `${base || 'stay'}-${Date.now().toString(36).slice(-4)}`;
}

// 목록 필터·정렬
export function filterAndSort(stays, opt, from) {
  const q = (opt.q || '').trim().toLowerCase();
  let list = stays.map((s) => ({ ...s, _min: estimateMinutes(from, s) }));
  list = list.filter((s) => {
    if (q) {
      const hay = [s.name, s.region, s.area, s.summary, ...(s.packageItems || []), ...(s.goodFor || [])].join(' ').toLowerCase();
      if (!hay.includes(q)) return false;
    }
    if (opt.purpose && !(s.purposes || []).includes(opt.purpose)) return false;
    if (opt.maxMin && (s._min == null || s._min > opt.maxMin)) return false;
    if (opt.regions && opt.regions.length && !opt.regions.includes(s.region)) return false;
    if (opt.minE != null && opt.minE !== '' && eRank(s.eGrade) < Number(opt.minE)) return false;
    if (opt.price) {
      const p = s.priceMin || s.priceMax || 0;
      if (opt.price === 'low' && !(p < 120000)) return false;
      if (opt.price === 'mid' && !(p >= 120000 && p < 180000)) return false;
      if (opt.price === 'high' && !(p >= 180000)) return false;
    }
    if (opt.kit && !s.detoxKit) return false;
    if (opt.measuredOnly && !isMeasured(s)) return false;
    return true;
  });
  const by = {
    recommend: (a, b) =>
      Number(b.status === '협업 중') - Number(a.status === '협업 중') ||
      Number(isMeasured(b)) - Number(isMeasured(a)) ||
      eRank(b.eGrade) - eRank(a.eGrade) ||
      pRank(b.pGrade) - pRank(a.pGrade),
    near: (a, b) => (a._min ?? 1e9) - (b._min ?? 1e9),
    strong: (a, b) => eRank(b.eGrade) - eRank(a.eGrade) || (a._min ?? 1e9) - (b._min ?? 1e9),
    price: (a, b) => (a.priceMin || a.priceMax || 1e9) - (b.priceMin || b.priceMax || 1e9),
  };
  return list.sort(by[opt.sort] || by.recommend);
}

export function toCsv(rows, headers) {
  const cell = (v) => {
    let s = String(v ?? '');
    if (/^[=+\-@]/.test(s)) s = `'${s}`; // 스프레드시트 수식 주입 방지
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [headers.map((h) => cell(h.label)).join(',')];
  for (const r of rows) lines.push(headers.map((h) => cell(typeof h.get === 'function' ? h.get(r) : r[h.key])).join(','));
  return '﻿' + lines.join('\r\n');
}

// 등급을 사람 말로: 막대 수(적을수록 덜 터짐)와 짧은 이름
export const E_PLAIN = {
  E3: { bars: 1, label: '거의 안 터짐' },
  E2: { bars: 2, label: '잘 안 터짐' },
  E1: { bars: 3, label: '스스로 끄는 곳' },
  E0: { bars: 4, label: '잘 터짐' },
  '측정 전': { bars: 0, label: '아직 안 잼' },
};

// 객실 실측을 한 문장으로
export function roomSignalText(stay) {
  const room = (stay.measurements || []).filter((m) => m.place === '객실');
  if (!room.length) return '객실 신호 아직 안 잼';
  const none = room.filter((m) => m.status === 'none').length;
  const weak = room.filter((m) => m.status === 'weak').length;
  const n = room.length;
  if (none === n) return `객실에서 ${n}사 모두 안 터짐`;
  if (none + weak === 0) return `객실에서 ${n}사 모두 잘 터짐`;
  const parts = [];
  if (none) parts.push(`${none}곳 안 터짐`);
  if (weak) parts.push(`${weak}곳 약함`);
  return `객실에서 ${n}사 중 ${parts.join(', ')}`;
}
