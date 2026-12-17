/*
 * engine-client.js — talks to the chess-engine server (Supabase Edge Function).
 * Every search happens on the server: this file only sends positions and reads results,
 * so the device never runs an engine (no heat, no battery drain).
 */
(function (root) {
  'use strict';

  const DEFAULT_ENDPOINT = 'https://yinpwinhrdfrtidpxqlb.supabase.co/functions/v1/chess-engine';

  class EngineError extends Error {
    constructor(message, code, status) {
      super(message);
      this.name = 'EngineError';
      this.code = code || 'error';      // offline | timeout | aborted | http | server | busy | config
      this.status = status || 0;
      this.retryAfterMs = 0;
    }
  }

  const sleep = (ms, signal) => new Promise((resolve, reject) => {
    const t = setTimeout(resolve, ms);
    if (signal) signal.addEventListener('abort', () => { clearTimeout(t); reject(new EngineError('취소됨', 'aborted')); }, { once: true });
  });

  class EngineClient {
    constructor(opts = {}) {
      this.endpoint = opts.endpoint || DEFAULT_ENDPOINT;
      this.apiKey = opts.apiKey || '';
      this.timeoutMs = opts.timeoutMs || 30000;
      this.state = 'unknown';           // unknown | connecting | online | offline | error
      this.lastLatency = 0;
      this.lastError = '';
      this.serverInfo = null;
      this._listeners = new Set();
    }

    configure({ endpoint, apiKey } = {}) {
      if (typeof endpoint === 'string') this.endpoint = endpoint.trim() || DEFAULT_ENDPOINT;
      if (typeof apiKey === 'string') this.apiKey = apiKey.trim();
      this.serverInfo = null;
      this._set('unknown');
    }

    onState(cb) { this._listeners.add(cb); return () => this._listeners.delete(cb); }

    _set(state, err) {
      this.state = state;
      if (err !== undefined) this.lastError = err;
      for (const cb of this._listeners) { try { cb(state, this); } catch (e) { /* listener errors are not ours */ } }
    }

    _headers(json) {
      const h = {};
      // A plain-text body keeps the request "simple": no CORS preflight round trip before each
      // search. The server reads the body as JSON whatever its content type.
      if (json) h['Content-Type'] = 'text/plain;charset=UTF-8';
      if (this.apiKey) {
        h.apikey = this.apiKey;
        // JWT-style keys may also be required as a bearer token by the Supabase gateway.
        if (/^eyJ/.test(this.apiKey)) h.Authorization = 'Bearer ' + this.apiKey;
      }
      return h;
    }

    async _fetch(url, init, { signal, timeoutMs } = {}) {
      if (!/^https?:\/\//i.test(this.endpoint)) throw new EngineError('서버 주소가 올바르지 않습니다. 설정에서 확인해 주세요.', 'config');
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        this._set('offline', '오프라인');
        throw new EngineError('인터넷에 연결되어 있지 않습니다.', 'offline');
      }
      const ctrl = new AbortController();
      let timedOut = false;
      const timer = setTimeout(() => { timedOut = true; ctrl.abort(); }, timeoutMs || this.timeoutMs);
      const onAbort = () => ctrl.abort();
      if (signal) {
        if (signal.aborted) ctrl.abort();
        else signal.addEventListener('abort', onAbort, { once: true });
      }
      const t0 = Date.now();
      try {
        const res = await fetch(url, { ...init, signal: ctrl.signal, cache: 'no-store', mode: 'cors' });
        let data = null;
        const text = await res.text();
        try { data = text ? JSON.parse(text) : null; } catch (e) { data = null; }
        this.lastLatency = Date.now() - t0;
        if (res.status === 503 && data && data.busy) {
          // The server worker that took this request has no CPU left for it: try again shortly.
          this._set('online', '');
          const err = new EngineError(data.error || '서버 엔진이 바쁩니다. 잠시 후 다시 시도해 주세요.', 'busy', 503);
          err.retryAfterMs = Number(data.retryAfterMs) || 500;
          throw err;
        }
        if (!res.ok || !data || data.ok === false) {
          const msg = (data && data.error) || (res.status === 404 ? '서버에 chess-engine 함수가 없습니다 (404).'
            : res.status === 546 ? '서버 엔진이 계산 한도를 넘었습니다. 잠시 후 다시 시도해 주세요.' : `서버 오류 (HTTP ${res.status})`);
          const code = res.status >= 500 ? 'server' : 'http';
          if (res.status === 401 || res.status === 403) {
            this._set('error', msg);
            throw new EngineError('서버가 요청을 거부했습니다 (인증). 함수의 "Verify JWT"를 끄거나 설정에서 API 키를 넣어 주세요.', 'http', res.status);
          }
          this._set(res.status >= 500 ? 'error' : 'online', msg);
          throw new EngineError(msg, code, res.status);
        }
        this._set('online', '');
        return data;
      } catch (e) {
        if (e instanceof EngineError) throw e;
        if (signal && signal.aborted) throw new EngineError('취소됨', 'aborted');
        if (timedOut) { this._set('error', '응답 시간 초과'); throw new EngineError('서버 응답이 너무 늦습니다. 잠시 후 다시 시도해 주세요.', 'timeout'); }
        this._set('offline', String(e && e.message || e));
        throw new EngineError('서버에 연결할 수 없습니다. 인터넷 연결과 서버 주소를 확인해 주세요.', 'offline');
      } finally {
        clearTimeout(timer);
        if (signal) signal.removeEventListener('abort', onAbort);
      }
    }

    /**
     * POST with one retry on transient failures (cold start, 5xx, network blips) and a few
     * more when the server answers "busy" (its worker is out of CPU; a retry gets a fresh one).
     */
    async post(body, { signal, timeoutMs, retries = 1, busyRetries = 5 } = {}) {
      let attempt = 0, busy = 0;
      for (;;) {
        if (this.state === 'unknown' || this.state === 'offline') this._set('connecting');
        try {
          return await this._fetch(this.endpoint, { method: 'POST', headers: this._headers(true), body: JSON.stringify(body) }, { signal, timeoutMs });
        } catch (e) {
          if (e.code === 'busy' && busy < busyRetries && !(signal && signal.aborted)) {
            busy++;
            await sleep(Math.min(2500, e.retryAfterMs || 500) + Math.floor(Math.random() * 250), signal);
            continue;
          }
          const transient = e.code === 'server' || e.code === 'offline' || e.code === 'timeout';
          if (attempt >= retries || !transient || e.status === 400 || (signal && signal.aborted)) throw e;
          if (typeof navigator !== 'undefined' && navigator.onLine === false) throw e;
          attempt++;
          await sleep(700 * attempt, signal);
        }
      }
    }

    /** GET service info; warm=true also loads Stockfish on the server (first-move latency). */
    async info({ warm = false, signal, timeoutMs } = {}) {
      const url = this.endpoint + (warm ? (this.endpoint.includes('?') ? '&' : '?') + 'warm=1' : '');
      if (this.state === 'unknown' || this.state === 'offline') this._set('connecting');
      const data = await this._fetch(url, { method: 'GET', headers: this._headers(false) }, { signal, timeoutMs: timeoutMs || 20000 });
      this.serverInfo = data;
      return data;
    }

    /** AI move for a level. game: { startFen, moves[] (uci), level, clock? } */
    move(game, opts) {
      return this.post({
        action: 'move', level: game.level, startFen: game.startFen, moves: game.moves,
        clock: game.clock || undefined, wantEval: game.wantEval !== false,
      }, opts);
    }

    /** Full-strength analysis of a position. */
    analyze(q, opts) {
      return this.post({
        action: 'analyze', startFen: q.startFen, moves: q.moves || [], fen: q.fen,
        multiPV: q.multiPV || 1, movetime: q.movetime || 800,
      }, opts);
    }

    /** Batch evaluation (game review). positions: [{ startFen, moves }] (max 8 per call) */
    evaluate(positions, q = {}, opts) {
      return this.post({ action: 'evaluate', positions, movetime: q.movetime || 200, multiPV: q.multiPV || 1 }, opts);
    }
  }

  const api = { EngineClient, EngineError, DEFAULT_ENDPOINT };
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.ChessEngineClient = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
