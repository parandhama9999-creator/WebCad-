// Copyright (C) 2026 Parandhama. All Rights Reserved. Commercial software — see LICENSE.
/* ARRAY browser test: ARRAY asks the type; each type makes a default array at once and then edits it
 * with options, the Array Creation panel and grips; Associative off gives separate copies; ARRAYEDIT
 * edits an existing array; U steps back one change at a time.
 * Run with: node webcad/tests/browser/array.test.js */
'use strict';
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const ROOT = path.join(__dirname, '..', '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm' };
let fails = 0; const check = (n, ok, x = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (x ? '  ' + x : '')); if (!ok) fails++; };
const near = (a, b, t = 1e-6) => Math.abs(a - b) < t;
(async () => {
  const b = await chromium.launch(); const page = await b.newPage({ viewport: { width: 1500, height: 850 } });
  const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  await page.route('http://webcad.test/**', (r) => { const p = path.join(ROOT, decodeURIComponent(new URL(r.request().url()).pathname)); fs.existsSync(p) ? r.fulfill({ contentType: MIME[path.extname(p)] || 'application/octet-stream', body: fs.readFileSync(p) }) : r.fulfill({ status: 404, body: '' }); });
  await page.goto('http://webcad.test/index.html'); await page.waitForTimeout(2000);
  const DOC = { layers: [{ name: '0', color: 7 }], blocks: {}, currentLayer: '0', nextId: 3, entities: [
    { id: 1, type: 'circle', layer: '0', cx: 10, cy: 10, r: 4 },
    { id: 2, type: 'line', layer: '0', x1: 0, y1: -40, x2: 100, y2: -40 }] };
  const load = () => page.evaluate((d) => { const W = window.WebCAD; W.loadText('a.json', JSON.stringify(d)); for (const x of ['ZOOM', 'W', '-30,-90', '150,60']) W.submit(x); }, DOC);
  const sub = (...xs) => page.evaluate((xs) => { for (const x of xs) window.WebCAD.submit(x); }, xs);
  const arr = () => page.evaluate(() => { const e = window.WebCAD.doc.entities.find((x) => x.arr); return e ? e.arr : null; });
  const items = () => page.evaluate(() => { const e = window.WebCAD.doc.entities.find((x) => x.arr); return e ? Ent.children(e).length : 0; });
  const prompt = () => page.textContent('#prompt');
  const panel = () => page.evaluate(() => { const p = document.querySelector('#palArray'); return p && !p.hidden; });

  // ---- rectangular ----
  await load();
  await page.evaluate(() => window.WebCAD.api.setSelection([1]));
  await sub('ARRAY');
  check('ARRAY asks for the type', /Rectangular\/PAth\/POlar/.test(await prompt()) || /\[Rectangular PAth POlar\]/.test(await prompt()), await prompt());
  await sub('');   // default Rectangular
  let a = await arr();
  check('default rectangular array right away: 4 columns x 3 rows', a && a.kind === 'rect' && a.cols === 4 && a.rows === 3 && near(a.dx, 12) && near(a.dy, 12), JSON.stringify(a));
  check('the Array Creation panel is open', await panel());
  check('prompt: Select grip to edit array or [...]', /Select grip to edit array/.test(await prompt()) && /COUnt/.test(await prompt()));
  await sub('COU', '5', '2'); a = await arr();
  check('COUnt (typed short key COU) sets columns and rows', a.cols === 5 && a.rows === 2, JSON.stringify(a));
  await sub('COL', '6', 'T', '100'); a = await arr();
  check('COLumns with Total: 6 columns over 100', a.cols === 6 && near(a.dx, 20), JSON.stringify(a));
  await page.fill('#arN2', '4'); await page.dispatchEvent('#arN2', 'change'); a = await arr();
  check('panel: Rows field changes the array', a.rows === 4, JSON.stringify(a));
  await page.fill('#arT2', '60'); await page.dispatchEvent('#arT2', 'change'); a = await arr();
  check('panel: Rows Total sets the spacing (60 / 3 = 20)', near(a.dy, 20), JSON.stringify(a));
  check('panel shows the new values', (await page.inputValue('#arB2')) === '20' && (await page.inputValue('#arN1')) === '6');
  // drag the column spacing grip (second column) from x=30 to x=40 (grip at the circle centre of item 2)
  const r = await page.locator('#cv').boundingBox();
  const clickW = async (x, y) => { const s = await page.evaluate(([x, y]) => window.WebCAD._int.w2s({ x, y }), [x, y]); await page.mouse.click(r.x + s.x, r.y + s.y); await page.waitForTimeout(120); };
  await clickW(10, 10 + 20 - 10 + 0);   // nothing here? base grip is at the bbox corner (6,6)
  const g = await page.evaluate(() => { const e = window.WebCAD.doc.entities.find((x) => x.arr); return Ent.grips(e).map((q) => [q.x, q.y]); });
  await page.keyboard.press('Escape').catch(() => {});
  check('rectangular array grips: base, column spacing/count, row spacing/count, corner', g.length === 6, JSON.stringify(g));

  // ---- rectangular with grip drag inside the command ----
  await load(); await page.evaluate(() => window.WebCAD.api.setSelection([1]));
  await sub('ARRAYRECT');
  const g2 = await page.evaluate(() => { const e = window.WebCAD.doc.entities.find((x) => x.arr); return Ent.grips(e).map((q) => [q.x, q.y]); });
  await clickW(g2[1][0], g2[1][1]);              // column spacing grip
  check('clicking a grip asks for its new position', /new grip position/.test(await prompt()), await prompt());
  await sub(`${g2[1][0] + 8},${g2[1][1]}`); a = await arr();
  check('dragging the column spacing grip changes the spacing (12 -> 20)', near(a.dx, 20), JSON.stringify(a));
  await sub('U'); a = await arr();
  check('U inside the command undoes nothing it should not: still an array', !!a);
  await page.click('#arClose'); await page.waitForTimeout(100);
  check('Close Array finishes and closes the panel', !(await panel()) && !/Select grip/.test(await prompt()));
  check('the array is one associative object', (await page.evaluate(() => window.WebCAD.doc.entities.filter((e) => e.arr).length)) === 1);

  // ---- polar ----
  await load(); await page.evaluate(() => window.WebCAD.api.setSelection([1]));
  await sub('ARRAY', 'PO', '50,10'); a = await arr();
  check('polar: 6 items over 360° right away', a && a.kind === 'polar' && a.n === 6 && a.fill === 360 && a.cx === 50, JSON.stringify(a));
  await sub('I', '8'); a = await arr(); check('Items 8', a.n === 8);
  await sub('A', '30'); a = await arr(); check('Angle between 30° keeps 8 items: fill 210°', a.n === 8 && near(a.fill, 210), JSON.stringify(a));
  await sub('F', '-90'); a = await arr(); check('Fill angle -90 (clockwise)', near(a.fill, -90));
  await sub('ROW', '2', '15'); a = await arr(); check('ROWs: 2 rows 15 apart', a.rows === 2 && near(a.dr, 15)); check('16 items', (await items()) === 16, String(await items()));
  await sub('ROT', 'N'); a = await arr(); check('ROTate items No', a.rotate === false);
  await page.fill('#arN1', '4'); await page.dispatchEvent('#arN1', 'change'); a = await arr(); check('panel Items field', a.n === 4);
  await sub('X'); check('X exits (short key of eXit)', !(await panel()));

  // ---- path ----
  await load(); await page.evaluate(() => window.WebCAD.api.setSelection([1]));
  await sub('ARRAY', 'PA'); await page.evaluate(() => window.WebCAD._int.step({ id: 2, pt: { x: 50, y: -40 } })); a = await arr();
  check('path: Measure, items 12 apart filling the path (9 items on 100)', a && a.kind === 'path' && a.method === 'measure' && near(a.ds, 12) && a.n === 9, JSON.stringify({ ...a, pts: a && a.pts.length }));
  const first = await page.evaluate(() => { const e = window.WebCAD.doc.entities.find((x) => x.arr); return Ent.children(e)[0]; });
  check('the objects move onto the start of the path', near(first.cx, 0) && near(first.cy, -40), JSON.stringify(first));
  await sub('M', 'D'); await sub('I', '5'); a = await arr();
  check('Method Divide, 5 items spread over the path', a.method === 'divide' && a.n === 5);
  const last = await page.evaluate(() => { const e = window.WebCAD.doc.entities.find((x) => x.arr); const c = Ent.children(e); return c[c.length - 1]; });
  check('divide: last item at the end of the path', near(last.cx, 100) && near(last.cy, -40), JSON.stringify(last));
  await page.click('#arAssoc'); await sub('');
  const sep = await page.evaluate(() => ({ arr: window.WebCAD.doc.entities.filter((e) => e.arr).length, circles: window.WebCAD.doc.entities.filter((e) => e.type === 'circle').length, blocks: Object.keys(window.WebCAD.doc.blocks).length }));
  check('Associative off: separate copies, no array block left', sep.arr === 0 && sep.circles === 5 && sep.blocks === 0, JSON.stringify(sep));
  await sub('U');
  check('U after the command steps back one change (the array is associative again)', (await page.evaluate(() => window.WebCAD.doc.entities.filter((e) => e.arr).length)) === 1);

  // ---- ARRAYEDIT ----
  await load(); await page.evaluate(() => window.WebCAD.api.setSelection([1]));
  await sub('ARRAYRECT', '');
  const id = await page.evaluate(() => window.WebCAD.doc.entities.find((x) => x.arr).id);
  await page.evaluate((id) => window.WebCAD.api.setSelection([id]), id);
  await sub('ARRAYEDIT');
  check('ARRAYEDIT opens the Array panel and options (with Source)', (await panel()) && /Source/.test(await prompt()) && (await page.textContent('#arTitle')) === 'ARRAY', await prompt());
  await sub('R', '5', '10'); a = await arr(); check('ARRAYEDIT Rows 5, 10 apart', a.rows === 5 && near(a.dy, 10));
  await sub('');
  // ---- Levels (stacked along Z) ----
  await load(); await page.evaluate(() => window.WebCAD.api.setSelection([1]));
  await sub('ARRAYRECT');
  check('Levels is an option of every array type', /Levels/.test(await prompt()));
  await sub('L', '3', '10'); a = await arr();
  check('Levels: 3 levels 10 apart', a.levels === 3 && near(a.dz, 10), JSON.stringify(a));
  check('panel shows Levels / Between / Total', (await page.inputValue('#arN3')) === '3' && (await page.inputValue('#arB3')) === '10' && (await page.inputValue('#arT3')) === '20');
  await page.fill('#arT3', '40'); await page.dispatchEvent('#arT3', 'change'); a = await arr();
  check('panel Levels Total 40 -> 20 apart', near(a.dz, 20), JSON.stringify(a));
  const lv = await page.evaluate(() => { const e = window.WebCAD.doc.entities.find((x) => x.arr); return Ent.arrLevelPlanes(e).map((p) => (p ? p.o.z : 0)); });
  check('level planes at z 0, 20, 40', JSON.stringify(lv) === '[0,20,40]', JSON.stringify(lv));
  const flat = await page.evaluate(() => { const d = Ent.flattenArr(window.WebCAD.doc); return d.entities.filter((e) => e.type === 'insert').map((e) => e.z || 0); });
  check('DXF export: one insert per item and level, with its elevation (12 x 3)', flat.length === 36 && flat.filter((z) => z === 40).length === 12, String(flat.length));
  await page.evaluate(() => View3D.setView('SE Isometric', { fit: true })); await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(require('os').tmpdir(), 'webcad-array-levels.png') });
  await page.evaluate(() => View3D.setView('Top', { fit: true })); await page.waitForTimeout(200);
  await page.click('#arAssoc'); await sub('');
  const ex = await page.evaluate(() => { const c = window.WebCAD.doc.entities.filter((e) => e.type === 'circle'); return { n: c.length, top: c.filter((e) => e.plane && e.plane.o.z === 40).length }; });
  check('not associative: separate copies on every level (36, 12 at z 40)', ex.n === 36 && ex.top === 12, JSON.stringify(ex));
  // polar with levels
  await load(); await page.evaluate(() => window.WebCAD.api.setSelection([1]));
  await sub('ARRAYPOLAR', '50,10', 'L', '2', '', 'X'); a = await arr();
  check('polar Levels with the default spacing', a.levels === 2 && a.dz > 0 && (await items()) === 6, JSON.stringify(a));

  check('no page errors', errs.length === 0, errs.join(' | '));
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
  await b.close(); process.exit(fails ? 1 : 0);
})();
