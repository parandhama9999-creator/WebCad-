// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* The search for a plan that holds: what it changes after a check, where it stops, and that a pressed plan really holds afterwards. */
'use strict';
const P = require('../js/part-to-forge.js'), T = require('../js/forge-tools.js'), R = require('../js/robust-check.js'), S = require('../js/plan-search.js'), A = require('../js/forge-after.js'); let bad = 0;
const ok = (n, v, m = '') => { if (!v) bad++; console.log(v ? 'PASS' : 'FAIL', n, v ? '' : JSON.stringify(m)); };
const round = { name: 'R', matKey: '10B21', headShape: 'round', headD: 11, headH: 4, shankD: 7, shankL: 18, wireD: 7, maxPressKN: 900, friction: 0.08 }, hex = { name: 'H', matKey: '10B21', headShape: 'hex', headD: 13, headH: 7, flangeD: 18, flangeH: 1.5, flangeConeDeg: 20, shankD: 7.1, shankL: 25, maxPressKN: 1000, friction: 0.08 };
const risk = (fact) => ({ state: 'RISK', what: 'x', has: '', of: '', at: '', fact }), pass = (fact) => ({ ...risk(fact), state: 'PASS' }), kase = (...rows) => [{ id: 'hardmore', name: 'n', rows }];

