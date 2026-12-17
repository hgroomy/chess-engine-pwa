// Tests for pwa/js/chess-rules.js — run: node tests/rules.test.js
'use strict';
const R = require('../js/chess-rules.js');
const { Position, mFrom, mTo, moveToUci, exportPgn, parsePgn, validateFen } = R;

let pass = 0, fail = 0;
function ok(cond, msg) { if (cond) pass++; else { fail++; console.log('FAIL:', msg); } }

// ---------- perft ----------
function perft(p, d) {
  if (d === 0) return 1;
  let n = 0;
  for (const m of p.moves()) { p._make(m); n += perft(p, d - 1); p._unmake(); }
  return n;
}
const PERFT = [
  [R.START_FEN, 4, 197281],
  ['r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1', 3, 97862],
  ['8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1', 5, 674624],
  ['r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1', 4, 422333],
  ['rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8', 3, 62379],
  ['r4rk1/1pp1qppp/p1np1n2/2b1p1B1/2B1P1b1/P1NP1N2/1PP1QPPP/R4RK1 w - - 0 10', 3, 89890],
];
for (const [fen, d, exp] of PERFT) {
  const n = perft(new Position(fen), d);
  ok(n === exp, `perft ${fen} d${d}: ${n} != ${exp}`);
}

// ---------- SAN round trip over random games ----------
let seed = 12345;
const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
let sanChecks = 0;
for (let g = 0; g < 100; g++) {
  const p = new Position();
  for (let ply = 0; ply < 160; ply++) {
    const legal = p.moves();
    if (!legal.length || p.status().over) break;
    for (const m of legal) {
      const s = p.san(m, legal);
      const back = p.parseSan(s);
      sanChecks++;
      if (back !== m) { ok(false, `SAN round trip ${p.fen()} ${s}`); break; }
      if (p.parseUci(moveToUci(m)) !== m) ok(false, `UCI round trip ${p.fen()} ${moveToUci(m)}`);
    }
    p.play(legal[Math.floor(rnd() * legal.length)]);
  }
}
ok(sanChecks > 20000, 'san checks ran: ' + sanChecks);

