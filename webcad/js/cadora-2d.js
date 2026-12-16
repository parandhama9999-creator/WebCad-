// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Cadora — complete 2D AutoCAD command parity module:
 * Selection & Drawing Aids, Annotation/Hatch/Table/Dimension helpers,
 * Viewport Layers, Blocks/Attributes/Xrefs, Hyperlinks, Database info,
 * and remaining hyphenated -CMD CLI variants. */
'use strict';

(() => {
  const P = (x, y) => ({ x, y });
  const req = (type, prompt, extra) => ({ type, prompt, ...(extra || {}) });
  const isPt = (v) => v && typeof v.x === 'number' && typeof v.y === 'number';
  const opt = (v) => (v && typeof v === 'object' && v.option) || null;
  const sel = (api, prompt = 'Select objects') => Commands.selectObjects(api, prompt);
  const W = () => (typeof window !== 'undefined' && window.WebCAD) || { doc: { entities: [], layers: [{ name: '0' }], blocks: {}, layouts: [] }, refreshAll: () => {} };
  const delegate = (target) => function* (api, preset) {
    const def = Commands.defs[target];
    if (def && def[0]) yield* def[0](api, preset);
    else if (api.startCommand) api.startCommand(target);
  };

  /* ---------------- Selection & Drawing Aids ---------------- */
  function* SELECT(api) {
    const ids = yield* sel(api, 'Select objects');
    if (!ids) return;
    if (api.setSelection) api.setSelection(ids);
    api.log(`${ids.length} object(s) selected.`);
  }

  function* ISODRAFT(api) {
    const cur = api.S.isoplane || 'Orthographic';
    const k = yield req('keyword', `Current isometric plane: ${cur}  Enter an option [Left/Top/Right/Orthographic] <Top>`, { options: ['Left', 'Top', 'Right', 'Orthographic'], default: { option: 'Top' } });
    const o = opt(k) || 'Top';
    if (o === 'Orthographic') {
      api.S.isoplane = null;
      api.log('Isometric drafting: OFF (Orthographic).');
    } else {
      api.S.isoplane = o.toLowerCase();
      api.S.ortho = true;
      api.log(`Isometric drafting: ${o} isoplane (Ortho ON).`);
    }
  }

  function* APERTURE(api) {
    const cur = api.S.aperture || 12;
    const v = yield req('number', `Object snap target height (1-50 pixels) <${cur}>`, { default: cur });
    if (typeof v !== 'number' || !isFinite(v)) return;
    const px = Math.max(1, Math.min(50, Math.round(v)));
    api.S.aperture = px;
    api.log(`APERTURE set to ${px} px.`);
  }

  /* ---------------- Modify, Layers & Space ---------------- */
  function* COPYTOLAYER(api) {
    const ids = yield* sel(api, 'Select objects to copy to another layer');
    if (!ids) return;
    const layers = api.allLayers ? api.allLayers() : [];
    const cur = api.currentLayer ? api.currentLayer() : '0';
    const r = yield req('string', `Enter destination layer name <${cur}>`, { default: cur });
    const nm = String(r || cur).trim();
    if (!nm) return;
    const hit = layers.find((l) => l.name.toUpperCase() === nm.toUpperCase());
    const dest = hit ? hit.name : (api.addLayer ? api.addLayer(nm).name : nm);
    const base = yield req('point', 'Specify base point or [Displacement] <0,0>', { default: P(0, 0), options: ['Displacement'] });
    let dx = 0, dy = 0;
    if (opt(base) === 'Displacement') {
      const d = yield req('point', 'Specify displacement <0,0>', { default: P(0, 0) });
      if (isPt(d)) { dx = d.x; dy = d.y; }
    } else if (isPt(base)) {
      const p2 = yield req('point', 'Specify second point <use base point>', { base, default: base });
      if (isPt(p2)) { dx = p2.x - base.x; dy = p2.y - base.y; }
    }
    for (const id of ids) {
      const e = Ent.transform(api.get(id), G.mTranslate(dx, dy));
      delete e.id;
      e.layer = dest;
      api.add(e);
    }
    api.log(`${ids.length} object(s) copied to layer "${dest}".`);
  }

  function* CHSPACE(api) {
    const d = W().doc || {};
    const vp = api.currentViewport ? api.currentViewport() : null;
    if (!vp && !api.inLayout()) { api.log('CHSPACE works in a layout or through a layout viewport.'); return; }
    const ids = yield* sel(api, 'Select objects to move between model space and paper space');
    if (!ids) return;
    const layouts = api.allLayouts ? api.allLayouts() : (d.layouts || []);
    const L = (api.currentLayout && api.currentLayout()) || (vp && layouts.find((l) => (l.ents || []).some((e) => e.id === vp.id))) || layouts[0];
    if (!vp && (!L || !Array.isArray(L.ents))) { api.log('No paper-space layout available.'); return; }
    let moved = 0;
    if (api.inLayout()) {
      const v0 = (L && L.ents || []).find((e) => e.type === 'vport');
      const k = v0 && v0.k ? v0.k : 1;
      const cx = v0 ? (v0.x1 + v0.x2) / 2 : 0, cy = v0 ? (v0.y1 + v0.y2) / 2 : 0;
      const vx = v0 && v0.cx != null ? v0.cx : 0, vy = v0 && v0.cy != null ? v0.cy : 0;
      for (const id of ids) {
        const e = api.get(id);
        if (!e || e.type === 'vport') continue;
        api.remove(id);
        let t = Ent.transform(e, G.mTranslate(vx - cx, vy - cy));
        t = Ent.transform(t, G.mScale(P(vx, vy), 1 / k));
        delete t.id;
        if (Array.isArray(d.entities)) d.entities.push({ ...t, id: d.nextId ? d.nextId++ : Math.floor(Math.random() * 1e6) });
        moved++;
      }
      api.markDirty();
      api.log(`${moved} object(s) moved to model space.`);
    } else {
      const k = vp.k || 1, cx = (vp.x1 + vp.x2) / 2, cy = (vp.y1 + vp.y2) / 2;
      const vx = vp.cx || 0, vy = vp.cy || 0;
      for (const id of ids) {
        const e = api.get(id);
        if (!e) continue;
        api.remove(id);
        let t = Ent.transform(e, G.mScale(P(vx, vy), k));
        t = Ent.transform(t, G.mTranslate(cx - vx, cy - vy));
        delete t.id;
        L.ents.push({ ...t, id: d.nextId ? d.nextId++ : Math.floor(Math.random() * 1e6) });
        moved++;
      }
      api.markDirty();
      api.log(`${moved} object(s) moved to paper space.`);
    }
  }

  function* CUTBASE(api) {
    const ids = yield* sel(api, 'Select objects to cut with base point');
    if (!ids) return;
    const base = yield req('point', 'Specify base point');
    if (!isPt(base)) return;
    const ents = ids.map((id) => Ent.transform(api.get(id), G.mTranslate(-base.x, -base.y)));
    if (api.setClipboard) api.setClipboard(ents);
    for (const id of ids) api.remove(id);
    api.log(`${ids.length} object(s) cut to clipboard.`);
  }

  function* REVCLOUDPROPERTIES(api) {
    const r = yield req('entity', 'Select a revision cloud');
    if (!r || !r.id) return;
    const e = api.get(r.id);
    if (!e || e.type !== 'pline') { api.log('Select a revision cloud polyline.'); return; }
    const arcLen = yield req('distance', `Specify new approximate chord length <${Ent.fmt(api.S.revArc || 10)}>`, { default: api.S.revArc || 10 });
    if (typeof arcLen !== 'number' || arcLen <= 0) return;
    api.S.revArc = arcLen;
    const pts = e.pts || [], out = [], bul = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      if (!e.closed && i === pts.length - 1) { out.push(P(a.x, a.y)); bul.push(0); break; }
      const d = G.dist(a, b), n = Math.max(1, Math.round(d / arcLen));
      for (let j = 0; j < n; j++) {
        out.push(G.lerp(a, b, j / n));
        bul.push(0.5);
      }
    }
    api.replace(e.id, { ...e, pts: out, bulges: bul });
    api.log(`Revision cloud updated (${out.length} arcs, chord ${Ent.fmt(arcLen)}).`);
  }

  /* ---------------- Annotation, Hatch, Table & Dimensions ---------------- */
  function* TEXTALIGN(api) {
    const ids = yield* sel(api, 'Select text objects to align');
    if (!ids) return;
    const ts = ids.map((id) => api.get(id)).filter((e) => e && (e.type === 'text' || e.type === 'mtext'));
    if (ts.length < 2) { api.log('Select at least 2 text/mtext objects.'); return; }
    const k = yield req('keyword', 'Align text [Left/Center/Right/Vertical/Horizontal] <Vertical>', { options: ['Left', 'Center', 'Right', 'Vertical', 'Horizontal'], default: { option: 'Vertical' } });
    const o = opt(k) || 'Vertical';
    const ref = ts[0];
    for (const t of ts) {
      if (o === 'Horizontal') api.replace(t.id, { ...t, y: ref.y });
      else api.replace(t.id, { ...t, x: ref.x, ...(o === 'Left' || o === 'Center' || o === 'Right' ? { align: o.toLowerCase() } : {}) });
    }
    api.log(`${ts.length} text object(s) aligned (${o}).`);
  }

  function* ARCTEXT(api) {
    const r = yield req('entity', 'Select an arc for arc-aligned text');
    if (!r || !r.id) return;
    const e = api.get(r.id);
    if (!e || e.type !== 'arc') { api.log('Select an arc.'); return; }
    const txt = String((yield req('string', 'Enter arc-aligned text')) || '').trim();
    if (!txt) return;
    const h = yield req('distance', `Text height <${Ent.fmt(api.S.textHeight || 2.5)}>`, { default: api.S.textHeight || 2.5 });
    const th = typeof h === 'number' && h > 0 ? h : (api.S.textHeight || 2.5);
    const span = G.arcSpan(e.a1, e.a2), n = txt.length;
    const created = [];
    for (let i = 0; i < n; i++) {
      const f = n === 1 ? 0.5 : (i + 0.5) / n;
      const ang = e.a1 + span * (1 - f);
      const pos = G.polar(P(e.cx, e.cy), ang, e.r + th * 0.3);
      const t = api.add({ type: 'text', x: pos.x, y: pos.y, h: th, rot: ang - Math.PI / 2, text: txt[i], align: 'center', layer: e.layer });
      if (t && t.id) created.push(t.id);
    }
    if (api.groups && api.setGroup && created.length) {
      let idx = 1; while (api.groups()['*AT' + idx]) idx++;
      api.setGroup('*AT' + idx, created);
    }
    api.log(`ARCTEXT: placed ${created.length} character(s) along arc.`);
  }

  function* UPDATEFIELD(api) {
    const ids = yield req('select', 'Select fields to update or <all>');
    const src = ids && ids.length ? ids.map((id) => api.get(id)).filter(Boolean) : (api.allEntities ? api.allEntities() : []);
    let n = 0;
    for (const e of src) {
      if (e && e.field) { api.replace(e.id, { ...e, _tick: Date.now() }); n++; }
    }
    if (api.markDirty) api.markDirty();
    api.log(n ? `${n} field(s) updated.` : 'No field objects found.');
  }

  function* HATCHGENERATEBOUNDARY(api) {
    const ids = yield* sel(api, 'Select hatch objects');
    if (!ids) return;
    let n = 0;
    for (const id of ids) {
      const e = api.get(id);
      if (!e || e.type !== 'hatch' || !Array.isArray(e.loops)) continue;
      for (const loop of e.loops) {
        if (loop.length >= 3) {
          api.add({ type: 'pline', closed: true, pts: loop.map((p) => P(p.x, p.y)), layer: e.layer });
          n++;
        }
      }
    }
    api.log(n ? `Generated ${n} boundary polyline(s).` : 'No hatch boundaries found.');
  }

  function* HATCHSETBOUNDARY(api) {
    const hr = yield req('entity', 'Select hatch to redefine');
    if (!hr || !hr.id) return;
    const h = api.get(hr.id);
    if (!h || h.type !== 'hatch') { api.log('Select a hatch object.'); return; }
    const br = yield req('entity', 'Select closed boundary (polyline or circle)');
    if (!br || !br.id) return;
    const b = api.get(br.id);
    let loop = null;
    if (b && b.type === 'pline' && b.pts && b.pts.length >= 3) loop = b.pts.map((p) => P(p.x, p.y));
    else if (b && b.type === 'circle') loop = Array.from({ length: 48 }, (_, i) => G.polar(P(b.cx, b.cy), (i * G.TAU) / 48, b.r));
    if (!loop) { api.log('Boundary must be a closed polyline or circle.'); return; }
    api.replace(h.id, { ...h, loops: [loop] });
    api.log('Hatch boundary updated.');
  }

  function* HATCHSETORIGIN(api) {
    const hr = yield req('entity', 'Select hatch object');
    if (!hr || !hr.id) return;
    const h = api.get(hr.id);
    if (!h || h.type !== 'hatch') { api.log('Select a hatch object.'); return; }
    const pt = yield req('point', 'Specify new hatch origin point');
    if (!isPt(pt)) return;
    api.replace(h.id, { ...h, origin: P(pt.x, pt.y) });
    api.log(`Hatch origin set to (${Ent.fmt(pt.x)}, ${Ent.fmt(pt.y)}).`);
  }

  function* TABLEDIT(api) {
    const r = yield req('entity', 'Select a table object');
    if (!r || !r.id) return;
    const e = api.get(r.id);
    if (!e || e.type !== 'table' || !Array.isArray(e.data) || !e.data.length) { api.log('Select a table object.'); return; }
    const rowN = yield req('number', `Enter row number (1-${e.data.length}) <1>`, { default: 1 });
    const ri = Math.max(0, Math.min(e.data.length - 1, (Math.round(+rowN) || 1) - 1));
    const cols = Array.isArray(e.data[ri]) ? e.data[ri].length : 1;
    const colN = yield req('number', `Enter column number (1-${cols}) <1>`, { default: 1 });
    const ci = Math.max(0, Math.min(cols - 1, (Math.round(+colN) || 1) - 1));
    const cur = e.data[ri][ci] || '';
    const val = String((yield req('string', `Enter cell text <${cur}>`, { default: cur })) ?? cur);
    const data = e.data.map((row) => row.slice());
    data[ri][ci] = val;
    api.replace(e.id, { ...e, data });
    api.log(`Table cell (${ri + 1}, ${ci + 1}) updated.`);
  }

  function* MATCHCELL(api) {
    const r = yield req('entity', 'Select a table object');
    if (!r || !r.id) return;
    const e = api.get(r.id);
    if (!e || e.type !== 'table' || !Array.isArray(e.data) || !e.data.length) { api.log('Select a table object.'); return; }
    const sr = Math.max(0, Math.min(e.data.length - 1, (Math.round(+(yield req('number', `Source row (1-${e.data.length}) <1>`, { default: 1 }))) || 1) - 1));
    const sc = Math.max(0, Math.min(e.data[sr].length - 1, (Math.round(+(yield req('number', `Source column (1-${e.data[sr].length}) <1>`, { default: 1 }))) || 1) - 1));
    const tr = Math.max(0, Math.min(e.data.length - 1, (Math.round(+(yield req('number', `Destination row (1-${e.data.length}) <1>`, { default: 1 }))) || 1) - 1));
    const tc = Math.max(0, Math.min(e.data[tr].length - 1, (Math.round(+(yield req('number', `Destination column (1-${e.data[tr].length}) <1>`, { default: 1 }))) || 1) - 1));
    const data = e.data.map((row) => row.slice());
    data[tr][tc] = data[sr][sc];
    api.replace(e.id, { ...e, data });
    api.log(`Copied cell (${sr + 1},${sc + 1}) to (${tr + 1},${tc + 1}).`);
  }

  function* TINSERT(api) {
    const r = yield req('entity', 'Select a table object');
    if (!r || !r.id) return;
    const e = api.get(r.id);
    if (!e || e.type !== 'table' || !Array.isArray(e.data) || !e.data.length) { api.log('Select a table object.'); return; }
    const names = Object.keys(api.blocks ? api.blocks() : {}).filter((n) => !n.startsWith('*'));
    if (!names.length) { api.log('No blocks defined.'); return; }
    const nm = String((yield req('string', `Enter block name <${names[0]}>`, { default: names[0] })) || names[0]).trim();
    const hit = names.find((n) => n.toUpperCase() === nm.toUpperCase());
    if (!hit) { api.log(`Block "${nm}" not found.`); return; }
    const ri = Math.max(0, Math.min(e.data.length - 1, (Math.round(+(yield req('number', `Row (1-${e.data.length}) <1>`, { default: 1 }))) || 1) - 1));
    const ci = Math.max(0, Math.min(e.data[ri].length - 1, (Math.round(+(yield req('number', `Column (1-${e.data[ri].length}) <1>`, { default: 1 }))) || 1) - 1));
    const data = e.data.map((row) => row.slice());
    data[ri][ci] = `[Block: ${hit}]`;
    api.replace(e.id, { ...e, data });
    api.log(`Inserted block "${hit}" reference into table cell (${ri + 1},${ci + 1}).`);
  }

  function* DIMREGEN(api) {
    let n = 0;
    for (const e of (api.allEntities ? api.allEntities() : [])) {
      if (e && e.type === 'dim') { api.replace(e.id, { ...e }); n++; }
    }
    api.log(`DIMREGEN: regenerated ${n} dimension(s).`);
  }

  function* CENTERDISASSOCIATE(api) {
    const ids = yield* sel(api, 'Select center mark / centerline objects');
    if (!ids) return;
    let n = 0;
    for (const id of ids) {
      const e = api.get(id);
      if (e && e.centerAssoc) { delete e.centerAssoc; api.replace(id, e); n++; }
    }
    api.log(`${n} center object(s) disassociated.`);
  }

  function* CENTERREASSOCIATE(api) {
    const r = yield req('entity', 'Select center mark or centerline');
    if (!r || !r.id) return;
    const e = api.get(r.id);
    if (!e) return;
    const t = yield req('entity', 'Select circle, arc or line to associate');
    if (!t || !t.id) return;
    api.replace(e.id, { ...e, centerAssoc: t.id });
    api.log('Center object associated.');
  }

  /* ---------------- Viewports & Layers ---------------- */
  function* VPLAYER(api) {
    const vp = api.currentViewport ? api.currentViewport() : null;
    if (!vp) { api.log('VPLAYER requires an active layout viewport (MSPACE).'); return; }
    const k = yield req('keyword', 'Enter an option [?/Freeze/Thaw/Reset] <?>', { options: ['?', 'Freeze', 'Thaw', 'Reset'], default: { option: '?' } });
    const o = opt(k) || '?';
    vp.vpFrozen = Array.isArray(vp.vpFrozen) ? vp.vpFrozen.slice() : [];
    if (o === '?') {
      api.log(vp.vpFrozen.length ? `VP Frozen layers: ${vp.vpFrozen.join(', ')}` : 'No layers frozen in active viewport.');
      return;
    }
    if (o === 'Reset') {
      vp.vpFrozen = [];
      if (api.markDirty) api.markDirty();
      api.log('All viewport layer freezes cleared.');
      return;
    }
    const raw = String((yield req('string', `Enter layer name(s) to ${o.toLowerCase()} in active viewport`)) || '').trim();
    if (!raw) return;
    const names = raw.split(',').map((s) => s.trim()).filter(Boolean);
    const layers = api.allLayers ? api.allLayers() : [];
    for (const nm of names) {
      const hit = layers.find((l) => l.name.toUpperCase() === nm.toUpperCase());
      const canon = hit ? hit.name : nm;
      if (o === 'Freeze' && !vp.vpFrozen.some((x) => x.toUpperCase() === canon.toUpperCase())) vp.vpFrozen.push(canon);
      if (o === 'Thaw') vp.vpFrozen = vp.vpFrozen.filter((x) => x.toUpperCase() !== canon.toUpperCase());
    }
    if (api.markDirty) api.markDirty();
    api.log(`VPLAYER ${o}: ${names.join(', ')}.`);
  }

  function* LAYVPI(api) {
    const vp = api.currentViewport ? api.currentViewport() : null;
    const layouts = api.allLayouts ? api.allLayouts() : [];
    const r = yield req('entity', 'Select an object on the layer to isolate in active viewport');
    if (!r || !r.id) return;
    const e = api.get(r.id);
    if (!e) return;
    let count = 0;
    for (const L of layouts) {
      for (const v of (L.ents || [])) {
        if (v.type !== 'vport') continue;
        if (vp && v.id === vp.id) continue;
        v.vpFrozen = Array.isArray(v.vpFrozen) ? v.vpFrozen : [];
        if (!v.vpFrozen.includes(e.layer)) { v.vpFrozen.push(e.layer); count++; }
      }
    }
    if (api.markDirty) api.markDirty();
    api.log(`Layer "${e.layer}" frozen in ${count} other viewport(s).`);
  }

  /* ---------------- Blocks, Attributes & Xrefs ---------------- */
  function* MINSERT(api) {
    const names = Object.keys(api.blocks ? api.blocks() : {}).filter((n) => !n.startsWith('*')).sort();
    if (!names.length) { api.log('No blocks defined.'); return; }
    const r = yield req('string', `Enter block name <${names[0]}>`, { default: names[0] });
    const nm = names.find((n) => n.toUpperCase() === String(r || names[0]).trim().toUpperCase());
    if (!nm) { api.log('Block not found.'); return; }
    const pt = yield req('point', 'Specify insertion point');
    if (!isPt(pt)) return;
    const rows = Math.max(1, Math.round(+(yield req('number', 'Enter number of rows (---) <2>', { default: 2 })) || 2));
    const cols = Math.max(1, Math.round(+(yield req('number', 'Enter number of columns (|||) <2>', { default: 2 })) || 2));
    const dr = rows > 1 ? +(yield req('distance', 'Distance between rows <10>', { default: 10 })) || 10 : 0;
    const dc = cols > 1 ? +(yield req('distance', 'Distance between columns <10>', { default: 10 })) || 10 : 0;
    const added = [];
    for (let i = 0; i < rows; i++) {
      for (let j = 0; j < cols; j++) {
        const ins = api.add({ type: 'insert', name: nm, x: pt.x + j * dc, y: pt.y + i * dr, sx: 1, sy: 1, rot: 0 });
        if (ins && ins.id) added.push(ins.id);
      }
    }
    if (api.groups && api.setGroup && added.length > 1) {
      let idx = 1; while (api.groups()['*MI' + idx]) idx++;
      api.setGroup('*MI' + idx, added);
    }
    api.log(`MINSERT: inserted ${added.length} (${rows}×${cols}) instance(s) of "${nm}".`);
  }

  function* ATTREDEF(api) {
    const nm = String((yield req('string', 'Enter name of the block you wish to redefine')) || '').trim();
    if (!nm) return;
    const base = yield req('point', 'Specify insertion base point of new block');
    if (!isPt(base)) return;
    const ids = yield* sel(api, 'Select objects for new block definition');
    if (!ids) return;
    const ents = ids.map((id) => { const e = api.get(id); delete e.id; return e; });
    api.defineBlock(nm, { base: P(base.x, base.y), ents });
    for (const id of ids) api.remove(id);
    if (Commands.defs.ATTSYNC) yield* Commands.defs.ATTSYNC[0](api);
    api.log(`Block "${nm}" redefined.`);
  }

  function* ATTDISP(api) {
    const cur = api.S.attDisp || 'Normal';
    const k = yield req('keyword', `Enter attribute visibility setting [Normal/ON/OFF] <${cur}>`, { options: ['Normal', 'ON', 'OFF'], default: { option: cur } });
    const o = opt(k) || cur;
    api.S.attDisp = o;
    if (api.markDirty) api.markDirty();
    api.log(`Attribute display: ${o}.`);
  }

  function* ATTIPEDIT(api) {
    const r = yield req('entity', 'Select block attribute to edit');
    if (!r || !r.id) return;
    const e = api.get(r.id);
    if (!e || e.type !== 'insert') { api.log('Select a block reference with attributes.'); return; }
    const def = (api.blocks && api.blocks()[e.name]) || null;
    const atts = def ? (def.ents || []).filter((x) => x.type === 'attdef') : [];
    if (!atts.length) { api.log('Selected block has no attributes.'); return; }
    const next = { ...(e.attribs || {}) };
    for (const a of atts) {
      const cur = next[a.tag] != null ? next[a.tag] : (a.def || '');
      const v = yield req('string', `${a.prompt || a.tag} <${cur}>`, { default: cur });
      if (v != null) next[a.tag] = String(v);
    }
    api.replace(e.id, { ...e, attribs: next });
    api.log(`Updated attributes on "${e.name}".`);
  }

  function* BATTORDER(api) {
    const names = Object.keys(api.blocks ? api.blocks() : {}).filter((n) => !n.startsWith('*'));
    if (!names.length) { api.log('No blocks defined.'); return; }
    const nm = String((yield req('string', `Enter block name <${names[0]}>`, { default: names[0] })) || names[0]).trim();
    const blk = api.blocks()[nm];
    if (!blk) { api.log(`Block "${nm}" not found.`); return; }
    const atts = (blk.ents || []).filter((e) => e.type === 'attdef');
    if (!atts.length) { api.log(`Block "${nm}" has no attribute definitions.`); return; }
    api.log(`Attribute order in "${nm}": ${atts.map((a, i) => `${i + 1}:${a.tag}`).join(', ')}`, 'mono');
  }

  function* RESETBLOCK(api) {
    const ids = yield* sel(api, 'Select dynamic/block references to reset');
    if (!ids) return;
    let n = 0;
    for (const id of ids) {
      const e = api.get(id);
      if (e && e.type === 'insert') {
        api.replace(id, { ...e, sx: 1, sy: 1, rot: 0 });
        n++;
      }
    }
    api.log(`${n} block reference(s) reset to default scale (1,1) and rotation (0°).`);
  }

  function* XOPEN(api) {
    const d = W().doc || {};
    const xrefs = Object.entries(d.blocks || {}).filter(([, b]) => b && b.xref);
    if (!xrefs.length) { api.log('No attached external references (xrefs) in this drawing.'); return; }
    const r = yield req('entity', 'Select xref to open');
    let hit = null;
    if (r && r.id) {
      const e = api.get(r.id);
      if (e && e.type === 'insert' && d.blocks[e.name] && d.blocks[e.name].xref) hit = [e.name, d.blocks[e.name]];
    }
    if (!hit) hit = xrefs[0];
    if (api.openXrefTab) api.openXrefTab(hit[0], hit[1].ents || []);
    api.log(`Opened xref "${hit[0]}" in a drawing tab.`);
  }

  /* ---------------- Parametric, Info & Hyperlinks ---------------- */
  function* DCCONVERT(api) {
    const ids = yield* sel(api, 'Select associative dimensions to convert');
    if (!ids) return;
    const d = W().doc || {};
    d.constraints = d.constraints || [];
    let n = 0;
    for (const id of ids) {
      const e = api.get(id);
      if (e && e.type === 'dim' && e.x1 != null && e.x2 != null) {
        const val = G.dist(P(e.x1, e.y1), P(e.x2, e.y2));
        d.constraints.push({ kind: 'dist', id: e.id, value: val });
        n++;
      }
    }
    if (api.markDirty) api.markDirty();
    api.log(n ? `Converted ${n} dimension(s) to dimensional constraints.` : 'No linear/aligned dimensions selected.');
  }

  function* DBLIST(api) {
    const all = api.allEntities ? api.allEntities() : [];
    api.log(`DBLIST: ${all.length} object(s) in current space`, 'mono');
    for (const e of all.slice(0, 200)) {
      api.log(`  id=${e.id}  type=${e.type.padEnd(8)} layer=${String(e.layer || '0').padEnd(12)} ${e.url ? 'url=' + e.url : ''}`, 'mono');
    }
    if (all.length > 200) api.log(`  ... (${all.length - 200} more)`, 'mono');
  }

  function* HYPERLINK(api) {
    const ids = yield* sel(api, 'Select objects to attach hyperlink');
    if (!ids) return;
    const url = String((yield req('string', 'Enter hyperlink URL (or blank to remove)')) || '').trim();
    for (const id of ids) {
      const e = api.get(id);
      if (!e) continue;
      if (url) api.replace(id, { ...e, url });
      else { delete e.url; api.replace(id, e); }
    }
    api.log(url ? `Hyperlink "${url}" attached to ${ids.length} object(s).` : `Hyperlink removed from ${ids.length} object(s).`);
  }

  function* DETACHURL(api) {
    const ids = yield* sel(api, 'Select objects to remove hyperlinks from');
    if (!ids) return;
    let n = 0;
    for (const id of ids) {
      const e = api.get(id);
      if (e && e.url) { delete e.url; api.replace(id, e); n++; }
    }
    api.log(`Removed hyperlink from ${n} object(s).`);
  }

  function* GOTOURL(api) {
    const r = yield req('entity', 'Select object with hyperlink');
    if (!r || !r.id) return;
    const e = api.get(r.id);
    if (!e || !e.url) { api.log('Selected object has no hyperlink.'); return; }
    api.log(`Hyperlink URL: ${e.url}`);
    if (typeof window !== 'undefined' && window.open && /^https?:\/\//i.test(e.url)) window.open(e.url, '_blank', 'noopener');
  }

  /* ---------------- Remaining 2D -CMD Hyphenated CLI Variants ---------------- */
  const CLI_ARRAY = delegate('ARRAY');
  const CLI_BOUNDARY = delegate('BOUNDARY');
  const CLI_HATCH = delegate('HATCH');
  const CLI_HATCHEDIT = delegate('HATCHEDIT');
  const CLI_MTEXT = delegate('MTEXT');
  const CLI_TABLE = delegate('TABLE');
  const CLI_GROUP = delegate('GROUP');
  const CLI_LAYDEL = delegate('LAYDEL');
  const CLI_LAYMCH = delegate('LAYMCH');
  const CLI_LAYMRG = delegate('LAYMRG');
  const CLI_REFEDIT = delegate('REFEDIT');
  const CLI_WBLOCK = delegate('WBLOCK');
  const CLI_XBIND = delegate('BINDXREF');
  const CLI_XREF = delegate('XREF');
  const CLI_BEDIT = delegate('BEDIT');
  const CLI_PLOTSTYLE = delegate('PLOTSTYLE');
  const CLI_SCALELISTEDIT = delegate('SCALELISTEDIT');
  const CLI_DIMINSPECT = delegate('DIMINSPECT');
  const CLI_MLEDIT = delegate('MLEDIT');
  const CLI_COLOR = delegate('COLOR');
  const CLI_LINETYPE = delegate('LINETYPE');
  const CLI_LWEIGHT = delegate('LWEIGHT');
  const CLI_COPYTOLAYER = COPYTOLAYER;

  Object.assign(Commands.defs, {
    SELECT: [SELECT, 'Place selected objects in the selection set'],
    ISODRAFT: [ISODRAFT, 'Toggle isometric drafting plane (Left, Top, Right, Orthographic)'],
    APERTURE: [APERTURE, 'Set object snap target box radius in pixels'],
    COPYTOLAYER: [COPYTOLAYER, 'Copy selected objects to another layer'],
    CHSPACE: [CHSPACE, 'Move objects between model space and paper space'],
    CUTBASE: [CUTBASE, 'Cut selected objects with a base point to the clipboard'],
    REVCLOUDPROPERTIES: [REVCLOUDPROPERTIES, 'Modify arc chord length of a revision cloud'],
    TEXTALIGN: [TEXTALIGN, 'Align multiple text objects horizontally or vertically'],
    ARCTEXT: [ARCTEXT, 'Place text along a selected arc'],
    UPDATEFIELD: [UPDATEFIELD, 'Update dynamic field text objects'],
    HATCHGENERATEBOUNDARY: [HATCHGENERATEBOUNDARY, 'Create closed polyline boundaries around hatches'],
    HATCHSETBOUNDARY: [HATCHSETBOUNDARY, 'Redefine a hatch to match a closed boundary'],
    HATCHSETORIGIN: [HATCHSETORIGIN, 'Set the pattern origin point for a hatch'],
    TABLEDIT: [TABLEDIT, 'Edit text inside a table cell'],
    MATCHCELL: [MATCHCELL, 'Copy content from one table cell to another'],
    TINSERT: [TINSERT, 'Insert a block reference into a table cell'],
    DIMREGEN: [DIMREGEN, 'Regenerate and refresh associative dimensions'],
    CENTERDISASSOCIATE: [CENTERDISASSOCIATE, 'Remove associativity from center marks or centerlines'],
    CENTERREASSOCIATE: [CENTERREASSOCIATE, 'Associate a center mark or centerline to an object'],
    VPLAYER: [VPLAYER, 'Freeze, thaw, reset or list viewport-frozen layers'],
    LAYVPI: [LAYVPI, 'Isolate a layer in the active layout viewport'],
    MINSERT: [MINSERT, 'Insert multiple copies of a block in a rectangular grid'],
    ATTREDEF: [ATTREDEF, 'Redefine a block and update associated attributes'],
    ATTDISP: [ATTDISP, 'Control visibility of block attributes (Normal, ON, OFF)'],
    ATTIPEDIT: [ATTIPEDIT, 'Edit attribute values directly on a block reference'],
    BATTORDER: [BATTORDER, 'Inspect attribute order in a block definition'],
    RESETBLOCK: [RESETBLOCK, 'Reset block references to default scale and rotation'],
    XOPEN: [XOPEN, 'Open an attached external reference in a new tab'],
    DCCONVERT: [DCCONVERT, 'Convert linear dimensions to dimensional constraints'],
    DBLIST: [DBLIST, 'List database details for every object in the drawing'],
    HYPERLINK: [HYPERLINK, 'Attach or remove a URL hyperlink on objects'],
    DETACHURL: [DETACHURL, 'Remove hyperlinks from selected objects'],
    GOTOURL: [GOTOURL, 'Open the URL hyperlink attached to an object'],
    '-ARRAY': [CLI_ARRAY, 'Create an array from the command line'],
    '-BOUNDARY': [CLI_BOUNDARY, 'Create a region or polyline boundary from the command line'],
    '-HATCH': [CLI_HATCH, 'Create a hatch from the command line'],
    '-HATCHEDIT': [CLI_HATCHEDIT, 'Modify a hatch from the command line'],
    '-MTEXT': [CLI_MTEXT, 'Create multiline text from the command line'],
    '-TABLE': [CLI_TABLE, 'Create a table from the command line'],
    '-GROUP': [CLI_GROUP, 'Create and manage groups from the command line'],
    '-LAYDEL': [CLI_LAYDEL, 'Delete a layer from the command line'],
    '-LAYMCH': [CLI_LAYMCH, 'Match layer of selected object from the command line'],
    '-LAYMRG': [CLI_LAYMRG, 'Merge layers from the command line'],
    '-REFEDIT': [CLI_REFEDIT, 'Edit a block or xref reference in-place from the command line'],
    '-WBLOCK': [CLI_WBLOCK, 'Write a block or objects to a file from the command line'],
    '-XBIND': [CLI_XBIND, 'Bind external reference definitions from the command line'],
    '-XREF': [CLI_XREF, 'Manage external references from the command line'],
    '-BEDIT': [CLI_BEDIT, 'Open Block Editor from the command line'],
    '-PLOTSTYLE': [CLI_PLOTSTYLE, 'Set plot style from the command line'],
    '-SCALELISTEDIT': [CLI_SCALELISTEDIT, 'Edit annotation scales from the command line'],
    '-DIMINSPECT': [CLI_DIMINSPECT, 'Add dimension inspection frame from the command line'],
    '-MLEDIT': [CLI_MLEDIT, 'Edit multilines from the command line'],
    '-COLOR': [CLI_COLOR, 'Set current color from the command line'],
    '-LINETYPE': [CLI_LINETYPE, 'Set current linetype from the command line'],
    '-LWEIGHT': [CLI_LWEIGHT, 'Set current lineweight from the command line'],
    '-COPYTOLAYER': [CLI_COPYTOLAYER, 'Copy objects to another layer from the command line'],
  });

  Object.assign(Commands.aliases, {
    ATTACHURL: 'HYPERLINK',
    MTEDIT: 'TEXTEDIT',
    BHATCH: 'HATCH',
    CLASSICXREF: 'XREF',
    EXTERNALREFERENCES: 'XREF',
    SE: 'DSETTINGS',
    OS: 'DSETTINGS',
    TO: 'TOOLBAR',
    HIDE: 'VS_HIDDEN',
    HI: 'VS_HIDDEN',
    SHADE: 'VSCURRENT',
  });
})();
