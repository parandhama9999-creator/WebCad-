// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Feature Manager, sketch mode and the Appearance panel, in a real browser:
 * sketch on the Front plane (typed points and the mouse), finish, extrude a rectangle with a circle inside it
 * (the circle becomes a hole), edit the height in the tree and watch the solid rebuild, switch the feature off,
 * apply a material, edit and discard sketches, undo.
 * Run with: node webcad/tests/browser/feature-manager.test.js */
'use strict';
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const ROOT = path.join(__dirname, '..', '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.json': 'application/json', '.svg': 'image/svg+xml' };
let fails = 0; const check = (n, ok, x = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (x ? '  ' + x : '')); if (!ok) fails++; };
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });
  const page = await b.newPage({ viewport: { width: 1400, height: 850 } });
  const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  await page.route('https://webcad.test/**', (r) => { const p = path.join(ROOT, decodeURIComponent(new URL(r.request().url()).pathname)); fs.existsSync(p) ? r.fulfill({ contentType: MIME[path.extname(p)] || 'application/octet-stream', body: fs.readFileSync(p) }) : r.fulfill({ status: 404, body: '' }); });
  await page.goto('https://webcad.test/index.html'); await page.waitForTimeout(3000);
  const S = async (t) => { await page.evaluate((x) => window.WebCAD.submit(x), t); await page.waitForTimeout(250); };
  const ev = (f, a) => page.evaluate(f, a);
  const doc = () => ev(() => { const d = window.WebCAD.doc; const so = d.entities.find((x) => x.type === 'solid'); return { types: d.entities.map((e) => e.type), sk: (d.sketches || []).map((s) => ({ n: s.name, k: s.ents.length })), solid: so ? { h: so.feat && so.feat.h, holes: so.feat && so.feat.holes && so.feat.holes.length, src: !!so.srcSketch, mat: so.material, off: so.feat && so.feat.off } : null }; });

  await S('FEATUREMGR');
  check('the Feature Manager opens', await ev(() => !document.getElementById('palFeat').hidden));
  check('it lists the three planes and the origin', (await page.locator('#palFeat .fm-row:has-text("Plane")').count()) === 3);

  await S('SKETCHMODE'); await S('Front'); await S('0');
  check('sketch mode starts and shows its toolbar', await ev(() => FeatureMgr.isActive() && !document.getElementById('sketchBar').hidden));
  await S('RECTANG'); await S('0,0'); await S('60,40'); await S('CIRCLE'); await S('30,20'); await S('8');
  let d = await doc();
  check('objects drawn in the sketch are on its plane', d.types.length === 2 && (await ev(() => window.WebCAD.doc.entities.every((e) => e.plane && Math.abs(e.plane.y.z - 1) < 1e-9))));
  await S('FINISHSKETCH');
  d = await doc();
  check('Finish Sketch keeps the sketch in the tree', d.sk.length === 1 && d.sk[0].n === 'Sketch1' && d.sk[0].k === 2 && (await page.locator('#palFeat .fm-row:has-text("Sketch1")').count()) >= 1);

  await ev(() => FeatureMgr.useSketch(window.WebCAD.doc.sketches[0], 'EXTRUDE')); await page.waitForTimeout(300); await S('25'); await page.waitForTimeout(1200);
  d = await doc();
  check('Extrude makes one exact solid; the inner circle is a hole', d.types.filter((t) => t === 'solid').length === 1 && d.solid.h === 25 && d.solid.holes === 1, JSON.stringify(d.solid));
  check('the solid remembers its sketch and the sketch survives (hidden)', d.solid.src && d.sk.length === 1 && d.sk[0].k === 2 && (await ev(() => window.WebCAD.doc.sketches[0].hidden === true)));
  const bbox = () => ev(() => { const e = window.WebCAD.doc.entities.find((x) => x.type === 'solid'); const m = e.m, v = e.mesh.v; let lo = Infinity, hi = -Infinity; for (let i = 0; i < v.length; i += 3) { const y = m[1] * v[i] + m[5] * v[i + 1] + m[9] * v[i + 2] + m[13]; lo = Math.min(lo, y); hi = Math.max(hi, y); } return [lo, hi]; });
  const b1 = await bbox();
  check('the solid stands on the Front plane and goes 25 deep (towards -Y)', Math.abs(b1[0] + 25) < 1e-3 && Math.abs(b1[1]) < 1e-3, JSON.stringify(b1));

  await page.click('#palFeat .fm-row:has-text("Extrusion:")'); await page.waitForTimeout(300);
  const inp = page.locator('#palFeat .fm-params input').first();
  await inp.fill('50'); await inp.press('Enter'); await page.waitForTimeout(1500);
  const b2 = await bbox();
  check('changing the height in the tree rebuilds the solid', (await doc()).solid.h === 50 && Math.abs(b2[0] + 50) < 1e-3, JSON.stringify(b2));
  await ev(() => window.WebCAD.submit('UNDO')); await page.waitForTimeout(500);
  check('the rebuild is one undo step', (await doc()).solid.h === 25);
  await page.waitForTimeout(1200);
  check('the undone height stays undone', (await doc()).solid.h === 25, String((await doc()).solid.h));

  await page.click('#palFeat .fm-tabs button[data-t=appearance]'); await page.waitForTimeout(200);
  await ev(() => { const e = window.WebCAD.doc.entities.find((x) => x.type === 'solid'); window.WebCAD.api.setSelection([e.id]); }); await page.waitForTimeout(600);
  await page.click('#palFeat .ap-sw[title=Brass]'); await page.waitForTimeout(500);
  check('a material swatch applies the material to the selected solid', (await doc()).solid.mat === 'Brass');
  await ev(() => { const i = document.querySelector('#palFeat .ap-edit input[type=range]'); i.value = '0.9'; i.dispatchEvent(new Event('change')); }); await page.waitForTimeout(400);
  check('adjusting metalness makes an own copy of the material', /^Custom \d+/.test((await doc()).solid.mat || ''));
  check('Brass itself is unchanged', await ev(() => { const m = window.WebCAD.doc.materials; return !m || !m.Brass; }));

  await page.click('#palFeat .fm-tabs button[data-t=features]'); await page.waitForTimeout(300);
  /* sketch <-> feature link: change the circle in the sketch, finish, the solid follows */
  const holeR = () => ev(() => { const e = window.WebCAD.doc.entities.find((x) => x.type === 'solid'); const f = e.feat; return f && f.holes && f.holes[0] ? f.holes[0].r : null; });
  const vol = () => ev(() => { const e = window.WebCAD.doc.entities.find((x) => x.type === 'solid'); const v = e.mesh.v, t = e.mesh.t; let s = 0; for (let i = 0; i < t.length; i += 3) { const a = t[i] * 3, b = t[i + 1] * 3, c = t[i + 2] * 3; s += (v[a] * (v[b + 1] * v[c + 2] - v[b + 2] * v[c + 1]) - v[a + 1] * (v[b] * v[c + 2] - v[b + 2] * v[c]) + v[a + 2] * (v[b] * v[c + 1] - v[b + 1] * v[c])) / 6; } return Math.abs(s); });
  const v0 = await vol();
  check('the extrusion is linked to its sketch', await ev(() => { const e = window.WebCAD.doc.entities.find((x) => x.type === 'solid'); return e.feat.sk === window.WebCAD.doc.sketches[0].id && e.feat.gi === 0; }), await ev(() => JSON.stringify(Object.keys(window.WebCAD.doc.entities.find((x) => x.type === 'solid').feat))));
  await S('EDITSKETCH'); await S('Sketch1');
  await ev(() => { const c = window.WebCAD.doc.entities.find((e) => e.type === 'circle'); window.WebCAD.api.setSelection([c.id]); window.WebCAD._int.refreshSelectionUI(); }); await S('ERASE'); await page.waitForTimeout(200);
  await S('CIRCLE'); await S('30,20'); await S('14');
  await S('FINISHSKETCH'); await page.waitForTimeout(1500);
  const v1 = await vol();
  check('editing the sketch rebuilds the solid (bigger hole, smaller volume)', (await holeR()) === 14 && v1 < v0 - 100, `r=${await holeR()} v0=${Math.round(v0)} v1=${Math.round(v1)}`);
  { const bb = await bbox(); check('the solid keeps its height and placement', (await doc()).solid.h === 25 && Math.abs(bb[0] + 25) < 1e-3 && Math.abs(bb[1]) < 1e-3, JSON.stringify([(await doc()).solid.h, bb])); }
  check('the sketch is hidden again after the update', await ev(() => window.WebCAD.doc.sketches[0].hidden === true));
  await ev(() => window.WebCAD.submit('UNDO')); await page.waitForTimeout(500);
  check('one undo takes back the sketch edit and the rebuild together', (await holeR()) === 8);
  await S('EDITSKETCH'); await S('Sketch1');
  check('Edit Sketch reopens the sketch and brings back its objects', await ev(() => FeatureMgr.isActive() && window.WebCAD.doc.entities.filter((e) => e.sk).length === 2));
  await S('LINE'); await S('5,5'); await S('20,5'); await S('');
  await S('DISCARDSKETCH');
  d = await doc();
  check('Discard throws away what was drawn in the sketch', !(await ev(() => FeatureMgr.isActive())) && d.types.filter((t) => t === 'line').length === 0);

  /* mouse drawing in a sketch */
  await S('SKETCHMODE'); await S('Right'); await S('0');
  await S('LINE'); await page.waitForTimeout(300);
  const rc = await ev(() => { const r = document.querySelector('canvas').getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; });
  await page.mouse.move(rc[0] + rc[2] * 0.55, rc[1] + rc[3] * 0.5); await page.mouse.click(rc[0] + rc[2] * 0.55, rc[1] + rc[3] * 0.5);
  await page.mouse.move(rc[0] + rc[2] * 0.7, rc[1] + rc[3] * 0.4); await page.mouse.click(rc[0] + rc[2] * 0.7, rc[1] + rc[3] * 0.4);
  await page.keyboard.press('Enter'); await page.waitForTimeout(300);
  const ln = await ev(() => window.WebCAD.doc.entities.filter((e) => e.type === 'line'));
  check('a line drawn with the mouse lies on the Right plane', ln.length === 1 && ln[0].plane && Math.abs(ln[0].plane.x.y - 1) < 1e-9 && Math.abs(ln[0].plane.y.z - 1) < 1e-9, JSON.stringify(ln.map((l) => l.plane && l.plane.x)));
  await S('DISCARDSKETCH');
  check('no page errors', errs.length === 0, errs.join(' | '));
  await b.close(); process.exit(fails ? 1 : 0);
})();
