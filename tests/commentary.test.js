// Move commentary (해설) and the "why did I lose" turning point, without a browser or a server.
'use strict';
const R = require('../js/chess-rules.js');
require('../js/util.js');
const C = require('../js/commentary.js');
const CS = globalThis.CS;

let pass = 0, fail = 0;
const ok = (c, msg) => { if (c) pass++; else { fail++; console.log('FAIL', msg); } };
const has = (text, part, msg) => ok(typeof text === 'string' && text.includes(part), `${msg}: "${part}" in "${text}"`);
const pos = (fen, ucis = []) => { const p = new R.Position(fen); for (const u of ucis) ok(p.play(p.parseUci(u)), 'play ' + u); return p; };
const say = (fen, uci, ucis) => { const p = pos(fen, ucis); return C.describeMove(p, p.parseUci(uci)); };
const S = R.START_FEN;

// ---- Korean particles
ok(C.josa('퀸', '을를') === '퀸을' && C.josa('나이트', '을를') === '나이트를', 'josa 을/를');
ok(C.josa('룩', '으로') === '룩으로' && C.josa('퀸', '으로') === '퀸으로' && C.josa('나이트', '으로') === '나이트로', 'josa 으로/로');
ok(C.josa('상대 이탈', '으로') === '상대 이탈로', 'josa ㄹ takes 로');
ok(C.josa('g6', '이가') === 'g6이' && C.josa('e4', '이가') === 'e4가' && C.josa('Qxf7#', '으로') === 'Qxf7#로' && C.josa('e3', '으로') === 'e3으로', 'josa after squares');
ok(C.josa('Nf3', '이었습니다') === 'Nf3이었습니다' && C.josa('Be2', '이었습니다') === 'Be2였습니다', 'josa 이었/였');
ok(C.pieceList([1, 5]) === '퀸과 폰' && C.pieceList([2, 1]) === '나이트와 폰' && C.pieceList([1, 1]) === '폰 2개', 'piece lists');

// ---- static exchange evaluation
ok(C.see(pos('4k3/8/3p4/4p3/8/5N2/8/4K3 w - - 0 1'), 0x44, R.WHITE) === -2, 'SEE: Nxe5 dxe5 loses 2');
ok(C.see(pos('4k3/8/8/4p3/8/5N2/8/4K3 w - - 0 1'), 0x44, R.WHITE) === 1, 'SEE: undefended pawn wins 1');
ok(C.see(pos('4k3/8/3p4/4n3/8/5N2/8/4K3 w - - 0 1'), 0x44, R.WHITE) === 0, 'SEE: N for N is even');

// ---- what a move does
has(say(S, 'e2e4').text, '중앙', 'centre pawn');
has(say(S, 'g1f3').text, '나이트를 전개', 'development');
has(say('r3k2r/pppppppp/8/8/8/8/PPPPPPPP/R3K2R w KQkq - 0 1', 'e1g1').text, '캐슬링', 'castling');
has(say('8/4P3/8/8/8/8/k7/4K3 w - - 0 1', 'e7e8q').text, '퀸으로 승급', 'promotion');
has(say('4k3/8/8/3n4/8/8/8/3QK3 w - - 0 1', 'd1d5').text, '지켜지지 않은 나이트를 잡습니다', 'free capture');
const fork = say('r3k3/8/8/1N6/8/8/8/4K3 w - - 0 1', 'b5c7');
ok(fork.check, 'Nc7+ is check');
has(fork.text, '룩을 노립니다 (포크)', 'knight fork with check');
has(say('3q3r/8/8/4N3/8/8/8/K6k w - - 0 1', 'e5f7').text, '퀸과 룩을 동시에 공격합니다 (포크)', 'knight fork');
has(say('3q3k/8/8/8/8/8/1N6/B3K3 w - - 0 1', 'b2c4').text, '디스커버드 체크', 'discovered check');
has(say(S, 'h5f7', ['e2e4', 'e7e5', 'f1c4', 'b8c6', 'd1h5', 'g8f6']).text, '체크메이트', 'mate');
has(say('4k3/8/8/8/8/1n6/3Q4/4K3 w - - 0 1', 'd2h6').text, '공격받던 퀸을 피합니다', 'escape');

