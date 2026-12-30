// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* PDFTO3D with hexagon heads: drawings of made-up screws are written as PDF by the app and read again. The solid must have the volume and the head of the
 * part that was drawn, however it is shown: end view with chamfer and flange, edges up or flats up, end view from the shank, side view alone, standing, no chamfer.
 * Run with: node webcad/tests/browser/pdf-hexagon.test.js */
'use strict';
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const ROOT = path.join(__dirname, '..', '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm' };
let fails = 0; const ok = (n, v, more = '') => { console.log((v ? 'PASS ' : 'FAIL ') + n + (v ? '' : `  ${more}`)); if (!v) fails++; };
/* af, H: hexagon; d, L: shank; turn: 0 flats up, 30 edges up; end: side the end view is taken from */
const LIST = [
  { name: 'flange, end view on the head', af: 13, H: 6, d: 8, L: 30, turn: 30, cone: 20, end: 'left' }, { name: 'edges up, end view on the head', af: 16, H: 7, d: 9, L: 34, turn: 0, end: 'left' }, { name: 'end view on the shank', af: 16, H: 7, d: 9, L: 34, turn: 30, wash: 22, end: 'right' },
  { name: 'side view alone, three sides', af: 17, H: 8, d: 10, L: 30, turn: 30 }, { name: 'side view alone, two sides', af: 14, H: 6, d: 8, L: 28, turn: 0 }, { name: 'no chamfer', af: 18, H: 8, d: 10, L: 30, turn: 30, plain: true, end: 'left' }, { name: 'standing', af: 16, H: 7, d: 9, L: 34, turn: 30, wash: 22, end: 'left', stand: true }, { name: 'a round head stays round', af: 0, H: 6, d: 8, L: 26, head: 14, end: 'left' },
];
(async () => {
  const b = await chromium.launch(), work = LIST.map((q, i) => [q, i]), one = async () => {
    const page = await b.newPage({ viewport: { width: 1200, height: 800 } }), errs = []; page.on('pageerror', (e) => errs.push(e.message)); await page.route('http://webcad.test/**', (r) => { const p = path.join(ROOT, decodeURIComponent(new URL(r.request().url()).pathname)); fs.existsSync(p) ? r.fulfill({ contentType: MIME[path.extname(p)] || 'application/octet-stream', body: fs.readFileSync(p) }) : r.fulfill({ status: 404, body: '' }); });
    await page.goto('http://webcad.test/index.html'); await page.waitForFunction(() => window.WebCAD && window.AutoStage && window.Pdf3D && typeof Commands !== 'undefined' && !!Commands.defs.PDFTO3D, null, { timeout: 60000 });
    for (;;) {
      const next = work.shift(); if (!next) break; const [q] = next; const r = await page.evaluate(async (q) => {
        if (!Kernel.ok()) await Kernel.load(); const K = Kernel, W = WebCAD, turn = (p) => K.revolveRegion([p.map(([x, y]) => ({ x, y }))], [0, 0], [1, 0], 360), R = q.af / Math.sqrt(3), c30 = Math.tan(Math.PI / 6), w = (q.turn * Math.PI) / 180, small = 0.475 * q.af;
        let s = q.af ? K.extrudeRegion({ pts: Array.from({ length: 6 }, (_, i) => ({ x: R * Math.cos((i * Math.PI) / 3 + w), y: R * Math.sin((i * Math.PI) / 3 + w) })) }, [], q.H).rotate(90, [0, 0, 0], [0, 1, 0]) : turn([[0, 0], [q.H, 0], [q.H, q.head / 2], [0, q.head / 2]]); if (q.af && !q.plain) s = s.intersect(turn([[0, 0], [q.H, 0], [q.H, 2 * R], [(2 * R - small) * c30, 2 * R], [0, small]]));
        const L = q.H + q.L, H = q.wash ? q.wash / 2 : q.cone ? 10 : Math.max(R, q.head ? q.head / 2 : 0); s = s.fuse(turn([[q.H - 1, 0], [L, 0], [L, q.d / 2 - 1], [L - 1, q.d / 2], [q.H - 1, q.d / 2]])); if (q.wash) s = s.fuse(turn([[q.H - 0.5, 0], [q.H + 0.6, 0], [q.H + 0.6, q.wash / 2], [q.H - 0.5, q.wash / 2]])); if (q.cone) s = s.fuse(turn([[q.H - 2.6, 0], [q.H - 2.6, 7], [q.H - 1.5, 10], [q.H, 10], [q.H, 0]]));
        const E = [], put = (e) => E.push({ id: E.length + 1, layer: '0', ...e }), st = Object.keys(W.doc.dimStyles)[0], V = Math.PI / 2, T = (e) => (q.stand ? Ent.transform(e, [0, 1, -1, 0, 0, 0]) : e), c = { lt: 'CENTER', lw: 0.18, color: 1 }, view = (d, m) => { for (const e of K.projectView([s], d, false).visible) put(T({ ...Ent.transform(e, m), lw: 0.5 })); }; view('front', [1, 0, 0, 1, 0, 0]); put(T({ type: 'line', x1: -4, y1: 0, x2: L + 4, y2: 0, ...c }));
        const at = q.end === 'left' ? L + 38 : -30; if (q.end) { view(q.end, [1, 0, 0, 1, at, 0]); put(T({ type: 'line', x1: at - H - 4, y1: 0, x2: at + H + 4, y2: 0, ...c })); put(T({ type: 'line', x1: at, y1: -H - 4, x2: at, y2: H + 4, ...c })); } const dim = (x1, y1, x2, y2, ox, oy, rot, text) => put(T({ type: 'dim', kind: 'lin', x1, y1, x2, y2, ox, oy, rot, h: 2.5, dimstyle: st, ...(text ? { text } : {}), color: 3, lw: 0.18 }));
        dim(0, -H, q.H, -H, q.H / 2, -H - 8, 0); dim(q.H, -H, L, -H, (q.H + L) / 2, -H - 14, 0); dim(L - 8, -q.d / 2, L - 8, q.d / 2, L + 8, 0, V, '%%c<>'); if (q.af && !q.end) put({ type: 'text', x: 0, y: -H - 30, h: 2.5, rot: 0, text: `HEX ${q.af} A/F` });
        W.doc.entities = E; W.doc.nextId = E.length + 1; W.api.markDirty(); W.refreshAll(); W.zoomExtents(); const old = IO.download; let pdf = null; IO.download = async (n, d) => { pdf = new Uint8Array(await new Blob([d]).arrayBuffer()); }; W.submit('EXPORTPDF'); for (let i = 0; i < 80 && !pdf; i++) await new Promise((f) => setTimeout(f, 100)); IO.download = old;
        W.doc.entities = []; W.refreshAll(); W.runGen('PDFTO3D', Pdf3D.run(W.api, pdf, 'demo.pdf')); const t = Date.now(); await new Promise((f) => setTimeout(f, 300)); while (W.busy && Date.now() - t < 60000) await new Promise((f) => setTimeout(f, 150)); W.cancelCommand();
        const got = W.doc.entities.filter((e) => e.type === 'solid').map((e) => { const p = AutoStage.pick([{ mesh: AutoStage.meshOf(e) }], []); return { v: K.massProps(K.shapeOf(e)).volume, part: p.ok ? p.h.part : null, left: p.ok ? p.h.left : [p.why] }; }); return { v: K.massProps(s).volume, got };
      }, q), g = r.got[0], p = g && g.part; ok(`${q.name}: one solid with the volume of the part`, r.got.length === 1 && Math.abs(g.v / r.v - 1) < 0.004, JSON.stringify(r)); ok(`${q.name}: its head`, !!p && (q.af ? p.headShape === 'hex' && Math.abs(p.headD - q.af) < 0.02 : p.headShape === 'round' && Math.abs(p.headD - q.head) < 0.05) && Math.abs(p.flangeD - (q.wash || (q.cone ? 20 : 0))) < 0.05, JSON.stringify(p)); ok(`${q.name}: no holes that are not there`, !!g && !g.left.length, JSON.stringify(g && g.left));
    }
    ok('no error in the page', !errs.length, errs.join(' / ')); await page.close();
  }; await Promise.all([one(), one()]); await b.close(); console.log(fails ? `${fails} failed` : 'All passed'); process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('STOP', e.message); process.exit(1); });
