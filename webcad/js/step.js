/* Cadora — STEP AP214 and IGES export for mesh-based solids.
 * Coplanar adjacent triangles are merged into single faces for compact STEP output. */
'use strict';

const StepExport = (() => {
  const EPS = 1e-8;
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const len = (a) => Math.hypot(a[0], a[1], a[2]);
  const norm = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  const fmt = (x) => { const s = x.toExponential(10); return s.replace(/\.?0+(e)/, '$1'); };
  const pt = (v, i) => [v[3 * i], v[3 * i + 1], v[3 * i + 2]];

  function getMesh(e) {
    if (e.m) return CSG3.transform(e.mesh, e.m);
    return e.mesh;
  }

  /* ---- coplanar face merging ---- */
  function mergeCoplanar(mesh) {
    const v = mesh.v, t = mesh.t, nf = t.length / 3;
    if (nf === 0) return [];

    const normals = new Array(nf);
    for (let f = 0; f < nf; f++) {
      const a = pt(v, t[3 * f]), b = pt(v, t[3 * f + 1]), c = pt(v, t[3 * f + 2]);
      normals[f] = norm(cross(sub(b, a), sub(c, a)));
    }

    const edgeMap = new Map();
    const edgeKey = (i, j) => i < j ? i * 4194304 + j : j * 4194304 + i;
    for (let f = 0; f < nf; f++) {
      for (let k = 0; k < 3; k++) {
        const i = t[3 * f + k], j = t[3 * f + (k + 1) % 3];
        const key = edgeKey(i, j);
        const rec = edgeMap.get(key);
        if (rec) rec.push(f);
        else edgeMap.set(key, [f]);
      }
    }

    const visited = new Uint8Array(nf);
    const groups = [];

    for (let f = 0; f < nf; f++) {
      if (visited[f]) continue;
      visited[f] = 1;
      const group = [f];
      const queue = [f];
      const gn = normals[f];
      while (queue.length) {
        const cur = queue.pop();
        for (let k = 0; k < 3; k++) {
          const i = t[3 * cur + k], j = t[3 * cur + (k + 1) % 3];
          const key = edgeKey(i, j);
          const adj = edgeMap.get(key);
          if (!adj) continue;
          for (const nb of adj) {
            if (nb === cur || visited[nb]) continue;
            if (Math.abs(dot(gn, normals[nb]) - 1) < 1e-6) {
              visited[nb] = 1;
              group.push(nb);
              queue.push(nb);
            }
          }
        }
      }
      groups.push(group);
    }

    const result = [];
    for (const group of groups) {
      const faceSet = new Set(group);
      const boundary = [];

      for (const f of group) {
        for (let k = 0; k < 3; k++) {
          const i = t[3 * f + k], j = t[3 * f + (k + 1) % 3];
          const key = edgeKey(i, j);
          const adj = edgeMap.get(key);
          const isBoundary = !adj || adj.length < 2 || !adj.every((a) => faceSet.has(a));
          if (isBoundary) boundary.push([i, j]);
        }
      }

      const loops = orderEdges(boundary);
      if (loops.length > 0) {
        const n = normals[group[0]];
        const refPt = pt(v, t[3 * group[0]]);
        result.push({ normal: n, point: refPt, loops, verts: v });
      } else {
        for (const f of group) {
          const a = t[3 * f], b = t[3 * f + 1], c = t[3 * f + 2];
          result.push({
            normal: normals[f],
            point: pt(v, a),
            loops: [[a, b, c]],
            verts: v,
          });
        }
      }
    }
    return result;
  }

  function orderEdges(edges) {
    if (edges.length === 0) return [];
    const adj = new Map();
    for (const [a, b] of edges) {
      if (!adj.has(a)) adj.set(a, []);
      adj.get(a).push(b);
    }
    const used = new Set();
    const loops = [];

    for (const [start] of edges) {
      if (used.has(start + ',' + adj.get(start)?.[0])) continue;
      const startAdj = adj.get(start);
      if (!startAdj) continue;
      let next = null;
      for (const n of startAdj) {
        if (!used.has(start + ',' + n)) { next = n; break; }
      }
      if (next == null) continue;

      const loop = [start];
      let cur = start, nxt = next;
      used.add(cur + ',' + nxt);

      for (let safety = 0; safety < 100000; safety++) {
        loop.push(nxt);
        const nAdj = adj.get(nxt);
        if (!nAdj) break;
        let found = false;
        for (const nn of nAdj) {
          if (!used.has(nxt + ',' + nn)) {
            used.add(nxt + ',' + nn);
            cur = nxt;
            nxt = nn;
            found = true;
            break;
          }
        }
        if (!found) break;
        if (nxt === start) break;
      }
      if (loop.length >= 3) loops.push(loop);
    }
    return loops;
  }

  /* ---- perpendicular vectors for axis placement ---- */
  function perpVecs(n) {
    const ax = Math.abs(n[0]), ay = Math.abs(n[1]), az = Math.abs(n[2]);
    let ref = ax < ay ? (ax < az ? [1, 0, 0] : [0, 0, 1]) : (ay < az ? [0, 1, 0] : [0, 0, 1]);
    const u = norm(cross(n, ref));
    const v = cross(n, u);
    return [u, v];
  }

  /* ============================================================
   *  STEP AP214 writer
   * ============================================================ */
  function toSTEP(solids, name) {
    if (!solids || !solids.length) return '';
    let id = 0;
    const next = () => ++id;
    const lines = [];
    const e = (eid, text) => { lines.push(`#${eid}=${text};`); return eid; };

    const now = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15);

    const header = [
      'ISO-10303-21;',
      'HEADER;',
      `FILE_DESCRIPTION(('Cadora STEP export'),'2;1');`,
      `FILE_NAME('${(name || 'drawing').replace(/'/g, '')}.step','${now}',('Cadora'),('Cadora Project'),' ','Cadora 1.0',' ');`,
      `FILE_SCHEMA(('AUTOMOTIVE_DESIGN'));`,
      'ENDSEC;',
      'DATA;',
    ];

    const ctxId = next();
    e(ctxId, `APPLICATION_CONTEXT('core data for automotive mechanical design processes')`);
    const apdId = next();
    e(apdId, `APPLICATION_PROTOCOL_DEFINITION('international standard','automotive_design',2000,#${ctxId})`);
    const pcId = next();
    e(pcId, `PRODUCT_CONTEXT('',#${ctxId},'mechanical')`);
    const pdcId = next();
    e(pdcId, `PRODUCT_DEFINITION_CONTEXT('part definition',#${ctxId},'design')`);

    // Units
    const luId = next();
    e(luId, `( LENGTH_UNIT() NAMED_UNIT(*) SI_UNIT(.MILLI.,.METRE.) )`);
    const auId = next();
    e(auId, `( NAMED_UNIT(*) PLANE_ANGLE_UNIT() SI_UNIT($,.RADIAN.) )`);
    const suId = next();
    e(suId, `( NAMED_UNIT(*) SI_UNIT($,.STERADIAN.) SOLID_ANGLE_UNIT() )`);
    const umId = next();
    e(umId, `UNCERTAINTY_MEASURE_WITH_UNIT(LENGTH_MEASURE(1.E-07),#${luId},'distance_accuracy_value','confusion accuracy')`);
    const grcId = next();
    e(grcId, `( GEOMETRIC_REPRESENTATION_CONTEXT(3) GLOBAL_UNCERTAINTY_ASSIGNED_CONTEXT((#${umId})) GLOBAL_UNIT_ASSIGNED_CONTEXT((#${luId},#${auId},#${suId})) REPRESENTATION_CONTEXT('Context3D','3D Context') )`);

    // Origin for axis placements
    const originId = next();
    e(originId, `CARTESIAN_POINT('Origin',(0.,0.,0.))`);
    const zDirId = next();
    e(zDirId, `DIRECTION('',(0.,0.,1.))`);
    const xDirId = next();
    e(xDirId, `DIRECTION('',(1.,0.,0.))`);
    const originAxisId = next();
    e(originAxisId, `AXIS2_PLACEMENT_3D('',#${originId},#${zDirId},#${xDirId})`);

    const cartCache = new Map();
    function cartPt(x, y, z) {
      const key = `${fmt(x)},${fmt(y)},${fmt(z)}`;
      let cid = cartCache.get(key);
      if (cid != null) return cid;
      cid = next();
      e(cid, `CARTESIAN_POINT('',(${fmt(x)},${fmt(y)},${fmt(z)}))`);
      cartCache.set(key, cid);
      return cid;
    }

    function dirEnt(dx, dy, dz) {
      const did = next();
      e(did, `DIRECTION('',(${fmt(dx)},${fmt(dy)},${fmt(dz)}))`);
      return did;
    }

    const vpCache = new Map();
    function vertexPt(x, y, z) {
      const key = `${fmt(x)},${fmt(y)},${fmt(z)}`;
      let vid = vpCache.get(key);
      if (vid != null) return vid;
      const cpId = cartPt(x, y, z);
      vid = next();
      e(vid, `VERTEX_POINT('',#${cpId})`);
      vpCache.set(key, vid);
      return vid;
    }

    for (let si = 0; si < solids.length; si++) {
      const solid = solids[si];
      const mesh = getMesh(solid);
      const sName = solid.name || solid.kind || `Solid${si + 1}`;

      const prodId = next();
      e(prodId, `PRODUCT('${sName}','${sName}','',(#${pcId}))`);
      const pdfId = next();
      e(pdfId, `PRODUCT_DEFINITION_FORMATION('','',#${prodId})`);
      const pdId = next();
      e(pdId, `PRODUCT_DEFINITION('design','',#${pdfId},#${pdcId})`);
      const pdsId = next();
      e(pdsId, `PRODUCT_DEFINITION_SHAPE('','Shape for ${sName}',#${pdId})`);

      const faces = mergeCoplanar(mesh);
      const faceIds = [];

      for (const face of faces) {
        const n = face.normal;
        const p = face.point;
        const [uDir, vDir] = perpVecs(n);

        const plPtId = cartPt(p[0], p[1], p[2]);
        const plNId = dirEnt(n[0], n[1], n[2]);
        const plUId = dirEnt(uDir[0], uDir[1], uDir[2]);
        const axId = next();
        e(axId, `AXIS2_PLACEMENT_3D('',#${plPtId},#${plNId},#${plUId})`);
        const planeId = next();
        e(planeId, `PLANE('',#${axId})`);

        const boundIds = [];
        for (let li = 0; li < face.loops.length; li++) {
          const loop = face.loops[li];
          const oEdgeIds = [];

          for (let ei = 0; ei < loop.length; ei++) {
            const ci = loop[ei];
            const ni = loop[(ei + 1) % loop.length];
            const pa = pt(face.verts, ci);
            const pb = pt(face.verts, ni);
            const v1Id = vertexPt(pa[0], pa[1], pa[2]);
            const v2Id = vertexPt(pb[0], pb[1], pb[2]);

            const d = sub(pb, pa);
            const dl = len(d);
            const dn = dl > EPS ? norm(d) : [1, 0, 0];
            const lpId = cartPt(pa[0], pa[1], pa[2]);
            const ldId = dirEnt(dn[0], dn[1], dn[2]);
            const vecId = next();
            e(vecId, `VECTOR('',#${ldId},${fmt(dl > EPS ? dl : 1)})`);
            const lineId = next();
            e(lineId, `LINE('',#${lpId},#${vecId})`);

            const ecId = next();
            e(ecId, `EDGE_CURVE('',#${v1Id},#${v2Id},#${lineId},.T.)`);
            const oeId = next();
            e(oeId, `ORIENTED_EDGE('',*,*,#${ecId},.T.)`);
            oEdgeIds.push(oeId);
          }

          const elId = next();
          e(elId, `EDGE_LOOP('',(${oEdgeIds.map((x) => '#' + x).join(',')}))`);
          const fbId = next();
          const boundType = li === 0 ? 'FACE_OUTER_BOUND' : 'FACE_BOUND';
          e(fbId, `${boundType}('',#${elId},.T.)`);
          boundIds.push(fbId);
        }

        const afId = next();
        e(afId, `ADVANCED_FACE('',(${boundIds.map((x) => '#' + x).join(',')}),#${planeId},.T.)`);
        faceIds.push(afId);
      }

      const shellId = next();
      e(shellId, `CLOSED_SHELL('',(${faceIds.map((x) => '#' + x).join(',')}))`);
      const brepId = next();
      e(brepId, `MANIFOLD_SOLID_BREP('${sName}',#${shellId})`);
      const srId = next();
      e(srId, `ADVANCED_BREP_SHAPE_REPRESENTATION('${sName}',(#${brepId},#${originAxisId}),#${grcId})`);
      const sdrId = next();
      e(sdrId, `SHAPE_DEFINITION_REPRESENTATION(#${pdsId},#${srId})`);
    }

    const footer = ['ENDSEC;', 'END-ISO-10303-21;'];
    return header.join('\n') + '\n' + lines.join('\n') + '\n' + footer.join('\n') + '\n';
  }

  /* ============================================================
   *  IGES writer (faceted B-rep: Type 510 Face, 508 Loop, 504 Edge, 502 Vertex)
   * ============================================================ */
  function toIGES(solids, name) {
    if (!solids || !solids.length) return '';

    const now = new Date();
    const dateStr = now.getFullYear().toString().slice(2) +
      String(now.getMonth() + 1).padStart(2, '0') +
      String(now.getDate()).padStart(2, '0') + '.' +
      String(now.getHours()).padStart(2, '0') +
      String(now.getMinutes()).padStart(2, '0') +
      String(now.getSeconds()).padStart(2, '0');

    const pLines = [];
    const dLines = [];
    let pSeq = 1;
    let dSeq = 1;

    function padR(s, n) { s = String(s); return s.length >= n ? s.slice(0, n) : s + ' '.repeat(n - s.length); }
    function padL(s, n) { s = String(s); return s.length >= n ? s.slice(0, n) : ' '.repeat(n - s.length) + s; }

    function addPLine(text) {
      const pIdx = pSeq;
      const chunks = [];
      while (text.length > 64) { chunks.push(text.slice(0, 64)); text = text.slice(64); }
      chunks.push(text);
      for (const chunk of chunks) {
        pLines.push(padR(chunk, 64) + padL(dSeq, 8) + 'P' + padL(pSeq, 7));
        pSeq++;
      }
      return pIdx;
    }

    function addDEntry(type, pPtr, pLineCount, form, label) {
      const seq = dSeq;
      dLines.push(
        padL(type, 8) +
        padL(pPtr, 8) +
        padL(0, 8) +
        padL(0, 8) +
        padL(0, 8) +
        padL(0, 8) +
        padL(0, 8) +
        padL(0, 8) +
        '00000001' +
        'D' + padL(dSeq, 7)
      );
      dSeq++;
      dLines.push(
        padL(type, 8) +
        padL(0, 8) +
        padL(0, 8) +
        padL(pLineCount, 8) +
        padL(form || 0, 8) +
        padL('', 8) +
        padL('', 8) +
        padR(label || '', 8) +
        padL(0, 8) +
        'D' + padL(dSeq, 7)
      );
      dSeq++;
      return seq;
    }

    // For each solid, output triangles as individual planar faces (Type 110 lines + Type 144 trimmed surfaces)
    // Simplest valid approach: Type 110 (Line) for each triangle edge, Type 102 (Composite Curve),
    // Type 108 (Plane), Type 142 (Curve on Surface), Type 144 (Trimmed Surface)

    for (let si = 0; si < solids.length; si++) {
      const mesh = getMesh(solids[si]);
      const v = mesh.v, t = mesh.t, nf = t.length / 3;

      for (let f = 0; f < nf; f++) {
        const a = pt(v, t[3 * f]), b = pt(v, t[3 * f + 1]), c = pt(v, t[3 * f + 2]);
        const n = norm(cross(sub(b, a), sub(c, a)));
        const d = -(n[0] * a[0] + n[1] * a[1] + n[2] * a[2]);

        // Type 110 Line entities for each edge
        const lineData = [[a, b], [b, c], [c, a]];
        const lineDirs = [];
        for (const [p1, p2] of lineData) {
          const pPtr = addPLine(
            `110,${fmt(p1[0])},${fmt(p1[1])},${fmt(p1[2])},` +
            `${fmt(p2[0])},${fmt(p2[1])},${fmt(p2[2])};`
          );
          const pCount = pSeq - pPtr;
          const dId = addDEntry(110, pPtr, pCount, 0, 'Line');
          lineDirs.push(dId);
        }

        // Type 102 Composite Curve (the triangle boundary)
        const ccPPtr = addPLine(`102,3,${lineDirs.join(',')};`);
        const ccPCount = pSeq - ccPPtr;
        const ccDir = addDEntry(102, ccPPtr, ccPCount, 0, 'CompCurv');

        // Type 108 Plane
        const plPPtr = addPLine(
          `108,${fmt(n[0])},${fmt(n[1])},${fmt(n[2])},${fmt(d)},` +
          `0,${fmt(a[0])},${fmt(a[1])},${fmt(a[2])},${fmt(0)};`
        );
        const plPCount = pSeq - plPPtr;
        const plDir = addDEntry(108, plPPtr, plPCount, 0, 'Plane');

        // Type 142 Curve on parametric surface
        const cosPPtr = addPLine(`142,0,${plDir},${ccDir},${ccDir},1;`);
        const cosPCount = pSeq - cosPPtr;
        const cosDir = addDEntry(142, cosPPtr, cosPCount, 0, 'CrvOnSrf');

        // Type 144 Trimmed parametric surface
        const tsPPtr = addPLine(`144,${plDir},1,1,${cosDir};`);
        const tsPCount = pSeq - tsPPtr;
        addDEntry(144, tsPPtr, tsPCount, 0, 'TrimSurf');
      }
    }

    // Build the final IGES file
    const sLines = [];
    sLines.push(padR('', 72) + 'S' + padL(1, 7));

    const gData = [
      '1H,', '1H;',
      `${name.length}H${name}`,
      `6HWebCAD`,
      '10HWebCAD 1.0',
      '32', '2.0', '15',
      '308', '15',
      `${name.length}H${name}`,
      '1.0', '2',
      '2HMM', '1',
      '0.001',
      `${dateStr.length}H${dateStr}`,
      '1.E-06', '0.',
      `6HWebCAD`,
      '11', '0',
      `${dateStr.length}H${dateStr}`,
    ];
    const gText = gData.join(',') + ';';
    const gLines = [];
    let gPos = 0;
    while (gPos < gText.length) {
      gLines.push(padR(gText.slice(gPos, gPos + 72), 72) + 'G' + padL(gLines.length + 1, 7));
      gPos += 72;
    }

    const tLine = padR(`S${padL(sLines.length, 7)}G${padL(gLines.length, 7)}D${padL(dLines.length, 7)}P${padL(pLines.length, 7)}`, 72) + 'T' + padL(1, 7);

    return [...sLines, ...gLines, ...dLines, ...pLines, tLine, ''].join('\n');
  }

  /* ---- commands ---- */
  function solidsOf(api, ids) { return ids.map((id) => api.get(id)).filter((e) => e && e.type === 'solid'); }
  function* STEPOUT(api) {
    let ids = yield { type: 'select', prompt: 'Select solids to export <all>' };
    let solids = ids && ids.length ? solidsOf(api, ids) : api.allEntities().filter((e) => e.type === 'solid');
    if (!solids.length) { api.log('No solids selected.'); return; }
    api.log(`Generating STEP for ${solids.length} solid(s)…`); solids = Solid3D.inMM(solids);      // the file is in millimetres
    const W = window.WebCAD, name = (W && W.fileName || 'drawing') + '.step';
    const exactBlob = window.Kernel && Kernel.ok() && solids.every((e) => Kernel.hasBrep(e))
      && Kernel.attempt('STEP export', () => Kernel.toSTEP(solids.map((e, i) => ({ shape: Kernel.shapeOf(e), name: `${e.kind || 'Solid'} ${i + 1}`, color: W.colorOf(e) }))));
    if (exactBlob) { IO.deliver(name, exactBlob, 'application/step', () => api.log(`${solids.length} exact solid(s) exported to STEP.`)); return; }
    IO.deliver(name, toSTEP(solids, 'Cadora'), 'application/step', () => api.log(`${solids.length} solid(s) exported to STEP (faceted).`));
  }

  function* IGESOUT(api) {
    let ids = yield { type: 'select', prompt: 'Select solids to export <all>' };
    let solids = ids && ids.length ? solidsOf(api, ids) : api.allEntities().filter((e) => e.type === 'solid');
    if (!solids.length) { api.log('No solids selected.'); return; }
    api.log(`Generating IGES for ${solids.length} solid(s)…`);
    const text = toIGES(Solid3D.inMM(solids), 'Cadora');
    const W = window.WebCAD;
    IO.deliver((W && W.fileName || 'drawing') + '.igs', text, 'application/iges', () => api.log(`${solids.length} solid(s) exported to IGES.`));
  }

  /* STEP import: exact solids through OpenCascade, added to the current drawing */
  /* what is wrong with a STEP file, in plain words; null when it looks whole */
  async function stepFault(file) {
    if (!file.size) return 'the file is empty (0 bytes)';
    const head = await file.slice(0, 4096).text(), tail = await file.slice(Math.max(0, file.size - 4096)).text();
    if (!/ISO-10303-21\s*;/.test(head)) return /^PK\x03\x04/.test(head) ? 'this is a zipped STEP file: unzip it first, then import the .step file inside it' : 'this is not a STEP file, although its name ends like one';
    if (!/END-ISO-10303-21\s*;/.test(tail)) return 'the file ends too early: it was cut off when it was saved, copied or downloaded. Get it again from where it came';
    return null;
  }
  /* the solids of a STEP file as objects in the unit of the drawing, not added yet */
  async function readSTEP(file) {
    const fault = await stepFault(file); if (fault) throw new Error(fault);
    if (!window.Kernel || !(await Kernel.load())) throw new Error('the 3D kernel (OpenCascade) could not be loaded');
    let shapes; try { shapes = await Kernel.fromSTEP(file); } catch (err) { console.error(err); throw new Error('its contents are damaged or of a kind that cannot be read. Ask for the part again as STEP AP214 or AP242, with solids'); }
    return Ent.sized(shapes.map((s) => Kernel.toEnt(s, 'Imported')));      // the kernel gives millimetres
  }
  async function importSTEPFile(file) {
    const W = window.WebCAD;
    W.log(`Importing ${file.name}…`, 'muted');
    try {
      const ents = await readSTEP(file);
      W.recordChange(() => ents.forEach((e) => W.api.add(e)));
      W.log(`Imported ${ents.length} solid(s) from ${file.name}. Use -VIEW SEiso or 3DORBIT to look at them.`);
      W.zoomExtents();
    } catch (e) {
      console.error(e);
      W.log(`Could not import ${file.name}: ${e.message || e}`, 'err');
    }
  }
  function* STEPIN() {
    const inp = document.createElement('input');
    inp.type = 'file'; inp.accept = '.step,.stp';
    inp.onchange = () => { if (inp.files[0]) importSTEPFile(inp.files[0]); };
    inp.click();
  }
  window.importSTEPFile = importSTEPFile;
  Commands.defs.STEPIN = [STEPIN, 'Imports solids from a STEP file (exact geometry)'];
  Commands.defs.IMPORT = [STEPIN, 'Imports a STEP file'];
  Commands.defs.STEPOUT = [STEPOUT, 'Exports solids to STEP format (AP214) for use in other CAD software'];
  Commands.defs.IGESOUT = [IGESOUT, 'Exports solids to IGES format'];
  Commands.aliases.STP = 'STEPOUT';
  Commands.aliases.IGS = 'IGESOUT';

  return { toSTEP, toIGES, readSTEP };
})();
if (typeof module !== 'undefined') module.exports = StepExport;