// ---- why a move is good or bad
const sch = pos(S, ['e2e4', 'e7e5', 'f1c4', 'b8c6', 'd1h5']);
const blunder = C.explainMove({ before: sch, uci: 'g8f6', cls: 'blunder', evBefore: { cp: -20, mate: null }, evAfter: { cp: null, mate: 1 },
  best: 'g7g6', bestPv: ['g7g6', 'h5f3', 'g8f6'], replyPv: ['h5f7'] });
has(blunder, 'Qxf7#로 바로 체크메이트', 'blunder: the mate it allows');
has(blunder, 'g6이 더 좋았습니다', 'blunder: the better move');
// hanging piece: 1. e4 e5 2. Nf3 Qf6?? is not losing; use a clean hang: the bishop on c4 left en prise
const hangPos = pos('rnbqkbnr/pppp1ppp/8/4p3/2B1P3/8/PPPP1PPP/RNBQK1NR b KQkq - 1 2');
const hang = C.explainMove({ before: hangPos, uci: 'd7d5', cls: 'mistake', evBefore: { cp: 30, mate: null }, evAfter: { cp: 150, mate: null },
  best: 'g8f6', bestPv: ['g8f6'], replyPv: ['c4d5', 'g8f6'] });
has(hang, '상대가 Bxd5로 폰을 잡습니다', 'mistake: the pawn that is lost');
// a free piece missed
const missPos = pos('4k3/8/8/3n4/8/8/8/3QK3 w - - 0 1');
const miss = C.explainMove({ before: missPos, uci: 'e1f2', cls: 'blunder', evBefore: { cp: 600, mate: null }, evAfter: { cp: 0, mate: null },
  best: 'd1d5', bestPv: ['d1d5', 'e8e7'], replyPv: ['d5f6'] });
has(miss, 'Qxd5로 나이트를 잡을 수 있었습니다', 'missed: the free knight');
ok(!miss.includes('나빠집니다'), 'missed chance is not called a refutation: ' + miss);
const good = C.explainMove({ before: missPos, uci: 'd1d5', cls: 'best', evBefore: { cp: 600, mate: null }, evAfter: { cp: 600, mate: null }, best: 'd1d5', replyPv: ['e8e7'] });
has(good, '지켜지지 않은 나이트를 잡습니다', 'best: what it does');

// a fork that wins a piece: what the reply does, then what is lost in the end
const forkPos = pos('r7/4k3/8/1N6/8/8/8/4K3 b - - 0 1');
const forked = C.explainMove({ before: forkPos, uci: 'e7e8', cls: 'blunder', evBefore: { cp: 0, mate: null }, evAfter: { cp: 500, mate: null },
  best: 'e7d7', bestPv: ['e7d7'], replyPv: ['b5c7', 'e8d7', 'c7a8'] });
has(forked, '상대가 Nc7+로 체크하면서 룩을 노립니다 (포크). 결국 룩을 잃게 됩니다.', 'fork refutation');
ok(C.josa('나', '이가') === '내가', 'josa: 나 → 내가');

// the same fork with an evaluation that barely moves: the line hides something, so no material claim
const calm = C.explainMove({ before: forkPos, uci: 'e7e8', cls: 'mistake', evBefore: { cp: 0, mate: null }, evAfter: { cp: 100, mate: null },
  best: 'e7d7', bestPv: ['e7d7'], replyPv: ['b5c7', 'e8d7', 'c7a8'] });
