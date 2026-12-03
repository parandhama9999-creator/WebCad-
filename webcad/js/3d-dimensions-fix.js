// SPDX-License-Identifier: GPL-3.0-or-later
/* WebCAD 3D dimensions and double-click editing fix
 * Load this file after view3d.js (and after app.js). */
(function () {
  'use strict';

  const ARC_STEPS = 48;          // samples for a full circle; arcs use a fraction
  const HOOK_RETRY_MS = 250;     // how often to retry installing the render hook
  const HOOK_MAX_TRIES = 40;     // give up after ~10 s if the engine never appears

  function projectPoint(p) {
    if (!window.View3D || !View3D.toScreen) return null;
    const q = View3D.toScreen([p.x, p.y, p.z || 0]);
    if (!q) return null;
    return { x: q[0], y: q[1] };
  }

  function initDimensionOverlay() {
    const host = document.getElementById('viewport');
    if (!host) return null;

    let svg = document.getElementById('dim3dOverlay');
    if (!svg) {
      svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.id = 'dim3dOverlay';
      svg.setAttribute('aria-hidden', 'true');
      svg.style.position = 'absolute';
      svg.style.inset = '0';
      svg.style.width = '100%';
      svg.style.height = '100%';
      svg.style.pointerEvents = 'none';
      svg.style.zIndex = '12';
      svg.style.overflow = 'visible';
      host.appendChild(svg);
    }
    return svg;
  }

  function escapeXml(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  function addPolyline(svg, pts, close) {
    if (pts.length < 2) return;
    const line = document.createElementNS('http://www.w3.org/2000/svg', close ? 'polygon' : 'polyline');
    line.setAttribute('points', pts.map((p) => p.x + ',' + p.y).join(' '));
    line.setAttribute('fill', 'none');
    line.setAttribute('stroke', '#f4f7fb');
    line.setAttribute('stroke-width', '1');
    svg.appendChild(line);
  }

  /* Arcs are sampled in world space and each sample projected, so a 3D arc is drawn as
     a polyline along the real curve — never as a full ellipse/circle. */
  function drawArc(svg, pr) {
    const c = pr.c, r = pr.r;
    if (!c || !(r > 0)) return;
    let a1 = Number.isFinite(pr.a1) ? pr.a1 : 0;
    let a2 = Number.isFinite(pr.a2) ? pr.a2 : a1 + Math.PI * 2;
    let sweep = a2 - a1;
    if (sweep <= 0) sweep += Math.PI * 2;
    if (sweep > Math.PI * 2) sweep = Math.PI * 2;

    const steps = Math.max(6, Math.min(96, Math.ceil(ARC_STEPS * sweep / (Math.PI * 2))));
    const pts = [];
    for (let i = 0; i <= steps; i++) {
      const a = a1 + sweep * i / steps;
      const p = projectPoint({ x: c.x + Math.cos(a) * r, y: c.y + Math.sin(a) * r, z: c.z || 0 });
      if (p) pts.push(p);
    }
    addPolyline(svg, pts, false);
  }

  /* Circles stay circles on screen (the existing 3D display is an orthographic overlay);
     the radius is measured in projected pixels with Math.hypot. */
  function drawCircle(svg, pr) {
    const c = projectPoint(pr.c);
    if (!c || !(pr.r > 0)) return;
    const edge = projectPoint({ x: pr.c.x + pr.r, y: pr.c.y, z: pr.c.z || 0 });
    if (!edge) return;
    const rx = Math.hypot(edge.x - c.x, edge.y - c.y);
    if (!(rx > 0)) return;
    const circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    circle.setAttribute('cx', c.x);
    circle.setAttribute('cy', c.y);
    circle.setAttribute('r', rx);
    circle.setAttribute('fill', 'none');
    circle.setAttribute('stroke', '#f4f7fb');
    circle.setAttribute('stroke-width', '1');
    svg.appendChild(circle);
  }

  function syncDimensionOverlay() {
    if (!window.View3D || !View3D.active()) {
      const old = document.getElementById('dim3dOverlay');
      if (old) old.replaceChildren();
      return;
    }

    const svg = initDimensionOverlay();
    if (!svg || !window.WebCAD || !window.Ent) return;

    svg.replaceChildren();
    const ns = 'http://www.w3.org/2000/svg';
    const entities = (window.WebCAD.api && WebCAD.api.allEntities()) || [];

    for (const e of entities) {
      if (!['dim', 'leader', 'text', 'mtext'].includes(e.type)) continue;

      let prims = [];
      try { prims = Ent.prims(e) || []; } catch (_) { continue; }

      for (const pr of prims) {
        if (pr.k === 'seg') {
          const a = projectPoint(pr.a), b = projectPoint(pr.b);
          if (!a || !b) continue;
          const line = document.createElementNS(ns, 'line');
          line.setAttribute('x1', a.x); line.setAttribute('y1', a.y);
          line.setAttribute('x2', b.x); line.setAttribute('y2', b.y);
          line.setAttribute('stroke', '#f4f7fb');
          line.setAttribute('stroke-width', '1');
          svg.appendChild(line);
        } else if (pr.k === 'tri') {
          const pts = pr.pts.map(projectPoint).filter(Boolean);
          if (pts.length < 3) continue;
          const poly = document.createElementNS(ns, 'polygon');
          poly.setAttribute('points', pts.map((p) => p.x + ',' + p.y).join(' '));
          poly.setAttribute('fill', '#f4f7fb');
          svg.appendChild(poly);
        } else if (pr.k === 'text') {
          const p = projectPoint(pr.p);
          if (!p) continue;
          const text = document.createElementNS(ns, 'text');
          text.setAttribute('x', p.x);
          text.setAttribute('y', p.y);
          text.setAttribute('fill', '#f4f7fb');
          text.setAttribute('font-size', Math.max(9, (pr.h || 3) * 3).toFixed(1) + 'px');
          text.setAttribute('text-anchor', pr.align === 'center' ? 'middle' : pr.align === 'right' ? 'end' : 'start');
          text.setAttribute('dominant-baseline', 'hanging');
          text.textContent = escapeXml(pr.s);
          svg.appendChild(text);
        } else if (pr.k === 'arc') {
          drawArc(svg, pr);
        } else if (pr.k === 'circ') {
          drawCircle(svg, pr);
        }
      }
    }
  }

  function openDimensionEditor(e) {
    if (!e || !window.WebCAD) return false;

    let at = { x: e.ox != null ? e.ox : (e.x || 0), y: e.oy != null ? e.oy : (e.y || 0) };
    let h = e.h || (window.WebCAD.S && WebCAD.S.textHeight) || 2.5;
    let value = e.text || (e.type === 'dim' ? '<>' : e.text || '');

    const editor = document.getElementById('mtEditor');
    const textarea = editor && editor.querySelector('textarea');
    if (!editor || !textarea) return false;

    textarea.value = value;
    editor.hidden = false;
    textarea.focus();

    const commit = () => {
      const v = textarea.value;
      editor.hidden = true;
      WebCAD.recordChange(() => {
        const t = Ent.clone(e);
        if (e.type === 'dim') t.text = v.trim() === '<>' ? '' : v.trim();
        else t.text = v.replace(/\s+$/, '');
        WebCAD.api.replace(e.id, t);
      });
      textarea.removeEventListener('keydown', onKey);
    };

    const cancel = () => {
      editor.hidden = true;
      textarea.removeEventListener('keydown', onKey);
    };

    const onKey = ev => {
      if (ev.key === 'Escape') cancel();
      if (ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey)) commit();
    };

    textarea.addEventListener('keydown', onKey);
    const ok = document.getElementById('mtOk');
    const cancelButton = document.getElementById('mtCancel');
    if (ok) ok.onclick = commit;
    if (cancelButton) cancelButton.onclick = cancel;
    return true;
  }

  /* Install exactly one wrapper around the engine's render function. Returns true when
     the wrapper is in place (either newly installed or already ours). */
  function installRenderHook() {
    if (!window.WebCAD || !WebCAD._int || typeof WebCAD._int.render !== 'function') return false;
    if (WebCAD._int.render.__dim3dHooked) return true;

    const originalRender = WebCAD._int.render;
    const hooked = function () {
      originalRender();
      syncDimensionOverlay();
    };
    hooked.__dim3dHooked = true;
    WebCAD._int.render = hooked;
    syncDimensionOverlay();
    return true;
  }

  function init() {
    const cv = document.getElementById('cv3d');
    if (!cv) return;

    cv.addEventListener('dblclick', ev => {
      if (!window.View3D || !View3D.pickEntity) return;
      const id = View3D.pickEntity(ev.clientX, ev.clientY);
      if (id == null) return;
      const e = WebCAD.api.get(id);
      if (e && ['dim', 'leader', 'text', 'mtext'].includes(e.type)) {
        ev.preventDefault();
        openDimensionEditor(e);
      }
    });

    if (installRenderHook()) return;

    // The 3D engine may be created after this script runs. Retry for a bounded time,
    // then clear the timer as soon as the hook is installed (no permanent setInterval).
    let tries = 0;
    const fallbackTimer = setInterval(() => {
      tries++;
      if (installRenderHook() || tries >= HOOK_MAX_TRIES) clearInterval(fallbackTimer);
    }, HOOK_RETRY_MS);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
