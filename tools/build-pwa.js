#!/usr/bin/env node
/*
 * build-pwa.js — stamp the service-worker cache version with a hash of every precached
 * asset (so any edit ships as an update), check that each asset exists, and optionally
 * make a zip for drag-and-drop hosting.
 *
 *   node tools/build-pwa.js [--dir=.] [--zip=dist/chess-studio-pwa.zip]
 */
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');

const args = Object.fromEntries(process.argv.slice(2).map((a) => {
  const m = a.match(/^--([^=]+)(?:=(.*))?$/);
  return m ? [m[1], m[2] === undefined ? true : m[2]] : [a, true];
}));
const dir = path.resolve(args.dir || path.join(__dirname, '..'));
const swPath = path.join(dir, 'sw.js');
let sw = fs.readFileSync(swPath, 'utf8');

const listSrc = sw.match(/const ASSETS = \[([\s\S]*?)\];/);
if (!listSrc) throw new Error('ASSETS list not found in sw.js');
const assets = [...listSrc[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
const files = assets.map((a) => (a === './' ? 'index.html' : a.replace(/^\.\//, '')));

const hash = crypto.createHash('sha256');
for (const f of files) {
  const p = path.join(dir, f);
  if (!fs.existsSync(p)) throw new Error('missing asset: ' + f);
  hash.update(f + '\0');
  hash.update(fs.readFileSync(p));
}
const appVersion = (fs.readFileSync(path.join(dir, 'js', 'app.js'), 'utf8').match(/const VERSION = '([^']+)'/) || [])[1] || '0';
const version = `${appVersion}-${hash.digest('hex').slice(0, 10)}`;
sw = sw.replace(/const VERSION = '[^']*';/, `const VERSION = '${version}';`);
fs.writeFileSync(swPath, sw);
console.log(`sw.js VERSION = ${version} (${files.length} assets)`);

if (args.zip) {
  const out = path.resolve(args.zip === true ? path.join(__dirname, '..', 'dist', 'chess-studio-pwa.zip') : args.zip);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  if (fs.existsSync(out)) fs.unlinkSync(out);
  const extra = ['sw.js', '_headers', '.nojekyll', '.assetsignore', 'wrangler.toml'].filter((f) => fs.existsSync(path.join(dir, f)));
  const entries = [...new Set([...files, ...extra])];
  execFileSync('zip', ['-X', '-q', out, ...entries], { cwd: dir });
  console.log(`zip: ${out} (${fs.statSync(out).size} bytes, ${entries.length} files)`);
}
