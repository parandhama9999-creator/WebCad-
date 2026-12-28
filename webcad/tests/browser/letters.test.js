// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* EMBOSS and ENGRAVE: letters on flat and round faces, their place in the feature history, undo and saving.
 * Run with: node webcad/tests/browser/letters.test.js */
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

  /* ---- letters ---- */
  await clean(); await run('BOX', '0,0', '80,30', '10', 'CYLINDER', '40,70', '15', '40'); await ev(() => View3D.setView('SW Isometric')); await page.waitForTimeout(400); await said(); let s, l; await run('EMBOSS', 'CAD 8', 'Height', '10', '40,15,10', '2'); s = await said(); l = await list(); let e = l.find((x) => x.op === 'letters'); const area = await ev(() => LetterShape.size(LetterShape.of({ type: 'text', text: 'CAD 8', h: 10, align: 'left', style: WebCAD.S.textStyle })));
  check('raised letters', /raised 2/.test(s) && e && e.ok && near(e.v - 24000, 2 * area, 0.02 * 2 * area), `${s} ${e && e.v - 24000} ${2 * area}`); check('letters are areas of the right size', area > 40 && area < 200, area);
  await run('U'); await run('ENGRAVE', 'CAD 8', 'Height', '10', '40,15,10', '0.5'); s = await said(); l = await list(); e = l.find((x) => x.op === 'letters'); check('letters cut in', /cut 0.5/.test(s) && e && e.ok && near(24000 - e.v, 0.5 * area, 0.01 * area), s);
  const h = await ev(() => { const x = WebCAD.doc.entities.find((q) => q.feat && q.feat.op === 'letters'); return [Kernel.massProps(Features.build({ ...x.feat, h: 1 })).volume, Kernel.massProps(Features.build({ ...x.feat, off: true })).volume]; }); check('their height can be changed later, also from cut to raised', near(h[0] - 24000, area, 0.02 * area) && near(h[1], 24000, 0.01), h.join(' '));
  await run('ENGRAVE', 'R20', 'Height', '6', '40,55,20', '0.8'); s = await said(); l = await list(); check('letters round a shaft', /cut 0.8/.test(s) && l.every((x) => x.ok) && l.some((x) => x.v < Math.PI * 225 * 40 - 5 && x.v > 28000), s); await run('EMBOSS', 'OK', 'Height', '6', '25,70,30', '1'); s = await said(); check('letters stand on a shaft', /raised 1/.test(s) && (await list()).every((x) => x.ok), s);
  await run('ENGRAVE', 'FAR TOO LONG FOR THIS', 'Height', '6', '55,70,10', '1'); s = await said(); check('too wide for a shaft: told in words', /too wide/.test(s), s);
  await run('EMBOSS', 'అమ్మ Ø', 'Height', '8', '0,-40,0', '3'); s = await said(); l = await list(); check('solid letters in free space, any language', /made as a solid/.test(s) && l.some((x) => x.kind === 'Letters' && x.ok), s);
  await ev(() => { WebCAD.api.add({ type: 'text', text: 'PICK', x: 0, y: -80, h: 5, rot: 0, align: 'left', style: 'Standard', layer: '0' }); }); await run('EMBOSS', '', '1,-79', '100,-40,0', '2'); s = await said(); check('a text of the drawing, which goes into the solid', /2.00 thick made as a solid/.test(s) && !(await list()).some((x) => x.type === 'text'), s);
  const n = (await list()).filter((x) => x.type === 'solid'), again = await ev(() => { const o = IO.fromJSON ? IO.fromJSON(IO.toJSON(WebCAD.doc)) : JSON.parse(JSON.stringify(WebCAD.doc)); return o.entities.filter((q) => q.type === 'solid').map((q) => Kernel.massProps(Kernel.shapeOf(q)).volume); }); check('saved and opened again', again.length === n.length && again.every((v, i) => near(v, n[i].v, 1e-3 * n[i].v)), again.length + ' ' + n.length);
  await run('PLAN'); await page.waitForTimeout(300); await run('EMBOSS'); check('in the 2D view the command says what it needs', /3D view/.test(await said())); check('no page errors', !errs.length, errs.join(' ')); check('no command left open', !(await ev(() => WebCAD.busy)));
  await b.close(); console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
