/* Cadora — DXF R2000 (AC1015) writer.
 * Produces real LWPOLYLINE, MTEXT, HATCH, DIMENSION (with anonymous *D blocks), INSERT + ATTRIB,
 * ELLIPSE and named text / dimension styles, so drawings stay editable in AutoCAD and convert cleanly to DWG.
 */
'use strict';

(() => {
  // text values and names use DXF caret notation: ^I tab, ^J line feed, "^ " literal caret
  const dxfVal = (c, v) => {
    const s = String(v), n = +c;
    if (n !== 1 && n !== 3 && n !== 1000 && n !== 2 && !(n >= 6 && n <= 8) && n !== 1003) return s;
    return s.replace(/\^/g, '^ ').replace(/[\x00-\x1f]/g, (ch) => '^' + String.fromCharCode(ch.charCodeAt(0) + 64));
  };

  /* The Cadora part of an object as plain letters: every other letter by its number, no caret and no space at the ends of a piece,
     so that no program on the way changes it. */
  const plainJson = (o) => JSON.stringify(o).replace(/\\\\|\\.|[^\x20-\x7e]|\^/g, (m) => (m === '\\\\' ? '\\u005c' : m === '^' ? '\\u005e' : m[0] === '\\' ? m : '\\u' + m.charCodeAt(0).toString(16).padStart(4, '0')));
  const PIECE = 240;
  const pieces = (s) => { const L = []; for (let i = 0; i < s.length; i += PIECE) L.push(s.slice(i, i + PIECE).replace(/^ | $/g, '\\u0020')); return L; };
  /* a long text in pieces of 250 letters, never cut inside a letter told by its number */
  const cutText = (s) => { const L = []; while (s.length > 250) { let n = 250; const k = s.lastIndexOf('\\', n - 1); if (k > n - 8 && k > 0) n = k; L.push(s.slice(0, n)); s = s.slice(n); } L.push(s); return L; };

  /* ver: the version the text is turned into afterwards (DWG 2000 has no true colours, so they are noted) */
  function toDXF2000(doc, ver) {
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
    const styles = doc.textStyles && Object.keys(doc.textStyles).length ? { ...doc.textStyles } : { Standard: { font: 'Arial', height: 0, width: 1 } };
    /* A single-line text cannot say that it is bold or slanted, its text style can: a style is made for it, so that other programs show it, too. */
    const madeStyle = new Map(), styleFor = (e) => {
      const st = styles[e.style] || styles.Standard; if (!st || (e.bold == null && e.italic == null)) return null;
      const bold = e.bold != null ? !!e.bold : !!st.bold, italic = e.italic != null ? !!e.italic : !!st.italic, font = e.font || st.font;
      if ((bold === !!st.bold && italic === !!st.italic) || (Ent.shxOf && Ent.shxOf(e.font, st))) return null;
      const from = styles[e.style] ? e.style : 'Standard', key = JSON.stringify([from, font, bold, italic]); let name = madeStyle.get(key);
      if (!name) {
        name = `${from}${font !== st.font ? ' ' + font : ''}${bold ? ' Bold' : ''}${italic ? ' Italic' : ''}${bold || italic ? '' : ' Regular'}`.replace(/[<>/\\":;?*|,=`]/g, ' '); while (styles[name]) name += '+';
        const s = { font, height: st.height || 0, width: st.width || 1, oblique: st.oblique, gen: st.gen, lastH: st.lastH, bold, italic, _made: true }; if (Ent.faceOf) { const F = Ent.faceOf(s); if (!F) s.fontFile = font === st.font ? st.fontFile : undefined; }
        styles[name] = s; stH[name] = handleTable('style', name); madeStyle.set(key, name);
      }
      return name;
    };
    const dimStyles = doc.dimStyles || {};
    const fontFile = (st) => {
      if (st && st.fontFile) return st.fontFile;
      const f = st && st.font ? st.font : st;
      if (/\.(ttf|otf|shx|ttc)$/i.test(f || '')) return f;
      const shxUi = { 'CAD ISOCP': 'isocp.shx', 'CAD Romans': 'romans.shx', 'CAD Simplex': 'simplex.shx', 'CAD Txt': 'txt.shx' };
      if (shxUi[f]) return shxUi[f];
      return ({ 'Times New Roman': 'times.ttf', 'Courier New': 'cour.ttf', Verdana: 'verdana.ttf', Georgia: 'georgia.ttf', Tahoma: 'tahoma.ttf', 'Arial Narrow': 'arialn.ttf' }[f] || 'arial.ttf');
    };
    const widthOf = (name) => { const st = styles[name] || styles.Standard; return (st && +st.width > 0 && +st.width) || 1; };
    const cleanPayload = (e) => {
      const o = { ...e }; delete o.id; delete o._hidden; delete o._dxfHandle; delete o._af; delete o._src; delete o._srcSig;
      return o;
    };

    const paperMM = (L) => {   // a layout's sheet size in its orientation, in the unit of the sheet (mm, or inches for unit 'in')
      const [a, b] = ((IO.PAPERS && IO.PAPERS[L && L.paper]) || [420, 297]).map((v) => v / (L && L.unit === 'in' ? 25.4 : 1));
      return L && L.orient === 'portrait' ? [Math.min(a, b), Math.max(a, b)] : [Math.max(a, b), Math.min(a, b)];
    };
    /* ---------- handles for tables / records ---------- */
    const h = {
      vportT: H(), ltypeT: H(), layerT: H(), styleT: H(), viewT: H(), ucsT: H(), appidT: H(), dimT: H(), brT: H(),
      vport: H(), ltByBlock: handleTable('ltype', 'BYBLOCK'), ltByLayer: handleTable('ltype', 'BYLAYER'), appAcad: H(), appWebcad: H(), rootDict: H(), groupDict: H(),
      msRec: H(), psRec: H(), msBlk: H(), msEnd: H(), psBlk: H(), psEnd: H(),
    };
    const allLtypes = { ...LINETYPES, ...(meta.linetypes || {}) };
    const ltH = {}; Object.keys(allLtypes).filter((k) => !/^BY(BLOCK|LAYER)$/i.test(k)).forEach((k) => { ltH[k] = handleTable('ltype', k); });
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
    /* the arrowheads of the dimension styles, as blocks under the names every CAD program knows (closed: no block) */
    const ARROWS = {
      dot: ['_Dot', [{ type: 'hatch', pattern: 'SOLID', loops: [Array.from({ length: 24 }, (_, k) => ({ x: 0.5 * Math.cos(k * Math.PI / 12), y: 0.5 * Math.sin(k * Math.PI / 12) }))] }, { type: 'line', x1: -0.5, y1: 0, x2: -1, y2: 0 }]],
      open: ['_Open30', [{ type: 'line', x1: -1, y1: 0.26794919, x2: 0, y2: 0 }, { type: 'line', x1: 0, y1: 0, x2: -1, y2: -0.26794919 }, { type: 'line', x1: 0, y1: 0, x2: -1, y2: 0 }]],
      none: ['_None', []],
      oblique: ['_Oblique', [{ type: 'line', x1: -0.5, y1: -0.5, x2: 0.5, y2: 0.5 }]],
    };
    const arrowRecs = {};
    const arrowRec = (kind) => {      // the handle of its block, 0 for the closed one
      const A = ARROWS[kind]; if (!A) return '0';
      if (arrowRecs[kind]) return arrowRecs[kind];
      let b = Object.values(userBlocks).find((q) => q.name.toUpperCase() === A[0].toUpperCase());
      if (!b) {
        const ents = A[1].map((e) => ({ layer: '0', color: 0, ...e }));
        b = { name: A[0], rec: H(), blk: H(), end: H(), base: { x: 0, y: 0 }, flags: 0, ents, raw: [], body: null, xrefPath: '' };
        blocks.push(b);
      }
      return (arrowRecs[kind] = b.rec);
    };
    const dimArrows = {};
    for (const name of dsNames) {
      const s = dimStyles[name]; if (!s) continue; const a = s.arrow || 'closed', b = s.arrow2 || a;
      dimArrows[name] = a === 'oblique' && b === a ? { tick: true, one: '0', two: '0' } : { one: arrowRec(a), two: arrowRec(b) };
    }
    let dimCount = 0;
    let ancCount = 0;
    let inactiveLayout = false;   // set while the objects of a layout other than the first are written
    const PART = 7200;      // letters in one part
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
        try { s = plainJson(payload); } catch (err) { return false; }
        if (s.length > 15000) return false;   // stay under the limit of what one object may carry
        W(1001, 'WEBCAD');
        for (const t of pieces(s)) W(1000, t);
        xdDone = true;
        return true;
      };
      const overlay = (obj, keys) => {
        const o = {}; let any = false;
        if (obj.type !== 'dim' && obj.type !== 'solid' && Ent.hasPlane && Ent.hasPlane(obj)) { o.plane = obj.plane; any = true; }      // whatever else is noted, its plane is
        for (const k of keys) if (obj[k] != null) { o[k] = obj[k]; any = true; }
        /* Some DWG codecs drop the ACI fallback when a true colour is present. */
        if (obj.color != null && obj.trueColor != null) { o.color = obj.color; any = true; }
        if (ver === 'AC1015' && obj.trueColor != null) { o.trueColor = obj.trueColor; any = true; }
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
        if (e._hidden) W(60, 1);
        if (e.lt) W(6, e.lt);
        if (e.ltScale != null && e.ltScale !== 1) W(48, num(e.ltScale));
        colour(e);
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
        colour(layerEnt);
        W(100, 'AcDbText'); O3(10, pr.p); W(40, num(pr.h)); W(1, txt(pr.s)); W(50, deg((pr.rot || 0) + TURN));
        { const wf = pr.wf > 0 ? pr.wf : widthOf(style); if (wf !== 1) W(41, num(wf)); }
        W(7, styleFor({ style, bold: !!pr.bold, italic: !!pr.italic }) || (style && styles[style] ? style : 'Standard'));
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
        W(0, type); W(5, takeHandle(E._dxfHandle)); W(330, owner); W(100, 'AcDbEntity'); psCode(); W(8, E.layer || '0'); if (E._hidden) W(60, 1);
        if (E.lt) W(6, E.lt);
        if (E.ltScale != null && E.ltScale !== 1) W(48, num(E.ltScale));
        colour(E);
        if (E.lw != null) W(370, lwRaw(E));
        W(100, sub);
      }
      /* a colour of its own is told twice: as red, green and blue, and as the nearest of the 255 colours for programs that know no others */
      function colour(E) { const c = E.color != null ? E.color : E.trueColor != null ? IO.aciOf('#' + E.trueColor.toString(16).padStart(6, '0')) : null; if (c != null) W(62, c); if (E.trueColor != null) W(420, E.trueColor); }
      function hatchEnt(E) {
        if (SP && SP.m) E = Ent.transform({ ...E, type: 'hatch', plane: undefined }, SP.m);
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
            return { a: f.a + G.deg(ang), ox: (f.ox * co - f.oy * si) * s + (E.ox || 0), oy: (f.ox * si + f.oy * co) * s + (E.oy || 0), dx: f.dx * s, dy: f.dy * s, dash: f.dash ? f.dash.map((d) => d * s) : null };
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
      const isComplex = !e._asShape && (COMPLEX.has(e.type) && !(e.type === 'gdtol' && Array.isArray(e.rows) && typeof DxfProxy !== 'undefined')) || (!e._asShape && e.type === 'dim' && (e.kind === 'arcl' || e.breaks));
      const payload = isComplex ? { full: true, v: cleanPayload(e), ps: ps || undefined } : null;
      if (isComplex) {
        /* What does not fit into one object is told in parts, by hidden lines inside the block (see longParts in io.js). */
        let long = null; try { if (plainJson(payload).length > 15000) long = plainJson(payload.v); } catch (_) { long = null; }
        const name = `*W${++ancCount}`;
        const shape = e.type === 'solid' || e.type === 'helix' ? [{ ...cleanPayload(e), _asShape: true }] : null;      // its faces or its path in space
        const blk = { name, rec: H(), blk: H(), end: H(), base: { x: 0, y: 0 }, flags: 1, ents: shape, prims: shape ? null : Ent.prims(e), src: e, long };
        blocks.push(blk);
        const ih = takeHandle(e._dxfHandle);
        W(0, 'INSERT'); W(5, ih); W(330, owner); W(100, 'AcDbEntity'); psCode(); W(8, e.layer || '0'); if (e._hidden) W(60, 1);
        if (e.lt) W(6, e.lt);
        colour(e);
        if (e.lw != null) W(370, lwRaw(e));
        W(100, 'AcDbBlockReference'); W(2, name); O3(10, { x: 0, y: 0 });
        W(41, 1); W(42, 1); W(43, 1); W(50, deg(TURN)); facing();
        xd(long ? { full: true, parts: Math.ceil(long.length / PART), ...(ps ? { ps: true } : {}) } : payload);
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
        case 'solid2d': case 'trace2d': {
          if (!e.pts || e.pts.length < 3 || e.pts.length > 4) { Ent.prims(e).forEach((pr) => primToEnts(pr, { layer: e.layer, color: e.color, trueColor: e.trueColor })); break; }
          head(e.type === 'trace2d' && e.pts.length === 4 ? 'TRACE' : 'SOLID', 'AcDbTrace');
          O3(10, e.pts[0]); O3(11, e.pts[1]); O3(12, e.pts[3] || e.pts[2]); O3(13, e.pts[2]); facing();
          if (e.type === 'trace2d') xdOverlay(e, [], { trace: 1 });      // (some converters write it as a SOLID)
          break;
        }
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
          const made = styleFor(e), st = made || (e.style && styles[e.style] ? e.style : 'Standard');
          const al = e.align === 'center' ? 1 : e.align === 'right' ? 2 : 0;
          const body = txt(e.field && Ent.fieldText ? Ent.fieldText(e) : e.text);   // fields are written with their current value
          if (body.length > 250) {      // TEXT is limited to 255 bytes; use MTEXT so long labels stay readable
            head('MTEXT', 'AcDbMText'); P3(10, { x: e.x, y: e.y }); W(40, num(e.h));
            W(71, e.align === 'center' ? 8 : e.align === 'right' ? 9 : 7); W(72, 1);
            cutText(body).forEach((s, k, all) => W(k < all.length - 1 ? 3 : 1, s)); W(7, st); facing(); along(11, { x: Math.cos(e.rot || 0), y: Math.sin(e.rot || 0) });
            xd({ full: true, v: cleanPayload(e), ps: ps || undefined });
            break;
          }
          head('TEXT', 'AcDbText'); O3(10, { x: e.x, y: e.y }); W(40, num(e.h)); W(1, body); W(50, deg((e.rot || 0) + TURN));
          { const wf = e.wf != null ? e.wf : widthOf(st); if (e.wf != null || wf !== 1) W(41, num(wf)); }
          W(7, st);
          if (al) { W(72, al); O3(11, { x: e.x, y: e.y }); }
          facing(); W(100, 'AcDbText');
          xdOverlay(made && !e.style ? { ...e, style: 'Standard' } : e, ['anno', 'font', 'bold', 'italic', ...(made ? ['style'] : []), ...(rawText(e.text) ? ['text'] : [])]);
          break;
        }
        case 'mtext': {
          const off = e.align === 'center' ? (e.w || 0) / 2 : e.align === 'right' ? (e.w || 0) : 0;
          const ca = Math.cos(e.rot || 0), sa = Math.sin(e.rot || 0);
          head('MTEXT', 'AcDbMText'); P3(10, { x: e.x + off * ca, y: e.y + off * sa }); W(40, num(e.h)); W(41, num(e.w || 0));
          W(71, e.align === 'center' ? 2 : e.align === 'right' ? 3 : 1); W(72, 1);
          const seen = typeof TextFmt !== 'undefined' ? TextFmt.outside(e, styles[e.style] || styles.Standard || {}) : e.text;      // bold and slanted written out for other programs
          cutText(mtxt(seen)).forEach((s, k, all) => W(k < all.length - 1 ? 3 : 1, s)); W(7, e.style && styles[e.style] ? e.style : 'Standard'); facing(); along(11, { x: Math.cos(e.rot || 0), y: Math.sin(e.rot || 0) });
          xdOverlay(e, ['anno', 'wf', 'font', 'bold', 'italic', ...(rawText(e.text) || (seen !== e.text && String(e.text).length < 6000) ? ['text'] : [])]);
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
          { const wf = e.wf != null ? e.wf : widthOf(st); if (e.wf != null || wf !== 1) W(41, num(wf)); }
          if (al) { W(72, al); O3(11, { x: e.x, y: e.y }); }
          facing(); W(100, 'AcDbAttributeDefinition'); W(3, txt(e.prompt || e.tag)); W(2, e.tag); W(70, e.invisible ? 1 : 0);
          xdOverlay(e, ['anno', ...(rawText(e.def) ? ['def'] : []), ...(rawText(e.prompt) ? ['prompt'] : [])]);
          break;
        }
        case 'insert': {
          const def = (doc.blocks || {})[e.name];
          const atts = def ? Ent.attribItems(e, def) : [];
          const insH = takeHandle(e._dxfHandle);
          W(0, 'INSERT'); W(5, insH); W(330, owner); W(100, 'AcDbEntity'); psCode(); W(8, e.layer || '0'); if (e._hidden) W(60, 1);
          colour(e);
          if (e.lt) W(6, e.lt);
          if (e.lw != null) W(370, lwRaw(e));
          W(100, 'AcDbBlockReference'); if (atts.length) W(66, 1);
          W(2, e.name); if (SP) O3(10, { x: e.x, y: e.y }); else { W(10, num(e.x)); W(20, num(e.y)); W(30, num(e.z || 0)); } W(41, num(e.sx == null ? 1 : e.sx)); W(42, num(e.sy == null ? 1 : e.sy)); W(43, num(zScale(e))); W(50, deg((e.rot || 0) + TURN));
          {
            const a = e.arr, rep = a && a.mi ? [a.cols, a.rows, a.dx * (e.sx == null ? 1 : e.sx), a.dy * (e.sy == null ? 1 : e.sy)] : e._repeat;
            if (rep && !a === !(a && a.mi)) { W(70, Math.max(1, rep[0] | 0)); W(71, Math.max(1, rep[1] | 0)); W(44, num(rep[2])); W(45, num(rep[3])); }
          }
          facing();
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
              W(100, 'AcDbText'); if (SP) O3(10, p); else { W(10, num(p.x)); W(20, num(p.y)); W(30, num(e.z || 0)); } const q = Ent.letterScale(m, a.rot); W(40, num(a.h * q.h)); W(1, txt(a.value)); W(50, deg(rot + TURN)); { const wf = (a.wf != null ? a.wf : widthOf(a.style)) * (Math.abs(q.w - 1) > 1e-9 ? q.w : 1); if (wf !== 1) W(41, num(wf)); } W(7, a.style && styles[a.style] ? a.style : 'Standard');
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
          const dimText = typeof TextFmt !== 'undefined' ? TextFmt.outside({ text: e.text || '' }, styles[(dimStyles[ds] || {}).tstyle] || styles.Standard || {}) : e.text || '';
          let type, def10;
          if (e.kind === 'rad' || e.kind === 'dia') {
            const c = { x: e.x1, y: e.y1 }, o = { x: e.ox, y: e.oy };
            const d = G.norm(G.sub(o, c)), pa = G.add(c, G.mul(d.x || d.y ? d : { x: 1, y: 0 }, e.r)), pb = G.sub(c, G.mul(d.x || d.y ? d : { x: 1, y: 0 }, e.r));
            type = e.kind === 'rad' ? 4 : 3; def10 = e.kind === 'rad' ? c : pb;
            P3(10, def10); O3(11, tp); W(70, type | 32); W(1, dimText); W(3, ds); facing();
            W(100, e.kind === 'rad' ? 'AcDbRadialDimension' : 'AcDbDiametricDimension'); P3(15, pa); W(40, 0);
          } else if (e.kind === 'ang') {
            P3(10, { x: e.x2, y: e.y2 }); O3(11, e.tpx != null ? { x: e.tpx, y: e.tpy } : tp); W(70, 2 | 32 | (e.tpx != null ? 128 : 0)); W(1, dimText); W(3, ds); facing();
            W(100, 'AcDb2LineAngularDimension'); P3(13, { x: e.vx, y: e.vy }); P3(14, { x: e.x1, y: e.y1 }); P3(15, { x: e.vx, y: e.vy }); O3(16, { x: e.ox, y: e.oy });
          } else if (e.kind === 'ord') {
            P3(10, { x: e.bx || 0, y: e.by || 0 }); O3(11, tp); W(70, 6 | 32 | (e.axis === 'y' ? 0 : 64)); W(1, dimText); W(3, ds); facing();
            W(100, 'AcDbOrdinateDimension'); P3(13, { x: e.x1, y: e.y1 }); P3(14, { x: e.ox, y: e.oy });
          } else {
            const g = Ent.dimGeom(e);
            const aligned = e.rot == null;
            P3(10, g.d2); O3(11, e.tpx != null ? { x: e.tpx, y: e.tpy } : tp); W(70, (aligned ? 1 : 0) | 32 | (e.tpx != null ? 128 : 0)); W(1, dimText); W(3, ds); facing();
            W(100, 'AcDbAlignedDimension'); P3(13, g.p1); P3(14, g.p2);
            if (!aligned) { W(50, deg(e.rot + TURN)); W(100, 'AcDbRotatedDimension'); }
          }
          let ownSet = false;
          // tolerance / precision set on this dimension only: AutoCAD's per-object DSTYLE overrides
          // (the same codes as the DIMSTYLE table), so AutoCAD and Cadora both show them after a save
          {
            const ov = [], ds0 = dimStyles[ds] || {}, sym = (e.tolMode != null ? e.tolMode : ds0.tolMode) === 'symmetric', up = e.tolUpper != null ? e.tolUpper : ds0.tolUpper;
            if (e.tolMode != null) { ov.push([71, 1070, e.tolMode === 'symmetric' || e.tolMode === 'deviation' ? 1 : 0], [72, 1070, e.tolMode === 'limits' ? 1 : 0]); }
            if (e.tolUpper != null) ov.push([47, 1040, Math.abs(+e.tolUpper || 0)]);
            if (sym && (e.tolMode != null || e.tolUpper != null || e.tolLower != null)) ov.push([48, 1040, Math.abs(+up || 0)]); else if (e.tolLower != null) ov.push([48, 1040, Math.abs(+e.tolLower || 0)]);
            if (e.tolFac != null) ov.push([146, 1040, +e.tolFac || 1]);
            if (e.tolJust != null) ov.push([283, 1070, e.tolJust === 'bottom' ? 0 : e.tolJust === 'top' ? 2 : 1]);
            if (e.tolDec != null) ov.push([272, 1070, Math.round(+e.tolDec)]);
            if (e.dec != null) ov.push([271, 1070, Math.round(+e.dec)]);
            if (e.lfac != null) ov.push([144, 1040, +e.lfac || 1]);
            if (e.h != null && e.h > 0) ov.push([140, 1040, +e.h]);
            if (e.asz != null) ov.push([41, 1040, +e.asz || 0]);
            if (e.exo != null) ov.push([42, 1040, +e.exo || 0]);
            if (e.exe != null) ov.push([44, 1040, +e.exe || 0]);
            if (e.scale > 0) ov.push([40, 1040, +e.scale]);
            if (e.tad != null) ov.push([77, 1070, e.tad === 'centered' ? 0 : e.tad === 'below' ? 4 : 1]);
            ownSet = ov.length > 0;
            if (ov.length) {
              W(1001, 'ACAD'); W(1000, 'DSTYLE'); W(1002, '{');
              for (const [c, k, v] of ov) { W(1070, c); W(k, k === 1070 ? v : num(v)); }
              W(1002, '}');
            }
          }
          xdOverlay(e, [...(dimText !== (e.text || '') ? ['text'] : []), 'prefix', 'suffix', 'h', 'anno', 'ox', 'oy', 'r', 'kind', 'tolMode', 'tolUpper', 'tolLower', 'tolFac', 'tolDec', 'tolJust', 'dec', 'lfac', 'asz', 'arrow', 'exo', 'exe', 'tad', 'tstyle', 'scale', 'tmove', 'jog', 'jogr', 'plane'], pic || keptPic || ownSet || !e.dimstyle ? { ...(pic || keptPic ? { pic: 1 } : {}), ...(ownSet ? { ov: 1 } : {}), ...(e.dimstyle ? {} : { nostyle: 1 }) } : null);   // pic: the block is the dimension's picture
          break;
        }
        case 'poly3d': {
          const plH = takeHandle(e._dxfHandle);
          W(0, 'POLYLINE'); W(5, plH); W(330, owner); W(100, 'AcDbEntity'); psCode(); W(8, e.layer || '0'); if (e._hidden) W(60, 1);
          if (e.lt) W(6, e.lt);
          if (e.ltScale != null && e.ltScale !== 1) W(48, num(e.ltScale));
          colour(e);
          if (e.lw != null) W(370, lwRaw(e));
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
      if (!xdDone && (ps || (e.trueColor != null && (e.color != null || ver === 'AC1015')) || (Ent.hasPlane && Ent.hasPlane(e)))) {
        const extra = {};
        if (e.type === 'vport' && ps) { extra.locked = !!e.locked; if (e.clipN && e.clipN.length >= 3) extra.clipN = e.clipN; }
        if (e.color != null && e.trueColor != null) extra.color = e.color;
        if (e.trueColor != null && ver === 'AC1015') extra.trueColor = e.trueColor;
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
    const multiLayout = (allLayouts.length > 1 && allLayouts.slice(1).some((L) => (L.ents || []).length || L.dxfRec)) || allLayouts.some((L, i) => L.name !== `Layout${i + 1}` || (L.unit === 'in' && (L.ents || []).length));      // (names of the user's own are kept, too)
    const extraLayouts = multiLayout ? allLayouts.slice(1).map((L, k) => ({ L, name: `*Paper_Space${k}`, rec: H(), blk: H(), end: H(), lay: H(), body: [] })) : [];
    if (multiLayout) { h.layModel = H(); h.layFirst = H(); h.layoutDict = H(); }
    if (psLayout && psLayout.dxfRec) ownerMap[String(psLayout.dxfRec).toUpperCase()] = h.psRec;
    for (const x of extraLayouts) if (x.L.dxfRec) ownerMap[String(x.L.dxfRec).toUpperCase()] = x.rec;
    const sheetVp = (buf, L, owner, current) => {   // the layout's own sheet viewport, written first as AutoCAD does
      const [pw, ph] = paperMM(L);
      buf.push('0', 'VIEWPORT', '5', H(), '330', owner, '100', 'AcDbEntity', '67', '1', '8', '0', '100', 'AcDbViewport',
        '10', String(num(pw / 2)), '20', String(num(ph / 2)), '30', '0', '40', String(num(pw)), '41', String(num(ph)), '68', current ? '1' : '0', '69', current ? '1' : '0',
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
    const front = [];      // the sheet of the first layout: before its other viewports, which DWG readers tell apart by their order only
    for (const rec of raw.paper || []) {
      const own = String(rec.owner || '').toUpperCase();
      const x = own && extraLayouts.find((t) => t.L.dxfRec && String(t.L.dxfRec).toUpperCase() === own);
      if (isSheet(rec)) {      // (the other layouts have theirs from above)
        if (!x && !front.length) { const gs = (rec.groups || []).filter((p) => +p[0] !== 69), at = gs.findIndex((p) => +p[0] === 68); if (at >= 0) gs.splice(at, 1, [68, 1], [69, 1]); else gs.push([68, 1], [69, 1]); emitRaw(front, { ...rec, groups: gs }, h.psRec, ownerMap, true); }
        continue;
      }
      if (x) emitRaw(x.body, rec, x.rec, ownerMap, true); else emitRaw(psBody, rec, h.psRec, ownerMap, true);
    }
    if (!front.length && psLayout && (psLayout.ents || []).some((e) => e.type === 'vport')) sheetVp(front, psLayout, h.psRec, true);
    psBody.unshift(...front);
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
          else if (pr.k === 'text') tmp.push({ ...base, type: 'text', x: pr.p.x, y: pr.p.y, h: pr.h, rot: pr.rot, text: pr.s, align: pr.align, ...(pr.wf > 0 ? { wf: pr.wf } : {}), ...(pr.bold ? { bold: true } : {}), ...(pr.italic ? { italic: true } : {}) });
        }
        if (b.on) for (const t of tmp) t.plane = b.on;
        tmp.forEach((t) => emit(b.body, t, b.rec));
      } else (b.ents || []).forEach((t) => emit(b.body, picOn.has(b.name) && !t.plane && !t.z && t.type !== 'poly3d' ? { ...t, plane: picOn.get(b.name) } : t, b.rec));
      for (const rec of b.raw || []) emitRaw(b.body, rec, b.rec, ownerMap);
      if (b.long) for (let k = 0; k * PART < b.long.length; k++) {
        b.body.push('0', 'LINE', '5', H(), '330', b.rec, '100', 'AcDbEntity', '8', '0', '60', '1', '100', 'AcDbLine', '10', '0', '20', '0', '30', '0', '11', '0', '21', '0', '31', '0', '1001', 'WEBCAD');
        for (const s of pieces(`PART ${k} ${b.long.slice(k * PART, (k + 1) * PART)}`)) b.body.push('1000', s);
      }
    };
    for (let k = 0; k < blocks.length; k++) buildBody(blocks[k]);   // emit() may append anonymous blocks

    /* ---------- HEADER ---------- */
    const hv = new Map();
    const putHV = (k, groups) => hv.set(k, groups), headerSet = new Set();
    putHV('$ACADVER', [[1, 'AC1015']]);
    putHV('$DWGCODEPAGE', [[3, 'ANSI_1252']]);
    putHV('$INSUNITS', [[70, String(units)]]);
    putHV('$MEASUREMENT', [[70, units === 1 || units === 2 ? '0' : '1']]);
    if (doc.lunits || headerCodes.$LUNITS) { headerSet.add('$LUNITS').add('$LUPREC'); putHV('$LUNITS', [[70, String({ scientific: 1, engineering: 3, architectural: 4, fractional: 5 }[doc.lunits] || 2)]]); const old = doc.lunits ? null : (headerCodes.$LUPREC || [])[0]; putHV('$LUPREC', [[70, String(old ? old[1] : doc.lprec == null ? 4 : doc.lprec)]]); }
    putHV('$LTSCALE', [[40, String(num(doc.ltScale == null ? 1 : doc.ltScale))]]);
    if (doc.curLtScale != null && doc.curLtScale !== 1) putHV('$CELTSCALE', [[40, String(num(doc.curLtScale))]]);
    { const S = typeof WebCAD !== 'undefined' && WebCAD && WebCAD.S; if (S) { headerSet.add('$PDMODE').add('$PDSIZE'); putHV('$PDMODE', [[70, String(S.pdmode != null ? S.pdmode | 0 : 3)]]); putHV('$PDSIZE', [[40, String(num(S.pdsize > 0 ? S.pdsize : 2))]]); } }      // how points look
    putHV('$DIMSTYLE', [[2, 'Standard']]);
    putHV('$TEXTSTYLE', [[7, 'Standard']]);
    putHV('$CLAYER', [[8, doc.currentLayer || '0']]);
    for (const [k, groups] of Object.entries(headerCodes)) {
      if (headerSet.has(k) || k === '$HANDSEED' || k === '$ACADVER' || k === '$INSUNITS' || k === '$CLAYER' || k === '$LTSCALE' || k === '$MEASUREMENT') continue;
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
        rec('LAYER', layH[l.name], h.layerT, 'AcDbLayerTableRecord', l.name, ((l._flags || 0) & ~5) | (l.frozen ? 1 : 0) | (l.locked ? 4 : 0));
        w(62, l.visible === false && (!l.frozen || l._offToo) ? -Math.abs(l.color || 7) : (l.color || 7));      // (a frozen layer is only off when it was switched off, too)
        if (l.trueColor != null) w(420, l.trueColor);
        w(6, !l.lt || l.lt === 'CONTINUOUS' ? 'Continuous' : l.lt);
        if (l.plot === false) w(290, 0);
        w(370, lwRaw(l)); w(390, 'F');
        for (const [c, v] of l._codes || []) w(c, v);
        if (l.transp > 0) { w(1001, 'AcCmTransparency'); w(1071, 0x02000000 | Math.round(255 * (1 - Math.min(90, +l.transp) / 100))); }
        if (l.desc) { w(1001, 'AcAecLayerStandard'); w(1000, ''); w(1000, txt(l.desc)); }
        if (l.trueColor != null || l._flags != null) {
          const lx = {};
          if (l.color != null) lx.color = l.color;
          if (l._flags != null) lx.flags = l._flags;
          if (l.trueColor != null && ver === 'AC1015') lx.trueColor = l.trueColor;
          w(1001, 'WEBCAD');
          for (const t of pieces(plainJson({ x: lx }))) w(1000, t);
        }
      }
    });
    const stEntries = Object.entries(styles);
    table('STYLE', h.styleT, stEntries.length, () => {
      for (const [name, st] of stEntries) {
        rec('STYLE', stH[name], h.styleT, 'AcDbTextStyleTableRecord', name, st.flags || 0);
        w(40, num(st.height || 0)); w(41, num(st.width || 1)); w(50, num(st.oblique || 0)); w(71, st.gen == null ? 0 : st.gen);
        const face = Ent.faceOf ? Ent.faceOf(st) : null;
        w(42, num(st.lastH == null ? 2.5 : st.lastH)); w(3, (face && face.file) || st.fontFile || fontFile(st.font)); w(4, st.bigFont || '');
        for (const [c, v] of (face ? face.codes : st._codes) || []) w(c, v);
        if (st._made) { w(1001, 'WEBCAD'); w(1000, '{"made":1}'); }
      }
    });
    table('VIEW', h.viewT, 0, () => {});
    table('UCS', h.ucsT, 0, () => {});
    const appidNames = [...new Set(['ACAD', 'WEBCAD', ...(doc.layers.some((l) => l.transp > 0) ? ['AcCmTransparency'] : []), ...(doc.layers.some((l) => l.desc) ? ['AcAecLayerStandard'] : []), ...((raw.appIds || []))])];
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
      /* Every setting is told, also when it is the usual one: programs differ in what they take for a setting that is left out.
         What DXF has no code for (or only one that says less) is noted beside it: [setting, code, what is written there]. */
      const X = Ent.dimExtra(d), sym = d.tolMode === 'symmetric', notes = {}, note = (k, v, c, wrote) => { notes[k] = c == null ? [v] : [v, c, wrote]; }, A = dimArrows[name] || { one: '0', two: '0' };
      const clr = (k, c) => { const hex = X[k], i = hex ? IO.aciOf(hex) : 0; w(c, i); if (hex && (i === 7 || String(ACI[i]).toLowerCase() !== String(hex).toLowerCase())) note(k, hex, c, i); };
      w(3, d.prefix || d.suffix ? `${txt(d.prefix || '')}<>${txt(d.suffix || '')}` : ''); w(4, X.altPre || X.altSuf ? `${txt(X.altPre)}<>${txt(X.altSuf)}` : '');
      w(40, num(sc)); w(41, num(d.asz)); w(42, num(d.exo)); w(43, num(X.bsp || 3.75)); if (!X.bsp) note('bsp', 0, 43, 3.75);
      w(44, num(d.exe)); w(45, num(X.rnd)); w(47, num(Math.abs(+d.tolUpper || 0))); w(48, num(Math.abs(+(sym ? d.tolUpper : d.tolLower) || 0)));
      if (sym && (+d.tolLower || 0) !== (+d.tolUpper || 0)) note('tolLower', +d.tolLower || 0, 48, num(Math.abs(+d.tolUpper || 0)));
      w(71, sym || d.tolMode === 'deviation' ? 1 : 0); w(72, d.tolMode === 'limits' ? 1 : 0);
      if (d.tolMode === 'deviation' && Math.abs((+d.tolUpper || 0) - (+d.tolLower || 0)) < 1e-9) note('tolMode', 'deviation', 71, 1); else if (d.tolMode === 'basic') note('tolMode', 'basic', 71, 0);
      w(73, X.talign === 'horizontal' ? 1 : 0); w(74, X.talign === 'aligned' ? 0 : 1); w(75, X.se1 ? 1 : 0); w(76, X.se2 ? 1 : 0); w(77, d.tad === 'centered' ? 0 : d.tad === 'below' ? 4 : 1);
      const zeros = (z) => (z === 'both' ? 12 : z === 'lead' ? 4 : z === 'trail' ? 8 : 0); w(78, zeros(X.zsup));
      w(140, num(d.txt)); w(141, num(X.cen)); w(142, A.tick ? num(d.asz) : 0); w(143, num(X.altf)); w(144, num(d.lfac || 1)); w(146, num(d.tolFac == null ? 1 : +d.tolFac));
      const gap = X.gap != null ? X.gap : Math.max(0.01, num((d.txt || 2.5) * 0.25)), gapW = num((X.frame || d.tolMode === 'basic' ? -1 : 1) * gap); w(147, gapW); if (X.gap == null) note('gap', null, 147, gapW); if (d.tolMode === 'basic' && !X.frame) note('frame', false, 147, gapW);
      w(170, X.alt ? 1 : 0); w(171, X.altd); w(173, A.one !== A.two ? 1 : 0); clr('clrD', 176); clr('clrE', 177); clr('clrT', 178);
      const dec = d.dec == null ? 2 : d.dec; w(179, X.adec != null ? X.adec : dec); if (X.adec == null) note('adec', null, 179, dec);
      w(271, dec); w(272, d.tolDec != null ? Math.round(+d.tolDec) : dec); if (d.tolDec == null) note('tolDec', null, 272, dec);
      w(275, Math.max(0, ['deg', 'dms', 'grad', 'rad'].indexOf(X.afmt))); w(277, { scientific: 1, engineering: 3, architectural: 4, fractional: 5 }[X.ufmt] || 2); w(278, X.dsep.charCodeAt(0));
      w(279, d.tmove === 'free' ? 2 : d.tmove0 ? 0 : 1); w(281, X.sd1 ? 1 : 0); w(282, X.sd2 ? 1 : 0); w(283, d.tolJust === 'bottom' ? 0 : d.tolJust === 'top' ? 2 : 1); w(284, zeros(X.tolZsup)); if (X.tolZsup) note('tolZsup', X.tolZsup);
      w(340, stH[d.tstyle] || stH.Standard || stH[Object.keys(stH)[0]]);
      if (A.one === A.two) { if (A.one !== '0') w(342, A.one); } else { if (A.one !== '0') w(343, A.one); if (A.two !== '0') w(344, A.two); }
      if (X.arrow1) note('arrow1', X.arrow1); if (d.arrow2 && d.arrow2 === (d.arrow || 'closed')) note('arrow2', d.arrow2);
      if (X.arcSym !== 'above') note('arcSym', X.arcSym); if (d.anno) note('anno', true);
      const own = d._codes || [], cut = own.findIndex(([c]) => +c === 1001);
      for (const [c, v] of cut < 0 ? own : own.slice(0, cut)) w(c, v);
      for (const [c, v] of cut < 0 ? [] : own.slice(cut)) w(c, v);
      if (Object.keys(notes).length) { w(1001, 'WEBCAD'); for (const t of pieces(plainJson({ d: notes }))) w(1000, t); }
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
        const [pw, ph] = l.L ? paperMM(l.L) : [420, 297], inch = !!l.L && l.L.unit === 'in', u = inch ? 25.4 : 1;      // the size of the paper stands in mm, limits in the unit of the sheet
        w(0, 'LAYOUT'); w(5, l.hh); w(330, h.layoutDict);
        w(100, 'AcDbPlotSettings'); w(1, ''); w(4, l.L ? String(l.L.paper || 'ISO A3').replace(/\s+/g, '_') : 'ISO_A3'); w(6, '');
        w(40, 7.5); w(41, 20); w(42, 7.5); w(43, 20); w(44, num(pw * u)); w(45, num(ph * u)); w(46, 0); w(47, 0); w(48, 0); w(49, 0);
        w(140, 0); w(141, 0); w(142, 1); w(143, 1); w(70, l.L ? 0 : 1024); w(72, inch ? 0 : 1); w(73, 0); w(74, 5); w(7, ''); w(75, 16); w(76, 0); w(77, 2); w(78, 300); w(147, 1); w(148, 0); w(149, 0);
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
    return IO.asciiDxf(out.join('\r\n') + '\r\n');
  }
  IO.toDXF2000 = toDXF2000;
})();
