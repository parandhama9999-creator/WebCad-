// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* The drawings of a forging plan (part-to-forge.js) as Cadora objects in millimetres:
 *   - sequence(res): every station side by side with sizes, centre lines, load, volume, the head from above, a title block
 *   - layout(res): the tools of every station closed round the metal, with item numbers and a parts list
 *   - details(res): every tool by itself with its sizes (forge-tools.js), in a frame
 * All sizes come from the plan. Pure (webcad/tests/stage-sheet.test.js). */
'use strict';

const StageSheet = (() => {
  const load = (g, f) => { if (typeof window !== 'undefined' && window[g]) return window[g]; try { if (typeof require !== 'undefined') return require(f); } catch (e) { /* not there */ } return null; };
  const FT = () => load('ForgeTools', './forge-tools.js'), PTF = () => load('PartToForge', './part-to-forge.js');
  const r2 = (v) => +v.toFixed(2), tan = (a) => Math.tan((a * Math.PI) / 180), HALF = 15, sum = (l, f) => l.reduce((m, q) => m + f(q), 0);
  const say = (s) => String(s).replace(/Ø/g, '%%c').replace(/°/g, '%%d');

  /* letters of 2.5 mm suit a head of about 14 mm; the drawing stays in real size, so smaller parts get smaller letters */
  const SIZES = [0.35, 0.5, 0.7, 1, 1.4, 2, 2.8, 4, 5.6, 8];
  const letters = (part) => { const d = Math.max(part.headD, part.flangeD, part.shankD) / 14; return SIZES.reduce((m, q) => (Math.abs(Math.log(q / d)) < Math.abs(Math.log(m / d)) ? q : m)); };
  const styleOf = (k) => (k === 1 ? 'FORGE' : `FORGE-${k}`);

  /* ---------------- the metal of one station ---------------- */
  /* shoulder left by an extrusion die between two pieces: a cone, placed so that no metal is won or lost. up, down: how much it takes from the piece above and below */
  function shoulder(a, b, angle = HALF) { if (!(a.d > b.d + 0.01)) return null; const h = (a.d - b.d) / 2 / tan(angle), up = (h * (a.d ** 2 + a.d * b.d + b.d ** 2) / 3 - h * b.d ** 2) / (a.d ** 2 - b.d ** 2), down = h - up; return up < 0.95 * a.l && down < 0.95 * b.l ? { h, up, down } : null; }
  /* pieces from the top down: corner points [r, y] and the straight pieces { d, top, low } */
  function shank(segs, y0, angle) {
    const pts = [], flat = []; let y = y0; segs.forEach((g, i) => { const a = i && shoulder(segs[i - 1], g, angle), b = segs[i + 1] && shoulder(g, segs[i + 1], angle), top = y - (a ? a.down : 0), low = y - g.l + (b ? b.up : 0); pts.push([g.d / 2, top], [g.d / 2, low]); flat.push({ d: g.d, top, low }); y -= g.l; }); return { pts, flat };
  }
  const recessCut = (part) => (part.recess ? part.recessVolMm3 / (part.headShape === 'hex' ? (Math.sqrt(3) / 2) * part.headD ** 2 : (Math.PI / 4) * (part.outline ? 2 * Math.max(...part.outline.map((q) => q[0])) : part.headD) ** 2) : 0);
  /* the head above its seat, [r, z] from the seat to the axis; a hexagon is seen across its corners */
  const called = (s, part) => (s.kind === 'finish' && FT() && (FT().sunkSocket(part) || FT().socketed(part)) ? 'PREFORM OF THE HEAD' : s.name.toUpperCase());      // the head gets its form only with its recess
  function headLine(s, part) {
    if (s.kind === 'preform') return s.cone ? [[s.cone.big / 2, 0], [s.cone.small / 2, s.cone.h], [0, s.cone.h]] : [[s.d / 2, 0], [s.d / 2, s.h], [0, s.h]];
    if (s.kind === 'finish' && FT() && FT().socketed(part)) { const W = part.outline ? Math.max(...part.outline.map((q) => q[0])) : part.headD / 2, g = s.segs[0], p = FT().preHead(W, (Math.PI / 4) * g.d * g.d * g.l, part.recess), h = p.high - (0.055 * Math.PI * g.d * g.d * g.l) / 4 / (Math.PI * p.R * p.R); return [[p.R, 0], [p.R, h - p.chamfer], [p.R - p.chamfer, h], ...(p.dent ? [[p.dent.a, h], [0, h - p.dent.d]] : [[0, h]])]; }
    if (s.kind === 'finish' && FT() && FT().sunkSocket(part)) { const g = s.segs[0]; return FT().preSunk(part, (Math.PI / 4) * g.d * g.d * g.l).line; }
    const dome = s.kind === 'finish' && FT() && FT().preDome(part); if (dome) return [...dome, [0, dome[dome.length - 1][1]]];
    const cut = s.kind === 'finish' ? recessCut(part) : 0, hex = part.headShape === 'hex';
    if (!hex && part.outline) { const all = part.outline, W = Math.max(...all.map((q) => q[0])), last = all.length - 1 - all.slice().reverse().findIndex((q) => q[0] > W - 2e-3), o = all.map(([r, z], i) => [r, i >= last ? Math.max(z - cut, 0) : z]); if (o[o.length - 1][0] > 1e-3) o.push([0, o[o.length - 1][1]]); return o; }
    const R = hex ? part.headD / Math.sqrt(3) : part.headD / 2, wide = part.flangeD > part.headD && part.flangeH > 0, F = part.flangeD / 2, o = wide ? [[F, 0], [F, part.flangeH]] : [[R, 0]], foot = wide ? part.flangeH + (F > R ? (F - R) * tan(part.flangeConeDeg || 0) : 0) : 0, H = (wide ? part.flangeH : 0) + part.headH - cut;
    if (wide) o.push([Math.min(R, F), foot]); if (hex) { const t = 0.475 * part.headD, c = (R - t) * tan(30); o.push([R, H - c], [t, H]); } else o.push([R, H]); o.push([0, H]); return o;
  }
  /* one station: outline from the axis at the top to the axis at the tip, the tip at y = 0 */
  function shape(s, part) {
    const head = ['preform', 'finish', 'recess', 'thread'].includes(s.kind), low = head ? s.segs.slice(1) : s.segs, seat = sum(low, (g) => g.l), sh = shank(low, seat, part.dieAngle), top = head ? headLine(s.kind === 'thread' ? { kind: 'recess' } : s, part).map(([r, z]) => [r, seat + z]) : [];
    const all = [...top.slice().reverse(), ...sh.pts]; if (!head) all.unshift([0, seat]); all.push([0, 0]); const line = all.filter((q, i) => !i || Math.hypot(q[0] - all[i - 1][0], q[1] - all[i - 1][1]) > 1e-4);
    return { line, seat, flat: sh.flat, head: top, high: Math.max(...line.map((q) => q[1])), wide: Math.max(...line.map((q) => q[0])), hex: ['finish', 'recess', 'thread'].includes(s.kind) && part.headShape === 'hex' };
  }
  /* volume of the outline turned round, in mm3 */
  const turned = (l) => Math.abs(sum(l.slice(1).map((q, i) => ((q[0] ** 2 + q[0] * l[i][0] + l[i][0] ** 2) * (q[1] - l[i][1])) / 3), (v) => v)) * Math.PI;

  /* ---------------- drawing helpers: everything goes through one pen ---------------- */
  function pen(k, style) {
    const out = [], add = (e) => { out.push(e); return e; };
    return { out, k, line: (x1, y1, x2, y2, layer = 'PART') => add({ type: 'line', layer, x1, y1, x2, y2 }), poly: (pts, layer = 'PART', closed = true) => add({ type: 'pline', layer, closed, pts: pts.map(([x, y]) => ({ x, y })) }),
      circle: (cx, cy, r, layer = 'PART') => add({ type: 'circle', layer, cx, cy, r }), text: (x, y, s, h = 2.5 * k, layer = 'DIMS') => add({ type: 'text', layer, x, y, h, rot: 0, text: say(s) }), hatch: (loops, angle, scale = 0.5 * k) => add({ type: 'hatch', layer: 'HATCH', pattern: 'ANSI31', scale, angle, loops: loops.map((l) => l.map(([x, y]) => ({ x, y }))) }),
      across: (x1, x2, y, oy, text = '%%c<>') => add({ type: 'dim', layer: 'DIMS', dimstyle: style, rot: 0, text, x1, y1: y, x2, y2: y, ox: (x1 + x2) / 2, oy }), tall: (x, y1, y2, ox, text = '', xb = x) => add({ type: 'dim', layer: 'DIMS', dimstyle: style, rot: Math.PI / 2, text, x1: x, y1, x2: xb, y2, ox, oy: (y1 + y2) / 2 }),
      mark: (x, y, to, s) => add({ type: 'leader', layer: 'DIMS', pts: [{ x, y }, { x: to[0], y: to[1] }], text: s, h: 3 * k, asz: 2 * k, arrow: 'dot', landingDist: 2 * k }), table: (x, y, cols, cells, title = true) => add({ type: 'table', layer: 'FRAME', x, y, cols: cols.map((c) => c * k), rows: cells.map((c, i) => (title && !i ? 7 : 5.5) * k), cells: cells.map((r) => r.map(say)), th: 2.5 * k, titleRow: title }) };
  }
  /* frame round what the pen has drawn from index n on; box: what is known of its size */
  const frame = (P, b, name) => { const m = 8 * P.k; P.poly([[b[0] - m, b[1] - m], [b[2] + m, b[1] - m], [b[2] + m, b[3] + m + 9 * P.k], [b[0] - m, b[3] + m + 9 * P.k]], 'FRAME'); P.text(b[0], b[3] + 7 * P.k, name, 4 * P.k, 'FRAME'); return [b[0] - m, b[1] - m, b[2] + m, b[3] + m + 9 * P.k]; };

  /* whether the tools may be made (robust-check.js), in the lower left corner of the sheet */
  const mark = (P, box, text) => { if (text) P.text(box[0] + 3 * P.k, box[1] + 2.5 * P.k, text, 3 * P.k, 'FRAME'); };

  /* the metal of a station at (cx, y0): outline, edges, centre line. half: only edges of steps, for the tool layout */
  function metal(P, s, part, cx, y0, layer = 'PART') {
    const q = shape(s, part), L = q.line, right = L.map(([r, y]) => [cx + r, y0 + y]), left = L.slice(1, -1).reverse().map(([r, y]) => [cx - r, y0 + y]); P.poly([...right, ...left], layer);
    /* a line across where the outline turns sharply */
    for (let i = 1; i < L.length - 1; i++) { const a = L[i - 1], b = L[i], c = L[i + 1], w = Math.abs(((Math.atan2(c[1] - b[1], c[0] - b[0]) - Math.atan2(b[1] - a[1], b[0] - a[0])) * 180) / Math.PI) % 360, y = b[1]; if (Math.min(w, 360 - w) < 12 || y > q.high - 1e-6 || y < 1e-6 || (q.hex && y > q.seat + part.flangeH + 1e-6) || (q.hex && !part.flangeD && y >= q.seat)) continue; if (Math.abs(a[1] - b[1]) < 1e-6 || Math.abs(c[1] - b[1]) < 1e-6) { const other = Math.abs(a[1] - b[1]) < 1e-6 ? a : c; if (other[0] > b[0]) continue; } P.line(cx - b[0], y0 + y, cx + b[0], y0 + y, layer); }
    if (q.hex) {
      const R = part.headD / Math.sqrt(3), H = q.high, wide = part.flangeD > part.headD && part.flangeH > 0, foot = q.seat + (wide ? part.flangeH + Math.max(0, part.flangeD / 2 - R) * tan(part.flangeConeDeg || 0) : 0), t = 0.475 * part.headD, z = (u) => H - Math.max(0, Math.hypot(part.headD / 2, u * R) - t) * tan(30);
      for (const e of [-1, 1]) P.line(cx + (e * R) / 2, y0 + foot, cx + (e * R) / 2, y0 + z(0.5), layer); if (wide) P.line(cx - R, y0 + foot, cx + R, y0 + foot, layer);
      for (const [x0, w] of [[-R, R / 2], [-R / 2, R], [R / 2, R / 2]]) P.poly(Array.from({ length: 9 }, (_, i) => [cx + x0 + (w * i) / 8, y0 + z(i / 8 - 0.5)]), layer, false);
    }
    return q;
  }
  const hexagon = (cx, cy, af) => Array.from({ length: 6 }, (_, i) => [cx + (af / Math.sqrt(3)) * Math.cos((i * Math.PI) / 3), cy + (af / Math.sqrt(3)) * Math.sin((i * Math.PI) / 3)]);
  const plus = (P, cx, cy, r) => { P.line(cx - r, cy, cx + r, cy, 'CENTER'); P.line(cx, cy - r, cx, cy + r, 'CENTER'); };

  const loadText = (s) => (s.forceKN ? `LOAD BY RULE ABOUT ${s.forceKN} kN` : '');
  /* what the calculation of the blows says about a station */
  function calcText(s, sim) {
    if (s.kind === 'cutoff' || s.kind === 'thread') return ''; const r = sim && sim.runs.find((q) => q.station === s.station); if (s.kind === 'recess' && !r) return 'NOT CALCULATED STEP BY STEP'; if (!r) return 'NOT YET CALCULATED STEP BY STEP';
    const late = r.force.filter((q) => q[0] <= 0.955 * r.stroke).map((q) => q[1]); if (r.reached < 0.999) return `CALCULATION STOPPED AT ${Math.floor(100 * r.reached + 1e-6)} %${r.kind === 'finish' && r.reached >= 0.95 && late.length ? `, ${Math.round(Math.max(...late))} kN AT 95 %` : ''}`; const way = r.force.filter((q) => q[0] > 0.3 * r.stroke && q[0] < 0.95 * r.stroke).map((q) => q[1]);
    return r.kind === 'extrude' && way.length ? `CALCULATED ABOUT ${Math.round(sum(way, (v) => v) / way.length)} kN, MOST ${Math.round(r.peak)}` : r.kind === 'finish' && late.length ? `CALCULATED ${Math.round(Math.max(...late))} kN AT 95 %, END ${Math.round(r.peak)}` : `CALCULATED ${Math.round(r.peak)} kN`;
  }
  /* the pressed stations, and the thread as a picture of its own */
  function stations(res) {
    const S = res.best.stages.slice(), tb = PTF().threadBlank(res.part.thread); if (tb) { const last = S[S.length - 1], segs = last.segs.map((g) => ({ ...g })), at = res.part.steps.findIndex((g) => g.rolled), n = segs.length - res.part.steps.length + at; if (at >= 0 && n > 0) segs[n].d = tb.d; else segs[segs.length - 1].d = tb.d; S.push({ station: '', name: 'Thread Rolling', kind: 'thread', thread: tb, segs, d: last.d, h: last.h, forceKN: 0 }); } return S;
  }
  function facts(s, res, i, sim) {
    const b = res.best, part = res.part, S = b.stages, o = [];
    if (s.kind === 'cutoff') o.push(`WIRE Ø${b.dWire} × ${b.lBlank}`, `${r2(b.massG)} g, ${r2((Math.PI / 4) * b.dWire ** 2 * b.lBlank)} mm³`);
    if (s.kind === 'extrude') { const a = S[i - 1].segs.at(-1).d, c = s.segs.at(-1).d; o.push(`Ø${r2(a)} TO Ø${r2(c)}, REDUCTION ${Math.round(100 * (1 - (c / a) ** 2))} %`, `SHOULDER ${part.dieAngle || HALF}° EACH SIDE`, PTF().trapped(part, 1 - (c / a) ** 2) ? 'TRAP EXTRUSION, WIRE HELD IN THE DIE' : 'OPEN EXTRUSION'); }
    if (s.kind === 'preform' || s.kind === 'finish') o.push(`HEAD VOLUME ${r2(b.headVol)} mm³`); if (s.kind === 'preform' && s.station === S.find((q) => q.kind === 'preform').station) o.push(`FREE WIRE ${b.upsetRatio} × ITS DIAMETER`);
    if (s.kind === 'finish' && FT() && FT().socketed(part)) { const q = shape(s, part).head; o.push(`PRE-HEAD FOR THE SOCKET, CHAMFER ${r2(q[1][0] - q[2][0])} × 45%%d`); }
    if (s.kind === 'finish' && FT()) { const c = FT().cavity(part, b.headVol).dent; if (c) o.push(`GUIDE DENT %%c${r2(2 * c.a)} × ${c.d}, ${c.angle}%%d`); }
    if (s.kind === 'recess') o.push(part.recess.kind === 'hex' ? `RECESS HEX ${r2(part.recess.af)}, ${r2(part.recess.depth)} DEEP` : `RECESS Ø${r2(part.recess.d)}, ${r2(part.recess.depth)} DEEP`); if (s.kind === 'thread') o.push(`${s.thread.name}, ROLLED ON Ø${s.thread.blank}`, 'AFTER THE PRESS');
    if (loadText(s)) o.push(loadText(s)); return { lines: o, calc: calcText(s, sim) };
  }

  /* ---------------- sheet 1: the sequence ---------------- */
  function sequence(res, { x0 = 0, y0 = 0, sim = null, notes = [], date = '', release = '' } = {}) {
    const part = res.part, k = letters(part), P = pen(k, styleOf(k)), S = stations(res), calc = new Map(), cols = S.map((s) => shape(s, part)), tallest = Math.max(...cols.map((q) => q.high)); const deep = 8 * k + 7 * k * Math.max(...cols.map((q) => new Set(q.flat.map((g) => g.d.toFixed(3))).size)); let x = x0, low = y0, up = y0;
    S.forEach((s, i) => {
      const q = cols[i], room = 27 * k, wide = Math.max(2 * q.wide + room, 66 * k), cx = x + Math.max(q.wide + 9 * k, (wide - room) / 2); metal(P, s, part, cx, y0); P.line(cx, y0 - 4 * k, cx, y0 + q.high + 4 * k, 'CENTER');
      /* diameters of the shank below, the thinnest nearest; those of the head above */
      let d = 8 * k; for (const g of q.flat.slice().sort((a, b) => a.d - b.d).filter((g, n, l) => !n || g.d.toFixed(3) !== l[n - 1].d.toFixed(3))) { P.across(cx - g.d / 2, cx + g.d / 2, y0 + g.low, y0 - d, s.kind === 'thread' && g.d === s.thread.d ? say(s.thread.name) : '%%c<>'); d += 7 * k; } let u = y0 + q.high + 8 * k; const above = (r, y, t) => { P.across(cx - r, cx + r, y0 + y, u, t); u += 7 * k; };
      if (s.cone) { above(s.cone.small / 2, q.high); above(s.cone.big / 2, q.seat); } else if (s.kind === 'preform') above(s.d / 2, q.high);
      else if (q.head.length) { const R = part.headShape === 'hex' ? part.headD / Math.sqrt(3) : q.wide; if (q.hex) above(R, q.high - (R - 0.475 * part.headD) * tan(30), '(%%c<>)'); else if (!(part.flangeD > part.headD)) above(q.wide, q.head.find((p) => p[0] > q.wide - 2e-3)[1]); else above(part.headD / 2, q.high); if (part.flangeD > part.headD) above(part.flangeD / 2, q.seat + part.flangeH); }
      /* lengths on the right */
      const edge = cx + q.wide, ox = edge + 8 * k; for (const g of q.flat) if (q.flat.length > 1 || q.head.length) P.tall(cx + g.d / 2, y0 + g.top, y0 + g.low, ox); if (q.head.length) { P.tall(cx + q.head[0][0], y0 + q.seat, y0 + q.high, ox, '', cx + 0.6 * q.head[q.head.length - 2][0]); if (part.flangeD > part.headD && s.kind !== 'preform') P.tall(cx - part.flangeD / 2, y0 + q.seat, y0 + q.seat + part.flangeH, cx - q.wide - 7 * k); }
      P.tall(cx, y0, y0 + q.high, ox + (q.flat.length > 1 || q.head.length ? 8 * k : 0));
      /* the head from above */
      if (q.hex || (s.kind === 'recess' || (s.kind === 'thread' && part.recess))) {
        const w = Math.max(q.wide, 1), cy = u + 3 * k + w; if (part.flangeD > part.headD) P.circle(cx, cy, part.flangeD / 2); if (q.hex) { P.poly(hexagon(cx, cy, part.headD)); P.circle(cx, cy, 0.475 * part.headD); P.tall(cx, cy - part.headD / 2, cy + part.headD / 2, cx + w + 8 * k, 'HEX <>'); } else if (!(part.flangeD > part.headD)) P.circle(cx, cy, q.wide); else P.circle(cx, cy, part.headD / 2);
        if (part.recess && s.kind !== 'finish') { const e = part.recess, r = e.kind === 'hex' ? e.af / Math.sqrt(3) : e.d / 2; if (e.kind === 'hex') { P.poly(hexagon(cx, cy, e.af)); P.tall(cx, cy - e.af / 2, cy + e.af / 2, cx - w - 7 * k, 'HEX <>'); } else { P.circle(cx, cy, r); P.across(cx - r, cx + r, cy, cy + w + 8 * k); } const z = y0 + q.high; P.poly([[cx - r, z], [cx - r, z - e.depth], [cx + r, z - e.depth], [cx + r, z]], 'HIDDEN', false); P.tall(cx - r, z - e.depth, z, cx - q.wide - (part.flangeD > part.headD ? 14 : 7) * k); }
        plus(P, cx, cy, w + 3 * k); u = cy + w + 10 * k;
      }
      up = Math.max(up, u);
      const f = facts(s, res, i, sim); let y = y0 - deep - 8 * k; const left = x + 1 * k; P.text(left, y, s.station ? `STATION ${s.station}: ${called(s, res.part)}` : s.name.toUpperCase(), 3 * k); y -= 5.5 * k; for (const t of f.lines) { P.text(left, y, t); y -= 4.5 * k; } if (f.calc) { calc.set(s.station, P.text(left, y, f.calc)); y -= 4.5 * k; } low = Math.min(low, y); x += wide + 8 * k;
    });
    const b = res.best, right = Math.max(x - 8 * k, x0 + 250 * k), rows = [['FORGING SEQUENCE', ''], ['PART', part.name], ['MATERIAL', res.material.name], ['WIRE', `Ø${b.dWire} × ${b.lBlank}`], ['MASS', `${r2(b.massG)} g`], ['STATIONS', `${b.stations}${PTF().threadBlank(part.thread) ? ' + THREAD ROLLING' : ''}`], ['PRESS', `${part.maxPressKN} kN, HIGHEST LOAD BY RULE ${b.peakForceKN} kN`], ...(date ? [['DATE', date]] : [])], ty = low - 4 * k, high = rows.length * 5.5 * k + 2 * k; P.table(right - 122 * k, ty, [30, 92], rows);
    const told = [part.tempC > 100 ? 'SIZES IN MILLIMETRES, MEASURED COLD.' : 'SIZES IN MILLIMETRES, COLD METAL.', ...(part.tempC > 100 ? [`WARM FORGING: METAL AT ${Math.round(part.tempC)}%%dC FOR THE BLOWS.`] : []), 'PROPOSAL BY RULES AND FORMULAS. NOT PROVEN: MAKE A TRIAL BEFORE TOOLS ARE ORDERED.', 'SHOULDERS KEEP THE VOLUME. FREE EDGES COME OUT ROUND.', ...notes]; let y = ty - 4 * k; for (const t of told) { for (const w of wrap(t, Math.max(40, Math.floor((right - 130 * k - x0) / (2.3 * k))))) { P.text(x0, y, w); y -= 4.5 * k; } }
    const box = frame(P, [x0, Math.min(ty - high, y), right, up], `${part.name.toUpperCase()}: FORGING SEQUENCE`); mark(P, box, release); return { ents: P.out, box, calc, k, style: styleOf(k) };
  }
  const wrap = (s, n) => { const o = []; let l = ''; for (const w of String(s).split(' ')) { if (l && (l + ' ' + w).length > n) { o.push(l); l = w; } else l = l ? `${l} ${w}` : w; } if (l) o.push(l); return o; };

  /* ---------------- sheet 2: the tools round the metal ---------------- */
  function layout(res, { x0 = 0, y0 = 0, sim = null, release = '' } = {}) {
    const part = res.part, k = letters(part), P = pen(k, styleOf(k)), F = FT(), T = F.tools(res), S = res.best.stages, items = []; let x = x0, up = 0, low = 0; const pin = res.best.tooling.ejectorPinD;
    const item = (name, size, material) => { let i = items.findIndex((q) => q[1] === name && q[2] === size); if (i < 0) i = items.push([0, name, size, material]) - 1; items[i][0] = i + 1; return String(i + 1); };
    S.forEach((s, i) => {
      if (s.kind === 'cutoff') return; const own = T.filter((t) => t.station === s.station), head = T.find((t) => t.kind === 'heading' && t.station === s.station) || T.find((t) => t.kind === 'heading'), die = s.kind === 'extrude' ? own.find((t) => t.kind === 'extrude') : head && { ...head, seat: s.kind === 'preform' ? null : head.seat }, top = own.find((t) => ['cone', 'finish', 'pin'].includes(t.kind) && !t.push), ram = own.find((t) => t.push), q = shape(s, part);
      const R = Math.max(die ? die.ringOD : 0, top ? top.ringOD || top.insertOD : 0) / 2, cx = x + R, both = (f) => { for (const e of [-1, 1]) f(e); }; const marks = [];
      /* die: insert and ring, its bore goes on below the tip for the pin */
      const seat = die && die.seat ? die.seat.deep : 0; let foot = 0, tip = -q.seat - seat;
      if (die) {
        const o = part.steps && part.steps.length ? Math.max(4 * k, part.steps.at(-1).d) : Math.max(4 * k, part.shankD || 8);
        const p = F.half(die), end = Math.min(...p.map((a) => a[1])), more = s.kind === 'extrude' ? 0 : o, next = more ? [...p, [p.at(-1)[0], end - more]] : p, I = die.insertOD / 2, Q = die.ringOD / 2; foot = end - more; if (s.kind === 'extrude') { const g = S[i - 1].segs.at(-1), w = s.segs.at(-1), h = shoulder({ d: g.d, l: 1e6 }, { d: w.d, l: 1e6 }, part.dieAngle); tip = -(die.upper ? die.upper.l : 0) - die.entry - (die.bore - die.exit) / 2 / tan(die.halfAngle) - (w.l - (h ? h.down : 0)); foot = Math.min(foot, tip - 4 * k); next[next.length - 1] = [next.at(-1)[0], foot]; }
        both((e) => { const a = [[cx + e * I, y0], ...next.map(([r, y]) => [cx + e * r, y0 + y]), [cx + e * I, y0 + foot]], c = [[cx + e * I, y0], [cx + e * Q, y0], [cx + e * Q, y0 + foot], [cx + e * I, y0 + foot]]; P.poly(a, 'INSERT'); P.hatch([a], 0); P.poly(c, 'RING'); P.hatch([c], 90); });
        if (die.split && die.seat) both((e) => P.line(cx + e * die.seat.wide / 2, y0 - die.seat.deep, cx + e * I, y0 - die.seat.deep, 'INSERT'));
        marks.push([cx + (I + next.at(-1)[0]) / 2, y0 + foot * 0.6, item(s.kind === 'extrude' ? `${die.trap ? 'TRAP' : 'OPEN'} EXTR. DIE ${s.station}` : `${die.socket ? 'SOCKET' : 'HEADING'} DIE${die.seat || !head.seat ? '' : ', FLAT FACE'}`, `Ø${die.insertOD}`, 'TUNGSTEN CARBIDE')], [cx + (I + Q) / 2, y0 + foot * 0.35, item('RING OF THE DIE', `Ø${die.ringOD}`, 'HOT WORK STEEL')]);
        const w = Math.min(pin, 2 * next.at(-1)[0] - 0.1) / 2, b = foot - 10 * k; P.poly([[cx - w, y0 + tip], [cx + w, y0 + tip], [cx + w, y0 + b], [cx - w, y0 + b]], 'TOOLS'); marks.push([cx, y0 + (tip + b) / 2, item('EJECTOR PIN', `Ø${r2(2 * w)}`, 'HIGH SPEED STEEL')]); low = Math.min(low, b);
      }
      metal(P, s, part, cx, y0 + tip); const crown = tip + q.high;
      if (top && top.sliding) {
        /* sleeve on the die face, pin in it at the end of its way, spring above the sleeve between it and the plate of the pin */
        const I = top.insertOD / 2, Q = top.ringOD / 2, g = (top.small + 0.02) / 2, w = top.pinD / 2, H = top.depth + top.guide, K = H + Math.max(10 * k, top.travel + 6 * k), L = [[top.big / 2, 0.15], [top.small / 2, top.depth], [g, top.depth], [g, H]]; both((e) => { const a = [[I, 0.15], ...L, [I, H]].map(([r, y]) => [cx + e * r, y0 + y]), o = [[I, 0.15], [Q, 0.15], [Q, H], [I, H]].map(([r, y]) => [cx + e * r, y0 + y]); P.poly(a, 'INSERT'); P.hatch([a], 0); P.poly(o, 'RING'); P.hatch([o], 90); const m = (I + Q) / 2, b = Math.max(1.2 * k, (Q - I) * 0.3), n = 7; for (let j = 0; j < n; j++) P.line(cx + e * (m + (j % 2 ? b : -b)), y0 + H + ((K - H) * j) / n, cx + e * (m + (j % 2 ? -b : b)), y0 + H + ((K - H) * (j + 1)) / n, 'TOOLS'); });
        P.poly([[cx - w, y0 + top.depth], [cx + w, y0 + top.depth], [cx + w, y0 + K], [cx - w, y0 + K]], 'INSERT'); P.hatch([[[cx - w, y0 + top.depth], [cx + w, y0 + top.depth], [cx + w, y0 + K], [cx - w, y0 + K]]], 0); P.poly([[cx - Q, y0 + K], [cx + Q, y0 + K], [cx + Q, y0 + K + 6 * k], [cx - Q, y0 + K + 6 * k]], 'TOOLS');
        const sp = sim && sim.runs && (sim.runs.find((r) => r.sliding && r.station === s.station) || {}).sliding; marks.push([cx, y0 + K - 2 * k, item(`SLIDING PIN ${s.station}`, `Ø${top.pinD}`, 'TUNGSTEN CARBIDE')], [cx + (I + Q) / 2, y0 + (H + K) / 2, item(`SPRING ${s.station}`, sp ? `${Math.round(sp.preloadN)} N, ${sp.rateNmm} N/mm` : `TRAVEL ${r2(top.travel + 1.5)}`, 'SPRING STEEL OR GAS')], [cx + (I + g) / 2, y0 + H * 0.7, item(`CONE SLEEVE ${s.station}`, `Ø${top.insertOD}`, 'TUNGSTEN CARBIDE')], [cx + (I + Q) / 2, y0 + H * 0.4, item(`RING OF PUNCH ${s.station}`, `Ø${top.ringOD}`, 'HOT WORK STEEL')]); up = Math.max(up, K + 6 * k);
      } else if (top && top.kind !== 'pin') {
        const c = top.cavity, gap = (top.kind === 'cone' ? top.gap : c.gap) - (c && c.shaped ? c.seat : 0), p = F.half(top).map(([r, y]) => [r, gap - y]), deep = Math.max(...p.map((a) => a[1])), I = top.insertOD / 2, Q = top.ringOD / 2, H = deep + Math.max(6 * k, I * 0.6), a = [[-I, gap], ...p.map(([r, y]) => [-r, y]), ...p.slice(0, -1).reverse(), [I, gap], [I, H], [-I, H]].map(([r, y]) => [cx + r, y0 + y]);
        P.poly(a, 'INSERT'); P.hatch([a], 0); both((e) => { const o = [[I, gap], [Q, gap], [Q, H], [I, H]].map(([r, y]) => [cx + e * r, y0 + y]); P.poly(o, 'RING'); P.hatch([o], 90); }); marks.push([cx + I * 0.8, y0 + H - 2 * k, item(top.kind === 'cone' ? `CONE PUNCH ${s.station}` : `FINISH PUNCH ${s.station}`, `Ø${top.insertOD}`, 'TUNGSTEN CARBIDE')], [cx + (I + Q) / 2, y0 + (gap + H) / 2, item(`RING OF PUNCH ${s.station}`, `Ø${top.ringOD}`, 'HOT WORK STEEL')]); up = Math.max(up, H);
      } else if (top) {
        const own = die && die.socket, G = own ? die.seat.wide / 2 : top.guide / 2, O = top.insertOD / 2, w = top.wide / 2, H = crown + 12 * k, z = crown - part.recess.depth; if (!own) both((e) => { const o = [[G, 0.2], [O, 0.2], [O, H - 4 * k], [G, H - 4 * k]].map(([r, y]) => [cx + e * r, y0 + y]); P.poly(o, 'RING'); P.hatch([o], 90); }); const f = top.face ? top.face.map(([r, y]) => [Math.min(r, G - 0.05), z + y]) : [[w, crown], [G - 0.05, crown]], o = [[-w, z], [w, z], ...f, [G - 0.05, H], [-G + 0.05, H], ...f.slice().reverse().map(([r, y]) => [-r, y])].map(([r, y]) => [cx + r, y0 + y]); P.poly(o, 'INSERT'); P.hatch([o], 0);
        marks.push([cx, y0 + H - 3 * k, item(`RECESS PIN ${s.station}`, top.shape.kind === 'hex' ? `HEX ${r2(top.shape.af)}` : `Ø${r2(top.shape.d)}`, 'HIGH SPEED STEEL')], ...(own ? [] : [[cx + (G + O) / 2, y0 + H / 2, item('GUIDE OF THE HEAD', `Ø${top.guide}`, 'HOT WORK STEEL')]])); up = Math.max(up, H);
      } else { const w = ram ? ram.d / 2 : q.wide + 1.5, H = crown + Math.max(ram ? ram.long : 0, 14 * k);      // without a cone there is no tool of its own yet: a flat punch
        P.poly([[cx - w, y0 + crown], [cx + w, y0 + crown], [cx + w, y0 + H], [cx - w, y0 + H]], 'TOOLS'); marks.push([cx, y0 + H - 3 * k, item(ram ? `${ram.trap ? 'TRAP' : 'OPEN'} EXTR. PUNCH ${s.station}` : `FLAT PUNCH ${s.station}`, `Ø${r2(2 * w)}`, 'HIGH SPEED STEEL')]); up = Math.max(up, H); }
      P.line(cx, y0 + foot - 14 * k, cx, y0 + up + 4 * k, 'CENTER');
      /* item numbers on the right, one below the other in the order of their height */
      marks.sort((a, b) => b[1] - a[1]); let last = Infinity; for (const [mx, my, n] of marks) { const ty = Math.min(my + 4 * k, last - 6 * k); P.mark(mx, my, [cx + R + 8 * k, ty], n); last = ty; }
      const title = `STATION ${s.station}: ${called(s, res.part)}`; P.text(cx - R, y0 + low - 10 * k, title, 3 * k); x = cx - R + Math.max(2 * R + 26 * k, (0.7 * 3 * title.length + 4) * k);      // room for its name
    });
    const right = Math.max(x - 8 * k, x0 + 150 * k), ty = y0 + low - 20 * k; for (const e of P.out) if (e.type === 'text' && /^STATION/.test(e.text)) e.y = y0 + low - 10 * k;
    P.table(x0, ty, [12, 52, 28, 46], [['PARTS LIST', '', '', ''], ['ITEM', 'NAME', 'SIZE', 'MATERIAL'], ...items.map((q) => [String(q[0]), ...q.slice(1)])]); let y = ty - 4 * k; for (const t of ['THE TOOLS STAND AS AT THE END OF EACH BLOW.', `MATERIALS ARE USUAL CHOICES. HOLDERS${T.some((t) => t.sliding) ? '' : ', SPRINGS'} AND KEYS ARE NOT SHOWN.`, 'START VALUES BY RULES AND FORMULAS. NOT PROVEN.']) { P.text(x0 + 146 * k, y, t); y -= 4.5 * k; }
    const box = frame(P, [x0, Math.min(y, ty - (items.length + 2) * 5.5 * k - 2 * k), Math.max(right, x0 + 146 * k + 160 * k), y0 + up + 6 * k], `${part.name.toUpperCase()}: TOOLS IN THE PRESS`); mark(P, box, release); return { ents: P.out, box, items, k, style: styleOf(k) };
  }

  /* ---------------- sheet 3: every tool with its sizes ---------------- */
  function details(res, { x0 = 0, y0 = 0, release = '' } = {}) {
    const k = letters(res.part), P = pen(k, styleOf(k)), list = FT().tools(res); P.out.push(...FT().draw(list, x0 - 12 * k, y0, k, styleOf(k))); const b = [x0, Infinity, -Infinity, -Infinity], see = (x, y) => { b[1] = Math.min(b[1], y); b[2] = Math.max(b[2], x); b[3] = Math.max(b[3], y); };
    for (const e of P.out) { if (e.pts) for (const q of e.pts) see(q.x, q.y); else if (e.type === 'text') see(e.x + e.text.length * 2.2 * k, e.y); else if (e.type === 'dim') { see(e.x1, e.oy); see(e.rot ? e.ox : e.x2, e.y2); } }
    const box = frame(P, [b[0], b[1] - 2 * k, b[2], b[3] + 3 * k], `${res.part.name.toUpperCase()}: TOOL DRAWINGS`); mark(P, box, release); return { ents: P.out, box, k, style: styleOf(k) };
  }

  /* moves an object up by d */
  function lift(e, d) { for (const k of ['y', 'y1', 'y2', 'cy', 'oy']) if (typeof e[k] === 'number') e[k] += d; if (e.pts) for (const q of e.pts) q.y += d; if (e.loops) for (const l of e.loops) for (const q of l) q.y += d; return e; }
  const LAYERS = { PART: [7], CENTER: [1, 'CENTER'], HIDDEN: [8, 'HIDDEN'], DIMS: [3], INSERT: [4], RING: [8], TOOLS: [30], HATCH: [9], FRAME: [7] };

  return { letters, styleOf, shoulder, shank, shape, headLine, turned, stations, calcText, sequence, layout, details, lift, LAYERS };
})();

if (typeof module !== 'undefined') module.exports = StageSheet;
if (typeof window !== 'undefined') window.StageSheet = StageSheet;
