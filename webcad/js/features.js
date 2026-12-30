// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Cadora — parametric 3D: feature history for exact solids.
 *
 * Every exact solid made by BOX, CYLINDER, CONE, SPHERE, TORUS, WEDGE, PYRAMID, EXTRUDE,
 * REVOLVE, UNION / SUBTRACT / INTERSECT and FILLETEDGE / CHAMFEREDGE carries its recipe
 * in e.feat: a tree of nodes such as
 *   { op: 'fillet', r: 2, edges: [sig…], base: { op: 'subtract', a: [{ op: 'box', … }], b: [{ op: 'cylinder', …, m }] } }
 * Child nodes keep the transform their solid had when it was combined (m). The recipe is in
 * the coordinates the solid was created in; the entity's own e.m (later MOVE / ROTATE) stays.
 *
 * FEATURES opens the history of a solid: change a size, switch a feature off, and the solid
 * is rebuilt (one undo step). Picked fillet / chamfer edges are found again on the rebuilt
 * shape by their position relative to the bounding box and their direction, so they follow
 * size changes. If a solid is edited by a command that does not record history, the recipe no
 * longer matches its geometry and is ignored (e.featH is a fingerprint of the exact shape). */
const Features = (() => {
  const W = () => window.WebCAD;
  const K = () => window.Kernel;
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const I4 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  const isI = (m) => !m || m.every((v, i) => Math.abs(v - I4[i]) < 1e-12);

  /* fingerprint of the exact shape: the recipe is valid only while this matches */
  function fp(s) {
    s = String(s || '');
    let h = 2166136261 >>> 0;
    const step = Math.max(1, Math.floor(s.length / 6000));
    for (let i = 0; i < s.length; i += step) h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0;
    return h.toString(36) + ':' + s.length;
  }
  const valid = (e) => !!(e && e.type === 'solid' && e.feat && e.brep && e.featH === fp(e.brep));
  function stamp(ent, node) {
    if (!ent || !ent.brep || !node) return ent;
    ent.feat = node; ent.featH = fp(ent.brep);
    return ent;
  }
  /* the recipe of an existing solid as a child node (with its current transform) */
  function childOf(e) {
    if (!valid(e)) return null;
    const n = clone(e.feat);
    if (!isI(e.m)) n.m = e.m.slice();
    return n;
  }

  /* the same, and a solid whose making is not known as it is */
  const nodeOf = (e) => childOf(e) || (e && e.brep && e.brep.length < 4e5 ? { op: 'body', brep: e.brep, ...(isI(e.m) ? {} : { m: e.m.slice() }) } : null);
  const threaded = (n) => !!n && ((n.op === 'thread' && !n.off) || threaded(n.base) || [...(n.a || []), ...(n.b || [])].some(threaded));
  /* the solid with its threads as plain rods and holes, and where they are: { shape, threads: [{ t, left, inside, bore, p, d, L }] }; null without threads */
  function plain(e) {
    if (!valid(e) || !threaded(e.feat)) return null; const root = childOf(e), threads = []; const mark = (n) => { if (n.op === 'thread') n.plain = true; if (n.base) mark(n.base); for (const c of [...(n.a || []), ...(n.b || [])]) mark(c); }; mark(root); const shape = build(root);
    const mul = (a, b) => { const o = []; for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o.push([0, 1, 2, 3].reduce((s, k) => s + a[k * 4 + r] * b[c * 4 + k], 0)); return o; }, to = (m, p, w) => [0, 1, 2].map((r) => m[r] * p[0] + m[4 + r] * p[1] + m[8 + r] * p[2] + w * m[12 + r]);
    const walk = (n, M, flip) => { if (n.off && n.op !== 'thread') return; const m = n.m && !isI(n.m) ? mul(M, n.m) : M; if (n.op === 'thread' && !n.off && n.seen) { const d = to(m, n.seen.d, 0), k = Math.hypot(...d); if (Math.abs(k - 1) < 1e-6) threads.push({ t: n.t, left: !!n.left, inside: !!n.inside !== flip, bore: n.seen.bore, p: to(m, n.seen.p, 1), d, L: n.seen.L }); } if (n.base) walk(n.base, m, flip); for (const c of n.a || []) walk(c, m, flip); for (const c of n.b || []) walk(c, m, n.op === 'subtract' ? !flip : flip); }; walk(root, I4, false);
    return { shape, threads };
  }

  /* ---------------- edge signatures ---------------- */
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const norm = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
  function boxOf(shape) {
    const b = shape.boundingBox.bounds;
    const lo = b[0], ext = [0, 1, 2].map((i) => Math.max(1e-9, b[1][i] - b[0][i]));
    return { lo, ext, rel: (p) => [0, 1, 2].map((i) => (p[i] - lo[i]) / ext[i]), abs: (u) => [0, 1, 2].map((i) => lo[i] + u[i] * ext[i]) };
  }
  function edgeInfo(it) {
    const p = it.pts, n = p.length;
    const mid = n === 2 ? [(p[0][0] + p[1][0]) / 2, (p[0][1] + p[1][1]) / 2, (p[0][2] + p[1][2]) / 2] : p[Math.floor(n / 2)];
    const k = Math.floor(n / 2);
    const dir = n === 2 ? norm(sub(p[1], p[0])) : norm(sub(p[Math.min(n - 1, k + 1)], p[Math.max(0, k - 1)]));
    return { mid, dir };
  }
  function sigOf(it, bx) { const { mid, dir } = edgeInfo(it); return { u: bx.rel(mid), d: dir }; }
  /* the edges of `list` that best match the signatures (each edge used once) */
  function matchEdges(list, sigs, bx) {
    const info = list.map((it) => { const { mid, dir } = edgeInfo(it); return { it, u: bx.rel(mid), d: dir }; });
    const used = new Set(), out = [];
    for (const s of sigs) {
      let best = null, bs = Infinity;
      for (const c of info) {
        if (used.has(c.it)) continue;
        const du = Math.hypot(c.u[0] - s.u[0], c.u[1] - s.u[1], c.u[2] - s.u[2]);
        const dd = 1 - Math.abs(c.d[0] * s.d[0] + c.d[1] * s.d[1] + c.d[2] * s.d[2]);
        const score = du + 0.5 * dd;
        if (score < bs) { bs = score; best = c; }
      }
      if (!best || bs > 0.6) throw new Error('a picked edge no longer exists after the change');
      used.add(best.it); out.push(best.it);
    }
    return out;
  }

  /* ---------------- rebuild ---------------- */
  function build(n) {
    const Kn = K(), P = Kn.prim;
    let s;
    switch (n.op) {
      case 'box': s = P.box(n.x, n.y, n.z, n.x + n.L, n.y + n.W, n.z + n.H); break;
      case 'wedge': s = P.wedge(n.x, n.y, n.z, n.x + n.L, n.y + n.W, n.H); break;
      case 'cylinder': s = P.cylinder(n.cx, n.cy, n.z, n.r, n.h); break;
      case 'cone': s = P.frustum(n.cx, n.cy, n.z, n.r1, n.r2, n.h); break;
      case 'sphere': s = P.sphere(n.cx, n.cy, n.cz, n.r); break;
      case 'torus': s = P.torus(n.cx, n.cy, n.cz, n.R, n.r); break;
      case 'pyramid': s = P.pyramid(n.cx, n.cy, n.z, n.R, Math.round(n.sides), n.h, n.rt || 0); break;
      case 'extrude':
        s = n.holes && n.holes.length ? Kn.extrudeRegion({ ent: n.prof }, n.holes.map((q) => ({ ent: q })), n.h) : n.loops ? Kn.extrudeRegion({ pts: n.loops[0] }, n.loops.slice(1).map((l) => ({ pts: l })), n.h) : Kn.extrude(face(n.prof), n.h);
        break;
      case 'revolve': s = Kn.revolve(face(n.prof), n.A, n.U, Math.max(-360, Math.min(360, n.deg))); break;
      case 'union': case 'subtract': case 'intersect': {
        const A = n.a.filter((c, i) => i === 0 || !c.off), B = (n.b || []).filter((c) => !c.off);
        s = build(A[0]);
        for (const c of A.slice(1)) s = Kn.boolean('union', s, build(c));
        for (const c of B) s = Kn.boolean(n.op, s, build(c));
        if (Kn.isEmpty(s)) throw new Error('the ' + n.op + ' result is empty');
        break;
      }
      case 'sweep': s = window.SweepTool.fromRecipe(n); break;
      case 'letters': { const base = build(n.base); s = n.off ? base : window.LetterTool.fromRecipe(base, n); break; }
      case 'body': s = Kn.attempt('feature', (R) => R.deserializeShape(n.brep)); if (!s) throw new Error('the body cannot be read'); break;
      case 'thread': { const base = build(n.base); if (n.off) { s = base; break; } if (n.plain) { const x = window.ThreadCut.apply(base, n); n.seen = { p: x.p, d: x.d, L: x.L, bore: x.bore }; s = x.shape; break; } s = window.ThreadCut.fromRecipe(base, n); break; }
      case 'fillet': case 'chamfer': {
        const base = build(n.base);
        if (n.off) { s = base; break; }
        const bx = boxOf(base), list = Kn.edgeList(base), edges = matchEdges(list, n.edges.map((e) => e.sig || e), bx);
        if (n.op === 'fillet') s = Kn.filletEdges(base, n.r, edges.map((it) => it.edge));
        else s = Kn.chamferEdges(base, n.d1, n.d2, edges.map((it, i) => ({ edge: it.edge, near: n.edges[i].near ? bx.abs(n.edges[i].near) : null })));
        break;
      }
      default: throw new Error('unknown feature ' + n.op);
    }
    if (n.m && !isI(n.m)) s = Kn.transformed(s, n.m);
    return s;
  }
  function face(prof) { const f = K().faceOf(prof); if (!f) throw new Error('the profile cannot be made into a face'); return f; }

  /* rebuilt entity for solid e with recipe `root` (keeps id, layer, colour, transform) */
  function regenerate(e, root) {
    const shape = build(root);
    const ent = K().toEnt(shape, e.kind || 'Solid');
    for (const k of ['id', 'layer', 'color', 'trueColor', 'lt', 'lw', 'material', 'mat', 'name', 'srcSketch']) if (e[k] != null) ent[k] = e[k];
    if (!isI(e.m)) ent.m = e.m.slice();
    return stamp(ent, root);
  }

  /* ---------------- describing the tree ---------------- */
  const LABEL = { box: 'Box', wedge: 'Wedge', cylinder: 'Cylinder', cone: 'Cone', sphere: 'Sphere', torus: 'Torus', pyramid: 'Pyramid', extrude: 'Extrusion', revolve: 'Revolve', sweep: 'Sweep', union: 'Union', subtract: 'Subtract', intersect: 'Intersect', fillet: 'Fillet', chamfer: 'Chamfer', thread: 'Thread', letters: 'Letters', body: 'Body' };
  const PARAMS = {
    box: [['L', 'Length'], ['W', 'Width'], ['H', 'Height'], ['x', 'X'], ['y', 'Y'], ['z', 'Z']],
    wedge: [['L', 'Length'], ['W', 'Width'], ['H', 'Height']],
    cylinder: [['r', 'Radius'], ['h', 'Height'], ['cx', 'Center X'], ['cy', 'Center Y'], ['z', 'Base Z']],
    cone: [['r1', 'Base radius'], ['r2', 'Top radius'], ['h', 'Height'], ['cx', 'Center X'], ['cy', 'Center Y']],
    sphere: [['r', 'Radius'], ['cx', 'Center X'], ['cy', 'Center Y'], ['cz', 'Center Z']],
    torus: [['R', 'Radius'], ['r', 'Tube radius']],
    pyramid: [['R', 'Base radius'], ['rt', 'Top radius'], ['h', 'Height'], ['sides', 'Sides']],
    extrude: [['h', 'Height']],
    revolve: [['deg', 'Angle']],
    sweep: [['scale', 'Scale at the end'], ['twist', 'Twist angle']],
    fillet: [['r', 'Radius']],
    chamfer: [['d1', 'Distance 1'], ['d2', 'Distance 2']],
    thread: [['L', 'Length']],
    letters: [['h', 'Height']],
  };
  const POSITIVE = new Set(['L', 'W', 'H', 'r', 'r1', 'R', 'sides', 'd1', 'd2', 'scale']);
  const isPos = (op, k) => POSITIVE.has(k) || (k === 'h' && op !== 'extrude' && op !== 'letters');
  /* depth-first list: [{ node, depth, path, canOff }] — path is the array of child keys from the root */
  function flatten(root) {
    const out = [];
    const walk = (n, depth, path, canOff) => {
      out.push({ node: n, depth, path, canOff });
      if (n.base) walk(n.base, depth + 1, [...path, 'base'], false);
      if (n.a) n.a.forEach((c, i) => walk(c, depth + 1, [...path, 'a', i], i > 0));
      if (n.b) n.b.forEach((c, i) => walk(c, depth + 1, [...path, 'b', i], true));
    };
    walk(root, 0, [], false);
    return out;
  }
  const fmt = (v) => (window.Ent && Ent.fmt ? Ent.fmt(v) : String(Math.round(v * 1e4) / 1e4));
  function describe(n) {
    const ps = (PARAMS[n.op] || []).slice(0, 3).map(([k, lab]) => `${lab} ${fmt(n[k])}`);
    if (n.op === 'fillet' || n.op === 'chamfer') ps.push(`${n.edges.length} edge(s)`);
    if (n.op === 'letters') ps.unshift(n.text);
    if (n.op === 'thread') ps.unshift(n.t.call + (n.left ? ' LH' : ''));
    return `${LABEL[n.op] || n.op}${ps.length ? ': ' + ps.join(', ') : ''}${n.off ? ' (off)' : ''}`;
  }
  const at = (root, path) => path.reduce((n, k) => n[k], root);
  function setParam(root, path, key, value) {
    const r = clone(root), n = at(r, path);
    if (key === 'off') n.off = !!value; else n[key] = value;
    return r;
  }

  /* ---------------- recording helpers used by the modelling commands ---------------- */
  function sigsFor(shape, picks, withNear) {
    const bx = boxOf(shape);
    return picks.map((pk) => {
      const o = { sig: sigOf(pk.it, bx) };
      if (withNear && pk.near) o.near = bx.rel(pk.near);
      return o;
    });
  }
  /* fillet / chamfer result of set st ({ e, shape, picks }) */
  function recordEdges(ent, st, op, params) {
    const base = childOf(st.e);
    if (!ent || !base) return ent;
    return stamp(ent, { op, ...params, edges: sigsFor(st.shape, st.picks, op === 'chamfer'), base });
  }
  function recordBoolean(ent, op, A, B) {
    if (!ent) return ent;
    const node = [...A, ...B].some((e) => valid(e) && threaded(e.feat)) ? nodeOf : childOf, a = A.map(node), b = B.map(node);      // threads stay known as threads
    if (a.some((x) => !x) || b.some((x) => !x)) return ent;
    return stamp(ent, { op, a, b });
  }
  /* a plain copy of a 2D profile entity (no ids or caches) */
  function profileCopy(e) { const o = clone(e); delete o.id; delete o._dxfHandle; return o; }

  const errText = (x) => { const m = String((x && x.message) || x); return /WebAssembly|object/.test(m) ? 'a value is too large for this shape (for example a fillet radius bigger than the edge allows)' : m; };

  /* ---------------- FEATURES dialog ---------------- */
  function pickSolidHistory(api, id) {
    const e = api.get(id);
    if (!e || e.type !== 'solid') return { err: 'Select a 3D solid.' };
    if (!e.feat) return { err: 'This solid has no feature history (it was imported, or made by a command that does not record history).' };
    if (!valid(e)) return { err: 'This solid was changed by a command that does not record history, so its feature history no longer applies.' };
    return { e };
  }
  function openDialog(id) {
    const api = W().api, got = pickSolidHistory(api, id);
    if (got.err) { W().api.log(got.err, 'err'); return; }
    let root = clone(got.e.feat);
    const wrap = document.createElement('div'); wrap.className = 'askbox-wrap';
    const box = document.createElement('div'); box.className = 'askbox feat-box'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true');
    box.innerHTML = '<div class="askbox-title">Feature History</div><div class="feat-hint">Change a value and press Rebuild. Switch a feature off with its check box. Rebuild is one undo step.</div><div class="feat-list"></div><div class="feat-msg"></div><div class="askbox-btns"></div>';
    const list = box.querySelector('.feat-list'), msg = box.querySelector('.feat-msg'), btns = box.querySelector('.askbox-btns');
    const draw = () => {
      list.innerHTML = '';
      for (const row of flatten(root)) {
        const n = row.node, div = document.createElement('div');
        div.className = 'feat-row' + (n.off ? ' off' : ''); div.style.paddingLeft = (6 + row.depth * 16) + 'px';
        const head = document.createElement('div'); head.className = 'feat-head';
        if (row.canOff || ['fillet', 'chamfer', 'thread', 'letters'].includes(n.op)) {
          const cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = !n.off; cb.title = 'Feature on / off';
          cb.onchange = () => { root = setParam(root, row.path, 'off', !cb.checked); draw(); };
          head.appendChild(cb);
        }
        const t = document.createElement('span'); t.textContent = LABEL[n.op] || n.op; head.appendChild(t);
        div.appendChild(head);
        const ps = document.createElement('div'); ps.className = 'feat-params';
        for (const [k, lab] of PARAMS[n.op] || []) {
          if (typeof n[k] !== 'number') continue;
          const l = document.createElement('label'); l.textContent = lab + ' ';
          const inp = document.createElement('input'); inp.type = 'text'; inp.inputMode = 'decimal'; inp.value = String(Math.round(n[k] * 1e6) / 1e6);
          inp.dataset.k = k;
          inp.onchange = () => { const v = Ent.read(inp.value); if (!isFinite(v) || (isPos(n.op, k) && v <= 0) || (k === 'sides' && v < 3)) { inp.value = String(at(root, row.path)[k]); return; } root = setParam(root, row.path, k, v); };
          l.appendChild(inp); ps.appendChild(l);
        }
        if (n.op === 'fillet' || n.op === 'chamfer' || n.op === 'thread') { const s = document.createElement('span'); s.className = 'feat-note'; s.textContent = n.op === 'thread' ? n.t.call : `${n.edges.length} edge(s)`; ps.appendChild(s); }
        div.appendChild(ps); list.appendChild(div);
      }
    };
    const close = () => { document.removeEventListener('keydown', onKey, true); wrap.remove(); const c = document.getElementById('cmd'); if (c) c.focus(); };
    const rebuild = () => {
      const cur = W().api.get(id);
      if (!cur) { close(); return; }
      let ent;
      try { ent = regenerate(cur, root); } catch (x) { msg.textContent = 'Cannot rebuild: ' + errText(x) + '.'; msg.className = 'feat-msg err'; return; }
      W().recordChange(() => { const d = W().doc, i = d.entities.findIndex((q) => q.id === id); if (i >= 0) d.entities[i] = ent; });
      W().api.log('Solid rebuilt from its feature history.', 'muted');
      close();
    };
    const mk = (label, fn, primary) => { const b = document.createElement('button'); b.className = 'btn' + (primary ? ' primary' : ''); b.textContent = label; b.onclick = fn; return b; };
    btns.append(mk('Rebuild', rebuild, true), mk('Cancel', close, false));
    const onKey = (ev) => { if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); close(); } else if (ev.key === 'Enter' && ev.target.tagName !== 'BUTTON') { ev.preventDefault(); ev.stopPropagation(); if (ev.target.onchange) ev.target.onchange(); rebuild(); } };
    document.addEventListener('keydown', onKey, true);
    wrap.addEventListener('mousedown', (ev) => { if (ev.target === wrap) close(); });
    wrap.appendChild(box); document.body.appendChild(wrap);
    draw();
    setTimeout(() => { const f = list.querySelector('input[type=number]'); if (f) f.focus(); }, 0);
  }

  /* ---------------- commands ---------------- */
  const req = (type, prompt, opts = {}) => ({ type, prompt, ...opts });
  const opt = (v) => (v && typeof v === 'object' && v.option) || null;
  function* pickOne(api, prompt) {
    for (;;) {
      const ids = yield* Commands.selectObjects(api, prompt);
      if (!ids || !ids.length) return null;
      const solids = ids.filter((id) => { const e = api.get(id); return e && e.type === 'solid'; });
      if (!solids.length) { api.log('Select a 3D solid.'); continue; }
      const got = pickSolidHistory(api, solids[0]);
      if (got.err) { api.log(got.err); W().selection.clear(); continue; }
      W().selection.clear();
      return got.e;
    }
  }
  function* FEATURES(api) {
    const sel = [...W().selection].filter((id) => { const e = api.get(id); return e && e.type === 'solid'; });
    let e = sel.length === 1 ? api.get(sel[0]) : null;
    if (e && pickSolidHistory(api, e.id).err) e = null;
    if (!e) e = yield* pickOne(api, 'Select a solid to show its feature history');
    if (!e) return;
    setTimeout(() => openDialog(e.id), 0);
  }
  /* command-line version: -FEATURES (scripts, tests, keyboard users) */
  function* FEATURES_CLI(api) {
    const e0 = yield* pickOne(api, 'Select a solid'); if (!e0) return;
    const id = e0.id;
    let root = clone(e0.feat);
    const show = () => flatten(root).forEach((row, i) => api.log(`${String(i + 1).padStart(2)}  ${'  '.repeat(row.depth)}${describe(row.node)}`, 'muted'));
    show();
    for (;;) {
      const rows = flatten(root);
      const k = yield req('number', `Enter feature number to change or [List/Done] <Done>`, { options: ['List', 'Done'], default: { option: 'Done' } });
      if (opt(k) === 'List') { show(); continue; }
      if (typeof k !== 'number') return;
      const row = rows[Math.round(k) - 1];
      if (!row) { api.log('No feature with that number.'); continue; }
      const ps = (PARAMS[row.node.op] || []).filter(([key]) => typeof row.node[key] === 'number');
      const offOk = row.canOff || ['fillet', 'chamfer', 'thread', 'letters'].includes(row.node.op);
      const words = [...ps.map(([, lab]) => lab.replace(/\s+/g, '')), ...(offOk ? [row.node.off ? 'On' : 'Off'] : [])];
      if (!words.length) { api.log('This feature has no values to change.'); continue; }
      const w = yield req('keyword', `${describe(row.node)} — change [${words.join('/')}]`, { options: words });
      const o = opt(w); if (!o) continue;
      let next;
      if (o === 'On' || o === 'Off') next = setParam(root, row.path, 'off', o === 'Off');
      else {
        const [key, lab] = ps.find(([, l]) => l.replace(/\s+/g, '') === o);
        const v = yield req('number', `New ${lab.toLowerCase()} <${fmt(row.node[key])}>`, { default: row.node[key] });
        if (typeof v !== 'number' || !isFinite(v) || (isPos(row.node.op, key) && v <= 0) || (key === 'sides' && v < 3)) { api.log('Value not changed.'); continue; }
        next = setParam(root, row.path, key, v);
      }
      let ent;
      try { ent = regenerate(api.get(id), next); } catch (x) { api.log('Cannot rebuild: ' + errText(x) + '. The value was not changed.', 'err'); continue; }
      api.replace(id, ent);
      root = next;
      api.log(`Rebuilt: ${describe(at(root, row.path))}`);
    }
  }

  if (typeof Commands !== 'undefined') {
    Object.assign(Commands.defs, {
      FEATURES: [FEATURES, 'Shows the feature history of a 3D solid: change sizes, switch features off and rebuild'],
      '-FEATURES': [FEATURES_CLI, 'Edits the feature history of a 3D solid from the command line'],
    });
    Object.assign(Commands.aliases, { FEAT: 'FEATURES', HISTORY: 'FEATURES', SOLIDHISTORY: 'FEATURES' });
  }

  return { stamp, valid, childOf, nodeOf, plain, build, regenerate, flatten, describe, setParam, recordEdges, recordBoolean, profileCopy, fingerprint: fp, openDialog, PARAMS };
})();
window.Features = Features;
