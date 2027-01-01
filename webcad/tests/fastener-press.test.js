// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Heads from the list (js/fastener-catalog.js) whose socket needs a shaped cavity or the seat of the die are pressed to the end, so that the head keeps its
 * diameter while the pin goes in: countersunk, domed, and a dome on a collar. Run with: node webcad/tests/fastener-press.test.js */
'use strict';
const path = require('path'), at = (f) => require(path.join(__dirname, '..', 'js', f)), C = at('fastener-catalog.js'), PTF = at('part-to-forge.js'), FT = at('forge-tools.js'), H = at('fea-head.js');
/* the dome on a collar has a file of its own, so that no file comes near the time limit */
const HEADS = global.FASTENER_HEADS || [['csk90', 'hex', '10B21'], ['button', 'hex', '10B21']];
let bad = 0, n = 0; const ok = (name, v, more = '') => { n++; if (!v) { bad++; console.log(`FAIL ${name}  ${more}`); } };
const plan = (r) => PTF.optimizeForging({ ...r.h.part, name: r.name, thread: r.thread.name || '', threadL: 0, matKey: r.material, maxPressKN: 1200 });
(async () => {
  const press = async ([kind, drive, mat]) => {
    const res = plan(C.make({ kind, field: 'auto', size: 'M5', L: 16, drive, material: mat })), job = FT.headJob(res); job.blows = job.blows.filter((b) => b.kind !== 'extrude'); const s = await FT.simulate(job, 'coarse'), R = s.runs.at(-1), W = Math.max(...res.part.outline.map((q) => q[0])), w = Math.max(...R.body.planes.flatMap((p) => p.p.map((q) => q[0])));
    ok(`${kind} ${drive}: the pin goes in to the end`, s.done && R.kind === 'recess' && R.reached > 0.999, String(R.reached)); ok(`${kind} ${drive}: no metal lost`, Math.abs(H.volume(R.body) / job.volume - 1) < 0.01, String(H.volume(R.body) / job.volume)); ok(`${kind} ${drive}: the head keeps its diameter`, w <= W * 1.015 && w > W * 0.9, `${w} ${W}`);
    const deep = Math.max(...R.body.planes[0].p.map((q) => q[1])) - R.body.planes[0].p.at(-(R.body.nr + 1))[1]; ok(`${kind} ${drive}: the socket is as deep as planned`, deep > 0.85 * res.part.recess.depth, `${deep} of ${res.part.recess.depth}`);
  };
  for (const q of HEADS) await press(q);
  console.log(bad ? `${bad} of ${n} FAILED` : `fastener-press: ${n} checks passed`); process.exit(bad ? 1 : 0);
})();
