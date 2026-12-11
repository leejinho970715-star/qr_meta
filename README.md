# UNLOOP

UNLOOP는 스트레스의 실타래를 풀어내는 참여형 행위예술 전시입니다. QR로 접속해 닉네임을 입력하면 3D 전시 공간에 캐릭터가 나타납니다. 같은 전시를 열어 둔 기기끼리 캐릭터와 방문 기록을 약 2초 간격으로 공유합니다. 3D 화면은 드래그로 회전하고 오른쪽 아래 버튼으로 확대하거나 축소할 수 있습니다. 공간이 비어 있을 때는 미리보기 캐릭터가 표시되며 방문 기록에는 포함되지 않습니다.

## 로컬에서 열기

Node.js 24 이상에서 작업 폴더를 열고 실행합니다.

```powershell
npm.cmd ci
npm.cmd run dev
```

[http://127.0.0.1:3000](http://127.0.0.1:3000/)에서 확인합니다. 같은 와이파이에 연결된 휴대폰으로 QR을 테스트하려면 `.env.example`을 `.env`로 복사하고 `HOST=0.0.0.0`, `PUBLIC_URL=http://PC의_내부_IP:3000`을 설정한 뒤 서버를 다시 시작합니다. 휴대폰에서 PC의 내부 주소로 접근할 수 있어야 합니다. 외부 방문자용 QR은 공개 HTTPS 배포 주소를 사용합니다.

공개 캠프를 이 PC의 로컬 화면으로 함께 보고 싶다면 `CAMP_UPSTREAM`에 공개 캠프 주소를 설정합니다. QR, 캐릭터와 방문 기록은 같은 공개 캠프의 데이터를 표시합니다.

## GitHub Pages

`main` 브랜치에 푸시하면 GitHub Actions가 `npm run build:pages`로 전시 프런트엔드를 빌드하고 [GitHub Pages](https://leejinho970715-star.github.io/qr_meta/)에 게시합니다. 실시간 접속과 방문 기록은 기존 공개 UNLOOP 서버를 이용합니다. Pages 주소나 서버 주소를 변경할 경우 `src/urls.js`의 주소를 갱신하고 두 배포판을 모두 다시 게시합니다.

## Vercel

`vercel.json`은 `npm run build:vercel`로 빌드한 `dist/vercel`을 게시합니다. Git에 연결된 [Vercel 운영 주소](https://qr-meta.vercel.app/)는 GitHub Pages와 같은 실시간 서버를 이용합니다.

## 출결 관리

전시 화면의 **Google Sheets 열기**로 운영 시트에 바로 접근할 수 있습니다. 사이트의 방문 기록은 실시간으로 표시되고 운영 시트는 약 5분 간격으로 갱신됩니다.

**출결 관리**는 Sites의 ChatGPT 로그인과 서버의 `ATTENDANCE_ADMIN_EMAIL`을 사용합니다. 서버에서 선택한 방문 데이터를 삭제하고 방문 ID로 운영 시트의 해당 행을 지웁니다. 시트에 직접 지운 행은 다음 동기화로 다시 채워질 수 있으므로 삭제는 출결 관리 화면에서 합니다.

## Google Sheets 연결

1. 방문을 기록할 Google 스프레드시트를 열고 **확장 프로그램 → Apps Script**에 [Code.gs](google-sheets/Code.gs)의 내용을 붙여 넣습니다.
2. Apps Script **프로젝트 설정 → 스크립트 속성**에 임의로 생성한 긴 비밀값을 `SHEETS_SECRET`으로 저장합니다. `initializeCampSheet`을 실행하고 시트 수정 권한을 승인합니다. 스크립트가 **방문 기록** 탭을 생성합니다.
3. Apps Script에서 **배포 → 새 배포 → 웹 앱**을 선택합니다. 실행 사용자는 **나**, 액세스 권한은 **모든 사용자**로 설정합니다. 캠프 서버는 스크립트 비밀값을 보내 쓰기 요청을 인증합니다. [Google Apps Script 웹 앱 문서](https://developers.google.com/apps-script/guides/web)
4. 웹 앱의 `/exec` 주소를 서버의 `SHEETS_WEBHOOK_URL`에, 앞서 지정한 비밀값을 `SHEETS_SECRET`에 설정합니다. 로컬에서는 `.env`를 저장하고 재시작합니다. 배포판에서는 서버 환경 변수로 추가한 뒤 다시 배포합니다.
5. 캠프에 한 번 입장하고 퇴장합니다. 같은 방문 ID 행에 닉네임, 입장 시각, 퇴장 시각, 체류 시간(초), 종료 사유가 기록되는지 확인합니다.

공개 배포에서는 방문자가 없어도 끊긴 연결을 정리하고 동기화를 재시도할 수 있게 Apps Script 속성에 캠프의 공개 주소를 `CAMP_URL`로 추가하고 `installCampSyncTrigger`를 한 번 실행합니다. 로컬 서버는 백그라운드에서 이 작업을 수행합니다.

## 시간과 저장

- 입장과 퇴장 시간은 서버에서 기록하고 화면과 시트에 한국 시간으로 표시합니다.
- 명시적으로 퇴장하거나 페이지 닫힘이 서버에 전달된 경우 해당 시각을 기록합니다. 연결이 끊긴 경우 60초 후 마지막으로 확인된 접속 시각으로 방문을 종료합니다.
- 체류 시간은 같은 방문의 입장 시각과 종료 시각 차이입니다. 재입장하면 별도의 행이 기록됩니다.
- 로컬 방문은 `.camp-data/visits.sqlite`에, 배포판은 D1에 보관합니다. Google Sheets 장애 중에도 방문 데이터가 저장되며 동기화는 재시도됩니다.
