// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Cadora — basic discipline commands. All original code and artwork.
 *
 * Electrical: LADDER (ladder diagram), ESYM (schematic symbols as blocks with a TAG attribute),
 *             WIRE (wire with automatic wire number), WIRENUM (renumber wires)
 * Mechanical: GEAR (involute spur gear), SHAFT (stepped shaft), SURFSYM (surface texture symbol),
 *             WELDSYM (weld symbol), BALLOON (numbered part balloon)
 * Civil:      GRIDLINES (structural grid with bubbles), LEVELMARK (spot level), SLOPELABEL (grade),
 *             COORDLABEL (easting/northing label), NORTHARROW, SCALEBAR, CHAINAGE (stations along a line)
 *
 * Everything is drawn with ordinary Cadora objects (lines, polylines, circles, text, hatches,
 * leaders, blocks), so it can be edited, saved to DWG/DXF and opened in any CAD program. */
'use strict';

const CadoraDisciplines = (() => {
  const P = (x, y) => ({ x, y });
  const isPt = (r) => r && typeof r.x === 'number';
  const opt = (r) => (r && r.option) || null;
  const req = (type, prompt, o = {}) => ({ type, prompt, ...o });
  const num = (r, d) => (typeof r === 'number' && isFinite(r) ? r : d);
  const rad = (d) => d * Math.PI / 180;
  const add = (a, b) => P(a.x + b.x, a.y + b.y);
  const mul = (a, k) => P(a.x * k, a.y * k);
  const pol = (c, ang, r) => P(c.x + Math.cos(ang) * r, c.y + Math.sin(ang) * r);
  const fx = (v, d = 3) => (Math.abs(v) < 5e-10 ? 0 : v).toFixed(d);
  const tH = (api) => (api.S && api.S.textHeight) || 2.5;
  const LAYERS = {
    'E-LADDER': [7, 'CONTINUOUS'], 'E-WIRE': [5, 'CONTINUOUS'], 'E-WIRENO': [2, 'CONTINUOUS'], 'E-SYMB': [3, 'CONTINUOUS'],
    'M-PART': [7, 'CONTINUOUS'], 'M-CENTER': [4, 'CENTER'], 'M-SYMB': [3, 'CONTINUOUS'],
    'C-GRID': [8, 'CENTER'], 'C-GRIDTAG': [7, 'CONTINUOUS'], 'C-ANNO': [2, 'CONTINUOUS'],
  };
  function layer(api, name) {
    if (!api.layerExists(name)) {
      const [color, lt] = LAYERS[name] || [7, 'CONTINUOUS'];
      api.allLayers().push({ name, color, visible: true, locked: false, lt, lw: 0.25 });
    }
    return name;
  }
  const text = (lay, p, h, s, align = 'left', rot = 0) => ({ type: 'text', layer: lay, x: p.x, y: p.y, h, rot, text: String(s), align, style: 'Standard' });
  const line = (lay, a, b) => ({ type: 'line', layer: lay, x1: a.x, y1: a.y, x2: b.x, y2: b.y });
  const pline = (lay, pts, closed = false) => ({ type: 'pline', layer: lay, pts: pts.map((q) => P(q.x, q.y)), closed });
  const circle = (lay, c, r) => ({ type: 'circle', layer: lay, cx: c.x, cy: c.y, r });
  const solid = (lay, pts) => ({ type: 'hatch', layer: lay, pattern: 'SOLID', loops: [pts.map((q) => P(q.x, q.y))] });
  /* text angle that reads from left to right */
  const readable = (a) => { let t = ((a % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI); if (t > Math.PI / 2 + 1e-9 && t <= 3 * Math.PI / 2 + 1e-9) t -= Math.PI; return t; };
  /* "3@6000, 4500" -> [6000, 6000, 6000, 4500] */
  function spacings(s) {
    const out = [];
    for (const part of String(s || '').split(/[,;\s]+/).filter(Boolean)) {
      const m = /^(\d+)\s*[@x*]\s*([\d.]+)$/i.exec(part);
      if (m) { for (let i = 0; i < +m[1]; i++) out.push(+m[2]); continue; }
      const v = parseFloat(part);
      if (!(v > 0)) return null;
      out.push(v);
    }
    return out.length ? out : null;
  }

  /* ============================== ELECTRICAL ============================== */

  /* Symbol artwork in a 10-unit cell: connection points at (-5,0) and (5,0). */
  const SYMBOLS = {
    NO: { label: 'Normally open contact', prefix: 'K', g: [['l', -5, 0, -1.5, 0], ['l', 1.5, 0, 5, 0], ['l', -1.5, -2.5, -1.5, 2.5], ['l', 1.5, -2.5, 1.5, 2.5]] },
    NC: { label: 'Normally closed contact', prefix: 'K', g: [['l', -5, 0, -1.5, 0], ['l', 1.5, 0, 5, 0], ['l', -1.5, -2.5, -1.5, 2.5], ['l', 1.5, -2.5, 1.5, 2.5], ['l', -2.5, -2.5, 2.5, 2.5]] },
    COIL: { label: 'Relay / contactor coil', prefix: 'K', g: [['l', -5, 0, -2.5, 0], ['l', 2.5, 0, 5, 0], ['c', 0, 0, 2.5]] },
    PB: { label: 'Push button (normally open)', prefix: 'S', g: [['l', -5, 0, -2.5, 0], ['l', 2.5, 0, 5, 0], ['l', -2.5, 1.5, 2.5, 1.5], ['l', 0, 1.5, 0, 4], ['l', -1.5, 4, 1.5, 4]], tagY: 6 },
    SWITCH: { label: 'Switch', prefix: 'S', g: [['l', -5, 0, -2.5, 0], ['l', -2.5, 0, 2.5, 2], ['l', 2.5, 0, 5, 0]] },
    FUSE: { label: 'Fuse', prefix: 'F', g: [['l', -5, 0, 5, 0], ['p', [-3, -1.2, 3, -1.2, 3, 1.2, -3, 1.2]]] },
    MOTOR: { label: 'Motor', prefix: 'M', g: [['l', -5, 0, -3.5, 0], ['l', 3.5, 0, 5, 0], ['c', 0, 0, 3.5], ['t', 0, -1.5, 3, 'M']], tagY: 5 },
    LAMP: { label: 'Indicator lamp', prefix: 'H', g: [['l', -5, 0, -2.5, 0], ['l', 2.5, 0, 5, 0], ['c', 0, 0, 2.5], ['l', -1.77, -1.77, 1.77, 1.77], ['l', -1.77, 1.77, 1.77, -1.77]] },
    RESISTOR: { label: 'Resistor', prefix: 'R', g: [['l', -5, 0, -3, 0], ['l', 3, 0, 5, 0], ['p', [-3, -1, 3, -1, 3, 1, -3, 1]]] },
    CAPACITOR: { label: 'Capacitor', prefix: 'C', g: [['l', -5, 0, -0.8, 0], ['l', 0.8, 0, 5, 0], ['l', -0.8, -2.5, -0.8, 2.5], ['l', 0.8, -2.5, 0.8, 2.5]] },
    GROUND: { label: 'Protective earth / ground', prefix: 'PE', g: [['l', -5, 0, 0, 0], ['l', 0, 0, 0, -2], ['l', -2.5, -2, 2.5, -2], ['l', -1.6, -3, 1.6, -3], ['l', -0.7, -4, 0.7, -4]] },
  };
  const SYMBOL_KEYS = Object.keys(SYMBOLS);
  function symbolBlock(key) {
    const s = SYMBOLS[key], ents = [];
    for (const g of s.g) {
      if (g[0] === 'l') ents.push(line('0', P(g[1], g[2]), P(g[3], g[4])));
      else if (g[0] === 'c') ents.push(circle('0', P(g[1], g[2]), g[3]));
      else if (g[0] === 'p') { const a = g[1], pts = []; for (let i = 0; i < a.length; i += 2) pts.push(P(a[i], a[i + 1])); ents.push(pline('0', pts, true)); }
      else if (g[0] === 't') ents.push(text('0', P(g[1], g[2]), g[3], g[4], 'center'));
    }
    ents.push({ type: 'attdef', layer: '0', tag: 'TAG', prompt: 'Device tag', def: '', x: 0, y: s.tagY || 4, h: 2.5, rot: 0, align: 'center', style: 'Standard' });
    return { base: P(0, 0), ents };
  }
  /* next free number for a tag prefix ("K" -> "K3" when K1 and K2 exist) */
  function nextTag(all, prefix) {
    let n = 0;
    const re = new RegExp('^' + prefix + '(\\d+)$', 'i');
    for (const e of all) if (e.type === 'insert' && /^ESYM_/.test(e.name || '') && e.attribs) { const m = re.exec(String(e.attribs.TAG || '')); if (m) n = Math.max(n, +m[1]); }
    return prefix + (n + 1);
  }
  const WIRE_RE = /^W(\d+)$/;
  function nextWire(all) {
    let n = 0;
    for (const e of all) if (e.type === 'text' && e.layer === 'E-WIRENO') { const m = WIRE_RE.exec(String(e.text)); if (m) n = Math.max(n, +m[1]); }
    return 'W' + (n + 1);
  }
  /* label place: middle of the longest segment, text above it and along it */
  function wireLabel(pts, h) {
    let best = 0, k = 0;
    for (let i = 0; i < pts.length - 1; i++) { const d = Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y); if (d > best) { best = d; k = i; } }
    const a = pts[k], b = pts[k + 1], rot = readable(Math.atan2(b.y - a.y, b.x - a.x));
    const m = P((a.x + b.x) / 2, (a.y + b.y) / 2), n = P(-Math.sin(rot), Math.cos(rot));
    return { at: add(m, mul(n, h * 0.4)), rot };
  }

  function* LADDER(api) {
    const p = yield req('point', 'Specify top-left point of the ladder');
    if (!isPt(p)) return;
    const n = Math.round(num(yield req('number', 'Number of rungs <10>', { default: 10 }), 10));
    const sp = num(yield req('distance', 'Rung spacing <15>', { base: p, default: 15 }), 15);
    const w = num(yield req('distance', 'Ladder width (between the rails) <120>', { base: p, default: 120 }), 120);
    if (!(n >= 1 && n <= 500 && sp > 0 && w > 0)) { api.log('Enter 1 to 500 rungs and a positive spacing and width.'); return; }
    const h = Math.min(tH(api), sp * 0.4), Lr = layer(api, 'E-LADDER'), Lw = layer(api, 'E-WIRE');
    const bottom = p.y - (n + 1) * sp;
    api.add(line(Lr, p, P(p.x, bottom)));
    api.add(line(Lr, P(p.x + w, p.y), P(p.x + w, bottom)));
    for (let i = 1; i <= n; i++) {
      const y = p.y - i * sp;
      api.add(line(Lw, P(p.x, y), P(p.x + w, y)));
      api.add(text(Lr, P(p.x - h * 0.8, y - h / 2), h, i, 'right'));
    }
    api.log(`Ladder with ${n} rungs. Insert symbols on the rungs with ESYM; BREAK the rung line where a symbol sits.`);
  }

  function* ESYM(api) {
    const k = yield req('keyword', `Symbol [${SYMBOL_KEYS.join('/')}] <NO>`, { options: SYMBOL_KEYS, default: { option: 'NO' } });
    const key = opt(k);
    if (!key || !SYMBOLS[key]) return;
    const name = 'ESYM_' + key;
    if (!api.blocks()[name]) api.defineBlock(name, symbolBlock(key));
    const def = nextTag(api.allEntities(), SYMBOLS[key].prefix);
    const tagR = yield req('string', `Device tag <${def}>`, { default: def });
    const tag = (typeof tagR === 'string' && tagR.trim()) ? tagR.trim().toUpperCase() : def;
    const s = num(yield req('number', 'Scale <1>', { default: 1 }), 1) || 1;
    const L = layer(api, 'E-SYMB');
    let rot = 0;
    api.preview = (c) => [{ type: 'insert', name, x: c.x, y: c.y, sx: s, sy: s, rot, layer: L }];
    const at = yield req('point', `Specify insertion point of ${SYMBOLS[key].label} ${tag}`);
    if (!isPt(at)) { api.preview = null; return; }
    api.preview = (c) => [{ type: 'insert', name, x: at.x, y: at.y, sx: s, sy: s, rot: Math.atan2(c.y - at.y, c.x - at.x), layer: L }];
    const a = yield req('angle', 'Specify rotation angle <0>', { base: at, default: 0 });
    api.preview = null;
    rot = rad(num(a, 0));
    api.add({ type: 'insert', layer: L, name, x: at.x, y: at.y, sx: s, sy: s, rot, attribs: { TAG: tag } });
    api.log(`${SYMBOLS[key].label} ${tag} inserted.`);
  }

  function* WIRE(api) {
    const first = yield req('point', 'Specify start of wire');
    if (!isPt(first)) return;
    const pts = [first];
    for (;;) {
      api.preview = (c) => [pline('E-WIRE', [...pts, c])];
      const r = yield req('point', 'Specify next point or [Undo] <done>', { base: pts[pts.length - 1], options: ['Undo'] });
      if (opt(r) === 'Undo') { if (pts.length > 1) pts.pop(); continue; }
      if (!isPt(r)) break;
      pts.push(r);
    }
    api.preview = null;
    if (pts.length < 2) return;
    const def = nextWire(api.allEntities());
    const nr = yield req('string', `Wire number <${def}>`, { default: def });
    const no = (typeof nr === 'string' && nr.trim()) ? nr.trim().toUpperCase() : def;
    const h = tH(api) * 0.8, lb = wireLabel(pts, h);
    api.add(pline(layer(api, 'E-WIRE'), pts));
    api.add(text(layer(api, 'E-WIRENO'), lb.at, h, no, 'center', lb.rot));
    api.log(`Wire ${no}.`);
  }

  function* WIRENUM(api) {
    const nos = api.allEntities().filter((e) => e.type === 'text' && e.layer === 'E-WIRENO' && WIRE_RE.test(String(e.text)));
    if (!nos.length) { api.log('No wire numbers (W1, W2 ...) on layer E-WIRENO.'); return; }
    const k = yield req('keyword', `Renumber ${nos.length} wires top to bottom, left to right [Yes/No] <Yes>`, { options: ['Yes', 'No'], default: { option: 'Yes' } });
    if (opt(k) !== 'Yes') return;
    const tol = tH(api);
    nos.sort((a, b) => (Math.abs(a.y - b.y) > tol ? b.y - a.y : a.x - b.x));
    nos.forEach((e, i) => api.replace(e.id, { ...e, text: 'W' + (i + 1) }));
    api.log(`Renumbered ${nos.length} wires W1 to W${nos.length}.`);
  }

  /* ============================== MECHANICAL ============================== */

  /* Closed outline of an involute spur gear (standard full-depth teeth, no undercut correction). */
  function gearOutline(m, z, paDeg, c = P(0, 0)) {
    const a = rad(paDeg), rp = m * z / 2, rb = rp * Math.cos(a), ra = rp + m, rf = Math.max(rp - 1.25 * m, m * 0.2);
    const inv = (r) => { if (r <= rb) return 0; const phi = Math.acos(rb / r); return Math.tan(phi) - phi; };
    const half = Math.PI / (2 * z) + (Math.tan(a) - a);   // half tooth angle at the base circle
    const r0 = Math.max(rb, rf), N = 8, pts = [];
    for (let k = 0; k < z; k++) {
      const ca = (2 * Math.PI * k) / z;
      if (rf < rb) pts.push(pol(c, ca - half, rf));
      for (let i = 0; i <= N; i++) { const r = r0 + (ra - r0) * i / N; pts.push(pol(c, ca - (half - inv(r)), r)); }
      const tip = half - inv(ra);
      for (let i = 1; i < 4; i++) pts.push(pol(c, ca - tip + (2 * tip) * i / 4, ra));
      for (let i = N; i >= 0; i--) { const r = r0 + (ra - r0) * i / N; pts.push(pol(c, ca + (half - inv(r)), r)); }
      if (rf < rb) pts.push(pol(c, ca + half, rf));
      const next = (2 * Math.PI * (k + 1)) / z - half, from = ca + half;
      for (let i = 1; i < 3; i++) pts.push(pol(c, from + (next - from) * i / 3, rf));
    }
    return { pts, rp, rb, ra, rf };
  }

  function* GEAR(api) {
    const m = num(yield req('number', 'Module <2>', { default: 2 }), 2);
    const z = Math.round(num(yield req('number', 'Number of teeth <20>', { default: 20 }), 20));
    const pa = num(yield req('number', 'Pressure angle in degrees <20>', { default: 20 }), 20);
    if (!(m > 0 && z >= 6 && z <= 400 && pa >= 10 && pa <= 35)) { api.log('Use a positive module, 6 to 400 teeth and a pressure angle of 10° to 35°.'); return; }
    const g0 = gearOutline(m, z, pa);
    api.preview = (q) => [pline('M-PART', g0.pts.map((p) => add(p, q)), true)];
    const c = yield req('point', `Specify centre of gear (pitch Ø${fx(g0.rp * 2, 2)}, outside Ø${fx(g0.ra * 2, 2)})`);
    api.preview = null;
    if (!isPt(c)) return;
    const bore = num(yield req('distance', 'Bore diameter <0 = none>', { base: c, default: 0 }), 0);
    const g = gearOutline(m, z, pa, c), Lc = layer(api, 'M-CENTER');
    api.add(pline(layer(api, 'M-PART'), g.pts, true));
    api.add(circle(Lc, c, g.rp));
    if (bore > 0 && bore < g.rf * 2) api.add(circle('M-PART', c, bore / 2));
    const e = g.ra * 1.15;
    api.add(line(Lc, P(c.x - e, c.y), P(c.x + e, c.y)));
    api.add(line(Lc, P(c.x, c.y - e), P(c.x, c.y + e)));
    api.log(`Spur gear m${fx(m, 2)} z${z} α${fx(pa, 1)}°: pitch Ø${fx(g.rp * 2, 2)}, outside Ø${fx(g.ra * 2, 2)}, root Ø${fx(g.rf * 2, 2)}.`);
  }

  /* "20x30 25x40" -> [{ d: 20, l: 30 }, { d: 25, l: 40 }] */
  function parseShaft(s) {
    const out = [];
    for (const part of String(s || '').split(/[,;\s]+/).filter(Boolean)) {
      const m = /^([\d.]+)\s*[x*]\s*([\d.]+)$/i.exec(part);
      if (!m || !(+m[1] > 0) || !(+m[2] > 0)) return null;
      out.push({ d: +m[1], l: +m[2] });
    }
    return out.length ? out : null;
  }
  function shaftGeometry(segs, o) {
    const top = [];
    let x = o.x;
    segs.forEach((s, i) => {
      if (i === 0) top.push(P(x, o.y + s.d / 2));
      else if (s.d !== segs[i - 1].d) top.push(P(x, o.y + s.d / 2));
      x += s.l;
      top.push(P(x, o.y + s.d / 2));
    });
    const outline = [...top, ...top.slice().reverse().map((p) => P(p.x, 2 * o.y - p.y))];
    const shoulders = [];
    x = o.x;
    segs.forEach((s, i) => { x += s.l; if (i < segs.length - 1 && segs[i + 1].d !== s.d) { const r = Math.min(s.d, segs[i + 1].d) / 2; shoulders.push([P(x, o.y - r), P(x, o.y + r)]); } });
    return { outline, shoulders, length: x - o.x };
  }

  function* SHAFT(api) {
    const s = yield req('string', 'Steps as diameter x length, left to right (e.g. 20x30 25x40 20x30)');
    const segs = parseShaft(s);
    if (!segs) { api.log('Enter each step as diameter x length, separated by spaces, e.g. 20x30 25x40.'); return; }
    const g0 = shaftGeometry(segs, P(0, 0));
    api.preview = (q) => [pline('M-PART', g0.outline.map((p) => add(p, q)), true)];
    const o = yield req('point', 'Specify left end of the shaft axis');
    api.preview = null;
    if (!isPt(o)) return;
    const g = shaftGeometry(segs, o), Lp = layer(api, 'M-PART'), e = Math.max(...segs.map((q) => q.d)) * 0.15 + 2;
    api.add(pline(Lp, g.outline, true));
    for (const [a, b] of g.shoulders) api.add(line(Lp, a, b));
    api.add(line(layer(api, 'M-CENTER'), P(o.x - e, o.y), P(o.x + g.length + e, o.y)));
    api.log(`Shaft with ${segs.length} steps, length ${fx(g.length, 2)}.`);
  }

  function* SURFSYM(api) {
    const k = yield req('keyword', 'Surface [Machined/Any/NoRemoval] <Machined>', { options: ['Machined', 'Any', 'NoRemoval'], default: { option: 'Machined' } });
    const kind = opt(k);
    if (!kind) return;
    const v = yield req('string', 'Roughness <Ra 3.2>', { default: 'Ra 3.2' });
    const val = (typeof v === 'string' && v.trim()) ? v.trim() : 'Ra 3.2';
    const p = yield req('point', 'Specify point on the surface (tip of the symbol)');
    if (!isPt(p)) return;
    const h = tH(api), H1 = 1.4 * h, H2 = 3 * h, L = layer(api, 'M-SYMB');
    const s = pol(p, rad(120), H1 / Math.sin(rad(60))), l = pol(p, rad(60), H2 / Math.sin(rad(60)));
    api.add(line(L, s, p));
    api.add(line(L, p, l));
    const barLen = Math.max(2 * h, val.length * h * 0.75);
    api.add(line(L, l, P(l.x + barLen, l.y)));
    if (kind === 'Machined') api.add(line(L, s, P(p.x + (s.y - p.y) / Math.tan(rad(60)), s.y)));
    if (kind === 'NoRemoval') { const r = (s.y - p.y) / 3; api.add(circle(L, P(p.x, p.y + 2 * r), r)); }
    api.add(text(L, P(l.x + h * 0.3, l.y + h * 0.4), h, val));
    api.log(`Surface symbol (${kind}) ${val}.`);
  }

  function weldGlyph(type, at, h, below) {
    const s = below ? -1 : 1, out = [];
    if (type === 'Fillet') out.push([at, P(at.x, at.y + s * h), P(at.x + h, at.y)]);
    else if (type === 'Vgroove') out.push([P(at.x - h * 0.6, at.y + s * h), at, P(at.x + h * 0.6, at.y + s * h)]);
    else if (type === 'Square') { out.push([P(at.x - h * 0.3, at.y), P(at.x - h * 0.3, at.y + s * h)]); out.push([P(at.x + h * 0.3, at.y), P(at.x + h * 0.3, at.y + s * h)]); }
    else if (type === 'Plug') out.push([P(at.x - h * 0.6, at.y), P(at.x - h * 0.6, at.y + s * h * 0.8), P(at.x + h * 0.6, at.y + s * h * 0.8), P(at.x + h * 0.6, at.y)]);
    return out;
  }

  function* WELDSYM(api) {
    const t = yield req('keyword', 'Weld type [Fillet/Vgroove/Square/Plug] <Fillet>', { options: ['Fillet', 'Vgroove', 'Square', 'Plug'], default: { option: 'Fillet' } });
    const type = opt(t);
    if (!type) return;
    const sd = yield req('keyword', 'Side [Arrow/Other/Both] <Arrow>', { options: ['Arrow', 'Other', 'Both'], default: { option: 'Arrow' } });
    const side = opt(sd) || 'Arrow';
    const zs = yield req('string', 'Weld size (e.g. 6, a5) <none>', { default: '' });
    const size = typeof zs === 'string' ? zs.trim() : '';
    const ar = yield req('keyword', 'Weld all around [Yes/No] <No>', { options: ['Yes', 'No'], default: { option: 'No' } });
    const a = yield req('point', 'Specify arrow point (the joint)');
    if (!isPt(a)) return;
    api.preview = (c) => [{ type: 'leader', layer: 'M-SYMB', pts: [a, c], arrow: 'closed', asz: tH(api) }];
    const b = yield req('point', 'Specify start of the reference line', { base: a });
    api.preview = null;
    if (!isPt(b)) return;
    const h = tH(api), L = layer(api, 'M-SYMB'), dir = b.x >= a.x ? 1 : -1, len = 8 * h;
    const end = P(b.x + dir * len, b.y), mid = P(b.x + dir * len * 0.45, b.y);
    api.add({ type: 'leader', layer: L, pts: [a, b], arrow: 'closed', asz: h, h });
    api.add(line(L, b, end));
    const sides = side === 'Both' ? [true, false] : [side === 'Arrow'];
    for (const below of sides) {
      for (const g of weldGlyph(type, mid, h, below)) api.add(pline(L, g));
      if (size) api.add(text(L, P(mid.x - h * 0.5, below ? b.y - h * 1.1 : b.y + h * 0.25), h, size, 'right'));
    }
    if (opt(ar) === 'Yes') api.add(circle(L, b, h * 0.5));
    api.log(`${type} weld symbol, ${side.toLowerCase()} side${size ? ', size ' + size : ''}.`);
  }

  function balloonBlock() {
    return { base: P(0, 0), ents: [circle('0', P(0, 0), 1), { type: 'attdef', layer: '0', tag: 'NO', prompt: 'Item number', def: '1', x: 0, y: -0.3125, h: 0.625, rot: 0, align: 'center', style: 'Standard' }] };
  }
  function nextBalloon(all) {
    let n = 0;
    for (const e of all) if (e.type === 'insert' && e.name === 'BALLOON' && e.attribs) { const v = parseInt(e.attribs.NO, 10); if (v > n) n = v; }
    return String(n + 1);
  }

  function* BALLOON(api) {
    const t = yield req('point', 'Specify point on the part');
    if (!isPt(t)) return;
    const R = tH(api) * 1.6, L = layer(api, 'M-SYMB');
    if (!api.blocks().BALLOON) api.defineBlock('BALLOON', balloonBlock());
    api.preview = (c) => [{ type: 'insert', name: 'BALLOON', x: c.x, y: c.y, sx: R, sy: R, rot: 0, layer: L }, line(L, t, c)];
    const c = yield req('point', 'Specify balloon location', { base: t });
    api.preview = null;
    if (!isPt(c)) return;
    const def = nextBalloon(api.allEntities());
    const nr = yield req('string', `Item number <${def}>`, { default: def });
    const no = (typeof nr === 'string' && nr.trim()) ? nr.trim() : def;
    const d = Math.hypot(t.x - c.x, t.y - c.y);
    if (d > R) { const u = P((t.x - c.x) / d, (t.y - c.y) / d); api.add({ type: 'leader', layer: L, pts: [t, add(c, mul(u, R))], arrow: 'dot', asz: tH(api) * 0.6, h: tH(api) }); }
    api.add({ type: 'insert', layer: L, name: 'BALLOON', x: c.x, y: c.y, sx: R, sy: R, rot: 0, attribs: { NO: no } });
    api.log(`Balloon ${no}.`);
  }

  /* ================================ CIVIL ================================ */

  const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';   // I and O are skipped, as on drawings
  const gridLetter = (i) => (i < LETTERS.length ? LETTERS[i] : LETTERS[Math.floor(i / LETTERS.length) - 1] + LETTERS[i % LETTERS.length]);
  function gridGeometry(o, xs, ys, D) {
    const X = [o.x], Y = [o.y];
    for (const s of xs) X.push(X[X.length - 1] + s);
    for (const s of ys) Y.push(Y[Y.length - 1] + s);
    const e = D * 1.5, lines = [], bubbles = [];
    X.forEach((x, i) => { const a = P(x, Y[0] - e), b = P(x, Y[Y.length - 1] + e); lines.push([a, b]); bubbles.push({ c: P(x, a.y - D / 2), t: String(i + 1) }, { c: P(x, b.y + D / 2), t: String(i + 1) }); });
    Y.forEach((y, i) => { const a = P(X[0] - e, y), b = P(X[X.length - 1] + e, y); lines.push([a, b]); bubbles.push({ c: P(a.x - D / 2, y), t: gridLetter(i) }, { c: P(b.x + D / 2, y), t: gridLetter(i) }); });
    return { X, Y, lines, bubbles };
  }

  function* GRIDLINES(api) {
    const o = yield req('point', 'Specify origin (intersection of grid 1 and A)');
    if (!isPt(o)) return;
    const xs = spacings(yield req('string', 'Spacings between grids 1, 2, 3 ... along X (e.g. 3@6000 or 6000,4500) <3@6000>', { default: '3@6000' }) || '3@6000');
    const ys = spacings(yield req('string', 'Spacings between grids A, B, C ... along Y <2@5000>', { default: '2@5000' }) || '2@5000');
    if (!xs || !ys) { api.log('Enter spacings as numbers separated by commas, or count@spacing (3@6000).'); return; }
    const Ddef = Math.max(1, Math.round(Math.min(...xs, ...ys) / 6));
    const D = num(yield req('distance', `Bubble diameter <${Ddef}>`, { base: o, default: Ddef }), Ddef);
    if (!(D > 0)) return;
    const g = gridGeometry(o, xs, ys, D), Lg = layer(api, 'C-GRID'), Lt = layer(api, 'C-GRIDTAG'), h = D * 0.5;
    for (const [a, b] of g.lines) api.add(line(Lg, a, b));
    for (const b of g.bubbles) { api.add(circle(Lt, b.c, D / 2)); api.add(text(Lt, P(b.c.x, b.c.y - h / 2), h, b.t, 'center')); }
    api.log(`Grid ${g.X.length} × ${g.Y.length} (1–${g.X.length}, A–${gridLetter(g.Y.length - 1)}).`);
  }

  function* LEVELMARK(api) {
    const p = yield req('point', 'Specify level point');
    if (!isPt(p)) return;
    const def = (p.y >= 0 ? '+' : '') + fx(p.y, 3);
    const v = yield req('string', `Level <${def}>`, { default: def });
    let val = (typeof v === 'string' && v.trim()) ? v.trim() : def;
    if (/^\d/.test(val)) val = '+' + val;
    const h = tH(api), L = layer(api, 'C-ANNO'), top = p.y + h;
    api.add(pline(L, [p, P(p.x - h * 0.6, top), P(p.x + h * 0.6, top)], true));
    api.add(line(L, P(p.x - h * 0.6, top), P(p.x + h * 0.9 + val.length * h * 0.75, top)));
    api.add(text(L, P(p.x + h * 0.9, top + h * 0.3), h, val));
    api.log(`Level ${val}.`);
  }

  /* grade from two levels: { pct, ratio, down } (down: true when the ground falls from a to b) */
  function grade(a, b, la, lb) {
    const d = Math.hypot(b.x - a.x, b.y - a.y);
    if (!(d > 0)) return null;
    const g = (lb - la) / d;
    return { pct: g * 100, ratio: g === 0 ? Infinity : 1 / Math.abs(g), down: g < 0 };
  }
  const gradeText = (gr) => (gr.ratio === Infinity ? '0.00% (level)' : `${fx(Math.abs(gr.pct), 2)}% (1:${gr.ratio >= 100 || Math.abs(gr.ratio - Math.round(gr.ratio)) < 0.05 ? Math.round(gr.ratio) : fx(gr.ratio, 1)})`);

  function* SLOPELABEL(api) {
    const a = yield req('point', 'Specify first point');
    if (!isPt(a)) return;
    const la = yield req('number', 'Level at first point');
    if (typeof la !== 'number') return;
    const b = yield req('point', 'Specify second point', { base: a });
    if (!isPt(b)) return;
    const lb = yield req('number', 'Level at second point');
    if (typeof lb !== 'number') return;
    const gr = grade(a, b, la, lb);
    if (!gr) { api.log('The two points are the same.'); return; }
    const h = tH(api), L = layer(api, 'C-ANNO'), m = P((a.x + b.x) / 2, (a.y + b.y) / 2);
    const ang = Math.atan2(b.y - a.y, b.x - a.x), u = P(Math.cos(ang), Math.sin(ang)), half = Math.min(Math.hypot(b.x - a.x, b.y - a.y) / 3, 6 * h);
    const lo = gr.down ? add(m, mul(u, half)) : add(m, mul(u, -half)), hi = gr.down ? add(m, mul(u, -half)) : add(m, mul(u, half));
    if (gr.ratio !== Infinity) api.add({ type: 'leader', layer: L, pts: [lo, hi], arrow: 'closed', asz: h, h });
    else api.add(line(L, lo, hi));
    const rot = readable(ang), n = P(-Math.sin(rot), Math.cos(rot));
    api.add(text(L, add(m, mul(n, h * 0.5)), h, gradeText(gr), 'center', rot));
    api.log(`Slope ${gradeText(gr)}${gr.ratio === Infinity ? '' : ', arrow points downhill'}.`);
  }

  function* COORDLABEL(api) {
    const p = yield req('point', 'Specify point to label');
    if (!isPt(p)) return;
    const t = `E ${fx(p.x, 3)}\nN ${fx(p.y, 3)}`;
    api.preview = (c) => [{ type: 'leader', layer: 'C-ANNO', pts: [p, c], text: t, h: tH(api), arrow: 'dot', asz: tH(api) * 0.6 }];
    const q = yield req('point', 'Specify label location', { base: p });
    api.preview = null;
    if (!isPt(q)) return;
    api.add({ type: 'leader', layer: layer(api, 'C-ANNO'), pts: [p, q], text: t, h: tH(api), arrow: 'dot', asz: tH(api) * 0.6, landingDist: tH(api) });
    api.log(`E ${fx(p.x, 3)}, N ${fx(p.y, 3)}.`);
  }

  function northArrow(c, S, angDeg) {
    const d = rad(angDeg), u = P(Math.cos(d), Math.sin(d)), n = P(-u.y, u.x);
    const tip = add(c, mul(u, S / 2)), notch = add(c, mul(u, -S / 4));
    const left = add(add(c, mul(u, -S / 2)), mul(n, S / 3)), right = add(add(c, mul(u, -S / 2)), mul(n, -S / 3));
    return { outline: [tip, left, notch, right], fill: [tip, left, notch], label: add(c, mul(u, S / 2 + S * 0.35)), rot: d - Math.PI / 2 };
  }

  function* NORTHARROW(api) {
    const c = yield req('point', 'Specify centre of north arrow');
    if (!isPt(c)) return;
    const S = num(yield req('distance', `Size <${fx(tH(api) * 8, 1)}>`, { base: c, default: tH(api) * 8 }), tH(api) * 8);
    const a = yield req('angle', 'Direction of north <90>', { base: c, default: 90 });
    const g = northArrow(c, S, num(a, 90)), L = layer(api, 'C-ANNO');
    api.add(pline(L, g.outline, true));
    api.add(solid(L, g.fill));
    const h = S / 4;
    api.add(text(L, P(g.label.x + Math.sin(g.rot) * h / 2, g.label.y - Math.cos(g.rot) * h / 2), h, 'N', 'center', g.rot));
    api.log('North arrow.');
  }

  function* SCALEBAR(api) {
    const p = yield req('point', 'Specify lower-left corner of the scale bar');
    if (!isPt(p)) return;
    const L0 = num(yield req('distance', 'Length of one division in drawing units <10>', { base: p, default: 10 }), 10);
    const n = Math.round(num(yield req('number', 'Number of divisions <5>', { default: 5 }), 5));
    const uR = yield req('string', 'Unit label <m>', { default: 'm' });
    const unit = typeof uR === 'string' && uR.trim() ? uR.trim() : 'm';
    if (!(L0 > 0 && n >= 1 && n <= 50)) { api.log('Use a positive division length and 1 to 50 divisions.'); return; }
    const h = tH(api), H = h * 0.8, L = layer(api, 'C-ANNO');
    for (let i = 0; i < n; i++) {
      const x0 = p.x + i * L0, R = [P(x0, p.y), P(x0 + L0, p.y), P(x0 + L0, p.y + H), P(x0, p.y + H)];
      api.add(pline(L, R, true));
      if (i % 2 === 0) api.add(solid(L, R));
    }
    for (let i = 0; i <= n; i++) {
      const v = +(i * L0).toFixed(6);
      api.add(text(L, P(p.x + i * L0, p.y - h * 1.5), h, i === n ? `${v} ${unit}` : v, i === n ? 'left' : 'center'));
    }
    api.log(`Scale bar ${n} × ${fx(L0, 3)} ${unit}.`);
  }

  /* 1020 -> "1+020", 12.5 -> "0+012.5" */
  const chainageText = (c) => {
    const mm = Math.round(c * 1000) / 1000, k = Math.floor(mm / 1000 + 1e-9), m = Math.round((mm - k * 1000) * 1000) / 1000;
    const ip = Math.floor(m + 1e-9), fr = Math.round((m - ip) * 1000) / 1000;
    return `${k}+${String(ip).padStart(3, '0')}${fr > 0 ? fr.toFixed(3).replace(/0+$/, '').slice(1) : ''}`;
  };
  /* stations every `step` along a polyline path: [{ p, ang, ch }] */
  function stations(pts, step, start = 0) {
    const out = [];
    let acc = 0, next = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1], L = Math.hypot(b.x - a.x, b.y - a.y), ang = Math.atan2(b.y - a.y, b.x - a.x);
      while (next <= acc + L + 1e-9) {
        const t = L > 0 ? (next - acc) / L : 0;
        out.push({ p: P(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t), ang, ch: start + next });
        next += step;
        if (out.length > 5000) return out;
      }
      acc += L;
    }
    return out;
  }

  function* CHAINAGE(api) {
    const r = yield req('entity', 'Select the alignment (line or polyline)');
    if (!r || !r.id) return;
    const e = api.get(r.id);
    let pts = null;
    if (e && e.type === 'line') pts = [P(e.x1, e.y1), P(e.x2, e.y2)];
    else if (e && e.type === 'pline' && e.pts && e.pts.length >= 2) pts = e.closed ? [...e.pts, e.pts[0]] : e.pts;
    if (!pts) { api.log('Select a line or a polyline.'); return; }
    const step = num(yield req('distance', 'Interval <20>', { default: 20 }), 20);
    const st = num(yield req('number', 'Chainage at the start <0>', { default: 0 }), 0);
    if (!(step > 0)) return;
    const list = stations(pts, step, st);
    if (e.type === 'pline' && (e.bulges || []).some((b) => b)) api.log('Arc segments are measured along their chords.');
    const h = tH(api) * 0.8, L = layer(api, 'C-ANNO');
    for (const s of list) {
      const n = P(-Math.sin(s.ang), Math.cos(s.ang));
      api.add(line(L, add(s.p, mul(n, -h)), add(s.p, mul(n, h))));
      const rot = readable(s.ang + Math.PI / 2), tp = add(s.p, mul(n, h * 1.3));
      api.add(text(L, P(tp.x + Math.sin(rot) * h / 2, tp.y - Math.cos(rot) * h / 2), h, chainageText(s.ch), Math.abs(rot - (s.ang + Math.PI / 2)) < 1e-6 ? 'left' : 'right', rot));
    }
    api.log(`${list.length} stations, ${chainageText(st)} to ${chainageText(list.length ? list[list.length - 1].ch : st)}.`);
  }

  /* ============================== register ============================== */
  const DEFS = {
    LADDER: [LADDER, 'Electrical: ladder diagram with rails, rungs and rung numbers'],
    ESYM: [ESYM, 'Electrical: insert a schematic symbol (contact, coil, fuse, motor ...) with a device tag'],
    WIRE: [WIRE, 'Electrical: draw a wire with an automatic wire number'],
    WIRENUM: [WIRENUM, 'Electrical: renumber wire numbers top to bottom'],
    GEAR: [GEAR, 'Mechanical: involute spur gear from module, teeth and pressure angle'],
    SHAFT: [SHAFT, 'Mechanical: stepped shaft from diameters and lengths'],
    SURFSYM: [SURFSYM, 'Mechanical: surface texture (roughness) symbol'],
    WELDSYM: [WELDSYM, 'Mechanical: weld symbol with arrow and reference line'],
    BALLOON: [BALLOON, 'Mechanical: numbered part balloon with leader'],
    GRIDLINES: [GRIDLINES, 'Civil: structural grid lines with numbered and lettered bubbles'],
    LEVELMARK: [LEVELMARK, 'Civil: spot level symbol with value'],
    SLOPELABEL: [SLOPELABEL, 'Civil: slope between two levels as % and 1:n, arrow downhill'],
    COORDLABEL: [COORDLABEL, 'Civil: easting / northing label with leader'],
    NORTHARROW: [NORTHARROW, 'Civil: north arrow'],
    SCALEBAR: [SCALEBAR, 'Civil: graphic scale bar'],
    CHAINAGE: [CHAINAGE, 'Civil: chainage (station) ticks and labels along a line or polyline'],
  };
  /* names are checked against the other modules by tests/disciplines.test.js (no clashes) */
  if (typeof Commands !== 'undefined') {
    Object.assign(Commands.defs, {
    LADDER: [LADDER, 'Electrical: ladder diagram with rails, rungs and rung numbers'],
    ESYM: [ESYM, 'Electrical: insert a schematic symbol (contact, coil, fuse, motor ...) with a device tag'],
    WIRE: [WIRE, 'Electrical: draw a wire with an automatic wire number'],
    WIRENUM: [WIRENUM, 'Electrical: renumber wire numbers top to bottom'],
    GEAR: [GEAR, 'Mechanical: involute spur gear from module, teeth and pressure angle'],
    SHAFT: [SHAFT, 'Mechanical: stepped shaft from diameters and lengths'],
    SURFSYM: [SURFSYM, 'Mechanical: surface texture (roughness) symbol'],
    WELDSYM: [WELDSYM, 'Mechanical: weld symbol with arrow and reference line'],
    BALLOON: [BALLOON, 'Mechanical: numbered part balloon with leader'],
    GRIDLINES: [GRIDLINES, 'Civil: structural grid lines with numbered and lettered bubbles'],
    LEVELMARK: [LEVELMARK, 'Civil: spot level symbol with value'],
    SLOPELABEL: [SLOPELABEL, 'Civil: slope between two levels as % and 1:n, arrow downhill'],
    COORDLABEL: [COORDLABEL, 'Civil: easting / northing label with leader'],
    NORTHARROW: [NORTHARROW, 'Civil: north arrow'],
    SCALEBAR: [SCALEBAR, 'Civil: graphic scale bar'],
    CHAINAGE: [CHAINAGE, 'Civil: chainage (station) ticks and labels along a line or polyline'],
    });
    Object.assign(Commands.aliases, { WN: 'WIRENUM', BAL: 'BALLOON', NA: 'NORTHARROW', CHN: 'CHAINAGE' });
  }
  return { DEFS, SYMBOLS, symbolBlock, nextTag, nextWire, wireLabel, gearOutline, parseShaft, shaftGeometry, weldGlyph, nextBalloon,
    spacings, gridGeometry, gridLetter, grade, gradeText, northArrow, stations, chainageText, readable };
})();
if (typeof window !== 'undefined') window.CadoraDisciplines = CadoraDisciplines;
if (typeof module !== 'undefined') module.exports = CadoraDisciplines;
