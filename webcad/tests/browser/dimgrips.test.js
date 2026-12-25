// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Dimension grips browser test: radius / diameter dimensions have arrow, text and centre grips,
 * an arrow beyond the measured arc gets an extension arc, angular and arc length dimensions
 * have grips on their definition points, transforms keep the arc span.
 * Run with: node webcad/tests/browser/dimgrips.test.js */
'use strict';
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const ROOT = path.join(__dirname, '..', '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm' };
let fails = 0; const check = (n, ok, x = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (x ? '  ' + x : '')); if (!ok) fails++; };
const near = (a, b, t = 1e-6) => Math.abs(a - b) < t;
(async () => {
  const b = await chromium.launch(); const page = await b.newPage({ viewport: { width: 1400, height: 900 } });
  page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
  await page.route('http://webcad.test/**', (r) => { const p = path.join(ROOT, decodeURIComponent(new URL(r.request().url()).pathname)); fs.existsSync(p) ? r.fulfill({ contentType: MIME[path.extname(p)] || 'application/octet-stream', body: fs.readFileSync(p) }) : r.fulfill({ status: 404, body: '' }); });
  await page.goto('http://webcad.test/index.html'); await page.waitForTimeout(2000);

  // a fillet-like arc: centre (10,10), R9, the top-left quarter (90°..180°)
  const doc = {
    layers: [{ name: '0', color: 7 }],
    entities: [{ id: 1, type: 'arc', layer: '0', cx: 10, cy: 10, r: 9, a1: Math.PI / 2, a2: Math.PI }],
    blocks: {}, currentLayer: '0', nextId: 2,
  };
  await page.evaluate((d) => { window.WebCAD.loadText('dg.json', JSON.stringify(d)); for (const x of ['ZOOM', 'W', '-20,-20', '60,50']) window.WebCAD.submit(x); }, doc);
  await page.waitForTimeout(300);
  const I = (fn, ...a) => page.evaluate(([fn, a]) => window.WebCAD._int[fn](...a), [fn, a]);
  const r = await page.locator('#cv').boundingBox();
  const clickW = async (x, y) => { const s = await I('w2s', { x, y }); await page.mouse.click(r.x + s.x, r.y + s.y); await page.waitForTimeout(120); };

  // DIMRADIUS on the arc, text up-right (so the arrow lands beyond the arc, like the photo)
  await page.evaluate(() => window.WebCAD.submit('DIMRADIUS'));
  await clickW(10 + 9 * Math.cos(2.4), 10 + 9 * Math.sin(2.4));
  await clickW(35, 35);
  const dim = await page.evaluate(() => window.WebCAD.doc.entities.find((e) => e.type === 'dim'));
  check('DIMRADIUS remembers the arc span', dim && near(dim.a1, Math.PI / 2) && near(dim.a2, Math.PI), JSON.stringify(dim));

  const res = await page.evaluate((e) => {
    const g = Ent.grips(e), pr = Ent.prims(e);
    const arcs = pr.filter((p) => p.k === 'arc' && Math.abs(p.r - e.r) < 1e-9);
    return { n: g.length, pts: g.map((q) => [q.x, q.y]), arcs };
  }, dim);
  check('radius dimension has 3 grips (arrow, text, centre)', res.n === 3, JSON.stringify(res.pts));
  const ang = Math.atan2(dim.oy - 10, dim.ox - 10);
  check('arrow grip sits on the circle toward the text', near(res.pts[0][0], 10 + 9 * Math.cos(ang)) && near(res.pts[0][1], 10 + 9 * Math.sin(ang)));
  check('an extension arc continues the arc to the arrow', res.arcs.length === 1 && res.arcs[0].a1 < ang && res.arcs[0].a2 > ang && res.arcs[0].a2 < Math.PI / 2, JSON.stringify(res.arcs));

  const moved = await page.evaluate((e) => {
    const g = Ent.grips(e), t1 = JSON.parse(JSON.stringify(e)), t2 = JSON.parse(JSON.stringify(e)), t3 = JSON.parse(JSON.stringify(e));
    g[0].move(t1, { x: 10 - 50, y: 10 + 50 });           // arrow grip toward up-left (135°)
    g[2].move(t3, { x: 20, y: 30 });                      // centre grip: whole dimension moves
    const inside = { ...t1 }; const pr = Ent.prims(inside).filter((p) => p.k === 'arc' && Math.abs(p.r - e.r) < 1e-9);
    return { t1, t3, extArcs: pr.length };
  }, dim);
  const d0 = Math.hypot(dim.ox - 10, dim.oy - 10), a1 = Math.atan2(moved.t1.oy - 10, moved.t1.ox - 10);
  check('dragging the arrow grip turns the dimension, text keeps its distance', near(a1, 3 * Math.PI / 4) && near(Math.hypot(moved.t1.ox - 10, moved.t1.oy - 10), d0));
  check('arrow inside the arc span: no extension arc', moved.extArcs === 0);
  check('centre grip moves the whole dimension', near(moved.t3.x1, 20) && near(moved.t3.y1, 30) && near(moved.t3.ox, dim.ox + 10) && near(moved.t3.oy, dim.oy + 20) && near(moved.t3.a1, Math.PI / 2));

  // transform: rotate 90° about the centre keeps the span
  const rot = await page.evaluate((e) => Ent.transform(e, G.mRotate({ x: 10, y: 10 }, Math.PI / 2)), dim).catch((err) => ({ err: err.message }));
  check('rotate keeps the arc span (turned by 90°)', rot && !rot.err && near(G_norm(rot.a1), Math.PI) && near(G_norm(rot.a2), 3 * Math.PI / 2), JSON.stringify(rot));

  // real mouse press-drag-release on the arrow grip rotates the radius dimension on canvas
  const ang0 = Math.atan2(dim.oy - 10, dim.ox - 10);
  await page.evaluate((id) => { window.WebCAD.api.setSelection([id]); window.WebCAD._int.refreshAll && window.WebCAD._int.refreshAll(); }, dim.id);
  await page.waitForTimeout(120);
  const g0s = await I('w2s', { x: 10 + 9 * Math.cos(ang0), y: 10 + 9 * Math.sin(ang0) });
  const dstS = await I('w2s', { x: 10 - 14, y: 10 + 14 });
  await page.mouse.move(r.x + g0s.x, r.y + g0s.y);
  await page.mouse.down();
  await page.mouse.move(r.x + dstS.x, r.y + dstS.y, { steps: 6 });
  await page.mouse.up();
  await page.waitForTimeout(150);
  const dragged = await page.evaluate((id) => window.WebCAD.doc.entities.find((e) => e.id === id), dim.id);
  const angDragged = Math.atan2(dragged.oy - 10, dragged.ox - 10);
  check('mouse press-drag-release on arrow grip turns the radius dimension', near(angDragged, 3 * Math.PI / 4, 0.15), `ang=${angDragged.toFixed(3)}`);
  await page.keyboard.press('Escape');
  await page.evaluate(() => window.WebCAD.api.setSelection([]));

  // diameter: 4 grips
  const dia = await page.evaluate(() => Ent.grips({ type: 'dim', kind: 'dia', x1: 0, y1: 0, r: 5, ox: 10, oy: 0 }).map((q) => [q.x, q.y]));
  check('diameter dimension has 4 grips (two arrows, text, centre)', dia.length === 4 && near(dia[0][0], 5) && near(dia[1][0], -5), JSON.stringify(dia));
  // circle (no span): never an extension arc
  const circ = await page.evaluate(() => Ent.prims({ type: 'dim', kind: 'dia', x1: 0, y1: 0, r: 5, ox: 10, oy: 3 }).filter((p) => p.k === 'arc').length);
  check('diameter of a circle draws no extension arc', circ === 0);

  // angular: grips on both line points
  const ag = await page.evaluate(() => {
    const e = { type: 'dim', kind: 'ang', vx: 0, vy: 0, x1: 10, y1: 0, x2: 0, y2: 10, ox: 7, oy: 7 };
    const g = Ent.grips(e), t = JSON.parse(JSON.stringify(e)); g[2].move(t, { x: 0, y: 20 });
    return { n: g.length, t };
  });
  check('angular dimension has 7 grips (arc middle, both line points, vertex, both arc ends, text)', ag.n === 7, String(ag.n));
  check('angular line-point grip changes only that point', ag.t.x2 === 0 && ag.t.y2 === 20 && ag.t.x1 === 10);
  const agEnds = await page.evaluate(() => {
    const e = { type: 'dim', kind: 'ang', vx: 0, vy: 0, x1: 10, y1: 0, x2: 0, y2: 10, ox: 7, oy: 7 };
    const g = Ent.grips(e), r = Math.hypot(7, 7), t = JSON.parse(JSON.stringify(e)); g[4].move(t, { x: 20, y: 0 });
    return { mid: [g[0].x, g[0].y], e1: [g[4].x, g[4].y], e2: [g[5].x, g[5].y], r, t, val: Ent.dimValue(t) };
  });
  check('angular: grips at both arc ends and at the arc middle',
    near(agEnds.e1[0], agEnds.r) && near(agEnds.e1[1], 0) && near(agEnds.e2[0], 0) && near(agEnds.e2[1], agEnds.r) && near(agEnds.mid[0], 7) && near(agEnds.mid[1], 7), JSON.stringify(agEnds));
  check('angular: dragging an arc-end grip changes the arc radius, not the angle', near(Math.hypot(agEnds.t.ox, agEnds.t.oy), 20) && near(agEnds.val, 90), JSON.stringify(agEnds.t));

  // linear / aligned: grips at both ends of the dimension line and at its middle (plus the two definition points)
  const ld = await page.evaluate(() => {
    const e = { type: 'dim', x1: 0, y1: 0, x2: 40, y2: 0, ox: 37, oy: -12, rot: 0 };
    const g = Ent.grips(e), t = JSON.parse(JSON.stringify(e)); g[3].move(t, { x: 2, y: -20 });
    const sn = Ent.snaps(e).map((s) => [s.x, s.y, s.k]);
    return { n: g.length, pts: g.map((q) => [q.x, q.y]), t, val: Ent.dimValue(t), sn };
  });
  check('linear dimension has 6 grips (two points, line midpoint, two line ends, text)', ld.n === 6, String(ld.n));
  check('linear: grips at both dimension-line ends and at its midpoint', JSON.stringify(ld.pts.slice(2, 5)) === JSON.stringify([[20, -12], [0, -12], [40, -12]]), JSON.stringify(ld.pts));
  check('linear: dragging a dimension-line end moves the dimension line, the value stays', near(ld.t.oy, -20) && near(ld.val, 40) && ld.t.x1 === 0 && ld.t.x2 === 40, JSON.stringify(ld.t));
  const has = (x, y, k) => ld.sn.some((q) => near(q[0], x) && near(q[1], y) && q[2] === k);
  check('linear: object snap to both dimension-line ends (END) and its midpoint (MID)', has(0, -12, 'end') && has(40, -12, 'end') && has(20, -12, 'mid'), JSON.stringify(ld.sn));
  const al2 = await page.evaluate(() => { const g = Ent.grips({ type: 'dim', x1: 0, y1: 0, x2: 30, y2: 40, ox: -8, oy: 6 }); return g.slice(2, 5).map((q) => [+q.x.toFixed(6), +q.y.toFixed(6)]); });
  check('aligned: grips at both ends and the middle of the slanted dimension line', JSON.stringify(al2) === JSON.stringify([[7, 26], [-8, 6], [22, 46]]), JSON.stringify(al2));

  // circle: quadrant grips are rhombi, the centre grip stays a square
  const cq = await page.evaluate(() => Ent.grips({ type: 'circle', cx: 0, cy: 0, r: 5 }).map((q) => q.shape || 'square'));
  check('circle: centre grip square, the four quadrant grips rhombus-shaped', JSON.stringify(cq) === JSON.stringify(['square', 'diamond', 'diamond', 'diamond', 'diamond']), JSON.stringify(cq));
  // arc length: end grips slide along the arc
  const al = await page.evaluate(() => {
    const e = { type: 'dim', kind: 'arcl', cx: 0, cy: 0, r: 10, a1: 0, a2: Math.PI / 2, ox: 9, oy: 9 };
    const g = Ent.grips(e), t = JSON.parse(JSON.stringify(e)); g[1].move(t, { x: -5, y: 5 });
    return { n: g.length, a2: t.a2, r: t.r };
  });
  check('arc length dimension has 5 grips (incl. text), end grip slides along the arc', al.n === 5 && near(al.a2, 3 * Math.PI / 4) && al.r === 10, JSON.stringify(al));

  // AI-created radius dimension uses the centre fields the drawing code reads
  const aiDim = await page.evaluate(() => { try { const p = Ent.prims({ type: 'dim', kind: 'rad', x1: 0, y1: 0, r: 4, ox: 8, oy: 0 }); return p.every((q) => !JSON.stringify(q).includes('null')); } catch (e) { return false; } });
  check('radius dimension prims are finite', aiDim);

  // polyline with a filleted corner: DIMRADIUS picks the arc segment; DIM does too
  const tq = Math.tan(Math.PI / 8);
  await page.evaluate((tq) => { const W = window.WebCAD; W.doc.entities.push({ id: 50, type: 'pline', layer: '0', pts: [{ x: 0, y: 30 }, { x: 20, y: 30 }, { x: 25, y: 35 }, { x: 25, y: 45 }], bulges: [0, tq, 0], closed: false }); W._int.refreshAll && W._int.refreshAll(); }, tq);
  // arc of that bulge: from (20,30) to (25,35) ccw, centre (20,35), r 5
  await page.evaluate(() => window.WebCAD.submit('DIMRADIUS'));
  await clickW(20 + 5 * Math.cos(-Math.PI / 4), 35 + 5 * Math.sin(-Math.PI / 4));
  await clickW(40, 20);
  const pd = await page.evaluate(() => window.WebCAD.doc.entities.filter((e) => e.type === 'dim').pop());
  check('DIMRADIUS on a polyline arc segment', pd && near(pd.r, 5, 1e-6) && near(pd.x1, 20) && near(pd.y1, 35) && pd.a1 != null, JSON.stringify(pd));
  const sa = await page.evaluate(() => [Ent.segAt(window.WebCAD.doc.entities.find((e) => e.id === 50), { x: 10, y: 30.2 }).type, Ent.segAt(window.WebCAD.doc.entities.find((e) => e.id === 50), { x: 23.6, y: 31.4 }).type]);
  check('segAt: line segment / arc segment of a polyline', sa[0] === 'line' && sa[1] === 'arc', JSON.stringify(sa));

  // JOIN a polyline that has an arc with a line touching its end (used to throw)
  const joined = await page.evaluate(() => {
    const W = window.WebCAD; W.doc.entities.push({ id: 60, type: 'line', layer: '0', x1: 25, y1: 45, x2: 25, y2: 48 });
    const errs = []; const oe = window.onerror; window.onerror = (m) => { errs.push(m); };
    W.submit('JOIN'); W._int.step([50, 60]);
    window.onerror = oe;
    const pl = W.doc.entities.filter((e) => e.type === 'pline');
    return { n: pl.length, pts: pl[0] && pl[0].pts.length, bul: pl[0] && pl[0].bulges, line: W.doc.entities.some((e) => e.id === 60), errs };
  }).catch((e) => ({ err: e.message }));
  check('JOIN polyline-with-arc + line works', joined.n === 1 && !joined.line && joined.pts === 5 && joined.bul && joined.bul.some((x) => Math.abs(x - tq) < 1e-6), JSON.stringify(joined));

  // angular dimension: the text can be dragged by its own grip; the arc then runs whole
  const angT = await page.evaluate(() => {
    const e = { type: 'dim', kind: 'ang', vx: 0, vy: 0, x1: 10, y1: 0, x2: 0, y2: 10, ox: 7, oy: 7, dimstyle: window.WebCAD.S.dimStyle };
    const g = Ent.grips(e), tg = g[g.length - 1], t = JSON.parse(JSON.stringify(e));
    tg.move(t, { x: 20, y: 20 });
    const before = Ent.prims(e).filter((p) => p.k === 'arc').length, after = Ent.prims(t).filter((p) => p.k === 'arc').length;
    const txt = Ent.prims(t).filter((p) => p.k === 'text');
    const cx = txt.reduce((m, p) => m + p.p.x, 0) / (txt.length || 1), cy = txt.reduce((m, p) => m + p.p.y, 0) / (txt.length || 1);
    const m2 = Ent.transform(t, [1, 0, 0, 1, 5, 7]);
    const dup = Ent.transform(t, [1, 0, 0, 1, 0, 0]);
    return { tp: [t.tpx, t.tpy], before, after, cx, cy, mv: [m2.tpx, m2.tpy], keep: dup.tpx === t.tpx, ox: t.ox, oy: t.oy };
  });
  check('angular text grip sets the text position', near(angT.tp[0], 20) && near(angT.tp[1], 20), JSON.stringify(angT));
  check('angular text moves to the dragged place and the arc is not left unchanged', Math.hypot(angT.cx - 20, angT.cy - 20) < 6 && near(angT.ox, 7) && near(angT.oy, 7), JSON.stringify(angT));
  check('angular text position follows a move and a transform', near(angT.mv[0], 25) && near(angT.mv[1], 27) && angT.keep);

  // a radius dimension imported from DXF learns its arc, so the line is carried round to it
  const imp = await page.evaluate(() => {
    const dxf = ['0','SECTION','2','ENTITIES',
      '0','ARC','8','0','10','10','20','10','30','0','40','9','50','90','51','180',
      '0','DIMENSION','8','0','2','*D1','70','4','10','10','20','10','30','0','11','-10','21','30','31','0','15','10','25','19','35','0','1','<>',
      '0','ENDSEC','0','EOF'].join('\n');
    const d = IO.fromDXF(dxf);
    const dim = d.entities.find((e) => e.type === 'dim');
    return dim ? { a1: dim.a1, a2: dim.a2, kind: dim.kind, arcs: Ent.prims(dim).filter((p) => p.k === 'arc').length } : null;
  });
  check('imported radius dimension learns the arc it measures', imp && imp.kind === 'rad' && near(imp.a1, Math.PI / 2, 1e-3) && near(imp.a2, Math.PI, 1e-3), JSON.stringify(imp));

  await page.screenshot({ path: path.join(require('os').tmpdir(), 'webcad-dimgrips.png') });
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
  await b.close(); process.exit(fails ? 1 : 0);
})();
function G_norm(a) { const T = Math.PI * 2; a %= T; return a < 0 ? a + T : a; }
