// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* The writing area of the text editor: words can be bold, slanted, underlined, overlined or struck through while they are typed or
 * after they are marked. What it does not offer itself (fonts, sizes, colours, stacked fractions of a drawing) stays on the letters.
 * Typing is left to the browser, so that every keyboard and input method (Telugu, Hindi ...) works; the look is read back from it. */
(() => {
  'use strict';
  const F = window.TextFmt, SC = F.STACK_CH, ZW = '\u200b';
  const lookKey = (c) => F.keyOf(c) + '|' + (c.pa || '');
  const clrOf = (c) => (typeof c.color === 'string' ? c.color : c.color != null ? '#' + (Math.round(c.color) & 0xffffff).toString(16).padStart(6, '0') : c.colorIndex != null && typeof ACI !== 'undefined' && ACI[c.colorIndex] && !/^#f{6}$/i.test(ACI[c.colorIndex]) ? ACI[c.colorIndex] : '');

  function RichEdit(el, onChange) {
    let looks = new Map(), size = 1, hist = [], at = -1, lastKind = '', lastT = 0, composing = false, single = false, base = F.plainLook();
    const look0 = () => ({ ...F.plainLook(), bold: base.bold, italic: base.italic, pa: '' });

    /* ---- letters -> page ---- */
    function dress(s, c) {
      const line = [c.underline && 'underline', c.overline && 'overline', c.strike && 'line-through'].filter(Boolean).join(' ');
      s.style.fontWeight = c.bold ? 'bold' : 'normal'; s.style.fontStyle = c.italic ? 'italic' : 'normal'; if (line) s.style.textDecorationLine = line;
      if (c.font) s.style.fontFamily = Ent.fontCss(c.font);
      const k = c.height != null ? c.height / size : c.relHeight != null ? c.relHeight : 1; if (k !== 1 && k > 0) s.style.fontSize = Math.max(0.3, Math.min(5, k)) + 'em';
      const col = clrOf(c); if (col) s.style.color = col;
    }
    function spanFor(c) {
      const s = document.createElement('span'), k = lookKey(c); if (!looks.has(k)) { const o = F.lookOf(c); o.pa = c.pa || ''; looks.set(k, o); }
      s.dataset.k = k; dress(s, c); return s;
    }
    function draw(chars, a, b = a) {
      const frag = document.createDocumentFragment();
      for (let i = 0; i < chars.length;) {
        const c = chars[i];
        if (c.stack) {
          const s = spanFor(c), n = document.createElement('i'), d = document.createElement('i'); s.className = 'mt-stack ' + c.stack.kind; s.contentEditable = 'false'; s._stack = c.stack; n.textContent = c.stack.num; d.textContent = c.stack.den || ' '; s.append(n, d); frag.append(s); i++; continue;
        }
        const k = lookKey(c); let t = ''; for (; i < chars.length && !chars[i].stack && lookKey(chars[i]) === k; i++) t += chars[i].ch;
        const s = spanFor(c); s.textContent = t; frag.append(s);
      }
      const end = document.createElement('br'); end.dataset.end = '1'; frag.append(end);
      el.replaceChildren(frag); if (a != null) select(a, b);
    }

    /* ---- page -> letters ---- */
    let left = null;      // the marked words while another field (search for a symbol, a list) has the cursor
    const inside = () => { const s = getSelection(); return !!s.anchorNode && el.contains(s.anchorNode); };
    el.addEventListener('blur', () => { if (inside()) { left = null; const r = read(); left = { a: r.a, b: r.b }; } });
    document.addEventListener('selectionchange', () => { if (left && document.activeElement === el && inside()) left = null; });
    function read() {
      const chars = [], sel = getSelection(), marks = { a: null, f: null }; let look = look0();
      const mark = (node, off, n) => { if (sel.anchorNode === node && sel.anchorOffset === off) marks.a = n; if (sel.focusNode === node && sel.focusOffset === off) marks.f = n; };
      const walk = (node, l) => {
        if (node.nodeType === 3) {
          let n = 0; const t = node.data; mark(node, 0, chars.length);
          for (const ch of t) { n += ch.length; if (ch !== ZW && ch !== '\r') chars.push({ ch, ...l }); mark(node, n, chars.length); if (ch.length > 1) mark(node, n - 1, chars.length); }
          return;
        }
        if (node.nodeType !== 1) return;
        if (node._stack) { chars.push({ ch: SC, ...(looks.get(node.dataset.k) || l), stack: node._stack }); return; }
        if (node.tagName === 'BR') { if (!node.dataset.end) chars.push({ ch: '\n', ...l }); return; }
        if (node !== el && /^(DIV|P)$/.test(node.tagName) && chars.length && chars[chars.length - 1].ch !== '\n') chars.push({ ch: '\n', ...l });
        const own = node.dataset && node.dataset.k && looks.get(node.dataset.k) || l; let i = 0;
        for (const kid of [...node.childNodes]) { mark(node, i++, chars.length); walk(kid, own); }
        mark(node, i, chars.length);
      };
      walk(el, look); if (marks.a == null && left) { marks.a = left.a; marks.f = left.b; } const n = chars.length, a = marks.a == null ? n : marks.a, f = marks.f == null ? a : marks.f;
      return { chars, a: Math.min(a, f), b: Math.max(a, f) };
    }
    function select(a, b = a) {
      const place = (n) => {      // (straight after draw(): one span after the other, then the end mark)
        const kids = [...el.childNodes]; let left = n;
        for (let i = 0; i < kids.length; i++) {
          const q = kids[i]; if (q.tagName === 'BR') return [el, i];
          if (q._stack) { if (left === 0) return [el, i]; if (--left === 0 && (!kids[i + 1] || kids[i + 1]._stack || kids[i + 1].tagName === 'BR')) return [el, i + 1]; continue; }
          const ch = [...q.textContent], next = kids[i + 1];
          if (left < ch.length || (left === ch.length && !(ch[left - 1] === '\n' && next && next.tagName === 'SPAN'))) return [q.firstChild, ch.slice(0, left).join('').length];
          left -= ch.length;
        }
        return [el, kids.length];
      };
      const [n1, o1] = place(a), [n2, o2] = b === a ? [n1, o1] : place(b); getSelection().setBaseAndExtent(n1, o1, n2, o2);
    }

    /* ---- steps back and forward ---- */
    const freeze = (r) => ({ chars: r.chars.map((c) => ({ ...c })), a: r.a, b: r.b });
    function note(kind) {
      const r = read(), now = Date.now(), cur = hist[at];
      if (cur && cur.chars.length === r.chars.length && cur.chars.every((c, i) => c.ch === r.chars[i].ch && lookKey(c) === lookKey(r.chars[i]) && c.stack === r.chars[i].stack)) { cur.a = r.a; cur.b = r.b; return r; }
      if (kind === 'type' && lastKind === 'type' && now - lastT < 700 && at > 0 && at === hist.length - 1) hist[at] = freeze(r); else { hist.length = at + 1; hist.push(freeze(r)); at++; if (hist.length > 200) { hist.shift(); at--; } }
      lastKind = kind; lastT = now; return r;
    }
    function step(d) { if (!hist[at + d]) return; at += d; lastKind = ''; const h = hist[at]; draw(h.chars.map((c) => ({ ...c })), h.a, h.b); onChange && onChange(); }
    const change = (chars, a, b) => { draw(chars, a, b); note('do'); onChange && onChange(); };

    /* ---- what the buttons and keys do ---- */
    const lookAt = (r) => { const c = r.chars[r.a - 1] || r.chars[r.a]; const o = c && c.ch !== '\n' ? c : r.chars[r.a] && r.chars[r.a].ch !== '\n' ? r.chars[r.a] : c; const l = o ? { ...F.lookOf(o), pa: o.pa || '' } : look0(); return l; };
    const pend = () => { const s = getSelection(), n = s.anchorNode && (s.anchorNode.nodeType === 3 ? s.anchorNode.parentNode : s.anchorNode); return n && n.dataset && n.dataset.k && n.textContent === ZW ? looks.get(n.dataset.k) : null; };
    function insert(text) {
      const r = read(), l = pend() || lookAt(r); text = String(text).replace(/\r\n?/g, '\n'); if (single) text = text.replace(/\n+/g, ' ');
      const add = [...text].map((ch) => ({ ch, ...l })); r.chars.splice(r.a, r.b - r.a, ...add); change(r.chars, r.a + add.length);
    }
    const isOn = (r, k) => (r.b > r.a ? F.same(r.chars.slice(r.a, r.b), k) : !!(pend() || lookAt(r))[k]);
    function toggle(k) {
      const r = read(), on = !isOn(r, k);
      if (r.b > r.a) { for (let i = r.a; i < r.b; i++) r.chars[i][k] = on; change(r.chars, r.a, r.b); return on; }
      const l = { ...(pend() || lookAt(r)), [k]: on };      // nothing is marked: what is typed next
      draw(r.chars, r.a); const s = spanFor(l); s.textContent = ZW; const sel = getSelection(), g = sel.getRangeAt(0); let n = g.startContainer, o = g.startOffset;
      if (n.nodeType === 3) { const p = n.parentNode; if (o > 0 && o < n.data.length) { const rest = p.cloneNode(false); rest.textContent = n.data.slice(o); n.data = n.data.slice(0, o); p.after(s, rest); } else if (o === 0) p.before(s); else p.after(s); } else n.insertBefore(s, n.childNodes[o] || null);
      sel.setBaseAndExtent(s.firstChild, 1, s.firstChild, 1); onChange && onChange(); return on;
    }
    /* 1/2, 0.2^-0.1, 3#4 marked: one number over the other; a stack marked: back to plain letters */
    function stack() {
      const r = read(), part = r.chars.slice(r.a, r.b); if (!part.length) return false;
      if (part.some((c) => c.stack)) { const out = part.flatMap((c) => (c.stack ? [...F.stackText(c.stack)].map((ch) => ({ ...c, stack: undefined, ch })) : [c])); r.chars.splice(r.a, part.length, ...out); change(r.chars, r.a, r.a + out.length); return true; }
      const m = /^([^/^#\n]*)([/^#])([^/^#\n]*)$/.exec(F.plainOf(part)); if (!m || !(m[1] + m[3]).trim()) return false;
      r.chars.splice(r.a, part.length, { ...F.lookOf(part[0]), pa: part[0].pa || '', ch: SC, stack: { num: m[1].trim(), den: m[3].trim(), kind: m[2] === '/' ? 'bar' : m[2] === '#' ? 'diag' : 'none' } }); change(r.chars, r.a, r.a + 1); return true;
    }

    el.addEventListener('compositionstart', () => { composing = true; });
    el.addEventListener('compositionend', () => { composing = false; note('type'); onChange && onChange(); });
    el.addEventListener('beforeinput', (ev) => {
      const t = ev.inputType || '';
      if (t === 'historyUndo' || t === 'historyRedo') { ev.preventDefault(); step(t === 'historyUndo' ? -1 : 1); }
      else if (t === 'insertParagraph' || t === 'insertLineBreak') { ev.preventDefault(); insert('\n'); }
      else if (/^format/.test(t)) { ev.preventDefault(); const k = { formatBold: 'bold', formatItalic: 'italic', formatUnderline: 'underline', formatStrikeThrough: 'strike' }[t]; if (k) toggle(k); }
    });
    el.addEventListener('input', () => {
      if (composing) return;
      const r = note('type'), t = F.plainOf(r.chars);
      if (/%%[cdp]/i.test(t)) {      // %%c %%d %%p typed: the sign itself
        const SIGN = { c: 'Ø', d: '°', p: '±' };
        for (let i = 0; i + 2 < r.chars.length; i++) { const s = r.chars[i + 2].ch.toLowerCase(); if (r.chars[i].ch === '%' && r.chars[i + 1].ch === '%' && SIGN[s]) { r.chars.splice(i, 3, { ...r.chars[i], ch: SIGN[s] }); if (r.a > i) r.a = Math.max(i + 1, r.a - 2); } }
        change(r.chars, r.a); return;
      }
      if (!el.lastChild || !(el.lastChild.dataset && el.lastChild.dataset.end)) { const b = document.createElement('br'); b.dataset.end = '1'; el.append(b); }
      onChange && onChange();
    });
    const clip = (ev, cut) => { const r = read(); if (r.b <= r.a) return; ev.preventDefault(); ev.stopPropagation(); ev.clipboardData.setData('text/plain', F.plainOf(r.chars.slice(r.a, r.b))); if (cut) { r.chars.splice(r.a, r.b - r.a); change(r.chars, r.a); } };
    el.addEventListener('copy', (ev) => clip(ev, false)); el.addEventListener('cut', (ev) => clip(ev, true));
    el.addEventListener('paste', (ev) => { ev.preventDefault(); ev.stopPropagation(); insert(ev.clipboardData.getData('text/plain')); });
    el.addEventListener('drop', (ev) => ev.preventDefault());
    el.addEventListener('keydown', (ev) => {
      if (ev.isComposing || !(ev.ctrlKey || ev.metaKey) || ev.altKey) return;
      const k = ev.code, act = { KeyB: () => toggle('bold'), KeyI: () => toggle('italic'), KeyU: () => toggle('underline'), KeyZ: () => step(ev.shiftKey ? 1 : -1), KeyY: () => step(1) }[k]; if (act) { ev.preventDefault(); act(); }
    });

    const api = {
      el,
      /* raw: the text in codes; look: bold / italic of the object; h: its height (for sizes written in the text) */
      open(raw, look, h, oneLine) {
        base = { ...F.plainLook(), ...look }; size = h || 1; single = !!oneLine; looks = new Map(); const m = F.toModel(raw || '', base); let p = 0;
        for (const c of m.chars) { c.pa = m.paras[p] && (m.paras[p].align || m.paras[p].fmt) ? JSON.stringify(m.paras[p]) : ''; if (c.ch === '\n') p++; }
        hist = []; at = -1; lastKind = ''; left = null; draw(m.chars, null); hist.push({ chars: m.chars.map((c) => ({ ...c })), a: m.chars.length, b: m.chars.length }); at = 0;
      },
      model(ownAlign) {      // ownAlign false: the paragraphs follow the alignment of the whole text
        const { chars } = read(), paras = [], line = []; const close = () => { const w = line.find((c) => c.pa); const p = w ? JSON.parse(w.pa) : {}; paras.push({ align: ownAlign === false ? null : p.align || null, fmt: p.fmt || null }); line.length = 0; };
        for (const c of chars) { line.push(c); if (c.ch === '\n') close(); } close(); return { chars: chars.map(({ pa, ...c }) => c), paras };
      },
      get value() { return F.plainOf(read().chars); }, set value(v) { const l = look0(), chars = [...String(v)].map((ch) => ({ ch, ...l })); change(chars, chars.length); },
      state(k) { return isOn(read(), k); }, sel: read, select, insert, toggle, stack, undo: () => step(-1), redo: () => step(1),
      focus() { if (document.activeElement === el) return; const q = left, r = q && read(); el.focus({ preventScroll: true }); if (q) { draw(r.chars, Math.min(q.a, r.chars.length), Math.min(q.b, r.chars.length)); left = null; } },
      changed() { return at > 0; },
    };
    return api;
  }
  window.RichEdit = RichEdit;
})();
