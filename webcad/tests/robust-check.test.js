// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* The check of the limits (robust-check.js): range, corners with unchanged tools, judgement, release. Invented parts only. */
'use strict';
const R = require('../js/robust-check.js'), P = require('../js/part-to-forge.js'), T = require('../js/forge-tools.js'), S = require('../js/stage-sheet.js'), H = require('../js/fea-head.js'); let bad = 0;
const ok = (n, v, m = '') => { if (!v) bad++; console.log(v ? 'PASS' : 'FAIL', n, v ? '' : JSON.stringify(m)); }, near = (a, b, e) => Math.abs(a - b) <= e;
(async () => {
  const r = P.optimizeForging({ name: 'T', matKey: '10B21', headShape: 'round', headD: 11, headH: 4, shankD: 6, shankL: 18, wireD: 7, maxPressKN: 900, friction: 0.08 }), job = T.headJob(r), cut = { length: r.best.lBlank, d: r.best.dWire };
  const m = H.metal('10B21'), Rm = m.uts > 0 ? m.uts : m.K * Math.pow(m.n / Math.E, m.n), s = R.spread(job);
  ok('without a certificate: 10 % both ways, and it says so', !s.cert && near(s.k[0], 0.9, 1e-9) && near(s.k[1], 1.1, 1e-9), s); ok('usual friction range around the planned one', near(s.mu[0], 0.056, 1e-6) && near(s.mu[1], 0.12, 1e-6), s.mu);
  const c = R.spread(job, { rmFrom: String(Rm * 0.95), rmTo: String(Rm * 1.2).replace('.', ',') }); ok('with a certificate: its own values, comma too', c.cert && near(c.k[0], 0.95, 1e-6) && near(c.k[1], 1.2, 1e-6), c);
  ok('wrong way round or another unit is refused', R.spread(job, { rmFrom: 700, rmTo: 500 }).odd && R.spread(job, { rmFrom: 50, rmTo: 60 }).odd && !R.spread(job, { rmFrom: 50, rmTo: 60 }).cert);
  const k = R.spread({ ...job, kFactor: 1.3 }, { rmFrom: 500, rmTo: 600 }); ok('a factor from trials is not counted twice', near((k.k[0] + k.k[1]) / 2, 1.3, 1e-9), k.k);
  ok('the planned friction stays inside the range', R.spread(job, { muFrom: 0.1, muTo: 0.2 }).mu[0] === 0.08); ok('no tolerance typed as 0 stays 0', R.spread(job, { dD: '0', dL: '0' }).dD === 0);
  const L = R.cases(job, s, cut), more = (2 * 0.03) / cut.d + 0.1 / cut.length, V = (Math.PI / 4) * cut.d ** 2 * cut.length;
  ok('five cases, the first is the plan itself', L.length === 5 && L[0].job === job); ok('the metal of the cut piece changes', near(L[1].job.volume - job.volume, more * V, 1e-6) && near(job.volume - L[2].job.volume, more * V, 1e-6));
  ok('the wire gets longer by the same metal', near(L[1].job.h * (job.volume / job.h), L[1].job.volume, 1e-6)); ok('hard with much rubbing, soft with little', L[1].job.kFactor > 1 && L[1].job.friction > 0.08 && L[3].job.kFactor < 1 && L[3].job.friction < 0.08);
  const same = (a, b) => JSON.stringify(a.tools) === JSON.stringify(b.tools) && a.blows.every((q, i) => ['bore', 'exit', 'angle', 'big', 'small', 'depth', 'gap', 'push'].every((n) => q[n] === b.blows[i][n])); ok('the tools are the same in every case', L.every((q) => same(q.job, job)));

  /* the two corners that matter most for load and filling, really pressed */
  const want = { part: r.part, head: 0.2 }, press = (i) => T.simulate(L[i].job, 'coarse', null).then((x) => ({ x, rows: R.judge(x, L[i].job, want) })), [hard, soft] = [await press(1), await press(4)], peak = (q) => Math.max(...q.x.runs.map((z) => z.peak));
  ok('both reach their end', hard.x.done && soft.x.done); ok('hard wire with much rubbing needs more load', peak(hard) > 1.15 * peak(soft), [peak(hard), peak(soft)]);
  for (const t of ['Load on the press', 'Head diameter', 'Metal kept by the calculation', 'Cracks in the metal']) ok(`judged: ${t}`, hard.rows.some((q) => q.what === t), hard.rows.map((q) => q.what));
  ok('every own tool is judged', job.tools.every((t) => hard.rows.some((q) => q.what.startsWith(t.name))), hard.rows.map((q) => q.what));
  const tight = R.judge(hard.x, { ...L[1].job, press: 0.9 * peak(hard) }, want); ok('a press that is too small is a RISK', tight.find((q) => q.what === 'Load on the press').state === 'RISK');
  const short = { ...hard.x, done: false, runs: hard.x.runs.map((q, i, l) => (i === l.length - 1 ? { ...q, reached: 0.7 } : q)) }; ok('a blow that stops is a RISK', R.judge(short, L[1].job, want).some((q) => q.state === 'RISK' && /stops before its end/.test(q.what)));

  const row = (state, what, has, of, at = 2) => ({ state, what, has, of, at }), fine = ['a', 'b', 'c', 'd', 'e'].map((n) => ({ id: n, name: n, rows: [row('PASS', 'Load on the press', '100 kN', '900 kN')] }));
  ok('all good with a certificate: ready', R.gate(fine, { cert: true }).ready); ok('without a certificate: not', !R.gate(fine, {}).ready); ok('a case missing: not', !R.gate(fine.slice(1), { cert: true }).ready);
  ok('a case that failed: not', !R.gate([...fine.slice(1), { id: 'x', name: 'x', error: 'no' }], { cert: true }).ready); ok('something of the part not in the plan: not', !R.gate(fine, { cert: true, left: ['a slot'] }).ready);
  const one = R.gate([...fine.slice(1), { id: 'x', name: 'X', rows: [row('RISK', 'Load on the press', '950 kN', '900 kN')] }], { cert: true }); ok('one bad case decides', !one.ready && one.rows[0].from === 'X' && one.rows[0].has === '950 kN', one);
  const open = R.gate([...fine.slice(1), { id: 'x', name: 'X', rows: [row('OPEN', 'Stress', 'not worked out', '')] }], { cert: true }); ok('what was not worked out is never a pass', !open.ready); const watch = R.gate([...fine.slice(1), { id: 'x', name: 'X', rows: [row('WARN', 'Ring', '1150 MPa', '1200 MPa')] }], { cert: true }); ok('a warning is for the trial', watch.ready && watch.notes.length === 1);
  const worst = R.gate(['10.4', '10.7', '10.5', '10.6', '10.65'].map((v, i) => ({ id: i, name: v, rows: [row('PASS', 'Width over the corners', `${v} mm`, '10.3 mm or more')] })), { cert: true }); ok('of the widths the smallest is the worst', worst.rows[0].from === '10.4', worst.rows);
  ok('the stamp', /^NOT RELEASED: THE LIMITS WERE NOT CHECKED/.test(R.stamp(null)) && /^NOT RELEASED: 1 POINT OPEN/.test(R.stamp(one)) && /NOT PROVEN ON THE PRESS/.test(R.stamp(watch, '2026-01-01')) && [null, one, watch].every((g) => R.isStamp(R.stamp(g))));
  for (const n of ['sequence', 'layout', 'details']) { const q = S[n](r, { release: R.stamp(null) }), e = q.ents.find((x) => R.isStamp(x.text)); ok(`${n}: stamped inside its frame`, e && e.x > q.box[0] && e.y > q.box[1] && e.x + e.text.length * 0.75 * e.h < q.box[2], e); ok(`${n}: without a text no stamp`, !S[n](r).ents.some((x) => R.isStamp(x.text))); }
  ok('the report says it', /NOT RELEASED/.test(P.reportHTML(r, null)) && /Ready for a trial/.test(P.reportHTML(r, null, watch)));
  console.log(bad ? `${bad} failed` : 'All passed'); process.exit(bad ? 1 : 0);
})().catch((e) => { console.log('FAIL', e.stack); process.exit(1); });
