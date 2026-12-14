# Bug audit — Cadora 1.2.27

**Date:** 2026-12-08
**Repository:** `parandhama9999-creator/WebCad-`
**Commit audited:** `d0f052b` (`webcad-v1.2.27`, `main`)
**Scope:** correctness, robustness, data safety, performance and build health of Cadora's own
source. This is a defect audit, not a feature comparison (that is `AUTOCAD-FEATURE-AUDIT.md`).

> **Original work only.** No Autodesk/AutoCAD code, icons, logos, fonts or assets were used or
> consulted. Every finding below was derived from Cadora's own repository.

## How this was checked

1. **REA static analysis** of `webcad/` to inventory modules and command registrations without
   executing the browser app.
2. **Runtime registry load** of every command module under Node with inert stubs:
   **313 command definitions + 182 aliases**. Every alias target was resolved and checked.
3. **Fuzzing of the pure geometry layers** under Node:
   - `Ent` — 6,900 generated cases across every entity type (prims, bbox, area, length, grips,
     snaps, tessellation, outline, transform, hit distance): **0 throws / 0 non-finite**.
   - `G` — 22,005 cases including degenerate inputs (line/line, circle/circle, line/circle,
     circumcircle, 3-point arc, polar, arc span, …): **0 throws / 0 non-finite**.
4. **Test suite:** all 18 Node suites in `webcad/tests/` pass locally.
5. **Syntax:** every `webcad/js/**.js` file passes `node --check`.
6. **DOM cross-check:** every `#id` referenced from JS exists in `index.html` (the only misses are
   panels built at runtime); no duplicate HTML ids.
7. **Targeted source review** of storage, undo, save/export, command dispatch, AI settings,
   import paths and CI, plus a local reproduction of the failing CI step.

**Limitation:** this device (Android/Termux) cannot run the browser or Playwright suites, so
findings are source- and module-level. No interactive UI session was used.

**Severity:** **P1** = data loss or blocks CI/release · **P2** = significant defect
(performance, security, broken user command) · **P3** = edge case / robustness / UX.

## At a glance

| ID | Severity | Area | Finding |
|---|---|---|---|
| B1 | P1 | Storage | Autosave fails silently when `localStorage` is full; no unload warning |
| B2 | P1 | Save/export | `DXFOUT` marks a modified drawing as saved, bypassing the close prompt |
| B3 | P1 | CI / docs | Help-index drift breaks `Cadora checks`; generator cannot see `Object.assign` registrations |
| B4 | P2 | Undo | 200 full-document snapshots, no byte budget → memory blow-up on large drawings |
| B5 | P2 | Performance | Every edit serializes the whole document 3× and writes it synchronously |
| B6 | P2 | Commands | `DDIM` alias points at `DIMSTYLE`, which is not in `Commands.defs` → "Unknown command" |
| B7 | P2 | Security | Web build stores AI API keys in plaintext in `localStorage` |
| B8 | P3 | Robustness | `Math.max(...array)` on unbounded arrays can throw `RangeError` |
| B9 | P3 | UX | Closing a background tab reloads the active tab and clears its selection |
| B10 | P3 | Robustness | `loadDWG` promise chain has no rejection handler |
| B11 | P3 | Robustness | `XATTACH` JSON path can throw on malformed `entities`/`blocks` outside its `try` |
| B12 | P3 | Robustness | No `window.onerror` / `unhandledrejection` handler → failures are invisible |
| B13 | P3 | Robustness | `normalizeDoc` does not validate `layouts[].ents`; a malformed file can crash a layout switch |

## P1 — data loss or release blockers

### B1. Autosave fails silently when browser storage is full

**Evidence:** `webcad/js/app.js:290-292`

```js
function autosave() {
  try { localStorage.setItem(STORE_DOC, serialize()); localStorage.setItem(STORE_SET, JSON.stringify(S)); } catch (e) { /* storage unavailable */ }
}
```

`localStorage` is typically limited to ~5 MB per origin. A CAD drawing with many entities,
blocks, linetypes and embedded images can exceed that. `QuotaExceededError` is swallowed with the
comment "storage unavailable"; the user is never told that the recovery copy stopped updating.
There is also **no `beforeunload` / `unload` warning** anywhere in `webcad/js` (grep confirms), so
closing the browser tab loses every change made after the last successful save.

