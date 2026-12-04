# WebCAD

WebCAD is a free, AutoCAD-style 2D/3D CAD program. It runs as a native desktop app built
with Rust and Tauri 2.

- **Desktop version:** `webcad-desktop/` — native windows, file dialogs, recent files, crash
  recovery and single-instance file opening.
- **Version:** 1.1.5
- **Licence:** GNU General Public License v3.0 or later (`GPL-3.0-or-later`). See `LICENSE`,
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
- **DWG** open/save requires an externally installed converter, which the desktop app
  locates automatically. Install one of:
  - **LibreDWG** (`dwg2dxf` / `dxf2dwg`, GPL): Linux — install the `libredwg-tools`
    package; Windows/macOS — build or download from https://www.gnu.org/software/libredwg/
  - **ODA File Converter** (proprietary): download from
    https://www.opendesign.com/guestfiles/oda_file_converter
  The converter is not distributed with WebCAD and must be obtained and licensed by the
  user directly.
- **PDF** import (via pdf.js) and vector PDF export.
- **STEP** import/export and STL output for 3D solids.
- Attach raster images and other drawings as references.

### 3D and automation

- Mesh-based 3D solids: primitives, extrude, revolve, sweep, loft, helix, booleans,
  slice, 3D move/rotate/mirror, visual styles, ViewCube, orbit and flatshot.
- Mass properties, density and STL output.
- Fastener and tool library with 2D and 3D parts.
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

## Licence

WebCAD is free software: you can redistribute it and/or modify it under the terms of the
**GNU General Public License as published by the Free Software Foundation, either version 3
of the License, or (at your option) any later version**.

WebCAD is distributed in the hope that it will be useful, but **WITHOUT ANY WARRANTY**;
without even the implied warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.
See `LICENSE` for the full text.

Third-party components and their licences are documented in `THIRD_PARTY_LICENSES.md`.
The ODA File Converter is proprietary, is not bundled, and must be obtained separately
from the Open Design Alliance under its own terms. LibreDWG (`dwg2dxf` / `dxf2dwg`) is
also not distributed with WebCAD and must be installed separately by the user.

### Trademarks

AutoCAD, DWG and Autodesk are trademarks or registered trademarks of Autodesk, Inc.
WebCAD is an independent project, not affiliated with, sponsored by or endorsed by
Autodesk, Inc.

### Safety notice

Verify all dimensions, geometry and exported files independently before using them for
construction, manufacturing, engineering, medical, safety-critical or regulatory purposes.
The software is provided “AS IS”, without warranty of any kind.

## Repository layout

```
webcad/                 desktop frontend source (plain HTML/CSS/JS) — retained for reference;
                        DWG support has been removed from the browser build
  index.html            UI shell
  css/style.css
  js/                   geometry, entities, commands, I/O, 3D, AI, automation
  vendor/               OpenCascade/replicad, acad-ts, pdf.js, three.js
webcad-desktop/         Tauri 2 desktop wrapper (Rust)
  src-tauri/            Rust backend and Tauri configuration
docs/                   agreement and invoice templates
LICENSE                 GNU GPL v3.0 full text
NOTICE                  copyright, third-party, ODA and trademark notice
THIRD_PARTY_LICENSES.md full third-party licence inventory
```
