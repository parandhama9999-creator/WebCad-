// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Cadora — Feature Manager, Sketch mode and Appearance panel.
 *
 *  Feature Manager   a docked tree: origin planes, sketches, solid bodies with their feature history.
 *                    Click to select, double-click a plane to sketch on it, change a feature value inline
 *                    (the solid is rebuilt from its history), switch features off, rename, delete.
 *  Sketch mode       pick a plane (Front / Top / Right, optionally offset), draw with the normal 2D
 *                    commands, Finish. The sketch is kept in doc.sketches and shown in the tree; Extrude or
 *                    Revolve it from the tree or from the sketch bar.
 *  Appearance        a swatch library to give the selected solids a material, with colour, metalness,
 *                    roughness and opacity that show live in the 3D view.
 * All names, icons and wording are our own. */
'use strict';

const FeatureMgr = (() => {
  const W = () => window.WebCAD;
  const $ = (s, r = document) => r.querySelector(s);
  const mk = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const V = (x, y, z) => ({ x, y, z });
  const req = (type, prompt, o = {}) => ({ type, prompt, ...o });
  const opt = (r) => (r && r.option) || null;
  const ask = (t, d) => (W()._int && W()._int.askText ? W()._int.askText(t, d) : Promise.resolve(null));
  const fmt = (v) => (typeof Ent !== 'undefined' && Ent.fmt ? Ent.fmt(v) : String(Math.round(v * 1e4) / 1e4));

  /* ---------------- sketch planes ---------------- */
  const PLANE_BASE = {
    Front: { x: V(1, 0, 0), y: V(0, 0, 1), n: V(0, -1, 0) },
    Right: { x: V(0, 1, 0), y: V(0, 0, 1), n: V(1, 0, 0) },
    Top:   { x: V(1, 0, 0), y: V(0, 1, 0), n: V(0, 0, 1) },
  };
  /* the plane object entities carry (null = the plain XY plane at height 0) */
  function planeFor(name, off = 0) {
    const b = PLANE_BASE[name]; if (!b) return null;
    if (name === 'Top' && !off) return null;
    return { o: V(b.n.x * off, b.n.y * off, b.n.z * off), x: { ...b.x }, y: { ...b.y } };
  }
  const normalOf = (pl) => (pl ? V(pl.x.y * pl.y.z - pl.x.z * pl.y.y, pl.x.z * pl.y.x - pl.x.x * pl.y.z, pl.x.x * pl.y.y - pl.x.y * pl.y.x) : V(0, 0, 1));

  /* ---------------- document data ---------------- */
  /* only well-formed sketch records (a damaged or hand-edited file may hold anything under doc.sketches) */
  const sketches = () => {
    const a = W().doc.sketches;
    if (!Array.isArray(a)) return [];
    if (a.every((s) => s && typeof s === 'object' && Array.isArray(s.ents) && typeof s.id === 'string' && typeof s.name === 'string' && typeof s.planeName === 'string' && Array.isArray(s.geom) && s.ents.every((x) => typeof x === 'number'))) return a;
    W().doc.sketches = a.filter((s) => s && typeof s === 'object' && typeof s.id === 'string').map((s) => ({ ...s, name: String(s.name || 'Sketch'), planeName: String(s.planeName || 'Front'), ents: Array.isArray(s.ents) ? s.ents.filter((x) => typeof x === 'number') : [], geom: Array.isArray(s.geom) ? s.geom : [] }));
    return W().doc.sketches;
  };
  const solids = () => W().doc.entities.filter((e) => e && e.type === 'solid');
  const byId = (id) => W().api.get(id);
  const live = (sk) => sk.ents.filter((id) => byId(id));
  function solidName(e, i) { return e.name || `${e.kind || 'Solid'}${i != null ? ' ' + (i + 1) : ''}`; }

  /* ---------------- sketch mode ---------------- */
  let active = null;   // { id, name, planeName, off, plane, startId, editing }
  const activePlane = (cmdName) => {
    if (!active) {   // a tilted UCS (see UCS) acts like a sketch plane for the drawing commands
      const u = W().doc && W().doc.ucs;
      return u && u.pl && DRAW.has(cmdName) ? u.pl : undefined;
    }
    return DRAW.has(cmdName) ? active.plane : undefined;
  };
  const DRAW = new Set(['LINE', 'PLINE', 'RECTANG', 'CIRCLE', 'ARC', 'POLYGON', 'ELLIPSE', 'SPLINE', 'DONUT', 'POINT', 'XLINE', 'RAY', 'SLOT', 'TEXT', 'MTEXT', 'TTR', 'FILLET', 'CHAMFER', 'OFFSET', 'TRIM', 'EXTEND', 'MIRROR', 'COPY', 'MOVE', 'ROTATE', 'SCALE', 'ARRAY', 'ARRAYRECT', 'ARRAYPOLAR', 'STRETCH', 'BREAK', 'JOIN', 'EXPLODE', 'ERASE', 'REGION', 'BOUNDARY', 'HATCH', 'GRADIENT', 'REVCLOUD', 'WIPEOUT', 'LEADER', 'MLEADER', 'TABLE', 'DIM', 'DIMLINEAR', 'DIMALIGNED', 'DIMRADIUS', 'DIMDIAMETER', 'DIMANGULAR', 'DIMARC', 'DIMORDINATE', 'DIMJOGGED', 'DLI']);
  const isActive = () => !!active;

  function setViewFor(planeName, plane) {
    try {
      if (!window.View3D) return;
      if (planeName === 'Face' && plane) {
        const n = normalOf(plane);
        View3D.setView('Front', { instant: true }); View3D.setDir([n.x, n.y, n.z], true);
        return;
      }
      View3D.setView(planeName === 'Top' ? 'Top' : planeName); if (View3D.zoomExtents && planeName !== 'Top') View3D.zoomExtents(true);
    } catch (e) { /* ignore */ }
  }
  function startSketch(planeName, off = 0, editing = null, facePlane = null) {
    if (active) { W().api.log('Finish or cancel the current sketch first.'); return false; }
    const d = W().doc;
    let plane, name, pn = planeName, o = off;
    if (editing) { plane = editing.plane ? clone(editing.plane) : null; name = editing.name; pn = editing.planeName; o = editing.off || 0; }
    else { plane = planeName === 'Face' ? facePlane : planeFor(planeName, off); d.sketchSeq = (d.sketchSeq || 0) + 1; name = `Sketch${d.sketchSeq}`; }
    if (!editing && !PLANE_BASE[planeName] && !(planeName === 'Face' && facePlane)) return false;
    active = { id: editing ? editing.id : 'sk' + Date.now().toString(36) + Math.floor(Math.random() * 1e4), name, planeName: pn, off: o, plane, startId: d.nextId, editing, tab: W().tabId };
    if (editing) { restoreSketch(editing); if (editing.hidden) toggleSketchVisible(editing, true); }
    setViewFor(pn, plane);
    showBar(); refresh(true);
    W().api.log(`${name} on ${pn === 'Face' ? 'the selected face' : 'the ' + pn + ' plane'}${o ? ` (offset ${fmt(o)})` : ''}. Draw with LINE, RECTANG, CIRCLE ... then Finish Sketch.`, 'muted');
    return true;
  }
  function newEntIds() {
    return W().doc.entities.filter((e) => e && e.id >= active.startId && e.type !== 'solid').map((e) => e.id);
  }
  function finishSketch() {
    if (!active) return false;
    const a = active, d = W().doc;
    if (W().busy) W().cancelCommand();
    const ids = [...(a.editing ? live(a.editing) : []), ...newEntIds()];
    active = null; hideBar();
    if (!ids.length) {
      if (a.editing) W().recordChange(() => { d.sketches = sketches().filter((s) => s.id !== a.id); });
      W().api.log(`${a.name} is empty and was not kept.`, 'muted'); refresh(true); return true;
    }
    let upd = { n: 0, failed: [], used: false };
    W().recordChange(() => {
      const list = sketches().filter((s) => s.id !== a.id);
      const rec = { id: a.id, name: a.name, planeName: a.planeName, off: a.off || 0, plane: a.plane ? clone(a.plane) : null, ents: ids, hidden: false, geom: ids.map(geomOf) };
      if (a.editing && a.editing.hidden) rec.hidden = false;
      d.sketches = [...list, rec].sort((p, q) => parseInt(String(p.name).replace(/\D/g, ''), 10) - parseInt(String(q.name).replace(/\D/g, ''), 10) || (p.name > q.name ? 1 : -1));
      for (const e of d.entities) if (ids.includes(e.id)) e.sk = a.id;
      if (a.editing) {   // solids made from this sketch follow the change
        upd = updateLinked(rec);
        if (upd.used) { rec.hidden = true; for (const id of ids) { const e = d.entities.find((q) => q.id === id); if (e) e._hidden = true; } }
      }
    });
    if (upd.n) W().api.log(`${upd.n} solid(s) rebuilt from ${a.name}.`, 'muted');
    for (const f of upd.failed) W().api.log(`Not updated: ${f}. The solid keeps its old shape.`, 'err');
    W().api.log(`${a.name} finished (${ids.length} object(s)).`, 'muted');
    refresh(true);
    return true;
  }
  function discardSketch() {
    if (!active) return false;
    const a = active;
    if (W().busy) W().cancelCommand();
    const ids = newEntIds();
    active = null; hideBar();
    if (ids.length) W().recordChange(() => { W().api.removeMany ? W().api.removeMany(ids) : ids.forEach((id) => W().api.remove(id)); });
    W().api.log(`${a.name} discarded.`, 'muted');
    refresh(true);
    return true;
  }
  function toggleSketchVisible(sk, show) {
    const want = show === undefined ? !!sk.hidden : !!show;   // want = show now
    const ids = live(sk);
    for (const id of ids) { const e = byId(id); if (e) { if (want) delete e._hidden; else e._hidden = true; } }
    sk.hidden = !want;
    W().refreshAll(); refresh(true);
  }
  /* a plain copy of a sketch object, kept so the sketch survives EXTRUDE / REVOLVE (which use up their profile) */
  function geomOf(id) { const e = byId(id); if (!e) return null; const o = clone(e); for (const k of ['id', '_hidden', '_dxfHandle']) delete o[k]; return o; }
  /* bring back any sketch object that a modelling command consumed */
  function restoreSketch(sk) {
    if (!Array.isArray(sk.geom)) return 0;
    let n = 0;
    sk.ents = sk.ents.map((id, i) => {
      if (byId(id) || !sk.geom[i]) return id;
      const t = W().api.add({ ...clone(sk.geom[i]), sk: sk.id }); n++; return t.id;
    });
    return n;
  }
  /* ---------------- sketch <-> feature link ----------------
   * An Extrude / Revolve made from a sketch stores the sketch id and the number of the profile group it used
   * (a group = an outer closed shape with the closed shapes inside it as holes). When the sketch is edited and
   * finished, those profile copies are replaced by the new ones and the solids are rebuilt. */
  function groupsOf(ents) {
    const cl = ents.map((e) => ({ e, poly: typeof Ent !== 'undefined' && Ent.closedPolygon ? Ent.closedPolygon(e) : null })).filter((c) => c.poly && c.poly.length > 2);
    const area = cl.map((c) => Math.abs(G.polyArea(c.poly)));
    const mid = (poly) => poly[Math.floor(poly.length / 2)];
    const inside = (i, j) => i !== j && area[j] > area[i] && G.pointInPoly(cl[i].poly[0], cl[j].poly) && G.pointInPoly(mid(cl[i].poly), cl[j].poly);
    const parents = cl.map((_, i) => cl.map((__, j) => j).filter((j) => inside(i, j)));
    const depth = parents.map((a) => a.length), groups = new Map();
    cl.forEach((c, i) => { if (depth[i] % 2 === 0) groups.set(i, { outer: c.e, holes: [] }); });
    cl.forEach((c, i) => {
      if (depth[i] % 2 === 0) return;
      const par = parents[i].filter((j) => depth[j] === depth[i] - 1).sort((a, b) => area[a] - area[b])[0];
      if (par != null && groups.has(par)) groups.get(par).holes.push(c.e);
    });
    return [...groups.values()];
  }
  function linkInfo(e) {
    try {
      const sk = e && e.sk ? sketches().find((s) => s.id === e.sk) : null; if (!sk) return {};
      const gi = groupsOf(live(sk).map(byId).filter(Boolean)).findIndex((g) => g.outer.id === e.id);
      return gi >= 0 ? { sk: sk.id, gi } : {};
    } catch (x) { console.warn("linkInfo", x); return {}; }
  }
  /* inside a recordChange: refresh every solid built from sketch `sk`; returns { n, failed } */
  function updateLinked(sk) {
    const d = W().doc, groups = groupsOf(live(sk).map(byId).filter(Boolean)), res = { n: 0, failed: [], used: false };
    d.entities.forEach((cur, idx) => {
      if (!cur || cur.type !== 'solid' || !Features.valid(cur)) return;
      const root = clone(cur.feat); let changed = false, uses = false;
      for (const row of Features.flatten(root)) {
        const n = row.node; if (n.sk !== sk.id || n.gi == null || (n.op !== 'extrude' && n.op !== 'revolve')) continue;
        uses = true;
        const g = groups[n.gi]; if (!g) { res.failed.push(`${solidName(cur)}: the profile ${n.gi + 1} of ${sk.name} no longer exists`); continue; }
        n.prof = Features.profileCopy(g.outer);
        if (n.op === 'extrude') { if (g.holes.length) n.holes = g.holes.map((q) => Features.profileCopy(q)); else delete n.holes; }
        changed = true;
      }
      if (uses) res.used = true;
      if (!changed) return;
      try { const ent = Features.regenerate(cur, root); if (cur.srcSketch != null) ent.srcSketch = cur.srcSketch; d.entities[idx] = ent; res.n++; }
      catch (x) { res.failed.push(`${solidName(cur)}: ${errText(x)}`); }
    });
    return res;
  }
  let pendingSolidFrom = null;
  function useSketch(sk, command) {
    if (active) { W().api.log('Finish the sketch first.'); return; }
    restoreSketch(sk); sk.hidden = false;
    const ids = live(sk);
    if (!ids.length) { W().api.log(`${sk.name} has no objects left.`); return; }
    for (const id of ids) { const e = byId(id); if (e && e._hidden) delete e._hidden; }
    W().api.setSelection(ids); W()._int.refreshSelectionUI();
    pendingSolidFrom = { id: sk.id, maxId: W().doc.nextId };
    W().submit(command);
  }
  function deleteSketch(sk, withObjects) {
    W().recordChange(() => {
      const d = W().doc;
      d.sketches = sketches().filter((s) => s.id !== sk.id);
      if (withObjects) { const ids = live(sk); W().api.removeMany ? W().api.removeMany(ids) : ids.forEach((id) => W().api.remove(id)); }
      else for (const id of live(sk)) { const e = byId(id); if (e) delete e.sk; }
    });
  }
  function renameSketch(sk, name) { W().recordChange(() => { sk.name = name; }); }

  /* ---------------- sketch on a solid face ---------------- */
  let picking = null;
  const hintEl = () => { let h = $('#faceHint'); if (!h) { h = mk('div', 'sketchbar face-hint'); h.id = 'faceHint'; const vp = $('#viewport'); if (vp) vp.appendChild(h); } return h; };
  function stopPicking() {
    if (!picking) return;
    window.removeEventListener('pointerdown', picking.down, true); window.removeEventListener('keydown', picking.key, true);
    const h = $('#faceHint'); if (h) h.hidden = true;
    const c = document.querySelector('#viewport canvas'); document.querySelectorAll('#viewport canvas').forEach((cv) => { cv.style.cursor = ''; });
    picking = null;
  }
  /* the flat face under a screen point: a sketch plane { o, x, y } on it, or { err } */
  function facePlaneAt(cx, cy) {
    if (!window.View3D || !View3D.active || !View3D.active()) return { err: 'Switch to a 3D view first.' };
    const hit = View3D.faceUnder(cx, cy); if (!hit || hit.id == null) return { err: 'No solid there. Click a flat face of a solid.' };
    const e = byId(hit.id); if (!e || e.type !== 'solid') return { err: 'Click a flat face of a solid.' };
    if (!window.Kernel || !Kernel.ok() || !e.brep) return { err: 'This solid has no exact geometry (it is a mesh), so its faces cannot be used. Sketch on a plane instead.' };
    const shape = Kernel.shapeOf(e);
    const f = Kernel.planarFaceAt(shape, hit.point, hit.normal);
    if (!f) return { err: 'That face is curved. Click a flat face.' };
    return { plane: planeFromFace(f.n, f.c) };
  }
  /* a plane with origin at the foot of the world origin (so typed points are near 0,0), x along the horizon, normal = outward */
  function planeFromFace(n, c) {
    const L = Math.hypot(...n) || 1; n = n.map((v) => v / L);
    const d = n[0] * c[0] + n[1] * c[1] + n[2] * c[2];
    let x = Math.abs(n[2]) < 0.95 ? [-n[1], n[0], 0] : [1, 0, 0];
    const lx = Math.hypot(...x) || 1; x = x.map((v) => v / lx);
    const y = [n[1] * x[2] - n[2] * x[1], n[2] * x[0] - n[0] * x[2], n[0] * x[1] - n[1] * x[0]];
    const q = (v) => Math.round(v * 1e9) / 1e9 + 0;
    const V3 = (a) => V(q(a[0]), q(a[1]), q(a[2]));
    return { o: V3(n.map((v) => v * d)), x: V3(x), y: V3(y) };
  }
  function pickFace() {
    if (active) { W().api.log('Finish or cancel the current sketch first.'); return; }
    if (picking) stopPicking();
    if (window.View3D && View3D.active && !View3D.active() && solids().length) View3D.setView('SW Isometric');
    const h = hintEl(); h.textContent = 'Click a flat face of a solid to sketch on it  ·  Esc cancels'; h.hidden = false;
    document.querySelectorAll('#viewport canvas').forEach((cv) => { cv.style.cursor = 'crosshair'; });
    picking = {
      down: (ev) => {
        if (ev.button !== 0 || !ev.target || ev.target.tagName !== 'CANVAS' || !ev.target.closest('#viewport') || ev.target.id === 'vc3d') return;
        ev.preventDefault(); ev.stopPropagation();
        const r = facePlaneAt(ev.clientX, ev.clientY);
        if (r.err) { W().api.log(r.err, 'err'); h.textContent = r.err + '  ·  Esc cancels'; return; }
        stopPicking(); startSketch('Face', 0, null, r.plane);
      },
      key: (ev) => { if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); stopPicking(); W().api.log('Sketch on face cancelled.', 'muted'); } },
    };
    window.addEventListener('pointerdown', picking.down, true); window.addEventListener('keydown', picking.key, true);
    W().api.log('Click a flat face of a solid to sketch on it (Esc cancels).', 'muted');
  }

  /* the sketch toolbar */
  let bar = null;
  function showBar() {
    const vp = $('#viewport'); if (!vp) return;
    if (!bar) {
      bar = mk('div', 'sketchbar'); bar.id = 'sketchBar';
      bar.innerHTML = '<span class="sb-title"></span>';
      const add = (label, cmd, tip, cls) => { const b = mk('button', 'sb-btn' + (cls ? ' ' + cls : ''), label); b.title = tip; b.dataset.cmd = cmd; b.onclick = () => run(cmd); bar.appendChild(b); };
      const sep = () => bar.appendChild(mk('span', 'sb-sep'));
      add('Line', 'LINE', 'Draw lines on the sketch plane'); add('Polyline', 'PLINE', 'Draw a polyline'); add('Rectangle', 'RECTANG', 'Draw a rectangle'); add('Circle', 'CIRCLE', 'Draw a circle'); add('Arc', 'ARC', 'Draw an arc'); add('Polygon', 'POLYGON', 'Draw a polygon');
      sep(); add('Trim', 'TRIM', 'Trim sketch geometry'); add('Offset', 'OFFSET', 'Offset sketch geometry'); add('Fillet', 'FILLET', 'Round a sketch corner'); add('Dimension', 'DIMLINEAR', 'Dimension the sketch');
      sep(); add('✔ Finish', 'FINISHSKETCH', 'Finish the sketch and keep it', 'ok'); add('✖ Discard', 'DISCARDSKETCH', 'Throw away the objects drawn in this sketch', 'no');
      vp.appendChild(bar);
    }
    bar.hidden = false;
    $('.sb-title', bar).textContent = `${active.name} · ${active.planeName === 'Face' ? 'Face' : active.planeName + ' plane'}${active.off ? ' +' + fmt(active.off) : ''}`;
  }
  function hideBar() { if (bar) bar.hidden = true; }
  function run(cmd) {
    if (cmd === 'FINISHSKETCH') { finishSketch(); return; }
    if (cmd === 'DISCARDSKETCH') { discardSketch(); return; }
    W().submit(cmd);
  }

  /* ---------------- feature edits ---------------- */
  const errText = (x) => { const m = String((x && x.message) || x); return /WebAssembly|object/.test(m) ? 'a value is too large for this shape' : m; };
  function rebuild(id, root) {
    const cur = byId(id); if (!cur) return false;
    let ent;
    try { ent = Features.regenerate(cur, root); } catch (x) { W().api.log('Cannot rebuild: ' + errText(x) + '. Nothing was changed.', 'err'); return false; }
    for (const k of ['srcSketch']) if (cur[k] != null) ent[k] = cur[k];
    W().recordChange(() => { const d = W().doc, i = d.entities.findIndex((q) => q.id === id); if (i >= 0) d.entities[i] = ent; });
    return true;
  }
  const atPath = (root, path) => path.reduce((n, k) => n[k], root);
  function deleteSolid(id) { W().recordChange(() => { W().api.remove(id); }); }
  function renameSolid(id, name) { const e = byId(id); if (e) W().recordChange(() => { const d = W().doc, i = d.entities.findIndex((q) => q.id === id); if (i >= 0) { if (name) d.entities[i].name = name; else delete d.entities[i].name; } }); }

  /* ---------------- appearance ---------------- */
  const PRESET_ORDER = ['Steel', 'Stainless', 'Aluminium', 'Chrome', 'Brass', 'Copper', 'Titanium', 'CastIron', 'Plastic', 'Rubber', 'Glass', 'Painted', 'Ceramic'];
  const PRESETS_FALLBACK = {
    Steel: { color: '#b8bec6', metalness: 1, roughness: 0.38 }, Stainless: { color: '#cfd4d9', metalness: 1, roughness: 0.22 }, Aluminium: { color: '#d9dcdf', metalness: 1, roughness: 0.3 },
    Brass: { color: '#c9a646', metalness: 1, roughness: 0.28 }, Copper: { color: '#c7794a', metalness: 1, roughness: 0.3 }, Chrome: { color: '#eef1f4', metalness: 1, roughness: 0.06 },
    CastIron: { color: '#5c6065', metalness: 0.85, roughness: 0.7 }, Titanium: { color: '#a9a49b', metalness: 1, roughness: 0.4 }, Plastic: { color: '#2f6fd0', metalness: 0, roughness: 0.42 },
    Rubber: { color: '#242424', metalness: 0, roughness: 0.92 }, Glass: { color: '#d8ecf2', metalness: 0, roughness: 0.04, opacity: 0.28 }, Painted: { color: '#c0392b', metalness: 0.2, roughness: 0.5, clearcoat: 0.6 },
    Ceramic: { color: '#f2efe8', metalness: 0, roughness: 0.25, clearcoat: 0.8 },
  };
  const matLib = () => { const d = W().doc; return { ...PRESETS_FALLBACK, ...(d.materials || {}) }; };
  const selSolids = () => [...W().selection].map((id) => byId(id)).filter((e) => e && e.type === 'solid');
  function assignMaterial(name) {
    const es = selSolids(); if (!es.length) { W().api.log('Select one or more solids first, then pick a material.'); return false; }
    W().recordChange(() => { const d = W().doc; for (const e of es) { const i = d.entities.findIndex((q) => q.id === e.id); if (i >= 0) { d.entities[i] = { ...d.entities[i], material: name }; } } });
    W().api.log(`${name} applied to ${es.length} solid(s).`, 'muted');
    return true;
  }
  /* give the selected solids their own editable copy of a material (so changing it does not touch other solids) */
  function ownMaterial(e) {
    const lib = matLib(), cur = e.material && lib[e.material] ? e.material : null;
    if (cur && /^Custom \d+/.test(cur)) return cur;
    const d = W().doc; d.matSeq = (d.matSeq || 0) + 1;
    const name = `Custom ${d.matSeq}`;
    d.materials = { ...(d.materials || {}), [name]: { ...(cur ? lib[cur] : { color: '#9aa7b6', metalness: 0.2, roughness: 0.5 }) } };
    return name;
  }
  function tweakMaterial(patch) {
    const es = selSolids(); if (!es.length) return false;
    W().recordChange(() => {
      const d = W().doc;
      for (const e of es) {
        const i = d.entities.findIndex((q) => q.id === e.id); if (i < 0) continue;
        const name = ownMaterial(d.entities[i]);
        d.materials = { ...(d.materials || {}), [name]: { ...d.materials[name], ...patch } };
        d.entities[i] = { ...d.entities[i], material: name };
      }
    });
    return true;
  }
  const swatchCss = (m) => {
    const c = m.color || '#999', hi = m.metalness > 0.5 ? 'rgba(255,255,255,.85)' : 'rgba(255,255,255,.45)', sh = 'rgba(0,0,0,.55)', soft = Math.round(30 + (m.roughness == null ? 0.4 : m.roughness) * 40);
    return `radial-gradient(circle at 32% 28%, ${hi} 0%, ${c} ${soft}%, ${sh} 100%)${m.opacity != null && m.opacity < 1 ? '' : ''}`;
  };

  /* ---------------- the dock ---------------- */
  let pal = null, treeBox = null, appBox = null, tab = 'features', sig = '', menu = null;
  const open = {};   // collapsed groups / expanded features
  const sel = { feat: null };   // { solid, key } the feature whose values are shown
  const ICON = {
    plane: '<svg viewBox="0 0 16 16"><path d="M2 11l6-6 6 6-6 3z"/></svg>',
    origin: '<svg viewBox="0 0 16 16"><path d="M8 2v12M2 8h12"/><circle cx="8" cy="8" r="2"/></svg>',
    sketch: '<svg viewBox="0 0 16 16"><path d="M2 13l3-1 8-8-2-2-8 8z"/><path d="M10 3l2 2"/></svg>',
    solid: '<svg viewBox="0 0 16 16"><path d="M8 2l5 2.5v7L8 14l-5-2.5v-7z"/><path d="M3 4.5L8 7l5-2.5M8 7v7"/></svg>',
    feat: '<svg viewBox="0 0 16 16"><rect x="3" y="5" width="10" height="7"/><path d="M3 5l2-2h10l-2 2"/></svg>',
    mat: '<svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="5.5"/><path d="M5 6a4 4 0 013-2" /></svg>',
    folder: '<svg viewBox="0 0 16 16"><path d="M2 4h4l1.5 1.5H14V12H2z"/></svg>',
  };
  function build() {
    if (pal) return pal;
    const vp = $('#viewport'); if (!vp) return null;
    pal = mk('div', 'palette'); pal.id = 'palFeat'; pal.hidden = true;
    pal.innerHTML = '<div class="pal-head"><span>FEATURE MANAGER</span><button class="pal-close" title="Close">×</button></div>' +
      '<div class="fm-tabs"><button data-t="features" class="on">Features</button><button data-t="appearance">Appearance</button></div>' +
      '<div class="pal-body fm-body"><div class="fm-tree"></div><div class="fm-app" hidden></div></div>';
    vp.appendChild(pal);
    treeBox = $('.fm-tree', pal); appBox = $('.fm-app', pal);
    $('.pal-close', pal).onclick = () => { pal.hidden = true; };
    pal.querySelectorAll('.fm-tabs button').forEach((b) => { b.onclick = () => setTab(b.dataset.t); });
    document.addEventListener('mousedown', (ev) => { if (menu && !menu.contains(ev.target)) closeMenu(); }, true);
    pal.addEventListener('contextmenu', (ev) => ev.preventDefault());
    return pal;
  }
  function setTab(t) {
    tab = t; if (!pal) return;
    pal.querySelectorAll('.fm-tabs button').forEach((b) => b.classList.toggle('on', b.dataset.t === t));
    treeBox.hidden = t !== 'features'; appBox.hidden = t !== 'appearance';
    refresh(true);
  }
  function toggle(show) {
    if (!build()) return;
    const vis = show !== undefined ? show : pal.hidden;
    W().togglePalette('#palFeat', vis);
    if (vis) refresh(true);
  }
  function closeMenu() { if (menu) { menu.remove(); menu = null; } }
  function popMenu(ev, items) {
    ev.preventDefault(); closeMenu();
    menu = mk('div', 'fm-menu');
    for (const it of items) {
      if (it === '-') { menu.appendChild(mk('div', 'fm-sep')); continue; }
      const b = mk('button', '', it.label); if (it.off) b.disabled = true;
      b.onclick = () => { closeMenu(); it.fn(); };
      menu.appendChild(b);
    }
    document.body.appendChild(menu);
    const w = menu.offsetWidth, h = menu.offsetHeight;
    menu.style.left = Math.min(ev.clientX, innerWidth - w - 4) + 'px'; menu.style.top = Math.min(ev.clientY, innerHeight - h - 4) + 'px';
  }
  function row(parent, depth, icon, label, o = {}) {
    const r = mk('div', 'fm-row' + (o.sel ? ' sel' : '') + (o.dim ? ' dim' : '') + (o.cls ? ' ' + o.cls : ''));
    r.style.paddingLeft = (6 + depth * 14) + 'px';
    const tw = mk('span', 'fm-tw', o.twist === undefined ? '' : (o.twist ? '▾' : '▸')); r.appendChild(tw);
    if (o.twist !== undefined) tw.onclick = (ev) => { ev.stopPropagation(); o.onTwist && o.onTwist(); };
    if (o.check !== undefined) { const cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = o.check; cb.title = o.checkTip || ''; cb.onclick = (ev) => ev.stopPropagation(); cb.onchange = () => o.onCheck(cb.checked); r.appendChild(cb); }
    const ic = mk('span', 'fm-ic'); ic.innerHTML = icon || ''; r.appendChild(ic);
    r.appendChild(mk('span', 'fm-lab', label));
    if (o.note) r.appendChild(mk('span', 'fm-note', o.note));
    if (o.onClick) r.onclick = o.onClick;
    if (o.onDbl) r.ondblclick = o.onDbl;
    if (o.menu) r.oncontextmenu = (ev) => popMenu(ev, o.menu());
    parent.appendChild(r);
    return r;
  }
  function group(parent, key, label, count, icon) {
    const isOpen = open[key] !== false;
    row(parent, 0, icon || ICON.folder, label, { twist: isOpen, onTwist: () => { open[key] = !isOpen; refresh(true); }, onClick: () => { open[key] = !isOpen; refresh(true); }, cls: 'grp', note: count != null ? String(count) : '' });
    return isOpen;
  }
  function paramEditor(parent, solid, rowInfo, depth) {
    const n = rowInfo.node, params = (Features.PARAMS[n.op] || []).filter(([k]) => typeof n[k] === 'number');
    if (!params.length && !['fillet', 'chamfer', 'thread', 'letters'].includes(n.op)) return;
    const box = mk('div', 'fm-params'); box.style.marginLeft = (22 + depth * 14) + 'px';
    for (const [k, lab] of params) {
      const l = mk('label', '', lab); const inp = document.createElement('input'); inp.type = 'number'; inp.step = 'any'; inp.value = String(Math.round(n[k] * 1e6) / 1e6);
      const POS = new Set(['L', 'W', 'H', 'r', 'r1', 'R', 'sides', 'd1', 'd2', 'h']);
      const apply = () => {
        const v = parseFloat(inp.value);
        if (!isFinite(v) || (POS.has(k) && v <= 0 && !(k === 'h' && (n.op === 'extrude' || n.op === 'letters'))) || (k === 'sides' && v < 3)) { inp.value = String(n[k]); return; }
        const cur = byId(solid.id); if (!cur || !Features.valid(cur)) return;
        if (v === atPath(cur.feat, rowInfo.path)[k]) return;   // compare with the solid as it is now (the row may be out of date)
        rebuild(solid.id, Features.setParam(cur.feat, rowInfo.path, k, v));
      };
      inp.onchange = apply; inp.onkeydown = (ev) => { ev.stopPropagation(); if (ev.key === 'Enter') { ev.preventDefault(); apply(); } };
      l.appendChild(inp); box.appendChild(l);
    }
    parent.appendChild(box);
  }
  function renderTree() {
    const d = W().doc, T = treeBox; T.innerHTML = '';
    const nm = (W().fileName || 'Drawing1');
    row(T, 0, ICON.folder, nm, { cls: 'root' });
    if (group(T, 'origin', 'Origin', null, ICON.origin)) {
      for (const p of ['Front', 'Top', 'Right']) row(T, 1, ICON.plane, `${p} Plane`, {
        onDbl: () => startSketch(p), onClick: () => { if (!active) setViewFor(p); },
        menu: () => [{ label: `Sketch on ${p} Plane`, fn: () => startSketch(p) }, { label: `Sketch on ${p} Plane (offset…)`, fn: async () => { const v = parseFloat(await ask('Offset distance from the plane:', '10')); if (isFinite(v)) startSketch(p, v); } }, { label: `View normal to ${p} Plane`, fn: () => setViewFor(p) }],
      });
      row(T, 1, ICON.origin, 'Origin', {});
    }
    const sk = sketches();
    if (active) {
      row(T, 1, ICON.sketch, `${active.name} (editing)`, { cls: 'editing', sel: true, note: 'sketch mode' });
    }
    if (group(T, 'sketches', 'Sketches', sk.length)) {
      for (const s of sk) {
        const n = Math.max(live(s).length, (s.geom || []).filter(Boolean).length);
        row(T, 1, ICON.sketch, s.name, {
          dim: !!s.hidden, note: `${s.planeName}${s.off ? '+' + fmt(s.off) : ''} · ${n}`,
          sel: n > 0 && live(s).every((id) => W().selection.has(id)),
          onClick: () => { restoreSketch(s); W().api.setSelection(live(s)); W()._int.refreshSelectionUI(); W()._int.render(); refresh(false); },
          onDbl: () => startSketch(null, 0, s),
          menu: () => [
            { label: 'Edit sketch', fn: () => startSketch(null, 0, s) }, '-',
            { label: 'Extrude…', fn: () => useSketch(s, 'EXTRUDE') }, { label: 'Revolve…', fn: () => useSketch(s, 'REVOLVE') }, '-',
            { label: s.hidden ? 'Show' : 'Hide', fn: () => toggleSketchVisible(s) },
            { label: 'Rename…', fn: async () => { const v = await ask('Sketch name:', s.name); if (v && v.trim()) renameSketch(s, v.trim()); } },
            { label: 'Delete sketch (keep objects)', fn: () => deleteSketch(s, false) }, { label: 'Delete sketch and objects', fn: () => deleteSketch(s, true) },
          ],
        });
      }
    }
    const so = solids();
    if (group(T, 'bodies', 'Solid Bodies', so.length, ICON.solid)) {
      so.forEach((e, i) => {
        const selected = W().selection.has(e.id), key = 'b' + e.id, isOpen = open[key] !== false;
        const hasH = Features.valid(e), rows = hasH ? Features.flatten(e.feat) : [];
        const lib = matLib(), mat = e.material && lib[e.material] ? e.material : '';
        row(T, 1, ICON.solid, solidName(e, i), {
          sel: selected, dim: !!e._hidden, twist: isOpen, onTwist: () => { open[key] = !isOpen; refresh(true); },
          onClick: (ev) => { if (ev.shiftKey || ev.ctrlKey) { selected ? W().selection.delete(e.id) : W().selection.add(e.id); } else W().api.setSelection([e.id]); W()._int.refreshSelectionUI(); W()._int.render(); refresh(false); },
          onDbl: () => { if (hasH) Features.openDialog(e.id); },
          menu: () => [
            { label: 'Edit features…', off: !hasH, fn: () => Features.openDialog(e.id) },
            { label: 'Sketch on a face…', off: !e.brep, fn: () => pickFace() },
            { label: 'Change appearance…', fn: () => { W().api.setSelection([e.id]); setTab('appearance'); } },
            { label: 'Rename…', fn: async () => { const v = await ask('Body name (blank = automatic):', solidName(e, i)); if (v !== null) renameSolid(e.id, v.trim()); } }, '-',
            { label: 'Delete', fn: () => deleteSolid(e.id) },
          ],
        });
        if (isOpen) {
          if (e.srcSketch) { const s = sk.find((q) => q.id === e.srcSketch); if (s) row(T, 2, ICON.sketch, s.name, { note: 'profile', onClick: () => { W().api.setSelection(live(s)); W()._int.refreshSelectionUI(); W()._int.render(); refresh(false); } }); }
          if (!hasH) row(T, 2, ICON.feat, 'No feature history', { dim: true, note: e.feat ? 'changed by a non-recording command' : 'imported or non-parametric' });
          rows.forEach((r) => {
            const fk = key + ':' + r.path.join('.'), isSel = sel.feat === fk;
            const canOff = r.canOff || ['fillet', 'chamfer', 'thread', 'letters'].includes(r.node.op);
            row(T, 2 + r.depth, ICON.feat, Features.describe(r.node).replace(/ \(off\)$/, ''), {
              sel: isSel, dim: !!r.node.off,
              check: canOff ? !r.node.off : undefined, checkTip: 'Feature on / off',
              onCheck: (on) => { const cur = byId(e.id); if (cur && Features.valid(cur)) rebuild(e.id, Features.setParam(cur.feat, r.path, 'off', !on)); },
              onClick: () => { sel.feat = isSel ? null : fk; W().api.setSelection([e.id]); W()._int.refreshSelectionUI(); W()._int.render(); refresh(true); },
              onDbl: () => Features.openDialog(e.id),
            });
            if (isSel) paramEditor(T, e, r, 2 + r.depth);
          });
          if (mat) row(T, 2, ICON.mat, mat, { note: 'material', onClick: () => { W().api.setSelection([e.id]); setTab('appearance'); } });
        }
      });
    }
    if (!so.length && !sk.length && !active) T.appendChild(mk('div', 'fm-hint', 'Double-click a plane to start a sketch, or use the Solid tab to make a solid. Its features appear here.'));
  }
  function renderAppearance() {
    const B = appBox; B.innerHTML = '';
    const es = selSolids();
    B.appendChild(mk('div', 'ap-sel', es.length ? `${es.length} solid(s) selected` : 'Select a solid in the drawing or in the Features tab, then click a material.'));
    const lib = matLib(), names = [...PRESET_ORDER.filter((n) => lib[n]), ...Object.keys(lib).filter((n) => !PRESET_ORDER.includes(n))];
    const grid = mk('div', 'ap-grid');
    const cur = es.length === 1 ? es[0].material : null;
    for (const n of names) {
      const m = lib[n], b = mk('button', 'ap-sw' + (cur === n ? ' on' : '')); b.title = n;
      const dot = mk('span', 'ap-dot'); dot.style.background = swatchCss(m); if (m.opacity != null && m.opacity < 1) dot.style.opacity = '.6'; b.appendChild(dot);
      b.appendChild(mk('span', 'ap-name', n)); b.onclick = () => assignMaterial(n);
      grid.appendChild(b);
    }
    B.appendChild(grid);
    const one = es.length ? es[0] : null, m = one && one.material && lib[one.material] ? lib[one.material] : null;
    const ed = mk('div', 'ap-edit' + (es.length ? '' : ' off'));
    ed.appendChild(mk('div', 'ap-h', 'Adjust appearance'));
    const mkRow = (lab, input) => { const r = mk('label', 'ap-row'); r.appendChild(mk('span', '', lab)); r.appendChild(input); ed.appendChild(r); return input; };
    const col = document.createElement('input'); col.type = 'color'; col.value = /^#[0-9a-f]{6}$/i.test(m && m.color) ? m.color : '#9aa7b6'; col.disabled = !es.length;
    col.onchange = () => tweakMaterial({ color: col.value }); mkRow('Colour', col);
    const slider = (lab, key, def, lo, hi, step) => {
      const s = document.createElement('input'); s.type = 'range'; s.min = lo; s.max = hi; s.step = step; s.value = m && m[key] != null ? m[key] : def; s.disabled = !es.length;
      s.onchange = () => tweakMaterial({ [key]: parseFloat(s.value) }); mkRow(lab, s);
    };
    slider('Metalness', 'metalness', 0.2, 0, 1, 0.05); slider('Roughness', 'roughness', 0.5, 0.02, 1, 0.02); slider('Opacity', 'opacity', 1, 0.1, 1, 0.05);
    B.appendChild(ed);
    const rm = mk('button', 'btn ap-rm', 'Remove material'); rm.disabled = !es.length;
    rm.onclick = () => { const ids = es.map((e) => e.id); W().recordChange(() => { const d = W().doc; for (const id of ids) { const i = d.entities.findIndex((q) => q.id === id); if (i >= 0) { const t = { ...d.entities[i] }; delete t.material; d.entities[i] = t; } } }); };
    B.appendChild(rm);
    B.appendChild(mk('div', 'fm-hint', 'Use View ▸ Visual Styles ▸ Realistic (or RENDER) to see the full effect.'));
  }

  /* ---------------- refresh (cheap signature check, rebuilt only when something it shows changed) ---------------- */
  function signature() {
    const d = W().doc;
    let s = (W().fileName || '') + '|' + (active ? active.id : '') + '|' + tab + '|' + [...W().selection].sort().join(',');
    for (const e of d.entities) if (e && e.type === 'solid') s += `|${e.id}:${e.name || ''}:${e.material || ''}:${e.featH || ''}:${e._hidden ? 1 : 0}:${e.srcSketch || ''}`;
    for (const k of sketches()) s += `|${k.id}:${k.name}:${k.hidden ? 1 : 0}:${k.ents.length}:${k.ents.filter((id) => byId(id)).length}`;
    if (tab === 'appearance') s += JSON.stringify(d.materials || {});
    return s + JSON.stringify(open) + sel.feat;
  }
  function refresh(force) {
    if (!pal || pal.hidden) return;
    const s = signature();
    if (!force && s === sig) return;
    sig = s;
    const top = $('.fm-body', pal).scrollTop;
    if (tab === 'features') renderTree(); else renderAppearance();
    $('.fm-body', pal).scrollTop = top;
  }
  /* new solids made from a sketch remember it; the tick below also keeps the tree current */
  function tick() {
    try {
      if (pendingSolidFrom && !W().busy) {
        const p = pendingSolidFrom; pendingSolidFrom = null;
        const added = W().doc.entities.filter((e) => e.type === 'solid' && e.id >= p.maxId && !e.srcSketch);
        if (added.length) {
          W().recordChange(() => {
            for (const e of W().doc.entities) if (e.type === 'solid' && e.id >= p.maxId && !e.srcSketch) e.srcSketch = p.id;
            const sk = sketches().find((q) => q.id === p.id);
            if (sk) { restoreSketch(sk); toggleSketchVisible(sk, false); }
          });
        }
      }
      if (active && active.tab !== W().tabId) {   // another drawing tab was opened: the sketch belongs to the old one
        active = null; hideBar(); stopPicking(); refresh(true);
      }
      for (const sk of sketches()) if (sk.hidden) for (const id of sk.ents) { const e = byId(id); if (e && !e._hidden) e._hidden = true; }
      refresh(false);
    } catch (x) { /* never break the app */ }
  }
  { const t = setInterval(tick, 400); if (t && t.unref) t.unref(); }   // never keeps a script host (tests) alive
  document.addEventListener('keydown', (ev) => {
    if (active && ev.key === 'Enter' && ev.ctrlKey) { ev.preventDefault(); finishSketch(); }
  }, true);

  /* ---------------- commands ---------------- */
  function* FEATUREMGR() { toggle(); }
  function* SKETCHMODE(api) {
    if (active) { api.log(`Already sketching (${active.name}). FINISHSKETCH keeps it, DISCARDSKETCH throws it away.`); return; }
    const k = yield req('keyword', 'Sketch plane [Front/Top/Right/Face] <Front>', { options: ['Front', 'Top', 'Right', 'Face'], default: { option: 'Front' } });
    const name = opt(k) || 'Front';
    if (name === 'Face') { setTimeout(pickFace, 0); return; }
    const o = yield req('number', 'Offset from the plane <0>', { default: 0 });
    startSketch(name, typeof o === 'number' && isFinite(o) ? o : 0);
  }
  function* SKETCHFACE() { setTimeout(pickFace, 0); }
  function* FINISHSKETCH(api) { if (!active) { api.log('There is no sketch in progress.'); return; } finishSketch(); }
  function* DISCARDSKETCH(api) { if (!active) { api.log('There is no sketch in progress.'); return; } discardSketch(); }
  function* EDITSKETCH(api) {
    const list = sketches();
    if (!list.length) { api.log('There are no sketches yet.'); return; }
    const k = yield req('keyword', `Sketch to edit [${list.map((s) => s.name).join('/')}]`, { options: list.map((s) => s.name), default: { option: list[list.length - 1].name } });
    const s = list.find((q) => q.name === opt(k)); if (s) startSketch(null, 0, s);
  }
  function* APPEARANCE() { toggle(true); setTab('appearance'); }
  if (typeof Commands !== 'undefined') {
    Object.assign(Commands.defs, {
      FEATUREMGR: [FEATUREMGR, 'Shows or hides the Feature Manager: planes, sketches and solid bodies with their features'],
      SKETCHMODE: [SKETCHMODE, 'Starts a sketch on the Front, Top or Right plane (draw with the 2D commands, then FINISHSKETCH)'],
      SKETCHFACE: [SKETCHFACE, 'Starts a sketch on a flat face of a solid: click the face in a 3D view'],
      FINISHSKETCH: [FINISHSKETCH, 'Finishes the current sketch and keeps it in the Feature Manager'],
      DISCARDSKETCH: [DISCARDSKETCH, 'Throws away the current sketch and everything drawn in it'],
      EDITSKETCH: [EDITSKETCH, 'Reopens a finished sketch for editing'],
      APPEARANCE: [APPEARANCE, 'Opens the Appearance panel: pick a material for the selected solids'],
    });
    Object.assign(Commands.aliases, { FM: 'FEATUREMGR', FEATURETREE: 'FEATUREMGR', FEATUREMANAGER: 'FEATUREMGR', SM: 'SKETCHMODE', SF: 'SKETCHFACE', SKETCHONFACE: 'SKETCHFACE', NEWSKETCH: 'SKETCHMODE', ENDSKETCH: 'FINISHSKETCH', EXITSKETCH: 'FINISHSKETCH', ES: 'EDITSKETCH', APP: 'APPEARANCE' });
  }

  return { toggle, startSketch, pickFace, facePlaneAt, planeFromFace, finishSketch, discardSketch, isActive, activePlane, useSketch, refresh, setTab, assignMaterial, tweakMaterial, current: () => active, linkInfo, planeFor, normalOf };
})();
window.FeatureMgr = FeatureMgr;
