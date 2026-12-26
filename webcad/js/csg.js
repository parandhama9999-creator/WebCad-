/* Cadora — 3D solid kernel (mesh based).
 * Solids are closed triangle meshes { v: [x,y,z,...], t: [i,j,k,...] }.
 * Booleans use BSP-tree constructive solid geometry (iterative, so large meshes don't overflow the stack).
 * The BSP algorithm follows csg.js by Evan Wallace (MIT); see THIRD_PARTY_LICENSES.md.
 * The desktop app runs the same algorithm in Rust (src-tauri/src/csg.rs) for speed; see Solid3D.boolean.
 * Primitives, extrude, revolve and sweep build meshes directly. Units: drawing units (mm). */
'use strict';

const CSG3 = (() => {
  const EPS = 1e-5;
  /* ---------- vector helpers (arrays [x,y,z]) ---------- */
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const len = (a) => Math.hypot(a[0], a[1], a[2]);
  const norm = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

  /* ---------- BSP CSG ---------- */
  class Plane {
    constructor(n, w) { this.n = n; this.w = w; }
    static fromPoints(pts) {
      // Newell normal: robust for slightly non-planar or nearly degenerate polygons
      let nx = 0, ny = 0, nz = 0;
      for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; nx += (a[1] - b[1]) * (a[2] + b[2]); ny += (a[2] - b[2]) * (a[0] + b[0]); nz += (a[0] - b[0]) * (a[1] + b[1]); }
      const l = Math.hypot(nx, ny, nz);
      if (l < 1e-14) return null;
      const n = [nx / l, ny / l, nz / l];
      let c = [0, 0, 0]; for (const p of pts) c = add(c, p);
      return new Plane(n, dot(n, mul(c, 1 / pts.length)));
    }
    clone() { return new Plane(this.n.slice(), this.w); }
    flip() { this.n = [-this.n[0], -this.n[1], -this.n[2]]; this.w = -this.w; }
    split(poly, cf, cb, front, back) {
      const n = this.n, w = this.w, vs = poly.v, types = new Array(vs.length);
      let type = 0;
      for (let i = 0; i < vs.length; i++) { const t = dot(n, vs[i]) - w; const ty = t < -EPS ? 2 : t > EPS ? 1 : 0; type |= ty; types[i] = ty; }
      if (type === 0) (dot(n, poly.p.n) > 0 ? cf : cb).push(poly);
      else if (type === 1) front.push(poly);
      else if (type === 2) back.push(poly);
      else {
        const f = [], b = [];
        for (let i = 0; i < vs.length; i++) {
          const j = (i + 1) % vs.length, ti = types[i], tj = types[j], vi = vs[i], vj = vs[j];
          if (ti !== 2) f.push(vi);
          if (ti !== 1) b.push(vi);
          if ((ti | tj) === 3) { const t = (w - dot(n, vi)) / dot(n, sub(vj, vi)); const v = lerp(vi, vj, t); f.push(v); b.push(v); }
        }
        if (f.length >= 3) front.push(new Poly(f, poly.p.clone()));
        if (b.length >= 3) back.push(new Poly(b, poly.p.clone()));
      }
    }
  }
  class Poly {
    constructor(v, p) { this.v = v; this.p = p || Plane.fromPoints(v); }
    clone() { return new Poly(this.v.slice(), this.p.clone()); }
    flip() { this.v = this.v.slice().reverse(); this.p.flip(); }
  }
  class Node {
    constructor(polys) { this.plane = null; this.front = null; this.back = null; this.polys = []; if (polys) this.build(polys); }
    nodes() { const out = [], st = [this]; while (st.length) { const n = st.pop(); out.push(n); if (n.front) st.push(n.front); if (n.back) st.push(n.back); } return out; }
    invert() { for (const n of this.nodes()) { for (const p of n.polys) p.flip(); if (n.plane) n.plane.flip(); const t = n.front; n.front = n.back; n.back = t; } }
    clipPolygons(polys) {
      const out = [], st = [[this, polys]];
      while (st.length) {
        const [n, ps] = st.pop();
        if (!n.plane) { for (const p of ps) out.push(p); continue; }
        const f = [], b = [];
        for (const p of ps) n.plane.split(p, f, b, f, b);
        if (n.front) st.push([n.front, f]); else for (const p of f) out.push(p);
        if (n.back) st.push([n.back, b]);
      }
      return out;
    }
    clipTo(bsp) { for (const n of this.nodes()) n.polys = bsp.clipPolygons(n.polys); }
    all() { const out = []; for (const n of this.nodes()) for (const p of n.polys) out.push(p); return out; }
    build(polys) {
      const st = [[this, polys]];
      while (st.length) {
        const [n, ps] = st.pop();
        if (!ps.length) continue;
        if (!n.plane) n.plane = ps[0].p.clone();
        const f = [], b = [];
        for (const p of ps) n.plane.split(p, n.polys, n.polys, f, b);
        if (f.length) { if (!n.front) n.front = new Node(); st.push([n.front, f]); }
        if (b.length) { if (!n.back) n.back = new Node(); st.push([n.back, b]); }
      }
    }
  }
  function boolPolys(op, pa, pb) {
    const A = new Node(pa.map((p) => p.clone())), B = new Node(pb.map((p) => p.clone()));
    if (op === 'union') { A.clipTo(B); B.clipTo(A); B.invert(); B.clipTo(A); B.invert(); A.build(B.all()); return A.all(); }
    if (op === 'subtract') { A.invert(); A.clipTo(B); B.clipTo(A); B.invert(); B.clipTo(A); B.invert(); A.build(B.all()); A.invert(); return A.all(); }
    if (op === 'intersect') { A.invert(); B.clipTo(A); B.invert(); A.clipTo(B); B.clipTo(A); A.build(B.all()); A.invert(); return A.all(); }
    throw new Error('Unknown boolean ' + op);
  }

  /* ---------- mesh <-> polygons ---------- */
  function toPolys(mesh) {
    const v = mesh.v, t = mesh.t, out = [];
    for (let i = 0; i < t.length; i += 3) {
      const a = [v[3 * t[i]], v[3 * t[i] + 1], v[3 * t[i] + 2]], b = [v[3 * t[i + 1]], v[3 * t[i + 1] + 1], v[3 * t[i + 1] + 2]], c = [v[3 * t[i + 2]], v[3 * t[i + 2] + 1], v[3 * t[i + 2] + 2]];
      if (len(cross(sub(b, a), sub(c, a))) < 1e-12) continue;
      const pl = Plane.fromPoints([a, b, c]); if (pl) out.push(new Poly([a, b, c], pl));
    }
    return out;
  }
  /* polygons (convex, planar) -> welded, watertight indexed triangle mesh with flat faces re-triangulated */
  function fromPolys(polys) {
    let bb = [Infinity, -Infinity];
    for (const p of polys) for (const x of p.v) { bb[0] = Math.min(bb[0], x[0], x[1], x[2]); bb[1] = Math.max(bb[1], x[0], x[1], x[2]); }
    const tol = Math.max(5e-4, (bb[1] - bb[0]) * 4e-6), grid = new Map(), v = [];
    const cell = (x) => Math.floor(x / tol);
    const id = (p) => {
      const cx = cell(p[0]), cy = cell(p[1]), cz = cell(p[2]);
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) {
        const l = grid.get((cx + dx) + ',' + (cy + dy) + ',' + (cz + dz)); if (!l) continue;
        for (const i of l) if (Math.abs(v[3 * i] - p[0]) <= tol && Math.abs(v[3 * i + 1] - p[1]) <= tol && Math.abs(v[3 * i + 2] - p[2]) <= tol) return i;
      }
      const i = v.length / 3; v.push(p[0], p[1], p[2]);
      const k = cx + ',' + cy + ',' + cz; const l = grid.get(k); if (l) l.push(i); else grid.set(k, [i]);
      return i;
    };
    const loops = [];
    for (const p of polys) {
      const ids = []; for (const x of p.v) { const i = id(x); if (ids[ids.length - 1] !== i) ids.push(i); }
      while (ids.length > 1 && ids[0] === ids[ids.length - 1]) ids.pop();
      if (ids.length >= 3) loops.push(ids);
    }
    const m = repairAndTriangulate(v, loops, tol);
    const base = removeFins(m), pinned = new Set();
    let r = simplifyFlat(base, pinned);
    if (r.fallback.size) { for (const i of r.fallback) pinned.add(i); r = simplifyFlat(base, pinned); }
    return fillTinyHoles(dropIsolatedSlivers(r.mesh, tol), tol);
  }
  /* close tiny boundary loops (a few vertices, smaller than ~50 weld tolerances) left by numerical noise */
  function fillTinyHoles(m, tol) {
    const t = m.t, v = m.v, fwd = new Set(), nxt = new Map();
    for (let i = 0; i < t.length; i += 3) for (let k = 0; k < 3; k++) fwd.add(t[i + k] + ',' + t[i + (k + 1) % 3]);
    for (const key of fwd) { const [a, b] = key.split(',').map(Number); if (!fwd.has(b + ',' + a)) { if (nxt.has(a)) return m; nxt.set(a, b); } }
    if (!nxt.size) return m;
    const used = new Set(), add = [];
    for (const s0 of nxt.keys()) {
      if (used.has(s0)) continue;
      const lp = []; let c = s0, guard = 0;
      while (c !== undefined && !used.has(c) && guard++ < 12) { used.add(c); lp.push(c); c = nxt.get(c); }
      if (c !== s0 || lp.length < 3 || lp.length > 10) continue;
      let ext = 0; for (const i of lp) for (const j of lp) ext = Math.max(ext, Math.hypot(v[3 * i] - v[3 * j], v[3 * i + 1] - v[3 * j + 1], v[3 * i + 2] - v[3 * j + 2]));
      let nx = 0, ny = 0, nz = 0, per = 0;
      for (let k = 0; k < lp.length; k++) { const i = lp[k], j = lp[(k + 1) % lp.length]; const a = [v[3 * i], v[3 * i + 1], v[3 * i + 2]], b = [v[3 * j], v[3 * j + 1], v[3 * j + 2]]; nx += (a[1] - b[1]) * (a[2] + b[2]); ny += (a[2] - b[2]) * (a[0] + b[0]); nz += (a[0] - b[0]) * (a[1] + b[1]); per += len(sub(b, a)); }
      const area = Math.hypot(nx, ny, nz) / 2;
      if (ext > 50 * tol && area > 2 * tol * per) continue;
      for (let k = 1; k < lp.length - 1; k++) add.push(lp[0], lp[k + 1], lp[k]);
    }
    return add.length ? { v, t: t.concat(add) } : m;
  }
  /* zero-height triangles whose edges are not shared with any other triangle (left over by T-junction collapse) */
  function dropIsolatedSlivers(m, tol = 1e-6) {
    const v = m.v, t = m.t, em = new Map();
    for (let i = 0; i < t.length; i += 3) for (let k = 0; k < 3; k++) { const key = t[i + k] + ',' + t[i + (k + 1) % 3]; em.set(key, (em.get(key) || 0) + 1); }
    const P3 = (i) => [v[3 * i], v[3 * i + 1], v[3 * i + 2]], keep = [];
    let dropped = 0;
    for (let i = 0; i < t.length; i += 3) {
      const a = P3(t[i]), b = P3(t[i + 1]), c = P3(t[i + 2]);
      const L = Math.max(len(sub(b, a)), len(sub(c, b)), len(sub(a, c))), h = len(cross(sub(b, a), sub(c, a))) / Math.max(L, 1e-30);
      if (h < 2 * tol) {
        let shared = false;
        for (let k = 0; k < 3; k++) if (em.has(t[i + (k + 1) % 3] + ',' + t[i + k])) { shared = true; break; }
        if (!shared) { dropped++; continue; }
      }
      keep.push(t[i], t[i + 1], t[i + 2]);
    }
    return dropped ? clean({ v, t: keep }) : m;
  }
  /* insert vertices that lie on polygon edges (T-junctions), then triangulate each convex loop */
  function repairAndTriangulate(v, loops, tol = 1e-6) {
    const nv = v.length / 3;
    const order = Array.from({ length: nv }, (_, i) => i).sort((a, b) => v[3 * a] - v[3 * b]);
    const xs = order.map((i) => v[3 * i]);
    const lowerBound = (x) => { let lo = 0, hi = xs.length; while (lo < hi) { const m = (lo + hi) >> 1; if (xs[m] < x) lo = m + 1; else hi = m; } return lo; };
    const P3 = (i) => [v[3 * i], v[3 * i + 1], v[3 * i + 2]];
    const t = [];
    for (const loop of loops) {
      const full = [];
      for (let k = 0; k < loop.length; k++) {
        const ia = loop[k], ib = loop[(k + 1) % loop.length], a = P3(ia), b = P3(ib), d = sub(b, a), L2 = dot(d, d);
        full.push(ia);
        if (L2 < 1e-18) continue;
        const x0 = Math.min(a[0], b[0]) - tol, x1 = Math.max(a[0], b[0]) + tol;
        const extra = [];
        for (let s = lowerBound(x0); s < xs.length && xs[s] <= x1; s++) {
          const j = order[s]; if (j === ia || j === ib) continue;
          const pj = P3(j), tt = dot(sub(pj, a), d) / L2;
          if (tt <= 1e-9 || tt >= 1 - 1e-9) continue;
          const off = sub(pj, add(a, mul(d, tt)));
          if (dot(off, off) <= tol * tol) extra.push([tt, j]);
        }
        extra.sort((p, q2) => p[0] - q2[0]);
        for (const [, j] of extra) if (full[full.length - 1] !== j) full.push(j);
      }
      if (full.length === loop.length) { for (let k = 1; k < full.length - 1; k++) t.push(full[0], full[k], full[k + 1]); continue; }
      let c = [0, 0, 0]; for (const i of loop) c = add(c, P3(i)); c = mul(c, 1 / loop.length);
      const ci = v.length / 3; v.push(c[0], c[1], c[2]);
      for (let k = 0; k < full.length; k++) t.push(ci, full[k], full[(k + 1) % full.length]);
    }
    return clean({ v, t });
  }
  /* remove pairs of identical triangles with opposite winding (zero-thickness fins) and duplicates */
  function removeFins(m) {
    const seen = new Map(), keep = new Array(m.t.length / 3).fill(true);
    for (let f = 0; f < m.t.length / 3; f++) {
      const tri = [m.t[3 * f], m.t[3 * f + 1], m.t[3 * f + 2]], s = tri.slice().sort((a, b) => a - b), key = s.join(',');
      const mn = tri.indexOf(s[0]), par = tri[(mn + 1) % 3] === s[1];   // winding parity
      const o = seen.get(key);
      if (!o) { seen.set(key, [{ f, par }]); continue; }
      const opp = o.findIndex((x) => x.par !== par);
      if (opp >= 0) { keep[o[opp].f] = false; keep[f] = false; o.splice(opp, 1); } else keep[f] = false;
    }
    const t = []; for (let f = 0; f < keep.length; f++) if (keep[f]) t.push(m.t[3 * f], m.t[3 * f + 1], m.t[3 * f + 2]);
    return clean({ v: m.v, t });
  }
  /* re-triangulate each connected flat region (same plane) from its boundary loops: far fewer triangles, no slivers */
  function simplifyFlat(m, pinned = new Set()) {
    const fallback = new Set();
    const v = m.v, t = m.t, nt = t.length / 3;
    const P3 = (i) => [v[3 * i], v[3 * i + 1], v[3 * i + 2]];
    const N = new Array(nt), D = new Array(nt), A = new Array(nt);
    for (let f = 0; f < nt; f++) { const a = P3(t[3 * f]), c = cross(sub(P3(t[3 * f + 1]), a), sub(P3(t[3 * f + 2]), a)); A[f] = len(c) / 2; N[f] = norm(c); D[f] = dot(N[f], a); }
    const emap = new Map(); const ek = (i, j) => i * 4194304 + j;
    for (let f = 0; f < nt; f++) for (let k = 0; k < 3; k++) emap.set(ek(t[3 * f + k], t[3 * f + (k + 1) % 3]), f);
    const region = new Int32Array(nt).fill(-1), out = [], groups = [];
    for (let f0 = 0; f0 < nt; f0++) {
      if (region[f0] >= 0) continue;
      const fs = [f0]; region[f0] = f0;
      for (let q = 0; q < fs.length; q++) {
        const f = fs[q];
        for (let k = 0; k < 3; k++) {
          const g = emap.get(ek(t[3 * f + (k + 1) % 3], t[3 * f + k]));
          if (g === undefined || region[g] >= 0) continue;
          if (dot(N[g], N[f0]) > 1 - 1e-9 && Math.abs(D[g] - D[f0]) < 1e-6 * Math.max(1, Math.abs(D[f0]))) { region[g] = f0; fs.push(g); }
        }
      }
      groups.push(fs);
    }
    // regions touching each vertex: a vertex on a straight edge between exactly two regions can be dropped by both
    const vreg = new Map();
    for (let f = 0; f < nt; f++) for (let k = 0; k < 3; k++) { const i = t[3 * f + k]; let st = vreg.get(i); if (!st) vreg.set(i, st = new Set()); st.add(region[f]); }
    for (const fs of groups) {
      const f0 = fs[0];
      const keepOld = () => { for (const f of fs) { out.push(t[3 * f], t[3 * f + 1], t[3 * f + 2]); for (let k = 0; k < 3; k++) fallback.add(t[3 * f + k]); } };
      if (fs.length <= 2) { keepOld(); continue; }
      // boundary directed edges of the region
      const inR = new Set(fs), next = new Map();
      let nb = 0, bad = false;
      for (const f of fs) for (let k = 0; k < 3; k++) {
        const i = t[3 * f + k], j = t[3 * f + (k + 1) % 3], g = emap.get(ek(j, i));
        if (g !== undefined && inR.has(g)) continue;
        if (next.has(i)) { bad = true; break; } next.set(i, j); nb++;
      }
      if (bad || nb > 3000) { keepOld(); continue; }
      const loops = [], used = new Set();
      for (const s0 of next.keys()) {
        if (used.has(s0)) continue;
        const lp = []; let c = s0, guard = 0;
        while (!used.has(c) && guard++ <= nb) { used.add(c); lp.push(c); c = next.get(c); if (c === undefined) { bad = true; break; } }
        if (bad || c !== s0) { bad = true; break; }
        loops.push(lp);
      }
      if (bad) { keepOld(); continue; }
      // drop collinear vertices shared by just two regions (both sides drop them, so no T-junctions)
      for (let li = 0; li < loops.length; li++) {
        const lp = loops[li];
        for (let k = lp.length - 1; k >= 0 && lp.length > 3; k--) {
          const i = lp[k], st = vreg.get(i); if (!st || st.size > 2 || pinned.has(i)) continue;
          const a = P3(lp[(k + lp.length - 1) % lp.length]), b = P3(i), c = P3(lp[(k + 1) % lp.length]);
          const d1 = sub(b, a), d2 = sub(c, b), cr = len(cross(d1, d2));
          if (cr <= 1e-9 * len(d1) * len(d2) && dot(d1, d2) > 0) lp.splice(k, 1);
        }
      }
      // project to 2D
      const n = N[f0], ax = Math.abs(n[0]) > Math.abs(n[1]) ? (Math.abs(n[0]) > Math.abs(n[2]) ? 0 : 2) : (Math.abs(n[1]) > Math.abs(n[2]) ? 1 : 2);
      const ux = ax === 0 ? 1 : 0, uy = ax === 2 ? 1 : 2, sg = n[ax] > 0 ? 1 : -1;
      const p2 = (i) => (ax === 1 ? [v[3 * i + uy], v[3 * i + ux]] : [v[3 * i + ux], v[3 * i + uy]]).map((x, k) => (k === 0 && sg < 0 ? -x : x));
      const L2 = loops.map((lp) => lp.map(p2)), ar = L2.map(area2);
      const outers = [], holes = [];
      L2.forEach((pts, i) => (ar[i] > 0 ? outers : holes).push(i));
      if (!outers.length) { keepOld(); continue; }
      const owner = holes.map((h) => { const pt = L2[h][0]; let best = -1, ba = Infinity; for (const o of outers) if (pointInPoly(pt, L2[o]) && ar[o] < ba) { ba = ar[o]; best = o; } return best; });
      if (owner.some((o) => o < 0)) { keepOld(); continue; }
      const newT = []; let ok = true;
      for (const o of outers) {
        let ring = loops[o].slice(), rpts = L2[o].slice();
        const hs = holes.filter((h, k) => owner[k] === o).sort((a, b) => L2[b].reduce((m, p) => Math.max(m, p[0]), -Infinity) - L2[a].reduce((m, p) => Math.max(m, p[0]), -Infinity));
        for (const h of hs) { const r = bridge(ring, rpts, loops[h], L2[h]); if (!r) { ok = false; break; } [ring, rpts] = r; }
        if (!ok) break;
        for (const [a, b, c] of triangulate2D(rpts, true)) newT.push(ring[a], ring[b], ring[c]);
      }
      if (!ok) { keepOld(); continue; }
      let aNew = 0, aOld = 0; for (const f of fs) aOld += A[f];
      for (let i = 0; i < newT.length; i += 3) { const a = P3(newT[i]); aNew += len(cross(sub(P3(newT[i + 1]), a), sub(P3(newT[i + 2]), a))) / 2; }
      if (Math.abs(aNew - aOld) > 1e-6 * Math.max(1, aOld)) { keepOld(); continue; }
      // keep the winding of the region
      for (let i = 0; i < newT.length; i += 3) {
        const a = P3(newT[i]), nn = cross(sub(P3(newT[i + 1]), a), sub(P3(newT[i + 2]), a));
        if (dot(nn, n) < 0) out.push(newT[i], newT[i + 2], newT[i + 1]); else out.push(newT[i], newT[i + 1], newT[i + 2]);
      }
    }
    return { mesh: clean({ v, t: out }), fallback };
  }
  function pointInPoly(p, pts) {
    let ins = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const a = pts[i], b = pts[j]; if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) ins = !ins; }
    return ins;
  }
  /* join a hole into the outer ring with a two-way bridge (earcut-style) */
  function bridge(ring, rpts, hole, hpts) {
    let mi = 0; for (let i = 1; i < hpts.length; i++) if (hpts[i][0] > hpts[mi][0]) mi = i;
    const M = hpts[mi];
    let best = -1, bx = Infinity;
    for (let i = 0; i < rpts.length; i++) {
      const a = rpts[i], b = rpts[(i + 1) % rpts.length];
      if ((a[1] > M[1]) === (b[1] > M[1]) && a[1] !== M[1]) continue;
      if (Math.abs(b[1] - a[1]) < 1e-15) continue;
      const x = a[0] + (M[1] - a[1]) * (b[0] - a[0]) / (b[1] - a[1]);
      if (x >= M[0] - 1e-12 && x < bx) { bx = x; best = a[0] > b[0] ? i : (i + 1) % rpts.length; }
    }
    if (best < 0) return null;
    // prefer a ring vertex inside the triangle M, hit point, candidate with the smallest angle (visibility)
    const Pc = rpts[best], hit = [bx, M[1]];
    let pick = best, bestAng = Infinity;
    for (let i = 0; i < rpts.length; i++) {
      const q = rpts[i];
      if (q[0] < M[0] - 1e-12) continue;
      const inT = triContains(M, hit, Pc, q);
      if (i !== best && !inT) continue;
      const ang = Math.abs(Math.atan2(q[1] - M[1], q[0] - M[0]));
      if (ang < bestAng - 1e-12 || (Math.abs(ang - bestAng) <= 1e-12 && q[0] < rpts[pick][0])) { bestAng = ang; pick = i; }
    }
    const hr = [...hole.slice(mi), ...hole.slice(0, mi), hole[mi]], hp = [...hpts.slice(mi), ...hpts.slice(0, mi), hpts[mi]];
    return [[...ring.slice(0, pick + 1), ...hr, ...ring.slice(pick)], [...rpts.slice(0, pick + 1), ...hp, ...rpts.slice(pick)]];
  }
  function triContains(a, b, c, p) {
    const s = (o, q, r) => (q[0] - o[0]) * (r[1] - o[1]) - (q[1] - o[1]) * (r[0] - o[0]);
    const d1 = s(a, b, p), d2 = s(b, c, p), d3 = s(c, a, p);
    return !((d1 < -1e-12 || d2 < -1e-12 || d3 < -1e-12) && (d1 > 1e-12 || d2 > 1e-12 || d3 > 1e-12));
  }
  /* drop degenerate triangles and unused vertices */
  function clean(m) {
    const v = m.v, t = [], used = new Map(), nvv = [];
    for (let i = 0; i < m.t.length; i += 3) {
      const a = m.t[i], b = m.t[i + 1], c = m.t[i + 2];
      if (a === b || b === c || a === c) continue;
      const pa = [v[3 * a], v[3 * a + 1], v[3 * a + 2]], ar = len(cross(sub([v[3 * b], v[3 * b + 1], v[3 * b + 2]], pa), sub([v[3 * c], v[3 * c + 1], v[3 * c + 2]], pa)));
      if (ar < 1e-18) continue;
      for (const k of [a, b, c]) { if (!used.has(k)) { used.set(k, nvv.length / 3); nvv.push(v[3 * k], v[3 * k + 1], v[3 * k + 2]); } t.push(used.get(k)); }
    }
    return { v: nvv, t };
  }
  function boolean(op, a, b) {
    return fromPolys(boolPolys(op, toPolys(a), toPolys(b)));
  }
  /* normalise a mesh that came from elsewhere (Rust result, STL…) */
  const normalize = (m) => fromPolys(toPolys(m));

  /* ---------- building meshes from faces ---------- */
  /* faces: arrays of [x,y,z] points (convex & planar, or triangles). Orientation is fixed afterwards so the volume is positive. */
  function fromFaces(faces) {
    const polys = [];
    for (const f of faces) {
      const pts = [];
      for (const p of f) if (!pts.length || len(sub(pts[pts.length - 1], p)) > 1e-9) pts.push(p);
      if (pts.length > 1 && len(sub(pts[0], pts[pts.length - 1])) < 1e-9) pts.pop();
      if (pts.length < 3) continue;
      const pl = Plane.fromPoints(pts); if (!pl) continue;
      polys.push(new Poly(pts, pl));
    }
    let m = fromPolys(polys);
    if (volume(m) < 0) m = flip(m);
    return m;
  }
  const flip = (m) => { const t = m.t.slice(); for (let i = 0; i < t.length; i += 3) { const x = t[i + 1]; t[i + 1] = t[i + 2]; t[i + 2] = x; } return { v: m.v.slice(), t }; };
  function transform(m, M) {   // M: 4x4 column-major
    const v = new Array(m.v.length);
    for (let i = 0; i < m.v.length; i += 3) {
      const x = m.v[i], y = m.v[i + 1], z = m.v[i + 2];
      v[i] = M[0] * x + M[4] * y + M[8] * z + M[12]; v[i + 1] = M[1] * x + M[5] * y + M[9] * z + M[13]; v[i + 2] = M[2] * x + M[6] * y + M[10] * z + M[14];
    }
    const det = M[0] * (M[5] * M[10] - M[9] * M[6]) - M[4] * (M[1] * M[10] - M[9] * M[2]) + M[8] * (M[1] * M[6] - M[5] * M[2]);
    const r = { v, t: m.t.slice() };
    return det < 0 ? flip(r) : r;
  }
  /* triangulate a simple 2D polygon (ear clipping, bridged holes allowed); returns index triples */
  function triangulate2D(pts, strict = false) {
    const n = pts.length; if (n < 3) return [];
    let area = 0; for (let i = 0; i < n; i++) { const a = pts[i], b = pts[(i + 1) % n]; area += a[0] * b[1] - b[0] * a[1]; }
    const idx = Array.from({ length: n }, (_, i) => i); if (area < 0) idx.reverse();
    const out = [];
    const crossZ = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const same = (p, q) => p[0] === q[0] && p[1] === q[1];
    const eps = 1e-12 * Math.max(1, Math.abs(area));
    let guard = 0;
    while (idx.length > 3 && guard++ < n * 4) {
      let cut = false;
      for (let i = 0; i < idx.length; i++) {
        const i0 = idx[(i + idx.length - 1) % idx.length], i1 = idx[i], i2 = idx[(i + 1) % idx.length];
        const a = pts[i0], b = pts[i1], c = pts[i2];
        if (crossZ(a, b, c) <= eps) continue;
        let ok = true;
        for (const j of idx) {
          if (j === i0 || j === i1 || j === i2) continue;
          const p = pts[j]; if (same(p, a) || same(p, b) || same(p, c)) continue;
          if (crossZ(a, b, p) >= -eps && crossZ(b, c, p) >= -eps && crossZ(c, a, p) >= -eps) { ok = false; break; }
        }
        if (!ok) continue;
        out.push([i0, i1, i2]); idx.splice(i, 1); cut = true; break;
      }
      if (!cut) {
        // collinear runs: remove a vertex that lies on the segment between its neighbours (no area lost)
        let k = -1;
        for (let i = 0; i < idx.length; i++) { const a = pts[idx[(i + idx.length - 1) % idx.length]], b = pts[idx[i]], c = pts[idx[(i + 1) % idx.length]]; if (Math.abs(crossZ(a, b, c)) <= eps) { k = i; break; } }
        if (k < 0 || strict) return strict ? [] : out;
        idx.splice(k, 1);
      }
    }
    if (idx.length === 3 && crossZ(pts[idx[0]], pts[idx[1]], pts[idx[2]]) > eps) out.push([idx[0], idx[1], idx[2]]);
    return out;
  }
  const area2 = (pts) => { let a = 0; for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; };
  /* cap faces for a ring of 3D points whose 2D shape is pts2 */
  function capFaces(ring3, pts2, reverse) {
    const tris = triangulate2D(pts2), out = [];
    const sgn = area2(pts2) < 0 ? -1 : 1;
    for (const [a, b, c] of tris) {
      // triangulate2D returns CCW triangles in 2D; keep the ring's own order (CCW if the profile is CCW)
      const tri = sgn > 0 ? [ring3[a], ring3[b], ring3[c]] : [ring3[a], ring3[c], ring3[b]];
      out.push(reverse ? tri.reverse() : tri);
    }
    return out;
  }
  /* rings: array of rings (same point count). Side quads between consecutive rings, caps on the ends unless closed. */
  function loft(rings, pts2, closed, triangulateSides, topPts2) {
    const faces = [], n = rings[0].length;
    const R = closed ? [...rings, rings[0]] : rings;
    for (let k = 0; k < R.length - 1; k++) for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, q = [R[k][i], R[k][j], R[k + 1][j], R[k + 1][i]];
      if (triangulateSides) { faces.push([q[0], q[1], q[2]], [q[0], q[2], q[3]]); } else faces.push(q);
    }
    if (!closed) { for (const f of capFaces(rings[0], pts2, true)) faces.push(f); for (const f of capFaces(rings[rings.length - 1], topPts2 || pts2, false)) faces.push(f); }
    return fromFaces(faces);
  }

  /* ---------- primitives ---------- */
  function box(x0, y0, z0, x1, y1, z1) {
    [x0, x1] = [Math.min(x0, x1), Math.max(x0, x1)]; [y0, y1] = [Math.min(y0, y1), Math.max(y0, y1)]; [z0, z1] = [Math.min(z0, z1), Math.max(z0, z1)];
    const p = (x, y, z) => [x, y, z];
    return fromFaces([
      [p(x0, y0, z0), p(x0, y1, z0), p(x1, y1, z0), p(x1, y0, z0)], [p(x0, y0, z1), p(x1, y0, z1), p(x1, y1, z1), p(x0, y1, z1)],
      [p(x0, y0, z0), p(x1, y0, z0), p(x1, y0, z1), p(x0, y0, z1)], [p(x1, y0, z0), p(x1, y1, z0), p(x1, y1, z1), p(x1, y0, z1)],
      [p(x1, y1, z0), p(x0, y1, z0), p(x0, y1, z1), p(x1, y1, z1)], [p(x0, y1, z0), p(x0, y0, z0), p(x0, y0, z1), p(x0, y1, z1)],
    ]);
  }
  /* frustum / cone / cylinder along +Z from (cx,cy,z0), height h, radii r1 (bottom) r2 (top) */
  function frustum(cx, cy, z0, r1, r2, h, seg = 64) {
    seg = count(seg, 3);
    const ring = (r, z) => Array.from({ length: seg }, (_, i) => { const a = i / seg * 2 * Math.PI; return [cx + r * Math.cos(a), cy + r * Math.sin(a), z]; });
    const b = ring(r1, z0), t = ring(r2, z0 + h), faces = [];
    for (let i = 0; i < seg; i++) { const j = (i + 1) % seg; faces.push([b[i], b[j], t[j], t[i]]); }
    if (r1 > 1e-9) faces.push(b.slice().reverse());
    if (r2 > 1e-9) faces.push(t);
    return fromFaces(faces);
  }
  const cylinder = (cx, cy, z0, r, h, seg) => frustum(cx, cy, z0, r, r, h, seg);
  /* segment counts index arrays and close the mesh, so they must be whole numbers */
  const count = (n, min) => Math.max(min, Math.round(n) || min);
  function sphere(cx, cy, cz, r, seg = 48, rings = 24) {
    seg = count(seg, 3); rings = count(rings, 2);
    const faces = [], P = (i, j) => { const th = i / seg * 2 * Math.PI, ph = j / rings * Math.PI; return [cx + r * Math.sin(ph) * Math.cos(th), cy + r * Math.sin(ph) * Math.sin(th), cz + r * Math.cos(ph)]; };
    for (let j = 0; j < rings; j++) for (let i = 0; i < seg; i++) {
      const a = P(i, j), b = P(i + 1, j), c = P(i + 1, j + 1), d = P(i, j + 1);
      if (j === 0) faces.push([a, d, c]); else if (j === rings - 1) faces.push([a, d, b]); else faces.push([a, d, c, b]);
    }
    return fromFaces(faces);
  }
  function torus(cx, cy, cz, R, r, seg = 64, sides = 24) {
    seg = count(seg, 3); sides = count(sides, 3);
    const rings = [];
    for (let i = 0; i < seg; i++) { const th = i / seg * 2 * Math.PI, c = Math.cos(th), s = Math.sin(th); rings.push(Array.from({ length: sides }, (_, j) => { const ph = j / sides * 2 * Math.PI, rr = R + r * Math.cos(ph); return [cx + rr * c, cy + rr * s, cz + r * Math.sin(ph)]; })); }
    const faces = [];
    for (let i = 0; i < seg; i++) for (let j = 0; j < sides; j++) { const i2 = (i + 1) % seg, j2 = (j + 1) % sides; faces.push([rings[i][j], rings[i2][j], rings[i2][j2], rings[i][j2]]); }
    return fromFaces(faces);
  }
  /* wedge: base rectangle x0..x1, y0..y1 at z0; full height h at x0, sloping to 0 at x1 (AutoCAD WEDGE) */
  function wedge(x0, y0, z0, x1, y1, h) {
    const p = (x, y, z) => [x, y, z], z1 = z0 + h;
    return fromFaces([[p(x0, y0, z0), p(x0, y1, z0), p(x1, y1, z0), p(x1, y0, z0)], [p(x0, y0, z0), p(x1, y0, z0), p(x0, y0, z1)], [p(x0, y1, z0), p(x0, y1, z1), p(x1, y1, z0)],
      [p(x0, y0, z0), p(x0, y0, z1), p(x0, y1, z1), p(x0, y1, z0)], [p(x1, y0, z0), p(x1, y1, z0), p(x0, y1, z1), p(x0, y0, z1)]]);
  }
  function pyramid(cx, cy, z0, r, sides, h, rTop = 0, rot = Math.PI / 2) {
    const ring = (rr, z) => Array.from({ length: sides }, (_, i) => { const a = rot + i / sides * 2 * Math.PI; return [cx + rr * Math.cos(a), cy + rr * Math.sin(a), z]; });
    const b = ring(r, z0), faces = [b.slice().reverse()];
    if (rTop > 1e-9) { const t = ring(rTop, z0 + h); faces.push(t); for (let i = 0; i < sides; i++) { const j = (i + 1) % sides; faces.push([b[i], b[j], t[j], t[i]]); } }
    else { const ap = [cx, cy, z0 + h]; for (let i = 0; i < sides; i++) faces.push([b[i], b[(i + 1) % sides], ap]); }
    return fromFaces(faces);
  }
  /* extrude a closed 2D loop [[x,y],...] from z0 by h (taper in degrees: positive narrows) */
  function extrude(loop, z0, h, taperDeg = 0) {
    const pts = loop.slice(); if (area2(pts) < 0) pts.reverse();
    let top = pts;
    if (Math.abs(taperDeg) > 1e-9) {
      const off = -Math.tan(taperDeg * Math.PI / 180) * Math.abs(h);
      const offPts = offsetLoop(pts, off);
      if (area2(offPts) > 1e-9) top = offPts;
      else {
        const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length, cy = pts.reduce((s, p) => s + p[1], 0) / pts.length;
        top = pts.map(([x, y]) => [cx + (x - cx) * 0.01, cy + (y - cy) * 0.01]);
      }
    }
    const r0 = pts.map(([x, y]) => [x, y, z0]), r1 = top.map(([x, y]) => [x, y, z0 + h]);
    const faces = [];
    for (let i = 0; i < pts.length; i++) { const j = (i + 1) % pts.length; faces.push([r0[i], r0[j], r1[j], r1[i]]); }
    for (const f of capFaces(r0, pts, true)) faces.push(f);
    for (const f of capFaces(r1, top, false)) faces.push(f);
    if (h < 0) for (const f of faces) f.reverse();
    return fromFaces(faces);
  }
  /* miter offset of a CCW loop (d > 0 outward) */
  function offsetLoop(pts, d) {
    const n = pts.length, out = [];
    for (let i = 0; i < n; i++) {
      const a = pts[(i + n - 1) % n], b = pts[i], c = pts[(i + 1) % n];
      const e1 = [b[0] - a[0], b[1] - a[1]], e2 = [c[0] - b[0], c[1] - b[1]];
      const l1 = Math.hypot(...e1) || 1, l2 = Math.hypot(...e2) || 1;
      const n1 = [e1[1] / l1, -e1[0] / l1], n2 = [e2[1] / l2, -e2[0] / l2];
      let m = [n1[0] + n2[0], n1[1] + n2[1]]; const ml = Math.hypot(...m) || 1; m = [m[0] / ml, m[1] / ml];
      const k = d / Math.max(0.25, m[0] * n1[0] + m[1] * n1[1]);
      out.push([b[0] + m[0] * k, b[1] + m[1] * k]);
    }
    return out;
  }
  /* revolve a closed 2D loop (in the XY plane) about the axis through a (2D) with direction u (2D), by ang radians */
  function revolve(loop, a, u, ang = 2 * Math.PI, seg = 64) {
    const ul = Math.hypot(u[0], u[1]); const U = [u[0] / ul, u[1] / ul, 0], A = [a[0], a[1], 0];
    const full = Math.abs(Math.abs(ang) - 2 * Math.PI) < 1e-9;
    const steps = Math.max(3, Math.ceil(seg * Math.abs(ang) / (2 * Math.PI)));
    const rot = (p, th) => { const v = sub([p[0], p[1], 0], A), c = Math.cos(th), s = Math.sin(th); const r = add(add(mul(v, c), mul(cross(U, v), s)), mul(U, dot(U, v) * (1 - c))); return add(A, r); };
    const rings = [];
    for (let k = 0; k < (full ? steps : steps + 1); k++) rings.push(loop.map((p) => rot(p, ang * k / steps)));
    return loft(rings, loop, full, false);
  }
  /* sweep a closed 2D profile (coordinates relative to its own origin) along a 3D path (points). */
  function sweep(profile, path, closedPath = false, alignStart = null) {
    const n = path.length; if (n < 2) throw new Error('Path is too short.');
    const T = path.map((p, i) => norm(closedPath ? sub(path[(i + 1) % n], path[(i + n - 1) % n]) : sub(path[Math.min(n - 1, i + 1)], path[Math.max(0, i - 1)])));
    // initial frame: binormal as close to +Z as possible
    let b = alignStart || [0, 0, 1];
    if (Math.abs(dot(b, T[0])) > 0.99) b = [1, 0, 0];
    b = norm(sub(b, mul(T[0], dot(b, T[0]))));
    let nrm = cross(b, T[0]);
    const frames = [[nrm, b]];
    for (let i = 1; i < n; i++) {   // rotation-minimizing frames (double reflection)
      const v1 = sub(path[i], path[i - 1]), c1 = dot(v1, v1) || 1e-12;
      const rL = sub(frames[i - 1][0], mul(v1, 2 / c1 * dot(v1, frames[i - 1][0]))), tL = sub(T[i - 1], mul(v1, 2 / c1 * dot(v1, T[i - 1])));
      const v2 = sub(T[i], tL), c2 = dot(v2, v2) || 1e-12;
      const r = norm(sub(rL, mul(v2, 2 / c2 * dot(v2, rL))));
      frames.push([r, cross(T[i], r)]);
    }
    const rings = path.map((p, i) => profile.map(([u, v]) => add(p, add(mul(frames[i][0], u), mul(frames[i][1], v)))));
    return loft(rings, profile, closedPath, true);
  }

  /* ---------- measures ---------- */
  function volume(m) { let V = 0; const v = m.v, t = m.t; for (let i = 0; i < t.length; i += 3) { const a = 3 * t[i], b = 3 * t[i + 1], c = 3 * t[i + 2]; V += v[a] * (v[b + 1] * v[c + 2] - v[b + 2] * v[c + 1]) - v[a + 1] * (v[b] * v[c + 2] - v[b + 2] * v[c]) + v[a + 2] * (v[b] * v[c + 1] - v[b + 1] * v[c]); } return V / 6; }
  function massProps(m) {
    const v = m.v, t = m.t; let V = 0, A = 0; const C = [0, 0, 0]; let xx = 0, yy = 0, zz = 0, xy = 0, yz = 0, zx = 0;
    const bb = { x1: Infinity, y1: Infinity, z1: Infinity, x2: -Infinity, y2: -Infinity, z2: -Infinity };
    for (let i = 0; i < v.length; i += 3) { bb.x1 = Math.min(bb.x1, v[i]); bb.x2 = Math.max(bb.x2, v[i]); bb.y1 = Math.min(bb.y1, v[i + 1]); bb.y2 = Math.max(bb.y2, v[i + 1]); bb.z1 = Math.min(bb.z1, v[i + 2]); bb.z2 = Math.max(bb.z2, v[i + 2]); }
    for (let i = 0; i < t.length; i += 3) {
      const a = [v[3 * t[i]], v[3 * t[i] + 1], v[3 * t[i] + 2]], b = [v[3 * t[i + 1]], v[3 * t[i + 1] + 1], v[3 * t[i + 1] + 2]], c = [v[3 * t[i + 2]], v[3 * t[i + 2] + 1], v[3 * t[i + 2] + 2]];
      A += len(cross(sub(b, a), sub(c, a))) / 2;
      const d = dot(a, cross(b, c)) / 6; V += d;
      for (let k = 0; k < 3; k++) C[k] += d * (a[k] + b[k] + c[k]) / 4;
      const s2 = (k) => a[k] * a[k] + b[k] * b[k] + c[k] * c[k] + a[k] * b[k] + a[k] * c[k] + b[k] * c[k];
      const p2 = (k, l) => 2 * (a[k] * a[l] + b[k] * b[l] + c[k] * c[l]) + a[k] * b[l] + a[l] * b[k] + a[k] * c[l] + a[l] * c[k] + b[k] * c[l] + b[l] * c[k];
      xx += d / 10 * s2(0); yy += d / 10 * s2(1); zz += d / 10 * s2(2); xy += d / 20 * p2(0, 1); yz += d / 20 * p2(1, 2); zx += d / 20 * p2(2, 0);
    }
    const cen = V ? C.map((x) => x / V) : [0, 0, 0];
    // inertia about the centroid (per unit density)
    const Ixx = yy + zz - V * (cen[1] ** 2 + cen[2] ** 2), Iyy = xx + zz - V * (cen[0] ** 2 + cen[2] ** 2), Izz = xx + yy - V * (cen[0] ** 2 + cen[1] ** 2);
    const Pxy = xy - V * cen[0] * cen[1], Pyz = yz - V * cen[1] * cen[2], Pzx = zx - V * cen[2] * cen[0];
    return { volume: V, area: A, centroid: cen, bbox: bb, inertia: { Ixx, Iyy, Izz, Pxy, Pyz, Pzx } };
  }

  /* ---------- edges for display ---------- */
  /* feature edges (crease > angleDeg or open boundary) and, if dir is given, silhouette edges seen along dir */
  function edges(m, angleDeg = 25, dir = null) {
    const v = m.v, t = m.t, nt = t.length / 3, N = new Array(nt), emap = new Map();
    for (let f = 0; f < nt; f++) {
      const a = 3 * t[3 * f], b = 3 * t[3 * f + 1], c = 3 * t[3 * f + 2];
      N[f] = norm(cross([v[b] - v[a], v[b + 1] - v[a + 1], v[b + 2] - v[a + 2]], [v[c] - v[a], v[c + 1] - v[a + 1], v[c + 2] - v[a + 2]]));
      for (let k = 0; k < 3; k++) { const i = t[3 * f + k], j = t[3 * f + (k + 1) % 3]; const key = i < j ? i * 4194304 + j : j * 4194304 + i; const e = emap.get(key); if (e) e.push(f); else emap.set(key, [f]); }
    }
    const cosA = Math.cos(angleDeg * Math.PI / 180), out = [];
    for (const [key, fs] of emap) {
      let draw = fs.length !== 2;
      if (!draw) {
        const n1 = N[fs[0]], n2 = N[fs[1]];
        if (dot(n1, n2) < cosA) draw = true;
        else if (dir) { const d1 = dot(n1, dir), d2 = dot(n2, dir); if ((d1 > 1e-9 && d2 < -1e-9) || (d1 < -1e-9 && d2 > 1e-9)) draw = true; }
      }
      if (draw) { const i = Math.floor(key / 4194304), j = key % 4194304; out.push(i, j); }
    }
    return out;     // pairs of vertex indices
  }

  /* ---------- STL ---------- */
  function toSTL(meshes, name = 'Cadora') {
    let nt = 0; for (const m of meshes) nt += m.t.length / 3;
    const buf = new ArrayBuffer(84 + nt * 50), dv = new DataView(buf);
    const hdr = ('Binary STL from ' + name).slice(0, 79); for (let i = 0; i < hdr.length; i++) dv.setUint8(i, hdr.charCodeAt(i) & 127);
    dv.setUint32(80, nt, true);
    let o = 84;
    for (const m of meshes) for (let i = 0; i < m.t.length; i += 3) {
      const P = (k) => [m.v[3 * m.t[i + k]], m.v[3 * m.t[i + k] + 1], m.v[3 * m.t[i + k] + 2]];
      const a = P(0), b = P(1), c = P(2), n = norm(cross(sub(b, a), sub(c, a)));
      for (const x of [...n, ...a, ...b, ...c]) { dv.setFloat32(o, x, true); o += 4; }
      dv.setUint16(o, 0, true); o += 2;
    }
    return new Uint8Array(buf);
  }

  /* ---------- sharp edge detection ---------- */
  function findSharpEdges(mesh, angleDeg = 30) {
    const v = mesh.v, t = mesh.t, nT = t.length / 3;
    const edgeMap = new Map();
    for (let f = 0; f < nT; f++) {
      const i0 = t[f * 3], i1 = t[f * 3 + 1], i2 = t[f * 3 + 2];
      const a = [v[3 * i0], v[3 * i0 + 1], v[3 * i0 + 2]];
      const b = [v[3 * i1], v[3 * i1 + 1], v[3 * i1 + 2]];
      const c = [v[3 * i2], v[3 * i2 + 1], v[3 * i2 + 2]];
      const fn = norm(cross(sub(b, a), sub(c, a)));
      const tri = [i0, i1, i2];
      for (let j = 0; j < 3; j++) {
        const eA = tri[j], eB = tri[(j + 1) % 3];
        const key = Math.min(eA, eB) + ',' + Math.max(eA, eB);
        const rec = edgeMap.get(key);
        if (rec) rec.push(fn); else edgeMap.set(key, [fn]);
      }
    }
    const cosThresh = Math.cos(angleDeg * Math.PI / 180);
    const out = [];
    for (const [key, normals] of edgeMap) {
      if (normals.length !== 2) continue;
      const d = dot(normals[0], normals[1]);
      if (d < cosThresh) {
        const [a, b] = key.split(',').map(Number);
        out.push([a, b]);
      }
    }
    return out;
  }

  /* ---------- fillet (round edges) ---------- */
  function fillet(mesh, edgePairs, radius, segments = 8) {
    /* For every convex sharp edge, subtract a "rounding tool": the prism between the edge and the fillet arc
     * (cross-section P, T1, arc to T2), so the faces are trimmed and the result stays a closed solid. */
    if (!edgePairs.length || radius <= 0) return mesh;
    const v = mesh.v, t = mesh.t, nT = t.length / 3;
    const gv = (i) => [v[3 * i], v[3 * i + 1], v[3 * i + 2]];
    const ek = (a, b) => Math.min(a, b) + ',' + Math.max(a, b);
    const want = new Set(edgePairs.map(([a, b]) => ek(a, b)));
    const edgeFaces = new Map();
    for (let f = 0; f < nT; f++) {
      const tri = [t[f * 3], t[f * 3 + 1], t[f * 3 + 2]];
      for (let j = 0; j < 3; j++) {
        const key = ek(tri[j], tri[(j + 1) % 3]);
        if (!want.has(key)) continue;
        const rec = edgeFaces.get(key); const opp = tri[(j + 2) % 3];
        if (rec) rec.push({ f, opp }); else edgeFaces.set(key, [{ f, opp }]);
      }
    }
    const tn = (f) => { const a = gv(t[f * 3]), b = gv(t[f * 3 + 1]), c = gv(t[f * 3 + 2]); return norm(cross(sub(b, a), sub(c, a))); };
    let bbMin = Infinity, bbMax = -Infinity;
    for (let i = 0; i < v.length; i++) { bbMin = Math.min(bbMin, v[i]); bbMax = Math.max(bbMax, v[i]); }
    const ext = Math.max(1e-4, (bbMax - bbMin) * 2e-4);
    const tools = [];
    for (const [key, fs] of edgeFaces) {
      if (fs.length !== 2) continue;
      const [ia, ib] = key.split(',').map(Number);
      const pA = gv(ia), pB = gv(ib), L = len(sub(pB, pA));
      if (L < 1e-9) continue;
      const d = norm(sub(pB, pA)), n1 = tn(fs[0].f), n2 = tn(fs[1].f);
      if (dot(n1, sub(gv(fs[1].opp), pA)) > -1e-9) continue;   // concave or flat edge: leave it
      // directions inside each face, perpendicular to the edge, pointing away from it
      const inDir = (n, opp) => { let u = norm(cross(d, n)); if (dot(u, sub(gv(opp), pA)) < 0) u = mul(u, -1); return u; };
      const u1 = inDir(n1, fs[0].opp), u2 = inDir(n2, fs[1].opp);
      const th = Math.acos(Math.max(-1, Math.min(1, dot(u1, u2))));   // interior angle of the material
      if (th < 1e-3 || th > Math.PI - 1e-3) continue;
      const r = Math.min(radius, 0.45 * L);
      const tlen = r / Math.tan(th / 2), cdist = r / Math.sin(th / 2);
      const bis = norm(add(u1, u2));
      // 2D frame in the cross-section plane: origin P, x = u1, y = component of u2 perpendicular to u1
      const T1 = mul(u1, tlen), T2 = mul(u2, tlen), C = mul(bis, cdist);
      const a1 = sub(T1, C), a2 = sub(T2, C), sweep = Math.acos(Math.max(-1, Math.min(1, dot(norm(a1), norm(a2)))));
      const ax = norm(cross(a1, a2));
      const sec = [[0, 0, 0]];
      for (let k = 0; k <= segments; k++) {   // arc from T1 to T2 around C (the side facing the corner)
        const ang = sweep * k / segments, c = Math.cos(ang), sn = Math.sin(ang);
        const rv = add(add(mul(a1, c), mul(cross(ax, a1), sn)), mul(ax, dot(ax, a1) * (1 - c)));
        sec.push(add(C, rv));
      }
      // push the section slightly outside the solid so the cut is clean
      const out = norm(mul(bis, -1));
      const s0 = sec.map((q, i) => (i === 0 ? add(q, mul(out, ext)) : (i === 1 ? add(q, mul(u2, -ext)) : i === sec.length - 1 ? add(q, mul(u1, -ext)) : q)));
      const A = add(pA, mul(d, -ext)), B = add(pB, mul(d, ext));
      const e0 = s0.map((q) => add(A, q)), e1 = s0.map((q) => add(B, q));
      const faces = [];
      for (let k = 1; k < e0.length - 1; k++) { faces.push([e0[0], e0[k + 1], e0[k]]); faces.push([e1[0], e1[k], e1[k + 1]]); }
      for (let k = 0; k < e0.length; k++) { const k2 = (k + 1) % e0.length; faces.push([e0[k], e0[k2], e1[k2], e1[k]]); }
      tools.push(fromFaces(faces));
    }
    if (!tools.length) return mesh;
    // tools whose boxes do not touch are subtracted together (one boolean per group instead of one per edge)
    const box3 = (m) => { const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]; for (let i = 0; i < m.v.length; i += 3) for (let k = 0; k < 3; k++) { b[k] = Math.min(b[k], m.v[i + k]); b[k + 3] = Math.max(b[k + 3], m.v[i + k]); } return b; };
    const hit = (a, b) => a[0] <= b[3] && b[0] <= a[3] && a[1] <= b[4] && b[1] <= a[4] && a[2] <= b[5] && b[2] <= a[5];
    const groups = [];
    for (const tool of tools) {
      const bb = box3(tool);
      const g = groups.find((G) => G.boxes.every((x) => !hit(x, bb)));
      if (g) { g.boxes.push(bb); for (const q of toPolys(tool)) g.polys.push(q); } else groups.push({ boxes: [bb], polys: toPolys(tool) });
    }
    let res = mesh;
    for (const g of groups) { const r2 = fromPolys(boolPolys('subtract', toPolys(res), g.polys)); if (r2.t.length) res = r2; }
    return res;
  }

  /* ---------- chamfer (bevel edges) ---------- */
  function chamfer(mesh, edgePairs, dist1, dist2) {
    if (!edgePairs.length || dist1 <= 0) return mesh;
    if (dist2 == null) dist2 = dist1;
    const sv = mesh.v, st = mesh.t, nT = st.length / 3;
    const ek = (a, b) => Math.min(a, b) + ',' + Math.max(a, b);
    const chamSet = new Set();
    for (const [a, b] of edgePairs) chamSet.add(ek(a, b));
    const edgeFaces = new Map();
    for (let f = 0; f < nT; f++) {
      const tri = [st[f * 3], st[f * 3 + 1], st[f * 3 + 2]];
      for (let j = 0; j < 3; j++) {
        const key = ek(tri[j], tri[(j + 1) % 3]);
        if (!chamSet.has(key)) continue;
        if (!edgeFaces.has(key)) edgeFaces.set(key, []);
        edgeFaces.get(key).push(f);
      }
    }
    const gv = (i) => [sv[3 * i], sv[3 * i + 1], sv[3 * i + 2]];
    const tn = (f) => { const a = gv(st[f * 3]), b = gv(st[f * 3 + 1]), c = gv(st[f * 3 + 2]); return norm(cross(sub(b, a), sub(c, a))); };
    const lineSect = (p1, d1, p2, d2, fN) => {
      const c12 = cross(d1, d2), dn = dot(c12, fN);
      if (Math.abs(dn) < 1e-12) return lerp(p1, p2, 0.5);
      return add(p1, mul(d1, dot(cross(sub(p2, p1), d2), fN) / dn));
    };
    const rawIns = new Map();
    for (const [key, faces] of edgeFaces) {
      if (faces.length !== 2) continue;
      const [aI, bI] = key.split(',').map(Number);
      const pA = gv(aI), pB = gv(bI);
      for (let fi = 0; fi < 2; fi++) {
        const f = faces[fi], d = fi === 0 ? dist1 : dist2;
        const n = tn(f), ed = norm(sub(pB, pA));
        const perp = norm(cross(n, ed));
        const tri = [st[f * 3], st[f * 3 + 1], st[f * 3 + 2]];
        const thI = tri.find(x => x !== aI && x !== bI);
        const inward = dot(perp, sub(gv(thI), pA)) > 0 ? perp : mul(perp, -1);
        rawIns.set(key + ',' + f, { a: aI, b: bI, offA: add(pA, mul(inward, d)), offB: add(pB, mul(inward, d)), dir: sub(pB, pA) });
      }
    }
    const allEF = new Map();
    for (let f = 0; f < nT; f++) {
      const tri = [st[f * 3], st[f * 3 + 1], st[f * 3 + 2]];
      for (let j = 0; j < 3; j++) { const key = ek(tri[j], tri[(j + 1) % 3]); if (!allEF.has(key)) allEF.set(key, []); allEF.get(key).push(f); }
    }
    const copl = (f1, f2) => Math.abs(dot(tn(f1), tn(f2))) > 0.999;
    const effPt = new Map();
    const findPeerIns = (f, vi, selfEdgeKey) => {
      const verts = [st[f * 3], st[f * 3 + 1], st[f * 3 + 2]];
      for (let k = 0; k < 3; k++) {
        const eK = ek(verts[k], verts[(k + 1) % 3]);
        if (eK === selfEdgeKey) continue;
        const r = rawIns.get(eK + ',' + f);
        if (r && (verts[k] === vi || verts[(k + 1) % 3] === vi)) return { ins: r, edgeKey: eK };
      }
      return null;
    };
    for (let f = 0; f < nT; f++) {
      const verts = [st[f * 3], st[f * 3 + 1], st[f * 3 + 2]];
      for (let j = 0; j < 3; j++) {
        const vi = verts[j];
        const prevKey = ek(verts[(j + 2) % 3], vi);
        const nextKey = ek(vi, verts[(j + 1) % 3]);
        const iE = rawIns.get(prevKey + ',' + f), oE = rawIns.get(nextKey + ',' + f);
        if (iE && oE) {
          const p1 = iE.a === vi ? iE.offA : iE.offB;
          const p2 = oE.a === vi ? oE.offA : oE.offB;
          const ix = lineSect(p1, iE.dir, p2, oE.dir, tn(f));
          effPt.set(prevKey + ',' + f + ',' + vi, ix);
          effPt.set(nextKey + ',' + f + ',' + vi, ix);
        } else if ((iE && !oE) || (!iE && oE)) {
          const myIns = iE || oE, myKey = iE ? prevKey : nextKey;
          const flatKey = iE ? nextKey : prevKey;
          const adj = (allEF.get(flatKey) || []).find(x => x !== f);
          if (adj !== undefined && copl(f, adj)) {
            const peer = findPeerIns(adj, vi, flatKey);
            if (peer) {
              const p1 = myIns.a === vi ? myIns.offA : myIns.offB;
              const p2 = peer.ins.a === vi ? peer.ins.offA : peer.ins.offB;
              const ix = lineSect(p1, myIns.dir, p2, peer.ins.dir, tn(f));
              effPt.set(myKey + ',' + f + ',' + vi, ix);
              effPt.set(peer.edgeKey + ',' + adj + ',' + vi, ix);
            }
          }
        }
      }
    }
    const getEff = (edgeKey, f, vi) => {
      const ix = effPt.get(edgeKey + ',' + f + ',' + vi);
      if (ix) return ix;
      const r = rawIns.get(edgeKey + ',' + f);
      return r ? (vi === r.a ? r.offA : r.offB) : null;
    };
    const oV = [], oT = [], vm = new Map();
    const av = (pt) => { const k = pt[0].toFixed(8) + ',' + pt[1].toFixed(8) + ',' + pt[2].toFixed(8); if (vm.has(k)) return vm.get(k); const i = oV.length / 3; oV.push(pt[0], pt[1], pt[2]); vm.set(k, i); return i; };
    const at = (a, b, c) => { oT.push(a, b, c); };
    for (let f = 0; f < nT; f++) {
      const verts = [st[f * 3], st[f * 3 + 1], st[f * 3 + 2]];
      const ei = []; for (let j = 0; j < 3; j++) ei.push(rawIns.has(ek(verts[j], verts[(j + 1) % 3]) + ',' + f));
      const poly = [];
      if (!ei[0] && !ei[1] && !ei[2]) { poly.push(gv(verts[0]), gv(verts[1]), gv(verts[2])); }
      else for (let j = 0; j < 3; j++) {
        const prevCham = ei[(j + 2) % 3], nextCham = ei[j];
        const prevKey = ek(verts[(j + 2) % 3], verts[j]);
        const nextKey = ek(verts[j], verts[(j + 1) % 3]);
        if (!prevCham && !nextCham) poly.push(gv(verts[j]));
        else if (prevCham && !nextCham) poly.push(getEff(prevKey, f, verts[j]));
        else if (!prevCham && nextCham) poly.push(getEff(nextKey, f, verts[j]));
        else poly.push(getEff(prevKey, f, verts[j]));
      }
      if (poly.length >= 3) { const v0 = av(poly[0]); for (let k = 1; k < poly.length - 1; k++) at(v0, av(poly[k]), av(poly[k + 1])); }
    }
    for (const [key, faces] of edgeFaces) {
      if (faces.length !== 2) continue;
      const [aI, bI] = key.split(',').map(Number);
      const q = [getEff(key, faces[0], aI), getEff(key, faces[1], aI), getEff(key, faces[1], bI), getEff(key, faces[0], bI)];
      const qn = cross(sub(q[1], q[0]), sub(q[3], q[0]));
      if (dot(qn, add(tn(faces[0]), tn(faces[1]))) < 0) q.reverse();
      const v0 = av(q[0]); at(v0, av(q[1]), av(q[2])); at(v0, av(q[2]), av(q[3]));
    }
    const vc = new Map();
    for (const [key, faces] of edgeFaces) {
      if (faces.length !== 2) continue;
      const [aI, bI] = key.split(',').map(Number);
      for (const vi of [aI, bI]) {
        if (!vc.has(vi)) vc.set(vi, []);
        const arr = vc.get(vi);
        for (const f of faces) {
          const pt = getEff(key, f, vi);
          if (pt && !arr.some(u => len(sub(u, pt)) < 1e-9)) arr.push(pt);
        }
      }
    }
    for (const [vi, pts] of vc) {
      if (pts.length < 3) continue;
      const cen = mul(pts.reduce((a, b) => add(a, b)), 1 / pts.length);
      const od = norm(sub(gv(vi), cen));
      const ref = norm(sub(pts[0], cen)), up = norm(cross(od, ref));
      pts.sort((a, b) => { const da = sub(a, cen), db = sub(b, cen); return Math.atan2(dot(da, up), dot(da, ref)) - Math.atan2(dot(db, up), dot(db, ref)); });
      const cn = cross(sub(pts[1], pts[0]), sub(pts[2], pts[0]));
      if (dot(cn, od) < 0) pts.reverse();
      const v0 = av(pts[0]); for (let j = 1; j < pts.length - 1; j++) at(v0, av(pts[j]), av(pts[j + 1]));
    }
    return { v: oV, t: oT };
  }

  /* ---------- shell (hollow a solid) ---------- */
  function shell(mesh, thickness, openFaceIndices) {
    if (Math.abs(thickness) < 1e-9) return mesh;
    const open = new Set(openFaceIndices || []);
    const v = mesh.v, t = mesh.t, nV = v.length / 3, nT = t.length / 3;
    const vertNormals = new Float64Array(nV * 3);
    for (let f = 0; f < nT; f++) {
      const i0 = t[f * 3], i1 = t[f * 3 + 1], i2 = t[f * 3 + 2];
      const a = [v[3 * i0], v[3 * i0 + 1], v[3 * i0 + 2]];
      const b = [v[3 * i1], v[3 * i1 + 1], v[3 * i1 + 2]];
      const c = [v[3 * i2], v[3 * i2 + 1], v[3 * i2 + 2]];
      const fn = cross(sub(b, a), sub(c, a));
      for (const idx of [i0, i1, i2]) {
        vertNormals[3 * idx] += fn[0];
        vertNormals[3 * idx + 1] += fn[1];
        vertNormals[3 * idx + 2] += fn[2];
      }
    }
    for (let i = 0; i < nV; i++) {
      const nx = vertNormals[3 * i], ny = vertNormals[3 * i + 1], nz = vertNormals[3 * i + 2];
      const l = Math.sqrt(nx * nx + ny * ny + nz * nz);
      if (l > 1e-12) { vertNormals[3 * i] /= l; vertNormals[3 * i + 1] /= l; vertNormals[3 * i + 2] /= l; }
    }
    const outerPolys = [];
    const innerPolys = [];
    for (let f = 0; f < nT; f++) {
      if (open.has(f)) continue;
      const i0 = t[f * 3], i1 = t[f * 3 + 1], i2 = t[f * 3 + 2];
      const outer = (idx) => [v[3 * idx], v[3 * idx + 1], v[3 * idx + 2]];
      const inner = (idx) => [
        v[3 * idx] - vertNormals[3 * idx] * thickness,
        v[3 * idx + 1] - vertNormals[3 * idx + 1] * thickness,
        v[3 * idx + 2] - vertNormals[3 * idx + 2] * thickness
      ];
      outerPolys.push({ v: [outer(i0), outer(i1), outer(i2)] });
      innerPolys.push({ v: [inner(i2), inner(i1), inner(i0)] });
    }
    const edgeBoundary = new Map();
    for (let f = 0; f < nT; f++) {
      const isOpen = open.has(f);
      const tri = [t[f * 3], t[f * 3 + 1], t[f * 3 + 2]];
      for (let j = 0; j < 3; j++) {
        const eA = tri[j], eB = tri[(j + 1) % 3];
        const key = Math.min(eA, eB) + ',' + Math.max(eA, eB);
        const rec = edgeBoundary.get(key);
        if (rec) { rec.openCount += isOpen ? 1 : 0; rec.count++; }
        else edgeBoundary.set(key, { a: eA, b: eB, count: 1, openCount: isOpen ? 1 : 0 });
      }
    }
    const wallPolys = [];
    for (const [, rec] of edgeBoundary) {
      if (rec.count !== 2 || rec.openCount !== 1) continue;
      const { a: ia, b: ib } = rec;
      const oA = [v[3 * ia], v[3 * ia + 1], v[3 * ia + 2]];
      const oB = [v[3 * ib], v[3 * ib + 1], v[3 * ib + 2]];
      const iA = [oA[0] - vertNormals[3 * ia] * thickness, oA[1] - vertNormals[3 * ia + 1] * thickness, oA[2] - vertNormals[3 * ia + 2] * thickness];
      const iB = [oB[0] - vertNormals[3 * ib] * thickness, oB[1] - vertNormals[3 * ib + 1] * thickness, oB[2] - vertNormals[3 * ib + 2] * thickness];
      wallPolys.push({ v: [oA, oB, iB, iA] });
    }
    return fromPolys(outerPolys.concat(innerPolys, wallPolys));
  }

  return { boolean, boolPolys, toPolys, fromPolys, normalize, fromFaces, transform, flip, box, frustum, cylinder, sphere, torus, wedge, pyramid, extrude, revolve, sweep, loft,
    volume, massProps, edges, toSTL, triangulate2D, offsetLoop, area2, findSharpEdges, fillet, chamfer, shell, vec: { sub, add, mul, dot, cross, len, norm, lerp } };
})();
if (typeof module !== 'undefined') module.exports = CSG3;
