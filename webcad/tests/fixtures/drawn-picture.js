// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* A picture of a drawing, made here from known lines, arcs and circles (mm, y upwards), and what a scanner or a phone does to it.
 * So the tests of TRACEIMAGE know what must come out, and no picture of a real drawing is needed. */
'use strict';
const TAU = 2 * Math.PI, P = (x, y) => ({ x, y });
/* a plate with holes, a slot and rounded corners, and its section: my own part */
function part() {
  const L = [], line = (x1, y1, x2, y2, role = 'line', w = role === 'line' ? 0.5 : 0.2) => L.push({ k: 'line', a: P(x1, y1), b: P(x2, y2), role, w }), circle = (x, y, r, role = 'line') => L.push({ k: 'circle', c: P(x, y), r, role, w: 0.5 }), arc = (x, y, r, w, s, role = 'line') => L.push({ k: 'arc', c: P(x, y), r, from: w * Math.PI / 180, sweep: s * Math.PI / 180, role, w: 0.5 });
  const chain = (x1, y1, x2, y2, pat, role) => { const l = Math.hypot(x2 - x1, y2 - y1), ux = (x2 - x1) / l, uy = (y2 - y1) / l; let t = 0, i = 0; while (t < l) { const e = Math.min(l, t + pat[i % pat.length]); if (i % 2 === 0) L.push({ k: 'line', a: P(x1 + ux * t, y1 + uy * t), b: P(x1 + ux * e, y1 + uy * e), role: 'dash', w: 0.2 }); t = e; i++; } L.push({ k: 'chain', a: P(x1, y1), b: P(x2, y2), role }); };
  const arrow = (x, y, ux, uy) => L.push({ k: 'arrow', tip: P(x, y), u: P(ux, uy), l: 3, wide: 1 });
  /* front: 100 x 60 with R8, bore 30, holes 8 at 80 x 40, slot 6 wide */
  const x0 = 50, y0 = 80, w = 100, h = 60, r = 8; line(x0 + r, y0, x0 + w - r, y0); line(x0 + r, y0 + h, x0 + w - r, y0 + h); line(x0, y0 + r, x0, y0 + h - r); line(x0 + w, y0 + r, x0 + w, y0 + h - r);
  arc(x0 + r, y0 + r, r, 180, 90); arc(x0 + w - r, y0 + r, r, 270, 90); arc(x0 + w - r, y0 + h - r, r, 0, 90); arc(x0 + r, y0 + h - r, r, 90, 90); circle(100, 110, 15); circle(100, 110, 21); for (const x of [60, 140]) for (const y of [90, 130]) circle(x, y, 4);
  line(128, 106, 128, 114); line(134, 106, 134, 114); arc(131, 114, 3, 0, 180); arc(131, 106, 3, 180, 180); chain(44, 110, 156, 110, [12, 1.5, 2, 1.5], 'center'); chain(100, 74, 100, 146, [12, 1.5, 2, 1.5], 'center');
  /* section: 20 thick, bore through, a recess, a hidden hole */
  const s = 200; line(s, y0, s + 20, y0); line(s, y0 + h, s + 20, y0 + h); line(s, y0, s, y0 + h); line(s + 20, y0, s + 20, y0 + h); line(s, 95, s + 20, 95); line(s, 125, s + 20, 125); chain(s, 86, s + 20, 86, [3, 1.5], 'hidden'); chain(s, 94 - 0, s, 94, [1], 'hidden');
  for (let i = 0; i < 11; i++) { const a = 125 + i * 3.5 - 17; const p = []; for (let t = 0; t <= 20; t += 0.05) { const y = a + t; if (y >= 125 && y <= 140) p.push([s + t, y]); } if (p.length > 20) line(p[0][0], p[0][1], p[p.length - 1][0], p[p.length - 1][1], 'hatch'); }
  /* two dimensions with arrows and strokes for figures */
  line(50, 78, 50, 62, 'dim'); line(150, 78, 150, 62, 'dim'); line(50, 64, 150, 64, 'dim'); arrow(50, 64, -1, 0); arrow(150, 64, 1, 0); line(s, 78, s, 66, 'dim'); line(s + 20, 78, s + 20, 66, 'dim'); line(s, 68, s + 20, 68, 'dim'); arrow(s, 68, -1, 0); arrow(s + 20, 68, 1, 0);
  const digit = (x, y, q) => { for (let i = 1; i < q.length; i++) L.push({ k: 'line', a: P(x + q[i - 1][0], y + q[i - 1][1]), b: P(x + q[i][0], y + q[i][1]), role: 'text', w: 0.25 }); }, one = [[0, 2], [0.8, 3], [0.8, 0]], zero = [[0, 0.6], [0, 2.4], [0.6, 3], [1.4, 3], [2, 2.4], [2, 0.6], [1.4, 0], [0.6, 0], [0, 0.6]], two = [[0, 2.4], [0.6, 3], [1.4, 3], [2, 2.4], [2, 1.8], [0, 0], [2, 0]];
  digit(97, 65.2, one); digit(99, 65.2, zero); digit(102, 65.2, zero); digit(207, 69.2, two); digit(210, 69.2, zero); return L.filter((e) => e.k !== 'chain' || Math.hypot(e.a.x - e.b.x, e.a.y - e.b.y) > 1);
}
/* a stepped block with every kind of dimension line, a leader and a small table: my own part. head: how long the arrow heads are.
 * sizes: what the dimensions measure */
