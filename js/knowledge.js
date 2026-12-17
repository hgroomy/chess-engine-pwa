/*
 * knowledge.js — learning content (Korean). Every FEN and move line is checked by
 * tests/content.test.js. "play" is a SAN line played from "fen" (or the start position).
 */
(function (root) {
  'use strict';
  const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

  const KNOWLEDGE = {
    principles: [
      '중앙(d4·d5·e4·e5)을 폰과 기물로 먼저 차지하세요.',
      '초반에는 나이트와 비숍을 빠르게 꺼내고, 같은 기물을 여러 번 움직이지 마세요.',
      '10수 안쪽에 캐슬링해서 킹을 안전하게 하고 룩끼리 연결하세요.',
      '퀸을 너무 일찍 꺼내면 상대 기물에 쫓기며 시간을 잃습니다.',
      '수를 두기 전에 항상 상대의 마지막 수가 무엇을 노리는지 먼저 확인하세요.',
      '체크·잡기·위협(Checks, Captures, Threats) 순서로 후보 수를 찾는 습관을 들이세요.',
      '앞서 있을 때는 기물을 교환해 단순하게, 뒤져 있을 때는 복잡하게 만드세요.',
      '엔드게임에서는 킹도 공격 기물입니다. 중앙으로 적극적으로 나오세요.',
    ],
    categories: [
      { id: 'rules', label: '기초 규칙' },
      { id: 'opening', label: '오프닝' },
      { id: 'mate', label: '체크메이트 패턴' },
      { id: 'tactics', label: '전술' },
      { id: 'endgame', label: '엔드게임' },
      { id: 'strategy', label: '전략' },
    ],
    items: [
      // ---------------------------------------------------------------- rules
      { cat: 'rules', tag: '기물', title: '킹 (King)', fen: '8/8/8/8/4K3/8/8/k7 w - - 0 1', highlight: ['d3', 'e3', 'f3', 'd4', 'f4', 'd5', 'e5', 'f5'],
        desc: '킹은 모든 방향으로 한 칸씩 움직입니다. 공격받는 칸(체크가 되는 칸)으로는 갈 수 없고, 킹을 잃지 않는 것이 체스의 전부입니다.' },
      { cat: 'rules', tag: '기물 · 9점', title: '퀸 (Queen)', fen: 'k7/8/8/8/3Q4/8/8/7K w - - 0 1', arrows: [['d4', 'd8'], ['d4', 'h8'], ['d4', 'h4'], ['d4', 'g1'], ['d4', 'd1'], ['d4', 'a1'], ['d4', 'a4'], ['d4', 'a7']],
        desc: '퀸은 가로·세로·대각선으로 막히지 않는 한 몇 칸이든 움직이는 가장 강한 기물입니다(약 9점).' },
      { cat: 'rules', tag: '기물 · 5점', title: '룩 (Rook)', fen: '7k/8/8/8/3R4/8/8/K7 w - - 0 1', arrows: [['d4', 'd8'], ['d4', 'd1'], ['d4', 'a4'], ['d4', 'h4']],
        desc: '룩은 가로와 세로로 몇 칸이든 움직입니다(약 5점). 열린 파일과 7랭크에서 특히 강합니다.' },
      { cat: 'rules', tag: '기물 · 3점', title: '비숍 (Bishop)', fen: '8/7k/8/8/3B4/8/8/K7 w - - 0 1', arrows: [['d4', 'h8'], ['d4', 'b2'], ['d4', 'a7'], ['d4', 'g1']],
        desc: '비숍은 대각선으로만 움직이므로 처음 놓인 칸의 색을 끝까지 벗어나지 못합니다(약 3점). 두 비숍이 함께 있으면 강합니다.' },
      { cat: 'rules', tag: '기물 · 3점', title: '나이트 (Knight)', fen: '7k/8/8/8/3N4/8/8/K7 w - - 0 1', highlight: ['c2', 'e2', 'b3', 'f3', 'b5', 'f5', 'c6', 'e6'],
        desc: '나이트는 "L"자(두 칸 + 옆으로 한 칸)로 움직이며 다른 기물을 뛰어넘을 수 있는 유일한 기물입니다(약 3점).' },
      { cat: 'rules', tag: '기물 · 1점', title: '폰 (Pawn)', fen: '4k3/8/8/3p4/4P3/8/2P5/4K3 w - - 0 1', arrows: [['c2', 'c4'], ['e4', 'd5']],
        desc: '폰은 앞으로 한 칸 전진하고(처음 위치에서는 두 칸도 가능), 잡을 때는 대각선 앞으로 잡습니다. 뒤로는 갈 수 없습니다.' },
      { cat: 'rules', tag: '특수 규칙', title: '캐슬링 (Castling)', fen: 'r3k2r/pppppppp/8/8/8/8/PPPPPPPP/R3K2R w KQkq - 0 1', play: 'O-O O-O-O',
        desc: '킹이 룩 쪽으로 두 칸 가고 룩이 킹을 넘어 옆에 서는 수입니다. 킹과 해당 룩이 한 번도 움직이지 않았고, 사이 칸이 비어 있으며, 킹이 체크 중이 아니고 지나가는 칸·도착 칸이 공격받지 않아야 합니다.' },
      { cat: 'rules', tag: '특수 규칙', title: '앙파상 (En passant)', fen: '4k3/3p4/8/4P3/8/8/8/4K3 b - - 0 1', play: 'd5 exd6',
        desc: '상대 폰이 처음 위치에서 두 칸 전진해 내 폰 바로 옆에 섰다면, 바로 다음 수에 한 칸 전진한 것처럼 대각선으로 잡을 수 있습니다. 그 즉시가 아니면 권리가 사라집니다.' },
      { cat: 'rules', tag: '특수 규칙', title: '프로모션 (승급)', fen: '8/4P3/8/8/8/8/k7/4K3 w - - 0 1', play: 'e8=Q',
        desc: '폰이 마지막 랭크에 도착하면 퀸·룩·비숍·나이트 중 하나로 바뀝니다. 대부분 퀸을 고르지만 드물게 나이트 승급이 정답일 때도 있습니다.' },
      { cat: 'rules', tag: '승패', title: '체크와 체크메이트', fen: '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1', play: 'Rd8#',
        desc: '킹이 공격받는 상태가 체크입니다. 체크를 피할 방법(피하기·막기·잡기)이 하나도 없으면 체크메이트로 게임이 끝납니다.' },
      { cat: 'rules', tag: '무승부', title: '스테일메이트', fen: '7k/5Q2/6K1/8/8/8/8/8 b - - 0 1', highlight: ['h8'],
        desc: '차례인 쪽이 체크는 아니지만 둘 수 있는 수가 하나도 없으면 스테일메이트로 무승부입니다. 이기고 있을 때 가장 조심해야 할 함정입니다.' },
      { cat: 'rules', tag: '무승부', title: '그 밖의 무승부', fen: '8/8/4k3/8/8/3NK3/8/8 w - - 0 1',
        desc: '같은 포지션이 세 번 나오면(3회 동형반복), 50수 동안 폰 이동이나 잡기가 없으면(50수 규칙), 서로 메이트할 기물이 부족하면(킹+나이트 대 킹 등) 무승부입니다. 합의로도 비길 수 있습니다.' },

      // ---------------------------------------------------------------- openings
      { cat: 'opening', tag: '1.e4 e5', title: '이탈리안 게임', play: 'e4 e5 Nf3 Nc6 Bc4 Bc5',
        desc: '비숍이 약한 f7을 노리며 빠르게 전개하고 캐슬링하는 가장 고전적인 오프닝입니다. 입문자가 원칙을 익히기에 가장 좋습니다.' },
      { cat: 'opening', tag: '1.e4 e5', title: '루이 로페즈 (스패니시)', play: 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7',
        desc: 'e5를 지키는 c6 나이트를 압박하는 오프닝으로, 수백 년간 최정상급에서 쓰여 온 깊은 전략의 보고입니다.' },
      { cat: 'opening', tag: '1.e4 c5', title: '시실리안 디펜스 (나이도르프)', play: 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6',
        desc: '흑이 c폰으로 d4를 견제해 불균형한 포지션을 만드는 가장 인기 있는 응수입니다. 양쪽 모두 이기기 위해 싸우는 날카로운 오프닝입니다.' },
      { cat: 'opening', tag: '1.e4 e6', title: '프렌치 디펜스', play: 'e4 e6 d4 d5 Nc3 Nf6',
        desc: '…e6–d5로 단단한 폰 사슬을 만들고 반격을 노리는 수비입니다. c8 비숍이 답답해지기 쉬운 점을 기억하세요.' },
      { cat: 'opening', tag: '1.e4 c6', title: '카로-칸 디펜스', play: 'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5',
        desc: '프렌치와 비슷하지만 c8 비숍을 먼저 꺼낼 수 있는 견고한 수비입니다. 구조가 튼튼해 실수가 적습니다.' },
      { cat: 'opening', tag: '1.e4 d5', title: '스칸디나비안 디펜스', play: 'e4 d5 exd5 Qxd5 Nc3 Qa5',
        desc: '첫 수부터 중앙을 맞받아치는 단순한 오프닝입니다. 퀸이 일찍 나오지만 a5에서 안전하게 자리 잡습니다.' },
      { cat: 'opening', tag: '1.d4 d5', title: '퀸스 갬빗 거절', play: 'd4 d5 c4 e6 Nc3 Nf6 Bg5 Be7',
        desc: 'c4로 흑의 중앙 폰을 흔드는 퀸스 갬빗에 …e6로 중앙을 지키는 정통 수비입니다.' },
      { cat: 'opening', tag: '시스템', title: '런던 시스템', play: 'd4 d5 Bf4 Nf6 e3 e6 Nf3 c5 c3',
        desc: '상대가 무엇을 두든 Bf4·e3·c3·Nf3·Bd3의 같은 배치를 만드는 시스템 오프닝입니다. 외울 것이 적어 실전에서 인기가 많습니다.' },
      { cat: 'opening', tag: '1.d4 Nf6', title: '킹스 인디언 디펜스', play: 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O',
        desc: '백에게 중앙을 내준 뒤 피앙케토 비숍과 …e5·…f5로 반격하는 공격적인 수비입니다.' },
      { cat: 'opening', tag: '1.c4', title: '잉글리시 오프닝', play: 'c4 e5 Nc3 Nf6 g3 d5',
        desc: '측면에서 d5를 통제하는 유연한 오프닝입니다. 역 시실리안처럼 운영하는 경우가 많습니다.' },

      // ---------------------------------------------------------------- mate patterns
      { cat: 'mate', tag: '실전 빈출', title: '백랭크 메이트', fen: '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1', play: 'Rd8#',
        desc: '자기 폰 때문에 마지막 랭크에 갇힌 킹을 룩이나 퀸이 끝내는 패턴입니다. 예방하려면 폰 하나(h6/h3 등)로 "숨구멍"을 만들어 두세요.' },
      { cat: 'mate', tag: '나이트', title: '스머더드 메이트', fen: '6rk/6pp/8/6N1/8/8/8/6K1 w - - 0 1', play: 'Nf7#',
        desc: '자기 기물에 둘러싸여 움직일 수 없는 킹을 나이트 혼자 메이트시키는 패턴입니다.' },
      { cat: 'mate', tag: '룩 + 나이트', title: '아라비안 메이트', fen: '7k/1R6/5N2/8/8/8/8/7K w - - 0 1', play: 'Rh7#',
        desc: '나이트가 룩을 지키며 퇴로를 막고, 룩이 코너의 킹 바로 옆에서 메이트합니다.' },
      { cat: 'mate', tag: '룩 + 나이트', title: '아나스타시아 메이트', fen: '8/4N1pk/8/8/8/8/8/K3R3 w - - 0 1', play: 'Rh1#',
        desc: 'e7 나이트가 g6·g8을 막고 룩이 h파일로 들어와 메이트합니다.' },
      { cat: 'mate', tag: '두 룩', title: '사다리 메이트', fen: '4k3/8/8/8/8/8/R7/1R4K1 w - - 0 1', play: 'Rb7 Kf8 Ra8#',
        desc: '두 룩이 번갈아 한 줄씩 막으며 킹을 가장자리로 밀어내는 기본 메이트입니다.' },
      { cat: 'mate', tag: '퀸 + 킹', title: '퀸과 킹의 메이트', fen: '7k/8/6K1/8/8/8/8/1Q6 w - - 0 1', play: 'Qb8#',
        desc: '킹이 7랭크를 막고 퀸이 마지막 랭크를 끝냅니다. 퀸만으로 몰다가 스테일메이트를 내지 않도록 주의하세요.' },
      { cat: 'mate', tag: '2수 메이트', title: '바보의 메이트', play: 'f3 e5 g4 Qh4#',
        desc: '백이 f·g폰을 성급하게 움직여 e1–h4 대각선을 연 결과 단 2수 만에 끝나는 가장 짧은 메이트입니다.' },
      { cat: 'mate', tag: '4수 메이트', title: '스콜라 메이트', play: 'e4 e5 Bc4 Nc6 Qh5 Nf6 Qxf7#',
        desc: '퀸과 비숍이 f7을 함께 노리는 함정입니다. 흑은 …g6나 …Qe7, …Qf6로 쉽게 막을 수 있습니다.' },
      { cat: 'mate', tag: '함정', title: '레갈 메이트', play: 'e4 e5 Nf3 d6 Bc4 Bg4 Nc3 g6 Nxe5 Bxd1 Bxf7+ Ke7 Nd5#',
        desc: '퀸을 미끼로 내주고 마이너 피스 셋으로 메이트하는 고전 함정입니다. 핀을 믿고 함부로 잡으면 안 된다는 교훈을 줍니다.' },

      // ---------------------------------------------------------------- tactics
      { cat: 'tactics', tag: '이중 공격', title: '포크 (Fork)', fen: 'r3k3/pp3ppp/8/1N6/8/8/PPP2PPP/4K3 w - - 0 1', play: 'Nc7+ Kd7 Nxa8',
        desc: '한 기물로 두 개 이상의 목표를 동시에 공격하는 전술입니다. 나이트 포크가 가장 흔합니다.' },
      { cat: 'tactics', tag: '고정', title: '핀 (Pin)', fen: '4k3/pp3ppp/8/4q3/8/2N5/PP3PPP/R4K2 w - - 0 1', play: 'Re1',
        desc: '앞의 기물이 움직이면 뒤의 더 중요한 기물(킹이면 절대 핀)이 공격받도록 묶는 전술입니다. 핀에 걸린 퀸은 결국 잡힙니다.' },
      { cat: 'tactics', tag: '관통', title: '스큐어 (Skewer)', fen: '7R/8/3k4/8/8/8/3q4/7K w - - 0 1', play: 'Rd8+ Kc5 Rxd2',
        desc: '핀과 반대로, 값비싼 기물(킹)을 먼저 공격해 비키게 한 뒤 뒤에 있던 기물을 잡습니다.' },
      { cat: 'tactics', tag: '숨은 공격', title: '디스커버드 어택', fen: '3q2k1/5ppp/8/8/8/3B4/5PPP/3R2K1 w - - 0 1', play: 'Bxh7+ Kxh7 Rxd8',
        desc: '앞 기물이 비키면서 뒤 기물의 공격선이 열립니다. 비키는 기물이 체크까지 하면 상대는 두 위협을 동시에 막을 수 없습니다.' },
      { cat: 'tactics', tag: '수비수 유인', title: '디플렉션', fen: '3r2k1/5ppp/8/8/4Q3/8/5PPP/4R1K1 w - - 0 1', play: 'Qe8+ Rxe8 Rxe8#',
        desc: '중요한 칸을 지키는 수비수를 희생으로 끌어내 방어를 무너뜨리는 전술입니다.' },
      { cat: 'tactics', tag: '더블 체크', title: '더블 체크와 희생', fen: '5rk1/5Npp/8/8/2Q5/8/8/6K1 w - - 0 1', play: 'Nh6+ Kh8 Qg8+ Rxg8 Nf7#',
        desc: '두 기물이 동시에 체크하면 킹이 움직이는 수밖에 없습니다. 이어지는 퀸 희생과 스머더드 메이트는 고전적인 조합입니다.' },
      { cat: 'tactics', tag: '폰 전술', title: '폰 포크', fen: 'r4rk1/ppp1qppp/2n1b3/8/3PP3/8/1PP1BPP1/RN1Q1RK1 w - - 0 1', play: 'd5',
        desc: '가장 값싼 폰으로 두 기물을 동시에 공격하면 하나는 반드시 잃게 됩니다.' },

      // ---------------------------------------------------------------- endgames
      { cat: 'endgame', tag: '폰 엔드게임', title: '오포지션', fen: '4k3/8/4K3/4P3/8/8/8/8 w - - 0 1', play: 'Kd6 Kd8 e6 Ke8 e7 Kf7 Kd7',
        desc: '킹끼리 한 칸을 사이에 두고 마주 볼 때 차례가 아닌 쪽이 오포지션을 가집니다. 공격하는 킹이 폰보다 앞서 나가야 폰을 퀸으로 만들 수 있습니다.' },
      { cat: 'endgame', tag: '폰 엔드게임', title: '정사각형 규칙', fen: '8/8/8/8/2P3k1/8/8/7K b - - 0 1', play: 'Kf5 c5 Ke6 c6 Kd6 c7 Kxc7',
        desc: '폰에서 승급 칸까지를 한 변으로 하는 정사각형 안에 상대 킹이 (차례를 고려해) 들어갈 수 있으면 폰을 따라잡습니다.' },
      { cat: 'endgame', tag: '필수 메이트', title: '킹 + 퀸 대 킹', fen: '8/8/8/4k3/8/8/8/1Q2K3 w - - 0 1',
        desc: '퀸을 상대 킹과 나이트 점프 거리에 두며 상자를 좁히고, 킹을 가까이 가져온 뒤 메이트합니다. 상대 킹에게 항상 둘 수 있는 칸을 남겨 스테일메이트를 피하세요.' },
      { cat: 'endgame', tag: '필수 메이트', title: '킹 + 룩 대 킹', fen: '8/8/8/4k3/8/8/8/R3K3 w - - 0 1',
        desc: '룩으로 킹이 움직일 영역을 한 줄씩 잘라내고, 두 킹이 마주 볼 때 룩으로 체크해 가장자리로 몰아 메이트합니다.' },
      { cat: 'endgame', tag: '룩 엔드게임', title: '루세나 포지션', fen: '1K6/1P1k4/8/8/8/8/r7/5R2 w - - 0 1',
        desc: '폰이 7랭크에 있고 내 킹이 그 앞에 있다면 룩으로 "다리 놓기"(Rf4 → Rb4)를 해서 체크를 막고 이깁니다.' },
      { cat: 'endgame', tag: '룩 엔드게임', title: '필리도르 포지션', fen: '3k4/8/r7/3KP3/8/8/8/7R b - - 0 1',
        desc: '수비 측은 룩을 3랭크(흑 기준 6랭크)에 두어 킹의 전진을 막다가, 폰이 전진하면 뒤에서 체크해 무승부를 만듭니다.' },
      { cat: 'endgame', tag: '승급', title: '폰 승급 경주', fen: '8/4P3/8/8/8/8/k7/4K3 w - - 0 1', play: 'e8=Q',
        desc: '엔드게임에서는 패스 폰이 곧 퀸입니다. 상대 킹이 따라오지 못하는 폰은 바로 밀어 올리세요.' },

      // ---------------------------------------------------------------- strategy
      { cat: 'strategy', tag: '중앙', title: '중앙 장악과 전개', play: 'e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Nf6 Nxc6 bxc6',
        desc: '중앙 폰과 기물이 넓은 공간을 확보하면 기물의 활동성이 커집니다. 스카치 게임처럼 일찍 d4로 중앙을 여는 계획이 대표적입니다.' },
      { cat: 'strategy', tag: '폰 구조', title: '고립된 퀸 폰 (IQP)', play: 'd4 d5 c4 e6 Nc3 c5 cxd5 exd5 Nf3 Nc6 g3 Nf6 Bg2 Be7 O-O O-O dxc5 Bxc5',
        desc: '이웃 파일에 폰이 없는 d폰은 공격의 발판이 되지만 엔드게임에서는 약점이 됩니다. 가진 쪽은 공격을, 상대는 교환과 봉쇄를 노립니다.' },
      { cat: 'strategy', tag: '비숍', title: '좋은 비숍과 나쁜 비숍', play: 'e4 e6 d4 d5 e5 c5 c3 Nc6 Nf3',
        desc: '자기 폰들이 같은 색 칸에 놓여 갇힌 비숍이 "나쁜 비숍"입니다. 프렌치 디펜스의 c8 비숍이 대표적이라 …b6–…Ba6 등으로 교환하거나 활성화합니다.' },
      { cat: 'strategy', tag: '룩', title: '열린 파일과 7랭크', fen: '2r3k1/pp3ppp/8/8/8/8/PP3PPP/2R3K1 w - - 0 1', arrows: [['c1', 'c7']],
        desc: '폰이 없는 열린 파일을 먼저 차지한 룩은 7랭크로 침투해 상대 폰을 공격합니다. 룩 두 개가 7랭크에 서면 결정적입니다.' },
      { cat: 'strategy', tag: '킹 안전', title: '킹 안전과 공격', fen: 'r1bq1rk1/ppp2ppp/2np1n2/2b1p3/2B1P3/2NP1N2/PPP2PPP/R1BQ1RK1 w - - 0 7',
        desc: '캐슬링한 킹 앞의 폰은 가능한 움직이지 마세요. 상대가 같은 쪽으로 캐슬링했다면 기물로, 반대쪽이라면 폰 스톰으로 공격하는 것이 원칙입니다.' },
    ],
  };
  KNOWLEDGE.START = START;

  if (typeof module === 'object' && module.exports) module.exports = KNOWLEDGE;
  root.CHESS_KNOWLEDGE = KNOWLEDGE;
})(typeof globalThis !== 'undefined' ? globalThis : this);
