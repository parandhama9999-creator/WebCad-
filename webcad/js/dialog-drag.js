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
    const r = box.getBoundingClientRect();
    if (box.dataset.dragFixed !== '1') {
      box.style.position = 'fixed';
      box.style.margin = '0';
      box.style.right = 'auto'; box.style.bottom = 'auto'; box.style.transform = 'none';
      box.style.boxSizing = 'border-box'; box.style.width = r.width + 'px';   // keep its size when it leaves a flex / grid parent
      box.dataset.dragFixed = '1';
    }
    box.style.left = r.left + 'px'; box.style.top = r.top + 'px';
    return r;
  }
  function clamp(box, x, y) {
    const r = box.getBoundingClientRect(), h = headOf(box);
    const hb = h ? h.getBoundingClientRect().bottom - r.top : 26;   // title bar bottom, from the dialog's top edge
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

  // after the window is resized, pull moved dialogs back in
  addEventListener('resize', () => {
    for (const box of document.querySelectorAll(BOXES)) {
      if (box.dataset.dragFixed !== '1' || box.hidden) continue;
      const r = box.getBoundingClientRect();
      clamp(box, r.left, r.top);
    }
  });
})();
