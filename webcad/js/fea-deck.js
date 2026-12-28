// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* FEA Deck Generator (Tier 2 External Solver Bridge: Gmsh + CalculiX ccx)
 *   - Pure, DOM-free JS module (unit-tested in webcad/tests/fea-deck.test.js)
 *   - Generates CalculiX (.inp) nonlinear elastic-plastic contact decks:
 *       1) Fast 2D Axisymmetric (CAX4, NLGEOM) with built-in structured quad mesh (zero Gmsh required!)
 *       2) Full 3D (C3D4/C3D10) Gmsh .geo script + CalculiX .inp template
 *   - Generates monotonic *PLASTIC tables from Hollomon flow curves (sigma = K * eps^n)
 *   - Parses CalculiX .dat reaction force (RF) tables & .frd nodal fields (fallback for browser/tests)
 *   - Commercial licence safe: produces plain text input files for user-installed external CLIs. */
'use strict';

const FeaDeck = (() => {
  const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
  const num = (v, fb) => { const x = Number(v); return Number.isFinite(x) ? x : fb; };
  const fmt = (v, d = 6) => {
    const x = Number.isFinite(v) ? v : 0;
    return x.toFixed(d).replace(/\.?0+$/, (m) => (m.startsWith('.') ? '' : m)) || '0';
  };

  /* Elastic + thermal defaults paired with FormingStudio.MATERIALS */
  const ELASTIC_PROPS = {
    C1018:      { E: 205000, nu: 0.29, K: 620,  n: 0.25, yieldMPa: 220, density: 7.87e-9, alpha: 1.2e-5 },
    SS304:      { E: 193000, nu: 0.29, K: 1275, n: 0.45, yieldMPa: 215, density: 8.00e-9, alpha: 1.7e-5 },
    Ti6Al4V:    { E: 114000, nu: 0.34, K: 1160, n: 0.05, yieldMPa: 880, density: 4.43e-9, alpha: 8.6e-6 },
    Al6061:     { E: 68900,  nu: 0.33, K: 205,  n: 0.20, yieldMPa: 55,  density: 2.70e-9, alpha: 2.3e-5 },
    BrassC260:  { E: 110000, nu: 0.34, K: 900,  n: 0.49, yieldMPa: 110, density: 8.53e-9, alpha: 2.0e-5 },
    CopperC110: { E: 115000, nu: 0.34, K: 400,  n: 0.30, yieldMPa: 70,  density: 8.94e-9, alpha: 1.65e-5 },
  };

  /* CalculiX expands an axisymmetric model to a 2 degree slice and prints the forces of that slice:
   * the whole part has 360 / 2 = 180 times as much. */
  const AXISYM_FORCE_SCALE = 180;
  /* Most height reduction the axisymmetric deck was checked for */
  const MAX_AXISYM_REDUCTION = 0.75;

  function getMat(matKey) {
    return ELASTIC_PROPS[matKey] || ELASTIC_PROPS.C1018;
  }

  function tempSoftening(tempC) {
    const t = num(tempC, 20);
    if (t <= 120) return 1.0;
    return clamp(1.0 - 0.65 * clamp((t - 120) / 1000, 0, 1), 0.30, 1.0);
  }

  /* Strictly monotonic isotropic hardening table for CalculiX *PLASTIC (stress MPa, plastic strain).
   * eps0 = true strain the metal already got in earlier stages. Points lie closer together at the start,
   * where the curve bends most. */
  function plasticTable(matKey = 'C1018', tempC = 20, points = 30, eps0 = 0) {
    const m = getMat(matKey);
    const soft = tempSoftening(tempC);
    const nPts = clamp(Math.floor(num(points, 30)), 4, 40);
    const e0 = Math.max(0, num(eps0, 0));
    const rows = [];
    let prev = 0;
    for (let i = 0; i < nPts; i++) {
      const epsP = 3 * Math.pow(i / (nPts - 1), 2.2);
      const sig = Math.max(prev + 0.05, Math.max(m.yieldMPa, m.K * Math.pow(e0 + epsP, m.n)) * soft);
      rows.push({ stress: +sig.toFixed(3), pstrain: +epsP.toFixed(6) });
      prev = sig;
    }
    return rows;
  }

  /* Built-in structured 2D Axisymmetric CAX4 quad mesh for cylindrical billets (no Gmsh required!) */
  function axisymMesh(params = {}) {
    const d0 = clamp(num(params.d0, 10), 0.5, 500);
    const l0 = clamp(num(params.l0, 20), 0.5, 1500);
    const r0 = d0 * 0.5;
    const rIn = clamp(num(params.dInner, 0) * 0.5, 0, r0 * 0.95);
    const density = params.meshDensity || 'coarse';
    const nr = clamp(Math.floor(num(params.nr, density === 'fine' ? 12 : density === 'medium' ? 8 : 5)), 2, 40);
    const nz = clamp(Math.floor(num(params.nz, density === 'fine' ? 20 : density === 'medium' ? 14 : 8)), 2, 60);

    const nodes = [];
    const nid = (ir, iz) => iz * (nr + 1) + ir + 1;
    for (let iz = 0; iz <= nz; iz++) {
      const z = (l0 * iz) / nz;
      for (let ir = 0; ir <= nr; ir++) {
        /* Slight outward clustering is unnecessary; uniform grid keeps element Jacobian clean in large upset */
        const r = rIn + ((r0 - rIn) * ir) / nr;
        nodes.push({ id: nid(ir, iz), r, z });
      }
    }
    const elements = [];
    let eid = 1;
    for (let iz = 0; iz < nz; iz++) {
      for (let ir = 0; ir < nr; ir++) {
        elements.push({
          id: eid++,
          n: [nid(ir, iz), nid(ir + 1, iz), nid(ir + 1, iz + 1), nid(ir, iz + 1)],
        });
      }
    }
    const axisNodes = [], bottomNodes = [], topNodes = [], outerNodes = [];
    for (let iz = 0; iz <= nz; iz++) {
      axisNodes.push(nid(0, iz));
      outerNodes.push(nid(nr, iz));
    }
    for (let ir = 0; ir <= nr; ir++) {
      bottomNodes.push(nid(ir, 0));
      topNodes.push(nid(ir, nz));
    }
    return { r0, rIn, l0, nr, nz, nodes, elements, axisNodes, bottomNodes, topNodes, outerNodes };
  }

  function formatIdList(ids, perLine = 10) {
    const out = [];
    for (let i = 0; i < ids.length; i += perLine) {
      out.push(ids.slice(i, i + perLine).join(', '));
    }
    return out.join('\n');
  }

  /* Fast 2D axisymmetric CalculiX (.inp) deck: billet (or ring) upset between two rigid flat dies.
   * The dies are fully held elements, so they do not deform; between them and the billet there is real
   * contact with Coulomb friction. The rim of the billet may roll over onto the dies.
   * Forces come out of the solver for a 2 degree slice: see AXISYM_FORCE_SCALE. */
  function buildAxisymDeck(params = {}) {
    const matKey = ELASTIC_PROPS[params.matKey] ? params.matKey : 'C1018';
    const mat = getMat(matKey);
    const tempC = clamp(num(params.tempC, 20), -40, 1200);
    const reduction = clamp(num(params.reduction, 0.30), 0.05, MAX_AXISYM_REDUCTION);
    const friction = clamp(num(params.friction, 0.10), 0.0, 0.5);
    const eps0 = Math.max(0, num(params.eps0, 0));
    const mesh = axisymMesh(params);
    const { nr, nz, r0, rIn, l0 } = mesh;
    const stroke = -(l0 * reduction);
    const ptab = plasticTable(matKey, tempC, 30, eps0);
    const incMax = clamp(Math.floor(num(params.maxInc, 1000)), 20, 5000);
    const lines = [
      `** Cadora Forming Studio — Tier 2 Axisymmetric Nonlinear FEA Deck`,
      `** Material: ${matKey} | d0=${fmt(r0 * 2, 3)} mm | l0=${fmt(l0, 3)} mm | red=${fmt(reduction * 100, 1)}% | mu=${fmt(friction, 3)} | earlier strain=${fmt(eps0, 3)}`,
      `** Reaction forces are those of a 2 degree slice: multiply by ${AXISYM_FORCE_SCALE} for the whole part`,
      `*HEADING`,
      `Cadora Axisymmetric Cold Upsetting (${matKey})`,
      `*NODE, NSET=NALL`,
    ];
    for (const nd of mesh.nodes) lines.push(`${nd.id}, ${fmt(nd.r, 6)}, ${fmt(nd.z, 6)}, 0`);

    /* Dies: one row of elements each, wide enough for the billet after upsetting */
    const nDie = 6;
    const rDie = 1.6 * r0 / Math.sqrt(1 - reduction);
    const tDie = Math.max(1, r0 * 0.3);
    let nid = mesh.nodes.length;
    const die = (z0, z1) => {
      const ids = [];
      for (const z of [z0, z1]) {
        for (let k = 0; k <= nDie; k++) {
          ids.push(++nid);
          lines.push(`${nid}, ${fmt((rDie * k) / nDie, 6)}, ${fmt(z, 6)}, 0`);
        }
      }
      return ids;
    };
    const lower = die(-tDie, 0);
    const upper = die(l0, l0 + tDie);
    lines.push(`*ELEMENT, TYPE=CAX4, ELSET=EBILLET`);
    for (const el of mesh.elements) lines.push(`${el.id}, ${el.n[0]}, ${el.n[1]}, ${el.n[2]}, ${el.n[3]}`);
    let eid = mesh.elements.length;
    for (const [ids, set] of [[lower, 'EDIELOW'], [upper, 'EDIEUP']]) {
      lines.push(`*ELEMENT, TYPE=CAX4, ELSET=${set}`);
      for (let k = 0; k < nDie; k++) lines.push(`${++eid}, ${ids[k]}, ${ids[k + 1]}, ${ids[nDie + 1 + k + 1]}, ${ids[nDie + 1 + k]}`);
    }

    /* Billet faces that can touch a die: the end face and the side next to it */
    const elAt = (ir, iz) => iz * nr + ir + 1;
    const range = (n, f) => Array.from({ length: n }, (_, i) => f(i));
    const half = Math.floor(nz / 2);
    const sets = [
      ['EBOT', range(nr, (i) => elAt(i, 0))],
      ['ETOP', range(nr, (i) => elAt(i, nz - 1))],
      ['ESIDELOW', range(half, (i) => elAt(nr - 1, i))],
      ['ESIDEUP', range(nz - half, (i) => elAt(nr - 1, half + i))],
    ];
    if (rIn > 0) {
      sets.push(['EBORELOW', range(half, (i) => elAt(0, i))]);
      sets.push(['EBOREUP', range(nz - half, (i) => elAt(0, half + i))]);
    }
    for (const [name, ids] of sets) lines.push(`*ELSET, ELSET=${name}`, formatIdList(ids));
    if (rIn === 0) lines.push(`*NSET, NSET=NAXIS`, formatIdList(mesh.axisNodes));
    lines.push(`*NSET, NSET=NBOT`, formatIdList(lower));
    lines.push(`*NSET, NSET=NTOP`, formatIdList(upper));
    lines.push(`*SURFACE, NAME=SBILLETLOW, TYPE=ELEMENT`, `EBOT, S1`, `ESIDELOW, S2`);
    if (rIn > 0) lines.push(`EBORELOW, S4`);
    lines.push(`*SURFACE, NAME=SBILLETUP, TYPE=ELEMENT`, `ETOP, S3`, `ESIDEUP, S2`);
    if (rIn > 0) lines.push(`EBOREUP, S4`);
    lines.push(
      `*SURFACE, NAME=SDIELOW, TYPE=ELEMENT`, `EDIELOW, S3`,
      `*SURFACE, NAME=SDIEUP, TYPE=ELEMENT`, `EDIEUP, S1`,
      `*MATERIAL, NAME=${matKey}`,
      `*DENSITY`,
      `${mat.density.toExponential(4)}`,
      `*ELASTIC`,
      `${fmt(mat.E, 1)}, ${fmt(mat.nu, 3)}`,
      `*PLASTIC`,
    );
    for (const row of ptab) lines.push(`${fmt(row.stress, 3)}, ${fmt(row.pstrain, 6)}`);
    lines.push(
      `*MATERIAL, NAME=RIGIDDIE`,
      `*ELASTIC`,
      `210000, 0.3`,
      `*SOLID SECTION, ELSET=EBILLET, MATERIAL=${matKey}`,
      `*SOLID SECTION, ELSET=EDIELOW, MATERIAL=RIGIDDIE`,
      `*SOLID SECTION, ELSET=EDIEUP, MATERIAL=RIGIDDIE`,
      `*SURFACE INTERACTION, NAME=DIEFACE`,
      `*SURFACE BEHAVIOR, PRESSURE-OVERCLOSURE=LINEAR`,
      `1000000`,
    );
    if (friction > 0) lines.push(`*FRICTION`, `${fmt(friction, 4)}, 100000`);
    lines.push(
      `*CONTACT PAIR, INTERACTION=DIEFACE, TYPE=NODE TO SURFACE`, `SBILLETLOW, SDIELOW`,
      `*CONTACT PAIR, INTERACTION=DIEFACE, TYPE=NODE TO SURFACE`, `SBILLETUP, SDIEUP`,
      `*BOUNDARY`,
      `NBOT, 1, 2, 0.0`,
      `NTOP, 1, 1, 0.0`,
    );
    if (rIn === 0) lines.push(`NAXIS, 1, 1, 0.0`);
    lines.push(
      `*STEP, NLGEOM, INC=${incMax}`,
      `*STATIC`,
      `0.005, 1.0, 1e-6, 0.02`,
      `*BOUNDARY`,
      `NTOP, 2, 2, ${fmt(stroke, 5)}`,
      `*NODE FILE, FREQUENCY=10`,
      `U, RF`,
      `*EL FILE, FREQUENCY=10`,
      `S, PEEQ, E`,
      `*NODE PRINT, NSET=NTOP, TOTALS=ONLY, FREQUENCY=1`,
      `RF`,
      `*END STEP`,
    );
    return lines.join('\n') + '\n';
  }

  /* Gmsh .geo script generator for full 3D multi-solid STEP meshing */
  function buildGmshGeo(job = {}) {
    const stepFile = String(job.stepFile || 'assembly.step').replace(/["\\]/g, '_');
    const outInp = String(job.outInp || 'mesh3d.inp').replace(/["\\]/g, '_');
    const density = job.meshDensity || 'medium';
    const d0 = clamp(num(job.d0, 10), 0.5, 500);
    const lcMax = clamp(num(job.lcMax, density === 'fine' ? d0 * 0.12 : density === 'coarse' ? d0 * 0.30 : d0 * 0.20), 0.1, 100);
    const lcMin = clamp(num(job.lcMin, lcMax * 0.4), 0.05, lcMax);
    const order = job.elementOrder === 2 ? 2 : 1;
    return [
      `// Cadora Forming Studio — Gmsh 3D Tetrahedral Mesh Script`,
      `SetFactory("OpenCASCADE");`,
      `Merge "${stepFile}";`,
      `Mesh.CharacteristicLengthMin = ${fmt(lcMin, 4)};`,
      `Mesh.CharacteristicLengthMax = ${fmt(lcMax, 4)};`,
      `Mesh.ElementOrder = ${order};`,
      `Mesh.Optimize = 1;`,
      `Mesh.OptimizeNetgen = 1;`,
      `Mesh.SaveGroupsOfNodes = 1;`,
      `Mesh.SaveGroupsOfElements = 1;`,
      `Mesh 3;`,
      `Save "${outInp}";`,
    ].join('\n') + '\n';
  }

  /* Full 3D nonlinear contact CalculiX deck template referencing Gmsh-generated mesh3d.inp */
  function build3DDeck(job = {}) {
    const matKey = ELASTIC_PROPS[job.matKey] ? job.matKey : 'C1018';
    const mat = getMat(matKey);
    const tempC = clamp(num(job.tempC, 20), -40, 1200);
    const friction = clamp(num(job.friction, 0.10), 0, 0.5);
    const strokeMm = clamp(num(job.strokeMm, 10), 0.1, 500);
    const ptab = plasticTable(matKey, tempC, 30);
    const lines = [
      `** Cadora Forming Studio — Tier 2 Full 3D Nonlinear Contact Deck`,
      `*HEADING`,
      `Cadora 3D Forming Contact (${matKey})`,
      `*INCLUDE, INPUT=${String(job.meshFile || 'mesh3d.inp').replace(/[\r\n]/g, '')}`,
      `*MATERIAL, NAME=${matKey}`,
      `*DENSITY`,
      `${mat.density.toExponential(4)}`,
      `*ELASTIC`,
      `${fmt(mat.E, 1)}, ${fmt(mat.nu, 3)}`,
      `*PLASTIC`,
    ];
    for (const row of ptab) lines.push(`${fmt(row.stress, 2)}, ${fmt(row.pstrain, 5)}`);
    lines.push(
      `*MATERIAL, NAME=TOOL_STEEL_H13`,
      `*ELASTIC`,
      `210000, 0.30`,
      `*SURFACE INTERACTION, NAME=FRIC_DIE`,
      `*SURFACE BEHAVIOR, PRESSURE-OVERCLOSURE=LINEAR`,
      `1e6`,
      `*FRICTION`,
      `${fmt(friction, 3)}, 5000`,
      `*CONTACT PAIR, INTERACTION=FRIC_DIE, TYPE=SURFACE TO SURFACE`,
      `SBILLET_TOP, SPUNCH_FACE`,
      `*CONTACT PAIR, INTERACTION=FRIC_DIE, TYPE=SURFACE TO SURFACE`,
      `SBILLET_OUT, SDIE_CAVITY`,
      `*SOLID SECTION, ELSET=EBILLET, MATERIAL=${matKey}`,
      `*SOLID SECTION, ELSET=EDIE, MATERIAL=TOOL_STEEL_H13`,
      `*BOUNDARY`,
      `NDIE_BASE, 1, 3, 0.0`,
      `*STEP, NLGEOM, INC=300`,
      `*STATIC`,
      `0.02, 1.0, 1e-6, 0.05`,
      `*BOUNDARY`,
      `NPUNCH_TOP, 3, 3, -${fmt(strokeMm, 4)}`,
      `*NODE FILE, FREQUENCY=5`,
      `U, RF`,
      `*EL FILE, FREQUENCY=5`,
      `S, PEEQ`,
      `*CONTACT FILE, FREQUENCY=5`,
      `CSTR, CDISP`,
      `*NODE PRINT, NSET=NPUNCH_TOP, TOTALS=ONLY, FREQUENCY=1`,
      `RF`,
      `*END STEP`,
    );
    return lines.join('\n') + '\n';
  }

  /* Parse CalculiX .dat TOTALS=ONLY reaction force blocks into [{ time, forceKN }].
   * scale: AXISYM_FORCE_SCALE for an axisymmetric model, 1 for a 3D model */
  function parseDatForces(datText, scale = 1) {
    const out = [];
    const lines = String(datText || '').split(/\r?\n/);
    let curTime = null;
    let expectTotal = false;
    for (const raw of lines) {
      const mTime = raw.match(/total\s+force.*time\s+([0-9eE.+\-]+)/i);
      if (mTime) { curTime = parseFloat(mTime[1]); expectTotal = true; continue; }
      if (expectTotal && raw.trim()) {
        const nums = raw.trim().match(/[+-]?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g);
        if (nums && nums.length >= 2) {
          const fy = Math.abs(parseFloat(nums[1])) * scale;
          if (Number.isFinite(fy)) {
            out.push({ time: curTime == null ? out.length + 1 : curTime, forceN: fy, forceKN: fy / 1000 });
          }
          expectTotal = false;
        }
      }
    }
    return out;
  }

  /* Lightweight von Mises helper for 6-component Cauchy stress [sxx, syy, szz, sxy, syz, szx] */
  function vonMises(s) {
    const [sx = 0, sy = 0, sz = 0, sxy = 0, syz = 0, szx = 0] = s || [];
    const v = 0.5 * ((sx - sy) ** 2 + (sy - sz) ** 2 + (sz - sx) ** 2 + 6 * (sxy ** 2 + syz ** 2 + szx ** 2));
    return Math.sqrt(Math.max(0, v));
  }

  /* Quick sanity check on self-test deck (verifies ccx produces positive stress & displacement) */
  function buildSelfTestDeck() {
    return buildAxisymDeck({ d0: 10, l0: 15, matKey: 'C1018', reduction: 0.15, friction: 0.0, meshDensity: 'coarse', nr: 3, nz: 4 });
  }

  /* Force the self-test must give: without friction the billet stays a cylinder, so it is known exactly */
  function selfTestForceKN() {
    const m = getMat('C1018');
    return (Math.max(m.yieldMPa, m.K * Math.pow(Math.log(1 / 0.85), m.n)) * (Math.PI * 25 / 0.85)) / 1000;
  }

  /* Automatic Gmsh .geo with OpenCASCADE bounding-box physical surface tagging */
  function buildGmshTaggedGeo(job = {}) {
    const base = buildGmshGeo(job).replace(/Mesh 3;\s*Save[^\n]*\n?/, '');
    const d0 = clamp(num(job.d0, 10), 0.5, 500);
    const l0 = clamp(num(job.l0, 20), 0.5, 1500);
    const r = d0 * 0.5;
    const tol = Math.max(0.2, d0 * 0.04);
    const outInp = String(job.outInp || 'mesh3d.inp').replace(/["\\]/g, '_');
    return [
      base.trimEnd(),
      `// Auto-tagged bounding-box surfaces for CalculiX contact pairs`,
      `s_bot[] = Surface In BoundingBox { ${fmt(-r - tol, 3)}, ${fmt(-r - tol, 3)}, ${fmt(-tol, 3)}, ${fmt(r + tol, 3)}, ${fmt(r + tol, 3)}, ${fmt(tol, 3)} };`,
      `s_top[] = Surface In BoundingBox { ${fmt(-r - tol, 3)}, ${fmt(-r - tol, 3)}, ${fmt(l0 - tol, 3)}, ${fmt(r + tol, 3)}, ${fmt(r + tol, 3)}, ${fmt(l0 + tol, 3)} };`,
      `Physical Surface("SDIE_BASE") = { s_bot[] };`,
      `Physical Surface("SBILLET_TOP") = { s_top[] };`,
      `Physical Volume("EBILLET") = { 1 };`,
      `Mesh 3;`,
      `Save "${outInp}";`,
    ].join('\n') + '\n';
  }

  /* 2D Axisymmetric Shrink-Fit Die Prestress CalculiX deck (carbide insert + steel ring) */
  function buildShrinkFitDeck(params = {}) {
    const ri = clamp(num(params.rInner, 6), 0.5, 200);
    const rc = clamp(num(params.rInterface, 16), ri + 1, 300);
    const ro = clamp(num(params.rOuter, 34), rc + 1, 500);
    const h = clamp(num(params.height, 40), 2, 400);
    const delta = clamp(num(params.interferenceMm, 0.06), 0.005, 1.0);
    const nr = 16, nz = 4;
    const lines = [
      `** Cadora Forming Studio — Shrink-Fit Die Prestress Deck (Lamé validation)`,
      `*HEADING`,
      `Shrink-Fit Carbide Insert + H13 Ring (interference=${fmt(delta, 4)} mm)`,
      `*NODE, NSET=NALL`,
    ];
    let nid = 1;
    const insertIds = [], ringIds = [];
    for (let iz = 0; iz <= nz; iz++) {
      const z = (h * iz) / nz;
      for (let ir = 0; ir <= nr; ir++) {
        lines.push(`${nid}, ${fmt(ri + ((rc - ri) * ir) / nr, 5)}, ${fmt(z, 5)}, 0`);
        insertIds.push(nid++);
      }
    }
    for (let iz = 0; iz <= nz; iz++) {
      const z = (h * iz) / nz;
      for (let ir = 0; ir <= nr; ir++) {
        /* Overlap by interference delta at inner wall of ring */
        const rStart = rc - delta;
        lines.push(`${nid}, ${fmt(rStart + ((ro - rStart) * ir) / nr, 5)}, ${fmt(z, 5)}, 0`);
        ringIds.push(nid++);
      }
    }
    lines.push(`*ELEMENT, TYPE=CAX4, ELSET=EINSERT`);
    let eid = 1;
    for (let iz = 0; iz < nz; iz++) for (let ir = 0; ir < nr; ir++) {
      const a = insertIds[iz * (nr + 1) + ir], b = insertIds[iz * (nr + 1) + ir + 1];
      const c = insertIds[(iz + 1) * (nr + 1) + ir + 1], d = insertIds[(iz + 1) * (nr + 1) + ir];
      lines.push(`${eid++}, ${a}, ${b}, ${c}, ${d}`);
    }
    lines.push(`*ELEMENT, TYPE=CAX4, ELSET=ERING`);
    for (let iz = 0; iz < nz; iz++) for (let ir = 0; ir < nr; ir++) {
      const a = ringIds[iz * (nr + 1) + ir], b = ringIds[iz * (nr + 1) + ir + 1];
      const c = ringIds[(iz + 1) * (nr + 1) + ir + 1], d = ringIds[(iz + 1) * (nr + 1) + ir];
      lines.push(`${eid++}, ${a}, ${b}, ${c}, ${d}`);
    }
    lines.push(
      `*MATERIAL, NAME=WCCo`, `*ELASTIC`, `540000, 0.22`,
      `*MATERIAL, NAME=H13`, `*ELASTIC`, `210000, 0.30`,
      `*SOLID SECTION, ELSET=EINSERT, MATERIAL=WCCo`,
      `*SOLID SECTION, ELSET=ERING, MATERIAL=H13`,
      `*SURFACE, NAME=S_INS_OUT, TYPE=ELEMENT`, `EINSERT, S2`,
      `*SURFACE, NAME=S_RING_IN, TYPE=ELEMENT`, `ERING, S4`,
      `*SURFACE INTERACTION, NAME=SHRINK`, `*SURFACE BEHAVIOR, PRESSURE-OVERCLOSURE=LINEAR`, `1e6`,
      `*CONTACT PAIR, INTERACTION=SHRINK, TYPE=SURFACE TO SURFACE`, `S_RING_IN, S_INS_OUT`,
      `*BOUNDARY`, `${insertIds[0]}, 2, 2, 0.0`, `${ringIds[0]}, 2, 2, 0.0`,
      `*STEP, NLGEOM`, `*STATIC`, `0.25, 1.0, 1e-4, 0.5`,
      `*NODE FILE`, `U`, `*EL FILE`, `S`, `*END STEP`,
    );
    return lines.join('\n') + '\n';
  }

  /* Validation benchmark deck generator ('upset' | 'ring' | 'lame' | 'shrink') */
  function buildBenchmarkDeck(kind = 'upset') {
    if (kind === 'ring') {
      return { name: 'Ring Compression (OD:ID:H = 6:3:2, mu=0.10)', target: 'Bore grows with low friction and shrinks with high friction', inp: buildAxisymDeck({ d0: 18, dInner: 9, l0: 6, matKey: 'Al6061', reduction: 0.35, friction: 0.10, meshDensity: 'medium' }) };
    }
    if (kind === 'shrink') {
      return { name: 'Shrink-Fit Die Prestress (WC-Co + H13)', target: 'Compare bore hoop stress with Lamé analytical solution (<3%)', inp: buildShrinkFitDeck({ rInner: 6, rInterface: 16, rOuter: 34, height: 40, interferenceMm: 0.06 }) };
    }
    if (kind === 'lame') {
      return { name: 'Thick-Wall Cylinder (Lamé Benchmark)', target: 'Elastic hoop stress within <3% of Lamé formula', inp: buildShrinkFitDeck({ rInner: 10, rInterface: 20, rOuter: 30, height: 20, interferenceMm: 0.03 }) };
    }
    return { name: 'Cylinder Upsetting (C1018, 30% red, mu=0.10)', target: 'Peak load within <10% of Hollomon + friction analytical', inp: buildAxisymDeck({ d0: 10, l0: 15, matKey: 'C1018', reduction: 0.30, friction: 0.10, meshDensity: 'medium' }) };
  }

  /* Coupled Thermomechanical CalculiX deck (*COUPLED TEMPERATURE-DISPLACEMENT) */
  function buildCoupledThermoDeck(params = {}) {
    const matKey = ELASTIC_PROPS[params.matKey] ? params.matKey : 'C1018';
    const mat = getMat(matKey);
    const tempInit = clamp(num(params.tempC, 20), -40, 1200);
    const mesh = axisymMesh(params);
    const reduction = clamp(num(params.reduction, 0.35), 0.05, 0.65);
    const stroke = -(mesh.l0 * reduction);
    const kTherm = clamp(num(params.kTherm, 50), 1, 500);
    const cpJ = clamp(num(params.cpJkgK, 486), 50, 2000);
    const lines = [
      `** Cadora Forming Studio — Coupled Thermomechanical Deck (CAX4T)`,
      `*HEADING`,
      `Coupled Thermo-Mechanical Upsetting (${matKey}, T0=${fmt(tempInit, 1)} C)`,
      `*NODE, NSET=NALL`,
    ];
    for (const nd of mesh.nodes) lines.push(`${nd.id}, ${fmt(nd.r, 6)}, ${fmt(nd.z, 6)}, 0`);
    lines.push(`*ELEMENT, TYPE=CAX4T, ELSET=EBILLET`);
    for (const el of mesh.elements) lines.push(`${el.id}, ${el.n[0]}, ${el.n[1]}, ${el.n[2]}, ${el.n[3]}`);
    lines.push(`*NSET, NSET=NAXIS`, formatIdList(mesh.axisNodes));
    lines.push(`*NSET, NSET=NBOT`, formatIdList(mesh.bottomNodes));
    lines.push(`*NSET, NSET=NTOP`, formatIdList(mesh.topNodes));
    lines.push(
      `*MATERIAL, NAME=${matKey}`,
      `*DENSITY`, `${mat.density.toExponential(4)}`,
      `*CONDUCTIVITY`, `${fmt(kTherm, 2)}`,
      `*SPECIFIC HEAT`, `${fmt(cpJ * 1e6, 1)}`,
      `*EXPANSION`, `${mat.alpha.toExponential(3)}`,
      `*ELASTIC`, `${fmt(mat.E, 1)}, ${fmt(mat.nu, 3)}`,
      `*PLASTIC`,
    );
    for (const row of plasticTable(matKey, tempInit, 12)) {
      lines.push(`${fmt(row.stress, 2)}, ${fmt(row.pstrain, 5)}, ${fmt(tempInit, 1)}`);
    }
    for (const row of plasticTable(matKey, tempInit + 250, 12)) {
      lines.push(`${fmt(row.stress, 2)}, ${fmt(row.pstrain, 5)}, ${fmt(tempInit + 250, 1)}`);
    }
    lines.push(
      `*INELASTIC HEAT FRACTION`, `0.90`,
      `*SOLID SECTION, ELSET=EBILLET, MATERIAL=${matKey}`,
      `*INITIAL CONDITIONS, TYPE=TEMPERATURE`, `NALL, ${fmt(tempInit, 1)}`,
      `*BOUNDARY`, `NAXIS, 1, 1, 0.0`, `NBOT, 1, 2, 0.0`,
      `*STEP, NLGEOM, INC=200`,
      `*COUPLED TEMPERATURE-DISPLACEMENT`, `0.05, 1.0, 1e-5, 0.1`,
      `*BOUNDARY`, `NTOP, 2, 2, ${fmt(stroke, 5)}`,
      `*NODE FILE`, `U, NT`, `*EL FILE`, `S, PEEQ, HFL`, `*END STEP`,
    );
    return lines.join('\n') + '\n';
  }

  /* Two-step Forming + Unloading Springback CalculiX deck */
  function buildSpringbackDeck(params = {}) {
    const base = buildAxisymDeck(params).replace(/\*END STEP\s*$/, '');
    return [
      base.trimEnd(),
      `*END STEP`,
      `** Step 2: Elastic unloading for springback measurement`,
      `*STEP, NLGEOM, INC=80`,
      `*STATIC`,
      `0.2, 1.0, 1e-5, 0.5`,
      `*BOUNDARY, OP=NEW`,
      `NAXIS, 1, 1, 0.0`,
      `NBOT, 1, 2, 0.0`,
      `*NODE FILE`, `U`, `*EL FILE`, `S, PEEQ`,
      `*END STEP`,
    ].join('\n') + '\n';
  }

  /* Multi-body Gmsh .geo script assigning physical volumes for mapped tooling roles */
  function buildMultiBodyGeo(roles = [], opts = {}) {
    const base = buildGmshTaggedGeo(opts).replace(/Physical Volume\("EBILLET"\)[\s\S]*$/, '');
    const list = Array.isArray(roles) && roles.length ? roles : [{ role: 'Workpiece / Billet' }];
    const volLines = list.map((r, i) => {
      const tag = String(r.role || 'PART').toUpperCase().replace(/[^A-Z0-9]+/g, '_');
      return `Physical Volume("${tag}_${i + 1}") = { ${i + 1} };`;
    });
    const outInp = String(opts.outInp || 'mesh3d.inp').replace(/["\\]/g, '_');
    return [
      base.trimEnd(),
      ...volLines,
      `Mesh 3;`,
      `Save "${outInp}";`,
    ].join('\n') + '\n';
  }

  return {
    ELASTIC_PROPS, AXISYM_FORCE_SCALE, MAX_AXISYM_REDUCTION, selfTestForceKN, getMat, plasticTable, axisymMesh,
    buildAxisymDeck, buildGmshGeo, buildGmshTaggedGeo, buildMultiBodyGeo, build3DDeck,
    buildShrinkFitDeck, buildCoupledThermoDeck, buildSpringbackDeck,
    buildBenchmarkDeck, buildSelfTestDeck,
    parseDatForces, vonMises,
  };
})();

if (typeof module !== 'undefined') module.exports = FeaDeck;
if (typeof window !== 'undefined') window.FeaDeck = FeaDeck;
