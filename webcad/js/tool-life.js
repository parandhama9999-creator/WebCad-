// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* How many blows a tool lasts, from what the calculation of the blow gave (forge-after.js):
 *   - cracking of a carbide insert: stress cycle at the worst place (fit only → full load) against a fatigue line
 *   - wear of the cavity: pressure × sliding way of the metal over every place of the tool, over all steps of the blow
 * Without a record of the user's own tools both are a wide band, never one number: fatigue lines of carbide are very flat (a tenth more stress is
 * about ten times less life), and wear factors in the literature differ by orders of magnitude. One recorded tool sets the band to the shop.
 * Pure (webcad/tests/tool-life.test.js). Millimetres, MPa. */
'use strict';

const ToolLife = (() => {
  /* trs: bending strength; s7: strength at 10 million blows, tension and pressure alike (R = -1). Tests of cemented carbides for cold forging: 45 to 55 % of the bending strength;
   * 15 % cobalt: about 1300 MPa at 10 million. Sources in docs/FEA-VALIDATION.md */
  const CARBIDE = { trs: 2600, s7: 1300, s7lo: 0.45 * 2600, s7hi: 0.55 * 2600, hv: 1200 };
  const WEAR = { k: 1e-6, spread: 10, limit: 0.05 };      // without unit; the factor used in a published study of hexagon flange nut tools, which calls it an assumption
  const LOAD = 0.15, OWN = 0.05, MOST = 1e8, LEAST = 1;    // spread of the stress: as calculated, and after a record of the same shop
  const good = (v) => Number.isFinite(v) && v > 0;

  /* stress of a cycle low → top as one number for tension and pressure alike: root of highest tension × half the range. Nothing without tension */
  const equal = (top, low) => (top > 0 ? Math.sqrt(top * Math.max(0, (top - Math.min(low, top)) / 2)) : 0);
  const slope = (trs, s7) => 7 / Math.log10(trs / s7);
  /* blows until a crack, straight line in logs through the bending strength at one blow and s7 at 10 million */
  function blows(eq, s7 = CARBIDE.s7, trs = CARBIDE.trs) {
    if (!(eq > 0)) return MOST; return Math.min(MOST, Math.max(LEAST, 1e7 * Math.pow(s7 / eq, slope(trs, s7))));
  }
  /* strength at 10 million that makes a tool with this stress last n blows, the bending strength kept in the same proportion */
  function strengthFrom(eq, n) { if (!good(eq) || !good(n)) return null; const q = CARBIDE.trs / CARBIDE.s7; return eq * Math.pow(n / 1e7, 1 / slope(q, 1)); }

  function crack(cycle, own) {
    if (!cycle || !(cycle.top > 0)) return null; const eq = equal(cycle.top, cycle.low), q = CARBIDE.trs / CARBIDE.s7, set = own && good(own.s7);
    const s = set ? [own.s7, own.s7, own.s7] : [CARBIDE.s7lo, CARBIDE.s7, CARBIDE.s7hi], d = set ? OWN : LOAD, n = [eq * (1 + d), eq, eq * (1 - d)].map((e, i) => blows(e, s[i], s[i] * q));
    return { eq, low: n[0], mid: n[1], high: n[2], own: Boolean(set) };
  }
  /* depth per blow at the worst place; work: pressure × way in MPa mm */
  const depth = (work, k = WEAR.k, hv = CARBIDE.hv) => (k * work) / (hv * 9.81);
  function wear(work, own, limit = WEAR.limit) {
    if (!good(work)) return null; const set = own && good(own.k), k = set ? own.k : WEAR.k, f = set ? 2 : WEAR.spread, n = (q) => Math.min(MOST, Math.max(LEAST, limit / depth(work, q)));
    return { perBlow: depth(work, k), limit, low: n(k * f), mid: n(k), high: n(k / f), own: Boolean(set) };
  }
  const factorFrom = (work, worn, n) => (good(work) && good(worn) && good(n) ? (worn * CARBIDE.hv * 9.81) / (work * n) : null);

  /* a crack at a stress far from every carbide strength was not made by the blows alone (edge, spark erosion, setting): it must not set the other tools */
  const FIT = [0.55 * CARBIDE.s7, 1.6 * CARBIDE.s7], fits = (s7) => good(s7) && s7 >= FIT[0] && s7 <= FIT[1];

  /* records of the shop: { eq, crackedAfter } and { work, worn, after }. Mean of the logarithms */
  function learn(records) {
    const mean = (l) => (l.length ? Math.exp(l.reduce((s, v) => s + Math.log(v), 0) / l.length) : null), R = Array.isArray(records) ? records : [];
    const s = R.map((r) => r && strengthFrom(+r.eq, +r.crackedAfter)).filter(fits), k = R.map((r) => r && factorFrom(+r.work, +r.worn, +r.after)).filter(good);
    return { s7: mean(s), k: mean(k), cracks: s.length, worn: k.length };
  }

  /* pressure × way on every place of a tool, over the steps of a blow. side 0: punch (moves with its rim), 1: die. Answers the highest, a mean of neighbours, and its place */
  function slide(run, side) {
    const cells = new Map(); let sum = 0, n = 0; for (const f of run.frames) for (const c of f.touch || []) if (c.slip && c.p[side] > 0) { sum += c.area; n++; } if (!n) return null; const h = 1.3 * Math.sqrt(sum / n);
    for (const f of run.frames) {
      if (!f.touch) continue; const b = f.body, N = b.nr + 1, S = N * (b.nz + 1), now = new Map(), lift = side === 0 ? f.rim || 0 : 0;
      for (const c of f.touch) { if (!(c.slip && c.p[side] > 0)) continue; const j = Math.floor(c.a / S), [r, z] = b.planes[j].p[c.a % S], key = `${j},${Math.round(r / h)},${Math.round((z - lift) / h)}`, o = now.get(key) || [0, 0, r, z - lift, j]; o[0] += (c.p[side] / c.area) * c.slip[side]; o[1]++; now.set(key, o); }
      for (const [k, o] of now) { const t = cells.get(k) || { w: 0, r: o[2], z: o[3], j: o[4] }; t.w += o[0] / o[1]; cells.set(k, t); }
    }
    let best = null; for (const [key, c] of cells) { const [j, a, b] = key.split(',').map(Number); let s = 0, m = 0; for (let x = -1; x < 2; x++) for (let y = -1; y < 2; y++) { const q = cells.get(`${j},${a + x},${b + y}`); if (q) { s += q.w; m++; } } const w = s / m; if (!best || w > best.work) best = { work: w, at: [c.r, c.z], plane: j }; }
    return best;
  }

  const round = (v) => { if (v >= MOST) return 'more than 100 million'; if (v < 10) return 'the first'; const p = 10 ** Math.floor(Math.log10(v)); return (Math.round(v / p) * p).toLocaleString('en-US'); };
  const span = (l) => (l.high < 10 ? 'only the first blows' : l.low >= MOST ? 'after more than 100 million blows' : `between ${l.low < 10 ? 'the first few' : round(l.low)} and ${round(l.high)} blows`);
  /* the lines of one tool for page and report. t: tool of forge-after.js, own: learn(...) */
  function told(t, own) {
    if (!t || t.why || t.kind === 'pin') return []; const c = crack(t.cycle, own), w = wear(t.slide && t.slide.work, own), rough = t.kind === 'heading' && !t.pocket, out = [];
    if (c) out.push([c.own ? (c.mid < 1e4 ? 'RISK' : c.mid < 1e5 ? 'WARN' : 'PASS') : c.high < 1e4 ? 'RISK' : '', `${t.name}: crack in the carbide ${span(c)}${c.own ? `${c.mid < 10 ? '' : `, about ${round(c.mid)}`}, set to your own tools` : ', from strength tests of carbide'}. Stress goes from ${Math.round(t.cycle.low / 10) * 10} to ${Math.round(t.cycle.top / 10) * 10} MPa in every blow.${rough ? ' Rough: the pressure on the bore is assumed.' : ''}`]);
    if (w) out.push(['', `${t.name}: ${w.limit} mm worn off ${span(w)}${w.own ? `, about ${round(w.mid)}, set to your own tools` : ', with a wear factor from the literature'}; fastest at Ø${(2 * t.slide.at[0]).toFixed(1)}${['extrude', 'heading'].includes(t.kind) || t.sliding ? '' : `, ${Math.max(0, t.slide.at[1]).toFixed(1)} deep`}. Without coating.`]);
    return out;
  }
  /* the records stay on this computer */
  const KEY = 'cadoraToolRecords', store = () => { try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch (e) { return null; } };
  function records() { try { const l = JSON.parse((store() && store().getItem(KEY)) || '[]'); return Array.isArray(l) ? l.filter((r) => r && typeof r === 'object').slice(-200) : []; } catch (e) { return []; } }
  function record(t, { crackedAfter, worn, after }) {
    const cracked = good(crackedAfter) && t.cycle && good(t.cycle.eq); if (cracked && !fits(strengthFrom(t.cycle.eq, crackedAfter))) return 'odd';
    const r = { date: new Date().toISOString().slice(0, 10), tool: String(t.name || '').slice(0, 60) }; if (cracked) Object.assign(r, { eq: t.cycle.eq, crackedAfter }); if (good(worn) && good(after) && t.slide && good(t.slide.work)) Object.assign(r, { work: t.slide.work, worn, after });
    if (!r.eq && !r.work) return 'empty'; try { store().setItem(KEY, JSON.stringify([...records(), r].slice(-200))); return ''; } catch (e) { return 'full'; }
  }
  function forget() { try { store().removeItem(KEY); } catch (e) { /* nothing kept */ } }
  const mine = () => learn(records());
  const note = (own) => (own && (own.s7 || own.k) ? `Tool life is set to your own records: ${own.cracks} cracked, ${own.worn} worn tool(s). It holds for the same carbide, surface and lubricant.` : 'Tool life without a record of your own tools is only a wide band, not a promise. Enter how many parts a tool of yours made until it cracked or how much it wore, then the band becomes narrow.');
  return { CARBIDE, WEAR, equal, blows, strengthFrom, fits, crack, wear, depth, factorFrom, learn, slide, told, note, round, span, records, record, forget, mine };
})();
if (typeof module !== 'undefined') module.exports = ToolLife;
if (typeof window !== 'undefined') window.ToolLife = ToolLife;
if (typeof self !== 'undefined') self.ToolLife = ToolLife;
