// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Whole parts from the plan to the closed tools with Cadora's own solver: every kind of part that the page offers has to arrive, keep its metal and
 * stay inside the tools. The sizes are invented. Run with: node webcad/tests/forge-parts.test.js */
'use strict';
const path = require('path'), at = (f) => require(path.join(__dirname, '..', 'js', f)), P = at('part-to-forge.js'), T = at('forge-tools.js');
let fails = 0; const ok = (name, cond, detail = '') => { console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${cond ? '' : `  (${detail})`}`); if (!cond) fails++; };
const PARTS = {
  'plain hexagon head': { matKey: 'C1018', headShape: 'hex', headD: 14.5, headH: 7, shankD: 9.2, shankL: 24 },
  '12-point head': { matKey: 'C1018', headShape: 'bihex', headD: 14.5, headH: 8, shankD: 9.2, shankL: 24 },
  'hexagon nut': { matKey: 'C1010', partKind: 'nut', headShape: 'hex', headD: 15.5, headH: 7.6, boreD: 7.6, shankL: 0 },
  sleeve: { matKey: 'C1010', partKind: 'sleeve', headShape: 'round', headD: 15, headH: 13, boreD: 8, shankL: 0 },
  washer: { matKey: 'C1010', partKind: 'washer', headShape: 'round', headD: 21, headH: 2.4, boreD: 10.4, shankL: 0 },
  'long pin': { matKey: 'C1018', partKind: 'pin', headShape: 'round', headD: 9.4, headH: 24, shankL: 0 },
  'thin pin': { matKey: 'C1018', partKind: 'pin', headShape: 'round', headD: 5.6, headH: 14, shankL: 0 },
};
(async () => {
  for (const [name, part] of Object.entries(PARTS)) {
    const r = P.optimizeForging(part), job = T.headJob(r); if (job.why) { ok(`${name}: a calculation can start`, false, job.why); continue; }
    const s = await T.simulate(job, 'coarse'), last = s.runs[s.runs.length - 1], wide = 2 * Math.max(...last.body.planes.flatMap((pl) => pl.p.map((q) => q[0]))), die = part.headD * (part.headShape === 'round' ? 1 : 2 / Math.sqrt(3));
    ok(`${name}: pressed to the end`, s.done && s.runs.every((q) => q.reached > 0.999), `${last.name} ${(100 * last.reached).toFixed(0)}%`);
    ok(`${name}: no metal lost`, Math.abs(s.lost || 0) < 0.005, `lost ${s.lost}`);
    ok(`${name}: the metal stays in the tools`, wide < die * 1.012, `Ø${wide.toFixed(2)} of ${die.toFixed(2)}`);
    if (part.boreD) { const inner = Math.min(...last.body.planes.flatMap((pl) => pl.p.map((q) => q[0]))); ok(`${name}: the bore stays on the mandrel`, inner > part.boreD / 2 - 0.05, `R${inner.toFixed(3)}`); }
    if (part.partKind === 'pin') ok(`${name}: the wire is not thicker than the pin`, r.best.dWire <= part.headD && r.best.dWire > 0.75 * part.headD, `Ø${r.best.dWire}`);
  }
  const sizes = [6, 8, 10, 12, 16].map((d) => ({ matKey: 'C1018', headShape: 'hex', headD: 1.55 * d, headH: 0.65 * d, shankD: 0.9 * d, shankL: 2.5 * d })), starts = sizes.map((p) => T.headJob(P.optimizeForging(p)).why || '');
  ok('hexagon heads without a flange start in all sizes', starts.every((q) => !q), starts.join(' | '));
  console.log(fails ? `${fails} FAILED` : 'forge-parts: all passed'); process.exit(fails ? 1 : 0);
})();
