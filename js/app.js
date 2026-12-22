/*
 * app.js — Chess Studio v5 core: settings, server status, router and the
 * play-vs-AI controller/view. The AI and every evaluation come from the server.
 */
(function () {
  'use strict';
  const CS = window.CS;
  const { h, $, $$, store, toast, openSheet, closeSheet, confirmSheet, Sound } = CS;
  const R = window.ChessRules;
  const UI = window.ChessBoardUI;
  const { EngineClient, DEFAULT_ENDPOINT } = window.ChessEngineClient;
  const Book = window.OpeningBook;

  const VERSION = '5.1.1';
  const HINT_MS = 1000, HINT_LINES = 3;   // server analysis behind a hint (see Play.hint)
  CS.VERSION = VERSION;
  CS.R = R;

  // ------------------------------------------------------------------ levels (mirror of the server ladder)
  const LEVELS = [
    { id: 1, label: '입문', elo: 400, kind: 'human', desc: '체스를 막 배운 단계 · 기물을 자주 놓침' },
    { id: 2, label: '초보', elo: 700, kind: 'human', desc: '규칙은 알지만 전술을 자주 놓침' },
    { id: 3, label: '초급', elo: 1000, kind: 'human', desc: '간단한 전술은 보지만 실수가 남아 있음' },
    { id: 4, label: '중급', elo: 1350, kind: 'elo', desc: '기본기가 갖춰진 동호인' },
    { id: 5, label: '중상급', elo: 1600, kind: 'elo', desc: '전술과 계획을 함께 쓰는 동호인' },
    { id: 6, label: '클럽', elo: 1800, kind: 'elo', desc: '강한 클럽 플레이어' },
    { id: 7, label: '상급', elo: 2000, kind: 'elo', desc: '대회 상위권 아마추어' },
    { id: 8, label: '전문가', elo: 2200, kind: 'elo', desc: '캔디데이트 마스터 수준' },
    { id: 9, label: '마스터', elo: 2400, kind: 'elo', desc: '인터내셔널 마스터 수준' },
    { id: 10, label: '그랜드마스터', elo: 2700, kind: 'elo', desc: '프로 그랜드마스터 수준' },
    { id: 11, label: '슈퍼 GM', elo: 3000, kind: 'elo', desc: '세계 최정상급을 넘어서는 수준' },
    { id: 12, label: 'Stockfish 최강', elo: 3500, kind: 'full', desc: 'Stockfish 19 최대 강도 (추정 3400~3500+)' },
  ];
  CS.LEVELS = LEVELS;
  CS.levelById = (id) => LEVELS.find((l) => l.id === Number(id)) || LEVELS[3];

  const TIME_CONTROLS = [
    { id: 'none', label: '시간 제한 없음', base: 0, inc: 0 },
    { id: '3+2', label: '3분 + 2초', base: 180000, inc: 2000 },
    { id: '5+0', label: '5분', base: 300000, inc: 0 },
    { id: '10+0', label: '10분', base: 600000, inc: 0 },
    { id: '15+10', label: '15분 + 10초', base: 900000, inc: 10000 },
    { id: '30+0', label: '30분', base: 1800000, inc: 0 },
  ];

  // ------------------------------------------------------------------ settings
  CS.TIME_CONTROLS = TIME_CONTROLS;
  const DEFAULTS = {
    endpoint: DEFAULT_ENDPOINT, apiKey: '', theme: 'auto', boardTheme: 'green',
    coords: true, animation: true, sound: true, showLegal: true, autoQueen: false,
    coach: true, boardBadges: true, evalBar: true, level: 4, color: 'w', time: 'none',
    mode: 'ai', localOrient: 'fixed', localNames: { w: '', b: '' }, onlineEndpoint: '',
  };
  const settings = Object.assign({}, DEFAULTS, store.get('cs5.settings', {}));
  if (!settings.endpoint) settings.endpoint = DEFAULT_ENDPOINT;
  CS.settings = settings;
  CS.DEFAULTS = DEFAULTS;
  CS.saveSettings = () => store.set('cs5.settings', settings);
  Sound.enabled = settings.sound;

  const engine = new EngineClient({ endpoint: settings.endpoint, apiKey: settings.apiKey });
  CS.engine = engine;

  // ------------------------------------------------------------------ theme
  function applyTheme() {
    let t = settings.theme;
    if (t !== 'light' && t !== 'dark') t = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    document.documentElement.dataset.theme = t;
    document.documentElement.dataset.board = settings.boardTheme || 'green';
    const meta = $('meta[name="theme-color"]');
    if (meta) meta.content = t === 'dark' ? '#111418' : '#f4f1ea';
  }
  CS.applyTheme = applyTheme;
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);

  // ------------------------------------------------------------------ server status chip
  const STATE_TEXT = { unknown: '서버 대기', connecting: '연결 중…', online: '서버 연결됨', offline: '오프라인', error: '서버 오류' };
  function renderStatus() {
    const el = $('#net');
    if (!el) return;
    el.dataset.state = engine.state;
    el.querySelector('.net-text').textContent = STATE_TEXT[engine.state] || engine.state;
    el.title = engine.lastError ? engine.lastError : (engine.lastLatency ? `응답 ${engine.lastLatency}ms` : '');
  }
  engine.onState(renderStatus);

  let warmPromise = null;
  /**
   * Checks that the engine server answers (status light). Each search request runs on a fresh
   * server worker, so loading Stockfish ahead of time would not make the next move faster:
   * only the settings connection test (full) asks the server to load the engine.
   */
  CS.warm = function warm(force, full) {
    if (warmPromise && !force) return warmPromise;
    warmPromise = engine.info({ warm: !!full }).catch((e) => { warmPromise = null; throw e; });
    warmPromise.catch(() => {});
    return warmPromise;
  };

  // ------------------------------------------------------------------ shared chess helpers
  CS.posAt = function posAt(startFen, ucis, ply) {
    const p = new R.Position(startFen);
    const n = ply === undefined ? ucis.length : Math.min(ply, ucis.length);
    for (let i = 0; i < n; i++) {
      const m = p.parseUci(ucis[i]);
      if (!m) break;
      p.play(m);
    }
    return p;
  };

  CS.checkSquare = function checkSquare(pos) {
    if (!pos.inCheck()) return null;
    return R.sqName(pos.kingSq[pos.side]);
  };

  CS.lastMoveOf = function lastMoveOf(pos) {
    const m = pos.lastMove();
    return m ? [R.sqName(R.mFrom(m)), R.sqName(R.mTo(m))] : null;
  };

  /** Sound for the move that was just played on pos. */
  CS.moveSound = function moveSound(pos) {
    const m = pos.lastMove();
    if (!m) return;
    if (pos.inCheck()) Sound.play('check');
    else if (R.mCastle(m)) Sound.play('castle');
    else if (R.mCap(m) || R.mEP(m)) Sound.play('capture');
    else Sound.play('move');
  };

  const START_COUNT = { 1: 8, 2: 2, 3: 2, 4: 2, 5: 1 };
  const VAL = { 1: 1, 2: 3, 3: 3, 4: 5, 5: 9 };
  /** Captured pieces and material balance (from piece counts on the board). */
  CS.material = function material(pos) {
    const cnt = { w: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 }, b: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 } };
    for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) {
      const p = pos.sq[(r << 4) | f];
      if (!p || (p & 7) === 6) continue;
      cnt[p >= 9 ? 'b' : 'w'][p & 7]++;
    }
    const lost = (side) => {
      const out = [];
      for (const t of [5, 4, 3, 2, 1]) for (let i = cnt[side][t]; i < START_COUNT[t]; i++) out.push(t);
      return out;
    };
    let w = 0, b = 0;
    for (const t of [1, 2, 3, 4, 5]) { w += cnt.w[t] * VAL[t]; b += cnt.b[t] * VAL[t]; }
    return { capturedByWhite: lost('b'), capturedByBlack: lost('w'), diff: w - b };
  };

  CS.capturedEl = function capturedEl(types, isWhitePieces, plus) {
    const wrap = h('div', { class: 'captured' });
    for (const t of types) wrap.appendChild(h('span', { class: 'pc mini p' + (isWhitePieces ? t : t + 8) }));
    if (plus > 0) wrap.appendChild(h('span', { class: 'plus', text: '+' + plus }));
    return wrap;
  };

  CS.makeBoard = function makeBoard(el, opts = {}) {
    return new UI.ChessBoard(el, Object.assign({
      coordinates: settings.coords, animation: settings.animation,
      showLegal: settings.showLegal, autoQueen: settings.autoQueen,
    }, opts));
  };

  CS.REASON_TEXT = {
    checkmate: '체크메이트', stalemate: '스테일메이트', insufficient: '기물 부족 무승부', threefold: '3회 동형반복',
    fifty: '50수 규칙', resign: '기권', timeout: '시간 초과', 'timeout-draw': '시간 초과 (상대 메이트 불가)', agreement: '합의 무승부',
    abandon: '상대 이탈', aborted: '대국 취소', cancelled: '방 닫힘',
  };

  /** Short eval for the narrow bar: "0.3", "12", "M3" (the side of the bar shows who is ahead). */
  function evalBarText(ev) {
    if (!ev) return '';
    if (ev.mate !== null && ev.mate !== undefined) return ev.mate === 0 ? '#' : 'M' + Math.abs(ev.mate);
    if (typeof ev.cp !== 'number') return '';
    const v = Math.abs(ev.cp) / 100;
    return v >= 10 ? String(Math.round(v)) : v.toFixed(1);
  }

  /** Eval bar widget update. el: .evalbar */
  CS.setEvalBar = function setEvalBar(el, ev, orientation) {
    if (!el) return;
    const fill = el.querySelector('.evalbar-fill');
    const text = el.querySelector('.evalbar-text');
    const w = ev ? CS.winPct(ev) : 50;
    el.classList.toggle('flipped', orientation === 'black');
    fill.style.height = w + '%';
    text.textContent = evalBarText(ev);
    el.classList.toggle('white-ahead', w >= 50);
  };

  CS.evalBarEl = () => h('div', { class: 'evalbar', 'aria-hidden': 'true' }, h('div', { class: 'evalbar-fill' }), h('span', { class: 'evalbar-text' }));

  /** Move list with optional badges. classes: {ply: cls}; onClick(ply) */
  CS.moveListEl = function moveListEl(startFen, sans, opts = {}) {
    const start = new R.Position(startFen);
    let num = start.fullmove, white = start.side === R.WHITE;
    const list = h('div', { class: 'movelist' });
    let row = null;
    sans.forEach((san, i) => {
      const ply = i + 1;
      if (white || !row) {
        row = h('div', { class: 'mrow' }, h('span', { class: 'mnum', text: num + (white ? '.' : '...') }));
        list.appendChild(row);
        if (!white) row.appendChild(h('span', { class: 'mv empty' }));
      }
      const cls = opts.classes && opts.classes[ply];
      const meta = cls ? CS.CLASSES[cls] : null;
      const mv = h('button', { type: 'button', class: 'mv' + (opts.current === ply ? ' cur' : '') + (meta ? ' t-' + meta.tone : '') + (opts.mark === ply ? ' turn' : ''), 'data-ply': ply },
        san, meta && cls !== 'book' && cls !== 'good' && cls !== 'excellent' && cls !== 'forced' ? h('span', { class: 'msym', text: meta.sym }) : null);
      if (opts.onClick) mv.addEventListener('click', () => opts.onClick(ply));
      row.appendChild(mv);
      if (!white) num++;
      white = !white;
    });
    if (!sans.length) list.appendChild(h('div', { class: 'muted small pad', text: opts.empty || '아직 둔 수가 없습니다.' }));
    return list;
  };

  /** "23. Qxb2" / "23... Qxb2": the move of ply k (1-based) with its move number. */
  CS.moveLabel = function moveLabel(startFen, ply, san) {
    const start = new R.Position(startFen);
    const offset = start.side === R.WHITE ? 0 : 1;
    const num = start.fullmove + Math.floor((ply - 1 + offset) / 2);
    return (ply - 1 + offset) % 2 === 0 ? `${num}. ${san}` : `${num}... ${san}`;
  };

  /** Piece code on a square ('e4') of a position, 0 when empty. */
  CS.pieceAt = function pieceAt(pos, name) {
    const f = name.charCodeAt(0) - 97, r = name.charCodeAt(1) - 49;
    return f >= 0 && f < 8 && r >= 0 && r < 8 ? pos.sq[(r << 4) | f] || 0 : 0;
  };

  // ------------------------------------------------------------------ records
  CS.records = {
    all() { return store.get('cs5.records', []); },
    add(rec) {
      const list = this.all();
      list.unshift(rec);
      store.set('cs5.records', list.slice(0, 300));
    },
    update(id, patch) {
      const list = this.all();
      const i = list.findIndex((r) => r.id === id);
      if (i >= 0) { Object.assign(list[i], patch); store.set('cs5.records', list); }
    },
    remove(id) { store.set('cs5.records', this.all().filter((r) => r.id !== id)); },
    clear() { store.set('cs5.records', []); },
  };

  /** Player names and labels of a finished game record (AI, 2-player or online). */
  CS.recordInfo = function recordInfo(r) {
    const res = r.result ? r.result.replace('1/2-1/2', '½-½') : '*';
    if (r.mode === 'local') {
      const n = r.names || { w: '백', b: '흑' };
      return {
        white: n.w, black: n.b, title: `2인 대국 · ${n.w} vs ${n.b}`, event: '체스 스튜디오 2인 대국', orientation: 'white',
        badge: r.result === '1-0' ? ['local-w', '백승'] : r.result === '0-1' ? ['local-b', '흑승'] : ['draw', '무'], res,
      };
    }
    const meW = r.userColor === 'w';
    const badge = r.outcome === 'win' ? ['win', '승'] : r.outcome === 'loss' ? ['loss', '패'] : ['draw', '무'];
    if (r.mode === 'online') {
      const opp = r.opp || {};
      const oppName = (opp.name || '상대') + (opp.rating ? ` (${opp.rating})` : '');
      return {
        white: meW ? (r.myName || '나') : (opp.name || '상대'), black: meW ? (opp.name || '상대') : (r.myName || '나'),
        title: `온라인 · ${oppName} · 나는 ${meW ? '백' : '흑'}`, event: r.rated ? '체스 스튜디오 온라인 (레이팅)' : '체스 스튜디오 온라인',
        orientation: meW ? 'white' : 'black', badge, res,
        extra: r.rated && typeof r.ratingDelta === 'number' ? `레이팅 ${r.ratingDelta >= 0 ? '+' : ''}${r.ratingDelta}` : (r.rated ? '레이팅' : '친선'),
      };
    }
    const lv = CS.levelById(r.level);
    const ai = `Stockfish 19 · ${lv.label} (${lv.elo})`;
    return {
      white: meW ? '나' : ai, black: meW ? ai : '나', title: `${lv.label} (${lv.elo}) · 나는 ${meW ? '백' : '흑'}`,
      event: '체스 스튜디오 대국', orientation: meW ? 'white' : 'black', badge, res, vsTitle: `${meW ? '나' : lv.label} vs ${meW ? lv.label : '나'}`,
    };
  };

  CS.pgnFor = function pgnFor(rec) {
    const info = CS.recordInfo(rec);
    const d = new Date(rec.date || Date.now());
    const p = (n) => String(n).padStart(2, '0');
    return R.exportPgn({
      headers: {
        Event: info.event, Site: 'Chess Studio PWA', Date: `${d.getFullYear()}.${p(d.getMonth() + 1)}.${p(d.getDate())}`,
        White: info.white, Black: info.black, Termination: CS.REASON_TEXT[rec.reason] || undefined,
        TimeControl: rec.tc && rec.tc !== 'none' ? rec.tc : undefined,
      },
      startFen: rec.startFen, sans: rec.sans, result: rec.result || '*',
    });
  };

  // ------------------------------------------------------------------ router
  const views = {};
  CS.views = views;
  let currentView = null;
  let currentArg = null;
  CS.registerView = (v) => { views[v.id] = v; };
  /** Show a view. arg (optional) is part of the address: #/online/K7Q2XM */
  CS.go = function go(id, arg) {
    const v = views[id];
    if (!v) return;
    if (currentView && currentView.unmount) currentView.unmount();
    currentView = v;
    currentArg = arg || null;
    const main = $('#main');
    main.innerHTML = '';
    main.dataset.view = id;
    for (const b of $$('.tab')) b.classList.toggle('active', b.dataset.view === id);
    v.mount(main, currentArg);
    store.set('cs5.view', id);
    main.scrollTop = 0;
    const want = '#/' + id + (currentArg ? '/' + encodeURIComponent(currentArg) : '');
    if (location.hash !== want) {
      try { history.replaceState(null, '', want); } catch (e) { /* ignore */ }
    }
  };
  CS.currentView = () => currentView;
  CS.currentArg = () => currentArg;
  CS.parseHash = function parseHash() {
    const parts = location.hash.replace(/^#\/?/, '').split('/');
    let arg = null;
    try { arg = parts[1] ? decodeURIComponent(parts[1]) : null; } catch (e) { arg = null; }
    return { id: parts[0] || '', arg };
  };

  // ==================================================================
  // Play controller
  // ==================================================================
  const cleanLocalName = (s, d) => Array.from(String(s || '').replace(/[\u0000-\u001f<>]/g, '').trim()).slice(0, 10).join('') || d;

  const Play = {
    g: null, pos: null, ui: null, thinking: false, abort: null, error: null, hintArrow: null, ticker: null, aiTimer: null, flipTimer: null,
    hinting: false, hinted: null,

    load() {
      const g = store.get('cs5.game', null);
      if (!g || g.v !== 5 || !Array.isArray(g.ucis)) return;
      if (!g.aiCoach) g.aiCoach = {};
      this.g = g;
      this.rebuild();
      if (g.clock && !g.over) g.clock.turnStart = Date.now();
    },
    save() { if (this.g) store.set('cs5.game', this.g); },
    rebuild() {
      this.pos = CS.posAt(this.g.startFen, this.g.ucis);
    },
    isLocal() { return !!this.g && this.g.mode === 'local'; },
    userSide() { return this.isLocal() ? this.pos.side : (this.g.userColor === 'w' ? R.WHITE : R.BLACK); },
    isUserTurn() { return !!this.g && !this.g.over && (this.isLocal() || this.pos.side === this.userSide()); },
    level() { return CS.levelById(this.g.level); },
    /** Board orientation a game starts with. */
    defaultOrientation() {
      const g = this.g;
      if (!g) return 'white';
      if (g.mode === 'local') return g.orient === 'auto' && this.pos.side === R.BLACK ? 'black' : 'white';
      return g.userColor === 'w' ? 'white' : 'black';
    },
    /** 2-player "turn the board" mode: the side to move sits at the bottom. */
    autoOrient(delayed) {
      const g = this.g;
      if (!this.ui || !g || g.mode !== 'local' || g.orient !== 'auto' || g.over) return;
      clearTimeout(this.flipTimer);
      this.flipTimer = setTimeout(() => {
        if (!this.ui || this.g !== g || g.over) return;
        const want = this.pos.side === R.WHITE ? 'white' : 'black';
        if (this.ui.board.orientation !== want) { this.ui.board.setOrientation(want); this.renderPlayers(); }
      }, delayed ? 450 : 0);
    },

    newGame(opts) {
      this.cancelAi();
      const local = opts.mode === 'local';
      let color = opts.color;
      if (color === 'r') color = Math.random() < 0.5 ? 'w' : 'b';
      const tc = TIME_CONTROLS.find((t) => t.id === opts.time) || TIME_CONTROLS[0];
      const startFen = opts.startFen || R.START_FEN;
      const startPos = new R.Position(startFen);
      if (opts.startFen && opts.color === 'auto') color = startPos.side === R.WHITE ? 'w' : 'b';
      this.g = {
        v: 5, id: 'g' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), created: Date.now(),
        mode: local ? 'local' : 'ai',
        startFen: startPos.fen(), ucis: [], sans: [], userColor: local ? 'w' : color, level: local ? null : opts.level, coachOn: !local && opts.coach !== false,
        names: local ? { w: cleanLocalName(opts.names && opts.names.w, '백'), b: cleanLocalName(opts.names && opts.names.b, '흑') } : null,
        orient: local ? (['fixed', 'auto', 'face'].includes(opts.orient) ? opts.orient : 'fixed') : null,
        tc: tc.id, clock: tc.base ? { w: tc.base, b: tc.base, inc: tc.inc, turnStart: Date.now() } : null,
        evals: {}, best: {}, pv: {}, coach: {}, aiCoach: {}, over: false, result: null, reason: null, hints: 0, undos: 0,
      };
      if (!local && (startFen === R.START_FEN || startPos.key() === new R.Position(R.START_FEN).key())) this.g.evals[0] = { cp: 25, mate: null, depth: 0 };
      this.pos = startPos;
      this.error = null;
      this.hintArrow = null;
      this.save();
      this.render(false);
      if (!local) CS.warm().catch(() => {});
      this.startTicker();
      if (!local && !this.isUserTurn()) this.requestAi();
    },

    // ---- clocks
    remaining(side) {
      const c = this.g && this.g.clock;
      if (!c) return null;
      const key = side === R.WHITE ? 'w' : 'b';
      let t = c[key];
      if (!this.g.over && c.turnStart && this.pos.side === side) t -= Date.now() - c.turnStart;
      return t;
    },
    clockPayload() {
      const c = this.g.clock;
      if (!c) return null;
      return { wtime: Math.max(0, Math.round(this.remaining(R.WHITE))), btime: Math.max(0, Math.round(this.remaining(R.BLACK))), winc: c.inc, binc: c.inc };
    },
    startTicker() {
      clearInterval(this.ticker);
      if (!this.g || !this.g.clock || this.g.over) return;
      this.ticker = setInterval(() => this.tick(), 200);
    },
    tick() {
      if (!this.g || this.g.over || !this.g.clock) { clearInterval(this.ticker); return; }
      const side = this.pos.side;
      const left = this.remaining(side);
      if (left <= 0) {
        // flag fall: a draw if the other side cannot possibly mate
        const winner = side === R.WHITE ? 'b' : 'w';
        const drawn = !this.canMate(winner);
        this.cancelAi();
        this.finish(drawn ? '1/2-1/2' : (winner === 'w' ? '1-0' : '0-1'), drawn ? 'timeout-draw' : 'timeout');
        return;
      }
      this.renderClocks();
    },
    canMate(color) {
      let minors = 0, other = false;
      for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) {
        const p = this.pos.sq[(r << 4) | f];
        if (!p || (p >= 9) !== (color === 'b')) continue;
        const t = p & 7;
        if (t === 1 || t === 4 || t === 5) other = true;
        else if (t === 2 || t === 3) minors++;
      }
      return other || minors >= 2;
    },

    // ---- moves
    applyMove(m, byAi) {
      const g = this.g;
      const mover = this.pos.side;
      const san = this.pos.san(m);
      const uci = R.moveToUci(m);
      if (g.clock) {
        const key = mover === R.WHITE ? 'w' : 'b';
        g.clock[key] = Math.max(0, this.remaining(mover)) + (g.clock.inc || 0);
        g.clock.turnStart = Date.now();
      }
      this.pos.play(m);
      g.ucis.push(uci);
      g.sans.push(san);
      CS.moveSound(this.pos);
      this.hintArrow = null;
      const st = this.pos.status();
      if (st.over) this.finish(st.result, st.reason, true);
      this.save();
      this.render(true);
      if (g.over) return;
      if (g.mode === 'local') this.autoOrient(true);
      else if (!byAi) this.requestAi();
    },

    userMove(from, to, promo) {
      if (!this.isUserTurn() || this.thinking) return false;
      const m = this.pos.parseUci(from + to + (promo || ''));
      if (!m) return false;
      this.error = null;
      this.applyMove(m, false);
      return true;
    },

    cancelAi() {
      if (this.abort) this.abort.abort();
      this.abort = null;
      clearTimeout(this.aiTimer);
      this.thinking = false;
    },

    async requestAi() {
      const g = this.g;
      if (!g || g.over || g.mode === 'local' || this.isUserTurn()) return;
      this.cancelAi();
      const ctrl = new AbortController();
      this.abort = ctrl;
      this.thinking = true;
      this.error = null;
      this.render(false);
      const ply = g.ucis.length;
      const t0 = Date.now();
      try {
        const data = await engine.move({ level: g.level, startFen: g.startFen, moves: g.ucis, clock: this.clockPayload() }, { signal: ctrl.signal, timeoutMs: 35000 });
        if (this.g !== g || g.ucis.length !== ply || ctrl.signal.aborted) return;
        if (!data.bestMove) throw new Error('서버가 수를 찾지 못했습니다.');
        const m = this.pos.parseUci(data.bestMove);
        if (!m) throw new Error('서버가 잘못된 수를 보냈습니다: ' + data.bestMove);
        // coach data for the user's last move and the position after the AI move
        if (data.eval) g.evals[ply] = data.eval;
        if (data.engineBest) g.best[ply] = data.engineBest;
        const top = data.lines && data.lines[0];
        if (top && Array.isArray(top.pv) && top.pv.length) g.pv[ply] = top.pv.slice(0, 16);
        this.coachUserMove(ply);
        // the user's move is graded now: show it on the board while the AI "thinks"
        this.renderBadges();
        this.renderCoach();
        this.renderMoves();
        // natural pacing: very fast replies feel robotic at human levels
        const lv = this.level();
        const minMs = g.clock ? 0 : (lv.kind === 'human' ? 450 + Math.random() * 500 : 250);
        const wait = Math.max(0, minMs - (Date.now() - t0));
        await new Promise((res) => { this.aiTimer = setTimeout(res, wait); });
        if (this.g !== g || g.ucis.length !== ply || ctrl.signal.aborted) return;
        this.thinking = false;
        this.abort = null;
        this.applyMove(m, true);
        const after = g.ucis.length;
        if (data.evalAfter) g.evals[after] = data.evalAfter;
        if (data.replyBest) g.best[after] = data.replyBest;
        if (data.replyPv) g.pv[after] = data.replyPv;
        this.coachAiMove(after);
        this.save();
        this.render(false);
      } catch (e) {
        if (e && e.code === 'aborted') return;
        if (this.g !== g) return;
        this.thinking = false;
        this.abort = null;
        this.error = e && e.message ? e.message : String(e);
        Sound.play('error');
        this.render(false);
      }
    },

    coachUserMove(ply) {
      const g = this.g;
      if (ply < 1) return;
      const moverWhite = ((new R.Position(g.startFen).side === R.WHITE) === ((ply - 1) % 2 === 0));
      if (moverWhite !== (g.userColor === 'w')) return;
      const before = g.evals[ply - 1], after = g.evals[ply];
      if (!before || !after) return;
      const prev = this.pos.clone();
      prev.undo();
      const legal = prev.moves();
      const book = ply <= 24 && Book.isBookPosition(R, this.pos);
      const best = g.best[ply - 1] || null;
      const c = CS.classify(before, after, moverWhite, { best, played: g.ucis[ply - 1], book, forced: legal.length === 1 });
      let bestSan = null;
      if (best && best !== g.ucis[ply - 1]) {
        const bm = prev.parseUci(best);
        if (bm) bestSan = prev.san(bm, legal);
      }
      let note = '';
      try {
        const op = c.cls === 'book' ? Book.find(R, g.startFen, g.ucis.slice(0, ply)) : null;
        note = CS.Commentary.explainMove({
          before: prev, uci: g.ucis[ply - 1], cls: c.cls, evBefore: before, evAfter: after,
          best, bestPv: g.pv[ply - 1] || null, replyPv: g.pv[ply] || null, opening: op ? op.ko : null,
        });
      } catch (e) { note = ''; }
      g.coach[ply] = { cls: c.cls, loss: c.loss, acc: c.acc, best, bestSan, before, after, note };
    },

    /** Grade the AI's move at ply (its badge and list mark; kept apart from the user's accuracy). */
    coachAiMove(ply) {
      const g = this.g;
      const before = g.evals[ply - 1], after = g.evals[ply];
      if (ply < 1 || ply !== g.ucis.length || !before || !after) return;
      const prev = this.pos.clone();
      prev.undo();
      const white = prev.side === R.WHITE;
      const book = ply <= 24 && Book.isBookPosition(R, this.pos);
      const c = CS.classify(before, after, white, { best: g.best[ply - 1] || null, played: g.ucis[ply - 1], book, forced: prev.moves().length === 1 });
      if (!g.aiCoach) g.aiCoach = {};
      g.aiCoach[ply] = { cls: c.cls, loss: c.loss };
    },

    /** The move that lost the game for the user, from the coach's evaluations (null if unknown). */
    turningPoint() {
      const g = this.g;
      if (!g || g.mode === 'local') return null;
      const n = g.ucis.length;
      const evals = [];
      for (let k = 0; k <= n; k++) evals.push(g.evals[k] || null);
      const firstWhite = new R.Position(g.startFen).side === R.WHITE;
      const tp = CS.turningPoint(evals, firstWhite, g.userColor);
      if (!tp) return null;
      const c = g.coach[tp.ply];
      return Object.assign(tp, {
        label: CS.moveLabel(g.startFen, tp.ply, g.sans[tp.ply - 1]), cls: c ? c.cls : null, note: c && c.note ? c.note : '',
        bestSan: c && c.bestSan ? CS.moveLabel(g.startFen, tp.ply, c.bestSan) : null,
      });
    },

    finish(result, reason, fromMove) {
      const g = this.g;
      if (!g || g.over) return;
      g.over = true;
      g.result = result;
      g.reason = reason;
      g.endedAt = Date.now();
      this.hintArrow = null;
      if (g.clock) {
        for (const side of [R.WHITE, R.BLACK]) g.clock[side === R.WHITE ? 'w' : 'b'] = Math.max(0, this.remaining(side));
        g.clock.turnStart = null;
      }
      clearInterval(this.ticker);
      clearTimeout(this.flipTimer);
      this.cancelAi();
      if (g.mode === 'local') {
        CS.records.add({
          id: g.id, mode: 'local', date: g.endedAt, names: g.names, userColor: 'w', outcome: null,
          result, reason, startFen: g.startFen, ucis: g.ucis.slice(), sans: g.sans.slice(), tc: g.tc, undos: g.undos,
        });
        this.save();
        Sound.play('end');
        setTimeout(() => this.showResult(), fromMove ? 650 : 50);
        return;
      }
      const userWhite = g.userColor === 'w';
      const outcome = result === '1/2-1/2' ? 'draw' : ((result === '1-0') === userWhite ? 'win' : 'loss');
      const accs = Object.entries(g.coach).map(([, c]) => c.acc).filter((x) => typeof x === 'number');
      const lv = this.level();
      CS.records.add({
        id: g.id, mode: 'ai', date: g.endedAt, userColor: g.userColor, level: g.level, levelLabel: lv.label, levelElo: lv.elo,
        result, reason, outcome, startFen: g.startFen, ucis: g.ucis.slice(), sans: g.sans.slice(), tc: g.tc,
        hints: g.hints, undos: g.undos, coachAcc: accs.length ? CS.gameAccuracy(accs) : null,
      });
      this.save();
      Sound.play(outcome === 'win' ? 'success' : 'end');
      setTimeout(() => this.showResult(), fromMove ? 650 : 50);
    },

    showResult() {
      const g = this.g;
      if (!g || !g.over) return;
      if (g.mode === 'local') {
        const title = g.result === '1-0' ? `${g.names.w} (백) 승리!` : g.result === '0-1' ? `${g.names.b} (흑) 승리!` : '무승부';
        const body = h('div', { class: 'result-box' },
          h('div', { class: 'result-score ' + (g.result === '1/2-1/2' ? 'draw' : 'win'), text: g.result.replace('1/2-1/2', '½-½') }),
          h('p', { class: 'sheet-text', text: `${CS.REASON_TEXT[g.reason] || g.reason} · ${g.names.w} vs ${g.names.b} · ${Math.ceil(g.sans.length / 2)}수` }));
        openSheet(title, body, [
          { label: '새 게임', run: (close) => { close(); setTimeout(() => this.openNewGame(), 240); } },
          { label: '게임 리뷰', tone: 'primary', run: (close) => { close(); CS.openReview(g.id); } },
        ]);
        return;
      }
      const userWhite = g.userColor === 'w';
      const outcome = g.result === '1/2-1/2' ? 'draw' : ((g.result === '1-0') === userWhite ? 'win' : 'loss');
      const title = outcome === 'win' ? '승리했습니다! 🎉' : outcome === 'loss' ? '아쉽게 졌습니다' : '무승부';
      const lv = this.level();
      const accs = Object.values(g.coach).map((c) => c.acc).filter((x) => typeof x === 'number');
      const acc = accs.length ? CS.gameAccuracy(accs) : null;
      const body = h('div', { class: 'result-box' },
        h('div', { class: 'result-score ' + outcome, text: g.result.replace('1/2-1/2', '½-½') }),
        h('p', { class: 'sheet-text', text: `${CS.REASON_TEXT[g.reason] || g.reason} · 상대: ${lv.label} (${lv.elo})` }),
        acc !== null ? h('p', { class: 'sheet-text', text: `코치 추정 정확도: ${acc}% · ${Math.ceil(g.sans.length / 2)}수` }) : null,
        outcome === 'loss' ? this.lossSummaryEl() : null,
        outcome === 'win' && g.level < 12 ? h('p', { class: 'sheet-text small muted', text: `다음 단계(${CS.levelById(g.level + 1).label})에 도전해 보세요!` }) : null);
      openSheet('대국 결과', body, [
        { label: '새 게임', run: (close) => { close(); setTimeout(() => this.openNewGame(), 240); } },
        outcome === 'loss'
          ? { label: '패배 원인 보기', tone: 'primary', run: (close) => { close(); CS.openReview(g.id, { focus: 'turning' }); } }
          : { label: '게임 리뷰', tone: 'primary', run: (close) => { close(); CS.openReview(g.id); } },
      ]);
    },

    /** Result sheet after a loss: the move that lost the game, from the coach's evaluations. */
    lossSummaryEl() {
      const tp = this.turningPoint();
      const box = h('div', { class: 'result-turn' });
      const g = this.g;
      const off = g ? CS.lostOffBoard(Array.from({ length: g.ucis.length + 1 }, (x, k) => g.evals[k] || null), g.reason, g.userColor) : null;
      if (off && (!tp || !tp.decisive)) {
        // resigned or flagged in a game that was still open
        const how = g.reason === 'timeout' ? '시간이 다 되어 졌지만' : g.reason === 'resign' ? '기권했지만' : '대국이 끝났지만';
        box.appendChild(h('div', { class: 'rt-head', text: '패배 원인' }));
        box.appendChild(h('p', { class: 'small', text: `${how} 포지션은 ${off.pct >= 65 ? '오히려 유리했습니다' : '아직 해볼 만했습니다'} (내 승률 약 ${off.pct}%).`
          + (tp && tp.drop >= 5 ? ` 가장 아쉬운 수는 ${tp.label}입니다.` : '') }));
        return box;
      }
      if (!tp || !tp.decisive) {
        box.appendChild(h('div', { class: 'rt-head', text: '패배 원인' }));
        box.appendChild(h('p', { class: 'small', text: tp && tp.drop >= 5
          ? `한 번의 큰 실수보다 작은 실수가 쌓였습니다. 가장 아쉬운 수는 ${tp.label}입니다.`
          : '결정적인 실수는 없었습니다. 리뷰에서 흐름을 확인해 보세요.' }));
        return box;
      }
      const meta = tp.cls ? CS.CLASSES[tp.cls] : null;
      box.appendChild(h('div', { class: 'rt-head' }, '패배 원인: ',
        meta ? h('span', { class: 'badge mini t-' + meta.tone, text: meta.sym }) : null,
        h('strong', { text: ' ' + tp.label }), meta ? ` (${meta.label})` : ''));
      box.appendChild(h('p', { class: 'small', text: `승률 ${tp.before}% → ${tp.after}%${tp.bestSan ? ` · 더 좋은 수: ${tp.bestSan}` : ''}` }));
      if (tp.note) box.appendChild(h('p', { class: 'small rt-note', text: tp.note }));
      box.appendChild(h('p', { class: 'small muted', text: '이 수 이후 예상 전개는 리뷰에서 볼 수 있습니다.' }));
      return box;
    },

    // ---- actions
    async resign() {
      if (!this.g || this.g.over) return;
      if (this.isLocal()) {
        const g = this.g;
        const pick = await new Promise((resolve) => {
          let done = false;
          const fin = (v) => { if (!done) { done = true; resolve(v); } };
          openSheet('기권', h('p', { class: 'sheet-text', text: '어느 쪽이 기권하나요?' }), [
            { label: `${g.names.w} (백) 기권`, run: (close) => { fin('w'); close(); } },
            { label: `${g.names.b} (흑) 기권`, run: (close) => { fin('b'); close(); } },
          ], { onClose: () => fin(null) });
        });
        if (!pick || this.g !== g || g.over) return;
        this.finish(pick === 'w' ? '0-1' : '1-0', 'resign');
        this.render(false);
        return;
      }
      if (!(await confirmSheet('기권', '정말 기권하시겠어요?', '기권', 'danger'))) return;
      this.cancelAi();
      this.finish(this.g.userColor === 'w' ? '0-1' : '1-0', 'resign');
      this.render(false);
    },

    offerDraw() {
      const g = this.g;
      if (!g || g.over) return;
      if (g.mode === 'local') {
        confirmSheet('무승부', '두 사람이 무승부에 합의했나요?', '무승부로 끝내기').then((yes) => {
          if (yes && this.g === g && !g.over) { this.finish('1/2-1/2', 'agreement'); this.render(false); }
        });
        return;
      }
      if (g.ucis.length < 30) { toast('AI: 아직 대국 초반이라 무승부를 거절합니다.'); return; }
      const ev = this.latestEval();
      if (!ev) { toast('AI: 무승부를 거절합니다.'); return; }
      const cp = CS.evalCp(ev);
      const aiWhite = g.userColor === 'b';
      const aiView = aiWhite ? cp : -cp;
      if (aiView <= 30 && Math.abs(cp) < CS.MATE_CP - 1000) {
        this.cancelAi();
        this.finish('1/2-1/2', 'agreement');
        this.render(false);
        toast('AI가 무승부 제안을 받아들였습니다.');
      } else toast('AI: 무승부를 거절합니다. 계속 둡시다!');
    },

    takeback() {
      const g = this.g;
      if (!g || g.over) return;
      if (g.mode === 'local') {
        if (!g.ucis.length) return;
        this.undoPlies(1);
        g.undos++;
        this.save();
        this.render(false);
        this.autoOrient(false);
        return;
      }
      if (this.thinking) {
        // cancel the pending AI move and take back the user's last move
        this.cancelAi();
        this.undoPlies(1);
      } else if (this.isUserTurn()) {
        const userPlies = g.ucis.length;
        const firstUserPly = new R.Position(g.startFen).side === this.userSide() ? 1 : 2;
        if (userPlies < firstUserPly + 1) { toast('무를 수가 없습니다.'); return; }
        this.undoPlies(2);
      } else {
        this.undoPlies(1);
        this.requestAi();
        return;
      }
      g.undos++;
      this.error = null;
      this.save();
      this.render(false);
    },

    undoPlies(n) {
      const g = this.g;
      for (let i = 0; i < n && g.ucis.length; i++) {
        const k = g.ucis.length;
        g.ucis.pop(); g.sans.pop();
        delete g.coach[k]; delete g.evals[k]; delete g.best[k]; delete g.pv[k];
        if (g.aiCoach) delete g.aiCoach[k];
      }
      this.rebuild();
      if (g.clock) g.clock.turnStart = Date.now();
      this.hintArrow = null;
    },

    /**
     * Show the best move as an arrow. The move that came with the AI's reply is from a short
     * search (about 0.2 s). Where several moves score almost alike, as in a won position, that
     * search can rank a clearly weaker one first: after 21...Rf6 it offered Rxe7, a rook for a
     * bishop, where a longer search puts Re5, Re3 and Rxf6 ahead. A hint is therefore a server
     * analysis of its own (HINT_MS, HINT_LINES lines), made once per position, and of moves
     * about as good it prefers one that does not give material back (Commentary.hintMove). The
     * stored move is the fallback when the server cannot answer.
     */
    async hint() {
      const g = this.g;
      if (!g || g.over || g.mode === 'local' || !this.isUserTurn() || this.thinking || this.hinting) return;
      const ply = g.ucis.length;
      const key = g.ucis.join(' ');
      const stale = () => this.g !== g || g.ucis.length !== ply || g.ucis.join(' ') !== key;
      let best = g.best[ply] || null;
      if (!(this.hinted && this.hinted.g === g && this.hinted.key === key)) {
        const btn = this.ui && this.ui.root.querySelector('[data-act="hint"]');
        this.hinting = true;
        if (btn) btn.disabled = true;
        try {
          const data = await engine.analyze({ startFen: g.startFen, moves: g.ucis, multiPV: HINT_LINES, movetime: HINT_MS });
          if (stale()) return;
          const lines = Array.isArray(data.lines) ? data.lines : [];
          let pick = null;
          try { pick = CS.Commentary.hintMove(this.pos, lines); } catch (e) { pick = null; }
          pick = pick || data.bestMove || null;
          if (pick) {
            best = pick;
            g.best[ply] = best;
            if (data.eval) g.evals[ply] = data.eval;
            const line = lines.find((l) => l && Array.isArray(l.pv) && l.pv[0] === best);
            if (line) g.pv[ply] = line.pv.slice(0, 16);
            this.hinted = { g, key };
          }
        } catch (e) {
          if (stale()) return;
          if (!best) {
            toast(e.message || '힌트를 가져오지 못했습니다.', { tone: 'error' });
            return;
          }
        } finally {
          this.hinting = false;
          if (btn) btn.disabled = false;
        }
      }
      if (!best) return;
      g.hints++;
      this.hintArrow = { from: best.slice(0, 2), to: best.slice(2, 4), color: 'blue' };
      const m = this.pos.parseUci(best);
      toast('힌트: ' + (m ? this.pos.san(m) : best));
      this.save();
      this.render(false);
    },

    latestEval() {
      const g = this.g;
      if (!g) return null;
      for (let k = g.ucis.length; k >= 0; k--) if (g.evals[k]) return g.evals[k];
      return null;
    },

    // ---- UI
    mount(main) {
      const root = h('section', { class: 'view play' });
      const boardEl = h('div', { class: 'board' });
      const evalbar = CS.evalBarEl();
      const top = h('div', { class: 'player top' });
      const bottom = h('div', { class: 'player bottom' });
      const status = h('div', { class: 'card status-card' });
      const coach = h('div', { class: 'card coach-card', hidden: true });
      const moves = h('div', { class: 'card moves-card' });
      const actions = h('div', { class: 'actions' },
        h('button', { type: 'button', class: 'btn primary', 'data-act': 'new', onclick: () => this.openNewGame() }, '새 게임'),
        h('button', { type: 'button', class: 'btn', 'data-act': 'undo', onclick: () => this.takeback() }, '무르기'),
        h('button', { type: 'button', class: 'btn', 'data-act': 'hint', onclick: () => this.hint() }, '힌트'),
        h('button', { type: 'button', class: 'btn', 'data-act': 'flip', onclick: () => { this.ui.board.flip(); this.renderPlayers(); CS.setEvalBar(evalbar, this.g ? this.latestEval() : null, this.ui.board.orientation); } }, '뒤집기'),
        h('button', { type: 'button', class: 'btn', 'data-act': 'draw', onclick: () => this.offerDraw() }, '무승부 제안'),
        h('button', { type: 'button', class: 'btn danger-text', 'data-act': 'resign', onclick: () => this.resign() }, '기권'),
        h('button', { type: 'button', class: 'btn', 'data-act': 'review', onclick: () => this.g && CS.openReview(this.g.id) }, '게임 리뷰'),
        h('button', { type: 'button', class: 'btn', 'data-act': 'analyze', onclick: () => this.g && CS.openAnalysis({ startFen: this.g.startFen, ucis: this.g.ucis, title: '현재 대국' }) }, '분석판으로'));
      root.append(
        h('div', { class: 'stage' }, top, h('div', { class: 'board-row' }, evalbar, h('div', { class: 'board-holder' }, boardEl)), bottom),
        h('aside', { class: 'panel' }, status, coach, moves, actions));
      main.appendChild(root);
      const board = CS.makeBoard(boardEl, { onMove: (f, t, p) => this.userMove(f, t, p) });
      this.ui = { root, board, evalbar, top, bottom, status, coach, moves, actions };
      if (this.g) board.setOrientation(this.defaultOrientation());
      this.render(false);
      this.startTicker();
      if (this.g && !this.g.over && !this.isUserTurn() && !this.thinking) this.requestAi();
      if (!this.g) setTimeout(() => this.openNewGame(), 300);
    },

    unmount() { clearTimeout(this.flipTimer); this.ui = null; },

    render(animate) {
      const ui = this.ui;
      if (!ui) return;
      const g = this.g;
      const local = !!g && g.mode === 'local';
      const facing = local && g.orient === 'face';
      ui.root.classList.toggle('local', local);
      ui.root.classList.toggle('facing', facing);
      if (!!ui.board.opts.facing !== facing) ui.board.setOptions({ facing });
      if (!g) {
        ui.board.setPosition(UI.placementOf(new R.Position(R.START_FEN)), { animate: false });
        ui.board.setMovable(null);
        ui.board.setBadges([]);
        ui.status.innerHTML = '';
        ui.status.append(h('div', { class: 'status-line', text: '새 게임을 시작해 보세요.' }),
          h('p', { class: 'muted small', text: '입문(400)부터 Stockfish 최강(약 3500)까지 12단계 AI와 둘 수 있습니다. AI 계산은 모두 서버에서 하므로 기기가 뜨거워지지 않습니다.' }));
        ui.moves.innerHTML = '';
        this.renderPlayers();
        this.renderButtons();
        ui.evalbar.hidden = !settings.evalBar;
        return;
      }
      const pos = this.pos;
      ui.board.setPosition(UI.placementOf(pos), { lastMove: CS.lastMoveOf(pos), check: CS.checkSquare(pos), animate });
      const moverColor = local ? (pos.side === R.WHITE ? 'white' : 'black') : (g.userColor === 'w' ? 'white' : 'black');
      ui.board.setMovable(this.isUserTurn() && !this.thinking ? { color: moverColor, dests: UI.destsOf(pos, R) } : null);
      const arrows = [];
      if (this.hintArrow) arrows.push(this.hintArrow);
      ui.board.setArrows(arrows);
      this.renderBadges();
      ui.evalbar.hidden = !settings.evalBar || local;
      CS.setEvalBar(ui.evalbar, this.latestEval(), ui.board.orientation);
      this.renderStatus();
      this.renderCoach();
      this.renderPlayers();
      this.renderMoves();
      this.renderButtons();
    },

    /** Coach mode: a move-quality icon next to the piece that just moved, for both sides' last moves. */
    renderBadges() {
      const ui = this.ui, g = this.g;
      if (!ui) return;
      const out = [];
      if (g && g.mode !== 'local' && g.coachOn && settings.coach && settings.boardBadges !== false) {
        const n = g.ucis.length;
        const firstWhite = new R.Position(g.startFen).side === R.WHITE;
        for (let k = Math.max(1, n - 1); k <= n; k++) {
          const c = g.coach[k] || (g.aiCoach && g.aiCoach[k]);
          const meta = c && CS.CLASSES[c.cls];
          if (!meta) continue;
          const sq = g.ucis[k - 1].slice(2, 4);
          // the piece that moved must still stand there (the reply may have taken it)
          const p = CS.pieceAt(this.pos, sq);
          const moverWhite = firstWhite === ((k - 1) % 2 === 0);
          if (!p || (p < 9) !== moverWhite) continue;
          out.push({ square: sq, text: meta.sym, cls: 't-' + meta.tone, title: `${g.sans[k - 1]} — ${meta.label}` });
        }
      }
      ui.board.setBadges(out);
    },

    renderStatus() {
      const ui = this.ui, g = this.g;
      ui.status.innerHTML = '';
      const lv = this.level();
      let line, tone = '';
      if (g.over && g.mode === 'local') {
        const who = g.result === '1-0' ? `${g.names.w}(백) 승리` : g.result === '0-1' ? `${g.names.b}(흑) 승리` : '무승부';
        line = `${who} · ${CS.REASON_TEXT[g.reason] || g.reason} (${g.result.replace('1/2-1/2', '½-½')})`;
        tone = g.result === '1/2-1/2' ? '' : 'win';
      } else if (g.mode === 'local') {
        const side = this.pos.side === R.WHITE ? 'w' : 'b';
        const who = `${g.names[side]} 차례 (${side === 'w' ? '백' : '흑'})`;
        line = this.pos.inCheck() ? '체크! ' + who : who;
        tone = this.pos.inCheck() ? 'check' : 'turn';
      } else if (g.over) {
        const userWhite = g.userColor === 'w';
        const outcome = g.result === '1/2-1/2' ? 'draw' : ((g.result === '1-0') === userWhite ? 'win' : 'loss');
        line = `${outcome === 'win' ? '승리' : outcome === 'loss' ? '패배' : '무승부'} · ${CS.REASON_TEXT[g.reason] || g.reason} (${g.result.replace('1/2-1/2', '½-½')})`;
        tone = outcome;
      } else if (this.thinking) {
        line = `AI(${lv.label})가 생각하는 중…`;
        tone = 'thinking';
      } else if (this.error) {
        line = '서버에서 AI 수를 받지 못했습니다.';
        tone = 'error';
      } else if (this.isUserTurn()) {
        line = this.pos.inCheck() ? '체크! 킹을 지키세요.' : `당신 차례입니다 (${g.userColor === 'w' ? '백' : '흑'})`;
        tone = this.pos.inCheck() ? 'check' : 'turn';
      } else {
        line = 'AI 차례입니다.';
      }
      const row = h('div', { class: 'status-line ' + tone }, tone === 'thinking' ? h('span', { class: 'spinner' }) : null, line);
      ui.status.appendChild(row);
      if (this.error) {
        ui.status.appendChild(h('p', { class: 'small error-text', text: this.error }));
        ui.status.appendChild(h('div', { class: 'row gap' },
          h('button', { type: 'button', class: 'btn small primary', onclick: () => this.requestAi() }, '다시 시도'),
          h('button', { type: 'button', class: 'btn small', onclick: () => CS.openSettings() }, '서버 설정')));
      }
      const op = Book.find(R, g.startFen, g.ucis);
      if (op) ui.status.appendChild(h('div', { class: 'opening', text: `${op.eco} · ${op.ko}` }));
    },

    renderCoach() {
      const ui = this.ui, g = this.g;
      const show = g.mode !== 'local' && g.coachOn && settings.coach;
      ui.coach.hidden = !show;
      if (!show) return;
      ui.coach.innerHTML = '';
      const n = g.ucis.length;
      let ply = -1;
      for (let k = n; k >= Math.max(1, n - 2); k--) if (g.coach[k]) { ply = k; break; }
      if (ply < 0) {
        ui.coach.appendChild(h('div', { class: 'coach-head' }, h('span', { class: 'coach-icon', text: '🎓' }), '코치'));
        ui.coach.appendChild(h('p', { class: 'small muted', text: this.thinking ? '수를 분석하는 중…' : '수를 두면 서버 코치가 평가하고 해설해 드립니다.' }));
        const aiEl = this.aiMoveNote();
        if (aiEl) ui.coach.appendChild(aiEl);
        return;
      }
      const c = g.coach[ply];
      const meta = CS.CLASSES[c.cls];
      const san = g.sans[ply - 1];
      const msgs = {
        book: '정석 수입니다. 오프닝 원칙대로 잘 두셨어요.',
        forced: '둘 수 있는 수가 이것뿐이었습니다.',
        best: '엔진이 고른 최선의 수입니다!',
        excellent: '훌륭한 수입니다.',
        good: '좋은 수입니다.',
        inaccuracy: '조금 부정확한 수입니다.',
        mistake: '실수입니다. 우위를 잃었어요.',
        blunder: '블런더! 큰 손해를 보는 수입니다.',
      };
      ui.coach.appendChild(h('div', { class: 'coach-head' },
        h('span', { class: 'badge t-' + meta.tone, text: meta.sym }),
        h('strong', { text: `${san} — ${meta.label}` }),
        h('span', { class: 'coach-eval', text: CS.fmtEval(c.after) })));
      ui.coach.appendChild(h('p', { class: 'small coach-note', text: c.note || msgs[c.cls] || '' }));
      if (c.bestSan && !c.note && ['inaccuracy', 'mistake', 'blunder', 'good'].includes(c.cls)) {
        ui.coach.appendChild(h('p', { class: 'small' }, '더 좋은 수: ', h('strong', { text: c.bestSan })));
      }
      const aiEl = n > ply ? this.aiMoveNote() : null;
      if (aiEl) ui.coach.appendChild(aiEl);
    },

    /** The AI's last move, described (what it takes, attacks or threatens); a hint when it erred. */
    aiMoveNote() {
      const g = this.g, n = g.ucis.length;
      if (n < 1) return null;
      const aiWhite = g.userColor === 'b';
      if ((this.pos.side === R.WHITE) === aiWhite) return null;   // the last move was the user's
      const prev = this.pos.clone();
      prev.undo();
      let text = '';
      try { text = CS.Commentary.describeMove(prev, this.pos.lastMove()).text; } catch (e) { return null; }
      const ai = g.aiCoach && g.aiCoach[n];
      const am = ai && (ai.cls === 'mistake' || ai.cls === 'blunder') && !g.over ? CS.CLASSES[ai.cls] : null;
      return h('div', { class: 'small coach-ai' },
        h('span', { class: 'coach-ai-who', text: '🤖 AI의 수 ' }), h('strong', { text: g.sans[n - 1] }), ` — ${text}${/[!.]$/.test(text) ? '' : '.'}`,
        am ? h('div', { class: 'coach-opp' }, h('span', { class: 'badge mini t-' + am.tone, text: am.sym }), ` AI가 ${am.label}했습니다. 기회를 잡아 보세요!`) : null);
    },

    renderPlayers() {
      const ui = this.ui;
      if (!ui) return;
      const g = this.g;
      const orient = ui.board.orientation;
      const topIsWhite = orient === 'black';
      const mat = g ? CS.material(this.pos) : null;
      const local = !!g && g.mode === 'local';
      const strip = (el, isWhite) => {
        el.innerHTML = '';
        const isUser = g ? (local || (g.userColor === 'w') === isWhite) : isWhite;
        const lv = g && !local ? this.level() : null;
        const name = !g ? (isWhite ? '백' : '흑') : local ? g.names[isWhite ? 'w' : 'b'] : isUser ? '나' : `AI · ${lv.label}`;
        const sub = !g ? '' : local || isUser ? (isWhite ? '백' : '흑') : `Elo ${lv.elo}`;
        const toMove = g && !g.over && (this.pos.side === R.WHITE) === isWhite;
        el.classList.toggle('to-move', !!toMove);
        el.classList.toggle('black-side', !isWhite);
        el.append(h('div', { class: 'pl-avatar ' + (isWhite ? 'w' : 'b'), text: local ? (isWhite ? '♔' : '♚') : isUser ? '🙂' : '🤖' }),
          h('div', { class: 'pl-info' }, h('div', { class: 'pl-name', text: name }), h('div', { class: 'pl-sub', text: sub })));
        if (mat) {
          const caps = isWhite ? mat.capturedByWhite : mat.capturedByBlack;
          const plus = isWhite ? mat.diff : -mat.diff;
          el.appendChild(CS.capturedEl(caps, !isWhite, plus));
        }
        if (g && g.clock) el.appendChild(h('div', { class: 'clock' + (toMove ? ' running' : ''), 'data-side': isWhite ? 'w' : 'b' }));
      };
      strip(ui.top, topIsWhite);
      strip(ui.bottom, !topIsWhite);
      this.renderClocks();
    },

    renderClocks() {
      const ui = this.ui;
      if (!ui || !this.g || !this.g.clock) return;
      for (const el of ui.root.querySelectorAll('.clock')) {
        const side = el.dataset.side === 'w' ? R.WHITE : R.BLACK;
        const t = this.remaining(side);
        el.textContent = CS.fmtClock(t);
        el.classList.toggle('low', t < 20000);
      }
    },

    renderMoves() {
      const ui = this.ui, g = this.g;
      ui.moves.innerHTML = '';
      const classes = {};
      if (g.mode !== 'local' && g.coachOn && settings.coach) {
        for (const [k, c] of Object.entries(g.coach)) classes[k] = c.cls;
        for (const [k, c] of Object.entries(g.aiCoach || {})) classes[k] = c.cls;
      }
      const list = CS.moveListEl(g.startFen, g.sans, { classes, current: g.sans.length });
      ui.moves.appendChild(list);
      requestAnimationFrame(() => { ui.moves.scrollTop = ui.moves.scrollHeight; });
    },

    renderButtons() {
      const ui = this.ui, g = this.g;
      const set = (act, on, visible = true) => {
        const b = ui.actions.querySelector(`[data-act="${act}"]`);
        if (!b) return;
        b.disabled = !on;
        b.hidden = !visible;
      };
      const live = !!g && !g.over;
      const local = !!g && g.mode === 'local';
      set('undo', live && g.ucis.length > 0, live);
      set('hint', live && !local && this.isUserTurn() && !this.thinking, live && !local);
      set('draw', live, live);
      const drawBtn = ui.actions.querySelector('[data-act="draw"]');
      if (drawBtn) drawBtn.textContent = local ? '무승부 합의' : '무승부 제안';
      set('resign', live, live);
      set('flip', true);
      set('review', !!g && g.over, !!g && g.over);
      set('analyze', !!g && g.ucis.length > 0, !!g);
    },

    // ---- new game sheet
    openNewGame(preset) {
      const ln = settings.localNames || {};
      const sel = {
        mode: (preset && preset.mode) || (settings.mode === 'local' ? 'local' : 'ai'),
        level: settings.level, color: settings.color, time: settings.time, coach: settings.coach,
        orient: settings.localOrient || 'fixed', names: { w: ln.w || '', b: ln.b || '' },
      };
      const levelGrid = h('div', { class: 'level-grid' });
      const paintLevels = () => {
        levelGrid.innerHTML = '';
        for (const lv of LEVELS) {
          levelGrid.appendChild(h('button', {
            type: 'button', class: 'level-card' + (sel.level === lv.id ? ' active' : '') + (lv.id === 12 ? ' max' : ''),
            onclick: () => { sel.level = lv.id; paintLevels(); },
          }, h('span', { class: 'lv-num', text: 'L' + lv.id }), h('span', { class: 'lv-name', text: lv.label }), h('span', { class: 'lv-elo', text: lv.id === 12 ? '≈3500' : String(lv.elo) })));
        }
        desc.textContent = CS.levelById(sel.level).desc;
      };
      const desc = h('p', { class: 'small muted level-desc' });
      const seg = (name, options, get, setv) => {
        const wrap = h('div', { class: 'seg', role: 'radiogroup', 'aria-label': name });
        const paint = () => {
          wrap.innerHTML = '';
          for (const [val, label] of options) {
            wrap.appendChild(h('button', { type: 'button', role: 'radio', 'aria-checked': String(get() === val), class: 'seg-btn' + (get() === val ? ' active' : ''), onclick: () => { setv(val); paint(); } }, label));
          }
        };
        paint();
        return wrap;
      };
      const ORIENT_DESC = {
        fixed: '백이 항상 아래쪽입니다. 나란히 앉아서 둘 때 좋아요.',
        auto: '수를 둘 때마다 판이 돌아가서 차례인 사람 쪽이 아래로 옵니다.',
        face: '아이패드를 탁자에 놓고 마주 앉을 때: 흑 기물과 흑 쪽 정보가 반대편을 향합니다.',
      };
      const orientDesc = h('p', { class: 'small muted', text: ORIENT_DESC[sel.orient] });
      const nameInput = (side, ph) => h('input', {
        class: 'input', type: 'text', maxlength: '10', placeholder: ph, value: sel.names[side], autocomplete: 'off',
        'aria-label': ph, oninput: (e) => { sel.names[side] = e.target.value; },
      });
      const aiBox = h('div', { class: 'mode-box' },
        h('div', { class: 'field-label', text: 'AI 단계' }), levelGrid, desc,
        h('div', { class: 'field-label', text: '내 색' }),
        seg('내 색', [['w', '백 (선수)'], ['r', '무작위'], ['b', '흑']], () => sel.color, (v) => { sel.color = v; }),
        h('label', { class: 'check-row' }, h('input', { type: 'checkbox', checked: sel.coach, onchange: (e) => { sel.coach = e.target.checked; } }), '코치 (내 수를 서버가 평가)'));
      const localBox = h('div', { class: 'mode-box' },
        h('p', { class: 'small muted', text: '한 기기에서 두 사람이 번갈아 둡니다. 서버 없이도 둘 수 있어요.' }),
        h('div', { class: 'field-label', text: '이름 (선택)' }),
        h('div', { class: 'name-row' }, nameInput('w', '백 이름'), nameInput('b', '흑 이름')),
        h('div', { class: 'field-label', text: '화면 방향' }),
        seg('화면 방향', [['fixed', '고정'], ['auto', '차례마다 회전'], ['face', '마주 보기']], () => sel.orient, (v) => { sel.orient = v; orientDesc.textContent = ORIENT_DESC[v]; }),
        orientDesc);
      const paintMode = () => { aiBox.hidden = sel.mode !== 'ai'; localBox.hidden = sel.mode !== 'local'; };
      const content = h('div', { class: 'newgame' },
        seg('대국 방식', [['ai', '🤖 AI와 대국'], ['local', '👥 2인 대국 (같은 기기)']], () => sel.mode, (v) => { sel.mode = v; paintMode(); }),
        aiBox, localBox,
        h('div', { class: 'field-label', text: '시간' }),
        h('select', { class: 'input', onchange: (e) => { sel.time = e.target.value; } }, TIME_CONTROLS.map((t) => h('option', { value: t.id, selected: sel.time === t.id, text: t.label }))),
        h('p', { class: 'small muted online-hint' }, '멀리 있는 친구와 두거나 새 상대를 찾으려면 ', h('button', { type: 'button', class: 'link', onclick: () => { closeSheet(); setTimeout(() => CS.go('online'), 230); } }, '온라인 대국'), '을 이용하세요.'));
      paintLevels();
      paintMode();
      openSheet('새 게임', content, [
        { label: '취소', run: (close) => close() },
        {
          label: '대국 시작', tone: 'primary', run: (close) => {
            settings.mode = sel.mode; settings.time = sel.time;
            if (sel.mode === 'local') {
              settings.localOrient = sel.orient;
              settings.localNames = { w: sel.names.w.trim(), b: sel.names.b.trim() };
            } else {
              settings.level = sel.level; settings.color = sel.color; settings.coach = sel.coach;
            }
            CS.saveSettings();
            close();
            if (CS.currentView() !== Play.view) CS.go('play');
            this.newGame(sel);
            if (this.ui) this.ui.board.setOrientation(this.defaultOrientation());
            this.render(false);
          },
        },
      ], { wide: true });
      CS.warm().catch(() => {});
    },

    /** Start a game from a given position (from the analysis board). */
    playFrom(startFen) {
      const content = h('div', {},
        h('p', { class: 'sheet-text', text: '이 포지션에서 AI와 대국합니다. 차례인 쪽을 내가 둡니다.' }));
      const sel = { level: settings.level };
      const select = h('select', { class: 'input', onchange: (e) => { sel.level = +e.target.value; } }, LEVELS.map((l) => h('option', { value: l.id, selected: l.id === sel.level, text: `L${l.id} ${l.label} (${l.elo})` })));
      content.appendChild(select);
      openSheet('이 포지션에서 대국', content, [
        { label: '취소', run: (close) => close() },
        {
          label: '시작', tone: 'primary', run: (close) => {
            close();
            CS.go('play');
            this.newGame({ mode: 'ai', level: sel.level, color: 'auto', time: 'none', coach: settings.coach, startFen });
            if (this.ui) this.ui.board.setOrientation(this.defaultOrientation());
            this.render(false);
          },
        },
      ]);
    },
  };
  CS.Play = Play;

  const playView = { id: 'play', label: '대국', icon: '♞', mount: (m) => Play.mount(m), unmount: () => Play.unmount() };
  Play.view = playView;
  CS.registerView(playView);

  // ------------------------------------------------------------------ boot
  function buildChrome() {
    const tabs = $('#tabs');
    tabs.innerHTML = '';
    const order = ['play', 'online', 'analysis', 'puzzles', 'learn', 'records'];
    for (const id of order) {
      const v = views[id];
      if (!v) continue;
      tabs.appendChild(h('button', { type: 'button', class: 'tab', 'data-view': id, onclick: () => CS.go(id) },
        h('span', { class: 'tab-icon', text: v.icon }), h('span', { class: 'tab-label', text: v.label })));
    }
    $('#btn-settings').addEventListener('click', () => CS.openSettings());
    $('#net').addEventListener('click', () => CS.openSettings());
    $('#sheet-close').addEventListener('click', () => closeSheet());
    $('#sheet-layer').addEventListener('click', (e) => { if (e.target.id === 'sheet-layer') closeSheet(); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeSheet(); });
    document.addEventListener('pointerdown', () => Sound.unlock(), { capture: true });
    renderStatus();
  }

  function registerSW() {
    if (!('serviceWorker' in navigator) || location.protocol === 'file:') return;
    // Reload only when a new version replaces the one this page runs on. On the first visit
    // the worker also takes control (clients.claim), and reloading then would interrupt
    // whatever the visitor has started; this page already runs the newest files.
    const hadController = !!navigator.serviceWorker.controller;
    let reloading = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadController || reloading) return;
      reloading = true;
      location.reload();
    });
    navigator.serviceWorker.register('sw.js').then((reg) => {
      const offer = (w) => toast('새 버전이 준비되었습니다.', { action: { label: '업데이트', run: () => w.postMessage({ type: 'SKIP_WAITING' }) } });
      if (reg.waiting && navigator.serviceWorker.controller) offer(reg.waiting);
      reg.addEventListener('updatefound', () => {
        const w = reg.installing;
        if (!w) return;
        w.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) offer(w); });
      });
      setInterval(() => reg.update().catch(() => {}), 60 * 60 * 1000);
    }).catch(() => {});
  }

  function boot() {
    applyTheme();
    buildChrome();
    Play.load();
    const fromHash = CS.parseHash();
    const last = views[fromHash.id] ? fromHash.id : store.get('cs5.view', 'play');
    CS.go(views[last] ? last : 'play', views[fromHash.id] ? fromHash.arg : null);
    window.addEventListener('hashchange', () => {
      const { id, arg } = CS.parseHash();
      if (views[id] && (!currentView || currentView.id !== id || (arg || null) !== currentArg)) CS.go(id, arg);
    });
    registerSW();
    // Check the engine server in the background (status light).
    if (navigator.onLine !== false) CS.warm().catch(() => {});
    window.addEventListener('online', () => CS.warm(true).catch(() => {}));
    window.addEventListener('offline', () => renderStatus());
  }

  CS.boot = boot;
})();
