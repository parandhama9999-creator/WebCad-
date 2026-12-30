// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* An open elliptical arc from a DXF stays an ellipse, and the commands that cut, join and offset still work on it: they leave polylines where the arc was cut.
 * Two different arcs of one ellipse are not duplicates of each other. Run with: node webcad/tests/browser/ellipse-arc-edit.test.js */
'use strict';
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const ROOT = path.join(__dirname, '..', '..'), MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm' };
let fails = 0; const check = (n, ok, x = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (x && !ok ? '  ' + x : '')); if (!ok) fails++; }, J = JSON.stringify, near = (a, b, t = 0.3) => Math.abs(a - b) < t;
(async () => {
  const b = await chromium.launch(), page = await b.newPage({ viewport: { width: 1200, height: 800 } }); page.on('pageerror', (e) => check('no page errors', false, e.message));
  await page.route('https://webcad.test/**', (r) => { const p = path.join(ROOT, decodeURIComponent(new URL(r.request().url()).pathname)); fs.existsSync(p) ? r.fulfill({ contentType: MIME[path.extname(p)] || 'application/octet-stream', body: fs.readFileSync(p) }) : r.fulfill({ status: 404 }); });
  await page.goto('https://webcad.test/index.html'); await page.waitForFunction(() => window.WebCAD && WebCAD.api);
  await page.evaluate(() => {
    const ell = (a, b) => ['0', 'ELLIPSE', '8', '0', '10', '0', '20', '0', '30', '0', '11', '40', '21', '0', '31', '0', '40', '0.5', '41', a, '42', b].join('\n'), line = (l) => ['0', 'LINE', '8', '0', '10', l[0], '20', l[1], '11', l[2], '21', l[3]].join('\n');
    window.edit = async (arcs, lines, words) => {
      const W = WebCAD, wait = (n) => new Promise((f) => setTimeout(f, n)); W.cancelCommand(); W.selection.clear();
      const d = IO.fromDXF(['0', 'SECTION', '2', 'ENTITIES', ...arcs.map((a) => ell(...a)), ...lines.map(line), '0', 'ENDSEC', '0', 'EOF'].join('\n')); W.doc.entities = (d.entities || d).map((e, i) => ({ ...e, id: i + 1 })); W.doc.nextId = 50; W.api.markDirty(); W.refreshAll(); W.zoomExtents(); await wait(30);
      for (const w of words) { W.submit(w); await wait(40); } W.cancelCommand(); return W.doc.entities.map((e) => ({ type: e.type, len: Ent.length(e), ...(e.a1 != null ? { a1: e.a1, a2: e.a2 } : {}), leftover: e.type === 'pline' && ('ra' in e || 'a1' in e), box: Ent.bbox(e) }));
    };
  });
  const T = Math.PI, at = (t) => `${40 * Math.cos(t)},${20 * Math.sin(t)}`, run = (arcs, lines, words) => page.evaluate(([a, l, w]) => edit(a, l, w), [arcs, lines, words]), half = 96.884, clean = (r) => r.every((e) => !e.leftover);
  let r = await run([[0, T]], [], []); check('the arc comes in as an ellipse with its two ends', r.length === 1 && r[0].type === 'ellipse' && near(r[0].len, half), J(r));
  r = await run([[0, T]], [], ['BREAK', at(0.6), at(1.2), '']); check('BREAK leaves two pieces, still ellipses', r.length === 2 && clean(r) && r.every((e) => e.type === 'ellipse') && near(r[0].len + r[1].len, 76.79, 0.5), J(r));
  r = await run([[0, T]], [[40, 0, 60, 0]], ['JOIN', 'ALL', '']); check('JOIN with a line', r.length === 1 && clean(r) && r[0].type === 'pline' && near(r[0].len, half + 20), J(r));
  r = await run([[0, T]], [], ['OFFSET', '5', at(1), '0,60', '']); check('OFFSET outwards', r.length === 2 && clean(r) && r[0].type === 'ellipse' && r[1].type === 'pline' && near(r[1].box.y2, 25, 0.1), J(r));
  r = await run([[0, T]], [[0, -5, 0, 40]], ['TRIM', '', 'F', '25,5', '25,30', '', '']); check('TRIM takes the picked piece away up to the edge, the rest stays an ellipse', clean(r) && r.length === 2 && near(r[0].len, 45, 0.01) && r[1].type === 'ellipse' && near(r[1].len, half / 2, 0.01) && near(r[1].box.x2, 0, 1e-6), J(r).slice(0, 600));
  r = await run([[0, T / 2], [T, 1.5 * T]], [], ['OVERKILL', 'ALL', '', '', '']); check('OVERKILL keeps two different arcs of one ellipse', r.length === 2 && near(r[0].len, half / 2) && near(r[1].len, half / 2), J(r));
  await b.close(); console.log(fails ? `\n${fails} failed` : '\nAll passed'); process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
