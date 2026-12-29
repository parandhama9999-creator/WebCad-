// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* The head in shaped tools (fea-head.js), the choice of the equation solver (fea-solve.js) and the tools (forge-tools.js), without
 * CalculiX: a stand-in presses a cylinder the exact way. Real runs of the solver are written down in docs/FEA-VALIDATION.md.
 * Run with: node webcad/tests/fea-head.test.js */
'use strict';
const path = require('path'), J = (f) => require(path.join(__dirname, '..', 'js', f)), H = J('fea-head.js'), S = J('fea-solve.js'), P = J('part-to-forge.js'), T = J('forge-tools.js'), D = J('fea-deck.js');
let fails = 0, n = 0; const ok = (name, c, more = '') => { n++; if (!c) { fails++; console.log(`FAIL ${name} ${more}`); } }, near = (a, b, t) => Math.abs(a - b) <= t;

(async () => {
  /* shapes */
  ok('hexagon: middle of a flat and sharp corner', near(H.hexR(16, 0, 0), 8, 1e-9) && near(H.hexR(16, 0, H.SECTOR), 8 / Math.cos(H.SECTOR), 1e-9));
  ok('hexagon with round edges is smaller at the edge only', H.hexR(16, 1, H.SECTOR) < 8 / Math.cos(H.SECTOR) - 0.1 && near(H.hexR(16, 1, 0), 8, 1e-9));
  const b = H.blank(10, 15, 8, 18, 5); ok('volume of a cylinder', near(H.volume(b), Math.PI * 25 * 15, 0.01)); ok('even elements', H.skew(b) > 85);
  const lines = () => [[[20, 15], [0, 15]], [[0, 0], [20, 0]]], r = H.renew(b, 0.8, H.volume(b), lines); ok('a new mesh keeps the volume', near(H.volume(r) / H.volume(b), 1, 1e-4)); ok('a new mesh is even', H.skew(r) > 75, H.skew(r));
  const e = { ...b, planes: b.planes.map((q) => ({ p: q.p, e: q.p.map(([x, z]) => 0.1 * x + 0.02 * z) })) }, f = H.renew(e, 0.7, H.volume(e), lines); ok('the strain goes along to its place', f.planes[2].p.every(([x, z], i) => near(f.planes[2].e[i], 0.1 * x + 0.02 * z, 0.02)));

  /* the text for the solver */
  const job = { friction: 0.1, outer: 12, mat: { K: 600, n: 0.2, E: 210000, nu: 0.3 } }, q = H.deck(b, () => [[12, 0], [6, 0], [0, 0]], 15, 0.5, job), at = new Map(); let sec = '';
  for (const l of q.text.split('\n')) { if (l[0] === '*') sec = l; else if (/^\*NODE, /.test(sec)) { const v = l.split(',').map(Number); at.set(v[0], v.slice(1)); } }
  const det = (a, c, d, g) => { const s = (u) => u.map((x, i) => x - a[i]), [x, y, z] = [s(c), s(d), s(g)]; return x[0] * (y[1] * z[2] - y[2] * z[1]) - x[1] * (y[0] * z[2] - y[2] * z[0]) + x[2] * (y[0] * z[1] - y[1] * z[0]); }; let bad = 0, els = 0; sec = '';
  for (const l of q.text.split('\n')) { if (l[0] === '*') sec = l; else if (/^\*ELEMENT/.test(sec)) { els++; const c = l.split(',').slice(1).map((i) => at.get(+i)); if (c.some((x) => !x) || !(det(c[0], c[1], c.length === 6 ? c[2] : c[3], c.length === 6 ? c[3] : c[4]) > 0)) bad++; } }
  ok('every element has its nodes and the right side out', els > 700 && !bad, `${bad} of ${els}`); ok('nodes on the axis are there once', q.count === (b.nz + 1) * (b.nr * 6 + 1));

  /* a stand-in that upsets a cylinder without friction: shape, stroke and force are known */
  const press = (stopAt = 1) => async (text, d) => { const dz = -Number(text.match(/NPUNCH, 3, 3, (\S+)/)[1]), all = new Map(), h = Math.max(...[...at2(text, d.count).values()].map((v) => v[2])); for (const [i, [x, y, z]] of at2(text, d.count)) { const k = Math.sqrt(h / (h - dz * stopAt)) - 1; all.set(i, [x * k, y * k, (-z * dz * stopAt) / h, Math.log(h / (h - dz * stopAt))]); } return { time: stopAt, nodes: all, force: [[stopAt, 5]] }; };
  function at2(text, count) { const m = new Map(); let on = false; for (const l of text.split('\n')) { if (l[0] === '*') on = /^\*NODE, /.test(l); else if (on) { const v = l.split(',').map(Number); if (v[0] <= count) m.set(v[0], v.slice(1)); } } return m; }
  const set = { matKey: '10B21', friction: 0, mesh: 'coarse', outer: 14 }, flat = () => [[14, 0], [7, 0], [0, 0]], up = await H.blow(H.blank(10, 15, 8, 18, 5), flat, 0, 10, set, press());
  const top = Math.max(...up.body.planes[0].p.map((x) => x[1])), wide = Math.max(...up.body.planes[3].p.map((x) => x[0])), mean = up.body.planes[0].e.reduce((a, x) => a + x, 0) / up.body.planes[0].e.length;
  ok('the blow reaches the end', up.reached > 0.9999 && near(top, 10, 1e-6)); ok('the metal keeps its volume', near(H.volume(up.body) / up.volume, 1, 1e-4)); ok('the diameter is that of the volume', near(wide, 5 * Math.sqrt(1.5), 0.02), wide); ok('the strain adds up over the steps', near(mean, Math.log(1.5), 0.01), mean); ok('force of the whole head: twelve times the sector', near(up.peak, 60, 1e-9));
  const half = await H.blow(H.blank(10, 15, 8, 18, 5), flat, 0, 10, set, press(0.6)); ok('steps that stop early are taken as far as they went', half.reached > 0.999 && half.steps > up.steps && near(Math.max(...half.body.planes[0].p.map((x) => x[1])), 10, 1e-6));
  const never = await H.blow(H.blank(10, 15, 8, 18, 5), flat, 0, 10, set, async () => { throw new Error('no convergence'); }); ok('a solver that never answers gives no result', never.reached === 0 && never.peak === 0); let cancelled = ''; try { await H.blow(H.blank(10, 15, 8, 18, 5), flat, 0, 10, set, async () => { throw new Error('cancelled'); }); } catch (x) { cancelled = x.message; } ok('cancel stops at once', cancelled === 'cancelled');

  /* the equation solver */
  const deck = D.buildSelfTestDeck(true); ok('the other solver is written on every step line', S.withSolver('*STATIC\n1,1\n*STATIC, DIRECT\n', 'SPOOLES') === '*STATIC, SOLVER=SPOOLES\n1,1\n*STATIC, SOLVER=SPOOLES, DIRECT\n' && S.withSolver(deck, '') === deck && /\*STATIC, SOLVER=SPOOLES/.test(S.withSolver(deck, 'SPOOLES')));
  const asked = [], sick = async (t) => { const own = !/SOLVER=/.test(t); asked.push(own ? 'own' : t.match(/SOLVER=(\S+)/)[1]); return { forces: [{ time: own ? 0.01 : 1, force_kn: 1 }] }; }, said = []; S.reset(); let a = await S.ask(sick, deck, 9, (t) => said.push(t));
  ok('a job that dies at the beginning is asked again with another solver', S.reach(a) === 1 && asked.join() === 'own,SPOOLES' && said.length === 2, asked.join()); await S.ask(sick, deck, 9); ok('and the one that works is kept', asked.join() === 'own,SPOOLES,SPOOLES');
  S.reset(); let runs = 0; a = await S.ask(async () => { runs++; return { forces: [{ time: 0.7 }] }; }, deck, 9); ok('a job that stops later is not asked again', runs === 1 && S.reach(a) === 0.7); runs = 0; a = await S.ask(async () => { runs++; return { forces: [{ time: 0.01 }] }; }, deck, 9); ok('nor when the solver has already proved itself', runs === 1);
  S.reset(); runs = 0; a = await S.ask(async () => { runs++; return { forces: [{ time: 0.01 * runs }] }; }, deck, 9); ok('if none works the farthest answer comes back', runs === 3 && S.reach(a) === 0.03); let stop = 0; try { await S.ask(async () => { stop++; throw new Error('Job cancelled'); }, deck, 9); } catch (x) { /* expected */ } ok('cancel is not asked again', stop === 1); S.reset();

  /* tools and job: an invented M10 flange screw */
  const spec = { name: 'Demo M10', matKey: '10B21', headShape: 'hex', headD: 15, headH: 8, flangeD: 21, flangeH: 1.6, flangeConeDeg: 20, thread: 'M10', shankL: 30, maxPressKN: 1000 }, res = P.optimizeForging(spec), tools = T.tools(res), jobH = T.headJob(res);
  ok('thread M10: rolled from just under its largest pitch diameter', near(P.threadBlank('M10').blank, 8.96, 0.011) && res.part.shankD === P.threadBlank('M10').blank, P.threadBlank('M10').blank); ok('unknown thread is told', P.optimizeForging({ ...spec, thread: 'abc' }).warnings.some((w) => /not understood/.test(w)));
  const v = (c) => P.partVolumes({ ...spec, headShape: 'round', flangeConeDeg: c }).vFlange, t20 = Math.tan(Math.PI / 9), exact = (Math.PI * t20 * (2 * 10.5 ** 3 - 3 * 10.5 * 7.5 ** 2 + 7.5 ** 3)) / 3 - 0;
  ok('cone on the flange: volume outside a round head', near(v(20) - v(0), (Math.PI * t20 * (10.5 ** 3 - 7.5 ** 3)) / 3 - Math.PI * 7.5 ** 2 * t20 * 3, 0.05), `${v(20) - v(0)} ${exact}`); ok('no cone changes nothing', v(0) === Math.PI * 10.5 ** 2 * 1.6);
  for (const c of res.candidates) for (const s of c.stages.filter((x) => x.cone)) { const k = s.cone, vol = (Math.PI * k.h * (k.big ** 2 + k.big * k.small + k.small ** 2)) / 12; ok(`cone keeps the metal of the head, wire ${c.dWire}`, near(vol / c.headVol, 1, 0.005)); ok(`cone goes into the hexagon, wire ${c.dWire}`, k.big <= 15 * 0.941 && k.small > c.dWire); }
  ok('a tool for every station', tools.map((t) => t.kind).sort().join() === [...res.best.stages.slice(1).map((s) => ({ extrude: 'extrude', preform: 'cone', finish: 'finish' })[s.kind]), 'heading'].sort().join(), tools.map((t) => t.kind).join()); ok('interference on the diameter is twice that on the radius', tools.every((t) => near(t.fitDia, 2 * t.fitRadius, 1e-9)) && tools.every((t) => /on the diameter \(.* on the radius\)/.test(T.words(t))));
  ok('ring as in the studio: 2.4 and 4.8 times the bore', near(res.best.tooling.insertOD / res.best.tooling.insertID, 2.4, 0.01) && near(res.best.tooling.ringOD / res.best.tooling.insertID, 4.8, 0.01)); ok('the finish cavity has room for the metal', !jobH.why && jobH.head.room > jobH.volume && !jobH.head.full, jobH.why);
  const ents = T.draw(tools), sizes = ents.filter((x) => x.type === 'dim').map((x) => +(x.rot ? Math.abs(x.y1 - x.y2) : Math.abs(x.x1 - x.x2)).toFixed(2)); ok('the drawing holds the sizes', tools.every((t) => sizes.includes(t.insertOD) && sizes.includes(t.ringOD)) && sizes.includes(15) && sizes.includes(jobH.head.flangeD) && ents.every((x) => ['x', 'x1', 'y1'].every((k) => x[k] === undefined || Number.isFinite(x[k]))));
  ok('what the model cannot do is refused', [{ ...spec, headShape: 'round', headD: 11, headH: 5, flangeD: 0 }, { ...spec, processMode: 'warm' }, { ...spec, recessVolMm3: 50 }].every((s) => T.headJob(P.optimizeForging(s)).why));
  const two = P.withWire(res, res.candidates[1].dWire); ok('another wire of the list', two.best === res.candidates[1] && two.chosen && P.withWire(res, 99) === res && /Chosen wire/.test(P.reportHTML(two)) && P.reportCSV(two).includes('Tools'));
  ok('an unfinished blow is called so', /STOPPED at 84%/.test(T.told({ cone: { peak: 9, reached: 1 }, head: { peak: 40, reached: 0.84, stroke: 1, force: [[0.8, 40]] }, done: false }, jobH).join(' '))); ok('force along the punch is taken from the app', T.answer({ last_time: 1, nodes: [], forces: [{ time: 1, force_kn: 9, fz_kn: 7 }] }).force[0][1] === 7);
  console.log(fails ? `fea-head: ${fails} of ${n} FAILED` : `fea-head: ${n} checks passed`); process.exit(fails ? 1 : 0);
})();
