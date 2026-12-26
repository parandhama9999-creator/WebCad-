/* Cadora — SOLIDEDIT, INTERFERE, surfaces (PLANESURF, SURFEXTRUDE, SURFREVOLVE, SURFLOFT, SURFOFFSET, THICKEN,
 * CONVTOSURFACE), mesh modeling (MESH, MESHSMOOTH, MESHSMOOTHMORE/LESS, MESHREFINE, CONVTOSOLID),
 * MLEADERSTYLE, TABLESTYLE, FIELD and RECOVER. */
'use strict';

(() => {
  const W = () => window.WebCAD;
  const P = (x, y) => ({ x, y });
  const req = (type, prompt, o = {}) => ({ type, prompt, ...o });
  const opt = (r) => (r && r.option) || null;
  const isPt = (r) => r && typeof r.x === 'number';
  const f = (v) => Ent.fmt(v);
  const sel = function* (api, prompt) { return yield* Commands.selectObjects(api, prompt); };
  const keep = (src) => { const o = {}; for (const k of ['layer', 'color', 'lt', 'lw', 'material', 'trueColor', 'name']) if (src && src[k] != null) o[k] = src[k]; return o; };
  function* waitFor(promise) {
    let done = false, val, err;
    promise.then((v) => { done = true; val = v; W()._int.step('__ready'); }, (e) => { done = true; err = e; W()._int.step('__ready'); });
    while (!done) yield req('keyword', 'Working…', { options: [] });
    if (err) throw err;
    return val;
  }
  function* kernelReady(api) {
    if (!window.Kernel) { api.log('The 3D kernel is not available.'); return false; }
    if (!Kernel.ok()) { api.log('Loading the 3D kernel…', 'muted'); yield* waitFor(Kernel.load()); }
    if (!Kernel.ok()) { api.log('The 3D kernel could not be loaded.'); return false; }
    return true;
  }
  /* run a kernel operation; returns its result or null after logging the reason */
  const why = (e) => {
    const m = e && (e.message || String(e));
    if (!m || /WebAssembly\.Exception|^\[object/.test(m) || (typeof WebAssembly !== 'undefined' && WebAssembly.Exception && e instanceof WebAssembly.Exception)) return 'the 3D kernel could not build this shape (check that curves do not cross the axis, sections are compatible and sizes are not too large)';
    return m.replace('; a mesh solid is used', '; simplify the outline (fewer segments)');
  };
  const K = (api, label, fn) => { try { return fn(); } catch (e) { api.log(`${label} failed: ${why(e)}`, 'err'); return null; } };
  const ent = (shape, kind, extra) => Kernel.toEnt(shape, kind, extra);
  const P3 = (p) => [p.x, p.y, p.z || 0];

  /* ================= SOLIDEDIT ================= */
  function* pickSolid(api, prompt) {
    const r = yield req('entity', prompt);
    if (!r || !r.id) return null;
    const e = api.get(r.id);
    if (!e || e.type !== 'solid' || e.isMesh || e.surface) { api.log('Select a 3D solid.'); return null; }
    if (!Kernel.hasBrep(e)) { api.log('This solid has no exact geometry (made without the 3D kernel); SOLIDEDIT needs an exact solid.'); return null; }
    return e;
  }
  function* pickFaces(api, e, prompt) {
    const shape = Kernel.shapeOf(e), faces = [];
    api.log('Click on the face(s) in a 3D view (or type a point on the face). Enter when done.', 'muted');
    for (;;) {
      const p = yield req('point', faces.length ? `${prompt} or <done> (${faces.length} selected)` : prompt, { noSnap: true });
      if (!isPt(p)) break;
      const hit = Kernel.faceAt(shape, P3(p));
      if (!hit) continue;
      if (hit.dist > Math.max(1e-3, Math.abs(Kernel.massProps(shape).volume) ** (1 / 3) * 0.05)) { api.log('That point is not on the solid. Pick on a face.'); continue; }
      const j = faces.indexOf(hit.index);
      if (j >= 0) faces.splice(j, 1); else faces.push(hit.index);   // clicking a picked face again removes it
      const polys = faces.flatMap((i) => { try { return Kernel.faceOutline(shape, i); } catch (x) { return []; } });
      api.preview = () => (window.View3D && View3D.active() ? [{ type: 'hl3d', polys, color: 0xff8c1a }] : polys.map((q) => ({ type: 'pline', pts: q.map((v) => ({ x: v[0], y: v[1] })) })));
    }
    api.preview = null;
    return { shape, faces };
  }
  function* SOLIDEDIT(api, preset) {
    if (!(yield* kernelReady(api))) return;
    const k = preset ? { option: preset === 'Taper' ? 'Face' : 'Body' } : yield req('keyword', 'Enter a solids editing option [Face/Body/eXit] <eXit>', { options: ['Face', 'Body', 'eXit'], default: { option: 'eXit' } });
    const o = opt(k); if (!o || o === 'eXit') return;
    if (o === 'Face') {
      const fk = preset === 'Taper' ? { option: 'Taper' } : yield req('keyword', 'Enter a face editing option [Extrude/Move/Offset/Taper/Delete/eXit] <eXit>', { options: ['Extrude', 'Move', 'Offset', 'Taper', 'Delete', 'eXit'], default: { option: 'eXit' } });
      const fo = opt(fk); if (!fo || fo === 'eXit') return;
      if (fo === 'Delete') { api.log('Deleting faces is not available in this version of the 3D kernel. To fill a hole, draw a cylinder in it and UNION; to remove a fillet, rebuild that edge.'); return; }
      const e = yield* pickSolid(api, 'Select solid'); if (!e) return;
      const { shape, faces } = yield* pickFaces(api, e, 'Select faces');
      if (!faces.length) { api.log('No faces selected.'); return; }
      let out = null;
      if (fo === 'Taper') {
        const a = yield req('point', 'Specify the base point (on the neutral plane)'); if (!isPt(a)) return;
        const b = yield req('point', 'Specify another point along the axis of tapering', { base: a }); if (!isPt(b)) return;
        const dir = [b.x - a.x, b.y - a.y, (b.z || 0) - (a.z || 0)]; if (Math.hypot(...dir) < 1e-9) return;
        const ang = yield req('number', 'Specify the taper angle <5>', { default: 5 }); if (typeof ang !== 'number' || Math.abs(ang) >= 89) return;
        out = K(api, 'Taper', () => Kernel.faceTaper(shape, faces, ang, P3(a), dir));
      } else {
        const label = fo === 'Extrude' ? 'Specify height of extrusion (negative presses into the solid)' : fo === 'Move' ? 'Specify the distance to move the face along its normal' : 'Specify the offset distance (negative makes the solid smaller)';
        const d = yield req('distance', `${label} <5>`, { default: 5 }); if (typeof d !== 'number' || Math.abs(d) < 1e-12) return;
        out = shape;
        // faces are found again on each step: indices change after a boolean
        const pts = faces.map((i) => { const c = shape.faces[i].center; return [c.x, c.y, c.z]; });
        for (const p of pts) { const hit = Kernel.faceAt(out, p); if (!hit) continue; const r = K(api, fo, () => Kernel.faceExtrude(out, hit.index, d)); if (!r) return; out = r; }
      }
      if (!out) return;
      api.replace(e.id, { ...ent(out, e.kind || 'Solid'), ...keep(e) });
      api.log(`${faces.length} face(s) changed (${fo.toLowerCase()}).`);
      return;
    }
    const bk = preset === 'Separate' ? { option: 'Separate' } : yield req('keyword', 'Enter a body editing option [Imprint/Separate/Clean/Check/Shell/eXit] <eXit>', { options: ['Imprint', 'Separate', 'Clean', 'Check', 'Shell', 'eXit'], default: { option: 'eXit' } });
    const bo = opt(bk); if (!bo || bo === 'eXit') return;
    if (bo === 'Imprint') { api.startCommand('IMPRINT'); return; }
    if (bo === 'Shell') { api.startCommand('SHELL'); return; }
    const e = yield* pickSolid(api, 'Select a 3D solid'); if (!e) return;
    const shape = Kernel.shapeOf(e);
    if (bo === 'Check') { const okv = K(api, 'Check', () => Kernel.check(shape)); api.log(okv ? 'The solid is valid.' : 'The solid has errors. Try SOLIDEDIT Body Clean, or rebuild it.'); return; }
    if (bo === 'Clean') { const r = K(api, 'Clean', () => Kernel.clean(shape)); if (!r) return; const n0 = shape.faces.length, n1 = r.faces.length; api.replace(e.id, { ...ent(r, e.kind || 'Solid'), ...keep(e) }); api.log(`Cleaned: ${n0} faces -> ${n1} faces.`); return; }
    const parts = K(api, 'Separate', () => Kernel.separate(shape)); if (!parts) return;
    if (parts.length < 2) { api.log('The solid has only one lump; nothing to separate.'); return; }
    api.remove(e.id);
    for (const s of parts) api.add({ ...ent(s, e.kind || 'Solid'), ...keep(e) });
    api.log(`Separated into ${parts.length} solids.`);
  }

  /* ================= SOLIDCHECK ================= */
  function* SOLIDCHECK(api) {
    if (!(yield* kernelReady(api))) return;
    const ids = yield* sel(api, 'Select 3D solids to check'); if (!ids) return;
    let good = 0, bad = 0, skipped = 0;
    for (const id of ids) {
      const e = api.get(id);
      if (!e || e.type !== 'solid' || e.isMesh || !Kernel.hasBrep(e)) { skipped++; continue; }
      const valid = K(api, 'Solid check', () => Kernel.check(Kernel.shapeOf(e)));
      if (valid) good++; else { bad++; api.log(`  ${e.kind || 'Solid'} (id ${id}) is not valid.`, 'err'); }
    }
    api.log(`SOLIDCHECK: ${good} valid, ${bad} invalid${skipped ? `, ${skipped} skipped (not exact solids)` : ''}.`);
    if (bad) api.log('For an invalid solid try SOLIDEDIT Body Clean, or rebuild it from its profile.', 'muted');
  }

  /* ================= analysis ================= */
  /* triangles of an object as [[p,q,r], ...] (flat vertices from the display mesh) */
  function trianglesOf(e) {
    const m = Solid3D.world(e), out = [];
    for (let i = 0; i < m.t.length; i += 3) {
      const k = [m.t[i], m.t[i + 1], m.t[i + 2]];
      out.push(k.map((j) => [m.v[3 * j], m.v[3 * j + 1], m.v[3 * j + 2]]));
    }
    return out;
  }
  const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const len3 = (a) => Math.hypot(a[0], a[1], a[2]);
  const norm3 = (a) => { const l = len3(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  /* Gaussian curvature estimate: the angle defect at each welded vertex over its mixed area */
  function curvatureStats(e) {
    const tris = trianglesOf(e), key = (p) => p.map((x) => Math.round(x * 1e6)).join(',');
    const ang = new Map(), area = new Map(), pos = new Map();
    for (const t of tris) {
      const L = [0, 1, 2].map((i) => len3(sub3(t[(i + 1) % 3], t[i])));
      const A = 0.5 * len3(cross3(sub3(t[1], t[0]), sub3(t[2], t[0])));
      for (let i = 0; i < 3; i++) {
        const a = L[(i + 2) % 3], b = L[(i + 1) % 3], c = L[i];
        const cos = Math.max(-1, Math.min(1, (a * a + b * b - c * c) / (2 * a * b || 1e-30)));
        const k = key(t[i]);
        ang.set(k, (ang.get(k) || 0) + Math.acos(cos));
        area.set(k, (area.get(k) || 0) + A / 3);
        if (!pos.has(k)) pos.set(k, t[i]);
      }
    }
    let mn = Infinity, mx = -Infinity, sum = 0, n = 0;
    for (const [k, a] of area) {
      if (a < 1e-12) continue;
      const K = (2 * Math.PI - ang.get(k)) / a;
      mn = Math.min(mn, K); mx = Math.max(mx, K); sum += Math.abs(K); n++;
    }
    if (!n) return null;
    return { min: mn, max: mx, meanAbs: sum / n, radius: mx > 1e-9 ? 1 / Math.sqrt(mx) : Infinity };
  }
  function* CURVATURE(api) {
    const ids = yield* sel(api, 'Select solids, surfaces or meshes to analyse'); if (!ids) return;
    let n = 0;
    for (const id of ids) {
      const e = api.get(id); if (!e || e.type !== 'solid') continue;
      const c = curvatureStats(e); if (!c) continue;
      n++;
      api.log(`${e.kind || 'Solid'} (id ${id}): Gaussian curvature ${f(c.min)} … ${f(c.max)} (mean |K| ${f(c.meanAbs)}); smallest radius ${isFinite(c.radius) ? f(c.radius) : 'flat'}.`);
    }
    api.log(n ? `${n} object(s) analysed (mesh estimate; flat faces give K = 0).` : 'Select solids, surfaces or meshes.');
  }
  function* DRAFTANALYSIS(api) {
    const ids = yield* sel(api, 'Select solids or surfaces to analyse'); if (!ids) return;
    const d = yield req('point', 'Specify the pull direction by two points or [Z] <Z>', { options: ['Z'], noSnap: true, noOrtho: true });
    let dir = [0, 0, 1];
    if (isPt(d)) { const e2 = yield req('point', 'Specify the second point of the pull direction', { base: d, noSnap: true, noOrtho: true }); if (!isPt(e2)) return; dir = [e2.x - d.x, e2.y - d.y, (e2.z || 0) - (d.z || 0)]; }
    else if (d != null && opt(d) !== 'Z') return;
    dir = norm3(dir);
    const thr = yield req('number', 'Draft angle threshold in degrees <3>', { default: 3 }); if (typeof thr !== 'number') return;
    for (const id of ids) {
      const e = api.get(id); if (!e || e.type !== 'solid') continue;
      const tris = trianglesOf(e);
      let under = 0, near = 0, okc = 0, minDraft = Infinity;
      for (const t of tris) {
        const nrm = norm3(cross3(sub3(t[1], t[0]), sub3(t[2], t[0])));
        if (!isFinite(nrm[0])) continue;
        const draft = 90 - Math.acos(Math.max(-1, Math.min(1, dot3(nrm, dir)))) * 180 / Math.PI;
        minDraft = Math.min(minDraft, draft);
        if (draft < -1e-9) under++;
        else if (draft < thr) near++;
        else okc++;
      }
      api.log(`${e.kind || 'Solid'} (id ${id}): ${okc} face(s) with draft ≥ ${f(thr)}°, ${near} close to 0°, ${under} negative (undercut); minimum draft ${isFinite(minDraft) ? f(minDraft) : '-'}°.`);
    }
  }

  /* ================= INTERFERE ================= */
  function* INTERFERE(api) {
    if (!(yield* kernelReady(api))) return;
    const a = yield* sel(api, 'Select first set of objects'); if (!a) return;
    const A = a.map((id) => api.get(id)).filter((e) => e && e.type === 'solid' && !e.surface && !e.isMesh && Kernel.hasBrep(e));
    W().selection.clear();
    const b = yield req('select', 'Select second set of objects or <check first set>');
    const B = (b || []).map((id) => api.get(id)).filter((e) => e && e.type === 'solid' && !e.surface && !e.isMesh && Kernel.hasBrep(e) && !a.includes(e.id));
    if (A.length + B.length < 2) { api.log('Select at least two exact 3D solids.'); return; }
    const pairs = [];
    if (B.length) { for (const x of A) for (const y of B) pairs.push([x, y]); }
    else for (let i = 0; i < A.length; i++) for (let j = i + 1; j < A.length; j++) pairs.push([A[i], A[j]]);
    const hits = [];
    for (const [x, y] of pairs) { const r = K(api, 'Interference check', () => Kernel.interfere(Kernel.shapeOf(x), Kernel.shapeOf(y))); if (r) hits.push({ x, y, r }); }
    if (!hits.length) { api.log(`Solids do not interfere (${pairs.length} pair(s) checked).`); return; }
    api.highlight = [...new Set(hits.flatMap((h) => [h.x.id, h.y.id]))];
    const total = hits.reduce((s, h) => s + h.r.volume, 0);
    api.log(`${hits.length} interfering pair(s) of ${pairs.length} checked; total interference volume ${f(total)}.`);
    const k = yield req('keyword', 'Create interference objects [Yes/No] <Yes>', { options: ['Yes', 'No'], default: { option: 'Yes' } });
    api.highlight = [];
    if (opt(k) === 'No') return;
    if (!api.layerExists('INTERFERENCE')) api.allLayers().push({ name: 'INTERFERENCE', color: 1, visible: true, locked: false, lt: 'CONTINUOUS', lw: 0.25 });
    for (const h of hits) api.add({ ...ent(h.r.shape, 'Interference'), layer: 'INTERFERENCE', color: 1 });
    api.log(`${hits.length} interference solid(s) created on layer INTERFERENCE (red).`);
  }

  /* ================= surfaces ================= */
  const OPEN_CURVES = new Set(['line', 'arc', 'pline', 'spline', 'ellipse', 'circle', 'poly3d', 'helix']);
  const surfEnt = (shape, kind, src) => ({ ...ent(shape, kind, { surface: true }), ...keep(src) });
  function* PLANESURF(api) {
    if (!(yield* kernelReady(api))) return;
    const r = yield req('point', 'Specify first corner or [Object]', { options: ['Object'] });
    if (opt(r) === 'Object') {
      const ids = yield* sel(api, 'Select closed planar objects'); if (!ids) return;
      let n = 0;
      for (const id of ids) { const e = api.get(id); const s = K(api, 'Planar surface', () => Kernel.planarSurface(e)); if (s) { api.add(surfEnt(s, 'Planar surface', e)); n++; } }
      api.log(`${n} planar surface(s) created.`);
      return;
    }
    if (!isPt(r)) return;
    const wp = (window.View3D && View3D.active && View3D.active() && View3D.workingPlane) ? View3D.workingPlane() : { o: { x: 0, y: 0, z: r.z || 0 }, x: { x: 1, y: 0, z: 0 }, y: { x: 0, y: 1, z: 0 } };
    const toL = (p) => (Ent.planeFrom3D ? Ent.planeFrom3D(wp, p) : P(p.x, p.y));
    const toW = (x, y) => (Ent.planeTo3D ? Ent.planeTo3D(wp, P(x, y)) : { x, y, z: wp.o.z || 0 });
    const rL = toL(r);
    api.preview = (c) => { const cL = toL(c); return [{ type: 'pline', closed: true, pts: [P(rL.x, rL.y), P(cL.x, rL.y), P(cL.x, cL.y), P(rL.x, cL.y)], plane: wp }]; };
    const c = yield req('point', 'Specify other corner', { base: r, noOrtho: true }); api.preview = null;
    if (!isPt(c)) return;
    const cL = toL(c);
    if (Math.abs(cL.x - rL.x) < 1e-9 || Math.abs(cL.y - rL.y) < 1e-9) return;
    const s = K(api, 'Planar surface', () => Kernel.rectSurface(P(rL.x, rL.y), P(cL.x, cL.y), wp)); if (!s) return;
    api.add(surfEnt(s, 'Planar surface'));
    api.log(`Planar surface ${f(Math.abs(cL.x - rL.x))} x ${f(Math.abs(cL.y - rL.y))} created.`);
  }
  function* SURFEXTRUDE(api, preset) {
    if (!(yield* kernelReady(api))) return;
    const ids = preset || (yield* sel(api, 'Select curves to extrude as surfaces')); if (!ids) return;
    const es = ids.map((id) => api.get(id)).filter((e) => e && OPEN_CURVES.has(e.type));
    if (!es.length) { api.log('Select lines, arcs, polylines, splines, circles or ellipses.'); return; }
    const pn0 = (Ent.planeNormal3 && Ent.hasPlane && Ent.hasPlane(es[0])) ? Ent.planeNormal3(es[0].plane) : { x: 0, y: 0, z: 1 };
    const sn0 = Ent.snaps && Ent.snaps(es[0]) && Ent.snaps(es[0])[0];
    const base = sn0 ? { x: sn0.x, y: sn0.y, z: sn0.z || 0 } : { x: 0, y: 0, z: 0 };
    const h = yield req('distance', `Specify height of extrusion <${f(api.S.lastHeight || 10)}>`, { base, zDir: [pn0.x, pn0.y, pn0.z], default: api.S.lastHeight || 10 });
    if (typeof h !== 'number' || Math.abs(h) < 1e-9) return;
    api.S.lastHeight = h;
    let n = 0;
    for (const e of es) {
      const pn = (Ent.planeNormal3 && Ent.hasPlane && Ent.hasPlane(e)) ? Ent.planeNormal3(e.plane) : { x: 0, y: 0, z: 1 };
      const s = K(api, 'Extruded surface', () => Kernel.extrudeSurface(e, [pn.x * h, pn.y * h, pn.z * h]));
      if (s) { api.add(surfEnt(s, 'Extruded surface', e)); n++; }
    }
    if ((api.S.delobj ?? 1) !== 0 && n) es.forEach((e) => api.remove(e.id));
    api.log(`${n} extruded surface(s) created.`);
  }
  function* SURFREVOLVE(api) {
    if (!(yield* kernelReady(api))) return;
    const ids = yield* sel(api, 'Select curves to revolve as surfaces'); if (!ids) return;
    const es = ids.map((id) => api.get(id)).filter((e) => e && OPEN_CURVES.has(e.type));
    if (!es.length) { api.log('Select lines, arcs, polylines or splines.'); return; }
    const a = yield req('point', 'Specify axis start point or [X/Y]', { options: ['X', 'Y'] });
    let A, U;
    if (opt(a) === 'X') { A = [0, 0, 0]; U = [1, 0, 0]; } else if (opt(a) === 'Y') { A = [0, 0, 0]; U = [0, 1, 0]; } else {
      if (!isPt(a)) return;
      const b = yield req('point', 'Specify axis endpoint', { base: a }); if (!isPt(b) || G.dist(a, b) < 1e-9) return;
      A = P3(a); U = [b.x - a.x, b.y - a.y, (b.z || 0) - (a.z || 0)];
    }
    const ang = yield req('number', 'Specify angle of revolution <360>', { default: 360 }); if (typeof ang !== 'number' || Math.abs(ang) < 1e-9) return;
    let n = 0;
    for (const e of es) { const s = K(api, 'Revolved surface', () => Kernel.revolveSurface(e, A, U, ang)); if (s) { api.add(surfEnt(s, 'Revolved surface', e)); n++; } }
    if ((api.S.delobj ?? 1) !== 0 && n) es.forEach((e) => api.remove(e.id));
    api.log(`${n} revolved surface(s) created.`);
  }
  function* SURFLOFT(api) {
    if (!(yield* kernelReady(api))) return;
    api.log('Select 2 or more cross-section curves (open or closed) in order.', 'muted');
    const ids = yield* sel(api, 'Select cross sections'); if (!ids) return;
    const es = ids.map((id) => api.get(id)).filter((e) => e && OPEN_CURVES.has(e.type));
    if (es.length < 2) { api.log('At least 2 cross sections are needed.'); return; }
    const d = yield req('distance', `Specify distance between sections <${f(api.S.lastHeight || 10)}>`, { default: api.S.lastHeight || 10 });
    if (typeof d !== 'number') return;
    const s = K(api, 'Loft surface', () => Kernel.loftSurface(es, es.map((_, i) => i * d))); if (!s) return;
    api.add(surfEnt(s, 'Loft surface', es[0]));
    if ((api.S.delobj ?? 1) !== 0) es.forEach((e) => api.remove(e.id));
    api.log(`Loft surface through ${es.length} sections created.`);
  }
  function* SURFOFFSET(api) {
    if (!(yield* kernelReady(api))) return;
    const r = yield req('entity', 'Select surface to offset'); if (!r || !r.id) return;
    const e = api.get(r.id); if (!e || !e.surface || !Kernel.hasBrep(e)) { api.log('Select a surface.'); return; }
    const d = yield req('distance', 'Specify offset distance (negative for the other side) <1>', { default: 1 }); if (typeof d !== 'number' || Math.abs(d) < 1e-12) return;
    const s = K(api, 'Offset surface', () => Kernel.offsetSurface(Kernel.shapeOf(e), d)); if (!s) return;
    api.add(surfEnt(s, 'Offset surface', e));
    api.log('Offset surface created.');
  }
  function* SURFSWEEP(api) {
    if (!(yield* kernelReady(api))) return;
    const r = yield req('entity', 'Select profile curve to sweep'); if (!r || !r.id) return;
    const profile = api.get(r.id);
    if (!profile || !OPEN_CURVES.has(profile.type)) { api.log('Select a line, arc, polyline, spline, circle or ellipse as the profile.'); return; }
    const r2 = yield req('entity', 'Select path curve'); if (!r2 || !r2.id) return;
    const pathE = api.get(r2.id);
    if (!pathE || !OPEN_CURVES.has(pathE.type)) { api.log('Select a line, arc, polyline, spline, circle or ellipse as the path.'); return; }
    const s = K(api, 'Swept surface', () => Kernel.sweepSurface(profile, pathE)); if (!s) return;
    api.add(surfEnt(s, 'Swept surface', profile));
    if ((api.S.delobj ?? 1) !== 0) api.remove(profile.id);
    api.log('Swept surface created.');
  }
  function* SURFPATCH(api) {
    if (!(yield* kernelReady(api))) return;
    const ids = yield* sel(api, 'Select boundary curves (closed loop or open chain)'); if (!ids) return;
    const es = ids.map((id) => api.get(id)).filter((e) => e && OPEN_CURVES.has(e.type));
    if (!es.length) { api.log('Select lines, arcs, polylines, splines, circles or ellipses.'); return; }
    const s = K(api, 'Patch surface', () => Kernel.filledSurface(es)); if (!s) return;
    api.add(surfEnt(s, 'Patch surface', es[0]));
    if ((api.S.delobj ?? 1) !== 0) es.forEach((e) => api.remove(e.id));
    api.log(`Patch surface from ${es.length} curve(s) created.`);
  }
  function* SURFBLEND(api) {
    if (!(yield* kernelReady(api))) return;
    const a = yield req('entity', 'Select first curve of the blend'); if (!a || !a.id) return;
    const b = yield req('entity', 'Select second curve of the blend'); if (!b || !b.id) return;
    const ea = api.get(a.id), eb = api.get(b.id);
    if (!ea || !eb || !OPEN_CURVES.has(ea.type) || !OPEN_CURVES.has(eb.type)) { api.log('Select two open curves.'); return; }
    const s = K(api, 'Blend surface', () => Kernel.filledSurface([ea, eb])); if (!s) return;
    api.add(surfEnt(s, 'Blend surface', ea));
    if ((api.S.delobj ?? 1) !== 0) { api.remove(ea.id); api.remove(eb.id); }
    api.log('Blend surface created.');
  }
  function* SURFNETWORK(api) {
    if (!(yield* kernelReady(api))) return;
    const ids = yield* sel(api, 'Select curves in U and V directions'); if (!ids) return;
    const es = ids.map((id) => api.get(id)).filter((e) => e && OPEN_CURVES.has(e.type));
    if (es.length < 2) { api.log('Select at least 2 curves.'); return; }
    const s = K(api, 'Network surface', () => Kernel.networkSurface(es)); if (!s) return;
    api.add(surfEnt(s, 'Network surface', es[0]));
    if ((api.S.delobj ?? 1) !== 0) es.forEach((e) => api.remove(e.id));
    api.log(`Network surface from ${es.length} curves created.`);
  }
  function* SURFSCULPT(api) {
    if (!(yield* kernelReady(api))) return;
    const ids = yield* sel(api, 'Select surfaces that enclose a volume'); if (!ids) return;
    const es = ids.map((id) => api.get(id)).filter((e) => e && e.surface && Kernel.hasBrep(e));
    if (es.length < 2) { api.log('Select at least 2 surfaces (they must close a volume).'); return; }
    const s = K(api, 'Sculpt', () => Kernel.sculptSurfaces(es.map((e) => Kernel.shapeOf(e))));
    if (!s) { api.log('The surfaces must form a closed, watertight volume.', 'muted'); return; }
    api.add({ ...ent(s, 'Solid'), ...keep(es[0]) });
    if ((api.S.delobj ?? 1) !== 0) es.forEach((e) => api.remove(e.id));
    api.log(`Sculpted a solid from ${es.length} surface(s).`);
  }
  function* SURFTRIM(api) {
    if (!(yield* kernelReady(api))) return;
    const r = yield req('entity', 'Select surface or region to trim'); if (!r || !r.id) return;
    const e = api.get(r.id);
    if (!e || !e.surface || !Kernel.hasBrep(e)) { api.log('Select a surface.'); return; }
    const c = yield req('entity', 'Select cutting surface/curve'); if (!c || !c.id) return;
    const ce = api.get(c.id);
    if (!ce) return;
    let cutter = null;
    if (ce.surface && Kernel.hasBrep(ce)) cutter = Kernel.shapeOf(ce);
    else if (OPEN_CURVES.has(ce.type) && Kernel.planarSurface) {
      // project curve into a thin cutter by extruding as surface? fallback: ask for surface
      api.log('Select a surface as the cutting object (curve projection trim is not supported yet).'); return;
    } else { api.log('Select a surface as the cutting object.'); return; }
    const k = yield req('keyword', 'Portion to keep [Inside/Outside] <Outside>', { options: ['Inside', 'Outside'], default: { option: 'Outside' } });
    const keepSide = (opt(k) || 'Outside').toLowerCase();
    const s = K(api, 'Trim surface', () => Kernel.trimSurface(Kernel.shapeOf(e), cutter, keepSide)); if (!s) return;
    api.add(surfEnt(s, 'Trimmed surface', e));
    if ((api.S.delobj ?? 1) !== 0) api.remove(e.id);
    api.log('Surface trimmed.');
  }
  function* SURFUNTRIM(api) {
    if (!(yield* kernelReady(api))) return;
    const r = yield req('entity', 'Select trimmed surface to untrim'); if (!r || !r.id) return;
    const e = api.get(r.id);
    if (!e || !e.surface || !Kernel.hasBrep(e)) { api.log('Select a surface.'); return; }
    const s = K(api, 'Untrim surface', () => Kernel.untrimSurface(Kernel.shapeOf(e))); if (!s) return;
    api.add(surfEnt(s, 'Surface', e));
    if ((api.S.delobj ?? 1) !== 0) api.remove(e.id);
    api.log('Surface untrimmed.');
  }
  function* SURFEXTEND(api) {
    if (!(yield* kernelReady(api))) return;
    const r = yield req('entity', 'Select surface to extend'); if (!r || !r.id) return;
    const e = api.get(r.id);
    if (!e || !e.surface || !Kernel.hasBrep(e)) { api.log('Select a surface.'); return; }
    const d = yield req('distance', 'Specify extension distance <10>', { default: 10 }); if (typeof d !== 'number' || Math.abs(d) < 1e-9) return;
    const s = K(api, 'Extend surface', () => Kernel.extendSurface(Kernel.shapeOf(e), d)); if (!s) return;
    api.add(surfEnt(s, 'Extended surface', e));
    if ((api.S.delobj ?? 1) !== 0) api.remove(e.id);
    api.log('Surface extended.');
  }
  function* SURFFILLET(api) {
    if (!(yield* kernelReady(api))) return;
    const ids = yield* sel(api, 'Select surfaces to fillet (surfaces that share an edge)'); if (!ids) return;
    const es = ids.map((id) => api.get(id)).filter((e) => e && e.surface && Kernel.hasBrep(e));
    if (es.length < 2) { api.log('Select at least 2 surfaces that share an edge.'); return; }
    const rad = yield req('distance', `Specify fillet radius <${f(api.S.surfFilletR || 5)}>`, { default: api.S.surfFilletR || 5 });
    if (typeof rad !== 'number' || rad <= 0) return;
    api.S.surfFilletR = rad;
    const s = K(api, 'Surface fillet', () => {
      const sewn = Kernel.sewnShape(es.map((e) => Kernel.shapeOf(e)));
      return Kernel.filletSurface(sewn, rad);
    });
    if (!s) return;
    api.add(surfEnt(s, 'Fillet surface', es[0]));
    if ((api.S.delobj ?? 1) !== 0) es.forEach((e) => api.remove(e.id));
    api.log('Surface fillet created.');
  }
  function* THICKEN(api) {    if (!(yield* kernelReady(api))) return;
    const ids = yield* sel(api, 'Select surfaces to thicken'); if (!ids) return;
    const es = ids.map((id) => api.get(id)).filter((e) => e && e.surface && Kernel.hasBrep(e));
    if (!es.length) { api.log('Select surfaces (PLANESURF, SURFEXTRUDE, SURFLOFT…).'); return; }
    const t = yield req('distance', `Specify thickness <${f(api.S.thickenT || 2)}>`, { default: api.S.thickenT || 2 }); if (typeof t !== 'number' || Math.abs(t) < 1e-9) return;
    api.S.thickenT = t;
    let n = 0;
    for (const e of es) { const s = K(api, 'Thicken', () => Kernel.thicken(Kernel.shapeOf(e), t)); if (s) { api.add({ ...ent(s, 'Solid'), ...keep(e) }); if ((api.S.delobj ?? 1) !== 0) api.remove(e.id); n++; } }
    api.log(`${n} surface(s) thickened into solids.`);
  }
  function* CONVTOSURFACE(api) {
    if (!(yield* kernelReady(api))) return;
    const ids = yield* sel(api, 'Select closed 2D objects or regions'); if (!ids) return;
    let n = 0, skipped = 0;
    for (const id of ids) {
      const e = api.get(id); if (!e) continue;
      if (e.type !== 'region' && !Ent.closedPolygon(e)) { skipped++; continue; }
      const planeMat = (pl) => {
        const pn = Ent.planeNormal3(pl);
        return [pl.x.x, pl.x.y, pl.x.z || 0, 0, pl.y.x, pl.y.y, pl.y.z || 0, 0, pn.x, pn.y, pn.z, 0, pl.o.x, pl.o.y, pl.o.z || 0, 1];
      };
      const s = e.type === 'region' ? K(api, 'Surface', () => {
        const fc = Kernel.extrudeRegion({ pts: e.loops[0] }, e.loops.slice(1).map((l) => ({ pts: l })), 1).faces.find((f0) => Math.abs(f0.center.z) < 1e-9);
        return fc && Ent.hasPlane && Ent.hasPlane(e) ? Kernel.transformed(fc, planeMat(e.plane)) : fc;
      }) : K(api, 'Surface', () => Kernel.planarSurface(e));
      if (s) { api.add(surfEnt(s, 'Planar surface', e)); api.remove(id); n++; }
    }
    api.log(`${n} object(s) converted to surfaces.${skipped ? ` ${skipped} open or non-planar object(s) skipped.` : ''}`);
  }

  /* ================= mesh modeling ================= */
  /* polygon mesh { v: [[x,y,z]], f: [[i,j,k,l]] } helpers */
  function gridQuads(rows, cols, at, closedU) {   // at(i,j) -> point; returns { v, f }
    const v = [], f = [], cu = closedU ? cols : cols + 1;
    for (let i = 0; i <= rows; i++) for (let j = 0; j < cu; j++) v.push(at(i, j));
    const id = (i, j) => i * cu + (closedU ? j % cols : j);
    for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) f.push([id(i, j), id(i, j + 1), id(i + 1, j + 1), id(i + 1, j)]);
    return { v, f };
  }
  function weld(m, tol = 1e-9) {
    const map = new Map(), v = [], idx = m.v.map((p) => { const k = p.map((c) => Math.round(c / Math.max(tol, 1e-12))).join(','); if (!map.has(k)) { map.set(k, v.length); v.push(p); } return map.get(k); });
    const f = m.f.map((fc) => fc.map((i) => idx[i]).filter((x, k, a) => a[(k + 1) % a.length] !== x)).filter((fc) => fc.length >= 3);
    return { v, f };
  }
  function meshBox(a, b, h, n = 3) {
    const [x0, x1] = [Math.min(a.x, b.x), Math.max(a.x, b.x)], [y0, y1] = [Math.min(a.y, b.y), Math.max(a.y, b.y)], zb = a.z || 0, z0 = zb + Math.min(0, h), z1 = zb + Math.max(0, h);
    const parts = [], L = (s, e, t) => s + (e - s) * t;
    const face = (fn) => parts.push(gridQuads(n, n, (i, j) => fn(i / n, j / n), false));
    face((u, w) => [L(x0, x1, w), L(y1, y0, u), z0]); face((u, w) => [L(x0, x1, w), L(y0, y1, u), z1]);
    face((u, w) => [L(x0, x1, w), y0, L(z0, z1, u)]); face((u, w) => [L(x1, x0, w), y1, L(z0, z1, u)]);
    face((u, w) => [x0, L(y1, y0, w), L(z0, z1, u)]); face((u, w) => [x1, L(y0, y1, w), L(z0, z1, u)]);
    const v = [], f = []; for (const p of parts) { const o = v.length; v.push(...p.v); f.push(...p.f.map((fc) => fc.map((i) => i + o))); }
    return weld({ v, f }, Math.max(x1 - x0, y1 - y0, z1 - z0) * 1e-7);
  }
  function meshRevolve(profile, c, seg) {   // profile: [[r, z]] from bottom to top, revolved about the z axis at c
    const cz = c.z || 0;
    const m = gridQuads(profile.length - 1, seg, (i, j) => { const a = j / seg * 2 * Math.PI, [r, z] = profile[i]; return [c.x + r * Math.cos(a), c.y + r * Math.sin(a), cz + z]; }, true);
    return weld(m, 1e-7 * (1 + profile.reduce((a, q) => Math.max(a, Math.abs(q[0]) + Math.abs(q[1])), 0)));
  }
  function meshPrimitive(kind, p) {
    const seg = 12;
    if (kind === 'Box') return meshBox(p.a, p.b, p.h);
    if (kind === 'Cylinder') {
      const pr = [[0, 0], [p.r, 0], [p.r, p.h / 3], [p.r, 2 * p.h / 3], [p.r, p.h], [0, p.h]];
      return meshRevolve(p.h < 0 ? pr.reverse() : pr, p.c, seg);
    }
    if (kind === 'Cone') {
      const pr = [[0, 0], [p.r, 0], [p.r * 2 / 3, p.h / 3], [p.r / 3, 2 * p.h / 3], [0, p.h]];
      return meshRevolve(p.h < 0 ? pr.reverse() : pr, p.c, seg);
    }
    if (kind === 'Sphere') { const rings = 6, pr = []; for (let i = 0; i <= rings; i++) { const t = -Math.PI / 2 + Math.PI * i / rings; pr.push([p.r * Math.cos(t), p.r * Math.sin(t)]); } return meshRevolve(pr, p.c, seg); }
    if (kind === 'Pyramid') {
      const pr = [[0, 0], [p.r, 0], [p.r * 2 / 3, p.h / 3], [p.r / 3, 2 * p.h / 3], [0, p.h]];
      return meshRevolve(p.h < 0 ? pr.reverse() : pr, p.c, 4);
    }
    if (kind === 'Torus') { const cz = p.c.z || 0; const m = gridQuads(8, seg, (i, j) => { const a = j / seg * 2 * Math.PI, t = i / 8 * 2 * Math.PI, rr = p.R + p.r * Math.cos(t); return [p.c.x + rr * Math.cos(a), p.c.y + rr * Math.sin(a), cz + p.r * Math.sin(t)]; }, true); return weld(m, 1e-7 * (p.R + p.r)); }
    return null;
  }
  /* Catmull–Clark subdivision of a polygon mesh (one level) */
  /* m.c: creased edges ("a,b" with a < b): kept sharp through every level */
  function catmullClark(m) {
    const V = m.v, F = m.f, nv = V.length, crease = new Set(m.c || []);
    const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
    const fp = F.map((fc) => mul(fc.reduce((s, i) => add(s, V[i]), [0, 0, 0]), 1 / fc.length));
    const ek = (a, b) => (a < b ? a + ',' + b : b + ',' + a);
    const edges = new Map();
    F.forEach((fc, fi) => fc.forEach((a, k) => { const b = fc[(k + 1) % fc.length], key = ek(a, b); const e = edges.get(key) || { a: Math.min(a, b), b: Math.max(a, b), faces: [] }; e.faces.push(fi); edges.set(key, e); }));
    const ePt = new Map(), out = V.map((p) => p.slice());
    for (const [key, e] of edges) {
      const mid = mul(add(V[e.a], V[e.b]), 0.5);
      ePt.set(key, e.faces.length === 2 && !crease.has(key) ? mul(add(add(V[e.a], V[e.b]), add(fp[e.faces[0]], fp[e.faces[1]])), 0.25) : mid);
    }
    // vertex points
    const vFaces = Array.from({ length: nv }, () => []), vEdges = Array.from({ length: nv }, () => []);
    F.forEach((fc, fi) => fc.forEach((i) => vFaces[i].push(fi)));
    for (const [key, e] of edges) { vEdges[e.a].push(e); vEdges[e.b].push(e); }
    for (let i = 0; i < nv; i++) {
      const n = vFaces[i].length; if (!n) continue;
      const sharp = vEdges[i].filter((e) => e.faces.length < 2 || crease.has(ek(e.a, e.b)));
      if (sharp.length >= 2) {   // boundary or crease vertex: smooth along the sharp curve; 3+ sharp edges make a corner
        if (sharp.length === 2) { const o1 = sharp[0].a === i ? sharp[0].b : sharp[0].a, o2 = sharp[1].a === i ? sharp[1].b : sharp[1].a; out[i] = add(mul(V[i], 0.75), mul(add(V[o1], V[o2]), 0.125)); }
        continue;
      }
      const Fq = mul(vFaces[i].reduce((s, fi) => add(s, fp[fi]), [0, 0, 0]), 1 / n);
      const Rq = mul(vEdges[i].reduce((s, e) => add(s, mul(add(V[e.a], V[e.b]), 0.5)), [0, 0, 0]), 1 / vEdges[i].length);
      out[i] = mul(add(add(Fq, mul(Rq, 2)), mul(V[i], n - 3)), 1 / n);
    }
    const v = out.slice(), eIdx = new Map(), fIdx = fp.map((p) => { v.push(p); return v.length - 1; });
    for (const [key, p] of ePt) { eIdx.set(key, v.length); v.push(p); }
    const f = [];
    F.forEach((fc, fi) => fc.forEach((a, k) => { const b = fc[(k + 1) % fc.length], z = fc[(k + fc.length - 1) % fc.length]; f.push([a, eIdx.get(ek(a, b)), fIdx[fi], eIdx.get(ek(z, a))]); }));
    const c = [];
    for (const key of crease) { const e = edges.get(key); if (!e) continue; const m0 = eIdx.get(key); c.push(ek(e.a, m0), ek(m0, e.b)); }
    return { v, f, c };
  }
  const levelMesh = (base, level) => { let m = base; for (let i = 0; i < level; i++) m = catmullClark(m); return m; };
  /* polygon mesh -> entity mesh (flat v, triangles t) and its polygon edges for display */
  function meshEntity(pm, level, extra = {}) {
    const m = levelMesh(pm, level), v = [], t = [], edges = [];
    for (const p of m.v) v.push(p[0], p[1], p[2]);
    const seen = new Set();
    for (const fc of m.f) {
      for (let k = 1; k < fc.length - 1; k++) t.push(fc[0], fc[k], fc[k + 1]);
      fc.forEach((a, k) => { const b = fc[(k + 1) % fc.length], key = a < b ? a + ',' + b : b + ',' + a; if (seen.has(key)) return; seen.add(key); edges.push(...m.v[a], ...m.v[b]); });
    }
    return { type: 'solid', kind: 'Mesh', isMesh: true, mesh: { v, t }, edges, pmesh: { v: pm.v, f: pm.f, ...(pm.c && pm.c.length ? { c: pm.c } : {}) }, smooth: level, ...extra };
  }
  function* MESH(api) {
    const k = yield req('keyword', 'Enter an option [Box/Cone/Cylinder/Pyramid/Sphere/Torus] <Box>', { options: ['Box', 'Cone', 'Cylinder', 'Pyramid', 'Sphere', 'Torus'], default: { option: 'Box' } });
    const kind = opt(k) || 'Box', p = {};
    const wp = (window.View3D && View3D.active && View3D.active() && View3D.workingPlane) ? View3D.workingPlane() : null;
    const wn = wp && Ent.planeNormal3 ? Ent.planeNormal3(wp) : { x: 0, y: 0, z: 1 };
    const zDir = wp ? [wn.x, wn.y, wn.z] : true;
    const toL = (q) => (wp && Ent.planeFrom3D ? { ...Ent.planeFrom3D(wp, q), z: (q.x - wp.o.x) * wn.x + (q.y - wp.o.y) * wn.y + ((q.z || 0) - (wp.o.z || 0)) * wn.z } : { x: q.x, y: q.y, z: q.z || 0 });
    if (kind === 'Box') {
      p.a = yield req('point', 'Specify first corner'); if (!isPt(p.a)) return;
      const aL = toL(p.a);
      api.preview = (c) => { const cL = toL(c); return [{ type: 'pline', closed: true, pts: [P(aL.x, aL.y), P(cL.x, aL.y), P(cL.x, cL.y), P(aL.x, cL.y)], plane: wp || undefined }]; };
      p.b = yield req('point', 'Specify other corner', { base: p.a, noOrtho: true }); api.preview = null; if (!isPt(p.b)) return;
      p.h = yield req('distance', `Specify height <${f(api.S.lastHeight || 10)}>`, { base: p.a, zDir, default: api.S.lastHeight || 10 }); if (typeof p.h !== 'number' || !p.h) return;
      p.a = aL; p.b = toL(p.b);
    } else {
      p.c = yield req('point', `Specify center point of ${kind.toLowerCase()}`); if (!isPt(p.c)) return;
      p.r = yield req('distance', kind === 'Torus' ? 'Specify radius of torus' : 'Specify base radius', { base: p.c }); if (typeof p.r !== 'number' || p.r <= 0) return;
      if (kind === 'Torus') { p.R = p.r; p.r = yield req('distance', 'Specify tube radius', { default: p.R / 4 }); if (typeof p.r !== 'number' || p.r <= 0 || p.r >= p.R) return; }
      else if (kind !== 'Sphere') { p.h = yield req('distance', `Specify height <${f(api.S.lastHeight || 10)}>`, { base: p.c, zDir, default: api.S.lastHeight || 10 }); if (typeof p.h !== 'number' || !p.h) return; }
      p.c = toL(p.c);
    }
    if (p.h) api.S.lastHeight = p.h;
    const pm = meshPrimitive(kind, p);
    if (wp) pm.v = pm.v.map((q) => { const w0 = Ent.planeTo3D(wp, { x: q[0], y: q[1] }); return [w0.x + wn.x * q[2], w0.y + wn.y * q[2], (w0.z || 0) + wn.z * q[2]]; });
    api.add(meshEntity(pm, 0));
    api.log(`Mesh ${kind.toLowerCase()} created (${pm.f.length} faces). MESHSMOOTHMORE smooths it, CONVTOSOLID turns it into a solid.`);
  }
  function* pickMeshes(api, prompt) {
    const ids = yield* sel(api, prompt); if (!ids) return [];
    const es = ids.map((id) => api.get(id)).filter((e) => e && e.isMesh && e.pmesh);
    if (!es.length) api.log('Select mesh objects (MESH, MESHSMOOTH).');
    return es;
  }
  const keepM = (e, out) => { const o = { ...out, ...keep(e) }; if (e && e.m) o.m = e.m.slice(); return o; };
  function* MESHSMOOTHMORE(api) { for (const e of yield* pickMeshes(api, 'Select mesh objects to smooth more')) { if ((e.smooth || 0) >= 4) { api.log('The mesh is already at the highest smoothness (4).'); continue; } api.replace(e.id, keepM(e, meshEntity(e.pmesh, (e.smooth || 0) + 1))); } }
  function* MESHSMOOTHLESS(api) { for (const e of yield* pickMeshes(api, 'Select mesh objects to smooth less')) { if (!e.smooth) { api.log('The mesh has no smoothing.'); continue; } api.replace(e.id, keepM(e, meshEntity(e.pmesh, e.smooth - 1))); } }
  function* MESHREFINE(api) { for (const e of yield* pickMeshes(api, 'Select mesh objects to refine')) { const m = levelMesh(e.pmesh, Math.max(1, e.smooth || 0)); api.replace(e.id, keepM(e, meshEntity(m, 0))); } }
  function* MESHSMOOTH(api) {
    const ids = yield* sel(api, 'Select solids or surfaces to convert to mesh'); if (!ids) return;
    let n = 0;
    for (const id of ids) {
      const e = api.get(id); if (!e || e.type !== 'solid' || e.isMesh) continue;
      const m = Solid3D.world(e), v = [], fcs = [];
      for (let i = 0; i < m.v.length; i += 3) v.push([m.v[i], m.v[i + 1], m.v[i + 2]]);
      for (let i = 0; i < m.t.length; i += 3) fcs.push([m.t[i], m.t[i + 1], m.t[i + 2]]);
      api.replace(id, { ...meshEntity(weld({ v, f: fcs }, 1e-7), 0), ...keep(e) }); n++;
    }
    api.log(`${n} object(s) converted to mesh.`);
  }
  function* CONVTOSOLID(api) {
    const es = yield* pickMeshes(api, 'Select mesh objects to convert'); if (!es.length) return;
    const exactOk = window.Kernel && (Kernel.ok() || (yield* kernelReady(api)));
    let n = 0;
    for (const e of es) {
      const m = Solid3D.world(e);
      let out = null;
      if (exactOk && m.t.length / 3 <= 6000) out = K(api, 'Convert to solid', () => ent(Kernel.meshToSolid(m), 'Solid'));
      if (!out) { const vol = CSG3.massProps(m).volume; if (Math.abs(vol) < 1e-9) { api.log('The mesh is not closed; it cannot become a solid.'); continue; } out = { type: 'solid', kind: 'Solid', mesh: { v: Array.from(vol < 0 ? CSG3.flip(m).v : m.v), t: Array.from(vol < 0 ? CSG3.flip(m).t : m.t) } }; }
      api.replace(e.id, { ...out, ...keep(e) }); n++;
    }
    api.log(`${n} mesh object(s) converted to solids.`);
  }
  /* Split a polygon mesh by a plane. Faces are clipped to each side; the new vertices on an edge are
     shared by both faces that meet there, so each half stays welded. */
  function splitMeshByPlane(pm, p0, n) {
    const EPS = 1e-9;
    const V = pm.v, F = pm.f;
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const d = V.map((v) => dot([v[0] - p0[0], v[1] - p0[1], v[2] - p0[2]], n));
    const side = () => ({ v: [], f: [], vmap: new Map(), emap: new Map() });
    const A = side(), B = side();
    const addV = (s, i) => {
      let k = s.vmap.get(i);
      if (k == null) { k = s.v.length; s.v.push(V[i].slice()); s.vmap.set(i, k); }
      return k;
    };
    const addEdge = (s, i, j) => {
      const a = Math.min(i, j), b = Math.max(i, j), key = `${a}:${b}`;
      let k = s.emap.get(key);
      if (k == null) {
        const t = d[a] / (d[a] - d[b]);
        k = s.v.length;
        s.v.push([V[a][0] + (V[b][0] - V[a][0]) * t, V[a][1] + (V[b][1] - V[a][1]) * t, V[a][2] + (V[b][2] - V[a][2]) * t]);
        s.emap.set(key, k);
      }
      return k;
    };
    const clip = (s, poly, ds, positive) => {
      const inside = (x) => (positive ? x >= -EPS : x <= EPS);
      const out = [];
      const push = (k) => { if (out[out.length - 1] !== k) out.push(k); };
      for (let i = 0; i < poly.length; i++) {
        const j = (i + 1) % poly.length, da = ds[i], db = ds[j];
        const ia = inside(da), ib = inside(db);
        if (ia) push(addV(s, poly[i]));
        if (ia !== ib) push(addEdge(s, poly[i], poly[j]));
      }
      if (out.length > 1 && out[0] === out[out.length - 1]) out.pop();
      return out;
    };
    for (const fc of F) {
      const ds = fc.map((i) => d[i]);
      const pos = ds.some((x) => x > EPS), neg = ds.some((x) => x < -EPS);
      if (!neg) { A.f.push(fc.map((i) => addV(A, i))); continue; }
      if (!pos) { B.f.push(fc.map((i) => addV(B, i))); continue; }
      const pa = clip(A, fc, ds, true); if (pa.length >= 3) A.f.push(pa);
      const pb = clip(B, fc, ds, false); if (pb.length >= 3) B.f.push(pb);
    }
    return [A, B].map((s) => ({ v: s.v, f: s.f })).filter((m) => m.f.length);
  }
  function* MESHSPLIT(api) {
    const es = yield* pickMeshes(api, 'Select mesh objects to split'); if (!es.length) return;
    const e = es[0];
    const k = yield req('keyword', 'Specify the cutting plane [2Points/XY/YZ/ZX] <2Points>', { options: ['2Points', 'XY', 'YZ', 'ZX'], default: { option: '2Points' } });
    const o = opt(k) || '2Points';
    let p0, n;
    if (o === 'XY' || o === 'YZ' || o === 'ZX') {
      n = o === 'XY' ? [0, 0, 1] : o === 'YZ' ? [1, 0, 0] : [0, 1, 0];
      const at = yield req('point', `Specify a point on the ${o} plane`);
      if (!isPt(at)) return;
      p0 = [at.x, at.y, at.z || 0];
    } else {
      const a = yield req('point', 'Specify first point on the cutting line');
      if (!isPt(a)) return;
      const b = yield req('point', 'Specify second point on the cutting line', { base: a });
      if (!isPt(b) || G.dist(a, b) < 1e-9) return;
      const line = [b.x - a.x, b.y - a.y, (b.z || 0) - (a.z || 0)];
      const vd = (window.View3D && View3D.active && View3D.active() && View3D.state) ? View3D.state.dir : [0, 0, -1];
      n = [line[1] * vd[2] - line[2] * vd[1], line[2] * vd[0] - line[0] * vd[2], line[0] * vd[1] - line[1] * vd[0]];
      if (Math.hypot(n[0], n[1], n[2]) < 1e-9) n = [-line[1], line[0], 0];   // plan view: a vertical plane through the line
      p0 = [a.x, a.y, a.z || 0];
    }
    const worldPm = e.m && window.Solid3D && Solid3D.tx ? { v: e.pmesh.v.map((p) => Solid3D.tx(e.m, p)), f: e.pmesh.f } : e.pmesh;
    const parts = splitMeshByPlane(worldPm, p0, n);
    if (parts.length < 2) { api.log('The cutting plane does not cross the mesh; nothing split.'); return; }
    api.remove(e.id);
    for (const p of parts) api.add({ ...meshEntity(p, 0), ...keep(e) });
    api.log(`Mesh split into ${parts.length} parts.`);
  }

  /* ================= MLEADERSTYLE / TABLESTYLE ================= */
  const ARROWS = ['Closed', 'Open', 'Dot', 'Oblique', 'None'];
  function* styleCmd(api, what) {
    const d = W().doc, key = what === 'mleader' ? 'mleaderStyles' : 'tableStyles', curKey = what === 'mleader' ? 'mleaderStyle' : 'tableStyle';
    const defs = what === 'mleader' ? { Standard: { h: 2.5, arrow: 'closed', asz: 2.5, ld: 3.75, frame: false } } : { Standard: { th: 2.5, titleScale: 1.25, align: 'center', header: true } };
    d[key] = { ...defs, ...(d[key] || {}) };
    const S = api.S; if (!d[key][S[curKey]]) S[curKey] = 'Standard';
    const show = (n) => { const s = d[key][n]; return what === 'mleader' ? `${n}: text ${f(s.h)}, arrow ${s.arrow} ${f(s.asz)}, landing ${f(s.ld)}${s.frame ? ', frame' : ''}${s.anno ? ', annotative' : ''}` : `${n}: text ${f(s.th)}, title ×${f(s.titleScale)}, ${s.align}${s.header === false ? ', no header row' : ''}`; };
    for (;;) {
      const k = yield req('keyword', `Current ${what === 'mleader' ? 'multileader' : 'table'} style: ${S[curKey]}. Enter an option [New/Set current/Modify/List/Delete/eXit] <eXit>`, { options: ['New', 'Set current', 'Modify', 'List', 'Delete', 'eXit'], default: { option: 'eXit' } });
      const o = opt(k); if (!o || o === 'eXit') return;
      if (o === 'List') { api.log(Object.keys(d[key]).map(show).join('\n')); continue; }
      const nm = String((yield req('string', `${o === 'New' ? 'New style name' : 'Style name'} <${o === 'New' ? 'Style' + Object.keys(d[key]).length : S[curKey]}>`, { default: o === 'New' ? 'Style' + Object.keys(d[key]).length : S[curKey] })) || '').trim();
      if (!nm) continue;
      const found = Object.keys(d[key]).find((n) => n.toUpperCase() === nm.toUpperCase());
      if (o === 'New') { if (found) { api.log(`Style "${found}" already exists.`); continue; } d[key] = { ...d[key], [nm]: { ...d[key][S[curKey]] } }; S[curKey] = nm; api.markDirty(); api.log(`Style "${nm}" created (a copy of the current style) and made current.`); continue; }
      if (!found) { api.log(`Style "${nm}" not found.`); continue; }
      if (o === 'Set current') { S[curKey] = found; api.log(`Current style: ${found}.`); continue; }
      if (o === 'Delete') { if (found === 'Standard') { api.log('The Standard style cannot be deleted.'); continue; } const c = { ...d[key] }; delete c[found]; d[key] = c; if (S[curKey] === found) S[curKey] = 'Standard'; api.markDirty(); api.log(`Style "${found}" deleted.`); continue; }
      const st = { ...d[key][found] };
      for (;;) {
        api.log(show(found), 'muted');
        const opts = what === 'mleader' ? ['Text height', 'Arrow', 'Arrow size', 'Landing distance', 'Frame', 'Annotative', 'Done'] : ['Text height', 'Title scale', 'Alignment', 'Header row', 'Done'];
        const m = yield req('keyword', `Change [${opts.join('/')}] <Done>`, { options: opts, default: { option: 'Done' } });
        const mo = opt(m); if (!mo || mo === 'Done') break;
        const num = function* (label, cur) { const v = yield req('distance', `${label} <${f(cur)}>`, { default: cur }); return typeof v === 'number' && v > 0 ? v : cur; };
        if (mo === 'Text height') { if (what === 'mleader') st.h = yield* num('Text height', st.h); else st.th = yield* num('Text height', st.th); }
        else if (mo === 'Arrow size') st.asz = yield* num('Arrow size', st.asz);
        else if (mo === 'Landing distance') { const v = yield req('distance', `Landing distance <${f(st.ld)}>`, { default: st.ld }); if (typeof v === 'number' && v >= 0) st.ld = v; }
        else if (mo === 'Title scale') st.titleScale = yield* num('Title text height / body text height', st.titleScale);
        else if (mo === 'Arrow') { const a = yield req('keyword', `Arrowhead [${ARROWS.join('/')}]`, { options: ARROWS }); if (opt(a)) st.arrow = opt(a).toLowerCase(); }
        else if (mo === 'Alignment') { const a = yield req('keyword', 'Cell text alignment [Left/Center/Right]', { options: ['Left', 'Center', 'Right'] }); if (opt(a)) st.align = opt(a).toLowerCase(); }
        else if (mo === 'Frame') st.frame = !st.frame;
        else if (mo === 'Annotative') st.anno = !st.anno;
        else if (mo === 'Header row') st.header = st.header === false;
      }
      d[key] = { ...d[key], [found]: st }; api.markDirty();
      if (W().refreshAll) W().refreshAll();
      api.log(`Style "${found}" updated; objects using it follow.`);
    }
  }
  function* MLEADERSTYLE(api) { yield* styleCmd(api, 'mleader'); }
  function* TABLESTYLE(api) { yield* styleCmd(api, 'table'); }

  /* ================= FIELD ================= */
  const FIELD_KINDS = ['Date', 'Filename', 'Author', 'SheetNumber', 'SheetTitle', 'SheetCount', 'Area', 'Perimeter', 'Length', 'Radius', 'BlockName', 'Custom'];
  function* FIELD(api) {
    const k = yield req('keyword', `Field [${FIELD_KINDS.join('/')}] <Date>`, { options: FIELD_KINDS, default: { option: 'Date' } });
    const kind = opt(k) || 'Date', fld = { kind: kind.toLowerCase() };
    if (['Area', 'Perimeter', 'Length', 'Radius', 'BlockName'].includes(kind)) {
      const r = yield req('entity', `Select the object whose ${kind.toLowerCase()} the field shows`); if (!r || !r.id) return;
      fld.ref = r.id;
      if (kind !== 'BlockName') { const sc = yield req('number', 'Conversion factor (e.g. 0.000001 for mm² -> m²) <1>', { default: 1 }); if (typeof sc === 'number' && sc > 0 && sc !== 1) fld.factor = sc; }
    } else if (kind === 'Custom') {
      const nm = String((yield req('string', 'Property name (set it with FIELD again or in Drawing Properties)')) || '').trim(); if (!nm) return;
      fld.name = nm;
      const d = W().doc; d.customProps = d.customProps || {};
      const v = yield req('string', `Value of ${nm} <${d.customProps[nm] || ''}>`, { default: d.customProps[nm] || '' });
      d.customProps = { ...d.customProps, [nm]: String(v == null ? '' : v) };
    } else if (kind === 'Author') {
      const d = W().doc; const v = yield req('string', `Author <${d.author || ''}>`, { default: d.author || '' }); d.author = String(v == null ? '' : v);
    }
    const pre = String((yield req('string', 'Text before the value (optional) <>', { default: '' })) || '');
    if (pre) fld.prefix = pre;
    const at = yield req('point', 'Specify start point of text'); if (!isPt(at)) return;
    const h = yield req('distance', `Specify height <${f(api.S.textHeight)}>`, { base: at, default: api.S.textHeight }); if (typeof h !== 'number' || h <= 0) return;
    const e = api.add({ type: 'text', x: at.x, y: at.y, h, rot: 0, text: '', field: fld });
    api.log(`Field inserted: ${Ent.fieldText ? Ent.fieldText(api.get(e.id)) : ''}. It updates automatically.`);
  }

  /* ================= RECOVER ================= */
  /* rebuild a damaged DXF: drop malformed group pairs, close an unfinished file */
  function repairDXF(text) {
    const lines = String(text).replace(/\r/g, '').split('\n');
    const out = [];
    let fixed = 0;
    for (let i = 0; i + 1 < lines.length; ) {
      const c = lines[i].trim();
      if (!/^-?\d+$/.test(c)) { fixed++; i++; continue; }   // not a group code: resynchronise
      out.push(c, lines[i + 1].replace(/\0/g, ''));
      i += 2;
    }
    let s = out.join('\n');
    if (!/\n\s*0\s*\nEOF\s*$/.test(s)) {
      if (/\n\s*0\s*\nSECTION\b[\s\S]*$/.test(s) && !/\n\s*0\s*\nENDSEC\s*$/.test(s.slice(-200))) { s += '\n0\nENDSEC'; fixed++; }
      s += '\n0\nEOF'; fixed++;
    }
    return { text: s + '\n', fixed };
  }
  /* repair a loaded drawing: missing layers, broken objects, missing or self-referencing blocks */
  function repairDoc(d) {
    const fixes = [];
    const badNum = (o, depth = 0) => { if (typeof o === 'number') return !Number.isFinite(o); if (!o || typeof o !== 'object' || depth > 4) return false; for (const k in o) { if (k === 'mesh' || k === 'brep' || k === 'edges' || k === 'pmesh') continue; if (badNum(o[k], depth + 1)) return true; } return false; };
    const finite = (e) => { if (badNum(e)) return false; try { const b = Ent.bbox(e); return [b.x1, b.y1, b.x2, b.y2].every(Number.isFinite); } catch (x) { return false; } };
    const okEnt = (e, inBlock) => {
      if (!e || typeof e !== 'object' || !e.type) return 'object without a type';
      if (e.type === 'insert' && !d.blocks[e.name]) return `reference to missing block "${e.name}"`;
      if (e.type === 'insert' && inBlock && (e.name === inBlock || Ent.usesBlock(e, inBlock))) return `block "${inBlock}" refers to itself`;
      if (e.type === 'pline' && (!e.pts || e.pts.length < 2)) return 'polyline with fewer than 2 vertices';
      if ((e.type === 'circle' || e.type === 'arc') && !(e.r > 0)) return 'circle/arc with zero radius';
      if (e.type === 'hatch' && (!e.loops || !e.loops.some((l) => l && l.length >= 3))) return 'hatch without a boundary';
      if (!finite(e)) return 'invalid coordinates';
      return null;
    };
    const clean = (list, inBlock) => list.filter((e) => { const why = okEnt(e, inBlock); if (why) { fixes.push(why); return false; } return true; });
    for (const [n, b] of Object.entries(d.blocks || {})) { if (!b || !Array.isArray(b.ents)) { delete d.blocks[n]; fixes.push(`damaged block "${n}" removed`); continue; } b.ents = clean(b.ents, n); if (!b.base || !Number.isFinite(b.base.x)) { b.base = P(0, 0); fixes.push(`base point of "${n}" reset`); } }
    d.entities = clean(d.entities || [], null);
    for (const L of d.layouts || []) L.ents = clean(L.ents || [], null);
    const layerNames = new Set((d.layers || []).map((l) => l.name));
    for (const e of [...d.entities, ...(d.layouts || []).flatMap((L) => L.ents)]) if (e.layer && !layerNames.has(e.layer)) { d.layers.push({ name: e.layer, color: 7, visible: true, locked: false, lt: 'CONTINUOUS', lw: 0.25 }); layerNames.add(e.layer); fixes.push(`layer "${e.layer}" recreated`); }
    const ids = new Set(); let maxId = 0;
    for (const e of [...d.entities, ...(d.layouts || []).flatMap((L) => L.ents)]) { if (e.id != null && ids.has(e.id)) { e.id = undefined; fixes.push('duplicate object id renumbered'); } if (e.id != null) { ids.add(e.id); maxId = Math.max(maxId, e.id); } }
    for (const e of [...d.entities, ...(d.layouts || []).flatMap((L) => L.ents)]) if (e.id == null) e.id = ++maxId;
    d.nextId = Math.max(d.nextId || 1, maxId + 1);
    return fixes;
  }
  function pickFile(accept) {
    return new Promise((resolve) => {
      const inp = document.createElement('input');
      inp.type = 'file'; inp.accept = accept; inp.style.display = 'none';
      inp.addEventListener('change', () => { const fl = inp.files[0]; inp.remove(); resolve(fl || null); });
      inp.addEventListener('cancel', () => { inp.remove(); resolve(null); });
      document.body.appendChild(inp); inp.click();
    });
  }
  let pendingRecover = null;
  function recoverText(name, text) { pendingRecover = { name, text }; W().startCommand('RECOVER'); }
  function* RECOVER(api) {
    let src = pendingRecover; pendingRecover = null;
    if (!src) {
      const fl = yield* waitFor(pickFile('.dxf,.dwg,.json,.wcad'));
      if (!fl) return;
      if (/\.dwg$/i.test(fl.name)) {
        api.log('Opening the DWG with recovery…', 'muted');
        try { yield* waitFor(W().openDWGBytes(fl.name, new Uint8Array(yield* waitFor(fl.arrayBuffer())))); } catch (e) { api.log(`The DWG could not be read even with recovery: ${(e && e.message) || e}`, 'err'); return; }
        const fixes = repairDoc(W().doc); W().refreshAll && W().refreshAll();
        api.log(`RECOVER: ${W().doc.entities.length} objects recovered, ${fixes.length} error(s) fixed${fixes.length ? ': ' + summarize(fixes) : ''}.`);
        return;
      }
      src = { name: fl.name, text: yield* waitFor(fl.text()) };
    }
    let fixedText = 0, text = src.text;
    if (/\.dxf$/i.test(src.name)) { const r = repairDXF(text); text = r.text; fixedText = r.fixed; }
    else if (/\.(json|wcad)$/i.test(src.name)) { try { JSON.parse(text); } catch (e) { const cut = text.lastIndexOf('}'); text = cut > 0 ? text.slice(0, cut + 1) : text; fixedText = 1; } }
    W().loadText(src.name, text);
    const fixes = repairDoc(W().doc);
    W().refreshAll && W().refreshAll();
    api.log(`RECOVER: ${W().doc.entities.length} objects recovered, ${fixes.length + fixedText} error(s) fixed${fixes.length ? ': ' + summarize(fixes) : fixedText ? ' (damaged file structure repaired)' : ''}.`);
  }
  const summarize = (fixes) => { const c = {}; for (const x of fixes) c[x] = (c[x] || 0) + 1; return Object.entries(c).slice(0, 6).map(([k, n]) => (n > 1 ? `${n}× ${k}` : k)).join('; '); };

  /* EXTRUDE of open curves makes surfaces, as in AutoCAD */
  const origExtrude = Commands.defs.EXTRUDE && Commands.defs.EXTRUDE[0];
  if (origExtrude) {
    Commands.defs.EXTRUDE[0] = function* (api) {
      const ids = yield* sel(api, 'Select objects to extrude'); if (!ids) return;
      const es = ids.map((id) => api.get(id)).filter(Boolean);
      const isOpen = (e) => (e.type === 'line' || e.type === 'arc' || (e.type === 'pline' && !e.closed && G.dist(e.pts[0], e.pts[e.pts.length - 1]) > 1e-9) || (e.type === 'spline' && !e.closed));
      if (es.length && es.every(isOpen)) return yield* SURFEXTRUDE(api, ids);
      api.setSelection(ids);
      return yield* origExtrude(api);
    };
  }

  Object.assign(Commands.defs, {
    TAPER: [function* (api) { yield* SOLIDEDIT(api, 'Taper'); }, 'Tapers (drafts) faces of a 3D solid by an angle'],
    SEPARATE: [function* (api) { yield* SOLIDEDIT(api, 'Separate'); }, 'Separates a 3D solid made of several lumps into individual solids'],
    SOLIDEDIT: [SOLIDEDIT, 'Edits faces (extrude, move, offset, taper) and bodies (separate, clean, check, shell) of 3D solids'],
    INTERFERE: [INTERFERE, 'Finds where 3D solids overlap, reports the volume and creates interference solids'],
    PLANESURF: [PLANESURF, 'Creates a planar surface from two corners or closed objects'],
    SURFEXTRUDE: [SURFEXTRUDE, 'Extrudes open or closed curves into surfaces'],
    SURFREVOLVE: [SURFREVOLVE, 'Revolves curves into surfaces'],
    SURFLOFT: [SURFLOFT, 'Lofts a surface through cross-section curves'],
    SURFSWEEP: [SURFSWEEP, 'Sweeps a profile curve along a path into a surface'],
    SURFPATCH: [SURFPATCH, 'Makes a surface patch from boundary curves'],
    SURFBLEND: [SURFBLEND, 'Blends two curves into a surface'],
    SURFNETWORK: [SURFNETWORK, 'Makes a surface from a network of U and V curves'],
    SURFSCULPT: [SURFSCULPT, 'Sculpts a solid from surfaces that enclose a volume'],
    SURFTRIM: [SURFTRIM, 'Trims a surface with another surface'],
    SURFUNTRIM: [SURFUNTRIM, 'Restores a trimmed surface to its natural boundary'],
    SURFEXTEND: [SURFEXTEND, 'Extends a surface by a distance'],
    SURFFILLET: [SURFFILLET, 'Fillets surfaces that share an edge'],
    SURFOFFSET: [SURFOFFSET, 'Creates a parallel surface at a distance'],
    THICKEN: [THICKEN, 'Turns surfaces into solids of a given thickness'],
    CONVTOSURFACE: [CONVTOSURFACE, 'Converts closed 2D objects and regions into planar surfaces'],
    MESH: [MESH, 'Creates mesh primitives (box, cone, cylinder, pyramid, sphere, torus)'],
    MESHSMOOTH: [MESHSMOOTH, 'Converts solids and surfaces into mesh objects'],
    MESHSMOOTHMORE: [MESHSMOOTHMORE, 'Increases the smoothness of mesh objects (Catmull-Clark subdivision)'],
    MESHSMOOTHLESS: [MESHSMOOTHLESS, 'Decreases the smoothness of mesh objects'],
    MESHREFINE: [MESHREFINE, 'Multiplies the faces of mesh objects at the current smoothness'],
    MESHSPLIT: [MESHSPLIT, 'Splits a mesh object by a plane'],
    SOLIDCHECK: [SOLIDCHECK, 'Checks that selected 3D solids are valid'],
    CURVATURE: [CURVATURE, 'Reports the curvature of solids and surfaces (mesh estimate)'],
    DRAFTANALYSIS: [DRAFTANALYSIS, 'Reports the draft angle of faces for a pull direction'],
    CONVTOSOLID: [CONVTOSOLID, 'Converts closed mesh objects into 3D solids'],
    MLEADERSTYLE: [MLEADERSTYLE, 'Creates and changes multileader styles (text height, arrowhead, landing, frame)'],
    TABLESTYLE: [TABLESTYLE, 'Creates and changes table styles (text height, title size, alignment, header row)'],
    FIELD: [FIELD, 'Inserts text that updates itself: date, file name, sheet number, area, length…'],
    RECOVER: [RECOVER, 'Opens a damaged drawing, repairing what it can'],
  });
  Object.assign(Commands.aliases, { INF: 'INTERFERE', SURFEXT: 'SURFEXTRUDE', MLS: 'MLEADERSTYLE', TS: 'TABLESTYLE' });
  window.CadoraPlus4 = { catmullClark, meshPrimitive, meshEntity, repairDXF, repairDoc, recoverText, levelMesh, weld };
})();
