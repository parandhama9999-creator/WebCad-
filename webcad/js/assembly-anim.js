// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* ANIMATE / EXPLODEVIEW: Level 1 + simple Level 2 assembly animation in the 3D view.
 *   - Exploded view: radial from assembly centroid, or ordered along X / Y / Z
 *   - 360° turntable camera orbit, reverse, loop, speed control, smooth easing
 *   - Keyframes per solid (dx, dy, dz, spin axis & angle, opacity, visibility)
 *   - Offline .webm video export via built-in canvas.captureStream() + MediaRecorder (zero DLLs / FFmpeg)
 *   - PNG frame snapshot export
 *   - Pure math helpers exported for Node unit tests (webcad/tests/assembly-anim.test.js) */
'use strict';
const AssemblyAnim = (() => {
  const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
  const lerp = (a, b, t) => a + (b - a) * t;

  /* ================= pure animation math (tested in Node) ================= */
  function ease(t, mode = 'inout') {
    const x = clamp(t, 0, 1);
    if (mode === 'in') return x * x;
    if (mode === 'out') return 1 - (1 - x) * (1 - x);
    if (mode === 'inout') return x * x * (3 - 2 * x);
    return x;
  }

  /* Quaternion from axis ('x'|'y'|'z') and angle in radians */
  function axisQuat(axis, rad) {
    const h = rad * 0.5, s = Math.sin(h), c = Math.cos(h);
    if (axis === 'x') return [s, 0, 0, c];
    if (axis === 'y') return [0, s, 0, c];
    return [0, 0, s, c];
  }

  /* Rotate a 3D vector [x,y,z] by quaternion [qx,qy,qz,qw] */
  function rotVec(v, q) {
    const [vx, vy, vz] = v, [qx, qy, qz, qw] = q;
    const tx = 2 * (qy * vz - qz * vy);
    const ty = 2 * (qz * vx - qx * vz);
    const tz = 2 * (qx * vy - qy * vx);
    return [
      vx + qw * tx + (qy * tz - qz * ty),
      vy + qw * ty + (qz * tx - qx * tz),
      vz + qw * tz + (qx * ty - qy * tx),
    ];
  }

  /* Position compensation so rotating a solid group rotates it around its own center instead of (0,0,0) */
  function spinOffset(center, axis, angleRad) {
    const q = axisQuat(axis, angleRad);
    const rc = rotVec(center, q);
    return {
      offset: [center[0] - rc[0], center[1] - rc[1], center[2] - rc[2]],
      quat: q,
    };
  }

  /* Compute per-solid explode displacement vectors [dx, dy, dz] at full explode (factor = 1 => 100%) */
  function computeExplodeOffsets(solids, mode = 'radial', factor = 1) {
    const out = {};
    if (!solids || !solids.length || factor === 0) return out;
    if (solids.length === 1) { out[String(solids[0].id)] = [0, 0, 0]; return out; }

    let cx = 0, cy = 0, cz = 0;
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const s of solids) {
      const [x, y, z] = s.center || [0, 0, 0];
      const [sx, sy, sz] = s.size || [1, 1, 1];
      cx += x; cy += y; cz += z;
      minX = Math.min(minX, x - sx / 2); maxX = Math.max(maxX, x + sx / 2);
      minY = Math.min(minY, y - sy / 2); maxY = Math.max(maxY, y + sy / 2);
      minZ = Math.min(minZ, z - sz / 2); maxZ = Math.max(maxZ, z + sz / 2);
    }
    cx /= solids.length; cy /= solids.length; cz /= solids.length;
    const span = Math.max(1, maxX - minX, maxY - minY, maxZ - minZ);

    if (mode === 'x' || mode === 'y' || mode === 'z') {
      const ax = mode === 'x' ? 0 : mode === 'y' ? 1 : 2;
      const sorted = [...solids].sort((a, b) => (a.center[ax] || 0) - (b.center[ax] || 0));
      const mid = (sorted.length - 1) / 2;
      const step = Math.max(span * 0.45, 1) * factor;
      sorted.forEach((s, i) => {
        const d = [0, 0, 0];
        d[ax] = (i - mid) * step;
        out[String(s.id)] = d;
      });
      return out;
    }

    /* radial mode: push each solid away from assembly centroid */
    const scale = span * 0.85 * factor;
    for (let i = 0; i < solids.length; i++) {
      const s = solids[i];
      let vx = (s.center[0] || 0) - cx;
      let vy = (s.center[1] || 0) - cy;
      let vz = (s.center[2] || 0) - cz;
      const len = Math.hypot(vx, vy, vz);
      if (len < 1e-6) {
        /* coincident centers: spread smoothly along Z then X */
        const ang = (i / solids.length) * 2 * Math.PI;
        vx = Math.cos(ang); vy = Math.sin(ang); vz = 0.35;
      } else {
        vx /= len; vy /= len; vz /= len;
      }
      out[String(s.id)] = [vx * scale, vy * scale, vz * scale];
    }
    return out;
  }

  /* Interpolate keyframe list at normalized time t in [0, 1] */
  function interpolatePartTrack(kfs, t) {
    if (!kfs || !kfs.length) return { dx: 0, dy: 0, dz: 0, rotAxis: 'z', rotDeg: 0, opacity: 1, visible: true };
    const sorted = [...kfs].sort((a, b) => a.t - b.t);
    if (t <= sorted[0].t) return { ...sorted[0] };
    const last = sorted[sorted.length - 1];
    if (t >= last.t) return { ...last };
    let a = sorted[0], b = last;
    for (let i = 0; i < sorted.length - 1; i++) {
      if (t >= sorted[i].t && t <= sorted[i + 1].t) { a = sorted[i]; b = sorted[i + 1]; break; }
    }
    const span = Math.max(1e-6, b.t - a.t);
    const u = ease((t - a.t) / span, b.ease || 'inout');
    return {
      dx: lerp(a.dx || 0, b.dx || 0, u),
      dy: lerp(a.dy || 0, b.dy || 0, u),
      dz: lerp(a.dz || 0, b.dz || 0, u),
      rotAxis: b.rotAxis || a.rotAxis || 'z',
      rotDeg: lerp(a.rotDeg || 0, b.rotDeg || 0, u),
      opacity: lerp(typeof a.opacity === 'number' ? a.opacity : 1, typeof b.opacity === 'number' ? b.opacity : 1, u),
      visible: u < 0.999 ? (a.visible !== false) : (b.visible !== false),
    };
  }

  /* Build full per-solid pose array at normalized timeline tNorm in [0, 1] */
  function buildFramePose(solids, state, tNorm) {
    const rawT = clamp(tNorm, 0, 1);
    const t = state.reverse ? 1 - rawT : rawT;
    const eT = ease(t, state.easing || 'inout');
    const explodeOffsets = computeExplodeOffsets(solids, state.explodeMode || 'radial', (state.explodePct || 0) / 100);
    const kfByPart = {};
    for (const kf of state.keyframes || []) {
      const k = String(kf.partId);
      if (!kfByPart[k]) kfByPart[k] = [];
      kfByPart[k].push(kf);
    }
    return solids.map((s) => {
      const id = String(s.id);
      const ex = explodeOffsets[id] || [0, 0, 0];
      const pt = kfByPart[id] ? interpolatePartTrack(kfByPart[id], t) : { dx: 0, dy: 0, dz: 0, rotAxis: 'z', rotDeg: 0, opacity: 1, visible: true };
      const rad = (pt.rotDeg || 0) * Math.PI / 180;
      const sp = Math.abs(rad) > 1e-6 ? spinOffset(s.center || [0, 0, 0], pt.rotAxis || 'z', rad) : { offset: [0, 0, 0], quat: [0, 0, 0, 1] };
      return {
        id: s.id,
        px: ex[0] * eT + (pt.dx || 0) + sp.offset[0],
        py: ex[1] * eT + (pt.dy || 0) + sp.offset[1],
        pz: ex[2] * eT + (pt.dz || 0) + sp.offset[2],
        quat: sp.quat,
        opacity: pt.opacity,
        visible: pt.visible,
      };
    });
  }

  function sanitizeTrack(raw) {
    const d = raw && typeof raw === 'object' ? raw : {};
    const num = (v, def, lo, hi) => (typeof v === 'number' && Number.isFinite(v) ? clamp(v, lo, hi) : def);
    const mode = ['radial', 'x', 'y', 'z'].includes(d.explodeMode) ? d.explodeMode : 'radial';
    const easing = ['inout', 'linear', 'in', 'out'].includes(d.easing) ? d.easing : 'inout';
    const kfs = Array.isArray(d.keyframes) ? d.keyframes.slice(0, 200).filter((k) => k && k.partId != null).map((k) => ({
      partId: k.partId,
      t: num(k.t, 0, 0, 1),
      dx: num(k.dx, 0, -1e5, 1e5),
      dy: num(k.dy, 0, -1e5, 1e5),
      dz: num(k.dz, 0, -1e5, 1e5),
      rotAxis: ['x', 'y', 'z'].includes(k.rotAxis) ? k.rotAxis : 'z',
      rotDeg: num(k.rotDeg, 0, -36000, 36000),
      opacity: num(k.opacity, 1, 0, 1),
      visible: k.visible !== false,
    })) : [];
    return {
      explodeMode: mode,
      explodePct: num(d.explodePct, 100, 0, 300),
      duration: num(d.duration, 6, 1, 60),
      easing,
      turntable: !!d.turntable,
      reverse: !!d.reverse,
      loop: d.loop !== false,
      speed: num(d.speed, 1, 0.25, 4),
      keyframes: kfs,
    };
  }

  /* ================= runtime UI panel ================= */
  let panel = null, rafId = 0, playing = false, tCur = 0, lastTs = 0, baseSnap = null, recording = false;
  let state = sanitizeTrack({});

  const W = () => window.WebCAD;
  const V = () => window.View3D;
  const el = (tag, attrs = {}, text = '') => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === 'class') n.className = v;
      else if (k === 'style') n.style.cssText = v;
      else n.setAttribute(k, v);
    }
    if (text) n.textContent = text;
    return n;
  };

  function ensure3D() {
    if (!V()) return false;
    if (!V().active()) {
      V().setStyle('Shaded with edges');
      V().setView('SW Isometric', { instant: true });
    }
    return true;
  }

  function applyCurrent() {
    if (!V()) return;
    const solids = V().solidInfos();
    const poses = buildFramePose(solids, state, tCur);
    V().applyAnimPose(poses);
    if (state.turntable && baseSnap) {
      const ang = (state.reverse ? -1 : 1) * tCur * 2 * Math.PI;
      const [dx, dy, dz] = baseSnap.dir;
      const c = Math.cos(ang), s = Math.sin(ang);
      V().restore({ ...baseSnap, dir: [dx * c - dy * s, dx * s + dy * c, dz] });
    }
    if (panel) {
      const sc = panel.querySelector('#animScrub');
      const lbl = panel.querySelector('#animTime');
      if (sc) sc.value = String(Math.round(tCur * 1000));
      if (lbl) lbl.textContent = `${(tCur * state.duration).toFixed(1)}s / ${state.duration.toFixed(1)}s (${Math.round(tCur * 100)}%)`;
    }
  }

  function stopPlay() {
    playing = false;
    if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
    const b = panel && panel.querySelector('#animPlay');
    if (b) b.textContent = 'Play';
  }

  function tick(ts) {
    if (!playing) return;
    const dt = lastTs ? Math.min(0.1, (ts - lastTs) / 1000) : 0;
    lastTs = ts;
    tCur += (dt * state.speed) / Math.max(0.5, state.duration);
    if (tCur >= 1) {
      if (state.loop && !recording) tCur = tCur % 1;
      else { tCur = 1; applyCurrent(); stopPlay(); return; }
    }
    applyCurrent();
    rafId = requestAnimationFrame(tick);
  }

  function startPlay() {
    if (!ensure3D()) return;
    const solids = V().solidInfos();
    if (!solids.length) { W() && W().log('No 3D solids found to animate.', 'err'); return; }
    if (!baseSnap) baseSnap = V().snapshot();
    if (tCur >= 0.999) tCur = 0;
    playing = true;
    lastTs = 0;
    const b = panel && panel.querySelector('#animPlay');
    if (b) b.textContent = 'Pause';
    rafId = requestAnimationFrame(tick);
  }

  function resetAll() {
    stopPlay();
    tCur = 0;
    if (V()) {
      V().resetAnimPose();
      if (baseSnap) V().restore(baseSnap);
    }
    baseSnap = null;
    if (panel) {
      const sc = panel.querySelector('#animScrub');
      const lbl = panel.querySelector('#animTime');
      if (sc) sc.value = '0';
      if (lbl) lbl.textContent = `0.0s / ${state.duration.toFixed(1)}s (0%)`;
    }
  }

  function exportPNG() {
    if (!V() || !V().animCanvas()) return;
    V().renderFrame();
    const a = document.createElement('a');
    a.href = V().animCanvas().toDataURL('image/png');
    a.download = `cadora-frame-${Math.round(tCur * 100)}.png`;
    a.click();
    W() && W().log(`Saved animation frame PNG (${Math.round(tCur * 100)}%).`);
  }

  function exportWebM() {
    if (!ensure3D() || recording) return;
    const cv = V().animCanvas();
    if (!cv || typeof cv.captureStream !== 'function' || typeof MediaRecorder === 'undefined') {
      W() && W().log('WebM video recording is not supported in this WebView. Use Frame PNG export instead.', 'err');
      return;
    }
    const solids = V().solidInfos();
    if (!solids.length) { W() && W().log('No 3D solids found to record.', 'err'); return; }
    const mime = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].find((m) => MediaRecorder.isTypeSupported(m)) || '';
    if (!mime) { W() && W().log('No supported WebM codec found. Use Frame PNG export instead.', 'err'); return; }

    stopPlay();
    baseSnap = V().snapshot();
    tCur = 0;
    recording = true;
    const btn = panel && panel.querySelector('#animWebm');
    if (btn) { btn.disabled = true; btn.textContent = 'Recording…'; }
    const chunks = [];
    const stream = cv.captureStream(30);
    const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 4000000 });
    rec.ondataavailable = (ev) => { if (ev.data && ev.data.size) chunks.push(ev.data); };
    rec.onstop = () => {
      recording = false;
      stream.getTracks().forEach((tr) => tr.stop());
      if (btn) { btn.disabled = false; btn.textContent = 'Export WebM'; }
      if (chunks.length) {
        const blob = new Blob(chunks, { type: mime });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url; a.download = 'cadora-assembly.webm'; a.click();
        setTimeout(() => URL.revokeObjectURL(url), 5000);
        W() && W().log(`Exported cadora-assembly.webm (${(blob.size / 1024 / 1024).toFixed(2)} MB).`);
      }
      resetAll();
    };

    rec.start();
    const t0 = performance.now();
    const durMs = Math.max(1000, (state.duration / Math.max(0.25, state.speed)) * 1000);
    const stepRec = () => {
      const p = clamp((performance.now() - t0) / durMs, 0, 1);
      tCur = p;
      applyCurrent();
      if (p < 1) requestAnimationFrame(stepRec);
      else setTimeout(() => { try { rec.stop(); } catch (e) { /* already stopped */ } }, 120);
    };
    requestAnimationFrame(stepRec);
  }

  function renderKfList() {
    const box = panel && panel.querySelector('#animKfList');
    if (!box) return;
    box.innerHTML = '';
    const sorted = [...state.keyframes].sort((a, b) => a.t - b.t || String(a.partId).localeCompare(String(b.partId)));
    if (!sorted.length) { box.appendChild(el('div', { class: 'anim-empty' }, 'No keyframes yet (Explode & Turntable still work).')); return; }
    for (const kf of sorted) {
      const row = el('div', { class: 'anim-kf' });
      const info = el('button', { type: 'button', class: 'anim-kf-go' }, `${(kf.t * state.duration).toFixed(1)}s · #${kf.partId} Δ(${kf.dx},${kf.dy},${kf.dz}) ${kf.rotAxis.toUpperCase()}:${kf.rotDeg}° α${Math.round(kf.opacity * 100)}%`);
      info.onclick = () => { tCur = kf.t; if (!baseSnap) baseSnap = V().snapshot(); applyCurrent(); };
      const del = el('button', { type: 'button', class: 'anim-kf-del', title: 'Delete keyframe' }, '×');
      del.onclick = () => {
        const idx = state.keyframes.indexOf(kf);
        if (idx >= 0) state.keyframes.splice(idx, 1);
        renderKfList(); applyCurrent();
      };
      row.append(info, del);
      box.appendChild(row);
    }
  }

  function openPanel(opts = {}) {
    if (!ensure3D()) { W() && W().log('3D view is not available.', 'err'); return; }
    const doc = W() && W().doc;
    if (doc && doc.animation && !panel) state = sanitizeTrack(doc.animation);
    if (opts.explode) { state.explodePct = Math.max(state.explodePct || 100, 100); }
    const solids = V().solidInfos();
    if (!solids.length) { W() && W().log('Draw or open 3D solids first to animate an assembly.', 'hint'); }
    if (panel) { panel.hidden = false; refreshParts(); renderKfList(); return; }

    panel = el('div', { id: 'animPanel', class: 'anim-panel', role: 'dialog', 'aria-label': 'Assembly Animation' });
    panel.innerHTML = `
      <div class="anim-hd"><span>Assembly Animation</span><button type="button" id="animClose" title="Close &amp; Reset">×</button></div>
      <div class="anim-body">
        <div class="anim-row"><label>Explode</label><input type="range" id="animExp" min="0" max="250" step="5" value="${state.explodePct}"><span id="animExpVal">${state.explodePct}%</span></div>
        <div class="anim-row">
          <label>Direction</label>
          <select id="animMode"><option value="radial">Radial</option><option value="z">Z (Vertical)</option><option value="x">X Axis</option><option value="y">Y Axis</option></select>
          <label>Ease</label>
          <select id="animEase"><option value="inout">Smooth</option><option value="linear">Linear</option><option value="in">Ease In</option><option value="out">Ease Out</option></select>
        </div>
        <div class="anim-row">
          <label>Duration (s)</label><input type="number" id="animDur" min="1" max="60" step="0.5" value="${state.duration}" style="width:58px">
          <label>Speed</label><select id="animSpd"><option value="0.5">0.5×</option><option value="1">1×</option><option value="2">2×</option></select>
        </div>
        <div class="anim-checks">
          <label><input type="checkbox" id="animTurn"> 360° Turntable</label>
          <label><input type="checkbox" id="animRev"> Reverse</label>
          <label><input type="checkbox" id="animLoop"> Loop</label>
        </div>
        <div class="anim-tl">
          <input type="range" id="animScrub" min="0" max="1000" value="0">
          <div id="animTime" class="anim-time">0.0s / ${state.duration.toFixed(1)}s (0%)</div>
        </div>
        <div class="anim-btns">
          <button type="button" id="animPlay" class="anim-pri">Play</button>
          <button type="button" id="animReset">Reset</button>
          <button type="button" id="animSave">Save</button>
          <button type="button" id="animPng">Frame PNG</button>
          <button type="button" id="animWebm">Export WebM</button>
        </div>
        <details class="anim-kf-box"><summary>Part Keyframes (Step-by-step)</summary>
          <div class="anim-row"><label>Part</label><select id="animPart" style="flex:1"></select></div>
          <div class="anim-row">
            <label>DX</label><input type="number" id="animDx" value="0" style="width:48px">
            <label>DY</label><input type="number" id="animDy" value="0" style="width:48px">
            <label>DZ</label><input type="number" id="animDz" value="0" style="width:48px">
          </div>
          <div class="anim-row">
            <label>Axis</label><select id="animAx"><option value="z">Z</option><option value="x">X</option><option value="y">Y</option></select>
            <label>Spin°</label><input type="number" id="animDeg" value="0" style="width:52px">
            <label>α%</label><input type="number" id="animOp" min="0" max="100" value="100" style="width:48px">
          </div>
          <button type="button" id="animAddKf" style="width:100%;margin:4px 0">+ Add Keyframe at current time</button>
          <div id="animKfList" class="anim-kf-list"></div>
        </details>
      </div>`;
    document.body.appendChild(panel);
    if (window.makeDialogDraggable) window.makeDialogDraggable(panel, panel.querySelector('.anim-hd'));

    const q = (s) => panel.querySelector(s);
    q('#animMode').value = state.explodeMode;
    q('#animEase').value = state.easing;
    q('#animSpd').value = String(state.speed);
    q('#animTurn').checked = state.turntable;
    q('#animRev').checked = state.reverse;
    q('#animLoop').checked = state.loop;
    refreshParts();
    renderKfList();

    q('#animClose').onclick = () => { resetAll(); panel.hidden = true; };
    q('#animExp').oninput = (ev) => { state.explodePct = +ev.target.value; q('#animExpVal').textContent = state.explodePct + '%'; if (!baseSnap) baseSnap = V().snapshot(); applyCurrent(); };
    q('#animMode').onchange = (ev) => { state.explodeMode = ev.target.value; if (!baseSnap) baseSnap = V().snapshot(); applyCurrent(); };
    q('#animEase').onchange = (ev) => { state.easing = ev.target.value; applyCurrent(); };
    q('#animDur').onchange = (ev) => { state.duration = clamp(+ev.target.value || 6, 1, 60); ev.target.value = state.duration; applyCurrent(); };
    q('#animSpd').onchange = (ev) => { state.speed = +ev.target.value || 1; };
    q('#animTurn').onchange = (ev) => { state.turntable = ev.target.checked; if (!baseSnap) baseSnap = V().snapshot(); applyCurrent(); };
    q('#animRev').onchange = (ev) => { state.reverse = ev.target.checked; applyCurrent(); };
    q('#animLoop').onchange = (ev) => { state.loop = ev.target.checked; };
    q('#animScrub').oninput = (ev) => { stopPlay(); tCur = (+ev.target.value) / 1000; if (!baseSnap) baseSnap = V().snapshot(); applyCurrent(); };
    q('#animPlay').onclick = () => { if (playing) stopPlay(); else startPlay(); };
    q('#animReset').onclick = resetAll;
    q('#animPng').onclick = exportPNG;
    q('#animWebm').onclick = exportWebM;
    q('#animSave').onclick = () => {
      if (W() && W().doc) { W().doc.animation = sanitizeTrack(state); W().markDirty && W().markDirty(); W().log('Animation track saved to drawing.'); }
    };
    q('#animAddKf').onclick = () => {
      const partId = q('#animPart').value;
      if (!partId) { W() && W().log('No solid selected.', 'err'); return; }
      state.keyframes.push({
        partId,
        t: +tCur.toFixed(3),
        dx: +q('#animDx').value || 0,
        dy: +q('#animDy').value || 0,
        dz: +q('#animDz').value || 0,
        rotAxis: q('#animAx').value,
        rotDeg: +q('#animDeg').value || 0,
        opacity: clamp((+q('#animOp').value || 100) / 100, 0, 1),
        visible: true,
      });
      renderKfList();
      if (!baseSnap) baseSnap = V().snapshot();
      applyCurrent();
    };
  }

  function refreshParts() {
    const sel = panel && panel.querySelector('#animPart');
    if (!sel || !V()) return;
    const solids = V().solidInfos();
    sel.innerHTML = '';
    for (const s of solids) sel.appendChild(el('option', { value: String(s.id) }, s.name));
  }

  function* ANIMATE(api) {
    openPanel({});
    api.log('Assembly Animation opened. Use Explode %, 360° Turntable, Keyframes and Export WebM. Close the panel to restore solids.');
  }
  function* EXPLODEVIEW(api) {
    openPanel({ explode: true });
    tCur = 1;
    baseSnap = V() && V().snapshot();
    applyCurrent();
    api.log('Exploded View ready. Drag the Explode % or Timeline slider, or click Play / Export WebM.');
  }
  if (typeof Commands !== 'undefined') {
    Commands.defs.ANIMATE = [ANIMATE, 'Opens the Assembly Animation panel (exploded view, 360° turntable, keyframes, WebM video export)'];
    Commands.defs.EXPLODEVIEW = [EXPLODEVIEW, 'Opens an interactive 3D exploded view with animation and video export'];
    Object.assign(Commands.aliases, { ASSEMBLYANIM: 'ANIMATE', ANIM: 'ANIMATE', MOTION: 'ANIMATE', EXPLODE3D: 'EXPLODEVIEW' });
  }
  return { openPanel, resetAll, ease, axisQuat, rotVec, spinOffset, computeExplodeOffsets, interpolatePartTrack, buildFramePose, sanitizeTrack };
})();
if (typeof module !== 'undefined') module.exports = AssemblyAnim;
if (typeof window !== 'undefined') window.AssemblyAnim = AssemblyAnim;
