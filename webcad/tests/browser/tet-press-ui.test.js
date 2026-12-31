// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Forming Studio in the real app: a drawn ring, which the bricks refuse, pressed with Tet 3D in the worker, with the result in the 3D view.
 * Run with: node webcad/tests/browser/tet-press-ui.test.js */
'use strict';
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const ROOT = path.join(__dirname, '..', '..'), MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm' };
let fails = 0; const ok = (n, c, d = '') => { console.log(`${c ? 'PASS' : 'FAIL'} ${n}${d ? `  (${d})` : ''}`); if (!c) fails++; };
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] }), page = await b.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: process.env.SHOT ? 2 : 1 }), errs = []; page.on('pageerror', (e) => errs.push(e.message));
  await page.route('http://webcad.test/**', (r) => { const p = path.join(ROOT, decodeURIComponent(new URL(r.request().url()).pathname)); return fs.existsSync(p) ? r.fulfill({ contentType: MIME[path.extname(p)] || 'application/octet-stream', body: fs.readFileSync(p) }) : r.fulfill({ status: 404, body: '' }); });
  await page.goto('http://webcad.test/index.html'); await page.waitForFunction(() => window.WebCAD && window.FormingStudio && typeof Commands !== 'undefined' && !!Commands.defs.FORMINGSTUDIO, null, { timeout: 60000 });
  const go = async (t) => { await page.click(`#fsNav button:has-text("${t}")`); await page.waitForTimeout(120); }, text = (s) => page.locator(s).innerText(), set = async (s, v) => { await page.fill(s, String(v)); await page.dispatchEvent(s, 'change'); }, done = async () => { await page.waitForSelector('#fsPressRun', { timeout: 240000 }); };
  await page.evaluate(() => { for (const t of ['CYLINDER', '0,0,0', '7', '8', 'CYLINDER', '0,0,-1', '3', '10']) WebCAD.submit(t); }); await page.waitForTimeout(300);
  await page.evaluate(() => { window.__s = WebCAD.doc.entities.filter((e) => e.type === 'solid').map((e) => e.id); WebCAD.submit('SUBTRACT'); WebCAD._int.step([window.__s[0]]); }); await page.waitForTimeout(100); await page.evaluate(() => WebCAD._int.step([window.__s[1]])); await page.waitForFunction(() => WebCAD.doc.entities.filter((e) => e.type === 'solid').length === 1, null, { timeout: 20000 });
  await page.evaluate(() => WebCAD.submit('FORMINGSTUDIO')); await page.waitForSelector('#formingModal'); await go('Dies'); await page.click('#fsMain button:has-text("Import 3D Solids")'); await page.waitForTimeout(200);
  await page.evaluate(() => { const s = [...document.querySelectorAll('#fsMain select')].find((q) => [...q.options].some((o) => o.value === 'Workpiece / Billet')); s.value = 'Workpiece / Billet'; s.dispatchEvent(new Event('change')); }); await go('3D Preview');
  ok('the choice: bricks or Tet 3D', (await page.locator('#fsPressSize option').allInnerTexts()).filter((t) => /^Tet 3D/.test(t)).length === 2); ok('no word of meshes in the card', !/mesh/i.test(await text('#fsPress')));
  await set('#fsPressStroke', 0.8); await page.click('#fsPressRun'); await page.waitForSelector('#fsPressStop'); await done(); const no = await text('#fsPressErr'); ok('the bricks refuse the ring and name Tet 3D', /hole.*Tet 3D/s.test(no), no);
  await page.selectOption('#fsPressSize', 'tet'); await page.click('#fsPressRun'); await page.waitForSelector('#fsPressStop'); await done(); const out = (await page.locator('#fsPressOut').count()) ? await text('#fsPressOut') : await text('#fsPressErr'); ok('Tet 3D presses the ring to the end', /Pressed to the end · flat plates, stroke 0\.80 mm · \d+ tetrahedra/.test(out), out.replace(/\n/g, ' | '));
  const kn = +(out.match(/Load: ([\d.]+)/) || [])[1]; ok('with a load as by hand (flow stress x area, a little friction)', kn > 45 && kn < 75, `${kn} kN`);
  await page.click('#fsPressShow'); await page.waitForFunction(() => View3D.hasFeaMesh && View3D.hasFeaMesh(), null, { timeout: 20000 }); ok('the result stands in the 3D view', true);
  if (process.env.SHOT) { await page.locator('#fsPress').screenshot({ path: `${process.env.SHOT}-card.png` }); await page.evaluate(() => { document.querySelector('#formingModal').style.visibility = 'hidden'; }); await page.waitForTimeout(600); await page.screenshot({ path: `${process.env.SHOT}-3d.png` }); }
  ok('no error in the page', !errs.length, errs.join(' | ')); await b.close(); console.log(fails ? `${fails} FAILED` : 'tet-press-ui: all passed'); process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('FAIL', e.stack); process.exit(1); });
