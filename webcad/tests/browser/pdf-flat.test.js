// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* PDFTO3D of a turned holder with an insert whose section shows a recess on one side only: a flat, not a groove around the part. With the flat above, below, on a standing
 * section, sized by its depth or across the part, with and without a view from the end; and a hole in one side, which must not become a groove either.
 * The insert has crossed hatching and must stay a part of its own. Run with: node webcad/tests/browser/pdf-flat.test.js */
'use strict';
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const ROOT = path.join(__dirname, '..', '..'), MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm' };
let fails = 0; const check = (n, ok, x = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (x && !ok ? '  ' + x : '')); if (!ok) fails++; }, J = JSON.stringify;
/* my own holder: 62 long, Ø36 with a head of Ø48 from 44 on; insert Ø22 from 14 on, bore Ø11; the flat from 10 to 38 lies 15.6 from the axis */
const G = { L: 62, r: 18, R: 24, h: 44, p: 11, q: 14, b: 5.5, a: 10, e: 38, d: 15.6 };
function inPage(G) {
  const P = (x, y) => ({ x, y }), V = Math.PI / 2;
  IO.download = async (n, d) => { window.__pdf = new Uint8Array(await new Blob([d]).arrayBuffer()); };
  window.fresh = () => { WebCAD.cancelCommand(); WebCAD.api.switchToModel(); WebCAD.selection.clear(); WebCAD.doc.entities = []; WebCAD.api.markDirty(); document.querySelector('#cmdHistory').textContent = ''; };
  window.draw = ({ low = false, standing = false, across = false, end = false, hole = false }) => {
    fresh(); const W = WebCAD, E = [], st = Object.keys(W.doc.dimStyles)[0], { L, r, R, h, p, q, b, a, e, d } = G, s = low ? -1 : 1, turn = (o) => (standing ? Ent.transform(o, [0, 1, -1, 0, 0, 0]) : o), put = (o) => E.push({ id: E.length + 1, layer: '0', ...turn(o) }), line = (x1, y1, x2, y2, o = { lw: 0.5 }) => put({ type: 'line', x1, y1, x2, y2, ...o }), ce = { lw: 0.18, color: 1, lt: 'CENTER' };
    const [m, n] = hole ? [22, 29] : [a, e], f = hole ? p : d;
    for (const z of [1, -1]) {
      if (z === s) { line(0, z * r, m, z * r); line(m, z * r, m, z * f); if (!hole) line(m, z * f, n, z * f); line(n, z * f, n, z * r); line(n, z * r, h, z * r); } else line(0, z * r, h, z * r);
      line(h, z * r, h, z * R); line(h, z * R, L, z * R); line(q, z * p, L, z * p); line(q, z * b, q, z * p);
      const hat = (l, angle) => put({ type: 'hatch', pattern: 'ANSI31', scale: 0.8, angle, loops: [l.map(([x, y]) => P(x, z * y))], lw: 0.18 }), o = [[0, b], [q, b], [q, p], [L, p], [L, R], [h, R], [h, r]];
      if (z === s && hole) { hat([[0, b], [q, b], [q, p], [m, p], [m, r], [0, r]], 0); hat([[n, p], [L, p], [L, R], [h, R], [h, r], [n, r]], 0); } else hat(z === s ? [...o, [n, r], [n, f], [m, f], [m, r], [0, r]] : [...o, [0, r]], 0);
      hat([[q, b], [L, b], [L, p], [q, p]], 0); hat([[q, b], [L, b], [L, p], [q, p]], V);
    }
    line(0, -r, 0, r); line(L, -R, L, R); line(0, -b, L, -b); line(0, b, L, b); line(-4, 0, L + 4, 0, ce);
    if (end) { const X = L + 80, c = Math.sqrt(r * r - d * d); for (const t of [R, b]) put({ type: 'circle', cx: X, cy: 0, r: t, lw: 0.5 }); put({ type: 'circle', cx: X, cy: 0, r, lw: 0.25, lt: 'HIDDEN' }); line(X - c, s * d, X + c, s * d, { lw: 0.25, lt: 'HIDDEN' }); line(X - R - 4, 0, X + R + 4, 0, ce); line(X, -R - 4, X, R + 4, ce); }
    const dm = (x1, y1, x2, y2, ox, oy, rot, text) => put({ type: 'dim', kind: 'lin', x1, y1, x2, y2, ox, oy, rot, h: 2.5, dimstyle: st, text, color: 3, lw: 0.18 });
    dm(0, -R, L, -R, L / 2, -R - 24, 0, '<>'); dm(h, -R, L, -R, L - 9, -R - 10, 0, '<>'); dm(q, -R, L, -R, L / 2, -R - 17, 0, '<>'); dm(0, -r, 0, r, -20, 0, V, 'Ø<>'); dm(0, -b, 0, b, -11, 0, V, 'Ø<>'); dm(L, -p, L, p, L + 9, 0, V, 'Ø<>'); dm(L, -R, L, R, L + 18, 0, V, 'Ø<>');
    dm(m, R, n, R, (m + n) / 2, R + 9, 0, '<>'); dm(0, R, m, R, m / 2, R + 9, 0, '<>'); if (!hole) { if (across) dm(24, -s * r, 24, s * d, -30, 0, V, '<>'); else dm(20, s * d, 20, s * r, 20, s * (r + d) / 2, V, '<>'); }
    W.doc.entities = E; W.doc.nextId = E.length + 1; W.api.markDirty(); W.refreshAll(); W.zoomExtents(); window.__pdf = null; W.submit('EXPORTPDF');
  };
  window.log = () => [...document.querySelector('#cmdHistory').children].map((x) => x.textContent).join('\n');
  /* volumes, and where the matter is missing: the side towards which the centre of the holder does not lie */
  window.parts = () => WebCAD.doc.entities.filter((e) => e.type === 'solid').map((e) => { const s = Kernel.shapeOf(e), m = Kernel.massProps(s), b = s.boundingBox.bounds, c = m.centroid || m.center || m.cog; return { v: m.volume, ok: Kernel.isValid(s), c: c && [0, 1, 2].map((i) => (Array.isArray(c) ? c[i] : [c.x, c.y, c.z][i]) - (b[0][i] + b[1][i]) / 2) }; }).sort((x, y) => y.v - x.v);
}
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] }), { L, r, R, h, p, q, b: i, a, e, d } = G, PI = Math.PI;
  const holder = PI * r * r * h + PI * R * R * (L - h) - PI * i * i * q - PI * p * p * (L - q), seg = (r * r * Math.acos(d / r) - d * Math.sqrt(r * r - d * d)) * (e - a), insert = PI * (p * p - i * i) * (L - q);
  const run = async (list) => {
    const page = await b.newPage({ viewport: { width: 1200, height: 800 } }); page.on('pageerror', (x) => check('no page errors', false, x.message));
    await page.route('https://webcad.test/**', (t) => { const f = path.join(ROOT, decodeURIComponent(new URL(t.request().url()).pathname)); fs.existsSync(f) ? t.fulfill({ contentType: MIME[path.extname(f)] || 'application/octet-stream', body: fs.readFileSync(f) }) : t.fulfill({ status: 404 }); });
    await page.goto('https://webcad.test/index.html'); await page.waitForFunction(() => window.Kernel && Kernel.ok(), null, { timeout: 60000 }); await page.evaluate(inPage, G);
    for (const [name, o] of list) {
      await page.evaluate((x) => draw(x), o); await page.waitForFunction(() => window.__pdf, null, { timeout: 30000 }); await page.evaluate(() => { fresh(); WebCAD.S.projAngle = 'third'; Pdf3D.open(window.__pdf, 'drawing.pdf'); });
      await page.waitForFunction(() => /Compare the part with the drawing before|only the 2D|could not be built|No 3D part|Error: /.test(log()), null, { timeout: 90000 }); const z = await page.evaluate(() => ({ l: parts(), log: log() })), say = J(z.l) + z.log.slice(-900), want = o.hole ? holder : holder - seg;
      check(`${name}: holder and insert have the right volume`, z.l.length === 2 && z.l.every((s) => s.ok) && Math.abs(z.l[0].v / want - 1) < 1e-3 && Math.abs(z.l[1].v / insert - 1) < 1e-3, J([want, insert]) + say);
      if (o.hole) { check(`${name}: said that it was not made`, /differ from 22 to 29: what only one side shows there was not made/.test(z.log), say); continue; }
      const k = o.standing ? 0 : 2, sign = (o.standing ? -1 : 1) * (o.low ? 1 : -1), c = z.l[0] && z.l[0].c; check(`${name}: on the right side`, !!c && Math.sign(c[k]) === sign && Math.abs(c[k]) > 0.05 && Math.abs(c[k ? 0 : 1]) >= 0, say);
      check(`${name}: every size used`, /Sizes on the drawing: 10\. Used for the 3D: 10\./.test(z.log), say); if (!o.end) check(`${name}: said`, /steps in from 10 to 38: it was made as a flat, 2\.4 deep/.test(z.log), say);
    }
  };
  await Promise.all([run([['a flat above', {}], ['a flat below', { low: true }], ['a hole in one side', { hole: true }]]), run([['the section stands', { standing: true }], ['sized across', { across: true }], ['with a view from the end', { end: true }]])]);
  await b.close(); console.log(fails ? `\n${fails} failed` : '\nAll passed'); process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
