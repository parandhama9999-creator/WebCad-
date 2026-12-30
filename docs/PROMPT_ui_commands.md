# Prompt: extend Cadora's UI and commands toward a modern professional-CAD workflow (clean-room)

You are a senior CAD / web-front-end engineer. Work in the repository `parandhama9999-creator/WebCad-` (a web app plus a Tauri desktop app called **Cadora by Parandama Systems**). Read the repo first (`webcad/index.html`, `webcad/js/ui.js`, `app.js`, `commands.js`, `cadora-*.js`, `view3d.js`, `solids.js`, `kernel.js`, `webcad/tests/`).

## 0. Hard legal rules (this product is sold commercially)
1. Everything must be **original**. Never copy or paraphrase proprietary code, icons, artwork, screenshots, sample drawings, help text, marketing wording or file formats' proprietary parts from Autodesk, AutoCAD, SolidWorks, Dassault or anyone else.
2. Do not use their logos or product names in the UI, icons, installer or marketing text. A neutral statement such as "opens and saves DXF/DWG files" is fine. Generic CAD words (Line, Circle, Extrude, Fillet, Layer, Viewport…) and published DXF group codes are fine.
3. Make your own SVG icons, your own labels and your own tooltips. Layout conventions (ribbon tabs, command line, navigation bar, a cube-shaped view widget) are generic UI ideas and may be used.
4. Only use open-source libraries whose licences allow commercial use (MIT/BSD/Apache-2.0/MPL), and list them in a third-party notice. No GPL/AGPL code is allowed in the shipped app.
5. Never commit secrets or personal data. Do not touch the licence design.

## 1. Goal
Make the 2D and 3D interface and the command set feel like a current professional drafting + 3D package, so a user coming from such a tool is productive immediately. Keep command names and aliases familiar (LINE/L, CIRCLE/C, TRIM/TR, EXTRUDE/EXT, UCS, VPOINT, SHADEMODE…).

## 2. Work packages (do them in order, one commit per package, each with tests)

### A. Interface
1. **Ribbon**: tabs Home, Insert, Annotate, Parametric, View, Manage, Output, Collaborate (+ 3D workspace: Solid, Surface, Mesh, Visualize). Panels with large/small buttons, split buttons with a drop-down, panel flyouts ("slide-out"), pin/unpin, minimise cycle (full → tabs+panel titles → tabs → off), contextual tabs that appear when an object type is selected (e.g. "Array", "Hatch editor", "Text editor").
2. **Quick Access toolbar + application menu + search box** (command search with keyword aliases).
3. **Drawing tabs** with "+" new tab, close, right-click menu, Start page with recent files.
4. **Command line**: dynamic prompt near the cursor (dynamic input with editable fields: length, angle, Tab to switch field), autocomplete list with aliases, command history with F2 expand, right-click → recent commands, option click-able in the prompt.
5. **Status bar**: coordinates, MODEL/paper toggle, grid, snap, ortho, polar, object snap (with flyout of snap modes), 3D object snap, object snap tracking, dynamic UCS, dynamic input, lineweight, transparency, selection cycling, annotation scale, workspace switch, units, customisation (choose which items show), full-screen / clean-screen.
6. **Viewport controls** (top-left labels): `[-] [view] [visual style]` each opens a menu (done already for 3D; verify and polish).
7. **Navigation bar**: Pan, Zoom (flyout: Extents, Window, Previous, Realtime, In/Out), Orbit (flyout: Orbit, Free orbit, Continuous orbit), Walk/Fly, a **navigation wheel** (full navigation wheel with Zoom / Orbit / Pan / Rewind / Center / Look / Up-Down tools) and a view-history "rewind" strip with thumbnails.
8. **Orientation cube**: faces, edges, corners, hover highlight, home, roll arrows, compass, WCS menu, settings dialog (done – verify).
9. **Palettes** (dockable, auto-hide, transparency): Properties, Layers (layer manager with filters, states, freeze/lock/colour/linetype/lineweight, new-in-viewport), Block palette (current drawing / recent / library), Tool palettes, Sheet set manager, Markup set manager, External references, Design centre equivalent, Quick-calc.
10. **Dark and light themes**, high-DPI scaling, keyboard shortcuts file (editable), customisable workspaces saved per user.
11. **Selection**: window/crossing/fence/lasso (click-drag direction decides), Quick Select, Select Similar, Select Filter, selection preview highlight, grips with multifunctional grip menus (stretch/add vertex/convert to arc…), "pick first" and "implied windowing".

