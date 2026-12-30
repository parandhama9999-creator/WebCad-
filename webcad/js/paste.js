// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* COPYCLIP, COPYBASE, CUTCLIP, CUTBASE, PASTECLIP, PASTEBLOCK, PASTEORIG.
 * What was copied in one view is pasted in another one with the same look: a shape copied from the Top or the Front view and
 * pasted in the Right view stands up in the Right view, the same way round and through the point that is clicked.
 *   - a view that looks straight at a plane (Top, Front, Right ...), a sketch and a tilted UCS give the plane to paste on;
 *   - in a turned view the objects keep their direction in space; flat objects lie down on the face of a solid under the pointer
 *     (Dynamic UCS; DYNAMICUCS turns that off). */
(() => {
  'use strict';
  const W = () => window.WebCAD, S3 = () => window.Solid3D, isPt = (r) => r && typeof r.x === 'number', req = (type, prompt, o = {}) => ({ type, prompt, ...o });
  const in3D = () => !!(window.View3D && View3D.active && View3D.active());
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const arr = (p) => [p.x, p.y, p.z || 0], obj = (a) => ({ x: a[0], y: a[1], z: a[2] });
  const SPACE = new Set(['solid', 'poly3d', 'helix']);      // these have a place in space of their own; everything else is flat
  const frame = (pl) => { const x = arr(pl.x), y = arr(pl.y); return { o: arr(pl.o), x, y, n: cross(x, y) }; };
  const XY = frame({ o: { x: 0, y: 0, z: 0 }, x: { x: 1, y: 0, z: 0 }, y: { x: 0, y: 1, z: 0 } });
  const planeOf = (e) => (Ent.hasPlane(e) ? frame(e.plane) : XY), along = (a, b) => dot(a.n, b.n) > 1 - 1e-9, parallel = (a, b) => Math.abs(dot(a.n, b.n)) > 1 - 1e-9;

  /* the plane that is worked on now; null in a turned view, where no plane faces the user */
  function planeNow() {
    const sk = window.FeatureMgr && FeatureMgr.activePlane('LINE'); if (sk) return frame(sk);
    if (in3D()) { const v = View3D.workingPlane(); if (v) return frame(v); if (View3D.state.view !== 'Top') return null; }
    const u = W().doc.ucs, a = (u && u.ang) || 0; return a && !W().api.inLayout() ? frame({ o: { x: 0, y: 0, z: 0 }, x: { x: Math.cos(a), y: Math.sin(a) }, y: { x: -Math.sin(a), y: Math.cos(a) } }) : XY;
  }
  const cmdPlane = () => { const i = W()._int, c = i && i.cmd(); return c && c.plane ? c.plane : null; };
  /* a point given to a command, in space: the pointer gives world points until the command has a plane; typed points count on the plane faced */
  function inSpace(p, typed) {
    const pl = cmdPlane(); if (pl) return arr(Ent.planeTo3D(pl, p));
    if (typed && in3D()) { const f = planeNow(); if (f) return add(add(add(f.o, f.x, p.x), f.y, p.y), f.n, p.z || 0); }
    return arr(p);
  }

  let from0 = null, base0 = null, unit0 = 1, from = null, base = null;      // the plane faced when the objects were copied, and the base point given (in space)
  function take(api, ids, b) { api.setClipboard(ids.map((id) => api.get(id))); from0 = planeNow(); base0 = b || null; unit0 = Ent.mm(); }
  function read(api) { const clip = api.getClipboard(); if (!clip || !clip.length) { api.log('The clipboard is empty.'); return null; } const k = unit0 / Ent.mm(); from = from0 && k !== 1 ? { ...from0, o: from0.o.map((v) => v * k) } : from0; base = base0 && base0.map((v) => v * k); return Ent.sized(clip, k); }      // copied in a drawing with another unit: the real size stays

  /* the corners of an object in space */
  function cornersOf(e) {
    if (e.type === 'solid') { const v = S3().world(e).v, out = []; for (let i = 0; i + 2 < v.length; i += 3) out.push([v[i], v[i + 1], v[i + 2]]); return out; }
    if (e.type === 'poly3d') return e.pts.map(arr);
    if (e.type === 'helix') return S3().helixPath(e);
    const b = Ent.bbox({ ...e, plane: undefined }), f = planeOf(e); return [[b.x1, b.y1], [b.x2, b.y1], [b.x2, b.y2], [b.x1, b.y2]].map(([x, y]) => add(add(f.o, f.x, x), f.y, y));
  }
  /* how the clipboard goes to a point: the matrix for a point in space and the plane under it */
  function placing(clip) {
    const flat = clip.every((e) => !SPACE.has(e.type)), own = flat ? planeOf(clip[0]) : null, level = flat && clip.every((e) => parallel(planeOf(e), own));
    // the look to keep: as seen from where it was copied, or on its own plane when that was a turned view
    const src = level ? (from && parallel(from, own) ? from : own) : from || XY;
    const low = [Infinity, Infinity, Infinity]; for (const e of clip) for (const q of cornersOf(e)) { const d = add(q, src.o, -1), l = [dot(d, src.x), dot(d, src.y), dot(d, src.n)]; for (let k = 0; k < 3; k++) low[k] = Math.min(low[k], l[k]); }
    return (face) => {
      const view = planeNow(); let dst = view || (level && face) || null;
      if (dst && along(dst, src) && (!view || !(from && parallel(from, own || from)))) dst = null;      // already lies that way
      const f = dst || src, still = [0, 1, 2].every((k) => Math.abs(f.x[k] - src.x[k]) < 1e-9 && Math.abs(f.y[k] - src.y[k]) < 1e-9);
      const a = base || add(add(add(src.o, src.x, low[0]), src.y, low[1]), src.n, view && still && !face ? 0 : low[2]);      // seen straight on, nothing changes its depth
      return { f, src, at: (p) => { const R = (v) => add(add(f.x.map((c) => c * dot(v, src.x)), f.y, dot(v, src.y)), f.n, dot(v, src.n)), X = R([1, 0, 0]), Y = R([0, 1, 0]), Z = R([0, 0, 1]), t = add(p, R(a), -1); return [...X, 0, ...Y, 0, ...Z, 0, ...t, 1].map((v) => (Math.abs(v) < 1e-12 ? 0 : v)); } };
    };
  }
  /* a flat object told in the usual axes of its plane (those of the view that looks at it); on the XY plane it needs no plane at all */
  const FACING = [['z', 1, [1, 0, 0], [0, 1, 0]], ['z', -1, [-1, 0, 0], [0, 1, 0]], ['y', -1, [1, 0, 0], [0, 0, 1]], ['y', 1, [-1, 0, 0], [0, 0, 1]], ['x', 1, [0, 1, 0], [0, 0, 1]], ['x', -1, [0, -1, 0], [0, 0, 1]]];
  function settle(e) {
    const f = planeOf(e), ax = FACING.find(([k, s]) => f.n[{ x: 0, y: 1, z: 2 }[k]] * s > 1 - 1e-12); if (!ax) return e;
    const n = cross(ax[2], ax[3]), d = dot(f.o, n), m = [dot(f.x, ax[2]), dot(f.x, ax[3]), dot(f.y, ax[2]), dot(f.y, ax[3]), dot(f.o, ax[2]), dot(f.o, ax[3])];
    const t = Ent.transform({ ...e, plane: undefined }, m); delete t.plane;
    if (!(ax[0] === 'z' && ax[1] === 1 && Math.abs(d) < 1e-9)) t.plane = { o: obj(n.map((c) => c * d + 0)), x: obj(ax[2]), y: obj(ax[3]) };
    return t;
  }
  function moved(e, M) {
    if (e.type === 'helix') { const c = S3().xformPt3(M, { x: e.cx, y: e.cy, z: e.z || 0 }); return { ...e, cx: c.x, cy: c.y, z: c.z }; }      // a helix always stands upright
    if (e.type === 'solid' || e.type === 'poly3d') return S3().transformEnt3D(e, M);
    if (!Ent.hasPlane(e) && M[0] === 1 && M[5] === 1 && M[10] === 1 && !M[14]) return Ent.transform(e, [1, 0, 0, 1, M[12], M[13]]);
    const pl = Ent.hasPlane(e) ? e.plane : { o: obj([0, 0, 0]), x: obj([1, 0, 0]), y: obj([0, 1, 0]) };
    return settle(S3().transformEnt3D({ ...e, plane: pl }, M));
  }
  /* names of blocks that had to change on the way into this drawing */
  const renamed = (clip, back) => { const n = back.names || {}; return Object.keys(n).length ? clip.map((e) => ({ ...e, ...(e.type === 'insert' && n[e.name] ? { name: n[e.name] } : {}), ...(e._pic && n[e._pic.name] ? { _pic: { ...e._pic, name: n[e._pic.name] } } : {}) })) : clip; };
  /* new objects; a dimension that was tied to a copied object is tied to the new copy of it */
  function addAll(api, list) {
    const ids = new Map(), dims = [];
    for (const e of list) { const { id, assoc, ...t } = e; if (!api.layerExists(t.layer)) t.layer = '0'; const n = api.add(t); if (id != null) ids.set(id, n.id); if (assoc) dims.push([n, assoc]); }
    for (const [n, assoc] of dims) if (Object.values(assoc).every((q) => !q || q.id == null || ids.has(q.id))) n.assoc = Object.fromEntries(Object.entries(assoc).map(([k, q]) => [k, q && q.id != null ? { ...q, id: ids.get(q.id) } : q]));
  }
  const faceNow = () => { const d = in3D() && !cmdPlane() && View3D.dynPlane ? View3D.dynPlane() : null; return d ? frame(d) : null; };
  /* asks for the point and shows the objects there (inSpace: the preview gets world points); returns [plane of the face, point in space] */
  function* ask(show) {
    const api = W().api; let face = null; api.preview = (c) => { face = faceNow(); return show(face, arr(c)); };
    const typed0 = cmdPlane(), p = yield req('point', 'Specify insertion point', { inSpace: true }); api.preview = null; if (!isPt(p)) return null;
    const typed = in3D() && !typed0 && !cmdPlane(); return [typed ? null : face, inSpace(p, typed)];
  }

  function* COPYCLIP(api) {
    const ids = yield req('select', 'Select objects'); if (!ids || !ids.length) return;
    take(api, ids); api.log(`${ids.length} object(s) copied to clipboard.`);
  }
  function* CUTCLIP(api) {
    const ids = yield* Commands.selectObjects(api); if (!ids) return;
    take(api, ids); ids.forEach((id) => api.remove(id)); api.log(`${ids.length} object(s) cut to clipboard.`);
  }
  const told = (b) => `${Ent.fmt(b[0])},${Ent.fmt(b[1])}${Math.abs(b[2]) > 1e-9 ? ',' + Ent.fmt(b[2]) : ''}`;
  function* baseOf() { const free = !cmdPlane(), b = yield req('point', 'Specify base point'); return isPt(b) ? inSpace(b, free && !cmdPlane()) : null; }
  function* COPYBASE(api) {
    const b = yield* baseOf(); if (!b) return;
    const ids = yield req('select', 'Select objects'); if (!ids || !ids.length) return;
    take(api, ids, b); api.log(`${ids.length} object(s) copied with base point ${told(b)}.`);
  }
  function* CUTBASE(api) {
    const ids = yield* Commands.selectObjects(api, 'Select objects to cut with base point'); if (!ids) return;
    const b = yield* baseOf(); if (!b) return;
    take(api, ids, b); ids.forEach((id) => api.remove(id)); api.log(`${ids.length} object(s) cut to clipboard with base point ${told(b)}.`);
  }
  function* PASTECLIP(api) {
    let clip = read(api); if (!clip) return; const back = api.bringDefs(); clip = renamed(clip, back); let done = false;      // first the blocks and styles: without them an insertion has no size, and the base point would be its own point, which can be far from what it shows
    try { const put = placing(clip), all = (face, p) => { const M = put(face).at(p); return clip.map((e) => moved(e, M)); }, r = yield* ask(all); if (r) { addAll(api, all(...r)); done = true; } } finally { if (!done) back(); }      // (also after Esc)
  }
  function* PASTEORIG(api) {
    let clip = read(api); if (!clip) return; clip = renamed(clip, api.bringDefs()); addAll(api, clip); api.log(`${clip.length} object(s) pasted at their original coordinates.`);
  }
  function* PASTEBLOCK(api) {
    let clip = read(api); if (!clip) return;
    const back = api.bringDefs(); clip = renamed(clip, back); const put = placing(clip), flat = clip.every((e) => !SPACE.has(e.type)); let n = 1; while (api.blocks()['A$C' + n]) n++; const name = 'A$C' + n;
    const strip = (e) => { const { id, assoc, ...t } = e; return t; };
    // flat objects are drawn on the XY plane of the block and the insertion carries the plane; solids are turned inside the block
    const flatOut = (f) => [f.x[0], f.y[0], f.n[0], 0, f.x[1], f.y[1], f.n[1], 0, f.x[2], f.y[2], f.n[2], 0, 0, 0, 0, 1];
    const define = (w) => { const T = w.at([0, 0, 0]), M = flat ? S3().mmul(flatOut(w.f), T) : T; api.defineBlock(name, { base: { x: 0, y: 0 }, ents: clip.map((e) => strip(moved(e, M))) }); };
    const insert = (w, p) => (flat ? settle({ type: 'insert', name, x: 0, y: 0, sx: 1, sy: 1, rot: 0, plane: { o: obj(p), x: obj(w.f.x), y: obj(w.f.y) } }) : { type: 'insert', name, x: p[0], y: p[1], ...(Math.abs(p[2]) > 1e-9 ? { z: p[2] } : {}), sx: 1, sy: 1, rot: 0 });
    let key = ''; const show = (face, p) => { const w = put(face), k = JSON.stringify([w.f, w.src]); if (k !== key) { key = k; define(w); } return [insert(w, p)]; };
    let done = false;
    try { const r = yield* ask(show); if (r) { api.add(show(...r)[0]); done = true; api.log(`Pasted as block ${name}.`); } } finally { if (!done) back(); }
  }

  Object.assign(Commands.defs, {
    COPYCLIP: [COPYCLIP, 'Copy objects to the clipboard'], CUTCLIP: [CUTCLIP, 'Cut objects to the clipboard'], COPYBASE: [COPYBASE, 'Copy objects to the clipboard with a base point'], CUTBASE: [CUTBASE, 'Cut selected objects with a base point to the clipboard'],
    PASTECLIP: [PASTECLIP, 'Paste objects from the clipboard onto the plane of the current view'], PASTEBLOCK: [PASTEBLOCK, 'Paste the clipboard as a block'], PASTEORIG: [PASTEORIG, 'Paste the clipboard at its original coordinates'],
  });
})();
