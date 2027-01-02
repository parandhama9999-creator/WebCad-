// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Does a plan still work when wire, friction and cut length are not as planned? (pure JS, no DOM)
 *   - spread(job, in): the range of wire strength, friction and metal volume, from what the user gave or from usual values
 *   - cases(job, s): the plan itself and the four corners of that range. The TOOLS STAY AS DRAWN, only the wire and the friction change
 *   - judge(sim, job, want): every limit of one pressed case -> [state, what, how much, of what, station]
 *   - gate(list, facts): the worst of all cases and what is still missing -> ready or NOT RELEASED, with reasons
 * Corners show the worst case when the answer rises or falls steadily within the range; they are no statistics.
 * "Ready for a trial" is a statement about the calculation, never about the press. */
'use strict';

const RobustCheck = (() => {
  const load = (name, file) => { if (typeof window !== 'undefined' && window[name]) return window[name]; try { if (typeof require !== 'undefined') return require(file); } catch (e) { /* browser */ } return null; };
  const FT = () => load('ForgeTools', './forge-tools.js'), PTF = () => load('PartToForge', './part-to-forge.js'), After = () => load('ForgeAfter', './forge-after.js'), Head = () => load('FeaHead', './fea-head.js');
  const val = (v) => { const x = Number(String(v == null ? '' : v).trim().replace(',', '.')); return Number.isFinite(x) ? x : 0; }, clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v)), RANK = { PASS: 0, '': 0, WARN: 1, OPEN: 2, RISK: 3 };
  const TENSILE = (m) => (m.uts > 0 ? m.uts : m.K * Math.pow(m.n / Math.E, m.n));      // tensile strength that belongs to the curve K e^n
  /* ISO 2768-m, the general tolerance when the drawing of the part gives none */
  const general = (d) => (d <= 6 ? 0.1 : d <= 30 ? 0.2 : d <= 120 ? 0.3 : 0.5);

  function spread(job, give = {}) {
    const m = job.mat && job.mat.K ? job.mat : Head().metal(job.matKey), base = job.kFactor > 0 ? job.kFactor : 1, Rm = TENSILE(m), a = val(give.rmFrom), b = val(give.rmTo), cert = a > 0 && b >= a && a > 0.3 * Rm && b < 3 * Rm;
    /* a factor from trials already stands for the wire of those trials: the certificate then gives only the range */
    const mid = base !== 1 ? (a + b) / 2 : Rm, mu = val(job.friction) || 0.08, f0 = val(give.muFrom) || 0.7 * mu, f1 = val(give.muTo) || 1.5 * mu, dD = give.dD === '' || give.dD == null ? 0.03 : Math.abs(val(give.dD)), dL = give.dL === '' || give.dL == null ? 0.1 : Math.abs(val(give.dL)), size = job.head ? Math.max(job.head.size || 0, job.head.corner || 0) : job.d;
    return { cert, odd: (a > 0 || b > 0) && !cert, tensile: cert ? [a, b] : [0.9 * Rm * base, 1.1 * Rm * base], k: cert ? [base * (a / mid), base * (b / mid)] : [0.9 * base, 1.1 * base], mu: [clamp(Math.min(f0, mu), 0.01, 0.4), clamp(Math.max(f1, mu), 0.01, 0.4)], dD, dL, head: val(give.head) > 0 ? val(give.head) : general(size), ownHead: val(give.head) > 0 };
  }
  /* the same tools with another wire. part of the metal: of the whole cut piece, and all of it lands in the head, for the shank is given by its die */
  function other(job, k, mu, more, cut) {
    const add = cut > 0 ? cut : job.volume, V = job.volume + more * add, up = V / job.volume;
    return { ...job, kFactor: k, friction: mu, volume: V, h: job.h * up, blows: job.blows.map((b) => (b.kind === 'extrude' ? { ...b, long: b.long + (more * add) / ((Math.PI / 4) * b.from ** 2) } : b.sliding ? { ...b, high: b.high * up } : b)) };
  }
  function cases(job, s, cut = {}) {
    const L = cut.length > 0 ? cut.length : job.h, d = cut.d > 0 ? cut.d : job.d, more = (2 * s.dD) / d + s.dL / L, v = (Math.PI / 4) * d * d * L, k0 = job.kFactor > 0 ? job.kFactor : 1, c = (id, name, k, mu, m) => ({ id, name, k, mu, more: m, job: { ...other(job, k, mu, m, v), quick: true } });
    return [{ id: 'plan', name: 'As planned', k: k0, mu: job.friction, more: 0, job }, c('hardmore', 'Hard wire, much rubbing, most metal', s.k[1], s.mu[1], more), c('hardless', 'Hard wire, much rubbing, least metal', s.k[1], s.mu[1], -more), c('softmore', 'Soft wire, little rubbing, most metal', s.k[0], s.mu[0], more), c('softless', 'Soft wire, little rubbing, least metal', s.k[0], s.mu[0], -more)];
  }

  const widest = (sim) => { const b = sim.runs[sim.runs.length - 1].body; return b.planes.map((p) => 2 * Math.max(...p.p.map((q) => q[0]))); };
  /* want: { part, head (tolerance +-) } */
  function judge(sim, job, want) {
    const out = [], put = (state, what, has, of, at = '', fact = null) => out.push({ state, what, has, of, at, ...(fact ? { fact } : {}) }), r0 = (v) => String(Math.round(v)), A = After(), part = want.part;
    for (const r of sim.runs) if (!(r.reached > 0.999)) put('RISK', `${r.name} stops before its end`, `${r0(100 * r.reached)} %`, '100 %', r.station, { stop: r.kind });
    const most = sim.runs.reduce((m, r) => (r.peak > m.peak ? r : m), { peak: 0 }); if (job.press > 0) put(most.peak > job.press ? 'RISK' : most.peak > 0.75 * job.press ? 'WARN' : 'PASS', 'Load on the press', `${r0(most.peak)} kN`, `${r0(job.press)} kN`, most.station, { press: most.peak });
    const skin = part.recess && PTF() && PTF().recessWall ? PTF().recessWall(part) : null; if (skin) put(skin.wall < skin.least ? 'RISK' : skin.wall < 1.2 * skin.least ? 'WARN' : 'PASS', 'Metal left round the recess', skin.through ? 'breaks through' : `${skin.wall.toFixed(2)} mm`, `${skin.least.toFixed(2)} mm or more`);
    if (!sim.done) { put('OPEN', 'Finished shape', 'not reached', 'the whole part'); return out; }
    const F = widest(sim), q = job.head, s = sim.size;
    if (q.hex && s && !job.recess) { const need = part.headShape === 'bihex' ? 0.97 * s.cavity : 1.106 * part.headD; put(s.corners >= need ? 'PASS' : 'RISK', 'Width over the corners', `${s.corners.toFixed(2)} mm`, `${need.toFixed(2)} mm or more`, q.station, { size: 'corners', v: s.corners, least: need });
      const e = FT() && part.headShape !== 'bihex' && FT().cornerFill(sim, job, need); if (e) put(e.full < 0.95 * e.high ? 'RISK' : e.sure < 0.9 * e.high ? 'WARN' : 'PASS', 'Corners full over their height', `${e.full.toFixed(2)} mm${e.sure < 0.9 * e.high ? ` (certain: ${e.sure.toFixed(2)} mm, look at the corners in the trial)` : ''}`, `${(0.95 * e.high).toFixed(2)} of ${e.high.toFixed(2)} mm or more`, q.station, { size: 'corners', fill: true, v: e.full, least: 0.95 * e.high }); }
    else if (q.hex && s) put('OPEN', 'Width over the corners after the recess', 'not measured', 'the drawing of the part', q.station);
    if (part.flangeD > part.headD && part.flangeH > 0) { const lo = Math.min(...F), hi = Math.max(...F), least = 0.88 * part.flangeD; put(lo < least || hi > part.flangeD + want.head ? 'RISK' : 'PASS', 'Flange', `Ø${lo.toFixed(2)} to Ø${hi.toFixed(2)}`, `Ø${least.toFixed(2)} to Ø${(part.flangeD + want.head).toFixed(2)}`, q.station, { size: 'flange', lo, hi, least, most: part.flangeD + want.head }); }
    else if (!q.hex) { const D = part.outline ? 2 * Math.max(...part.outline.map((p) => p[0])) : part.headD, hi = Math.max(...F), lo = Math.min(...F); put(Math.abs(hi - D) > want.head || Math.abs(lo - D) > want.head ? 'RISK' : 'PASS', 'Head diameter', hi - lo > 0.05 ? `Ø${lo.toFixed(2)} to ${hi.toFixed(2)}` : `Ø${hi.toFixed(2)}`, `Ø${D.toFixed(2)} ± ${want.head}`, q.station, { size: 'head', lo, hi, least: D - want.head, most: D + want.head }); }
    put(Math.abs(sim.lost) > 0.02 ? 'OPEN' : 'PASS', 'Metal kept by the calculation', `${(100 * (1 - sim.lost)).toFixed(1)} %`, '98 to 102 %');
    const a = sim.after; if (!a) { put('OPEN', 'Stress in the tools', 'not worked out', ''); return out; }
    for (const t of a.tools) {
      const at = t.station || (job.tools.find((x) => x.name === t.name && x.kind === t.kind) || {}).station || ''; if (t.why) { put('OPEN', `${t.name}: stress`, `not worked out (${t.why})`, '', at); continue; } const st = A.state(t);
      if (t.kind === 'pin') put(st, `${t.name}: compression`, `${r0(t.compMPa)} MPa`, `${t.limit || A.ASSUMED.pinComp} MPa`, at, { tool: t.push ? 'push' : 'pin', v: t.compMPa }); else { const ten = t.full.insert.tension, ring = t.full.ring.mises, over = (v, l, w) => (v > l ? (t.kind === 'heading' && !t.pocket ? 'WARN' : 'RISK') : v > w ? 'WARN' : 'PASS'); put(over(ten, A.ASSUMED.tension, 300), `${t.name}: tension in the carbide`, `${r0(ten)} MPa`, `${A.ASSUMED.tension} MPa`, at, { tool: t.kind, part: 'insert', v: ten, mate: ring }); put(over(ring, A.ASSUMED.ringYield, A.ASSUMED.ringYield / 1.1), `${t.name}: ring`, `${r0(ring)} MPa`, `${A.ASSUMED.ringYield} MPa`, at, { tool: t.kind, part: 'ring', v: ring, mate: ten }); if (t.split) put(t.padMPa > A.ASSUMED.pinComp ? 'RISK' : t.padMPa > 1800 ? 'WARN' : 'PASS', `${t.name}: ${t.kind === 'heading' ? 'lower insert, pressure on its face' : 'pin that closes the cavity, compression'}`, `${r0(t.padMPa)} MPa`, `${A.ASSUMED.pinComp} MPa`, at, { tool: 'pad', v: t.padMPa }); }
    }
    for (const t of job.tools) if (!['heading'].includes(t.kind) && !a.tools.some((x) => x.name === t.name)) put('OPEN', `${t.name}: stress`, 'not worked out', '', t.station);
    put(a.damage.status, 'Cracks in the metal', `${r0(100 * a.damage.ratio)} %`, '100 % of the limit', '', { crack: a.damage.ratio }); for (const f of a.folds) put(f.status, `${f.name}: folds`, f.gap ? 'the edge lies on itself' : `turned in by ${r0(f.deg)}°`, '60° or less', '', { fold: true });
    if (a.buckling) put(a.buckling.status, 'Bending aside', `${a.buckling.ratio} Ø free`, `${a.buckling.limit} Ø`, '', { bend: a.buckling.ratio, ...(a.buckling.column ? { column: true } : {}) }); return out;
  }

  /* list: [{ id, name, rows } | { id, name, error }]. facts: { cert, violations, left, slack, warm } */
  function gate(list, facts = {}) {
    const by = new Map(), reasons = [], notes = []; for (const c of list) { if (c.error) { reasons.push(`${c.name}: the calculation failed (${c.error})`); continue; } for (const r of c.rows) { const key = `${r.what.replace(/ stops before its end$/, ': end of the stroke')}|${r.at}`, o = by.get(key); if (!o || RANK[r.state] > RANK[o.state] || (RANK[r.state] === RANK[o.state] && heavier(r, o))) by.set(key, { ...r, from: c.name }); } }
    const rows = [...by.values()].sort((a, b) => RANK[b.state] - RANK[a.state]); if (list.length < 5) reasons.push(`only ${list.length} of 5 cases were calculated`);
    for (const r of rows) { const t = `${r.at ? `station ${r.at}, ` : ''}${r.what}: ${r.has}${r.of ? `, limit ${r.of}` : ''} (${r.from.toLowerCase()})`; if (r.state === 'RISK' || r.state === 'OPEN') reasons.push(t); else if (r.state === 'WARN') notes.push(t); }
    if (!facts.cert) reasons.push('no tensile strength from the wire certificate was entered'); for (const q of facts.left || []) reasons.push(`not in the plan: ${q}`); for (const q of facts.slack || []) notes.push(q);
    return { ready: !reasons.length, rows, reasons, notes };
  }
  const first = (t) => { const m = String(t).match(/-?\d+(\.\d+)?/); return m ? Number(m[0]) : 0; }, heavier = (r, o) => (/[Cc]orners|Flange|kept|diameter/.test(r.what) ? Math.abs(first(r.has) - first(r.of)) * (/[Cc]orners|Flange/.test(r.what) ? -1 : 1) > Math.abs(first(o.has) - first(o.of)) * (/[Cc]orners|Flange/.test(r.what) ? -1 : 1) : first(r.has) > first(o.has));
  /* the line on every sheet */
  const stamp = (g, date = '') => (!g ? 'NOT RELEASED: THE LIMITS WERE NOT CHECKED.' : g.ready ? `READY FOR A TRIAL BY CALCULATION${date ? `, ${date}` : ''}. NOT PROVEN ON THE PRESS.` : `NOT RELEASED: ${g.reasons.length} POINT${g.reasons.length > 1 ? 'S' : ''} OPEN IN THE CHECK OF THE LIMITS.`);
  const isStamp = (t) => /^(NOT RELEASED: |READY FOR A TRIAL BY CALCULATION)/.test(t || '');
  const NOT = 'Not covered: cutting the wire, thread rolling, heat treatment, setting of the press, wear and breakage of tools by time. The tools are the same in all cases. Limits of the tool materials are usual values. First-time-right still needs one trial: measure its loads and sizes and compare.';
  return { spread, cases, judge, gate, stamp, isStamp, general, NOT };
})();

if (typeof module !== 'undefined') module.exports = RobustCheck;
if (typeof window !== 'undefined') window.RobustCheck = RobustCheck;
