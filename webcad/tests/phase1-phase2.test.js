// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Phase 1 & Phase 2 metal-forming verification:
 *   - Augmented-Lagrangian contact convergence & stiffness independence
 *   - Coupled thermal + strain-rate softening, adiabatic heat & cooling
 *   - Cockcroft-Latham / Oyane ductile damage & tensile equatorial hoop vs core compression
 *   - True Lagrangian grain-flow fibers & Vickers hardness HV
 *   - Expanded cold-heading alloys & AutoStage text matching
 *   - 12-point (bihex) heads, hollow mandrel sleeves/nuts, plain pins, recess punch FEA
 *   - Heading die stress, recess pin stress & 360-degree Shanley buckling check
 * Run with: node webcad/tests/phase1-phase2.test.js */
'use strict';

const assert = require('assert');
const path = require('path');
const js = (f) => require(path.join(__dirname, '..', 'js', f));

const FM = js('fea-materials.js');
const Flow = js('flow-solver.js');
const H = js('fea-head.js');
const PTF = js('part-to-forge.js');
const FT = js('forge-tools.js');
const FA = js('forge-after.js');
const AS = js('auto-stage.js');
const SS = js('stage-sheet.js');

let n = 0;
function ok(name, cond, more = '') {
  n++;
  assert.ok(cond, `${name}${more ? `: ${more}` : ''}`);
}