ok(!calm.includes('잃게') && calm.includes('Nc7+(체크하면서 룩을 노립니다 · 포크)') && !/\([^)]*\(/.test(calm), 'loss bigger than the eval drop is not claimed: ' + calm);
// a fork that wins: the gain is named for a good move
const forkWin = C.explainMove({ before: n0w(), uci: 'b5c7', cls: 'best', evBefore: { cp: 500, mate: null }, evAfter: { cp: 500, mate: null }, best: 'b5c7', replyPv: ['e8d7', 'c7a8'] });
has(forkWin, '체크하면서 룩을 노립니다 (포크). 이 수로 룩을 얻게 됩니다.', 'best: the fork wins the rook');
function n0w() { return pos('r3k3/8/8/1N6/8/8/8/4K3 w - - 0 1'); }
// a quiet good move earns no credit for material the position had anyway
const quiet = C.explainMove({ before: missPos, uci: 'e1e2', cls: 'good', evBefore: { cp: 600, mate: null }, evAfter: { cp: 560, mate: null },
  best: 'd1d5', bestPv: ['d1d5'], replyPv: ['e8e7', 'd1d5'] });
ok(!quiet.includes('얻게') && quiet.includes('가장 정확한 수는 Qxd5였습니다 (지켜지지 않은 나이트를 잡습니다)'), 'quiet move: no gain claimed: ' + quiet);
// a missed mate is named even when the move played still wins
const backRank = pos('6k1/5ppp/8/8/8/8/8/R2Q2K1 w - - 0 1');
const slow = C.explainMove({ before: backRank, uci: 'd1d5', cls: 'good', evBefore: { cp: null, mate: 1 }, evAfter: { cp: 900, mate: null }, best: 'a1a8', bestPv: ['a1a8'], replyPv: ['g8h8'] });
has(slow, 'Ra8#로 바로 체크메이트할 수 있었습니다', 'good move that misses a mate');
// the reply takes a knight, the knight is won back, a pawn is lost in the end
const trade = pos('4k2r/p7/8/8/4P1b1/5N2/P5PP/4K3 w - - 0 1');
const traded = C.explainMove({ before: trade, uci: 'a2a3', cls: 'mistake', evBefore: { cp: 0, mate: null }, evAfter: { cp: -150, mate: null },
  best: 'h2h3', bestPv: ['h2h3', 'g4f3', 'g2f3'], replyPv: ['g4f3', 'g2f3', 'h8h2'] });
has(traded, '상대가 Bxf3으로 나이트를 잡습니다. 기물을 주고받고 나면 결국 폰을 잃게 됩니다.', 'exchange, then a pawn lost');
has(traded, 'h3이 더 좋았습니다 (비숍을 공격합니다)', 'the better move');
// a piece lost whatever is played is not blamed on this move
const doomed = pos('4k3/pb6/8/8/8/8/P6P/4K1BR w - - 0 1');
const anyway = C.explainMove({ before: doomed, uci: 'a2a3', cls: 'mistake', evBefore: { cp: -300, mate: null }, evAfter: { cp: -450, mate: null },
  best: 'e1f2', bestPv: ['e1f2', 'b7h1'], replyPv: ['b7h1'] });
ok(!anyway.includes('잃게') && anyway.includes('상대의 응수 Bxh1'), 'a loss the better line shares is not blamed: ' + anyway);
// a plain better move gets no filler in parentheses
ok(/a3이 더 좋았습니다\.$/.test(C.explainMove({ before: doomed, uci: 'h2h3', cls: 'inaccuracy', evBefore: { cp: -300, mate: null }, evAfter: { cp: -360, mate: null }, best: 'a2a3', bestPv: ['a2a3'], replyPv: ['a7a6'] })), 'plain better move');

// ---- lines
const n0 = pos('r3k3/8/8/1N6/8/8/8/4K3 w - - 0 1');
const steps = C.narrate(n0, ['b5c7', 'e8d7', 'c7a8']);
ok(steps.length === 3 && steps[0].label === '1. Nc7+' && steps[1].label === '1... Kd7' && steps[2].label === '2. Nxa8', 'narrate labels: ' + steps.map((x) => x.label));
has(steps[2].text, '룩을 잡습니다', 'narrate: the rook falls');
has(C.lineSummary(n0, ['b5c7', 'e8d7', 'c7a8'], { cp: 520, mate: null }, false), '흑이 룩을 잃습니다', 'summary: material');
has(C.lineSummary(sch, ['g8f6', 'h5f7'], { cp: null, mate: 1 }, false), '백이 바로 체크메이트', 'summary: mate');
const mid = C.lineMaterial(pos('4k3/8/8/3r4/8/8/3R4/3QK3 w - - 0 1'), ['d2d5'], true);
ok(mid.net === 5 && mid.won.join() === '4', 'line material: ' + JSON.stringify({ net: mid.net, won: mid.won }));
// a line that stops in the middle of an exchange is played out
const cut = C.lineMaterial(pos('3rk3/8/8/3r4/8/8/8/3RK3 w - - 0 1'), ['d1d5'], true);
ok(cut.net === 0, 'pending recapture is settled (net ' + cut.net + ')');
// only the first plies of a long line count (a capture ten moves later is not this move's doing)
const late = ['d1d2', 'e8e7', 'd2d3', 'e7e8', 'd3d4', 'e8e7', 'd4a7'];
const lp = pos('4k3/p7/8/8/8/8/8/3QK3 w - - 0 1');
ok(C.lineMaterial(lp, late, true, 6).net === 0 && C.lineMaterial(lp, late, true).net === 1, 'horizon: a late capture is not counted');
// a line that ends with a capture still being answered goes on past the horizon
const busy = pos('4k3/8/8/3r4/8/8/1b1R4/R3K3 w - - 0 1');
ok(C.lineMaterial(busy, ['d2d5', 'b2a1'], true, 1).net === 0 && C.lineMaterial(busy, ['d2d5'], true, 1).net === 5, 'horizon: the answering capture still counts');
// a pawn that only looks loose at the end of a line is not grabbed (queen's gambit)
ok(C.lineMaterial(pos(S), ['d2d4', 'd7d5', 'c2c4', 'e7e6', 'b1c3'], true).net === 0, 'no phantom gambit pawn');
// a bishop for a knight is an even trade
const nb = C.lineMaterial(trade, ['a2a3', 'g4f3', 'g2f3'], true);
ok(nb.net === 0 && !nb.won.length && !nb.lost.length, 'bishop for knight cancels: ' + JSON.stringify({ won: nb.won, lost: nb.lost }));

// ---- the move that decided the game
const ev = (cp) => ({ cp, mate: null });
// White blunders at ply 5 (50% → ~5%) and never recovers
const evals = [ev(20), ev(25), ev(20), ev(30), ev(25), ev(-700), ev(-720), ev(-900)];
let tp = CS.turningPoint(evals, true, 'w');
ok(tp && tp.ply === 5 && tp.white && tp.decisive, 'turning point: the blunder ' + JSON.stringify(tp));
// the loser blunders, recovers, then blunders again: the last one decided it
const ev2 = [ev(20), ev(-600), ev(-600), ev(-600), ev(100), ev(-800), ev(-850), ev(-900)];
tp = CS.turningPoint(ev2, true, 'w');
ok(tp && tp.ply === 5, 'turning point: after the recovery ' + JSON.stringify(tp));
// slow decline: picks the move that left the open game (38% → 20%), not the one in a lost position
const pctToCp = (w) => Math.round(Math.log(100 / w - 1) / -0.00368208);   // win% → cp (White)
const ev3 = [45, 38, 38, 20, 20, 0.5, 0.5, 0.5].map((w) => ev(pctToCp(w)));
tp = CS.turningPoint(ev3, true, 'w');
ok(tp && tp.ply === 3 && tp.decisive, 'turning point: open game first ' + JSON.stringify(tp));
// lost on time without a mistake
const ev4 = [ev(20), ev(25), ev(18), ev(22), ev(15)];
tp = CS.turningPoint(ev4, true, 'b');
ok(tp && !tp.decisive && tp.drop < 5, 'no decisive mistake ' + JSON.stringify(tp));
// a draw: the largest swing by either side
tp = CS.turningPoint([ev(20), ev(25), ev(300), ev(10), ev(10)], true, null);
ok(tp && tp.ply === 3 && tp.white === true && tp.decisive, 'draw: the largest swing by either side ' + JSON.stringify(tp));
ok(CS.turningPoint([], true, 'w') === null && CS.turningPoint([ev(0)], true, 'w') === null, 'no evals');
// resigned while the game was still open
ok(CS.lostOffBoard([ev(20), ev(130), null], 'resign', 'w').pct === 62, 'resigned at +1.30: still playable');
ok(CS.lostOffBoard([ev(20), ev(-500)], 'resign', 'w') === null, 'resigned when lost');
ok(CS.lostOffBoard([ev(20), ev(-130)], 'timeout', 'b').pct === 62 && CS.lostOffBoard([ev(20), ev(130)], 'checkmate', 'w') === null, 'flag fall counts, a mate does not');

// ---- the hint: of moves about as good, one that does not give material back (hintMove)
// The user's game after 21...Rf6: White is two pieces up and the Re6 is attacked. A short search
// put 22.Rxe7 Rxe7 (a rook for a bishop) first; Re3 and Rxf6 keep the whole extra material.
const RF6 = '4r1k1/1pp1b1p1/p3Rrpp/3p4/3P4/2P2NP1/PP1N1P2/R1B3K1 w - - 1 22';
const line = (cp, pv) => ({ cp, mate: null, depth: 16, pv: pv.split(' ') });
const RXE7 = 'e6e7 e8e7 f3e5 c7c5', RE3 = 'e6e3 g6g5 d2f1 e8f8', RXF6 = 'e6f6 g7f6 d2f1 c7c6';
const hintAt = (fen, lines) => C.hintMove(pos(fen), lines);
ok(hintAt(RF6, [line(710, RXE7), line(705, RE3), line(700, RXF6)]) === 'e6e3', 'hint: Re3 rather than Rxe7, which gives a rook for a bishop');
ok(hintAt(RF6, [line(710, RXE7), line(705, RXF6), line(700, RE3)]) === 'e6f6', 'hint: Rxf6 rather than Rxe7 (rook for rook)');
ok(hintAt(RF6, [line(710, RE3), line(705, RXE7), line(700, RXF6)]) === 'e6e3', 'hint: the first line when it keeps the material');
ok(hintAt(RF6, [line(200, RXE7), line(195, RE3)]) === 'e6e7', 'hint: the first line when the game is not yet won (+2)');
ok(hintAt(RF6, [line(710, RXE7), line(500, RE3)]) === 'e6e7', 'hint: not a clearly worse move (+7.10 vs +5.00)');
ok(hintAt(RF6, [{ cp: null, mate: 4, depth: 16, pv: RXE7.split(' ') }, line(705, RE3)]) === 'e6e7', 'hint: a mating line stays first');
ok(hintAt(RF6, [line(710, RXE7)]) === 'e6e7', 'hint: a single line');
ok(hintAt(RF6, [{ cp: 900, pv: [] }, line(710, 'a1a8 e8e1'), line(705, RE3)]) === 'e6e3', 'hint: lines without a legal first move are skipped');
ok(hintAt(RF6, []) === null && hintAt(RF6, [line(700, 'a1a8')]) === null, 'hint: null without a usable line');
// the same with colours reversed (Black to move, evaluations from White's side)
const RF6B = 'r1b3k1/pp1n1p2/2p2np1/3p4/3P4/P3rRPP/1PP1B1P1/4R1K1 b - - 1 22';
ok(hintAt(RF6B, [line(-710, 'e3e2 e1e2 f6e4 c2c4'), line(-705, 'e3e6 g3g4 d7f8 e1f1'), line(-700, 'e3f3 g2f3 d7f8 c2c3')]) === 'e3e6', 'hint for Black: Re6 rather than Rxe2');
ok(hintAt(RF6B, [line(-200, 'e3e2 e1e2 f6e4 c2c4'), line(-195, 'e3e6 g3g4 d7f8 e1f1')]) === 'e3e2', 'hint for Black: the first line at -2');

console.log(`commentary: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
