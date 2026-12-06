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
    let reject = null;

    const escapeRe = (v) => String(v).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const take = (re, fn) => {
      const m = re.exec(s);
      if (!m) return false;
      if (fn) fn(m);
      used.push(m[0]);
      s = (s.slice(0, m.index) + ' ' + s.slice(m.index + m[0].length)).replace(/\s+/g, ' ').trim();
      return true;
    };

    /* Feature keyword boundaries keep one feature's modifiers from leaking into the next. */
    const FEATURE_START = /\b(?:square|rect(?:angle|angular)?|plate|grid|slot|triangle|pentagon|hexagon|octagon|polygon|line|circles?|discs?|disks?|holes?|bores?|extrude|revolve(?:d)?)\b|\b\d+\s*-\s*gon\b/gi;
    const nextFeatureAt = (from) => {
      const re = new RegExp(FEATURE_START.source, 'gi');
      const m = re.exec(s.slice(from));
      return m ? from + m.index : s.length;
    };
    const AT_RE = /\bat\s*\(?\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*\)?/;
    const RADIUS_RE = /\b(?:corner\s+)?(?:radius|rounded|fillet)\s*(?:of\s*)?=?\s*(\d+(?:\.\d+)?)|\b(\d+(?:\.\d+)?)\s*(?:mm\s*)?(?:corner\s+)?(?:radius|rounded|fillet)\b/;
    const ANGLE_RE = /\b(?:angle|a)\s*=?\s*(-?\d+(?:\.\d+)?)/;

    /* Match a feature and only the modifiers that follow it and precede the next feature. */
    const takeParsed = (re, modSpecs, fn) => {
      const m = re.exec(s);
      if (!m) return false;
      const start = m.index + m[0].length;
      const end = nextFeatureAt(start);
      const windowText = s.slice(start, end);
      const mods = {};
      const ranges = [{ start: m.index, end: start, text: m[0] }];
      for (const spec of modSpecs || []) {
        const mm = spec.re.exec(windowText);
        if (!mm) continue;
        const st = start + mm.index;
        mods[spec.key] = { match: mm, text: mm[0], start: st, end: st + mm[0].length };
        ranges.push(mods[spec.key]);
      }
      fn(m, mods);
      ranges.sort((a, b) => b.start - a.start);
      for (const r of ranges) {
        used.push(r.text);
        s = (s.slice(0, r.start) + ' ' + s.slice(r.end)).replace(/\s+/g, ' ').trim();
      }
      return true;
    };

    /* units: keep the numbers, remove only the unit words; cm is converted to mm */
    let units = null, unitNote = null;
    if (/\bcm\b|centimet(?:er|re)s?/.test(s)) {
      units = 'mm';
      unitNote = 'centimetres converted to millimetres';
      s = s.replace(/(\d+(?:\.\d+)?)\s*(?:\bcm\b|centimet(?:er|re)s?)/g, (_, v) => ` ${fmt(Number(v) * 10)} `);
      s = s.replace(/\bcm\b|centimet(?:er|re)s?/g, ' ');
    } else if (/\bmm\b|millimet(?:er|re)s?/.test(s)) {
      units = 'mm';
      s = s.replace(/\bmm\b|millimet(?:er|re)s?/g, ' ');
    } else if (/\binch(?:es)?\b|\b\d+(?:\.\d+)?\s*in\b|"/.test(s)) {
      units = 'in';
      s = s.replace(/\binch(?:es)?\b/g, ' ')
        .replace(/(\d+(?:\.\d+)?)\s*in\b/g, '$1 ')
        .replace(/"/g, ' ');
    } else if (/\bmet(?:er|re)s?\b|\b\d+(?:\.\d+)?\s*m\b/.test(s)) {
      units = 'm';
      s = s.replace(/\bmet(?:er|re)s?\b/g, ' ')
        .replace(/(\d+(?:\.\d+)?)\s*m\b/g, '$1 ');
    }
    if (units) {
      s = s.replace(/\s+/g, ' ').trim();
      dsl.push(`U ${units}`);
      if (unitNote) dsl.push(`A "${unitNote}"`);
    }

    /* square */
    take(/\bsquare\b[^.;\n]*?(\d+(?:\.\d+)?)/, (m) => dsl.push(`P rect w=${m[1]} h=${m[1]}`));

    /* rectangle / plate (radius and at are read only from the text after the rect) */
    let rect = null;
    const RECT_RE = /\b(?:rect(?:angle|angular)?|plate)\b[^.;\n]*?(\d+(?:\.\d+)?)\s*(?:x|by)\s*(\d+(?:\.\d+)?)|\b(\d+(?:\.\d+)?)\s*(?:x|by)\s*(\d+(?:\.\d+)?)\s*(?:mm|cm|in|m)?\s*(?:rect(?:angle|angular)?|plate)\b/;
    takeParsed(RECT_RE, [{ key: 'radius', re: RADIUS_RE }, { key: 'at', re: AT_RE }], (m, mods) => {
      const w = num(m[1] != null ? m[1] : m[3]), h = num(m[2] != null ? m[2] : m[4]);
      if (!w || !h) return;
      rect = { w, h };
      const rad = mods.radius ? num(mods.radius.match[1] != null ? mods.radius.match[1] : mods.radius.match[2]) : null;
      const at = mods.at ? ` at=${mods.at.match[1]},${mods.at.match[2]}` : '';
      dsl.push(`P rect w=${fmt(w)} h=${fmt(h)}${rad ? ` r=${fmt(rad)}` : ''}${at}`);
    });

    /* a plate hole grid: "four Ø12 holes 15 mm from each edge" (d may come before or after holes) */
    if (rect) {
      const hm = new RegExp('\\b(' + INT + ')\\s*(?:x\\s*)?(?:d\\s*=?\\s*(\\d+(?:\\.\\d+)?)\\s*)?holes?\\b(?:[^.;\\n]*?\\bd\\s*=?\\s*(\\d+(?:\\.\\d+)?))?').exec(s);
      const mm = /\b(\d+(?:\.\d+)?)\s*(?:mm\s*)?from\s*(?:each|the|every)\s*edge/.exec(s);
      if (hm && mm) {
        const n = toInt(hm[1]), d = num(hm[2] || hm[3]), m = num(mm[1]);
        if (n && d && m != null && 2 * m < Math.min(rect.w, rect.h)) {
          if (n > 64) reject = `hole count ${n} exceeds 64`;
          const cols = Math.max(1, Math.ceil(Math.sqrt(n)));
          const rows = Math.max(1, Math.ceil(n / cols));
          if (!reject && rows * cols !== n) reject = `a ${rows}x${cols} grid cannot hold exactly ${n} holes`;
          if (!reject) {
            const dx = cols > 1 ? (rect.w - 2 * m) / (cols - 1) : 0;
            const dy = rows > 1 ? (rect.h - 2 * m) / (rows - 1) : 0;
            dsl.push(`H grid rows=${rows} cols=${cols} d=${fmt(d)} dx=${fmt(dx)} dy=${fmt(dy)} at=${fmt(m)},${fmt(m)}`);
          }
          take(new RegExp(escapeRe(hm[0])));
          take(/\b\d+(?:\.\d+)?\s*(?:mm\s*)?from\s*(?:each|the|every)\s*edge/);
        }
      }
    }

    /* polar hole pattern: "6 holes d12 pcd 90" */
    takeParsed(new RegExp('\\b(' + INT + ')\\s*(?:x\\s*)?holes?\\b[^.;\\n]*?\\bd\\s*=?\\s*(\\d+(?:\\.\\d+)?)[^.;\\n]*?(?:pcd|pitch\\s*circle(?:\\s*diameter)?|bolt\\s*circle(?:\\s*diameter)?)\\s*(?:of\\s*)?=?\\s*(\\d+(?:\\.\\d+)?)'), [{ key: 'at', re: AT_RE }], (m, mods) => {
      const n = toInt(m[1]), d = num(m[2]), pcd = num(m[3]);
      if (!n || !d || !pcd) return;
      if (n > 64) { reject = `hole count ${n} exceeds 64`; return; }
      const at = mods.at ? ` at=${mods.at.match[1]},${mods.at.match[2]}` : '';
      dsl.push(`H polar n=${n} d=${fmt(d)} pcd=${fmt(pcd)}${at}`);
    });

    /* grid hole pattern: "4x3 holes d10 spacing 25" / "grid 4x3 d10 dx25 dy20" */
    take(new RegExp('\\b(?:grid\\s*)?(' + INT + ')\\s*(?:x|by)\\s*(' + INT + ')\\s*(?:holes?|grid)?\\b[^.;\\n]*?\\bd\\s*=?\\s*(\\d+(?:\\.\\d+)?)[^.;\\n]*?(?:spacing|pitch|dx)\\s*=?\\s*(\\d+(?:\\.\\d+)?)(?:\\s*(?:x|by)\\s*(\\d+(?:\\.\\d+)?)|[^.;\\n]*?\\bdy\\s*=?\\s*(\\d+(?:\\.\\d+)?))?'), (m) => {
      const rows = toInt(m[1]), cols = toInt(m[2]), d = num(m[3]), dx = num(m[4]), dy = num(m[5] || m[6] || m[4]);
      if (!rows || !cols || !d || !dx || !dy) return;
      if (rows * cols > 64) { reject = `hole count ${rows * cols} exceeds 64`; return; }
      dsl.push(`H grid rows=${rows} cols=${cols} d=${fmt(d)} dx=${fmt(dx)} dy=${fmt(dy)}`);
    });

    /* linear hole pattern */
    take(new RegExp('\\b(' + INT + ')\\s*(?:x\\s*)?holes?\\b[^.;\\n]*?\\bd\\s*=?\\s*(\\d+(?:\\.\\d+)?)[^.;\\n]*?(?:spacing|pitch|dx)\\s*=?\\s*(\\d+(?:\\.\\d+)?)'), (m) => {
      const n = toInt(m[1]), d = num(m[2]), dx = num(m[3]);
      if (!n || !d || !dx) return;
      if (n > 64) { reject = `hole count ${n} exceeds 64`; return; }
      dsl.push(`H linear n=${n} d=${fmt(d)} dx=${fmt(dx)}`);
    });

    /* slot (at and angle are read only from the text after the slot) */
    takeParsed(new RegExp('\\bslot\\b[^.;\\n]*?(\\d+(?:\\.\\d+)?)\\s*(?:x|by)\\s*(\\d+(?:\\.\\d+)?)'), [{ key: 'at', re: AT_RE }, { key: 'angle', re: ANGLE_RE }], (m, mods) => {
      const l = num(m[1]), w = num(m[2]);
      if (!l || !w) return;
      const at = mods.at ? ` at=${mods.at.match[1]},${mods.at.match[2]}` : '';
      const a = mods.angle ? ` a=${mods.angle.match[1]}` : '';
      dsl.push(`P slot l=${fmt(l)} w=${fmt(w)}${at}${a}`);
    });

    /* named / n-gon polygons */
    const named = { triangle: 3, pentagon: 5, hexagon: 6, octagon: 8 };
    take(new RegExp('\\b(' + Object.keys(named).join('|') + ')\\b[^.;\\n]*?(?:r\\s*=?\\s*)?(\\d+(?:\\.\\d+)?)'), (m) => {
      const n = named[m[1]], r = num(m[2]);
      if (n && r) dsl.push(`P poly n=${n} r=${fmt(r)}`);
    });
    take(/\bpolygon\s+(\d+)\s*(?:sides?)?\s*(?:r\s*=?\s*)?(\d+(?:\.\d+)?)/, (m) => {
      const n = toInt(m[1]), r = num(m[2]);
      if (n > 64) { reject = `polygon side count ${n} exceeds 64`; return; }
      if (n >= 3 && r) dsl.push(`P poly n=${n} r=${fmt(r)}`);
    });
    take(/(\d+)\s*-\s*gon\s*(?:r\s*=?\s*)?(\d+(?:\.\d+)?)/, (m) => {
      const n = toInt(m[1]), r = num(m[2]);
      if (n > 64) { reject = `polygon side count ${n} exceeds 64`; return; }
      if (n >= 3 && r) dsl.push(`P poly n=${n} r=${fmt(r)}`);
    });

    /* line */
    take(new RegExp('\\bline\\b[^.;\\n]*?(?:from\\s*)?(-?\\d+(?:\\.\\d+)?)\\s*,\\s*(-?\\d+(?:\\.\\d+)?)\\s*(?:to|->)\\s*(-?\\d+(?:\\.\\d+)?)\\s*,\\s*(-?\\d+(?:\\.\\d+)?)'), (m) => {
      dsl.push(`P line x1=${m[1]} y1=${m[2]} x2=${m[3]} y2=${m[4]}`);
    });

    /* circles (individual). A bare number is a diameter for hole/bore and a radius for circle. */
    const CIRCLE_RE = new RegExp('\\b(?:circle|disc|disk|hole|bore)\\b[^.;\\n]*?(?:\\b(?:dia(?:meter)?|d)\\s*=?\\s*(\\d+(?:\\.\\d+)?)|\\br(?:adius)?\\s*=?\\s*(\\d+(?:\\.\\d+)?)|(\\d+(?:\\.\\d+)?))');
    let circleGuard = 0;
    while (circleGuard++ < 64) {
      if (!takeParsed(CIRCLE_RE, [{ key: 'at', re: AT_RE }], (m, mods) => {
        const kind = ((/\b(circle|disc|disk|hole|bore)\b/.exec(m[0])) || [, ''])[1].toLowerCase();
        const d = m[1] ? num(m[1]) : null, r = m[2] ? num(m[2]) : null, bare = m[3] ? num(m[3]) : null;
        const at = mods.at ? ` at=${mods.at.match[1]},${mods.at.match[2]}` : '';
        if (d) dsl.push(`P circle d=${fmt(d)}${at}`);
        else if (r) dsl.push(`P circle r=${fmt(r)}${at}`);
        else if (bare) {
          if (kind === 'hole' || kind === 'bore') dsl.push(`P circle d=${fmt(bare)}${at}`);
          else { dsl.push(`P circle r=${fmt(bare)}${at}`); dsl.push('A "bare number taken as radius"'); }
        }
      })) break;
    }

    /* extrude / revolve */
    take(new RegExp('\\bextrude\\b[^.;\\n]*?(\\d+(?:\\.\\d+)?)'), (m) => dsl.push(`E h=${fmt(num(m[1]))}`));
    {
      const rm = /\brevolve(?:d)?\b(?:\s+(?:the\s+)?(?:profile|shape|sketch))?/i.exec(s);
      if (rm) {
        const start = rm.index + rm[0].length;
        const rest = s.slice(start);
        const am = /(-?\d+(?:\.\d+)?)\s*(?:degrees?|deg|°)?/i.exec(rest);
        const axis = /\b(?:about|around|axis)\s+(?:the\s+)?([xy])\b/i.exec(rest);
        const a = am ? num(am[1]) : 360;
        const ranges = [{ start: rm.index, end: start, text: rm[0] }];
        if (am) ranges.push({ start: start + am.index, end: start + am.index + am[0].length, text: am[0] });
        if (axis) ranges.push({ start: start + axis.index, end: start + axis.index + axis[0].length, text: axis[0] });
        ranges.sort((p, q) => q.start - p.start);
        for (const r of ranges) {
          used.push(r.text);
          s = (s.slice(0, r.start) + ' ' + s.slice(r.end)).replace(/\s+/g, ' ').trim();
        }
        dsl.push(`R a=${fmt(a && a > 0 ? a : 360)}${axis ? ` axis=${axis[1].toLowerCase()}` : ''}`);
      }
    }

    if (reject) return { ok: false, reason: reject };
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
