// Copyright (C) 2026 Parandhama. All Rights Reserved. Commercial software — see LICENSE.
/* WebCAD — Plugin Manager.
 *
 * A plugin is a folder (or .zip) containing:
 *   plugin.json   { id, name, version, author, description, main: "plugin.js" | "plugin.lsp",
 *                   loadAtStartup, commands: ["MYCMD", ...] }
 *   plugin.js     exports webcadPlugin(api) — or just calls the global helpers below
 *   plugin.lsp    optional — loaded through the LISP APPLOAD path
 *
 * The author API (window.WebCADPlugin) gives plugins:
 *   api.registerCommand(name, description, fn)  fn(api,preset) generator or plain function
 *   api.command(name)                           run a builtin/other command
 *   api.cad                                     the Automation `cad` API
 *   api.log(...)/api.doc/api.selection/api.api  the live WebCAD API + drawing
 *
 * Install: Plugin Manager → Install… (pick a folder via its plugin.json,
 *          a single .js/.lsp file, or a .zip containing plugin.json).
 * Stored plugins reload automatically at startup when enabled.
 *
 * Security note (honest): plugins run as trusted code inside the app — the
 * same trust level as .lsp/.scr scripts. Only install plugins you trust.
 * Rust/native work stays behind Tauri commands; this layer is JS/LISP only.
 *
 * Licence: no plugin code runs unless the copy is licensed or inside its trial
 * (checked again on every load), so a plugin cannot be used to skip the licence gate.
 */
'use strict';

