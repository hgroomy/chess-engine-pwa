/*
 * util.js — shared helpers for Chess Studio: DOM builder, storage, evaluation math
 * (win%, accuracy, move classes), synthesized sounds, toast and sheet dialogs.
 */
(function (root) {
  'use strict';
  const CS = root.CS = root.CS || {};

  // ------------------------------------------------------------------ DOM
  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) {
        if (v === undefined || v === null || v === false) continue;
        if (k === 'class') el.className = v;
        else if (k === 'text') el.textContent = v;
        else if (k === 'html') el.innerHTML = v;
        else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
        else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
        else if (v === true) el.setAttribute(k, '');
        else el.setAttribute(k, v);
      }
    }
    for (const kid of kids.flat()) {
      if (kid === null || kid === undefined || kid === false) continue;
      el.appendChild(kid instanceof Node ? kid : document.createTextNode(String(kid)));
    }
    return el;
  }
  const $ = (sel, el) => (el || document).querySelector(sel);
  const $$ = (sel, el) => Array.from((el || document).querySelectorAll(sel));
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

  // ------------------------------------------------------------------ storage
  const store = {
    get(key, def) {
      try { const v = localStorage.getItem(key); return v === null ? def : JSON.parse(v); } catch (e) { return def; }
    },
    set(key, val) {
      try { localStorage.setItem(key, JSON.stringify(val)); return true; } catch (e) { return false; }
    },
    del(key) { try { localStorage.removeItem(key); } catch (e) { /* ignore */ } },
  };

  // ------------------------------------------------------------------ evaluation math
  const MATE_CP = 10000;
  /** White-POV centipawns from {cp, mate}. */
  function evalCp(ev) {
    if (!ev) return null;
    if (ev.mate !== null && ev.mate !== undefined) {
      if (ev.mate > 0) return MATE_CP - ev.mate * 10;
      if (ev.mate < 0) return -MATE_CP - ev.mate * 10;
      return ev.cp !== null && ev.cp !== undefined ? ev.cp : 0;
    }
    return typeof ev.cp === 'number' ? ev.cp : null;
  }
  /** Win probability for White, 0..100 (Lichess model). */
  function winPct(ev) {
    const cp = evalCp(ev);
    if (cp === null) return 50;
    if (Math.abs(cp) >= MATE_CP - 1000) return cp > 0 ? 100 : 0;
    const c = Math.max(-1000, Math.min(1000, cp));
    return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * c)) - 1);
  }
  /** Per-move accuracy from the mover's win% before/after (Lichess formula). */
  function moveAccuracy(before, after) {
    if (after >= before) return 100;
    const a = 103.1668 * Math.exp(-0.04354 * (before - after)) - 3.1669;
    return Math.max(0, Math.min(100, a + 1));
  }
  /** Game accuracy: mean of arithmetic and harmonic means of move accuracies. */
  function gameAccuracy(list) {
    const xs = list.filter((x) => typeof x === 'number');
    if (!xs.length) return null;
    const mean = xs.reduce((a, b) => a + b, 0) / xs.length;
    const harm = xs.length / xs.reduce((a, b) => a + 1 / Math.max(1, b), 0);
    return Math.round(((mean + harm) / 2) * 10) / 10;
  }

  const CLASSES = {
    book: { label: '정석', sym: '📖', tone: 'book' },
    forced: { label: '유일수', sym: '□', tone: 'good' },
    best: { label: '최선', sym: '★', tone: 'best' },
    excellent: { label: '훌륭함', sym: '!', tone: 'best' },
    good: { label: '좋음', sym: '✓', tone: 'good' },
    inaccuracy: { label: '부정확', sym: '?!', tone: 'inacc' },
    mistake: { label: '실수', sym: '?', tone: 'mistake' },
    blunder: { label: '블런더', sym: '??', tone: 'blunder' },
  };

  /**
   * Classify a move. evBefore/evAfter: White-POV evals; white: mover is White.
   * opts: { best (uci of best move), played (uci), book, forced }
   */
  function classify(evBefore, evAfter, white, opts = {}) {
    const wb = winPct(evBefore), wa = winPct(evAfter);
    const before = white ? wb : 100 - wb, after = white ? wa : 100 - wa;
    const loss = Math.max(0, before - after);
    const acc = moveAccuracy(before, after);
    let cls;
    if (opts.book) cls = 'book';
    else if (opts.forced) cls = 'forced';
    else if (opts.best && opts.played === opts.best) cls = 'best';
    else if (loss < 2) cls = 'excellent';
    else if (loss < 5) cls = 'good';
    else if (loss < 10) cls = 'inaccuracy';
    else if (loss < 20) cls = 'mistake';
    else cls = 'blunder';
    // a "blunder" that still leaves a completely winning position is only a mistake
    if (cls === 'blunder' && after > 90) cls = 'mistake';
    if ((cls === 'blunder' || cls === 'mistake') && before < 10 && after < 10) cls = 'inaccuracy';
    return { cls, loss: Math.round(loss * 10) / 10, acc: Math.round(acc * 10) / 10, before, after };
  }

  /**
   * A game lost off the board (resigned, flagged, left) while the loser's last evaluated position
   * still held 40 % or more: { pct } (the loser's win %), else null. loser: 'w' | 'b'.
   */
  function lostOffBoard(evals, reason, loser) {
    if (!loser || !evals || !['resign', 'timeout', 'abandon'].includes(reason)) return null;
    for (let k = evals.length - 1; k >= 0; k--) {
      if (!evals[k]) continue;
      const w = winPct(evals[k]);
      const pct = Math.round(loser === 'w' ? w : 100 - w);
      return pct >= 40 ? { pct } : null;
    }
    return null;
  }

  /**
   * The move that decided a game ("why did I lose?").
   * evals: White-POV evals of positions 0..n (null where unknown); firstWhite: White made the
   * first move; loser: 'w' | 'b', or null for a draw or an unknown result.
   * With a loser: the loser's moves after the last position where the loser still stood at 40 %
   * or better are searched for the largest loss of winning chances, first among the moves played
   * while the game was still open (25 % or better). When none of those lost 8 points or more,
   * the game was lost gradually (or on time, or by resignation): the largest loss of the whole
   * game is returned with decisive: false. With no loser: the largest loss by either side.
   * Returns null without evals, else
   *   { ply, white (the mover), before, after (the mover's win %), drop, decisive }.
   */
  function turningPoint(evals, firstWhite, loser) {
    const n = (evals ? evals.length : 0) - 1;
    const pct = (k, white) => (evals[k] ? (white ? winPct(evals[k]) : 100 - winPct(evals[k])) : null);
    const moverWhite = (k) => firstWhite === ((k - 1) % 2 === 0);
    const biggest = (white, from, minBefore) => {
      let top = null;
      for (let k = Math.max(1, from); k <= n; k++) {
        if (white !== null && moverWhite(k) !== white) continue;
        const w = moverWhite(k);
        const b = pct(k - 1, w), a = pct(k, w);
        if (b === null || a === null || b < minBefore) continue;
        if (!top || b - a > top.drop) top = { ply: k, white: w, before: b, after: a, drop: b - a };
      }
      return top;
    };
    const round = (t, decisive) => (t ? Object.assign(t, {
      before: Math.round(t.before), after: Math.round(t.after), drop: Math.round(t.drop * 10) / 10, decisive,
    }) : null);
    if (n < 1) return null;
    if (!loser) {
      const t = biggest(null, 1, 0);
      return round(t, !!t && t.drop >= 10);
    }
    const white = loser === 'w';
    let last = -1;   // the last position where the loser still stood at 40 % or better
    for (let k = n; k >= 0; k--) { const w = pct(k, white); if (w !== null && w >= 40) { last = k; break; } }
    const from = last + 1;
    const open = biggest(white, from, 25);
    if (open && open.drop >= 8) return round(open, true);
    const late = biggest(white, from, 0);
    if (late && late.drop >= 8) return round(late, true);
    return round(biggest(white, 1, 0), false);
  }

  function fmtEval(ev, povWhite = true) {
    if (!ev) return '…';
    if (ev.mate !== null && ev.mate !== undefined) {
      if (ev.mate === 0) return '#';
      const m = povWhite ? ev.mate : -ev.mate;
      return (m > 0 ? '#' : '-#') + Math.abs(m);
    }
    if (typeof ev.cp !== 'number') return '…';
    const v = (povWhite ? ev.cp : -ev.cp) / 100;
    return (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(Math.abs(v) >= 10 ? 1 : 2);
  }

  function fmtClock(ms) {
    if (ms === null || ms === undefined) return '';
    const t = Math.max(0, ms);
    const s = Math.floor(t / 1000);
    const m = Math.floor(s / 60);
    const ss = String(s % 60).padStart(2, '0');
    if (t < 10000) return `${m}:${ss}.${Math.floor((t % 1000) / 100)}`;
    if (m >= 60) return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}:${ss}`;
    return `${m}:${ss}`;
  }

  function fmtDate(ts) {
    const d = new Date(ts);
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}.${p(d.getMonth() + 1)}.${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
  }

  // ------------------------------------------------------------------ sound (WebAudio synth, no files)
  const Sound = {
    enabled: true,
    ctx: null,
    unlock() {
      try {
        if (!this.ctx) {
          const AC = root.AudioContext || root.webkitAudioContext;
          if (!AC) return;
          this.ctx = new AC();
        }
        if (this.ctx.state === 'suspended') this.ctx.resume();
      } catch (e) { /* audio unavailable */ }
    },
    _tone(freq, dur, type, gain, when = 0) {
      const c = this.ctx;
      const t = c.currentTime + when;
      const o = c.createOscillator(), g = c.createGain();
      o.type = type; o.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(gain, t + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g); g.connect(c.destination);
      o.start(t); o.stop(t + dur + 0.02);
    },
    _noise(dur, gain, when = 0, hp = 900) {
      const c = this.ctx;
      const t = c.currentTime + when;
      const len = Math.floor(c.sampleRate * dur);
      const buf = c.createBuffer(1, len, c.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
      const src = c.createBufferSource(), g = c.createGain(), f = c.createBiquadFilter();
      f.type = 'highpass'; f.frequency.value = hp;
      src.buffer = buf; g.gain.value = gain;
      src.connect(f); f.connect(g); g.connect(c.destination);
      src.start(t);
    },
    play(kind) {
      if (!this.enabled || !this.ctx || this.ctx.state !== 'running') return;
      try {
        if (kind === 'move') { this._noise(0.06, 0.5, 0, 1200); this._tone(180, 0.07, 'triangle', 0.18); }
        else if (kind === 'capture') { this._noise(0.09, 0.8, 0, 700); this._tone(140, 0.09, 'triangle', 0.25); }
        else if (kind === 'check') { this._noise(0.06, 0.5, 0, 1200); this._tone(660, 0.12, 'sine', 0.12, 0.02); }
        else if (kind === 'castle') { this._noise(0.05, 0.5, 0, 1200); this._noise(0.05, 0.5, 0.09, 1200); }
        else if (kind === 'end') { this._tone(523, 0.18, 'sine', 0.15); this._tone(659, 0.18, 'sine', 0.15, 0.16); this._tone(784, 0.3, 'sine', 0.15, 0.32); }
        else if (kind === 'error') { this._tone(220, 0.14, 'square', 0.06); this._tone(180, 0.18, 'square', 0.06, 0.12); }
        else if (kind === 'success') { this._tone(660, 0.12, 'sine', 0.13); this._tone(880, 0.22, 'sine', 0.13, 0.1); }
        else if (kind === 'notify') { this._tone(880, 0.1, 'sine', 0.08); }
      } catch (e) { /* ignore */ }
    },
  };

  // ------------------------------------------------------------------ toast & sheet
  let toastTimer = null;
  function toast(msg, opts = {}) {
    const el = $('#toast');
    if (!el) return;
    el.innerHTML = '';
    el.appendChild(h('span', { text: msg }));
    if (opts.action) {
      el.appendChild(h('button', { class: 'toast-action', type: 'button', text: opts.action.label, onclick: () => { hideToast(); opts.action.run(); } }));
    }
    el.className = 'toast show' + (opts.tone ? ' ' + opts.tone : '');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(hideToast, opts.ms || (opts.action ? 7000 : 2600));
  }
  function hideToast() { const el = $('#toast'); if (el) el.className = 'toast'; }

  let sheetOnClose = null;
  let sheetCloseTimer = null;
  /**
   * Bottom sheet dialog. content: Node; actions: [{ label, tone, run(close) }]
   * Returns close().
   */
  function openSheet(title, content, actions = [], opts = {}) {
    const layer = $('#sheet-layer');
    const sheet = $('#sheet');
    clearTimeout(sheetCloseTimer);
    $('#sheet-title').textContent = title;
    const body = $('#sheet-body');
    body.innerHTML = '';
    body.appendChild(content);
    const act = $('#sheet-actions');
    act.innerHTML = '';
    const close = () => closeSheet();
    for (const a of actions) {
      act.appendChild(h('button', { type: 'button', class: 'btn ' + (a.tone || ''), text: a.label, onclick: () => a.run(close) }));
    }
    act.hidden = !actions.length;
    sheet.classList.toggle('wide', !!opts.wide);
    layer.hidden = false;
    requestAnimationFrame(() => layer.classList.add('open'));
    sheetOnClose = opts.onClose || null;
    const first = body.querySelector('input, textarea, select');
    if (first && opts.focus) setTimeout(() => first.focus(), 250);
    return close;
  }
  function closeSheet() {
    const layer = $('#sheet-layer');
    if (!layer || layer.hidden) return;
    layer.classList.remove('open');
    sheetCloseTimer = setTimeout(() => { layer.hidden = true; $('#sheet-body').innerHTML = ''; }, 220);
    const cb = sheetOnClose; sheetOnClose = null;
    if (cb) cb();
  }
  function confirmSheet(title, message, okLabel, tone) {
    return new Promise((resolve) => {
      let done = false;
      const finish = (v) => { if (!done) { done = true; resolve(v); } };
      openSheet(title, h('p', { class: 'sheet-text', text: message }), [
        { label: '취소', run: (close) => { finish(false); close(); } },
        { label: okLabel || '확인', tone: tone || 'primary', run: (close) => { finish(true); close(); } },
      ], { onClose: () => finish(false) });
    });
  }

  async function copyText(text) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) { await navigator.clipboard.writeText(text); return true; }
    } catch (e) { /* fall back */ }
    try {
      const ta = h('textarea', { style: { position: 'fixed', opacity: '0' } });
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch (e) { return false; }
  }

  async function shareOrCopy(title, text) {
    if (navigator.share) {
      try { await navigator.share({ title, text }); return 'shared'; } catch (e) { if (e && e.name === 'AbortError') return 'cancelled'; }
    }
    return (await copyText(text)) ? 'copied' : 'failed';
  }

  Object.assign(CS, {
    h, $, $$, esc, store, MATE_CP, evalCp, winPct, moveAccuracy, gameAccuracy, CLASSES, classify, turningPoint, lostOffBoard,
    fmtEval, fmtClock, fmtDate, Sound, toast, hideToast, openSheet, closeSheet, confirmSheet, copyText, shareOrCopy,
  });
})(typeof globalThis !== 'undefined' ? globalThis : this);
