// 가족 동기화 서버 — 암호화된 덩어리(blob)만 저장한다. 의존성 없음.
// 서버는 내용을 읽을 수 없다(키는 가족 코드에서 폰이 만든다). 서버 데이터가 사라져도 폰이 다시 올려 복구된다.
'use strict';
const http = require('http');
const fs = require('fs');
const PORT = process.env.PORT || 8787;
const FILE = process.env.DATA_FILE || '/tmp/baby-meal-sync.json';
const MAX_BLOB = 1500000, MAX_IDS = 500;
let db = {};
try { db = JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch (e) { db = {}; }
let timer = null;
function persist() {
  if (timer) return;
  timer = setTimeout(() => { timer = null; try { fs.writeFileSync(FILE + '.tmp', JSON.stringify(db)); fs.renameSync(FILE + '.tmp', FILE); } catch (e) { /* 디스크가 없어도 메모리로 동작 */ } }, 500);
}
const hits = new Map();
function limited(ip) {
  const now = Date.now(), h = (hits.get(ip) || []).filter((t) => now - t < 60000);
  h.push(now); hits.set(ip, h);
  return h.length > 120;
}
function send(res, code, obj) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET,PUT,OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(obj));
}
const server = http.createServer((req, res) => {
  if (req.method === 'OPTIONS') return send(res, 204, {});
  const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
  if (limited(ip)) return send(res, 429, { error: 'too_many' });
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/healthz') return send(res, 200, { ok: true });
  const m = /^\/v1\/state\/([0-9a-f]{64})$/.exec(url.pathname);
  if (!m) return send(res, 404, { error: 'not_found' });
  const id = m[1];
  if (req.method === 'GET') {
    const cur = db[id];
    return cur ? send(res, 200, { rev: cur.rev, blob: cur.blob }) : send(res, 404, { rev: 0 });
  }
  if (req.method === 'PUT') {
    let body = '';
    req.on('data', (c) => { body += c; if (body.length > MAX_BLOB + 1000) req.destroy(); });
    req.on('end', () => {
      let j; try { j = JSON.parse(body); } catch (e) { return send(res, 400, { error: 'bad_json' }); }
      if (!j || typeof j.blob !== 'string' || j.blob.length > MAX_BLOB || !Number.isInteger(j.baseRev)) return send(res, 400, { error: 'bad_request' });
      const cur = db[id];
      if (cur && j.baseRev !== cur.rev) return send(res, 409, { rev: cur.rev, blob: cur.blob });
      if (!cur && Object.keys(db).length >= MAX_IDS) return send(res, 507, { error: 'full' });
      const rev = (cur ? cur.rev : 0) + 1;
      db[id] = { rev, blob: j.blob, at: new Date().toISOString() };
      persist();
      return send(res, 200, { rev });
    });
    return;
  }
  send(res, 405, { error: 'method' });
});
server.listen(PORT, () => console.log('sync server on ' + PORT));
