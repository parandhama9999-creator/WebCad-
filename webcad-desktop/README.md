# Cadora Desktop (Rust + Tauri)

**This is the main Cadora product:** a commercial, AutoCAD-style 2D/3D CAD and fastener-tooling desktop application for Windows, macOS and Linux.

## Cadora Desktop Overview

| | Cadora Desktop | AutoCAD |
|---|---|---|
| Licensing | **Commercial licence (per-seat / site)** | Subscription |
| Installer size | **Small footprint** | Several GB |
| Linux | **Native app** | Not supported |
| Startup | **Fast native startup** | Slower |
| Offline operation | **Fully offline desktop app** | Cloud/login checks |
| Crash protection | Backs up every unsaved drawing each minute and offers recovery after a crash | Autosave and backup files (.sv$, .bak) |
| 2D drafting tools | Most everyday tools (see `../webcad/README.md`) | Complete |
| DWG | Built-in DWG ↔ DXF converter (DWG R2000–2018+, MIT); optional external converter fallback | Native |
| 3D | **3D solids, surfaces & mesh:** primitives, extrude, revolve, sweep, loft, helix, Rust BSP booleans, slice, shell, fillet/chamfer edges, NURBS/mesh, views, visual styles, Orientation Cube, orbit, `VIEWBASE`/`FLATSHOT`, mass properties, STEP/IGES/STL/OBJ | Full ACIS solids, rendering, assemblies |
| Automation & Guide | **AutoLISP (`APPLOAD`/`VLISP`), JS `cad.*` scripts, `.scr`, Dynamic params (`BPARAMETER2`), AI/T2D, Packaged User Guide (`USERGUIDE`)** | Full ObjectARX / .NET / cloud |

Cadora is a fast commercial alternative for 2D/3D CAD drafting and fastener engineering. Verify critical production and aerospace geometries against governing specifications.

Cadora Desktop runs the full Cadora interface from [`../webcad`](../webcad) in a native window.
A small Rust backend adds the things a browser can't do:

| Feature | How |
|---|---|
| **Packaged User Guide** | Offline interactive User Guide (`Help -> User Guide...` / `USERGUIDE`) + bundled `docs/USER-GUIDE.md` & `docs/user-guide.html` inside every installer |
| **Native Open / Save dialogs** | `Ctrl+O`, `Ctrl+S` and Save As save directly to disk, with no browser downloads |
| **Open DWG** | Built-in `acad-ts` (MIT) converts DWG directly in-app (with optional external converter fallback if configured) |
| **Save DWG** (`SAVEDWG`, Output tab → *Save DWG*) | Cadora converts AutoCAD 2000 DXF directly to DWG bytes in-app (`AC1015`–`AC1032`, AutoCAD 2000–2018+) |
| **Save back to the same format** | After opening a `.dwg` or `.dxf`, `Ctrl+S` saves to that file in its own format |
| **Recent documents** | Shown in the application menu |
| **File associations** | Double-click `.dxf` / `.dwg` files to open them in Cadora (set up by the installers) |
| **Drag & drop** | Drop a `.dwg`, `.dxf` or `.json` onto the window |
| **PDF / PNG / SVG export** | Saved through native Save dialogs |
| **Several drawings open at once** | File tabs. Each has its own undo history, view and layouts. Ctrl+N new, Ctrl+Tab switch, Ctrl+W or middle-click close. Opening a file adds a tab (an empty Drawing tab is reused) |
| **Crash recovery** | Every unsaved drawing is backed up to disk each minute. After a crash or power cut, Cadora offers to recover them on the next start |
| **Unsaved-changes warning** | Closing the window or a tab with unsaved work asks first (native dialogs) |
| **Large drawings** | Objects are drawn in batches by colour/linetype/lineweight and their geometry is cached between frames (about 30% faster redraws measured with 100,000–300,000 objects) |

## 3D modeling (ribbon tab "3D Modeling")

