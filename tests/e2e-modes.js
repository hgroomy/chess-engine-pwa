#!/usr/bin/env node
/*
 * End-to-end check of the play modes added in 5.1, in Chromium (Playwright):
 *   - 2-player on one device (face-to-face and turn-the-board orientation, takeback, draw, records)
 *   - online friend room: create → share link → join, live moves both ways, clocks, draw
 *     offer/decline, spectator, checkmate, records, rematch (colours swap), abort
 *   - online matchmaking: two players matched, rated result (±20), profile update
 *   - cancelling a search really leaves the queue
 *
 *   node tests/e2e-modes.js --app=http://127.0.0.1:8080/ --online=http://127.0.0.1:8100/
 *        [--engine=http://localhost:8000/] [--shots=dir] [--scale=1]
 *
 * Needs a chess-online server (the Edge Function, or the local one: see tests/online-server.test.js).
 */
'use strict';
const { chromium } = require('playwright');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const args = Object.fromEntries(process.argv.slice(2).map((a) => {
  const m = a.match(/^--([^=]+)(?:=(.*))?$/);
  return m ? [m[1], m[2] === undefined ? true : m[2]] : [a, true];
}));
const APP = args.app || 'http://127.0.0.1:8080/';
const ONLINE = args.online || 'http://127.0.0.1:8100/';
const ENGINE = args.engine || 'http://localhost:8000/';
const SHOTS = args.shots || null;
const SCALE = Number(args.scale || 1);
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });

let passed = 0, failed = 0;
const errors = [];
function ok(cond, msg) {
  if (cond) { passed++; console.log('  ✓ ' + msg); } else { failed++; console.log('  ✗ ' + msg); }
}
async function shot(page, name, keepScroll) {
  if (!SHOTS) return;
  if (!keepScroll) await page.evaluate(() => { const m = document.getElementById('main'); if (m) m.scrollTop = 0; });
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(SHOTS, name + '.png') });
}

