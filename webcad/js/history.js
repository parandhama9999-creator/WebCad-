// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* The list of earlier states behind Undo and Redo.
 * A state is the whole drawing as text. Only the newest one is kept whole; every older one is kept as its difference from the next newer
 * one, so a big drawing (or one with large pictures) can go back many steps in little memory. Entries { view, length: 0 } are views, not
 * drawings, and stay as they are. */
(() => {
  'use strict';
  const BLOCK = 65536;
  const own = (s) => (s.length > 12 ? JSON.parse(JSON.stringify(s)) : s);      // a part of a long text would otherwise keep all of it in memory
  function samePrefix(a, b, max) {
    let i = 0; while (i + BLOCK <= max && a.slice(i, i + BLOCK) === b.slice(i, i + BLOCK)) i += BLOCK;
    while (i < max && a.charCodeAt(i) === b.charCodeAt(i)) i++; return i;
  }
  function sameSuffix(a, b, max) {
    const n = a.length, m = b.length; let i = 0; while (i + BLOCK <= max && a.slice(n - i - BLOCK, n - i) === b.slice(m - i - BLOCK, m - i)) i += BLOCK;
    while (i < max && a.charCodeAt(n - 1 - i) === b.charCodeAt(m - 1 - i)) i++; return i;
  }
  /* the text from..to in pieces: one object each, and long values (a picture, a solid) by themselves; f(start, end) */
  function pieces(s, from, to, f) {
    for (let p = from; p < to;) {
      let q = s.indexOf('},{', p); q = q < 0 || q + 2 > to ? to : q + 2;
      if (q - p > 2000) for (const m of s.slice(p, q).matchAll(/":"([^"]{500,})/g)) { const a = p + m.index + 3, b = a + m[1].length; if (a > p) f(p, a); f(a, b); p = b; }
      if (q > p) f(p, q); p = q;
    }
  }
  /* old as { ops, length }: ops are texts, and pairs of numbers for a part of next */
  function pack(old, next) {
    const max = Math.min(old.length, next.length), p = samePrefix(old, next, max), s = sameSuffix(old, next, max - p), to = old.length - s; let ops = p ? [[0, p]] : [];
    if (to - p < 4096 || next.length - s - p < 200) { if (to > p) ops.push(own(old.slice(p, to))); } else {
      const at = new Map(); pieces(next, p, next.length - s, (a, b) => { const t = next.slice(a, b); if (!at.has(t)) at.set(t, a); });
      let run = ops[0] || null, lit = -1; const flush = (e) => { if (lit >= 0) { ops.push(own(old.slice(lit, e))); lit = -1; } };
      pieces(old, p, to, (a, b) => {
        const t = old.slice(a, b);
        if (lit < 0 && run && next.startsWith(t, run[1])) { run[1] += t.length; return; }
        const k = at.get(t); if (k == null) { if (lit < 0) lit = a; return; }
        flush(a); run = [k, k + t.length]; ops.push(run);
      });
      flush(to);
    }
    if (s) ops.push([next.length - s, next.length]);
    const length = ops.reduce((n, o) => n + (typeof o === 'string' ? o.length : 0) + 16, 0);
    return length < old.length ? { ops, length } : old;
  }
  const unpack = (d, next) => (typeof d === 'string' ? d : d.ops.map((o) => (typeof o === 'string' ? o : next.slice(o[0], o[1]))).join(''));
  const last = (list, from = list.length - 1) => { let i = from; while (i >= 0 && list[i].view) i--; return i; };

  function push(list, snap) {
    const i = last(list); if (i >= 0 && typeof list[i] === 'string') list[i] = pack(list[i], snap);
    list.push(snap);
  }
  /* takes the newest state out of the list; undefined when there is none */
  function take(list) {
    const i = last(list); if (i < 0) return undefined;
    const snap = list[i], j = last(list, i - 1); if (j >= 0) list[j] = unpack(list[j], snap);
    list.splice(i, 1); return snap;
  }
  /* the states from the newest to the oldest, whole */
  function* states(list) { let next = null; for (let i = list.length - 1; i >= 0; i--) if (!list[i].view) { next = unpack(list[i], next); yield next; } }
  const size = (list) => list.reduce((n, s) => n + (s ? s.length : 0), 0);
  /* forgets the oldest steps; the newest state always stays, however big the drawing is. Returns the size of what is left. */
  function trim(list, maxEntries, maxChars) {
    let n = size(list);
    while (list.length > maxEntries || n > maxChars + list[Math.max(0, last(list))].length) { const old = list.shift(); if (old == null) break; n -= old.length; }
    return n;
  }
  window.UndoList = { push, take, states, trim, size, pack, unpack };
})();
