# AutoCAD feature check — Cadora 1.2.26

**Date:** 2026-12-08
**Repository:** `parandhama9999-creator/WebCad-`
**Commit:** `cc87fc0` (`webcad-v1.2.26`)
**Scope:** feature coverage of Cadora's own, original implementation compared with the feature
areas of AutoCAD (desktop, 2D drafting + 3D modelling). This is a functional gap analysis, not a
claim of command-for-command equivalence.

> **Original work only.** This audit adds no Autodesk/AutoCAD code, icons, logos, fonts, block
> libraries or other assets. Every item below was checked against Cadora's own source. The
> recommendations are for implementing missing behaviour from scratch. Third-party components
> already declared by the project (acad-ts DWG engine, OpenCascade/replicad, pdf.js, three.js,
> etc.) are listed in `THIRD_PARTY_LICENSES.md`, `THIRD_PARTY_LICENSES_RUST.md` and `NOTICE`.

## How this was checked

1. **REA static application analysis** of `webcad/` (directory artifact: 97 files inventoried;
   selected command/UI sources analysed with 141,898 AST nodes and 0 parse failures) to inventory
   modules and command registration without executing the app. The analysed sources included
   `js/commands.js`, `js/cadora-plus*.js`, `js/cadora-ux.js`, `js/ai.js` and `js/app.js`.
2. **Runtime registry load** of every command module under Node with inert stubs, then
   `Object.keys(Commands.defs)` plus `IMMEDIATE` and dynamically registered commands:
   **≈316 registered names** (a few short-key aliases included; hatch-pattern names excluded).
3. **Source verification** of each area (implementation, not just the name), and the 18 Node
   test suites in `webcad/tests/` (all pass locally).
4. Comparison uses the publicly known feature set of AutoCAD. Counts are indicative: AutoCAD
   ships roughly 1,000+ command names once Express Tools, vertical toolsets and aliases are
   included, so raw command counts are not comparable.

**Legend:** ✅ comparable core support · ◐ present but narrower than AutoCAD · ❌ not implemented.

## At a glance

| # | Feature area | Status | Headline |
|---|---|---|---|
| 1 | 2D drawing | ✅ | All common draw commands; no 3D polyline / polysolid / 2D TRACE entity |
| 2 | 2D modify | ✅ | Full modify set; no SETBYLAYER, no MLEDIT |
| 3 | Selection & drafting aids | ✅ | Window/crossing/lasso, QSELECT, cycling, grips, full osnap/tracking |
| 4 | Layers & properties | ✅ | Manager, states, isolate, freeze/lock, merge, match; no layer translator |
| 5 | Annotation & dimensions | ✅ | All common dimension/leader/table/text tools, annotative scaling |
| 6 | Blocks & attributes | ✅ | Block editor, attributes, WBLOCK, BURST/NCOPY, smart blocks; dynamic blocks partial |
| 7 | External references & underlays | ◐ | Drawing xrefs, raster attach/clip; no PDF/DGN underlays |
| 8 | Layouts, sheet sets & plotting | ✅ | Layouts, viewports, page setup, PDF/printer, PUBLISH, Sheet Set Manager |
| 9 | 3D solids | ✅ | Primitives, extrude/revolve/sweep/loft, booleans, slice, shell, fillet/chamfer edge |
| 10 | Surfaces & NURBS | ◐ | Main surface commands; limited editing |
| 11 | Mesh modelling | ✅ | Full smooth/refine/crease/collapse family |
| 12 | Visualisation & rendering | ◐ | Styles, materials, lights, camera, PNG render; no photoreal/cloud render |
| 13 | Model documentation | ✅ | VIEWBASE / VIEWDETAIL / VIEWSECTION / VIEWPROJ / VIEWUPDATE |
| 14 | File interchange | ◐ | DWG/DXF/PDF/STEP/IGES/STL/PNG/SVG; no DWF, DGN, SAT, FBX/OBJ/3DS |
| 15 | Automation & customisation | ◐ | AutoLISP subset, scripts, JS API, recorder; no Visual LISP/.NET/ARX/VBA/CUI |
| 16 | Parametric constraints | ◐ | Geometric + dimensional on lines/circles/arcs/polylines |
| 17 | Express Tools | ◐ | TCOUNT, TXT2MTXT, BURST, NCOPY, OVERKILL only |
| 18 | Data extraction & OLE | ❌ | No DATAEXTRACTION, ATTEXT, Excel links or OLE |
| 19 | CAD standards | ❌ | No DWS standards, checking or layer translator |
| 20 | Cloud & collaboration | ❌ | No Autodesk Docs/Drive, shared views or real-time collaboration |
| 21 | UI & content customisation | ◐ | Ribbon, palettes, workspaces; no CUI, Tool Palettes or DesignCenter |
| 22 | Vertical toolsets | ❌ | No Architecture/Mechanical/Electrical/MEP/Plant/Map/Raster toolsets |
| 23 | Help & AI assistance | ✅ | HELP, Cadora Assistant, AI draw/markup (beyond AutoCAD) |

