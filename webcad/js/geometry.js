/* WebCAD — 2D geometry helpers */
'use strict';

const G = (() => {
  const EPS = 1e-9;
  const TAU = Math.PI * 2;

  const pt = (x, y) => ({ x, y });
  const sub = (a, b) => pt(a.x - b.x, a.y - b.y);
  const add = (a, b) => pt(a.x + b.x, a.y + b.y);
  const mul = (a, s) => pt(a.x * s, a.y * s);
  const dot = (a, b) => a.x * b.x + a.y * b.y;
  const cross = (a, b) => a.x * b.y - a.y * b.x;
  const len = (a) => Math.hypot(a.x, a.y);
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const norm = (a) => { const l = len(a); return l < EPS ? pt(0, 0) : pt(a.x / l, a.y / l); };
  const perp = (a) => pt(-a.y, a.x);
  const angle = (a, b) => Math.atan2(b.y - a.y, b.x - a.x);
  const polar = (p, a, d) => pt(p.x + Math.cos(a) * d, p.y + Math.sin(a) * d);
  const mid = (a, b) => pt((a.x + b.x) / 2, (a.y + b.y) / 2);
  const lerp = (a, b, t) => pt(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t);
  const normAng = (a) => { a %= TAU; return a < 0 ? a + TAU : a; };
  const arcSpan = (a1, a2) => { const s = normAng(a2 - a1); return s < 1e-12 ? TAU : s; };
  const angInArc = (a, a1, a2) => normAng(a - a1) <= arcSpan(a1, a2) + 1e-9;
  const deg = (r) => r * 180 / Math.PI;
  const rad = (d) => d * Math.PI / 180;

  const projT = (p, a, b) => { const d = sub(b, a); const l2 = dot(d, d); return l2 < EPS ? 0 : dot(sub(p, a), d) / l2; };
  const closestOnSeg = (p, a, b) => lerp(a, b, Math.max(0, Math.min(1, projT(p, a, b))));
  const distPtSeg = (p, a, b) => dist(p, closestOnSeg(p, a, b));
  const distPtArc = (p, c, r, a1, a2) => {
    if (angInArc(angle(c, p), a1, a2)) return Math.abs(dist(p, c) - r);
    return Math.min(dist(p, polar(c, a1, r)), dist(p, polar(c, a2, r)));
  };

  /* Infinite line a-b vs infinite line c-d. t on a-b, u on c-d. */
  const llInt = (a, b, c, d) => {
    const r = sub(b, a), s = sub(d, c);
    const den = cross(r, s);
    if (Math.abs(den) < EPS) return null;
    const q = sub(c, a);
    const t = cross(q, s) / den, u = cross(q, r) / den;
    return { t, u, p: lerp(a, b, t) };
  };
  /* Infinite line a-b vs circle; returns t parameters. */
  const lcInt = (a, b, c, r) => {
    const d = sub(b, a), f = sub(a, c);
    const A = dot(d, d), B = 2 * dot(f, d), C = dot(f, f) - r * r;
    let disc = B * B - 4 * A * C;
    if (A < EPS || disc < -1e-9) return [];
    disc = Math.sqrt(Math.max(0, disc));
    if (disc < 1e-12) return [-B / (2 * A)];
    return [(-B - disc) / (2 * A), (-B + disc) / (2 * A)];
  };
  const ccInt = (c1, r1, c2, r2) => {
    const d = dist(c1, c2);
    if (d < EPS || d > r1 + r2 + 1e-9 || d < Math.abs(r1 - r2) - 1e-9) return [];
    const a = (r1 * r1 - r2 * r2 + d * d) / (2 * d);
    const h = Math.sqrt(Math.max(0, r1 * r1 - a * a));
    const m = add(c1, mul(sub(c2, c1), a / d));
    const ox = -(c2.y - c1.y) / d * h, oy = (c2.x - c1.x) / d * h;
    return h < 1e-12 ? [m] : [pt(m.x + ox, m.y + oy), pt(m.x - ox, m.y - oy)];
  };
  const circum = (p1, p2, p3) => {
    const d = 2 * (p1.x * (p2.y - p3.y) + p2.x * (p3.y - p1.y) + p3.x * (p1.y - p2.y));
    if (Math.abs(d) < EPS) return null;
    const s1 = p1.x * p1.x + p1.y * p1.y, s2 = p2.x * p2.x + p2.y * p2.y, s3 = p3.x * p3.x + p3.y * p3.y;
    return pt(
      (s1 * (p2.y - p3.y) + s2 * (p3.y - p1.y) + s3 * (p1.y - p2.y)) / d,
      (s1 * (p3.x - p2.x) + s2 * (p1.x - p3.x) + s3 * (p2.x - p1.x)) / d
    );
  };
  /* Arc through 3 points -> {c, r, a1, a2} (CCW from a1 to a2). */
  const arc3 = (p1, p2, p3) => {
    const c = circum(p1, p2, p3);
    if (!c) return null;
    const ccw = cross(sub(p2, p1), sub(p3, p2)) > 0;
    const A1 = angle(c, p1), A3 = angle(c, p3);
    return ccw ? { c, r: dist(c, p1), a1: A1, a2: A3 } : { c, r: dist(c, p1), a1: A3, a2: A1 };
  };

  /* Affine matrices m = [a,b,c,d,e,f]:  x' = a*x + c*y + e ;  y' = b*x + d*y + f */
  const ap = (m, p) => pt(m[0] * p.x + m[2] * p.y + m[4], m[1] * p.x + m[3] * p.y + m[5]);
  const av = (m, v) => pt(m[0] * v.x + m[2] * v.y, m[1] * v.x + m[3] * v.y);
  const mDet = (m) => m[0] * m[3] - m[1] * m[2];
  const mTranslate = (dx, dy) => [1, 0, 0, 1, dx, dy];
  const mRotate = (c, a) => {
    const co = Math.cos(a), si = Math.sin(a);
    return [co, si, -si, co, c.x - co * c.x + si * c.y, c.y - si * c.x - co * c.y];
  };
  const mScale = (c, s) => [s, 0, 0, s, c.x - s * c.x, c.y - s * c.y];
  const mMirror = (a, b) => {
    const t = angle(a, b), c2 = Math.cos(2 * t), s2 = Math.sin(2 * t);
    return [c2, s2, s2, -c2, a.x - c2 * a.x - s2 * a.y, a.y - s2 * a.x + c2 * a.y];
  };

  const pointInPoly = (p, poly) => {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const a = poly[i], b = poly[j];
      if ((a.y > p.y) !== (b.y > p.y) && p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x) inside = !inside;
    }
    return inside;
  };
  const inRect = (p, r) => p.x >= r.x1 && p.x <= r.x2 && p.y >= r.y1 && p.y <= r.y2;
  const segHitsRect = (a, b, r) => {
    if (inRect(a, r) || inRect(b, r)) return true;
    const c = [pt(r.x1, r.y1), pt(r.x2, r.y1), pt(r.x2, r.y2), pt(r.x1, r.y2)];
    for (let i = 0; i < 4; i++) {
      const res = llInt(a, b, c[i], c[(i + 1) % 4]);
      if (res && res.t >= 0 && res.t <= 1 && res.u >= 0 && res.u <= 1) return true;
    }
    return false;
  };
  const polyArea = (pts) => {
    let s = 0;
    for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; s += a.x * b.y - b.x * a.y; }
    return s / 2;
  };

  const rot = (v, a) => { const c = Math.cos(a), s = Math.sin(a); return { x: v.x * c - v.y * s, y: v.x * s + v.y * c }; };

  return {
    rot, EPS, TAU, pt, sub, add, mul, dot, cross, len, dist, norm, perp, angle, polar, mid, lerp,
    normAng, arcSpan, angInArc, deg, rad, projT, closestOnSeg, distPtSeg, distPtArc,
    llInt, lcInt, ccInt, circum, arc3, ap, av, mDet, mTranslate, mRotate, mScale, mMirror,
    pointInPoly, inRect, segHitsRect, polyArea,
  };
})();
