// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* THREAD in 3D and 2D, its place in the feature history, undo, the preview and a real click.
 * Run with: node webcad/tests/browser/thread.test.js */
'use strict';
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const ROOT = path.join(__dirname, '..', '..'), MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.json': 'application/json', '.svg': 'image/svg+xml' };
let fails = 0; const check = (n, ok, x = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (x !== '' ? '  ' + x : '')); if (!ok) fails++; };
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] }), page = await b.newPage({ viewport: { width: 1400, height: 850 } });
  const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  await page.route('https://webcad.test/**', (r) => { const p = path.join(ROOT, decodeURIComponent(new URL(r.request().url()).pathname)); fs.existsSync(p) ? r.fulfill({ contentType: MIME[path.extname(p)] || 'text/plain', body: fs.readFileSync(p) }) : r.fulfill({ status: 404 }); });
  await page.goto('https://webcad.test/index.html'); await page.waitForFunction(() => window.WebCAD && window.Kernel && Kernel.ok(), null, { timeout: 60000 }); const ev = (f, a) => page.evaluate(f, a);
  await ev(() => { const o = WebCAD.api.log; window.L = []; WebCAD.api.log = (m, c) => { if (c !== 'muted') L.push(m); return o(m, c); }; });
  const run = async (...l) => { for (const c of l) { await ev((x) => WebCAD.submit(x), c); await page.waitForTimeout(40); } }, said = () => ev(() => L.splice(0).join(' | '));
  const list = () => ev(() => WebCAD.doc.entities.map((e) => (e.type === 'solid' ? { type: 'solid', kind: e.kind, op: e.feat && e.feat.op, faces: Kernel.shapeOf(e).faces.length, v: Kernel.massProps(Kernel.shapeOf(e)).volume, ok: Kernel.isValid(Kernel.shapeOf(e)), color: e.color } : { type: e.type, layer: e.layer, text: e.text, r: e.r })));
  const clean = async () => { await ev(() => { if (WebCAD.busy) WebCAD.cancelCommand(); for (const e of [...WebCAD.doc.entities]) WebCAD.api.remove(e.id); Object.assign(ThreadTool.state, { std: 'Metric', size: '', L: 0, left: false, kind: 'rod', teeth: false, chamfer: true, note: true }); }); await said(); }, near = (a, c, t) => Math.abs(a - c) <= t;

  /* ---- 2D ---- */
  await clean(); await run('CIRCLE', '0,0', '5', 'THREAD', '5,0', ''); let l = await list();
  check('end view: circle, thin arc, size', l.length === 3 && l.some((e) => e.type === 'arc' && e.layer === 'THREAD' && near(e.r, 4.08, 0.01)) && l.some((e) => e.text === 'M10x1.5'), JSON.stringify(l)); await run('U'); check('one undo takes the thread away', (await list()).length === 1);
  await clean(); await run('CIRCLE', '0,0', '4.25', 'THREAD', 'Kind', '4.25,0', ''); l = await list(); check('end view of a tapped hole', l.some((e) => e.type === 'circle' && e.r === 4.25) && l.some((e) => e.type === 'arc' && near(e.r, 5, 1e-6)));
  await clean(); await run('THREAD', 'Size', '1/2-13 UNC', '0,0', '40,0', ''); l = await list(); check('side view with the size as a dimension', l.some((e) => e.type === 'dim' && /1\/2-13 UNC/.test(e.text)) && l.filter((e) => e.layer === 'THREAD').length === 2 && l.some((e) => e.layer === 'CENTER'));
  await clean(); await run('PLINE', '0,5', '0,-5', '60,-5', '60,5', 'C', 'THREAD', 'Length', '25', '0,0', '10,0', ''); l = await list(); check('a drawn rod only gets the thread', l.filter((e) => e.type === 'pline').length === 1 && l.filter((e) => e.layer === 'THREAD').length === 2 && l.some((e) => /M10x1.5/.test(e.text || '')), JSON.stringify(l));
  await clean(); await run('THREAD', 'Size', 'M10', 'Look', '0,0', '30,0', ''); l = await list(); check('side view with teeth', l.filter((e) => e.type === 'pline').length === 2 && l.filter((e) => e.layer === 'THREAD').length > 30);

  /* ---- 3D ---- */
  await clean(); await run('CYLINDER', '0,0', '5', '20', 'BOX', '20,-15', '60,15', '20', 'CHPROP', 'ALL', '', 'C', '1', ''); await ev(() => View3D.setView('SW Isometric')); await page.waitForTimeout(500); await said(); await run('THREAD', '5,0,19'); let s = await said(); await run(''); l = await list(); const rod = l.find((e) => e.op === 'thread');
  check('thread on a rod by one click', /M10x1.5 cut on the rod, 20/.test(s) && rod && rod.ok, s); check('its volume', rod && rod.v > Math.PI * 4.08 ** 2 * 20 * 0.98 && rod.v < Math.PI * 25 * 20 * 0.95, rod && rod.v); check('it keeps its colour', rod && String(rod.color) === String(l.find((e) => e.op === 'box').color), rod && rod.color);
  await run('U'); l = await list(); check('one undo brings the plain rod back', !l.some((e) => e.op === 'thread') && l.some((e) => near(e.v, Math.PI * 25 * 20, 0.1)));
  await run('REDO'); check('redo', (await list()).some((e) => e.op === 'thread'));
  const back = await ev(() => { const e = WebCAD.doc.entities.find((x) => x.feat && x.feat.op === 'thread'), vol = (n) => Kernel.massProps(Features.build(n)).volume; return [vol(e.feat), vol({ ...e.feat, off: true }), vol({ ...e.feat, L: 10 }), vol({ ...e.feat, base: { ...e.feat.base, h: 30 } }), e.feat.L]; });
  check('history: same again, off, shorter, longer rod', near(back[0], rod.v, 0.5) && near(back[1], Math.PI * 500, 0.1) && back[2] > back[0] + 50 && near(back[3] / back[0], 1.5, 0.05), back.map((v) => v.toFixed(1)).join(' '));
  await said(); await run('THREAD', 'Size', 'M8', 'Kind', '30,0,20', '30,0,20', '12', ''); s = await said(); l = await list(); const box = l.find((e) => e.v > 20000); check('tapped hole in a flat face', /Tapped hole M8x1.25/.test(s) && box && box.ok && near(24000 - box.v, Math.PI * 3.6 ** 2 * 14.5 + 20, 60), s + ' ' + (box && box.v));
  await run('THREAD', 'Size', 'M6', 'Kind', 'Hand', '50,0,20', '50,0,20', '15', ''); s = await said(); l = await list(); check('left-hand stud', /Stud M6x1-LH/.test(s) && l.every((e) => e.ok), s);
  await run('THREAD', 'Size', '1/4 BSW', '0,60,0', '20', ''); s = await said(); check('threaded rod in free space', /Threaded rod 1\/4-20 BSW LH, 20/.test(s) && (await list()).every((e) => e.ok), s);
  await run('THREAD', 'Size', 'M30', '20,0,10', '20,0,10', '5', ''); s = await said(); check('a stud that does not fit into words, not into a crash', !/undefined|TypeError/.test(s), s);

  /* ---- drawings of threaded solids: thin lines and the size, not teeth ---- */
  await clean(); await run('CYLINDER', '0,0', '8', '8', 'CYLINDER', '0,0,8', '5', '30', 'UNION', 'ALL', '', 'THREAD', 'Length', '20', '5,0,37', ''); await said();
  const g = await ev(() => { const e = WebCAD.doc.entities[0], t0 = performance.now(), of = (n, h) => { const q = DrawingViews.viewGeometry([e], Kernel.VIEWS[n], h), thin = q.visible.filter((o) => o.layer === 'THREAD'); return { exact: q.exact, all: q.visible.length, thin: thin.map((o) => o.type) }; }; return { front: of('front', true), top: of('top', true), iso: of('iso_se', false), ms: performance.now() - t0 }; });
  check('front view: two thin lines', g.front.exact && g.front.thin.join() === 'line,line' && g.front.all < 30, JSON.stringify(g.front)); check('top view: a thin three quarter circle', g.top.thin.join() === 'arc'); check('picture: rings', g.iso.thin.length > 8); check('in good time', g.ms < 5000, Math.round(g.ms) + ' ms');
  await run('3DTO2D'); await page.waitForTimeout(1500); if (await ev(() => WebCAD.busy)) await run(''); const dims = await ev(() => JSON.stringify(WebCAD.doc.layouts || {})); check('the sheet tells the thread', /M10x1.5 x 20/.test(dims)); await said(); await run('MODEL'); await page.waitForTimeout(300); await ev(() => View3D.setView('SW Isometric')); await page.waitForTimeout(500);

  /* ---- the pointer shows the thread before the click, and a real click cuts it ---- */
  await clean(); await run('CYLINDER', '0,0', '8', '40'); await ev(() => View3D.zoomExtents()); await page.waitForTimeout(700); await said(); await run('THREAD');
  const c = await ev(() => { const r = View3D.screenRect ? document.getElementById('viewport').getBoundingClientRect() : null; return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }); await page.mouse.move(c.x + 30, c.y + 30); await page.mouse.move(c.x, c.y, { steps: 4 }); await page.waitForTimeout(300);
  const ms = await ev(() => { const f = WebCAD.api.preview; let n = 0, types = '', t0 = performance.now(); for (let k = 0; k < 20; k++) { const a = -2.4 + 0.02 * k, q = f({ x: 8 * Math.cos(a), y: 8 * Math.sin(a), z: 20 }); n += q.length; types = q.map((e) => e.type).join(' '); } return { ms: (performance.now() - t0) / 20, types }; });
  check('the face and the turns show under the pointer', /tint3d|hl3d/.test(ms.types) && (ms.types.match(/hl3d/g) || []).length >= 1, ms.types); check('quickly', ms.ms < 25, ms.ms.toFixed(1) + ' ms');
  await page.mouse.click(c.x, c.y); await page.waitForTimeout(2500); s = await said(); check('a real click on the rod', /M16x2 cut on the rod, 40/.test(s), s); await run('');
  check('no page errors', !errs.length, errs.join(' ')); check('no command left open', !(await ev(() => WebCAD.busy)));
  await b.close(); console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
