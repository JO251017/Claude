# 포토스튜디오 (Mac 앱)

`../studio` 웹앱을 Electron으로 감싼 데스크톱 앱입니다. 데이터는 이 Mac 안에만 저장됩니다.

## 설치 (받는 사람용)
1. Apple 칩(M1~M4) Mac → `PhotoStudio-0.1.0-mac-arm64.zip`, Intel Mac → `...-mac-x64.zip` (메뉴  → 이 Mac에 관하여에서 확인)
2. zip을 더블클릭해 압축을 풀고 `PhotoStudio`를 응용 프로그램 폴더로 옮깁니다.
3. 서명되지 않은 앱이라 처음 한 번 아래 명령이 필요합니다 (터미널에 붙여넣기):
   `xattr -cr /Applications/PhotoStudio.app`
4. 앱을 열면 됩니다. (그래도 막히면 앱을 우클릭 → 열기)

## 다시 빌드 (개발자용)
```bash
cd studio-desktop && npm install && npm run dist   # dist/ 에 zip 생성
npm start                                          # 바로 실행해 보기
```
