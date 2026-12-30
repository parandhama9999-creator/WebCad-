// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Cadora — productivity tools: Start Tab, Quick Measure, Smart DIM, Selection Cycling,
 * Multifunction Hover Grip Menu, COUNT Palette, Activity Insights, Trace Overlay & Cursor Badges. */
'use strict';

const CadoraUX = (() => {
  const hasDOM = typeof document !== 'undefined' && typeof window !== 'undefined';
  const W = () => (hasDOM ? window.WebCAD : null);
  const I = () => (W() && W()._int) || {};
  const $ = (s) => (hasDOM ? document.querySelector(s) : null);
  const P = (x, y) => ({ x, y });
  const RECENT_KEY = 'webcad_recent_v1';

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  /* ================= Quick Measure geometry (pure & unit-testable) ================= */
  function rayHits(origin, entities, bounds) {
    const segs = [];
    const arcs = [];
    for (const e of entities) {
      if (!e || e.type === 'hatch' || e.type === 'dim' || e.type === 'text' || e.type === 'mtext' || e.type === 'image' || e.type === 'vport') continue;
      if (e.type === 'circle' || e.type === 'arc') arcs.push(e);
      for (const pr of Ent.prims(e)) {
        if (pr.k === 'seg') segs.push({ a: pr.a, b: pr.b, e });
        else if (pr.k === 'circ' || pr.k === 'arc') {
          for (const pl of Ent.tessAll(pr)) for (let i = 0; i < pl.length - 1; i++) segs.push({ a: pl[i], b: pl[i + 1], e });
        }
      }
    }
    const maxR = bounds ? Math.max(bounds.x2 - bounds.x1, bounds.y2 - bounds.y1, 100) * 2 : 1e5;
    const cast = (dx, dy) => {
      let best = null;
      for (const s of segs) {
        const vx = s.b.x - s.a.x, vy = s.b.y - s.a.y;
        const det = dx * (-vy) - dy * (-vx);
        if (Math.abs(det) < 1e-9) continue;
        const rx = s.a.x - origin.x, ry = s.a.y - origin.y;
        const t = (rx * (-vy) - ry * (-vx)) / det;
        const u = (dx * ry - dy * rx) / det;
        if (t > 1e-6 && t < maxR && u >= -1e-6 && u <= 1 + 1e-6) {
          if (!best || t < best.t) best = { t, pt: P(origin.x + dx * t, origin.y + dy * t), seg: s };
        }
      }
      return best;
    };
    const left = cast(-1, 0), right = cast(1, 0), down = cast(0, -1), up = cast(0, 1);

    // Check hovered segment / circle / arc near cursor (within tolerance)
    let nearObj = null, bestD = Infinity;
    for (const s of segs) {
      const d = G.distPtSeg(origin, s.a, s.b);
      if (d < bestD) { bestD = d; nearObj = { kind: 'seg', a: s.a, b: s.b, len: G.dist(s.a, s.b), ang: G.deg(G.normAng(G.angle(s.a, s.b))), d, e: s.e }; }
    }
    for (const c of arcs) {
      const dc = Math.abs(G.dist(origin, P(c.cx, c.cy)) - c.r);
      if (dc <= bestD) {
        bestD = dc;
        nearObj = { kind: c.type, cx: c.cx, cy: c.cy, r: c.r, d: dc, e: c };
      }
    }

    // Orthogonal corner check between nearest horizontal & vertical hits
    const orthoCorners = [];
    const pairs = [[left, up], [right, up], [left, down], [right, down]];
    for (const [h, v] of pairs) {
      if (!h || !v || h.seg.e === v.seg.e) continue;
      const dh = G.norm(G.sub(h.seg.b, h.seg.a)), dv = G.norm(G.sub(v.seg.b, v.seg.a));
      if (Math.abs(G.dot(dh, dv)) < 0.02) {
        const ix = G.llInt(h.seg.a, h.seg.b, v.seg.a, v.seg.b);
        if (ix && G.dist(ix.p, origin) < maxR * 0.4) orthoCorners.push({ p: ix.p, dh, dv });
      }
    }

    return { origin, left, right, up, down, nearObj, orthoCorners };
  }

  /* ================= Quick Measure interactive mode & command ================= */
  let qmActive = false, lastQM = null;
  function* QUICKMEASURE(api) {
    qmActive = true;
    api.log('Quick Measure active — move cursor to measure gaps, lengths and radii live (Esc or click to print).', 'muted');
    try {
      for (;;) {
        const r = yield { type: 'point', prompt: 'Quick Measure — hover to measure, click to log distance, Enter/Esc to exit', noSnap: true };
        if (r == null || typeof r.x !== 'number') break;
        if (lastQM) {
          const parts = [];
          if (lastQM.left && lastQM.right) parts.push(`H-span = ${Ent.fmt(lastQM.left.t + lastQM.right.t)}`);
          if (lastQM.up && lastQM.down) parts.push(`V-span = ${Ent.fmt(lastQM.up.t + lastQM.down.t)}`);
          if (lastQM.nearObj && lastQM.nearObj.kind === 'seg') parts.push(`Segment = ${Ent.fmt(lastQM.nearObj.len)} (${lastQM.nearObj.ang.toFixed(1)}°)`);
          if (lastQM.nearObj && (lastQM.nearObj.kind === 'circle' || lastQM.nearObj.kind === 'arc')) parts.push(`R = ${Ent.fmt(lastQM.nearObj.r)} / Ø = ${Ent.fmt(lastQM.nearObj.r * 2)}`);
          api.log(parts.length ? 'Quick Measure: ' + parts.join('   |   ') : `Point: ${Ent.fmt(r.x)}, ${Ent.fmt(r.y)}`);
        }
      }
    } finally { qmActive = false; lastQM = null; }
  }

  /* ================= Unified AutoCAD Smart DIM command ================= */
  function* DIM(api) {
    const req = (type, prompt, o = {}) => ({ type, prompt, ...o });
    const opt = (r) => r && r.option;
    const isPt = (r) => r && typeof r.x === 'number' && typeof r.y === 'number';
    let dimMode = null; // null = auto, 'hor', 'ver', 'ali'
    const hoverTarget = (c) => {
      if (window.View3D && View3D.active()) return View3D.dimTarget();      // the edge or object under the pointer in space, with its plane
      const hid = api.pickAt ? api.pickAt(c, true) : null;
      const seg = hid ? Ent.segAt(api.get(hid), c) : null;   // a polyline gives the segment under the cursor
      return seg ? { ...seg, _hid: hid } : null;
    };
    const U = typeof window !== 'undefined' && window.WebCADUpdates;
    for (;;) {
      api.preview = (c) => {
        const he = hoverTarget(c);
        if (!he) return [];
        if (he.type === 'line') {
          const a = P(he.x1, he.y1), b = P(he.x2, he.y2), m = G.mid(a, b);
          const n = G.perp(G.norm(G.sub(b, a)));
          const off = G.add(m, G.mul(n, (api.S.dimHeight || 3.5) * 4));
          const rot = dimMode === 'hor' ? 0 : dimMode === 'ver' ? Math.PI / 2 : (Math.abs(b.y - a.y) < 1e-9 ? 0 : Math.abs(b.x - a.x) < 1e-9 ? Math.PI / 2 : null);
          return [{ type: 'dim', x1: a.x, y1: a.y, x2: b.x, y2: b.y, ox: off.x, oy: off.y, rot, ...(he.plane ? { plane: Ent.clone(he.plane) } : {}), dimstyle: api.S.dimStyle, _color: '#f2c66d' }];
        }
        if (he.type === 'circle' || he.type === 'arc') {
          const kind = he.type === 'circle' ? 'dia' : 'rad';
          const o = G.polar(P(he.cx, he.cy), G.angle(P(he.cx, he.cy), c), he.r * 1.45);
          return [{ type: 'dim', kind, x1: he.cx, y1: he.cy, r: he.r, ...(he.type === 'arc' ? { a1: he.a1, a2: he.a2 } : {}), ...(he.plane ? { plane: Ent.clone(he.plane) } : {}), ox: o.x, oy: o.y, dimstyle: api.S.dimStyle, _color: '#f2c66d' }];
        }
        return [];
      };
      const first = yield req('point', 'Select objects or specify first extension line origin', { options: ['Angular', 'Baseline', 'Continue', 'Ordinate'] });
      api.preview = null;
      if (first == null) return;
      const o = opt(first);
      if (o === 'Angular') { setTimeout(() => W().startCommand('DIMANGULAR'), 0); return; }
      if (o === 'Baseline') { setTimeout(() => W().startCommand('DIMBASELINE'), 0); return; }
      if (o === 'Continue') { setTimeout(() => W().startCommand('DIMCONTINUE'), 0); return; }
      if (o === 'Ordinate') { setTimeout(() => W().startCommand('DIMORDINATE'), 0); return; }
      if (!isPt(first)) continue;

      const hit = hoverTarget(first);
      if (hit && hit.type === 'line') {
        const a = P(hit.x1, hit.y1), b = P(hit.x2, hit.y2);
        const src = hit._hid != null ? api.get(hit._hid) : null;
        const assoc = U && U.assocForEnds ? U.assocForEnds(src ? [src] : [], hit._hid, a, b) : null;
        const pl = hit.plane ? (Ent.clone ? Ent.clone(hit.plane) : JSON.parse(JSON.stringify(hit.plane))) : undefined;
        const mkLine = (c, m) => {
          const horiz = m === 'hor' || (m == null && Math.abs(c.y - a.y) >= Math.abs(c.x - a.x) && Math.abs(c.y - b.y) >= Math.abs(c.x - b.x));
          const vert = m === 'ver' || (m == null && !horiz && Math.abs(a.x - b.x) > 1e-6 && Math.abs(a.y - b.y) > 1e-6);
          let rot = m === 'ali' ? null : (horiz ? 0 : vert ? Math.PI / 2 : null);
          if (Math.abs(a.y - b.y) < 1e-9 && m == null) rot = 0;
          else if (Math.abs(a.x - b.x) < 1e-9 && m == null) rot = Math.PI / 2;
          return { type: 'dim', x1: a.x, y1: a.y, x2: b.x, y2: b.y, ox: c.x, oy: c.y, rot, ...(assoc ? { assoc } : {}), ...(pl ? { plane: pl } : {}), dimstyle: api.S.dimStyle };
        };
        let mode = null;
        for (;;) {
          api.preview = (c) => [mkLine(c, mode)];
          const p = yield req('point', 'Specify dimension line location', { options: ['Horizontal', 'Vertical', 'Aligned'], noSnap: true });
          const ko = opt(p);
          if (ko === 'Horizontal') { mode = 'hor'; continue; }
          if (ko === 'Vertical') { mode = 'ver'; continue; }
          if (ko === 'Aligned') { mode = 'ali'; continue; }
          if (isPt(p)) api.add(mkLine(p, mode));
          break;
        }
        continue;
      }
      if (hit && (hit.type === 'circle' || hit.type === 'arc')) {
        let kind = hit.type === 'circle' ? 'dia' : 'rad';
        const src = hit._hid != null ? api.get(hit._hid) : null;
        const assoc = U && U.assocForCurve ? U.assocForCurve(src ? [src] : [], hit._hid, hit) : null;
        const mkRad = (c) => ({ type: 'dim', kind, x1: hit.cx, y1: hit.cy, r: hit.r, ...(hit.type === 'arc' ? { a1: hit.a1, a2: hit.a2 } : {}), ...(hit.plane ? { plane: Ent.clone(hit.plane) } : {}), ox: c.x, oy: c.y, ...(assoc ? { assoc } : {}), dimstyle: api.S.dimStyle });
        for (;;) {
          api.preview = (c) => [mkRad(c)];
          const p = yield req('point', 'Specify dimension line location', { options: [kind === 'dia' ? 'Radius' : 'Diameter'], noSnap: true });
          if (opt(p) === 'Radius') { kind = 'rad'; continue; }
          if (opt(p) === 'Diameter') { kind = 'dia'; continue; }
          if (isPt(p)) api.add(mkRad(p));
          break;
        }
        continue;
      }

      // Two-point extension line origins fallback (AutoCAD automatic hor/ver/aligned)
      const second = yield req('point', 'Specify second extension line origin', { base: first });
      if (!isPt(second)) continue;
      let mode = null;
      const assoc2 = U && U.assocForEnds && api.visibleEntities ? U.assocForEnds(api.visibleEntities(), null, first, second) : null;
      const mk2 = (c) => {
        let rot = null;
        if (mode === 'hor') rot = 0;
        else if (mode === 'ver') rot = Math.PI / 2;
        else if (mode == null) {
          const dx = Math.abs(second.x - first.x), dy = Math.abs(second.y - first.y);
          if (dx < 1e-6) rot = Math.PI / 2;
          else if (dy < 1e-6) rot = 0;
          else if (Math.abs(c.y - (first.y + second.y) / 2) > Math.abs(c.x - (first.x + second.x) / 2)) rot = 0;
          else rot = Math.PI / 2;
        }
        return { type: 'dim', x1: first.x, y1: first.y, x2: second.x, y2: second.y, ox: c.x, oy: c.y, rot, ...(assoc2 ? { assoc: assoc2 } : {}), dimstyle: api.S.dimStyle };
      };
      for (;;) {
        api.preview = (c) => [mk2(c)];
        const p = yield req('point', 'Specify dimension line location', { options: ['Horizontal', 'Vertical', 'Aligned'], noSnap: true });
        const ko = opt(p);
        if (ko === 'Horizontal') { mode = 'hor'; continue; }
        if (ko === 'Vertical') { mode = 'ver'; continue; }
        if (ko === 'Aligned') { mode = 'ali'; continue; }
        if (isPt(p)) api.add(mk2(p));
        break;
      }
    }
  }

  /* ================= Start Tab & Templates ================= */
  const TEMPLATES = [
    { id: 'metric', unit: 'mm', name: 'Metric template (mm)', desc: 'ISO-25 dimensions, 10 mm grid, Layer 0 + DIMS', fn: (d, S) => { S.dimStyle = 'ISO-25'; S.gridSize = 10; S.snapSize = 10; S.precision = 2; } },
    { id: 'imperial', unit: 'in', name: 'Machine drawing in inches', desc: '1/8" text, 0.5" grid, 3 decimals, ANSI sheets' },
    { id: 'ftin', unit: 'ftin', name: 'Building in feet and inches', desc: '5\'-6 1/2" lengths and dimensions, scales such as 1/4" = 1\'-0"' },
    { id: 'site', unit: 'm', name: 'Site plan in metres', desc: 'Drawn in metres, plotted 1:100, 1:200, 1:500 …' },
    { id: 'arch', unit: 'mm', name: 'Architectural (mm)', desc: 'Architectural tick dimensions, 100 mm grid, Walls/Dims layers', fn: (d, S) => { S.dimStyle = 'Architectural'; S.gridSize = 100; S.snapSize = 50; S.precision = 0; d.layers.push({ name: 'WALLS', color: 7, visible: true, locked: false, lt: 'CONTINUOUS', lw: 0.35 }, { name: 'DIMS', color: 2, visible: true, locked: false, lt: 'CONTINUOUS', lw: 0.18 }); } },
    { id: 'aero', unit: 'mm', name: 'Aerospace / Tooling Drawing', desc: '0.00 mm tolerance precision, Centerlines/Dims/Phantom layers', fn: (d, S) => { S.dimStyle = 'ISO-25'; S.precision = 2; d.layers.push({ name: 'DIMS', color: 2, visible: true, locked: false, lt: 'CONTINUOUS', lw: 0.18 }, { name: 'CENTER', color: 1, visible: true, locked: false, lt: 'CENTER', lw: 0.13 }, { name: 'HIDDEN', color: 4, visible: true, locked: false, lt: 'DASHED', lw: 0.18 }); } },
    { id: '3d', name: '3D Modeling template', desc: 'Switches workspace to 3D Modeling & Right view', ws: '3d', view3d: 'Right' },
  ];

  function recordRecentDoc(name, path) {
    if (!hasDOM || !name) return;
    try {
      const list = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]');
      const key = path || name;
      const filtered = list.filter((x) => (x.path || x.name) !== key);
      filtered.unshift({ name, path: path || null, ts: Date.now() });
      localStorage.setItem(RECENT_KEY, JSON.stringify(filtered.slice(0, 12)));
    } catch (e) { /* ignore storage errors */ }
  }

  async function renderStartTab() {
    const el = $('#startOverlay');
    if (!el || el.hidden) return;
    let list = [];
    try { list = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]'); } catch (e) { list = []; }
    if (window.WebCADDesktop && window.WebCADDesktop.recent) {
      try {
        const drec = await window.WebCADDesktop.recent();
        for (const r of drec || []) {
          const nm = r.name || String(r).split(/[\\/]/).pop();
          const pt = r.path || (typeof r === 'string' ? r : null);
          if (!list.some((x) => (x.path || x.name) === (pt || nm))) list.push({ name: nm, path: pt, ts: Date.now() });
        }
      } catch (e) { /* ignore */ }
    }
    const fmtAge = (ts) => {
      if (!ts) return 'Recent';
      const mins = Math.round((Date.now() - ts) / 60000);
      if (mins < 1) return 'Just now';
      if (mins < 60) return `${mins}m ago`;
      const hrs = Math.round(mins / 60);
      return hrs < 24 ? `${hrs}h ago` : new Date(ts).toLocaleDateString();
    };
    const thumbSvg = (name, idx) => {
      const ext = (String(name || '').split('.').pop() || '').toUpperCase();
      const colors = ['#38bdf8', '#22c55e', '#f59e0b', '#94a3b8'];
      const c = colors[idx % colors.length];
      if (ext === 'STEP' || ext === 'STP' || ext === 'IGES' || ext === 'IGS') {
        return `<svg viewBox="0 0 64 64" fill="none" stroke="${c}" stroke-width="1.8"><polygon points="32,8 54,20 54,44 32,56 10,44 10,20"/><path d="M32,8 L32,32 M32,32 L54,20 M32,32 L10,20 M32,32 L32,56" opacity=".65"/></svg>`;
      }
      if (ext === 'DXF') {
        return `<svg viewBox="0 0 64 64" fill="none" stroke="${c}" stroke-width="1.8"><polygon points="32,8 52,20 52,44 32,56 12,44 12,20"/><circle cx="32" cy="32" r="11"/></svg>`;
      }
      if (idx % 3 === 1) {
        return `<svg viewBox="0 0 64 64" fill="none" stroke="${c}" stroke-width="1.6"><rect x="12" y="14" width="40" height="36"/><path d="M12,28 H52 M26,14 V50 M38,14 V50" opacity=".65"/></svg>`;
      }
      return `<svg viewBox="0 0 64 64" fill="none" stroke="${c}" stroke-width="1.6"><circle cx="32" cy="32" r="19"/><circle cx="32" cy="32" r="8"/><path d="M8,32 H56 M32,8 V56" stroke-dasharray="3 3" opacity=".7"/></svg>`;
    };
    const recHtml = list.length
      ? list.map((r, i) => {
          const ext = (String(r.name || 'DWG').split('.').pop() || 'DWG').toUpperCase().slice(0, 4);
          return `<div class="st-rec" data-open="${esc(r.path || '')}" data-rname="${esc(r.name)}"><div class="st-thumb"><span class="st-badge">${esc(ext)}</span>${thumbSvg(r.name, i)}</div><div class="st-rec-meta"><span class="st-rname">${esc(r.name)}</span><span class="st-rage">${fmtAge(r.ts)}</span><span class="st-rpath">${esc(r.path || 'Browser session')}</span></div></div>`;
        }).join('')
      : '<div class="muted small">No recent files recorded yet. Open or save a drawing to see it here.</div>';
    el.innerHTML = `
      <div class="st-shell">
        <aside class="st-side">
          <div class="st-brand"><svg viewBox="0 0 64 64" class="st-logo" style="width:38px;height:38px" aria-hidden="true"><defs><linearGradient id="cdBgC" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#1b4fd8"/><stop offset="1" stop-color="#0e9fb0"/></linearGradient></defs><rect x="2" y="2" width="60" height="60" rx="14" fill="url(#cdBgC)"/><path d="M30 14.5h4M30 49.5h4M14.5 30v4" stroke="#ffffff" stroke-opacity=".35" stroke-width="1.4"/><path d="M44.02 19.98A17 17 0 1 0 44.02 44.02" fill="none" stroke="#ffffff" stroke-width="7"/><path d="M32 25.5v13M25.5 32h13" stroke="#ffffff" stroke-width="1.8" stroke-linecap="round"/><circle cx="32" cy="32" r="2.2" fill="none" stroke="#ffffff" stroke-width="1.4"/><rect x="40.5" y="16.5" width="7" height="7" rx="1" fill="#ffb020" stroke="#7a4a00" stroke-width=".8"/><rect x="40.5" y="40.5" width="7" height="7" rx="1" fill="#ffb020" stroke="#7a4a00" stroke-width=".8"/></svg><div>
            <h2 style="margin:0;font-size:17px;line-height:1.1">Cadora</h2>
            <div class="st-by">by Parandama Systems</div>
          </div></div>
          <div class="st-side-actions">
            <button class="btn primary" id="stOpen">Open Drawing…</button>
            <button class="btn" id="stNewDef">+ New Drawing</button>
            <button class="btn" id="stBack">Return to Drawing</button>
            <label class="st-unit">New drawings in <select id="stUnit">${Object.entries(Units.KINDS).map(([k, q]) => `<option value="${k}" ${k === W().S.newUnit ? 'selected' : ''}>${q.name}</option>`).join('')}</select></label>
          </div>
          <nav class="st-nav" aria-label="Start navigation">
            <button type="button" class="st-nav-item on" data-stscroll="stSecHow">How to Start</button>
            <button type="button" class="st-nav-item" data-stscroll="stSecRec">Recent Drawings</button>
            <button type="button" class="st-nav-item" data-stscroll="stSecTpl">Templates</button>
            <button type="button" class="st-nav-item" data-stscroll="stSecTools">Productivity Tools</button>
            <button type="button" class="st-nav-item" data-stcmd="USERGUIDE">User Guide / Help</button>
          </nav>
          <div class="st-side-foot">
            <b>Cadora Commercial Edition</b>
            Precision 2D &amp; 3D CAD<br>Copyright &copy; 2026 Parandama
          </div>
        </aside>
        <main class="st-main">
          ${window.ModelViews ? ModelViews.cards() : ''}
          <div class="st-main-head" id="stSecRec">
            <div>
              <h2>Recent Drawings</h2>
              <div class="st-main-sub">${list.length} item${list.length === 1 ? '' : 's'} — click any drawing to continue drafting</div>
            </div>
          </div>
          <div class="st-rec-grid">${recHtml}</div>
          <section id="stSecTpl">
            <h3 class="st-sec-title">Templates</h3>
            <div class="st-tpl-grid">
              ${TEMPLATES.map((t) => `<button class="st-tpl" data-tpl="${t.id}"><b>${esc(t.name)}</b><span>${esc(t.desc)}</span></button>`).join('')}
            </div>
          </section>
          <section id="stSecTools" class="st-bottom-row">
            <div>
              <h3 class="st-sec-title">Productivity Tools</h3>
              <div class="st-tools">
                <button class="btn" data-stcmd="QUICKMEASURE">Quick Measure (QM)</button>
                <button class="btn" data-stcmd="COUNT">Count Palette</button>
                <button class="btn" data-stcmd="ACTIVITYINSIGHTS">Activity Insights</button>
                <button class="btn" data-stcmd="TRACE">Trace Review</button>
                <button class="btn" data-stcmd="TEXT2DWG">Text to Drawing</button>
                <button class="btn" data-stcmd="PROPERTIES">Properties (Ctrl+1)</button>
                <button class="btn" data-stcmd="USERGUIDE">User Guide</button>
              </div>
            </div>
            <div class="st-tip">
              <b>Quick CAD Tip</b>
              Type <code>AD</code> to show editable auto dimensions, or pick <code>CAD ISOCP</code> / <code>CAD Romans</code> in Text Style for thin single-stroke lettering.
            </div>
          </section>
        </main>
      </div>`;
    if (window.ModelViews) ModelViews.bindCards(el, closeStartTab);
    $('#stBack').onclick = closeStartTab;
    $('#stUnit').onchange = (ev) => { W().S.newUnit = ev.target.value; I().saveSettings(); };
    $('#stNewDef').onclick = () => { closeStartTab(); W().newDrawing(); };
    $('#stOpen').onclick = () => { closeStartTab(); W().startCommand('OPEN'); };
    el.querySelectorAll('[data-stscroll]').forEach((b) => {
      b.onclick = () => {
        el.querySelectorAll('.st-nav-item').forEach((n) => n.classList.toggle('on', n === b));
        const tgt = el.querySelector('#' + b.dataset.stscroll);
        if (tgt) tgt.scrollIntoView({ behavior: 'smooth', block: 'start' });
      };
    });
    el.querySelectorAll('[data-tpl]').forEach((b) => {
      b.onclick = () => applyTemplate(b.dataset.tpl);
    });
    el.querySelectorAll('[data-stcmd]').forEach((b) => {
      b.onclick = () => { closeStartTab(); W().startCommand(b.dataset.stcmd); };
    });
    el.querySelectorAll('.st-rec').forEach((r) => {
      r.onclick = () => {
        if (r.dataset.open && window.WebCADDesktop) { closeStartTab(); window.WebCADDesktop.open(r.dataset.open); }
        else W().startCommand('OPEN');
      };
    });
  }

  function applyTemplate(tplId) {
    const t = TEMPLATES.find((x) => x.id === tplId);
    if (!t) return;
    closeStartTab();
    W().newDrawing(t.unit);
    if (t.fn) t.fn(W().doc, W().S);
    if (t.ws && I().setWorkspace) I().setWorkspace(t.ws);
    if (t.view3d && window.View3D) setTimeout(() => { if (View3D.split) { View3D.solidView(); View3D.fitViews(); return; } View3D.setView(t.view3d); View3D.setStyle('Shaded with edges'); W().zoomExtents(); }, 30);
    W().refreshAll();
    W().log(`New drawing from template: ${t.name}`, 'muted');
  }

  function openStartTab() {
    const el = $('#startOverlay');
    if (!el) return;
    el.hidden = false;
    const btn = $('#startTabBtn');
    if (btn) btn.classList.add('active');
    renderStartTab();
  }
  function closeStartTab() {
    const el = $('#startOverlay');
    if (el) el.hidden = true;
    const btn = $('#startTabBtn');
    if (btn) btn.classList.remove('active');
  }

  /* ================= Selection Cycling (#selCycle) ================= */
  function hideSelCycle() {
    const el = $('#selCycle');
    if (el) el.style.display = 'none';
    if (I().setHoverHighlight) I().setHoverHighlight(null);
  }
  function pickCycle(hits, sx, sy, remove) {
    const el = $('#selCycle');
    if (!el || !hits || hits.length < 2) return false;
    const tnames = I().typeNames || {};
    const w = W();
    el.innerHTML = `<div class="sc-title">Selection</div>` + hits.map((h) => {
      const e = h.e;
      const col = w.colorOf ? w.colorOf(e) : '#fff';
      const lbl = tnames[e.type] || e.type;
      const extra = e.type === 'insert' ? ` (${e.name})` : e.type === 'hatch' ? ` (${e.grad ? 'Gradient' : e.pattern})` : '';
      return `<div class="mitem" data-scid="${e.id}"><span class="pcolor-sw" style="background:${col}"></span><span>${esc(lbl + extra)}</span><kbd>${esc(e.layer || '0')}</kbd></div>`;
    }).join('');
    el.style.display = 'block';
    const vw = window.innerWidth, vh = window.innerHeight;
    el.style.left = Math.min(sx + 6, vw - el.offsetWidth - 8) + 'px';
    el.style.top = Math.min(sy + 6, vh - el.offsetHeight - 8) + 'px';
    el.querySelectorAll('[data-scid]').forEach((row) => {
      const id = +row.dataset.scid;
      row.onmouseenter = () => { if (I().setHoverHighlight) I().setHoverHighlight(id); };
      row.onclick = (ev) => {
        ev.stopPropagation();
        hideSelCycle();
        const grp = I().groupMembers ? I().groupMembers(id) : [id];
        if (remove) grp.forEach((g) => w.selection.delete(g));
        else grp.forEach((g) => w.selection.add(g));
        if (I().refreshSelectionUI) I().refreshSelectionUI();
        if (I().render) I().render();
      };
    });
    return true;
  }

  /* ================= Multifunction Hover Grip Menu (#gripMenu) ================= */
  let gripHoverTimer = null, gripCloseTimer = null, activeGripKey = null;
  function hideGripMenu() {
    clearTimeout(gripHoverTimer); gripHoverTimer = null;
    clearTimeout(gripCloseTimer); gripCloseTimer = null;
    activeGripKey = null;
    const gm = $('#gripMenu');
    if (gm) gm.style.display = 'none';
  }
  function gripActionsFor(e, gi) {
    const acts = [{ label: 'Stretch', fn: () => W().runGen('GRIP', Commands.GRIP(W().api, e.id, gi), { silent: true }) }];
    if (e.type === 'pline' && e.pts && e.pts.length >= 2) {
      const nPts = e.pts.length;
      if (gi < nPts) {
        acts.push({
          label: 'Add Vertex',
          fn: () => W().recordChange(() => {
            const t = Ent.clone(e);
            const nxt = (gi + 1) % t.pts.length;
            const mid = G.mid(t.pts[gi], t.pts[nxt]);
            t.pts.splice(gi + 1, 0, mid);
            if (Array.isArray(t.bulges)) t.bulges.splice(gi + 1, 0, 0);
            W().api.replace(e.id, t);
          }),
        });
        if (nPts > 2) {
          acts.push({
            label: 'Remove Vertex',
            fn: () => W().recordChange(() => {
              const t = Ent.clone(e);
              t.pts.splice(gi, 1);
              if (Array.isArray(t.bulges)) t.bulges.splice(gi, 1);
              W().api.replace(e.id, t);
            }),
          });
        }
      } else {
        const segIdx = gi - nPts;
        acts.push({
          label: 'Convert to Arc / Line',
          fn: () => W().recordChange(() => {
            const t = Ent.clone(e);
            t.bulges = Array.isArray(t.bulges) ? t.bulges.slice() : Array(t.pts.length).fill(0);
            t.bulges[segIdx] = Math.abs(t.bulges[segIdx] || 0) > 1e-6 ? 0 : 0.45;
            W().api.replace(e.id, t);
          }),
        });
      }
    } else if (e.type === 'hatch' && gi > 0) {
      for (const a of HatchEdit.actions(e, gi - 1)) acts.push({ label: a.label, fn: () => W().recordChange(() => W().api.replace(e.id, a.make())) });
    } else if (e.type === 'line') {
      acts.push({ label: 'Lengthen', fn: () => W().startCommand('LENGTHEN') });
    } else if (e.type === 'circle' || e.type === 'arc') {
      acts.push({ label: 'Dimension', fn: () => W().startCommand(e.type === 'circle' ? 'DIMDIAMETER' : 'DIMRADIUS') });
    } else if (e.type === 'dim') {
      acts.push({ label: 'Edit Text', fn: () => I().editEntityAt && I().editEntityAt(e.id) });
      acts.push({
        label: 'Flip Text Position',
        fn: () => W().recordChange(() => {
          const t = Ent.clone(e);
          const cur = t.tad || Ent.dimStyleOf(t).tad;
          t.tad = cur === 'centered' ? 'above' : 'centered';
          W().api.replace(e.id, t);
        }),
      });
      acts.push({ label: 'Continue Dimension', fn: () => W().startCommand('DIMCONTINUE') });
    } else if (e.type === 'text' || e.type === 'mtext') {
      acts.push({ label: 'Edit Contents', fn: () => I().editEntityAt && I().editEntityAt(e.id) });
      acts.push({ label: 'Rotate', fn: () => W().startCommand('ROTATE') });
    } else if (e.type === 'insert') {
      acts.push({ label: 'Rotate', fn: () => W().startCommand('ROTATE') });
      if (e.name && !e.name.startsWith('*')) acts.push({ label: 'Edit Block', fn: () => (W().editBlock ? W().editBlock(e.name) : W().startCommand('BEDIT:' + e.name)) });
    }
    return acts;
  }
  function showGripMenuAt(g) {
    const gm = $('#gripMenu');
    if (!gm || !g) return;
    const e = W().api.get(g.id);
    if (!e) return;
    const acts = gripActionsFor(e, g.index);
    if (acts.length <= 1) return;
    const sp = I().w2s(g);
    const cvRect = $('#cv').getBoundingClientRect();
    gm.innerHTML = acts.map((a, idx) => `<div class="mitem" data-ga="${idx}"><span>${esc(a.label)}</span></div>`).join('');
    gm.style.display = 'block';
    gm.style.left = Math.min(cvRect.left + sp.x + 12, window.innerWidth - gm.offsetWidth - 8) + 'px';
    gm.style.top = Math.min(cvRect.top + sp.y + 12, window.innerHeight - gm.offsetHeight - 8) + 'px';
    gm.querySelectorAll('[data-ga]').forEach((row) => {
      row.onclick = (ev) => {
        ev.stopPropagation();
        const act = acts[+row.dataset.ga];
        hideGripMenu();
        if (act && act.fn) act.fn();
      };
    });
    gm.onmouseenter = () => { clearTimeout(gripCloseTimer); gripCloseTimer = null; };
    gm.onmouseleave = () => { clearTimeout(gripCloseTimer); gripCloseTimer = setTimeout(hideGripMenu, 180); };
  }

  /* ================= COUNT Palette (#palCount) ================= */
  const countIdx = new Map();
  function refreshCountPalette() {
    const pal = $('#palCount');
    if (!pal || pal.hidden) return;
    const body = $('#countBody');
    const ents = W().api.allEntities();
    const groups = new Map();
    for (const e of ents) {
      if (e.type !== 'insert') continue;
      if (!groups.has(e.name)) groups.set(e.name, []);
      groups.get(e.name).push(e);
    }
    // Check overlapping duplicate inserts (within 1e-2)
    const blockRows = [...groups.entries()].sort((a, b) => b[1].length - a[1].length).map(([name, list]) => {
      let dupes = 0;
      for (let i = 0; i < list.length; i++) {
        for (let j = i + 1; j < list.length; j++) if (Math.hypot(list[i].x - list[j].x, list[i].y - list[j].y) < 1e-2) dupes++;
      }
      const cur = Math.max(0, Math.min(list.length - 1, countIdx.get(name) || 0));
      return `<div class="cnt-row" data-blk="${esc(name)}">
        <div class="cnt-main"><b>${esc(name)}</b><span class="cnt-badge">${list.length}</span>${dupes ? `<span class="cnt-warn" title="${dupes} overlapping duplicate(s)">⚠ ${dupes}</span>` : ''}</div>
        <div class="cnt-acts">
          <button class="btn" data-csel="${esc(name)}">Select</button>
          <button class="btn" data-cprev="${esc(name)}">◀</button>
          <span class="muted small">${cur + 1}/${list.length}</span>
          <button class="btn" data-cnext="${esc(name)}">▶</button>
        </div>
      </div>`;
    }).join('');
    const typeCounts = {};
    for (const e of ents) typeCounts[e.type] = (typeCounts[e.type] || 0) + 1;
    const summaryHtml = Object.entries(typeCounts).sort((a, b) => b[1] - a[1])
      .map(([t, n]) => `<span class="cnt-chip">${esc((I().typeNames && I().typeNames[t]) || t)}: <b>${n}</b></span>`).join('');
    body.innerHTML = `
      <div class="cnt-sec">Blocks (${groups.size} distinct)</div>
      ${blockRows || '<div class="muted small" style="padding:4px 0">No block references in this space.</div>'}
      <div class="cnt-sec">All Objects (${ents.length})</div>
      <div class="cnt-chips">${summaryHtml || '<span class="muted small">Empty drawing</span>'}</div>
    `;
    const focusInst = (name, delta) => {
      const list = groups.get(name) || [];
      if (!list.length) return;
      const cur = ((countIdx.get(name) || 0) + delta + list.length) % list.length;
      countIdx.set(name, cur);
      const e = list[cur];
      W().selection.clear(); W().selection.add(e.id);
      if (I().refreshSelectionUI) I().refreshSelectionUI();
      W().view.cx = e.x; W().view.cy = e.y;
      if (I().render) I().render();
      refreshCountPalette();
    };
    body.querySelectorAll('[data-csel]').forEach((b) => {
      b.onclick = () => {
        const list = groups.get(b.dataset.csel) || [];
        W().selection.clear(); list.forEach((e) => W().selection.add(e.id));
        if (I().refreshSelectionUI) I().refreshSelectionUI();
        if (I().render) I().render();
      };
    });
    body.querySelectorAll('[data-cprev]').forEach((b) => { b.onclick = () => focusInst(b.dataset.cprev, -1); });
    body.querySelectorAll('[data-cnext]').forEach((b) => { b.onclick = () => focusInst(b.dataset.cnext, 1); });
  }
  function openCountPalette() {
    W().togglePalette('#palCount', true);
    refreshCountPalette();
  }

  /* ================= Activity Insights (#palActivity) ================= */
  function logActivity(action, detail) {
    const w = W();
    if (!w || !w.doc) return;
    // Not enumerable: kept with the open drawing but left out of saved files and undo snapshots
    // (serialize() is JSON.stringify(doc)); app.js restore() carries it over across undo/redo.
    if (!Array.isArray(w.doc.activityLog)) Object.defineProperty(w.doc, 'activityLog', { value: [], writable: true, configurable: true, enumerable: false });
    const last = w.doc.activityLog[0];
    const ts = Date.now();
    // coalesce rapid identical Edit ticks within 5 seconds
    if (last && last.action === action && last.detail === detail && ts - last.ts < 5000) {
      last.ts = ts;
      last.count = (last.count || 1) + 1;
    } else {
      w.doc.activityLog.unshift({ ts, action, detail: String(detail || ''), count: 1 });
      if (w.doc.activityLog.length > 200) w.doc.activityLog.length = 200;
    }
    if ($('#palActivity') && !$('#palActivity').hidden) refreshActivityPalette();
  }
  function refreshActivityPalette() {
    const pal = $('#palActivity');
    if (!pal || pal.hidden) return;
    const listEl = $('#actList');
    const q = ($('#actFilter') && $('#actFilter').value.trim().toLowerCase()) || '';
    const logs = (W().doc && Array.isArray(W().doc.activityLog)) ? W().doc.activityLog : [];
    const items = q ? logs.filter((x) => x.action.toLowerCase().includes(q) || x.detail.toLowerCase().includes(q)) : logs;
    listEl.innerHTML = items.length
      ? items.map((x) => {
          const tm = new Date(x.ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
          return `<div class="act-item"><span class="act-time">${esc(tm)}</span><span class="act-act">${esc(x.action)}${x.count > 1 ? ` ×${x.count}` : ''}</span><span class="act-det">${esc(x.detail)}</span></div>`;
        }).join('')
      : '<div class="muted small" style="padding:6px">No recorded drawing activity yet.</div>';
  }
  function openActivityInsights() {
    W().togglePalette('#palActivity', true);
    refreshActivityPalette();
  }

  /* ================= Trace Overlay Mode ================= */
  let traceActive = false, prevTraceLayer = null;
  function setTraceMode(on) {
    const w = W();
    if (!w) return;
    traceActive = !!on;
    const ban = $('#traceBanner');
    if (ban) ban.hidden = !traceActive;
    if (traceActive) {
      prevTraceLayer = w.doc.currentLayer;
      if (!w.api.layerExists('TRACE')) w.api.addLayer('TRACE', 4);      // (a change of the command: U takes the layer away again)
      w.doc.currentLayer = 'TRACE';
      w.log('Trace paper overlay active (drawing on layer TRACE).', 'muted');
    } else {
      if (prevTraceLayer && w.api.layerExists(prevTraceLayer)) w.doc.currentLayer = prevTraceLayer;
      prevTraceLayer = null;
      w.log('Trace closed.', 'muted');
    }
    w.refreshAll();
  }
  function promoteTraceToMarkup() {
    const w = W();
    if (!w) return;
    w.recordChange(() => {
      if (!w.api.layerExists('MARKUP')) w.doc.layers.push(w.newLayer('MARKUP', 1));
      w.api.allEntities().forEach((e) => {
        if (e.layer === 'TRACE') w.api.replace(e.id, { ...Ent.clone(e), layer: 'MARKUP' });
      });
    });
    setTraceMode(false);
    w.log('Trace annotations promoted to layer MARKUP.', 'muted');
  }

  /* ================= Canvas Overlay Drawing (Quick Measure, Trace Tint, Cursor Badge) ================= */
  const BADGES = {
    MOVE: 'MOVE', COPY: 'COPY', ROTATE: 'ROT', SCALE: 'SCALE', MIRROR: 'MIR', ERASE: '✕',
    TRIM: 'TRIM', EXTEND: 'EXT', OFFSET: 'OFF', FILLET: 'FILLET', CHAMFER: 'CHAM',
    QUICKMEASURE: 'MEAS', DIM: 'DIM', LINE: 'LINE', CIRCLE: 'CIR', ARC: 'ARC', RECTANG: 'REC',
  };

  /* ================= Auto Editable Dimensions ================= */
  let lastInstantBoxes = [];

  function isOrthoRect(e) {
    if (!e || e.type !== 'pline' || !e.closed || !e.pts || e.pts.length !== 4) return false;
    for (let k = 0; k < 4; k++) {
      const a = e.pts[(k + 3) % 4], b = e.pts[k], c = e.pts[(k + 1) % 4];
      const v1x = b.x - a.x, v1y = b.y - a.y, v2x = c.x - b.x, v2y = c.y - b.y;
      const l1 = Math.hypot(v1x, v1y), l2 = Math.hypot(v2x, v2y);
      if (l1 < 1e-6 || l2 < 1e-6) return false;
      if (Math.abs(v1x * v2x + v1y * v2y) > 1e-4 * l1 * l2) return false;
    }
    return true;
  }

  function computeInstantDims(e, st, isPreview) {
    if (!e || e.type === 'dim') return [];
    const fmt = (v) => (typeof Ent !== 'undefined' && Ent.fmt ? Ent.fmt(v) : Number(v).toFixed(2));
    const w2s = st.w2s;
    const out = [];

    if (e.type === 'line') {
      const len = Math.hypot(e.x2 - e.x1, e.y2 - e.y1);
      if (len < 1e-7) return [];
      const sa = w2s(P(e.x1, e.y1)), sb = w2s(P(e.x2, e.y2));
      const sd = Math.hypot(sb.x - sa.x, sb.y - sa.y);
      const ux = sd > 1 ? (sb.x - sa.x) / sd : 1, uy = sd > 1 ? (sb.y - sa.y) / sd : 0;
      let nx = -uy, ny = ux;
      if (ny > 0.25) { nx = -nx; ny = -ny; }
      const off = 24;
      const a2 = { x: sa.x + nx * off, y: sa.y + ny * off };
      const b2 = { x: sb.x + nx * off, y: sb.y + ny * off };
      out.push({
        id: e.id, kind: 'len', tag: 'L', text: `L ${fmt(len)}`, rawVal: len,
        sx: (a2.x + b2.x) / 2, sy: (a2.y + b2.y) / 2,
        lines: [[sa, a2], [sb, b2], [a2, b2]], isPreview,
      });
      const ang = ((G.deg(Math.atan2(e.y2 - e.y1, e.x2 - e.x1)) % 360) + 360) % 360;
      const along = Math.min(34, Math.max(18, sd * 0.4));
      out.push({
        id: e.id, kind: 'ang', tag: '∠', text: `${ang.toFixed(1)}°`, rawVal: ang,
        sx: sa.x + ux * along - nx * 20, sy: sa.y + uy * along - ny * 20,
        lines: [[sa, { x: sa.x + 26, y: sa.y }]], isPreview,
      });
      return out;
    }

    if (e.type === 'circle') {
      if (!(e.r > 1e-7)) return [];
      const sc = w2s(P(e.cx, e.cy)), sr = e.r * st.MAP.s;
      const dist = Math.max(sr + 22, 34), k = 0.70710678;
      out.push({
        id: e.id, kind: 'dia', tag: 'Ø', text: `Ø${fmt(e.r * 2)}`, rawVal: e.r * 2,
        sx: sc.x + dist * k, sy: sc.y - dist * k,
        lines: [[{ x: sc.x + sr * k, y: sc.y - sr * k }, { x: sc.x + dist * k, y: sc.y - dist * k }]], isPreview,
      });
      out.push({
        id: e.id, kind: 'rad', tag: 'R', text: `R${fmt(e.r)}`, rawVal: e.r,
        sx: sc.x + dist * k, sy: sc.y + dist * k,
        lines: [[sc, { x: sc.x + dist * k, y: sc.y + dist * k }]], isPreview,
      });
      return out;
    }

    if (e.type === 'arc') {
      if (!(e.r > 1e-7)) return [];
      const am = e.a1 + G.arcSpan(e.a1, e.a2) / 2;
      const ep = G.polar(P(e.cx, e.cy), am, e.r);
      const sc = w2s(P(e.cx, e.cy)), sep = w2s(ep);
      const sd = Math.hypot(sep.x - sc.x, sep.y - sc.y);
      const ux = sd > 1 ? (sep.x - sc.x) / sd : 1, uy = sd > 1 ? (sep.y - sc.y) / sd : 0;
      const rx = sep.x + ux * 26, ry = sep.y + uy * 26;
      out.push({
        id: e.id, kind: 'rad', tag: 'R', text: `R${fmt(e.r)}`, rawVal: e.r,
        sx: rx, sy: ry, lines: [[sc, { x: rx, y: ry }]], isPreview,
      });
      out.push({
        id: e.id, kind: 'dia', tag: 'Ø', text: `Ø${fmt(e.r * 2)}`, rawVal: e.r * 2,
        sx: rx, sy: ry + (uy >= 0 ? 22 : -22), lines: [], isPreview,
      });
      return out;
    }

    if (e.type === 'pline' && e.pts && e.pts.length >= 2) {
      if (isOrthoRect(e)) {
        const pts = e.pts;
        const rc = {
          x: (pts[0].x + pts[2].x) / 2,
          y: (pts[0].y + pts[2].y) / 2,
        };
        const rcs = w2s(rc);
        const wVal = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        const hVal = Math.hypot(pts[2].x - pts[1].x, pts[2].y - pts[1].y);
        const placeEdge = (pA, pB, kind, tag, val) => {
          const sa = w2s(pA), sb = w2s(pB);
          const midx = (sa.x + sb.x) / 2, midy = (sa.y + sb.y) / 2;
          const dx = sb.x - sa.x, dy = sb.y - sa.y, sd = Math.hypot(dx, dy);
          if (sd < 1e-3) return;
          let nx = -dy / sd, ny = dx / sd;
          if (nx * (midx - rcs.x) + ny * (midy - rcs.y) < 0) { nx = -nx; ny = -ny; }
          const off = 24;
          const a2 = { x: sa.x + nx * off, y: sa.y + ny * off };
          const b2 = { x: sb.x + nx * off, y: sb.y + ny * off };
          out.push({
            id: e.id, kind, tag, text: `${tag} ${fmt(val)}`, rawVal: val,
            sx: (a2.x + b2.x) / 2, sy: (a2.y + b2.y) / 2,
            lines: [[sa, a2], [sb, b2], [a2, b2]], isPreview,
          });
        };
        // Pick visually lower horizontal-pair edge for Width, visually right vertical-pair edge for Height
        const s01y = (w2s(pts[0]).y + w2s(pts[1]).y) / 2;
        const s23y = (w2s(pts[2]).y + w2s(pts[3]).y) / 2;
        if (s01y >= s23y) placeEdge(pts[0], pts[1], 'rectW', 'W', wVal);
        else placeEdge(pts[2], pts[3], 'rectW', 'W', wVal);

        const s12x = (w2s(pts[1]).x + w2s(pts[2]).x) / 2;
        const s30x = (w2s(pts[3]).x + w2s(pts[0]).x) / 2;
        if (s12x >= s30x) placeEdge(pts[1], pts[2], 'rectH', 'H', hVal);
        else placeEdge(pts[3], pts[0], 'rectH', 'H', hVal);
        return out;
      }

      const n = e.closed ? e.pts.length : e.pts.length - 1;
      const limit = Math.min(n, 10);
      for (let i = 0; i < limit; i++) {
        const a = e.pts[i], b = e.pts[(i + 1) % e.pts.length];
        const len = Math.hypot(b.x - a.x, b.y - a.y);
        if (len < 1e-7) continue;
        const sa = w2s(a), sb = w2s(b), sd = Math.hypot(sb.x - sa.x, sb.y - sa.y);
        if (sd < 18) continue;
        const ux = (sb.x - sa.x) / sd, uy = (sb.y - sa.y) / sd;
        let nx = -uy, ny = ux;
        if (ny > 0.25) { nx = -nx; ny = -ny; }
        const off = 20;
        const a2 = { x: sa.x + nx * off, y: sa.y + ny * off };
        const b2 = { x: sb.x + nx * off, y: sb.y + ny * off };
        out.push({
          id: e.id, kind: 'segLen', segIdx: i, tag: 'L', text: fmt(len), rawVal: len,
          sx: (a2.x + b2.x) / 2, sy: (a2.y + b2.y) / 2,
          lines: [[sa, a2], [sb, b2], [a2, b2]], isPreview,
        });
      }
      return out;
    }
    return out;
  }

  function parseInstantDimInput(hit, raw) {
    if (!hit || raw == null) return null;
    let s = String(raw).trim();
    if (!s) return null;
    if (hit.kind === 'rad') s = s.replace(/^R\s*/i, '');
    else if (hit.kind === 'dia') s = s.replace(/^(?:%%c|[Ø⌀])\s*/i, '');
    else if (hit.kind === 'ang') s = s.replace(/\s*°$/, '');
    else s = s.replace(/^[LWH]\s*/i, '');
    s = s.trim();
    const re = hit.kind === 'ang' ? /^[-+]?(?:\d+(?:\.\d*)?|\.\d+)$/ : /^[+]?(?:\d+(?:\.\d*)?|\.\d+)$/;
    if (!re.test(s)) return null;
    const v = parseFloat(s);
    if (!Number.isFinite(v)) return null;
    if (hit.kind !== 'ang' && v <= 1e-6) return null;
    return v;
  }

  function resizedEntityForInstantDim(e, hit, val) {
    if (!e || !hit || !Number.isFinite(val)) return null;
    if (hit.kind !== 'ang' && val <= 1e-6) return null;
    const next = typeof Ent !== 'undefined' && Ent.clone ? Ent.clone(e) : JSON.parse(JSON.stringify(e));
    if (next.type === 'line') {
      const dx = next.x2 - next.x1, dy = next.y2 - next.y1;
      const curLen = Math.hypot(dx, dy);
      if (hit.kind === 'len') {
        const ux = curLen > 1e-9 ? dx / curLen : 1, uy = curLen > 1e-9 ? dy / curLen : 0;
        next.x2 = next.x1 + ux * val;
        next.y2 = next.y1 + uy * val;
        return next;
      }
      if (hit.kind === 'ang') {
        const r = G.rad(val);
        next.x2 = next.x1 + Math.cos(r) * curLen;
        next.y2 = next.y1 + Math.sin(r) * curLen;
        return next;
      }
    }
    if ((next.type === 'circle' || next.type === 'arc') && (hit.kind === 'rad' || hit.kind === 'dia')) {
      next.r = hit.kind === 'dia' ? val / 2 : val;
      return next;
    }
    if (next.type === 'pline' && next.pts && next.pts.length >= 2) {
      if (hit.kind === 'rectW' && next.pts.length === 4) {
        const p0 = next.pts[0], p1 = next.pts[1];
        const cur = Math.hypot(p1.x - p0.x, p1.y - p0.y);
        if (cur < 1e-9) return null;
        const dx = ((p1.x - p0.x) / cur) * (val - cur), dy = ((p1.y - p0.y) / cur) * (val - cur);
        next.pts[1].x += dx; next.pts[1].y += dy;
        next.pts[2].x += dx; next.pts[2].y += dy;
        return next;
      }
      if (hit.kind === 'rectH' && next.pts.length === 4) {
        const p0 = next.pts[0], p3 = next.pts[3];
        const cur = Math.hypot(p3.x - p0.x, p3.y - p0.y);
        if (cur < 1e-9) return null;
        const dx = ((p3.x - p0.x) / cur) * (val - cur), dy = ((p3.y - p0.y) / cur) * (val - cur);
        next.pts[2].x += dx; next.pts[2].y += dy;
        next.pts[3].x += dx; next.pts[3].y += dy;
        return next;
      }
      if (hit.kind === 'segLen' && hit.segIdx != null && next.pts[hit.segIdx]) {
        const a = next.pts[hit.segIdx], b = next.pts[(hit.segIdx + 1) % next.pts.length];
        const cur = Math.hypot(b.x - a.x, b.y - a.y);
        const ux = cur > 1e-9 ? (b.x - a.x) / cur : 1, uy = cur > 1e-9 ? (b.y - a.y) / cur : 0;
        b.x = a.x + ux * val;
        b.y = a.y + uy * val;
        return next;
      }
    }
    return null;
  }

  function hitInstantDim(sx, sy) {
    for (let i = lastInstantBoxes.length - 1; i >= 0; i--) {
      const b = lastInstantBoxes[i];
      if (!b.isPreview && Math.abs(sx - b.sx) <= b.w / 2 + 3 && Math.abs(sy - b.sy) <= b.h / 2 + 3) return b;
    }
    return null;
  }

  function drawOverlay(ctx, st) {
    lastInstantBoxes = [];
    if (traceActive) {
      ctx.save();
      ctx.fillStyle = 'rgba(38, 128, 235, 0.06)';
      ctx.fillRect(0, 0, st.W, st.H);
      ctx.strokeStyle = 'rgba(79, 195, 247, 0.45)';
      ctx.lineWidth = 4;
      ctx.strokeRect(2, 2, st.W - 4, st.H - 4);
      ctx.restore();
    }

    if (qmActive && st.mouse.inside) {
      const a = st.s2w(0, st.H), b = st.s2w(st.W, 0);
      const vr = { x1: a.x, y1: a.y, x2: b.x, y2: b.y };
      const entsArr = st.ents();
      const qmKey = `${st.cursor.x.toFixed(4)}|${st.cursor.y.toFixed(4)}|${st.MAP.s.toFixed(4)}|${entsArr.length}|${vr.x1.toFixed(2)},${vr.y1.toFixed(2)}`;
      if (!lastQM || lastQM._key !== qmKey) {
        const vis = entsArr.filter(st.isVisible);
        lastQM = rayHits(st.cursor, vis, vr);
        lastQM._key = qmKey;
      }
      const drawBadge = (text, sx, sy, bg = 'rgba(24,30,38,0.9)', fg = '#f2c66d') => {
        ctx.font = '600 11.5px "Segoe UI", Arial, sans-serif';
        const tw = ctx.measureText(text).width + 10;
        ctx.fillStyle = bg; ctx.fillRect(sx - tw / 2, sy - 9, tw, 18);
        ctx.strokeStyle = fg; ctx.lineWidth = 1; ctx.strokeRect(sx - tw / 2, sy - 9, tw, 18);
        ctx.fillStyle = fg; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(text, sx, sy);
        ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
      };
      const cs = st.w2s(lastQM.origin);
      const drawRay = (hit, pOther) => {
        if (!hit) return;
        const hs = st.w2s(hit.pt);
        ctx.save();
        ctx.strokeStyle = '#ffad33'; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(cs.x, cs.y); ctx.lineTo(hs.x, hs.y); ctx.stroke();
        // tick at boundary
        ctx.beginPath(); ctx.arc(hs.x, hs.y, 3, 0, Math.PI * 2); ctx.fillStyle = '#ffad33'; ctx.fill();
        const midx = (cs.x + hs.x) / 2, midy = (cs.y + hs.y) / 2;
        if (Math.hypot(hs.x - cs.x, hs.y - cs.y) > 26) drawBadge(Ent.fmt(hit.t), midx, midy);
        ctx.restore();
      };
      drawRay(lastQM.left); drawRay(lastQM.right);
      drawRay(lastQM.up); drawRay(lastQM.down);

      // Draw orthogonal corner 90-degree green squares
      for (const c of lastQM.orthoCorners) {
        const sp = st.w2s(c.p), sz = 9;
        ctx.save();
        ctx.strokeStyle = '#3fd36b'; ctx.lineWidth = 1.6;
        ctx.strokeRect(sp.x - sz / 2, sp.y - sz / 2, sz, sz);
        ctx.restore();
      }

      // Near hovered segment/circle/arc info
      const n = lastQM.nearObj;
      if (n && n.d * st.MAP.s < 28) {
        if (n.kind === 'seg') {
          const sa = st.w2s(n.a), sb = st.w2s(n.b);
          ctx.save();
          ctx.strokeStyle = '#6ec6ff'; ctx.lineWidth = 2.5;
          ctx.beginPath(); ctx.moveTo(sa.x, sa.y); ctx.lineTo(sb.x, sb.y); ctx.stroke();
          drawBadge(`L ${Ent.fmt(n.len)}  ∠${n.ang.toFixed(1)}°`, (sa.x + sb.x) / 2, (sa.y + sb.y) / 2 - 14, 'rgba(20,30,44,0.92)', '#6ec6ff');
          ctx.restore();
        } else if (n.kind === 'circle' || n.kind === 'arc') {
          const sc = st.w2s(P(n.cx, n.cy));
          drawBadge(`R ${Ent.fmt(n.r)}  (Ø ${Ent.fmt(n.r * 2)})`, sc.x, sc.y - 16, 'rgba(20,30,44,0.92)', '#6ec6ff');
        }
      }
    }

    // Auto Editable Dimensions (shown only when AD toggle is ON)
    if (!qmActive && st.S && st.S.autoDim) {
      const boxes = [];
      if (st.cmd && st.mouse.inside && Array.isArray(st.previewEnts) && st.previewEnts.length) {
        const cap = Math.min(st.previewEnts.length, 4);
        for (let i = 0; i < cap; i++) boxes.push(...computeInstantDims(st.previewEnts[i], st, true));
      } else if (!st.cmd) {
        const all = typeof st.ents === 'function' ? st.ents() : [];
        const idOrder = [];
        const seen = new Set();
        if (st.selection && st.selection.size <= 20) {
          for (const id of st.selection) if (!seen.has(id)) { seen.add(id); idOrder.push(id); }
        }
        if (st.autoDimIds) {
          for (const id of st.autoDimIds) if (!seen.has(id)) { seen.add(id); idOrder.push(id); }
        }
        if (idOrder.length) {
          const want = new Set(idOrder.slice(0, 12));
          for (const e of all) {
            if (e && want.has(e.id) && (!st.isVisible || st.isVisible(e))) {
              boxes.push(...computeInstantDims(e, st, false));
            }
          }
        }
      }

      if (boxes.length) {
        const light = st.S && st.S.uiMode === 'light';
        ctx.save();
        ctx.font = '600 11px "Segoe UI", Arial, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const rr = (x, y, w, h, r) => {
          ctx.beginPath();
          if (ctx.roundRect) ctx.roundRect(x, y, w, h, r);
          else ctx.rect(x, y, w, h);
        };
        for (const b of boxes) {
          b.w = Math.ceil(ctx.measureText(b.text).width) + 12;
          b.h = 19;
          const hover = !b.isPreview && st.mouse && st.mouse.inside
            && Math.abs(st.mouse.sx - b.sx) <= b.w / 2 + 3 && Math.abs(st.mouse.sy - b.sy) <= b.h / 2 + 3;
          if (b.lines && b.lines.length) {
            ctx.strokeStyle = hover ? '#ffd43b' : (b.isPreview ? 'rgba(116, 192, 252, 0.55)' : 'rgba(77, 171, 247, 0.65)');
            ctx.lineWidth = 1;
            ctx.beginPath();
            for (const [p1, p2] of b.lines) { ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); }
            ctx.stroke();
          }
          const bx = b.sx - b.w / 2, by = b.sy - b.h / 2;
          rr(bx, by, b.w, b.h, 4);
          ctx.fillStyle = hover
            ? 'rgba(25, 113, 194, 0.96)'
            : (light ? 'rgba(255, 255, 255, 0.95)' : (b.isPreview ? 'rgba(22, 33, 48, 0.88)' : 'rgba(20, 32, 49, 0.94)'));
          ctx.fill();
          ctx.strokeStyle = hover ? '#ffd43b' : (light ? '#1971c2' : '#4dabf7');
          ctx.lineWidth = hover ? 1.6 : 1;
          ctx.stroke();
          ctx.fillStyle = hover ? '#ffffff' : (light ? '#0f172a' : '#e7f5ff');
          ctx.fillText(b.text, b.sx, b.sy + 0.5);
          if (!b.isPreview) lastInstantBoxes.push(b);
        }
        ctx.restore();
      }
    }

    // Compact AutoCAD-style action badge beside crosshair
    if (st.cmd && st.mouse.inside) {
      const tag = BADGES[st.cmd.name];
      if (tag && st.cmd.name !== 'GRIP') {
        ctx.save();
        ctx.font = '700 9.5px "Segoe UI", Arial, sans-serif';
        const tw = ctx.measureText(tag).width + 8;
        const bx = st.mouse.sx - tw - 12, by = st.mouse.sy - 20;
        ctx.fillStyle = 'rgba(30, 38, 48, 0.9)';
        ctx.strokeStyle = '#6ec6ff'; ctx.lineWidth = 1;
        ctx.fillRect(bx, by, tw, 15); ctx.strokeRect(bx, by, tw, 15);
        ctx.fillStyle = '#e8f1ff'; ctx.fillText(tag, bx + 4, by + 11);
        ctx.restore();
      }
    }
  }

  function onMove(sx, sy, hoverGrip, hoverId) {
    if (hoverGrip && !(W() && W().busy)) {
      const key = `${hoverGrip.id}:${hoverGrip.index}`;
      if (key !== activeGripKey) {
        clearTimeout(gripHoverTimer);
        clearTimeout(gripCloseTimer);
        activeGripKey = key;
        gripHoverTimer = setTimeout(() => showGripMenuAt(hoverGrip), 220);
      }
    } else if (activeGripKey) {
      clearTimeout(gripHoverTimer);
      gripHoverTimer = null;
      const gm = $('#gripMenu');
      if (gm && gm.style.display === 'block') {
        if (!gripCloseTimer) gripCloseTimer = setTimeout(hideGripMenu, 200);
      } else {
        activeGripKey = null;
      }
    }
  }

  /* ================= Init & Command Registration ================= */
  /* commands.js declares `const Commands` at script level — not a window property — so test the
     binding itself (checking window.Commands kept this whole module switched off). */
  if (hasDOM && typeof Commands !== 'undefined' && Commands.defs) {
    Object.assign(Commands.defs, {
      START: [function* () { openStartTab(); }, 'Open the Start tab (templates & recent files)'],
      SELECTIONCYCLING: [function* (api) { api.S.selCycling = !api.S.selCycling; W().refreshAll(); api.log(`Selection Cycling is ${api.S.selCycling ? 'ON — clicking overlapping objects lists them to choose from' : 'OFF'}.`, 'muted'); }, 'Toggle selection cycling for overlapping objects'],
      QUICKMEASURE: [QUICKMEASURE, 'Live Quick Measure hover dimensions and angles'],
      DIM: [Commands.inPlan(DIM), 'Smart Dimension: automatically creates linear, aligned, radius or diameter dimensions'],
      // COUNT (smart.js) counts on the command line; COUNTLIST opens the Count palette, as in AutoCAD.
      COUNTLIST: [function* () { openCountPalette(); }, 'Open the Count palette to inspect and select block instances'],
      ACTIVITYINSIGHTS: [function* () { openActivityInsights(); }, 'Open Activity Insights timeline for the drawing'],
      TRACE: [function* () { setTraceMode(true); }, 'Open a translucent Trace overlay to add review markups'],
      TRACECLOSE: [function* () { setTraceMode(false); }, 'Close the Trace overlay'],
      USERGUIDE: [function* () { W().openUserGuide(); }, 'Open the complete Cadora User Guide'],
    });
    // SC stays SCALE (the standard alias); no alias may replace an existing one.
    Object.assign(Commands.aliases, {
      QM: 'QUICKMEASURE', ACTINSIGHTS: 'ACTIVITYINSIGHTS', TRCLOSE: 'TRACECLOSE', STARTTAB: 'START', GUIDE: 'USERGUIDE',
    });
    // DIM is the Smart Dimension command (it was an alias of DIMLINEAR).
    delete Commands.aliases.DIM;

    setTimeout(() => {
      if ($('#tracePromote')) $('#tracePromote').onclick = promoteTraceToMarkup;
      if ($('#traceCloseBtn')) $('#traceCloseBtn').onclick = () => setTraceMode(false);
      if ($('#actFilter')) $('#actFilter').oninput = refreshActivityPalette;
      if ($('#actClear')) $('#actClear').onclick = () => { if (W() && W().doc) { W().doc.activityLog = []; refreshActivityPalette(); } };
      // Capture phase: a click elsewhere closes the menus BEFORE the canvas handles it, so the
      // canvas click that opens the selection-cycling list is not closed again by the same event.
      document.addEventListener('pointerdown', (ev) => {
        if (!ev.target.closest('#selCycle')) hideSelCycle();
        if (!ev.target.closest('#gripMenu')) hideGripMenu();
      }, true);
      logActivity('Opened', (W() && W().fileName) || 'Drawing1');
    }, 0);
  }

  return {
    rayHits, openStartTab, closeStartTab, recordRecentDoc,
    pickCycle, hideSelCycle, onMove, hideGripMenu,
    openCountPalette, refreshCountPalette,
    openActivityInsights, logActivity,
    setTraceMode, drawOverlay,
    hitInstantDim, parseInstantDimInput, resizedEntityForInstantDim, computeInstantDims,
  };
})();

// Published for app.js, which checks window.CadoraUX (a top-level const is not a window property).
if (typeof window !== 'undefined') window.CadoraUX = CadoraUX;
