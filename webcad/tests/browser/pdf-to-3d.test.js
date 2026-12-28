// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* PDFTO3D: the way back from a drawing. Solids are drawn with 3DTO2D, the sheet is written as a PDF, and the PDF is opened: the solid that is read from it
 * must fill the same space as the one the drawing was made of (not only the same volume: a mirrored part has that too).
 * Also: the 2D in real size on its layers, flat parts, balls, pages without lines, one step of undo, and that PDFIMPORT brings true circles.
 * Run with: node webcad/tests/browser/pdf-to-3d.test.js */
'use strict';
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const ROOT = path.join(__dirname, '..', '..'), MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm' };
let fails = 0; const check = (n, ok, x = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (x && !ok ? '  ' + x : '')); if (!ok) fails++; }, J = JSON.stringify;
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });
  const open = async () => {
    const page = await b.newPage({ viewport: { width: 1200, height: 800 } }); page.on('pageerror', (e) => check('no page errors', false, e.message));
    await page.route('https://webcad.test/**', (r) => { const p = path.join(ROOT, decodeURIComponent(new URL(r.request().url()).pathname)); fs.existsSync(p) ? r.fulfill({ contentType: MIME[path.extname(p)] || 'application/octet-stream', body: fs.readFileSync(p) }) : r.fulfill({ status: 404 }); });
    await page.goto('https://webcad.test/index.html'); await page.waitForFunction(() => window.Kernel && Kernel.ok(), null, { timeout: 60000 });
    await page.evaluate(() => {
      const K = Kernel, B = K.prim, cyl = (x, y, z, r, h) => B.cylinder(x, y, z, r, h), cut = (a, ...t) => t.reduce((s, x) => K.boolean('subtract', s, x), a), add = (a, ...t) => t.reduce((s, x) => K.boolean('union', s, x), a), n6 = [0, 1, 2, 3, 4, 5], q = Math.tan(Math.PI / 8);
      const pl = (pts, bulges) => ({ type: 'pline', closed: true, pts: pts.map(([x, y]) => ({ x, y })), bulges: bulges || pts.map(() => 0) }), ex = (e, z, h) => K.placed(K.extrude(K.faceOf(e), h), [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, z, 1]);
      const alongY = (x, z, r, y, h) => K.placed(cyl(0, 0, 0, r, h), [1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0, x, y + h, z, 1]), alongX = (y, z, r, x, h) => K.placed(cyl(0, 0, 0, r, h), [0, 1, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, x, y, z, 1]);
      const box4 = (x, y, w, h, r) => pl([[x + r, y], [x + w - r, y], [x + w, y + r], [x + w, y + h - r], [x + w - r, y + h], [x + r, y + h], [x, y + h - r], [x, y + r]], [0, q, 0, q, 0, q, 0, q]), lie = (s) => K.placed(s, [0, 1, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0, 1]);
      const odd = () => cut(add(cyl(0, 0, 0, 30, 12), cyl(0, 0, 12, 18, 40)), cyl(0, 0, -1, 6, 60), cyl(21, 12, -1, 4, 20), B.box(-40, -40, 30, 40, -12, 60));
      window.parts = {
        /* turned */
        shaft: () => cut(add(cyl(0, 0, 0, 20, 30), cyl(0, 0, 30, 14, 40), B.frustum(0, 0, 70, 14, 12, 2)), cyl(0, 0, -1, 5, 21)),
        sleeve: () => cut(add(cyl(0, 0, 0, 30, 60), B.frustum(0, 0, 60, 20, 18, 2), cyl(0, 0, -8, 45, 8)), cyl(0, 0, -10, 10, 100), cyl(0, 0, 40, 15, 30), ...n6.slice(0, 4).map((i) => cyl(38 * Math.cos(i * Math.PI / 2 + Math.PI / 4), 38 * Math.sin(i * Math.PI / 2 + Math.PI / 4), -10, 3, 20))),
        hex: () => add(ex(pl(n6.map((i) => [15 * Math.cos(i * Math.PI / 3), 15 * Math.sin(i * Math.PI / 3)])), 0, 10), cyl(0, 0, 10, 8, 50)),
        dshaft: () => cut(cyl(0, 0, 0, 15, 60), B.box(-20, 10, -1, 20, 20, 70)), odd, oddLying: () => lie(odd()),
        /* with several views */
        bracket: () => cut(add(B.box(0, 0, 0, 120, 80, 20), B.box(0, 0, 20, 25, 80, 70)), cyl(90, 20, -1, 8, 30), cyl(70, 60, -1, 5, 30)),
        angle: () => cut(add(B.box(0, 0, 0, 100, 60, 15), B.box(0, 0, 15, 100, 15, 70)), alongY(25, 45, 9, -1, 17), alongY(70, 45, 6, -1, 17), cyl(20, 40, -1, 5, 20), cyl(80, 40, -1, 5, 20), B.frustum(20, 40, 10, 5, 11, 6), B.frustum(80, 40, 10, 5, 11, 6)),
        plate: () => cut(B.box(0, 0, 0, 200, 120, 12), cyl(20, 20, -1, 6, 20), cyl(180, 20, -1, 6, 20), cyl(20, 100, -1, 6, 20), cyl(100, 60, -1, 25, 20), cyl(60, 60, 6, 9, 20), cyl(60, 60, -1, 5, 20)),
        pocket: () => cut(B.box(0, 0, 0, 100, 70, 30), ex(box4(15, 15, 50, 40, 8), 12, 30), cyl(82, 35, 10, 7, 30)),
        lug: () => cut(ex(pl([[0, 0], [70, 0], [70, 40], [0, 40]], [0, 1, 0, 0]), 0, 16), cyl(70, 20, -1, 9, 30), B.box(-1, 12, 6, 31, 16, 20)),
        windows: () => cut(B.box(0, 0, 0, 80, 50, 50), B.box(50, -1, 20, 40, 60, 40), B.box(25, -1, 35, 30, 60, 40), alongY(12, 30, 6, -1, 60)),
        blind: () => cut(B.box(0, 0, 0, 60, 40, 30), cyl(20, 20, 12, 5, 30), B.frustum(20, 20, 9, 0.001, 5, 3), alongX(20, 15, 4, 40, 30)),
        rounded: () => { const c = B.box(0, 0, 0, 100, 60, 40); return K.filletEdges(c, 5, K.edgeList(c).map((e) => e.edge)); },
        ball: () => B.sphere(0, 0, 0, 20),
      };
      IO.download = async (n, d) => { window.__pdf = new Uint8Array(await new Blob([d]).arrayBuffer()); };
      window.fresh = () => { WebCAD.cancelCommand(); WebCAD.api.switchToModel(); WebCAD.selection.clear(); WebCAD.doc.layouts = WebCAD.doc.layouts.slice(0, 2); WebCAD.doc.blocks = {}; WebCAD.doc.entities = []; WebCAD.api.markDirty(); document.querySelector('#cmdHistory').textContent = ''; };
      window.put = (n, angle) => { fresh(); WebCAD.S.projAngle = angle; WebCAD.doc.entities = [{ ...K.toEnt(parts[n](), 'Part'), id: 1, layer: '0' }]; WebCAD.doc.nextId = 50; WebCAD.api.markDirty(); };
      /* the part that both solids fill, laid on each other by their boxes */
      window.same = (a, s) => { const lo = (q) => q.boundingBox.bounds[0], d = lo(a).map((v, i) => v - lo(s)[i]), m = K.placed(s, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, ...d, 1]), v = (q) => K.massProps(q).volume; return { a: v(a), b: v(s), both: v(K.boolean('intersect', a, m)) }; };
      window.log = () => [...document.querySelector('#cmdHistory').children].map((e) => e.textContent).join('\n');
    });
    return page;
  };
  const pdfOf = async (page, n, angle) => { await page.evaluate(([n, a]) => { window.__pdf = null; put(n, a); WebCAD.submit('3DTO2D'); }, [n, angle]); await page.waitForFunction(() => WebCAD.api.inLayout(), null, { timeout: 20000 }); await page.waitForTimeout(100); await page.evaluate(() => WebCAD.submit('EXPORTPDF')); await page.waitForFunction(() => window.__pdf, null, { timeout: 10000 }); };
  const read = async (page) => { for (let i = 0; i < 200; i++) { await page.waitForTimeout(150); const q = await page.evaluate(() => ({ done: /Compare the part with the drawing before|only the 2D was made|could not be built|no lines on this page/.test(log()), ask: /page number/.test(document.querySelector('#prompt').textContent) })); if (q.done) break; if (q.ask) await page.evaluate(() => WebCAD.submit('')); } await page.waitForTimeout(150); };
  const back = async (page, n, angle) => {
    await pdfOf(page, n, angle); await page.evaluate(() => { fresh(); WebCAD.S.projAngle = 'first'; Pdf3D.open(window.__pdf, 'drawing.pdf'); }); await read(page).catch(() => {});
    const r = await page.evaluate((n) => { const l = WebCAD.doc.entities.filter((e) => e.type === 'solid'); return { n: l.length, log: log(), ...(l.length === 1 ? { ...same(parts[n](), Kernel.shapeOf(l[0])), ok: Kernel.isValid(Kernel.shapeOf(l[0])) } : {}) }; }, n);
    /* of the block with round edges only the volume is compared: its corners differ a little */ const lim = n === 'rounded' ? 0.001 : 0.0003; check(`${n} (${angle} angle): the solid from the PDF fills the same space`, r.n === 1 && r.ok && Math.abs(r.b / r.a - 1) < lim && (n === 'rounded' || r.both / r.a > 1 - 2 * lim), J(r)); check(`${n} (${angle} angle): no size of its own sheet is called wrong`, !/do not agree with what is drawn/.test(r.log || ''), r.log); return r;
  };
  const jobs = [
    async (page) => { for (const [n, a] of [['shaft', 'first'], ['sleeve', 'third'], ['hex', 'first'], ['odd', 'first'], ['odd', 'third'], ['oddLying', 'first'], ['oddLying', 'third'], ['dshaft', 'first'], ['ball', 'first']]) await back(page, n, a); },
    async (page) => { let r; for (const [n, a] of [['bracket', 'first'], ['bracket', 'third'], ['angle', 'third'], ['plate', 'first'], ['windows', 'first'], ['rounded', 'first']]) r = await back(page, n, a); check('it is said that the solid was checked against the views', /shows every line of the views/.test(r.log), r.log); },
    async (page) => {
      for (const [n, a] of [['pocket', 'first'], ['lug', 'third'], ['blind', 'third']]) await back(page, n, a);
      /* the 2D: real size, layers, and one step of undo */
      await back(page, 'blind', 'first'); const d = await page.evaluate(() => { const l = WebCAD.doc.entities, on = (n) => l.filter((e) => e.layer === n && e.type !== 'solid'), c = l.filter((e) => e.type === 'circle' && e.layer === 'Outline').map((e) => +(2 * e.r).toFixed(2)), k = [...new Set(l.map((e) => e.layer))].sort(); return { c, k, dims: on('Dimensions').filter((e) => e.type === 'text').map((e) => e.text).sort(), hid: on('Hidden').length }; });
      check('the 2D has its circles in real size', d.c.includes(10), J(d)); check('outline, hidden lines, centre lines, dimensions and the sheet lie on layers of their own', ['3D', 'Center', 'Dimensions', 'Hidden', 'Outline', 'Sheet'].every((n) => d.k.includes(n)) && d.hid > 0, J(d.k)); check('the dimension texts are on the layer of the dimensions', d.dims.includes('60') && d.dims.includes('40'), J(d.dims));
      const u = await page.evaluate(async () => { WebCAD.submit('U'); await new Promise((f) => setTimeout(f, 300)); return WebCAD.doc.entities.length; }); check('one step of undo takes all of it back', u === 0, String(u));
      /* PDFIMPORT of the same page: circles, not polygons */
      await page.evaluate(() => { fresh(); CadoraPlus2.importPDF(window.__pdf, 'drawing.pdf'); }); for (let i = 0; i < 25; i++) { await page.waitForTimeout(250); if (await page.evaluate(() => WebCAD.doc.entities.length)) break; await page.evaluate(() => WebCAD.submit('')); }
      const g = await page.evaluate(() => ({ n: WebCAD.doc.entities.length, c: WebCAD.doc.entities.filter((e) => e.type === 'circle').length, layer: [...new Set(WebCAD.doc.entities.map((e) => e.layer))] })); check('PDFIMPORT brings circles as circles, on its layer', g.c > 1 && J(g.layer) === J(['PDF_Geometry']), J(g));
      /* a flat part: one view, the thickness in words */
      const flat = async (words) => { await page.evaluate((words) => { window.__pdf = null; fresh(); const A = WebCAD.api, add = (e) => A.add({ layer: '0', ...e }); add({ type: 'pline', closed: true, pts: [[20, 20], [120, 20], [120, 80], [20, 80]].map(([x, y]) => ({ x, y })), bulges: [0, 0, 0, 0] }); add({ type: 'circle', cx: 40, cy: 40, r: 6 }); add({ type: 'pline', closed: true, pts: [[70, 40], [100, 40], [100, 60], [70, 60]].map(([x, y]) => ({ x, y })), bulges: [0, 1, 0, 1] }); add({ type: 'dim', kind: 'linear', x1: 20, y1: 20, x2: 120, y2: 20, ox: 70, oy: 8, rot: 0 }); add({ type: 'dim', kind: 'linear', x1: 20, y1: 20, x2: 20, y2: 80, ox: 8, oy: 50, rot: Math.PI / 2 }); add({ type: 'text', x: 130, y: 60, h: 3, rot: 0, text: words }); A.markDirty(); WebCAD.submit('EXPORTPDF'); }, words); await page.waitForFunction(() => window.__pdf, null, { timeout: 10000 }).catch(() => {}); await page.evaluate(() => { fresh(); Pdf3D.open(window.__pdf, 'flat.pdf'); }); await read(page).catch(() => {}); return page.evaluate(() => ({ v: WebCAD.doc.entities.filter((e) => e.type === 'solid').map((e) => Kernel.massProps(Kernel.shapeOf(e)).volume), n: WebCAD.doc.entities.length, log: log() })); };
      const want = 5 * (6000 - Math.PI * 36 - 600 - Math.PI * 100); let r = await flat('5 mm THK, MS'); check('a flat part is cut out in the thickness that is written', r.v.length === 1 && Math.abs(r.v[0] / want - 1) < 0.0005, J([want, r])); r = await flat('MS'); check('without a thickness only the 2D comes, and it is said why', r.v.length === 0 && r.n > 4 && /only the 2D was made/.test(r.log), J(r));
      /* a page without lines */
      await page.evaluate(() => { fresh(); const o = ['<</Type/Catalog/Pages 2 0 R>>', '<</Type/Pages/Kids[3 0 R]/Count 1>>', '<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]/Contents 4 0 R/Resources<<>>>>', '<</Length 0>>stream\n\nendstream']; let s = '%PDF-1.4\n'; const at = o.map((q, i) => { const p = s.length; s += `${i + 1} 0 obj${q}endobj\n`; return p; }), x = s.length; s += `xref\n0 5\n0000000000 65535 f \n${at.map((p) => String(p).padStart(10, '0') + ' 00000 n \n').join('')}trailer<</Size 5/Root 1 0 R>>\nstartxref\n${x}\n%%EOF`; Pdf3D.open(new TextEncoder().encode(s), 'scan.pdf'); }); await read(page).catch(() => {}); const e = await page.evaluate(() => ({ n: WebCAD.doc.entities.length, log: log() })); check('a scan is not guessed at: a message says what can be done', e.n === 0 && /scan or a photo/.test(e.log), J(e));
    },
  ];
  await Promise.all(jobs.filter((_, i) => !process.env.JOB || +process.env.JOB === i).map(async (f) => { const page = await open(); try { await f(page); } catch (e) { check('the test ran to its end', false, e.stack || e.message); } await page.close(); }));
  await b.close(); console.log(fails ? `\n${fails} FAILED` : '\nAll passed'); process.exit(fails ? 1 : 0);
})();
