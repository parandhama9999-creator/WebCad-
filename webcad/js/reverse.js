// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Cadora — reverse engineering: rebuild a 3D solid from orthographic 2D views.
 *
 * REBUILD asks you to click inside the front (width x height), top (width x depth) and
 * right (depth x height) views of an existing 2D drawing. Each view becomes a closed
 * region (outer boundary plus holes), is extruded across the model box and the three
 * extrusions are intersected. The result is the visual hull of the three views: it always
 * contains the part, and is exact for parts whose three silhouettes determine them
 * (prismatic parts, turned parts, plates with holes...).
 *
 * The geometry half (Reverse.reconstruct) is pure and is tested by
 * webcad/tests/reverse-views.test.js. The command half registers REBUILD in Commands.defs.
 */
'use strict';

const Reverse = (() => {
  /* ------------------------------ loop helpers ------------------------------ */
  const xy = (p) => (Array.isArray(p) ? [p[0], p[1]] : [p.x, p.y]);
  /* drop repeated points and the closing point so a loop is a simple vertex list */
  function clean(loop) {
    const out = [];
    for (const q of loop.map(xy)) {
      const p = [q[0], q[1]];
      const last = out[out.length - 1];
      if (!last || Math.hypot(p[0] - last[0], p[1] - last[1]) > 1e-9) out.push(p);
    }
    while (out.length > 1 && Math.hypot(out[0][0] - out[out.length - 1][0], out[0][1] - out[out.length - 1][1]) <= 1e-9) out.pop();
    return out;
  }
  function signedArea(loop) {
    let a = 0;
    for (let i = 0, n = loop.length; i < n; i++) { const p = loop[i], q = loop[(i + 1) % n]; a += p[0] * q[1] - q[0] * p[1]; }
    return a / 2;
  }
  const ccw = (loop) => (signedArea(loop) < 0 ? loop.slice().reverse() : loop);
  function inside(loop, p) {
    let c = false;
    for (let i = 0, j = loop.length - 1; i < loop.length; j = i++) {
      const a = loop[i], b = loop[j];
      if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) c = !c;
    }
    return c;
  }
  function bboxOf(loops) {
    let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
    for (const l of loops) for (const [x, y] of l) { if (x < x1) x1 = x; if (y < y1) y1 = y; if (x > x2) x2 = x; if (y > y2) y2 = y; }
    return Number.isFinite(x1) ? { x1, y1, x2, y2, w: x2 - x1, h: y2 - y1 } : null;
  }
  /* the smallest boundary around p becomes the outer loop; every loop inside it is a hole */
  function regionAt(loops, p) {
    const q = xy(p);
    const ls = (loops || []).map(clean).filter((l) => l.length >= 3);
    const holding = ls.filter((l) => inside(l, q)).sort((a, b) => Math.abs(signedArea(a)) - Math.abs(signedArea(b)));
    if (!holding.length) return null;
    const outer = holding[0], ao = Math.abs(signedArea(outer));
    const holes = ls.filter((l) => l !== outer && Math.abs(signedArea(l)) < ao && inside(outer, l[0]));
    return { outer, holes };
  }

  /* ------------------------------ geometry ------------------------------ */
  /* one region (outer loop, holes) extruded from z0 to z0 + h as a CSG mesh */
  function extrudeRegion(outer, holes, z0, h) {
    const o = ccw(clean(outer));
    if (o.length < 3) return null;
    const lo = Math.min(z0, z0 + h), hi = Math.max(z0, z0 + h), d = hi - lo;
    if (d < 1e-9) return null;
    let m = CSG3.extrude(o, lo, d);
    for (const hl of holes || []) {
      const hole = clean(hl);
      if (hole.length < 3) continue;
      /* the cutting prism sticks out of both caps so the caps are cut cleanly */
      m = CSG3.boolean('subtract', m, CSG3.extrude(ccw(hole), lo - 1, d + 2));
    }
    return m;
  }
  /* local view coordinates -> world: front is XZ, top is XY, right is YZ */
  const VIEWS = {
    front: { M: [1, 0, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 1], depth: (e) => e.D, label: 'front (width × height)' },
    top: { M: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], depth: (e) => e.H, label: 'top (width × depth)' },
    right: { M: [0, 1, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0, 1], depth: (e) => e.W, label: 'right (depth × height)' },
  };
  const KEYS = ['front', 'top', 'right'];
  const fmt = (n) => String(Math.round(n * 1000) / 1000);

  /* views: { front: [{outer, holes}], top: [...], right: [...] } in drawing coordinates.
     Returns { mesh, extents: {W,H,D}, viewMeshes, warnings } or { error }. */
  function reconstruct(views) {
    const present = KEYS.filter((k) => views[k] && views[k].length);
    if (present.length < 2) return { error: 'At least two views are needed (front, top or right).' };
    const boxes = {};
    for (const k of present) boxes[k] = bboxOf(views[k].flatMap((r) => [clean(r.outer)]));
    if (!boxes[present[0]]) return { error: 'The selected regions are empty.' };
    const tol = Math.max(1e-6, 1e-3 * Math.max(boxes[present[0]].w, boxes[present[0]].h));
    const W = Math.max(boxes.front ? boxes.front.w : 0, boxes.top ? boxes.top.w : 0);
    const H = Math.max(boxes.front ? boxes.front.h : 0, boxes.right ? boxes.right.h : 0);
    const D = Math.max(boxes.top ? boxes.top.h : 0, boxes.right ? boxes.right.w : 0);
    const extents = { W, H, D };
    const warnings = [];
    const cmp = (name, a, b) => { if (a != null && b != null && Math.abs(a - b) > tol) warnings.push(`${name} differs between views (${fmt(a)} vs ${fmt(b)}); the larger one is used.`); };
    cmp('Width', boxes.front && boxes.front.w, boxes.top && boxes.top.w);
    cmp('Height', boxes.front && boxes.front.h, boxes.right && boxes.right.h);
    cmp('Depth', boxes.top && boxes.top.h, boxes.right && boxes.right.w);
    /* pad the extrusions in their own direction so the booleans never meet coplanar caps */
    const pad = Math.max(0.5, 0.01 * Math.max(W, H, D));
    const viewMeshes = {};
    for (const k of present) {
      const b = boxes[k], depth = VIEWS[k].depth(extents);
      let m = null;
      for (const r of views[k]) {
        const outer = clean(r.outer).map(([x, y]) => [x - b.x1, y - b.y1]);
        const holes = (r.holes || []).map((l) => clean(l).map(([x, y]) => [x - b.x1, y - b.y1]));
        const em = extrudeRegion(outer, holes, -pad, depth + 2 * pad);
        if (!em) continue;
        m = m ? CSG3.boolean('union', m, em) : em;
      }
      if (!m) continue;
      viewMeshes[k] = CSG3.transform(m, VIEWS[k].M);
    }
    const built = Object.keys(viewMeshes);
    if (built.length < 2) return { error: 'No usable closed region in two or more views.' };
    let mesh = viewMeshes[built[0]];
    for (const k of built.slice(1)) mesh = CSG3.boolean('intersect', mesh, viewMeshes[k]);
    if (!mesh.t.length) return { error: 'The views do not overlap: the result is empty. Check that the views are aligned.' };
    return { mesh, extents, viewMeshes, warnings };
  }

  /* ------------------------------ REBUILD command ------------------------------ */
  function* REBUILD(api) {
    const req = (type, prompt, o = {}) => ({ type, prompt, ...o });
    const isPt = (r) => r && typeof r.x === 'number';
    const opt = (r) => (r && r.option) || null;
    const picked = { front: [], top: [], right: [] };
    for (const k of KEYS) {
      const seen = new Set();
      for (;;) {
        const p = yield req('point', `Click inside the ${VIEWS[k].label} view or [Skip] <done>`, { noSnap: true, options: ['Skip'] });
        if (opt(p) === 'Skip' || !isPt(p)) break;
        const res = Commands.findBoundary(api, p);
        if (res && res.error) { api.log(res.error, 'err'); continue; }
        if (!res || !res.loops || !res.loops.length) { api.log('No closed area there. Make sure the view outline is closed and on screen.', 'err'); continue; }
        const reg = regionAt(res.loops, p);
        if (!reg) { api.log('Could not find a closed region around that point.', 'err'); continue; }
        const at = bboxOf([reg.outer]), key = [at.x1, at.y1, at.x2, at.y2].map((v) => v.toFixed(4)).join();      // by its place: two equal parts of a view are two regions
        if (seen.has(key)) { api.log('That region is already added.', 'muted'); continue; }
        seen.add(key);
        picked[k].push(reg);
        api.log(`${k} view: region${reg.holes.length ? ` with ${reg.holes.length} hole(s)` : ''} added.`, 'muted');
      }
    }
    const res = reconstruct(picked);
    if (res.error) { api.log(res.error, 'err'); return; }
    for (const w of res.warnings) api.log('Warning: ' + w, 'muted');
    const keep = yield req('keyword', 'Keep the construction extrusions? [Yes/No] <No>', { options: ['Yes', 'No'], default: { option: 'No' } });
    const q6 = (n) => Math.round(n * 1e6) / 1e6;
    const ent = (m, kind) => ({ type: 'solid', kind, mesh: { v: Array.from(m.v, q6), t: Array.from(m.t) } });
    api.add(ent(res.mesh, 'Rebuilt part'));
    if (opt(keep) === 'Yes') for (const [k, m] of Object.entries(res.viewMeshes)) api.add(ent(m, `${k[0].toUpperCase()}${k.slice(1)} view`));
    api.log(`Rebuilt solid ${fmt(res.extents.W)} × ${fmt(res.extents.D)} × ${fmt(res.extents.H)} (X × Y × Z), volume ${fmt(CSG3.volume(res.mesh))}.`);
  }

  if (typeof Commands !== 'undefined') {
    Object.assign(Commands.defs, { REBUILD: [REBUILD, 'Rebuilds a 3D solid from the front, top and right 2D views of a drawing'] });
    Object.assign(Commands.aliases, { RE3D: 'REBUILD' });
  }

  return { reconstruct, extrudeRegion, regionAt, signedArea, clean, bboxOf };
})();
if (typeof module !== 'undefined') module.exports = Reverse;
