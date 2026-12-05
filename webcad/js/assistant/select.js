// Copyright (C) 2026 Parandhama. All Rights Reserved. Commercial software — see LICENSE.
/* WebCAD Assistant — natural-language selection filters.
 * "select circles under 10 mm on HOLES layer" -> {types:['circle'], maxSize:10, layer:'HOLES'}
 * The LLM fallback emits one line in the same grammar: SELECT type=circle maxSize=10 layer=HOLES
 * Parsing and matching are pure (node-testable); the panel applies the ids with api.setSelection(). */
'use strict';

(() => {
  const TYPE_WORDS = {
    circle: 'circle', circles: 'circle', disc: 'circle', discs: 'circle', disk: 'circle', disks: 'circle',
    line: 'line', lines: 'line',
    arc: 'arc', arcs: 'arc',
    text: 'text', texts: 'text',
    mtext: 'mtext',
    polyline: 'pline', polylines: 'pline', pline: 'pline', plines: 'pline',
    rectangle: 'pline', rectangles: 'pline', rect: 'pline', rects: 'pline',
    insert: 'insert', inserts: 'insert', block: 'insert', blocks: 'insert',
    dimension: 'dim', dimensions: 'dim', dim: 'dim', dims: 'dim',
    hatch: 'hatch', hatches: 'hatch',
    ellipse: 'ellipse', ellipses: 'ellipse',
    spline: 'spline', splines: 'spline',
    solid: 'solid', solids: 'solid',
    point: 'point', points: 'point',
    image: 'image', images: 'image',
  };
  const COLOURS = { red: 1, yellow: 2, green: 3, cyan: 4, blue: 5, magenta: 6, white: 7, black: 7, grey: 8, gray: 8 };
  const UNIT_FACTOR = { mm: 1, cm: 10, in: 25.4, inch: 25.4, inches: 25.4, m: 1000 };

  function dist(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }

  function bboxOf(e) {
    if (!e) return { x1: 0, y1: 0, x2: 0, y2: 0 };
    let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
    const add = (x, y) => { if (x < x1) x1 = x; if (y < y1) y1 = y; if (x > x2) x2 = x; if (y > y2) y2 = y; };
    switch (e.type) {
      case 'line': add(e.x1, e.y1); add(e.x2, e.y2); break;
      case 'circle': add(e.cx - e.r, e.cy - e.r); add(e.cx + e.r, e.cy + e.r); break;
      case 'arc': for (let i = 0; i <= 24; i++) { const a = e.a1 + ((e.a2 - e.a1) * i) / 24; add(e.cx + e.r * Math.cos(a), e.cy + e.r * Math.sin(a)); } break;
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

  /* The "size" a filter compares against, per entity type. */
  function sizeOf(e) {
    if (!e) return 0;
    switch (e.type) {
      case 'circle': return 2 * (e.r || 0);
      case 'arc': return 2 * (e.r || 0);
      case 'ellipse': return 2 * Math.max(e.ra || 0, e.rb || 0);
      case 'line': return dist({ x: e.x1 || 0, y: e.y1 || 0 }, { x: e.x2 || 0, y: e.y2 || 0 });
      case 'text': case 'mtext': return e.h || 0;
      case 'dim': return e.kind === 'rad' ? (e.r || 0) : e.kind === 'dia' ? 2 * (e.r || 0) : dist({ x: e.x1 || 0, y: e.y1 || 0 }, { x: e.x2 || 0, y: e.y2 || 0 });
      default: { const b = bboxOf(e); return Math.max(b.x2 - b.x1, b.y2 - b.y1); }
    }
  }

  function numWithUnit(s) {
    const m = /(\d+(?:\.\d+)?)\s*(mm|cm|inches|inch|in|m)?\b/.exec(String(s || ''));
    if (!m) return null;
    const v = Number(m[1]) * (UNIT_FACTOR[m[2] || 'mm'] || 1);
    return isFinite(v) ? v : null;
  }
  function numAfter(re, s) { const m = re.exec(s); return m ? numWithUnit(m[0].replace(/^[^\d]*/, '')) : null; }

  function parseSelect(text) {
    const raw = String(text || '');
    const s = raw.toLowerCase().replace(/[Øø⌀]/g, 'd');
    if (!/\b(select|pick|choose|highlight)\b/.test(s)) return null;
    const out = {};

    /* type(s): first type word found ("circles", "lines and arcs" -> both) */
    const types = new Set();
    for (const w of Object.keys(TYPE_WORDS)) {
      if (new RegExp(`\\b${w}\\b`).test(s)) types.add(TYPE_WORDS[w]);
    }
    if (types.size === 1 && types.has('text') && /\bmtext\b/.test(s)) types.delete('text');
    if (types.size) out.types = [...types];

    /* size range */
    let m = /between\s+(\d+(?:\.\d+)?\s*(?:mm|cm|in|m)?)\s+and\s+(\d+(?:\.\d+)?\s*(?:mm|cm|in|m)?)/.exec(s);
    if (m) {
      const a = numWithUnit(m[1]), b = numWithUnit(m[2]);
      if (a != null && b != null) { out.minSize = Math.min(a, b); out.maxSize = Math.max(a, b); }
    } else {
      const mx = numAfter(/(under|below|less than|smaller than|shorter than|at most|no bigger than|max(?:imum)? of?)\s*(\d+(?:\.\d+)?\s*(?:mm|cm|in|m)?)/, s);
      const mn = numAfter(/(over|above|more than|bigger than|larger than|longer than|at least|minimum of?)\s*(\d+(?:\.\d+)?\s*(?:mm|cm|in|m)?)/, s);
      if (mx != null) out.maxSize = mx;
      if (mn != null) out.minSize = mn;
      if (out.maxSize == null && out.minSize == null) {
        const ex = numAfter(/(?:exactly|of|diameter|dia|size)\s*(\d+(?:\.\d+)?\s*(?:mm|cm|in|m)?)\b/, s);
        if (ex != null && /\b(exactly|diameter|dia|size)\b/.test(s)) { out.minSize = ex; out.maxSize = ex; }
      }
    }

    /* layer */
    let lm = /layer\s+['"]?([a-z0-9_.\-]+)['"]?/i.exec(raw) || /on\s+(?:the\s+)?['"]?([A-Za-z][A-Za-z0-9_.\-]*)['"]?\s+layer/i.exec(raw);
    if (!lm) lm = /on\s+['"]?([A-Z][A-Z0-9_.\-]*)['"]?(?=\s+(?:layer|with|under|over|that|and|$))/i.exec(raw);
    if (lm) out.layer = lm[1];

    /* colour */
    const cm = /(?:colour|color)\s*(\d{1,3})/i.exec(s) || /(?:^|\s)(red|yellow|green|cyan|blue|magenta|white|black|grey|gray)(?:\s|$)/.exec(s);
    if (cm) {
      const v = COLOURS[cm[1]];
      out.color = v != null ? v : Number(cm[1]);
      if (!(out.color >= 1 && out.color <= 255)) delete out.color;
    }

    /* text content */
    const tm = /containing\s+["']?([^"']+)["']?/i.exec(raw) || /\bwith text\s+["']?([^"']+)["']?/i.exec(raw);
    if (tm) out.text = tm[1].trim();

    return Object.keys(out).length ? out : null;
  }

  /* One-line filter grammar (also the LLM fallback output): SELECT type=circle,line minSize=2 maxSize=10 layer=HOLES color=1 text=foo */
  function parseFilterLine(line) {
    const m = /^\s*SELECT\b(.*)$/i.exec(String(line || ''));
    if (!m) return null;
    const out = {};
    const kv = {};
    for (const tok of m[1].trim().split(/\s+/).filter(Boolean)) {
      const eq = tok.indexOf('=');
      if (eq < 1) return null;
      kv[tok.slice(0, eq).toLowerCase()] = tok.slice(eq + 1);
    }
    if (kv.type != null) {
      const ts = kv.type.split(',').map((t) => TYPE_WORDS[t.toLowerCase().replace(/s$/, '')] || TYPE_WORDS[t.toLowerCase()] || t.toLowerCase()).filter(Boolean);
      if (ts.length) out.types = [...new Set(ts)];
    }
    const num = (v) => { const n = Number(v); return isFinite(n) ? n : null; };
    const mn = num(kv.minsize != null ? kv.minsize : kv.min);
    const mx = num(kv.maxsize != null ? kv.maxsize : kv.max);
    if (mn != null) out.minSize = mn;
    if (mx != null) out.maxSize = mx;
    if (kv.layer) out.layer = kv.layer;
    const col = num(kv.color != null ? kv.color : kv.colour);
    if (col != null) out.color = col;
    if (kv.text) out.text = kv.text;
    return Object.keys(out).length ? out : null;
  }

  function matches(e, filter, layerColor) {
    if (!e || !filter) return false;
    if (filter.types && filter.types.length && !filter.types.includes(e.type)) return false;
    if (filter.layer != null && (e.layer || '0') !== filter.layer) return false;
    if (filter.color != null) {
      const c = e.color != null ? e.color : (layerColor ? layerColor(e.layer || '0') : 7);
      if (c !== filter.color) return false;
    }
    if (filter.minSize != null || filter.maxSize != null) {
      const s = sizeOf(e), EPS = 1e-6;
      if (filter.minSize != null && filter.maxSize != null && filter.minSize === filter.maxSize) {
        if (Math.abs(s - filter.minSize) > 0.01 + 0.001 * filter.minSize) return false;
      } else {
        if (filter.minSize != null && s < filter.minSize - EPS) return false;
        if (filter.maxSize != null && s > filter.maxSize + EPS) return false;
      }
    }
    if (filter.text != null) {
      const t = String(e.text || '');
      if (!t.toLowerCase().includes(String(filter.text).toLowerCase())) return false;
    }
    return true;
  }

  /* entities: plain entity objects; layers: [{name,color}] */
  function applyFilter(entities, layers, filter) {
    const byName = new Map((layers || []).map((l) => [l.name, l.color]));
    const layerColor = (n) => (byName.has(n) ? byName.get(n) : 7);
    return (entities || []).filter((e) => matches(e, filter, layerColor));
  }

  function describe(filter) {
    if (!filter) return 'no filter';
    const p = [];
    if (filter.types && filter.types.length) p.push(filter.types.join('|'));
    if (filter.minSize != null && filter.maxSize != null && filter.minSize === filter.maxSize) p.push(`size=${filter.minSize}`);
    else {
      if (filter.minSize != null) p.push(`size>=${filter.minSize}`);
      if (filter.maxSize != null) p.push(`size<=${filter.maxSize}`);
    }
    if (filter.layer) p.push(`layer=${filter.layer}`);
    if (filter.color != null) p.push(`color=${filter.color}`);
    if (filter.text) p.push(`text~${filter.text}`);
    return p.join(' ');
  }

  const FILTER_GRAMMAR = 'SELECT type=circle,line minSize= maxSize= layer= color= text=';
  const api = { parseSelect, parseFilterLine, applyFilter, matches, sizeOf, bboxOf, describe, FILTER_GRAMMAR, TYPE_WORDS };
  const g = typeof window !== 'undefined' ? window : globalThis;
  g.WebCADAssistantSelect = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
