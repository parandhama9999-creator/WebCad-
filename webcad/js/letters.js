// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* EMBOSS and ENGRAVE: letters that stand on a face of a solid or are cut into it, by one command.
 *   - the letters are typed, or a text of the drawing is clicked; every font and language of the computer works, with bold, italic,
 *     lines under and over, and signs;
 *   - a click on a flat face or on a round one (a shaft, a bore) places them, the outline moves with the pointer;
 *   - the height or depth is given last; in free space the letters become solids of their own.
 * The outline is read from the drawn letter at a high resolution and put together from exact lines and arcs. */
const LetterShape = (() => {
  const P = (x, y) => ({ x, y });
  /* closed outlines of a picture: a = coverage 0..255, w x h; points on the half-way line, material on the left */
  function contours(a, w, h) {
    const at = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : a[y * w + x]), next = new Map(), key = (x, y, s) => (y * (w + 2) + x) * 2 + s;      // s 0: on the edge to the right, 1: on the edge downwards
    const put = (k, q) => next.set(k, q), mid = (p, q) => (127.5 - p) / (q - p);
    for (let y = -1; y < h; y++) for (let x = -1; x < w; x++) {
      const c = [at(x, y), at(x + 1, y), at(x + 1, y + 1), at(x, y + 1)], m = (c[0] > 127.5 ? 1 : 0) | (c[1] > 127.5 ? 2 : 0) | (c[2] > 127.5 ? 4 : 0) | (c[3] > 127.5 ? 8 : 0); if (!m || m === 15) continue;
      const X = x + 1, Y = y + 1, E = [key(X, Y, 0), key(X + 1, Y, 1), key(X, Y + 1, 0), key(X, Y, 1)], pt = [() => P(x + mid(c[0], c[1]), y), () => P(x + 1, y + mid(c[1], c[2])), () => P(x + mid(c[3], c[2]), y + 1), () => P(x, y + mid(c[0], c[3]))];
      const go = (i, j) => put(E[i], { to: E[j], p: pt[i]() });
      switch (m) { case 1: go(0, 3); break; case 2: go(1, 0); break; case 3: go(1, 3); break; case 4: go(2, 1); break; case 6: go(2, 0); break; case 7: go(2, 3); break; case 8: go(3, 2); break; case 9: go(0, 2); break; case 11: go(1, 2); break; case 12: go(3, 1); break; case 13: go(0, 1); break; case 14: go(3, 0); break; case 5: go(0, 3); go(2, 1); break; case 10: go(1, 0); go(3, 2); break; default: }
    }
    const out = []; while (next.size) { const s = next.keys().next().value, l = []; let k = s; while (next.has(k)) { const q = next.get(k); next.delete(k); l.push(q.p); k = q.to; } if (k === s && l.length > 7) out.push(l); }
    return out;
  }
  const area = (l) => { let s = 0; for (let i = 0; i < l.length; i++) { const a = l[i], b = l[(i + 1) % l.length]; s += a.x * b.y - b.x * a.y; } return s / 2; };
  /* a closed list of points as few lines and arcs, none farther from a point than tol: [{ a, b }] or [{ a, m, b }].
   * The pixel at a corner is always rounded: the pieces beside it are fitted without it, and the corner is where they meet. */
  function fit(l, tol) {
    const n = l.length, ang = (i) => { const at = (k) => l[(i + k + 2 * n) % n], u = P(at(-1).x - at(-6).x, at(-1).y - at(-6).y), v = P(at(6).x - at(1).x, at(6).y - at(1).y); return Math.abs(Math.atan2(u.x * v.y - u.y * v.x, u.x * v.x + u.y * v.y)); };
    const turn = l.map((p, i) => (n > 24 ? ang(i) : 0)), corners = turn.map((t, i) => i).filter((i) => { if (turn[i] < 0.6) return false; for (let k = -4; k <= 4; k++) { const j = (i + k + n) % n; if (turn[j] > turn[i] || (turn[j] === turn[i] && k < 0)) return false; } return true; });
    const s = corners.length ? corners[0] : 0, q = [...l.slice(s), ...l.slice(0, s + 1)], N = q.length - 1, stops = [...(corners.length ? corners.map((c) => c - s) : [0]), N], out = [], sharp = corners.length > 0, gap = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
    const straight = (i, j) => { const a = q[i], b = q[j], L = gap(a, b); if (L < 1e-9) return false; for (let k = i + 1; k < j; k++) if (Math.abs((b.x - a.x) * (q[k].y - a.y) - (b.y - a.y) * (q[k].x - a.x)) / L > tol) return false; return true; };
    const circle = (a, b, c) => { const d = 2 * (a.x * (b.y - c.y) + b.x * (c.y - a.y) + c.x * (a.y - b.y)); if (Math.abs(d) < 1e-9) return null; const A = a.x * a.x + a.y * a.y, B = b.x * b.x + b.y * b.y, C = c.x * c.x + c.y * c.y, o = P((A * (b.y - c.y) + B * (c.y - a.y) + C * (a.y - b.y)) / d, (A * (c.x - b.x) + B * (a.x - c.x) + C * (b.x - a.x)) / d); return { o, r: gap(a, o) }; };
    const arc = (i, j) => { const w = circle(q[i], q[(i + j) >> 1], q[j]); if (!w || w.r > 1e5) return false; let sum = 0; for (let k = i; k <= j; k++) { if (Math.abs(gap(q[k], w.o) - w.r) > tol) return false; if (k > i) { const u = P(q[k - 1].x - w.o.x, q[k - 1].y - w.o.y), v = P(q[k].x - w.o.x, q[k].y - w.o.y); sum += Math.atan2(u.x * v.y - u.y * v.x, u.x * v.x + u.y * v.y); } } return Math.abs(sum) < 3 && Math.abs(sum) > 1e-3; };
    const far = (i, ok, min, end) => { let good = i + min; if (good > end || (min > 1 && !ok(i, good))) return i; let step = 2 * min; while (i + step <= end && ok(i, i + step)) { good = i + step; step *= 2; } let hi = Math.min(end, i + step); if (hi === end && ok(i, end)) return end; while (hi - good > 1) { const k = (good + hi) >> 1; if (ok(i, k)) good = k; else hi = k; } return good; };
    for (let c = 0; c + 1 < stops.length; c++) {
      const len = stops[c + 1] - stops[c], skip = sharp && len > 12 ? 3 : 0, i0 = stops[c] + skip, end = stops[c + 1] - skip;
      for (let i = i0; i < end;) { const a = far(i, straight, 1, end), b = Math.max(far(i, arc, 6, end), far(i, arc, 14, end)); if (b > a + 2) { out.push({ a: q[i], m: q[(i + b) >> 1], b: q[b], i, j: b }); i = b; } else { out.push({ a: q[i], b: q[a], i, j: a }); i = a; } }
      if (out.length) out[out.length - 1].corner = sharp ? q[stops[c + 1]] : null;
    }
    const best = (s) => { let i = s.i, j = s.j; if (j - i > 6) { i++; j--; } const m = j - i + 1; let x = 0, y = 0; for (let k = i; k <= j; k++) { x += q[k].x; y += q[k].y; } x /= m; y /= m; let xx = 0, xy = 0, yy = 0; for (let k = i; k <= j; k++) { const u = q[k].x - x, v = q[k].y - y; xx += u * u; xy += u * v; yy += v * v; } const w = Math.atan2(2 * xy, xx - yy) / 2; return { x, y, c: Math.cos(w), s: Math.sin(w) }; };
    for (const e of out) if (e.m) e.w = circle(e.a, e.m, e.b); else e.l = best(e);
    const cross2 = (u, v) => { const d = u.c * v.s - u.s * v.c; if (Math.abs(d) < 0.17) return null; const k = ((v.x - u.x) * v.s - (v.y - u.y) * v.c) / d; return P(u.x + k * u.c, u.y + k * u.s); }, on = (e, p) => { if (e.l) { const d = (p.x - e.l.x) * e.l.c + (p.y - e.l.y) * e.l.s; return P(e.l.x + d * e.l.c, e.l.y + d * e.l.s); } const { o, r } = e.w, g = gap(p, o) || 1; return P(o.x + (p.x - o.x) * r / g, o.y + (p.y - o.y) * r / g); };
    /* where two neighbours meet, near a point: on both of them if that is possible */
    const meet = (u, v, near) => { const c = u.l && v.l ? cross2(u.l, v.l) : null; if (c && gap(c, near) < 6) return c; if (u.l && v.l) return near; let p = near; for (let k = 0; k < 40; k++) p = on(v, on(u, p)); return gap(p, near) < 4 && gap(on(u, p), p) < 0.05 ? p : near; };
    /* a tiny piece is taken up by its neighbours */
    for (let i = 0; i < out.length && out.length > 3; i++) { const e = out[i], p = out[(i + out.length - 1) % out.length]; if (gap(e.a, e.b) > 1.6 || p.corner) continue; const c = P((e.a.x + e.b.x) / 2, (e.a.y + e.b.y) / 2); p.b = c; p.corner = e.corner; out[(i + 1) % out.length].a = e.corner ? out[(i + 1) % out.length].a : c; out.splice(i--, 1); }
    for (let i = 0; i < out.length; i++) { const e = out[i], k = out[(i + 1) % out.length]; let c = e.b; if (e.corner) c = meet(e, k, e.corner); else if (e.l && k.l) c = cross2(e.l, k.l) || e.b; if (gap(c, e.b) > 9) c = e.corner || e.b; e.b = c; k.a = c; }
    return out;
  }
  /* the letters of a text object as areas: [{ outer: [segments], holes: [[segments]] }] in drawing units, about its own place, not turned */
  function of(ent) {
    const e = { ...ent, x: 0, y: 0, rot: 0, plane: undefined, id: undefined }; for (const k of Object.keys(e)) if (k[0] === '_') delete e[k];
    const prims = Ent.prims(e).filter((p) => ['text', 'seg', 'tri'].includes(p.k)), h = Math.max(...prims.filter((p) => p.k === 'text').map((p) => p.h), 0) || e.h || 2.5; if (!prims.some((p) => p.k === 'text')) return [];
    let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity; const see = (p) => { x1 = Math.min(x1, p.x); y1 = Math.min(y1, p.y); x2 = Math.max(x2, p.x); y2 = Math.max(y2, p.y); };
    for (const p of prims) if (p.k === 'text') Ent.textRect(p).forEach(see); else if (p.k === 'seg') { see(p.a); see(p.b); } else p.pts.forEach(see);
    x1 -= 0.6 * h; x2 += 0.6 * h; y1 -= 0.6 * h; y2 += 0.7 * h; const k = Math.min(256 / h, Math.sqrt(16e6 / ((x2 - x1) * (y2 - y1))), 16000 / (x2 - x1), 16000 / (y2 - y1)); if (k * h < 48) throw new Error('the text is too long for one step; use shorter pieces');
    const w = Math.ceil((x2 - x1) * k), H = Math.ceil((y2 - y1) * k), cv = document.createElement('canvas'); cv.width = w; cv.height = H; const c = cv.getContext('2d', { willReadFrequently: true }), X = (p) => (p.x - x1) * k, Y = (p) => (y2 - p.y) * k;
    c.fillStyle = c.strokeStyle = '#000'; c.lineCap = 'round'; c.lineJoin = 'round';
    for (const p of prims) {
      if (p.k === 'seg') { c.lineCap = 'butt'; c.lineWidth = 0.07 * h * k; c.beginPath(); c.moveTo(X(p.a), Y(p.a)); c.lineTo(X(p.b), Y(p.b)); c.stroke(); c.lineCap = 'round'; continue; }
      if (p.k === 'tri') { c.beginPath(); p.pts.forEach((q, i) => (i ? c.lineTo(X(q), Y(q)) : c.moveTo(X(q), Y(q)))); c.closePath(); c.fill(); continue; }
      if (p.shx && typeof SHXFonts !== 'undefined' && SHXFonts.canDraw(p.s)) {      // single-line letters get the width of a cutter
        const lay = SHXFonts.layout(p.s, p.h, p.shx, { wf: p.wf || 1, align: p.align || 'left', rot: p.rot || 0, x: p.p.x, y: p.p.y, italic: !!p.italic }); c.lineWidth = p.h * k * (p.bold ? 0.16 : 0.1);
        c.beginPath(); for (const l of lay.polylines) l.forEach((q, i) => (i ? c.lineTo(X(q), Y(q)) : c.moveTo(X(q), Y(q)))); c.stroke(); continue;
      }
      c.save(); c.translate(X(p.p), Y(p.p)); c.rotate(-(p.rot || 0)); if (p.wf && p.wf !== 1) c.scale(p.wf, 1); c.font = `${p.italic ? 'italic ' : ''}${p.bold ? 'bold ' : ''}${p.h * k}px ${Ent.fontCss(p.font)}`; c.textAlign = p.align || 'left'; c.textBaseline = 'alphabetic'; c.fillText(p.s, 0, 0); c.restore();
    }
    const d = c.getImageData(0, 0, w, H).data, a = new Uint8Array(w * H); for (let i = 0, j = 3; i < a.length; i++, j += 4) a[i] = d[j];
    const px = Math.max(0.3, k * h * 0.0014), loops = contours(a, w, H).filter((l) => Math.abs(area(l)) > 12).map((l) => ({ l, A: area(l), f: fit(l, px) })), sign = Math.sign(loops.reduce((m, q) => (Math.abs(q.A) > Math.abs(m) ? q.A : m), 0)), inside = (p, l) => { let r = false; for (let i = 0, j = l.length - 1; i < l.length; j = i++) if ((l[i].y > p.y) !== (l[j].y > p.y) && p.x < (l[j].x - l[i].x) * (p.y - l[i].y) / (l[j].y - l[i].y) + l[i].x) r = !r; return r; };
    const back = (q) => P((q.x + 0.5) / k + x1, y2 - (q.y + 0.5) / k), seg = (s) => (s.m ? { a: back(s.a), m: back(s.m), b: back(s.b) } : { a: back(s.a), b: back(s.b) }), outer = loops.filter((q) => Math.sign(q.A) === sign && q.f.length > 1), holes = loops.filter((q) => Math.sign(q.A) !== sign && q.f.length > 1);
    const res = outer.map((o) => ({ o, outer: o.f.map(seg), holes: [] })); for (const q of holes) { const own = res.filter((r) => inside(q.l[0], r.o.l)).sort((r, s) => Math.abs(r.o.A) - Math.abs(s.o.A))[0]; if (own) own.holes.push(q.f.map(seg)); }
    return res.map(({ outer: u, holes: v }) => ({ outer: u, holes: v }));
  }
  const map = (areas, f) => { const g = (l) => l.map((s) => (s.m ? { a: f(s.a), m: f(s.m), b: f(s.b) } : { a: f(s.a), b: f(s.b) })); return areas.map((r) => ({ outer: g(r.outer), holes: r.holes.map(g) })); };
  /* points along an outline, for the preview and for measuring */
  function points(l) {
    const out = []; for (const s of l) { out.push(s.a); if (!s.m) continue; const { a, m, b } = s, d = 2 * (a.x * (m.y - b.y) + m.x * (b.y - a.y) + b.x * (a.y - m.y)); if (Math.abs(d) < 1e-15) continue; const A = a.x * a.x + a.y * a.y, B = m.x * m.x + m.y * m.y, C = b.x * b.x + b.y * b.y, o = P((A * (m.y - b.y) + B * (b.y - a.y) + C * (a.y - m.y)) / d, (A * (b.x - m.x) + B * (a.x - b.x) + C * (m.x - a.x)) / d), r = Math.hypot(a.x - o.x, a.y - o.y), t = (p) => Math.atan2(p.y - o.y, p.x - o.x), t0 = t(a), norm = (v) => ((v % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI), full = norm(t(b) - t0), ccw = norm(t(m) - t0) < full, sw = ccw ? full : full - 2 * Math.PI, n = Math.max(2, Math.ceil(Math.abs(sw) / 0.3)); for (let i = 1; i < n; i++) out.push(P(o.x + r * Math.cos(t0 + sw * i / n), o.y + r * Math.sin(t0 + sw * i / n))); }
    return out;
  }
  const box = (areas) => { let b = [Infinity, Infinity, -Infinity, -Infinity]; for (const r of areas) for (const p of points(r.outer)) b = [Math.min(b[0], p.x), Math.min(b[1], p.y), Math.max(b[2], p.x), Math.max(b[3], p.y)]; return b; };
  const size = (areas) => areas.reduce((s, r) => s + Math.abs(area(points(r.outer))) - r.holes.reduce((q, l) => q + Math.abs(area(points(l))), 0), 0);
  return { of, fit, contours, map, points, box, size };
})();

