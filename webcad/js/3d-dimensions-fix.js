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

  /* with several views every view has its own layer of labels, cut off at its frame */
  function paneOverlay(i, rect) {
    const host = document.getElementById('viewport'); if (!host) return null;
    let box = document.getElementById('dim3dPane' + i);
    if (!box) {
      box = document.createElement('div'); box.id = 'dim3dPane' + i; box.className = 'dim3dPane'; box.style.cssText = 'position:absolute;overflow:hidden;pointer-events:none;z-index:2;';
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); svg.setAttribute('class', 'dim3d'); svg.setAttribute('aria-hidden', 'true'); svg.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;overflow:visible;'; box.appendChild(svg); host.appendChild(box);
    }
    const h = host.getBoundingClientRect(), pos = [rect.left - h.left, rect.top - h.top, rect.width, rect.height], k = pos.join();
    if (box._k !== k) { box._k = k; ['left', 'top', 'width', 'height'].forEach((n, j) => { box.style[n] = pos[j] + 'px'; }); }
    return box.firstChild;
  }
  let several = false;
  function sync() {
    const sp = typeof View3D !== 'undefined' && View3D.active() && View3D.split;
    if (!sp) {
      if (several) { several = false; if (document.querySelectorAll) document.querySelectorAll('.dim3dPane').forEach((b) => b.remove()); layers.clear(); }
      syncDimensionOverlay(null); return;
    }
    if (!several) { several = true; const old = document.getElementById('dim3dOverlay'); if (old) { old.replaceChildren(); old._key = ''; } layers.clear(); }
    sp.views.forEach((v, i) => {
      const off = sp.big != null && sp.big !== i, svg = paneOverlay(i, v.rect); if (!svg) return;
      if (off) { svg.replaceChildren(); svg._key = ''; return; }
      if (i === sp.active) syncDimensionOverlay(svg); else View3D.inView(i, () => syncDimensionOverlay(svg, true));
    });
  }

  function ensureOverlay() {
    const host = document.getElementById('viewport');
    if (!host) return null;
    let svg = document.getElementById('dim3dOverlay');
    if (!svg) {
      svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.id = 'dim3dOverlay'; svg.setAttribute('class', 'dim3d');
      svg.setAttribute('aria-hidden', 'true');
      svg.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:2;overflow:visible;';
      host.appendChild(svg);
    } else if (svg.style.zIndex !== '2') {
      svg.style.zIndex = '2';
    }
    return svg;
  }

  function syncDimensionOverlay(own, still) {
    if (typeof View3D === 'undefined' || !View3D.active()) {
      const old = document.getElementById('dim3dOverlay');
      if (old) old.replaceChildren();
      return;
    }
    const svg = own || ensureOverlay();
    if (!svg || typeof WebCAD === 'undefined' || typeof Ent === 'undefined') return;
    /* While the view moves, the labels stay on screen and move with the drawing: the finished picture of them is shifted, scaled and turned
       as one (one transform a frame), and they are laid out afresh when the view stops. Building every label anew each frame is too slow. */
    if (View3D.interacting && !still && svg._probe && svg.firstChild) {
      const f = svg._probe, now = View3D.probe(f), was = f.same(f) ? f.face : f.flat;
      const ax = was[1][0] - was[0][0], ay = was[1][1] - was[0][1], bx = was[2][0] - was[0][0], by = was[2][1] - was[0][1], det = ax * by - ay * bx;
      const cx = now[1][0] - now[0][0], cy = now[1][1] - now[0][1], dx = now[2][0] - now[0][0], dy = now[2][1] - now[0][1];
      if (Math.abs(det) > 1e-6 && Math.abs(cx * dy - cy * dx) > 1e-6) {
        const m0 = (cx * by - dx * ay) / det, m2 = (dx * ax - cx * bx) / det, m1 = (cy * by - dy * ay) / det, m3 = (dy * ax - cy * bx) / det;
        svg.style.transformOrigin = '0 0';
        svg.style.transform = `matrix(${m0},${m1},${m2},${m3},${now[0][0] - m0 * was[0][0] - m2 * was[0][1]},${now[0][1] - m1 * was[0][0] - m3 * was[0][1]})`;
        svg._moved = true;
      }
      return;
    }
    if (svg._moved) { svg.style.transform = ''; svg._moved = false; }

    /* The text overlay only changes with the drawing or the camera. A mouse move redraws the 3D view many times a second,
       so rebuild it only when its inputs changed. */
    const S3 = View3D.state, W3 = WebCAD._int && WebCAD._int.sceneToken ? WebCAD._int.sceneToken() : '';
    const appS = WebCAD.api && WebCAD.api.S ? WebCAD.api.S : {};
    const anno = (WebCAD.doc && WebCAD.doc.annoScale) || 1;
    const key = !S3 ? '' : [W3, anno, View3D.halo ? 1 : 0, appS.attDisp || 'Normal', S3.persp ? 1 : 0, S3.halfH, S3.dir.join(','), S3.up.join(','), S3.target.join(','), svg.parentElement ? svg.parentElement.clientWidth + 'x' + svg.parentElement.clientHeight : ''].join('|');
    if (S3 && svg._key === key) return;
    svg._key = key; svg._probe = View3D.probe ? View3D.probe() : null;
    svg.replaceChildren();
    const ns = 'http://www.w3.org/2000/svg';
    const visLayer = (lName) => { const l = WebCAD.layerOf ? WebCAD.layerOf(lName) : null; return !l || (l.visible !== false && !l.frozen); };
    const proxies = (WebCAD._int && WebCAD._int.proxyEnts ? WebCAD._int.proxyEnts() : []).filter((e) => e && visLayer(e.layer));
    const visEnts = (WebCAD.api && WebCAD.api.visibleEntities && WebCAD.api.visibleEntities()) || [];
    const entities = proxies.length ? [...proxies, ...visEnts] : visEnts;

    const byId = new Map();      // the label elements of each object, so a hover or selection can mark them
    const halo = View3D.halo;      // over shaded solids the labels get a dark outline, or white text on a light face cannot be read
    const put = (id, el) => {
      if (halo && el.tagName === 'text') { el.style.paintOrder = 'stroke'; el.style.stroke = '#212830'; el.style.strokeWidth = Math.max(0.8, Math.min(5, parseFloat(el.getAttribute('font-size')) * 0.22)) + 'px'; el.style.strokeLinejoin = 'round'; }
      else if (halo && el.tagName === 'path') { const u = el.cloneNode(false); u.setAttribute('stroke', '#212830'); u.setAttribute('stroke-width', (parseFloat(el.getAttribute('stroke-width')) + Math.min(3.5, (el.__h || 14) * 0.22)).toFixed(2)); svg.appendChild(u); }
      if (id != null) { let a = byId.get(id); if (!a) byId.set(id, a = []); a.push(el); } svg.appendChild(el); };
    const emitTextEnt = (e, pl, depth, topId) => {      // pl: the plane it lies on in space, or null
      if (!e || depth > 8) return;
      const toW = (q) => (pl ? Ent.planeTo3D(pl, q) : { x: q.x, y: q.y, z: q.z || 0 });
      const pic = e.type === 'dim' && e._pic ? Ent.dimPicture(e) : null;
      const src = pic || (e.type === 'insert' ? e : null);
      if (src) {
        let kids = [];
        try { kids = Ent.children(src) || []; } catch (_) { return; }
        for (const k of kids) {
          if (!k || !visLayer(k.layer)) continue;
          emitTextEnt(k, k.plane || k.z ? Ent.planeIn(pl, k) : pl, depth + 1, topId);
        }
        return;
      }
      if (!TEXT_TYPES.has(e.type)) return;
      let prims = [];
      try { prims = Ent.prims(e) || []; } catch (_) { return; }
      const col = (WebCAD.colorOf && WebCAD.colorOf(e)) || '#f4f7fb';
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
        if (pRight && pUp && Math.abs((pRight.x - p.x) * (pUp.y - p.y) - (pRight.y - p.y) * (pUp.x - p.x)) < 0.02 * Math.max(pxH, Math.hypot(pRight.x - p.x, pRight.y - p.y)) ** 2) continue;      // seen from its edge: nothing to read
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
            path.setAttribute('d', d.trim()); path.__h = pxH;
            path.setAttribute('fill', 'none');
            path.setAttribute('stroke', pr.color || col);
            path.setAttribute('stroke-width', Math.max(0.6, pxH * (pr.bold ? 0.095 : lay.strokeRatio)).toFixed(2));
            path.setAttribute('stroke-linecap', 'round');
              put(topId, path);
          }
          continue;
        }

        const wf = pr.wf && pr.wf > 0 ? pr.wf : 1;
        const text = document.createElementNS(ns, 'text');
        text.setAttribute('x', '0');
        text.setAttribute('y', '0');
        text.setAttribute('fill', pr.color || col);
        text.setAttribute('font-family', (Ent.fontCss && Ent.fontCss(pr.font)) || 'Arial, sans-serif');
        text.setAttribute('font-size', pxH.toFixed(2) + 'px');
        if (pr.bold) text.setAttribute('font-weight', 'bold');
        if (pr.italic) text.setAttribute('font-style', 'italic');
        text.setAttribute('text-anchor', pr.align === 'center' ? 'middle' : pr.align === 'right' ? 'end' : 'start');
        text.setAttribute('dominant-baseline', 'alphabetic');
        const parts = [`translate(${p.x.toFixed(2)} ${p.y.toFixed(2)})`];
        if (Math.abs(angDeg) > 0.2) parts.push(`rotate(${angDeg.toFixed(2)})`);
        if (Math.abs(wf - 1) > 0.01) parts.push(`scale(${wf.toFixed(3)} 1)`);
        text.setAttribute('transform', parts.join(' '));
        text.textContent = String(pr.s);
        put(topId, text);
      }
    };

    // what is drawn: block references and unedited imported dimensions are opened into their parts, each with its own colour (as in 2D)
    const parts = [];
    for (const e0 of entities) {
      if (!TEXT_TYPES.has(e0.type) && e0.type !== 'insert') continue;
      let lv; try { lv = Ent.leaves ? Ent.leaves(e0) : [e0]; } catch (_) { lv = [e0]; }
      for (const k of lv) if (TEXT_TYPES.has(k.type) || k.type === 'insert') parts.push([k, e0.id]);
    }
    for (const [e, topId] of parts) {
      const isIns = e.type === 'insert';
      if (!TEXT_TYPES.has(e.type) && !isIns) continue;
      const lvl = isIns && (e.z || (e.arr && (e.arr.levels | 0) > 1)) && Ent.arrLevelPlanes ? Ent.arrLevelPlanes(e) : null;
      const planes = lvl && lvl.length ? lvl : [e.plane || null];
      for (const pl of planes) {
        emitTextEnt(e, pl, 0, topId);
      }
    }
    layers.set(svg, { labels: byId, marked: new Map() }); mark(lastSel, lastHover);
  }

  /* Hover and selection marks on the labels: a hovered text is thickened in its own colour, a selected one turns blue. */
  const layers = new Map();      // label layer -> { labels: object -> its elements, marked }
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
    for (const l of layers.values()) markIn(l.labels, l.marked, selection, hoverId);
  }
  function markIn(labels, marked, selection, hoverId) {
    const want = new Map();
    if (selection) for (const id of selection) if (labels.has(id)) want.set(id, 'sel');
    if (hoverId && !want.has(hoverId) && labels.has(hoverId)) want.set(hoverId, 'hov');
    for (const [id, how] of marked) if (want.get(id) !== how) { if (!want.has(id)) for (const el of labels.get(id) || []) setMark(el, null); marked.delete(id); }
    for (const [id, how] of want) if (marked.get(id) !== how) { for (const el of labels.get(id)) setMark(el, how); marked.set(id, how); }
  }
  window.Dim3DOverlay = { sync, mark };
})();
