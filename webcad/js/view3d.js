/* Cadora — 3D viewport (three.js): named views, visual styles, Orientation Cube, orbit/pan/zoom, 3D picking and snapping.
 * The 2D canvas stays in charge in the Top view with the "2D Wireframe" style (AutoCAD's plan view);
 * any other view or visual style switches to this WebGL viewport. Commands keep running through the normal
 * command engine: clicks here are turned into 3D points / selections and fed to it. */
'use strict';

const View3D = (() => {
  const W = () => window.WebCAD;
  const I = () => window.WebCAD._int;
  const $ = (s) => document.querySelector(s);
  const VIEWS = {
    Top: [0, 0, 1], Bottom: [0, 0, -1], Left: [-1, 0, 0], Right: [1, 0, 0], Front: [0, -1, 0], Back: [0, 1, 0],
    'SW Isometric': [-1, -1, 1], 'SE Isometric': [1, -1, 1], 'NE Isometric': [1, 1, 1], 'NW Isometric': [-1, 1, 1],
  };
  const STYLES = ['2D Wireframe', 'Conceptual', 'Hidden', 'Realistic', 'Shaded', 'Shaded with edges', 'Shades of Gray', 'Wireframe', 'X-ray', 'Zebra'];
  const QUALITIES = ['enhanced', 'standard'];
  const DEFAULT_VIEW = 'Right';
  const WS_VIEW = 'SE Isometric';   // view when the 3D Modeling workspace is switched on   // view used when the drawing first goes into 3D (workspace, orbit, perspective, home)
  const MATERIAL_PBR = {
    steel:     { metalness: 0.85, roughness: 0.28, tint: 0xb4bec9, env: 1.25 },
    stainless: { metalness: 0.90, roughness: 0.20, tint: 0xd0d7e0, env: 1.35 },
    aluminium: { metalness: 0.82, roughness: 0.30, tint: 0xd6dce3, env: 1.25 },
    aluminum:  { metalness: 0.82, roughness: 0.30, tint: 0xd6dce3, env: 1.25 },
    brass:     { metalness: 0.88, roughness: 0.26, tint: 0xd9b35c, env: 1.30 },
    copper:    { metalness: 0.88, roughness: 0.25, tint: 0xd67c52, env: 1.30 },
    titanium:  { metalness: 0.84, roughness: 0.34, tint: 0x9aa3ad, env: 1.20 },
    castiron:  { metalness: 0.55, roughness: 0.62, tint: 0x5c636d, env: 0.85 },
    plastic:   { metalness: 0.04, roughness: 0.32, tint: null,     env: 0.90 },
    nylon:     { metalness: 0.02, roughness: 0.45, tint: null,     env: 0.75 },
  };
  const BG = 0x212830;
  const st = { view: 'Top', style: '2D Wireframe', quality: 'enhanced', persp: false, orbit: false, target: null, dir: null, up: null, halfH: 100 };
  let ready = false, renderer, canvas, scene, pvRenderer, pvCanvas, pvScene, lastHideSig = '', camO, camP, gSolids, gFills, g2d, gPrev, gSel, gGrid, keyLight, fillLight, rimLight, raycaster;
  let vcWrap, vcDecor = [], vcRoll = [], vcArrows = [], vcHi, vcHover = '', vcHome, vcWcs, vcHomeDir = null, popAt, vcRenderer, vcScene, vcCam, vcCube, vcCanvas, ucsScene, ucsCam, ucsGroup = null;
  let lastDynPlane = null;
  let studioEnv = null, shadowPlane = null, contextLost = false, interacting = false, idleTimer = null;
  let objCache = new WeakMap();
  const imgTexCache = new Map();
  let lastEnts = [], lines2d = null, seg2d = null, segCol = [], segIds = [], textBoxes = [], snapPts = [], lastSelKey = '', lastSelOnly = null, lastHoverOnly = null, lastSceneTok = '', anim = null, hoverId = null;
  let resizeObs = null, onDocKey = null, onWinBlur = null;

  /* ---------------- working planes & 3D entity mapping ---------------- */
  const V = (x, y, z = 0) => ({ x, y, z });
  const VIEW_PLANES = {
    Bottom: { o: V(0, 0, 0), x: V(-1, 0, 0), y: V(0, 1, 0) },
    Front:  { o: V(0, 0, 0), x: V(1, 0, 0),  y: V(0, 0, 1) },
    Back:   { o: V(0, 0, 0), x: V(-1, 0, 0), y: V(0, 0, 1) },
    Right:  { o: V(0, 0, 0), x: V(0, 1, 0),  y: V(0, 0, 1) },
    Left:   { o: V(0, 0, 0), x: V(0, -1, 0), y: V(0, 0, 1) },
  };
  const planeNormal = (pl) => (!pl
    ? V(0, 0, 1)
    : V(pl.x.y * pl.y.z - pl.x.z * pl.y.y, pl.x.z * pl.y.x - pl.x.x * pl.y.z, pl.x.x * pl.y.y - pl.x.y * pl.y.x));
  const pt3 = (e, q) => (Ent.hasPlane(e) ? Ent.planeTo3D(e.plane, q) : { x: q.x, y: q.y, z: q.z || 0 });
  const workingPlane = () => {
    const c = I().cmd ? I().cmd() : null;
    if (c && c.plane !== undefined && c.plane !== null) return c.plane;
    return VIEW_PLANES[st.view] || null;
  };
  /* plane through a world point with a world normal (dynamic UCS on a solid face) */
  function planeFromNormal(o, n) {
    const N = new THREE.Vector3(n[0], n[1], n[2]).normalize();
    if (N.lengthSq() < 1e-12) return null;
    const ref = Math.abs(N.z) < 0.9 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, 0, 0);
    const X = new THREE.Vector3().crossVectors(ref, N).normalize();
    const Y = new THREE.Vector3().crossVectors(N, X).normalize();
    return { o: V(o[0], o[1], o[2]), x: V(X.x, X.y, X.z), y: V(Y.x, Y.y, Y.z) };
  }
  function planeForPoint(p3) {
    const base = VIEW_PLANES[st.view];
    if (base) {
      const n = planeNormal(base);
      const d = n.x * p3.x + n.y * p3.y + n.z * (p3.z || 0);
      return { o: V(n.x * d, n.y * d, n.z * d), x: { ...base.x }, y: { ...base.y } };
    }
    if (p3 && Math.abs(p3.z || 0) > 1e-6) {
      return { o: V(0, 0, p3.z), x: V(1, 0, 0), y: V(0, 1, 0) };
    }
    return null;
  }

  function buildStudioEnv(rend) {
    try {
      const T = THREE, w = 64, h = 32, data = new Uint8Array(w * h * 4);
      for (let y = 0; y < h; y++) {
        const v = y / (h - 1);
        for (let x = 0; x < w; x++) {
          const u = x / w;
          const sky = Math.max(0, Math.sin(v * Math.PI));
          const keySpot = Math.exp(-(((u - 0.25) * 3.5) ** 2 + ((v - 0.72) * 3.5) ** 2)) * 210;
          const rimSpot = Math.exp(-(((u - 0.78) * 3.5) ** 2 + ((v - 0.65) * 3.5) ** 2)) * 130;
          const ground = v < 0.45 ? 0.35 : 1.0;
          const base = (36 + 90 * sky) * ground;
          const idx = 4 * (y * w + x);
          data[idx]     = Math.min(255, Math.round(base + keySpot + rimSpot * 0.9));
          data[idx + 1] = Math.min(255, Math.round(base * 1.04 + keySpot * 0.98 + rimSpot * 0.95));
          data[idx + 2] = Math.min(255, Math.round(base * 1.12 + keySpot * 0.92 + rimSpot));
          data[idx + 3] = 255;
        }
      }
      const tex = new T.DataTexture(data, w, h, T.RGBAFormat);
      tex.mapping = T.EquirectangularReflectionMapping;
      tex.needsUpdate = true;
      const pm = new T.PMREMGenerator(rend);
      const env = pm.fromEquirectangular(tex).texture;
      tex.dispose(); pm.dispose();
      return env;
    } catch (e) { return null; }
  }

  function disposeMaterial(m) {
    if (!m) return;
    if (Array.isArray(m)) { m.forEach(disposeMaterial); return; }
    if (m.map) m.map.dispose();
    m.dispose();
  }
  function disposeObject(o) {
    if (!o) return;
    if (o.userData.looks) for (const l of o.userData.looks.values()) l.material.dispose();
    o.traverse((c) => {
      if (c.geometry) c.geometry.dispose();
      if (c.material) disposeMaterial(c.material);
    });
  }
  function disposeSceneObjects() {
    for (const grp of [gSolids, gFills, g2d, gPrev, gSel, gGrid]) {
      if (!grp) continue;
      while (grp.children.length) {
        const c = grp.children.pop();
        disposeObject(c);
      }
    }
    for (const tex of imgTexCache.values()) tex.dispose();
    imgTexCache.clear();
    objCache = new WeakMap();
    lines2d = null; seg2d = null; segIds = []; textBoxes = []; snapPts = [];
    lastEnts = []; lastSelKey = ''; lastSelOnly = null; lastHoverOnly = null; lastSceneTok = ''; gridKey = '';
  }
  /* renderer, environment and shadow switches only (cheap: no materials are rebuilt) */
  function applyShadows() {
    const enh = st.quality === 'enhanced';
    if (renderer) renderer.shadowMap.enabled = enh && !interacting;
    if (keyLight) keyLight.castShadow = enh && !interacting;
    if (shadowPlane) shadowPlane.visible = enh && !interacting && !st.style.includes('Wireframe') && st.style !== 'Hidden';
  }
  function applyQuality() {
    const enh = st.quality === 'enhanced';
    if (renderer) {
      renderer.toneMapping = enh ? THREE.ACESFilmicToneMapping : THREE.NoToneMapping;
      renderer.toneMappingExposure = enh ? 1.05 : 1.0;
      renderer.outputEncoding = THREE.sRGBEncoding;
      renderer.shadowMap.enabled = enh && !interacting;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    }
    if (scene) scene.environment = (enh || st.style === 'Realistic') ? studioEnv : null;
    if (keyLight) keyLight.castShadow = enh && !interacting;
    if (shadowPlane) shadowPlane.visible = enh && !interacting && !st.style.includes('Wireframe') && st.style !== 'Hidden';
    for (const e of lastEnts) { const o = objCache.get(e); if (o) applyStyle(o); }
    if (split) for (const p of split.panes) p.dirty = true;
    updateLabel();
  }
  function setQuality(q, quiet) {
    const next = q === 'standard' ? 'standard' : 'enhanced';
    st.quality = next;
    if (W() && W().S) {
      W().S.view3dQuality = next;
      if (!quiet && I().saveSettings) I().saveSettings();
    }
    if (ready) applyQuality();
    else updateLabel();
    if (!quiet && ready && active()) I().render();
    return next;
  }
  function beginInteract() {
    clearTimeout(idleTimer);
    if (!interacting) {
      interacting = true;
      if (renderer) renderer.shadowMap.enabled = false;
      if (keyLight) keyLight.castShadow = false;
      if (shadowPlane) shadowPlane.visible = false;
    }
  }
  function endInteractSoon() {
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => {
      if (!interacting) return;
      interacting = false;
      applyShadows();   // materials already carry the quality; rebuilding them here recompiled shaders after every zoom
      if (active()) I().render();
    }, 150);
  }

  /* ---------------- state ---------------- */
  const active = () => ready && (split || !(st.view === 'Top' && st.style === '2D Wireframe')) && !(W().api.inLayout && W().api.inLayout());
  const srgb = (c) => { const k = new THREE.Color(c); return k.convertSRGBToLinear ? k.convertSRGBToLinear() : k; };
  function init() {
    if (ready || !window.THREE) return ready;
    const T = THREE;
    const host = $('#viewport');
    canvas = document.createElement('canvas'); canvas.id = 'cv3d'; canvas.hidden = true; host.appendChild(canvas);
    try {
      renderer = new T.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
    } catch (e) {
      if (canvas && canvas.parentNode) canvas.remove();
      canvas = null; renderer = null;
      return false;
    }
    renderer.setPixelRatio(Math.max(1, window.devicePixelRatio || 1));
    scene = new T.Scene(); scene.background = new T.Color(BG);   // a clear colour goes to the screen as it is (no sRGB step): the 2D background colour
    studioEnv = buildStudioEnv(renderer);
    camO = new T.OrthographicCamera(-1, 1, 1, -1, -1e6, 1e6); camO.up.set(0, 0, 1);
    camP = new T.PerspectiveCamera(40, 1, 0.1, 1e7); camP.up.set(0, 0, 1);
    scene.add(new T.HemisphereLight(0xdce6f5, 0x262d38, 0.36));
    scene.add(new T.AmbientLight(0xffffff, 0.10));
    keyLight = new T.DirectionalLight(0xfffbf2, 0.92);
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight); scene.add(keyLight.target);
    fillLight = new T.DirectionalLight(0x9bbce8, 0.42); scene.add(fillLight); scene.add(fillLight.target);
    rimLight = new T.DirectionalLight(0xffffff, 0.36); scene.add(rimLight); scene.add(rimLight.target);
    shadowPlane = new T.Mesh(new T.PlaneGeometry(1, 1), new T.ShadowMaterial({ opacity: 0.38, depthWrite: false }));
    shadowPlane.receiveShadow = true;
    shadowPlane.renderOrder = -5;
    scene.add(shadowPlane);
    gGrid = new T.Group(); gFills = new T.Group(); gSolids = new T.Group(); g2d = new T.Group(); gPrev = new T.Group(); gSel = new T.Group();
    scene.add(gGrid, gFills, g2d, gSolids, gSel);
    /* The command preview (rubber band, ghost solids) lives on its own transparent canvas over the main one, so a mouse move
       while a command runs redraws only that small layer, not the whole scene. */
    try {
      pvCanvas = document.createElement('canvas'); pvCanvas.id = 'cv3dpv'; pvCanvas.hidden = true; host.appendChild(pvCanvas);
      pvRenderer = new T.WebGLRenderer({ canvas: pvCanvas, antialias: false, alpha: true, preserveDrawingBuffer: true });
      pvRenderer.setClearColor(0x000000, 0);
      pvScene = new T.Scene();
      pvScene.add(new T.HemisphereLight(0xdce6f5, 0x262d38, 0.9), new T.AmbientLight(0xffffff, 0.35));
      const pvKey = new T.DirectionalLight(0xffffff, 0.6); pvKey.position.set(1, -1.5, 2); pvScene.add(pvKey);
      pvScene.add(gPrev);
    } catch (e) { pvRenderer = null; pvCanvas = null; pvScene = null; scene.add(gPrev); }
    raycaster = new T.Raycaster(); raycaster.params.Line.threshold = 0;
    st.target = new T.Vector3(); st.dir = new T.Vector3(0, 0, 1); st.up = new T.Vector3(0, 1, 0);
    if (W() && W().S && W().S.view3dQuality) st.quality = W().S.view3dQuality === 'standard' ? 'standard' : 'enhanced';
    buildViewCube(host); buildUCS();
    bindEvents();
    canvas.addEventListener('webglcontextlost', (ev) => {
      ev.preventDefault(); contextLost = true; anim = null;
      if (W() && W().log) W().log('3D WebGL context lost; waiting to restore.', 'muted');
    });
    canvas.addEventListener('webglcontextrestored', () => {
      contextLost = false;
      if (studioEnv) { studioEnv.dispose(); studioEnv = null; }
      studioEnv = buildStudioEnv(renderer);
      disposeSceneObjects(); lastEnts = [];
      applyQuality();
      if (I().render) I().render();
    });
    resizeObs = new ResizeObserver(() => { resize(); W().api && I().render(); });
    resizeObs.observe(host);
    resize();
    ready = true;
    applyQuality();
    wrapApi();
    return true;
  }
  function resize() {
    if (!renderer || !canvas) return;
    rectCache = null;
    const r = $('#viewport').getBoundingClientRect();
    const dpr = Math.max(1, window.devicePixelRatio || 1);
    renderer.setPixelRatio(dpr);
    renderer.setSize(Math.max(1, r.width), Math.max(1, r.height), false);
    canvas.style.width = r.width + 'px'; canvas.style.height = r.height + 'px';
    if (pvRenderer) { pvRenderer.setPixelRatio(dpr); pvRenderer.setSize(Math.max(1, r.width), Math.max(1, r.height), false); pvCanvas.style.width = r.width + 'px'; pvCanvas.style.height = r.height + 'px'; }
    if (split) placeViews();
  }
  function wrapApi() {
    const api = W().api;
    const oz = api.zoomExtents, of = api.zoomFactor, ozw = api.zoomWindow;
    api.zoomExtents = (...a) => (active() ? zoomExtents() : oz(...a));
    api.zoomFactor = (k) => (active() ? zoomer.factor(k) : of(k));
    api.zoomWindow = (a, b) => {
      if (!active()) return ozw(a, b);
      const cobj = I().cmd ? I().cmd() : null;
      const wp = (cobj && cobj.plane !== undefined) ? cobj.plane : workingPlane();
      const pa = a && a.z != null ? a : (wp ? Ent.planeTo3D(wp, a) : { x: a.x, y: a.y, z: 0 });
      const pb = b && b.z != null ? b : (wp ? Ent.planeTo3D(wp, b) : { x: b.x, y: b.y, z: 0 });
      // the corners of the rectangle on that plane; two points at different heights: the box between them
      const flat = Math.abs((pa.z || 0) - (pb.z || 0)) < 1e-9 || wp, la = wp ? Ent.planeFrom3D(wp, pa) : pa, lb = wp ? Ent.planeFrom3D(wp, pb) : pb, up3 = (x, y) => (wp ? Ent.planeTo3D(wp, { x, y }) : { x, y, z: pa.z || 0 });
      const pts = flat ? [up3(la.x, la.y), up3(lb.x, la.y), up3(lb.x, lb.y), up3(la.x, lb.y)].map(V3of) : cornersOf(new THREE.Box3().setFromPoints([V3of(pa), V3of(pb)]));
      const c = pts.reduce((m, p) => m.add(p), new THREE.Vector3()).multiplyScalar(1 / pts.length);
      moveTo(c, Math.max(1e-6, fitH(pts, c, 1.12)), false, true);
    };
  }

  /* ---------------- several views at once (VPORTS, 4 Views) ----------------
     Every view has its own camera, visual style and grid; the drawing itself is the same, so what is drawn in one is in all. `st` is always the
     view that is worked in; the others wait in split.panes. inView() steps into another one for a moment, activate() goes there for good.
     A view is painted again only when the drawing or its own camera changed, so moving the pointer costs what it costs with one view. */
  const SPLITS = {      // name, view, box as parts of the drawing area: left, top, width, height
    '2H': [['Top', [0, 0, 1, 0.5]], ['Front', [0, 0.5, 1, 0.5]]],
    '2V': [['Front', [0, 0, 0.5, 1]], ['SE Isometric', [0.5, 0, 0.5, 1]]],
    3: [['Top', [0, 0, 0.5, 0.5]], ['Front', [0, 0.5, 0.5, 0.5]], ['SE Isometric', [0.5, 0, 0.5, 1]]],
    4: [['Top', [0, 0, 0.5, 0.5]], ['SE Isometric', [0.5, 0, 0.5, 0.5]], ['Front', [0, 0.5, 0.5, 0.5]], ['Right', [0.5, 0.5, 0.5, 0.5]]],
  };
  const KEPT = ['view', 'style', 'persp', 'target', 'dir', 'up', 'halfH'], GAP = 2;
  let split = null, link = false, viewsEl = null, home = null, shownDoc = null;
  const viewsOfDoc = new WeakMap();
  const isLevel = (d) => Math.max(Math.abs(d.x), Math.abs(d.y), Math.abs(d.z)) > 0.9999;
  const paneState = (i) => (i === split.act ? st : split.panes[i]);
  function viewName(i) { const s = paneState(i); return !isLevel(s.dir) ? '3D' : s.view === 'Custom' ? 'Custom' : s.view; }
  function paneRect(i) {
    const w = wholeRects().cv, b = split.big === i ? [0, 0, 1, 1] : split.panes[i].box, x0 = Math.round(b[0] * w.width) + (b[0] ? GAP / 2 : 0), y0 = Math.round(b[1] * w.height) + (b[1] ? GAP / 2 : 0);
    const x1 = Math.round((b[0] + b[2]) * w.width) - (b[0] + b[2] < 1 ? GAP / 2 : 0), y1 = Math.round((b[1] + b[3]) * w.height) - (b[1] + b[3] < 1 ? GAP / 2 : 0), width = Math.max(1, x1 - x0), height = Math.max(1, y1 - y0);
    return { left: w.left + x0, top: w.top + y0, right: w.left + x0 + width, bottom: w.top + y0 + height, width, height };
  }
  const glBox = () => { const r = rects().cv, w = wholeRects().cv; return [r.left - w.left, w.bottom - r.bottom, r.width, r.height]; };
  const shown = (i) => split.big == null || split.big === i;
  const viewAt = (x, y) => split.panes.findIndex((p, i) => { if (!shown(i)) return false; const r = paneRect(i); return x >= r.left && x < r.right && y >= r.top && y < r.bottom; });
  function stash(p) { for (const k of KEPT) p[k] = st[k]; p.grid = [gGrid, gridKey, gridHas]; gGrid.visible = false; }
  function take(p) { for (const k of KEPT) st[k] = p[k]; [gGrid, gridKey, gridHas] = p.grid; gGrid.visible = true; }
  function inView(i, fn) {
    if (!split || i === split.act) return fn();
    const a = split.act; stash(split.panes[a]); split.act = i; take(split.panes[i]);
    try { return fn(); } finally { stash(split.panes[i]); split.act = a; take(split.panes[a]); }
  }
  /* a view that is still turning or gliding arrives at once */
  function arrive() { if (dirAnim) { st.dir.copy(goalDir()); st.up.copy(goalUp()); } if (camAnim) { st.target.copy(goalTarget()); st.halfH = goalH(); } dirAnim = camAnim = anim = null; }
  function activate(i) {
    if (!split || i < 0 || i === split.act || !split.panes[i]) return false;
    arrive(); stash(split.panes[split.act]); split.act = i; take(split.panes[i]); if (split.big != null) split.big = i;
    win = null; hoverId = null; hoverEdge = dimTarget = null; snapHit = trackHit = polarHit = null; lastDynPlane = null; gizmoDrag = null; mouse.in = false;
    placeViews(); applyCubeSettings(); updateLabel(); I().render(); return true;
  }
  /* the view that shows the solid: PDF to 3D, the 3D workspace and the orientation cube go there and leave Top, Front and Right as they are */
  const solidIndex = () => { const l = split.panes.findIndex((p, i) => !isLevel(paneState(i).dir)); return l >= 0 ? l : split.act; };
  const cubeView = () => (split.big != null ? split.big : solidIndex());
  const onCubeView = (fn) => inView(cubeView(), fn);
  function solidView() { if (split) activate(solidIndex()); }
  /* the layers that belong to the view in work (preview, cursor) are laid over it, the names and frames over each */
  function placeViews() {
    const w = wholeRects().cv, at = (el, r, size) => { if (!el) return; Object.assign(el.style, { left: r.left - w.left + 'px', top: r.top - w.top + 'px', right: 'auto', bottom: 'auto' }); if (size) { el.style.width = r.width + 'px'; el.style.height = r.height + 'px'; } };
    const r = split ? paneRect(split.act) : w; rectCache = null;
    at(ov, r); at(pvCanvas, r, true);
    if (pvRenderer) { const q = pvRenderer.getSize(new THREE.Vector2()); if (q.x !== r.width || q.y !== r.height) pvRenderer.setSize(Math.max(1, r.width), Math.max(1, r.height), false); else pvRenderer.clear(); }
    if (!split || !viewsEl) return;
    [...viewsEl.children].forEach((el, i) => { el.hidden = !shown(i); at(el, paneRect(i), true); el.classList.toggle('on', i === split.act); });
  }
  function nameViews() {
    if (!viewsEl) return;
    [...viewsEl.children].forEach((el, i) => { const b = el.querySelector('.vp-name'); if (b) b.textContent = viewName(i); el.classList.toggle('on', i === split.act); });
    const lab = $('#vpLabel'), n = viewsEl.children[split.act]; if (lab && n) { const r = paneRect(split.act), w = wholeRects().cv, nb = n.querySelector('.vp-bar'); Object.assign(lab.style, { left: r.left - w.left + (nb ? nb.offsetWidth : 60) + 14 + 'px', top: r.top - w.top + 7 + 'px' }); }
  }
  function buildViews() {
    if (viewsEl) viewsEl.remove();
    viewsEl = document.createElement('div'); viewsEl.id = 'vpViews';
    split.panes.forEach((p, i) => {
      const d = document.createElement('div'); d.className = 'vp-pane';
      d.innerHTML = '<div class="vp-bar"><button type="button" class="vp-name" title="Name of this view (it is shown on the screen only, not in a print). Click to choose another view"></button><button type="button" class="vp-large" title="Make this view large, or show all views again (double-click an empty place does the same)" aria-label="Large view"><svg viewBox="0 0 16 16"><path d="M9.5 2.5h4v4M13.2 2.8 9 7M6.5 13.5h-4v-4M2.8 13.2 7 9" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg></button></div>';
      d.querySelector('.vp-name').onclick = (ev) => { activate(i); const l = $('#vpLabel'), sp = l && l.querySelectorAll('span'); if (sp && sp[1] && sp[1].onclick) sp[1].onclick(ev); };
      d.querySelector('.vp-large').onclick = () => { activate(i); enlarge(); };
      viewsEl.appendChild(d);
    });
    $('#viewport').appendChild(viewsEl);
  }
  /* one view large, or all of them again */
  function enlarge(on) {
    if (!split) return false; split.big = on === undefined ? (split.big == null ? split.act : null) : on ? split.act : null;
    rectCache = null; for (const p of split.panes) p.dirty = true; win = null; wipe();
    placeViews(); applyCubeSettings(); updateLabel(); I().render(); return true;
  }
  const wipe = () => { renderer.setScissorTest(false); renderer.setClearColor(0x39424f, 1); renderer.clear(); };      // what lies between the views
  /* '4', '3', '2H', '2V', or anything else for one view */
  function setSplit(kind) {
    const lay = SPLITS[kind];
    if (!lay) {
      if (!split) return true;
      arrive(); const top = split.panes.findIndex((p, i) => paneState(i).view === 'Top'), keepH = split.panes.map((p, i) => { const s = paneState(i); return { target: s.target.clone(), halfH: s.halfH * (split.big != null ? 1 : Math.max(1, p.box[2] / p.box[3])) }; });
      const was = { view: st.view, dir: st.dir.clone(), up: st.up.clone(), persp: st.persp, style: st.style }, act = split.act;
      stash(split.panes[act]); for (const p of split.panes) { scene.remove(p.grid[0]); disposeObject(p.grid[0]); }
      split = null; rectCache = null; take(home); home = null; renderer.shadowMap.autoUpdate = true; for (const o of g2d.children) { o.visible = true; o.material.depthTest = true; }
      const two = st.view === 'Top' && st.style === '2D Wireframe';
      if (two) { if (top >= 0) { st.target.copy(keepH[top].target); st.halfH = keepH[top].halfH; syncTo2D(); } }
      else { Object.assign(st, { view: was.view, persp: was.persp, style: was.style }); st.dir.copy(was.dir); st.up.copy(was.up); st.target.copy(keepH[act].target); st.halfH = keepH[act].halfH; }
      if (viewsEl) { viewsEl.remove(); viewsEl = null; } const lab = $('#vpLabel'); if (lab) lab.style.left = lab.style.top = '';
      win = null; hoverId = null; lastSceneTok = ''; resize(); if (ov) { Object.assign(ov.style, { left: '', top: '', right: '', bottom: '' }); ov.width = 0; } if (pvCanvas) Object.assign(pvCanvas.style, { left: '', top: '', right: '', bottom: '' });
      applyQuality(); applyCubeSettings(); finish(); return true;
    }
    if (!enter3D()) return false;
    if (split && split.kind === String(kind)) { enlarge(false); return true; }
    if (split) setSplit(null);
    const was = active(); if (!was) syncFrom2D(); arrive();
    home = {}; stash(home);
    split = { kind: String(kind), act: 0, big: null, panes: lay.map(([view, box]) => {
      const dir = new THREE.Vector3(...VIEWS[view]).normalize(), g = new THREE.Group(); g.visible = false; scene.add(g);
      return { box, view, style: 'Shaded with edges', persp: false, target: st.target.clone(), dir, up: upFor(dir), halfH: st.halfH, grid: [g, '', null], dirty: true, key: '', painted: 0 };
    }) };
    take(split.panes[0]); rectCache = null; lastSceneTok = ''; win = null; hoverId = null; shownDoc = I().tab ? I().tab() : null;
    buildViews(); wipe(); applyQuality(); placeViews(); applyCubeSettings(); fitViews(); finish(); return true;
  }
  /* everything in every view: Top, Front and Right at one scale and in line (Front under Top, Right beside Front), the 3D view for itself */
  function fitViews(ids) {
    if (!split) return; syncScene(); let b = bounds(ids && ids.length ? new Set(ids) : null); const empty = b.isEmpty();
    if (empty) { const l = (W().doc && W().doc.limits) || { x1: 0, y1: 0, x2: 420, y2: 297 }; b = new THREE.Box3(new THREE.Vector3(l.x1, l.y1, 0), new THREE.Vector3(l.x2, l.y2, 0)); }
    const c = b.getCenter(new THREE.Vector3()), pts = cornersOf(b); let h = 1e-6; const r = b.getSize(new THREE.Vector3()).length() / 2;
    arrive(); split.panes.forEach((p, i) => inView(i, () => { if (isLevel(st.dir)) h = Math.max(h, fitH(pts, c, 1.18), r * 0.05); }));
    split.panes.forEach((p, i) => { inView(i, () => { st.target.copy(c); st.halfH = isLevel(st.dir) ? h : Math.max(1e-6, fitH(pts, c, 1.12)); }); p.dirty = true; });
    I().render();
  }
  /* Top, Front and Right kept in line: they share the middle and the scale of the one that was moved last */
  function lineUp() {
    if (!link || !isLevel(st.dir) || dirAnim) return;
    split.panes.forEach((p, i) => { if (i === split.act || !isLevel(p.dir)) return; if (p.halfH === st.halfH && p.target.distanceToSquared(st.target) < 1e-18) return;
      const t = st.target.clone(), a = [st.dir.x, st.dir.y, st.dir.z].findIndex((v) => Math.abs(v) > 0.5); t.setComponent(a, p.target.getComponent(a)); if (p.halfH === st.halfH && t.distanceToSquared(p.target) < 1e-18) return; p.target.copy(t); p.halfH = st.halfH; p.dirty = true; });
  }
  let paintSerial = 0;
  function paintOthers(fresh) {
    if (fresh) paintSerial++;
    syncSelection(); syncPreview(); const S = W().S, w = wholeRects().cv, key = [paintSerial, lastSelOnly, hideSig(), S.grid ? 1 : 0, S.ucsIcon === false ? 0 : 1, st.quality, w.width, w.height, split.big, S.gridSize, scene.background.getHex()].join('|');
    if (split.panes[0].size !== w.width + 'x' + w.height) { split.panes[0].size = w.width + 'x' + w.height; wipe(); for (const p of split.panes) p.dirty = true; }
    split.panes.forEach((p, i) => {
      if (i === split.act || !shown(i) || (!p.dirty && p.key === key)) return;
      p.key = key; p.dirty = interacting; p.painted++; inView(i, paint);
    });
  }
  /* another drawing is on the screen: the views it had, or all of it */
  function showDrawing(doc) {      // doc: its tab
    if (!split || !doc || doc === shownDoc) return; arrive(); stash(split.panes[split.act]);
    if (shownDoc) viewsOfDoc.set(shownDoc, split.panes.map((p) => ({ target: p.target.clone(), halfH: p.halfH }))); shownDoc = doc;
    const v = viewsOfDoc.get(doc); if (v && v.length === split.panes.length) { split.panes.forEach((p, i) => { p.target.copy(v[i].target); p.halfH = v[i].halfH; p.dirty = true; }); take(split.panes[split.act]); I().render(); } else { take(split.panes[split.act]); fitViews(); }
  }
  /* the pointer over another view: an arrow; a click there makes that view the one that is worked in */
  function bindViews() {
    const busy = () => panDrag || orbitDrag || zoomDrag || gizmoDrag || (win && win.drag);
    const other = (ev) => { if (!split || busy()) return -1; const i = viewAt(ev.clientX, ev.clientY); return i === split.act ? -1 : i; };
    canvas.addEventListener('pointerdown', (ev) => {
      const i = other(ev); if (i < 0 || ev.button === 2) return;
      if (I().hideMenus) I().hideMenus(); if (I().closeTextEditor) I().closeTextEditor(true);
      activate(i); canvas.style.cursor = st.orbit ? 'grab' : ''; if (ev.button === 1) return;
      ev.preventDefault(); ev.stopImmediatePropagation(); $('#cmd').focus({ preventScroll: true });
    });
    canvas.addEventListener('pointermove', (ev) => {
      if (!split) return; const i = other(ev);
      if (i < 0) { if (canvas.style.cursor === 'default') canvas.style.cursor = st.orbit ? 'grab' : ''; return; }
      ev.stopImmediatePropagation(); canvas.style.cursor = 'default';
      if (mouse.in) { mouse.in = false; hoverId = null; hoverEdge = dimTarget = null; syncHover(); drawCursor(); }
    });
    canvas.addEventListener('dblclick', (ev) => {
      if (!split || ev.button !== 0 || st.orbit || req() || pickEntity(ev.clientX, ev.clientY) != null) return;
      win = null; ev.stopImmediatePropagation(); enlarge();
    });
  }

  /* ---------------- views ---------------- */
  function upFor(d) { return Math.abs(d.z) > 0.999 ? new THREE.Vector3(0, d.z > 0 ? 1 : -1, 0) : new THREE.Vector3(0, 0, 1); }
  function enter3D() {
    if (!init()) { W().log('3D needs WebGL, which is not available here.', 'err'); return false; }
    return true;
  }
  function syncFrom2D() {
    const r = W().api.viewRect();
    st.target.set((r.x1 + r.x2) / 2, (r.y1 + r.y2) / 2, 0);
    st.halfH = Math.max(1e-6, (r.y2 - r.y1) / 2);
  }
  function setView(name, opts = {}) {
    const d = VIEWS[name];
    if (!d) return false;
    if (!enter3D()) return false;
    const was = active();
    if (!was) syncFrom2D();
    st.view = name; if (split) split.panes[split.act].dirty = true;
    if (!split && name === 'Top' && st.style === '2D Wireframe') { if (was) syncTo2D(); finish(); return true; }
    if (!was && st.style === '2D Wireframe' && name !== 'Top') st.style = W().api.allEntities().some((e) => e.type === 'solid') ? 'Shaded with edges' : 'Wireframe';
    animateTo(new THREE.Vector3(...d).normalize(), opts.instant || !was);
    if (!was || opts.fit) zoomExtents(true);
    finish();
    return true;
  }
  function setDir(v, instant, customUp) {
    if (!enter3D()) return;
    const was = active();
    if (!was) syncFrom2D();
    const d = new THREE.Vector3(...v).normalize();
    st.view = Object.entries(VIEWS).find(([, x]) => new THREE.Vector3(...x).normalize().distanceTo(d) < 1e-3)?.[0] || 'Custom';
    if (!was && st.style === '2D Wireframe') st.style = W().api.allEntities().some((e) => e.type === 'solid') ? 'Shaded with edges' : 'Wireframe';
    if (!split && st.view === 'Top' && st.style === '2D Wireframe') { if (was) syncTo2D(); finish(); return; }
    animateTo(d, instant || !was, customUp);
    finish();
  }
  function syncTo2D() {
    const api = W().api, a = st.target, h = st.halfH * 0.85, r = $('#viewport').getBoundingClientRect(), asp = r.width / Math.max(1, r.height);
    api.zoomWindow({ x: a.x - h * asp, y: a.y - h }, { x: a.x + h * asp, y: a.y + h });
  }
  function setStyle(name) {
    if (!STYLES.includes(name)) return false;
    if (!enter3D()) return false;
    const was = active();
    if (!was) syncFrom2D();
    if (split && name === '2D Wireframe') name = 'Wireframe';
    st.style = name;
    if (st.view === 'Top' && name === '2D Wireframe') { if (was) syncTo2D(); finish(); return true; }
    if (!was) { st.dir.set(...VIEWS[st.view] || [0, 0, 1]).normalize(); st.up.copy(upFor(st.dir)); }
    applyQuality();
    finish();
    return true;
  }
  function finish() {
    if (!ready) return;
    const on = active(), showCube = W() && W().S && W().S.viewCube !== false;
    const wasOff = canvas.hidden; canvas.hidden = !on; if (wasOff !== canvas.hidden) rectCache = null; if (pvCanvas) pvCanvas.hidden = !on; $('#cv').style.visibility = on ? 'hidden' : '';
    if (vcCanvas) vcCanvas.hidden = !on || !showCube;
    if (vcHome) { vcHome.hidden = vcWcs.hidden = !on || !showCube; vcRoll.forEach((b) => { b.hidden = vcHome.hidden; }); if (vcHome.hidden) vcArrows.forEach((b) => { b.hidden = true; }); }
    const vc = $('#viewcube'); if (vc) vc.style.visibility = (on || !showCube) ? 'hidden' : '';
    // the 3D cursor / grip overlay is only redrawn while 3D is on: back in 2D it must go, or its last crosshair stays on screen
    if (ov) { ov.hidden = !on; if (!on) ov.getContext('2d').clearRect(0, 0, ov.width, ov.height); }
    if (viewsEl) viewsEl.hidden = !on || !split;
    const host = $('#viewport'); if (host && host.classList) host.classList.toggle('several', !!split && on);
    updateLabel();
    I().render();
  }
  function syncVisibility() { if (ready) { finish(); return; } const vc = $('#vc3d'); if (vc) vc.hidden = true; }
  let dirAnim = null, camAnim = null;
  function stepAnims() {
    if (dirAnim) dirAnim();
    if (camAnim) camAnim();
    anim = (dirAnim || camAnim) ? stepAnims : null;
  }
  /* where a turn or zoom that is still moving will end: fits, Zoom Previous and saved views use the end, not a view halfway */
  let dirGoal = null, camGoal = null;
  const goalDir = () => (dirAnim && dirGoal ? dirGoal.d : st.dir), goalUp = () => (dirAnim && dirGoal ? dirGoal.up : st.up), goalTarget = () => (camAnim && camGoal ? camGoal.t : st.target), goalH = () => (camAnim && camGoal ? camGoal.h : st.halfH);
  function animateTo(d, instant, customUp) {
    const from = st.dir.clone(), up0 = st.up.clone(), finalUp = customUp ? customUp.clone().normalize() : upFor(d);
    /* top <-> bottom reverses the up vector: lerping it would flip through zero, so keep the roll and snap at the end */
    const up1 = up0.dot(finalUp) < -0.999 ? up0.clone() : finalUp;
    const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (instant || reduced || from.distanceTo(d) < 1e-6) { st.dir.copy(d); st.up.copy(finalUp); dirAnim = null; anim = camAnim ? stepAnims : null; return; }
    dirGoal = { d: d.clone(), up: finalUp.clone() };
    const t0 = performance.now();
    dirAnim = () => {
      const t = Math.min(1, (performance.now() - t0) / 350), k = t * t * (3 - 2 * t);
      const v = from.clone().lerp(d, k); if (v.lengthSq() < 1e-8) v.set(d.y || 0.001, -d.x, d.z).lerp(d, k);
      st.dir.copy(v.normalize()); st.up.copy(up0.clone().lerp(up1, k).normalize());
      if (t >= 1) { st.dir.copy(d); st.up.copy(finalUp); dirAnim = null; }
      I().render();
    };
    anim = stepAnims;
  }
  /* Layout reads are slow right after the page changed (the dimension-text overlay does that every frame): read the viewport
     and canvas boxes once per animation frame and reuse them. */
  let rectCache = null;
  const wholeRects = () => { if (!rectCache) { rectCache = { vp: $('#viewport').getBoundingClientRect(), cv: canvas.getBoundingClientRect(), panes: [] }; requestAnimationFrame(() => { rectCache = null; }); } return rectCache; };
  /* the box of the view being worked in: all of the drawing area, or one of several views */
  const rects = () => { const w = wholeRects(); if (!split) return w; const i = split.act; if (!w.panes[i]) { const r = paneRect(i); w.panes[i] = { vp: r, cv: r }; } return w.panes[i]; };
  function cam() {
    const r = rects().vp, asp = r.width / Math.max(1, r.height);
    const R = Math.max(st.halfH * 4, sceneRadius() * 3, 10);
    if (st.persp) {
      const dist = st.halfH / Math.tan(THREE.MathUtils.degToRad(20));
      camP.aspect = asp; camP.near = Math.max(dist / 1000, 1e-3); camP.far = dist + R * 4;
      camP.position.copy(st.target).addScaledVector(st.dir, dist); camP.up.copy(st.up); camP.lookAt(st.target); camP.updateProjectionMatrix();
      return camP;
    }
    camO.left = -st.halfH * asp; camO.right = st.halfH * asp; camO.top = st.halfH; camO.bottom = -st.halfH;
    camO.near = 0; camO.far = R * 2;
    camO.position.copy(st.target).addScaledVector(st.dir, R); camO.up.copy(st.up); camO.lookAt(st.target); camO.updateProjectionMatrix();
    return camO;
  }
  let sceneR = 100;
  function sceneRadius() { return sceneR; }
  function bounds(ids) {      // of everything shown, or of the objects with these ids
    const b = new THREE.Box3();
    for (const o of gSolids.children) if (o.userData.box && (!ids || ids.has(o.userData.id))) b.union(o.userData.box);
    for (const e of lastEnts) if (e.type !== 'solid' && (!ids || ids.has(e.id))) {
      if (e.type === 'helix') { for (const q of Solid3D.helixPath(e)) b.expandByPoint(new THREE.Vector3(q[0], q[1], q[2] || 0)); continue; }
      if (e.type === 'poly3d') { for (const q of (e.pts || [])) b.expandByPoint(new THREE.Vector3(q.x, q.y, q.z || 0)); continue; }
      const tall = Ent.isTall(e);
      if (tall || Ent.hasPlane(e) || (e.type === 'insert' && (e.z || (e.arr && (e.arr.levels | 0) > 1)))) {
        let had = false;
      const lvl = e.type === 'insert' && (e.z || (e.arr && (e.arr.levels | 0) > 1)) && Ent.arrLevelPlanes ? Ent.arrLevelPlanes(e) : [undefined];
        try {
          if (tall) { const put = (k, pl, n) => { if (k.type === 'insert') { if (n < 8) for (const q of Ent.children(k)) put(q, Ent.planeIn(pl, q), n + 1); } else if (k.type === 'poly3d') (k.pts || []).forEach((q) => { const w = Ent.spaceOf(pl, q); b.expandByPoint(new THREE.Vector3(w.x, w.y, w.z)); had = true; }); else if (k.type !== 'solid' && k.type !== 'helix') for (const pr of Ent.prims(k)) for (const l of Ent.tessAll(pr)) for (const q of l) { const w = Ent.spaceOf(pl, q); b.expandByPoint(new THREE.Vector3(w.x, w.y, w.z)); had = true; } }; for (const lp of Ent.arrLevelPlanes(e)) put(e, lp, 0); if (had) continue; }
          const prs = Ent.prims(e);
          for (const lp of lvl) {
            const E = lp === undefined ? e : { plane: lp };
            for (const pr of prs) for (const pl of Ent.tessAll(pr)) for (const q of pl) {
              const w = pt3(E, q);
              b.expandByPoint(new THREE.Vector3(w.x, w.y, w.z || 0));
              had = true;
            }
          }
        } catch (er) { /* ignore */ }
        if (had) continue;
      }
      const bb = Ent.bbox(e);
      if (isFinite(bb.x1)) {
        b.expandByPoint(new THREE.Vector3(bb.x1, bb.y1, e.z || 0));
        b.expandByPoint(new THREE.Vector3(bb.x2, bb.y2, e.z || 0));
      }
    }
    return b;
  }
  /* half the height of a view at the point c that shows all of pts, with a margin; in perspective a nearer point needs more room */
  function fitH(pts, c, margin) {
    const dir = goalDir(), right = new THREE.Vector3().crossVectors(goalUp(), dir).normalize(), up = new THREE.Vector3().crossVectors(dir, right).normalize();
    const rr = rects().vp, asp = rr.width / Math.max(1, rr.height), k = st.persp ? Math.tan(THREE.MathUtils.degToRad(20)) : 0;
    let h = 0; for (const p of pts) { const d = p.clone().sub(c); h = Math.max(h, d.dot(dir) * k + Math.max(Math.abs(d.dot(up)), Math.abs(d.dot(right)) / asp) * margin); }
    return h;
  }
  /* go to a view of half height h with c in the middle: gliding in the Enhanced quality, else at once */
  function moveTo(c, h, quiet, instant) {
    const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (quiet || instant || reduced || st.quality !== 'enhanced' || !active()) {
      st.target.copy(c); st.halfH = h; camAnim = null; anim = dirAnim ? stepAnims : null;
      if (!quiet) I().render();
      return;
    }
    const fromT = st.target.clone(), fromH = st.halfH, t0 = performance.now();
    camGoal = { t: c.clone(), h };
    camAnim = () => {
      const t = Math.min(1, (performance.now() - t0) / 240), k = t * t * (3 - 2 * t);
      st.target.copy(fromT).lerp(c, k);
      st.halfH = fromH + (h - fromH) * k;
      if (t >= 1) { st.target.copy(c); st.halfH = h; camAnim = null; }
      I().render();
    };
    anim = stepAnims;
    I().render();
  }
  const cornersOf = (b) => { const o = []; for (const x of [b.min.x, b.max.x]) for (const y of [b.min.y, b.max.y]) for (const z of [b.min.z, b.max.z]) o.push(new THREE.Vector3(x, y, z)); return o; };
  /* the middle and half height that show a box; without a box the drawing area (LIMITS, or an A3 sheet) */
  function fitBox(b) {
    if (b.isEmpty()) { const l = (W().doc && W().doc.limits) || { x1: 0, y1: 0, x2: 420, y2: 297 }; b = new THREE.Box3(new THREE.Vector3(l.x1, l.y1, 0), new THREE.Vector3(l.x2, l.y2, 0)); }
    const c = b.getCenter(new THREE.Vector3()), r = Math.max(1e-6, b.getSize(new THREE.Vector3()).length() / 2);
    return { c, h: Math.max(fitH(cornersOf(b), c, 1.12), r * 0.05 * 1.12) };
  }
  function zoomExtents(quiet, instant) { syncScene(); const b = bounds(); if (quiet && b.isEmpty()) return; const f = fitBox(b); moveTo(f.c, f.h, quiet, instant); }      // quiet: on the way into the 3D view, where an empty drawing keeps the origin in the middle
  /* ---- ZOOM in the 3D view ---- */
  const settleCam = () => { if (camAnim) { st.target.copy(goalTarget()); st.halfH = goalH(); camAnim = null; anim = dirAnim ? stepAnims : null; } };
  const V3of = (p) => new THREE.Vector3(p.x, p.y, p.z || 0);
  /* a rectangle on the screen with its corners at two points: its corners in space, in the plane through the middle of the view */
  function screenRect(a, b) {
    const s = [a, b].map((p) => toScreen([p.x, p.y, p.z || 0])), r = rects().cv, at = (x, y) => { const q = planeAtTarget(r.left + x, r.top + y); return [q.x, q.y, q.z]; };
    const [p, q] = s; return [at(p[0], p[1]), at(q[0], p[1]), at(q[0], q[1]), at(p[0], q[1]), at(p[0], p[1])];
  }
  const zoomer = {
    objects(ids) { syncScene(); const b = bounds(new Set(ids)); if (b.isEmpty()) return false; const f = fitBox(b); moveTo(f.c, f.h); return true; },
    window(a, b) {      // two points; the screen rectangle between them fills the view
      settleCam();
      const p = toScreen([a.x, a.y, a.z || 0]), q = toScreen([b.x, b.y, b.z || 0]), r = rects().cv, w = Math.abs(p[0] - q[0]), h = Math.abs(p[1] - q[1]);
      if (w < 2 && h < 2) return false;
      moveTo(planeAtTarget(r.left + (p[0] + q[0]) / 2, r.top + (p[1] + q[1]) / 2), Math.max(1e-6, st.halfH * Math.max(h / r.height, w / r.width))); return true;
    },
    factor(k) { settleCam(); st.halfH = Math.max(1e-6, st.halfH / k); I().render(); },
    height: () => 2 * goalH(),
    center(p, h) { settleCam(); moveTo(p ? V3of(p) : st.target.clone(), Math.max(1e-6, h / 2)); },
    middle: () => { const t = goalTarget(); return { x: t.x, y: t.y, z: t.z }; },
    full() { syncScene(); return 2 * fitBox(bounds()).h; },
    /* the view as Zoom Previous keeps it */
    state: () => ({ dir: goalDir().toArray(), up: goalUp().toArray(), target: goalTarget().toArray(), halfH: goalH(), view: st.view, persp: st.persp, style: st.style }),
    apply(s) {
      const was = active(); dirAnim = camAnim = anim = null;
      st.dir.fromArray(s.dir); st.up.fromArray(s.up); st.target.fromArray(s.target); st.halfH = s.halfH; st.view = s.view; st.persp = s.persp;
      if (!was || !active()) st.style = s.style;      // the visual style itself is not part of the view, only whether it is a 3D one
      finish();
    },
    leave() { dirAnim = camAnim = anim = null; st.view = 'Top'; st.dir.set(0, 0, 1); st.up.set(0, 1, 0); st.style = '2D Wireframe'; finish(); },
  };
  function updateLabel() {
    if (split) nameViews();
    const el = $('#vpLabel'); if (!el) return;
    const sp = el.querySelectorAll('span');
    if (sp[1]) sp[1].textContent = `[${st.view === 'Custom' ? 'Custom View' : st.view}]`;
    if (sp[2]) sp[2].textContent = `[${st.style}]`;
    if (sp[0]) sp[0].textContent = st.persp ? '[Perspective]' : '[–]';
    if (sp[3]) sp[3].textContent = `[${st.quality === 'standard' ? 'Standard' : 'Enhanced'}]`;
  }

  /* ---------------- scene building ---------------- */
  function colorOf(e) { return srgb(W().colorOf(e)); }
  /* A drawing colour as the renderer needs it: its sRGB output step brightens whatever it is given, so the colour goes in as linear
     light and comes out on screen exactly as the 2D view shows it (without this orange, greys and other mid tones were too pale). */
  const inkCache = new Map();
  function inkHex(hex) { let c = inkCache.get(hex); if (!c) { c = new THREE.Color(hex).convertSRGBToLinear(); inkCache.set(hex, c); } return c; }
  /* a renderer colour back as #rrggbb, rounded (getHexString cuts off, which turned 255 into 254) */
  const hexOf = (r, g, b) => { const f = (c) => Math.round(255 * (c < 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055)).toString(16).padStart(2, '0'); return f(r) + f(g) + f(b); };
  function buildSolidObj(e) {
    const T = THREE, m = Solid3D.world(e);
    const geo = creaseGeometry(m, 30);
    const mesh = new T.Mesh(geo, new T.MeshBasicMaterial());
    const epos = Float32Array.from(Solid3D.edgeSegs(e));
    const eg = new T.BufferGeometry(); eg.setAttribute('position', new T.BufferAttribute(epos, 3));
    const edges = new T.LineSegments(eg, new T.LineBasicMaterial());
    const sil = new T.LineSegments(new T.BufferGeometry(), new T.LineBasicMaterial());
    const grp = new T.Group(); grp.add(mesh, edges, sil);
    geo.computeBoundingBox();
    grp.userData = { id: e.id, e, box: geo.boundingBox.clone(), smooth: smoothEdges(m), m, color: W().colorOf(e), mat: e.material || '', silDir: null };
    mesh.userData.id = e.id;
    applyStyle(grp);
    return grp;
  }
  /* With several views the same solid is shown in several styles: what a style needs is kept (keep), else shaders were built anew at every redraw */
  function dress(o) {
    const u = o.userData, l = u.look === st.style ? null : u.looks && u.looks.get(st.style); if (u.look === st.style) return;
    if (!l) { applyStyle(o, true); return; }
    const [mesh, edges, sil] = o.children; mesh.material = l.material; mesh.visible = l.faces; mesh.castShadow = mesh.receiveShadow = l.shadow;
    for (const e of [edges, sil]) { e.material.color.copy(l.ec); e.material.transparent = l.op < 1; e.material.opacity = l.op; e.visible = l.show; }
    u.look = st.style;
  }
  function applyStyle(o, keep) {
    if (!keep && o.userData.looks) { for (const l of o.userData.looks.values()) if (l.material !== o.children[0].material) l.material.dispose(); o.userData.looks = null; }
    const T = THREE, [mesh, edges, sil] = o.children, ent = o.userData.e, c = colorOf(ent), s = st.style;
    const enh = st.quality === 'enhanced';
    const dark = new T.Color(0x14181d);
    if (!keep) mesh.material.dispose();
    let faces = true, ec = c, showE = true, edgeOp = 1;
    const docMats = W() && W().doc && W().doc.materials ? W().doc.materials : null;
    const renderPresets = window.Render3D && window.Render3D.PRESETS ? window.Render3D.PRESETS : null;
    const rMat = ent.material ? ((docMats && docMats[ent.material]) || (renderPresets && renderPresets[ent.material]) || null) : null;
    const matKey = String(ent.material || '').trim().toLowerCase().replace(/\s+/g, '');
    const pbr = rMat
      ? { metalness: rMat.metalness != null ? rMat.metalness : 0.14, roughness: rMat.roughness != null ? rMat.roughness : 0.42, tint: rMat.color || null, env: rMat.metalness > 0.5 ? 1.25 : 0.95, opacity: rMat.opacity != null ? rMat.opacity : 1 }
      : (MATERIAL_PBR[matKey] || null);
    const isWhite = c.r > 0.92 && c.g > 0.92 && c.b > 0.92;
    if (s === 'Zebra') {
      mesh.material = new T.MeshPhongMaterial({ color: 0xf4f4f4, shininess: 120, specular: 0x888888, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
      mesh.material.onBeforeCompile = (shader) => {
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <common>', '#include <common>\nvarying vec3 vZebraPos;')
          .replace('void main() {', 'void main() {');
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', '#include <common>\nvarying vec3 vZebraPos;')
          .replace('#include <begin_vertex>', '#include <begin_vertex>\nvZebraPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
        shader.fragmentShader = shader.fragmentShader.replace(
          '#include <output_fragment>',
          `float zebraStripe = sin((vZebraPos.x + vZebraPos.y * 0.35 + vZebraPos.z) * 1.6) * 0.5 + 0.5;
           float zebraBand = smoothstep(0.42, 0.58, zebraStripe);
           vec3 zebraCol = mix(vec3(0.05,0.08,0.12), vec3(0.92,0.95,0.98), zebraBand);
           outgoingLight = mix(outgoingLight, zebraCol, 0.78);
           #include <output_fragment>`
        );
      };
      mesh.material.customProgramCacheKey = () => 'zebra';
      ec = dark; showE = true; edgeOp = 0.35;
    } else if (enh && ['Realistic', 'Shaded', 'Shaded with edges', 'Conceptual', 'Shades of Gray'].includes(s)) {
      let rc;
      if (s === 'Shades of Gray') rc = new T.Color(0xb4b4b4);
      else if (s === 'Conceptual') rc = c.clone().lerp(new T.Color(0xf2e6c9), 0.35);
      else if (pbr && pbr.tint && isWhite) rc = new T.Color(pbr.tint);
      else if (isWhite) rc = new T.Color(0xc8d0db);
      else rc = c.clone();
      const op = pbr && pbr.opacity != null ? pbr.opacity : 1;
      mesh.material = new T.MeshStandardMaterial({
        color: rc,
        metalness: pbr ? pbr.metalness : (s === 'Shades of Gray' ? 0.08 : 0.14),
        roughness: pbr ? pbr.roughness : (s === 'Shades of Gray' ? 0.56 : 0.42),
        envMapIntensity: pbr ? pbr.env : 0.95,
        transparent: op < 1, opacity: op,
        polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1,
      });
      if (s === 'Shaded') showE = false;
      else if (s === 'Realistic') { ec = new T.Color(0x1b212a); showE = true; edgeOp = 0.28; }
      else { ec = dark; showE = true; edgeOp = 1; }
    } else {
      switch (s) {
        case 'Hidden': mesh.material = new T.MeshBasicMaterial({ color: BG, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }); break;
        case 'Shaded': mesh.material = new T.MeshPhongMaterial({ color: c, shininess: 40, specular: 0x222222 }); showE = false; break;
        case 'Shaded with edges': mesh.material = new T.MeshPhongMaterial({ color: c, shininess: 40, specular: 0x222222, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }); ec = dark; break;
        case 'Conceptual': mesh.material = new T.MeshLambertMaterial({ color: c.clone().lerp(new T.Color(0xf2e6c9), 0.35), polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }); ec = dark; break;
        case 'Realistic': {
          const rc = isWhite ? new T.Color(0xc8d0db) : c.clone();
          mesh.material = new T.MeshStandardMaterial({ color: rc, metalness: pbr ? pbr.metalness : 0.16, roughness: pbr ? pbr.roughness : 0.44, envMapIntensity: pbr ? pbr.env : 0.9, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
          ec = new T.Color(0x1b212a); showE = true; edgeOp = 0.25;
          break;
        }
        case 'Shades of Gray': mesh.material = new T.MeshLambertMaterial({ color: 0xb4b4b4, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }); ec = dark; break;
        case 'X-ray': mesh.material = new T.MeshPhongMaterial({ color: c, transparent: true, opacity: 0.32, depthWrite: false, side: T.DoubleSide }); break;
        default: faces = false;   // Wireframe, 2D Wireframe
      }
    }
    if (!faces) mesh.material = new T.MeshBasicMaterial({ visible: false });
    else if (o.userData.e.surface || o.userData.e.isMesh) mesh.material.side = T.DoubleSide;   // surfaces have no inside
    mesh.visible = faces;
    mesh.castShadow = enh && faces && s !== 'X-ray' && s !== 'Hidden';
    mesh.receiveShadow = enh && faces && s !== 'X-ray' && s !== 'Hidden';
    edges.material.color.copy(ec); sil.material.color.copy(ec);
    edges.material.transparent = edgeOp < 1; edges.material.opacity = edgeOp;
    sil.material.transparent = edgeOp < 1; sil.material.opacity = edgeOp;
    edges.visible = showE; sil.visible = showE;
    o.userData.silDir = null;
    (o.userData.looks = o.userData.looks || new Map()).set(s, { material: mesh.material, faces, shadow: mesh.castShadow, ec: ec.clone(), op: edgeOp, show: showE }); o.userData.look = s;
  }
  /* non-indexed geometry with normals averaged across creases below `deg` */
  function creaseGeometry(m, deg) {
    const T = THREE, v = m.v, t = m.t, nt = t.length / 3, fn = new Array(nt), inc = new Map();
    for (let f = 0; f < nt; f++) {
      const a = 3 * t[3 * f], b = 3 * t[3 * f + 1], c = 3 * t[3 * f + 2];
      const ux = v[b] - v[a], uy = v[b + 1] - v[a + 1], uz = v[b + 2] - v[a + 2], wx = v[c] - v[a], wy = v[c + 1] - v[a + 1], wz = v[c + 2] - v[a + 2];
      fn[f] = [uy * wz - uz * wy, uz * wx - ux * wz, ux * wy - uy * wx];
      for (let k = 0; k < 3; k++) { const i = t[3 * f + k]; const l = inc.get(i); if (l) l.push(f); else inc.set(i, [f]); }
    }
    const nl = fn.map((n) => { const l = Math.hypot(...n) || 1; return [n[0] / l, n[1] / l, n[2] / l]; });
    const cosT = Math.cos(deg * Math.PI / 180), pos = new Float32Array(nt * 9), nor = new Float32Array(nt * 9);
    for (let f = 0; f < nt; f++) for (let k = 0; k < 3; k++) {
      const i = t[3 * f + k], o = 9 * f + 3 * k;
      pos[o] = v[3 * i]; pos[o + 1] = v[3 * i + 1]; pos[o + 2] = v[3 * i + 2];
      let nx = 0, ny = 0, nz = 0;
      for (const g of inc.get(i)) { const d = nl[f][0] * nl[g][0] + nl[f][1] * nl[g][1] + nl[f][2] * nl[g][2]; if (d >= cosT) { nx += fn[g][0]; ny += fn[g][1]; nz += fn[g][2]; } }
      const l = Math.hypot(nx, ny, nz) || 1; nor[o] = nx / l; nor[o + 1] = ny / l; nor[o + 2] = nz / l;
    }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(pos, 3)); g.setAttribute('normal', new T.BufferAttribute(nor, 3));
    return g;
  }
  /* edges between smooth (non-feature) faces: candidates for silhouettes */
  function smoothEdges(m) {
    const v = m.v, t = m.t, nt = t.length / 3, N = new Float32Array(nt * 3), em = new Map();
    for (let f = 0; f < nt; f++) {
      const a = 3 * t[3 * f], b = 3 * t[3 * f + 1], c = 3 * t[3 * f + 2];
      const ux = v[b] - v[a], uy = v[b + 1] - v[a + 1], uz = v[b + 2] - v[a + 2], wx = v[c] - v[a], wy = v[c + 1] - v[a + 1], wz = v[c + 2] - v[a + 2];
      let nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx; const l = Math.hypot(nx, ny, nz) || 1; N[3 * f] = nx / l; N[3 * f + 1] = ny / l; N[3 * f + 2] = nz / l;
      for (let k = 0; k < 3; k++) { const i = t[3 * f + k], j = t[3 * f + (k + 1) % 3]; const key = i < j ? i * 4194304 + j : j * 4194304 + i; const e = em.get(key); if (e) e.push(f); else em.set(key, [f]); }
    }
    const cos = Math.cos(25 * Math.PI / 180), out = [];
    for (const [key, fs] of em) {
      if (fs.length !== 2) continue;
      const [f, g] = fs, d = N[3 * f] * N[3 * g] + N[3 * f + 1] * N[3 * g + 1] + N[3 * f + 2] * N[3 * g + 2];
      if (d >= cos && d < 0.999999) out.push(Math.floor(key / 4194304), key % 4194304, f, g);
    }
    return { e: out, N };
  }
  function updateSilhouette(o, dir) {
    const u = o.userData;
    if (u.silDir && u.silDir.distanceToSquared(dir) < 1e-8) return;
    u.silDir = dir.clone();
    const { e, N } = u.smooth, v = u.m.v, pos = [];
    for (let k = 0; k < e.length; k += 4) {
      const f = e[k + 2], g = e[k + 3];
      const d1 = N[3 * f] * dir.x + N[3 * f + 1] * dir.y + N[3 * f + 2] * dir.z, d2 = N[3 * g] * dir.x + N[3 * g + 1] * dir.y + N[3 * g + 2] * dir.z;
      if ((d1 > 0) !== (d2 > 0)) { const i = e[k], j = e[k + 1]; pos.push(v[3 * i], v[3 * i + 1], v[3 * i + 2], v[3 * j], v[3 * j + 1], v[3 * j + 2]); }
    }
    const sil = o.children[2]; sil.geometry.dispose();
    sil.geometry = new THREE.BufferGeometry(); sil.geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  }
  function signedArea2(loop) {
    let s = 0;
    for (let i = 0, j = loop.length - 1; i < loop.length; j = i++) s += (loop[j].x + loop[i].x) * (loop[i].y - loop[j].y);
    return s * 0.5;
  }
  function ptInLoop(p, loop) {
    let inside = false;
    for (let i = 0, j = loop.length - 1; i < loop.length; j = i++) {
      const xi = loop[i].x, yi = loop[i].y, xj = loop[j].x, yj = loop[j].y;
      if (((yi > p.y) !== (yj > p.y)) && (p.x < (xj - xi) * (p.y - yi) / ((yj - yi) || 1e-18) + xi)) inside = !inside;
    }
    return inside;
  }
  function addFillMesh(e, pr, col) {
    if (!pr.loops || !pr.loops.length || !THREE.ShapeUtils) return;
    const valid = pr.loops.filter((l) => l && l.length >= 3);
    if (!valid.length) return;
    // Classify loops by nesting depth (even depth = outer, odd depth = hole inside nearest enclosing outer)
    const nL = valid.length;
    const areas = valid.map((l) => Math.abs(signedArea2(l)));
    const parent = new Array(nL).fill(-1);
    const depth = new Array(nL).fill(0);
    for (let i = 0; i < nL; i++) {
      let bestP = -1, bestA = Infinity;
      for (let j = 0; j < nL; j++) {
        if (i === j || areas[j] <= areas[i]) continue;
        if (ptInLoop(valid[i][0], valid[j]) && areas[j] < bestA) { bestA = areas[j]; bestP = j; }
      }
      parent[i] = bestP;
    }
    for (let i = 0; i < nL; i++) {
      let d = 0, p = parent[i];
      while (p >= 0 && d < 32) { d++; p = parent[p]; }
      depth[i] = d;
    }
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const l of valid) for (const q of l) { if (q.x < minX) minX = q.x; if (q.x > maxX) maxX = q.x; if (q.y < minY) minY = q.y; if (q.y > maxY) maxY = q.y; }
    const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2, r = Math.max(1e-6, Math.hypot(maxX - minX, maxY - minY) / 2);
    const gc1 = pr.grad ? new THREE.Color(pr.grad.c1 || '#1e64c8') : null;   // mixed as screen colours, like the 2D gradient
    const gc2 = pr.grad ? new THREE.Color(pr.grad.c2 || '#ffffff') : null;
    const ga = pr.grad ? (pr.grad.angle || 0) : 0, gdx = Math.cos(ga), gdy = Math.sin(ga);
    const vcolAt = (q) => {
      if (!pr.grad) return col;
      const t = pr.grad.type === 'radial'
        ? Math.min(1, Math.hypot(q.x - cx, q.y - cy) / r)
        : Math.max(0, Math.min(1, 0.5 + ((q.x - cx) * gdx + (q.y - cy) * gdy) / (2 * r)));
      return gc1.clone().lerp(gc2, t).convertSRGBToLinear();
    };
    const tgtPos = pr.mask ? maskPos : fillPos;
    const tgtCol = pr.mask ? maskCol : fillCol;
    const maskC = pr.mask ? srgb(BG) : null;
    for (let i = 0; i < nL; i++) {
      if (depth[i] % 2 !== 0) continue;
      const holeLoops = [];
      for (let j = 0; j < nL; j++) if (parent[j] === i && depth[j] === depth[i] + 1) holeLoops.push(valid[j]);
      const outer = valid[i].map((q) => new THREE.Vector2(q.x, q.y));
      const holes = holeLoops.map((l) => l.map((q) => new THREE.Vector2(q.x, q.y)));
      let tris;
      try { tris = THREE.ShapeUtils.triangulateShape(outer, holes); } catch (er) { continue; }
      if (!tris || !tris.length) continue;
      const flat = holeLoops.length ? [...valid[i], ...holeLoops.flat()] : valid[i];
      for (const tri of tris) {
        for (const idx of tri) {
          const q = flat[idx], w = pt3(e, q);
          tgtPos.push(w.x, w.y, w.z);
          const vc = pr.mask ? maskC : vcolAt(q);
          tgtCol.push(vc.r, vc.g, vc.b);
        }
      }
    }
  }
  let fillPos = [], fillCol = [], maskPos = [], maskCol = [], ptDots = [], ptDotCols = [];
  function flushFills() {
    if (fillPos.length) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(fillPos, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(fillCol, 3));
      const mat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, toneMapped: false, polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 2 });
      const m = new THREE.Mesh(g, mat);
      m.renderOrder = -2; m.userData.fills = true;
      gFills.add(m);
    }
    if (maskPos.length) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(maskPos, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(maskCol, 3));
      const mat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, toneMapped: false, depthWrite: false, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
      const m = new THREE.Mesh(g, mat);
      m.renderOrder = -1; m.userData.mask = true;
      gFills.add(m);
    }
    if (ptDots.length) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(ptDots, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(ptDotCols, 3));
      const mat = new THREE.PointsMaterial({ size: 2.5, sizeAttenuation: false, vertexColors: true, toneMapped: false });
      const pts = new THREE.Points(g, mat);
      pts.renderOrder = 1; pts.userData.dots = true;
      gFills.add(pts);
    }
    fillPos = []; fillCol = []; maskPos = []; maskCol = []; ptDots = []; ptDotCols = [];
  }
  function addImageQuad(e) {
    if (!e.src || !e.w || !e.h) return;
    let tex = imgTexCache.get(e.src);
    if (!tex) {
      const img = new Image();
      tex = new THREE.Texture(img);
      tex.encoding = THREE.sRGBEncoding;
      img.onload = () => { tex.needsUpdate = true; I().render(); };
      img.src = e.src;
      imgTexCache.set(e.src, tex);
    }
    const co = Math.cos(e.rot || 0), si = Math.sin(e.rot || 0);
    const corners = [[0, 0], [e.w, 0], [e.w, e.h], [0, e.h]].map(([x, y]) => pt3(e, { x: e.x + x * co - y * si, y: e.y + x * si + y * co }));
    const pos = [
      corners[0].x, corners[0].y, corners[0].z, corners[1].x, corners[1].y, corners[1].z, corners[2].x, corners[2].y, corners[2].z,
      corners[0].x, corners[0].y, corners[0].z, corners[2].x, corners[2].y, corners[2].z, corners[3].x, corners[3].y, corners[3].z,
    ];
    const uv = [0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1];
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    const op = Math.max(0, 1 - (e.fade || 0) / 100);
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide, toneMapped: false, transparent: op < 1, opacity: op, polygonOffset: true, polygonOffsetFactor: 3 }));
    m.renderOrder = -3; m.userData.image = true;
    gFills.add(m);
  }
  /* Linetypes: the dash pattern of an entity in drawing units (as the 2D view uses it), or null for a continuous line */
  function patternOf(ent) {
    try {
      if (!ent || ent.type === 'dim' || ent.type === 'text') return null;
      const w = W(), lay = w.layerOf ? w.layerOf(ent.layer) : null;
      const name = ent.lt || (lay && lay.lt) || 'CONTINUOUS';
      const def = typeof LINETYPES !== 'undefined' ? LINETYPES[String(name).toUpperCase()] : null;
      if (!def || !def.pat || !def.pat.length) return null;
      const k = ((w.S && w.S.ltScale) || 1) * (ent.ltScale > 0 ? ent.ltScale : 1);
      return { pat: def.pat, k };
    } catch (er) { return null; }
  }
  /* line thickness in screen pixels with the lineweight display on, by the same rule as the 2D view (1 = an ordinary thin line) */
  function widthOf(ent) {
    const w = W(); if (!w.S || !w.S.lwt) return 1;
    const lay = w.layerOf ? w.layerOf(ent.layer) : null;
    const lw = ent.lw != null ? ent.lw : lay && lay.lw != null ? lay.lw : 0.25;
    return Math.max(1, Math.min(12, lw * 4));
  }
  /* ---------- dashed and wide lines ----------
     Thin continuous lines are plain GL lines. A line with a linetype or a thickness goes through a small shader: thickness is
     a screen-space quad per segment (GL lines are always 1 px), dashes are cut per pixel from the distance along the line, so
     zooming costs nothing and the dash pattern keeps the drawing-unit lengths and the "too fine: draw it solid" rule of 2D. */
  const DASH_FRAG = `
    uniform float uN; uniform float uT; uniform float uP[8];
    varying vec3 vC; varying float vD; varying vec2 vQ; varying float vL; varying float vHW;
    void main() {
      if (vHW > 0.75) {   // round ends, so corners of wide polylines close
        if (vQ.x < 0.0 && length(vQ) > vHW) discard;
        if (vQ.x > vL && length(vec2(vQ.x - vL, vQ.y)) > vHW) discard;
      }
      if (uN > 0.5) {
        float d = mod(max(vD, 0.0), uT), a = 0.0; bool on = true;
        for (int i = 0; i < 8; i++) { if (float(i) >= uN) break; a += uP[i]; if (d < a) break; on = !on; }
        if (!on) discard;
      }
      gl_FragColor = vec4(vC, 1.0);
      #include <encodings_fragment>
    }`;
  const THIN_VERT = `
    attribute vec3 color; attribute float dist;
    varying vec3 vC; varying float vD; varying vec2 vQ; varying float vL; varying float vHW;
    void main() { vC = color; vD = dist; vQ = vec2(0.0); vL = 0.0; vHW = 0.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
  const WIDE_VERT = `
    attribute vec3 iA; attribute vec3 iB; attribute vec3 iC; attribute vec2 iD; attribute float iW;
    uniform vec2 uRes;
    varying vec3 vC; varying float vD; varying vec2 vQ; varying float vL; varying float vHW;
    void main() {
      vC = iC;
      mat4 M = projectionMatrix * modelViewMatrix;
      vec4 a = M * vec4(iA, 1.0), b = M * vec4(iB, 1.0); vec2 dd = iD;
      const float E = 1e-4;
      if (a.w < E && b.w < E) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
      if (a.w < E) { float t = (E - a.w) / (b.w - a.w); a = mix(a, b, t); dd.x = mix(dd.x, dd.y, t); }
      else if (b.w < E) { float t = (E - b.w) / (a.w - b.w); b = mix(b, a, t); dd.y = mix(dd.y, dd.x, t); }
      vec2 h = 0.5 * uRes, sa = a.xy / a.w * h, sb = b.xy / b.w * h, d = sb - sa;
      float L = length(d), hw = 0.5 * iW, ex = iW > 1.5 ? hw : 0.0;
      vec2 u = L > 1e-5 ? d / L : vec2(1.0, 0.0), n = vec2(-u.y, u.x);
      bool st = position.x < 0.5;
      float al = st ? -ex : L + ex;
      vQ = vec2(al, position.y * hw); vL = L; vHW = hw;
      vD = dd.x + (L > 1e-5 ? al / L : 0.0) * (dd.y - dd.x);
      vec2 p = sa + u * al + n * position.y * hw;
      float z = st ? a.z / a.w : b.z / b.w;
      gl_Position = vec4(p / h, z, 1.0);
    }`;
  const lineMats = new Set();
  function lineMaterial(lp, wide, opt = {}) {
    const m = new THREE.ShaderMaterial({ vertexShader: wide ? WIDE_VERT : THIN_VERT, fragmentShader: DASH_FRAG, toneMapped: false, side: THREE.DoubleSide,
      depthTest: opt.depthTest !== false, depthWrite: opt.depthTest !== false,
      uniforms: { uN: { value: 0 }, uT: { value: 1 }, uP: { value: new Array(8).fill(0) }, uRes: { value: new THREE.Vector2(1, 1) } } });
    m.userData.lp = lp || null;
    lineMats.add(m); m.addEventListener('dispose', () => lineMats.delete(m));
    return m;
  }
  /* pos: 6 numbers per segment, col: 3 per segment, dist: 2 per segment, w: 1 per segment (or one number for all) */
  function lineObject(g, lp, wide, opt) {
    const n = g.pos.length / 6; let geo, o;
    if (wide) {
      geo = new THREE.InstancedBufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0]), 3));
      geo.setIndex([0, 1, 2, 0, 2, 3]);
      const ib = new THREE.InstancedInterleavedBuffer(new Float32Array(g.pos), 6);
      geo.setAttribute('iA', new THREE.InterleavedBufferAttribute(ib, 3, 0)); geo.setAttribute('iB', new THREE.InterleavedBufferAttribute(ib, 3, 3));
      geo.setAttribute('iC', new THREE.InstancedBufferAttribute(new Float32Array(g.col), 3));
      geo.setAttribute('iD', new THREE.InstancedBufferAttribute(g.dist ? new Float32Array(g.dist) : new Float32Array(2 * n), 2));
      geo.setAttribute('iW', new THREE.InstancedBufferAttribute(typeof g.w === 'number' ? new Float32Array(n).fill(g.w) : new Float32Array(g.w), 1));
      geo.instanceCount = n;
      o = new THREE.Mesh(geo, lineMaterial(lp, true, opt));
    } else {
      geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(g.pos, 3));
      const c2 = new Float32Array(6 * n); for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) c2[6 * i + j] = c2[6 * i + 3 + j] = g.col[3 * i + j];
      geo.setAttribute('color', new THREE.BufferAttribute(c2, 3));
      geo.setAttribute('dist', new THREE.Float32BufferAttribute(g.dist, 1));
      o = new THREE.LineSegments(geo, lineMaterial(lp, false, opt));
    }
    o.frustumCulled = false; o.userData.line = { lp: lp || null, wide: !!wide, n };
    return o;
  }
  /* once per frame: the dash lengths at the present zoom */
  function updateLineMats() {
    if (!lineMats.size) return;
    const r = rects().cv, ppu = r.height / (2 * st.halfH);
    for (const m of lineMats) {
      const u = m.uniforms, lp = m.userData.lp; u.uRes.value.set(r.width, r.height);
      u.uN.value = 0;
      if (!lp || lp.pat.length > 8) continue;
      let sum = 0; const px = lp.pat.map((v) => { const q = Math.max(1, Math.abs(v) * lp.k * ppu); sum += q; return q; });
      if (sum < 6) continue;      // too fine to see: a solid line, as in 2D
      for (let i = 0; i < 8; i++) u.uP.value[i] = i < px.length ? px[i] / ppu : 0;
      u.uT.value = sum / ppu; u.uN.value = px.length;
    }
  }
  function syncScene() {
    const api = W().api, S = W().S || {};
    const visLayer = (lName) => { const l = W().layerOf ? W().layerOf(lName) : null; return !l || (l.visible !== false && !l.frozen); };
    const proxies = (I().proxyEnts ? I().proxyEnts() : []).filter((e) => e && visLayer(e.layer));
    const ents = api.visibleEntities();
    const all2d = proxies.length ? [...proxies, ...ents] : ents;
    /* dimensions in front of a shaded solid get a thin dark outline: white lines on a light face could not be seen */
    const halo = (split ? split.panes.some((p, i) => !(i === split.act ? st : p).style.includes('Wireframe')) : !st.style.includes('Wireframe')) && ents.some((e) => e.type === 'solid');
    const tok = [I().sceneToken ? I().sceneToken() : '', (W().doc && W().doc.annoScale) || 1, S.attDisp || 'Normal', S.pdmode || 0, S.pdsize || 0, S.wipeoutFrame ? 1 : 0, S.ltScale || 1, S.lwt ? 1 : 0, halo ? 1 : 0, proxies.length].join('|');
    let changed = all2d.length !== lastEnts.length || tok !== lastSceneTok;
    if (!changed) for (let i = 0; i < all2d.length; i++) if (all2d[i] !== lastEnts[i]) { changed = true; break; }
    if (!changed) return false;
    lastEnts = all2d.slice();
    lastSceneTok = tok;
    const keep = new Set();
    for (const e of ents) if (e.type === 'solid') {
      let o = objCache.get(e);
      const col = W().colorOf(e), mat = e.material || '';
      if (o && (o.userData.color !== col || o.userData.mat !== mat)) { o.userData.color = col; o.userData.mat = mat; applyStyle(o); }
      if (!o) { o = buildSolidObj(e); objCache.set(e, o); }
      keep.add(o);
      if (o.parent !== gSolids) gSolids.add(o);
    }
    for (const o of gSolids.children.slice()) if (!keep.has(o)) { gSolids.remove(o); disposeObject(o); objCache.delete(o.userData.e); }
    fillPos = []; fillCol = []; maskPos = []; maskCol = []; ptDots = []; ptDotCols = [];
    while (gFills.children.length) { const c = gFills.children.pop(); disposeObject(c); }
    // 2D geometry (with optional 3D plane), fills, images, proxies, blocks (recursive), poly3d, and helixes
    const pos = [], col = [], ids = []; textBoxes = []; snapPts = [];     // every segment (picking, highlights): 6 numbers, one colour, one id
    const tPos = [], tCol = [], groups = new Map();                          // what is drawn: thin continuous lines, and dashed / wide ones by pattern
    const haloG = { pos: [], col: [], w: 3.6 }, note = { on: false };
    const groupFor = (lp, wide) => { const k = (lp ? lp.pat.join(',') + '*' + lp.k : '') + (wide ? '|w' : '') + (note.on ? '|n' : ''); let g = groups.get(k); if (!g) { g = { lp, wide, note: note.on, pos: [], col: [], dist: [], w: [] }; groups.set(k, g); } return g; };
    const bgInk = srgb(BG), noteFill = { pos: [], col: [] };
    const primColour = (q) => { if (!q.color) return null; let k = primCols.get(q.color); if (k === undefined) { try { k = srgb(q.color); } catch (er) { k = null; } primCols.set(q.color, k); } return k; };
    const emitEnt = (ent, E, rootId, depth) => {
      if (!ent || depth > 8 || ent.type === 'solid') return;
      const c = colorOf(ent);
      const dash = patternOf(ent), wd = widthOf(ent), wide = wd > 1.01, grp = dash || wide || note.on ? groupFor(dash, wide) : null;
      /* one segment; d0: how far along its polyline it starts (the dashes run on from segment to segment). Returns where it ends. */
      const add = (a, b, cc, d0 = 0, thin = false) => {
        const k = cc || c, az = a.z || 0, bz = b.z || 0, g = thin ? null : grp;
        pos.push(a.x, a.y, az, b.x, b.y, bz); col.push(k.r, k.g, k.b); ids.push(rootId);
        if (!g) { tPos.push(a.x, a.y, az, b.x, b.y, bz); tCol.push(k.r, k.g, k.b, k.r, k.g, k.b); return 0; }
        const d1 = d0 + Math.hypot(b.x - a.x, b.y - a.y, bz - az);
        g.pos.push(a.x, a.y, az, b.x, b.y, bz); g.col.push(k.r, k.g, k.b); g.dist.push(d0, d1); g.w.push(wd);
        if (note.on) { haloG.pos.push(a.x, a.y, az, b.x, b.y, bz); haloG.col.push(bgInk.r, bgInk.g, bgInk.b); haloG.w = Math.max(haloG.w, wide ? wd + 2.6 : 0); }
        return d1;
      };
      if (ent.type === 'helix') {
        let p = Solid3D.helixPath(ent); if (E && E !== ent && Ent.hasPlane(E)) p = p.map((q) => A3(Ent.spaceOf(E.plane, { x: q[0], y: q[1], z: q[2] })));
        if (p.length) {
          snapPts.push([p[0][0], p[0][1], p[0][2], 'end'], [p[p.length - 1][0], p[p.length - 1][1], p[p.length - 1][2], 'end'], [ent.cx, ent.cy, ent.z || 0, 'cen']);
          if (p.length > 2) { const pm = p[Math.floor(p.length / 2)]; snapPts.push([pm[0], pm[1], pm[2], 'mid']); }
        }
        let hd = 0; for (let i = 0; i < p.length - 1; i++) hd = add({ x: p[i][0], y: p[i][1], z: p[i][2] }, { x: p[i + 1][0], y: p[i + 1][1], z: p[i + 1][2] }, null, hd);
        return;
      }
      if (ent.type === 'poly3d' && Array.isArray(ent.pts)) {
        const ps = E && E !== ent && Ent.hasPlane(E) ? ent.pts.map((q) => Ent.spaceOf(E.plane, q)) : ent.pts; let pd = 0;
        for (let i = 0; i < ps.length - (ent.closed ? 0 : 1); i++) {
          const a = ps[i], b = ps[(i + 1) % ps.length];
          if (!a || !b) continue;
          pd = add({ x: a.x, y: a.y, z: a.z || 0 }, { x: b.x, y: b.y, z: b.z || 0 }, null, pd);
          if (snapPts.length < 40000) {
            snapPts.push([a.x, a.y, a.z || 0, 'end']);
            snapPts.push([(a.x + b.x) / 2, (a.y + b.y) / 2, ((a.z || 0) + (b.z || 0)) / 2, 'mid']);
          }
        }
        if (!ent.closed && ps.length && snapPts.length < 40000) { const z = ps[ps.length - 1]; snapPts.push([z.x, z.y, z.z || 0, 'end']); }
        return;
      }
      if (ent.type === 'image') {
        addImageQuad(E && E !== ent && E.plane ? { ...ent, plane: E.plane } : ent);
        return;
      }
      const pic = ent.type === 'dim' && ent._pic ? Ent.dimPicture(ent) : null;
      const src = pic || (ent.type === 'insert' ? ent : null);
      if (src) {
        let kids = [];
        try { kids = Ent.children(src) || []; } catch (er) { return; }
        for (const k of kids) {
          if (!k || !visLayer(k.layer)) continue;
          emitEnt(k, k.plane || k.z ? { plane: Ent.planeIn(E && Ent.hasPlane(E) ? E.plane : null, k) } : E === ent ? { plane: E.plane } : E, rootId, depth + 1);
        }
        return;
      }
      let pr;
      try { pr = Ent.prims(ent); } catch (er) { return; }
      const addPoly = (pl, qc) => {
        if (!pl || pl.length < 2) return;
        let d = 0, p0 = pt3(E, pl[0]);
        for (let i = 1; i < pl.length; i++) { const p1 = pt3(E, pl[i]); d = add(p0, p1, qc, d); p0 = p1; }
      };
      for (const q of pr) {
        if (q.k === 'text') { if (rootId != null) try { textBoxes.push({ id: rootId, poly: Ent.textRect(q).map((w) => pt3(E, w)) }); } catch (er) {} continue; }
        const qc = primColour(q);
        if (q.k === 'fill') { addFillMesh(E, q, qc || c); continue; }
        if (q.k === 'circ' && q.px) {
          const w = pt3(E, q.c), kk = qc || c;
          ptDots.push(w.x, w.y, w.z || 0); ptDotCols.push(kk.r, kk.g, kk.b);
          continue;
        }
        if (q.k === 'tri' && q.pts && q.pts.length >= 3) {
          const kk = qc || c;
          const w0 = pt3(E, q.pts[0]);
          for (let i = 1; i < q.pts.length - 1; i++) {
            const w1 = pt3(E, q.pts[i]), w2 = pt3(E, q.pts[i + 1]);
            fillPos.push(w0.x, w0.y, w0.z || 0, w1.x, w1.y, w1.z || 0, w2.x, w2.y, w2.z || 0);
            fillCol.push(kk.r, kk.g, kk.b, kk.r, kk.g, kk.b, kk.r, kk.g, kk.b);
          }
          if (ent.type !== 'trace2d') {
            for (const pl of Ent.tessAll(q)) addPoly(pl, qc);
          }
          continue;
        }
        for (const pl of Ent.tessAll(q)) addPoly(pl, qc);
      }
    };
    for (const e of all2d) {
      if (e.type === 'solid') continue;
      // an array with levels (or an insert with an elevation) is drawn once per level plane
      const lvl = e.type === 'insert' && (e.z || (e.arr && (e.arr.levels | 0) > 1)) && Ent.arrLevelPlanes ? Ent.arrLevelPlanes(e) : null;
      for (const lp of lvl || [undefined]) {
        const E = lp === undefined ? e : { plane: lp };
        note.on = halo && (e.type === 'dim' || e.type === 'leader'); if (note.on) [fillPos, fillCol, noteFill.pos, noteFill.col] = [noteFill.pos, noteFill.col, fillPos, fillCol];
        emitEnt(e, E, e.id != null ? e.id : null, 0);
        if (note.on) [fillPos, fillCol, noteFill.pos, noteFill.col] = [noteFill.pos, noteFill.col, fillPos, fillCol];
        note.on = false;
        if (e.type !== 'helix' && e.type !== 'poly3d' && snapPts.length < 40000) try { for (const s of Ent.snaps(e)) {
          // snaps of an entity with a plane are already 3D: shift them to the level; others go onto the level plane
          const w = !lp ? s : Ent.hasPlane(e) ? { x: s.x + lp.o.x - e.plane.o.x, y: s.y + lp.o.y - e.plane.o.y, z: (s.z || 0) + (lp.o.z || 0) - (e.plane.o.z || 0) } : Ent.spaceOf(lp, s);
          snapPts.push([w.x, w.y, w.z || 0, s.k]);
        } } catch (er) { /* ignore */ }
      }
    }
    flushFills();
    for (const o of gSolids.children) {
      const room = 60000 - snapPts.length;
      if (room > 0) for (const q of solidEdges(o.userData.e).snaps.slice(0, room)) snapPts.push(q);
      for (const c of Solid3D.centers(o.userData.e)) snapPts.push([c[0], c[1], c[2], 'cen']);
    }
    while (g2d.children.length) disposeObject(g2d.children.pop());
    for (const gr of groups.values()) { const o = lineObject(gr, gr.lp, gr.wide); if (gr.note) o.renderOrder = 3; g2d.add(o); }
    if (haloG.pos.length) { const o = lineObject(haloG, null, true); o.material.depthWrite = false; o.renderOrder = 2; o.userData.line = null; o.userData.halo = true; g2d.add(o); }
    if (noteFill.pos.length) {      // their arrowheads, over the outline
      const ng = new THREE.BufferGeometry(); ng.setAttribute('position', new THREE.Float32BufferAttribute(noteFill.pos, 3)); ng.setAttribute('color', new THREE.Float32BufferAttribute(noteFill.col, 3));
      const nm = new THREE.Mesh(ng, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, toneMapped: false })); nm.renderOrder = 3; g2d.add(nm);
    }
    if (split && halo && pos.length) {      // looked at straight, what is drawn lies over the solids: a dark edge keeps a white line readable on a light face
      const n = pos.length / 6, col3 = new Array(3 * n); for (let i = 0; i < n; i++) { col3[3 * i] = bgInk.r; col3[3 * i + 1] = bgInk.g; col3[3 * i + 2] = bgInk.b; }
      const o = lineObject({ pos, col: col3, w: 3.4 }, null, true); o.material.depthWrite = false; o.renderOrder = 1; o.userData.line = null; o.userData.halo = o.userData.over = true; g2d.add(o);
    }
    lastSelOnly = lastHoverOnly = null;      // highlights are copies of these segments: rebuild them too, or they stay where the object was
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(tPos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(tCol, 3));
    lines2d = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ toneMapped: false, vertexColors: true })); if (split) for (const o of [...g2d.children, lines2d]) if (!o.userData.halo) o.renderOrder = 3; g2d.add(lines2d);
    seg2d = Float64Array.from(pos); segIds = ids; segCol = col;
    const b = bounds(); sceneR = b.isEmpty() ? 100 : Math.max(1, b.getSize(new THREE.Vector3()).length());
    return true;
  }
  /* segment numbers of each object, built once per scene: highlighting N selected objects scanned every segment N times */
  let segIndex = null, segIndexFor = null;
  const primCols = new Map();
  function segsOf(id) {
    if (segIndexFor !== segIds) {
      segIndexFor = segIds; segIndex = new Map();
      for (let k = 0; k < segIds.length; k++) { const a = segIndex.get(segIds[k]); if (a) a.push(k); else segIndex.set(segIds[k], [k]); }
    }
    return segIndex.get(id);
  }
  /* Selection and hover highlights: every selected object goes into ONE pair of line objects (a hundred selected objects used to
     mean two hundred draw calls and materials), and the selection is rebuilt only when it changes, not on every hover change. */
  const clearGroup = (gg) => { while (gg.children.length) disposeObject(gg.children.pop()); };
  /* the segments of some objects, for a highlight; own: keep each object's own colour  */
  function collectSegs(ids, own) {
    const g = { pos: [], col: [], w: 1 };
    for (const id of ids) {
      const o = gSolids.children.find((x) => x.userData.id === id);
      if (o) {
        for (const ch of [o.children[1], o.children[2]]) { const at = ch && ch.geometry.attributes.position; if (at) for (const x of at.array) g.pos.push(x); }
        while (g.col.length < g.pos.length / 2) g.col.push(0.347, 0.631, 1);
        continue;
      }
      const ks = segsOf(id); if (!ks) continue;
      for (const n of ks) {
        for (let j = 0; j < 6; j++) g.pos.push(seg2d[6 * n + j]);
        if (own) g.col.push(segCol[3 * n], segCol[3 * n + 1], segCol[3 * n + 2]); else g.col.push(0, 0, 0);
      }
    }
    return g;
  }
  /* Selection: wide blue lines in the scene (with a faint copy through solids), rebuilt when the selection or the drawing changes. */
  function syncSelection() {
    const sel = W().selection, selKey = [...sel].join(',');
    if (selKey !== lastSelOnly) {
      lastSelOnly = selKey; lastSelKey = selKey; lastHoverOnly = null;
      clearGroup(gSel);
      const g = collectSegs(sel, false);
      if (g.pos.length) {
        const blue = inkHex(0x4da3ff); g.col = []; for (let i = 0; i < g.pos.length / 6; i++) g.col.push(blue.r, blue.g, blue.b);
        g.w = 2.4;
        const front = lineObject(g, null, true); front.renderOrder = 5; gSel.add(front);
        if (gSolids.children.length) {
          const back = new THREE.BufferGeometry(); back.setAttribute('position', new THREE.Float32BufferAttribute(g.pos, 3));
          gSel.add(new THREE.LineSegments(back, new THREE.LineBasicMaterial({ toneMapped: false, color: blue, depthTest: false, transparent: true, opacity: 0.25 })));
        }
      }
    }
    syncHover();
  }
  /* The object under the pointer: thicker, in its own colour, like the 2D view. It is drawn on the cursor's own 2D canvas, so moving
     over a crowded drawing redraws no WebGL layer at all. The projected outline is kept while the camera stands still. */
  let hoverPaths = null, hoverPathKey = '', hoverFor = null;
  function syncHover() {
    const key = hoverId && !W().selection.has(hoverId) ? hoverId : '';
    lastHoverOnly = key;
    if (window.Dim3DOverlay && Dim3DOverlay.mark) Dim3DOverlay.mark(W().selection, key);
  }
  function drawHover(x) {
    if (hoverEdge && !interacting) {      // the edge a dimension command would take
      x.strokeStyle = '#4da3ff'; x.lineWidth = 3; x.setLineDash([]); x.beginPath();
      for (let i = 0; i + 1 < hoverEdge.poly.length; i += 2) { const a = toScreen(hoverEdge.poly[i]), b = toScreen(hoverEdge.poly[i + 1]); x.moveTo(a[0], a[1]); x.lineTo(b[0], b[1]); }
      x.stroke(); return;
    }
    if (!lastHoverOnly || interacting || hoverId !== lastHoverOnly) return;
    const key = lastHoverOnly + '|' + viewKey();
    if (key !== hoverPathKey || hoverFor !== segIds) {
      hoverPathKey = key; hoverFor = segIds; hoverPaths = new Map();
      const g = collectSegs([lastHoverOnly], true), r = rects().cv, c = cam(), va = new THREE.Vector3(), vb = new THREE.Vector3();
      c.updateMatrixWorld(); c.matrixWorldInverse.copy(c.matrixWorld).invert();
      const M = new THREE.Matrix4().multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse);
      for (let i = 0, n = g.pos.length / 6; i < n; i++) {
        const o = 6 * i; va.set(g.pos[o], g.pos[o + 1], g.pos[o + 2]).applyMatrix4(M); vb.set(g.pos[o + 3], g.pos[o + 4], g.pos[o + 5]).applyMatrix4(M);
        if (va.z < -1 || va.z > 1 || vb.z < -1 || vb.z > 1) continue;
        const h = '#' + hexOf(g.col[3 * i], g.col[3 * i + 1], g.col[3 * i + 2]);
        let p = hoverPaths.get(h); if (!p) { p = new Path2D(); hoverPaths.set(h, p); }
        p.moveTo((va.x + 1) / 2 * r.width, (1 - va.y) / 2 * r.height); p.lineTo((vb.x + 1) / 2 * r.width, (1 - vb.y) / 2 * r.height);
      }
    }
    x.lineWidth = 2.6; x.lineCap = 'round'; x.setLineDash([]);
    for (const [h, p] of hoverPaths) { x.strokeStyle = h; x.stroke(p); }
    x.lineCap = 'butt';
  }
  /* Working-plane grid: covers the whole viewport, minor lines every 1/2/5×10ⁿ units (at least ~12 px apart),
     stronger major lines, the plane's two axes in their world-axis colours (X red, Y green, Z blue),
     and a soft fade toward the edge of the grid so it never ends in a hard border. Rebuilt only when it changes. */
  let gridKey = '', gridHas = null;
  let gridBuilds = 0;
  function syncGrid() {
    const S = W().S;
    if (!S.grid) { gridKey = ''; clearGrid(); return; }
    const vr = rects().vp, Hpx = Math.max(1, vr.height), asp = vr.width / Hpx;
    const wp = workingPlane();
    const ox = wp ? wp.o.x : 0, oy = wp ? wp.o.y : 0, oz = wp ? wp.o.z : 0;
    const ax = wp ? wp.x : V(1, 0, 0), ay = wp ? wp.y : V(0, 1, 0);
    const nrm = planeNormal(wp);
    // how face-on the plane is: an oblique plane needs a larger grid to reach the screen edges
    const facing = Math.max(0.2, Math.abs(nrm.x * st.dir.x + nrm.y * st.dir.y + nrm.z * st.dir.z));
    const halfW = st.halfH * asp;
    let R = Math.hypot(halfW, st.halfH) * 1.15 / facing;
    if (st.persp) R *= 3;
    // minor spacing: smallest 1/2/5 × 10ⁿ that is at least 16 px on screen (measured across the foreshortened direction)
    const pxPerUnit = Hpx / (2 * st.halfH) * Math.max(0.4, facing);
    const raw = 16 / pxPerUnit, e10 = Math.pow(10, Math.floor(Math.log10(raw)));
    let mant = [1, 2, 5, 10].find((m) => m * e10 >= raw), minor = mant * e10;
    if (mant === 10) { mant = 1; }
    let majorK = mant === 5 ? 10 : 5;            // 1 → every 5, 2 → every 5 (=10), 5 → every 10 (=50)
    const MAXL = 260;                              // lines per direction
    while (R / minor > MAXL) { minor *= majorK; majorK = 5; }
    const major = minor * majorK;
    /* The grid is built a bit larger than the screen, in steps of doubling size, so zooming does not rebuild it (and recompile
       its materials) on every wheel notch. */
    const need = R;
    R = major * Math.pow(2, Math.ceil(Math.log2(Math.max(1e-9, R / major))));
    const dx = st.target.x - ox, dy = st.target.y - oy, dz = st.target.z - oz;
    const cu = Math.round((dx * ax.x + dy * ax.y + dz * ax.z) / major) * major;
    const cv = Math.round((dx * ay.x + dy * ay.y + dz * ay.z) / major) * major;
    const key = [minor, major, cu, cv, Math.round(R / major), ox, oy, oz, ax.x, ax.y, ax.z, ay.x, ay.y, ay.z, scene.background && scene.background.getHex()].join('|');
    if (key === gridKey && gGrid.children.length) return;
    /* the grid that is there still covers the view with a sensible spacing: keep it. Without this margin a zoom that goes back and forth
       around a change of spacing rebuilt the grid on every notch. */
    const pk = [ox, oy, oz, ax.x, ax.y, ax.z, ay.x, ay.y, ay.z, scene.background && scene.background.getHex()].join('|');
    if (gridKey && gridHas && gGrid.children.length && gridHas.pk === pk && gridHas.minor >= 0.8 * raw && gridHas.minor <= 3.2 * raw && gridHas.half <= 8 * need
      && Math.hypot(dx * ax.x + dy * ax.y + dz * ax.z - gridHas.cu, dx * ay.x + dy * ay.y + dz * ay.z - gridHas.cv) + need <= gridHas.half) return;
    gridHas = { pk, minor, cu, cv, half: Math.ceil(R / minor) * minor };
    gridKey = key; gridBuilds++;
    clearGrid();

    const bg = scene.background ? scene.background.clone() : new THREE.Color(BG);
    const lum = 0.299 * bg.r + 0.587 * bg.g + 0.114 * bg.b, ink = new THREE.Color(lum > 0.5 ? 0x000000 : 0xffffff);
    const cMinor = bg.clone().lerp(ink, lum > 0.5 ? 0.08 : 0.065), cMajor = bg.clone().lerp(ink, lum > 0.5 ? 0.22 : 0.18);
    const worldAxisColor = (a) => {   // the world axis a plane direction runs along
      const m = Math.max(Math.abs(a.x), Math.abs(a.y), Math.abs(a.z));
      const hex = m === Math.abs(a.x) ? 0xc0504a : m === Math.abs(a.y) ? 0x5aa14f : 0x4a7fd0;
      return bg.clone().lerp(new THREE.Color(hex), 0.85);
    };
    const cAxU = worldAxisColor(ax), cAxV = worldAxisColor(ay);
    const n = Math.ceil(R / minor), half = n * minor;
    const fade0 = half * 0.55;
    const mapP = (u, v) => [ox + u * ax.x + v * ay.x, oy + u * ax.y + v * ay.y, oz + u * ax.z + v * ay.z];
    const buckets = new Map();   // one geometry per colour class, faded vertex colours
    const pushLine = (cls, base, u0, v0, u1, v1) => {
      let b = buckets.get(cls); if (!b) { b = { pos: [], col: [] }; buckets.set(cls, b); }
      const SEG = 12;
      for (let k = 0; k < SEG; k++) {
        for (const t of [k / SEG, (k + 1) / SEG]) {
          const u = u0 + (u1 - u0) * t, v = v0 + (v1 - v0) * t;
          const d = Math.hypot(u - cu, v - cv);
          const f = d <= fade0 ? 0 : Math.min(1, (d - fade0) / (half - fade0));
          const w = f * f * (3 - 2 * f);   // smoothstep
          const c = base.clone().lerp(bg, w).convertSRGBToLinear();   // mixed as screen colours; the renderer's sRGB output turns them back
          b.pos.push(...mapP(u, v)); b.col.push(c.r, c.g, c.b);
        }
      }
    };
    const iu0 = Math.round(cu / minor), iv0 = Math.round(cv / minor), mk = Math.round(major / minor);
    for (let i = -n; i <= n; i++) {
      const u = (iu0 + i) * minor, v = (iv0 + i) * minor;
      const uIdx = iu0 + i, vIdx = iv0 + i;
      // lines of constant u (run along v)
      if (uIdx === 0) pushLine('axV', cAxV, u, cv - half, u, cv + half);
      else pushLine(uIdx % mk === 0 ? 'major' : 'minor', uIdx % mk === 0 ? cMajor : cMinor, u, cv - half, u, cv + half);
      // lines of constant v (run along u)
      if (vIdx === 0) pushLine('axU', cAxU, cu - half, v, cu + half, v);
      else pushLine(vIdx % mk === 0 ? 'major' : 'minor', vIdx % mk === 0 ? cMajor : cMinor, cu - half, v, cu + half, v);
    }
    const order = { minor: -12, major: -11, axU: -10, axV: -10 };
    for (const [cls, b] of buckets) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(b.col, 3));
      const ln = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ vertexColors: true, depthWrite: false, depthTest: true, toneMapped: false }));
      ln.renderOrder = order[cls]; gGrid.add(ln);
    }
  }
  function clearGrid() {
    while (gGrid.children.length) { const c = gGrid.children.pop(); if (c.geometry) c.geometry.dispose(); if (c.material) c.material.dispose(); }
  }
  /* What the last preview was drawn with is thrown away one preview later: a shader is only kept while a material uses it, and
     building it anew on every pointer move took most of the time. */
  let pvOld = [];
  const pvGeo = new Map();      // mesh of a solid -> { g, lines, used }: a copy that only moves is not worked out again
  function pvSolid(e, mat, group) {
    let c = pvGeo.get(e.mesh);
    if (!c) {
      const m = e.mesh, fe = CSG3.edges(m, 25, null), pos = new Float32Array(fe.length * 3); fe.forEach((i, k) => { pos[3 * k] = m.v[3 * i]; pos[3 * k + 1] = m.v[3 * i + 1]; pos[3 * k + 2] = m.v[3 * i + 2]; });
      const lines = new THREE.BufferGeometry(); lines.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); pvGeo.set(m, c = { g: creaseGeometry(m, 30), lines });
    }
    c.used = true;
    for (const o of [new THREE.Mesh(c.g, mat), ...(c.lines.attributes.position.count ? [new THREE.LineSegments(c.lines, new THREE.LineBasicMaterial({ toneMapped: false, color: 0x9fd0ff }))] : [])]) { if (e.m) { o.matrixAutoUpdate = false; o.matrix.fromArray(e.m); } o.userData.kept = true; group.add(o); }
  }
  function syncPreview() {
    for (const c of pvOld) { if (c.geometry && !c.userData.kept) c.geometry.dispose(); if (c.material) c.material.dispose(); }
    pvOld = gPrev.children.slice(); gPrev.clear(); for (const c of pvGeo.values()) c.used = false;
    try { fillPreview(); } finally { for (const [m, c] of pvGeo) if (!c.used) { c.g.dispose(); c.lines.dispose(); pvGeo.delete(m); } }
  }
  function fillPreview() {
    const api = W().api;
    const hide = api.previewHide;   // solids replaced by a result preview are hidden meanwhile
    for (const o of gSolids.children) o.visible = !(hide && hide.has(o.userData.id));
    if (!api.preview) return;
    const cobj = I().cmd ? I().cmd() : null;
    const solidCmd = cobj && SOLID_CMDS.has(cobj.name);
    const keepSrc = cobj && ['MOVE', 'COPY', 'ROTATE', 'SCALE', 'MIRROR', 'OFFSET', 'PASTECLIP', 'PASTEBLOCK', 'PASTESPEC'].includes(cobj.name);
    const pl = !solidCmd ? (cobj && cobj.plane !== undefined ? cobj.plane : workingPlane()) : null;
    const pvCursor = !solidCmd && pl && !(req() && req().inSpace) ? (cursor3 ? Ent.planeFrom3D(pl, cursor3) : { x: pl.o.x, y: pl.o.y, z: 0 }) : (cursor3 || { x: 0, y: 0, z: 0 });
    let list; try { list = api.preview(pvCursor) || []; } catch (e) { return; }
    const pos = [], colored = {};
    for (const e of list) {
      if (e.type === 'tint3d') {   // a tinted area or body: triangles in world coordinates, seen through the model
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(e.v, 3)); g.setIndex(e.t);
        const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ toneMapped: false, color: e.color, transparent: true, opacity: e.opacity || 0.3, side: THREE.DoubleSide, depthTest: false, depthWrite: false })); m.renderOrder = 19; gPrev.add(m);
        continue;
      }
      if (e.type === 'hl3d' && e.wide) {   // a thick outline
        const g = { pos: [], col: [], dist: [], w: e.wide }, c = new THREE.Color(e.color || 0xff8c1a);      // the preview layer shows colours as they are given
        for (const poly of e.polys || []) for (let i = 0; i < poly.length - 1; i++) { g.pos.push(...poly[i], ...poly[i + 1]); g.col.push(c.r, c.g, c.b); g.dist.push(0, 0); }
        if (g.pos.length) { const o = lineObject(g, null, true); o.material.depthTest = false; o.material.depthWrite = false; o.material.transparent = true; o.renderOrder = 20; gPrev.add(o); }      // transparent: drawn after the see-through result
        continue;
      }
      if (e.type === 'hl3d') {   // highlighted 3D polylines (picked / hovered edges), drawn on top
        const hp = [];
        for (const poly of e.polys || []) for (let i = 0; i < poly.length - 1; i++) hp.push(...poly[i], ...poly[i + 1]);
        if (hp.length) {
          const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(hp, 3));
          const ln = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ toneMapped: false, color: e.color || 0xff8c1a, depthTest: false, depthWrite: false, transparent: true })); ln.renderOrder = 20; gPrev.add(ln);
          if (e.dots !== false) {   // small end markers make short edges easier to see
            const dp = []; for (const poly of e.polys || []) dp.push(...poly[0], ...poly[poly.length - 1]);
            const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.Float32BufferAttribute(dp, 3));
            const pt = new THREE.Points(pg, new THREE.PointsMaterial({ toneMapped: false, color: e.color || 0xff8c1a, size: 6, sizeAttenuation: false, depthTest: false })); pt.renderOrder = 21; gPrev.add(pt);
          }
        }
        continue;
      }
      if (e.type === 'solid' && e._pvResult) {   // result preview: drawn like a real solid while the original is hidden
        pvSolid(e, new THREE.MeshPhongMaterial({ color: 0x8fb8e8, transparent: true, opacity: 0.85, side: THREE.DoubleSide }), gPrev);
        continue;
      }
      if (e.type === 'solid') {
        pvSolid(e, new THREE.MeshPhongMaterial({ color: 0x4da3ff, transparent: true, opacity: 0.35, depthWrite: false }), gPrev);
        continue;
      }
      const mp = e.plane || (keepSrc ? null : pl);
      // a preview with its own colour (TRIM's red pieces) is drawn in that colour, on top
      const out = e._color ? (colored[e._color] = colored[e._color] || []) : pos;
      try {
        for (const q of Ent.prims(e)) for (const poly of Ent.tessAll(q)) for (let i = 0; i < poly.length - 1; i++) {
          const zA = e.type === 'poly3d' ? (poly[i].z || 0) : (solidCmd && cursor3 ? (cursor3.z || 0) : 0);
          const zB = e.type === 'poly3d' ? (poly[i + 1].z || 0) : (solidCmd && cursor3 ? (cursor3.z || 0) : 0);
          const a = mp ? Ent.planeTo3D(mp, poly[i]) : { x: poly[i].x, y: poly[i].y, z: zA };
          const b = mp ? Ent.planeTo3D(mp, poly[i + 1]) : { x: poly[i + 1].x, y: poly[i + 1].y, z: zB };
          out.push(a.x, a.y, a.z || 0, b.x, b.y, b.z || 0);
        }
      } catch (er) { /* ignore */ }
    }
    if (pos.length) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); gPrev.add(new THREE.LineSegments(g, new THREE.LineBasicMaterial({ toneMapped: false, color: 0x9fd0ff }))); }
    for (const [col, cp] of Object.entries(colored)) {
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(cp, 3));
      const ln = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ toneMapped: false, color: new THREE.Color(col), depthTest: false, depthWrite: false })); ln.renderOrder = 19; gPrev.add(ln);
    }
  }

  /* ---------------- drawing ---------------- */
  const hideSig = () => { const h = W().api.previewHide; return h && h.size ? [...h].join(',') : ''; };
  let pvFlat = false, pvLit = false;
  function drawFlatPreview(x) {
    if (!pvFlat || !gPrev.children.length) return;
    const r = rects().cv, c = cam(), v = new THREE.Vector3(), w = new THREE.Vector3();
    c.updateMatrixWorld(); c.matrixWorldInverse.copy(c.matrixWorld).invert();
    const M = new THREE.Matrix4().multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse), X = (q) => (q.x + 1) / 2 * r.width, Y = (q) => (1 - q.y) / 2 * r.height;
    x.setLineDash([]); x.lineWidth = 1.2;
    for (const o of gPrev.children) {
      const at = o.geometry.attributes.position, m = o.material;
      x.strokeStyle = x.fillStyle = '#' + m.color.getHexString(); x.globalAlpha = m.transparent ? m.opacity : 1;
      if (o.isPoints) { for (let i = 0; i < at.count; i++) { v.fromBufferAttribute(at, i).applyMatrix4(M); if (v.z >= -1 && v.z <= 1) x.fillRect(X(v) - m.size / 2, Y(v) - m.size / 2, m.size, m.size); } continue; }
      x.beginPath();
      for (let i = 0; i + 1 < at.count; i += 2) {
        v.fromBufferAttribute(at, i).applyMatrix4(M); w.fromBufferAttribute(at, i + 1).applyMatrix4(M);
        if (v.z < -1 || v.z > 1 || w.z < -1 || w.z > 1) continue;
        x.moveTo(X(v), Y(v)); x.lineTo(X(w), Y(w));
      }
      x.stroke();
    }
    x.globalAlpha = 1;
  }
  function renderPreview(c) {
    if (!pvRenderer) return;
    /* A preview made of lines only (rubber band, dimension, moved outline) is drawn on the cursor's 2D canvas, which costs next to
       nothing; the WebGL preview layer is used for ghost solids and very large outlines, and wiped once when it is not needed. */
    let segs = 0;
    pvFlat = gPrev.children.every((o) => (o.isLineSegments || o.isPoints) && (segs += o.geometry.attributes.position.count / 2) < 20000);
    gPrev.visible = !pvFlat;
    if (pvFlat && !pvLit) return;
    pvLit = !pvFlat;
    if (!pvFlat) updateLineMats();      // the thick outlines of a preview need the screen size
    pvRenderer.setViewport(0, 0, pvCanvas.width / pvRenderer.getPixelRatio(), pvCanvas.height / pvRenderer.getPixelRatio());
    pvRenderer.render(pvScene, c || cam());
  }
  /* Only the command preview and the cursor changed: redraw those two layers. Returns false when the scene itself
     must be redrawn too (the solids hidden by the preview changed). */
  function drawPreviewOnly() {
    if (!active() || contextLost || !pvRenderer) return false;
    if (hideSig() !== lastHideSig) return false;
    const c = cam();
    syncHover(); syncPreview(); renderPreview(c);
    drawCursor();
    return true;
  }
  function draw() {
    if (!active() || contextLost) return;
    if (anim) anim();
    const fresh = syncScene();
    if (split) { lineUp(); paintOthers(fresh); }
    const c = paint();
    renderPreview(c);
    if (split) onCubeView(drawViewCube); else drawViewCube();
    drawCursor();
    if (anim) requestAnimationFrame(() => I().render());
  }
  /* one view: the scene as its camera, style and grid show it, in its own box. Returns the camera. */
  function paint() {
    const c = cam();
    const dir = st.dir.clone();
    if (split) {
      for (const o of gSolids.children) dress(o);
      const level = Math.max(Math.abs(dir.x), Math.abs(dir.y), Math.abs(dir.z)) > 0.9999, plain = level || st.style.includes('Wireframe') || st.style === 'Hidden';
      keyLight.castShadow = !plain && st.quality === 'enhanced' && !interacting; shadowPlane.visible = keyLight.castShadow; renderer.shadowMap.autoUpdate = !plain;
      for (const o of g2d.children) { if (o.userData.halo) o.visible = !st.style.includes('Wireframe') && (!o.userData.over || level && st.style !== 'Hidden'); o.material.depthTest = !level; }      // looking straight at the part, what is drawn is never hidden behind a solid
    }
    let totalTris = 0;
    if (interacting) for (const o of gSolids.children) totalTris += (o.userData.m && o.userData.m.t ? o.userData.m.t.length / 3 : 0);
    if (!interacting || totalTris <= 15000) {
      for (const o of gSolids.children) if (o.children[2].visible) updateSilhouette(o, st.persp ? st.target.clone().sub(c.position).negate().normalize() : dir);
    }
    syncSelection(); syncGrid(); syncPreview(); lastHideSig = hideSig();
    const right = new THREE.Vector3().crossVectors(st.up, st.dir).normalize();
    const up = new THREE.Vector3().crossVectors(st.dir, right).normalize();
    const dist = Math.max(st.halfH * 2, 100);
    keyLight.position.copy(st.target).addScaledVector(st.dir, dist * 1.1).addScaledVector(right, dist * 0.75).addScaledVector(up, dist * 0.9);
    keyLight.target.position.copy(st.target);
    if (st.quality === 'enhanced' && !interacting && shadowPlane && shadowPlane.visible) {
      const b = bounds();
      if (!b.isEmpty()) {
        const ctr = b.getCenter(new THREE.Vector3());
        const r = Math.max(b.getSize(new THREE.Vector3()).length() * 0.8, 25);
        shadowPlane.position.set(ctr.x, ctr.y, b.min.z - 0.05);
        shadowPlane.scale.set(r * 6, r * 6, 1);
        // light from the upper left of the view and slightly behind the viewer: shadows fall to the right, where they are seen
        const zUp = new THREE.Vector3(0, 0, 1), side = right.clone().setZ(0);
        if (side.lengthSq() < 1e-6) side.set(1, 0, 0);
        side.normalize();
        const ld = zUp.clone().multiplyScalar(1.7).addScaledVector(side, -1.0).addScaledVector(st.dir.clone().setZ(0), 0.45).normalize();
        keyLight.position.copy(ctr).addScaledVector(ld, r * 2.6);
        keyLight.target.position.copy(ctr);
        const sc = keyLight.shadow.camera;
        sc.left = -r * 1.6; sc.right = r * 1.6; sc.top = r * 1.6; sc.bottom = -r * 1.6;
        sc.near = 0.1; sc.far = r * 8;
        sc.updateProjectionMatrix();
      } else {
        shadowPlane.visible = false;
      }
    }
    fillLight.position.copy(st.target).addScaledVector(st.dir, dist * 0.6).addScaledVector(right, -dist * 0.95).addScaledVector(up, -dist * 0.45);
    fillLight.target.position.copy(st.target);
    rimLight.position.copy(st.target).addScaledVector(st.dir, -dist * 0.9).addScaledVector(right, -dist * 0.4).addScaledVector(up, dist * 0.85);
    rimLight.target.position.copy(st.target);
    updateLineMats();
    if (split) { const [x, y, w, h] = glBox(); renderer.setScissorTest(true); renderer.setScissor(x, y, w, h); renderer.setViewport(x, y, w, h); }
    else { renderer.setScissorTest(false); renderer.setViewport(0, 0, canvas.width / renderer.getPixelRatio(), canvas.height / renderer.getPixelRatio()); }
    renderer.render(scene, c); renderer.setScissorTest(false);
    drawUCS();
    return c;
  }

  /* ---------------- UCS icon (lower left) ---------------- */
  function buildUCS() {
    const T = THREE;
    ucsScene = new T.Scene(); ucsCam = new T.OrthographicCamera(-1.6, 1.6, 1.6, -1.6, -10, 10);
    ucsGroup = new T.Group();
    ucsScene.add(ucsGroup);
    const ax = (d, c, lab) => {
      const g = new T.BufferGeometry().setFromPoints([new T.Vector3(), new T.Vector3(...d)]);
      ucsGroup.add(new T.Line(g, new T.LineBasicMaterial({ color: c })));
      const cv = document.createElement('canvas'); cv.width = cv.height = 64; const x = cv.getContext('2d'); x.fillStyle = '#' + c.toString(16).padStart(6, '0'); x.font = 'bold 44px Arial'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(lab, 32, 34);
      const sp = new T.Sprite(new T.SpriteMaterial({ map: new T.CanvasTexture(cv), depthTest: false })); sp.position.set(...d.map((q) => q * 1.25)); sp.scale.set(0.55, 0.55, 1); ucsGroup.add(sp);
    };
    ax([1, 0, 0], 0xff4d4d, 'X'); ax([0, 1, 0], 0x4dff6a, 'Y'); ax([0, 0, 1], 0x4d8dff, 'Z');
  }
  function drawUCS() {
    if (W().S.ucsIcon === false) return;
    if (ucsGroup) {
      const u = W().doc && W().doc.ucs;
      if (u && u.x && u.y) {
        const ux = new THREE.Vector3(u.x.x, u.x.y, u.x.z || 0).normalize();
        const uy = new THREE.Vector3(u.y.x, u.y.y, u.y.z || 0).normalize();
        const uz = new THREE.Vector3().crossVectors(ux, uy).normalize();
        ucsGroup.matrixAutoUpdate = false;
        ucsGroup.matrix.makeBasis(ux, uy, uz);
      } else {
        ucsGroup.matrixAutoUpdate = false;
        ucsGroup.matrix.identity();
      }
    }
    ucsCam.position.copy(st.dir).multiplyScalar(5); ucsCam.up.copy(st.up); ucsCam.lookAt(0, 0, 0); ucsCam.updateProjectionMatrix();
    const s = 90;
    renderer.autoClear = false;
    renderer.setScissorTest(true); const [bx, by] = split ? glBox() : [0, 0]; renderer.setScissor(bx + 4, by + 4, s, s); renderer.setViewport(bx + 4, by + 4, s, s);
    renderer.clearDepth(); renderer.render(ucsScene, ucsCam);
    renderer.setScissorTest(false); renderer.autoClear = true;
  }

  /* ---------------- Orientation Cube (top right) ---------------- */
  function faceTex(label) {
    const cv = document.createElement('canvas'); cv.width = cv.height = 128; const x = cv.getContext('2d');
    x.fillStyle = '#d9dee5'; x.fillRect(0, 0, 128, 128); x.strokeStyle = '#8b96a5'; x.lineWidth = 6; x.strokeRect(3, 3, 122, 122);
    x.fillStyle = '#2d3743'; x.font = 'bold 24px Arial'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(label, 64, 66);
    return new THREE.CanvasTexture(cv);
  }
  function buildViewCube(host0) {
    const T = THREE;
    vcWrap = document.createElement('div'); vcWrap.id = 'vc3wrap'; host0.appendChild(vcWrap); const host = vcWrap;
    vcCanvas = document.createElement('canvas'); vcCanvas.id = 'vc3d'; vcCanvas.hidden = true; vcCanvas.title = '3D Navigation Cube: click a face, edge or corner; drag to orbit'; host.appendChild(vcCanvas);
    vcRenderer = new T.WebGLRenderer({ canvas: vcCanvas, antialias: true, alpha: true }); vcRenderer.setPixelRatio(window.devicePixelRatio || 1); vcRenderer.setSize(120, 120, false);
    vcScene = new T.Scene(); vcCam = new T.OrthographicCamera(-1.9, 1.9, 1.9, -1.9, -10, 10);
    // BoxGeometry face order: +X, -X, +Y, -Y, +Z, -Z
    const mats = ['RIGHT', 'LEFT', 'BACK', 'FRONT', 'TOP', 'BOTTOM'].map((l) => new T.MeshBasicMaterial({ map: faceTex(l) }));
    vcCube = new T.Mesh(new T.BoxGeometry(2, 2, 2), mats);
    vcScene.add(vcCube);
    const ring = new T.Mesh(new T.RingGeometry(1.75, 1.95, 48), new T.MeshBasicMaterial({ color: 0x5b6676, transparent: true, opacity: 0.7, side: T.DoubleSide })); ring.position.z = -1.2; vcScene.add(ring); vcDecor.push(ring);
    const lbl = (txt, x, y) => { const cv = document.createElement('canvas'); cv.width = cv.height = 64; const c = cv.getContext('2d'); c.fillStyle = '#c6ccd5'; c.font = 'bold 34px Arial'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(txt, 32, 34); const s = new T.Sprite(new T.SpriteMaterial({ map: new T.CanvasTexture(cv) })); s.position.set(x, y, -1.2); s.scale.set(0.45, 0.45, 1); vcScene.add(s); };
    lbl('N', 0, 1.85); lbl('S', 0, -1.85); lbl('E', 1.85, 0); lbl('W', -1.85, 0);
    vcScene.children.forEach((o) => { if (o.isSprite) vcDecor.push(o); });
    applyCubeSettings();
    // hover highlight: the face, edge or corner under the pointer lights up (26 zones, as in AutoCAD)
    vcHi = new T.Mesh(new T.BoxGeometry(1, 1, 1), new T.MeshBasicMaterial({ color: 0x2f8de4, transparent: true, opacity: 0.55, depthTest: false })); vcHi.visible = false; vcHi.renderOrder = 5; vcScene.add(vcHi);
    const zoneAt = (ev) => {
      const r = vcCanvas.getBoundingClientRect(), ndc = new T.Vector2(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
      const rc = new T.Raycaster(); rc.setFromCamera(ndc, vcCam); const hit = rc.intersectObject(vcCube)[0];
      if (!hit) return null; const p = hit.point; return [p.x, p.y, p.z].map((q) => (Math.abs(q) > 0.62 ? Math.sign(q) : 0));
    };
    const setHover = (d) => {
      const k = d ? d.join() : '';
      if (k === vcHover) return; vcHover = k;
      if (!d) vcHi.visible = false;
      else { vcHi.visible = true; const sc = [], ps = []; d.forEach((q) => { sc.push(q ? 0.4 : 1.2); ps.push(q ? q * 0.8 : 0); }); vcHi.scale.set(sc[0] + 0.02, sc[1] + 0.02, sc[2] + 0.02); vcHi.position.set(ps[0] + (d[0] ? d[0] * 0.01 : 0), ps[1] + (d[1] ? d[1] * 0.01 : 0), ps[2] + (d[2] ? d[2] * 0.01 : 0)); }
      I().render();
    };
    vcWrap.addEventListener('pointerdown', () => { if (split) activate(cubeView()); }, true);
    vcCanvas.addEventListener('pointerleave', () => setHover(null));
    vcCanvas.addEventListener('pointermove', (ev) => { if (!ev.buttons) setHover(zoneAt(ev)); });
    // Home (top-left) and the coordinate-system button under the cube
    const mk = (cls, html, title) => { const b = document.createElement('button'); b.className = 'vc-btn ' + cls; b.innerHTML = html; b.title = title; b.hidden = true; host.appendChild(b); b.addEventListener('pointerdown', (e) => e.stopPropagation()); return b; };
    vcHome = mk('vc3-home', '<svg viewBox="0 0 16 16"><path d="M2 8 8 2.5 14 8M4 7v6.5h3V10h2v3.5h3V7" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/></svg>', 'Home view (SE Isometric)');
    vcHome.onclick = () => { if (vcHomeDir) setDir(vcHomeDir.toArray(), true); else setView(WS_VIEW); if (cubeSet().fit) zoomExtents(); };
    // roll arrows (rotate the view 90° about the line of sight) and the four adjacent-face arrows
    const rollBy = (sign) => {
      const T2 = THREE, from = st.up.clone(), to = from.clone().applyAxisAngle(st.dir, sign * Math.PI / 2); let n = 0;
      (function stepRoll() { n++; const a = n / 8; st.up.copy(from).applyAxisAngle(st.dir, sign * a * Math.PI / 2).normalize(); st.view = 'Custom'; if (n < 8) requestAnimationFrame(stepRoll); else st.up.copy(to).normalize(); finish(); })();
    };
    const arc = (flip) => `<svg viewBox="0 0 16 16"${flip ? ' style="transform:scaleX(-1)"' : ''}><path d="M3 9a5 5 0 1 0 2-4.5M3 2.5v3h3" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
    vcRoll = [mk('vc3-roll vc3-rl', arc(true), 'Roll view 90° counter-clockwise'), mk('vc3-roll vc3-rr', arc(false), 'Roll view 90° clockwise')];
    vcRoll[0].onclick = () => rollBy(-1); vcRoll[1].onclick = () => rollBy(1);
    const adj = (cls, glyph, title, fn) => { const b = mk('vc3-adj ' + cls, glyph, title); b.onclick = fn; return b; };
    const toward = (axis, sign) => () => {   // look from the neighbouring face in that screen direction
      const right = new THREE.Vector3().crossVectors(st.up, st.dir).normalize();
      const ax = axis === 'x' ? st.up.clone() : right, nd = st.dir.clone().applyAxisAngle(ax, sign * Math.PI / 2);
      const up2 = axis === 'x' ? st.up.clone() : st.dir.clone().multiplyScalar(sign);
      const r = (v) => v.set(Math.round(v.x), Math.round(v.y), Math.round(v.z));
      const d2 = r(nd), u2 = Math.abs(d2.z) < 0.999 ? new THREE.Vector3(0, 0, 1) : r(up2);
      setDir(d2.toArray(), false, u2);
    };
    vcArrows = [adj('vc3-au', '▲', 'Go to the face above', toward('y', -1)), adj('vc3-ad', '▼', 'Go to the face below', toward('y', 1)), adj('vc3-al', '◀', 'Go to the face on the left', toward('x', -1)), adj('vc3-ar', '▶', 'Go to the face on the right', toward('x', 1))];
    vcWcs = mk('vc3-wcs', '<span>WCS</span><span class="vc-car">▾</span>', 'Coordinate system, projection and view options');
    vcWcs.onclick = () => {
      const d = W().doc, names = Object.keys((d && d.ucsNamed) || {}), cmd = (c) => () => W().submit(c);
      const items = [{ label: d && d.ucs ? 'World' : 'WCS (World)', on: !(d && d.ucs), fn: cmd('UCS:WORLD') }, ...(d && d.ucs ? [{ label: 'Current UCS', on: true, fn: () => {} }] : []), ...names.map((n) => ({ label: n, fn: cmd('UCS') })),
        '-', { label: 'New UCS…', fn: cmd('UCS') }, { label: 'Parallel', on: !st.persp, fn: () => setPersp(false) }, { label: 'Perspective', on: st.persp, fn: () => setPersp(true) },
        '-', { label: 'Orientation Cube Settings…', fn: openCubeSettings }, { label: 'Set Current View as Home', fn: () => { vcHomeDir = st.dir.clone(); W().log('Home view set.', 'muted'); } }, { label: 'Reset to Default Home', fn: () => { vcHomeDir = null; } }];
      popAt(vcWcs, items);
    };
    let drag = null;
    vcCanvas.addEventListener('pointerdown', (ev) => { drag = { x: ev.clientX, y: ev.clientY, moved: false }; vcCanvas.setPointerCapture(ev.pointerId); ev.stopPropagation(); });
    vcCanvas.addEventListener('pointermove', (ev) => {
      if (!drag) return;
      const dx = ev.clientX - drag.x, dy = ev.clientY - drag.y;
      if (Math.abs(dx) + Math.abs(dy) > 3) drag.moved = true;
      if (drag.moved) { orbitBy(dx, dy); drag.x = ev.clientX; drag.y = ev.clientY; }
    });
    vcCanvas.addEventListener('pointerup', (ev) => {
      if (drag && !drag.moved) {
        const r = vcCanvas.getBoundingClientRect(), ndc = new T.Vector2(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
        const rc = new T.Raycaster(); rc.setFromCamera(ndc, vcCam);
        const hit = rc.intersectObject(vcCube)[0];
        if (hit) { const p = hit.point, d = [p.x, p.y, p.z].map((q) => (Math.abs(q) > 0.62 ? Math.sign(q) : 0)); setDir(d, true); if (cubeSet().fit) zoomExtents(); }
      }
      if (drag && drag.moved && cubeSet().snap) {   // snap to the closest standard view
        let best = null, bd = 1e9;
        for (const [n, v] of Object.entries(VIEWS)) { const dd = new T.Vector3(...v).normalize().distanceTo(st.dir); if (dd < bd) { bd = dd; best = n; } }
        if (best && bd < 0.9) setView(best);
      }
      drag = null;
    });
    vcCanvas.addEventListener('dblclick', () => { setView(DEFAULT_VIEW); zoomExtents(); });
  }
  const CUBE_DEFAULTS = { pos: 'tr', size: 'normal', opacity: 70, compass: true, wcs: true, snap: true, fit: true };
  const cubeSet = () => Object.assign({}, CUBE_DEFAULTS, W().S && W().S.vcSet);
  function applyCubeSettings() {
    if (!vcWrap) return;
    const c = cubeSet(), k = { tiny: 0.6, small: 0.8, normal: 1, large: 1.3, auto: 1 }[c.size] || 1;
    const top = c.pos[0] === 't', right = c.pos[1] === 'r';
    Object.assign(vcWrap.style, { top: top ? '0' : 'auto', bottom: top ? 'auto' : '44px', right: right ? '0' : 'auto', left: right ? 'auto' : '0',
      transform: `scale(${k})`, transformOrigin: `${top ? 'top' : 'bottom'} ${right ? 'right' : 'left'}` });
    vcWrap.style.setProperty('--vc-op', String(c.opacity / 100));
    vcDecor.forEach((o) => { o.visible = !!c.compass; });
    if (split) {
      const r = paneRect(cubeView()), w = $('#viewport').getBoundingClientRect(), q = k * 0.75;
      Object.assign(vcWrap.style, { top: top ? r.top - w.top + 'px' : 'auto', bottom: top ? 'auto' : w.bottom - r.bottom + 'px', left: right ? 'auto' : r.left - w.left + 'px', right: right ? w.right - r.right + 'px' : 'auto', transform: `scale(${q})` });
    }
    if (vcWcs) vcWcs.style.display = c.wcs ? '' : 'none';
    if (I() && I().render) I().render();
  }
  function openCubeSettings() {
    let m = document.getElementById('dlgVcSet'); if (m) m.remove();
    const c = cubeSet();
    m = document.createElement('div'); m.id = 'dlgVcSet'; m.className = 'palette dialog';
    const sel = (id, opts, v) => `<select id="${id}">${opts.map(([k, n]) => `<option value="${k}"${k === v ? ' selected' : ''}>${n}</option>`).join('')}</select>`;
    m.innerHTML = `<div class="pal-head"><span>Orientation Cube Settings</span><button class="pal-close">×</button></div><div class="pal-body">
      <label><input type="checkbox" id="vcsShow"${W().S.viewCube !== false ? ' checked' : ''}> Show the Orientation Cube</label>
      <label>On-screen position ${sel('vcsPos', [['tr', 'Top Right'], ['tl', 'Top Left'], ['br', 'Bottom Right'], ['bl', 'Bottom Left']], c.pos)}</label>
      <label>Orientation Cube size ${sel('vcsSize', [['auto', 'Automatic'], ['tiny', 'Tiny'], ['small', 'Small'], ['normal', 'Normal'], ['large', 'Large']], c.size)}</label>
      <label>Inactive opacity <input type="range" id="vcsOp" min="0" max="100" value="${c.opacity}"> <span id="vcsOpV">${c.opacity}%</span></label>
      <label><input type="checkbox" id="vcsFit"${c.fit ? ' checked' : ''}> Fit to view on view change</label>
      <label><input type="checkbox" id="vcsSnap"${c.snap ? ' checked' : ''}> Snap to the closest view when dragging</label>
      <label><input type="checkbox" id="vcsCompass"${c.compass ? ' checked' : ''}> Show the compass below the Orientation Cube</label>
      <label><input type="checkbox" id="vcsWcs"${c.wcs ? ' checked' : ''}> Show the coordinate-system button</label>
      <div class="dlg-buttons"><button class="btn" id="vcsReset">Restore Defaults</button><button class="btn primary" id="vcsOk">OK</button></div></div>`;
    document.body.appendChild(m); m.hidden = false;
    const q = (i) => m.querySelector('#' + i);
    const apply = () => {
      const S = W().S, show = q('vcsShow').checked;
      S.vcSet = { pos: q('vcsPos').value, size: q('vcsSize').value, opacity: +q('vcsOp').value, compass: q('vcsCompass').checked, wcs: q('vcsWcs').checked, snap: q('vcsSnap').checked, fit: q('vcsFit').checked };
      q('vcsOpV').textContent = S.vcSet.opacity + '%';
      if ((S.viewCube !== false) !== show) toggleCube(); else if (W()._int && W()._int.saveSettings) W()._int.saveSettings();
      applyCubeSettings();
    };
    m.addEventListener('input', apply); m.addEventListener('change', apply);
    q('vcsReset').onclick = () => { W().S.vcSet = { ...CUBE_DEFAULTS }; m.remove(); applyCubeSettings(); if (W()._int && W()._int.saveSettings) W()._int.saveSettings(); };
    q('vcsOk').onclick = () => m.remove(); m.querySelector('.pal-close').onclick = () => m.remove();
  }
  function drawViewCube() {
    vcCam.position.copy(st.dir).multiplyScalar(5); vcCam.up.copy(st.up); vcCam.lookAt(0, 0, 0); vcCam.updateProjectionMatrix();
    // compass ring stays in the XY plane: rotate the scene objects other than the cube
    for (const o of vcScene.children) if (o !== vcCube) { /* ring & labels are in world XY at z=-1.2 */ }
    vcRenderer.render(vcScene, vcCam);
    const faceOn = Math.max(Math.abs(st.dir.x), Math.abs(st.dir.y), Math.abs(st.dir.z)) > 0.999;   // arrows only when looking straight at a face
    vcArrows.forEach((b) => { b.hidden = !faceOn || vcCanvas.hidden; });
  }

  /* ---------------- input ---------------- */
  let cursor3 = null, snapHit = null, mouse = { x: 0, y: 0, in: false }, panDrag = null, orbitDrag = null, zoomDrag = null, win = null;
  const ndcOf = (x, y) => { const r = rects().cv; return new THREE.Vector2((x - r.left) / r.width * 2 - 1, -((y - r.top) / r.height) * 2 + 1); };
  function toScreen(p) { const v = new THREE.Vector3(p[0], p[1], p[2]).project(cam()), r = rects().cv; return [(v.x + 1) / 2 * r.width, (1 - v.y) / 2 * r.height, v.z]; }
  /* an object as screen polylines, each point keeping its own (plane) coordinates, so a window,
     lasso or fence drawn in any view can be tested on screen and mapped back to the object */
  function screenPolys(e, trimOnly) {
    const out = [];
    let prs; try { prs = trimOnly ? Ent.geomPrims(e) : Ent.prims(e); } catch (x) { return out; }
    for (const pr of prs) for (const pl of Ent.tessAll(pr)) {
      out.push({ pr, pts: pl.map((q) => { const w = pt3(e, q); return { q, s: toScreen([w.x, w.y, w.z || 0]) }; }) });
    }
    return out;
  }
  // part of segment a-b inside rectangle R, as [t0, t1], or null
  function clipT(a, b, R) {
    let t0 = 0, t1 = 1;
    const dx = b[0] - a[0], dy = b[1] - a[1];
    for (const [pp, q] of [[-dx, a[0] - R.x1], [dx, R.x2 - a[0]], [-dy, a[1] - R.y1], [dy, R.y2 - a[1]]]) {
      if (Math.abs(pp) < 1e-12) { if (q < 0) return null; continue; }
      const r = q / pp;
      if (pp < 0) t0 = Math.max(t0, r); else t1 = Math.min(t1, r);
      if (t0 > t1) return null;
    }
    return [t0, t1];
  }
  const onCurve = (pr, q) => (pr.k === 'seg' ? q : G.polar(pr.c, G.angle(pr.c, q), pr.r));
  const TRIMMABLE = ['line', 'circle', 'arc', 'pline'];
  function trimPolys() {
    const api = W().api, out = [];
    for (const e of lastEnts) if (TRIMMABLE.includes(e.type) && api.editable(e.id)) { const pl = screenPolys(e, true); if (pl.length) out.push({ id: e.id, pl }); }
    return out;
  }
  // TRIM / EXTEND: where a fence (canvas pixels) crosses each object, in order along the fence
  function fencePicksScreen(objs, path) {
    const out = [];
    for (const { id, pl } of objs) for (const { pr, pts } of pl) for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i];
      if (a.s[2] < -1 || a.s[2] > 1 || b.s[2] < -1 || b.s[2] > 1) continue;
      for (let k = 1; k < path.length; k++) {
        const r = G.llInt({ x: a.s[0], y: a.s[1] }, { x: b.s[0], y: b.s[1] }, { x: path[k - 1][0], y: path[k - 1][1] }, { x: path[k][0], y: path[k][1] });
        if (!r || r.t < 0 || r.t > 1 || r.u < 0 || r.u > 1) continue;
        const pt = onCurve(pr, G.lerp(a.q, b.q, r.t));
        if (!out.some((o) => o.id === id && G.dist(o.pt, pt) < 1e-9)) out.push({ id, pt, s: k - 1 + r.u });
      }
    }
    return out.sort((x, y) => x.s - y.s);
  }
  // TRIM / EXTEND: one point per object inside a crossing window (canvas pixels): the part nearest its middle
  function windowPicksScreen(objs, R) {
    const out = [], mx = (R.x1 + R.x2) / 2, my = (R.y1 + R.y2) / 2;
    for (const { id, pl } of objs) {
      let best = null, bd = Infinity;
      for (const { pr, pts } of pl) for (let i = 1; i < pts.length; i++) {
        if (pts[i - 1].s[2] < -1 || pts[i - 1].s[2] > 1 || pts[i].s[2] < -1 || pts[i].s[2] > 1) continue;
        const c = clipT(pts[i - 1].s, pts[i].s, R);
        if (!c) continue;
        const t = (c[0] + c[1]) / 2, sx = pts[i - 1].s[0] + (pts[i].s[0] - pts[i - 1].s[0]) * t, sy = pts[i - 1].s[1] + (pts[i].s[1] - pts[i - 1].s[1]) * t;
        const d = Math.hypot(sx - mx, sy - my);
        if (d < bd) { bd = d; best = onCurve(pr, G.lerp(pts[i - 1].q, pts[i].q, t)); }
      }
      if (best) out.push({ id, pt: best });
    }
    return out;
  }
  const rectOf = (x1, y1, x2, y2) => ({ x1: Math.min(x1, x2), y1: Math.min(y1, y2), x2: Math.max(x1, x2), y2: Math.max(y1, y2) });
  function localXY(cx, cy) { const r = rects().cv; return [cx - r.left, cy - r.top]; }
  /* the fence or window being dragged for TRIM / EXTEND, as picks (for the live preview) */
  function dragPicks() {
    if (!win || !win.fence || !active()) return null;
    if (!win.objs) win.objs = trimPolys();
    if (win.drag) return win.path.length > 1 ? { picks: fencePicksScreen(win.objs, win.path) } : null;
    const [ex, ey] = localXY(win.x, win.y), [mx, my] = localXY(mouse.x, mouse.y);
    return Math.hypot(mx - ex, my - ey) > 6 ? { picks: windowPicksScreen(win.objs, rectOf(ex, ey, mx, my)) } : null;
  }
  function pickSolid(cx, cy) {
    raycaster.setFromCamera(ndcOf(cx, cy), cam());
    const rq = req(), hid = rq && rq.hiddenToo && W().api.previewHide;      // SLICE: the solid is replaced by its pieces on screen, but is still what the pointer is on
    const meshes = gSolids.children.filter((o) => o.visible || (hid && hid.has(o.userData.id))).map((o) => o.children[0]).filter((m) => m && (m.visible || st.style.includes('Wireframe')));
    for (const m of meshes) m.material.visible = true;
    const hit = raycaster.intersectObjects(meshes, false)[0];
    if (st.style.includes('Wireframe')) for (const m of meshes) m.material.visible = false;
    return hit || null;
  }
  const SOLID_CMDS = new Set([
    'BOX', 'CYLINDER', 'CONE', 'SPHERE', 'PYRAMID', 'WEDGE', 'TORUS', 'POLYSOLID', 'HELIX', '3DFACE',
    '3DMOVE', '3DROTATE', 'ROTATE3D', '3DALIGN', 'MIRROR3D', '3DMIRROR', '3DARRAY', 'ARRAY3D', 'SCALE3D', '3DSCALE',
    'SLICE', 'EXTRUDE', 'PRESSPULL', 'REVOLVE', 'SWEEP', 'LOFT',
    'UNION', 'SUBTRACT', 'INTERSECT', 'SHELL', 'IMPRINT', 'SECTIONPLANE', 'FLATSHOT', 'INTERFERE', 'SEPARATE', 'TAPER', 'OFFSETEDGE',
    'FILLETEDGE', 'CHAMFEREDGE', 'THREAD', 'EMBOSS', 'ENGRAVE', 'SOLIDEDIT', 'MASSPROP', 'STLOUT', 'POLY3D', '3DPOLY', 'PROJECTGEOMETRY',
    'REVSURF', 'TABSURF', 'RULESURF', 'EDGESURF',
    'CONVTOSOLID', 'CONVTOSURFACE', 'SURFEXTRUDE', 'SURFREVOLVE', 'SURFLOFT', 'SURFOFFSET', 'PLANESURF', 'THICKEN', 'SURFSWEEP', 'SURFPATCH', 'SURFBLEND', 'SURFNETWORK', 'SURFSCULPT', 'SURFTRIM', 'SURFUNTRIM', 'SURFEXTEND', 'SURFFILLET',
    'NURBSSURF', 'CONVTONURBS', 'CVEDIT', 'CVREBUILD', 'CVSHOW', 'CVHIDE',
    'MESH', 'MESHEXTRUDE', 'MESHMERGE', 'MESHCOLLAPSE', 'MESHCREASE', 'MESHUNCREASE', 'MESHSMOOTH', 'MESHSMOOTHMORE', 'MESHSMOOTHLESS', 'MESHREFINE', 'MESHSPLIT',
    'CAMERA', '3DORBIT', 'POINT', 'ID', 'DIST', 'AREA', 'ZOOM',
  ]);
  /* index of the polyline (array of [x,y,z]) nearest the mouse on screen, within tol pixels: { i, d } or null.
     seen: only polylines that are not hidden behind a solid (in the wireframe styles nothing is hidden) */
  function nearestPoly(polys, tol = 10, seen = false) {
    if (!active() || !mouse.in) return null;
    const r = rects().cv, sx = mouse.x - r.left, sy = mouse.y - r.top, c = cam(), v = new THREE.Vector3();
    const scr = (p) => { v.set(p[0], p[1], p[2]).project(c); return [(v.x + 1) / 2 * r.width, (1 - v.y) / 2 * r.height, v.z]; };
    let best = null; const all = seen && !st.style.includes('Wireframe') && st.style !== 'X-ray' ? [] : null;
    polys.forEach((poly, i) => {
      if (all) { all.push(best); best = null; }
      let a = scr(poly[0]);
      for (let k = 1; k < poly.length; k++) {
        const b = scr(poly[k]);
        if (a[2] >= -1 && a[2] <= 1 && b[2] >= -1 && b[2] <= 1) {
          const dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy, t = L2 ? Math.max(0, Math.min(1, ((sx - a[0]) * dx + (sy - a[1]) * dy) / L2)) : 0;
          const d = Math.hypot(sx - a[0] - t * dx, sy - a[1] - t * dy), z = a[2] + t * (b[2] - a[2]);
          // nearer on screen wins; among (almost) equal screen distances the edge in front wins
          if (d < tol && (!best || d < best.d - 1.5 || (Math.abs(d - best.d) <= 1.5 && z < best.z))) best = { i, d, z, p: poly[k - 1].map((q, m) => q + t * (poly[k][m] - q)) };
        }
        a = b;
      }
    });
    if (!all) return best;
    for (const h of [...all, best].filter(Boolean).sort((a, b) => (Math.abs(a.d - b.d) <= 1.5 ? a.z - b.z : a.d - b.d))) if (inSight(h.p)) return h;
    return null;
  }
  /* nothing solid stands in front of a point */
  function inSight(p) {
    const r = rects().cv, s = toScreen(p), h = pickSolid(r.left + s[0], r.top + s[1]); if (!h) return true;
    const q = new THREE.Vector3(...p), o = raycaster.ray; return h.point.clone().sub(q).dot(o.direction) > -st.halfH * 0.01;
  }
  /* how far the pointer is from the nearest of some polylines as seen on screen, in drawing units (a radius shown by the pointer) */
  function reach(polys) {
    const h = nearestPoly(polys, Infinity), u = 2 * st.halfH / rects().cv.height; if (!h || h.d < 4) return null;
    const s = 10 ** Math.floor(Math.log10(u * 2)); return +(Math.round(h.d * u / s) * s).toPrecision(9);      // no finer than the pointer can be placed
  }
  /* the pointer is within px pixels of what a box [low corner, high corner] covers on the screen */
  function nearBox([a, b], px = 0) {
    if (!active() || !mouse.in) return false;
    const r = rects().cv, x = mouse.x - r.left, y = mouse.y - r.top, q = Array.from({ length: 8 }, (_, i) => toScreen([i & 1 ? b[0] : a[0], i & 2 ? b[1] : a[1], i & 4 ? b[2] : a[2]]));
    return [[x, 0], [y, 1]].every(([v, k]) => v > Math.min(...q.map((s) => s[k])) - px && v < Math.max(...q.map((s) => s[k])) + px);
  }
  function pick2D(cx, cy) {
    if (!seg2d) return null;
    const r = rects().cv, sx = cx - r.left, sy = cy - r.top, c = cam();
    let best = null, bd = CadoraCursor.reach(W().S) + 1, bz = Infinity;
    const v = new THREE.Vector3();
    /* projection matrix times view matrix, applied by hand: this runs over every segment of the drawing on each hover and click */
    c.updateMatrixWorld(); c.matrixWorldInverse.copy(c.matrixWorld).invert();
    const PV = new THREE.Matrix4().multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse).elements;
    const W2 = r.width / 2, H2 = r.height / 2;
    let px0 = 0, py0 = 0, pz0 = 0, ok0 = false;
    for (let k = 0; k < segIds.length; k++) {
      if (segIds[k] == null) continue;
      const o = 6 * k, x1 = seg2d[o], y1 = seg2d[o + 1], z1 = seg2d[o + 2], x2 = seg2d[o + 3], y2 = seg2d[o + 4], z2 = seg2d[o + 5];
      let w1 = PV[3] * x1 + PV[7] * y1 + PV[11] * z1 + PV[15], w2 = PV[3] * x2 + PV[7] * y2 + PV[11] * z2 + PV[15];
      if (w1 <= 1e-6 && w2 <= 1e-6) continue;
      let cx1 = PV[0] * x1 + PV[4] * y1 + PV[8] * z1 + PV[12], cy1 = PV[1] * x1 + PV[5] * y1 + PV[9] * z1 + PV[13], cz1 = PV[2] * x1 + PV[6] * y1 + PV[10] * z1 + PV[14];
      let cx2 = PV[0] * x2 + PV[4] * y2 + PV[8] * z2 + PV[12], cy2 = PV[1] * x2 + PV[5] * y2 + PV[9] * z2 + PV[13], cz2 = PV[2] * x2 + PV[6] * y2 + PV[10] * z2 + PV[14];
      // Clip segment in homogeneous clip space to near/far planes (handles perspective w<=0 and RAY/XLINE endpoints)
      let t0 = 0, t1 = 1;
      for (const [d0, d1] of [[cz1 + w1, cz2 + w2], [w1 - cz1, w2 - cz2], [w1 - 1e-6, w2 - 1e-6]]) {
        if (d0 < 0 && d1 < 0) { t0 = 2; break; }
        if (d0 < 0) t0 = Math.max(t0, d0 / (d0 - d1));
        else if (d1 < 0) t1 = Math.min(t1, d0 / (d0 - d1));
        if (t0 > t1) break;
      }
      if (t0 > t1) continue;
      if (t0 > 0) { const nx = cx1 + (cx2 - cx1) * t0, ny = cy1 + (cy2 - cy1) * t0, nz = cz1 + (cz2 - cz1) * t0, nw = w1 + (w2 - w1) * t0; cx1 = nx; cy1 = ny; cz1 = nz; w1 = nw; }
      if (t1 < 1) { const nx = cx1 + (cx2 - cx1) * t1, ny = cy1 + (cy2 - cy1) * t1, nz = cz1 + (cz2 - cz1) * t1, nw = w1 + (w2 - w1) * t1; cx2 = nx; cy2 = ny; cz2 = nz; w2 = nw; }
      if (w1 <= 1e-6 || w2 <= 1e-6) continue;
      const n1x = cx1 / w1, n1y = cy1 / w1, n1z = cz1 / w1;
      const n2x = cx2 / w2, n2y = cy2 / w2, n2z = cz2 / w2;
      const ax = (n1x + 1) * W2, ay = (1 - n1y) * H2, bx = (n2x + 1) * W2, by = (1 - n2y) * H2;
      // far from the pointer in x or y: cannot be within bd pixels
      if ((ax < sx - bd && bx < sx - bd) || (ax > sx + bd && bx > sx + bd) || (ay < sy - bd && by < sy - bd) || (ay > sy + bd && by > sy + bd)) continue;
      const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy, t = L2 ? Math.max(0, Math.min(1, ((sx - ax) * dx + (sy - ay) * dy) / L2)) : 0;
      const d = Math.hypot(sx - ax - t * dx, sy - ay - t * dy), z = n1z + t * (n2z - n1z);
      if (d < bd || (Math.abs(d - bd) < 0.5 && (z < bz - 1e-4 || (Math.abs(z - bz) <= 1e-4 && segIds[k] > best)))) { bd = d; bz = z; best = segIds[k]; }
    }
    if (best != null) return { id: best, z: bz };
    const pt = { x: sx, y: sy };
    for (let i = textBoxes.length - 1; i >= 0; i--) {
      const tb = textBoxes[i];
      const sp = tb.poly.map((q) => { v.set(q.x, q.y, q.z || 0).project(c); return { x: (v.x + 1) / 2 * r.width, y: (1 - v.y) / 2 * r.height, z: v.z }; });
      if (sp.some((q) => q.z < -1 || q.z > 1)) continue;
      if (G.pointInPoly(pt, sp) || sp.some((q, j) => G.distPtSeg(pt, q, sp[(j + 1) % sp.length]) < 7)) {
        const tz = sp.reduce((m, q) => Math.min(m, q.z), Infinity);
        return { id: tb.id, z: tz };
      }
    }
    return null;
  }
  function pickEntity(cx, cy) {
    const h = pickSolid(cx, cy), p2 = pick2D(cx, cy);
    if (p2) {
      if (!h || st.style.includes('Wireframe')) return p2.id;
      const hs = h.point.clone().project(cam());
      if (p2.z <= hs.z + 1e-4 || ['dim', 'leader', 'text', 'mtext', 'insert'].includes((W().api.get(p2.id) || {}).type)) return p2.id;
    }
    return h ? h.object.userData.id : null;
  }
  function planePoint(cx, cy, wpOverride) {
    raycaster.setFromCamera(ndcOf(cx, cy), cam());
    const ray = raycaster.ray;
    const wp = wpOverride !== undefined ? wpOverride : workingPlane();
    const nv = wp ? planeNormal(wp) : V(0, 0, 1);
    const ov = wp ? wp.o : V(0, 0, 0);
    let n = new THREE.Vector3(nv.x, nv.y, nv.z), p0 = new THREE.Vector3(ov.x, ov.y, ov.z);
    if (Math.abs(ray.direction.dot(n)) < 0.08) { n = st.dir.clone(); p0 = st.target.clone(); }
    const pl = new THREE.Plane().setFromNormalAndCoplanarPoint(n, p0), out = new THREE.Vector3();
    return ray.intersectPlane(pl, out) ? out : st.target.clone();
  }
  /* screen positions of all snap points, kept until the camera or the drawing changes (projecting ~40 000 points on every mouse
     move was a good part of the pointer's cost) */
  const viewKey = () => { const r = rects().cv; return [st.halfH, st.persp, st.dir.x, st.dir.y, st.dir.z, st.up.x, st.up.y, st.up.z, st.target.x, st.target.y, st.target.z, r.width, r.height].join(); };
  let snapScr = null, snapScrKey = '', snapScrFor = null;
  function snapScreen() {
    const r = rects().cv, key = viewKey();
    if (snapScr && key === snapScrKey && snapScrFor === snapPts) return snapScr;
    snapScrKey = key; snapScrFor = snapPts;
    const out = new Float32Array(2 * snapPts.length), v = new THREE.Vector3(), c = cam();
    c.updateMatrixWorld(); c.matrixWorldInverse.copy(c.matrixWorld).invert();
    const M = new THREE.Matrix4().multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse);
    for (let i = 0; i < snapPts.length; i++) {
      const p = snapPts[i]; v.set(p[0], p[1], p[2]).applyMatrix4(M);
      if (v.z < -1 || v.z > 1) { out[2 * i] = out[2 * i + 1] = 1e9; continue; }
      out[2 * i] = (v.x + 1) / 2 * r.width; out[2 * i + 1] = (1 - v.y) / 2 * r.height;
    }
    return (snapScr = out);
  }
  const isXY = (pl) => !pl || (Math.abs(pl.x.x - 1) < 1e-9 && Math.abs(pl.y.y - 1) < 1e-9 && Math.abs(pl.o.x) + Math.abs(pl.o.y) + Math.abs(pl.o.z || 0) < 1e-9);
  /* ---------- snapping on edges in space ----------
     Edges of solids are stored as short straight pieces. edgeModel() finds the pieces that together are a circle or an arc, so round edges
     snap on the true curve (and have quadrants and an arc midpoint, not an "endpoint" at every piece). seg: 6 numbers per piece. */
  const vs = { sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], at: (a, d, k) => [a[0] + d[0] * k, a[1] + d[1] * k, a[2] + d[2] * k],
    cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], len: (a) => Math.hypot(a[0], a[1], a[2]) };
  function circle3(a, b, c) {
    const u = vs.sub(b, a), v = vs.sub(c, a), n = vs.cross(u, v), nn = vs.dot(n, n), uu = vs.dot(u, u), vv = vs.dot(v, v);
    if (nn < 1e-18 * uu * vv || !(nn > 0)) return null;
    const w = vs.cross(n, u), x = vs.cross(v, n), o = [0, 1, 2].map((i) => a[i] + (vv * w[i] + uu * x[i]) / (2 * nn)), L = Math.sqrt(nn);
    return { c: o, n: [n[0] / L, n[1] / L, n[2] / L], r: vs.len(vs.sub(a, o)) };
  }
  const tidy = (v) => Math.round(v * 1e6) / 1e6 + 0;      // solids store some coordinates in single precision: 49.9999997 is 50
  function edgeModel(seg) {
    const n = seg.length / 6, ends = new Int32Array(2 * n), arcOf = new Int32Array(n).fill(-1), verts = [], at = [], ids = new Map(), arcs = [];
    for (let i = 0; i < 2 * n; i++) {
      const v = [seg[3 * i], seg[3 * i + 1], seg[3 * i + 2]], k = Math.round(v[0] * 1e5) + ',' + Math.round(v[1] * 1e5) + ',' + Math.round(v[2] * 1e5);
      let id = ids.get(k); if (id === undefined) { id = verts.length; ids.set(k, id); verts.push(v); at.push([]); }
      ends[i] = id; at[id].push(i >> 1);
    }
    const other = (e, v) => (ends[2 * e] === v ? ends[2 * e + 1] : ends[2 * e]);
    const COS = Math.cos(13 * Math.PI / 180);       // pieces of a curve turn only a little at each joint; more is a real corner
    const turnOk = (a, b, c) => { const u = vs.sub(verts[b], verts[a]), v = vs.sub(verts[c], verts[b]), q = vs.len(u) * vs.len(v); return q > 0 && vs.dot(u, v) / q > COS; };
    const next = (e, from, to, C) => {               // the piece that carries the curve on past vertex 'to'
      for (const f of at[to]) {
        if (f === e || arcOf[f] >= 0) continue;
        const w = other(f, to); if (w === from || !turnOk(from, to, w)) continue;
        if (C) { const d = vs.sub(verts[w], C.c); if (Math.abs(vs.len(d) - C.r) < 1e-3 * C.r && Math.abs(vs.dot(d, C.n)) < 1e-3 * C.r) return f; } else return f;
      }
      return -1;
    };
    for (let e = 0; e < n; e++) {
      if (arcOf[e] >= 0 || ends[2 * e] === ends[2 * e + 1]) continue;
      const a = ends[2 * e], b = ends[2 * e + 1], f = next(e, a, b, null); if (f < 0) continue;
      const c = other(f, b), l1 = vs.len(vs.sub(verts[b], verts[a])), l2 = vs.len(vs.sub(verts[c], verts[b]));
      if (Math.abs(l1 - l2) > 0.05 * Math.max(l1, l2)) continue;       // two pieces of one curve are equally long (cut ones join in below)
      const C = circle3(verts[a], verts[b], verts[c]); if (!C) continue;
      const pcs = [e, f], pts = [a, b, c], used = new Set(pcs);
      for (const dir of [1, 0]) for (;;) {
        const L = pts.length, from = dir ? pts[L - 2] : pts[1], to = dir ? pts[L - 1] : pts[0];
        if (pts[0] === pts[L - 1]) break;
        const g = next(dir ? pcs[pcs.length - 1] : pcs[0], from, to, C); if (g < 0 || used.has(g)) break;
        used.add(g); const w = other(g, to); if (dir) { pcs.push(g); pts.push(w); } else { pcs.unshift(g); pts.unshift(w); }
      }
      if (pcs.length < 3) continue;
      const L = pts.length, closed = pts[0] === pts[L - 1], T = circle3(verts[pts[0]], verts[pts[Math.floor(L / 3)]], verts[pts[Math.floor(2 * L / 3)]]) || C;
      const id = arcs.length; arcs.push({ ...T, closed, pts }); for (const q of pcs) arcOf[q] = id;
    }
    const snaps = [], done = new Uint8Array(verts.length);
    for (const A of arcs) for (let i = A.closed ? 0 : 1; i < A.pts.length - 1; i++) if (at[A.pts[i]].length === 2) done[A.pts[i]] = 1;      // joints inside a curve
    for (let v = 0; v < verts.length; v++) if (!done[v]) snaps.push([...verts[v], 'end']);
    for (let e = 0; e < n; e++) if (arcOf[e] < 0) { const o = 6 * e; snaps.push([(seg[o] + seg[o + 3]) / 2, (seg[o + 1] + seg[o + 4]) / 2, (seg[o + 2] + seg[o + 5]) / 2, 'mid']); }
    for (const A of arcs) {
      const X = Math.abs(A.n[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]; let u = vs.at(X, A.n, -vs.dot(X, A.n)); u = u.map((q) => q / vs.len(u)); const w = vs.cross(A.n, u);
      const onArc = (p) => A.closed || A.pts.some((q, i) => { if (!i) return false; const a = verts[A.pts[i - 1]], d = vs.sub(verts[q], a), t = vs.dot(vs.sub(p, a), d) / vs.dot(d, d); return t >= -1e-6 && t <= 1 + 1e-6 && vs.len(vs.sub(p, vs.at(a, d, t))) < 0.02 * A.r; });
      for (const [d, k] of [[u, A.r], [u, -A.r], [w, A.r], [w, -A.r]]) { const p = vs.at(A.c, d, k); if (onArc(p)) snaps.push([...p, 'quad']); }
      if (!A.closed) {      // middle of the arc, by angle
        const a = vs.sub(verts[A.pts[0]], A.c), m = verts[A.pts[A.pts.length >> 1]], b = vs.sub(verts[A.pts[A.pts.length - 1]], A.c); let h = [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
        if (vs.len(h) < 1e-6 * A.r) h = vs.cross(A.n, a); if (vs.dot(h, vs.sub(m, A.c)) < 0) h = h.map((q) => -q);
        snaps.push([...vs.at(A.c, h, A.r / vs.len(h)), 'mid']);
      }
    }
    for (const q of snaps) for (let i = 0; i < 3; i++) q[i] = tidy(q[i]);
    return { seg, arcOf, arcs, ends, snaps };
  }
  const solidEdgeCache = new WeakMap();
  function solidEdges(e) { let m = solidEdgeCache.get(e); if (!m) solidEdgeCache.set(e, m = edgeModel(Solid3D.edgeSegs(e))); return m; }
  /* every edge a point can be calculated on: the solids' edges, and drawn objects (lines, circles ...) in space or beside a solid */
  let spaceEdges = null, spaceFor = null, spaceScr = null, spaceScrKey = '';
  function edgesInSpace() {
    if (spaceEdges && spaceFor === snapPts) return spaceEdges;
    spaceFor = snapPts; spaceScr = null;
    const list = gSolids.children.map((o) => ({ id: o.userData.id, m: solidEdges(o.userData.e), flat: false }));
    const skip = new Set(['solid', 'dim', 'hatch', 'text', 'mtext', 'table', 'gdtol', 'datum', 'attdef', 'image', 'leader']);
    const raised = (e) => Ent.hasPlane(e) || !!e.z || e.type === 'poly3d' || e.type === 'helix' || Ent.isTall(e);
    const ents = lastEnts.filter((e) => e.id != null && !skip.has(e.type));
    let left = 60000;
    if (list.length || ents.some(raised)) for (const e of ents) {
      const ks = segsOf(e.id); if (!ks || ks.length > 4000 || (left -= ks.length) < 0) continue;
      const a = new Float64Array(6 * ks.length); ks.forEach((k, i) => { for (let j = 0; j < 6; j++) a[6 * i + j] = seg2d[6 * k + j]; });
      list.push({ id: e.id, m: edgeModel(a), flat: !raised(e) });
    }
    return (spaceEdges = list);
  }
  const lineAt = (a, d, ray) => {      // parameter on a + k d nearest the line of sight
    const o = [ray.origin.x, ray.origin.y, ray.origin.z], r = [ray.direction.x, ray.direction.y, ray.direction.z], w = vs.sub(a, o), dd = vs.dot(d, d), b = vs.dot(d, r), den = dd - b * b;
    return den > 1e-9 * dd ? (b * vs.dot(r, w) - vs.dot(d, w)) / den : null;
  };
  function meet(A, B, tol) {      // where two edges (straight or round) really cross in space
    const out = [];
    const lineCircle = (a, d, C) => {
      const k = vs.dot(d, C.n), h = vs.dot(vs.sub(a, C.c), C.n), D = vs.len(d);
      if (Math.abs(k) < 1e-9 * D) {
        if (Math.abs(h) > tol) return [];
        const m = vs.sub(a, C.c), qa = D * D, qb = vs.dot(m, d), q = qb * qb - qa * (vs.dot(m, m) - C.r * C.r);
        if (q < -2 * tol * C.r * qa) return []; const w = Math.sqrt(Math.max(0, q));
        return [(-qb - w) / qa, (-qb + w) / qa].map((t) => vs.at(a, d, t));
      }
      const p = vs.at(a, d, -h / k); return Math.abs(vs.len(vs.sub(p, C.c)) - C.r) <= tol ? [p] : [];
    };
    if (A.arc && !B.arc) return meet(B, A, tol);
    if (!A.arc && !B.arc) {
      const w = vs.sub(A.a, B.a), aa = vs.dot(A.d, A.d), bb = vs.dot(B.d, B.d), ab = vs.dot(A.d, B.d), den = aa * bb - ab * ab; if (den < 1e-12 * aa * bb) return out;
      const aw = vs.dot(A.d, w), bw = vs.dot(B.d, w), p = vs.at(A.a, A.d, (ab * bw - bb * aw) / den), q = vs.at(B.a, B.d, (aa * bw - ab * aw) / den);
      if (vs.len(vs.sub(p, q)) <= tol) out.push(p);
    } else if (!A.arc) out.push(...lineCircle(A.a, A.d, B.arc));
    else {
      const P = A.arc, Q = B.arc, d = vs.cross(P.n, Q.n), dd = vs.dot(d, d); let a, u;
      if (dd > 1e-12) {      // the line both planes share
        const hp = vs.dot(P.n, P.c), hq = vs.dot(Q.n, Q.c), x = vs.cross(Q.n, d), y = vs.cross(d, P.n); a = [0, 1, 2].map((i) => (hp * x[i] + hq * y[i]) / dd); u = d;
      } else {
        const c = vs.sub(Q.c, P.c), L = vs.len(c); if (L < tol || Math.abs(vs.dot(c, P.n)) > tol) return out;
        a = vs.at(P.c, c, (L * L + P.r * P.r - Q.r * Q.r) / (2 * L * L)); u = vs.cross(P.n, c);
      }
      for (const p of lineCircle(a, u, P)) if (Math.abs(vs.len(vs.sub(p, Q.c)) - Q.r) <= tol) out.push(p);
    }
    return out;
  }
  const onPiece = (E, p, tol) => { const t = vs.dot(vs.sub(p, E.a), E.d) / vs.dot(E.d, E.d), s = tol / vs.len(E.d) + (E.arc ? 1e-4 : 0); return t >= -s && t <= 1 + s && vs.len(vs.sub(p, vs.at(E.a, E.d, t))) <= (E.arc ? 0.02 * E.arc.r + tol : tol); };
  function spaceScreen(list) {
    const r = rects().cv, key = viewKey();
    if (!spaceScr || spaceScrKey !== key) {
      spaceScrKey = key; const c = cam(), v = new THREE.Vector3(); c.updateMatrixWorld(); c.matrixWorldInverse.copy(c.matrixWorld).invert();
      const M = new THREE.Matrix4().multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse);
      spaceScr = list.map(({ m }) => { const S = m.seg, o = new Float32Array(S.length / 3 * 2); for (let i = 0; i < S.length / 3; i++) { v.set(S[3 * i], S[3 * i + 1], S[3 * i + 2]).applyMatrix4(M); const ok = v.z >= -1 && v.z <= 1; o[2 * i] = ok ? (v.x + 1) / 2 * r.width : NaN; o[2 * i + 1] = ok ? (1 - v.y) / 2 * r.height : NaN; } return o; });
    }
  }
  /* intersection, apparent intersection, perpendicular, tangent and nearest on edges in space. base: world point or null */
  function edgeSnap(cx, cy, modes, base, ap) {
    if (!['int', 'appint', 'per', 'tan', 'nea'].some((k) => modes[k])) return null;
    const list = edgesInSpace(); if (!list.length) return null;
    const r = rects().cv, sx = cx - r.left, sy = cy - r.top;
    spaceScreen(list);
    let near = [], big = 1;
    list.forEach((L, li) => {
      const q = spaceScr[li], S = L.m.seg;
      for (let i = 0, k = 0; i < q.length; i += 4, k++) {
        const ax = q[i], ay = q[i + 1], bx = q[i + 2], by = q[i + 3];
        if (!(Math.max(ax, bx) >= sx - ap && Math.min(ax, bx) <= sx + ap && Math.max(ay, by) >= sy - ap && Math.min(ay, by) <= sy + ap)) continue;
        const d = G.distPtSeg({ x: sx, y: sy }, { x: ax, y: ay }, { x: bx, y: by }); if (d > ap) continue;
        const o = 6 * k, a = [S[o], S[o + 1], S[o + 2]], b = [S[o + 3], S[o + 4], S[o + 5]], ai = L.m.arcOf[k];
        if (vs.len(vs.sub(b, a)) < 1e-9) continue;
        big = Math.max(big, ...a.map(Math.abs));
        near.push({ a, d: vs.sub(b, a), arc: ai >= 0 ? L.m.arcs[ai] : null, li, flat: L.flat, v0: L.m.ends[2 * k], v1: L.m.ends[2 * k + 1], dist: d, scr: [ax, ay, bx, by] });
      }
    });
    if (!near.length) return null;
    near.sort((a, b) => a.dist - b.dist); near = near.slice(0, 40);
    const tol = Math.max(1e-5, 2e-7 * big); let best = null, bd = ap, bz = Infinity;
    const offer = (p, k) => { const s = toScreen(p), d = Math.hypot(s[0] - sx, s[1] - sy); if (s[2] < -1 || s[2] > 1 || d > ap) return; if (d < bd - 0.5 || (d < bd + 0.5 && s[2] < bz)) { bd = d; bz = s[2]; best = [p[0], p[1], p[2], k]; } };
    raycaster.setFromCamera(ndcOf(cx, cy), cam());
    if (modes.int || modes.appint) for (let i = 0; i < near.length; i++) for (let j = i + 1; j < near.length; j++) {
      const A = near[i], B = near[j];
      if ((A.flat && B.flat) || (A.li === B.li && ((A.arc && A.arc === B.arc) || A.v0 === B.v0 || A.v0 === B.v1 || A.v1 === B.v0 || A.v1 === B.v1))) continue;      // flat pairs: the 2D search; neighbours: a corner
      let real = false;
      for (const p of meet(A, B, tol)) if (onPiece(A, p, tol) && onPiece(B, p, tol)) { real = true; if (modes.int) offer(p, 'int'); }
      if (!real && modes.appint) {
        const [x1, y1, x2, y2] = A.scr, [x3, y3, x4, y4] = B.scr, den = (x2 - x1) * (y4 - y3) - (y2 - y1) * (x4 - x3); if (Math.abs(den) < 1e-6) continue;
        const t = ((x3 - x1) * (y4 - y3) - (y3 - y1) * (x4 - x3)) / den, u = ((x3 - x1) * (y2 - y1) - (y3 - y1) * (x2 - x1)) / den; if (t < 0 || t > 1 || u < 0 || u > 1) continue;
        raycaster.setFromCamera(ndcOf(r.left + x1 + t * (x2 - x1), r.top + y1 + t * (y2 - y1)), cam());
        for (const E of [A, B]) { const k = lineAt(E.a, E.d, raycaster.ray); if (k != null) offer(vs.at(E.a, E.d, k), 'appint'); }      // the nearer edge wins
      }
    }
    if (base && (modes.per || modes.tan)) for (const E of near) {
      const C = E.arc;
      if (!C) { if (modes.per) { const p = vs.at(E.a, E.d, vs.dot(vs.sub(base, E.a), E.d) / vs.dot(E.d, E.d)); if (onPiece(E, p, tol) && vs.len(vs.sub(p, base)) > tol) offer(p, 'per'); } continue; }
      const h = vs.dot(vs.sub(base, C.c), C.n), f = vs.sub(vs.at(base, C.n, -h), C.c), L = vs.len(f); if (L < tol) continue;
      const u = f.map((q) => q / L);
      if (modes.per) for (const k of [C.r, -C.r]) { const p = vs.at(C.c, u, k); if (onPiece(E, p, tol) && vs.len(vs.sub(p, base)) > tol) offer(p, 'per'); }
      if (modes.tan && Math.abs(h) <= tol && L > C.r + tol) { const w = vs.cross(C.n, u), c = C.r / L, n = Math.sqrt(1 - c * c); for (const g of [n, -n]) { const p = vs.at(vs.at(C.c, u, C.r * c), w, C.r * g); if (onPiece(E, p, tol)) offer(p, 'tan'); } }
    }
    if (!best && modes.nea) {
      raycaster.setFromCamera(ndcOf(cx, cy), cam());
      for (const E of near) {
        const k = lineAt(E.a, E.d, raycaster.ray); if (k == null) continue; let p = vs.at(E.a, E.d, Math.max(0, Math.min(1, k)));
        if (E.arc) { const f = vs.sub(p, E.arc.c), g = vs.at(f, E.arc.n, -vs.dot(f, E.arc.n)); p = vs.at(E.arc.c, g, E.arc.r / vs.len(g)); }
        offer(p, 'nea');
      }
    }
    return best;
  }
  /* ---------- dimensioning in space ----------
     A dimension is flat: it lies on a plane. In 3D the dimension commands take the edge of a solid under the pointer (a circle, an arc or a
     line) as if it were a drawn object, and lay the dimension on that edge's plane, turned so that it reads from where the user looks. */
  const dimCmd = () => { const c = I().cmd ? I().cmd() : null; return c && /^DIM(LINEAR|ALIGNED|ROTATED|RADIUS|DIAMETER|ANGULAR|ARC|JOGGED|CENTER)?$|^CENTERMARK$/.test(c.name) ? c : null; };
  const NOTE = new Set(['dim', 'leader', 'text', 'mtext', 'gdtol', 'datum']);      // never what a new dimension measures: look past them
  const V3 = (a) => V(a[0], a[1], a[2]), A3 = (p) => [p.x, p.y, p.z || 0], unit = (a) => { const L = vs.len(a); return [a[0] / L, a[1] / L, a[2] / L]; };
  const local = (pl, w) => (pl ? Ent.planeFrom3D(pl, V3(w)) : { x: w[0], y: w[1] });
  const offPlane = (pl, w) => (pl ? vs.dot(vs.sub(w, A3(pl.o)), A3(planeNormal(pl))) : w[2]);
  const viewRight = () => { const q = new THREE.Vector3().crossVectors(st.up, st.dir); return [q.x, q.y, q.z]; };
  const sameAsXY = (pl) => (isXY(pl) ? null : pl);
  function planeWithNormal(o, n) {      // axes that read well: like the ground when level, else to the right and up as seen by the user
    n = unit(n); if (Math.abs(n[2]) > 0.9999) return sameAsXY({ o: V(0, 0, o[2]), x: V(1, 0, 0), y: V(0, 1, 0) });
    if (vs.dot(n, A3(st.dir)) < 0) n = n.map((q) => -q);
    const x = unit(vs.cross([0, 0, 1], n)), y = vs.cross(n, x); return { o: V3(o), x: V3(x), y: V3(y) };
  }
  function planeThrough(a, b) {         // through two points: level when they are, else upright
    const d = vs.sub(b, a), h = [d[0], d[1], 0], base = VIEW_PLANES[st.view];
    if (base && Math.abs(vs.dot(d, A3(planeNormal(base)))) < 1e-6) return planeForPoint(V3(a));
    if (Math.abs(d[2]) < 1e-6) return planeWithNormal(a, [0, 0, 1]);
    if (vs.len(h) > 1e-6) return planeWithNormal(a, vs.cross(h, [0, 0, 1]));
    const v = A3(st.dir); return planeWithNormal(a, Math.abs(v[0]) > Math.abs(v[1]) ? [v[0], 0, 0] : Math.abs(v[1]) > 1e-9 ? [0, v[1], 0] : [0, -1, 0]);      // a vertical line: the side facing the user
  }
  /* The solid edge at the pointer: { a, b } or { arc }, with verts. opt.id: only this solid; opt.arcs: round edges only, however far (a click on the wall of a hole). */
  function edgeUnder(cx, cy, opt = {}) {
    const all = edgesInSpace(), r = rects().cv, sx = cx - r.left, sy = cy - r.top, ap = opt.arcs ? 1e9 : 10, c = []; spaceScreen(all);
    all.forEach((L, li) => {
      const e = W().api.get(L.id); if (!e || e.type !== 'solid' || (opt.id != null && L.id !== opt.id)) return;
      const q = spaceScr[li];
      for (let k = 0; k < L.m.arcOf.length; k++) {
        const ai = L.m.arcOf[k]; if (opt.arcs && ai < 0) continue;
        const A = { x: q[4 * k], y: q[4 * k + 1] }, B = { x: q[4 * k + 2], y: q[4 * k + 3] }; if (!(A.x + B.x + A.y + B.y < 1e9)) continue;
        const d = G.distPtSeg({ x: sx, y: sy }, A, B); if (d <= ap) c.push({ d, k, ai, L, A, B });
      }
    });
    c.sort((p, q) => p.d - q.d);
    const seen = new Set(), wire = st.style.includes('Wireframe');
    for (const h of c) {
      const key = h.L.id + '|' + (h.ai >= 0 ? 'a' + h.ai : h.k); if (seen.has(key)) continue; seen.add(key); if (seen.size > 16) break;
      const S = h.L.m.seg, o = 6 * h.k, a = [S[o], S[o + 1], S[o + 2]], b = [S[o + 3], S[o + 4], S[o + 5]], arc = h.ai >= 0 ? h.L.m.arcs[h.ai] : null;
      const hit = { id: h.L.id, a, b, arc, poly: arc ? null : [a, b] };
      if (arc) { hit.poly = []; h.L.m.arcOf.forEach((v, k) => { if (v === h.ai) hit.poly.push([S[6 * k], S[6 * k + 1], S[6 * k + 2]], [S[6 * k + 3], S[6 * k + 4], S[6 * k + 5]]); }); hit.mid = [0, 1, 2].map((i) => S[6 * h.L.m.arcOf.indexOf(h.ai) + i]); }
      if (wire) return hit;
      // an edge hidden behind a face is not what the user points at
      const t = G.projT({ x: sx, y: sy }, h.A, h.B), u = Math.max(0, Math.min(1, t)), px = h.A.x + (h.B.x - h.A.x) * u, py = h.A.y + (h.B.y - h.A.y) * u, f = pickSolid(r.left + px, r.top + py);
      if (f) { const kk = lineAt(a, vs.sub(b, a), raycaster.ray), w = vs.at(a, vs.sub(b, a), Math.max(0, Math.min(1, kk || 0))), dist = vs.dot(vs.sub(w, A3(raycaster.ray.origin)), A3(raycaster.ray.direction)); if (f.distance < dist - Math.max(0.02 * vs.len(vs.sub(b, a)), 2 * st.halfH / r.height * 3)) continue; }
      return hit;
    }
    return null;
  }
  /* that edge as a drawn object on plane pl */
  function edgeEntity(E, pl) {
    if (!E.arc) { const a = local(pl, E.a), b = local(pl, E.b); return { type: 'line', x1: tidy(a.x), y1: tidy(a.y), x2: tidy(b.x), y2: tidy(b.y) }; }
    const C = E.arc, c = local(pl, C.c); if (C.closed) return { type: 'circle', cx: tidy(c.x), cy: tidy(c.y), r: tidy(C.r) };
    const seg = E.poly, m = E.poly, ang = (w) => { const q = local(pl, w); return Math.atan2(q.y - c.y, q.x - c.x); };
    // the two loose ends of the arc: the vertices that occur once
    const n = new Map(); for (const w of seg) { const k = w.map((v) => v.toFixed(5)).join(); n.set(k, n.has(k) ? null : w); }
    const [p, q] = [...n.values()].filter(Boolean); let a1 = ang(p), a2 = ang(q); const mid = ang(m[2 * (m.length >> 2) + 1] === p ? m[0] : m.find((w) => n.get(w.map((v) => v.toFixed(5)).join()) === null) || m[0]);
    if (!G.angInArc(G.normAng(mid), G.normAng(a1), G.normAng(a2))) [a1, a2] = [a2, a1];
    return { type: 'arc', cx: tidy(c.x), cy: tidy(c.y), r: tidy(C.r), a1: G.normAng(a1), a2: G.normAng(a2) };
  }
  const edgePlane = (E) => { if (E.arc) return planeWithNormal(E.arc.c, E.arc.n); return planeThrough(E.a, E.b); };
  const wantsArc = (c) => /^DIM(RADIUS|DIAMETER|ARC|JOGGED|CENTER)$|^CENTERMARK$/.test(c.name);
  /* Put the running command on another plane without disturbing what it already holds: the world points in keep stay where they are although
     their flat coordinates are kept too. keep: [flat, world] (one or two of them). */
  function replane(c, pl, keep) {
    let x = A3(pl ? pl.x : V(1, 0, 0)), y = A3(pl ? pl.y : V(0, 1, 0)); const [l0, w0] = keep[0];
    if (keep[1]) {
      const [l1, w1] = keep[1], n = vs.cross(x, y), t = Math.atan2(l1.y - l0.y, l1.x - l0.x), d = unit(vs.sub(w1, w0)), w = vs.cross(n, d), cs = Math.cos(t), sn = Math.sin(t);
      x = [0, 1, 2].map((i) => d[i] * cs - w[i] * sn); y = [0, 1, 2].map((i) => d[i] * sn + w[i] * cs);
    }
    c.plane = { o: V3(vs.at(vs.at(w0, x, -l0.x), y, -l0.y)), x: V3(x), y: V3(y) };
  }
  const toWorld = (pl, q) => A3(pl ? Ent.planeTo3D(pl, q) : { x: q.x, y: q.y, z: 0 });
  /* before a clicked point is handed to a dimension command: turn its plane when the point lies off it */
  function dimPlaneFor(c, r, p) {
    const w = A3(p), first = /first extension line origin/i.test(r.prompt || '');
    if (c.name === 'DIM' && first) {
      const t = dimTarget; c.plane = undefined; if (t) { c.plane = t.plane; return; }
    }
    if (c.plane === undefined || !r.base) return;
    if (Math.abs(offPlane(c.plane, w)) < 1e-6) return;
    const b = toWorld(c.plane, r.base); if (vs.len(vs.sub(w, b)) < 1e-9) return;
    if (/second extension line|first angle endpoint/i.test(r.prompt || '')) { replane(c, planeThrough(b, w), [[r.base, b]]); c.dimP1 = { ...local(c.plane, w) }; } else if (/second angle endpoint/i.test(r.prompt || '') && c.dimP1) {
      const p1 = toWorld(c.plane, c.dimP1), n = vs.cross(vs.sub(p1, b), vs.sub(w, b)); if (vs.len(n) > 1e-9) replane(c, planeWithNormal(b, n), [[r.base, b], [c.dimP1, p1]]);
    }
  }
  /* an object picked for a dimension: the edge of a solid stands in for the solid. Returns { id, pt } for the command, or null */
  function dimPick(c, id, cx, cy, p) {
    let ent = id ? W().api.get(id) : null;
    if (!ent || NOTE.has(ent.type)) { const h = pickSolid(cx, cy); ent = h ? W().api.get(h.object.userData.id) : null; }
    if (ent && ent.type !== 'solid') {
      if (Ent.hasPlane(ent) && c.plane == null) c.plane = JSON.parse(JSON.stringify(ent.plane));      // the dimension belongs on the object's plane
      return null;
    }
    const E = edgeUnder(cx, cy, { id: ent ? ent.id : undefined }) , hit = wantsArc(c) && !(E && E.arc) && ent ? edgeUnder(cx, cy, { id: ent.id, arcs: true }) || E : E;
    if (!hit) return null;
    c.edges = c.edges || {};
    const old = Object.values(c.edges)[0], fits = (pl) => hit.poly.every((w) => Math.abs(offPlane(pl, w)) < 1e-4);
    if (c.plane === undefined || !old) { if (c.plane === undefined || c.plane === null || !fits(c.plane)) c.plane = edgePlane(hit); }
    else if (!fits(c.plane)) {      // second line of an angle: the plane both lines lie in; what was picked first is rewritten for it
      const n = vs.cross(vs.sub(old._E.b, old._E.a), vs.sub(hit.b, hit.a));
      if (vs.len(n) > 1e-9) {
        const pw = toWorld(c.plane, old._pt); c.plane = planeWithNormal(old._E.a, n);
        if (fits(c.plane)) { Object.assign(old, edgeEntity(old._E, c.plane)); Object.assign(old._pt, local(c.plane, pw)); } else { W().log('These two edges do not lie in one plane.', 'muted'); return { id: null }; }
      }
    }
    raycaster.setFromCamera(ndcOf(cx, cy), cam());
    const k = lineAt(hit.a, vs.sub(hit.b, hit.a), raycaster.ray), pt = local(c.plane, vs.at(hit.a, vs.sub(hit.b, hit.a), Math.max(0, Math.min(1, k || 0)))), key = '~edge' + Object.keys(c.edges).length;
    const v = edgeEntity(hit, c.plane); v.id = key; v.layer = ent ? ent.layer : '0';
    Object.defineProperty(v, '_E', { value: hit, enumerable: false }); Object.defineProperty(v, '_pt', { value: pt, enumerable: false });
    c.edges[key] = v; return { id: key, pt };
  }
  /* what the smart DIM command would dimension at the pointer: { ...line | circle | arc, plane } or null. A snapped point counts as a point. */
  let dimTarget = null, hoverEdge = null;
  function findDimTarget(cx, cy, id) {
    if (snapHit && ['end', 'quad', 'cen', 'int', 'node'].includes(snapHit[3])) return null;
    const ent = id ? W().api.get(id) : null;
    if (ent && ent.type !== 'solid' && !NOTE.has(ent.type)) { const pl = Ent.hasPlane(ent) ? ent.plane : null, w = planePoint(cx, cy, pl), g = Ent.segAt(ent, pl ? Ent.planeFrom3D(pl, w) : w); return g && ['line', 'circle', 'arc'].includes(g.type) ? { ...g, plane: pl, _hid: id } : null; }
    const E = edgeUnder(cx, cy); if (!E) return null; hoverEdge = E;
    const pl = edgePlane(E); return { ...edgeEntity(E, pl), plane: pl };
  }
  function findSnap3D(cx, cy, rq, cobj) {
    const r = rects().cv, sx = cx - r.left, sy = cy - r.top;
    const one = I().oneShot ? I().oneShot() : null;   // a typed or picked one-time snap (MID, END, NONE ...)
    if (!(W().S.osnap || one) || one === 'none' || rq.noSnap) return null;
    const ap = W().S.aperture || 12, modes = one ? { [one]: true } : (W().S.osnapModes || {});
    let best = null, bd = ap;
    const scr = snapScreen();
    for (let i = 0; i < snapPts.length; i++) {
      const dx = scr[2 * i] - sx, dy = scr[2 * i + 1] - sy;
      if (dx > bd || dx < -bd || dy > bd || dy < -bd) continue;
      const k = snapPts[i][3]; if (one ? !modes[k] : modes[k] === false) continue;   // a snap type switched off in Drafting Settings
      const d = Math.hypot(dx, dy); if (d < bd) { bd = d; best = snapPts[i]; }
    }
    /* Intersection, perpendicular, tangent and nearest are found by the 2D search on the working plane (XY, Front, Right, tilted or Dynamic UCS) */
    const pl = cobj && cobj.plane !== undefined ? cobj.plane : VIEW_PLANES[st.view] || lastDynPlane || null;
    if (I().findSnapAt) {
      const n = planeNormal(pl), vn = Math.abs(n.x * st.dir.x + n.y * st.dir.y + n.z * st.dir.z);
      if (vn > 0.1) {
        const pw = planePoint(cx, cy, pl);
        const lp = pl && Ent.planeFrom3D ? Ent.planeFrom3D(pl, pw) : { x: pw.x, y: pw.y };
        // a drawing command's base point is already flat on its plane; a solid command's is a world point
        const solidB = !cobj || SOLID_CMDS.has(cobj.name), base = !rq.base ? null : solidB ? (Math.abs(offPlane(pl, A3(rq.base))) > 1e-9 ? null : local(pl, A3(rq.base))) : rq.base;
        const q = I().findSnapAt({ x: lp.x, y: lp.y }, r.height / (2 * st.halfH) * Math.max(0.2, vn), base, rq.ignoreId, pl);
        if (q) {
          const w3 = pl && Ent.planeTo3D ? Ent.planeTo3D(pl, q) : { x: q.x, y: q.y, z: 0 };
          const t = toScreen([w3.x, w3.y, w3.z || 0]), d = Math.hypot(t[0] - sx, t[1] - sy);
          if (d < ap && (!best || (q.k !== 'nea' && d < bd - 2))) { best = [w3.x, w3.y, w3.z || 0, q.k]; bd = d; }
        }
      }
    }
    /* the same on edges of solids and on objects in space */
    const cp = cobj && !SOLID_CMDS.has(cobj.name) ? cobj.plane : null, bw = rq.base ? (cp ? Ent.planeTo3D(cp, rq.base) : rq.base) : null;
    const h = edgeSnap(cx, cy, modes, bw ? [bw.x, bw.y, bw.z || 0] : null, ap);
    if (h) { const t = toScreen(h), d = Math.hypot(t[0] - sx, t[1] - sy); if (!best || best[3] === 'nea' || (h[3] !== 'nea' && d < bd - 2)) best = h; }
    return best;
  }
  /* Object snap tracking: rest on a snap point to acquire it (rest on it again to drop it); the pointer then locks to lines through
     the acquired points along the working plane's axes (plus the polar angles with Polar on, plus Z for solid commands), and to where
     two such lines cross. The list of points is shared with the 2D view. */
  let trackHit = null, polarHit = null, acqKey = '', acqTimer = null;
  const wantsPoint = (r) => !!r && ['point', 'distance', 'angle'].includes(r.type);
  function trackedWorld(pl) {
    const list = I().tracked ? I().tracked() : [];
    return list.map((t) => {
      let w = t._w ? { x: t._w.x, y: t._w.y, z: t._w.z || 0 } : pl ? Ent.planeTo3D(pl, t) : { x: t.x, y: t.y, z: t.z || 0 };
      if (pl) w = Ent.planeTo3D(pl, Ent.planeFrom3D(pl, w));      // on the plane being drawn on
      return new THREE.Vector3(w.x, w.y, w.z || 0);
    });
  }
  function findTrack(cx, cy, pl, solid) {
    const pts = trackedWorld(pl); if (!pts.length) return null;
    const r = rects().cv, sx = cx - r.left, sy = cy - r.top, S = W().S || {}, ppu = r.height / (2 * st.halfH);
    const ax = pl ? pl.x : V(1, 0, 0), ay = pl ? pl.y : V(0, 1, 0), dirs = [];
    const angs = [0, 90]; if (S.polar) for (let k = 1; k * S.polarInc < 180; k++) if ((k * S.polarInc) % 90) angs.push(k * S.polarInc);
    for (const a of angs) { const c = Math.cos(G.rad(a)), n = Math.sin(G.rad(a)); dirs.push(new THREE.Vector3(ax.x * c + ay.x * n, ax.y * c + ay.y * n, (ax.z || 0) * c + (ay.z || 0) * n)); }
    if (solid) dirs.push(new THREE.Vector3(0, 0, 1));
    raycaster.setFromCamera(ndcOf(cx, cy), cam());
    const ro = raycaster.ray.origin, rd = raycaster.ray.direction, cands = [];
    for (const t of pts) for (const u of dirs) {
      const b = u.dot(rd), den = 1 - b * b; if (den < 1e-3) continue;      // seen end-on
      const w0 = t.clone().sub(ro), k = (b * rd.dot(w0) - u.dot(w0)) / den, q = t.clone().addScaledVector(u, k), s = toScreen([q.x, q.y, q.z]);
      const d = Math.hypot(s[0] - sx, s[1] - sy);
      if (s[2] >= -1 && s[2] <= 1 && d < 8) cands.push({ t, u, q, d });
    }
    if (!cands.length) return null;
    cands.sort((a, b) => a.d - b.d);
    for (let i = 0; i < cands.length; i++) for (let j = i + 1; j < cands.length; j++) {
      const A = cands[i], B = cands[j], b = A.u.dot(B.u), den = 1 - b * b; if (den < 1e-9 || A.t === B.t) continue;
      const w0 = A.t.clone().sub(B.t), dA = A.u.dot(w0), dB = B.u.dot(w0);
      const X = A.t.clone().addScaledVector(A.u, (b * dB - dA) / den), Y = B.t.clone().addScaledVector(B.u, (dB - b * dA) / den);
      if (X.distanceTo(Y) * ppu > 0.5) continue;                             // the lines pass each other in space
      const s = toScreen([X.x, X.y, X.z]);
      if (Math.hypot(s[0] - sx, s[1] - sy) < 12) return { p: X, lines: [A, B] };
    }
    return { p: cands[0].q, lines: [cands[0]] };
  }
  /* called on every pointer move: the pause on a snap point that acquires it */
  function acquireTrack() {
    const r = req(), S = W().S || {};
    if (!S.otrack || !snapHit || !wantsPoint(r) || !I().toggleTracked) { acqKey = ''; clearTimeout(acqTimer); return; }
    const key = snapHit.slice(0, 3).map((v) => (v || 0).toFixed(9)).join();
    if (key === acqKey) return;
    acqKey = key; clearTimeout(acqTimer);
    const w = { x: snapHit[0], y: snapHit[1], z: snapHit[2] || 0 };
    acqTimer = setTimeout(() => {
      if (!active() || !wantsPoint(req())) return;
      const cobj = I().cmd ? I().cmd() : null, lp = cobj && cobj.plane ? Ent.planeFrom3D(cobj.plane, w) : w;
      I().toggleTracked({ x: lp.x, y: lp.y, _w: w }); drawCursor();
    }, 420);
  }
  function compute3DPoint(cx, cy) {
    snapHit = null; trackHit = null; polarHit = null;
    {
      const rq0 = req(), cm = I().cmd ? I().cmd() : null;
      if (wantsPoint(rq0) && !rq0.screen) {
        snapHit = findSnap3D(cx, cy, rq0, cm);
        if (snapHit) return new THREE.Vector3(snapHit[0], snapHit[1], snapHit[2]);
        const solid = !cm || SOLID_CMDS.has(cm.name);
        trackHit = findTrack(cx, cy, solid ? null : cm.plane !== undefined ? cm.plane : VIEW_PLANES[st.view] || workingPlane() || null, solid);
        if (trackHit) return trackHit.p.clone();
      }
    }
    const cobj = I().cmd ? I().cmd() : null;
    const rq = req();
    if (rq && rq.screen) return planeAtTarget(cx, cy);      // ZOOM: a place on the screen, no snapping
    const wpAct = cobj && cobj.plane !== undefined ? cobj.plane : VIEW_PLANES[st.view];
    const applyGridOrthoPolar = (out, wp) => {
      if (!rq || !['point', 'distance', 'angle'].includes(rq.type)) return out;
      const S = W().S || {};
      if (!S.snap && !S.ortho && !S.polar) return out;
      const pl = wp || { o: V(0, 0, 0), x: V(1, 0, 0), y: V(0, 1, 0) };
      let lp = Ent.planeFrom3D ? Ent.planeFrom3D(pl, { x: out.x, y: out.y, z: out.z }) : { x: out.x, y: out.y };
      const grid = S.gridSize || 10;
      if (S.snap && grid > 0) lp = { x: Math.round(lp.x / grid) * grid, y: Math.round(lp.y / grid) * grid };
      if (rq.base && !rq.noOrtho) {
        const b3 = !cobj || SOLID_CMDS.has(cobj.name) ? rq.base : Ent.planeTo3D(pl, rq.base);
        const lb = Ent.planeFrom3D ? Ent.planeFrom3D(pl, b3) : { x: b3.x, y: b3.y };
        const dx = lp.x - lb.x, dy = lp.y - lb.y, len = Math.hypot(dx, dy);
        if (len > 1e-9) {
          if (S.ortho) {
            lp = Math.abs(dx) >= Math.abs(dy) ? { x: lp.x, y: lb.y } : { x: lb.x, y: lp.y };
          } else if (S.polar) {
            const step = G.rad(S.polarInc || 45), k = Math.round(Math.atan2(dy, dx) / step) * step, al = dx * Math.cos(k) + dy * Math.sin(k);
            const on = { x: lb.x + al * Math.cos(k), y: lb.y + al * Math.sin(k) }, w0 = Ent.planeTo3D(pl, lp), w1 = Ent.planeTo3D(pl, on), wb = Ent.planeTo3D(pl, lb);
            const s0 = toScreen([w0.x, w0.y, w0.z || 0]), s1 = toScreen([w1.x, w1.y, w1.z || 0]), sb = toScreen([wb.x, wb.y, wb.z || 0]);
            if (Math.hypot(s0[0] - s1[0], s0[1] - s1[1]) < 10 && Math.hypot(s0[0] - sb[0], s0[1] - sb[1]) > 10) { lp = on; polarHit = { a: sb, b: s1, len: Math.abs(al), ang: k }; }
          }
        }
      }
      const w3 = Ent.planeTo3D ? Ent.planeTo3D(pl, lp) : { x: lp.x, y: lp.y, z: pl.o.z || 0 };
      return new THREE.Vector3(w3.x, w3.y, w3.z || 0);
    };
    if (cobj && cobj.plane !== undefined) { lastDynPlane = null; return applyGridOrthoPolar(planePoint(cx, cy, cobj.plane), cobj.plane); }
    /* Dynamic UCS: while drawing a 2D command in 3D, follow the solid face under the cursor */
    lastDynPlane = null;
    if (W().S && W().S.dynamicUcs && (!cobj || !SOLID_CMDS.has(cobj.name))) {
      const h = pickSolid(cx, cy);
      if (h && h.face) {
        const n = h.face.normal.clone().transformDirection(h.object.matrixWorld);
        const pl = planeFromNormal([h.point.x, h.point.y, h.point.z], [n.x, n.y, n.z]);
        if (pl) { lastDynPlane = pl; return applyGridOrthoPolar(planePoint(cx, cy, pl), pl); }
      }
    }
    const vp = VIEW_PLANES[st.view];
    if (vp && (!cobj || !SOLID_CMDS.has(cobj.name))) return applyGridOrthoPolar(planePoint(cx, cy, vp), vp);
    const h = pickSolid(cx, cy);
    if (h) return h.point.clone();
    const basePl = !vp && rq && rq.base && !rq.zDir && Math.abs(rq.base.z || 0) > 1e-6 ? { o: V(0, 0, rq.base.z || 0), x: V(1, 0, 0), y: V(0, 1, 0) } : (vp || null);
    return applyGridOrthoPolar(planePoint(cx, cy, basePl), basePl);
  }
  function gripAt3D(cx, cy) {
    const sel = W().selection;
    if (!sel.size || sel.size > 50) return null;
    const r = rects().cv, sx = cx - r.left, sy = cy - r.top;
    for (const id of sel) {
      const e = W().api.get(id);
      if (!e || !W().api.editable(id) || e.type === 'solid') continue;
      const gs = Ent.grips(e);
      for (let i = 0; i < gs.length; i++) {
        const w = pt3(e, gs[i]), s = toScreen([w.x, w.y, w.z]);
        if (s[2] >= -1 && s[2] <= 1 && Math.abs(s[0] - sx) <= 7 && Math.abs(s[1] - sy) <= 7) {
          return { id, index: i, plane: e.plane || null };
        }
      }
    }
    return null;
  }
  function setCursor(p) {
    cursor3 = Object.assign({ x: p.x, y: p.y, z: p.z }, {});
    const f = (x) => Ent.fmt(x);
    const co = $('#coords'); if (co) co.textContent = `${f(p.x)}, ${f(p.y)}, ${f(p.z)}`;
  }
  const req = () => I().req();
  function orbitBy(dx, dy) {
    const T = THREE, k = 0.008;
    const Z = new T.Vector3(0, 0, 1);
    if (Math.abs(st.dir.z) > 0.999) st.up.applyAxisAngle(Z, -dx * k).normalize();
    st.dir.applyAxisAngle(Z, -dx * k);
    const right = new T.Vector3().crossVectors(st.up, st.dir).normalize();
    const nd = st.dir.clone().applyAxisAngle(right, -dy * k);
    if (Math.abs(nd.z) < 0.999) st.dir.copy(nd);
    st.dir.normalize();
    st.up.copy(Math.abs(st.dir.z) > 0.999 ? new T.Vector3(-right.y, right.x, 0).normalize() : Z);
    st.view = 'Custom';
    if (st.style === '2D Wireframe') st.style = 'Wireframe';
    finishQuiet();
  }
  function finishQuiet() { updateLabel(); I().render(); }
  /* ---------------- interactive 3D gizmos (Move arrows/planes, Rotate rings, Scale handles) ---------------- */
  let gizmoHover = null, gizmoDrag = null;
  const GIZMO_AXES = [
    { key: 'X', v: [1, 0, 0], col: '#ff4d4d' },
    { key: 'Y', v: [0, 1, 0], col: '#4dff6a' },
    { key: 'Z', v: [0, 0, 1], col: '#4d9dff' },
  ];
  const GIZMO_PLANES = [
    { key: 'XY', u: [1, 0, 0], w: [0, 1, 0], n: [0, 0, 1], col: '#4d9dff' },
    { key: 'YZ', u: [0, 1, 0], w: [0, 0, 1], n: [1, 0, 0], col: '#ff4d4d' },
    { key: 'ZX', u: [0, 0, 1], w: [1, 0, 0], n: [0, 1, 0], col: '#4dff6a' },
  ];
  /* REVOLVE: how far the pointer has gone round an axis, in degrees. t: a point p and the direction u of the axis, ref: where 0 is, r: the radius of the profile */
  function turnAngle(cx, cy, t) {
    const p = new THREE.Vector3(...t.p), u = new THREE.Vector3(...t.u), ref = new THREE.Vector3(...t.ref), side = new THREE.Vector3().crossVectors(u, ref), of = (d) => Math.atan2(d.dot(side), d.dot(ref)), full = (a) => ((G.deg(a) % 360) + 360) % 360;
    const ray = rayAt(cx, cy).ray; let a = null;
    if (snapHit) { const d = new THREE.Vector3(snapHit[0], snapHit[1], snapHit[2]).sub(p); d.addScaledVector(u, -d.dot(u)); if (d.length() > 1e-6 * t.r) a = full(of(d)); }
    if (a == null) {
      if (Math.abs(ray.direction.dot(u)) > 0.2) { const q = ray.intersectPlane(new THREE.Plane().setFromNormalAndCoplanarPoint(u, p), new THREE.Vector3()); if (!q || q.distanceTo(p) < 1e-9) return t.now; a = full(of(q.sub(p))); } else {
        // the axis lies across the view: the pointer carries the profile over it
        const e = new THREE.Vector3().crossVectors(u, st.dir).normalize(), q = planeAtTarget(cx, cy).sub(p), k = Math.acos(Math.max(-1, Math.min(1, q.dot(e) / t.r))), at = (w) => full(of(e.clone().multiplyScalar(Math.cos(w)).addScaledVector(new THREE.Vector3().crossVectors(u, e), Math.sin(w))));
        a = Math.min(at(k), at(-k));
      }
      a = Math.round(a); const q = Math.round(a / 90) * 90; if (Math.abs(a - q) <= 3) a = q;
    }
    if (a > 360 - 1e-6 || a < 1e-6) a = t.zero ? 0 : 360;
    return a;
  }
  function activeGizmo() {
    const cobj = I().cmd ? I().cmd() : null;
    const r = req();
    if (!cobj || !r || !r.base) return null;
    const b = [r.base.x || 0, r.base.y || 0, r.base.z || 0];
    if (cobj.name === '3DMOVE' && r.type === 'point') return { mode: 'move', origin: b };
    if ((cobj.name === '3DROTATE' || cobj.name === 'ROTATE3D') && r.type === 'angle') return { mode: 'rotate', origin: b, axis: r.axis || null };
    if ((cobj.name === '3DSCALE' || cobj.name === 'SCALE3D') && (r.type === 'number' || r.type === 'distance')) return { mode: 'scale', origin: b };
    return null;
  }
  function rayAt(cx, cy) { raycaster.setFromCamera(ndcOf(cx, cy), cam()); return raycaster; }      // the line of sight through a screen point
  function gizmoScaleLen() { return Math.max(1e-4, st.halfH * 0.24); }
  function gizmoConstraintPoint(cx, cy, g, part) {
    const o = new THREE.Vector3(...g.origin);
    const r0 = rayAt(cx, cy);
    if (part === 'XY' || part === 'YZ' || part === 'ZX') {
      const pd = GIZMO_PLANES.find((q) => q.key === part);
      const pl = new THREE.Plane().setFromNormalAndCoplanarPoint(new THREE.Vector3(...pd.n), o);
      const hit = new THREE.Vector3();
      if (r0.ray.intersectPlane(pl, hit)) return hit;
    }
    const ax = GIZMO_AXES.find((q) => q.key === part);
    if (!ax) return null;
    const d = new THREE.Vector3(...ax.v);
    // Closest point on axis line (o + t*d) to camera ray (ro + s*rd)
    const ro = r0.ray.origin, rd = r0.ray.direction, w0 = ro.clone().sub(o);
    const a = d.dot(d), b = d.dot(rd), c = rd.dot(rd), dv = d.dot(w0), e = rd.dot(w0);
    const den = a * c - b * b;
    const t = Math.abs(den) < 1e-9 ? 0 : (c * dv - b * e) / den;
    return o.clone().addScaledVector(d, t);
  }
  /* where a move drag has taken the base point: by as much as the pointer moved since the arrow was gripped (no jump to the pointer) */
  function gizmoMoved(cx, cy, gd) {
    const p = gizmoConstraintPoint(cx, cy, gd.gz, gd.part); return p && gd.from ? p.sub(gd.from).add(new THREE.Vector3(...gd.gz.origin)) : p;
  }
  function hitGizmo(cx, cy) {
    const g = activeGizmo();
    if (!g) return null;
    const r = rects().cv, sx = cx - r.left, sy = cy - r.top, L = gizmoScaleLen();
    const o = g.origin, so = toScreen(o);
    if (so[2] < -1 || so[2] > 1) return null;
    if (g.mode === 'move' || g.mode === 'scale') {
      if (g.mode === 'move') {
        for (const pd of GIZMO_PLANES) {
          const s = L * 0.34;
          const pts = [
            o,
            [o[0] + pd.u[0] * s, o[1] + pd.u[1] * s, o[2] + pd.u[2] * s],
            [o[0] + (pd.u[0] + pd.w[0]) * s, o[1] + (pd.u[1] + pd.w[1]) * s, o[2] + (pd.u[2] + pd.w[2]) * s],
            [o[0] + pd.w[0] * s, o[1] + pd.w[1] * s, o[2] + pd.w[2] * s],
          ].map(toScreen);
          if (pts.every((q) => q[2] >= -1 && q[2] <= 1) && G.pointInPoly({ x: sx, y: sy }, pts.map((q) => ({ x: q[0], y: q[1] })))) return pd.key;
        }
      } else {
        if (Math.hypot(sx - so[0], sy - so[1]) < 11) return 'XYZ';
      }
      let best = null, bd = 12;
      for (const ax of GIZMO_AXES) {
        const end = [o[0] + ax.v[0] * L, o[1] + ax.v[1] * L, o[2] + ax.v[2] * L];
        const se = toScreen(end);
        if (se[2] < -1 || se[2] > 1) continue;
        const d = G.distPtSeg({ x: sx, y: sy }, { x: so[0], y: so[1] }, { x: se[0], y: se[1] });
        if (d < bd) { bd = d; best = ax.key; }
      }
      return best;
    }
    if (g.mode === 'rotate') {
      const R = L * 0.85, N = 36;
      let best = null, bd = 10;
      for (const ax of GIZMO_AXES) {
        const pd = GIZMO_PLANES.find((q) => q.n.every((v, i) => v === ax.v[i]));
        let prev = null;
        for (let i = 0; i <= N; i++) {
          const a = i * Math.PI * 2 / N, ca = Math.cos(a) * R, sa = Math.sin(a) * R;
          const sp = toScreen([o[0] + pd.u[0] * ca + pd.w[0] * sa, o[1] + pd.u[1] * ca + pd.w[1] * sa, o[2] + pd.u[2] * ca + pd.w[2] * sa]);
          if (prev && prev[2] >= -1 && prev[2] <= 1 && sp[2] >= -1 && sp[2] <= 1) {
            const d = G.distPtSeg({ x: sx, y: sy }, { x: prev[0], y: prev[1] }, { x: sp[0], y: sp[1] });
            if (d < bd) { bd = d; best = ax.key; }
          }
          prev = sp;
        }
      }
      return best;
    }
    return null;
  }
  function drawGizmo(x) {
    const g = activeGizmo();
    if (!g) return;
    const L = gizmoScaleLen(), o = g.origin, so = toScreen(o);
    if (so[2] < -1 || so[2] > 1) return;
    const hi = gizmoDrag ? gizmoDrag.part : gizmoHover;
    x.save();
    if (g.mode === 'move') {
      for (const pd of GIZMO_PLANES) {
        const s = L * 0.34, pts = [
          o,
          [o[0] + pd.u[0] * s, o[1] + pd.u[1] * s, o[2] + pd.u[2] * s],
          [o[0] + (pd.u[0] + pd.w[0]) * s, o[1] + (pd.u[1] + pd.w[1]) * s, o[2] + (pd.u[2] + pd.w[2]) * s],
          [o[0] + pd.w[0] * s, o[1] + pd.w[1] * s, o[2] + pd.w[2] * s],
        ].map(toScreen);
        if (pts.some((q) => q[2] < -1 || q[2] > 1)) continue;
        x.beginPath(); pts.forEach((q, i) => (i ? x.lineTo(q[0], q[1]) : x.moveTo(q[0], q[1]))); x.closePath();
        x.fillStyle = hi === pd.key ? 'rgba(255,216,77,0.45)' : 'rgba(180,210,255,0.16)';
        x.strokeStyle = hi === pd.key ? '#ffd84d' : pd.col;
        x.lineWidth = hi === pd.key ? 1.8 : 1;
        x.fill(); x.stroke();
      }
    }
    if (g.mode === 'move' || g.mode === 'scale') {
      for (const ax of GIZMO_AXES) {
        const end = [o[0] + ax.v[0] * L, o[1] + ax.v[1] * L, o[2] + ax.v[2] * L], se = toScreen(end);
        if (se[2] < -1 || se[2] > 1) continue;
        const on = hi === ax.key;
        x.strokeStyle = x.fillStyle = on ? '#ffd84d' : ax.col;
        x.lineWidth = on ? 3 : 2.2;
        x.beginPath(); x.moveTo(so[0], so[1]); x.lineTo(se[0], se[1]); x.stroke();
        const ang = Math.atan2(se[1] - so[1], se[0] - so[0]);
        if (g.mode === 'move') {
          x.beginPath(); x.moveTo(se[0], se[1]); x.lineTo(se[0] - Math.cos(ang - 0.38) * 11, se[1] - Math.sin(ang - 0.38) * 11); x.lineTo(se[0] - Math.cos(ang + 0.38) * 11, se[1] - Math.sin(ang + 0.38) * 11); x.closePath(); x.fill();
        } else {
          x.fillRect(se[0] - 4.5, se[1] - 4.5, 9, 9);
        }
        x.font = 'bold 11px Arial'; x.fillText(ax.key, se[0] + Math.cos(ang) * 10 - 4, se[1] + Math.sin(ang) * 10 + 4);
      }
      x.fillStyle = hi === 'XYZ' ? '#ffd84d' : '#ffffff';
      x.fillRect(so[0] - 4.5, so[1] - 4.5, 9, 9);
    } else if (g.mode === 'rotate') {
      const R = L * 0.85, N = 48;
      for (const ax of GIZMO_AXES) {
        const pd = GIZMO_PLANES.find((q) => q.n.every((v, i) => v === ax.v[i]));
        const on = hi === ax.key || (!hi && g.axis === ax.key);
        x.strokeStyle = on ? '#ffd84d' : ax.col;
        x.lineWidth = on ? 3 : 1.8;
        x.beginPath(); let pen = false;
        for (let i = 0; i <= N; i++) {
          const a = i * Math.PI * 2 / N, ca = Math.cos(a) * R, sa = Math.sin(a) * R;
          const sp = toScreen([o[0] + pd.u[0] * ca + pd.w[0] * sa, o[1] + pd.u[1] * ca + pd.w[1] * sa, o[2] + pd.u[2] * ca + pd.w[2] * sa]);
          if (sp[2] < -1 || sp[2] > 1) { pen = false; continue; }
          if (!pen) { x.moveTo(sp[0], sp[1]); pen = true; } else x.lineTo(sp[0], sp[1]);
        }
        x.stroke();
      }
    }
    x.restore();
  }
  function bindEvents() {
    bindViews();
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('dblclick', (ev) => {
      if (ev.button !== 0 || st.orbit) return;
      const id = pickEntity(ev.clientX, ev.clientY);
      if (id == null) return;
      const ent = W().api.get(id);
      const p = ent && Ent.hasPlane(ent) ? planePoint(ev.clientX, ev.clientY, ent.plane) : compute3DPoint(ev.clientX, ev.clientY);
      const pt = ent && Ent.hasPlane(ent) ? Ent.planeFrom3D(ent.plane, p) : { x: p.x, y: p.y };
      if (I().editEntityAt && I().editEntityAt(id, pt)) { ev.preventDefault(); return; }
      if (ent && ent.type === 'insert' && !ent.view && !(W().doc && W().doc.blocks && W().doc.blocks[ent.name] && W().doc.blocks[ent.name].xref) && !ent.name.startsWith('*') && W().editBlock) { W().editBlock(ent.name); ev.preventDefault(); return; }
      if (ent) {
        const grp = I().groupMembers(id);
        W().selection.clear();
        grp.forEach((g) => W().selection.add(g));
        I().refreshSelectionUI();
        W().togglePalette('#palProps', true);
        I().render();
        ev.preventDefault();
      }
    });
    canvas.addEventListener('pointerdown', (ev) => {
      if (I().hideMenus) I().hideMenus();
      const r = req();
      $('#cmd').focus({ preventScroll: true });
      if ($('#cmdHistory').classList.contains('expanded')) W().showHistory(false);
      if (I().closeTextEditor && I().closeTextEditor(true)) return;
      if (ev.button === 1 || (ev.button === 0 && (st.orbit || (r && r.type === 'pan')))) {
        ev.preventDefault();
        settleCam();
        if (ev.button === 0 && r && r.zoom) zoomDrag = { y: ev.clientY };
        else if (ev.shiftKey || st.orbit) orbitDrag = { x: ev.clientX, y: ev.clientY };
        else panDrag = { x: ev.clientX, y: ev.clientY, t: st.target.clone() };
        canvas.setPointerCapture(ev.pointerId);
        return;
      }
      if (ev.button === 2) {
        ev.preventDefault();
        if (win) { win = null; I().render(); return; }
        if (ev.ctrlKey || ev.shiftKey) {
          if (I().showSnapOverrideMenu) I().showSnapOverrideMenu(ev.clientX, ev.clientY);
          return;
        }
        if ($('#cmd').value.trim() || (r && ['select', 'entity', 'pan'].includes(r.type))) {
          W().submit($('#cmd').value);
        } else if (I().showContextMenu) {
          I().showContextMenu(ev.clientX, ev.clientY);
        }
        return;
      }
      if (ev.button !== 0) return;
      // second click of a window started with a click (select, or TRIM / EXTEND crossing window)
      if (win && win.click) {
        const w = win; win = null;
        if (w.fence) {
          if (!w.objs) w.objs = trimPolys();
          const [ex, ey] = localXY(w.x, w.y), [mx, my] = localXY(ev.clientX, ev.clientY);
          I().render();
          if (r && r.fence) I().step({ picks: windowPicksScreen(w.objs, rectOf(ex, ey, mx, my)) });
        } else { windowSelect(w.x, w.y, ev.clientX, ev.clientY, ev.shiftKey || w.shift); I().render(); }
        return;
      }
      if (!r) {
        const g = gripAt3D(ev.clientX, ev.clientY);
        if (g && I().startGrip) { I().startGrip(g); return; }
      }
      const gzPart = I().ptModType && I().ptModType() ? null : hitGizmo(ev.clientX, ev.clientY);      // a track point, From ... being picked comes first
      if (gzPart) {
        const gz = activeGizmo();
        gizmoDrag = { part: gzPart, gz, startX: ev.clientX, startY: ev.clientY, from: gz.mode === 'move' ? gizmoConstraintPoint(ev.clientX, ev.clientY, gz, gzPart) : null };
        if (gz.mode === 'rotate' && gzPart !== 'XYZ') r.axis = gzPart;
        canvas.setPointerCapture(ev.pointerId);
        return;
      }
      const p = compute3DPoint(ev.clientX, ev.clientY);
      if (r && r.turn && !(I().ptModType && I().ptModType())) { const a = turnAngle(ev.clientX, ev.clientY, r.turn); if (I().clearOneShot) I().clearOneShot(); if (a != null) I().step(a); return; }
      if (r && r.reach && !(I().ptModType && I().ptModType())) { mouse = { ...mouse, x: ev.clientX, y: ev.clientY, in: true }; const v = reach(r.reach); if (I().clearOneShot) I().clearOneShot(); if (v) I().step(v); return; }
      if (wantsPoint(r) && I().ptModType && I().ptModType() === 'tt') { I().trackPoint({ x: p.x, y: p.y, z: p.z }); if (I().clearOneShot) I().clearOneShot(); drawCursor(); return; }
      if (r && (r.type === 'point' || r.type === 'distance' || r.type === 'angle')) {
        const cobj = I().cmd ? I().cmd() : null;
        if (cobj && !SOLID_CMDS.has(cobj.name)) {
          if (dimCmd()) dimPlaneFor(cobj, r, p);
          if (cobj.plane === undefined) cobj.plane = lastDynPlane || planeForPoint(p);
          const lp = cobj.plane ? Ent.planeFrom3D(cobj.plane, p) : { x: p.x, y: p.y };
          const P2 = { x: lp.x, y: lp.y, z: 0 };
          if (r.type === 'point') { I().feedPoint(P2); return; }
          if (!r.base) { r.base = P2; if (I().clearOneShot) I().clearOneShot(); I().render(); return; }
          const b = r.base;
          if (I().clearOneShot) I().clearOneShot();
          if (r.type === 'angle') { I().step(G.deg(G.normAng(Math.atan2(P2.y - b.y, P2.x - b.x)))); return; }
          I().step(Math.hypot(P2.x - b.x, P2.y - b.y));
          return;
        }
        const P2 = { x: p.x, y: p.y, z: p.z };
        Object.defineProperty(P2, 'clicked', { value: true });
        if (ev.ctrlKey || ev.metaKey) Object.defineProperty(P2, 'ctrl', { value: true });      // not enumerable, so never copied into a drawing
        if (r.type === 'point') { I().feedPoint(P2); return; }
        if (!r.base) { r.base = P2; if (I().clearOneShot) I().clearOneShot(); I().render(); return; }
        const b = r.base;
        if (I().clearOneShot) I().clearOneShot();
        if (r.type === 'angle') {
          const ax = r.axis;
          const dx = ax === 'X' ? (p.y - b.y) : ax === 'Y' ? ((p.z || 0) - (b.z || 0)) : (p.x - b.x);
          const dy = ax === 'X' ? ((p.z || 0) - (b.z || 0)) : ax === 'Y' ? (p.x - b.x) : (p.y - b.y);
          I().step(G.deg(G.normAng(Math.atan2(dy, dx))));
          return;
        }
        I().step(r.zDir ? heightFor(ev.clientX, ev.clientY, b, r.zDir) : Math.hypot(p.x - b.x, p.y - b.y, (p.z || 0) - (b.z || 0)));
        return;
      }
      if (r && (r.type === 'keyword' || r.type === 'string' || r.type === 'number' || r.type === 'mtext' || r.type === 'pan')) return;
      if (r && r.type === 'select' && r.ctrlPick && (ev.ctrlKey || ev.metaKey)) { mouse = { x: ev.clientX, y: ev.clientY, in: true, ctrl: true }; r.ctrlPick(); I().render(); return; }      // Ctrl + click: a face of a solid
      const id = pickEntity(ev.clientX, ev.clientY);
      if (r && r.type === 'entity') {
        const dc = dimCmd(), ed = dc ? dimPick(dc, id, ev.clientX, ev.clientY, p) : null;
        if (ed) { hoverEdge = null; if (ed.id) I().step(ed); return; }
        if (id) {
          const ent = W().api.get(id);
          const ep = ent && Ent.hasPlane(ent) ? planePoint(ev.clientX, ev.clientY, ent.plane) : p;
          const pt = ent && Ent.hasPlane(ent) ? Ent.planeFrom3D(ent.plane, ep) : { x: p.x, y: p.y, z: p.z };
          I().step({ id, pt });
        } else if (r.fence) {   // TRIM / EXTEND: drag a fence, or click-click a crossing window
          win = { x: ev.clientX, y: ev.clientY, shift: false, fence: true, path: [localXY(ev.clientX, ev.clientY)], drag: false };
          canvas.setPointerCapture(ev.pointerId);
        } else W().log('No object found there.', 'muted');
        return;
      }
      if (id && (W().api.editable ? W().api.editable(id) : true)) {
        const grp = I().groupMembers(id), sel = W().selection;
        if (ev.shiftKey) grp.forEach((g) => sel.delete(g)); else grp.forEach((g) => sel.add(g));
        if (r && r.type === 'select') W().log(`1 found, ${sel.size} total`);
        if (I().selectDone && I().selectDone()) return;
        I().refreshSelectionUI(); I().render();
        return;
      }
      win = { x: ev.clientX, y: ev.clientY, shift: ev.shiftKey, path: [localXY(ev.clientX, ev.clientY)], drag: false };
      canvas.setPointerCapture(ev.pointerId);
    });
    let moveRaf3d = 0, lastMoveEv = null;
    canvas.addEventListener('pointermove', (ev) => {
      mouse = { x: ev.clientX, y: ev.clientY, in: true, ctrl: ev.ctrlKey || ev.metaKey };
      if (zoomDrag) { beginInteract(); zoomer.factor(2 ** ((zoomDrag.y - ev.clientY) / (rects().cv.height / 2))); zoomDrag.y = ev.clientY; return; }      // half the height of the view: twice the size
      if (orbitDrag) { beginInteract(); orbitBy(ev.clientX - orbitDrag.x, ev.clientY - orbitDrag.y); orbitDrag.x = ev.clientX; orbitDrag.y = ev.clientY; return; }
      if (panDrag) {
        beginInteract();
        const r = rects().cv, k = 2 * st.halfH / r.height;
        const right = new THREE.Vector3().crossVectors(st.up, st.dir).normalize(), up = new THREE.Vector3().crossVectors(st.dir, right).normalize();
        st.target.copy(panDrag.t).addScaledVector(right, -(ev.clientX - panDrag.x) * k).addScaledVector(up, (ev.clientY - panDrag.y) * k);
        I().render(); return;
      }
      if (win && (ev.buttons & 1) && win.path) {
        const pt = localXY(ev.clientX, ev.clientY), prev = win.path[win.path.length - 1];
        if (!prev || Math.hypot(pt[0] - prev[0], pt[1] - prev[1]) >= 3) win.path.push(pt);
        if (Math.hypot(ev.clientX - win.x, ev.clientY - win.y) > 8) win.drag = true;
      }
      lastMoveEv = { clientX: ev.clientX, clientY: ev.clientY };
      if (!moveRaf3d) {
        moveRaf3d = requestAnimationFrame(() => {
          moveRaf3d = 0;
          if (!lastMoveEv || !mouse.in) return;
          const { clientX, clientY } = lastMoveEv;
          const p = compute3DPoint(clientX, clientY);
          const r = req();
          acquireTrack();
          gizmoHover = hitGizmo(clientX, clientY);
          if (gizmoDrag) {
            const gz = gizmoDrag.gz, part = gizmoDrag.part;
            if (gz.mode === 'move') {
              const cp = gizmoMoved(clientX, clientY, gizmoDrag);
              if (cp) { setCursor(cp); snapHit = trackHit = polarHit = null; }
            } else if (gz.mode === 'rotate') {
              r.axis = part;
              const pd = GIZMO_PLANES.find((q) => q.n.every((v, i) => v === (part === 'X' ? [1, 0, 0] : part === 'Y' ? [0, 1, 0] : [0, 0, 1])[i]));
              const cp = gizmoConstraintPoint(clientX, clientY, gz, pd.key);
              if (cp) setCursor(cp);
            } else if (gz.mode === 'scale') {
              const d = Math.hypot(clientX - gizmoDrag.startX, clientY - gizmoDrag.startY);
              const f = Math.max(0.05, +(1 + ((gizmoDrag.startY - clientY) + (clientX - gizmoDrag.startX)) / 140).toFixed(3));
              setCursor({ x: gz.origin[0] + f, y: gz.origin[1], z: gz.origin[2] });
            }
          } else if (r && r.zDir && r.base) {
            polarHit = null;
            const h = heightFor(clientX, clientY, r.base, r.zDir);
            const d = Array.isArray(r.zDir) ? r.zDir : [0, 0, 1];
            setCursor({ x: r.base.x + d[0] * h, y: r.base.y + d[1] * h, z: (r.base.z || 0) + d[2] * h });
            cursor3.h = h;
            { const s0 = toScreen([r.base.x, r.base.y, r.base.z || 0]), s1 = toScreen([cursor3.x, cursor3.y, cursor3.z]); r.h = Math.hypot(s1[0] - s0[0], s1[1] - s0[1]) > 4 ? h : 0; }
          } else setCursor(p);
          if (r && r.turn) r.turn.now = turnAngle(clientX, clientY, r.turn);
          const wantPick = !r || (r.type === 'select' && !(r.ctrlPick && mouse.ctrl)) || r.type === 'entity';
          const hv = wantPick && !win ? pickEntity(clientX, clientY) : null;
          const prevHover = hoverId;
          if (hv !== hoverId) hoverId = hv;
          hoverEdge = null; dimTarget = null;
          { const dc = dimCmd();
            if (dc && r && r.type === 'entity' && !win) { let he = hv ? W().api.get(hv) : null; if (!he || NOTE.has(he.type)) { const h = pickSolid(clientX, clientY); he = h ? W().api.get(h.object.userData.id) : null; } if (!he || he.type === 'solid') { const E = edgeUnder(clientX, clientY, { id: he ? he.id : undefined }); hoverEdge = wantsArc(dc) && !(E && E.arc) && he ? edgeUnder(clientX, clientY, { id: he.id, arcs: true }) : E; } }
            else if (dc && dc.name === 'DIM' && r && r.type === 'point' && /first extension/i.test(r.prompt || '')) dimTarget = findDimTarget(clientX, clientY, pickEntity(clientX, clientY)); }
          const hg = !r && !win ? gripAt3D(clientX, clientY) : null;
          if (I().sync3dCursor) I().sync3dCursor(cursor3, snapHit, clientX, clientY, hoverId, hg, r && r.zDir ? cursor3.h : null);
          // nothing but the cursor moved (no command, no window, same hovered object): redraw the 2D cursor layer only,
          // not the whole WebGL scene - this is what keeps the pointer smooth on slow graphics
          if (!anim && !interacting) {
            if (win || !r) { syncHover(); drawCursor(); return; }     // hover highlight and selection window are drawn on the cursor layer
            if (drawPreviewOnly()) return;                            // the command preview has a light layer of its own
          }
          I().render();
        });
      }
    });
    canvas.addEventListener('pointerup', (ev) => {
      if (gizmoDrag) {
        const gd = gizmoDrag; gizmoDrag = null;
        const r = req();
        if (r && gd.gz) {
          if (gd.gz.mode === 'move') {
            const cp = Math.hypot(ev.clientX - gd.startX, ev.clientY - gd.startY) > 3 ? gizmoMoved(ev.clientX, ev.clientY, gd) : null;      // a mere click on an arrow moves nothing
            if (cp) I().feedPoint({ x: cp.x, y: cp.y, z: cp.z });
          } else if (gd.gz.mode === 'rotate') {
            const pd = GIZMO_PLANES.find((q) => q.n.every((v, i) => v === (gd.part === 'X' ? [1, 0, 0] : gd.part === 'Y' ? [0, 1, 0] : [0, 0, 1])[i]));
            const cp = gizmoConstraintPoint(ev.clientX, ev.clientY, gd.gz, pd.key);
            if (cp) {
              const b = gd.gz.origin;
              const dx = gd.part === 'X' ? (cp.y - b[1]) : gd.part === 'Y' ? (cp.z - b[2]) : (cp.x - b[0]);
              const dy = gd.part === 'X' ? (cp.z - b[2]) : gd.part === 'Y' ? (cp.x - b[0]) : (cp.y - b[1]);
              I().step(G.deg(G.normAng(Math.atan2(dy, dx))));
            }
          } else if (gd.gz.mode === 'scale') {
            const f = Math.max(0.05, +(1 + ((gd.startY - ev.clientY) + (ev.clientX - gd.startX)) / 140).toFixed(3));
            if (Math.abs(f - 1) > 1e-3) I().step(f);
          }
        }
        I().render(); return;
      }
      if (orbitDrag || panDrag || zoomDrag) { orbitDrag = panDrag = zoomDrag = null; endInteractSoon(); return; }
      if (win && !win.click) {
        const dx = ev.clientX - win.x, dy = ev.clientY - win.y, moved = Math.abs(dx) > 5 || Math.abs(dy) > 5;
        const r = req();
        if (win.fence) {
          const w = win;
          if (!(r && r.fence)) { win = null; I().render(); return; }
          if (w.drag && w.path.length > 1) { if (!w.objs) w.objs = trimPolys(); win = null; I().render(); I().step({ picks: fencePicksScreen(w.objs, w.path) }); return; }
          w.click = true; I().render(); return;   // a click: the window's second corner comes next
        }
        if (moved) { windowSelect(win.x, win.y, ev.clientX, ev.clientY, ev.shiftKey || win.shift); win = null; }
        else win.click = true;   // click, move, click: a window like in the 2D view
        I().render();
      }
    });
    /* The browser lets go of the pointer after every button release: a window that was started with a click waits for its second corner */
    const clearDrag = () => { const w = win && !win.click; if (orbitDrag || panDrag || w) { orbitDrag = panDrag = null; if (w) win = null; endInteractSoon(); I().render(); } };
    canvas.addEventListener('pointercancel', clearDrag);
    canvas.addEventListener('lostpointercapture', clearDrag);
    canvas.addEventListener('pointerleave', () => { mouse.in = false; hoverId = null; endInteractSoon(); I().render(); });
    onWinBlur = clearDrag;
    window.addEventListener('blur', onWinBlur);
    canvas.addEventListener('wheel', (ev) => {
      ev.preventDefault();
      if (split) { const i = viewAt(ev.clientX, ev.clientY); if (i >= 0 && i !== split.act) { inView(i, () => wheelZoom(ev)); split.panes[i].dirty = true; I().render(); return; } }
      beginInteract(); settleCam(); wheelZoom(ev);
      I().render();
      endInteractSoon();
    }, { passive: false });
    const wheelZoom = (ev) => {
      const k = Math.exp(ev.deltaY * (ev.deltaMode === 1 ? 0.05 : 0.0015));
      const before = planeAtTarget(ev.clientX, ev.clientY);
      st.halfH = Math.max(1e-6, st.halfH * k);
      const after = planeAtTarget(ev.clientX, ev.clientY);
      st.target.add(before.sub(after));
    };
    canvas.addEventListener('auxclick', (ev) => { if (ev.button === 1 && ev.detail === 2) zoomExtents(); });
    onDocKey = (ev) => {
      const ae = document.activeElement;
      if (ae && ae !== $('#cmd') && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName)) return;
      if (ev.key === 'Escape' && win) { win = null; I().render(); }
      if (ev.key === 'Escape' && st.orbit) { st.orbit = false; canvas.style.cursor = ''; W().log('Orbit off.', 'muted'); }
    };
    document.addEventListener('keydown', onDocKey);
  }
  function planeAtTarget(cx, cy) {
    raycaster.setFromCamera(ndcOf(cx, cy), cam());
    const pl = new THREE.Plane().setFromNormalAndCoplanarPoint(st.dir, st.target), out = new THREE.Vector3();
    return raycaster.ray.intersectPlane(pl, out) ? out : st.target.clone();
  }
  /* height along world Z (or plane normal vector) from a base point, following the mouse */
  function heightAt(cx, cy, b, dirVec) {
    raycaster.setFromCamera(ndcOf(cx, cy), cam());
    const ro = raycaster.ray.origin, rd = raycaster.ray.direction, p0 = new THREE.Vector3(b.x, b.y, b.z || 0);
    const u = Array.isArray(dirVec) ? new THREE.Vector3(dirVec[0], dirVec[1], dirVec[2]).normalize() : new THREE.Vector3(0, 0, 1);
    const w0 = p0.clone().sub(ro), a = u.dot(u), bb = u.dot(rd), c = rd.dot(rd), d = u.dot(w0), e = rd.dot(w0), den = a * c - bb * bb;
    if (Math.abs(den) < 1e-9) return 0;
    return (bb * e - c * d) / den;
  }
  /* A height being asked for: level with the snapped point, or with an acquired / temporary track point when the mouse is near that level,
     else free. Leaves snapHit / trackHit set only when they decide the height. */
  function heightFor(cx, cy, b, dirVec) {
    const d = unit(Array.isArray(dirVec) ? dirVec : [0, 0, 1]), o = [b.x, b.y, b.z || 0], at = (h) => vs.at(o, d, h), free = heightAt(cx, cy, b, dirVec); trackHit = null;
    if (snapHit) { const h = vs.dot(vs.sub(snapHit, o), d); if (Math.abs(h) > 1e-9) return h; }
    snapHit = null;
    const f = toScreen(at(free)); let best = null, bd = 8;
    for (const t of trackedWorld(null)) { const w = [t.x, t.y, t.z], h = vs.dot(vs.sub(w, o), d); if (Math.abs(h) < 1e-9) continue; const s = toScreen(at(h)), e = Math.hypot(s[0] - f[0], s[1] - f[1]); if (e < bd) { bd = e; best = { h, t, w }; } }
    if (!best) return free;
    const q = at(best.h), u = vs.sub(q, best.w); if (vs.len(u) > 1e-9) trackHit = { p: new THREE.Vector3(...q), lines: [{ t: best.t, u: new THREE.Vector3(...unit(u)) }] };
    return best.h;
  }
  function windowSelect(x1, y1, x2, y2, remove) {
    const r = rects().cv, crossing = x2 < x1;
    const L = Math.min(x1, x2) - r.left, R0 = Math.max(x1, x2) - r.left, Tt = Math.min(y1, y2) - r.top, B = Math.max(y1, y2) - r.top;
    const sel = W().selection; let n = 0;
    for (const e of lastEnts) {
      if (!W().api.editable(e.id)) continue;
      let pts = [];
      if (e.type === 'helix') { pts = Solid3D.helixPath(e); }
      else if (e.type === 'solid') { const o = objCache.get(e); if (!o) continue; const b = o.userData.box; for (const x of [b.min.x, b.max.x]) for (const y of [b.min.y, b.max.y]) for (const z of [b.min.z, b.max.z]) pts.push([x, y, z]); }
      else {
        // drawn objects: test their real outline on screen (a crossing window must touch the object, not its box)
        /* quick test on the object's box first: a box wholly outside the window cannot be hit, one wholly inside is hit,
           so the exact outline (expensive for dimensions and text) is only built for objects on the window edge */
        let boxState = 0;   // 1 outside, 2 inside
        if (e.type !== 'hatch' && e.type !== 'insert') {
          try {
            const bx = Ent.bbox(e);
            if (bx && isFinite(bx.x1 + bx.x2 + bx.y1 + bx.y2)) {
              let mnx = Infinity, mxx = -Infinity, mny = Infinity, mxy = -Infinity, front = true;
              for (const q of [{ x: bx.x1, y: bx.y1 }, { x: bx.x2, y: bx.y1 }, { x: bx.x1, y: bx.y2 }, { x: bx.x2, y: bx.y2 }]) {
                const w3 = Ent.hasPlane(e) ? pt3(e, q) : { x: q.x, y: q.y, z: e.z || 0 }, sc = toScreen([w3.x, w3.y, w3.z || 0]);
                if (sc[2] < -1 || sc[2] > 1) front = false;
                mnx = Math.min(mnx, sc[0]); mxx = Math.max(mxx, sc[0]); mny = Math.min(mny, sc[1]); mxy = Math.max(mxy, sc[1]);
              }
              if (front) {
                if (mxx < L || mnx > R0 || mxy < Tt || mny > B) boxState = 1;
                else if (mnx >= L && mxx <= R0 && mny >= Tt && mxy <= B) boxState = 2;
              }
            }
          } catch (x) { boxState = 0; }
        }
        if (boxState === 1) continue;
        if (boxState === 2) { for (const g of I().groupMembers(e.id)) { if (remove) sel.delete(g); else sel.add(g); } n++; continue; }
        const pl = e.type === 'hatch' || e.type === 'insert' ? [] : screenPolys(e, false);
        if (pl.length) {
          const R = rectOf(L, Tt, R0, B), sp = pl.map((o) => o.pts.map((q) => q.s)), inZ = (q) => q[2] >= -1 && q[2] <= 1;
          const hit = crossing ? sp.some((ps) => ps.some((q, i) => (i ? ((inZ(ps[i - 1]) || inZ(q)) && clipT(ps[i - 1], q, R)) : (inZ(q) && q[0] >= L && q[0] <= R0 && q[1] >= Tt && q[1] <= B))))
            : sp.every((ps) => ps.every((q) => inZ(q) && q[0] >= L && q[0] <= R0 && q[1] >= Tt && q[1] <= B));
          if (hit) { for (const g of I().groupMembers(e.id)) { if (remove) sel.delete(g); else sel.add(g); } n++; }
          continue;
        }
        const b = Ent.bbox(e), own = Ent.isTall(e) && segsOf(e.id); if (own) for (const k of own) pts.push([seg2d[6 * k], seg2d[6 * k + 1], seg2d[6 * k + 2]], [seg2d[6 * k + 3], seg2d[6 * k + 4], seg2d[6 * k + 5]]);
        else pts = [{ x: b.x1, y: b.y1 }, { x: b.x2, y: b.y1 }, { x: b.x1, y: b.y2 }, { x: b.x2, y: b.y2 }].map((q) => { const w = Ent.hasPlane(e) ? pt3(e, q) : { x: q.x, y: q.y, z: e.z || 0 }; return [w.x, w.y, w.z || 0]; });
      }
      const s = pts.map(toScreen), inFrust = (z) => z >= -1 && z <= 1;
      const inside = s.length > 0 && s.every(([x, y, z]) => inFrust(z) && x >= L && x <= R0 && y >= Tt && y <= B);
      const vis = s.filter(([,, z]) => inFrust(z));
      const minX = vis.reduce((m, q) => Math.min(m, q[0]), Infinity), maxX = vis.reduce((m, q) => Math.max(m, q[0]), -Infinity), minY = vis.reduce((m, q) => Math.min(m, q[1]), Infinity), maxY = vis.reduce((m, q) => Math.max(m, q[1]), -Infinity);
      const overlap = vis.length > 0 && !(maxX < L || minX > R0 || maxY < Tt || minY > B);
      if (inside || (crossing && overlap)) { for (const g of I().groupMembers(e.id)) { if (remove) sel.delete(g); else sel.add(g); } n++; }
    }
    if (req() && req().type === 'select') W().log(`${n} found, ${sel.size} total`);
    if (I().selectDone && I().selectDone()) return;
    I().refreshSelectionUI();
  }
  /* crosshair, snap marker, 3D grips and window rectangle drawn in an overlay canvas */
  let ov = null;
  function drawCursor() {
    if (!ov) { ov = document.createElement('canvas'); ov.id = 'cv3dov'; $('#viewport').appendChild(ov); }
    const r = rects().cv, dpr = window.devicePixelRatio || 1;
    ov.hidden = !active();
    if (ov.width !== Math.round(r.width * dpr) || ov.height !== Math.round(r.height * dpr)) { if (split) placeViews(); ov.width = Math.round(r.width * dpr); ov.height = Math.round(r.height * dpr); ov.style.width = r.width + 'px'; ov.style.height = r.height + 'px'; }
    const x = ov.getContext('2d'); x.setTransform(dpr, 0, 0, dpr, 0, 0); x.clearRect(0, 0, r.width, r.height);
    drawHover(x); drawFlatPreview(x);
    const sel = W().selection;
    if (sel.size && sel.size <= 50 && (!I().req() || !I().cmd())) {
      const hg = mouse.in ? gripAt3D(mouse.x, mouse.y) : null;
      for (const id of sel) {
        const e = W().api.get(id);
        if (!e || !W().api.editable(id) || e.type === 'solid') continue;
        const gs = Ent.grips(e);
        for (let i = 0; i < gs.length; i++) {
          const w = pt3(e, gs[i]), s = toScreen([w.x, w.y, w.z]);
          if (s[2] < -1 || s[2] > 1) continue;
          const hot = hg && hg.id === id && hg.index === i;
          x.fillStyle = hot ? '#ff5555' : '#3a8cff';
          x.strokeStyle = '#ffffff';
          x.lineWidth = 1;
          if (gs[i].shape === 'diamond') {
            x.beginPath(); x.moveTo(s[0], s[1] - 5.5); x.lineTo(s[0] + 5.5, s[1]); x.lineTo(s[0], s[1] + 5.5); x.lineTo(s[0] - 5.5, s[1]); x.closePath();
            x.fill(); x.stroke();
          } else {
            x.fillRect(s[0] - 4, s[1] - 4, 8, 8);
            x.strokeRect(s[0] - 4, s[1] - 4, 8, 8);
          }
        }
      }
    }
    drawGizmo(x);
    if (!mouse.in) return;
    const sx = mouse.x - r.left, sy = mouse.y - r.top;
    if (!st.orbit) {      // the cursor of the 2D view, with the same settings
      const q = I().req(), S = W().S, axes = [];
      if (S.cursorStyle === 'axes') { const a = W().doc.ucs && W().doc.ucs.ang || 0, t = st.target, o = toScreen([t.x, t.y, t.z]), k = st.halfH * 0.2; for (const [n, d] of [['x', [Math.cos(a), Math.sin(a), 0]], ['y', [-Math.sin(a), Math.cos(a), 0]], ['z', [0, 0, 1]]]) { const s = toScreen([t.x + d[0] * k, t.y + d[1] * k, t.z + d[2] * k]); if (Math.hypot(s[0] - o[0], s[1] - o[1]) > 2) axes.push([s[0] - o[0], s[1] - o[1], n]); } }
      CadoraCursor.draw(x, { x: sx, y: sy, w: r.width, h: r.height, S, pick: !!q && (q.type === 'select' || q.type === 'entity'), point: !!q && wantsPoint(q), bg: CadoraCursor.MODEL, axes }); x.strokeStyle = '#e6e9ee'; x.lineWidth = 1;
    }
    else { x.strokeStyle = CadoraCursor.seen(CadoraCursor.norm(W().S).color, CadoraCursor.MODEL); x.lineWidth = 1; x.beginPath(); x.arc(sx, sy, 10, 0.3, Math.PI * 1.7); x.stroke(); }
    /* tracking, polar and snap guides, drawn as in the 2D view */
    const guide = (a, b2, both) => {
      const dx = b2[0] - a[0], dy = b2[1] - a[1], L = Math.hypot(dx, dy); if (L < 1e-6) return;
      const far = 2 * (r.width + r.height) + L, ux = dx / L * far, uy = dy / L * far;
      x.beginPath(); x.moveTo(both ? a[0] - ux : a[0], both ? a[1] - uy : a[1]); x.lineTo(a[0] + ux, a[1] + uy); x.stroke();
    };
    const wantPt = wantsPoint(I().req()), deg = (v) => +(((v * 180 / Math.PI) % 360 + 360) % 360).toFixed(1), F = Ent.fmt;
    if (wantPt) {
      const cm = I().cmd ? I().cmd() : null, pl = !cm || SOLID_CMDS.has(cm.name) ? null : cm.plane !== undefined ? cm.plane : VIEW_PLANES[st.view] || workingPlane() || null;
      x.strokeStyle = '#3fd36b'; x.lineWidth = 1.5;
      for (const t of trackedWorld(pl)) { const s = toScreen([t.x, t.y, t.z]); if (s[2] < -1 || s[2] > 1) continue; x.beginPath(); x.moveTo(s[0] - 4, s[1]); x.lineTo(s[0] + 4, s[1]); x.moveTo(s[0], s[1] - 4); x.lineTo(s[0], s[1] + 4); x.stroke(); }
      x.lineWidth = 1; x.setLineDash([2, 4]);
      const step = st.halfH * 0.2;
      if (trackHit) for (const l of trackHit.lines) { const q = l.t.clone().addScaledVector(l.u, step); guide(toScreen([l.t.x, l.t.y, l.t.z]), toScreen([q.x, q.y, q.z]), true); }
      if (polarHit) guide(polarHit.a, polarHit.b, false);
      x.setLineDash([]);
      if (snapHit) { const [px, py] = toScreen(snapHit); if (I().drawSnapMarkerOn) I().drawSnapMarkerOn(x, px, py, snapHit[3]); }
      else if (trackHit) {
        const l = trackHit.lines[0], d = trackHit.p.clone().sub(l.t), ax = pl ? pl.x : V(1, 0, 0), ay = pl ? pl.y : V(0, 1, 0);
        const along = Math.abs(l.u.z) > 0.999 && !pl ? (d.z >= 0 ? '+Z' : '-Z') : deg(Math.atan2(d.x * ay.x + d.y * ay.y + d.z * (ay.z || 0), d.x * ax.x + d.y * ax.y + d.z * (ax.z || 0))) + '°';
        if (I().labelOn) I().labelOn(x, trackHit.lines.length > 1 ? 'Intersection of tracking paths' : `Tracking: ${F(d.length())} < ${along}`, sx + 14, sy - 34, '#3fd36b');
      } else if (polarHit && I().labelOn) I().labelOn(x, `Polar: ${F(polarHit.len)} < ${deg(polarHit.ang)}°`, sx + 14, sy - 34, '#3fd36b');
    }
    if (win && win.fence && win.drag && win.path.length > 1) {
      x.beginPath(); win.path.forEach(([px, py], i) => (i ? x.lineTo(px, py) : x.moveTo(px, py)));
      x.strokeStyle = '#ff6b6b'; x.setLineDash([6, 4]); x.lineWidth = 1.5; x.stroke(); x.setLineDash([]);
    } else if (win) { const ex = win.x - r.left, ey = win.y - r.top, crossing = win.fence || sx < ex; x.setLineDash(crossing ? [5, 4] : []); x.strokeStyle = crossing ? '#7fe08a' : '#7fb4ff'; x.fillStyle = crossing ? 'rgba(80,200,90,.12)' : 'rgba(80,140,255,.12)'; x.fillRect(ex, ey, sx - ex, sy - ey); x.strokeRect(ex, ey, sx - ex, sy - ey); x.setLineDash([]); }
  }

  /* ---------------- viewport label menus (AutoCAD style) ---------------- */
  function labelMenus() {
    const el = $('#vpLabel'); if (!el) return;
    const sp = el.querySelectorAll('span');
    const pop = popAt = (anchor, items) => {
      let m = document.getElementById('vp3dMenu');
      if (!m) { m = document.createElement('div'); m.id = 'vp3dMenu'; m.className = 'popmenu'; document.body.appendChild(m); }
      m.innerHTML = items.map((it, i) => (it === '-' ? '<div class="msep"></div>' : `<div class="mitem${it.on ? ' on' : ''}" data-i="${i}"><span class="ico">${it.on ? '✓' : ''}</span><span>${it.label}</span></div>`)).join('');
      const r = anchor.getBoundingClientRect(); m.style.left = r.left + 'px'; m.style.top = (r.bottom + 2) + 'px'; m.style.display = 'block';
      m.onclick = (ev) => { const it = ev.target.closest('.mitem'); if (!it) return; m.style.display = 'none'; items[+it.dataset.i].fn(); };
      setTimeout(() => document.addEventListener('pointerdown', function h(ev) { if (!m.contains(ev.target)) { m.style.display = 'none'; document.removeEventListener('pointerdown', h); } }), 0);
    };
    sp[0].style.cursor = sp[1].style.cursor = sp[2].style.cursor = 'pointer';
    if (sp[3]) sp[3].style.cursor = 'pointer';
    const cmd = (c) => () => W().submit(c);
    const S = () => W().S;
    sp[0].onclick = () => pop(sp[0], [
      { label: 'Parallel', on: !st.persp, fn: () => setPersp(false) }, { label: 'Perspective', on: st.persp, fn: () => setPersp(true) },
      '-',
      { label: 'Orientation Cube', on: S().viewCube !== false, fn: toggleCube },
      { label: 'Orientation Cube Settings…', fn: openCubeSettings },
      { label: 'Navigation Bar', on: S().navBar !== false, fn: cmd('NAVBAR') },
      { label: 'UCS Icon', on: S().ucsIcon !== false, fn: cmd('UCSICON') },
      '-',
      { label: 'Orbit', on: !!st.orbit, fn: () => setOrbit(!st.orbit) },
      { label: 'Constrained Orbit', fn: cmd('CONSTRAINEDORBIT') },
      { label: 'Continuous Orbit', fn: cmd('CONTINUOUSORBIT') },
      { label: 'Zoom Extents', fn: () => W().api.zoomExtents() }, { label: 'Zoom Previous', fn: () => W().api.zoom.previous() },
    ]);
    sp[1].onclick = () => {
      const named = Object.keys((W().doc && W().doc.views) || {});
      const grp = (names) => names.map((v) => ({ label: v, on: st.view === v, fn: () => setView(v) }));
      pop(sp[1], [...grp(['Top', 'Bottom', 'Left', 'Right', 'Front', 'Back']), '-', ...grp(['SW Isometric', 'SE Isometric', 'NE Isometric', 'NW Isometric']), '-',
        ...named.map((n) => ({ label: n, fn: () => { Object.assign(W().view, W().doc.views[n]); W().refreshAll && W().refreshAll(); } })), ...(named.length ? ['-'] : []),
        { label: 'Plan View (current UCS)', fn: cmd('PLAN') }, { label: 'View Manager…', fn: cmd('VIEW') }]);
    };
    sp[2].onclick = () => {
      const g = (names) => names.filter((x) => STYLES.includes(x)).map((x) => ({ label: x, on: st.style === x, fn: () => setStyle(x) }));
      pop(sp[2], [...g(['2D Wireframe', 'Wireframe', 'Hidden']), '-', ...g(['Conceptual', 'Realistic', 'Shaded', 'Shaded with edges', 'Shades of Gray', 'X-ray', 'Zebra']), '-', { label: 'Visual Styles…', fn: cmd('VISUALSTYLES') }]);
    };
    if (sp[3]) sp[3].onclick = () => pop(sp[3], [
      { label: 'Enhanced Quality', on: st.quality === 'enhanced', fn: () => setQuality('enhanced') },
      { label: 'Standard Quality', on: st.quality === 'standard', fn: () => setQuality('standard') },
    ]);
  }
  /* programmatic navigation for the navigation wheel (pixel deltas) */
  function navPan(dx, dy) {
    if (!enter3D()) return; beginInteract();
    const k = 2 * st.halfH / Math.max(1, rects().cv.height);
    const right = new THREE.Vector3().crossVectors(st.up, st.dir).normalize(), up = new THREE.Vector3().crossVectors(st.dir, right).normalize();
    st.target.addScaledVector(right, -dx * k).addScaledVector(up, dy * k); I().render(); endInteractSoon();
  }
  function navOrbit(dx, dy) { if (!enter3D()) return; if (!active()) setView(DEFAULT_VIEW, { instant: true }); beginInteract(); orbitBy(dx, dy); st.view = 'Custom'; I().render(); updateLabel(); endInteractSoon(); }
  function navZoom(f) { if (!enter3D()) return; beginInteract(); st.halfH = Math.max(1e-6, st.halfH * f); I().render(); endInteractSoon(); }
  function navCenter(cx, cy) { if (!enter3D()) return; const p = planeAtTarget(cx, cy); st.target.copy(p); I().render(); }
  function navWalk(dx, dy) {   // forward/back along the ground, turn left/right about the vertical axis through the target
    if (!enter3D()) return; beginInteract();
    const k = 2 * st.halfH / Math.max(1, rects().cv.height), Z = new THREE.Vector3(0, 0, 1);
    const fwd = new THREE.Vector3(-st.dir.x, -st.dir.y, 0); if (fwd.lengthSq() < 1e-9) fwd.copy(st.up).setZ(0); fwd.normalize();
    st.target.addScaledVector(fwd, -dy * k);
    if (dx) { st.dir.applyAxisAngle(Z, -dx * 0.006); st.up.applyAxisAngle(Z, -dx * 0.006); st.dir.normalize(); }
    st.view = 'Custom'; I().render(); updateLabel(); endInteractSoon();
  }
  function navLook(dx, dy) {   // turn the view about the camera position instead of the target
    if (!enter3D()) return; beginInteract();
    const L = st.halfH * 3, eye = st.target.clone().addScaledVector(st.dir, L), Z = new THREE.Vector3(0, 0, 1);
    st.dir.applyAxisAngle(Z, dx * 0.005); st.up.applyAxisAngle(Z, dx * 0.005);
    const right = new THREE.Vector3().crossVectors(st.up, st.dir).normalize(), nd = st.dir.clone().applyAxisAngle(right, dy * 0.005);
    if (Math.abs(nd.z) < 0.999) st.dir.copy(nd);
    st.dir.normalize(); st.target.copy(eye).addScaledVector(st.dir, -L); st.view = 'Custom'; I().render(); updateLabel(); endInteractSoon();
  }
  function navUpDown(dy) { if (!enter3D()) return; beginInteract(); st.target.z += -dy * 2 * st.halfH / Math.max(1, rects().cv.height); I().render(); endInteractSoon(); }
  function snapshot() { return { dir: st.dir.toArray(), up: st.up.toArray(), target: st.target.toArray(), halfH: st.halfH, view: st.view }; }
  function restore(sn) { st.dir.fromArray(sn.dir); st.up.fromArray(sn.up); st.target.fromArray(sn.target); st.halfH = sn.halfH; st.view = sn.view; dirAnim = camAnim = null; I().render(); updateLabel(); }
  function setPersp(on) { if (!enter3D()) return; if (on && !active()) { syncFrom2D(); st.view = DEFAULT_VIEW; st.dir.set(...VIEWS[DEFAULT_VIEW]).normalize(); st.up.copy(upFor(st.dir)); if (st.style === '2D Wireframe') st.style = 'Shaded with edges'; } st.persp = !!on; finish(); }
  function setOrbit(on) { if (!enter3D()) return; if (on && !active()) setView(DEFAULT_VIEW); st.orbit = !!on; canvas.style.cursor = on ? 'grab' : ''; I().render(); }
  function toggleCube() {
    W().S.viewCube = W().S.viewCube === false;
    W().log(`<Orientation Cube ${W().S.viewCube ? 'on' : 'off'}>`, 'muted');
    if (W()._int && W()._int.saveSettings) W()._int.saveSettings();
    syncVisibility();
  }
  /* dropAnim: another drawing is coming in; otherwise a view change that is still turning goes on (stopping it left the view tilted) */
  function clearTransient(dropAnim) { hoverId = null; hoverEdge = dimTarget = null; win = null; snapHit = trackHit = polarHit = null; acqKey = ''; clearTimeout(acqTimer); orbitDrag = panDrag = zoomDrag = null; cursor3 = null; if (dropAnim) { dirAnim = camAnim = null; anim = null; } lastDynPlane = null; }
  function setState(s) {
    if (!s) return;
    if (s.target && typeof s.target.x === 'number') st.target.set(s.target.x, s.target.y, s.target.z || 0);
    if (Array.isArray(s.up) && s.up.length === 3) st.up.set(s.up[0], s.up[1], s.up[2]).normalize();
    if (typeof s.halfH === 'number' && s.halfH > 1e-9) st.halfH = s.halfH;
    if (s.persp != null) st.persp = !!s.persp;
    if (s.tw && s.th) { const H = Math.max(1, rects().cv.height || 1), aspect = Math.max(0.1, (rects().cv.width || 1) / H); st.halfH = Math.max(st.halfH, (s.th || 1) / 2, ((s.tw || 1) / 2) / aspect); }
    dirAnim = camAnim = null; I().render();
  }
  function dispose() {
    clearTimeout(idleTimer);
    if (resizeObs) { resizeObs.disconnect(); resizeObs = null; }
    if (onDocKey) { document.removeEventListener('keydown', onDocKey); onDocKey = null; }
    if (onWinBlur) { window.removeEventListener('blur', onWinBlur); onWinBlur = null; }
    if (studioEnv) { studioEnv.dispose(); studioEnv = null; }
    disposeSceneObjects();
    if (shadowPlane) { disposeObject(shadowPlane); if (scene) scene.remove(shadowPlane); shadowPlane = null; }
    if (pvRenderer) { pvRenderer.dispose(); pvRenderer = null; }
    if (pvCanvas && pvCanvas.parentNode) pvCanvas.remove();
    pvCanvas = null; pvScene = null;
    if (vcRenderer) { vcRenderer.dispose(); vcRenderer = null; }
    if (renderer) { renderer.dispose(); renderer = null; }
    if (canvas && canvas.parentNode) canvas.remove();
    if (vcCanvas && vcCanvas.parentNode) vcCanvas.remove();
    if (vcHome) vcHome.remove(); if (vcWcs) vcWcs.remove(); vcRoll.concat(vcArrows).forEach((b) => b.remove()); vcRoll = []; vcArrows = []; if (vcWrap) vcWrap.remove(); vcWrap = null; vcDecor = []; vcHome = vcWcs = vcHi = null;
    if (ov && ov.parentNode) ov.remove();
    canvas = null; vcCanvas = null; ov = null; split = null; if (viewsEl) viewsEl.remove(); viewsEl = null;
    ready = false;
  }

  /* public */
  /* takes the solver result off the picture; true when there was one */
  function dropFea() {
    const m = scene.getObjectByName('__feaOverlay'); if (!m) return false;
    scene.remove(m); m.geometry.dispose(); m.material.dispose(); if (gSolids) gSolids.visible = true; return true;
  }
  const api = {
    get interacting() { return interacting; },
    get gridBuilds() { return gridBuilds; },
    /* how the picture moved since a moment ago: three world points of the plane the labels are followed on, as screen positions.
       same: the direction of view is unchanged (pan, zoom), then a plane facing the viewer is exact for everything */
    probe(from) {
      const r = new THREE.Vector3().crossVectors(st.up, st.dir).normalize(), u = new THREE.Vector3().crossVectors(st.dir, r).normalize(), k = from ? from.k : st.halfH;
      const same = from && Math.abs(from.dir.dot(st.dir) - 1) < 1e-10 && Math.abs(from.up.dot(st.up) - 1) < 1e-10;
      const o = from ? from.o : st.target.clone(), F = (a, b) => [o, o.clone().addScaledVector(a, k), o.clone().addScaledVector(b, k)].map((p) => toScreen([p.x, p.y, p.z]));
      if (from) return same ? F(r, u) : F(new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0));
      return { o, k, dir: st.dir.clone(), up: st.up.clone(), face: F(r, u), flat: F(new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0)), same: (f) => Math.abs(f.dir.dot(st.dir) - 1) < 1e-10 && Math.abs(f.up.dot(st.up) - 1) < 1e-10 };
    },
    get halo() { return g2d ? !(split && st.style.includes('Wireframe')) && g2d.children.some((o) => o.userData.halo) : false; },
    /* what the 3D scene holds for the drawing's lines: segment count and how many of each colour (used by tests) */
    sceneStats() {
      const out = { segments: segIds.length, colours: {}, fillTriangles: 0, images: 0, toneMapped: false, dashed: 0, wide: 0, drawn: 0 };
      for (const o of g2d.children) if (o.isLineSegments) out.drawn += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 2; else if (o.userData.line) out.drawn += o.userData.line.n;
      for (let i = 0; i < segIds.length; i++) { const h = hexOf(segCol[3 * i], segCol[3 * i + 1], segCol[3 * i + 2]); out.colours[h] = (out.colours[h] || 0) + 1; }
      for (const o of g2d.children) { out.toneMapped = out.toneMapped || !!o.material.toneMapped; const l = o.userData.line; if (l) { if (l.lp) out.dashed += l.n; if (l.wide) out.wide += l.n; } }
      out.toneMapped = out.toneMapped || gFills.children.some((m) => m.material.toneMapped);
      for (const m of gFills.children) { if (m.userData.fills) out.fillTriangles += m.geometry.attributes.position.count / 3; else if (m.userData.image) out.images++; }
      return out;
    },
    get state() { return { view: st.view, style: st.style, quality: st.quality, persp: st.persp, dir: st.dir ? st.dir.toArray() : [0, 0, 1], up: st.up ? st.up.toArray() : [0, 1, 0], target: st.target ? st.target.toArray() : [0, 0, 0], halfH: st.halfH }; },
    VIEWS, STYLES, QUALITIES, DEFAULT_VIEW, WS_VIEW, navPan, navOrbit, navZoom, navCenter, navWalk, navLook, navUpDown, snapshot, restore, openCubeSettings, applyCubeSettings, active, still: () => !anim, init, draw, setView, setStyle, setQuality, setDir, setPersp, setOrbit, zoomExtents, labelMenus, dispose,
    toggleCube, syncVisibility, clearTransient, setState,
    setSplit, fitViews, activate, solidView, showDrawing, enlarge, inView, setLink: (on) => { link = !!on; if (split) { fitViews(); } return link; },
    get split() { return split ? { kind: split.kind, active: split.act, big: split.big, link, views: split.panes.map((p, i) => { const s = i === split.act ? st : p; return { name: viewName(i), view: s.view, style: s.style, halfH: s.halfH, target: s.target.toArray(), dir: s.dir.toArray(), rect: paneRect(i), painted: p.painted }; }) } : null; },
    origin: () => { const r = ready ? rects().cv : null, w = r && wholeRects().cv; return r ? [r.left - w.left, r.top - w.top] : [0, 0]; },
    SOLID_CMDS, zoomer, screenRect,
    /* the plane of the view that is worked in, when it is Front or Right of several views (Top is the plane of the drawing itself) */
    levelPlane: () => (split && active() && isLevel(st.dir) && Math.abs(st.dir.z) < 0.5 ? planeForPoint({ x: 0, y: 0, z: 0 }) : null),
    workingPlane, planeForPoint, dynPlane: () => (active() ? lastDynPlane : null),
    dimTarget: () => dimTarget, ctrlHeld: () => !!mouse.ctrl,
    trackHit: () => trackHit && { p: [trackHit.p.x, trackHit.p.y, trackHit.p.z], lines: trackHit.lines.length }, polarHit: () => polarHit, hoverId: () => hoverId,
    snapHit: () => snapHit, snapCount: () => snapPts.length,
    /* the solid under the mouse: { id, point: [x,y,z], normal: [x,y,z] } in world coordinates, or null */
    faceUnder: (cx = mouse.x, cy = mouse.y) => {
      if (!ready || !mouse.in) return null;
      const h = pickSolid(cx, cy); if (!h || !h.face) return null;
      const n = h.face.normal.clone().transformDirection(h.object.matrixWorld);
      return { id: h.object.parent && h.object.parent.userData ? h.object.parent.userData.id : null, point: [h.point.x, h.point.y, h.point.z], normal: [n.x, n.y, n.z] };
    },
    camera: () => (ready ? cam() : null), toScreen, pickEntity, dragPicks, compute3DPoint, nearestPoly, reach, nearBox, renderer: () => renderer,
    /* assembly animation bridge (zero document mutation, instant reset) */
    animCanvas: () => (ready ? canvas : null),
    renderFrame: () => { if (ready) I().render(); },
    solidInfos: () => {
      if (!ready || !gSolids) return [];
      const out = [];
      for (const grp of gSolids.children) {
        const ud = grp.userData || {};
        if (ud.id == null || !ud.box) continue;
        const c = new THREE.Vector3(), sz = new THREE.Vector3();
        ud.box.getCenter(c); ud.box.getSize(sz);
        const name = (ud.e && ud.e.name) ? String(ud.e.name) : `Solid ${ud.id}`;
        out.push({ id: ud.id, name, center: [c.x, c.y, c.z], size: [sz.x, sz.y, sz.z] });
      }
      return out;
    },
    applyAnimPose: (poses) => {
      if (!ready || !gSolids) return;
      const byId = new Map();
      for (const p of poses || []) byId.set(String(p.id), p);
      for (const grp of gSolids.children) {
        const ud = grp.userData || {};
        const p = byId.get(String(ud.id));
        if (!p) continue;
        if (!ud._animOrig) {
          const mats = [];
          grp.traverse((ch) => {
            if (ch.material) {
              const arr = Array.isArray(ch.material) ? ch.material : [ch.material];
              for (const m of arr) mats.push({ m, opacity: m.opacity, transparent: m.transparent, depthWrite: m.depthWrite });
            }
          });
          ud._animOrig = { mats };
        }
        grp.position.set(p.px || 0, p.py || 0, p.pz || 0);
        if (p.quat) grp.quaternion.set(p.quat[0], p.quat[1], p.quat[2], p.quat[3]);
        else grp.quaternion.identity();
        grp.visible = p.visible !== false;
        const op = typeof p.opacity === 'number' ? Math.max(0, Math.min(1, p.opacity)) : 1;
        for (const rec of ud._animOrig.mats) {
          if (op < 0.999) {
            rec.m.transparent = true;
            rec.m.opacity = rec.opacity * op;
            rec.m.depthWrite = false;
          } else {
            rec.m.transparent = rec.transparent;
            rec.m.opacity = rec.opacity;
            rec.m.depthWrite = rec.depthWrite;
          }
          rec.m.needsUpdate = true;
        }
      }
      I().render();
    },
    resetAnimPose: () => {
      if (!ready || !gSolids) return;
      for (const grp of gSolids.children) {
        grp.position.set(0, 0, 0);
        grp.quaternion.identity();
        grp.visible = true;
        const ud = grp.userData || {};
        if (ud._animOrig) {
          for (const rec of ud._animOrig.mats) {
            rec.m.transparent = rec.transparent;
            rec.m.opacity = rec.opacity;
            rec.m.depthWrite = rec.depthWrite;
            rec.m.needsUpdate = true;
          }
          delete ud._animOrig;
        }
      }
      I().render();
    },
    /* FEA 3D exterior-surface heatmap overlay (vertexColors + deformation scale + clip plane) */
    /* the result of the solver on the formed part. opts: values per vertex with lo..hi for the colours (flip: small is red), cut: hide what is
       below, deformScale, clipAxis + clipFrac */
    setFeaMesh: (surface, opts = {}) => {
      if (!ready || !scene || !surface || !surface.positions || !surface.indices) return false;
      dropFea();
      const scale = Number.isFinite(opts.deformScale) ? opts.deformScale : 1;
      const yieldMPa = Math.max(1, Number(opts.yieldMPa) || 310);
      const pos = surface.positions, disp = surface.displacements || [], n = Math.floor(pos.length / 3);
      const outPos = new Float32Array(n * 3), colors = new Float32Array(n * 3);
      const vals = opts.values || surface.mises || [];
      const lo = Number.isFinite(opts.lo) ? opts.lo : 0, hi = Number.isFinite(opts.hi) ? opts.hi : vals.reduce((a, b) => Math.max(a, b), 1e-6);
      const cl = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
      for (let i = 0; i < n; i++) {
        for (let a = 0; a < 3; a++) outPos[i * 3 + a] = pos[i * 3 + a] + (disp[i * 3 + a] || 0) * scale;
        const q = cl(((vals[i] || 0) - lo) / Math.max(1e-12, hi - lo)), t = opts.flip ? 1 - q : q;
        colors[i * 3] = cl(1.5 - Math.abs(4 * t - 3));
        colors[i * 3 + 1] = cl(1.5 - Math.abs(4 * t - 2));
        colors[i * 3 + 2] = cl(1.5 - Math.abs(4 * t - 1));
      }
      let index = surface.indices;
      if (Number.isFinite(opts.cut)) { index = []; for (let i = 0; i < surface.indices.length; i += 3) { const T = [surface.indices[i], surface.indices[i + 1], surface.indices[i + 2]]; if (T.some((k) => vals[k] >= opts.cut)) index.push(...T); } }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(outPos, 3));
      geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      geo.setIndex(index);
      geo.computeVertexNormals();
      geo.computeBoundingBox();

      const clips = [];
      if (opts.clipAxis && opts.clipAxis !== 'off' && geo.boundingBox) {
        const bb = geo.boundingBox;
        const ax = opts.clipAxis === 'x' ? 0 : opts.clipAxis === 'y' ? 1 : 2;
        const mn = bb.min.getComponent(ax), mx = bb.max.getComponent(ax);
        const frac = cl(Number.isFinite(opts.clipFrac) ? opts.clipFrac : 0.5);
        const cut = mn + (mx - mn) * frac;
        const nrm = new THREE.Vector3(ax === 0 ? -1 : 0, ax === 1 ? -1 : 0, ax === 2 ? -1 : 0);
        clips.push(new THREE.Plane(nrm, cut));
        if (renderer) renderer.localClippingEnabled = true;
      }
      const mat = new THREE.MeshLambertMaterial({      // no shine: the colours are values
        vertexColors: true,
        side: THREE.DoubleSide,
        clippingPlanes: clips,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.name = '__feaOverlay'; if (gSolids) gSolids.visible = false;      // the solids as drawn would hide the formed part; dropFea shows them again
      mesh.userData = { feaSurface: surface, yieldMPa, scale };
      scene.add(mesh);
      I().render();
      return true;
    },
    /* two fingers zoom and move, three turn (js/touch.js) */
    pinch: (f, x0, y0, x1, y1) => {
      const go = () => { const a = planeAtTarget(x0, y0); st.halfH = Math.max(1e-6, st.halfH / f); const b = planeAtTarget(x1, y1); st.target.add(a.sub(b)); }, i = split ? viewAt(x0, y0) : -1;
      beginInteract(); settleCam(); if (split && i >= 0 && i !== split.act) { inView(i, go); split.panes[i].dirty = true; } else go(); I().render(); endInteractSoon();
    },
    turnBy: (dx, dy) => { beginInteract(); settleCam(); orbitBy(dx, dy); I().render(); endInteractSoon(); },
    hasFeaMesh: () => Boolean(ready && scene && scene.getObjectByName('__feaOverlay')),
    zoomFeaMesh: () => { const m = ready && scene && scene.getObjectByName('__feaOverlay'); if (m) { const f = fitBox(m.geometry.boundingBox); moveTo(f.c, f.h); } },
    /* the values under the pointer, interpolated in the triangle that is hit; what the clip plane hides cannot be hit */
    probeFeaAt: (clientX, clientY) => {
      const overlay = ready && scene && scene.getObjectByName('__feaOverlay'); if (!overlay) return null;
      const rect = canvas.getBoundingClientRect(), cam = st.persp ? camP : camO;
      raycaster.setFromCamera(new THREE.Vector2(((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1, -((clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1), cam);
      const hit = raycaster.intersectObject(overlay, false).find((h) => overlay.material.clippingPlanes.every((p) => p.distanceToPoint(h.point) >= 0)); if (!hit || !hit.face) return null;
      const S = overlay.userData.feaSurface, ids = [hit.face.a, hit.face.b, hit.face.c], P = overlay.geometry.getAttribute('position'), v = ids.map((i) => new THREE.Vector3().fromBufferAttribute(P, i));
      const w = THREE.Triangle.getBarycoord(hit.point, v[0], v[1], v[2], new THREE.Vector3()).toArray(), mix = (a) => (a && a.length ? ids.reduce((s, i, k) => s + w[k] * (a[i] || 0), 0) : 0), mises = mix(S.mises);
      return { point: hit.point.toArray(), mises, peeq: mix(S.peeq), disp: mix(S.disp_mag), safety: Math.min(5, overlay.userData.yieldMPa / Math.max(1, mises)), temp: S.temp ? mix(S.temp) : null, damage: S.damage ? mix(S.damage) : null, hv: S.hv ? mix(S.hv) : null, cracked: S.cracked ? mix(S.cracked) > 0.5 : false };
    },
    clearFeaMesh: () => { if (ready && scene && dropFea()) I().render(); },
  };
  return api;
})();
window.View3D = View3D;
/* visual style commands for the ribbon */
(() => {
  const M = { VS_CONCEPTUAL: 'Conceptual', VS_SHADEDEDGES: 'Shaded with edges', VS_SHADED: 'Shaded', VS_REALISTIC: 'Realistic', VS_HIDDEN: 'Hidden', VS_WIREFRAME: 'Wireframe', VS_XRAY: 'X-ray', VS_GRAY: 'Shades of Gray', VS_2D: '2D Wireframe', VS_ZEBRA: 'Zebra' };
  for (const [k, v] of Object.entries(M)) Commands.defs[k] = [function* () { View3D.setStyle(v); }, `Visual style: ${v}`];
  Commands.defs.ZEBRA = [function* () { if (!View3D.active()) View3D.setDir([1, -1, 0.8]); View3D.setStyle('Zebra'); WebCAD && WebCAD.log && WebCAD.log('Zebra analysis: stripe continuity shows surface smoothness (mesh display).', 'muted'); }, 'Shows zebra stripes to evaluate surface continuity'];
})();
try { View3D.labelMenus(); } catch (e) { /* ignore */ }
