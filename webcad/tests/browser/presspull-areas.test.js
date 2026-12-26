// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* PRESSPULL in the 3D view with real mouse moves and clicks: parts of faces bounded by drawn objects, walls of round holes and shafts, open curves,
 * several areas at once, Ctrl + click, the direction of a typed distance, the lit boundary before the click and the preview during the pull.
 * Run with: node webcad/tests/browser/presspull-areas.test.js */
'use strict';
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path'); const os = require('os');
const ROOT = path.join(__dirname, '..', '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm' };
let fails = 0; const check = (n, ok, x = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (x ? '  ' + x : '')); if (!ok) fails++; };
const TOP = { o: { x: 0, y: 0, z: 40 }, x: { x: 1, y: 0, z: 0 }, y: { x: 0, y: 1, z: 0 } }, BOX = 240000, PI = Math.PI;
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });
  const page = await b.newPage({ viewport: { width: 1300, height: 850 } });
  const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  await page.route('https://webcad.test/**', (r) => { const p = path.join(ROOT, decodeURIComponent(new URL(r.request().url()).pathname)); fs.existsSync(p) ? r.fulfill({ contentType: MIME[path.extname(p)] || 'application/octet-stream', body: fs.readFileSync(p) }) : r.fulfill({ status: 404 }); });
  await page.goto('https://webcad.test/index.html'); await page.waitForFunction(() => window.Kernel && Kernel.ok(), null, { timeout: 60000 });
  await page.evaluate(() => { WebCAD._int.setWorkspace('3d', true); Object.assign(WebCAD.S, { osnap: false, otrack: false, ortho: false, polar: false, snap: false }); });
  await page.waitForTimeout(800);
  /* the view stands still (it may be turning or zooming on a slow machine) */
  const settled = () => page.evaluate(async () => { let k = '', t = performance.now(), n = 0; const t0 = t; while (performance.now() - t0 < 20000) { await new Promise((r) => requestAnimationFrame(() => setTimeout(r))); const q = JSON.stringify(View3D.state); if (q !== k) { k = q; t = performance.now(); n = 0; } else n++; if (n > 4 && performance.now() - t > 250) return; } });
  /* the pointer move has been worked off, also where the highlight waits for the pointer to rest */
  const quiet = () => page.evaluate(async () => { const f = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r))); await f(); await f(); await new Promise((r) => setTimeout(r, 200)); await f(); await f(); });
  /* a new drawing: the kind of solid, and objects drawn with it */
  const start = async (kind, ents = [], style = 'Wireframe') => {
    await page.evaluate(([kind, ents, style]) => {
      WebCAD.cancelCommand(); WebCAD.selection.clear(); const K = Kernel, L = [], box = () => K.prim.box(0, 0, 0, 100, 60, 40);
      const s = kind === 'box' ? box() : kind === 'hole' ? box().cut(K.prim.cylinder(50, 30, 0, 10, 40)) : kind === 'shaft' ? K.prim.cylinder(50, 30, 0, 10, 40) : kind === 'cone' ? K.prim.frustum(50, 30, 0, 20, 10, 20) : kind === 'round' ? (() => { const q = box(); return K.filletEdges(q, 8, q.edges.filter((e) => { const a = e.startPoint, z = e.endPoint; return Math.hypot(a.x, a.y, z.x, z.y) < 1e-6; })); })() :
        kind === 'taper' ? (() => { const q = box(); return K.faceTaper(q, K.faceTable(q).filter((f) => Math.abs(f.n[2]) < 0.1).map((f) => f.index), 10, [0, 0, 0], [0, 0, 1]); })() : null;
      if (s) L.push({ ...K.toEnt(s, 'Solid'), id: 1, layer: '0' });
      ents.forEach((e, i) => L.push({ id: 10 + i, layer: '0', ...e }));
      WebCAD.doc.entities = L; WebCAD.doc.nextId = 50; WebCAD.S.lastHeight = 10; View3D.setStyle(style); View3D.setView('SW Isometric');
    }, [kind, ents, style]);
    await settled(); await page.evaluate(() => WebCAD.submit('ZE')); await settled(); await page.evaluate(() => WebCAD.submit('PRESSPULL')); await quiet();
  };
  const at = (p) => page.evaluate((p) => { const r = document.getElementById('cv3d').getBoundingClientRect(), q = View3D.toScreen(p); return [r.left + q[0], r.top + q[1]]; }, p);
  const hover = async (p) => { const a = await at(p); await page.mouse.move(a[0] - 3, a[1] + 1); await page.mouse.move(a[0], a[1]); await quiet(); };
  const click = async (p, ctrl) => { if (p) await hover(p); if (ctrl) await page.keyboard.down('Control'); await page.mouse.down(); await page.mouse.up(); if (ctrl) await page.keyboard.up('Control'); await page.waitForTimeout(250); };
  const drag = async (p, q) => { const a = await at(p), z = await at(q); for (let i = 1; i <= 4; i++) { await page.mouse.move(a[0] + (z[0] - a[0]) * i / 4, a[1] + (z[1] - a[1]) * i / 4); await page.waitForTimeout(30); } await quiet(); };
  const type = async (v) => { await page.keyboard.type(v); await page.keyboard.press('Enter'); await page.waitForTimeout(500); };
  const shot = (n) => page.screenshot({ path: path.join(os.tmpdir(), `presspull-${n}.png`), clip: { x: 0, y: 230, width: 1220, height: 560 } });
  const state = () => page.evaluate(() => WebCAD.doc.entities.map((e) => (e.type !== 'solid' ? { type: e.type } : { type: e.surface ? 'surface' : 'solid', vol: Kernel.massProps(Kernel.shapeOf(e)).volume, z: [2, 5, 8].length && (() => { const v = Solid3D.world(e).v; let a = Infinity, c = -Infinity; for (let i = 2; i < v.length; i += 3) { a = Math.min(a, v[i]); c = Math.max(c, v[i]); } return [a, c]; })(), ok: e.surface || Kernel.isValid(Kernel.shapeOf(e)) })));
  const vol = async (n, want, t = 1) => { const s = await state(), k = s.filter((e) => e.type === 'solid'); check(n, k.length === 1 && Math.abs(k[0].vol - want) < t && k[0].ok, `${k.map((e) => e.vol.toFixed(1))} (${want.toFixed(1)})`); return s; };
  /* what the preview shows now: outlines (with their length) and tinted bodies */
  const shown = () => page.evaluate(() => { const c = View3D.cursor ? null : null; void c; const list = window.__pv || []; return list.map((e) => ({ type: e.type, color: e.color, n: (e.polys || []).length, tris: e.t ? e.t.length / 3 : 0, box: e.v && e.v.length ? [0, 1, 2].map((k) => { let a = Infinity, z = -Infinity; for (let i = k; i < e.v.length; i += 3) { a = Math.min(a, e.v[i]); z = Math.max(z, e.v[i]); } return [a, z]; }) : null })); });
  await page.evaluate(() => { const api = WebCAD.api; let fn = api.preview; Object.defineProperty(api, 'preview', { configurable: true, get: () => fn && ((c) => (window.__pv = fn(c) || [])), set: (f) => { fn = f; if (!f) window.__pv = []; } }); });
  const LINE = { type: 'line', x1: 50, y1: 0, x2: 50, y2: 60, plane: TOP }, RING = { type: 'circle', cx: 50, cy: 30, r: 10, plane: TOP };

  // part of a face
  await start('box', [LINE], 'Shaded with edges'); await hover([20, 30, 40]); let s = await shown(); await shot('half-hover');
  check('before the click the half under the pointer is lit, with its boundary', s.some((e) => e.type === 'tint3d' && Math.abs(e.box[0][1] - 50) < 1e-3 && e.box[0][0] < 1e-3) && s.some((e) => e.type === 'hl3d' && e.n === 1), JSON.stringify(s));
  await click(); await drag([20, 30, 40], [20, 30, 55]); s = await shown(); await shot('half-pull');
  check('while pulling, the new body is shown', s.some((e) => e.type === 'tint3d' && Math.abs(e.box[2][0] - 40) < 0.01 && e.box[2][1] > 54 && Math.abs(e.box[0][1] - 50) < 0.01), JSON.stringify(s.map((e) => e.box)));
  await type('10'); await vol('half of a face split by a line is pulled', BOX + 30000);
  await page.evaluate(() => { WebCAD.cancelCommand(); WebCAD.submit('U'); }); await page.waitForTimeout(200); await vol('one undo brings the solid back', BOX);

  await start('box', [RING], 'Shaded with edges'); await hover([15, 10, 40]); s = await shown(); await shot('ring-hover');
  check('the area round a circle is lit with both its outer and inner boundary', s.some((e) => e.type === 'hl3d' && e.n === 2));
  await click(); await type('10'); let st = await vol('the area round a circle is pulled, the circle stays', BOX + (6000 - PI * 100) * 10, 2); check('the circle is kept for later use', st.some((e) => e.type === 'circle'));
  await start('box', [RING]); await click([50, 30, 40]); await type('-15'); await vol('the circle itself pressed in cuts a hole', BOX - PI * 1500, 2);
  await start('box', [{ ...LINE, y2: 30 }]); await click([20, 30, 40]); await type('5'); await vol('a line that ends inside the face does not divide it', BOX + 30000);

  // round walls
  await start('hole', [], 'Shaded with edges'); await hover([50, 40, 38]); s = await shown(); await shot('wall-hover'); check('the wall of a hole is lit with its two edges', s.some((e) => e.type === 'tint3d') && s.some((e) => e.type === 'hl3d' && e.n === 2), JSON.stringify(s.map((e) => [e.type, e.n])));
  await click(); await drag([50, 40, 38], [50, 43, 38]); s = await shown(); await shot('wall-pull');
  check('the new wall is shown while dragging', s.some((e) => e.type === 'tint3d' && e.box[1][1] > 42 && e.box[1][1] < 44), JSON.stringify(s.map((e) => e.box && e.box[1])));
  await page.mouse.down(); await page.mouse.up(); await page.waitForTimeout(500); await vol('dragging the wall of a hole outward makes the hole larger', 100 * 60 * 40 - PI * 169 * 40, 150);
  await start('hole'); await click([50, 40, 38]); await type('2'); await vol('hole made 2 smaller in radius', BOX - PI * 64 * 40);
  await start('hole'); await click([50, 40, 38]); await type('12'); await vol('a distance larger than the radius leaves the solid as it was', BOX - PI * 100 * 40);
  await start('shaft'); await click([50 - 10 * Math.SQRT1_2, 30 - 10 * Math.SQRT1_2, 20]); await type('2'); await vol('shaft made thicker', PI * 144 * 40);
  await start('shaft'); await click([50 - 10 * Math.SQRT1_2, 30 - 10 * Math.SQRT1_2, 20]); await type('-3'); await vol('shaft made thinner', PI * 49 * 40);
  await start('round'); const v0 = (await state())[0].vol; await click([8 - 8 * Math.SQRT1_2, 8 - 8 * Math.SQRT1_2, 20]); await vol('a rounded edge is refused and left alone', v0);

  // open and closed curves
  await start(null, [{ type: 'line', x1: 0, y1: 0, x2: 60, y2: 0 }]); await click([30, 0, 0]); await type('20'); st = await state(); check('an open line becomes a surface', st.length === 2 && st[1].type === 'surface' && Math.abs(st[1].z[1] - 20) < 1e-6, JSON.stringify(st));
  await start(null, [{ type: 'arc', cx: 0, cy: 0, r: 30, a1: 0, a2: PI }]); await click([0, 30, 0]); await type('20'); st = await state(); check('an open arc becomes a surface', st.length === 2 && st[1].type === 'surface', JSON.stringify(st));
  await start(null, [{ type: 'pline', closed: true, pts: [{ x: 0, y: 0 }, { x: 60, y: 0 }, { x: 60, y: 40 }, { x: 0, y: 40 }] }, { type: 'circle', cx: 30, cy: 20, r: 10 }]); await hover([5, 5, 0]); s = await shown(); await shot('region-hover');
  check('a drawn area with a hole in it is lit with both boundaries', s.some((e) => e.type === 'hl3d' && e.n === 2) && s.some((e) => e.type === 'tint3d' && Math.abs(e.box[0][1] - 60) < 1e-3), JSON.stringify(s));
  await click(); await drag([30, 20, 0], [30, 20, -20]); await type('10'); st = await vol('a drawn area with a hole; 10 typed with the pointer below goes down', (2400 - PI * 100) * 10, 2); { const k = st.find((e) => e.type === 'solid'); check('it lies below', !!k && Math.abs(k.z[0] + 10) < 1e-6 && Math.abs(k.z[1]) < 1e-6, JSON.stringify(k)); }
  await start('box'); await click([50, 30, 40]); await drag([50, 30, 40], [50, 30, 55]); await type('-10'); await vol('a negative number still presses in', BOX - 60000);

  // Multiple
  await start('box', [LINE, { type: 'circle', cx: 75, cy: 30, r: 10, plane: TOP }]); await page.evaluate(() => WebCAD.submit('Multiple')); await click([20, 30, 40]); await click([75, 30, 40]); await hover([60, 5, 40]); s = await shown(); await shot('multiple');
  check('chosen areas stay lit', s.filter((e) => e.type === 'tint3d').length === 3); await type(''); await type('5'); await vol('Multiple pulls two areas by one distance', BOX + 3000 * 5 + PI * 500, 2);

  // Ctrl + click
  await start('taper'); const t0 = (await state())[0].vol, k = Math.tan(10 * PI / 180), area = (z) => (100 - 2 * k * z) * (60 - 2 * k * z), frus = (z1, z2) => (z2 - z1) / 6 * (area(z1) + 4 * area((z1 + z2) / 2) + area(z2)); check('tapered block', Math.abs(t0 - frus(0, 40)) < 1);
  await click([50, 30, 40], true); await drag([50, 30, 40], [50, 30, 52]); await shot('ctrl-pull'); await type('10'); await vol('Ctrl + click keeps the slope of the sides', frus(0, 50));
  await start('taper'); await click([50, 30, 40], true); await type('-10'); await vol('Ctrl + click, pressed in', frus(0, 30));
  await start('taper'); await click([50, 30, 40]); await type('10'); await vol('a plain click pulls straight', t0 + area(40) * 10);
  await start('cone'); await click([50, 30, 20], true); await type('5'); await vol('Ctrl + click on a cone', PI * 25 / 3 * (400 + 150 + 56.25));

  check('no page errors', errs.length === 0, errs.join(' | ').slice(0, 300));
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); await b.close(); process.exit(fails ? 1 : 0);
})();