The desktop build mitigates this with a 60-second backup loop (`webcad/js/desktop.js:105-115`),
but the browser build has no equivalent, and the browser build is the one that stores drawings in
`localStorage`.

**Impact:** silent data loss on large drawings in the web build while the UI still looks healthy.

**Repro:** import/fill a drawing until its JSON is > ~5 MB, make another edit, then close and
reopen the tab. The edit is gone and no error was shown.

**Suggested fix:** surface `QuotaExceededError` (status-bar warning + one-time dialog), keep a
small "last good autosave" timestamp, and either (a) stop growing the autosaved payload by
omitting undo-only data, or (b) move recovery to IndexedDB (large quota, async). Add a
`beforeunload` guard when `modified` is true and the last autosave failed or is older than the
last edit.

### B2. `DXFOUT` clears the modified flag, bypassing the unsaved-changes prompt

**Evidence:** `webcad/js/app.js:3153`

```js
function exportDXF() { IO.download(`${fileName}.dxf`, IO.toDXF2000(doc), 'application/dxf'); setModified(false); log(`Exported ${fileName}.dxf (DXF 2000).`); }
```

`setModified(false)` is correct after `writeAs` actually saves the drawing
(`webcad/js/app.js:3112`), but `DXFOUT` only downloads a **copy**. `closeTab` decides whether to
prompt from `t.modified` (`webcad/js/app.js:2841`), and the desktop dirty-tab backup also uses it
(`webcad/js/app.js:4564`, `webcad/js/desktop.js:111`). After a DXF export, closing the tab
discards unsaved edits without asking.

The R12 exporter (`exportDXF12`, line 3154) correctly does **not** reset the flag, so behaviour
is also inconsistent between the two DXF commands.

**Impact:** silent loss of unsaved work after "exporting a copy"; the window title and tab lose
their `*` marker even though the drawing is still modified.

**Repro:** open a drawing, draw a line (title shows `*`), run `DXFOUT`, close the tab — no save
prompt appears.

**Suggested fix:** remove `setModified(false)` from `exportDXF`. Only real saves
(`writeAs`/`markSaved`) should clear it. Add a regression assertion to
`tests/close-prompt.test.js` that no export path calls `setModified(false)`.

### B3. CI is red: help-index drift, and the generator cannot see `Object.assign` registrations

**Evidence:**

- Failing step: `.github/workflows/check.yml:136` ("Help index matches the command registry"),
  which runs `node webcad/js/assistant/gen-help-index.js` and `git diff --exit-code`.
- Generator: `webcad/js/assistant/gen-help-index.js:46-58` only parses direct
  `Commands.defs.NAME = [fn, 'desc']` assignments.
- The array commands are registered with `Object.assign(Commands.defs, { … })` in
  `webcad/js/arrays.js:468-473` (`ARRAY`, `ARRAYPATH`, `ARRAYPOLAR`), which the generator never
  visits. `DIMDATUM` (`webcad/js/commands.js:2105`) is also missing from the committed index.

Running the generator on the audited commit produces a diff and exits 1:

```
$ node webcad/js/assistant/gen-help-index.js
help-index: 78 commands -> help-index.json, help-index.js
$ node -e '…compare names…'
committed: 80 regenerated: 78
lost: [ 'ARRAY', 'ARRAYPATH', 'ARRAYPOLAR' ]
added: [ 'DIMDATUM' ]
$ git diff --exit-code webcad/js/assistant/help-index.{json,js}; echo $?
1
```

GitHub Actions run `48103129490` (commit `d0f052b`) failed on exactly this step; every other
check step passed. This also means the Assistant's local docs index is missing the three array
commands, so documentation answers for them regress.

**Impact:** `main` is permanently red (`Cadora checks` fails on every push until fixed); assistant
documentation silently loses `ARRAY`/`ARRAYPATH`/`ARRAYPOLAR`.

**Suggested fix:** teach `extractDirectRegistrations` to parse
`Object.assign(Commands.defs, { … })` and `Object.assign(D, { … })` blocks (or register the
array commands with direct assignments), then regenerate both `help-index.json` and
`help-index.js`. Add a unit test that asserts `build()` contains the same names as a runtime
registry load, so this cannot drift again.

