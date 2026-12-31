'use strict';
/* 포토스튜디오 운영관리 서버 — 의존성 없음 (Node 22.13+, 내장 node:sqlite)
   환경변수: PORT(3000) HOST(0.0.0.0) DATA_DIR(./data) SIGNUP_CODE(설정 시 가입에 코드 필요) TRUST_PROXY(1이면 X-Forwarded-* 신뢰) */
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');

const PORT = +process.env.PORT || 3000;
const HOST = process.env.HOST || '0.0.0.0';
const DATA = path.resolve(process.env.DATA_DIR || path.join(__dirname, 'data'));
const SIGNUP_CODE = process.env.SIGNUP_CODE || '';
const TRUST_PROXY = process.env.TRUST_PROXY === '1';
const DEMO = process.env.DEMO_MODE === '1'; // 로그인 없이 공용 데모 계정 사용 (확인용)
const PUBLIC = path.join(__dirname, 'public');
const MAX_FILE = 300 * 1024 * 1024, MAX_JSON = 2 * 1024 * 1024, SESSION_MS = 30 * 864e5;

fs.mkdirSync(path.join(DATA, 'files'), { recursive: true });
const db = new DatabaseSync(path.join(DATA, 'studio.db'));
db.exec(`
PRAGMA journal_mode = WAL;
CREATE TABLE IF NOT EXISTS accounts (id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, studio TEXT NOT NULL, salt TEXT NOT NULL, hash TEXT NOT NULL, public_url TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, account_id TEXT NOT NULL, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS docs (id TEXT PRIMARY KEY, account_id TEXT NOT NULL, kind TEXT NOT NULL, token TEXT, json TEXT NOT NULL, rev INTEGER NOT NULL DEFAULT 1);
CREATE INDEX IF NOT EXISTS docs_acc ON docs (account_id, kind);
CREATE UNIQUE INDEX IF NOT EXISTS docs_token ON docs (token) WHERE token IS NOT NULL;
CREATE TABLE IF NOT EXISTS files (id TEXT PRIMARY KEY, account_id TEXT NOT NULL, size INTEGER NOT NULL, mime TEXT NOT NULL, has_thumb INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS activity (id INTEGER PRIMARY KEY AUTOINCREMENT, account_id TEXT NOT NULL, at INTEGER NOT NULL, text TEXT NOT NULL, pid TEXT);
CREATE TABLE IF NOT EXISTS link_views (pid TEXT PRIMARY KEY, account_id TEXT NOT NULL, n INTEGER NOT NULL DEFAULT 0, last INTEGER NOT NULL DEFAULT 0);
`);
/* 고객 링크 잠금 쿠키 서명용 비밀키 (데이터 폴더에 한 번 만들어 보관) */
const SECRET_FILE = path.join(DATA, 'secret.key');
if (!fs.existsSync(SECRET_FILE)) fs.writeFileSync(SECRET_FILE, crypto.randomBytes(32).toString('hex'), { mode: 0o600 });
const SECRET = fs.readFileSync(SECRET_FILE, 'utf8').trim();
const q = (sql) => db.prepare(sql);

