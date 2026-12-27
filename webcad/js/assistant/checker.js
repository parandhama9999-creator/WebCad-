// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Cadora Assistant — Drawing Checker: fixed rules in code, no LLM.
 * Pure over plain entity objects ({type, layer, ...geometry, id}) so it runs in node tests.
 * Issues: {rule, message, entityId, bbox} — bbox lets the panel zoom to the entity. */
'use strict';

(() => {
  const EPS = 1e-9;
  const r3 = (v) => Math.round(v * 1000) / 1000;
  const P = (x, y) => ({ x, y });
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

  function bboxOf(e) {
    if (!e) return null;
    let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
    const add = (x, y) => { if (x < x1) x1 = x; if (y < y1) y1 = y; if (x > x2) x2 = x; if (y > y2) y2 = y; };
    switch (e.type) {
      case 'line': add(e.x1, e.y1); add(e.x2, e.y2); break;
      case 'circle': add(e.cx - e.r, e.cy - e.r); add(e.cx + e.r, e.cy + e.r); break;
      case 'arc': {
        for (let i = 0; i <= 24; i++) { const a = e.a1 + ((e.a2 - e.a1) * i) / 24; add(e.cx + e.r * Math.cos(a), e.cy + e.r * Math.sin(a)); }
        break;
      }
      case 'ellipse': add(e.cx - e.ra, e.cy - e.rb); add(e.cx + e.ra, e.cy + e.rb); break;
      case 'pline': case 'spline': case 'wipeout': (e.pts || []).forEach((p) => add(p.x != null ? p.x : p[0], p.y != null ? p.y : p[1])); break;
      case 'hatch': case 'region': (e.loops || []).forEach((l) => l.forEach((p) => add(p.x != null ? p.x : p[0], p.y != null ? p.y : p[1]))); break;
      case 'dim': add(e.x1 || 0, e.y1 || 0); add(e.x2 || 0, e.y2 || 0); add(e.ox || 0, e.oy || 0); break;
      case 'text': case 'mtext': add(e.x || 0, e.y || 0); add((e.x || 0) + (e.w || (e.h || 0) * 4), (e.y || 0) + (e.h || 0)); break;
      default: add(e.x != null ? e.x : e.cx || 0, e.y != null ? e.y : e.cy || 0);
    }
    if (x1 === Infinity) return { x1: 0, y1: 0, x2: 0, y2: 0 };
    return { x1, y1, x2, y2 };
  }

  function signature(e) {
    const k = (v) => r3(Number(v) || 0);
    switch (e.type) {
      case 'line': {
        const a = `${k(e.x1)},${k(e.y1)}`, b = `${k(e.x2)},${k(e.y2)}`;
        return `line|${a < b ? `${a};${b}` : `${b};${a}`}`;
      }
      case 'circle': return `circle|${k(e.cx)},${k(e.cy)},${k(e.r)}`;
      case 'arc': return `arc|${k(e.cx)},${k(e.cy)},${k(e.r)},${k(e.a1)},${k(e.a2)}`;
      case 'pline': case 'spline': return `${e.type}|${e.closed ? 1 : 0}|${(e.pts || []).map((p) => `${k(p.x != null ? p.x : p[0])},${k(p.y != null ? p.y : p[1])}`).join(';')}`;
      case 'text': case 'mtext': return `${e.type}|${k(e.x)},${k(e.y)},${k(e.h)}|${e.text || ''}`;
      case 'insert': return `insert|${e.name || ''}|${k(e.x)},${k(e.y)}`;
      case 'ellipse': return `ellipse|${k(e.cx)},${k(e.cy)},${k(e.ra)},${k(e.rb)},${k(e.rot || 0)}${e.a1 == null ? '' : `,${k(e.a1)},${k(e.a2)}`}`;
      case 'dim': return `dim|${e.kind || ''}|${k(e.x1)},${k(e.y1)},${k(e.x2)},${k(e.y2)},${k(e.r)}`;
      default: return `${e.type || '?'}|${k(e.x != null ? e.x : e.cx)},${k(e.y != null ? e.y : e.cy)}`;
    }
  }

  function dimExpected(e) {
    if (e.kind === 'rad') return e.r;
    if (e.kind === 'dia') return 2 * e.r;
    if (e.kind === 'ang') return null; // angles need the arc geometry; only zero-check applies
    const a = P(e.x1 || 0, e.y1 || 0), b = P(e.x2 || 0, e.y2 || 0);
    if (e.rot != null && Math.abs(e.rot) < 1e-9) return Math.abs(b.x - a.x);
    if (e.rot != null && Math.abs(Math.abs(e.rot) - Math.PI / 2) < 1e-9) return Math.abs(b.y - a.y);
    return dist(a, b);
  }

  function check(entities, opts) {
    const o = Object.assign({ tolerance: 0.5, layer0: true }, opts || {});
    const list = (entities || []).filter((e) => e && typeof e === 'object');
    const issues = [];
    const add = (rule, e, message) => issues.push({ rule, message, entityId: e.id != null ? e.id : null, bbox: bboxOf(e) });

    /* duplicates (identical geometry + type) */
    const seen = new Map();
    for (const e of list) {
      const sig = signature(e);
      if (seen.has(sig)) add('duplicate', e, `Duplicate ${e.type} — identical to object #${seen.get(sig).id != null ? seen.get(sig).id : 'earlier'}.`);
      else seen.set(sig, e);
    }

    /* overlapping circles: partially intersect (not duplicates, not nested/concentric) */
    const circles = list.filter((e) => e.type === 'circle' && e.r > EPS);
    for (let i = 0; i < circles.length; i++) {
      for (let j = i + 1; j < circles.length; j++) {
        const a = circles[i], b = circles[j];
        const d = dist({ x: a.cx, y: a.cy }, { x: b.cx, y: b.cy });
        if (d <= 0.001) continue; // concentric or duplicate
        if (d < a.r + b.r - 0.001 && d > Math.abs(a.r - b.r) + 0.001) {
          add('overlap', b, `Circle overlaps circle #${a.id != null ? a.id : '?'} (centres ${r3(d)} apart).`);
        }
      }
    }

    for (const e of list) {
      /* zero-length / empty geometry */
      if (e.type === 'line' && dist({ x: e.x1 || 0, y: e.y1 || 0 }, { x: e.x2 || 0, y: e.y2 || 0 }) < 1e-9) add('zero-length', e, 'Zero-length line.');
      else if (e.type === 'circle' && !(e.r > EPS)) add('zero-length', e, 'Circle with zero radius.');
      else if (e.type === 'arc' && (!(e.r > EPS) || Math.abs((e.a2 || 0) - (e.a1 || 0)) < EPS)) add('zero-length', e, 'Arc with zero radius or span.');
      else if (e.type === 'ellipse' && (!(e.ra > EPS) || !(e.rb > EPS))) add('zero-length', e, 'Ellipse with a zero axis.');
      else if ((e.type === 'text' || e.type === 'mtext') && !(e.h > EPS)) add('zero-length', e, 'Text with zero height.');
      else if (e.type === 'pline' || e.type === 'spline') {
        const pts = e.pts || [];
        if (pts.length >= 2 && pts.every((p) => dist(P(p.x != null ? p.x : p[0], p.y != null ? p.y : p[1]), P(pts[0].x != null ? pts[0].x : pts[0][0], pts[0].y != null ? pts[0].y : pts[0][1])) < EPS)) {
          add('zero-length', e, 'Polyline whose points are all the same.');
        }
      }

      /* open profiles that look closed */
      if (e.type === 'pline' && !e.closed && (e.pts || []).length >= 3) {
        const pts = e.pts, a = pts[0], b = pts[pts.length - 1];
        const d = dist(P(a.x != null ? a.x : a[0], a.y != null ? a.y : a[1]), P(b.x != null ? b.x : b[0], b.y != null ? b.y : b[1]));
        if (d < o.tolerance) add('open-profile', e, `Polyline is not closed, but its ends are ${r3(d)} apart — set it closed or join the ends.`);
      }
      if (e.type === 'hatch' && (e.loops || []).length) {
        for (const loop of e.loops) {
          if (loop.length >= 3) {
            const a = loop[0], b = loop[loop.length - 1];
            const d = dist(P(a.x != null ? a.x : a[0], a.y != null ? a.y : a[1]), P(b.x != null ? b.x : b[0], b.y != null ? b.y : b[1]));
            if (d > o.tolerance) { add('open-profile', e, `Hatch boundary is open (gap ${r3(d)}) — hatch may fail or leak.`); break; }
          }
        }
      }

      /* layer 0 */
      if (o.layer0 && (e.layer || '0') === '0') add('layer-0', e, `${e.type} is on layer 0 — put drawing objects on named layers.`);
    }

    /* inconsistent text heights per layer (minority heights vs the modal height) */
    const groups = new Map();
    for (const e of list) {
      if (e.type !== 'text' && e.type !== 'mtext') continue;
      const key = e.layer || '0';
      if (!groups.has(key)) groups.set(key, new Map());
      const h = r3(e.h || 0);
      const m = groups.get(key);
      m.set(h, (m.get(h) || 0) + 1);
    }
    for (const [layer, heights] of groups) {
      let total = 0, modal = null, modalN = 0;
      for (const [h, n] of heights) { total += n; if (n > modalN) { modalN = n; modal = h; } }
      if (total < 3 || modal == null || modal <= 0) continue;
      for (const e of list) {
        if ((e.type !== 'text' && e.type !== 'mtext') || (e.layer || '0') !== layer) continue;
        const h = r3(e.h || 0);
        if (h > 0 && Math.abs(h - modal) > 0.01 * modal) add('text-height', e, `Text height ${h} differs from the usual ${modal} on layer "${layer}".`);
      }
    }

    /* dimensions whose stated value does not match the geometry */
    for (const e of list) {
      if (e.type !== 'dim') continue;
      const expected = dimExpected(e);
      if (expected != null && !(expected > EPS)) { add('dim-mismatch', e, 'Dimension measures zero length.'); continue; }
      let stated = null;
      if (typeof e.value === 'number' && isFinite(e.value)) stated = e.value;
      else if (typeof e.text === 'string' && e.text && !e.text.includes('<>')) {
        const m = /-?\d+(?:\.\d+)?/.exec(e.text.replace(/,/g, ''));
        if (m) stated = Number(m[0]);
      }
      if (stated != null && expected != null && Math.abs(stated - expected) > 0.01 * Math.max(1, Math.abs(expected)) + 0.001) {
        add('dim-mismatch', e, `Dimension says ${stated} but the geometry measures ${r3(expected)}.`);
      }
    }

    return issues;
  }

  function summary(issues) {
    const counts = {};
    for (const i of issues || []) counts[i.rule] = (counts[i.rule] || 0) + 1;
    return counts;
  }

  const RULES = ['duplicate', 'overlap', 'open-profile', 'zero-length', 'layer-0', 'text-height', 'dim-mismatch'];
  const api = { check, summary, bboxOf, signature, RULES };
  const g = typeof window !== 'undefined' ? window : globalThis;
  g.WebCADAssistantChecker = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