## Area detail

### 1. 2D drawing — ✅
Present: `LINE`, `PLINE` (arc segments), `RECTANG`, `POLYGON`, `CIRCLE` (centre/radius, 2P, 3P),
`ARC`, `ELLIPSE`, `SPLINE`, `DONUT`, `POINT`, `XLINE`, `RAY`, `MLINE`, `HELIX`, `HATCH` +
`GRADIENT`, `BOUNDARY`, `REGION`, `WIPEOUT`, `REVCLOUD`, `TABLE`, `TITLEBLOCK`.
Gaps: `3DPOLY` (3D polyline), `POLYSOLID`, the 2D `TRACE` entity (the name is used by the review
overlay), and `SOLID` (2D filled quad).

### 2. 2D modify — ✅
Present: `MOVE`, `COPY`, `ROTATE`, `SCALE`, `MIRROR`, `STRETCH`, `OFFSET`, `ARRAY`
(rectangular/polar/path with levels), `TRIM`, `EXTEND`, `FILLET`, `CHAMFER`, `BLEND`, `BREAK`,
`BREAKATPOINT`, `JOIN`, `EXPLODE`, `ERASE`, `ALIGN`, `LENGTHEN`, `PEDIT`, `SPLINEDIT`, `OVERKILL`,
`DRAWORDER`, `MATCHPROP`, `CHPROP`, `NCOPY`, `REVERSE`, `ARRAYEDIT`.
Gaps: `SETBYLAYER`, `MLEDIT` (multiline editing).

### 3. Selection & drafting aids — ✅
Window/crossing/lasso selection, `QSELECT`, `SELECTSIMILAR`, selection cycling, groups, grips,
endpoint/midpoint/centre/quadrant/intersection/node/insertion/perpendicular/tangent/nearest
snaps, grid snap, Ortho, polar tracking, object-snap tracking, typed coordinates and direct
distance entry. Command-line option short-keys and clickable prompt options are implemented.

### 4. Layers & properties — ✅
Layer Properties Manager (`LAYER`), layer states, isolate, freeze/thaw, lock/unlock, off/on,
make-current, merge (`LAYMRG`), delete (`LAYDEL`), layer match, previous layer, colour, linetype,
lineweight, linetype scale, plot style, `PURGE`, `RENAME`, `AUDIT`, `RECOVER`, `LIMITS`, `UNITS`,
`STATUS`, `TIME`, inquiry commands, `QUICKCALC`.
Gaps: named layer filters, layer translator, CAD-standards integration.

### 5. Annotation & dimensions — ✅
`TEXT`, `MTEXT`, `STYLE`, `TEXTEDIT`, `TXT2MTXT`, `JUSTIFYTEXT`, `SCALETEXT`, `TCOUNT`, `TABLE` +
`TABLESTYLE`, `FIELD`, `TOLERANCE`; dimensions: linear, aligned, angular, arc-length, radius,
diameter, ordinate, baseline, continue, jogged, inspect, `DIMEDIT`, `DIMTEDIT`, `DIMBREAK`,
`DIMSPACE`, `QDIM`, `DIMSTYLE`; leaders: `LEADER`, `MLEADER`, `MLEADERSTYLE`; centre marks and
centre lines; annotative scaling (`ANNOTATIVE`, `CANNOSCALE`).
Gaps: `DIMREASSOC`, spell checking, background-mask workflows beyond MTEXT basics.

