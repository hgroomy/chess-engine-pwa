/*
 * online.js — online play for Chess Studio: guest identity, rated matchmaking, friend
 * rooms (6-letter codes / links) and the online game screen.
 * The chess-online server checks every move and runs the clocks; this file shows the
 * game and sends the player's actions. Updates arrive by long-polling.
 */
(function () {
  'use strict';
  const CS = window.CS;
  const { h, store, toast, openSheet, confirmSheet, Sound } = CS;
  const R = window.ChessRules;
  const UI = window.ChessBoardUI;

  const DEFAULT_ONLINE = 'https://yinpwinhrdfrtidpxqlb.supabase.co/functions/v1/chess-online?forceFunctionRegion=ap-southeast-2';
  const MATCH_TCS = [
    { id: '3+2', label: '3+2', name: '3분 + 2초', kind: '블리츠' },
    { id: '5+3', label: '5+3', name: '5분 + 3초', kind: '블리츠' },
    { id: '10+0', label: '10+0', name: '10분', kind: '래피드' },
    { id: '15+10', label: '15+10', name: '15분 + 10초', kind: '래피드' },
    { id: '30+0', label: '30+0', name: '30분', kind: '클래식' },
  ];
  const FRIEND_TCS = [{ id: 'none', label: '무제한', name: '시간 제한 없음', kind: '' }].concat(MATCH_TCS);
  const tcName = (id) => (FRIEND_TCS.find((t) => t.id === id) || FRIEND_TCS[0]).name;
  const ONLINE_MS = 50000; // seen within this → shown as connected (presence is refreshed about every 20 s)
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const otherSide = (c) => (c === 'w' ? 'b' : 'w');

  function sideToMove(room) {
    const first = room.startFen.split(' ')[1] === 'b' ? 'b' : 'w';
    return room.moves.length % 2 === 0 ? first : otherSide(first);
  }

  // ------------------------------------------------------------------ identity (guest account on this device)
  function hex(n) {
    const b = new Uint8Array(n);
    crypto.getRandomValues(b);
    return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  }
  function uuid() {
    if (crypto.randomUUID) return crypto.randomUUID();
    const b = new Uint8Array(16);
    crypto.getRandomValues(b);
    b[6] = (b[6] & 0x0f) | 0x40;
    b[8] = (b[8] & 0x3f) | 0x80;
    const x = Array.from(b, (v) => v.toString(16).padStart(2, '0')).join('');
    return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20)}`;
  }
  function identity() {
    let id = store.get('cs5.online', null);
    if (!id || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id.pid) || !/^[0-9a-f]{48}$/.test(id.secret)) {
      id = { pid: uuid(), secret: hex(24), name: '손님' + String(1000 + Math.floor(Math.random() * 9000)), created: Date.now() };
      store.set('cs5.online', id);
    }
    return id;
  }
  function setName(name) {
    const id = identity();
    id.name = name;
    store.set('cs5.online', id);
  }
  const cleanName = (s) => Array.from(String(s || '').normalize('NFC').replace(/[\u0000-\u001f\u007f<>&"'`\\]/g, '').replace(/\s+/g, ' ').trim()).slice(0, 12).join('');
  const cleanCode = (s) => {
    const c = String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    return /^[A-Z0-9]{6}$/.test(c) ? c : null;
  };

  // ------------------------------------------------------------------ server API
  const endpoint = () => (CS.settings.onlineEndpoint || '').trim() || DEFAULT_ONLINE;
  const sync = { offset: 0, best: Infinity }; // server time ≈ Date.now() + offset
  const serverNow = () => Date.now() + sync.offset;

  function apiError(message, code, extra) { return Object.assign(new Error(message), { code }, extra || {}); }

  /** POST one action. Plain-text JSON keeps the request "simple" (no CORS preflight round trip). */
  async function api(action, payload, opts = {}) {
    const id = identity();
    const body = JSON.stringify(Object.assign({ action, pid: id.pid, secret: id.secret, name: id.name }, payload || {}));
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs || 15000);
    const onAbort = () => ctrl.abort();
    if (opts.signal) {
      if (opts.signal.aborted) ctrl.abort();
      else opts.signal.addEventListener('abort', onAbort, { once: true });
    }
    const t0 = Date.now();
    let res, data = null;
    try {
      res = await fetch(endpoint(), { method: 'POST', body, signal: ctrl.signal, cache: 'no-store' });
      try { data = await res.json(); } catch (e) { data = null; }
    } catch (e) {
      if (opts.signal && opts.signal.aborted) throw apiError('취소됨', 'aborted');
      if (ctrl.signal.aborted) throw apiError('온라인 서버 응답이 너무 늦습니다.', 'timeout');
      throw apiError(navigator.onLine === false ? '인터넷 연결이 없습니다.' : '온라인 서버에 연결하지 못했습니다.', 'network');
    } finally {
      clearTimeout(timer);
      if (opts.signal) opts.signal.removeEventListener('abort', onAbort);
    }
    const t1 = Date.now();
    const now = data && (data.now || (data.room && data.room.now));
    if (typeof now === 'number' && action !== 'wait' && action !== 'match') {
      const half = (t1 - t0) / 2;
      if (half <= sync.best * 1.5 + 30) { sync.offset = now - (t0 + half); sync.best = Math.min(sync.best, half); }
    }
    if (!res.ok || !data || data.ok === false) {
      throw apiError((data && data.error) || `온라인 서버 오류 (${res.status})`, (data && data.code) || 'http_' + res.status, { status: res.status, room: data && data.room, waitMs: data && data.waitMs });
    }
    return data;
  }

  async function ping() {
    const t0 = Date.now();
    const u = new URL(endpoint());
    u.searchParams.set('db', '1');
    let res;
    try { res = await fetch(u.toString(), { cache: 'no-store' }); } catch (e) { throw new Error('온라인 서버에 연결하지 못했습니다.'); }
    const data = await res.json().catch(() => null);
    if (!res.ok || !data || !data.ok) throw new Error((data && data.error) || `HTTP ${res.status}`);
    return Object.assign(data, { ms: Date.now() - t0 });
  }

  const shareLink = (code) => location.origin + location.pathname + '#/online/' + code;

  async function shareInvite(code, watch) {
    const text = watch ? `체스 대국을 같이 봐요! 👀\n방 코드: ${code}\n${shareLink(code)}` : `체스 한 판 둬요! ♟️\n방 코드: ${code}\n${shareLink(code)}`;
    const r = await CS.shareOrCopy('체스 스튜디오 초대', text);
    if (r === 'copied') toast('초대 문구와 링크를 복사했습니다.');
    else if (r === 'failed') toast('복사하지 못했습니다. 코드를 직접 알려 주세요: ' + code);
  }

  /** Save a finished online game in the local records (once). */
  function saveRecord(room) {
    if (!room.me || !room.result) return;
    const id = 'on-' + room.code;
    if (CS.records.all().some((r) => r.id === id)) return;
    const me = room.me, opp = otherSide(me);
    const pos = new R.Position(room.startFen);
    const sans = [];
    for (const u of room.moves) {
      const m = pos.parseUci(u);
      if (!m) break;
      sans.push(pos.san(m));
      pos.play(m);
    }
    const outcome = room.result === '1/2-1/2' ? 'draw' : ((room.result === '1-0') === (me === 'w') ? 'win' : 'loss');
    CS.records.add({
      id, mode: 'online', date: room.ended || Date.now(), userColor: me, result: room.result, reason: room.reason, outcome,
      startFen: room.startFen, ucis: room.moves.slice(), sans, tc: room.tcId, rated: room.rated, kind: room.kind, code: room.code,
      myName: room.names[me], opp: { name: room.names[opp], rating: room.ratings ? room.ratings[opp] : null },
      ratingDelta: room.delta ? room.delta[me] : null,
    });
  }

  function banner(text, buttons, note) {
    return h('div', { class: 'offer-banner' },
      h('div', { class: 'offer-text' }, text),
      note ? h('div', { class: 'small muted' }, note) : null,
      buttons && buttons.length ? h('div', { class: 'row gap' }, buttons.map(([label, tone, fn]) => h('button', { type: 'button', class: 'btn small ' + tone, onclick: fn }, label))) : null);
  }
  /** Live countdown text: data-to (count down to) or data-from (count up from), server time. */
  const countdown = (attrs) => h('span', Object.assign({ class: 'cd' }, attrs), '');
  function paintCountdowns(root) {
    if (!root) return;
    for (const el of root.querySelectorAll('.cd')) {
      const now = serverNow();
      const v = el.dataset.to ? Math.max(0, Math.ceil((+el.dataset.to - now) / 1000)) : Math.max(0, Math.floor((now - +el.dataset.from) / 1000));
      if (el.textContent !== String(v)) el.textContent = String(v);
    }
  }

  // ==================================================================
  // Online game screen
  // ==================================================================
  class OnlineGame {
    constructor(code, main) {
      this.code = code;
      this.main = main;
      this.room = null;
      this.pos = null;
      this.sans = [];
      this.pending = null;
      this.ctrl = null;
      this.stopped = false;
      this.net = 'ok';
      this.failures = 0;
      this.ui = null;
      this.ticker = null;
      this.statusSig = '';
      this.playersSig = '';
      this.lastPoke = 0;
      this.onVis = () => { if (document.visibilityState === 'visible') this.kick(); };
      this.onOnline = () => this.kick();
    }

    async start() {
      this.stopped = false;
      this.renderLoading();
      document.addEventListener('visibilitychange', this.onVis);
      window.addEventListener('online', this.onOnline);
      try {
        const d = await api('join', { code: this.code });
        if (this.stopped) return;
        if (d.me && d.me.name && d.me.name !== identity().name) setName(d.me.name);
        this.apply(d.room, { initial: true });
        this.loop();
      } catch (e) {
        if (!this.stopped) this.renderError(e);
      }
    }

    stop() {
      this.stopped = true;
      if (this.ctrl) this.ctrl.abort();
      clearInterval(this.ticker);
      document.removeEventListener('visibilitychange', this.onVis);
      window.removeEventListener('online', this.onOnline);
      this.ui = null;
    }

    /** Restart the long-poll right away (app came back to the foreground, network returned). */
    kick() { if (this.ctrl) this.ctrl.abort(); }

    async loop() {
      while (!this.stopped && this.room) {
        this.ctrl = new AbortController();
        try {
          const d = await api('wait', { code: this.code, since: this.room.version }, { signal: this.ctrl.signal, timeoutMs: 32000 });
          if (this.stopped) return;
          this.failures = 0;
          this.setNet('ok');
          this.apply(d.room);
        } catch (e) {
          if (this.stopped) return;
          if (e.code === 'aborted') continue;
          if (e.code === 'not_found') { this.renderError(e); return; }
          this.failures++;
          this.setNet('trouble');
          await sleep(Math.min(8000, 800 * this.failures));
        }
      }
    }

    setNet(state) {
      if (this.net === state) return;
      this.net = state;
      this.refreshStatus(true);
    }

    /** opts.rebuild: redraw everything even if the version is unchanged (after an own action). */
    apply(room, opts = {}) {
      if (!room || this.stopped) return;
      const prev = this.room;
      if (prev && room.version < prev.version) return; // an older copy (replies can cross)
      this.room = room;
      if (prev && room.version === prev.version && !opts.rebuild && !opts.initial) {
        // nothing moved (long-poll timeout, presence refresh): keep the board and any half-made move
        if (this.ui) { this.renderPlayers(); this.refreshStatus(true); }
        return;
      }
      if (this.pending && room.moves.length > this.pending.ply) this.pending = null;
      const pos = new R.Position(room.startFen);
      const sans = [];
      for (const u of room.moves) {
        const m = pos.parseUci(u);
        if (!m) break;
        sans.push(pos.san(m));
        pos.play(m);
      }
      if (this.pending && room.status === 'active' && room.moves.length === this.pending.ply) {
        const m = pos.parseUci(this.pending.uci);
        if (m) { sans.push(pos.san(m)); pos.play(m); }
      }
      this.pos = pos;
      this.sans = sans;
      let animate = false;
      if (prev && room.moves.length > prev.moves.length) {
        const lastMover = room.moves.length % 2 === 1 ? (room.startFen.split(' ')[1] === 'b' ? 'b' : 'w') : (room.startFen.split(' ')[1] === 'b' ? 'w' : 'b');
        if (lastMover !== room.me) { CS.moveSound(pos); animate = true; }
      }
      if (prev && room.me && room.drawOffer && room.drawOffer !== room.me && prev.drawOffer !== room.drawOffer) Sound.play('notify');
      if (prev && room.me && room.rematch && room.rematch.by !== room.me && !prev.rematch) Sound.play('notify');
      if (prev && prev.status === 'waiting' && room.status === 'active') { Sound.play('success'); this.ui = null; }
      if (room.status === 'over' && (!prev || prev.status !== 'over')) this.onOver(!!prev && !opts.initial);
      this.render(animate);
      if (room.next && (!prev || !prev.next || opts.initial)) this.goNext(room.next, opts.initial);
    }

    onOver(live) {
      const r = this.room;
      saveRecord(r);
      if (!live) return;
      if (!r.me) return;
      if (!r.result) { Sound.play('end'); return; }
      const win = r.result !== '1/2-1/2' && (r.result === '1-0') === (r.me === 'w');
      Sound.play(win ? 'success' : 'end');
      setTimeout(() => this.showResult(), 550);
    }

    goNext(code, initial) {
      if (initial) return; // opened an old room: offer the link in the status card instead
      toast('재대결을 시작합니다!');
      setTimeout(() => { if (!this.stopped) CS.go('online', code); }, 700);
    }

    showResult() {
      const r = this.room;
      if (this.stopped || !r || r.status !== 'over' || !r.me || !r.result) return;
      const me = r.me;
      const outcome = r.result === '1/2-1/2' ? 'draw' : ((r.result === '1-0') === (me === 'w') ? 'win' : 'loss');
      const title = outcome === 'win' ? '승리했습니다! 🎉' : outcome === 'loss' ? '아쉽게 졌습니다' : '무승부';
      const opp = r.names[otherSide(me)];
      const body = h('div', { class: 'result-box' },
        h('div', { class: 'result-score ' + outcome, text: r.result.replace('1/2-1/2', '½-½') }),
        h('p', { class: 'sheet-text', text: `${CS.REASON_TEXT[r.reason] || r.reason} · 상대: ${opp} · ${Math.ceil(r.moves.length / 2)}수` }),
        r.rated && r.delta ? h('p', { class: 'sheet-text', text: `레이팅 ${r.ratings[me]} → ${r.newRatings ? r.newRatings[me] : r.ratings[me] + r.delta[me]} (${r.delta[me] >= 0 ? '+' : ''}${r.delta[me]})` }) : null);
      const actions = [{ label: '로비로', run: (close) => { close(); CS.go('online'); } }];
      if (r.seated.w && r.seated.b && !r.next) actions.push({ label: '재대결', run: (close) => { close(); this.rematch('offer'); } });
      actions.push(outcome === 'loss'
        ? { label: '패배 원인 보기', tone: 'primary', run: (close) => { close(); CS.openReview('on-' + r.code, { focus: 'turning' }); } }
        : { label: '게임 리뷰', tone: 'primary', run: (close) => { close(); CS.openReview('on-' + r.code); } });
      openSheet('대국 결과', h('div', {}, h('p', { class: 'result-title', text: title }), body), actions);
    }

    // ---------------------------------------------------------------- moves & actions
    myTurn() {
      const r = this.room;
      return !!r && r.status === 'active' && !!r.me && !this.pending && sideToMove(r) === r.me;
    }

    userMove(from, to, promo) {
      if (!this.myTurn()) return false;
      const m = this.pos.parseUci(from + to + (promo || ''));
      if (!m) return false;
      const p = { uci: R.moveToUci(m), ply: this.room.moves.length };
      this.pending = p;
      this.sans.push(this.pos.san(m));
      this.pos.play(m);
      CS.moveSound(this.pos);
      this.render(true);
      this.sendMove(p);
      return true;
    }

    async sendMove(p) {
      try {
        const d = await api('move', { code: this.code, ply: p.ply, uci: p.uci });
        if (this.pending === p) this.pending = null;
        this.apply(d.room, { rebuild: true });
      } catch (e) {
        if (this.stopped) return;
        if (this.pending === p) this.pending = null;
        if (e.room) this.apply(e.room, { rebuild: true });
        else await this.resync();
        if (e.code !== 'stale') { Sound.play('error'); toast(e.code === 'network' || e.code === 'timeout' ? '수를 보내지 못했습니다. 연결을 확인하고 다시 두세요.' : e.message, { tone: 'error' }); }
      }
    }

    async resync() {
      try {
        const d = await api('get', { code: this.code });
        this.apply(d.room, { rebuild: true });
      } catch (e) {
        if (this.room) this.apply(this.room, { rebuild: true });
      }
    }

    async act(action, extra) {
      try {
        const d = await api(action, Object.assign({ code: this.code }, extra || {}));
        this.apply(d.room, { rebuild: true });
        return d;
      } catch (e) {
        if (e.room) this.apply(e.room, { rebuild: true });
        toast(e.message, { tone: 'error' });
        return null;
      }
    }

    async resign() {
      if (await confirmSheet('기권', '정말 기권하시겠어요? 상대의 승리로 기록됩니다.', '기권', 'danger')) this.act('resign');
    }

    async abort() {
      if (await confirmSheet('대국 취소', '이 대국을 취소할까요? 기록과 레이팅에 남지 않습니다.', '대국 취소', 'danger')) this.act('abort');
    }

    async draw(op) {
      const d = await this.act('draw', { op });
      if (d && op === 'offer' && d.room.status === 'active') toast('무승부를 제안했습니다.');
    }

    claim() { this.act('claim'); }

    async rematch(op) {
      const d = await this.act('rematch', { op });
      if (d && op === 'offer' && d.room.rematch && d.room.rematch.by === d.room.me && !d.room.next) toast('재대결을 신청했습니다.');
    }

    async cancelRoom() {
      if (!(await confirmSheet('방 닫기', '이 방을 닫을까요? 친구가 더 이상 들어올 수 없습니다.', '방 닫기', 'danger'))) return;
      const d = await this.act('cancel');
      if (d) CS.go('online');
    }

    // ---------------------------------------------------------------- clocks & timers
    remaining(side) {
      const r = this.room;
      if (!r || !r.clock) return null;
      let t = r.clock[side];
      if (r.status === 'active' && r.clock.at && sideToMove(r) === side) t -= Math.max(0, serverNow() - r.clock.at - (r.lag || 0));
      return t;
    }

    tick() {
      if (this.stopped || !this.ui || !this.room) return;
      const r = this.room;
      this.renderClocks();
      paintCountdowns(this.ui.root);
      this.refreshStatus(false);
      if (this.playersSignature() !== this.playersSig) this.renderPlayers();
      // a flag fell or a first move is overdue: let the server settle it now
      if (r.status === 'active' && r.deadline && serverNow() > r.deadline + 300 && Date.now() - this.lastPoke > 2500) {
        this.lastPoke = Date.now();
        this.resync();
      }
    }

    // ---------------------------------------------------------------- rendering
    renderLoading() {
      const main = this.main;
      if (!main) return;
      main.innerHTML = '';
      main.appendChild(h('section', { class: 'view list-view' },
        h('div', { class: 'card center-card' }, h('div', { class: 'status-line thinking' }, h('span', { class: 'spinner' }), `방 ${this.code}에 들어가는 중…`))));
    }

    renderError(e) {
      const main = this.main;
      if (!main || this.stopped) return;
      this.ui = null;
      clearInterval(this.ticker);
      main.innerHTML = '';
      main.appendChild(h('section', { class: 'view list-view' },
        h('div', { class: 'card center-card' },
          h('div', { class: 'status-line error', text: e.code === 'not_found' ? '방을 찾을 수 없습니다.' : '온라인 서버에 연결하지 못했습니다.' }),
          h('p', { class: 'small muted', text: e.code === 'not_found' ? `코드 ${this.code}를 다시 확인해 주세요. 방이 닫혔거나 오래되어 지워졌을 수 있습니다.` : e.message }),
          h('div', { class: 'row gap center' },
            e.code === 'not_found' ? null : h('button', { type: 'button', class: 'btn primary', onclick: () => this.start() }, '다시 시도'),
            h('button', { type: 'button', class: 'btn', onclick: () => CS.go('online') }, '로비로')))));
    }

    render(animate) {
      if (this.stopped || !this.main || !this.room) return;
      if (this.room.status === 'waiting') this.renderWaiting();
      else this.renderGame(animate);
    }

    renderWaiting() {
      const r = this.room;
      const main = this.main;
      this.ui = null;
      clearInterval(this.ticker);
      main.innerHTML = '';
      const pref = r.colorPref === 'w' ? '백' : r.colorPref === 'b' ? '흑' : '무작위';
      main.appendChild(h('section', { class: 'view list-view online-wait' },
        h('div', { class: 'card wait-card' },
          h('div', { class: 'small muted', text: '방 코드' }),
          h('div', { class: 'room-code mono', text: r.code, 'aria-label': '방 코드 ' + r.code.split('').join(' ') }),
          h('p', { class: 'sheet-text', text: r.host ? '친구가 이 코드를 입력하거나 링크를 열면 바로 대국이 시작됩니다.' : '방장이 대국을 시작하기를 기다리는 중입니다.' }),
          r.host ? h('div', { class: 'row gap center' },
            h('button', { type: 'button', class: 'btn primary', onclick: () => shareInvite(r.code) }, '초대 링크 보내기'),
            h('button', { type: 'button', class: 'btn', onclick: async () => { if (await CS.copyText(r.code)) toast('코드를 복사했습니다: ' + r.code); } }, '코드 복사')) : null,
          h('p', { class: 'small muted', text: `시간: ${tcName(r.tcId)} · 방장 색: ${pref} · 친선 대국` }),
          h('div', { class: 'status-line thinking center' }, h('span', { class: 'spinner' }), '친구를 기다리는 중…'),
          h('div', { class: 'row gap center' },
            r.host ? h('button', { type: 'button', class: 'btn danger-text', onclick: () => this.cancelRoom() }, '방 닫기') : null,
            h('button', { type: 'button', class: 'btn', onclick: () => CS.go('online') }, '로비로')))));
    }

    buildGame() {
      const main = this.main;
      main.innerHTML = '';
      const root = h('section', { class: 'view play online-game' });
      const boardEl = h('div', { class: 'board' });
      const top = h('div', { class: 'player top' });
      const bottom = h('div', { class: 'player bottom' });
      const status = h('div', { class: 'card status-card' });
      const moves = h('div', { class: 'card moves-card' });
      const actions = h('div', { class: 'actions' });
      root.append(
        h('div', { class: 'stage no-eval' }, top, h('div', { class: 'board-row' }, h('div', { class: 'board-holder' }, boardEl)), bottom),
        h('aside', { class: 'panel' }, status, moves, actions));
      main.appendChild(root);
      const board = CS.makeBoard(boardEl, { onMove: (f, t, p) => this.userMove(f, t, p) });
      board.setOrientation(this.room.me === 'b' ? 'black' : 'white');
      this.ui = { root, board, top, bottom, status, moves, actions };
      this.statusSig = '';
      this.playersSig = '';
      clearInterval(this.ticker);
      this.ticker = setInterval(() => this.tick(), 250);
    }

    renderGame(animate) {
      if (!this.ui) { this.buildGame(); animate = false; }
      const r = this.room, ui = this.ui, pos = this.pos;
      ui.board.setPosition(UI.placementOf(pos), { lastMove: CS.lastMoveOf(pos), check: CS.checkSquare(pos), animate });
      ui.board.setMovable(this.myTurn() ? { color: r.me === 'w' ? 'white' : 'black', dests: UI.destsOf(pos, R) } : null);
      this.renderPlayers();
      this.refreshStatus(true);
      this.renderMoves();
      this.renderActions();
    }

    playersSignature() {
      const r = this.room;
      const on = (s) => (r.me === s || (r.seen && r.seen[s] && serverNow() - r.seen[s] < ONLINE_MS) ? 1 : 0);
      return [r.version, this.pending ? 1 : 0, on('w'), on('b'), this.ui ? this.ui.board.orientation : ''].join('|');
    }

    renderPlayers() {
      const r = this.room, ui = this.ui;
      if (!ui) return;
      this.playersSig = this.playersSignature();
      const topSide = ui.board.orientation === 'white' ? 'b' : 'w';
      const mat = CS.material(this.pos);
      const strip = (el, side) => {
        el.innerHTML = '';
        const isMe = r.me === side;
        const name = (r.names && r.names[side]) || (side === 'w' ? '백' : '흑');
        const rating = r.ratings && r.ratings[side];
        const delta = r.delta && typeof r.delta[side] === 'number' ? r.delta[side] : null;
        const seen = r.seen && r.seen[side];
        const online = isMe || (seen && serverNow() - seen < ONLINE_MS);
        const toMove = r.status === 'active' && sideToMove(r) === side && !(this.pending && isMe);
        el.classList.toggle('to-move', toMove);
        const sub = [side === 'w' ? '백' : '흑', rating ? String(rating) : null, delta !== null ? (delta >= 0 ? '+' : '') + delta : null].filter(Boolean).join(' · ');
        const dot = isMe ? null : h('span', { class: 'presence' + (online ? ' on' : ''), title: online ? '접속 중' : '연결 끊김', 'aria-label': online ? '접속 중' : '연결 끊김' });
        el.append(
          h('div', { class: 'pl-avatar ' + side }, isMe ? '🙂' : '👤', dot),
          h('div', { class: 'pl-info' },
            h('div', { class: 'pl-name', text: isMe ? name + ' (나)' : name }),
            h('div', { class: 'pl-sub', text: sub })));
        const caps = side === 'w' ? mat.capturedByWhite : mat.capturedByBlack;
        el.appendChild(CS.capturedEl(caps, side !== 'w', side === 'w' ? mat.diff : -mat.diff));
        if (r.clock) el.appendChild(h('div', { class: 'clock' + (toMove ? ' running' : ''), 'data-side': side }));
      };
      strip(ui.top, topSide);
      strip(ui.bottom, otherSide(topSide));
      this.renderClocks();
    }

    renderClocks() {
      if (!this.ui || !this.room || !this.room.clock) return;
      for (const el of this.ui.root.querySelectorAll('.clock')) {
        const t = this.remaining(el.dataset.side);
        const txt = CS.fmtClock(t);
        if (el.textContent !== txt) el.textContent = txt;
        el.classList.toggle('low', t < 20000);
      }
    }

    statusState() {
      const r = this.room, me = r.me;
      const opp = me ? otherSide(me) : null;
      let away = 0;
      if (me && r.status === 'active' && r.seen && r.seen[opp]) {
        const ms = serverNow() - r.seen[opp];
        away = ms > r.awayMs ? 2 : ms > ONLINE_MS ? 1 : 0;
      }
      const abort = r.abortAt && serverNow() < r.abortAt ? 1 : 0;
      return { away, abort, sig: [r.version, this.pending ? 1 : 0, this.net, away, abort, this.pos.inCheck() ? 1 : 0].join('|') };
    }

    refreshStatus(force) {
      if (!this.ui || !this.room) return;
      const st = this.statusState();
      if (!force && st.sig === this.statusSig) return;
      this.statusSig = st.sig;
      this.renderStatus(st);
    }

    renderStatus(st) {
      const r = this.room, ui = this.ui;
      const me = r.me, opp = me ? otherSide(me) : null;
      ui.status.innerHTML = '';
      const add = (el) => { if (el) ui.status.appendChild(el); };
      const res = r.result ? r.result.replace('1/2-1/2', '½-½') : '';
      if (r.status === 'over') {
        let text, tone = '';
        if (!r.result) text = r.reason === 'cancelled' ? '방이 닫혔습니다.' : '대국이 취소되었습니다 (기록·레이팅에 반영되지 않음).';
        else if (!me) text = `${r.result === '1-0' ? r.names.w + ' 승리' : r.result === '0-1' ? r.names.b + ' 승리' : '무승부'} · ${CS.REASON_TEXT[r.reason] || r.reason} (${res})`;
        else {
          const outcome = r.result === '1/2-1/2' ? 'draw' : ((r.result === '1-0') === (me === 'w') ? 'win' : 'loss');
          text = `${outcome === 'win' ? '승리' : outcome === 'loss' ? '패배' : '무승부'} · ${CS.REASON_TEXT[r.reason] || r.reason} (${res})`;
          tone = outcome;
        }
        add(h('div', { class: 'status-line ' + tone, text }));
        if (me && r.rated && r.delta) {
          const d = r.delta[me];
          add(h('p', { class: 'small', text: `레이팅 ${r.ratings[me]} → ${r.newRatings ? r.newRatings[me] : r.ratings[me] + d} (${d >= 0 ? '+' : ''}${d})` }));
        }
        if (r.next) {
          add(banner('재대결 방이 열렸습니다.', [['재대결로 이동', 'primary', () => CS.go('online', r.next)]]));
        } else if (me && r.seated.w && r.seated.b) {
          if (r.rematch && r.rematch.by === opp) add(banner('상대가 재대결을 신청했습니다.', [['수락', 'primary', () => this.rematch('offer')], ['거절', '', () => this.rematch('decline')]]));
          else if (r.rematch && r.rematch.by === me) add(h('p', { class: 'small muted', text: '재대결을 신청했습니다. 상대의 답을 기다리는 중…' }));
          else if (r.rematchDeclined === opp) add(h('p', { class: 'small muted', text: '상대가 재대결을 거절했습니다.' }));
        }
      } else if (r.status === 'active') {
        const turn = sideToMove(r);
        if (!me) add(h('div', { class: 'status-line', text: `관전 중 · ${turn === 'w' ? '백' : '흑'} 차례` }));
        else if (this.pending) add(h('div', { class: 'status-line thinking' }, h('span', { class: 'spinner' }), '수를 보내는 중…'));
        else if (turn === me) add(h('div', { class: 'status-line ' + (this.pos.inCheck() ? 'check' : 'turn'), text: this.pos.inCheck() ? '체크! 킹을 지키세요.' : `당신 차례입니다 (${me === 'w' ? '백' : '흑'})` }));
        else add(h('div', { class: 'status-line', text: '상대 차례입니다.' }));
        if (me && st.abort) {
          add(h('p', { class: 'small muted' }, turn === me ? '첫 수를 ' : '상대가 ', countdown({ 'data-to': r.abortAt }), turn === me ? '초 안에 두세요. 두지 않으면 대국이 취소됩니다.' : '초 안에 첫 수를 두지 않으면 대국이 취소됩니다.'));
        }
        if (me && r.drawOffer === opp) add(banner('상대가 무승부를 제안했습니다.', [['수락', 'primary', () => this.draw('accept')], ['거절', '', () => this.draw('decline')]]));
        else if (me && r.drawOffer === me) add(h('p', { class: 'small muted', text: '무승부를 제안했습니다. 상대의 답을 기다리는 중…' }));
        if (me && st.away) {
          const seen = r.seen[opp];
          const claimable = st.away === 2;
          add(banner(h('span', {}, '상대의 연결이 끊겼습니다 (', countdown({ 'data-from': seen }), '초).'),
            claimable ? [[r.moves.length < 2 ? '대국 취소' : '승리 선언', 'primary', () => this.claim()]] : [],
            claimable ? '상대가 돌아오지 않으면 승리를 선언할 수 있습니다.' : h('span', {}, countdown({ 'data-to': seen + r.awayMs }), '초 뒤에도 돌아오지 않으면 승리를 선언할 수 있습니다.')));
        }
      }
      if (this.net === 'trouble') add(h('p', { class: 'small error-text', text: '연결이 불안정합니다. 다시 연결하는 중…' }));
      const op = window.OpeningBook && window.OpeningBook.find(R, r.startFen, r.moves);
      if (op) add(h('div', { class: 'opening', text: `${op.eco} · ${op.ko}` }));
      add(h('div', { class: 'small muted room-meta', text: `방 ${r.code} · ${tcName(r.tcId)} · ${r.rated ? '레이팅 대국' : '친선 대국'}` }));
      paintCountdowns(ui.status);
    }

    renderMoves() {
      const ui = this.ui;
      ui.moves.innerHTML = '';
      ui.moves.appendChild(CS.moveListEl(this.room.startFen, this.sans, { current: this.sans.length, empty: '첫 수를 기다리는 중입니다.' }));
      requestAnimationFrame(() => { if (this.ui) ui.moves.scrollTop = ui.moves.scrollHeight; });
    }

    renderActions() {
      const r = this.room, ui = this.ui;
      const me = r.me;
      ui.actions.innerHTML = '';
      const btn = (label, fn, cls, disabled) => h('button', { type: 'button', class: 'btn ' + (cls || ''), disabled: !!disabled, onclick: fn }, label);
      if (r.status === 'active' && me) {
        ui.actions.append(
          btn('무승부 제안', () => this.draw('offer'), '', r.moves.length < 2 || r.drawOffer === me),
          r.moves.length < 2 ? btn('대국 취소', () => this.abort(), 'danger-text') : btn('기권', () => this.resign(), 'danger-text'));
      }
      if (r.status === 'over' && me && r.seated.w && r.seated.b && !r.next) {
        const asked = !!(r.rematch && r.rematch.by === me);
        ui.actions.append(btn(asked ? '재대결 신청함' : '재대결', () => this.rematch('offer'), 'primary', asked));
      }
      if (r.status === 'over' && me && r.result) ui.actions.append(btn('게임 리뷰', () => CS.openReview('on-' + r.code)));
      ui.actions.append(btn('뒤집기', () => { ui.board.flip(); this.renderPlayers(); }));
      if (r.kind === 'friend' && r.status === 'active') ui.actions.append(btn('관전 링크', () => shareInvite(r.code, true)));
      ui.actions.append(btn('로비로', () => CS.go('online')));
    }
  }

  // ==================================================================
  // Lobby
  // ==================================================================
  const Online = {
    main: null, game: null, search: null, profile: null, rooms: null, lobbyError: null, searchTimer: null,
    defaultEndpoint: () => DEFAULT_ONLINE,
    ping,
    identity,

    mount(main, arg) {
      this.main = main;
      const code = arg ? cleanCode(arg) : null;
      if (code) {
        this.game = new OnlineGame(code, main);
        this.game.start();
        return;
      }
      this.rooms = null; // shown again once refreshed: a game in the old list may have ended
      this.renderLobby();
      this.refreshLobby();
    },

    unmount() {
      if (this.game) { this.game.stop(); this.game = null; }
      if (this.search) this.cancelSearch(true);
      this.main = null;
    },

    async refreshLobby() {
      try {
        const [hello, mine] = await Promise.all([api('hello', {}), api('mine', {})]);
        this.profile = hello.me;
        this.rooms = mine.rooms || [];
        this.lobbyError = null;
        if (hello.me && hello.me.name && hello.me.name !== identity().name) setName(hello.me.name);
      } catch (e) {
        this.lobbyError = e.message;
      }
      if (this.main && !this.game) this.renderLobby();
    },

    renderLobby() {
      const main = this.main;
      if (!main || this.game) return;
      main.innerHTML = '';
      const id = identity();
      const p = this.profile;
      const wrap = h('section', { class: 'view list-view online-lobby' },
        h('div', { class: 'page-head' }, h('h1', { text: '온라인 대국' }), h('span', { class: 'small muted', text: '서버가 모든 수와 시간을 확인합니다' })));

      const record = p ? (p.games ? `${p.games}전 ${p.wins}승 ${p.draws}무 ${p.losses}패` : '아직 레이팅 대국이 없습니다') : (this.lobbyError ? '' : '불러오는 중…');
      wrap.appendChild(h('div', { class: 'card profile-card' },
        h('div', { class: 'pl-avatar w', text: '🙂' }),
        h('div', { class: 'profile-info' },
          h('div', { class: 'profile-name', text: id.name }),
          h('div', { class: 'small muted', text: (p ? `레이팅 ${p.rating}` : '레이팅 …') + (record ? ' · ' + record : '') })),
        h('button', { type: 'button', class: 'btn small', onclick: () => this.editName() }, '이름 바꾸기')));

      if (this.lobbyError) {
        wrap.appendChild(h('div', { class: 'card' },
          h('div', { class: 'status-line error', text: '온라인 서버에 연결하지 못했습니다.' }),
          h('p', { class: 'small muted', text: this.lobbyError }),
          h('div', { class: 'row gap' },
            h('button', { type: 'button', class: 'btn primary small', onclick: () => { this.lobbyError = null; this.renderLobby(); this.refreshLobby(); } }, '다시 시도'),
            h('button', { type: 'button', class: 'btn small', onclick: () => CS.openSettings() }, '서버 설정'))));
      }

      const active = (this.rooms || []).filter((x) => x.status !== 'over');
      if (active.length) {
        const list = h('div', { class: 'room-list' });
        for (const x of active) {
          const mine = x.me;
          let state;
          if (x.status === 'waiting') state = `친구를 기다리는 중 · 코드 ${x.code}`;
          else state = `${tcName(x.tcId)} · ${Math.ceil(x.moves.length / 2)}수 · ${mine && sideToMove(x) === mine ? '내 차례' : '상대 차례'}`;
          const title = x.status === 'waiting' ? '내가 만든 방' : `${x.names.w || '백'} vs ${x.names.b || '흑'}`;
          list.appendChild(h('div', { class: 'room-row' + (x.status === 'active' && mine && sideToMove(x) === mine ? ' my-turn' : '') },
            h('div', {}, h('div', { class: 'rec-title', text: title }), h('div', { class: 'small muted', text: state })),
            h('button', { type: 'button', class: 'btn small primary', onclick: () => CS.go('online', x.code) }, x.status === 'waiting' ? '열기' : '이어서')));
        }
        wrap.appendChild(h('div', { class: 'card' }, h('h2', { text: '진행 중인 온라인 대국' }), list));
      }

      wrap.appendChild(this.matchCard());

      const codeInput = h('input', {
        class: 'input code-input mono', type: 'text', maxlength: '9', placeholder: '방 코드 6자리', autocomplete: 'off',
        autocapitalize: 'characters', spellcheck: 'false', 'aria-label': '방 코드',
        onkeydown: (e) => { if (e.key === 'Enter') this.joinCode(codeInput.value); },
      });
      wrap.appendChild(h('div', { class: 'card friend-card' },
        h('h2', { text: '친구와 두기' }),
        h('p', { class: 'small muted', text: '방을 만들고 코드나 링크를 친구에게 보내세요. 친선 대국이라 레이팅에는 반영되지 않습니다.' }),
        h('button', { type: 'button', class: 'btn primary wide', onclick: () => this.openCreate() }, '방 만들기'),
        h('div', { class: 'join-row' }, codeInput, h('button', { type: 'button', class: 'btn', onclick: () => this.joinCode(codeInput.value) }, '입장'))));

      wrap.appendChild(h('p', { class: 'small muted', text: '온라인 대국에는 인터넷 연결이 필요합니다. 계정은 이 기기에만 저장되는 게스트 계정이며, 브라우저 데이터를 지우면 새 계정이 만들어집니다. 같은 기기에서 둘이 두려면 대국 탭의 「2인 대국」을 이용하세요.' }));
      main.appendChild(wrap);
    },

    matchCard() {
      const s = this.search;
      if (s) {
        const tc = MATCH_TCS.find((t) => t.id === s.tc);
        const card = h('div', { class: 'card match-card searching' },
          h('h2', { text: '빠른 매칭' }),
          h('div', { class: 'status-line thinking' }, h('span', { class: 'spinner' }), `${tc.kind} ${tc.name} 상대를 찾는 중…`),
          h('div', { class: 'search-meta' },
            h('span', { class: 'search-time mono', text: '0:00' }),
            h('span', { class: 'small muted search-count', text: s.waiting ? `같은 시간에 대기 중 ${s.waiting}명` : '비슷한 레이팅의 상대를 찾고 있어요' })),
          s.error ? h('p', { class: 'small error-text', text: s.error }) : null,
          h('div', { class: 'row gap' },
            h('button', { type: 'button', class: 'btn', onclick: () => this.cancelSearch() }, '취소'),
            s.long ? h('button', { type: 'button', class: 'btn', onclick: () => { this.cancelSearch(); CS.go('play'); setTimeout(() => CS.Play.openNewGame({ mode: 'ai' }), 300); } }, 'AI와 두기') : null),
          s.long ? h('p', { class: 'small muted', text: '지금은 접속한 사람이 적어요. 친구에게 방 코드를 보내 함께 두는 것도 방법입니다.' }) : null);
        this.paintSearchTime(card);
        return card;
      }
      const sel = store.get('cs5.onlineTc', '5+3');
      const chips = h('div', { class: 'chips tc-chips' });
      let chosen = MATCH_TCS.some((t) => t.id === sel) ? sel : '5+3';
      const paint = () => {
        chips.innerHTML = '';
        for (const t of MATCH_TCS) {
          chips.appendChild(h('button', { type: 'button', class: 'chip tc-chip' + (chosen === t.id ? ' active' : ''), 'aria-pressed': String(chosen === t.id), onclick: () => { chosen = t.id; store.set('cs5.onlineTc', chosen); paint(); } },
            h('strong', { text: t.label }), h('span', { class: 'tiny', text: t.kind })));
        }
      };
      paint();
      return h('div', { class: 'card match-card' },
        h('h2', { text: '빠른 매칭' }),
        h('p', { class: 'small muted', text: '비슷한 레이팅의 상대를 자동으로 찾아 줍니다. 결과가 레이팅에 반영됩니다.' }),
        chips,
        h('button', { type: 'button', class: 'btn primary wide', onclick: () => this.startSearch(chosen) }, '상대 찾기'));
    },

    paintSearchTime(root) {
      const s = this.search;
      if (!s) return;
      const el = (root || this.main || document).querySelector('.search-time');
      if (!el) return;
      const sec = Math.floor((Date.now() - s.since) / 1000);
      el.textContent = `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
    },

    async startSearch(tcId) {
      if (this.search) return;
      const s = { tc: tcId, since: Date.now(), waiting: 0, ctrl: new AbortController(), error: null, long: false };
      this.search = s;
      this.renderLobby();
      clearInterval(this.searchTimer);
      this.searchTimer = setInterval(() => {
        if (this.search !== s) { clearInterval(this.searchTimer); return; }
        this.paintSearchTime();
        if (!s.long && Date.now() - s.since > 45000) { s.long = true; this.renderLobby(); }
      }, 1000);
      while (this.search === s) {
        try {
          const d = await api('match', { tc: tcId }, { signal: s.ctrl.signal, timeoutMs: 30000 });
          if (this.search !== s) return;
          if (d.status === 'matched') {
            this.endSearch(s);
            Sound.play('success');
            toast('상대를 찾았습니다!');
            CS.go('online', d.room.code);
            return;
          }
          const changed = s.error || s.waiting !== (d.waiting || 0);
          s.error = null;
          s.waiting = d.waiting || 0;
          if (changed) this.renderLobby();
        } catch (e) {
          if (this.search !== s || e.code === 'aborted') return;
          s.error = e.message;
          this.renderLobby();
          await sleep(2500);
        }
      }
    },

    endSearch(s) {
      clearInterval(this.searchTimer);
      if (this.search === s) this.search = null;
    },

    async cancelSearch(silent) {
      const s = this.search;
      if (!s) return;
      this.endSearch(s);
      s.ctrl.abort();
      if (!silent) this.renderLobby();
      try {
        const d = await api('cancel_match', {});
        if (d.status === 'matched' && d.room) {
          if (silent) toast('취소 직전에 상대가 정해졌습니다.', { action: { label: '대국으로', run: () => CS.go('online', d.room.code) } });
          else { toast('취소 직전에 상대가 정해졌습니다.'); CS.go('online', d.room.code); }
        }
      } catch (e) { /* the queue entry expires by itself */ }
    },

    openCreate() {
      const sel = { tc: store.get('cs5.friendTc', '10+0'), color: 'r' };
      if (!FRIEND_TCS.some((t) => t.id === sel.tc)) sel.tc = '10+0';
      const chips = h('div', { class: 'chips tc-chips' });
      const paintTc = () => {
        chips.innerHTML = '';
        for (const t of FRIEND_TCS) {
          chips.appendChild(h('button', { type: 'button', class: 'chip tc-chip' + (sel.tc === t.id ? ' active' : ''), 'aria-pressed': String(sel.tc === t.id), onclick: () => { sel.tc = t.id; paintTc(); } },
            h('strong', { text: t.label }), t.kind ? h('span', { class: 'tiny', text: t.kind }) : null));
        }
      };
      paintTc();
      const colorSeg = h('div', { class: 'seg', role: 'radiogroup', 'aria-label': '내 색' });
      const paintColor = () => {
        colorSeg.innerHTML = '';
        for (const [v, label] of [['w', '백'], ['r', '무작위'], ['b', '흑']]) {
          colorSeg.appendChild(h('button', { type: 'button', role: 'radio', 'aria-checked': String(sel.color === v), class: 'seg-btn' + (sel.color === v ? ' active' : ''), onclick: () => { sel.color = v; paintColor(); } }, label));
        }
      };
      paintColor();
      const content = h('div', { class: 'newgame' },
        h('div', { class: 'field-label', text: '시간' }), chips,
        h('div', { class: 'field-label', text: '내 색' }), colorSeg,
        h('p', { class: 'small muted', text: '방을 만들면 6자리 코드와 초대 링크가 나옵니다. 친구가 들어오면 바로 시작합니다.' }));
      openSheet('방 만들기', content, [
        { label: '취소', run: (close) => close() },
        {
          label: '방 만들기', tone: 'primary', run: async (close) => {
            store.set('cs5.friendTc', sel.tc);
            close();
            try {
              const d = await api('create', { tc: sel.tc, color: sel.color });
              CS.go('online', d.room.code);
            } catch (e) {
              toast(e.message, { tone: 'error' });
            }
          },
        },
      ]);
    },

    joinCode(raw) {
      const code = cleanCode(raw);
      if (!code) { toast('방 코드는 영문·숫자 6자리입니다.'); return; }
      CS.go('online', code);
    },

    editName() {
      const input = h('input', { class: 'input', type: 'text', maxlength: '12', value: identity().name, autocomplete: 'nickname', 'aria-label': '이름' });
      const content = h('div', {}, h('p', { class: 'sheet-text', text: '상대에게 보이는 이름입니다 (12자 이내).' }), input);
      openSheet('이름 바꾸기', content, [
        { label: '취소', run: (close) => close() },
        {
          label: '저장', tone: 'primary', run: async (close) => {
            const name = cleanName(input.value);
            if (!name) { toast('이름을 입력해 주세요.'); return; }
            setName(name);
            close();
            this.renderLobby();
            try {
              const d = await api('hello', {});
              this.profile = d.me;
              if (d.me && d.me.name) setName(d.me.name);
              toast('이름을 바꿨습니다.');
            } catch (e) {
              toast('이름은 다음 연결 때 서버에 저장됩니다.');
            }
            this.renderLobby();
          },
        },
      ], { focus: true });
    },
  };

  CS.Online = Online;
  CS.registerView({ id: 'online', label: '온라인', icon: '🌐', mount: (m, arg) => Online.mount(m, arg), unmount: () => Online.unmount() });
})();
