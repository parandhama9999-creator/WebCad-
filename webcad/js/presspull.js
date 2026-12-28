// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* PRESSPULL: press or pull an area.
 *   - a closed area between drawn objects becomes a solid (closed shapes inside it become holes);
 *   - a flat face of a solid, or the part of it bounded by objects drawn on it, is pulled out or pressed in;
 *   - the wall of a round hole or shaft gets another radius;
 *   - an open line, arc or curve becomes a surface.
 * The area under the pointer lights up before the click, and its result is shown while the distance is given. */
(() => {
  'use strict';
  const isPt = (r) => r && typeof r.x === 'number', req = (type, prompt, o = {}) => ({ type, prompt, ...o });
  const S3 = () => window.Solid3D, in3D = () => !!(window.View3D && View3D.active && View3D.active()), ready = () => !!(window.Kernel && Kernel.ok && Kernel.ok());
  const add = (p, n, k) => [p[0] + n[0] * k, p[1] + n[1] * k, p[2] + n[2] * k], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = (a) => { const L = Math.hypot(...a) || 1; return a.map((x) => x / L); };
  const arr = (p) => [p.x, p.y, p.z || 0], pt = (a) => ({ x: a[0], y: a[1], z: a[2] });
  const XY = { o: { x: 0, y: 0, z: 0 }, x: { x: 1, y: 0, z: 0 }, y: { x: 0, y: 1, z: 0 } };
  const OPEN = ['line', 'arc', 'pline', 'spline', 'poly3d', 'ellipse', 'circle'], FLAT = ['line', 'arc', 'circle', 'ellipse', 'pline', 'spline'];
  const HOVER = 0x34d1ff, CHOSEN = 0xff8c1a, GROW = 0x4da3ff, CUT = 0xff5a5a;
  const planeOfFace = (o, n) => { const u = unit(cross(Math.abs(n[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], n)), v = cross(n, u); return { o: pt(o), x: pt(u), y: pt(v) }; };
  const planeOf = (e) => (Ent.hasPlane && Ent.hasPlane(e) ? e.plane : null), closeLoop = (l) => (l.length ? [...l, l[0]] : l);

  /* ---------------- finding the area at a point ---------------- */
  function finder(api) {
    const solids = new Map(), regions = new Map(); let sig = '', slow = false;
    /* a solid with its faces, read once and kept while the solid does not change */
    function solidOf(e) {
      const key = `${e.brep.length}|${e.m ? e.m.join() : ''}`, c = solids.get(e.id);
      if (c && c.brep === e.brep && c.key === key) return c;
      const shape = Kernel.shapeOf(e), v = S3().world(e).v, box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
      for (let i = 0; i + 2 < v.length; i += 3) for (let k = 0; k < 3; k++) { box[k] = Math.min(box[k], v[i + k]); box[k + 3] = Math.max(box[k + 3], v[i + k]); }
      const o = { id: e.id, brep: e.brep, key, shape, box, size: Math.hypot(box[3] - box[0], box[4] - box[1], box[5] - box[2]), faces: null, areas: new Map() };
      solids.set(e.id, o); return o;
    }
    const inBox = (b, p, t) => p[0] >= b[0] - t && p[1] >= b[1] - t && p[2] >= b[2] - t && p[0] <= b[3] + t && p[1] <= b[4] + t && p[2] <= b[5] + t;
    const flatten = (pl, loops) => loops.map((l) => l.map((q) => Ent.planeFrom3D(pl, pt(q))));
    /* the areas of a flat face: { face, loops3, loops (in the plane of the face, outer first) } */
    function areasOf(so, f, ents) {
      const pl = planeOfFace(f.c, f.n), tol = so.size * 1e-6 + 1e-6;
      const on = ents.filter((e) => { const q = planeOf(e) || XY, n = S3().planeNormal3(q); return Math.abs(Math.abs(dot(n, f.n)) - 1) < 1e-7 && Math.abs(dot(sub(arr(q.o), f.c), f.n)) < tol; });
      const key = on.map((e) => `${e.id}:${JSON.stringify(e)}`).join(); const c = so.areas.get(f.index); if (c && c.key === key) return c.list;
      const fb = f.box, near = on.filter((e) => { const b = Ent.bbox({ ...e, plane: undefined }), q = planeOf(e) || XY, c4 = [[b.x1, b.y1], [b.x2, b.y1], [b.x2, b.y2], [b.x1, b.y2]].map(([x, y]) => arr(Ent.planeTo3D(q, { x, y }))); return [0, 1, 2].every((k) => Math.max(...c4.map((w) => w[k])) >= fb[k] - tol && Math.min(...c4.map((w) => w[k])) <= fb[k + 3] + tol); });
      const list = (near.length ? Kernel.faceAreas(f.face, near) : [f.face]).map((face) => {
        const loops3 = Kernel.faceLoops(face), loops = flatten(pl, loops3), order = loops.map((l, i) => i).sort((a, b) => Math.abs(G.polyArea(loops[b])) - Math.abs(G.polyArea(loops[a])));
        return { face, whole: face === f.face, pl, near, loops3: order.map((i) => loops3[i]), loops: order.map((i) => loops[i]) };
      });
      so.areas.set(f.index, { key, list }); return list;
    }
    /* closed drawn objects that an area follows exactly */
    const sameAs = (pl, loop, ents) => ents.find((e) => {
      const q = planeOf(e) || XY, poly = Ent.closedPolygon(e); if (!poly || poly.length < 3) return false;
      const l = poly.map((v) => Ent.planeFrom3D(pl, Ent.planeTo3D(q, v))), box = (r) => r.reduce((b, v) => [Math.min(b[0], v.x), Math.min(b[1], v.y), Math.max(b[2], v.x), Math.max(b[3], v.y)], [Infinity, Infinity, -Infinity, -Infinity]);
      const a = Math.abs(G.polyArea(loop)), A = box(l), B = box(loop), s = Math.max(B[2] - B[0], B[3] - B[1]) * 0.01 + 1e-9;
      return Math.abs(Math.abs(G.polyArea(l)) - a) < a * 0.01 && A.every((v, i) => Math.abs(v - B[i]) < s);
    });
    const flatEnts = () => api.visibleEntities().filter((e) => FLAT.includes(e.type));

    function faceArea(p, ctrl) {
      const hosts = api.visibleEntities().filter((e) => S3().isSolid(e) && e.brep), P = arr(p); let best = null;
      const consider = (e) => {
        const so = solidOf(e), t = so.size * 1e-3 + 1e-3; if (!inBox(so.box, P, t)) return;
        if (!so.faces) so.faces = Kernel.faceTable(so.shape);
        for (const f of so.faces) {
          if (!inBox(f.box, P, f.plane ? 1e-3 : t)) continue;
          let d; if (f.plane) d = Math.abs(dot(sub(P, f.c), f.n)); else { try { d = Kernel.distTo(f.face, P); } catch (x) { continue; } }
          if (d > (f.plane ? 1e-3 : t)) continue;
          if (best && d >= best.d - 1e-9 && !(f.plane && !best.f.plane)) continue;
          if (f.plane) { const l = flatten(planeOfFace(f.c, f.n), Kernel.faceLoops(f.face)), q = Ent.planeFrom3D(planeOfFace(f.c, f.n), p); if (!Ent.pointInLoops(q, l)) continue; }
          best = { so, f, d };
        }
      };
      hosts.forEach(consider); if (!best) return null;
      const { so, f } = best;
      if (!f.plane) {
        const wall = f.type === 'CYLINDRE' ? Kernel.roundWall(so.shape, f.index) : null;
        if (!wall) return { error: f.type === 'CYLINDRE' ? 'Only a wall that goes all the way round can be given another radius. For a rounded edge use FILLETEDGE.' : 'This curved face cannot be pressed or pulled. Flat faces and round walls can.' };
        const w = sub(P, wall.axis.p), t = dot(w, wall.axis.d), rad = unit(sub(w, wall.axis.d.map((x) => x * t))), n = wall.hole ? rad.map((x) => -x) : rad;
        return { kind: 'round', id: `s${so.id}f${f.index}`, host: so.id, base: p, n, wall, lines: wall.faces.flatMap((x) => Kernel.edgeList(x).filter((o) => o.edge.geomType !== 'LINE').map((o) => o.pts)) };
      }
      const list = areasOf(so, f, flatEnts()), q = Ent.planeFrom3D(list[0].pl, p), a = list.find((x) => Ent.pointInLoops(q, x.loops)) || list[0];
      const own = a.whole ? null : sameAs(a.pl, a.loops[0], a.near), used = own ? [own, ...a.loops.slice(1).map((l) => sameAs(a.pl, l, a.near)).filter(Boolean)].map((e) => e.id) : [];
      return { kind: 'face', id: `s${so.id}f${f.index}a${list.indexOf(a)}`, host: so.id, base: p, n: f.n, face: a.face, whole: a.whole, slope: !!(ctrl && a.whole), shape: so.shape, lines: a.loops3.map(closeLoop), used, profile: !!own };
    }
    /* a whole face (flat or curved) of a solid under the pointer, whatever is drawn on it; hit: { id, point, normal } from the view */
    function wholeFace(hit) {
      const e = hit && api.get(hit.id); if (!e || !S3().isSolid(e) || !e.brep) return null;
      const so = solidOf(e), P = hit.point; if (!so.faces) so.faces = Kernel.faceTable(so.shape);
      let best = null;
      for (const f of so.faces) {
        if (!inBox(f.box, P, so.size * 1e-3 + 1e-3)) continue;
        let d; try { d = f.plane && dot(f.n, hit.normal) < 0.99 ? Infinity : Kernel.distTo(f.face, P); } catch (x) { continue; }
        if (d < so.size * 5e-3 + 1e-3 && (!best || d < best.d - 1e-9)) best = { f, d };
      }
      return best && faceOf(so, best.f, P);
    }
    /* the same, for a face known by its number */
    function faceOf(so, f, P) {
      if (!f.whole) {
        const o = { kind: 'face', id: `s${so.id}f${f.index}`, solid: so.id, index: f.index, whole: true, face: f.face, shape: so.shape, n: f.n };
        if (f.plane) { o.pl = planeOfFace(f.c, f.n); o.loops3 = Kernel.faceLoops(f.face); const l = flatten(o.pl, o.loops3), k = l.map((_, i) => i).sort((a, b) => Math.abs(G.polyArea(l[b])) - Math.abs(G.polyArea(l[a]))); o.loops = k.map((i) => l[i]); o.lines = o.loops3.map(closeLoop); } else o.lines = Kernel.edgeList(f.face).map((x) => x.pts);
        f.whole = o;
      }
      return { ...f.whole, base: pt(P || f.c) };
    }
    const facesOf = (e) => { const so = solidOf(e); if (!so.faces) so.faces = Kernel.faceTable(so.shape); return { so, list: so.faces.map((f) => faceOf(so, f)) }; };
    /* a closed area between drawn objects that does not lie on a solid */
    function drawnArea(p) {
      const groups = new Map();
      for (const e of flatEnts()) { const pl = planeOf(e), k = pl ? [pl.o.x, pl.o.y, pl.o.z || 0, pl.x.x, pl.x.y, pl.x.z || 0, pl.y.x, pl.y.y, pl.y.z || 0].map((v) => Math.round(v * 1e6)).join() : ''; if (!groups.has(k)) groups.set(k, { k, pl, ents: [] }); groups.get(k).ents.push(e); }
      let ray = [0, 0, 1], eye = null;      // towards the eye
      if (in3D() && View3D.camera()) { const st = View3D.state; if (st.persp) { const c = View3D.camera().position; eye = [c.x, c.y, c.z]; ray = unit(sub(eye, arr(p))); } else ray = st.dir; }
      const found = [];
      for (const g of groups.values()) {
        const pl = g.pl || XY, n = S3().planeNormal3(pl), k = dot(ray, n), off = dot(sub(arr(pl.o), arr(p)), n); let q = arr(p), depth = 0;
        if (Math.abs(off) > 1e-6) { if (!in3D()) { if (g.pl && Math.abs(k) < 1e-3) continue; } if (Math.abs(k) < 1e-3) continue; depth = off / k; q = add(q, ray, depth); }
        const lp = Ent.planeFrom3D(pl, pt(q)), c = regions.get(g.k); let r;
        const s2 = g.ents.map((e) => e.id).join();
        if (c && c.s2 === s2 && c.sig === sig && c.loops && Ent.pointInLoops(lp, c.loops)) r = c; else {
          const res = Commands.findBoundary(api, lp, { ents: g.ents, ignoreViewRect: in3D() });
          if (res && res.error) { found.push({ error: res.error, depth: -Infinity }); continue; }
          if (!res || !res.loops || !res.loops.length) continue;
          r = { s2, sig, loops: res.loops.map((l) => (G.polyArea(l) < 0 ? l.slice().reverse() : l)) }; regions.set(g.k, r);
        }
        found.push({ g, pl, n, loops: r.loops, depth, q });
      }
      found.sort((a, b) => b.depth - a.depth);      // the one nearest to the eye
      const ok = found.find((x) => !x.error); if (!ok) return found[0] || null;
      return region(ok.g, ok.pl, ok.loops);
    }
    function region(g, pl, loops) {
      const match = (l) => { const e = sameAs(pl, l, g.ents); return e ? { ent: { ...e, plane: undefined }, id: e.id } : { pts: l }; }, parts = loops.map(match), to3 = (l) => l.map((q) => arr(Ent.planeTo3D(pl, q)));
      let cx = 0, cy = 0; for (const q of loops[0]) { cx += q.x; cy += q.y; }
      return { kind: 'region', id: `r${g.k}|${loops.map((l) => `${l[0].x.toFixed(6)},${l[0].y.toFixed(6)},${G.polyArea(l).toFixed(6)}`).join()}`, base: Ent.planeTo3D(pl, { x: cx / loops[0].length, y: cy / loops[0].length }), n: S3().planeNormal3(pl), pl, loops, parts, onPlane: !!g.pl, lines: loops.map((l) => closeLoop(to3(l))), used: g.pl ? parts.filter((x) => x.id != null).map((x) => x.id) : [] };
    }
    /* a drawn curve under the pointer: a closed one stands for its inside, an open one gives a surface */
    function curve(p) {
      let id = null;
      if (in3D()) { const s = View3D.toScreen(arr(p)), r = document.getElementById('cv3d').getBoundingClientRect(), o = View3D.origin ? View3D.origin() : [0, 0]; id = View3D.pickEntity(r.left + o[0] + s[0], r.top + o[1] + s[1]); } else { const e = api.pickAt(p); id = e && e.id != null ? e.id : e; }
      const e = id != null ? api.get(id) : null; if (!e || !OPEN.includes(e.type)) return null;
      const pl = planeOf(e) || XY, poly = e.type !== 'poly3d' && Ent.closedPolygon(e);
      if (poly && poly.length > 2) return region({ k: `c${id}`, pl: planeOf(e), ents: [e] }, pl, [G.polyArea(poly) < 0 ? poly.slice().reverse() : poly]);
      const n = e.type === 'poly3d' ? [0, 0, 1] : S3().planeNormal3(pl), lines = e.type === 'poly3d' ? [e.pts.map(arr)] : Ent.geomPrims({ ...e, plane: undefined }).flatMap((q) => Ent.tessAll(q)).map((l) => l.map((q) => arr(Ent.planeTo3D(pl, q))));
      if (!lines.length || !lines[0].length) return null;
      const all = lines.flat(), mid = all[Math.floor(all.length / 2)];
      return { kind: 'curve', id: `c${id}`, base: pt(all.length === 2 ? add(all[0], sub(all[1], all[0]), 0.5) : mid), n, ent: e, lines };
    }
    return {
      at(p, ctrl) {
        const z = { x: p.x, y: p.y, z: p.z || 0 };
        const f = ready() ? faceArea(z, ctrl) : null; if (f && !f.error) return f;
        const d = f ? null : drawnArea(z); if (d && !d.error) return d;
        return (ready() ? curve(z) : null) || f || d;
      },
      /* the same for the pointer passing by: never an error, and only when the pointer rests if a drawing makes it slow */
      hover(p) {
        const t0 = performance.now(); let a = null; try { a = this.at(p); } catch (e) { a = null; }
        slow = performance.now() - t0 > 60; return a && !a.error ? a : null;
      },
      wholeFace, facesOf,
      isSlow: () => slow, changed() { sig = String(Math.random()); },
    };
  }

  /* ---------------- the body an area sweeps ---------------- */
  /* exact body between the area and the area moved by h (a surface for an open curve) */
  function bodyOf(a, h) {
    if (a.kind === 'curve') return Kernel.extrudeSurface(a.ent, a.n.map((x) => x * h));
    if (a.kind === 'round') return Kernel.wallBody(a.wall, newRadius(a, h));
    if (a.kind === 'face') {
      const so = a.slope && slopeOf(a); if (so) return Kernel.slopedBody(so, a.n, h);
      return Kernel.facePrism(a.face, a.n, h, h < 0 ? 1e-4 * Math.abs(h) + 1e-6 : 0);
    }
    return Kernel.placed(Kernel.extrudeRegion(a.parts[0], a.parts.slice(1), h), S3().planeMat(a.pl));
  }
  const newRadius = (a, h) => { const r = a.wall.r + (a.wall.hole ? -h : h); if (r < 1e-6) throw new Error(`the radius is only ${Ent.fmt(a.wall.r)}`); return r; };
  /* Ctrl + click: null when every neighbour stands square to the face, so a straight pull is the same */
  const slopeOf = (a) => { if (a.so === undefined) a.so = Kernel.slopedOutline(a.shape, a.face, a.n); return a.so.straight ? null : a.so; };
  /* triangles of the body at distance h, quick enough for every pointer move: the body for distance 1 is made once and stretched */
  function ghost(a, h) {
    if (a.kind === 'round') {
      if (!a.skin) a.skin = a.wall.faces.map((f) => ({ ...Kernel.meshOf(f), lines: Kernel.edgeList(f).filter((o) => o.edge.geomType !== 'LINE').map((o) => o.pts) }));
      const dr = newRadius(a, h) - a.wall.r, out = (q) => { const w = sub(q, a.wall.axis.p), t = dot(w, a.wall.axis.d); return add(q, unit(sub(w, a.wall.axis.d.map((x) => x * t))), dr); }, v = [], t = [];
      for (const s of a.skin) {
        const o = v.length / 3; for (let i = 0; i < s.v.length; i += 3) v.push(...out([s.v[i], s.v[i + 1], s.v[i + 2]])); for (const i of s.t) t.push(i + o);
        for (const l of s.lines) for (let i = 0; i + 1 < l.length; i++) { const k = v.length / 3; v.push(...l[i], ...l[i + 1], ...out(l[i + 1]), ...out(l[i])); t.push(k, k + 1, k + 2, k, k + 2, k + 3); }
      }
      return { v, t, lines: a.lines.map((l) => l.map(out)) };
    }
    const so = a.kind === 'face' && a.slope ? slopeOf(a) : null;
    if (so) {      // Ctrl + click: outline and sides
      const v = [], t = [], lines = [];
      for (const l of so.loops) {
        let near, far;
        if (l.circle) { const { c, r, k } = l.circle, u = unit(cross(Math.abs(a.n[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], a.n)), w = cross(a.n, u), ring = (rr, d) => Array.from({ length: 48 }, (_, i) => { const g = i / 48 * 2 * Math.PI; return add(add(add(c, a.n, d), u, rr * Math.cos(g)), w, rr * Math.sin(g)); }); near = ring(r, 0); far = ring(Math.max(r + k * h, 1e-6), h); } else { near = l.pts; far = l.pts.map((q, i) => add(q, l.vel[i], h)); }
        const m = near.length; for (let i = 0; i < m; i++) { const j = (i + 1) % m, k = v.length / 3; v.push(...near[i], ...near[j], ...far[j], ...far[i]); t.push(k, k + 1, k + 2, k, k + 2, k + 3); }
        lines.push(closeLoop(far));
      }
      return { v, t, lines };
    }
    if (a.unit === undefined) {
      a.unit = null;
      try { a.unit = Kernel.meshOf(a.kind === 'region' ? bodyOf(a, 1) : a.kind === 'curve' ? Kernel.extrudeSurface(a.ent, a.n) : Kernel.facePrism(a.face, a.n, 1)); } catch (e) { a.unit = null; }
      if (!a.unit && a.kind === 'region') { const m = CSG3.transform(CSG3.extrude(a.loops[0].map((q) => [q.x, q.y]), 0, 1), S3().planeMat(a.pl)); a.unit = { v: Array.from(m.v), t: Array.from(m.t) }; }
    }
    const lines = a.lines.map((l) => l.map((q) => add(q, a.n, h))); if (!a.unit) return { v: [], t: [], lines };
    const o = a.lines[0][0], v = a.unit.v.slice(), c = dot(o, a.n);
    for (let i = 0; i < v.length; i += 3) { const d = (v[i] * a.n[0] + v[i + 1] * a.n[1] + v[i + 2] * a.n[2] - c) * (h - 1); v[i] += a.n[0] * d; v[i + 1] += a.n[1] * d; v[i + 2] += a.n[2] * d; }
    return { v, t: a.unit.t, lines };
  }
  /* the area itself, tinted, with its whole boundary (outer edge and the edges of holes in it) */
  function show(a, color, wide = 3) {
    if (!in3D()) return a.pl || a.kind === 'curve' ? a.lines.map((l) => ({ type: 'pline', pts: l.map((q) => ({ x: q[0], y: q[1] })) })) : [];
    const out = [{ type: 'hl3d', polys: a.lines, color, wide }];
    try {
      if (a.fill === undefined) a.fill = a.kind === 'face' ? Kernel.meshOf(a.face) : a.kind === 'round' ? a.wall.faces.map(Kernel.meshOf).reduce((r, m) => { const o = r.v.length / 3; r.v.push(...m.v); r.t.push(...m.t.map((i) => i + o)); return r; }, { v: [], t: [] }) : a.kind === 'region' ? Kernel.meshOf(Kernel.faceTable(bodyOf(a, 1)).find((f) => f.plane && Math.abs(dot(sub(f.c, a.lines[0][0]), a.n)) < 1e-6 && Math.abs(dot(f.n, a.n)) > 0.999).face) : null;
    } catch (e) { a.fill = null; }
    if (a.fill && a.fill.t.length) out.unshift({ type: 'tint3d', ...a.fill, color, opacity: 0.22 });
    return out;
  }
  function pullPreview(list, h) {
    const out = [];
    for (const a of list) {
      out.push(...show(a, CHOSEN)); if (!in3D()) continue;
      const color = (a.host != null || a.onPlane) && h < 0 ? CUT : GROW;
      try { const g = ghost(a, h); out.push({ type: 'hl3d', polys: g.lines, color, wide: 2 }); if (g.t.length) out.push({ type: 'tint3d', v: g.v, t: g.t, color, opacity: 0.35 }); } catch (e) { /* too far: only the area itself is shown */ }
    }
    return out;
  }

  /* ---------------- applying it ---------------- */
  const why = (e) => { const m = e && typeof e.message === 'string' && e.message ? e.message : ''; return m || 'the shape would not be a valid solid'; };
  function apply(api, list, h) {
    const now = new Map(), K = Kernel, tally = { out: 0, in: 0, round: 0, solid: 0, surface: 0 }, used = new Set(); let last = '';
    const change = (e, body, grow) => {      // the solid e with the body joined or cut away; null when the body does not reach it
      const hs = K.shapeOf(e); if (!grow && K.isEmpty(K.boolean('intersect', hs, body))) return null;
      const r = grow ? K.join(hs, body) : K.boolean('subtract', hs, body);
      if (K.isEmpty(r)) throw new Error('nothing would be left of the solid');
      if (!K.isValid(r)) throw new Error('the shape would not be a valid solid');
      return { ...K.toEnt(r, 'Solid'), ...S3().keepProps(e) };
    };
    const swap = (e, t) => { const key = [...now].find(([, v]) => v === e.id); api.remove(e.id); const id = api.add(t).id; now.set(key ? key[0] : e.id, id); };
    for (const a of list) {
      try {
        if (a.kind === 'curve') { const s = K.toEnt(bodyOf(a, h), 'Extruded surface', { surface: true }); api.add({ ...s, ...S3().keepProps(a.ent) }); tally.surface++; continue; }
        if (a.host != null) {
          const e = api.get(now.has(a.host) ? now.get(a.host) : a.host); if (!e) throw new Error('its solid is gone');
          const t = change(e, bodyOf(a, h), h > 0); if (!t) throw new Error('nothing to press in there');
          swap(e, t); (a.used || []).forEach((id) => used.add(id));
          if (a.kind === 'round') { tally.round++; last = `${a.wall.hole ? 'Hole' : 'Shaft'} radius changed from ${Ent.fmt(a.wall.r)} to ${Ent.fmt(newRadius(a, h))}.`; } else if (a.profile) { tally[h < 0 ? 'in' : 'out']++; last = h < 0 ? 'Hole cut in the solid.' : 'Boss added to the solid.'; } else { tally[h < 0 ? 'in' : 'out']++; last = h < 0 ? 'Face pressed in.' : 'Face pulled out.'; }
          continue;
        }
        let ent = null; if (ready()) { const s = K.attempt('extrusion', () => K.toEnt(bodyOf(a, h), 'Extrusion')); if (s) ent = s; }
        if (ent && a.onPlane) {      // an area sketched on a plane joins or cuts the solid it runs into
          let hit = false; const body = K.shapeOf(ent);
          for (const e of api.visibleEntities().filter((x) => S3().isSolid(x) && x.brep)) {
            const A = S3().world(e).v, B = S3().world(ent).v, box = (v) => { const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]; for (let i = 0; i < v.length; i++) { b[i % 3] = Math.min(b[i % 3], v[i]); b[i % 3 + 3] = Math.max(b[i % 3 + 3], v[i]); } return b; }, p = box(A), q = box(B);
            if ([0, 1, 2].some((k) => p[k] > q[k + 3] + 1e-6 || q[k] > p[k + 3] + 1e-6) || (h > 0 && K.distTo2(K.shapeOf(e), body) > 1e-6)) continue;
            const t = change(e, body, h > 0); if (!t) continue;
            swap(e, t); a.used.forEach((id) => used.add(id)); hit = true; tally[h < 0 ? 'in' : 'out']++; last = h < 0 ? 'Hole cut in the solid.' : 'Boss added to the solid.'; break;
          }
          if (hit) continue;
        }
        if (!ent) {      // no exact kernel, or an outline it cannot take: a mesh solid
          const at = (l, z, H) => CSG3.extrude(l.map((q) => [q.x, q.y]), z, H), z = Math.min(0, h), H = Math.abs(h);
          let m = at(a.loops[0], z, H); for (const l of a.loops.slice(1)) m = CSG3.boolean('subtract', m, at(l, z - H * 0.01, H * 1.02));
          ent = S3().solidEnt(m, 'Extrusion'); if (a.onPlane) ent.m = S3().planeMat(a.pl);
        }
        api.add(ent); tally.solid++; last = `Solid created${a.loops.length > 1 ? ` with ${a.loops.length - 1} hole(s)` : ''}.`;
      } catch (e) { api.log(`Cannot ${h < 0 ? 'press' : 'pull'} this area: ${why(e)}.`, 'err'); }
    }
    if (used.size) S3().removeProfiles(api, [...used].map((id) => ({ id })));
    const n = Object.values(tally).reduce((x, y) => x + y, 0);
    if (n === 1) api.log(tally.surface ? 'Surface created from the open curve.' : last); else if (n) api.log(`${n} areas ${h < 0 ? 'pressed' : 'pulled'}.`);
  }

  function* PRESSPULL(api) {
    const find = finder(api); let rest = 0;
    const same = (a, b) => a && b && a.id === b.id;
    /* light up what a click would take; on a drawing where that takes long, only when the pointer rests */
    const hovering = (chosen) => {
      let lastP = null, lastA = null;
      return (c) => {
        const out = chosen.flatMap((a) => show(a, CHOSEN)); if (!isPt(c)) return out;
        const key = `${c.x},${c.y},${c.z || 0}`;
        if (key !== lastP) {
          clearTimeout(rest);
          if (find.isSlow() && lastP !== `rest ${key}`) { lastA = null; rest = setTimeout(() => { if (api.preview) { lastA = find.hover(c); lastP = key; WebCAD._int.render(); } }, 180); return out; }
          lastP = key; const a = find.hover(c); lastA = same(a, lastA) ? Object.assign(lastA, { base: a.base, n: a.n }) : a;
        }
        if (lastA && !chosen.some((a) => same(a, lastA))) out.push(...show(lastA, HOVER));
        return out;
      };
    };
    const pick = (p) => { const a = find.at(p, p.ctrl); if (a && !a.error) return a; api.log(a ? a.error : 'No closed area, face or curve there. Make sure the area is fully closed.'); return null; };
    try {
      for (;;) {
        find.changed(); api.preview = hovering([]);
        let p = yield req('point', 'Click inside a bounded area, on a face or on a curve to press or pull, or [Multiple] <exit>', { noSnap: true, options: ['Multiple'] });
        let list = [];
        if (p && p.option === 'Multiple') {
          for (;;) {
            api.preview = hovering(list);
            p = yield req('point', `Click the areas to press or pull together (${list.length} chosen), then press Enter`, { noSnap: true }); if (!isPt(p)) break;
            const a = pick(p); if (!a) continue;
            const i = list.findIndex((x) => same(x, a)); if (i >= 0) { list.splice(i, 1); api.log('Area left out again.'); } else list.push(a);
          }
          if (!list.length) continue;
        } else { if (!isPt(p)) return; const a = pick(p); if (!a) continue; list = [a]; }
        clearTimeout(rest);
        const a = list[0]; let last = S3().lastHeight();
        if (a.kind === 'round' && list.length === 1) last = Math.min(Math.abs(last), a.wall.r / 2);
        if (a.slope) { try { slopeOf(a); } catch (e) { api.log(`The neighbouring faces cannot be followed (${why(e)}); the face is pulled straight.`); a.slope = false; } }
        const label = list.length > 1 ? 'Specify distance for all the areas' : a.kind === 'round' ? `Specify distance (radius is ${Ent.fmt(a.wall.r)}; ${a.wall.hole ? 'negative makes the hole larger' : 'negative makes it thinner'})` : a.host != null ? 'Specify distance (negative presses in)' : a.kind === 'curve' ? 'Specify height of the surface' : 'Specify extrusion height';
        api.preview = (c) => { const h = c && c.h != null ? c.h : G.dist(a.base, c); return pullPreview(list, h || 1e-6); };
        const h = yield req('distance', `${label} <${Ent.fmt(last)}>`, { base: a.base, zDir: a.n, default: last, followPointer: true });
        api.preview = null;
        if (typeof h !== 'number' || Math.abs(h) < 1e-9) continue;
        if (a.kind !== 'round') WebCAD.S.lastHeight = h;
        apply(api, list, h);
      }
    } finally { clearTimeout(rest); api.preview = null; }
  }
  Commands.defs.PRESSPULL = [PRESSPULL, 'Presses or pulls closed areas, faces of solids (also a part bounded by objects drawn on the face), walls of round holes and open curves. Ctrl + click keeps the slope of the neighbouring faces'];
  window.PressPull = { planeOfFace, finder, pullPreview, show, HOVER, CHOSEN };
})();