### 6. Blocks & attributes — ✅ (dynamic blocks ◐)
`BLOCK`, `INSERT`, `WBLOCK`, `BEDIT`/`BCLOSE`/`BSAVE`/`BSAVEAS`/`BTESTBLOCK`, `ATTDEF`,
`BATTMAN`, `EATTEDIT`/`ATTEDIT`, `ATTSYNC`, `BURST`, `NCOPY`, `BCONVERT` (smart blocks),
`GROUP`, `EXPLODE`, block replace, counting.
Dynamic blocks support **linear (stretch), flip and visibility** parameters with grips and
`DYNPROPS`. AutoCAD's full authoring set is broader: rotation, polar, XY, alignment, lookup,
scale and array actions, plus visibility-state authoring tools. These are the main block gap.

### 7. External references & underlays — ◐
`XATTACH`, `XREF` (attach/detach/list), `XCLIP`, `IMAGEATTACH`, `IMAGECLIP`, `PDFIMPORT`,
`DWGCOMPARE`, `INSERTFILE`.
Gaps: PDF and DGN **underlays** (PDF is imported as geometry, not attached/live), xref reload and
notification workflows, binding xrefs into the drawing.

### 8. Layouts, sheet sets & plotting — ✅
Paper-space layouts (`LAYOUT`), viewports (`MVIEW`), model/paper space switching (`MSPACE`/
`PSPACE`), `PAGESETUP`, scale list (`SCALELISTEDIT`), ISO/ANSI title blocks, plot to vector PDF or
printer (`PLOT`), multi-sheet publish (`PUBLISH`), Sheet Set Manager (`SHEETSET`), plot styles.
Gaps: DWF/DWFx output, plot stamp. (The PLOT dialog does include a live paper preview.)

### 9. 3D solids — ✅
`BOX`, `WEDGE`, `CYLINDER`, `CONE`, `SPHERE`, `TORUS`, `PYRAMID`, `EXTRUDE`, `REVOLVE`, `SWEEP`,
`LOFT`, `PRESSPULL`, `HELIX`, `UNION`, `SUBTRACT`, `INTERSECT`, `SLICE`, `SHELL`, `FILLETEDGE`,
`CHAMFEREDGE`, `SOLIDEDIT`, `INTERFERE`, `SECTIONPLANE`, `MASSPROP`, `DENSITY`, `THICKEN`,
`CONVTOSOLID`, `3DMOVE`, `3DROTATE`, `MIRROR3D`, `3DARRAY`, `FLATSHOT`.
Exact B-rep through OpenCascade; mesh kernel fallback. Gaps: `3DSCALE`, some face-editing
operations (e.g. delete-face is reported unsupported by the kernel wrapper).

### 10. Surfaces & NURBS — ◐
`PLANESURF`, `SURFEXTRUDE`, `SURFLOFT`, `SURFOFFSET`, `SURFREVOLVE`, `NURBSSURF`,
`CONVTOSURFACE`, `CONVTONURBS`.
Gaps: surface editing/trimming, CV editing (`CVEDIT` exists but is narrower), surface analysis.

### 11. Mesh modelling — ✅
`MESH`, `MESHSMOOTH`, `MESHSMOOTHMORE`, `MESHSMOOTHLESS`, `MESHREFINE`, `MESHCREASE`,
`MESHUNCREASE`, `MESHMERGE`, `MESHCOLLAPSE`, `MESHEXTRUDE`.

### 12. Visualisation & rendering — ◐
Visual styles (`VSCURRENT`), materials, lights, `RENDERENVIRONMENT`, `CAMERA`, `RENDER` to PNG
with soft shadows, image-based lighting and anti-aliasing, Orientation Cube, navigation bar, orbit,
perspective, standard views.
Gaps: photorealistic/ray-traced renderer, cloud rendering, render presets, animation, walk/fly.

### 13. Model documentation — ✅
`VIEWBASE`, `VIEWDETAIL`, `VIEWSECTION`, `VIEWPROJ`, `VIEWUPDATE`, section planes.

### 14. File interchange — ◐
DWG 2000–2018+ open/save through the built-in acad-ts engine (plus optional external converter),
DXF 2000/R12, DWG/DXF round-trip, vector PDF export, PDF import (pdf.js), STEP import and
STEP AP214 export, IGES export, binary STL, SVG, PNG, raster images, native `.wcad.json`,
RECOVER/AUDIT.
Gaps: **DWF/DWFx**, **DGN**, **SAT/ACIS**, **3DS/FBX/OBJ**, **point clouds (ReCap/RCS/RCP)**,
PDF/DGN underlays, TrustedDWG, some advanced DWG objects (proxy/AEC objects are read as proxies).

