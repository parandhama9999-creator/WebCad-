# Cadora

Cadora is a commercial 2D/3D CAD program with planning and calculation of cold and warm forming. It runs as a native desktop app built
with Rust and Tauri 2.

- **Desktop version:** `webcad-desktop/` — native windows, file dialogs, recent files, crash
  recovery, single-instance file opening and Rust 3D CSG / T2D engines.
- **Version:** 1.2.209
- **User Guide:** See [docs/USER-GUIDE.md](docs/USER-GUIDE.md) or the packaged interactive guide in [`webcad/user-guide.html`](webcad/user-guide.html) (`Help -> User Guide...` / `USERGUIDE`).
- **Licence:** Commercial End-User License Agreement (EULA). See `LICENSE`,
  `NOTICE` and `THIRD_PARTY_LICENSES.md`.

## Features

Ribbon and command line offer more than 400 commands. Highlights:

### Drawing and editing

- **Draw:** line, polyline (with arc segments), rectangle (with Fillet/Chamfer/Width/Area/Rotation), circle (center/radius, center/diameter, 2P, 3P, TTR, TTT), arc (all 11 modes + Continue), polygon, ellipse, spline, construction lines/rays, hatch with automatic island detection, breakline, wipeout, boundary, region.
- **Modify:** move, copy, stretch, rotate, scale (with reference and copy), mirror, offset, trim, extend (Fence/Crossing/arcs/eRase/Undo), fillet, chamfer, break, break at point, join, lengthen, align, explode, erase, match properties, draw order (`TEXTTOFRONT`, `HATCHTOBACK`), hide/isolate objects, overkill, flatten, multi-edit (`MOCORO`, `MPEDIT`, `PEDIT`, `SPLINEDIT`, `MLEDIT`).
- **Arrays and groups:** rectangular, polar and path arrays; group/ungroup; select similar; add selected.
- **Precision:** endpoint, midpoint, center, geometric center, quadrant, intersection, node, insertion, perpendicular, tangent and nearest object snaps (`FROM`, `M2P`); grid snap, Ortho, polar tracking, object snap tracking, selection cycling (`SC`), Quick Measure (`QM`), typed 2D/3D coordinates and direct distance entry.
- **Selection:** pick, window, crossing, lasso, `FILTER`, `QSELECT`, Ctrl+A and grip editing with multifunction hover grip menu.

### Annotation, dimensions, blocks and sheets

- **Bidirectional Associative Dimensions (`object <-> dim`):** `DIM` (Smart Dimension), `DIMLINEAR`, `DIMALIGNED`, `DIMANGULAR`, `DIMRADIUS`, `DIMDIAMETER`, `DIMORDINATE`, `DIMBASELINE`, `DIMCONTINUE`, `DIMARC`, `DIMJOGGED`, `DIMJOGLINE`, `DIMREASSOC`, `DIMDISASSOCIATE`. Changing geometry updates attached dimensions, and editing a numeric dimension via double-click, `TEXTEDIT` or Properties resizes linked objects.
- **Auto Editable Dimensions (`AD`):** Opt-in status bar toggle (`AD`, OFF by default). When enabled, shows live dimension callouts while drawing and on selected/drawn objects with single-click inline spinbox editing without cluttering exported DWG/DXF files.
- **Text, Leaders, Tables & GD&T:** single-line and multiline text (`STYLE`, `TEXTALIGN`, `TEXTFIT`, `ARCTEXT`, `SPELL`, `FIND`), multileaders (`MLEADER`, `MLEADEREDIT`, `MLEADERALIGN`, `MLEADERCOLLECT`), tables (`TABLE`, `TABLEDIT`, `TABLEEXPORT`, `MATCHCELL`), dynamic fields (`FIELD`, `UPDATEFIELD`), GD&T `TOLERANCE` & `DATUM`.
- **Blocks & Xrefs:** attributes (`ATTDEF`, `EATTEDIT`, `ATTIPEDIT`, `BATTMAN`, `ATTIN`/`ATTOUT`/`ATTEXT`), Block Editor (`BEDIT`), Smart Blocks (`BCONVERT`, `BREPLACE`, `BPARAMETER2` dynamic parameters, `COUNT`), external references (`XREF`, `XBIND`, `BINDXREF`, `XCLIP`, `PDFUNDERLAY`).
- **Parametric Constraints:** Geometric (`GCCOINCIDENT`..`GCEQUAL`, `AUTOCONSTRAIN`) and Dimensional constraints (`DCLINEAR`..`DCANGULAR`, `PARAMETERS`).
- **Paper space & Plot:** layouts, grips-editable/locked viewports (`MVIEW`, `VPLAYER`, `CHSPACE`), title blocks, Sheet Set Manager, Page Setup, vector PDF plot (`PLOT`, `PLOTSTYLE` `.ctb`, `PUBLISH`), `STEPOUT`/`STEPIN`, `IGESOUT`, `STLOUT`, `OBJOUT`, SVG and PNG export.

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

