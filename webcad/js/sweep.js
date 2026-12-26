// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* SWEEP (and EXTRUDE Path): closed objects, regions and flat faces of solids are swept along a path into solids, open curves into surfaces.
 *   - the path is a line, arc, circle, polyline, spline, ellipse, helix, 3D polyline or an edge of a solid; it lights up under the
 *     pointer together with the result;
 *   - a profile that stands square to an end of the path starts there, and stays where it is when the path starts inside it; a profile
 *     drawn flat is stood up at the end nearest to the pointer, its upper side staying up;
 *   - corners of the path are mitred; Scale and Twist change the profile evenly along the path. */
(() => {
  'use strict';
  const W = () => window.WebCAD, S3 = () => window.Solid3D, req = (type, prompt, o = {}) => ({ type, prompt, ...o }), opt = (r) => (r && r.option) || null, isPt = (r) => r && typeof r.x === 'number', fmt = (v) => Ent.fmt(v);
  const in3D = () => !!(window.View3D && View3D.active()), ready = () => !!(window.Kernel && Kernel.ok());
  const { add, sub, mul, dot, cross, len, norm } = CSG3.vec, arr = (p) => [p.x, p.y, p.z || 0], obj = (a) => ({ x: a[0], y: a[1], z: a[2] });
  const HOVER = 0x34d1ff, PICKED = 0xff8c1a, BAD = 0xff5a5a, STEP = 5 * Math.PI / 180;
  const planeOf = (e) => (Ent.hasPlane(e) ? e.plane : null), up3 = (pl, x, y) => arr(pl ? Ent.planeTo3D(pl, { x, y }) : { x, y, z: 0 });
  const off = (a, b) => len(sub(a, b)), turn = (v, k, a) => add(add(mul(v, Math.cos(a)), mul(cross(k, v), Math.sin(a))), mul(k, dot(k, v) * (1 - Math.cos(a))));      // v turned about the unit axis k
  const square = (t) => norm(cross(t, Math.abs(t[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]));

  /* ---------------- the path ---------------- */
  function pathOf(e) {
    const p = S3().pathOf(e); if (!p) return null;
    const w = () => { try { return Kernel.wireOf(e); } catch (x) { return null; } };
    const bent = (i) => e.type !== 'line' && e.type !== 'poly3d' && (e.type !== 'pline' || Math.abs((e.bulges || [])[i] || 0) > 1e-12), n = e.type === 'pline' ? e.pts.length : 0;
    if (e.type === 'spline' && e.pts.length > 2) {      // fine enough for a body with some width
      const z = Ent.splineBeziers(e), at = ([a, b, c, d], t) => { const u = 1 - t, k = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t]; return up3(planeOf(e), k[0] * a.x + k[1] * b.x + k[2] * c.x + k[3] * d.x, k[0] * a.y + k[1] * b.y + k[2] * c.y + k[3] * d.y); }, n = Math.max(12, Math.min(48, Math.round(600 / z.length)));
      p.pts = z.flatMap((b) => Array.from({ length: n }, (_, i) => at(b, i / n))); if (!e.closed) p.pts.push(at(z[z.length - 1], 1));
    }
    return pathFrom(p.pts, p.closed, { smooth: ['arc', 'circle', 'ellipse', 'spline', 'helix'].includes(e.type), round: [bent(0), bent(n - (e.closed ? 1 : 2))], helix: e.type === 'helix' ? e : null, straight: e.type === 'line' || e.type === 'poly3d' || (e.type === 'pline' && !(e.bulges || []).some((b) => Math.abs(b) > 1e-12)), wire: () => w() || Kernel.curveWire(p.pts) });
  }
  function pathFrom(list, closed, more) {
    const pts = []; for (const q of list) if (!pts.length || off(q, pts[pts.length - 1]) > 1e-9) pts.push(q);
    if (pts.length > 2 && off(pts[0], pts[pts.length - 1]) < 1e-6) { pts.pop(); closed = true; }
    return pts.length < 2 ? null : { pts, closed: closed && pts.length > 2, flip: false, ...more };
  }
  const reversed = (p) => ({ ...p, pts: p.pts.slice().reverse(), round: p.round && [p.round[1], p.round[0]], flip: !p.flip });
  const segs = (p) => p.pts.slice(0, p.closed ? undefined : -1).map((q, i) => norm(sub(p.pts[(i + 1) % p.pts.length], q)));
  /* the direction in which the path sets out, and the one in which it arrives; on a curve the first chord is turned back by its share of the bend */
  function outward(a, b, c, round) { const d = sub(b, a), e = sub(c, b), k = cross(d, e), s = len(k); return !round || s < 1e-12 * len(d) * len(e) || dot(d, e) < 0 ? norm(d) : turn(norm(d), mul(k, 1 / s), -Math.atan2(s, dot(d, e)) * len(d) / (len(d) + len(e))); }
  const startDir = (p) => { const [a, b, c] = p.pts; return p.helix ? helixAt(p, 0).T : outward(a, b, c || b, c && p.round && p.round[0]); };
  const endDir = (p) => { const n = p.pts.length, [a, b, c] = [p.pts[n - 1], p.pts[n - 2], p.pts[n - 3]]; return p.helix ? helixAt(p, n - 1).T : mul(outward(a, b, c || b, c && p.round && p.round[1]), -1); };
  function corners(p) { if (p.smooth) return new Set(); const d = segs(p), n = p.pts.length, out = new Set(); for (let i = p.closed ? 0 : 1; i < (p.closed ? n : n - 1); i++) if (dot(d[(i + d.length - 1) % d.length], d[i]) < Math.cos(7 * Math.PI / 180)) out.add(i); return out; }
  function helixAt(p, i) {
    const h = p.helix, n = p.pts.length - 1, t = (p.flip ? n - i : i) / n, s = h.ccw === false ? -1 : 1, w = s * h.turns * 2 * Math.PI, a = (h.a0 || 0) + w * t, r = h.r1 + (h.r2 - h.r1) * t, c = Math.cos(a), q = Math.sin(a), dr = h.r2 - h.r1;
    const T = mul(norm([dr * c - r * w * q, dr * q + r * w * c, h.h]), p.flip ? -1 : 1), R = [c, q, 0]; return { T, R: norm(sub(R, mul(T, dot(R, T)))) };
  }
  /* The frame of the profile at every point of the path: p, the axes X and Y (in the mitre plane at a turn), the direction T and how far along it is (0 to 1).
     X0: the first axis at the start, square to the path */
  function frames(p, X0) {
    const n = p.pts.length, d = segs(p), L = [0]; for (let i = 0; i < d.length; i++) L.push(L[i] + off(p.pts[(i + 1) % n], p.pts[i])); const all = L[d.length];
    if (p.helix) { const h0 = helixAt(p, 0), a = Math.atan2(dot(X0, cross(h0.T, h0.R)), dot(X0, h0.R)); return p.pts.map((q, i) => { const { T, R } = helixAt(p, i), X = turn(R, T, a); return { p: q, X, Y: cross(T, X), x: X, y: cross(T, X), T, f: L[i] / all }; }); }
    const bend = (X, a, b) => { const k = cross(a, b), s = len(k); return s < 1e-12 ? X : turn(X, mul(k, 1 / s), Math.atan2(s, dot(a, b))); };
    const X = [], ends = [startDir(p), endDir(p)]; X[0] = bend(X0, ends[0], d[0]); for (let i = 1; i < d.length; i++) X[i] = bend(X[i - 1], d[i - 1], d[i]);
    let gap = 0; if (p.closed) { const e = bend(X[d.length - 1], d[d.length - 1], d[0]); gap = Math.atan2(dot(cross(e, X[0]), d[0]), dot(e, X[0])); }      // a closed path that is not flat brings the frame back turned: spread over the length
    return p.pts.map((q, i) => {
      const o = Math.min(i, d.length - 1), a = i > 0 || p.closed ? d[(i + d.length - 1) % d.length] : d[0], t = d[o], x = turn(X[o], t, gap * L[i] / all), y = cross(t, x), m = p.closed || (i > 0 && i === o) ? norm(add(a, t)) : ends[i ? 1 : 0], k = dot(t, m), lean = (v) => (k > 1e-6 ? sub(v, mul(t, dot(v, m) / k)) : v);
      return { p: q, X: lean(x), Y: lean(y), x, y, T: m, f: L[i] / all };
    });
  }
  /* more points on long pieces, so that a twist shows evenly */
  function finer(p, twist) {
    const d = segs(p), n = p.pts.length, all = d.reduce((s, _, i) => s + off(p.pts[(i + 1) % n], p.pts[i]), 0), max = all * STEP / Math.max(STEP, Math.abs(twist)), pts = [];
    if (p.helix) return p;
    p.pts.forEach((q, i) => { pts.push(q); if (i >= d.length) return; const r = p.pts[(i + 1) % n], k = Math.min(400, Math.ceil(off(q, r) / max - 1e-9)); for (let j = 1; j < k; j++) pts.push(add(q, mul(sub(r, q), j / k))); }); return { ...p, pts };
  }

  /* ---------------- the profile and its place at the start ---------------- */
  /* loops of a profile in space, the outer one first */
  const loopsOf = (p) => { const pl = planeOf(p.e), l = p.face ? p.face.loops.map((q) => q.map((v) => [v.x, v.y])) : p.e.type === 'region' ? p.e.loops.map((q) => q.map((v) => [v.x, v.y])) : [p.loop]; return l.map((q) => q.map(([x, y]) => up3(pl, x, y))); };
  function middle(p) {      // centre of area; of an open curve: of its length
    const l = p.loop; let a = 0, x = 0, y = 0;
    if (!p.curve) l.forEach((q, i) => { const r = l[(i + 1) % l.length], c = q[0] * r[1] - r[0] * q[1]; a += c; x += (q[0] + r[0]) * c / 3; y += (q[1] + r[1]) * c / 3; });
    if (Math.abs(a) < 1e-12) { a = x = y = 0; l.slice(1).forEach((q, i) => { const s = Math.hypot(q[0] - l[i][0], q[1] - l[i][1]); a += s; x += (q[0] + l[i][0]) / 2 * s; y += (q[1] + l[i][1]) / 2 * s; }); }
    return a ? { w: Math.abs(a), c: [x / a, y / a] } : { w: 1, c: l[0] };
  }
  /* the profiles as one group: plane, middle and size (those on another plane go by themselves) */
  function groupsOf(profs) {
    const out = [];
    for (const p of profs) {
      const pl = planeOf(p.e), o = up3(pl, 0, 0), n = S3().planeNormal3(pl), x = sub(up3(pl, 1, 0), o), y = cross(n, x), m = middle(p), c = up3(pl, ...m.c);
      let g = out.find((q) => dot(q.n, n) > 1 - 1e-9 && Math.abs(dot(sub(o, q.o), n)) < 1e-6); if (!g) out.push(g = { o, n, x, y, w: 0, c: [0, 0, 0], list: [], box: [Infinity, Infinity, -Infinity, -Infinity] });
      g.c = mul(add(mul(g.c, g.w), mul(c, m.w)), 1 / (g.w + m.w)); g.w += m.w; g.list.push(p);
      for (const q of loopsOf(p)[0]) { const v = sub(q, g.o), a = dot(v, g.x), b = dot(v, g.y); g.box = [Math.min(g.box[0], a), Math.min(g.box[1], b), Math.max(g.box[2], a), Math.max(g.box[3], b)]; }
    }
    for (const g of out) g.size = Math.hypot(g.box[2] - g.box[0], g.box[3] - g.box[1]); return out;
  }
  const within = (g, q) => { const v = sub(q, g.o), a = dot(v, g.x), b = dot(v, g.y), m = g.size * 0.05; return a > g.box[0] - m && a < g.box[2] + m && b > g.box[1] - m && b < g.box[3] + m; };
  const upright = (g, t) => Math.abs(dot(g.n, t)) > Math.SQRT1_2 - 1e-9;
  /* the end of the path at which the profile starts */
  function setOut(p, groups, near) {
    if (p.closed) return p; const g = groups[0], q = reversed(p), at = (a) => within(g, a.pts[0]) && Math.abs(dot(sub(a.pts[0], g.o), g.n)) < g.size;
    for (const test of [(a) => at(a) && upright(g, startDir(a)), at]) { if (test(p)) return p; if (test(q)) return q; }
    return near(p.pts[0], q.pts[0]) ? p : q;
  }
  /* moves a profile from where it was drawn to the start of the path; null when it cannot be */
  function placeOf(g, p, o) {
    const S = p.pts[0], T = startDir(p), n = g.n, c = o.base || g.c, base = sub(c, mul(n, dot(sub(c, g.o), n))), { mmul, translate } = S3(); let M;
    const about = (R, from) => mmul(translate(...S), mmul(R, translate(...mul(from, -1)))), axes = (A, B) => [0, 1, 2, 3].flatMap((j) => [0, 1, 2, 3].map((i) => (i === 3 || j === 3 ? (i === j ? 1 : 0) : A.reduce((s, a, k) => s + a[i] * B[k][j], 0))));
    const hit = Math.abs(dot(n, T)) > 0.08 ? add(S, mul(T, dot(sub(g.o, S), n) / dot(T, n))) : null, from = !o.base && hit && within(g, hit) && upright(g, T) ? hit : base;      // the path starts inside the profile: it stays there
    if (!o.align) { if (!hit) return null; M = translate(...sub(S, from)); } else if (upright(g, T)) {
      const t = dot(n, T) < 0 ? mul(T, -1) : T, k = cross(n, t), s = len(k), r = (v) => (s < 1e-12 ? v : turn(v, mul(k, 1 / s), Math.atan2(s, dot(n, t)))); M = about(axes([r(g.x), r(g.y), t], [g.x, g.y, n]), from);
    } else { const u = norm(sub(n, mul(T, dot(n, T)))); M = about(axes([cross(u, mul(T, -1)), u, mul(T, -1)], [g.x, g.y, n]), from); }
    if (o.rot) M = mmul(S3().rotateAxis(S, mul(T, -1), o.rot * Math.PI / 180), M);
    return M;
  }

  /* ---------------- the body ---------------- */
  const go = (M, q) => arr(S3().xformPt3(M, obj(q)));
  /* the loops of a profile at every frame; { error } when the body would run into itself */
  function rings(loops, M, p0, o) {
    const twist = (o.twist || 0) * Math.PI / 180, k = o.scale == null ? 1 : o.scale, p = twist && !o.coarse ? finer(p0, twist) : p0, S = p.pts[0], T = startDir(p), X0 = square(T), Y0 = cross(T, X0), fr = frames(p, X0), n = p.pts.length, d = segs(p);
    for (let i = 1; i < d.length; i++) if (dot(d[i - 1], d[i]) < -0.9999) return { error: 'The path turns straight back on itself.' };
    /* a turning body needs more points on long sides than the corners alone */
    const side = twist && !o.coarse ? Math.max(...loops[0].map((q) => off(q, loops[0][0]))) / 10 : Infinity, more = (l) => l.flatMap((q, i) => { const r = l[i + 1] || (o.open ? q : l[0]), k = Math.max(1, Math.ceil(off(q, r) / side - 1e-9)); return Array.from({ length: k }, (_, j) => add(q, mul(sub(r, q), j / k))); });
    const out = loops.map((l) => { const c = more(l).map((q) => { const v = sub(go(M, q), S); return [dot(v, X0), dot(v, Y0), dot(v, T)]; });
      return { flat: c, at: fr.map((f, i) => { const s = 1 + (k - 1) * f.f, a = twist * f.f, C = Math.cos(a) * s, D = Math.sin(a) * s, end = !p.closed && (i === 0 || i === n - 1) ? s : 0; return c.map(([u, v, w]) => add(add(f.p, add(mul(f.X, u * C - v * D), mul(f.Y, u * D + v * C))), mul(f.T, w * end))); }) }; });
    if (p.helix) { const g = Math.abs(p.helix.h / p.helix.turns), z = out[0].at[0].map((q) => q[2]); if (p.helix.turns > 1 && Math.max(...z) - Math.min(...z) > g && Math.abs(p.helix.r1 - p.helix.r2) < 1e-9) return { error: 'The profile is higher than the distance between the turns of the helix.' }; }
    for (let i = 0; i < d.length; i++) { const A = out[0].at[i], B = out[0].at[(i + 1) % n], t = p.helix ? fr[i].T : d[i]; for (let j = 0; j < A.length; j++) if (dot(sub(B[j], A[j]), t) < 1e-9) return { error: 'The path bends more sharply than the profile is wide.' }; }
    return { list: out, closed: p.closed, fr, p };
  }
  function meshOf(r, open) {
    if (!open) return CSG3.loft(r.at, r.flat.map(([x, y]) => [x, y]), r.closed, true);
    const n = r.at[0].length, R = r.closed ? [...r.at, r.at[0]] : r.at, v = R.flat(2), t = []; for (let i = 0; i + 1 < R.length; i++) for (let j = 0; j + 1 < n; j++) { const a = i * n + j; t.push(a, a + 1, a + n, a + 1, a + n + 1, a + n); } return { v, t };
  }
  const areaOf = (m) => { let s = 0; const q = (i) => m.v.slice(3 * i, 3 * i + 3); for (let i = 0; i + 2 < m.t.length; i += 3) s += len(cross(sub(q(m.t[i + 1]), q(m.t[i])), sub(q(m.t[i + 2]), q(m.t[i])))) / 2; return s; };
  /* a profile with its holes, ready to be swept: meshes for the preview, or { error } */
  function body(p, holes, M, path, o) {
    const r = rings([...loopsOf(p), ...holes.flatMap((h) => loopsOf(h))], M, path, { ...o, open: !!p.curve }); if (r.error) return r;
    return { ...r, M, path, o, open: !!p.curve, meshes: r.list.map((l) => meshOf({ ...l, closed: r.closed }, !!p.curve)) };
  }
  const plain = (e) => (e.type === 'pline' && !(e.bulges || []).some((b) => Math.abs(b) > 1e-12)) || e.type === 'region';
  /* the exact shape, checked against the mesh; throws when the kernel cannot make it */
  function exactShape(p, holes, b) {
    const { path, o } = b, bent = corners(path).size > 0, k = o.scale == null ? 1 : o.scale, all = [p, ...holes]; let parts;
    if (bent && (k !== 1 || o.twist)) {
      if (o.twist || b.open || !path.straight || path.pts.length > 40 || !all.every((q) => !q.face && plain(q.e))) throw new Error('a path with corners');
      const only = { ...path, pts: path.pts.filter((_, i) => corners(path).has(i) || (!path.closed && (i === 0 || i === path.pts.length - 1))) }, r = rings(all.flatMap(loopsOf), b.M, only, { ...o, coarse: true }); if (r.error) throw new Error(r.error);
      parts = r.list.map((l) => Kernel.pieces(l.at));
    } else {
      const spine = path.flip ? Kernel.reversedWire(path.wire()) : path.wire(), size = Math.max(...b.list[0].flat.map((q) => Math.hypot(q[0], q[1]))) || 1, tw = (o.twist || 0) * Math.PI / 180;
      const guide = tw ? b.fr.map((f) => add(f.p, add(mul(f.x, size * Math.cos(tw * f.f)), mul(f.y, size * Math.sin(tw * f.f))))) : null;
      parts = all.flatMap((q) => (q.face ? Kernel.faceWires(q.face.face) : q.e.type === 'region' ? loopsOf(q).map((l) => Kernel.polyWire(l)) : [Kernel.wireOf(q.e)])).map((w) => Kernel.pipe(Kernel.transformed(w, b.M), spine, { helix: !!path.helix, scale: k, guide, open: b.open }));
    }
    const s = parts.slice(1).reduce((a, x) => a.cut(x), parts[0]), m = Kernel.massProps(s), want = b.open ? areaOf(b.meshes[0]) : b.meshes.reduce((v, x, i) => v + (i ? -1 : 1) * Math.abs(CSG3.volume(x)), 0), have = b.open ? m.area : m.volume;
    if (!(Math.abs(have - want) < want * 0.03) || !Kernel.isValid(s)) throw new Error('the exact result is not sound'); return s;
  }
  /* SWEEP as a step of the history of a solid (features.js) */
  function fromRecipe(n) {
    const loop = (e) => ({ e, loop: S3().loopOf(e) || (e.loops ? e.loops[0].map((q) => [q.x, q.y]) : []) }), p = loop(n.prof), holes = (n.holes || []).map(loop); let path = pathOf(n.path); if (n.flip) path = reversed(path);
    const b = body(p, holes, n.M, path, { scale: n.scale, twist: n.twist }); if (b.error) throw new Error(b.error.replace(/\.$/, '').toLowerCase()); return exactShape(p, holes, b);
  }

  /* ---------------- the command ---------------- */
  function* sweepAlong(api, profs) {
    const o = { align: true, base: null, scale: 1, twist: 0, rot: 0 }, groups = groupsOf(profs), nests = S3().nestProfiles(profs), ids = new Set(profs.map((p) => p.id).filter((x) => x != null)), known = new Map(), typed = S3().typedValue();
    const outline = (p) => loopsOf(p).map((l) => (p.curve ? l : [...l, l[0]])), lines = profs.flatMap(outline);
    /* the path under the pointer, or the picked one: an object, or the edge of a solid nearest to the pointer */
    const paths = (id) => { if (!known.has(id)) { const e = api.get(id); let r = []; if (e && !ids.has(id)) { if (e.type !== 'solid') { const p = pathOf(e); if (p) r = [{ ...p, id, e }]; } else if (ready() && Kernel.hasBrep(e)) r = Kernel.edgeList(Kernel.shapeOf(e)).map((x) => pathFrom(x.pts, false, { straight: x.pts.length === 2, edge: true, smooth: true, round: [true, true], wire: () => Kernel.wireFrom([x.edge]) })).filter(Boolean); } known.set(id, r); } return known.get(id); };
    function under(id, pt) {
      const l = id == null ? [] : paths(id); let p = l[0]; if (!p) return null;
      if (p.edge) { const h = in3D() ? View3D.nearestPoly(l.map((x) => (x.closed ? [...x.pts, x.pts[0]] : x.pts)), 14, true) : null; if (!h) return null; p = l[h.i]; }
      const near = (a, b) => { if (in3D() && !pt) { const h = View3D.nearestPoly([[a, a], [b, b]], Infinity); return !h || h.i === 0; } const q = pt || [0, 0, 0], k = in3D() ? 3 : 2; return off(a.slice(0, k).concat(k < 3 ? 0 : []), q.slice(0, k).concat(k < 3 ? 0 : [])) <= off(b.slice(0, k).concat(k < 3 ? 0 : []), q.slice(0, k).concat(k < 3 ? 0 : [])); };
      return setOut(p, groups, near);
    }
    /* all bodies for a path, or { error } */
    let memoKey = '', memo = null;
    function bodies(p, o) {
      const key = JSON.stringify([p.pts[0], p.pts[1], p.pts.length, p.id, o]); if (key === memoKey) return memo; memoKey = key;
      if (p.closed && (o.scale !== 1 || o.twist)) return (memo = { error: 'Scale and twist need a path with two ends.' });
      const place = new Map(); for (const g of groups) { const M = placeOf(g, p, o); if (!M) return (memo = { error: 'The profile lies along the path. Turn alignment on.' }); g.list.forEach((x) => place.set(x, M)); }
      const list = nests.map((n) => ({ ...body(n.outer, n.holes, place.get(n.outer), p, o), n })), bad = list.find((b) => b.error); return (memo = bad ? { error: bad.error } : { list });
    }
    const lit = (l, color, wide) => (in3D() ? [{ type: 'hl3d', polys: l, color, wide, dots: false }] : l.map((q) => ({ type: 'pline', pts: q.map((v) => ({ x: v[0], y: v[1] })) })));
    function show(p, o) {
      if (!p) return in3D() ? lit(lines, PICKED, 2) : []; const b = bodies(p, o), l = [p.closed ? [...p.pts, p.pts[0]] : p.pts];
      return [...(b.list || []).flatMap((x) => x.meshes.map((m) => ({ ...S3().solidEnt(m, 'Sweep'), _pvResult: true }))), ...(in3D() ? lit(lines, PICKED, 2) : []), ...lit(l, b.error ? BAD : HOVER, 3)];
    }
    let last = null; const pointed = (c) => { const id = in3D() ? View3D.hoverId() : W()._int.hoverId(), p = id != null ? under(id, in3D() || !c ? null : [c.x, c.y, 0]) : null; if (p) last = p; return p; };
    function* value(prompt, now, put) { api.preview = () => show(last, put(typed.get() ?? now)); const v = yield req('number', prompt, { default: now }); api.preview = null; return typeof v === 'number' ? put(v) : o; }
    api.highlight = [...ids];
    try {
      for (;;) {
        api.preview = (c) => show(pointed(c), o);
        const r = yield req('entity', 'Select sweep path or [Alignment/Base point/Scale/Twist/Rotate]', { options: ['Alignment', 'Base point', 'Scale', 'Twist', 'Rotate'] }), k = opt(r); api.preview = null;
        if (k === 'Alignment') { const a = opt(yield req('keyword', `Stand the profile square to the path? [Yes/No] <${o.align ? 'Yes' : 'No'}>`, { options: ['Yes', 'No'], default: { option: o.align ? 'Yes' : 'No' } })); if (a) o.align = a === 'Yes'; continue; }
        if (k === 'Base point') { api.preview = () => lit(lines, PICKED, 2); const b = yield req('point', 'Specify the point of the profile that follows the path'); api.preview = null; if (isPt(b)) o.base = arr(b); continue; }
        if (k === 'Scale') { const v = yield* value(`Specify the scale at the end of the path <${fmt(o.scale)}>`, o.scale, (s) => ({ ...o, scale: s > 0 ? s : o.scale })); if (v.scale > 0) o.scale = v.scale; continue; }
        if (k === 'Twist') { o.twist = (yield* value(`Specify the twist angle over the whole path <${fmt(o.twist)}>`, o.twist, (t) => ({ ...o, twist: t }))).twist; continue; }
        if (k === 'Rotate') { o.rot = (yield* value(`Specify the angle of the profile at the start <${fmt(o.rot)}>`, o.rot, (t) => ({ ...o, rot: t }))).rot; continue; }
        if (!r || !r.id) return;
        if (ids.has(r.id)) { api.log('That is the profile. Select the path.'); continue; }
        const e = api.get(r.id), pt = r.pt && !in3D() ? arr(r.pt) : null, p = under(r.id, pt);
        if (!p) { api.log(e && e.type === 'solid' ? 'Point at an edge of the solid.' : 'That object cannot be a path. Select a line, arc, circle, polyline, spline, ellipse, helix or an edge of a solid.'); continue; }
        const b = bodies(p, o); if (b.error) { api.log(b.error, 'err'); continue; }
        let n = 0, m = 0;
        for (const x of b.list) {
          const q = x.n.outer, holes = x.n.holes, S = S3(); let ent = S.exact(q.curve ? 'Swept surface' : 'Sweep', () => exactShape(q, holes, x), q.curve ? { surface: true } : {});
          if (ent && !q.curve && !q.face && holes.every((h) => !h.face) && !p.edge) ent = S.feat(ent, { op: 'sweep', prof: Features.profileCopy(q.e), holes: holes.map((h) => Features.profileCopy(h.e)), path: Features.profileCopy(e), flip: p.flip, M: x.M, scale: o.scale, twist: o.twist });
          if (!ent && q.curve) { api.log('The surface cannot be made along this path.', 'err'); continue; }
          if (!ent) ent = S.solidEnt(x.meshes.slice(1).reduce((a, c) => CSG3.boolean('subtract', a, c), x.meshes[0]), 'Sweep');
          api.add({ ...ent, ...(q.curve ? { surface: true } : {}), ...(q.face ? {} : S.keepProps(q.e)) }); if (q.curve) m++; else n++;
        }
        if (!n && !m) continue;
        S3().removeProfiles(api, profs); if ((W().S.delobj ?? 1) !== 0 && !p.edge && e.type !== 'helix') api.remove(r.id);
        api.log(`${[n && `${n} solid(s)`, m && `${m} surface(s)`].filter(Boolean).join(' and ')} swept.`); return;
      }
    } finally { typed.stop(); api.preview = null; api.highlight = []; }
  }
  function* SWEEP(api) { const profs = yield* S3().profilesOrFaces(api, { verb: 'sweep', done: 'swept', open: true }); if (profs.length) yield* sweepAlong(api, profs); }
  window.SweepTool = { sweepAlong, fromRecipe };
  Commands.defs.SWEEP = [SWEEP, 'Sweeps closed objects, regions and faces of solids along a path into solids, open curves into surfaces'];
})();
