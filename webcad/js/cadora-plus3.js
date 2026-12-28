/* Cadora — drawing views from 3D (VIEWBASE / VIEWPROJ / VIEWUPDATE), LAYERSTATE,
 * SPLINEDIT and HATCHEDIT. */
'use strict';

(() => {
  const W = () => window.WebCAD;
  const P = (x, y) => ({ x, y });
  const req = (type, prompt, o = {}) => ({ type, prompt, ...o });
  const opt = (r) => (r && r.option) || null;
  const isPt = (r) => r && typeof r.x === 'number';
  const f = (v) => Ent.fmt(v);
  const sel = function* (api, prompt) { return yield* Commands.selectObjects(api, prompt); };
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const addv = (...vs) => vs.reduce((s, v) => [s[0] + v[0], s[1] + v[1], s[2] + v[2]], [0, 0, 0]);
  const neg = (v) => [-v[0], -v[1], -v[2]];
  const nrm = (v) => { const l = Math.hypot(...v) || 1; return v.map((c) => c / l); };
  const same = (a, b) => Math.hypot(...nrm(a).map((c, i) => c - nrm(b)[i])) < 1e-6;
  const ensureLayer = (api, name, color, lt) => { if (!api.layerExists(name)) api.allLayers().push({ name, color, visible: true, locked: false, lt: lt || 'CONTINUOUS', lw: 0.25 }); return name; };
  const preselected = (types) => { const s = [...W().selection]; if (s.length !== 1) return null; const e = W().doc.entities.find((x) => x.id === s[0]); return e && types.includes(e.type) ? e : null; };
  function* waitFor(promise) {
    /* the news goes to the command that waits, not to another one that was started after Esc. While 'ZOOM or 'PAN holds it, the news waits too */
    let done = false, val, err; const I = W()._int, mine = I.cmd && I.cmd(), held = (c) => !!c && (c === mine || held(c.held && c.held.cmd)), ready = () => { if (!mine) { I.step('__ready'); return; } const now = I.cmd(); if (now === mine) I.step('__ready'); else if (held(now)) setTimeout(ready, 100); };
    promise.then((v) => { done = true; val = v; ready(); }, (e) => { done = true; err = e; ready(); });
    while (!done) yield req('keyword', 'Working…', { options: [] });
    if (err) throw err;
    return val;
  }

  /* ================= drawing views ================= */
  const NAMES = { front: 'Front', back: 'Back', top: 'Top', bottom: 'Bottom', right: 'Right', left: 'Left', iso_se: 'Iso SE', iso_sw: 'Iso SW', iso_ne: 'Iso NE', iso_nw: 'Iso NW' };
  const viewName = (v) => { const k = Object.keys(Kernel.VIEWS).find((n) => same(Kernel.VIEWS[n].d, v.d) && same(Kernel.VIEWS[n].x, v.x)); return k ? NAMES[k] : 'View'; };
  /* the projected view placed next to a base view: right/left/above/below, first- or third-angle, or isometric on a diagonal */
  function projectedFrom(base, dir, first) {
    const d = base.d, x = base.x, up = cross(d, x);
    if (dir === 'iso') return null;
    const s = first ? -1 : 1;
    if (dir === 'right') return s > 0 ? { d: x, x: neg(d) } : { d: neg(x), x: d };
    if (dir === 'left') return s > 0 ? { d: neg(x), x: d } : { d: x, x: neg(d) };
    if (dir === 'up') return s > 0 ? { d: up, x } : { d: neg(up), x };
    if (dir === 'down') return s > 0 ? { d: neg(up), x } : { d: up, x };
    return null;
  }
  const isoFrom = (base, sx, sy) => { const d = base.d, x = base.x, up = cross(d, x); return { d: addv(d, sx > 0 ? x : neg(x), sy > 0 ? up : neg(up)), x: sx > 0 ? addv(x, neg(d)) : addv(x, d) }; };
  /* 2D geometry of the solids seen from view v: { visible: [...], hidden: [...], exact } in view coordinates (world origin at 0,0) */
  function viewGeometry(solids, v, hidden) {
    const seen = window.Kernel && Kernel.ok() && window.ThreadView ? ThreadView.standIn(solids) : { solids, threads: [], heavy: [] }; solids = seen.solids;
    const exact = window.Kernel && Kernel.ok() && solids.every((e) => Kernel.hasBrep(e)) && !seen.heavy.length;      // teeth of threads whose history is not known: only their edges
    if (exact) {
      const shapes = solids.map((e) => Kernel.shapeOf(e)), r = Kernel.attempt('drawing view', () => Kernel.projectView(shapes, v, hidden));
      if (r) { const w = seen.threads.length ? ThreadView.lines(seen.threads, shapes, v, hidden) : null; return { ...r, ...(w ? { visible: [...r.visible, ...w.visible], hidden: [...r.hidden, ...w.hidden] } : {}), exact: true }; }
    }
    // mesh solids: their model edges projected, without hidden-line removal
    const d = nrm(v.d), x = nrm(v.x), y = cross(d, x), out = [];
    for (const e of solids) {
      const s = Solid3D.edgeSegs(e);
      for (let i = 0; i + 5 < s.length; i += 6) {
        const a = [s[i], s[i + 1], s[i + 2]], b = [s[i + 3], s[i + 4], s[i + 5]];
        const pa = P(a[0] * x[0] + a[1] * x[1] + a[2] * x[2], a[0] * y[0] + a[1] * y[1] + a[2] * y[2]), pb = P(b[0] * x[0] + b[1] * x[1] + b[2] * x[2], b[0] * y[0] + b[1] * y[1] + b[2] * y[2]);
        if (G.dist(pa, pb) > 1e-9) out.push({ type: 'line', x1: pa.x, y1: pa.y, x2: pb.x, y2: pb.y });
      }
    }
    return { visible: out, hidden: [], exact: false };
  }
  function viewBlockEnts(g) {
    const ents = g.visible.map((e) => ({ ...e, layer: e.layer === 'THREAD' ? 'THREAD' : '0' }));
    for (const e of g.hidden) ents.push({ ...e, layer: 'HIDDEN', lt: 'HIDDEN' });
    return ents;
  }
  const bboxOf = (ents) => { let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity; for (const e of ents) { const b = Ent.bbox(e); x1 = Math.min(x1, b.x1); y1 = Math.min(y1, b.y1); x2 = Math.max(x2, b.x2); y2 = Math.max(y2, b.y2); } if (!isFinite(x1)) return { x1: 0, y1: 0, x2: 0, y2: 0, cx: 0, cy: 0, w: 0, h: 0 }; return { x1, y1, x2, y2, cx: (x1 + x2) / 2, cy: (y1 + y2) / 2, w: x2 - x1, h: y2 - y1 }; };
  const modelEnt = (id) => W().doc.entities.find((e) => e.id === id);   // solids live in model space even when views are placed on a layout
  let viewSeq = 0;
  const newViewName = (api) => { let n; do { n = `VIEW-${++viewSeq}`; } while (api.blocks()[n]); return n; };
  /* insert of a view: block base = projected world origin, so views that share an axis line up exactly */
  function placeView(api, v, g, at, k, meta) {
    const name = newViewName(api);
    ensureLayer(api, 'HIDDEN', 8, 'HIDDEN');
    api.defineBlock(name, { base: P(0, 0), ents: viewBlockEnts(g) });
    return api.add({ type: 'insert', name, x: at.x, y: at.y, sx: k, sy: k, rot: 0, view: { ...meta, d: v.d, x: v.x } });
  }
  const previewEnts = (ents, ins, k) => { const m = [k, 0, 0, k, ins.x, ins.y]; return ents.map((e) => Ent.transform(e, m)); };

  function* pickSolids(api) {
    const all = W().doc.entities.filter((e) => Solid3D.isSolid ? Solid3D.isSolid(e) : (e.type === 'solid' && !e.surface && !e.isMesh));
    if (!all.length) { api.log('There are no 3D solids. Model a part first (BOX, EXTRUDE, PRESSPULL…), then VIEWBASE.'); return null; }
    const pre = [...W().selection].map(modelEnt).filter((e) => e && (Solid3D.isSolid ? Solid3D.isSolid(e) : (e.type === 'solid' && !e.surface && !e.isMesh)));
    if (pre.length) return pre;
    if (W().doc.layouts && api.inLayout && api.inLayout()) return all;   // on a sheet: the whole model
    const ids = yield req('select', `Select solids for the drawing views <All ${all.length}>`);
    const chosen = (ids || []).map(modelEnt).filter((e) => e && (Solid3D.isSolid ? Solid3D.isSolid(e) : (e.type === 'solid' && !e.surface && !e.isMesh)));
    return chosen.length ? chosen : all;
  }
  function* projectedLoop(api, solids, base, baseIns, k, hidden, first, meta) {
    const cache = new Map();
    const geomFor = (v) => { const key = JSON.stringify(v); if (!cache.has(key)) cache.set(key, viewGeometry(solids, v, hidden && !/iso/i.test(viewName(v)))); return cache.get(key); };
    const baseB = bboxOf(geomFor(base).visible);
    let n = 0;
    for (;;) {
      const choose = (c) => {
        const dx = c.x - (baseIns.x + baseB.cx * k), dy = c.y - (baseIns.y + baseB.cy * k);
        const span = Math.max(baseB.w, baseB.h) * k * 0.5;
        if (Math.abs(dx) < span * 0.6 && Math.abs(dy) < span * 0.6) return null;
        let v, ins;
        if (Math.abs(dx) > span * 0.6 && Math.abs(dy) > span * 0.6 && Math.min(Math.abs(dx), Math.abs(dy)) > 0.4 * Math.max(Math.abs(dx), Math.abs(dy))) {
          v = isoFrom(base, Math.sign(dx), Math.sign(dy));
          const b = bboxOf(geomFor(v).visible); ins = P(c.x - b.cx * k, c.y - b.cy * k);
        } else {
          v = projectedFrom(base, Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'up' : 'down'), first);
          const b = bboxOf(geomFor(v).visible);
          ins = Math.abs(dx) > Math.abs(dy) ? P(c.x - b.cx * k, baseIns.y) : P(baseIns.x, c.y - b.cy * k);   // aligned with the base view
        }
        return { v, ins };
      };
      api.preview = (c) => { const ch = choose(c); return ch ? previewEnts(viewBlockEnts(geomFor(ch.v)), ch.ins, k) : []; };
      const p = yield req('point', 'Specify location of projected view or <exit>', { noSnap: true, noOrtho: true });
      if (!isPt(p)) break;
      const ch = choose(p);
      if (!ch) { api.log('Move further from the base view: right/left, above/below, or diagonally for an isometric view.'); continue; }
      placeView(api, ch.v, geomFor(ch.v), ch.ins, k, meta);
      api.log(`${viewName(ch.v)} view placed.`);
      n++;
    }
    api.preview = null;
    return n;
  }
  function* VIEWBASE(api) {
    const solids = yield* pickSolids(api); if (!solids) return;
    if (!Kernel.ok()) { api.log('Loading the 3D kernel…', 'muted'); yield* waitFor(Kernel.load()); }
    const S = api.S;
    let orient = S.vbOrient || 'front', k = S.vbScale || 1, hidden = S.vbHidden !== false, first = S.projAngle !== 'third';
    const ids = solids.map((e) => e.id);
    let g = null, b = null;
    const refresh = () => { g = viewGeometry(solids, Kernel.VIEWS[orient], hidden && !orient.startsWith('iso')); b = bboxOf(g.visible); };
    refresh();
    if (!g.exact) api.log('These solids are mesh solids: hidden lines cannot be worked out, every edge is drawn.', 'muted');
    let at;
    for (;;) {
      api.preview = (c) => previewEnts(viewBlockEnts(g), P(c.x - b.cx * k, c.y - b.cy * k), k);
      at = yield req('point', `Specify location of base view or [Orientation/Scale/Hidden lines/Projection] <${NAMES[orient]}, 1:${f(1 / k)}, ${first ? 'first' : 'third'} angle>`, { options: ['Orientation', 'Scale', 'Hidden lines', 'Projection'], noSnap: true });
      const o = opt(at);
      if (o === 'Orientation') { const r = yield req('keyword', 'Select orientation [Front/Top/Right/Left/Back/Bottom/Iso]', { options: ['Front', 'Top', 'Right', 'Left', 'Back', 'Bottom', 'Iso'] }); if (opt(r)) { orient = opt(r) === 'Iso' ? 'iso_se' : opt(r).toLowerCase(); S.vbOrient = orient; refresh(); } continue; }
      if (o === 'Scale') { const r = yield req('number', `Enter scale (e.g. 0.5 = 1:2, 2 = 2:1) <${f(k)}>`, { default: k }); if (typeof r === 'number' && r > 0) { k = r; S.vbScale = r; } continue; }
      if (o === 'Hidden lines') { const r = yield req('keyword', 'Hidden lines [Show/Hide]', { options: ['Show', 'Hide'] }); if (opt(r)) { hidden = opt(r) === 'Show'; S.vbHidden = hidden; refresh(); } continue; }
      if (o === 'Projection') { const r = yield req('keyword', 'Projection [First angle/Third angle]', { options: ['First angle', 'Third angle'] }); if (opt(r)) { first = opt(r) === 'First angle'; S.projAngle = first ? 'first' : 'third'; } continue; }
      break;
    }
    api.preview = null;
    if (!isPt(at)) return;
    const base = Kernel.VIEWS[orient], ins = P(at.x - b.cx * k, at.y - b.cy * k);
    const meta = { src: ids, hidden, first };
    placeView(api, base, g, ins, k, meta);
    api.log(`${NAMES[orient]} base view placed (${g.visible.length} visible, ${g.hidden.length} hidden edges). Now place projected views.`);
    const n = yield* projectedLoop(api, solids, base, ins, k, hidden, first, meta);
    api.log(`${n + 1} drawing view(s) created. Dimension them like any drawing (DIMLINEAR, DIMRADIUS…). VIEWUPDATE refreshes them after the model changes.`);
  }
  function* VIEWPROJ(api) {
    const pick = yield req('entity', 'Select parent view'); if (!pick || !pick.id) return;
    const e = api.get(pick.id);
    if (!e || e.type !== 'insert' || !e.view) { api.log('Select a drawing view made by VIEWBASE.'); return; }
    const solids = (e.view.src || []).map(modelEnt).filter((s) => s && (Solid3D.isSolid ? Solid3D.isSolid(s) : (s.type === 'solid' && !s.surface && !s.isMesh)));
    if (!solids.length) { api.log('The model of this view was deleted.'); return; }
    if (!Kernel.ok()) { yield* waitFor(Kernel.load()); if (!Kernel.ok()) { api.log('3D kernel could not be loaded.', 'err'); return; } }
    const n = yield* projectedLoop(api, solids, { d: e.view.d, x: e.view.x }, P(e.x, e.y), e.sx, e.view.hidden, e.view.first, e.view);
    api.log(`${n} projected view(s) created.`);
  }
  /* ---- section views: the solids cut by the plane through the section line, seen along the arrows ---- */
  const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  function sectionGeometry(solids, sec, v) {
    const seen = window.ThreadView ? ThreadView.standIn(solids) : { solids, threads: [] }, shapes = seen.solids.map((e) => Kernel.shapeOf(e));
    const cut = shapes.map((sh) => Kernel.halfSpaceCut(sh, sec.p0, sec.sight)).filter((sh) => !Kernel.isEmpty(sh));
    if (!cut.length) return null;
    const g = Kernel.projectView(cut, v, false); if (seen.threads.length) g.visible = [...g.visible, ...ThreadView.lines(seen.threads, cut, v, false).visible];
    const d = nrm(v.d), x = nrm(v.x), y = cross(d, x), ox = dot3(sec.p0, x), oy = dot3(sec.p0, y);
    const faces = [];
    let part = -1; for (const sh of shapes) { const l = Kernel.sectionLoops(sh, sec.p0, d, x); if (l.length) part++; for (const f of l) faces.push({ part, loops: f.map((c) => c.map((q) => P(q.x + ox, q.y + oy))) }); }
    const bb = bboxOf(g.visible), size = Math.max(bb.w, bb.h) || 1;
    /* solids next to each other are hatched in different directions and widths */
    const hatch = faces.map((f) => ({ type: 'hatch', pattern: 'ANSI31', scale: size / 127 * [1, 0.7, 0.5][Math.floor(f.part / 2) % 3], angle: f.part % 2 ? 90 : 0, loops: f.loops, layer: '0' }));
    return { visible: g.visible, hidden: [], hatch, exact: true };
  }
  /* ---- detail views: part of a view inside a circle, enlarged ---- */
  function clipToCircle(ents, c, r) {
    const out = [];
    for (const e of ents) {
      if (e.type === 'hatch') continue;
      for (const pr of Ent.prims(e)) for (const pl of Ent.tessAll(pr)) {
        let cur = null;
        const flush = () => { if (cur && cur.length > 1) out.push({ type: 'pline', pts: cur, closed: false, layer: e.layer, lt: e.lt }); cur = null; };
        for (let i = 0; i < pl.length - 1; i++) {
          const A = pl[i], Bp = pl[i + 1], dx = Bp.x - A.x, dy = Bp.y - A.y, fx = A.x - c.x, fy = A.y - c.y;
          const qa = dx * dx + dy * dy, qb = 2 * (fx * dx + fy * dy), qc = fx * fx + fy * fy - r * r;
          let t0 = 0, t1 = 1;
          if (qa < 1e-24) { if (qc > 0) { flush(); } continue; }
          const disc = qb * qb - 4 * qa * qc;
          if (disc <= 0) { flush(); continue; }
          const sq = Math.sqrt(disc), ta = (-qb - sq) / (2 * qa), tb = (-qb + sq) / (2 * qa);
          t0 = Math.max(0, ta); t1 = Math.min(1, tb);
          if (t1 <= t0) { flush(); continue; }
          const p0 = P(A.x + dx * t0, A.y + dy * t0), p1 = P(A.x + dx * t1, A.y + dy * t1);
          if (!cur || t0 > 1e-9) { flush(); cur = [p0]; }
          cur.push(p1);
          if (t1 < 1 - 1e-9) flush();
        }
        flush();
      }
    }
    // hatches: their loops intersected with the circle
    const circ = []; for (let i = 0; i < 96; i++) circ.push(G.polar(c, i * G.TAU / 96, r));
    for (const e of ents) {
      if (e.type !== 'hatch') continue;
      try { for (const res of Kernel.regionBoolean('intersect', [e.loops], [[circ]])) out.push({ ...e, loops: res.loops }); } catch (x) { /* skip */ }
    }
    out.push({ type: 'circle', cx: c.x, cy: c.y, r, layer: '0' });
    return out;
  }
  /* entities of any drawing view from its stored definition (base, projected, section or detail) */
  function entsForView(view) {
    const solids = (view.src || []).map(modelEnt).filter((s) => s && s.type === 'solid');
    if (!solids.length) return null;
    if (view.detail) {
      const pv = view.detail.parent;
      const inner = entsForView(pv);
      return inner ? clipToCircle(inner, view.detail.c, view.detail.r) : null;
    }
    const v = { d: view.d, x: view.x };
    if (view.section) {
      const g = sectionGeometry(solids, view.section, v);
      return g ? [...viewBlockEnts(g), ...g.hatch] : null;
    }
    return viewBlockEnts(viewGeometry(solids, v, view.hidden && !/iso/i.test(viewName(v))));
  }
  const allViews = () => { const d = W().doc; return [...d.entities, ...(d.layouts || []).flatMap((L) => L.ents)].filter((e) => e.type === 'insert' && e.view); };
  window.DrawingViews = { waitFor, projectedFrom, viewGeometry, sectionGeometry, viewBlockEnts, bboxOf, newViewName };
  function* VIEWUPDATE(api) {
    if (!Kernel.ok()) { yield* waitFor(Kernel.load()); if (!Kernel.ok()) { api.log('3D kernel could not be loaded.', 'err'); return; } }
    const sheets = AutoDraw.renew(api), views = allViews().filter((e) => !e.auto3d);      // sheets made by 3DTO2D: views and dimensions together
    let n = 0, gone = 0;
    for (const e of views) {
      const ents = entsForView(e.view);
      if (!ents) { gone++; continue; }
      const def = api.blocks()[e.name];
      api.defineBlock(e.name, { base: def ? def.base : P(0, 0), ents });
      n++;
    }
    api.markDirty();
    if (views.length || !sheets) api.log(views.length ? `${n} drawing view(s) updated.${gone ? ` ${gone} view(s) lost their model.` : ''}` : 'There are no drawing views (VIEWBASE).');
  }
  /* view labels: A, B, C… (I, O, Q skipped) */
  function nextLetter() {
    const d = W().doc, L = 'ABCDEFGHJKLMNPRSTUVWXYZ';
    d.viewLetter = (d.viewLetter || 0) + 1;
    const n = d.viewLetter - 1;
    return n < L.length ? L[n] : L[Math.floor(n / L.length) - 1] + L[n % L.length];
  }
  const scaleText = (k) => (k >= 1 ? `${+k.toFixed(4)}:1` : `1:${+(1 / k).toFixed(4)}`);
  function* pickView(api, prompt) {
    const pick = yield req('entity', prompt); if (!pick || !pick.id) return null;
    const e = api.get(pick.id);
    if (!e || e.type !== 'insert' || !e.view) { api.log('Select a drawing view made by VIEWBASE.'); return null; }
    if (!(e.view.src || []).map(modelEnt).some((x) => x && x.type === 'solid')) { api.log('The model of this view was deleted.'); return null; }
    return e;
  }
  function* VIEWSECTION(api) {
    const pv = yield* pickView(api, 'Select parent view'); if (!pv) return;
    if (!Kernel.ok()) { yield* waitFor(Kernel.load()); if (!Kernel.ok()) { api.log('3D kernel could not be loaded.', 'err'); return; } }
    const solids = pv.view.src.map(modelEnt).filter((x) => x && x.type === 'solid');
    if (!solids.every((x) => Kernel.hasBrep(x))) { api.log('Section views need exact solids (made while the 3D kernel was loaded).'); return; }
    const k = pv.sx, toLocal = (q) => P((q.x - pv.x) / k, (q.y - pv.y) / k);
    const a = yield req('point', 'Specify start point of section line'); if (!isPt(a)) return;
    api.preview = (c) => [{ type: 'line', x1: a.x, y1: a.y, x2: c.x, y2: c.y, lt: 'PHANTOM' }];
    const bpt = yield req('point', 'Specify end point of section line', { base: a }); api.preview = null;
    if (!isPt(bpt) || G.dist(a, bpt) < 1e-9) return;
    const la = toLocal(a), lb = toLocal(bpt);
    const d = nrm(pv.view.d), x = nrm(pv.view.x), y = cross(d, x);
    const L3 = nrm(addv(x.map((c) => c * (lb.x - la.x)), y.map((c) => c * (lb.y - la.y))));
    const n3 = nrm(cross(d, L3)), p0 = addv(x.map((c) => c * la.x), y.map((c) => c * la.y));
    const n2 = G.norm(P(dot3(n3, x), dot3(n3, y)));   // the plane normal on screen (perpendicular to the line)
    const mid = G.mid(a, bpt);
    const make = (side) => {   // side +1/-1: which way the arrows look
      const sight = n3.map((c) => c * side), dv = neg(sight);
      // horizontal axis of the section view along the line, flipped if that keeps the picture upright
      const c1 = { d: dv, x: L3 }, c2 = { d: dv, x: neg(L3) };
      const score = (v) => dot3(v.x, x) + dot3(cross(v.d, v.x), y);
      const v = score(c1) >= score(c2) ? c1 : c2;
      const sec = { p0, sight };
      const g = sectionGeometry(solids, sec, v);
      return g && { v, sec, g, ents: [...viewBlockEnts(g), ...g.hatch] };
    };
    const cache = {};
    const get = (side) => (cache[side] !== undefined ? cache[side] : (cache[side] = make(side)));
    const sideOf = (c) => (G.dot(G.sub(c, mid), n2) >= 0 ? 1 : -1);
    const placeFor = (c) => {
      const side = sideOf(c), m = get(side); if (!m) return null;
      const v = m.v, xv = nrm(v.x), yv = cross(nrm(v.d), xv);
      const Pp = P(pv.x + k * dot3(p0, x), pv.y + k * dot3(p0, y));
      const ins0 = P(Pp.x - k * dot3(p0, xv), Pp.y - k * dot3(p0, yv));
      const s2 = G.mul(n2, side), bb = bboxOf(m.g.visible), cen = P(ins0.x + k * bb.cx, ins0.y + k * bb.cy);
      return { m, side, ins: G.add(ins0, G.mul(s2, G.dot(G.sub(c, cen), s2))) };
    };
    api.preview = (c) => { const pl = placeFor(c); return pl ? previewEnts(pl.m.ents, pl.ins, k) : []; };
    const at = yield req('point', 'Specify location of section view', { noSnap: true, noOrtho: true });
    api.preview = null;
    if (!isPt(at)) return;
    const pl = placeFor(at);
    if (!pl) { api.log('The section plane does not cut the model.'); return; }
    const letter = nextLetter();
    const name = newViewName(api);
    ensureLayer(api, 'HIDDEN', 8, 'HIDDEN');
    api.defineBlock(name, { base: P(0, 0), ents: pl.m.ents });
    api.add({ type: 'insert', name, x: pl.ins.x, y: pl.ins.y, sx: k, sy: k, rot: 0, view: { src: pv.view.src, d: pl.m.v.d, x: pl.m.v.x, hidden: false, first: pv.view.first, section: pl.m.sec } });
    // section line with arrows and letters on the parent view
    const lay = ensureLayer(api, 'SECTION-LINES', 1, 'PHANTOM');
    const u = G.norm(G.sub(bpt, a)), s2 = G.mul(n2, pl.side), bbP = bboxOf(api.blocks()[pv.name].ents), size = Math.max(bbP.w, bbP.h) * k, asz = Math.max(size * 0.05, 1e-6);
    const ext = asz * 0.6, A2 = G.sub(a, G.mul(u, ext)), B2 = G.add(bpt, G.mul(u, ext));
    api.add({ type: 'line', x1: A2.x, y1: A2.y, x2: B2.x, y2: B2.y, layer: lay, lt: 'PHANTOM' });
    for (const q of [A2, B2]) {
      const tip = G.add(q, G.mul(s2, asz * 1.6)), base = G.add(q, G.mul(s2, asz * 0.6)), w2 = G.mul(u, asz * 0.3);
      api.add({ type: 'line', x1: q.x, y1: q.y, x2: base.x, y2: base.y, layer: lay });
      api.add({ type: 'hatch', pattern: 'SOLID', loops: [[tip, G.add(base, w2), G.sub(base, w2)]], layer: lay });
      const tp = G.add(tip, G.mul(s2, asz * 0.5));
      api.add({ type: 'text', x: tp.x - asz * 0.3, y: tp.y - asz * 0.4, h: asz * 0.8, rot: 0, text: letter, layer: lay });
    }
    const bbS = bboxOf(pl.m.ents);
    api.add({ type: 'text', x: pl.ins.x + k * bbS.cx, y: pl.ins.y + k * bbS.y1 - asz * 1.6, h: asz * 0.8, rot: 0, align: 'center', text: `SECTION ${letter}-${letter}  ${scaleText(k)}`, layer: lay });
    api.log(`Section view ${letter}-${letter} created (${pl.m.g.hatch.length} cut face(s) hatched).`);
  }
  function* VIEWDETAIL(api) {
    const pv = yield* pickView(api, 'Select parent view'); if (!pv) return;
    if (!Kernel.ok()) { yield* waitFor(Kernel.load()); if (!Kernel.ok()) { api.log('3D kernel could not be loaded.', 'err'); return; } }
    const k = pv.sx;
    const c = yield req('point', 'Specify center point of detail'); if (!isPt(c)) return;
    api.preview = (q) => [{ type: 'circle', cx: c.x, cy: c.y, r: Math.max(1e-6, G.dist(c, q)) }];
    const rr = yield req('distance', 'Specify size of boundary (radius)', { base: c }); api.preview = null;
    const r = typeof rr === 'number' ? Math.abs(rr) : null;
    if (!r) return;
    const sv = yield req('number', 'Enter detail scale relative to the parent view <2>', { default: 2 });
    const f = typeof sv === 'number' && sv > 0 ? sv : 2;
    const cl = P((c.x - pv.x) / k, (c.y - pv.y) / k), rl = r / k;
    const parentView = { ...pv.view }; delete parentView.detail;
    const inner = entsForView(parentView); if (!inner) { api.log('The model of this view was deleted.'); return; }
    const ents = clipToCircle(inner, cl, rl);
    const kd = k * f;
    api.preview = (q) => previewEnts(ents.map((e) => Ent.transform(e, G.mTranslate(-cl.x, -cl.y))), q, kd);
    const at = yield req('point', 'Specify location of detail view', { noSnap: true });
    api.preview = null;
    if (!isPt(at)) return;
    const letter = nextLetter(), name = newViewName(api);
    api.defineBlock(name, { base: cl, ents });
    api.add({ type: 'insert', name, x: at.x, y: at.y, sx: kd, sy: kd, rot: 0, view: { src: pv.view.src, d: pv.view.d, x: pv.view.x, hidden: pv.view.hidden, first: pv.view.first, detail: { parent: parentView, c: cl, r: rl } } });
    const lay = ensureLayer(api, 'SECTION-LINES', 1, 'PHANTOM'), asz = r * 0.25;
    api.add({ type: 'circle', cx: c.x, cy: c.y, r, layer: lay });
    const lp = G.add(c, G.polar(P(0, 0), Math.PI / 4, r + asz * 0.4));
    api.add({ type: 'text', x: lp.x, y: lp.y, h: asz, rot: 0, text: letter, layer: lay });
    api.add({ type: 'text', x: at.x, y: at.y - rl * kd - asz * 1.6, h: asz, rot: 0, align: 'center', text: `DETAIL ${letter}  (${scaleText(kd)})`, layer: lay });
    api.log(`Detail view ${letter} created at ${scaleText(kd)}.`);
  }

  /* ================= LAYERSTATE ================= */
  const STATE_KEYS = ['visible', 'locked', 'frozen', 'color', 'lt', 'lw', 'plot'];
  function* LAYERSTATE(api) {
    const d = W().doc;
    d.layerStates = d.layerStates || {};
    const names = Object.keys(d.layerStates);
    const k = yield req('keyword', `Enter an option [Save/Restore/Delete/List]${names.length ? ` (${names.join(', ')})` : ''}`, { options: ['Save', 'Restore', 'Delete', 'List'] });
    const o = opt(k); if (!o) return;
    if (o === 'List') { api.log(names.length ? names.map((n) => `${n}: ${Object.keys(d.layerStates[n].layers).length} layers, current ${d.layerStates[n].current}`).join('; ') : 'No saved layer states.'); return; }
    const def = o === 'Save' ? `State${names.length + 1}` : names[0] || '';
    const r = yield req('string', `Layer state name <${def}>`, { default: def });
    let name = String(r || def).trim(); if (!name) return;
    const found = Object.keys(d.layerStates).find((n) => n.toUpperCase() === name.toUpperCase());
    if (o === 'Save') {
      const layers = {};
      for (const l of api.allLayers()) { const s = {}; for (const key of STATE_KEYS) if (l[key] !== undefined) s[key] = l[key]; layers[l.name] = s; }
      if (found) name = found;
      d.layerStates = { ...d.layerStates, [name]: { layers, current: d.currentLayer } };
      api.markDirty(); api.log(`Layer state "${name}" saved (${Object.keys(layers).length} layers).`);
      return;
    }
    if (!found) { api.log(`Layer state "${name}" not found.`); return; }
    if (o === 'Delete') { const c = { ...d.layerStates }; delete c[found]; d.layerStates = c; api.markDirty(); api.log(`Layer state "${found}" deleted.`); return; }
    const st = d.layerStates[found];
    let n = 0;
    for (const l of api.allLayers()) { const s = st.layers[l.name]; if (!s) continue; for (const key of STATE_KEYS) { if (key in s) l[key] = s[key]; else if (key === 'frozen' || key === 'locked') delete l[key]; } n++; }
    if (st.current && api.layerExists(st.current)) api.setCurrentLayer(st.current);
    api.markDirty(); W().refreshAll && W().refreshAll();
    api.log(`Layer state "${found}" restored (${n} layers).`);
  }

  /* ================= SPLINEDIT ================= */
  function* SPLINEDIT(api) {
    let e = preselected(['spline']);
    if (!e) { const pick = yield req('entity', 'Select spline'); if (!pick || !pick.id) return; e = api.get(pick.id); }
    if (!e || e.type !== 'spline') { api.log('Select a spline.'); return; }
    const id = e.id, hist = [];
    const cur = () => api.get(id);
    const set = (t) => { hist.push(Ent.clone(cur())); api.replace(id, t); };
    for (;;) {
      const s = cur();
      api.preview = null;
      const k = yield req('keyword', `Enter an option [${s.closed ? 'Open' : 'Close'}/Add point/Delete point/Move point/Reverse/Polyline/Undo/eXit] <eXit>`, { options: [s.closed ? 'Open' : 'Close', 'Add point', 'Delete point', 'Move point', 'Reverse', 'Polyline', 'Undo', 'eXit'], default: { option: 'eXit' } });
      const o = opt(k);
      if (!o || o === 'eXit') break;
      if (o === 'Close' || o === 'Open') { set({ ...Ent.clone(s), closed: o === 'Close' }); continue; }
      if (o === 'Reverse') { set({ ...Ent.clone(s), pts: s.pts.slice().reverse() }); continue; }
      if (o === 'Undo') { if (hist.length) api.replace(id, hist.pop()); else api.log('Nothing to undo.'); continue; }
      if (o === 'Polyline') {
        const pts = Ent.splinePts(s);
        const pl = { type: 'pline', pts: s.closed && pts.length > 2 && G.dist(pts[0], pts[pts.length - 1]) < 1e-9 ? pts.slice(0, -1) : pts, closed: !!s.closed };
        for (const key of ['layer', 'color', 'lt', 'lw']) if (s[key] != null) pl[key] = s[key];
        api.remove(id); api.add(pl); api.log(`Spline converted to a polyline with ${pl.pts.length} vertices.`);
        return;
      }
      const nearestIdx = (p) => { let bi = 0, bd = Infinity; s.pts.forEach((q, i) => { const d = G.dist(p, q); if (d < bd) { bd = d; bi = i; } }); return bi; };
      if (o === 'Delete point') {
        if (s.pts.length <= 2) { api.log('A spline needs at least 2 fit points.'); continue; }
        const p = yield req('point', 'Specify fit point to delete'); if (!isPt(p)) continue;
        const i = nearestIdx(p); set({ ...Ent.clone(s), pts: s.pts.filter((_, j) => j !== i) }); continue;
      }
      if (o === 'Move point') {
        const p = yield req('point', 'Specify fit point to move'); if (!isPt(p)) continue;
        const i = nearestIdx(p);
        api.preview = (c) => { const t = Ent.clone(s); t.pts[i] = P(c.x, c.y); return [t]; };
        const q = yield req('point', 'Specify new location', { base: s.pts[i] }); api.preview = null; if (!isPt(q)) continue;
        const t = Ent.clone(s); t.pts[i] = P(q.x, q.y); set(t); continue;
      }
      if (o === 'Add point') {
        const p = yield req('point', 'Specify new fit point'); if (!isPt(p)) continue;
        // insert in the span nearest to the point (or at an end if it lies beyond)
        const pts = s.pts, n = pts.length, spans = s.closed ? n : n - 1;
        let bi = 0, bd = Infinity;
        for (let i = 0; i < spans; i++) { const d = G.distPtSeg(p, pts[i], pts[(i + 1) % n]); if (d < bd) { bd = d; bi = i; } }
        const t = Ent.clone(s);
        if (!s.closed && G.dist(p, pts[0]) < bd) t.pts.unshift(P(p.x, p.y));
        else if (!s.closed && G.dist(p, pts[n - 1]) < bd) t.pts.push(P(p.x, p.y));
        else t.pts.splice(bi + 1, 0, P(p.x, p.y));
        set(t); continue;
      }
    }
    api.preview = null;
  }

  /* ================= HATCHEDIT ================= */
  function* HATCHEDIT(api) {
    let e = preselected(['hatch']);
    if (!e) { const pick = yield req('entity', 'Select hatch object'); if (!pick || !pick.id) return; e = api.get(pick.id); }
    if (!e || e.type !== 'hatch') { api.log('Select a hatch or gradient fill.'); return; }
    if (api.openHatchEditor) { api.openHatchEditor(e.id); return; }
    const id = e.id;
    const hexOf = (s, cur) => { s = String(s || '').trim(); if (/^\d+$/.test(s) && ACI[+s]) return ACI[+s]; if (/^#?[0-9a-f]{6}$/i.test(s)) return '#' + s.replace('#', '').toLowerCase(); return cur; };
    for (;;) {
      const h = api.get(id);
      const desc = h.grad ? `gradient ${h.grad.type} ${h.grad.c1} → ${h.grad.c2}, ${f(G.deg(h.grad.angle || 0))}°` : `${h.pattern}, scale ${f(h.scale || 1)}, angle ${f(G.deg(h.angle || 0))}°`;
      const opts = h.grad ? ['Pattern', 'Colors', 'Type', 'Angle', 'eXit'] : ['Pattern', 'Scale', 'Angle', 'Solid', 'Gradient', 'eXit'];
      const k = yield req('keyword', `Hatch: ${desc}. Enter an option [${opts.join('/')}] <eXit>`, { options: opts, default: { option: 'eXit' } });
      const o = opt(k); if (!o || o === 'eXit') break;
      const t = Ent.clone(h);
      if (o === 'Pattern') {
        const list = typeof HATCH_PATTERNS !== 'undefined' ? Object.keys(HATCH_PATTERNS) : ['ANSI31', 'SOLID'];
        const r = yield req('string', `Enter pattern name (${list.slice(0, 12).join(', ')}${list.length > 12 ? '…' : ''}) <${h.grad ? 'ANSI31' : h.pattern}>`, { default: h.grad ? 'ANSI31' : h.pattern });
        const name = String(r || '').trim().toUpperCase();
        if (!list.includes(name)) { api.log(`Unknown pattern "${name}".`); continue; }
        t.pattern = name; delete t.grad; delete t.pat;
      } else if (o === 'Solid') { t.pattern = 'SOLID'; delete t.pat; }
      else if (o === 'Scale') { const r = yield req('number', `Pattern scale <${f(h.scale || 1)}>`, { default: h.scale || 1 }); if (typeof r !== 'number' || r <= 0) continue; t.scale = r; }
      else if (o === 'Angle') {
        const cur = G.deg(h.grad ? h.grad.angle || 0 : h.angle || 0);
        const r = yield req('number', `Angle <${f(cur)}>`, { default: cur }); if (typeof r !== 'number') continue;
        if (h.grad) t.grad = { ...h.grad, angle: G.rad(r) }; else t.angle = G.rad(r);
      } else if (o === 'Gradient') { t.pattern = 'SOLID'; delete t.pat; t.grad = { type: 'linear', c1: ACI[(h.color && ACI[h.color]) ? h.color : 5] || '#1e64c8', c2: '#ffffff', angle: 0 }; }
      else if (o === 'Colors') {
        const a = yield req('string', `Color 1: ACI number or #rrggbb <${h.grad.c1}>`, { default: h.grad.c1 });
        const b = yield req('string', `Color 2: ACI number or #rrggbb <${h.grad.c2}>`, { default: h.grad.c2 });
        t.grad = { ...h.grad, c1: hexOf(a, h.grad.c1), c2: hexOf(b, h.grad.c2) };
      } else if (o === 'Type') { const r = yield req('keyword', 'Gradient type [Linear/Radial]', { options: ['Linear', 'Radial'] }); if (!opt(r)) continue; t.grad = { ...h.grad, type: opt(r).toLowerCase() }; }
      api.replace(id, t);
    }
  }

  /* ================= annotation scale ================= */
  const DEFAULT_SCALES = [1, 2, 5, 10, 20, 25, 50, 100, 200, 500, 1000, 0.5, 0.2, 0.1];
  const parseScale = (s) => { s = String(s || '').trim(); const m = s.match(/^([\d.]+)\s*[:=]\s*([\d.]+)$/); if (m && +m[1] > 0 && +m[2] > 0) return +m[2] / +m[1]; if (/^[\d.]+$/.test(s) && +s > 0) return +s; return null; };
  const label = (f) => (f >= 1 ? `1:${+f.toFixed(4)}` : `${+(1 / f).toFixed(4)}:1`);
  function* CANNOSCALE(api) {
    const d = W().doc, cur = d.annoScale > 0 ? d.annoScale : 1;
    const r = yield req('string', `Enter annotation scale (e.g. 1:50, 2:1) <${label(cur)}>`, { default: label(cur) });
    const f = parseScale(r);
    if (!f) { if (r != null && String(r).trim()) api.log('Enter a scale like 1:50 or 2:1.'); return; }
    d.annoScale = f; api.markDirty();
    api.log(`Annotation scale: ${label(f)}. Annotative text, dimensions and hatches are drawn ${f === 1 ? 'at their paper size' : `${+f.toFixed(4)}× their paper size`} in model space.`);
  }
  function* SCALELISTEDIT(api) {
    const d = W().doc;
    if (!Array.isArray(d.scaleList) || !d.scaleList.length) d.scaleList = [...DEFAULT_SCALES];
    const has = (f) => d.scaleList.some((x) => Math.abs(x - f) < 1e-6);
    const sortScales = () => { d.scaleList.sort((a, b) => (a === 1 ? -1 : b === 1 ? 1 : a - b)); };
    for (;;) {
      const op = opt(yield req('keyword', 'Scale list option [Add/Delete/Reset/Set/List] <List>', { options: ['Add', 'Delete', 'Reset', 'Set', 'List'], default: { option: 'List' } })) || 'List';
      if (op === 'List') {
        const cur = d.annoScale > 0 ? d.annoScale : 1;
        api.log('Scales: ' + d.scaleList.map((f) => `${label(f)}${Math.abs(f - cur) < 1e-6 ? '*' : ''}`).join(', '));
        return;
      }
      if (op === 'Reset') {
        d.scaleList = [...DEFAULT_SCALES];
        api.markDirty();
        api.log('Annotation scale list reset to defaults.');
        return;
      }
      if (op === 'Add') {
        const r = yield req('string', 'Enter scale to add (e.g. 1:25, 4:1)');
        const f = parseScale(r);
        if (!f) { api.log('Invalid scale.'); continue; }
        if (!has(f)) { d.scaleList.push(f); sortScales(); api.markDirty(); api.log(`Added scale ${label(f)}.`); }
        else api.log(`Scale ${label(f)} already exists.`);
        continue;
      }
      if (op === 'Delete') {
        const r = yield req('string', 'Enter scale to delete (e.g. 1:200)');
        const f = parseScale(r);
        if (!f) { api.log('Invalid scale.'); continue; }
        if (Math.abs(f - 1) < 1e-6 || Math.abs(f - (d.annoScale || 1)) < 1e-6) { api.log('1:1 and the current scale cannot be deleted.'); continue; }
        const before = d.scaleList.length;
        d.scaleList = d.scaleList.filter((x) => Math.abs(x - f) >= 1e-6);
        if (d.scaleList.length < before) { api.markDirty(); api.log(`Deleted scale ${label(f)}.`); }
        else api.log(`Scale ${label(f)} not found.`);
        continue;
      }
      if (op === 'Set') {
        const r = yield req('string', 'Enter annotation scale to set current (e.g. 1:50)');
        const f = parseScale(r);
        if (!f) { api.log('Invalid scale.'); continue; }
        if (!has(f)) { d.scaleList.push(f); sortScales(); }
        d.annoScale = f; api.markDirty();
        api.log(`Annotation scale set to ${label(f)}.`);
        return;
      }
    }
  }
  const SIZE_OF = { text: ['h'], attdef: ['h'], mtext: ['h', 'w'], hatch: ['scale'] };
  function* ANNOTATIVE(api) {
    const S = api.S;
    let ids = [...W().selection];
    if (!ids.length) {
      const r = yield req('select', `Select text, dimensions, leaders or hatches, or [New objects ${S.annoNew ? 'ON' : 'OFF'}]`, { options: ['New objects'] });
      if (opt(r) === 'New objects') { const k = yield req('keyword', 'Make new annotation objects annotative [On/Off]', { options: ['On', 'Off'] }); if (opt(k)) { S.annoNew = opt(k) === 'On'; api.log(`New text, dimensions, leaders and hatches are ${S.annoNew ? '' : 'not '}annotative.`); } return; }
      ids = r || [];
    }
    const ents = ids.map((id) => api.get(id)).filter((e) => e && ['text', 'mtext', 'dim', 'leader', 'hatch', 'attdef'].includes(e.type));
    if (!ents.length) { api.log('No text, dimensions, leaders or hatches selected.'); return; }
    const k = yield req('keyword', 'Annotative [On/Off] <On>', { options: ['On', 'Off'], default: { option: 'On' } });
    if (!opt(k)) return;
    const on = opt(k) === 'On', f = W().doc.annoScale > 0 ? W().doc.annoScale : 1;
    let n = 0;
    for (const e of ents) {
      if (Ent.isAnno(e) === on) continue;
      const t = { ...Ent.clone(e), anno: on };
      // keep the size on screen: model size <-> paper size at the current annotation scale
      for (const key of SIZE_OF[e.type] || []) if (t[key]) t[key] = on ? t[key] / f : t[key] * f;
      if ((e.type === 'dim' || e.type === 'leader') && t.h) t.h = on ? t.h / f : t.h * f;
      api.replace(e.id, t); n++;
    }
    api.log(`${n} object(s) made ${on ? 'annotative' : 'non-annotative'}${on && f !== 1 ? ` (sizes are now paper sizes at ${label(f)})` : ''}.`);
  }

  /* ================= associative arrays ================= */
  /* ARRAYEDIT is in arrays.js */
  function* ARRAYASSOC(api) {
    const k = yield req('keyword', `New arrays are associative [Yes/No] <${api.S.arrayAssoc === false ? 'No' : 'Yes'}>`, { options: ['Yes', 'No'] });
    if (!opt(k)) return;
    api.S.arrayAssoc = opt(k) === 'Yes';
    api.log(`ARRAY, ARRAYPOLAR and ARRAYPATH now make ${api.S.arrayAssoc ? 'associative arrays (one editable object)' : 'separate copies'}.`);
  }

  /* ================= DVIEW: set the 3D viewpoint by angles ================= */
  function* DVIEW(api) {
    if (!window.View3D) { api.log('The 3D view is not available.'); return; }
    for (;;) {
      const k = yield req('keyword', 'Enter option [CAmera/Distance/Hide/Off/Zoom/eXit] <eXit>', { options: ['CAmera', 'Distance', 'Hide', 'Off', 'Zoom', 'eXit'], default: { option: 'eXit' } });
      const o = opt(k);
      if (!o || o === 'eXit') return;
      if (o === 'CAmera') {
        const a = yield req('number', 'Enter angle from XY plane (-90 to 90) <35>', { default: 35 });
        if (typeof a !== 'number') continue;
        const b = yield req('number', 'Enter angle in XY plane from X axis <-45>', { default: -45 });
        if (typeof b !== 'number') continue;
        const A = Math.max(-90, Math.min(90, a)) * Math.PI / 180, B = b * Math.PI / 180;
        View3D.setDir([Math.cos(A) * Math.cos(B), Math.cos(A) * Math.sin(B), Math.sin(A)]);
        api.log(`Camera: ${a}° above the XY plane, ${b}° from the X axis.`);
      } else if (o === 'Distance') { View3D.setPersp(true); api.log('Perspective view on. The camera distance follows the zoom.'); }
      else if (o === 'Off') { View3D.setPersp(false); api.log('Perspective view off (parallel projection).'); }
      else if (o === 'Hide') { View3D.setStyle('Hidden'); api.log('Hidden lines removed.'); }
      else if (o === 'Zoom') {
        const f = yield req('number', 'Specify magnification <1>', { default: 1 });
        if (typeof f === 'number' && f > 0) { const s = View3D.state; View3D.setState({ halfH: s.halfH / f }); }
      }
    }
  }

  /* ================= MVSETUP: set up a layout (paper, viewport at a scale, border) ================= */
  function* MVSETUP(api) {
    if (!api.inLayout()) { api.log('MVSETUP sets up a layout. Click a Layout tab first.'); return; }
    const L = api.currentLayout();
    const keys = { A4: 'ISO A4', A3: 'ISO A3', A2: 'ISO A2', A1: 'ISO A1', A0: 'ISO A0', Letter: 'ANSI A (Letter)', Tabloid: 'ANSI B (Tabloid)' };
    const ps = yield req('keyword', 'Enter paper size [A4/A3/A2/A1/A0/Letter/Tabloid] <A3>', { options: Object.keys(keys), default: { option: 'A3' } });
    const paper = keys[opt(ps) || 'A3'];
    const orn = yield req('keyword', 'Orientation [Landscape/Portrait] <Landscape>', { options: ['Landscape', 'Portrait'], default: { option: 'Landscape' } });
    const orient = (opt(orn) || 'Landscape').toLowerCase();
    const sc = yield req('number', 'Enter the drawing scale 1:N, give N (0 = fit the whole drawing) <1>', { default: 1 });
    if (typeof sc !== 'number' || sc < 0) return;
    const bd = yield req('keyword', 'Draw a border [Yes/No] <Yes>', { options: ['Yes', 'No'], default: { option: 'Yes' } });
    L.paper = paper; L.orient = orient; L.view = null;
    api.allEntities().filter((e) => e.type === 'vport').forEach((e) => api.remove(e.id));
    const r = api.layoutPrintable();
    const vp = api.addViewport(r);
    if (vp && sc > 0) { vp.k = 1 / sc; }
    if (opt(bd) !== 'No') {
      const m = 5, w = r.x2 + 10 - m, h = r.y2 + 10 - m;
      api.add({ type: 'pline', closed: true, pts: [{ x: m, y: m }, { x: w, y: m }, { x: w, y: h }, { x: m, y: h }] });
    }
    api.markDirty();
    api.log(`Layout set up: ${paper} ${orient}, scale ${sc > 0 ? '1:' + sc : 'fit'}.`);
  }

  /* ================= WORKSPACE ================= */
  function* WORKSPACE(api) {
    const cur = api.S.workspace === '3d' ? '3D Modeling' : 'Drafting';
    const k = yield req('keyword', `Enter workspace [Drafting/3D modeling] <${cur}>`, { options: ['Drafting', '3D modeling'], default: { option: cur === 'Drafting' ? 'Drafting' : '3D modeling' } });
    const o = opt(k); if (!o) return;
    W()._int.setWorkspace(o === 'Drafting' ? '2d' : '3d', true);
    api.log(`Workspace: ${o === 'Drafting' ? 'Drafting & Annotation' : '3D Modeling'}.`);
  }

  Object.assign(Commands.defs, {
    DVIEW: [DVIEW, 'Sets the 3D viewpoint by camera angles; perspective, hidden lines, zoom'],
    MVSETUP: [MVSETUP, 'Sets up a layout: paper size, orientation, viewport scale and border'],
    WORKSPACE: [WORKSPACE, 'Switches between the Drafting and 3D Modeling workspaces'],
    ARRAYASSOC: [ARRAYASSOC, 'Sets whether new arrays are associative'],
    CANNOSCALE: [CANNOSCALE, 'Sets the annotation scale for annotative objects in model space'],
    SCALELISTEDIT: [SCALELISTEDIT, 'Adds, deletes or resets scales in the annotation scale list'],
    ANNOTATIVE: [ANNOTATIVE, 'Makes text, dimensions, leaders and hatches annotative (sized for the annotation / viewport scale)'],
    VIEWBASE: [VIEWBASE, 'Creates a base drawing view and projected views (hidden lines removed) from 3D solids'],
    VIEWPROJ: [VIEWPROJ, 'Creates projected views from an existing drawing view'],
    VIEWUPDATE: [VIEWUPDATE, 'Updates the drawing views after the 3D model changed'],
    VIEWSECTION: [VIEWSECTION, 'Creates a hatched section view from a drawing view and a section line'],
    VIEWDETAIL: [VIEWDETAIL, 'Creates an enlarged detail view of a circular area of a drawing view'],
    LAYERSTATE: [LAYERSTATE, 'Saves and restores the on/off, lock, colour and linetype settings of all layers'],
    SPLINEDIT: [SPLINEDIT, 'Edits a spline: close/open, add/delete/move fit points, reverse, convert to polyline'],
    HATCHEDIT: [HATCHEDIT, 'Changes the pattern, scale, angle or gradient of a hatch'],
  });
  Object.assign(Commands.aliases, { VS: 'VIEWSECTION', VD: 'VIEWDETAIL', ANNOSCALE: 'CANNOSCALE', ANNOTATIONSCALE: 'CANNOSCALE', DYNBLOCK: 'DYNPROPS', DV: 'DVIEW', WS: 'WORKSPACE', WSCURRENT: 'WORKSPACE', ANNO: 'ANNOTATIVE', VB: 'VIEWBASE', BASEVIEW: 'VIEWBASE', VP2: 'VIEWPROJ', PROJVIEW: 'VIEWPROJ', LAS: 'LAYERSTATE', LMAN: 'LAYERSTATE', SPE: 'SPLINEDIT', HE: 'HATCHEDIT' });
  window.CadoraPlus3 = { entsForView, clipToCircle, sectionGeometry, viewGeometry, projectedFrom, isoFrom, viewName };
})();