### 3D, AI, LISP and automation

- Mesh & OpenCascade/replicad 3D modeling: primitives, extrude, revolve, sweep, loft, helix, booleans (Rust BSP CSG on desktop), slice, shell, fillet/chamfer edges, NURBS/mesh surfaces, 3D move/rotate/scale/mirror/array, visual styles, Orientation Cube, orbit, `VIEWBASE`/`VIEWSECTION`/`VIEWDETAIL`, one-click dimensioned drawings (`3DTO2D`), `FLATSHOT`, mass properties, STEP/IGES/STL/OBJ output.
- `AUTOSTAGE`: the finished screw as a STEP file or PDF drawing in, forging sequence, tool drawings and the calculated load of every blow out (headed parts in cold metal; estimates, to be proved by a trial)
- `FASTENERSTAGE`: choose one of twenty kinds of heads from pictures; wire, blows, tools, drawings and the calculated load follow
- `PARTTOFORGE`: the same with typed sizes; stress and life of the tools, `Check the limits` (the same tools with hard and soft wire, more and less metal) and `Find a plan that holds`
- `FORMINGSTUDIO`: upsetting, extrusion, heading and own tool shapes with Cadora's own solver (see [docs/FORMING-STUDIO.md](docs/FORMING-STUDIO.md) and [what was checked](docs/FEA-VALIDATION.md))
- `PDFTO3D`: a PDF drawing becomes editable 2D in real size on layers and, for turned parts, parts with several views and flat parts, a 3D solid, in one click
- `TRACEIMAGE`: a scanned or photographed drawing becomes lines, arcs and circles on layers, with dimensions that are measured and compared with the numbers in the picture; doubtful places are marked in red; a drawing that is not to scale shows its written numbers; where the views are clear, a 3D solid is made from them, offline
- `AIDRAWING` (optional, with your own API key or a local model): an AI service reads a scanned drawing and proposes the solid and a dimensioned sheet; Cadora asks before every picture is sent and compares the result with its own trace
- Fastener and tool library with 2D and 3D parts (ISO/DIN families excluded by default pending provenance verification).
  To re-enable them, set `window.WEBCAD_BUILD_CONFIG = { excludeIsoDin: false }` before `js/fastlib.js` loads, or change `excludeIsoDin: true` to `false` in `webcad/js/fastlib.js`.
- AI Assistant (`AI`, local zero-token routing + BYOK), Text to Drawing (`TEXT2DWG` with Rust T2D DSL engine) and Markup Assist (`MARKUPIMPORT`).
- AutoLISP (`APPLOAD`, `VLISP` with `vl-load-com`/`vlax` shims), command scripts (`.scr`), JavaScript `cad.*` automation editor, action recorder (`ACTRECORD`), CAD standards check (`STDCHECK`), and user aliases (`ALIASEDIT`).
- **Complete User Guide (`USERGUIDE`):** Packaged offline in installers (`docs/USER-GUIDE.md`, `docs/user-guide.html`) and accessible via **Help → User Guide…** or typing `USERGUIDE`. Type `HELP` (`F1`) for the command list.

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
docs/                   user guide, forming guide, validation, install guide, agreement and invoice templates
tools/                  licence key generator and development tools
CHANGELOG.md            what changed in each version
LICENSE                 Commercial End-User License Agreement (EULA)
NOTICE                  copyright, third-party, ODA and trademark notice
THIRD_PARTY_LICENSES.md full third-party licence inventory
```