The plan view (Top + *2D Wireframe*) is the normal 2D drafting canvas. Pick any other view or visual style and Cadora switches to its 3D viewport. The commands are the same either way.

| Area | Commands / features |
|---|---|
| **Primitives** | `BOX` (Center/Cube/Length), `WEDGE`, `CYLINDER`, `CONE` (top radius), `SPHERE`, `TORUS`, `PYRAMID` (sides, inscribed, top radius) |
| **From 2D profiles** | `EXTRUDE` (height, Direction, Path, Taper angle), `REVOLVE` (axis by points, Object, X, Y; any angle), `SWEEP` (along line, arc, polyline, spline or helix), `HELIX` (turns, pitch, twist; springs and threads). Profiles are removed afterwards, as in AutoCAD (`DELOBJ`) |
| **Solid editing** | `UNION`, `SUBTRACT`, `INTERSECT`, `SLICE` (XY/YZ/ZX/3 points, keep one or both sides). On the desktop the booleans run in **Rust** on a worker thread |
| **3D modify** | `3DMOVE` (x,y,z), `3DROTATE` (X/Y/Z axis), `MIRROR3D` (XY/YZ/ZX). `MOVE`, `COPY`, `ROTATE`, `SCALE`, `MIRROR`, `ARRAY`, `ERASE`, grips, layers, colours and undo all work on solids |
| **Views** | Top, Bottom, Left, Right, Front, Back, SW/SE/NE/NW Isometric (`-VIEW`, ribbon, viewport label menu, **Orientation Cube**: click faces, edges or corners, drag to orbit), `PLAN`, `PERSPECTIVE`, `3DORBIT` |
| **Navigation** | Wheel zooms at the cursor, middle button pans, **Shift + middle button orbits** (as in AutoCAD), double-click the middle button for zoom extents |
| **Visual styles** | 2D Wireframe, Wireframe, Hidden, Shaded, Shaded with edges, Conceptual, Realistic, Shades of Gray, X-ray (`VSCURRENT`, ribbon, label menu) |
| **Picking in 3D** | Click and window/crossing selection, roll-over highlight, object snaps to solid corners, edge midpoints and centres, points on faces. Typed `x,y,z` and `@dx,dy,dz` coordinates work everywhere |
| **Output** | `FLATSHOT` (2D drawing of the current view as a block, visible and hidden lines on their own layers), `MASSPROP` (volume, mass with `DENSITY`, area, bounding box, centroid, moments and products of inertia, radii of gyration), `STLOUT` (binary STL for 3D printing). DXF export writes solids as 3DFACEs |
| **Library in 3D** | Tick **3D solid** in the Fastener & Tool library: every part (bolts, screws, nuts, washers, rivets, Hi-Lok type pins, lockbolts, blind rivets, wheel bolts, U-bolts, pins, circlips, coil inserts, dies, punches, upset stages…) is placed as a solid in the same position as its 2D drawing. Scripts: `cad.part3d('hexBolt', {size: 'M12', L: 50}, x, y)`, plus `cad.box`, `cad.cylinder`, `cad.sphere`, `cad.extrude`, `cad.revolve`, `cad.boolean`, `cad.view` |

**How the 3D compares with AutoCAD.** Cadora solids are accurate triangle meshes (64 facets per circle by default), not ACIS solids. Volumes, booleans and mass properties are exact for flat-faced shapes and within faceting error for curved ones. Missing: edge fillets and chamfers on solids (`FILLETEDGE`), shell/press-pull face editing, surfaces, `LOFT`, solid history, rendering with materials and lights, and DWG/STEP export of true solids. Threads on library parts are cosmetic, as in most CAD libraries.

## Fastener & Tool Library (ribbon tab "Fasteners & Tools", `FASTLIB`)

Fill in a short form, see the part under the cursor and click to place it. Every part comes with layers (OUTLINE, THREAD, HIDDEN, CENTER with proper linetypes, HATCH, DIMS, TEXT), dimensions and centre lines (both optional), and can be placed as loose objects or as one block.

