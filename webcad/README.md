# Cadora — 2D drafting in the browser

A lightweight, AutoCAD-style 2D CAD program written in plain HTML/CSS/JavaScript.
There's nothing to install and no build step, and it needs no internet connection.

**To run it:** open `webcad/index.html` in Chrome, Edge, Firefox or Safari.

## Interface

Cadora's screen follows AutoCAD's layout, so AutoCAD users will know where everything is:

- **Title bar:** application menu (W button), Quick Access toolbar (New, Open, Save, Save As, Plot, Undo, Redo), document title and a command search box.
- **Ribbon:** the tabs are **Home, Insert, Annotate, View, Manage, Output**.
  - The Home tab has the **Draw, Modify, Annotation, Layers, Properties, Utilities and Clipboard** panels.
  - Panels mix large and small buttons. Drop-down buttons such as Circle ▾, Arc ▾, Trim/Extend ▾, Fillet/Chamfer ▾, Array ▾, Dimension ▾ and Measure ▾ remember the variant you used last.
  - Hover over a button for a tooltip that shows the command name and alias.
  - Double-click a tab to minimize the ribbon. On narrow screens the small buttons shrink to icons.
- **Layers and properties on the ribbon:** a layer drop-down with on/off and lock icons, plus Color, Linetype and Lineweight drop-downs. They change the selected objects, or the defaults for new objects when nothing is selected.
- **Drawing area:** file tab, viewport label, Orientation Cube-style direction control, navigation bar (Pan, Zoom Extents/Window/In/Out), UCS icon and crosshair cursor.
- **Floating command line:** the prompt shows options as clickable keywords. Typing shows **autocomplete** suggestions, the recent-commands button lists what you used, and F2 shows the history.
- **Dynamic input:** the prompt, length and angle appear next to the cursor.
- **Palettes:** a **Properties** palette (Ctrl+1), a **Layer Properties Manager** (LA) and a **Drafting Settings** dialog (DS). You can drag them anywhere.
- **Right-click menus:** the menu changes depending on whether a command is running or objects are selected.
- **Bottom bar:** Model/Layout tabs, coordinates, and status-bar toggles for Grid, Snap, Dynamic Input, Ortho, Polar, Object Snap and Lineweight. Right-click a toggle to open its settings. There are also buttons for Units, Properties and Clean Screen (Ctrl+0).

## Professional drafting features

| Feature | Details |
|---|---|
| **Hatching** (`H`) | Patterns: SOLID, ANSI31, ANSI32, ANSI33, ANSI37, BRICK, NET, LINE, DOTS, DASH, SQUARE, each with scale and angle. Click inside an area to hatch it: the area is found **even when it is made of separate lines and arcs**, and holes inside it (islands) are detected automatically. A Hatch Creation panel shows a live preview. |
| **Blocks** (`B`, `I`) | Create reusable symbols, insert them with scale and rotation, nest blocks inside blocks, and explode them. Objects on layer 0 take on the layer of the inserted block. Blocks are kept when reading and writing DXF. |
| **Multiline text** (`T` / `MT`) | Paragraph text that wraps within a width, with left/center/right justification, typed directly on the drawing. Double-click any text, dimension or leader to edit it. |
| **Dimensions** | Linear, aligned, **angular, radius, diameter**, plus **leaders** with text. Dimension text can be overridden (`<>` stands for the measured value). |
| **Object snaps** | Endpoint, midpoint, center, quadrant, intersection, node, **insertion, perpendicular, tangent, nearest** |
| **Break / Join** | `BR` breaks lines, arcs, circles and polylines between two points. Break at Point splits an object in two. `J` joins touching lines and polylines into one polyline (closed if it loops), and joins arcs of the same circle. |
| **Plot** (`PLOT`, Ctrl+P) | Paper sizes ISO A4–A0 and ANSI A–E, landscape or portrait. Plot the extents, the current display or a picked window. **Exact scales** (1:1 … 1:5000, 2:1 …, custom) or fit to paper. Monochrome and lineweight options, with a live preview. Output is a **vector PDF** generated directly, or your printer. |
| **DXF import** | Lines, arcs, circles, polylines including curved (bulge) segments, ellipses, text, MTEXT, **blocks / INSERT, DIMENSION** (shown through its block geometry), **HATCH** (including any pattern defined in the file), SOLID and POINT. |

## Sheets, styles and productivity (latest additions)

