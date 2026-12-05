// Copyright (C) 2026 Parandhama. All Rights Reserved. Commercial software — see LICENSE.
/* WebCAD — zero-token Text-to-Drawing fast path.
 * Recognises the common shapes and patterns with regular expressions, emits the compact DSL and
 * builds it locally. No network call is made. Anything it cannot parse with confidence is left
 * untouched so the caller can fall through to the compact-DSL model path. */
'use strict';

(() => {
  const D = (typeof WebCADT2DDSL !== 'undefined' && WebCADT2DDSL)
    ? WebCADT2DDSL
    : (typeof require === 'function' ? require('./t2d-dsl.js') : null);

  const WORD_NUM = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, sixteen: 16, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90, hundred: 100, thousand: 1000 };
  const NUM_WORD = 'one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|sixteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand';
  const N = '[-+]?(?:\\d+\\.?\\d*|\\.\\d+)(?:e[-+]?\\d+)?';
  const INT = '(?:\\d+|' + NUM_WORD + ')';
  const toInt = (s) => {
    const t = String(s || '').trim().toLowerCase();
    if (WORD_NUM[t] != null) return WORD_NUM[t];
    const n = Number(t);
    return Number.isFinite(n) ? Math.round(n) : null;
  };
  const num = (s) => {
    const n = Number(s);
    return Number.isFinite(n) ? n : null;
  };
  const fmt = (v) => {
    const n = Math.round(v * 1e6) / 1e6;
    return String(n);
  };

  const FILLER = new Set(('a an the with and plus then at on of from to each edge edges mm cm m in inch inches using use draw make create please add hole holes dia diameter radius r d pcd pitch circle bolt corner rounded round fillet plate rectangular rectangle steel aluminium aluminum slot polygon poly hexagon pentagon octagon triangle square extrude extruded thick thickness height revolve revolved about axis degrees degree deg centered centre center spacing grid pattern linear polar x by through outer inner bore all one two three four five six seven eight nine ten eleven twelve sixteen twenty thirty forty fifty sixty seventy eighty ninety hundred thousand side sides equal length wide width long').split(' '));

  function clean(s) {
    return String(s == null ? '' : s)
      .replace(/\r/g, ' ')
      .replace(/[×✕]/g, 'x')
      .replace(/[Øø⌀]/g, 'd')
      .replace(/[–—]/g, '-')
      .replace(/[“”]/g, '"')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
  }

  function tryParse(text) {
    if (!D) return { ok: false, reason: 'DSL builder is not loaded' };
    const original = String(text == null ? '' : text);
    if (!original.trim()) return { ok: false, reason: 'empty request' };
    let s = clean(original);
    const dsl = [];
    const used = [];

    const take = (re, fn) => {
      const m = re.exec(s);
      if (!m) return false;
      if (fn) fn(m);
      used.push(m[0]);
      s = (s.slice(0, m.index) + ' ' + s.slice(m.index + m[0].length)).replace(/\s+/g, ' ').trim();
      return true;
    };
    const takeAll = (re, fn) => { let n = 0; while (take(re, fn)) { n++; if (n > 64) break; } return n; };

    /* units */
    let units = null;
    if (/\bmm\b|millimet(?:er|re)s?/.test(s)) { units = 'mm'; s = s.replace(/\bmm\b|millimet(?:er|re)s?/g, ' '); }
    else if (/\binch(?:es)?\b|\b\d+\s*in\b|"/.test(s)) { units = 'in'; s = s.replace(/\binch(?:es)?\b|\b\d+\s*in\b|"/g, ' '); }
    else if (/\bmet(?:er|re)s?\b|\b\d+\s*m\b/.test(s)) { units = 'm'; s = s.replace(/\bmet(?:er|re)s?\b|\b\d+\s*m\b/g, ' '); }
    if (units) dsl.push(`U ${units}`);

    /* square */
    take(/\bsquare\b[^.;\n]*?(\d+(?:\.\d+)?)/, (m) => dsl.push(`P rect w=${m[1]} h=${m[1]}`));

    /* rectangle / plate */
    let rect = null;
    const rectMatch = /\b(?:rect(?:angle|angular)?|plate)\b[^.;\n]*?(\d+(?:\.\d+)?)\s*(?:x|by)\s*(\d+(?:\.\d+)?)/.exec(s)
      || /\b(\d+(?:\.\d+)?)\s*(?:x|by)\s*(\d+(?:\.\d+)?)\s*(?:mm|cm|in|m)?\s*(?:rect(?:angle|angular)?|plate)\b/.exec(s);
    if (rectMatch) {
      rect = { w: num(rectMatch[1]), h: num(rectMatch[2]) };
      let r = null;
      const rad = /\b(?:corner\s+)?(?:radius|rounded|fillet)\s*(?:of\s*)?=?\s*(\d+(?:\.\d+)?)/.exec(s)
        || /\b(\d+(?:\.\d+)?)\s*(?:mm\s*)?(?:corner\s+)?(?:radius|rounded|fillet)\b/.exec(s);
      if (rad) r = num(rad[1]);
      let at = '';
      const atM = /\bat\s*\(?\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*\)?/.exec(s);
      if (atM) at = ` at=${atM[1]},${atM[2]}`;
      dsl.push(`P rect w=${fmt(rect.w)} h=${fmt(rect.h)}${r ? ` r=${fmt(r)}` : ''}${at}`);
      take(new RegExp(rectMatch[0].replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
      if (rad) take(new RegExp(rad[0].replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
      if (atM) take(/\bat\s*\(?\s*-?\d+(?:\.\d+)?\s*,\s*-?\d+(?:\.\d+)?\s*\)?/);
    }

    /* a plate hole grid: "four Ø12 holes 15 mm from each edge" (d may come before or after holes) */
    if (rect) {
      const hm = new RegExp('\\b(' + INT + ')\\s*(?:x\\s*)?(?:d\\s*=?\\s*(\\d+(?:\\.\\d+)?)\\s*)?holes?\\b(?:[^.;\\n]*?\\bd\\s*=?\\s*(\\d+(?:\\.\\d+)?))?').exec(s);
      const mm = /\b(\d+(?:\.\d+)?)\s*(?:mm\s*)?from\s*(?:each|the|every)\s*edge/.exec(s);
      if (hm && mm) {
        const n = toInt(hm[1]), d = num(hm[2] || hm[3]), m = num(mm[1]);
        if (n && d && m != null && 2 * m < Math.min(rect.w, rect.h)) {
          const cols = Math.max(1, Math.ceil(Math.sqrt(n)));
          const rows = Math.max(1, Math.ceil(n / cols));
          const dx = cols > 1 ? (rect.w - 2 * m) / (cols - 1) : 0;
          const dy = rows > 1 ? (rect.h - 2 * m) / (rows - 1) : 0;
          dsl.push(`H grid rows=${rows} cols=${cols} d=${fmt(d)} dx=${fmt(dx)} dy=${fmt(dy)} at=${fmt(m)},${fmt(m)}`);
          take(new RegExp(hm[0].replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
          take(/\b\d+(?:\.\d+)?\s*(?:mm\s*)?from\s*(?:each|the|every)\s*edge/);
        }
      }
    }

    /* polar hole pattern: "6 holes d12 pcd 90" */
    take(new RegExp('\\b(' + INT + ')\\s*(?:x\\s*)?holes?\\b[^.;\\n]*?\\bd\\s*=?\\s*(\\d+(?:\\.\\d+)?)[^.;\\n]*?(?:pcd|pitch\\s*circle(?:\\s*diameter)?|bolt\\s*circle(?:\\s*diameter)?)\\s*(?:of\\s*)?=?\\s*(\\d+(?:\\.\\d+)?)'), (m) => {
      const n = toInt(m[1]), d = num(m[2]), pcd = num(m[3]);
      if (n && d && pcd) {
        let at = '';
        const a = /\bat\s*\(?\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*\)?/.exec(s);
        if (a) at = ` at=${a[1]},${a[2]}`;
        dsl.push(`H polar n=${n} d=${fmt(d)} pcd=${fmt(pcd)}${at}`);
      }
    });

    /* grid hole pattern: "4x3 holes d10 spacing 25" / "grid 4x3 d10 dx25 dy20" */
    take(new RegExp('\\b(?:grid\\s*)?(' + INT + ')\\s*(?:x|by)\\s*(' + INT + ')\\s*(?:holes?|grid)?\\b[^.;\\n]*?\\bd\\s*=?\\s*(\\d+(?:\\.\\d+)?)[^.;\\n]*?(?:spacing|pitch|dx)\\s*=?\\s*(\\d+(?:\\.\\d+)?)(?:\\s*(?:x|by)\\s*(\\d+(?:\\.\\d+)?)|[^.;\\n]*?\\bdy\\s*=?\\s*(\\d+(?:\\.\\d+)?))?'), (m) => {
      const rows = toInt(m[1]), cols = toInt(m[2]), d = num(m[3]), dx = num(m[4]), dy = num(m[5] || m[6] || m[4]);
      if (rows && cols && d && dx && dy) dsl.push(`H grid rows=${rows} cols=${cols} d=${fmt(d)} dx=${fmt(dx)} dy=${fmt(dy)}`);
    });

    /* linear hole pattern */
    take(new RegExp('\\b(' + INT + ')\\s*(?:x\\s*)?holes?\\b[^.;\\n]*?\\bd\\s*=?\\s*(\\d+(?:\\.\\d+)?)[^.;\\n]*?(?:spacing|pitch|dx)\\s*=?\\s*(\\d+(?:\\.\\d+)?)'), (m) => {
      const n = toInt(m[1]), d = num(m[2]), dx = num(m[3]);
      if (n && d && dx) dsl.push(`H linear n=${n} d=${fmt(d)} dx=${fmt(dx)}`);
    });

    /* slot */
    take(new RegExp('\\bslot\\b[^.;\\n]*?(\\d+(?:\\.\\d+)?)\\s*(?:x|by)\\s*(\\d+(?:\\.\\d+)?)'), (m) => {
      const l = num(m[1]), w = num(m[2]);
      if (l && w) {
        let at = '', a = '';
        const am = /\bat\s*\(?\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*\)?/.exec(s);
        if (am) at = ` at=${am[1]},${am[2]}`;
        const ang = /\b(?:angle|a)\s*=?\s*(-?\d+(?:\.\d+)?)/.exec(s);
        if (ang) a = ` a=${ang[1]}`;
        dsl.push(`P slot l=${fmt(l)} w=${fmt(w)}${at}${a}`);
      }
    });

    /* named / n-gon polygons */
    const named = { triangle: 3, pentagon: 5, hexagon: 6, octagon: 8 };
    take(new RegExp('\\b(' + Object.keys(named).join('|') + ')\\b[^.;\\n]*?(?:r\\s*=?\\s*)?(\\d+(?:\\.\\d+)?)'), (m) => {
      const n = named[m[1]], r = num(m[2]);
      if (n && r) dsl.push(`P poly n=${n} r=${fmt(r)}`);
    });
    take(/\bpolygon\s+(\d+)\s*(?:sides?)?\s*(?:r\s*=?\s*)?(\d+(?:\.\d+)?)/, (m) => {
      const n = toInt(m[1]), r = num(m[2]);
      if (n >= 3 && r) dsl.push(`P poly n=${n} r=${fmt(r)}`);
    });
    take(/(\d+)\s*-\s*gon\s*(?:r\s*=?\s*)?(\d+(?:\.\d+)?)/, (m) => {
      const n = toInt(m[1]), r = num(m[2]);
      if (n >= 3 && r) dsl.push(`P poly n=${n} r=${fmt(r)}`);
    });

    /* line */
    take(new RegExp('\\bline\\b[^.;\\n]*?(?:from\\s*)?(-?\\d+(?:\\.\\d+)?)\\s*,\\s*(-?\\d+(?:\\.\\d+)?)\\s*(?:to|->)\\s*(-?\\d+(?:\\.\\d+)?)\\s*,\\s*(-?\\d+(?:\\.\\d+)?)'), (m) => {
      dsl.push(`P line x1=${m[1]} y1=${m[2]} x2=${m[3]} y2=${m[4]}`);
    });

    /* circles (individual) */
    takeAll(new RegExp('\\b(?:circle|disc|disk|hole|bore)\\b[^.;\\n]*?(?:\\b(?:dia(?:meter)?|d)\\s*=?\\s*(\\d+(?:\\.\\d+)?)|\\br(?:adius)?\\s*=?\\s*(\\d+(?:\\.\\d+)?)|(\\d+(?:\\.\\d+)?))'), (m) => {
      const d = m[1] ? num(m[1]) : null, r = m[2] ? num(m[2]) : null, bare = m[3] ? num(m[3]) : null;
      let at = '';
      const am = /\bat\s*\(?\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*\)?/.exec(s);
      if (am) at = ` at=${am[1]},${am[2]}`;
      if (d) dsl.push(`P circle d=${fmt(d)}${at}`);
      else if (r) dsl.push(`P circle r=${fmt(r)}${at}`);
      else if (bare) dsl.push(`P circle r=${fmt(bare)}${at}`);
    });

    /* extrude / revolve */
    take(new RegExp('\\bextrude\\b[^.;\\n]*?(\\d+(?:\\.\\d+)?)'), (m) => dsl.push(`E h=${fmt(num(m[1]))}`));
    take(/\brevolve\b(?:\s*=?\s*(\d+(?:\.\d+)?))?/, (m) => {
      const a = m[1] ? num(m[1]) : 360;
      const axis = /\b(?:about|around|axis)\s*([xy])\b/.exec(s);
      dsl.push(`R a=${fmt(a && a > 0 ? a : 360)}${axis ? ` axis=${axis[1]}` : ''}`);
    });

    if (!dsl.length) return { ok: false, reason: 'no recognised feature' };

    /* Coverage check: after removing every matched phrase, only harmless filler words may remain.
       A stray number or an unknown substantive word means the request needs the model. */
    let residual = s;
    used.forEach((u) => { residual = residual.replace(u, ' '); });
    residual = residual.replace(/\b\d+(?:\.\d+)?\b/g, ' # ').replace(/[^a-z#]+/g, ' ');
    const bad = residual.split(/\s+/).filter((w) => w && w !== '#' && !FILLER.has(w));
    if (bad.length) return { ok: false, reason: `unrecognised wording: ${bad.slice(0, 4).join(' ')}` };

    const source = dsl.join('\n');
    const built = D.build(source);
    if (!built.ok) return { ok: false, reason: built.errors.join('; '), dsl: source };
    return { ok: true, source: 'local', dsl: source, built, spec: built.spec, measure: built.measure, checks: built.checks };
  }

  const api = { tryParse, FAST_PATH_PHRASES: [
    'circle r50 at 0,0',
    'rect 200x120',
    '6 holes d12 pcd 90',
    'extrude 20',
    'line 0,0 to 100,0',
    'slot 100x20 at 0,0 a30',
    'polygon 6 r50',
    '4x3 holes d10 spacing 25',
    'revolve 360',
    'rect 200x120 4 holes d12 15 mm from each edge',
  ] };
  const g = typeof window !== 'undefined' ? window : globalThis;
  g.WebCADT2DLocal = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