const LetterTool = (() => {
  const isPt = (r) => r && typeof r.x === 'number', req = (type, prompt, o = {}) => ({ type, prompt, ...o }), fmt = (v) => Ent.fmt(v), arr = (p) => [p.x, p.y, p.z || 0], pt = (a) => ({ x: a[0], y: a[1], z: a[2] }), { add, sub, mul, dot, cross, len, norm } = CSG3.vec;
  const in3D = () => !!(window.View3D && View3D.active()), ready = () => !!(window.Kernel && Kernel.ok()), rot = (r) => (p) => ({ x: p.x * Math.cos(r) - p.y * Math.sin(r), y: p.x * Math.sin(r) + p.y * Math.cos(r) });
  /* the plane of the letters at a point of a face: level or upright to read, along the axis of a lying shaft */
  function planeAt(p, n, axis) {
    const lying = axis && Math.abs(axis[2]) < 0.5, x = Math.abs(n[2]) > 0.7 ? (lying ? norm(sub(axis, mul(n, dot(axis, n)))) : norm(sub([1, 0, 0], mul(n, n[0])))) : norm(cross([0, 0, 1], n)), flip = x[0] < -1e-9 && Math.abs(n[2]) > 0.7 ? -1 : 1, u = mul(x, flip); return { o: pt(p), x: pt(u), y: pt(cross(n, u)) };
  }
  /* the letters as one body between the heights z1 and z2 of their plane */
  function body(areas, z1, z2) {
    const R = Kernel.attempt('letters', (r) => r), v = (p) => [p.x, p.y, z1], wire = (l) => R.assembleWire(l.map((s) => (s.m ? R.makeThreePointArc(v(s.a), v(s.m), v(s.b)) : R.makeLine(v(s.a), v(s.b)))));
    const list = areas.map((r) => { const f = R.makeFace(wire(r.outer), r.holes.map(wire)); return R.basicFaceExtrusion(f, new R.Vector([0, 0, z2 - z1])); }); return list.length === 1 ? list[0] : Kernel.compound(list);
  }
  const vol = (s) => { try { return Math.abs(Kernel.massProps(s).volume); } catch (e) { return 0; } };
  /* letters on a shape. o: { areas (about the origin of pl), pl, h (up: raised, down: cut), round: { p, d, r, hole } or null } */
  function apply(shape, o) {
    const R = Kernel.attempt('letters', (r) => r), m = Solid3D.planeMat(o.pl), H = Math.abs(o.h), raise = o.h > 0, quick = { simplify: false }, v0 = vol(shape), flat = LetterShape.size(o.areas) * H; let tool;
    if (o.round) {      // the letters are laid on the round face straight along the look at them, and keep the same height everywhere
      const { p, d, r, hole } = o.round, b = LetterShape.box(o.areas), side = Solid3D.planeNormal3(o.pl), ax = arr(o.pl.x), ay = arr(o.pl.y), wide = Math.max(...[[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]]].map(([x, y]) => { const q = add(mul(ax, x), mul(ay, y)); return len(sub(q, mul(d, dot(q, d)))); }));
      if (wide > 0.85 * r) throw new Error(`the letters are too wide for a diameter of ${fmt(2 * r)}`); void side; const sink = r - Math.sqrt(r * r - wide * wide), out = hole ? -1 : 1, r1 = raise ? r : r - out * H, r2 = raise ? r + out * H : r, lo = Math.min(r1, r2) - (raise && !hole ? 0.02 * H : !raise && hole ? 0.02 * H : 0), hi = Math.max(r1, r2) + (raise && hole ? 0.02 * H : !raise && !hole ? 0.02 * H : 0);
      const [za, zb] = hole ? [-H - 0.1 * r, sink + H + 0.1 * r] : [-sink - H - 0.1 * r, H + 0.1 * r], prism = Kernel.placed(body(o.areas, za, zb), m), long = 4 * (Math.hypot(b[2] - b[0], b[3] - b[1]) + H), mid = add(p, mul(d, dot(sub(arr(o.pl.o), p), d) - long / 2)); if (lo <= 0) throw new Error('that is deeper than the middle of the shaft');
      tool = prism.intersect(R.makeCylinder(hi, long, mid, d).cut(R.makeCylinder(lo, long, mid, d), quick), quick);
    } else { const pad = Math.min(0.05 * H, 0.05); tool = Kernel.placed(raise ? body(o.areas, -pad, H) : body(o.areas, -H, pad), m); }
    let best = null; for (const how of [quick, {}]) { let s = null; try { s = raise ? shape.fuse(tool, how) : shape.cut(tool, how); } catch (e) { s = null; } if (!s || !Kernel.isValid(s)) continue; const dv = (vol(s) - v0) * (raise ? 1 : -1); if (dv > 1e-7 * flat && dv < flat * 1.3 + vol(tool) * 0.02) { best = s; break; } if (Math.abs(dv) <= 1e-7 * flat) throw new Error(raise ? 'the letters lie inside the solid' : 'there is no material under the letters'); }
    if (!best) throw new Error('the letters cannot be joined to this solid'); return best;
  }
  const fromRecipe = (base, n) => apply(base, n), why = (e) => (e && typeof e.message === 'string' && e.message ? e.message : 'the shape would not be a valid solid');
  let lastText = '', depth = { up: 1, down: 0.5 };

  function* LETTERS(api, raise) {
    if (!in3D()) { api.log('Letters on a solid need a 3D view: choose one, for example SWISO, then start the command again.', 'err'); return; }
    if (!ready()) { api.log('The 3D kernel is still loading; try again in a moment.', 'err'); return; }
    const S = api.S; let src = null, h = S.textHeight, turn = 0, style = S.textStyle;
    for (;;) {
      const s = yield req('string', 'Type the letters, or press Enter to click a text of the drawing'); if (typeof s === 'string' && s.trim()) { lastText = s; break; }
      const r = yield req('entity', 'Click a text of the drawing'); if (!r) return; const e = api.get(r.id != null ? r.id : r); if (e && (e.type === 'text' || e.type === 'mtext')) { src = e; h = e.h || h; break; } api.log('That is not a text.', 'err');
    }
    const make = () => { const e = src ? { ...src, h } : { type: 'text', text: lastText, h, align: 'left', style }, a = LetterShape.of(e); if (!a.length) return null; const b = LetterShape.box(a), c = { x: (b[0] + b[2]) / 2, y: (b[1] + b[3]) / 2 }, t = rot(turn); return LetterShape.map(a, (p) => t({ x: p.x - c.x, y: p.y - c.y })); };
    let areas; const again = () => { try { areas = make(); } catch (e) { api.log(`Cannot use this text: ${why(e)}.`, 'err'); areas = null; } if (!areas) api.log('There is nothing to draw in that text.', 'err'); return !!areas; }; if (!again()) return;
    const find = PressPull.finder(api), lines = (pl, k = 0) => { const n = Solid3D.planeNormal3(pl); return areas.flatMap((r) => [r.outer, ...r.holes]).map((l) => { const q = LetterShape.points(l).map((p) => add(arr(Ent.planeTo3D(pl, p)), mul(n, k))); return [...q, q[0]]; }); };
    /* the place under the pointer: { pl, host, round } */
    const place = (p, a) => {
      if (!a || a.host == null) return { pl: { o: { x: p.x, y: p.y, z: p.z || 0 }, x: { x: 1, y: 0, z: 0 }, y: { x: 0, y: 1, z: 0 } }, host: null };
      if (a.kind === 'round') { const w = a.wall, q = arr(p), t = dot(sub(q, w.axis.p), w.axis.d), c = add(w.axis.p, mul(w.axis.d, t)), out = norm(sub(q, c)), n = w.hole ? mul(out, -1) : out; return { pl: planeAt(add(c, mul(out, w.r)), n, w.axis.d), host: a.host, round: { p: w.axis.p.slice(), d: w.axis.d.slice(), r: w.r, hole: w.hole }, a }; }
      return { pl: planeAt(arr(p), a.n), host: a.host, a };
    };
    try {
      let at = null;
      for (;;) {
        find.changed(); let lp = null, la = null; api.preview = (c) => { if (!isPt(c)) return []; const k = `${c.x},${c.y},${c.z || 0}`; if (k !== lp) { lp = k; la = find.hover(c); } const q = place(c, la); return [...(la && la.host != null ? PressPull.show(la, PressPull.HOVER) : []), { type: 'hl3d', polys: lines(q.pl), color: PressPull.CHOSEN, wide: 2 }]; };
        const p = yield req('point', `Click the place on a face of a solid (letters ${fmt(h)} high)`, { options: ['Height', 'Rotation', 'Style'] }); api.preview = null;
        if (p && p.option === 'Height') { const v = yield req('distance', `Specify height of the letters <${fmt(h)}>`, { default: h }); if (typeof v === 'number' && Math.abs(v) > 1e-9) { h = Math.abs(v); if (!again()) return; } continue; }
        if (p && p.option === 'Rotation') { const v = yield req('angle', `Specify rotation of the letters <${fmt(turn * 180 / Math.PI)}>`, { default: turn * 180 / Math.PI }); if (typeof v === 'number') { turn = v * Math.PI / 180; if (!again()) return; } continue; }
        if (p && p.option === 'Style') { const names = Object.keys(WebCAD.doc.textStyles || {}), v = yield req('string', `Enter text style (${names.join(', ')}) <${style}>`, { default: style }), k = names.find((q) => q.toLowerCase() === String(v).trim().toLowerCase()); if (k) { style = k; if (src) src = { ...src, style: k }; if (!again()) return; } else api.log(`There is no text style "${v}".`, 'err'); continue; }
        if (!isPt(p)) return; const f = find.at(p); if (f && f.error) { api.log('Letters need a flat face, or a round one that goes all the way round.', 'err'); continue; } at = place(p, f && f.host != null ? f : null); break;
      }
      const n = Solid3D.planeNormal3(at.pl), free = at.host == null, def = raise || free ? depth.up : depth.down; api.preview = (c) => { const k = c && c.h != null ? c.h : 0; return [{ type: 'hl3d', polys: lines(at.pl), color: PressPull.CHOSEN, wide: 2 }, { type: 'hl3d', polys: lines(at.pl, raise || free ? k : -Math.abs(k)), color: PressPull.HOVER, wide: 2 }]; };
      const v = yield req('distance', free ? `Specify thickness of the letters <${fmt(def)}>` : raise ? `Specify height above the face, negative cuts the letters in <${fmt(def)}>` : `Specify depth of the letters <${fmt(def)}>`, { base: at.pl.o, zDir: raise || free ? n : mul(n, -1), default: def }); api.preview = null;
      if (typeof v !== 'number' || Math.abs(v) < 1e-9) return; const H = free ? Math.abs(v) : raise ? v : -Math.abs(v); if (H > 0) depth.up = H; else depth.down = -H;
      try {
        if (free) { const s = body(areas, 0, H), t = Kernel.placed(s, Solid3D.planeMat(at.pl)); if (!Kernel.isValid(t)) throw new Error('the outline of the letters is not closed'); api.add(Kernel.toEnt(t, 'Letters')); api.log(`Letters ${fmt(H)} thick made as a solid.`); } else {
          const e = api.get(at.host), o = { areas: LetterShape.map(areas, (p) => ({ x: +p.x.toFixed(7), y: +p.y.toFixed(7) })), pl: at.pl, h: H, round: at.round || null };
          if (!at.round && H > 0 && at.a && at.a.loops && !areas.every((r) => LetterShape.points(r.outer).every((q) => Ent.pointInLoops(Ent.planeFrom3D(at.a.pl || (at.a.pl = PressPull.planeOfFace(arr(at.pl.o), n)), Ent.planeTo3D(at.pl, q)), at.a.loops)))) api.log('Some letters reach over the edge of the face.', 'muted');
          const s = apply(Kernel.shapeOf(e), o), ent = { ...Kernel.toEnt(s, 'Solid'), ...Solid3D.keepProps(e) }, base = window.Features ? Features.nodeOf(e) : null; if (base) Features.stamp(ent, { op: 'letters', text: (src ? String(src.text || '') : lastText).slice(0, 60), ...o, base });
          api.remove(e.id); api.add(ent); api.log(H > 0 ? `Letters raised ${fmt(H)} above the face.` : `Letters cut ${fmt(-H)} deep into the face.`);
        }
        if (src && (S.delobj ?? 1) !== 0) api.remove(src.id);
      } catch (e) { api.log(`Cannot ${H > 0 ? 'raise' : 'cut'} the letters: ${why(e)}.`, 'err'); }
    } finally { api.preview = null; }
  }
  Object.assign(Commands.defs, {
    EMBOSS: [function* (api) { yield* LETTERS(api, true); }, 'Letters that stand on a flat or round face of a solid (a negative height cuts them in); in free space solid letters'],
    ENGRAVE: [function* (api) { yield* LETTERS(api, false); }, 'Letters cut into a flat or round face of a solid'],
  });
  Object.assign(Commands.aliases, { TEXTEMBOSS: 'EMBOSS', TEXT3D: 'EMBOSS', TEXTENGRAVE: 'ENGRAVE' });
  return { apply, body, fromRecipe, planeAt };
})();
Object.assign(window, { LetterShape, LetterTool });
