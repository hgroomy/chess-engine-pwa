#!/usr/bin/env node
/*
 * End-to-end check of the PWA against a running engine server, in Chromium (Playwright).
 *
 *   node tests/e2e.js --app=http://127.0.0.1:8080/ --engine=http://localhost:8000/ [--online=URL] [--shots=dir] [--scale=1]
 *
 * Plays a short game vs L1 (coach on: move badges on the board, commentary), takes a hint (its own
 * 1 s server analysis, reused in the same position, the stored move without the server),
 * resigns, runs the server game review, turns on engine lines, opens "why I lost" for a known
 * game (losing move, commentary, predicted line played on the board), solves a puzzle, opens a
 * lesson, checks records and settings, then reloads offline to check the service-worker cache.
 * Fails on any page error.
 */
'use strict';
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const args = Object.fromEntries(process.argv.slice(2).map((a) => {
  const m = a.match(/^--([^=]+)(?:=(.*))?$/);
  return m ? [m[1], m[2] === undefined ? true : m[2]] : [a, true];
}));
const APP = args.app || 'http://127.0.0.1:8080/';
const ENGINE = args.engine || 'http://localhost:8000/';
const ONLINE = args.online || null; // chess-online server, for the settings connection test
const SHOTS = args.shots || null;
const SCALE = Number(args.scale || 1);
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });

let passed = 0, failed = 0;
const errors = [];
function ok(cond, msg) {
  if (cond) { passed++; console.log('  ✓ ' + msg); } else { failed++; console.log('  ✗ ' + msg); }
}
async function shot(page, name) {
  if (!SHOTS) return;
  await page.waitForTimeout(350);
  await page.screenshot({ path: path.join(SHOTS, name + '.png') });
}

async function clickSq(page, sq) {
  await page.locator(`#main .cb-sq[data-sq="${sq}"]`).click();
}
async function playUci(page, uci) {
  await clickSq(page, uci.slice(0, 2));
  await clickSq(page, uci.slice(2, 4));
  if (uci.length > 4) {
    const order = { q: 0, n: 1, r: 2, b: 3 };
    const btn = page.locator('#main .cb-promo-btn').nth(order[uci[4]]);
    if (await btn.isVisible().catch(() => false)) await btn.click();
  }
}
async function closeSheet(page) {
  await page.locator('#sheet-close').click();
  await page.waitForFunction(() => document.getElementById('sheet-layer').hidden, null, { timeout: 3000 });
}

