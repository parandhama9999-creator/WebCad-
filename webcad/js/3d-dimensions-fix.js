// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Cadora 3D dimensions & annotation text overlay.
 * Renders crisp projected 3D text labels for dimensions, leaders, text, mtext,
 * and anonymous *D... AutoCAD dimension blocks whenever View3D is active. */
'use strict';

(() => {
  const TEXT_TYPES = new Set(['dim', 'leader', 'text', 'mtext', 'table', 'gdtol', 'datum', 'attdef']);

  function projectPoint(p) {
    if (typeof View3D === 'undefined' || !View3D.toScreen) return null;
    const q = View3D.toScreen([p.x, p.y, p.z || 0]);
    if (!q || q[2] < -1 || q[2] > 1) return null;
    return { x: q[0], y: q[1] };
  }

  function ensureOverlay() {
    const host = document.getElementById('viewport');
    if (!host) return null;
    let svg = document.getElementById('dim3dOverlay');
    if (!svg) {
      svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.id = 'dim3dOverlay';
      svg.setAttribute('aria-hidden', 'true');
      svg.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:2;overflow:hidden;';
      host.appendChild(svg);
    } else if (svg.style.zIndex !== '2') {
      svg.style.zIndex = '2';
    }
    return svg;
  }

  function syncDimensionOverlay() {
    if (typeof View3D === 'undefined' || !View3D.active()) {
      const old = document.getElementById('dim3dOverlay');
      if (old) old.replaceChildren();
      return;
    }
    const svg = ensureOverlay();
    if (!svg || typeof WebCAD === 'undefined' || typeof Ent === 'undefined') return;
    /* While the view is being orbited or panned the texts are hidden and rebuilt when it stops: projecting every label
       each frame is what made orbit and pan crawl on big drawings. */
    if (View3D.interacting) { svg.style.visibility = 'hidden'; return; }
    svg.style.visibility = '';

    /* The text overlay only changes with the drawing or the camera. A mouse move redraws the 3D view many times a second,
       so rebuild it only when its inputs changed. */
    const S3 = View3D.state, W3 = WebCAD._int && WebCAD._int.sceneToken ? WebCAD._int.sceneToken() : '';
    const key = !S3 ? '' : [W3, S3.persp ? 1 : 0, S3.halfH, S3.dir.join(','), S3.up.join(','), S3.target.join(','), svg.parentElement ? svg.parentElement.clientWidth + 'x' + svg.parentElement.clientHeight : ''].join('|');
    if (S3 && svg._key === key && svg.firstChild) return;
    svg._key = key;
    svg.replaceChildren();
    const ns = 'http://www.w3.org/2000/svg';
    const entities = (WebCAD.api && WebCAD.api.visibleEntities && WebCAD.api.visibleEntities()) || [];

    // what is drawn: block references and unedited imported dimensions are opened into their parts, each with its own colour (as in 2D)
    const parts = [];
    for (const e0 of entities) {
      if (!TEXT_TYPES.has(e0.type) && e0.type !== 'insert') continue;
      let lv; try { lv = Ent.leaves ? Ent.leaves(e0) : [e0]; } catch (_) { lv = [e0]; }
      for (const k of lv) if (TEXT_TYPES.has(k.type) || k.type === 'insert') parts.push([k, e0.id]);
    }
    const byId = new Map();      // the label elements of each object, so a hover or selection can mark them
    const put = (id, el) => { let a = byId.get(id); if (!a) byId.set(id, a = []); a.push(el); svg.appendChild(el); };
    for (const [e, topId] of parts) {
      const isIns = e.type === 'insert';

      let prims = [];
      try { prims = Ent.prims(e) || []; } catch (_) { continue; }
      const col = (WebCAD.colorOf && WebCAD.colorOf(e)) || '#f4f7fb';
      const lvl = isIns && (e.z || (e.arr && (e.arr.levels | 0) > 1)) && Ent.arrLevelPlanes ? Ent.arrLevelPlanes(e) : null;
      const planes = lvl && lvl.length ? lvl : [e.plane || null];

      for (const pl of planes) {
        const toW = (q) => (pl ? Ent.planeTo3D(pl, q) : { x: q.x, y: q.y, z: q.z || 0 });
        for (const pr of prims) {
          if (pr.k !== 'text' || pr.s == null || pr.s === '') continue;
          const p = projectPoint(toW(pr.p));
          if (!p) continue;
          const rot = pr.rot || 0;
          const h = pr.h || 2.5;
          const pRight = projectPoint(toW({ x: pr.p.x + Math.cos(rot) * h, y: pr.p.y + Math.sin(rot) * h, z: pr.p.z || 0 }));
          const pUp = projectPoint(toW({ x: pr.p.x - Math.sin(rot) * h, y: pr.p.y + Math.cos(rot) * h, z: pr.p.z || 0 }));
          const pxH = pUp ? Math.hypot(pUp.x - p.x, pUp.y - p.y) : (pRight ? Math.hypot(pRight.x - p.x, pRight.y - p.y) : 0);
          if (pxH < 2.5) continue;
          const angDeg = pRight ? (Math.atan2(pRight.y - p.y, pRight.x - p.x) * 180 / Math.PI) : 0;

          if (pr.shx && typeof SHXFonts !== 'undefined' && SHXFonts.canDraw(pr.s)) {
            const lay = SHXFonts.layout(pr.s, h, pr.shx, { wf: pr.wf || 1, align: pr.align || 'left', rot, x: pr.p.x, y: pr.p.y, italic: !!pr.italic });
            let d = '';
            const z0 = pr.p.z || 0;
            for (const pl of lay.polylines) {
              const pts = [];
              for (const pt of pl) {
                const sp = projectPoint(toW({ x: pt.x, y: pt.y, z: z0 }));
                if (sp) pts.push(`${sp.x.toFixed(1)} ${sp.y.toFixed(1)}`);
              }
              if (pts.length >= 2) d += 'M' + pts.join('L') + ' ';
            }
            if (d) {
              const path = document.createElementNS(ns, 'path');
              path.setAttribute('d', d.trim());
              path.setAttribute('fill', 'none');
              path.setAttribute('stroke', pr.color || col);
              path.setAttribute('stroke-width', Math.max(0.65, Math.min(2000, pxH) * (pr.bold ? 0.095 : lay.strokeRatio)).toFixed(2));
              path.setAttribute('stroke-linecap', 'round');
              path.setAttribute('stroke-linejoin', 'round');
              put(topId, path);
            }
            continue;
          }

          const text = document.createElementNS(ns, 'text');
          text.setAttribute('x', p.x.toFixed(1));
          text.setAttribute('y', p.y.toFixed(1));
          text.setAttribute('fill', pr.color || col);
          text.setAttribute('font-family', (Ent.fontCss && Ent.fontCss(pr.font)) || 'Arial, sans-serif');
          text.setAttribute('font-size', Math.min(2000, pxH).toFixed(2) + 'px');   // the real size: 2D draws it exactly so
          if (pr.bold) text.setAttribute('font-weight', 'bold');
          if (pr.italic) text.setAttribute('font-style', 'italic');
          text.setAttribute('text-anchor', pr.align === 'center' ? 'middle' : pr.align === 'right' ? 'end' : 'start');
          text.setAttribute('dominant-baseline', 'alphabetic');
          const wf = pr.wf && pr.wf !== 1 ? pr.wf : 1;      // width factor: the text is stretched sideways from its start point
          const tf = [];
          if (Math.abs(angDeg) > 0.2) tf.push(`rotate(${angDeg.toFixed(2)} ${p.x.toFixed(1)} ${p.y.toFixed(1)})`);
          if (wf !== 1) tf.push(`translate(${p.x.toFixed(1)} ${p.y.toFixed(1)}) scale(${wf} 1) translate(${(-p.x).toFixed(1)} ${(-p.y).toFixed(1)})`);
          if (tf.length) text.setAttribute('transform', tf.join(' '));
          text.textContent = String(pr.s);
          put(topId, text);
        }
      }
    }
    labels = byId; marked = new Map(); mark(lastSel, lastHover);
  }

  /* Hover and selection marks on the labels: a hovered text is thickened in its own colour, a selected one turns blue. */
  let labels = new Map(), marked = new Map();
  function setMark(el, how) {
    const path = el.tagName === 'path', d = el.dataset;
    if (d.fill === undefined) { d.fill = el.getAttribute(path ? 'stroke' : 'fill') || ''; d.w = path ? el.getAttribute('stroke-width') : ''; }
    const col = how === 'sel' ? '#4da3ff' : d.fill;
    if (path) { el.setAttribute('stroke', col); el.setAttribute('stroke-width', how ? (parseFloat(d.w) + 1).toFixed(2) : d.w); return; }
    el.setAttribute('fill', col);
    if (how) { el.setAttribute('stroke', col); el.setAttribute('stroke-width', '0.8'); } else { el.removeAttribute('stroke'); el.removeAttribute('stroke-width'); }
  }
  let lastSel = null, lastHover = '';
  function mark(selection, hoverId) {
    lastSel = selection; lastHover = hoverId;
    const want = new Map();
    if (selection) for (const id of selection) if (labels.has(id)) want.set(id, 'sel');
    if (hoverId && !want.has(hoverId) && labels.has(hoverId)) want.set(hoverId, 'hov');
    for (const [id, how] of marked) if (want.get(id) !== how) { if (!want.has(id)) for (const el of labels.get(id) || []) setMark(el, null); marked.delete(id); }
    for (const [id, how] of want) if (marked.get(id) !== how) { for (const el of labels.get(id)) setMark(el, how); marked.set(id, how); }
  }
  window.Dim3DOverlay = { sync: syncDimensionOverlay, mark };
})();