## P2 — significant defects

### B4. Undo history is unbounded by bytes (200 full-document snapshots)

**Evidence:** `webcad/js/app.js:282-288` and `149`

```js
let undoStack = [], redoStack = [];          // line 149
…
function pushUndo(snap) {
  docTick++;
  undoStack.push(snap);
  if (undoStack.length > 200) undoStack.shift();   // line 286
  …
}
```

Each entry is a complete `JSON.stringify(doc)` string (line 296). A 10 MB drawing therefore keeps
up to ~2 GB of undo strings (plus the redo stack and the autosave copy), which will crash or
freeze the tab long before 200 edits are reached. Per-tab undo stacks make this worse when several
large drawings are open.

**Impact:** out-of-memory / "Aw, Snap" on large drawings; lag grows as history grows.

**Suggested fix:** cap by total bytes (e.g. 64–128 MB per tab) in addition to count, or store
command deltas / structural sharing instead of whole-document strings. Drop the oldest entries
until the byte budget is met.

### B5. Every edit serializes the whole document 3× and writes synchronously

**Evidence:** `webcad/js/app.js:294-303` and `290-292`

```js
function recordChange(fn) {
  const snap = serialize();               // (1) full stringify
  fn();
  if (window.Cons && !Cons.afterEdit(doc, snap)) { restore(snap); return; }
  if (serialize() !== snap) {             // (2) full stringify
    pushUndo(snap); autosave();           // autosave → serialize() (3) + localStorage write
    …
  }
  refreshAll();
}
```

`autosave()` then does a synchronous main-thread `localStorage.setItem`. With drawing
constraints present, `Cons.afterEdit` (`webcad/js/constraints.js:331-340`) additionally
`JSON.parse`s the snapshot and stringifies every constrained entity. On a large drawing, each
mouse-up can therefore produce multiple megabyte-scale serializations plus a synchronous storage
write.

**Impact:** UI stalls and battery/CPU drain on large drawings; interacts with B4 to exhaust
memory faster.

**Suggested fix:** serialize once and reuse the string for comparison, undo and autosave; throttle
autosave (e.g. 500 ms debounce) and skip it entirely for very large documents; move persistence to
an async IndexedDB write.

### B6. Broken alias: `DDIM` → `DIMSTYLE` (not a command definition)

**Evidence:**

- Alias: `webcad/js/acadplus.js:990` — `DDIM: 'DIMSTYLE'`.
- Dispatch: `webcad/js/app.js:504-506` maps the alias, then looks only in `Commands.defs`.
- `DIMSTYLE` exists only in the `IMMEDIATE` table (`webcad/js/app.js:482`), not in
  `Commands.defs`. Runtime registry load confirms: `defs` count 313, `DIMSTYLE` absent,
  `aliases.DDIM === 'DIMSTYLE'`.
- This is the **only** alias in the whole registry whose target is not a definition; the other
  181 resolve.

**Impact:** typing the standard AutoCAD alias `DDIM` prints
`Unknown command "DDIM"`; the ribbon button works because `runUiCmd` checks `IMMEDIATE` first.
Autocomplete (`isKnownCommand`, line 597) also treats `DDIM` as known, so the failure is
confusing.

**Repro:** type `DDIM` + Enter → "Unknown command".

**Suggested fix:** resolve aliases against `IMMEDIATE` as well as `Commands.defs` (best; fixes the
class of bug), or add `DIMSTYLE` to `Commands.defs`, or change the alias target to a real
definition. Add a test asserting every alias target resolves.

### B7. Web build stores AI API keys in plaintext `localStorage`

**Evidence:** `webcad/js/ai_providers.js:343` (save) and `:95` (read)

```js
} else if (key) localStorage.setItem('webcad.ai.key.' + prov, key);
```

The desktop build correctly delegates to the OS keyring (`ai_set_key` / `ai_key_status`,
`webcad-desktop/src-tauri/src/ai.rs`). The browser build stores the raw key under a predictable
name, readable by any script running on the same origin. This is a known trade-off for a
no-backend app, but it is currently undocumented and there is no "keep key for this session only"
option.