(async () => {
  /* rules */
  ok('nothing to change when all holds', S.next(round, kase(pass({ size: 'head', lo: 11, hi: 11, least: 10.8, most: 11.2 }))) === null);
  let n = S.next(round, kase(risk({ size: 'head', lo: 10.9, hi: 11.5, least: 10.8, most: 11.2 }))); ok('a head that spreads too differently gets a pocket', n.part.headPocket === true && n.part.moreMetal < 0, n);
  n = S.next(round, kase(risk({ size: 'head', lo: 11.25, hi: 11.35, least: 10.8, most: 11.2 }))); ok('one that is only too large gets less metal', !n.part.headPocket && n.part.moreMetal < 2 && n.part.moreMetal > -6, n);
  n = S.next(hex, kase(risk({ tool: 'finish', part: 'insert', v: 1900, mate: 1100 }))); ok('a hexagon insert that cracks is split', n.part.splitInsert === true, n);
  n = S.next({ ...hex, splitInsert: true }, kase(risk({ tool: 'finish', part: 'insert', v: 1100, mate: 1180 }), pass({ tool: 'finish', part: 'ring', v: 1180 }))); ok('then the ring gets thicker', n.part.ringRatio === 2.5, n);
  n = S.next(hex, kase(risk({ tool: 'extrude', part: 'ring', v: 1250 }), pass({ tool: 'extrude', part: 'insert', v: 400 }))); ok('a ring that yields over an insert with room gets less interference', n.part.fitMore.extrude < 1 && !n.part.ringRatio, n);
  { const q = S.next(hex, kase(risk({ bend: 5, column: true }))); ok('wire that may bend in front of an extrusion die is held', q.part.extrudeHold === 'trap', q); }
  ok('the part itself stays', ['headD', 'headH', 'shankD', 'shankL', 'matKey', 'maxPressKN', 'friction'].every((k) => n.part[k] === hex[k]));
  n = S.next(hex, kase(risk({ tool: 'push', v: 2900 }))); ok('a punch that is pressed too hard: another wire or more steps', n && (n.part.wireD || n.part.extrudeSteps > 1), n);
  n = S.next({ ...hex, wireD: 10 }, kase(risk({ tool: 'push', v: 2900 })), new Set(), { ownWire: true }); ok('the own wire stays', !n || n.part.wireD === 10, n);
  /* the loop, with answers made up */
  const calls = []; let r = await S.search(round, async (p, ids) => { calls.push([S.keyOf(p), ids.length]); return ids.map((id) => ({ id, name: id, rows: [p.headPocket ? pass({ size: 'head', lo: 11, hi: 11, least: 10.8, most: 11.2 }) : risk({ size: 'head', lo: 10.9, hi: 11.5, least: 10.8, most: 11.2 })] })); }); ok('three cases first, the other two when they hold', r.held && r.cases.length === 5 && calls.map((c) => c[1]).join() === '3,3,2' && r.log.length === 1, [calls, r]);
  r = await S.search(round, async (p, ids) => ids.map((id) => ({ id, name: id, rows: [risk({ size: 'head', lo: 10.5, hi: 11.5, least: 10.8, most: 11.2 })] })), { rounds: 4 }); ok('it says so when nothing holds', r.held === false && r.part, r.log);
  /* what the plan makes of it */
  const plan = (o, b) => T.tools(P.optimizeForging({ ...b, ...o })).find((t) => t.kind === 'finish'); let t = plan({ headPocket: true, moreMetal: -3.7 }, round); ok('pocket of the size of the head, insert split', t.split && t.cavity.pocket && Math.abs(t.cavity.flangeD - 11) < 0.15 && /split at the bottom of the pocket/.test(T.words(t)), [t, T.words(t)]);
  const a0 = plan({}, hex), a1 = plan({ ringRatio: 2.5, fitMore: { finish: 1.2 }, splitInsert: true }, hex); ok('thicker ring, tighter fit', Math.abs(a1.ringOD / a1.insertOD - 2.5) < 0.02 && a1.split && !a0.split && a1.fitDia > a0.fitDia, [a0, a1]);
  const v = (m) => P.optimizeForging({ ...round, moreMetal: m }).best.lBlank; ok('less metal is a shorter piece', v(-4) < v(0) && v(0) < v(3)); ok('a plan without these settings has none', !/headPocket|splitInsert|ringRatio|fitMore|moreMetal/.test(JSON.stringify(P.optimizeForging(round).part)));
  const res = P.optimizeForging({ name: 'C', matKey: '10B21', headShape: 'round', headD: 20, headH: 12, shankD: 8, shankL: 20, wireD: 8, maxPressKN: 900 }), cone = res.best.stages.find((s) => s.cone), ct = T.tools(res).find((q) => q.kind === 'cone'); ok('the cone punch has room for more metal', cone && ct && ct.depth + 0.3 > 1.04 * cone.cone.h, [cone && cone.cone, ct && ct.depth]);
  /* thick-walled ring under inner pressure: the split insert against the book (Lame) */
  const th = [0, Math.PI / 36], big = { insertOD: 24, ringOD: 48, fitRadius: 0.05 }; ok('split insert: a mesh with a hole through it', (() => { const s = A.toolStress({ kind: 'finish', split: true, insertOD: 24, ringOD: 48, fitRadius: 0, name: 'x' }, { size: 10 }, { punch: () => [[30, 0], [5, 0], [5, 4], [0, 4]] }, { frames: [], force: [], stroke: 1 }); return s === null; })(), [th, big]);
  /* really pressed, with a good wire (Ø ± 0.02, length ± 0.05): the plan by the rules does not hold, the one of the search does */
  const press = async (p, ids) => { const q = P.optimizeForging(p), job = T.headJob(q), s = R.spread(job, { dD: 0.02, dL: 0.05 }), l = R.cases(job, s, { length: q.best.lBlank, d: q.best.dWire }).filter((c) => ids.includes(c.id)), out = []; for (const c of l) { const x = await T.simulate({ ...c.job, quick: true }, 'coarse', null); out.push({ id: c.id, name: c.name, rows: R.judge(x, c.job, { part: q.part, head: s.head }) }); } return out; };
  r = await S.search(round, press, { ownWire: true }); const g = r.cases.flatMap((c) => c.rows.filter((q) => q.state === 'RISK' || q.state === 'OPEN').map((q) => `${c.id}: ${q.what} ${q.has}`)); ok('pressed: found a plan that holds in all five cases', r.held && r.cases.length === 5 && r.log.length > 0, [r.log, g]); ok('with its own wire', r.part.wireD === 7); console.log(JSON.stringify(r.log));
  console.log(bad ? `${bad} failed` : 'All passed'); process.exit(bad ? 1 : 0);
})().catch((e) => { console.log('FAIL', e.stack); process.exit(1); });
