/* Cadora — XLINE/RAY, WIPEOUT, GRADIENT, REGION (+ region booleans), MLINE, UCS, SECTIONPLANE, PDFIMPORT,
 * and dynamic blocks (BPARAMETER in the Block Editor, DYNPROPS / grips on references). */
'use strict';

(() => {
  const W = () => window.WebCAD;
  const P = (x, y) => ({ x, y });
  const req = (type, prompt, o = {}) => ({ type, prompt, ...o });
  const opt = (r) => (r && r.option) || null;
  const isPt = (r) => r && typeof r.x === 'number';
  const f = (v) => Ent.fmt(v);
  const sel = function* (api, prompt) { return yield* Commands.selectObjects(api, prompt); };
  const ucsAng = () => { const u = W().doc.ucs; return u ? u.ang || 0 : 0; };
  function* waitFor(promise) {
    let done = false, val, err;
    promise.then((v) => { done = true; val = v; W()._int.step('__ready'); }, (e) => { done = true; err = e; W()._int.step('__ready'); });
    while (!done) yield req('keyword', 'Working…', { options: [] });
    if (err) throw err;
    return val;
  }
  const ensureLayer = (api, name, color) => { if (!api.layerExists(name)) api.allLayers().push({ name, color, visible: true, locked: false, lt: 'CONTINUOUS', lw: 0.25 }); return name; };
  const hexOfAci = (n) => (typeof ACI !== 'undefined' && ACI[n]) || '#ffffff';
  function nearestAci(hex) {
    const n = parseInt(String(hex).replace('#', ''), 16); if (!(n >= 0)) return 7;
    const r = n >> 16 & 255, g = n >> 8 & 255, b = n & 255;
    if (r > 235 && g > 235 && b > 235) return 7; if (r < 20 && g < 20 && b < 20) return 7;   // black/white follow the background
    let best = 7, bd = Infinity;
    for (const [k, h] of Object.entries(ACI)) {
      if (+k < 1 || +k > 255) continue;
      const m = parseInt(h.slice(1), 16), d = (r - (m >> 16 & 255)) ** 2 + (g - (m >> 8 & 255)) ** 2 + (b - (m & 255)) ** 2;
      if (d < bd) { bd = d; best = +k; }
    }
    return best;
  }

  /* ---------------- XLINE / RAY ---------------- */
  const xl = (type, p, d) => ({ type, x: p.x, y: p.y, dx: d.x, dy: d.y });
  function* XLINE(api) {
    const r = yield req('point', 'Specify a point or [Hor/Ver/Ang/Bisect/Offset]', { options: ['Hor', 'Ver', 'Ang', 'Bisect', 'Offset'] });
    if (!r) return;
    const a0 = ucsAng();
    const fixedDir = function* (d) {
      api.preview = (c) => [xl('xline', c, d)];
      let n = 0;
      for (;;) { const q = yield req('point', 'Specify through point'); if (!isPt(q)) break; api.add(xl('xline', q, d)); n++; }
      return n;
    };
    let n = 0;
    switch (opt(r)) {
      case 'Hor': n = yield* fixedDir(G.polar(P(0, 0), a0, 1)); break;
      case 'Ver': n = yield* fixedDir(G.polar(P(0, 0), a0 + Math.PI / 2, 1)); break;
      case 'Ang': {
        const a = yield req('number', 'Enter angle of xline (degrees) <0>', { default: 0 });
        if (typeof a !== 'number') return;
        n = yield* fixedDir(G.polar(P(0, 0), a0 + G.rad(a), 1)); break;
      }
      case 'Bisect': {
        const v = yield req('point', 'Specify angle vertex point'); if (!isPt(v)) return;
        const s = yield req('point', 'Specify angle start point', { base: v }); if (!isPt(s)) return;
        const bis = (e) => { const d = G.add(G.norm(G.sub(s, v)), G.norm(G.sub(e, v))); return G.len(d) < 1e-9 ? G.perp(G.norm(G.sub(s, v))) : d; };
        api.preview = (c) => [xl('xline', v, bis(c))];
        for (;;) { const e = yield req('point', 'Specify angle end point', { base: v }); if (!isPt(e)) break; api.add(xl('xline', v, bis(e))); n++; }
        break;
      }
      case 'Offset': {
        const S = api.S;
        const d = yield req('distance', `Specify offset distance or [Through] <${S.xlOffset != null ? f(S.xlOffset) : 'Through'}>`, { options: ['Through'], default: S.xlOffset != null ? S.xlOffset : { option: 'Through' } });
        if (d == null) return;
        const through = opt(d) === 'Through';
        if (!through) { if (typeof d !== 'number' || d <= 0) return; S.xlOffset = d; }
        for (;;) {
          const pick = yield req('entity', 'Select a line object'); if (!pick || !pick.id) break;
          const e = api.get(pick.id);
          let a, u;
          if (e.type === 'line') { a = P(e.x1, e.y1); u = G.norm(P(e.x2 - e.x1, e.y2 - e.y1)); }
          else if (e.type === 'xline' || e.type === 'ray') { a = P(e.x, e.y); u = G.norm(P(e.dx, e.dy)); }
          else { api.log('Select a line, xline or ray.'); continue; }
          const q = yield req('point', through ? 'Specify through point' : 'Specify side to offset'); if (!isPt(q)) break;
          const nrm = G.perp(u), side = Math.sign(G.dot(G.sub(q, a), nrm)) || 1;
          const base = through ? q : G.add(a, G.mul(nrm, side * d));
          api.add(xl('xline', base, u)); n++;
        }
        break;
      }
      default: {
        if (!isPt(r)) return;
        api.preview = (c) => (G.dist(c, r) > 1e-9 ? [xl('xline', r, G.sub(c, r))] : []);
        for (;;) { const q = yield req('point', 'Specify through point', { base: r }); if (!isPt(q)) break; if (G.dist(q, r) > 1e-9) { api.add(xl('xline', r, G.sub(q, r))); n++; } }
      }
    }
    if (n) api.log(`${n} construction line(s) created.`);
  }
  function* RAY(api) {
    const s = yield req('point', 'Specify start point'); if (!isPt(s)) return;
    api.preview = (c) => (G.dist(c, s) > 1e-9 ? [xl('ray', s, G.sub(c, s))] : []);
    let n = 0;
    for (;;) { const q = yield req('point', 'Specify through point', { base: s }); if (!isPt(q)) break; if (G.dist(q, s) > 1e-9) { api.add(xl('ray', s, G.sub(q, s))); n++; } }
    if (n) api.log(`${n} ray(s) created.`);
  }

  /* ---------------- WIPEOUT ---------------- */
  function* WIPEOUT(api) {
    for (;;) {
      const r = yield req('point', 'Specify first point or [Frames/Polyline] <Polyline>', { options: ['Frames', 'Polyline'], default: { option: 'Polyline' } });
      if (r == null) return;
      if (opt(r) === 'Frames') {
        const k = yield req('keyword', `Enter mode [ON/OFF] <${api.S.wipeoutFrame === false ? 'OFF' : 'ON'}>`, { options: ['ON', 'OFF'] });
        if (opt(k)) { api.S.wipeoutFrame = opt(k) === 'ON'; api.markDirty(); api.log(`Wipeout frames are ${opt(k).toLowerCase()}.`); }
        return;
      }
      if (opt(r) === 'Polyline') {
        const pick = yield req('entity', 'Select a closed polyline'); if (!pick || !pick.id) return;
        const e = api.get(pick.id), pts = Ent.closedPolygon(e);
        if (!pts || e.type !== 'pline') { api.log('Select a closed polyline (arcs are approximated).'); continue; }
        api.add({ type: 'wipeout', pts, layer: e.layer });
        const k = yield req('keyword', 'Erase polyline? [Yes/No] <No>', { options: ['Yes', 'No'], default: { option: 'No' } });
        if (opt(k) === 'Yes') api.remove(e.id);
        return;
      }
      if (!isPt(r)) return;
      const pts = [r];
      for (;;) {
        api.preview = (c) => [{ type: 'wipeout', pts: [...pts, c] }];
        const q = yield req('point', pts.length < 3 ? 'Specify next point' : 'Specify next point or [Undo] <close>', { base: pts[pts.length - 1], options: ['Undo'] });
        if (opt(q) === 'Undo') { if (pts.length > 1) pts.pop(); continue; }
        if (!isPt(q)) break;
        pts.push(q);
      }
      if (pts.length >= 3) { const w = api.add({ type: 'wipeout', pts }); api.log('Wipeout created. Objects drawn before it are hidden; DRAWORDER changes the stacking.'); return w; }
      api.log('A wipeout needs at least three points.');
      return;
    }
  }

  /* ---------------- GRADIENT ---------------- */
  function* GRADIENT(api) {
    const S = api.S;
    S.gradType = S.gradType || 'linear'; S.gradC1 = S.gradC1 || '#1e64c8'; S.gradC2 = S.gradC2 || '#ffffff'; if (S.gradAngle == null) S.gradAngle = 0;
    const groups = [];
    const mk = (extraLoops) => ({ type: 'hatch', pattern: 'SOLID', loops: extraLoops || groups.flat(), grad: { type: S.gradType, c1: S.gradC1, c2: S.gradC2, angle: G.rad(S.gradAngle) } });
    const hoverFind = Commands.hoverBoundary ? Commands.hoverBoundary(api) : () => null;
    const colorIn = function* (label, cur) {
      const v = yield req('string', `${label}: ACI number (1-255) or #rrggbb <${cur}>`, { default: cur });
      const s = String(v || '').trim();
      if (/^\d+$/.test(s) && +s >= 1 && +s <= 255) return hexOfAci(+s);
      if (/^#?[0-9a-f]{6}$/i.test(s)) return '#' + s.replace('#', '').toLowerCase();
      return cur;
    };
    for (;;) {
      api.preview = (c) => {
        const out = groups.length ? [mk()] : [];
        const hr = hoverFind(c);
        if (hr && hr.loops) out.push({ ...mk(hr.loops), _dash: [4, 3], _color: '#6ec6ff' });
        return out;
      };
      const r = yield req('point', `Pick internal point or [Select/Type/Colors/Angle/Undo] (${S.gradType}, ${S.gradC1} → ${S.gradC2}, ${S.gradAngle}°)`, { options: ['Select', 'Type', 'Colors', 'Angle', 'Undo'], noSnap: true });
      if (r == null) break;
      const o = opt(r);
      if (o === 'Undo') { groups.pop(); continue; }
      if (o === 'Type') { const k = yield req('keyword', 'Gradient type [Linear/Radial]', { options: ['Linear', 'Radial'] }); if (opt(k)) S.gradType = opt(k).toLowerCase(); continue; }
      if (o === 'Colors') { S.gradC1 = yield* colorIn('Color 1', S.gradC1); S.gradC2 = yield* colorIn('Color 2', S.gradC2); continue; }
      if (o === 'Angle') { const a = yield req('number', `Gradient angle <${S.gradAngle}>`, { default: S.gradAngle }); if (typeof a === 'number') S.gradAngle = a; continue; }
      if (o === 'Select') {
        const ids = yield req('select', 'Select closed objects');
        const loops = (ids || []).map((id) => Ent.closedPolygon(api.get(id))).filter(Boolean);
        if (loops.length) groups.push(loops); else api.log('No closed objects selected.');
        continue;
      }
      if (!isPt(r)) continue;
      const res = Commands.findBoundary(api, r);
      if (!res || res.error) { api.log((res && res.error) || 'Valid boundary not found. Make sure the area is closed and on screen.'); continue; }
      groups.push(res.loops);
    }
    api.preview = null;
    if (groups.length) { const h = api.add(mk()); api.reorder([h.id], 'back'); api.log('Gradient fill created.'); }
  }

  /* ---------------- REGION + region booleans ---------------- */
  const area = (l) => Math.abs(G.polyArea(l));
  const regionArea = (e) => e.loops.reduce((s, l, i) => s + (i ? -area(l) : area(l)), 0);
  function* REGION(api) {
    const ids = yield* sel(api, 'Select closed objects'); if (!ids) return;
    let n = 0, skipped = 0;
    for (const id of ids) {
      const e = api.get(id), l = e.type === 'region' ? null : Ent.closedPolygon(e);
      if (!l || l.length < 3) { skipped++; continue; }
      const loop = G.polyArea(l) < 0 ? l.slice().reverse() : l;
      api.add({ type: 'region', loops: [loop], layer: e.layer, color: e.color });
      api.remove(id); n++;
    }
    api.log(`${n} loop(s) extracted. ${n} region(s) created.${skipped ? ` ${skipped} object(s) were not closed.` : ''}`);
  }
  const regLoops = (e) => (e.type === 'region' ? e.loops : null);
  function* regionBool(api, op, ia, ib) {
    if (!Kernel.ok()) yield* waitFor(Kernel.load());
    if (!Kernel.ok()) { api.log('The geometry kernel is not available.'); return; }
    const ea = ia.map((id) => api.get(id)), eb = ib.map((id) => api.get(id));
    let res;
    try { res = Kernel.regionBoolean(op, ea.map(regLoops), eb.map(regLoops)); } catch (e) { api.log(`Region ${op} failed: ${e.message || e}`, 'err'); return; }
    [...ia, ...ib].forEach((id) => api.remove(id));
    const props = { layer: ea[0].layer, color: ea[0].color };
    if (!res.length) { api.log('The result is empty.'); return; }
    if (res.length === 1) api.add({ type: 'region', loops: res[0].loops, ...props });
    else res.forEach((r) => api.add({ type: 'region', loops: r.loops, ...props }));   // disjoint pieces stay separate regions
    api.log(`Region ${op}: ${res.length} region(s), area ${f(res.reduce((s, r) => s + regionArea(r), 0))}.`);
  }
  function wrapBoolean(name, op) {
    const orig = Commands.defs[name] && Commands.defs[name][0];
    if (!orig) return;
    Commands.defs[name][0] = function* (api) {
      if (op === 'subtract') {
        const a = yield* sel(api, 'Select solids and regions to subtract from'); if (!a) return;
        const ra = a.filter((id) => api.get(id).type === 'region');
        if (!ra.length) { api.setSelection(a); return yield* orig(api); }
        if (ra.length !== a.length) { api.log('Cannot mix solids and regions in the same SUBTRACT. Select only solids or only regions.'); return; }
        W().selection.clear();
        const b = yield* sel(api, 'Select solids and regions to subtract'); if (!b) return;
        const rb = b.filter((id) => api.get(id).type === 'region' && !ra.includes(id));
        if (!rb.length) { api.log('No regions to subtract.'); return; }
        return yield* regionBool(api, 'subtract', ra, rb);
      }
      const ids = yield* sel(api, `Select solids and regions to ${op}`); if (!ids) return;
      const rs = ids.filter((id) => api.get(id).type === 'region');
      if (!rs.length) { api.setSelection(ids); return yield* orig(api); }
      if (rs.length !== ids.length) { api.log(`Cannot mix solids and regions in the same ${op.toUpperCase()}. Select only solids or only regions.`); return; }
      if (rs.length < 2) { api.log('Select at least two regions.'); return; }
      return yield* regionBool(api, op, rs.slice(0, 1), rs.slice(1));
    };
  }

  /* ---------------- MLINE ---------------- */
  function mitred(pts, d, closed) {
    const n = pts.length, out = [];
    const nrm = (i) => G.perp(G.norm(G.sub(pts[(i + 1) % n], pts[i])));
    for (let i = 0; i < n; i++) {
      const hasPrev = closed || i > 0, hasNext = closed || i < n - 1;
      if (!hasPrev) { out.push(G.add(pts[0], G.mul(nrm(0), d))); continue; }
      if (!hasNext) { out.push(G.add(pts[n - 1], G.mul(nrm(n - 2), d))); continue; }
      const ip = (i - 1 + n) % n, n1 = nrm(ip), n2 = nrm(i);
      const a1 = G.add(pts[ip], G.mul(n1, d)), b1 = G.add(pts[i], G.mul(n1, d));
      const a2 = G.add(pts[i], G.mul(n2, d)), b2 = G.add(pts[(i + 1) % n], G.mul(n2, d));
      const X = Math.abs(G.cross(n1, n2)) > 1e-9 ? G.llInt(a1, b1, a2, b2) : null;
      out.push(X ? X.p : a2);
    }
    return out;
  }
  function mlineEnts(pts, just, scale, closed) {
    const offs = just === 'zero' ? [scale / 2, -scale / 2] : just === 'bottom' ? [scale, 0] : [0, -scale];
    const out = offs.map((d) => ({ type: 'pline', pts: mitred(pts, d, closed), closed: !!closed }));
    if (!closed && pts.length > 1) {   // end caps: STANDARD style draws none, but closing lines keep the outline readable
      if (api_S().mlCaps !== false) { const [a, b] = out; out.push({ type: 'line', x1: a.pts[0].x, y1: a.pts[0].y, x2: b.pts[0].x, y2: b.pts[0].y }); const m = a.pts.length - 1; out.push({ type: 'line', x1: a.pts[m].x, y1: a.pts[m].y, x2: b.pts[m].x, y2: b.pts[m].y }); }
    }
    return out;
  }
  const api_S = () => W().S;
  function* MLINE(api) {
    const S = api.S;
    S.mlJust = S.mlJust || 'top'; if (!(S.mlScale > 0)) S.mlScale = 20;
    let first;
    for (;;) {
      api.log(`Current settings: Justification = ${S.mlJust[0].toUpperCase() + S.mlJust.slice(1)}, Scale = ${f(S.mlScale)}, Style = STANDARD`, 'muted');
      first = yield req('point', 'Specify start point or [Justification/Scale/STyle]', { options: ['Justification', 'Scale', 'STyle'] });
      if (opt(first) === 'Justification') { const k = yield req('keyword', 'Enter justification type [Top/Zero/Bottom]', { options: ['Top', 'Zero', 'Bottom'] }); if (opt(k)) S.mlJust = opt(k).toLowerCase(); continue; }
      if (opt(first) === 'Scale') { const v = yield req('distance', `Enter mline scale <${f(S.mlScale)}>`, { default: S.mlScale }); if (typeof v === 'number' && v > 0) S.mlScale = v; continue; }
      if (opt(first) === 'STyle') { api.log('Only the STANDARD style (two lines) is available. Change the width with Scale.'); continue; }
      break;
    }
    if (!isPt(first)) return;
    const pts = [first];
    let closed = false;
    for (;;) {
      api.preview = (c) => mlineEnts([...pts, c], S.mlJust, S.mlScale, false);
      const q = yield req('point', 'Specify next point or [' + (pts.length > 2 ? 'Close/' : '') + 'Undo]', { base: pts[pts.length - 1], options: pts.length > 2 ? ['Close', 'Undo'] : ['Undo'] });
      if (opt(q) === 'Undo') { if (pts.length > 1) pts.pop(); continue; }
      if (opt(q) === 'Close') { closed = true; break; }
      if (!isPt(q)) break;
      if (G.dist(q, pts[pts.length - 1]) > 1e-9) pts.push(q);
    }
    api.preview = null;
    if (pts.length < 2) return;
    const made = mlineEnts(pts, S.mlJust, S.mlScale, closed).map((e) => api.add(e));
    const gname = `*MLINE${Object.keys(api.groups()).filter((g) => g.startsWith('*MLINE')).length + 1}`;
    api.setGroup(gname, made.map((e) => e.id));
    api.log(`Multiline created (${pts.length - (closed ? 0 : 1) + (closed ? 1 : 0)} segment(s), group ${gname}).`);
  }

  /* ---------------- UCS ----------------
     doc.ucs = { ox, oy, ang }  origin and rotation in the XY plane (the classic 2D user coordinate system), or
     doc.ucs = { ox:0, oy:0, ang:0, pl:{ o, x, y } }  a tilted one: a plane in space that the drawing commands draw on
     (like a sketch plane, see FeatureMgr.activePlane). */
  const v3 = { add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], mul: (a, k) => [a[0] * k, a[1] * k, a[2] * k],
    dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
    len: (a) => Math.hypot(a[0], a[1], a[2]), norm: (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; } };
  const arr3 = (p) => [p.x, p.y, p.z || 0], obj3 = (a) => ({ x: a[0], y: a[1], z: a[2] });
  function ucsFrame(u) {   // { o, x, y } as arrays
    if (u && u.pl) return { o: arr3(u.pl.o), x: arr3(u.pl.x), y: arr3(u.pl.y) };
    const a = u ? u.ang || 0 : 0;
    return { o: [u ? u.ox : 0, u ? u.oy : 0, 0], x: [Math.cos(a), Math.sin(a), 0], y: [-Math.sin(a), Math.cos(a), 0] };
  }
  function frameToUcs(fr) {   // back to the stored form: the plain 2D form when the plane is the XY plane facing up
    const z = v3.cross(fr.x, fr.y);
    if (z[2] > 1 - 1e-9 && Math.abs(fr.o[2]) < 1e-9) return { ox: fr.o[0], oy: fr.o[1], ang: Math.atan2(fr.x[1], fr.x[0]) };
    return { ox: 0, oy: 0, ang: 0, pl: { o: obj3(fr.o), x: obj3(fr.x), y: obj3(fr.y) } };
  }
  function* UCS(api, preset) {
    const d = W().doc, cur = d.ucs;
    const push = () => { d.ucsPrev = [...(d.ucsPrev || []), cur || null].slice(-10); };
    if (preset === 'WORLD') { push(); d.ucs = null; api.markDirty(); api.log('UCS is World.'); return; }
    const isIdent = (u) => u && !u.pl && Math.abs(u.ox) < 1e-12 && Math.abs(u.oy) < 1e-12 && Math.abs(u.ang) < 1e-12;
    const set = (u) => { push(); d.ucs = u && !isIdent(u) ? u : null; api.markDirty(); };
    const setFrame = (fr) => set(frameToUcs(fr));
    const faceOn = () => {   // a tilted UCS is drawn on from a view that looks straight at it
      const u = d.ucs; if (!u || !u.pl || !window.View3D) return;
      const z = v3.norm(v3.cross(arr3(u.pl.x), arr3(u.pl.y)));
      View3D.setDir(z);
    };
    const r = preset && preset !== 'WORLD' ? { option: preset[0] + preset.slice(1).toLowerCase() } : yield req('point', 'Specify origin of UCS or [Face/Named/OBject/Previous/View/World/X/Y/Z/ZAxis] <World>', { options: ['Face', 'Named', 'Object', 'Previous', 'World', 'X', 'Y', 'Z', 'ZAxis', 'View'], default: { option: 'World' }, noOrtho: true });
    if (r == null) return;
    const now = cur || { ox: 0, oy: 0, ang: 0 };
    const fr0 = ucsFrame(cur);
    const describe = () => {
      const u = d.ucs;
      if (!u) api.log('UCS is World.');
      else if (u.pl) { const z = v3.norm(v3.cross(arr3(u.pl.x), arr3(u.pl.y))); api.log(`UCS: origin ${f(u.pl.o.x)}, ${f(u.pl.o.y)}, ${f(u.pl.o.z || 0)}; Z axis ${f(z[0])}, ${f(z[1])}, ${f(z[2])}. Drawing commands now draw on this plane.`); }
      else api.log(`UCS: origin ${f(u.ox)}, ${f(u.oy)}; X axis at ${f(G.deg(u.ang))}°.`);
    };
    const rot = (fr, axis, a) => {   // turn the frame about one of its own axes
      const c = Math.cos(a), s = Math.sin(a), z = v3.cross(fr.x, fr.y);
      if (axis === 'X') return { o: fr.o, x: fr.x, y: v3.add(v3.mul(fr.y, c), v3.mul(z, s)) };
      if (axis === 'Y') return { o: fr.o, x: v3.add(v3.mul(fr.x, c), v3.mul(z, -s)), y: fr.y };
      return { o: fr.o, x: v3.add(v3.mul(fr.x, c), v3.mul(fr.y, s)), y: v3.add(v3.mul(fr.x, -s), v3.mul(fr.y, c)) };
    };
    const fromZ = (o, z, xHint) => {
      z = v3.norm(z);
      let x = v3.sub(xHint, v3.mul(z, v3.dot(xHint, z)));
      if (v3.len(x) < 1e-9) { const alt = Math.abs(z[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]; x = v3.sub(alt, v3.mul(z, v3.dot(alt, z))); }
      x = v3.norm(x);
      return { o, x, y: v3.cross(z, x) };
    };
    switch (opt(r)) {
      case 'World': set(null); break;
      case 'View': {
        if (window.View3D && View3D.active && View3D.active()) {
          const st = View3D.state, z = st.dir, up = st.up, x = v3.norm(v3.cross(up, z));
          setFrame({ o: fr0.o, x, y: v3.cross(z, x) });
        } else set({ ...now, ang: 0 });
        break;
      }
      case 'Previous': { const st = d.ucsPrev || []; if (!st.length) { api.log('No previous UCS.'); return; } d.ucs = st.pop(); d.ucsPrev = st; api.markDirty(); break; }
      case 'X': case 'Y': case 'Z': {
        const a = yield req('number', `Specify rotation angle about ${opt(r)} axis <90>`, { default: 90 });
        if (typeof a !== 'number') return;
        setFrame(rot(fr0, opt(r), G.rad(a))); break;
      }
      case 'ZAxis': {
        const o = yield req('point', 'Specify new origin point <0,0,0>', { default: { x: 0, y: 0, z: 0 } }); if (!isPt(o)) return;
        const zp = yield req('point', 'Specify point on positive portion of Z-axis', { base: o }); if (!isPt(zp)) return;
        const z = v3.sub(arr3(zp), arr3(o)); if (v3.len(z) < 1e-9) return;
        setFrame(fromZ(arr3(o), z, fr0.x)); break;
      }
      case 'Face': {
        if (!window.Kernel || !Kernel.ok || !Kernel.ok()) { api.log('Face needs an exact 3D solid and the 3D kernel; make or open a solid in a 3D view first.'); return; }
        const p = yield req('point', 'Select a point on the face of a solid', { noSnap: true }); if (!isPt(p)) return;
        const st = window.View3D && View3D.active && View3D.active() ? View3D.state : null, hint = st ? st.dir : null;
        let hit = null;
        for (const e of api.allEntities()) {
          if (e.type !== 'solid' || e.surface || e.isMesh || !Kernel.hasBrep(e)) continue;
          let shape; try { shape = Kernel.shapeOf(e); } catch (x) { continue; }
          let fc = null; try { fc = Kernel.planarFaceAt(shape, [p.x, p.y, p.z || 0], hint); } catch (x) { fc = null; }
          if (fc) { hit = fc; break; }
        }
        if (!hit) { api.log('No flat face of an exact solid at that point.'); return; }
        const n = v3.norm(hit.n), pt = arr3(p), o = v3.sub(pt, v3.mul(n, v3.dot(v3.sub(pt, hit.c), n)));
        setFrame(fromZ(o, n, [1, 0, 0])); break;
      }
      case 'Object': {
        const pick = yield req('entity', 'Select object to align UCS'); if (!pick || !pick.id) return;
        const e = api.get(pick.id);
        if (e && window.Ent && Ent.hasPlane && Ent.hasPlane(e)) { setFrame({ o: arr3(e.plane.o), x: arr3(e.plane.x), y: arr3(e.plane.y) }); break; }
        let o, a = 0;
        if (e.type === 'line') { o = P(e.x1, e.y1); a = Math.atan2(e.y2 - e.y1, e.x2 - e.x1); }
        else if (e.type === 'pline') { o = e.pts[0]; a = G.angle(e.pts[0], e.pts[1]); }
        else if (e.type === 'circle' || e.type === 'arc') { o = P(e.cx, e.cy); a = e.type === 'arc' ? e.a1 : 0; }
        else if (e.type === 'xline' || e.type === 'ray') { o = P(e.x, e.y); a = Math.atan2(e.dy, e.dx); }
        else if (e.x != null) { o = P(e.x, e.y); a = e.rot || 0; }
        else { api.log('This object cannot define a UCS.'); return; }
        set({ ox: o.x, oy: o.y, ang: G.normAng(a) }); break;
      }
      case 'Named': {
        const k = yield req('keyword', 'Enter an option [Restore/Save/Delete/?]', { options: ['Restore', 'Save', 'Delete', '?'] });
        d.ucsNamed = d.ucsNamed || {};
        if (opt(k) === '?') { const n = Object.keys(d.ucsNamed); api.log(n.length ? `Named UCSs: ${n.join(', ')}` : 'No named UCSs.'); return; }
        if (!opt(k)) return;
        const nm = String((yield req('string', `Enter name of UCS to ${opt(k).toLowerCase()}`)) || '').trim(); if (!nm) return;
        if (opt(k) === 'Save') { d.ucsNamed = { ...d.ucsNamed, [nm]: cur ? JSON.parse(JSON.stringify(cur)) : null }; api.markDirty(); api.log(`UCS "${nm}" saved.`); return; }
        const key = Object.keys(d.ucsNamed).find((n) => n.toUpperCase() === nm.toUpperCase());
        if (!key) { api.log(`UCS "${nm}" not found.`); return; }
        if (opt(k) === 'Delete') { const c = { ...d.ucsNamed }; delete c[key]; d.ucsNamed = c; api.markDirty(); api.log(`UCS "${key}" deleted.`); return; }
        set(d.ucsNamed[key] ? JSON.parse(JSON.stringify(d.ucsNamed[key])) : null); break;
      }
      default: {
        if (!isPt(r)) return;
        // 3-point UCS: origin, a point on the positive X axis, a point on the positive-Y side of the XY plane
        const x = yield req('point', 'Specify point on X-axis or <Accept>', { base: r });
        if (!isPt(x) || G.dist(x, r) < 1e-9) { set({ ox: r.x, oy: r.y, ang: now.ang || 0 }); break; }
        const o = arr3(r), xa = v3.norm(v3.sub(arr3(x), o));
        const yp = yield req('point', 'Specify point on the XY plane or <Accept>', { base: r });
        if (!isPt(yp)) { if (!(x.z || r.z)) set({ ox: r.x, oy: r.y, ang: G.angle(r, x) }); else setFrame(fromZ(o, v3.cross(xa, fr0.y), xa)); break; }
        const w = v3.sub(arr3(yp), o), ya = v3.sub(w, v3.mul(xa, v3.dot(w, xa)));
        if (v3.len(ya) < 1e-9) { api.log('The three points lie on one line.'); return; }
        setFrame({ o, x: xa, y: v3.norm(ya) });
      }
    }
    faceOn();
    describe();
  }

  /* ---------------- SECTIONPLANE ---------------- */
  let secCount = 0;
  function* SECTIONPLANE(api) {
    const solids = api.visibleEntities().filter((e) => window.Solid3D && Solid3D.isSolid ? Solid3D.isSolid(e) : (e.type === 'solid' && !e.surface && !e.isMesh));
    if (!solids.length) { api.log('There are no 3D solids to section.'); return; }
    const r = yield req('point', 'Specify first point of section line or [Top/Front/Right]', { options: ['Top', 'Front', 'Right'] });
    if (r == null) return;
    let p, n, xd, line = null;
    if (opt(r) === 'Top') { const z = yield req('number', 'Specify Z level of the section plane <0>', { default: 0 }); if (typeof z !== 'number') return; p = [0, 0, z]; n = [0, 0, 1]; xd = [1, 0, 0]; }
    else if (opt(r) === 'Front') { const y = yield req('number', 'Specify Y position of the section plane <0>', { default: 0 }); if (typeof y !== 'number') return; p = [0, y, 0]; n = [0, -1, 0]; xd = [1, 0, 0]; }
    else if (opt(r) === 'Right') { const x = yield req('number', 'Specify X position of the section plane <0>', { default: 0 }); if (typeof x !== 'number') return; p = [x, 0, 0]; n = [1, 0, 0]; xd = [0, 1, 0]; }
    else if (isPt(r)) {
      api.preview = (c) => [{ type: 'line', x1: r.x, y1: r.y, x2: c.x, y2: c.y }];
      const q = yield req('point', 'Specify through point', { base: r }); if (!isPt(q) || G.dist(q, r) < 1e-9) return;
      const rz = typeof r.z === 'number' ? r.z : 0;
      const qz = typeof q.z === 'number' ? q.z : rz;
      const u = G.norm(G.sub(q, r));
      const wp = window.View3D && View3D.active && View3D.active() ? View3D.workingPlane() : { o: { x: 0, y: 0, z: rz }, x: { x: 1, y: 0, z: 0 }, y: { x: 0, y: 1, z: 0 } };
      const up = (Ent.planeNormal3 && Ent.planeNormal3(wp)) || { x: 0, y: 0, z: 1 };
      const du = { x: q.x - r.x, y: q.y - r.y, z: qz - rz };
      const nl = Math.hypot(du.x, du.y, du.z) || 1;
      p = [r.x, r.y, rz]; n = [up.y * du.z - up.z * du.y, up.z * du.x - up.x * du.z, up.x * du.y - up.y * du.x]; xd = [du.x / nl, du.y / nl, du.z / nl];
      const nn = Math.hypot(n[0], n[1], n[2]) || 1; n = [n[0] / nn, n[1] / nn, n[2] / nn];
      if (Math.abs(up.z) < 0.999 || Math.abs(rz) > 1e-6 || Math.abs(qz - rz) > 1e-6) {
        const aL = Ent.planeFrom3D ? Ent.planeFrom3D(wp, r) : P(r.x, r.y);
        const bL = Ent.planeFrom3D ? Ent.planeFrom3D(wp, { x: q.x, y: q.y, z: qz }) : P(q.x, q.y);
        line = { type: 'line', x1: aL.x, y1: aL.y, x2: bL.x, y2: bL.y, plane: wp };
      } else line = { type: 'line', x1: r.x, y1: r.y, x2: q.x, y2: q.y };
    } else return;
    api.preview = null;
    if (!Kernel.ok()) yield* waitFor(Kernel.load());
    const loops = [];
    let skipped = 0;
    for (const s of solids) {
      const sh = Kernel.shapeOf(s);
      if (!sh) { skipped++; continue; }
      try { for (const face of Kernel.sectionLoops(sh, p, n, xd)) loops.push(face); } catch (e) { skipped++; }
    }
    if (!loops.length) { api.log(`The plane does not cut any solid.${skipped ? ` ${skipped} solid(s) are not exact and were skipped.` : ''}`); return; }
    if (line) api.add({ ...line, layer: ensureLayer(api, 'SECTION', 1) });
    const ents = [];
    for (const face of loops) {
      for (const l of face) ents.push({ type: 'pline', closed: true, pts: l });
      ents.push({ type: 'hatch', pattern: 'ANSI31', scale: 1, angle: 0, loops: face });
    }
    const all = ents.flatMap((e) => (e.type === 'pline' ? e.pts : []));
    const bx = all.reduce((m, q) => Math.min(m, q.x), Infinity), by = all.reduce((m, q) => Math.min(m, q.y), Infinity);
    let name; do { name = `SECTION-${++secCount}`; } while (api.blocks()[name]);
    api.defineBlock(name, { base: P(bx, by), ents });
    api.preview = (c) => [{ type: 'insert', name, x: c.x, y: c.y, sx: 1, sy: 1, rot: 0 }];
    const at = yield req('point', 'Specify insertion point for the 2D section');
    api.preview = null;
    if (!isPt(at)) { api.log(`Section saved as block "${name}" (use INSERT to place it).`); return; }
    api.add({ type: 'insert', name, x: at.x, y: at.y, sx: 1, sy: 1, rot: 0 });
    api.log(`2D section created: ${loops.length} cut face(s), block "${name}".${skipped ? ` ${skipped} solid(s) skipped.` : ''}`);
  }

  /* ---------------- PDFIMPORT ---------------- */
  let pdfLib = null;
  async function pdfjs() {
    if (pdfLib) return pdfLib;
    const base = new URL('vendor/pdfjs/', document.baseURI).href;
    pdfLib = await import(base + 'pdf.min.mjs');
    pdfLib.GlobalWorkerOptions.workerSrc = base + 'pdf.worker.min.mjs';
    return pdfLib;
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
  const mul6 = (m, n) => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
  const ap6 = (m, x, y) => P(m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]);
  const toHex = (a) => (typeof a[0] === 'string' ? a[0] : '#' + Array.from(a).slice(0, 3).map((v) => Math.round(v).toString(16).padStart(2, '0')).join(''));
  /* vector geometry and text of one PDF page as Cadora entities (units: mm, y up, origin at the page's lower left) */
  async function pdfPageEnts(page, lib, k, opts = {}) {
    const O = lib.OPS, ops = await page.getOperatorList();
    const out = [];
    let ctm = [1, 0, 0, 1, 0, 0], stroke = '#000000', fill = '#000000';
    const stack = [];
    let path = [];   // subpaths: { pts, closed }
    const cur = () => path[path.length - 1];
    const X = (x, y) => { const q = ap6(ctm, x, y); return P(q.x * k, q.y * k); };
    const bez = (a, b, c, d) => { const o = []; for (let i = 1; i <= 12; i++) { const t = i / 12, u = 1 - t; o.push(P(u * u * u * a.x + 3 * u * u * t * b.x + 3 * u * t * t * c.x + t * t * t * d.x, u * u * u * a.y + 3 * u * u * t * b.y + 3 * u * t * t * c.y + t * t * t * d.y)); } return o; };
    const build = (sub, coords) => {
      let j = 0;
      for (const op of sub) {
        const c = cur(), last = c && c.pts[c.pts.length - 1];
        if (op === O.moveTo) { path.push({ pts: [X(coords[j], coords[j + 1])], closed: false }); j += 2; }
        else if (op === O.lineTo) { const q = X(coords[j], coords[j + 1]); j += 2; if (c) c.pts.push(q); else path.push({ pts: [q], closed: false }); }
        else if (op === O.curveTo) { const b = X(coords[j], coords[j + 1]), cc = X(coords[j + 2], coords[j + 3]), d = X(coords[j + 4], coords[j + 5]); j += 6; if (c) c.pts.push(...bez(last, b, cc, d)); }
        else if (op === O.curveTo2) { const cc = X(coords[j], coords[j + 1]), d = X(coords[j + 2], coords[j + 3]); j += 4; if (c) c.pts.push(...bez(last, last, cc, d)); }
        else if (op === O.curveTo3) { const b = X(coords[j], coords[j + 1]), d = X(coords[j + 2], coords[j + 3]); j += 4; if (c) c.pts.push(...bez(last, b, d, d)); }
        else if (op === O.closePath) { if (c) c.closed = true; }
        else if (op === O.rectangle) { const x = coords[j], y = coords[j + 1], w = coords[j + 2], h = coords[j + 3]; j += 4; path.push({ pts: [X(x, y), X(x + w, y), X(x + w, y + h), X(x, y + h)], closed: true }); }
      }
    };
    const clean = (pts) => pts.filter((q, i) => i === 0 || G.dist(q, pts[i - 1]) > 1e-6);
    const emitStroke = () => {
      const color = nearestAci(stroke);
      for (const sp of path) {
        let pts = clean(sp.pts);
        if (sp.closed && pts.length > 2 && G.dist(pts[0], pts[pts.length - 1]) < 1e-6) pts = pts.slice(0, -1);
        if (pts.length < 2) continue;
        if (pts.length === 2 && !sp.closed) out.push({ type: 'line', x1: pts[0].x, y1: pts[0].y, x2: pts[1].x, y2: pts[1].y, color });
        else out.push({ type: 'pline', pts, closed: sp.closed && pts.length > 2, color });
      }
    };
    const emitFill = () => {
      if (opts.fills === false) return;
      const loops = path.map((sp) => clean(sp.pts)).filter((l) => l.length >= 3);
      if (loops.length) out.push({ type: 'hatch', pattern: 'SOLID', loops, color: nearestAci(fill) });
    };
    for (let i = 0; i < ops.fnArray.length; i++) {
      const fn = ops.fnArray[i], a = ops.argsArray[i];
      switch (fn) {
        case O.save: stack.push({ ctm, stroke, fill }); break;
        case O.restore: if (stack.length) ({ ctm, stroke, fill } = stack.pop()); break;
        case O.transform: ctm = mul6(ctm, a); break;
        case O.setStrokeRGBColor: stroke = toHex(a); break;
        case O.setFillRGBColor: fill = toHex(a); break;
        case O.setStrokeGray: stroke = toHex([a[0] * 255, a[0] * 255, a[0] * 255]); break;
        case O.setFillGray: fill = toHex([a[0] * 255, a[0] * 255, a[0] * 255]); break;
        case O.constructPath: build(a[0], a[1]); break;
        case O.stroke: emitStroke(); path = []; break;
        case O.closeStroke: if (cur()) cur().closed = true; emitStroke(); path = []; break;
        case O.fill: case O.eoFill: emitFill(); path = []; break;
        case O.fillStroke: case O.eoFillStroke: emitFill(); emitStroke(); path = []; break;
        case O.closeFillStroke: case O.closeEOFillStroke: path.forEach((sp) => { sp.closed = true; }); emitFill(); emitStroke(); path = []; break;
        case O.endPath: path = []; break;
        default: break;
      }
    }
    if (opts.text !== false) {
      const tc = await page.getTextContent();
      for (const it of tc.items) {
        if (!it.str || !it.str.trim()) continue;
        const t = it.transform, h = Math.hypot(t[2], t[3]) * k, q = P(t[4] * k, t[5] * k);
        out.push({ type: 'text', x: q.x, y: q.y, h: h || 2.5, rot: Math.atan2(t[1], t[0]), text: it.str, color: 7 });
      }
    }
    return out;
  }
  async function readPDF(bytes) {
    const lib = await pdfjs();
    return lib.getDocument({ data: bytes, isEvalSupported: false, useSystemFonts: true }).promise;
  }
  let pendingPdf = null;
  function importPDF(bytes, name) { pendingPdf = { bytes, name }; W().startCommand('PDFIMPORT'); }
  function* PDFIMPORT(api) {
    let bytes = pendingPdf && pendingPdf.bytes, name = pendingPdf && pendingPdf.name;
    pendingPdf = null;
    if (!bytes) {
      const fl = yield* waitFor(pickFile('.pdf,application/pdf'));
      if (!fl) return;
      bytes = new Uint8Array(yield* waitFor(fl.arrayBuffer())); name = fl.name;
    }
    api.log(`Reading ${name || 'PDF'}…`, 'muted');
    let pdf;
    try { pdf = yield* waitFor(readPDF(bytes)); } catch (e) { api.log(`This PDF cannot be read: ${e.message || e}`, 'err'); return; }
    let pageNo = 1;
    if (pdf.numPages > 1) {
      const v = yield req('number', `Enter page number (1-${pdf.numPages}) <1>`, { default: 1 });
      if (typeof v !== 'number') return;
      pageNo = Math.min(pdf.numPages, Math.max(1, Math.round(v)));
    }
    const at = yield req('point', 'Specify insertion point <0,0>', { default: P(0, 0) });
    const ins = isPt(at) ? at : P(0, 0);
    const sc = yield req('number', 'Specify scale factor (1 = real PDF size in mm) <1>', { default: 1 });
    const scale = typeof sc === 'number' && sc > 0 ? sc : 1;
    let ents;
    try { const page = yield* waitFor(pdf.getPage(pageNo)); ents = yield* waitFor(pdfPageEnts(page, pdfLib, 25.4 / 72 * scale)); } catch (e) { api.log(`PDF import failed: ${e.message || e}`, 'err'); return; }
    if (!ents.length) { api.log('No vector geometry found on this page (it may be a scanned image).'); return; }
    const layer = ensureLayer(api, 'PDF_Geometry', 7);
    const m = G.mTranslate(ins.x, ins.y);
    const ids = ents.map((e) => api.add({ ...Ent.transform(e, m), layer }).id);
    api.setSelection([]);
    const c = ents.reduce((o, e) => { o[e.type] = (o[e.type] || 0) + 1; return o; }, {});
    api.log(`PDF page ${pageNo} imported: ${ids.length} objects (${Object.entries(c).map(([k, v]) => `${v} ${k}`).join(', ')}) on layer PDF_Geometry.`);
    W().zoomExtents && W().zoomExtents();
  }

  /* ---------------- dynamic blocks ---------------- */
  function* BPARAMETER(api) {
    const be = W().blockEditInfo && W().blockEditInfo();
    if (!be) { api.log('BPARAMETER works in the Block Editor. Open a block with BEDIT first.'); return; }
    be.dyn = be.dyn || { params: [] };
    const used = new Set(be.dyn.params.map((p) => p.name));
    const nextName = (b) => { let i = 1; while (used.has(b + i)) i++; return b + i; };
    const k = yield req('keyword', 'Enter parameter type [Linear/Flip/Visibility/List/Delete]', { options: ['Linear', 'Flip', 'Visibility', 'List', 'Delete'] });
    const t = opt(k); if (!t) return;
    if (t === 'List') { api.log(be.dyn.params.length ? be.dyn.params.map((p) => `${p.name} (${p.type}${p.type === 'visibility' ? ': ' + Object.keys(p.states).join(', ') : ''})`).join('; ') : 'No parameters.'); return; }
    if (t === 'Delete') {
      if (!be.dyn.params.length) { api.log('No parameters.'); return; }
      const d = yield req('keyword', 'Parameter to delete', { options: be.dyn.params.map((p) => p.name) });
      if (opt(d)) { be.dyn.params = be.dyn.params.filter((p) => p.name !== opt(d)); api.markDirty(); api.log(`Parameter ${opt(d)} deleted. BSAVE to update the block.`); }
      return;
    }
    const nm0 = nextName(t === 'Linear' ? 'Distance' : t === 'Flip' ? 'Flip state' : 'Visibility');
    const nr = yield req('string', `Enter parameter name <${nm0}>`, { default: nm0 });
    const name = String(nr || nm0).trim() || nm0;
    if (used.has(name)) { api.log(`A parameter named ${name} already exists.`); return; }
    if (t === 'Linear') {
      const a = yield req('point', 'Specify start point (fixed end)'); if (!isPt(a)) return;
      const b = yield req('point', 'Specify end point (grip end)', { base: a }); if (!isPt(b) || G.dist(a, b) < 1e-9) return;
      api.log('Stretch action: frame the part of the geometry that moves with the grip.');
      const c1 = yield req('point', 'Specify first corner of stretch frame'); if (!isPt(c1)) return;
      api.preview = (c) => [{ type: 'pline', closed: true, pts: [c1, P(c.x, c1.y), c, P(c1.x, c.y)] }];
      const c2 = yield req('point', 'Specify opposite corner', { base: c1, noOrtho: true }); api.preview = null; if (!isPt(c2)) return;
      const rect = { x1: Math.min(c1.x, c2.x), y1: Math.min(c1.y, c2.y), x2: Math.max(c1.x, c2.x), y2: Math.max(c1.y, c2.y) };
      const ids = yield req('select', 'Select objects for the stretch action <all crossing the frame>');
      be.dyn.params.push({ type: 'linear', name, base: a, end: b, rect, sel: ids && ids.length ? ids : null });
      api.log(`Linear parameter ${name} = ${f(G.dist(a, b))} with a stretch action.`);
    } else if (t === 'Flip') {
      const a = yield req('point', 'Specify base point of reflection line'); if (!isPt(a)) return;
      const b = yield req('point', 'Specify end point of reflection line', { base: a }); if (!isPt(b) || G.dist(a, b) < 1e-9) return;
      const ids = yield req('select', 'Select objects to flip <all>');
      be.dyn.params.push({ type: 'flip', name, a, b, sel: ids && ids.length ? ids : null });
      api.log(`Flip parameter ${name} added.`);
    } else {
      const states = {}, order = [];
      for (;;) {
        const s = yield req('string', order.length ? 'Enter next visibility state name or <done>' : 'Enter first visibility state name <VisibilityState0>', { default: order.length ? '' : 'VisibilityState0' });
        const sn = String(s || '').trim(); if (!sn) break;
        const ids = yield req('select', `Select objects visible in "${sn}"`);
        states[sn] = (ids || []).slice(); order.push(sn);
      }
      if (order.length < 2) { api.log('A visibility parameter needs at least two states.'); return; }
      be.dyn.params.push({ type: 'visibility', name, states, def: order[0] });
      api.log(`Visibility parameter ${name}: ${order.join(', ')}.`);
    }
    api.markDirty();
    api.log('BSAVE to update the block; references then show grips for the parameters (or use DYNPROPS).', 'muted');
  }
  function* DYNPROPS(api) {
    const pick = yield req('entity', 'Select a dynamic block reference'); if (!pick || !pick.id) return;
    const e = api.get(pick.id), def = e.type === 'insert' && api.blocks()[e.name];
    if (!def || !def.dyn || !(def.dyn.params || []).length) { api.log('That is not a dynamic block reference.'); return; }
    const v = { ...(e.dynv || {}) };
    for (;;) {
      const show = (p) => (p.type === 'linear' ? f(v[p.name] != null ? v[p.name] : G.dist(p.base, p.end)) : p.type === 'flip' ? (v[p.name] ? 'Flipped' : 'Not flipped') : (p.states[v[p.name]] ? v[p.name] : p.def));
      api.log(def.dyn.params.map((p) => `${p.name} = ${show(p)}`).join('; '), 'muted');
      const k = yield req('keyword', 'Enter property to change or <done>', { options: [...def.dyn.params.map((p) => p.name), 'Reset'] });
      const o = opt(k); if (!o) break;
      if (o === 'Reset') { for (const n of Object.keys(v)) delete v[n]; continue; }
      const p = def.dyn.params.find((q) => q.name === o);
      if (p.type === 'linear') { const d = yield req('distance', `Enter value for ${p.name} <${show(p)}>`, { default: +show(p) }); if (typeof d === 'number' && d >= 0) v[p.name] = d; }
      else if (p.type === 'flip') v[p.name] = !v[p.name];
      else { const s = yield req('keyword', `Enter visibility state [${Object.keys(p.states).join('/')}]`, { options: Object.keys(p.states) }); if (opt(s)) v[p.name] = opt(s); }
      api.replace(e.id, { ...api.get(e.id), dynv: { ...v } });
    }
  }

  /* ---------------- register ---------------- */
  Object.assign(Commands.defs, {
    XLINE: [XLINE, 'Creates a construction line of infinite length'],
    RAY: [RAY, 'Creates a line that starts at a point and continues to infinity'],
    WIPEOUT: [WIPEOUT, 'Creates a polygon that covers the objects beneath it with the background colour'],
    GRADIENT: [GRADIENT, 'Fills an enclosed area with a gradient fill'],
    REGION: [REGION, 'Converts closed objects into region objects'],
    MLINE: [MLINE, 'Creates multiple parallel lines'],
    UCS: [UCS, 'Sets the origin and orientation of the user coordinate system'],
    SECTIONPLANE: [SECTIONPLANE, 'Cuts the 3D solids with a plane and creates a hatched 2D section block'],
    PDFIMPORT: [PDFIMPORT, 'Imports the vector geometry and text of a PDF page'],
    BPARAMETER: [BPARAMETER, 'Adds a Linear (stretch), Flip or Visibility parameter to the block in the Block Editor'],
    DYNPROPS: [DYNPROPS, 'Changes the parameter values of a dynamic block reference'],
  });
  Object.assign(Commands.aliases, { XL: 'XLINE', ML: 'MLINE', REG: 'REGION', GD: 'GRADIENT', SECTION: 'SECTIONPLANE', PDFATTACH: 'PDFIMPORT', BPARAM: 'BPARAMETER', UCSMAN: 'UCS' });
  wrapBoolean('UNION', 'union'); wrapBoolean('SUBTRACT', 'subtract'); wrapBoolean('INTERSECT', 'intersect');
  window.CadoraPlus2 = { importPDF, pdfPageEnts, readPDF, pdfjs, mitred, nearestAci, regionArea };
})();
