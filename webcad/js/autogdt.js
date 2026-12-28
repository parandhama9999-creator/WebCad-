// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Datums and geometrical tolerances for the sheet of 3DTO2D (autodraw.js). They are PROPOSALS: a solid tells its shape, not what the part has
 * to do. The values are those of the general tolerances, ISO 2768-2, class H, K or L; the position of holes, which that standard leaves open,
 * is twice the general tolerance of the longest distance that locates them (ISO 2768-1, the class that usually goes along: f, m or c).
 *
 *   a part round about one axis:  datum A is the axis of its largest round surface; run-out of the other ones, squareness of the largest
 *                                 shoulder, position of holes along the axis
 *   any other part:               datum A is its largest flat face (flatness), B and C the faces that its sizes are measured from (squareness),
 *                                 position of the holes
 *
 * Everything here is in the coordinates of the model; autodraw.js finds the places on the paper. */
(() => {
  'use strict';
  const FORM = { to: [10, 30, 100, 300, 1000, 3000], H: [0.02, 0.05, 0.1, 0.2, 0.3, 0.4], K: [0.05, 0.1, 0.2, 0.4, 0.6, 0.8], L: [0.1, 0.2, 0.4, 0.8, 1.2, 1.6] };
  const SQUARE = { to: [100, 300, 1000, 3000], H: [0.2, 0.3, 0.4, 0.5], K: [0.4, 0.6, 0.8, 1], L: [0.6, 1, 1.5, 2] }, RUNOUT = { H: 0.1, K: 0.2, L: 0.5 };
  const LINEAR = { to: [3, 6, 30, 120, 400, 1000, 2000, 4000], H: [0.05, 0.05, 0.1, 0.15, 0.2, 0.3, 0.5, null], K: [0.1, 0.1, 0.2, 0.3, 0.5, 0.8, 1.2, 2], L: [0.2, 0.3, 0.5, 0.8, 1.2, 2, 3, 4] }, FINE = { H: 'f', K: 'm', L: 'c' };
  /* the value for a length in millimetres; null beyond the table */
  const from = (table, cls, mm) => { const i = table.to.findIndex((v) => mm <= v * (1 + 1e-9)); return i < 0 ? null : table[cls][i]; };
  const norm = (c) => (c === 'none' || c === 'None' ? 'none' : ['H', 'K', 'L'].includes(String(c || '').toUpperCase()) ? String(c).toUpperCase() : 'K');

  /* info, views, plan: what autodraw.js recognised and measured. Returns { items, why }; marks the sizes that locate holes as exact ones */
  function propose(info, views, plan, cls, unitK) {
    const { box, tol, near } = info, T = info.turned, items = [], list = Object.values(views), other = (v, a) => (v.h === a ? v.w : v.h), sign = (v, a) => (v.h === a ? v.sh : v.sw), mm = (v) => v * unitK;
    const val = (t) => (t == null ? null : String(+(t / unitK).toFixed(unitK > 10 ? 4 : 3))), across = (g, c) => [0, 1, 2].every((k) => k === g.a || Math.abs(g.c[k] - c[k]) <= tol + g.r * 1e-5);
    /* where a line at the coordinate c of axis a is seen in a view: the stretches of it, in view coordinates */
    const runs = (v, a, c, r) => {
      const h = v.h === a, x = c * sign(v, a), [p, q] = r.map((k) => k * sign(v, other(v, a))).sort((m, n) => m - n), out = [];
      for (const e of v.g.visible) if (e.type === 'line' || (e.type === 'pline' && e.pts.length)) {      // a circle seen from the side is a polyline that runs straight
        const X = e.pts ? e.pts.map((k) => k.x) : [e.x1, e.x2], Y = e.pts ? e.pts.map((k) => k.y) : [e.y1, e.y2], [m, n] = h ? [X, Y] : [Y, X], [a1, a2, b1, b2] = [Math.min(...m), Math.max(...m), Math.min(...n), Math.max(...n)]; if (!near(a1, x) || !near(a2, x)) continue; const s = [Math.max(p, Math.min(b1, b2)), Math.min(q, Math.max(b1, b2))]; if (s[1] - s[0] > tol) out.push(s); }
      return out.sort((m, n) => m[0] - n[0]);
    }, total = (l) => l.reduce((s, r) => s + r[1] - r[0], 0);
    /* a surface as a line in the view that shows it best; out: the side a pointer comes from */
    const line = (a, lines) => { const b = list.filter((v) => v.z !== a && lines[0].ext[other(v, a)]).map((v, i) => { const l = lines.map((o) => ({ a, h: v.h === a, at: o.c * sign(v, a), out: o.out * sign(v, a), runs: runs(v, a, o.c, o.ext[other(v, a)]) })).filter((o) => o.runs.length); return { v, l, s: l.reduce((s, o) => s + total(o.runs), 0) - i * tol }; }).filter((o) => o.l.length).sort((p, q) => q.s - p.s)[0]; return b && { v: b.v.key, lines: b.l }; };
    const add = (key, a, lines, sym, value, datums, o = {}) => { const at = value != null && line(a, lines); if (!at) return false; items.push({ key: `gd ${key}`, kind: 'line', ...at, sym, tol: value, datums, ...o }); return true; };
    const flats = []; for (const f of info.flats) { const g = flats.find((o) => o.a === f.a && o.n === f.n && near(o.c, f.c)); if (g) { g.ext = g.ext.map((r, k) => [Math.min(r[0], f.ext[k][0]), Math.max(r[1], f.ext[k][1])]); } else flats.push({ a: f.a, n: f.n, c: f.c, ext: f.ext.map((r) => r.slice()) }); }
    const len = (f, k) => f.ext[k][1] - f.ext[k][0], area = (f) => [0, 1, 2].filter((k) => k !== f.a).reduce((s, k) => s * len(f, k), 1), side = (f) => [{ c: f.c, out: f.n, ext: f.ext }];
    /* holes: all of a group must be located by sizes of their own, from the datums; those sizes then are the exact ones (framed) */
    const holes = (datums, fits) => {
      const good = plan.notes.filter((n) => n.holes && n.holes.length && n.holes.every((g) => { const l = plan.loc.get(g); return g.hole && fits(g) && l && l.length && l.every((d) => (d.kind || d.pos) && (d.kind || datums.ok(d.a))); }));
      for (const n of good) {
        const by = n.holes.flatMap((g) => plan.loc.get(g)), far = Math.max(...by.map((d) => (d.kind === 'ang' ? 0 : d.kind ? d.r : Math.abs(d.c1 - d.c0)))), t = from(LINEAR, cls, mm(far)); if (t == null) continue;
        n.gd = { sym: 'Position', dia: true, tol: val(+(2 * t).toFixed(3)), datums: datums.names }; by.forEach((d) => { d.exact = true; }); items.push({ key: `gd ${n.key}`, kind: 'hole', v: n.v });
      }
    };

    /* the axis: of a turned part, or of a shank in the middle of a head that is not round */
    let S = T && T.a; const mid = [0, 1, 2].map((k) => (box[k][0] + box[k][1]) / 2), full = (g) => g.full && g.span > 2 * Math.PI - 0.05 && !g.thread;
    if (!T) { const g = info.rounds.find((q) => !q.hole && full(q) && across(q, mid) && q.hi - q.lo > 0.45 * (box[q.a][1] - box[q.a][0])); if (g && info.rounds.filter((q) => q.full).every((q) => q.a === g.a && across(q, mid))) S = g.a; }
    if (S != null && S !== false) {
      const c = T ? T.c : mid, l = info.rounds.filter((g) => g.a === S && full(g) && across(g, c)).sort((p, q) => q.r * (q.hi - q.lo) - p.r * (p.hi - p.lo)), flat = info.rounds.filter((g) => !l.length && g.a === S && g.full && !g.thread && across(g, c));      // flat: a shaft with a flat along it
      const size = (g) => plan.lin.find((d) => d.a !== S && near(d.c0, g.c[d.a] - g.r) && near(d.c1, g.c[d.a] + g.r) && d.text), A = l.find(size) || flat.find(size); if (!A) return { items: [], why: 'no round surface that could be the datum' };
      items.push({ key: 'gd datum A', kind: 'axis', v: size(A).v, dim: size(A).key, letter: 'A' }); const seen = [];
      for (const g of l) {
        if (g === A || seen.length >= 5 || seen.some((q) => q.hole === g.hole && near(q.r, g.r)) || (g.hi - g.lo < 0.3 * g.r && g.hi - g.lo < 0.1 * (box[S][1] - box[S][0]))) continue;      // a groove needs none
        const ext = [0, 1, 2].map((k) => (k === S ? [g.lo, g.hi] : null)), k = [0, 1, 2].filter((q) => q !== S);
        const tries = k.map((a) => ({ a, v: list.find((v) => v.z !== S && v.z !== a) })).filter((o) => o.v); for (const o of tries) if (add(`run ${g.hole ? 'in' : 'out'} ${+g.r.toFixed(4)}`, o.a, [1, -1].map((s) => ({ c: g.c[o.a] + s * g.r, out: g.hole ? -s : s, ext })), 'Runout', val(RUNOUT[cls]), ['A'], { bore: g.hole })) { seen.push(g); break; }
      }
      const f = flats.filter((q) => q.a === S).sort((p, q) => area(q) - area(p) || p.c - q.c)[0]; if (f) { const k = [0, 1, 2].filter((q) => q !== S); add(`face ${'xyz'[S]}`, S, side(f), 'Perpendicularity', val(from(SQUARE, cls, mm(Math.min(Math.max(...k.map((q) => len(f, q))), A.hi - A.lo)))), ['A']); }
      if (T) holes({ names: ['A'], ok: () => true }, (g) => g.a === S);
      return { items };
    }

    /* flat faces: the sizes are measured from the lower ends, so these come first */
    const low = (f) => near(f.c, box[f.a][0]) && f.n < 0, ends = flats.filter((f) => low(f) || (near(f.c, box[f.a][1]) && f.n > 0)).sort((p, q) => area(q) * (low(q) ? 1.2 : 1) - area(p) * (low(p) ? 1.2 : 1));
    const A = ends.find((f) => line(f.a, side(f))); if (!A) return { items: [], why: 'no flat face that could be the datum' };
    const rest = ends.filter((f) => f.a !== A.a && low(f)), B = rest[0], C = B && rest.find((f) => f.a !== B.a), k = [0, 1, 2].filter((q) => q !== A.a), name = (f) => 'xyz'[f.a];
    if (!add(`face ${name(A)}`, A.a, side(A), 'Flatness', val(from(FORM, cls, mm(Math.max(...k.map((q) => len(A, q)))))), [], { letter: 'A' })) return { items: [], why: 'the part is too large for the table' };
    const square = (f, by) => val(from(SQUARE, cls, mm(Math.min(len(f, by.a), len(by, f.a))))), b = B && add(`face ${name(B)}`, B.a, side(B), 'Perpendicularity', square(B, A), ['A'], { letter: 'B' }), c = b && C && add(`face ${name(C)}`, C.a, side(C), 'Perpendicularity', square(C, A), ['A', 'B'], { letter: 'C' });
    if (c) holes({ names: ['A', 'B', 'C'], ok: (a) => a !== A.a || low(A) }, () => true);
    return { items };
  }
  window.AutoGDT = { propose, norm, FINE, value: { form: (c, l) => from(FORM, c, l), square: (c, l) => from(SQUARE, c, l), runout: (c) => RUNOUT[c], linear: (c, l) => from(LINEAR, c, l) } };
})();