function sized(head = 3) {
  const L = [], line = (x1, y1, x2, y2, role = 'line', w = role === 'line' ? 0.5 : 0.2) => L.push({ k: 'line', a: P(x1, y1), b: P(x2, y2), role, w }), arrow = (x, y, ux, uy) => L.push({ k: 'arrow', tip: P(x, y), u: P(ux, uy), l: head, wide: head / 3 });
  const S = { 0: [[0, 0.6], [0, 2.4], [0.6, 3], [1.4, 3], [2, 2.4], [2, 0.6], [1.4, 0], [0.6, 0], [0, 0.6]], 1: [[0, 2], [0.8, 3], [0.8, 0]], 2: [[0, 2.4], [0.6, 3], [1.4, 3], [2, 2.4], [2, 1.8], [0, 0], [2, 0]], 3: [[0, 3], [2, 3], [1, 1.8], [2, 1], [1.4, 0], [0, 0]], 4: [[1.5, 0], [1.5, 3], [0, 1], [2, 1]], 5: [[2, 3], [0, 3], [0, 1.7], [1.4, 1.8], [2, 1], [1.4, 0], [0, 0]], 6: [[1.6, 3], [0.4, 1.8], [0, 0.8], [0.6, 0], [1.4, 0], [2, 0.8], [1.4, 1.6], [0.4, 1.4]], 'Ø': [[-0.2, -0.2], [0.35, 0.45], [0, 1], [0, 2], [0.7, 2.9], [1.5, 2.9], [2.05, 2.35], [2.4, 3.1], [2.05, 2.35], [2.2, 2], [2.2, 1], [1.5, 0.1], [0.7, 0.1], [0.35, 0.45], [2.05, 2.35]] };
  const text = (t, x, y, up) => [...t].forEach((c, n) => { const q = S[c], at = (p) => { const u = p[0] + n * 3, v = p[1]; return up ? P(x - v, y + u) : P(x + u, y + v); }; for (let i = 1; i < q.length; i++) L.push({ k: 'line', a: at(q[i - 1]), b: at(q[i]), role: 'text', w: 0.25 }); });
  /* the block, 120 x 50, steps at 20 and 50, a groove of 4, a hole of 16 */
  line(40, 60, 160, 60); line(40, 110, 160, 110); for (const x of [40, 60, 90, 146, 150, 160]) line(x, 60, x, 110); L.push({ k: 'circle', c: P(120, 85), r: 8, role: 'line', w: 0.5 });
  /* one behind the other: 20 and 30; the groove with its heads outside; the whole length; the height, a diameter; a leader to the hole */
  for (const x of [40, 60, 90, 146, 150]) line(x, 112, x, 125, 'dim'); line(40, 123, 90, 123, 'dim'); arrow(40, 123, -1, 0); arrow(60, 123, 1, 0); arrow(60, 123, -1, 0); arrow(90, 123, 1, 0); text('20', 47.5, 124.2); text('30', 72.5, 124.2);
  line(138, 123, 164, 123, 'dim'); arrow(146, 123, 1, 0); arrow(150, 123, -1, 0); text('4', 157, 124.2); for (const x of [40, 160]) line(x, 58, x, 44, 'dim'); line(40, 46, 160, 46, 'dim'); arrow(40, 46, -1, 0); arrow(160, 46, 1, 0); text('120', 96, 47.2);
  for (const y of [60, 110]) line(162, y, 176, y, 'dim'); line(174, 60, 174, 110, 'dim'); arrow(174, 60, 0, -1); arrow(174, 110, 0, 1); text('Ø50', 172.8, 80.5, true);
  { const w = Math.PI / 4, c = Math.cos(w), d = Math.sin(w), x = 120 + 8 * c, y = 85 + 8 * d; line(x, y, 120 + 46 * c, 85 + 46 * d + 0, 'dim'); arrow(x, y, -c, -d); line(120 + 46 * c, 85 + 46 * d, 120 + 46 * c + 14, 85 + 46 * d, 'dim'); text('Ø16', 120 + 46 * c + 2, 85 + 46 * d + 1.2); }
  /* a table: figures between lines, but nothing is measured there */
  for (const y of [20, 28, 36]) line(180, y, 250, y, 'dim'); for (const x of [180, 215, 250]) line(x, 20, x, 36, 'dim'); text('12', 194, 22.2); text('30', 229, 30.2); text('6', 231, 22.2);
  return Object.assign(L, { sizes: [120, 50, 30, 20, 16, 4] });
}
/* a blank for forging, my own part, as such sheets often are: drawn once, not to scale, only the numbers are changed. Technical lettering with an open 4,
 * slender heads, leaders with a shoulder that do not point at the centre of the rounding, a square section, a hatched cut, small notes beside large figures.
 * said: what is written at the dimensions. letters: only what is written, for a scanner that keeps it in a finer layer. word(t, z, gap): one word in this lettering, z high.
 * ring: a thick stepped ring instead, my own as well, to scale except for its bore, where only the number was changed: long strokes of hatching right across it */
