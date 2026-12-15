# Cadora

Cadora is a commercial, AutoCAD-style 2D/3D CAD program. It runs as a native desktop app built
with Rust and Tauri 2.

- **Desktop version:** `webcad-desktop/` — native windows, file dialogs, recent files, crash
  recovery and single-instance file opening.
- **Version:** 1.2.27
- **Licence:** Commercial End-User License Agreement (EULA). See `LICENSE`,
  `NOTICE` and `THIRD_PARTY_LICENSES.md`.

## Features

The ribbon and command line expose the same tools as the desktop version. Highlights from
`webcad/js/commands.js` and the UI:

### Drawing and editing

- **Draw:** line, polyline (with arc segments), rectangle, circle (centre/radius, centre/
  diameter, 2P, 3P), arc (3-point, centre/start/end), polygon, ellipse, spline, hatch.
- **Modify:** move, copy, stretch, rotate, scale (with reference and copy), mirror, offset,
  trim, extend, fillet, chamfer, break, break at point, join, lengthen, align, explode,
  erase, match properties, draw order, overkill.
- **Arrays and groups:** rectangular array, polar array, path array, group/ungroup,
  select similar.
- **Precision:** endpoint, midpoint, centre, quadrant, intersection, node, insertion,
  perpendicular, tangent and nearest object snaps; grid snap, Ortho, polar tracking,
  object snap tracking, typed coordinates and direct distance entry.
- **Selection:** pick, window, crossing, lasso, quick select, Ctrl+A and grip editing.

### Annotation, blocks and sheets

- Linear, aligned, angular, radius, diameter, ordinate, baseline, continue and arc-length
  dimensions; leaders; single-line and multiline text; tables.
- Dimension styles, text styles, annotative scaling, centre marks and centre lines.
- Blocks with attributes, nested blocks, block editing, smart block search/convert,
  replace, placement and counting.
- Paper-space layouts, viewports with scales and locking, title blocks, Sheet Set Manager,
  page setup and multi-sheet publishing.
- Plotting to vector PDF or a printer, with ISO/ANSI paper sizes, exact scales,
  monochrome and lineweight options. SVG and PNG export are also available.

### Files and interoperability

- Native `.wcad.json` drawings with autosave and crash recovery.
- **DXF** import and export (AutoCAD 2000 DXF; R12 export is also available). DXF works
  with no extra software.
- **DWG** open/save works **out of the box** via Cadora's built-in `acad-ts` (MIT)
  DWG ↔ DXF engine (DWG R2000–2018+). An externally installed converter
  (**ODA File Converter** or **LibreDWG**) can optionally be configured via `DWGSETUP`
  for legacy/encrypted DWGs, and is not distributed with Cadora.
- **PDF** import (via pdf.js) and vector PDF export.
- **STEP** import/export and STL output for 3D solids.
- Attach raster images and other drawings as references.

### 3D and automation

- Mesh-based 3D solids: primitives, extrude, revolve, sweep, loft, helix, booleans,
  slice, 3D move/rotate/mirror, visual styles, ViewCube, orbit and flatshot.
- Mass properties, density and STL output.
- Fastener and tool library with 2D and 3D parts (ISO/DIN families excluded by default pending provenance verification).
  To re-enable them, set `window.WEBCAD_BUILD_CONFIG = { excludeIsoDin: false }` before `js/fastlib.js` loads, or change `excludeIsoDin: true` to `false` in `webcad/js/fastlib.js`.
- AI Assistant, Text to Drawing and Markup Assist (bring your own API key or local
  Ollama/LM Studio server — see `AI-SETUP.md`).
- Automation editor with command scripts (`.scr`) and JavaScript using the `cad` API,
  plus an action recorder.

Type `HELP` (or press F1) in the app for the full command list and aliases.

## Run the desktop version

Requirements: Rust (stable), Node.js 18+ and the Tauri system dependencies. On
Ubuntu/Debian:

```bash
sudo apt install libwebkit2gtk-4.1-dev libgtk-3-dev librsvg2-dev
```

```bash
cd webcad-desktop
npm install        # installs the Tauri CLI
npm run dev        # development window
npm run build      # installers in src-tauri/target/release/bundle/
```

The desktop backend lives in `webcad-desktop/src-tauri/`. See
`webcad-desktop/README.md` for DWG converter setup, crash recovery and the 3D backend.

## Privacy

Cadora has no account, no analytics and no telemetry. It only connects to the internet when you use the AI assistant with a provider you choose. See [docs/PRIVACY-POLICY.md](docs/PRIVACY-POLICY.md).

## Licence

Cadora is proprietary commercial software, Copyright (C) 2024–2026 Parandama (trading as Parandama Systems). All Rights Reserved.
Use, copying and deployment require a valid commercial licence under `LICENSE` and any signed customer
agreement (see `docs/AGREEMENT.md`).

Cadora is proprietary commercial software and is **not** licensed under the GNU GPL or any
other copyleft licence. Third-party components remain under their own licences as documented
in `THIRD_PARTY_LICENSES.md` and `NOTICE`.

Fastener and standards dimension-table provenance and copyright-risk flags are documented in
`docs/FASTENER-DATA-SOURCES.md`.

Cadora is provided **WITHOUT ANY WARRANTY**; without even the implied warranty of MERCHANTABILITY or
FITNESS FOR A PARTICULAR PURPOSE. See `LICENSE` for the full text.

Third-party open-source components and their licences are documented in `THIRD_PARTY_LICENSES.md`.
The ODA File Converter is proprietary, is not bundled, and must be obtained separately from the
Open Design Alliance under its own terms (including commercial licensing where required). LibreDWG
(`dwg2dxf` / `dxf2dwg`) is also not distributed with Cadora and must be installed separately by the user.

### Trademarks

AutoCAD, DWG and Autodesk are trademarks or registered trademarks of Autodesk, Inc.
Hi-Lok, Heli-Coil, Keensert, Torx, Phillips and Pozidriv belong to their respective owners and are
used solely for technical identification. Cadora is an independent product, not affiliated with,
sponsored by or endorsed by Autodesk, Inc. or any fastener brand owner.

### Aerospace & manufacturing safety notice

Verify all dimensions, tolerances, materials, geometry and exported files independently against
governing MS, NAS, AN, ISO, or DIN standards before using them for aerospace, tooling,
manufacturing, engineering, safety-critical or regulatory purposes. The software is provided “AS IS”,
without warranty of any kind.

## Repository layout

```
webcad/                 shared desktop frontend source (plain HTML/CSS/JS), loaded by Tauri
  index.html            UI shell
  css/style.css
  js/                   geometry, entities, commands, I/O, 3D, AI, automation
  vendor/               OpenCascade/replicad, acad-ts, pdf.js, three.js
webcad-desktop/         Tauri 2 desktop wrapper (Rust)
  src-tauri/            Rust backend and Tauri configuration
docs/                   agreement and invoice templates
LICENSE                 Commercial End-User License Agreement (EULA)
NOTICE                  copyright, third-party, ODA and trademark notice
THIRD_PARTY_LICENSES.md full third-party licence inventory
```