Ribbon buttons open the library at a category: **Bolts & Screws, Nuts, Washers, Rivets, Pins & Rings, Inserts & Studs, Aerospace, Automotive**. Use *Find* to search by name or standard number (e.g. `MS20470`, `DIN 985`, `wheel`, `circlip`, `torx`).

| Group | Parts |
|---|---|
| **Bolts & screws** | **Screw / bolt builder:** any combination of 17 heads (hex, hex flange, 12-point flange, E-Torx flange, socket cap, low cap, button, pan, cheese, countersunk 90° and 100°, raised countersunk, truss, dome, square, T-head, headless), 8 drives (hex socket, Torx, Phillips, Pozidriv, slotted, Robertson…), fully or partly threaded, reduced or plain shank, 7 points (chamfer, flat, dog, cone, rounded, tapping, pilot), cotter-pin hole and lock-wire hole. Also ISO 4014/4017 hex bolts, ISO 4762 cap screws, ISO 10642 countersunk, ISO 7380 button, set screws (ISO 4026–4029), machine screws (ISO 7045/1207/7046) and self-tapping screws |
| **Nuts** | ISO 4032 hex, and a builder for jam, flange, nylon-insert lock (ISO 10511 / DIN 985), all-metal prevailing torque (aircraft), castle (DIN 935), acorn (DIN 1587), square, weld (DIN 929), 60° wheel nut, 2-lug anchor (plate) nut, blind rivet nut |
| **Washers** | ISO 7089 plain, and a builder for spring lock (DIN 127), wave, external / internal tooth (DIN 6798), countersunk, disc spring (DIN 2093), wedge-locking pair, tab washer |
| **Rivets** | Blind rivet ISO 15977; solid rivets with MS head forms (MS20470 universal, MS20426 100° countersunk, MS20455 brazier, MS20442 flat, MS20435 round), dash-number sizes, material codes, part numbers such as `MS20426DD5-8`, optional bucked view in a joint with the shop head |
| **Aerospace** | Hi-Lok-type threaded pin + frangible collar, lockbolt (pin + swaged collar, before or after installation), structural blind rivet (sleeve, stem, locking collar; before or after), AN3–AN10 bolts with AN length dashes and drilling suffixes (A, H), NAS-style 12-point flange bolts, anchor nuts, all-metal lock nuts, helical-coil and key-locking inserts |
| **Automotive** | Hex / 12-point / E-Torx flange bolts (ISO 4162, ISO 15071), wheel bolts (60° cone or spherical seat), knurled wheel studs, banjo bolts, U-bolts, weld nuts, wheel nuts, lock nuts |
| **Pins & rings** | Dowel pins (ISO 8734/2338), slotted spring pins (ISO 8752), clevis pins (ISO 2341), cotter pins (ISO 1234), retaining rings DIN 471 (shaft) and DIN 472 (bore) |
| **Inserts & studs** | Helical coil insert (installed, in section), key-locking insert, double-end studs (bm = 1d / 1.25d / 2d), threaded rod |
| **Tooling** (half section, hatched) | Heading die insert (`HEADDIE`), heading punch with head cavity and collar (`HEADPUNCH`), forward extrusion die with area-reduction check (`EXTDIE`), knock-out / ejector pin (`KOPIN`) |
| **Cold forming** | Upset stage planner (`UPSETPLAN`): head volume → upset length, blank length, upset ratio and number of blows (≤ 2.3 d one blow, ≤ 4.5 d two, ≤ 6.5 d three), drawn stage by stage with a calculation note. Rule-of-thumb planning; check it against your process data. |