(async () => {
  // --proxy: reach https servers through the given (or HTTPS_PROXY) proxy; local addresses stay direct
  const proxy = args.proxy ? { server: args.proxy === true ? process.env.HTTPS_PROXY : args.proxy, bypass: '127.0.0.1,localhost' } : undefined;
  const browser = await chromium.launch(proxy ? { proxy } : {});
  const context = await browser.newContext({ viewport: { width: 1180, height: 820 }, deviceScaleFactor: SCALE, hasTouch: false });
  await context.addInitScript((s) => {
    if (!localStorage.getItem('cs5.settings')) localStorage.setItem('cs5.settings', JSON.stringify(s));
  }, ONLINE ? { endpoint: ENGINE, onlineEndpoint: ONLINE } : { endpoint: ENGINE });
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

  console.log('boot');
  let loads = 0;
  page.on('load', () => { loads++; });
  await page.goto(APP);
  await page.waitForSelector('#tabs .tab');
  ok((await page.locator('#tabs .tab').count()) === 6, 'six tabs (online added)');
  await page.waitForFunction(() => document.querySelector('#net').dataset.state === 'online', null, { timeout: 30000 });
  ok(true, 'server status chip is online');
  // First visit: the service worker takes control (clients.claim) and the page must not reload
  // (a reload there interrupts the first game; on a slow host it lands seconds after opening).
  try { await page.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 20000 }); } catch (e) { /* checked below */ }
  await page.waitForTimeout(1000);
  await page.waitForSelector('#tabs .tab');
  ok(loads === 1 && (await page.evaluate(() => !!navigator.serviceWorker.controller)), `first visit: the service worker takes over without a reload (${loads} load${loads === 1 ? '' : 's'})`);

  console.log('new game vs L1');
  await page.waitForSelector('#sheet-layer.open .level-card');
  await shot(page, '01-new-game');
  await page.locator('.level-card', { hasText: '입문' }).click();
  await page.locator('.seg-btn', { hasText: '백' }).click();
  await page.locator('#sheet-actions .btn', { hasText: '대국 시작' }).click();
  await page.waitForFunction(() => document.getElementById('sheet-layer').hidden);
  await playUci(page, 'e2e4');
  await page.waitForFunction(() => CS.Play.g && !CS.Play.thinking && CS.Play.isUserTurn(), null, { timeout: 40000 });
  ok((await page.locator('#main .cb-badge[data-sq="e4"]').count()) === 1, 'my move gets a badge next to the piece (e4): ' + (await page.locator('#main .cb-badge[data-sq="e4"]').textContent().catch(() => '-')));
  for (let i = 0; i < 7; i++) {
    await page.waitForFunction(() => CS.Play.g && (CS.Play.g.over || (!CS.Play.thinking && CS.Play.isUserTurn())), null, { timeout: 40000 });
    if (await page.evaluate(() => CS.Play.g.over)) break;
    const uci = await page.evaluate((k) => {
      const pref = ['g1f3', 'f1c4', 'b1c3', 'e1g1', 'd2d3', 'c1e3', 'd1e2', 'a2a3', 'h2h3'];
      const legal = CS.Play.pos.moves().map((m) => CS.R.moveToUci(m));
      return pref.find((u) => legal.includes(u)) || legal[k % legal.length];
    }, i);
    await playUci(page, uci);
  }
  await page.waitForFunction(() => CS.Play.g.over || (!CS.Play.thinking && CS.Play.isUserTurn()), null, { timeout: 40000 });
  const g = await page.evaluate(() => ({ n: CS.Play.g.ucis.length, coach: Object.keys(CS.Play.g.coach).length, evals: Object.keys(CS.Play.g.evals).length }));
  ok(g.n >= 10, `game has ${g.n} plies`);
  ok(g.coach >= 3, `coach graded ${g.coach} of my moves`);
  ok(await page.locator('#main .coach-card .badge:not(.mini)').isVisible(), 'coach card shows a move badge');
  const onBoard = await page.evaluate(() => {
    const g = CS.Play.g, n = g.ucis.length;
    const els = Array.from(document.querySelectorAll('#main .cb-badge'));
    const last = [g.ucis[n - 1], g.ucis[n - 2]].filter(Boolean).map((u) => u.slice(2, 4));
    return { n: els.length, ok: els.every((e) => last.includes(e.dataset.sq)), list: els.map((e) => e.dataset.sq + ' ' + e.textContent) };
  });
  ok(onBoard.n >= 1 && onBoard.n <= 2 && onBoard.ok, `board badges on the last moves: ${onBoard.list.join(', ')}`);
  const note = (await page.locator('#main .coach-card .coach-note').textContent()) || '';
  ok(note.length > 6, 'coach explains my move: ' + note);
  const aiNote = await page.locator('#main .coach-card .coach-ai').textContent().catch(() => '');
  ok(/AI의 수/.test(aiNote), 'coach describes the AI move: ' + aiNote);
  ok((await page.locator('#main .movelist .mv').count()) === g.n, 'move list matches the game');
  await shot(page, '02-play');

  console.log('hint');
  // A hint is a server analysis of its own (1 s, 3 lines), made once per position (Play.hint);
  // which of the lines it shows is checked in commentary.test.js (hintMove).
  const engineBase = ENGINE.replace(/\/+$/, '');
  const bodyOf = (req) => { try { return JSON.parse(req.postData() || '{}'); } catch (e) { return {}; } };
  const analyses = [];
  const onRequest = (req) => {
    if (req.method() === 'POST' && req.url().startsWith(engineBase) && bodyOf(req).action === 'analyze') analyses.push(bodyOf(req));
  };
  page.on('request', onRequest);
  const arrowShown = () => page.waitForFunction(() => !!CS.Play.hintArrow && document.querySelectorAll('#main .cb-arrows line').length > 0, null, { timeout: 20000 });
  const clearArrow = () => page.evaluate(() => { CS.Play.hintArrow = null; CS.Play.render(false); });
  await page.locator('#main [data-act="hint"]').click();
  await arrowShown();
  ok(true, 'hint arrow drawn');
  const hint1 = await page.evaluate(() => { const P = CS.Play, g = P.g; return { arrow: P.hintArrow, best: g.best[g.ucis.length] || null, n: g.ucis.length }; });
  ok(analyses.length === 1 && analyses[0].movetime === 1000 && analyses[0].multiPV === 3 && (analyses[0].moves || []).length === hint1.n,
    `the hint is a 1 s, 3-line server analysis of the position (${analyses.length} request(s), ${analyses[0] && analyses[0].multiPV} lines, ${analyses[0] && analyses[0].movetime} ms)`);
  ok(!!hint1.best && !!hint1.arrow && hint1.arrow.from + hint1.arrow.to === hint1.best.slice(0, 4), `the arrow shows the analysed move (${hint1.best})`);
  await clearArrow();
  await page.locator('#main [data-act="hint"]').click();
  await arrowShown();
  ok(analyses.length === 1, 'a second hint in the same position reuses that analysis');
  // Without an answer from the server the move that came with the AI's reply is shown.
  const stored = await page.evaluate(() => {
    const P = CS.Play, g = P.g, n = g.ucis.length;
    const legal = P.pos.moves().map((m) => CS.R.moveToUci(m));
    const alt = legal.find((u) => u !== g.best[n]) || legal[0];
    g.best[n] = alt;
    P.hinted = null;
    return alt;
  });
  await clearArrow();
  const toEngine = (url) => url.href.startsWith(engineBase);
  const failAnalyze = (route) => (bodyOf(route.request()).action === 'analyze' ? route.abort('failed') : route.continue());
  await page.route(toEngine, failAnalyze);
  await page.locator('#main [data-act="hint"]').click();
  await arrowShown();
  const hint2 = await page.evaluate(() => CS.Play.hintArrow);
  ok(hint2.from + hint2.to === stored.slice(0, 4), `without the server the stored move is shown (${stored})`);
  await page.unroute(toEngine, failAnalyze);
  page.off('request', onRequest);

  console.log('resign and review');
  await page.locator('#main [data-act="resign"]').click();
  await page.locator('#sheet-actions .btn', { hasText: '기권' }).click();
  await page.waitForSelector('#sheet-layer.open .result-score');
  ok(await page.locator('#sheet-layer .result-turn').isVisible(), 'result sheet after a loss: ' + (await page.locator('#sheet-layer .result-turn').textContent()));
  await shot(page, '03-result');
  await page.locator('#sheet-actions .btn', { hasText: '패배 원인 보기' }).click();
  await page.waitForSelector('#main .view.analysis');
  const t0 = Date.now();
  await page.waitForFunction(() => /%/.test((document.querySelector('#main .acc-val') || {}).textContent || ''), null, { timeout: 90000 });
  ok(true, `review finished in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
  ok(await page.locator('#main .turn-card .turn-title').isVisible(), 'review explains the result: ' + (await page.locator('#main .turn-card').textContent()).slice(0, 80));
  const acc = await page.locator('#main .acc-val').allTextContents();
  ok(acc.length === 2, 'accuracy for both sides: ' + acc.join(' / '));
  ok(await page.locator('#main .eval-graph').isVisible(), 'eval graph shown');
  await page.keyboard.press('End');
  await shot(page, '04-review');

  console.log('engine lines');
  await page.locator('#main .engine-card .switch').click();
  await page.waitForSelector('#main .engine-card .line', { timeout: 20000 });
  ok((await page.locator('#main .engine-card .line').count()) >= 1, 'engine lines shown');
  await page.keyboard.press('Home');
  await page.waitForFunction(() => document.querySelectorAll('#main .engine-card .line').length > 0, null, { timeout: 20000 });
  await shot(page, '05-analysis');

  console.log('why I lost: losing move, commentary, predicted line');
  // a known game: 3...Nf6?? loses to Qxf7# (the user played Black)
  await page.evaluate(() => CS.records.add({
    id: 'e2e-scholar', mode: 'ai', date: Date.now(), userColor: 'b', level: 1, levelLabel: '입문', levelElo: 400,
    result: '1-0', reason: 'checkmate', outcome: 'loss', startFen: CS.R.START_FEN,
    ucis: ['e2e4', 'e7e5', 'f1c4', 'b8c6', 'd1h5', 'g8f6', 'h5f7'], sans: ['e4', 'e5', 'Bc4', 'Nc6', 'Qh5', 'Nf6', 'Qxf7#'],
    tc: 'none', hints: 0, undos: 0, coachAcc: null,
  }));
  await page.evaluate(() => CS.openReview('e2e-scholar', { focus: 'turning' }));
  await page.waitForFunction(() => { const c = document.querySelector('#main .turn-card'); return c && !c.hidden && c.querySelector('.turn-steps'); }, null, { timeout: 90000 });
  await page.waitForFunction(() => CS.Analysis.A.review && CS.Analysis.A.review.turn && (CS.Analysis.A.review.turn.deep || !CS.Analysis.refineRun), null, { timeout: 30000 });
  const why = await page.evaluate(() => ({
    title: document.querySelector('#main .turn-title').textContent,
    move: document.querySelector('#main .turn-san').textContent,
    note: (document.querySelector('#main .turn-card .review-note') || {}).textContent || '',
    steps: Array.from(document.querySelectorAll('#main .turn-steps .step')).map((e) => e.textContent),
    outcome: (document.querySelector('#main .turn-outcome') || {}).textContent || '',
    cursor: CS.Analysis.A.cursor,
    badges: Array.from(document.querySelectorAll('#main .cb-badge')).map((e) => e.dataset.sq + ' ' + e.textContent),
    arrows: Array.from(document.querySelectorAll('#main .cb-arrows line')).map((l) => l.getAttribute('stroke')),
    current: (document.querySelector('#main .review-card .review-note') || {}).textContent || '',
  }));
  ok(why.title === '패배 원인', 'losing-move card: ' + why.title);
  ok(why.move === '3... Nf6', 'losing move found: ' + why.move);
  ok(why.cursor === 6, 'review opens at the losing move');
  ok(why.badges.includes('f6 ??'), 'its badge sits next to the knight: ' + why.badges.join(', '));
  ok(/Qxf7#/.test(why.note) && /체크메이트/.test(why.note), 'commentary explains why: ' + why.note);
  ok(why.current.length > 6, 'current move has commentary: ' + why.current);
  ok(why.steps.length >= 1 && /Qxf7#/.test(why.steps[0]) && /체크메이트/.test(why.steps[0]), 'predicted continuation, move by move: ' + why.steps.join(' | '));
  ok(/체크메이트/.test(why.outcome), 'predicted outcome: ' + why.outcome);
  ok(why.arrows.includes('#15803d') && why.arrows.includes('#dc2626'), 'better move (green) and the threat (red) on the board');
  await shot(page, '05b-why-lost');
  await page.locator('#main [data-turn="better"]').click();
  await page.waitForFunction(() => { const c = document.querySelector('#main .board-caption'); return c && !c.hidden && /더 좋은 수 [1-9]/.test(c.textContent); }, null, { timeout: 8000 });
  ok(true, 'better line plays on the board with a caption: ' + (await page.locator('#main .board-caption').textContent()));
  ok((await page.locator('#main .turn-steps .step.cur').count()) === 1, 'the step on the board is marked in the list');
  await shot(page, '05c-better-line');
  await page.locator('#main .info-card .btn', { hasText: '원래 기보로 돌아가기' }).click();
  ok(await page.evaluate(() => CS.Analysis.onMain(CS.Analysis.A.ucis.length) && !CS.Analysis.auto), 'back to the game');
  await page.evaluate(() => CS.records.remove('e2e-scholar'));

  console.log('puzzle');
  await page.locator('.tab[data-view="puzzles"]').click();
  await page.waitForSelector('#main .tile');
  await shot(page, '06-puzzles');
  await page.locator('#main .tile').first().click();
  const pz = await page.evaluate(() => CS.Puzzles.cur.pz);
  await page.locator('#main [data-act="hint"]').click();
  ok(await page.locator(`#main .cb-sq.hl[data-sq="${pz.solution[0].slice(0, 2)}"]`).count() === 1, 'hint highlights the piece to move');
  for (let i = 0; i < pz.solution.length; i += 2) {
    await page.waitForFunction(() => CS.Puzzles.cur.state === 'play' || CS.Puzzles.cur.state === 'solved');
    await playUci(page, pz.solution[i]);
  }
  await page.waitForFunction(() => CS.Puzzles.cur.state === 'solved', null, { timeout: 5000 });
  ok(true, `puzzle "${pz.title}" solved`);
  await shot(page, '07-puzzle-solved');

  console.log('wrong move is rejected');
  await page.locator('#main .btn', { hasText: '다음 퍼즐' }).click();
  const pz2 = await page.evaluate(() => CS.Puzzles.cur.pz);
  const wrong = await page.evaluate(() => {
    const c = CS.Puzzles.cur;
    return c.pos.moves().map((m) => CS.R.moveToUci(m)).find((u) => u !== c.pz.solution[0] && (() => { const t = c.pos.clone(); t.play(t.parseUci(u)); return t.status().reason !== 'checkmate'; })());
  });
  await playUci(page, wrong);
  await page.waitForFunction(() => CS.Puzzles.cur.state === 'play' && CS.Puzzles.cur.mistakes === 1, null, { timeout: 4000 });
  ok(await page.evaluate((fen) => CS.Puzzles.cur.pos.fen() === new CS.R.Position(fen).fen(), pz2.fen), 'wrong move taken back');

  console.log('learn');
  await page.locator('.tab[data-view="learn"]').click();
  await page.locator('#main .chip', { hasText: '체크메이트' }).click();
  await shot(page, '08-learn');
  await page.locator('#main .tile').nth(1).click();
  await page.waitForSelector('#sheet-layer.open .lesson-board .cb-piece');
  await page.locator('#sheet-body .btn', { hasText: '⏭' }).click().catch(() => {});
  await shot(page, '09-lesson');
  await closeSheet(page);

  console.log('records');
  await page.locator('.tab[data-view="records"]').click();
  ok((await page.locator('#main .rec').count()) === 1, 'one finished game recorded');
  ok(/정확도 \d/.test(await page.locator('#main .rec').first().textContent()), 'record shows review accuracy');
  await shot(page, '10-records');

  console.log('settings');
  await page.locator('#btn-settings').click();
  await page.locator('#sheet-body').getByRole('button', { name: '연결 테스트', exact: true }).click();
  await page.waitForFunction(() => Array.from(document.querySelectorAll('.test-out')).some((el) => /연결 성공 · .* · API /.test(el.textContent)), null, { timeout: 30000 });
  ok(true, 'engine connection test passes');
  if (ONLINE) {
    await page.locator('#sheet-body').getByRole('button', { name: '온라인 연결 테스트', exact: true }).click();
    await page.waitForFunction(() => Array.from(document.querySelectorAll('.test-out')).some((el) => /연결 성공 · chess-online .* DB 정상/.test(el.textContent)), null, { timeout: 30000 });
    ok(true, 'online server connection test passes (DB ok)');
  }
  await shot(page, '11-settings');
  await closeSheet(page);

  console.log('timed game clock');
  await page.locator('.tab[data-view="play"]').click();
  await page.locator('#main [data-act="new"]').click();
  await page.locator('#sheet-layer.open .level-card', { hasText: '중급' }).click();
  await page.locator('#sheet-body select').selectOption('3+2');
  await page.locator('#sheet-actions .btn', { hasText: '대국 시작' }).click();
  await page.waitForFunction(() => document.getElementById('sheet-layer').hidden);
  await page.waitForFunction(() => !CS.Play.thinking && CS.Play.isUserTurn(), null, { timeout: 40000 });
  const c1 = await page.locator('#main .player.bottom .clock').textContent();
  await page.waitForTimeout(1300);
  const c2 = await page.locator('#main .player.bottom .clock').textContent();
  ok(c1 !== c2, `my clock runs (${c1} → ${c2})`);
  await playUci(page, await page.evaluate(() => CS.R.moveToUci(CS.Play.pos.moves()[0])));
  await page.waitForFunction(() => !CS.Play.thinking && CS.Play.isUserTurn(), null, { timeout: 40000 });
  ok((await page.evaluate(() => CS.Play.g.clock.w)) <= 182000, 'increment applied after my move');
  await shot(page, '12-timed');

  console.log('phone layout + dark theme');
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: SCALE, isMobile: true, hasTouch: true });
  await phone.addInitScript((endpoint) => {
    if (!localStorage.getItem('cs5.settings')) localStorage.setItem('cs5.settings', JSON.stringify({ endpoint, theme: 'dark' }));
  }, ENGINE);
  const pp = await phone.newPage();
  pp.on('pageerror', (e) => errors.push('phone pageerror: ' + e.message));
  await pp.goto(APP + '#/puzzles');
  await pp.waitForSelector('#main .tile');
  await shot(pp, '13-phone-puzzles-dark');
  await pp.goto(APP + '#/play');
  await pp.waitForSelector('#sheet-layer.open .level-card');
  await pp.locator('#sheet-actions .btn', { hasText: '대국 시작' }).click();
  await pp.waitForFunction(() => document.getElementById('sheet-layer').hidden);
  const box = await pp.locator('#main .board-holder').boundingBox();
  ok(box && box.x >= 0 && box.x + box.width <= 390 && box.width > 300, `phone board fits (${box && Math.round(box.width)}px)`);
  await pp.locator('#main .cb-sq[data-sq="d2"]').tap();
  await pp.locator('#main .cb-sq[data-sq="d4"]').tap();
  await pp.waitForFunction(() => CS.Play.g.ucis.length >= 2, null, { timeout: 40000 });
  ok(true, 'tap-to-move works on touch');
  await shot(pp, '14-phone-play-dark');
  await phone.close();

  console.log('offline reload');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await page.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 10000 });
  await context.setOffline(true);
  await page.goto(APP + '#/puzzles');
  await page.waitForSelector('#main .tile', { timeout: 10000 });
  ok(true, 'app opens offline from the service-worker cache');
  await context.setOffline(false);

  await browser.close();
  for (const e of errors) console.log('  ! ' + e);
  // Offline-test noise, and the browser's own log line for engine answers the client retries:
  // 503 busy (the worker's CPU is spoken for) and 546 (Supabase stopped the worker, e.g. a
  // request routed to a worker that was already shutting down). The checks above show the
  // retried work was done.
  const realErrors = errors.filter((e) => !/net::ERR_INTERNET_DISCONNECTED|Failed to fetch|ERR_FAILED|Failed to load resource: the server responded with a status of (503|546)/.test(e));
  ok(realErrors.length === 0, 'no page errors');
  console.log(`\ne2e: ${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); for (const x of errors) console.log('  ! ' + x); process.exit(1); });
