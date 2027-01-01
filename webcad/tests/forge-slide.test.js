// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* The sliding cone punch of the automatic stages: tool, calculation, spring, stress of the sleeve and drawing.
 * Run with: node webcad/tests/forge-slide.test.js */
'use strict';
const path = require('path'), js = (f) => require(path.join(__dirname, '..', 'js', f)), P = js('part-to-forge.js'), T = js('forge-tools.js'), A = js('forge-after.js'), S = js('stage-sheet.js');
let fails = 0; const ok = (n, c, d = '') => { console.log(`${c ? 'PASS' : 'FAIL'} ${n}${d ? `  (${d})` : ''}`); if (!c) fails++; };
const plan = (slideCone) => P.withWire(P.optimizeForging({ name: 'TRIAL', matKey: '10B21', headShape: 'round', headD: 9.6, headH: 4.9, shankD: 5, shankL: 14, maxPressKN: 800, friction: 0.1, slideCone }), 5), texts = (q) => JSON.stringify(q.ents);
(async () => {
  const solid = plan(false), res = plan(true), t = T.tools(res).find((q) => q.sliding), c = res.best.stages.find((q) => q.cone).cone;
  ok('not asked for: no sliding tool', !T.tools(solid).some((q) => q.sliding)); ok('asked for: the first cone punch slides', t && t.kind === 'cone' && T.tools(res).filter((q) => q.sliding).length === 1, t && t.name);
  const wire = (Math.PI / 4) * res.best.dWire ** 2, vol = (Math.PI * c.h * (c.big ** 2 + c.big * c.small + c.small ** 2)) / 12; ok('the cone of the sleeve is a little deeper than the metal needs', Math.abs(t.depth / c.h - 1.045) < 0.003, t.depth); ok('the way of the pin: wire outside less the depth of the cone', Math.abs(t.travel - (vol / wire - t.depth)) < 0.02, `${t.travel} mm`); ok('the pin has clearance in the sleeve', t.pinD < c.small && t.pinD > res.best.dWire);
  const b = { ...c, sliding: true, high: 20, outer: 12, kind: 'cone' }, o = T.outlines(b); ok('the sleeve is a part of the lower tool, the pin is flat', o.die.length > 3 && o.punch(0).every((q) => q[1] === 0));
  const s = await T.simulate(T.headJob(res), 'coarse'), r = s.runs.find((q) => q.kind === 'cone'), q = r.sliding; ok('the blow goes to the end', r.reached > 0.999, r.why || ''); ok('the metal presses the sleeve up, most at the end', q.mostKN > q.earlyKN && q.earlyKN > 0 && q.mostKN < r.peak, `${q.earlyKN.toFixed(1)} and ${q.mostKN.toFixed(1)} of ${r.peak.toFixed(1)} kN`);
  ok('the spring is 20 % stronger everywhere on the way', q.curve.every(([x, f]) => q.preloadN + q.rateNmm * x >= 1195 * f), `${q.preloadN} N, ${q.rateNmm} N/mm`); ok('and its way is longer than the stroke', q.travel > q.stroke);
  const say = T.told(s, T.headJob(res)).join('\n'); ok('it is said in the report', /Sliding cone punch: the metal presses the sleeve up/.test(say) && /preload \d+ N/.test(say) && /flash comes out/.test(say));
  const tool = s.after && s.after.tools.find((k) => k.sliding); ok('stress of the sleeve', tool && !tool.why && tool.full.insert.tension > 50 && tool.full.insert.tension < 5000, tool && (tool.why || `${tool.full.insert.tension.toFixed(0)} MPa`));
  const lay = texts(S.layout(res, { sim: s })), det = texts(S.details(res, { sim: s })); ok('the spring stands in the parts list', lay.includes(`${q.preloadN} N, ${q.rateNmm} N/mm`) && /CONE SLEEVE/.test(lay) && /SLIDING PIN/.test(lay) && !/SPRINGS AND KEYS/.test(lay)); ok('without a calculation: the travel', /TRAVEL [\d.]+/.test(texts(S.layout(res)))); ok('the sleeve has its own drawing', /SLEEVE ON A SPRING/.test(det) && /PIN %%c/.test(det)); ok('the solid cone punch is drawn as before', /CONE PUNCH/.test(texts(S.layout(solid))) && !/SLEEVE|SPRING STEEL/.test(texts(S.layout(solid))));
  console.log(fails ? `${fails} FAILED` : 'forge-slide: all passed'); process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('FAIL', e.stack); process.exit(1); });
