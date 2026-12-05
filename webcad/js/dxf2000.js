/* WebCAD — DXF R2000 (AC1015) writer.
 * Produces real LWPOLYLINE, MTEXT, HATCH, DIMENSION (with anonymous *D blocks), INSERT + ATTRIB,
 * ELLIPSE and named text / dimension styles, so drawings stay editable in AutoCAD and convert cleanly to DWG.
 */
'use strict';

(() => {
  function toDXF2000(doc) {
    if (Ent.flattenArr) doc = Ent.flattenArr(doc);
    if (Ent.flattenDyn) doc = Ent.flattenDyn(doc);
    if (Ent.bakeAnno) doc = Ent.bakeAnno(doc, doc.annoScale || 1);   // annotative sizes written at the current annotation scale
    const out = [];
    const w = (c, v) => { out.push(String(c)); out.push(String(v)); };
    const num = (v) => (Math.abs(v) < 1e-12 ? 0 : +(+v).toFixed(10));
    const deg = (r) => num(G.deg(G.normAng(r)));
    let hseed = 0x30;
    const H = () => (hseed++).toString(16).toUpperCase();
    const txt = (s) => String(s == null ? '' : s).replace(/Ø/g, '%%c').replace(/°/g, '%%d').replace(/±/g, '%%p');
    /* Keep MTEXT formatting codes intact; only real newlines become \P. */
    const mtxt = (s) => txt(s).replace(/\r?\n/g, '\\P');
    const LW = [0, 5, 9, 13, 15, 18, 20, 25, 30, 35, 40, 50, 53, 60, 70, 80, 90, 100, 106, 120, 140, 158, 200, 211];
    const lwCode = (mm) => { const v = Math.round(mm * 100); return LW.reduce((b, x) => (Math.abs(x - v) < Math.abs(b - v) ? x : b), 25); };
    const styles = doc.textStyles || { Standard: { font: 'Arial', height: 0, width: 1 } };
    const dimStyles = doc.dimStyles || {};
    const fontFile = (f) => ({ 'Times New Roman': 'times.ttf', 'Courier New': 'cour.ttf', Verdana: 'verdana.ttf', Georgia: 'georgia.ttf', Tahoma: 'tahoma.ttf', 'Arial Narrow': 'arialn.ttf' }[f] || 'arial.ttf');

    /* ---------- handles for tables / records ---------- */
    const h = {
      vportT: H(), ltypeT: H(), layerT: H(), styleT: H(), viewT: H(), ucsT: H(), appidT: H(), dimT: H(), brT: H(),
      vport: H(), ltByBlock: H(), ltByLayer: H(), appAcad: H(), rootDict: H(), groupDict: H(),
      msRec: H(), psRec: H(), msBlk: H(), msEnd: H(), psBlk: H(), psEnd: H(),
    };
    const ltH = {}; Object.keys(LINETYPES).forEach((k) => { ltH[k] = H(); });
    const layH = {}; doc.layers.forEach((l) => { layH[l.name] = H(); });
    const stH = {}; Object.keys(styles).forEach((k) => { stH[k] = H(); });
    const dsH = {}; const dsNames = ['Standard', ...Object.keys(dimStyles).filter((n) => n !== 'Standard')]; dsNames.forEach((k) => { dsH[k] = H(); });

    /* ---------- entity body writers (collected per owner) ---------- */
    const blocks = [];          // { name, rec, blk, end, base, flags, body: [] }
    const userBlocks = {};
    for (const [name, def] of Object.entries(doc.blocks || {})) {
      userBlocks[name] = { name, rec: H(), blk: H(), end: H(), base: def.base, flags: 0, ents: def.ents, body: null };
      blocks.push(userBlocks[name]);
    }
    let dimCount = 0;

    function emit(buf, e, owner) {
      const W = (c, v) => { buf.push(String(c)); buf.push(String(v)); };
      const head = (type, sub) => {
        W(0, type); W(5, H()); W(330, owner); W(100, 'AcDbEntity'); W(8, e.layer || '0');
        if (e.lt) W(6, e.lt);
        if (e.color != null) W(62, e.color);
        if (e.lw != null) W(370, lwCode(e.lw));
        if (sub) W(100, sub);
      };
      const P3 = (c, p) => { W(c, num(p.x)); W(c + 10, num(p.y)); W(c + 20, 0); };
      const textEnt = (pr, layerEnt, style) => {
        if (!pr || !pr.p) return;
        W(0, 'TEXT'); W(5, H()); W(330, owner); W(100, 'AcDbEntity'); W(8, layerEnt.layer || '0');
        if (layerEnt.color != null) W(62, layerEnt.color);
        W(100, 'AcDbText'); P3(10, pr.p); W(40, num(pr.h)); W(1, txt(pr.s)); W(50, deg(pr.rot || 0));
        if (pr.wf && pr.wf !== 1) W(41, num(pr.wf));
        W(7, style && styles[style] ? style : 'Standard');
        if (pr.align === 'center' || pr.align === 'right') { W(72, pr.align === 'center' ? 1 : 2); P3(11, pr.p); }
        W(100, 'AcDbText');
      };
      const primToEnts = (pr, base) => {          // geometry primitives -> simple entities
        if (pr.k === 'seg') { const E = { ...base }; head2(E, 'LINE', 'AcDbLine'); P3(10, pr.a); P3(11, pr.b); }
        else if (pr.k === 'arc') { head2(base, 'ARC', 'AcDbCircle'); P3(10, pr.c); W(40, num(pr.r)); W(100, 'AcDbArc'); W(50, deg(pr.a1)); W(51, deg(pr.a2)); }
        else if (pr.k === 'circ') { head2(base, 'CIRCLE', 'AcDbCircle'); P3(10, pr.c); W(40, num(pr.r)); }
        else if (pr.k === 'tri') { head2(base, 'SOLID', 'AcDbTrace'); P3(10, pr.pts[0]); P3(11, pr.pts[1]); P3(12, pr.pts[2]); P3(13, pr.pts[2]); }
        else if (pr.k === 'fill') hatchEnt({ ...base, pattern: 'SOLID', loops: pr.loops });
        else if (pr.k === 'text') textEnt(pr, base, base.style);
      };
      function head2(E, type, sub) {
        W(0, type); W(5, H()); W(330, owner); W(100, 'AcDbEntity'); W(8, E.layer || '0');
        if (E.lt) W(6, E.lt);
        if (E.color != null) W(62, E.color);
        if (E.lw != null) W(370, lwCode(E.lw));
        W(100, sub);
      }
      function hatchEnt(E) {
        head2(E, 'HATCH', 'AcDbHatch');
        W(10, 0); W(20, 0); W(30, 0); W(210, 0); W(220, 0); W(230, 1);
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
            return { a: f.a + G.deg(ang), ox: (f.ox * co - f.oy * si) * s, oy: (f.ox * si + f.oy * co) * s, dx: f.dx * s, dy: f.dy * s, dash: f.dash ? f.dash.map((d) => d * s) : null };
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

      switch (e.type) {
        case 'line': head('LINE', 'AcDbLine'); P3(10, { x: e.x1, y: e.y1 }); P3(11, { x: e.x2, y: e.y2 }); break;
        case 'circle': head('CIRCLE', 'AcDbCircle'); P3(10, { x: e.cx, y: e.cy }); W(40, num(e.r)); break;
        case 'point': head('POINT', 'AcDbPoint'); P3(10, { x: e.x, y: e.y }); break;
        case 'xline': case 'ray': { const u = G.norm({ x: e.dx, y: e.dy }); head(e.type === 'ray' ? 'RAY' : 'XLINE', e.type === 'ray' ? 'AcDbRay' : 'AcDbXline'); P3(10, { x: e.x, y: e.y }); P3(11, u); break; }
        case 'wipeout': head('LWPOLYLINE', 'AcDbPolyline'); W(90, e.pts.length); W(70, 1); W(43, 0); e.pts.forEach((p) => { W(10, num(p.x)); W(20, num(p.y)); }); break;
        case 'region': e.loops.forEach((l, i) => { if (i) { /* each loop its own polyline */ } head('LWPOLYLINE', 'AcDbPolyline'); W(90, l.length); W(70, 1); W(43, 0); l.forEach((p) => { W(10, num(p.x)); W(20, num(p.y)); }); }); break;
        case 'arc': head('ARC', 'AcDbCircle'); P3(10, { x: e.cx, y: e.cy }); W(40, num(e.r)); W(100, 'AcDbArc'); W(50, deg(e.a1)); W(51, deg(e.a2)); break;
        case 'pline': {
          head('LWPOLYLINE', 'AcDbPolyline'); W(90, e.pts.length); W(70, e.closed ? 1 : 0); W(43, 0);
          e.pts.forEach((p, i) => { W(10, num(p.x)); W(20, num(p.y)); const b = e.bulges ? e.bulges[i] : 0; if (b) W(42, num(b)); });
          break;
        }
        case 'spline': {   // the exact curve as a cubic B-spline of Bezier spans, plus the fit points
          const bz = Ent.splineBeziers(e);
          if (!bz.length) break;
          const ctrl = [bz[0][0]], knots = [0, 0, 0, 0];
          bz.forEach((s, i) => { ctrl.push(s[1], s[2], s[3]); knots.push(i + 1, i + 1, i + 1); });
          knots.push(bz.length);
          head('SPLINE', 'AcDbSpline'); W(210, 0); W(220, 0); W(230, 1);
          W(70, 8 | (e.closed ? 1 : 0)); W(71, 3); W(72, knots.length); W(73, ctrl.length); W(74, e.pts.length);
          W(42, '0.0000000001'); W(43, '0.0000000001'); W(44, '0.0000000001');
          knots.forEach((k) => W(40, num(k)));
          ctrl.forEach((p) => P3(10, p));
          e.pts.forEach((p) => P3(11, p));
          break;
        }
        case 'ellipse': {
          head('ELLIPSE', 'AcDbEllipse'); P3(10, { x: e.cx, y: e.cy });
          W(11, num(e.ra * Math.cos(e.rot || 0))); W(21, num(e.ra * Math.sin(e.rot || 0))); W(31, 0);
          W(210, 0); W(220, 0); W(230, 1); W(40, num(Math.min(1, e.rb / e.ra))); W(41, 0); W(42, num(G.TAU));
          break;
        }
        case 'text': {
          const prs = Ent.prims(e);
          if (!prs.length) break;
          prs.forEach((pr) => (pr.k === 'text' ? textEnt(pr, e, e.style) : primToEnts(pr, { layer: e.layer, color: e.color, lt: e.lt, lw: e.lw, style: e.style })));
          break;
        }
        case 'mtext': {
          head('MTEXT', 'AcDbMText'); P3(10, { x: e.x, y: e.y }); W(40, num(e.h)); W(41, num(e.w || 0));
          W(71, e.align === 'center' ? 2 : e.align === 'right' ? 3 : 1); W(72, 1);
          let s = mtxt(e.text);
          while (s.length > 250) { W(3, s.slice(0, 250)); s = s.slice(250); }
          W(1, s); W(7, e.style && styles[e.style] ? e.style : 'Standard');
          W(11, num(Math.cos(e.rot || 0))); W(21, num(Math.sin(e.rot || 0))); W(31, 0);
          break;
        }
        case 'hatch': hatchEnt(e); break;
        case 'attdef': {
          head('ATTDEF', 'AcDbText'); P3(10, { x: e.x, y: e.y }); W(40, num(e.h)); W(1, txt(e.def || '')); W(50, deg(e.rot || 0)); W(7, 'Standard');
          W(100, 'AcDbAttributeDefinition'); W(3, txt(e.prompt || e.tag)); W(2, e.tag); W(70, e.invisible ? 1 : 0);
          break;
        }
        case 'insert': {
          const def = (doc.blocks || {})[e.name];
          const atts = def ? def.ents.filter((k) => k.type === 'attdef') : [];
          const insH = H();
          W(0, 'INSERT'); W(5, insH); W(330, owner); W(100, 'AcDbEntity'); W(8, e.layer || '0');
          if (e.color != null) W(62, e.color);
          W(100, 'AcDbBlockReference'); if (atts.length) W(66, 1);
          W(2, e.name); P3(10, { x: e.x, y: e.y }); W(41, num(e.sx == null ? 1 : e.sx)); W(42, num(e.sy == null ? 1 : e.sy)); W(43, 1); W(50, deg(e.rot || 0));
          if (atts.length) {
            const co = Math.cos(e.rot || 0), si = Math.sin(e.rot || 0), sx = e.sx == null ? 1 : e.sx, sy = e.sy == null ? 1 : e.sy;
            const base = def.base || { x: 0, y: 0 };
            const m = [co * sx, si * sx, -si * sy, co * sy, 0, 0];
            m[4] = e.x - (m[0] * base.x + m[2] * base.y); m[5] = e.y - (m[1] * base.x + m[3] * base.y);
            for (const a of atts) {
              const p = G.ap(m, { x: a.x, y: a.y });
              W(0, 'ATTRIB'); W(5, H()); W(330, insH); W(100, 'AcDbEntity'); W(8, a.layer === '0' || !a.layer ? (e.layer || '0') : a.layer);
              W(100, 'AcDbText'); P3(10, p); W(40, num(a.h * Math.abs(sy))); W(1, txt(e.attribs && e.attribs[a.tag] != null ? e.attribs[a.tag] : (a.def || ''))); W(50, deg((a.rot || 0) + (e.rot || 0))); W(7, 'Standard');
              W(100, 'AcDbAttribute'); W(2, a.tag); W(70, a.invisible ? 1 : 0);
            }
            W(0, 'SEQEND'); W(5, H()); W(330, insH); W(100, 'AcDbEntity'); W(8, e.layer || '0');
          }
          break;
        }
        case 'dim': {
          if (e.kind === 'arcl') { Ent.prims(e).forEach((pr) => primToEnts(pr, { layer: e.layer, color: e.color })); break; }
          const name = `*D${++dimCount}`;
          const blk = { name, rec: H(), blk: H(), end: H(), base: { x: 0, y: 0 }, flags: 1, ents: null, prims: Ent.prims(e), src: e };
          blocks.push(blk);
          const ds = dsH[e.dimstyle] ? e.dimstyle : 'Standard';
          const tp = (Ent.prims(e).find((p) => p.k === 'text') || { p: { x: e.ox, y: e.oy } }).p;
          head('DIMENSION', 'AcDbDimension'); W(2, name);
          let type, def10;
          if (e.kind === 'rad' || e.kind === 'dia') {
            const c = { x: e.x1, y: e.y1 }, o = { x: e.ox, y: e.oy };
            const d = G.norm(G.sub(o, c)), pa = G.add(c, G.mul(d.x || d.y ? d : { x: 1, y: 0 }, e.r)), pb = G.sub(c, G.mul(d.x || d.y ? d : { x: 1, y: 0 }, e.r));
            type = e.kind === 'rad' ? 4 : 3; def10 = e.kind === 'rad' ? c : pb;
            P3(10, def10); P3(11, tp); W(70, type | 32); W(1, e.text || ''); W(3, ds);
            W(100, e.kind === 'rad' ? 'AcDbRadialDimension' : 'AcDbDiametricDimension'); P3(15, pa); W(40, 0);
          } else if (e.kind === 'ang') {
            P3(10, { x: e.x2, y: e.y2 }); P3(11, tp); W(70, 2 | 32); W(1, e.text || ''); W(3, ds);
            W(100, 'AcDb2LineAngularDimension'); P3(13, { x: e.vx, y: e.vy }); P3(14, { x: e.x1, y: e.y1 }); P3(15, { x: e.vx, y: e.vy }); P3(16, { x: e.ox, y: e.oy });
          } else if (e.kind === 'ord') {
            P3(10, { x: e.bx || 0, y: e.by || 0 }); P3(11, tp); W(70, 6 | 32 | (e.axis === 'y' ? 0 : 64)); W(1, e.text || ''); W(3, ds);
            W(100, 'AcDbOrdinateDimension'); P3(13, { x: e.x1, y: e.y1 }); P3(14, { x: e.ox, y: e.oy });
          } else {
            const g = Ent.dimGeom(e);
            const aligned = e.rot == null;
            P3(10, g.d2); P3(11, tp); W(70, (aligned ? 1 : 0) | 32); W(1, e.text || ''); W(3, ds);
            W(100, 'AcDbAlignedDimension'); P3(13, g.p1); P3(14, g.p2);
            if (!aligned) { W(50, deg(e.rot)); W(100, 'AcDbRotatedDimension'); }
          }
          break;
        }
        case 'leader': case 'table': Ent.prims(e).forEach((pr) => primToEnts(pr, { layer: e.layer, color: e.color, lt: e.lt, lw: e.lw, style: e.style })); break;
        case 'image': case 'vport': break;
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
    }

    /* ---------- build bodies ---------- */
    const msBody = [];
    for (const e of doc.entities) emit(msBody, e, h.msRec);
    for (const b of blocks.slice()) {
      if (b.body) continue;
      b.body = [];
      if (b.prims) {
        const src = b.src;
        const base = { layer: src.layer, color: src.color };
        const tmp = [];
        for (const pr of b.prims) {
          if (pr.k === 'seg') tmp.push({ ...base, type: 'line', x1: pr.a.x, y1: pr.a.y, x2: pr.b.x, y2: pr.b.y });
          else if (pr.k === 'arc') tmp.push({ ...base, type: 'arc', cx: pr.c.x, cy: pr.c.y, r: pr.r, a1: pr.a1, a2: pr.a2 });
          else if (pr.k === 'tri') tmp.push({ ...base, type: 'hatch', pattern: 'SOLID', loops: [pr.pts] });
          else if (pr.k === 'fill') tmp.push({ ...base, type: 'hatch', pattern: 'SOLID', loops: pr.loops });
          else if (pr.k === 'text') tmp.push({ ...base, type: 'text', x: pr.p.x, y: pr.p.y, h: pr.h, rot: pr.rot, text: pr.s, align: pr.align });
        }
        tmp.forEach((t) => emit(b.body, t, b.rec));
      } else (b.ents || []).forEach((t) => emit(b.body, t, b.rec));
    }
    // dimension blocks created while emitting user blocks
    for (const b of blocks) if (!b.body) { b.body = []; }

    /* ---------- HEADER ---------- */
    w(0, 'SECTION'); w(2, 'HEADER');
    w(9, '$ACADVER'); w(1, 'AC1015');
    w(9, '$DWGCODEPAGE'); w(3, 'ANSI_1252');
    w(9, '$INSUNITS'); w(70, 4);
    w(9, '$MEASUREMENT'); w(70, 1);
    w(9, '$LTSCALE'); w(40, 1);
    w(9, '$DIMSTYLE'); w(2, 'Standard');
    w(9, '$TEXTSTYLE'); w(7, 'Standard');
    w(9, '$CLAYER'); w(8, doc.currentLayer || '0');
    const seedIdx = out.length; w(9, '$HANDSEED'); w(5, 'FFFF');
    w(0, 'ENDSEC');
    w(0, 'SECTION'); w(2, 'CLASSES'); w(0, 'ENDSEC');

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
    const lts = Object.entries(LINETYPES);
    table('LTYPE', h.ltypeT, lts.length + 2, () => {
      const lt = (handle, name, desc, pat) => {
        rec('LTYPE', handle, h.ltypeT, 'AcDbLinetypeTableRecord', name, 0); w(3, desc); w(72, 65); w(73, pat.length);
        w(40, pat.reduce((a, b) => a + Math.abs(b), 0)); pat.forEach((d) => { w(49, d); w(74, 0); });
      };
      lt(h.ltByBlock, 'ByBlock', '', []); lt(h.ltByLayer, 'ByLayer', '', []);
      for (const [name, def] of lts) lt(ltH[name], name === 'CONTINUOUS' ? 'Continuous' : name, def.desc, def.pat);
    });
    table('LAYER', h.layerT, doc.layers.length, () => {
      for (const l of doc.layers) {
        rec('LAYER', layH[l.name], h.layerT, 'AcDbLayerTableRecord', l.name, l.locked ? 4 : 0);
        w(62, l.visible === false ? -Math.abs(l.color || 7) : (l.color || 7));
        w(6, !l.lt || l.lt === 'CONTINUOUS' ? 'Continuous' : l.lt);
        w(370, lwCode(l.lw == null ? 0.25 : l.lw)); w(390, 'F');
      }
    });
    const stEntries = Object.entries(styles);
    table('STYLE', h.styleT, stEntries.length, () => {
      for (const [name, st] of stEntries) {
        rec('STYLE', stH[name], h.styleT, 'AcDbTextStyleTableRecord', name, 0);
        w(40, num(st.height || 0)); w(41, num(st.width || 1)); w(50, 0); w(71, 0); w(42, 2.5); w(3, fontFile(st.font)); w(4, '');
      }
    });
    table('VIEW', h.viewT, 0, () => {});
    table('UCS', h.ucsT, 0, () => {});
    table('APPID', h.appidT, 1, () => { rec('APPID', h.appAcad, h.appidT, 'AcDbRegAppTableRecord', 'ACAD', 0); });
    // DIMSTYLE: note 105 instead of 5
    w(0, 'TABLE'); w(2, 'DIMSTYLE'); w(5, h.dimT); w(330, 0); w(100, 'AcDbSymbolTable'); w(70, dsNames.length); w(100, 'AcDbDimStyleTable'); w(71, 0);
    for (const name of dsNames) {
      const d = dimStyles[name] || DEFAULT_DIM_STYLES().Standard;
      const sc = d.scale || 1;
      w(0, 'DIMSTYLE'); w(105, dsH[name]); w(330, h.dimT); w(100, 'AcDbSymbolTableRecord'); w(100, 'AcDbDimStyleTableRecord'); w(2, name); w(70, 0);
      if (d.prefix || d.suffix) w(3, `${txt(d.prefix || '')}<>${txt(d.suffix || '')}`);
      w(40, num(sc)); w(41, num(d.asz)); w(42, num(d.exo)); w(44, num(d.exe)); w(140, num(d.txt)); w(144, num(d.lfac || 1));
      w(77, d.tad === 'centered' ? 0 : 1); w(271, d.dec == null ? 2 : d.dec);
      w(47, num(Math.abs(+d.tolUpper || 0))); w(48, num(Math.abs(+d.tolLower || 0))); w(146, num(d.tolFac == null ? 1 : +d.tolFac)); w(71, d.tolMode ? 1 : 0); w(72, d.tolMode === 'limits' ? 1 : 0); if (d.tolDec != null) w(272, Math.round(+d.tolDec));
      if (d.arrow === 'oblique') w(141, 0);
      if (d.arrow === 'oblique') { w(173, 0); w(176, 0); }
      if (d.arrow === 'oblique') w(142, num(d.asz)); // tick size
      w(340, stH[d.tstyle] || stH.Standard || stH[Object.keys(stH)[0]]);
    }
    w(0, 'ENDTAB');
    table('BLOCK_RECORD', h.brT, blocks.length + 2, () => {
      rec('BLOCK_RECORD', h.msRec, h.brT, 'AcDbBlockTableRecord', '*Model_Space', 0);
      rec('BLOCK_RECORD', h.psRec, h.brT, 'AcDbBlockTableRecord', '*Paper_Space', 0);
      for (const b of blocks) rec('BLOCK_RECORD', b.rec, h.brT, 'AcDbBlockTableRecord', b.name, 0);
    });
    w(0, 'ENDSEC');

    /* ---------- BLOCKS ---------- */
    w(0, 'SECTION'); w(2, 'BLOCKS');
    const blockOut = (name, rech, bh, eh, base, flags, body, ps) => {
      w(0, 'BLOCK'); w(5, bh); w(330, rech); w(100, 'AcDbEntity'); if (ps) w(67, 1); w(8, '0'); w(100, 'AcDbBlockBegin');
      w(2, name); w(70, flags); w(10, num(base.x)); w(20, num(base.y)); w(30, 0); w(3, name); w(1, '');
      for (const x of body) out.push(x);
      w(0, 'ENDBLK'); w(5, eh); w(330, rech); w(100, 'AcDbEntity'); if (ps) w(67, 1); w(8, '0'); w(100, 'AcDbBlockEnd');
    };
    blockOut('*Model_Space', h.msRec, h.msBlk, h.msEnd, { x: 0, y: 0 }, 0, []);
    blockOut('*Paper_Space', h.psRec, h.psBlk, h.psEnd, { x: 0, y: 0 }, 0, [], true);
    for (const b of blocks) blockOut(b.name, b.rec, b.blk, b.end, b.base || { x: 0, y: 0 }, b.flags, b.body);
    w(0, 'ENDSEC');

    /* ---------- ENTITIES ---------- */
    w(0, 'SECTION'); w(2, 'ENTITIES');
    for (const x of msBody) out.push(x);
    w(0, 'ENDSEC');

    /* ---------- OBJECTS ---------- */
    w(0, 'SECTION'); w(2, 'OBJECTS');
    w(0, 'DICTIONARY'); w(5, h.rootDict); w(330, 0); w(100, 'AcDbDictionary'); w(281, 1); w(3, 'ACAD_GROUP'); w(350, h.groupDict);
    w(0, 'DICTIONARY'); w(5, h.groupDict); w(330, h.rootDict); w(100, 'AcDbDictionary'); w(281, 1);
    w(0, 'ENDSEC');
    w(0, 'EOF');
    out[seedIdx + 3] = hseed.toString(16).toUpperCase();
    return out.join('\r\n') + '\r\n';
  }
  IO.toDXF2000 = toDXF2000;
})();
