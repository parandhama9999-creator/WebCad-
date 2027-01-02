// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Screws with a socket: the head is held in the die insert at the preform and at the blow with the pin; that die is drawn, sized and its stress is worked out from the
 * calculated pressures. Run with: node webcad/tests/socket-die.test.js */
'use strict';
const path = require('path'), at = (f) => require(path.join(__dirname, '..', 'js', f)), C = at('fastener-catalog.js'), PTF = at('part-to-forge.js'), FT = at('forge-tools.js'), SS = at('stage-sheet.js'), A = at('forge-after.js');
let bad = 0, n = 0; const ok = (name, v, more = '') => { n++; if (!v) { bad++; console.log(`FAIL ${name}  ${more}`); } };
const plan = (kind, size, L, drive = 'hex') => { const r = C.make({ kind, field: 'auto', size, L, drive, material: '10B21' }); return PTF.optimizeForging({ ...r.h.part, name: r.name, thread: '', threadL: 0, matKey: '10B21', maxPressKN: 1200 }); };
(async () => {
  for (const [kind, size, L] of [['cap', 'M5', 16], ['cap', 'M8', 30], ['button', 'M8', 25], ['csk90', 'M8', 30]]) {
    const id = `${kind} ${size}`, res = plan(kind, size, L), t = FT.tools(res), dies = t.filter((q) => q.kind === 'heading'), s = dies.find((q) => q.socket), pre = dies.find((q) => !q.socket), pin = t.find((q) => q.kind === 'pin' && !q.push);
    ok(`${id}: one die for the preform and one for the socket`, dies.length === 2 && s && pre && s.station === pin.station && pre.station < s.station, JSON.stringify(dies.map((q) => q.name)));
    if (!s) continue;
    const top = res.part.outline ? res.part.outline.at(-1)[1] : res.part.headH;
    ok(`${id}: the pocket holds the whole head and guides the punch`, s.seat.deep > top + 1 && s.seat.wide >= res.part.headD - 0.15, JSON.stringify([s.seat.deep, top, s.seat.wide])); ok(`${id}: the punch body runs in the pocket`, pin.inDie && pin.body < s.seat.wide && pin.body > s.seat.wide - 0.2, String(pin.body));
    ok(`${id}: insert and ring have walls and interference`, s.insertOD > 1.5 * s.seat.wide && s.ringOD > 1.5 * s.insertOD && s.fitRadius > 0, JSON.stringify([s.insertOD, s.ringOD, s.fitRadius]));
    ok(`${id}: a straight pocket is split at its floor, a cone is not`, Boolean(s.split) === (kind !== 'csk90'));
    if (kind === 'cap') ok(`${id}: the preform stands in its die and drops into the next one`, pre.split && pre.seat.deep > 0.5 * top && pre.seat.wide < s.seat.wide - 0.1, JSON.stringify(pre.seat));
    const c = FT.cavity(res.part, res.best.headVol), a = res.part.recess.af / 2; if (kind !== 'button') ok(`${id}: a dent leads the pin, inside the hexagon`, c.dent && c.dent.a < a && c.dent.a > 0.6 * a && c.punch.at(-1)[1] < c.depth && /GUIDE CONE/.test(JSON.stringify(SS.details(res, { x0: 0, y0: 0 }).ents)) && /GUIDE DENT/.test(JSON.stringify(SS.sequence(res, { x0: 0, y0: 0 }).ents)), JSON.stringify(c.dent));
    const sheet = JSON.stringify(SS.layout(res, { x0: 0, y0: 0 }).ents), det = JSON.stringify(SS.details(res, { x0: 0, y0: 0 }).ents);
    ok(`${id}: the sheets show the socket die and no loose guide ring`, /SOCKET DIE/.test(sheet) && !/GUIDE OF THE HEAD/.test(sheet) && /POCKET OF THE HEAD/.test(det)); ok(`${id}: no broken numbers`, !/NaN|undefined/.test(sheet + det + t.map(FT.words).join()));
  }
  ok('a cross recess gets no dent', !FT.cavity(...((r) => [r.part, r.best.headVol])(plan('cheese', 'M8', 30, 'cross'))).dent);
  ok('a head without a socket keeps its one die', FT.tools(plan('cap', 'M8', 30)).filter((q) => q.socket).length === 1 && PTF.optimizeForging({ partKind: 'headed', headShape: 'round', headD: 13, headH: 5, shankD: 6.4, shankL: 22, matKey: '10B21', maxPressKN: 1200 }).best && FT.tools(PTF.optimizeForging({ partKind: 'headed', headShape: 'round', headD: 13, headH: 5, shankD: 6.4, shankL: 22, matKey: '10B21', maxPressKN: 1200 })).every((q) => !q.socket));
  const res = plan('cap', 'M8', 30), job = FT.headJob(res); job.blows = job.blows.filter((b) => b.kind !== 'extrude'); const sim = await FT.simulate(job, 'coarse'), tool = (f) => sim.after.tools.find(f), s = tool((q) => q.socket), pin = tool((q) => q.kind === 'pin' && !q.push), pre = tool((q) => q.kind === 'heading' && !q.socket);
  ok('both blows go to the end', sim.done && sim.runs.every((q) => q.reached > 0.999), JSON.stringify(sim.runs.map((q) => q.reached)));
  ok('the stress of both dies is worked out', s && s.full && pre && pre.full && s.pocket && pre.pocket, JSON.stringify([s && s.why, pre && pre.why]));
  if (s && s.full) { ok('its numbers are numbers', [s.full.insert.tension, s.full.ring.mises, s.padMPa, s.pressure].every((v) => Number.isFinite(v) && v >= 0), JSON.stringify([s.full.insert.tension, s.full.ring.mises, s.padMPa, s.pressure])); ok('the split insert is below the limit of carbide', s.full.insert.tension < A.ASSUMED.tension, String(s.full.insert.tension)); }
  const r = Math.max(...sim.runs.at(-1).body.planes.flatMap((p) => p.p.map((q) => q[0]))); ok('the head fills its pocket to the finished diameter', Math.abs(2 * r - res.part.headD) < 0.2, `${2 * r} ${res.part.headD}`);
  const mid = sim.runs[0].body.planes[0].p, axis = mid.filter((q) => q[0] < 1e-6), crown = Math.max(...mid.map((q) => q[1])); ok('the preform has its dent in the middle', crown - Math.max(...axis.map((q) => q[1])) > 0.5 * FT.cavity(res.part, res.best.headVol).dent.d, `${crown} ${Math.max(...axis.map((q) => q[1]))}`);
  ok('the pin is not loaded as in a full cavity', pin && pin.compMPa > 500 && pin.compMPa < 2600, String(pin && pin.compMPa));
  console.log(bad ? `${bad} of ${n} FAILED` : `socket-die: ${n} checks passed`); process.exit(bad ? 1 : 0);
})();
