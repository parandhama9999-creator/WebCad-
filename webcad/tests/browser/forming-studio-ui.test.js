// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Forming Studio in the real app, with a stand-in for the solver of the desktop app: what is handed to the solver, what is shown, what is switched off.
 * Run with: node webcad/tests/browser/forming-studio-ui.test.js */
'use strict';
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const ROOT = path.join(__dirname, '..', '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm' };
let fails = 0; const eq = (n, a, b) => { const ok = JSON.stringify(a) === JSON.stringify(b); console.log((ok ? 'PASS ' : 'FAIL ') + n + (ok ? '' : `  ${JSON.stringify(a)} instead of ${JSON.stringify(b)}`)); if (!ok) fails++; };
(async () => {
  const b = await chromium.launch(), page = await b.newPage({ viewport: { width: 1280, height: 800 } }), errs = []; page.on('pageerror', (e) => errs.push(e.message));
  await page.route('http://webcad.test/**', (r) => { const p = path.join(ROOT, decodeURIComponent(new URL(r.request().url()).pathname)); fs.existsSync(p) ? r.fulfill({ contentType: MIME[path.extname(p)] || 'application/octet-stream', body: fs.readFileSync(p) }) : r.fulfill({ status: 404 }); });
  await page.goto('http://webcad.test/index.html'); await page.waitForFunction(() => window.WebCAD && window.FormingStudio && typeof Commands !== 'undefined' && !!Commands.defs.FORMINGSTUDIO, null, { timeout: 60000 });
  await page.evaluate(() => {
    const tool = { found: true, path: '/x', version: '2.21' }; window.sent = []; window.peak = 100; window.until = 1;
    window.WebCADDesktop = Object.assign(window.WebCADDesktop || {}, { feaDetect: async () => ({ ccx: tool, gmsh: tool, ready_axisym: true, ready_3d: true, threads: 2 }),
      feaRunCcx: async (id, inp) => { window.sent.push(inp); const n = (inp.match(/NSET=NALL\n([\s\S]*?)\n\*/)[1]).split('\n').map((l) => l.split(',').map(Number)); return { nodes: n.map(([i, x, y]) => ({ id: i, x, y, z: 0, ux: 0, uy: 0, uz: 0, mises: 1, peeq: 0.1 })), max_mises: 500, max_peeq: 1, max_disp: 2, forces: [{ time: window.until, force_kn: window.peak }], last_time: 1, elapsed_ms: 10, log_tail: '', surface: null }; } });
    WebCAD.submit('FORMINGSTUDIO');
  });
  await page.waitForSelector('#formingModal');
  const text = () => page.evaluate(() => document.querySelector('#fsMain').innerText), go = async (t) => { await page.click(`#fsNav button:has-text("${t}")`); await page.waitForTimeout(120); };
  const pick = async (t) => { await go('Start'); await page.click(`#fsMain .fs-card:has-text("${t}")`); await page.waitForTimeout(80); }, stage = async (i) => { await page.selectOption('#fsFeaStage', String(i)); await page.waitForTimeout(80); }, off = (t) => page.isDisabled(`#fsMain button:has-text("${t}")`), sent = () => page.evaluate(() => window.sent.pop().split('\n')[1].match(/(d0|l0|red|mu|strain)=[\d.]+/g).map((t) => +t.split('=')[1]));

  await pick('2-Blow'); await go('3D Preview'); await page.waitForFunction(() => /2\.21/.test(document.querySelector('#fsMain').innerText));
  await stage(0); await page.click('#fsMain button:has-text("Run 2D FEA")'); await page.waitForTimeout(200); eq('stage 1 goes to the solver: d, l, reduction, friction, earlier strain', await sent(), [10, 36, 38, 0.1, 0]);
  eq('solver and formula stand side by side', (await text()).match(/Stage 1: solver .*/)[0], 'Stage 1: solver 100.0 kN, formula 66.6 kN');
  await stage(1); eq('the old result is marked when another stage is shown', /Stage 1: solver .* run it again/.test(await text()), true);
  await page.evaluate(() => { window.until = 0.6; }); await page.click('#fsMain button:has-text("Run 2D FEA")'); await page.waitForTimeout(200); eq('stage 2 starts with the size and strain of stage 1', await sent(), [12.7, 22.32, 58, 0.08, 0.478]);
  eq('a solver that stopped early is told', /stopped at 60% of the stroke/.test(await text()), true);
  await page.evaluate(() => { window.until = 1; window.peak = 36.13; }); await page.click('#fsMain button:has-text("Run Self-Test")'); await page.waitForTimeout(200); eq('self-test passes with the right force', /Self-test PASSED/.test(await text()), true);
  await page.evaluate(() => { window.peak = 0.2; }); await page.click('#fsMain button:has-text("Run Self-Test")'); await page.waitForTimeout(200); eq('self-test fails with a wrong force', /Self-test FAILED/.test(await text()), true);
  eq('3D solving is off, and the page says so', [await off('Run 3D FEA'), await off('Export 3D .inp'), /3D FEA is switched off/.test(await text())], [true, true, true]);

  /* springback: two steps, height after unloading */
  await pick('2-Blow'); await go('3D Preview'); await stage(0); await page.evaluate(() => { window.peak = 66; const D = window.WebCADDesktop, run = D.feaRunCcx; D.feaRunCcx = async (...a) => ({ ...(await run(...a)), last_time: 2 }); });
  await page.click('#fsMain button:has-text("Run Springback")'); await page.waitForTimeout(200); eq('springback takes the dies away and tells the height', [await page.evaluate(() => (window.sent.pop().match(/\*MODEL CHANGE/g) || []).length), /height in the dies 22\.320 mm, after springback 36\.000 mm/.test(await text())], [2, true]);
  await page.selectOption('#fsMain select:has(option[value=temp])', 'temp'); await page.waitForTimeout(60); eq('no button for a file that cannot be solved', await page.locator('#fsMain button:has-text("Thermo")').count(), 0);

  /* the material that is clicked is the one that is calculated */
  await pick('Cold Heading (1'); const loadOf = async (name) => { await go('Billet'); await page.click(`#fsMain tbody tr:has-text("${name}")`); await go('Report'); return +(await text()).match(/([\d.]+) kN/)[1]; };
  const L = {}; for (const m of ['1018', '316L', '1100-O', '4140']) L[m] = await loadOf(m); eq('every material has its own load', [L['1018'], new Set(Object.values(L)).size, L['1100-O'] < 40, L['316L'] > 180], [107.6, 4, true, true]);
  eq('report: not confirmed', /not confirmed by a published source/.test(await text()), true); await loadOf('Stainless 304'); eq('report: confirmed material has no such note', /not confirmed/.test(await text()), false);
  await go('Billet'); eq('die steel is not offered for the billet', /H13|Carbide/.test(await text()), false); await page.click('input[placeholder="Search alloy..."]'); await page.keyboard.type('316'); eq('the search box keeps the cursor', [await page.inputValue('input[placeholder="Search alloy..."]'), await page.locator('#fsMain tbody tr').count()], ['316', 1]); await page.fill('input[placeholder="Search alloy..."]', '');
  if (process.env.SHOT) await page.locator('#formingModal').screenshot({ path: process.env.SHOT });

  await pick('Forward Extrusion'); await go('3D Preview'); await stage(0); eq('extrusion is not sent to a model that cannot extrude', [await off('Run 2D FEA'), /cannot extrude/.test(await text())], [true, true]);
  await go('Report'); eq('report: the part with head and shank', /Ø16\.0×34\.0 → Ø16\.0×17\.0 \+ Ø12\.0×30\.2 mm/.test(await text()), true);
  const [d] = await Promise.all([page.waitForEvent('download', { timeout: 8000 }), page.click('#fsMain button:has-text("Export CSV")')]); eq('the CSV arrives', [d.suggestedFilename(), /Peak Die Pressure/.test(fs.readFileSync(await d.path(), 'utf8'))], ['cadora-forming-report.csv', true]);
  await go('Press'); await page.click('.fs-tab:has-text("Stage 1")'); await page.fill('#fsPush', '100'); await page.press('#fsPush', 'Tab'); await page.waitForTimeout(100); eq('length pushed through', /Ø16\.0×34\.0 → Ø12\.0×60\.4 mm/.test(await text()), true);
  await page.click('.fs-tab:has-text("Stage 2")'); eq('the extruded bar is too long for one blow', /RISK/.test(await text()), true);
  await pick('2-Blow'); await go('Press'); await page.click('.fs-tab:has-text("Stage 2")'); const kn = async () => +(await text()).match(/Peak ([\d.]+) kN/)[1], hard = await kn(); await page.check('#fsAnneal'); await page.waitForTimeout(100); eq('annealing lowers the load', [hard, await kn() < hard], [213.1, true]);
  await pick('2-Blow'); await go('Billet'); await page.evaluate(() => { const i = document.querySelectorAll('#fsMain input[type=number]')[1]; i.value = '100'; i.dispatchEvent(new Event('change')); }); await go('Report'); eq('too long for two blows: RISK', /buckling risk/.test(await text()), true);
  for (const t of ['Cold Heading (1', 'Forward Extrusion']) { await pick(t); await go('2D Forming'); await page.waitForTimeout(150); eq(`2D view draws: ${t}`, await page.evaluate(() => { const c = document.querySelector('#fsCanvas2d'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; const s = new Set(); for (let i = 0; i < d.length; i += 4) s.add(d[i] << 16 | d[i + 1] << 8 | d[i + 2]); return s.size > 40; }), true); }
  eq('assumed values are called assumed', /Rough guide, assumed values/.test(await text()), true);
  eq('no errors in the page', errs, []);
  await b.close(); console.log(fails ? `${fails} failed` : 'All passed'); process.exit(fails ? 1 : 0);
})();
