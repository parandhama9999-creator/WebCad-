/* WebCAD 3D dimensions and double-click editing fix
 * Load this file after view3d.js (and after app.js). */
(function () {
  'use strict';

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

  function syncDimensionOverlay() {
    if (!window.View3D || !View3D.active()) {
      const svg = document.getElementById('dim3dOverlay');
      if (svg) svg.replaceChildren();
      return;
    }

    const svg = initDimensionOverlay();
    if (!svg || !window.WebCAD || !window.Ent) return;

    svg.replaceChildren();
    const ns = 'http://www.w3.org/2000/svg';
    const entities = (window.WebCAD.api && WebCAD.api.allEntities()) || [];

    for (const e of entities) {
      if (!['dim', 'leader', 'text', 'mtext'].includes(e.type)) continue;

      let prims;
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
          poly.setAttribute('points', pts.map(p => p.x + ',' + p.y).join(' '));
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
        } else if (pr.k === 'arc' || pr.k === 'circ') {
          const c = projectPoint(pr.c);
          if (!c) continue;
          const p1 = projectPoint({ x: pr.c.x + pr.r, y: pr.c.y });
          const rx = p1 ? Math.abs(p1.x - c.x) : 2;
          const ellipse = document.createElementNS(ns, 'ellipse');
          ellipse.setAttribute('cx', c.x); ellipse.setAttribute('cy', c.y);
          ellipse.setAttribute('rx', rx); ellipse.setAttribute('ry', rx);
          ellipse.setAttribute('fill', 'none'); ellipse.setAttribute('stroke', '#f4f7fb'); ellipse.setAttribute('stroke-width', '1');
          svg.appendChild(ellipse);
        }
      }
    }
  }

  function openDimensionEditor(e) {
    if (!e || !window.WebCAD) return false;

    let at = { x: e.ox || e.x || 0, y: e.oy || e.y || 0 };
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

    if (window.WebCAD && window.WebCAD._int) {
      const originalRender = WebCAD._int.render;
      WebCAD._int.render = function () {
        if (originalRender) originalRender();
        syncDimensionOverlay();
      };
    }

    setInterval(syncDimensionOverlay, 250);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
