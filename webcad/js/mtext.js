/* WebCAD - MTEXT formatting parser.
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
    font: null, height: null, relHeight: null,
    colorIndex: null, color: null, width: 1, align: null,
    underline: false, overline: false, strike: false,
  });

  function sameState(run, st) {
    return run.font === st.font && run.height === st.height && run.relHeight === st.relHeight &&
      run.colorIndex === st.colorIndex && run.color === st.color &&
      run.width === st.width && run.align === st.align &&
      run.underline === st.underline && run.overline === st.overline && run.strike === st.strike;
  }

  function makeRun(text, st, stack) {
    return {
      text: text || '',
      font: st.font, height: st.height, relHeight: st.relHeight,
      colorIndex: st.colorIndex, color: st.color,
      width: st.width, align: st.align,
      underline: st.underline, overline: st.overline, strike: st.strike,
      stack: stack || null,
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
    let i = 0, buf = '';

    const par = () => paras[paras.length - 1];
    const flush = () => { if (buf) { addText(par(), buf, st); buf = ''; } };
    const paragraph = () => { flush(); paras.push([]); };

    function setFont(v) {
      const name = String(v).split('|')[0].trim().replace(/^@/, '');
      if (name) st.font = name;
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
          }
          // T (tracking), Q (obliquing) and p (paragraph) are accepted but not stored.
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
      if (c === '{' || c === '}') { i++; continue; }   // grouping braces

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

  return { parse, plain, toPlain: plain };
});
