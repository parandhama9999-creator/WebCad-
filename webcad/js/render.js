/* Cadora — rendering: MATERIALS (assign physical materials to solids), LIGHT (point, spot, distant),
 * RENDERENVIRONMENT (background, ground shadows, exposure), RENDER (image of the current 3D view with soft
 * shadows, image-based lighting and anti-aliasing, saved as PNG) and CAMERA (named 3D views). */
'use strict';

(() => {
  const W = () => window.WebCAD;
  const req = (type, prompt, o = {}) => ({ type, prompt, ...o });
  const opt = (r) => (r && r.option) || null;
  const isPt = (r) => r && typeof r.x === 'number';
  const f = (v) => Ent.fmt(v);

  /* ---------------- materials ---------------- */
  const PRESETS = {
    Steel: { color: '#b8bec6', metalness: 1, roughness: 0.38 },
    Stainless: { color: '#cfd4d9', metalness: 1, roughness: 0.22 },
    Aluminium: { color: '#d9dcdf', metalness: 1, roughness: 0.3 },
    Brass: { color: '#c9a646', metalness: 1, roughness: 0.28 },
    Copper: { color: '#c7794a', metalness: 1, roughness: 0.3 },
    Chrome: { color: '#eef1f4', metalness: 1, roughness: 0.06 },
    CastIron: { color: '#5c6065', metalness: 0.85, roughness: 0.7 },
    Titanium: { color: '#a9a49b', metalness: 1, roughness: 0.4 },
    Plastic: { color: '#2f6fd0', metalness: 0, roughness: 0.42 },
    Rubber: { color: '#242424', metalness: 0, roughness: 0.92 },
    Glass: { color: '#d8ecf2', metalness: 0, roughness: 0.04, opacity: 0.28 },
    Painted: { color: '#c0392b', metalness: 0.2, roughness: 0.5, clearcoat: 0.6 },
    Ceramic: { color: '#f2efe8', metalness: 0, roughness: 0.25, clearcoat: 0.8 },
  };
  const docMats = () => { const d = W().doc; return { ...PRESETS, ...(d.materials || {}) }; };
  const matOf = (e) => (e.material && docMats()[e.material]) || null;
  const pickSolids = function* (api, prompt) {
    const ids = yield* Commands.selectObjects(api, prompt); if (!ids) return [];
    const es = ids.map((id) => api.get(id)).filter((e) => e && e.type === 'solid');
    if (!es.length) api.log('Select 3D solids, surfaces or meshes.');
    return es;
  };
  function* MATERIALS(api) {
    const names = Object.keys(docMats());
    const k = yield req('keyword', 'Enter an option [Assign/Remove/New/List] <Assign>', { options: ['Assign', 'Remove', 'New', 'List'], default: { option: 'Assign' } });
    const o = opt(k) || 'Assign';
    if (o === 'List') { api.log(names.map((n) => { const m = docMats()[n]; return `${n} (${m.color}${m.metalness ? ', metal' : ''}${m.opacity < 1 ? ', transparent' : ''})`; }).join(', ')); return; }
    if (o === 'New') {
      const n = String((yield req('string', 'Material name')) || '').trim(); if (!n) return;
      const base = yield req('keyword', `Based on [${names.join('/')}] <Plastic>`, { options: names, default: { option: 'Plastic' } });
      const c = String((yield req('string', 'Colour: ACI number or #rrggbb <keep>', { default: '' })) || '').trim();
      const m = { ...docMats()[opt(base) || 'Plastic'] };
      if (/^\d+$/.test(c) && ACI[+c]) m.color = ACI[+c]; else if (/^#?[0-9a-f]{6}$/i.test(c)) m.color = '#' + c.replace('#', '');
      const d = W().doc; d.materials = { ...(d.materials || {}), [n]: m }; api.markDirty();
      api.log(`Material "${n}" created.`); return;
    }
    const es = yield* pickSolids(api, o === 'Remove' ? 'Select objects to remove materials from' : 'Select objects to assign a material');
    if (!es.length) return;
    if (o === 'Remove') { for (const e of es) { const t = { ...e }; delete t.material; api.replace(e.id, t); } api.log(`Material removed from ${es.length} object(s).`); return; }
    const m = yield req('keyword', `Material [${names.join('/')}] <Steel>`, { options: names, default: { option: 'Steel' } });
    const name = opt(m) || 'Steel';
    for (const e of es) api.replace(e.id, { ...e, material: name });
    api.log(`${name} assigned to ${es.length} object(s). RENDER shows it.`);
  }

  /* ---------------- lights ---------------- */
  const lights = () => (W().doc.lights = W().doc.lights || []);
  const P3 = (p) => [p.x, p.y, p.z || 0];
  function* LIGHT(api, preset) {
    const k = preset ? { option: preset } : yield req('keyword', `Enter light type [Point/Spot/Distant/List/Delete/Default] <Point>${lights().length ? ` (${lights().length} light(s))` : ''}`, { options: ['Point', 'Spot', 'Distant', 'List', 'Delete', 'Default'], default: { option: 'Point' } });
    const o = opt(k) || 'Point';
    if (o === 'List') { api.log(lights().length ? lights().map((l, i) => `${i + 1}: ${l.type} ${l.name || ''} intensity ${f(l.intensity)}`).join('; ') : 'No lights: RENDER uses the default lighting.'); return; }
    if (o === 'Default') { W().doc.lights = []; api.markDirty(); api.log('User lights removed; RENDER uses the default lighting.'); return; }
    if (o === 'Delete') { const n = yield req('number', `Light number to delete (1-${lights().length})`); if (typeof n === 'number' && lights()[n - 1]) { lights().splice(n - 1, 1); api.markDirty(); api.log('Light deleted.'); } return; }
    const l = { type: o.toLowerCase(), intensity: 1, color: '#ffffff', name: `${o}${lights().length + 1}` };
    if (o === 'Distant') {
      const a = yield req('point', 'Specify light direction FROM (x,y,z)'); if (!isPt(a)) return;
      const b = yield req('point', 'Specify light direction TO <0,0,0>', { base: a, default: { x: 0, y: 0, z: 0 } }); const bb = isPt(b) ? b : { x: 0, y: 0, z: 0 };
      l.dir = [bb.x - a.x, bb.y - a.y, (bb.z || 0) - (a.z || 0)];
    } else {
      const p = yield req('point', 'Specify source location (x,y,z — type a height, e.g. 100,100,150)'); if (!isPt(p)) return;
      l.pos = P3(p);
      if (o === 'Spot') { const t = yield req('point', 'Specify target location <0,0,0>', { base: p, default: { x: 0, y: 0, z: 0 } }); l.target = isPt(t) ? P3(t) : [0, 0, 0]; const ang = yield req('number', 'Specify cone angle <45>', { default: 45 }); l.angle = typeof ang === 'number' ? ang : 45; }
    }
    const it = yield req('number', 'Specify intensity <1>', { default: 1 }); if (typeof it === 'number' && it > 0) l.intensity = it;
    lights().push(l); api.markDirty();
    api.log(`${o} light added. RENDER uses user lights plus soft ambient light.`);
  }

  /* ---------------- environment ---------------- */
  const envOf = () => ({ background: 'gradient', shadows: true, exposure: 0.85, ...(W().doc.renderEnv || {}) });
  function* RENDERENVIRONMENT(api) {
    for (;;) {
      const e = envOf();
      const k = yield req('keyword', `Environment: background ${e.background}, ground shadows ${e.shadows ? 'on' : 'off'}, exposure ${f(e.exposure)}. Change [Background/Shadows/Exposure/eXit] <eXit>`, { options: ['Background', 'Shadows', 'Exposure', 'eXit'], default: { option: 'eXit' } });
      const o = opt(k); if (!o || o === 'eXit') return;
      const d = W().doc;
      if (o === 'Background') { const b = yield req('keyword', 'Background [Gradient/White/Dark/Transparent]', { options: ['Gradient', 'White', 'Dark', 'Transparent'] }); if (opt(b)) d.renderEnv = { ...e, background: opt(b).toLowerCase() }; }
      if (o === 'Shadows') d.renderEnv = { ...e, shadows: !e.shadows };
      if (o === 'Exposure') { const v = yield req('number', `Exposure (0.3-3) <${f(e.exposure)}>`, { default: e.exposure }); if (typeof v === 'number' && v > 0) d.renderEnv = { ...e, exposure: Math.min(3, Math.max(0.3, v)) }; }
      api.markDirty();
    }
  }

  /* ---------------- render ---------------- */
  function creased(m, deg = 32) {   // non-indexed geometry, normals averaged only across soft edges
    const T = THREE, v = m.v, t = m.t, nt = t.length / 3, pos = new Float32Array(nt * 9), nor = new Float32Array(nt * 9);
    const fn = [], inc = new Map(), key = (i) => `${Math.round(v[3 * i] * 1e5)},${Math.round(v[3 * i + 1] * 1e5)},${Math.round(v[3 * i + 2] * 1e5)}`;
    for (let k = 0; k < nt; k++) {
      const a = t[3 * k], b = t[3 * k + 1], c = t[3 * k + 2];
      const ux = v[3 * b] - v[3 * a], uy = v[3 * b + 1] - v[3 * a + 1], uz = v[3 * b + 2] - v[3 * a + 2], wx = v[3 * c] - v[3 * a], wy = v[3 * c + 1] - v[3 * a + 1], wz = v[3 * c + 2] - v[3 * a + 2];
      let nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
      fn.push([nx, ny, nz]);
      for (const i of [a, b, c]) { const kk = key(i); if (!inc.has(kk)) inc.set(kk, []); inc.get(kk).push(k); }
    }
    const cosT = Math.cos(deg * Math.PI / 180);
    for (let k = 0; k < nt; k++) for (let j = 0; j < 3; j++) {
      const i = t[3 * k + j], n0 = fn[k]; let sx = 0, sy = 0, sz = 0;
      for (const o of inc.get(key(i))) { const n = fn[o]; if (n[0] * n0[0] + n[1] * n0[1] + n[2] * n0[2] >= cosT) { sx += n[0]; sy += n[1]; sz += n[2]; } }
      const l = Math.hypot(sx, sy, sz) || 1, q = 9 * k + 3 * j;
      pos[q] = v[3 * i]; pos[q + 1] = v[3 * i + 1]; pos[q + 2] = v[3 * i + 2];
      nor[q] = sx / l; nor[q + 1] = sy / l; nor[q + 2] = sz / l;
    }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(pos, 3)); g.setAttribute('normal', new T.BufferAttribute(nor, 3));
    return g;
  }
  function studioEnv(renderer) {   // soft studio: bright ceiling, warm/cool walls, dark floor
    const T = THREE, sc = new T.Scene();
    const geo = new T.SphereGeometry(50, 32, 16), col = [];
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) { const z = p.getZ(i) / 50, y = p.getY(i) / 50; const top = Math.max(0, z), bot = Math.max(0, -z); col.push(0.55 + 0.45 * top - 0.35 * bot + 0.04 * y, 0.57 + 0.43 * top - 0.35 * bot, 0.6 + 0.4 * top - 0.33 * bot - 0.04 * y); }
    geo.setAttribute('color', new T.Float32BufferAttribute(col, 3));
    sc.add(new T.Mesh(geo, new T.MeshBasicMaterial({ vertexColors: true, side: T.BackSide })));
    for (const [x, y, z, s] of [[30, -20, 35, 14], [-35, 10, 25, 10], [0, 40, 30, 8]]) { const m = new T.Mesh(new T.PlaneGeometry(s, s), new T.MeshBasicMaterial({ color: 0xffffff, side: T.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); sc.add(m); }
    const pm = new T.PMREMGenerator(renderer), rt = pm.fromScene(sc, 0.03);
    pm.dispose();
    return rt.texture;
  }
  function physical(e) {
    const T = THREE, m = matOf(e), col = m ? m.color : (W().colorOf ? W().colorOf(e) : '#c8ccd2');
    const base = new T.Color(col);
    if (!m && base.r > 0.95 && base.g > 0.95 && base.b > 0.95) base.set('#c9ced6');   // white layer colour: render as light grey plastic
    const p = m || { metalness: 0.05, roughness: 0.45 };
    return new T.MeshPhysicalMaterial({ color: base, metalness: p.metalness, roughness: p.roughness, clearcoat: p.clearcoat || 0, clearcoatRoughness: 0.2,
      transparent: p.opacity != null && p.opacity < 1, opacity: p.opacity != null ? p.opacity : 1, side: e.surface || e.isMesh ? T.DoubleSide : T.FrontSide, depthWrite: !(p.opacity < 1) });
  }
  /* render the current 3D view to an image; returns a data URL */
  function renderImage(opts = {}) {
    const T = THREE, w = W(), solids = w.api.allEntities().filter((e) => e.type === 'solid' && w.api.layer(e.layer || '0').visible !== false);
    if (!solids.length) throw new Error('there are no 3D objects to render');
    const cam0 = window.View3D && View3D.camera ? View3D.camera() : null;
    const env = envOf(), quality = opts.quality || 'Medium';
    const width = opts.width || 1280, height = opts.height || 720, ss = quality === 'High' ? 2 : quality === 'Draft' ? 1 : 1.5;
    const canvas = document.createElement('canvas'); canvas.width = Math.round(width * ss); canvas.height = Math.round(height * ss);
    const r = new T.WebGLRenderer({ canvas, antialias: true, alpha: env.background === 'transparent', preserveDrawingBuffer: true });
    r.setSize(canvas.width, canvas.height, false);
    r.outputEncoding = T.sRGBEncoding; r.toneMapping = T.ACESFilmicToneMapping; r.toneMappingExposure = env.exposure;
    r.shadowMap.enabled = !!env.shadows; r.shadowMap.type = T.PCFSoftShadowMap;
    r.physicallyCorrectLights = true;
    const sc = new T.Scene();
    sc.environment = studioEnv(r);
    const box = new T.Box3();
    for (const e of solids) {
      const m = Solid3D.world(e), g = creased(m);
      const mesh = new T.Mesh(g, physical(e)); mesh.castShadow = true; mesh.receiveShadow = true;
      sc.add(mesh); g.computeBoundingBox(); box.union(g.boundingBox);
    }
    const size = box.getSize(new T.Vector3()), ctr = box.getCenter(new T.Vector3()), R = Math.max(size.length() / 2, 1e-3);
    if (env.background === 'gradient' || env.background === 'dark') {
      const c2 = document.createElement('canvas'); c2.width = 4; c2.height = 256; const g2 = c2.getContext('2d'), gr = g2.createLinearGradient(0, 0, 0, 256);
      if (env.background === 'dark') { gr.addColorStop(0, '#2b3440'); gr.addColorStop(1, '#0e1116'); } else { gr.addColorStop(0, '#f3f5f8'); gr.addColorStop(1, '#b9c2cc'); }
      g2.fillStyle = gr; g2.fillRect(0, 0, 4, 256);
      const tex = new T.CanvasTexture(c2); tex.encoding = T.sRGBEncoding; sc.background = tex;
    } else if (env.background === 'white') sc.background = new T.Color(0xffffff);
    // camera: the current 3D view, or a south-east isometric view of the model
    let cam;
    if (cam0) { cam = cam0.clone(); if (cam.isPerspectiveCamera) cam.aspect = width / height; else { const hw = (cam.top - cam.bottom) / 2 * width / height; const cx = (cam.left + cam.right) / 2; cam.left = cx - hw; cam.right = cx + hw; } cam.updateProjectionMatrix(); }
    else { cam = new T.PerspectiveCamera(35, width / height, R / 100, R * 100); cam.up.set(0, 0, 1); cam.position.copy(ctr).add(new T.Vector3(1, -1, 0.8).normalize().multiplyScalar(R * 3.2)); cam.lookAt(ctr); }
    // lights: user lights, or a three-point studio rig; always a soft ambient
    sc.add(new T.HemisphereLight(0xffffff, 0x8a8f96, 0.35));
    const user = (w.doc.lights || []);
    const shadowFit = (l) => { l.castShadow = !!env.shadows; l.shadow.mapSize.set(2048, 2048); l.shadow.bias = -0.0004; l.shadow.normalBias = R * 0.002; if (l.shadow.camera.isOrthographicCamera) { const s = R * 1.6; Object.assign(l.shadow.camera, { left: -s, right: s, top: s, bottom: -s, near: R * 0.05, far: R * 8 }); l.shadow.camera.updateProjectionMatrix(); } };
    if (user.length) {
      for (const L of user) {
        let l;
        if (L.type === 'distant') { l = new T.DirectionalLight(L.color, 2.5 * L.intensity); const d = new T.Vector3(...L.dir).normalize(); l.position.copy(ctr).addScaledVector(d, -R * 4); l.target.position.copy(ctr); sc.add(l.target); }
        else if (L.type === 'spot') { l = new T.SpotLight(L.color, 1, 0, (L.angle || 45) * Math.PI / 360, 0.35, 2); l.power = 4000 * L.intensity * (R / 50) ** 2; l.position.set(...L.pos); l.target.position.set(...L.target); sc.add(l.target); }
        else { l = new T.PointLight(L.color, 1, 0, 2); l.power = 4000 * L.intensity * (R / 50) ** 2; l.position.set(...L.pos); }
        shadowFit(l); sc.add(l);
      }
    } else {
      const key = new T.DirectionalLight(0xfff4e6, 2.6); key.position.copy(ctr).add(new T.Vector3(0.6, -0.9, 1.3).normalize().multiplyScalar(R * 4)); key.target.position.copy(ctr); sc.add(key.target); shadowFit(key); sc.add(key);
      const fill = new T.DirectionalLight(0xe6f0ff, 0.8); fill.position.copy(ctr).add(new T.Vector3(-1, 0.4, 0.5).normalize().multiplyScalar(R * 4)); sc.add(fill);
      const rim = new T.DirectionalLight(0xffffff, 1.1); rim.position.copy(ctr).add(new T.Vector3(-0.3, 1, 0.9).normalize().multiplyScalar(R * 4)); sc.add(rim);
    }
    if (env.shadows) {   // ground that only shows shadows
      const gnd = new T.Mesh(new T.PlaneGeometry(R * 20, R * 20), new T.ShadowMaterial({ opacity: 0.28 }));
      gnd.position.set(ctr.x, ctr.y, box.min.z - R * 0.002); gnd.receiveShadow = true; sc.add(gnd);
    }
    r.render(sc, cam);
    let url;
    if (ss !== 1) {   // supersampled: scale down for smooth edges
      const out = document.createElement('canvas'); out.width = width; out.height = height;
      const g = out.getContext('2d'); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(canvas, 0, 0, width, height);
      url = out.toDataURL('image/png');
    } else url = canvas.toDataURL('image/png');
    sc.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
    r.dispose(); r.forceContextLoss && r.forceContextLoss();
    return { url, width, height, objects: solids.length };
  }
  function showWindow(res, name) {
    const wrap = document.createElement('div');
    wrap.className = 'askbox-wrap render-wrap';
    wrap.innerHTML = `<div class="askbox render-win"><div class="askbox-title">Render — ${res.width} × ${res.height}, ${res.objects} object(s)</div>
      <img alt="Rendered image" style="display:block;max-width:min(88vw,1280px);max-height:72vh;width:auto;height:auto;border:1px solid #3a4350;background:repeating-conic-gradient(#ddd 0 25%,#fff 0 50%) 0 0/16px 16px">
      <div class="askbox-btns"><button class="btn primary" data-save>Save PNG</button><button class="btn" data-close>Close</button></div></div>`;
    wrap.querySelector('img').src = res.url;
    wrap.querySelector('[data-close]').onclick = () => wrap.remove();
    wrap.querySelector('[data-save]').onclick = () => { const a = document.createElement('a'); a.href = res.url; a.download = `${name || 'render'}.png`; document.body.appendChild(a); a.click(); a.remove(); };
    wrap.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') wrap.remove(); });
    document.body.appendChild(wrap);
    return wrap;
  }
  let last = null;
  function* RENDER(api) {
    const k = yield req('keyword', 'Render quality [Draft/Medium/High] <Medium>', { options: ['Draft', 'Medium', 'High'], default: { option: 'Medium' } });
    const s = yield req('keyword', 'Image size [Current view/HD/FullHD/4K] <FullHD>', { options: ['Current view', 'HD', 'FullHD', '4K'], default: { option: 'FullHD' } });
    const size = { HD: [1280, 720], FullHD: [1920, 1080], '4K': [3840, 2160] }[opt(s)] || null;
    let width = 1920, height = 1080;
    if (size) [width, height] = size;
    else { const c = (window.View3D && View3D.active && View3D.active() && document.querySelector('#cv3d')) || document.querySelector('#canvas') || document.querySelector('canvas'); if (c) { width = Math.max(320, c.clientWidth); height = Math.max(240, c.clientHeight); } }
    const t0 = performance.now();
    try { last = renderImage({ quality: opt(k) || 'Medium', width, height }); } catch (e) { api.log(`Render failed: ${(e && e.message) || e}`, 'err'); return; }
    api.log(`Rendered ${last.objects} object(s) at ${width} × ${height} in ${Math.round(performance.now() - t0)} ms.`);
    showWindow(last, (W().fileName || 'render') + '-render');
  }

  /* ---------------- named cameras ---------------- */
  function* CAMERA(api) {
    const d = W().doc; d.cameras = d.cameras || {};
    const names = Object.keys(d.cameras);
    const k = yield req('keyword', `Camera [Save/Restore/List/Delete]${names.length ? ` (${names.join(', ')})` : ''}`, { options: ['Save', 'Restore', 'List', 'Delete'] });
    const o = opt(k); if (!o) return;
    if (o === 'List') { api.log(names.length ? names.join(', ') : 'No cameras saved.'); return; }
    const n = String((yield req('string', 'Camera name', { default: `Camera${names.length + 1}` })) || '').trim(); if (!n) return;
    if (o === 'Save') { if (!window.View3D || !View3D.active()) { api.log('Switch to a 3D view first (VIEWSEISO, or the orientation cube).'); return; } d.cameras = { ...d.cameras, [n]: View3D.state }; api.markDirty(); api.log(`Camera "${n}" saved.`); return; }
    const key = names.find((x) => x.toUpperCase() === n.toUpperCase()); if (!key) { api.log(`Camera "${n}" not found.`); return; }
    if (o === 'Delete') { const c = { ...d.cameras }; delete c[key]; d.cameras = c; api.markDirty(); api.log(`Camera "${key}" deleted.`); return; }
    const st = d.cameras[key];
    if (st.style && View3D.setStyle) View3D.setStyle(st.style);
    if (st.quality && View3D.setQuality) View3D.setQuality(st.quality);
    if (st.persp != null) View3D.setPersp(st.persp);
    View3D.setDir(st.dir, true);
    if (View3D.setState) {
      const t = Array.isArray(st.target) ? { x: st.target[0], y: st.target[1], z: st.target[2] || 0 } : st.target;
      View3D.setState({ target: t, up: st.up, halfH: st.halfH, persp: st.persp });
    }
    api.log(`Camera "${key}" restored.`);
  }

  Object.assign(Commands.defs, {
    MATERIALS: [MATERIALS, 'Assigns physical materials (steel, brass, glass, plastic…) to solids for rendering'],
    LIGHT: [LIGHT, 'Adds point, spot and distant lights for rendering'],
    SPOTLIGHT: [function* (api) { yield* LIGHT(api, 'Spot'); }, 'Adds a spot light (source, target, cone angle) for rendering'],
    DISTANTLIGHT: [function* (api) { yield* LIGHT(api, 'Distant'); }, 'Adds a distant (sun-like) light with a direction for rendering'],
    RENDERENVIRONMENT: [RENDERENVIRONMENT, 'Sets the render background, ground shadows and exposure'],
    RENDER: [RENDER, 'Creates a photorealistic image of the 3D model with materials, lights and shadows'],
    CAMERA: [CAMERA, 'Saves and restores named 3D camera views'],
  });
  Object.assign(Commands.aliases, { RR: 'RENDER', MAT: 'MATERIALS', MATBROWSEROPEN: 'MATERIALS', RENDERENV: 'RENDERENVIRONMENT', CAM: 'CAMERA', POINTLIGHT: 'LIGHT', SOLPROF: 'FLATSHOT', SOLVIEW: 'VIEWBASE', SOLDRAW: 'VIEWUPDATE' });
  window.Render3D = { renderImage, PRESETS, showWindow };
})();
