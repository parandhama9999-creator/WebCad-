// Copyright (C) 2026 Parandhama. All Rights Reserved. Commercial software — see LICENSE.
/* Cadora — compact Text-to-Drawing DSL.
 * The model emits one short feature per line. This module parses, validates and builds every
 * coordinate deterministically. 2D entities use the existing cad.* API; 3D uses the OpenCascade
 * (replicad) kernel when it is loaded, with the existing CSG mesh path as a fallback.
 * No browser globals are touched at load time, so the parser and builder run under node. */
'use strict';

(() => {
  const TAU = Math.PI * 2;
  const EPS = 1e-7;
  const TOL = 1e-6;
  const DEG = Math.PI / 180;

  /* The only feature descriptions the model sees. Keep this near 250 tokens. */
  const SYSTEM_PROMPT = `You output Cadora DSL only. One feature per line, short keys, no prose, no markdown. Never compute coordinates; state dimensions only. If a critical dimension is missing, output only Q "<question>".
U mm|m|in
P line x1= y1= x2= y2=
P rect w= h= [at=x,y] [r=]
P circle d=|r= [at=x,y]
P slot l= w= [at=x,y] [a=]
P poly n= r= [at=x,y] [a=]
H polar n= d= pcd= [at=x,y] [a=]
H grid rows= cols= d= dx= dy= [at=x,y]
H linear n= d= dx= [at=x,y] [a=]
F r=
C d=
M axis=x|y
O d=
E h=
R a= [axis=x|y]
B union|subtract|intersect a= b=
T flange od= bore= n= d= pcd=
T plate w= h= n= d= [m=]
T lbracket w= h= t= [n=] [d=]
T shaft d1= l1= d2= l2=
T gasket od= id= t= [n=] [d=] [pcd=]
T room w= d= [wall=] [door=] [window=]
A "..."
Q "..."
X
Templates and their parameter keys are listed above. Put one short assumption per A line and end with X.
Examples:
P rect w=200 h=120 r=10
H grid rows=2 cols=2 d=12 dx=170 dy=90 at=15,15
T flange od=150 bore=60 n=6 d=11 pcd=120`;

  const TEMPLATES = {
    flange: { keys: ['od', 'bore', 'n', 'd', 'pcd'], required: ['od', 'bore', 'n', 'd', 'pcd'] },
    plate: { keys: ['w', 'h', 'n', 'd', 'm'], required: ['w', 'h', 'n', 'd'] },
    lbracket: { keys: ['w', 'h', 't', 'n', 'd'], required: ['w', 'h', 't'] },
    shaft: { keys: ['d1', 'l1', 'd2', 'l2'], required: ['d1', 'l1', 'd2', 'l2'] },
    gasket: { keys: ['od', 'id', 't', 'n', 'd', 'pcd'], required: ['od', 'id', 't'] },
    room: { keys: ['w', 'd', 'wall', 'door', 'window'], required: ['w', 'd'] },
  };

  const OPS = ['U', 'P', 'H', 'F', 'C', 'M', 'O', 'E', 'R', 'B', 'T', 'A', 'Q', 'X'];
  const P_SUB = ['line', 'rect', 'circle', 'slot', 'poly'];
  const H_SUB = ['polar', 'grid', 'linear'];
  const KEYS = {
    U: [], X: [], A: [], Q: [],
    line: ['x1', 'y1', 'x2', 'y2'],
    rect: ['w', 'h', 'at', 'r'],
    circle: ['d', 'r', 'at'],
    slot: ['l', 'w', 'at', 'a'],
    poly: ['n', 'r', 'at', 'a'],
    polar: ['n', 'd', 'pcd', 'at', 'a'],
    grid: ['rows', 'cols', 'd', 'dx', 'dy', 'at'],
    linear: ['n', 'd', 'dx', 'at', 'a'],
    F: ['r'], C: ['d'], M: ['axis'], O: ['d'], E: ['h'], R: ['a', 'axis'], B: ['a', 'b'],
  };

  /* ---------------- small helpers ---------------- */
  const isNum = (v) => typeof v === 'number' && isFinite(v);
  const num = (v) => {
    if (typeof v === 'number') return isNum(v) ? v : null;
    if (typeof v !== 'string' || !v.trim()) return null;
    const n = Number(v);
    return isFinite(n) ? n : null;
  };
  const r6 = (v) => Math.round(v * 1e6) / 1e6;
  const P = (x, y) => ({ x, y });
  const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y });
  const add = (a, b) => ({ x: a.x + b.x, y: a.y + b.y });
  const mul = (a, s) => ({ x: a.x * s, y: a.y * s });
  const len = (a) => Math.hypot(a.x, a.y);
  const unit = (a) => { const l = len(a) || 1; return { x: a.x / l, y: a.y / l }; };
  const rot = (p, a) => ({ x: p.x * Math.cos(a) - p.y * Math.sin(a), y: p.x * Math.sin(a) + p.y * Math.cos(a) });
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const cleanLayer = (s) => (String(s || '0').replace(/[<>/\\":;?*|=,]/g, '_').trim().slice(0, 60) || '0');

  function parseKV(rest) {
    const out = {};
    const s = String(rest || '').trim();
    if (!s) return out;
    let i = 0;
    while (i < s.length) {
      while (i < s.length && /\s/.test(s[i])) i++;
      if (i >= s.length) break;
      const m = /^([a-zA-Z][\w]*)=("[^"]*"|'[^']*'|[^\s]+)/.exec(s.slice(i));
      if (!m) throw new Error(`unexpected token near "${s.slice(i, i + 16)}"`);
      const k = m[1].toLowerCase();
      let v = m[2];
      if ((v[0] === '"' && v[v.length - 1] === '"') || (v[0] === "'" && v[v.length - 1] === "'")) v = v.slice(1, -1);
      out[k] = v;
      i += m[0].length;
    }
    return out;
  }

  function parseAt(v) {
    if (v == null) return P(0, 0);
    const m = /^([-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?),([-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?)$/i.exec(String(v).trim());
    if (!m) throw new Error(`at= must be x,y (got "${v}")`);
    return P(Number(m[1]), Number(m[2]));
  }

  function reqNum(kv, key, what, positive) {
    if (!(key in kv)) throw new Error(`${what}: missing ${key}=`);
    const v = num(kv[key]);
    if (v == null) throw new Error(`${what}: ${key}= must be a number (got "${kv[key]}")`);
    if (positive && !(v > 0)) throw new Error(`${what}: ${key}= must be greater than 0 (got ${v})`);
    return v;
  }
  function optNum(kv, key, what) {
    if (!(key in kv)) return null;
    const v = num(kv[key]);
    if (v == null) throw new Error(`${what}: ${key}= must be a number (got "${kv[key]}")`);
    return v;
  }
  function unknownKeys(kv, allowed, what) {
    for (const k of Object.keys(kv)) if (!allowed.includes(k)) throw new Error(`${what}: unknown key "${k}"`);
  }

  function parseLine(raw) {
    const line = String(raw || '').trim();
    if (!line || line.startsWith(';') || line.startsWith('#')) return null;
    let m;
    if ((m = /^([AQ])\s+(?:"([^"]*)"|'([^']*)')\s*$/.exec(line))) return { op: m[1], text: m[2] != null ? m[2] : m[3] };
    if ((m = /^U\s+(mm|m|in)\s*$/i.exec(line))) return { op: 'U', units: m[1].toLowerCase() };
    if (/^X\s*$/i.test(line)) return { op: 'X' };
    if ((m = /^P\s+([a-z]+)\b(.*)$/i.exec(line))) {
      const sub = m[1].toLowerCase();
      if (!P_SUB.includes(sub)) throw new Error(`P: unknown profile "${m[1]}" (use ${P_SUB.join(', ')})`);
      const kv = parseKV(m[2]);
      unknownKeys(kv, KEYS[sub], `P ${sub}`);
      return { op: 'P', sub, kv };
    }
    if ((m = /^H\s+([a-z]+)\b(.*)$/i.exec(line))) {
      const sub = m[1].toLowerCase();
      if (!H_SUB.includes(sub)) throw new Error(`H: unknown pattern "${m[1]}" (use ${H_SUB.join(', ')})`);
      const kv = parseKV(m[2]);
      unknownKeys(kv, KEYS[sub], `H ${sub}`);
      return { op: 'H', sub, kv };
    }
    if ((m = /^B\s+(union|subtract|intersect)\b(.*)$/i.exec(line))) {
      const kv = parseKV(m[2]);
      unknownKeys(kv, KEYS.B, 'B');
      return { op: 'B', mode: m[1].toLowerCase(), kv };
    }
    if ((m = /^T\s+([a-z][a-z0-9_-]*)\b(.*)$/i.exec(line))) {
      const name = m[1].toLowerCase();
      if (!TEMPLATES[name]) throw new Error(`T: unknown template "${m[1]}" (use ${Object.keys(TEMPLATES).join(', ')})`);
      const kv = parseKV(m[2]);
      unknownKeys(kv, TEMPLATES[name].keys, `T ${name}`);
      return { op: 'T', name, kv };
    }
    if ((m = /^([FCMOER])\b(.*)$/i.exec(line))) {
      const op = m[1].toUpperCase();
      const kv = parseKV(m[2]);
      unknownKeys(kv, KEYS[op], op);
      return { op, kv };
    }
    throw new Error(`unknown feature "${line.slice(0, 40)}"`);
  }

  function parse(text) {
    const lines = String(text == null ? '' : text).replace(/\r/g, '').split('\n');
    const commands = [], errors = [];
    lines.forEach((line, i) => {
      try {
        const c = parseLine(line);
        if (c) { c.line = i + 1; commands.push(c); }
      } catch (e) {
        errors.push(`line ${i + 1}: ${e.message}`);
      }
    });
    if (!commands.length && !errors.length) errors.push('the reply contained no DSL features');
    return { ok: errors.length === 0, commands, errors, lines };
  }

  /* ---------------- geometry primitives ---------------- */
  function closedPline(pts, bulges, layer) {
    const e = { type: 'pline', layer: cleanLayer(layer || 'OUTLINE'), closed: true, pts: pts.map((p) => P(r6(p.x), r6(p.y))) };
    if (bulges && bulges.some((b) => Math.abs(b || 0) > 1e-12)) e.bulges = bulges.map((b) => r6(b || 0));
    return e;
  }
  function lineEnt(a, b, layer) { return { type: 'line', layer: cleanLayer(layer || 'OUTLINE'), x1: r6(a.x), y1: r6(a.y), x2: r6(b.x), y2: r6(b.y) }; }
  function circleEnt(c, r, layer) { return { type: 'circle', layer: cleanLayer(layer || 'OUTLINE'), cx: r6(c.x), cy: r6(c.y), r: r6(r) }; }
  function arcEnt(c, r, a1, a2, layer) { return { type: 'arc', layer: cleanLayer(layer || 'OUTLINE'), cx: r6(c.x), cy: r6(c.y), r: r6(r), a1, a2 }; }

  /* Drop zero-length segments that a rounded rectangle produces when its radius reaches
     half of the smaller side, so the closed polyline never repeats a vertex. */
  function dedupeClosed(pts, bulges) {
    const n = pts.length;
    if (n < 2) return { pts: pts.slice(), bulges: (bulges || []).slice() };
    const segs = [];
    for (let i = 0; i < n; i++) {
      const a = pts[i], b = pts[(i + 1) % n];
      segs.push({ a: P(a.x, a.y), b: P(b.x, b.y), bulge: bulges ? (bulges[i] || 0) : 0 });
    }
    const out = [];
    let carry = 0;
    for (const s of segs) {
      if (dist(s.a, s.b) < EPS) { carry += s.bulge; continue; }
      out.push({ a: s.a, b: s.b, bulge: s.bulge + carry });
      carry = 0;
    }
    if (carry && out.length) out[out.length - 1].bulge += carry;
    if (out.length < 2) return { pts: pts.slice(), bulges: (bulges || []).slice() };
    const np = [out[0].a], nb = [];
    for (const s of out) { np.push(s.b); nb.push(s.bulge); }
    np.pop();
    return { pts: np, bulges: nb };
  }

  function rectPart(x, y, w, h, radius, layer) {
    if (radius > EPS) {
      const r = Math.min(radius, w / 2, h / 2);
      const rawPts = [P(x + r, y), P(x + w - r, y), P(x + w, y + r), P(x + w, y + h - r), P(x + w - r, y + h), P(x + r, y + h), P(x, y + h - r), P(x, y + r)];
      const b = Math.tan(Math.PI / 8);
      const clean = dedupeClosed(rawPts, [0, b, 0, b, 0, b, 0, b]);
      return { entities: [closedPline(clean.pts, clean.bulges, layer)], profile: { type: 'rect', x, y, w, h, r } };
    }
    const p = [P(x, y), P(x + w, y), P(x + w, y + h), P(x, y + h)];
    return { entities: [closedPline(p, null, layer)], profile: { type: 'rect', x, y, w, h, r: 0 } };
  }

  function circlePart(c, r, layer) {
    return { entities: [circleEnt(c, r, layer)], profile: { type: 'circle', cx: c.x, cy: c.y, r } };
  }

  function slotPart(c, l, w, angleDeg, layer) {
    /* A slot whose length is no longer than its width is a circle; emitting the four
       corner points would produce a degenerate polyline. */
    if (l <= w + EPS) return circlePart(c, w / 2, layer);
    const s = (l - w) / 2, hw = w / 2, a = angleDeg * DEG;
    const local = [P(-s, -hw), P(s, -hw), P(s, hw), P(-s, hw)];
    const pts = local.map((p) => add(c, rot(p, a)));
    return { entities: [closedPline(pts, [0, 1, 0, 1], layer)], profile: { type: 'slot', cx: c.x, cy: c.y, l, w, a: angleDeg } };
  }

  function polygonPart(c, n, r, startDeg, layer) {
    const pts = [];
    for (let i = 0; i < n; i++) pts.push(add(c, rot(P(r, 0), startDeg * DEG + i * TAU / n)));
    return { entities: [closedPline(pts, null, layer)], profile: { type: 'poly', cx: c.x, cy: c.y, n, r, a: startDeg } };
  }

  function holeEntities(centres, d, layer) {
    const r = d / 2;
    return centres.map((c) => circleEnt(c, r, layer || 'HOLES'));
  }

  function polarCentres(n, pcd, c, startDeg) {
    const out = [], r = pcd / 2;
    for (let i = 0; i < n; i++) out.push(add(c, rot(P(r, 0), (startDeg + (i * 360) / n) * DEG)));
    return out;
  }
  function gridCentres(rows, cols, dx, dy, c) {
    const out = [];
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) out.push(P(c.x + i * dx, c.y + j * dy));
    return out;
  }
  function linearCentres(n, dx, c, angleDeg) {
    const out = [], u = rot(P(dx, 0), angleDeg * DEG);
    for (let i = 0; i < n; i++) out.push(add(c, mul(u, i)));
    return out;
  }

  /* ---------------- profile edits ---------------- */
  function polyPoints(e) {
    if (!e) return [];
    if (e.type === 'pline') return (e.pts || []).map((p) => (Array.isArray(p) ? P(p[0], p[1]) : P(p.x, p.y)));
    return [];
  }
  function isClosed(e) { return !!e && (e.type === 'circle' || (e.type === 'pline' && e.closed)); }

  function areaOfEnt(e) {
    if (!e) return 0;
    if (e.type === 'circle') return Math.PI * e.r * e.r;
    if (e.type !== 'pline') return 0;
    let pts = polyPoints(e);
    if (pts.length < 3) return 0;
    let a = 0;
    for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; a += p.x * q.y - q.x * p.y; }
    return Math.abs(a) / 2;
  }

  function filletProfile(e, r) {
    if (!e || e.type !== 'pline' || !e.closed) throw new Error('F: the previous profile must be a closed polyline (rect, slot or poly)');
    const pts = polyPoints(e);
    const n = pts.length;
    if (n < 3) throw new Error('F: the previous profile has too few vertices');
    // signed area decides orientation; make the working loop CCW
    let area = 0;
    for (let i = 0; i < n; i++) { const p = pts[i], q = pts[(i + 1) % n]; area += p.x * q.y - q.x * p.y; }
    const loop = area >= 0 ? pts.slice() : pts.slice().reverse();
    const outPts = [], outB = [];
    for (let i = 0; i < loop.length; i++) {
      const p = loop[i], a = loop[(i - 1 + loop.length) % loop.length], b = loop[(i + 1) % loop.length];
      const u = unit(sub(p, a)), v = unit(sub(b, p));
      const theta = Math.acos(Math.max(-1, Math.min(1, u.x * v.x + u.y * v.y))); // interior angle
      if (theta < 1e-6 || Math.abs(theta - Math.PI) < 1e-6) { outPts.push(p); outB.push(0); continue; }
      const turn = Math.PI - theta;
      let t = r / Math.tan(theta / 2);
      const maxT = Math.min(dist(a, p), dist(p, b)) / 2;
      t = Math.min(t, maxT);
      const rr = t * Math.tan(theta / 2);
      const pIn = sub(p, mul(u, t)), pOut = add(p, mul(v, t));
      outPts.push(pIn); outB.push(Math.tan(turn / 4));
      outPts.push(pOut); outB.push(0);
    }
    return closedPline(outPts, outB, e.layer);
  }

  function chamferProfile(e, d) {
    if (!e || e.type !== 'pline' || !e.closed) throw new Error('C: the previous profile must be a closed polyline (rect, slot or poly)');
    const pts = polyPoints(e);
    const n = pts.length;
    let area = 0;
    for (let i = 0; i < n; i++) { const p = pts[i], q = pts[(i + 1) % n]; area += p.x * q.y - q.x * p.y; }
    const loop = area >= 0 ? pts.slice() : pts.slice().reverse();
    const out = [];
    for (let i = 0; i < loop.length; i++) {
      const p = loop[i], a = loop[(i - 1 + loop.length) % loop.length], b = loop[(i + 1) % loop.length];
      const u = unit(sub(p, a)), v = unit(sub(b, p));
      const t = Math.min(d, dist(a, p) / 2, dist(p, b) / 2);
      out.push(sub(p, mul(u, t)), add(p, mul(v, t)));
    }
    return closedPline(out, null, e.layer);
  }

  function offsetProfile(e, d) {
    if (!e) throw new Error('O: there is no previous profile');
    if (e.type === 'circle') {
      const r = e.r + d;
      if (!(r > 0)) throw new Error('O: the offset would remove the circle');
      return circleEnt(P(e.cx, e.cy), r, e.layer);
    }
    if (e.type !== 'pline' || !e.closed) throw new Error('O: the previous profile must be closed');
    let pts = polyPoints(e);
    const n = pts.length;
    let area = 0;
    for (let i = 0; i < n; i++) { const p = pts[i], q = pts[(i + 1) % n]; area += p.x * q.y - q.x * p.y; }
    const ccw = area >= 0;
    if (!ccw) pts = pts.slice().reverse();
    const lines = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      const u = unit(sub(b, a));
      const nrm = { x: u.y, y: -u.x }; // outward for CCW
      lines.push({ a: add(a, mul(nrm, d)), b: add(b, mul(nrm, d)) });
    }
    const out = [];
    for (let i = 0; i < lines.length; i++) {
      const l1 = lines[(i - 1 + lines.length) % lines.length], l2 = lines[i];
      const d1 = sub(l1.b, l1.a), d2 = sub(l2.b, l2.a);
      const den = d1.x * d2.y - d1.y * d2.x;
      if (Math.abs(den) < 1e-12) out.push(l2.a);
      else {
        const t = ((l2.a.x - l1.a.x) * d2.y - (l2.a.y - l1.a.y) * d2.x) / den;
        out.push(add(l1.a, mul(d1, t)));
      }
    }
    return closedPline(ccw ? out : out.reverse(), null, e.layer);
  }

  function mirrorEntity(e, axis) {
    const t = Object.assign({}, e);
    const mx = axis === 'y' ? -1 : 1, my = axis === 'x' ? -1 : 1;
    if (e.type === 'line') Object.assign(t, { x1: e.x1 * mx, y1: e.y1 * my, x2: e.x2 * mx, y2: e.y2 * my });
    else if (e.type === 'circle') Object.assign(t, { cx: e.cx * mx, cy: e.cy * my });
    else if (e.type === 'arc') { Object.assign(t, { cx: e.cx * mx, cy: e.cy * my }); t.a1 = axis === 'x' ? -e.a1 : Math.PI - e.a1; t.a2 = axis === 'x' ? -e.a2 : Math.PI - e.a2; }
    else if (e.type === 'pline') {
      t.pts = polyPoints(e).map((p) => P(p.x * mx, p.y * my));
      if (axis === 'x') t.pts.reverse(); else t.pts.reverse();
      if (e.bulges) t.bulges = e.bulges.slice().reverse().map((b) => -b);
    } else if (e.type === 'text') Object.assign(t, { x: e.x * mx, y: e.y * my });
    return t;
  }

  function flattenPline(e, arcSegments = 16) {
    const pts = polyPoints(e);
    if (!e || !e.bulges || !e.bulges.some((b) => Math.abs(b || 0) > 1e-12)) return pts;
    const out = [];
    const n = pts.length;
    for (let i = 0; i < n; i++) {
      const a = pts[i], b = pts[(i + 1) % n], bul = e.bulges[i] || 0;
      out.push(a);
      if (Math.abs(bul) < 1e-12 || dist(a, b) < 1e-9) continue;
      const sweep = 4 * Math.atan(bul);
      const chord = dist(a, b);
      const rr = chord / (2 * Math.sin(Math.abs(sweep) / 2));
      const mid = P((a.x + b.x) / 2, (a.y + b.y) / 2);
      const u = unit(sub(b, a));
      const nrm = { x: -u.y, y: u.x };
      const h = Math.sqrt(Math.max(0, rr * rr - (chord / 2) * (chord / 2)));
      const sign = sweep > 0 ? 1 : -1;
      const c = add(mid, mul(nrm, sign * h));
      const a0 = Math.atan2(a.y - c.y, a.x - c.x);
      const steps = Math.max(2, Math.ceil(Math.abs(sweep) / (Math.PI / arcSegments)));
      for (let k = 1; k < steps; k++) { const ang = a0 + (sweep * k) / steps; out.push(P(c.x + rr * Math.cos(ang), c.y + rr * Math.sin(ang))); }
    }
    return out;
  }
  const CLOSE_MARK = true;
  void CLOSE_MARK;

  /* ---------------- templates ---------------- */
  function templateFlange(p) {
    const od = num(p.od), bore = num(p.bore), n = num(p.n), d = num(p.d), pcd = num(p.pcd);
    const entities = [], parts = [];
    const o = circlePart(P(0, 0), od / 2, 'OUTLINE');
    parts.push({ kind: 'outline', ...o });
    parts.push({ kind: 'bore', entities: [circleEnt(P(0, 0), bore / 2, 'BORE')] });
    const centres = polarCentres(n, pcd, P(0, 0), 0);
    parts.push({ kind: 'holes', entities: holeEntities(centres, d, 'HOLES') });
    for (const part of parts) entities.push(...part.entities);
    return {
      parts: parts,
      entities,
      expected: [{ what: 'bbox', w: od, h: od }, { what: 'holes', count: n, d }, { what: 'pcd', value: pcd }],
      assumptions: [`${n} × Ø${d} holes on a Ø${pcd} pitch circle`, `bore Ø${bore}`],
    };
  }

  function templatePlate(p) {
    const w = num(p.w), h = num(p.h), n = Math.round(num(p.n)), d = num(p.d), m = p.m == null ? 15 : num(p.m);
    const cols = Math.max(1, Math.ceil(Math.sqrt(n)));
    const rows = Math.max(1, Math.ceil(n / cols));
    const dx = cols > 1 ? (w - 2 * m) / (cols - 1) : 0;
    const dy = rows > 1 ? (h - 2 * m) / (rows - 1) : 0;
    const centres = [];
    for (let i = 0; i < n; i++) { const c = i % cols, rr = Math.floor(i / cols); centres.push(P(m + c * dx, m + rr * dy)); }
    const parts = [{ kind: 'outline', ...rectPart(0, 0, w, h, 0, 'OUTLINE') }, { kind: 'holes', entities: holeEntities(centres, d, 'HOLES') }];
    return {
      parts,
      entities: parts.flatMap((x) => x.entities),
      expected: [{ what: 'bbox', w, h }, { what: 'holes', count: n, d }],
      assumptions: [`${n} × Ø${d} holes, ${m} from the edges`],
    };
  }

  function templateLBracket(p) {
    const w = num(p.w), h = num(p.h), t = num(p.t), n = p.n == null ? 0 : Math.round(num(p.n)), d = p.d == null ? 0 : num(p.d);
    if (!(t < Math.min(w, h))) throw new Error('T lbracket: t= must be smaller than both w= and h=');
    const pts = [P(0, 0), P(w, 0), P(w, t), P(t, t), P(t, h), P(0, h)];
    const parts = [{ kind: 'outline', entities: [closedPline(pts, null, 'OUTLINE')], profile: { type: 'poly', pts } }];
    const centres = [];
    if (n > 0 && d > 0) {
      const half = Math.ceil(n / 2);
      const usableX = w - t - 2 * d, usableY = h - t - 2 * d;
      for (let i = 0; i < half; i++) {
        const x = t + d + (usableX > 0 ? (usableX * (half === 1 ? 0.5 : i / (half - 1))) : 0);
        centres.push(P(x, t / 2));
      }
      for (let i = half; i < n; i++) {
        const j = i - half, cnt = n - half;
        const y = t + d + (usableY > 0 ? (usableY * (cnt === 1 ? 0.5 : j / (cnt - 1))) : 0);
        centres.push(P(t / 2, y));
      }
      parts.push({ kind: 'holes', entities: holeEntities(centres, d, 'HOLES') });
    }
    return {
      parts,
      entities: parts.flatMap((x) => x.entities),
      expected: [{ what: 'bbox', w, h }, ...(n > 0 ? [{ what: 'holes', count: n, d }] : [])],
      assumptions: [`L profile ${w} × ${h}, leg thickness ${t}`],
    };
  }

  function templateShaft(p) {
    const d1 = num(p.d1), l1 = num(p.l1), d2 = num(p.d2), l2 = num(p.l2);
    const pts = [P(0, 0), P(0, d1 / 2), P(l1, d1 / 2), P(l1, d2 / 2), P(l1 + l2, d2 / 2), P(l1 + l2, 0)];
    const prof = closedPline(pts, null, 'PROFILE');
    const profile = { type: 'poly', pts };
    const length = l1 + l2;
    const v1 = Math.PI * (d1 / 2) ** 2 * l1, v2 = Math.PI * (d2 / 2) ** 2 * l2;
    return {
      parts: [{ kind: 'outline', entities: [prof], profile }],
      entities: [prof],
      solids: [{ kind: 'revolve', profile: prof, profileMeta: profile, angle: 360, axis: 'x', layer: 'SOLID' }],
      expected: [{ what: 'length', value: length }, { what: 'diameters', max: Math.max(d1, d2) }, { what: 'volume', value: v1 + v2, tol: 0.01 }],
      assumptions: [`stepped shaft Ø${d1} × ${l1} and Ø${d2} × ${l2}, revolved 360°`],
      volume: v1 + v2,
    };
  }

  function templateGasket(p) {
    const od = num(p.od), id = num(p.id), t = num(p.t);
    const n = p.n == null ? 0 : Math.round(num(p.n)), d = p.d == null ? 0 : num(p.d), pcd = p.pcd == null ? 0 : num(p.pcd);
    const parts = [{ kind: 'outline', ...circlePart(P(0, 0), od / 2, 'OUTLINE') }];
    parts.push({ kind: 'bore', entities: [circleEnt(P(0, 0), id / 2, 'BORE')] });
    const centres = n > 0 ? polarCentres(n, pcd, P(0, 0), 0) : [];
    if (n > 0) parts.push({ kind: 'holes', entities: holeEntities(centres, d, 'HOLES') });
    const outer = circleEnt(P(0, 0), od / 2, 'OUTLINE');
    const volume = Math.PI / 4 * (od * od - id * id) * t - (n > 0 ? Math.PI / 4 * d * d * t * n : 0);
    return {
      parts,
      entities: parts.flatMap((x) => x.entities),
      solids: [{ kind: 'extrude', profile: outer, h: t, holes: [circleEnt(P(0, 0), id / 2, 'BORE')].concat(holeEntities(centres, d, 'HOLES')), layer: 'SOLID' }],
      expected: [{ what: 'bbox', w: od, h: od }, { what: 'holes', count: n, d }, ...(n > 0 && pcd > 0 ? [{ what: 'pcd', value: pcd }] : []), { what: 'volume', value: volume, tol: 0.01 }],
      assumptions: [`gasket ${t} thick, Ø${od} outside, Ø${id} inside`],
      volume,
    };
  }

  function templateRoom(p) {
    const w = num(p.w), d = num(p.d), wall = p.wall == null ? 100 : num(p.wall), door = p.door == null ? 900 : num(p.door), win = p.window == null ? 1200 : num(p.window);
    if (!(2 * wall < Math.min(w, d))) throw new Error('T room: wall= must be less than half the room');
    if (!(door > 0 && door < w - 2 * wall)) throw new Error('T room: door= must fit in the bottom wall');
    if (!(win > 0 && win < w - 2 * wall)) throw new Error('T room: window= must fit in the top wall');
    const parts = [];
    const x0 = (w - door) / 2, x1 = x0 + door;
    const wx0 = (w - win) / 2, wx1 = wx0 + win;
    // bottom wall with a door gap
    if (x0 > 0) parts.push({ kind: 'wall', ...rectPart(0, 0, x0, wall, 0, 'WALLS') });
    if (x1 < w) parts.push({ kind: 'wall', ...rectPart(x1, 0, w - x1, wall, 0, 'WALLS') });
    // top wall with a window gap
    if (wx0 > 0) parts.push({ kind: 'wall', ...rectPart(0, d - wall, wx0, wall, 0, 'WALLS') });
    if (wx1 < w) parts.push({ kind: 'wall', ...rectPart(wx1, d - wall, w - wx1, wall, 0, 'WALLS') });
    // side walls between the two horizontal bands
    parts.push({ kind: 'wall', ...rectPart(0, wall, wall, d - 2 * wall, 0, 'WALLS') });
    parts.push({ kind: 'wall', ...rectPart(w - wall, wall, wall, d - 2 * wall, 0, 'WALLS') });
    // door leaf and swing (inside the room)
    parts.push({ kind: 'door', entities: [lineEnt(P(x0, wall), P(x0, wall + door), 'DOORS')] });
    parts.push({ kind: 'door', entities: [arcEnt(P(x0, wall), door, 0, Math.PI / 2, 'DOORS')] });
    // window glazing lines across the wall thickness
    parts.push({ kind: 'window', entities: [lineEnt(P(wx0, d - wall), P(wx0, d), 'WINDOWS'), lineEnt(P(wx1, d - wall), P(wx1, d), 'WINDOWS')] });
    return {
      parts,
      entities: parts.flatMap((x) => x.entities),
      expected: [{ what: 'bbox', w, h: d }],
      assumptions: [`${wall} walls, ${door} door and ${win} window centred`],
    };
  }

  const TEMPLATE_BUILDERS = { flange: templateFlange, plate: templatePlate, lbracket: templateLBracket, shaft: templateShaft, gasket: templateGasket, room: templateRoom };

  /* ---------------- builder ---------------- */
  const EPS_MERGE = 1e-9;
  void EPS_MERGE;

  function profileArea(p) {
    if (!p) return 0;
    if (p.type === 'circle') return Math.PI * p.r * p.r;
    if (p.type === 'rect') {
      const base = p.w * p.h;
      return p.r > 0 ? base - (4 - Math.PI) * p.r * p.r : base;
    }
    if (p.type === 'slot') return Math.max(0, p.l - p.w) * p.w + Math.PI * (p.w / 2) ** 2;
    if (p.type === 'poly') {
      if (p.n) return (p.n / 2) * p.r * p.r * Math.sin(TAU / p.n);
      const pts = p.pts || [];
      let a = 0;
      for (let i = 0; i < pts.length; i++) { const q = pts[i], r = pts[(i + 1) % pts.length]; a += q.x * r.y - r.x * q.y; }
      return Math.abs(a) / 2;
    }
    return 0;
  }

  function centroidOf(p) {
    if (!p) return P(0, 0);
    if (p.type === 'circle') return P(p.cx, p.cy);
    if (p.type === 'rect') return P(p.x + p.w / 2, p.y + p.h / 2);
    if (p.type === 'slot') return P(p.cx, p.cy);
    if (p.type === 'poly' && p.cx != null) return P(p.cx, p.cy);
    const pts = p.pts || [];
    let a = 0, cx = 0, cy = 0;
    for (let i = 0; i < pts.length; i++) {
      const q = pts[i], r = pts[(i + 1) % pts.length];
      const cr = q.x * r.y - r.x * q.y;
      a += cr; cx += (q.x + r.x) * cr; cy += (q.y + r.y) * cr;
    }
    if (Math.abs(a) < 1e-12) return P(0, 0);
    return P(cx / (3 * a), cy / (3 * a));
  }

  function mirrorProfile(p, axis) {
    if (!p) return p;
    const q = Object.assign({}, p);
    if (axis === 'x') {
      if (q.type === 'rect') q.y = -(q.y + q.h);
      else if (q.type === 'circle' || q.type === 'slot' || q.type === 'poly') q.cy = -q.cy;
      if (q.type === 'slot') q.a = -q.a;
      if (q.type === 'poly' && q.pts) q.pts = q.pts.map((v) => P(v.x, -v.y)).reverse();
    } else {
      if (q.type === 'rect') q.x = -(q.x + q.w);
      else if (q.type === 'circle' || q.type === 'slot' || q.type === 'poly') q.cx = -q.cx;
      if (q.type === 'slot') q.a = Math.PI - q.a;
      if (q.type === 'poly' && q.pts) q.pts = q.pts.map((v) => P(-v.x, v.y)).reverse();
    }
    return q;
  }

  function build(text, opts) {
    const parsed = parse(text);
    if (!parsed.ok) return { ok: false, errors: parsed.errors, dsl: String(text == null ? '' : text).trim() };
    const st = { units: 'mm', features: [], solids: [], assumptions: [], questions: [], hasX: false, expected: [] };
    let lastProfile = null;
    const fail = (c, e) => { throw new Error(`line ${c.line}: ${e.message || e}`); };
    const addFeature = (f) => {
      f.id = st.features.length + 1;
      f.entities = f.entities || [];
      st.features.push(f);
      return f;
    };
    const setProfile = (f) => { if (f && f.profile) lastProfile = f; return f; };
    const updateExpected = (what, patch) => {
      for (let i = st.expected.length - 1; i >= 0; i--) if (st.expected[i].what === what) { Object.assign(st.expected[i], patch); return; }
    };
    const recalcVolume = () => {
      if (!st.solids.length) return;
      const byId = new Map();
      for (const s of st.solids) byId.set(s.sid, solidVolume(s, byId));
      const refs = new Set();
      for (const s of st.solids) if (s.kind === 'boolean') { refs.add(s.a); refs.add(s.b); }
      let total = 0;
      for (const s of st.solids) if (!refs.has(s.sid)) total += byId.get(s.sid) || 0;
      st.expected = st.expected.filter((e) => e.what !== 'volume');
      st.expected.push({ what: 'volume', value: total, tol: 0.01 });
    };
    const addSolid = (s) => { s.sid = st.solids.length + 1; st.solids.push(s); recalcVolume(); return s; };

    try {
      for (const c of parsed.commands) {
        try {
          switch (c.op) {
            case 'U': st.units = c.units; break;
            case 'X': st.hasX = true; break;
            case 'A': st.assumptions.push(c.text); break;
            case 'Q': st.questions.push(c.text); break;
            case 'P': {
              const kv = c.kv, at = parseAt(kv.at);
              if (c.sub === 'line') {
                const a = P(reqNum(kv, 'x1', 'P line'), reqNum(kv, 'y1', 'P line'));
                const b = P(reqNum(kv, 'x2', 'P line'), reqNum(kv, 'y2', 'P line'));
                addFeature({ kind: 'line', entities: [lineEnt(a, b, 'OUTLINE')] });
              } else if (c.sub === 'rect') {
                const w = reqNum(kv, 'w', 'P rect', true), h = reqNum(kv, 'h', 'P rect', true);
                const r = optNum(kv, 'r', 'P rect') || 0;
                if (r < 0) throw new Error('P rect: r= must not be negative');
                if (r > Math.min(w, h) / 2 + TOL) throw new Error(`P rect: r= (${r}) is larger than half the smaller side`);
                const part = rectPart(at.x, at.y, w, h, r, 'OUTLINE');
                setProfile(addFeature({ kind: 'outline', ...part }));
                st.expected.push({ what: 'partRect', w, h });
              } else if (c.sub === 'circle') {
                const d = optNum(kv, 'd', 'P circle'), r0 = optNum(kv, 'r', 'P circle');
                const r = d != null ? d / 2 : r0;
                if (r == null) throw new Error('P circle: missing d= or r=');
                if (!(r > 0)) throw new Error('P circle: d=/r= must be greater than 0');
                setProfile(addFeature({ kind: 'outline', ...circlePart(at, r, 'OUTLINE') }));
                st.expected.push({ what: 'partCircle', d: r * 2 });
              } else if (c.sub === 'slot') {
                const l = reqNum(kv, 'l', 'P slot', true), w = reqNum(kv, 'w', 'P slot', true);
                if (l < w) throw new Error('P slot: l= must be at least w=');
                const a = optNum(kv, 'a', 'P slot') || 0;
                setProfile(addFeature({ kind: 'outline', ...slotPart(at, l, w, a, 'OUTLINE') }));
                st.expected.push({ what: 'partSlot', l, w });
              } else if (c.sub === 'poly') {
                const n = reqNum(kv, 'n', 'P poly', true);
                if (!Number.isInteger(n) || n < 3) throw new Error('P poly: n= must be an integer of at least 3');
                const r = reqNum(kv, 'r', 'P poly', true);
                const a = optNum(kv, 'a', 'P poly') || 0;
                setProfile(addFeature({ kind: 'outline', ...polygonPart(at, n, r, a, 'OUTLINE') }));
                st.expected.push({ what: 'partPoly', n });
              }
              break;
            }
            case 'H': {
              const kv = c.kv, at = parseAt(kv.at), d = reqNum(kv, 'd', `H ${c.sub}`, true);
              if (c.sub === 'polar') {
                const n = reqNum(kv, 'n', 'H polar', true), pcd = reqNum(kv, 'pcd', 'H polar', true);
                if (!Number.isInteger(n) || n < 1) throw new Error('H polar: n= must be a positive integer');
                const a = optNum(kv, 'a', 'H polar') || 0;
                addFeature({ kind: 'holes', entities: holeEntities(polarCentres(n, pcd, at, a), d, 'HOLES') });
                st.expected.push({ what: 'holes', count: n, d, min: true }, { what: 'pcd', value: pcd });
              } else if (c.sub === 'grid') {
                const rows = reqNum(kv, 'rows', 'H grid', true), cols = reqNum(kv, 'cols', 'H grid', true);
                if (!Number.isInteger(rows) || !Number.isInteger(cols) || rows < 1 || cols < 1) throw new Error('H grid: rows= and cols= must be positive integers');
                const dx = reqNum(kv, 'dx', 'H grid', true), dy = reqNum(kv, 'dy', 'H grid', true);
                if (dx <= 0 || dy <= 0) throw new Error('H grid: dx= and dy= must be greater than 0');
                addFeature({ kind: 'holes', entities: holeEntities(gridCentres(rows, cols, dx, dy, at), d, 'HOLES') });
                st.expected.push({ what: 'holes', count: rows * cols, d, min: true });
              } else if (c.sub === 'linear') {
                const n = reqNum(kv, 'n', 'H linear', true), dx = reqNum(kv, 'dx', 'H linear', true);
                if (!Number.isInteger(n) || n < 1) throw new Error('H linear: n= must be a positive integer');
                const a = optNum(kv, 'a', 'H linear') || 0;
                addFeature({ kind: 'holes', entities: holeEntities(linearCentres(n, dx, at, a), d, 'HOLES') });
                st.expected.push({ what: 'holes', count: n, d, min: true });
              }
              break;
            }
            case 'F': {
              if (!lastProfile) throw new Error('F: no previous profile to fillet');
              const r = reqNum(c.kv, 'r', 'F', true);
              const next = filletProfile(lastProfile.entities[0], r);
              lastProfile.entities = [next];
              lastProfile.profile = Object.assign({}, lastProfile.profile, { r, type: lastProfile.profile.type === 'slot' ? 'poly' : lastProfile.profile.type });
              break;
            }
            case 'C': {
              if (!lastProfile) throw new Error('C: no previous profile to chamfer');
              const d = reqNum(c.kv, 'd', 'C', true);
              const next = chamferProfile(lastProfile.entities[0], d);
              lastProfile.entities = [next];
              lastProfile.profile = Object.assign({}, lastProfile.profile, { type: lastProfile.profile.type === 'slot' ? 'poly' : lastProfile.profile.type });
              break;
            }
            case 'M': {
              if (!lastProfile) throw new Error('M: no previous profile to mirror');
              const axis = String(c.kv.axis || '').toLowerCase();
              if (axis !== 'x' && axis !== 'y') throw new Error('M: axis= must be x or y');
              lastProfile.entities = lastProfile.entities.map((e) => mirrorEntity(e, axis));
              lastProfile.profile = mirrorProfile(lastProfile.profile, axis);
              break;
            }
            case 'O': {
              if (!lastProfile) throw new Error('O: no previous profile to offset');
              const d = reqNum(c.kv, 'd', 'O', true);
              const next = offsetProfile(lastProfile.entities[0], d);
              lastProfile.entities = [next];
              const p = lastProfile.profile || {};
              if (p.type === 'circle') { lastProfile.profile = Object.assign({}, p, { r: p.r + d }); updateExpected('partCircle', { d: (p.r + d) * 2 }); }
              else if (p.type === 'rect') { lastProfile.profile = Object.assign({}, p, { x: p.x - d, y: p.y - d, w: p.w + 2 * d, h: p.h + 2 * d }); updateExpected('partRect', { w: p.w + 2 * d, h: p.h + 2 * d }); }
              else if (p.type === 'poly') { lastProfile.profile = Object.assign({}, p, { pts: polyPoints(next) }); }
              break;
            }
            case 'E': {
              if (!lastProfile) throw new Error('E: no previous closed profile to extrude');
              if (!isClosed(lastProfile.entities[0])) throw new Error('E: the previous profile is not closed');
              const h = reqNum(c.kv, 'h', 'E', true);
              addSolid({ kind: 'extrude', profile: lastProfile.entities[0], profileMeta: lastProfile.profile, h, holes: [], layer: 'SOLID' });
              break;
            }
            case 'R': {
              if (!lastProfile) throw new Error('R: no previous closed profile to revolve');
              if (!isClosed(lastProfile.entities[0])) throw new Error('R: the previous profile is not closed');
              const a = reqNum(c.kv, 'a', 'R', true);
              if (a > 360) throw new Error('R: a= must be 360 or less');
              const axis = String(c.kv.axis || 'x').toLowerCase();
              if (axis !== 'x' && axis !== 'y') throw new Error('R: axis= must be x or y');
              addSolid({ kind: 'revolve', profile: lastProfile.entities[0], profileMeta: lastProfile.profile, angle: a, axis, layer: 'SOLID' });
              break;
            }
            case 'B': {
              const a = num(c.kv.a), b = num(c.kv.b);
              if (a == null || b == null) throw new Error('B: a= and b= are required solid references');
              if (!Number.isInteger(a) || !Number.isInteger(b) || a < 1 || b < 1) throw new Error('B: a= and b= must be positive solid ids');
              if (!st.solids.some((s) => s.sid === a)) throw new Error(`B: solid a=${a} does not exist`);
              if (!st.solids.some((s) => s.sid === b)) throw new Error(`B: solid b=${b} does not exist`);
              addSolid({ kind: 'boolean', mode: c.mode, a, b, layer: 'SOLID' });
              break;
            }
            case 'T': {
              const tpl = TEMPLATE_BUILDERS[c.name];
              if (!tpl) throw new Error(`T: unknown template "${c.name}"`);
              const def = TEMPLATES[c.name];
              for (const k of def.required) if (!(k in c.kv)) throw new Error(`T ${c.name}: missing ${k}=`);
              for (const k of Object.keys(c.kv)) { const v = num(c.kv[k]); if (v == null) throw new Error(`T ${c.name}: ${k}= must be a number`); if (v <= 0 && !(c.name === 'plate' && k === 'm') && !(c.name === 'lbracket' && (k === 'n' || k === 'd'))) throw new Error(`T ${c.name}: ${k}= must be greater than 0`); }
              const out = tpl(c.kv);
              for (const part of out.parts || []) {
                const f = addFeature({ kind: part.kind, entities: part.entities, profile: part.profile, layer: part.entities[0] && part.entities[0].layer });
                if (part.profile) setProfile(f);
              }
              for (const s of out.solids || []) addSolid(s);
              for (const e of out.expected || []) st.expected.push(e);
              for (const a of out.assumptions || []) st.assumptions.push(a);
              break;
            }
            default: throw new Error(`unsupported feature ${c.op}`);
          }
        } catch (e) {
          fail(c, e);
        }
      }
    } catch (e) {
      return { ok: false, errors: [String(e.message || e)], dsl: String(text == null ? '' : text).trim() };
    }

    if (!st.features.length && !st.questions.length) return { ok: false, errors: ['the DSL produced no geometry'], dsl: String(text == null ? '' : text).trim() };

    const entities = st.features.flatMap((f) => f.entities);
    const used = new Set(entities.map((e) => e.layer || '0'));
    for (const s of st.solids) used.add(s.layer || 'SOLID');
    const color = { OUTLINE: 7, HOLES: 1, BORE: 5, WALLS: 8, DOORS: 3, WINDOWS: 4, PROFILE: 6, SOLID: 7 };
    const layers = [...used].map((name) => ({ name: cleanLayer(name), color: color[name] || 7 }));
    const spec = {
      units: st.units,
      layers,
      entities,
      dimensions: [],
      expected: st.expected,
      assumptions: st.assumptions,
      questions: st.questions,
      solids: st.solids,
      t2d: true,
      check: st.hasX,
      features: st.features.map((f) => ({ kind: f.kind, profile: f.profile, layer: f.layer })),
    };
    const measure = measureSpec(spec);
    const checks = checkSpec(spec, measure);
    return {
      ok: true,
      dsl: String(text == null ? '' : text).trim(),
      spec,
      measure,
      checks,
      errors: [],
      assumptions: st.assumptions,
      questions: st.questions,
      hasX: st.hasX,
    };
  }

  /* ---------------- Rust engine switch ----------------
     The deterministic engine also exists as the Rust crate webcad-t2d, exposed in the
     desktop app as the t2d_execute command (see docs/t2d-dsl-spec.md). buildAsync uses
     it when available and the t2d.engine setting is "rust" (default), falling back to
     the JS build() on any error. build() itself stays synchronous: Tauri invoke is async,
     so synchronous callers keep the JS engine. */
  function t2dEngine() {
    try {
      const S = typeof window !== 'undefined' && window.WebCAD && window.WebCAD.S;
      const v = S && S.t2dEngine;
      return v === 'js' ? 'js' : 'rust';
    } catch (e) { return 'rust'; }
  }
  function specFromRust(r) {
    return {
      units: r.units || 'mm', layers: r.layers || [], entities: r.entities || [], dimensions: [],
      expected: r.expected || [], assumptions: r.assumptions || [], questions: r.questions || [],
      solids: r.solids || [], t2d: true, check: !!r.check, features: r.features || [],
    };
  }
  async function buildAsync(text, opts) {
    const dsl = String(text == null ? '' : text).trim();
    const engine = (opts && opts.engine) || t2dEngine();
    const bridge = typeof window !== 'undefined' && window.WebCADDesktop;
    if (engine === 'rust' && bridge && bridge.t2dExecute) {
      try {
        const r = await bridge.t2dExecute(dsl);
        if (r && r.ok) {
          const spec = specFromRust(r);
          const measure = measureSpec(spec);
          const checks = checkSpec(spec, measure);
          return {
            ok: true, dsl, spec, measure, checks, errors: [],
            assumptions: r.assumptions || [], questions: r.questions || [],
            hasX: !!r.check, engine: 'rust', warnings: r.warnings || [],
          };
        }
        return { ok: false, errors: (r && r.errors) || ['the Rust engine returned no result'], dsl, engine: 'rust' };
      } catch (e) {
        const msg = (e && e.message) || String(e);
        try {
          if (window.WebCAD && window.WebCAD.log) window.WebCAD.log(`T2D Rust engine failed (${msg}); using the JS engine.`, 'muted');
          else console.warn('T2D Rust engine failed; using the JS engine:', msg);
        } catch (er) { /* ignore */ }
      }
    }
    const out = build(text, opts);
    return Object.assign({ engine: 'js' }, out);
  }

  /* ---------------- measurement ---------------- */
  function arcSamples(e, steps = 24) {
    const out = [];
    let span = ((e.a2 - e.a1) % TAU + TAU) % TAU;
    if (span < 1e-9) span = TAU;
    for (let i = 0; i <= steps; i++) {
      const a = e.a1 + (span * i) / steps;
      out.push(P(e.cx + e.r * Math.cos(a), e.cy + e.r * Math.sin(a)));
    }
    return out;
  }

  function entBBox(e) {
    if (!e) return null;
    let pts = [];
    if (e.type === 'line') pts = [P(e.x1, e.y1), P(e.x2, e.y2)];
    else if (e.type === 'circle') return { x1: e.cx - e.r, y1: e.cy - e.r, x2: e.cx + e.r, y2: e.cy + e.r };
    else if (e.type === 'arc') pts = arcSamples(e);
    else if (e.type === 'pline') pts = flattenPline(e);
    else if (e.type === 'text') return { x1: e.x, y1: e.y, x2: e.x, y2: e.y + (e.h || 0) };
    else if (e.type === 'dim') pts = [P(e.x1 || 0, e.y1 || 0), P(e.x2 || 0, e.y2 || 0), P(e.ox || 0, e.oy || 0)];
    else if (e.type === 'hatch') pts = (e.loops && e.loops[0] || []).map((p) => (Array.isArray(p) ? P(p[0], p[1]) : P(p.x, p.y)));
    if (!pts.length) return null;
    let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
    for (const p of pts) { x1 = Math.min(x1, p.x); y1 = Math.min(y1, p.y); x2 = Math.max(x2, p.x); y2 = Math.max(y2, p.y); }
    return { x1, y1, x2, y2 };
  }

  function bboxOf(entities) {
    let b = null;
    for (const e of entities || []) {
      const q = entBBox(e);
      if (!q) continue;
      b = b ? { x1: Math.min(b.x1, q.x1), y1: Math.min(b.y1, q.y1), x2: Math.max(b.x2, q.x2), y2: Math.max(b.y2, q.y2) } : q;
    }
    if (!b) return { x1: 0, y1: 0, x2: 0, y2: 0, w: 0, h: 0 };
    return { ...b, w: b.x2 - b.x1, h: b.y2 - b.y1 };
  }

  function pointSegDist(p, a, b) {
    const vx = b.x - a.x, vy = b.y - a.y, wx = p.x - a.x, wy = p.y - a.y;
    const l2 = vx * vx + vy * vy;
    if (l2 < 1e-18) return dist(p, a);
    const t = Math.max(0, Math.min(1, (wx * vx + wy * vy) / l2));
    return dist(p, P(a.x + t * vx, a.y + t * vy));
  }

  function outlineDistance(profile, c) {
    if (!profile) return null;
    if (profile.type === 'circle') return profile.r - dist(c, P(profile.cx, profile.cy));
    if (profile.type === 'rect') {
      const x1 = profile.x, y1 = profile.y, x2 = profile.x + profile.w, y2 = profile.y + profile.h;
      return Math.min(c.x - x1, x2 - c.x, c.y - y1, y2 - c.y);
    }
    const pts = profile.type === 'poly' && profile.pts ? profile.pts : [];
    if (pts.length >= 2) {
      let m = Infinity;
      for (let i = 0; i < pts.length; i++) m = Math.min(m, pointSegDist(c, pts[i], pts[(i + 1) % pts.length]));
      return m;
    }
    return null;
  }

  function solidVolume(s, byId) {
    if (!s) return 0;
    if (s.kind === 'boolean') {
      const a = byId.get(s.a) || 0, b = byId.get(s.b) || 0;
      if (s.mode === 'union') return a + b;
      if (s.mode === 'subtract') return Math.max(0, a - b);
      return Math.min(a, b);
    }
    if (s.kind === 'extrude') {
      let a = profileArea(s.profileMeta);
      if (!a && s.profile) {
        let pp = s.profile;
        if (pp.type === 'circle') a = Math.PI * pp.r * pp.r;
        else if (pp.type === 'pline') a = areaOfEnt(pp);
      }
      for (const h of s.holes || []) a -= Math.PI * h.r * h.r;
      return Math.max(0, a) * Math.abs(s.h || 0);
    }
    if (s.kind === 'revolve') {
      const p = s.profileMeta || {};
      const ctr = centroidOf(p);
      const rad = s.axis === 'y' ? Math.abs(ctr.x) : Math.abs(ctr.y);
      return 2 * Math.PI * rad * profileArea(p) * (Math.abs(s.angle || 360) / 360);
    }
    return 0;
  }

  function measureSpec(spec) {
    const entities = (spec && spec.entities) || [];
    const features = (spec && spec.features) || [];
    const circles = entities.filter((e) => e.type === 'circle');
    const holes = circles.filter((e) => e.layer === 'HOLES');
    const bores = circles.filter((e) => e.layer === 'BORE');
    const bbox = bboxOf(entities);
    const profiles = features.filter((f) => f.profile);
    const outline = profiles.slice().sort((a, b) => profileArea(b.profile) - profileArea(a.profile))[0] || null;
    const holeDiameters = [...new Set(holes.map((h) => r6(h.r * 2)))];
    const pcdsAll = [];
    if (holes.length >= 2) {
      const cx = holes.reduce((s, h) => s + h.cx, 0) / holes.length;
      const cy = holes.reduce((s, h) => s + h.cy, 0) / holes.length;
      const ds = holes.map((h) => dist(P(h.cx, h.cy), P(cx, cy)));
      if (ds.length >= 2 && ds.reduce((a, b) => Math.max(a, b), -Infinity) - ds.reduce((a, b) => Math.min(a, b), Infinity) < 0.01) pcdsAll.push(r6(ds[0] * 2));
      else if (ds.length === 2) pcdsAll.push(r6(ds[0]));
    }
    /* a 2 × 2 grid also sits on a circle; only report a pitch circle when the DSL asked for one */
    const wantsPcd = ((spec && spec.expected) || []).some((e) => e && e.what === 'pcd');
    const pcds = wantsPcd ? pcdsAll.slice() : [];
    let minEdge = null;
    if (outline) {
      for (const h of holes.concat(bores)) {
        const d = outlineDistance(outline.profile, P(h.cx, h.cy));
        if (d == null) continue;
        const v = d - h.r;
        minEdge = minEdge == null ? v : Math.min(minEdge, v);
      }
    }
    let minWeb = null;
    const web = (v) => { minWeb = minWeb == null ? v : Math.min(minWeb, v); };
    for (const b of bores) for (const h of holes) web(dist(P(b.cx, b.cy), P(h.cx, h.cy)) - b.r - h.r);
    for (let i = 0; i < holes.length; i++) for (let j = i + 1; j < holes.length; j++) {
      const a = holes[i], b = holes[j];
      web(dist(P(a.cx, a.cy), P(b.cx, b.cy)) - a.r - b.r);
    }
    const byId = new Map();
    const solids = (spec && spec.solids) || [];
    for (const s of solids) byId.set(s.sid, solidVolume(s, byId));
    const referenced = new Set();
    for (const s of solids) if (s.kind === 'boolean') { referenced.add(s.a); referenced.add(s.b); }
    let volume = 0;
    for (const s of solids) if (!referenced.has(s.sid)) volume += byId.get(s.sid) || 0;
    const maxCircle = circles.reduce((m, c) => Math.max(m, c.r * 2), 0);
    const maxDiameter = Math.max(maxCircle, bbox.h * 2);
    const partRects = features.filter((f) => f.profile && f.profile.type === 'rect').map((f) => ({ w: f.profile.w, h: f.profile.h }));
    const partCircles = features.filter((f) => f.profile && f.profile.type === 'circle').map((f) => ({ d: f.profile.r * 2 }));
    const partSlots = features.filter((f) => f.profile && f.profile.type === 'slot').map((f) => ({ l: f.profile.l, w: f.profile.w }));
    const partPolys = features.filter((f) => f.profile && f.profile.type === 'poly').map((f) => ({ n: f.profile.n }));
    const m = {
      units: (spec && spec.units) || 'mm',
      bbox, entities: entities.length, holes, bores, circles, profiles, outline,
      holeDiameters, pcds, minEdge, minWeb, volume,
      maxDiameter, partRects, partCircles, partSlots, partPolys,
      length: Math.max(bbox.w, bbox.h),
    };
    m.summary = summaryLines(m);
    return m;
  }

  function summaryLines(m) {
    const u = m.units;
    const fmt = (v) => (Math.abs(v - Math.round(v)) < 1e-6 ? String(Math.round(v)) : String(r6(v)));
    const out = [];
    out.push(`Bounding box ${fmt(m.bbox.w)} × ${fmt(m.bbox.h)} ${u}`);
    if (m.holes.length) out.push(`${m.holes.length} hole${m.holes.length === 1 ? '' : 's'}${m.holeDiameters.length === 1 ? ` Ø${fmt(m.holeDiameters[0])}` : ''}`);
    if (m.bores.length) out.push(`Bore Ø${fmt(m.bores[0].r * 2)}`);
    if (m.pcds.length) out.push(`Pitch circle Ø${fmt(m.pcds[0])}`);
    if (m.minEdge != null) out.push(`Minimum edge distance ${fmt(m.minEdge)} ${u}`);
    if (m.minWeb != null) out.push(`Minimum web ${fmt(m.minWeb)} ${u}`);
    if (m.volume > 0) out.push(`Volume ${fmt(m.volume)} ${u}³`);
    return out;
  }

  function checkSpec(spec, measure) {
    const m = measure || measureSpec(spec);
    const results = [], mismatches = [];
    const close = (a, b, tol) => Math.abs(a - b) <= (tol == null ? 0.01 : tol);
    const add = (what, expected, measured, ok) => {
      results.push({ what, expected, measured, ok });
      if (!ok) mismatches.push(`${what}: expected ${JSON.stringify(expected)} but measured ${JSON.stringify(measured)}`);
    };
    for (const it of (spec && spec.expected) || []) {
      if (!it || !it.what) continue;
      if (it.what === 'bbox') add('bounding box', { w: it.w, h: it.h }, { w: r6(m.bbox.w), h: r6(m.bbox.h) }, close(m.bbox.w, it.w) && close(m.bbox.h, it.h));
      else if (it.what === 'partRect') add('rect profile', { w: it.w, h: it.h }, m.partRects, m.partRects.some((p) => close(p.w, it.w) && close(p.h, it.h)));
      else if (it.what === 'partCircle') add('circle profile', { d: it.d }, m.partCircles, m.partCircles.some((p) => close(p.d, it.d)));
      else if (it.what === 'partSlot') add('slot profile', { l: it.l, w: it.w }, m.partSlots, m.partSlots.some((p) => close(p.l, it.l) && close(p.w, it.w)));
      else if (it.what === 'partPoly') add('polygon profile', { n: it.n }, m.partPolys, m.partPolys.some((p) => p.n === it.n));
      else if (it.what === 'holes') {
        const cnt = m.holes.length;
        const cntOk = it.min ? cnt >= it.count : cnt === it.count;
        const dOk = it.d == null || (m.holeDiameters.length === 0 ? false : m.holeDiameters.every((d) => close(d, it.d)));
        add('holes', { count: it.count, d: it.d, min: !!it.min }, { count: cnt, diameters: m.holeDiameters }, cntOk && dOk);
      } else if (it.what === 'pcd') add('pitch circle', { value: it.value }, m.pcds, m.pcds.some((v) => close(v, it.value)));
      else if (it.what === 'length') add('length', { value: it.value }, r6(m.length), close(m.length, it.value));
      else if (it.what === 'diameters') add('maximum diameter', { max: it.max }, r6(m.maxDiameter), close(m.maxDiameter, it.max));
      else if (it.what === 'volume') add('volume', { value: r6(it.value) }, r6(m.volume), close(m.volume, it.value, it.tol == null ? 0.01 : it.tol));
      else add(it.what, it, { unsupported: true }, false);
    }
    if (m.minEdge != null && m.minEdge < -0.01) mismatches.push(`a hole edge is ${r6(-m.minEdge)} ${m.units} outside the profile`);
    if (m.minWeb != null && m.minWeb < -0.01) mismatches.push(`holes overlap or the web is ${r6(-m.minWeb)} ${m.units} negative`);
    return { ok: mismatches.length === 0, results, mismatches, measure: m };
  }

  /* ---------------- execution ---------------- */
  function profilePoints(profile, segments = 64) {
    if (!profile) return [];
    if (profile.type === 'circle') {
      const out = [];
      for (let i = 0; i < segments; i++) { const a = (i * TAU) / segments; out.push([profile.cx + profile.r * Math.cos(a), profile.cy + profile.r * Math.sin(a)]); }
      return out;
    }
    if (profile.type === 'rect') {
      const { x, y, w, h } = profile;
      return [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
    }
    if (profile.type === 'slot') {
      const s = Math.max(0, profile.l - profile.w) / 2, hw = profile.w / 2, a = (profile.a || 0) * DEG;
      return [P(-s, -hw), P(s, -hw), P(s, hw), P(-s, hw)].map((p) => { const q = rot(p, a); return [profile.cx + q.x, profile.cy + q.y]; });
    }
    if (profile.type === 'poly' && profile.pts) return profile.pts.map((p) => [p.x, p.y]);
    if (profile.type === 'poly') {
      const out = [];
      for (let i = 0; i < profile.n; i++) { const a = (profile.a || 0) * DEG + (i * TAU) / profile.n; out.push([profile.cx + profile.r * Math.cos(a), profile.cy + profile.r * Math.sin(a)]); }
      return out;
    }
    return [];
  }

  function entityPoints(e) {
    if (!e) return [];
    if (e.type === 'circle') return profilePoints({ type: 'circle', cx: e.cx, cy: e.cy, r: e.r });
    if (e.type === 'pline') return flattenPline(e).map((p) => [p.x, p.y]);
    return [];
  }

  function addExactSolid(kernel, cad, s, shapes) {
    const face = kernel.faceOf(s.profile);
    if (!face) throw new Error('profile could not be converted to a face');
    let shape;
    if (s.kind === 'extrude') {
      shape = kernel.extrude(face, s.h);
      for (const h of s.holes || []) {
        const hf = kernel.faceOf(h);
        if (hf) shape = shape.cut(kernel.extrude(hf, Math.abs(s.h) + 2));
      }
    } else if (s.kind === 'revolve') {
      const A = [0, 0], U = s.axis === 'y' ? [0, 1] : [1, 0];
      shape = kernel.revolve(face, A, U, Math.abs(s.angle || 360));
    } else if (s.kind === 'boolean') {
      const a = shapes.get(s.a), b = shapes.get(s.b);
      if (!a || !b) throw new Error('boolean references a solid that was not built');
      shape = kernel.boolean(s.mode, a, b);
    } else throw new Error(`unknown solid operation "${s.kind}"`);
    const ent = kernel.toEnt(shape, s.kind === 'revolve' ? 'Revolve' : s.kind === 'extrude' ? 'Extrusion' : 'Solid', { layer: s.layer || 'SOLID' });
    cad.add(ent);
    shapes.set(s.sid, shape);
    return ent;
  }

  function addMeshSolid(cad, s, ids, api) {
    const asId = (v) => (Array.isArray(v) ? v[0] : v);
    if (s.kind === 'extrude') {
      let id = asId(cad.extrude(profilePoints(s.profileMeta || {}).length ? profilePoints(s.profileMeta) : entityPoints(s.profile), s.h, 0));
      for (const h of s.holes || []) {
        const hp = entityPoints(h);
        if (hp.length < 3) continue;
        const hid = asId(cad.extrude(hp, Math.abs(s.h) + 2, 0));
        id = asId(cad.boolean('subtract', id, hid));
      }
      ids.set(s.sid, id);
      return id;
    }
    if (s.kind === 'revolve') {
      const pts = entityPoints(s.profile);
      const axis = s.axis === 'y' ? [0, 0, 0, 1] : [0, 0, 1, 0];
      const id = asId(cad.revolve(pts, axis[0], axis[1], axis[2], axis[3], Math.abs(s.angle || 360)));
      ids.set(s.sid, id);
      return id;
    }
    if (s.kind === 'boolean') {
      const a = ids.get(s.a), b = ids.get(s.b);
      if (a == null || b == null) throw new Error('boolean references a solid that was not built');
      const id = asId(cad.boolean(s.mode, a, b));
      ids.set(s.sid, id);
      return id;
    }
    return null;
  }

  async function execute(spec, deps) {
    const w = (deps && deps.window) || ((typeof window !== 'undefined' && window.WebCAD) || globalThis.WebCAD) || globalThis;
    /* automation.js exposes WebCADAutomation on window (not on window.WebCAD); accept both */
    const Auto = (w && w.WebCADAutomation) || (typeof window !== 'undefined' && window.WebCADAutomation) || null;
    if (!w || !Auto || !Auto.makeCad) throw new Error('Cadora execution is not available');
    const makeCad = Auto.makeCad;
    const aiExec = w.WebCADAIExecute || (typeof WebCADAIExecute !== 'undefined' ? WebCADAIExecute : null);
    const addViaCad = aiExec && aiExec.addViaCad;
    if (!addViaCad) throw new Error('WebCADAIExecute is not available');
    /* AI-made changes land on one layer (the Assistant passes {layerName:'AI'}). */
    if (deps && deps.layerName) {
      const ln = deps.layerName;
      spec = Object.assign({}, spec, {
        entities: ((spec && spec.entities) || []).map((e) => Object.assign({}, e, { layer: ln })),
        solids: ((spec && spec.solids) || []).map((s) => Object.assign({}, s, { layer: ln })),
        layers: [{ name: ln, color: 7 }],
      });
    }
    const kernel = w.Kernel;
    let exact = false;
    if (kernel && kernel.load && kernel.ok) {
      try { await kernel.load(); exact = !!kernel.ok(); } catch (e) { exact = false; }
    }
    const { cad } = makeCad();
    const beforeArr = (w.api && w.api.allEntities) ? w.api.allEntities() : [];
    const before = new Set(beforeArr.map((e) => e.id));
    const shapes = new Map(), ids = new Map();
    w.recordChange(() => {
      for (const l of (spec && spec.layers) || []) cad.layer(l.name, l.color);
      for (const e of (spec && spec.entities) || []) {
        if (e.type === 'pline' && e.bulges) cad.add(e);
        else if (e.type === 'arc') addViaCad(cad, Object.assign({}, e, { start: e.a1 / DEG, end: e.a2 / DEG }));
        else addViaCad(cad, e);
      }
      for (const s of (spec && spec.solids) || []) {
        if (exact) {
          try { addExactSolid(kernel, cad, s, shapes); continue; }
          catch (e) { exact = false; }
        }
        addMeshSolid(cad, s, ids, w.api);
      }
    });
    const after = (w.api && w.api.allEntities) ? w.api.allEntities() : [];
    const added = after.filter((e) => !before.has(e.id)).map((e) => Object.assign({}, e));
    return { added, exact, layers: ((spec && spec.layers) || []).map((l) => l.name) };
  }

  const api = {
    SYSTEM_PROMPT, TEMPLATES, TEMPLATE_BUILDERS, parse, build, buildAsync, measureSpec, checkSpec, execute,
    profileArea, profilePoints, entityPoints, entBBox, bboxOf, summaryLines, solidVolume,
    parseKV, parseAt,
  };
  const g = typeof window !== 'undefined' ? window : globalThis;
  g.WebCADT2DDSL = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
