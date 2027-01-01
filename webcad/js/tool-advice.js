// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Where tools and part fail first, and what makes the tools last longer, from a pressed blow (forge-after.js, tool-life.js):
 *   - study: one tool is calculated again with an earlier stop, a larger corner radius and a tighter fit; how its stress grows over the stroke
 *   - weak: all tools and the part in the order in which they give up, each with place, kind of failure and what helps
 * The pressures of the metal are the same in every variant: a variant says in which direction and roughly how much, not an exact life.
 * Pure (webcad/tests/tool-advice.test.js). Millimetres, MPa. */
'use strict';

const ToolAdvice = (() => {
  const load = (g, f) => { if (typeof window !== 'undefined' && window[g]) return window[g]; try { if (typeof require !== 'undefined') return require(f); } catch (e) { /* not there */ } return null; };
  const After = () => load('ForgeAfter', './forge-after.js'), Life = () => load('ToolLife', './tool-life.js');
  const EARLY = 0.95, RADIUS = 1.5, FIT = 1.25, RING = 1200, HIGH = 0.72;
  const mid = (c) => { const q = c && Life().crack(c); return q ? q.mid : Life().blows(0); };

  /* variants of one tool; base: what toolStress gave for it as planned. Answers [{ kind, by, tension, ring, times }], times: crack life against the plan */
  function study(t, b, T, run, base) {
    if (!base || base.why || !base.cycle || ['pin', 'heading'].includes(t.kind)) return []; const now = mid(base.cycle), out = [], put = (kind, by, s) => { if (s && !s.why && s.cycle) out.push({ kind, by, tension: s.full.insert.tension, ring: s.full.ring.mises, times: mid(s.cycle) / now }); };
    if (base.cycleSoon && base.kNearly < 0.97 * base.kN) out.push({ kind: 'stop', by: (1 - EARLY) * run.stroke, tension: base.soon.insert.tension, ring: base.soon.ring.mises, times: mid(base.cycleSoon) / now });
    const again = (tool, opt) => { try { return After().toolStress(tool, b, T, run, opt); } catch (e) { return null; } };
    if (base.corner) put('radius', RADIUS * base.corner, again(t, { R0: RADIUS * base.corner }));
    if (t.fitRadius > 0) put('fit', 2 * FIT * t.fitRadius, again({ ...t, fitRadius: FIT * t.fitRadius }, {}));
    return out;
  }
  /* wear until an earlier stop against the whole stroke */
  function wearStop(run, side) { const L = Life(), all = L.slide(run, side), cut = L.slide({ ...run, frames: run.frames.filter((f) => f.way <= EARLY * run.stroke) }, side); return all && cut && cut.work > 0 ? all.work / cut.work : null; }

  const ten = (v) => `${Math.round(v / 10) * 10}`, times = (x) => (x >= 100 ? 'more than 100 times' : `about ${x >= 10 ? Math.round(x / 5) * 5 : x.toFixed(1)} times`);
  const place = (r, z, deep) => `Ø${(2 * r).toFixed(1)}${deep ? `, ${Math.max(0, z).toFixed(1)} deep` : ''}`;
  /* the highest value of a field in the metal and where: [value, r, z] */
  function peak(body, key) { let m = null; for (const pl of body.planes) (pl[key] || []).forEach((v, i) => { if (!m || v > m[0]) m = [v, pl.p[i][0], pl.p[i][1]]; }); return m; }

  function crackHelp(t) {
    const good = [], not = []; for (const v of t.tries || []) {
      const what = v.kind === 'stop' ? `stop ${v.by.toFixed(2)} mm earlier` : v.kind === 'radius' ? `corner radius R${v.by.toFixed(2)} instead of R${t.corner.toFixed(2)}` : `tighter fit of the ring, ${v.by.toFixed(3)} mm on the diameter`;
      if (v.kind === 'fit' && v.ring > RING) not.push(`${what}: the ring would yield (${ten(v.ring)} MPa)`); else if (v.times >= 1.3) good.push([v.times, `${what}: crack life ${times(v.times)} as long, ${ten(v.tension)} MPa`]); else not.push(`${what}: hardly any gain`);
    }
    const limit = After().ASSUMED.tension, top = t.full.insert.tension, best = Math.min(top, ...(t.tries || []).filter((v) => !(v.kind === 'fit' && v.ring > RING)).map((v) => v.tension));
    const more = top > limit && best > limit ? ['none of these alone brings it below ' + limit + ' MPa: leave the corner of the head less filled, split the insert at this place, or give the head one more blow'] : [];
    return { help: [...good.sort((a, b) => b[0] - a[0]).map((q) => q[1]), ...more], not };
  }
  /* everything that can give up, the first one first. Answers [{ state, part, name, where, what, when, help: [], not: [], tool, at }] */
  function weak(a, sim, own) {
    const L = Life(), out = [], known = own === undefined ? L.mine() : own, grow = (t) => { const g = t.grow || [], e = g.reduce((m, q) => (!m || q[1] > m[1] ? q : m), null), h = e && g.filter((q) => q[0] <= e[0] - 0.15).pop(); return e && h ? `${ten(h[1])} MPa at ${Math.round(100 * h[0])}% of the stroke, ${ten(e[1])} at ${e[0] > 0.995 ? 'the end' : `${Math.round(100 * e[0])}%, where the load is highest`}` : ''; };
    a.tools.forEach((t, tool) => {
      if (t.why) return;
      if (t.kind === 'pin') {
        const limit = t.limit || After().ASSUMED.pinComp, over = t.compMPa / limit, safe = (t.grow || []).filter((q) => q[1] <= limit).pop(), help = []; if (over > 1 && t.push) help.push('less friction, a thinner wire or a smaller reduction'); else if (over > 1) { if (safe && safe[0] > 0.5) help.push(`stop at ${Math.floor(100 * safe[0])}% of the stroke (${((1 - safe[0]) * t.stroke).toFixed(2)} mm earlier, the socket is less deep by as much): the pin stays below ${limit} MPa`, 'the steep rise at the end comes from the full die: a little less wire, or a pin that is a little longer, so that the punch stops before the die is full'); else help.push('annealed or softer wire, a less deep recess, or a pilot hole in the blow before: an earlier stop alone is not enough'); }
        if (over > 0.75) help.push('powder steel for the pin, polished along its length, and the largest radius at its foot that the part allows');
        out.push({ state: over > 1 || (t.sfBuckle && t.sfBuckle < 1.2) ? 'RISK' : over > 0.75 ? 'WARN' : 'PASS', blows: over > 1 ? 1 : 3e6 / over ** 12, name: t.name, where: t.push ? 'the whole punch' : 'the whole pin, most at its foot', what: `pressure ${ten(t.compMPa)} of ${limit} MPa${over > 1 ? ': it is pressed short or breaks' : ''}`, when: grow(t), help, not: [], tool, at: null }); return;
      }
      const deep = !['extrude', 'heading'].includes(t.kind) && !t.sliding, c = L.crack(t.cycle, known), w = L.wear(t.slide && t.slide.work, known);
      if (c && (c.mid < L.blows(0) || t.full.insert.tension > 0.7 * After().ASSUMED.tension)) { const h = crackHelp(t); out.push({ state: After().state(t) === 'RISK' || c.mid < 1e4 ? 'RISK' : After().state(t) === 'WARN' || c.mid < 1e6 ? 'WARN' : 'PASS', blows: c.mid, name: t.name, where: place(...t.cycle.at, deep), what: `tension ${ten(t.full.insert.tension)} of ${After().ASSUMED.tension} MPa: crack in the carbide ${L.span(c)}`, when: grow(t), ...h, tool, at: t.cycle.at }); }
      if (w) { const help = [...(t.wearStop > 1.15 ? [`stop 5% earlier: wears ${times(t.wearStop)} slower at this place`] : []), 'coating, polished surface and better lubrication: how much they give only a trial shows']; out.push({ state: w.mid < 1e5 ? 'WARN' : 'PASS', blows: w.mid, name: t.name, where: place(...t.slide.at, deep), what: `wear of ${w.limit} mm, ${L.span(w)}`, when: '', help, not: [], tool, at: t.slide.at }); }
    });
    const last = sim && sim.runs && sim.runs[sim.runs.length - 1], d = a.damage, e = last && last.body && peak(last.body, 'e'), cl = last && last.body && peak(last.body, 'cl');
    if (d && cl && d.ccrit > 0) out.push({ part: true, state: d.status, blows: d.ratio >= 1 ? 1 : Infinity, name: 'Part', where: `${place(cl[1])}, ${cl[2].toFixed(1)} above the seat`, what: `crack in the metal: ${Math.round(100 * d.ratio)}% of the limit of the wire`, when: '', help: d.ratio >= HIGH ? ['anneal the wire or anneal between the blows', 'less upsetting in one blow: one more preform'] : [], not: [], at: [cl[1], cl[2]] });
    if (e) out.push({ part: true, state: '', blows: Infinity, name: 'Part', where: `${place(e[1])}, ${e[2].toFixed(1)} above the seat`, what: `highest plastic strain ${e[0].toFixed(2)}: the metal is hardest here`, when: '', help: [], not: [], at: [e[1], e[2]] });
    const order = { RISK: 0, WARN: 1, PASS: 2, '': 3 }; return out.sort((x, y) => order[x.state] - order[y.state] || x.blows - y.blows).map((q, i) => ({ ...q, no: i + 1 }));
  }
  const line = (q) => `${q.no}. ${q.name}, ${q.where}: ${q.what}.${q.when ? ` Grows from ${q.when}.` : ''}${q.help.length ? ` What helps: ${q.help.join('; ')}.` : ''}${q.not.length ? ` Tried without use: ${q.not.join('; ')}.` : ''}`;
  const NOTE = 'The order, the places and the direction of each measure come from the calculation. The gains are worked out with the same pressures of the metal and the flat fatigue line of carbide, so they are rough: try one change at a time. Not proven with real tools.';

  /* how the stress of every tool grows over its blow, in percent of the limit taken for it */
  const COLOURS = ['#2563eb', '#ea580c', '#0f766e', '#9333ea', '#be123c', '#475569'];
  function paintGrowth(cv, a) {
    const l = a.tools.filter((t) => !t.why && t.grow && t.grow.length > 1), A = After().ASSUMED, g = cv.getContext('2d'), w = cv.width, rows = Math.ceil(l.length / 2), T = 30 + 16 * rows, h = T + 210; cv.height = h; const share = (t, v) => (100 * v) / (t.kind === 'pin' ? t.limit || A.pinComp : A.tension), raw = Math.max(110, ...l.flatMap((t) => t.grow.map((q) => share(t, q[1])))), top = raw > 250 ? 250 : Math.ceil(raw / 25) * 25, L = 46, R = w - 16, B = h - 36, X = (x) => L + x * (R - L), Y = (v) => B - (Math.min(v, top) / top) * (B - T);
    g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.fillStyle = '#111'; g.textAlign = 'left'; g.font = 'bold 12px system-ui'; g.fillText('Stress of the tools over the stroke, % of the limit taken for each', 8, 16); g.font = '11px system-ui';
    l.forEach((t, i) => { const x = 8 + (i % 2) * (w / 2), y = 30 + 16 * Math.floor(i / 2); g.fillStyle = COLOURS[i % 6]; g.fillRect(x, y - 1, 14, 3); g.fillStyle = '#334155'; g.fillText(`${t.name}${t.kind === 'pin' ? ' (pressure)' : ' (tension)'}: ${Math.round(share(t, Math.max(...t.grow.map((q) => q[1]))))}% at the highest`, x + 20, y + 4); });
    const step = top > 125 ? 50 : 25; g.lineWidth = 1; g.textAlign = 'right'; for (let v = 0; v <= top; v += step) { g.strokeStyle = '#e2e8f0'; g.beginPath(); g.moveTo(L, Y(v)); g.lineTo(R, Y(v)); g.stroke(); g.fillStyle = '#475569'; g.fillText(`${v}`, L - 6, Y(v) + 4); }
    g.strokeStyle = '#b91c1c'; g.setLineDash([6, 4]); g.beginPath(); g.moveTo(L, Y(100)); g.lineTo(R, Y(100)); g.stroke(); g.setLineDash([]); g.fillStyle = '#b91c1c'; g.textAlign = 'left'; g.fillText('limit', L + 4, Y(100) - 4); g.fillStyle = '#475569'; g.textAlign = 'center'; for (let q = 0; q <= 100; q += 20) g.fillText(`${q}`, X(q / 100), B + 14); g.fillText('stroke of its own blow, %', (L + R) / 2, h - 6);
    l.forEach((t, i) => { g.strokeStyle = COLOURS[i % 6]; g.lineWidth = 2; g.lineJoin = 'round'; g.beginPath(); t.grow.forEach((q, n) => (n ? g.lineTo(X(q[0]), Y(share(t, q[1]))) : g.moveTo(X(q[0]), Y(share(t, q[1]))))); g.stroke(); const e = t.grow[t.grow.length - 1]; if (share(t, e[1]) > top) { g.fillStyle = COLOURS[i % 6]; g.textAlign = 'right'; g.fillText(`▲ ${Math.round(share(t, e[1]))}%`, R - 2, T + 10 + 13 * i); } });
  }
  return { study, wearStop, weak, line, peak, paintGrowth, NOTE, EARLY, RADIUS, FIT };
})();
if (typeof module !== 'undefined') module.exports = ToolAdvice;
if (typeof window !== 'undefined') window.ToolAdvice = ToolAdvice;
if (typeof self !== 'undefined') self.ToolAdvice = ToolAdvice;
