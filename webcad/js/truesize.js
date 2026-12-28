// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Drawings whose views are not drawn to scale: what stands in one view is found in the other one by its place and its number, not by its length.
 *
 *   polygonAbout()  the shape about the middle of a view from the end: a hexagon, a twelve-sided figure, a bi-hex
 *   hole()          the hole of a turned part that the view from the end shows with corners, also when it gets narrower inside
 *
 * Used by PDFTO3D and by DRAWCHECK. Plain arithmetic on what Pdf3D.sort() and Pdf3D.views() give, tested without the app. */
'use strict';
const TrueSize = (() => {
  const P = (x, y) => ({ x, y }), dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y), TAU = 2 * Math.PI, DEG = 180 / Math.PI, D3 = () => (typeof Pdf3D !== 'undefined' ? Pdf3D : require('./pdf3d.js'));
  const whole = (s) => s.k === 'arc' && Math.abs(s.sweep) > TAU - 0.03;

  /* closed runs of straight lines whose corners join two lines each */
  function rings(segs) {
    const l = segs.filter((s) => s.k === 'line' && dist(s.a, s.b) > 0.05), nodes = [], node = (q) => { let n = nodes.find((e) => dist(e.p, q) < 0.08); if (!n) { n = { p: q, s: [] }; nodes.push(n); } return n; }, ends = new Map(), out = [], seen = new Set(); if (l.length > 1500) return out;
    for (const s of l) { const e = [node(s.a), node(s.b)]; ends.set(s, e); for (const n of e) n.s.push(s); }
    for (const s0 of l) {
      if (seen.has(s0)) continue; const run = [s0], pts = [ends.get(s0)[0]]; let n = ends.get(s0)[1], ok = true; seen.add(s0);
      while (n !== pts[0]) { const next = n.s.length === 2 ? n.s.find((s) => !seen.has(s)) : null; if (!next) { ok = false; break; } seen.add(next); run.push(next); pts.push(n); const [a, b] = ends.get(next); n = a === n ? b : a; }
      if (ok && run.length > 2) out.push({ segs: run, pts: pts.map((q) => q.p) });
    }
    return out;
  }
  /* what a closed figure is: 'polygon' with n equal sides, 'bihex' with twelve points, or nothing regular. R to the corners, near to the sides */
  function regular(pts) {
    const n = pts.length; if (n < 3) return null; const c = P(pts.reduce((t, q) => t + q.x, 0) / n, pts.reduce((t, q) => t + q.y, 0) / n), r = pts.map((q) => dist(q, c)), R = Math.max(...r), turn = pts.map((q) => Math.atan2(q.y - c.y, q.x - c.x)), step = turn.map((w, i) => Math.abs(((turn[(i + 1) % n] - w) % TAU + TAU + Math.PI) % TAU - Math.PI));
    if (step.some((w) => Math.abs(w - TAU / n) > 0.035)) return null; const w0 = turn[r.indexOf(R)];
    if (r.every((v) => Math.abs(v / R - 1) < 0.012)) return { kind: 'polygon', n, c, R, near: R * Math.cos(Math.PI / n), w0, pts };
    if (n === 24) { const s = [0, 1].map((k) => r.filter((_, i) => i % 2 === k)), hi = Math.max(...s[0]) > Math.max(...s[1]) ? 0 : 1, m = s[1 - hi].reduce((a, b) => a + b, 0) / 12, want = Math.cos(Math.PI / 6) / Math.cos(Math.PI / 12); if (s[hi].every((v) => Math.abs(v / R - 1) < 0.012) && s[1 - hi].every((v) => Math.abs(v / m - 1) < 0.012) && Math.abs(m / R - want) < 0.02) return { kind: 'bihex', n: 12, c, R, near: R * Math.cos(Math.PI / 6), w0, pts }; }
    return null;
  }
  /* corners of a bi-hex (two hexagons, one turned by 30 degrees) or of a polygon */
  const corners = (kind, n, c, R, w0) => (kind === 'bihex' ? Array.from({ length: 24 }, (_, i) => { const r = i % 2 ? R * Math.cos(Math.PI / 6) / Math.cos(Math.PI / 12) : R, w = w0 + i * TAU / 24; return P(c.x + r * Math.cos(w), c.y + r * Math.sin(w)); }) : Array.from({ length: n }, (_, i) => P(c.x + R * Math.cos(w0 + i * TAU / n), c.y + R * Math.sin(w0 + i * TAU / n))));
  /* real units for a millimetre of paper of a figure, from the sizes that stand at it. The arrows say what is measured, whatever is written in front of the number */
  function scaleOfFigure(g, dims) {
    const at = (d) => { if (!d.q) return null; const ax = Math.abs(d.p.x - d.q.x) < 0.05 ? 'y' : Math.abs(d.p.y - d.q.y) < 0.05 ? 'x' : null; if (!ax) { const u = P((d.q.x - d.p.x) / d.L, (d.q.y - d.p.y) / d.L), t = g.pts.map((q) => (q.x - g.c.x) * u.x + (q.y - g.c.y) * u.y); return Math.abs(d.L - (Math.max(...t) - Math.min(...t))) < 0.03 * d.L ? 'slant' : null; } const l = g.pts.map((q) => q[ax]); return [d.p, d.q].every((e) => l.some((v) => Math.abs(v - e[ax]) < 0.12)) ? ax : null; };
    const l = dims.filter((d) => d.L > 0.2 && d.v > 0 && d.kind !== 'ang' && at(d)).map((d) => ({ d, f: d.v / d.L })).sort((a, b) => (a.d.loose ? 1 : 0) - (b.d.loose ? 1 : 0) || (a.d.across === 'flats' ? 0 : 1) - (b.d.across === 'flats' ? 0 : 1)); return l.length ? { f: l[0].f, d: l[0].d, all: l.map((q) => q.d) } : null;
  }
  /* the figures with corners about the middle of a round view, the innermost one first, and the circles about that middle */
  function polygonAbout(v) {
    const big = v.segs.filter(whole).sort((a, b) => b.r - a.r)[0]; if (!big) return null; const c = big.c, circles = []; for (const s of v.segs) if (whole(s) && dist(s.c, c) < 0.3 && !circles.some((r) => Math.abs(r - s.r) < 0.06)) circles.push(s.r);
    const l = rings(v.segs.filter((s) => s.role === 'line' || s.role === 'hidden')).map((g) => ({ ...g, ...(regular(g.pts) || { c: null }) })).filter((g) => g.kind && dist(g.c, c) < 0.35).sort((a, b) => a.R - b.R); return { c, circles: circles.sort((a, b) => a - b), figures: l };
  }
  /* the view from the end that belongs to a side view: a round one whose middle lies on the axis */
  function partner(v, ax, V) {
    const mid = (o) => { const f = polygonAbout(o); return f && Math.abs((ax.lying ? f.c.y : f.c.x) - ax.c) < 1.2 && f.circles[f.circles.length - 1] > 0.9 * Math.min(o.box.x2 - o.box.x1, o.box.y2 - o.box.y1) / 2 ? { o, ...f } : null; }, apart = (o) => (ax.lying ? Math.max(o.box.x1 - v.box.x2, v.box.x1 - o.box.x2) : Math.max(o.box.y1 - v.box.y2, v.box.y1 - o.box.y2));
    return V.filter((o) => o !== v && o.hatch.length < 4 && apart(o) > 0).map(mid).filter(Boolean).map((q) => ({ ...q, gap: apart(q.o), after: ax.lying ? q.o.box.x1 > v.box.x1 : q.o.box.y1 > v.box.y1 })).sort((a, b) => a.gap - b.gap)[0] || null;
  }

  /* A turned part whose hole has corners. m is what Pdf3D.turned() gave, with the hole still round and, when it had no size of its own, with a guessed one.
   * The figure in the view from the end gives its size, the section how it goes on inside. Changes m, or leaves it as it was */
  function hole(m, S, V) {
    const ax = m.axis, e = partner(m.view, ax, V); if (!e || !e.figures.length) return null; const own = (o) => o.d === undefined && o.loop && o.around;
    /* the wall of the hole in the section: one line, from one side of the body to the other */
    const walls = []; m.bodies.forEach((b, bi) => b.forEach((l, li) => { const R = l.raw && l.raw.length === l.pts.length ? l.raw : l.pts, n = R.length, U = R.map((p) => p.x), lo = Math.min(...U), hi = Math.max(...U); for (let i = 0; i < n; i++) { const a = R[i], q = R[(i + 1) % n]; if (l.bulges[i] || Math.abs(a.x - q.x) < 0.98 * (hi - lo) || Math.min(a.y, q.y) <= 0) continue; walls.push({ bi, li, i, j: (i + 1) % n, l, a, q, r: (a.y + q.y) / 2 }); } }));
    const w = walls.sort((a, b) => a.r - b.r)[0]; if (!w) return null; const [lo, hi] = w.a.x < w.q.x ? [w.a, w.q] : [w.q, w.a], slope = Math.abs(lo.y - hi.y) > 1e-3 * (hi.x - lo.x), regularCut = m.ops.filter(own); if (!slope && regularCut.length) return null;      // straight, and read already
    const g = e.figures[0], size = scaleOfFigure(g, [...e.o.dims, ...S.dims.filter((d) => !d.view)]), k = size ? size.f : e.o.k || m.view.k, reach = Math.max(...g.pts.map((q) => Math.abs(ax.lying ? q.y - g.c.y : q.x - g.c.x))) * k, big = e.figures[1], notes = [], used = size ? size.all.map((d) => d) : [];
    /* the narrow end is the one that is seen: a wide end would show the narrow one behind it */
    const small = lo.y <= hi.y ? lo : hi, wide = small === lo ? hi : lo, len = hi.x - lo.x, drawn = Math.atan2(wide.y - small.y, len) * DEG; let r2 = reach;
    if (slope) {
      const t = S.texts.filter((q) => q.size && q.size.kind === 'ang' && !q.sheet && q.size.v < 45 && Math.abs(q.size.v - drawn) < Math.max(1.5, 0.35 * drawn)).map((q) => ({ q, d: Math.hypot(Math.max(m.view.box.x1 - q.mid.x, 0, q.mid.x - m.view.box.x2), Math.max(m.view.box.y1 - q.mid.y, 0, q.mid.y - m.view.box.y2)) })).sort((a, b) => a.d - b.d)[0];
      if (big) { r2 = reach * big.R / g.R; } else if (t && t.d < 60) { r2 = reach + len * Math.tan(t.q.size.v / DEG); used.push({ t: t.q, text: t.q.s }); notes.push(`the hole gets wider by ${t.q.size.v}° on each side, measured at its corners`); } else { r2 = reach * wide.y / small.y; notes.push('the hole gets wider inside, as it is drawn: no angle is written'); }
      const see = e.after ? 1 : -1, way = D3().angleOf(S), at = way ? ((way === 'third') === (see > 0) ? hi : lo) : null; notes.push(`the sizes of the hole were taken at its narrow end${at && at !== small ? ': the view from the end should stand on the other side for that' : ''}`);
    }
    const o = (f) => g.pts.map((q) => { const x = (q.x - g.c.x) * k * f, y = (q.y - g.c.y) * k * f; return ax.lying ? P(y, x) : P(x, y); }), ring = (f) => { const pts = o(f); return { pts, bulges: pts.map(() => 0) }; }, f2 = r2 / reach, over = e.circles.length && Math.max(reach, r2) >= Math.max(...m.bodies.flat().flatMap((l) => l.pts.map((p) => p.y))); if (over) return null;
    for (const x of regularCut) m.ops.splice(m.ops.indexOf(x), 1); m.ops.push(slope ? { op: 'taper', a: lo.x, b: hi.x, la: ring(small === lo ? 1 : f2), lb: ring(small === lo ? f2 : 1) } : { op: 'cut', loop: ring(1), a: lo.x, b: hi.x, around: true, near: g.near * k, r: [] });
    const real = { lo: small === lo ? reach : r2, hi: small === lo ? r2 : reach }; for (const i of [w.i, w.j]) w.l.pts[i] = P(w.l.pts[i].x, Math.min(reach, r2) * 0.5);
    m.hole = { figure: g, k, partner: e, wall: { lo: { u: lo.x, was: lo.y, r: real.lo }, hi: { u: hi.x, was: hi.y, r: real.hi } }, small: reach, wide: r2, len }; m.used.push(...used); m.notes = m.notes.filter((n) => !/no depth in the side view/.test(n)); m.notes.push(...notes);
    if (g.kind === 'polygon' && g.n === 12 && S.texts.some((q) => BIHEX.test(q.s))) m.notes.push('the drawing says bi-hex, but it shows a figure with twelve equal sides, and that is what was made. DRAWCHECK can change it');
    return m.hole;
  }
  const BIHEX = /\b(bi|double)[\s-]*hex|\b12[\s-]*(pt|point)s?\b/i;
  return { rings, regular, corners, scaleOfFigure, polygonAbout, partner, hole, BIHEX, whole };
})();
if (typeof window !== 'undefined') window.TrueSize = TrueSize;
if (typeof module !== 'undefined') module.exports = TrueSize;
