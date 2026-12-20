/* Cadora — CV (NURBS) surfaces: NURBSSURF, CONVTONURBS, CVEDIT, CVREBUILD, CVSHOW/CVHIDE;
 * mesh editing: MESHEXTRUDE, MESHCREASE/MESHUNCREASE, MESHMERGE, MESHCOLLAPSE;
 * REFEDIT/REFCLOSE (edit a block reference in place), DWGCOMPARE (compare two open drawings) and
 * PLOTSTYLE (colour-dependent plot style tables used by PLOT and PUBLISH). */
'use strict';

(() => {
  const W = () => window.WebCAD;
  const P = (x, y) => ({ x, y });
  const req = (type, prompt, o = {}) => ({ type, prompt, ...o });
  const opt = (r) => (r && r.option) || null;
  const isPt = (r) => r && typeof r.x === 'number';
  const f = (v) => Ent.fmt(v);
  const keep = (src) => { const o = {}; for (const k of ['layer', 'color', 'lt', 'lw', 'material']) if (src && src[k] != null) o[k] = src[k]; return o; };
  const A4 = () => window.CadoraPlus4;
  const P3 = (p) => [p.x, p.y, p.z || 0];

  /* ================= CV surfaces (clamped cubic B-spline patches) ================= */
  function basis(n, deg, t) {   // n control points, clamped uniform knots; returns weights
    const p = Math.min(deg, n - 1), m = n + p + 1, U = [];
    for (let i = 0; i < m; i++) U.push(i <= p ? 0 : i >= n ? 1 : (i - p) / (n - p));
    const N = new Array(n).fill(0);
    if (t >= 1) { N[n - 1] = 1; return N; }
    let span = p; while (span < n - 1 && t >= U[span + 1]) span++;
    const Nb = new Array(p + 1).fill(0); Nb[0] = 1;
    const left = [], right = [];
    for (let j = 1; j <= p; j++) {
      left[j] = t - U[span + 1 - j]; right[j] = U[span + j] - t;
      let saved = 0;
      for (let r = 0; r < j; r++) { const tmp = Nb[r] / (right[r + 1] + left[j - r] || 1); Nb[r] = saved + right[r + 1] * tmp; saved = left[j - r] * tmp; }
      Nb[j] = saved;
    }
    for (let j = 0; j <= p; j++) N[span - p + j] = Nb[j];
    return N;
  }
  function evalCV(cv, u, v) {
    const Nu = basis(cv.nu, 3, u), Nv = basis(cv.nv, 3, v), out = [0, 0, 0];
    for (let j = 0; j < cv.nv; j++) { if (!Nv[j]) continue; for (let i = 0; i < cv.nu; i++) { const w = Nu[i] * Nv[j]; if (!w) continue; const q = cv.pts[j * cv.nu + i]; out[0] += w * q[0]; out[1] += w * q[1]; out[2] += w * q[2]; } }
    return out;
  }
  function cvEntity(cv, show, extra = {}) {
    const R = Math.max(12, Math.min(48, 6 * Math.max(cv.nu, cv.nv))), v = [], t = [], edges = [];
    for (let j = 0; j <= R; j++) for (let i = 0; i <= R; i++) v.push(...evalCV(cv, i / R, j / R));
    for (let j = 0; j < R; j++) for (let i = 0; i < R; i++) { const a = j * (R + 1) + i, b = a + 1, c = a + R + 2, d = a + R + 1; t.push(a, b, c, a, c, d); }
    const seg = (p, q) => edges.push(...p, ...q);
    // boundary and a few isolines
    const iso = 4;
    for (let k = 0; k <= iso; k++) for (let i = 0; i < R; i++) { seg(evalCV(cv, i / R, k / iso), evalCV(cv, (i + 1) / R, k / iso)); seg(evalCV(cv, k / iso, i / R), evalCV(cv, k / iso, (i + 1) / R)); }
    if (show) for (let j = 0; j < cv.nv; j++) for (let i = 0; i < cv.nu; i++) { const q = cv.pts[j * cv.nu + i]; if (i + 1 < cv.nu) seg(q, cv.pts[j * cv.nu + i + 1]); if (j + 1 < cv.nv) seg(q, cv.pts[(j + 1) * cv.nu + i]); }
    return { type: 'solid', kind: 'NURBS surface', surface: true, cv: { nu: cv.nu, nv: cv.nv, pts: cv.pts.map((q) => q.slice()) }, cvShow: !!show, mesh: { v, t }, edges, ...extra };
  }
  function* NURBSSURF(api) {
    const a = yield req('point', 'Specify first corner'); if (!isPt(a)) return;
    const wp = (window.View3D && View3D.active && View3D.active() && View3D.workingPlane) ? View3D.workingPlane() : null;
    const toL = (q) => (wp && Ent.planeFrom3D ? Ent.planeFrom3D(wp, q) : P(q.x, q.y));
    const aL = toL(a);
    api.preview = (c) => { const cL = toL(c); return [{ type: 'pline', closed: true, pts: [P(aL.x, aL.y), P(cL.x, aL.y), P(cL.x, cL.y), P(aL.x, cL.y)], plane: wp || undefined }]; };
    const b = yield req('point', 'Specify other corner', { base: a, noOrtho: true }); api.preview = null; if (!isPt(b)) return;
    const nu = yield req('number', 'Number of control vertices in U <4>', { default: 4 }); if (nu == null) return;
    const nv = yield req('number', 'Number of control vertices in V <4>', { default: 4 }); if (nv == null) return;
    const U = Math.max(2, Math.min(20, Math.round(typeof nu === 'number' ? nu : 4))), V = Math.max(2, Math.min(20, Math.round(typeof nv === 'number' ? nv : 4)));
    const bL = toL(b), pts = [];
    for (let j = 0; j < V; j++) for (let i = 0; i < U; i++) {
      const u = aL.x + (bL.x - aL.x) * i / (U - 1), v = aL.y + (bL.y - aL.y) * j / (V - 1);
      if (wp && Ent.planeTo3D) { const w = Ent.planeTo3D(wp, { x: u, y: v }); pts.push([w.x, w.y, w.z || 0]); }
      else pts.push([u, v, (a.z || 0) + ((b.z || 0) - (a.z || 0)) * j / (V - 1)]);
    }
    api.add(cvEntity({ nu: U, nv: V, pts }, true));
    api.log(`NURBS surface with ${U} x ${V} control vertices created. CVEDIT moves the control vertices.`);
  }
  /* surface (brep or mesh) -> CV surface fitted over its best plane (height-field surfaces) */
  function fitCV(e, nu, nv) {
    const m = Solid3D.world(e), V = [];
    for (let i = 0; i < m.v.length; i += 3) V.push([m.v[i], m.v[i + 1], m.v[i + 2]]);
    const c = V.reduce((s, q) => [s[0] + q[0], s[1] + q[1], s[2] + q[2]], [0, 0, 0]).map((x) => x / V.length);
    // normal by the average of triangle normals
    let n = [0, 0, 0];
    for (let i = 0; i < m.t.length; i += 3) { const A = V[m.t[i]], B = V[m.t[i + 1]], C = V[m.t[i + 2]]; const u = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], w = [C[0] - A[0], C[1] - A[1], C[2] - A[2]]; n = [n[0] + u[1] * w[2] - u[2] * w[1], n[1] + u[2] * w[0] - u[0] * w[2], n[2] + u[0] * w[1] - u[1] * w[0]]; }
    let L = Math.hypot(...n); if (L < 1e-12) throw new Error('this surface folds over itself; only surfaces that face one way can be converted');
    n = n.map((x) => x / L);
    const ax = Math.abs(n[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0], dn = ax[0] * n[0] + ax[1] * n[1] + ax[2] * n[2];   // U follows world X where possible
    let ux = [ax[0] - dn * n[0], ax[1] - dn * n[1], ax[2] - dn * n[2]]; L = Math.hypot(...ux); ux = ux.map((x) => x / L);
    const vy = [n[1] * ux[2] - n[2] * ux[1], n[2] * ux[0] - n[0] * ux[2], n[0] * ux[1] - n[1] * ux[0]];
    const loc = (q) => { const d = [q[0] - c[0], q[1] - c[1], q[2] - c[2]]; return [d[0] * ux[0] + d[1] * ux[1] + d[2] * ux[2], d[0] * vy[0] + d[1] * vy[1] + d[2] * vy[2], d[0] * n[0] + d[1] * n[1] + d[2] * n[2]]; };
    const LV = V.map(loc);
    let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity; for (const q of LV) { x1 = Math.min(x1, q[0]); y1 = Math.min(y1, q[1]); x2 = Math.max(x2, q[0]); y2 = Math.max(y2, q[1]); }
    const height = (x, y) => {   // height of the surface above (x,y) in plane coordinates
      for (let i = 0; i < m.t.length; i += 3) {
        const A = LV[m.t[i]], B = LV[m.t[i + 1]], C = LV[m.t[i + 2]];
        const d = (B[1] - C[1]) * (A[0] - C[0]) + (C[0] - B[0]) * (A[1] - C[1]); if (Math.abs(d) < 1e-15) continue;
        const l1 = ((B[1] - C[1]) * (x - C[0]) + (C[0] - B[0]) * (y - C[1])) / d, l2 = ((C[1] - A[1]) * (x - C[0]) + (A[0] - C[0]) * (y - C[1])) / d, l3 = 1 - l1 - l2;
        if (l1 >= -1e-7 && l2 >= -1e-7 && l3 >= -1e-7) return l1 * A[2] + l2 * B[2] + l3 * C[2];
      }
      return null;
    };
    const pts = [], ex = (x2 - x1) * 1e-6, ey = (y2 - y1) * 1e-6;
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const x = x1 + ex + (x2 - x1 - 2 * ex) * i / (nu - 1), y = y1 + ey + (y2 - y1 - 2 * ey) * j / (nv - 1);
      let h = height(x, y);
      if (h == null) throw new Error('the surface is not a single sheet over its plane (e.g. a closed or revolved surface)');
      pts.push([c[0] + x * ux[0] + y * vy[0] + h * n[0], c[1] + x * ux[1] + y * vy[1] + h * n[1], c[2] + x * ux[2] + y * vy[2] + h * n[2]]);
    }
    return { nu, nv, pts };
  }
  function* CONVTONURBS(api) {
    const ids = yield* Commands.selectObjects(api, 'Select surfaces to convert to NURBS'); if (!ids) return;
    let n = 0;
    for (const id of ids) {
      const e = api.get(id); if (!e || !e.surface || e.cv) continue;
      try { api.replace(id, { ...cvEntity(fitCV(e, 6, 6), false), ...keep(e) }); n++; } catch (x) { api.log(`Cannot convert: ${x.message}`, 'err'); }
    }
    api.log(`${n} surface(s) converted to NURBS surfaces (6 x 6 control vertices). CVSHOW shows the control vertices.`);
  }
  function* pickCV(api, prompt) {
    const r = yield req('entity', prompt); if (!r || !r.id) return null;
    const e = api.get(r.id); if (!e || !e.cv) { api.log('Select a NURBS surface (NURBSSURF, CONVTONURBS).'); return null; }
    return e;
  }
  const keepM = (e, out) => { const o = { ...out, ...keep(e) }; if (e && e.m) o.m = e.m.slice(); return o; };
  const cvToWorld = (e, q) => { const M = e && e.m; return M ? [M[0] * q[0] + M[4] * q[1] + M[8] * q[2] + M[12], M[1] * q[0] + M[5] * q[1] + M[9] * q[2] + M[13], M[2] * q[0] + M[6] * q[1] + M[10] * q[2] + M[14]] : q; };
  const invPoint = (e, p) => {
    if (!e || !e.m) return p;
    const M = e.m, tx = p.x - M[12], ty = p.y - M[13], tz = (p.z || 0) - M[14];
    const a00 = M[0], a01 = M[4], a02 = M[8], a10 = M[1], a11 = M[5], a12 = M[9], a20 = M[2], a21 = M[6], a22 = M[10];
    const det = a00 * (a11 * a22 - a12 * a21) - a01 * (a10 * a22 - a12 * a20) + a02 * (a10 * a21 - a11 * a20);
    if (Math.abs(det) < 1e-12) return p;
    return {
      x: (tx * (a11 * a22 - a12 * a21) - a01 * (ty * a22 - a12 * tz) + a02 * (ty * a21 - a11 * tz)) / det,
      y: (a00 * (ty * a22 - a12 * tz) - tx * (a10 * a22 - a12 * a20) + a02 * (a10 * tz - ty * a20)) / det,
      z: (a00 * (a11 * tz - ty * a21) - a01 * (a10 * tz - ty * a20) + tx * (a10 * a21 - a11 * a20)) / det,
    };
  };
  const nearestCV = (cv, p, e) => { let bi = 0, bd = Infinity; cv.pts.forEach((q, i) => { const w = cvToWorld(e, q); const d = p.z != null ? Math.hypot(w[0] - p.x, w[1] - p.y, w[2] - p.z) : Math.hypot(w[0] - p.x, w[1] - p.y); if (d < bd) { bd = d; bi = i; } }); return bi; };
  function* CVEDIT(api) {
    const e0 = yield* pickCV(api, 'Select NURBS surface'); if (!e0) return;
    const id = e0.id, hist = [];
    if (!e0.cvShow) api.replace(id, keepM(e0, cvEntity(e0.cv, true)));
    for (;;) {
      const e = api.get(id), cv = e.cv;
      const r = yield req('point', 'Select a control vertex to move or [Undo/eXit] <eXit>', { options: ['Undo', 'eXit'], noSnap: false });
      if (opt(r) === 'Undo') { if (hist.length) api.replace(id, keepM(e, cvEntity(hist.pop(), true))); continue; }
      if (!isPt(r)) break;
      const k = nearestCV(cv, r, e), wq = cvToWorld(e, cv.pts[k]), base = { x: wq[0], y: wq[1], z: wq[2] };
      api.preview = (c) => { const lp = invPoint(e, c); const pts = cv.pts.map((x) => x.slice()); pts[k] = [lp.x, lp.y, c.z != null ? lp.z : cv.pts[k][2]]; return [keepM(e, cvEntity({ ...cv, pts }, true))]; };
      const to = yield req('point', `Specify new location of control vertex ${k % cv.nu + 1},${Math.floor(k / cv.nu) + 1} (type x,y,z or @dx,dy,dz)`, { base });
      api.preview = null;
      if (!isPt(to)) continue;
      hist.push(cv);
      const lp = invPoint(e, to);
      const pts = cv.pts.map((x) => x.slice()); pts[k] = [lp.x, lp.y, to.z != null ? lp.z : cv.pts[k][2]];
      api.replace(id, keepM(e, cvEntity({ ...cv, pts }, true)));
    }
    api.preview = null;
  }
  function* CVREBUILD(api) {
    const e = yield* pickCV(api, 'Select NURBS surface to rebuild'); if (!e) return;
    const nu = yield req('number', `Control vertices in U <${e.cv.nu}>`, { default: e.cv.nu }); if (typeof nu !== 'number') return;
    const nv = yield req('number', `Control vertices in V <${e.cv.nv}>`, { default: e.cv.nv }); if (typeof nv !== 'number') return;
    const U = Math.max(2, Math.min(30, Math.round(nu))), V = Math.max(2, Math.min(30, Math.round(nv)));
    const pts = []; for (let j = 0; j < V; j++) for (let i = 0; i < U; i++) pts.push(evalCV(e.cv, i / (U - 1), j / (V - 1)));
    api.replace(e.id, keepM(e, cvEntity({ nu: U, nv: V, pts }, e.cvShow)));
    api.log(`Surface rebuilt with ${U} x ${V} control vertices.`);
  }
  function* cvShowCmd(api, show) {
    const ids = yield* Commands.selectObjects(api, `Select NURBS surfaces to ${show ? 'show' : 'hide'} control vertices`); if (!ids) return;
    for (const id of ids) { const e = api.get(id); if (e && e.cv) api.replace(id, keepM(e, cvEntity(e.cv, show))); }
  }
  /* closed mesh around a CV surface of thickness t (for THICKEN) */
  function thickCV(cv, t) {
    const R = 24, top = [], bot = [], nrm = (u, v) => { const h = 1e-4, p = evalCV(cv, u, v), pu = evalCV(cv, Math.min(1, u + h), v), pv = evalCV(cv, u, Math.min(1, v + h)); const su = u + h > 1 ? -1 : 1, sv = v + h > 1 ? -1 : 1; const a = pu.map((x, i) => (x - p[i]) * su), b = pv.map((x, i) => (x - p[i]) * sv); const n = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; const l = Math.hypot(...n) || 1; return n.map((x) => x / l); };
    for (let j = 0; j <= R; j++) for (let i = 0; i <= R; i++) { const u = i / R, v = j / R, p = evalCV(cv, u, v), n = nrm(u, v); top.push(p.map((x, k) => x + n[k] * t)); bot.push(p); }
    const vtx = [...bot, ...top], tri = [], id = (i, j, s) => s * (R + 1) * (R + 1) + j * (R + 1) + i;
    for (let j = 0; j < R; j++) for (let i = 0; i < R; i++) { tri.push(id(i, j, 1), id(i + 1, j, 1), id(i + 1, j + 1, 1), id(i, j, 1), id(i + 1, j + 1, 1), id(i, j + 1, 1)); tri.push(id(i, j, 0), id(i + 1, j + 1, 0), id(i + 1, j, 0), id(i, j, 0), id(i, j + 1, 0), id(i + 1, j + 1, 0)); }
    const side = (a0, a1, b0, b1) => { tri.push(a0, b1, a1, a0, b0, b1); };
    for (let i = 0; i < R; i++) { side(id(i, 0, 0), id(i + 1, 0, 0), id(i, 0, 1), id(i + 1, 0, 1)); side(id(i + 1, R, 0), id(i, R, 0), id(i + 1, R, 1), id(i, R, 1)); }
    for (let j = 0; j < R; j++) { side(id(0, j + 1, 0), id(0, j, 0), id(0, j + 1, 1), id(0, j, 1)); side(id(R, j, 0), id(R, j + 1, 0), id(R, j, 1), id(R, j + 1, 1)); }
    const m = { v: vtx.flat(), t: tri };
    if (CSG3.massProps(m).volume < 0) for (let i = 0; i < m.t.length; i += 3) [m.t[i + 1], m.t[i + 2]] = [m.t[i + 2], m.t[i + 1]];
    return m;
  }
  const origThicken = Commands.defs.THICKEN && Commands.defs.THICKEN[0];
  if (origThicken) {
    Commands.defs.THICKEN[0] = function* (api) {
      const ids = yield* Commands.selectObjects(api, 'Select surfaces to thicken'); if (!ids) return;
      const cvs = ids.map((id) => api.get(id)).filter((e) => e && e.cv);
      const others = ids.filter((id) => !cvs.some((e) => e.id === id));
      if (cvs.length) {
        const t = yield req('distance', `Specify thickness <${f(api.S.thickenT || 2)}>`, { default: api.S.thickenT || 2 }); if (typeof t !== 'number' || Math.abs(t) < 1e-9) return;
        api.S.thickenT = t;
        for (const e of cvs) {
          const wcv = e.m ? { ...e.cv, pts: e.cv.pts.map((q) => cvToWorld(e, q)) } : e.cv;
          const m = thickCV(wcv, t);
          let out = null;
          if (window.Kernel && Kernel.ok()) out = Kernel.attempt('thicken', () => Kernel.toEnt(Kernel.meshToSolid(m), 'Solid'));
          api.add({ ...(out || { type: 'solid', kind: 'Solid', mesh: m }), ...keep(e) });
          if ((api.S.delobj ?? 1) !== 0) api.remove(e.id);
        }
        api.log(`${cvs.length} NURBS surface(s) thickened.`);
        if (!others.length) return;
      }
      api.setSelection(others);
      return yield* origThicken(api);
    };
  }

  /* ================= mesh editing ================= */
  function* pickMeshFace(api, prompt) {
    const r = yield req('entity', 'Select mesh object'); if (!r || !r.id) return null;
    const e = api.get(r.id); if (!e || !e.isMesh || !e.pmesh) { api.log('Select a mesh object (MESH).'); return null; }
    const faces = [];
    for (;;) {
      const p = yield req('point', faces.length ? `${prompt} or <done> (${faces.length})` : prompt, { noSnap: true });
      if (!isPt(p)) break;
      const pm = e.pmesh;
      let bi = -1, bd = Infinity;
      pm.f.forEach((fc, i) => {
        const c0 = fc.reduce((s, k) => [s[0] + pm.v[k][0], s[1] + pm.v[k][1], s[2] + pm.v[k][2]], [0, 0, 0]).map((x) => x / fc.length);
        const c = cvToWorld(e, c0);
        const d = p.z != null ? Math.hypot(c[0] - p.x, c[1] - p.y, c[2] - p.z) : Math.hypot(c[0] - p.x, c[1] - p.y);
        if (d < bd) { bd = d; bi = i; }
      });
      if (bi >= 0 && !faces.includes(bi)) faces.push(bi);
    }
    return faces.length ? { e, faces } : null;
  }
  const faceNormal = (pm, fc) => { let n = [0, 0, 0]; for (let k = 0; k < fc.length; k++) { const a = pm.v[fc[k]], b = pm.v[fc[(k + 1) % fc.length]]; n = [n[0] + (a[1] - b[1]) * (a[2] + b[2]), n[1] + (a[2] - b[2]) * (a[0] + b[0]), n[2] + (a[0] - b[0]) * (a[1] + b[1])]; } const l = Math.hypot(...n) || 1; return n.map((x) => x / l); };
  const replaceMesh = (api, e, pm) => api.replace(e.id, keepM(e, A4().meshEntity(pm, e.smooth || 0)));
  function* MESHEXTRUDE(api) {
    const s = yield* pickMeshFace(api, 'Select mesh faces to extrude (click near the face centre)'); if (!s) return;
    const d = yield req('distance', 'Specify height of extrusion <5>', { default: 5 }); if (typeof d !== 'number' || !d) return;
    const pm = { v: s.e.pmesh.v.map((q) => q.slice()), f: s.e.pmesh.f.map((fc) => fc.slice()), c: (s.e.pmesh.c || []).slice() };
    const selSet = new Set(s.faces);
    const dirEdge = (a, b) => a + ',' + b;
    const edgeCnt = new Map();
    const vertOff = new Map();
    for (const fi of s.faces) {
      const fc = pm.f[fi], n = faceNormal(pm, fc);
      fc.forEach((k, idx) => {
        const b = fc[(idx + 1) % fc.length], key = dirEdge(k, b);
        edgeCnt.set(key, (edgeCnt.get(key) || 0) + 1);
        const cur = vertOff.get(k) || [0, 0, 0, 0];
        vertOff.set(k, [cur[0] + n[0], cur[1] + n[1], cur[2] + n[2], cur[3] + 1]);
      });
    }
    const newVert = new Map();
    for (const [k, sum] of vertOff) {
      const n = [sum[0], sum[1], sum[2]], l = Math.hypot(...n) || 1;
      newVert.set(k, pm.v.length);
      pm.v.push(pm.v[k].map((x, i) => x + (n[i] / l) * d));
    }
    for (const fi of selSet) {
      const fc = pm.f[fi];
      for (let k = 0; k < fc.length; k++) {
        const a = fc[k], b = fc[(k + 1) % fc.length];
        if (!edgeCnt.has(dirEdge(b, a))) pm.f.push([a, b, newVert.get(b), newVert.get(a)]);
      }
      pm.f[fi] = fc.map((k) => newVert.get(k));
    }
    replaceMesh(api, s.e, pm);
    api.log(`${s.faces.length} face(s) extruded by ${f(d)}.`);
  }
  function* creaseCmd(api, on) {
    const s = yield* pickMeshFace(api, `Select mesh faces whose edges to ${on ? 'crease' : 'uncrease'}`); if (!s) return;
    const ek = (a, b) => (a < b ? a + ',' + b : b + ',' + a), set = new Set(s.e.pmesh.c || []);
    for (const fi of s.faces) { const fc = s.e.pmesh.f[fi]; fc.forEach((a, k) => { const key = ek(a, fc[(k + 1) % fc.length]); if (on) set.add(key); else set.delete(key); }); }
    replaceMesh(api, s.e, { ...s.e.pmesh, c: [...set] });
    api.log(`${on ? 'Creased' : 'Uncreased'} the edges of ${s.faces.length} face(s); smoothing keeps creased edges sharp.`);
  }
  function* MESHMERGE(api) {
    const s = yield* pickMeshFace(api, 'Select adjacent mesh faces to merge'); if (!s || s.faces.length < 2) { if (s) api.log('Select at least two adjacent faces.'); return; }
    const pm = { v: s.e.pmesh.v, f: s.e.pmesh.f.map((fc) => fc.slice()), c: s.e.pmesh.c };
    // boundary edges of the selected faces form the merged polygon
    const ek = (a, b) => a + ',' + b, cnt = new Map();
    for (const fi of s.faces) { const fc = pm.f[fi]; fc.forEach((a, k) => { const b = fc[(k + 1) % fc.length]; cnt.set(ek(a, b), (cnt.get(ek(a, b)) || 0) + 1); }); }
    const bnd = new Map();
    for (const fi of s.faces) { const fc = pm.f[fi]; fc.forEach((a, k) => { const b = fc[(k + 1) % fc.length]; if (!cnt.has(ek(b, a))) bnd.set(a, b); }); }
    const start = bnd.keys().next().value, loop = [start];
    for (let x = bnd.get(start), g = 0; x !== undefined && x !== start && g < 10000; x = bnd.get(x), g++) loop.push(x);
    if (loop.length !== bnd.size) { api.log('The faces must be next to each other and form one region without holes.'); return; }
    const keepF = pm.f.filter((_, i) => !s.faces.includes(i));
    keepF.push(loop);
    replaceMesh(api, s.e, { v: pm.v, f: keepF, c: pm.c });
    api.log(`${s.faces.length} faces merged into one.`);
  }
  function* MESHCOLLAPSE(api) {
    const s = yield* pickMeshFace(api, 'Select a mesh face to collapse to a point'); if (!s) return;
    const pm = { v: s.e.pmesh.v.map((q) => q.slice()), f: s.e.pmesh.f.map((fc) => fc.slice()), c: (s.e.pmesh.c || []).slice() };
    const fc = pm.f[s.faces[0]], c = fc.reduce((acc, k) => [acc[0] + pm.v[k][0], acc[1] + pm.v[k][1], acc[2] + pm.v[k][2]], [0, 0, 0]).map((x) => x / fc.length);
    for (const k of fc) pm.v[k] = c.slice();
    const w = A4().weld ? A4().weld(pm) : pm;
    const valid = new Set();
    for (const f0 of w.f) f0.forEach((a, i) => { const b = f0[(i + 1) % f0.length]; valid.add(a < b ? a + ',' + b : b + ',' + a); });
    w.c = (pm.c || []).filter((k) => valid.has(k));
    replaceMesh(api, s.e, w);
    api.log('Face collapsed to its centre.');
  }

  /* ================= REFEDIT / REFCLOSE ================= */
  const invAff = (m) => { const det = m[0] * m[3] - m[1] * m[2], a = m[3] / det, b = -m[1] / det, c = -m[2] / det, d = m[0] / det; return [a, b, c, d, -(a * m[4] + c * m[5]), -(b * m[4] + d * m[5])]; };
  const insM = (e, base) => { const co = Math.cos(e.rot || 0), si = Math.sin(e.rot || 0), sx = e.sx == null ? 1 : e.sx, sy = e.sy == null ? 1 : e.sy, a = co * sx, b = si * sx, c = -si * sy, d = co * sy; return [a, b, c, d, e.x - (a * base.x + c * base.y), e.y - (b * base.x + d * base.y)]; };
  function* REFEDIT(api) {
    const d = W().doc;
    if (d.refEdit) { api.log(`A reference is already open for editing (block "${d.refEdit.name}"). Use REFCLOSE first.`); return; }
    const r = yield req('entity', 'Select reference'); if (!r || !r.id) return;
    const ins = api.get(r.id);
    if (!ins || ins.type !== 'insert' || !api.blocks()[ins.name]) { api.log('Select a block reference.'); return; }
    if (ins.arr) { api.log('Associative arrays are edited with ARRAYEDIT.'); return; }
    const def = api.blocks()[ins.name], m = insM(ins, def.base || P(0, 0));
    const ids = def.ents.map((k) => api.add({ ...Ent.transform(k, m), _refedit: true }).id);
    api.replace(ins.id, { ...ins, _refHidden: true, visible: false });
    d.refEdit = { name: ins.name, insId: ins.id, ids, m };
    api.markDirty();
    api.log(`Editing "${ins.name}" in place: its ${ids.length} object(s) are now normal objects at their position. Change, add or erase them, then REFCLOSE (Save or Discard).`);
  }
  function* REFCLOSE(api) {
    const d = W().doc, re = d.refEdit;
    if (!re) { api.log('No reference is open for editing (REFEDIT).'); return; }
    const k = yield req('keyword', 'Enter option [Save/Discard reference changes] <Save>', { options: ['Save', 'Discard'], default: { option: 'Save' } });
    const save = opt(k) !== 'Discard';
    const mine = api.allEntities().filter((e) => e._refedit);
    if (save) {
      const inv = invAff(re.m), def = api.blocks()[re.name];
      // objects drawn during the edit inside the reference area join it too (AutoCAD adds them with REFSET; here: all new objects since REFEDIT on the edit set)
      const ents = mine.map((e) => { const t = Ent.transform(e, inv); delete t.id; delete t._refedit; return t; });
      api.defineBlock(re.name, { ...def, ents });
    }
    for (const e of mine) api.remove(e.id);
    const ins = api.get(re.insId);
    if (ins) { const t = { ...ins }; delete t._refHidden; delete t.visible; api.replace(ins.id, t); }
    delete d.refEdit; api.markDirty();
    api.log(save ? `Block "${re.name}" updated; every reference to it changes.` : 'Reference changes discarded.');
  }

  /* ================= DWGCOMPARE ================= */
  const r6 = (v) => Math.round(v * 1e4) / 1e4;
  function sig(e) {   // geometry signature for matching between drawings
    const o = { ...e }; delete o.id; delete o.layer; delete o.color; delete o.lt; delete o.lw;
    return JSON.stringify(o, (k, v) => (typeof v === 'number' ? r6(v) : k === 'mesh' || k === 'brep' || k === 'edges' ? undefined : v));
  }
  function* DWGCOMPARE(api) {
    const tabs = (W().tabsInfo && W().tabsInfo()) || [];
    const others = tabs.filter((t) => !t.active);
    if (!others.length) { api.log('Open the other drawing in a second tab first (both drawings must be open).'); return; }
    const names = others.map((t) => t.name.replace(/[^\w.-]/g, '_'));
    const k = yield req('keyword', `Compare this drawing with [${names.join('/')}]`, { options: names });
    const i = names.indexOf(opt(k)); if (i < 0) return;
    const A = W().doc.entities, B = W().docOfTab(others[i].index).entities;
    const sa = new Map(), sb = new Map();
    for (const e of A) { const s = sig(e); sa.set(s, (sa.get(s) || []).concat(e)); }
    for (const e of B) { const s = sig(e); sb.set(s, (sb.get(s) || []).concat(e)); }
    const onlyA = [], onlyB = [], same = [], propsChanged = [];
    for (const [s, es] of sa) { const bs = sb.get(s) || []; es.forEach((e, j) => { if (j < bs.length) { same.push(e); if ((e.layer || '0') !== (bs[j].layer || '0') || e.color !== bs[j].color) propsChanged.push(e); } else onlyA.push(e); }); }
    for (const [s, es] of sb) { const as = sa.get(s) || []; es.forEach((e, j) => { if (j >= as.length) onlyB.push(e); }); }
    // result drawing: unchanged grey, only in this drawing red, only in the other green
    const mk = (name, color) => ({ name, color, visible: true, locked: false, lt: 'CONTINUOUS', lw: 0.25 });
    const ents = [];
    let id = 1;
    const put = (e, layer) => { const t = Ent.clone(e); t.id = id++; t.layer = layer; delete t.color; ents.push(t); };
    same.forEach((e) => put(e, propsChanged.includes(e) ? 'COMPARE-PROPERTIES' : 'COMPARE-SAME'));
    onlyA.forEach((e) => put(e, 'COMPARE-ONLY-THIS'));
    onlyB.forEach((e) => put(e, 'COMPARE-ONLY-OTHER'));
    const blocks = { ...W().docOfTab(others[i].index).blocks, ...W().doc.blocks };
    const res = { layers: [mk('0', 7), mk('COMPARE-SAME', 8), mk('COMPARE-ONLY-THIS', 1), mk('COMPARE-ONLY-OTHER', 3), mk('COMPARE-PROPERTIES', 30)], entities: ents, blocks, currentLayer: '0', nextId: id };
    W().loadText(`Compare ${W().fileName} vs ${others[i].name}.wcad.json`, JSON.stringify(res));
    api.log(`Compare: ${same.length} unchanged, ${onlyA.length} only in this drawing (red), ${onlyB.length} only in "${others[i].name}" (green), ${propsChanged.length} with changed layer/colour (orange). Shown in a new tab.`);
  }

  /* ================= PLOTSTYLE: colour-dependent plot style tables ================= */
  const lum = (hex) => { const n = parseInt(String(hex).slice(1), 16); return 0.3 * (n >> 16 & 255) + 0.59 * (n >> 8 & 255) + 0.11 * (n & 255); };
  const BUILTIN = {
    'monochrome.ctb': () => ({ all: { color: '#000000' } }),
    'grayscale.ctb': () => { const t = {}; for (let k = 1; k <= 255; k++) if (ACI[k]) { const v = Math.min(200, Math.round(lum(ACI[k]))).toString(16).padStart(2, '0'); t[k] = { color: '#' + v + v + v }; } t[7] = { color: '#000000' }; return t; },
    'screening 50%.ctb': () => ({ all: { screen: 50 } }),
  };
  const tables = () => ({ ...Object.fromEntries(Object.keys(BUILTIN).map((n) => [n, null])), ...(W().doc.plotStyles || {}) });
  function resolve(name) {
    if (!name || name === 'None') return null;
    if (BUILTIN[name]) return BUILTIN[name]();
    return ((W().doc.plotStyles || {})[name]) || null;
  }
  function* PLOTSTYLE(api) {
    const d = W().doc, S = api.S;
    S.plot = S.plot || {};
    for (;;) {
      const names = Object.keys(tables());
      const k = yield req('keyword', `Plot style table: ${S.plot.ctb || 'None'}. Enter an option [Set current/New/Edit/List/Delete/eXit] <eXit>`, { options: ['Set current', 'New', 'Edit', 'List', 'Delete', 'eXit'], default: { option: 'eXit' } });
      const o = opt(k); if (!o || o === 'eXit') return;
      if (o === 'List') { api.log(['None', ...names].join(', ')); continue; }
      if (o === 'Set current') { const n = String((yield req('string', `Table name (None for object colours) <${S.plot.ctb || 'None'}>`, { default: S.plot.ctb || 'None' })) || '').trim(); const key = ['None', ...names].find((x) => x.toUpperCase() === n.toUpperCase()); if (!key) { api.log(`Table "${n}" not found.`); continue; } S.plot.ctb = key === 'None' ? '' : key; api.log(`PLOT and PUBLISH now use ${key}.`); continue; }
      const n = String((yield req('string', 'Table name (e.g. company.ctb)')) || '').trim(); if (!n) continue;
      const nm = /\.ctb$/i.test(n) ? n : n + '.ctb';
      if (o === 'Delete') { if (BUILTIN[nm]) { api.log('Built-in tables cannot be deleted.'); continue; } const c = { ...(d.plotStyles || {}) }; delete c[nm]; d.plotStyles = c; api.markDirty(); api.log(`Table ${nm} deleted.`); continue; }
      if (o === 'New') { if (tables()[nm] !== undefined) { api.log(`${nm} already exists.`); continue; } d.plotStyles = { ...(d.plotStyles || {}), [nm]: {} }; api.markDirty(); api.log(`Table ${nm} created (all colours plot as drawn). Use Edit to map colours.`); }
      if (BUILTIN[nm]) { api.log('Built-in tables cannot be edited; create your own with New.'); continue; }
      const tbl = { ...((d.plotStyles || {})[nm] || {}) };
      for (;;) {
        const c = yield req('number', 'Object colour (ACI 1-255) to map, or Enter when done'); if (typeof c !== 'number') break;
        const aci = Math.round(c); if (!ACI[aci]) { api.log('Enter an ACI colour number 1-255.'); continue; }
        const cur = tbl[aci] || {};
        const pc = String((yield req('string', `Plot colour for ${aci}: ACI, #rrggbb or Object <${cur.color || 'Object'}>`, { default: cur.color || 'Object' })) || '').trim();
        const lw = String((yield req('string', `Lineweight in mm or Object <${cur.lw != null ? cur.lw : 'Object'}>`, { default: cur.lw != null ? String(cur.lw) : 'Object' })) || '').trim();
        const sc = yield req('number', `Screening % (100 = full) <${cur.screen != null ? cur.screen : 100}>`, { default: cur.screen != null ? cur.screen : 100 });
        const st = {};
        if (/^\d+$/.test(pc) && ACI[+pc]) st.color = ACI[+pc]; else if (/^#?[0-9a-f]{6}$/i.test(pc)) st.color = '#' + pc.replace('#', '').toLowerCase();
        if (lw && !/^object$/i.test(lw) && isFinite(+lw)) st.lw = Math.max(0, +lw);
        if (typeof sc === 'number' && sc < 100) st.screen = Math.max(0, sc);
        tbl[aci] = st;
        api.log(`Colour ${aci}: ${st.color || 'object colour'}, ${st.lw != null ? st.lw + ' mm' : 'object lineweight'}${st.screen != null ? `, screening ${st.screen}%` : ''}.`);
      }
      d.plotStyles = { ...(d.plotStyles || {}), [nm]: tbl }; api.markDirty();
    }
  }

  Object.assign(Commands.defs, {
    NURBSSURF: [NURBSSURF, 'Creates a NURBS (CV) surface patch with editable control vertices'],
    CONVTONURBS: [CONVTONURBS, 'Converts a surface to a NURBS surface with control vertices'],
    CVEDIT: [CVEDIT, 'Moves control vertices of a NURBS surface'],
    CVREBUILD: [CVREBUILD, 'Rebuilds a NURBS surface with a different number of control vertices'],
    CVSHOW: [(api) => cvShowCmd(api, true), 'Shows the control vertices of NURBS surfaces'],
    CVHIDE: [(api) => cvShowCmd(api, false), 'Hides the control vertices of NURBS surfaces'],
    MESHEXTRUDE: [MESHEXTRUDE, 'Extrudes mesh faces'],
    MESHCREASE: [(api) => creaseCmd(api, true), 'Keeps the edges of mesh faces sharp when the mesh is smoothed'],
    MESHUNCREASE: [(api) => creaseCmd(api, false), 'Removes creases from mesh edges'],
    MESHMERGE: [MESHMERGE, 'Merges adjacent mesh faces into one face'],
    MESHCOLLAPSE: [MESHCOLLAPSE, 'Collapses a mesh face to a single point'],
    REFEDIT: [REFEDIT, 'Edits a block reference in place in the drawing'],
    REFCLOSE: [REFCLOSE, 'Saves or discards the changes made with REFEDIT'],
    DWGCOMPARE: [DWGCOMPARE, 'Compares two open drawings and shows what was added, removed or changed'],
    PLOTSTYLE: [PLOTSTYLE, 'Creates colour-dependent plot style tables (.ctb) and chooses the one PLOT uses'],
  });
  Object.assign(Commands.aliases, { CVADD: 'CVREBUILD', COMPARE: 'DWGCOMPARE', STYLESMANAGER: 'PLOTSTYLE', MEXTRUDE: 'MESHEXTRUDE' });
  window.CadoraPlus5 = { evalCV, cvEntity, fitCV, thickCV, resolvePlotStyle: resolve, plotStyleNames: () => ['None', ...Object.keys(tables())], sig };
})();
