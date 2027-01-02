// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* PARTTOFORGE, second half: the tools of every station with their sizes, their drawing, and the head pressed step by step.
 *   - tools(res): extrusion die, cone punch, heading die, finish punch; every insert with ring and interference from Lame's formulas
 *   - draw(tools): sections with dimensions as Cadora objects
 *   - headJob(res) and simulate(job, solve, say): every extrusion, cone preform and the finish blow with fea-head.js (one twelfth of the metal)
 * Radii, angles and gaps are usual start values, not calculated; the page says so. Pure (webcad/tests/forge-tools.test.js). */
'use strict';

const ForgeTools = (() => {
  const load = (g, f) => { if (typeof window !== 'undefined' && window[g]) return window[g]; try { if (typeof require !== 'undefined') return require(f); } catch (e) { /* not there */ } return null; };
  const Head = () => load('FeaHead', './fea-head.js'), PTF = () => load('PartToForge', './part-to-forge.js'), Flow = () => load('FlowSolver', './flow-solver.js'), After = () => load('ForgeAfter', './forge-after.js');
  const r2 = (v) => +v.toFixed(2), rad = (a) => (a * Math.PI) / 180;
  const ringVol = (p) => { let v = 0; for (let i = 1; i < p.length; i++) v += ((p[i][0] ** 2 + p[i][0] * p[i - 1][0] + p[i - 1][0] ** 2) * (p[i][1] - p[i - 1][1])) / 3; return Math.abs(v) * Math.PI; };

  /* the cavity of the finish punch; the flange pocket is made as wide as the metal needs, so that the tool does not close on a full cavity */
  function cavity(part, metal) {
    const plain = (part.headShape === 'round' || !part.headShape) && !(part.flangeD > part.headD && part.flangeH > 0);
    if (plain && ['pin', 'sleeve', 'washer'].includes(part.partKind)) return pot(part, metal);
    if (socketed(part)) {
      const W = part.outline ? Math.max(...part.outline.map((q) => q[0])) : part.headD / 2, p = preHead(W, metal, part.recess), slit = r2(Math.min(0.3, 0.1 * p.high)), seat = r2(p.high - p.chamfer - slit), deep = p.chamfer, gap = r2(seat + slit), punch = [[p.R, 0], [r2(p.R - p.chamfer), deep], ...bottom(p.dent, deep)];      // the head stands in a pocket of the die, which holds it all round and throws it out with its pin; the punch gives only the chamfer
      return { hex: false, shaped: true, pre: true, size: r2(2 * p.R), edgeR: 0, depth: deep, chamfer: 0, rim: 0, cone: 0, rootR: 0, flangeD: r2(2 * p.R), corner: r2(2 * W), punch, die: [[0, 0], [p.R, 0], [p.R, seat]], seat, held: true, dent: p.dent, gap, more: 0, flat: false, room: 1.055 * metal, full: false };
    }
    if (sunkSocket(part)) {
      const p = preSunk(part, metal), q = shaped({ ...part, recess: null, recessVolMm3: 0 }, metal + part.recessVolMm3), { gap, deep } = p;
      return { ...q, pre: true, sunk: true, size: r2(2 * p.R), flangeD: r2(2 * p.R), depth: deep, gap, more: 0, flat: false, punch: [[p.R, 0], [p.Rt, deep], ...bottom(p.dent, deep)], dent: p.dent, room: 1.02 * metal, full: false };
    }
    const dome = preDome(part); if (dome) { const q = shaped({ ...part, recess: null, recessVolMm3: 0, outline: dome }, metal), more = r2(0.04 * dome[dome.length - 1][1]); /* it need not be full at its rim: the pin fills that */ return { ...q, gap: r2(q.gap + more), pre: true, domed: true, corner: r2(2 * Math.max(...part.outline.map((p) => p[0]))) }; }
    if (plain && !(part.processMode === 'open_flash' && !part.outline)) return shaped(part.outline ? part : { ...part, outline: [[part.headD / 2, 0], [part.headD / 2, part.headH]] }, metal);
    const H = Head(), bihex = part.headShape === 'bihex', hex = part.headShape === 'hex' || bihex, solid = part.headH - (part.recess ? part.recessVolMm3 / (hex ? (Math.sqrt(3) / 2) * part.headD ** 2 : (Math.PI / 4) * part.headD ** 2) : 0), flange = part.flangeD > part.headD && part.flangeH > 0, gap = part.processMode === 'open_flash' ? Math.max(0.3, Math.min(1.0, 0.08 * part.headH)) : (flange ? Math.min(0.3, part.flangeH / 4) : 0.2), rIn = part.rIn || 0, high = solid + (flange ? part.flangeH : 0), corner = bihex ? 2 * H.bihexR(part.headD, 0, 0) : hex ? part.headD / Math.cos(H.SECTOR) : part.headD;
    const flashLand = part.processMode === 'open_flash' ? r2(Math.max(1.2, 0.1 * Math.max(corner, part.flangeD || 0))) : 0, flashGutter = part.processMode === 'open_flash' ? r2(Math.max(0.6, 0.08 * Math.max(corner, part.flangeD || 0))) : 0;
    const q = { hex, bihex, size: part.headD, edgeR: hex ? r2(part.edgeR || Math.max(0.15, part.headD * 0.03)) : 0, depth: high - gap, chamfer: hex ? part.headD * 0.95 : 0, rim: flange ? part.flangeH - gap : 0, cone: flange ? part.flangeConeDeg || 0 : 0, rootR: 0.3, flangeD: 0, ...(flashLand ? { flashLand, flashGutter } : {}) };
    const room = () => { const n = 24; let v = 0; for (let j = 0; j <= n; j++) v += ringVol(H.headPunch({ ...q, flashLand: 0, outer: 1000 })((H.SECTOR * j) / n).slice(1)) * (j && j < n ? 1 : 0.5); return v / n + Math.PI * (Math.max(q.flangeD || 0, q.size) / 2) ** 2 * (gap + more) - Math.PI * rIn * rIn * (q.depth + gap + more); }; let more = 0;
    if (flange) { q.flangeD = Math.max(part.flangeD * 1.02, corner + 0.4); while (room() < metal * 1.03 && q.flangeD < part.flangeD * 1.25) q.flangeD += 0.02; q.flangeD = r2(q.flangeD); }
    /* without a flange the metal has nowhere to go: chamfer and rounded edges leave less room than the wire brings, so the head gets thicker by that much */
    else if (!flashLand) while (room() < metal * 1.01 && more < 0.12 * high) more += 0.005;
    return { ...q, gap: more ? r2(gap + more) : gap, corner: r2(corner), room: room(), ...(more ? { more: r2(more) } : {}), full: !flashLand && room() < metal };      // with flash the rest is meant to go out
  }

  /* The head before its socket: a little thinner than the finished one, so that it goes into the die of the next blow, with a chamfer that leaves room for the
   * metal the pin drives up. 5.5 % more room than metal, as much as a thick and long wire brings, so that the punch does not close on a full cavity. { R, chamfer, high } */
  /* Dent in the middle of the preform, where the pin of a hexagon or a six-lobe comes down: it leads the pin to the middle and takes the hard first contact from its edges. A cone of 0.9 times
   * the width across flats. k: its depth over its radius. lift: what its metal adds to the height of a head of the radius R */
  function dent(recess, flat, R, k) {
    if (!recess || recess.n !== 6) return null; const a = r2(Math.min(0.45 * (recess.af || 0.87 * recess.d), 0.9 * flat)), d = r2(a * k);
    return a > 0.3 ? { a, d, angle: Math.round((2 * 180 * Math.atan(1 / k)) / Math.PI), lift: (a * a * d) / (3 * R * R) } : null;
  }
  const bottom = (d, z) => (d ? [[d.a, z], [0, r2(z - d.d)]] : [[0, z]]);      // the rest of an outline from there to the axis
  function preHead(W, metal, recess) {
    const R = r2(0.957 * W), flat = metal / (Math.PI * R * R), c = r2(Math.min(0.29 * W, 0.3 * flat)), dot = dent(recess, R - c, R, Math.tan(Math.PI / 6)), lost = Math.PI * (R * R * c - (c * (R * R + R * (R - c) + (R - c) ** 2)) / 3) + (dot ? Math.PI * R * R * dot.lift : 0); return { R, chamfer: c, dent: dot, high: r2((1.055 * metal + lost) / (Math.PI * R * R)) };
  }
  /* the same for a countersunk head: the seat of the die is filled only to near its rim, the rest stands as a crown in a shallow pocket of the punch. The pin of
   * the next blow drives the metal out to the rim. line: [[r, z]...] of the metal from the shank to the axis */
  function preSunk(part, metal) {
    const all = part.outline, W = Math.max(...all.map((q) => q[0])), first = all.findIndex((q) => q[0] > W - 2e-3), z0 = all[first][1], bore = part.shankD / 2, low = [[bore, 0], ...all.slice(0, first + 1).filter((q) => q[0] > bore + 1e-3)];
    const die = (r) => { for (let i = 1; i < low.length; i++) if (r <= low[i][0]) { const a = low[i - 1], b = low[i]; return a[1] + ((r - a[0]) / (b[0] - a[0] || 1)) * (b[1] - a[1]); } return z0; }; const under = (R, gap) => { let v = 0; const n = 200; for (let i = 0; i < n; i++) { const r = ((i + 0.5) * R) / n; v += (gap - (r <= bore ? 0 : die(r))) * 2 * Math.PI * r * (R / n); } return v; };
    /* the crown is a cone: its foot is as wide as leaves it a height of 0.08 W. A flat, nearly full-size head would be caught between punch and die at its rim when the wire brings a little more */
    const gap = z0 + 0.077 * W, tall = (R, m) => (3 * (m - under(R, gap))) / (Math.PI * R * R * (1 + 0.79 + 0.79 ** 2)); let R = 0.9 * W; while (R > 0.6 * W && tall(R, 1.02 * metal) < 0.08 * W) R -= 0.002 * W;
    const Rt = 0.79 * R, h = Math.max(0.02, tall(R, metal)), dot = dent(part.recess, Rt, R, Math.tan(Math.PI / 9)), up = gap + (dot ? dot.lift : 0);
    return { R: r2(R), Rt: r2(Rt), gap: r2(up), dent: dot, deep: r2(Math.max(0.05, tall(R, 1.02 * metal))), top: r2(up + h), z0, line: [...low.filter((q) => q[0] < R), [R, die(R)], [R, up], [Rt, up + h], ...bottom(dot, up + h)] };
  }
  const sunkSocket = (part) => { if (!part.recess || !part.outline || part.headShape !== 'round' || part.processMode === 'open_flash') return false; const o = part.outline, W = Math.max(...o.map((q) => q[0])); return o[o.length - 1][0] > W - 2e-3 && o[o.findIndex((q) => q[0] > W - 2e-3)][1] > 0.02 * o[o.length - 1][1]; };
  /* the same for a domed head: its own form, as high as the finished one but so much thinner as the pin needs room. The pin then drives the metal out to the rim;
   * a head that already had its full diameter would be pressed out between punch and die. Answers the outline of that head, null for other heads */
  function preDome(part) {
    const o = part.outline; if (!part.recess || !o || part.headShape !== 'round' || part.processMode === 'open_flash' || socketed(part) || sunkSocket(part)) return null; const W = Math.max(...o.map((q) => q[0])); if (o[0][0] < W - 2e-3 || o[o.length - 1][0] > W - 2e-3) return null;
    /* a dome on a collar: a thinner collar would not fill, so this head gets its full diameter at once */
    if (o.some((q, i) => i && i < o.length - 1 && (q[0] - o[i - 1][0]) * (o[i + 1][1] - q[1]) - (q[1] - o[i - 1][1]) * (o[i + 1][0] - q[0]) < -0.001 * W * W)) return null;
    const gross = ringVol([[0, 0], ...o, [0, o[o.length - 1][1]]]), k = Math.sqrt(Math.max(0.7, 1 - part.recessVolMm3 / gross)); return o.map(([q, z]) => [Math.round(q * k * 1000) / 1000, z]);
  }
  const socketed = (part) => Boolean(part.recess) && part.processMode !== 'open_flash' && (part.headShape === 'round' || !part.headShape) && !(part.flangeD > part.headD && part.flangeH > 0) && (!part.outline || (part.outline[0][0] > Math.max(...part.outline.map((q) => q[0])) - 2e-3 && part.outline[part.outline.length - 1][0] > Math.max(...part.outline.map((q) => q[0])) - 2e-3));
  /* A round head after its own outline [[r, z]...] (part-reader.js): what lies under the widest place is in the die, the rest in the punch. A flat
   * top needs only a flat punch. The widest place gives way until there is room for the metal. punch: [[r, z]...] from the outside to the axis, die: from the axis outwards */
  function shaped(part, metal) {
    const H = Head(), cut = part.recess ? part.recessVolMm3 / (Math.PI * Math.max(...part.outline.map((q) => q[0])) ** 2) : 0, all = part.outline, W = Math.max(...all.map((q) => q[0])), first = all.findIndex((q) => q[0] > W - 2e-3), last = all.length - 1 - all.slice().reverse().findIndex((q) => q[0] > W - 2e-3), top = all[all.length - 1][1] - cut, z0 = all[first][1], z1 = Math.max(z0, all[last][1] - cut), above = all.slice(last + 1).map((q) => [q[0], q[1] - cut]), pocket = Boolean(part.headPocket) && !above.length && z0 <= 0.02 * top, flatTop = !above.length && !pocket, bore = part.shankD / 2, seat = z0 > 0.02 * top;
    const make = (R, gap) => {
      const die = seat ? [[0, 0], [bore, 0], ...all.slice(0, first).filter((q) => q[0] > bore + 1e-3).map((q) => q.slice()), [R, z0]] : null, up = above.map((q) => [q[0], q[1] - foot]).filter((q) => q[1] > 1e-3), end = up.length ? up[up.length - 1] : null;
      return { die, punch: flatTop ? [[R, 0], [0, 0]] : [[R, 0], ...(z1 > foot + 1e-3 ? [[R, z1 - foot]] : []), ...up, ...(pocket ? [[0, z1 - foot]] : end && end[0] > 0.02 ? [[0, end[1]]] : [])] };
    }, foot = flatTop ? top : pocket ? Math.min(0.12, 0.03 * top) : z0 + (z1 - z0 > 0.15 ? Math.min(0.3, (z1 - z0) / 3) : Math.min(0.2, 0.05 * top)), depth = flatTop ? 0 : Math.max(0, top - foot);
    /* the wire brings a little more metal than the head needs: up to 1 % more diameter, the rest makes the head thicker */
    const room = (R, gap) => { const m = make(R, gap); return H.room(() => [[R + 50, 0], ...m.punch], gap, R, m.die && [...m.die, [R + 50, z0]]); }; let R = W, gap = foot; if (!flatTop) { while (room(R, gap) < metal * 1.015 && R < W * 1.01) R += 0.005 * W; while (room(R, gap) < metal * 1.015 && gap < foot + 0.1 * top) gap += 0.005; } const m = make(R, gap), v = room(R, gap);
    return { hex: false, shaped: true, size: r2(2 * W), edgeR: 0, depth: r2(depth), chamfer: 0, rim: 0, cone: 0, rootR: 0, flangeD: r2(2 * R), corner: r2(2 * W), punch: m.punch, die: m.die, seat: z0, gap: r2(gap), more: r2(gap - foot), flat: flatTop, ...(pocket ? { pocket: true } : {}), room: v, full: !flatTop && v < metal };
  }
  /* A pin, a sleeve or a washer: pressed to its length by a flat punch in a die that gives the outside. The metal of the wire decides the length */
  function pot(part, metal) {
    const R = part.headD / 2, rIn = part.rIn || 0, area = Math.PI * (R * R - rIn * rIn), high = Math.max(part.headH, (metal * 1.01) / area), top = r2(1.7 * high + 3);
    return { hex: false, shaped: true, pot: true, size: part.headD, edgeR: 0, depth: 0, chamfer: 0, rim: 0, cone: 0, rootR: 0, flangeD: part.headD, corner: part.headD, punch: [[R, 0], [0, 0]], die: [[0, 0], [R, 0], [R, top]], seat: top, gap: r2(high), more: r2(high - part.headH), flat: true, room: area * high, full: false };
  }
  /* A head that is not a plain cylinder stays in its own form while the pin goes in: under it the seat of the die, above it the cavity of its finished
   * form round the pin. Answers that form without the recess, filled with the metal and the pin */
  const holder = (part, metal) => { const q = shaped({ ...part, recess: null, recessVolMm3: 0 }, metal + part.recessVolMm3); return { punch: q.punch, die: q.die, seat: q.seat, flat: q.flat, R: r2(q.flangeD / 2), high: q.flat ? 0 : q.punch[q.punch.length - 1][1] }; };
  const heldIn = (part, q) => Boolean(part.recess && q.shaped && !q.pot && !q.held && (q.die || q.domed || (!q.pre && !q.flat)));
  /* The die of the blow with the pin: the metal that the pin drives aside presses on its wall. So the head stands in the insert up to its top, and the punch runs LEAD deep into the same
   * pocket before it touches the head. line: [[r, z]...] from the axis outwards, null where the head has no round wall */
  const LEAD = 1.5;
  /* the punch with the pin stops while the upper edge of the head is still open: full to the last corner, its load and the stress of pin and insert more than double in the last tenth of a millimetre */
  const FREE_TOP = 1.035;
  function socketSeat(part, metal) {
    const q = cavity(part, metal); if (!part.recess || q.pot || q.hex || part.partKind !== 'headed' && part.partKind || (!heldIn(part, q) && part.flangeD > part.headD && part.flangeH > 0)) return null;
    const h = heldIn(part, q) ? holder(part, metal) : null, R = h ? h.R : r2(Math.max(q.corner, q.flangeD || 0) / 2), top = r2((part.outline ? part.outline[part.outline.length - 1][1] : part.headH + (part.flangeH || 0)) + LEAD);
    return { line: [...(h && h.die ? h.die : [[0, 0], [R, 0]]), [R, top]].filter((p, i, l) => !i || Math.hypot(p[0] - l[i - 1][0], p[1] - l[i - 1][1]) > 1e-6), deep: top, wide: r2(2 * R) };
  }
  /* the face of that punch round the pin for the drawings, null where it is flat: [r, height above the tip of the pin] from the pin to the rim */
  function faceOf(part, metal, shape, wide) {
    const q = cavity(part, metal); if (!heldIn(part, q)) return null; const h = holder(part, metal); if (h.flat) return null;
    const up = shape.depth - h.high, l = h.punch.filter((p, i, a) => !a[i + 1] || a[i + 1][0] < h.R - 1e-3).map(([a, z]) => [a, z + up]), w = wide / 2, i = l.findIndex((p) => p[0] <= w); if (i < 1) return null; const a = l[i - 1], c = l[i], k = (a[0] - w) / (a[0] - c[0] || 1);
    return [[w, a[1] + k * (c[1] - a[1])], ...l.slice(0, i).reverse()].map((p) => p.map(r2));
  }
  /* the pin in that cavity; z = 0 is the tip of the pin, as in recessPunch */
  function pinIn(b) {
    const h = b.held, pin = Head().recessPunch(b), up = b.depth - h.high, line = h.flat ? [[h.R, up], [0, up]] : h.punch.filter((q, i, l) => !l[i + 1] || l[i + 1][0] < h.R - 1e-3).map(([r, z]) => [r, z + up]);      // the rim of the head lies in the bore of the die, in which the punch is guided
    return (t) => {
      const p = pin(t), tip = p.slice(-3), w = Math.max(...p.slice(1).map((q) => (q[1] > b.depth - 1e-6 ? 0 : q[0]))), out = [[b.outer, line[0][1]]];
      for (let i = 0; i < line.length; i++) { const a = line[i], c = line[i + 1]; if (a[0] <= w + 1e-6) break; out.push(a); if (c && c[0] <= w) { const k = (a[0] - w) / (a[0] - c[0] || 1); out.push([w, a[1] + k * (c[1] - a[1])]); break; } } return [...out, ...tip];
    };
  }
  /* outlines for the calculation */
  const punchOf = (q) => (q.punch ? () => [[q.outer, 0], ...q.punch] : Head().headPunch(q)), dieOf = (q) => (q.die ? [...q.die, [q.outer, q.seat]] : null);

  /* up to this area reduction the wire may stand free in front of the die; above it would thicken before it goes in, so the whole length is held */
  /* wire that the cone of the die takes up, as a length of the thicker piece */
  const above = (a, b, w) => ((a - b) / 2 / Math.tan(rad(w))) * ((a * a + a * b + b * b) / 3 - b * b) / (a * a - b * b);
  /* corner p of an outline with a radius, as points from the side of a to the side of c. room: the most that the radius may take of each side */
  function arc(a, p, c, R, room = Infinity, n = 6) {
    const u = [a[0] - p[0], a[1] - p[1]], v = [c[0] - p[0], c[1] - p[1]], lu = Math.hypot(...u), lv = Math.hypot(...v), cos = (u[0] * v[0] + u[1] * v[1]) / lu / lv, w = Math.acos(Math.max(-1, Math.min(1, cos))) / 2; if (!(R > 0) || w > 1.5707) return [p];
    const t = Math.min(R / Math.tan(w), 0.9 * lu, 0.9 * lv, room), r = t * Math.tan(w), m = [u[0] / lu + v[0] / lv, u[1] / lu + v[1] / lv], lm = Math.hypot(...m), C = [p[0] + (m[0] / lm) * (r / Math.sin(w)), p[1] + (m[1] / lm) * (r / Math.sin(w))], A = [p[0] + (u[0] / lu) * t, p[1] + (u[1] / lu) * t], E = [p[0] + (v[0] / lv) * t, p[1] + (v[1] / lv) * t], a0 = Math.atan2(A[1] - C[1], A[0] - C[0]); let d = Math.atan2(E[1] - C[1], E[0] - C[0]) - a0; if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI;
    return Array.from({ length: n + 1 }, (_, i) => [C[0] + r * Math.cos(a0 + (d * i) / n), C[1] + r * Math.sin(a0 + (d * i) / n)]);
  }
  /* radii of an extrusion die that fit on its cone and its land: the smaller of what is wanted and what has room */
  function radii(bore, exit, angle, land, R, r) { const cone = (bore - exit) / 2 / Math.sin(rad(angle)), k = Math.tan(rad(angle) / 2), b = Math.min(r, (0.5 * land) / k, (0.4 * cone) / k); return [Math.max(0.05, Math.min(R, (0.9 * cone) / k - b)), Math.max(0.05, b)]; }
  /* PUSH: pressure that a punch of high speed steel usually bears, MPa */
  const PUSH = 2200, same = (segs, d) => segs.filter((g) => Math.abs(g.d - d) < 0.02 * d).reduce((m, g) => m + g.l, 0);      // length of the pieces with this diameter
  const room = (g) => (g.rolled ? 0.01 : 0.05);      // the shank fills the bore in the blow: where a thread is rolled later the bore must not make it thicker
  /* the cone punch is a little deeper than the cone of metal: a full one has nowhere to put the metal of a thicker or longer wire, and its pressure shoots up */
  const ROOM = 1.045;
  function tools(res) {
    const c = res.best, part = res.part, fit = (r, p, least, kind) => { const f = PTF().optimizeShrinkFit(r, p, least, part.ringRatio), m = (part.fitMore && part.fitMore[kind]) || 1; return m === 1 ? f : { ...f, interferenceMm: +(f.interferenceMm * m).toFixed(3), interferenceDiaMm: +(2 * +(f.interferenceMm * m).toFixed(3)).toFixed(3) }; }, out = [], S = c.stages;
    S.forEach((s, i) => {
      if (s.kind === 'extrude') {
        const from = S[i - 1].segs.at(-1).d, to = s.segs.at(-1).d, half = part.dieAngle || 15, deep = s.segs.at(-1).l, red = 1 - (to / from) ** 2, long = same(S[i - 1].segs, from);
        /* trap: the whole wire stands in the die and the punch goes into the bore. Where a thicker piece is above, it runs in a wider bore over the one that holds the wire, and the wire
         * that goes in has no wall round it on its first way */
        const trap = PTF().trapped(part, red), before = S[i - 1].segs, thick = before.filter((g) => g.d > from * 1.02), push = (deep * to ** 2) / from ** 2 + above(from, to, half), up = trap && thick.length ? { d: r2(Math.max(...thick.map((g) => g.d)) + 0.03), l: r2(thick.reduce((m, g) => m + g.l, 0) + push) } : null, stand = up ? up.d - 0.03 : from;
        const d = trap ? r2((up ? up.d : from + 0.03) - Math.max(0.03, 0.004 * stand)) : r2(stand + 3), work = trap ? r2(push + Math.max(4, 0.5 * stand)) : r2(Math.max(10, 1.5 * stand));
        const land = r2(part.dieLand || Math.max(0.5, to * 0.15)), [coneR, landR] = radii(from + 0.03, to, half, land, part.dieR || Math.max(0.3, 0.1 * from), part.dieLandR || Math.max(0.3, 0.1 * to));
        out.push({ station: s.station, kind: 'extrude', trap, name: `${trap ? 'Trap' : 'Open'} extrusion die, station ${s.station}`, ...(up ? { upper: up, held: r2(long), slack: r2(push) } : {}), bore: r2(from + 0.03), exit: r2(to), halfAngle: half, land, coneR: r2(coneR), landR: r2(landR), relief: r2(to + 2 * (part.dieRelief || 0.1)), red: r2(100 * red), closed: trap, entry: r2(up ? Math.max(1, long - push) : trap ? long : thick.length ? Math.min(Math.max(5, from), Math.max(1, long - push)) : Math.max(5, from)), below: r2(Math.max(8, deep)), forceKN: s.forceKN, ...pick(fit(from / 2, s.meanMPa, up ? 1.2 * up.d : undefined, 'extrude')) });
        out.push({ station: s.station, kind: 'pin', push: true, trap, name: `${trap ? 'Trap' : 'Open'} extrusion punch, station ${s.station}`, wide: r2(stand), d, clear: trap ? r2((up ? up.d : from + 0.03) - d) : 0, goes: r2(push), long: work, headD: r2(Math.max(1.6 * d, d + 4)), headH: r2(Math.max(4, 0.5 * d)), edgeR: r2(Math.max(0.2, 0.02 * d)), limit: PUSH, pressureMPa: r2((s.forceKN * 1000) / ((Math.PI / 4) * stand ** 2)), forceKN: s.forceKN, insertOD: r2(Math.max(1.6 * d, d + 4)), ringOD: 0 });
      }
      if (s.kind === 'preform' && s.cone && part.slideCone && !S.slice(0, i).some((q) => q.cone)) {
        /* sliding cone punch: a sleeve with the cone stands on the die face under a spring, a pin in it drives the wire in. Only for the first cone: the next sleeve would not go over a cone that is there */
        const high = c.headVol / (Math.PI * (c.dWire / 2) ** 2), guide = r2(Math.max(10, 1.5 * c.dWire)); out.push({ station: s.station, kind: 'cone', sliding: true, name: `Sliding cone punch, station ${s.station}`, big: s.cone.big, small: s.cone.small, depth: r2(ROOM * s.cone.h), gap: 0, guide, pinD: r2(s.cone.small - 0.03), travel: r2(high - ROOM * s.cone.h), wire: r2(high), bottomR: 0.3, angle: r2((Math.atan((s.cone.big - s.cone.small) / 2 / s.cone.h) * 180) / Math.PI), forceKN: s.forceKN, ...pick(fit(s.cone.big / 2, s.meanMPa, undefined, 'cone')) });
      } else if (s.kind === 'preform' && s.cone) out.push({ station: s.station, kind: 'cone', name: `Cone punch, station ${s.station}`, big: s.cone.big, small: s.cone.small, depth: r2(ROOM * s.cone.h - 0.3), gap: 0.3, mouthR: 0.5, bottomR: 0.5, angle: r2((Math.atan((s.cone.big - s.cone.small) / 2 / s.cone.h) * 180) / Math.PI), forceKN: s.forceKN, ...pick(fit(s.cone.big / 2, s.meanMPa, undefined, 'cone')) });
      if (s.kind === 'finish') {
        const q = cavity(part, c.headVol), wide = Math.max(q.corner, q.flangeD); out.push({ station: s.station, kind: 'finish', name: `Finish punch, station ${s.station}`, cavity: q, depth: r2(q.depth), ...((part.splitInsert && q.hex) || q.pocket ? { split: true } : {}), forceKN: s.forceKN, ...pick(fit(wide / 2, s.meanMPa * (c.hexFill ? c.hexFill.cornerFactor : 1), undefined, 'finish')) });
        if (part.shankL > 0.5) out.push({ station: s.station, kind: 'heading', name: 'Heading die', bore: r2(part.shankD + room(part.steps[0])), rootR: r2(Math.max(0.2, part.shankD * 0.05)), long: r2(part.shankL), steps: part.steps.map((g) => [r2(g.d + room(g)), r2(g.l)]), seat: q.die ? { line: q.die, deep: q.seat, wide: r2(2 * Math.max(...q.die.map((d) => d[0]))) } : null, ...(q.held ? { split: true } : {}), forceKN: s.forceKN, ...pick(q.held ? fit(q.flangeD / 2, s.meanMPa, undefined, 'heading') : fit((part.shankD + 0.05) / 2, s.meanMPa, Math.max(wide * 0.6, q.die ? 1.8 * Math.max(...q.die.map((d) => d[0])) : 0), 'heading')) });
      }
      if (s.kind === 'recess' && part.shankL > 0.5) { const seat = socketSeat(part, c.headVol); if (seat) out.push({ station: s.station, kind: 'heading', socket: true, name: `Socket die, station ${s.station}`, bore: r2(part.shankD + room(part.steps[0])), rootR: r2(Math.max(0.2, part.shankD * 0.05)), long: r2(part.shankL), steps: part.steps.map((g) => [r2(g.d + room(g)), r2(g.l)]), seat, ...(seat.line[1][0] > part.shankD / 2 + 0.2 && seat.line[1][1] < 1e-6 ? { split: true } : {}), lead: LEAD, forceKN: s.forceKN, ...pick(fit(seat.wide / 2, Math.min(1500, (s.forceKN * 1000) / (Math.PI * (seat.wide / 2) ** 2)), undefined, 'heading')) }); }
      if (s.kind === 'recess') { const q = s.recess, wide = q.kind === 'hex' ? q.af * 1.1547 : q.d, head = Math.max(part.headD, part.flangeD, part.headShape === 'hex' || part.headShape === 'bihex' ? part.headD * 1.1547 : 0); out.push({ station: s.station, kind: 'pin', name: `Recess pin, station ${s.station}`, shape: q, wide: r2(wide), long: r2(q.depth + 3), guide: r2(head + 0.05), ...((seat) => (seat ? { inDie: true, body: r2(seat.wide - 0.05) } : {}))(part.shankL > 0.5 && socketSeat(part, c.headVol)), face: faceOf(part, c.headVol, q, wide), pressureMPa: s.pressureMPa, forceKN: s.forceKN, insertOD: r2(Math.max(head * 1.3, wide * 2.4)), ringOD: 0 }); }
    });
    if (part.boreD > 0 || part.rIn > 0) { const bd = part.boreD || 2 * part.rIn; out.push({ station: c.stages.at(-1).station, kind: 'mandrel', name: 'Mandrel', d: r2(bd), long: r2((part.headH || 6) + (part.flangeH || 0) + 12), insertOD: r2(bd), ringOD: 0, fitDia: 0, fitRadius: 0, status: 'SAFE' }); }
    return out;
  }
  const pick = (f) => ({ insertOD: f.insertOD, ringOD: f.ringOD, fitRadius: f.interferenceMm, fitDia: f.interferenceDiaMm, borePressureMPa: f.borePressureMPa, safetyRing: f.safetyRing, status: f.status });
  const pinText = (q) => (q.kind === 'hex' ? `hexagon ${q.af} across flats` : q.kind === 'poly' ? `${q.n} sides, ${q.af} across flats` : q.kind === 'round' ? `Ø${q.d}` : `section of ${q.area || '?'} mm², Ø${q.d} outside`);
  const words = (t) => {
    if (t.kind === 'mandrel') return `${t.name}: bore Ø${t.d}, ${t.long} long`;
    if (t.push) return `${t.name}: Ø${t.d}, ${t.trap ? `${t.clear.toFixed(2)} mm clearance in the bore, goes ${t.goes} mm in` : `flat, stays above the die, way ${t.goes} mm`}, working length ${t.long}, head Ø${t.headD} × ${t.headH}; about ${Math.round(t.pressureMPa)} of ${t.limit} MPa by formula`;
    if (t.kind === 'pin') return `${t.name}: ${pinText(t.shape)}, goes ${t.shape.depth} deep, ${t.face ? 'round it the punch has the form of the finished head, ' : ''}head held in ${t.inDie ? `the die insert, its body Ø${t.body} runs in the same pocket` : `Ø${t.guide}`}; about ${Math.round(t.pressureMPa)} MPa by a rule of thumb`;
    const fit = `insert Ø${t.insertOD}, ring Ø${t.ringOD}, interference ${t.fitDia.toFixed(3)} mm on the diameter (${t.fitRadius.toFixed(3)} on the radius)${t.status === 'SAFE' ? '' : `, ${t.status}: see the die note`}`;
    if (t.kind === 'extrude') return `${t.name}: bore Ø${t.bore}, exit Ø${t.exit}, half angle ${t.halfAngle}°, radius ${t.coneR} from the bore to the cone and ${t.landR} from the cone to the land, land ${t.land}, behind it Ø${t.relief}, ${t.upper ? `above it Ø${t.upper.d}, ${t.upper.l} deep, for the thick end; ${t.slack} mm of the thin wire stand in it without a wall and may thicken` : t.closed ? `the whole wire is held (${t.entry} deep)${t.red > 25 ? `, because ${Math.round(t.red)} % is more than a free wire stands` : ''}` : `wire held ${t.entry} deep`}; ${fit}`;
    if (t.sliding) return `${t.name}: sleeve Ø${t.big} to Ø${t.small}, ${t.depth} deep, side ${t.angle}°, pin Ø${t.pinD} in it; the sleeve stands on the die, the pin goes ${t.travel} mm on; ${fit}`;
    if (t.kind === 'cone') return `${t.name}: Ø${t.big} to Ø${t.small}, ${t.depth} deep, side ${t.angle}°; ${fit}`;
    if (t.kind === 'heading') return `${t.name}: bore ${t.steps.map(([d, l]) => `Ø${d} × ${l}`).join(', then ')}${t.socket ? `, pocket of the head Ø${t.seat.wide}, ${r2(t.seat.deep)} deep: the head stands in it up to its top and the punch runs ${t.lead} mm into it` : t.seat ? `, seat of the head ${r2(t.seat.deep)} deep, Ø${t.seat.wide}` : `, radius ${t.rootR} at the head`}${t.split ? '; the insert is split at the floor of the pocket: the pocket goes through the upper one, the bore through the lower one' : ''}; ${fit}`;
    if (t.split) return `${words({ ...t, split: false })}; insert split at the bottom of the ${t.cavity.hex ? 'hexagon: the hexagon' : 'pocket: the bore'} goes through it and a carbide pin of its own closes it`;
    const q = t.cavity; if (q.pot) return `${t.name}: flat, in a die Ø${q.size}, stops ${r2(q.gap)} above the bottom; ${fit}`; if (q.flat) return `${t.name}: flat, stops ${r2(q.gap)} above the bottom of the head; ${fit}`; if (q.pre) return `${t.name}: makes the head for the socket, Ø${q.size} at its rim, ${q.depth} deep, ${q.sunk || q.domed ? '' : `chamfer 45°, `}${q.held ? `the head stands in the die insert, the punch stops ${r2(q.gap - q.seat)} above it` : `stops ${r2(q.gap)} above the die`}, so this head is ${r2(q.depth + q.gap)} high at most${q.dent ? `; a cone Ø${r2(2 * q.dent.a)} × ${q.dent.d} of ${q.dent.angle}° in its middle makes the dent that leads the pin` : ''}; ${fit}`; if (q.shaped) return `${t.name}: shaped like the top of the head, Ø${q.flangeD} at its rim, ${q.depth} deep, stops ${r2(q.gap)} above the bottom of the head${q.full ? '. THE CAVITY IS TOO SMALL FOR THE METAL' : ''}; ${fit}`; return `${t.name}: ${q.hex ? `hexagon ${q.size} across flats, edges R${q.edgeR} (Ø${q.corner} sharp)` : `Ø${q.size}`}, ${t.depth} deep${q.flangeD ? `, flange pocket Ø${q.flangeD} × ${r2(q.rim)}${q.cone ? ` with ${r2(q.cone)}° cone` : ''}` : ''}, stops ${r2(q.gap)} above the die${q.full ? '. THE CAVITY IS TOO SMALL FOR THE METAL' : ''}; ${fit}`;
  };

  /* ---------------- the drawing: every tool cut in half, working side up ---------------- */
  function half(t, sharp) {      // inner outline [r, y] of the insert from the working face downwards
    if (t.kind === 'extrude') { const a = (t.bore - t.exit) / 2 / Math.tan(rad(t.halfAngle)), u = t.upper ? t.upper.l : 0, y1 = -u - t.entry, y2 = y1 - a, y3 = y2 - t.land; const B = t.bore / 2, E = t.exit / 2, one = [B, y1], two = [E, y2]; return [...(u ? [[t.upper.d / 2, 0], [t.upper.d / 2, -u]] : []), [B, -u], ...(sharp ? [one, two] : [...arc([B, -u], one, two, t.coneR), ...arc(one, two, [E, y3], t.landR)]), [E, y3], [t.relief / 2, y3], [t.relief / 2, y3 - t.below]]; }
    if (t.kind === 'heading') { const o = []; let y = 0; if (t.seat) { for (const [r, z] of t.seat.line.slice(1).reverse()) o.push([r, z - t.seat.deep]); y = -t.seat.deep; } for (const [d, l] of t.steps) { o.push([d / 2, y]); y -= l; o.push([d / 2, y]); } return o.filter((q, i) => !i || Math.abs(q[0] - o[i - 1][0]) + Math.abs(q[1] - o[i - 1][1]) > 1e-3); }
    if (t.sliding) return [[t.big / 2, 0], [t.small / 2, -t.depth], [t.small / 2, -t.depth - t.guide]];
    if (t.kind === 'cone') return [[t.big / 2, 0], [t.small / 2, -t.depth], [0, -t.depth]];
    const q = t.cavity, p = q.punch || Head().headPunch({ ...q, rootR: 0, outer: 1000 })(0).slice(1); return p.map(([r, z]) => [r, -z]);
  }
  /* k: size of the letters and arrows against 2.5 mm, for very small and very large tools; style: name of the dimension style that belongs to it */
  function draw(list, x0 = 0, y0 = 0, k = 1, style = 'FORGE') {
    const out = []; let x = x0;
    const text = (px, y, s, h = 2.5 * k) => out.push({ type: 'text', layer: 'DIMS', x: px, y, h, rot: 0, text: s.replace(/Ø/g, '%%c').replace(/°/g, '%%d') });
    const dia = (cx, d, y, oy) => out.push({ type: 'dim', layer: 'DIMS', dimstyle: style, rot: 0, text: '%%c<>', x1: cx - d / 2, y1: y, x2: cx + d / 2, y2: y, ox: cx, oy });
    const deep = (px, y1, y2, ox) => out.push({ type: 'dim', layer: 'DIMS', dimstyle: style, rot: Math.PI / 2, text: '', x1: px, y1, x2: px, y2, ox, oy: (y1 + y2) / 2 });
    for (const t of list) {
      if (t.push) {
        /* the punch of an extrusion: working end up */
        const w = t.d / 2, H = t.headD / 2, cx = x + H + 22 * k, low = y0 - t.long, foot = low - t.headH; out.push({ type: 'pline', layer: 'INSERT', closed: true, pts: [[-w, y0], [w, y0], [w, low], [H, low], [H, foot], [-H, foot], [-H, low], [-w, low]].map(([r, y]) => ({ x: cx + r, y })) }, { type: 'line', layer: 'CENTER', x1: cx, y1: y0 + 5 * k, x2: cx, y2: foot - 5 * k });
        dia(cx, t.d, y0, y0 + 8 * k); dia(cx, t.headD, foot, foot - 8 * k); deep(cx + w, y0, low, cx + H + 8 * k); deep(cx + H, y0, foot, cx + H + 15 * k);
        let y = foot - 20 * k; for (const q of [t.name.toUpperCase(), t.trap ? `CLEARANCE ${t.clear.toFixed(2)} IN THE BORE, GOES ${t.goes} IN` : `STAYS ABOVE THE DIE, WAY ${t.goes}`, `EDGE R${t.edgeR}, R${r2(Math.max(0.5, t.d * 0.1))} UNDER THE HEAD`, `HIGH SPEED STEEL, ABOUT ${Math.round(t.pressureMPa)} OF ${t.limit} MPA`, 'START VALUES BY RULES AND FORMULAS. NOT PROVEN.']) { text(cx - H, y, q); y -= 4.5 * k; } x = cx + Math.max(H + 14 * k, 60 * k); continue;
      }
      if (t.kind === 'pin') {
        /* a domed head: the punch round the pin has the form of the head and runs in the bore that holds its rim */
        const face = t.face, R = face ? face[face.length - 1][0] : (t.body || t.insertOD) / 2, w = t.wide / 2, cx = x + R + 22 * k, top = y0, foot = y0 - (face ? face[0][1] : t.long), low = Math.min(foot, y0 - (face ? Math.max(...face.map((q) => q[1])) : 0)) - Math.max(8, t.insertOD * 0.5), side = face ? face.map(([r, z]) => [r, y0 - z]) : [[w, foot], [R, foot]];
        out.push({ type: 'pline', layer: 'INSERT', closed: true, pts: [[-R, low], ...side.slice().reverse().map(([r, y]) => [-r, y]), [-w, top], [w, top], ...side, [R, low]].map(([r, y]) => ({ x: cx + r, y })) }, { type: 'line', layer: 'CENTER', x1: cx, y1: y0 + 5 * k, x2: cx, y2: low - 5 * k });
        out.push({ type: 'dim', layer: 'DIMS', dimstyle: style, rot: 0, text: t.shape.kind === 'hex' ? '' : '%%c<>', x1: cx - w, y1: top, x2: cx + w, y2: top, ox: cx, oy: y0 + 8 * k }); deep(cx + w, top, foot, cx + R + 8 * k); dia(cx, 2 * R, low, low - 8 * k); if (face) deep(cx + R, top, side[side.length - 1][1], cx + R + 15 * k);
        let y = low - 20 * k; for (const q of [t.name.toUpperCase(), pinText(t.shape).toUpperCase().replace('HEXAGON', 'HEX') + `, ${t.shape.depth} DEEP IN THE HEAD`, ...(face ? ['ROUND THE PIN THE FORM OF THE FINISHED HEAD'] : []), `HEAD HELD IN ${t.inDie ? 'THE DIE INSERT' : `Ø${t.guide}`}, PRESSURE ABOUT ${Math.round(t.pressureMPa)} MPA`, 'START VALUES BY RULES AND FORMULAS. NOT PROVEN.']) { text(cx - R, y, q); y -= 4.5 * k; } x = cx + Math.max(R + 14 * k, 60 * k); continue;
      }
      const p = half(t), key = half(t, true), low = Math.min(...p.map((q) => q[1])), closed = p.at(-1)[0] === 0, bottom = closed ? low - Math.max(6, t.insertOD * 0.3) : low, R = t.ringOD / 2, I = t.insertOD / 2, cx = x + R + 22 * k, at = (r, y) => ({ x: cx + r, y: y0 + y });
      const poly = (pts, layer) => out.push({ type: 'pline', layer, closed: true, pts });
      if (closed) poly([at(-I, 0), ...p.map(([r, y]) => at(-r, y)), ...p.slice(0, -1).reverse().map(([r, y]) => at(r, y)), at(I, 0), at(I, bottom), at(-I, bottom)], 'INSERT');
      else for (const s of [-1, 1]) poly([at(s * I, 0), ...p.map(([r, y]) => at(s * r, y)), at(s * I, bottom)], 'INSERT');
      for (const s of [-1, 1]) poly([at(s * I, 0), at(s * R, 0), at(s * R, bottom), at(s * I, bottom)], 'RING');
      out.push({ type: 'line', layer: 'CENTER', x1: cx, y1: y0 + 5 * k, x2: cx, y2: y0 + bottom - 5 * k });
      let up = y0 + 8 * k; const D = (d, y) => { dia(cx, d, y0 + y, up); up += 7 * k; };
      if (t.kind === 'finish' && t.cavity.shaped) { if (!t.cavity.flat) D(t.cavity.flangeD, 0); }
      else if (t.kind === 'finish') { const q = t.cavity, foot = q.flangeD ? q.rim + ((q.flangeD - q.size) / 2) * Math.tan(rad(q.cone)) : 0; out.push({ type: 'dim', layer: 'DIMS', dimstyle: style, rot: 0, text: q.hex ? 'HEX <>' : '%%c<>', x1: cx - q.size / 2, y1: y0 - foot, x2: cx + q.size / 2, y2: y0 - foot, ox: cx, oy: up }); up += 7 * k; if (q.flangeD) D(q.flangeD, 0); }
      else if (t.sliding) { dia(cx, t.small, y0 + low, y0 + bottom - 8 * k); D(t.big, 0); deep(cx - t.big / 2, y0, y0 - t.depth, cx - R - 8 * k); }
      else if (t.kind === 'cone') { dia(cx, t.small, y0 - t.depth, y0 + bottom - 8 * k); D(t.big, 0); }
      else if (t.kind === 'heading') { if (t.seat) D(t.seat.wide, 0); let y = t.seat ? -t.seat.deep : 0; t.steps.forEach(([d, l], i) => { if (i === t.steps.length - 1 && i) dia(cx, d, y0 + low, y0 + bottom - 8 * k); else D(d, y); if (t.steps.length > 1 || t.seat) deep(cx - d / 2, y0 + y, y0 + y - l, cx - R - 8 * k); y -= l; }); }
      else { D(t.bore, t.upper ? -t.upper.l : 0); if (t.upper) { D(t.upper.d, 0); deep(cx - t.upper.d / 2, y0, y0 - t.upper.l, cx - R - 8 * k); } if (t.kind === 'extrude') dia(cx, t.exit, y0 + key[t.upper ? 5 : 3][1], y0 + bottom - 8 * k); }
      const inner = t.kind === 'extrude' ? key[t.upper ? 3 : 1][1] : low, two = low < -0.05 && inner > bottom + 0.01; if (two) deep(cx + p[0][0], y0, y0 + inner, cx + R + 8 * k); deep(cx + R, y0, y0 + bottom, cx + R + (two ? 15 : 8) * k); D(t.insertOD, 0); D(t.ringOD, 0);
      if (t.kind === 'finish' && t.cavity.flangeD && t.cavity.rim) deep(cx - t.cavity.flangeD / 2, y0, y0 - t.cavity.rim, cx - R - 8 * k);
      const left = cx - R; let y = y0 + bottom - 20 * k; const say = (s) => { text(left, y, s); y -= 4.5 * k; };
      say(t.name.toUpperCase()); say(`INTERFERENCE ${t.fitDia.toFixed(3)} ON DIAMETER (${t.fitRadius.toFixed(3)} ON RADIUS)`);
      if (t.kind === 'extrude') [`HALF ANGLE ${t.halfAngle}°, LAND ${t.land}, RELIEF Ø${t.relief}`, `R${t.coneR} BORE TO CONE, R${t.landR} CONE TO LAND`].forEach(say); if (t.sliding) { say(`SLEEVE ON A SPRING. SIDE ${t.angle}°, R${t.bottomR} AT THE TOP OF THE CONE`); say(`PIN Ø${t.pinD} RUNS IN IT, SPRING TRAVEL ${r2(t.travel + 1.5)} OR MORE`); } else if (t.kind === 'cone') say(`SIDE ${t.angle}°, R${t.mouthR} AT THE MOUTH, R${t.bottomR} INSIDE`); if (t.kind === 'heading') say(t.socket ? `POCKET OF THE HEAD ${r2(t.seat.deep)} DEEP, THE PUNCH RUNS ${t.lead} INTO IT` : t.seat ? `SEAT OF THE HEAD ${r2(t.seat.deep)} DEEP` : `R${t.rootR} AT THE HEAD`); if (t.kind === 'extrude') say(t.upper ? `TRAP EXTRUSION: ${Math.round(t.red)} % REDUCTION, ${t.slack} OF WIRE WITHOUT A WALL` : t.closed ? `TRAP EXTRUSION, THE WHOLE WIRE IS HELD: ${Math.round(t.red)} % REDUCTION` : `OPEN EXTRUSION: ${Math.round(t.red)} % REDUCTION`);
      if (t.kind === 'finish') { if (t.cavity.hex) say(`EDGES R${t.cavity.edgeR}, Ø${t.cavity.corner} SHARP`); if (t.cavity.cone) say(`FLANGE CONE ${r2(t.cavity.cone)}°`); if (t.cavity.sunk) say(`FLOOR OF THE POCKET Ø${r2(2 * t.cavity.punch[1][0])}`); if (t.cavity.dent) say(`GUIDE CONE Ø${r2(2 * t.cavity.dent.a)} × ${t.cavity.dent.d}, ${t.cavity.dent.angle}°`); say(t.cavity.held ? `STOPS ${r2(t.cavity.gap - t.cavity.seat)} ABOVE THE DIE INSERT` : t.cavity.flat || !t.cavity.die ? `STOPS ${r2(t.cavity.gap)} ABOVE THE DIE` : `STOPS ${r2(t.cavity.gap)} ABOVE THE BOTTOM OF THE HEAD, ${r2(t.cavity.gap - t.cavity.seat)} ABOVE THE DIE`); }
      if (t.split && t.kind === 'heading') { for (const s of [-1, 1]) out.push({ type: 'line', layer: 'INSERT', x1: cx + (s * t.seat.wide) / 2, y1: y0 - t.seat.deep, x2: cx + s * I, y2: y0 - t.seat.deep }); say('INSERT SPLIT AT THE FLOOR OF THE POCKET'); }
      else if (t.split) { for (const s of [-1, 1]) out.push({ type: 'line', layer: 'INSERT', x1: cx + s * t.cavity.size / 2, y1: y0 + low, x2: cx + s * t.cavity.size / 2, y2: y0 + bottom }); say(`INSERT SPLIT: THE ${t.cavity.hex ? 'HEXAGON' : 'BORE'} GOES THROUGH IT,`); say(`A CARBIDE PIN OF ITS OWN CLOSES IT ${t.depth} DEEP`); }
      say('START VALUES BY RULES AND FORMULAS. NOT PROVEN.'); x = cx + Math.max(R + 14 * k, 60 * k);
    }
    return out;
  }

  /* ---------------- every blow pressed step by step ---------------- */
  /* job.blows in the order of the stations: { kind: 'extrude' | 'cone' | 'finish' | 'recess', name, station, ... }. */
  function headJob(res) {
    const c = res.best, part = res.part, S = c.stages, cones = S.filter((s) => s.kind === 'preform' && s.cone), flat = S.filter((s) => s.kind === 'preform' && !s.cone);
    const why = flat.length ? 'the wire is too thick for a cone preform, and without one the calculation has no shape for the first blow' : '';
    const skin = part.recess && PTF() && PTF().recessWall ? PTF().recessWall(part) : null; if (skin && skin.through) return { why: 'the recess breaks through the head, make it smaller or less deep' };
    if (why) return { why }; const q = cavity(part, c.headVol); if (q.full && part.processMode !== 'open_flash') return { why: 'the cavity is too small for the metal' };
    const wide = Math.max(q.corner, q.flangeD, ...cones.map((s) => s.cone.big)), outer = r2(wide / 2 + Math.max(2.5, wide * 0.25) + (q.flashLand || 0)), blows = [], list = tools(res), last = (g) => g[g.length - 1];
    /* the shoulder lies partly in the thick piece (stage-sheet.js draws it so): the wire that stands on the cone at first goes in by that much more */
    S.forEach((s, i) => {
      if (s.kind === 'extrude') { const t = list.find((x) => x.kind === 'extrude' && x.station === s.station), was = last(S[i - 1].segs), now = last(s.segs); blows.push({ kind: 'extrude', name: s.name, station: s.station, from: was.d, eps0: 2 * Math.log(c.dWire / was.d), bore: t.bore, exit: now.d, angle: t.halfAngle, land: t.land, coneR: t.coneR, landR: t.landR, relief: t.relief, entry: t.held || t.entry, free: !t.closed, ...(t.slack ? { slack: t.slack } : {}), push: r2((now.l * now.d ** 2) / was.d ** 2 + above(was.d, now.d, t.halfAngle)), long: same(S[i - 1].segs, was.d), tip: now.l }); }
      if (s.cone) blows.push({ kind: 'cone', name: cones.length > 1 ? `Cone preform ${cones.indexOf(s) + 1}` : 'Cone preform', station: s.station, ...(list.some((t) => t.sliding && t.station === s.station) ? { sliding: true, high: c.headVol / (Math.PI * (c.dWire / 2) ** 2) } : {}), ...s.cone, h: ROOM * s.cone.h, depth: ROOM * s.cone.h - 0.3, gap: 0.3, mouth: 0.5, bottom: 0.5, outer });
      if (s.kind === 'finish') blows.push({ kind: 'finish', name: 'Finish blow', station: s.station, ...q, outer });
      if (s.kind === 'recess') { const rec = s.recess || part.recess; if (rec && (rec.af || rec.d) && rec.depth > 0) blows.push({ ...rec, recessKind: rec.kind, kind: 'recess', name: 'Recess punch', station: s.station, hex: rec.kind === 'hex' || rec.kind === 'polygon', potR: r2(Math.max(q.corner, q.flangeD || 0) / 2), ...(heldIn(part, q) ? { held: holder(part, c.headVol) } : {}), outer }); }
    });
    const cone = blows.filter((b) => b.kind === 'cone').pop() || null, head = blows.find((b) => b.kind === 'finish'), rIn = part.boreD ? part.boreD / 2 : (part.rIn || 0);
    const spm = Number.isFinite(part.spm) ? part.spm : 90, tempC = Number.isFinite(part.tempC) ? part.tempC : 20, areaNet = Math.max(0.5, Math.PI * ((c.dWire / 2) ** 2 - rIn ** 2));
    const dwellSec = Number.isFinite(part.dwellSec) ? part.dwellSec : (tempC > 100 ? 0.8 : 0.4), reheatC = Number(part.reheatC) || 0, flashRadiusMm = q.flashLand ? r2(Math.max(q.corner, q.flangeD) / 2) : 0;
    return { d: c.dWire, rIn, shank: part.shankD, h: c.headVol / areaNet, volume: c.headVol, matKey: part.matKey, processMode: part.processMode || 'closed', tempC, dwellSec, reheatC, ...(part.kFactor && part.kFactor !== 1 ? { kFactor: part.kFactor } : {}), dieCompliance: part.coupledDie === false ? 0 : 1.8e-5, elementKill: part.elementKill !== false, flashRadiusMm, spm, ramSpeed: Math.max(20, spm * 1.2), coupled: tempC > 40 || Boolean(part.coupled), friction: part.friction, outer, under: last(S.filter((s) => s.kind === 'finish').concat(S.slice(-1)).slice(0, 1)).segs.slice(1).map((q) => ({ d: q.d, l: q.l })), blows, tools: list.filter((t) => ['extrude', 'cone', 'finish', 'heading', 'pin'].includes(t.kind)), cone, head, recess: !!part.recess, press: part.maxPressKN, key: keyOf(res) };
  }
  const keyOf = (res) => JSON.stringify([res.part, res.best.dWire]);
  /* outlines of the tools of one blow, at the height where they stand at the end; z = 0 is the lower end of the calculated metal */
  function outlines(b) {
    /* sliding: the sleeve stands on the die and is taken as held there; the force that wants to lift it is added up afterwards (springOf) */
    if (b.sliding) { const top = b.high + 2; return { punch: () => [[b.small / 2, 0], [0, 0]], die: [[0, 0], [b.big / 2, 0], [b.small / 2, b.h], [b.small / 2, top], [b.outer, top]], depth: 0, gap: b.h }; }
    if (b.kind === 'cone') return { punch: Head().conePunch(b), die: null, depth: b.depth, gap: b.gap };
    if (b.kind === 'finish') return { punch: punchOf(b), die: dieOf(b), depth: b.depth, gap: b.gap };
    if (b.kind === 'recess' && b.held) { const q = b.held, top = q.seat + 20; return { punch: pinIn(b), die: [...(q.die || [[0, 0]]), [q.R, q.die ? q.seat : 0], [q.R, top], [b.outer, top]].filter((p, i, l) => !i || Math.hypot(p[0] - l[i - 1][0], p[1] - l[i - 1][1]) > 1e-6), depth: 0, gap: 0.5 }; }
    if (b.kind === 'recess') { const R = Math.max(b.potR || 5, (b.af || b.d || 4) * 0.75); return { punch: Head().recessPunch(b), die: [[0, 0], [R, 0], [R, 20], [b.outer, 20]], depth: 0, gap: Math.max(0.5, b.gap || 1) }; }
    const E = b.exit / 2, T = Math.tan(rad(b.angle)), at = b.bore / 2, B = at + (b.free ? 0.01 * b.from : 0), h = (at - E) / T, up = (B - at) / T, low = b.tip + 1.5, wall = B + Math.max(4, B * 1.5), top = low + h + b.entry, rel = Math.max(E + 0.1, b.relief / 2);
    /* free: a wire that is not held stays below its yield point and does not touch the bore. The calculation knows no elastic metal, there it creeps outwards by thousandths and would
     * rub; so its bore is a hundredth wider, the cone goes on up to it */
    const above = b.long > b.entry + 1 ? [[wall, top]] : [[B, low + h + b.long + 1], [wall, low + h + b.long + 1]];      // a free wire stands out of the die; a held one never does
    return { punch: () => [[b.from / 2, 0], [0, 0]], die: [[rel, 0], [rel, low - b.land - 0.05], [E, low - b.land], ...arc([E, low - b.land], [E, low], [B, low + h + up], b.landR || 0), ...arc([E, low], [B, low + h + up], [B, top + 1], b.coneR || 0), ...(b.long > b.entry + 1 ? [[B, top]] : []), ...above], depth: 0, gap: low + h + b.long - b.push, start: low + h, outer: wall, tail: low - b.land };
  }
  /* force of the metal on the cone of a sleeve along the axis, in kN: what its spring has to hold. Rubbing holds a steep sleeve down, but oil may take that away: so the pressure alone
   * counts where it gives more */
  function lift(f, b) {
    const S = (f.body.nr + 1) * (f.body.nz + 1), a = Math.atan((b.big - b.small) / 2 / b.h); let real = 0, bare = 0; for (const c of f.touch || []) { const q = c.f && c.f[1]; if (!q || !(c.p[1] > 0)) continue; const z = f.body.planes[Math.floor(c.a / S)].p[c.a % S][1], wall = q[2] < 0 || Math.hypot(q[0], q[1]) > 0.7 * q[2]; if (!wall || z > b.h) continue; real -= q[2]; bare += c.p[1] * Math.sin(a); }
    return (12 * Math.max(0, real, bare)) / 1000;
  }
  /* the spring of a sliding punch. wantN: preload, endN: at the end of the way; both with a reserve over the calculated force, rate between them */
  function springOf(run, b) {
    const way = run.frames.filter((f) => f.touch).map((f) => [f.way, lift(f, b)]); if (!way.length) return null; const S = run.stroke, most = way.reduce((m, q) => Math.max(m, q[1]), 0), early = way.filter((q) => q[0] <= 0.955 * S).reduce((m, q) => Math.max(m, q[1]), 0), up = (v, n) => Math.ceil(v / n) * n;
    /* at every place of the way the spring must be stronger; a linear spring from the preload on */
    const F0 = up(Math.max(200, 1200 * early), 100), rate = up(Math.max(0, ...way.map(([x, f]) => (x > 0.01 * S ? (1200 * f - F0) / x : 0))), 10); return { curve: way.map(([x, f]) => [+x.toFixed(3), +f.toFixed(3)]), earlyKN: early, mostKN: most, preloadN: F0, rateNmm: rate, endN: Math.round(F0 + rate * S), travel: r2(S + 1.5), stroke: r2(S), press: rate > 0 ? r2(F0 / rate + S) : null, high: b.high };
  }
  /* the factor from trials on the own press (shop-cal.js) */
  const strength = (m, k) => (k > 0 && k !== 1 ? { ...m, K: m.K * k } : m);
  async function simulate(job, mesh, solve, say = () => {}) {
    const H = Head(), F = Flow(), G = H.MESH[mesh] || H.MESH.coarse, size = G.h * Math.cbrt(job.volume), tempC = Number.isFinite(job.tempC) ? job.tempC : 20;
    const set = { matKey: job.matKey, friction: job.friction, mesh, outer: job.outer, tempC, ramSpeed: job.ramSpeed || 100, dieCompliance: job.dieCompliance || 0, elementKill: job.elementKill !== false, ...(job.coupled ? { coupled: true } : {}), ...(job.rIn > 0 ? { mandrel: job.rIn } : {}), mat: strength(job.mat || H.metal(job.matKey), job.kFactor), ...(solve ? {} : { own: F.step }) };
    const solver = solve ? 'CalculiX' : 'Cadora', runs = [], out = (extra) => ({ key: job.key, mesh, solver, runs, cone: runs.filter((r) => r.kind === 'cone').pop() || null, head: runs.find((r) => r.kind === 'finish') || null, recess: runs.find((r) => r.kind === 'recess') || null, done: false, ...extra });
    let body = H.blank(job.d, job.h, Math.max(6, Math.round((job.d / 2 - (job.rIn || 0)) / size)), Math.max(8, Math.round(job.h / size)), job.head.hex ? G.layers : 2, 0, { rIn: job.rIn || 0, tempC }), full = 0;      // a round head is the same all the way round: two planes more are enough
    let prevHead = false;
    for (const b of job.blows) {
      const T = outlines(b), tell = (q) => say({ blow: b.name, ...q });
      if (b.kind === 'extrude') {
        if (solve) continue;      // the comparison with CalculiX is for the head only
        /* round metal needs few planes; the size of the elements follows the wire */
        const n = G === H.MESH.coarse ? 6 : 8, e = b.from / 2 / n, rod = H.blank(b.from, b.long, n, Math.max(10, Math.min(90, Math.round(b.long / (1.3 * e)))), 2, Math.max(0, b.eps0 || 0), { tempC });      // hardened evenly by the extrusions before
        for (const p of rod.planes) p.p = p.p.map(([r, z]) => [r, z + T.start + 0.001]);
        const r = await H.blow(rod, T.punch, 0, T.gap, { ...set, column: true, dieCompliance: 0, outer: T.outer, die: T.die, tail: T.tail, size: e * 1.05 }, null, tell); runs.push({ kind: b.kind, name: b.name, station: b.station, gap: T.gap, ...r }); if (r.reached < 0.999) return out({ lost: 0 }); continue;
      }
      if (prevHead && !solve && F && F.coolDwell && (job.dwellSec > 0 || job.reheatC > 0)) {
        body = F.coolDwell(body, { dwellSec: job.dwellSec, reheatC: job.reheatC, mat: set.mat });
      }
      prevHead = true;
      if (b.kind === 'cone') full = Math.max(full, job.volume / (b.sliding ? (Math.PI * b.h * (b.big ** 2 + b.big * b.small + b.small ** 2)) / 12 : H.room(T.punch, b.gap, b.big / 2)));
      let curGap = T.gap, curDie = T.die;
      if (b.kind === 'recess' && b.held) { const need = H.volume(body) * 1.015, top = Math.max(...body.planes.flatMap((pl) => pl.p.map((q) => q[1]))); curGap = Math.max(0.15, 0.5 * (top - b.depth)); while (H.room(T.punch, curGap, b.held.R, T.die) < need && curGap < top + b.depth) curGap += 0.005; }
      else if (b.kind === 'recess') { const H_head = Math.max(...body.planes.flatMap((pl) => pl.p.map((q) => q[1]))), R_pot = Math.max(b.potR || 5, Math.max(...body.planes.flatMap((pl) => pl.p.map((q) => q[0])))); /* the metal that the pin drives away makes the head higher: the punch stops where all of it has room */ const need = H.volume(body) * (job.head && job.head.held ? FREE_TOP : 1.005); curGap = Math.max(0.4, need / (Math.PI * R_pot * R_pot) - b.depth); while (H.room(T.punch, curGap, R_pot) < need && curGap < H_head) curGap += 0.005; curDie = [[0, 0], [R_pot, 0], [R_pot, H_head + 1.5], [b.outer, H_head + 1.5]]; }
      const r = await H.blow(body, T.punch, T.depth, curGap, { ...set, ...(curDie ? { die: curDie } : {}), ...(b.kind === 'recess' ? { corners: true } : b.flashLand ? { corners: 'side' } : {}), ...(b.kind === 'cone' ? { cone: true } : {}) }, solve, tell); runs.push({ kind: b.kind, name: b.name, station: b.station, gap: curGap, ...(b.sliding ? { sliding: springOf(r, b) } : {}), ...r }); body = r.body; if (r.reached < 0.999) return out({ full });
    }
    const head = runs.find((r) => r.kind === 'finish'), flashR = job.flashRadiusMm || 0;
    let flashVolMm3 = 0, flashWidthMm = 0;
    if (flashR > 0 && head && head.body) {
      /* what lies outside the cavity, measured on the outline of the pressed metal: the mean of the planes */
      const L = head.body.planes.length - 1, width = (pl) => Math.max(...pl.p.map((q) => q[0])) - flashR, outside = (pl) => { const o = H.outline(head.body, pl); let v = 0; for (let i = 1; i < o.length; i++) for (let k = 0; k < 8; k++) { const r = o[i - 1][0] + ((o[i][0] - o[i - 1][0]) * (k + 0.5)) / 8; v += Math.PI * Math.max(0, r * r - flashR * flashR) * ((o[i][1] - o[i - 1][1]) / 8); } return Math.abs(v); };
      const w = Math.max(...head.body.planes.map(width)); if (w > 0.005) { flashWidthMm = r2(w); flashVolMm3 = r2(head.body.planes.reduce((m, pl, j) => m + outside(pl) * (j && j < L ? 1 : 0.5), 0) / L); }
    }
    const end = out({ full, done: true, size: H.measure(head, { ...job.head, matKey: job.matKey }), lost: 1 - H.volume(body) / job.volume, ...(flashWidthMm ? { flashVolMm3, flashWidthMm } : {}) });
    if (!solve && After()) { end.after = After().all(end, job, outlines, set.mat, say); for (const r of runs) for (const f of r.frames) delete f.touch; } return end;
  }
  /* the same beside the window with Cadora's own solver. Answers { result, stop } */
  function apart(job, mesh, say) {
    let w = null, no = null; const result = new Promise((ok, bad) => { no = bad; w = new Worker(new URL('js/flow-worker.js', document.baseURI).href); w.onmessage = (e) => { const d = e.data; if (d.say) say(d.say); else { w.terminate(); if (d.error) bad(new Error(d.error)); else ok(d.sim); } }; w.onerror = (e) => { w.terminate(); bad(new Error(e.message || 'the background work did not start')); }; w.postMessage({ job: { ...job, mat: Head().metal(job.matKey) }, mesh }); });
    return { result, stop: () => { if (w) w.terminate(); no(new Error('cancelled')); } };
  }
  /* answer of the desktop app -> what fea-head.js reads */
  const answer = (r) => ({ time: (r && r.last_time) || 0, nodes: new Map(((r && r.nodes) || []).map((n) => [n.id, [n.ux, n.uy, n.uz, n.peeq]])), force: ((r && r.forces) || []).map((p) => [p.time, p.fz_kn == null ? p.force_kn : p.fz_kn]), why: r && r.log_tail });
  const share = (r, to = 0.955, from = 0) => r.force.filter((q) => q[0] <= to * r.stroke && q[0] >= from * r.stroke).map((q) => q[1]);
  function told(sim, job) {
    const out = [];
    for (const r of sim.runs) {
      const at = r.reached > 0.999 ? '' : `, STOPPED at ${(100 * r.reached).toFixed(0)}% of the stroke`;
      if (r.kind === 'extrude') { const m = share(r, 0.95, 0.3); out.push(`${r.name}: ${m.length ? `about ${(m.reduce((x, y) => x + y, 0) / m.length).toFixed(0)} kN on the way, ` : ''}${r.peak.toFixed(0)} kN at most${at}.`); const b = job.blows.find((q) => q.station === r.station); if (b && b.slack) out.push(`In this blow ${b.slack} mm of the thin wire stand in the wider bore without a wall. The calculation holds them as if they had one; in the press they may thicken. Safer: the whole reduction in the first die, or a smaller step here.`); const pr = b ? (r.peak * 1000) / ((Math.PI / 4) * b.from ** 2) : 0; if (pr > 2200) out.push(`That is ${(Math.round(pr / 50) * 50)} MPa on the extrusion punch, more than high speed steel usually bears (2200 MPa): it would break. Less friction, a thinner wire or smaller steps help.`); }
      if (r.sliding) { const q = r.sliding, n = (v) => `${Math.round(v)} N`; out.push(`Sliding cone punch: the metal presses the sleeve up with ${q.earlyKN.toFixed(1)} kN until 95% of the stroke, ${q.mostKN.toFixed(1)} kN at its end. Spring: preload ${n(q.preloadN)}${q.rateNmm ? `, ${q.rateNmm} N/mm, ${n(q.endN)} at the end` : ' or more'}, way ${q.travel} mm or more (20% reserve; rubbing, which would help to hold the sleeve, is not counted).${q.press ? ` A steel spring is pressed in by ${q.press} mm in all; that should be at most 75% of its possible way.` : ''}${q.endN > 20000 ? ' So much force needs a gas spring or a hydraulic cushion.' : ''} The press gives this force on top of the load below. The calculation holds the sleeve on the die: with a weaker spring it opens and flash comes out.`); }
      if (r.kind === 'cone') { out.push(`${r.name}: ${r.peak.toFixed(0)} kN${at}.`); if (r === sim.cone && sim.full > 0.995) out.push('The room in the cone punch is no larger than the metal, so its load shoots up in the last hundredths of a millimetre. Set the press to stop a little earlier.'); }
    }
    if (!sim.head) { out.push('The blows after this one were not calculated.'); return out; }
    out.push(`Finish blow: ${sim.done ? `${Math.max(0, ...share(sim.head)).toFixed(0)} kN at 95% of the stroke, ${sim.head.peak.toFixed(0)} kN at its end` : `STOPPED at ${(100 * sim.head.reached).toFixed(0)}% of the stroke (${sim.head.peak.toFixed(0)} kN so far): no statement about the finished head`}.`); if (!sim.done) return out;
    if (sim.recess) out.push(`Recess punch blow: ${sim.recess.reached > 0.999 ? `${Math.max(0, ...share(sim.recess)).toFixed(0)} kN at 95% of the stroke, ${sim.recess.peak.toFixed(0)} kN at its end, where the load shoots up because the die is full: stop the press a little earlier` : `${sim.recess.peak.toFixed(0)} kN`}${sim.recess.reached > 0.999 ? '' : `, STOPPED at ${(100 * sim.recess.reached).toFixed(0)}%`}.`);
    const s = sim.size, F = s.flange, q = job.head; if (q.hex) out.push(`Width over the edges ${s.corners.toFixed(2)} of ${s.cavity.toFixed(2)} mm at the widest place.`); const edge = q.hex && cornerFill(sim, job, 1.106 * q.size); if (edge) out.push(`Corners: ${(1.106 * q.size).toFixed(2)} mm or more over ${edge.full.toFixed(2)} of the ${edge.high.toFixed(2)} mm of their height${edge.gap > 0.05 ? `; most is missing ${edge.at.toFixed(1)} mm above the die, ${edge.gap.toFixed(2)} mm on a side` : ''}.`); if (q.shaped) out.push(`${q.pre ? 'Head before the socket:' : 'Head'} Ø${F[0].toFixed(2)} at its widest place, ${q.domed ? `at most Ø${q.size}: the pin drives it out to its full size` : `wanted Ø${q.size}`}.${q.more > 0.02 ? ` The wire brings a little more metal than the head needs, so it gets about ${q.more.toFixed(2)} mm thicker: shorten the wire in the trial until it fits.` : ''}`); else if (q.more > 0.02) out.push(`Chamfer and rounded edges leave less room than the wire brings, so the head gets about ${q.more.toFixed(2)} mm higher: shorten the wire in the trial until it fits.`); if (!q.shaped && q.flangeD) out.push(`Flange Ø${F[0].toFixed(1)} in the middle of a flat, Ø${F.at(-1).toFixed(1)} at the edge (pocket Ø${q.flangeD}).${F[0] - F.at(-1) > 0.03 * F[0] ? ' It is not round: the metal goes out over the flats first.' : ''}`);
    if (job.recess && !sim.recess) out.push('The recess is not in the calculation: this is the head before the pin goes in.');
    if (sim.flashWidthMm > 0) out.push(`Open-flash gutter overflow: radial flash width ${sim.flashWidthMm.toFixed(2)} mm, trim volume ~${sim.flashVolMm3.toFixed(1)} mm³.`);
    const killMax = Math.max(0, ...sim.runs.map((r) => (r.damage && r.damage.killedCount) || 0)), defMax = Math.max(0, ...sim.runs.map((r) => r.maxDieDeflectMm || 0));
    if (killMax > 0) out.push(`Crack propagation (element kill): ${killMax} element(s) exceeded Ccrit fracture limit.`);
    if (defMax > 0.0005) out.push(`Coupled die elastic radial growth under forming pressure: ${defMax.toFixed(3)} mm.`);
    const most = Math.max(...sim.runs.map((r) => r.peak)); out.push(`Highest plastic strain in the head ${s.strain.toFixed(2)}${s.hvMax ? `, peak work-hardened hardness ~${Math.round(s.hvMax)} HV` : ''}; metal lost by the calculation ${(100 * sim.lost).toFixed(1)}%.`, `The load at the end is only a rough value: it rises steeply there, and other settings of the calculation gave up to a third more, at 95% too.${sim.head.skew < 12 ? ' Some elements were very skew at the end.' : ''} A little more metal or stroke changes it a lot.`, 'Every new mesh makes a dip in the load curve that is not real.'); if (job.press && most > job.press) out.push(`This is more than the ${job.press} kN of the press.`); return out;
  }
  const colour = (x) => { const s = [[48, 18, 59], [63, 120, 235], [32, 200, 200], [120, 240, 80], [240, 200, 40], [225, 80, 20], [122, 4, 3]], v = Math.max(0, Math.min(0.9999, x)) * (s.length - 1), i = Math.floor(v), t = v - i; return `rgb(${[0, 1, 2].map((k) => Math.round(s[i][k] + (s[i + 1][k] - s[i][k]) * t)).join(',')})`; };
  const matOf = (job) => strength(job.mat && job.mat.K ? job.mat : Head().metal(job.matKey || 'C1018'), job.kFactor);
  const hvRange = (sim, job) => { const m = matOf(job), base = m.hv || 140; let lo = base, hi = base + 50; for (const r of sim.runs) for (const f of r.frames) for (const pl of f.body.planes) if (pl.hv) for (const v of pl.hv) { if (v < lo) lo = v; if (v > hi) hi = v; } return [lo, Math.max(lo + 20, hi)]; };
  /* sections: the edge on the right, the middle of a flat on the left. field: 'strain' | 'temp' | 'damage' | 'hv' | 'fibers' */
  function paint(cv, sim, job, mode = 'strain') {
    const shots = [], first = job.blows.find((q) => q.kind !== 'extrude'), H = Head(); for (const r of sim.runs) { const q = job.blows.find((x) => x.station === r.station), F = r.frames, ok = r.reached > 0.999; if (q === first) shots.push(['Wire for the head', F[0], q, F]); if (r.kind === 'finish') shots.push([`${r.name}, 70%`, F.reduce((m, f) => (Math.abs(f.way - 0.7 * r.stroke) < Math.abs(m.way - 0.7 * r.stroke) ? f : m)), q, F]); shots.push([ok ? (r.kind === 'finish' ? 'Finished' : r.name) : `NOT COMPLETE ${(100 * r.reached).toFixed(0)}%`, F.at(-1), q, F]); }
    const g = cv.getContext('2d'), w = cv.width, col = w / shots.length, tall = (F) => Math.max(...F[0].body.planes[0].p.map((q) => q[1])), box = (q, F) => { const T = outlines(q); return q.kind === 'extrude' ? [T.outer, tall(F) + 3] : [job.outer, tall(F) + 6]; };
    const wants = (kind) => { const l = shots.filter((s) => (s[2].kind === 'extrude') === kind).map((s) => box(s[2], s[3])); return l.length ? [Math.max(...l.map((q) => q[0])), Math.max(...l.map((q) => q[1]))] : null; }, size = [wants(false), wants(true)], k1 = size[0] && (col - 14) / (2 * size[0][0]), k2 = size[1] && (col - 14) / (2 * size[1][0]), h = Math.round(Math.min(cv.height, Math.max(size[0] ? size[0][1] * k1 : 0, size[1] ? size[1][1] * k2 : 0) + 62)); if (cv.height !== h) cv.height = h;
    const K = [size[0] && Math.min(k1, (h - 62) / size[0][1]), size[1] && Math.min(k2, (h - 62) / size[1][1])], base = h - 34;
    const m = matOf(job), cCrit = Math.max(0.1, m.Ccrit || 0.65), tLo = Math.max(20, (job.tempC || 20) - 20), tHi = Math.max(tLo + 80, ...sim.runs.map((r) => r.maxTempC || 100)), [hvLo, hvHi] = hvRange(sim, job);
    const max = mode === 'temp' ? tHi : mode === 'damage' ? 1.0 : mode === 'hv' ? hvHi : 2;
    const fVal = (pl, idx) => (mode === 'temp' ? ((pl.T ? pl.T[idx] : tLo) - tLo) / (tHi - tLo) : mode === 'damage' ? ((pl.cl ? pl.cl[idx] : 0) / cCrit) : mode === 'hv' ? (((pl.hv ? pl.hv[idx] : hvLo) - hvLo) / (hvHi - hvLo)) : pl.e[idx] / 2);
    g.fillStyle = '#fff'; g.fillRect(0, 0, w, h);
    shots.forEach(([name, f, q, all], n) => {
      const cx = col * (n + 0.5), ex = q.kind === 'extrude', k = K[ex ? 1 : 0], P = ([r, z], s) => [cx + s * r * k, base - z * k], T = outlines(q), wide = ex ? T.outer : job.outer, rim = rimOf(sim.runs.find((r) => r.frames === all) || { frames: all }, T, f.way), clip = 24; g.lineWidth = 1; g.save(); g.beginPath(); g.rect(col * n + 2, 0, col - 4, h); g.clip();
      for (const s of [-1, 1]) {
        const o = T.punch(s > 0 ? H.SECTOR : 0).map(([r, z]) => P([r, z + rim], s)); g.strokeStyle = '#475569'; g.fillStyle = '#c3ccd6'; g.beginPath(); o.forEach((p, i) => (i ? g.lineTo(...p) : g.moveTo(...p))); g.lineTo(cx, clip); g.lineTo(o[0][0], clip); g.closePath(); g.fill(); g.stroke();
        const D = T.die || [[0, 0], [wide, 0]], e = D.map((p) => P(p, s)); g.fillStyle = '#94a3b8'; g.beginPath(); e.forEach((p, i) => (i ? g.lineTo(...p) : g.moveTo(...p))); g.lineTo(cx + s * wide * k, base + 8); g.lineTo(e[0][0], base + 8); g.closePath(); g.fill();
        const b = f.body, pl = b.planes[s > 0 ? b.planes.length - 1 : 0], N = b.nr + 1; for (let j = 0; j < b.nz; j++) for (let i = 0; i < b.nr; i++) { const c = [i + j * N, i + 1 + j * N, i + 1 + (j + 1) * N, i + (j + 1) * N], killed = pl.cracked && c.some((x) => pl.cracked[x] > 0.5); g.fillStyle = g.strokeStyle = killed ? '#1f2937' : colour(c.reduce((m, x) => m + fVal(pl, x), 0) / 4); g.beginPath(); c.forEach((x, m) => (m ? g.lineTo(...P(pl.p[x], s)) : g.moveTo(...P(pl.p[x], s)))); g.closePath(); g.fill(); g.lineWidth = 0.3; g.strokeStyle = killed ? '#f43f5e' : 'rgba(0,0,0,.35)'; g.stroke(); g.lineWidth = 1; }
        if (b.fibers && b.fibers.length) { g.strokeStyle = mode === 'fibers' ? '#ffffff' : 'rgba(255,255,255,0.55)'; g.lineWidth = mode === 'fibers' ? 1.5 : 0.9; for (const fib of b.fibers) { g.beginPath(); fib.forEach((pt, idx) => (idx ? g.lineTo(...P(pt, s)) : g.moveTo(...P(pt, s)))); g.stroke(); } }
      }
      g.restore(); g.fillStyle = '#111'; g.font = 'bold 12px system-ui'; g.textAlign = 'center'; g.fillText(name, cx, 15, col - 6);
    });
    const label = mode === 'temp' ? `temperature ${Math.round(tLo)} to ${Math.round(tHi)} °C` : mode === 'damage' ? `Cockcroft-Latham damage 0 to 1.0 (Ccrit=${cCrit.toFixed(2)})` : mode === 'hv' ? `Vickers hardness ${Math.round(hvLo)} to ${Math.round(hvHi)} HV` : `plastic strain 0 to ${max}${job.head.hex ? ' · left: flat, right: edge' : ''}`;
    for (let i = 0; i < 120; i++) { g.fillStyle = colour(i / 120); g.fillRect(12 + i, h - 15, 1.5, 8); } g.fillStyle = '#111'; g.font = '11px system-ui'; g.textAlign = 'left'; g.fillText(`${label} · white: fibers`, 140, h - 7);
  }

  /* ---------------- 3D picture & interactive View3D mesh bridge ---------------- */
  const steps = (sim) => { let head = false; return sim.runs.flatMap((r, n) => { const own = r.kind === 'extrude' || !head; if (r.kind !== 'extrude') head = true; return r.frames.slice(own ? 0 : 1).map((f, i) => ({ blow: n, kind: r.kind, name: r.name, body: f.body, way: f.way, first: own && !i })); }); };
  /* faces { p: four points [x, y, z], e, T, cl, hv, cr, disp }; open: a quarter is taken away and the two cuts are shown */
  function faces(body, open, shank, long, job = null) {
    const H = Head(), m = job ? matOf(job) : { K: 620, n: 0.25, hv: 140, Ccrit: 0.65 }, cCrit = Math.max(0.1, m.Ccrit || 0.65);
    const n = body.planes.length - 1, N = body.nr + 1, out = [], from = open ? 3 : 0, line = Array.from({ length: body.nr + 1 }, (_, i) => i).concat(Array.from({ length: body.nz }, (_, k) => body.nr + (k + 1) * N), Array.from({ length: body.nr }, (_, i) => body.nz * N + body.nr - 1 - i));
    const at = (w, j, q) => { const t = (w + (w % 2 ? n - j : j) / n) * H.SECTOR, [r, z] = body.planes[j].p[q]; return [r * Math.cos(t), r * Math.sin(t), z]; };
    const F = (js, qs, key, fb = 0) => { let s = 0; for (const j of js) for (const q of qs) { const arr = body.planes[j][key]; s += arr ? arr[q] : fb; } return s / js.length / qs.length; };
    const pack = (js, qs, opts = {}) => {
      const e = F(js, qs, 'e', 0), T = F(js, qs, 'T', 20), cl = F(js, qs, 'cl', 0) / cCrit, hv = F(js, qs, 'hv', m.hv || 140), cr = F(js, qs, 'cracked', 0);
      return { e, mises: m.K * Math.pow(Math.max(0.004, e), m.n), T, cl, hv, cr, ...opts };
    };
    for (let w = from; w < 12; w++) for (let j = 0; j < n; j++) for (let i = 1; i < line.length; i++) out.push({ p: [at(w, j, line[i - 1]), at(w, j, line[i]), at(w, j + 1, line[i]), at(w, j + 1, line[i - 1])], ...pack([j, j + 1], [line[i - 1], line[i]]) });
    if (open) for (const [w, j] of [[3, n], [11, 0]]) for (let k = 0; k < body.nz; k++) for (let i = 0; i < body.nr; i++) { const c = [i + k * N, i + 1 + k * N, i + 1 + (k + 1) * N, i + (k + 1) * N]; out.push({ p: c.map((q) => at(w, j, q)), ...pack([j], c, { cut: true }) }); }
    const M = 48, m0 = open ? M / 4 : 0, R = shank / 2, ring = (m, z, r = R) => [r * Math.cos((m * 2 * Math.PI) / M), r * Math.sin((m * 2 * Math.PI) / M), z], L = Math.max(1, Math.round(long / (R || 1)));
    if (long > 0) { for (let m = m0; m < M; m++) { for (let k = 0; k < L; k++) out.push({ p: [ring(m, (-long * k) / L), ring(m + 1, (-long * k) / L), ring(m + 1, (-long * (k + 1)) / L), ring(m, (-long * (k + 1)) / L)], e: null }); out.push({ p: [ring(m, -long), ring(m + 1, -long), [0, 0, -long], [0, 0, -long]], e: null }); } if (open) for (const m of [M / 4, M]) for (let k = 0; k < L; k++) out.push({ p: [[0, 0, (-long * k) / L], ring(m, (-long * k) / L), ring(m, (-long * (k + 1)) / L), [0, 0, (-long * (k + 1)) / L]], e: null, cut: true }); }
    return out;
  }
  /* Build a WebGL indexed surface for View3D.setFeaMesh + View3D.probeFeaAt from any step of sim */
  function toView3DSurface(sim, job, opts = {}) {
    const all = steps(sim); if (!all.length) return null;
    const f = all[Math.max(0, Math.min(all.length - 1, opts.step == null ? all.length - 1 : opts.step))];
    const RV = load('RealView', './real-view.js'), low = RV.under(job, f), part = RV.shape(f.body, job, { open: opts.open !== false, below: low }), m = matOf(job), crit = Math.max(0.1, m.Ccrit || 0.65);
    const positions = [], mises = [], peeq = [], temp = [], damage = [], hv = [], cracked = [], disp_mag = [], indices = [], r0 = (job.d || 10) / 2, defT = Number.isFinite(job.tempC) ? job.tempC : 20, defHv = m.hv || 140;
    const add = (p, own) => { const base = positions.length / 3, n = p.pos.length / 3, V = (key, none) => (own ? RV.values(f.body, p, key, none) : Array(n).fill(none)), e = V('e', 0); for (const v of p.pos) positions.push(v); for (const q of p.idx) indices.push(base + q); const T = V('T', defT), c = V('cl', 0), H = V('hv', defHv), x = V('cracked', 0); for (let i = 0; i < n; i++) { peeq.push(e[i]); mises.push(own ? m.K * Math.pow(Math.max(0.004, e[i]), m.n) : 0); temp.push(T[i]); damage.push(c[i] / crit); hv.push(H[i]); cracked.push(x[i]); disp_mag.push(own ? Math.max(0, Math.hypot(p.pos[3 * i], p.pos[3 * i + 1]) - r0) : 0); } };
    add(part.skin, true); if (part.cut) add(part.cut, true); if (part.stem) add(part.stem, false);
    for (const c of part.stemCut) { let z = 0; const pos = [], idx = []; for (const q of low) { const b = pos.length / 3, r = q.d / 2; for (const [x, y] of [[0, z], [r, z], [r, z - q.l], [0, z - q.l]]) pos.push(x * Math.cos(c.a), x * Math.sin(c.a), y); idx.push(b, b + 1, b + 2, b, b + 2, b + 3); z -= q.l; } add({ pos, idx }, false); }
    const displacements = Array(positions.length).fill(0);
    const field = opts.field || 'strain';
    const values = field === 'temp' ? temp : field === 'damage' ? damage : field === 'hv' ? hv : field === 'disp' ? disp_mag : peeq;
    return { positions, displacements, mises, peeq, temp, damage, hv, cracked, disp_mag, indices, values, yieldMPa: matOf(job).yieldMPa || 310, frameName: f.name, way: f.way, forceKN: loadAt(sim, f) };
  }
  /* Interpolated section value at [r, z] & linear path plot across step body */
  function sampleSection(sim, job, stepIdx, r, z) {
    const all = steps(sim); if (!all.length) return null;
    const f = all[Math.max(0, Math.min(all.length - 1, stepIdx == null ? all.length - 1 : stepIdx))], b = f.body, pl = b.planes[0], N = b.nr + 1, x = Math.abs(r), m = matOf(job), cCrit = Math.max(0.1, m.Ccrit || 0.65);
    const tri = []; for (let k = 0; k < b.nz; k++) for (let i = 0; i < b.nr; i++) { const a = i + k * N; tri.push([a, a + 1, a + 1 + N], [a, a + 1 + N, a + N]); }
    for (const [i, j, k] of tri) {
      const A = pl.p[i], B = pl.p[j], C = pl.p[k], D = (B[0] - A[0]) * (C[1] - A[1]) - (C[0] - A[0]) * (B[1] - A[1]);
      if (Math.abs(D) < 1e-14) continue;
      const u = ((x - A[0]) * (C[1] - A[1]) - (C[0] - A[0]) * (z - A[1])) / D, v = ((B[0] - A[0]) * (z - A[1]) - (x - A[0]) * (B[1] - A[1])) / D, w0 = 1 - u - v;
      if (u < -1e-6 || v < -1e-6 || w0 < -1e-6) continue;
      const mix = (arr, fb) => (arr ? w0 * arr[i] + u * arr[j] + v * arr[k] : fb), peeq = mix(pl.e, 0);
      return { r: x, z, peeq, mises: m.K * Math.pow(Math.max(0.004, peeq), m.n), temp: mix(pl.T, job.tempC || 20), damage: mix(pl.cl, 0) / cCrit, hv: mix(pl.hv, m.hv || 140), cracked: mix(pl.cracked, 0) > 0.5 ? 1 : 0 };
    }
    return null;
  }
  function sectionPath(sim, job, stepIdx, a, b, n = 48) {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return Array.from({ length: n + 1 }, (_, i) => ({ s: (L * i) / n, at: sampleSection(sim, job, stepIdx, a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n) }));
  }
  /* height of the face of the punch over the die at a way: it ends at its gap. (The punch may touch the side of a wide head first, not its top) */
  const rimOf = (run, T, way) => (Number.isFinite(run.gap) && Number.isFinite(run.stroke) ? run.gap + run.stroke : Math.max(...run.frames[0].body.planes[0].p.map((p) => p[1])) - T.depth) - way;
  /* Are the corners of the hexagon full over their whole height? The metal in the plane of the corners is compared with the cavity, height by height, between the
   * flange and the chamfer. least: width over the corners that the part needs. Answers { high: height of the straight edge, full: how much of it in one piece has that
   * width, sure: the same only up to the last calculated point that lies at the wall (above it the line between two points may hide or invent a small gap), gap: the most that is missing on one side, at: the height of that place }; null where there is no such edge (round head, twelve corners, recess) */
  function cornerFill(sim, job, least) {
    const q = job.head, run = (sim.runs || []).filter((r) => r.kind === 'finish').pop(); if (!q || !q.hex || q.bihex || job.recess || !run || !run.frames || !run.frames.length) return null;
    const f = run.frames[run.frames.length - 1], T = outlines(job.blows.find((b) => b.station === run.station) || q), rim = rimOf(run, T, f.way), cav = T.punch(Head().SECTOR).map(([r, z]) => [r, z + rim]); let lo = 0, hi = 0, R = 0;
    for (let i = 1; i < cav.length; i++) { const a = cav[i - 1], b = cav[i]; if (Math.abs(a[0] - b[0]) < 0.02 && b[1] - a[1] > hi - lo && a[0] < q.corner / 2 + 0.05) { lo = a[1]; hi = b[1]; R = a[0]; } } if (!(hi - lo > 0.2)) return null;
    const b = f.body, N = b.nr + 1, P = b.planes[b.planes.length - 1].p, line = Array.from({ length: b.nz + 1 }, (_, k) => P[k * N + b.nr]).concat(Array.from({ length: b.nr }, (_, i) => P[b.nz * N + b.nr - 1 - i]));
    const wide = (z) => { let m = 0; for (let i = 1; i < line.length; i++) { const [a, c] = [line[i - 1], line[i]]; if ((a[1] - z) * (c[1] - z) <= 0) m = Math.max(m, Math.abs(c[1] - a[1]) < 1e-9 ? Math.max(a[0], c[0]) : a[0] + ((c[0] - a[0]) * (z - a[1])) / (c[1] - a[1])); } return m; };
    const n = 200, need = Math.min((least || 2 * R) / 2, R); let now = 0, full = 0, gap = 0, at = lo; for (let i = 0; i < n; i++) { const z = lo + ((i + 0.5) * (hi - lo)) / n, r = wide(z); now = r >= need - 1e-3 ? now + 1 : 0; full = Math.max(full, now); if (R - r > gap) { gap = R - r; at = z; } }
    const touch = line.filter((p) => p[1] > lo && p[1] < hi + 1e-6 && R - p[0] < 0.03).map((p) => p[1]), whole = (full * (hi - lo)) / n; return { high: hi - lo, full: whole, sure: Math.min(whole, touch.length ? Math.max(...touch) - lo : 0), gap, at };
  }
  /* the colours of a picture: key of the value in the planes, norm its place from 0 to 1, of the same for a face of faces() */
  function scaleOf(sim, job, view = {}) {
    const field = view.field || 'strain', tLo = Math.max(20, (job.tempC || 20) - 20), tHi = Math.max(tLo + 80, ...sim.runs.map((r) => r.maxTempC || 100)), [hvLo, hvHi] = hvRange(sim, job), max = field === 'temp' ? tHi : field === 'damage' ? 1.0 : field === 'hv' ? hvHi : 2, crit = Math.max(0.1, matOf(job).Ccrit || 0.65);
    const norm = field === 'temp' ? (v) => (v - tLo) / (tHi - tLo) : field === 'damage' ? (v) => v / crit : field === 'hv' ? (v) => (v - hvLo) / (hvHi - hvLo) : (v) => v / 2, key = { temp: 'T', damage: 'cl', hv: 'hv' }[field] || 'e';
    return { field, tLo, tHi, hvLo, hvHi, max, key, norm, none: key === 'T' ? job.tempC || 20 : key === 'hv' ? hvLo : 0, cut: Number.isFinite(view.cutFrac) ? view.cutFrac : 0, of: (q) => (q.e == null ? null : key === 'cl' ? q.cl : norm(q[key]))};
  }
  /* the picture: real light where the computer can (real-view.js), otherwise the plain one below */
  function paint3D(cv, sim, job, view = {}) {
    const RV = load('RealView', './real-view.js'), done = view.look !== 'simple' && RV && RV.paint(cv, sim, job, view); if (!done) return plain3D(cv, sim, job, view); const f = steps(sim)[done.step]; label3D(cv.getContext('2d'), cv.width, cv.height, sim, job, f, view, (view.look || 'metal') !== 'plain' && (view.look === 'result' || view.open !== false)); return done;
  }
  function label3D(g, w, h, sim, job, f, view, scale = true, note = '') {
    const { field, tLo, tHi, hvLo, hvHi, max } = scaleOf(sim, job, view), kN = loadAt(sim, f), k = w / 420;
    g.fillStyle = '#111'; g.font = `bold ${12 * k}px system-ui`; g.textAlign = 'left'; g.fillText(`${f.first ? (f.kind === 'extrude' ? 'Wire' : 'Wire for the head') : f.name}${f.first ? '' : ` · ${f.way.toFixed(2)} mm · ${kN.toFixed(0)} kN`}${sim.done ? '' : ' · NOT COMPLETE'}`, 8 * k, 16 * k); if (!scale) return;
    for (let i = 0; i < 100; i++) { g.fillStyle = colour(i / 100); g.fillRect((8 + i) * k, h - 14 * k, 1.5 * k, 8 * k); } g.fillStyle = '#111'; g.font = `${11 * k}px system-ui`; const t = field === 'temp' ? `${Math.round(tLo)}..${Math.round(tHi)} °C` : field === 'damage' ? 'damage 0..1.0' : field === 'hv' ? `${Math.round(hvLo)}..${Math.round(hvHi)} HV` : `plastic strain 0 to ${max}`; g.fillText(`${t}${note}`, 114 * k, h - 6 * k);
  }
  /* depth by point, not by face: a small canvas of its own, so that nothing lies in front of what covers it */
  function plain3D(cv, sim, job, view = {}) {
    const all = steps(sim), f = all[Math.max(0, Math.min(all.length - 1, view.step == null ? all.length - 1 : view.step))], long = f.kind === 'extrude' ? 0 : job.d, list = faces(f.body, view.open !== false, job.shank || job.d, long, job), a = view.turn == null ? 0.55 : view.turn, b = view.tilt == null ? 0.45 : view.tilt, w = cv.width, h = cv.height, g = cv.getContext('2d');
    const flat = f.body.planes.flatMap((q) => q.p), low = Math.min(...flat.map((q) => q[1])), high = Math.max(...flat.map((q) => q[1])), wide = Math.max(...flat.map((q) => q[0])), scale = Math.min(w / (2.4 * wide), (h - 0.18 * h) / ((high - low + long) * Math.cos(b) + 2 * wide * Math.abs(Math.sin(b)))) * (view.zoom || 1), ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b), mid = (high + low - long) / 2;
    const { field, tLo, tHi, hvLo, hvHi, max, cut: cutFrac, of: norm } = scaleOf(sim, job, view);
    /* screen x, screen y, towards the eye */
    const P = ([x, y, z]) => { const u = x * ca - y * sa, v = x * sa + y * ca, q = z - mid; return [w / 2 + u * scale, h / 2 - (q * cb - v * sb) * scale, v * cb + q * sb]; };
    const img = g.createImageData(w, h), D = img.data, Z = new Float32Array(w * h).fill(-Infinity); for (let i = 0; i < D.length; i++) D[i] = 255;
    const rgb = (q) => { const v = norm(q); if (v == null) return [148, 163, 184]; if (q.cr > 0.5) return [31, 41, 55]; if (cutFrac > 0 && v < cutFrac) return [71, 85, 105]; return colour(v).match(/\d+/g).map(Number); };
    for (const q of list) {
      const s = q.p.map(P), n = [0, 0, 0]; for (let i = 0; i < 4; i++) { const A = s[i], B = s[(i + 1) % 4]; n[0] += (A[1] - B[1]) * (A[2] + B[2]) * scale; n[1] += (A[2] - B[2]) * scale * (A[0] + B[0]); n[2] += (A[0] - B[0]) * (A[1] + B[1]); }
      const len = Math.hypot(...n) || 1, lit = q.cut ? 1 : 0.5 + 0.5 * Math.abs((0.35 * Math.sign(n[2] || 1) * n[0] - 0.45 * Math.sign(n[2] || 1) * n[1] + 0.82 * Math.abs(n[2])) / len), c = rgb(q).map((x) => Math.round(x * Math.min(1, lit)));
      for (const t of [[s[0], s[1], s[2]], [s[0], s[2], s[3]]]) {
        const [A, B, C] = t, d = (B[0] - A[0]) * (C[1] - A[1]) - (C[0] - A[0]) * (B[1] - A[1]); if (Math.abs(d) < 1e-9) continue;
        const x0 = Math.max(0, Math.floor(Math.min(A[0], B[0], C[0]))), x1 = Math.min(w - 1, Math.ceil(Math.max(A[0], B[0], C[0]))), y0 = Math.max(0, Math.floor(Math.min(A[1], B[1], C[1]))), y1 = Math.min(h - 1, Math.ceil(Math.max(A[1], B[1], C[1])));
        for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const u = ((x - A[0]) * (C[1] - A[1]) - (C[0] - A[0]) * (y - A[1])) / d, v = ((B[0] - A[0]) * (y - A[1]) - (x - A[0]) * (B[1] - A[1])) / d; if (u < -1e-3 || v < -1e-3 || u + v > 1.001) continue; const z = A[2] + u * (B[2] - A[2]) + v * (C[2] - A[2]), i = y * w + x; if (z > Z[i]) { Z[i] = z; D[4 * i] = c[0]; D[4 * i + 1] = c[1]; D[4 * i + 2] = c[2]; } }
      }
    }
    g.putImageData(img, 0, 0); label3D(g, w, h, sim, job, f, view, true, long ? ', grey: shank' : '');
    return { step: all.indexOf(f), count: all.length, faces: list.length };
  }
  const loadAt = (sim, f) => { const F = sim.runs[f.blow].force; let m = null; for (const p of F) if (p[0] <= f.way + 1e-6) m = p; return m ? m[1] : 0; };

  /* ---------------- load over the way of the punch, all blows on one scale. The colour belongs to the blow, not to its place in the list ---------------- */
  const COLOUR = { cone: ['#257de0', '#8a5cd1', '#c2408f'], finish: ['#f47230'], recess: ['#e11d48'], extrude: ['#0f8a6d', '#a87b00', '#64748b'] }, linesOf = (sim) => { const n = {}; return sim.runs.map((r) => { const i = n[r.kind] = (n[r.kind] || 0) + 1, c = COLOUR[r.kind] || COLOUR.finish; return [r.name, c[Math.min(c.length, i) - 1]]; }); };
  function paintLoad(cv, sim, view = {}) {
    const g = cv.getContext('2d'), w = cv.width, h = cv.height, k = w / 420, LINES = linesOf(sim), rows0 = Math.ceil(sim.runs.length / 2), runs = sim.runs.map((r) => [[0, 0], ...r.force]), pts = runs.flat(), nice = (v) => { const p = 10 ** Math.floor(Math.log10(v)), q = v / p; return (q <= 1 ? 1 : q <= 2 ? 2 : q <= 5 ? 5 : 10) * p; };
    const dy = nice(Math.max(1, ...pts.map((p) => p[1])) / 4), top = Math.ceil((Math.max(1, ...pts.map((p) => p[1])) * 1.05) / dy) * dy, dx = nice(Math.max(0.1, ...pts.map((p) => p[0])) / 5), end = Math.max(0.1, ...pts.map((p) => p[0])) * 1.02, L = 40 * k, R = w - 12 * k, T = (24 + 16 * rows0) * k, B = h - 34 * k, X = (x) => L + (x / end) * (R - L), Y = (y) => B - (y / top) * (B - T), dig = (d) => (d < 1 ? 1 : 0);
    g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.fillStyle = '#111'; g.textAlign = 'left'; g.font = `bold ${12 * k}px system-ui`; g.fillText('Load on the punch, kN', 8 * k, 16 * k); g.font = `${11 * k}px system-ui`;
    LINES.forEach(([name, c], i) => { const x = (8 + (i % 2) * 206) * k, y = (26 + 16 * Math.floor(i / 2)) * k; g.fillStyle = c; g.fillRect(x, y, 14 * k, 3 * k); g.fillStyle = '#334155'; g.fillText(`${name}, highest ${Math.max(...runs[i].map((p) => p[1])).toFixed(0)} kN`, x + 19 * k, y + 5 * k); });
    g.lineWidth = k; g.strokeStyle = '#e2e8f0'; g.fillStyle = '#475569'; g.textAlign = 'right'; for (let y = 0; y <= top + 1e-9; y += dy) { g.beginPath(); g.moveTo(L, Y(y)); g.lineTo(R, Y(y)); g.stroke(); g.fillText(y.toFixed(dig(dy)), L - 5 * k, Y(y) + 4 * k); }
    g.textAlign = 'center'; for (let q = 0; q <= end + 1e-9; q += dx) g.fillText(q.toFixed(dig(dx)), X(q), B + 14 * k); g.fillText('way of the punch in each blow, mm (dips: a new mesh, not real)', (L + R) / 2, h - 5 * k);
    runs.forEach((r, i) => { if (!r.length) return; g.strokeStyle = LINES[i][1]; g.lineWidth = 2 * k; g.lineJoin = 'round'; g.beginPath(); r.forEach((p, n) => (n ? g.lineTo(X(p[0]), Y(p[1])) : g.moveTo(X(p[0]), Y(p[1])))); g.stroke(); });
    const all = steps(sim), f = view.step == null ? null : all[Math.max(0, Math.min(all.length - 1, view.step))], dot = (i, p) => { g.fillStyle = LINES[i][1]; g.strokeStyle = '#fff'; g.lineWidth = 2 * k; g.beginPath(); g.arc(X(p[0]), Y(p[1]), 5 * k, 0, 7); g.fill(); g.stroke(); };
    if (f) dot(f.blow, [f.way, f.first ? 0 : loadAt(sim, f)]);
    /* mouse: the nearest way on both lines */
    if (view.mouse != null && view.mouse >= L && view.mouse <= R) {
      const q = ((view.mouse - L) / (R - L)) * end, near = runs.map((r) => (r.length && q <= r[r.length - 1][0] * 1.02 ? r.reduce((m, p) => (Math.abs(p[0] - q) < Math.abs(m[0] - q) ? p : m)) : null)), rows = near.map((p, i) => (p ? [LINES[i][1], `${LINES[i][0]} ${p[1].toFixed(1)} kN at ${p[0].toFixed(2)} mm`] : null)).filter(Boolean);
      g.strokeStyle = '#94a3b8'; g.lineWidth = k; g.beginPath(); g.moveTo(view.mouse, T); g.lineTo(view.mouse, B); g.stroke(); near.forEach((p, i) => { if (p) dot(i, p); });
      if (rows.length) { const bw = Math.max(...rows.map((r) => g.measureText(r[1]).width)) + 26 * k, bx = view.mouse + bw + 12 * k > R ? view.mouse - bw - 8 * k : view.mouse + 8 * k; g.fillStyle = '#fff'; g.strokeStyle = '#94a3b8'; g.fillRect(bx, T + 4 * k, bw, (rows.length * 16 + 6) * k); g.strokeRect(bx, T + 4 * k, bw, (rows.length * 16 + 6) * k); g.textAlign = 'left'; rows.forEach(([c, s], i) => { g.fillStyle = c; g.fillRect(bx + 6 * k, T + (13 + 16 * i) * k, 10 * k, 3 * k); g.fillStyle = '#111'; g.fillText(s, bx + 20 * k, T + (18 + 16 * i) * k); }); }
    }
  }

  const loadCSV = (sim) => ['blow,way mm,load kN', ...sim.runs.flatMap((r) => r.force.map((p) => `${r.name},${p[0].toFixed(4)},${p[1].toFixed(2)}`))].join('\n') + '\n';

  return { cavity, preHead, preSunk, preDome, socketed, sunkSocket, punchOf, outlines, tools, words, half, draw, headJob, keyOf, simulate, apart, answer, told, colour, paint, steps, rimOf, cornerFill, scaleOf, faces, toView3DSurface, sampleSection, sectionPath, paint3D, paintLoad, loadCSV };
})();

if (typeof module !== 'undefined') module.exports = ForgeTools;
if (typeof window !== 'undefined') window.ForgeTools = ForgeTools;
