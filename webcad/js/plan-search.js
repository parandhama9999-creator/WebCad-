// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Looks for a plan whose limits hold (robust-check.js). Pure, the pressing itself is given from outside.
 *   - next(part, cases, tried): what to change after a check, from the limits that did not hold -> { part, said } or null
 *   - search(part, press, opt): press, change, press again until nothing stands against it, nothing more helps, or the rounds are used up
 * Only the plan and the tools are changed, never the part, its tolerances, the press or the wire that the user asked for.
 * Every change is a rule of toolmaking; whether it helps, the next pressing says. */
'use strict';

const PlanSearch = (() => {
  const load = (name, file) => { if (typeof window !== 'undefined' && window[name]) return window[name]; try { if (typeof require !== 'undefined') return require(file); } catch (e) { /* browser */ } return null; };
  const PTF = () => load('PartToForge', './part-to-forge.js'), FT = () => load('ForgeTools', './forge-tools.js'), r2 = (v) => +v.toFixed(2), clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const KEYS = ['wireD', 'extrudeSteps', 'extrudeHold', 'moreMetal', 'headPocket', 'splitInsert', 'ringRatio', 'fitMore', 'edgeR'], keyOf = (p) => JSON.stringify(KEYS.map((k) => p[k] === undefined ? null : p[k])), bad = (r) => r.state === 'RISK' || r.state === 'OPEN';
  const pressure = (c) => Math.max(0, ...c.stages.filter((s) => s.kind === 'extrude').map((s) => s.pressureMPa));

  const POCKET = -3.5, flatHead = (part) => (part.headShape === 'round' || !part.headShape) && part.partKind !== 'pin' && !(part.flangeD > part.headD && part.flangeH > 0) && part.processMode !== 'open_flash' && !(part.recess) && (!part.outline || part.outline.every((q) => Math.abs(q[0] - part.outline[0][0]) < 2e-3));
  /* wires and numbers of extrusion steps that keep the extrusion punch and the free wire within their limits. now: what the pressing gave for the plan of today */
  function plans(part, now, tried, opt) {
    const P = PTF(), hard = { ...part, friction: opt.mu || part.friction }, today = P.optimizeForging(hard).best, factor = now.push > 0 && pressure(today) > 0 ? clamp(now.push / pressure(today), 0.5, 3) : opt.factor || 1.3, wires = opt.ownWire ? [today.dWire] : P.optimizeForging({ ...part, wireD: undefined }).candidates.map((c) => c.dWire), list = [];
    for (const w of new Set(wires)) for (const n of [1, 2, 3]) {
      const p = { ...part, wireD: w, extrudeSteps: n }; if (tried.has(keyOf(p)) || (w === today.dWire && n === (part.extrudeSteps || 1))) continue; const c = P.optimizeForging({ ...p, friction: hard.friction }).best; if (c.dWire !== w || (n > 1 && !c.extPasses) || FT().headJob(P.optimizeForging(p)).why) continue;
      const push = pressure(c) * factor, free = c.upsetRatio, hopeless = c.violations.filter((q) => !/^Extrusion \d+: about|^Shrink ring|^Tension of/.test(q)).length; if (hopeless || push > 0.9 * P.HSS_MPA || free > 4.4 || (now.bend && free >= 0.97 * today.upsetRatio)) continue;
      list.push([c.stations * 100 + push / 20 + 20 * Math.max(0, free - 3.5), p, c]);
    }
    return list.sort((a, b) => a[0] - b[0]).map((q) => q.slice(1));
  }

  function next(part, cases, tried = new Set(), opt = {}) {
    const P = PTF(), said = [], p = { ...part, fitMore: { ...(part.fitMore || {}) } }, rows = cases.flatMap((c) => c.rows || []), F = rows.filter((r) => bad(r) && r.fact).map((r) => r.fact), all = rows.map((r) => r.fact).filter(Boolean), most = (l, k) => Math.max(0, ...l.map((q) => q[k] || 0)); if (!F.length) return null;
    const best = P.optimizeForging(part).best, push = most(all.filter((f) => f.tool === 'push'), 'v'), die = F.filter((f) => f.tool === 'extrude' && f.part === 'insert');
    /* other wire or more steps: for the extrusion punch, its die, a wire that bends aside, a fold, a crack, a blow that does not reach its end */
    if (F.some((f) => f.tool === 'push' || (f.bend && !f.column) || f.fold || f.crack || f.stop) || most(die, 'v') > 1500) {
      const l = plans(part, { push, bend: most(F.filter((f) => !f.column), 'bend') }, tried, opt); if (l.length) { const [q, c] = l[0]; if (c.dWire !== best.dWire) said.push(`wire Ø${c.dWire} instead of Ø${best.dWire}`); if (c.extPasses !== best.extPasses) said.push(`${c.extPasses || 'no'} extrusion step${c.extPasses === 1 ? '' : 's'} instead of ${best.extPasses}`); p.wireD = q.wireD; p.extrudeSteps = q.extrudeSteps; }
    }
    if (F.some((f) => f.column) && part.extrudeHold !== 'trap') { p.extrudeHold = 'trap'; said.push('the wire held in the extrusion die over its whole length, so that it cannot bend aside'); }
    /* the size of the head: more or less metal. All five cases have to lie between the limits */
    for (const kind of ['flange', 'head']) {
      const l = all.filter((f) => f.size === kind); if (!l.length || !F.some((f) => f.size === kind)) continue; const hi = Math.max(...l.map((f) => f.hi)), lo = Math.min(...l.map((f) => f.lo)), { most: top, least } = l[0], now = part.moreMetal == null ? r2(100 * P.partVolumes(part).flashPct) : part.moreMetal, vol = P.partVolumes(part).vHeadTotal, slack = 0.15 * Math.min(1.5, top - least), d = hi > top ? top - slack - hi : lo < least ? least + slack - lo : 0, mean = (hi + lo) / 2;
      /* under a flat face the head spreads as the friction wants: when the cases lie too far apart, a pocket in the punch has to hold its diameter */
      if (kind === 'head' && !part.headPocket && flatHead(part) && hi - lo > 0.6 * (top - least)) { p.headPocket = true; p.moreMetal = POCKET; said.push(`head in a pocket of the punch, its insert split at the bottom, and ${-POCKET} % less metal than the net volume of the head: the pocket holds the diameter, its corner stays open for the rest`); continue; }
      if (kind === 'head' && part.headPocket) { const sign = hi > top ? -1 : 1, to = [0.5, 0.25, 0.12].map((q) => r2(now + sign * q)).find((q) => !tried.has(keyOf({ ...p, moreMetal: q, ...(Object.keys(p.fitMore).length ? {} : { fitMore: undefined }) }))); if (to !== undefined && !(hi > top && lo < least)) { p.moreMetal = to; said.push(`${to < now ? 'less' : 'more'} metal in the head: ${to} % over its net volume instead of ${now} %`); } continue; }
      /* change of diameter -> change of metal: a flange grows at its rim, a flat head everywhere */
      const by = kind === 'flange' ? (100 * Math.PI * mean * 1.35 * Math.max(0.5, part.flangeH) * (d / 2)) / vol : (200 * d) / mean, to = clamp(r2(now + by), -12, 8); if (Math.abs(to - now) >= 0.1) { p.moreMetal = to; said.push(`${to < now ? 'less' : 'more'} metal in the head: ${to > 0 ? '+' : ''}${to} % over its net volume instead of ${now > 0 ? '+' : ''}${now} %`); }
    }
    { const c = F.filter((f) => f.size === 'corners'); if (c.length && !F.some((f) => f.size === 'flange')) { const now = part.moreMetal == null ? r2(100 * P.partVolumes(part).flashPct) : part.moreMetal, to = clamp(now + 1.5, -12, 8); if (to !== now) { p.moreMetal = to; said.push(`more metal to fill the corners: ${to > 0 ? '+' : ''}${to} %`); } } }
    /* insert and ring of every kind of tool */
    for (const kind of ['extrude', 'cone', 'finish']) {
      const ins = most(all.filter((f) => f.tool === kind && f.part === 'insert'), 'v'), ring = most(all.filter((f) => f.tool === kind && f.part === 'ring'), 'v'), name = { extrude: 'extrusion die', cone: 'cone punch', finish: 'finish punch' }[kind], fit = p.fitMore[kind] || 1, tight = F.some((f) => f.tool === kind && f.part === 'insert'), weak = F.some((f) => f.tool === kind && f.part === 'ring'), wider = () => { const now = p.ringRatio || 2; if (now >= 3) return false; p.ringRatio = now < 2.5 ? 2.5 : 3; said.push(`thicker ring: outer diameter ${p.ringRatio} times the insert instead of ${now} times`); return true; };
      if (!tight && !weak) continue;
      if (tight && kind === 'finish' && part.headShape !== 'round' && !part.splitInsert) { p.splitInsert = true; said.push('hexagon insert split at the bottom of its cavity, closed by a pin of its own'); if (weak) wider(); continue; }
      if (weak && ins < 700) { const to = r2(clamp(fit * clamp(1080 / ring, 0.75, 0.95), 0.5, 1.6)); if (to < fit) { p.fitMore[kind] = to; said.push(`${name}: less interference (${Math.round(100 * to)} % of the rule)`); } continue; }
      if (weak && !(p.ringRatio > (part.ringRatio || 2)) && wider()) continue;
      if (tight && ring < 1080) { const to = r2(clamp(fit * clamp(1130 / Math.max(1, ring), 1.05, 1.25), 0.5, 1.6)); if (to > fit) { p.fitMore[kind] = to; said.push(`${name}: more interference (${Math.round(100 * to)} % of the rule)`); continue; } }
      if (tight && p.ringRatio > (part.ringRatio || 2)) continue;
      if (tight && wider()) continue;
      if (tight && kind === 'finish' && part.headPocket && p.moreMetal === part.moreMetal && part.moreMetal > -6) { p.moreMetal = r2(part.moreMetal - 0.5); said.push(`less metal in the head: ${p.moreMetal} % over its net volume, so that the corner of the pocket is filled less`); }
    }
    if (!Object.keys(p.fitMore).length) delete p.fitMore; if (!said.length || tried.has(keyOf(p))) return null; return { part: p, said };
  }

  const score = (cases) => cases.reduce((m, c) => m + (c.error ? 20 : c.rows.reduce((q, r) => q + (r.state === 'RISK' ? 10 : r.state === 'OPEN' ? 6 : r.state === 'WARN' ? 0.1 : 0), 0)), 0);
  /* press(part, ids) -> the cases judged. First the three that decide most, the other two only when those hold */
  const FIRST = ['hardmore', 'hardless', 'softmore'], REST = ['plan', 'softless'];
  async function search(part, press, opt = {}) {
    const tried = new Set(), log = []; let now = { ...part }, best = null; const o = { ...opt, ownWire: opt.ownWire === undefined ? Boolean(part.wireD) : opt.ownWire };
    for (let round = 1; round <= (opt.rounds || 8); round++) {
      tried.add(keyOf(now)); if (opt.say) opt.say(round, log); let cases = await press(now, FIRST); const held = (l) => l.every((c) => !c.error && !c.rows.some(bad)); let whole = false; if (held(cases)) { cases = [...cases, ...await press(now, REST)]; whole = true; }
      const s = score(cases) + (whole ? 0 : 1); if (!best || s < best.score) best = { part: now, cases, score: s, round }; if (whole && held(cases)) return { ...best, held: true, log };
      const n = next(now, cases, tried, o); if (!n) break; log.push({ round, said: n.said }); now = n.part;
    }
    return { ...best, held: false, log };
  }
  return { next, search, plans, keyOf, score, KEYS, FIRST, REST };
})();

if (typeof module !== 'undefined') module.exports = PlanSearch;
if (typeof window !== 'undefined') window.PlanSearch = PlanSearch;