| Area | What's included |
|---|---|
| **Paper space** | Layout tabs (Model, Layout1, Layout2, +), right-click menus to add, rename and delete layouts, and Page Setup (A4–A0, ANSI A–E, orientation). The paper sheet shows its printable area. **Viewports** (`MVIEW`) can be moved and resized with grips, have a **viewport scale** (1:1 … 1:5000) and can be **locked**. Double-click inside a viewport to work on the model through it, and outside to return to paper. |
| **Plotting** | Plot a layout at 1:1 on its sheet, or the model at any scale. **Publish** writes every layout into one **multi-page PDF**. Monochrome and grayscale plot styles. Images are embedded in the PDF. |
| **Styles** | **Text Style manager** (`ST`): font, fixed height, width factor. **Dimension Style manager** (`D`): text height, arrow size and type (closed/open/oblique/dot/none), extension offsets, decimals, prefix/suffix, overall scale, measurement factor, text above or centered, with a live preview. Current styles are on the Annotate tab. |
| **Title blocks & attributes** | `TITLEBLOCK`: ISO A4–A0 frames with a title block whose fields are editable attributes (title, drawing no., drawn, date, scale, company, checked, sheet, rev). `ATTDEF` defines your own fields. Inserting a block asks for its values. Double-click a block to open the attribute editor. Attributes are read from and written to DXF. |
| **Geometry** | **Splines** (`SPL`), **polylines with arc segments** (PLINE → Arc), and **PEDIT** (close/open, join, convert to spline, decurve, reverse, turn lines and arcs into polylines). |
| **Editing** | **Lengthen** (delta/percent/total/dynamic), **Align**, Rotate and Scale with **Reference** and **Copy**, **Path array**, **Overkill** (delete duplicates, merge overlapping lines), **Draw order**, **Groups** |
| **Precision** | **Object snap tracking** (F11): pause over a snap point, then follow horizontal, vertical or polar paths, including the intersection of two paths. Type **FROM** (base point + offset), **M2P** (midpoint between two points), or a snap name such as END, MID, CEN, INT, PER, TAN, NEA or QUA for a one-off snap during any point prompt. |
| **Selection** | **Lasso** (press and drag), **Quick Select** (type + layer/color/linetype/lineweight/block), **Select Similar** |
| **Annotation** | **Tables** (double-click a cell to edit it), **baseline, continue, ordinate and arc-length dimensions** |
| **References** | **Attach images** (PNG/JPG…, which also plot to PDF). **Attach drawings** (DXF/JSON) as a reference block; the referenced drawing is copied into this file, so re-attach it to update. |

### Full feature set & browser notes
- **User Guide:** Open [`user-guide.html`](user-guide.html) or run `USERGUIDE` (`Help -> User Guide...`) inside Cadora for the complete searchable reference (400+ commands & aliases, 2D, 3D, Parametric, Dimensions, LISP, AI/T2D, Fasteners & Tooling). See [`../docs/USER-GUIDE.md`](../docs/USER-GUIDE.md).
- **Bidirectional & Auto Editable Dimensions:** Associated dimensions update automatically when objects change, editing a numeric dimension measurement resizes the linked object, and clicking the status bar **`AD`** toggle enables automatic live editable callouts.
- **Browser vs Desktop:** Both run the full 2D drafting, 3D solids/surfaces/mesh, Paper Space layouts, Attributes, Parametric Constraints, AutoLISP, and DXF/STEP/SVG/PNG/PDF pipeline. Browser mode stores recovery autosaves in `localStorage` and automatically spills large drawings (>5 MB) to `IndexedDB`. Use Cadora Desktop (`../webcad-desktop/`) for native file dialogs, crash-recovery minute disk backups, Rust 3D booleans/T2D, and zero-setup DWG `OPEN`/`SAVEDWG`.

### Desktop app and DWG
The **Rust/Tauri desktop app** in [`../webcad-desktop`](../webcad-desktop/README.md) opens and saves **DWG**
directly with its built-in `acad-ts` (MIT) DWG ↔ DXF engine. An externally installed **ODA File Converter** or
**LibreDWG** can optionally be configured via `DWGSETUP` for legacy or encrypted files; neither is distributed
with Cadora. DXF export now writes **AutoCAD 2000 DXF** with real dimensions, multiline text, hatches, polylines
and block attributes. The old R12 format is still available as `DXFOUTR12`.

### Working with DWG files in the browser
Cadora reads and writes **DXF**. The desktop app also reads and writes **DWG** through its built-in `acad-ts`
engine. For legacy or encrypted DWG files, an externally installed **ODA File Converter** or **LibreDWG** can
optionally be used; each is obtained and licensed separately by the user and is not bundled with Cadora.

## Features

| Area | What you get |
|---|---|
| **Draw** | Line, Polyline, Rectangle, Circle (center/radius, center/diameter, 2P, 3P), Arc (3-point, center/start/end), Polygon, Ellipse, Hatch |
| **Modify** | Move, Copy, Stretch, Rotate, Scale, Mirror, Offset, Trim, Extend, Fillet, Chamfer, Rectangular and Polar Array, Explode, Erase, Match Properties |
| **Annotate** | Linear, aligned, angular, radius and diameter dimensions, leaders, single-line and multiline text, and Distance and Area measurement |
| **Precision** | Object snaps (endpoint, midpoint, center, quadrant, intersection, node), grid snap, Ortho, **Polar tracking**, typed coordinates |
| **Editing** | Pick, window and crossing selection; grip editing (drag blue grips); a Properties panel for exact values |
| **3D solids** | Primitives, booleans, extrude/revolve/sweep/loft. Select a solid and press Ctrl+1 to see its **volume, mass, surface area, size and centroid**; `MASSPROP` prints the full report in the command window (and can write an `.mpr` file); `DENSITY` sets the material. |
| **Layers** | Layer Properties Manager: create, rename, set current, on/off, lock, color (all 255 AutoCAD index colors), linetype, lineweight, delete. Layer tools: LAYOFF, LAYISO, LAYON, LAYMCUR, LAYLCK, LAYULK, PURGE |
| **Linetypes & lineweights** | Continuous, Dashed, Hidden, Center, Phantom, Dash-dot and Dot linetypes, with a linetype scale. Lineweight display can be toggled. |
| **Clipboard** | Copy (Ctrl+C), Cut (Ctrl+X), Paste (Ctrl+V) |
| **Files** | Native `.wcad.json` save/open, **DXF import and export** (R12 ASCII, which opens in AutoCAD, LibreCAD, DraftSight and others), SVG export, PNG export, **Plot** (print or save as PDF) |
| **Safety** | Unlimited undo/redo (up to 200 steps), plus automatic save to the browser that restores your last session |

