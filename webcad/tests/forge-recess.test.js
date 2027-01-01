// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* The blow that forms a hexagon socket (js/forge-tools.js, fea-head.js, forge-after.js): no metal is lost once the die holds the head all round, small
 * elements reach the end too, and the pin is told with the load that stands on it. Invented part. Run with: node webcad/tests/forge-recess.test.js */
'use strict';
const path = require('path'), at = (f) => require(path.join(__dirname, '..', 'js', f)), PTF = at('part-to-forge.js'), FT = at('forge-tools.js'), H = at('fea-head.js');
let bad = 0; const ok = (n, v, more = '') => { console.log(`${v ? 'PASS' : 'FAIL'} ${n}${v ? '' : `  ${more}`}`); if (!v) bad++; };
(async () => {
  const part = { matKey: 'AISI4037', headShape: 'round', headD: 14, headH: 8.5, shankD: 8.8, shankL: 22, recess: { kind: 'hex', af: 6.4, depth: 4.4 }, recessVolMm3: (Math.sqrt(3) / 2) * 6.4 ** 2 * 4.4, maxPressKN: 900 }, peaks = [];
  for (const mesh of ['coarse', 'medium']) {
    const job = FT.headJob(PTF.optimizeForging(part)), s = await FT.simulate(job, mesh), r = s.runs.at(-1), v = r.frames.map((f) => H.volume(f.body) / job.volume), pin = s.after && s.after.tools.find((t) => t.kind === 'pin');
    ok(`${mesh}: the pin goes in to the end`, s.done && r.kind === 'recess' && r.reached > 0.999, JSON.stringify(s.runs.map((q) => q.reached)));
    ok(`${mesh}: no metal is lost on the way`, Math.min(...v) > 0.99 && Math.abs(H.volume(r.body) / job.volume - 1) < 0.005 && Math.abs(s.lost) < 0.005, `${Math.min(...v)} ${s.lost}`);
    ok(`${mesh}: the pin is among the tools, with its own share of the load`, pin && pin.onPinKN > 0 && pin.onPinKN <= r.peak + 1e-6, JSON.stringify(pin && [pin.onPinKN, r.peak]));
    const way = r.force.filter((q) => q[0] > 0.5 * r.stroke && q[0] < 0.85 * r.stroke).map((q) => q[1]); peaks.push(way.reduce((m, q) => m + q, 0) / way.length);
  }
  const press = (1000 * peaks[1]) / ((Math.sqrt(3) / 2) * 6.4 ** 2), K = H.metal('AISI4037').K; ok('pressure on the pin: between two and six times the strength of the steel', press > 2 * K && press < 6 * K, String(press));
  ok('both sizes of elements agree within a tenth', Math.abs(peaks[0] / peaks[1] - 1) < 0.1, peaks.join());
  console.log(bad ? `${bad} FAILED` : 'All passed'); process.exit(bad ? 1 : 0);
})();