// ---------- SAN tolerance ----------
{
  const p = new Position();
  ok(moveToUci(p.parseSan('e4')) === 'e2e4', 'e4');
  ok(moveToUci(p.parseSan('Nf3!')) === 'g1f3', 'Nf3! annotation');
  ok(moveToUci(p.parseSan('Ngf3')) === 'g1f3', 'over-disambiguated Ngf3');
  ok(p.parseSan('Ke2') === 0, 'illegal Ke2');
  const c = new Position('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
  ok(moveToUci(c.parseSan('0-0')) === 'e1g1', '0-0');
  ok(moveToUci(c.parseSan('O-O-O+')) === 'e1c1', 'O-O-O+');
  const pr = new Position('8/4P3/8/8/8/8/k7/4K3 w - - 0 1');
  ok(moveToUci(pr.parseSan('e8=Q+')) === 'e7e8q', 'e8=Q+');
  ok(moveToUci(pr.parseSan('e8Q')) === 'e7e8q', 'e8Q');
  ok(moveToUci(pr.parseSan('e8=N')) === 'e7e8n', 'e8=N');
  ok(moveToUci(pr.parseSan('e8')) === 'e7e8q', 'e8 defaults to queen');
}

// ---------- checkmate / stalemate / draws ----------
{
  const fool = new Position();
  for (const s of ['f3', 'e5', 'g4', 'Qh4#']) fool.play(fool.parseSan(s));
  const st = fool.status();
  ok(st.over && st.reason === 'checkmate' && st.result === '0-1', 'fools mate');
  const sm = new Position('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1');
  ok(sm.status().reason === 'stalemate', 'stalemate');
  ok(new Position('8/8/4k3/8/8/2K5/8/8 w - - 0 1').status().reason === 'insufficient', 'K v K');
  ok(new Position('8/8/4k3/8/8/2KN4/8/8 w - - 0 1').status().reason === 'insufficient', 'KN v K');
  ok(new Position('8/8/4k3/8/8/2KB4/8/8 w - - 0 1').status().reason === 'insufficient', 'KB v K');
  ok(!new Position('8/8/4kb2/8/8/2KB4/8/8 w - - 0 1').status().over, 'KB(d3 light) v KB(f6 dark): opposite colours, not dead');
  ok(new Position('8/8/4k3/5b2/8/2KB4/8/8 w - - 0 1').status().reason === 'insufficient', 'KB(d3) v KB(f5): same colour, dead');
  ok(!new Position('8/8/4kn2/8/8/2KN4/8/8 w - - 0 1').status().over, 'KN v KN is not dead');
  ok(!new Position('8/8/4k3/8/8/2KNN3/8/8 w - - 0 1').status().over, 'KNN v K is not dead');
  ok(!new Position('8/8/4k3/8/8/2KR4/8/8 w - - 0 1').status().over, 'KR v K not drawn');
  // bishops on same colour: c1 (dark) and f8 (dark)
  ok(new Position('5b2/8/4k3/8/8/8/8/2B1K3 w - - 0 1').status().reason === 'insufficient', 'bishops same colour');
  ok(!new Position('2b5/8/4k3/8/8/8/8/2B1K3 w - - 0 1').status().over, 'bishops opposite colour not dead');
  const fifty = new Position('8/8/4k3/8/8/2KR4/8/8 w - - 100 80');
  ok(fifty.status().reason === 'fifty', 'fifty move rule');
  // threefold by knight shuffles
  const rep = new Position();
  const seq = ['Nf3', 'Nf6', 'Ng1', 'Ng8', 'Nf3', 'Nf6', 'Ng1', 'Ng8'];
  let early = false;
  seq.forEach((s, i) => { rep.play(rep.parseSan(s)); if (i < seq.length - 1 && rep.status().over) early = true; });
  ok(!early, 'no premature repetition draw');
  ok(rep.repetitionCount() === 3 && rep.status().reason === 'threefold', 'threefold after 8 plies, count=' + rep.repetitionCount());
}

// ---------- en passant key only when capturable ----------
{
  const p = new Position();
  p.play(p.parseSan('e4'));
  ok(p.fen().split(' ')[3] === '-', 'no ep square when not capturable: ' + p.fen());
  const q = new Position('rnbqkbnr/ppp1pppp/8/8/3p4/8/PPPPPPPP/RNBQKBNR w KQkq - 0 3');
  q.play(q.parseSan('e4'));
  ok(q.fen().split(' ')[3] === 'e3', 'ep square when capturable: ' + q.fen());
  ok(moveToUci(q.parseSan('dxe3')) === 'd4e3', 'en passant capture parse');
}

// ---------- FEN validation ----------
{
  ok(validateFen(R.START_FEN).ok, 'start fen valid');
  ok(!validateFen('8/8/8/8/8/8/8/8 w - - 0 1').ok, 'no kings invalid');
  ok(!validateFen('k6R/8/8/8/8/8/8/K7 w - - 0 1').ok, 'side not to move in check invalid');
  ok(!validateFen('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR x KQkq - 0 1').ok, 'bad side');
  ok(!validateFen('rnbqkbnr/pppppppp/9/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1').ok, 'bad row');
  ok(validateFen('4k3/8/8/8/8/8/8/4K3 w').ok, 'two-field fen ok');
  const p = new Position('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
  ok(p.fen() === 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1', 'fen round trip');
  const bad = new Position('4k3/8/8/8/8/8/8/4K3 w KQkq - 0 1');
  ok(bad.fen().split(' ')[2] === '-', 'inconsistent castling rights dropped');
}

// ---------- PGN round trip ----------
{
  const pgn = `[Event "Test"]
[White "A"]
[Black "B"]
[Result "1-0"]

1. e4 e5 2. Nf3 {comment} Nc6 3. Bb5 a6 (3... Nf6 4. O-O) 4. Ba4 Nf6 5. O-O Be7 $1
6. Re1 b5 7. Bb3 d6 8. c3 O-O 9. h3 Nb8 10. d4 Nbd7 1-0`;
  const g = parsePgn(pgn);
  ok(g.sans.length === 20 && g.result === '1-0' && g.headers.White === 'A', 'parse pgn: ' + g.sans.length);
  const out = exportPgn({ headers: { White: 'A', Black: 'B' }, sans: g.sans, result: g.result });
  const g2 = parsePgn(out);
  ok(JSON.stringify(g2.ucis) === JSON.stringify(g.ucis), 'pgn export/import round trip');
  const fenGame = exportPgn({ startFen: '4k3/8/8/8/8/8/4P3/4K3 b - - 0 40', sans: ['Kd7', 'e4'], result: '*' });
  ok(/\[FEN "4k3\/8\/8\/8\/8\/8\/4P3\/4K3 b - - 0 40"\]/.test(fenGame) && /40\.\.\. Kd7 41\. e4/.test(fenGame), 'pgn with FEN start: ' + fenGame.split('\n').slice(-2).join('|'));
  const g3 = parsePgn(fenGame);
  ok(g3.sans.join(' ') === 'Kd7 e4', 'parse pgn from FEN');
  let threw = false;
  try { parsePgn('1. e4 e5 2. Ke3 Qh4 3. Kxe5'); } catch (e) { threw = true; }
  ok(threw, 'illegal pgn rejected');
}

// ---------- uci line to san ----------
{
  const p = new Position();
  ok(p.uciLineToSan(['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1b5']).join(' ') === 'e4 e5 Nf3 Nc6 Bb5', 'uciLineToSan');
  ok(p.ply === 0, 'uciLineToSan does not mutate');
}

console.log(`rules tests: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
