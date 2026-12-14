/* WebCAD — desktop bridge. Active only inside the Rust/Tauri desktop app (window.__TAURI__ present). */
'use strict';

(() => {
  const T = window.__TAURI__;
  if (!T || !T.core) return;
  const invoke = T.core.invoke;
  const W = () => window.WebCAD;

  const blobToB64 = (blob) => new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result).split(',')[1] || '');
    r.onerror = rej;
    r.readAsDataURL(blob);
  });
  const extOf = (name) => (String(name).match(/\.([a-z0-9]+)$/i) || [, ''])[1].toLowerCase();
  const baseName = (p) => String(p).split('/').pop().split(String.fromCharCode(92)).pop();
  const say = (m, cls) => (W() && W().log ? W().log(m, cls) : console.log(m));

  async function setTitle() {
    try {
      const w = T.window && T.window.getCurrentWindow ? T.window.getCurrentWindow() : null;
      if (w) await w.setTitle(`WebCAD — ${W().path || W().fileName}`);
    } catch (e) { /* permission missing */ }
  }

  const bytesToB64 = (u8) => {
    let s = '';
    for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
    return btoa(s);
  };
  const b64ToBytes = (b64) => {
    const bin = atob(b64), u8 = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    return u8;
  };

  async function saveDwgFile(path, ver) {
    const w = W(), dxf = w.dxf2000(), suggested = w.fileName + '.dwg';
    const bytes = await DWG.fromDXF(dxf, ver || 'AC1032');
    return invoke('save_dwg', { path, suggested, dxf, bytesB64: bytesToB64(bytes) });
  }

  window.WebCADDesktop = {
    async open(path) {
      try {
        const f = await invoke('open_drawing', { path: path || null });
        if (!f) return;
        let dxfText = f.text;
        let via = 'external converter';
        if (f.ext === 'dwg' && !dxfText && f.data_b64) {
          dxfText = await DWG.toDXF(b64ToBytes(f.data_b64));
          via = 'built-in converter';
        }
        W().loadText(f.name.replace(/\.dwg$/i, '.dxf'), dxfText, f.name, f.path);
        if (f.ext === 'dwg') say(`Opened DWG (${via}): ${f.path}`, 'muted');
        setTitle();
      } catch (e) { say('Could not open the file: ' + e, 'err'); }
    },
    async save(saveAs) {
      const w = W(), cur = w.path;
      const ext = !saveAs && cur ? extOf(cur) : 'json';
      try {
        let p;
        if (ext === 'dwg') p = await saveDwgFile(cur);
        else if (ext === 'dxf') p = await invoke('save_text', { path: cur, suggested: w.fileName + '.dxf', ext: 'dxf', content: w.dxf2000() });
        else p = await invoke('save_text', { path: saveAs ? null : cur, suggested: w.fileName + '.wcad.json', ext: 'json', content: w.json() });
        if (p) { w.path = p; w.markSaved(baseName(p)); say(`Saved ${p}`); setTitle(); }
      } catch (e) { say('Save failed: ' + e, 'err'); }
    },
    async saveDWG() {
      const w = W();
      try {
        const p = await saveDwgFile(null);
        if (p) { w.path = p; w.markSaved(baseName(p)); say(`Saved DWG: ${p}`); setTitle(); }
      } catch (e) { say('' + e, 'err'); }
    },
    async converter(choose) {
      try {
        const c = await invoke(choose ? 'choose_converter' : 'converter_status');
        if (!c.found && !choose) return;
        say(c.found ? `DWG converter: ${c.description}${c.can_write ? '' : ' (open only)'}` : c.description, c.found ? 'muted' : 'err');
      } catch (e) { say('' + e, 'err'); }
    },
    async recent() { try { return await invoke('recent_files'); } catch (e) { return []; } },
    setDirty(v) { invoke('set_dirty', { dirty: !!v }).catch(() => {}); },
    ask(message, okLabel) { return invoke('ask_user', { message, okLabel: okLabel || 'OK' }).catch(() => window.confirm(message)); },
    /* Deterministic T2D DSL engine in Rust (see docs/t2d-dsl-spec.md). Rejects with the
       engine error text; callers fall back to the JS engine. */
    t2dExecute(dsl) { return invoke('t2d_execute', { dsl: String(dsl) }); },
    discardBackup(id) { invoke('backup_delete', { id }).catch(() => {}); },
  };

  // Downloads (PDF, PNG, SVG, DXF exports) become native "Save As" dialogs.
  const origDownload = IO.download;
  IO.download = async (name, content, mime) => {
    const ext = extOf(name) || 'txt';
    try {
      let p;
      if (content instanceof Blob) p = await invoke('save_binary', { suggested: name, ext, dataB64: await blobToB64(content) });
      else p = await invoke('save_text', { path: null, suggested: name, ext, content: String(content) });
      if (p) say(`Saved ${p}`, 'muted');
    } catch (e) { say('Save failed: ' + e, 'err'); origDownload(name, content, mime); }
  };

  // Automatic backups of every unsaved drawing, every 60 seconds.
  const lastBackup = new Map();   // only drawings that changed since the last backup are written
  async function backupAll() {
    try {
      if (W().busy) return;
      for (const t of W().dirtyTabs()) {
        if (lastBackup.get(t.id) === t.json) continue;
        await invoke('backup_write', { id: t.id, name: t.name, content: t.json });
        lastBackup.set(t.id, t.json);
      }
    } catch (e) { /* ignore */ }
  }
  setInterval(backupAll, 60000);

  // Drag & drop files onto the window, and files opened while WebCAD is already running.
  if (T.event && T.event.listen) {
    // Window closed with "save": save everything, then quit. A cancelled or failed save keeps WebCAD open.
    T.event.listen('webcad://quit-save-all', async () => {
      try {
        if (await W().saveAll()) await invoke('quit_app');
        else say('WebCAD stays open: not every drawing was saved.', 'err');
      } catch (e) { say('Save failed: ' + e, 'err'); }
    });
    T.event.listen('webcad://open-file', (ev) => { if (ev.payload) window.WebCADDesktop.open(ev.payload); });
    T.event.listen('tauri://drag-drop', (ev) => {
      const paths = (ev.payload && ev.payload.paths) || [];
      paths.filter((p) => /\.(dxf|dwg|json)$/i.test(p)).forEach((p) => window.WebCADDesktop.open(p));
    });
  }

  window.addEventListener('load', async () => {
    document.documentElement.classList.add('desktop');
    // Crash recovery: drawings backed up by a session that did not close normally.
    try {
      const list = await invoke('recover_list');
      if (list.length && await window.WebCADDesktop.ask(`WebCAD did not close normally last time.\n\nRecover ${list.length} unsaved drawing(s)?\n\n${list.map((r) => '• ' + r.name).join('\n')}`, 'Recover')) {
        for (const r of list) W().openRecovered(r.name, await invoke('recover_read', { path: r.path }));
        say(`Recovered ${list.length} drawing(s). Save them to keep the changes.`, 'echo');
      }
      if (list.length) await invoke('recover_discard');
    } catch (e) { /* ignore */ }
    try { const f = await invoke('startup_file'); if (f) window.WebCADDesktop.open(f); } catch (e) { /* ignore */ }
    window.WebCADDesktop.converter(false);
  });
})();
