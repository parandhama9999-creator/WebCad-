/* Cadora - MTEXT formatting parser.
 *
 * Parses the inline codes used by AutoCAD MTEXT (and by dimension text
 * overrides, leaders and attribute values) into paragraphs of styled runs.
 * Unsupported codes are removed rather than printed literally.
 *
 * Exported as window.MText in the browser and module.exports in Node so the
 * parser can be tested without a DOM.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.MText = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const newState = () => ({
    font: null, bold: false, italic: false, height: null, relHeight: null,
    colorIndex: null, color: null, width: null, align: null, paraAlign: null, paraFmt: null,
    underline: false, overline: false, strike: false, setBI: false, track: null, oblique: null,
  });

  function sameState(run, st) {
    return run.font === st.font && !!run.bold === !!st.bold && !!run.italic === !!st.italic &&
      run.height === st.height && run.relHeight === st.relHeight &&
      run.colorIndex === st.colorIndex && run.color === st.color &&
      run.width === st.width && run.align === st.align && run.paraAlign === st.paraAlign && run.paraFmt === st.paraFmt &&
      run.underline === st.underline && run.overline === st.overline && run.strike === st.strike &&
      !!run.setBI === !!st.setBI && (run.track == null ? null : run.track) === st.track && (run.oblique == null ? null : run.oblique) === st.oblique;
  }

  /* \p paragraph format: i (first-line indent, relative to l), l (left indent), t (tab stops).
     Returns null when the code sets none of them (e.g. only alignment q). */
  function paraFormat(v) {
    const fmt = { i: 0, l: 0, tabs: [] };
    let any = false, key = '';
    for (const raw of String(v).replace(/^x/i, '').split(',')) {
      const item = raw.trim();
      const m = /^([a-z])\s*(.*)$/i.exec(item);
      if (m) { key = m[1].toLowerCase(); }
      const val = parseFloat(m ? m[2] : item);
      if (!isFinite(val)) continue;
      if (key === 'i') { fmt.i = val; any = true; }
      else if (key === 'l') { fmt.l = val; any = true; }
      else if (key === 't') { fmt.tabs.push(val); any = true; }
    }
    fmt.tabs.sort((a, b) => a - b);
    return any ? fmt : null;
  }

  /* Lengths written inside the codes of an MTEXT are drawing units (\H2.5; \pxi-3,l3,t3;), so scaling the object
     (a block reference scaled up, SCALE, an annotation scale) must scale them with it. Returns the text with
     those numbers multiplied by f; relative sizes (\H0.7x;), factors (\W, \T) and angles (\Q) stay as they are. */
  function scaleCodes(src, f) {
    if (typeof src !== 'string' || !(f > 0) || Math.abs(f - 1) < 1e-12 || src.indexOf('\\') < 0) return src;
    const num = (v) => String(+(v * f).toFixed(6));
    return src.replace(/\\([Hp])([^;\\{}]*);/g, (m, c, v) => {
      if (c === 'H') {
        const h = /^\s*([-+]?\d*\.?\d+)\s*$/.exec(v);   // absolute heights only (no trailing x)
        return h ? '\\H' + num(parseFloat(h[1])) + ';' : m;
      }
      const pre = /^x/i.test(v) ? v[0] : '';
      let key = '';
      const body = v.slice(pre.length).split(',').map((tok) => {
        const k = /^(\s*)([a-z]?)(\s*)(.*)$/i.exec(tok);
        if (k[2]) key = k[2].toLowerCase();
        if (key !== 'i' && key !== 'l' && key !== 't') return tok;
        const n = /^([-+]?\d*\.?\d+)(.*)$/.exec(k[4]);
        return n ? k[1] + k[2] + k[3] + num(parseFloat(n[1])) + n[2] : tok;
      });
      return '\\p' + pre + body.join(',') + ';';
    });
  }

  function makeRun(text, st, stack) {
    const more = {};      // only where they are given: bold / italic said explicitly, letter spacing, slant
    if (st.setBI) more.setBI = true;
    if (st.track != null) more.track = st.track;
    if (st.oblique != null) more.oblique = st.oblique;
    return {
      text: text || '',
      font: st.font, bold: !!st.bold, italic: !!st.italic, height: st.height, relHeight: st.relHeight,
      colorIndex: st.colorIndex, color: st.color,
      width: st.width, align: st.align, paraAlign: st.paraAlign, paraFmt: st.paraFmt,
      underline: st.underline, overline: st.overline, strike: st.strike,
      stack: stack || null, ...more,
    };
  }

  function addText(par, text, st) {
    if (!text) return;
    const last = par[par.length - 1];
    if (last && !last.stack && sameState(last, st)) last.text += text;
    else par.push(makeRun(text, st));
  }

  /* Decode the small set of codes that may appear inside \S...; content. */
  function inline(s) {
    return String(s)
      .replace(/\\\\/g, '\u0001').replace(/\\\{/g, '{').replace(/\\\}/g, '}')
      .replace(/\\~/g, '\u00a0')
      .replace(/%%(\d{3})/g, (m, n) => String.fromCharCode(+n))
      .replace(/%%[cC]/g, 'Ø').replace(/%%[dD]/g, '°').replace(/%%[pP]/g, '±')
      .replace(/%%%/g, '%')
      .replace(/\u0001/g, '\\');
  }

  /* Find the ';' that terminates a parameter code. Returns -1 when absent. */
  function semiAt(src, from) {
    for (let i = from; i < src.length; i++) {
      const c = src[i];
      if (c === '\\') { i++; continue; }
      if (c === ';') return i;
      if (c === '\n' || c === '\r') return -1;
    }
    return -1;
  }

  function parse(text) {
    const src = String(text == null ? '' : text);
    const paras = [[]];
    const st = newState();
    const stack = [];
    let i = 0, buf = '';

    const par = () => paras[paras.length - 1];
    const flush = () => { if (buf) { addText(par(), buf, st); buf = ''; } };
    const paragraph = () => { flush(); paras.push([]); };

    function setFont(v) {
      const parts = String(v).split('|');
      const name = parts[0].trim().replace(/^@/, '');
      if (name) st.font = name;
      for (let j = 1; j < parts.length; j++) {
        const flag = parts[j].trim().toLowerCase();
        if (flag === 'b0' || flag === 'b1') { st.bold = flag === 'b1'; st.setBI = true; }
        else if (flag === 'i0' || flag === 'i1') { st.italic = flag === 'i1'; st.setBI = true; }
      }
    }

    while (i < src.length) {
      const c = src[i];

      if (c === '%' && src[i + 1] === '%') {
        const rest = src.slice(i + 2);
        const num = /^\d{3}/.exec(rest);
        if (num) { buf += String.fromCharCode(+num[0]); i += 5; continue; }
        const k = rest[0];
        if (k === '%') { buf += '%'; i += 3; continue; }
        const low = (k || '').toLowerCase();
        if (low === 'u') { flush(); st.underline = !st.underline; i += 3; continue; }
        if (low === 'o') { flush(); st.overline = !st.overline; i += 3; continue; }
        if (low === 'k') { flush(); st.strike = !st.strike; i += 3; continue; }
        if (low === 'c') { buf += 'Ø'; i += 3; continue; }
        if (low === 'd') { buf += '°'; i += 3; continue; }
        if (low === 'p') { buf += '±'; i += 3; continue; }
        buf += c; i++;
        continue;
      }

      if (c === '\\') {
        const n = src[i + 1];
        if (n == null) { i++; continue; }             // trailing backslash: strip
        if (n === '\\') { buf += '\\'; i += 2; continue; }
        if (n === '{') { buf += '{'; i += 2; continue; }
        if (n === '}') { buf += '}'; i += 2; continue; }
        if (n === '~') { buf += '\u00a0'; i += 2; continue; }
        if (n === 'P') { paragraph(); i += 2; continue; }
        if (n === 'L') { flush(); st.underline = true; i += 2; continue; }
        if (n === 'l') { flush(); st.underline = false; i += 2; continue; }
        if (n === 'O') { flush(); st.overline = true; i += 2; continue; }
        if (n === 'o') { flush(); st.overline = false; i += 2; continue; }
        if (n === 'K') { flush(); st.strike = true; i += 2; continue; }
        if (n === 'k') { flush(); st.strike = false; i += 2; continue; }

        if (n === 'S') {                             // \S numerator^denominator;
          const end = semiAt(src, i + 2);
          const body = end < 0 ? src.slice(i + 2) : src.slice(i + 2, end);
          let cut = -1;
          for (let j = 0; j < body.length; j++) {
            if (body[j] === '\\') { j++; continue; }
            if (body[j] === '^' || body[j] === '/' || body[j] === '#') { cut = j; break; }
          }
          const kind = cut < 0 ? 'none' : body[cut] === '/' ? 'bar' : body[cut] === '#' ? 'diag' : 'none';
          const num = inline(cut < 0 ? body : body.slice(0, cut));
          const den = cut < 0 ? '' : inline(body.slice(cut + 1));
          flush();
          par().push(makeRun('', st, { num, den, kind }));
          i = end < 0 ? src.length : end + 1;
          continue;
        }

        if (n === 'U' && src[i + 2] === '+') {       // \U+00B0
          const hex = src.slice(i + 3, i + 7);
          if (/^[0-9a-f]{4}$/i.test(hex)) { buf += String.fromCharCode(parseInt(hex, 16)); i += 7; continue; }
        }

        // Parameter codes: \f...; \H...; \C...; \c...; \W...; \A...; \T...; \Q...; \p...
        const end = semiAt(src, i + 2);
        if ('fFhHcCwWaAtTqQpP'.includes(n) && end >= 0) {
          const v = src.slice(i + 2, end).trim();
          flush();
          if (n === 'f' || n === 'F') setFont(v);
          else if (n === 'H' || n === 'h') {
            const m = /^([-+]?\d*\.?\d+)(x)?$/i.exec(v);
            if (m) { if (m[2]) st.relHeight = +m[1]; else st.height = +m[1]; }
          } else if (n === 'C') {
            const m = /^[-+]?\d+/.exec(v);
            if (m) st.colorIndex = +m[0];
          } else if (n === 'c') {
            if (/^#[0-9a-f]{6}$/i.test(v)) st.color = v;
            else { const m = /^[-+]?\d+/.exec(v); if (m) st.color = +m[0]; }
          } else if (n === 'W' || n === 'w') {
            const m = /^[-+]?\d*\.?\d+/.exec(v);
            if (m) st.width = +m[0];
          } else if (n === 'A' || n === 'a') {
            const m = /^[012]/.exec(v);
            if (m) st.align = +m[0];
          } else if (n === 'p' || n === 'P') {
            const m = /(?:^|[,x])q([lcrj*])/i.exec(v);
            if (m && m[1] === '*') st.paraAlign = null;      // as the whole text
            else if (m) {
              const q = m[1].toLowerCase();
              st.paraAlign = q === 'c' ? 'center' : q === 'r' ? 'right' : 'left';
            }
            // indents and tab stops, in drawing units: \pxi-3,l3,t3,6; (i = first line, relative to l)
            const fmt = paraFormat(v);
            if (fmt) st.paraFmt = fmt;
          }
          else if (n === 'T' || n === 't' || n === 'Q' || n === 'q') {      // letter spacing and slant: kept for editing and saving, not drawn
            const m = /^[-+]?\d*\.?\d+/.exec(v);
            if (m) st[n === 'T' || n === 't' ? 'track' : 'oblique'] = +m[0];
          }
          i = end + 1;
          continue;
        }

        // Any other code: strip it. Property codes swallow their parameters.
        if (/[A-Za-z]/.test(n) && end >= 0) { i = end + 1; continue; }
        i += 2;
        continue;
      }

      if (c === '\r') { i++; continue; }
      if (c === '\n') { paragraph(); i++; continue; }
      if (c === '{') { flush(); stack.push({ ...st }); i++; continue; }
      if (c === '}') { flush(); if (stack.length) Object.assign(st, stack.pop()); i++; continue; }

      buf += c;
      i++;
    }
    flush();
    return paras;
  }

  function plain(text) {
    return parse(text).map((p) => p.map((r) => {
      if (!r.stack) return r.text;
      if (!r.stack.den) return r.stack.num;
      const sep = r.stack.kind === 'bar' ? '/' : r.stack.kind === 'diag' ? '#' : '^';
      return r.stack.num + sep + r.stack.den;
    }).join('')).join('\n');
  }

  return { parse, plain, toPlain: plain, scaleCodes };
});
