# Chess Engine Lab — PWA + Render 서버 연결

이 프로젝트는 체스 게임 화면/PWA와 Cloudflare API 프록시를 포함합니다. 체스 AI 탐색은 Render의 `ChessCore` 서버에서만 실행됩니다. 브라우저에는 `ENGINE_API_KEY`를 넣지 않습니다.

## 구성

- `public/index.html` — PWA 메인 화면
- `public/app.js` — 입력, 게임 흐름, Render 분석 요청
- `public/chess-core.js` — 체스 규칙/합법수/FEN 처리만 담당하는 경량 코드 (AI 탐색 없음)
- `public/styles.css` — 모바일/iPad 대응 UI
- `public/manifest.webmanifest` — PWA 설치 정보
- `public/sw.js` — 앱 셸 캐시 및 오프라인 화면
- `public/icons/` — PWA 아이콘
- `worker.js` — `/api/analyze`와 `/api/health`를 Render로 전달하는 비밀키 프록시
- `wrangler.toml` — Cloudflare Workers 설정

## 사전 조건

1. Render 체스 엔진 서비스가 동작해야 합니다. 현재 기본 주소는 `https://chess-engine-pqfb.onrender.com`입니다.
2. Render 서비스의 Environment에 `ENGINE_API_KEY`가 설정되어 있어야 합니다.
3. Cloudflare에 배포할 때도 **같은 값**을 Worker Secret `ENGINE_API_KEY`로 등록합니다. 이 비밀은 GitHub에 올리거나 HTML/JS에 입력하지 않습니다.

## iPad에서 GitHub에 올리기

1. GitHub에서 새 저장소를 만듭니다. 이름 예시: `chess-engine-pwa`.
2. 이 ZIP의 압축을 풉니다.
3. 저장소 최상위에 `worker.js`, `wrangler.toml`, `package.json`, `README_KO.md`, `public` 폴더, `tests` 폴더가 보이도록 내부 항목을 업로드합니다. ZIP 파일 자체를 저장소에 올리는 것이 아닙니다.
4. GitHub에서 Commit changes를 누릅니다.

> Render용 `chess-engine-server` 저장소와 PWA용 `chess-engine-pwa` 저장소는 분리합니다. 이 PWA 저장소를 Render 서비스에 연결하지 마세요.

## Cloudflare 배포

1. Cloudflare Dashboard → **Workers & Pages** → **Create application**을 선택합니다.
2. GitHub 연결 후 방금 만든 `chess-engine-pwa` 저장소를 선택합니다.
3. Worker 이름을 `chess-engine-pwa`로 설정합니다. `wrangler.toml`의 `name`과 같아야 합니다.
4. Workers Builds 설정에서 Deploy command를 `npx wrangler deploy`로 둡니다. 별도 빌드가 없으므로 Build command는 비워 둡니다.
5. 첫 배포가 끝나면 해당 Worker → **Settings → Variables and Secrets**에서 다음을 추가합니다.
   - Type: **Secret**
   - Name: `ENGINE_API_KEY`
   - Value: Render 서비스에 이미 등록한 `ENGINE_API_KEY`와 똑같은 값
6. 저장한 뒤 Worker를 다시 배포합니다. `RENDER_ENGINE_URL`은 `wrangler.toml`에 기본 주소가 설정되어 있습니다.

Workers Builds는 Git 저장소의 커밋을 감지해 자동 배포할 수 있고, 기본 배포 명령은 `npx wrangler deploy`입니다. 공식 안내: https://developers.cloudflare.com/workers/ci-cd/builds/configuration/

## 연결 확인

배포된 주소가 `https://chess-engine-pwa.<계정>.workers.dev`라면 다음을 Safari에서 엽니다.

- `https://chess-engine-pwa.<계정>.workers.dev/api/health`

응답 안 `upstream.ok`가 `true`면 프록시와 Render가 연결된 것입니다. 그다음 Worker 기본 주소를 열어 게임을 테스트합니다.

## iPad 홈 화면 설치

Safari에서 배포된 Worker 주소를 연 다음 공유 버튼 → **홈 화면에 추가** → 추가를 누릅니다. iOS 버전에 따라 메뉴 표시는 조금 다를 수 있습니다.

## 사용 방법

- 새 게임에서 백/흑 선택 및 엔진 레벨을 설정합니다.
- 체스판에서 내 말을 누른 뒤 표시된 칸을 누르면 이동합니다.
- 엔진은 Render 서버에 FEN을 보내 응답받은 최선의 수를 둡니다.
- `최선의 수 힌트`와 `현재 포지션 분석`은 엔진 수를 실행하지 않고 후보만 표시합니다.
- 기기에서는 체스 규칙, 합법수, 기보, 보드 렌더링만 처리하고 AI 탐색은 하지 않습니다.

## 무료 서버 주의

Render 무료 인스턴스는 일정 시간 요청이 없으면 절전 상태가 됩니다. 깨어나는 동안 첫 분석 요청이 늦어지거나 시간 초과될 수 있으므로 잠시 후 다시 시도하세요. 오프라인 캐시는 화면 파일만 보존합니다. 실제 AI 분석에는 인터넷과 Render 서버가 필요합니다.

프록시에는 IP별 간단한 메모리 기반 요청 제한이 있지만 전역 분산형 제한은 아닙니다. 이 프로젝트는 개인/소규모 테스트용이며 공개 서비스 운영용 인증/남용 방지 체계는 별도 보강이 필요합니다.

## 테스트

Node.js 20 이상에서 프로젝트 루트에서 실행:

```bash
npm test
```

체스 규칙은 시작 포지션 perft 20 / 400 / 8902 / 197281, FEN 왕복, 캐슬링, 앙파상, 프로모션, 체크메이트를 확인합니다. Worker 프록시 테스트는 키 전달과 정적 파일 fallback을 확인합니다. 실제 Render 배포 후에는 위 `/api/health`도 직접 확인해야 합니다.
