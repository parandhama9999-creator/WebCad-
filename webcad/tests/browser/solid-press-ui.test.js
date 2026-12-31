// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Forming Studio in the real app: a plain billet and drawn solids pressed with the 3D calculation, in the worker, with the result in the 3D view.
 * Run with: node webcad/tests/browser/solid-press-ui.test.js */
'use strict';
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const ROOT = path.join(__dirname, '..', '..'), MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm' };
let fails = 0; const ok = (n, c, d = '') => { console.log(`${c ? 'PASS' : 'FAIL'} ${n}${d ? `  (${d})` : ''}`); if (!c) fails++; };
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] }), page = await b.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: process.env.SHOT ? 2 : 1 }), errs = []; page.on('pageerror', (e) => errs.push(e.message));
  await page.route('http://webcad.test/**', (r) => { const p = path.join(ROOT, decodeURIComponent(new URL(r.request().url()).pathname)); return fs.existsSync(p) ? r.fulfill({ contentType: MIME[path.extname(p)] || 'application/octet-stream', body: fs.readFileSync(p) }) : r.fulfill({ status: 404, body: '' }); });
  await page.goto('http://webcad.test/index.html'); await page.waitForFunction(() => window.WebCAD && window.FormingStudio && typeof Commands !== 'undefined' && !!Commands.defs.FORMINGSTUDIO, null, { timeout: 60000 });
  const go = async (t) => { await page.click(`#fsNav button:has-text("${t}")`); await page.waitForTimeout(120); }, text = (s) => page.locator(s).innerText(), set = async (s, v) => { await page.fill(s, String(v)); await page.dispatchEvent(s, 'change'); }, done = async () => { await page.waitForSelector('#fsPressRun', { timeout: 150000 }); };
  /* a punch over one half of a round bar, on a plate, drawn */
  await page.evaluate(() => { for (const t of ['CYLINDER', '0,0,0', '5', '12', 'BOX', '-1,-12,13', '14,12', '6', 'BOX', '-14,-14,-8', '14,14', '6']) WebCAD.submit(t); }); await page.waitForTimeout(300);
  ok('three solids are drawn', await page.evaluate(() => WebCAD.doc.entities.filter((e) => e.type === 'solid').length) === 3);
  await page.evaluate(() => WebCAD.submit('FORMINGSTUDIO')); await page.waitForSelector('#formingModal'); await go('3D Preview'); await page.click('#fsPressRun'); await page.waitForTimeout(150);
  ok('without roles it says what is missing', /no solid has the role "Workpiece \/ Billet"/.test(await text('#fsPressErr')));
  ok('the formulas are named as formulas', /Estimates by formula.*No element calculation, not compared with a press/.test(await text('#fsMain')) && !/Residual/.test(await text('#fsMain')));
  await go('Dies'); await page.click('#fsMain button:has-text("Import 3D Solids")'); await page.waitForTimeout(200); if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}-dies.png` }); const roles = await page.evaluate(() => [...document.querySelectorAll('#fsMain select')].map((q) => q.value));
  ok('solids are found without the 3D view, roles by height', roles.join() === 'Workpiece / Billet,Upper Punch,Lower Die Insert', roles.join()); await go('3D Preview');
  await set('#fsPressStroke', 0.6); await page.click('#fsPressRun'); await page.waitForSelector('#fsPressStop'); const alive = await page.evaluate(async () => { const t = performance.now(); await new Promise((r) => setTimeout(r, 50)); return performance.now() - t; }); await done();
  ok('the window stays quick while it is pressed', alive < 1000, `${alive.toFixed(0)} ms`); const out = (await page.locator('#fsPressOut').count()) ? await text('#fsPressOut') : await text('#fsPressErr'); ok('drawn solids pressed to the end', /Pressed to the end · drawn tools, stroke 0\.60 mm/.test(out), out.replace(/\n/g, ' | '));
  const kn = +(out.match(/Load: ([\d.]+)/) || [])[1]; ok('the load is that of a punch over a part of the bar', kn > 8 && kn < 30, `${kn} kN`); ok('spring back and stress that stays are told', /height \+0\.0\d+ mm.*stays up to \d+ MPa/.test(out));
  ok('the load curve is drawn', await page.evaluate(() => { const c = document.querySelector('#fsPressCv'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] === 42 && d[i + 1] === 120 && d[i + 2] === 214) n++; return n; }) > 50);
  if (process.env.SHOT) await page.locator('#fsPress').screenshot({ path: `${process.env.SHOT}-card.png` });
  await page.selectOption('#fsPressField', 'stays'); await page.click('#fsPressShow'); await page.waitForFunction(() => View3D.hasFeaMesh && View3D.hasFeaMesh(), null, { timeout: 20000 }); ok('the result stands in the 3D view', true);
  if (process.env.SHOT) { await page.waitForTimeout(600); await page.evaluate(() => { document.querySelector('#formingModal').style.visibility = 'hidden'; }); await page.waitForTimeout(300); await page.screenshot({ path: `${process.env.SHOT}-3d.png` }); await page.evaluate(() => { document.querySelector('#formingModal').style.visibility = ''; }); }
  /* a plain billet, stopped on the way and then pressed */
  await page.selectOption('#fsPressSrc', 'block'); await set('#fsPressX', 9); await set('#fsPressY', 8); await set('#fsPressZ', 10); await set('#fsPressStroke', 3); await page.click('#fsPressRun'); await page.waitForSelector('#fsPressStop'); await page.click('#fsPressStop'); await done(); ok('Stop ends it', /stopped by you/.test(await text('#fsPressErr')));
  /* stopped while the calculation is still being loaded: the error that comes from that later must not take the place of the answer */
  let slow = true; await page.route('**/elastic-solver.js', async (r) => { if (slow) await new Promise((q) => setTimeout(q, 600)); await r.fallback().catch(() => {}); }); await page.click('#fsPressRun'); await page.waitForSelector('#fsPressStop'); await page.click('#fsPressStop'); await done(); await page.waitForTimeout(900); slow = false; const late = await text('#fsPressErr'); ok('stopped while it is still loading: the answer stays', /stopped by you/.test(late), late);
  await set('#fsPressStroke', 0.4); await page.click('#fsPressRun'); await page.waitForSelector('#fsPressStop'); await done(); const o2 = await text('#fsPressOut'); ok('block between flat plates', /Pressed to the end · flat plates/.test(o2) && /× 9\.60 mm/.test(o2), o2.replace(/\n/g, ' | '));
  ok('no error in the page', !errs.length, errs.join(' | ')); await b.close(); console.log(fails ? `${fails} FAILED` : 'solid-press-ui: all passed'); process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('FAIL', e.stack); process.exit(1); });
