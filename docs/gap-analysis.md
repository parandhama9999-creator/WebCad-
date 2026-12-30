# Gap analysis: professional drafting + 3D workflow

How this was measured (2026-12-21, versions up to v1.2.107):

- **Command coverage** was measured by loading the shipped script bundle (`webcad/index.html` order,
  `app.js` + `ui.js` included) in a Node VM with browser stubs and reading the live command table:
  `Commands.defs`, `Commands.aliases` and the `IMMEDIATE` table. Counts: **509 command generators,
  246 aliases, 98 immediate commands**. A command counts as *present* when its name (or an alias
  resolving to it) is registered.
- **Behaviour depth** is only claimed where an automated test runs the command (Node tests under
  `webcad/tests` or Playwright tests under `webcad/tests/browser`). Registered but untested commands
  are marked *present* here, not *done*.
- **UI items** were checked against `index.html` element ids and `ui.js`/`app.js` source (ribbon model,
  palettes, status toggles, view controls). Browser-only behaviour is verified by the Playwright suite
  in CI (`webcad/tests/browser`), since Chromium is not available on this machine.

Status legend: **done** = implemented and covered by a test; **present** = implemented, test coverage
partial; **partial** = some of the required behaviour exists; **missing** = not found.

## A. Interface

| Item | Status | Evidence / gap |
|---|---|---|
| Ribbon core tabs Home, Insert, Annotate, Parametric, View, Manage, Output, Collaborate | done | `ui.js` RIBBON model; `autocad-parity.test.js` checks the order |
| 3D workspace tabs Solid, Surface, Mesh, Visualize | done | `ui.js` RIBBON |
| Ribbon split buttons and drop-downs | present | `split:` entries in `ui.js` (e.g. Rectangle, Block) |
| Panel flyouts ("slide-out") | missing | no flyout model in `ui.js` |
| Panel pin/unpin | missing | no pin state |
| Ribbon minimise cycle (full → titles → tabs → off) | done | `#ribbonMin` 4-state cycle; `ribbon-min.test.js` (v1.2.117) |
| Contextual tabs on selection | partial | hatch creation/editor panel only |
| Quick Access toolbar | present | `#qat` |
| Application menu | present | `#appMenu` |
| Command search box with keyword aliases | present | `#search`, `#searchResults` |
| Drawing tabs, "+", close, Start page | present | `#fileTabs`, `#fileTabNew`, `#startOverlay` |
| Command line: autocomplete with aliases | present | `#acList` |
| Command line: history, F2 expand, recent commands | present | `#cmdHistory`, `#cmdHistToggle`, `#cmdRecent` |
| Command line: clickable option links | present | `prompt-links.test.js` |
| Dynamic input with editable fields and Tab between length/angle | partial | `S.dyn`, `dynPointer`, `dynDim`, `dynPrompts`; no Tab field switching |
| Status bar toggles (grid, snap, ortho, polar, osnap, otrack, dyn, lwt, …) | present | `S` flags in `app.js`; flyout snap modes in `osnapModes` |
| Status bar: selection cycling, annotation scale, workspace, units, clean screen | present | commands `SELECTIONCYCLING`, `CANNOSCALE`, `WORKSPACE`, `UNITS`, Ctrl+0 |
| Status bar customisation | partial | `DEFAULT_TRUE_BOOL` list, no picker UI |
| Viewport controls `[-] [view] [style]` | present | `#vpLabel`; `vp-label-menus.test.js` (3D) |
| Navigation bar: Pan, Zoom, Orbit, Walk/Fly | present | `#navbar` |
| Navigation wheel | present | `STEERINGWHEEL` (v1.2.112): wheel with Zoom / Orbit / Pan / Rewind wedges |
| View history "rewind" strip with thumbnails | partial | Rewind wedge of the navigation wheel; no thumbnail strip |
| Orientation cube faces/edges/corners, home, compass, settings | done | `#viewcube`; `viewcube.test.js` |
| Palettes Properties, Layers | present | `#palProps`, `#palLayers` |
| Block palette / Design centre / Xref palette | partial | block and xref commands exist; no dockable palette |
| Tool palettes, Sheet set manager, Markup, QuickCalc | present | `TOOLPALETTES`, `SHEETSET`, `MARKUPIMPORT`, `QUICKCALC` |
| Dockable / auto-hide / transparent palettes | partial | palettes are fixed panels |
| Dark and light themes | present | `S.uiMode`, `ui-light` class |
| High-DPI scaling | present | device pixel ratio in the canvas renderer |
| Keyboard shortcuts file (editable) | present | `ALIASEDIT` |
| Workspaces saved per user | present | `WORKSPACE`, `S.workspace` |
| Window / crossing / fence / lasso selection | present | `finishLasso`, `win.fence` in `app.js` |
| Quick Select, Select Similar, Filter | present | `QSELECT`, `SELECTSIMILAR`, `FILTER` |
| Grips with multifunctional menus | present | `#gripMenu` |

