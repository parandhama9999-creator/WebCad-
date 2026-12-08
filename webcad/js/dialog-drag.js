// Copyright (C) 2026 Parandhama. All Rights Reserved. Commercial software — see LICENSE.
/* WebCAD — move any dialog or palette by its title bar, anywhere in the window (over the ribbon,
 * the command line, to every edge). The title bar always stays reachable: at least 120 px of the
 * dialog stays inside the window sideways and the title bar never leaves the top or bottom.
 * Double-click a title bar to put the dialog back in the middle. Works for dialogs created later
 * too (one listener on the document). */
'use strict';
(() => {
  const HEADS = '.pal-head, .askbox-title, .about-head, #massReport .mr-head';
  const BOXES = '.palette, .askbox, .about-box, #massReport';
  const KEEP_X = 120;                  // px of the dialog that stay visible sideways

  const boxOf = (head) => head.closest(BOXES);
  const headOf = (box) => box.querySelector(HEADS);

  /* switch the dialog to window coordinates once, keeping it where it is on screen */
  function toFixed(box) {
    // layout size and position (an opening animation may still be scaling the dialog around its centre)
    const rr = box.getBoundingClientRect(), w = box.offsetWidth || rr.width, h = box.offsetHeight || rr.height;
    const r = { left: rr.left + rr.width / 2 - w / 2, top: rr.top + rr.height / 2 - h / 2, width: w, height: h };
    if (box.dataset.dragFixed !== '1') {
      box.style.position = 'fixed';
      box.style.margin = '0';
      box.style.right = 'auto'; box.style.bottom = 'auto'; box.style.transform = 'none';
      box.style.boxSizing = 'border-box'; box.style.width = w + 'px';   // keep its size when it leaves a flex / grid parent
      box.dataset.dragFixed = '1';
    }
    box.style.left = r.left + 'px'; box.style.top = r.top + 'px';
    return r;
  }
  function clamp(box, x, y) {
    const r = { width: box.offsetWidth || box.getBoundingClientRect().width }, h = headOf(box);
    const hb = h ? box.clientTop + h.offsetTop + h.offsetHeight : 26;   // title bar bottom, from the dialog's outer top edge
    const vw = window.innerWidth, vh = window.innerHeight;
    x = Math.min(vw - KEEP_X, Math.max(KEEP_X - r.width, x));
    y = Math.min(vh - hb, Math.max(0, y));
    box.style.left = Math.round(x) + 'px'; box.style.top = Math.round(y) + 'px';
  }
  const raise = (box) => {   // above every other dialog / palette, whoever opened it
    let z = 30;
    for (const b of document.querySelectorAll(BOXES)) if (b !== box) z = Math.max(z, parseInt(getComputedStyle(b).zIndex, 10) || 0);
    if ((parseInt(box.style.zIndex, 10) || 0) <= z) box.style.zIndex = String(z + 1);
  };

  document.addEventListener('pointerdown', (ev) => {
    if (ev.button !== 0) return;
    const head = ev.target.closest(HEADS);
    if (!head || ev.target.closest('button, input, select, textarea, a')) return;
    const box = boxOf(head);
    if (!box) return;
    ev.preventDefault();
    const r = toFixed(box);
    raise(box);
    const ox = ev.clientX - r.left, oy = ev.clientY - r.top;
    box.classList.add('dragging');
    const move = (e) => clamp(box, e.clientX - ox, e.clientY - oy);
    const up = () => {
      box.classList.remove('dragging');
      removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up);
    };
    addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
  }, true);

  // clicking anywhere in a moved dialog brings it to the front
  document.addEventListener('pointerdown', (ev) => {
    const box = ev.target.closest && ev.target.closest(BOXES);
    if (box && box.dataset.dragFixed === '1') raise(box);
  });

  // double-click the title bar: back to the middle of the window
  document.addEventListener('dblclick', (ev) => {
    const head = ev.target.closest(HEADS);
    if (!head || ev.target.closest('button, input, select, textarea, a')) return;
    const box = boxOf(head);
    if (!box) return;
    const r = toFixed(box);
    clamp(box, (window.innerWidth - r.width) / 2, Math.max(0, (window.innerHeight - r.height) / 2));
  });

  /* a dialog that opens partly below the window is moved up so its buttons can be reached
     (a dialog taller than the window gets max-height in CSS and scrolls inside) */
  function fitOnScreen(box) {
    if (box.hidden || !box.matches('.palette.dialog, .palette')) return;
    const rr = box.getBoundingClientRect();
    if (!rr.height) return;
    // real size (an opening animation may still scale it): keep the centre, use the layout size
    const w = box.offsetWidth, h = box.offsetHeight;
    const r = { left: rr.left + rr.width / 2 - w / 2, top: rr.top + rr.height / 2 - h / 2 };
    r.right = r.left + w; r.bottom = r.top + h;
    const vh = window.innerHeight, vw = window.innerWidth;
    if (r.bottom <= vh - 4 && r.top >= 0 && r.right <= vw && r.left >= 0) return;
    toFixed(box);
    clamp(box, Math.min(Math.max(4, r.left), Math.max(4, vw - w - 4)), Math.max(4, Math.min(r.top, vh - h - 4)));
  }
  // check when a dialog opens, and again whenever it grows while open (content filled in later)
  const sizeWatch = typeof ResizeObserver !== 'undefined' ? new ResizeObserver((list) => { for (const en of list) fitOnScreen(en.target); }) : null;
  new MutationObserver((list) => {
    for (const m of list) {
      const el = m.target;
      if (el.nodeType !== 1 || !el.matches(BOXES)) continue;
      if (el.hidden) { if (sizeWatch) sizeWatch.unobserve(el); continue; }
      requestAnimationFrame(() => fitOnScreen(el));
      if (sizeWatch && el.matches('.palette')) sizeWatch.observe(el);
    }
  }).observe(document.documentElement, { attributes: true, attributeFilter: ['hidden'], subtree: true });

  // after the window is resized, pull moved dialogs back in
  addEventListener('resize', () => {
    for (const box of document.querySelectorAll(BOXES)) {
      if (box.dataset.dragFixed !== '1' || box.hidden) continue;
      const r = box.getBoundingClientRect();
      clamp(box, r.left, r.top);
    }
  });
})();