**Impact:** a key is exposed to any future XSS or malicious browser extension; users may assume
the key is protected because the settings UI looks like a credential store.

**Suggested fix:** document the limitation in the AI settings dialog; default to
`sessionStorage` (cleared on tab close) and offer "remember on this device" as an explicit opt-in;
consider encrypting with a WebCrypto key stored in IndexedDB (still same-origin, but avoids
plaintext at rest).

## P3 — edge cases and robustness

### B8. `Math.max(...array)` on unbounded arrays can throw `RangeError`

**Evidence (selected):**

- `webcad/js/dxfproxy.js:66` — `Math.max(...verts.map((v) => v.offs.length))`
- `webcad/js/dxfproxy.js:74` — `Math.min(...v.offs)`, `Math.max(...v.offs)`
- `webcad/js/fastlib.js:538-539` — `Math.max(...made.map(…))`
- `webcad/js/acadplus.js:230` — `Math.min(...boxes.map(…))`, `Math.max(...boxes.map(…))`
- `webcad/js/solids.js:884` — `Math.max(...sets.map(…))`
- `webcad/js/lisp.js:162` — `Math.min(...a.map(num))`, `Math.max(...a.map(num))`
- `webcad/js/t2d-dsl.js:982` — `Math.max(...ds)`

Spreading a very large array into a call throws `RangeError: Maximum call stack size exceeded`
(engine-dependent, roughly 10⁵–10⁶ elements). The codebase already knows this pattern: the JSON
loader uses an explicit loop with the comment "spreading 100 000+ ids into Math.max overflows the
call stack" (`webcad/js/app.js:3788-3790`). The sites above still spread arrays whose length
follows entity/vertex counts (imported mleaders, large selections, LISP lists, T2D profiles).

**Impact:** an unusually large DXF/selection/LISP input can abort an import or command instead of
handling the data.

**Suggested fix:** replace with a loop or `reduce` helper (`maxOf(arr)` / `minOf(arr)`) in the
listed sites; reuse it wherever arrays are unbounded.

### B9. Closing a background tab clears the active tab's selection

**Evidence:** `webcad/js/app.js:2853-2859`

```js
tabs.splice(i, 1);
…
let n = activeTab;
if (i < activeTab) n = activeTab - 1; else if (i === activeTab) n = Math.min(i, tabs.length - 1);
showTab(n);
```

When `i > activeTab`, `n` stays `activeTab`, so `showTab` re-loads the current drawing and calls
`selection.clear()` (`webcad/js/app.js:2820`). Closing an unrelated background tab therefore drops
the user's current selection.

**Impact:** minor UX surprise / lost selection.

**Suggested fix:** when the active tab index does not change, only re-render the tab strip
(`renderFileTabs()`) instead of calling `showTab`, or save/restore `selection` in `showTab`.

### B10. `loadDWG` promise has no rejection handler

**Evidence:** `webcad/js/app.js:3841-3843`

```js
function loadDWG(file) {
  file.arrayBuffer().then((b) => openDWGBytes(file.name, new Uint8Array(b)));
}
```

`openDWGBytes` has its own `try/catch`, but a rejected `arrayBuffer()` (e.g. file revoked or
unreadable) becomes an unhandled rejection with no user feedback.

**Suggested fix:** `file.arrayBuffer().then(…).catch((e) => log('Could not read …', 'err'))`.

### B11. `XATTACH` JSON path can throw outside its `try`

**Evidence:** `webcad/js/app.js:4085-4097`

```js
try {
  if (isDxf) src = IO.fromDXF(text, { dimBlocks: true });
  else { const j = JSON.parse(text); src = { entities: j.entities || [], blocks: j.blocks || {}, layers: j.layers || [] }; }
} catch (err) { log('Could not read the file: ' + err.message, 'err'); return; }
…
blocks[name] = { base: P(0, 0), ents: src.entities.map(…), … };
for (const l of src.layers || []) …
```

Parsing is guarded, but shape is not: a JSON file with `"entities": {}` (truthy, not an array) or
`"blocks": {"B": {}}` reaches `.map` outside the `try` and throws an uncaught error mid-attach.

