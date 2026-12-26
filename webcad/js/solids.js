/* Cadora — 3D solids: the "solid" and "helix" entities and the AutoCAD 3D modeling commands.
 * BOX WEDGE CYLINDER CONE SPHERE TORUS PYRAMID  EXTRUDE REVOLVE SWEEP HELIX
 * UNION SUBTRACT INTERSECT SLICE  3DMOVE 3DROTATE MIRROR3D  MASSPROP STLOUT FLATSHOT
 * -VIEW / VSCURRENT / 3DORBIT / PLAN / PERSPECTIVE (with View3D).
 * A solid stores its mesh (local coordinates) and an optional 4x4 matrix `m`, so MOVE / ROTATE / SCALE / MIRROR /
 * COPY / ARRAY work on solids like on any other object. Booleans run in Rust on the desktop (mesh_boolean). */
'use strict';

const Solid3D = (() => {
  const P = (x, y) => ({ x, y });
  const W = () => window.WebCAD;
  const isPt = (r) => r && typeof r.x === 'number';
  const opt = (r) => (r && r.option) || null;
  const req = (type, prompt, o = {}) => ({ type, prompt, ...o });
  const I4 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  const SEG = () => (W() && W().S.facetres) || 64;

  /* ---------------- matrices (4x4 column-major) ---------------- */
  function mmul(A, B) { const o = new Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += A[k * 4 + r] * B[c * 4 + k]; o[c * 4 + r] = s; } return o; }
  const fromAffine2D = (m) => { const zs = Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])); return [m[0], m[1], 0, 0, m[2], m[3], 0, 0, 0, 0, zs, 0, m[4], m[5], 0, 1]; };
  const translate = (x, y, z) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
  function rotateAxis(p, axis, ang) {   // about the line through p with unit direction axis
    const [x, y, z] = axis, c = Math.cos(ang), s = Math.sin(ang), t = 1 - c;
    const R = [t * x * x + c, t * x * y + s * z, t * x * z - s * y, 0, t * x * y - s * z, t * y * y + c, t * y * z + s * x, 0, t * x * z + s * y, t * y * z - s * x, t * z * z + c, 0, 0, 0, 0, 1];
    return mmul(translate(p[0], p[1], p[2]), mmul(R, translate(-p[0], -p[1], -p[2])));
  }
  function mirrorPlane(p, n) {   // reflection in the plane through p with unit normal n
    const [a, b, c] = n, d = -(a * p[0] + b * p[1] + c * p[2]);
    return [1 - 2 * a * a, -2 * a * b, -2 * a * c, 0, -2 * a * b, 1 - 2 * b * b, -2 * b * c, 0, -2 * a * c, -2 * b * c, 1 - 2 * c * c, 0, -2 * a * d, -2 * b * d, -2 * c * d, 1];
  }
  const applyAffine = (m, m2d) => mmul(fromAffine2D(m2d), m || I4);
  const isIdentity = (m) => !m || m.every((x, i) => Math.abs(x - I4[i]) < 1e-12);

  /* ---------------- entity helpers ---------------- */
  const q6 = (x) => Math.round(x * 1e6) / 1e6;
  function solidEnt(mesh, kind, extra = {}) { return { type: 'solid', kind, mesh: { v: Array.from(mesh.v, q6), t: Array.from(mesh.t) }, ...extra }; }
  /* exact solid from the OpenCascade kernel, or null so the caller uses the mesh version */
  const exact = (kind, mk, extra) => (window.Kernel ? Kernel.attempt(kind.toLowerCase(), () => Kernel.toEnt(mk(), kind, extra)) : null);
  /* parametric history: the recipe of a new exact solid (see features.js) */
  const feat = (ent, node) => (ent && window.Features ? Features.stamp(ent, node) : ent);
  const exactAll = (es) => window.Kernel && Kernel.ok() && es.every((e) => Kernel.hasBrep(e));
  /* model edges as segments [x1,y1,z1,x2,y2,z2,...] in world coordinates */
  const ecache = new WeakMap();
  function edgeSegs(e) {
    let c = ecache.get(e);
    if (c) return c;
    if (e.edges && e.edges.length) {
      const M = e.m || I4, s = e.edges;
      c = new Float64Array(s.length);
      for (let i = 0; i < s.length; i += 3) {
        const x = s[i], y = s[i + 1], z = s[i + 2];
        c[i] = M[0] * x + M[4] * y + M[8] * z + M[12]; c[i + 1] = M[1] * x + M[5] * y + M[9] * z + M[13]; c[i + 2] = M[2] * x + M[6] * y + M[10] * z + M[14];
      }
    } else {
      const m = world(e), fe = CSG3.edges(m, 25, null);
      c = new Float64Array(fe.length * 3);
      for (let i = 0; i < fe.length; i++) { c[3 * i] = m.v[3 * fe[i]]; c[3 * i + 1] = m.v[3 * fe[i] + 1]; c[3 * i + 2] = m.v[3 * fe[i] + 2]; }
    }
    ecache.set(e, c);
    return c;
  }
  const wcache = new WeakMap();
  function world(e) {
    let c = wcache.get(e);
    if (c) return c;
    c = isIdentity(e.m) ? e.mesh : CSG3.transform(e.mesh, e.m);
    wcache.set(e, c);
    return c;
  }
  const pcache = new WeakMap();
  function prims2D(e) {
    let c = pcache.get(e);
    if (c) return c;
    const out = [];
    if (e.edges && e.edges.length) {
      const s = edgeSegs(e);
      for (let i = 0; i < s.length; i += 6) {
        const pa = P(s[i], s[i + 1]), pb = P(s[i + 3], s[i + 4]);
        if (Math.abs(pa.x - pb.x) + Math.abs(pa.y - pb.y) < 1e-9) continue;
        out.push({ k: 'seg', a: pa, b: pb });
      }
    }
    const m = world(e), ed = CSG3.edges(m, 25, [0, 0, 1]);   // sharp edges and the silhouette in the plan view
    for (let i = 0; i < ed.length; i += 2) {
      const a = ed[i], b = ed[i + 1];
      const pa = P(m.v[3 * a], m.v[3 * a + 1]), pb = P(m.v[3 * b], m.v[3 * b + 1]);
      if (Math.abs(pa.x - pb.x) + Math.abs(pa.y - pb.y) < 1e-9) continue;     // edge seen end-on
      out.push({ k: 'seg', a: pa, b: pb });
    }
    if (!out.length && m.v.length) out.push({ k: 'seg', a: P(m.v[0], m.v[1]), b: P(m.v[0], m.v[1]) });
    pcache.set(e, out);
    return out;
  }
  function snaps2D(e) {
    const out = [], seen = new Set();
    for (const pr of prims2D(e)) for (const p of [pr.a, pr.b]) { const k = Math.round(p.x * 1e4) + ',' + Math.round(p.y * 1e4); if (!seen.has(k) && out.length < 600) { seen.add(k); out.push({ x: p.x, y: p.y, k: 'end' }); } }
    for (const c of centers(e)) out.push({ x: c[0], y: c[1], k: 'cen' });
    return out;
  }
  function centers(e) {
    if (!e.cen) return [];
    const M = e.m || I4;
    return e.cen.map(([x, y, z]) => [M[0] * x + M[4] * y + M[8] * z + M[12], M[1] * x + M[5] * y + M[9] * z + M[13], M[2] * x + M[6] * y + M[10] * z + M[14]]);
  }
  /* helix entity */
  function helixPath(e) {
    const n = Math.max(16, Math.ceil(e.turns * 48)), out = [], s = e.ccw === false ? -1 : 1;
    for (let i = 0; i <= n; i++) { const t = i / n, a = (e.a0 || 0) + s * t * e.turns * 2 * Math.PI, r = e.r1 + (e.r2 - e.r1) * t; out.push([e.cx + r * Math.cos(a), e.cy + r * Math.sin(a), (e.z || 0) + e.h * t]); }
    return out;
  }
  function helixPrims(e) { const p = helixPath(e), out = []; for (let i = 0; i < p.length - 1; i++) out.push({ k: 'seg', a: P(p[i][0], p[i][1]), b: P(p[i + 1][0], p[i + 1][1]) }); return out; }
  function helixTransform(e, m2d) {
    const t = JSON.parse(JSON.stringify(e)), s = Math.sqrt(Math.abs(G.mDet(m2d))), c = G.ap(m2d, P(e.cx, e.cy));
    const v = G.av(m2d, P(Math.cos(e.a0 || 0), Math.sin(e.a0 || 0)));
    Object.assign(t, { cx: c.x, cy: c.y, r1: e.r1 * s, r2: e.r2 * s, h: e.h * s, a0: Math.atan2(v.y, v.x), z: (e.z || 0) * s });
    if (G.mDet(m2d) < 0) t.ccw = e.ccw === false;
    return t;
  }

  /* ---------------- profiles from 2D objects ---------------- */
  function loopOf(e, seg = SEG()) {
    const pts = [];
    const arcPts = (c, r, a1, sweep, n) => { for (let i = 0; i < n; i++) { const a = a1 + sweep * i / n; pts.push([c.x + r * Math.cos(a), c.y + r * Math.sin(a)]); } };
    switch (e.type) {
      case 'circle': arcPts(P(e.cx, e.cy), e.r, 0, 2 * Math.PI, seg); return pts;
      case 'ellipse': { if (e.a1 != null && Math.abs(G.arcSpan(e.a1, e.a2) - 2 * Math.PI) > 1e-6) return null; for (const p of Ent.ellipsePts(e, seg)) pts.push([p.x, p.y]); if (pts.length > 2 && Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]) < 1e-9) pts.pop(); return pts; }
      case 'pline': {
        if (!e.closed && G.dist(e.pts[0], e.pts[e.pts.length - 1]) > 1e-6) return null;
        for (const pr of Ent.prims(e)) {
          if (pr.k === 'seg') pts.push([pr.a.x, pr.a.y]);
          else if (pr.k === 'arc') { const s = G.arcSpan(pr.a1, pr.a2); const n = Math.max(4, Math.ceil(s / (2 * Math.PI) * seg)); const ccwArc = true; arcPts(pr.c, pr.r, pr.a1, s, n); void ccwArc; }
        }
        // bulge arcs may run clockwise: re-derive from the polyline order
        return dedupe(orderPline(e, seg));
      }
      case 'spline': { if (!e.closed) return null; for (const p of Ent.splinePts(e)) pts.push([p.x, p.y]); return dedupe(pts); }
      case 'region': return dedupe(e.loops[0].map((p) => [p.x, p.y]));
      default: return null;
    }
  }
  function orderPline(e, seg) {
    const out = [], p = e.pts, bl = e.bulges || [], n = p.length, cnt = e.closed ? n : n - 1;
    let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
    for (const q of p) { x1 = Math.min(x1, q.x); y1 = Math.min(y1, q.y); x2 = Math.max(x2, q.x); y2 = Math.max(y2, q.y); }
    const tol = Math.max(1e-9, Math.hypot(x2 - x1, y2 - y1) * 2e-4);   // chord deviation allowed: tiny arcs get few segments
    for (let i = 0; i < cnt; i++) {
      const a = p[i], b = p[(i + 1) % n], bu = bl[i] || 0;
      out.push([a.x, a.y]);
      if (Math.abs(bu) > 1e-12) {
        const arc = Ent.bulgeArc(a, b, bu), sweep = 4 * Math.atan(bu);
        const dA = arc.r > tol ? 2 * Math.acos(Math.max(-1, 1 - tol / arc.r)) : Math.PI;
        const steps = Math.max(2, Math.min(Math.max(4, Math.ceil(Math.abs(sweep) / (2 * Math.PI) * seg)), Math.ceil(Math.abs(sweep) / dA)));
        const a0 = Math.atan2(a.y - arc.c.y, a.x - arc.c.x);
        for (let k = 1; k < steps; k++) { const t = a0 + sweep * k / steps; out.push([arc.c.x + arc.r * Math.cos(t), arc.c.y + arc.r * Math.sin(t)]); }
      }
    }
    return out;
  }
  function dedupe(pts) { const o = []; for (const p of pts) if (!o.length || Math.hypot(p[0] - o[o.length - 1][0], p[1] - o[o.length - 1][1]) > 1e-9) o.push(p); if (o.length > 2 && Math.hypot(o[0][0] - o[o.length - 1][0], o[0][1] - o[o.length - 1][1]) < 1e-9) o.pop(); return o; }
  /* path (3D points) from a 2D object, 3D polyline, or helix */
  function pathOf(e, seg = SEG()) {
    const mapPt = (pt) => {
      if (Ent.hasPlane && Ent.hasPlane(e)) {
        const w = Ent.planeTo3D(e.plane, pt);
        return [w.x, w.y, w.z || 0];
      }
      return [pt.x, pt.y, pt.z || 0];
    };
    if (e.type === 'helix') return { pts: helixPath(e), closed: false };
    if (e.type === 'poly3d') return e.pts && e.pts.length >= 2 ? { pts: e.pts.map((p) => [p.x, p.y, p.z || 0]), closed: !!e.closed } : null;
    if (e.type === 'line') return { pts: [mapPt({ x: e.x1, y: e.y1 }), mapPt({ x: e.x2, y: e.y2 })], closed: false };
    if (e.type === 'circle') { const l = loopOf(e, seg); return { pts: l.map(([x, y]) => mapPt({ x, y })), closed: true }; }
    if (e.type === 'arc') { const s = G.arcSpan(e.a1, e.a2), n = Math.max(8, Math.ceil(s / (2 * Math.PI) * seg)); return { pts: Array.from({ length: n + 1 }, (_, i) => { const a = e.a1 + s * i / n; return mapPt({ x: e.cx + e.r * Math.cos(a), y: e.cy + e.r * Math.sin(a) }); }), closed: false }; }
    if (e.type === 'pline') { const pts = orderPline(e, seg).map(([x, y]) => mapPt({ x, y })); if (!e.closed) { const l = e.pts[e.pts.length - 1]; pts.push(mapPt({ x: l.x, y: l.y })); } return { pts: densify(pts, e.closed), closed: !!e.closed }; }
    if (e.type === 'spline') { const pts = Ent.splinePts(e).map((p) => mapPt(p)); return { pts, closed: !!e.closed }; }
    if (e.type === 'ellipse') { const pts = Ent.ellipsePts(e, seg).map((p) => mapPt(p)); return { pts, closed: true }; }
    return null;
  }
  /* add points near sharp corners so sweeps turn cleanly */
  function densify(pts, closed) {
    const out = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      out.push(a);
      if (!closed && i === pts.length - 1) break;
      const L = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
      const n = Math.min(40, Math.max(1, Math.round(L / Math.max(1e-6, L / 3))));
      for (let k = 1; k < n; k++) out.push(CSG3.vec.lerp(a, b, k / n));
    }
    return out;
  }

  /* ---------------- booleans (Rust on desktop, JS otherwise) ---------------- */
  const desktop = () => !!(window.__TAURI__ && window.WebCADDesktop);
  async function boolean(op, a, b) {
    if (desktop()) {
      try {
        const r = await window.__TAURI__.core.invoke('mesh_boolean', { op, a: { v: a.v, t: a.t }, b: { v: b.v, t: b.t } });
        const polys = []; let k = 0;
        for (const n of r.n) { const v = []; for (let i = 0; i < n; i++) { v.push([r.v[3 * (k + i)], r.v[3 * (k + i) + 1], r.v[3 * (k + i) + 2]]); } polys.push({ v }); k += n; }
        return CSG3.fromPolys(polys);
      } catch (e) {
        if (String((e && e.message) || e).startsWith('Licence required:')) throw e;
        console.warn('Rust boolean failed, using JS', e);
      }
    }
    return CSG3.boolean(op, a, b);
  }
  const unionAll = async (meshes) => { let m = meshes[0]; for (let i = 1; i < meshes.length; i++) m = await boolean('union', m, meshes[i]); return m; };
  const isSolidEnt = (e) => !!(e && e.type === 'solid' && !e.surface && !e.isMesh);
  function solidsOf(api, ids) { return ids.map((id) => api.get(id)).filter((e) => isSolidEnt(api.get(e.id) || e)); }
  function runAsync(label, fn) {
    const w = W();
    const originTab = w.tabId;
    w.log(`${label}…`, 'muted');
    document.body.style.cursor = 'progress';
    setTimeout(async () => {
      try {
        const t0 = performance.now();
        const res = await fn();
        if (res) {
          if (w.tabId !== originTab) {
            w.log(`${label} finished after switching tabs; result discarded to protect the active drawing.`, 'muted');
          } else {
            w.recordChange(() => res(w.api));
          }
        }
        w.log(`${label} done (${Math.round(performance.now() - t0)} ms).`, 'muted');
      } catch (e) { w.log(`${label} failed: ${e.message || e}`, 'err'); }
      document.body.style.cursor = '';
      w.refreshAll && w.refreshAll();
    }, 10);
  }
  const keepProps = (src, keepSketch = false) => {
    const o = {};
    for (const k of ['layer', 'color', 'lt', 'lw', 'material', 'trueColor', 'name']) if (src && src[k] != null) o[k] = src[k];
    if (keepSketch && src && src.srcSketch) o.srcSketch = src.srcSketch;
    return o;
  };

  /* ---------------- modeling commands ---------------- */
  /* a feature made from a sketch remembers which sketch and which profile group, so editing the sketch can rebuild it */
  const sketchLink = (e) => (window.FeatureMgr && FeatureMgr.linkInfo ? FeatureMgr.linkInfo(e) : {});
  const lastH = () => (W().S.lastHeight != null ? W().S.lastHeight : 10);
  const activeWorkPlane = () => {
    if (!window.View3D || !View3D.active || !View3D.active() || !View3D.workingPlane) return null;
    const wp = View3D.workingPlane();
    if (!wp) return null;
    const n = planeNormal3(wp);
    return (Math.abs(n[2] - 1) < 1e-6 && Math.hypot(wp.o.x, wp.o.y, wp.o.z || 0) < 1e-9 && wp.x.x > 0.999) ? null : wp;
  };
  const toLocalWP = (p, wp) => (wp && Ent.planeFrom3D ? Ent.planeFrom3D(wp, p) : P(p.x, p.y));
  const wpDepth = (p, wp) => {
    if (!wp) return p.z || 0;
    const n = planeNormal3(wp);
    return (p.x - wp.o.x) * n[0] + (p.y - wp.o.y) * n[1] + ((p.z || 0) - (wp.o.z || 0)) * n[2];
  };
  const fromLocalWP = (lp, zOff, wp) => {
    if (!wp) return { x: lp.x, y: lp.y, z: zOff || 0 };
    const p = Ent.planeTo3D ? Ent.planeTo3D(wp, lp) : { x: lp.x, y: lp.y, z: 0 };
    if (!zOff) return p;
    const n = planeNormal3(wp);
    return { x: p.x + n[0] * zOff, y: p.y + n[1] * zOff, z: (p.z || 0) + n[2] * zOff };
  };
  const placeOnWP = (ent, wp) => {
    if (!ent || !wp) return ent;
    return { ...ent, m: mmul(planeMat(wp), ent.m || I4) };
  };
  /* the whole face of a solid under the pointer in the 3D view, as PRESSPULL describes an area */
  function facePicker(api) {
    if (!in3D() || !window.PressPull || !window.Kernel || !Kernel.ok()) return null;
    const find = PressPull.finder(api); let key = '', face = null;
    const under = () => { const h = View3D.faceUnder(); if (!h) { key = ''; return (face = null); } const k = [h.id, ...h.point].join(); if (k !== key) { key = k; try { face = find.wholeFace(h); } catch (e) { face = null; } } return face; };
    return { under, facesOf: (e) => find.facesOf(e), lit: (a, color = PressPull.HOVER) => PressPull.show(a, color) };
  }
  /* First point of a solid. Clicked on a flat face of another solid, that face becomes the working plane (Dynamic UCS; DYNAMICUCS turns it off):
     the base lies on the face and the height goes straight out of it. The face lights up before the click. Returns { p, wp }. */
  function* basePoint(api, prompt, o = {}) {
    let wp = activeWorkPlane(); const faces = W().S.dynamicUcs === false ? null : facePicker(api), flat = () => { const a = faces && faces.under(); return a && a.pl ? a : null; };
    if (faces) api.preview = () => { const a = flat(); return a ? faces.lit(a) : []; };
    const p = yield req('point', prompt, o); api.preview = null;
    const a = isPt(p) && p.clicked ? flat() : null;
    if (a) {
      const pl = JSON.parse(JSON.stringify(a.pl)), d = (p.x - pl.o.x) * a.n[0] + (p.y - pl.o.y) * a.n[1] + ((p.z || 0) - pl.o.z) * a.n[2];
      if (Math.abs(d) < 1e-3) {
        const up = a.n[2] > 1 - 1e-9, cmd = W()._int.cmd();      // on a face that looks straight up the usual axes stay
        const plane = up ? { o: { x: 0, y: 0, z: p.z || 0 }, x: { x: 1, y: 0, z: 0 }, y: { x: 0, y: 1, z: 0 } } : pl;
        wp = up ? null : pl; if (cmd) { cmd.plane = plane; if (!up) cmd.facePlane = plane; }      // the pointer now moves on the face
      }
    }
    return { p, wp };
  }
  function* heightPrompt(api, base, mkPreview, label = 'Specify height', wp = null) {
    const zDir = wp ? planeNormal3(wp) : true;
    api.preview = (c) => { const h = c.h != null ? c.h : G.dist(base, c); return mkPreview(h || 1e-6); };
    const h = yield req('distance', `${label} <${Ent.fmt(lastH())}>`, { base, zDir, default: lastH() });
    if (typeof h !== 'number' || Math.abs(h) < 1e-9) return null;
    W().S.lastHeight = h;
    return h;
  }
  function* BOX(api) {
    let { p: p1, wp } = yield* basePoint(api, 'Specify first corner or [Center]', { options: ['Center'] });
    let center = null;
    if (opt(p1) === 'Center') { ({ p: center, wp } = yield* basePoint(api, 'Specify center')); if (!isPt(center)) return; p1 = center; }
    if (!isPt(p1)) return;
    const l1 = toLocalWP(p1, wp), lc = center ? l1 : null;
    const z0 = wpDepth(p1, wp);
    const rectOf = (c) => {
      const l2 = toLocalWP(c, wp);
      return lc ? [P(2 * lc.x - l2.x, 2 * lc.y - l2.y), l2] : [l1, l2];
    };
    api.preview = (c) => { const [a, b] = rectOf(c); const poly = { type: 'pline', closed: true, pts: [a, P(b.x, a.y), b, P(a.x, b.y)] }; if (wp) poly.plane = wp; return [poly]; };
    let p2 = yield req('point', 'Specify other corner or [Cube/Length]', { base: p1, options: ['Cube', 'Length'] });
    let a, b, h;
    if (opt(p2) === 'Cube' || opt(p2) === 'Length') {
      api.preview = (c) => { const l2 = toLocalWP(c, wp), L = Math.max(1e-6, Math.hypot(l2.x - l1.x, l2.y - l1.y)); const aa = lc ? P(lc.x - L / 2, lc.y - L / 2) : l1; return [placeOnWP(solidEnt(CSG3.box(aa.x, aa.y, z0, aa.x + L, aa.y + L, z0 + (opt(p2) === 'Cube' ? L : Math.max(1, lastH()))), 'Box'), wp)]; };
      const L = yield req('distance', 'Specify length', { base: p1 }); if (typeof L !== 'number') return;
      let Wd = L;
      if (opt(p2) === 'Length') {
        api.preview = (c) => { const l2 = toLocalWP(c, wp), ww = Math.max(1e-6, Math.hypot(l2.x - l1.x, l2.y - l1.y)); const aa = lc ? P(lc.x - L / 2, lc.y - ww / 2) : l1; return [placeOnWP(solidEnt(CSG3.box(aa.x, aa.y, z0, aa.x + L, aa.y + ww, z0 + Math.max(1, lastH())), 'Box'), wp)]; };
        Wd = yield req('distance', 'Specify width', { base: p1 }); if (typeof Wd !== 'number') return;
      }
      a = lc ? P(lc.x - L / 2, lc.y - Wd / 2) : l1; b = P(a.x + L, a.y + Wd);
      if (opt(p2) === 'Cube') h = L;
    } else { if (!isPt(p2)) return; [a, b] = rectOf(p2); }
    if (Math.abs(a.x - b.x) < 1e-9 || Math.abs(a.y - b.y) < 1e-9) { api.log('The box needs a length and a width.'); return; }
    const base3 = fromLocalWP(b, z0, wp);
    const mk = (hh) => placeOnWP(solidEnt(CSG3.box(a.x, a.y, z0, b.x, b.y, z0 + hh), 'Box'), wp);
    if (h == null) { h = yield* heightPrompt(api, base3, (hh) => [mk(hh)], 'Specify height', wp); if (h == null) return; }
    const ex = exact('Box', () => Kernel.prim.box(a.x, a.y, z0, b.x, b.y, z0 + h));
    const out = placeOnWP(wp ? ex : feat(ex, { op: 'box', x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), z: Math.min(z0, z0 + h), L: Math.abs(b.x - a.x), W: Math.abs(b.y - a.y), H: Math.abs(h) }), wp);
    api.add(out || mk(h));
    api.log(`Box ${Ent.fmt(Math.abs(b.x - a.x))} × ${Ent.fmt(Math.abs(b.y - a.y))} × ${Ent.fmt(Math.abs(h))} created.`);
  }
  function* WEDGE(api) {
    const { p: p1, wp } = yield* basePoint(api, 'Specify first corner'); if (!isPt(p1)) return;
    const l1 = toLocalWP(p1, wp), z0 = wpDepth(p1, wp);
    api.preview = (c) => { const lc = toLocalWP(c, wp); const poly = { type: 'pline', closed: true, pts: [l1, P(lc.x, l1.y), lc, P(l1.x, lc.y)] }; if (wp) poly.plane = wp; return [poly]; };
    const p2 = yield req('point', 'Specify other corner', { base: p1 }); if (!isPt(p2)) return;
    const l2 = toLocalWP(p2, wp);
    if (Math.abs(l2.x - l1.x) < 1e-9 || Math.abs(l2.y - l1.y) < 1e-9) { api.log('The wedge needs a length and a width.'); return; }
    const y0 = Math.min(l1.y, l2.y), y1 = Math.max(l1.y, l2.y), xMin = Math.min(l1.x, l2.x), xMax = Math.max(l1.x, l2.x);
    const flipX = l2.x < l1.x;
    const mk = (hh) => {
      const bz = hh >= 0 ? z0 : z0 + hh, ah = Math.abs(hh);
      let m = !flipX ? CSG3.wedge(xMin, y0, bz, xMax, y1, ah) : CSG3.transform(CSG3.wedge(-l1.x, y0, bz, -l2.x, y1, ah), mirrorPlane([0, 0, 0], [1, 0, 0]));
      return placeOnWP(solidEnt(m, 'Wedge'), wp);
    };
    const h = yield* heightPrompt(api, fromLocalWP(l2, z0, wp), (hh) => [mk(hh)], 'Specify height', wp); if (h == null) return;
    const bz = h >= 0 ? z0 : z0 + h, ah = Math.abs(h);
    const ex = exact('Wedge', () => {
      let s = Kernel.prim.wedge(xMin, y0, bz, xMax, y1, ah);
      if (flipX) {
        const cx = (xMin + xMax) / 2;
        s = Kernel.transformed(s, [-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 2 * cx, 0, 0, 1]);
      }
      return s;
    });
    const out = placeOnWP(!flipX && !wp ? feat(ex, { op: 'wedge', x: xMin, y: y0, z: bz, L: xMax - xMin, W: y1 - y0, H: ah }) : ex, wp);
    api.add(out || mk(h));
  }
  function* radiusPrompt(api, c, label = 'Specify base radius or [Diameter]', def, wp = null) {
    const lc = toLocalWP(c, wp);
    const mkC = (rad) => { const ci = { type: 'circle', cx: lc.x, cy: lc.y, r: Math.max(1e-6, rad) }; if (wp) ci.plane = wp; return [ci]; };
    api.preview = (q) => mkC(G.dist(lc, toLocalWP(q, wp)));
    let r = yield req('distance', `${label}${def ? ` <${Ent.fmt(def)}>` : ''}`, { base: c, options: ['Diameter'], default: def });
    if (opt(r) === 'Diameter') { api.preview = (q) => mkC(G.dist(lc, toLocalWP(q, wp)) / 2); const d = yield req('distance', 'Specify diameter', { base: c }); r = typeof d === 'number' ? d / 2 : null; }
    return typeof r === 'number' && r > 0 ? r : null;
  }
  function* CYLINDER(api) {
    const { p: c, wp } = yield* basePoint(api, 'Specify center point of base'); if (!isPt(c)) return;
    const lc = toLocalWP(c, wp), z0 = wpDepth(c, wp);
    const r = yield* radiusPrompt(api, c, 'Specify base radius or [Diameter]', W().S.lastRadius, wp); if (!r) return; W().S.lastRadius = r;
    const mk = (h) => { const z = Math.min(z0, z0 + h); return placeOnWP(solidEnt(CSG3.cylinder(lc.x, lc.y, z, r, Math.abs(h), SEG()), 'Cylinder', { cen: [[lc.x, lc.y, z0], [lc.x, lc.y, z0 + h]] }), wp); };
    const h = yield* heightPrompt(api, c, (hh) => [mk(hh)], 'Specify height', wp); if (h == null) return;
    const ex = exact('Cylinder', () => Kernel.prim.cylinder(lc.x, lc.y, Math.min(z0, z0 + h), r, Math.abs(h)), { cen: [[lc.x, lc.y, z0], [lc.x, lc.y, z0 + h]] });
    api.add(placeOnWP(wp ? ex : feat(ex, { op: 'cylinder', cx: lc.x, cy: lc.y, z: Math.min(z0, z0 + h), r, h: Math.abs(h) }), wp) || mk(h));
    api.log(`Cylinder Ø${Ent.fmt(2 * r)} × ${Ent.fmt(Math.abs(h))} created.`);
  }
  function* CONE(api) {
    const { p: c, wp } = yield* basePoint(api, 'Specify center point of base'); if (!isPt(c)) return;
    const lc = toLocalWP(c, wp), z0 = wpDepth(c, wp), zDir = wp ? planeNormal3(wp) : true;
    const r = yield* radiusPrompt(api, c, 'Specify base radius or [Diameter]', undefined, wp); if (!r) return;
    let rt = 0;
    const mk = (h) => placeOnWP(solidEnt(h >= 0 ? CSG3.frustum(lc.x, lc.y, z0, r, rt, h, SEG()) : CSG3.frustum(lc.x, lc.y, z0 + h, rt, r, -h, SEG()), 'Cone', { cen: [[lc.x, lc.y, z0]] }), wp);
    for (;;) {
      api.preview = (q) => { const h = q.h != null ? q.h : G.dist(c, q); return [mk(h || 1e-6)]; };
      const h = yield req('distance', `Specify height or [Top radius] <${Ent.fmt(lastH())}>`, { base: c, zDir, options: ['Top radius'], default: lastH() });
      if (opt(h) === 'Top radius') { const v = yield req('distance', 'Specify top radius <0>', { base: c, default: 0 }); if (typeof v === 'number' && v >= 0) rt = v; continue; }
      if (typeof h !== 'number' || Math.abs(h) < 1e-9) return;
      W().S.lastHeight = h;
      const ex = exact('Cone', () => (h >= 0 ? Kernel.prim.frustum(lc.x, lc.y, z0, r, rt, h) : Kernel.prim.frustum(lc.x, lc.y, z0 + h, rt, r, -h)), { cen: [[lc.x, lc.y, z0]] });
      api.add(placeOnWP(wp ? ex : feat(ex, h >= 0 ? { op: 'cone', cx: lc.x, cy: lc.y, z: z0, r1: r, r2: rt, h } : { op: 'cone', cx: lc.x, cy: lc.y, z: z0 + h, r1: rt, r2: r, h: -h }), wp) || mk(h));
      return;
    }
  }
  function* SPHERE(api) {
    const { p: c, wp } = yield* basePoint(api, 'Specify center point'); if (!isPt(c)) return;
    const r = yield* radiusPrompt(api, c, 'Specify radius or [Diameter]', undefined, wp); if (!r) return;
    api.add(feat(exact('Sphere', () => Kernel.prim.sphere(c.x, c.y, c.z || 0, r), { cen: [[c.x, c.y, c.z || 0]] }), { op: 'sphere', cx: c.x, cy: c.y, cz: c.z || 0, r })
      || solidEnt(CSG3.sphere(c.x, c.y, c.z || 0, r, SEG(), Math.max(12, SEG() / 2)), 'Sphere', { cen: [[c.x, c.y, c.z || 0]] }));
  }
  function* TORUS(api) {
    const { p: c, wp } = yield* basePoint(api, 'Specify center point'); if (!isPt(c)) return;
    const lc = toLocalWP(c, wp), z0 = wpDepth(c, wp);
    const R = yield* radiusPrompt(api, c, 'Specify radius or [Diameter]', undefined, wp); if (!R) return;
    const rim3 = fromLocalWP(P(lc.x + R, lc.y), z0, wp);
    api.preview = (q) => {
      const lq = toLocalWP(q, wp);
      const a = { type: 'circle', cx: lc.x, cy: lc.y, r: R }, b = { type: 'circle', cx: lc.x + R, cy: lc.y, r: Math.max(1e-6, G.dist(P(lc.x + R, lc.y), lq)) };
      if (wp) { a.plane = wp; b.plane = wp; }
      return [a, b];
    };
    const r = yield req('distance', 'Specify tube radius', { base: rim3 }); if (typeof r !== 'number' || r <= 0) return;
    if (r >= R) { api.log('Tube radius must be smaller than the torus radius.'); return; }
    const ex = exact('Torus', () => Kernel.prim.torus(lc.x, lc.y, z0, R, r), { cen: [[lc.x, lc.y, z0]] });
    api.add(placeOnWP(wp ? ex : feat(ex, { op: 'torus', cx: lc.x, cy: lc.y, cz: z0, R, r }), wp)
      || placeOnWP(solidEnt(CSG3.torus(lc.x, lc.y, z0, R, r, SEG(), Math.max(12, SEG() / 3)), 'Torus', { cen: [[lc.x, lc.y, z0]] }), wp));
  }
  function* PYRAMID(api) {
    let wp = null, sides = W().S.pyrSides || 4, inscribed = false;
    let c;
    for (;;) {
      ({ p: c, wp } = yield* basePoint(api, `Specify center point of base or [Sides] (${sides} sides)`, { options: ['Sides'] }));
      if (opt(c) === 'Sides') { const n = yield req('number', `Enter number of sides <${sides}>`, { default: sides }); if (typeof n === 'number' && n >= 3 && n <= 64) sides = W().S.pyrSides = Math.round(n); continue; }
      break;
    }
    if (!isPt(c)) return;
    const lc = toLocalWP(c, wp), z0 = wpDepth(c, wp), zDir = wp ? planeNormal3(wp) : true;
    let r;
    for (;;) {
      api.preview = (q) => {
        const lq = toLocalWP(q, wp), rr = G.dist(lc, lq);
        const poly = { type: 'pline', closed: true, pts: Array.from({ length: sides }, (_, i) => G.polar(lc, Math.PI / 2 + i * G.TAU / sides, inscribed ? rr : rr / Math.cos(Math.PI / sides))) };
        if (wp) poly.plane = wp;
        return [poly];
      };
      r = yield req('distance', `Specify base radius or [${inscribed ? 'Circumscribed' : 'Inscribed'}]`, { base: c, options: [inscribed ? 'Circumscribed' : 'Inscribed'] });
      if (opt(r)) { inscribed = !inscribed; continue; }
      break;
    }
    if (typeof r !== 'number' || r <= 0) return;
    const R = inscribed ? r : r / Math.cos(Math.PI / sides);
    let rt = 0;
    const mk = (h) => {
      const m = h >= 0 ? CSG3.pyramid(lc.x, lc.y, z0, R, sides, h, rt) : CSG3.flip(CSG3.pyramid(lc.x, lc.y, z0, R, sides, h, rt));
      return placeOnWP(solidEnt(m, 'Pyramid'), wp);
    };
    for (;;) {
      api.preview = (q) => [mk((q.h != null ? q.h : G.dist(c, q)) || 1e-6)];
      const h = yield req('distance', `Specify height or [Top radius] <${Ent.fmt(lastH())}>`, { base: c, zDir, options: ['Top radius'], default: lastH() });
      if (opt(h) === 'Top radius') { const v = yield req('distance', 'Specify top radius <0>', { base: c, default: 0 }); if (typeof v === 'number' && v >= 0) rt = v; continue; }
      if (typeof h !== 'number' || Math.abs(h) < 1e-9) return;
      if (W().S) W().S.lastHeight = h;
      const ex = exact('Pyramid', () => Kernel.prim.pyramid(lc.x, lc.y, z0, R, sides, h, rt));
      api.add(placeOnWP(wp ? ex : (h >= 0 ? feat(ex, { op: 'pyramid', cx: lc.x, cy: lc.y, z: z0, R, sides, h, rt }) : ex), wp) || mk(h));
      return;
    }
  }
  function profilesFrom(api, ids) {
    const out = [], bad = [];
    for (const id of ids) { const e = api.get(id); const l = e && loopOf(e); if (l && l.length >= 3) out.push({ id, e, loop: l }); else bad.push(e ? e.type : '?'); }
    if (bad.length) api.log(`${bad.length} object(s) skipped: only closed objects (circles, closed polylines, ellipses, closed splines) can be used as profiles.`);
    return out;
  }
  const planeNormal3 = (pl) => {
    if (!pl) return [0, 0, 1];
    const nx = pl.x.y * pl.y.z - pl.x.z * pl.y.y, ny = pl.x.z * pl.y.x - pl.x.x * pl.y.z, nz = pl.x.x * pl.y.y - pl.x.y * pl.y.x;
    const L = Math.hypot(nx, ny, nz) || 1;
    return [nx / L, ny / L, nz / L];
  };
  /* 4x4 (column-major) placing a solid built in sketch coordinates onto the sketch plane */
  const planeMat = (pl) => { const n = planeNormal3(pl); return [pl.x.x, pl.x.y, pl.x.z || 0, 0, pl.y.x, pl.y.y, pl.y.z || 0, 0, n[0], n[1], n[2], 0, pl.o.x, pl.o.y, pl.o.z || 0, 1]; };
  const meshOnPlane = (m, pl) => {
    if (!pl) return m;
    const [nx, ny, nz] = planeNormal3(pl);
    const nv = new Array(m.v.length);
    for (let i = 0; i < m.v.length; i += 3) {
      const u = m.v[i], v = m.v[i + 1], z = m.v[i + 2];
      nv[i] = pl.o.x + pl.x.x * u + pl.y.x * v + nx * z;
      nv[i + 1] = pl.o.y + pl.x.y * u + pl.y.y * v + ny * z;
      nv[i + 2] = (pl.o.z || 0) + (pl.x.z || 0) * u + (pl.y.z || 0) * v + nz * z;
    }
    return { v: nv, t: Array.from(m.t) };
  };
  function* EXTRUDE(api) {
    const profs = yield* profilesOrFaces(api); if (!profs.length) return;
    const e0 = profs[0].e, pl0 = Ent.hasPlane && Ent.hasPlane(e0) ? e0.plane : null;
    const b0 = Ent.bbox(e0), mid0 = P((b0.x1 + b0.x2) / 2, (b0.y1 + b0.y2) / 2);
    const base = profs[0].face ? profs[0].face.base : pl0 ? Ent.planeTo3D(pl0, mid0) : mid0;
    const zDir = pl0 ? planeNormal3(pl0) : true;
    let taper = 0;
    for (;;) {
      const mk = (h) => profs.flatMap((p) => (p.face && !taper ? PressPull.pullPreview([p.face], h) : solidEnt(meshOnPlane(CSG3.extrude(p.loop, h >= 0 ? 0 : h, Math.abs(h), taper), Ent.hasPlane && Ent.hasPlane(p.e) ? p.e.plane : null), 'Extrusion')));
      api.preview = (c) => mk((c.h != null ? c.h : G.dist(base, c)) || 1e-6);
      const h = yield req('distance', `Specify height of extrusion or [Direction/Path/Taper angle] <${Ent.fmt(lastH())}>`, { base, zDir, options: ['Direction', 'Path', 'Taper angle'], default: lastH() });
      if (opt(h) === 'Taper angle') { const a = yield req('number', `Specify angle of taper <${taper}>`, { default: taper }); if (typeof a === 'number' && Math.abs(a) < 89) taper = a; continue; }
      if (opt(h) === 'Path') { yield* sweepWith(api, profs); return; }
      if (opt(h) === 'Direction') {
        const p1 = yield req('point', 'Specify start point of direction'); if (!isPt(p1)) return;
        const p2 = yield req('point', 'Specify end point of direction', { base: p1 }); if (!isPt(p2)) return;
        const d = [p2.x - p1.x, p2.y - p1.y, (p2.z || 0) - (p1.z || 0)];
        if (Math.hypot(...d) < 1e-9) return;
        for (const p of profs) {
          const pl = Ent.hasPlane && Ent.hasPlane(p.e) ? p.e.plane : null;
          if (p.face) { const ex = exact('Extrusion', () => Kernel.extrudeDir(p.face.face.clone(), d)); if (ex) api.add(ex); continue; }
          if (pl) {
            const n = planeNormal3(pl);
            const dl = [d[0] * pl.x.x + d[1] * pl.x.y + d[2] * (pl.x.z || 0), d[0] * pl.y.x + d[1] * pl.y.y + d[2] * (pl.y.z || 0), d[0] * n[0] + d[1] * n[1] + d[2] * n[2]];
            api.add({ ...solidEnt(meshOnPlane(sweepStraight(p.loop.map(([x, y]) => [x, y]), dl), pl), 'Extrusion'), ...keepProps(p.e) });
          } else {
            const ex = exact('Extrusion', () => Kernel.extrudeDir(profileFace(p.e), d));
            api.add({ ...(ex || solidEnt(sweepStraight(p.loop.map(([x, y]) => [x, y]), d), 'Extrusion')), ...keepProps(p.e) });
          }
        }
        removeProfiles(api, profs); return;
      }
      if (typeof h !== 'number' || Math.abs(h) < 1e-9) return;
      W().S.lastHeight = h;
      const nested = nestProfiles(profs);
      for (const grp of nested) {
        const p = grp.outer;
        const pl = Ent.hasPlane && Ent.hasPlane(p.e) ? p.e.plane : null;
        if (p.face) {      // a face of a solid: a new solid grows out of it, the first one stays as it is
          let ent = taper ? null : exact('Extrusion', () => Kernel.facePrism(p.face.face, p.face.n, h));
          if (!ent) {
            let m = CSG3.extrude(p.loop, h >= 0 ? 0 : h, Math.abs(h), taper);
            for (const l of p.face.loops.slice(1)) m = CSG3.boolean('subtract', m, CSG3.extrude(l.map((q) => [q.x, q.y]), (h >= 0 ? 0 : h) - Math.abs(h) * 0.01, Math.abs(h) * 1.02, 0));
            ent = solidEnt(meshOnPlane(m, pl), 'Extrusion');
          }
          api.add(ent); continue;
        }
        if (grp.holes.length) {   // a sketch with closed shapes inside another one: the inner shapes are holes
          const hs = grp.holes;
          let hx = taper ? null : feat(exact('Extrusion', () => Kernel.extrudeRegion({ ent: p.e }, hs.map((q) => ({ ent: q.e })), h)), { op: 'extrude', prof: Features.profileCopy(p.e), holes: hs.map((q) => Features.profileCopy(q.e)), h, ...sketchLink(p.e) });
          if (hx && pl) hx = { ...hx, m: planeMat(pl) };
          if (!hx) {
            let m = CSG3.extrude(p.loop, h >= 0 ? 0 : h, Math.abs(h), taper);
            for (const q of hs) m = CSG3.boolean('subtract', m, CSG3.extrude(q.loop, (h >= 0 ? 0 : h) - Math.abs(h) * 0.01, Math.abs(h) * 1.02, taper));
            hx = solidEnt(meshOnPlane(m, pl), 'Extrusion');
          }
          api.add({ ...hx, ...keepProps(p.e) });
          continue;
        }
        const ex0 = taper ? null : feat(exact('Extrusion', () => (p.e.type === 'region' ? Kernel.extrudeRegion({ pts: p.e.loops[0] }, p.e.loops.slice(1).map((l) => ({ pts: l })), h) : Kernel.extrude(profileFace(p.e), h))),
          p.e.type === 'region' ? { op: 'extrude', loops: JSON.parse(JSON.stringify(p.e.loops)), h } : { op: 'extrude', prof: Features.profileCopy(p.e), h, ...sketchLink(p.e) });
        const ex = ex0 && pl ? { ...ex0, m: planeMat(pl) } : ex0;   // an exact solid built in sketch coordinates, placed on the sketch plane
        api.add({ ...(ex || solidEnt(meshOnPlane(CSG3.extrude(p.loop, h >= 0 ? 0 : h, Math.abs(h), taper), pl), 'Extrusion')), ...keepProps(p.e) });
      }
      removeProfiles(api, profs);
      api.log(`${profs.length} solid(s) extruded.`);
      return;
    }
  }
  /* what EXTRUDE and REVOLVE work on: closed drawn objects, and flat faces of solids taken with Ctrl + click.
     o.open: open curves are returned too (REVOLVE); o.surf: every curve counts as open, for surfaces */
  function* profilesOrFaces(api, o = { verb: 'extrude', done: 'extruded' }) {
    const faces = o.surf ? null : facePicker(api), picked = [];
    if (faces) {
      api.log('Ctrl + click takes a flat face of a solid (again: leaves it out).', 'muted');
      api.preview = () => { const out = picked.flatMap((a) => faces.lit(a, PressPull.CHOSEN)), a = View3D.ctrlHeld() ? faces.under() : null; if (a && a.pl && !picked.some((x) => x.id === a.id)) out.push(...faces.lit(a)); return out; };
    }
    const ctrlPick = faces && (() => {
      const a = faces.under(); if (!a) { api.log('No face there. Point at a face of a solid.'); return; }
      if (!a.pl) { api.log(`Only flat faces can be ${o.done}.`); return; }
      const i = picked.findIndex((x) => x.id === a.id); if (i >= 0) picked.splice(i, 1); else picked.push(a);
      api.log(`${picked.length} face(s) selected`);
    });
    const ids = (yield req('select', o.surf ? 'Select curves to revolve as surfaces' : `Select objects to ${o.verb}`, { ctrlPick })) || []; api.preview = null;
    const ok = ids.filter((id) => api.editable(id)); if (ok.length < ids.length) api.log(`${ids.length - ok.length} object(s) on locked layers were ignored.`);
    if (!ok.length && !picked.length) { api.log('Nothing selected.'); return []; }
    const isOpen = (e) => e.type === 'line' || e.type === 'arc' || (e.type === 'pline' && !e.closed && G.dist(e.pts[0], e.pts[e.pts.length - 1]) > 1e-9) || (e.type === 'spline' && !e.closed);
    if (o.open) {
      const curve = (id) => { const e = api.get(id); if (!(o.surf ? ['line', 'arc', 'circle', 'ellipse', 'pline', 'spline'].includes(e.type) : isOpen(e) && window.Kernel && Kernel.ok())) return null; const p = pathOf({ ...e, plane: undefined }); return p && { id, e, curve: true, loop: p.closed ? [...p.pts, p.pts[0]] : p.pts }; };
      const curves = ok.map(curve).filter(Boolean), rest = ok.filter((id) => !curves.some((c) => c.id === id));
      return [...curves, ...(rest.length ? profilesFrom(api, rest) : []), ...picked.map(faceProfile)];
    }
    if (!picked.length && Commands.extrudeOpen && ok.every((id) => isOpen(api.get(id)))) { yield* Commands.extrudeOpen(api, ok); return []; }      // open curves make surfaces
    return [...(ok.length ? profilesFrom(api, ok) : []), ...picked.map(faceProfile)];
  }
  const faceProfile = (a) => ({ id: null, face: a, e: { type: 'region', loops: a.loops, plane: a.pl }, loop: a.loops[0].map((q) => [q.x, q.y]) });
  /* closed shapes of one sketch that lie inside another become holes of it (the nearest outer one) */
  function nestProfiles(profs) {
    const sk = profs.every((p) => p.e.sk != null && p.e.sk === profs[0].e.sk && (!Ent.hasPlane || !Ent.hasPlane(p.e) === !Ent.hasPlane(profs[0].e)));
    if (!sk || profs.length < 2) return profs.map((p) => ({ outer: p, holes: [] }));
    const poly = profs.map((p) => p.loop.map(([x, y]) => ({ x, y })));
    const area = poly.map((q) => Math.abs(G.polyArea(q)));
    const inside = (i, j) => i !== j && area[j] > area[i] && G.pointInPoly(poly[i][0], poly[j]) && G.pointInPoly(poly[i][Math.floor(poly[i].length / 2)], poly[j]);
    const parents = profs.map((_, i) => profs.map((__, j) => j).filter((j) => inside(i, j)));
    const depth = parents.map((a) => a.length);
    const groups = new Map();
    profs.forEach((p, i) => { if (depth[i] % 2 === 0) groups.set(i, { outer: p, holes: [] }); });
    profs.forEach((p, i) => {
      if (depth[i] % 2 === 0) return;
      const par = parents[i].filter((j) => depth[j] === depth[i] - 1).sort((a, b) => area[a] - area[b])[0];
      if (par != null && groups.has(par)) groups.get(par).holes.push(p);
    });
    return [...groups.values()];
  }
  function sweepStraight(loop, d) {
    const r0 = loop.map(([x, y]) => [x, y, 0]), r1 = loop.map(([x, y]) => [x + d[0], y + d[1], d[2]]);
    return CSG3.loft([r0, r1], loop, false, false);
  }
  function profileFace(e) { const f = Kernel.faceOf(e); if (!f) throw new Error('the profile cannot be made into a face'); return f; }
  function removeProfiles(api, profs) { if ((W().S.delobj ?? 1) !== 0) for (const p of profs) if (p.id != null) api.remove(p.id); }
  /* ---------------- axes and planes in space, as REVOLVE, MIRROR3D and SLICE ask for them ---------------- */
  const vv = CSG3.vec, arr3 = (p) => [p.x, p.y, p.z || 0], obj3 = (a) => ({ x: a[0], y: a[1], z: a[2] }), GUIDE = 0x9fd0ff, PLANE = 0x34d1ff, PICKED = 0xff8c1a;
  /* polylines in space; the 2D view shows them from above */
  const lines3 = (polys, color = GUIDE, wide = 0) => (in3D() ? [{ type: 'hl3d', polys, color, dots: false, ...(wide ? { wide } : {}) }] : polys.map((l) => ({ type: 'pline', pts: l.map((q) => P(q[0], q[1])) })));
  /* the axes of the user coordinate system (the world when none is set) */
  function ucsAxes() {
    const u = W().doc.ucs; if (!u) return { o: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };
    if (u.pl) return { o: arr3(u.pl.o), x: arr3(u.pl.x), y: arr3(u.pl.y), z: planeNormal3(u.pl) };
    const c = Math.cos(u.ang || 0), s = Math.sin(u.ang || 0); return { o: [u.ox, u.oy, 0], x: [c, s, 0], y: [-s, c, 0], z: [0, 0, 1] };
  }
  /* middle and half diagonal of some objects */
  function boxOf(es) {
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity], add = (x, y, z) => { const q = [x, y, z]; for (let k = 0; k < 3; k++) { if (q[k] < lo[k]) lo[k] = q[k]; if (q[k] > hi[k]) hi[k] = q[k]; } };
    for (const e of es) {
      if (e.type === 'solid') { const v = world(e).v; for (let i = 0; i + 2 < v.length; i += 3) add(v[i], v[i + 1], v[i + 2]); continue; }
      const p = pathOf(e); if (p) p.pts.forEach((q) => add(q[0], q[1], q[2] || 0)); else { const b = Ent.bbox(e), z = Ent.hasPlane(e) ? e.plane.o.z || 0 : e.z || 0; add(b.x1, b.y1, z); add(b.x2, b.y2, z); }
    }
    return lo[0] > hi[0] ? { c: [0, 0, 0], r: 50 } : { c: lo.map((v, k) => (v + hi[k]) / 2), r: Math.max(1e-3, Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2) };
  }
  /* a plane, drawn as a sheet across the objects (from above: as a line) */
  function planeShow(p, n, box) {
    const c = vv.sub(box.c, vv.mul(n, vv.dot(vv.sub(box.c, p), n))), r = box.r * 1.15, u = Math.abs(n[2]) < 0.99 ? vv.norm(vv.cross([0, 0, 1], n)) : [1, 0, 0], v = vv.cross(n, u), at = (a, b) => vv.add(c, vv.add(vv.mul(u, a * r), vv.mul(v, b * r)));
    if (!in3D()) return Math.abs(n[2]) < 0.999 ? lines3([[at(-1, 0), at(1, 0)]]) : [];
    const q = [at(-1, -1), at(1, -1), at(1, 1), at(-1, 1)];
    return [{ type: 'tint3d', v: q.flat(), t: [0, 1, 2, 0, 2, 3], color: PLANE, opacity: 0.12 }, ...lines3([[...q, q[0]]], PLANE)];
  }
  /* where a plane cuts the surface of a solid */
  function cutLines(e, p, n) {
    const m = world(e), v = m.v, t = m.t, k = vv.dot(n, p), d = new Float64Array(v.length / 3), out = []; let far = 0;
    for (let i = 0; i < d.length; i++) { d[i] = v[3 * i] * n[0] + v[3 * i + 1] * n[1] + v[3 * i + 2] * n[2] - k; far = Math.max(far, Math.abs(d[i])); }
    const eps = far * 1e-9 + 1e-9, at = (i) => [v[3 * i], v[3 * i + 1], v[3 * i + 2]];
    for (let i = 0; i + 2 < t.length; i += 3) {
      const q = [t[i], t[i + 1], t[i + 2]], hit = [];
      for (let j = 0; j < 3; j++) { const a = q[j], b = q[(j + 1) % 3]; if (Math.abs(d[a]) <= eps) hit.push(at(a)); else if (Math.abs(d[b]) > eps && d[a] > 0 !== d[b] > 0) hit.push(vv.lerp(at(a), at(b), d[a] / (d[a] - d[b]))); }
      if (hit.length === 2) out.push(hit);
    }
    return out;
  }
  let lastPlane = null;      // MIRROR3D Last
  /* Asks for a plane. Returns { p, n } (a point and the unit normal), { tool } for a cutting surface, or null.
     o.show(p, n): what to display while the plane is being given; o.slice: the options and the short way (two points) of SLICE */
  function* askPlane(api, o) {
    const U = ucsAxes(), wp = activeWorkPlane(), up = W().doc.ucs ? U.z : wp ? planeNormal3(wp) : U.z;
    const words = [...(o.slice ? ['planar Object', 'Surface'] : ['Object', 'Last']), 'Zaxis', 'View', 'XY', 'YZ', 'ZX', '3points'], list = `[${words.join('/')}] <3points>`;
    const small = (n, ...by) => vv.len(n) < 1e-9 * by.reduce((k, v) => k * vv.len(v), 1) || vv.len(n) < 1e-12, show = (p, n) => (vv.len(n) < 1e-9 ? [] : o.show(p, vv.norm(n)));
    function* ask(prompt, see, more) { api.preview = see ? (c) => see(arr3(c)) : null; const r = yield req('point', prompt, more); api.preview = null; return isPt(r) ? arr3(r) : r; }
    for (;;) {
      const r = yield* ask(o.slice ? `Specify start point of the slicing plane or ${list}` : `Specify first point of the mirror plane (3 points) or ${list}`, null, { options: words, default: { option: '3points' } }), k = opt(r);
      if (r == null) return null;
      if (k === 'Object' || k === 'planar Object') { const a = yield* planeObject(api); if (a) return a; continue; }
      if (k === 'Surface') {
        const s = yield req('entity', 'Select the surface to cut with'), e = s && s.id ? api.get(s.id) : null;
        if (e && e.type === 'solid' && e.surface && window.Kernel && Kernel.ok() && Kernel.hasBrep(e)) return { tool: Kernel.shapeOf(e), id: s.id };
        if (e) api.log('That is not a surface.'); continue;
      }
      if (k === 'Last') { if (lastPlane) return lastPlane; api.log('No mirror plane has been used yet.'); continue; }
      if (k === 'Zaxis') {
        const a = yield* ask('Specify a point on the plane'); if (!Array.isArray(a)) return null;
        const b = yield* ask('Specify a point on the Z axis of the plane (straight out of it)', (c) => [...lines3([[a, c]]), ...show(a, vv.sub(c, a))], { base: obj3(a) }); if (!Array.isArray(b)) return null;
        if (vv.len(vv.sub(b, a)) < 1e-9) { api.log('The two points are the same.'); continue; }
        return { p: a, n: vv.norm(vv.sub(b, a)) };
      }
      if (k && k !== '3points') {
        const n = k === 'View' ? (in3D() ? View3D.zoomer.state().dir : [0, 0, 1]) : { XY: U.z, YZ: U.x, ZX: U.y }[k];
        const q = yield* ask(`Specify a point on the ${k === 'View' ? 'view' : k} plane <0,0,0>`, (c) => show(c, n), { default: obj3(U.o) }); if (!Array.isArray(q)) return null;
        return { p: q, n: vv.norm(n) };
      }
      const a = k ? yield* ask('Specify first point on plane') : r; if (!Array.isArray(a)) return null;
      const quick = o.slice && !k, b = yield* ask('Specify second point on plane', (c) => [...lines3([[a, c]]), ...(quick ? show(a, vv.cross(vv.sub(c, a), up)) : [])], { base: obj3(a) }); if (!Array.isArray(b)) return null;
      const ab = vv.sub(b, a); if (vv.len(ab) < 1e-9) { api.log('The two points are the same.'); continue; }
      const across = vv.cross(ab, up); if (quick && !small(across, ab)) return { p: a, n: vv.norm(across) };      // square to the drawing plane
      const c = yield* ask('Specify third point on plane <square to the drawing plane>', (q) => [...lines3([[a, b, q, a]]), ...show(a, vv.cross(ab, vv.sub(q, a)))], { base: obj3(b), default: null });
      const n = Array.isArray(c) ? vv.cross(ab, vv.sub(c, a)) : across;
      if (small(n, ab)) { api.log('The three points lie on one line, so they do not fix a plane.'); continue; }
      return { p: a, n: vv.norm(n) };
    }
  }
  /* the plane of a drawn object, or of a flat face of a solid */
  function* planeObject(api) {
    const faces = facePicker(api);
    api.preview = () => { const a = faces && faces.under(); return a && a.pl ? faces.lit(a) : []; };
    const r = yield req('entity', 'Select a circle, arc, ellipse, flat polyline or a flat face of a solid'); api.preview = null;
    const e = r && r.id ? api.get(r.id) : null; if (!e) return null;
    if (e.type === 'solid') { const a = faces && faces.under(); if (a && a.pl) return { p: arr3(a.pl.o), n: a.n }; api.log(faces ? 'That face is curved: it has no plane.' : 'Faces of solids are picked in the 3D view.'); return null; }
    if (!['circle', 'arc', 'ellipse', 'pline', 'spline', 'region', 'hatch'].includes(e.type)) { api.log('That object does not lie in one plane of its own.'); return null; }
    const pl = Ent.hasPlane(e) ? e.plane : null; return { p: pl ? arr3(pl.o) : [0, 0, 0], n: planeNormal3(pl) };
  }
  /* straight pieces of an object that can be an axis, as [a, b] in space */
  function straightParts(e) {
    if (e.type === 'solid') return window.Kernel && Kernel.ok() && Kernel.hasBrep(e) ? Kernel.edgeList(Kernel.shapeOf(e)).filter((x) => x.pts.length === 2).map((x) => x.pts) : [];
    if (e.type === 'poly3d') return e.pts.slice(1).map((q, i) => [arr3(e.pts[i]), arr3(q)]);
    if (e.type !== 'line' && e.type !== 'pline') return [];
    const up = (q) => (Ent.hasPlane(e) ? arr3(Ent.planeTo3D(e.plane, q)) : [q.x, q.y, 0]);
    return Ent.geomPrims({ ...e, plane: undefined }).filter((q) => q.k === 'seg').map((q) => [up(q.a), up(q.b)]);
  }
  /* an axis from a line, a straight part of a polyline or a straight edge of a solid; it starts at the end nearest to the click */
  function* axisObject(api, lit) {
    const known = new Map(), parts = (id) => { if (!known.has(id)) { const e = api.get(id); known.set(id, e ? straightParts(e) : []); } return known.get(id); };
    const under = (id) => { const l = parts(id), h = l.length ? View3D.nearestPoly(l, 14) : null; return h ? l[h.i] : null; };
    for (;;) {
      api.preview = () => { const id = in3D() ? View3D.hoverId() : null, s = id != null ? under(id) : null; return [...lit(), ...(s ? lines3([s], PLANE, 3) : [])]; };
      const r = yield req('entity', 'Select a line, a straight part of a polyline or a straight edge of a solid'); api.preview = lit; if (!r || !r.id) return null;
      const e = api.get(r.id), q = arr3(Ent.hasPlane(e) ? Ent.planeTo3D(e.plane, r.pt) : r.pt), l = parts(r.id);
      let s = in3D() ? under(r.id) : null;
      if (!s) { let best = Infinity; for (const x of l) { if (!in3D() && Math.hypot(x[1][0] - x[0][0], x[1][1] - x[0][1]) < 1e-9) continue; const d = G.distPtSeg(P(q[0], q[1]), P(x[0][0], x[0][1]), P(x[1][0], x[1][1])); if (d < best) { best = d; s = x; } } }
      if (!s || vv.len(vv.sub(s[1], s[0])) < 1e-9) { api.log('Nothing straight there. Select a line or a straight edge.'); continue; }
      const flat = in3D() ? 1 : 0, far = (x) => Math.hypot(x[0] - q[0], x[1] - q[1], (x[2] - q[2]) * flat), [a, b] = far(s[0]) <= far(s[1]) ? s : [s[1], s[0]];
      return { p: a, u: vv.norm(vv.sub(b, a)) };
    }
  }
  /* the value being typed at the prompt; the preview follows every key */
  function typedValue() {
    const box = document.getElementById('cmd'); let timer = 0; const redraw = () => { clearTimeout(timer); timer = setTimeout(() => W()._int.render(), 60); };
    if (box) box.addEventListener('input', redraw);
    return { get: () => { const s = box ? box.value.trim() : ''; return /^[-+]?(\d+\.?\d*|\.\d+)$/.test(s) ? +s : null; }, stop: () => { clearTimeout(timer); if (box) box.removeEventListener('input', redraw); } };
  }

  /* closed objects and flat faces become solids, open curves become surfaces (surf: closed ones too, for SURFREVOLVE) */
  function* REVOLVE(api, preset) {
    const surf = preset === 'SURFACE', profs = yield* profilesOrFaces(api, { verb: 'revolve', done: 'revolved', open: true, surf }); if (!profs.length) return;
    const ids = profs.map((p) => p.id).filter((x) => x != null), box = boxOf(profs.map((p) => p.e)), U0 = ucsAxes(), turned = (l, M) => (M ? l.map((q) => arr3(xformPt3(M, obj3(q)))) : l);
    const outline = (p) => (p.face ? p.face.lines : [(p.curve ? p.loop : [...p.loop, p.loop[0]]).map(([x, y]) => arr3(Ent.hasPlane(p.e) ? Ent.planeTo3D(p.e.plane, { x, y }) : { x, y }))]);
    const lines = profs.flatMap(outline), lit = (M) => { api.highlight = ids; return in3D() ? lines3(lines.map((l) => turned(l, M)), PICKED, 2) : M ? lines3(lines.map((l) => turned(l, M))) : []; };
    const axisLine = (a, u) => lines3([[vv.sub(a, vv.mul(u, box.r * 3)), vv.add(a, vv.mul(u, box.r * 3))]], PLANE);
    let set = null, ax = null;
    while (!set) {
      api.preview = () => lit();
      const a = yield req('point', 'Specify axis start point or define axis by [Object/X/Y/Z] <Object>', { options: ['Object', 'X', 'Y', 'Z'], default: { option: 'Object' } }), k = opt(a);
      if (k === 'Object') { ax = yield* axisObject(api, () => lit()); if (!ax) return; }
      else if (k) ax = { p: U0.o, u: U0[k.toLowerCase()], key: k };
      else {
        if (!isPt(a)) return; const A = arr3(a);
        api.preview = (c) => { const d = vv.sub(arr3(c), A); return [...lit(), ...(vv.len(d) > 1e-9 ? axisLine(A, vv.norm(d)) : [])]; };
        const b = yield req('point', 'Specify axis endpoint', { base: a }); if (!isPt(b)) return;
        const d = vv.sub(arr3(b), A); if (vv.len(d) < 1e-9) { api.log('The two points are the same.'); continue; }
        ax = { p: A, u: vv.norm(d) };
      }
      set = revolveSet(api, profs, ax);
    }
    // the angle: typed, or with the pointer moving round the axis
    let start = 0; const typed = typedValue(), memo = new Map(), rot = (s, deg) => (deg ? rotateAxis(s.p3, s.u3, G.rad(deg)) : null);
    const shown = (deg) => { const key = `${deg}|${start}|${set[0].U}`; if (!memo.has(key)) { if (memo.size > 40) memo.clear(); memo.set(key, set.flatMap((s) => revolveMesh(s, deg, rot(s, start)))); } return memo.get(key); };
    const turnOf = (s, from) => ({ p: s.p3, u: s.u3, ref: from ? arr3(xformVec3(rot(s, from), obj3(s.ref))) : s.ref, r: s.r, now: null });
    const ask = (prompt, turn, more) => req(in3D() ? 'angle' : 'number', prompt, { ...more, ...(in3D() ? { turn } : {}) });
    try {
      for (;;) {
        const turn = turnOf(set[0], start), first = set[0];
        api.preview = () => { let deg = typed.get(); if (deg == null || !deg) deg = turn.now || 360; return [...shown(Math.max(-360, Math.min(360, deg))), ...lit(rot(first, start)), ...axisLine(first.p3, first.u3)]; };
        const v = yield ask('Specify angle of revolution or [STart angle/Reverse] <360>', turn, { options: ['STart angle', 'Reverse'], default: 360 });
        if (opt(v) === 'Reverse') { for (const s of set) { s.U = s.U.map((x) => -x); s.u3 = s.u3.map((x) => -x); } continue; }
        if (opt(v)) {
          const t2 = { ...turnOf(first, 0), zero: true }; api.preview = () => { const d = typed.get() ?? t2.now ?? start; return [...lit(rot(first, d)), ...axisLine(first.p3, first.u3)]; };
          const s = yield ask(`Specify start angle <${Ent.fmt(start)}>`, t2, { default: start }); if (typeof s === 'number') start = s % 360; continue;
        }
        if (typeof v !== 'number') return;
        if (Math.abs(v) < 1e-6) { api.log('The angle must not be zero.'); continue; }
        api.preview = null; const deg = Math.max(-360, Math.min(360, v)), done = []; let solids = 0;
        for (const s of set) { const e = revolveEnt(s, deg, rot(s, start)); if (!e) continue; api.add(e); done.push(s.prof); if (!e.surface) solids++; }
        removeProfiles(api, done); if (done.length) api.log([solids && `${solids} solid(s)`, done.length - solids && `${done.length - solids} surface(s)`].filter(Boolean).join(' and ') + ' revolved.');
        return;
      }
    } finally { typed.stop(); api.preview = null; api.highlight = []; }
  }
  /* the axis brought into the plane of each profile; null (with the reason) when none of them can go round it */
  function revolveSet(api, profs, ax) {
    const out = [], why = new Set(); let moved = false;
    for (const prof of profs) {
      const pl = Ent.hasPlane(prof.e) ? prof.e.plane : null, loc = (q) => (pl ? Ent.planeFrom3D(pl, obj3(q)) : P(q[0], q[1])), up = (x, y) => arr3(pl ? Ent.planeTo3D(pl, { x, y }) : { x, y, z: 0 }), n = planeNormal3(pl);
      const a = loc(ax.p), b = loc(vv.add(ax.p, ax.u)); let A = [a.x, a.y], U = [b.x - a.x, b.y - a.y];
      if (Math.hypot(...U) < 1e-6) {      // square to the profile: X and Y then stand for the axes of the sketch
        if (!pl || !['X', 'Y'].includes(ax.key)) { why.add('The axis is square to the profile.'); continue; }
        A = [0, 0]; U = ax.key === 'X' ? [1, 0] : [0, 1];
      } else if (Math.abs(vv.dot(ax.u, n)) > 1e-6 || Math.abs(vv.dot(vv.sub(ax.p, up(0, 0)), n)) > 1e-6) moved = true;
      const L = Math.hypot(...U); U = U.map((x) => x / L);
      const pts = prof.loop, side = pts.map(([x, y]) => (x - A[0]) * -U[1] + (y - A[1]) * U[0]), lo = Math.min(...side), hi = Math.max(...side), tol = (hi - lo) * 1e-6 + 1e-9;
      if (lo < -tol && hi > tol) { why.add('A profile crosses the axis.'); continue; }
      if (hi - lo < 1e-9 && Math.abs(hi) < 1e-9) { why.add('The profile lies on the axis.'); continue; }
      const sg = hi > tol ? 1 : -1, p3 = up(...A), q3 = up(A[0] + U[0], A[1] + U[1]), r3 = up(A[0] - U[1] * sg, A[1] + U[0] * sg);
      out.push({ prof, pl, A, U, p3, u3: vv.norm(vv.sub(q3, p3)), ref: vv.norm(vv.sub(r3, p3)), r: Math.max(Math.abs(lo), Math.abs(hi)) });
    }
    for (const w of why) api.log(out.length ? `${w} It was left out.` : w);
    if (out.length && moved) api.log('The axis was projected onto the plane of the profile.', 'muted');
    return out.length ? out : null;
  }
  const placed3 = (s, ent, M, local) => { const m0 = local && s.pl ? planeMat(s.pl) : null, m = M ? mmul(M, m0 || I4) : m0; return m ? { ...ent, m } : ent; };
  /* quick mesh for the preview */
  function revolveMesh(s, deg, M) {
    const { prof } = s, rad = deg * Math.PI / 180, loops = prof.face ? prof.face.loops.map((l) => l.map((q) => [q.x, q.y])) : prof.e.type === 'region' ? prof.e.loops.map((l) => l.map((q) => [q.x, q.y])) : [prof.loop];
    return loops.map((l) => ({ ...placed3(s, solidEnt(prof.curve ? lathe(l, s.A, s.U, rad) : CSG3.revolve(l, s.A, s.U, rad, 48), 'Revolve'), M, true), _pvResult: true }));
  }
  /* an open line of points turned about an axis: a mesh without caps */
  function lathe(pts, A, U, rad) {
    const k = Math.max(3, Math.ceil(48 * Math.abs(rad) / (2 * Math.PI))), n = pts.length, v = [], t = [];
    for (let i = 0; i <= k; i++) { const M = rotateAxis([A[0], A[1], 0], [U[0], U[1], 0], rad * i / k); for (const [x, y] of pts) { const q = xformPt3(M, { x, y }); v.push(q.x, q.y, q.z); } }
    for (let i = 0; i < k; i++) for (let j = 0; j + 1 < n; j++) { const a = i * n + j; t.push(a, a + 1, a + n, a + 1, a + n + 1, a + n); }
    return { v, t };
  }
  function revolveEnt(s, deg, M) {
    const { prof, A, U } = s, e = prof.e, flat = { ...e, plane: undefined };
    if (prof.curve) { const ex = exact('Revolved surface', () => Kernel.revolveSurface(flat, A, U, deg), { surface: true }); return ex && { ...placed3(s, ex, M, true), surface: true, ...keepProps(e) }; }
    if (prof.face) { const ex = exact('Revolve', () => Kernel.revolveAt(prof.face.face, s.p3, s.u3, deg)); if (ex) return placed3(s, ex, M, false); }
    else {
      const ex = e.type === 'region' ? exact('Revolve', () => Kernel.revolveRegion(e.loops, A, U, deg)) : feat(exact('Revolve', () => Kernel.revolve(profileFace(e), A, U, deg)), { op: 'revolve', prof: Features.profileCopy(e), ...sketchLink(e), A: [...A], U: [...U], deg });
      if (ex) return { ...placed3(s, ex, M, true), ...keepProps(e) };
    }
    return { ...placed3(s, solidEnt(CSG3.revolve(prof.loop, A, U, deg * Math.PI / 180, Math.max(24, SEG())), 'Revolve'), M, true), ...(prof.face ? {} : keepProps(e)) };
  }
  function* sweepWith(api, profs) {
    const r = yield req('entity', 'Select sweep path (line, arc, circle, polyline, spline or helix)'); if (!r || !r.id) return;
    const pe = api.get(r.id), path = pathOf(pe);
    if (!path) { api.log('That object cannot be used as a path.'); return; }
    for (const p of profs) {
      const pl = Ent.hasPlane && Ent.hasPlane(p.e) ? p.e.plane : null;
      // profile centred on its centroid, perpendicular to the path start
      let cx = 0, cy = 0; for (const [x, y] of p.loop) { cx += x; cy += y; } cx /= p.loop.length; cy /= p.loop.length;
      const prof = p.loop.map(([x, y]) => [x - cx, y - cy]);
      const ex = exact('Sweep', () => { const s = Kernel.sweep(p.e, pe); if (!s) throw new Error('unsupported profile or path'); return s; });
      api.add({ ...(ex || solidEnt(CSG3.sweep(prof, path.pts, path.closed), 'Sweep')), ...keepProps(p.e) });
    }
    removeProfiles(api, profs);
    if ((W().S.delobj ?? 1) !== 0 && pe.type !== 'helix') api.remove(r.id);
  }
  function* SWEEP(api) {
    const ids = yield* Commands.selectObjects(api, 'Select objects to sweep');
    if (!ids) return;
    const profs = profilesFrom(api, ids); if (!profs.length) return;
    yield* sweepWith(api, profs);
  }
  function* HELIX(api) {
    const c = yield req('point', 'Specify center point of base'); if (!isPt(c)) return;
    const r1 = yield* radiusPrompt(api, c, 'Specify base radius or [Diameter]', W().S.helixR || 10); if (!r1) return;
    const r2 = yield* radiusPrompt(api, c, 'Specify top radius or [Diameter]', r1); if (!r2) return;
    let turns = W().S.helixTurns || 3, ccw = true;
    for (;;) {
      const mk = (h) => ({ type: 'helix', cx: c.x, cy: c.y, z: c.z || 0, r1, r2, h, turns, ccw, a0: 0 });
      api.preview = (q) => [mk((q.h != null ? q.h : G.dist(c, q)) || 1e-6)];
      const h = yield req('distance', `Specify helix height or [Turns/turn Height/tWist] <${Ent.fmt(lastH())}>`, { base: c, zDir: true, options: ['Turns', 'turn Height', 'tWist'], default: lastH() });
      if (opt(h) === 'Turns') { const v = yield req('number', `Enter number of turns <${turns}>`, { default: turns }); if (typeof v === 'number' && v > 0 && v <= 500) turns = W().S.helixTurns = v; continue; }
      if (opt(h) === 'turn Height') { const v = yield req('distance', 'Specify distance between turns (pitch)', { base: c }); if (typeof v === 'number' && v > 0) { const hh = v * turns; W().S.helixR = r1; api.add(mk(hh)); } return; }
      if (opt(h) === 'tWist') { const k = yield req('keyword', 'Enter twist direction [CW/CCW] <CCW>', { options: ['CW', 'CCW'], default: { option: 'CCW' } }); ccw = opt(k) !== 'CW'; continue; }
      if (typeof h !== 'number' || Math.abs(h) < 1e-9) return;
      W().S.helixR = r1; api.add(mk(h)); return;
    }
  }

  /* ---------------- solid editing ---------------- */
  function* booleanCmd(api, op) {
    if (op === 'subtract') {
      const a = yield* Commands.selectObjects(api, 'Select solids to subtract from'); if (!a) return;
      const sa = a.filter((id) => isSolidEnt(api.get(id))); if (!sa.length) { api.log('No solids selected.'); return; }
      W().selection.clear();
      const b = yield* Commands.selectObjects(api, 'Select solids to subtract'); if (!b) return;
      const sb = b.filter((id) => isSolidEnt(api.get(id)) && !sa.includes(id)); if (!sb.length) { api.log('No solids to subtract.'); return; }
      const ea = sa.map((id) => api.get(id)), eb = sb.map((id) => api.get(id));
      runAsync('SUBTRACT', async () => {
        const ex = exactAll([...ea, ...eb]) && exactBoolean('subtract', ea, eb);
        if (ex && window.Features) Features.recordBoolean(ex, 'subtract', ea, eb);
        if (ex) return (ap) => { [...sa, ...sb].forEach((id) => ap.remove(id)); if (ex.mesh.t.length) ap.add({ ...ex, ...keepProps(ea[0]) }); else ap.log('The result is empty.'); };
        const A = await unionAll(ea.map(world)), B = await unionAll(eb.map(world));
        const r = await boolean('subtract', A, B);
        return (ap) => { [...sa, ...sb].forEach((id) => ap.remove(id)); if (r.t.length) ap.add({ ...solidEnt(r, 'Solid'), ...keepProps(ea[0]) }); else ap.log('The result is empty.'); };
      });
      return;
    }
    const ids = yield* Commands.selectObjects(api, op === 'union' ? 'Select solids to union' : 'Select solids to intersect');
    if (!ids) return;
    const ss = ids.filter((id) => isSolidEnt(api.get(id)));
    if (ss.length < 2) { api.log('Select at least two solids.'); return; }
    const es = ss.map((id) => api.get(id));
    runAsync(op.toUpperCase(), async () => {
      const ex = exactAll(es) && exactBoolean(op, es.slice(0, 1), es.slice(1));
      if (ex && window.Features) Features.recordBoolean(ex, op, op === 'union' ? es : es.slice(0, 1), op === 'union' ? [] : es.slice(1));
      if (ex) return (ap) => { ss.forEach((id) => ap.remove(id)); if (ex.mesh.t.length) ap.add({ ...ex, ...keepProps(es[0]) }); else ap.log('The solids do not overlap: the result is empty.'); };
      let r = world(es[0]);
      for (let i = 1; i < es.length; i++) r = await boolean(op, r, world(es[i]));
      return (ap) => { ss.forEach((id) => ap.remove(id)); if (r.t.length) ap.add({ ...solidEnt(r, 'Solid'), ...keepProps(es[0]) }); else ap.log('The solids do not overlap: the result is empty.'); };
    });
  }
  /* exact boolean: union of group A, then (op) each solid of B; returns a solid entity, or null to use meshes */
  function exactBoolean(op, A, B) {
    return Kernel.attempt(op, () => {
      let r = Kernel.shapeOf(A[0]);
      for (const e of A.slice(1)) r = Kernel.boolean('union', r, Kernel.shapeOf(e));
      for (const e of B) r = Kernel.boolean(op, r, Kernel.shapeOf(e));
      return Kernel.isEmpty(r) ? { mesh: { v: [], t: [] } } : Kernel.toEnt(r, 'Solid');
    });
  }
  function halfSpace(p, n, L) {
    // box covering the side of the plane (point p, normal n) where n points, size L
    const N = CSG3.vec.norm(n), t1 = CSG3.vec.norm(Math.abs(N[2]) < 0.9 ? CSG3.vec.cross(N, [0, 0, 1]) : CSG3.vec.cross(N, [1, 0, 0])), t2 = CSG3.vec.cross(N, t1);
    const box = CSG3.box(-L, -L, 0, L, L, L);
    return CSG3.transform(box, [t1[0], t1[1], t1[2], 0, t2[0], t2[1], t2[2], 0, N[0], N[1], N[2], 0, p[0], p[1], p[2], 1]);
  }
  function* SLICE(api) {
    const ids = yield* Commands.selectObjects(api, 'Select solids to slice'); if (!ids) return;
    const es = ids.map((id) => api.get(id)).filter(isSolidEnt); if (!es.length) { api.log('No solids selected.'); return; }
    const box = boxOf(es), show = (p, n) => [...planeShow(p, n, box), ...(in3D() ? [{ type: 'hl3d', polys: es.flatMap((e) => cutLines(e, p, n)), color: PICKED, wide: 2 }] : [])];
    try {
      const pl = yield* askPlane(api, { slice: true, show }); if (!pl) return;
      // the pieces of every solid, worked out once: they are shown before the side is chosen
      const t0 = performance.now(), pieces = es.map((e) => (performance.now() - t0 > 1500 ? null : cutExact(e, pl) || (pl.tool || e.mesh.t.length > 12000 ? null : [1, -1].map((sg) => ({ sg, ent: solidEnt(CSG3.boolean('intersect', world(e), halfOf(e, pl, sg)), 'Solid') })).filter((x) => x.ent.mesh.t.length))));
      if (pl.tool && pieces.some((x) => !x)) { api.log('Only solids with exact geometry can be cut with a surface.'); return; }
      if (pieces.every((x) => x && x.length < 2)) { api.log(`The ${pl.tool ? 'surface' : 'plane'} does not cut through the selected solids.`); return; }
      const side = (q) => vv.dot(vv.sub(q, pl.p), pl.n), keep = (list, q) => { if (!pl.tool) return list.filter((x) => x.sg * side(q) > 0); let best = null; for (const x of list) { const d = Kernel.distTo(x.shape, q); if (!best || d < best.d) best = { d, x }; } return [best.x]; };
      const cut = new Set(es.filter((e, i) => pieces[i] && pieces[i].length > 1).map((e) => e.id));
      api.preview = (c) => {      // the side of the pointer as it will be, the other one faint and red
        api.previewHide = cut; const q = arr3(c), out = pl.tool ? [] : show(pl.p, pl.n).slice(0, 2);
        pieces.forEach((list) => { if (!list || list.length < 2) return; const stay = keep(list, q); for (const x of list) if (stay.includes(x) || !stay.length) out.push({ ...x.ent, _pvResult: true }); else if (in3D()) { const m = world(x.ent); out.push({ type: 'tint3d', v: m.v, t: m.t, color: 0xff5a5a, opacity: 0.16 }); } });
        return out;
      };
      let at = null;
      for (;;) {
        const s = yield req('point', 'Specify a point on the side to keep or [Both sides] <Both>', { options: ['Both sides'], default: { option: 'Both sides' }, hiddenToo: true });
        at = isPt(s) ? arr3(s) : null; if (at && !pl.tool && Math.abs(side(at)) < 1e-9 * box.r) { api.log('That point lies on the plane. Point at one side of it.'); continue; } break;
      }
      api.preview = null; api.previewHide = null;
      const put = (ap, all) => {
        let n = 0, miss = 0;
        all.forEach((list, i) => { if (!list || list.length < 2) { miss++; return; } ap.remove(es[i].id); for (const x of at ? keep(list, at) : list) { ap.add({ ...x.ent, ...keepProps(es[i]) }); n++; } });
        if (n) ap.log(`${n} solid(s) after slicing.`); if (miss) ap.log(`${miss} solid(s) not cut: the ${pl.tool ? 'surface' : 'plane'} does not go through them.`);
      };
      if (pieces.every(Boolean)) { put(api, pieces); return; }
      runAsync('SLICE', async () => {
        const all = [];
        for (let i = 0; i < es.length; i++) { let list = pieces[i] || cutExact(es[i], pl); if (!list) { list = []; for (const sg of [1, -1]) { const r = await boolean('intersect', world(es[i]), halfOf(es[i], pl, sg)); if (r.t.length) list.push({ sg, ent: solidEnt(r, 'Solid') }); } } all.push(list); }
        return (ap) => put(ap, all);
      });
    } finally { api.preview = null; api.previewHide = null; }
  }
  /* the pieces of an exact solid as [{ sg, ent, shape }], or null for a mesh solid */
  function cutExact(e, pl) {
    return exactAll([e]) && Kernel.attempt('slice', () => {
      const s = Kernel.shapeOf(e); if (pl.tool) return Kernel.splitBy(s, pl.tool).map((shape) => ({ sg: 0, shape, ent: Kernel.toEnt(shape, 'Solid') }));
      return [1, -1].map((sg) => ({ sg, shape: Kernel.halfSpaceCut(s, pl.p, pl.n.map((x) => x * sg)) })).filter((x) => !Kernel.isEmpty(x.shape)).map((x) => ({ ...x, ent: Kernel.toEnt(x.shape, 'Solid') }));
    });
  }
  const halfOf = (e, pl, sg) => { const b = boxOf([e]); return halfSpace(pl.p, pl.n.map((x) => x * sg), 8 * b.r + vv.len(vv.sub(b.c, pl.p))); };
  /* 3D transforms: solids, 3D polylines, helixes, and sketch-plane entities get the full 3D matrix M; flat XY objects use planarOk */
  const xformPt3 = (M, p) => {
    const x = p.x || 0, y = p.y || 0, z = p.z || 0;
    return { x: M[0] * x + M[4] * y + M[8] * z + M[12], y: M[1] * x + M[5] * y + M[9] * z + M[13], z: M[2] * x + M[6] * y + M[10] * z + M[14] };
  };
  const xformVec3 = (M, v) => ({ x: M[0] * v.x + M[4] * v.y + M[8] * (v.z || 0), y: M[1] * v.x + M[5] * v.y + M[9] * (v.z || 0), z: M[2] * v.x + M[6] * v.y + M[10] * (v.z || 0) });
  function transformEnt3D(e, M, planarOk) {
    if (!e) return null;
    if (e.type === 'solid') return { ...e, m: mmul(M, e.m || I4) };
    if (e.type === 'poly3d') return { ...e, pts: e.pts.map((p) => xformPt3(M, p)) };
    if (Ent.hasPlane && Ent.hasPlane(e)) {
      const pl = e.plane;
      return { ...e, plane: { o: xformPt3(M, pl.o), x: xformVec3(M, pl.x), y: xformVec3(M, pl.y) } };
    }
    // Check if pure Z translation / rotation / mirror needs XY plane promoted to e.plane
    if (planarOk) return Ent.transform(e, planarOk);
    if (e.type === 'line' || e.type === 'circle' || e.type === 'arc' || e.type === 'ellipse' || e.type === 'pline' || e.type === 'spline') {
      return { ...e, plane: { o: xformPt3(M, { x: 0, y: 0, z: 0 }), x: xformVec3(M, { x: 1, y: 0, z: 0 }), y: xformVec3(M, { x: 0, y: 1, z: 0 }) } };
    }
    return null;
  }
  function apply3D(api, ids, M, planarOk) {
    let skipped = 0;
    for (const id of ids) {
      const e = api.get(id); if (!e) continue;
      const t = transformEnt3D(e, M, planarOk);
      if (t) api.replace(id, t); else skipped++;
    }
    if (skipped) api.log(`${skipped} 2D object(s) were left in place.`);
  }
  function* MOVE3D(api) {
    const ids = yield* Commands.selectObjects(api); if (!ids) return;
    const b = yield req('point', 'Specify base point'); if (!isPt(b)) return;
    const orig = ids.map((id) => api.get(id));
    api.preview = (c) => {
      const dx = c.x - b.x, dy = c.y - b.y, dz = (c.z || 0) - (b.z || 0);
      const M = translate(dx, dy, dz), m2 = Math.abs(dz) < 1e-9 ? G.mTranslate(dx, dy) : null;
      return orig.map((e) => transformEnt3D(e, M, m2)).filter(Boolean);
    };
    const p = yield req('point', 'Specify second point (x,y,z or @dx,dy,dz)', { base: b }); if (!isPt(p)) return;
    const dx = p.x - b.x, dy = p.y - b.y, dz = (p.z || 0) - (b.z || 0);
    apply3D(api, ids, translate(dx, dy, dz), Math.abs(dz) < 1e-9 ? G.mTranslate(dx, dy) : null);
    api.log(`${ids.length} object(s) moved.`);
  }
  function* ROTATE3D(api) {
    const ids = yield* Commands.selectObjects(api); if (!ids) return;
    const b = yield req('point', 'Specify base point'); if (!isPt(b)) return;
    const k = yield req('keyword', 'Pick a rotation axis [X/Y/Z] <Z>', { options: ['X', 'Y', 'Z'], default: { option: 'Z' } });
    const axisName = opt(k) || 'Z';
    const ax = { X: [1, 0, 0], Y: [0, 1, 0], Z: [0, 0, 1] }[axisName];
    const orig = ids.map((id) => api.get(id));
    const Mof = (deg) => rotateAxis([b.x, b.y, b.z || 0], ax, G.rad(deg));
    api.preview = (c) => {
      const dx = axisName === 'X' ? (c.y - b.y) : axisName === 'Y' ? ((c.z || 0) - (b.z || 0)) : (c.x - b.x);
      const dy = axisName === 'X' ? ((c.z || 0) - (b.z || 0)) : axisName === 'Y' ? (c.x - b.x) : (c.y - b.y);
      const deg = G.deg(Math.atan2(dy, dx));
      const M = Mof(deg), m2 = axisName === 'Z' ? G.mRotate(P(b.x, b.y), G.rad(deg)) : null;
      return orig.map((e) => transformEnt3D(e, M, m2)).filter(Boolean);
    };
    const a = yield req('angle', 'Specify angle start point or type an angle', { base: b, axis: axisName }); if (typeof a !== 'number') return;
    apply3D(api, ids, Mof(a), ax[2] === 1 ? G.mRotate(P(b.x, b.y), G.rad(a)) : null);
    api.log(`${ids.length} object(s) rotated ${Ent.fmt(a)}° about ${axisName}.`);
  }
  function* MIRROR3D(api) {
    const ids = yield* Commands.selectObjects(api); if (!ids) return;
    const es = ids.map((id) => api.get(id)).filter(Boolean), box = boxOf(es);
    const mirrored = (p, n) => {
      const M = mirrorPlane(p, n), z = Math.abs(n[2]), level = z > 1 - 1e-12, m2 = z < 1e-9 ? G.mMirror(P(p[0], p[1]), P(p[0] - n[1], p[1] + n[0])) : level && Math.abs(p[2]) < 1e-9 ? [1, 0, 0, 1, 0, 0] : null;
      return es.map((e) => (level && e.type === 'insert' && !Ent.hasPlane(e) ? { ...e, z: 2 * p[2] - (e.z || 0) } : transformEnt3D(e, M, m2)));
    };
    const show = (p, n) => [...planeShow(p, n, box), ...(es.length > 400 ? [] : mirrored(p, n).filter(Boolean))];
    const pl = yield* askPlane(api, { show }); if (!pl) return;
    lastPlane = pl; const out = mirrored(pl.p, pl.n), seen = show(pl.p, pl.n); api.preview = () => seen;
    const d = yield req('keyword', 'Delete source objects? [Yes/No] <No>', { options: ['Yes', 'No'], default: { option: 'No' } }); api.preview = null;
    const del = opt(d) === 'Yes'; let n = 0;
    es.forEach((e, i) => { if (!out[i]) return; n++; if (del) api.replace(e.id, out[i]); else { const c = { ...out[i] }; delete c.id; api.add(c); } });
    if (n) api.log(`${n} object(s) mirrored.`);
    if (n < es.length) api.log(`${es.length - n} flat object(s) (texts, blocks, dimensions ...) cannot be turned out of the drawing plane; they were left as they are.`);
  }

  /* ---------------- inquiry & output ---------------- */
  function* MASSPROP(api) {
    const ids = yield* Commands.selectObjects(api, 'Select solids'); if (!ids) return;
    const es = solidsOf(api, ids); if (!es.length) { api.log('No solids selected.'); return; }
    const f = (x) => Ent.fmt(x), w = W();
    const rho = w.S.density || 7.85e-3;   // g/mm³ (steel)
    const mat = materialName(rho);
    let tot = 0;
    const report = [];
    const text = [];
    for (const e of es) {
      const mp = CSG3.massProps(world(e)), b = mp.bbox, I = mp.inertia;
      const ex = exactAll([e]) && Kernel.attempt('mass properties', () => Kernel.massProps(Kernel.shapeOf(e)));
      if (ex) { mp.area = ex.area; mp.centroid = ex.centroid; mp.volume = ex.volume; }
      const V = mp.volume;
      tot += V;
      report.push({ name: e.kind || 'Solid', exact: !!ex, V, mp, b, I });
      const lines = [
        '----------------   SOLIDS   ----------------',
        `Mass:                      ${fmtMass(V * rho)}`,
        `Volume:                    ${f(V)} mm³`,
        `Surface area:              ${f(mp.area)} mm²`,
        `Density:                   ${+(rho * 1000).toFixed(3)} g/cm³`,
        `Bounding box:          X: ${f(b.x1)}  --  ${f(b.x2)}`,
        `                       Y: ${f(b.y1)}  --  ${f(b.y2)}`,
        `                       Z: ${f(b.z1)}  --  ${f(b.z2)}`,
        `Centroid:              X: ${f(mp.centroid[0])}   Y: ${f(mp.centroid[1])}   Z: ${f(mp.centroid[2])}`,
        `Moments of inertia (about centroid, density 1):  X: ${f(I.Ixx)}  Y: ${f(I.Iyy)}  Z: ${f(I.Izz)}`,
        `Products of inertia:   XY: ${f(I.Pxy)}  YZ: ${f(I.Pyz)}  ZX: ${f(I.Pzx)}`,
        `Radii of gyration:     X: ${f(V > 1e-12 ? Math.sqrt(Math.abs(I.Ixx / V)) : 0)}  Y: ${f(V > 1e-12 ? Math.sqrt(Math.abs(I.Iyy / V)) : 0)}  Z: ${f(V > 1e-12 ? Math.sqrt(Math.abs(I.Izz / V)) : 0)}`,
      ];
      lines.forEach((l) => api.log(l));
      text.push(...lines);
    }
    if (es.length > 1) {
      const l = `Total volume: ${f(tot)} mm³   Total mass: ${fmtMass(tot * rho)}`;
      api.log(l); text.push(l);
    }
    const note = 'Set the material with DENSITY.';
    api.log(note, 'muted'); text.push(note);
    showMassReport(report, rho, mat, tot);
    W().togglePalette('#cmdHistory', true);   // show the figures in the command history, as AutoCAD's text window does
    const ans = yield req('keyword', 'Write analysis to a file? [Yes/No] <No>', { options: ['Yes', 'No'], default: { option: 'No' } });
    if (opt(ans) === 'Yes') {
      const name = (W().fileName || 'drawing') + '.mpr';
      IO.download(name, text.join('\r\n') + '\r\n', 'text/plain');
      api.log(`Mass properties written to ${name}.`);
    }
  }
  const MATERIALS = { Steel: 7.85, Stainless: 8.0, Aluminium: 2.70, Brass: 8.50, Copper: 8.96, Titanium: 4.43, Castiron: 7.20, Plastic: 1.05, Nylon: 1.14 };
  const materialName = (rho) => { const g = rho * 1000; const k = Object.keys(MATERIALS).find((m) => Math.abs(MATERIALS[m] - g) < 1e-9); return k ? `${k} ${g} g/cm³` : `${+g.toFixed(4)} g/cm³`; };
  const fmtMass = (g) => (g >= 1000 ? `${Ent.fmt(g / 1000)} kg` : `${Ent.fmt(g)} g`);
  function* DENSITY(api) {
    const cur = (W().S.density || 7.85e-3) * 1000;
    const names = Object.keys(MATERIALS);
    const r = yield req('number', `Choose a material or type a density in g/cm³ <${materialName(cur / 1000)}>`, { options: names, default: cur });
    const v = opt(r) ? MATERIALS[opt(r)] : (typeof r === 'number' ? r : null);
    if (typeof v === 'number' && v > 0) { W().S.density = v / 1000; api.log(`Material: ${materialName(v / 1000)}. Run MASSPROP to see the mass.`); }
  }
  /* results window, so the figures don't scroll away in the command history */
  function showMassReport(rows, rho, mat, tot) {
    const f = (x) => Ent.fmt(x), esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    let box = document.getElementById('massReport');
    if (!box) { box = document.createElement('div'); box.id = 'massReport'; document.body.appendChild(box); }
    const one = (r, i) => `
      <div class="mr-solid">
        ${rows.length > 1 ? `<div class="mr-sub">${esc(r.name)} ${i + 1}</div>` : ''}
        <div class="mr-mass">${esc(fmtMass(r.V * rho))}</div>
        <table>
          <tr><th>Volume</th><td>${f(r.V)} mm³ <span class="mr-dim">(${f(r.V / 1000)} cm³)</span></td></tr>
          <tr><th>Surface area</th><td>${f(r.mp.area)} mm²</td></tr>
          <tr><th>Centroid</th><td>X ${f(r.mp.centroid[0])} &nbsp; Y ${f(r.mp.centroid[1])} &nbsp; Z ${f(r.mp.centroid[2])}</td></tr>
          <tr><th>Bounding box</th><td>${f(r.b.x2 - r.b.x1)} × ${f(r.b.y2 - r.b.y1)} × ${f(r.b.z2 - r.b.z1)} mm</td></tr>
          <tr><th>Moments of inertia</th><td>Ixx ${f(r.I.Ixx * rho)} &nbsp; Iyy ${f(r.I.Iyy * rho)} &nbsp; Izz ${f(r.I.Izz * rho)} <span class="mr-dim">g·mm²</span></td></tr>
          <tr><th>Radii of gyration</th><td>X ${f(r.V > 1e-12 ? Math.sqrt(Math.abs(r.I.Ixx / r.V)) : 0)} &nbsp; Y ${f(r.V > 1e-12 ? Math.sqrt(Math.abs(r.I.Iyy / r.V)) : 0)} &nbsp; Z ${f(r.V > 1e-12 ? Math.sqrt(Math.abs(r.I.Izz / r.V)) : 0)} mm</td></tr>
        </table>
        ${r.exact ? '' : '<div class="mr-dim">Approximate: this solid has no exact geometry (mesh).</div>'}
      </div>`;
    box.innerHTML = `
      <div class="mr-head"><b>Mass Properties</b><button type="button" class="mr-x" title="Close">×</button></div>
      <div class="mr-mat">Material: <b>${esc(mat)}</b></div>
      ${rows.map(one).join('')}
      ${rows.length > 1 ? `<div class="mr-total">Total: <b>${esc(fmtMass(tot * rho))}</b> &nbsp; ${f(tot)} mm³</div>` : ''}
      <div class="mr-actions"><button type="button" data-a="mat">Change material</button><button type="button" data-a="copy">Copy</button><button type="button" data-a="close">Close</button></div>`;
    box.hidden = false;
    box.onclick = (ev) => {
      const a = ev.target.closest('[data-a]'), x = ev.target.closest('.mr-x');
      if (x || (a && a.dataset.a === 'close')) { box.hidden = true; return; }
      if (!a) return;
      if (a.dataset.a === 'mat') { box.hidden = true; W().startCommand('DENSITY'); }
      if (a.dataset.a === 'copy') {
        const txt = box.innerText.replace(/\n?(Change material|Copy|Close|×)\n?/g, '\n').trim();
        (navigator.clipboard ? navigator.clipboard.writeText(txt) : Promise.reject()).then(() => { a.textContent = 'Copied'; }, () => { a.textContent = 'Copy failed'; });
      }
    };
  }
  function* STLOUT(api) {
    let ids = yield req('select', 'Select solids to export <all>');
    let es = ids && ids.length ? solidsOf(api, ids) : api.allEntities().filter((e) => e.type === 'solid');
    if (!es.length) { api.log('There are no solids to export.'); return; }
    const data = CSG3.toSTL(es.map(world), W().fileName || 'Cadora');
    IO.download((W().fileName || 'drawing') + '.stl', new Blob([data], { type: 'model/stl' }), 'model/stl');
    api.log(`STL: ${es.length} solid(s), ${es.reduce((s, e) => s + world(e).t.length / 3, 0)} triangles.`);
  }
  function* FLATSHOT(api) {
    const es = api.visibleEntities().filter((e) => e.type === 'solid');
    if (!es.length) { api.log('There are no solids to project.'); return; }
    const k = yield req('keyword', 'Include obscured (hidden) lines? [Yes/No] <Yes>', { options: ['Yes', 'No'], default: { option: 'Yes' } });
    const hidden = opt(k) !== 'No';
    const vs = window.View3D ? View3D.state : { dir: [0, 0, 1], up: [0, 1, 0] };
    const lines = flatLines(es.map(world), vs.dir, vs.up, hidden);
    if (!lines.length) { api.log('Nothing to project.'); return; }
    const L = api.allLayers();
    if (!L.some((l) => l.name === 'FLATSHOT_VISIBLE')) L.push(W().newLayer('FLATSHOT_VISIBLE', 7));
    if (hidden && !L.some((l) => l.name === 'FLATSHOT_HIDDEN')) L.push({ ...W().newLayer('FLATSHOT_HIDDEN', 8), lt: 'HIDDEN' });
    let n = 1; while (api.blocks()['FLATSHOT-' + n]) n++;
    const name = 'FLATSHOT-' + n;
    api.defineBlock(name, { base: P(0, 0), ents: lines.map(([x1, y1, x2, y2, h]) => ({ type: 'line', x1, y1, x2, y2, layer: h ? 'FLATSHOT_HIDDEN' : 'FLATSHOT_VISIBLE' })) });
    api.preview = (c) => [{ type: 'insert', name, x: c.x, y: c.y, sx: 1, sy: 1, rot: 0 }];
    if (window.View3D && View3D.active()) api.log('Tip: switch to the Top view to place the 2D drawing.', 'muted');
    const p = yield req('point', 'Specify insertion point'); if (!isPt(p)) return;
    api.add({ type: 'insert', name, x: p.x, y: p.y, sx: 1, sy: 1, rot: 0, layer: '0' });
    api.log(`Flat 2D view inserted as block ${name} (${lines.length} lines).`);
  }
  /* 2D projection of solids for direction dir with visible / hidden classification by ray casting */
  function flatLines(meshes, dir, up, withHidden) {
    const D = CSG3.vec.norm(dir), R = CSG3.vec.norm(CSG3.vec.cross(up, D)), U = CSG3.vec.cross(D, R);
    const T = window.THREE;
    let rc = null, objs = [];
    if (T) {
      rc = new T.Raycaster();
      objs = meshes.map((m) => { const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(m.v, 3)); g.setIndex(m.t); g.computeBoundingSphere(); return new T.Mesh(g, new T.MeshBasicMaterial({ side: T.DoubleSide })); });
    }
    let size = 1; for (const m of meshes) { const b = CSG3.massProps(m).bbox; size = Math.max(size, b.x2 - b.x1, b.y2 - b.y1, b.z2 - b.z1); }
    const eps = size * 1e-5, out = [];
    const visible = (p) => {
      if (!rc) return true;
      rc.set(new T.Vector3(p[0] + D[0] * eps * 4, p[1] + D[1] * eps * 4, p[2] + D[2] * eps * 4), new T.Vector3(...D));
      rc.near = 0; rc.far = size * 10;
      return rc.intersectObjects(objs, false).length === 0;
    };
    const proj = (p) => [CSG3.vec.dot(p, R), CSG3.vec.dot(p, U)];
    try {
      for (const m of meshes) {
        const ed = CSG3.edges(m, 25, D);
        for (let i = 0; i < ed.length; i += 2) {
          const a = [m.v[3 * ed[i]], m.v[3 * ed[i] + 1], m.v[3 * ed[i] + 2]], b = [m.v[3 * ed[i + 1]], m.v[3 * ed[i + 1] + 1], m.v[3 * ed[i + 1] + 2]];
          const pa = proj(a), pb = proj(b);
          if (Math.hypot(pa[0] - pb[0], pa[1] - pb[1]) < size * 1e-7) continue;
          const L = CSG3.vec.len(CSG3.vec.sub(b, a)), n = Math.max(1, Math.min(16, Math.ceil(L / (size / 60))));
          let runStart = 0, runVis = null;
          for (let k = 0; k <= n; k++) {
            const vis = k < n ? visible(CSG3.vec.lerp(a, b, (k + 0.5) / n)) : null;
            if (k === 0) { runVis = vis; continue; }
            if (vis !== runVis) {
              if (runVis || withHidden) { const s = CSG3.vec.lerp(a, b, runStart / n), e2 = CSG3.vec.lerp(a, b, k / n), ps = proj(s), pe = proj(e2); out.push([ps[0], ps[1], pe[0], pe[1], !runVis]); }
              runStart = k; runVis = vis;
            }
          }
        }
      }
    } finally {
      for (const o of objs) { o.geometry.dispose(); o.material.dispose(); }
    }
    return out;
  }

  /* ---------------- views & visual styles ---------------- */
  const VIEWKEYS = { TOP: 'Top', BOTTOM: 'Bottom', LEFT: 'Left', RIGHT: 'Right', FRONT: 'Front', BACK: 'Back', SWISO: 'SW Isometric', SEISO: 'SE Isometric', NEISO: 'NE Isometric', NWISO: 'NW Isometric' };
  function* VIEWCMD(api) {
    const k = yield req('keyword', 'Enter an option [Top/Bottom/Left/Right/Front/Back/SWiso/SEiso/NEiso/NWiso] <Right>', { options: ['Top', 'Bottom', 'Left', 'Right', 'Front', 'Back', 'SWiso', 'SEiso', 'NEiso', 'NWiso'], default: { option: 'Right' } });
    const v = VIEWKEYS[String(opt(k) || 'Right').toUpperCase()];
    if (v) View3D.setView(v, { fit: true });
  }
  function* VSCURRENT(api) {
    const map = { '2dwireframe': '2D Wireframe', Wireframe: 'Wireframe', Hidden: 'Hidden', Realistic: 'Realistic', Conceptual: 'Conceptual', Shaded: 'Shaded', 'Shaded with edges': 'Shaded with edges', 'Shades of Gray': 'Shades of Gray', 'X-ray': 'X-ray', shaded_with_Edges: 'Shaded with edges', shades_of_Gray: 'Shades of Gray', Xray: 'X-ray' };
    const k = yield req('keyword', 'Enter an option [2dwireframe/Wireframe/Hidden/Realistic/Conceptual/Shaded/Shaded with edges/Shades of Gray/X-ray] <Conceptual>', { options: ['2dwireframe', 'Wireframe', 'Hidden', 'Realistic', 'Conceptual', 'Shaded', 'Shaded with edges', 'Shades of Gray', 'X-ray'], default: { option: 'Conceptual' } });
    View3D.setStyle(map[opt(k)] || 'Conceptual');
  }
  function* PERSPECTIVE(api) {
    const v = yield req('number', `Enter new value for PERSPECTIVE <${View3D.state.persp ? 1 : 0}>`, { default: View3D.state.persp ? 1 : 0 });
    if (v === 0 || v === 1) View3D.setPersp(v === 1);
  }
  function* ORBIT3D(api) {
    View3D.setOrbit(true);
    api.log('Drag to orbit. Shift + middle button also orbits at any time. Press Esc or Enter to exit.');
    try {
      yield req('keyword', 'Press ESC or ENTER to exit, or right-click', { options: [] });
    } finally {
      View3D.setOrbit(false);
    }
  }

  /* ---------------- fillet / chamfer / loft / shell commands ---------------- */
  /* which edges / faces to work on (exact solids only) */
  function* edgeChoice(label) {
    const k = yield req('keyword', `${label} [All/Vertical/Top/Bottom] <All>`, { options: ['All', 'Vertical', 'Top', 'Bottom'], default: { option: 'All' } });
    return String(opt(k) || 'All').toLowerCase();
  }
  /* ---- FILLETEDGE / CHAMFEREDGE: pick single edges (hover highlights the edge under the cursor), then a live result preview ---- */
  const in3D = () => !!(window.View3D && View3D.active());
  const dPtPoly = (p, poly, flat) => {   // distance from a point to a 3D polyline (flat: ignore z, for plan views)
    let best = Infinity;
    for (let i = 0; i < poly.length - 1; i++) {
      const a = poly[i], b = poly[i + 1], d = [b[0] - a[0], b[1] - a[1], flat ? 0 : b[2] - a[2]], w = [p[0] - a[0], p[1] - a[1], flat ? 0 : p[2] - a[2]];
      const L2 = d[0] * d[0] + d[1] * d[1] + d[2] * d[2], t = L2 ? Math.max(0, Math.min(1, (w[0] * d[0] + w[1] * d[1] + w[2] * d[2]) / L2)) : 0;
      best = Math.min(best, Math.hypot(w[0] - t * d[0], w[1] - t * d[1], w[2] - t * d[2]));
    }
    return best;
  };
  function edgeSets(api) {
    const out = [];
    for (const e of api.visibleEntities()) {
      if (e.type !== 'solid' || e.isMesh || e.surface || !Kernel.hasBrep(e)) continue;
      try { const shape = Kernel.shapeOf(e); out.push({ id: e.id, e, shape, list: Kernel.edgeList(shape), picks: [] }); } catch (x) { /* skip */ }
    }
    return out;
  }
  /* returns the sets with picks, or null when cancelled; extra: { Keyword: function* () {} } run on that option */
  function* pickEdges(api, sets, prompt, extra = {}) {
    const flat = []; sets.forEach((st, si) => st.list.forEach((it) => flat.push({ si, it })));
    const polys = flat.map((f) => f.it.pts);
    const order = [];
    let hover = null;
    const showPicks = () => {
      const sel = sets.flatMap((st) => st.picks.map((k) => k.it.pts));
      if (!in3D()) return sel.map((poly) => ({ type: 'pline', pts: poly.map((q) => P(q[0], q[1])) }));
      const out = [];
      if (sel.length) out.push({ type: 'hl3d', polys: sel, color: 0xff8c1a });
      if (hover) out.push({ type: 'hl3d', polys: [polys[hover.i]], color: 0x34d1ff });
      return out;
    };
    api.preview = () => { hover = in3D() ? View3D.nearestPoly(polys, 12) : null; return showPicks(); };
    api.log(in3D() ? 'Click the edges (the edge under the cursor is highlighted). Click a picked edge again to remove it. Enter when done.'
      : 'Tip: edges are easiest to pick in a 3D view (orbit or choose an isometric view). In plan view the nearest edge to the point is used.', 'muted');
    for (;;) {
      const n = order.length;
      const r = yield req('point', `${prompt(n)} [${['Undo', ...Object.keys(extra)].join('/')}]${n ? ' <done>' : ''}`, { options: ['Undo', ...Object.keys(extra)], noSnap: true });
      const o = opt(r);
      if (o === 'Undo') { const k = order.pop(); if (k) { const st = sets[k.si], j = st.picks.indexOf(k.pk); if (j >= 0) st.picks.splice(j, 1); } continue; }
      if (o && extra[o]) { yield* extra[o](); api.preview = () => { hover = in3D() ? View3D.nearestPoly(polys, 12) : null; return showPicks(); }; continue; }
      if (!isPt(r)) break;
      let f = null;
      if (in3D() && View3D.nearestPoly) { const h = View3D.nearestPoly(polys, 12) || hover; if (h) f = flat[h.i]; }
      if (!f) {   // typed point or plan view: nearest edge to the point
        const p = [r.x, r.y, r.z || 0], flatZ = !in3D() && r.z == null;
        let bd = Infinity;
        for (const c of flat) { const d = dPtPoly(p, c.it.pts, flatZ); if (d < bd) { bd = d; f = c; } }
        const size = sets.reduce((m, st) => { const b = st.shape.boundingBox.bounds; return Math.max(m, Math.hypot(b[1][0] - b[0][0], b[1][1] - b[0][1], b[1][2] - b[0][2])); }, 0);
        if (bd > size * 0.04 + 1e-6) f = null;
      }
      if (!f) { api.log('No edge there. Point at an edge of a solid (it lights up) and click.'); continue; }
      const st = sets[f.si], j = st.picks.findIndex((k) => k.it === f.it);
      if (j >= 0) { const [pk] = st.picks.splice(j, 1); const oi = order.findIndex((k) => k.pk === pk); if (oi >= 0) order.splice(oi, 1); continue; }
      const pk = { it: f.it, edge: f.it.edge, near: [r.x, r.y, r.z || 0] };
      st.picks.push(pk); order.push({ si: f.si, pk });
    }
    api.preview = null;
    return order.length ? sets.filter((st) => st.picks.length) : null;
  }
  /* compute the results, show them in place of the solids, ask to accept; returns true when applied */
  function* previewAndApply(api, sets, compute, label, extra) {
    for (;;) {
      const res = sets.map((st) => { try { return { st, ent: compute(st) }; } catch (x) { return { st, err: (x && x.message) || String(x) }; } });
      const bad = res.filter((x) => !x.ent);
      for (const b of bad) api.log(`${label} failed on a solid: ${/WebAssembly|object/.test(b.err) ? 'the size is too large for the selected edges, or the edges cannot be ' + label.toLowerCase() + 'ed together' : b.err}. Try a smaller value.`, 'err');
      const good = res.filter((x) => x.ent);
      api.previewHide = new Set(good.map((x) => x.st.id));
      const sel = good.map((x) => ({ ...x.ent, _pvResult: true }));
      api.preview = () => sel;
      const k = yield req('keyword', `Press Enter to accept the ${label.toLowerCase()} or [${Object.keys(extra).join('/')}]`, { options: ['Accept', ...Object.keys(extra)], default: { option: 'Accept' } });
      api.preview = null; api.previewHide = null;
      const o = opt(k);
      if (o && extra[o]) { yield* extra[o](); continue; }
      if (o !== 'Accept') return false;
      for (const x of good) api.replace(x.st.id, { ...x.ent, ...keepProps(x.st.e) });
      return good.length;
    }
  }
  let lastFilletR = 1, lastCham = [1, 1];
  function* FILLETEDGE(api) {
    let r = lastFilletR;
    const askR = function* () { const v = yield req('distance', `Specify fillet radius <${Ent.fmt(r)}>`, { default: r }); if (typeof v === 'number' && v > 0) r = lastFilletR = v; };
    if (window.Kernel && Kernel.ok()) {
      const sets = edgeSets(api);
      if (sets.length) {
        api.log(`Radius = ${Ent.fmt(r)}`, 'muted');
        const picked = yield* pickEdges(api, sets, (n) => (n ? `Select an edge (${n} selected)` : 'Select an edge'), { Radius: askR });
        if (!picked) return;
        const n = yield* previewAndApply(api, picked, (st) => { const ent = Kernel.toEnt(Kernel.filletEdges(st.shape, r, st.picks.map((k) => k.edge)), 'Solid'); return window.Features ? Features.recordEdges(ent, st, 'fillet', { r }) : ent; }, 'Fillet', { Radius: askR });
        if (n) api.log(`${picked.reduce((a, st) => a + st.picks.length, 0)} edge(s) filleted with radius ${Ent.fmt(r)}.`);
        return;
      }
    }
    // solids without exact geometry: all sharp edges (mesh method)
    const v = yield req('distance', `Specify fillet radius <${Ent.fmt(r)}>`, { default: r }); if (typeof v === 'number' && v > 0) r = v;
    const ids = yield* Commands.selectObjects(api, 'Select solids to fillet (solids without exact geometry: all sharp edges)'); if (!ids) return;
    const segs = yield req('number', 'Number of segments <8>', { default: 8 }); const seg = typeof segs === 'number' && segs >= 2 ? Math.round(segs) : 8;
    let count = 0;
    for (const id of ids) {
      const e = api.get(id); if (!isSolidEnt(e)) continue;
      const m = world(e), sharp = CSG3.findSharpEdges(m, 30);
      if (!sharp.length) { api.log('No sharp edges found on a solid (it may already be smooth).'); continue; }
      const result = CSG3.fillet(m, sharp, r, seg);
      if (result.t.length) { api.replace(id, { ...solidEnt(result, 'Solid'), ...keepProps(e) }); count++; }
    }
    api.log(`${count} solid(s) filleted with radius ${Ent.fmt(r)}.`);
  }
  function* CHAMFEREDGE(api) {
    let [d1, d2] = lastCham;
    const askD = function* () {
      const a = yield req('distance', `Specify base surface distance <${Ent.fmt(d1)}>`, { default: d1 }); if (typeof a === 'number' && a > 0) d1 = a;
      const b = yield req('distance', `Specify other surface distance <${Ent.fmt(d2)}>`, { default: d2 }); if (typeof b === 'number' && b > 0) d2 = b;
      lastCham = [d1, d2];
    };
    if (window.Kernel && Kernel.ok()) {
      const sets = edgeSets(api);
      if (sets.length) {
        api.log(`Distance1 = ${Ent.fmt(d1)}, Distance2 = ${Ent.fmt(d2)} (Distance1 is on the face you click on)`, 'muted');
        const picked = yield* pickEdges(api, sets, (n) => (n ? `Select an edge (${n} selected)` : 'Select an edge'), { Distance: askD });
        if (!picked) return;
        const n = yield* previewAndApply(api, picked, (st) => { const ent = Kernel.toEnt(Kernel.chamferEdges(st.shape, d1, d2, st.picks), 'Solid'); return window.Features ? Features.recordEdges(ent, st, 'chamfer', { d1, d2 }) : ent; }, 'Chamfer', { Distance: askD });
        if (n) api.log(`${picked.reduce((a, st) => a + st.picks.length, 0)} edge(s) chamfered (${Ent.fmt(d1)} × ${Ent.fmt(d2)}).`);
        return;
      }
    }
    yield* askD();
    const ids = yield* Commands.selectObjects(api, 'Select solids to chamfer (solids without exact geometry: all sharp edges)'); if (!ids) return;
    let count = 0;
    for (const id of ids) {
      const e = api.get(id); if (!isSolidEnt(e)) continue;
      const m = world(e), sharp = CSG3.findSharpEdges(m, 30);
      if (!sharp.length) { api.log('No sharp edges found on a solid.'); continue; }
      const result = CSG3.chamfer(m, sharp, d1, d2);
      if (result.t.length) { api.replace(id, { ...solidEnt(result, 'Solid'), ...keepProps(e) }); count++; }
    }
    api.log(`${count} solid(s) chamfered (${Ent.fmt(d1)} × ${Ent.fmt(d2)}).`);
  }
  /* loop resampled to n points by arc length, counter-clockwise, starting nearest the +X direction from its centre */
  function resampleLoop(loop, n, aligned) {
    let pts = loop.slice();
    if (!aligned) pts = resampleLoop(pts, n * 8, true);   // dense first, so the start can fall on an edge, not only a corner
    if (CSG3.area2(pts) < 0) pts.reverse();
    const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length, cy = pts.reduce((s, p) => s + p[1], 0) / pts.length;
    if (!aligned) {
      let k0 = 0, best = Infinity;
      pts.forEach((p, i) => { const a = Math.abs(Math.atan2(p[1] - cy, p[0] - cx)); if (a < best) { best = a; k0 = i; } });
      pts = pts.slice(k0).concat(pts.slice(0, k0));
    }
    const segL = pts.map((p, i) => Math.hypot(pts[(i + 1) % pts.length][0] - p[0], pts[(i + 1) % pts.length][1] - p[1]));
    const total = segL.reduce((s, v) => s + v, 0), out = [];
    let i = 0, acc = 0;
    for (let k = 0; k < n; k++) {
      const d = total * k / n;
      while (i < pts.length - 1 && acc + segL[i] < d) { acc += segL[i]; i++; }
      const a = pts[i], c = pts[(i + 1) % pts.length], t = segL[i] ? (d - acc) / segL[i] : 0;
      out.push([a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t]);
    }
    return out;
  }
  function* LOFTCMD(api) {
    api.log('Select 2 or more closed profiles (circles, closed polylines, ellipses, closed splines) in order from bottom to top.');
    const ids = yield* Commands.selectObjects(api, 'Select cross-section profiles');
    if (!ids) return;
    const profs = profilesFrom(api, ids);
    if (profs.length < 2) { api.log('At least 2 closed profiles are needed for LOFT.'); return; }
    const pl0 = Ent.hasPlane && Ent.hasPlane(profs[0].e) ? profs[0].e.plane : null;
    const distinctPlanes = profs.some((p) => {
      const pl = Ent.hasPlane && Ent.hasPlane(p.e) ? p.e.plane : null;
      if (!pl && !pl0) return false;
      if (!pl || !pl0) return true;
      return Math.hypot(pl.o.x - pl0.o.x, pl.o.y - pl0.o.y, (pl.o.z || 0) - (pl0.o.z || 0)) > 1e-3
        || Math.hypot(pl.x.x - pl0.x.x, pl.x.y - pl0.x.y, (pl.x.z || 0) - (pl0.x.z || 0)) > 1e-4;
    });
    let d = 0;
    if (!distinctPlanes) {
      d = yield req('distance', `Specify distance between sections <${Ent.fmt(lastH())}>`, { default: lastH() });
      if (typeof d !== 'number' || Math.abs(d) < 1e-9) return;
      W().S.lastHeight = d;
    }
    let ent = distinctPlanes
      ? exact('Loft', () => Kernel.loftFaces(profs.map((p) => (Ent.hasPlane && Ent.hasPlane(p.e) ? Kernel.transformed(profileFace(p.e), planeMat(p.e.plane)) : profileFace(p.e)))))
      : exact('Loft', () => Kernel.loftFaces(profs.map((p, i) => profileFace(p.e).translate([0, 0, i * d]))));
    if (ent && !distinctPlanes && pl0) ent = { ...ent, m: planeMat(pl0) };
    if (!ent) {
      const N = 96, rings2 = profs.map((p) => resampleLoop(p.loop, N));
      let rings, bottomRing;
      if (distinctPlanes) {
        rings = rings2.map((r, i) => {
          const pl = Ent.hasPlane && Ent.hasPlane(profs[i].e) ? profs[i].e.plane : null;
          return r.map(([x, y]) => { const q = pl ? Ent.planeTo3D(pl, P(x, y)) : { x, y, z: 0 }; return [q.x, q.y, q.z || 0]; });
        });
        const mesh = CSG3.loft(rings, rings2[0], false, false, rings2[rings2.length - 1]);
        if (!mesh || !mesh.t.length) { api.log('Loft failed — profiles may be incompatible.'); return; }
        ent = solidEnt(mesh, 'Loft');
      } else {
        rings = rings2.map((r, i) => r.map(([x, y]) => [x, y, i * d]));
        if (d < 0) rings.reverse();
        bottomRing = d < 0 ? rings2[rings2.length - 1] : rings2[0];
        const topRing = d < 0 ? rings2[0] : rings2[rings2.length - 1];
        const mesh = CSG3.loft(rings, bottomRing, false, false, topRing);
        if (!mesh || !mesh.t.length) { api.log('Loft failed — profiles may be incompatible.'); return; }
        ent = solidEnt(meshOnPlane(mesh, pl0), 'Loft');
      }
    }
    api.add({ ...ent, ...keepProps(profs[0].e) });
    removeProfiles(api, profs);
    api.log(distinctPlanes ? `Loft through ${profs.length} 3D profiles created.` : `Loft through ${profs.length} profiles created (sections ${Ent.fmt(d)} apart).`);
  }
  Commands.revolveSurfaces = (api) => REVOLVE(api, 'SURFACE');
  function* SHELLCMD(api) {
    const ids = yield* Commands.selectObjects(api, 'Select solids to shell');
    if (!ids) return;
    const ss = ids.filter((id) => isSolidEnt(api.get(id)));
    if (!ss.length) { api.log('No solids selected.'); return; }
    if (!exactAll(ss.map((id) => api.get(id)))) { yield* shellMesh(api, ss); return; }
    // the faces to open: clicked one by one, lit under the pointer and once chosen
    const faces = facePicker(api), find = PressPull.finder(api), picked = [], all = new Map(ss.map((id) => [id, find.facesOf(api.get(id)).list])), shapes = new Map(ss.map((id) => [id, Kernel.shapeOf(api.get(id))]));
    const has = (a) => picked.findIndex((x) => x.id === a.id), toggle = (a) => { const i = has(a); if (i >= 0) picked.splice(i, 1); else picked.push(a); };
    const chosen = () => picked.flatMap((a) => PressPull.show(a, PressPull.CHOSEN));
    const hovering = () => { const out = chosen(), a = faces && faces.under(); if (a && ss.includes(a.solid) && has(a) < 0) out.push(...faces.lit(a)); return out; };
    const end = (top) => { for (const id of ss) { const zs = all.get(id).filter((a) => a.n && Math.abs(Math.abs(a.n[2]) - 1) < 1e-6), z = (a) => a.loops3[0][0][2], q = zs.length ? zs.reduce((m, a) => ((top ? z(a) > z(m) : z(a) < z(m)) ? a : m)) : null; if (q && has(q) < 0) picked.push(q); } };
    for (;;) {
      api.preview = hovering;
      const p = yield req('point', picked.length ? `Click faces to open (${picked.length} chosen) or [Top/Bottom/Undo] <done>` : 'Click faces to open or [Top/Bottom/Undo] <closed>', { noSnap: true, options: ['Top', 'Bottom', 'Undo'] });
      const o = opt(p);
      if (o === 'Undo') { picked.pop(); continue; }
      if (o) { end(o === 'Top'); continue; }
      if (!isPt(p)) break;
      let a = p.clicked && faces ? faces.under() : null;
      if (a && !ss.includes(a.solid)) { api.log('That face belongs to a solid that was not selected.'); continue; }
      if (!a) {      // a typed point, or a click in the 2D view
        const q = [p.x, p.y, p.z || 0]; let best = null;
        if (!p.clicked) for (const id of ss) { const f = Kernel.faceAt(shapes.get(id), q); if (f && (!best || f.dist < best.dist)) best = { ...f, id }; }
        if (best && best.dist < 1e-3) a = all.get(best.id)[best.index];
      }
      if (a) toggle(a); else api.log('No face of a selected solid there.');
    }
    // the thickness; the result for the value typed so far (or the one offered) is shown before Enter
    const box = document.getElementById('cmd'), made = new Map(); let slow = false, timer = 0;
    const make = (t) => ss.map((id) => { const e = api.get(id); return { id, e, ent: Kernel.toEnt(Kernel.shell(shapes.get(id), t, picked.filter((a) => a.solid === id).map((a) => a.index)), 'Solid') }; });
    const result = (t) => { if (!made.has(t)) { const t0 = performance.now(); let r; try { r = make(t); } catch (e) { r = { error: e && typeof e.message === 'string' ? e.message : 'the solid cannot be hollowed' }; } made.set(t, r); slow = slow || performance.now() - t0 > 1500; } return made.get(t); };
    const typed = () => { const v = box ? parseFloat(box.value) : NaN; return isFinite(v) && Math.abs(v) > 1e-9 ? v : lastShell; };
    const redraw = () => { clearTimeout(timer); timer = setTimeout(() => W()._int.render(), 150); };
    if (box) box.addEventListener('input', redraw);
    try {
      for (;;) {
        api.preview = () => {
          const t = typed(), r = slow && !made.has(t) ? null : result(t);
          if (!r || r.error) { api.previewHide = null; return chosen(); }
          api.previewHide = new Set(ss); return [...r.map((x) => ({ ...x.ent, _pvResult: true })), ...picked.map((a) => ({ type: 'hl3d', polys: a.lines, color: PressPull.CHOSEN, wide: 2 }))];
        };
        redraw();
        const t = yield req('distance', `Specify wall thickness (negative: outside the solid) <${Ent.fmt(lastShell)}>`, { default: lastShell });
        if (typeof t !== 'number' || Math.abs(t) < 1e-9) return;
        const r = result(t);
        if (r.error) { api.log(`Cannot hollow the solid: ${r.error}. Give another thickness.`, 'err'); continue; }
        lastShell = t;
        for (const x of r) api.replace(x.id, { ...x.ent, ...keepProps(x.e) });
        api.log(`${r.length} solid(s) hollowed, wall ${Ent.fmt(Math.abs(t))}${picked.length ? `, ${picked.length} face(s) open` : ', closed all round'}.`);
        return;
      }
    } finally { clearTimeout(timer); if (box) box.removeEventListener('input', redraw); api.preview = null; api.previewHide = null; }
  }
  let lastShell = 1;
  /* solids without exact geometry: closed all round */
  function* shellMesh(api, ss) {
    const th = yield req('distance', 'Specify shell thickness <1>', { default: 1 });
    if (typeof th !== 'number' || th <= 0) return;
    let count = 0;
    for (const id of ss) {
      const e = api.get(id), result = CSG3.shell(world(e), th, []);
      if (result.t.length) { api.replace(id, { ...solidEnt(result, 'Solid'), ...keepProps(e) }); count++; }
    }
    api.log(`${count} solid(s) shelled with thickness ${Ent.fmt(th)}.`);
  }

  /* ---------------- register ---------------- */
  const D = Commands.defs, A = Commands.aliases;
  Object.assign(D, {
    BOX: [BOX, 'Creates a 3D solid box'], WEDGE: [WEDGE, 'Creates a 3D solid wedge'], CYLINDER: [CYLINDER, 'Creates a 3D solid cylinder'], CONE: [CONE, 'Creates a 3D solid cone or frustum'],
    SPHERE: [SPHERE, 'Creates a 3D solid sphere'], TORUS: [TORUS, 'Creates a donut-shaped 3D solid'], PYRAMID: [PYRAMID, 'Creates a 3D solid pyramid'],
    EXTRUDE: [EXTRUDE, 'Extrudes closed 2D objects, and flat faces of solids taken with Ctrl + click, into 3D solids (height, direction, path, taper)'],
REVOLVE: [REVOLVE, 'Revolves closed 2D objects and flat faces about an axis into solids, open curves into surfaces'],
    SWEEP: [SWEEP, 'Sweeps closed 2D profiles along a path (line, arc, polyline, spline, helix)'], HELIX: [HELIX, 'Creates a 2D or 3D spiral (path for springs and threads)'],
    UNION: [(api) => booleanCmd(api, 'union'), 'Combines solids into one'], SUBTRACT: [(api) => booleanCmd(api, 'subtract'), 'Subtracts solids from other solids'],
    INTERSECT: [(api) => booleanCmd(api, 'intersect'), 'Keeps only the common volume of solids'], SLICE: [SLICE, 'Cuts solids with a plane or a surface'],
    FILLETEDGE: [FILLETEDGE, 'Rounds (fillets) the edges of a solid you pick'], CHAMFEREDGE: [CHAMFEREDGE, 'Bevels (chamfers) the edges of a solid you pick'],
    LOFT: [LOFTCMD, 'Creates a 3D solid by lofting through 2 or more cross-section profiles'], SHELL: [SHELLCMD, 'Hollows a 3D solid to a wall thickness; click the faces to leave open'],
    '3DMOVE': [MOVE3D, 'Moves objects in 3D (x,y,z)'], '3DROTATE': [ROTATE3D, 'Rotates objects about the X, Y or Z axis'], MIRROR3D: [MIRROR3D, 'Mirrors objects about any plane'],
    IMPRINT: [function* (api) {
      const r = yield req('entity', 'Select a 3D solid'); if (!r || !r.id) return;
      const sol = api.get(r.id);
      if (!isSolidEnt(sol)) { api.log('Select a 3D solid.'); return; }
      const ids = yield* Commands.selectObjects(api, 'Select closed objects to imprint onto the solid'); if (!ids) return;
      let count = 0;
      for (const id of ids) {
        if (id === sol.id) continue;
        const c = api.get(id); if (!c || c.type === 'solid') continue;
        if (window.Kernel && Kernel.hasBrep(sol)) {
          const ex = Kernel.attempt('imprint', () => {
            const s0 = Kernel.shapeOf(sol);
            let f = Kernel.faceOf(c);
            if (!f) throw new Error('imprint object must form a closed profile on the solid');
            if (Ent.hasPlane && Ent.hasPlane(c)) f = Kernel.transformed(f, planeMat(c.plane));
            const n = Ent.hasPlane && Ent.hasPlane(c) ? planeNormal3(c.plane) : [0, 0, 1];
            const eps = Math.max(1e-3, Math.abs(Kernel.massProps(s0).volume) ** (1 / 3) * 0.005);
            const cut = Kernel.extrudeDir(f.translate([-n[0] * eps, -n[1] * eps, -n[2] * eps]), [n[0] * 2 * eps, n[1] * 2 * eps, n[2] * 2 * eps]);
            return Kernel.toEnt(s0.fuse(cut), sol.kind || 'Solid');
          });
          if (ex) { api.replace(sol.id, { ...ex, ...keepProps(sol, true) }); count++; continue; }
        }
        api.log('IMPRINT: object did not form an exact closed profile intersecting the solid face.', 'muted');
      }
      if (count) api.log(`${count} profile(s) imprinted onto the solid.`);
    }, 'Imprints geometry onto a 3D solid'],
    MASSPROP: [MASSPROP, 'Volume, mass, centroid, moments of inertia of solids'], DENSITY: [DENSITY, 'Sets the density used by MASSPROP'],
    STLOUT: [STLOUT, 'Exports solids to a binary STL file (3D printing)'], FLATSHOT: [FLATSHOT, 'Creates a 2D drawing (block) of the solids as seen in the current view, with hidden lines'],
    '-VIEW': [VIEWCMD, 'Sets a standard 3D view (Top, Front, SE Isometric…)'], VSCURRENT: [VSCURRENT, 'Sets the visual style (Wireframe, Hidden, Shaded, Conceptual, Realistic…)'],
    PERSPECTIVE: [PERSPECTIVE, 'Switches between parallel and perspective projection'], '3DORBIT': [ORBIT3D, 'Rotates the 3D view with the mouse'],
    PLAN: [function* () { const u = W().doc.ucs; if (u && u.pl) { const a = u.pl.x, b = u.pl.y; const z = [a.y * (b.z || 0) - (a.z || 0) * b.y, (a.z || 0) * b.x - a.x * (b.z || 0), a.x * b.y - a.y * b.x]; View3D.setDir(z); return; } View3D.setStyle('2D Wireframe'); View3D.setView('Top'); }, 'Looks straight at the current UCS plane; with no tilted UCS, returns to the 2D plan view (Top, 2D Wireframe)'],
  });
  for (const [k, v] of Object.entries(VIEWKEYS)) D['VIEW' + k] = [function* () { View3D.setView(v, { fit: true }); }, `${v} view`];
  Object.assign(A, { EXT: 'EXTRUDE', PP: 'PRESSPULL', REV: 'REVOLVE', UNI: 'UNION', SU: 'SUBTRACT', IN: 'INTERSECT', SL: 'SLICE', '3M': '3DMOVE', '3R': '3DROTATE', '3DO': '3DORBIT', ORBIT: '3DORBIT',
    FIL: 'FILLETEDGE', CHA: 'CHAMFEREDGE', SH: 'SHELL', '3DMIRROR': 'MIRROR3D',
    VS: 'VSCURRENT', CYL: 'CYLINDER', PYR: 'PYRAMID', TOR: 'TORUS', V3D: '-VIEW', SEISO: 'VIEWSEISO', SWISO: 'VIEWSWISO', NEISO: 'VIEWNEISO', NWISO: 'VIEWNWISO', FSHOT: 'FLATSHOT' });

  return { keepProps, removeProfiles, lastHeight: lastH, world, edgeSegs, prims2D, snaps2D, centers, applyAffine, solidEnt, isSolid: isSolidEnt, helixPath, helixPrims, helixTransform, loopOf, pathOf, boolean, flatLines, mmul, rotateAxis, mirrorPlane, translate, I4, transformEnt3D, apply3D, planeMat, planeNormal3, meshOnPlane, xformPt3 };
})();
window.Solid3D = Solid3D;
