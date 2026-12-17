const FILES = 'abcdefgh';
const KNIGHT_STEPS = [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]];
const KING_STEPS = [[-1,-1],[-1,0],[-1,1],[0,-1],[0,1],[1,-1],[1,0],[1,1]];
const BISHOP_DIRS = [[-1,-1],[-1,1],[1,-1],[1,1]];
const ROOK_DIRS = [[-1,0],[1,0],[0,-1],[0,1]];

export function initialState() {
  return parseFEN('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');
}

export function parseFEN(fen) {
  const parts = String(fen).trim().split(/\s+/);
  if (parts.length !== 6) throw new Error('FEN은 6개 필드여야 합니다.');
  const rows = parts[0].split('/');
  if (rows.length !== 8) throw new Error('FEN 보드 행이 올바르지 않습니다.');
  const board = Array(64).fill(null);
  rows.forEach((row, y) => {
    let x = 0;
    for (const ch of row) {
      if (/^[1-8]$/.test(ch)) x += Number(ch);
      else if (/^[prnbqkPRNBQK]$/.test(ch) && x < 8) board[y * 8 + x++] = ch;
      else throw new Error('FEN 기물 배치가 올바르지 않습니다.');
    }
    if (x !== 8) throw new Error('FEN 한 행의 칸 수가 8이 아닙니다.');
  });
  if (!['w','b'].includes(parts[1])) throw new Error('FEN 턴 정보가 올바르지 않습니다.');
  if ((board.filter(p => p === 'K').length !== 1) || (board.filter(p => p === 'k').length !== 1)) throw new Error('킹은 양쪽에 하나씩 있어야 합니다.');
  const castling = parts[2] === '-' ? '' : parts[2];
  if (castling && (!/^[KQkq]+$/.test(castling) || new Set(castling).size !== castling.length)) throw new Error('캐슬링 권리가 올바르지 않습니다.');
  const ep = parts[3] === '-' ? null : algebraicToIndex(parts[3]);
  if (parts[3] !== '-' && ep < 0) throw new Error('앙파상 칸이 올바르지 않습니다.');
  const halfmove = Math.max(0, Number.parseInt(parts[4], 10) || 0);
  const fullmove = Math.max(1, Number.parseInt(parts[5], 10) || 1);
  const state = { board, turn: parts[1], castling, ep, halfmove, fullmove, log: [], repetitions: new Map() };
  state.repetitions.set(positionKey(state), 1);
  return state;
}

export function cloneState(s) {
  return {
    board: s.board.slice(), turn: s.turn, castling: s.castling, ep: s.ep,
    halfmove: s.halfmove, fullmove: s.fullmove,
    log: s.log.map(m => ({...m})),
    repetitions: new Map(s.repetitions || []),
  };
}

export function toFEN(s) {
  const rows = [];
  for (let y = 0; y < 8; y++) {
    let row = '', empty = 0;
    for (let x = 0; x < 8; x++) {
      const p = s.board[y * 8 + x];
      if (!p) empty++;
      else { if (empty) row += empty; empty = 0; row += p; }
    }
    if (empty) row += empty;
    rows.push(row);
  }
  return `${rows.join('/')} ${s.turn} ${s.castling || '-'} ${s.ep === null ? '-' : indexToAlgebraic(s.ep)} ${s.halfmove} ${s.fullmove}`;
}

export function indexToAlgebraic(i) { return FILES[i % 8] + String(8 - Math.floor(i / 8)); }
export function algebraicToIndex(s) {
  if (!/^[a-h][1-8]$/.test(String(s))) return -1;
  return (8 - Number(s[1])) * 8 + FILES.indexOf(s[0]);
}
export function uciFromMove(m) { return indexToAlgebraic(m.from) + indexToAlgebraic(m.to) + (m.promotion || ''); }
export function moveFromUci(s, legalMoves) {
  if (typeof s !== 'string') return null;
  const m = s.trim().toLowerCase().match(/^([a-h][1-8])([a-h][1-8])([qrbn])?$/);
  if (!m) return null;
  const from = algebraicToIndex(m[1]), to = algebraicToIndex(m[2]), promo = m[3] || null;
  return legalMoves.find(x => x.from === from && x.to === to && (x.promotion || null) === promo) || null;
}

function colorOf(p) { return !p ? null : (p === p.toUpperCase() ? 'w' : 'b'); }
function opposite(c) { return c === 'w' ? 'b' : 'w'; }
function inside(y, x) { return y >= 0 && y < 8 && x >= 0 && x < 8; }
function addMove(list, from, to, extra = {}) { list.push({ from, to, ...extra }); }

