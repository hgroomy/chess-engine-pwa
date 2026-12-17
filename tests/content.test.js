// Validates learning content, puzzles and opening names with the rules library.
'use strict';
const R = require('../js/chess-rules.js');
const K = require('../js/knowledge.js');
const P = require('../js/puzzles.js');
const B = require('../js/openings.js');

let pass = 0, fail = 0;
const ok = (c, msg) => { if (c) pass++; else { fail++; console.log('FAIL', msg); } };
const sq = (s) => /^[a-h][1-8]$/.test(s);

const cats = new Set(K.categories.map((c) => c.id));
for (const it of K.items) {
  const fen = it.fen || K.START;
  const v = R.validateFen(fen);
  ok(v.ok, `${it.title}: FEN ${v.error || ''}`);
  ok(cats.has(it.cat), `${it.title}: category ${it.cat}`);
  ok(typeof it.desc === 'string' && it.desc.length > 10, `${it.title}: desc`);
  for (const a of it.arrows || []) ok(sq(a[0]) && sq(a[1]), `${it.title}: arrow ${a}`);
  for (const h of it.highlight || []) ok(sq(h), `${it.title}: highlight ${h}`);
  if (it.play) {
    const p = new R.Position(fen);
    for (const san of it.play.split(' ')) {
      const m = p.parseSan(san);
      ok(!!m, `${it.title}: move ${san} in ${p.fen()}`);
      if (!m) break;
      const exact = p.san(m);
      ok(exact.replace(/[+#]/g, '') === san.replace(/[+#]/g, '') && (exact.endsWith('#') === san.endsWith('#')), `${it.title}: SAN ${san} vs ${exact}`);
      p.play(m);
    }
  }
}
// specific facts the text relies on
ok(new R.Position('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1').status().reason === 'stalemate', 'stalemate example is stalemate');
ok(new R.Position('8/8/4k3/8/8/3NK3/8/8 w - - 0 1').status().reason === 'insufficient', 'K+N vs K is insufficient');

// puzzles
const ids = new Set();
for (const pz of P.PUZZLES) {
  ok(!ids.has(pz.id), 'unique id ' + pz.id); ids.add(pz.id);
  ok(R.validateFen(pz.fen).ok, pz.id + ' fen');
  const p = new R.Position(pz.fen);
  for (const u of pz.solution) { const m = p.parseUci(u); ok(!!m, pz.id + ' move ' + u); if (!m) break; p.play(m); }
  if (pz.goal === 'mate') ok(p.status().reason === 'checkmate', pz.id + ' ends in mate');
  ok(pz.side === (pz.fen.split(' ')[1]), pz.id + ' side');
}
ok(P.PUZZLES.length >= 20, 'puzzle count');

// openings
ok(B.size(R) === B.LIST.length, 'all opening lines parse');
ok(!B.error(), 'opening error ' + B.error());

console.log(`content tests: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
