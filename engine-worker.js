/* Web Worker running ChessCore v5.0 off the main thread */
'use strict';

importScripts('./engine.js');

const core = self.ChessCore;
if (!core) {
  throw new Error('ChessCore v5.0 failed to load in worker');
}

const isTouchDevice = /iPad|iPhone|iPod|Android/i.test(self.navigator ? self.navigator.userAgent : '');
const engine = new core.Engine((info) => {
  self.postMessage({ type: 'info', info });
});

// Keep Safari / iPad memory usage conservative
engine.tt.resize(isTouchDevice ? 16 : 32);

self.onmessage = (ev) => {
  const msg = ev.data || {};
  try {
    if (msg.type === 'setTT') {
      const mb = Math.max(8, Math.min(64, Number(msg.mb) || 16));
      engine.tt.resize(mb);
      self.postMessage({ type: 'ready', version: core.VERSION || '5.0', ttMb: mb });
      return;
    }

    if (msg.type === 'reset') {
      engine.tt.clear();
      engine.history.fill(0);
      engine.killers.fill(0);
      engine.countermove.fill(0);
      self.postMessage({ type: 'resetDone' });
      return;
    }

    if (msg.type === 'go') {
      const fen = msg.fen;
      engine.board.loadFEN(fen);
      if (Array.isArray(msg.hashes) && msg.hashes.length > 0) {
        engine.board.hashHistory = msg.hashes.slice(-256);
      }

      const started = performance.now();
      let res;
      if (msg.level) {
        res = engine.goWithLevel(msg.level, {
          depth: msg.depth,
          timeMs: msg.timeMs,
          multiPV: msg.multiPV,
          useBook: msg.useBook,
          allowBook: msg.allowBook
        });
      } else {
        res = engine.go({
          depth: msg.depth || 12,
          timeMs: msg.timeMs || 1500,
          exactDepth: false,
          multiPV: msg.multiPV || 1,
          useBook: msg.useBook !== false,
          allowBook: !!msg.allowBook
        });
      }
      const elapsedMs = Math.round(performance.now() - started);

      self.postMessage({
        type: 'result',
        reqId: msg.reqId,
        bestMove: res.bestMove,
        lines: res.lines || [],
        book: res.book || null,
        level: res.level || msg.level || null,
        elapsedMs,
        nodes: engine.nodes,
        engineVersion: '5.0-worker'
      });
      return;
    }
  } catch (err) {
    self.postMessage({
      type: 'error',
      reqId: msg.reqId,
      error: err instanceof Error ? err.message : String(err)
    });
  }
};

self.postMessage({ type: 'ready', version: core.VERSION || '5.0' });
