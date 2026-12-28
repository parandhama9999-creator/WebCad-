// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Bold, italic, underline, overline and strikethrough of texts: a text is taken apart into letters with a look of their own
 * (font, size, colour, tabs and stacked fractions are kept as they are), changed, and written back in the codes a drawing keeps.
 * Used by the text editor, the Properties palette and the ribbon. Works without a page, too (tests). */
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.TextFmt = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';
  const MT = () => root.MText || (typeof MText !== 'undefined' ? MText : null);
  const FLAGS = ['bold', 'italic', 'underline', 'overline', 'strike'];
  const LOOK = ['font', 'height', 'relHeight', 'colorIndex', 'color', 'width', 'align', 'track', 'oblique'];
  const STACK_CH = '\uFFFC';
  const keyOf = (c) => JSON.stringify([...FLAGS.map((k) => (c[k] ? 1 : 0)), ...LOOK.map((k) => (c[k] == null ? null : c[k]))]);
  const plainLook = () => ({ bold: false, italic: false, underline: false, overline: false, strike: false });
  const lookOf = (c) => { const o = {}; for (const k of FLAGS) o[k] = !!c[k]; for (const k of LOOK) if (c[k] != null) o[k] = c[k]; return o; };

  /* the text as letters: { chars: [{ ch, look…, stack }], paras: [{ align, fmt }] }; base: the look of the whole object */
  function toModel(raw, base = {}) {
    const chars = [], paras = [];
    MT().parse(raw).forEach((para, n) => {
      if (n) chars.push({ ch: '\n', ...(chars.length ? lookOf(chars[chars.length - 1]) : { ...plainLook(), bold: !!base.bold, italic: !!base.italic }) });
      const any = para.find((r) => r.paraAlign), fm = para.find((r) => r.paraFmt);
      paras.push({ align: any ? any.paraAlign : null, fmt: fm ? fm.paraFmt : null });
      for (const r of para) {
        const look = lookOf(r);
        if (!r.setBI) { look.bold = look.bold || !!base.bold; look.italic = look.italic || !!base.italic; }
        if (r.stack) chars.push({ ch: STACK_CH, ...look, stack: { ...r.stack } }); else for (const ch of r.text) chars.push({ ch, ...look });
      }
    });
    return { chars, paras };
  }
  const stackText = (s) => (s.den ? s.num + (s.kind === 'bar' ? '/' : s.kind === 'diag' ? '#' : '^') + s.den : s.num);
  const plainOf = (chars) => chars.map((c) => (c.stack ? stackText(c.stack) : c.ch)).join('');

  const esc = (t) => t.replace(/\\/g, '\\\\').replace(/([{}])/g, '\\$1').replace(/\u00a0/g, '\\~');
  const escStack = (t) => t.replace(/([\\{};^/#])/g, '\\$1');
  const n6 = (v) => String(+(+v).toFixed(6));
  function codesOf(c, def) {
    let o = '';
    if (c.font || !!c.bold !== !!def.bold || !!c.italic !== !!def.italic) o += `\\f${c.font || ''}|b${c.bold ? 1 : 0}|i${c.italic ? 1 : 0}|c0|p0;`;
    if (c.height != null) o += `\\H${n6(c.height)};`; else if (c.relHeight != null && c.relHeight !== 1) o += `\\H${n6(c.relHeight)}x;`;
    if (c.color != null) o += `\\c${c.color};`; else if (c.colorIndex != null) o += `\\C${c.colorIndex};`;
    if (c.width != null) o += `\\W${n6(c.width)};`;
    if (c.track != null) o += `\\T${n6(c.track)};`;
    if (c.oblique != null) o += `\\Q${n6(c.oblique)};`;
    if (c.align != null) o += `\\A${c.align};`;
    return o + (c.underline ? '\\L' : '') + (c.overline ? '\\O' : '') + (c.strike ? '\\K' : '');
  }
  const visible = (chars) => { const v = chars.filter((c) => c.stack || !/\s/.test(c.ch)); return v.length ? v : chars.filter((c) => c.ch !== '\n'); };
  const same = (chars, k) => { const v = visible(chars); return v.length > 0 && v.every((c) => !!c[k]); };
  const letter = { left: 'l', center: 'c', right: 'r' };

  /* back into codes. def: bold / italic of the text style. whole: a look that all letters share may be kept on the object itself.
     Returns { text, bold, italic }; bold / italic are undefined when the object needs no setting of its own. */
  function fromModel(m, def = {}, whole = false) {
    const d = { bold: !!def.bold, italic: !!def.italic }, out = {};
    if (whole) {
      const v = visible(m.chars);
      if (v.length && v.every((c) => !!c.bold === !!v[0].bold && !!c.italic === !!v[0].italic)) {
        for (const k of ['bold', 'italic']) { const on = !!v[0][k]; if (on !== d[k]) out[k] = on; d[k] = on; }
      }
    }
    const lines = [[]]; for (const c of m.chars) if (c.ch === '\n') lines.push([]); else lines[lines.length - 1].push(c);
    let al = null, fm = '';
    out.text = lines.map((line, n) => {
      const p = m.paras[n] || {}, f = p.fmt ? `i${n6(p.fmt.i)},l${n6(p.fmt.l)},t${p.fmt.tabs.length ? p.fmt.tabs.map(n6).join(',') : '0'}` : '', a = p.align || null;
      let s = ''; const parts = [];
      if (f !== fm) { parts.push(f || 'i0,l0'); fm = f; }
      if (a !== al && (a || al)) { parts.push('q' + (letter[a] || '*')); al = a; }      // (without an alignment of its own: as the object)
      if (parts.length) s = `\\px${parts.join(',')};`;
      for (let i = 0; i < line.length;) {
        const c = line[i], look = codesOf(plainBlank(c) ? { ...c, bold: d.bold, italic: d.italic } : c, d); let t = '';
        for (; i < line.length && (keyOf(line[i]) === keyOf(c)); i++) t += line[i].stack ? stackCode(line[i].stack) : esc(line[i].ch);
        s += look ? `{${look}${t}}` : t;
      }
      return s;
    }).join('\n');
    return out;
  }
  const plainBlank = (c) => !c.stack && c.ch === ' ' && !c.font;       // a space looks the same bold or not
  const stackCode = (s) => `\\S${escStack(s.num)}${s.kind === 'bar' ? '/' : s.kind === 'diag' ? '#' : s.kind === 'none' && !s.den && !s.lone ? '^' : '^'}${escStack(s.den)};`;

  /* a single-line text keeps lines under, over and through its letters as %%u %%o %%k, which switch on and off */
  function toSingle(m, def = {}) {
    const v = visible(m.chars), out = {};
    for (const k of ['bold', 'italic']) { const on = v.length > 0 && v.every((c) => c[k]); if (on !== !!def[k]) out[k] = on; }
    const rich = m.chars.some((c) => c.stack || LOOK.some((k) => c[k] != null));
    if (rich) { const r = fromModel({ chars: m.chars.map((c) => (c.ch === '\n' ? { ...c, ch: ' ' } : c)), paras: [{}] }, def, true); return r; }
    const on = { underline: false, overline: false, strike: false }, CODE = { underline: '%%u', overline: '%%o', strike: '%%k' }; let s = '';
    const turn = (want) => { for (const k of Object.keys(on)) if (on[k] !== !!want[k]) { s += CODE[k]; on[k] = !on[k]; } };
    for (const c of m.chars) { turn(c); s += c.ch === '\n' ? ' ' : c.ch; }
    turn({}); out.text = s; return out;
  }

  /* ---- the same for an object of the drawing ---- */
  const styleOf = (e) => (root.Ent && root.Ent.tstyle ? root.Ent.tstyle(e.style) : (typeof Ent !== 'undefined' && Ent.tstyle ? Ent.tstyle(e.style) : {})) || {};
  const OBJ = new Set(['text', 'mtext', 'leader', 'dim']);
  const has = (e) => !!e && OBJ.has(e.type) && !(e.type === 'leader' && !e.text) && !e.field;
  const dimLook = (e) => { const E = root.Ent || (typeof Ent !== 'undefined' ? Ent : null), d = E && E.dimStyleOf ? E.dimStyleOf(e) : {}; return { bold: !!d.bold, italic: !!d.italic }; };
  const defOf = (e) => (e.type === 'dim' ? dimLook(e) : e.type === 'text' || e.type === 'mtext' ? { bold: !!styleOf(e).bold, italic: !!styleOf(e).italic } : { bold: false, italic: false });
  const baseOf = (e) => { const d = defOf(e); return { bold: e.bold != null ? !!e.bold : d.bold, italic: e.italic != null ? !!e.italic : d.italic }; };
  const rawOf = (e) => (e.type === 'dim' ? e.text || '<>' : e.text || '');
  const modelOf = (e) => toModel(rawOf(e), baseOf(e));
  function put(e, m) {
    const def = defOf(e), r = e.type === 'text' ? toSingle(m, def) : fromModel(m, def, e.type === 'mtext');
    if (e.type === 'text' || e.type === 'mtext') for (const k of ['bold', 'italic']) if (r[k] == null) delete e[k]; else e[k] = r[k];
    e.text = e.type === 'dim' && r.text === '<>' ? '' : r.text;
    return e;
  }
  const fielded = (e, k) => !!(e && e.field && FLAGS.indexOf(k) < 2 && (e.type === 'text' || e.type === 'mtext'));      // the words come from the drawing: only the whole object has a look
  const state = (e, k) => (fielded(e, k) ? baseOf(e)[k] : has(e) ? same(modelOf(e).chars, k) : false);
  function apply(e, k, on) {
    if (!has(e) && !fielded(e, k)) return false;
    if (fielded(e, k) || FLAGS.indexOf(k) < 2 && e.type === 'text') { if (on === defOf(e)[k]) delete e[k]; else e[k] = !!on; return true; }
    const m = modelOf(e); for (const c of m.chars) c[k] = !!on;
    put(e, m); return true;
  }
  /* for other programs: the look of the whole object and of the style written out in the text itself */
  function outside(e, st) {
    const def = { bold: !!st.bold, italic: !!st.italic }, b = e.bold != null ? !!e.bold : def.bold, i = e.italic != null ? !!e.italic : def.italic, font = e.font || st.font || 'Arial';
    let t = String(e.text == null ? '' : e.text).replace(/\\f\|/g, () => `\\f${font}|`);
    if (b !== def.bold || i !== def.italic) t = `\\f${font}|b${b ? 1 : 0}|i${i ? 1 : 0}|c0|p0;` + t;
    return t;
  }
  return { FLAGS, STACK_CH, toModel, fromModel, toSingle, plainOf, stackText, keyOf, lookOf, plainLook, same, has, defOf, baseOf, modelOf, put, state, apply, outside };
});
/* BOLD, ITALIC, UNDERLINE, OVERLINE, STRIKETHROUGH: on for the selected texts, or off when all of them have it already */
if (typeof window !== 'undefined' && window.document) document.addEventListener('DOMContentLoaded', () => {
  if (typeof Commands === 'undefined') return;
  const make = (k, name) => function* (api) {
    const ids = yield { type: 'select', prompt: `Select texts, leaders and dimensions for ${name}` };
    const list = (ids || []).filter((id) => api.editable(id)).map((id) => api.get(id)).filter((e) => e && TextFmt.apply(Ent.clone(e), k, true));
    if (!list.length) { api.log('No text, leader text or dimension was selected.', 'err'); return; }
    const on = !list.every((e) => TextFmt.state(e, k));
    for (const e of list) { const t = Ent.clone(e); TextFmt.apply(t, k, on); api.replace(e.id, t); }
    api.log(`${name} ${on ? 'set' : 'taken off'}: ${list.length} object${list.length === 1 ? '' : 's'}.`);
    api.setSelection(list.map((e) => e.id));      // B, then I, then U without selecting again
  };
  for (const [c, k, n] of [['BOLD', 'bold', 'bold'], ['ITALIC', 'italic', 'italic'], ['UNDERLINE', 'underline', 'underline'], ['OVERLINE', 'overline', 'overline'], ['STRIKETHROUGH', 'strike', 'strikethrough']]) Commands.defs[c] = [make(k, n), `Sets ${n} for texts, leaders and dimensions, or takes it off`];
});
