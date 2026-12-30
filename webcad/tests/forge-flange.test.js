// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* A 12-point head with a flange: the metal flows round the corner between head and flange, where a new mesh could start inside the punch and where the
 * pressure in the metal was read in other places than those the balance was found in. Both gave tension that is not there, metal "cracked" and gave way,
 * and the load came out far too low. Invented sizes. Run with: node webcad/tests/forge-flange.test.js */
'use strict';
const path = require('path'), at = (f) => require(path.join(__dirname, '..', 'js', f)), P = at('part-to-forge.js'), T = at('forge-tools.js'), F = at('flow-solver.js'), H = at('fea-head.js');
let fails = 0; const ok = (name, cond, detail = '') => { console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${cond ? '' : `  (${detail})`}`); if (!cond) fails++; };
(async () => {
  const job = T.headJob(P.optimizeForging({ matKey: 'C1018', headShape: 'bihex', headD: 12.4, headH: 7.4, flangeD: 18.2, flangeH: 1.9, shankD: 9, shankL: 20 })); job.blows = job.blows.filter((b) => b.kind !== 'extrude');
  const step = F.step;
  let deep = 0, tension = 0, steps = 0;
  F.step = (body, punch, z0, dz, j, opt) => {
    /* how deep a node stands in the punch when the step begins */
    body.planes.forEach((pl, k) => { const t = (k * Math.PI) / 6 / (body.planes.length - 1); for (const p of pl.p) deep = Math.max(deep, -F.gap((x) => punch(x).map(([r, z]) => [r, z + z0]), p[0], t, p[1], true)[0]); });
    const q = step(body, punch, z0, dz, j, opt); if (!q.why) { steps++; const K = j.mat.K; for (const s of q.sigM.values()) tension = Math.max(tension, s / K); } return q;
  };
  const s = await T.simulate(job, 'coarse'), last = s.runs.at(-1); F.step = step;
  ok('12-point flange head: pressed to the end', s.done, `${last.name} ${last.reached}`); ok('no metal lost', Math.abs(s.lost) < 0.005, String(s.lost));
  ok('no node starts a step inside the punch', deep < 0.02, `${deep.toFixed(3)} mm`); ok('mean tension stays below the strength of the metal', tension < 1, `${tension.toFixed(2)} K in ${steps} steps`);
  ok('no metal is given up as cracked', last.damage.killedCount === 0 && last.damage.cl < 0.65, JSON.stringify(last.damage));
  const f = last.force.map((q) => q[1]), top = Math.max(...f); ok('the load is highest at the end of the stroke', f.at(-1) > 0.97 * top, `${f.at(-1)} of ${top}`);
  console.log(fails ? `${fails} FAILED` : 'forge-flange: all passed'); process.exit(fails ? 1 : 0);
})();
