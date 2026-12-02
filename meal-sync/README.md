# 가족 동기화 서버
암호화된 덩어리만 저장하는 작은 서버(의존성 없음). `node server.js` (PORT, DATA_FILE 환경변수).
- `GET /v1/state/<sha256 hex>` → `{rev, blob}` 또는 404
- `PUT /v1/state/<sha256 hex>` `{baseRev, blob}` → `{rev}` 또는 409(충돌 시 최신 반환)
키는 가족 코드에서 폰이 만들며 서버는 내용을 읽을 수 없다.
