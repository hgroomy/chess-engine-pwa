import assert from 'node:assert/strict';
import { initialState, parseFEN, toFEN, legalMoves, makeMove, moveFromUci, gameStatus, cloneState } from '../public/chess-core.js';

function perft(state, depth) {
  if (depth === 0) return 1;
  let total=0;
  for (const move of legalMoves(state)) {
    const next=cloneState(state); makeMove(next,move); total+=perft(next,depth-1);
  }
  return total;
}

const start=initialState();
assert.equal(legalMoves(start).length,20,'start position must have 20 legal moves');
assert.equal(perft(start,1),20);
assert.equal(perft(start,2),400);
assert.equal(perft(start,3),8902);
assert.equal(perft(start,4),197281);
assert.equal(toFEN(start),'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');
let s=initialState();
for (const uci of ['e2e4','e7e5','g1f3','b8c6','f1b5']) {
  const m=moveFromUci(uci,legalMoves(s)); assert.ok(m,`expected legal move ${uci}`); makeMove(s,m);
}
assert.equal(s.log.length,5);
assert.equal(s.turn,'b');
assert.equal(toFEN(parseFEN(toFEN(s))),toFEN(s),'FEN should round-trip');
const castle=parseFEN('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
assert.ok(legalMoves(castle).some(m=>m.castle==='K'));
assert.ok(legalMoves(castle).some(m=>m.castle==='Q'));
const ep=parseFEN('4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1');
assert.ok(legalMoves(ep).some(m=>m.enPassant && m.to===19));
const promo=parseFEN('4k3/P7/8/8/8/8/8/4K3 w - - 0 1');
assert.equal(legalMoves(promo).filter(m=>m.from===8&&m.to===0).length,4);
const mate=parseFEN('7k/6Q1/6K1/8/8/8/8/8 b - - 0 1');
assert.equal(gameStatus(mate).over,true);
console.log('Chess rules tests passed: start perft 20 / 400 / 8902 / 197281, FEN, castling, en passant, promotion, checkmate.');
