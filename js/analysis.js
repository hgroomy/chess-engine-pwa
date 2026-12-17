/*
 * analysis.js — analysis board and game review.
 * Engine lines and the review (batch evaluation of every position) are computed by the
 * server; the device only replays moves and draws the results.
 */
(function () {
  'use strict';
  const CS = window.CS;
  const { h, $, store, toast, openSheet, Sound } = CS;
  const R = window.ChessRules;
  const UI = window.ChessBoardUI;
  const Book = window.OpeningBook;

  const lineCache = new Map();   // position key → analyze response

  const An = {
    A: null, ui: null, pending: null, debounce: null, reviewRun: null,

    load() {
      const a = store.get('cs5.analysis', null);
      if (a && a.v === 5 && Array.isArray(a.ucis)) this.A = a;
      else this.reset();
    },
    save() { store.set('cs5.analysis', this.A); },
    reset(startFen) {
      const fen = startFen || R.START_FEN;
      this.A = { v: 5, startFen: new R.Position(fen).fen(), ucis: [], sans: [], cursor: 0, title: '', recordId: null, orientation: 'white', engineOn: this.A ? this.A.engineOn : false, main: null, review: null };
      this.save();
    },

    setGame({ startFen, ucis, title, recordId, cursor, orientation }) {
      const start = new R.Position(startFen || R.START_FEN);
      const p = start.clone();
      const okU = [], sans = [];
      for (const u of ucis || []) {
        const m = p.parseUci(u);
        if (!m) break;
        sans.push(p.san(m));
        okU.push(u);
        p.play(m);
      }
      const prevEngine = this.A ? this.A.engineOn : false;
      this.A = {
        v: 5, startFen: start.fen(), ucis: okU, sans, cursor: cursor === undefined ? okU.length : Math.min(cursor, okU.length),
        title: title || '', recordId: recordId || null, orientation: orientation || 'white', engineOn: prevEngine,
        main: { ucis: okU.slice(), sans: sans.slice() }, review: null,
      };
      this.save();
    },

    pos(k) { return CS.posAt(this.A.startFen, this.A.ucis, k === undefined ? this.A.cursor : k); },

    /** Is ply k of the current line identical to the reviewed main line? */
    onMain(k) {
      const A = this.A;
      if (!A.main) return false;
      if (k > A.main.ucis.length || k > A.ucis.length) return false;
      for (let i = 0; i < k; i++) if (A.ucis[i] !== A.main.ucis[i]) return false;
      return true;
    },

    goto(k) {
      const A = this.A;
      A.cursor = Math.max(0, Math.min(A.ucis.length, k));
      this.save();
      this.render(true);
    },

    userMove(from, to, promo) {
      const A = this.A;
      const p = this.pos();
      const m = p.parseUci(from + to + (promo || ''));
      if (!m) return false;
      const uci = R.moveToUci(m);
      if (A.cursor < A.ucis.length && A.ucis[A.cursor] === uci) { this.goto(A.cursor + 1); CS.moveSound(this.pos()); return true; }
      const san = p.san(m);
      A.ucis = A.ucis.slice(0, A.cursor).concat(uci);
      A.sans = A.sans.slice(0, A.cursor).concat(san);
      A.cursor++;
      this.save();
      CS.moveSound(this.pos());
      this.render(true);
      return true;
    },

    restoreMain() {
      const A = this.A;
      if (!A.main) return;
      let k = 0;
      while (k < A.ucis.length && k < A.main.ucis.length && A.ucis[k] === A.main.ucis[k]) k++;
      A.ucis = A.main.ucis.slice();
      A.sans = A.main.sans.slice();
      A.cursor = k;
      this.save();
      this.render(false);
    },

    // ---------------------------------------------------------------- engine lines
    scheduleEngine() {
      clearTimeout(this.debounce);
      if (!this.A.engineOn) return;
      this.debounce = setTimeout(() => this.fetchLines(), 280);
    },

    async fetchLines() {
      const A = this.A;
      const p = this.pos();
      const key = p.key();
      if (p.status().over) { this.renderEngine(); return; }
      if (lineCache.has(key)) { this.renderEngine(); return; }
      if (this.pending) this.pending.abort();
      const ctrl = new AbortController();
      this.pending = ctrl;
      this.renderEngine(true);
      try {
        const data = await CS.engine.analyze({ startFen: A.startFen, moves: A.ucis.slice(0, A.cursor), multiPV: 3, movetime: 900 }, { signal: ctrl.signal });
        lineCache.set(key, data);
        if (lineCache.size > 400) lineCache.delete(lineCache.keys().next().value);
      } catch (e) {
        if (e.code === 'aborted') return;
        lineCache.delete(key);
        if (this.ui) this.renderEngine(false, e.message);
        return;
      } finally {
        if (this.pending === ctrl) this.pending = null;
      }
      if (this.ui && this.pos().key() === key) this.renderEngine();
    },

    // ---------------------------------------------------------------- review
    async runReview() {
      const A = this.A;
      if (!A.ucis.length) { toast('리뷰할 수가 없습니다.'); return; }
      if (this.reviewRun) return;
      if (!A.main || !this.onMain(A.ucis.length) || A.main.ucis.length !== A.ucis.length) A.main = { ucis: A.ucis.slice(), sans: A.sans.slice() };
      const main = A.main;
      const n = main.ucis.length;
      const evals = new Array(n + 1).fill(null), best = new Array(n + 1).fill(null), pv = new Array(n + 1).fill(null);
      const todo = [];
      const p = new R.Position(A.startFen);
      for (let k = 0; k <= n; k++) {
        const st = p.status();
        if (st.over) {
          evals[k] = st.reason === 'checkmate' ? { cp: p.side === R.WHITE ? -CS.MATE_CP : CS.MATE_CP, mate: 0 } : { cp: 0, mate: null };
        } else todo.push(k);
        if (k < n) p.play(p.parseUci(main.ucis[k]));
      }
      const run = { cancelled: false, done: 0, total: todo.length };
      this.reviewRun = run;
      A.review = { key: A.startFen + '|' + main.ucis.join(' '), evals, best, pv, classes: {}, accs: { w: [], b: [] }, done: false, progress: 0 };
      this.renderReview();
      const chunks = [];
      for (let i = 0; i < todo.length; i += 6) chunks.push(todo.slice(i, i + 6));
      const resent = new Map();   // position → times the server sent it back unanalysed
      let failed = 0;
      const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
      const worker = async (startDelay) => {
        // Two request streams, started apart: requests that reach the server together can be
        // served by one worker, and a worker's CPU limit is shared by its requests.
        if (startDelay) await wait(startDelay);
        while (chunks.length && !run.cancelled) {
          const chunk = chunks.shift();
          let data = null;
          for (let attempt = 0; attempt < 2 && !data && !run.cancelled; attempt++) {
            try {
              data = await CS.engine.evaluate(chunk.map((k) => ({ startFen: A.startFen, moves: main.ucis.slice(0, k) })), { movetime: 170 });
            } catch (e) {
              if (attempt === 1) { failed += chunk.length; run.error = e.message; }
            }
          }
          const again = [];
          if (data && Array.isArray(data.results)) {
            data.results.forEach((r, i) => {
              const k = chunk[i];
              if (r && r.busy) {
                // the server ran out of CPU before this position: send it again
                const n = (resent.get(k) || 0) + 1;
                resent.set(k, n);
                if (n <= 4) again.push(k); else failed++;
                return;
              }
              if (!r || r.error) return;
              evals[k] = r.eval || null;
              best[k] = r.bestMove || null;
              pv[k] = r.lines && r.lines[0] ? r.lines[0].pv : null;
            });
          }
          run.done += chunk.length - again.length;
          if (this.A === A && A.review) { A.review.progress = run.done / Math.max(1, run.total); this.renderReview(); }
          if (again.length && !run.cancelled) {
            chunks.unshift(again);
            await wait(Math.min(2000, (data && data.retryAfterMs) || 400));
          }
        }
      };
      await Promise.all([worker(0), worker(400)]);
      this.reviewRun = null;
      if (run.cancelled || this.A !== A) return;
      this.classifyReview();
      A.review.done = true;
      A.review.failed = failed;
      this.save();
      if (A.recordId) {
        const rv = A.review;
        CS.records.update(A.recordId, { reviewAcc: { w: rv.accW, b: rv.accB } });
      }
      if (failed) toast(`일부 포지션(${failed}개)을 분석하지 못했습니다. ${run.error || ''}`, { tone: 'error' });
      else Sound.play('notify');
      this.render(false);
    },

    classifyReview() {
      const A = this.A, rv = A.review, main = A.main;
      const p = new R.Position(A.startFen);
      const accW = [], accB = [];
      const counts = { w: {}, b: {} };
      for (let k = 1; k <= main.ucis.length; k++) {
        const white = p.side === R.WHITE;
        const legal = p.moves();
        const m = p.parseUci(main.ucis[k - 1]);
        p.play(m);
        const before = rv.evals[k - 1], after = rv.evals[k];
        if (!before || !after) continue;
        const book = k <= 24 && Book.isBookPosition(R, p);
        const c = CS.classify(before, after, white, { best: rv.best[k - 1], played: main.ucis[k - 1], book, forced: legal.length === 1 });
        rv.classes[k] = c.cls;
        (white ? accW : accB).push(c.acc);
        const side = white ? 'w' : 'b';
        counts[side][c.cls] = (counts[side][c.cls] || 0) + 1;
      }
      rv.accW = CS.gameAccuracy(accW);
      rv.accB = CS.gameAccuracy(accB);
      rv.counts = counts;
    },

    // ---------------------------------------------------------------- view
    mount(main) {
      const root = h('section', { class: 'view analysis' });
      const boardEl = h('div', { class: 'board' });
      const evalbar = CS.evalBarEl();
      const nav = h('div', { class: 'navbar' },
        h('button', { type: 'button', class: 'btn icon', title: '처음', onclick: () => this.goto(0) }, '⏮'),
        h('button', { type: 'button', class: 'btn icon', title: '이전', onclick: () => this.goto(this.A.cursor - 1) }, '◀'),
        h('button', { type: 'button', class: 'btn icon', title: '다음', onclick: () => this.goto(this.A.cursor + 1) }, '▶'),
        h('button', { type: 'button', class: 'btn icon', title: '마지막', onclick: () => this.goto(this.A.ucis.length) }, '⏭'),
        h('button', { type: 'button', class: 'btn icon', title: '뒤집기', onclick: () => { this.ui.board.flip(); this.A.orientation = this.ui.board.orientation; this.save(); this.render(false); } }, '⇅'));
      const info = h('div', { class: 'card info-card' });
      const engineCard = h('div', { class: 'card engine-card' });
      const reviewCard = h('div', { class: 'card review-card' });
      const moves = h('div', { class: 'card moves-card' });
      const actions = h('div', { class: 'actions' },
        h('button', { type: 'button', class: 'btn', onclick: () => this.openFen() }, 'FEN'),
        h('button', { type: 'button', class: 'btn', onclick: () => this.openPgn() }, 'PGN 불러오기'),
        h('button', { type: 'button', class: 'btn', onclick: () => this.exportPgn() }, 'PGN 내보내기'),
        h('button', { type: 'button', class: 'btn', onclick: () => CS.Play.playFrom(this.pos().fen()) }, '이 포지션에서 대국'),
        h('button', { type: 'button', class: 'btn', onclick: () => { if (this.reviewRun) this.reviewRun.cancelled = true; this.reset(); this.render(false); } }, '새 보드'));
      root.append(
        h('div', { class: 'stage' }, h('div', { class: 'board-row' }, evalbar, h('div', { class: 'board-holder' }, boardEl)), nav),
        h('aside', { class: 'panel' }, info, engineCard, reviewCard, moves, actions));
      main.appendChild(root);
      const board = CS.makeBoard(boardEl, { orientation: this.A.orientation, onMove: (f, t, p) => this.userMove(f, t, p) });
      this.ui = { root, board, evalbar, info, engineCard, reviewCard, moves };
      this.keyHandler = (e) => {
        if (e.target && /input|textarea|select/i.test(e.target.tagName)) return;
        if (e.key === 'ArrowLeft') { e.preventDefault(); this.goto(this.A.cursor - 1); }
        else if (e.key === 'ArrowRight') { e.preventDefault(); this.goto(this.A.cursor + 1); }
        else if (e.key === 'Home') { e.preventDefault(); this.goto(0); }
        else if (e.key === 'End') { e.preventDefault(); this.goto(this.A.ucis.length); }
      };
      document.addEventListener('keydown', this.keyHandler);
      this.render(false);
    },

    unmount() {
      document.removeEventListener('keydown', this.keyHandler);
      clearTimeout(this.debounce);
      if (this.pending) this.pending.abort();
      this.ui = null;
    },

    reviewAt(k) {
      const rv = this.A.review;
      if (!rv || !this.onMain(k)) return null;
      return rv;
    },

    render(animate) {
      const ui = this.ui;
      if (!ui) return;
      const A = this.A;
      const p = this.pos();
      ui.board.setPosition(UI.placementOf(p), { lastMove: CS.lastMoveOf(p), check: CS.checkSquare(p), animate });
      ui.board.setMovable(p.status().over ? null : { color: p.side === R.WHITE ? 'white' : 'black', dests: UI.destsOf(p, R) });
      // review overlays
      const rv = this.reviewAt(A.cursor);
      const arrows = [];
      let badge = null;
      if (rv && A.cursor >= 1 && rv.classes[A.cursor]) {
        const cls = rv.classes[A.cursor];
        const meta = CS.CLASSES[cls];
        const u = A.ucis[A.cursor - 1];
        badge = { square: u.slice(2, 4), text: meta.sym, cls: 't-' + meta.tone };
        const b = rv.best[A.cursor - 1];
        if (b && b !== u && ['inaccuracy', 'mistake', 'blunder'].includes(cls)) arrows.push({ from: b.slice(0, 2), to: b.slice(2, 4), color: 'green' });
      }
      const cached = lineCache.get(p.key());
      if (A.engineOn && cached && cached.lines && cached.lines[0] && cached.lines[0].pv[0] && !arrows.length) {
        const u = cached.lines[0].pv[0];
        arrows.push({ from: u.slice(0, 2), to: u.slice(2, 4), color: 'blue', opacity: 0.7 });
      }
      ui.board.setArrows(arrows);
      ui.board.setBadge(badge);
      // eval bar: engine line > review > none
      let ev = null;
      if (cached && cached.eval) ev = cached.eval;
      else if (rv && rv.evals[A.cursor]) ev = rv.evals[A.cursor];
      const st = p.status();
      if (st.over && st.reason === 'checkmate') ev = { cp: p.side === R.WHITE ? -CS.MATE_CP : CS.MATE_CP, mate: 0 };
      ui.evalbar.hidden = !(A.engineOn || rv);
      CS.setEvalBar(ui.evalbar, ev, ui.board.orientation);
      this.renderInfo(p, st);
      this.renderEngine();
      this.renderReview();
      this.renderMoves();
      this.scheduleEngine();
    },

    renderInfo(p, st) {
      const ui = this.ui, A = this.A;
      ui.info.innerHTML = '';
      const title = A.title || (A.ucis.length ? '분석 중인 기보' : '분석판');
      ui.info.appendChild(h('div', { class: 'info-title', text: title }));
      let line;
      if (st.over) line = `${CS.REASON_TEXT[st.reason]} · ${st.result.replace('1/2-1/2', '½-½')}`;
      else line = `${p.side === R.WHITE ? '백' : '흑'} 차례${p.inCheck() ? ' · 체크' : ''} · ${A.cursor}/${A.ucis.length}수`;
      ui.info.appendChild(h('div', { class: 'small muted', text: line }));
      const op = Book.find(R, A.startFen, A.ucis.slice(0, A.cursor));
      if (op) ui.info.appendChild(h('div', { class: 'opening', text: `${op.eco} · ${op.ko}` }));
      if (A.main && !this.onMain(Math.min(A.ucis.length, A.main.ucis.length)) ) {
        ui.info.appendChild(h('button', { type: 'button', class: 'btn small', onclick: () => this.restoreMain() }, '원래 기보로 돌아가기'));
      }
    },

    renderEngine(loading, error) {
      const ui = this.ui, A = this.A;
      if (!ui) return;
      ui.engineCard.innerHTML = '';
      const toggle = h('label', { class: 'switch-row' },
        h('span', {}, h('strong', { text: '엔진 분석' }), h('span', { class: 'small muted', text: ' · 서버 Stockfish 19' })),
        h('input', { type: 'checkbox', class: 'switch', checked: A.engineOn, onchange: (e) => { A.engineOn = e.target.checked; this.save(); if (!A.engineOn && this.pending) this.pending.abort(); this.render(false); } }));
      ui.engineCard.appendChild(toggle);
      if (!A.engineOn) return;
      const p = this.pos();
      if (p.status().over) { ui.engineCard.appendChild(h('p', { class: 'small muted', text: '게임이 끝난 포지션입니다.' })); return; }
      const data = lineCache.get(p.key());
      if (error) {
        ui.engineCard.appendChild(h('p', { class: 'small error-text', text: error }));
        ui.engineCard.appendChild(h('button', { type: 'button', class: 'btn small', onclick: () => this.fetchLines() }, '다시 시도'));
        return;
      }
      if (!data) {
        ui.engineCard.appendChild(h('div', { class: 'small muted row gap' }, h('span', { class: 'spinner' }), '서버에서 분석하는 중…'));
        return;
      }
      const list = h('div', { class: 'lines' });
      for (const l of data.lines || []) {
        const sans = p.uciLineToSan(l.pv, 10);
        let num = p.fullmove, white = p.side === R.WHITE;
        const toks = [];
        sans.forEach((s, i) => {
          if (white) toks.push(num + '. ' + s);
          else toks.push((i === 0 ? num + '... ' : '') + s);
          if (!white) num++;
          white = !white;
        });
        list.appendChild(h('button', { type: 'button', class: 'line', onclick: () => { const u = l.pv[0]; if (u) this.userMove(u.slice(0, 2), u.slice(2, 4), u.slice(4)); } },
          h('span', { class: 'line-eval ' + ((CS.evalCp(l) || 0) >= 0 ? 'pos' : 'neg'), text: CS.fmtEval(l) }),
          h('span', { class: 'line-moves', text: toks.join(' ') })));
      }
      ui.engineCard.appendChild(list);
      ui.engineCard.appendChild(h('div', { class: 'tiny muted', text: `깊이 ${data.depth || '-'} · ${Math.round((data.nps || 0) / 1000)}k 노드/초 · ${data.searchMs || 0}ms (서버)` }));
    },

    renderReview() {
      const ui = this.ui, A = this.A;
      if (!ui) return;
      const card = ui.reviewCard;
      card.innerHTML = '';
      const rv = A.review;
      if (!rv || !A.main) {
        card.appendChild(h('div', { class: 'row between' },
          h('div', {}, h('strong', { text: '게임 리뷰' }), h('div', { class: 'small muted', text: '모든 수를 서버 Stockfish로 평가해 정확도와 실수를 보여 줍니다.' })),
          h('button', { type: 'button', class: 'btn primary small', disabled: !A.ucis.length, onclick: () => this.runReview() }, '리뷰 시작')));
        return;
      }
      if (!rv.done) {
        const pct = Math.round((rv.progress || 0) * 100);
        card.appendChild(h('div', { class: 'row between' }, h('strong', { text: '게임 리뷰 중…' }),
          h('button', { type: 'button', class: 'btn small', onclick: () => { if (this.reviewRun) this.reviewRun.cancelled = true; this.reviewRun = null; A.review = null; this.save(); this.render(false); } }, '취소')));
        card.appendChild(h('div', { class: 'progress' }, h('div', { class: 'progress-fill', style: { width: pct + '%' } })));
        card.appendChild(h('div', { class: 'tiny muted', text: `${pct}% · 서버에서 포지션을 평가하고 있습니다.` }));
        return;
      }
      const sum = (side) => {
        const c = (rv.counts && rv.counts[side]) || {};
        return h('div', { class: 'acc-col' },
          h('div', { class: 'acc-side', text: side === 'w' ? '백' : '흑' }),
          h('div', { class: 'acc-val', text: rv[side === 'w' ? 'accW' : 'accB'] !== null && rv[side === 'w' ? 'accW' : 'accB'] !== undefined ? rv[side === 'w' ? 'accW' : 'accB'] + '%' : '-' }),
          h('div', { class: 'acc-counts' },
            ['best', 'excellent', 'good', 'book', 'inaccuracy', 'mistake', 'blunder'].filter((k) => c[k]).map((k) =>
              h('span', { class: 'cnt t-' + CS.CLASSES[k].tone, title: CS.CLASSES[k].label }, CS.CLASSES[k].sym + ' ' + c[k]))));
      };
      card.appendChild(h('div', { class: 'row between' }, h('strong', { text: '게임 리뷰' }), h('span', { class: 'tiny muted', text: '정확도' })));
      card.appendChild(h('div', { class: 'acc-row' }, sum('w'), sum('b')));
      card.appendChild(this.graph());
      const k = A.cursor;
      if (this.onMain(k) && k >= 1 && rv.classes[k]) {
        const cls = rv.classes[k], meta = CS.CLASSES[cls];
        const pBefore = this.pos(k - 1);
        const b = rv.best[k - 1];
        let bestSan = null;
        if (b && b !== A.ucis[k - 1]) { const bm = pBefore.parseUci(b); if (bm) bestSan = pBefore.san(bm); }
        card.appendChild(h('div', { class: 'review-move' },
          h('span', { class: 'badge t-' + meta.tone, text: meta.sym }),
          h('span', {}, `${A.sans[k - 1]} — ${meta.label}`),
          h('span', { class: 'coach-eval', text: CS.fmtEval(rv.evals[k]) }),
          bestSan ? h('div', { class: 'small' }, '최선: ', h('strong', { text: bestSan })) : null));
      }
      const nav = h('div', { class: 'row gap' },
        h('button', { type: 'button', class: 'btn small', onclick: () => this.jumpMistake(-1) }, '◀ 이전 실수'),
        h('button', { type: 'button', class: 'btn small', onclick: () => this.jumpMistake(1) }, '다음 실수 ▶'));
      card.appendChild(nav);
    },

    jumpMistake(dir) {
      const A = this.A, rv = A.review;
      if (!rv) return;
      const bad = new Set(['inaccuracy', 'mistake', 'blunder']);
      for (let k = A.cursor + dir; k >= 1 && k <= A.main.ucis.length; k += dir) {
        if (bad.has(rv.classes[k])) {
          if (!this.onMain(k)) this.restoreMain();
          this.goto(k);
          return;
        }
      }
      toast(dir > 0 ? '이후에는 실수가 없습니다.' : '이전에는 실수가 없습니다.');
    },

    graph() {
      const A = this.A, rv = A.review;
      const n = rv.evals.length - 1;
      const W = 300, H = 72;
      const ns = 'http://www.w3.org/2000/svg';
      const svg = document.createElementNS(ns, 'svg');
      svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
      svg.setAttribute('class', 'eval-graph');
      svg.setAttribute('preserveAspectRatio', 'none');
      const x = (k) => (n ? (k / n) * W : 0);
      const y = (k) => H - (CS.winPct(rv.evals[k]) / 100) * H;
      let d = `M0,${H} `;
      let last = 50;
      for (let k = 0; k <= n; k++) {
        const v = rv.evals[k] ? CS.winPct(rv.evals[k]) : last;
        last = v;
        d += `L${x(k).toFixed(1)},${(H - (v / 100) * H).toFixed(1)} `;
      }
      d += `L${W},${H} Z`;
      const bg = document.createElementNS(ns, 'rect');
      bg.setAttribute('width', W); bg.setAttribute('height', H); bg.setAttribute('class', 'g-bg');
      const area = document.createElementNS(ns, 'path');
      area.setAttribute('d', d); area.setAttribute('class', 'g-area');
      const mid = document.createElementNS(ns, 'line');
      mid.setAttribute('x1', 0); mid.setAttribute('x2', W); mid.setAttribute('y1', H / 2); mid.setAttribute('y2', H / 2); mid.setAttribute('class', 'g-mid');
      svg.append(bg, area, mid);
      for (let k = 1; k <= n; k++) {
        const cls = rv.classes[k];
        if (!['mistake', 'blunder', 'inaccuracy'].includes(cls) || !rv.evals[k]) continue;
        const c = document.createElementNS(ns, 'circle');
        c.setAttribute('cx', x(k)); c.setAttribute('cy', y(k)); c.setAttribute('r', cls === 'blunder' ? 3.2 : 2.6);
        c.setAttribute('class', 'g-dot t-' + CS.CLASSES[cls].tone);
        svg.appendChild(c);
      }
      if (this.onMain(A.cursor)) {
        const cur = document.createElementNS(ns, 'line');
        cur.setAttribute('x1', x(A.cursor)); cur.setAttribute('x2', x(A.cursor)); cur.setAttribute('y1', 0); cur.setAttribute('y2', H); cur.setAttribute('class', 'g-cur');
        svg.appendChild(cur);
      }
      svg.addEventListener('click', (e) => {
        const r = svg.getBoundingClientRect();
        const k = Math.round(((e.clientX - r.left) / r.width) * n);
        if (!this.onMain(Math.min(k, A.ucis.length))) this.restoreMain();
        this.goto(k);
      });
      return svg;
    },

    renderMoves() {
      const ui = this.ui, A = this.A;
      ui.moves.innerHTML = '';
      const classes = {};
      if (A.review && A.review.done) for (let k = 1; k <= A.ucis.length; k++) if (this.onMain(k) && A.review.classes[k]) classes[k] = A.review.classes[k];
      const list = CS.moveListEl(A.startFen, A.sans, { classes, current: A.cursor, onClick: (k) => this.goto(k), empty: '보드에서 수를 두거나 PGN을 불러오세요.' });
      ui.moves.appendChild(list);
      const cur = list.querySelector('.mv.cur');
      if (cur) requestAnimationFrame(() => { const top = cur.offsetTop - ui.moves.clientHeight / 2; ui.moves.scrollTop = Math.max(0, top); });
    },

    // ---------------------------------------------------------------- import/export
    openFen() {
      const ta = h('textarea', { class: 'input mono', rows: 3, placeholder: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1' });
      ta.value = this.pos().fen();
      const err = h('p', { class: 'small error-text' });
      openSheet('FEN', h('div', {}, h('p', { class: 'small muted', text: '현재 포지션의 FEN입니다. 다른 FEN을 붙여 넣으면 그 포지션을 불러옵니다.' }), ta, err), [
        { label: '복사', run: async () => { toast((await CS.copyText(this.pos().fen())) ? 'FEN을 복사했습니다.' : '복사하지 못했습니다.'); } },
        {
          label: '불러오기', tone: 'primary', run: (close) => {
            const v = R.validateFen(ta.value);
            if (!v.ok) { err.textContent = v.error; Sound.play('error'); return; }
            if (this.reviewRun) this.reviewRun.cancelled = true;
            this.reset(ta.value.trim());
            close();
            this.render(false);
          },
        },
      ], { focus: true });
    },

    openPgn() {
      const ta = h('textarea', { class: 'input mono', rows: 8, placeholder: '[Event "..."]\n\n1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 ...' });
      const file = h('input', { type: 'file', accept: '.pgn,.txt,application/x-chess-pgn,text/plain' });
      file.addEventListener('change', async () => {
        const f = file.files && file.files[0];
        if (f) ta.value = await f.text();
      });
      const err = h('p', { class: 'small error-text' });
      openSheet('PGN 불러오기', h('div', {}, ta, h('div', { class: 'row gap small' }, '파일: ', file), err), [
        { label: '취소', run: (close) => close() },
        {
          label: '불러오기', tone: 'primary', run: (close) => {
            try {
              const g = R.parsePgn(ta.value);
              if (this.reviewRun) this.reviewRun.cancelled = true;
              const hd = g.headers;
              const title = hd.White || hd.Black ? `${hd.White || '?'} vs ${hd.Black || '?'}${g.result && g.result !== '*' ? ' (' + g.result + ')' : ''}` : 'PGN 기보';
              this.setGame({ startFen: g.startFen, ucis: g.ucis, title, cursor: 0 });
              close();
              this.render(false);
              toast(`${g.ucis.length}수를 불러왔습니다.`);
            } catch (e) {
              err.textContent = e.message;
              Sound.play('error');
            }
          },
        },
      ], { focus: true });
    },

    async exportPgn() {
      const A = this.A;
      const rec = A.recordId ? CS.records.all().find((r) => r.id === A.recordId) : null;
      const pgn = rec && this.onMain(A.ucis.length) && A.ucis.length === rec.ucis.length ? CS.pgnFor(rec)
        : R.exportPgn({ headers: { Event: '분석', Site: 'Chess Studio PWA' }, startFen: A.startFen, sans: A.sans, result: '*' });
      const r = await CS.shareOrCopy('체스 기보 (PGN)', pgn);
      if (r === 'copied') toast('PGN을 클립보드에 복사했습니다.');
      else if (r === 'failed') {
        openSheet('PGN', h('textarea', { class: 'input mono', rows: 10, readonly: true }, pgn), [{ label: '닫기', run: (c) => c() }]);
      }
    },
  };

  CS.Analysis = An;
  An.load();

  CS.openAnalysis = function openAnalysis(game) {
    if (An.reviewRun) An.reviewRun.cancelled = true;
    An.reviewRun = null;
    An.setGame(game);
    CS.go('analysis');
  };

  CS.openReview = function openReview(recordId) {
    const rec = CS.records.all().find((r) => r.id === recordId);
    if (!rec) { toast('기록을 찾을 수 없습니다.'); return; }
    const info = CS.recordInfo(rec);
    CS.openAnalysis({
      startFen: rec.startFen, ucis: rec.ucis, recordId: rec.id, cursor: 0, orientation: info.orientation,
      title: `${info.vsTitle || info.white + ' vs ' + info.black} · ${info.res}`,
    });
    An.runReview();
  };

  CS.registerView({ id: 'analysis', label: '분석', icon: '🔍', mount: (m) => An.mount(m), unmount: () => An.unmount() });
})();
