// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* A head with open flash, pressed to the end: the flash is what finds no room in the cavity. Invented sizes. Run with: node webcad/tests/forge-flash.test.js */
'use strict';
const path = require('path'), at = (f) => require(path.join(__dirname, '..', 'js', f)), P = at('part-to-forge.js'), T = at('forge-tools.js');
(async () => {
  let fails = 0; const ok = (name, cond, detail = '') => { console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${cond ? '' : `  (${detail})`}`); if (!cond) fails++; }, R = 11;
  const job = T.headJob(P.optimizeForging({ matKey: 'C1018', headShape: 'round', headD: 2 * R, headH: 7.6, shankD: 12.4, shankL: 18, processMode: 'open_flash', tempC: 20 })), b = job.blows.find((q) => q.kind === 'finish'); job.blows = [b].concat(job.blows.filter((q) => q.kind === 'cone')).reverse();      // the shank is not looked at here
  const s = await T.simulate(job, 'coarse'), left = job.volume - Math.PI * R * R * (b.depth + b.gap);
  ok('flash: pressed to the end', s.done, String(s.runs.at(-1).reached)); ok('flash: volume agrees with metal less cavity', s.flashVolMm3 > 0 && Math.abs(s.flashVolMm3 / left - 1) < 0.08, `${s.flashVolMm3} and ${left}`); ok('flash: no metal lost', Math.abs(s.lost) < 0.005, String(s.lost));
  console.log(fails ? `${fails} FAILED` : 'forge-flash: all passed'); process.exit(fails ? 1 : 0);
})();