async function newPlayer(browser, name, opts) {
  const ctx = await browser.newContext(Object.assign({ deviceScaleFactor: SCALE }, opts.device));
  const seed = { settings: Object.assign({ endpoint: ENGINE, onlineEndpoint: ONLINE }, opts.settings || {}), online: null };
  if (opts.onlineName) seed.online = { pid: crypto.randomUUID(), secret: crypto.randomBytes(24).toString('hex'), name: opts.onlineName };
  await ctx.addInitScript((s) => {
    if (!localStorage.getItem('cs5.settings')) localStorage.setItem('cs5.settings', JSON.stringify(s.settings));
    if (s.online && !localStorage.getItem('cs5.online')) localStorage.setItem('cs5.online', JSON.stringify(s.online));
  }, seed);
  const page = await ctx.newPage();
  page.touch = !!(opts.device && opts.device.hasTouch);
  page.on('pageerror', (e) => errors.push(`${name} pageerror: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`${name} console: ${m.text()}`); });
  return { ctx, page };
}

async function sq(page, s) {
  const loc = page.locator(`#main .cb-sq[data-sq="${s}"]`);
  if (page.touch) await loc.tap(); else await loc.click();
}
async function move(page, uci) {
  await sq(page, uci.slice(0, 2));
  await sq(page, uci.slice(2, 4));
}
const onlinePly = (page, n) => page.waitForFunction((k) => { const g = CS.Online.game; return !!g && !!g.room && g.room.moves.length >= k && !g.pending; }, n, { timeout: 15000 });
const myTurn = (page) => page.waitForFunction(() => !!CS.Online.game && CS.Online.game.myTurn(), null, { timeout: 15000 });
async function onlineMove(page, uci, ply) {
  await myTurn(page);
  await move(page, uci);
  await onlinePly(page, ply + 1);
}
const room = (page) => page.evaluate(() => { const g = CS.Online.game; return g && g.room ? JSON.parse(JSON.stringify(g.room)) : null; });
const sheetOpen = (page) => page.waitForSelector('#sheet-layer.open #sheet-actions .btn', { timeout: 10000 });
async function closeSheet(page) {
  await page.locator('#sheet-close').click();
  await page.waitForFunction(() => document.getElementById('sheet-layer').hidden, null, { timeout: 3000 });
}
async function lobby(page) {
  await page.waitForSelector('#main .online-lobby .profile-card', { timeout: 10000 });
  await page.waitForFunction(() => /레이팅 \d/.test(document.querySelector('#main .profile-card').textContent), null, { timeout: 15000 });
}

(async () => {
  // --proxy: reach https servers through the given (or HTTPS_PROXY) proxy; local addresses stay direct
  const proxy = args.proxy ? { server: args.proxy === true ? process.env.HTTPS_PROXY : args.proxy, bypass: '127.0.0.1,localhost' } : undefined;
  const browser = await chromium.launch(proxy ? { proxy } : {});

  // ================================================================ 2 players, one device
  console.log('2-player on one device');
  const tab = await newPlayer(browser, 'iPad', { device: { viewport: { width: 820, height: 1180 }, isMobile: true, hasTouch: true } });
  const t = tab.page;
  await t.goto(APP + '#/play');
  await sheetOpen(t);
  await t.locator('#sheet-body .seg-btn', { hasText: '2인 대국' }).tap();
  ok(await t.locator('#sheet-body .name-row').isVisible(), 'name fields shown for 2-player');
  ok(!(await t.locator('#sheet-body .level-grid').isVisible()), 'AI levels hidden for 2-player');
  await t.locator('#sheet-body .name-row input').nth(0).fill('민수');
  await t.locator('#sheet-body .name-row input').nth(1).fill('지영');
  await t.locator('#sheet-body .seg-btn', { hasText: '마주 보기' }).tap();
  await t.locator('#sheet-body select').selectOption('none');
  await shot(t, '15-local-setup');
  await t.locator('#sheet-actions .btn', { hasText: '대국 시작' }).tap();
  await t.waitForFunction(() => document.getElementById('sheet-layer').hidden);
  ok(await t.evaluate(() => { const r = document.querySelector('#main .view.play'); return r.classList.contains('local') && r.classList.contains('facing'); }), 'play view in 2-player face-to-face mode');
  ok(/matrix\(-1/.test(await t.evaluate(() => getComputedStyle(document.querySelector('#main .player.top')).transform)), 'top player strip turned toward the far player');
  ok(await t.evaluate(() => Array.from(document.querySelectorAll('#main .cb-piece[data-black]')).every((el) => el.style.transform.includes('rotate(180deg)'))), 'black pieces turned toward Black');
  ok(await t.evaluate(() => Array.from(document.querySelectorAll('#main .cb-piece:not([data-black])')).every((el) => !el.style.transform.includes('rotate'))), 'white pieces upright');
  ok(!(await t.locator('#main .evalbar').isVisible()), 'no eval bar in 2-player games');
  ok((await t.locator('#main .player.bottom .pl-name').textContent()) === '민수' && (await t.locator('#main .player.top .pl-name').textContent()) === '지영', 'player names shown');
  await move(t, 'e2e4');
  await move(t, 'e7e5');
  await move(t, 'g1f3');
  ok(await t.evaluate(() => CS.Play.g.ucis.join(' ')) === 'e2e4 e7e5 g1f3', 'both sides move on the same board');
  ok(await t.evaluate(() => CS.Play.ui.board.orientation) === 'white', 'board stays put in face-to-face mode');
  await t.locator('#main [data-act="undo"]').tap();
  ok(await t.evaluate(() => CS.Play.g.ucis.length) === 2, 'takeback undoes one move');
  await move(t, 'b1c3');
  await shot(t, '16-local-facing');
  await t.locator('#main [data-act="draw"]').tap();
  await t.locator('#sheet-actions .btn', { hasText: '무승부로 끝내기' }).tap();
  await t.waitForSelector('#sheet-layer.open .result-score');
  ok(/½-½/.test(await t.locator('#sheet-layer .result-score').textContent()), 'agreed draw ends the game');
  const lrec = await t.evaluate(() => CS.records.all()[0]);
  ok(lrec && lrec.mode === 'local' && lrec.result === '1/2-1/2' && lrec.names.w === '민수' && lrec.ucis.length === 3, 'local game saved to records');
  await closeSheet(t);

  console.log('2-player turn-the-board mode');
  await t.locator('#main [data-act="new"]').tap();
  await sheetOpen(t);
  ok(await t.locator('#sheet-body .seg-btn.active', { hasText: '2인 대국' }).count() === 1, 'new-game sheet remembers 2-player mode');
  await t.locator('#sheet-body .seg-btn', { hasText: '차례마다 회전' }).tap();
  await t.locator('#sheet-actions .btn', { hasText: '대국 시작' }).tap();
  await t.waitForFunction(() => document.getElementById('sheet-layer').hidden);
  ok(!(await t.evaluate(() => document.querySelector('#main .view.play').classList.contains('facing'))), 'face-to-face styling off');
  await move(t, 'd2d4');
  await t.waitForFunction(() => CS.Play.ui.board.orientation === 'black', null, { timeout: 3000 });
  ok(true, 'board turns to Black after White moves');
  await move(t, 'd7d5');
  await t.waitForFunction(() => CS.Play.ui.board.orientation === 'white', null, { timeout: 3000 });
  ok(true, 'and back to White');
  await t.locator('#main [data-act="resign"]').tap();
  await t.locator('#sheet-actions .btn', { hasText: '(흑) 기권' }).tap();
  await t.waitForSelector('#sheet-layer.open .result-score');
  ok((await t.locator('#sheet-layer .result-score').textContent()).includes('1-0'), 'Black resigns → 1-0');
  await closeSheet(t);
  await t.locator('.tab[data-view="records"]').tap();
  await t.waitForSelector('#main .chips .chip');
  ok(/2인 2/.test(await t.locator('#main .chips').textContent()), 'records filter counts both 2-player games');
  await t.locator('#main .chip', { hasText: '2인' }).tap();
  ok((await t.locator('#main .rec').count()) === 2, 'filter shows the 2-player games');
  ok((await t.locator('#main .res.local-w').count()) === 1 && (await t.locator('#main .res.draw').count()) === 1, 'badges: 백승 and 무');
  await shot(t, '17-records-local');
  await tab.ctx.close();

  // ================================================================ friend room
  console.log('online friend room');
  const A = await newPlayer(browser, 'A', { device: { viewport: { width: 1180, height: 820 } } });
  const B = await newPlayer(browser, 'B', { device: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }, onlineName: '보라' });
  const a = A.page, b = B.page;
  await a.goto(APP + '#/online');
  await lobby(a);
  ok(/레이팅 1200/.test(await a.locator('#main .profile-card').textContent()), 'new guest starts at 1200');
  await a.locator('#main .btn', { hasText: '이름 바꾸기' }).click();
  await a.locator('#sheet-body input').fill('앨리스');
  await a.locator('#sheet-actions .btn', { hasText: '저장' }).click();
  await a.waitForFunction(() => document.querySelector('#main .profile-name').textContent === '앨리스', null, { timeout: 8000 });
  ok(true, 'renamed to 앨리스');
  await shot(a, '18-online-lobby');
  await a.locator('#main .btn', { hasText: '방 만들기' }).click();
  await sheetOpen(a);
  await a.locator('#sheet-layer .tc-chip', { hasText: '5+3' }).click();
  await a.locator('#sheet-layer .seg-btn', { hasText: '백' }).click();
  await a.locator('#sheet-actions .btn', { hasText: '방 만들기' }).click();
  await a.waitForSelector('#main .room-code');
  const code = (await a.locator('#main .room-code').textContent()).trim();
  ok(/^[A-Z2-9]{6}$/.test(code) && (await a.evaluate(() => location.hash)) === '#/online/' + code, `room ${code} created, address #/online/${code}`);
  await shot(a, '19-online-waiting');

  await b.goto(APP + '#/online/' + code); // the invite link
  await b.waitForSelector('#main .online-game .cb-piece', { timeout: 15000 });
  await a.waitForSelector('#main .online-game .cb-piece', { timeout: 15000 });
  ok(true, 'friend joined through the link; both see the board');
  let ra = await room(a), rb = await room(b);
  ok(ra.me === 'w' && rb.me === 'b' && ra.status === 'active', 'host plays White as chosen');
  ok((await a.locator('#main .player.bottom .pl-name').textContent()).includes('앨리스 (나)') && (await a.locator('#main .player.top .pl-name').textContent()).includes('보라'), 'names on both strips');
  ok(await b.evaluate(() => CS.Online.game.ui.board.orientation) === 'black', 'Black sees the board from Black');
  ok(/당신 차례/.test(await a.locator('#main .status-card').textContent()) && /상대 차례/.test(await b.locator('#main .status-card').textContent()), 'turn status on both sides');

  const t0 = Date.now();
  await onlineMove(a, 'e2e4', 0);
  await onlinePly(b, 1);
  ok(true, `move reached the friend in ${Date.now() - t0} ms`);
  await onlineMove(b, 'e7e5', 1);
  await onlinePly(a, 2);
  const c1 = await a.locator('#main .player.bottom .clock').textContent();
  await a.waitForTimeout(1300);
  const c2 = await a.locator('#main .player.bottom .clock').textContent();
  ok(c1 !== c2, `clock runs after both first moves (${c1} → ${c2})`);
  ok((await room(b)).clock.b === 300000, 'first moves are not timed (Black still 5:00)');

  console.log('draw offer');
  await a.locator('#main .actions .btn', { hasText: '무승부 제안' }).click();
  await b.waitForSelector('#main .offer-banner', { timeout: 10000 });
  ok(/무승부를 제안/.test(await b.locator('#main .offer-banner').textContent()), 'friend sees the draw offer');
  await shot(b, '20-online-phone-offer');
  await b.locator('#main .offer-banner .btn', { hasText: '거절' }).tap();
  await a.waitForFunction(() => !CS.Online.game.room.drawOffer, null, { timeout: 10000 });
  ok(true, 'offer declined');

  console.log('spectator');
  const C = await newPlayer(browser, 'C', { device: { viewport: { width: 1024, height: 768 } } });
  const c = C.page;
  await c.goto(APP + '#/online/' + code);
  await c.waitForSelector('#main .online-game .cb-piece', { timeout: 15000 });
  const rc = await room(c);
  ok(rc.me === null && rc.spectator === true, 'third visitor watches as a spectator');
  ok(/관전 중/.test(await c.locator('#main .status-card').textContent()), 'spectator status shown');
  ok(await c.evaluate(() => CS.Online.game.ui.board.movable.color === null), 'spectator cannot move');

  console.log('checkmate');
  await onlineMove(a, 'f1c4', 2);
  await onlineMove(b, 'b8c6', 3);
  const bClock = (await room(b)).clock.b;
  ok(bClock > 301500 && bClock <= 303000, `increment added after a timed move (Black ${(bClock / 1000).toFixed(1)} s)`);
  await onlineMove(a, 'd1h5', 4);
  await onlineMove(b, 'g8f6', 5);
  await onlineMove(a, 'h5f7', 6);
  await a.waitForSelector('#sheet-layer.open .result-title', { timeout: 10000 });
  await b.waitForSelector('#sheet-layer.open .result-title', { timeout: 10000 });
  ok(/승리/.test(await a.locator('#sheet-layer .result-title').textContent()) && /졌습니다/.test(await b.locator('#sheet-layer .result-title').textContent()), 'result sheet: win / loss');
  ok(!(await a.locator('#sheet-layer .sheet-text', { hasText: '레이팅' }).count()), 'friendly game: no rating change');
  await c.waitForFunction(() => /앨리스 승리 · 체크메이트/.test(document.querySelector('#main .status-card').textContent), null, { timeout: 10000 });
  ok(true, 'spectator sees the result');
  await shot(a, '21-online-result');
  const arec = await a.evaluate((id) => CS.records.all().find((r) => r.id === id), 'on-' + code);
  ok(arec && arec.mode === 'online' && arec.outcome === 'win' && arec.opp.name === '보라' && arec.sans.join(' ') === 'e4 e5 Bc4 Nc6 Qh5 Nf6 Qxf7#', 'online game saved to records with SAN');
  const brec = await b.evaluate((id) => CS.records.all().find((r) => r.id === id), 'on-' + code);
  ok(brec && brec.outcome === 'loss' && brec.userColor === 'b', 'loser has the record too');
  ok(!(await c.evaluate(() => CS.records.all().length)), 'spectator saves nothing');
  await C.ctx.close();

  console.log('rematch');
  await b.locator('#sheet-actions .btn', { hasText: '재대결' }).tap();
  await closeSheet(a);
  await a.waitForSelector('#main .offer-banner', { timeout: 10000 });
  ok(/재대결을 신청/.test(await a.locator('#main .offer-banner').textContent()), 'host sees the rematch request');
  await a.locator('#main .offer-banner .btn', { hasText: '수락' }).click();
  await a.waitForFunction((old) => CS.Online.game && CS.Online.game.code !== old && CS.Online.game.room && CS.Online.game.room.status === 'active', code, { timeout: 10000 });
  await b.waitForFunction((old) => CS.Online.game && CS.Online.game.code !== old && CS.Online.game.room && CS.Online.game.room.status === 'active', code, { timeout: 10000 });
  ra = await room(a); rb = await room(b);
  ok(ra.code === rb.code && ra.me === 'b' && rb.me === 'w', `rematch room ${ra.code}: colours swapped`);
  ok((await b.evaluate(() => location.hash)) === '#/online/' + rb.code, 'both moved to the new room');
  await a.locator('#main .actions .btn', { hasText: '대국 취소' }).click();
  await a.locator('#sheet-actions .btn', { hasText: '대국 취소' }).click();
  await b.waitForFunction(() => CS.Online.game.room.status === 'over', null, { timeout: 10000 });
  ok((await room(b)).reason === 'aborted' && /취소/.test(await b.locator('#main .status-card').textContent()), 'game aborted before the first moves');
  ok(!(await a.evaluate((id) => CS.records.all().some((r) => r.id === id), 'on-' + ra.code)), 'aborted game not recorded');

  // ================================================================ matchmaking
  console.log('matchmaking');
  await a.locator('#main .actions .btn', { hasText: '로비로' }).click();
  await b.locator('#main .actions .btn', { hasText: '로비로' }).tap();
  await lobby(a);
  await lobby(b);
  await a.locator('#main .tc-chip', { hasText: '3+2' }).click();
  await a.locator('#main .match-card .btn', { hasText: '상대 찾기' }).click();
  await a.waitForSelector('#main .match-card.searching');
  await shot(a, '22-online-searching');
  await b.locator('#main .tc-chip', { hasText: '3+2' }).tap();
  await b.locator('#main .match-card .btn', { hasText: '상대 찾기' }).tap();
  const m0 = Date.now();
  await a.waitForFunction(() => CS.Online.game && CS.Online.game.room && CS.Online.game.room.kind === 'match', null, { timeout: 20000 });
  await b.waitForFunction(() => CS.Online.game && CS.Online.game.room && CS.Online.game.room.kind === 'match', null, { timeout: 20000 });
  ra = await room(a); rb = await room(b);
  ok(ra.code === rb.code && ra.rated && ra.tcId === '3+2' && ra.me !== rb.me, `matched in ${((Date.now() - m0) / 1000).toFixed(1)} s, rated 3+2 room ${ra.code}`);
  const [W, Bk] = ra.me === 'w' ? [a, b] : [b, a];
  ok(/첫 수를/.test(await W.locator('#main .status-card').textContent()), 'first-move countdown shown');
  await onlineMove(W, 'e2e4', 0);
  await onlineMove(Bk, 'e7e5', 1);
  await shot(a, '23-online-rated');
  await Bk.locator('#main .actions .btn', { hasText: '기권' }).click();
  await Bk.locator('#sheet-actions .btn', { hasText: '기권' }).click();
  await W.waitForSelector('#sheet-layer.open .result-title', { timeout: 10000 });
  await Bk.waitForSelector('#sheet-layer.open .result-title', { timeout: 10000 });
  ok(/1200 → 1220 \(\+20\)/.test(await W.locator('#sheet-layer .result-box').textContent()), 'winner: 1200 → 1220 (+20)');
  ok(/1200 → 1180 \(-20\)/.test(await Bk.locator('#sheet-layer .result-box').textContent()), 'loser: 1200 → 1180 (-20)');
  await shot(W, '24-online-rated-result');
  await W.locator('#sheet-actions .btn', { hasText: '로비로' }).click();
  await lobby(W);
  ok(await W.waitForFunction(() => /레이팅 1220 · 1전 1승 0무 0패/.test(document.querySelector('#main .profile-card').textContent), null, { timeout: 8000 }).then(() => true, () => false), 'profile shows the new rating and record');
  await Bk.locator('#sheet-actions .btn', { hasText: '로비로' }).click();
  await lobby(Bk);

  console.log('cancelled search leaves the queue');
  await a.locator('#main .tc-chip', { hasText: '10+0' }).click();
  await a.locator('#main .match-card .btn', { hasText: '상대 찾기' }).click();
  await a.waitForSelector('#main .match-card.searching');
  await a.waitForTimeout(1500);
  await a.locator('#main .match-card .btn', { hasText: '취소' }).click();
  await a.waitForSelector('#main .match-card .btn', { hasText: '상대 찾기' });
  await a.waitForTimeout(800);
  await b.locator('#main .tc-chip', { hasText: '10+0' }).tap();
  await b.locator('#main .match-card .btn', { hasText: '상대 찾기' }).tap();
  await b.waitForTimeout(4000);
  ok(await b.evaluate(() => !!CS.Online.search && !CS.Online.game), 'nobody matched with the player who cancelled');
  await b.locator('#main .match-card .btn', { hasText: '취소' }).tap();
  ok(await a.evaluate(() => !CS.Online.game && location.hash === '#/online'), 'cancelled player stayed in the lobby');

  console.log('records with online games');
  await a.locator('.tab[data-view="records"]').click();
  await a.waitForSelector('#main .chips .chip');
  ok(/온라인 2/.test(await a.locator('#main .chips').textContent()), 'records count the 2 online games');
  await shot(a, '25-records-online');

  await browser.close();
  for (const e of errors) console.log('  ! ' + e);
  ok(errors.length === 0, 'no page errors');
  console.log(`\ne2e-modes: ${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); for (const x of errors) console.log('  ! ' + x); process.exit(1); });
