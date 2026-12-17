/*
 * openings.js — opening names (ECO, Korean, English) matched by position, so
 * transpositions are recognised. Lines are SAN from the standard start position.
 */
(function (root) {
  'use strict';

  const LIST = [
    ['A00', '폴란드 오프닝', 'Polish Opening', 'b4'],
    ['A00', '그롭 공격', 'Grob Attack', 'g4'],
    ['A00', '반 트 크루이스 오프닝', "Van 't Kruijs Opening", 'e3'],
    ['A00', '앤더슨 오프닝', 'Anderssen Opening', 'a3'],
    ['A00', '던스트 오프닝', 'Dunst Opening', 'Nc3'],
    ['A00', '벤코 오프닝 (킹사이드 피앙케토)', "Benko's Opening", 'g3'],
    ['A01', '님조-라르센 공격', 'Nimzo-Larsen Attack', 'b3'],
    ['A02', '버드 오프닝', "Bird's Opening", 'f4'],
    ['A02', '버드 오프닝: 프롬 갬빗', "Bird's Opening: From's Gambit", 'f4 e5'],
    ['A04', '레티 오프닝', 'Réti Opening', 'Nf3'],
    ['A06', '레티 오프닝', 'Réti Opening', 'Nf3 d5'],
    ['A07', '킹스 인디언 어택', "King's Indian Attack", 'Nf3 d5 g3'],
    ['A09', '레티 오프닝: 메인 라인', 'Réti Opening', 'Nf3 d5 c4'],
    ['A10', '잉글리시 오프닝', 'English Opening', 'c4'],
    ['A20', '잉글리시 오프닝: 킹스 잉글리시', "English Opening: King's English", 'c4 e5'],
    ['A30', '잉글리시 오프닝: 대칭 변화', 'English Opening: Symmetrical', 'c4 c5'],
    ['A40', '퀸스 폰 오프닝', "Queen's Pawn Opening", 'd4'],
    ['A40', '잉글룬드 갬빗', 'Englund Gambit', 'd4 e5'],
    ['A43', '올드 베노니 디펜스', 'Old Benoni Defense', 'd4 c5'],
    ['A45', '인디언 디펜스', 'Indian Defense', 'd4 Nf6'],
    ['A45', '트롬포브스키 공격', 'Trompowsky Attack', 'd4 Nf6 Bg5'],
    ['A45', '런던 시스템', 'London System', 'd4 Nf6 Bf4'],
    ['A50', '인디언 디펜스: 2.c4', 'Indian Defense', 'd4 Nf6 c4'],
    ['A51', '부다페스트 갬빗', 'Budapest Gambit', 'd4 Nf6 c4 e5'],
    ['A56', '베노니 디펜스', 'Benoni Defense', 'd4 Nf6 c4 c5'],
    ['A57', '벤코 갬빗', 'Benko Gambit', 'd4 Nf6 c4 c5 d5 b5'],
    ['A60', '모던 베노니', 'Modern Benoni', 'd4 Nf6 c4 c5 d5 e6'],
    ['A80', '더치 디펜스', 'Dutch Defense', 'd4 f5'],
    ['A86', '더치 디펜스: 레닌그라드 변화', 'Dutch Defense: Leningrad', 'd4 f5 g3 Nf6 Bg2 g6'],
    ['B00', '님조위치 디펜스', 'Nimzowitsch Defense', 'e4 Nc6'],
    ['B00', '오언 디펜스', "Owen's Defense", 'e4 b6'],
    ['B01', '스칸디나비안 디펜스', 'Scandinavian Defense', 'e4 d5'],
    ['B01', '스칸디나비안 디펜스: 메인 라인', 'Scandinavian Defense: Main Line', 'e4 d5 exd5 Qxd5'],
    ['B01', '스칸디나비안 디펜스: 모던 변화', 'Scandinavian Defense: Modern', 'e4 d5 exd5 Nf6'],
    ['B02', '알레힌 디펜스', "Alekhine's Defense", 'e4 Nf6'],
    ['B02', '알레힌 디펜스: 2.e5', "Alekhine's Defense", 'e4 Nf6 e5 Nd5'],
    ['B06', '모던 디펜스', 'Modern Defense', 'e4 g6'],
    ['B06', '모던 디펜스: 메인 라인', 'Modern Defense', 'e4 g6 d4 Bg7'],
    ['B07', '피르츠 디펜스', 'Pirc Defense', 'e4 d6 d4 Nf6'],
    ['B10', '카로-칸 디펜스', 'Caro-Kann Defense', 'e4 c6'],
    ['B12', '카로-칸 디펜스: 어드밴스 변화', 'Caro-Kann Defense: Advance', 'e4 c6 d4 d5 e5'],
    ['B13', '카로-칸 디펜스: 교환 변화', 'Caro-Kann Defense: Exchange', 'e4 c6 d4 d5 exd5 cxd5'],
    ['B18', '카로-칸 디펜스: 클래시컬', 'Caro-Kann Defense: Classical', 'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5'],
    ['B20', '시실리안 디펜스', 'Sicilian Defense', 'e4 c5'],
    ['B21', '시실리안: 스미스-모라 갬빗', 'Sicilian Defense: Smith-Morra Gambit', 'e4 c5 d4 cxd4 c3'],
    ['B22', '시실리안: 알라핀 변화', 'Sicilian Defense: Alapin', 'e4 c5 c3'],
    ['B23', '시실리안: 클로즈드', 'Sicilian Defense: Closed', 'e4 c5 Nc3'],
    ['B23', '시실리안: 그랑프리 공격', 'Sicilian Defense: Grand Prix Attack', 'e4 c5 Nc3 Nc6 f4'],
    ['B30', '시실리안 디펜스: 2...Nc6', 'Sicilian Defense', 'e4 c5 Nf3 Nc6'],
    ['B30', '시실리안: 로솔리모 변화', 'Sicilian Defense: Rossolimo', 'e4 c5 Nf3 Nc6 Bb5'],
    ['B33', '시실리안: 스베시니코프 변화', 'Sicilian Defense: Sveshnikov', 'e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 Nf6 Nc3 e5'],
    ['B34', '시실리안: 가속 드래곤', 'Sicilian Defense: Accelerated Dragon', 'e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 g6'],
    ['B40', '시실리안 디펜스: 2...e6', 'Sicilian Defense: French Variation', 'e4 c5 Nf3 e6'],
    ['B41', '시실리안: 칸 변화', 'Sicilian Defense: Kan', 'e4 c5 Nf3 e6 d4 cxd4 Nxd4 a6'],
    ['B44', '시실리안: 타이마노프 변화', 'Sicilian Defense: Taimanov', 'e4 c5 Nf3 e6 d4 cxd4 Nxd4 Nc6'],
    ['B50', '시실리안 디펜스: 2...d6', 'Sicilian Defense', 'e4 c5 Nf3 d6'],
    ['B51', '시실리안: 모스크바 변화', 'Sicilian Defense: Moscow', 'e4 c5 Nf3 d6 Bb5+'],
    ['B54', '오픈 시실리안', 'Sicilian Defense: Open', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4'],
    ['B56', '시실리안: 클래시컬 변화', 'Sicilian Defense: Classical', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 Nc6'],
    ['B70', '시실리안: 드래곤 변화', 'Sicilian Defense: Dragon', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6'],
    ['B80', '시실리안: 셰베닝겐 변화', 'Sicilian Defense: Scheveningen', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 e6'],
    ['B90', '시실리안: 나이도르프 변화', 'Sicilian Defense: Najdorf', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6'],
    ['C00', '프렌치 디펜스', 'French Defense', 'e4 e6'],
    ['C01', '프렌치 디펜스: 교환 변화', 'French Defense: Exchange', 'e4 e6 d4 d5 exd5 exd5'],
    ['C02', '프렌치 디펜스: 어드밴스 변화', 'French Defense: Advance', 'e4 e6 d4 d5 e5'],
    ['C03', '프렌치 디펜스: 타라시 변화', 'French Defense: Tarrasch', 'e4 e6 d4 d5 Nd2'],
    ['C10', '프렌치 디펜스: 루빈시테인 변화', 'French Defense: Rubinstein', 'e4 e6 d4 d5 Nc3 dxe4'],
    ['C11', '프렌치 디펜스: 클래시컬', 'French Defense: Classical', 'e4 e6 d4 d5 Nc3 Nf6'],
    ['C15', '프렌치 디펜스: 위나베르 변화', 'French Defense: Winawer', 'e4 e6 d4 d5 Nc3 Bb4'],
    ['C20', '킹스 폰 게임', "King's Pawn Game", 'e4 e5'],
    ['C21', '센터 게임', 'Center Game', 'e4 e5 d4 exd4'],
    ['C21', '데니시 갬빗', 'Danish Gambit', 'e4 e5 d4 exd4 c3'],
    ['C23', '비숍 오프닝', "Bishop's Opening", 'e4 e5 Bc4'],
    ['C25', '비엔나 게임', 'Vienna Game', 'e4 e5 Nc3'],
    ['C29', '비엔나 갬빗', 'Vienna Gambit', 'e4 e5 Nc3 Nf6 f4'],
    ['C30', '킹스 갬빗', "King's Gambit", 'e4 e5 f4'],
    ['C30', '킹스 갬빗 거절: 클래시컬', "King's Gambit Declined: Classical", 'e4 e5 f4 Bc5'],
    ['C31', '팔크베어 역갬빗', 'Falkbeer Countergambit', 'e4 e5 f4 d5'],
    ['C33', '킹스 갬빗 수락', "King's Gambit Accepted", 'e4 e5 f4 exf4'],
    ['C40', '킹스 나이트 오프닝', "King's Knight Opening", 'e4 e5 Nf3'],
    ['C40', '라트비안 갬빗', 'Latvian Gambit', 'e4 e5 Nf3 f5'],
    ['C40', '엘리펀트 갬빗', 'Elephant Gambit', 'e4 e5 Nf3 d5'],
    ['C41', '필리도르 디펜스', 'Philidor Defense', 'e4 e5 Nf3 d6'],
    ['C42', '페트로프 디펜스 (러시안 게임)', "Petrov's Defense", 'e4 e5 Nf3 Nf6'],
    ['C44', '킹스 폰 게임: 2...Nc6', "King's Pawn Game", 'e4 e5 Nf3 Nc6'],
    ['C44', '폰지아니 오프닝', 'Ponziani Opening', 'e4 e5 Nf3 Nc6 c3'],
    ['C44', '스카치 게임', 'Scotch Game', 'e4 e5 Nf3 Nc6 d4'],
    ['C44', '스카치 갬빗', 'Scotch Gambit', 'e4 e5 Nf3 Nc6 d4 exd4 Bc4'],
    ['C45', '스카치 게임: 메인 라인', 'Scotch Game', 'e4 e5 Nf3 Nc6 d4 exd4 Nxd4'],
    ['C46', '쓰리 나이츠 게임', 'Three Knights Game', 'e4 e5 Nf3 Nc6 Nc3'],
    ['C47', '포 나이츠 게임', 'Four Knights Game', 'e4 e5 Nf3 Nc6 Nc3 Nf6'],
    ['C47', '포 나이츠: 스카치 변화', 'Four Knights Game: Scotch', 'e4 e5 Nf3 Nc6 Nc3 Nf6 d4'],
    ['C48', '포 나이츠: 스패니시 변화', 'Four Knights Game: Spanish', 'e4 e5 Nf3 Nc6 Nc3 Nf6 Bb5'],
    ['C50', '이탈리안 게임', 'Italian Game', 'e4 e5 Nf3 Nc6 Bc4'],
    ['C50', '헝가리안 디펜스', 'Hungarian Defense', 'e4 e5 Nf3 Nc6 Bc4 Be7'],
    ['C50', '주오코 피아노', 'Giuoco Piano', 'e4 e5 Nf3 Nc6 Bc4 Bc5'],
    ['C50', '주오코 피아니시모', 'Giuoco Pianissimo', 'e4 e5 Nf3 Nc6 Bc4 Bc5 d3'],
    ['C51', '에반스 갬빗', 'Evans Gambit', 'e4 e5 Nf3 Nc6 Bc4 Bc5 b4'],
    ['C53', '주오코 피아노: 메인 라인', 'Giuoco Piano: Main Line', 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3'],
    ['C55', '투 나이츠 디펜스', 'Two Knights Defense', 'e4 e5 Nf3 Nc6 Bc4 Nf6'],
    ['C57', '투 나이츠: 나이트 공격', 'Two Knights Defense: Knight Attack', 'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5'],
    ['C57', '트랙슬러 역공 (윌킨스-바레)', 'Traxler Counterattack', 'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 Bc5'],
    ['C57', '프라이드 리버 공격', 'Fried Liver Attack', 'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Nxd5 Nxf7'],
    ['C58', '투 나이츠: 5...Na5 메인 라인', 'Two Knights Defense: Main Line', 'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Na5'],
    ['C60', '루이 로페즈 (스패니시 게임)', 'Ruy Lopez', 'e4 e5 Nf3 Nc6 Bb5'],
    ['C62', '루이 로페즈: 스타이니츠 디펜스', 'Ruy Lopez: Steinitz Defense', 'e4 e5 Nf3 Nc6 Bb5 d6'],
    ['C63', '루이 로페즈: 슐리만 디펜스', 'Ruy Lopez: Schliemann Defense', 'e4 e5 Nf3 Nc6 Bb5 f5'],
    ['C64', '루이 로페즈: 클래시컬 디펜스', 'Ruy Lopez: Classical Defense', 'e4 e5 Nf3 Nc6 Bb5 Bc5'],
    ['C65', '루이 로페즈: 베를린 디펜스', 'Ruy Lopez: Berlin Defense', 'e4 e5 Nf3 Nc6 Bb5 Nf6'],
    ['C68', '루이 로페즈: 교환 변화', 'Ruy Lopez: Exchange', 'e4 e5 Nf3 Nc6 Bb5 a6 Bxc6'],
    ['C70', '루이 로페즈: 모피 디펜스', 'Ruy Lopez: Morphy Defense', 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4'],
    ['C78', '루이 로페즈: 모피 디펜스 5.O-O', 'Ruy Lopez: Morphy Defense', 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O'],
    ['C80', '루이 로페즈: 오픈 변화', 'Ruy Lopez: Open', 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Nxe4'],
    ['C84', '루이 로페즈: 클로즈드', 'Ruy Lopez: Closed', 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7'],
    ['C89', '루이 로페즈: 마셜 공격', 'Ruy Lopez: Marshall Attack', 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 O-O c3 d5'],
    ['D00', '퀸스 폰 게임', "Queen's Pawn Game", 'd4 d5'],
    ['D00', '블랙마-디머 갬빗', 'Blackmar-Diemer Gambit', 'd4 d5 e4'],
    ['D00', '런던 시스템 (가속)', 'London System', 'd4 d5 Bf4'],
    ['D02', '런던 시스템', 'London System', 'd4 d5 Nf3 Nf6 Bf4'],
    ['D04', '콜레 시스템', 'Colle System', 'd4 d5 Nf3 Nf6 e3'],
    ['D06', '퀸스 갬빗', "Queen's Gambit", 'd4 d5 c4'],
    ['D07', '치고린 디펜스', 'Chigorin Defense', 'd4 d5 c4 Nc6'],
    ['D08', '알빈 역갬빗', 'Albin Countergambit', 'd4 d5 c4 e5'],
    ['D10', '슬라브 디펜스', 'Slav Defense', 'd4 d5 c4 c6'],
    ['D43', '세미 슬라브 디펜스', 'Semi-Slav Defense', 'd4 d5 c4 c6 Nf3 Nf6 Nc3 e6'],
    ['D20', '퀸스 갬빗 수락', "Queen's Gambit Accepted", 'd4 d5 c4 dxc4'],
    ['D30', '퀸스 갬빗 거절', "Queen's Gambit Declined", 'd4 d5 c4 e6'],
    ['D32', '타라시 디펜스', 'Tarrasch Defense', 'd4 d5 c4 e6 Nc3 c5'],
    ['D35', '퀸스 갬빗 거절: 교환 변화', "Queen's Gambit Declined: Exchange", 'd4 d5 c4 e6 Nc3 Nf6 cxd5 exd5'],
    ['D50', '퀸스 갬빗 거절: 4.Bg5', "Queen's Gambit Declined", 'd4 d5 c4 e6 Nc3 Nf6 Bg5'],
    ['D80', '그륀펠트 디펜스', 'Grünfeld Defense', 'd4 Nf6 c4 g6 Nc3 d5'],
    ['D85', '그륀펠트: 교환 변화', 'Grünfeld Defense: Exchange', 'd4 Nf6 c4 g6 Nc3 d5 cxd5 Nxd5 e4'],
    ['E00', '카탈란 오프닝', 'Catalan Opening', 'd4 Nf6 c4 e6 g3'],
    ['E11', '보고 인디언 디펜스', 'Bogo-Indian Defense', 'd4 Nf6 c4 e6 Nf3 Bb4+'],
    ['E12', '퀸스 인디언 디펜스', "Queen's Indian Defense", 'd4 Nf6 c4 e6 Nf3 b6'],
    ['E20', '님조 인디언 디펜스', 'Nimzo-Indian Defense', 'd4 Nf6 c4 e6 Nc3 Bb4'],
    ['E60', '킹스 인디언 디펜스', "King's Indian Defense", 'd4 Nf6 c4 g6'],
    ['E70', '킹스 인디언 디펜스: 메인 라인', "King's Indian Defense", 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6'],
    ['E80', '킹스 인디언: 제미시 변화', "King's Indian Defense: Sämisch", 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6 f3'],
    ['E92', '킹스 인디언: 클래시컬', "King's Indian Defense: Classical", 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O Be2 e5'],
  ];

  let index = null;   // position key → entry
  let firstError = null;

  function build(R) {
    index = new Map();
    for (const [eco, ko, en, line] of LIST) {
      const p = new R.Position(R.START_FEN);
      let ok = true;
      for (const san of line.split(' ')) {
        const m = p.parseSan(san);
        if (!m) { ok = false; if (!firstError) firstError = `${en}: ${san}`; break; }
        p.play(m);
      }
      if (ok) index.set(p.key(), { eco, ko, en, line, plies: line.split(' ').length });
    }
  }

  const OpeningBook = {
    LIST,
    /** Opening for a game: latest named position reached (transpositions included). */
    find(R, startFen, ucis) {
      if (!index) build(R);
      const p = new R.Position(startFen || R.START_FEN);
      if (p.key() !== new R.Position(R.START_FEN).key()) return null;
      let found = null;
      const n = Math.min(ucis.length, 30);
      for (let i = 0; i < n; i++) {
        const m = p.parseUci(ucis[i]);
        if (!m) break;
        p.play(m);
        const hit = index.get(p.key());
        if (hit) found = Object.assign({ ply: i + 1 }, hit);
      }
      return found;
    },
    /** Is the position after this move a named opening position? */
    isBookPosition(R, pos) {
      if (!index) build(R);
      return index.has(pos.key());
    },
    size(R) { if (!index) build(R); return index.size; },
    error() { return firstError; },
  };

  if (typeof module === 'object' && module.exports) module.exports = OpeningBook;
  root.OpeningBook = OpeningBook;
})(typeof globalThis !== 'undefined' ? globalThis : this);
