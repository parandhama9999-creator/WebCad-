// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* DVIEW, MVSETUP, DYNBLOCK, TOOLPALETTES, WORKSPACE.
 * Run with: node webcad/tests/browser/lt-commands2.test.js */
'use strict';
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const ROOT = path.join(__dirname, '..', '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm' };
let fails = 0; const check = (n, ok, x = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (x ? '  ' + x : '')); if (!ok) fails++; };
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });
  const page = await b.newPage({ viewport: { width: 1400, height: 900 } });
  const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  await page.route('http://webcad.test/**', (r) => { const p = path.join(ROOT, decodeURIComponent(new URL(r.request().url()).pathname)); fs.existsSync(p) ? r.fulfill({ contentType: MIME[path.extname(p)] || 'text/plain', body: fs.readFileSync(p) }) : r.fulfill({ status: 404, body: '' }); });
  await page.goto('http://webcad.test/index.html'); await page.waitForTimeout(2500);
  const run = async (c) => { await page.evaluate((c) => WebCAD.submit(c), c); await page.waitForTimeout(200); };
  const hist = () => page.evaluate(() => document.querySelector('#cmdHistory').textContent);
  await run('LINE'); await run('0,0'); await run('200,100'); await run('');

  // TOOLPALETTES
  await run('TOOLPALETTES');
  check('TOOLPALETTES shows the palette with tools', await page.evaluate(() => !document.querySelector('#palTools').hidden && document.querySelectorAll('#tpList button').length >= 10));
  await page.click('#tpList button[data-c="CIRCLE"]'); await page.waitForTimeout(200);
  check('clicking a tool starts that command', await page.evaluate(() => /CIRCLE/.test(document.querySelector('#cmdHistory').textContent.split('Command:').pop())));
  await page.keyboard.press('Escape');
  await run('TOOLPALETTES');
  check('TOOLPALETTES again hides it', await page.evaluate(() => document.querySelector('#palTools').hidden));

  // WORKSPACE
  await run('WORKSPACE'); await run('3D modeling');
  check('WORKSPACE switches to 3D Modeling', (await page.evaluate(() => WebCAD.S.workspace)) === '3d');
  await run('WORKSPACE'); await run('Drafting');
  check('WORKSPACE switches back to Drafting', (await page.evaluate(() => WebCAD.S.workspace)) === '2d');

  // DVIEW
  await run('DVIEW'); await run('CA'); await run('30'); await run('-60');
  const d = await page.evaluate(() => View3D.state.dir);
  const A = 30 * Math.PI / 180, B = -60 * Math.PI / 180, e = [Math.cos(A) * Math.cos(B), Math.cos(A) * Math.sin(B), Math.sin(A)];
  check('DVIEW camera angles set the viewing direction', d.every((v, i) => Math.abs(v - e[i]) < 0.02), JSON.stringify(d));
  await run('X'); await page.keyboard.press('Escape');

  // DYNBLOCK is the dynamic-block properties command
  await run('DYNBLOCK');
  check('DYNBLOCK is a known command', !/unknown command/i.test(await hist()));
  await page.keyboard.press('Escape');

  // MVSETUP in a layout
  await page.evaluate(() => WebCAD.submit('MODEL'));
  await page.click('.ltab[data-li="0"]'); await page.waitForTimeout(500);
  await run('MVSETUP'); await run('A4'); await run('Landscape'); await run('2'); await run('Yes');
  const m = await page.evaluate(() => { const L = WebCAD.doc.layouts[0]; const vps = L.ents.filter((x) => x.type === 'vport'); return { paper: L.paper, orient: L.orient, n: vps.length, k: vps[0] && vps[0].k, border: L.ents.some((x) => x.type === 'pline') }; });
  check('MVSETUP sets paper, orientation, one viewport at 1:2 and a border', m.paper === 'ISO A4' && m.orient === 'landscape' && m.n === 1 && Math.abs(m.k - 0.5) < 1e-9 && m.border, JSON.stringify(m));
  check('no page errors', errs.length === 0, errs.join('|'));
  await b.close(); process.exit(fails ? 1 : 0);
})();
