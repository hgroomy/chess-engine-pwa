/*
 * commentary.js — move commentary (해설) in plain Korean, built from the server's engine lines.
 * The device does not search: it replays the lines the server sent (evaluations and principal
 * variations) with the rules library and describes what happens — captures, checks, forks,
 * discovered attacks, pieces left unprotected, material won or lost along a line, and mates.
 * Exchanges are judged with a static exchange evaluation (pins and x-rays are ignored).
 */
(function (root) {
  'use strict';
  const R = root.ChessRules || (typeof require === 'function' ? require('./chess-rules.js') : null);
  const { WHITE, PAWN, KNIGHT, BISHOP, ROOK, QUEEN, KING } = R;
  const N_OFF = [-33, -31, -18, -14, 14, 18, 31, 33];
  const K_OFF = [-17, -16, -15, -1, 1, 15, 16, 17];
  const B_OFF = [-17, -15, 15, 17];
  const R_OFF = [-16, -1, 1, 16];
  const VALUE = [0, 1, 3, 3, 5, 9, 100];
  const NAME = ['', '폰', '나이트', '비숍', '룩', '퀸', '킹'];
  const colorOf = (p) => (p & 8 ? 1 : 0);
  const typeOf = (p) => p & 7;

  // ---------------------------------------------------------------- Korean particles
  // final consonant of the last syllable (0: none, 8: ㄹ); digits are read as 영 일 이 삼 …
  const DIGIT_FINAL = [21, 8, 0, 16, 0, 0, 1, 8, 8, 0];
  function finalOf(word) {
    const w = String(word).replace(/[\s)\]!?+#.,]+$/, '');
    const c = w.charCodeAt(w.length - 1);
    if (c >= 0xac00 && c <= 0xd7a3) return (c - 0xac00) % 28;
    if (c >= 48 && c <= 57) return DIGIT_FINAL[c - 48];
    return 0;
  }
  /** josa('퀸', '을를') → 퀸을 · josa('g6', '이가') → g6이 · josa('Qxf7#', '으로') → Qxf7#로 */
  function josa(word, pair) {
    if (word === '나' && pair === '이가') return '내가';
    const fin = finalOf(word);
    if (pair === '으로') return word + (fin && fin !== 8 ? '으로' : '로');
    if (pair === '이었습니다') return word + (fin ? '이었습니다' : '였습니다');
    return word + (fin ? pair[0] : pair[1]);
  }

  /** "퀸", "나이트와 폰", "폰 2개", "룩, 나이트, 폰" (most valuable first) */
  function pieceList(types) {
    const n = {};
    for (const t of types) n[t] = (n[t] || 0) + 1;
    const parts = Object.keys(n).map(Number).sort((a, b) => VALUE[b] - VALUE[a] || b - a)
      .map((t) => (n[t] > 1 ? `${NAME[t]} ${n[t]}개` : NAME[t]));
    if (parts.length <= 1) return parts[0] || '';
    if (parts.length === 2) return josa(parts[0], '과와') + ' ' + parts[1];
    return parts.join(', ');
  }

  // ---------------------------------------------------------------- attacks and exchanges
  /** Squares holding pieces of color `by` that attack sq (pins and x-rays ignored). */
  function attackers(pos, sq, by) {
    const b = pos.sq, out = [], sh = by << 3;
    for (const d of by === WHITE ? [-15, -17] : [15, 17]) { const t = sq + d; if (!(t & 0x88) && b[t] === (PAWN | sh)) out.push(t); }
    for (const d of N_OFF) { const t = sq + d; if (!(t & 0x88) && b[t] === (KNIGHT | sh)) out.push(t); }
    for (const d of K_OFF) { const t = sq + d; if (!(t & 0x88) && b[t] === (KING | sh)) out.push(t); }
    for (const d of B_OFF) {
      let t = sq + d;
      while (!(t & 0x88)) { const p = b[t]; if (p) { if (p === (BISHOP | sh) || p === (QUEEN | sh)) out.push(t); break; } t += d; }
    }
    for (const d of R_OFF) {
      let t = sq + d;
      while (!(t & 0x88)) { const p = b[t]; if (p) { if (p === (ROOK | sh) || p === (QUEEN | sh)) out.push(t); break; } t += d; }
    }
    return out;
  }

  /**
   * Static exchange on sq: what `by` wins by capturing there first, both sides recapturing with
   * their least valuable piece and free to stop. 0 when `by` has no attacker or sq is not an enemy.
   */
  function see(pos, sq, by) {
    const target = pos.sq[sq];
    if (!target || colorOf(target) === by) return 0;
    const val = (s) => VALUE[typeOf(pos.sq[s])];
    const atk = attackers(pos, sq, by).map(val).sort((a, b) => a - b);
    if (!atk.length) return 0;
    const def = attackers(pos, sq, by ^ 1).map(val).sort((a, b) => a - b);
    const gain = [VALUE[typeOf(target)]];
    let onSq = atk[0], ai = 1, di = 0, side = 1, d = 1;
    for (;;) {
      const list = side ? def : atk, i = side ? di : ai;
      if (i >= list.length) break;
      gain[d] = onSq - gain[d - 1];
      onSq = list[i];
      if (side) di++; else ai++;
      side ^= 1;
      d++;
    }
    for (let k = d - 1; k > 0; k--) gain[k - 1] = -Math.max(-gain[k - 1], gain[k]);
    return gain[0];
  }

  /** Pieces of color c (king excepted) that the other side can win by capture, best first. */
  function hanging(pos, c) {
    const out = [];
    for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) {
      const s = (r << 4) | f, p = pos.sq[s];
      if (!p || colorOf(p) !== c || typeOf(p) === KING) continue;
      const g = see(pos, s, c ^ 1);
      if (g > 0) out.push({ sq: s, type: typeOf(p), gain: g });
    }
    return out.sort((a, b) => b.gain - a.gain || VALUE[b.type] - VALUE[a.type]);
  }

  function counts(pos) {
    const c = [[0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0]];
    for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) {
      const p = pos.sq[(r << 4) | f];
      if (p && typeOf(p) !== KING) c[colorOf(p)][typeOf(p)]++;
    }
    return c;
  }
  const material = (c, side) => c[side].reduce((a, n, t) => a + n * (VALUE[t] || 0), 0);

  const balance = (p, c) => { const k = counts(p); return material(k, c) - material(k, c ^ 1); };

  /**
   * An exchange left pending at the end of a line (a line can stop between a capture and the
   * recapture), played out with a small capture-only search in which either side may also stop.
   * Only captures on `squares` (where the last moves captured) count: grabbing pieces that merely
   * look loose would invent gains the engine never planned (a gambit pawn, a pawn that just
   * advanced against a piece).
   * Returns the moves of the exchange.
   */
  function resolve(p, squares, maxDepth = 8, maxNodes = 3000) {
    let nodes = 0;
    const search = (alpha, beta, depth) => {
      nodes++;
      const stand = balance(p, p.side);
      if (stand >= beta || depth === 0 || nodes > maxNodes) return { v: stand, line: [] };
      let best = { v: stand, line: [] };
      if (stand > alpha) alpha = stand;
      const caps = [];
      for (const m of p.moves()) {
        const cap = R.mEP(m) ? PAWN : typeOf(R.mCap(m));
        if (cap && squares.has(R.mTo(m))) caps.push({ m, key: VALUE[cap] * 16 + (R.mPromo(m) ? 8 : 0) - VALUE[typeOf(p.sq[R.mFrom(m)])] / 16 });
      }
      caps.sort((a, b) => b.key - a.key);
      for (const { m } of caps) {
        p.play(m);
        const r = search(-beta, -alpha, depth - 1);
        p.undo();
        if (-r.v > best.v) best = { v: -r.v, line: [m].concat(r.line) };
        if (best.v > alpha) alpha = best.v;
        if (alpha >= beta) break;
      }
      return best;
    };
    return search(-Infinity, Infinity, maxDepth).line;
  }

  /** a − b for lists of piece types: each element of b removes one of a, the same piece or one worth as much. */
  function minus(a, b) {
    const out = a.slice();
    for (const t of b) {
      let i = out.indexOf(t);
      if (i < 0) i = out.findIndex((x) => VALUE[x] === VALUE[t]);
      if (i >= 0) out.splice(i, 1);
    }
    return out;
  }
  /** Removes trades from two lists: equal pieces, and a knight for a bishop (both worth 3). */
  function cancelTrades(won, lost) {
    for (const t of won.slice()) {
      let i = lost.indexOf(t);
      if (i < 0) i = lost.findIndex((x) => VALUE[x] === VALUE[t]);
      if (i >= 0) { lost.splice(i, 1); won.splice(won.indexOf(t), 1); }
    }
  }

  /**
   * Material along a line from pos, for the side `forWhite`: { net (pawns, + = gained),
   * won / lost (piece types, trades cancelled), plies, end (Position) }. Only the first `max`
   * plies are played (later moves of an engine line are too far away to blame on its first move),
   * and a few more while the line is still capturing or checking there; an exchange still pending
   * at the end is then played out.
   */
  function lineMaterial(pos, pv, forWhite, max = Infinity) {
    const p = pos.clone();
    const c0 = counts(p);
    let plies = 0;
    const landed = [];
    let busy = false;
    for (const u of pv || []) {
      if (plies >= max && (!busy || plies >= max + 4)) break;
      const m = p.parseUci(u);
      if (!m) break;
      const cap = !!(R.mCap(m) || R.mEP(m));
      p.play(m);
      busy = cap || p.inCheck();
      plies++;
      landed.push(cap ? R.mTo(m) : -1);
    }
    for (const m of resolve(p, new Set(landed.slice(-2)))) p.play(m);
    const c1 = counts(p);
    const me = forWhite ? 0 : 1, them = me ^ 1;
    const net = (material(c1, me) - material(c0, me)) - (material(c1, them) - material(c0, them));
    const lostOf = (side) => {
      const out = [];
      for (let t = 1; t <= 5; t++) for (let i = c1[side][t]; i < c0[side][t]; i++) out.push(t);
      // a pawn that promoted is not lost
      let promoted = 0;
      for (let t = 2; t <= 5; t++) promoted += Math.max(0, c1[side][t] - c0[side][t]);
      for (; promoted > 0 && out.includes(PAWN); promoted--) out.splice(out.indexOf(PAWN), 1);
      return out;
    };
    const lost = lostOf(me), won = lostOf(them);
    cancelTrades(won, lost);
    return { net, won, lost, plies, end: p };
  }

  /** "룩" or "폰 2개" when the pieces add up to `points` (±1), else "기물 3점". */
  function materialPhrase(types, points) {
    const sum = types.reduce((a, t) => a + VALUE[t], 0);
    return types.length && Math.abs(sum - points) <= 1 ? pieceList(types) : `기물 ${points}점`;
  }

  /** Moves to mate for the side `forWhite` in a White-POV eval, else 0. */
  function mateFor(ev, forWhite) {
    if (!ev || ev.mate === null || ev.mate === undefined || ev.mate === 0) return 0;
    return (ev.mate > 0) === forWhite ? Math.abs(ev.mate) : 0;
  }

  // ---------------------------------------------------------------- one move
  /**
   * What a move does, as one Korean sentence (without the final period) plus facts:
   * { text, notable, plain (nothing but "X를 e4로 옮깁니다"), mate, check, capture (type), castle,
   *   promo, threats [{sq,type,gain,byMoved}],
   *   movedHangs (the moved piece can be taken at a profit), hangs (own pieces en prise after it) }
   */
  function describeMove(before, m) {
    const us = before.side, them = us ^ 1;
    const from = R.mFrom(m), to = R.mTo(m);
    const piece = before.sq[from], t = typeOf(piece);
    const capT = R.mEP(m) ? PAWN : typeOf(R.mCap(m));
    const promo = R.mPromo(m);
    const after = before.clone();
    after.play(m);
    const st = after.status();
    const mate = st.over && st.reason === 'checkmate';
    const check = !mate && after.inCheck();
    // enemy pieces this move newly puts in danger
    const threats = [];
    for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) {
      const s = (r << 4) | f, p = after.sq[s];
      if (!p || colorOf(p) !== them || typeOf(p) === KING) continue;
      const g = see(after, s, us);
      if (g <= 0) continue;
      const was = before.sq[s] === p ? see(before, s, us) : 0;
      if (g <= was) continue;
      threats.push({ sq: s, type: typeOf(p), gain: g, byMoved: attackers(after, s, us).includes(to) });
    }
    threats.sort((a, b) => b.gain - a.gain || VALUE[b.type] - VALUE[a.type]);
    const hangs = hanging(after, us);
    const movedHangs = typeOf(after.sq[to]) !== KING && see(after, to, them) > 0;
    const info = { text: '', notable: true, plain: false, mate, check, capture: capT, castle: !!R.mCastle(m), promo, threats, movedHangs, hangs };
    // pieces worth a minor piece or more make a fork; a threatened pawn is mentioned last
    const big = threats.filter((x) => VALUE[x.type] >= 3);
    const tn = big.slice(0, 2).map((x) => x.type);
    const checkers = check ? attackers(after, after.kingSq[them], us) : [];
    const discovered = check && !checkers.includes(to);
    const last = before.lastMove();
    const recapture = !!last && R.mTo(last) === to && !!(R.mCap(last) || R.mEP(last));
    const undefended = !!capT && !R.mEP(m) && attackers(before, to, them).length === 0;
    const capPhrase = capT ? (recapture ? `${josa(NAME[capT], '을를')} 되잡` : undefended ? `지켜지지 않은 ${josa(NAME[capT], '을를')} 잡` : `${josa(NAME[capT], '을를')} 잡`) : '';
    const rank = to >> 4;

    if (mate) info.text = capT ? `${capPhrase}으며 체크메이트!` : '체크메이트!';
    else if (promo) info.text = `${capT ? capPhrase + '으며 ' : ''}폰을 ${josa(NAME[promo], '으로')} 승급합니다${check ? ' (체크)' : ''}`;
    else if (info.castle) info.text = (to & 7) === 6 ? '킹 쪽으로 캐슬링해 킹을 안전하게 합니다' : '퀸 쪽으로 캐슬링해 킹을 옮기고 룩을 중앙으로 보냅니다';
    else if (capT) {
      if (check && big.length) info.text = `${capPhrase}으며 체크하고 ${NAME[tn[0]]}도 노립니다`;
      else if (check) info.text = `${capPhrase}으며 ${discovered ? '길을 열어 체크합니다 (디스커버드 체크)' : '체크합니다'}`;
      else if (big.length) info.text = `${capPhrase}으면서 ${NAME[tn[0]]}도 공격합니다`;
      else info.text = `${capPhrase}습니다`;
    } else if (check) {
      if (discovered) info.text = big.length ? `길을 열어 체크하면서 ${josa(NAME[tn[0]], '을를')} 노립니다 (디스커버드 체크)` : '길을 열어 체크합니다 (디스커버드 체크)';
      else if (big.length) info.text = `체크하면서 ${josa(NAME[tn[0]], '을를')} 노립니다${big[0].byMoved ? ' (포크)' : ''}`;
      else info.text = '체크합니다';
    } else if (big.length >= 2) {
      info.text = `${josa(pieceList(tn), '을를')} 동시에 공격합니다${big.slice(0, 2).every((x) => x.byMoved) ? ' (포크)' : ' (이중 공격)'}`;
    } else if (big.length === 1) {
      info.text = big[0].byMoved ? `${josa(NAME[tn[0]], '을를')} 공격합니다` : `길을 열어 ${josa(NAME[tn[0]], '을를')} 노립니다 (디스커버드 어택)`;
    } else if (before.inCheck()) {
      info.text = t === KING ? '킹이 체크를 피합니다' : '체크를 막습니다';
    } else if (see(before, from, them) > 0 && !movedHangs) {
      info.text = `공격받던 ${josa(NAME[t], '을를')} 피합니다`;
    } else {
      // a piece that was en prise and is now covered
      const before0 = hanging(before, us).filter((x) => x.sq !== from);
      const saved = before0.find((x) => !hangs.some((y) => y.sq === x.sq));
      if (saved) info.text = `${josa(NAME[saved.type], '을를')} 지킵니다`;
      else if (before.fullmove <= 12 && (t === KNIGHT || t === BISHOP) && (from >> 4) === (us === WHITE ? 0 : 7)) {
        info.text = `${josa(NAME[t], '을를')} 전개합니다`;
        info.notable = false;
      } else if (t === PAWN && before.fullmove <= 10 && [0x33, 0x34, 0x43, 0x44].includes(to)) {
        info.text = '폰으로 중앙을 차지합니다';
        info.notable = false;
      } else if (t === PAWN && rank === (us === WHITE ? 6 : 1)) info.text = '폰이 승급 직전까지 전진합니다';
      else if (threats.length) info.text = threats[0].byMoved ? '폰을 공격합니다' : '길을 열어 폰을 노립니다';
      else {
        info.text = `${josa(NAME[t], '을를')} ${josa(R.sqName(to), '으로')} 옮깁니다`;
        info.notable = false;
        info.plain = true;
      }
    }
    return info;
  }

  // ---------------------------------------------------------------- why a move is good or bad
  // plies of an engine line whose material is counted when one move is judged: the move and the
  // answers that follow it closely (captures further on are too far away to blame on it)
  const HORIZON = 6;

  /** A description to put in parentheses: "… 공격합니다 (포크)" → "… 공격합니다 · 포크". */
  const inner = (text) => text.replace(/ \(([^()]*)\)$/, ' · $1');

  /** A move that does something concrete: mates, checks, captures or attacks a piece. */
  const tactical = (d) => !!d && (d.mate || d.check || !!d.capture || d.threats.some((x) => VALUE[x.type] >= 3));

  /** How far the mover's evaluation fell, in pawns; Infinity when a mate or a decided game is involved. */
  function evalDrop(evBefore, evAfter, moverWhite) {
    const decided = (e) => !e || (e.mate !== null && e.mate !== undefined) || Math.abs(e.cp || 0) >= 1000;
    if (decided(evBefore) || decided(evAfter)) return Infinity;
    const d = ((evBefore.cp || 0) - (evAfter.cp || 0)) / 100;
    return Math.max(0, moverWhite ? d : -d);
  }

  /**
   * Why a move deserves its class, in 1–3 sentences.
   * o: { before (Position before the move), uci, cls, evBefore, evAfter (White POV),
   *      best (engine move), bestPv (line from `before`, starting with best),
   *      replyPv (engine line after the move: the opponent's best answer first), opening (name) }
   */
  function explainMove(o) {
    const before = o.before;
    const m = before.parseUci(o.uci);
    if (!m) return '';
    const moverWhite = before.side === WHITE;
    const d = describeMove(before, m);
    if (o.cls === 'book') return `정석입니다${o.opening ? ` (${o.opening})` : ''}. ${d.text}.`;
    if (o.cls === 'forced') return `둘 수 있는 수가 이것뿐이었습니다. ${d.text}.`;
    const after = before.clone();
    after.play(m);
    const reply = o.replyPv && o.replyPv[0] ? after.parseUci(o.replyPv[0]) : 0;
    const rsan = reply ? after.san(reply) : null;
    // material over the next few plies of the game line (the move, then the engine's answer) and
    // of the better line
    const played = lineMaterial(before, [o.uci].concat(reply ? o.replyPv : []), moverWhite, HORIZON);
    const bm = o.best && o.best !== o.uci ? before.parseUci(o.best) : 0;
    const bsan = bm ? before.san(bm) : null;
    const bd = bm ? describeMove(before, bm) : null;
    const better = bm ? lineMaterial(before, o.bestPv && o.bestPv[0] === o.best ? o.bestPv : [o.best], moverWhite, HORIZON) : null;
    const missedMate = bm ? mateFor(o.evBefore, moverWhite) : 0;
    const out = [];

    if (o.cls === 'best' || o.cls === 'excellent' || o.cls === 'good') {
      out.push(`${d.text}.`);
      const mate = mateFor(o.evAfter, moverWhite);
      if (mate && !d.mate) out.push(mate === 1 ? '다음 수에 체크메이트할 수 있습니다.' : `${mate}수 안에 체크메이트할 수 있습니다.`);
      // material won by what the move itself does (a check, a capture, a threat); a capture that
      // simply keeps what it took is described already
      else if (reply && (d.check || d.capture || d.threats.length) && played.net >= 1 && played.won.length
        && !(d.capture && played.won.length === 1 && VALUE[played.won[0]] === VALUE[d.capture])) {
        out.push(`이 수로 ${josa(materialPhrase(played.won, played.net), '을를')} 얻게 됩니다.`);
      }
      if (bsan && missedMate && !mate) out.push(`${josa(bsan, '으로')} ${missedMate === 1 ? '바로' : `${missedMate}수 안에`} 체크메이트할 수 있었습니다.`);
      else if (o.cls === 'good' && bsan) out.push(`가장 정확한 수는 ${josa(bsan, '이었습니다')}${tactical(bd) ? ` (${inner(bd.text)})` : ''}.`);
      return out.join(' ');
    }

    // inaccuracy, mistake, blunder: what goes wrong, then what was better
    const mateAgainst = mateFor(o.evAfter, !moverWhite);
    // a material swing the evaluation agrees with; a bigger one means the line holds compensation
    // (or ends mid-combination), and then only what happens on the board is told
    const drop = evalDrop(o.evBefore, o.evAfter, moverWhite);
    const fits = (n) => n <= drop * 1.5 + 1.5;
    const cost = better ? better.net - played.net : -played.net;
    const lostHere = better ? minus(played.lost, better.lost) : played.lost;   // what the better line keeps
    const loses = !!reply && played.net <= -1 && cost >= 1 && lostHere.length > 0 && fits(cost);
    const gain = better ? better.net - Math.max(0, played.net) : 0;
    const wonThere = better ? minus(better.won, played.won) : [];
    // the better move's own capture, when it is what makes the difference
    const grab = bd && bd.capture && wonThere.some((t) => VALUE[t] === VALUE[bd.capture]) && VALUE[bd.capture] >= gain - 1 ? bd.capture : 0;
    // a capture the game line makes a move later anyway is no missed gain
    const missedGain = !!better && better.net >= 1 && gain >= 1 && wonThere.length > 0 && fits(cost)
      && (grab || !bd.capture || VALUE[bd.capture] <= gain + 1);
    let why = '';
    if (mateAgainst) {
      const when = mateAgainst === 1 ? '바로' : `${mateAgainst}수 안에`;
      why = rsan ? `상대가 ${josa(rsan, '으로')} ${mateAgainst === 1 ? '' : '시작해 '}${when} 체크메이트할 수 있습니다.` : `상대에게 ${mateAgainst}수 메이트를 허용합니다.`;
    } else if (loses) {
      const rd = describeMove(after, reply);
      const loss = -played.net;
      const what = materialPhrase(lostHere, loss);
      const end = /^기물/.test(what) ? `결국 ${what}을 손해 봅니다.` : `결국 ${josa(what, '을를')} 잃게 됩니다.`;
      const takes = rd.capture && lostHere.some((t) => VALUE[t] === VALUE[rd.capture]);
      if (takes && Math.abs(VALUE[rd.capture] - loss) <= 1) why = `상대가 ${josa(rsan, '으로')} ${rd.text}.`;   // the reply takes what is lost
      else if (rd.capture && (!takes || VALUE[rd.capture] > loss + 1)) why = `상대가 ${josa(rsan, '으로')} ${rd.text}. 기물을 주고받고 나면 ${end}`;
      else if (rd.notable) why = `상대가 ${josa(rsan, '으로')} ${rd.text}. ${end}`;
      else why = `상대가 ${josa(rsan, '으로')} 응수하면 ${end}`;
    } else if (reply && !missedMate && !missedGain) {
      const rd = describeMove(after, reply);
      if (o.cls === 'inaccuracy') why = rd.notable ? `상대의 응수 ${rsan}(${inner(rd.text)}) 이후 조금 불리해집니다.` : `상대는 ${josa(rsan, '으로')} 편하게 둘 수 있습니다.`;
      else why = rd.notable ? `상대의 응수 ${rsan}(${inner(rd.text)}) 이후 포지션이 크게 나빠집니다.` : `상대의 응수 ${rsan} 이후 포지션이 크게 나빠집니다.`;
    }
    const intro = d.notable ? `${d.text}.` : '';
    if (intro || why) out.push(intro && why ? `${intro} 하지만 ${why}` : intro || why);
    if (bsan) {
      if (missedMate) out.push(`대신 ${josa(bsan, '으로')} ${missedMate === 1 ? '바로' : `${missedMate}수 안에`} 체크메이트할 수 있었습니다.`);
      else if (missedGain && grab) {
        out.push(`대신 ${josa(bsan, '으로')} ${josa(NAME[grab], '을를')} 잡을 수 있었습니다${Math.abs(VALUE[grab] - gain) > 1 ? ` (주고받은 뒤에도 기물 ${gain}점 이득)` : ''}.`);
      } else if (missedGain) {
        const what = materialPhrase(wonThere, gain);
        out.push(`대신 ${josa(bsan, '으로')} ${josa(what, '을를')} 얻을 수 있었습니다${/^기물/.test(what) && bd.notable ? ` (${inner(bd.text)})` : ''}.`);
      } else out.push(`${josa(bsan, '이가')} 더 좋았습니다${bd.plain ? '' : ` (${inner(bd.text)})`}.`);
    }
    return out.join(' ').replace(/\s+/g, ' ').trim();
  }

  // ---------------------------------------------------------------- lines
  /** Each move of a line from pos, described: [{ label ('24. Rb1' / '24... Qa3'), san, text }]. */
  function narrate(pos, pv, max = 10) {
    const p = pos.clone();
    const out = [];
    for (const u of (pv || []).slice(0, max)) {
      const m = p.parseUci(u);
      if (!m) break;
      const san = p.san(m);
      const label = p.side === WHITE ? `${p.fullmove}. ${san}` : `${p.fullmove}... ${san}`;
      out.push({ label, san, text: describeMove(p, m).text });
      p.play(m);
    }
    return out;
  }

  /**
   * How a line ends for the side that went wrong (loserWhite): a mate, the material lost, or the
   * position. name(white) → the side's name in the sentence; max: plies of the line shown.
   */
  function lineSummary(pos, pv, ev, loserWhite, name, max = Infinity) {
    const nm = name || ((w) => (w ? '백' : '흑'));
    const W = nm(!loserWhite), L = nm(loserWhite);
    const mate = mateFor(ev, !loserWhite);
    if (mate) return `${josa(W, '이가')} ${mate === 1 ? '바로' : `${mate}수 안에`} 체크메이트할 수 있습니다.`;
    const mat = lineMaterial(pos, pv, loserWhite, max);
    const end = mat.end.status();
    if (end.over && end.reason === 'checkmate') return `${josa(W, '이가')} 체크메이트합니다.`;
    const evText = ev ? ` (예상 평가 ${fmtEval(ev)})` : '';
    if (mat.net <= -2) {
      if (mat.lost.length && !mat.won.length) return `${josa(L, '이가')} ${josa(pieceList(mat.lost), '을를')} 잃습니다${evText}.`;
      if (mat.lost.length) return `${josa(L, '이가')} ${josa(pieceList(mat.lost), '을를')} 내주고 ${pieceList(mat.won)}만 얻어 기물 ${-mat.net}점 손해를 봅니다${evText}.`;
      return `${josa(W, '이가')} 폰을 승급시켜 기물에서 크게 앞섭니다${evText}.`;
    }
    const lw = ev ? (loserWhite ? winPct(ev) : 100 - winPct(ev)) : null;
    if (lw !== null && lw <= 10) return `기물 차이는 크지 않지만 ${josa(W, '이가')} 이기는 포지션이 됩니다${evText}.`;
    if (lw !== null && lw <= 30) return `${josa(W, '이가')} 크게 유리해집니다${evText}.`;
    return `${josa(W, '이가')} 더 편한 포지션을 얻습니다${evText}.`;
  }

  // eval helpers (util.js has the same; kept here so this file also runs alone)
  function winPct(ev) {
    const CS = root.CS;
    if (CS && CS.winPct) return CS.winPct(ev);
    const cp = ev.mate ? (ev.mate > 0 ? 10000 : -10000) : ev.cp || 0;
    return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * Math.max(-1000, Math.min(1000, cp)))) - 1);
  }
  function fmtEval(ev) {
    const CS = root.CS;
    if (CS && CS.fmtEval) return CS.fmtEval(ev);
    if (ev.mate) return (ev.mate > 0 ? '#' : '-#') + Math.abs(ev.mate);
    return (ev.cp >= 0 ? '+' : '−') + Math.abs(ev.cp / 100).toFixed(2);
  }

  /**
   * The move to show as a hint, from the server's lines (White POV, best first). It is the first
   * line's move, unless the side to move is clearly winning (80 % or more), that line gives
   * material back over its next few plies, and another line the coach grades as just as good
   * (less than 2 points of winning chances lower) keeps more: then the line keeping the most.
   * When ahead, keeping the material is the simple way to win. E.g. after 21...Rf6 in
   * 4r1k1/1pp1b1p1/p3Rrpp/3p4/3P4/2P2NP1/PP1N1P2/R1B3K1 w a short search can put 22.Rxe7 Rxe7
   * first, a rook for a bishop, where Re3 or Rxf6 keep the whole extra material at about the
   * same evaluation. Returns null when no line starts with a legal move.
   */
  function hintMove(before, lines) {
    const ok = (lines || []).filter((l) => l && Array.isArray(l.pv) && l.pv[0] && before.parseUci(l.pv[0]));
    if (!ok.length) return null;
    const white = before.side === WHITE;
    const mine = (l) => (white ? winPct(l) : 100 - winPct(l));
    const top = ok[0], w0 = mine(top);
    if (ok.length < 2 || w0 < 80 || mateFor(top, white)) return top.pv[0];
    const net = (l) => lineMaterial(before, l.pv, white, HORIZON).net;
    let pick = top, most = net(top);
    if (most >= 0) return top.pv[0];
    for (const l of ok.slice(1)) {
      if (w0 - mine(l) >= 2 || mateFor(l, !white)) continue;
      const n = net(l);
      if (n > most) { pick = l; most = n; }
    }
    return pick.pv[0];
  }

  const api = { josa, pieceList, attackers, see, hanging, lineMaterial, materialPhrase, evalDrop, HORIZON, mateFor, describeMove, explainMove, narrate, lineSummary, hintMove, NAME, VALUE };
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root.CS) root.CS.Commentary = api;
  root.ChessCommentary = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
