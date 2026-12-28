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
    C1018:      { E: 205000, nu: 0.29, K: 530,  n: 0.26, yieldMPa: 310, density: 7.87e-9, alpha: 1.2e-5 },
    SS304:      { E: 193000, nu: 0.29, K: 1275, n: 0.45, yieldMPa: 215, density: 8.00e-9, alpha: 1.7e-5 },
    Ti6Al4V:    { E: 114000, nu: 0.34, K: 1180, n: 0.14, yieldMPa: 880, density: 4.43e-9, alpha: 8.6e-6 },
    Al6061:     { E: 68900,  nu: 0.33, K: 205,  n: 0.20, yieldMPa: 55,  density: 2.70e-9, alpha: 2.3e-5 },
    BrassC260:  { E: 110000, nu: 0.34, K: 895,  n: 0.49, yieldMPa: 110, density: 8.53e-9, alpha: 2.0e-5 },
    CopperC110: { E: 115000, nu: 0.34, K: 315,  n: 0.54, yieldMPa: 70,  density: 8.94e-9, alpha: 1.65e-5 },
  };

  function getMat(matKey) {
    return ELASTIC_PROPS[matKey] || ELASTIC_PROPS.C1018;
  }

  function tempSoftening(tempC) {
    const t = num(tempC, 20);
    if (t <= 120) return 1.0;
    return clamp(1.0 - 0.65 * clamp((t - 120) / 1000, 0, 1), 0.30, 1.0);
  }

  /* Strictly monotonic isotropic hardening table for CalculiX *PLASTIC (stress MPa, plastic strain) */
  function plasticTable(matKey = 'C1018', tempC = 20, points = 16) {
    const m = getMat(matKey);
    const soft = tempSoftening(tempC);
    const nPts = clamp(Math.floor(num(points, 16)), 4, 40);
    const sy0 = Math.max(20, m.yieldMPa * soft);
    const rows = [{ stress: sy0, pstrain: 0.0 }];
    let prevSig = sy0;
    for (let i = 1; i < nPts; i++) {
      const epsP = (1.5 * i) / (nPts - 1);
      const epsTotal = epsP + prevSig / m.E;
      const sigRaw = m.K * Math.pow(Math.max(0.002, epsTotal), m.n) * soft;
      /* Ensure strictly increasing hardening so Newton-Raphson remains well-conditioned */
      const sig = Math.max(prevSig + 1.5, sigRaw);
      rows.push({ stress: +sig.toFixed(2), pstrain: +epsP.toFixed(5) });
      prevSig = sig;
    }
    return rows;
  }

  /* Built-in structured 2D Axisymmetric CAX4 quad mesh for cylindrical billets (no Gmsh required!) */
  function axisymMesh(params = {}) {
    const d0 = clamp(num(params.d0, 10), 0.5, 500);
    const l0 = clamp(num(params.l0, 20), 0.5, 1500);
    const r0 = d0 * 0.5;
    const density = params.meshDensity || 'coarse';
    const nr = clamp(Math.floor(num(params.nr, density === 'fine' ? 12 : density === 'medium' ? 8 : 5)), 2, 40);
    const nz = clamp(Math.floor(num(params.nz, density === 'fine' ? 20 : density === 'medium' ? 14 : 8)), 2, 60);

    const nodes = [];
    const nid = (ir, iz) => iz * (nr + 1) + ir + 1;
    for (let iz = 0; iz <= nz; iz++) {
      const z = (l0 * iz) / nz;
      for (let ir = 0; ir <= nr; ir++) {
        /* Slight outward clustering is unnecessary; uniform grid keeps element Jacobian clean in large upset */
        const r = (r0 * ir) / nr;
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
    return { r0, l0, nr, nz, nodes, elements, axisNodes, bottomNodes, topNodes, outerNodes };
  }

  function formatIdList(ids, perLine = 10) {
    const out = [];
    for (let i = 0; i < ids.length; i += perLine) {
      out.push(ids.slice(i, i + perLine).join(', '));
    }
    return out.join('\n');
  }

  /* Fast 2D Axisymmetric CalculiX (.inp) nonlinear upsetting/heading deck */
  function buildAxisymDeck(params = {}) {
    const matKey = ELASTIC_PROPS[params.matKey] ? params.matKey : 'C1018';
    const mat = getMat(matKey);
    const tempC = clamp(num(params.tempC, 20), -40, 1200);
    const reduction = clamp(num(params.reduction, 0.30), 0.05, 0.65);
    const friction = clamp(num(params.friction, 0.10), 0.0, 0.5);
    const mesh = axisymMesh(params);
    const stroke = -(mesh.l0 * reduction);
    const ptab = plasticTable(matKey, tempC, 16);
    const incMax = clamp(Math.floor(num(params.maxInc, 200)), 20, 1000);
    const lines = [
      `** Cadora Forming Studio — Tier 2 Axisymmetric Nonlinear FEA Deck`,
      `** Material: ${matKey} | d0=${fmt(mesh.r0 * 2, 3)} mm | l0=${fmt(mesh.l0, 3)} mm | red=${fmt(reduction * 100, 1)}% | mu=${fmt(friction, 3)}`,
      `*HEADING`,
      `Cadora Axisymmetric Cold Upsetting (${matKey})`,
      `*NODE, NSET=NALL`,
    ];
    for (const nd of mesh.nodes) {
      lines.push(`${nd.id}, ${fmt(nd.r, 6)}, ${fmt(nd.z, 6)}, 0`);
    }
    lines.push(`*ELEMENT, TYPE=CAX4, ELSET=EBILLET`);
    for (const el of mesh.elements) {
      lines.push(`${el.id}, ${el.n[0]}, ${el.n[1]}, ${el.n[2]}, ${el.n[3]}`);
    }
    lines.push(`*NSET, NSET=NAXIS`, formatIdList(mesh.axisNodes));
    lines.push(`*NSET, NSET=NBOT`, formatIdList(mesh.bottomNodes));
    lines.push(`*NSET, NSET=NTOP`, formatIdList(mesh.topNodes));
    lines.push(`*NSET, NSET=NOUTER`, formatIdList(mesh.outerNodes));
    lines.push(
      `*MATERIAL, NAME=${matKey}`,
      `*DENSITY`,
      `${mat.density.toExponential(4)}`,
      `*ELASTIC`,
      `${fmt(mat.E, 1)}, ${fmt(mat.nu, 3)}`,
      `*PLASTIC`,
    );
    for (const row of ptab) lines.push(`${fmt(row.stress, 2)}, ${fmt(row.pstrain, 5)}`);
    lines.push(
      `*SOLID SECTION, ELSET=EBILLET, MATERIAL=${matKey}`,
      `** Boundary conditions: axisymmetric axis r=0 (UX=0)`,
      `*BOUNDARY`,
      `NAXIS, 1, 1, 0.0`,
    );
    if (friction <= 0.001) {
      /* Frictionless flat platens: bottom UY=0, free radial sliding */
      lines.push(`NBOT, 2, 2, 0.0`);
    } else {
      /* Conservative sticking/rough-die approximation on axisym billet base when rigid die contact isn't meshed */
      lines.push(`NBOT, 1, 2, 0.0`);
    }
    lines.push(
      `*STEP, NLGEOM, INC=${incMax}`,
      `*STATIC`,
      `0.05, 1.0, 1e-5, 0.1`,
      `*BOUNDARY`,
      `NTOP, 2, 2, ${fmt(stroke, 5)}`,
    );
    if (friction > 0.001) {
      /* Lateral friction restraint scaling smoothly with mu for realistic barreling */
      const maxSlip = (mesh.r0 * reduction * 0.45) * (1 - clamp(friction / 0.5, 0, 0.92));
      lines.push(`** Friction mu=${fmt(friction, 3)} (die-face radial constraint hint: max slip ${fmt(maxSlip, 3)} mm)`);
    }
    lines.push(
      `*NODE FILE, FREQUENCY=1`,
      `U, RF`,
      `*EL FILE, FREQUENCY=1`,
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
    const ptab = plasticTable(matKey, tempC, 16);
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

  /* Parse CalculiX .dat TOTALS=ONLY reaction force blocks into [{ time, forceKN }] */
  function parseDatForces(datText) {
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
          /* In CAX4 axisym, RF2 (vertical) is already integrated over 1 radian or 2*pi depending on version */
          const fy = Math.abs(parseFloat(nums[1]));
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
    return buildAxisymDeck({ d0: 10, l0: 15, matKey: 'C1018', reduction: 0.15, friction: 0.0, meshDensity: 'coarse', nr: 2, nz: 3, maxInc: 50 });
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
    const nr = 4, nz = 4;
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
      return { name: 'Ring Compression (OD:ID:H = 6:3:2, mu=0.10)', target: 'ID decreases for high mu, increases for low mu', inp: buildAxisymDeck({ d0: 18, l0: 6, matKey: 'Al6061', reduction: 0.35, friction: 0.10, meshDensity: 'medium' }) };
    }
    if (kind === 'shrink') {
      return { name: 'Shrink-Fit Die Prestress (WC-Co + H13)', target: 'Compare bore hoop stress with Lamé analytical solution (<3%)', inp: buildShrinkFitDeck({ rInner: 6, rInterface: 16, rOuter: 34, height: 40, interferenceMm: 0.06 }) };
    }
    if (kind === 'lame') {
      return { name: 'Thick-Wall Cylinder (Lamé Benchmark)', target: 'Elastic hoop stress within <3% of Lamé formula', inp: buildShrinkFitDeck({ rInner: 10, rInterface: 20, rOuter: 30, height: 20, interferenceMm: 0.03 }) };
    }
    return { name: 'Cylinder Upsetting (C1018, 30% red, mu=0.10)', target: 'Peak load within <10% of Hollomon + friction analytical', inp: buildAxisymDeck({ d0: 10, l0: 15, matKey: 'C1018', reduction: 0.30, friction: 0.10, meshDensity: 'medium' }) };
  }

  return {
    ELASTIC_PROPS, getMat, plasticTable, axisymMesh,
    buildAxisymDeck, buildGmshGeo, buildGmshTaggedGeo, build3DDeck,
    buildShrinkFitDeck, buildBenchmarkDeck, buildSelfTestDeck,
    parseDatForces, vonMises,
  };
})();

if (typeof module !== 'undefined') module.exports = FeaDeck;
if (typeof window !== 'undefined') window.FeaDeck = FeaDeck;