## B. 2D commands

| Group | Status |
|---|---|
| Draw (LINE … HELIX, 27/27) | present |
| Modify (MOVE … QSELECT, 33/33) | present |
| Annotate (DIM … CANNOSCALE, 19/19) | present |
| Blocks/refs | present except **OLE** (missing as a command; OLE pictures are read by `ole.js`) |
| Inquiry | present (SETVAR implemented) |
| Layouts | present (VPCLIP implemented) |

## C. 3D commands

| Group | Status |
|---|---|
| Solids (39/39) | present |
| Surfaces | present: PLANESURF, SURFEXTRUDE, SURFREVOLVE, SURFLOFT, SURFOFFSET, plus THICKEN/CONVTOSURFACE/NURBSSURF/CVEDIT. Added in v1.2.116: **SURFSWEEP, SURFBLEND, SURFPATCH, SURFNETWORK, SURFSCULPT**. Added in v1.2.126: **SURFTRIM, SURFUNTRIM, SURFEXTEND, SURFFILLET** (OCCT kernel wrappers; fillet works on shared-edge surface shells/solids, trim uses surface cutters). |
| Meshes | present (MESHSPLIT implemented) |
| UCS | present (DYNAMICUCS/DUCS toggle; v1.2.128 makes drawing follow the solid face under the cursor) |
| View/3D | present (3DWALK/3DFLY aliases + WALKFLY) |
| Analysis | present: MASSPROP, INTERFERE, SOLIDCHECK. Added in v1.2.118: **CURVATURE, DRAFTANALYSIS** (mesh estimates, no shading display). Added in v1.2.126: **ZEBRA** visual style command (shader stripe display; mesh-based, not exact NURBS curvature lines). |

## D. Quality bar

- Every command should have prompt options in `[A/B] <default>` form, an alias, undo support, ESC
  cancel and a test. Many do (`autocad-parity.test.js`, `cadora-*` tests, browser tests); the
  per-command audit is ongoing.
- Performance target (100 000 entities at 30 fps) is not benchmarked here.
- DXF round-trip has regression tests (`roundtrip`, `dxf-*` tests); DWG import is tested through
  `dwg-*` tests (including `dwg-ucs-plane.test.js` for drawings authored in an elevation UCS,
  v1.2.125). No third-party drawings are used.

## Work order

1. Everyday 2D/utility gaps (SETVAR, VPCLIP, MESHSPLIT, 3DWALK/3DFLY, SOLIDCHECK) — done.
2. Surface gaps — SURFTRIM/SURFUNTRIM/SURFEXTEND/SURFFILLET added (v1.2.126).
3. UI depth (flyouts, pinning, minimise cycle, navigation wheel, rewind, dynamic input fields) — still partial.
4. Analysis displays — ZEBRA added (v1.2.126, mesh display); curvature/draft remain mesh estimates.

Note (v1.2.125): DWG import flattens drawings authored in an elevated model-space UCS into WCS so
geometry/dimensions appear in plan view (self-made regression `dwg-ucs-plane.test.js`).