(async () => {
  /* 1. Expanded fastener alloy library & rate-temp + HV helpers */
  for (const k of ['10B33', 'AISI4037', 'SS302HQ', 'SS316Cu', 'Monel400', 'Al2024O', 'Al5056O']) {
    const r = FM.flowRow(k);
    ok(`material ${k} present with full properties`, r && r.K > 100 && r.Ccrit > 0 && r.hv > 20 && r.Tm > 500);
  }
  const rtCold = FM.rateTempFactor(FM.flowRow('C1018'), 0.5, 20);
  const rtFast = FM.rateTempFactor(FM.flowRow('C1018'), 120, 20);
  const rtWarm = FM.rateTempFactor(FM.flowRow('C1018'), 50, 680);
  ok('quasistatic room temperature rateTempFactor === 1', rtCold.factor === 1);
  ok('high strain-rate raises flow factor', rtFast.rate > 1.05 && rtFast.factor > 1.05);
  ok('warm temperature softens flow factor significantly', rtWarm.thermal < 0.7 && rtWarm.factor < 0.8);
  const hvAnnealed = FM.hardnessHV(FM.flowRow('C1018'), 0.01, 20);
  const hvColdWorked = FM.hardnessHV(FM.flowRow('C1018'), 1.6, 20);
  const hvRecryst = FM.hardnessHV(FM.flowRow('C1018'), 1.6, 850);
  ok('work hardening increases HV while hot recovery reduces it', hvColdWorked > hvAnnealed + 60 && hvRecryst < hvColdWorked);
  for (const [txt, key] of [
    ['MATL: MONEL 400', 'Monel400'], ['MATERIAL SS 302HQ', 'SS302HQ'], ['SS 316CU', 'SS316Cu'],
    ['10B33 WIRE', '10B33'], ['AISI 4037', 'AISI4037'], ['2024-O RIVET', 'Al2024O'], ['5056-O WIRE', 'Al5056O'],
  ]) ok(`AutoStage recognizes ${txt}`, AS.materialIn([txt]) === key, AS.materialIn([txt]));

  /* 2. Augmented-Lagrangian contact convergence & stiffness insensitivity */
  {
    const mat = FM.flowRow('C1018');
    const b1 = H.blank(10, 8, 6, 8, 2);
    const pocket = () => [[20, 0], [5.8, 0], [5.8, 4], [0, 4]];
    const runAL = (stiff) => Flow.step(b1, pocket, 4, 0.5, { mat, friction: 0.1, outer: 20, stiff });
    const softK = runAL(5e4), stiffK = runAL(5e5);
    ok('AL pocket upsetting converges for 10x stiffness span', softK.time === 1 && stiffK.time === 1, `${softK.why} / ${stiffK.why}`);
    const fSoft = 12 * softK.force[0][1], fStiff = 12 * stiffK.force[0][1];
    ok('10x penalty stiffness change causes < 3% force scatter with AL', Math.abs(fSoft / fStiff - 1) < 0.03, `${fSoft.toFixed(1)} vs ${fStiff.toFixed(1)} kN`);
  }

  /* 3. Coupled thermal + strain-rate softening, adiabatic heat & Cockcroft-Latham/Oyane damage */
  {
    const mat = FM.flowRow('SS304');
    const coldBody = H.blank(12, 16, 6, 10, 2, 0, { tempC: 20 });
    const warmBody = H.blank(12, 16, 6, 10, 2, 0, { tempC: 700 });
    const flat = () => [[20, 0], [0, 0]];
    const cold = Flow.step(coldBody, flat, 16, 1.5, { mat, friction: 0.25, outer: 20, tempC: 20, edot: 40, coupled: true });
    const warm = Flow.step(warmBody, flat, 16, 1.5, { mat, friction: 0.25, outer: 20, tempC: 700, edot: 40, coupled: true });
    ok('coupled cold vs warm upsetting both converge', cold.time === 1 && warm.time === 1, `${cold.why} / ${warm.why}`);
    ok('warm SS304 force drops sharply due to thermal softening', warm.force[0][1] < 0.72 * cold.force[0][1], `${warm.force[0][1].toFixed(2)} vs ${cold.force[0][1].toFixed(2)}`);
    ok('adiabatic plastic work raises peak billet temperature above 20C', cold.summary.maxTemp > 35, `maxTemp=${cold.summary.maxTemp}`);
    /* one blow of 9 %: the skin only begins to bulge. Before v1.2.197 a transposed matrix made the mean stress, and with it these values, too high */
    ok('high-friction bulging begins to produce Cockcroft-Latham damage & hoop tension', cold.summary.maxCL > 0.001 && cold.summary.maxS1 > 10, JSON.stringify(cold.summary));
    { let b = coldBody, h = 16, cl = 0, oy = 0; for (let k = 0; k < 5; k++) { const q = Flow.step(b, flat, h, 0.09 * h, { mat, friction: 0.25, outer: 20, tempC: 20, edot: 40, coupled: true }); cl = q.summary.maxCL + cl; oy += q.summary.maxOy; b = H.moved(b, { id: H.numbers(b) }, q.nodes, q); h *= 0.91; } ok('damage goes on growing while the barrel grows', cl > 0.02 && oy > 0.005, `${cl} ${oy}`); }
    /* Fiber advection */
    const next = H.moved(coldBody, { id: H.numbers(coldBody) }, cold.nodes, cold);
    ok('Lagrangian grain-flow fibers advect outward with metal flow', next.fibers.length === 5 && next.fibers[4][8][0] > coldBody.fibers[4][8][0] + 0.05);
  }

  /* 4. 12-Point (bihex) head geometry & volume */
  {
    const r0 = H.bihexR(16, 0.2, 0), rMid = H.bihexR(16, 0.2, H.SECTOR / 2), rEnd = H.bihexR(16, 0.2, H.SECTOR);
    ok('bihexR has 12-point vertex peak at 0 and SECTOR and flute trough at 15 deg', r0 > rMid && Math.abs(r0 - rEnd) < 1e-9);
    const v12 = PTF.partVolumes({ partKind: 'pin', headShape: 'bihex', headD: 16, headH: 10, shankL: 0 });
    const vHex = PTF.partVolumes({ partKind: 'pin', headShape: 'hex', headD: 16, headH: 10, shankL: 0 });
    ok('12-point area exceeds regular hex by exact ~7.2%', Math.abs(v12.vHead / vHex.vHead - ((4 * Math.sqrt(3) - 6) / (Math.sqrt(3) / 2))) < 0.005);
  }

  /* 5. Hollow parts (nut / sleeve with mandrel), plain pin & recess punch FEA */
  {
    const hollowBody = H.blank(20, 10, 6, 8, 2, 0, { rIn: 5, tempC: 20 });
    const flat = () => [[25, 0], [0, 0]];
    const hStep = Flow.step(hollowBody, flat, 10, 1.0, { mat: FM.flowRow('C1018'), friction: 0.12, outer: 25, mandrel: 5 });
    ok('hollow sleeve upsetting with internal mandrel converges', hStep.time === 1, hStep.why);
    const rInnerFinal = [];
    for (let k = 0; k <= hollowBody.nz; k++) {
      const id = k * (hollowBody.nr + 1) + 1;
      const u = hStep.nodes.get(id);
      rInnerFinal.push(hollowBody.planes[0].p[k * (hollowBody.nr + 1)][0] + u[0]);
    }
    ok('internal mandrel prevents bore collapse below r=5 mm', Math.min(...rInnerFinal) >= 4.95, `min r=${Math.min(...rInnerFinal).toFixed(3)}`);

    const nutPlan = PTF.optimizeForging({ name: 'M10 Hex Nut', partKind: 'nut', headShape: 'hex', headD: 17, headH: 8.4, boreD: 8.6, shankL: 0, matKey: 'C1010', maxPressKN: 1200 });
    ok('nut plan computes net hollow volume & includes mandrel tool', nutPlan.volumes.vBore > 450 && FT.tools(nutPlan).some((t) => t.kind === 'mandrel'));
    ok('StageSheet draws nut sequence and tools without errors', SS.sequence(nutPlan).ents.length > 5 && SS.layout(nutPlan).ents.length > 5);

    /* Recess punch step */
    const billetForRecess = H.blank(16, 8, 8, 10, 5, 0.3, { tempC: 20 });
    const recPunch = H.recessPunch({ kind: 'hex', af: 6, depth: 3.5, outer: 12 });
    const rStep = Flow.step(billetForRecess, recPunch, 8, 0.6, { mat: FM.flowRow('C1018'), friction: 0.1, outer: 12, die: [[0, 0], [8.5, 0], [8.5, 10], [12, 10]] });
    ok('recess pin penetration FEA converges cleanly', rStep.time === 1 && rStep.force[0][1] > 0, `${rStep.why} force=${rStep.force}`);
  }

  /* 6. 360-degree Shanley tangent-modulus buckling check */
  {
    const stubby = H.blank(10, 15, 6, 8, 2), slender = H.blank(6, 26, 6, 10, 2);
    const bOk = H.bucklingCheck(stubby, { matKey: 'C1018' });
    const bRisk = H.bucklingCheck(slender, { matKey: 'C1018' });
    ok('stubby billet L/D=1.5 passes 360 buckling', bOk.status === 'PASS', JSON.stringify(bOk));
    ok('slender wire L/D=4.33 triggers buckling RISK', bRisk.status === 'RISK' && bRisk.sf < 1.2, JSON.stringify(bRisk));
  }

  /* 7. Heading die stress & recess pin stress in ForgeAfter */
  {
    const socketRes = PTF.optimizeForging({ name: 'M10 Socket', matKey: 'AISI4037', headD: 16, headH: 10, shankD: 10, shankL: 25, recess: { kind: 'hex', af: 8, depth: 5 }, recessVolMm3: (Math.sqrt(3) / 2) * 64 * 5, maxPressKN: 1800 });
    const jobS = FT.headJob(socketRes);
    ok('headJob includes extrude/finish/recess blows and heading/pin tools', jobS.blows.some((b) => b.kind === 'recess') && jobS.tools.some((t) => t.kind === 'heading') && jobS.tools.some((t) => t.kind === 'pin'));
    const pinRun = { station: jobS.blows.at(-1).station, kind: 'recess', stroke: 3, reached: 1, force: [[0.5, 40], [3, 95]], frames: [{ way: 3, body: H.blank(16, 10, 4, 4, 2), touch: [{ a: 0, p: [800, 0], f: [[0, 0, -800]], area: 1 }] }] };
    const pStress = FA.toolStress(jobS.tools.find((t) => t.kind === 'pin'), jobS.blows.at(-1), FT.outlines(jobS.blows.at(-1)), pinRun);
    ok('ForgeAfter computes recess pin compressive stress & buckling SF', pStress && pStress.compMPa > 500 && pStress.sfBuckle > 0, JSON.stringify(pStress));
  }

  console.log(`phase1-phase2: ${n} checks passed`);
})();
