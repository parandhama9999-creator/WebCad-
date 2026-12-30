// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* 3DTO2D: the datums and geometrical tolerances it proposes. The right surfaces, values and datum letters, exact sizes in a frame, free places
 * on the sheet, the class (GDTCLASS), and that a renewed sheet keeps what the user changed or erased.
 * Run with: node webcad/tests/browser/drawing-gdt.test.js */
'use strict';
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const ROOT = path.join(__dirname, '..', '..'), MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm' }, J = JSON.stringify;
let fails = 0; const check = (n, ok, x = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (!ok && x !== '' ? '  ' + (typeof x === 'string' ? x : J(x)) : '')); if (!ok) fails++; };
(async () => {
  const b = await chromium.launch(), page = await b.newPage({ viewport: { width: 1300, height: 850 } });
  page.on('pageerror', (e) => check('no page errors', false, e.message)); page.on('console', (m) => { if (m.type() === 'error' && !/WebGL|GPU|404/.test(m.text())) check('no errors in the console', false, m.text().slice(0, 300)); });
  await page.route('https://webcad.test/**', (r) => { const p = path.join(ROOT, decodeURIComponent(new URL(r.request().url()).pathname)); fs.existsSync(p) ? r.fulfill({ contentType: MIME[path.extname(p)] || 'text/plain', body: fs.readFileSync(p) }) : r.fulfill({ status: 404 }); });
  await page.goto('https://webcad.test/index.html'); await page.waitForFunction(() => window.Kernel && Kernel.ok(), null, { timeout: 60000 });
  await page.evaluate(() => {
    const K = Kernel, B = K.prim, cyl = (x, y, z, r, h) => B.cylinder(x, y, z, r, h), cut = (a, ...t) => t.reduce((s, x) => K.boolean('subtract', s, x), a), add = (a, ...t) => t.reduce((s, x) => K.boolean('union', s, x), a), ring = (n, r, f) => Array.from({ length: n }, (_, i) => f(r * Math.cos(i * 2 * Math.PI / n), r * Math.sin(i * 2 * Math.PI / n)));
    window.parts = {
      /* fills the sheet: little room is left beside the views */
      wide: () => { const pts = [[10, 0], [90, 0], [100, 10], [100, 40], [70, 60], [10, 60], [0, 50], [0, 10]].map(([x, y]) => ({ x, y })); return K.shapeOf({ brep: K.toEnt(K.extrude(K.faceOf({ type: 'pline', closed: true, pts, bulges: pts.map(() => 0) }), 25), 'S').brep }); }, soft: () => { const c = B.box(0, 0, 0, 90, 55, 38); return K.filletEdges(c, 5, K.edgeList(c).map((e) => e.edge)); },
      small: () => cut(B.box(0, 0, 0, 4, 2.5, 0.75), cyl(1, 1, -1, 0.2, 3)),
      plate: () => cut(B.box(0, 0, 0, 160, 90, 14), cyl(15, 15, -1, 4, 20), cyl(145, 15, -1, 4, 20), cyl(15, 75, -1, 4, 20), cyl(145, 75, -1, 4, 20), cyl(70, 45, -1, 11, 20)),
      flange: () => cut(add(cyl(0, 0, 0, 55, 14), cyl(0, 0, 14, 22, 32)), cyl(0, 0, -1, 9, 60), ...ring(6, 40, (x, y) => cyl(x, y, -1, 4, 30))),
      shaft: () => add(cyl(0, 0, 0, 21, 34), cyl(0, 0, 34, 13, 47)), ball: () => B.sphere(0, 0, 0, 20),
      groove: () => cut(add(cyl(0, 0, 0, 21, 34), cyl(0, 0, 34, 13, 47)), cut(cyl(0, 0, 60, 20, 3), cyl(0, 0, 59, 11, 5))),
      /* a hole whose distance is also the height of a step: that size cannot be an exact one */
      shared: () => cut(add(B.box(0, 0, 0, 110, 70, 16), B.box(0, 0, 16, 30, 70, 50)), cyl(30, 35, -1, 3, 10), cyl(80, 35, -1, 5, 30)),
    };
    window.put = (names, units = '') => { WebCAD.cancelCommand(); WebCAD.api.switchToModel(); WebCAD.selection.clear(); WebCAD.S.projAngle = 'first'; WebCAD.doc.units = units; WebCAD.doc.layouts = WebCAD.doc.layouts.slice(0, 2); WebCAD.doc.blocks = {}; let id = 1; WebCAD.doc.entities = names.map((n) => ({ ...K.toEnt(parts[n](), 'Part'), id: id++, layer: '0' })); WebCAD.doc.nextId = 100; document.querySelector('#cmdHistory').textContent = ''; };
    window.last = () => WebCAD.doc.layouts[2]; window.gd = (k) => last().ents.find((e) => e.auto3d === k);
    window.sheet = () => {
      const L = last(), F = L.ents.filter((e) => e.type === 'gdtol'), D = L.ents.filter((e) => e.type === 'datum'), [W, H] = Object.entries(Commands.SHEETS).find(([k]) => Commands.paperName(k) === L.paper)[1], boxes = [], clash = [];
      for (const e of F.concat(D)) { const q = Ent.prims({ ...e, leader: null }).flatMap((p) => (p.k === 'seg' ? [p.a, p.b] : p.k === 'tri' ? p.pts : [])); boxes.push({ s: e.auto3d, x1: Math.min(...q.map((p) => p.x)), x2: Math.max(...q.map((p) => p.x)), y1: Math.min(...q.map((p) => p.y)), y2: Math.max(...q.map((p) => p.y)) }); }
      const lie = []; for (const v of L.ents.filter((e) => /^view (front|plan|side)/.test(e.auto3d || ''))) { const q = WebCAD.doc.blocks[v.name].ents.flatMap((e) => (e.type === 'line' ? [[e.x1, e.y1], [e.x2, e.y2]] : [])).map(([x, y]) => [v.x + x * v.sx, v.y + y * v.sy]); const r = { x1: Math.min(...q.map((p) => p[0])), x2: Math.max(...q.map((p) => p[0])), y1: Math.min(...q.map((p) => p[1])), y2: Math.max(...q.map((p) => p[1])) }; for (const p of boxes) if (/^gd face/.test(p.s) && p.x1 < r.x2 && p.x2 > r.x1 && p.y1 < r.y2 && p.y2 > r.y1) lie.push(`${p.s} on the part`); }
      clash.push(...lie); for (const e of L.ents) if (e.auto3d && (e.type === 'dim' || e.type === 'leader')) for (const p of Ent.prims(e)) if (p.k === 'text') { const w = Ent.measure(p.s, p.h, p.font, p.wf || 1), v = Math.abs(p.rot || 0) > 1, a = p.align === 'center' ? w / 2 : p.align === 'right' ? w : 0; boxes.push(v ? { s: p.s, t: 1, x1: p.p.x - p.h, x2: p.p.x, y1: p.p.y - a, y2: p.p.y - a + w } : { s: p.s, t: 1, x1: p.p.x - a, x2: p.p.x - a + w, y1: p.p.y, y2: p.p.y + p.h }); }
      boxes.forEach((p, i) => { if (!p.t && (p.x1 < 20 || p.x2 > W - 10 || p.y1 < 10 || p.y2 > H - 10 || (p.x2 > W - 190 && p.y1 < 46))) clash.push(`${p.s} leaves the frame`); boxes.slice(i + 1).forEach((q) => { if (!(p.t && q.t) && p.x1 < q.x2 - 0.2 && p.x2 > q.x1 + 0.2 && p.y1 < q.y2 - 0.2 && p.y2 > q.y1 + 0.2) clash.push(`${p.s} on ${q.s}`); }); });
      const text = (e) => Ent.prims(e).filter((p) => p.k === 'text').map((p) => p.s).join('');
      return { f: F.map((e) => `${e.sym} ${e.dia ? 'Ø' : ''}${e.tol} ${e.datums.join('')}`.trim()).sort(), d: D.map((e) => e.letter).sort().join(''), exact: L.ents.filter((e) => e.type === 'dim' && e.dimstyle === 'SHEET-EXACT').map(text).sort(), clash, note: L.ents.filter((e) => /^gd note/.test(e.auto3d || '')).map((e) => e.text).join(' '), paper: L.paper, log: document.querySelector('#cmdHistory').textContent };
    };
  });
  const make = async (names, units) => { await page.evaluate(([n, u]) => { put(n, u); WebCAD.submit('3DTO2D'); }, [[].concat(names), units]); await page.waitForFunction(() => WebCAD.api.inLayout(), null, { timeout: 20000 }); await page.waitForTimeout(100); return page.evaluate(() => sheet()); }, says = async (...l) => { await page.evaluate((l) => { for (const c of l) WebCAD.submit(c); }, l); await page.waitForTimeout(400); return page.evaluate(() => sheet()); };

  /* the tables themselves */
  const t = await page.evaluate(() => { const v = AutoGDT.value; return [v.form('H', 10), v.form('K', 10.1), v.form('K', 100), v.form('L', 300.5), v.square('H', 100), v.square('K', 101), v.square('L', 2000), v.square('K', 3001), v.runout('H'), v.runout('K'), v.runout('L'), v.linear('K', 30), v.linear('K', 31), v.linear('H', 121), v.linear('L', 5)]; });
  check('the values of the tables', J(t) === J([0.02, 0.1, 0.2, 1.2, 0.2, 0.6, 2, null, 0.1, 0.2, 0.5, 0.2, 0.3, 0.2, 0.3]), t);
  /* a flat part */
  let r = await make('plate'); check('plate: flatness of A, B square to A, C to both, position of the holes', J(r.f) === J(['Flatness 0.4', 'Perpendicularity 0.4 A', 'Perpendicularity 0.4 AB', 'Position Ø0.6 ABC', 'Position Ø1 ABC']) && r.d === 'ABC', [r.f, r.d]);
  check('… the sizes that locate the holes are framed, the others are not', J(r.exact) === J(['145', '15', '15', '45', '70', '75']), r.exact); check('… nothing lies on anything else', !r.clash.length, r.clash); check('… and the sheet says that they are proposals', /PROPOSAL.*2768-K.*CHECK/.test(r.note) && /2768-m/.test(r.note) && /proposals/.test(r.log), r.note);
  const g = await page.evaluate(() => { const f = gd('gd face z'), d = gd('gd face z datum'), v = last().ents.find((e) => e.auto3d === 'view front'), low = v.y, tri = Ent.prims(d).find((p) => p.k === 'tri').pts, box = Ent.prims(f).filter((p) => p.k === 'seg').slice(0, 4).map((p) => p.a.y); return { on: Math.abs(f.leader.y - low), base: tri.filter((p) => Math.abs(p.y - Math.min(...box)) < 1e-6).length, up: Ent.prims(d).find((p) => p.k === 'text').rot }; });
  check('… the pointer ends on the face, the triangle stands on the frame, the letter upright', g.on < 1e-6 && g.base === 2 && Math.abs(g.up) < 1e-9, g);
  /* round parts */
  r = await make('flange'); check('flange: run-out, squareness and holes to the axis A', J(r.f) === J(['Perpendicularity 0.4 A', 'Position Ø0.6 A', 'Runout 0.2 A', 'Runout 0.2 A']) && r.d === 'A' && J(r.exact) === J(['Ø80 PCD']) && !r.clash.length, r);
  const ax = await page.evaluate(() => { const d = gd('gd datum A'), h = last().ents.filter((e) => e.type === 'dim' && !e.kind && Math.abs((e.rot ? e.ox : e.oy) - (e.rot ? d.x : d.y)) < 1e-6 && [[e.x1, e.y1], [e.x2, e.y2]].some(([x, y]) => Math.abs((e.rot ? y : x) - (e.rot ? d.y : d.x)) < 1e-6)); return h.length; }); check('… the letter of the axis is in line with the dimension of a diameter', ax === 1, ax);
  r = await make('shaft'); check('shaft: the other diameter runs true to A', J(r.f) === J(['Perpendicularity 0.4 A', 'Runout 0.2 A']) && r.d === 'A' && !r.clash.length, r); r = await make('groove'); check('a groove gets no frame of its own', r.f.filter((f) => /Runout/.test(f)).length === 1, r.f);
  r = await make('wide'); check('a part that fills the sheet: every frame stays inside the border', r.f.length === 3 && !r.clash.length, r);
  r = await make('soft'); const clear = await page.evaluate(() => { const f = gd('gd face z'), q = Ent.prims({ ...f, leader: null }).filter((p) => p.k === 'seg').flatMap((p) => [p.a, p.b]); return { top: Math.max(...q.map((p) => p.y)), left: Math.min(...q.map((p) => p.x)), low: f.leader.y }; }); check('a rounded part: the frame of its lower face stays clear of the part', clear.top < clear.low - 0.4, clear);
  /* where nothing can be proposed */
  r = await make('ball'); check('a ball: none, and the reason is told', !r.f.length && !r.d && /No geometrical tolerances/.test(r.log) && !r.note, r); r = await make(['plate', 'shaft']); check('several solids: none, and the reason is told', !r.f.length && /several solids/.test(r.log), r);
  r = await make('shared'); check('a hole that shares its size with a step gets no position, the other one does', r.f.filter((f) => /Position/.test(f)).length === 1 && J(r.exact) === J(['35', '80']), r);
  r = await make('small', 'in'); check('inches: millimetre tables, values in inches', J(r.f) === J(['Flatness 0.0157', 'Perpendicularity 0.0157 A', 'Perpendicularity 0.0157 AB', 'Position Ø0.0157 ABC']) && r.paper === 'ANSI B (Tabloid)' && !r.clash.length, [r.f, r.paper, r.clash]);
  /* the class, on the sheet that is shown */
  await make('plate'); r = await says('GDTCLASS', 'H'); check('GDTCLASS H renews the sheet', J(r.f) === J(['Flatness 0.2', 'Perpendicularity 0.2 A', 'Perpendicularity 0.2 AB', 'Position Ø0.3 ABC', 'Position Ø0.4 ABC']) && /2768-H/.test(r.note) && /2768-f/.test(r.note), r); r = await says('GDTCLASS', 'None'); check('… None takes them away, and the frames of the sizes', !r.f.length && !r.d && !r.exact.length && !r.note, r); r = await make('plate'); check('… also for the next sheet', !r.f.length, r.f); r = await says('GDTCLASS', 'K'); check('… K brings them back', r.f.length === 5 && r.d === 'ABC', r.f);
  await says('GDTCLASS', 'L'); await page.evaluate(() => WebCAD.submit('U')); await page.waitForTimeout(300); r = await page.evaluate(() => sheet()); check('one undo takes the change of class back', r.f.includes('Flatness 0.4'), r.f); await says('GDTCLASS', 'K');
  /* what the user changes stays */
  const u = await page.evaluate(async () => {
    const f = gd('gd face z'), at = [f.x - f.leader.x, f.y - f.leader.y], hole = last().ents.find((e) => e.sym === 'Position' && e.tol === '1').auto3d;
    WebCAD.recordChange(() => { gd('gd face z').tol = '0.05'; gd('gd face z').x += 4; gd('gd face y').tol = '0.1'; const L = last(); L.ents = L.ents.filter((e) => e.auto3d !== 'gd face x' && e.auto3d !== 'gd face x datum'); WebCAD.doc.entities[0] = { ...Kernel.toEnt(Kernel.boolean('subtract', parts.plate(), Kernel.prim.box(-1, 80, -1, 200, 30, 40)), 'Part'), id: 1, layer: '0' }; });
    WebCAD.submit('VIEWUPDATE'); await new Promise((q) => setTimeout(q, 600)); const n = gd('gd face z'); return { tol: n.tol, moved: Math.abs(n.x - n.leader.x - at[0] - 4) + Math.abs(n.y - n.leader.y - at[1]), y: gd('gd face y').tol, gone: !gd('gd face x') && !gd('gd face x datum') && !gd('ext gd face x'), hole: !!gd(hole), json: JSON.parse(WebCAD.json()).layouts[2].ents.filter((e) => e.type === 'gdtol').length };
  }); check('VIEWUPDATE keeps values and places that were changed, and what was erased stays away', u.tol === '0.05' && u.moved < 1e-6 && u.y === '0.1' && u.gone, u); check('they are saved with the drawing', u.json >= 2, u);
  /* a sheet from before: it had no tolerances and gets none by itself */
  await make('plate'); r = await page.evaluate(async () => { const L = last(); delete L.auto3d.gdt; L.ents = L.ents.filter((e) => !/gd /.test(e.auto3d || '')); L.auto3d.made = L.auto3d.made.filter((k) => !/^gd /.test(k)); WebCAD.submit('VIEWUPDATE'); await new Promise((q) => setTimeout(q, 600)); return sheet(); }); check('an older sheet stays without them until GDTCLASS is given', !r.f.length && !r.note, r.f); r = await says('GDTCLASS', 'K'); check('… then it gets them', r.f.length === 5, r.f);
  for (const kind of ['dxf', 'dwg']) {
    await make('plate'); const x = await page.evaluate(async (kind) => {
      const list = (l) => l.filter((e) => e.type === 'gdtol').map((e) => `${e.sym} ${e.tol} ${(e.datums || []).join('')}`.trim()).sort(), a = list(last().ents), dxf = IO.toDXF2000(WebCAD.doc, kind === 'dwg' ? 'AC1032' : '2000'), t = kind === 'dwg' ? await DWG.toDXF(await DWG.fromDXF(dxf, 'AC1032')) : dxf;
      WebCAD.loadText('b.dxf', t, 'b'); await new Promise((q) => setTimeout(q, 500)); const d = WebCAD.doc, all = d.layouts.flatMap((l) => l.ents || []), st = Object.entries(d.dimStyles || {}).find(([k]) => k.toUpperCase() === 'SHEET-EXACT');
      return { bad: /NaN|undefined/.test(dxf), a, b: list(all), frame: !!(st && st[1].frame), exact: all.filter((e) => e.type === 'dim' && String(e.dimstyle).toUpperCase() === 'SHEET-EXACT').length };
    }, kind); check(`saved as ${kind.toUpperCase()} and opened again: the frames and the framed sizes`, !x.bad && J(x.a) === J(x.b) && x.a.length === 5 && x.frame && x.exact === 6, x);
  }
  await b.close(); console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})();
