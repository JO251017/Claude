# 포토스튜디오 서버 버전

의존성 없는 Node 서버(내장 SQLite) + 브라우저 화면. 사진은 서버 디스크에 저장되고, 고객 링크는 어떤 기기에서든 열립니다.

## 실행
```bash
node server.js            # Node 22.13 이상. http://localhost:3000
SIGNUP_CODE=우리끼리 node server.js   # 가입에 코드를 요구 (외부 공개 시 권장)
```
환경변수: `PORT`, `HOST`, `DATA_DIR`(기본 ./data), `SIGNUP_CODE`, `TRUST_PROXY=1`(프록시 뒤에서 https 쿠키·IP 인식)

## Mac 앱 (서버 내장)
```bash
cd desktop && npm install && npm run dist   # dist/ 에 zip 생성
```
앱 안에서 서버가 127.0.0.1로만 열리므로 이 Mac에서만 접속됩니다. 고객이 쓰려면 아래처럼 서버를 공개해야 합니다.

## 고객에게 공개하려면
Dockerfile 로 컨테이너를 띄우고 `/data` 에 영구 디스크를 연결합니다 (Render·Fly.io·VPS 등). HTTPS 필수.
배포 후 설정 → "공개 주소"에 `https://내도메인` 을 넣으면 고객 링크가 그 주소로 만들어집니다.

## 데이터 백업
`DATA_DIR` 폴더(studio.db + files/)를 통째로 복사하면 됩니다.
