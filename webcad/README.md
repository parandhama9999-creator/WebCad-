# Cadora: the application (`webcad/`)

The user interface, the geometry, the 3D modeller and the forming calculation of Cadora, written in plain HTML, CSS and
JavaScript. The desktop app in [`../webcad-desktop`](../webcad-desktop/README.md) shows this folder in its own window;
it also runs in a browser. There is no build step.

- **To try it in a browser:** open `index.html` in Chrome, Edge, Firefox or Safari. Licence keys can only be checked over
  HTTPS or in the desktop app.
- **Complete guide for users:** [`user-guide.html`](user-guide.html), in the program under **Help → User Guide…** or
  `USERGUIDE`. The same as text: [`../docs/USER-GUIDE.md`](../docs/USER-GUIDE.md).
- **What changed in each version:** [`../CHANGELOG.md`](../CHANGELOG.md).

## The window

- **Start:** *Normal*, or *4 Views* with Top, 3D, Front and Right together.
- **Ribbon tabs:** Home, Solid, Surface, Mesh, Visualize, Insert, Annotate, Parametric, View, Manage, Output, Collaborate,
  Layout, Fasteners & Tools, Disciplines, AI & Automation, Reverse Engineering.
- **Command line** with suggestions while typing; F2 shows the history. Options are clickable words.
- **Palettes:** Properties (`Ctrl+1`), Layer Properties Manager (`LA`), Drafting Settings (`DS`), feature tree.
- **Status bar:** grid, snap, ortho, polar, object snap, tracking, dynamic input, lineweight, automatic dimensions (`AD`).

## What it does

| Area | Contents |
|---|---|
| **2D drawing and editing** | Lines, polylines, arcs, circles, splines, hatches, blocks with attributes, arrays, trim, extend, fillet, chamfer, offset, grips, geometric and dimensional constraints |
| **Annotation** | Dimensions that follow the object and change it, text with formats and symbols, leaders, tables, tolerances and datums, threads (`THREAD`) |
| **Sheets** | Layouts, viewports with scale, title blocks, page setup, vector PDF, several sheets in one PDF |
| **Units** | Millimetres, centimetres, metres, inches and feet with fractions; ISO and ANSI sheets |
| **3D** | Primitives, extrude, revolve, sweep, loft, press-pull, booleans, slice, shell, rounded and chamfered edges, raised and cut letters (`EMBOSS`, `ENGRAVE`), surfaces and meshes, mass properties |
| **From 3D to paper** | `3DTO2D` makes the dimensioned sheet with diameters and tolerances; `FLATSHOT` and the view commands |
| **From paper to 3D** | `PDFTO3D` for PDF drawings, `TRACEIMAGE` for scans and photos, `AIDRAWING` with an AI service of your own (optional); `DRAWCHECK` compares written and drawn sizes |
| **Files** | `.wcad.json`, DXF, DWG, PDF, STEP in and out, IGES, STL and OBJ out, SVG, PNG, attached pictures and drawings |
| **Fasteners and tools** | Library in 2D and 3D, gears, heading and extrusion tools |
| **Cold and warm forming** | `FASTENERSTAGE`, `AUTOSTAGE` and `PARTTOFORGE` plan the stations, draw parts and tools, press every blow by calculation and show load, stress and life of the tools. `FORMINGSTUDIO` for single operations and own tool shapes. See [`../docs/FORMING-STUDIO.md`](../docs/FORMING-STUDIO.md) |
| **Automation** | AutoLISP files, `.scr` scripts, JavaScript, action recorder, plug-ins ([`../docs/PLUGINS.md`](../docs/PLUGINS.md)) |

**The forming results are estimates.** What was compared with formulas and other solvers, and what was not, stands in
[`../docs/FEA-VALIDATION.md`](../docs/FEA-VALIDATION.md). Nothing there was compared with a press. Prove tools and loads by a trial.

## Browser or desktop

| | Browser | Desktop |
|---|---|---|
| Opening and saving | Downloads and file choice of the browser | Native dialogs, recent files, double-click on a file |
| Backup after a crash | In the storage of the browser | On disk, every minute |
| 3D booleans | JavaScript | Rust |
| DWG | Needs a converter of your own or the desktop app | Built in |

## Entering points

- `x,y`: an absolute coordinate, for example `100,50`
- `@dx,dy`: relative to the last point, for example `@200,0`
- `@dist<angle`: polar, relative to the last point, for example `@50<45`
- A plain number such as `25`: **direct distance entry**, which goes 25 units toward the cursor and works well with Ortho
- Command options appear in brackets, for example `[Close/Undo]`. Type the first letter to choose one.

## Keys and mouse

| Input | Action |
|---|---|
| Mouse wheel | Zoom about the cursor |
| Middle-button drag | Pan |
| Double-click middle button | Zoom extents |
| F1 / F2 | Command list / command history |
| F3 / F7 / F8 / F9 / F10 / F12 | Toggle OSNAP / GRID / ORTHO / SNAP / POLAR / Dynamic input |
| Ctrl+1 / Ctrl+9 / Ctrl+0 | Properties palette / command line / clean screen |
| Ctrl+N / O / S / P | New / Open / Save / Plot |
| Ctrl+C / X / V / A | Copy / Cut / Paste / Select all |
| Right-click | Context menu (during selection prompts it acts as Enter) |
| Click and drag left → right | Window selection (only objects fully inside) |
| Click and drag right → left | Crossing selection (anything touched) |
| Shift + click | Remove an object from the selection |

## Code layout

```
webcad/
├── index.html          window: ribbon, drawing area, palettes, command line
├── user-guide.html     guide for users
├── css/
├── js/
│   ├── geometry.js, entities.js    vectors, objects, snaps, grips
│   ├── commands.js, core.js        commands (generators that ask for input)
│   ├── app.js, ui.js               view, input, undo, ribbon
│   ├── io.js, dxf2000.js, dwg.js, step.js        files
│   ├── solids.js, kernel.js, view3d.js           3D
│   ├── fastlib.js, fastener-catalog.js           fasteners and tools
│   ├── auto-stage.js, part-to-forge.js, forge-tools.js, stage-sheet.js      stations, tools, sheets
│   ├── flow-solver.js, elastic-solver.js, forge-after.js, tool-life.js      forming calculation, stress, life
│   └── robust-check.js, plan-search.js           Check the limits, Find a plan that holds
├── tests/              node webcad/tests/run-all.js [name …]
└── vendor/             third-party code with its licences
```

To add a command, write a generator in `commands.js` and register it in `defs` (and in `aliases` if it needs one). To put
it on the ribbon, add an entry to `RIBBON` in `ui.js`. Every test is a file `tests/**/*.test.js` and is found by itself.

## Notes

- Cadora has its own name, icons and source code. It is an independent product; see `NOTICE` for trademarks and
  [`../THIRD_PARTY_LICENSES.md`](../THIRD_PARTY_LICENSES.md) for the parts of others.
- `DXFOUT` writes DXF of release 2000, `DXFOUTR12` the older R12 format.