**Suggested fix:** validate `Array.isArray(entities)`, `Array.isArray(layers)` and
`Array.isArray(def.ents)` before use, as `loadText` already does (`app.js:3787`).

### B12. No global error handler

**Evidence:** grep for `window.onerror` / `unhandledrejection` under `webcad/js` returns nothing.

Command execution itself is guarded (`step` logs generator errors), but render, import, export
and async paths that throw outside a command have no fallback: the console gets a stack trace and
the UI may silently stop updating.

**Suggested fix:** install `window.addEventListener('error', …)` and
`'unhandledrejection'` handlers that append a concise error to the command history (and a
one-time "report" hint), while still logging the full stack to the console.

### B13. Loaded layouts are not validated

**Evidence:** `webcad/js/app.js:202-212`

```js
if (!Array.isArray(d.layouts) || !d.layouts.length) d.layouts = [newLayout('Layout1'), newLayout('Layout2')];
```

Each layout object is used as-is. A file with
`{"layers":[{"name":"0"}],"entities":[],"layouts":[{"name":"L","init":true}]}` passes the import
guard (`app.js:3787` only checks `entities` and `layers`). Clicking that layout calls
`setSpace` → `initLayout`, which returns early because `L.init` is true, then
`vportAt`/`ents()` dereference `L.ents` (`app.js:761-770`, `169`) and throw.

**Impact:** a malformed or hand-edited `.wcad.json` can leave the app in a broken state after
open; the open error is caught but the bad document is already installed in a tab.

**Suggested fix:** normalize each layout:
`d.layouts = d.layouts.map((L) => ({ ...newLayout(L.name || 'Layout'), ...L, ents: Array.isArray(L.ents) ? L.ents : [] }))`,
and validate entity/layer elements (objects with `name`/`type`) in `normalizeDoc`.

## Verified clean

The following were checked and produced no defects, so they are not listed above:

- **Geometry/entity math fuzzing:** 28,905 total cases (entities + primitives), including
  degenerate inputs — no throws, no `NaN`/`Infinity` escapes.
- **DXF/DWG round-trip:** the existing fidelity suite covers every representable entity, styles,
  layouts, unicode text, long text and foreign raw records; all pass.
- **Command registry:** 313 definitions / 182 aliases, no alias/definition name collisions; B6 is
  the only dangling alias.
- **DOM wiring:** all referenced `#id`s resolve (runtime-built panels excluded); no duplicate ids.
- **Syntax:** all JS files pass `node --check`; no `TODO`/`FIXME` markers.
- **XSS review of AI/assistant output:** model replies are escaped before `innerHTML`
  (`fmtText`, `esc`), and user-controlled layer/style/block names are escaped in the managers.
  No stored-XSS path was confirmed from drawing data.
- **Desktop bridge:** `open_drawing` path trust checks, extension allow-list, save-path trust and
  backup/recovery are covered by `tests/desktop-guards.test.js` and the Rust code review.

## Build and release status (context)

- `webcad-v1.2.27` tag is pushed; the source is identical to v1.2.26 apart from version/docs.
- **`Cadora checks`** run `48103129490` failed on the help-index step (B3). All other steps,
  including `cargo check`, JS syntax and all 18 Node suites, passed.
- **Release** run `48103156470`: Linux and Windows builds succeeded; the macOS job sat queued and
  was cancelled after ~15 minutes with no steps run, so the release job (which needs all builds)
  was skipped and **no GitHub release was published for v1.2.27**. A rerun of the failed jobs was
  queued; it is not a code failure. If macOS runner availability is the cause, add
  `timeout-minutes` and decide whether the release should publish Linux/Windows artifacts even
  when the macOS job cannot start.

## Recommended fix order

1. **B2** (remove `setModified(false)` from `DXFOUT`) — one line, stops silent data loss.
2. **B3** (generator + regenerate help index) — restores a green `main` and unblocks releases.
3. **B1** (surface autosave failure + unload guard) — largest remaining data-loss risk.
4. **B4/B5** (undo byte budget, single serialization, throttled persistence) — stability on
   large drawings.
5. **B6** (alias resolution) — one-line dispatch fix plus a registry test.
6. **B7** (key storage) — document and add a session-only option.
7. **B8–B13** — robustness clean-ups, each small and independently testable.
