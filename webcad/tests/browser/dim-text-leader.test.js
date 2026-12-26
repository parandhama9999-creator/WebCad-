// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Dimension text placed by hand stays related to its dimension, with real mouse drags in 2D and 3D: a leader joins text that was taken away,
 * the line reaches out to text beside its end and is broken by text lying on it, and the text goes along when the dimension line, its points
 * or the measured object are moved. Run with: node webcad/tests/browser/dim-text-leader.test.js */
'use strict';
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const ROOT = path.join(__dirname, '..', '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm' };
let fails = 0; const check = (n, ok, x = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (x ? '  ' + x : '')); if (!ok) fails++; };
const near = (a, b, t = 0.6) => Math.abs(a - b) < t;
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });
  const page = await b.newPage({ viewport: { width: 1300, height: 850 } });
  const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  await page.route('https://webcad.test/**', (r) => { const p = path.join(ROOT, decodeURIComponent(new URL(r.request().url()).pathname)); fs.existsSync(p) ? r.fulfill({ contentType: MIME[path.extname(p)] || 'application/octet-stream', body: fs.readFileSync(p) }) : r.fulfill({ status: 404 }); });
  await page.goto('https://webcad.test/index.html'); await page.waitForTimeout(2000);
  await page.evaluate(() => { Object.assign(WebCAD.S, { osnap: false, otrack: false, polar: false, ortho: false, snap: false, grid: false });
    WebCAD.loadText('a.json', JSON.stringify({ layers: [{ name: '0', color: 7 }], blocks: {}, nextId: 50, entities: [
      { id: 1, type: 'line', layer: '0', x1: 0, y1: 0, x2: 60, y2: 0 },
      { id: 2, type: 'dim', layer: '0', dimstyle: 'ISO-25', x1: 0, y1: 0, x2: 60, y2: 0, ox: 30, oy: 12, rot: 0, assoc: { p1: { id: 1, i: 0, at: { x: 0, y: 0 } }, p2: { id: 1, i: 1, at: { x: 60, y: 0 } } } },
      { id: 3, type: 'dim', kind: 'ang', layer: '0', dimstyle: 'ISO-25', vx: 0, vy: -50, x1: 30, y1: -50, x2: 0, y2: -20, ox: 15, oy: -35 },
      { id: 4, type: 'line', layer: '0', x1: -30, y1: 60, x2: 110, y2: 60 }] })); WebCAD.submit('ZE'); }); await page.waitForTimeout(500);
  const dim = (id = 2) => page.evaluate((id) => ({ ...WebCAD.doc.entities.find((e) => e.id === id) }), id);
  // is there a chain of drawn lines from the dimension line / arc to the text?
  const joined = (id = 2) => page.evaluate((id) => {
    const e = WebCAD.doc.entities.find((q) => q.id === id), pr = Ent.prims(e), seg = pr.filter((q) => q.k === 'seg' && q.role !== 'e'), box = pr.filter((q) => q.k === 'text').flatMap((q) => Ent.textRect(q)), mid = e.kind === 'ang' ? null : Ent.dimGeom(e);
    const s = seg.find((q) => (mid ? Math.hypot(q.a.x - (mid.d1.x + mid.d2.x) / 2, q.a.y - (mid.d1.y + mid.d2.y) / 2) < 1e-6 : pr.some((a) => a.k === 'arc' && Math.abs(Math.hypot(q.a.x - a.c.x, q.a.y - a.c.y) - a.r) < 1e-6) && !pr.some((o) => o !== q && o.k === 'seg' && false)) && box.some((c) => Math.hypot(c.x - q.b.x, c.y - q.b.y) < 1.6));
    return !!s;
  }, id);
  const drag = async (mode, id, i, to) => {      // take grip i of dimension id with the mouse and put it down at 'to'
    await page.evaluate((id) => { WebCAD.cancelCommand(); WebCAD.selection.clear(); WebCAD.selection.add(id); WebCAD.refreshAll(); }, id); await page.waitForTimeout(120);
    const at = (p) => page.evaluate(([m, p]) => { const r = document.getElementById(m === '3d' ? 'cv3d' : 'cv').getBoundingClientRect(); if (m === '3d') { const q = View3D.toScreen([p.x, p.y, 0]); return [r.left + q[0], r.top + q[1]]; } const q = WebCAD._int.w2s(p); return [r.left + q.x, r.top + q.y]; }, [mode, p]);
    const g = await page.evaluate(([id, i]) => { const q = Ent.grips(WebCAD.doc.entities.find((e) => e.id === id)); const k = q[i < 0 ? q.length + i : i]; return { x: k.x, y: k.y }; }, [id, i]);
    const a = await at(g), z = await at(to);
    await page.mouse.move(a[0] - 4, a[1]); await page.mouse.move(a[0], a[1]); await page.waitForTimeout(80); await page.mouse.down(); await page.mouse.up(); await page.waitForTimeout(80);
    await page.mouse.move((a[0] + z[0]) / 2, (a[1] + z[1]) / 2); await page.mouse.move(z[0], z[1]); await page.waitForTimeout(80); await page.mouse.down(); await page.mouse.up(); await page.waitForTimeout(150);
    await page.evaluate(() => WebCAD.cancelCommand());
  };
  check('text in its own place: no leader', !(await joined()));
  for (const mode of ['2d', '3d']) {
    if (mode === '3d') { await page.evaluate(() => { WebCAD._int.setWorkspace('3d', true); View3D.setView('SE Isometric'); WebCAD.submit('ZE'); }); await page.waitForTimeout(900); }
    const T = (n) => mode.toUpperCase() + ': ' + n;
    await drag(mode, 2, -1, { x: 55, y: 32 }); let d = await dim();
    check(T('text dragged away is joined to the dimension by a leader'), near(d.tpx, 55) && near(d.tpy, 32) && await joined(), JSON.stringify([d.tpx, d.tpy]));
    const off = [d.tpx - 30, d.tpy - d.oy], y0 = d.oy; await drag(mode, 2, 2, { x: 30, y: y0 + 8 }); d = await dim();
    check(T('dragging the dimension line takes the text along'), near(d.oy, y0 + 8) && near(d.tpy - d.oy, off[1], 1e-6) && near(d.tpx - 30, off[0], 1e-6) && await joined(), JSON.stringify([d.oy, d.tpx, d.tpy]));
    await drag(mode, 3, -1, { x: 45, y: -12 }); d = await dim(3);
    check(T('angle text is joined to its arc'), near(d.tpx, 45) && near(d.tpy, -12) && await joined(3), JSON.stringify([d.tpx, d.tpy]));
    await page.screenshot({ path: path.join(require('os').tmpdir(), `dim-leader-${mode}.png`) });
  }
  let d0 = await dim(); await page.evaluate(() => { WebCAD.selection.clear(); WebCAD._int.setWorkspace('2d', true); });
  await page.evaluate(() => { WebCAD.submit('MOVE'); WebCAD._int.step([1]); WebCAD.submit('0,0'); WebCAD.submit('7,-5'); }); await page.waitForTimeout(200); let d1 = await dim();
  check('moving the measured line moves dimension and text together', near(d1.x1, 7, 1e-6) && near(d1.tpx - d0.tpx, 7, 1e-6) && near(d1.tpy - d0.tpy, -5, 1e-6), JSON.stringify([d1.x1, d1.tpx - d0.tpx, d1.tpy - d0.tpy]));
  const geo = await page.evaluate(() => {
    const mk = (o) => ({ type: 'dim', layer: '0', dimstyle: 'ISO-25', x1: 0, y1: 0, x2: 60, y2: 0, ox: 30, oy: 12, rot: 0, ...o }), on = (e) => Ent.prims(e).filter((q) => q.k === 'seg' && Math.abs(q.a.y - 12) < 1e-6 && Math.abs(q.b.y - 12) < 1e-6).map((q) => [Math.min(q.a.x, q.b.x), Math.max(q.a.x, q.b.x)]).sort((a, b) => a[0] - b[0]), n = (e) => Ent.prims(e).filter((q) => q.k === 'seg').length;
    const st = { ...WebCAD.doc.dimStyles }, far = mk({ tpx: 50, tpy: 40 }), side = on(mk({ tpx: 75, tpy: 14.2 })), over = on(mk({ tpx: 20, tpy: 12 })), a = n(far); const free = n({ ...far, tmove: 'free' });
    return { a, free, side, over, plain: n(mk({})), st: Object.keys(st) };
  });
  check('text beside the end: the line reaches out below it', geo.side.some((q) => q[1] > 75), JSON.stringify(geo.side));
  check('text on the line: the line is broken around it', geo.over.length === 2 && geo.over[0][1] < 20 && geo.over[1][0] > 20, JSON.stringify(geo.over));
  check('style setting "without a leader"', geo.a === geo.plain + 2 && geo.free === geo.plain, JSON.stringify(geo));
  const rt = await page.evaluate(() => { WebCAD.doc.dimStyles['ISO-25'].tmove = 'free'; const d = IO.fromDXF(IO.toDXF2000(WebCAD.doc)); const e = d.entities.find((q) => q.type === 'dim' && !q.kind); delete WebCAD.doc.dimStyles['ISO-25'].tmove; const f = IO.fromDXF(IO.toDXF2000(WebCAD.doc)); return { tpx: e.tpx, tpy: e.tpy, on: d.dimStyles['ISO-25'].tmove, off: f.dimStyles['ISO-25'].tmove || '' }; });
  check('text place and the setting are kept in DXF', near(rt.tpx, d1.tpx, 1e-6) && near(rt.tpy, d1.tpy, 1e-6) && rt.on === 'free' && rt.off === '', JSON.stringify(rt));
  await page.evaluate(() => { WebCAD.submit('DIMTEDIT'); WebCAD._int.step({ id: 2, pt: { x: 0, y: 0 } }); WebCAD.submit('Home'); }); await page.waitForTimeout(150); d1 = await dim();
  check('DIMTEDIT Home puts the text back', d1.tpx === undefined && !(await joined()));
  check('no page errors', errs.length === 0, errs.join(' | ').slice(0, 300));
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
  await b.close(); process.exit(fails ? 1 : 0);
})();
