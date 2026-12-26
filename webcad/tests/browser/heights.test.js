// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Heights and directions in DXF and DWG: every kind of object at a height, moved, turned, facing down, upright or slanting is written
 * where it lies in space, for other programs too, and read again at the same place; what other programs write (elevation, z, extrusion
 * direction, contents of blocks, the height scale of a reference) is read where it lies. In plan a drawing with heights works exactly
 * as a flat one: the same commands, snaps, grips and dimensions give the same plan. PLINE lies at the typed height, and RECTANG
 * follows the axes of the user's coordinate system.
 * Run with: node webcad/tests/browser/heights.test.js */
'use strict';
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const ROOT = path.join(__dirname, '..', '..'), MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm' };
let fails = 0; const J = JSON.stringify, check = (n, ok, x = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (x && !ok ? '  ' + (typeof x === 'string' ? x : J(x)).slice(0, 900) : '')); if (!ok) fails++; };

/* small files as other CAD programs write them */
const G = (...a) => a.join('\n') + '\n';
const wrap = (ents, blocks = '', v = 'AC1015', header = '') => G(0, 'SECTION', 2, 'HEADER', 9, '$ACADVER', 1, v) + header + G(0, 'ENDSEC') + (blocks ? G(0, 'SECTION', 2, 'BLOCKS') + blocks + G(0, 'ENDSEC') : '') + G(0, 'SECTION', 2, 'ENTITIES') + ents + G(0, 'ENDSEC', 0, 'EOF');
const E = {
  line: (z, z2 = z) => G(0, 'LINE', 8, '0', 10, 1, 20, 2, 30, z, 11, 11, 21, 2, 31, z2),
  circle: (z, n = '') => G(0, 'CIRCLE', 8, '0', 10, 5, 20, 6, 30, z, 40, 3) + n,
  arc: (z, n = '') => G(0, 'ARC', 8, '0', 10, 5, 20, 6, 30, z, 40, 3, 50, 0, 51, 90) + n,
  point: (z) => G(0, 'POINT', 8, '0', 10, 5, 20, 6, 30, z),
  text: (z, n = '') => G(0, 'TEXT', 8, '0', 10, 5, 20, 6, 30, z, 40, 2, 1, 'ABC') + n,
  mtext: (z, n = '') => G(0, 'MTEXT', 8, '0', 10, 5, 20, 6, 30, z, 40, 2, 41, 20, 71, 1, 1, 'ABC') + n,
  lw: (z, n = '') => G(0, 'LWPOLYLINE', 8, '0', 90, 3, 70, 1, 38, z, 10, 0, 20, 0, 10, 10, 20, 0, 42, 0.5, 10, 10, 20, 5) + n,
  pl: (z, n = '') => G(0, 'POLYLINE', 8, '0', 66, 1, 10, 0, 20, 0, 30, z, 70, 1) + n + [[0, 0], [10, 0], [10, 5]].map((p) => G(0, 'VERTEX', 8, '0', 10, p[0], 20, p[1], 30, z)).join('') + G(0, 'SEQEND'),
  ell: (z, n = '') => G(0, 'ELLIPSE', 8, '0', 10, 5, 20, 6, 30, z, 11, 4, 21, 0, 31, 0, 40, 0.5, 41, 0, 42, 6.283185307179586) + n,
  spl: (z) => G(0, 'SPLINE', 8, '0', 70, 8, 71, 3, 72, 8, 73, 4, 40, 0, 40, 0, 40, 0, 40, 0, 40, 1, 40, 1, 40, 1, 40, 1, 10, 0, 20, 0, 30, z, 10, 3, 20, 5, 30, z, 10, 6, 20, 5, 30, z, 10, 9, 20, 0, 30, z),
  solid: (z, n = '') => G(0, 'SOLID', 8, '0', 10, 0, 20, 0, 30, z, 11, 5, 21, 0, 31, z, 12, 0, 22, 5, 32, z, 13, 5, 23, 5, 33, z) + n,
  hatch: (z, n = '') => G(0, 'HATCH', 8, '0', 10, 0, 20, 0, 30, z) + (n || G(210, 0, 220, 0, 230, 1)) + G(2, 'SOLID', 70, 1, 71, 0, 91, 1, 92, 3, 72, 0, 73, 1, 93, 4, 10, 0, 20, 0, 10, 5, 20, 0, 10, 5, 20, 5, 10, 0, 20, 5, 97, 0, 75, 0, 76, 1, 98, 0),
  xline: (z) => G(0, 'XLINE', 8, '0', 10, 5, 20, 6, 30, z, 11, 1, 21, 0, 31, 0),
  insert: (z, n = '') => G(0, 'INSERT', 8, '0', 2, 'B1', 10, 5, 20, 6, 30, z) + n,
  dim: (z) => G(0, 'DIMENSION', 8, '0', 10, 0, 20, 8, 30, z, 11, 5, 21, 9, 31, z, 70, 0, 13, 0, 23, 0, 33, z, 14, 10, 24, 0, 34, z, 3, 'Standard'),
};
const N = (x, y, z) => G(210, x, 220, y, 230, z);

