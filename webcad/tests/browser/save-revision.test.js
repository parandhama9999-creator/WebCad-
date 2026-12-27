'use strict';
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const ROOT = path.join(__dirname, '..', '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm' };
(async () => {
  const browser = await chromium.launch({executablePath: process.env.CHROMIUM_PATH});
  try {
  const page = await browser.newPage();
  await page.route('http://webcad.test/**', (r) => { const p = path.join(ROOT, decodeURIComponent(new URL(r.request().url()).pathname)); fs.existsSync(p) ? r.fulfill({ contentType: MIME[path.extname(p)] || 'application/octet-stream', body: fs.readFileSync(p) }) : r.fulfill({ status: 404, body: '' }); });
  await page.goto('http://webcad.test/index.html');
  await page.waitForFunction(() => window.WebCAD?.api);
  await page.evaluate(async () => {
    const check = (v,msg) => {if(!v) throw Error(msg);};
    const w = window.WebCAD, deleted = [];
    let finish;
    window.__TAURI__ = {core:{invoke: () => new Promise(resolve => {finish=resolve;})}};
    window.WebCADDesktop = {setDirty(){}, discardBackup(id){deleted.push(id);}};
    function draw(r) { for(const x of ['CIRCLE','5,5',String(r)]) w.submit(x); }
    draw(2);
    const id = w.tabId;
    const first = w.saveNative(true,false);
    w.newDrawing();
    const secondName = w.fileName;
    draw(3);
    finish('/drawings/first.wcad.json');
    check(await first,'first save failed');
    check(w.fileName===secondName && !w.path,'changed unrelated filename');
    check(w.dirtyTabs().length===1 && w.dirtyTabs()[0].id===w.tabId,'cleared wrong tab');
    check(deleted.length===1 && deleted[0]===id,'wrong backup');
    const pending = w.saveNative(true,false);
    draw(4);
    check(!await w.saveNative(true,false),'concurrent save allowed');
    finish('/drawings/second.wcad.json');
    check(!await pending && w.dirtyTabs().length===1 && deleted.length===1,'new edits lost');
    const retry = w.saveNative(false,false);
    finish('/drawings/second.wcad.json');
    check(await retry && !w.dirtyTabs().length,'retry failed');
    w.switchTab(0);
    check(w.fileName==='first' && w.path==='/drawings/first.wcad.json','first save misdirected');
  });
  console.log('Save ownership and revision checks passed');
  } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