/* ───────── 유틸 ───────── */
const uid = () => crypto.randomBytes(8).toString('hex');
const ID_RE = /^[A-Za-z0-9]{6,32}$/, TOKEN_RE = /^[0-9a-f]{32}$/;
const httpErr = (status, message) => Object.assign(new Error(message), { status });
function send(res, status, body, headers = {}) {
  const isObj = body !== null && typeof body === 'object' && !Buffer.isBuffer(body);
  const buf = isObj ? JSON.stringify(body) : body ?? '';
  res.writeHead(status, { 'Content-Type': isObj ? 'application/json; charset=utf-8' : 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', ...headers });
  res.end(buf);
}
function readBody(req, limit = MAX_JSON) {
  return new Promise((resolve, reject) => {
    const chunks = []; let n = 0;
    req.on('data', c => { n += c.length; if (n > limit) { reject(httpErr(413, '요청이 너무 커요')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}
async function readJson(req) {
  const b = await readBody(req);
  try { return b.length ? JSON.parse(b.toString('utf8')) : {}; } catch { throw httpErr(400, '잘못된 요청이에요'); }
}
const clientIp = req => (TRUST_PROXY && req.headers['x-forwarded-for']?.split(',')[0].trim()) || req.socket.remoteAddress;
const isHttps = req => req.socket.encrypted || (TRUST_PROXY && req.headers['x-forwarded-proto'] === 'https');

/* 로그인 시도 제한 */
const fails = new Map();
function failCheck(key, max = 10) { const f = fails.get(key); if (f && Date.now() - f.t < 600000 && f.n >= max) throw httpErr(429, '시도가 너무 많아요. 10분 뒤에 다시 해 주세요'); }
function failAdd(ip) { const f = fails.get(ip); fails.set(ip, f && Date.now() - f.t < 600000 ? { n: f.n + 1, t: f.t } : { n: 1, t: Date.now() }); }

/* ───────── 인증 ───────── */
const hashPw = (pw, salt) => crypto.scryptSync(pw, salt, 64).toString('hex');
function parseCookies(req) { return Object.fromEntries((req.headers.cookie || '').split(';').map(s => s.trim().split('=')).filter(a => a[0])); }
function startSession(req, res, accountId) {
  const token = crypto.randomBytes(24).toString('hex');
  q('INSERT INTO sessions (token, account_id, created) VALUES (?,?,?)').run(token, accountId, Date.now());
  res.setHeader('Set-Cookie', `sid=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${SESSION_MS / 1000}${isHttps(req) ? '; Secure' : ''}`);
}
function demoAccount() {
  let a = q("SELECT * FROM accounts WHERE email = 'demo@local'").get();
  if (!a) {
    const salt = crypto.randomBytes(16).toString('hex');
    q('INSERT INTO accounts (id, email, studio, salt, hash) VALUES (?,?,?,?,?)').run(uid(), 'demo@local', 'ANOR STUDIO.', salt, hashPw(crypto.randomBytes(16).toString('hex'), salt));
    a = q("SELECT * FROM accounts WHERE email = 'demo@local'").get();
  }
  return a;
}
function auth(req) {
  if (DEMO) return demoAccount();
  const sid = parseCookies(req).sid;
  const s = sid && q('SELECT * FROM sessions WHERE token = ?').get(sid);
  if (!s || Date.now() - s.created > SESSION_MS) throw httpErr(401, '로그인이 필요해요');
  return q('SELECT * FROM accounts WHERE id = ?').get(s.account_id);
}
const meJson = a => ({ id: a.id, email: a.email, studio: a.studio, publicUrl: a.public_url, demo: DEMO });

/* ───────── 파일 ───────── */
function sniff(buf) {
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.subarray(0, 4).toString('latin1') === '\x89PNG') return 'image/png';
  if (buf.subarray(0, 4).toString('latin1') === 'GIF8') return 'image/gif';
  if (buf.subarray(0, 4).toString('latin1') === 'RIFF' && buf.subarray(8, 12).toString('latin1') === 'WEBP') return 'image/webp';
  if (buf[0] === 0x42 && buf[1] === 0x4d) return 'image/bmp';
  if (buf.subarray(4, 8).toString('latin1') === 'ftyp') return /avif|avis/.test(buf.subarray(8, 16).toString('latin1')) ? 'image/avif' : 'image/heic';
  return null;
}
const filePath = (id, thumb) => path.join(DATA, 'files', id + (thumb ? '.thumb' : ''));
function writeUpload(req, dest, limit) {
  return new Promise((resolve, reject) => {
    const declared = +req.headers['content-length'];
    if (declared > limit) return reject(httpErr(413, '파일이 너무 커요 (최대 300MB)'));
    let n = 0; const ws = fs.createWriteStream(dest); let failed = false;
    const fail = e => { if (failed) return; failed = true; ws.destroy(); fs.unlink(dest, () => {}); reject(e); };
    req.on('data', c => { n += c.length; if (n > limit) { fail(httpErr(413, '파일이 너무 커요')); req.destroy(); } });
    req.on('error', fail); ws.on('error', fail);
    ws.on('finish', () => !failed && resolve(n));
    req.pipe(ws);
  });
}
function headBytes(file) { const fd = fs.openSync(file, 'r'); const b = Buffer.alloc(16); fs.readSync(fd, b, 0, 16, 0); fs.closeSync(fd); return b; }
function removeFile(accountId, id) {
  const f = q('SELECT id FROM files WHERE id = ? AND account_id = ?').get(id, accountId);
  if (!f) return;
  q('DELETE FROM files WHERE id = ?').run(id);
  fs.unlink(filePath(id), () => {}); fs.unlink(filePath(id, true), () => {});
}
function serveFile(req, res, id, { thumb, dl, name }) {
  const f = q('SELECT * FROM files WHERE id = ?').get(id);
  if (!f) throw httpErr(404, '파일을 찾을 수 없어요');
  const useThumb = thumb && f.has_thumb;
  const p = filePath(id, useThumb);
  let st; try { st = fs.statSync(p); } catch { throw httpErr(404, '파일을 찾을 수 없어요'); }
  const headers = { 'Content-Type': useThumb ? 'image/jpeg' : f.mime, 'Content-Length': st.size, 'Cache-Control': 'private, max-age=86400', 'X-Content-Type-Options': 'nosniff' };
  if (dl) headers['Content-Disposition'] = `attachment; filename*=UTF-8''${encodeURIComponent(name || id)}`;
  res.writeHead(200, headers); fs.createReadStream(p).pipe(res);
}

/* ───────── 문서 (고객·프로젝트) ───────── */
function projectFids(p) { return (p.photos || []).flatMap(ph => [ph.fid, ...(ph.finals || []).map(f => f.fid)]).filter(Boolean); }
const todayKST = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Seoul' });
function getProjectByToken(token, ip) {
  failCheck('g:' + ip, 20); // 링크 주소를 무작위로 찔러보는 것 차단
  const row = TOKEN_RE.test(token) && q("SELECT * FROM docs WHERE kind = 'project' AND token = ?").get(token);
  const p = row && JSON.parse(row.json);
  if (!p || !p.linkOn) { failAdd('g:' + ip); throw httpErr(404, '열 수 없는 링크예요'); }
  if (p.linkExpires && todayKST() > p.linkExpires) throw httpErr(410, '링크 사용 기한이 지났어요');
  return { row, p };
}
/* PIN 잠금: PIN이 맞으면 이 링크 전용 쿠키(서명)를 줘서 30일간 다시 묻지 않음. PIN이 바뀌면 쿠키 무효 */
const pinSig = (token, pin) => crypto.createHmac('sha256', SECRET).update(token + ':' + pin).digest('hex');
const pinCookie = token => 'g' + token.slice(0, 12);
function unlocked(req, token, p) {
  if (!p.linkPin) return true;
  const got = Buffer.from(String(parseCookies(req)[pinCookie(token)] || '')), want = Buffer.from(pinSig(token, p.linkPin));
  return got.length === want.length && crypto.timingSafeEqual(got, want);
}
function saveProject(row, p) { q('UPDATE docs SET json = ?, rev = rev + 1 WHERE id = ?').run(JSON.stringify(p), row.id); }
function addActivity(accountId, text, pid) { q('INSERT INTO activity (account_id, at, text, pid) VALUES (?,?,?,?)').run(accountId, Date.now(), text, pid); }
const PREP = ['촬영 완료', '원본 업로드'];
function publicProject(p) {
  const delivered = p.status === '납품 완료';
  return {
    id: p.id, title: p.title, type: p.type, status: p.status, maxSelect: p.maxSelect, allowOriginal: p.allowOriginal,
    photos: PREP.includes(p.status) ? [] : p.photos.map(ph => ({
      id: ph.id, fid: ph.fid, name: ph.name, w: ph.w, h: ph.h, fav: ph.fav, sel: ph.sel, note: ph.note || '',
      reqs: ph.reqs.map(r => ({ id: r.id, text: r.text, by: r.by, done: r.done, at: r.at })),
      finals: delivered ? ph.finals.map(f => ({ fid: f.fid, name: f.name, v: f.v })) : [],
    })),
  };
}
function fileAllowed(p, fid, dl) {
  const delivered = p.status === '납품 완료';
  for (const ph of p.photos) {
    if (ph.fid === fid) return !PREP.includes(p.status) && (!delivered || (p.allowOriginal && dl));
    if ((ph.finals || []).some(f => f.fid === fid)) return delivered;
  }
  return false;
}
const hist = (text, by) => ({ at: Date.now(), by, text });

/* ───────── API ───────── */
async function api(req, res, url) {
  const parts = url.pathname.split('/').slice(2); // /api/<parts>
  const m = req.method, ip = clientIp(req);
  if (m !== 'GET' && req.headers['x-requested-with'] !== 'studio') throw httpErr(403, '허용되지 않은 요청이에요');

  if (parts[0] === 'config' && m === 'GET') return send(res, 200, { signupCode: !!SIGNUP_CODE });

  if (DEMO && (parts[0] === 'signup' || parts[0] === 'login')) throw httpErr(403, '데모 모드에서는 로그인이 필요 없어요');
  if (parts[0] === 'signup' && m === 'POST') {
    failCheck(ip);
    const b = await readJson(req);
    if (SIGNUP_CODE && b.code !== SIGNUP_CODE) { failAdd(ip); throw httpErr(403, '가입 코드가 맞지 않아요'); }
    const email = String(b.email || '').trim().toLowerCase(), studio = String(b.studio || '').trim().slice(0, 60), pw = String(b.pw || '');
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || !studio) throw httpErr(400, '스튜디오 이름과 이메일을 확인해 주세요');
    if (pw.length < 8) throw httpErr(400, '비밀번호는 8자 이상이어야 해요');
    if (q('SELECT 1 FROM accounts WHERE email = ?').get(email)) throw httpErr(409, '이미 가입된 이메일이에요');
    const id = uid(), salt = crypto.randomBytes(16).toString('hex');
    q('INSERT INTO accounts (id, email, studio, salt, hash) VALUES (?,?,?,?,?)').run(id, email, studio, salt, hashPw(pw, salt));
    startSession(req, res, id); return send(res, 200, { ok: true });
  }
  if (parts[0] === 'login' && m === 'POST') {
    failCheck(ip);
    const b = await readJson(req);
    const a = q('SELECT * FROM accounts WHERE email = ?').get(String(b.email || '').trim().toLowerCase());
    const ok = a && crypto.timingSafeEqual(Buffer.from(a.hash, 'hex'), Buffer.from(hashPw(String(b.pw || ''), a.salt), 'hex'));
    if (!ok) { failAdd(ip); throw httpErr(401, '이메일 또는 비밀번호가 맞지 않아요'); }
    startSession(req, res, a.id); return send(res, 200, { ok: true });
  }
  if (parts[0] === 'logout' && m === 'POST') {
    const sid = parseCookies(req).sid; if (sid) q('DELETE FROM sessions WHERE token = ?').run(sid);
    res.setHeader('Set-Cookie', 'sid=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0'); return send(res, 200, { ok: true });
  }

  /* 고객 공개 API — 링크 토큰으로만 접근 */
  if (parts[0] === 'g') {
    const token = parts[1], { row, p } = getProjectByToken(token, ip);
    const acc = q('SELECT * FROM accounts WHERE id = ?').get(row.account_id);
    if (parts[2] === 'unlock' && m === 'POST') {
      failCheck('pin:' + ip, 8); failCheck('pin:' + token, 30);
      const pin = String((await readJson(req)).pin || '');
      const a = Buffer.from(pinSig(token, pin)), b = Buffer.from(pinSig(token, p.linkPin || ''));
      if (!p.linkPin || !crypto.timingSafeEqual(a, b)) { failAdd('pin:' + ip); failAdd('pin:' + token); throw httpErr(401, '비밀번호가 맞지 않아요'); }
      res.setHeader('Set-Cookie', `${pinCookie(token)}=${pinSig(token, p.linkPin)}; HttpOnly; SameSite=Lax; Path=/api/g/${token}; Max-Age=${30 * 86400}${isHttps(req) ? '; Secure' : ''}`);
      return send(res, 200, { ok: true });
    }
    if (!unlocked(req, token, p)) {
      if (parts.length === 2 && m === 'GET') return send(res, 200, { studio: acc.studio, locked: true });
      throw httpErr(401, '비밀번호를 먼저 입력해 주세요');
    }
    if (parts.length === 2 && m === 'GET') {
      const v = q('SELECT last FROM link_views WHERE pid = ?').get(p.id);
      if (!v || Date.now() - v.last > 6 * 3600e3) addActivity(row.account_id, `${p.title}: 고객이 링크를 열었어요`, p.id);
      q('INSERT INTO link_views (pid, account_id, n, last) VALUES (?,?,1,?) ON CONFLICT(pid) DO UPDATE SET n = n + 1, last = excluded.last').run(p.id, row.account_id, Date.now());
      return send(res, 200, { studio: acc.studio, project: publicProject(p), expires: p.linkExpires || '' });
    }
    if (parts[2] === 'file' && m === 'GET') {
      const dl = url.searchParams.get('dl');
      if (!fileAllowed(p, parts[3], !!dl)) throw httpErr(404, '파일을 찾을 수 없어요');
      return serveFile(req, res, parts[3], { thumb: url.searchParams.get('thumb') === '1' && !dl, dl: !!dl, name: dl });
    }
    if (parts[2] === 'photo' && m === 'POST') {
      if (p.status !== '고객 셀렉 진행') throw httpErr(409, '지금은 선택을 바꿀 수 없어요');
      const ph = p.photos.find(x => x.id === parts[3]); if (!ph) throw httpErr(404, '사진을 찾을 수 없어요');
      const b = await readJson(req);
      if (typeof b.fav === 'boolean') ph.fav = b.fav;
      if (typeof b.note === 'string') ph.note = b.note.slice(0, 1000);
      if (typeof b.sel === 'boolean') {
        if (b.sel && !ph.sel && +p.maxSelect && p.photos.filter(x => x.sel).length >= +p.maxSelect) throw httpErr(409, `최대 ${p.maxSelect}장까지 선택할 수 있어요`);
        ph.sel = b.sel;
      }
      saveProject(row, p); return send(res, 200, { ok: true });
    }
    if (parts[2] === 'submit' && m === 'POST') {
      if (p.status !== '고객 셀렉 진행') throw httpErr(409, '이미 제출했거나 제출할 수 없는 상태예요');
      const n = p.photos.filter(x => x.sel).length; if (!n) throw httpErr(400, '선택한 사진이 없어요');
      for (const ph of p.photos) { if (ph.sel && ph.note.trim()) ph.reqs.push({ id: uid(), text: ph.note.trim(), at: Date.now(), by: 'customer', done: false }); ph.note = ''; }
      p.status = '보정 작업 중'; p.history.push(hist(`고객 셀렉 제출 (${n}장) → 상태: 보정 작업 중`, 'customer'));
      addActivity(row.account_id, `${p.title}: 고객이 ${n}장을 선택해 제출했어요`, p.id); saveProject(row, p); return send(res, 200, { ok: true });
    }
    if (parts[2] === 'request' && m === 'POST') {
      if (p.status !== '납품 완료') throw httpErr(409, '납품 후에만 수정 요청을 보낼 수 있어요');
      const b = await readJson(req); const ph = p.photos.find(x => x.id === b.pid); const text = String(b.text || '').trim().slice(0, 1000);
      if (!ph || !text) throw httpErr(400, '요청 내용을 확인해 주세요');
      ph.reqs.push({ id: uid(), text, at: Date.now(), by: 'customer', done: false });
      p.status = '수정 요청'; p.history.push(hist(`수정 요청 (${ph.name}) → 상태: 수정 요청`, 'customer'));
      addActivity(row.account_id, `${p.title}: 고객이 수정 요청을 보냈어요 (${ph.name})`, p.id); saveProject(row, p); return send(res, 200, { ok: true });
    }
    throw httpErr(404, '없는 주소예요');
  }

  /* 사업자 API — 로그인 필요 */
  const acc = auth(req);
  if (parts[0] === 'me') {
    if (m === 'GET') return send(res, 200, meJson(acc));
    if (m === 'PATCH') {
      const b = await readJson(req);
      const studio = typeof b.studio === 'string' && b.studio.trim() ? b.studio.trim().slice(0, 60) : acc.studio;
      let pub = typeof b.publicUrl === 'string' ? b.publicUrl.trim().replace(/\/+$/, '') : acc.public_url;
      if (pub && !/^https?:\/\/[^\s]+$/.test(pub)) throw httpErr(400, '공개 주소는 http:// 또는 https:// 로 시작해야 해요');
      q('UPDATE accounts SET studio = ?, public_url = ? WHERE id = ?').run(studio, pub, acc.id);
      return send(res, 200, meJson({ ...acc, studio, public_url: pub }));
    }
  }
  if (parts[0] === 'data' && m === 'GET') {
    const rows = q('SELECT json, rev, kind FROM docs WHERE account_id = ?').all(acc.id);
    const pick = k => rows.filter(r => r.kind === k).map(r => ({ ...JSON.parse(r.json), _rev: r.rev }));
    return send(res, 200, {
      customers: pick('customer'), projects: pick('project'),
      activity: q('SELECT at, text, pid FROM activity WHERE account_id = ? ORDER BY id DESC LIMIT 30').all(acc.id),
      usage: q('SELECT COALESCE(SUM(size), 0) AS n FROM files WHERE account_id = ?').get(acc.id).n,
      views: Object.fromEntries(q('SELECT pid, n, last FROM link_views WHERE account_id = ?').all(acc.id).map(v => [v.pid, { n: v.n, last: v.last }])),
    });
  }
  if (parts[0] === 'docs') {
    const [, kind, id] = parts;
    if (!['customer', 'project'].includes(kind) || !ID_RE.test(id || '')) throw httpErr(400, '잘못된 주소예요');
    const row = q('SELECT * FROM docs WHERE id = ?').get(id);
    if (row && row.account_id !== acc.id) throw httpErr(404, '찾을 수 없어요');
    if (m === 'PUT') {
      const b = await readJson(req); const doc = b.doc;
      if (!doc || doc.id !== id) throw httpErr(400, '잘못된 데이터예요');
      if (kind === 'project' && !TOKEN_RE.test(doc.token || '')) throw httpErr(400, '잘못된 링크 토큰이에요');
      const tok = kind === 'project' ? doc.token : null, js = JSON.stringify(doc);
      if (row) {
        if (row.kind !== kind) throw httpErr(400, '잘못된 데이터예요');
        if (+b.rev !== row.rev) return send(res, 409, { error: '다른 곳에서 먼저 바뀌었어요', rev: row.rev });
        try { q('UPDATE docs SET json = ?, token = ?, rev = rev + 1 WHERE id = ?').run(js, tok, id); } catch { throw httpErr(409, '이미 사용 중인 링크예요'); }
        return send(res, 200, { rev: row.rev + 1 });
      }
      try { q('INSERT INTO docs (id, account_id, kind, token, json) VALUES (?,?,?,?,?)').run(id, acc.id, kind, tok, js); } catch { throw httpErr(409, '이미 사용 중인 링크예요'); }
      return send(res, 200, { rev: 1 });
    }
    if (m === 'DELETE') {
      if (row) { if (row.kind === 'project') projectFids(JSON.parse(row.json)).forEach(f => removeFile(acc.id, f)); q('DELETE FROM docs WHERE id = ?').run(id); }
      return send(res, 200, { ok: true });
    }
  }
  if (parts[0] === 'files') {
    if (parts.length === 1 && m === 'POST') {
      const id = uid(), dest = filePath(id);
      const size = await writeUpload(req, dest, MAX_FILE);
      const mime = sniff(headBytes(dest));
      if (!mime) { fs.unlink(dest, () => {}); throw httpErr(415, '지원하지 않는 이미지 형식이에요 (JPG·PNG·WEBP·GIF·AVIF)'); }
      q('INSERT INTO files (id, account_id, size, mime) VALUES (?,?,?,?)').run(id, acc.id, size, mime);
      return send(res, 200, { id });
    }
    const f = ID_RE.test(parts[1] || '') && q('SELECT * FROM files WHERE id = ? AND account_id = ?').get(parts[1], acc.id);
    if (!f) throw httpErr(404, '파일을 찾을 수 없어요');
    if (parts[2] === 'thumb' && m === 'PUT') {
      const dest = filePath(f.id, true);
      const size = await writeUpload(req, dest, 10 * 1024 * 1024);
      if (sniff(headBytes(dest)) !== 'image/jpeg') { fs.unlink(dest, () => {}); throw httpErr(415, '썸네일 형식이 맞지 않아요'); }
      q('UPDATE files SET has_thumb = 1, size = size + ? WHERE id = ?').run(size, f.id); return send(res, 200, { ok: true });
    }
    if (parts.length === 2 && m === 'GET') return serveFile(req, res, f.id, { thumb: url.searchParams.get('thumb') === '1', dl: !!url.searchParams.get('dl'), name: url.searchParams.get('dl') });
    if (parts.length === 2 && m === 'DELETE') { removeFile(acc.id, f.id); return send(res, 200, { ok: true }); }
  }
  throw httpErr(404, '없는 주소예요');
}

/* ───────── 정적 파일 + 서버 ───────── */
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon' };
const SEC = {
  'Content-Security-Policy': "default-src 'self'; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; script-src 'self'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'X-Robots-Tag': 'noindex, nofollow',
};
function serveStatic(req, res, pathname) {
  const rel = pathname === '/' ? 'index.html' : decodeURIComponent(pathname).replace(/^\/+/, '');
  const p = path.resolve(PUBLIC, rel);
  if (!p.startsWith(PUBLIC + path.sep) || !fs.existsSync(p) || !fs.statSync(p).isFile()) return send(res, 404, '찾을 수 없어요', SEC);
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(p)] || 'application/octet-stream', 'Cache-Control': 'no-cache', ...SEC });
  fs.createReadStream(p).pipe(res);
}
const server = http.createServer(async (req, res) => {
  res.setHeader('X-Robots-Tag', 'noindex, nofollow'); // 검색엔진에 고객 사진·링크가 잡히지 않게
  try {
    const url = new URL(req.url, 'http://x');
    if (url.pathname.startsWith('/api/')) return await api(req, res, url);
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, '허용되지 않는 요청이에요');
    serveStatic(req, res, url.pathname);
  } catch (e) {
    if (res.headersSent) return res.destroy();
    if (!e.status) console.error(e);
    send(res, e.status || 500, { error: e.status ? e.message : '서버 오류가 발생했어요' });
  }
});
if (require.main === module) {
  server.listen(PORT, HOST, () => console.log(`포토스튜디오 서버: http://localhost:${PORT}  (데이터: ${DATA}${SIGNUP_CODE ? ', 가입 코드 사용' : ''})`));
}
module.exports = { server };