(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });
  const open = async () => {
    const page = await browser.newPage({ viewport: { width: 1300, height: 850 } }); page.on('pageerror', (e) => check('no page errors', false, e.message));
    await page.route('https://webcad.test/**', (r) => { const p = path.join(ROOT, decodeURIComponent(new URL(r.request().url()).pathname)); fs.existsSync(p) ? r.fulfill({ contentType: MIME[path.extname(p)] || 'application/octet-stream', body: fs.readFileSync(p) }) : r.fulfill({ status: 404 }); });
    await page.goto('https://webcad.test/index.html'); await page.waitForFunction(() => window.Kernel && Kernel.ok(), null, { timeout: 60000 }); return page;
  };
  const [files, plan] = await Promise.all([open(), open()]);

  /* ---------- to DXF and DWG and back ---------- */
  const trips = files.evaluate(async () => {
    const c = Math.cos, s = Math.sin, a = 0.5, b = 0.7;
    const planes = { flat: null, raised: Ent.levelPlane(50), moved: { o: { x: 10, y: 20, z: 100 }, x: { x: 1, y: 0, z: 0 }, y: { x: 0, y: 1, z: 0 } }, turned: { o: { x: 10, y: 20, z: 30 }, x: { x: c(a), y: s(a), z: 0 }, y: { x: -s(a), y: c(a), z: 0 } },
      down: { o: { x: 5, y: 6, z: -7 }, x: { x: -1, y: 0, z: 0 }, y: { x: 0, y: 1, z: 0 } }, front: { o: { x: 0, y: -40, z: 3 }, x: { x: 1, y: 0, z: 0 }, y: { x: 0, y: 0, z: 1 } }, right: { o: { x: 33, y: 2, z: 0 }, x: { x: 0, y: 1, z: 0 }, y: { x: 0, y: 0, z: 1 } },
      slant: { o: { x: 1, y: 2, z: 3 }, x: { x: c(a), y: s(a), z: 0 }, y: { x: -s(a) * c(b), y: c(a) * c(b), z: s(b) } } };
    const P = (x, y) => ({ x, y });
    WebCAD.doc.blocks = { ...WebCAD.doc.blocks, FLATB: { base: P(1, 1), ents: [{ type: 'circle', cx: 4, cy: 3, r: 2, layer: '0' }, { type: 'line', x1: 0, y1: 0, x2: 9, y2: 2, layer: '0' }, { type: 'text', x: 1, y: 5, h: 2, text: 'AB', layer: '0' }] },
      TALLB: { base: P(1, 1), ents: [{ type: 'circle', cx: 4, cy: 3, r: 2, layer: '0', plane: Ent.levelPlane(7) }, { type: 'poly3d', pts: [{ x: 0, y: 0, z: 0 }, { x: 5, y: 0, z: 4 }, { x: 5, y: 6, z: 9 }], layer: '0' }, { type: 'arc', cx: 0, cy: 0, r: 4, a1: 0.2, a2: 1.5, layer: '0', plane: planes.front }, { type: 'insert', name: 'FLATB', x: 2, y: 3, z: 4, sx: 2, sy: 2, rot: 0.3, layer: '0' }] } };
    const kinds = { line: { x1: 1, y1: 2, x2: 11, y2: 5 }, circle: { cx: 5, cy: 6, r: 3 }, arc: { cx: 5, cy: 6, r: 3, a1: 0.3, a2: 2 }, ellipse: { cx: 5, cy: 6, ra: 6, rb: 2, rot: 0.4 }, pline: { pts: [P(0, 0), P(10, 0), P(10, 5)], bulges: [0, 0.5, 0], closed: true }, spline: { pts: [P(0, 0), P(3, 5), P(6, 1), P(9, 4)] }, point: { x: 5, y: 6 },
      text: { x: 5, y: 6, h: 2, text: 'ABC', rot: 0.3 }, textc: { type: 'text', x: 5, y: 6, h: 2, text: 'ABC', align: 'center' }, mtext: { x: 5, y: 6, h: 2, w: 30, text: 'ABC DEF', rot: 0.3 }, hatch: { pattern: 'SOLID', loops: [[P(0, 0), P(8, 0), P(8, 5), P(0, 5)]] }, hatch2: { type: 'hatch', pattern: 'ANSI31', scale: 1, angle: 0.2, loops: [[P(0, 0), P(8, 0), P(8, 5), P(0, 5)]] },
      solid2d: { pts: [P(0, 0), P(5, 0), P(5, 5), P(0, 5)] }, xline: { x: 5, y: 6, dx: 0.8, dy: 0.6 }, ray: { x: 5, y: 6, dx: 0.8, dy: 0.6 }, insert: { name: 'FLATB', x: 5, y: 6, sx: 2, sy: 2, rot: 0.4 }, insertm: { type: 'insert', name: 'FLATB', x: 5, y: 6, sx: -1, sy: 1, rot: 0.4 }, tall: { type: 'insert', name: 'TALLB', x: 5, y: 6, sx: 2, sy: 2, rot: 0.4 }, tallz: { type: 'insert', name: 'TALLB', x: 5, y: 6, sx: 2, sy: 2, sz: 3, rot: 0.4 },
      dim: { kind: 'lin', x1: 0, y1: 0, x2: 10, y2: 0, ox: 5, oy: 6, rot: 0, dimstyle: 'Standard', h: 2.5 }, dimal: { type: 'dim', kind: 'lin', x1: 0, y1: 0, x2: 10, y2: 4, ox: 5, oy: 8, dimstyle: 'Standard', h: 2.5 }, dimr: { type: 'dim', kind: 'rad', x1: 5, y1: 5, r: 4, ox: 12, oy: 9, dimstyle: 'Standard', h: 2.5 }, dimang: { type: 'dim', kind: 'ang', vx: 0, vy: 0, x1: 10, y1: 0, x2: 7, y2: 7, ox: 6, oy: 3, dimstyle: 'Standard', h: 2.5 },
      leader: { pts: [P(0, 0), P(5, 5), P(9, 5)], text: 'NOTE', h: 2.5 }, wipeout: { pts: [P(0, 0), P(8, 0), P(8, 5)] }, table: { x: 1, y: 2, rows: [5, 5], cols: [12, 12], th: 2.5, cells: [['A', 'B'], ['C', 'D']], h: 2.5 }, mline: { pts: [P(0, 0), P(10, 0), P(10, 8)], scale: 2 } };
    /* the shape in space: segments, and texts as their boxes */
    const seg = (list) => { const S = []; const put = (k, pl, n) => { if (n && k.type === 'text') return;
      if (k.type === 'poly3d') { const Q = k.pts.map((p) => Ent.spaceOf(pl, p)); for (let i = 1; i < Q.length; i++) S.push([Q[i - 1], Q[i]]); return; }
      if (k.type === 'insert') { if (n < 6) for (const q of Ent.children(k)) put(q, Ent.planeIn(pl, q), n + 1); return; }
      for (const pr of Ent.prims(k)) { if (pr.k === 'text') { const r = Ent.textRect(pr).map((p) => Ent.spaceOf(pl, p)); r.forEach((p, i) => S.push([p, r[(i + 1) % r.length]])); } else for (const l of Ent.tessAll(pr)) { const Q = l.map((p) => Ent.spaceOf(pl, p)); for (let i = 1; i < Q.length; i++) S.push([Q[i - 1], Q[i]]); if (pr.k === 'fill' || pr.k === 'tri') S.push([Q[Q.length - 1], Q[0]]); } } };
      for (const e of list) put(e, Ent.planeIn(null, e), 0); return S.filter(([p, q]) => [p.x, p.y, p.z, q.x, q.y, q.z].every((v) => Math.abs(v) < 1e4)); };
    const far = (A, B) => { let m = 0; if (!A.length || !B.length) return A.length === B.length ? 0 : 1e9; for (const [p, q] of A) for (const t of [0, 0.5, 1]) { const x = p.x + (q.x - p.x) * t, y = p.y + (q.y - p.y) * t, z = p.z + (q.z - p.z) * t; let d = 1e9; for (const [u, v] of B) { const ex = v.x - u.x, ey = v.y - u.y, ez = v.z - u.z, L = ex * ex + ey * ey + ez * ez, k = L ? Math.max(0, Math.min(1, ((x - u.x) * ex + (y - u.y) * ey + (z - u.z) * ez) / L)) : 0; d = Math.min(d, Math.hypot(u.x + ex * k - x, u.y + ey * k - y, u.z + ez * k - z)); if (d < 1e-9) break; } m = Math.max(m, d); } return m; };
    const strip = (t) => { const L = t.split('\n'), o = []; for (let i = 0; i + 1 < L.length; i += 2) { if (L[i].trim() === '1001' && L[i + 1].trim() === 'WEBCAD') { while (i + 3 < L.length && L[i + 2].trim() === '1000') i += 2; continue; } o.push(L[i], L[i + 1]); } return o.join('\n') + '\n'; };
    const bad = { own: [], others: [], R12: [], dwg: [], dwgOthers: [] }, base = WebCAD.doc, pn = Object.keys(planes);
    const off = (e, list, blocks) => { const A = seg([e]), old = WebCAD.doc.blocks; WebCAD.doc.blocks = blocks; try { const B = seg(list); return Math.max(far(A, B), far(B, A)); } finally { WebCAD.doc.blocks = old; } };
    /* read without our notes: a point keeps no turn of its mark; the look of a dimension style is a matter of the style; tables, leaders and mirrored notes come as blocks */
    const loose = { point: 1.3, mtext: 0.3, hatch: 2.6, dim: 2, dimal: 2, dimr: 5.6, dimang: 2.1, leader: 8.2, wipeout: 1.2, table: 2.5 };
    for (const [k, o] of Object.entries(kinds)) {
      const list = pn.map((n, i) => ({ id: i + 1, type: k, layer: '0', ...o, ...(planes[n] ? { plane: planes[n] } : {}) }));
      list.forEach((e, i) => {
        const doc = { ...base, entities: [e] }, t = IO.toDXF2000(doc);
        for (const [to, s, tol] of [['own', t, 0.02], ['others', strip(t), loose[k] || 0.02], ['R12', IO.toDXF(doc), loose[k] || 0.02]]) { const d = IO.fromDXF(s), v = off(e, d.entities, d.blocks); if (!(v < tol)) bad[to].push(`${k} ${pn[i]} ${v.toFixed(2)}`); }
      });
      if (k === 'solid2d' || k === 'mline') continue;      // these come back as several objects
      const t = IO.toDXF2000({ ...base, entities: list });
      for (const [to, s, tol] of [['dwg', t, 0.02], ['dwgOthers', strip(t), loose[k] || 0.02]]) { const b = await DWG.fromDXF(s), d = IO.fromDXF(await DWG.toDXF(new Uint8Array(b))); list.forEach((e, i) => { const v = off(e, d.entities[i] ? [d.entities[i]] : [], d.blocks); if (!(v < tol)) bad[to].push(`${k} ${pn[i]} ${v.toFixed(2)}`); }); }
    }
    return { bad, n: Object.keys(kinds).length * pn.length };
  });

  /* ---------- plan: flat, at one height, each at its own height, lines that rise ---------- */
  await plan.evaluate(() => {
    const P = (x, y) => ({ x, y }), W = WebCAD; W.S.osnap = false; W.S.ortho = false; W.S.polar = false; W.S.otrack = false; W.S.dynUcs = false; W._int.setWorkspace('2d', true);
    W.doc.blocks = { ...W.doc.blocks, B: { base: P(0, 0), ents: [{ type: 'circle', cx: 0, cy: 0, r: 5, layer: '0' }, { type: 'line', x1: -5, y1: 0, x2: 5, y2: 0, layer: '0' }] } };
    const L = (id, x1, y1, x2, y2) => ({ id, type: 'line', layer: '0', x1, y1, x2, y2 });
    const base = () => [L(1, 0, 0, 100, 0), L(2, 20, -20, 20, 40), L(3, 60, -20, 60, 40), L(4, 0, 60, 100, 60), L(5, 110, 0, 110, 66), { id: 6, type: 'circle', layer: '0', cx: 150, cy: 30, r: 20 }, { id: 7, type: 'arc', layer: '0', cx: 200, cy: 30, r: 20, a1: 0.2, a2: 2.6 }, L(8, 130, 30, 230, 35),
      { id: 9, type: 'pline', layer: '0', closed: true, pts: [P(0, -100), P(60, -100), P(60, -60), P(0, -60)] }, { id: 10, type: 'pline', layer: '0', pts: [P(80, -100), P(120, -100), P(120, -60)], bulges: [0, 0.4, 0] }, { id: 11, type: 'insert', name: 'B', layer: '0', x: 150, y: -80, sx: 1, sy: 1, rot: 0.3 }, { id: 12, type: 'ellipse', layer: '0', cx: 200, cy: -80, ra: 20, rb: 8, rot: 0.2 },
      { id: 13, type: 'text', layer: '0', x: 0, y: 80, h: 5, text: 'NOTE' }, { id: 14, type: 'spline', layer: '0', pts: [P(100, 80), P(120, 95), P(140, 80), P(160, 95)] }, L(15, 50, -110, 50, -50), L(16, 100, 0, 104, 3), { id: 17, type: 'dim', kind: 'lin', layer: '0', x1: 0, y1: 0, x2: 100, y2: 0, ox: 50, oy: -30, rot: 0, dimstyle: 'Standard', h: 2.5 }];
    const up = (e, z, rise) => { if (rise && e.type === 'line') return { ...Ent.lineInSpace({ x: e.x1, y: e.y1, z }, { x: e.x2, y: e.y2, z: z + 30 }, {}), id: e.id, layer: '0' }; if (e.type === 'insert') return { ...e, z }; return { ...e, plane: Ent.levelPlane(z) }; };
    const kinds = { flat: (e) => e, raised: (e) => up(e, 50), own: (e) => up(e, 10 * e.id), rising: (e) => up(e, 10, true) };
    window.load = (k) => { W.cancelCommand(); W.api.clearSelection && W.api.clearSelection(); W.doc.entities = base().map(kinds[k]); W.doc.nextId = 100; W.api.markDirty(); W.api.zoomWindow({ x: -20, y: -130 }, { x: 250, y: 120 }); };
    window.outline = () => W.doc.entities.map((e) => { const S = []; for (const pr of Ent.viewPrims(e)) { if (pr.k === 'text') S.push([pr.p, P(pr.p.x + Math.cos(pr.rot || 0) * pr.h, pr.p.y + Math.sin(pr.rot || 0) * pr.h)]); else for (const l of Ent.tessAll(pr)) for (let i = 1; i < l.length; i++) S.push([l[i - 1], l[i]]); } return S; }).flat().map(([a, b]) => [a.x, a.y, b.x, b.y]);
    window.far = (A, B) => { let m = 0, w = null; if (!A.length || !B.length) return [A.length === B.length ? 0 : 1e9]; for (const s of A) for (const t of [0, 0.03, 0.11, 0.26, 0.5, 0.74, 0.89, 0.97, 1]) { const x = s[0] + (s[2] - s[0]) * t, y = s[1] + (s[3] - s[1]) * t; let d = 1e9; for (const u of B) { const ex = u[2] - u[0], ey = u[3] - u[1], L = ex * ex + ey * ey, k = L ? Math.max(0, Math.min(1, ((x - u[0]) * ex + (y - u[1]) * ey) / L)) : 0; d = Math.min(d, Math.hypot(u[0] + ex * k - x, u[1] + ey * k - y)); if (d < 1e-9) break; } if (d > m) { m = d; w = [+x.toFixed(2), +y.toFixed(2)]; } } return [m, w]; };
    window.scr = (x, y) => { const r = document.getElementById('cv').getBoundingClientRect(), q = W._int.w2s({ x, y }); return [r.left + q.x, r.top + q.y]; };
  });
  const at = (x, y) => ({ at: [x, y] }), drive = async () => {
    const out = [], did = {};
    const run = async (tests, osnap) => {
      await plan.evaluate((s) => { WebCAD.S.osnap = s; }, osnap);
      for (const [n, steps] of Object.entries(tests)) {
        let ref = null;
        for (const k of ['flat', 'raised', 'own', 'rising']) {
          await plan.evaluate((k) => load(k), k);
          for (const s of steps) { if (s === 'ESC') await plan.keyboard.press('Escape'); else if (typeof s === 'string') await plan.evaluate((s) => WebCAD.submit(s), s); else { const [x, y] = await plan.evaluate(([x, y]) => scr(x, y), s.at); await plan.mouse.move(x - 3, y); await plan.mouse.move(x, y); await plan.mouse.click(x, y); } }
          const r = await plan.evaluate(() => { WebCAD.cancelCommand(); return { p: outline(), n: WebCAD.doc.entities.length }; });
          if (k === 'flat') { ref = r; did[n] = await plan.evaluate((r) => { load('flat'); return r.n !== WebCAD.doc.entities.length || Math.max(far(r.p, outline())[0], far(outline(), r.p)[0]) > 1e-3; }, r); continue; }
          const d = await plan.evaluate(([a, b]) => Math.max(far(a, b)[0], far(b, a)[0]), [ref.p, r.p]); if (d > 1e-3 || r.n !== ref.n) out.push(`${n} ${k} ${d.toFixed(3)} (${ref.n}/${r.n} objects)`);
        }
      }
    };
    await run({
      trim: ['TRIM', '', at(40, 0), at(20, 30), at(150, 50), ''], trimplus: ['TRIM', '', at(30, -100), at(195, 49.4), at(10, 60), ''], extend: ['EXTEND', '', at(98, 60), at(60, 38), at(20, 38), at(195, 32), ''],
      fillet: ['FILLET', 'R', '10', at(80, 0), at(110, 40)], fillet0: ['FILLET', 'R', '0', at(80, 0), at(110, 40)], chamfer: ['CHAMFER', 'D', '6', '9', at(80, 0), at(110, 40)],
      filletpl: ['FILLET', 'R', '8', 'P', at(30, -100)], offset: ['OFFSET', '5', at(40, 0), at(40, 10), at(150, 50), at(150, 60), at(30, -100), at(30, -80), ''],
      offsetpl: ['OFFSET', '4', at(90, -100), at(90, -90), at(214, 44.3), at(200, 60), ''], lengthen: ['LENGTHEN', 'DE', '12', at(95, 0), at(20, 38), ''],
      stretch: ['STRETCH', 'C', '90,-10', '115,70', '0,0', '15,5'], rotate: ['ROTATE', 'ALL', '', '10,10', '35'], mirror: ['MIRROR', 'ALL', '', '0,0', '10,30', 'N'],
      erase: ['ERASE', at(20, 30), at(150, 50), at(30, -100), ''], window: ['ERASE', at(-10, -120), at(70, -40), ''], hatch: ['HATCH', '30,-80', '', ''], dimlin: ['DIMLINEAR', '', at(40, 0), '40,-15'],
      dimang: ['DIMANGULAR', at(80, 0), at(110, 40), '90,20'], linetan: ['CIRCLE', 'T', at(80, 0), at(110, 40), '8'], dimrad: ['DIMRADIUS', at(150, 50), '180,60'],
    }, false);
    await run({
      line: ['LINE', at(0, 0), at(20, 40), at(100, 60), at(150, 30), ''], pline: ['PLINE', at(100, 0), at(110, 66), at(60, 40), ''], circle3: ['CIRCLE', '3P', at(20, 40), at(60, 40), at(110, 0)],
      dimmove: ['DIMLINEAR', at(0, 0), at(100, 0), '50,-15', 'MOVE', at(40, 0), '', '0,0', '10,-3'], dimrot: ['DIMALIGNED', at(0, 0), at(100, 0), '50,-15', 'ROTATE', at(40, 0), '', '0,0', '20'],
      movesnap: ['MOVE', at(40, 0), '', at(100, 0), at(110, 66)], grip: [at(40, 0), at(100, 0), at(110, 66), 'ESC'], gripmid: [at(20, 30), at(20, 10), '45,15', 'ESC'],
      gripcc: [at(150, 50), at(150, 30), '150,-10', 'ESC'], grippl: [at(30, -100), at(60, -60), '75,-50', 'ESC'], gripins: [at(154.8, -78.5), at(150, -80), '160,-70', 'ESC'],
      gripdim: [at(30, -30), at(50, -30), '50,-40', 'ESC'],
    }, true);
    /* the live preview and the highlight of these commands reach the screen */
    const live = await plan.evaluate(() => { const W = WebCAD, r = {}, kinds = (p) => (typeof p === 'function' ? [].concat(p({ x: 7, y: 6 }) || []).map((e) => e.type).join() : 'nothing'); load('rising'); for (const [k, c] of Object.entries({ dim: ['DIMLINEAR', '0,0', '20,0'], circle: ['CIRCLE', '5,5'] })) { for (const t of c) W.submit(t); r[k] = kinds(W.api.preview); W.cancelCommand(); } return r; });
    return { out, live, idle: Object.keys(did).filter((k) => !did[k]) };
  };
  const [trip, same] = await Promise.all([trips, drive()]);
  check(`${trip.n} objects (every type on every plane) come back from DXF where they were`, !trip.bad.own.length, trip.bad.own);
  check('another program finds them there too: read without our own notes', !trip.bad.others.length, trip.bad.others);
  check('the same as DXF R12', !trip.bad.R12.length, trip.bad.R12); check('the same through DWG', !trip.bad.dwg.length, trip.bad.dwg); check('the same through DWG without our notes', !trip.bad.dwgOthers.length, trip.bad.dwgOthers);
  check('commands, snaps, grips and dimensions in plan do the same whatever heights the objects have', !same.out.length, same.out); check('(and each of them did something)', !same.idle.length, same.idle);
  check('their live preview is shown', J(same.live) === J({ dim: 'dim', circle: 'circle' }), same.live);

  /* ---------- what other programs write ---------- */
  const front = N(0, -1, 0), down = N(0, 0, -1), B1 = G(0, 'BLOCK', 8, '0', 2, 'B1', 70, 0, 10, 0, 20, 0, 30, 0) + G(0, 'LINE', 8, '0', 10, 0, 20, 0, 30, 0, 11, 4, 21, 0, 31, 6) + G(0, 'CIRCLE', 8, '0', 10, 4, 20, 0, 30, 6, 40, 1) + G(0, 'ENDBLK');
  const ocs = ['circle', 'arc', 'lw', 'pl', 'solid', 'hatch', 'insert'], shown = [];
  for (const k of ocs) for (const [n, d] of [['up', ''], ['down', down], ['front', front]]) shown.push([`${k} ${n}`, wrap(E[k](50, d), B1)]);
  const read = await files.evaluate((list) => {
    window.inSpace = (e) => { const p = e.cx != null ? { x: e.cx, y: e.cy } : e.pts ? e.pts[0] : e.loops ? e.loops[0][0] : e.x1 != null ? { x: e.x1, y: e.y1 } : { x: e.x, y: e.y }, w = e.plane ? Ent.planeTo3D(e.plane, p) : { x: p.x, y: p.y, z: e.z || p.z || 0 }; return [w.x, w.y, w.z || 0].map((v) => +v.toFixed(3) + 0); };
    return Object.fromEntries(list.map(([n, t]) => { const l = IO.fromDXF(t).entities; return [n, l.length === 1 ? inSpace(l[0]) : `${l.length} objects`]; }));
  }, shown);
  const want = {}; for (const k of ocs) { const [a, b] = ['circle', 'arc', 'insert'].includes(k) ? [5, 6] : [0, 0]; want[`${k} up`] = [a, b, 50]; want[`${k} down`] = [-a + 0, b, -50]; want[`${k} front`] = [a, -50, b]; }
  check('circles, arcs, polylines, quads, hatches and references lie at their height and in their direction', J(read) === J(want), Object.keys(want).filter((k) => J(read[k]) !== J(want[k])).map((k) => `${k} ${J(read[k])}`));
  const more = await files.evaluate((f) => {
    const L = (t) => IO.fromDXF(t).entities, r = {}, level = (e) => { const q = Ent.levelOf(e); return q ? q.z : null; };
    for (const k of ['line', 'point', 'text', 'mtext', 'ell', 'spl', 'xline', 'dim']) r[k] = level(L(f[k])[0]);
    const rise = L(f.rise)[0], ends = [[rise.x1, rise.y1], [rise.x2, rise.y2]].map(([x, y]) => { const w = Ent.planeTo3D(rise.plane, { x, y }); return [w.x, w.y, w.z].map((v) => +v.toFixed(6) + 0); }); r.rise = rise.type + ' ' + ends.join(' > ');
    const d = IO.fromDXF(f.block), ins = d.entities[0]; WebCAD.doc.blocks = d.blocks; const sees = (e) => { const b = [Infinity, -Infinity]; for (const k of Ent.placedKids(e, WebCAD.doc.blocks)) { const c = k.ent || k, w = c.type === 'poly3d' ? c.pts : c.cx != null ? [Ent.planeTo3D(c.plane || Ent.levelPlane(0), { x: c.cx, y: c.cy })] : [Ent.planeTo3D(c.plane || Ent.levelPlane(0), { x: c.x1, y: c.y1 }), Ent.planeTo3D(c.plane || Ent.levelPlane(0), { x: c.x2, y: c.y2 })]; for (const p of w) { b[0] = Math.min(b[0], p.z || 0); b[1] = Math.max(b[1], p.z || 0); } } return b.map((v) => +(v + (e.z || 0)).toFixed(6)); };      // (the contents of a level reference are told from its own height)
    try { r.tall = sees(ins); } catch (e) { r.tall = e.message; }
    r.sz = ins.sz; r.szAgain = IO.fromDXF(IO.toDXF2000({ ...WebCAD.doc, entities: [{ ...ins, id: 1 }] })).entities[0].sz; return r;
  }, { ...Object.fromEntries(['line', 'point', 'text', 'mtext', 'ell', 'spl', 'xline', 'dim'].map((k) => [k, wrap(E[k](50))])), rise: wrap(E.line(3, 8)), block: wrap(G(0, 'INSERT', 8, '0', 2, 'B1', 10, 0, 20, 0, 30, 10, 41, 1, 42, 1, 43, 2), B1) });
  check('lines, points, texts, ellipses, splines and dimensions lie at their height', ['line', 'point', 'text', 'mtext', 'ell', 'spl', 'xline', 'dim'].every((k) => more[k] === 50), more);
  check('a line that rises keeps both ends', more.rise === 'line 1,2,3 > 11,2,8', more.rise);
  check('the contents of a block keep their heights, and the height scale of the reference is read and written', more.sz === 2 && more.szAgain === 2 && J(more.tall) === '[10,22]', more);

  /* a drawing made completely on an upright plane is laid flat; the same objects without that hint stay upright */
  const ucs = G(9, '$UCSORG', 10, 0, 20, 0, 30, 0, 9, '$UCSXDIR', 10, 1, 20, 0, 30, 0, 9, '$UCSYDIR', 10, 0, 20, 0, 30, 1), side = E.circle(0, front) + E.lw(0, front) + G(0, 'LINE', 8, '0', 10, 0, 20, 0, 30, 0, 11, 10, 21, 0, 31, 5);
  const laid = await files.evaluate(([a, b, c]) => [a, b, c].map((t) => IO.fromDXF(t).entities.map((e) => (e.plane ? 'upright ' : 'flat ') + e.type + (e.x2 != null && !e.plane ? ` ${+e.x2.toFixed(6)},${+e.y2.toFixed(6)}` : '')).join(' ')), [wrap(side, '', 'AC1015', ucs), wrap(side), wrap(E.circle(0, front) + E.circle(0) + E.lw(0) + E.text(0), '', 'AC1015', ucs)]);
  check('a 2D drawing made on an upright plane opens flat', laid[0] === 'flat circle flat pline flat line 10,5', laid); check('without that plane, or when most objects lie flat, it stays as it is', laid[1] === 'upright circle upright pline upright line' && laid[2] === 'upright circle flat circle flat pline flat text', laid);

  /* objects that another program moved: where they lie now counts, not our note; and files of Cadora up to 1.2.151 */
  const note = (x) => G(1001, 'WEBCAD', 1000, J(x)), pl = { o: { x: 0, y: -40, z: 3 }, x: { x: 1, y: 0, z: 0 }, y: { x: 0, y: 0, z: 1 } }, L3 = (y) => G(0, 'LINE', 8, '0', 10, 1, 20, y, 30, 5, 11, 5, 21, y, 31, 9);
  const moved = await files.evaluate((o) => Object.fromEntries(Object.entries(o).map(([k, t]) => { const e = IO.fromDXF(t).entities[0]; return [k, inSpace(e).join()]; })), {
    circle: wrap(G(0, 'CIRCLE', 8, '0', 10, 5, 20, 9, 30, 40, 40, 3) + front + note({ x: { plane: pl }, a: 1 })), circleMoved: wrap(G(0, 'CIRCLE', 8, '0', 10, 5, 20, 9, 30, 29, 40, 3) + front + note({ x: { plane: pl }, a: 1 })), circleRaised: wrap(E.circle(61) + note({ x: { plane: { ...pl, o: { x: 0, y: 0, z: 50 }, y: { x: 0, y: 1, z: 0 } } }, a: 1 })),
    line: wrap(L3(-40) + note({ x: { plane: pl }, a: 1 })), lineMoved: wrap(L3(-29) + note({ x: { plane: pl }, a: 1 })), oldCircle: wrap(G(0, 'CIRCLE', 8, '0', 10, 5, 20, -40, 30, 9, 40, 3) + note({ x: { plane: pl } })), oldPline: wrap(G(0, 'LWPOLYLINE', 8, '0', 90, 2, 70, 0, 43, 0, 10, 2, 20, 0, 10, 10, 20, 5) + note({ x: { plane: pl } })) });
  check('an object that another program moved lies where it was moved to', J(moved) === J({ circle: '5,-40,9', circleMoved: '5,-29,9', circleRaised: '5,6,61', line: '1,-40,5', lineMoved: '1,-29,5', oldCircle: '5,-40,9', oldPline: '2,-40,3' }), moved);

  /* ---------- drawing at a typed height, and in a turned coordinate system ---------- */
  const typed = await files.evaluate(() => {
    const W = WebCAD, r = {}; W.doc.entities = []; W.doc.ucs = null; W.S.smartPlace = false; W.doc.blocks.QB = { name: 'QB', base: { x: 0, y: 0 }, ents: [{ id: 1, type: 'circle', cx: 0, cy: 0, r: 2, layer: '0' }] };
    const run = (...c) => { W.cancelCommand(); const n = W.doc.nextId; for (const t of c) W.submit(t); W.cancelCommand(); return W.doc.entities.filter((e) => e.id >= n); }, zs = (l) => (l.length ? [...new Set(l.map((e) => (e.z != null ? e.z : (Ent.levelOf(e) || { z: 0 }).z)))].join() : 'nothing');
    const pts = (e) => e.pts.map((p) => { const w = e.plane ? Ent.planeTo3D(e.plane, p) : p; return [w.x, w.y, w.z || 0].map((v) => +v.toFixed(3) + 0).join(); }).join(' ');
    r.pline = pts(run('PLINE', '0,0,100', '20,0', '@0,10', 'C')[0]); const all = { rectang: ['RECTANG', '0,0,100', '20,10'], mline: ['MLINE', '0,0,100', '20,0', ''], revcloud: ['REVCLOUD', '0,0,100', '20,10'], wipeout: ['WIPEOUT', '0,0,100', '20,0', '20,10', ''], solid: ['SOLID', '0,0,100', '5,0', '0,5', '5,5'], leader: ['LEADER', '0,0,100', '5,5', '', 'x'], insert: ['-INSERT', 'QB', '5,6,100'], flat: ['-INSERT', 'QB', '5,6'] };
    for (const [k, c] of Object.entries(all)) { const l = run(...c), d = { ...W.doc, entities: l }; r[k] = [zs(l), zs(IO.fromDXF(IO.toDXF2000(d)).entities), zs(IO.fromDXF(IO.toDXF(d)).entities)].join(' '); }
    W.doc.ucs = { ox: 100, oy: 50, ang: Math.PI / 6 }; for (const [k, c] of Object.entries({ corners: ['0,0', '20,10'], relative: ['0,0', '@20,10'], dimensions: ['0,0', 'D', '20', '10', '5,5'], area: ['0,0', 'A', '200', 'L', '20'] })) r[k] = pts(run('RECTANG', ...c)[0]); W.doc.ucs = null; return r;
  });
  check('PLINE lies at the height typed for its first point', typed.pline === '0,0,100 20,0,100 20,10,100', typed.pline);
  check('so do rectangles, multilines, clouds, wipeouts, filled quads, leaders and references, also after saving', ['rectang', 'mline', 'revcloud', 'wipeout', 'solid', 'leader', 'insert'].every((k) => typed[k] === '100 100 100') && typed.flat === '0 0 0', typed);
  check('RECTANG follows the axes of the coordinate system in every way of drawing it', ['corners', 'relative', 'dimensions', 'area'].every((k) => typed[k] === '100,50,0 117.321,60,0 112.321,68.66,0 95,58.66,0'), typed);

  await browser.close(); console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED'); process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