### B. 2D commands (check each one exists and behaves with all options; add what is missing)
Draw: LINE, XLINE, RAY, PLINE, POLYGON, RECTANG, ARC (all 11 methods), CIRCLE (6 methods), DONUT, ELLIPSE (+ arc), SPLINE (fit/CV), REVCLOUD, WIPEOUT, POINT, DIVIDE, MEASURE, HATCH/GRADIENT/BOUNDARY/REGION, TABLE, MTEXT/TEXT, MLINE, MLEADER, SKETCH, HELIX.
Modify: MOVE, COPY, ROTATE, SCALE, MIRROR, STRETCH, TRIM, EXTEND, FILLET, CHAMFER, BLEND, OFFSET, ARRAY (rect/polar/path, associative), BREAK, JOIN, EXPLODE, LENGTHEN, ALIGN, PEDIT, SPLINEDIT, MATCHPROP, OVERKILL, SCALETEXT, JUSTIFYTEXT, FLATTEN, DRAWORDER, GROUP, ERASE, OOPS, UNDO/REDO, FILTER, QSELECT.
Annotate: DIM (smart), DIMLINEAR, DIMALIGNED, DIMANGULAR, DIMARC, DIMRADIUS, DIMDIAMETER, DIMJOGGED, DIMORDINATE, DIMBASELINE, DIMCONTINUE, DIMSPACE, DIMBREAK, DIMEDIT, TOLERANCE, MLEADER styles, TEXT/DIM/TABLE styles, annotative scaling (CANNOSCALE, annotative objects with several scale representations).
Blocks/refs: BLOCK, INSERT, WBLOCK, BEDIT (dynamic blocks: parameters + actions), ATTDEF/ATTEDIT/EATTEDIT/ATTSYNC, XREF attach/detach/bind/clip, IMAGEATTACH, PDFATTACH, OLE where possible.
Inquiry/utility: DIST, AREA, ID, LIST, MASSPROP, CAL, QUICKCALC, PURGE, AUDIT, RECOVER, UNITS, LIMITS, TIME, STATUS, SETVAR/system-variable table.
Layouts: MVIEW, VPORTS, MVSETUP, VPCLIP, LAYOUT, PAGESETUP, PLOT (full-screen preview, scale, plot-style tables CTB/STB, PDF/DWF-less export), PUBLISH, ETRANSMIT-like packaging.

### C. 3D commands
Solids: BOX, CYLINDER, CONE, SPHERE, PYRAMID, WEDGE, TORUS, POLYSOLID, EXTRUDE (taper/direction/path), REVOLVE, SWEEP (twist/scale), LOFT (guides/path), PRESSPULL, THICKEN, UNION/SUBTRACT/INTERSECT, SLICE, INTERFERE, SECTIONPLANE (+ live section, generate 2D/3D section), SOLIDEDIT (faces: extrude, move, rotate, offset, taper, delete, copy, colour; edges: copy, colour, imprint; body: separate, shell, clean, check), FILLETEDGE, CHAMFEREDGE, SHELL, 3DMOVE/3DROTATE/3DSCALE gizmos, 3DALIGN, ALIGN, 3DMIRROR, 3DARRAY, SUBTRACT, CONVTOSOLID/CONVTOSURFACE, FLATSHOT, SOLVIEW/SOLDRAW/SOLPROF-style drawing views (VIEWBASE, VIEWPROJ, VIEWSECTION, VIEWDETAIL, VIEWUPDATE).
Surfaces: PLANESURF, SURFEXTRUDE, SURFREVOLVE, SURFSWEEP, SURFLOFT, SURFBLEND, SURFPATCH, SURFNETWORK, SURFOFFSET, SURFFILLET, SURFTRIM/UNTRIM, SURFEXTEND, SURFSCULPT, NURBS surfaces with control-vertex editing. (These need real NURBS math – use an open-source kernel such as OpenCascade.js, which is already loaded, instead of meshes.)
Meshes: MESH primitives, MESHSMOOTH/MORE/LESS, MESHREFINE, MESHCREASE, MESHEXTRUDE, MESHSPLIT, MESHMERGE, CONVTOSOLID.
Coordinate system: UCS with every option (Face, Object, View, X/Y/Z, ZAxis, 3-point, Named, Previous, World), dynamic UCS while drawing on faces, UCS icon at origin/corner, UCSMAN dialog.
View: VPOINT, DVIEW, 3DORBIT/CONSTRAINEDORBIT/CONTINUOUSORBIT, 3DWALK/3DFLY with real-time keyboard + mouse, ORBIT pivot, VIEW (named, preset), PLAN, PERSPECTIVE, CAMERA (named cameras with lens and clipping), SHOWMOTION-like animation, VISUALSTYLES manager (create/edit styles: face style, lighting, colour, edge modifiers, opacity, shadows), RENDER (path-traced or raster with shadows, materials, environment, exposure), LIGHT (point/spot/distant/sun/web), MATERIALS browser/editor.
Analysis: MASSPROP, INTERFERE, CURVATURE/ZEBRA/DRAFT analysis, SOLIDCHECK.

### D. Quality bar
- Every command needs: prompt text with options in `[A/B/C] <default>`, keyboard shortcut alias, tooltip, undo/redo support, preview/rubber-band, ESC cancel, cursor feedback, and a unit test (headless browser tests under `webcad/tests/browser`, pure-logic tests under `webcad/tests`).
- Performance: 100 000 entities must pan/zoom at ≥ 30 fps; use spatial indices and batched drawing.
- File fidelity: round-trip DXF (R12→latest) and DWG import/export of every supported entity; add regression files made by yourself (never use third-party drawings).
- Accessibility: all ribbon buttons keyboard-reachable; tooltips with name, description and command.
- Documentation: update `CHANGELOG.md` (brand-neutral wording), in-app help index (`node webcad/js/assistant/gen-help-index.js`), and a "Command reference" page generated from the command table.

## 3. Process
1. Start with a gap analysis: write `docs/gap-analysis.md` listing, per command/UI element above, status (missing / partial / done) by actually running it in the app (Playwright + chromium; `WebCAD.submit('CMD')` drives a command).
2. Fix gaps by priority: things used every day first (selection, snaps, TRIM/EXTEND/FILLET/OFFSET/ARRAY, dimensions, layers, plot), then 3D.
3. Never claim a command works without a test that runs it. Report honestly what is approximate (for example mesh-based instead of exact NURBS).
4. Keep each version small; bump the version in `webcad/index.html`, `webcad-desktop/package.json`, `webcad-desktop/src-tauri/{Cargo.toml,tauri.conf.json}` and add a changelog entry. All existing tests (`.github/workflows/check.yml`) must stay green.
5. Reply to the product owner in Telugu with short status lines; English technical terms are fine.
