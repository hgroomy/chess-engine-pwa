# 체스 스튜디오 (Chess Studio) v5.1 — PWA

입문(Elo 400)부터 **Stockfish 최강(약 3500)** 까지 12단계 AI와 두고, 내 수를 코치가 평가하고, 게임을 리뷰하는 체스 앱입니다.
한 기기에서 둘이 두는 **2인 대국**, 온라인 **빠른 매칭**(레이팅)과 **친구 방**(코드·링크로 초대, 관전, 재대결)도 됩니다.
iPad·iPhone·안드로이드·PC 브라우저에서 동작하고 홈 화면에 앱처럼 설치할 수 있습니다.

> **기기에서는 체스 엔진을 전혀 돌리지 않습니다.** AI 수, 힌트, 코치 평가, 게임 리뷰, 분석은 모두
> 서버(Supabase Edge Function `chess-engine`, Stockfish 19)에서 계산합니다. 그래서 오래 두어도 기기가 뜨거워지지 않습니다.
> 온라인 대국도 서버(`chess-online` 함수 + 데이터베이스)가 수와 시계를 검사합니다.
> 서버 코드는 [chess-engine-server](https://github.com/hgroomy/chess-engine-server) 저장소에 있습니다.

## 기능

| 탭 | 내용 |
|---|---|
| ♞ 대국 | 12단계 AI(아래 표), 백/흑/무작위, 시간 제한(3+2 · 5+0 · 10+0 · 15+10 · 30+0), 무르기, 힌트, 무승부 제안, 기권, 오프닝 이름 표시(140개), 평가 막대 |
| 👥 2인 대국 | 한 기기에서 둘이 번갈아 두기 (서버 없이도 가능). 화면 방향: 고정 · 차례마다 회전 · 마주 보기(탁자에 놓고 마주 앉을 때 반대편 기물과 정보가 상대 쪽을 향함), 무르기, 무승부, 기권, 시계 |
| 🌐 온라인 | **빠른 매칭**: 같은 시간 제한을 고른 사람과 자동 연결, 레이팅(시작 1200, Elo) · **친구 방**: 6자리 코드나 링크로 초대, 시간 제한 없음도 가능, 색 선택, 관전 링크, 무승부 제안, 기권, 재대결(색 바꿈). 첫 수 30초 제한, 연결 끊김 표시와 승리 청구, 끝난 대국은 기록·리뷰에 저장 |
| 🎓 코치 | 내가 둔 수마다 정석 · 최선 · 훌륭함 · 좋음 · 부정확 · 실수 · 블런더로 평가해 **판 위 기물 옆에 아이콘**으로 보여 주고, **해설**로 이유를 설명 (예: "상대가 Nc7+로 체크하면서 룩을 노립니다 (포크). 결국 룩을 잃게 됩니다."), AI의 수도 설명 |
| 🔍 분석 | 게임 리뷰(양쪽 정확도, 수 분류, 평가 그래프, 실수로 바로 이동, 수마다 해설), **패배 원인**(승부를 가른 수, 그 수 이후 예상 전개를 한 수씩 해설과 함께 판 위에서 재생, 더 좋은 수와 그 전개), 서버 Stockfish 3개 후보 라인, FEN·PGN 불러오기/내보내기, "이 포지션에서 대국" |
| 🧩 퍼즐 | 1·2·3수 메이트와 전술 20문제 (모두 Stockfish로 정답 검증, 인터넷 없이 풀 수 있음) |
| 📘 배우기 | 기초 규칙, 오프닝, 체크메이트 패턴, 전술, 엔드게임, 전략 — 보드에서 수순을 한 수씩 재생 |
| 📊 기록 | 전적(단계별 승/무/패), 지난 대국 리뷰, PGN 공유 |

### AI 단계

| 단계 | 이름 | Elo | 방식 |
|---|---|---|---|
| L1 | 입문 | 400 | 얕은 탐색 + 사람 같은 실수 (기물을 자주 놓침) |
| L2 | 초보 | 700 | 〃 |
| L3 | 초급 | 1000 | 〃 (간단한 전술은 봄) |
| L4–L11 | 중급 ~ 슈퍼 GM | 1350 · 1600 · 1800 · 2000 · 2200 · 2400 · 2700 · 3000 | Stockfish 공식 강도 제한(UCI_Elo) |
| L12 | Stockfish 최강 | ≈ 3500 | 최대 강도 |

L1–L3은 엔진끼리 대국시켜 간격을 맞췄습니다(L1→L2 약 +400, L2→L3 약 +330, L3→L4 약 +210).

## 설치 (GitHub Pages, 무료)

1. 이 저장소의 **Settings → Pages** 로 갑니다.
2. **Build and deployment → Source: Deploy from a branch**, **Branch: `main` / `(root)`** 를 고르고 **Save**.
3. 1~2분 뒤 `https://hgroomy.github.io/chess-engine-pwa/` 에서 열립니다.
4. iPad/iPhone Safari에서 열고 **공유 → 홈 화면에 추가** 하면 앱처럼 실행됩니다.

처음 실행하면 위쪽에 **서버 연결됨** 이 표시됩니다. 서버 주소를 바꾸려면 ⚙︎ 설정에서 입력하고 **연결 테스트** · **온라인 연결 테스트** 를 누르세요.
- 엔진 서버: `https://yinpwinhrdfrtidpxqlb.supabase.co/functions/v1/chess-engine` (API 키 필요 없음)
- 온라인 서버: `https://yinpwinhrdfrtidpxqlb.supabase.co/functions/v1/chess-online?forceFunctionRegion=ap-southeast-2` (데이터베이스와 같은 지역에서 실행)

온라인에서는 가입 없이 기기마다 게스트 아이디가 만들어집니다(이름은 로비에서 바꿀 수 있음). 같은 기기·같은 브라우저에서 계속 같은 레이팅이 이어집니다.

### Cloudflare로 올리기 (선택)

- **Workers & Pages → Create → Import a repository** 에서 이 저장소를 고르면 `wrangler.toml` 설정대로 정적 사이트로 배포됩니다.
- 또는 사이트 파일을 zip으로 묶어 **Workers & Pages → Create → Upload assets** 로 끌어다 놓아도 됩니다.

## 파일 구성

```
index.html             앱 화면
manifest.webmanifest   설치 정보 (이름, 아이콘)
sw.js                  오프라인 캐시 (엔진 서버 요청은 캐시하지 않음)
css/app.css            디자인 (라이트/다크, iPad 가로 화면은 왼쪽 메뉴)
js/chess-rules.js      체스 규칙 (합법수, 체크메이트, 3회 반복, 50수, 기물 부족, SAN, FEN, PGN)
js/board.js            체스판 (탭·드래그 이동, 애니메이션, 화살표, 승급 선택)
js/engine-client.js    서버 엔진 API 클라이언트 (재시도, 서버가 바쁠 때 다시 요청, 오류 메시지)
js/app.js              설정, 화면 전환, 대국·코치·시계, 2인 대국
js/online.js           온라인 로비, 빠른 매칭, 친구 방, 온라인 대국 화면 (chess-online 서버와 통신)
js/analysis.js         분석판과 게임 리뷰, 패배 원인과 예상 전개
js/commentary.js       해설 (서버가 보낸 엔진 라인을 규칙 라이브러리로 재생해 수가 좋고 나쁜 이유를 설명)
js/extras.js           퍼즐, 배우기, 기록, 설정 화면
js/openings.js         오프닝 이름 140개
js/knowledge.js        배우기 콘텐츠
js/puzzles.js          퍼즐 (chess-engine-server의 tools/make-puzzles.js가 Stockfish로 검증해 생성)
js/util.js             공통 도구 (평가 → 승률·정확도 계산, 효과음, 시트)
js/pieces.js           기물 이미지 (SVG)
icons/                 앱 아이콘
tests/                 규칙·콘텐츠·엔진 클라이언트·해설 테스트, 브라우저 E2E 테스트 (e2e.js: AI·분석·퍼즐, e2e-modes.js: 2인·온라인)
tools/build-pwa.js     서비스워커 버전 갱신 + 배포용 zip
```

## 개발

```sh
npm test               # 규칙 50개 + 콘텐츠(FEN·수순·퍼즐·오프닝) 683개 + 엔진 클라이언트 11개 + 해설·패배 원인 66개 검사
npm run build          # 파일을 고친 뒤 실행: sw.js 캐시 버전을 갱신 (설치된 앱에 "업데이트" 알림이 뜸)
npm run zip            # dist/chess-studio-pwa.zip (Cloudflare 업로드용)
npm run e2e            # Playwright 브라우저 테스트 (서버 주소: --engine=... --online=...)
npm run e2e:modes      # 2인 대국 + 온라인(친구 방·매칭·관전·재대결) 브라우저 테스트 (--online=...)
```

`npm run build` 를 하지 않고 GitHub에서 파일을 직접 고쳐도, 앱은 다음 실행 때 새 파일을 받아 옵니다.

## 정확도 계산

- 승률: Lichess 모델 `50 + 50 × (2 / (1 + e^(−0.00368208 × cp)) − 1)`
- 수 정확도: `103.1668 × e^(−0.04354 × 승률 손실) − 3.1669`
- 분류(승률 손실): 2 미만 훌륭함 · 5 미만 좋음 · 10 미만 부정확 · 20 미만 실수 · 그 이상 블런더
