// PWA engine client (pwa/js/engine-client.js) against a scripted fetch:
// simple requests (no preflight), "busy" retries, 546 retry, aborts.
'use strict';
const { EngineClient, EngineError } = require('../js/engine-client.js');

let passed = 0, failed = 0;
const ok = (cond, msg) => { if (cond) { passed++; console.log('  ✓ ' + msg); } else { failed++; console.log('  ✗ ' + msg); } };

/** Replace fetch with a script of responses; records each request. */
function script(responses) {
  const calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push({ url, init, at: Date.now() });
    const r = responses[Math.min(calls.length - 1, responses.length - 1)];
    if (r instanceof Error) throw r;
    return new Response(typeof r.body === 'string' ? r.body : JSON.stringify(r.body), { status: r.status || 200 });
  };
  return calls;
}
const BUSY = { status: 503, body: { ok: false, busy: true, error: '서버 엔진이 다른 요청을 처리하는 중입니다.', retryAfterMs: 120 } };
const OK = { status: 200, body: { ok: true, bestMove: 'e2e4', eval: { cp: 20 } } };

(async () => {
  const c = new EngineClient({ endpoint: 'https://example.invalid/functions/v1/chess-engine' });

  console.log('simple request');
  let calls = script([OK]);
  let r = await c.analyze({ moves: [] });
  const h = calls[0].init.headers;
  ok(r.bestMove === 'e2e4', 'analysis returns the server answer');
  ok(h['Content-Type'] === 'text/plain;charset=UTF-8' && !h.apikey && !h.Authorization, 'POST is a CORS "simple" request (text/plain, no extra headers)');
  ok(JSON.parse(calls[0].init.body).action === 'analyze', 'body is JSON text');

  console.log('busy');
  calls = script([BUSY, BUSY, OK]);
  const t0 = Date.now();
  r = await c.move({ level: 12, startFen: undefined, moves: ['e2e4'] });
  const waited = Date.now() - t0;
  ok(r.bestMove === 'e2e4' && calls.length === 3, 'two busy answers, then the move (3 requests)');
  ok(waited >= 240 && waited < 1500, `waited for the retry hints (${waited} ms for 2 × 120 ms + jitter)`);
  ok(c.state === 'online', 'a busy server still counts as online');

  calls = script([BUSY]);
  let err = null;
  try { await c.analyze({ moves: [] }); } catch (e) { err = e; }
  ok(err instanceof EngineError && err.code === 'busy' && calls.length === 6, `gives up after 5 retries with a busy error (${calls.length} requests): ${err && err.message}`);

  calls = script([BUSY, OK]);
  const ctrl = new AbortController();
  setTimeout(() => ctrl.abort(), 30);
  err = null;
  try { await c.analyze({ moves: [] }, { signal: ctrl.signal }); } catch (e) { err = e; }
  ok(err && err.code === 'aborted' && calls.length === 1, 'an abort during the busy wait stops at once');

  console.log('platform limit (546) and other errors');
  calls = script([{ status: 546, body: '{"code":"WORKER_RESOURCE_LIMIT","message":"Function failed due to not having enough compute resources"}' }, OK]);
  r = await c.analyze({ moves: [] });
  ok(r.bestMove === 'e2e4' && calls.length === 2 && calls[1].at - calls[0].at >= 650, '546 is retried once after a pause');
  calls = script([{ status: 546, body: '{}' }]);
  err = null;
  try { await c.analyze({ moves: [] }); } catch (e) { err = e; }
  ok(err && err.code === 'server' && /한도/.test(err.message) && calls.length === 2, `a repeated 546 is reported plainly: ${err && err.message}`);
  calls = script([{ status: 400, body: { ok: false, error: 'FEN 형식이 올바르지 않습니다.' } }]);
  err = null;
  try { await c.analyze({ fen: 'x' }); } catch (e) { err = e; }
  ok(err && err.status === 400 && calls.length === 1, 'a 400 is not retried');

  console.log(`\nengine-client: ${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('FAILED', e); process.exit(1); });
