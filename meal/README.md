# 아기 식단·재고 (모바일 전용 PWA)

13개월 아기 식단과 장보기 재고를 관리하는 가족용 앱. 프레임워크·빌드 없이 HTML/CSS/JS만 사용합니다.

## 실행
```bash
cd meal && python3 -m http.server 8080   # 휴대폰과 같은 네트워크에서 http://<PC주소>:8080
```
서비스 워커(오프라인)와 홈 화면 설치는 HTTPS 또는 localhost에서만 동작합니다. 정적 호스팅(GitHub Pages 등)에 `meal/` 폴더를 올리면 두 휴대폰에서 같은 주소로 설치할 수 있습니다.

## 점검
```bash
node --check meal/app.js && node meal/rules.test.js
```

## 구조
- `rules.js` — 안전 판정 규칙·출처·주문 텍스트 파서·AI 프롬프트/답변 검사 (AI 미사용, Node에서도 실행됨)
- `recipes.js` — 보호자 검토용 기본 레시피 샘플
- `app.js` / `style.css` / `index.html` — 화면과 상태 (데이터는 기기 localStorage)

## 아직 없는 것
- 두 휴대폰 실시간 동기화(서버 필요) — 지금은 백업 파일·식단 공유로 대체
- 앱 안 스크린샷 OCR — OS의 "사진 속 텍스트 복사"로 붙여넣는 방식
- 앱이 꺼진 상태의 푸시 알림
- 규칙표의 2차 자료 항목(나트륨 630mg, 질식 예시, 꿀 규정)은 공식 원문 대조 전