export function isSquareAttacked(s, square, byColor) {
  const ty = Math.floor(square / 8), tx = square % 8, b = s.board;
  // Pawn attacks: inspect the squares from which a pawn of byColor would attack target.
  const pawnSourceY = ty + (byColor === 'w' ? 1 : -1);
  for (const dx of [-1, 1]) {
    const sx = tx + dx;
    if (inside(pawnSourceY, sx)) {
      const p = b[pawnSourceY * 8 + sx];
      if (p && colorOf(p) === byColor && p.toLowerCase() === 'p') return true;
    }
  }
  for (const [dy, dx] of KNIGHT_STEPS) {
    const y = ty + dy, x = tx + dx;
    if (inside(y,x)) { const p = b[y*8+x]; if (p && colorOf(p) === byColor && p.toLowerCase() === 'n') return true; }
  }
  for (const [dy, dx] of KING_STEPS) {
    const y = ty + dy, x = tx + dx;
    if (inside(y,x)) { const p = b[y*8+x]; if (p && colorOf(p) === byColor && p.toLowerCase() === 'k') return true; }
  }
  const rayCheck = (dirs, types) => {
    for (const [dy, dx] of dirs) {
      let y = ty + dy, x = tx + dx;
      while (inside(y,x)) {
        const p = b[y*8+x];
        if (p) {
          if (colorOf(p) === byColor && types.includes(p.toLowerCase())) return true;
          break;
        }
        y += dy; x += dx;
      }
    }
    return false;
  };
  return rayCheck(BISHOP_DIRS, ['b','q']) || rayCheck(ROOK_DIRS, ['r','q']);
}

export function isInCheck(s, color = s.turn) {
  const king = color === 'w' ? 'K' : 'k';
  const square = s.board.indexOf(king);
  return square < 0 || isSquareAttacked(s, square, opposite(color));
}

function pseudoMoves(s) {
  const b = s.board, color = s.turn, list = [];
  for (let from = 0; from < 64; from++) {
    const p = b[from];
    if (!p || colorOf(p) !== color) continue;
    const type = p.toLowerCase(), y = Math.floor(from / 8), x = from % 8;
    if (type === 'p') {
      const dir = color === 'w' ? -1 : 1, startY = color === 'w' ? 6 : 1, lastY = color === 'w' ? 0 : 7;
      const ny = y + dir;
      if (inside(ny,x) && !b[ny*8+x]) {
        if (ny === lastY) for (const promotion of ['q','r','b','n']) addMove(list, from, ny*8+x, {promotion});
        else {
          addMove(list, from, ny*8+x);
          const ny2 = y + 2*dir;
          if (y === startY && !b[ny2*8+x]) addMove(list, from, ny2*8+x, {double: true});
        }
      }
      for (const dx of [-1,1]) {
        const cy = y + dir, cx = x + dx;
        if (!inside(cy,cx)) continue;
        const to = cy*8+cx, target = b[to];
        if (target && colorOf(target) !== color && target.toLowerCase() !== 'k') {
          if (cy === lastY) for (const promotion of ['q','r','b','n']) addMove(list, from, to, {promotion});
          else addMove(list, from, to);
        } else if (s.ep === to) addMove(list, from, to, {enPassant: true});
      }
      continue;
    }
    if (type === 'n') {
      for (const [dy,dx] of KNIGHT_STEPS) {
        const yy=y+dy, xx=x+dx; if (!inside(yy,xx)) continue;
        const to=yy*8+xx, q=b[to]; if (!q || (colorOf(q)!==color && q.toLowerCase()!=='k')) addMove(list,from,to);
      }
      continue;
    }
    if (type === 'k') {
      for (const [dy,dx] of KING_STEPS) {
        const yy=y+dy, xx=x+dx; if (!inside(yy,xx)) continue;
        const to=yy*8+xx, q=b[to]; if (!q || (colorOf(q)!==color && q.toLowerCase()!=='k')) addMove(list,from,to);
      }
      if (color === 'w' && from === 60 && !isInCheck(s,'w')) {
        if (s.castling.includes('K') && b[61]===null && b[62]===null && b[63]==='R' && !isSquareAttacked(s,61,'b') && !isSquareAttacked(s,62,'b')) addMove(list,60,62,{castle:'K'});
        if (s.castling.includes('Q') && b[59]===null && b[58]===null && b[57]===null && b[56]==='R' && !isSquareAttacked(s,59,'b') && !isSquareAttacked(s,58,'b')) addMove(list,60,58,{castle:'Q'});
      }
      if (color === 'b' && from === 4 && !isInCheck(s,'b')) {
        if (s.castling.includes('k') && b[5]===null && b[6]===null && b[7]==='r' && !isSquareAttacked(s,5,'w') && !isSquareAttacked(s,6,'w')) addMove(list,4,6,{castle:'k'});
        if (s.castling.includes('q') && b[3]===null && b[2]===null && b[1]===null && b[0]==='r' && !isSquareAttacked(s,3,'w') && !isSquareAttacked(s,2,'w')) addMove(list,4,2,{castle:'q'});
      }
      continue;
    }
    const dirs = type === 'b' ? BISHOP_DIRS : type === 'r' ? ROOK_DIRS : [...BISHOP_DIRS,...ROOK_DIRS];
    for (const [dy,dx] of dirs) {
      let yy=y+dy, xx=x+dx;
      while (inside(yy,xx)) {
        const to=yy*8+xx, q=b[to];
        if (!q) addMove(list,from,to);
        else { if (colorOf(q)!==color && q.toLowerCase()!=='k') addMove(list,from,to); break; }
        yy+=dy; xx+=dx;
      }
    }
  }
  return list;
}

