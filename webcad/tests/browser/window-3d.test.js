// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* A selection window by click, move, click, with a real mouse, in the 2D and in the 3D view: before a command, while a command asks for objects,
 * and as the crossing window of TRIM. Pressing and dragging still works. Also: INSERT puts the block where it is typed, also beside a line.
 * Run with: node webcad/tests/browser/window-3d.test.js */
'use strict';
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const ROOT = path.join(__dirname, '..', '..'), MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm' };
let fails = 0; const check = (n, ok, x = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (x && !ok ? '  ' + x : '')); if (!ok) fails++; }, J = JSON.stringify;
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });
  const page = await b.newPage({ viewport: { width: 1200, height: 800 } }); page.on('pageerror', (e) => check('no page errors', false, e.message));
  await page.route('https://webcad.test/**', (r) => { const p = path.join(ROOT, decodeURIComponent(new URL(r.request().url()).pathname)); fs.existsSync(p) ? r.fulfill({ contentType: MIME[path.extname(p)] || 'application/octet-stream', body: fs.readFileSync(p) }) : r.fulfill({ status: 404 }); });
  await page.goto('https://webcad.test/index.html'); await page.waitForFunction(() => window.Kernel && Kernel.ok(), null, { timeout: 60000 });
  const ev = (f, a) => page.evaluate(f, a), m = page.mouse, frames = () => ev(() => new Promise((f) => requestAnimationFrame(() => requestAnimationFrame(f))));
  const scene = () => ev(() => { const W = WebCAD; W.cancelCommand(); W.selection.clear(); W.S.osnap = false; W.S.selCycling = false; W.doc.entities = [{ id: 1, type: 'line', x1: 0, y1: 0, x2: 40, y2: 0 }, { id: 2, type: 'line', x1: 0, y1: 20, x2: 100, y2: 20 }, { id: 3, type: 'circle', cx: 80, cy: 50, r: 3 }].map((e) => ({ layer: '0', ...e })); W.doc.nextId = 10; W.api.markDirty(); W.zoomExtents(); for (const t of ['ZOOM', '0.6x']) W.submit(t); }).then(() => page.waitForFunction(() => !View3D.active() || View3D.still(), null, { timeout: 60000, polling: 50 })).then(frames);
  const sel = () => ev(() => [...WebCAD.selection].sort()), ids = () => ev(() => WebCAD.doc.entities.map((e) => e.id).sort((a, b) => a - b));
  for (const v of ['2d', 'Top', 'SE Isometric']) {
    await ev((v) => { if (v === '2d') WebCAD._int.setWorkspace('2d', true); else { WebCAD._int.setWorkspace('3d', false); View3D.setView(v, { instant: true }); } }, v); await scene();
    const at = (x, y) => ev(([x, y, d]) => { if (d) { const r = document.getElementById('cv').getBoundingClientRect(), q = WebCAD._int.w2s({ x, y }); return Array.isArray(q) ? [r.left + q[0], r.top + q[1]] : [r.left + q.x, r.top + q.y]; } const r = document.getElementById('cv3d').getBoundingClientRect(), q = View3D.toScreen([x, y, 0]); return [r.left + q[0], r.top + q[1]]; }, [x, y, v === '2d']);
    const frame = async (...p) => { const q = []; for (const [x, y] of p) q.push(await at(x, y)); const X = q.map((s) => s[0]), Y = q.map((s) => s[1]); return [Math.min(...X) - 10, Math.min(...Y) - 10, Math.max(...X) + 10, Math.max(...Y) + 10]; };
    const two = async (x1, y1, x2, y2) => { await m.move(x1, y1); await m.down(); await m.up(); await m.move((x1 + x2) / 2, (y1 + y2) / 2, { steps: 3 }); await m.move(x2, y2, { steps: 2 }); await frames(); await m.down(); await m.up(); await frames(); };
    const w = await frame([0, 0], [40, 0]);
    await two(...w); check(`${v}: click, move, click from left to right takes what lies inside`, J(await sel()) === '[1]', J(await sel()));
    await ev(() => WebCAD.selection.clear()); const c = await at(80, 50); await two(c[0] + 60, c[1] + 9, c[0], c[1] - 9); check(`${v}: from right to left takes what it touches`, J(await sel()) === '[3]', J(await sel()));
    await ev(() => WebCAD.selection.clear()); await m.move(w[0], w[1]); await m.down(); if (v === '2d') { await m.move(w[2], w[1], { steps: 6 }); await m.move(w[2], w[3], { steps: 6 }); await m.move(w[0], w[3], { steps: 6 }); } else await m.move(w[2], w[3], { steps: 6 }); await m.up(); await frames(); check(`${v}: pressing and dragging still selects`, J(await sel()) === '[1]', J(await sel()));
    await ev(() => WebCAD.selection.clear()); await m.move(w[0], w[1]); await m.down(); await m.up(); await m.move(w[2], w[3], { steps: 3 }); await page.keyboard.press('Escape'); await m.move(w[2] + 5, w[3], { steps: 2 }); await frames(); check(`${v}: Esc ends the window`, J(await sel()) === '[]', J(await sel()));
    await ev(() => WebCAD.submit('ERASE')); await two(...w); await ev(() => WebCAD.submit('')); check(`${v}: the same while a command asks for objects`, J(await ids()) === '[2,3]', J(await ids()));
    /* TRIM: a crossing window by two clicks on empty ground */
    await scene(); await ev(() => { WebCAD.doc.entities.push({ id: 4, layer: '0', type: 'line', x1: 50, y1: 10, x2: 50, y2: 30 }); WebCAD.api.markDirty(); WebCAD.submit('TRIM'); WebCAD.submit(''); }); await frames(); const t = await at(75, 20); await two(t[0] - 14, t[1] - 30, t[0] + 14, t[1] + 30); const said = await ev(() => document.querySelector('#prompt').textContent + [...document.querySelector('#cmdHistory').children].slice(-4).map((e) => e.textContent).join(' / ')); await ev(() => WebCAD.cancelCommand()); const l = await ev(() => WebCAD.doc.entities.filter((e) => e.type === 'line' && e.y1 === 20).map((e) => [e.x1, e.x2].sort((a, b) => a - b))); check(`${v}: TRIM cuts by a window of two clicks`, J(l) === '[[0,50]]', J([l, said]));
    /* a typed point counts as it is; a click still goes to the line beside it */
    await scene(); const r = await ev(() => {
      const W = WebCAD, d = W.doc; W.S.smartPlace = true; d.blocks.QB = { name: 'QB', base: { x: 0, y: 0 }, ents: [{ id: 1, layer: '0', type: 'circle', cx: 0, cy: 0, r: 2 }, { id: 2, layer: '0', type: 'line', x1: 0, y1: 0, x2: 5, y2: 0 }] };
      const put = (...a) => { for (const t of ['INSERT', ...(a.length ? ['QB'] : []), ...a]) W.submit(t); W.cancelCommand(); const e = d.entities[d.entities.length - 1]; return e.type === 'insert' ? [e.x, e.y, +(e.rot || 0).toFixed(6)] : e.type; };
      return { typed: put('30,1'), turned: put('Rotate', '90', '10,1.5'), from: put('FROM', '20,0', '@3,1'), smart: W.S.smartPlace };
    });
    check(`${v}: INSERT puts the block exactly where it is typed, also beside a line`, J(r) === J({ typed: [30, 1, 0], turned: [10, 1.5, 1.570796], from: [23, 1, 0], smart: true }), J(r));
    await scene(); const k = await at(60, 20), n = await ev(() => { WebCAD.submit('INSERT'); WebCAD.submit('QB'); return WebCAD.doc.entities.length; }); await m.move(k[0], k[1] - 9, { steps: 2 }); await frames(); await m.down(); await m.up(); await frames(); const q = await ev((n) => { WebCAD.cancelCommand(); const e = WebCAD.doc.entities[n]; return e && [e.type, +e.y.toFixed(3)]; }, n); check(`${v}: a click beside a line still lines the block up with it`, J(q) === '["insert",20]', J(q));
  }
  await b.close(); console.log(fails ? `\n${fails} FAILED` : '\nAll passed'); process.exit(fails ? 1 : 0);
})();
