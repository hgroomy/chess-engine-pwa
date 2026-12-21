/*
 * board.js — interactive chessboard view (DOM + CSS transforms, no canvas).
 * Tap-to-move and drag-and-drop with pointer events, move animation by reconciling
 * piece elements, legal-move dots, last-move / check highlights, SVG arrows, badges
 * and a promotion picker. Squares are indexed 0..63 as a1=0, b1=1, ..., h8=63.
 */
(function (root) {
  'use strict';

  const FILES = 'abcdefgh';
  const idxName = (i) => FILES[i & 7] + ((i >> 3) + 1);
  const nameIdx = (s) => (typeof s === 'string' && s.length >= 2 ? (s.charCodeAt(1) - 49) * 8 + (s.charCodeAt(0) - 97) : -1);
  const pieceColor = (p) => (p >= 9 ? 'black' : 'white');

  let styleInjected = false;
  function injectPieceStyles() {
    if (styleInjected) return;
    styleInjected = true;
    const svgs = root.CHESS_PIECE_SVGS || {};
    let css = '';
    for (const code of [1, 2, 3, 4, 5, 6, 9, 10, 11, 12, 13, 14]) {
      if (!svgs[code]) continue;
      css += `.cb-piece.p${code},.cb-promo-btn.p${code},.pc.p${code}{background-image:url("data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgs[code])}")}\n`;
    }
    const st = document.createElement('style');
    st.id = 'cb-piece-styles';
    st.textContent = css;
    document.head.appendChild(st);
  }

  const ARROW_COLORS = { green: '#15803d', blue: '#1d4ed8', red: '#dc2626', yellow: '#d97706', gray: '#475569' };

  class ChessBoard {
    constructor(el, opts = {}) {
      injectPieceStyles();
      this.el = el;
      this.opts = Object.assign({ orientation: 'white', coordinates: true, animation: true, showLegal: true, autoQueen: false, facing: false, onMove: null, onSelect: null }, opts);
      this.orientation = this.opts.orientation;
      this.placement = new Array(64).fill(0);
      this.pieces = [];             // { el, p, i }
      this.movable = { color: null, dests: new Map() };
      this.selected = -1;
      this.lastMove = null;
      this.checkSq = -1;
      this.arrows = [];
      this.badges = [];
      this.badgeEls = new Map();    // key → element, kept while the badge stays the same
      this.highlights = new Set();
      this.drag = null;
      this.pendingPromo = null;
      this._build();
    }

    // ---------------------------------------------------------------- DOM
    _build() {
      const el = this.el;
      el.classList.add('cb-board');
      el.innerHTML = '';
      el.setAttribute('role', 'application');
      el.setAttribute('aria-label', '체스판');
      this.sqLayer = document.createElement('div');
      this.sqLayer.className = 'cb-squares';
      this.pcLayer = document.createElement('div');
      this.pcLayer.className = 'cb-pieces';
      this.svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      this.svg.setAttribute('class', 'cb-arrows');
      this.svg.setAttribute('viewBox', '0 0 8 8');
      this.svg.setAttribute('aria-hidden', 'true');
      this.promoLayer = document.createElement('div');
      this.promoLayer.className = 'cb-promo';
      this.promoLayer.hidden = true;
      el.append(this.sqLayer, this.pcLayer, this.svg, this.promoLayer);
      this.sqEls = new Array(64);
      for (let d = 0; d < 64; d++) {
        const s = document.createElement('div');
        s.className = 'cb-sq';
        this.sqLayer.appendChild(s);
      }
      this._layoutSquares();
      el.addEventListener('pointerdown', (e) => this._down(e));
      el.addEventListener('pointermove', (e) => this._move(e));
      el.addEventListener('pointerup', (e) => this._up(e));
      el.addEventListener('pointercancel', () => this._cancelDrag());
      el.addEventListener('contextmenu', (e) => e.preventDefault());
    }

    /** display index d (0 = top-left) → board index */
    _dToI(d) {
      const x = d % 8, y = (d / 8) | 0;
      return this.orientation === 'white' ? (7 - y) * 8 + x : y * 8 + (7 - x);
    }

    _iToXY(i) {
      const f = i & 7, r = i >> 3;
      return this.orientation === 'white' ? [f, 7 - r] : [7 - f, r];
    }

    _layoutSquares() {
      const children = this.sqLayer.children;
      for (let d = 0; d < 64; d++) {
        const i = this._dToI(d);
        const s = children[d];
        const light = ((i & 7) + (i >> 3)) % 2 === 1;
        s.className = 'cb-sq ' + (light ? 'light' : 'dark');
        s.dataset.sq = idxName(i);
        s.innerHTML = '';
        if (this.opts.coordinates) {
          const x = d % 8, y = (d / 8) | 0;
          if (x === 0) { const c = document.createElement('span'); c.className = 'coord rank'; c.textContent = String((i >> 3) + 1); s.appendChild(c); }
          if (y === 7) { const c = document.createElement('span'); c.className = 'coord file'; c.textContent = FILES[i & 7]; s.appendChild(c); }
        }
        this.sqEls[i] = s;
      }
      this._paintMarks();
    }

    setOrientation(o) {
      if (o !== 'white' && o !== 'black') return;
      if (o === this.orientation) return;
      this.orientation = o;
      this.el.classList.add('cb-noanim');
      this._layoutSquares();
      for (const pc of this.pieces) this._place(pc.el, pc.i);
      this._drawArrows();
      this._drawBadges();
      requestAnimationFrame(() => requestAnimationFrame(() => this.el.classList.remove('cb-noanim')));
    }

    flip() { this.setOrientation(this.orientation === 'white' ? 'black' : 'white'); }

    setOptions(o) {
      const coordsChanged = o.coordinates !== undefined && o.coordinates !== this.opts.coordinates;
      const facingChanged = o.facing !== undefined && !!o.facing !== !!this.opts.facing;
      Object.assign(this.opts, o);
      if (coordsChanged) this._layoutSquares();
      if (facingChanged) for (const pc of this.pieces) this._place(pc.el, pc.i);
      this.el.classList.toggle('cb-nolegal', !this.opts.showLegal);
    }

    /** Face-to-face play: Black's pieces are drawn upside down for the player across the table. */
    /** Face-to-face play: the pieces of the side sitting at the top are turned toward that player. */
    _spin(el) { return this.opts.facing && !!el.dataset.black === (this.orientation === 'white') ? ' rotate(180deg)' : ''; }

    _place(el, i) {
      const [x, y] = this._iToXY(i);
      el.style.transform = `translate(${x * 100}%, ${y * 100}%)` + this._spin(el);
    }

    // ---------------------------------------------------------------- position
    /**
     * placement: array(64) of piece codes (1-6 white, 9-14 black, 0 empty)
     * opts: { lastMove: [fromName, toName], check: squareName|null, animate: bool }
     */
    setPosition(placement, opts = {}) {
      const animate = opts.animate !== false && this.opts.animation;
      if (!animate) this.el.classList.add('cb-noanim');
      this.placement = placement.slice();
      const old = this.pieces;
      const used = new Array(old.length).fill(false);
      const next = [];
      const todo = [];
      for (let i = 0; i < 64; i++) {
        const p = placement[i];
        if (!p) continue;
        const k = old.findIndex((o, j) => !used[j] && o.i === i && o.p === p);
        if (k >= 0) { used[k] = true; next.push(old[k]); } else todo.push(i);
      }
      const remaining = [];
      for (const i of todo) {
        const p = placement[i];
        let best = -1, bestD = 99;
        for (let j = 0; j < old.length; j++) {
          if (used[j] || old[j].p !== p) continue;
          const d = Math.max(Math.abs((old[j].i & 7) - (i & 7)), Math.abs((old[j].i >> 3) - (i >> 3)));
          if (d < bestD) { bestD = d; best = j; }
        }
        if (best >= 0 && animate) {
          used[best] = true;
          const pc = old[best];
          pc.i = i;
          this._place(pc.el, i);
          pc.el.classList.add('moving');
          setTimeout(() => pc.el.classList.remove('moving'), 260);
          next.push(pc);
        } else remaining.push(i);
      }
      for (const i of remaining) {
        const el = document.createElement('div');
        el.className = 'cb-piece p' + placement[i] + (animate ? ' appear' : '');
        if (placement[i] >= 9) el.dataset.black = '1';
        this._place(el, i);
        this.pcLayer.appendChild(el);
        next.push({ el, p: placement[i], i });
      }
      for (let j = 0; j < old.length; j++) {
        if (used[j]) continue;
        const el = old[j].el;
        if (animate) { el.classList.add('vanish'); setTimeout(() => el.remove(), 200); } else el.remove();
      }
      this.pieces = next;
      this.lastMove = opts.lastMove ? [nameIdx(opts.lastMove[0]), nameIdx(opts.lastMove[1])] : null;
      this.checkSq = opts.check ? nameIdx(opts.check) : -1;
      this.selected = -1;
      this._hidePromo();
      this._paintMarks();
      if (!animate) requestAnimationFrame(() => requestAnimationFrame(() => this.el.classList.remove('cb-noanim')));
    }

    /** movable: { color: 'white'|'black'|'both'|null, dests: Map(fromName → [{to, promo}]) } */
    setMovable(m) {
      this.movable = { color: m && m.color || null, dests: (m && m.dests) || new Map() };
      if (this.selected >= 0 && !this._destsFrom(this.selected).length) this.selected = -1;
      this._paintMarks();
    }

    _destsFrom(i) {
      if (i < 0) return [];
      return this.movable.dests.get(idxName(i)) || [];
    }

    _canMove(i) {
      const p = this.placement[i];
      if (!p || !this.movable.color) return false;
      if (this.movable.color !== 'both' && pieceColor(p) !== this.movable.color) return false;
      return this._destsFrom(i).length > 0;
    }

    _paintMarks() {
      const dests = new Set(this._destsFrom(this.selected).map((d) => nameIdx(d.to)));
      for (let i = 0; i < 64; i++) {
        const s = this.sqEls[i];
        if (!s) continue;
        s.classList.toggle('last', !!this.lastMove && (this.lastMove[0] === i || this.lastMove[1] === i));
        s.classList.toggle('check', this.checkSq === i);
        s.classList.toggle('selected', this.selected === i);
        const isDest = dests.has(i);
        s.classList.toggle('dest', isDest && !this.placement[i]);
        s.classList.toggle('dest-cap', isDest && !!this.placement[i]);
        s.classList.toggle('hl', this.highlights.has(i));
      }
    }

    /** Extra square highlights (hints, lessons). squares: ['e4', ...] */
    setHighlights(squares) {
      this.highlights = new Set((squares || []).map(nameIdx).filter((i) => i >= 0));
      this._paintMarks();
    }

    // ---------------------------------------------------------------- arrows / badges
    /** arrows: [{ from, to, color, width? }] */
    setArrows(arrows) {
      this.arrows = (arrows || []).filter((a) => a && nameIdx(a.from) >= 0 && nameIdx(a.to) >= 0 && a.from !== a.to);
      this._drawArrows();
    }

    _drawArrows() {
      const ns = 'http://www.w3.org/2000/svg';
      this.svg.innerHTML = '';
      const defs = document.createElementNS(ns, 'defs');
      const colors = new Set(this.arrows.map((a) => a.color || 'green'));
      for (const c of colors) {
        const mk = document.createElementNS(ns, 'marker');
        mk.setAttribute('id', 'cb-head-' + c);
        mk.setAttribute('viewBox', '0 0 10 10');
        mk.setAttribute('refX', '4.5'); mk.setAttribute('refY', '5');
        mk.setAttribute('markerWidth', '3.4'); mk.setAttribute('markerHeight', '3.4');
        mk.setAttribute('orient', 'auto');
        const path = document.createElementNS(ns, 'path');
        path.setAttribute('d', 'M0,0 L10,5 L0,10 z');
        path.setAttribute('fill', ARROW_COLORS[c] || c);
        mk.appendChild(path);
        defs.appendChild(mk);
      }
      this.svg.appendChild(defs);
      for (const a of this.arrows) {
        const [x1, y1] = this._iToXY(nameIdx(a.from));
        const [x2, y2] = this._iToXY(nameIdx(a.to));
        const cx1 = x1 + 0.5, cy1 = y1 + 0.5, cx2 = x2 + 0.5, cy2 = y2 + 0.5;
        const len = Math.hypot(cx2 - cx1, cy2 - cy1);
        const shorten = 0.36;
        const ex = cx2 - ((cx2 - cx1) / len) * shorten, ey = cy2 - ((cy2 - cy1) / len) * shorten;
        const line = document.createElementNS(ns, 'line');
        line.setAttribute('x1', cx1); line.setAttribute('y1', cy1);
        line.setAttribute('x2', ex); line.setAttribute('y2', ey);
        const c = a.color || 'green';
        line.setAttribute('stroke', ARROW_COLORS[c] || c);
        line.setAttribute('stroke-width', a.width || 0.17);
        line.setAttribute('stroke-linecap', 'round');
        line.setAttribute('opacity', a.opacity || 0.82);
        line.setAttribute('marker-end', `url(#cb-head-${c})`);
        this.svg.appendChild(line);
      }
    }

    /**
     * badges: [{ square, text, cls, title? }] — move quality icons on the corner of a square
     * (next to the piece that moved there). A badge that stays the same keeps its element, so
     * only new badges pop in.
     */
    setBadges(list) {
      this.badges = (list || []).filter((b) => b && nameIdx(b.square) >= 0);
      this._drawBadges();
    }

    /** One badge (or none): the review's current move. */
    setBadge(b) { this.setBadges(b ? [b] : []); }

    _drawBadges() {
      const keep = new Map();
      for (const b of this.badges) {
        const key = [b.square, b.text, b.cls, b.title || ''].join('|');
        if (keep.has(key)) continue;
        let el = this.badgeEls.get(key);
        if (el) this.badgeEls.delete(key);
        else {
          el = document.createElement('div');
          el.className = 'cb-badge ' + (b.cls || '');
          el.textContent = b.text || '';
          el.dataset.sq = b.square;
          if (b.title) { el.title = b.title; el.setAttribute('aria-label', b.title); }
          this.pcLayer.appendChild(el);
        }
        keep.set(key, el);
        // top-right corner of the square, kept inside the board on the edge files and ranks
        const [x, y] = this._iToXY(nameIdx(b.square));
        el.style.left = Math.min(94.6, (x + 1) * 12.5 - 2.6) + '%';
        el.style.top = Math.max(0, y * 12.5 - 1.4) + '%';
      }
      for (const el of this.badgeEls.values()) el.remove();
      this.badgeEls = keep;
    }

    // ---------------------------------------------------------------- input
    _sqAt(e) {
      const r = this.el.getBoundingClientRect();
      const x = Math.floor(((e.clientX - r.left) / r.width) * 8);
      const y = Math.floor(((e.clientY - r.top) / r.height) * 8);
      if (x < 0 || x > 7 || y < 0 || y > 7) return -1;
      return this._dToI(y * 8 + x);
    }

    _pieceEl(i) {
      const pc = this.pieces.find((p) => p.i === i);
      return pc ? pc.el : null;
    }

    _select(i) {
      this.selected = i;
      this._paintMarks();
      if (this.opts.onSelect) this.opts.onSelect(i >= 0 ? idxName(i) : null);
    }

    _down(e) {
      if (e.button !== undefined && e.button !== 0) return;
      if (!this.promoLayer.hidden) return;
      const i = this._sqAt(e);
      if (i < 0) return;
      // second tap on a destination
      if (this.selected >= 0 && this.selected !== i && this._destsFrom(this.selected).some((d) => nameIdx(d.to) === i)) {
        e.preventDefault();
        this._attempt(this.selected, i, false);
        return;
      }
      if (this._canMove(i)) {
        e.preventDefault();
        const wasSelected = this.selected === i;
        this._select(i);
        const r = this.el.getBoundingClientRect();
        this.drag = { from: i, startX: e.clientX, startY: e.clientY, rect: r, active: false, wasSelected, el: this._pieceEl(i), pointerId: e.pointerId };
        try { this.el.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
        return;
      }
      if (this.selected >= 0) this._select(-1);
    }

    _move(e) {
      const d = this.drag;
      if (!d || e.pointerId !== d.pointerId) return;
      const dx = e.clientX - d.startX, dy = e.clientY - d.startY;
      if (!d.active && Math.hypot(dx, dy) < Math.max(5, d.rect.width / 80)) return;
      e.preventDefault();
      if (!d.active) {
        d.active = true;
        if (d.el) d.el.classList.add('dragging');
      }
      if (d.el) {
        const sz = d.rect.width / 8;
        const x = e.clientX - d.rect.left - sz / 2, y = e.clientY - d.rect.top - sz / 2;
        d.el.style.transform = `translate(${x}px, ${y}px) scale(1.12)` + this._spin(d.el);
      }
      const over = this._sqAt(e);
      if (over !== d.over) {
        if (d.over >= 0 && this.sqEls[d.over]) this.sqEls[d.over].classList.remove('hover');
        d.over = over;
        if (over >= 0 && this.sqEls[over]) this.sqEls[over].classList.add('hover');
      }
    }

    _up(e) {
      const d = this.drag;
      if (!d || e.pointerId !== d.pointerId) return;
      this.drag = null;
      try { this.el.releasePointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      if (d.over >= 0 && this.sqEls[d.over]) this.sqEls[d.over].classList.remove('hover');
      if (!d.active) {
        // a tap on an already-selected piece toggles the selection off
        if (d.wasSelected) this._select(-1);
        return;
      }
      if (d.el) d.el.classList.remove('dragging');
      const to = this._sqAt(e);
      if (to >= 0 && to !== d.from && this._destsFrom(d.from).some((x) => nameIdx(x.to) === to)) {
        if (d.el) { this.el.classList.add('cb-noanim'); this._place(d.el, to); }
        this._attempt(d.from, to, true);
        requestAnimationFrame(() => requestAnimationFrame(() => this.el.classList.remove('cb-noanim')));
      } else {
        if (d.el) this._place(d.el, d.from);
        if (to === d.from && d.wasSelected) this._select(-1);
      }
    }

    _cancelDrag() {
      const d = this.drag;
      this.drag = null;
      if (d && d.el) { d.el.classList.remove('dragging'); this._place(d.el, d.from); }
      if (d && d.over >= 0 && this.sqEls[d.over]) this.sqEls[d.over].classList.remove('hover');
    }

    _attempt(from, to, dragged) {
      const options = this._destsFrom(from).filter((x) => nameIdx(x.to) === to);
      if (!options.length) return;
      const promos = options.filter((x) => x.promo);
      if (promos.length > 1 && !this.opts.autoQueen) {
        this._showPromo(from, to, dragged);
        return;
      }
      const promo = promos.length ? 'q' : '';
      this._commit(from, to, promo, dragged);
    }

    _commit(from, to, promo, dragged) {
      this.selected = -1;
      this._paintMarks();
      const ok = this.opts.onMove ? this.opts.onMove(idxName(from), idxName(to), promo || '') : true;
      if (ok === false) {
        const el = this._pieceEl(from);
        if (el) this._place(el, from);
      }
    }

    _showPromo(from, to, dragged) {
      const white = this.placement[from] < 9;
      this.promoLayer.innerHTML = '';
      const box = document.createElement('div');
      box.className = 'cb-promo-box';
      if (this.opts.facing && white === (this.orientation === 'black')) box.style.transform = 'rotate(180deg)';
      const title = document.createElement('div');
      title.className = 'cb-promo-title';
      title.textContent = '승급할 기물을 고르세요';
      box.appendChild(title);
      const row = document.createElement('div');
      row.className = 'cb-promo-row';
      for (const [ch, code, label] of [['q', 5, '퀸'], ['n', 2, '나이트'], ['r', 4, '룩'], ['b', 3, '비숍']]) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'cb-promo-btn p' + (white ? code : code + 8);
        b.setAttribute('aria-label', label);
        b.addEventListener('click', (ev) => { ev.stopPropagation(); this._hidePromo(); this._commit(from, to, ch, dragged); });
        row.appendChild(b);
      }
      box.appendChild(row);
      const cancel = document.createElement('button');
      cancel.type = 'button';
      cancel.className = 'cb-promo-cancel';
      cancel.textContent = '취소';
      cancel.addEventListener('click', (ev) => {
        ev.stopPropagation();
        this._hidePromo();
        const el = this._pieceEl(from);
        if (el) this._place(el, from);
        this._select(-1);
      });
      box.appendChild(cancel);
      this.promoLayer.appendChild(box);
      this.promoLayer.hidden = false;
      this.promoLayer.addEventListener('pointerdown', (ev) => ev.stopPropagation(), { once: true });
    }

    _hidePromo() {
      if (this.promoLayer) { this.promoLayer.hidden = true; this.promoLayer.innerHTML = ''; }
    }
  }

  /** Placement array (a1=0..h8=63) from a ChessRules.Position. */
  function placementOf(pos) {
    const out = new Array(64).fill(0);
    for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) out[r * 8 + f] = pos.sq[(r << 4) | f] || 0;
    return out;
  }

  /** Legal destinations map for ChessBoard.setMovable from a ChessRules.Position. */
  function destsOf(pos, R) {
    const map = new Map();
    for (const m of pos.moves()) {
      const from = R.sqName(R.mFrom(m)), to = R.sqName(R.mTo(m));
      if (!map.has(from)) map.set(from, []);
      map.get(from).push({ to, promo: R.mPromo(m) ? ' nbrq'[R.mPromo(m) - 1] : '' });
    }
    return map;
  }

  /** Static mini board (for lists, learn cards, puzzles). Returns an element. */
  function miniBoard(fen, opts = {}) {
    injectPieceStyles();
    const el = document.createElement('div');
    el.className = 'mini-board';
    const orient = opts.orientation || (fen.split(' ')[1] === 'b' ? 'black' : 'white');
    const rows = fen.split(' ')[0].split('/');
    const grid = new Array(64).fill(0);
    for (let r = 0; r < 8; r++) {
      let f = 0;
      for (const ch of rows[r] || '') {
        if (ch >= '1' && ch <= '8') f += +ch;
        else { grid[(7 - r) * 8 + f] = ({ P: 1, N: 2, B: 3, R: 4, Q: 5, K: 6, p: 9, n: 10, b: 11, r: 12, q: 13, k: 14 })[ch] || 0; f++; }
      }
    }
    const hl = new Set((opts.highlight || []).map(nameIdx));
    for (let d = 0; d < 64; d++) {
      const x = d % 8, y = (d / 8) | 0;
      const i = orient === 'white' ? (7 - y) * 8 + x : y * 8 + (7 - x);
      const s = document.createElement('div');
      s.className = 'msq ' + (((i & 7) + (i >> 3)) % 2 ? 'light' : 'dark') + (hl.has(i) ? ' hl' : '');
      if (grid[i]) { const p = document.createElement('div'); p.className = 'pc p' + grid[i]; s.appendChild(p); }
      el.appendChild(s);
    }
    return el;
  }

  const api = { ChessBoard, placementOf, destsOf, miniBoard, idxName, nameIdx };
  root.ChessBoardUI = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
