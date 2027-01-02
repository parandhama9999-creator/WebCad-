# Cadora — Complete User Guide

**Cadora (Commercial Edition)** — *Precision 2D & 3D CAD for Engineering, Architecture, and Manufacturing*  
**Publisher:** Parandama Systems (`Copyright (C) 2024–2026 Parandama. All Rights Reserved.`)  
**Supported Platforms:** Windows (64-bit), macOS (Apple Silicon), Linux (`.deb` / `.rpm`), and offline Browser (`webcad/index.html`)

---

## Table of Contents

1. [Getting Started, Installation & Licensing](#1-getting-started-installation--licensing)
2. [Workspace, Interface & Navigation](#2-workspace-interface--navigation)
3. [Coordinates, Object Snaps & Selection](#3-coordinates-object-snaps--selection)
4. [2D Drawing Commands](#4-2d-drawing-commands)
5. [2D Editing & Modify Tools](#5-2d-editing--modify-tools)
6. [Dimensions, Bidirectional Sync & Auto Editable Dimensions (`AD`)](#6-dimensions-bidirectional-sync--auto-editable-dimensions-ad)
7. [Text, Leaders, Tables, Fields & GD&T](#7-text-leaders-tables-fields--gdt)
8. [Layers, Blocks, Attributes & External References](#8-layers-blocks-attributes--external-references)
9. [Parametric Constraints & Parameters Manager](#9-parametric-constraints--parameters-manager)
10. [Paper Space Layouts, Viewports, Plotting & File Formats](#10-paper-space-layouts-viewports-plotting--file-formats)
11. [3D Solid, Surface & Mesh Modeling](#11-3d-solid-surface--mesh-modeling)
12. [Fastener & Tool Library, Gear Generator & Disciplines](#12-fastener--tool-library-gear-generator--disciplines)
13. [Productivity, Collaboration, AI Assistant, T2D & LISP](#13-productivity-collaboration-ai-assistant-t2d--lisp)
14. [Autosave, Crash Recovery & Storage](#14-autosave-crash-recovery--storage)
15. [Keyboard Shortcuts & Complete Reference Tips](#15-keyboard-shortcuts--complete-reference-tips)

---

## 1. Getting Started, Installation & Licensing

### Installing Cadora Desktop
- **Windows (`Cadora_<ver>_x64-setup.exe`):** Double-click the setup executable and follow the wizard. `.dxf`, `.dwg`, and `.wcad.json` file associations are registered automatically.
- **macOS (`Cadora_<ver>_aarch64.dmg`):** Open the disk image and drag **Cadora.app** to **Applications**. On first launch if macOS Gatekeeper asks, right-click **Cadora.app → Open**.
- **Linux (`amd64.deb` / `x86_64.rpm`):** Install via `sudo dpkg -i Cadora_*.deb` or `sudo rpm -i Cadora-*.rpm`.
- **Browser / Portable Mode:** Open `webcad/index.html` directly in Chrome, Edge, Firefox, or Safari (offline-capable).

> **Packaged Documentation:** This guide is bundled directly inside your Cadora installation under `docs/USER-GUIDE.md` and `docs/user-guide.html`, and can also be opened anytime inside Cadora via **Help → User Guide…**, the **USERGUIDE** (`GUIDE`) command, or the **Start Tab**.

### 14-Day Trial & Commercial Activation
- On first launch, a **14-day full-featured trial** starts automatically without requiring a key.
- Open **Help → About Cadora** (`ABOUT`) to inspect licence status, serial number, and expiry date, or click **Activate Licence** to enter your commercial key.

### Normal or 4 Views
At the first start Cadora asks **How do you want to start?**
- **Normal:** one large drawing area.
- **4 Views:** Top (upper left), 3D (upper right), Front (lower left) and Right (lower right) together. What you draw in one shows in all.

With **Always start this way** the choice is kept and the question does not come again. To change it later: *Settings > Start with*, or a right-click on the **4 Views** button in the status bar.

### Start Tab & File Tabs
- Run `START` (`STARTTAB`) or open from the menu to access:
  - **Templates:** *Metric (mm)*, *Imperial (inches)*, *Architectural (mm)*, *Aerospace / Tooling Drawing*, and *3D Modeling*.
  - **Recent Documents:** Reopen recent `.dwg`, `.dxf`, or `.wcad.json` files.
  - **Multi-Tab Documents:** Open multiple drawings simultaneously. Switch with `Ctrl+Tab` / `Ctrl+Shift+Tab`, create with `Ctrl+N` (`NEW`), close with `Ctrl+W` or middle-clicking a file tab.

---

## 2. Workspace, Interface & Navigation

Cadora works with a ribbon, a command line and short command names, as CAD users know them:

- **Application Menu & Quick Access Toolbar:** Top-left **C** button opens New, Open, Save, Save As, Export, Plot, Drawing Utilities, and Converter setup. Quick Access holds New, Open, Save, Save As, Plot, Undo, Redo, and Help (`F1`).
- **Workspace Switcher (Status Bar gear / Title Bar dropdown):**
  - **Drafting & Annotation (2D):** Displays `Home`, `Insert`, `Annotate`, `Parametric`, `View`, `Manage`, `Output`, `Collaborate`, `Layout`, `Fasteners & Tools`, `Disciplines`, `AI & Automation`, and `Reverse Engineering`.
  - **3D Modeling:** Activates 3D view/style controls and displays `Home` (3D), `Solid`, `Surface`, `Mesh`, `Visualize`, plus shared engineering tabs.
- **Command Line (`Ctrl+9`) & History (`F2`):**
  - Type any command or alias (`L`, `C`, `REC`, `M`, `CO`, `TR`, etc.), press `Enter`, `Space`, or right-click to confirm; press `Enter` on an empty line to repeat the last command; `Esc` cancels.
  - Auto-minimises cleanly when idle (`CMDAUTOHIDE`); click or type anywhere to expand, click bracketed options like `[Undo/Close]`, or press `F2` for full scrollable history. The history opens only with `F2` (or its button) and closes with `F2`, `Esc` or a click in the drawing.
- **Properties Palette (`Ctrl+1`):** Live editing of entity geometry, layer, color, linetype, lineweight, transparency, tolerances, and bidirectional dimension measurements.
- **4 Views (`FOURVIEWS`, button in the status bar):** switches between one view and Top, 3D, Front and Right together. `VPORTS` also offers two or three views.
  - A click in a view makes it the one you work in (blue frame). That click draws and selects nothing. During a command, too, you can go on in another view.
  - What you draw in Top, Front or Right lies in the plane of that view.
  - The wheel zooms the view under the pointer; every view pans by itself. `VPORTS` > *Fit* fits all and puts Top, Front and Right in line; *Keep in line* moves and zooms these three together.
  - A double-click on an empty place, or the button beside the name, makes a view large; the same again brings the four back.
  - The names of the views are on the screen only. They are never printed or exported.
  - The 4 Views are for the Model tab. On a sheet, `MVIEW` places views.
- **3D that follows the drawing (`LIVE3D`):** in the 4 Views, draw a part in Top, Front and Right; the solid is made by itself and follows every change.
  - Two views are enough for most parts. For a flat part draw one view and give the *Thickness*.
  - Keep the views in line: the width in Top and Front, the height in Front and Right, and the depth in Top and Right must agree. A typed point counts in the plane of the view: `20,10` in Front is X 20, Z 10.
  - For a hole draw the circle in one view and its two hidden lines (linetype *HIDDEN*, or a layer with it) in another. Centre lines, dimensions and texts are not read.
  - The note beside the name of the 3D view says *Live*, what is missing, or what does not fit. Click it to select those lines, or to see the next shape when more than one is possible.
  - `LIVE3D` > *Keep* makes the solid an object of its own. When you change the solid by hand it no longer follows the lines; a click on *Not live* makes a new one.
  - Limits: ellipses, splines and free forms are not used, and all lines are read as one part. Compare the solid with what you mean before you make the part.
- **Orientation Cube & Navigation Bar:** Pan (`P` / middle mouse drag), Zoom cursor (`mouse wheel`), Zoom Extents (`ZE` / double-click middle button), Zoom Window (`Z`), 3D Orbit (`Shift + middle drag` / `3DORBIT`).
- **Status Bar Toggles (Bottom Right):**
  - `MODEL` / `PAPER` switcher + Viewport Scale selector
  - `GRID` (`F7`), `SNAP` (`F9`), `DYN` Dynamic Input (`F12`), `ORTHO` (`F8`), `POLAR` (`F10`), `OTRACK` (`F11`), `OSNAP` (`F3` + snap menu arrow), `SC` (`SELECTIONCYCLING`), `QM` (`QUICKMEASURE`), **`AD` (Auto Editable Dimensions)**, `LWT` (Lineweight display), Annotation Scale (`1:1`), Workspace (`⚙`), Units, Properties (`Ctrl+1`), Clean Screen (`Ctrl+0`).

---

## 3. Coordinates, Object Snaps & Selection

### Coordinate Input
- **Absolute Cartesian:** `100,50` (2D) or `100,50,25` (3D)
- **Relative Cartesian:** `@200,0` or `@50,25,10`
- **Height of flat objects:** the first point decides. `CIRCLE`, then `0,0,100`, then `10` draws a circle 100 above the plane you draw on; the same goes for `POLYGON`, `RECTANG`, `ARC`, `ELLIPSE`, `LINE`, `PLINE`, `SPLINE`, `MLINE`, `DONUT`, `REVCLOUD`, `WIPEOUT`, `SOLID`, `TEXT`, `LEADER`, `POINT` and `INSERT`. Later points are put level with the first one. Lines that rise or fall are drawn with `3DPOLY`.
- **Drawings with heights:** DXF and DWG files keep the height and the direction of every object, both ways. The 3D view shows them where they lie; in the 2D view you see and edit them from above, exactly like a flat drawing: `TRIM`, `FILLET`, `OFFSET`, `STRETCH`, snaps, grips and dimensions work as if everything lay at one height. A new dimension on raised objects lies at height 0.
- **Polar Relative:** `@50<45`
- **Direct Distance Entry:** Move cursor in target direction (ideal with `ORTHO` or `POLAR`) and type `25` + `Enter`.

### Units, Feet and Inches
- **Unit of the drawing:** `UNITS`, or a click on the unit in the status bar. *One drawing unit is* millimetre, centimetre, metre, inch or foot; *Lengths are written as* decimals, fractions, feet and inches with fractions (`5'-6 1/2"`) or decimals, or scientific. *New drawings begin in* sets the unit of new drawings.
- **Typing lengths:** `25` is in the unit of the drawing. With a mark it is turned into that unit: `25mm`, `1.5in`, `12'`, `5'6-1/2"`, `2-3/8"`. Fractions such as `3/4` work everywhere. Points as well: `1',6"` or `@2'6<45`.
- **Typing angles:** `45`, `45d30'15"`, `N30d15'E`, `0.5r` (radians), `50g` (gradians).
- **Changing the unit** of a drawing that has objects: with *scale what is drawn to keep its real size* a line of 25.4 mm becomes 1 inch long; without it only the meaning of the numbers changes (1000 mm become 1000 inches).
- **Paper, weights, fasteners, threads and 3D files** follow the unit. When a file does not say its unit, or says a wrong one, set it here before you plot or export.

### Precision Snaps & Tracking
- Toggle Object Snaps with `F3` or customize active modes via the `OSNAP` status bar arrow / `DSETTINGS` (`DS`):
  `Endpoint` (`END`), `Midpoint` (`MID`), `Center` (`CEN`), `Geometric Center` (`GCEN`), `Node` (`NOD`), `Quadrant` (`QUA`), `Intersection` (`INT`), `Insertion` (`INS`), `Perpendicular` (`PER`), `Tangent` (`TAN`), `Nearest` (`NEA`).
- **One-Shot Snaps & Modifiers:** Type `FROM` (base point + offset), `M2P` / `MTP` (midpoint between two points), or `END`/`MID`/`CEN`/`INT`/`PER`/`TAN`/`QUA` during any point prompt, or `Ctrl`/`Shift` + right-click on the canvas.
- **Object Snap Tracking (`F11`):** Hover over snap points to acquire tracking markers and intersect horizontal/vertical/polar paths.
- **ISODRAFT / APERTURE:** Toggle isometric drafting planes (`Left`/`Top`/`Right`) or adjust pick/snap aperture size.
- **CURSORSIZE:** Size of the crosshair in the 2D and 3D views, 1 to 100 percent of the window. The same setting is *Crosshair size (%)* in the settings window.
- **CURSORSTYLE** (`CURSOR`), **CURSORCOLOR**, **PICKBOX:** Style of the cursor (box, plain, dot, axis colours, arrow), its line width and dashes, its colour, and the size of the pick box in pixels. A larger pick box also picks objects that are farther from the pointer. *Settings* in `CURSORSTYLE` opens the window with all of them.

### Touch Screens
- **One finger** works like the left mouse button: a tap clicks, a drag draws a selection window or moves a grip.
- **Two fingers** zoom and pan together, **three fingers** turn the 3D view.
- **A finger held still** is the right button: the menu, or *Enter* while a command asks for objects.

### Selection Methods
- **Pick:** Left-click an object; `Shift+click` removes from selection.
- **Window Selection (Blue):** Click left → drag right selects only objects **fully inside** the box.
- **Crossing Selection (Green):** Click right → drag left selects objects **inside or crossed**.
- **In the 3D view** both windows are drawn the same way: click, move, click, or press and drag.
- **Lasso Selection:** Click and drag freely.
- **Selection Cycling (`SC`):** Toggle `SC` on the status bar to pick among overlapping entities cleanly from a popup list.
- **Advanced Selection:** `QSELECT`, `FILTER` (property filter dialog), `SELECTSIMILAR`, `ADDSELECTED`, `SELECT` (`ALL`, Window, Crossing).

---

## 4. 2D Drawing Commands

- **`LINE` (`L`):** Multi-segment straight lines with `[Close/Undo]`.
- **`PLINE` (`PL`):** Connected line & arc polyline (`[Arc/Close/Halfwidth/Length/Undo/Width]`).
- **`RECTANG` (`REC`):** Axis-aligned or rotated rectangles supporting `[Chamfer/Fillet/Width/Area/Dimensions/Rotation]`. Click two corners, or click the first corner, type the length, press Tab, type the width and press Enter; the pointer shows to which side the rectangle goes.
- **`CIRCLE` (`C`):** Center-Radius, Center-Diameter, `[2P/3P/Ttr (tan-tan-radius)/TTT (tan-tan-tan)]`.
- **`ARC` (`A`):** All 11 arc modes (3-Point, Start-Center-End/Angle/Length, Start-End-Angle/Direction/Radius, Center-Start-End/Angle/Length, Continue tangent from last line/arc).
- **`ELLIPSE` (`EL`), `POLYGON` (`POL`):** Inscribed / Circumscribed / Edge polygons with optional center marks.
- **`SPLINE` (`SPL`), `XLINE` (`XL`), `RAY`, `POINT` (`PO`), `DONUT` (`DO`), `REVCLOUD`, `WIPEOUT`, `3DPOLY` (`3DP`), `SKETCH`, `SOLID`, `TRACE2D`, `BREAKLINE`:** Complete construction, spline, revision, and construction shapes.
- **`HATCH` (`H`) & `BOUNDARY` (`BO`):** Patterns (`SOLID`, `ANSI31`–`ANSI37`, `BRICK`, `NET`, `DOTS`, `DASH`, `SQUARE`, custom gradients) with automatic closed-loop and **island detection**, `HATCHEDIT` (`HE`), `HATCHGENERATEBOUNDARY`, `HATCHSETBOUNDARY`, `HATCHSETORIGIN`, and `REGION`.
  - **Follow the boundary:** a new hatch remembers the objects around it and goes along when they are moved or changed. If one of them is erased, the hatch stays as it is.
  - **Adjust the outline:** click the hatch, then drag a square grip (corner) or a rhombic grip (edge, arc, radius). Rest on a grip for *Add Vertex*, *Remove Vertex*, *Convert to Arc* and *Convert to Line*. The square in the middle moves the whole hatch.
  - **Cut it:** `TRIM`, `Enter`, then click the part of the hatch that should go. Lines, circles and polylines that cross the hatch are the edges.
  - A hatch that is trimmed or dragged by its grips no longer follows. `HATCHSETBOUNDARY` ties a hatch to a closed object again.

---

## 5. 2D Editing & Modify Tools

- **Transforms:** `MOVE` (`M` — includes Displacement & Enter-at-2nd-point), `COPY` (`CO`/`CP` — Displacement, Single/Multiple mode, Array/Fit, Undo), `ROTATE` (`RO` — Copy & Reference), `SCALE` (`SC` — Copy & Reference), `MIRROR` (`MI`), `STRETCH` (`S`), `ALIGN` (`AL`), `MOCORO` (interactive Move/Copy/Rotate/Scale), `3DSCALE`.
- **Trim, Extend, Offset & Corners:**
  - `OFFSET` (`O` — Through, Erase source, Layer Current/Source, Undo).
  - `TRIM` (`TR`) and `EXTEND` (`EX`): Drag **Fence** path, **Crossing** window, edge selection, `eRase`, `Undo`. `TRIM` cuts lines, arcs, circles, ellipses, polylines, splines and hatches; `EXTEND` works on lines, arcs, open polylines and elliptical arcs.
  - `FILLET` (`F`) and `CHAMFER` (`CHA`): Trim / No-trim, Polyline (all corners), Multiple, Undo. `FILLET` also rounds between lines, arcs and circles. `CHAMFER` takes one distance, two distances, or a distance and an angle (*Angle*).
  - `BREAK` (`BR`; `@` as second point breaks at the first one), `BREAKATPOINT`, `JOIN` (`J`), `LENGTHEN` (`LEN` — Delta, Percent, Total, Dynamic).
- **Arrays, Polyline/Spline Editing & Cleanup:**
  - `ARRAYRECT`, `ARRAYPOLAR`, `ARRAYPATH`, `-ARRAY`, `ARRAYCLOSE`.
  - `PEDIT` (`PE`), `MPEDIT`, `SPLINEDIT` (`SPE`), `MLEDIT` (join, cut, close, open or delete multilines), `EXPLODE` (`X`), `OVERKILL` (remove duplicates & merge collinear segments), `FLATTEN` (`Z=0`), `PURGE` (`PU`).
- **Visibility & Draw Order:**
  - `DRAWORDER` (`DR`), `TEXTTOFRONT`, `HATCHTOBACK`, `HIDEOBJECTS`, `ISOLATEOBJECTS`, `UNISOLATEOBJECTS` (`UNHIDE`).
- **Measuring:** `DIST` (`DI`) and `AREA` (`AA`). `AREA` takes corner points or *Object* (circle, ellipse, arc, closed or open polyline, spline, region, hatch), and sums with *Add* and *Subtract*.
- **Grips & Hover Grip Menu:** Select any object to drag blue square/diamond grips directly (stretch endpoints, move center, resize radius, adjust dimension line/arrows cleanly); hover over a grip for a quick-action context menu.

---

## 6. Dimensions, Bidirectional Sync & Auto Editable Dimensions (`AD`)

### Annotation Dimension Commands
- **`DIM` (Smart Dimension):** Automatically detects hovered lines, circles, arcs, or polylines to create linear, aligned, radius, or diameter dimensions (or pick two points).
- **`DIMLINEAR` (`DLI`), `DIMALIGNED` (`DAL`), `DIMANGULAR` (`DAN`), `DIMRADIUS` (`DRA`), `DIMDIAMETER` (`DDI`), `DIMARC` (`DAR`), `DIMORDINATE` (`DOR`), `DIMBASELINE` (`DBA`), `DIMCONTINUE` (`DCO`), `DIMJOGGED` (`DJO`), `DIMJOGLINE`.** `DIMJOGGED` is a radius whose centre lies far away: pick the arc, the place to show as centre, the dimension line and the jog (Enter: automatic).
- **`DIMSTYLE` (`D`), `DIMOVERRIDE`, `DIMREGEN`, `CENTERMARK` (`CM`), `CENTERLINE` (`CL`):** Full style control (arrowheads, extension offsets, primary/alternate units, zero suppression, symmetric/deviation/limits/basic tolerances with top/middle/bottom justification).

### Bidirectional Associative Dimensions (`object ↔ dim`)
All newly placed `DIM`, `DIMLINEAR`, `DIMALIGNED`, `DIMRADIUS`, `DIMDIAMETER`, `DIMARC`, and `DIMJOGGED` dimensions automatically associate with their source geometry (use `DIMREASSOC` to link existing ones, or `DIMDISASSOCIATE` to detach):
- **Object → Dimension:** Moving, stretching, scaling, or modifying a line, polyline vertex/arc, circle, or arc automatically keeps every linked dimension updated. (Moving a dimension alone detaches its association.)
- **Dimension → Object (Opt-In Setting):** By default (`Dimensions drive geometry` is **OFF** in **Drafting Settings (`DS`) → Dynamic Input**), editing a dimension changes only the dimension text (the usual way). When you turn ON **Dimensions drive geometry** in `DSETTINGS` **or** turn ON **`AD`** in the status bar, editing a numeric measurement via:
  1. **Double-click** inline dimension editor (e.g., typing `120`, `R75`, `Ø150`),
  2. **`TEXTEDIT` (`ED`)** command, or
  3. **Properties Palette (`Ctrl+1`)** (`Measurement` or `Radius` fields)
  automatically **resizes the linked object** and cascades updates to all sibling dimensions attached to that object:
  - **Lines & Polylines:** Point 1 (`p1`) stays anchored; Point 2 (`p2`) moves along the dimension vector (closed orthogonal rectangles move the opposite edge cleanly so rectangles remain rectangular).
  - **Circles & Arcs:** Center (`cx, cy`) stays fixed; radius (`r`) updates cleanly.
  - **Custom Text Overrides:** Typing non-numeric strings such as `100 TYP` or `<> mm` preserves the label as a text override without changing geometry.

### Auto Editable Dimensions (`AD`)
- **Opt-In by Status Bar (`AD`):** Cadora starts in regular CAD mode (`AD` is **OFF** by default). Click the **`AD`** button in the bottom status bar whenever you want automatic editable dimensions.
- **While Drawing (`AD = ON`):** Live dimension callout pills appear directly alongside preview geometry while drawing `LINE`, `RECTANG`, `CIRCLE`, `ARC`, and `PLINE`.
- **On Drawn & Selected Objects (`AD = ON`):** Clickable dimension pills with witness lines automatically display on recently drawn and selected geometry:
  - **Line:** Length (`L …`) and Angle (`…°`)
  - **Circle & Arc:** Diameter (`Ø…`) and Radius (`R…`)
  - **Rectangle:** Width (`W …`) and Height (`H …`)
  - **General Polyline:** Segment lengths
- **Single-Click Inline Spinbox:** Click any callout pill once on canvas to open an inline input box right over the badge, type the new value, and press `Enter` (`Esc` cancels; `Ctrl+Z` undoes cleanly). All overlays stay outside `doc.entities`, keeping exported `.dwg`/`.dxf` files completely clean.

---

## 7. Text, Leaders, Tables, Fields & GD&T

- **Single & Multiline Text:** `MTEXT` (`T`/`MT`) with rich inline MTEXT editor (alignment, bold/italic, fonts, paragraphs, stacking) and `TEXT` (`DT`). Edit anytime with double-click or `TEXTEDIT` (`ED`).
- **Bold, Italic, Underline, Overline, Strikethrough:** in the text editor mark the words and use its buttons (or `Ctrl+B`, `Ctrl+I`, `Ctrl+U`). For whole texts, leaders and dimensions select them and use the buttons of the *Annotate → Text* panel, the Properties palette, or `BOLD`, `ITALIC`, `UNDERLINE`, `OVERLINE`, `STRIKETHROUGH`; a second time takes the look off. A text style can be bold and italic, too (`STYLE`).
- **Symbols (`SYMBOL`):** more than 500 signs in twelve kinds (drafting, geometric tolerance, mathematics, Greek, powers and fractions, arrows, units, money, shapes, marks, electrical, letters), found by name or number (`2205`). A click puts the sign where you write; when you write nothing, it is placed in the drawing. A pale sign is in no font of your computer.
- **Calculator (`QUICKCALC`, `CALCULATOR`):** normal and scientific, with memory and a list of what was calculated. It takes distances, angles, coordinates, lengths and areas from the drawing, and **Use it** puts the result on the command line or into the text. It can stay open while commands run. `CAL` calculates on the command line.
- **Text Tools:** `STYLE` (`ST`), `TEXTALIGN`, `TEXTFIT`, `ARCTEXT`, `TXT2MTXT`, `SPELL` (spell checker), `FIND` (find & replace), `SCALETEXT`, `JUSTIFYTEXT`.
- **Leaders:** `MLEADER` (`MLD`), `MLEADEREDIT`, `MLEADERALIGN`, `MLEADERCOLLECT`, `LEADER` (`LE`), `QLEADER`.
- **Tables & Fields:** `TABLE` (`TB`), `TABLEDIT`, `TABLEEXPORT` (CSV), `TINSERT` (a block in a cell), `MATCHCELL`, `FIELD`, `UPDATEFIELD` (dynamic drawing properties, date, filename, sheet fields).
- **GD&T:** `TOLERANCE` (`TOL` / feature control frames with symbols, datums, and material modifiers `Ⓜ`/`Ⓛ`/`Ⓡ`) and `DATUM` (`DATUMSYMBOL`).

---

## 8. Layers, Blocks, Attributes & External References

- **Layer Properties Manager (`LAYER` / `LA`):** Create, rename, set current, On/Off, Freeze, **VP Freeze**, Lock, Color (ACI 255 / true color), Linetype, Lineweight, **Transparency**, **Plot / No-Plot**, and Description.
- **Layer Commands:** `LAYOFF`, `LAYISO`, `LAYON`, `LAYMCUR`, `LAYLCK`, `LAYULK`, `LAYMCH`, `LAYMRG`, `LAYDEL`, `LAYWALK`, `LAYERTRANSLATOR`, `VPLAYER`, `SETBYLAYER`, `MATCHPROP` (`MA`).
- **Blocks & Attributes:**
  - `BLOCK` (`B`), `WBLOCK` (`W`), `INSERT` (`I`), `MINSERT`, `BEDIT` (`BE` — visual Block Editor tab), `BSAVEAS`, `BCLOSE`, `RESETBLOCK`.
  - `INSERT` puts the block exactly at a point that you type. A point that you click close to a line lines the block up with that line.
  - **Smart Blocks & Dynamic Parameters:** `BCONVERT` (detects & converts matching rotated copies), `BREPLACE`, `BPARAMETER2` (Polar/XY/Alignment/Lookup/Scale/Array parameters), `BCOUNT`, `COUNT` / `COUNTLIST`.
  - **Attributes:** `ATTDEF` (`ATT`), `EATTEDIT` (`ATE`), `ATTIPEDIT`, `BATTMAN` (`BMAN`), `BATTORDER`, `ATTREDEF`, `ATTDISP` (`Normal`/`ON`/`OFF`), `ATTOUT`, `ATTIN`, `ATTEXT`, `DATAEXTRACTION` (`EATTEXT`).
- **References & Underlays:** `XREF` (`XR`), `XBIND`, `BINDXREF`, `XOPEN`, `XCLIP`, `IMAGEATTACH`, `PDFUNDERLAY` (a PDF page as a picture behind the drawing, to scale), `PDFIMPORT` (`PDFATTACH`: lines and text of a PDF page).

---

## 9. Parametric Constraints & Parameters Manager

Available on the **Parametric** ribbon tab and command line:
- **Geometric Constraints:** `AUTOCONSTRAIN`, `GCCOINCIDENT`, `GCCOLLINEAR`, `GCCONCENTRIC`, `GCFIX`, `GCPARALLEL`, `GCPERPENDICULAR`, `GCHORIZONTAL`, `GCVERTICAL`, `GCTANGENT`, `GCSYMMETRIC`, `GCEQUAL`, `CONSTRAINTBAR`.
- **Dimensional Constraints & Equations:** `DCLINEAR`, `DCHORIZONTAL`, `DCVERTICAL`, `DCALIGNED`, `DCRADIUS`, `DCDIAMETER`, `DCANGULAR`, `DCDISPLAY`, `-PARAMETERS` / `PARAMETERS` manager, `DELCONSTRAINT`.

---

## 10. Paper Space Layouts, Viewports, Plotting & File Formats

- **Paper Space & Viewports:** Model & Layout tabs (`LAYOUT`), `MVIEW` (`MV` — move/resize viewports via grips, lock display, set exact scale like `1:10`, `1:100`), `VPORTS`, `VPLAYER` (per-viewport freeze), `VPSYNC`, `CHSPACE` (move entities between Model Space and active Layout), `PAGESETUP`, `TITLEBLOCK` (ISO A4–A0 title frames with editable attributes), **Sheet Set Manager** (`SHEETSET`).
- **Plotting & Publishing:** `PLOT` (`Ctrl+P` — ISO A4–A0 & ANSI A–E, Extents/Display/Window, exact scale or Fit, Monochrome & Lineweight toggles, live preview to vector PDF or printer), `PLOTSTYLE` (`.ctb` color-dependent plot styles), `PLOTSTAMP`, `EXPORTPDF`, `PUBLISH` (multi-sheet PDF).
- **File Formats & DWG Support:**
  - `.wcad.json`: Cadora native drawing project.
  - **DWG (`OPEN` / `SAVEDWG`):** Built-in `acad-ts` (MIT) DWG R2000–2018+ import & export works out of the box offline. Optional external converters (ODA File Converter or LibreDWG) can be configured via `DWGSETUP`.
  - **Save** writes a file in the version it had. *Save As* offers the others. Files in versions that Cadora cannot write become a newer one; the command line says which when you open the file.
  - **Damaged files:** Cadora says when a file is empty, cut off or partly unreadable, and opens what it could read. Compare with the original before you save over it.
  - **DXF:** DXF 2000 (`DXFIN`/`DXFOUT`) + legacy `DXFOUTR12`, plus `RECOVER` / damaged DXF/JSON guard rails.
  - **CAD / Vector / Image Export:** `STEPOUT` / `STEPIN`, `IGESOUT`, `STLOUT`, `OBJOUT`, `SVG`, `PNG`, `JPGOUT`, `PDF` vector import (`PDFIMPORT`), `PDF` to 2D and 3D in one click (`PDFTO3D`), a scan or photo to lines, arcs, circles and, where the views are clear, a solid (`TRACEIMAGE`), or read by an AI service of your choice (`AIDRAWING`).

---

## 11. 3D Solid, Surface & Mesh Modeling

Switch to the **3D Modeling** workspace (or choose a 3D view from the Orientation Cube / `-VIEW` / `VSCURRENT`):
- **3D Primitives:** `BOX`, `WEDGE`, `CYLINDER`, `CONE`, `SPHERE`, `TORUS`, `PYRAMID`.
- **Swept / Profile Solids:** `EXTRUDE` (`EXT`), `REVOLVE` (`REV`), `SWEEP`, `LOFT`, `HELIX`.
- **Threads (`THREAD`), one command for 3D and 2D:** metric coarse and fine, UNC, UNF, BSW and BSF, right- and left-hand. The window that opens has the standard, the size, the length and the look; the same settings are options on the command line. Sizes can be typed: `M10`, `M20x1`, `1/2-13 UNC`, `1/2 BSW`.
  - *3D, round rod or hole:* one click cuts the thread. Its size follows from the diameter unless you choose one; without a length the whole rod or hole is threaded, otherwise the end nearest to the click.
  - *3D, flat face:* choose the size and *rod* or *hole*, click the face, give the centre and the length: a stud or a drilled and tapped hole. In a free place a threaded rod is made.
  - *2D:* click a circle for the view from the end, or give the free end and the other end for the view from the side, with simplified lines or with its teeth. From the middle of the end line of a rod that is drawn already only the thread is added.
  - The thread stays in the feature history: its length can be changed and it can be switched off. `3DTO2D`, views and `FLATSHOT` draw it with thin lines and tell its size.
  - Check the sizes that matter against the edition of the standard you work to. Threads are made with their nominal size, without tolerance.
- **Letters on solids (`EMBOSS`, `ENGRAVE`):** type the letters (or press `Enter` and click a text of the drawing), click the place on a flat or round face and give the height or depth. The outline moves with the pointer; *Height*, *Rotation* and *Style* change the letters. All fonts, languages, symbols, bold and italic work. In a free place `EMBOSS` makes solid letters. The height can be changed later in the feature history.
- **Solid Booleans & Editing:** `UNION` (`UNI`), `SUBTRACT` (`SU`), `INTERSECT` (`IN`), `SLICE` (`SL` — executed on Rust worker thread in Desktop), `SHELL`, `FILLETEDGE`, `CHAMFEREDGE`, `SOLIDEDIT`.
- **3D Transforms:** `3DMOVE` (`3M`), `3DROTATE` (`3R`), `3DSCALE`, `MIRROR3D`, `3DARRAY` (`3A`).
- **Surfaces & NURBS:** `PLANESURF`, `SURFEXTRUDE`, `SURFREVOLVE`, `SURFLOFT`, `SURFOFFSET`, `CONVTOSURFACE`, `THICKEN`, `NURBSSURF`, `CONVTONURBS`, `CVEDIT`, `CVREBUILD`, `CVSHOW`, `CVHIDE`.
- **Mesh Modeling:** `MESH`, `MESHSMOOTH`, `MESHSMOOTHMORE`, `MESHSMOOTHLESS`, `MESHREFINE`, `MESHEXTRUDE`, `MESHCREASE`, `MESHUNCREASE`, `MESHMERGE`, `MESHCOLLAPSE`, `CONVTOSOLID`.
- **Views, Drawing Generation & Analysis:** `VSCURRENT` (`SHADE` — Wireframe, Hidden, Shaded, Shaded with edges, Conceptual, Realistic, Gray, X-Ray), `3DORBIT` (`3DO`), `CAMERA`, `LIGHT`, `MATERIALS`, `RENDER`, `RENDERENVIRONMENT`, `FLATSHOT`, `VIEWBASE`, `VIEWPROJ`, `VIEWSECTION`, `VIEWDETAIL`, `VIEWUPDATE`, `3DTO2D`, `MASSPROP` (volume, mass via `DENSITY`, centroid, inertia), `STLOUT`.

**From a PDF to 2D and 3D in one click (`PDFTO3D`):** open a PDF, drop it on the window, or press **PDF to 2D + 3D** (*Insert* tab, *Import* panel; in 3D the *Drawing* panel of the Home tab). The drawing on the page becomes editable 2D in real size, sorted into the layers *Outline*, *Hidden*, *Center*, *Hatching*, *Dimensions*, *Text* and *Sheet*. Beside it stands the 3D solid, on the layer *3D*. One `U` takes everything back. Hexagon heads of screws are read from the view of the end, or from the side view alone with a width such as *HEX 17 A/F*.
- **What becomes 3D:** turned parts (shafts, pins, sleeves, screws, bushes, also in section, also several parts in each other), with the holes, flats and hexagons that a view from the end shows; parts with a different shape at each end (a collar on one side, a flange on the other) when a section and a view from each end are drawn; parts with a front view and a top or side view level with it; flat parts with one view when the thickness is written (`5 mm THK`, `t = 5`); balls (`SØ40`). First and third angle are read from the projection symbol or from the words; without them the setting of the drawing counts.
- **Sizes:** the written sizes are used, also when the drawing is not to scale. What has no size is taken from the lines. The command line says which sizes were not used, and for parts with several views how many of the drawn lines the solid shows. **Always compare the solid with the drawing before you make the part.** A solid that shows less than 75% of the drawn lines is not placed, because it would be another part; you get the 2D and the reason.
- **Holes:** notes such as `4x Ø5.5 THRU, CSK Ø8 x 90°`, `6x Ø5.5 THRU, CBORE Ø9.5 x 5.5 DEEP` or `6x M3 x 6 DEEP, DRILL Ø2.5 x 8 DEEP ON Ø42 PCD` give the depth, the countersink, the counterbore and the bolt circle. A threaded hole is made with the size of its drill. When the depth of a hole or the shape of an end is not shown anywhere, the command line says what was taken.
- **What it cannot do:** scans and photos (only PDFs that a CAD program made have lines; for others it offers to trace the picture, see below), free-form surfaces, threads and gears (they stay plain cylinders), and details that are drawn only in an enlarged view. Where the 3D cannot be read you get the 2D, and `REBUILD` makes a solid from the views that you click.
- `PDFIMPORT` still imports a page as it is, with a scale and an insertion point of your choice.

**Check a drawing before the part is made (`DRAWCHECK`):** press **Check Drawing** (*Insert* tab, *Import* panel; in 3D the *Drawing* panel of the Home tab). A window lists what does not fit together. Click a line of the list to see the place in the drawing.
- **Not to scale:** a size is written otherwise than it is drawn. *Redraw* moves the lines to the written size; other sizes that are right stay right, and arrows, hatching and texts go along. *Write …* changes the number instead. *Redraw all sizes* puts every view right in one step.
- **Contradictions:** a chain and its total, across flats and across corners of a hexagon or bi-hex, a circle of the view from the end that the side view does not have.
- **Name and shape:** the text says *bi-hex*, *hexagon*, *square* or *octagon* and the figure is another one. *A* keeps the figure, *B* draws the one that is written.
- **Missing:** a circle or overall length without a size, a nominal diameter without tolerance or fit. *Mark red* puts a red frame and note on the layer *Check*; *Clear marks* removes them.
- *Ignore* hides a point; it is remembered in the drawing. Nothing is changed before you press a button, and `U` takes each change back. Objects on locked layers are left alone.
- **Make 3D (`DRAWING3D`)** builds the solid from the drawing as it is now. It needs the same views as `PDFTO3D`.
- What only the designer knows, such as the kind of fit or which of two contradicting sizes is right, the program cannot decide: it asks. It does not check strength, material or manufacture. Views inside blocks are compared but have to be exploded before they can be redrawn.

**From a scan or a photo to a drawing (`TRACEIMAGE`, also `AUTOTRACE`):** press **Trace Picture** (*Insert* tab, *Import* panel), drop a picture on the window, or select a picture that is already in the drawing and start the command. A PDF whose page is only a picture works too.
1. The lines, arcs and circles of the picture are drawn over it and sorted into the layers *Outline*, *Thin lines*, *Hidden*, *Center*, *Hatching*, *Dimensions* and *Letters (traced)*. The picture stays under them, faded, on the layer *Picture*; switch it off when you no longer need it.
2. **The real size.** Cadora reads the numbers at the dimension lines, on your computer, without internet. When enough of them agree with one size, the command line says so ("11 of 12 agree") and **Enter** (*Numbers*) takes it. Otherwise select one line, arc or circle whose real size you know (or *Points*) and type that size. **Yes** at the next question makes sizes even where the picture is exact enough (12.98 becomes 13); **Step** takes a step of your own, such as 0.5; **No** leaves everything as traced. *Keep* keeps the size of the paper.
3. The dimension lines of the picture become real dimensions on the layer *Dimensions*. **Each one is measured between the lines and compared with the number written at it.** Where both agree, the lines are set exactly to the number. Where they differ, the dimension is red and shows both, such as `25.2 (30?)`: either the drawing is not true to scale, and then the written number counts, or the number was read wrongly. The command line lists them and says at how many no number could be read. Switch the layer *Dimensions* off to see the numbers of the picture.
   - **Not to scale?** On many sheets only the numbers were changed, not the lines. The command line then says *This drawing is not to scale*, and every dimension shows the number that is written there, as text. Red with a question mark (`244 ±1 ?`) means that it was not clear, red without one that it is only the length of the line. Do not measure in such a drawing: draw it anew with these sizes. No 3D part is offered.
4. Look at the other red places: frames on the layer *Check* show ink without a line, red lines are doubtful. Correct them with the usual commands, then switch the layer off.
5. **The 3D part.** When the views can be understood, Cadora asks *Make the 3D part from these views?* **Yes** puts the solid beside the views, on the layer *3D*, and says how many of the traced lines it shows. When that is not nearly all of them, something is missing or wrong in it. Where a written number and the length of its line differ, the part is made with the number and the command line names both: check these first. When a diameter of the drawing would be missing in the part, or the part shows less than 75% of the lines, no part is made. The command line says why; then use `EXTRUDE`, `REVOLVE` or `REBUILD`, or `AIDRAWING` (below).
6. Add what is missing with the dimension commands (tolerances, threads, angles, notes, sizes that were not recognised).
- **What works best:** a flat scan with 300 dpi. 200 dpi is good, below 150 dpi thin lines and small holes suffer. Choose grey or colour at the scanner; black and white needs 300 dpi and shows fewer of the arrow heads. A picture from a chat or a screenshot is usually too small for its numbers: they should be at least 20 points high. A photo should show the whole sheet from as straight above as possible, in even light; it is set straight by its level and upright lines and its circles, but the lens still bends long lines a little.
- **Leave out what is not the drawing** (the table, the edge of the sheet, a second drawing): attach the picture with `IMAGEATTACH`, cut it with `IMAGECLIP`, select it and start `TRACEIMAGE`. Only the visible part is traced.
- **No dimensions were placed?** Then the real size was not known and the numbers could not be read (give one size at step 2), or the arrows are too small in the picture to be recognised.
- **What it cannot do:** it reads only the numbers at dimension lines, no notes or tables, and small or blurred numbers may be read wrongly or not at all. Letters that touch a line may leave short stray lines. Free curves become arcs and lines. Filled areas are left out, and the command line says so. **A trace is never more exact than the picture: check every size against the numbers on the drawing before you make the part.**

**Let an AI service read the drawing (`AIDRAWING`, also `AIREAD`, `DRAWINGTO3D`), optional:** press **AI Reads Drawing** (*Insert* tab, *Import* panel) and choose a scan, a photo or a PDF whose page is a picture. It is meant for drawings that `TRACEIMAGE` cannot turn into 3D by itself.
1. **Set it up once** with `AISETUP`: choose a provider and enter an API key of your own. The provider bills you for each drawing. A model on your own computer (Ollama, LM Studio) works too if it can look at pictures; then the picture does not leave the computer.
2. Cadora says where the picture would go and asks *Send this picture?* **every time**; Enter means **No**. The **whole** picture is sent, with the title block and the notes. Do not send drawings that you are not allowed to pass on. In company mode nothing is sent to a hosted service.
3. The answer is a list of simple shapes with their sizes. Cadora checks it, builds the solid, and compares it with the lines and numbers that it traced and read itself. The command line lists what differs, what the service was not sure of, and the notes on the drawing.
4. *Keep it?* **Both** keeps the solid and makes a dimensioned 2D sheet from it (`3DTO2D`), **Solid** keeps only the solid, **No** removes it.
- **What it uses:** the command line shows the tokens of each drawing (*Tokens used: … sent, … received*). A sharp A4 scan is sent as one picture of the whole sheet and four enlarged quarters, a small picture only once. Set a spending limit at your provider. `TRACEIMAGE` and `PDFTO3D` use no tokens at all.
- **It is a proposal. An AI can misread a number or miss a feature: check every size against the drawing before you make the part.** Threads are plain holes and cylinders; free-form surfaces and gears are not made.

**A dimensioned drawing in one click (`3DTO2D`):** press **3D to 2D Drawing** in the *Drawing* panel of the 3D Home tab (also in the *Layout* and *Output* tabs), or type `3DTO2D`. A new layout is made with the views, a title block, centre lines, a 3D picture and all dimensions. Select solids first to draw only those; otherwise all visible solids are drawn.
- Turned parts with a bore, and sets of solids inside each other on one axis, are shown as a hatched section with an end view. Other parts get a front, a plan and a side view.
- The projection (first or third angle) is the one set in the options.
- After you change the solids, `VIEWUPDATE` measures them again. Dimensions you moved or toleranced, and everything you added, are kept.
- Geometrical tolerances are proposed for a single solid: datum letters, flatness, perpendicularity, run-out and the position of holes. The sizes that locate those holes are framed, because they are exact sizes. The values come from the tables of ISO 2768 (class H, K or L); for the position of holes twice the linear tolerance of ISO 2768-1 is taken. **They are proposals: check every value against the function of the part.** `GDTCLASS` changes the class, or leaves them out with *None*, and renews the sheet that is shown.
- `VIEWUPDATE` keeps tolerances you changed or moved, and does not bring back those you erased. A position frame does not move along when you move the note of its hole.
- Tolerances of sizes, surface finish, threads and materials are not part of a solid, so add them yourself. Free-form surfaces get their overall sizes only, and the command says so. Check the sheet before you release it.

**Typing while selecting objects:** `L` takes the object made last, `P` the objects of the previous command, `ALL` everything.

---

## 12. Fastener & Tool Library, Gear Generator & Disciplines

- **Fastener & Tool Library (`FASTLIB`):** Parametric 2D & 3D solid parts for metric (M1.6–M36) & inch UNC/UNF (#4–1"), Bolts & Screws (17 heads, 8 drives), Nuts, Washers, Rivets (ISO & MS forms), Aerospace (Hi-Lok pins, lockbolts, AN/NAS styles), Automotive wheel/banjo/U-bolts, Dowel/Clevis/Cotter/Retaining rings, Coil/Key inserts, plus Cold-Forming Tooling (`HEADDIE`, `HEADPUNCH`, `EXTDIE`, `KOPIN`, `UPSETPLAN`). Supports Batch grid placement, Place on Sheet, editable size tables, and `cad.part(...)` / `cad.part3d(...)` script generation.
- **Forming Studio (`FORMINGSTUDIO`):** estimates cold heading, upsetting and forward extrusion in up to five stages: load, energy, die pressure, press use, buckling. Enter the length that is really deformed (for a head: only the part of the wire that becomes the head). The hardness from earlier stages is carried on; tick *Annealed before this stage* if the part is annealed in between. For an alloy that is not in the list, open *Own material* on page 2 and enter the certificate, a test curve (CSV) or K and n. The loads of heading and upsetting are for open flat dies: filling a closed cavity needs more. Give the length of a shank that is held in the die, so that it is not upset. To press the blows of a headed part by calculation, use *Auto Stages*: it works with Cadora's own solver, nothing else has to be installed. Pages 5 to 7 list defects and tool life; *OPEN* means not looked at. How to use it and what it cannot do: `docs/FORMING-STUDIO.md`. What was checked: `docs/FEA-VALIDATION.md`. The results are estimates: prove tools and press with a trial.
- **Choose a fastener (`FASTENERSTAGE`, *Choose a Fastener* on the ribbon):** the same as Auto stages, without a file. Twenty kinds of heads for cars and aircraft are shown as pictures: hexagon, flange, 12-point, six-lobe, socket cap, low, button, collar, countersunk 90° and 100°, raised, pan, cheese, truss, round, square, pins and solid rivets.
  1. Choose *Automotive* or *Aerospace*, then size, length, thread length (0: up to the head), drive and wire.
  2. Click a picture. Wire, blows, tools and the three sheets are made at once, then every blow is pressed by calculation.
  3. Another size? Change it in the list and click the picture again. Every size can also be changed in the fields below the list.
  - **Check the sizes.** Thread, spanner and key widths are the usual ones. Head diameter, height, flange and socket depth follow from the diameter by proportions of Cadora; they are not taken from a standard. Your customer's drawing decides.
  - Six-lobe and cross drives are drawn and pressed as a round pin of about the same section; external six-lobe and square heads as a round head of the same section. The window says so.
  - Not in the list yet: set screws, studs, T-heads, square necks, wheel bolts with a cone or ball seat, blind rivets and lockbolts.
- **Auto stages (`AUTOSTAGE`, *Auto Stages* on the ribbon):** from the finished part to the forging sequence.
  1. Press **Open STEP or PDF…** and choose the finished part: a STEP file, or a PDF drawing from a CAD program with a side view of the screw. Or select a solid first and start `AUTOSTAGE`.
  2. Cadora reads head, flange, shank steps, undercut, recess and thread and shows them on a card. **Compare every line of it with your drawing.** A thread that is only modelled plain is asked about; material and thread are taken from the texts of a PDF when they stand there.
  3. With *draw and press by itself* ticked, three sheets are drawn, one below the other: **Forging sequence** (every station with its sizes), **Tools in the press**, and **Tool drawings**. Then every blow is pressed by Cadora's own solver and its load is written on the sheets. After the blows the window shows the stress in the punches and extrusion dies, the spring back of the head and folds of the surface, each with PASS, WARN, RISK or OPEN; the limits are assumed values (see `FORMING-STUDIO.md`). Without the tick the buttons below the table do each step alone (*Draw Stages in 2D*, *Draw Press Layout*, *Draw Tools in 2D*, *Press the head*).
     Below that, *Weak places* lists where tools and part give up first, when the stress grows in the stroke, and which change makes the tool last longer.
     *Extrusion* chooses between open extrusion (wire free above the die, up to about 25 % reduction) and trap extrusion (the whole wire held in the die, for more). Leave it on *Automatic* if you are not sure.
     *Die half angle*, *Land*, *Relief / side*, *R bore to cone* and *R cone to land* give the extrusion die your sizes; leave a field empty and Cadora chooses it (15°, 0.15 times the exit, 0.1, a tenth of the bore, a tenth of the exit). *Own wire Ø* is the wire you have, *Steps* the number of dies for one thinner diameter. Change one value, press again and compare load, stress and wear.
     Long free wire that bends in the first cone blow: tick *sliding cone punch (spring)*. A sleeve then holds the wire on the die while a pin drives it in; after the calculation the report names preload, rate and way of the spring, and the sheets show sleeve, pin and spring.
  4. **Save sheets as PDF** makes one page of each sheet. Drawing a sheet a second time replaces it. One `U` takes a drawing step back.
  - **It plans** headed parts in cold metal: round or hexagon head, with or without flange, shank with several diameters, extrusions, up to three head blows. **It does not plan yet** nuts, sleeves and other hollow parts, washers, plain pins, twelve-point heads and heads that are not round about the axis; then it says why. A recess gets a station of its own, and this blow is pressed by calculation too. For a flat head with a socket the blow before it makes a pre-head: a little thinner than the finished head, with a chamfer, so that it goes into the next die and leaves room for the metal that the pin drives up.
  - **Heads with a socket, step by step:**
    1. *Preform:* the head is pressed in a pocket of the die insert, a little narrower than the finished head. A hexagon or six-lobe gets a shallow cone in the middle (*GUIDE DENT* on the sheet), which leads the pin to the centre.
    2. *Socket:* the head stands in its own die (*Socket die*) up to its top, and the body of the punch runs in the same pocket. For a straight head the insert is split at the floor of the pocket: the head pocket goes through the upper piece, the bore of the shank through the lower one.
    3. *Does the socket fit?* `Thin head` gives the thickness that is left between the corners of the socket and the outside; below 0.12 of the shank diameter it is a risk, by a rule of thumb. `The recess does not fit` means that it breaks through, and no blow is calculated: make it smaller or less deep.
    4. *Is the socket full?* Turn the pressed part to its cut in the last step and look at the upper edge of the socket. Cadora stops the pin a little early, so that the pin is not overloaded when the wire brings more metal. The edge then opens like a funnel, and the full width across flats begins only below it. `Check the limits` does not judge this yet. A punch that stops later fills the edge better, but needs a closer tolerance of wire Ø and cut length, and the pin carries more.
  - **Warm forging:** the sequence sheet names the temperature of the metal. The sizes on the sheets are those of the cold part and of the tools as calculated; the growth of hot metal and hot tools has to be allowed for by the tool maker.
  - Closing the window stops a calculation that is running. The sheets stay in the drawing.
- **The picture of the pressed part:** drag to turn, wheel to zoom, slider or `Play` for the steps. `Look` chooses steel with the result on the cut, steel only, result all over, or a simple picture. `with punch and die` shows the tools round the part. Look at the corners of a hexagon in the **last** step: before the end of the blow they are still filling.
- **First time right (`Check the limits`, in Auto Stages and Part to forge):** before tools are ordered, see whether they still work with other wire and other friction.
  1. Press the plan once (*Press the head*) and look at its warnings.
  2. Type the lowest and the highest tensile strength from your wire certificates, in MPa. Without them the answer is always *NOT RELEASED*.
  3. Set friction from and to (without your values the check takes 0.7 and 1.5 times the friction of the plan), wire Ø, cut length and head tolerance if you know them; grey figures are usual values.
  4. Click `Check the limits` and wait some minutes. The same tools are pressed five times.
  5. *NOT RELEASED*: read *What stands against it*, change the plan (more steps, another wire, angle, radius, better coating) and check again, or let Cadora look (next point). *READY FOR A TRIAL*: make one trial, measure the loads and sizes and compare them. The sheets carry the same words.
- **Let Cadora look for a plan (`Find a plan that holds`, beside `Check the limits`):**
  1. Fill in the range of your wire as above and click `Find a plan that holds`. It takes several minutes, for a hexagon with flange up to half an hour or more; `Cancel` stops it.
  2. Cadora presses three cases, changes what did not hold, and presses again. The list shows every change. When three cases hold, the other two are pressed too.
  3. *Found*: click `Use this plan`. The tools, sheets and the check follow. `Back to my plan before the search` undoes it, `Back to the rules` removes only the special settings.
  4. *No plan was found*: the best one is offered with what is still open. What usually helps then is a closer tolerance of wire Ø and cut length, softer wire, or a wider tolerance of the head.
  - Give your wire under *Own wire Ø* when it must stay. The part, its material and the press are never changed.

- **Part to forge (`PARTTOFORGE`):** the same window with sizes typed by hand. Type a thread such as M8 to get the diameter for rolling, click a row to take another wire, *Draw Tools in 2D* for the tools of every station, *Press the head* (no other program needed) to see how the head fills. A wire that would need more than about 2200 MPa on an extrusion punch is marked as a risk. It proposes wire, blank length, stages and die ring for a headed part, worked out with the same formulas as Forming Studio. It is a proposal to start from, not a checked design: open it in Forming Studio and prove it with a trial.
- **Gear Generator (`GEAR`):** Spur, helical, internal, rack, gear pair, bevel, worm, and sprocket profiles.
- **Disciplines Ribbon Tab:** Quick mechanical (`WELDSYM`, GD&T), electrical (`WIRE`, `WIRENUM`), and civil/survey drafting tools.

---

## 13. Productivity, Collaboration, AI Assistant, T2D & LISP

- **Quick Measure (`QUICKMEASURE` / `QM`):** Hover anywhere to see real-time X/Y distances to nearby geometry, 90° corner indicators, segment lengths/angles, and circle/arc radii/diameters.
- **DWG Compare (`DWGCOMPARE`):** Visually diffs two open drawings in red/green/gray.
- **Trace Review (`TRACE` / `TRACECLOSE`):** Draw non-destructive review markups on a translucent overlay layer.
- **Activity Insights (`ACTIVITYINSIGHTS`):** Filterable log of edits, commands, saves, and sessions.
- **CAD Standards (`STDCHECK`, `LAYERTRANSLATOR`):** Check drawings against layer/style standards and batch-map layers.
- **Text to Drawing (`TEXT2DWG` / `T2D`):** Generate geometry, dimensions, hatches, and multi-part assemblies from natural-language descriptions (powered by Cadora's deterministic T2D DSL + Rust engine on desktop) and refine interactively.
- **AI Assistant (`AI`, `AISETUP`):** Local zero-token command help (`help-index`), BOM/entity queries, selection filters (`SELECT ...`), and optional BYOK / local Ollama/LM Studio assistance (`AI-SETUP.md`).
- **Markup Import (`MARKUPIMPORT`):** Overlay photographed/scanned redlines onto layer `MARKUP`.
- **LISP & Scripting:** `APPLOAD`, `VLISP` (`vl-load-com` / `vlax` shims & startup suite), `SCRIPT`, `AUTOMATION` (`.scr` & JavaScript `cad.*` API), `ACTRECORD`/`ACTSTOP`, `ALIASEDIT`, and extensible plugin API (`PLUGINS.md`).

---

## 14. Autosave, Crash Recovery & Storage

- **Desktop App:** Unsaved drawings are automatically backed up every 60 seconds to your native application data folder (`backups/<session>/`) and offered for recovery if the app ever closes unexpectedly. Desktop skips large WebView `localStorage` drawing writes so `localStorage` never fills up.
- **Browser Mode:** Settings save synchronously to `localStorage`; active drawing recovery debounces to `localStorage` and **automatically spills large drawings (>5 MB) over to `IndexedDB` (`webcad_autosave_db`)** so you never hit `"browser storage is full"` quota errors on big files.

---

## 15. Keyboard Shortcuts & Complete Reference Tips

| Shortcut / Input | Action |
|---|---|
| `F1` | Command list in Command History (`HELP`) |
| `F2` | Expand / collapse Command History (`TEXTSCR` / `GRAPHSCR`) |
| `F3` / `F7` / `F8` / `F9` / `F10` / `F11` / `F12` | Toggle `OSNAP` / `GRID` / `ORTHO` / `SNAP` / `POLAR` / `OTRACK` / `DYN` |
| `Ctrl+N` / `Ctrl+O` / `Ctrl+S` / `Ctrl+Shift+S` / `Ctrl+P` | New / Open / Save / Save As / Plot |
| `Ctrl+Z` / `Ctrl+Y` | Undo (up to 200 steps) / Redo |
| `Ctrl+C` / `Ctrl+X` / `Ctrl+V` / `Ctrl+A` | Copy / Cut / Paste / Select All |
| `Ctrl+1` / `Ctrl+9` / `Ctrl+0` | Properties Palette / Command Line / Clean Screen |
| `Ctrl+Tab` / `Ctrl+W` | Next Drawing Tab / Close Current Tab |
| `Enter` / `Space` / Right-click | Confirm option or repeat last command |
| `Esc` | Cancel active command / clear selection or `AD` temporary overlays |
| `Mouse Wheel` / `Middle Drag` / `Middle Double-Click` | Zoom / Pan / Zoom Extents |
| `Shift + Middle Drag` | 3D Orbit |

Type **`HELP`** (`?`) in the command line or open the interactive **User Guide (`USERGUIDE`)** in Cadora to search all **400+ commands and aliases** offline.
