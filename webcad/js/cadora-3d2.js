/* Cadora — more 3D commands:
 *   views    VPOINT SHADEMODE VISUALSTYLES CONSTRAINEDORBIT CONTINUOUSORBIT WALKFLY
 *   modeling 3DFACE POLYSOLID 3DALIGN ROTATE3D OFFSETEDGE
 *   surfaces REVSURF TABSURF RULESURF EDGESURF (polygon-mesh surfaces) SURFTAB1 SURFTAB2
 * (UCS is in cadora-plus2.js, TAPER and SEPARATE in cadora-plus4.js, SPOTLIGHT and DISTANTLIGHT in render.js.) */
'use strict';

(() => {
  const W = () => window.WebCAD;
  const P = (x, y) => ({ x, y });
  const req = (type, prompt, o = {}) => ({ type, prompt, ...o });
  const opt = (r) => (r && r.option) || null;
  const isPt = (r) => r && typeof r.x === 'number';
  const f = (v) => Ent.fmt(v);
  const arr = (p) => [p.x, p.y, p.z || 0];
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const len = (a) => Math.hypot(a[0], a[1], a[2]);
  const norm = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  const has3D = () => !!window.View3D;
  const meshEnt = (pm, extra) => CadoraPlus4.meshEntity(pm, 0, extra);

  /* ================= views ================= */
  function* VPOINT(api) {
    if (!has3D()) { api.log('The 3D view is not available.'); return; }
    const r = yield req('point', 'Specify a view point or [Rotate] <0,-1,1>', { options: ['Rotate'], default: { x: 0, y: -1, z: 1 }, noSnap: true, noOrtho: true });
    if (r == null) return;
    if (opt(r) === 'Rotate') {
      const a = yield req('number', 'Enter angle in XY plane from X axis <-90>', { default: -90 }); if (typeof a !== 'number') return;
      const b = yield req('number', 'Enter angle from XY plane <45>', { default: 45 }); if (typeof b !== 'number') return;
      const A = a * Math.PI / 180, B = Math.max(-90, Math.min(90, b)) * Math.PI / 180;
      View3D.setDir([Math.cos(B) * Math.cos(A), Math.cos(B) * Math.sin(A), Math.sin(B)]);
      return;
    }
    const v = isPt(r) ? [r.x, r.y, r.z || 0] : [0, -1, 1];
    if (len(v) < 1e-9) { api.log('The view point cannot be the origin.'); return; }
    View3D.setDir(norm(v));
  }
  function* SHADEMODE(api) {
    if (!has3D()) return;
    const map = { '2D wireframe': '2D Wireframe', '3D wireframe': 'Wireframe', Hidden: 'Hidden', Flat: 'Shaded', Gouraud: 'Shaded', 'fLat+edges': 'Shaded with edges', 'gOuraud+edges': 'Shaded with edges' };
    const k = yield req('keyword', 'Enter option [2D wireframe/3D wireframe/Hidden/Flat/Gouraud/fLat+edges/gOuraud+edges] <3D wireframe>', { options: Object.keys(map), default: { option: '3D wireframe' } });
    View3D.setStyle(map[opt(k) || '3D wireframe']);
  }
  function* CONTINUOUSORBIT(api) {
    if (!has3D()) return;
    if (!View3D.active()) View3D.setDir([1, -1, 0.8]);
    api.log('The view turns by itself. Press ESC or ENTER to stop.', 'muted');
    const step = 1.2 * Math.PI / 180;
    const timer = setInterval(() => {
      const d = View3D.state.dir, c = Math.cos(step), s = Math.sin(step);
      View3D.setDir([d[0] * c - d[1] * s, d[0] * s + d[1] * c, d[2]], true);
    }, 40);
    try { yield req('keyword', 'Press ESC or ENTER to stop', { options: [] }); } finally { clearInterval(timer); }
  }
  function* walkFly(api, mode) {
    if (!has3D()) return;
    if (!View3D.active()) View3D.setDir([1, -1, 0.5]);
    View3D.setPersp(true);
    const walk = mode === 'walk';
    api.log(walk ? 'Walk through the model: you move on the ground plane at a fixed eye height.' : 'Fly through the model: you move along the view direction.', 'muted');
    for (;;) {
      const k = yield req('keyword', 'Enter option [Forward/Back/Left/Right/Up/Down/Turn/eXit] <eXit>', { options: ['Forward', 'Back', 'Left', 'Right', 'Up', 'Down', 'Turn', 'eXit'], default: { option: 'eXit' } });
      const o = opt(k); if (!o || o === 'eXit') return;
      const st = View3D.state, dir = st.dir, up = norm(st.up), tg = st.target, step0 = Math.max(1e-6, st.halfH * 0.4);
      if (o === 'Turn') {
        const a = yield req('number', 'Turn angle in degrees (positive = left) <15>', { default: 15 }); if (typeof a !== 'number') continue;
        const t = a * Math.PI / 180, c = Math.cos(t), s = Math.sin(t);
        const x = norm(cross(up, dir)), nd = add(mul(dir, c), mul(x, s));
        View3D.setDir(norm(nd), true); continue;
      }
      const d = yield req('number', `Distance <${f(step0)}>`, { default: step0 }); if (typeof d !== 'number') continue;
      const look = mul(dir, -1), right = norm(cross(look, up));
      let mv;
      if (walk) {
        /* walk: stay on the ground plane (XY), Up/Down only change the eye height */
        const flat0 = norm([look[0], look[1], 0]), right0 = norm([right[0], right[1], 0]);
        const flat = Math.hypot(flat0[0], flat0[1]) > 1e-9 ? flat0 : [1, 0, 0], fRight = Math.hypot(right0[0], right0[1]) > 1e-9 ? right0 : [0, 1, 0];
        mv = { Forward: mul(flat, d), Back: mul(flat, -d), Right: mul(fRight, d), Left: mul(fRight, -d), Up: [0, 0, d], Down: [0, 0, -d] }[o];
      } else {
        mv = { Forward: mul(look, d), Back: mul(look, -d), Right: mul(right, d), Left: mul(right, -d), Up: mul(up, d), Down: mul(up, -d) }[o];
      }
      View3D.setState({ target: { x: tg[0] + mv[0], y: tg[1] + mv[1], z: tg[2] + mv[2] } });
    }
  }
  function* WALKFLY(api) { yield* walkFly(api, 'fly'); }
  function* WALK3D(api) { yield* walkFly(api, 'walk'); }
  function* FLY3D(api) { yield* walkFly(api, 'fly'); }

  /* ================= 3DFACE ================= */
  function* FACE3D(api) {
    const pt = function* (label, o = {}) { return yield req('point', label, { noOrtho: true, ...o }); };
    let p1 = yield* pt('Specify first point'); if (!isPt(p1)) return;
    let p2 = yield* pt('Specify second point', { base: p1 }); if (!isPt(p2)) return;
    let n = 0;
    for (;;) {
      const p3 = yield* pt(n ? 'Specify third point or <exit>' : 'Specify third point or <exit>', { base: p2 }); if (!isPt(p3)) break;
      const p4 = yield* pt('Specify fourth point or <create three-sided face>', { base: p3 });
      const q = isPt(p4) ? [p1, p2, p3, p4] : [p1, p2, p3];
      api.add(meshEnt({ v: q.map(arr), f: [q.map((_, i) => i)] }, { kind: '3D face' }));
      n++;
      if (!isPt(p4)) break;
      p1 = p4; p2 = p3;   // the next face continues from the last edge
    }
    api.log(`${n} 3D face(s) created.`);
  }

  /* ================= POLYSOLID ================= */
  const signedArea = (l) => { let s = 0; for (let i = 0; i < l.length; i++) { const a = l[i], b = l[(i + 1) % l.length]; s += a[0] * b[1] - b[0] * a[1]; } return s / 2; };
  function offsetPath(pts, d, closed) {   // mitered offset of a polyline to its left by d
    const n = pts.length, out = [];
    const nrm = (a, b) => { const x = b[0] - a[0], y = b[1] - a[1], L = Math.hypot(x, y) || 1; return [-y / L, x / L]; };
    for (let i = 0; i < n; i++) {
      const hasPrev = closed || i > 0, hasNext = closed || i < n - 1;
      const a = pts[(i + n - 1) % n], b = pts[i], c = pts[(i + 1) % n];
      const n1 = hasPrev ? nrm(a, b) : null, n2 = hasNext ? nrm(b, c) : null;
      if (n1 && n2) {
        const m = [n1[0] + n2[0], n1[1] + n2[1]], k = 1 + (n1[0] * n2[0] + n1[1] * n2[1]);
        const s = Math.min(1 / Math.max(k, 0.2), 5);
        out.push([b[0] + m[0] * s * d, b[1] + m[1] * s * d]);
      } else { const nn = n1 || n2; out.push([b[0] + nn[0] * d, b[1] + nn[1] * d]); }
    }
    return out;
  }
  function* POLYSOLID(api) {
    const S = api.S;
    let h = S.psHeight || 4, w = S.psWidth || 0.25, just = S.psJustify || 'Center';
    const u = W().doc.ucs, ucsPl = u && u.pl ? u.pl : null;
    let pts3 = null, closed = false;
    const psPrompt = () => `Specify start point or [Object/Height/Width/Justify] <Object> (H ${f(h)}, W ${f(w)}, ${just})`;
    const first = yield req('point', psPrompt(), { options: ['Object', 'Height', 'Width', 'Justify'], default: { option: 'Object' } });
    if (first == null) return;
    let cur = first;
    for (;;) {
      if (opt(cur) === 'Height') { const v = yield req('distance', `Specify height <${f(h)}>`, { default: h }); if (typeof v === 'number' && v > 0) h = v; }
      else if (opt(cur) === 'Width') { const v = yield req('distance', `Specify width <${f(w)}>`, { default: w }); if (typeof v === 'number' && v > 0) w = v; }
      else if (opt(cur) === 'Justify') { const j = yield req('keyword', `Enter justification [Left/Center/Right] <${just}>`, { options: ['Left', 'Center', 'Right'], default: { option: just } }); if (opt(j)) just = opt(j); }
      else break;
      cur = yield req('point', psPrompt(), { options: ['Object', 'Height', 'Width', 'Justify'], default: { option: 'Object' } });
      if (cur == null) return;
    }
    if (opt(cur) === 'Object' || !isPt(cur)) {
      const pick = yield req('entity', 'Select object to convert to a polysolid'); if (!pick || !pick.id) return;
      const e = api.get(pick.id), pa = e && Solid3D.pathOf(e, 48);
      if (!pa) { api.log('Select a line, polyline, arc or circle.'); return; }
      pts3 = pa.pts; closed = pa.closed;
      if (closed && pts3.length > 2 && len(sub(pts3[0], pts3[pts3.length - 1])) < 1e-9) pts3 = pts3.slice(0, -1);
      api.remove(pick.id);
    } else {
      pts3 = [arr(cur)];
      for (;;) {
        api.preview = (c) => [{ type: 'poly3d', pts: [...pts3.map((q) => ({ x: q[0], y: q[1], z: q[2] })), { x: c.x, y: c.y, z: c.z || 0 }] }];
        const p = yield req('point', 'Specify next point or [Close/Undo]', { options: ['Close', 'Undo'], base: { x: pts3[pts3.length - 1][0], y: pts3[pts3.length - 1][1], z: pts3[pts3.length - 1][2] } });
        api.preview = null;
        if (opt(p) === 'Close') { if (pts3.length >= 3) closed = true; break; }
        if (opt(p) === 'Undo') { if (pts3.length > 1) pts3.pop(); continue; }
        if (!isPt(p)) break;
        pts3.push(arr(p));
      }
    }
    if (pts3.length < 2) return;
    S.psHeight = h; S.psWidth = w; S.psJustify = just;
    // work in the plane of the first points: the UCS plane if one is set, else the horizontal plane through the start
    const pl = ucsPl ? { o: ucsPl.o, x: ucsPl.x, y: ucsPl.y } : { o: { x: 0, y: 0, z: pts3[0][2] }, x: { x: 1, y: 0, z: 0 }, y: { x: 0, y: 1, z: 0 } };
    const loc = pts3.map((q) => { const l = Ent.planeFrom3D(pl, { x: q[0], y: q[1], z: q[2] }); return [l.x, l.y]; });
    const dL = just === 'Left' ? 0 : just === 'Right' ? -w : -w / 2;
    const dR = just === 'Left' ? w : just === 'Right' ? 0 : w / 2;
    let mesh;
    if (closed) {
      let outer = offsetPath(loc, dR, true), inner = offsetPath(loc, dL, true);
      if (signedArea(outer) < 0) outer.reverse();
      if (signedArea(inner) < 0) inner.reverse();
      if (Math.abs(signedArea(inner)) > Math.abs(signedArea(outer))) [outer, inner] = [inner, outer];
      mesh = CSG3.boolean('subtract', CSG3.extrude(outer, 0, h, 0), CSG3.extrude(inner, -h * 0.01, h * 1.02, 0));
    } else {
      const left = offsetPath(loc, dR, false), right = offsetPath(loc, dL, false).reverse();
      let loop = [...left, ...right];
      if (signedArea(loop) < 0) loop.reverse();
      mesh = CSG3.extrude(loop, 0, h, 0);
    }
    api.add(Solid3D.solidEnt(Solid3D.meshOnPlane(mesh, pl), 'Polysolid', { polysolid: { h, w } }));
    api.log(`Polysolid created (height ${f(h)}, width ${f(w)}).`);
  }

  /* ================= 3DALIGN and ROTATE3D ================= */
  const frameMat = (o, x, y, z) => [x[0], x[1], x[2], 0, y[0], y[1], y[2], 0, z[0], z[1], z[2], 0, o[0], o[1], o[2], 1];
  const rigidInv = (M) => {
    const r = [M[0], M[4], M[8], M[1], M[5], M[9], M[2], M[6], M[10]];   // transpose of the 3x3
    const t = [M[12], M[13], M[14]];
    return [r[0], r[3], r[6], 0, r[1], r[4], r[7], 0, r[2], r[5], r[8], 0, -(r[0] * t[0] + r[1] * t[1] + r[2] * t[2]), -(r[3] * t[0] + r[4] * t[1] + r[5] * t[2]), -(r[6] * t[0] + r[7] * t[1] + r[8] * t[2]), 1];
  };
  function turnVectorTo(a, b) {   // 4x4 rotation (about the origin) taking unit vector a to unit vector b by the shortest way
    const c = dot(a, b);
    if (c > 1 - 1e-12) return Solid3D.I4;
    let ax = cross(a, b);
    if (len(ax) < 1e-9) { ax = Math.abs(a[0]) < 0.9 ? cross(a, [1, 0, 0]) : cross(a, [0, 1, 0]); }
    return Solid3D.rotateAxis([0, 0, 0], norm(ax), Math.acos(Math.max(-1, Math.min(1, c))));
  }
  function* ALIGN3D(api) {
    const ids = yield* Commands.selectObjects(api, 'Select objects to align'); if (!ids) return;
    const src = [], dst = [];
    for (let i = 1; i <= 3; i++) {
      const s = yield req('point', i === 1 ? 'Specify first source point' : `Specify ${i === 2 ? 'second' : 'third'} source point or <continue>`, { noOrtho: true });
      if (!isPt(s)) { if (i === 1) return; break; }
      src.push(arr(s));
      const d = yield req('point', `Specify ${['first', 'second', 'third'][i - 1]} destination point`, { noOrtho: true, base: s });
      if (!isPt(d)) return;
      dst.push(arr(d));
    }
    const I = Solid3D.I4, T = Solid3D.translate, mm = Solid3D.mmul;
    let M;
    if (src.length === 1) M = T(dst[0][0] - src[0][0], dst[0][1] - src[0][1], dst[0][2] - src[0][2]);
    else if (src.length === 2) {
      const a = norm(sub(src[1], src[0])), b = norm(sub(dst[1], dst[0]));
      if (len(sub(src[1], src[0])) < 1e-9 || len(sub(dst[1], dst[0])) < 1e-9) { api.log('The two points of a pair must be different.'); return; }
      const R = turnVectorTo(a, b);
      M = mm(T(dst[0][0], dst[0][1], dst[0][2]), mm(R, T(-src[0][0], -src[0][1], -src[0][2])));
    } else {
      const fr = (p) => { const x = norm(sub(p[1], p[0])), w = sub(p[2], p[0]), z = cross(x, w); if (len(z) < 1e-9) return null; const zn = norm(z); return frameMat(p[0], x, cross(zn, x), zn); };
      const A = fr(src), B = fr(dst);
      if (!A || !B) { api.log('The three points of a set must not lie on one line.'); return; }
      M = mm(B, rigidInv(A));
    }
    const orig = ids.map((id) => api.get(id));
    Solid3D.apply3D(api, ids, M, null);
    api.log(`${orig.length} object(s) aligned.`);
  }
  function* ROTATE3D(api) {
    const ids = yield* Commands.selectObjects(api, 'Select objects to rotate'); if (!ids) return;
    const S = api.S;
    const first = yield req('point', 'Specify first point on axis or define axis by [Last/View/Xaxis/Yaxis/Zaxis/2points] <2points>', { options: ['Last', 'View', 'Xaxis', 'Yaxis', 'Zaxis', '2points'], default: { option: '2points' }, noOrtho: true });
    if (first == null) return;
    let p0, ax, o = opt(first);
    if (o === 'Last') { if (!S.lastRotAxis) { api.log('No previous axis.'); return; } p0 = S.lastRotAxis.p; ax = S.lastRotAxis.a; }
    else if (o === 'Xaxis' || o === 'Yaxis' || o === 'Zaxis' || o === 'View') {
      const q = yield req('point', `Specify a point on the ${o === 'View' ? 'view direction axis' : o}`, { noOrtho: true }); if (!isPt(q)) return;
      p0 = arr(q);
      ax = o === 'Xaxis' ? [1, 0, 0] : o === 'Yaxis' ? [0, 1, 0] : o === 'Zaxis' ? [0, 0, 1] : (has3D() && View3D.active() ? View3D.state.dir : [0, 0, 1]);
    } else {
      const a = isPt(first) ? first : (yield req('point', 'Specify first point on axis', { noOrtho: true })); if (!isPt(a)) return;
      const b = yield req('point', 'Specify second point on axis', { base: a, noOrtho: true }); if (!isPt(b)) return;
      p0 = arr(a); ax = sub(arr(b), arr(a));
      if (len(ax) < 1e-9) { api.log('The two points must be different.'); return; }
    }
    ax = norm(ax);
    S.lastRotAxis = { p: p0, a: ax };
    const orig = ids.map((id) => api.get(id));
    const isZ = Math.abs(ax[2]) > 1 - 1e-12;
    const Mof = (deg) => Solid3D.rotateAxis(p0, ax, G.rad(deg));
    const m2 = (deg) => (isZ ? G.mRotate(P(p0[0], p0[1]), G.rad(ax[2] > 0 ? deg : -deg)) : null);
    const a = yield req('number', 'Specify rotation angle in degrees', { default: 90 }); if (typeof a !== 'number') return;
    Solid3D.apply3D(api, ids, Mof(a), m2(a));
    api.log(`${orig.length} object(s) rotated ${f(a)}° about the axis.`);
  }

  /* ================= OFFSETEDGE ================= */
  function chainEdges(edges) {   // edges are polylines of [x,y,z]; join them end to end into one loop
    const tol = 1e-6, same = (a, b) => len(sub(a, b)) < tol;
    const rest = edges.map((e) => e.slice()).filter((e) => e.length > 1);
    if (!rest.length) return [];
    let loop = rest.shift();
    for (let guard = 0; rest.length && guard < 1000; guard++) {
      const end = loop[loop.length - 1];
      const i = rest.findIndex((e) => same(e[0], end) || same(e[e.length - 1], end));
      if (i < 0) break;
      const e = rest.splice(i, 1)[0];
      loop = loop.concat(same(e[0], end) ? e.slice(1) : e.slice(0, -1).reverse());
    }
    if (loop.length > 2 && same(loop[0], loop[loop.length - 1])) loop.pop();
    return loop;
  }
  function* OFFSETEDGE(api) {
    if (!window.Kernel || !Kernel.ok || !Kernel.ok()) { api.log('OFFSETEDGE needs an exact 3D solid and the 3D kernel; make a solid in a 3D view first.'); return; }
    const p = yield req('point', 'Select a point on a flat face', { noSnap: true }); if (!isPt(p)) return;
    const st = has3D() && View3D.active() ? View3D.state : null;
    let hit = null, shape = null, solid = null;
    for (const e of api.allEntities()) {
      if (e.type !== 'solid' || e.surface || e.isMesh || !Kernel.hasBrep(e)) continue;
      try { shape = Kernel.shapeOf(e); hit = Kernel.planarFaceAt(shape, arr(p), st ? st.dir : null); } catch (x) { hit = null; }
      if (hit) { solid = e; break; }
    }
    if (!hit) { api.log('No flat face of an exact solid at that point.'); return; }
    const fi = Kernel.faceAt(shape, arr(p));
    const loop3 = chainEdges(Kernel.faceOutline(shape, fi.index));
    if (loop3.length < 3) { api.log('The outline of that face could not be read.'); return; }
    const n = norm(hit.n), x0 = Math.abs(n[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
    const xa = norm(sub(x0, mul(n, dot(x0, n)))), ya = cross(n, xa), o = loop3[0];
    const pl = { o: { x: o[0], y: o[1], z: o[2] }, x: { x: xa[0], y: xa[1], z: xa[2] }, y: { x: ya[0], y: ya[1], z: ya[2] } };
    let loc = loop3.map((q) => { const l = Ent.planeFrom3D(pl, { x: q[0], y: q[1], z: q[2] }); return [l.x, l.y]; });
    if (signedArea(loc) < 0) loc.reverse();
    const d = yield req('distance', 'Specify offset distance (positive = outward, negative = inward) <5>', { default: 5 }); if (typeof d !== 'number' || Math.abs(d) < 1e-12) return;
    const off = CSG3.offsetLoop(loc, d);
    api.add({ type: 'pline', closed: true, pts: off.map(([x, y]) => P(x, y)), plane: pl });
    api.log('Offset curve created on the face.');
    void solid;
  }

  /* ================= surfaces (polygon meshes) ================= */
  const surfTab = (api, k) => Math.max(2, Math.min(200, Math.round(api.S['surftab' + k] || (k === 1 ? 24 : 16))));
  function curveOf(api, id) {
    const e = api.get(id), pa = e && Solid3D.pathOf(e, 64);
    if (!pa || pa.pts.length < 2) return null;
    let pts = pa.pts.map((q) => q.slice());
    if (pa.closed && len(sub(pts[0], pts[pts.length - 1])) > 1e-9) pts.push(pts[0].slice());
    return { pts, closed: !!pa.closed };
  }
  function resample(pts, n) {   // n+1 points evenly spaced along the polyline
    const cum = [0];
    for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + len(sub(pts[i], pts[i - 1])));
    const L = cum[cum.length - 1] || 1, out = [];
    for (let k = 0; k <= n; k++) {
      const t = L * k / n; let i = 1;
      while (i < cum.length - 1 && cum[i] < t) i++;
      const seg = cum[i] - cum[i - 1] || 1, u = Math.max(0, Math.min(1, (t - cum[i - 1]) / seg));
      out.push(add(pts[i - 1], mul(sub(pts[i], pts[i - 1]), u)));
    }
    return out;
  }
  function gridMesh(g, wrapU) {   // g[i][j]: (rows i, columns j); quads between neighbours; wrapU joins the last row to the first
    const v = [], fcs = [], R = g.length, C = g[0].length;
    for (const row of g) for (const q of row) v.push(q);
    const rows = wrapU ? R : R - 1;
    for (let i = 0; i < rows; i++) for (let j = 0; j < C - 1; j++) {
      const i2 = (i + 1) % R;
      fcs.push([i * C + j, i2 * C + j, i2 * C + j + 1, i * C + j + 1]);
    }
    return { v, f: fcs };
  }
  function* pickCurve(api, prompt) {
    const r = yield req('entity', prompt); if (!r || !r.id) return null;
    const c = curveOf(api, r.id);
    if (!c) { api.log('Select a line, arc, circle, polyline, ellipse or spline.'); return null; }
    return { ...c, id: r.id };
  }
  function* REVSURF(api) {
    const pc = yield* pickCurve(api, 'Select object to revolve'); if (!pc) return;
    const ar = yield req('entity', 'Select object that defines the axis of revolution (a line)'); if (!ar || !ar.id) return;
    const ac = curveOf(api, ar.id); if (!ac) return;
    const a0 = ac.pts[0], a1 = ac.pts[ac.pts.length - 1];
    if (len(sub(a1, a0)) < 1e-9) { api.log('The axis must have a length.'); return; }
    const ax = norm(sub(a1, a0));
    const sa = yield req('number', 'Specify start angle <0>', { default: 0 }); if (typeof sa !== 'number') return;
    const ia = yield req('number', 'Specify included angle (+=ccw, -=cw) <360>', { default: 360 }); if (typeof ia !== 'number' || Math.abs(ia) < 1e-9) return;
    const nA = surfTab(api, 1), nP = surfTab(api, 2), full = Math.abs(Math.abs(ia) - 360) < 1e-9;
    const prof = resample(pc.pts, nP), cols = full ? nA : nA + 1, g = [];
    for (let i = 0; i < cols; i++) {
      const M = Solid3D.rotateAxis(a0, ax, G.rad(sa + ia * i / nA));
      g.push(prof.map((q) => { const w = Solid3D.xformPt3(M, { x: q[0], y: q[1], z: q[2] }); return [w.x, w.y, w.z]; }));
    }
    api.add(meshEnt(gridMesh(g, full), { surfKind: 'REVSURF' }));
    api.log(`Revolved surface created (${nA} × ${nP}). SURFTAB1 and SURFTAB2 set the density.`);
  }
  function* TABSURF(api) {
    const pc = yield* pickCurve(api, 'Select object for path curve'); if (!pc) return;
    const dr = yield req('entity', 'Select object for direction vector (a line)'); if (!dr || !dr.id) return;
    const dc = curveOf(api, dr.id); if (!dc) return;
    const dv = sub(dc.pts[dc.pts.length - 1], dc.pts[0]);
    if (len(dv) < 1e-9) { api.log('The direction vector must have a length.'); return; }
    const n = surfTab(api, 1), prof = resample(pc.pts, n);
    api.add(meshEnt(gridMesh([prof, prof.map((q) => add(q, dv))], false), { surfKind: 'TABSURF' }));
    api.log('Tabulated surface created.');
  }
  function* RULESURF(api) {
    const c1 = yield* pickCurve(api, 'Select first defining curve'); if (!c1) return;
    const c2 = yield* pickCurve(api, 'Select second defining curve'); if (!c2) return;
    if (c1.closed !== c2.closed) { api.log('Both curves must be open or both closed.'); return; }
    const n = surfTab(api, 1);
    api.add(meshEnt(gridMesh([resample(c1.pts, n), resample(c2.pts, n)], false), { surfKind: 'RULESURF' }));
    api.log('Ruled surface created.');
  }
  function* EDGESURF(api) {
    const es = [];
    for (let i = 1; i <= 4; i++) { const c = yield* pickCurve(api, `Select surface edge ${i}`); if (!c) return; es.push(c); }
    const tol = 1e-6 + Math.max(...es.map((c) => len(sub(c.pts[0], c.pts[c.pts.length - 1])))) * 1e-6, same = (a, b) => len(sub(a, b)) <= tol * 1000;
    // put the four edges in a loop, turning them around where needed
    const rest = es.slice(), ring = [rest.shift().pts.slice()];
    while (rest.length) {
      const end = ring[ring.length - 1][ring[ring.length - 1].length - 1];
      const i = rest.findIndex((c) => same(c.pts[0], end) || same(c.pts[c.pts.length - 1], end));
      if (i < 0) { api.log('The four edges must meet end to end at their corners.'); return; }
      const c = rest.splice(i, 1)[0];
      ring.push(same(c.pts[0], end) ? c.pts.slice() : c.pts.slice().reverse());
    }
    if (!same(ring[3][ring[3].length - 1], ring[0][0])) { api.log('The four edges must form a closed loop.'); return; }
    const n = surfTab(api, 1), m = surfTab(api, 2);
    const e1 = resample(ring[0], n), e2 = resample(ring[1], m), e3 = resample(ring[2], n), e4 = resample(ring[3], m);
    const P00 = e1[0], P10 = e1[n], P11 = e3[0], P01 = e3[n];
    const g = [];
    for (let j = 0; j <= m; j++) {
      const v = j / m, row = [];
      for (let i = 0; i <= n; i++) {
        const u = i / n;
        const c0 = e1[i], c1 = e3[n - i], d0 = e4[m - j], d1 = e2[j];
        const q = [0, 1, 2].map((k) => (1 - v) * c0[k] + v * c1[k] + (1 - u) * d0[k] + u * d1[k]
          - ((1 - u) * (1 - v) * P00[k] + u * (1 - v) * P10[k] + (1 - u) * v * P01[k] + u * v * P11[k]));
        row.push(q);
      }
      g.push(row);
    }
    api.add(meshEnt(gridMesh(g, false), { surfKind: 'EDGESURF' }));
    api.log('Coons surface patch created.');
  }
  const surftabCmd = (k) => function* (api) {
    const cur = surfTab(api, k);
    const v = yield req('number', `Enter new value for SURFTAB${k} <${cur}>`, { default: cur });
    if (typeof v === 'number' && v >= 2 && v <= 200) { api.S['surftab' + k] = Math.round(v); api.log(`SURFTAB${k} = ${Math.round(v)}`); }
  };

  /* ================= register ================= */
  Object.assign(Commands.defs, {
    VPOINT: [VPOINT, 'Sets the 3D viewing direction from a point or two angles'],
    SHADEMODE: [SHADEMODE, 'Sets the shading of the 3D view (wireframe, hidden, flat, gouraud, with edges)'],
    VIEWCUBESETTINGS: [function* () { if (window.View3D) View3D.openCubeSettings(); }, 'Opens the Orientation Cube settings: position, size, opacity and behaviour'],
    VISUALSTYLES: [function* (api) { yield* Commands.defs.VSCURRENT[0](api); }, 'Sets the visual style of the 3D view'],
    CONSTRAINEDORBIT: [function* (api) { yield* Commands.defs['3DORBIT'][0](api); }, 'Rotates the 3D view around the model (kept upright)'],
    CONTINUOUSORBIT: [CONTINUOUSORBIT, 'Turns the 3D view round the model by itself until you press Esc'],
    WALKFLY: [WALKFLY, 'Moves the camera through the model step by step: forward, back, sideways, up, down, turn'],
    '3DWALK': [WALK3D, 'Walks through the model on the ground plane at a fixed eye height'],
    '3DFLY': [FLY3D, 'Flies through the model freely along the view direction'],
    '3DFACE': [FACE3D, 'Creates a flat three- or four-sided surface in space'],
    POLYSOLID: [POLYSOLID, 'Creates a wall-like solid of a given width and height along a path'],
    '3DALIGN': [ALIGN3D, 'Aligns objects with other objects in 3D using one, two or three pairs of points'],
    ROTATE3D: [ROTATE3D, 'Rotates objects about any axis in 3D (two points, X, Y, Z, view or last axis)'],
    OFFSETEDGE: [OFFSETEDGE, 'Draws a closed curve offset from the edge of a flat face of a 3D solid'],
    REVSURF: [REVSURF, 'Creates a mesh surface by revolving a curve about an axis'],
    TABSURF: [TABSURF, 'Creates a mesh surface by sweeping a curve along a direction vector'],
    RULESURF: [RULESURF, 'Creates a mesh surface between two curves'],
    EDGESURF: [EDGESURF, 'Creates a Coons surface patch from four edges that meet at their ends'],
    SURFTAB1: [surftabCmd(1), 'Mesh density of RULESURF, TABSURF, REVSURF (around) and EDGESURF'],
    SURFTAB2: [surftabCmd(2), 'Mesh density of REVSURF (along the curve) and EDGESURF'],
  });
  Object.assign(Commands.aliases, { VP: 'VPOINT', '3F': '3DFACE', PSOLID: 'POLYSOLID', '3AL': '3DALIGN', R3D: 'ROTATE3D', COORBIT: 'CONTINUOUSORBIT' });
})();
