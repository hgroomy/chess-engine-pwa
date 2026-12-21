/*
 * extras.js — puzzles, learning, records and settings.
 * Puzzles are checked against stored solutions (verified offline with Stockfish), so they
 * work without a network connection and without any engine on the device.
 */
(function () {
  'use strict';
  const CS = window.CS;
  const { h, $, store, toast, openSheet, closeSheet, confirmSheet, Sound } = CS;
  const R = window.ChessRules;
  const UI = window.ChessBoardUI;
  const PZ = window.CHESS_PUZZLES;
  const KN = window.CHESS_KNOWLEDGE;

  // ==================================================================
  // Puzzles
  // ==================================================================
  const Puzzles = {
    progress: store.get('cs5.puzzles', {}),
    cur: null, ui: null, timer: null,

    saveProgress() { store.set('cs5.puzzles', this.progress); },

    mount(main, arg) {
      this.main = main;
      if (arg && arg.id) this.open(arg.id);
      else if (this.cur) this.renderPuzzle();
      else this.renderList();
    },
    unmount() { clearTimeout(this.timer); this.ui = null; },

    renderList() {
      const main = this.main;
      main.innerHTML = '';
      this.ui = null;
      const solvedCount = PZ.PUZZLES.filter((p) => this.progress[p.id] && this.progress[p.id].solved).length;
      const wrap = h('section', { class: 'view list-view' },
        h('div', { class: 'page-head' }, h('h1', { text: '퍼즐' }), h('span', { class: 'muted', text: `${solvedCount} / ${PZ.PUZZLES.length} 해결` })),
        h('p', { class: 'muted small', text: '모든 퍼즐은 Stockfish로 정답을 검증했습니다. 인터넷 없이도 풀 수 있습니다.' }));
      for (const cat of PZ.CATEGORIES) {
        const list = PZ.PUZZLES.filter((p) => p.cat === cat.id);
        if (!list.length) continue;
        const done = list.filter((p) => this.progress[p.id] && this.progress[p.id].solved).length;
        const grid = h('div', { class: 'card-grid' });
        for (const p of list) {
          const st = this.progress[p.id];
          grid.appendChild(h('button', { type: 'button', class: 'tile' + (st && st.solved ? ' solved' : ''), onclick: () => this.open(p.id) },
            UI.miniBoard(p.fen, { orientation: p.side === 'w' ? 'white' : 'black' }),
            h('div', { class: 'tile-title', text: p.title }),
            h('div', { class: 'tile-sub', text: (p.side === 'w' ? '백' : '흑') + ' 차례' + (st && st.solved ? ' · ✓ 해결' : '') })));
        }
        wrap.append(h('div', { class: 'section-head' }, h('h2', { text: cat.label }), h('span', { class: 'muted small', text: `${done}/${list.length}` })), grid);
      }
      main.appendChild(wrap);
    },

    open(id) {
      const pz = PZ.PUZZLES.find((p) => p.id === id);
      if (!pz) return;
      this.cur = { pz, pos: new R.Position(pz.fen), step: 0, state: 'play', mistakes: 0, hint: false };
      if (CS.currentView() && CS.currentView().id !== 'puzzles') { CS.go('puzzles'); return; }
      this.renderPuzzle();
    },

    goalText(pz) {
      const side = pz.side === 'w' ? '백' : '흑';
      if (pz.goal === 'mate') return `${side} 차례 · ${pz.mateIn}수 만에 체크메이트하세요`;
      return `${side} 차례 · 기물을 얻는 최선의 수를 찾으세요`;
    },

    renderPuzzle() {
      const main = this.main;
      const c = this.cur;
      main.innerHTML = '';
      const boardEl = h('div', { class: 'board' });
      const status = h('div', { class: 'card status-card' });
      const root = h('section', { class: 'view play puzzle' },
        h('div', { class: 'stage' }, h('div', { class: 'board-row' }, h('div', { class: 'board-holder' }, boardEl))),
        h('aside', { class: 'panel' },
          h('div', { class: 'card' },
            h('button', { type: 'button', class: 'link', onclick: () => { this.cur = null; this.renderList(); } }, '← 퍼즐 목록'),
            h('div', { class: 'info-title', text: c.pz.title }),
            h('div', { class: 'small muted', text: this.goalText(c.pz) })),
          status,
          h('div', { class: 'actions' },
            h('button', { type: 'button', class: 'btn', 'data-act': 'hint', onclick: () => this.hint() }, '힌트'),
            h('button', { type: 'button', class: 'btn', 'data-act': 'show', onclick: () => this.showSolution() }, '정답 보기'),
            h('button', { type: 'button', class: 'btn', onclick: () => this.open(c.pz.id) }, '다시'),
            h('button', { type: 'button', class: 'btn primary', onclick: () => this.next() }, '다음 퍼즐'),
            h('button', { type: 'button', class: 'btn', onclick: () => CS.openAnalysis({ startFen: c.pz.fen, ucis: c.pz.solution.slice(0, c.step), title: '퍼즐: ' + c.pz.title, cursor: c.step }) }, '분석판에서 보기'))));
      main.appendChild(root);
      const board = CS.makeBoard(boardEl, { orientation: c.pz.side === 'w' ? 'white' : 'black', onMove: (f, t, p) => this.userMove(f, t, p) });
      this.ui = { root, board, status };
      this.renderState(false);
    },

    renderState(animate) {
      const ui = this.ui, c = this.cur;
      if (!ui) return;
      const pos = c.pos;
      ui.board.setPosition(UI.placementOf(pos), { lastMove: CS.lastMoveOf(pos), check: CS.checkSquare(pos), animate });
      const userTurn = c.state === 'play' && (pos.side === R.WHITE) === (c.pz.side === 'w');
      ui.board.setMovable(userTurn ? { color: c.pz.side === 'w' ? 'white' : 'black', dests: UI.destsOf(pos, R) } : null);
      const exp = c.pz.solution[c.step];
      ui.board.setHighlights(c.hint && c.state === 'play' && exp ? [exp.slice(0, 2)] : []);
      ui.status.innerHTML = '';
      const msg = {
        play: c.step === 0 ? '수를 두어 보세요.' : '좋습니다! 계속하세요.',
        wrong: '아쉽네요. 다른 수를 찾아보세요.',
        solved: c.mistakes ? '해결했습니다! (실수 ' + c.mistakes + '회)' : '완벽합니다! 한 번에 해결했습니다. 🎉',
        shown: '정답을 확인했습니다.',
        reply: '상대가 응수합니다…',
      }[c.state];
      ui.status.appendChild(h('div', { class: 'status-line ' + ({ solved: 'win', wrong: 'error', shown: '' }[c.state] || 'turn'), text: msg }));
      if (c.state === 'solved' || c.state === 'shown') {
        ui.status.appendChild(h('p', { class: 'small', text: '정답: ' + c.pz.sans.join(' ') }));
      }
      ui.root.querySelector('[data-act="hint"]').disabled = c.state !== 'play';
      ui.root.querySelector('[data-act="show"]').disabled = c.state === 'solved' || c.state === 'shown';
    },

    userMove(from, to, promo) {
      const c = this.cur;
      if (!c || c.state !== 'play') return false;
      const m = c.pos.parseUci(from + to + (promo || ''));
      if (!m) return false;
      const uci = R.moveToUci(m);
      const exp = c.pz.solution[c.step];
      const userMovesLeft = Math.ceil((c.pz.solution.length - c.step) / 2);
      let correct = uci === exp;
      if (!correct && c.pz.goal === 'mate' && userMovesLeft === 1) {
        const t = c.pos.clone(); t.play(m);
        correct = t.status().reason === 'checkmate';
      }
      c.pos.play(m);
      CS.moveSound(c.pos);
      if (!correct) {
        c.mistakes++;
        c.state = 'wrong';
        this.renderState(true);
        Sound.play('error');
        this.timer = setTimeout(() => {
          if (this.cur !== c) return;
          c.pos.undo();
          c.state = 'play';
          this.renderState(true);
        }, 900);
        return true;
      }
      c.step++;
      c.hint = false;
      if (c.step >= c.pz.solution.length || c.pos.status().over) { this.solved(); return true; }
      c.state = 'reply';
      this.renderState(true);
      this.timer = setTimeout(() => {
        if (this.cur !== c) return;
        const rm = c.pos.parseUci(c.pz.solution[c.step]);
        if (rm) { c.pos.play(rm); CS.moveSound(c.pos); }
        c.step++;
        c.state = 'play';
        if (c.step >= c.pz.solution.length) { this.solved(); return; }
        this.renderState(true);
      }, 520);
      return true;
    },

    solved() {
      const c = this.cur;
      c.state = 'solved';
      const prev = this.progress[c.pz.id] || {};
      this.progress[c.pz.id] = { solved: true, ts: Date.now(), firstTry: prev.solved ? prev.firstTry : c.mistakes === 0 };
      this.saveProgress();
      Sound.play('success');
      this.renderState(true);
    },

    hint() {
      const c = this.cur;
      if (!c || c.state !== 'play') return;
      c.hint = true;
      const exp = c.pz.solution[c.step];
      const p = c.pos.pieceAt(exp.slice(0, 2));
      const names = { 1: '폰을', 2: '나이트를', 3: '비숍을', 4: '룩을', 5: '퀸을', 6: '킹을' };
      toast(`힌트: ${names[p & 7] || '기물을'} 움직여 보세요. ${c.pz.hint || ''}`.trim());
      this.renderState(false);
    },

    showSolution() {
      const c = this.cur;
      if (!c || c.state === 'solved' || c.state === 'shown') return;
      clearTimeout(this.timer);
      c.pos = new R.Position(c.pz.fen);
      c.step = 0;
      c.state = 'shown';
      this.renderState(false);
      const stepOnce = () => {
        if (this.cur !== c || c.step >= c.pz.solution.length) return;
        const m = c.pos.parseUci(c.pz.solution[c.step]);
        if (m) { c.pos.play(m); CS.moveSound(c.pos); }
        c.step++;
        this.renderState(true);
        this.timer = setTimeout(stepOnce, 750);
      };
      this.timer = setTimeout(stepOnce, 400);
    },

    next() {
      const list = PZ.PUZZLES;
      const i = this.cur ? list.findIndex((p) => p.id === this.cur.pz.id) : -1;
      for (let k = 1; k <= list.length; k++) {
        const p = list[(i + k) % list.length];
        if (!(this.progress[p.id] && this.progress[p.id].solved)) { this.open(p.id); return; }
      }
      this.open(list[(i + 1) % list.length].id);
    },
  };
  CS.Puzzles = Puzzles;
  CS.registerView({ id: 'puzzles', label: '퍼즐', icon: '🧩', mount: (m, a) => Puzzles.mount(m, a), unmount: () => Puzzles.unmount() });

  // ==================================================================
  // Learn
  // ==================================================================
  const Learn = {
    cat: 'rules',
    mount(main) {
      const wrap = h('section', { class: 'view list-view' },
        h('div', { class: 'page-head' }, h('h1', { text: '배우기' })));
      wrap.appendChild(h('div', { class: 'card principles' },
        h('h2', { text: '꼭 기억할 원칙' }),
        h('ol', {}, KN.principles.map((p) => h('li', { text: p })))));
      const chips = h('div', { class: 'chips' });
      const grid = h('div', { class: 'card-grid' });
      const paint = () => {
        chips.innerHTML = '';
        for (const c of KN.categories) {
          chips.appendChild(h('button', { type: 'button', class: 'chip' + (this.cat === c.id ? ' active' : ''), onclick: () => { this.cat = c.id; paint(); } }, c.label));
        }
        grid.innerHTML = '';
        for (const it of KN.items.filter((x) => x.cat === this.cat)) {
          const fen = it.fen ? it.fen : this.finalFen(it);
          grid.appendChild(h('button', { type: 'button', class: 'tile', onclick: () => this.openItem(it) },
            UI.miniBoard(fen, { orientation: 'white', highlight: it.highlight }),
            h('div', { class: 'tile-title', text: it.title }),
            h('div', { class: 'tile-sub', text: it.tag || '' })));
        }
      };
      paint();
      wrap.append(chips, grid);
      main.appendChild(wrap);
    },
    unmount() {},

    moves(it) {
      const p = new R.Position(it.fen || KN.START);
      const ucis = [];
      for (const san of (it.play || '').split(' ').filter(Boolean)) {
        const m = p.parseSan(san);
        if (!m) break;
        ucis.push(R.moveToUci(m));
        p.play(m);
      }
      return { ucis, final: p };
    },
    finalFen(it) { return this.moves(it).final.fen(); },

    openItem(it) {
      const startFen = it.fen || KN.START;
      const { ucis } = this.moves(it);
      let k = it.fen ? 0 : ucis.length;
      const boardEl = h('div', { class: 'board' });
      const counter = h('span', { class: 'small muted' });
      const content = h('div', { class: 'lesson' },
        h('div', { class: 'lesson-board' }, boardEl),
        ucis.length ? h('div', { class: 'row gap center' },
          h('button', { type: 'button', class: 'btn icon', onclick: () => { k = 0; draw(); } }, '⏮'),
          h('button', { type: 'button', class: 'btn icon', onclick: () => { k = Math.max(0, k - 1); draw(); } }, '◀'),
          counter,
          h('button', { type: 'button', class: 'btn icon', onclick: () => { k = Math.min(ucis.length, k + 1); draw(); } }, '▶'),
          h('button', { type: 'button', class: 'btn icon', onclick: () => { k = ucis.length; draw(); } }, '⏭')) : null,
        it.play ? h('p', { class: 'mono small', text: it.play }) : null,
        h('p', { class: 'sheet-text', text: it.desc }));
      const board = CS.makeBoard(boardEl, { orientation: startFen.split(' ')[1] === 'b' && it.cat !== 'opening' ? 'black' : 'white' });
      const draw = () => {
        const p = CS.posAt(startFen, ucis, k);
        board.setPosition(UI.placementOf(p), { lastMove: CS.lastMoveOf(p), check: CS.checkSquare(p), animate: true });
        board.setArrows(k === 0 ? (it.arrows || []).map((a) => ({ from: a[0], to: a[1], color: 'green' })) : []);
        board.setHighlights(k === 0 ? it.highlight || [] : []);
        if (k > 0) CS.moveSound(p);
        counter.textContent = `${k} / ${ucis.length}`;
      };
      draw();
      openSheet(it.title, content, [
        { label: '분석판에서 열기', run: (close) => { close(); CS.openAnalysis({ startFen, ucis, title: it.title, cursor: k }); } },
        { label: '닫기', tone: 'primary', run: (close) => close() },
      ], { wide: true });
    },
  };
  CS.registerView({ id: 'learn', label: '배우기', icon: '📘', mount: (m) => Learn.mount(m), unmount: () => Learn.unmount() });

  // ==================================================================
  // Records
  // ==================================================================
  const Records = {
    filter: 'all',
    mount(main) {
      this.main = main;
      this.render();
    },
    unmount() {},
    render() {
      const main = this.main;
      main.innerHTML = '';
      const all = CS.records.all();
      const modeOf = (r) => r.mode || 'ai';
      const recs = this.filter === 'all' ? all : all.filter((r) => modeOf(r) === this.filter);
      const wrap = h('section', { class: 'view list-view' }, h('div', { class: 'page-head' }, h('h1', { text: '기록' })));
      const g = CS.Play.g;
      if (g && !g.over) {
        const what = g.mode === 'local' ? `2인 대국 · ${g.names.w} vs ${g.names.b}` : `${CS.levelById(g.level).label}(${CS.levelById(g.level).elo})와 대국`;
        wrap.appendChild(h('div', { class: 'card row between' },
          h('div', {}, h('strong', { text: '진행 중인 대국' }), h('div', { class: 'small muted', text: `${what} · ${g.sans.length}수` })),
          h('button', { type: 'button', class: 'btn primary small', onclick: () => CS.go('play') }, '이어서 두기')));
      }
      if (all.some((r) => modeOf(r) !== 'ai')) {
        const chips = h('div', { class: 'chips' });
        for (const [id, label] of [['all', '전체'], ['ai', 'AI'], ['online', '온라인'], ['local', '2인']]) {
          const n = id === 'all' ? all.length : all.filter((r) => modeOf(r) === id).length;
          chips.appendChild(h('button', { type: 'button', class: 'chip' + (this.filter === id ? ' active' : ''), onclick: () => { this.filter = id; this.render(); } }, `${label} ${n}`));
        }
        wrap.appendChild(chips);
      }
      // stats (games with a "me": AI and online)
      const mine = recs.filter((r) => r.outcome === 'win' || r.outcome === 'draw' || r.outcome === 'loss');
      const total = recs.length;
      const w = mine.filter((r) => r.outcome === 'win').length, d = mine.filter((r) => r.outcome === 'draw').length, l = mine.length - w - d;
      const best = recs.filter((r) => modeOf(r) === 'ai' && r.outcome === 'win').reduce((m, r) => Math.max(m, r.level || 0), 0);
      wrap.appendChild(h('div', { class: 'stats' },
        h('div', { class: 'stat' }, h('div', { class: 'stat-val', text: String(total) }), h('div', { class: 'stat-label', text: '대국' })),
        h('div', { class: 'stat' }, h('div', { class: 'stat-val win', text: String(w) }), h('div', { class: 'stat-label', text: '승' })),
        h('div', { class: 'stat' }, h('div', { class: 'stat-val', text: String(d) }), h('div', { class: 'stat-label', text: '무' })),
        h('div', { class: 'stat' }, h('div', { class: 'stat-val loss', text: String(l) }), h('div', { class: 'stat-label', text: '패' })),
        h('div', { class: 'stat' }, h('div', { class: 'stat-val', text: best ? CS.levelById(best).label : '-' }), h('div', { class: 'stat-label', text: '이긴 최고 단계' }))));
      if (total) {
        const table = h('table', { class: 'level-table' }, h('thead', {}, h('tr', {}, h('th', { text: '단계' }), h('th', { text: '승' }), h('th', { text: '무' }), h('th', { text: '패' }))));
        const tb = h('tbody');
        for (const lv of CS.LEVELS) {
          const rs = recs.filter((r) => modeOf(r) === 'ai' && r.level === lv.id);
          if (!rs.length) continue;
          tb.appendChild(h('tr', {}, h('td', { text: `L${lv.id} ${lv.label}` }),
            h('td', { text: String(rs.filter((r) => r.outcome === 'win').length) }),
            h('td', { text: String(rs.filter((r) => r.outcome === 'draw').length) }),
            h('td', { text: String(rs.filter((r) => r.outcome === 'loss').length) })));
        }
        table.appendChild(tb);
        if (tb.children.length) wrap.appendChild(h('div', { class: 'card' }, h('h2', { text: '단계별 전적 (AI)' }), table));
      }
      const list = h('div', { class: 'rec-list' });
      if (!total) list.appendChild(h('p', { class: 'muted', text: this.filter === 'all' ? '아직 끝난 대국이 없습니다. 대국 탭에서 AI와 첫 게임을 두어 보세요!' : '이 종류의 대국 기록이 없습니다.' }));
      for (const r of recs) {
        const info = CS.recordInfo(r);
        const acc = r.mode === 'local' ? null : r.reviewAcc ? r.reviewAcc[r.userColor] : r.coachAcc;
        const meta = [CS.fmtDate(r.date), CS.REASON_TEXT[r.reason] || r.reason, `${Math.ceil(r.sans.length / 2)}수`];
        if (info.extra) meta.push(info.extra);
        if (acc !== null && acc !== undefined) meta.push('정확도 ' + acc + '%');
        list.appendChild(h('div', { class: 'card rec' },
          h('div', { class: 'rec-main' },
            h('span', { class: 'res ' + info.badge[0], text: info.badge[1] }),
            h('div', {},
              h('div', { class: 'rec-title', text: info.title }),
              h('div', { class: 'small muted', text: meta.join(' · ') }))),
          h('div', { class: 'rec-actions' },
            h('button', { type: 'button', class: 'btn small primary', onclick: () => CS.openReview(r.id) }, '리뷰'),
            h('button', { type: 'button', class: 'btn small', onclick: async () => { const res = await CS.shareOrCopy('체스 기보', CS.pgnFor(r)); if (res === 'copied') toast('PGN을 복사했습니다.'); } }, 'PGN'),
            h('button', { type: 'button', class: 'btn small danger-text', onclick: async () => { if (await confirmSheet('기록 삭제', '이 대국 기록을 삭제할까요?', '삭제', 'danger')) { CS.records.remove(r.id); this.render(); } } }, '삭제'))));
      }
      wrap.appendChild(list);
      if (total) {
        wrap.appendChild(h('div', { class: 'actions' },
          h('button', { type: 'button', class: 'btn', onclick: async () => { const all = CS.records.all().map((r) => CS.pgnFor(r)).join('\n'); const res = await CS.shareOrCopy('체스 기보 모음', all); if (res === 'copied') toast('전체 PGN을 복사했습니다.'); } }, '전체 PGN 내보내기'),
          h('button', { type: 'button', class: 'btn danger-text', onclick: async () => { if (await confirmSheet('기록 모두 삭제', '모든 대국 기록을 삭제합니다. 되돌릴 수 없습니다.', '모두 삭제', 'danger')) { CS.records.clear(); this.render(); } } }, '기록 모두 삭제')));
      }
      main.appendChild(wrap);
    },
  };
  CS.registerView({ id: 'records', label: '기록', icon: '📊', mount: (m) => Records.mount(m), unmount: () => Records.unmount() });

  // ==================================================================
  // Settings
  // ==================================================================
  CS.openSettings = function openSettings() {
    const s = CS.settings;
    const endpoint = h('input', { class: 'input mono', type: 'url', value: s.endpoint, autocomplete: 'off', spellcheck: 'false' });
    const apiKey = h('input', { class: 'input mono', type: 'password', value: s.apiKey, placeholder: '비워 두어도 됩니다', autocomplete: 'off' });
    const testOut = h('div', { class: 'small test-out' });
    const online = h('input', { class: 'input mono', type: 'url', value: s.onlineEndpoint || '', placeholder: CS.Online ? CS.Online.defaultEndpoint() : '', autocomplete: 'off', spellcheck: 'false' });
    const onlineOut = h('div', { class: 'small test-out' });
    const applyServer = () => {
      s.endpoint = endpoint.value.trim() || CS.DEFAULTS.endpoint;
      s.apiKey = apiKey.value.trim();
      s.onlineEndpoint = online.value.trim();
      CS.saveSettings();
      CS.engine.configure({ endpoint: s.endpoint, apiKey: s.apiKey });
    };
    const testOnline = async () => {
      applyServer();
      onlineOut.className = 'small test-out';
      onlineOut.textContent = '연결 중…';
      try {
        const r = await CS.Online.ping();
        onlineOut.className = 'small test-out ok';
        onlineOut.textContent = `✓ 연결 성공 · chess-online ${r.version}${r.region ? ' · ' + r.region : ''} · DB ${r.db ? '정상' : '오류'} · ${r.ms}ms`;
        if (!r.db) onlineOut.className = 'small test-out bad';
      } catch (e) {
        onlineOut.className = 'small test-out bad';
        onlineOut.textContent = '✗ ' + e.message;
      }
    };
    const test = async () => {
      applyServer();
      testOut.className = 'small test-out';
      testOut.textContent = '연결 중… (서버 엔진을 깨우는 중일 수 있습니다)';
      const t0 = Date.now();
      try {
        const info = await CS.warm(true, true);
        const ms = Date.now() - t0;
        testOut.className = 'small test-out ok';
        testOut.textContent = `✓ 연결 성공 · ${info.engineName || info.engine} · API ${info.version} · ${ms}ms` + (info.engineReady === false ? ` · 엔진 오류: ${info.engineError}` : '');
      } catch (e) {
        testOut.className = 'small test-out bad';
        testOut.textContent = '✗ ' + e.message;
      }
    };
    const toggle = (key, label, after) => h('label', { class: 'switch-row' }, h('span', { text: label }),
      h('input', { type: 'checkbox', class: 'switch', checked: !!s[key], onchange: (e) => { s[key] = e.target.checked; CS.saveSettings(); if (after) after(); } }));
    const select = (key, label, options, after) => h('label', { class: 'field' }, h('span', { class: 'field-label', text: label }),
      h('select', { class: 'input', onchange: (e) => { s[key] = e.target.value; CS.saveSettings(); if (after) after(); } }, options.map(([v, t]) => h('option', { value: v, selected: s[key] === v, text: t }))));
    const rerender = () => { const v = CS.currentView(); if (v) CS.go(v.id); };
    const content = h('div', { class: 'settings' },
      h('h3', { text: '서버 엔진' }),
      h('p', { class: 'small muted', text: 'AI 수·힌트·분석은 모두 이 주소의 서버(Supabase Edge Function, Stockfish 19)에서 계산합니다. 기기에서는 엔진을 돌리지 않습니다.' }),
      h('label', { class: 'field' }, h('span', { class: 'field-label', text: '서버 주소' }), endpoint),
      h('label', { class: 'field' }, h('span', { class: 'field-label', text: 'API 키 (선택)' }), apiKey),
      h('div', { class: 'row gap' },
        h('button', { type: 'button', class: 'btn primary small', onclick: test }, '연결 테스트'),
        h('button', { type: 'button', class: 'btn small', onclick: () => { endpoint.value = CS.DEFAULTS.endpoint; apiKey.value = ''; applyServer(); toast('기본 서버로 되돌렸습니다.'); } }, '기본값')),
      testOut,
      h('h3', { text: '온라인 대국 서버' }),
      h('p', { class: 'small muted', text: '매칭·친구 방은 이 주소의 서버(Supabase Edge Function chess-online)가 처리합니다. 비워 두면 기본 서버를 씁니다.' }),
      h('label', { class: 'field' }, h('span', { class: 'field-label', text: '온라인 서버 주소' }), online),
      h('div', { class: 'row gap' },
        h('button', { type: 'button', class: 'btn primary small', onclick: testOnline }, '온라인 연결 테스트'),
        h('button', { type: 'button', class: 'btn small', onclick: () => { online.value = ''; applyServer(); toast('기본 온라인 서버로 되돌렸습니다.'); } }, '기본값')),
      onlineOut,
      h('h3', { text: '화면' }),
      select('theme', '테마', [['auto', '시스템 설정 따르기'], ['light', '라이트'], ['dark', '다크']], () => CS.applyTheme()),
      select('boardTheme', '보드 색상', [['green', '그린'], ['brown', '브라운 (나무)'], ['blue', '블루'], ['gray', '그레이']], () => CS.applyTheme()),
      toggle('coords', '좌표 표시', rerender),
      toggle('animation', '이동 애니메이션', rerender),
      toggle('showLegal', '둘 수 있는 칸 표시', rerender),
      toggle('autoQueen', '항상 퀸으로 승급', rerender),
      h('h3', { text: '대국' }),
      toggle('coach', '코치 (내 수 평가)', rerender),
      toggle('boardBadges', '판 위에 수 평가 표시 (기물 옆 아이콘)', rerender),
      toggle('evalBar', '평가 막대 표시 (대국 중)', rerender),
      toggle('sound', '효과음', () => { CS.Sound.enabled = s.sound; }),
      h('h3', { text: '데이터' }),
      h('div', { class: 'row gap' },
        h('button', {
          type: 'button', class: 'btn small danger-text', onclick: async () => {
            closeSheet();
            await new Promise((r) => setTimeout(r, 260));
            if (await confirmSheet('모든 데이터 초기화', '설정·대국 기록·퍼즐 진행도·진행 중인 대국을 모두 지웁니다. 온라인 계정(이름·레이팅)은 유지됩니다.', '초기화', 'danger')) {
              for (const k of ['cs5.settings', 'cs5.records', 'cs5.puzzles', 'cs5.game', 'cs5.analysis', 'cs5.view']) store.del(k);
              location.reload();
            }
          },
        }, '모든 데이터 초기화')),
      h('h3', { text: '정보' }),
      h('p', { class: 'small muted' }, `체스 스튜디오 v${CS.VERSION} · 서버 엔진: Stockfish 19 (GPLv3, `, h('a', { href: 'https://github.com/official-stockfish/Stockfish', target: '_blank', rel: 'noopener', text: '소스' }), ', ', h('a', { href: 'https://github.com/nmrugg/stockfish.js', target: '_blank', rel: 'noopener', text: 'stockfish.js' }), ')'));
    openSheet('설정', content, [{ label: '닫기', tone: 'primary', run: (close) => { applyServer(); close(); } }], { wide: true, onClose: applyServer });
  };
})();
