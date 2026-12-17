(() => {
  'use strict';

  const core = window.ChessCore;
  if (!core) {
    alert('ChessCore v5.0 엔진을 불러오지 못했습니다.');
    return;
  }

  const {
    WHITE, BLACK, PAWN, KNIGHT, BISHOP, ROOK, QUEEN, KING,
    DIFFICULTY_LEVELS, getDifficultyLevel,
    mFrom, mTo, mCap, mPromo, mEP, sqToAlg, moveToUCI, Board
  } = core;

  // Clean inline SVG chess pieces (crisp at any Retina DPI on iPad, zero network dependency)
  const SVG_PATHS = {
    1: '<path d="M22.5 9c-2.21 0-4 1.79-4 4 0 .89.29 1.71.78 2.38C17.33 16.5 16 18.59 16 21c0 2.03.94 3.84 2.41 5.03-3 1.06-7.41 5.55-7.41 13.47h23c0-7.92-4.41-12.41-7.41-13.47 1.47-1.19 2.41-3 2.41-5.03 0-2.41-1.33-4.5-3.28-5.62.49-.67.78-1.49.78-2.38 0-2.21-1.79-4-4-4z"/>',
    2: '<path d="M22 10c10.5 1 16.5 8 16 29H15c0-9 10-6.5 8-21"/><path d="M24 18c.38 2.91-5.55 7.37-8 9-3 2-2.82 4.34-5 4-1.042-.94 1.41-3.04 0-3-1 0 .19 1.23-1 2-1 0-4.003 1-4-4 0-2 6-12 6-12s1.89-1.9 2-3.5c-.73-.994-.5-2-.5-3 1-1 3 2.5 3 2.5h2s.78-1.992 2.5-3c1 0 1 3 1 3"/>',
    3: '<g><path d="M9 36c3.39-.97 10.11.43 13.5-2 3.39 2.43 10.11 1.03 13.5 2 0 0 1.65.54 3 2-.68.97-1.65.99-3 .5-3.39-.97-10.11.46-13.5-1-3.39 1.46-10.11.03-13.5 1-1.354.49-2.323.47-3-.5 1.354-1.94 3-2 3-2z"/><path d="M15 32c2.5 2.5 12.5 2.5 15 0 .5-1.5 0-2 0-2 0-2.5-2.5-4-2.5-4 5.5-1.5 6-11.5-5-15.5-11 4-10.5 14-5 15.5 0 0-2.5 1.5-2.5 4 0 0-.5.5 0 2z"/><path d="M25 8a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0z"/></g>',
    4: '<g><path d="M9 39h27v-3H9v3zM12 36v-4h21v4H12zM11 14V9h4v2h5V9h5v2h5V9h4v5"/><path d="M34 14l-3 3H14l-3-3"/><path d="M31 17v12.5H14V17"/><path d="M31 29.5l1.5 2.5h-20l1.5-2.5"/><path d="M11 14h23" fill="none"/></g>',
    5: '<g><path d="M9 26c8.5-1.5 21-1.5 27 0l2.5-12.5L31 25l-.3-14.1-5.2 13.6-3-14.5-3 14.5-5.2-13.6L14 25 6.5 13.5 9 26z"/><path d="M9 26c0 2 1.5 2 2.5 4 1 1.5 1 1 .5 3.5-1.5 1-1.5 2.5-1.5 2.5-1.5 1.5.5 2.5.5 2.5 6.5 1 16.5 1 23 0 0 0 1.5-1 0-2.5 0 0 .5-1.5-1-2.5-.5-2.5-.5-2 .5-3.5 1-2 2.5-2 2.5-4-8.5-1.5-18.5-1.5-27 0z"/><path d="M11.5 30c3.5-1 18.5-1 22 0M12 33.5c6-1 15-1 21 0" fill="none"/></g><circle cx="6" cy="12" r="2"/><circle cx="14" cy="9" r="2"/><circle cx="22.5" cy="8" r="2"/><circle cx="31" cy="9" r="2"/><circle cx="39" cy="12" r="2"/>',
    6: '<g><path d="M22.5 11.63V6M20 8h5" fill="none" stroke-linejoin="miter"/><path d="M22.5 25s4.5-7.5 3-10.5c0 0-1-2.5-3-2.5s-3 2.5-3 2.5c-1.5 3 3 10.5 3 10.5"/><path d="M11.5 37c5.5 3.5 15.5 3.5 21 0v-7s9-4.5 6-10.5c-4-6.5-13.5-3.5-16 4V27v-3.5c-3.5-7.5-13-10.5-16-4-3 6 5 10 5 10V37z"/><path d="M11.5 30c5.5-3 15.5-3 21 0m-21 3.5c5.5-3 15.5-3 21 0m-21 3.5c5.5-3 15.5-3 21 0" fill="none"/></g>'
  };

  function pieceSVG(piece) {
    const t = piece & 7;
    const isWhite = (piece & 8) === 0;
    const fill = isWhite ? '#f8f6f0' : '#1b2025';
    const stroke = isWhite ? '#22272c' : '#101417';
    const innerStroke = isWhite ? '#22272c' : '#e6eaee';
    const extra = !isWhite && (t === 2 || t === 3 || t === 4 || t === 5 || t === 6)
      ? `<g stroke="${innerStroke}" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round" fill="none">` +
        (t === 3 ? '<path d="M17.5 30h10M15 32.5h15M22.5 15v5M20 17.5h5"/>' :
         t === 4 ? '<path d="M14 16.5h17M14 29.5h17M12 35.5h21"/>' :
         t === 5 ? '<path d="M11.5 30c3.5-1 18.5-1 22 0M12 33.5c6-1 15-1 21 0"/>' :
         t === 6 ? '<path d="M11.5 30c5.5-3 15.5-3 21 0m-21 3.5c5.5-3 15.5-3 21 0m-21 3.5c5.5-3 15.5-3 21 0"/>' :
         '<circle cx="15" cy="14.5" r="0.8" fill="#e6eaee"/><path d="M24.5 17.5c.4 2.8-5.5 7.2-8 9"/>') +
        '</g>'
      : '';
    return `<svg class="piece-svg" viewBox="0 0 45 45" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <g fill="${fill}" stroke="${stroke}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${SVG_PATHS[t]}</g>${extra}
    </svg>`;
  }

  // Subtle Web Audio clicks (no audio files required)
  let audioCtx = null;
  function playTone(kind) {
    if (!state.settings.sound) return;
    try {
      if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === 'suspended') audioCtx.resume();
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      const now = audioCtx.currentTime;
      osc.type = kind === 'check' ? 'triangle' : 'sine';
      const freq = kind === 'capture' ? 220 : (kind === 'check' ? 520 : 320);
      osc.frequency.setValueAtTime(freq, now);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.55, now + 0.08);
      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
      osc.connect(gain).connect(audioCtx.destination);
      osc.start(now);
      osc.stop(now + 0.095);
    } catch (_) {}
  }

  const STORAGE_KEY = 'chess_v5_pwa_settings';
  const defaultSettings = {
    level: 4,
    sidePref: 'w',
    showLegal: true,
    useBook: true,
    sound: true,
    supabaseUrl: ''
  };

  function loadSettings() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? { ...defaultSettings, ...JSON.parse(raw) } : { ...defaultSettings };
    } catch (_) {
      return { ...defaultSettings };
    }
  }
  function saveSettings() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state.settings)); } catch (_) {}
  }

  const state = {
    board: new Board(),
    settings: loadSettings(),
    playerColor: WHITE,
    flipped: false,
    selectedSq: -1,
    legalMoves: [],
    lastMove: null,
    hintMove: null,
    sanHistory: [],
    thinking: false,
    gameOver: false,
    reqSeq: 0,
    activeReqId: 0,
    worker: null,
    pendingPromo: null
  };

  // DOM helpers
  const $ = (id) => document.getElementById(id);
  const elBoard = $('board');
  const elEvalWhite = $('evalWhiteBar');
  const elEvalText = $('evalScoreText');
  const elLevelSelect = $('levelSelect');
  const elLevelElo = $('levelElo');
  const elLevelDesc = $('levelDesc');
  const elStatus = $('engineStatus');
  const elThinking = $('thinkingBadge');
  const elModePill = $('engineModePill');
  const elStatDepth = $('statDepth');
  const elStatNodes = $('statNodes');
  const elStatNps = $('statNps');
  const elStatTime = $('statTime');
  const elBookLine = $('bookLine');
  const elPvLine = $('pvLine');
  const elMoveList = $('moveList');
  const elTurnPill = $('turnPill');
  const elBanner = $('gameBanner');
  const elBannerText = $('gameBannerText');
  const elToast = $('toast');

  let toastTimer = null;
  function showToast(text) {
    elToast.textContent = text;
    elToast.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => elToast.classList.add('hidden'), 2200);
  }

  function initWorker() {
    try {
      if (state.worker) state.worker.terminate();
      const w = new Worker('./engine-worker.js');
      w.onmessage = handleWorkerMessage;
      w.onerror = (err) => {
        elStatus.textContent = '워커 오류: ' + (err.message || '재시도 필요');
      };
      state.worker = w;
      elStatus.textContent = 'ChessCore v5.0 로컬 워커 준비 완료';
    } catch (e) {
      elStatus.textContent = 'Web Worker 초기화 실패 (브라우저 확인)';
    }
  }

  function handleWorkerMessage(ev) {
    const msg = ev.data || {};
    if (msg.type === 'ready') {
      elStatus.textContent = `ChessCore v${msg.version || '5.0'} 로컬 워커 준비 완료`;
      return;
    }
    if (msg.type === 'info' && state.thinking) {
      renderEngineInfo(msg.info, 'local');
      return;
    }
    if (msg.type === 'result') {
      if (msg.reqId !== state.activeReqId) return;
      onEngineResult(msg, 'local');
      return;
    }
    if (msg.type === 'error') {
      if (msg.reqId !== state.activeReqId) return;
      state.thinking = false;
      updateStatusUI();
      showToast('엔진 오류: ' + (msg.error || '알 수 없음'));
    }
  }

  function formatNodes(n) {
    if (!n) return '-';
    if (n >= 1000000) return (n / 1000000).toFixed(2) + 'M';
    if (n >= 1000) return (n / 1000).toFixed(1) + 'k';
    return String(n);
  }

  function updateEvalBar(scoreCpWhite, mateWhite) {
    let pct = 50;
    let label = '0.0';
    if (mateWhite !== null && mateWhite !== undefined) {
      pct = mateWhite > 0 ? 100 : 0;
      label = (mateWhite > 0 ? 'M' : '-M') + Math.abs(mateWhite);
    } else if (typeof scoreCpWhite === 'number') {
      const clamped = Math.max(-1000, Math.min(1000, scoreCpWhite));
      pct = 50 + (50 * Math.tanh(clamped / 450));
      label = (scoreCpWhite >= 0 ? '+' : '') + (scoreCpWhite / 100).toFixed(1);
    }
    elEvalWhite.style.height = `${pct.toFixed(1)}%`;
    elEvalText.textContent = label;
  }

  function renderEngineInfo(info, mode) {
    if (!info) return;
    elModePill.textContent = mode === 'remote' ? 'Supabase' : '로컬 v5';
    elModePill.className = `pill ${mode === 'remote' ? 'pill-remote' : 'pill-local'}`;
    if (info.depth !== undefined) {
      elStatDepth.textContent = info.seldepth ? `${info.depth}/${info.seldepth}` : `${info.depth}`;
    }
    if (info.nodes !== undefined) elStatNodes.textContent = formatNodes(info.nodes);
    if (info.nps !== undefined) elStatNps.textContent = formatNodes(info.nps);
    if (info.timeMs !== undefined) elStatTime.textContent = `${info.timeMs}ms`;
    const line = info.lines && info.lines[0];
    if (line) {
      updateEvalBar(line.score, line.mate);
      if (line.book) {
        elBookLine.textContent = `오프닝 북: ${line.book}`;
        elBookLine.classList.remove('hidden');
      } else {
        elBookLine.classList.add('hidden');
      }
      if (line.san && line.san.length) {
        elPvLine.textContent = 'PV: ' + line.san.join(' ');
      }
    }
  }

  function initLevelUI() {
    elLevelSelect.innerHTML = '';
    for (const lv of DIFFICULTY_LEVELS) {
      const opt = document.createElement('option');
      opt.value = String(lv.id);
      opt.textContent = `${lv.id}. ${lv.label} (${lv.elo})`;
      elLevelSelect.appendChild(opt);
    }
    elLevelSelect.value = String(state.settings.level);
    updateLevelMeta();
  }

  function updateLevelMeta() {
    const lv = getDifficultyLevel(state.settings.level);
    elLevelElo.textContent = lv.elo;
    elLevelDesc.textContent = lv.desc;
  }

  function updatePlayerStrips() {
    const topIsWhite = state.flipped;
    const topColor = topIsWhite ? WHITE : BLACK;
    const botColor = topIsWhite ? BLACK : WHITE;
    const topIsUser = topColor === state.playerColor;
    $('topDot').className = `dot ${topIsWhite ? 'white' : 'black'}`;
    $('bottomDot').className = `dot ${topIsWhite ? 'black' : 'white'}`;
    $('topName').textContent = `${topIsUser ? '나' : 'AI'} (${topIsWhite ? '백' : '흑'})`;
    $('bottomName').textContent = `${!topIsUser ? '나' : 'AI'} (${topIsWhite ? '흑' : '백'})`;

    // Captured pieces display
    const initial = { 1: 8, 2: 2, 3: 2, 4: 2, 5: 1 };
    const wCount = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    const bCount = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) {
      const p = state.board.sq[(r << 4) | f];
      if (!p) continue;
      const t = p & 7;
      if (t >= 1 && t <= 5) {
        if (p & 8) bCount[t]++; else wCount[t]++;
      }
    }
    const glyphsW = { 5: '♛', 4: '♜', 3: '♝', 2: '♞', 1: '♟' };
    const glyphsB = { 5: '♕', 4: '♖', 3: '♗', 2: '♘', 1: '♙' };
    const buildCap = (isWhiteSide) => {
      let s = '';
      for (const t of [5, 4, 3, 2, 1]) {
        const missing = Math.max(0, initial[t] - (isWhiteSide ? bCount[t] : wCount[t]));
        s += (isWhiteSide ? glyphsW[t] : glyphsB[t]).repeat(missing);
      }
      return s;
    };
    $('topCaptured').textContent = buildCap(topIsWhite);
    $('bottomCaptured').textContent = buildCap(!topIsWhite);
  }

  function renderBoard() {
    const b = state.board;
    elBoard.innerHTML = '';
    const checkSq = b.inCheck() ? b.kingSq[b.side] : -1;
    const legalTargets = new Map();
    if (state.settings.showLegal && state.selectedSq !== -1) {
      for (const m of state.legalMoves) {
        if (mFrom(m) === state.selectedSq) legalTargets.set(mTo(m), m);
      }
    }

    for (let vr = 0; vr < 8; vr++) {
      const r = state.flipped ? vr : (7 - vr);
      for (let vf = 0; vf < 8; vf++) {
        const f = state.flipped ? (7 - vf) : vf;
        const sq = (r << 4) | f;
        const isLight = (r + f) % 2 === 1;
        const div = document.createElement('div');
        div.className = `sq ${isLight ? 'light' : 'dark'}`;
        if (state.lastMove && (sq === mFrom(state.lastMove) || sq === mTo(state.lastMove))) div.classList.add('last');
        if (state.hintMove && (sq === mFrom(state.hintMove) || sq === mTo(state.hintMove))) div.classList.add('hint');
        if (sq === state.selectedSq) div.classList.add('selected');
        if (sq === checkSq) div.classList.add('in-check');
        div.dataset.sq = String(sq);

        if (vf === 0) {
          const rk = document.createElement('span');
          rk.className = 'coord rank';
          rk.textContent = String(r + 1);
          div.appendChild(rk);
        }
        if (vr === 7) {
          const fl = document.createElement('span');
          fl.className = 'coord file';
          fl.textContent = 'abcdefgh'[f];
          div.appendChild(fl);
        }

        const p = b.sq[sq];
        if (p) div.insertAdjacentHTML('beforeend', pieceSVG(p));

        if (legalTargets.has(sq)) {
          const m = legalTargets.get(sq);
          const marker = document.createElement('span');
          marker.className = (mCap(m) || mEP(m)) ? 'legal-ring' : 'legal-dot';
          div.appendChild(marker);
        }

        div.addEventListener('click', () => onSquareClick(sq));
        elBoard.appendChild(div);
      }
    }
    updatePlayerStrips();
    renderMoves();
    updateStatusUI();
  }

  function renderMoves() {
    elMoveList.innerHTML = '';
    for (let i = 0; i < state.sanHistory.length; i += 2) {
      const num = document.createElement('div');
      num.className = 'move-num';
      num.textContent = `${(i / 2) + 1}.`;
      elMoveList.appendChild(num);

      const wDiv = document.createElement('div');
      wDiv.className = 'move-san' + (i === state.sanHistory.length - 1 ? ' latest' : '');
      wDiv.textContent = state.sanHistory[i] || '';
      elMoveList.appendChild(wDiv);

      const bDiv = document.createElement('div');
      bDiv.className = 'move-san' + (i + 1 === state.sanHistory.length - 1 ? ' latest' : '');
      bDiv.textContent = state.sanHistory[i + 1] || '';
      elMoveList.appendChild(bDiv);
    }
    elMoveList.scrollTop = elMoveList.scrollHeight;
  }

  function updateStatusUI() {
    elThinking.classList.toggle('hidden', !state.thinking);
    elTurnPill.textContent = state.gameOver ? '대국 종료' : (state.board.side === WHITE ? '백 차례' : '흑 차례');
    $('btnUndo').disabled = state.thinking || state.sanHistory.length === 0;
    $('btnHint').disabled = state.thinking || state.gameOver || state.board.side !== state.playerColor;
  }

  function checkGameOver() {
    const b = state.board;
    const leg = b.genLegalMoves();
    let msg = '';
    if (leg.length === 0) {
      if (b.inCheck()) {
        const winner = b.side === WHITE ? '흑' : '백';
        msg = `체크메이트! ${winner} 승리`;
      } else {
        msg = '스테일메이트 무승부';
      }
    } else if (b.isRepetition()) {
      msg = '3회 동형 반복 무승부';
    } else if (b.halfmove >= 100) {
      msg = '50수 룰 무승부';
    } else if (b.isInsufficientMaterial()) {
      msg = '기물 부족 무승부';
    }
    if (msg) {
      state.gameOver = true;
      elBannerText.textContent = msg;
      elBanner.classList.remove('hidden');
      return true;
    }
    state.gameOver = false;
    elBanner.classList.add('hidden');
    return false;
  }

  function commitMove(m) {
    const san = state.board.moveToSAN(m);
    const isCap = !!(mCap(m) || mEP(m));
    if (!state.board.makeMove(m)) return false;
    state.sanHistory.push(san);
    state.lastMove = m;
    state.hintMove = null;
    state.selectedSq = -1;
    state.legalMoves = [];
    const chk = state.board.inCheck();
    playTone(chk ? 'check' : (isCap ? 'capture' : 'move'));
    checkGameOver();
    renderBoard();
    return true;
  }

  function onSquareClick(sq) {
    if (state.thinking || state.gameOver || state.board.side !== state.playerColor) return;
    const p = state.board.sq[sq];
    const myShift = state.playerColor << 3;

    if (state.selectedSq === -1) {
      if (p && (p & 8) === myShift) {
        state.selectedSq = sq;
        state.legalMoves = state.board.genLegalMoves().filter(m => mFrom(m) === sq);
        renderBoard();
      }
      return;
    }

    if (sq === state.selectedSq) {
      state.selectedSq = -1;
      state.legalMoves = [];
      renderBoard();
      return;
    }

    const candidates = state.legalMoves.filter(m => mFrom(m) === state.selectedSq && mTo(m) === sq);
    if (candidates.length > 0) {
      const promoMoves = candidates.filter(m => mPromo(m));
      if (promoMoves.length > 0) {
        openPromoModal(promoMoves);
        return;
      }
      if (commitMove(candidates[0]) && !state.gameOver) {
        setTimeout(() => requestEngineMove(false), 120);
      }
      return;
    }

    if (p && (p & 8) === myShift) {
      state.selectedSq = sq;
      state.legalMoves = state.board.genLegalMoves().filter(m => mFrom(m) === sq);
      renderBoard();
    } else {
      state.selectedSq = -1;
      state.legalMoves = [];
      renderBoard();
    }
  }

  function openPromoModal(promoMoves) {
    state.pendingPromo = promoMoves;
    const box = $('promoChoices');
    box.innerHTML = '';
    const colorBit = state.board.side << 3;
    for (const pt of [QUEEN, ROOK, BISHOP, KNIGHT]) {
      const mv = promoMoves.find(m => mPromo(m) === pt);
      if (!mv) continue;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'promo-btn';
      btn.innerHTML = pieceSVG(pt | colorBit);
      btn.addEventListener('click', () => {
        $('promoModal').classList.add('hidden');
        state.pendingPromo = null;
        if (commitMove(mv) && !state.gameOver) {
          setTimeout(() => requestEngineMove(false), 120);
        }
      });
      box.appendChild(btn);
    }
    $('promoModal').classList.remove('hidden');
  }

  let pendingIsHint = false;

  async function requestEngineMove(isHint) {
    if (state.gameOver || state.thinking) return;
    state.thinking = true;
    pendingIsHint = !!isHint;
    const reqId = ++state.reqSeq;
    state.activeReqId = reqId;
    updateStatusUI();

    const fen = state.board.getFEN(false);
    const hashes = state.board.hashHistory.slice(-128);
    const lv = getDifficultyLevel(state.settings.level);
    const payload = {
      fen,
      hashes,
      level: isHint ? Math.max(lv.id, 5) : lv.id,
      useBook: state.settings.useBook && (isHint ? true : lv.useBook),
      allowBook: state.settings.useBook && (isHint ? true : lv.useBook)
    };

    const remoteUrl = (state.settings.supabaseUrl || '').trim();
    if (remoteUrl) {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 3500);
        const res = await fetch(remoteUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
          signal: controller.signal
        });
        clearTimeout(timer);
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const data = await res.json();
        if (reqId !== state.activeReqId) return;
        if (data && data.bestMove) {
          onEngineResult(data, 'remote');
          return;
        }
        throw new Error('응답에 최선 수가 없습니다.');
      } catch (err) {
        if (reqId !== state.activeReqId) return;
        showToast('원격 서버 응답 실패 → 로컬 v5로 전환');
      }
    }

    if (!state.worker) initWorker();
    state.worker.postMessage({ type: 'go', reqId, ...payload });
  }

  function onEngineResult(res, mode) {
    state.thinking = false;
    renderEngineInfo({
      depth: res.lines && res.lines[0] ? res.lines[0].depth : 0,
      seldepth: res.lines && res.lines[0] ? res.lines[0].seldepth : 0,
      nodes: res.nodes,
      nps: res.elapsedMs ? Math.round((res.nodes || 0) * 1000 / Math.max(1, res.elapsedMs)) : undefined,
      timeMs: res.elapsedMs,
      lines: res.lines || []
    }, mode);

    if (res.book) {
      elBookLine.textContent = `오프닝 북: ${res.book}`;
      elBookLine.classList.remove('hidden');
    }

    if (!res.bestMove) {
      updateStatusUI();
      return;
    }

    const leg = state.board.genLegalMoves();
    const mv = leg.find(m => moveToUCI(m) === res.bestMove);
    if (!mv) {
      updateStatusUI();
      return;
    }

    if (pendingIsHint) {
      state.hintMove = mv;
      pendingIsHint = false;
      renderBoard();
      showToast(`힌트: ${res.lines?.[0]?.san?.[0] || res.bestMove}`);
      return;
    }

    commitMove(mv);
  }

  function newGame() {
    state.activeReqId = ++state.reqSeq;
    state.thinking = false;
    state.gameOver = false;
    state.selectedSq = -1;
    state.legalMoves = [];
    state.lastMove = null;
    state.hintMove = null;
    state.sanHistory = [];
    state.board.loadFEN('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');

    if (state.settings.sidePref === 'w') state.playerColor = WHITE;
    else if (state.settings.sidePref === 'b') state.playerColor = BLACK;
    else state.playerColor = Math.random() < 0.5 ? WHITE : BLACK;

    state.flipped = state.playerColor === BLACK;
    elBanner.classList.add('hidden');
    elBookLine.classList.add('hidden');
    elPvLine.textContent = '새 대국이 시작되었습니다.';
    elStatDepth.textContent = '-';
    elStatNodes.textContent = '-';
    elStatNps.textContent = '-';
    elStatTime.textContent = '-';
    updateEvalBar(0, null);
    if (state.worker) state.worker.postMessage({ type: 'reset' });
    renderBoard();

    if (state.board.side !== state.playerColor) {
      setTimeout(() => requestEngineMove(false), 180);
    }
  }

  function undoMove() {
    if (state.thinking || state.sanHistory.length === 0) return;
    // Undo back to player's turn (usually 2 plies)
    const steps = (state.board.side === state.playerColor && state.sanHistory.length >= 2) ? 2 : 1;
    for (let i = 0; i < steps; i++) {
      if (state.board.history.length > 0) {
        state.board.unmakeMove();
        state.sanHistory.pop();
      }
    }
    const prev = state.board.history[state.board.history.length - 1];
    state.lastMove = prev ? prev.m : null;
    state.hintMove = null;
    state.selectedSq = -1;
    state.legalMoves = [];
    state.gameOver = false;
    elBanner.classList.add('hidden');
    renderBoard();
  }

  function buildPGN() {
    const today = new Date().toISOString().slice(0, 10).replace(/-/g, '.');
    const lv = getDifficultyLevel(state.settings.level);
    const white = state.playerColor === WHITE ? 'Player' : `ChessCore v5 (${lv.label})`;
    const black = state.playerColor === BLACK ? 'Player' : `ChessCore v5 (${lv.label})`;
    const headers = [
      `[Event "체스 분석실 v5"]`,
      `[Date "${today}"]`,
      `[White "${white}"]`,
      `[Black "${black}"]`
    ].join('\n');
    let body = '';
    for (let i = 0; i < state.sanHistory.length; i += 2) {
      body += `${(i / 2) + 1}. ${state.sanHistory[i]}`;
      if (state.sanHistory[i + 1]) body += ` ${state.sanHistory[i + 1]}`;
      body += ' ';
    }
    return `${headers}\n\n${body.trim() || '*'}`;
  }

  // Wire UI events
  function bindEvents() {
    elLevelSelect.addEventListener('change', () => {
      state.settings.level = Number(elLevelSelect.value);
      saveSettings();
      updateLevelMeta();
    });

    document.querySelectorAll('.seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.seg-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        state.settings.sidePref = btn.dataset.side;
        saveSettings();
      });
    });

    $('btnNew').addEventListener('click', newGame);
    $('btnBannerNew').addEventListener('click', newGame);
    $('btnUndo').addEventListener('click', undoMove);
    $('btnHint').addEventListener('click', () => requestEngineMove(true));
    $('btnFlip').addEventListener('click', () => {
      state.flipped = !state.flipped;
      renderBoard();
    });

    $('btnCopyPgn').addEventListener('click', async () => {
      const pgn = buildPGN();
      try {
        await navigator.clipboard.writeText(pgn);
        showToast('PGN 기보를 복사했습니다.');
      } catch (_) {
        showToast('복사 권한이 없어 실패했습니다.');
      }
    });

    // Settings modal
    $('btnSettings').addEventListener('click', () => {
      $('optLegal').checked = !!state.settings.showLegal;
      $('optBook').checked = !!state.settings.useBook;
      $('optSound').checked = !!state.settings.sound;
      $('optSupabaseUrl').value = state.settings.supabaseUrl || '';
      $('settingsModal').classList.remove('hidden');
    });
    $('btnCloseSettings').addEventListener('click', () => $('settingsModal').classList.add('hidden'));
    $('btnSaveSettings').addEventListener('click', () => {
      state.settings.showLegal = $('optLegal').checked;
      state.settings.useBook = $('optBook').checked;
      state.settings.sound = $('optSound').checked;
      state.settings.supabaseUrl = $('optSupabaseUrl').value.trim();
      saveSettings();
      $('settingsModal').classList.add('hidden');
      renderBoard();
      showToast('설정을 저장했습니다.');
    });

    // Sync active side preference button
    document.querySelectorAll('.seg-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.side === state.settings.sidePref);
    });
  }

  // Register Service Worker for offline PWA support
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    });
  }

  initLevelUI();
  bindEvents();
  initWorker();
  renderBoard();
})();
