/* Cadora — precise 3D kernel: OpenCascade (vendor/occ, LGPL-2.1) through replicad (MIT).
 * A solid made by the kernel keeps its exact boundary representation in `brep` (local coordinates, like `mesh`),
 * plus `mesh` and true model `edges` for display. Solids without `brep` (older drawings, STL) use the mesh kernel. */
'use strict';

const Kernel = (() => {
  let R = null, oc = null, loading = null;
  const ok = () => !!R;

  function load() {
    if (!loading) {
      loading = (async () => {
        const base = new URL('vendor/occ/', document.baseURI).href;
        let wasmUrl = base + 'replicad_single.wasm';
        // Tauri desktop: load the OCCT WASM from the on-disk resource copy so users can replace it
        // without recompiling the executable (LGPL-2.1 relinking). The JS glue stays in the app
        // bundle; the compiled OCCT WASM is the replaceable LGPL component.
        try {
          const t = window.__TAURI__;
          if (t && t.core && typeof t.core.invoke === 'function' && typeof t.core.convertFileSrc === 'function') {
            const p = await t.core.invoke('occ_resource_path', { name: 'replicad_single.wasm' });
            if (p) wasmUrl = t.core.convertFileSrc(p);
          }
        } catch (_) { /* fall back to bundled copy */ }
        const [rep, glue] = await Promise.all([import(base + 'replicad.bundle.js'), import(base + 'replicad_single.js')]);
        oc = await glue.default({ locateFile: (f) => (f === 'replicad_single.wasm' ? wasmUrl : base + f) });
        rep.setOC(oc);
        R = rep;
        return true;
      })().catch((e) => { console.warn('OpenCascade failed to load', e); loading = null; return false; });
    }
    return loading;
  }

  /* ---------------- conversion ---------------- */
  const I4 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  const isIdentity = (m) => !m || m.every((x, i) => Math.abs(x - I4[i]) < 1e-12);
  const q6 = (x) => Math.round(x * 1e6) / 1e6;
  function trsf(m) {   // 4x4 column-major -> gp_Trsf (rotation, uniform scale, mirror, translation)
    const t = new oc.gp_Trsf();
    t.SetValues(m[0], m[4], m[8], m[12], m[1], m[5], m[9], m[13], m[2], m[6], m[10], m[14]);
    return t;
  }
  function transformed(shape, m) {
    if (isIdentity(m)) return shape;
    return R.cast(new R.Transformation(trsf(m)).transform(shape.wrapped));   // Transformation owns and frees the gp_Trsf
  }
  /* world-space shape of a solid entity, or null when it has no exact geometry */
  function shapeOf(e) {
    if (!ok() || !e || !e.brep) return null;
    return transformed(R.deserializeShape(e.brep), e.m);
  }
  const hasBrep = (e) => !!(e && e.brep);
  function sizeOf(shape) {
    const b = shape.boundingBox.bounds;
    return Math.max(1e-6, Math.hypot(b[1][0] - b[0][0], b[1][1] - b[0][1], b[1][2] - b[0][2]));
  }
  /* the lines to draw, without the edges at which one curved face runs on smoothly into the next (a thread has such a seam at every turn) */
  function withoutSeams(shape, faces, me) {
    const at = shapeMap(), skip = new Set(), out = [], n3 = (f, p) => { const n = f.normalAt(p); return [n.x, n.y, n.z]; };
    for (const f of faces) for (const e of f.edges) { const l = at.get(e); if (l) l.push(f); else at.set(e, [f]); }
    for (const e of shape.edges) { const l = at.get(e); if (!l || l.length !== 2) continue; try { const p = e.pointAt(0.5), a = n3(l[0], p), b = n3(l[1], p); if (Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) > 0.9998) skip.add(e.hashCode); } catch (x) { /* drawn */ } }
    for (const g of me.edgeGroups) if (!skip.has(g.edgeId)) for (let i = g.start * 3; i < (g.start + g.count) * 3; i++) out.push(q6(me.lines[i]));
    return out;
  }
  /* exact shape -> solid entity fields */
  function toEnt(shape, kind, extra = {}) {
    const size = sizeOf(shape), tol = Math.max(1e-4 / Ent.mm(), size * 5e-4);
    const own = shape.faces.filter((f) => f.geomType === 'BSPLINE_SURFACE'), many = own.length > 12, brep = many ? shape.serialize() : null;      // screw threads: written before the triangles are made, which would come along in the file
    const angularTolerance = many ? 0.5 : 0.2, ms = shape.mesh({ tolerance: tol, angularTolerance });
    const me = shape.meshEdges({ tolerance: tol, angularTolerance });
    const lines = many ? withoutSeams(shape, own, me) : Array.from(me.lines, q6);
    const ent = {
      type: 'solid', kind,
      mesh: { v: Array.from(ms.vertices, q6), t: Array.from(ms.triangles) },
      edges: lines,
      brep: brep || shape.serialize(),
      ...extra,
    };
    return ent;
  }
  const P3 = (p) => [p[0], p[1], p[2] || 0];

  /* ---------------- primitives (world coordinates) ---------------- */
  const prim = {
    box: (x1, y1, z1, x2, y2, z2) => R.makeBox([Math.min(x1, x2), Math.min(y1, y2), Math.min(z1, z2)], [Math.max(x1, x2), Math.max(y1, y2), Math.max(z1, z2)]),
    cylinder: (cx, cy, z, r, h) => R.makeCylinder(r, h, [cx, cy, z], [0, 0, 1]),
    frustum: (cx, cy, z, r1, r2, h) => {   // cone or truncated cone, base at z
      const pts = [[0, 0, 0]];
      if (r1 > 1e-9) pts.push([r1, 0, 0]);
      if (r2 > 1e-9) pts.push([r2, 0, h]);
      pts.push([0, 0, h]);
      const s = R.revolution(R.makePolygon(pts), [0, 0, 0], [0, 0, 1], 360);
      return s.translate([cx, cy, z]);
    },
    sphere: (cx, cy, cz, r) => R.makeSphere(r).translate([cx, cy, cz]),
    torus: (cx, cy, cz, R1, r) => {
      const ax = new oc.gp_Ax2(new oc.gp_Pnt(cx, cy, cz), new oc.gp_Dir(0, 0, 1));
      const mk = new oc.BRepPrimAPI_MakeTorus(ax, R1, r);
      const s = new R.Solid(mk.Shape());
      mk.delete(); ax.delete();
      return s;
    },
    /* right-angle wedge: slope falls from full height at x1 to zero at x2 */
    wedge: (x1, y1, z0, x2, y2, h) => {
      const f = R.makePolygon([[x1, y1, z0], [x2, y1, z0], [x1, y1, z0 + h]]);
      return R.basicFaceExtrusion(f, new R.Vector([0, y2 - y1, 0]));
    },
    pyramid: (cx, cy, z, R1, sides, h, rt, rot = Math.PI / 2) => {
      const ring = (r, zz) => Array.from({ length: sides }, (_, i) => { const a = rot + i * 2 * Math.PI / sides; return [cx + r * Math.cos(a), cy + r * Math.sin(a), zz]; });
      const w0 = R.makePolygon(ring(R1, z)).outerWire();
      if (rt > 1e-9) return R.loft([w0, R.makePolygon(ring(rt, z + h)).outerWire()], { ruled: true });
      return R.loft([w0], { ruled: true, endPoint: [cx, cy, z + h] });
    },
  };

  /* ---------------- profiles from 2D entities (exact edges) ---------------- */
  /* drop vertices that lie on a straight run (drawings from other CAD programs often have thousands of them,
   * which makes OpenCascade build and mesh thousands of edges) */
  function simplePline(e) {
    const P0 = e.pts, B0 = e.bulges || [], n = P0.length;
    if (n < 3) return { p: P0, bl: B0 };
    let span = 0; for (const q of P0) span = Math.max(span, Math.abs(q.x), Math.abs(q.y));
    const tol = Math.max(1e-9, span * 1e-9);
    const p = [P0[0]], bl = [B0[0] || 0];
    for (let i = 1; i < n; i++) {
      const q = P0[i], bq = B0[i] || 0, last = p.length - 1;
      if (G.dist(q, p[last]) < 1e-9) { bl[last] = bq || bl[last]; continue; }
      if (i < n - 1 || e.closed) {
        const nx = P0[(i + 1) % n];
        const straight = !bl[last] && !bq && Math.abs((q.x - p[last].x) * (nx.y - p[last].y) - (q.y - p[last].y) * (nx.x - p[last].x)) <= tol * G.dist(nx, p[last])
          && (q.x - p[last].x) * (nx.x - q.x) + (q.y - p[last].y) * (nx.y - q.y) >= 0;
        if (straight && !(e.closed && i === n - 1 && p.length < 3)) continue;
      }
      p.push(q); bl.push(bq);
    }
    return { p, bl };
  }
  function edgesOf(e) {
    const out = [];
    const arcEdge = (c, r, a1, a2) => {
      const span = G.arcSpan(a1, a2), am = a1 + span / 2;
      return R.makeThreePointArc([c.x + r * Math.cos(a1), c.y + r * Math.sin(a1), 0], [c.x + r * Math.cos(am), c.y + r * Math.sin(am), 0], [c.x + r * Math.cos(a2), c.y + r * Math.sin(a2), 0]);
    };
    switch (e.type) {
      case 'line': out.push(R.makeLine([e.x1, e.y1, 0], [e.x2, e.y2, 0])); break;
      case 'circle': out.push(R.makeCircle(e.r, [e.cx, e.cy, 0], [0, 0, 1])); break;
      case 'arc': out.push(arcEdge(P(e.cx, e.cy), e.r, e.a1, e.a2)); break;
      case 'ellipse': {
        if (e.a1 != null) return null;
        const rot = e.rot || 0, maj = Math.max(e.ra, e.rb), min = Math.min(e.ra, e.rb), xr = e.ra >= e.rb ? rot : rot + Math.PI / 2;
        out.push(R.makeEllipse(maj, min, [e.cx, e.cy, 0], [0, 0, 1], [Math.cos(xr), Math.sin(xr), 0]));
        break;
      }
      case 'pline': {
        const { p, bl } = simplePline(e), n = p.length, cnt = e.closed ? n : n - 1;
        for (let i = 0; i < cnt; i++) {
          const a = p[i], b = p[(i + 1) % n], bu = bl[i] || 0;
          if (G.dist(a, b) < 1e-9) continue;
          if (Math.abs(bu) < 1e-12) { out.push(R.makeLine([a.x, a.y, 0], [b.x, b.y, 0])); continue; }
          const arc = Ent.bulgeArc(a, b, bu), sweep = 4 * Math.atan(bu), a0 = Math.atan2(a.y - arc.c.y, a.x - arc.c.x), am = a0 + sweep / 2;
          out.push(R.makeThreePointArc([a.x, a.y, 0], [arc.c.x + arc.r * Math.cos(am), arc.c.y + arc.r * Math.sin(am), 0], [b.x, b.y, 0]));
        }
        break;
      }
      case 'spline': for (const s of Ent.splineBeziers(e)) out.push(R.makeBezierCurve(s.map((q) => [q.x, q.y, 0]))); break;
      case 'poly3d': {
        const P3p = e.pts || [], n = P3p.length, cnt = e.closed ? n : n - 1;
        for (let i = 0; i < cnt; i++) {
          const a = P3p[i], b = P3p[(i + 1) % n];
          if (Math.hypot(b.x - a.x, b.y - a.y, (b.z || 0) - (a.z || 0)) > 1e-9) out.push(R.makeLine([a.x, a.y, a.z || 0], [b.x, b.y, b.z || 0]));
        }
        break;
      }
      default: return null;
    }
    return out.length ? out : null;
  }
  const P = (x, y) => ({ x, y });
  /* closed 2D entity -> planar face */
  function faceOf(e) {
    const closed = e.type === 'circle' || (e.type === 'ellipse' && e.a1 == null) || (e.type === 'pline' && (e.closed || G.dist(e.pts[0], e.pts[e.pts.length - 1]) < 1e-6)) || (e.type === 'spline' && e.closed);
    if (!closed) return null;
    const ed = edgesOf(e);
    // very detailed outlines (thousands of tiny arcs) make the exact mesher hang: the caller falls back to a mesh solid
    if (ed && ed.length > MAX_EDGES) throw new Error(`the profile has ${ed.length} segments (more than ${MAX_EDGES}); a mesh solid is used`);
    return ed ? R.makeFace(R.assembleWire(ed)) : null;
  }
  const MAX_EDGES = 600;
  /* extrusion of a region with holes; each loop is { ent } (exact) or { pts } (polygon) */
  function extrudeRegion(outer, holes, h) {
    const face = (l) => (l.ent ? faceOf(l.ent) : R.makePolygon(l.pts.map((p) => [p.x, p.y, 0])));
    let s = extrude(face(outer), h);
    const pad = Math.abs(h) * 0.01;
    for (const hl of holes) s = s.cut(R.basicFaceExtrusion(face(hl).translate([0, 0, Math.min(0, h) - pad]), new R.Vector([0, 0, Math.abs(h) + 2 * pad])));
    return s;
  }
  /* open or closed 2D entity -> wire (sweep path) */
  function wireOf(e) {
    if (e.type === 'helix') {
      if (Math.abs(e.r1 - e.r2) < 1e-9 && e.h > 0) {
        const w = R.makeHelix(e.h / e.turns, e.h, e.r1, [e.cx, e.cy, e.z || 0], [0, 0, 1], e.ccw === false);
        return e.a0 ? w.rotate(G.deg(e.a0), [e.cx, e.cy, 0], [0, 0, 1]) : w;
      }
      return R.assembleWire([R.makeBSplineApproximation(Solid3D.helixPath(e).map(P3), { tolerance: 1e-4 })]);
    }
    const ed = edgesOf(e);
    if (!ed) return null;
    const w = R.assembleWire(ed);
    return Ent.hasPlane && Ent.hasPlane(e) ? transformed(w, planeMat3(e.plane)) : w;
  }
  function planeMat3(pl) {
    const nx = pl.x.y * pl.y.z - pl.x.z * pl.y.y, ny = pl.x.z * pl.y.x - pl.x.x * pl.y.z, nz = pl.x.x * pl.y.y - pl.x.y * pl.y.x;
    const L = Math.hypot(nx, ny, nz) || 1;
    return [pl.x.x, pl.x.y, pl.x.z || 0, 0, pl.y.x, pl.y.y, pl.y.z || 0, 0, nx / L, ny / L, nz / L, 0, pl.o.x, pl.o.y, pl.o.z || 0, 1];
  }

  /* ---------------- operations ---------------- */
  const extrude = (face, h) => R.basicFaceExtrusion(face.translate([0, 0, Math.min(0, h)]), new R.Vector([0, 0, Math.abs(h)]));
  const extrudeDir = (face, d) => R.basicFaceExtrusion(face, new R.Vector(d));
  const revolve = (face, A, U, deg) => R.revolution(face, [A[0], A[1], 0], [U[0], U[1], 0], deg);
  const revolveAt = (face, p, u, deg) => R.revolution(face.clone(), p, u, deg);      // about any axis in space
  /* a region with holes: loops of { x, y }, the outer one first */
  function revolveRegion(loops, A, U, deg) {
    const turn = (l) => revolve(R.makePolygon(l.map((p) => [p.x, p.y, 0])), A, U, deg);
    return loops.slice(1).reduce((s, l) => s.cut(turn(l)), turn(loops[0]));
  }
  /* ---- parts of SWEEP (sweep.js) ---- */
  const wireFrom = (edges) => R.assembleWire(edges), reversedWire = (w) => R.cast(w.wrapped.Reversed()), curveWire = (pts) => R.assembleWire([R.makeBSplineApproximation(pts, { tolerance: 1e-5, degMax: 8, smoothing: null })]);
  const polyWire = (pts, closed = true) => R.assembleWire(pts.slice(0, closed ? undefined : -1).map((p, i) => [p, pts[(i + 1) % pts.length]]).filter(([a, b]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) > 1e-9).map(([a, b]) => R.makeLine(a, b)));
  /* the outlines of a face, the outer one first */
  const faceWires = (f) => [f.clone().outerWire(), ...f.clone().innerWires()];
  /* a wire that stands at the start of a path, swept along it with mitred corners. scale: at the end; guide: points of a line that the wire turns with */
  function pipe(wire, spine, o) {
    const mk = new oc.BRepOffsetAPI_MakePipeShell(spine.wrapped);
    try {
      mk.SetTransitionMode(oc.BRepBuilderAPI_TransitionMode.BRepBuilderAPI_RightCorner);
      if (o.guide) mk.SetMode(curveWire(o.guide).wrapped, false, oc.BRepFill_TypeOfContact.BRepFill_NoContact); else if (o.helix) mk.SetMode(true);
      if (o.scale !== 1) { const l = new oc.Law_Linear(); l.Set(0, 1, R.measureLength(spine), o.scale); mk.SetLaw(wire.wrapped, l, false, false); } else mk.Add(wire.wrapped, false, false);
      const range = new oc.Message_ProgressRange(); mk.Build(range); range.delete();
      if (!mk.IsDone()) throw new Error('the profile cannot be swept along that path');
      if (!o.open) mk.MakeSolid();
      const s = R.cast(mk.Shape()); return !o.open && R.measureVolume(s) < 0 ? R.cast(s.wrapped.Reversed()) : s;
    } finally { mk.delete(); }
  }
  /* straight pieces between outlines (each a list of points), joined */
  const pieces = (rings) => rings.slice(1).map((r, i) => R.loft([polyWire(rings[i]), polyWire(r)], { ruled: true })).reduce((a, b) => a.fuse(b));
  function loftFaces(faces) { return R.loft(faces.map((f) => f.outerWire()), { ruled: false }); }
  function boolean(op, a, b) { return op === 'union' ? a.fuse(b) : op === 'subtract' ? a.cut(b) : a.intersect(b); }
  /* edges: 'all' | 'vertical' | 'top' | 'bottom' */
  function edgeFilter(shape, which) {
    if (which === 'all' || !which) return undefined;
    const b = shape.boundingBox.bounds;
    if (which === 'vertical') return (f) => f.inDirection('Z');
    return (f) => f.inPlane('XY', which === 'top' ? b[1][2] : b[0][2]);
  }
  const fillet = (shape, r, which) => shape.fillet(r, edgeFilter(shape, which));
  const chamfer = (shape, d, which) => shape.chamfer(d, edgeFilter(shape, which));
  /* ---------------- single edges: list (with points for picking), fillet / chamfer chosen edges ---------------- */
  const sameShape = (a, b) => { try { return a.wrapped.IsSame(b.wrapped); } catch (e) { return false; } };
  /* things kept by shape: get(shape) gives what was put in for the same shape */
  function shapeMap() {
    const m = new Map(), key = (s) => oc.ReplicadShapeHasher.HashCode(s.wrapped || s, 2147483647);
    return { get: (s) => { const l = m.get(key(s)), w = s.wrapped || s, x = l && l.find(([q]) => q.IsSame(w)); return x ? x[1] : undefined; }, set: (s, v) => { const k = key(s); if (!m.has(k)) m.set(k, []); m.get(k).push([s.wrapped || s, v]); } };
  }
  function edgeList(shape) {
    const out = [], tiny = sizeOf(shape) * 1e-6, seen = shapeMap();
    for (const e of shape.edges) {
      if (seen.get(e)) continue; seen.set(e, true);
      const pts = [];
      try {
        const n = e.geomType === 'LINE' ? 1 : 48;
        for (let i = 0; i <= n; i++) { const p = e.pointAt(i / n); pts.push([p.x, p.y, p.z]); }
      } catch (x) { continue; }
      let L = 0; for (let i = 1; i < pts.length; i++) L += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]);
      if (L <= tiny) continue;   // degenerate edges (poles of spheres and cones)
      out.push({ edge: e, index: out.length, pts, len: L });
    }
    return out;
  }
  /* The edges of a solid as FILLETEDGE and CHAMFEREDGE take them. chains: edges that run on smoothly into each other and are always
     rounded together; a seam, or a joint that is smooth already, is in no chain. Every edge knows the faces on both sides of it,
     every face its loops (each a list of edges). */
  function edgeNet(shape) {
    const list = edgeList(shape), at = shapeMap(), mk = new oc.BRepFilletAPI_MakeFillet(shape.wrapped, oc.ChFi3d_FilletShape.ChFi3d_Rational), chains = [];
    for (const it of list) { at.set(it.edge, it); it.faces = []; it.chain = null; }
    const faces = shape.faces.map((face, index) => {
      const f = { face, index, loops: face.clone().wires.map((w) => w.edges.map((e) => at.get(e)).filter(Boolean)) };
      for (const l of f.loops) for (const it of l) if (!it.faces.includes(f)) it.faces.push(f);
      return f;
    });
    try {
      for (const it of list) { try { mk.Add(1, it.edge.wrapped); } catch (x) { /* a seam */ } }
      for (let i = 1; i <= mk.NbContours(); i++) { const c = []; for (let j = 1; j <= mk.NbEdges(i); j++) { const it = at.get(mk.Edge(i, j)); if (it && !it.chain) { it.chain = c; c.push(it); } } if (c.length) chains.push(c); }
    } finally { mk.delete(); }
    return { list, faces, chains };
  }
  /* What the faces of a shape are, for the drawing that is made of it (autodraw.js). Every face has the points of its edges and:
     flat   n (outward) and w, its place along n        round  axis p + d, r, how far round it goes (span), hole
     cone   axis, half (angle), hole                    ball   p, r, hole        ring  axis, R, r        free  anything else */
  function faceInfo(shape) {
    const at = shapeMap(); for (const it of edgeList(shape)) at.set(it.edge, it);
    const A = (a) => { const q = a.Location(), d = a.Direction(); return { p: [q.X(), q.Y(), q.Z()], d: [d.X(), d.Y(), d.Z()] }; }, dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const sub = (a, b) => a.map((v, i) => v - b[i]), unit = (v) => v.map((x) => x / (Math.hypot(...v) || 1));
    const round3 = (a, b, c) => {      // the circle through three points
      const u = sub(b, a), v = sub(c, a), k = cross(u, v), q = 2 * dot(k, k), w = cross(k, u).map((x, i) => (x * dot(v, v) + cross(v, k)[i] * dot(u, u)) / q); return { p: a.map((x, i) => x + w[i]), d: unit(k), r: Math.hypot(...w) };
    };
    return shape.faces.map((face, index) => {
      const pts = face.edges.map((e) => at.get(e)).filter(Boolean).flatMap((it) => it.pts), t = face.geomType, q = face.pointOnSurface(0.5, 0.5), m = [q.x, q.y, q.z], nm = face.normalAt(q), n = [nm.x, nm.y, nm.z], f = { index, pts, m, n, kind: 'free' };
      if (t === 'PLANE') return { ...f, kind: 'flat', w: dot(n, m) };
      if (!['CYLINDRE', 'CONE', 'SPHERE', 'TORUS'].includes(t)) return f;
      const on = (u, v) => { const o = face.pointOnSurface(u, v); return [o.x, o.y, o.z]; };
      if (t === 'CONE') {
        const a = round3(on(0.2, 0.5), on(0.4, 0.5), on(0.6, 0.5)), of = (q) => { const v = sub(q, a.p), l = dot(v, a.d); return [Math.hypot(...v.map((x, i) => x - l * a.d[i])), l]; }, [r1, l1] = of(on(0.5, 0.2)), [r2, l2] = of(on(0.5, 0.8)), v = sub(m, a.p);
        return { ...f, kind: 'cone', p: a.p, d: a.d, half: Math.atan2(Math.abs(r2 - r1), Math.abs(l2 - l1)), hole: dot(n, v) < 0 };
      }
      if (t === 'TORUS') {
        const a = round3(on(0.2, 0.5), on(0.4, 0.5), on(0.6, 0.5)), c = round3(on(0.5, 0.2), on(0.5, 0.4), on(0.5, 0.6)), v = sub(c.p, a.p), l = dot(v, a.d);
        return { ...f, kind: 'ring', p: a.p.map((x, i) => x + l * a.d[i]), d: a.d, R: Math.hypot(...v.map((x, i) => x - l * a.d[i])), r: c.r, hole: dot(n, sub(m, c.p)) < 0 };
      }
      const ad = new oc.BRepAdaptor_Surface(face.wrapped, true), span = ad.LastUParameter() - ad.FirstUParameter();
      try {
        const g = t === 'CYLINDRE' ? ad.Cylinder() : ad.Sphere();
        if (t === 'SPHERE') { const c = g.Location(), p = [c.X(), c.Y(), c.Z()]; return { ...f, kind: 'ball', p, r: g.Radius(), span, hole: dot(n, m.map((v, i) => v - p[i])) < 0 }; }
        const a = A(g.Axis()), v = m.map((x, i) => x - a.p[i]), l = dot(v, a.d), out = v.map((x, i) => x - l * a.d[i]);
        return { ...f, kind: 'round', ...a, r: g.Radius(), span, hole: dot(n, out) < 0 };
      } catch (x) { return f; } finally { ad.delete(); }
    });
  }
  /* is a point in the material of a shape? */
  const inside = (shape, p) => [...iterSolids(shape)].some((o) => distTo(o, p) < 1e-9);
  /* a point of a face right next to the middle of one of its edges */
  function besideEdge(it, face) {
    const p = it.edge.pointAt(0.5), t = it.edge.tangentAt(0.5), n = face.normalAt(p), P0 = [p.x, p.y, p.z], T = [t.x, t.y, t.z], N = [n.x, n.y, n.z], d = [N[1] * T[2] - N[2] * T[1], N[2] * T[0] - N[0] * T[2], N[0] * T[1] - N[1] * T[0]], L = Math.hypot(...d) || 1;
    const at = [1, -1].map((s) => { const q = P0.map((v, k) => v + d[k] / L * s * it.len * 0.01), v = R.makeVertex(q); return { q, far: R.measureDistanceBetween(face, v) }; });
    return (at[0].far <= at[1].far ? at[0] : at[1]).q;
  }
  function validShape(s) {
    const out = R.cast(s);
    if (out && out.wrapped && out.shapeType === 'solid' && !check(out)) throw new Error('the result is not a valid solid');
    return out;
  }
  function filletEdges(shape, r, edges) {
    const mk = new oc.BRepFilletAPI_MakeFillet(shape.wrapped, oc.ChFi3d_FilletShape.ChFi3d_Rational);
    try {
      for (const e of edges) mk.Add(r, e.wrapped || e);
      mk.Build(new oc.Message_ProgressRange());
      if (!mk.IsDone()) throw new Error('fillet could not be built for the selected edge(s)');
      return validShape(mk.Shape());
    } finally { mk.delete(); }
  }
  /* picks: [{ edge, near: [x,y,z] }]; d1 is measured on the face next to the edge nearest `near` (the base surface) */
  function chamferEdges(shape, d1, d2, picks) {
    const mk = new oc.BRepFilletAPI_MakeChamfer(shape.wrapped);
    try {
      for (const { edge, near } of picks) {
        if (Math.abs(d1 - d2) < 1e-12 || !near) { mk.Add(d1, edge.wrapped); continue; }
        const faces = shape.faces.filter((f) => f.edges.some((x) => sameShape(x, edge)));
        let best = faces[0], bd = Infinity;
        const v = R.makeVertex(near);
        for (const f of faces) { let d; try { d = R.measureDistanceBetween(f, v); } catch (x) { d = Infinity; } if (d < bd) { bd = d; best = f; } }
        if (!best) { mk.Add(d1, edge.wrapped); continue; }
        mk.Add(d1, d2, edge.wrapped, best.wrapped);
      }
      const range = new oc.Message_ProgressRange();
      mk.Build(range);
      if (range.delete) range.delete();
      if (!mk.IsDone()) throw new Error('chamfer could not be built for the selected edge(s)');
      return validShape(mk.Shape());
    } finally { mk.delete(); }
  }
  /* outline points of a face (for highlighting) */
  const faceOutline = (shape, index) => edgeList(shape.faces[index]).map((o) => o.pts);
  /* faces: 'top' | 'bottom' | 'none' (closed hollow body) */
  /* hollow a solid: walls of thickness t inside the solid (t < 0: outside it), open at the faces with the given numbers */
  function shell(shape, t, open = []) {
    const L = Math.abs(t), was = massProps(shape).volume, tol = sizeOf(shape) * 1e-4 + 1e-6, Join = oc.GeomAbs_JoinType, joins = [Join.GeomAbs_Intersection, Join.GeomAbs_Arc];
    const offset = (join) => {
      const mk = new oc.BRepOffsetAPI_MakeOffsetShape(), range = new oc.Message_ProgressRange();
      try { mk.PerformByJoin(shape.wrapped, -t, 1e-6, oc.BRepOffset_Mode.BRepOffset_Skin, false, false, join, false, range); const o = R.cast(mk.Shape()); return t > 0 ? shape.cut(o) : o.cut(shape); } finally { mk.delete(); range.delete(); }
    };
    const thick = (join) => {
      const List = oc.TopTools_ListOfShape_1 || oc.NCollection_List_TopoDS_Shape, l = new List(), mk = new oc.BRepOffsetAPI_MakeThickSolid();
      try { for (const i of open) l.Append(shape.faces[i].wrapped); mk.MakeThickSolidByJoin(shape.wrapped, l, -t, 1e-6, oc.BRepOffset_Mode.BRepOffset_Skin, false, false, join, false); return R.cast(mk.Shape()); } finally { mk.delete(); l.delete(); }
    };
    /* a wall that is too thick can give a shape that only looks right: the hollow must be there and keep its distance from the faces that stay */
    const good = (r) => {
      if (!r || isEmpty(r) || !check(r)) return false;
      if (t < 0) return isEmpty(boolean('intersect', r, shape)) || massProps(boolean('intersect', r, shape)).volume < was * 1e-6;
      if (massProps(r).volume > was * (1 - 1e-9)) return false;
      const hollow = shape.cut(r); if (isEmpty(hollow) || Math.abs(massProps(hollow).volume + massProps(r).volume - was) > was * 1e-6) return false;
      return shape.faces.every((f, i) => open.includes(i) || R.measureDistanceBetween(hollow, f) > L - tol);
    };
    for (const j of joins) { let r = null; try { r = open.length ? thick(j) : offset(j); } catch (e) { r = null; } try { if (good(r)) return r; } catch (e) { /* the other way of joining */ } }
    throw new Error(t > 0 ? 'the wall is too thick for this solid' : 'the walls cannot be made on the outside of this solid');
  }
  /* ---------------- SOLIDEDIT: faces and bodies ---------------- */
  /* the face of `shape` nearest to the 3D point p: { face, index, dist } */
  function faceAt(shape, p) {
    const v = R.makeVertex(P3(p));
    let best = null;
    shape.faces.forEach((f, index) => {
      let d;
      try { d = R.measureDistanceBetween(f, v); } catch (e) { const c = f.center; d = Math.hypot(c.x - p[0], c.y - p[1], c.z - (p[2] || 0)); }
      if (!best || d < best.dist) best = { face: f, index, dist: d };
    });
    return best;
  }
  /* the flat face of `shape` that contains the point p (on the side `hint` points to): { n, c } outward normal and centre, or null.
     A curved face (cylinder, sphere ...) is not returned. */
  function planarFaceAt(shape, p, hint) {
    const v = R.makeVertex(P3(p)), tol = sizeOf(shape) * 1e-4 + 1e-6;
    let best = null;
    for (const f of shape.faces) {
      let d; try { if (f.geomType !== 'PLANE') continue; d = R.measureDistanceBetween(f, v); } catch (e) { continue; }
      if (d > tol) continue;
      let n = faceNormal(f);
      if (hint && n[0] * hint[0] + n[1] * hint[1] + n[2] * hint[2] < 0) n = n.map((x) => -x);
      const score = hint ? n[0] * hint[0] + n[1] * hint[1] + n[2] * hint[2] : 1 - d;
      if (!best || score > best.score) { const c = f.center; best = { n, c: [c.x, c.y, c.z], score }; }
    }
    return best ? { n: best.n, c: best.c } : null;
  }
  const faceByIndex = (shape, i) => shape.faces[i];
  const faceNormal = (f) => { const n = f.normalAt(f.center); return norm([n.x, n.y, n.z]); };
  /* extrude (d > 0 adds material outward) or press (d < 0 removes material) one face along its normal */
  function faceExtrude(shape, index, d) {
    const f = faceByIndex(shape, index), n = faceNormal(f), L = Math.abs(d);
    if (L < 1e-12) return shape;
    if (d > 0) return shape.fuse(R.basicFaceExtrusion(f, new R.Vector(n.map((c) => c * L))));
    const pad = sizeOf(shape) * 1e-4 + 1e-6;
    const tool = R.basicFaceExtrusion(f.translate(n.map((c) => c * pad)), new R.Vector(n.map((c) => -c * (L + pad))));
    return shape.cut(tool);
  }
  /* ---------------- PRESSPULL ---------------- */
  /* the faces of a shape with what is needed to find the one under the pointer quickly: { index, face, plane, box, n, c } */
  function faceTable(shape) {
    return shape.faces.map((face, index) => {
      const b = face.boundingBox.bounds, plane = face.geomType === 'PLANE';
      const c = face.center;
      return { index, face, type: face.geomType, plane, box: [...b[0], ...b[1]], c: [c.x, c.y, c.z], n: plane ? faceNormal(face) : null };
    });
  }
  const distTo = (shape, p) => { const v = R.makeVertex(P3(p)), d = R.measureDistanceBetween(shape, v); return d; };
  /* world edges of a drawn object; anything the exact edges cannot describe (part of an ellipse) comes as short lines */
  function worldEdges(e) {
    let ed = null; try { ed = edgesOf(e); } catch (x) { ed = null; }
    if (!ed) {
      ed = [];
      if (['ellipse', 'line', 'arc', 'pline', 'spline'].includes(e.type)) for (const pr of Ent.geomPrims({ ...e, plane: undefined })) for (const poly of Ent.tessAll(pr)) for (let i = 0; i + 1 < poly.length; i++) if (G.dist(poly[i], poly[i + 1]) > 1e-9) ed.push(R.makeLine([poly[i].x, poly[i].y, 0], [poly[i + 1].x, poly[i + 1].y, 0]));
    }
    return Ent.hasPlane && Ent.hasPlane(e) ? ed.map((x) => transformed(x, planeMat3(e.plane))) : ed;
  }
  /* the areas a flat face is divided into by objects drawn on it, as faces with exact edges (the face itself when nothing divides it) */
  function faceAreas(face, ents) {
    const edges = ents.flatMap(worldEdges);
    if (!edges.length || edges.length > 2000) return [face];
    const List = oc.TopTools_ListOfShape_1 || oc.NCollection_List_TopoDS_Shape, args = new List(), tools = new List(), out = [];
    args.Append(face.wrapped); for (const x of edges) tools.Append(x.wrapped);
    const spl = new oc.BRepAlgoAPI_Splitter();
    spl.SetArguments(args); spl.SetTools(tools); spl.Build(new oc.Message_ProgressRange());
    const bad = spl.HasErrors(), res = bad ? null : R.cast(spl.Shape());
    spl.delete(); args.delete(); tools.delete();
    if (bad) return [face];
    for (const f of res.faces) {
      // a line that ends inside an area stays in it as a loose edge: rebuild that area from its closed outlines only
      const inner = f.clone().innerWires(), open = inner.filter((w) => !w.isClosed);
      out.push(open.length ? R.makeFace(f.clone().outerWire(), inner.filter((w) => w.isClosed)) : f);
    }
    return out.length > 1 ? out : [face];
  }
  /* body between a flat face and the same face moved by d along the unit normal n; pad reaches back over the face for clean cuts */
  function facePrism(face, n, d, pad = 0) {
    const s = Math.sign(d) || 1;
    return R.basicFaceExtrusion(pad ? face.clone().translate(n.map((c) => -c * s * pad)) : face.clone(), new R.Vector(n.map((c) => c * (d + s * pad))));
  }
  /* a round wall (hole or shaft) at a face: { hole, r, axis:{p,d}, faces } , or null when the wall does not go all the way round */
  function roundWall(shape, index) {
    const cyl = (f) => {
      if (f.geomType !== 'CYLINDRE') return null;
      const ad = new oc.BRepAdaptor_Surface(f.wrapped, true), c = ad.Cylinder(), a = c.Axis(), q = a.Location(), d = a.Direction();
      const o = { r: c.Radius(), p: [q.X(), q.Y(), q.Z()], d: [d.X(), d.Y(), d.Z()], span: ad.LastUParameter() - ad.FirstUParameter() };
      ad.delete(); return o;
    };
    const f0 = shape.faces[index], a = cyl(f0); if (!a) return null;
    const tol = sizeOf(shape) * 1e-6 + 1e-7, b0 = f0.boundingBox.bounds, faces = []; let span = 0;
    const along = (b) => { let lo = Infinity, hi = -Infinity; for (let k = 0; k < 8; k++) { const t = [b[k & 1][0], b[(k >> 1) & 1][1], b[(k >> 2) & 1][2]].reduce((q, v, i) => q + (v - a.p[i]) * a.d[i], 0); lo = Math.min(lo, t); hi = Math.max(hi, t); } return [lo, hi]; }, r0 = along(b0);
    for (const f of shape.faces) {
      const c = cyl(f); if (!c || Math.abs(c.r - a.r) > tol) continue;
      const v = c.p.map((x, i) => x - a.p[i]);
      if (Math.hypot(...cross(c.d, a.d)) > 1e-6 || Math.hypot(...cross(v, a.d)) > tol) continue;
      const r1 = along(f.boundingBox.bounds); if (Math.min(r0[1], r1[1]) - Math.max(r0[0], r1[0]) < tol) continue;      // the same axis farther along: another hole
      faces.push(f); span += c.span;
    }
    if (span < 2 * Math.PI - 1e-3) return null;
    const uv = f0.UVBounds, at = f0.pointOnSurface(0.5, 0.5), nm = f0.normalAt(at), w = [at.x, at.y, at.z].map((x, i) => x - a.p[i]), t = w[0] * a.d[0] + w[1] * a.d[1] + w[2] * a.d[2];
    const rad = norm(w.map((x, i) => x - t * a.d[i])), out = nm.x * rad[0] + nm.y * rad[1] + nm.z * rad[2];
    void uv;
    return { hole: out < 0, r: a.r, axis: { p: a.p, d: a.d }, faces };
  }
  /* the wall of a round hole or shaft moved to another radius: body between the old and the new wall */
  function wallBody(wall, r2) {
    let body = null;
    for (const f of wall.faces) {
      const at = f.pointOnSurface(0.5, 0.5), w = [at.x, at.y, at.z].map((x, i) => x - wall.axis.p[i]), t = w.reduce((q, x, i) => q + x * wall.axis.d[i], 0), rad = norm(w.map((x, i) => x - t * wall.axis.d[i]));
      const dr = r2 - wall.r, mid = [at.x, at.y, at.z].map((x, i) => x + rad[i] * dr / 2);
      const thick = (t) => { const s = thicken(f.clone(), t); return separate(s)[0] || s; };
      let b = thick(dr); if (distTo(b, mid) > Math.abs(dr) * 0.01) b = thick(-dr);      // which way "positive" goes depends on how the face was made
      if (distTo(b, mid) > Math.abs(dr) * 0.01) throw new Error('the wall cannot be moved');
      body = body ? body.fuse(b) : b;
    }
    return body;
  }
  /* For Ctrl + click: how each outline point of a flat face travels per unit of distance when the neighbouring faces keep their slope.
     Returns { straight:true }, or { loops:[{ pts, vel, circle }] } (outer outline first); throws when a neighbour cannot be followed. */
  function slopedOutline(shape, face, n) {
    const others = shape.faces.filter((f) => !sameShape(f, face)), tol = 1e-6;
    const wires = [face.clone().outerWire(), ...face.clone().innerWires()], loops = []; let straight = true;
    const neighbour = (e) => others.find((f) => f.edges.some((x) => sameShape(x, e)));
    for (const w of wires) {
      const es = w.edges.map((e) => {
        const nb = neighbour(e), a = e.startPoint, b = e.endPoint, o = { type: e.geomType, a: [a.x, a.y, a.z], b: [b.x, b.y, b.z], e, nb, lat: null, slope: 0 };
        if (!nb) throw new Error('a neighbouring face was not found');
        const m = e.pointAt(0.5), nn = nb.normalAt(m), N = [nn.x, nn.y, nn.z], k = N[0] * n[0] + N[1] * n[1] + N[2] * n[2], side = N.map((x, i) => x - k * n[i]), L = Math.hypot(...side);
        if (L < 1e-6) throw new Error('a neighbouring face is parallel to this one');
        o.lat = side.map((x) => x / L); o.slope = -k / L;      // moving 1 along n, this edge moves `slope` along its outward side
        if (Math.abs(k) > tol) straight = false;
        return o;
      });
      loops.push(es);
    }
    if (straight) return { straight: true };
    return { loops: loops.map((es) => {
      if (es.length === 1 && es[0].type === 'CIRCLE' && ['CONE', 'CYLINDRE'].includes(es[0].nb.geomType)) {
        const p0 = es[0].e.pointAt(0), p1 = es[0].e.pointAt(0.5), c = [(p0.x + p1.x) / 2, (p0.y + p1.y) / 2, (p0.z + p1.z) / 2], r = Math.hypot(p0.x - p1.x, p0.y - p1.y, p0.z - p1.z) / 2;
        const m = [p1.x - c[0], p1.y - c[1], p1.z - c[2]], out = Math.sign(m[0] * es[0].lat[0] + m[1] * es[0].lat[1] + m[2] * es[0].lat[2]) || 1;
        return { circle: { c, r, k: es[0].slope * out } };
      }
      if (es.some((e) => e.type !== 'LINE' || e.nb.geomType !== 'PLANE')) throw new Error('a curved neighbouring face cannot be followed');
      const eq = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < sizeOf(face) * 1e-6 + 1e-9, chain = [{ ...es[0] }], rest = es.slice(1);
      while (rest.length) {
        const end = chain[chain.length - 1].b, i = rest.findIndex((e) => eq(e.a, end) || eq(e.b, end)); if (i < 0) throw new Error('the outline is not closed');
        const e = rest.splice(i, 1)[0]; chain.push(eq(e.a, end) ? { ...e } : { ...e, a: e.b, b: e.a });
      }
      const pts = [], vel = [];
      chain.forEach((e, i) => {      // the corner between this edge and the one before it: moves to where the three planes meet
        const q = chain[(i + chain.length - 1) % chain.length], c = e.lat[0] * q.lat[0] + e.lat[1] * q.lat[1] + e.lat[2] * q.lat[2], D = 1 - c * c;
        let u, v; if (D < 1e-9) { u = e.slope; v = 0; if (Math.abs(e.slope - q.slope) > 1e-6) throw new Error('the neighbouring faces do not meet'); } else { u = (e.slope - q.slope * c) / D; v = (q.slope - e.slope * c) / D; }
        pts.push(e.a); vel.push(n.map((x, k) => x + e.lat[k] * u + q.lat[k] * v));
      });
      return { pts, vel };
    }) };
  }
  /* body swept by a flat face moved by d while the neighbouring faces keep their slope */
  function slopedBody(so, n, d) {
    const body = (l) => {
      if (l.circle) {
        const { c, r, k } = l.circle, r2 = r + k * d; if (r2 < 1e-6) throw new Error('the face would shrink to nothing at that distance');
        return R.loft([R.assembleWire([R.makeCircle(r, c, n)]), R.assembleWire([R.makeCircle(r2, c.map((x, i) => x + n[i] * d), n)])], { ruled: true });
      }
      const far = l.pts.map((p, i) => p.map((x, j) => x + l.vel[i][j] * d)), m = far.length;
      for (let i = 0; i < m; i++) { const a = l.pts[i], b = l.pts[(i + 1) % m], a2 = far[i], b2 = far[(i + 1) % m]; if (b.reduce((q, x, j) => q + (x - a[j]) * (b2[j] - a2[j]), 0) <= 0) throw new Error('the face would shrink to nothing at that distance'); }
      const wire = (ps) => R.assembleWire(ps.map((p, i) => R.makeLine(p, ps[(i + 1) % m])));
      return R.loft([wire(l.pts), wire(far)], { ruled: true });
    };
    let r = body(so.loops[0]); for (const l of so.loops.slice(1)) r = r.cut(body(l));
    return r;
  }
  const placed = (shape, m) => transformed(shape, m);
  const distTo2 = (a, b) => R.measureDistanceBetween(a, b);
  /* union that also works where tidying up the joined faces fails (cones): then the seam between the two parts stays */
  function join(a, b) {
    let r = null; try { r = a.fuse(b); } catch (e) { r = null; }
    if (!r || isEmpty(r)) r = a.fuse(b, { simplify: false });
    return r;
  }
  /* display triangles of a shape */
  const meshOf = (shape) => { const m = shape.mesh({ tolerance: Math.max(1e-4, sizeOf(shape) * 1e-3), angularTolerance: 0.25 }); return { v: Array.from(m.vertices), t: Array.from(m.triangles) }; };
  /* taper (draft) faces by an angle about a neutral plane through point p with normal dir */
  function faceTaper(shape, indices, angleDeg, p, dir) {
    const dr = new oc.BRepOffsetAPI_DraftAngle(shape.wrapped);
    const d = new oc.gp_Dir(dir[0], dir[1], dir[2]), pl = new oc.gp_Pln(new oc.gp_Pnt(p[0], p[1], p[2]), d);
    for (const i of indices) dr.Add(oc.TopoDS.Face(shape.faces[i].wrapped), d, angleDeg * Math.PI / 180, pl, true);
    const range = new oc.Message_ProgressRange();
    dr.Build(range);
    if (!dr.IsDone()) { dr.delete(); range.delete(); throw new Error('the faces cannot be tapered by that angle'); }
    const r = R.cast(dr.Shape());
    dr.delete(); range.delete(); d.delete(); pl.delete();
    return r;
  }
  /* separate disjoint lumps into individual solids */
  function separate(shape) {
    const out = [], ex = new oc.TopExp_Explorer(shape.wrapped, oc.TopAbs_ShapeEnum.TopAbs_SOLID, oc.TopAbs_ShapeEnum.TopAbs_SHAPE);
    for (; ex.More(); ex.Next()) out.push(R.cast(oc.TopoDS.Solid(ex.Current())));
    ex.delete();
    return out;
  }
  /* merge coplanar faces and collinear edges left by booleans */
  function clean(shape) {
    const u = new oc.ShapeUpgrade_UnifySameDomain(shape.wrapped, true, true, false);
    u.Build();
    const r = R.cast(u.Shape());
    u.delete();
    return r;
  }
  function check(shape) {
    const a = new oc.BRepCheck_Analyzer(shape.wrapped, true, false);
    const ok = a.IsValid();
    a.delete();
    return ok;
  }
  /* interference (common volume) of two shapes, or null when they only touch or are apart */
  function interfere(a, b) {
    const r = a.intersect(b);
    if (isEmpty(r)) return null;
    const mp = massProps(r);
    return mp && mp.volume > 1e-9 ? { shape: r, volume: mp.volume } : null;
  }

  /* ---------------- surfaces ---------------- */
  const wireOfEnt = (e) => {
    const ed = edgesOf(e);
    if (!ed) throw new Error('this object cannot be used for a surface');
    const w = R.assembleWire(ed);
    return Ent.hasPlane && Ent.hasPlane(e) ? transformed(w, planeMat3(e.plane)) : w;
  };
  function planarSurface(e) {
    const f = faceOf(e);
    if (!f) throw new Error('select a closed planar object');
    return Ent.hasPlane && Ent.hasPlane(e) ? transformed(f, planeMat3(e.plane)) : f;
  }
  function rectSurface(a, b, wp = null) {
    if (wp && Ent.planeFrom3D && Ent.planeTo3D) {
      const la = Ent.planeFrom3D(wp, a), lb = Ent.planeFrom3D(wp, b);
      const pts = [[la.x, la.y], [lb.x, la.y], [lb.x, lb.y], [la.x, lb.y]].map(([x, y]) => {
        const q = Ent.planeTo3D(wp, { x, y }); return [q.x, q.y, q.z || 0];
      });
      return R.makePolygon(pts);
    }
    const z = a.z || 0;
    return R.makePolygon([[a.x, a.y, z], [b.x, a.y, z], [b.x, b.y, z], [a.x, b.y, z]]);
  }
  function extrudeSurface(e, dir) {
    const w = wireOfEnt(e), v = new oc.gp_Vec(dir[0], dir[1], dir[2]);
    const mk = new oc.BRepPrimAPI_MakePrism(w.wrapped, v, false, true);
    const r = R.cast(mk.Shape());
    mk.delete(); v.delete();
    return r;
  }
  function revolveSurface(e, a, u, deg) {
    const w = wireOfEnt(e);
    const ax = new oc.gp_Ax1(new oc.gp_Pnt(a[0], a[1], a[2] || 0), new oc.gp_Dir(u[0], u[1], u[2] || 0));
    const mk = new oc.BRepPrimAPI_MakeRevol(w.wrapped, ax, Math.max(-360, Math.min(360, deg)) * Math.PI / 180, false);
    const r = R.cast(mk.Shape());
    mk.delete(); ax.delete();
    return r;
  }
  /* loft surface through open or closed curves; heights: z offset of each section */
  function loftSurface(ents, heights) {
    const wires = ents.map((e, i) => { const w = wireOfEnt(e); return heights && heights[i] ? w.translate([0, 0, heights[i]]) : w; });
    return R.loft(wires, { ruled: false }, true);
  }
  function offsetSurface(shape, d) {
    const mk = new oc.BRepOffsetAPI_MakeOffsetShape(), range = new oc.Message_ProgressRange();
    mk.PerformByJoin(shape.wrapped, d, 1e-6, oc.BRepOffset_Mode.BRepOffset_Skin, false, false, oc.GeomAbs_JoinType.GeomAbs_Arc, false, range);
    const r = R.cast(mk.Shape());
    mk.delete(); range.delete();
    return r;
  }
  /* ---------------- surface modeling ---------------- */
  /* sew faces and shells into one shape (a shell when the edges match up) */
  function sewnShape(shapes, tol = 1e-6) {
    const sew = new oc.BRepBuilderAPI_Sewing(tol, true, true, true, false);
    for (const s of shapes) sew.Add(s.wrapped);
    const range = new oc.Message_ProgressRange();
    sew.Perform(range);
    const out = R.cast(sew.SewedShape());
    sew.delete(); range.delete();
    return out;
  }
  /* surfaces that close a volume -> solid (SURFSCULPT) */
  function sculptSurfaces(shapes, tol = 1e-6) {
    const sewn = sewnShape(shapes, tol);
    let shell = null;
    const ex = new oc.TopExp_Explorer(sewn.wrapped, oc.TopAbs_ShapeEnum.TopAbs_SHELL);
    if (ex.More()) shell = oc.TopoDS.Shell(ex.Current());
    ex.delete();
    if (!shell) throw new Error('the surfaces do not form a shell');
    const ms = new oc.BRepBuilderAPI_MakeSolid(shell);
    if (!ms.IsDone()) { ms.delete(); throw new Error('the surfaces are not closed (watertight)'); }
    const so = ms.Solid(); ms.delete();
    oc.BRepLib.OrientClosedSolid(so);
    const r = R.cast(so);
    if (!check(r) || !(massProps(r).volume > 1e-9)) throw new Error('the surfaces are not closed (watertight)');
    return r;
  }
  /* boundary curves -> one face (SURFPATCH, SURFBLEND) */
  function filledSurface(ents) {
    const mk = new oc.BRepOffsetAPI_MakeFilling(3, 15, 2, false, 1e-4, 1e-4, 1e-4, 1e-2);
    try {
      let n = 0;
      for (const e of ents) {
        const w = wireOfEnt(e);
        for (const ed of w.edges) { mk.Add(ed.wrapped, oc.GeomAbs_Shape.GeomAbs_C0); n++; }
      }
      if (!n) throw new Error('select curves with edges');
      const range = new oc.Message_ProgressRange();
      mk.Build(range);
      range.delete();
      if (!mk.IsDone()) throw new Error('no patch can be made from those curves (they must not cross)');
      return R.cast(mk.Shape());
    } finally { mk.delete(); }
  }
  /* Surface through a network of curves (SURFNETWORK). Curves in two directions, each of one crossing each of the other: the surface
     that contains all of them (sum of the two families of blended curves less the net of their crossing points). Curves in one direction
     only: a surface from one to the next. Curves joined at their ends: a patch. */
  function networkSurface(ents) {
    const N = 240, sub = (p, q) => [p[0] - q[0], p[1] - q[1], p[2] - q[2]], dot = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2], far = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
    const curves = ents.map((e) => {      // points along the curve, evenly by length within each of its parts
      const w = wireOfEnt(e), edges = w.edges, runs = edges.map((d) => { const n = Math.max(8, Math.ceil(N / edges.length)), l = []; for (let i = 0; i <= n; i++) l.push(d.pointAt(i / n).toTuple()); return l; });
      const near = (p, q) => far(p, q) < 1e-6 * (1 + Math.hypot(...p));
      if (runs.length > 1 && !near(runs[0][runs[0].length - 1], runs[1][0]) && !near(runs[0][runs[0].length - 1], runs[1][runs[1].length - 1])) runs[0].reverse();
      const pts = runs[0].slice(); let corner = false;
      for (const l of runs.slice(1)) {
        if (!near(l[0], pts[pts.length - 1])) l.reverse();
        const u = sub(pts[pts.length - 1], pts[pts.length - 2]), v = sub(l[1], l[0]); if (dot(u, v) < 0.98 * Math.hypot(...u) * Math.hypot(...v)) corner = true;
        pts.push(...l.slice(1));
      }
      const len = [0]; for (let i = 1; i < pts.length; i++) len.push(len[i - 1] + far(pts[i], pts[i - 1]));
      return { w, pts, len, corner, closed: near(pts[0], pts[pts.length - 1]) };
    });
    if (curves.length < 2) throw new Error('select at least 2 curves');
    const all = curves.flatMap((c) => c.pts), size = Math.hypot(...[0, 1, 2].map((k) => all.reduce((m, p) => Math.max(m, p[k]), -Infinity) - all.reduce((m, p) => Math.min(m, p[k]), Infinity)));
    const at = (c, s) => { const L = c.len; let lo = 0, hi = L.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (L[m] <= s) lo = m; else hi = m; } const t = (s - L[lo]) / Math.max(L[hi] - L[lo], 1e-15), p = c.pts[lo], q = c.pts[hi]; return [0, 1, 2].map((k) => p[k] + (q[k] - p[k]) * t); };
    const meet = (A, B) => {      // lengths along both at which they come closest
      let best = [Infinity, 0, 0];
      for (let i = 1; i < A.pts.length; i++) for (let j = 1; j < B.pts.length; j++) {
        const p = A.pts[i - 1], q = B.pts[j - 1], la = A.len[i] - A.len[i - 1], lb = B.len[j] - B.len[j - 1]; if (far(p, q) - la - lb > best[0]) continue;
        const u = sub(A.pts[i], p), v = sub(B.pts[j], q), w = sub(p, q), a = dot(u, u), b = dot(u, v), c = dot(v, v), d = dot(u, w), e = dot(v, w), D = a * c - b * b, clamp = (x) => Math.max(0, Math.min(1, x));
        let s = D > 1e-14 * a * c ? clamp((b * e - c * d) / D) : 0, t = c ? clamp((b * s + e) / c) : 0; s = a ? clamp((b * t - d) / a) : 0;
        const g = far([0, 1, 2].map((k) => p[k] + u[k] * s), [0, 1, 2].map((k) => q[k] + v[k] * t)); if (g < best[0] - 1e-12) best = [g, A.len[i - 1] + la * s, B.len[j - 1] + lb * t];
      }
      return best[0] < size * 1e-3 ? best : null;
    };
    const X = curves.map((A, i) => curves.map((B, j) => (j > i ? meet(A, B) : null))); X.forEach((row, i) => row.forEach((x, j) => { if (x && j > i) X[j][i] = [x[0], x[2], x[1]]; }));
    if (X.every((row) => row.every((x) => !x))) return ruledThrough(curves, far);
    const side = curves.map(() => -1); let two = true;
    side.forEach((x, s0) => { if (x >= 0) return; side[s0] = 0; const todo = [s0]; while (todo.length) { const i = todo.pop(); X[i].forEach((m, j) => { if (!m) return; if (side[j] < 0) { side[j] = 1 - side[i]; todo.push(j); } else if (side[j] === side[i]) two = false; }); } });
    let U = curves.map((c, i) => i).filter((i) => side[i] === 0), V = curves.map((c, i) => i).filter((i) => side[i] === 1);
    const ends = curves.every((c, i) => !c.closed && X[i].filter((x) => x && (x[1] < size * 1e-3 || c.len[c.len.length - 1] - x[1] < size * 1e-3)).length === 2 && X[i].filter(Boolean).length === 2);
    if (!two || U.length < 2 || V.length < 2) { if (ends) return filledSurface(ents); throw new Error('the curves must run in two directions, at least two each way, or all in one direction without touching'); }
    if (U.some((i) => V.some((j) => !X[i][j]))) throw new Error('every curve of one direction must cross every curve of the other');
    if (curves.some((c) => c.corner)) throw new Error('a curve has a sharp corner; use smooth curves, or a separate surface on each side of the corner');
    if (curves.some((c) => c.closed)) throw new Error('closed curves cannot be used in a network of two directions');
    // the order of the curves, and the same sense for all of one direction
    const order = (F, other) => F.slice().sort((i, j) => X[other][i][1] - X[other][j][1]);
    V = order(V, U[0]); U = order(U, V[0]);
    const along = (F, O) => new Map(F.map((i) => { const s = O.map((j) => X[i][j][1]), back = s[s.length - 1] < s[0]; if (s.some((x, k) => k && (back ? s[k - 1] - x : x - s[k - 1]) < size * 1e-6)) throw new Error('the curves cross in a different order'); return [i, s]; }));
    const sU = along(U, V), sV = along(V, U), share = (F, m) => { const n = m.get(F[0]).length, out = Array(n).fill(0); for (const i of F) { const s = m.get(i), L = s[n - 1] - s[0]; s.forEach((x, k) => { out[k] += (x - s[0]) / L / F.length; }); } out[0] = 0; out[n - 1] = 1; return out; };
    const u = share(U, sU), v = share(V, sV);
    const on = (i, s, t) => { const f = smooth(t, s), c = curves[i]; return (x) => at(c, f(x)); };
    const cU = U.map((i) => on(i, sU.get(i), u)), cV = V.map((j) => on(j, sV.get(j), v)), bu = u.map((x, k) => through(u, u.map((y, q) => (q === k ? 1 : 0)))), bv = v.map((x, k) => through(v, v.map((y, q) => (q === k ? 1 : 0))));
    const net = V.map((j, k) => U.map((i, q) => cU[q](u[k])));
    const grid = (t) => { const o = [], per = Math.max(3, Math.ceil(30 / (t.length - 1))); t.forEach((x, k) => { if (k) for (let q = 1; q <= per; q++) o.push(t[k - 1] + (x - t[k - 1]) * q / per); else o.push(x); }); return o; }, gu = grid(u), gv = grid(v);
    const A2 = new oc.NCollection_Array2_gp_Pnt(1, gu.length, 1, gv.length), lu = gu.map((x) => bu.map((b) => b(x))), lv = gv.map((y) => bv.map((b) => b(y))), pu = cU.map((c) => gu.map((x) => c(x))), pv = cV.map((c) => gv.map((y) => c(y)));
    for (let i = 0; i < gu.length; i++) for (let j = 0; j < gv.length; j++) {
      const p = [0, 1, 2].map((k) => { let s = 0; for (let q = 0; q < U.length; q++) s += lv[j][q] * pu[q][i][k]; for (let q = 0; q < V.length; q++) { s += lu[i][q] * pv[q][j][k]; for (let w = 0; w < U.length; w++) s -= lu[i][q] * lv[j][w] * net[q][w][k]; } return s; });
      const g = new oc.gp_Pnt(p[0], p[1], p[2]); A2.SetValue(i + 1, j + 1, g); g.delete();
    }
    const fit = new oc.GeomAPI_PointsToBSplineSurface();
    try {
      fit.Interpolate(A2, false); if (!fit.IsDone()) throw new Error('no surface can be made from those curves');
      const mk = new oc.BRepBuilderAPI_MakeFace(fit.Surface(), 1e-6); try { return R.cast(mk.Face()); } finally { mk.delete(); }
    } finally { fit.delete(); A2.delete(); }
  }
  /* curves in one direction, none touching another: sorted across, turned to the same sense, a surface from one to the next */
  function ruledThrough(curves, far) {
    if (curves.some((c) => c.closed) && curves.some((c) => !c.closed)) throw new Error('closed and open curves cannot be mixed');
    const mid = (c) => (c.closed ? [0, 1, 2].map((k) => c.pts.reduce((s, p) => s + p[k], 0) / c.pts.length) : c.pts[c.pts.length >> 1]), m = curves.map(mid);
    let pair = [0, 0, -1]; m.forEach((p, i) => m.forEach((q, j) => { if (far(p, q) > pair[2]) pair = [Math.min(i, j), Math.max(i, j), far(p, q)]; }));
    const d = [0, 1, 2].map((k) => m[pair[1]][k] - m[pair[0]][k]), place = (p) => [0, 1, 2].reduce((s, k) => s + p[k] * d[k], 0), row = curves.map((c, i) => [c, place(m[i])]).sort((a, b) => a[1] - b[1]).map((a) => ({ c: a[0], a: a[0].pts[0], b: a[0].pts[a[0].pts.length - 1], turn: false }));
    row.forEach((q, i) => { if (!i || q.c.closed) return; const p = row[i - 1]; if (far(p.a, q.b) + far(p.b, q.a) < far(p.a, q.a) + far(p.b, q.b)) { [q.a, q.b] = [q.b, q.a]; q.turn = true; } });
    return R.loft(row.map((q) => (q.turn ? reversedWire(q.c.w) : q.c.w)), { ruled: false }, true);
  }
  /* smooth curve y(x) through the points (natural cubic spline; two points: a line) */
  function through(x, y) {
    const n = x.length, h = x.slice(1).map((q, i) => q - x[i]), m = Array(n).fill(0), c = Array(n).fill(0), z = Array(n).fill(0);
    for (let i = 1; i < n - 1; i++) { const l = 2 * (h[i - 1] + h[i]) - h[i - 1] * c[i - 1]; c[i] = h[i] / l; z[i] = (6 * ((y[i + 1] - y[i]) / h[i] - (y[i] - y[i - 1]) / h[i - 1]) - h[i - 1] * z[i - 1]) / l; }
    for (let i = n - 2; i > 0; i--) m[i] = z[i] - c[i] * m[i + 1];
    return (t) => { let i = 0; while (i < n - 2 && t > x[i + 1]) i++; const a = (x[i + 1] - t) / h[i], b = (t - x[i]) / h[i]; return a * y[i] + b * y[i + 1] + ((a * a * a - a) * m[i] + (b * b * b - b) * m[i + 1]) * h[i] * h[i] / 6; };
  }
  /* the same without turning back: y rises or falls all the way (slopes held within three times the neighbouring steps) */
  function smooth(x, y) {
    const n = x.length, h = x.slice(1).map((q, i) => q - x[i]), d = h.map((q, i) => (y[i + 1] - y[i]) / q), m = y.map((q, i) => (i === 0 ? d[0] : i === n - 1 ? d[n - 2] : 3 * (h[i - 1] + h[i]) / ((2 * h[i] + h[i - 1]) / d[i - 1] + (h[i] + 2 * h[i - 1]) / d[i])));
    return (t) => { let i = 0; while (i < n - 2 && t > x[i + 1]) i++; const s = (t - x[i]) / h[i], s2 = s * s, s3 = s2 * s; return (2 * s3 - 3 * s2 + 1) * y[i] + (s3 - 2 * s2 + s) * h[i] * m[i] + (3 * s2 - 2 * s3) * y[i + 1] + (s3 - s2) * h[i] * m[i + 1]; };
  }
  /* profile swept along a path (SURFSWEEP) */
  function sweepSurface(profile, pathEnt) {
    const spine = wireOfEnt(pathEnt), prof = wireOfEnt(profile);
    const mk = new oc.BRepOffsetAPI_MakePipeShell(spine.wrapped);
    try {
      mk.SetMode(false);
      mk.Add(prof.wrapped, false, false);
      const range = new oc.Message_ProgressRange();
      mk.Build(range);
      range.delete();
      if (!mk.IsDone()) throw new Error('the profile cannot be swept along that path');
      return R.cast(mk.Shape());
    } finally { mk.delete(); }
  }
  /* surface -> solid of thickness t (negative: the other side) */
  function thicken(shape, t) {
    const mk = new oc.BRepOffsetAPI_MakeThickSolid(), range = new oc.Message_ProgressRange();
    mk.MakeThickSolidBySimple(shape.wrapped, t);
    mk.Build(range);
    if (!mk.IsDone()) { mk.delete(); range.delete(); throw new Error('the surface cannot be thickened by that amount'); }
    let sol = mk.Shape();
    try { const so = oc.TopoDS.Solid(sol); oc.BRepLib.OrientClosedSolid(so); sol = so; } catch (e) { /* not a single solid */ }
    const r = R.cast(sol);
    mk.delete(); range.delete();
    return r;
  }

  /* split/trim a face or shell by cutting shapes (faces/shells/solids/wires). keep keeps faces whose centre is on that side of the cutter. */
  function splitShape(shape, cutters, keep /* 'inside' | 'outside' | 'all' */ = 'all') {
    const List = oc.TopTools_ListOfShape_1 || oc.NCollection_List_TopoDS_Shape;
    const args = new List(); args.Append(shape.wrapped);
    const tools = new List();
    for (const c of (Array.isArray(cutters) ? cutters : [cutters])) tools.Append(c.wrapped || c);
    const spl = new oc.BRepAlgoAPI_Splitter();
    spl.SetArguments(args); spl.SetTools(tools); spl.Build(new oc.Message_ProgressRange());
    if (spl.HasErrors()) { spl.delete(); args.delete(); tools.delete(); throw new Error('the surface could not be trimmed by that object'); }
    const out = spl.Shape();
    spl.delete(); args.delete(); tools.delete();
    let faces = [];
    const exp = new oc.TopExp_Explorer(out, oc.TopAbs_ShapeEnum.TopAbs_FACE, oc.TopAbs_ShapeEnum.TopAbs_SHAPE);
    while (exp.More()) { faces.push(oc.TopoDS.Face_1 ? oc.TopoDS.Face_1(exp.Current()) : oc.TopoDS.Face(exp.Current())); exp.Next(); }
    exp.delete();
    if (!faces.length) throw new Error('the trim removed the whole surface');
    if (keep !== 'all' && cutters && cutters.length && oc.BRepClass3d_SolidClassifier) {
      try {
        const cutter = Array.isArray(cutters) ? (cutters.length === 1 ? cutters[0] : sewnShape(cutters)) : cutters;
        const cls = new oc.BRepClass3d_SolidClassifier(cutter.wrapped);
        const kept = [];
        for (const f of faces) {
          try {
            const pnt = R.cast(f).center;
            const gp = new oc.gp_Pnt_3(pnt.x, pnt.y, pnt.z);
            cls.Perform(gp, 1e-7);
            const st = cls.State();
            const inside = st === oc.TopAbs_State.TopAbs_IN || st === oc.TopAbs_State.TopAbs_ON;
            gp.delete();
            if ((keep === 'inside' && inside) || (keep === 'outside' && !inside)) kept.push(f);
          } catch (e) { kept.push(f); }
        }
        cls.delete();
        if (kept.length) faces = kept;
      } catch (e) { /* keep all faces when classification is unavailable */ }
    }
    if (faces.length === 1) return R.cast(faces[0]);
    return sewnShape(faces.map((f) => R.cast(f)));
  }

  function trimSurface(shape, cutter, keep /* 'inside'|'outside' */ = 'outside') {
    return splitShape(shape, [cutter], keep);
  }
  function untrimSurface(shape) {
    // rebuild each face to its natural bounds
    const exp = new oc.TopExp_Explorer(shape.wrapped, oc.TopAbs_ShapeEnum.TopAbs_FACE, oc.TopAbs_ShapeEnum.TopAbs_SHAPE);
    const faces = [];
    while (exp.More()) {
      const f = oc.TopoDS.Face(exp.Current());
      try {
        const surf = oc.BRep_Tool.Surface_2(f);
        const mk = new oc.BRepBuilderAPI_MakeFace_8(surf, 1e-6);
        if (mk.IsDone()) faces.push(R.cast(mk.Face()));
        else faces.push(R.cast(f));
        mk.delete();
      } catch (e) { faces.push(R.cast(f)); }
      exp.Next();
    }
    exp.delete();
    if (!faces.length) throw new Error('no faces found to untrim');
    return faces.length === 1 ? faces[0] : sewnShape(faces);
  }

  function extendSurface(shape, distance) {
    const d = Math.abs(Number(distance) || 0);
    if (!(d > 1e-9)) throw new Error('extend distance must be positive');
    const exp = new oc.TopExp_Explorer(shape.wrapped, oc.TopAbs_ShapeEnum.TopAbs_FACE, oc.TopAbs_ShapeEnum.TopAbs_SHAPE);
    const faces = [];
    while (exp.More()) {
      const f = oc.TopoDS.Face(exp.Current());
      try {
        const srf = oc.BRep_Tool.Surface_2(f);
        let u1=0,u2=0,v1=0,v2=0; // eslint-disable-line
        // Use BRepAdaptor to get bounds
        const ad = new oc.BRepAdaptor_Surface_2(f, true);
        const u1v = ad.FirstUParameter(), u2v = ad.LastUParameter(), v1v = ad.FirstVParameter(), v2v = ad.LastVParameter();
        const bb = R.cast(f).boundingBox.bounds; const sz = Math.max(1e-6, Math.hypot(bb[1][0]-bb[0][0], bb[1][1]-bb[0][1], bb[1][2]-bb[0][2]));
        const uSpan = Math.abs(u2v - u1v), vSpan = Math.abs(v2v - v1v);
        const du = uSpan > 1e-9 && isFinite(uSpan) ? d * (uSpan / sz) : d;
        const dv = vSpan > 1e-9 && isFinite(vSpan) ? d * (vSpan / sz) : d;
        const u1n = isFinite(u1v) ? u1v - du : -d, u2n = isFinite(u2v) ? u2v + du : d;
        const v1n = isFinite(v1v) ? v1v - dv : -d, v2n = isFinite(v2v) ? v2v + dv : d;
        const mk = new oc.BRepBuilderAPI_MakeFace_8(srf, u1n, u2n, v1n, v2n, 1e-6);
        if (mk.IsDone()) faces.push(R.cast(mk.Face())); else faces.push(R.cast(f));
        mk.delete(); ad.delete();
      } catch (e) { faces.push(R.cast(f)); }
      exp.Next();
    }
    exp.delete();
    if (!faces.length) throw new Error('no faces found to extend');
    return faces.length === 1 ? faces[0] : sewnShape(faces);
  }

  function filletSurface(shape, radius, edgeIndices) {
    const r = Number(radius);
    if (!(r > 1e-9)) throw new Error('fillet radius must be positive');
    let edges = edgeList(shape);
    if (Array.isArray(edgeIndices) && edgeIndices.length) {
      const set = new Set(edgeIndices.map(Number));
      edges = edges.filter((e) => set.has(e.index));
    }
    if (!edges.length) throw new Error('no edges found to fillet');
    // Try OCCT fillet maker directly (works for solids/shells when edge set is valid).
    try { return filletEdges(shape, r, edges.map((e) => e.edge || e)); }
    catch (e) {
      // Fall back: try adding edges one by one (some edges on open shells are not filletable).
      const mk = new oc.BRepFilletAPI_MakeFillet(shape.wrapped, oc.ChFi3d_FilletShape.ChFi3d_Rational);
      let added = 0;
      try {
        for (const e0 of edges) { try { mk.Add(r, e0.edge ? e0.edge.wrapped : (e0.wrapped || e0)); added++; } catch (_) { /* skip unsupported edge */ } }
        if (!added) throw (e && e.message ? e : new Error('fillet could not be built for the selected edge(s)'));
        mk.Build(new oc.Message_ProgressRange());
        if (!mk.IsDone()) throw (e && e.message ? e : new Error('fillet could not be built for the selected edge(s)'));
        return validShape(mk.Shape());
      } finally { mk.delete(); }
    }
  }
  /* closed triangle mesh -> exact solid (sewn planar triangles, coplanar ones merged) */
  function meshToSolid(m) {
    const v = m.v, t = m.t, sew = new oc.BRepBuilderAPI_Sewing(1e-6, true, true, true, false);
    for (let i = 0; i < t.length; i += 3) {
      const q = [0, 1, 2].map((k) => [v[3 * t[i + k]], v[3 * t[i + k] + 1], v[3 * t[i + k] + 2]]);
      try { const f = R.makePolygon(q); sew.Add(f.wrapped); } catch (e) { /* degenerate triangle */ }
    }
    const range = new oc.Message_ProgressRange();
    sew.Perform(range);
    const shell = oc.TopoDS.Shell(sew.SewedShape());
    const ms = new oc.BRepBuilderAPI_MakeSolid(shell);
    if (!ms.IsDone()) { sew.delete(); ms.delete(); range.delete(); throw new Error('the mesh is not closed (watertight)'); }
    let r = R.cast(ms.Solid());
    sew.delete(); ms.delete(); range.delete();
    try { r = clean(r); } catch (e) { /* keep triangles */ }
    if (massProps(r).volume < 0) throw new Error('the mesh is inside out');
    return r;
  }

  /* keep the side of the plane (point p, normal n) where n points */
  function halfSpaceCut(shape, p, n) {
    const b = shape.boundingBox.bounds;
    const cx = (b[0][0] + b[1][0]) / 2, cy = (b[0][1] + b[1][1]) / 2, cz = (b[0][2] + b[1][2]) / 2;
    const L = sizeOf(shape) * 4 + Math.hypot(cx - p[0], cy - p[1], cz - (p[2] || 0));
    const N = norm(n), t1 = norm(Math.abs(N[2]) < 0.9 ? cross(N, [0, 0, 1]) : cross(N, [1, 0, 0])), t2 = cross(N, t1);
    const box = transformed(R.makeBox([-L, -L, 0], [L, L, L]), [t1[0], t1[1], t1[2], 0, t2[0], t2[1], t2[2], 0, N[0], N[1], N[2], 0, p[0], p[1], p[2], 1]);
    return shape.intersect(box);
  }
  /* the pieces of a solid cut by a surface */
  function splitBy(shape, tool) {
    const List = oc.TopTools_ListOfShape_1 || oc.NCollection_List_TopoDS_Shape, args = new List(), tools = new List(); args.Append(shape.wrapped); tools.Append(tool.wrapped);
    const spl = new oc.BRepAlgoAPI_Splitter(); spl.SetArguments(args); spl.SetTools(tools); spl.Build(new oc.Message_ProgressRange());
    const bad = spl.HasErrors(), res = bad ? null : R.cast(spl.Shape()); spl.delete(); args.delete(); tools.delete();
    if (bad) throw new Error('the solid could not be cut'); return [...iterSolids(res)];
  }
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const norm = (a) => { const l = Math.hypot(...a) || 1; return a.map((x) => x / l); };

  /* boundary loops of a face as [[x,y,z],…] polygons, chained from its tessellated edges */
  function faceLoops(face) {
    const me = face.meshEdges({ tolerance: Math.max(1e-4, sizeOf(face) * 5e-4), angularTolerance: 0.15 });
    const L = me.lines, segs = [];
    for (let i = 0; i + 5 < L.length; i += 6) segs.push([[L[i], L[i + 1], L[i + 2]], [L[i + 3], L[i + 4], L[i + 5]]]);
    const tol = sizeOf(face) * 1e-6 + 1e-9, key = (p) => p.map((v) => Math.round(v / tol)).join(',');
    const adj = new Map();
    segs.forEach((s, i) => { for (const p of s) { const k = key(p); if (!adj.has(k)) adj.set(k, []); adj.get(k).push(i); } });
    const used = new Set(), loops = [];
    for (let i = 0; i < segs.length; i++) {
      if (used.has(i)) continue;
      used.add(i);
      const loop = [segs[i][0], segs[i][1]];
      for (let guard = 0; guard < segs.length; guard++) {
        const end = loop[loop.length - 1], nx = (adj.get(key(end)) || []).find((j) => !used.has(j));
        if (nx == null) break;
        used.add(nx);
        const s = segs[nx];
        loop.push(key(s[0]) === key(end) ? s[1] : s[0]);
      }
      if (loop.length > 3 && key(loop[0]) === key(loop[loop.length - 1])) loop.pop();
      if (loop.length >= 3) loops.push(loop);
    }
    return loops;
  }
  const areaXY = (l) => { let s = 0; for (let i = 0; i < l.length; i++) { const a = l[i], b = l[(i + 1) % l.length]; s += a[0] * b[1] - b[0] * a[1]; } return s / 2; };
  /* planar faces of a shape lying in the plane (p, unit n) */
  function facesInPlane(shape, p, n, tol) {
    return shape.faces.filter((f) => {
      const c = f.center, d = (c.x - p[0]) * n[0] + (c.y - p[1]) * n[1] + (c.z - p[2]) * n[2];
      if (Math.abs(d) > tol) return false;
      const nm = f.normalAt(c), cr = cross([nm.x, nm.y, nm.z], n);
      return Math.hypot(...cr) < 1e-6;
    });
  }
  /* REGION booleans: regions are loops in the XY plane; returns [{ loops:[[{x,y}…]…] }] with the outer loop first */
  function regionBoolean(op, A, B) {
    const prism = (loopsSet) => {
      const [outer, ...holes] = loopsSet;
      return extrudeRegion({ pts: outer }, holes.map((h) => ({ pts: h })), 1);
    };
    let r = prism(A[0]);
    for (const x of A.slice(1)) r = r.fuse(prism(x));
    for (const x of B) r = boolean(op, r, prism(x));
    if (isEmpty(r)) return [];
    return facesInPlane(r, [0, 0, 0], [0, 0, 1], 1e-6).map((f) => {
      const ls = faceLoops(f).map((l) => l.map((q) => ({ x: q[0], y: q[1] })));
      ls.sort((a, b) => Math.abs(areaXY(b.map((q) => [q.x, q.y]))) - Math.abs(areaXY(a.map((q) => [q.x, q.y]))));
      return { loops: ls };
    });
  }
  /* section of a solid by the plane (p, unit n): loops in plane coordinates (u along xDir, v = n × u) */
  function sectionLoops(shape, p, n, xDir) {
    const cut = halfSpaceCut(shape, p, n.map((v) => -v));
    if (isEmpty(cut)) return [];
    const v = cross(n, xDir);
    return facesInPlane(cut, p, n, sizeOf(shape) * 1e-6 + 1e-7).map((f) => faceLoops(f).map((l) => l.map((q) => {
      const d = [q[0] - p[0], q[1] - p[1], q[2] - p[2]];
      return { x: d[0] * xDir[0] + d[1] * xDir[1] + d[2] * xDir[2], y: d[0] * v[0] + d[1] * v[1] + d[2] * v[2] };
    })));
  }
  /* ---- 2D drawing views (hidden-line removal) ----
   * d: direction from the model towards the viewer, x: the view's X axis; the view's Y axis is d x x */
  const VIEWS = {
    front: { d: [0, -1, 0], x: [1, 0, 0] }, back: { d: [0, 1, 0], x: [-1, 0, 0] },
    top: { d: [0, 0, 1], x: [1, 0, 0] }, bottom: { d: [0, 0, -1], x: [1, 0, 0] },
    right: { d: [1, 0, 0], x: [0, 1, 0] }, left: { d: [-1, 0, 0], x: [0, -1, 0] },
    iso_se: { d: [1, -1, 1], x: [1, 1, 0] }, iso_sw: { d: [-1, -1, 1], x: [1, -1, 0] },
    iso_ne: { d: [1, 1, 1], x: [-1, 1, 0] }, iso_nw: { d: [-1, 1, 1], x: [-1, -1, 0] },
  };
  /* visible / hidden edges of the shapes seen from a view, as 2D objects: lines, circles, arcs and polylines */
  function projectView(shapes, view, withHidden = true) {
    const v = typeof view === 'string' ? (VIEWS[view] || VIEWS.front) : view;
    const shape = shapes.length === 1 ? shapes[0] : R.makeCompound(shapes);
    const cam = new R.ProjectionCamera([0, 0, 0], v.d, v.x);
    const res = R.makeProjectedEdges(shape, cam, withHidden);
    const P2 = (q) => ({ x: q.x, y: q.y });
    let span = 0;
    for (const e of res.visible) { const a = e.startPoint, b = e.endPoint; span = Math.max(span, Math.abs(a.x), Math.abs(a.y), Math.abs(b.x), Math.abs(b.y)); }
    const tol = Math.max(1e-7, span * 1e-6);
    const conv = (e) => {
      const a = P2(e.startPoint), b = P2(e.endPoint), t = e.geomType;
      if (t === 'LINE') return G.dist(a, b) > tol ? { type: 'line', x1: a.x, y1: a.y, x2: b.x, y2: b.y } : null;
      const m = P2(e.pointAt(0.5));
      if (t === 'CIRCLE') {
        const closed = G.dist(a, b) < tol;
        const c = closed ? G.circum(a, P2(e.pointAt(0.25)), m) : G.circum(a, m, b);
        if (c) {
          const r = c.r != null ? c.r : G.dist(c.c || c, a), cc = c.c || c;
          if (closed) return { type: 'circle', cx: cc.x, cy: cc.y, r };
          let a1 = Math.atan2(a.y - cc.y, a.x - cc.x), a2 = Math.atan2(b.y - cc.y, b.x - cc.x);
          const am = Math.atan2(m.y - cc.y, m.x - cc.x);
          if (!G.angInArc(G.normAng(am), G.normAng(a1), G.normAng(a2))) [a1, a2] = [a2, a1];
          return { type: 'arc', cx: cc.x, cy: cc.y, r, a1: G.normAng(a1), a2: G.normAng(a2) };
        }
      }
      let L = 0; try { L = e.length; } catch (x) { L = G.dist(a, m) + G.dist(m, b); }
      const n = Math.max(8, Math.min(128, Math.ceil(L / Math.max(tol * 1e3, span / 200))));
      const pts = [];
      for (let k = 0; k <= n; k++) { const q = P2(e.pointAt(k / n)); if (!pts.length || G.dist(q, pts[pts.length - 1]) > tol) pts.push(q); }
      if (pts.length < 2) return null;
      const closed = G.dist(pts[0], pts[pts.length - 1]) < tol;
      if (closed) pts.pop();
      return { type: 'pline', pts, closed: closed && pts.length > 2 };
    };
    const visible = res.visible.map(conv).filter(Boolean);
    // segments of the visible edges, to drop hidden edges that lie on top of visible ones (back faces seen edge-on)
    const vsegs = [];
    for (const e of visible) for (const pr of Ent.prims(e)) for (const pl of Ent.tessAll(pr)) for (let k = 0; k < pl.length - 1; k++) vsegs.push([pl[k], pl[k + 1]]);
    const onVisible = (q) => vsegs.some(([a, b]) => G.distPtSeg(q, a, b) < tol * 10);
    const hidden = [];
    for (const e of res.hidden) {
      const o = conv(e); if (!o) continue;
      const probe = [0.1, 0.5, 0.9].map((t) => P2(e.pointAt(t)));
      if (probe.every(onVisible)) continue;
      hidden.push(o);
    }
    return { visible, hidden };
  }
  function massProps(shape) {
    const p = new oc.GProp_GProps();
    oc.BRepGProp.VolumeProperties(shape.wrapped, p, false, false, false);
    const c = p.CentreOfMass(), out = { volume: p.Mass(), centroid: [c.X(), c.Y(), c.Z()], area: R.measureArea(shape) };
    c.delete(); p.delete();
    return out;
  }
  const isEmpty = (shape) => { try { return R.measureVolume(shape) < 1e-12; } catch (e) { return true; } };

  function toSTEP(items) { return R.exportSTEP(items.map((it) => ({ shape: it.shape, name: it.name, color: it.color }))); }
  async function fromSTEP(blob) {
    const s = await R.importSTEP(blob);
    const solids = [...(s.wrapped ? iterSolids(s) : [])];
    return solids.length ? solids : [s];
  }
  function* iterSolids(s) {
    const exp = new oc.TopExp_Explorer(s.wrapped, oc.TopAbs_ShapeEnum.TopAbs_SOLID, oc.TopAbs_ShapeEnum.TopAbs_SHAPE);
    for (; exp.More(); exp.Next()) yield R.cast(exp.Current());
    exp.delete();
  }

  /* run fn with exact geometry; null (caller falls back to the mesh kernel) when unavailable or failing */
  function attempt(label, fn) {
    if (!ok()) return null;
    try { return fn(R); } catch (e) {
      console.warn(`OpenCascade ${label} failed`, e);
      if (window.WebCAD) window.WebCAD.log(`Precise ${label} failed (${(e && e.message) || e}); used the mesh method instead.`, 'muted');
      return null;
    }
  }

  window.addEventListener('load', () => setTimeout(() => load().then((r) => { if (r && window.WebCAD) window.WebCAD.log('3D kernel (OpenCascade) ready: solids are exact.', 'muted'); }), 300));

  const compound = (list) => R.makeCompound(list);      // several bodies as one, without joining them
  return { ok, load, compound, attempt, shapeOf, hasBrep, sizeOf, toEnt, transformed, prim, faceOf, extrudeRegion, regionBoolean, sectionLoops, wireOf, extrude, extrudeDir, revolve, revolveAt, revolveRegion, splitBy, wireFrom, reversedWire, curveWire, polyWire, faceWires, pipe, pieces, loftFaces, boolean, fillet, chamfer, shell, halfSpaceCut, massProps, isEmpty, toSTEP, fromSTEP, projectView, VIEWS,
    edgeList, edgeNet, faceInfo, inside, besideEdge, filletEdges, chamferEdges, faceOutline, faceAt, planarFaceAt, faceExtrude, faceLoops, join, placed, distTo2, faceTable, faceAreas, facePrism, roundWall, wallBody, slopedOutline, slopedBody, meshOf, distTo, planeMat3, isValid: (sh) => check(sh), faceTaper, separate, clean, check, interfere, planarSurface, rectSurface, extrudeSurface, revolveSurface, loftSurface, offsetSurface, sewnShape, sculptSurfaces, filledSurface, networkSurface, sweepSurface, thicken, meshToSolid,
    splitShape, trimSurface, untrimSurface, extendSurface, filletSurface };
})();
window.Kernel = Kernel;
