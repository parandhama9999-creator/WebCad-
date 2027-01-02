// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* The blow before the socket of a countersunk head makes a cone-shaped crown that stays well inside the rim. It used to make a flat head of nearly the full size: with
 * 5 % more metal its rim was caught between punch and die and the socket could not be pressed any more. Run with: node webcad/tests/sunk-preform.test.js */
'use strict';
const path = require('path'), at = (f) => require(path.join(__dirname, '..', 'js', f)), C = at('fastener-catalog.js'), PTF = at('part-to-forge.js'), FT = at('forge-tools.js'), RC = at('robust-check.js'), SS = at('stage-sheet.js'), H = at('fea-head.js');
let bad = 0, n = 0; const ok = (name, v, more = '') => { n++; if (!v) { bad++; console.log(`FAIL ${name}  ${more}`); } };
const plan = (size, L) => { const r = C.make({ kind: 'csk90', field: 'auto', size, L, drive: 'hex', material: '10B21' }); return PTF.optimizeForging({ ...r.h.part, name: r.name, thread: '', threadL: 0, matKey: '10B21', maxPressKN: 1200 }); };
const spun = (l) => { let v = 0; for (let i = 1; i < l.length; i++) { const [a, y] = l[i - 1], [b, z] = l[i]; v += (Math.PI * (z - y) * (a * a + a * b + b * b)) / 3; } return v; };
(async () => {
  for (const [size, L] of [['M5', 16], ['M8', 30], ['M10', 35]]) {
    const res = plan(size, L), W = Math.max(...res.part.outline.map((q) => q[0])), V = res.best.headVol, p = FT.preSunk(res.part, V), t = FT.tools(res), die = t.find((q) => q.kind === 'heading');
    ok(`${size}: the crown is a cone inside the rim`, p.R < 0.9 * W && p.Rt < 0.85 * p.R && p.R > res.part.shankD / 2, JSON.stringify([p.R, p.Rt, W])); ok(`${size}: the drawn preform holds the metal`, Math.abs(spun(p.line) / V - 1) < 0.01, `${spun(p.line)} ${V}`);
    ok(`${size}: punch and die stay apart`, p.gap > p.z0 + 0.05 * W, `${p.gap} ${p.z0}`); ok(`${size}: the seat is as wide as the head`, Math.abs(die.seat.wide - 2 * W) < 0.02, String(die.seat.wide)); ok(`${size}: the insert has a wall round the seat`, die.insertOD >= 1.5 * 2 * W, String(die.insertOD));
  }
  const res = plan('M5', 16), text = JSON.stringify(SS.sequence(res, { x0: 0, y0: 0 }).ents); ok('the sheet calls it a preform', /PREFORM OF THE HEAD/.test(text) && !/FINISH HEADING/.test(text)); ok('the pocket floor is on the tool sheet', /FLOOR OF THE POCKET/.test(JSON.stringify(SS.details(res, { x0: 0, y0: 0 }).ents)));
  const job = FT.headJob(res), c = RC.cases(job, RC.spread(job, {}), { length: res.best.lBlank, d: res.best.dWire }).find((q) => q.id === 'hardmore'); c.job.blows = c.job.blows.filter((b) => b.kind !== 'extrude'); const s = await FT.simulate(c.job, 'coarse'), R = s.runs.at(-1), W = Math.max(...res.part.outline.map((q) => q[0]));
  ok('hard wire with too much metal: the socket is pressed to its end', s.done && R.kind === 'recess' && R.reached > 0.999, String(R.reached)); ok('its preform stays inside the rim', Math.max(...s.head.body.planes.flatMap((p) => p.p.map((q) => q[0]))) < W); ok('no metal lost', Math.abs(H.volume(R.body) / c.job.volume - 1) < 0.01);
  console.log(bad ? `${bad} of ${n} FAILED` : `sunk-preform: ${n} checks passed`); process.exit(bad ? 1 : 0);
})();
