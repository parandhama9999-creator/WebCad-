# WebCAD Plugins

> **Original work only.** No Autodesk/AutoCAD code, DLLs, or assets.
> Plugins are trusted code that runs inside WebCAD (same trust level as `.lsp` scripts).
> Only install plugins you trust.
>
> Plugins load only while WebCAD is licensed or in its 14-day trial. When the trial has ended and no valid licence key is active, no plugin code runs.

## Installing a plugin

1. In WebCAD type **`PLUGINS`** (or ribbon: **AI & Automation → Plugins**).
2. Press **Install…** and pick one of:
   - a **folder** containing `plugin.json` + `plugin.js` (pick all files together),
   - a **single `.js` or `.lsp` file**,
   - a **`.zip` pack** containing `plugin.json`.
3. The plugin loads immediately. Commands it registers can be typed at the command line.
4. Enable/disable, load/unload, and remove plugins from the same manager.
   Enabled plugins reload automatically at startup.
5. `PLUGINLOAD` does the same Install picker. `PLUGINUNLOAD` unloads by name/command.

## Plugin pack format

```text
my-plugin/
  plugin.json
  plugin.js        (main JavaScript — receives `api`)
  extra.lsp        (optional — loaded through the LISP loader)
```

### plugin.json

```json
{
  "id": "hello-box",
  "name": "Hello Box",
  "version": "1.0.0",
  "author": "Your Name",
  "description": "Draws a demo box with holes",
  "main": "plugin.js",
  "loadAtStartup": true
}
```

### plugin.js (author API)

```js
// `api` is passed in. Simple plugins can just call api.* at top level.
api.registerCommand('HELLOBOX', 'Draw a hello box with 4 holes', function* (cmdApi) {
  api.log('Drawing hello box…');
  if (api.cad) {
    api.cad.layer('BOX', 3);
    api.cad.rect(0, 0, 100, 60);
    api.cad.circle(20, 20, 5);
    api.cad.circle(80, 20, 5);
    api.cad.zoom();
  }
});

api.onUnload(() => { api.log('Hello Box unloaded'); });
```

Author API (`api`):

| Member | Use |
|---|---|
| `api.registerCommand(name, description, fn)` | Add a command. `fn(cmdApi, preset)` may be a generator (`yield {type:'point',prompt}` …) or a plain function. |
| `api.unregisterCommand(name)` | Remove one of your commands |
| `api.command(name)` / `api.submit(text)` | Run built-in commands |
| `api.cad` | Automation `cad` API (`cad.line/circle/rect/layer/entities/…`) |
| `api.doc` / `api.api` / `api.selection` / `api.S` | Live drawing document, command API, selection, settings |
| `api.log(...)` | Write to the command history |
| `api.onUnload(fn)` | Cleanup when the plugin is unloaded/disabled |
| `api.runScript(text)` / `api.runJS(code)` | Run .scr / JavaScript automation |

Rules:
- Command names must be unique. Built-in commands cannot be overwritten.
- A failed plugin load removes any commands it half-registered.

## LISP plugins

Any `.lsp` files in the pack (or a standalone `.lsp` install) load through the
existing LISP interpreter. `(defun C:MYCMD ...)` becomes the `MYCMD` command —
exactly like AutoCAD APPLOAD. Use `APPLOAD` Startup Suite as before for pure scripts.

## Script addons (no plugin pack needed)

- `.scr` with `SCRIPT`, `.js` with `JSRUN`, `.lsp` with `APPLOAD` — unchanged.
- `AUTOMATION` editor + `ACTRECORD` recorder still work for quick scripts.

## Native (Rust) work

Heavy or protected logic belongs in Rust behind Tauri commands (like licence
verification, DWG, CSG). Plugins stay JavaScript/LISP; they call Rust only
through commands the app already exposes. There is **no DLL plugin ABI** by design.