### 15. Automation & customisation — ◐
AutoLISP-compatible interpreter: 112 built-in functions, `(command …)`, `get*` input,
`entget`/`entmod`/`entmake`, selection sets, `getvar`/`setvar`, `C:` commands, `APPLOAD` and a
startup suite; `.scr` command scripts; JavaScript `cad` API; action recorder (`ACTRECORD`/
`ACTSTOP`); `LISPEVAL`, `VLISP` entry point.
Gaps: Visual LISP/ActiveX (`vl-*`, `vla-*`), .NET, ObjectARX, VBA, full AutoLISP, DCL dialogs,
CUI/menu/ribbon customisation, `SYSVDLG`/system-variable editor.

### 16. Parametric constraints — ◐
`GEOMCONSTRAINT`, `DIMCONSTRAINT`, `DELCONSTRAINT`, `CONSTRAINTBAR`, `PARAMETERS`, `AUTOCONSTRAIN`
and an expression solver. Applies to lines, circles, arcs and polylines only; constraint and
parameter coverage is narrower than AutoCAD's full 2D parametric set (and there are no 3D
constraints).

### 17. Express Tools — ◐
Present: `TCOUNT`, `TXT2MTXT`, `BURST`, `NCOPY`, `OVERKILL`.
Missing: most of the Express Tools set — `FLATTEN`, `ALIASEDIT`, `ATTIN`/`ATTOUT`, `BREAKLINE`,
`EXOFFSET`, `LMAN`, `MOCORO`, `MPEDIT`, `QLATTACH`, `SYSVDLG`, `TFRAMES`, `VPSYNC`, and others.

### 18. Data extraction & OLE — ❌
No `DATAEXTRACTION`, no `ATTEXT` attribute extraction, no table data links to Excel/CSV, no OLE
objects.

### 19. CAD standards — ❌
No DWS standards files, standards checking/fixing, or layer translator.

### 20. Cloud & collaboration — ❌
No Autodesk Docs/Drive storage, shared views, real-time co-editing, cloud rendering, AutoCAD web
or mobile apps. A local **Trace** overlay (`TRACE`/`TRACECLOSE`) and local **DWG Compare** exist,
and PDF markup images can be imported through the AI Markup Assist, but these are local features.

### 21. UI & content customisation — ◐
Ribbon tabs, command line with clickable options, palettes (layers, properties), workspaces
(Drafting & Annotation / 3D Modelling), status-bar toggles, clean screen, context menus, quick
select, tooltips, help and AI assistant.
Gaps: CUI editor, Tool Palettes, DesignCenter, Content Browser, custom menus/toolbars, plugin
marketplace.

### 22. Vertical toolsets — ❌
No Architecture, Mechanical, Electrical, MEP, Plant 3D, Map 3D or Raster Design toolsets.

### 23. Help & AI assistance — ✅ (beyond AutoCAD)
`HELP`, the Cadora Assistant and help index, AI Assistant (`AI`/`AIASSIST`), Text to Drawing
(`TEXT2DWG`) and Markup Assist (`MARKUPIMPORT`) with bring-your-own key or local Ollama/LM Studio.
The fastener and tool library (`FASTLIB`) is also a Cadora-specific extra.

## Prioritised gaps

### P0 — core parity gaps most likely to matter to everyday AutoCAD users
1. `3DPOLY`, `POLYSOLID`, 2D `TRACE`, `SOLID` (2D).
2. `SETBYLAYER`, `MLEDIT`, `3DSCALE`.
3. Full dynamic-block authoring: rotate, polar, XY, alignment, lookup, scale, array actions.
4. `DIMREASSOC`; spell check; richer MTEXT background/mask options.
5. PDF and DGN underlays (live attach, not import).
6. DWF/DWFx export and DWF publishing.
7. `DATAEXTRACTION`, `ATTEXT`/`ATTOUT`, table data links (Excel/CSV).
8. `LAYERTRANSLATOR`, DWS standards checking.