## AutoCAD-style workflow

Type commands or their aliases at the command line. Press **Enter**, **Space** or **right-click** to confirm.
Pressing Enter on an empty line repeats the last command, and **Esc** cancels.

| Command | Alias | Command | Alias |
|---|---|---|---|
| LINE | L | MOVE | M |
| PLINE | PL | COPY | CO / CP |
| RECTANG | REC | ROTATE | RO |
| CIRCLE | C | SCALE | SC |
| ARC | A | MIRROR | MI |
| POLYGON | POL | OFFSET | O |
| ELLIPSE | EL | TRIM | TR |
| MTEXT | T / MT | EXTEND | EX |
| TEXT | DT | BREAK | BR |
| HATCH | H | JOIN | J |
| BLOCK | B | INSERT | I |
| DIMANGULAR | DAN | DIMRADIUS | DRA |
| DIMDIAMETER | DDI | LEADER | LE |
| DIMLINEAR | DLI | FILLET | F |
| DIMALIGNED | DAL | ARRAY | AR |
| DIST | DI | EXPLODE | X |
| STRETCH | S | CHAMFER | CHA |
| ARRAYPOLAR | | MATCHPROP | MA |
| AREA | AA | ERASE | E / Del key |
| ZOOM | Z | UNDO / REDO | U / Ctrl+Z, Ctrl+Y |
| PAN | P | ZE | zoom extents |
| SPLINE | SPL | PEDIT | PE |
| LENGTHEN | LEN | ALIGN | AL |
| TABLE | TB | GROUP | G |
| DIMBASELINE | DBA | DIMCONTINUE | DCO |
| DIMORDINATE | DOR | DIMARC | DAR |
| ATTDEF | ATT | EATTEDIT | ATE |
| STYLE | ST | DIMSTYLE | D |
| MVIEW | MV | OVERKILL | OV |

Other commands: `NEW`, `OPEN`, `SAVE`, `SAVEAS`, `DXFOUT`, `EXPORTPDF`, `SVG`, `PNG`, `PLOT`, `BREAKATPOINT`, `LAYER` (LA), `PROPERTIES`, `DSETTINGS` (DS), `ID`, `PURGE`, `ZE`, `ZI`, `ZO`, `HELP` (F1).

### Entering points

- `x,y`: an absolute coordinate, for example `100,50`
- `@dx,dy`: relative to the last point, for example `@200,0`
- `@dist<angle`: polar, relative to the last point, for example `@50<45`
- A plain number such as `25`: **direct distance entry**, which goes 25 units toward the cursor and works well with Ortho
- Command options appear in brackets, for example `[Close/Undo]`. Type the first letter to choose one.

### Keys and mouse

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
├── index.html        UI shell: ribbon, canvas, side panels, command line
├── css/style.css
└── js/
    ├── geometry.js   vectors, intersections, affine transforms
    ├── entities.js   entity types: primitives, hit-testing, snaps, grips, transform, offset
    ├── io.js         DXF reader/writer, SVG export
    ├── commands.js   every command, written as a generator that yields input requests
    ├── ui.js         icon set and ribbon definition/builder
    └── app.js        view, rendering, input engine, undo, palettes, menus, status bar
```

To add a command, write a generator in `commands.js` and register it in `defs` (and in `aliases` if it needs one). To put it on the ribbon, add a button entry to `RIBBON` in `ui.js`.

## Notes & file format details

- Cadora uses its own name, icons and original source code (not affiliated with Autodesk).
- **DXF import** reads LINE, CIRCLE, ARC, LWPOLYLINE, POLYLINE (including bulge arcs), ELLIPSE, SPLINE, TEXT, MTEXT, LEADER, MULTILEADER, TABLE, BLOCK/INSERT with ATTRIBs, DIMENSION, HATCH, SOLID, 3DFACE, and POINT.
- **DXF export** writes AutoCAD 2000 DXF (`DXFOUT`) with full dimension, MTEXT, hatch, polyline and block attribute support, while `DXFOUTR12` remains available for legacy R12 ASCII compatibility.
- **Browser Offline Limitations:** Browser builds require an external converter or Desktop Cadora for `.dwg` files (`DWG` native engine runs directly in `webcad-desktop/`).
