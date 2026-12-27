/* Cadora — DXF R2000 (AC1015) writer.
 * Produces real LWPOLYLINE, MTEXT, HATCH, DIMENSION (with anonymous *D blocks), INSERT + ATTRIB,
 * ELLIPSE and named text / dimension styles, so drawings stay editable in AutoCAD and convert cleanly to DWG.
 */
'use strict';

(() => {
  // text values (codes 1, 3, 1000) use DXF caret notation: ^I tab, ^J line feed, "^ " literal caret
  const dxfVal = (c, v) => {
    const s = String(v), n = +c;
    if (n !== 1 && n !== 3 && n !== 1000) return s;
    return s.replace(/\^/g, '^ ').replace(/[\x00-\x1f]/g, (ch) => '^' + String.fromCharCode(ch.charCodeAt(0) + 64));
  };

  function toDXF2000(doc) {
    if (doc.refEdit || doc.entities.some((e) => e._refedit || e._refHidden)) doc = { ...doc, entities: doc.entities.filter((e) => !e._refedit).map((e) => { if (!e._refHidden) return e; const t = { ...e }; delete t._refHidden; delete t.visible; return t; }) };   // saved as before REFEDIT
    if (Ent.flattenArr) doc = Ent.flattenArr(doc);
    if (Ent.flattenDyn) doc = Ent.flattenDyn(doc);
    if (Ent.bakeAnno) doc = Ent.bakeAnno(doc, doc.annoScale || 1);   // annotative sizes written at the current annotation scale
    if (Ent.safeBlockNames) doc = Ent.safeBlockNames(doc);
    const out = [];
    const w = (c, v) => { out.push(String(c)); out.push(dxfVal(c, v)); };
    const num = (v) => { const n = +v; if (!isFinite(n) || Math.abs(n) < 1e-12) return 0; return +n.toFixed(10); };
    const deg = (r) => num(G.deg(G.normAng(r)));
    const meta = doc.dxfMeta || {};
    const raw = doc.dxfRaw || {};
    const header = meta.header || {};
    const headerCodes = meta.headerCodes || {};
    const tableHandles = meta.tableHandles || {};
    const units = ({ in: 1, ft: 2, mm: 4, cm: 5, m: 6 })[doc.units] || (header.$INSUNITS != null ? +header.$INSUNITS : 4);
    /* Handles already used by preserved foreign objects must never be re-used for our own records. */
    const reserved = new Set(), used = new Set();
    const rawLists = [raw.entities || [], raw.paper || [], ...Object.values(raw.blocks || {}), raw.objects || [], raw.classes || []];
    const addHandles = (g) => { for (const [c, v] of g || []) if (c === 5 || c === 105) reserved.add(String(v).toUpperCase()); };
    rawLists.forEach((list) => list.forEach((r) => addHandles(r.groups || r)));
    for (const hh of Object.values(tableHandles)) for (const blk of Object.values(hh || {})) reserved.add(String(blk).toUpperCase());
    for (const e of [...(doc.entities || []), ...((doc.layouts || []).flatMap((L) => L.ents || [])), ...Object.values(doc.blocks || {}).flatMap((b) => b.ents || []), ...(raw.entities || []), ...(raw.paper || []), ...Object.values(raw.blocks || {}).flat()]) {
      if (e && e._dxfHandle) reserved.add(String(e._dxfHandle).toUpperCase());
    }
    let hseed = 0x30;
    const H = () => {
      let s;
      do { s = (hseed++).toString(16).toUpperCase(); } while (reserved.has(s) || used.has(s));
      used.add(s); return s;
    };
    const takeHandle = (pref) => {
      if (pref) { const s = String(pref).toUpperCase(); if (!used.has(s)) { used.add(s); return s; } }
      return H();
    };
    const handleTable = (kind, name) => takeHandle((tableHandles[kind] || {})[name]);
    const txt = (s) => String(s == null ? '' : s).replace(/Ø/g, '%%c').replace(/°/g, '%%d').replace(/±/g, '%%p')
      .replace(/[^\x00-\x7f]/g, (c) => '\\U+' + c.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0'));
    /* Keep MTEXT formatting codes intact; only real newlines become \P. */
    const mtxt = (s) => txt(s).replace(/\r?\n/g, '\\P');
    /* Text that already looks like a DXF control/unicode escape must round-trip literally. */
    const rawText = (s) => /(%%[cdp%]|\\U\+[0-9a-f]{4})/i.test(String(s == null ? '' : s));
    const LW = [0, 5, 9, 13, 15, 18, 20, 25, 30, 35, 40, 50, 53, 60, 70, 80, 90, 100, 106, 120, 140, 158, 200, 211];
    const lwCode = (mm) => { const v = Math.round(mm * 100); return LW.reduce((b, x) => (Math.abs(x - v) < Math.abs(b - v) ? x : b), 25); };
    const LWMM = LW.map((v) => v / 100);
    const lwRaw = (e) => {
      if (e._lwDxf != null) {
        const idx = LW.indexOf(e._lwDxf);
        if (idx >= 0 && Math.abs(LWMM[idx] - (e.lw == null ? 0.25 : e.lw)) < 1e-9) return e._lwDxf;
      }
      return lwCode(e.lw == null ? 0.25 : e.lw);
    };
    const styles = doc.textStyles && Object.keys(doc.textStyles).length ? doc.textStyles : { Standard: { font: 'Arial', height: 0, width: 1 } };
    const dimStyles = doc.dimStyles || {};
    const fontFile = (st) => {
      if (st && st.fontFile) return st.fontFile;
      const f = st && st.font ? st.font : st;
      if (/\.(ttf|otf|shx|ttc)$/i.test(f || '')) return f;
      const shxUi = { 'CAD ISOCP': 'isocp.shx', 'CAD Romans': 'romans.shx', 'CAD Simplex': 'simplex.shx', 'CAD Txt': 'txt.shx' };
      if (shxUi[f]) return shxUi[f];
      return ({ 'Times New Roman': 'times.ttf', 'Courier New': 'cour.ttf', Verdana: 'verdana.ttf', Georgia: 'georgia.ttf', Tahoma: 'tahoma.ttf', 'Arial Narrow': 'arialn.ttf' }[f] || 'arial.ttf');
    };
    const cleanPayload = (e) => {
      const o = { ...e }; delete o.id; delete o._dxfHandle; delete o._af; delete o._src; delete o._srcSig;
      return o;
    };

    const paperMM = (L) => {   // a layout's sheet size in its orientation
      const [a, b] = (IO.PAPERS && IO.PAPERS[L && L.paper]) || [420, 297];
      return L && L.orient === 'portrait' ? [Math.min(a, b), Math.max(a, b)] : [Math.max(a, b), Math.min(a, b)];
    };
    /* ---------- handles for tables / records ---------- */
    const h = {
      vportT: H(), ltypeT: H(), layerT: H(), styleT: H(), viewT: H(), ucsT: H(), appidT: H(), dimT: H(), brT: H(),
      vport: H(), ltByBlock: H(), ltByLayer: H(), appAcad: H(), appWebcad: H(), rootDict: H(), groupDict: H(),
      msRec: H(), psRec: H(), msBlk: H(), msEnd: H(), psBlk: H(), psEnd: H(),
    };
    const allLtypes = { ...LINETYPES, ...(meta.linetypes || {}) };
    const ltH = {}; Object.keys(allLtypes).forEach((k) => { ltH[k] = handleTable('ltype', k); });
    const layH = {}; doc.layers.forEach((l) => { layH[l.name] = handleTable('layer', l.name); });
    const stH = {}; Object.keys(styles).forEach((k) => { stH[k] = handleTable('style', k); });
    const dsH = {}; const dsNames = ['Standard', ...Object.keys(dimStyles).filter((n) => n !== 'Standard')]; dsNames.forEach((k) => { dsH[k] = handleTable('dimstyle', k); });

    /* ---------- entity body writers (collected per owner) ---------- */
    const blocks = [];          // { name, rec, blk, end, base, flags, body: [] }
    const userBlocks = {};
    /* AutoCAD's picture of an imported dimension (*D...) is written back while a dimension or reference still uses it;
       one that no longer has a dimension (it was changed, so it draws from its own data) is not kept. */
    const refNames = new Set();
    {
      const scan = (list) => { for (const e of list || []) { if (!e) continue; if (e.type === 'insert' && e.name) refNames.add(String(e.name).toUpperCase()); else if (e.type === 'dim' && e._pic && e._pic.sig && e._pic.name && !e._pic.m && !e._af && !e.breaks && Ent.dimPicSig(e, doc.dimStyles || {}) === e._pic.sig) refNames.add(String(e._pic.name).toUpperCase()); } };
      scan(doc.entities); for (const L of doc.layouts || []) scan(L && L.ents); for (const b of Object.values(doc.blocks || {})) scan(b && b.ents);
      const scanRaw = (list) => { for (const r of list || []) for (const [c, v] of (r.groups || [])) if (+c === 2) refNames.add(String(v).toUpperCase()); };
      scanRaw(raw.entities); scanRaw(raw.paper); for (const l of Object.values(raw.blocks || {})) scanRaw(l); for (const b of Object.values(doc.blocks || {})) scanRaw(b && b.raw);
    }
    for (const [name, def] of Object.entries(doc.blocks || {})) {
      if (/^\*D\d+$/i.test(name) && !refNames.has(name.toUpperCase())) continue;
      userBlocks[name] = { name, rec: handleTable('blockRec', name), blk: handleTable('block', name), end: H(), base: def.base, flags: def.flags != null ? def.flags : (name.startsWith('*') ? 1 : 0), ents: def.ents, raw: def.raw, body: null, xrefPath: def.xrefPath || '' };
      blocks.push(userBlocks[name]);
    }
    let dimCount = 0;
    let ancCount = 0;
    let inactiveLayout = false;   // set while the objects of a layout other than the first are written
    const COMPLEX = new Set(['leader', 'table', 'gdtol', 'datum', 'wipeout', 'region', 'solid', 'helix', 'image']);

    /* the scale of the heights of a reference: only told when its block has heights in it */
    const zScale = (e) => (!(Ent.isTall && Ent.isTall(e, doc.blocks || {})) ? 1 : e.sz != null ? e.sz : Math.abs(e.sy == null ? 1 : e.sy));
    function emit(buf, e, owner, ps) {
      // a picture that came from an OLE2FRAME goes back as that record, with the corners of the picture as it is now
      if (e.type === 'image' && e._oleKey && typeof Ole !== 'undefined' && raw && raw.ole && raw.ole[e._oleKey]) {
        const src = raw.ole[e._oleKey];
        const hh = String(((src.groups || []).find((p) => +p[0] === 5) || [])[1] || '').toUpperCase();
        let gs = Ole.frameSig(e) === e._oleSig ? src.groups : Ole.moveFrame(src.groups, e);
        if (hh && !used.has(hh)) used.add(hh); else gs = gs.filter((p) => +p[0] !== 5);   // a copy is a new object with a new handle
        emitRaw(buf, { ...src, groups: gs }, owner, ownerMap, !!ps);
        return;
      }
      // an imported LEADER / MULTILEADER / TOLERANCE that was not changed goes back exactly as it was read
      const srcKind = e._src && (e.type === 'leader' || (e.type === 'gdtol' && Array.isArray(e.rows))) ? e.type : '';
      const srcH = srcKind ? String(((e._src.groups || []).find((p) => +p[0] === 5) || [])[1] || '').toUpperCase() : '';
      const sigOf = (x) => (srcKind === 'leader' ? DxfProxy.leaderSig(x) : DxfProxy.tolSig(x));
      if (srcH && !used.has(srcH) && e._srcSig && typeof DxfProxy !== 'undefined' && sigOf(e) === e._srcSig && (e.plane ? JSON.stringify(e.plane) : null) === (e._srcPl || null)) {
        used.add(srcH);   // its handle is taken: an exact copy of it is written as a new object with a new handle
        emitRaw(buf, e._src, owner, ownerMap, !!ps);
        return;
      }
      const W = (c, v) => { buf.push(String(c)); buf.push(dxfVal(c, v)); };
      let xdDone = false;
      const xd = (payload) => {
        if (!payload) return false;
        if (payload.x && payload.x.plane) payload = { ...payload, a: 1 };      // written in the axes of DXF, see O3
        let s;
        try { s = JSON.stringify(payload).replace(/\\\\U\+/g, '\\u005cU+'); } catch (err) { return false; }
        if (s.length > 15000) return false;   // stay under AutoCAD's per-entity XDATA limit
        W(1001, 'WEBCAD');
        for (let i = 0; i < s.length; i += 240) W(1000, s.slice(i, i + 240));
        xdDone = true;
        return true;
      };
      const overlay = (obj, keys) => {
        const o = {}; let any = false;
        if (obj.type !== 'dim' && obj.type !== 'solid' && Ent.hasPlane && Ent.hasPlane(obj)) { o.plane = obj.plane; any = true; }      // whatever else is noted, its plane is
        for (const k of keys) if (obj[k] != null) { o[k] = obj[k]; any = true; }
        /* Some DWG codecs drop the ACI fallback when a true colour is present. */
        if (obj.color != null && obj.trueColor != null) { o.color = obj.color; any = true; }
        return any ? o : null;
      };
      const xdOverlay = (obj, keys, extra) => {
        const o = overlay(obj, keys);
        if (!o && !ps && !extra) return false;
        return xd({ ...(o ? { x: o } : {}), ...(ps ? { ps: true } : {}), ...(extra || {}) });
      };
      const psCode = () => { if (ps) W(67, 1); };
      const head = (type, sub) => {
        W(0, type); W(5, takeHandle(e._dxfHandle)); W(330, owner); W(100, 'AcDbEntity'); psCode(); W(8, e.layer || '0');
        if (e.lt) W(6, e.lt);
        if (e.ltScale != null && e.ltScale !== 1) W(48, num(e.ltScale));
        if (e.color != null) W(62, e.color);
        if (e.trueColor != null) W(420, e.trueColor);
        if (e.lw != null) W(370, lwRaw(e));
        if (sub) W(100, sub);
      };
      const P3 = (c, p) => {
        const q = Ent.hasPlane && Ent.hasPlane(e) && e.type !== 'insert' ? Ent.planeTo3D(e.plane, p) : p;
        W(c, num(q.x)); W(c + 10, num(q.y)); W(c + 20, num(q.z || 0));
      };
      /* Circles, arcs, polylines, texts, references, hatches and filled areas are told in the axes that belong to the direction they
         face, with that direction (210) and the height along it; the rest lies in space (P3). */
      const SP = e.type !== 'solid' && Ent.dxfSpace ? Ent.dxfSpace(e) : null, flat = (p) => (SP && SP.m ? G.ap(SP.m, p) : p), TURN = SP ? SP.turn : 0;
      const O3 = (c, p) => { const q = flat(p); W(c, num(q.x)); W(c + 10, num(q.y)); W(c + 20, num(SP ? SP.z : 0)); };
      const facing = () => { if (SP && !SP.up) { W(210, num(SP.n.x)); W(220, num(SP.n.y)); W(230, num(SP.n.z)); } };
      const along = (c, v) => { const q = Ent.hasPlane(e) ? { x: e.plane.x.x * v.x + e.plane.y.x * v.y, y: e.plane.x.y * v.x + e.plane.y.y * v.y, z: (e.plane.x.z || 0) * v.x + (e.plane.y.z || 0) * v.y } : v; W(c, num(q.x)); W(c + 10, num(q.y)); W(c + 20, num(q.z || 0)); };      // a direction in space
      const textEnt = (pr, layerEnt, style) => {
        if (!pr || !pr.p) return;
        W(0, 'TEXT'); W(5, H()); W(330, owner); W(100, 'AcDbEntity'); psCode(); W(8, layerEnt.layer || '0');
        if (layerEnt.color != null) W(62, layerEnt.color);
        if (layerEnt.trueColor != null) W(420, layerEnt.trueColor);
        W(100, 'AcDbText'); O3(10, pr.p); W(40, num(pr.h)); W(1, txt(pr.s)); W(50, deg((pr.rot || 0) + TURN));
        if (pr.wf && pr.wf !== 1) W(41, num(pr.wf));
        W(7, style && styles[style] ? style : 'Standard');
        if (pr.align === 'center' || pr.align === 'right') { W(72, pr.align === 'center' ? 1 : 2); O3(11, pr.p); }
        facing(); W(100, 'AcDbText');
      };
      const primToEnts = (pr, base) => {          // geometry primitives -> simple entities
        if (pr.k === 'seg') { const E = { ...base }; head2(E, 'LINE', 'AcDbLine'); P3(10, pr.a); P3(11, pr.b); }
        else if (pr.k === 'arc') { head2(base, 'ARC', 'AcDbCircle'); O3(10, pr.c); W(40, num(pr.r)); facing(); W(100, 'AcDbArc'); W(50, deg(pr.a1 + TURN)); W(51, deg(pr.a2 + TURN)); }
        else if (pr.k === 'circ') { head2(base, 'CIRCLE', 'AcDbCircle'); O3(10, pr.c); W(40, num(pr.r)); facing(); }
        else if (pr.k === 'tri') { head2(base, 'SOLID', 'AcDbTrace'); O3(10, pr.pts[0]); O3(11, pr.pts[1]); O3(12, pr.pts[2]); O3(13, pr.pts[2]); facing(); }
        else if (pr.k === 'fill') hatchEnt({ ...base, pattern: 'SOLID', loops: pr.loops });
        else if (pr.k === 'text') textEnt(pr, base, base.style);
      };
      function head2(E, type, sub) {
        W(0, type); W(5, takeHandle(E._dxfHandle)); W(330, owner); W(100, 'AcDbEntity'); psCode(); W(8, E.layer || '0');
        if (E.lt) W(6, E.lt);
        if (E.ltScale != null && E.ltScale !== 1) W(48, num(E.ltScale));
        if (E.color != null) W(62, E.color);
        if (E.trueColor != null) W(420, E.trueColor);
        if (E.lw != null) W(370, lwRaw(E));
        W(100, sub);
      }
      function hatchEnt(E) {
        const at = SP && SP.m && !E.pat ? SP.m : [1, 0, 0, 1, 0, 0]; if (SP && SP.m) E = Ent.transform({ ...E, type: 'hatch', plane: undefined }, SP.m);      // at: the lines of the pattern go through the origin of its plane
        head2(E, 'HATCH', 'AcDbHatch');
        W(10, 0); W(20, 0); W(30, num(SP ? SP.z : 0)); if (SP && !SP.up) facing(); else { W(210, 0); W(220, 0); W(230, 1); }
        const solid = E.pattern === 'SOLID' && !E.pat;
        const named = E.pattern && E.pattern !== '_USER' && E.pattern !== 'SOLID';
        const pname = solid ? 'SOLID' : (E.pat && !named ? '_USER' : (E.pattern || 'ANSI31'));
        const ptype = solid || !E.pat ? 1 : (named ? (HATCH_PATTERNS[E.pattern] ? 1 : 2) : 0);
        W(2, pname); W(70, solid ? 1 : 0); W(71, 0);
        W(91, E.loops.length);
        E.loops.forEach((l, i) => {
          W(92, i === 0 ? 3 : 2); W(72, 0); W(73, 1); W(93, l.length);
          for (const p of l) { W(10, num(p.x)); W(20, num(p.y)); }
          W(97, 0);
        });
        W(75, 0); W(76, ptype);
        if (!solid) {
          const fams = E.pat || (HATCH_PATTERNS[E.pattern] || []).map((f) => {
            const s = E.scale || 1, ang = E.angle || 0, co = Math.cos(ang), si = Math.sin(ang);
            return { a: f.a + G.deg(ang), ox: (f.ox * co - f.oy * si) * s + at[4], oy: (f.ox * si + f.oy * co) * s + at[5], dx: f.dx * s, dy: f.dy * s, dash: f.dash ? f.dash.map((d) => d * s) : null };
          });
          W(52, deg(E.angle || 0)); W(41, num(E.scale || 1)); W(77, 0);
          W(78, fams.length);
          for (const f of fams) {
            const a = G.rad(f.a), u = { x: Math.cos(a), y: Math.sin(a) }, n = { x: -u.y, y: u.x };
            W(53, num(f.a)); W(43, num(f.ox)); W(44, num(f.oy));
            W(45, num(u.x * f.dx + n.x * f.dy)); W(46, num(u.y * f.dx + n.y * f.dy));
            const dash = f.dash || [];
            W(79, dash.length); dash.forEach((d) => W(49, num(d)));
          }
        }
        W(98, 0);
      }

      /* Complex Cadora objects: draw their geometry inside an anonymous block (so every CAD
         shows the right picture) and attach the exact Cadora object as private XDATA on the
         INSERT. Re-opening in Cadora restores the object and discards the placeholder block. */
      const isComplex = (COMPLEX.has(e.type) && !(e.type === 'gdtol' && Array.isArray(e.rows) && typeof DxfProxy !== 'undefined')) || (e.type === 'dim' && (e.kind === 'arcl' || e.breaks));
      const payload = isComplex ? { full: true, v: cleanPayload(e), ps: ps || undefined } : null;
      if (isComplex && e.type === 'image' && payload.v.src && String(payload.v.src).length > 12000) { payload.v.src = ''; payload.v.lost = 'image-data'; }
      const payloadFits = payload && (() => { try { return JSON.stringify(payload).replace(/\\\\U\+/g, '\\u005cU+').length <= 15000; } catch (_) { return false; } })();
      if (isComplex && (payloadFits || (e.type !== 'solid' && e.type !== 'helix'))) {
        const name = `*W${++ancCount}`;
        const blk = { name, rec: H(), blk: H(), end: H(), base: { x: 0, y: 0 }, flags: 1, ents: null, prims: Ent.prims(e), src: e };
        blocks.push(blk);
        const ih = takeHandle(e._dxfHandle);
        W(0, 'INSERT'); W(5, ih); W(330, owner); W(100, 'AcDbEntity'); psCode(); W(8, e.layer || '0');
        if (e.lt) W(6, e.lt);
        if (e.color != null) W(62, e.color);
        if (e.trueColor != null) W(420, e.trueColor);
        if (e.lw != null) W(370, lwRaw(e));
        W(100, 'AcDbBlockReference'); W(2, name); O3(10, { x: 0, y: 0 });
        W(41, 1); W(42, 1); W(43, 1); W(50, deg(TURN)); facing();
        if (payloadFits) xd(payload);
        return;
      }

      switch (e.type) {
        case 'gdtol': {
          // a feature control frame read from AutoCAD (or changed after reading) is written as a TOLERANCE
          const dsName = e.dimstyle && dsNames.includes(e.dimstyle) ? e.dimstyle : 'Standard';
          const ds = dimStyles[dsName] || {};
          head('TOLERANCE', 'AcDbFcf'); W(3, dsName); P3(10, { x: e.x, y: e.y });
          W(1, DxfProxy.tolString(e.rows)); facing(); along(11, { x: Math.cos(e.rot || 0), y: Math.sin(e.rot || 0) });
          const txtH = (e.h || 5) / 2, styleH = (+ds.txt || 2.5) * (+ds.scale || 1);
          if (Math.abs(txtH - styleH) > 1e-9) {   // a changed frame height: DIMTXT override on this object
            W(1001, 'ACAD'); W(1000, 'DSTYLE'); W(1002, '{'); W(1070, 140); W(1040, num(txtH)); W(1070, 40); W(1040, 1); W(1002, '}');
          }
          break;
        }
        case 'line': head('LINE', 'AcDbLine'); P3(10, { x: e.x1, y: e.y1 }); P3(11, { x: e.x2, y: e.y2 }); break;
        case 'circle': head('CIRCLE', 'AcDbCircle'); O3(10, { x: e.cx, y: e.cy }); W(40, num(e.r)); facing(); break;
        case 'point': head('POINT', 'AcDbPoint'); P3(10, { x: e.x, y: e.y }); break;
        case 'xline': case 'ray': { const u = G.norm({ x: e.dx, y: e.dy }); head(e.type === 'ray' ? 'RAY' : 'XLINE', e.type === 'ray' ? 'AcDbRay' : 'AcDbXline'); P3(10, { x: e.x, y: e.y }); along(11, u); break; }
        case 'wipeout': head('LWPOLYLINE', 'AcDbPolyline'); W(90, e.pts.length); W(70, 1); W(43, 0); if (SP) W(38, num(SP.z)); e.pts.map(flat).forEach((p) => { W(10, num(p.x)); W(20, num(p.y)); }); facing(); break;
        case 'region': e.loops.forEach((l, i) => { if (i) { /* each loop its own polyline */ } head('LWPOLYLINE', 'AcDbPolyline'); W(90, l.length); W(70, 1); W(43, 0); if (SP) W(38, num(SP.z)); l.map(flat).forEach((p) => { W(10, num(p.x)); W(20, num(p.y)); }); facing(); }); break;
        case 'arc': head('ARC', 'AcDbCircle'); O3(10, { x: e.cx, y: e.cy }); W(40, num(e.r)); facing(); W(100, 'AcDbArc'); W(50, deg(e.a1 + TURN)); W(51, deg(e.a2 + TURN)); break;
        case 'pline': {
          head('LWPOLYLINE', 'AcDbPolyline'); W(90, e.pts.length); W(70, e.closed ? 1 : 0); W(43, 0); if (SP) W(38, num(SP.z));
          e.pts.forEach((p0, i) => { const p = flat(p0); W(10, num(p.x)); W(20, num(p.y)); const b = e.bulges ? e.bulges[i] : 0; if (b) W(42, num(b)); });
          facing(); break;
        }
        case 'spline': {   // the exact curve as a cubic B-spline of Bezier spans, plus the fit points
          const bz = Ent.splineBeziers(e);
          if (!bz.length) break;
          const ctrl = [bz[0][0]], knots = [0, 0, 0, 0];
          bz.forEach((s, i) => { ctrl.push(s[1], s[2], s[3]); knots.push(i + 1, i + 1, i + 1); });
          knots.push(bz.length);
          head('SPLINE', 'AcDbSpline'); if (SP && !SP.up) facing(); else { W(210, 0); W(220, 0); W(230, 1); }
          W(70, 8 | (e.closed ? 1 : 0)); W(71, 3); W(72, knots.length); W(73, ctrl.length); W(74, e.pts.length);
          W(42, '0.0000000001'); W(43, '0.0000000001'); W(44, '0.0000000001');
          knots.forEach((k) => W(40, num(k)));
          ctrl.forEach((p) => P3(10, p));
          e.pts.forEach((p) => P3(11, p));
          break;
        }
        case 'ellipse': {
          head('ELLIPSE', 'AcDbEllipse'); P3(10, { x: e.cx, y: e.cy });
          // DXF requires the longer axis first. Rotate the parameter basis with it.
          const swap = e.rb > e.ra, shift = swap ? Math.PI / 2 : 0;
          const angle = (e.rot || 0) + shift, major = Math.max(e.ra, e.rb);
          along(11, { x: major * Math.cos(angle), y: major * Math.sin(angle) });
          if (SP && !SP.up) facing(); else { W(210, 0); W(220, 0); W(230, 1); }
          W(40, major ? Math.min(e.ra, e.rb) / major : 1);
          W(41, e.a1 == null ? 0 : G.normAng(e.a1 - shift));
          W(42, e.a1 == null ? G.TAU : G.normAng(e.a2 - shift));
          break;
        }
        case 'text': {
          const st = e.style && styles[e.style] ? e.style : 'Standard';
          const al = e.align === 'center' ? 1 : e.align === 'right' ? 2 : 0;
          const body = txt(e.field && Ent.fieldText ? Ent.fieldText(e) : e.text);   // fields are written with their current value
          if (body.length > 250) {      // TEXT is limited to 255 bytes; use MTEXT so long labels stay readable
            head('MTEXT', 'AcDbMText'); P3(10, { x: e.x, y: e.y }); W(40, num(e.h));
            W(71, e.align === 'center' ? 8 : e.align === 'right' ? 9 : 7); W(72, 1);
            let rest = body;
            while (rest.length > 250) { W(3, rest.slice(0, 250)); rest = rest.slice(250); }
            W(1, rest); W(7, st); facing(); along(11, { x: Math.cos(e.rot || 0), y: Math.sin(e.rot || 0) });
            xd({ full: true, v: cleanPayload(e), ps: ps || undefined });
            break;
          }
          head('TEXT', 'AcDbText'); O3(10, { x: e.x, y: e.y }); W(40, num(e.h)); W(1, body); W(50, deg((e.rot || 0) + TURN));
          if (e.wf != null) W(41, num(e.wf));
          W(7, st);
          if (al) { W(72, al); O3(11, { x: e.x, y: e.y }); }
          facing(); W(100, 'AcDbText');
          xdOverlay(e, ['anno', 'font', 'bold', 'italic', ...(rawText(e.text) ? ['text'] : [])]);
          break;
        }
        case 'mtext': {
          const off = e.align === 'center' ? (e.w || 0) / 2 : e.align === 'right' ? (e.w || 0) : 0;
          const ca = Math.cos(e.rot || 0), sa = Math.sin(e.rot || 0);
          head('MTEXT', 'AcDbMText'); P3(10, { x: e.x + off * ca, y: e.y + off * sa }); W(40, num(e.h)); W(41, num(e.w || 0));
          W(71, e.align === 'center' ? 2 : e.align === 'right' ? 3 : 1); W(72, 1);
          let s = mtxt(e.text);
          while (s.length > 250) { W(3, s.slice(0, 250)); s = s.slice(250); }
          W(1, s); W(7, e.style && styles[e.style] ? e.style : 'Standard'); facing(); along(11, { x: Math.cos(e.rot || 0), y: Math.sin(e.rot || 0) });
          xdOverlay(e, ['anno', 'wf', ...(rawText(e.text) ? ['text'] : [])]);
          break;
        }
        case 'hatch': {
          hatchEnt(e);
          const hx = { ...(Ent.hasPlane && Ent.hasPlane(e) ? { plane: e.plane } : {}), ...(e.grad ? { grad: e.grad } : {}), ...(e.color != null && e.trueColor != null ? { color: e.color } : {}) };
          if (Object.keys(hx).length || ps) xd({ ...(Object.keys(hx).length ? { x: hx } : {}), ...(ps ? { ps: true } : {}) });
          break;
        }
        case 'attdef': {
          const st = e.style && styles[e.style] ? e.style : 'Standard';
          const al = e.align === 'center' ? 1 : e.align === 'right' ? 2 : 0;
          head('ATTDEF', 'AcDbText'); O3(10, { x: e.x, y: e.y }); W(40, num(e.h)); W(1, txt(e.def || '')); W(50, deg((e.rot || 0) + TURN)); W(7, st);
          if (e.wf != null) W(41, num(e.wf));
          if (al) { W(72, al); O3(11, { x: e.x, y: e.y }); }
          facing(); W(100, 'AcDbAttributeDefinition'); W(3, txt(e.prompt || e.tag)); W(2, e.tag); W(70, e.invisible ? 1 : 0);
          xdOverlay(e, ['anno', ...(rawText(e.def) ? ['def'] : []), ...(rawText(e.prompt) ? ['prompt'] : [])]);
          break;
        }
        case 'insert': {
          const def = (doc.blocks || {})[e.name];
          const atts = def ? Ent.attribItems(e, def) : [];
          const insH = takeHandle(e._dxfHandle);
          W(0, 'INSERT'); W(5, insH); W(330, owner); W(100, 'AcDbEntity'); psCode(); W(8, e.layer || '0');
          if (e.color != null) W(62, e.color);
          if (e.trueColor != null) W(420, e.trueColor);
          if (e.lt) W(6, e.lt);
          if (e.lw != null) W(370, lwRaw(e));
          W(100, 'AcDbBlockReference'); if (atts.length) W(66, 1);
          W(2, e.name); if (SP) O3(10, { x: e.x, y: e.y }); else { W(10, num(e.x)); W(20, num(e.y)); W(30, num(e.z || 0)); } W(41, num(e.sx == null ? 1 : e.sx)); W(42, num(e.sy == null ? 1 : e.sy)); W(43, num(zScale(e))); W(50, deg((e.rot || 0) + TURN)); facing();
          xdOverlay(e, ['anno'], Ent.isTall && Ent.isTall(e, doc.blocks || {}) ? { a: 1 } : null);
          if (atts.length) {
            const co = Math.cos(e.rot || 0), si = Math.sin(e.rot || 0), sx = e.sx == null ? 1 : e.sx, sy = e.sy == null ? 1 : e.sy;
            const base = def.base || { x: 0, y: 0 };
            const m = [co * sx, si * sx, -si * sy, co * sy, 0, 0];
            m[4] = e.x - (m[0] * base.x + m[2] * base.y); m[5] = e.y - (m[1] * base.x + m[3] * base.y);
            for (const a of atts) {
              const p = G.ap(m, { x: a.x, y: a.y });
              const rot = Math.atan2(m[1] * Math.cos(a.rot || 0) + m[3] * Math.sin(a.rot || 0), m[0] * Math.cos(a.rot || 0) + m[2] * Math.sin(a.rot || 0));
              const al = a.align === 'center' ? 1 : a.align === 'right' ? 2 : 0;
              W(0, 'ATTRIB'); W(5, H()); W(330, insH); W(100, 'AcDbEntity'); W(8, a.layer === '0' || !a.layer ? (e.layer || '0') : a.layer);
              if (a.color != null) W(62, a.color);
              W(100, 'AcDbText'); if (SP) O3(10, p); else { W(10, num(p.x)); W(20, num(p.y)); W(30, num(e.z || 0)); } W(40, num(a.h * Math.abs(sy))); W(1, txt(a.value)); W(50, deg(rot + TURN)); if (a.wf != null) W(41, num(a.wf)); W(7, a.style && styles[a.style] ? a.style : 'Standard');
              if (al) { W(72, al); if (SP) O3(11, p); else { W(11, num(p.x)); W(21, num(p.y)); W(31, num(e.z || 0)); } }
              facing(); W(100, 'AcDbAttribute'); W(2, a.tag); W(70, a.inv ? 1 : 0);
            }
            W(0, 'SEQEND'); W(5, H()); W(330, insH); W(100, 'AcDbEntity'); W(8, e.layer || '0');
          }
          break;
        }
        case 'dim': {
          if (e.kind === 'arcl') { Ent.prims(e).forEach((pr) => primToEnts(pr, { layer: e.layer, color: e.color })); break; }
          // an imported dimension nothing has changed on goes back with AutoCAD's own picture and text position;
          // a moved / turned / scaled / mirrored one keeps the picture as a new block written from its transformed graphics
          const pic = e._pic && e._pic.sig && e._pic.name && !e._pic.m && !e._af && !e.breaks && userBlocks[e._pic.name] && Ent.dimPicSig(e, dimStyles) === e._pic.sig ? e._pic : null;
          const keptPic = !pic && e._pic && !!Ent.dimPicture(e);
          let name;
          if (pic) name = pic.name;
          else {
            do { name = `*D${++dimCount}`; } while (userBlocks[name] || (doc.blocks || {})[name]);   // never reuse an imported *D name
            blocks.push({ name, rec: H(), blk: H(), end: H(), base: { x: 0, y: 0 }, flags: 1, ents: null, prims: Ent.prims(e), src: e, on: e.plane });
          }
          const ds = dsH[e.dimstyle] ? e.dimstyle : 'Standard';
          const tp = pic && Array.isArray(pic.tm) ? { x: pic.tm[0], y: pic.tm[1] } : (Ent.prims(e).find((p) => p.k === 'text') || { p: { x: e.ox, y: e.oy } }).p;
          head('DIMENSION', 'AcDbDimension'); W(2, name);
          let type, def10;
          if (e.kind === 'rad' || e.kind === 'dia') {
            const c = { x: e.x1, y: e.y1 }, o = { x: e.ox, y: e.oy };
            const d = G.norm(G.sub(o, c)), pa = G.add(c, G.mul(d.x || d.y ? d : { x: 1, y: 0 }, e.r)), pb = G.sub(c, G.mul(d.x || d.y ? d : { x: 1, y: 0 }, e.r));
            type = e.kind === 'rad' ? 4 : 3; def10 = e.kind === 'rad' ? c : pb;
            P3(10, def10); O3(11, tp); W(70, type | 32); W(1, e.text || ''); W(3, ds); facing();
            W(100, e.kind === 'rad' ? 'AcDbRadialDimension' : 'AcDbDiametricDimension'); P3(15, pa); W(40, 0);
          } else if (e.kind === 'ang') {
            P3(10, { x: e.x2, y: e.y2 }); O3(11, e.tpx != null ? { x: e.tpx, y: e.tpy } : tp); W(70, 2 | 32 | (e.tpx != null ? 128 : 0)); W(1, e.text || ''); W(3, ds); facing();
            W(100, 'AcDb2LineAngularDimension'); P3(13, { x: e.vx, y: e.vy }); P3(14, { x: e.x1, y: e.y1 }); P3(15, { x: e.vx, y: e.vy }); O3(16, { x: e.ox, y: e.oy });
          } else if (e.kind === 'ord') {
            P3(10, { x: e.bx || 0, y: e.by || 0 }); O3(11, tp); W(70, 6 | 32 | (e.axis === 'y' ? 0 : 64)); W(1, e.text || ''); W(3, ds); facing();
            W(100, 'AcDbOrdinateDimension'); P3(13, { x: e.x1, y: e.y1 }); P3(14, { x: e.ox, y: e.oy });
          } else {
            const g = Ent.dimGeom(e);
            const aligned = e.rot == null;
            P3(10, g.d2); O3(11, e.tpx != null ? { x: e.tpx, y: e.tpy } : tp); W(70, (aligned ? 1 : 0) | 32 | (e.tpx != null ? 128 : 0)); W(1, e.text || ''); W(3, ds); facing();
            W(100, 'AcDbAlignedDimension'); P3(13, g.p1); P3(14, g.p2);
            if (!aligned) { W(50, deg(e.rot + TURN)); W(100, 'AcDbRotatedDimension'); }
          }
          // tolerance / precision set on this dimension only: AutoCAD's per-object DSTYLE overrides
          // (the same codes as the DIMSTYLE table), so AutoCAD and Cadora both show them after a save
          {
            const ov = [];
            if (e.tolMode != null) { ov.push([71, 1070, e.tolMode === 'symmetric' || e.tolMode === 'deviation' ? 1 : 0], [72, 1070, e.tolMode === 'limits' ? 1 : 0]); }
            if (e.tolUpper != null) ov.push([47, 1040, Math.abs(+e.tolUpper || 0)]);
            if (e.tolLower != null) ov.push([48, 1040, Math.abs(+e.tolLower || 0)]);
            if (e.tolFac != null) ov.push([146, 1040, +e.tolFac || 1]);
            if (e.tolJust != null) ov.push([283, 1070, e.tolJust === 'bottom' ? 0 : e.tolJust === 'top' ? 2 : 1]);
            if (e.tolDec != null) ov.push([272, 1070, Math.round(+e.tolDec)]);
            if (e.dec != null) ov.push([271, 1070, Math.round(+e.dec)]);
            if (e.lfac != null) ov.push([144, 1040, +e.lfac || 1]);
            if (ov.length) {
              W(1001, 'ACAD'); W(1000, 'DSTYLE'); W(1002, '{');
              for (const [c, k, v] of ov) { W(1070, c); W(k, k === 1070 ? v : num(v)); }
              W(1002, '}');
            }
          }
          xdOverlay(e, ['prefix', 'suffix', 'h', 'anno', 'ox', 'oy', 'r', 'kind', 'tolMode', 'tolUpper', 'tolLower', 'tolFac', 'tolDec', 'tolJust', 'dec', 'lfac', 'plane'], (pic || keptPic) ? { pic: 1 } : null);   // pic: the block is the dimension's picture
          break;
        }
        case 'poly3d': {
          const plH = takeHandle(e._dxfHandle);
          W(0, 'POLYLINE'); W(5, plH); W(330, owner); W(100, 'AcDbEntity'); psCode(); W(8, e.layer || '0');
          if (e.color != null) W(62, e.color);
          if (e.trueColor != null) W(420, e.trueColor);
          W(100, 'AcDb3dPolyline'); W(66, 1); W(10, 0); W(20, 0); W(30, 0); W(70, (e.closed ? 1 : 0) | 8);
          for (const p of (e.pts || [])) {
            W(0, 'VERTEX'); W(5, H()); W(330, plH); W(100, 'AcDbEntity'); W(8, e.layer || '0');
            W(100, 'AcDbVertex'); W(100, 'AcDb3dPolylineVertex'); W(10, num(p.x)); W(20, num(p.y)); W(30, num(p.z || 0)); W(70, 32);
          }
          W(0, 'SEQEND'); W(5, H()); W(330, plH); W(100, 'AcDbEntity'); W(8, e.layer || '0');
          break;
        }
        case 'leader': case 'table': Ent.prims(e).forEach((pr) => primToEnts(pr, { layer: e.layer, color: e.color, lt: e.lt, lw: e.lw, style: e.style })); break;
        case 'image': break;
        case 'vport': {
          if (!ps) break;
          head('VIEWPORT', 'AcDbViewport');
          W(10, num((e.x1 + e.x2) / 2)); W(20, num((e.y1 + e.y2) / 2)); W(30, 0);
          W(40, num(e.x2 - e.x1)); W(41, num(e.y2 - e.y1));
          if (inactiveLayout) { W(68, 0); W(69, 0); } else { W(68, 1); W(69, 2); }
          W(12, num(e.cx || 0)); W(22, num(e.cy || 0));
          W(13, 0); W(23, 0); W(14, 10); W(24, 10); W(15, 10); W(25, 10);
          W(16, 0); W(26, 0); W(36, 1); W(17, 0); W(27, 0); W(37, 0);
          W(42, 50); W(43, 0); W(44, 0); W(45, num((e.y2 - e.y1) / (e.k || 1))); W(50, 0); W(51, 0); W(72, 100); W(90, 0);
          break;
        }
        case 'solid': {   // as 3DFACEs (AutoCAD's ACIS solids cannot be written without the ACIS kernel)
          const m = Solid3D.world(e), v = m.v, X = (c, i) => { W(c, num(v[3 * i])); W(c + 10, num(v[3 * i + 1])); W(c + 20, num(v[3 * i + 2])); };
          for (let i = 0; i < m.t.length; i += 3) { head('3DFACE', 'AcDbFace'); X(10, m.t[i]); X(11, m.t[i + 1]); X(12, m.t[i + 2]); X(13, m.t[i + 2]); }
          break;
        }
        case 'helix': {
          const p = Solid3D.helixPath(e);
          for (let i = 0; i < p.length - 1; i++) { head('LINE', 'AcDbLine'); W(10, num(p[i][0])); W(20, num(p[i][1])); W(30, num(p[i][2])); W(11, num(p[i + 1][0])); W(21, num(p[i + 1][1])); W(31, num(p[i + 1][2])); }
          break;
        }
        default: Ent.prims(e).forEach((pr) => primToEnts(pr, { layer: e.layer, color: e.color }));
      }
      if (!xdDone && (ps || (e.color != null && e.trueColor != null) || (Ent.hasPlane && Ent.hasPlane(e)))) {
        const extra = {};
        if (e.type === 'vport' && ps) { extra.locked = !!e.locked; if (e.clipN && e.clipN.length >= 3) extra.clipN = e.clipN; }
        if (e.color != null && e.trueColor != null) extra.color = e.color;
        if (Ent.hasPlane && Ent.hasPlane(e) && e.type !== 'solid') extra.plane = e.plane;
        xd({ ...(Object.keys(extra).length ? { x: extra } : {}), ...(ps ? { ps: true } : {}) });
      }
    }

    /* ---------- build bodies ---------- */
    /* Old DXF handle -> handle we actually emit. Preserved foreign records keep pointing at
       the right owner even though tables and blocks are renumbered. */
    const ownerMap = {};
    const mapOwner = (kind, name, to) => {
      const old = (tableHandles[kind] || {})[name];
      if (old) ownerMap[String(old).toUpperCase()] = to;
    };
    mapOwner('blockRec', '*Model_Space', h.msRec);
    mapOwner('blockRec', '*Paper_Space', h.psRec);
    for (const [name, def] of Object.entries(doc.blocks || {})) { const b = userBlocks[name]; if (b) mapOwner('blockRec', name, b.rec); }
    const emitRaw = (buf, rec, owner, remap, addPaper) => {
      if (!rec || !rec.type) return;
      let paperDone = !addPaper;
      buf.push('0', String(rec.type));
      const gs = rec.groups || [];
      // a record without its own handle (hand-made or from a minimal DXF) still needs one, and an owner
      if (!gs.some(([c]) => String(c) === '5')) { buf.push('5', H()); if (owner != null && !gs.some(([c]) => String(c) === '330')) buf.push('330', owner); }
      for (const [c, v] of gs) {
        let vv = String(v);
        if (String(c) === '330') {
          const up = vv.toUpperCase();
          if (rec.owner && up === String(rec.owner).toUpperCase() && owner != null) vv = owner;
          else if (remap && remap[up]) vv = remap[up];
        }
        if (String(c) === '67' && vv.trim() === '1') paperDone = true;
        buf.push(String(c), dxfVal(c, vv));
        if (!paperDone && String(c) === '100' && vv === 'AcDbEntity') { buf.push('67', '1'); paperDone = true; }
      }
      if (!paperDone) buf.push('67', '1');
    };
    const msBody = [];
    for (const e of doc.entities) emit(msBody, e, h.msRec);
    for (const rec of raw.entities || []) emitRaw(msBody, rec, h.msRec, ownerMap);
    const psBody = [];
    const psLayout = (doc.layouts || [])[0];
    if (psLayout) for (const e of psLayout.ents || []) emit(psBody, e, h.psRec, true);
    /* Drawings with more than one layout in use keep every layout: layouts after the first are written
       as *Paper_Space0, *Paper_Space1 ... blocks with their own LAYOUT objects (names, tab order, paper). */
    const allLayouts = doc.layouts || [];
    const multiLayout = allLayouts.length > 1 && allLayouts.slice(1).some((L) => (L.ents || []).length || L.dxfRec);
    const extraLayouts = multiLayout ? allLayouts.slice(1).map((L, k) => ({ L, name: `*Paper_Space${k}`, rec: H(), blk: H(), end: H(), lay: H(), body: [] })) : [];
    if (multiLayout) { h.layModel = H(); h.layFirst = H(); h.layoutDict = H(); }
    if (psLayout && psLayout.dxfRec) ownerMap[String(psLayout.dxfRec).toUpperCase()] = h.psRec;
    for (const x of extraLayouts) if (x.L.dxfRec) ownerMap[String(x.L.dxfRec).toUpperCase()] = x.rec;
    const sheetVp = (buf, L, owner) => {   // the layout's own sheet viewport, written first as AutoCAD does
      const [pw, ph] = paperMM(L);
      buf.push('0', 'VIEWPORT', '5', H(), '330', owner, '100', 'AcDbEntity', '67', '1', '8', '0', '100', 'AcDbViewport',
        '10', String(num(pw / 2)), '20', String(num(ph / 2)), '30', '0', '40', String(num(pw)), '41', String(num(ph)), '68', '0', '69', '0',
        '12', String(num(pw / 2)), '22', String(num(ph / 2)), '13', '0', '23', '0', '14', '10', '24', '10', '15', '10', '25', '10',
        '16', '0', '26', '0', '36', '1', '17', '0', '27', '0', '37', '0', '42', '50', '43', '0', '44', '0', '45', String(num(ph)), '50', '0', '51', '0', '72', '100', '90', '32768');
    };
    for (const x of extraLayouts) {
      inactiveLayout = true;
      try {
        sheetVp(x.body, x.L, x.rec);
        for (const e of x.L.ents || []) emit(x.body, e, x.rec, true);
      } finally { inactiveLayout = false; }
    }
    const isSheet = (rec) => rec.type === 'VIEWPORT' && (rec.sheet || String(((rec.groups || []).find((p) => +p[0] === 69) || [])[1] || '').trim() === '1');
    for (const rec of raw.paper || []) {
      if (multiLayout && isSheet(rec)) continue;   // every layout gets its own sheet viewport written above
      const own = String(rec.owner || '').toUpperCase();
      const x = own && extraLayouts.find((t) => t.L.dxfRec && String(t.L.dxfRec).toUpperCase() === own);
      if (x) emitRaw(x.body, rec, x.rec, ownerMap, true); else emitRaw(psBody, rec, h.psRec, ownerMap, true);
    }
    const picOn = new Map();      // the kept pictures of dimensions that lie at a height or on a plane: they lie there too
    for (const list of [doc.entities, ...(doc.layouts || []).map((L) => L && L.ents), ...Object.values(doc.blocks || {}).map((b) => b && b.ents)]) for (const e of list || []) if (e.type === 'dim' && e._pic && e._pic.name && Ent.hasPlane && Ent.hasPlane(e)) picOn.set(e._pic.name, e.plane);
    const buildBody = (b) => {
      if (b.body) return;
      b.body = [];
      if (b.prims) {
        const src = b.src;
        const base = { layer: src.layer, color: src.color, lt: src.lt, lw: src.lw, style: src.style };
        const tmp = [];
        for (const pr of b.prims) {
          if (pr.k === 'seg') tmp.push({ ...base, type: 'line', x1: pr.a.x, y1: pr.a.y, x2: pr.b.x, y2: pr.b.y });
          else if (pr.k === 'arc') tmp.push({ ...base, type: 'arc', cx: pr.c.x, cy: pr.c.y, r: pr.r, a1: pr.a1, a2: pr.a2 });
          else if (pr.k === 'tri') tmp.push({ ...base, type: 'hatch', pattern: 'SOLID', loops: [pr.pts] });
          else if (pr.k === 'fill') tmp.push({ ...base, type: 'hatch', pattern: 'SOLID', loops: pr.loops });
          else if (pr.k === 'text') tmp.push({ ...base, type: 'text', x: pr.p.x, y: pr.p.y, h: pr.h, rot: pr.rot, text: pr.s, align: pr.align });
        }
        if (b.on) for (const t of tmp) t.plane = b.on;
        tmp.forEach((t) => emit(b.body, t, b.rec));
      } else (b.ents || []).forEach((t) => emit(b.body, picOn.has(b.name) && !t.plane && !t.z && t.type !== 'poly3d' ? { ...t, plane: picOn.get(b.name) } : t, b.rec));
      for (const rec of b.raw || []) emitRaw(b.body, rec, b.rec, ownerMap);
    };
    for (let k = 0; k < blocks.length; k++) buildBody(blocks[k]);   // emit() may append anonymous blocks

    /* ---------- HEADER ---------- */
    const hv = new Map();
    const putHV = (k, groups) => hv.set(k, groups);
    putHV('$ACADVER', [[1, 'AC1015']]);
    putHV('$DWGCODEPAGE', [[3, 'ANSI_1252']]);
    putHV('$INSUNITS', [[70, String(units)]]);
    putHV('$MEASUREMENT', [[70, units === 1 || units === 2 ? '0' : '1']]);
    putHV('$LTSCALE', [[40, String(num(doc.ltScale == null ? 1 : doc.ltScale))]]);
    if (doc.curLtScale != null && doc.curLtScale !== 1) putHV('$CELTSCALE', [[40, String(num(doc.curLtScale))]]);
    putHV('$DIMSTYLE', [[2, 'Standard']]);
    putHV('$TEXTSTYLE', [[7, 'Standard']]);
    putHV('$CLAYER', [[8, doc.currentLayer || '0']]);
    for (const [k, groups] of Object.entries(headerCodes)) {
      if (k === '$HANDSEED' || k === '$ACADVER' || k === '$INSUNITS' || k === '$CLAYER' || k === '$LTSCALE' || k === '$MEASUREMENT') continue;
      if (Array.isArray(groups) && groups.length) putHV(k, groups);
    }
    if (doc.units) putHV('$INSUNITS', [[70, String(units)]]);
    putHV('$HANDSEED', [[5, 'FFFF']]);
    w(0, 'SECTION'); w(2, 'HEADER');
    for (const [k, groups] of hv) { w(9, k); for (const [c, v] of groups) w(c, v); }
    const seedIdx = out.length - 1;
    w(0, 'ENDSEC');
    w(0, 'SECTION'); w(2, 'CLASSES');
    for (const rec of raw.classes || []) emitRaw(out, rec, null, ownerMap);
    w(0, 'ENDSEC');

    /* ---------- TABLES ---------- */
    w(0, 'SECTION'); w(2, 'TABLES');
    const table = (name, handle, count, body) => { w(0, 'TABLE'); w(2, name); w(5, handle); w(330, 0); w(100, 'AcDbSymbolTable'); w(70, count); body(); w(0, 'ENDTAB'); };
    const rec = (type, handle, owner, sub, name, flags) => { w(0, type); w(5, handle); w(330, owner); w(100, 'AcDbSymbolTableRecord'); w(100, sub); w(2, name); w(70, flags || 0); };
    table('VPORT', h.vportT, 1, () => {
      rec('VPORT', h.vport, h.vportT, 'AcDbViewportTableRecord', '*Active', 0);
      w(10, 0); w(20, 0); w(11, 1); w(21, 1); w(12, 0); w(22, 0); w(13, 0); w(23, 0); w(14, 10); w(24, 10); w(15, 10); w(25, 10);
      w(16, 0); w(26, 0); w(36, 1); w(17, 0); w(27, 0); w(37, 0); w(40, 100); w(41, 1.5); w(42, 50); w(43, 0); w(44, 0); w(50, 0); w(51, 0);
      w(71, 0); w(72, 100); w(73, 1); w(74, 3); w(75, 0); w(76, 0); w(77, 0); w(78, 0);
    });
    const lts = Object.entries(allLtypes).filter(([n]) => !/^BY(BLOCK|LAYER)$/i.test(n));
    table('LTYPE', h.ltypeT, lts.length + 2, () => {
      const lt = (handle, name, desc, pat, codes) => {
        rec('LTYPE', handle, h.ltypeT, 'AcDbLinetypeTableRecord', name, 0);
        if (codes && codes.length) { for (const [c, v] of codes) w(c, v); return; }
        w(3, desc || name); w(72, 65); w(73, pat.length);
        w(40, pat.reduce((a, b) => a + Math.abs(b), 0)); pat.forEach((d) => { w(49, d); w(74, 0); });
      };
      lt(h.ltByBlock, 'ByBlock', '', []); lt(h.ltByLayer, 'ByLayer', '', []);
      for (const [name, def] of lts) lt(ltH[name], name === 'CONTINUOUS' ? 'Continuous' : name, def.desc, def.pat || [], def._codes);
    });
    table('LAYER', h.layerT, doc.layers.length, () => {
      for (const l of doc.layers) {
        const flags = (l._flags != null ? l._flags & ~4 : 0) | (l.locked ? 4 : 0);
        rec('LAYER', layH[l.name], h.layerT, 'AcDbLayerTableRecord', l.name, flags);
        w(62, l.visible === false ? -Math.abs(l.color || 7) : (l.color || 7));
        if (l.trueColor != null) w(420, l.trueColor);
        w(6, !l.lt || l.lt === 'CONTINUOUS' ? 'Continuous' : l.lt);
        w(370, lwRaw(l)); w(390, 'F');
        for (const [c, v] of l._codes || []) w(c, v);
        if (l.trueColor != null || l._flags != null) {
          const lx = {};
          if (l.color != null) lx.color = l.color;
          if (l._flags != null) lx.flags = l._flags;
          const s = JSON.stringify({ x: lx });
          w(1001, 'WEBCAD');
          for (let i = 0; i < s.length; i += 240) w(1000, s.slice(i, i + 240));
        }
      }
    });
    const stEntries = Object.entries(styles);
    table('STYLE', h.styleT, stEntries.length, () => {
      for (const [name, st] of stEntries) {
        rec('STYLE', stH[name], h.styleT, 'AcDbTextStyleTableRecord', name, st.flags || 0);
        w(40, num(st.height || 0)); w(41, num(st.width || 1)); w(50, num(st.oblique || 0)); w(71, st.gen == null ? 0 : st.gen);
        w(42, num(st.lastH == null ? 2.5 : st.lastH)); w(3, st.fontFile || fontFile(st.font)); w(4, st.bigFont || '');
        for (const [c, v] of st._codes || []) w(c, v);
      }
    });
    table('VIEW', h.viewT, 0, () => {});
    table('UCS', h.ucsT, 0, () => {});
    const appidNames = [...new Set(['ACAD', 'WEBCAD', ...((raw.appIds || []))])];
    w(0, 'TABLE'); w(2, 'APPID'); w(5, h.appidT); w(330, 0); w(100, 'AcDbSymbolTable'); w(70, appidNames.length);
    for (const name of appidNames) {
      const ah = name === 'ACAD' ? h.appAcad : name === 'WEBCAD' ? h.appWebcad : handleTable('appid', name);
      rec('APPID', ah, h.appidT, 'AcDbRegAppTableRecord', name, 0);
    }
    w(0, 'ENDTAB');
    // DIMSTYLE: note 105 instead of 5
    w(0, 'TABLE'); w(2, 'DIMSTYLE'); w(5, h.dimT); w(330, 0); w(100, 'AcDbSymbolTable'); w(70, dsNames.length); w(100, 'AcDbDimStyleTable'); w(71, 0);
    for (const name of dsNames) {
      const d = dimStyles[name] || DEFAULT_DIM_STYLES().Standard;
      const sc = d.scale || 1;
      w(0, 'DIMSTYLE'); w(105, dsH[name]); w(330, h.dimT); w(100, 'AcDbSymbolTableRecord'); w(100, 'AcDbDimStyleTableRecord'); w(2, name); w(70, 0);
      if (d.prefix || d.suffix) w(3, `${txt(d.prefix || '')}<>${txt(d.suffix || '')}`);
      w(40, num(sc)); w(41, num(d.asz)); w(42, num(d.exo)); w(44, num(d.exe)); w(140, num(d.txt)); w(144, num(d.lfac || 1));
      w(77, d.tad === 'centered' ? 0 : d.tad === 'below' ? 4 : 1); w(271, d.dec == null ? 2 : d.dec); w(279, d.tmove === 'free' ? 2 : d.tmove0 ? 0 : 1);
      w(47, num(Math.abs(+d.tolUpper || 0))); w(48, num(Math.abs(+d.tolLower || 0))); w(146, num(d.tolFac == null ? 1 : +d.tolFac)); w(71, d.tolMode === 'symmetric' || d.tolMode === 'deviation' ? 1 : 0); w(72, d.tolMode === 'limits' ? 1 : 0); if (d.tolDec != null) w(272, Math.round(+d.tolDec));
      w(283, d.tolJust === 'bottom' ? 0 : d.tolJust === 'top' ? 2 : 1);
      if (d.arrow === 'oblique') w(141, 0);
      if (d.arrow === 'oblique') { w(173, 0); w(176, 0); }
      if (d.arrow === 'oblique') w(142, num(d.asz)); // tick size
      { // the style dialog's Lines / Symbols / Text / Units settings that DXF has codes for
        const X = Ent.dimExtra(d);
        if (X.se1) w(75, 1); if (X.se2) w(76, 1); if (X.sd1) w(281, 1); if (X.sd2) w(282, 1);
        if (X.cen && d.arrow !== 'oblique') w(141, num(X.cen));
        if (X.gap != null || X.frame) w(147, num((X.frame ? -1 : 1) * (X.gap != null ? X.gap : 0.625)));
        if (X.talign !== 'aligned') { w(73, X.talign === 'horizontal' ? 1 : 0); w(74, 1); }
        if (X.ufmt !== 'decimal') w(277, { scientific: 1, engineering: 3, architectural: 4, fractional: 5 }[X.ufmt]);
        if (X.dsep !== '.') w(278, X.dsep.charCodeAt(0));
        if (X.rnd) w(45, num(X.rnd));
        if (X.zsup) w(78, X.zsup === 'both' ? 12 : X.zsup === 'lead' ? 4 : 8);
        if (X.afmt !== 'deg') w(275, ['deg', 'dms', 'grad', 'rad'].indexOf(X.afmt));
        if (X.adec != null) w(179, X.adec);
        if (X.alt) { w(170, 1); w(143, num(X.altf)); w(171, X.altd); if (X.altPre || X.altSuf) w(4, `${txt(X.altPre)}<>${txt(X.altSuf)}`); }
        if (X.bsp) w(43, num(X.bsp));
      }
      w(340, stH[d.tstyle] || stH.Standard || stH[Object.keys(stH)[0]]);
      for (const [c, v] of d._codes || []) w(c, v);
    }
    w(0, 'ENDTAB');
    table('BLOCK_RECORD', h.brT, blocks.length + 2 + extraLayouts.length, () => {
      rec('BLOCK_RECORD', h.msRec, h.brT, 'AcDbBlockTableRecord', '*Model_Space', 0); if (multiLayout) w(340, h.layModel);
      rec('BLOCK_RECORD', h.psRec, h.brT, 'AcDbBlockTableRecord', '*Paper_Space', 0); if (multiLayout) w(340, h.layFirst);
      for (const x of extraLayouts) { rec('BLOCK_RECORD', x.rec, h.brT, 'AcDbBlockTableRecord', x.name, 0); w(340, x.lay); }
      for (const b of blocks) rec('BLOCK_RECORD', b.rec, h.brT, 'AcDbBlockTableRecord', b.name, 0);
    });
    w(0, 'ENDSEC');

    /* ---------- BLOCKS ---------- */
    w(0, 'SECTION'); w(2, 'BLOCKS');
    const blockOut = (name, rech, bh, eh, base, flags, body, ps, xrefPath) => {
      w(0, 'BLOCK'); w(5, bh); w(330, rech); w(100, 'AcDbEntity'); if (ps) w(67, 1); w(8, '0'); w(100, 'AcDbBlockBegin');
      w(2, name); w(70, flags); w(10, num(base.x)); w(20, num(base.y)); w(30, 0); w(3, name); w(1, xrefPath || '');
      for (const x of body) out.push(x);
      w(0, 'ENDBLK'); w(5, eh); w(330, rech); w(100, 'AcDbEntity'); if (ps) w(67, 1); w(8, '0'); w(100, 'AcDbBlockEnd');
    };
    blockOut('*Model_Space', h.msRec, h.msBlk, h.msEnd, { x: 0, y: 0 }, 0, []);
    blockOut('*Paper_Space', h.psRec, h.psBlk, h.psEnd, { x: 0, y: 0 }, 0, [], true);
    for (const x of extraLayouts) blockOut(x.name, x.rec, x.blk, x.end, { x: 0, y: 0 }, 0, x.body, true);
    for (const b of blocks) blockOut(b.name, b.rec, b.blk, b.end, b.base || { x: 0, y: 0 }, b.flags, b.body, false, (b.flags & 4) ? b.xrefPath : '');
    w(0, 'ENDSEC');

    /* ---------- ENTITIES ---------- */
    w(0, 'SECTION'); w(2, 'ENTITIES');
    for (const x of msBody) out.push(x);
    for (const x of psBody) out.push(x);
    w(0, 'ENDSEC');

    /* ---------- OBJECTS ---------- */
    w(0, 'SECTION'); w(2, 'OBJECTS');
    const grp = (r, code) => { const f = (r.groups || []).find((p) => p[0] === code); return f ? f[1] : null; };
    /* Layouts of the opened file are not passed through: they point at paper-space block records
       (*Paper_Space0, ...) that are rebuilt here under new handles, and a layout without its block
       record makes DWG writers and AutoCAD fail. Readers recreate the layouts. */
    const allRaw = raw.objects || [];
    const rootRaw = allRaw.find((r) => r.type === 'DICTIONARY' && String(grp(r, 330) || '0') === '0');
    const layoutDict = (() => { const gs = (rootRaw && rootRaw.groups) || []; for (let k = 0; k < gs.length - 1; k++) if (gs[k][0] === 3 && gs[k][1] === 'ACAD_LAYOUT' && gs[k + 1][0] === 350) return String(gs[k + 1][1]).toUpperCase(); return null; })();
    const rawObjs = allRaw.filter((r) => r.type !== 'LAYOUT' && !(layoutDict && String(grp(r, 5) || '').toUpperCase() === layoutDict));
    const rawRoot = rawObjs.find((r) => r.type === 'DICTIONARY' && String(grp(r, 330) || '0') === '0');
    const rawHandles = new Set(rawObjs.map((r) => grp(r, 5)).filter(Boolean).map((x) => String(x).toUpperCase()));
    const rootEntries = [], seenEntries = new Set();
    if (rawRoot) {
      const gs = rawRoot.groups || [];
      for (let k = 0; k < gs.length - 1; k++) {
        if (gs[k][0] === 3 && gs[k + 1][0] === 350 && !seenEntries.has(gs[k][1]) && rawHandles.has(String(gs[k + 1][1]).toUpperCase())) {
          seenEntries.add(gs[k][1]);
          rootEntries.push([gs[k][1], gs[k + 1][1]]);
        }
      }
    }
    if (!seenEntries.has('ACAD_GROUP')) rootEntries.push(['ACAD_GROUP', h.groupDict]);
    if (multiLayout && !seenEntries.has('ACAD_LAYOUT')) rootEntries.push(['ACAD_LAYOUT', h.layoutDict]);
    w(0, 'DICTIONARY'); w(5, h.rootDict); w(330, 0); w(100, 'AcDbDictionary'); w(281, 1);
    for (const [nm, hh] of rootEntries) { w(3, nm); w(350, hh); }
    if (!seenEntries.has('ACAD_GROUP')) {
      w(0, 'DICTIONARY'); w(5, h.groupDict); w(330, h.rootDict); w(100, 'AcDbDictionary'); w(281, 1);
    }
    if (multiLayout && !seenEntries.has('ACAD_LAYOUT')) {
      const lays = [{ name: 'Model', hh: h.layModel, rec: h.msRec, L: null, tab: 0 }, { name: (psLayout && psLayout.name) || 'Layout1', hh: h.layFirst, rec: h.psRec, L: psLayout, tab: 1 },
        ...extraLayouts.map((x, k) => ({ name: x.L.name || `Layout${k + 2}`, hh: x.lay, rec: x.rec, L: x.L, tab: k + 2 }))];
      const seenNames = new Set();
      for (const l of lays) { let n = String(l.name).replace(/[<>\/":;?*|=`]/g, '_') || 'Layout'; while (seenNames.has(n.toUpperCase())) n += '_'; seenNames.add(n.toUpperCase()); l.name = n; }
      w(0, 'DICTIONARY'); w(5, h.layoutDict); w(330, h.rootDict); w(100, 'AcDbDictionary'); w(281, 1);
      for (const l of lays) { w(3, l.name); w(350, l.hh); }
      for (const l of lays) {
        const [pw, ph] = l.L ? paperMM(l.L) : [420, 297];
        w(0, 'LAYOUT'); w(5, l.hh); w(330, h.layoutDict);
        w(100, 'AcDbPlotSettings'); w(1, ''); w(4, l.L ? String(l.L.paper || 'ISO A3').replace(/\s+/g, '_') : 'ISO_A3'); w(6, '');
        w(40, 7.5); w(41, 20); w(42, 7.5); w(43, 20); w(44, num(pw)); w(45, num(ph)); w(46, 0); w(47, 0); w(48, 0); w(49, 0);
        w(140, 0); w(141, 0); w(142, 1); w(143, 1); w(70, l.L ? 0 : 1024); w(72, 1); w(73, 0); w(74, 5); w(7, ''); w(75, 16); w(76, 0); w(77, 2); w(78, 300); w(147, 1); w(148, 0); w(149, 0);
        w(100, 'AcDbLayout'); w(1, l.name); w(70, 1); w(71, l.tab); w(10, 0); w(20, 0); w(11, num(pw)); w(21, num(ph)); w(12, 0); w(22, 0); w(32, 0);
        w(14, 1e20); w(24, 1e20); w(34, 1e20); w(15, -1e20); w(25, -1e20); w(35, -1e20); w(146, 0); w(13, 0); w(23, 0); w(33, 0);
        w(16, 1); w(26, 0); w(36, 0); w(17, 0); w(27, 1); w(37, 0); w(76, 1); w(330, l.rec);
      }
    }
    if (rawRoot) { const rh = grp(rawRoot, 5); if (rh) ownerMap[String(rh).toUpperCase()] = h.rootDict; }
    for (const rec of rawObjs) if (rec !== rawRoot) emitRaw(out, rec, null, ownerMap);
    w(0, 'ENDSEC');
    w(0, 'EOF');
    let maxH = hseed;
    for (const hh of [...reserved, ...used]) { const n = parseInt(hh, 16); if (isFinite(n) && n > maxH) maxH = n; }
    out[seedIdx] = (maxH + 1).toString(16).toUpperCase();
    return out.join('\r\n') + '\r\n';
  }
  IO.toDXF2000 = toDXF2000;
})();
