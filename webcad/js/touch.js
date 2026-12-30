// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Fingers on the drawing area. One finger works like the left mouse button: a tap clicks, a drag draws a window or moves a grip.
   Two fingers zoom and pan together, three fingers turn a 3D view, and a finger held still is the right button (menu, or Enter
   while a command asks for objects). The first finger is held back until it is clear which of these is meant, so a zoom
   never starts with a point that nobody wanted. */
'use strict';
const Touch = (() => {
  const MOVE = 8, HOLD = 550;      // pixels a finger may tremble; milliseconds until it counts as held
  const down = new Map(); let mode = 'none', first = null, timer = 0, grip = null;
  const mid = () => { let x = 0, y = 0; for (const p of down.values()) { x += p.x; y += p.y; } return { x: x / down.size, y: y / down.size }; };
  const span = () => { const c = mid(); let s = 0; for (const p of down.values()) s += Math.hypot(p.x - c.x, p.y - c.y); return s / down.size; };
  function send(type, ev, el, over = {}) {
    const o = new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, view: window, pointerId: ev.pointerId, pointerType: 'touch', isPrimary: true, clientX: ev.clientX, clientY: ev.clientY, screenX: ev.screenX, screenY: ev.screenY, button: 0, buttons: type === 'pointerup' || type === 'pointercancel' ? 0 : 1, ...over });
    o._replayed = true; el.dispatchEvent(o);
  }
  const stopTimer = () => { clearTimeout(timer); timer = 0; };
  /* what was held back is told now: first where the pointer is, then that the button went down */
  function release() { stopTimer(); if (mode !== 'held') return; mode = 'one'; send('pointermove', first.ev, first.el, { button: -1, buttons: 0 }); send('pointerdown', first.ev, first.el); }
  function onDown(ev) {
    ev.preventDefault(); ev.stopImmediatePropagation(); down.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    if (down.size === 1) {
      const el = ev.target; first = { ev, el }; mode = 'held';
      timer = setTimeout(() => { if (mode !== 'held') return; mode = 'rest'; send('pointermove', first.ev, el, { button: -1, buttons: 0 }); send('pointerdown', first.ev, el, { button: 2, buttons: 2 }); send('pointerup', first.ev, el, { button: 2 }); }, HOLD); return;
    }
    stopTimer(); if (mode === 'one') send('pointercancel', first.ev, first.el); if (mode !== 'rest') mode = 'many';
    grip = { ...mid(), s: span(), n: down.size };
  }
  function onMove(ev) {
    const p = down.get(ev.pointerId); if (!p) return;
    const far = Math.hypot(ev.clientX - first.ev.clientX, ev.clientY - first.ev.clientY);
    p.x = ev.clientX; p.y = ev.clientY;
    if (mode === 'held') { if (far <= MOVE) { ev.stopImmediatePropagation(); return; } release(); return; }
    if (mode === 'one') return;
    ev.stopImmediatePropagation(); if (mode !== 'many' || down.size < 2) return;
    const c = mid(), s = span(), g = grip, V = window.View3D && View3D.active && View3D.active() ? View3D : null, W = window.WebCAD; grip = { ...c, s, n: down.size }; if (g.n !== down.size) return;
    const f = down.size === 2 && g.s > 4 && s > 4 ? s / g.s : 1;
    if (V && down.size >= 3) V.turnBy(c.x - g.x, c.y - g.y); else if (V) V.pinch(f, g.x, g.y, c.x, c.y); else if (W && W.pinch) W.pinch(f, g.x, g.y, c.x, c.y);
  }
  function onUp(ev) {
    if (!down.has(ev.pointerId)) return; const cancelled = ev.type === 'pointercancel';
    if (mode === 'held' && !cancelled) release(); stopTimer(); down.delete(ev.pointerId);
    if (mode !== 'one') { ev.stopImmediatePropagation(); if (mode === 'many' && down.size) grip = { ...mid(), s: span(), n: down.size }; }
    if (!down.size) mode = 'none'; else if (down.size < 2) mode = 'rest';      // the last finger of a zoom draws nothing
  }
  const on = (ev) => ev.pointerType === 'touch' && !ev._replayed;
  function start(ids) {
    const mine = (ev) => ids.includes(ev.target.id);
    document.addEventListener('pointerdown', (ev) => { if (on(ev) && mine(ev)) onDown(ev); }, true);
    document.addEventListener('pointermove', (ev) => { if (on(ev)) onMove(ev); }, true);
    for (const t of ['pointerup', 'pointercancel']) document.addEventListener(t, (ev) => { if (on(ev)) onUp(ev); }, true);
  }
  start(['cv', 'cv3d']);
  return { mode: () => mode };
})();
window.Touch = Touch;