(() => {
  const W = () => window.WebCAD;
  const STORE_KEY = 'webcad.plugins.v1';
  /* The live command registry. commands.js declares `const Commands` at script level, which is
     NOT a window property, so look the binding up directly (a window-level registry is only a
     fallback for hosts that publish it there, e.g. the Node tests). */
  const REG = () => {
    if (typeof Commands !== 'undefined' && Commands && Commands.defs) return Commands;
    if (!window.Commands) window.Commands = { defs: {}, aliases: {} };
    if (!window.Commands.defs) window.Commands.defs = {};
    return window.Commands;
  };
  /* Plugins only run while the copy is licensed or in its trial. */
  async function licenceAllows() {
    const L = window.WebCADLicence;
    if (!L || typeof L.status !== 'function') return false;
    try { const s = await L.status(); return s.mode === 'licensed' || (s.mode === 'trial' && s.daysLeft > 0); }
    catch (e) { return false; }
  }

  /* ----------------------------- storage ----------------------------- */
  function loadStore() {
    try { return JSON.parse(localStorage.getItem(STORE_KEY) || '[]'); } catch (e) { return []; }
  }
  function saveStore(list) {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(list)); } catch (e) { /* storage unavailable */ }
  }

  /* ----------------------------- runtime registry ----------------------------- */
  const installed = new Map(); // id -> record {id,name,version,author,description,main,files,source,enabled,loaded,commands:[],cleanup fns}
  const commandOwners = new Map(); // CMD -> pluginId

  function log(msg, kind) { const w = W(); if (w && w.log) w.log(msg, kind || 'muted'); }

  function snapshotCommands() { return new Set(Object.keys(REG().defs)); }

  function makeApi(plugin) {
    const w = W();
    const auto = window.WebCADAutomation || {};
    const cad = auto.makeCad ? auto.makeCad().cad : null;
    const api = {
      plugin,
      log: (...m) => log(m.map((x) => (typeof x === 'object' ? JSON.stringify(x) : String(x))).join(' ')),
      registerCommand(name, description, fn) {
        const NAME = String(name || '').trim().toUpperCase();
        if (!NAME || !/^[A-Z0-9_!-]+$/i.test(NAME)) throw new Error(`Invalid command name: ${name}`);
        const owner = commandOwners.get(NAME);
        if (owner && owner !== plugin.id) throw new Error(`Command ${NAME} already registered by plugin "${owner}"`);
        const reg = REG();
        if (reg.defs[NAME] && owner !== plugin.id) {
          // Builtin commands win — never silently overwrite.
          throw new Error(`Command ${NAME} already exists (built-in)`);
        }
        commandOwners.set(NAME, plugin.id);
        if (!plugin.commands.includes(NAME)) plugin.commands.push(NAME);
        const gen = typeof fn === 'function' ? fn : function* () {};
        reg.defs[NAME] = [
          function* (apiObj, preset) {
            const r = gen(apiObj, preset);
            if (r && typeof r.next === 'function') yield* r;
            else if (r && typeof r.then === 'function') yield undefined; // async: fire-and-forget (documented)
          },
          description || plugin.name,
        ];
        return NAME;
      },
      unregisterCommand(name) {
        const NAME = String(name || '').trim().toUpperCase();
        if (commandOwners.get(NAME) !== plugin.id) return false;
        delete REG().defs[NAME];
        commandOwners.delete(NAME);
        plugin.commands = plugin.commands.filter((c) => c !== NAME);
        return true;
      },
      command: (name) => { if (w && w.startCommand) w.startCommand(String(name)); },
      submit: (text) => { if (w && w.submit) w.submit(String(text)); },
      cad,
      get api() { return W() ? W().api : null; },
      get doc() { return W() ? W().doc : null; },
      get selection() { return W() ? W().selection : null; },
      get S() { return W() ? W().S : null; },
      onUnload(fn) { if (typeof fn === 'function') plugin._cleanups.push(fn); },
      runScript: (text) => (auto.runScript ? auto.runScript(text) : (() => { throw new Error('Automation unavailable'); })()),
      runJS: (code) => (auto.runJS ? auto.runJS(code) : (() => { throw new Error('Automation unavailable'); })()),
    };
    return api;
  }

  function unregisterPluginCommands(plugin) {
    for (const name of [...plugin.commands]) {
      if (commandOwners.get(name) === plugin.id) {
        delete REG().defs[name];
        commandOwners.delete(name);
      }
    }
    plugin.commands = plugin.commands.filter((n) => commandOwners.get(n) === plugin.id);
  }

  async function loadPlugin(record) {
    if (record.loaded) return true;
    if (!(await licenceAllows())) {
      log(`Plugin "${record.name}" was not loaded: plugins need an active licence or trial.`, 'err');
      return false;
    }
    const plugin = record;
    plugin._cleanups = plugin._cleanups || [];
    plugin.commands = plugin.commands || [];
    const before = snapshotCommands();
    try {
      const api = makeApi(plugin);
      // JS main
      const jsSrc = plugin.files && plugin.files[plugin.main];
      if (jsSrc) {
        // Author style A: `function webcadPlugin(api) {...}` or `module.exports = ...`
        // Author style B (simple): just call `api.registerCommand(...)` / `WebCADPlugin.registerCommand(...)` at top level.
        const fn = new Function('api', 'WebCADPlugin', '"use strict";\n' + jsSrc);
        const ret = fn(api, api);
        if (ret && typeof ret.then === 'function') await ret;
      }
      // LISP main (through the existing APPLOAD/Lisp loader)
      const lispNames = Object.keys(plugin.files || {}).filter((n) => /\.lsp$/i.test(n));
      if (lispNames.length && window.Lisp && window.Lisp.load) {
        for (const n of lispNames) {
          try {
            const added = window.Lisp.load(n, plugin.files[n]) || [];
            for (const c of added) { commandOwners.set(c, plugin.id); if (!plugin.commands.includes(c)) plugin.commands.push(c); }
          } catch (e) { log(`Plugin "${plugin.name}": LISP ${n} failed — ${e.message}`, 'err'); }
        }
      }
      // any other .js files listed in files but not main stay available as data; load .js siblings too
      for (const n of Object.keys(plugin.files || {})) {
        if (n !== plugin.main && /\.js$/i.test(n)) {
          try { new Function('api', 'WebCADPlugin', '"use strict";\n' + plugin.files[n])(api, api); }
          catch (e) { log(`Plugin "${plugin.name}": ${n} failed — ${e.message}`, 'err'); }
        }
      }
      record.loaded = true;
      const addedNow = [...snapshotCommands()].filter((c) => !before.has(c));
      for (const c of addedNow) if (!plugin.commands.includes(c) && !commandOwners.has(c)) { commandOwners.set(c, plugin.id); plugin.commands.push(c); }
      log(`Plugin loaded: ${plugin.name} v${plugin.version || '?'}${plugin.commands.length ? ` (commands: ${plugin.commands.join(', ')})` : ''}`, 'muted');
      return true;
    } catch (e) {
      unregisterPluginCommands(plugin);
      record.loaded = false;
      log(`Plugin "${plugin.name}" failed to load — ${e.message}`, 'err');
      return false;
    }
  }

  async function unloadPlugin(record, silent) {
    if (!record.loaded) return;
    for (const fn of record._cleanups || []) { try { fn(); } catch (e) { /* ignore */ } }
    record._cleanups = [];
    unregisterPluginCommands(record);
    record.loaded = false;
    if (!silent) log(`Plugin unloaded: ${record.name}`, 'muted');
  }

  /* ----------------------------- install / remove ----------------------------- */
  function normalizeRecord(src, files) {
    const id = String(src.id || src.name || 'plugin').trim().toLowerCase().replace(/[^a-z0-9_-]+/g, '-');
    return {
      id,
      name: String(src.name || id),
      version: String(src.version || '1.0.0'),
      author: String(src.author || ''),
      description: String(src.description || ''),
      main: String(src.main || 'plugin.js'),
      loadAtStartup: src.loadAtStartup !== false,
      files: files || {},
      source: src.source || 'folder',
      enabled: src.enabled !== false,
      loaded: false,
      commands: [],
      _cleanups: [],
    };
  }

  async function installFromFiles(fileList) {
    const files = [...fileList];
    const byName = new Map(files.map((f) => [f.name.split('/').pop().toLowerCase(), f]));
    const read = async (f) => (f && f.text ? await f.text() : '');
    let record = null;
    const manifestFile = byName.get('plugin.json');
    if (manifestFile) {
      const text = await read(manifestFile);
      let manifest;
      try { manifest = JSON.parse(text); } catch (e) { throw new Error('plugin.json is invalid JSON: ' + e.message); }
      const bag = {};
      for (const f of files) {
        const base = f.name.split('/').pop();
        bag[base] = await read(f);
      }
      record = normalizeRecord({ ...manifest, source: 'folder' }, bag);
      record.main = manifest.main || record.main;
      // allow manifest.files list
      if (Array.isArray(manifest.files)) record.main = manifest.files.find((n) => /\.js$/i.test(n)) || record.main;
    } else {
      // single file install (.js or .lsp)
      const f = files[0];
      if (!f) throw new Error('No file selected');
      const base = f.name.split('/').pop();
      if (/\.lsp$/i.test(base)) {
        record = normalizeRecord({ name: base.replace(/\.lsp$/i, ''), main: base, source: 'lisp' }, { [base]: await read(f) });
      } else if (/\.js$/i.test(base)) {
        record = normalizeRecord({ name: base.replace(/\.js$/i, ''), main: base, source: 'file' }, { [base]: await read(f) });
      } else {
        throw new Error('Pick a folder containing plugin.json, a .js file, or a .zip plugin pack.');
      }
    }
    if (installed.has(record.id)) await unloadPlugin(installed.get(record.id), true);
    installed.set(record.id, record);
    persist();
    const ok = await loadPlugin(record);
    return { record, ok };
  }

  function persist() {
    const list = [...installed.values()].map((p) => ({
      id: p.id, name: p.name, version: p.version, author: p.author, description: p.description,
      main: p.main, loadAtStartup: p.loadAtStartup, files: p.files, source: p.source, enabled: p.enabled,
    }));
    saveStore(list);
  }
  function restore() {
    for (const raw of loadStore()) {
      const rec = normalizeRecord(raw, raw.files || {});
      rec.enabled = raw.enabled !== false;
      installed.set(rec.id, rec);
    }
  }

  async function startupLoad() {
    restore();
    for (const rec of installed.values()) {
      if (rec.enabled && rec.loadAtStartup) await loadPlugin(rec);
    }
  }

  async function setEnabled(id, enabled) {
    const rec = installed.get(id);
    if (!rec) return;
    rec.enabled = !!enabled;
    persist();
    if (rec.enabled) await loadPlugin(rec);
    else await unloadPlugin(rec);
  }
  async function removePlugin(id) {
    const rec = installed.get(id);
    if (!rec) return;
    await unloadPlugin(rec, true);
    installed.delete(id);
    persist();
    log(`Plugin removed: ${rec.name}`, 'muted');
  }

  /* ----------------------------- Manager UI ----------------------------- */
  let panel = null;
  function buildPanel() {
    panel = document.createElement('div');
    panel.id = 'palPlugins';
    panel.className = 'palette';
    panel.hidden = true;
    panel.innerHTML =
      '<div class="pal-head"><span>PLUGINS</span><button class="pal-close" title="Close">×</button></div>' +
      '<div class="pal-body plg">' +
      '  <div class="plg-bar">' +
      '    <button class="btn primary" id="plgInstall">Install…</button>' +
      '    <button class="btn" id="plgReload">Reload enabled</button>' +
      '    <span class="muted small">Trusted code only — like .lsp scripts.</span>' +
      '  </div>' +
      '  <div id="plgList" class="plg-list"></div>' +
      '  <div class="muted small">A plugin folder needs <b>plugin.json</b> + <b>plugin.js</b> (or .lsp). ' +
      'Plugins register commands you can type at the command line, e.g. HELLOBOX.</div>' +
      '</div>';
    document.getElementById('viewport').appendChild(panel);
    panel.querySelector('.pal-close').onclick = () => { panel.hidden = true; };
    panel.querySelector('#plgInstall').onclick = () => pickInstall();
    panel.querySelector('#plgReload').onclick = async () => {
      for (const rec of installed.values()) if (rec.enabled) { await unloadPlugin(rec, true); await loadPlugin(rec); }
      renderList();
    };
    return panel;
  }
  function renderList() {
    if (!panel) buildPanel();
    const box = panel.querySelector('#plgList');
    box.innerHTML = '';
    if (!installed.size) {
      box.innerHTML = '<div class="muted small">No plugins installed yet. Press Install… and pick a plugin folder, a .js/.lsp file, or a .zip pack.</div>';
      return;
    }
    for (const rec of installed.values()) {
      const row = document.createElement('div');
      row.className = 'plg-row';
      row.innerHTML =
        '<div class="plg-info"><b></b> <span class="muted"></span>' +
        '<div class="small muted"></div>' +
        '<div class="small"></div></div>' +
        '<div class="plg-btns">' +
        '<button class="btn" data-act="toggle"></button>' +
        '<button class="btn" data-act="load"></button>' +
        '<button class="btn" data-act="remove">Remove</button>' +
        '</div>';
      row.querySelector('b').textContent = rec.name;
      row.querySelector('.muted').textContent = `v${rec.version}${rec.author ? ' · ' + rec.author : ''} · ${rec.loaded ? 'loaded' : (rec.enabled ? 'enabled' : 'disabled')}`;
      row.querySelector('.small.muted').textContent = rec.description || '';
      row.querySelector('.small:not(.muted)').textContent = rec.commands.length ? 'Commands: ' + rec.commands.join(', ') : 'Commands: —';
      const tgl = row.querySelector('[data-act=toggle]');
      const lod = row.querySelector('[data-act=load]');
      tgl.textContent = rec.enabled ? 'Disable' : 'Enable';
      lod.textContent = rec.loaded ? 'Unload' : 'Load';
      tgl.onclick = async () => { await setEnabled(rec.id, !rec.enabled); renderList(); };
      lod.onclick = async () => { if (rec.loaded) await unloadPlugin(rec); else await loadPlugin(rec); renderList(); };
      row.querySelector('[data-act=remove]').onclick = async () => { await removePlugin(rec.id); renderList(); };
      box.appendChild(row);
    }
  }
  function openManager() {
    if (!panel) buildPanel();
    renderList();
    panel.hidden = false;
  }

  function pickInstall() {
    const inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = '.json,.js,.lsp,.zip';
    inp.multiple = true;
    inp.style.display = 'none';
    inp.addEventListener('change', async () => {
      const fl = [...inp.files];
      inp.remove();
      if (!fl.length) return;
      try {
        // .zip support: unzip in-browser when JSZip-style global exists; otherwise read entries via DecompressionStream fallback
        const zip = fl.find((f) => /\.zip$/i.test(f.name));
        if (zip && fl.length === 1) {
          const entries = await readZip(zip);
          await installFromFiles(entries);
        } else {
          await installFromFiles(fl);
        }
        renderList();
      } catch (e) {
        log('Plugin install failed: ' + e.message, 'err');
      }
    });
    document.body.appendChild(inp);
    inp.click();
  }

  async function readZip(file) {
    // Minimal ZIP reader (store + deflate via DecompressionStream). No external dependency.
    const buf = new Uint8Array(await file.arrayBuffer());
    const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
    // find End Of Central Directory
    let eocd = -1;
    for (let i = buf.length - 22; i >= 0; i--) { if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break; } }
    if (eocd < 0) throw new Error('Not a valid .zip file');
    const count = view.getUint16(eocd + 10, true);
    const cdOff = view.getUint32(eocd + 16, true);
    const out = [];
    let p = cdOff;
    const dec = new TextDecoder();
    for (let n = 0; n < count; n++) {
      if (view.getUint32(p, true) !== 0x02014b50) break;
      const method = view.getUint16(p + 10, true);
      const csize = view.getUint32(p + 20, true);
      const nameLen = view.getUint16(p + 28, true);
      const extraLen = view.getUint16(p + 30, true);
      const commentLen = view.getUint16(p + 32, true);
      const lho = view.getUint32(p + 42, true);
      const name = dec.decode(buf.subarray(p + 46, p + 46 + nameLen));
      // local header
      const lhNameLen = view.getUint16(lho + 26, true);
      const lhExtraLen = view.getUint16(lho + 28, true);
      const dataOff = lho + 30 + lhNameLen + lhExtraLen;
      let data = buf.subarray(dataOff, dataOff + csize);
      if (method === 8) {
        const ds = new DecompressionStream('deflate-raw');
        const blob = await new Response(new Blob([data]).stream().pipeThrough(ds)).arrayBuffer();
        data = new Uint8Array(blob);
      } else if (method !== 0) {
        throw new Error('Unsupported ZIP compression method: ' + method);
      }
      const text = new TextDecoder().decode(data);
      out.push({ name, text: async () => text });
      p += 46 + nameLen + extraLen + commentLen;
    }
    return out;
  }

  /* ----------------------------- commands ----------------------------- */
  restore();
  REG().defs.PLUGINS = [function* () { setTimeout(openManager, 0); }, 'Open the Plugin Manager (install / enable / load plugins)'];
  REG().defs.PLUGINLOAD = [function* () { setTimeout(pickInstall, 0); }, 'Install a WebCAD plugin (.zip pack, folder with plugin.json, .js or .lsp)'];
  for (const name of ['PLUGINS', 'PLUGINLOAD', 'PLUGINUNLOAD']) commandOwners.set(name, '__webcad__');
  REG().defs.PLUGINUNLOAD = [function* (apiObj) {
    const name = yield { type: 'string', prompt: 'Plugin name or command to unload' };
    if (!name) return;
    const q = String(name).trim().toLowerCase().replace(/[^a-z0-9_-]+/g, '-');
    const rec = installed.get(q) || [...installed.values()].find((r) => r.commands.includes(String(name).toUpperCase()));
    if (!rec) { apiObj.log(`No loaded plugin matching "${name}".`); return; }
    // unloadPlugin is async (not a generator): start it and refresh the manager when done.
    unloadPlugin(rec).then(() => { if (panel) renderList(); });
  }, 'Unload a plugin and remove its commands'];

  // Startup: load enabled plugins (async, after core boot).
  setTimeout(() => { startupLoad().catch((e) => log('Plugin startup failed: ' + e.message, 'err')); }, 900);

  window.WebCADPlugins = {
    list: () => [...installed.values()].map((p) => ({ id: p.id, name: p.name, version: p.version, enabled: p.enabled, loaded: p.loaded, commands: [...p.commands] })),
    install: installFromFiles,
    load: (id) => { const r = installed.get(id); return r ? loadPlugin(r) : Promise.resolve(false); },
    unload: (id) => { const r = installed.get(id); return r ? unloadPlugin(r) : Promise.resolve(); },
    setEnabled, remove: removePlugin, openManager,
  };
  // Author helper used by simple plugins that just call registerCommand.
  window.WebCADPlugin = {
    registerCommand(name, desc, fn) {
      // find the currently-loading plugin via a temp shim: plugins loaded via installFromFiles
      // receive their own api; this global form attaches to a synthetic record.
      const rec = [...installed.values()].find((p) => !p.loaded) || normalizeRecord({ name: 'adhoc' }, {});
      const api = makeApi(rec);
      return api.registerCommand(name, desc, fn);
    },
  };
})();
