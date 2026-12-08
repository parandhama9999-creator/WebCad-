// Copyright (C) 2026 Parandhama. All Rights Reserved. Commercial software — see LICENSE.
/* Parametric 3D (feature history) browser test: BOX / CYLINDER / SUBTRACT / FILLETEDGE /
 * UNION / CHAMFEREDGE / EXTRUDE / REVOLVE record their recipe; -FEATURES and the FEATURES
 * dialog change values and rebuild (one undo step). Run with: node webcad/tests/browser/features.test.js */
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const ROOT = path.join(__dirname, '..', '..');
const SHOT = require('os').tmpdir() + '/';
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm' };
let fails = 0; const check = (n, ok, x = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (x ? '  ' + x : '')); if (!ok) fails++; };
(async () => {
  const b = await chromium.launch(); const page = await b.newPage({ viewport: { width: 1400, height: 900 } });
  page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
  page.on('console', (m) => { if (m.type() === 'error') console.log('CONSOLE', m.text().slice(0, 300)); });
  await page.route('http://webcad.test/**', (r) => { const p = path.join(ROOT, decodeURIComponent(new URL(r.request().url()).pathname)); fs.existsSync(p) ? r.fulfill({ contentType: MIME[path.extname(p)] || 'application/octet-stream', body: fs.readFileSync(p) }) : r.fulfill({ status: 404, body: '' }); });
  await page.goto('http://webcad.test/index.html'); await page.waitForFunction(() => window.Kernel && Kernel.ok(), null, { timeout: 60000 });
  const run = (...t) => page.evaluate((t) => { for (const x of t) window.WebCAD.submit(x); }, t);
  const last = (n = 1) => page.evaluate((n) => [...document.querySelectorAll('#cmdHistory div')].slice(-n).map((d) => d.textContent).join(' | '), n);
  const solids = () => page.evaluate(() => window.WebCAD.doc.entities.filter((e) => e.type === 'solid').map((e) => ({ id: e.id, vol: Kernel.massProps(Kernel.shapeOf(e)).volume, op: e.feat && e.feat.op, valid: Features.valid(e) })));
  const pick = (ids) => page.evaluate((ids) => window.WebCAD._int.step(ids), ids);
  const waitIdle = () => page.waitForFunction(() => !window.WebCAD.busy, null, { timeout: 30000 });

  await run('BOX', '0,0', '40,30', '20'); await waitIdle();
  let s = await solids();
  check('BOX records a box feature', s.length === 1 && s[0].op === 'box' && s[0].valid && Math.abs(s[0].vol - 24000) < 1e-6, JSON.stringify(s));
  const boxId = s[0].id;
  await run('CYLINDER', '20,15', '5', '30'); await waitIdle();
  s = await solids(); const cylId = s.find((x) => x.id !== boxId).id;
  check('CYLINDER records a cylinder feature', s.find((x) => x.id === cylId).op === 'cylinder');
  await run('SUBTRACT'); await pick([boxId]); await pick([cylId]);
  await page.waitForFunction(() => window.WebCAD.doc.entities.filter((e) => e.type === 'solid').length === 1, null, { timeout: 30000 });
  s = await solids();
  const holeVol = 24000 - Math.PI * 25 * 20;
  check('SUBTRACT records the boolean with both inputs', s.length === 1 && s[0].op === 'subtract' && s[0].valid && Math.abs(s[0].vol - holeVol) < 0.01, JSON.stringify(s));
  // fillet the top front edge (y=0, z=20) with r=3, typed point in plan picks the nearest edge
  await page.evaluate(() => View3D.setView('SE Isometric', { fit: true })); await page.waitForTimeout(400);
  await run('FILLETEDGE', 'R', '3', '20,0,20', '', ''); await waitIdle();
  s = await solids();
  const filVol = holeVol - (4 - Math.PI) * 9 * 40 / 4 * 1;   // (1 - pi/4) r^2 * L
  check('FILLETEDGE records the fillet on top of the subtract', s[0].op === 'fillet' && s[0].valid && Math.abs(s[0].vol - (holeVol - (1 - Math.PI / 4) * 9 * 40)) < 0.05, JSON.stringify(s) + ' ' + await last(2));
  const tree = await page.evaluate(() => Features.flatten(window.WebCAD.doc.entities.find((e) => e.type === 'solid').feat).map((r) => '  '.repeat(r.depth) + Features.describe(r.node)));
  console.log(tree.join('\n'));
  check('history tree: fillet > subtract > box, cylinder', tree.length === 4 && /^Fillet/.test(tree[0]) && /Subtract/.test(tree[1]) && /Box/.test(tree[2]) && /Cylinder/.test(tree[3]));
  const fid = s[0].id;
  // ---- -FEATURES: box length 40 -> 60 (fillet follows the stretched edge), hole radius 5 -> 8 ----
  await run('-FEATURES'); await pick([fid]);
  await run('3', 'Length', '60'); await page.waitForTimeout(300);
  s = await solids();
  const v60 = 60 * 30 * 20 - Math.PI * 25 * 20 - (1 - Math.PI / 4) * 9 * 60;
  check('box length 40 -> 60 rebuilds, fillet now runs the full 60 length', Math.abs(s[0].vol - v60) < 0.05 && s[0].valid, `${s[0].vol} vs ${v60} ${await last(2)}`);
  await run('4', 'Radius', '8'); await page.waitForTimeout(300);
  s = await solids();
  const v8 = 60 * 30 * 20 - Math.PI * 64 * 20 - (1 - Math.PI / 4) * 9 * 60;
  check('hole radius 5 -> 8', Math.abs(s[0].vol - v8) < 0.05, `${s[0].vol} vs ${v8}`);
  await run('1', 'Radius', '1'); await page.waitForTimeout(300);
  s = await solids();
  const v1 = 60 * 30 * 20 - Math.PI * 64 * 20 - (1 - Math.PI / 4) * 1 * 60;
  check('fillet radius 3 -> 1', Math.abs(s[0].vol - v1) < 0.05, `${s[0].vol} vs ${v1}`);
  await run('4', 'Off'); await page.waitForTimeout(300);
  s = await solids();
  check('switching the cylinder off removes the hole', Math.abs(s[0].vol - (60 * 30 * 20 - (1 - Math.PI / 4) * 60)) < 0.05, String(s[0].vol));
  await run('1', 'Radius', '500'); await page.waitForTimeout(300);
  check('an impossible fillet radius is refused and the solid is kept', /Cannot rebuild/.test(await last(2)) && Math.abs((await solids())[0].vol - (60 * 30 * 20 - (1 - Math.PI / 4) * 60)) < 0.05, await last(2));
  await run(''); await waitIdle();
  await run('U'); await page.waitForTimeout(400);
  s = await solids();
  check('U undoes only the last -FEATURES edit (hole back)', Math.abs(s[0].vol - v1) < 0.05, `${s[0].vol} vs ${v1}`);
  await run('U'); await run('U'); await run('U'); await page.waitForTimeout(400);
  s = await solids();
  check('three more U: back to before -FEATURES, one edit at a time', Math.abs(s[0].vol - (holeVol - (1 - Math.PI / 4) * 9 * 40)) < 0.05, String(s[0].vol));
  // ---- moved solid keeps its history; rebuild keeps the move ----
  await run('MOVE'); await pick([fid]); await run('0,0', '100,0'); await waitIdle();
  s = await solids();
  check('MOVE keeps the history valid', s[0].valid);
  await run('-FEATURES'); await pick([fid]); await run('3', 'Height', '30', ''); await waitIdle();
  const bb = await page.evaluate(() => { const e = window.WebCAD.doc.entities.find((q) => q.type === 'solid'); return Kernel.shapeOf(e).boundingBox.bounds; });
  check('rebuild after MOVE keeps the position (x from 100) and the new height 30', Math.abs(bb[0][0] - 100) < 1e-6 && Math.abs(bb[1][2] - 30) < 1e-6, JSON.stringify(bb));
  // ---- the dialog ----
  await run('FEATURES'); await pick([fid]); await page.waitForSelector('.feat-box', { timeout: 5000 });
  const rows = await page.$$eval('.feat-row', (r) => r.length);
  check('FEATURES dialog lists 4 features', rows === 4, String(rows));
  await page.evaluate(() => View3D.setView('SE Isometric', { fit: true }));
  const inp = page.locator('.feat-row').nth(2).locator('input[data-k="W"]');
  await inp.fill('45'); await inp.dispatchEvent('change');
  await page.screenshot({ path: SHOT + 'features_dialog.png' });
  await page.click('.feat-box .btn.primary'); await page.waitForTimeout(500);
  const bb2 = await page.evaluate(() => { const e = window.WebCAD.doc.entities.find((q) => q.type === 'solid'); return Kernel.shapeOf(e).boundingBox.bounds; });
  check('dialog: width 30 -> 45 rebuilds', Math.abs(bb2[1][1] - 45) < 1e-6 && !(await page.$('.feat-box')), JSON.stringify(bb2));
  await page.screenshot({ path: SHOT + 'features_after.png' });
  // ---- an edit without history invalidates the recipe ----
  await page.evaluate(() => { const d = window.WebCAD.doc, e = d.entities.find((q) => q.type === 'solid'); e.brep = Kernel.shapeOf({ ...e, m: null }).translate([0, 0, 1]).serialize(); });
  s = await solids();
  check('a solid changed outside the history is detected', !s[0].valid);
  await run('FEATURES'); await pick([fid]); await page.waitForTimeout(200);
  check('FEATURES explains that the history no longer applies', /no longer applies/.test(await last(3)) && !(await page.$('.feat-box')), await last(3));
  await page.keyboard.press('Escape');
  // ---- saved drawing keeps the history ----
  const j = await page.evaluate(() => JSON.parse(window.WebCAD.json()).entities.filter((e) => e.type === 'solid').map((e) => !!e.feat));
  check('drawing file keeps the recipe', j.every(Boolean), JSON.stringify(j));
  // ---- UNION, CHAMFER, EXTRUDE, REVOLVE ----
  await run('ERASE', 'ALL', ''); await waitIdle();
  await page.evaluate(() => View3D.setView('Top', { fit: false }));
  await run('BOX', '0,0', '10,10', '10'); await waitIdle();
  await run('BOX', '10,0', '20,10', '5'); await waitIdle();
  let ids = (await solids()).map((x) => x.id);
  await run('UNION'); await pick(ids);
  await page.waitForFunction(() => window.WebCAD.doc.entities.filter((e) => e.type === 'solid').length === 1, null, { timeout: 30000 });
  s = await solids();
  check('UNION records both boxes', s[0].op === 'union' && Math.abs(s[0].vol - 1500) < 1e-6, JSON.stringify(s));
  await page.evaluate(() => View3D.setView('SE Isometric', { fit: true }));
  await run('CHAMFEREDGE', 'D', '1', '1', '0,5,10', '', ''); await waitIdle();
  s = await solids();
  check('CHAMFEREDGE records the chamfer', s[0].op === 'chamfer' && Math.abs(s[0].vol - 1495) < 0.01, JSON.stringify(s) + ' ' + await last(2));
  await run('-FEATURES'); await pick([s[0].id]); await run('4', 'Height', '8', ''); await waitIdle();
  s = await solids();
  check('second box of the union 5 -> 8 high, chamfer kept', Math.abs(s[0].vol - (1000 + 800 - 5)) < 0.01, String(s[0].vol));
  await run('-FEATURES'); await pick([s[0].id]); await run('1', 'Distance1', '2', '1', 'Distance2', '2', ''); await waitIdle();
  s = await solids();
  check('chamfer distances 1 -> 2', Math.abs(s[0].vol - (1800 - 2 * 2 / 2 * 10)) < 0.01, String(s[0].vol));
  await run('ERASE', 'ALL', ''); await waitIdle();
  const lastId = () => page.evaluate(() => { const e = window.WebCAD.doc.entities; return e[e.length - 1].id; });
  await run('CIRCLE', '0,0', '5'); await run('EXTRUDE'); await pick([await lastId()]); await run('12'); await waitIdle();
  s = await solids();
  check('EXTRUDE records the profile and height', s.length === 1 && s[0].op === 'extrude' && Math.abs(s[0].vol - Math.PI * 25 * 12) < 0.01, JSON.stringify(s));
  await run('-FEATURES'); await pick([s[0].id]); await run('1', 'Height', '20', ''); await waitIdle();
  s = await solids();
  check('extrusion height 12 -> 20', Math.abs(s[0].vol - Math.PI * 25 * 20) < 0.01, String(s[0].vol));
  await run('ERASE', 'ALL', ''); await waitIdle();
  await run('RECTANG', '10,0', '14,6'); await run('REVOLVE'); await pick([await lastId()]); await run('Y', '180'); await waitIdle();
  s = await solids();
  const rv = (deg) => (Math.PI * (14 * 14 - 10 * 10) * 6) * deg / 360;
  check('REVOLVE records the angle', s.length === 1 && s[0].op === 'revolve' && Math.abs(s[0].vol - rv(180)) < 0.05, JSON.stringify(s) + ' ' + await last(2));
  await run('-FEATURES'); await pick([s[0].id]); await run('1', 'Angle', '90', ''); await waitIdle();
  s = await solids();
  check('revolve angle 180 -> 90', Math.abs(s[0].vol - rv(90)) < 0.05, String(s[0].vol));
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
  await b.close(); process.exit(fails ? 1 : 0);
})();
