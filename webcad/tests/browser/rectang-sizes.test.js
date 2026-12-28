// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* RECTANG: two clicks, or the length and the width typed after the first corner (Tab, Enter or Space between them); the pointer shows to which side.
 * Run with: node webcad/tests/browser/rectang-sizes.test.js */
'use strict';
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const ROOT = path.join(__dirname, '..', '..'), MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm' };
let fails = 0; const J = JSON.stringify, check = (n, ok, x = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (!ok && x !== '' ? '  ' + J(x) : '')); if (!ok) fails++; };
(async () => {
  const b = await chromium.launch(), page = await b.newPage({ viewport: { width: 1200, height: 800 } }); page.on('pageerror', (e) => check('no page errors', false, e.message));
  await page.route('https://webcad.test/**', (r) => { const p = path.join(ROOT, decodeURIComponent(new URL(r.request().url()).pathname)); fs.existsSync(p) ? r.fulfill({ contentType: MIME[path.extname(p)] || 'application/octet-stream', body: fs.readFileSync(p) }) : r.fulfill({ status: 404 }); });
  await page.goto('https://webcad.test/index.html'); await page.waitForFunction(() => window.WebCAD && WebCAD.doc, null, { timeout: 60000 }); await page.waitForTimeout(3000); const run = (f, x) => page.evaluate(f, x);
  await run(() => { WebCAD.S.osnap = false; WebCAD.api.zoomWindow({ x: 0, y: 0 }, { x: 300, y: 200 }); });
  const at = (x, y) => run(([x, y]) => { const r = document.getElementById('cv').getBoundingClientRect(), s = WebCAD._int.w2s({ x, y }); return [r.left + s.x, r.top + s.y]; }, [x, y]);
  const keys = async (s) => { for (const c of s) { await page.keyboard.press({ ' ': 'Space', '\n': 'Enter', '\t': 'Tab' }[c] || c); await page.waitForTimeout(15); } }, move = async (x, y) => { await page.mouse.move(...await at(x, y), { steps: 2 }); await page.waitForTimeout(50); }, click = async (x, y) => { await move(x, y); await page.mouse.click(...await at(x, y)); await page.waitForTimeout(60); };
  const last = () => run(() => { const e = WebCAD.doc.entities.at(-1), o = Ent.bbox(e); return [o.x1, o.y1, o.x2 - o.x1, o.y2 - o.y1].map((v) => +v.toFixed(1)).join(' ') + (WebCAD._int.cmd() ? ' busy' : ''); });
  const draw = async (typed, to, want, name) => { await run(() => WebCAD.cancelCommand()); await keys('rec\n'); await click(100, 100); await move(...to); await keys(typed); await page.waitForTimeout(60); const r = await last(); check(name, r === want, [r, want]); };

  await keys('rec\n'); await click(20, 20); await click(80, 60); let r = (await last()).split(' '); check('two clicks', r.length === 4 && [20, 20, 60, 40].every((v, i) => Math.abs(r[i] - v) < 0.6), r);
  await draw('50\t30\n', [140, 130], '100 100 50 30', 'length, Tab, width'); await draw('50\n30\n', [140, 130], '100 100 50 30', 'length, Enter, width'); await draw('50 30 ', [140, 130], '100 100 50 30', 'length, Space, width');
  await draw('50\t30\n', [80, 70], '50 70 50 30', 'to the left and down when the pointer is there'); await draw('50\t30\n', [80, 130], '50 100 50 30', 'to the left and up'); await draw('@50,30\n', [140, 130], '100 100 50 30', 'relative coordinates as before'); await draw('150,130\n', [140, 160], '100 100 50 30', 'a typed point stays a point');
  await run(() => { WebCAD.S.rectFillet = 5; }); await draw('50\t30\n', [140, 130], '100 100 50 30', 'with round corners'); await run(() => { WebCAD.S.rectFillet = 0; });
  await keys('rec\n'); await click(100, 100); await move(140, 130); await keys('50\t'); const tip = await run(() => [...document.querySelectorAll('.dynbox')].map((e) => e.textContent)); check('the sizes are shown at the pointer: the length stays, the width follows', parseFloat(tip[0]) === 50 && Math.abs(parseFloat(tip[1]) - 30) < 1, tip); await click(170, 125); r = (await last()).split(' '); check('length typed, width clicked', +r[2] === 50 && Math.abs(r[3] - 25) < 0.6, r);
  await run(() => { WebCAD.doc.ucs = { ox: 0, oy: 0, ang: Math.PI / 6 }; }); await draw('50\t30\n', [140, 130], '85 100 58.3 51', 'in a turned coordinate system'); r = await run(() => { const q = WebCAD.doc.entities.at(-1).pts; return [Math.hypot(q[1].x - q[0].x, q[1].y - q[0].y), Math.hypot(q[2].x - q[1].x, q[2].y - q[1].y)]; }); check('its sides are 50 and 30', Math.abs(r[0] - 50) < 1e-6 && Math.abs(r[1] - 30) < 1e-6, r);
  await b.close(); console.log(fails ? `\n${fails} check(s) failed.` : '\nAll checks passed.'); process.exit(fails ? 1 : 0);
})();