function blank(ring = false) {
  const L = [], line = (x1, y1, x2, y2, role = 'line', w = role === 'line' ? 0.5 : 0.18) => L.push({ k: 'line', a: P(x1, y1), b: P(x2, y2), role, w }), arc = (x, y, r, w, s) => L.push({ k: 'arc', c: P(x, y), r, from: w * Math.PI / 180, sweep: s * Math.PI / 180, role: 'line', w: 0.5 }), arrow = (x, y, ux, uy) => L.push({ k: 'arrow', tip: P(x, y), u: P(ux, uy), l: 3.6, wide: 1 });
  const bow = (x, y, rx, ry, a, b) => Array.from({ length: 13 }, (_, i) => { const w = (a + (b - a) * i / 12) * Math.PI / 180; return [x + rx * Math.cos(w), y + ry * Math.sin(w)]; }), h = 0.26;
  const S = { 0: [[...bow(h, 0.74, h, 0.26, 0, 180), ...bow(h, 0.26, h, 0.26, 180, 360), [2 * h, 0.74]]], 1: [[[0.05, 0.76], [0.27, 1], [0.27, 0]]], 2: [[...bow(h, 0.74, h, 0.26, 165, -25), [0, 0], [0.52, 0]]], 3: [[...bow(h, 0.78, 0.23, 0.22, 140, -85), ...bow(h, 0.28, h, 0.28, 85, -140)]], 4: [[[0.3, 1], [0, 0.26], [0.52, 0.26]], [[0.37, 0.52], [0.37, 0]]], 5: [[[0.48, 1], [0.05, 1], [0.02, 0.55], ...bow(h, 0.3, h, 0.3, 125, -150)]], 6: [[[0.4, 1], ...bow(h, 0.28, h, 0.28, 160, 520)]], 7: [[[0, 1], [0.52, 1], [0.17, 0]]], 8: [bow(h, 0.78, 0.23, 0.22, -90, 270), bow(h, 0.28, h, 0.28, 90, 450)], 9: [[[0.12, 0], ...bow(h, 0.72, h, 0.28, -20, 340)]],
    'Ø': [bow(0.4, 0.5, 0.3, 0.33, 0, 360), [[0.2, 0], [0.6, 1]]], R: [[[0, 0], [0, 1], [0.28, 1], ...bow(0.3, 0.76, 0.22, 0.24, 90, -90), [0, 0.52]], [[0.28, 0.52], [0.52, 0]]], x: [[[0, 0.02], [0.44, 0.6]], [[0, 0.6], [0.44, 0.02]]], '±': [[[0, 0.52], [0.5, 0.52]], [[0.25, 0.78], [0.25, 0.26]], [[0, 0.08], [0.5, 0.08]]], '□': [[[0, 0], [0.8, 0], [0.8, 0.85], [0, 0.85], [0, 0]]], n: [[[0, 0], [0, 0.65]], bow(0.2, 0.42, 0.2, 0.22, 180, 0).concat([[0.4, 0]])], e: [[[0, 0.35], [0.4, 0.35], ...bow(0.2, 0.33, 0.2, 0.32, 5, 300)]], a: [bow(0.2, 0.3, 0.2, 0.3, 0, 360), [[0.4, 0.62], [0.4, 0]]], l: [[[0, 0], [0, 1]]] };
  const letters = [], strokes = (t, x, y, z, up, gap = 0.2) => { const l0 = [], wide = (c) => (S[c] ? Math.max(...S[c].flat().map((q) => q[0])) + gap : 0.5); let u0 = -[...t].reduce((a, c) => a + wide(c), -gap) / 2; for (const c of t) { for (const l of S[c] || []) for (let i = 1; i < l.length; i++) { const at = ([u, v]) => (up ? P(x - v * z, y + (u + u0) * z) : P(x + (u + u0) * z, y + v * z)); l0.push({ k: 'line', a: at(l[i - 1]), b: at(l[i]), role: 'text', w: 0.09 * z }); } u0 += wide(c); } return l0; }, text = (t, x, y, z = 3.6, up = false) => { const l = strokes(t, x, y, z, up); L.push(...l); letters.push(...l); };
  /* a flanged ring in section: flange 90 wide and 24 high, hub 50 wide and 46 below it, bore 20, roundings of 4 */
  const x0 = 50, y1 = 140, y2 = 116, y3 = 70; if (!ring) {
  line(x0, y1, x0 + 90, y1); line(x0, y2, x0, y1); line(x0 + 90, y2, x0 + 90, y1); line(x0, y2, 66, y2); line(124, y2, x0 + 90, y2); arc(66, 112, 4, 0, 90); arc(124, 112, 4, 90, 90); line(70, y3, 70, 112); line(120, y3, 120, 112); line(70, y3, 120, y3); line(85, y3, 85, y1); line(105, y3, 105, y1);
  for (const [a, b] of [[x0, 85], [105, x0 + 90]]) for (let c = -90; c < 20; c += 3) { let p = []; const put = () => { if (p.length > 30) line(p[0][0], p[0][1], p[p.length - 1][0], p[p.length - 1][1], 'hatch', 0.13); p = []; }; for (let t = a; t <= b; t += 0.05) { const y = t - c; if (y < y1 && (y > y2 || (t > 70 && t < 120 && y > y3))) p.push([t, y]); else put(); } put(); }
  }
  const said = [], over = (a, b, y, from, t) => { for (const x of [a, b]) line(x, from, x, y + Math.sign(y - from) * 2, 'dim'); line(a, y, b, y, 'dim'); arrow(a, y, -1, 0); arrow(b, y, 1, 0); text(t, (a + b) / 2, y + 1.3); said.push(t); }, beside = (a, b, x, from, t) => { for (const y of [a, b]) line(from, y, x + Math.sign(x - from) * 2, y, 'dim'); line(x, a, x, b, 'dim'); arrow(x, a, 0, -1); arrow(x, b, 0, 1); text(t, x - 1.3, (a + b) / 2, 3.6, true); said.push(t); };
  if (ring) {
    /* half: 104 across and 22 wide, a step to 88 across that leaves 14; the bore is drawn 30 across */
    const m = 95, xa = 60, xb = 82, xs = 68; for (const d of [1, -1]) { line(xa, m + 15 * d, xb, m + 15 * d); line(xa, m + 44 * d, xs, m + 44 * d); line(xs, m + 44 * d, xs, m + 52 * d); line(xs, m + 52 * d, xb, m + 52 * d); } line(xa, m - 44, xa, m + 44); line(xb, m - 52, xb, m + 52);
    for (let c = -80; c < 130; c += 1.8) { let p = []; const put = () => { if (p.length > 20) line(p[0][0], p[0][1], p[p.length - 1][0], p[p.length - 1][1], 'hatch', 0.13); p = []; }; for (let x = xa; x <= xb; x += 0.05) { const y = x + c, h = Math.abs(y - m); if (h > 15 && h < (x < xs ? 44 : 52)) p.push([x, y]); else put(); } put(); }
    for (let x = xa - 4; x < xb + 4; x += 9) { line(x, m, Math.min(x + 6, xb + 4), m, 'center'); if (x + 8 < xb + 4) line(x + 7.2, m, x + 7.8, m, 'center'); }
    beside(m - 52, m + 52, 112, xb + 1, 'Ø520±1'); beside(m - 15, m + 15, 98, xb + 1, 'Ø190±1'); beside(m - 44, m + 44, 40, xa - 1, 'Ø440±1'); over(xa, xb, 164, m + 45, '110±1'); over(xs, xb, 153, m + 53, '70±1'); return Object.assign(L, { said, letters });
  }
  over(x0, x0 + 90, 164, y1 + 1, 'Ø432±1'); over(85, 105, 152, y1 + 1, 'Ø94±1'); over(70, 120, 58, y3 - 1, 'Ø246±1'); beside(y2, y1, 152, x0 + 91, '64±1'); beside(y3, y1, 164, 121, '238±1'); beside(y3, y2, 36, x0 - 1, '174±1');
  /* leaders: the tip is on the rounding, the line comes from somewhere else */
  { const c = P(124, 112), u = P(-0.62, 0.78), t = P(c.x + 4 * u.x, c.y + 4 * u.y), e = P(141, 98), l = Math.hypot(e.x - t.x, e.y - t.y); line(t.x, t.y, e.x, e.y, 'dim'); arrow(t.x, t.y, (t.x - e.x) / l, (t.y - e.y) / l); line(e.x, e.y, 151, e.y, 'dim'); text('R7', 146, 99.4); said.push('R7'); }
  over(x0 + 90, x0 + 116, 176, y1 + 1, '□18x12');
  /* notes in small letters */
  for (let i = 0; i < 12; i++) text(['anne lan elle nna', 'lane neel alan en', 'nella ena lean al'][i % 3], 215, 150 - 5 * i, 1.7); return Object.assign(L, { said, letters, word: (t, z, gap) => strokes(t, z * (0.5 * t.length + 1), z, z, false, gap) });
}
/* grey values of the sheet, dpi points per inch, 255 paper, 0 ink */
function draw(L, dpi, W = 270, H = 190) {
  const k = dpi / 25.4, w = Math.round(W * k), h = Math.round(H * k), g = new Float32Array(w * h), q = (p) => P(p.x * k - 0.5, h - p.y * k - 0.5);
  const put = (x1, y1, x2, y2, half, dist) => { for (let y = Math.max(0, Math.floor(y1 - half - 1)); y <= Math.min(h - 1, Math.ceil(y2 + half + 1)); y++) for (let x = Math.max(0, Math.floor(x1 - half - 1)); x <= Math.min(w - 1, Math.ceil(x2 + half + 1)); x++) { const c = Math.min(1, Math.max(0, half + 0.5 - dist(x, y))), i = y * w + x; if (c > g[i]) g[i] = c; } };
  const seg = (a, b, half) => { const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy || 1; put(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.max(a.x, b.x), Math.max(a.y, b.y), half, (x, y) => { const t = Math.min(1, Math.max(0, ((x - a.x) * dx + (y - a.y) * dy) / l2)); return Math.hypot(x - a.x - dx * t, y - a.y - dy * t); }); };
  for (const e of L) {
    if (e.k === 'line') seg(q(e.a), q(e.b), e.w * k / 2);
    else if (e.k === 'circle') { const c = q(e.c), r = e.r * k; put(c.x - r, c.y - r, c.x + r, c.y + r, e.w * k / 2, (x, y) => Math.abs(Math.hypot(x - c.x, y - c.y) - r)); }
    else if (e.k === 'arc') { const c = q(e.c), r = e.r * k; put(c.x - r, c.y - r, c.x + r, c.y + r, e.w * k / 2, (x, y) => { let t = (Math.atan2(c.y - y, x - c.x) - e.from) % TAU; if (t < 0) t += TAU; return t <= e.sweep ? Math.abs(Math.hypot(x - c.x, y - c.y) - r) : 1e9; }); }
    else if (e.k === 'arrow') { const t = q(e.tip), l = e.l * k, n = e.wide * k / 2; for (let i = 0; i <= l * 2; i++) { const s = i / 2, a = P(t.x - e.u.x * s, t.y + e.u.y * s), m = n * s / l; seg(P(a.x - e.u.y * m, a.y - e.u.x * m), P(a.x + e.u.y * m, a.y + e.u.x * m), 0.3); } }
  }
  const out = new Uint8Array(w * h); for (let i = 0; i < out.length; i++) out[i] = Math.round(255 * (1 - g[i])); return { w, h, gray: out };
}
/* what a scanner or a camera makes of it: askew by turn degrees, seen from the side (persp), blurred, uneven light, grain; always the same numbers */
function spoil({ w, h, gray }, { turn = 0, persp = 0, blur = 0, grain = 0, light = 0, seed = 7 } = {}) {
  const c = Math.cos(turn * Math.PI / 180), s = Math.sin(turn * Math.PI / 180), out = new Float32Array(w * h), at = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? 255 : gray[y * w + x]);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const X = (x - w / 2) / w, Y = (y - h / 2) / w, d = 1 + persp * X + 0.6 * persp * Y, u = ((X * c - Y * s) / d) * w + w / 2, v = ((X * s + Y * c) / d) * w + h / 2, i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j; out[y * w + x] = (at(i, j) * (1 - f) + at(i + 1, j) * f) * (1 - g) + (at(i, j + 1) * (1 - f) + at(i + 1, j + 1) * f) * g; }
  if (blur > 0) { const r = Math.ceil(3 * blur), K = []; let t = 0; for (let i = -r; i <= r; i++) { K.push(Math.exp(-i * i / (2 * blur * blur))); t += K[K.length - 1]; } const tmp = new Float32Array(w * h); for (const [a, b, dx, dy] of [[out, tmp, 1, 0], [tmp, out, 0, 1]]) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let m = 0; for (let i = -r; i <= r; i++) m += K[i + r] * a[Math.min(h - 1, Math.max(0, y + i * dy)) * w + Math.min(w - 1, Math.max(0, x + i * dx))]; b[y * w + x] = m / t; } }
  let n = seed >>> 0; const rnd = () => { n = (Math.imul(n, 1664525) + 1013904223) >>> 0; return n / 4294967296; }, q = new Uint8Array(w * h); for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) { const l = 1 - light * (x / w + y / h) / 2, e = grain ? (rnd() + rnd() + rnd() + rnd() - 2) * 1.73 * grain : 0; q[i] = Math.max(0, Math.min(255, Math.round((35 + out[i] / 255 * 205) * l + e))); } return { w, h, gray: q };
}
module.exports = { part, sized, blank, draw, spoil };
