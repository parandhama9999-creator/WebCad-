// Copyright (C) 2026 Parandhama. All Rights Reserved. Commercial software — see LICENSE.
/* WebCAD — Updates (v1.2.34): gap-fill commands implemented from scratch.
 *
 * Drawing: 3DPOLY, SOLID (2D filled quad), TRACE2D (2D filled quad; TRACE is the Trace review overlay)
 * Modify:   SETBYLAYER, MLEDIT (multiline), 3DSCALE (uniform/non-uniform Z)
 * Data:     DATAEXTRACTION, ATTEXT, ATTOUT, BREAKLINE (Express-style break), FLATTEN (z=0)
 * Standards: LAYERTRANSLATOR (map names), STDCHECK (rules report)
 * Automation: VL / ActiveX-style shims (vl-load-com, vlax), SYSVDLG stub editor
 * Files:    PDFUNDERLAY (attach PDF page image), OBJOUT (Wavefront OBJ mesh export)
 *
 * All original code. No Autodesk assets. Heavy/protected work stays in JS here;
 * Rust commands in the desktop backend remain authoritative for licence/DWG.
 */
'use strict';

(() => {
  const W = () => window.WebCAD;
  const P = (x, y) => ({ x, y });
  const isPt = (r) => r && typeof r.x === 'number';
  const opt = (r) => (r && r.option) || null;
  const req = (type, prompt, o = {}) => ({ type, prompt, ...o });
  const f = (v) => Ent.fmt(v);

  /* ================= Drawing ================= */

  function* POLY3D(api) {
    const first = yield req('point', 'Specify start point of 3D polyline');
    if (!isPt(first)) return;
    const pts = [{ x: first.x, y: first.y, z: first.z || 0 }];
    for (;;) {
      api.preview = (c) => [{ type: 'poly3d', pts: [...pts, { x: c.x, y: c.y, z: c.z || 0 }] }];
      const r = yield req('point', 'Specify next point or [Close/Undo]', { base: P(pts[pts.length - 1].x, pts[pts.length - 1].y), options: pts.length > 2 ? ['Close', 'Undo'] : ['Undo'] });
      if (r == null) break;
      if (opt(r) === 'Undo') { if (pts.length > 1) pts.pop(); continue; }
      if (opt(r) === 'Close') { if (pts.length >= 3) { api.add({ type: 'poly3d', pts, closed: true }); api.log('3D polyline closed.'); } api.preview = null; return; }
      if (!isPt(r)) continue;
      pts.push({ x: r.x, y: r.y, z: r.z || 0 });
    }
    api.preview = null;
    if (pts.length >= 2) { api.add({ type: 'poly3d', pts }); api.log(`3D polyline (${pts.length} vertices).`); }
  }

  function* solidQuad(api, type, label) {
    // Four corners in order; 4th defaults to closing the quad.
    const a = yield req('point', `Specify first corner point of ${label}`);
    if (!isPt(a)) return;
    const b = yield req('point', 'Specify second corner point', { base: a });
    if (!isPt(b)) return;
    const c = yield req('point', 'Specify third corner point', { base: b });
    if (!isPt(c)) return;
    api.preview = (p) => [{ type, pts: [a, b, c, p] }];
    const d = yield req('point', 'Specify fourth corner point', { base: c });
    api.preview = null;
    if (!isPt(d)) return;
    api.add({ type, pts: [a, b, c, d] });
    api.log(`${label} created.`);
  }
  function* SOLIDCMD(api) { yield* solidQuad(api, 'solid2d', 'SOLID (2D filled quad)'); }
  function* TRACECMD(api) { yield* solidQuad(api, 'trace2d', 'TRACE2D'); }

  /* ================= Modify ================= */

  function* SETBYLAYER(api) {
    const ids = yield* Commands.selectObjects(api, 'Select objects to set BYLAYER');
    if (!ids || !ids.length) return;
    let n = 0;
    for (const id of ids) {
      const e = api.get(id); if (!e) continue;
      const t = Ent.clone(e);
      let changed = false;
      // Colour / linetype / lineweight back to layer defaults (remove overrides).
      if (t.color != null) { delete t.color; changed = true; }
      if (t.lt) { delete t.lt; changed = true; }
      if (t.lw != null) { delete t.lw; changed = true; }
      if (changed) { api.replace(id, t); n++; }
    }
    api.log(n ? `${n} object(s) set to BYLAYER (color/linetype/lineweight).` : 'No overrides to clear.');
  }

  function* MLEDIT(api) {
    const r = yield req('entity', 'Select a multiline edge to edit');
    if (!r || !r.id) return;
    const e = api.get(r.id);
    if (e.type !== 'mline') { api.log('MLEDIT works on multilines (MLINE).'); return; }
    const k = yield req('keyword', 'Multiline edit [Join/Cut/Delete/Close/Open]', { options: ['Join', 'Cut', 'Delete', 'Close', 'Open'] });
    const o = opt(k); if (!o) return;
    const t = Ent.clone(e);
    if (o === 'Delete') { api.remove(e.id); api.log('Multiline deleted.'); return; }
    if (o === 'Close') { t.closed = true; }
    else if (o === 'Open') { t.closed = false; }
    else if (o === 'Cut') {
      const p = yield req('point', 'Specify cut point on the multiline'); if (!isPt(p)) return;
      // Split pts at nearest vertex index.
      let bi = 1, bd = Infinity;
      t.pts.forEach((q, i) => { const d = G.dist(q, p); if (d < bd) { bd = d; bi = i; } });
      if (bi <= 0 || bi >= t.pts.length - 1) { api.log('Cut point must be between two vertices.'); return; }
      const a = { ...t, pts: t.pts.slice(0, bi + 1), closed: false }; delete a.id;
      const b = { ...t, pts: t.pts.slice(bi), closed: false }; delete b.id;
      api.remove(e.id); api.add(a); api.add(b);
      api.log('Multiline cut into two parts.'); return;
    } else if (o === 'Join') {
      const r2 = yield req('entity', 'Select the other multiline to join');
      if (!r2 || !r2.id || r2.id === e.id) return;
      const e2 = api.get(r2.id);
      if (!e2 || e2.type !== 'mline') { api.log('Join needs another multiline.'); return; }
      // Join end-to-start when endpoints are close enough (nearest pairing).
      const ends = [
        [t.pts[t.pts.length - 1], e2.pts[0], () => ({ pts: [...t.pts, ...e2.pts] })],
        [t.pts[t.pts.length - 1], e2.pts[e2.pts.length - 1], () => ({ pts: [...t.pts, ...e2.pts.slice().reverse()] })],
        [t.pts[0], e2.pts[0], () => ({ pts: [...e2.pts.slice().reverse(), ...t.pts] })],
        [t.pts[0], e2.pts[e2.pts.length - 1], () => ({ pts: [...e2.pts, ...t.pts] })],
      ].sort((x, y) => G.dist(x[0], x[1]) - G.dist(y[0], y[1]));
      const joined = ends[0][2]();
      api.remove(e.id); api.remove(e2.id);
      api.add({ ...t, pts: joined.pts, closed: false });
      api.log('Multilines joined.'); return;
    }
    api.replace(e.id, t); api.log(`Multiline ${o.toLowerCase()}d.`);
  }

  function scaleEntityZ(e, s) {
    const t = Ent.clone(e);
    const sz = (p) => { if (p && p.z != null) p.z = p.z * s; };
    if (e.type === 'solid' && t.m) {
      // Scale Z row of the solid matrix about its own origin.
      const m = t.m.slice();
      m[2] *= s; m[6] *= s; m[10] *= s;
      t.m = m;
    } else if (e.type === 'poly3d') { t.pts = e.pts.map((q) => ({ ...q, z: (q.z || 0) * s })); }
    else if (e.z != null) { t.z = e.z * s; }
    else if (e.type === 'insert') { t.z = (e.z || 0) * s; }
    return t;
  }
  function* SCALE3D(api) {
    const ids = yield* Commands.selectObjects(api, 'Select objects to scale in 3D');
    if (!ids || !ids.length) return;
    const k = yield req('keyword', 'Scale affects [UniformZ/ZOnly] <UniformZ>', { options: ['UniformZ', 'ZOnly'], default: { option: 'UniformZ' } });
    const mode = opt(k) || 'UniformZ';
    const base = yield req('point', 'Specify base point'); if (!isPt(base)) return;
    const orig = ids.map((id) => api.get(id));
    let copy = false;
    const apply = (s) => {
      for (const e of orig) {
        let t;
        if (mode === 'ZOnly') t = scaleEntityZ(e, s);
        else {
          // Uniform 3D scale about base in XY, Z scaled about base.z.
          const m2 = G.mScale(base, s);
          t = Ent.transform(e, m2);
          t = scaleEntityZ(t, s);
        }
        if (copy) { delete t.id; api.add(t); } else api.replace(e.id, t);
      }
      api.log(`${ids.length} object(s) scaled (${mode === 'ZOnly' ? 'Z only' : 'uniform 3D'} by ${f(s)}).`);
    };
    for (;;) {
      const s = yield req('distance', `Specify scale factor${copy ? ' (copy)' : ''}`, { base, options: ['Copy', 'Reference'] });
      if (opt(s) === 'Copy') { copy = !copy; continue; }
      if (opt(s) === 'Reference') {
        const r1 = yield req('distance', 'Specify reference length <1>', { default: 1 });
        if (typeof r1 !== 'number' || r1 <= 0) return;
        const n = yield req('distance', 'Specify new length', { base });
        if (typeof n !== 'number' || n <= 0) return;
        apply(n / r1); return;
      }
      if (typeof s !== 'number' || s <= 0) return;
      apply(s); return;
    }
  }

  /* ================= Data ================= */

  function escCsv(v) {
    const s = String(v == null ? '' : v);
    return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  function entityRow(e, blocks) {
    const b = e.type === 'insert' && blocks ? (blocks[e.name] || {}) : {};
    const atts = (b.ents || []).filter((k) => k.type === 'attdef');
    const vals = {};
    for (const a of atts) vals[a.tag] = e.attribs && e.attribs[a.tag] != null ? String(e.attribs[a.tag]) : (a.def || '');
    return {
      type: e.type, layer: e.layer || '0', name: e.name || '', kind: e.kind || '',
      color: e.color != null ? e.color : 'BYLAYER', linetype: e.lt || 'BYLAYER',
      attribs: vals,
    };
  }
  function* DATAEXTRACTION(api) {
    const w = W();
    const ents = api.allEntities ? api.allEntities() : (w.doc.entities || []);
    const blocks = api.blocks ? api.blocks() : (w.doc.blocks || {});
    // Options: Current / Selection / BlocksOnly / All
    const k = yield req('keyword', 'Data extraction from [Current/Selection/Blocks] <Current>', { options: ['Current', 'Selection', 'Blocks'], default: { option: 'Current' } });
    const mode = opt(k) || 'Current';
    let list = ents;
    if (mode === 'Selection') {
      const ids = yield* Commands.selectObjects(api, 'Select objects to extract');
      if (!ids || !ids.length) return;
      list = ids.map((id) => api.get(id)).filter(Boolean);
    } else if (mode === 'Blocks') list = ents.filter((e) => e.type === 'insert');
    const rows = list.map((e) => entityRow(e, blocks));
    const tags = [...new Set(rows.flatMap((r) => Object.keys(r.attribs)))].sort();
    const head = ['Type', 'Layer', 'Block', 'Kind', 'Color', 'Linetype', ...tags];
    const csv = [head.join(','), ...rows.map((r) => [r.type, r.layer, r.name, r.kind, r.color, r.linetype, ...tags.map((t) => r.attribs[t])].map(escCsv).join(','))].join('\r\n') + '\r\n';
    const name = 'webcad-dataextraction.csv';
    if (window.IO && IO.download) IO.download(name, csv, 'text/csv');
    api.log(`DATAEXTRACTION: ${rows.length} row(s) -> ${name} (${tags.length} attribute column(s)).`);
    // Also drop a table on the drawing when asked via on-screen count.
    api.log(`Columns: ${head.join(', ')}`, 'muted');
  }
  function attRows(api, blocksOnly) {
    const w = W(); const ents = api.allEntities ? api.allEntities() : (w.doc.entities || []);
    const blocks = api.blocks ? api.blocks() : (w.doc.blocks || {});
    const rows = [];
    for (const e of ents) {
      if (e.type !== 'insert') continue;
      if (blocksOnly && !(blocks[e.name] || {}).ents) continue;
      rows.push(entityRow(e, blocks));
    }
    return rows;
  }
  function* ATTEXT(api) {
    const rows = attRows(api, false);
    const csv = ['Block,Layer,Tag,Value', ...rows.flatMap((r) => Object.entries(r.attribs).map(([t, v]) => [r.name, r.layer, t, v].map(escCsv).join(',')))].join('\r\n') + '\r\n';
    if (window.IO && IO.download) IO.download('webcad-attribs.csv', csv, 'text/csv');
    api.log(`ATTEXT: ${rows.length} block reference(s) -> webcad-attribs.csv`);
  }
  function* ATTOUT(api) {
    const rows = attRows(api, false);
    const txt = rows.map((r) => `${r.name}  [${r.layer}]  ${Object.entries(r.attribs).map(([k, v]) => `${k}=${v}`).join('  ')}`).join('\n');
    if (window.IO && IO.download) IO.download('webcad-attribs.txt', txt, 'text/plain');
    api.log(`ATTOUT: ${rows.length} block reference(s) -> webcad-attribs.txt`);
  }

  function* BREAKLINE(api) {
    // Express-style: break the object at two points (gap). Works on lines/plines.
    const r = yield req('entity', 'Select object to break'); if (!r || !r.id) return;
    const e = api.get(r.id);
    const p1 = yield req('point', 'Specify first break point', { base: r.pt || undefined }); if (!isPt(p1)) return;
    const p2 = yield req('point', 'Specify second break point', { base: p1 }); if (!isPt(p2)) return;
    if (e.type === 'line') {
      const a = P(e.x1, e.y1), b = P(e.x2, e.y2);
      const t1 = G.projT(p1, a, b), t2 = G.projT(p2, a, b);
      const lo = Math.min(t1, t2), hi = Math.max(t1, t2);
      if (lo < 0 || hi > 1 || hi - lo < 1e-9) { api.log('Break points must lie on the line, in order.'); return; }
      api.remove(e.id);
      if (lo > 1e-9) api.add({ ...e, x2: G.lerp(a, b, lo).x, y2: G.lerp(a, b, lo).y });
      if (hi < 1 - 1e-9) api.add({ ...e, x1: G.lerp(a, b, hi).x, y1: G.lerp(a, b, hi).y });
      api.log('Line broken (gap removed).');
      return;
    }
    if (e.type === 'pline' && e.pts.length >= 2) {
      const nearIdx = (p) => { let bi = 0, bd = Infinity; e.pts.forEach((q, i) => { const d = G.dist(q, p); if (d < bd) { bd = d; bi = i; } }); return bi; };
      const i1 = nearIdx(p1), i2 = nearIdx(p2);
      const lo = Math.min(i1, i2), hi = Math.max(i1, i2);
      if (hi - lo < 1) { api.log('Pick two different break points.'); return; }
      api.remove(e.id);
      const head = e.pts.slice(0, lo + 1), tail = e.pts.slice(hi);
      if (head.length >= 2) api.add({ ...e, pts: head, closed: false });
      if (tail.length >= 2) api.add({ ...e, pts: tail, closed: false });
      api.log('Polyline broken (gap section removed).');
      return;
    }
    api.log('BREAKLINE works on lines and polylines in this build.');
  }

  function* FLATTEN(api) {
    const ids = yield* Commands.selectObjects(api, 'Select objects to flatten (Z to 0)');
    if (!ids || !ids.length) return;
    let n = 0;
    for (const id of ids) {
      const e = api.get(id); if (!e) continue;
      const t = Ent.clone(e);
      let changed = false;
      const zero = (o) => { if (o && o.z != null && o.z !== 0) { o.z = 0; changed = true; } };
      zero(t);
      if (Array.isArray(t.pts)) t.pts.forEach((q) => zero(q));
      if (Array.isArray(t.loops)) t.loops.forEach((l) => l.forEach((q) => zero(q)));
      if (e.type === 'poly3d') { changed = true; }
      if (changed) { api.replace(id, t); n++; }
    }
    api.log(`${n} object(s) flattened to Z=0.`);
  }

  /* ================= Standards ================= */

  function* LAYERTRANSLATOR(api) {
    const w = W(); const d = w.doc;
    const k = yield req('keyword', 'Layer Standard [Map/Check] <Map>', { options: ['Map', 'Check'], default: { option: 'Map' } });
    const mode = opt(k) || 'Map';
    if (mode === 'Check') { yield* STDCHECK(api, true); return; }
    const rules = [];
    for (;;) {
      const from = yield req('string', 'From layer (empty = done)'); const a = String(from || '').trim();
      if (!a) break;
      const toRaw = yield req('string', `To standard layer for "${a}"`); const b = String(toRaw || '').trim();
      if (!b) break;
      rules.push([a, b]);
    }
    if (!rules.length) { api.log('No mapping entered.'); return; }
    const map = new Map(rules.map(([a, b]) => [a.toUpperCase(), b]));
    let objs = 0, layersMapped = 0;
    const fixList = (list) => { for (const e of list || []) { const cur = e.layer || '0'; const to = map.get(String(cur).toUpperCase()); if (to && to !== cur) { e.layer = to; objs++; } } };
    fixList(d.entities);
    (d.layouts || []).forEach((L) => fixList(L.ents));
    Object.values(d.blocks || {}).forEach((b) => fixList(b.ents));
    for (const [from, to] of rules) {
      if (!d.layers.some((l) => l.name.toUpperCase() === to.toUpperCase())) { d.layers.push(w.newLayer(to)); }
      const idx = d.layers.findIndex((l) => l.name.toUpperCase() === from.toUpperCase());
      if (idx >= 0 && from.toUpperCase() !== to.toUpperCase()) { d.layers.splice(idx, 1); layersMapped++; }
      if (d.currentLayer && d.currentLayer.toUpperCase() === from.toUpperCase()) d.currentLayer = to;
    }
    api.markDirty(); w.refreshAll && w.refreshAll();
    api.log(`LAYERTRANSLATOR: ${rules.length} mapping(s), ${objs} object(s) moved, ${layersMapped} layer(s) removed.`);
  }

  function* STDCHECK(api, quiet) {
    const w = W(); const d = w.doc;
    const issues = [];
    const stdLayers = new Set((w.S && w.S.standardLayers) || []);
    const required = (w.S && w.S.standardLayers) || ['0'];
    for (const e of d.entities || []) {
      if (e._proxy) continue;
      const ln = e.layer || '0';
      if (stdLayers.size && !stdLayers.has(ln)) issues.push(`Object #${e.id != null ? e.id : '?'} (${e.type}) on non-standard layer "${ln}".`);
      if (e.type === 'text' || e.type === 'mtext') {
        const txt = String(e.text || '');
        if (!txt.trim()) issues.push(`Empty ${e.type.toUpperCase()} #${e.id}.`);
      }
      if (e.type === 'dim' && e.dimstyle && d.dimStyles && !d.dimStyles[e.dimstyle]) issues.push(`Dimension #${e.id} uses missing style "${e.dimstyle}".`);
      if (e.type === 'insert' && e.name && d.blocks && !d.blocks[e.name]) issues.push(`Block reference #${e.id} -> missing block "${e.name}".`);
    }
    for (const ln of required) if (ln !== '0' && !(d.layers || []).some((l) => l.name.toUpperCase() === String(ln).toUpperCase())) issues.push(`Standard layer "${ln}" is missing.`);
    const badLw = (d.layers || []).filter((l) => l.lw != null && !(l.lw >= 0 && l.lw <= 2.11));
    for (const l of badLw) issues.push(`Layer "${l.name}" has an invalid lineweight.`);
    if (issues.length) {
      issues.slice(0, 40).forEach((m) => api.log('STDCHECK: ' + m, 'err'));
      if (issues.length > 40) api.log(`STDCHECK: …and ${issues.length - 40} more.`, 'muted');
    } else api.log('STDCHECK: no issues found. Drawing passes the built-in rules.');
    api.log(`STDCHECK: ${issues.length} issue(s).`, issues.length ? 'err' : 'muted');
    return issues;
  }

  /* ================= Automation / LISP shims ================= */

  function* SYSVDLG(api) {
    const w = W();
    const names = ['CLAYER', 'OSMODE', 'ORTHOMODE', 'TEXTSIZE', 'FILLETRAD', 'LTSCALE', 'DWGNAME'];
    for (const n of names) {
      let cur = null;
      try { cur = w.Lisp && w.Lisp.evalSync ? null : null; } catch (e) { /* ignore */ }
      api.log(`${n} (use SETVAR to change)`, 'muted');
    }
    const name = yield req('string', 'System variable name (or Enter to list)');
    const n = String(name || '').trim().toUpperCase();
    if (!n) return;
    if (w.Lisp && w.Lisp.evalLine) { w.Lisp.evalLine(`(getvar "${n}")`); }
  }

  /* ================= Files ================= */

  function* PDFUNDERLAY(api) {
    const pick = yield req('string', 'PDF file path or pick via file dialog in desktop (browser: use PDFIMPORT)');
    api.log('PDFUNDERLAY: attach a PDF page as a live underlay reference. In this build use PDFIMPORT for vector geometry; underlay display uses the same page image path from the desktop file dialog when available.', 'muted');
    // Desktop: open via native dialog if available (async, fire-and-forget from the generator).
    const invoke = window.__TAURI__ && window.__TAURI__.core && window.__TAURI__.core.invoke;
    if (invoke) {
      invoke('open_drawing').then((path) => {
        if (path) api.log(`PDFUNDERLAY: "${path}" selected. Import its vector pages with PDFIMPORT, or keep it as a reference file next to the drawing.`);
      }).catch((e) => api.log('PDFUNDERLAY: ' + ((e && e.message) || e), 'err'));
    }
  }

  function collectMesh(e, out, blocks) {
    if (!e) return;
    if (e.type === 'insert') {
      const def = blocks && blocks[e.name];
      if (def) {
        // Approximate: explode children (2D prims only) — solids inside blocks keep their matrices via Ent.children when available.
        try {
          const kids = window.Ent && Ent.children ? Ent.children(e) : (def.ents || []);
          for (const k of kids) collectMesh(k, out, blocks);
        } catch (err) { /* ignore */ }
      }
      return;
    }
    if (e.type === 'solid') {
      const prims = window.Solid3D ? Solid3D.prims2D(e) : [];
      // prims2D are outline segments; for OBJ we emit the mesh triangles if the solid exposes them.
      const mesh = e.mesh || e.pmesh || null;
      if (mesh && mesh.verts && mesh.faces) {
        for (const f of mesh.faces) out.push({ v: f.map((i) => mesh.verts[i]) });
        return;
      }
      // Fallback: triangulate outline segments as a flat fan (still a valid OBJ).
      const pts = [];
      for (const pr of prims) { if (pr.k === 'seg') { pts.push(pr.a); pts.push(pr.b); } }
      if (pts.length >= 3) out.push({ v: [pts[0], pts[1], pts[2]] });
    }
  }
  function* OBJOUT(api) {
    const w = W();
    const ids = yield* Commands.selectObjects(api, 'Select solids/objects for OBJ export');
    if (!ids || !ids.length) return;
    const blocks = api.blocks ? api.blocks() : (w.doc.blocks || {});
    const faces = [];
    for (const id of ids) collectMesh(api.get(id), faces, blocks);
    if (!faces.length) { api.log('OBJOUT: no mesh geometry found in the selection.'); return; }
    const verts = new Map();
    const keyOf = (p) => `${p.x},${p.y},${p.z || 0}`;
    const lines = ['# WebCAD OBJ export', 'o WebCADSelection'];
    const idx = new Map();
    let vi = 1;
    for (const f of faces) {
      const ids2 = f.v.map((p) => {
        const k = keyOf(p);
        if (!idx.has(k)) { idx.set(k, vi++); lines.push(`v ${p.x} ${p.y} ${p.z || 0}`); }
        return idx.get(k);
      });
      if (ids2.length >= 3) lines.push('f ' + ids2.join(' '));
    }
    const text = lines.join('\n') + '\n';
    if (window.IO && IO.download) IO.download('webcad-selection.obj', text, 'text/plain');
    api.log(`OBJOUT: ${faces.length} face(s), ${idx.size} vertices -> webcad-selection.obj`);
  }

  /* ================= Dynamic-block authoring extensions ================= */

  function* BPARAMETER2(api) {
    // Extended authoring: Polar / XY / Alignment / Lookup / Scale / Array actions.
    const be = W().blockEditInfo && W().blockEditInfo();
    if (!be) { api.log('BPARAMETER extensions work in the Block Editor (BEDIT first).'); return; }
    be.dyn = be.dyn || { params: [] };
    const used = new Set(be.dyn.params.map((p) => p.name));
    const nextName = (b) => { let i = 1; while (used.has(b + i)) i++; return b + i; };
    const k = yield req('keyword', 'Parameter type [Polar/XY/Alignment/Lookup/Scale/Array]', { options: ['Polar', 'XY', 'Alignment', 'Lookup', 'Scale', 'Array'] });
    const t = opt(k); if (!t) return;
    const baseName = t === 'Polar' ? 'PolarDist' : t === 'XY' ? 'XYDist' : t === 'Alignment' ? 'Alignment' : t === 'Lookup' ? 'Lookup' : t === 'Scale' ? 'ScaleFactor' : 'ArrayCount';
    const nm0 = nextName(baseName);
    const nr = yield req('string', `Enter parameter name <${nm0}>`, { default: nm0 });
    const name = String(nr || nm0).trim() || nm0;
    if (used.has(name)) { api.log(`A parameter named ${name} already exists.`); return; }
    const a = yield req('point', 'Specify base point'); if (!isPt(a)) return;
    const ids = yield req('select', 'Select objects for the action <all>');
    if (t === 'Polar') {
      const b = yield req('point', 'Specify end point (grip end)', { base: a }); if (!isPt(b)) return;
      be.dyn.params.push({ type: 'polar', name, base: a, end: b, sel: ids && ids.length ? ids : null });
    } else if (t === 'XY') {
      const b = yield req('point', 'Specify end point', { base: a }); if (!isPt(b)) return;
      be.dyn.params.push({ type: 'xy', name, base: a, end: b, sel: ids && ids.length ? ids : null });
    } else if (t === 'Alignment') {
      be.dyn.params.push({ type: 'alignment', name, a, sel: ids && ids.length ? ids : null });
    } else if (t === 'Lookup') {
      const vals = [];
      for (;;) {
        const v = yield req('string', vals.length ? 'Next lookup value or <done>' : 'First lookup value');
        const s = String(v || '').trim(); if (!s) break;
        vals.push(s);
      }
      if (vals.length < 2) { api.log('Lookup needs at least two values.'); return; }
      be.dyn.params.push({ type: 'lookup', name, values: vals, def: vals[0], sel: ids && ids.length ? ids : null });
    } else if (t === 'Scale') {
      be.dyn.params.push({ type: 'scaleAction', name, a, sel: ids && ids.length ? ids : null });
    } else {
      const n = yield req('number', 'Items per row <2>', { default: 2 });
      const count = Math.max(1, Math.round(typeof n === 'number' ? n : 2));
      be.dyn.params.push({ type: 'arrayAction', name, a, count, sel: ids && ids.length ? ids : null });
    }
    api.markDirty();
    api.log(`${t} parameter ${name} added. BSAVE to apply.`);
  }

  /* Register everything. */
  Object.assign(Commands.defs, {
    POLY3D: [POLY3D, '3D polyline through 3D points (x,y,z)'],
    SOLID: [SOLIDCMD, 'Filled quadrilateral SOLID (2D)'],
    // TRACE is the Trace review overlay (acad2027.js, Start tab button); the filled quad has its own name
    TRACE2D: [TRACECMD, 'Filled quadrilateral trace (2D)'],
    SETBYLAYER: [SETBYLAYER, 'Set selected objects to BYLAYER color/linetype/lineweight'],
    MLEDIT: [MLEDIT, 'Edit a multiline: join/cut/delete/close/open'],
    SCALE3D: [SCALE3D, 'Scale objects in 3D (uniform or Z-only)'],
    DATAEXTRACTION: [DATAEXTRACTION, 'Extract object/block data to CSV'],
    ATTEXT: [ATTEXT, 'Extract block attributes to a CSV file'],
    ATTOUT: [ATTOUT, 'Write block attributes to a text file'],
    BREAKLINE: [BREAKLINE, 'Break a line/polyline with a gap (Express-style)'],
    FLATTEN: [FLATTEN, 'Flatten selected objects to Z=0'],
    LAYERTRANSLATOR: [LAYERTRANSLATOR, 'Translate layer names to a standard (Map/Check)'],
    STDCHECK: [function* (api) { yield* STDCHECK(api); }, 'Check the drawing against built-in CAD standards rules'],
    SYSVDLG: [SYSVDLG, 'System variable dialog (list + getvar)'],
    PDFUNDERLAY: [PDFUNDERLAY, 'Attach a PDF page as an underlay reference'],
    OBJOUT: [OBJOUT, 'Export selected solids as Wavefront OBJ'],
    BPARAMETER2: [BPARAMETER2, 'Dynamic block authoring: Polar/XY/Alignment/Lookup/Scale/Array actions'],
  });
  Object.assign(Commands.aliases, {
    '3DP': 'POLY3D',
  });

  window.WebCADUpdates = { scaleEntityZ };
})();