### P1 — platform and workflow parity
9. Visual LISP/ActiveX (`vl-*`, `vla-*`) and a wider AutoLISP surface; .NET/ObjectARX/VBA hosting.
10. CUI/menu/ribbon customisation, Tool Palettes, DesignCenter.
11. Photorealistic rendering, render presets, animation/walk-through.
12. Point-cloud import and display; geographic location.
13. Cloud storage, shared views, real-time collaboration and cloud markup.
14. Xref reload/notification/bind workflows.

### P2 — long tail
15. Remaining Express Tools.
16. OLE objects and plot stamp.
17. Vertical toolsets (Architecture/Mechanical/Electrical/MEP/Plant/Map/Raster) — large,
    separate product-scale efforts.
18. Remaining surface/NURBS editing and analysis tools.

## Suggested roadmap

| Phase | Content | Outcome |
|---|---|---|
| 1. Quick core wins | `3DPOLY`, `SETBYLAYER`, `MLEDIT`, `3DSCALE`, `DIMREASSOC` | Closes small but frequently noticed command gaps |
| 2. Blocks & standards | full dynamic-block actions, `LAYERTRANSLATOR`, DWS checking | Professional block libraries and company standards |
| 3. Interop | PDF/DGN underlays, DWF export, `DATAEXTRACTION`/`ATTEXT`, Excel links | Fits into existing AutoCAD-based workflows |
| 4. Platform | Visual LISP/ActiveX, .NET/ARX bridge, CUI/Tool Palettes | Plugin and customisation ecosystem |
| 5. Cloud & verticals | Docs/Drive, shared views, collaboration; toolsets | Enterprise and discipline-specific parity |

## Notes and limitations

- The audit is **static**: it verifies that a command exists and how it is implemented, not that
  every edge case behaves identically to AutoCAD. Behaviour-level QA still needs the browser/
  desktop test suite and manual checks.
- Command counts include Cadora-specific commands (AI, Text to Drawing, FASTLIB) and exclude
  aliases and hatch-pattern names. AutoCAD's command count is not a meaningful denominator.
- Autodesk, AutoCAD, DWG and related marks belong to Autodesk, Inc. Cadora's use of "AutoCAD-style"
  and file-format compatibility is descriptive; no Autodesk branding or code is included.
- No Autodesk/AutoCAD logo, icon or binary asset was found by filename search or source review.
  The only image assets are Cadora's application and bundle icons under `webcad-desktop/`.
- Third-party code is already attributed: acad-ts (MIT), OpenCascade (LGPL-2.1) via replicad
  (MIT), pdf.js, three.js and the rest are listed in the licence files at the repository root.


---

## Status update (v1.2.37)

Several items listed above were already implemented in `webcad/js/updates.js` (v1.2.34) and were not
reflected in the original audit.

**Already present before v1.2.37:** `3DPOLY`, `SOLID`, `TRACE2D`, `SETBYLAYER`, `MLEDIT`, `SCALE3D`,
`DATAEXTRACTION`, `ATTEXT`, `ATTOUT`, `BREAKLINE`, `FLATTEN`, `LAYERTRANSLATOR`, `STDCHECK`,
`SYSVDLG`, `PDFUNDERLAY`, `OBJOUT`, `BPARAMETER2`, VL/ActiveX shims. Their depth compared with
AutoCAD was not re-audited.

**Added in v1.2.37:** `DIMREASSOC` (linear and aligned dimensions, line and polyline ends), `ATTIN`,
`BINDXREF`, `MOCORO`, `MPEDIT`, `EXOFFSET`, `VPSYNC`, `ALIASEDIT`, `PLOTSTAMP`, `3DSCALE` alias.

**Still not implemented:**
- Needs a new file format or parser: DWF/DWFx output, DGN, SAT/ACIS, 3DS/FBX, point clouds.
- Needs a backend or service: cloud storage, shared views, real-time collaboration, cloud rendering,
  geolocation.
- Large UI or content systems: CUI editor, Tool Palettes, DesignCenter, vertical toolsets.
- Geometry kernel work: surface trimming, deeper CV editing, 3D constraints.
- Other: OLE, spell check, animation, walk/fly, render presets, `XRELOAD` (attached xrefs are
  stored inside the drawing, so there is no file to reload from), `TFRAMES`, `QLATTACH`.
