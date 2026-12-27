// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* PDFTO3D of parts that look different from each end: a hexagon or oval collar on one side, a flange with other holes on the other. Such a part is drawn as a section with
 * a view from each end; the drawing is written as a PDF, the PDF is opened, and the solid that is read must fill the same space as the part. First and third angle, lying
 * and upright, with only one end view, on the sheet that 3DTO2D makes, and what is written about holes.
 * And a spring ring with a slanting slit in its wall, whose dashes are drawn one by one and whose hidden bore lines lie a little beside the circle.
 * And a set of four parts in one section, with the arc of a radius dimension that sticks out above the part.
 * Run with: node webcad/tests/browser/pdf-two-ends.test.js */
'use strict';
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const ROOT = path.join(__dirname, '..', '..'), MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm' };
let fails = 0; const check = (n, ok, x = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (x && !ok ? '  ' + x : '')); if (!ok) fails++; }, J = JSON.stringify;
/* my own parts, and the drawing of each as a CAD program writes it */
function inPage() {
    const K = Kernel, B = K.prim, cut = (a, ...t) => t.reduce((s, x) => K.boolean('subtract', s, x), a), add = (a, ...t) => t.reduce((s, x) => K.boolean('union', s, x), a), both = (a, b) => K.boolean('intersect', a, b), q8 = Math.tan(Math.PI / 8), P = (x, y) => ({ x, y }), rad = (d) => d * Math.PI / 180;
    const pl = (p, b) => ({ type: 'pline', closed: true, pts: p.map(([x, y]) => P(x, y)), bulges: b || p.map(() => 0) }), ex = (e, z, h) => K.placed(K.extrude(K.faceOf(e), h), [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, z, 1]);
    /* made standing on Z: x stays the depth of the section view, y goes up in it */
    const cyl = (z, h, r, x = 0, y = 0) => B.cylinder(x, y, z, r, h), cone = (z, h, r1, r2, x = 0, y = 0) => B.frustum(x, y, z, r1, r2, h), tip = Math.tan(rad(59));
    const rect = (w, h, r) => { const a = w / 2, b = h / 2; return pl([[-a + r, -b], [a - r, -b], [a, -b + r], [a, b - r], [a - r, b], [-a + r, b], [-a, b - r], [-a, -b + r]], [0, q8, 0, q8, 0, q8, 0, q8]); }, hexa = (af, w = 0) => pl([0, 1, 2, 3, 4, 5].map((i) => [af / Math.sqrt(3) * Math.cos(i * Math.PI / 3 + w), af / Math.sqrt(3) * Math.sin(i * Math.PI / 3 + w)]));
    /* a drilled hole from the lower or the upper face, with the tip of the drill */
    const low = (z, d, r, x, y) => add(cyl(z, d, r, x, y), cone(z + d, r / tip, r, r * 1e-4, x, y)), up = (z, d, r, x, y) => add(cyl(z - d, d, r, x, y), cone(z - d - r / tip, r / tip, r * 1e-4, r, x, y)), ring = (n, R, w0) => Array.from({ length: n }, (_, i) => [R * Math.cos(rad(w0 + i * 360 / n)), R * Math.sin(rad(w0 + i * 360 / n))]);
    const oval = (R, r, d) => { const s = (R - r) / d, c = Math.sqrt(1 - s * s), w = Math.acos(s); return pl([[d + r * s, -r * c], [d + r * s, r * c], [R * s, R * c], [-R * s, R * c], [-d - r * s, r * c], [-d - r * s, -r * c], [-R * s, -R * c], [R * s, -R * c]], [Math.tan(w / 2), 0, Math.tan((Math.PI / 2 - w) / 2), 0, Math.tan(w / 2), 0, Math.tan((Math.PI / 2 - w) / 2), 0]); };
    window.parts = {
      /* hexagon collar, neck, rectangular flange */
      collar: () => ({ s: cut(add(ex(hexa(46), 0, 14), cyl(14, 34, 20), ex(rect(70, 56, 5), 48, 12)), cyl(-1, 70, 12), cyl(20, 50, 15), ...[[27, 20], [-27, 20], [27, -20], [-27, -20]].map(([x, y]) => cyl(40, 30, 3.3, x, y)), ...ring(4, 17.5, 45).map(([x, y]) => low(0, 10, 1.65, x, y)), ...ring(6, 21, 0).map(([x, y]) => up(60, 8, 1.25, x, y))),
        len: [[0, 14], [0, 20], [48, 60], [0, 60]], dia: [[4, 24], [30, 30], [34, 40]], right: [['x', -35, 35], ['x', -27, 27], ['y', -28, 28], ['y', -20, 20]], left: [['y', -23, 23]], notes: { right: ['4x Ø6.6 THRU', '6x M3 x 6 DEEP, DRILL Ø2.5 x 8 DEEP ON Ø42 PCD'], left: ['4x M4, DRILL Ø3.3 x 10 DEEP ON Ø35 PCD'] } }),
      /* both ends equally high: a round collar with two flats, and a rectangular flange */
      twins: () => ({ s: cut(add(both(cyl(0, 10, 24), B.box(-18, -30, -1, 18, 30, 11)), cyl(10, 20, 17), ex(rect(58, 48, 3), 30, 10)), cyl(-1, 50, 9), cyl(12, 40, 13), ...[[23, 18], [-23, 18], [23, -18], [-23, -18]].flatMap(([x, y]) => [cyl(29, 12, 2.75, x, y), cone(38.75, 1.25, 2.75, 4, x, y)]), ...[[0, 14], [0, -14]].map(([x, y]) => low(0, 7, 2.1, x, y))),
        len: [[0, 10], [0, 12], [30, 40], [0, 40]], dia: [[3, 18], [20, 26], [24, 34]], right: [['x', -29, 29], ['x', -23, 23], ['y', -24, 24], ['y', -18, 18]], left: [['x', -18, 18], ['y', -14, 14]], notes: { right: ['4x Ø5.5 THRU, CSK Ø8 x 90°'], left: ['2x M5, DRILL Ø4.2 x 7 DEEP'] } }),
      /* oval flange with two holes on the left, round hub on the right */
      oval: () => ({ s: cut(add(ex(oval(20, 9, 28), 0, 8), cyl(8, 27, 15)), cyl(-1, 50, 8), cyl(-1, 5, 11), cyl(-1, 20, 4.5, 28, 0), cyl(-1, 20, 4.5, -28, 0), ...ring(3, 11.5, 90).map(([x, y]) => up(35, 9, 1.25, x, y))),
        len: [[0, 4], [0, 8], [0, 35]], dia: [[2, 22], [20, 16], [22, 30]], right: [], left: [['x', -28, 28], ['y', -20, 20]], notes: { left: ['2x Ø9 THRU', 'R9'], right: ['3x M3, DRILL Ø2.5 x 9 DEEP ON Ø23 PCD'] } }),
      /* a square flange on the left, a round one with counterbored holes on the right, equally high */
      pair: () => ({ s: cut(add(ex(rect(50, 50, 4), 0, 9), cyl(9, 26, 14), cyl(35, 12, 25)), cyl(-1, 60, 7.5), ...[[19, 19], [-19, 19], [19, -19], [-19, -19]].map(([x, y]) => cyl(-1, 12, 2.6, x, y)), ...ring(6, 19.5, 30).flatMap(([x, y]) => [cyl(34, 20, 2.75, x, y), cyl(41.5, 10, 4.75, x, y)])),
        len: [[0, 9], [35, 47], [0, 47]], dia: [[20, 15], [24, 28], [41, 50]], right: [], left: [['x', -25, 25], ['y', -25, 25], ['x', -19, 19], ['y', -19, 19]], notes: { left: ['4x Ø5.2 THRU'], right: ['6x Ø5.5 THRU, CBORE Ø9.5 x 5.5 DEEP ON Ø39 PCD'] } }),
    };
    IO.download = async (n, d) => { const b = new Uint8Array(await new Blob([d]).arrayBuffer()); window.__pdf = b; };
    window.fresh = () => { WebCAD.cancelCommand(); WebCAD.api.switchToModel(); WebCAD.selection.clear(); WebCAD.doc.layouts = WebCAD.doc.layouts.slice(0, 2); WebCAD.doc.blocks = {}; WebCAD.doc.entities = []; WebCAD.api.markDirty(); document.querySelector('#cmdHistory').textContent = ''; };
    /* the solid lying with its axis along X (or standing), and its drawing */
    window.lying = (s) => K.placed(s, [0, 1, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0, 1]);
    window.drawEnds = (n, { angle = 'first', standing = false, plain = false, only = null } = {}) => {
      fresh(); const W = WebCAD, d = parts[n](), E = [], put = (e) => E.push({ id: E.length + 1, layer: '0', ...e }), st = Object.keys(W.doc.dimStyles)[0], L = Math.max(...d.len.map((l) => l[1]));
      const solid = lying(d.s), move = (e, dx, dy) => (standing ? Ent.transform(Ent.transform(e, [0, 1, -1, 0, 0, 0]), [1, 0, 0, 1, dx, dy]) : Ent.transform(e, [1, 0, 0, 1, dx, dy])), bx = solid.boundingBox.bounds, H = Math.max(bx[1][2], -bx[0][2]), Wd = Math.max(bx[1][1], -bx[0][1]), gap = 26;
      const half = K.boolean('subtract', solid, B.box(-500, -500, -500, 500, 0, 500)), F = K.projectView([half], 'front', false).visible, R = K.projectView([solid], 'right', false).visible, Lf = K.projectView([solid], 'left', false).visible;
      const at = { F: 0, right: angle === 'first' ? -gap - 30 - Wd : L + gap + 30 + Wd, left: angle === 'first' ? L + gap + 30 + Wd : -gap - 30 - Wd };
      const lay = (e, x) => put(standing ? Ent.transform(e, [0, 1, -1, 0, 0, x]) : Ent.transform(e, [1, 0, 0, 1, x, 0]));
      for (const e of F) lay({ ...e, lw: 0.5 }, 0);
      for (const f of K.sectionLoops(solid, [0, 0, 0], [0, -1, 0], [1, 0, 0])) lay({ type: 'hatch', pattern: 'ANSI31', scale: 0.7, angle: 0, loops: f.map((l) => l.map((q) => P(q.x, q.y))), lw: 0.18 }, 0);
      const c = { lt: 'CENTER', lw: 0.18, color: 1 }; lay({ type: 'line', x1: -4, y1: 0, x2: L + 4, y2: 0, ...c }, 0);
      for (const [v, list] of [['right', R], ['left', Lf]]) { if (only && only !== v) continue; for (const e of list) lay({ ...e, lw: 0.5 }, at[v]); lay({ type: 'line', x1: -Wd - 4, y1: 0, x2: Wd + 4, y2: 0, ...c }, at[v]); lay({ type: 'line', x1: 0, y1: -H - 4, x2: 0, y2: H + 4, ...c }, at[v]); }
      if (!plain) { const put2 = put, turn = (e) => (standing ? Ent.transform(e, [0, 1, -1, 0, 0, 0]) : e);
        const dm = (x1, y1, x2, y2, ox, oy, rot, text) => put2(turn({ type: 'dim', kind: 'lin', x1, y1, x2, y2, ox, oy, rot, h: 2.5, dimstyle: st, ...(text ? { text } : {}), color: 3, lw: 0.18 })), V = Math.PI / 2;
        d.len.forEach(([a, b], i) => dm(a, -H, b, -H, (a + b) / 2, -H - 8 - 6 * i, 0)); d.dia.forEach(([x, D], i) => dm(x, -D / 2, x, D / 2, i === 0 ? -8 : i === 1 ? L + 8 : L + 15, 0, V, 'Ø<>'));
        for (const v of ['right', 'left']) { if (only && only !== v) continue; let i = 0, j = 0; for (const [a, p, q] of d[v]) if (a === 'x') dm(at[v] + p, H, at[v] + q, H, at[v], H + 8 + 6 * i++, 0); else dm(at[v] + Wd, p, at[v] + Wd, q, at[v] + Wd + 8 + 6 * j++, 0, V); d.notes[v].forEach((t, k) => put({ type: 'text', x: standing ? H + 22 : at[v] - Wd, y: standing ? at[v] + 10 - 5 * k : -H - 10 - 5 * k, h: 2.5, rot: 0, text: t, align: 'left' })); }
      }
      W.doc.entities = E; W.doc.nextId = E.length + 1; W.api.markDirty(); W.refreshAll(); W.zoomExtents(); window.__pdf = null; W.submit('EXPORTPDF'); return { vol: K.massProps(solid).volume, faces: K.faceInfo(solid).length, valid: K.isValid(d.s) };
    };
    /* my own ring: Ø90 x Ø66 x 36 with a slit of 7.2, leaning by w degrees, in the near half or right through */
    const Rg = { R: 45, r: 33, L: 36, g: 7.2, z: 3 }, slit = (w, thru) => { const { R, r, L, g, z } = Rg, c = Math.cos(rad(w)), n = Math.sin(rad(w)), at = (d, e) => [-(L / 2 + d * c - e * n), z + d * n + e * c], p = [at(-150, -g / 2), at(150, -g / 2), at(150, g / 2), at(-150, g / 2)].reverse(); return { s: cut(cyl(0, L, R), cyl(-1, L + 2, r), K.placed(K.extrude(K.faceOf(pl(p)), thru ? 200 : 100), [0, 0, -1, 0, 0, 1, 0, 0, 1, 0, 0, 0, -100, 0, 0, 1])) }; };
    parts.slit = () => slit(35); parts.slitDown = () => slit(-35); parts.slitThru = () => slit(35, true);
    window.drawRing = (n, { standing = false, angle = 'third' } = {}) => {
      fresh(); const W = WebCAD, { R, r, L, g, z } = Rg, w = rad(n === 'slitDown' ? -35 : 35), thru = n === 'slitThru', E = [], st = Object.keys(W.doc.dimStyles)[0], turn = (e) => (standing ? Ent.transform(e, [0, 1, -1, 0, 0, 0]) : e), put = (e) => E.push({ id: E.length + 1, layer: '0', ...turn(e) }), line = (x1, y1, x2, y2, o = { lw: 0.5 }) => put({ type: 'line', x1, y1, x2, y2, ...o }), V = Math.PI / 2, X = angle === 'third' ? L + 90 : -90, h = { lw: 0.25 }, c = { lw: 0.18, color: 1 };
      const up = (x, k) => z + Math.tan(w) * (x - L / 2) + k * g / 2 / Math.cos(w), dashes = (x1, y1, x2, y2, l, o) => { const d = Math.hypot(x2 - x1, y2 - y1), a = (x2 - x1) / d, b = (y2 - y1) / d; let t = 0; for (let i = 0; t < d; i++) { const e = Math.min(d, t + l[i % l.length]); line(x1 + a * t, y1 + b * t, x1 + a * e, y1 + b * e, o); t = e + 1; } };
      line(0, -R, L, -R); line(0, R, L, R); line(0, -R, 0, R); line(L, -R, L, R); for (const k of [-1, 1]) { line(0, up(0, k), L, up(L, k)); dashes(0, k * (r + 0.8), L, k * (r + 0.8), [3], h); } line(-4, 0, L + 4, 0, { ...c, lt: 'CENTER' });
      dashes(-3, up(-3, 0), L + 3, up(L + 3, 0), [((L + 6) / Math.cos(w) - 4) / 2, 2], c);
      put({ type: 'circle', cx: X, cy: 0, r: R, lw: 0.5 }); put({ type: 'circle', cx: X, cy: 0, r, lw: 0.5 }); line(X - R - 4, 0, X + R + 4, 0, { ...c, lt: 'CENTER' }); line(X, -R - 4, X, R + 4, { ...c, lt: 'CENTER' });
      for (const s of thru ? [-1, 1] : [-1]) for (const [x, k] of [[0, -1], [0, 1], [L, -1], [L, 1]]) { const y = up(x, k), a = Math.sqrt(R * R - y * y), b = Math.sqrt(r * r - y * y); if (x === L) line(X + s * a, y, X + s * b, y); else dashes(X + s * a, y, X + s * b, y, [(Math.abs(a - b) - 1) / 2], h); }
      const dm = (x1, y1, x2, y2, ox, oy, rot, text) => put({ type: 'dim', kind: 'lin', x1, y1, x2, y2, ox, oy, rot, h: 2.5, dimstyle: st, text, color: 3, lw: 0.18 }); dm(0, -R, L, -R, L / 2, -R - 9, 0, '<>'); dm(X + R, -R, X + R, R, X + R + 8, 0, V, 'Ø<>'); dm(X - r, 0, X + r, 0, X, -R - 9, 0, 'Ø<>');
      { const a = -8, n2 = [-Math.sin(w), Math.cos(w)], p = [a, up(a, -1)], q = [p[0] + n2[0] * g, p[1] + n2[1] * g]; dm(...p, ...q, p[0] - n2[0] * 8, p[1] - n2[1] * 8, w + V, '<>'); }
      W.doc.entities = E; W.doc.nextId = E.length + 1; W.api.markDirty(); W.refreshAll(); W.zoomExtents(); window.__pdf = null; W.submit('EXPORTPDF');
    };
    /* my own tool set in full section: a holder with a rounded step, a plate, a ring and an insert of six segments with a hexagon hole and a countersink. As on many sheets the
     * chamfer of the upper corner is missing, the upper edge runs on into the rounding, and the arc that carries the arrow of the radius sticks out above the part */
    const T = { L: 74, D: 60, d: 52, s: 46, f: 7, c: 1.5, k: 4, b1: 12, b2: 10, p: 20, q: 50, m: 58, i: 16, af: 16, cs: 11.5, cl: 0.8 }; T.co = T.af / Math.sqrt(3); T.fy = T.d / 2 + T.f; T.fx = T.s - Math.sqrt(T.f ** 2 - (T.fy - T.D / 2) ** 2);
    window.toolSet = () => {
      const { L, D, d, s: S, f, c, k, b1, b2, p, q, m, i, af, cs, cl, co, fx, fy } = T, R = D / 2, r = d / 2, sl = (cs - co) / cl, hole = add(ex(hexa(af, Math.PI / 2), q - 1, L - q + 2), cone(L - cl - 2, cl + 2, co - 2 * sl, cs)), ang = Math.asin((fy - R) / f);
      const body = K.revolve(K.faceOf(pl([[b1, 0], [r - c, 0], [r, c], [r, fx], [R, S], [R, L - k], [R - k, L], [p, L], [p, q], [b2, q], [b2, q - 8], [b1, q - 8]], [0, 0, 0, -Math.tan((Math.PI / 2 - ang) / 4), 0, 0, 0, 0, 0, 0, 0, 0])), [0, 0], [0, 1], 360);
      return { body, plate: cut(cyl(q, m - q, p), hole), ring: cut(cyl(m, L - m, p), cyl(m - 1, L, i)), insert: cut(cyl(m, L - m, i), hole) };
    };
    window.drawSet = () => {
      fresh(); const W = WebCAD, E = [], st = Object.keys(W.doc.dimStyles)[0], put = (e) => E.push({ id: E.length + 1, layer: '0', ...e }), line = (x1, y1, x2, y2, o = { lw: 0.5 }) => put({ type: 'line', x1, y1, x2, y2, ...o }), V = Math.PI / 2, X = T.L + 95, ce = { lw: 0.18, color: 1, lt: 'CENTER' };
      const { L, D, d, s: S, f, c, k, b1, b2, p, q, m, i, af, cs, cl, co, fx, fy } = T, R = D / 2, r = d / 2, e = q - 8, a0 = Math.atan2(R - fy, S - fx);
      line(0, r, fx + 0.8, r); line(c, -r, fx, -r); line(0, -r + c, 0, r - c); line(0, -r + c, c, -r); put({ type: 'arc', cx: fx, cy: fy, r: f, a1: -V, a2: a0, lw: 0.5 }); put({ type: 'arc', cx: fx, cy: -fy, r: f, a1: -a0, a2: V, lw: 0.5 }); put({ type: 'arc', cx: fx, cy: fy, r: f, a1: -V - 1.9, a2: -V - 0.15, lw: 0.18, color: 3 }); line(fx - 1, fy, fx + 1, fy, { lw: 0.18, color: 3 }); line(fx, fy - 1, fx, fy + 1, { lw: 0.18, color: 3 });
      for (const z of [-1, 1]) { line(S, z * R, L - k, z * R); line(L - k, z * R, L, z * (R - k)); line(0, z * b1, e, z * b1); line(e, z * b2, q, z * b2); line(q, z * p, L, z * p); line(m, z * i, L, z * i); line(q, z * co, L - cl, z * co); line(q, z * co / 2, L - cl, z * co / 2); line(L - cl, z * co, L, z * cs); }
      line(L, -R + k, L, R - k); line(e, -b1, e, b1); line(q, -p, q, p); line(m, -p, m, -co); line(m, co, m, p); line(L - cl, -co, L - cl, co); line(-5, 0, L + 5, 0, ce);
      const hat = (l, angle, scale) => { for (const z of [-1, 1]) put({ type: 'hatch', pattern: 'ANSI31', scale, angle, loops: [l.map(([x, y]) => P(x, z * y))], lw: 0.18 }); };
      hat([[0, b1], [e, b1], [e, b2], [q, b2], [q, p], [L, p], [L, R - k], [L - k, R], [S, R], [fx, r], [0, r]], 0, 0.9); hat([[q, co], [m, co], [m, p], [q, p]], V, 0.5); hat([[m, i], [L, i], [L, p], [m, p]], 0, 0.35); hat([[m, co], [L - cl, co], [L, cs], [L, i], [m, i]], V, 0.9);
      for (const t of [R, R - k, p, i, cs]) put({ type: 'circle', cx: X, cy: 0, r: t, lw: 0.5 }); const at = (t, w) => [X + t * Math.cos(w), t * Math.sin(w)]; for (let n = 0; n < 6; n++) { const w = V + n * Math.PI / 3; line(...at(co, w), ...at(co, w + Math.PI / 3)); line(...at(co, w), ...at(i, w)); } line(X - R - 5, 0, X + R + 5, 0, ce); line(X, -R - 5, X, R + 5, ce);
      const dm = (x1, y1, x2, y2, ox, oy, rot, text) => put({ type: 'dim', kind: 'lin', x1, y1, x2, y2, ox, oy, rot, h: 2.5, dimstyle: st, text, color: 3, lw: 0.18 });
      [[m, L], [q, L], [S, L], [0, L]].forEach(([a, b], n) => dm(a, -R, b, -R, (a + b) / 2, -R - 9 - 7 * n, 0, '<>')); [[0, r, -16], [0, b1, -8], [L, cs, L + 8], [L, i, L + 16], [L, p, L + 24], [L, R - k, L + 32]].forEach(([x, t, o]) => dm(x, -t, x, t, o, 0, V, 'Ø<>')); dm(e, -b2, e, b2, e - 6, 0, V, 'Ø<>'); dm(X - R, -R, X - R, R, X - R - 9, 0, V, 'Ø<>'); dm(X - af / 2, 0, X + af / 2, 0, X, -R - 10, 0, '<>');
      put({ type: 'text', x: -20, y: R + 16, h: 4, rot: 0, text: '2ND TOOL SET - 7B2', align: 'left' });
      W.doc.entities = E; W.doc.nextId = E.length + 1; W.api.markDirty(); W.refreshAll(); W.zoomExtents(); window.__pdf = null; W.submit('EXPORTPDF');
    };
    /* the share of the space that both fill; bodies that coincide face by face can leave nothing in common, then nothing may be left when one is cut from the other */
    window.standing = (s) => K.placed(s, [0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
    window.same = (a, s) => { const lo = (q) => q.boundingBox.bounds[0], d = lo(a).map((v, i) => v - lo(s)[i]), m = K.placed(s, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, ...d, 1]), v = (q) => { try { return K.massProps(q).volume; } catch (e) { return 0; } }, A = v(a), B2 = v(s), c = v(K.boolean('intersect', a, m)), over = (p, q) => v(K.boolean('subtract', p, q)); return { a: A, b: B2, fill: c > 0 ? c / Math.max(A, B2) : 1 - Math.max(over(a, m), over(m, a), Math.abs(A - B2)) / A }; };
    window.log = () => [...document.querySelector('#cmdHistory').children].map((e) => e.textContent).join('\n');
}
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });
  const open = async () => {
    const page = await b.newPage({ viewport: { width: 1200, height: 800 } }); page.on('pageerror', (e) => check('no page errors', false, e.message));
    await page.route('https://webcad.test/**', (r) => { const p = path.join(ROOT, decodeURIComponent(new URL(r.request().url()).pathname)); fs.existsSync(p) ? r.fulfill({ contentType: MIME[path.extname(p)] || 'application/octet-stream', body: fs.readFileSync(p) }) : r.fulfill({ status: 404 }); });
    await page.goto('https://webcad.test/index.html'); await page.waitForFunction(() => window.Kernel && Kernel.ok(), null, { timeout: 60000 }); await page.evaluate(inPage); return page;
  };
  const DONE = /Compare the part with the drawing before|only the 2D was made|could not be built|no lines on this page|Error: /.source;
  /* the PDF that lies ready is opened; how much of the space of the part does the solid fill, and what is said? */
  const read = async (page, n, o) => {
    await page.evaluate((a) => { fresh(); WebCAD.S.projAngle = a; Pdf3D.open(window.__pdf, 'drawing.pdf'); }, o.angle || 'first'); await page.waitForFunction((d) => new RegExp(d).test(log()), DONE, { timeout: 120000 });
    return page.evaluate(([n, st]) => { const l = WebCAD.doc.entities.filter((e) => e.type === 'solid'), s = l.length === 1 ? Kernel.shapeOf(l[0]) : null; return { n: l.length, log: log(), ...(s ? { ok: Kernel.isValid(s), ...same(st ? standing(parts[n]().s) : lying(parts[n]().s), s) } : {}) }; }, [n, !!o.standing]);
  };
  const drawn = async (page, n, o = {}) => { await page.evaluate(([n, o]) => drawEnds(n, o), [n, o]); await page.waitForFunction(() => window.__pdf, null, { timeout: 30000 }); return read(page, n, o); };
  const fills = (n, r, least = 0.997) => check(n, r.n === 1 && r.ok && r.fill >= least && /shows every line of the views/.test(r.log), J({ n: r.n, ok: r.ok, fill: r.fill, volume: [r.a, r.b], log: r.log.slice(-600) }));

  const first = async () => {
    const page = await open();
    const notes = await page.evaluate(() => ['4x Ø6.6 THRU', '6x M3 x 6 DEEP, DRILL Ø2.5 x 8 DEEP ON Ø42 PCD', '4x Ø5.5 THRU, CSK Ø8 x 90°', '6 HOLES Ø5.5 THRU, CBORE Ø9.5 x 5.5 DEEP', '2x M5x0.8 TAP 10 DEEP'].map((s, i) => { const n = Pdf3D.holeNotes({ texts: [{ s, x: 0, y: 100 - 20 * i, h: 2.5, rot: 0 }] })[0]; if (n) delete n.texts; return n; }));
    const is = (a, w) => Object.entries(w).every(([k, v]) => (v && typeof v === 'object' ? a[k] && is(a[k], v) : a[k] === v));
    check('a note of a hole right through', is(notes[0], { n: 4, drill: { d: 6.6, thru: true } }), J(notes[0])); check('a note of a thread, its drill and its circle', is(notes[1], { n: 6, pcd: 42, thread: { d: 3, depth: 6 }, drill: { d: 2.5, depth: 8 } }), J(notes[1]));
    check('a note with a countersink', is(notes[2], { n: 4, drill: { d: 5.5, thru: true }, csk: { d: 8, ang: 90 } }), J(notes[2])); check('a note with a counterbore', is(notes[3], { n: 6, drill: { d: 5.5, thru: true }, cbore: { d: 9.5, depth: 5.5 } }), J(notes[3])); check('the pitch of a thread is not its depth', is(notes[4], { n: 2, thread: { d: 5, depth: 10 } }), J(notes[4]));
    fills('hexagon collar and rectangular flange, first angle', await drawn(page, 'collar'));
    fills('a square and a round flange of the same height, third angle', await drawn(page, 'pair', { angle: 'third' }));
    fills('the same in first angle, with only the view from the right', await drawn(page, 'pair', { only: 'right' }));
    const r = await drawn(page, 'twins', { only: 'right' }); check('what no view shows is said', r.n === 1 && /no view shows the shape of the step from 0 to 10/.test(r.log), r.log.slice(-600));
  };
  const second = async () => {
    const page = await open();
    fills('a collar with two flats behind a flange, third angle', await drawn(page, 'twins', { angle: 'third' }));
    fills('oval flange with a hub, first angle', await drawn(page, 'oval'));
    for (const [n, t, o] of [['slit', 'a ring with a slanting slit', {}], ['slitDown', 'the slit leans the other way, first angle', { angle: 'first' }], ['slitThru', 'the slit goes through both walls', {}], ['slitDown', 'the ring stands upright', { standing: true }]]) { await page.evaluate(([n, o]) => drawRing(n, o), [n, o]); await page.waitForFunction(() => window.__pdf, null, { timeout: 30000 }); const q = await read(page, n, { angle: 'third', ...o }); check(t, q.n === 1 && q.ok && q.fill > 0.995, J({ n: q.n, ok: q.ok, fill: q.fill, volume: [q.a, q.b], log: q.log.slice(-700) })); }
    { await page.evaluate(() => drawSet()); await page.waitForFunction(() => window.__pdf, null, { timeout: 30000 }); const q = await read(page, 'slit', { angle: 'third' });
      const z = await page.evaluate(() => { const v = (e) => Kernel.massProps(e).volume, t = toolSet(), l = WebCAD.doc.entities.filter((e) => e.type === 'solid').map((e) => v(Kernel.shapeOf(e))).sort((a, b) => b - a), w = [v(t.body), v(t.ring), v(t.plate), ...Array(6).fill(v(t.insert) / 6)].sort((a, b) => b - a); return { l, w }; });
      check('a tool set of four parts, the insert in six segments with a hexagon hole and its countersink', z.l.length === 9 && z.l.every((v, i) => Math.abs(v / z.w[i] - 1) < 0.002), J({ ...z, log: q.log.slice(-700) }));
      check('every size of it is used, and a title that starts with 2ND is no size', /Sizes on the drawing: 13\. Used for the 3D: 13\./.test(q.log), q.log.slice(-700)); }
    fills('the section stands upright, first angle', await drawn(page, 'oval', { standing: true })); fills('the section stands upright, third angle', await drawn(page, 'pair', { standing: true, angle: 'third' }));
    /* the sheet that Cadora itself makes: one view from the end, with what is behind in dashed lines */
    await page.evaluate(() => { fresh(); WebCAD.S.projAngle = 'first'; WebCAD.doc.entities = [{ id: 1, layer: '0', ...Kernel.toEnt(lying(parts.pair().s), 'Part') }]; WebCAD.doc.nextId = 2; WebCAD.api.markDirty(); WebCAD.refreshAll(); window.__pdf = null; WebCAD.submit('3DTO2D'); }); await page.waitForFunction(() => WebCAD.api.inLayout(), null, { timeout: 60000 }); await page.waitForTimeout(200);
    await page.evaluate(() => WebCAD.submit('EXPORTPDF')); await page.waitForFunction(() => window.__pdf, null, { timeout: 30000 }); fills('the sheet of 3DTO2D', await read(page, 'pair', {}));
  };
  await Promise.all([first(), second()]);
  await b.close(); console.log(fails ? `\n${fails} failed` : '\nAll passed'); process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