function applyUnchecked(s, m) {
  const b=s.board, piece=b[m.from], target=b[m.to], color=colorOf(piece), type=piece.toLowerCase();
  b[m.from]=null;
  if (m.enPassant) b[m.to + (color==='w' ? 8 : -8)] = null;
  b[m.to]=m.promotion ? (color==='w' ? m.promotion.toUpperCase() : m.promotion) : piece;
  if (m.castle) {
    if (m.castle==='K') { b[63]=null; b[61]='R'; }
    if (m.castle==='Q') { b[56]=null; b[59]='R'; }
    if (m.castle==='k') { b[7]=null; b[5]='r'; }
    if (m.castle==='q') { b[0]=null; b[3]='r'; }
  }
  if (type==='k') s.castling = s.castling.replace(color==='w' ? /[KQ]/g : /[kq]/g,'');
  if (m.from===63 || m.to===63) s.castling=s.castling.replace('K','');
  if (m.from===56 || m.to===56) s.castling=s.castling.replace('Q','');
  if (m.from===7 || m.to===7) s.castling=s.castling.replace('k','');
  if (m.from===0 || m.to===0) s.castling=s.castling.replace('q','');
  s.ep = m.double ? (m.from+m.to)/2 : null;
  s.halfmove = (type==='p' || target || m.enPassant) ? 0 : s.halfmove+1;
  if (color==='b') s.fullmove++;
  s.turn=opposite(color);
}

export function legalMoves(s, fromSquare = null) {
  const color=s.turn;
  return pseudoMoves(s).filter(m => {
    if (fromSquare !== null && m.from !== fromSquare) return false;
    const copy=cloneState(s); applyUnchecked(copy,m);
    return !isInCheck(copy,color);
  });
}

function positionKey(s) {
  // FEN repetition identity ignores halfmove/fullmove counters.
  const f=toFEN(s).split(' '); return f.slice(0,4).join(' ');
}

export function makeMove(s, move) {
  const legal=legalMoves(s,move.from).find(m=>m.to===move.to && (m.promotion||null)===(move.promotion||null));
  if (!legal) throw new Error('불법 수입니다.');
  const before=toFEN(s), actual={...legal, uci:uciFromMove(legal)};
  applyUnchecked(s,actual);
  s.log.push({fen:before,move:actual.uci,color:opposite(s.turn)});
  const key=positionKey(s); s.repetitions.set(key,(s.repetitions.get(key)||0)+1);
  return actual;
}

export function gameStatus(s) {
  const moves=legalMoves(s);
  if (!moves.length) return isInCheck(s,s.turn) ? {over:true,result:s.turn==='w'?'0-1':'1-0',text:s.turn==='w'?'체크메이트 · 흑 승리':'체크메이트 · 백 승리'} : {over:true,result:'1/2-1/2',text:'스테일메이트 · 무승부'};
  if (s.halfmove>=100) return {over:true,result:'1/2-1/2',text:'50수 규칙 · 무승부'};
  if ((s.repetitions.get(positionKey(s))||0)>=3) return {over:true,result:'1/2-1/2',text:'3회 반복 · 무승부'};
  const pieces=s.board.filter(Boolean), nonKings=pieces.filter(p=>p.toLowerCase()!=='k');
  if (nonKings.length===0 || (nonKings.length===1 && ['b','n'].includes(nonKings[0].toLowerCase()))) return {over:true,result:'1/2-1/2',text:'기물 부족 · 무승부'};
  return {over:false,check:isInCheck(s,s.turn),text:isInCheck(s,s.turn)?'체크! 킹이 공격받고 있습니다.':(s.turn==='w'?'백':'흑')+' 차례입니다.'};
}

export function snapshot(s) { return cloneState(s); }