Threads: metric coarse and fine (M1.6–M36) and UNC/UNF (#4 to 1"), exact pitch values. Inch parts are drawn in mm.
Where a type has no size table, "auto" sizes follow common proportions for that type. Type in your standard's values (head Ø, height, across flats…) to override them.
Aerospace pins, lockbolts and structural blind rivets are generic, representative shapes. Use the manufacturer's data for production drawings.

- **Batch:** enter sizes (`M6, M8, M10` or `all`) and lengths (`20, 30, 40`) to place a whole range in a labelled grid.
- **Place on sheet:** puts the part on an ISO A4–A1 sheet at a suitable scale, with the title block filled in (title, drawing number, material, drawn by, date, scale).
- **Edit tables:** change or add sizes (inch sizes, company standards, NAS/MS values) in the form. They are saved on this computer. The built-in values are typical values from the listed standards, so check them against your own copy of the standard before production use.
- **Scripts:** `cad.part('hexBolt', {size: 'M10', L: 40}, x, y, rotation, {block: true, dims: false})` in the Automation editor; the form's *Script line* button writes this for you.

## AI, Smart Blocks, Markup Import and Automation (ribbon tab "AI & Automation")

| Feature | What it does |
|---|---|
| **Text to Drawing** (`TEXT2DWG`, `T2D`) | Describe a drawing in plain words ("flange Ø150, bore Ø60, six Ø11 holes on a Ø120 pitch circle, with dimensions" or "2-bedroom apartment plan 10 × 8 m"). The AI returns the drawing as data; Cadora checks every object, shows it under the cursor and you click to place it (*Scale*, *Rotate*, *Origin* options). Type a change ("make the holes Ø14") to refine it; *Regenerate* asks again. Layers, colours, dimensions, text and hatches are included. |
| **AI Assistant** (`AI`) | Chat with the AI: ask it to draw, modify ("put all circles on a new layer HOLES") or explain how to do something. It reads the drawing (layers, objects, selection) and proposes command-line input; **nothing changes until you click Run**. |
| **Markup Import + Markup Assist** (`MARKUPIMPORT`) | Place a scanned or photographed marked-up print (PNG/JPG) over the drawing on layer MARKUP. Claude reads the hand-written notes, clouds, dimension changes and deletions and adds them as revision clouds and notes in the right places. For a PDF, export the page as an image first. |
| **Revision clouds** (`REVCLOUD`) | Rectangular, or around a closed object; set the arc length with the *Arc* option |
| **Smart Blocks: Search & Convert** (`BCONVERT`) | Select some geometry; Cadora finds every other copy, **including rotated copies**, and turns them all into references of one block. Select a block reference instead to convert loose geometry that matches it. |
| **Smart Blocks: Replace** (`BREPLACE`) | Suggests the most similar blocks (name, size, contents) and replaces the selected references, or all of them, keeping position, rotation, scale and matching attributes |
| **Smart Blocks: Placement** (`INSERT`) | While inserting, blocks snap and rotate to align with nearby lines (walls), and learn from how you placed the same block before. Use *Free* to switch it off. |
| **Count** (`COUNT`) | Counts the references of each block and selects them |
| **Automation editor** (`AUTOMATION`) | **Command scripts** (one input per line, like AutoCAD .scr files) and **JavaScript** with a `cad` API (`cad.line`, `cad.circle`, `cad.rect`, `cad.text`, `cad.dim`, `cad.insert`, `cad.layer`, `cad.entities`, `cad.move`, `cad.copy`, `cad.rotate`, `cad.cmd`…). A JavaScript run is one Undo step. |
| **Action recorder** (`ACTRECORD` / `ACTSTOP`) | Records everything you type, click and pick as a script you can save and replay |
| **Run files** (`SCRIPT`, `JSRUN`) | Run a saved `.scr` or `.js` file. `LAYERNEW` and `CLAYER` create and switch layers from scripts. |

### AI models: use any provider (`AISETUP` or ⚙ in the AI panels)

| Provider | Default model | Notes |
|---|---|---|
| Anthropic Claude | `claude-opus-5-5` | Uses native tool calls in the Assistant |
| OpenAI | `gpt-5` | |
| Google Gemini | `gemini-2.5-pro` | |
| OpenRouter | `openai/gpt-5` | One key for models from many companies |
| Mistral, Groq, DeepSeek, xAI Grok | `mistral-large-latest`, `llama-3.3-70b-versatile`, `deepseek-chat`, `grok-4` | |
| **Ollama / LM Studio (local, free)** | e.g. `qwen2.5-coder:14b` | Runs on your own computer, no key, nothing leaves the machine |
| Custom | — | Any OpenAI-compatible `/chat/completions` server (your company's gateway, vLLM, LocalAI…) |

You can type any model name the provider offers. Each provider's API key is stored in Cadora's settings file in your user folder (or read from `OPENAI_API_KEY`, `GEMINI_API_KEY`, `ANTHROPIC_API_KEY` etc.); the page itself never sees the keys. Requests only go to the providers above, to localhost, or to a Custom server you saved. Usage is billed by the provider to your account. Markup Assist needs a model that reads images (Claude, GPT-5, Gemini, `llama3.2-vision` in Ollama…). Larger models draw more accurately; small local models work for simple parts.

## DWG support

Cadora reads and writes DWG out of the box through its built-in `acad-ts` (MIT) engine. No
extra software is required.

Optional external converters can be installed by the user:

- **ODA File Converter**: download it from opendesign.com (free, registration required). Cadora looks in
  `C:\Program Files\ODA\…`, `/Applications/ODAFileConverter.app`, `/usr/bin` and your `PATH`.
- **LibreDWG**: `dwg2dxf` and `dxf2dwg` on your `PATH` (GPL; DWG writing in LibreDWG is still marked experimental).

If a converter is somewhere else, run **`DWGSETUP`** and pick the `ODAFileConverter` or
`dwg2dxf` program. The command line reports which converter is active when the app starts.

Neither converter is bundled or distributed with Cadora. Each runs as a separate program, so
Cadora's own proprietary licence is unaffected by GPL or ODA terms.

## Building

Requirements: Rust (stable), Node.js 18+, and on Linux the WebKitGTK development packages:

```bash
# Ubuntu / Debian
sudo apt install libwebkit2gtk-4.1-dev libgtk-3-dev librsvg2-dev

cd webcad-desktop
npm install                # Tauri CLI
npm run dev                # run in development mode
npm run build              # build installers into src-tauri/target/release/bundle/
```

To run the Rust tests, which check the DWG conversion steps against stand-in converters:

```bash
cd src-tauri && cargo test
```

### Installers from GitHub

The workflow [`.github/workflows/webcad-desktop.yml`](../.github/workflows/webcad-desktop.yml) builds:

- **Windows**: `.exe` installer (setup)
- **macOS**: `.dmg`
- **Linux**: `.deb`, `.rpm` and `.AppImage`

Run it from the repository's **Actions** tab (*Run workflow*) and download the installers from the run's artifacts.
The installers aren't code-signed. Windows SmartScreen and macOS Gatekeeper will warn the first time you run them;
on macOS, right-click the app → *Open*.

## Code layout

```
webcad-desktop/
├── package.json              Tauri CLI
├── app-icon.png              source icon (npm run icons regenerates src-tauri/icons)
└── src-tauri/
    ├── tauri.conf.json       window, bundle and file associations; frontend = ../dist-web (copy of ../../webcad without tests, made by build.rs)
    ├── capabilities/         permissions for the window
    └── src/
        ├── main.rs
        ├── lib.rs            commands: open_drawing, save_text, save_dwg, save_binary,
        │                     converter_status, choose_converter, recent_files, startup_file,
        │                     ai_call, ai_set_key, ai_allow_host, backups / recovery
        ├── ai.rs             AI providers: address allow-list, keys and headers (+ tests)
        ├── csg.rs            3D solid booleans (BSP CSG, iterative) used by mesh_boolean (+ tests)
        └── dwg.rs            converter detection and DWG ⇄ DXF conversion (+ tests)
```

The frontend side is [`../webcad/js/desktop.js`](../webcad/js/desktop.js). It switches itself on only when it runs inside Tauri,
so the same `webcad/` folder still works as a plain web page.
