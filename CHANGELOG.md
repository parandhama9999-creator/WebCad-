# Changelog

## v1.2.209
**A warning when the recess leaves too little metal in the head.**

- Auto Stages, `FASTENERSTAGE` and `PARTTOFORGE` now measure the metal between the lowest corners of the recess and the outside of the head and shank. Until now a hexagon that was too large or too deep for its head was planned without a word.
- **It breaks through:** the message says so first, and the blows are not calculated.
- **Too thin:** below 0.12 of the shank diameter a warning gives the thickness that is left, and `Check the limits` counts it as a risk. The limit is a rule of thumb, not a standard. Every screw of the fastener list is above it.
- **The sequence sheet of a warm forging names the temperature of the metal.** Until now it only said "cold metal" for the sizes, which could be misread.
- **Guides brought up to date:** heads with a socket, warnings for the socket, `Check the limits`, `Find a plan that holds` and the picture of the pressed part are in the built-in guide, too.

## v1.2.208
**Screws with a socket: the head is held in the die insert at every blow, and countersunk heads get a better preform.**

- **Socket head cap screws:** the preform is now pressed in a pocket of the die insert, a little narrower than the finished head so that it drops into the next die. The punch gives only the chamfer at the top.
- **Socket die:** the blow with the pin has a die of its own. The head stands in its insert up to the top and the body of the punch runs in the same pocket. Until now the sheets showed a loose guide ring there. Insert, ring and interference are sized, drawn and listed. For straight pockets the insert is split at the floor of the pocket, because one piece would crack in that corner.
- **Guide dent:** the preform of cap screws and countersunk screws with a hexagon or six-lobe gets a shallow cone in the middle. It leads the pin to the centre, and in the sizes calculated the stress of the pin at its first contact was roughly halved. The highest stress at the end of the blow does not change with it. Button heads and cross recesses do not get it yet.
- **Stress of these dies:** tension in the insert, load of the ring and life are worked out from the calculated pressure of the metal on the pocket, and `Check the limits` judges them. What the shank presses on its bore is not in it.
- **Less load on the socket pin:** cap screws get a little less metal in the head, and the pin stops while the upper edge of the head is still slightly open. In an M6 example of 10B21 the pin came down from about 2800 to 2250 MPa. With too much metal in hard wire it came down from about 3090 to 2460 MPa, which is still a little above the limit of 2400; an M8 example is near 2550. So check every plan. The upper edge of the head comes out rounder.
- Warm countersunk heads with a socket no longer get extra metal by default, because it stops the pin.
- **Corrected:** for heads with a domed punch, the load of the whole punch face was counted as load of the pin, which gave far too high a stress.
- **New preform:** the blow before the socket now makes a cone-shaped crown that stays well inside the rim. Until now it made a flat head of nearly the full size; with 5 % more metal in a hard wire its rim was caught between punch and die, and in three of four sizes calculated for comparison the socket could then not be pressed. With the new preform all four go to the end, and this blow needs roughly half the load. Plans for countersunk heads with a socket made before should be calculated again.
- The upper edge of the head comes out a little rounder than before, more so on large heads. `Check the limits` shows it.
- **Corrected:** the drawing of the heading die gave the diameter of the preform as the width of the countersunk seat. It now gives the width of the seat itself. Check drawings made before.
- **Corrected:** the carbide insert of that die was sized from the shank only and left too thin a wall round the seat. It follows the seat now.
- **Corrected:** the crack figure could jump to senseless values (thousands of percent) when a small element swelled for one step in a corner. Tension that yielding metal cannot carry is no longer counted. The figure still depends on the size of the elements: take it as a warning, not as proof.
- **Corrected (scans):** an edge that came out of a scan a little past its corner could be taken for a centre mark. Then no 3D part was made from a drawing that can be read. Such edges now end at the corner.
- The sheets call this blow `PREFORM OF THE HEAD` and give the floor of the punch pocket. The report gives the smallest and the largest head diameter when they differ.

## v1.2.207
**The pressed part looks like a part, and the corners of the hexagon are checked over their whole height.**

- **Real picture of every step** in Auto Stages, `FASTENERSTAGE` and `PARTTOFORGE`: steel with light and shadow, round edges instead of blocks, the shank in its real length. The result is shown on the cut.
- **New list `Look`:** steel with the result on the cut, steel only, result all over, or the simple picture as before. Computers without 3D graphics get the simple picture by themselves.
- **New box `with punch and die`:** the tools stand round the part, cut open by a quarter, where they stood in the calculation at that step.
- `Show in 3D` uses the same smooth surface and the real shank. The surface is rounded between the points of the calculation for the eye only; loads, stresses and sizes do not change.
- **New limit in `Check the limits`:** the corners of a hexagon must have their width over at least 95 % of the height of the edge. Where the elements are too large to be certain about the top of the edge, it is a warning and both figures are given. Until now only the widest place was looked at, so a head with unfilled corners at the top could pass. The report names where most is missing. Plans released before should be checked again.
- **Corrected:** in the pictures the punch stood at the wrong height when a head wider than its pocket was pressed. The calculation itself was right.
- Not checked this way yet: twelve-point heads and hexagons with a recess.

## v1.2.206
**Cadora looks for the plan that holds.**

- **New button `Find a plan that holds`**, next to `Check the limits` in Auto Stages, `FASTENERSTAGE` and `PARTTOFORGE`. Cadora presses the plan with hard and soft wire, sees which limits break, changes the plan or the tools, and presses again, up to eight times. Every change is listed with its reason.
- **What it may change:** wire diameter (not when you gave your own), number of extrusion steps, wire held in the extrusion die, metal in the head, the kind of insert, outer diameter of the rings, interference. **Never** the part, its tolerances, the material or the press.
- **Your plan stays** until you click `Use this plan`; `Back to my plan before the search` brings it back. When nothing holds in all five cases, Cadora says so and lists what is still open.
- **New tools it can choose:** a round flat head in a pocket of the punch, which holds its diameter; an insert split at the bottom of its cavity, closed by a pin of its own, which takes the crack tension out of the corner. Drawing, tool list, stress and report follow.
- **Cone punches are a little deeper than the cone of metal (4.5 %).** They were exactly full, so a slightly thicker wire overfilled them and the stress shot up. Loads and stresses of plans with a cone differ from before.
- **Corrected:** wire standing free in front of an open extrusion die was judged by the rule for heading blows and called a risk too early. It is judged as a column now.
- It takes several minutes to half an hour. It is a calculation: a trial on the press is still needed.

## v1.2.205
**First time right: do the limits hold?**

- **New button `Check the limits`** in Auto Stages, `FASTENERSTAGE` and `PARTTOFORGE`: the same tools are pressed five times, as planned and with the hardest and softest wire, the most and least friction and the most and least metal. The worst of the five counts.
- **You give the range:** lowest and highest tensile strength from the wire certificates, friction from and to, tolerance of wire diameter, cut length and head. Empty fields take usual values (strength 10 % both ways, friction from 0.7 to 1.5 times the planned one).
- **What is judged:** end of every stroke, load on the press, width over the corners, flange or head diameter, tension in the carbide, ring and punch stress, cracks, folds, bending aside. The table names the worst value, its limit, its station and the case.
- **Release:** *Ready for a trial by calculation* only when every limit holds in all five cases, the wire certificate was entered and nothing of the part was left out of the plan. Otherwise *NOT RELEASED*, with the reasons. What could not be calculated never counts as good.
- **On the sheets and in the report:** all three sheets say *NOT RELEASED* until the check is passed, and again as soon as a size is changed.
- Expect many first plans to be *not released*. The tools are not improved by themselves yet. The check takes some minutes. It is a calculation: a trial on the press is still needed.

## v1.2.204
**Sliding punch and floating die on a spring.**

- **Forming Studio, `Press any shape in 3D`:** one drawn tool can now slide on a spring. Give it the role `Sliding Tool (spring)`, choose sleeve (pushed down with the punch) or floating die (held up from below), and type preload, spring rate and travel. It moves in the calculation as the forces tell it. Needs `Tet 3D`.
- **Warnings:** when the metal lifts the sleeve off the die, by how much, and which preload would hold it; when a floating die stands on its stop; when the travel is used up.
- **Auto Stages and `PARTTOFORGE`:** new choice *sliding cone punch (spring)* for the first cone blow. A sleeve holds the wire on the die while a pin drives it in, so that a long free wire bends less easily. The report names preload, rate and way of the spring, and the stress of the sleeve. The sheets show sleeve, pin and spring with their sizes.
- One sliding tool at a time. In the Forming Studio the stress in the sliding tool itself is not calculated. Calculated, not proven on a press.

**Open and trap extrusion, by name and by choice.**

- **New choice `Extrusion`** in Auto Stages and `PARTTOFORGE`: *Automatic* (trap above 25 % reduction of area, as before), *Open extrusion* (up to three smaller steps) or *Trap extrusion* (the whole wire held in the die). Tools, sheets and report now name the kind. Open extrusion with too large a reduction is refused as a risk.
- **Your own extrusion die:** half angle, land, relief, radius from the bore to the cone and from the cone to the land. Empty fields are chosen by Cadora. The drawing, the calculation of the press and the stress in the die use the same outline. Until now the die was calculated and drawn without radii, so loads and stresses differ a little from before.
- **Own wire diameter** and **number of extrusion steps** (1 to 3) can be given too.
- **New material:** Stainless 204Cu (S20430), with typical values that are not confirmed by a published curve. Type the values of your certificate for a decision.
- **New tool drawing:** the extrusion punch, with diameter, clearance in the bore, working length, head and radii. After the calculation its pressure is compared with 2200 MPa for high speed steel, and bending is checked, by formula.
- **Corrected:** the press layout called the tool of a first heading blow without a cone an extrusion punch. It is a flat punch now.
- **Corrected:** the hardness of the pressed head was always that of steel 1018, whatever material was chosen. It now follows the material.
- **Corrected:** the die of a second trapped extrusion had no room for the thick end of the wire. It now has a wider bore above, and the window says how much wire stands there without a wall and may thicken.

## v1.2.203
**Choose a head, and the rest runs by itself: twenty kinds of screws, bolts and rivets for cars and aircraft.**

- **New command `FASTENERSTAGE`** (*Fasteners & Tools*, *Cold Forming*, *Choose a Fastener*; also the button `Choose screw or bolt…` in Auto Stages): choose automotive or aerospace, size, length, drive and wire, then click a picture. Wire, blows, tools and the three sheets are made at once, and every blow is pressed by calculation.
- **The kinds:** hexagon, hexagon flange, thin hexagon, 12-point flange, external six-lobe, socket cap, low cap, button, button with collar, countersunk 90° and 100°, raised countersunk, pan, cheese, truss, round and square heads, headed pins, solid rivets with domed and countersunk head.
- **Sizes:** thread, spanner and key widths are the usual ones. All other sizes are start values by proportions of Cadora, not those of a standard. Compare them with the drawing of your customer.
- **Simplified:** six-lobe and cross drives are pressed as a round pin of about the same section, external six-lobe and square heads as a round head of the same section. The window says so. Titanium is planned warm.
- **Not in the list yet:** set screws, studs, T-heads, square necks, wheel bolts with a cone or ball seat, blind rivets and lockbolts. For a few large flange bolts (from about M14, in strong alloys) the plan is drawn, but the pressing is not calculated, and the window says why.

**Where the tools fail first, and what makes them last longer**

- **New after every pressing** in `PARTTOFORGE` and Auto Stages: a list of the weak places, the first to fail on top, with tool, diameter, depth and kind of failure. The same numbers stand in the coloured picture of the tools.
- **New graph:** how the stress of every tool grows over the stroke, in percent of its limit.
- **What helps:** each punch and extrusion die is calculated again with an earlier stop, a larger corner radius and a tighter fit. The list says what lengthens the life, about how much, and what is of no use. The same list is in the report.
- The limits are assumed values and the gains are rough. Not proven with real tools.

**Better plans and calculations for heads with a socket**

- The blow before the socket now makes a **pre-head** that is a little thinner than the finished head, so that it goes into the next die and the pin has room to drive the metal out. Before, the head could bulge to more than its final diameter under a flat punch.
- Domed and countersunk heads keep their form while the pin goes in; the drawing of the recess punch shows this form.
- Corrected in the calculation of the socket blow: it could stop early or lose metal round the corner of the pin, and the stress of the pin counted load that the face of the punch carries.
- Calculated, not proven on a press.

## v1.2.202
**Corrected: the stress of a drawn punch or die could be far too high beside a round wall.**

- **What was wrong in v1.2.201:** the most loaded places of a drawn tool are calculated a second time with small pieces. Beside round walls, such as the mouth of a flange pocket, these small pieces were moved slightly wrongly. The calculation could then name a tension there that does not exist: at the mouth of one hexagon flange punch 510 MPa, where the corrected calculation finds 14. The crack life was wrong with it.
- **Now:** the movement is taken over from the bent pieces exactly, and the outer rim of the small pieces is no longer read. The checks against theory (thick pipe, shrink ring, round hollow, hexagon punch against the calculation of Auto Stages) give the same values as before.
- **Please press again** if v1.2.201 named a place at a round wall or at the mouth of the cavity. Load, strain, ring stress and wear are not concerned, nor are PARTTOFORGE and Auto Stages.
- Still not compared with real tools.

## v1.2.201
**Stress and life of the punch and the die that you draw yourself.**

- **New in Forming Studio, page 3D Preview, "Press any shape in 3D":** after the pressing Cadora also calculates the drawn punch and die, with bricks and with Tet 3D. It tells the highest tension in the carbide and where it is, the tension before the last 5 % of the stroke, the stress in the steel ring, how many blows until a crack, and how many until 0.05 mm is worn off. `Show in 3D` can colour the punch or the die.
- **The ring:** draw only the carbide insert. Choose `Carbide in a steel ring` or `Carbide without a ring`; diameter and fit of the ring can be typed. A tool without a cavity is taken without a ring.
- **An inner corner that is drawn sharp is named.** There the tension has no upper limit and no life is given. Draw a radius with FILLETEDGE.
- **Checked against theory:** thick pipe, shrink ring and a round hollow in tension within 3 %. A hexagon punch against the calculation of Auto Stages: 2521 and 2511 MPa. With coarser pieces the two lie up to a fifth apart. **Not compared with real tools yet**, and the life stays a wide band until you enter a record of your own tools.
- **Corrected in PARTTOFORGE and Auto Stages:** when a cone blow comes before the finishing blow, the heading die was calculated with the smaller load of the cone. It now takes the finishing blow. Its stress in earlier versions is too low in that case. Its wear is now shown too.
- The value in the picture of the tool stress no longer covers the name of the tool, and the pitch of inch threads is no longer shown with 15 decimals.

## v1.2.200
**Tet 3D: a real calculation with tetrahedra, for any closed solid.**

- **New in Forming Studio, page 3D Preview, "Press any shape in 3D":** the choice `Calculation` now has `Tet 3D, quick` and `Tet 3D, fine` beside the bricks. Rings, cups and other solids with holes or undercuts can be pressed, and the body is divided anew on the way, so that large changes of shape reach the end. All of it is Cadora's own: nothing else has to be installed. It has nothing in common with the "Tet 3D + Residual" tab of v1.2.198, which was taken out.
- **Checked against theory** (upsetting with and without friction, a ring with its bore, spring back): within 4 %. **Against the bricks:** cone cavity and grooved bar within 1 %, a hexagon head with flange 254 kN against 267 kN. The figures are in `docs/FEA-VALIDATION.md`. **Not yet compared with a press.**
- **Limits:** when a punch goes deep into the metal the load jumps up and down by up to a quarter: read the middle of the curve. Stiff tools. Thin flash and very fine details stop it, and it says so.

## v1.2.199
**Any shape pressed in 3D with a real calculation. The 3D figures of v1.2.198 must not be used.**

- **Taken out:** the "Tet 3D + Residual" tab of v1.2.198. It was not an element calculation: the movement was spread by a fixed formula, and load, stress and spring back were made from fixed factors. The drawn solids never reached it. Do not use figures from it.
- **New, in Forming Studio, page 3D Preview: "Press any shape in 3D".** The solids of the drawing (workpiece, punch, die) or a plain round, oval or square billet are pressed as a whole body, without symmetry. It shows the load curve, strain, temperature, damage, spring back and the stress that stays in the part, also coloured in the 3D view. It runs beside the window and can be stopped.
- **Checked against theory:** upsetting with and without friction, spring back, a cone cavity against the calculation for round heads, and a part turned round: all within 3 %. The figures are in `docs/FEA-VALIDATION.md`. **Not yet compared with a press.**
- **Limits:** tools are stiff; the workpiece must be full with flat ends; with very large changes of shape, thin flash or fine tool details the calculation stops and says why.
- **A billet that just fits into the bore of the die** now stands on the bottom of it. Before, the calculation set it on the rim and showed far too little load.
- **Stop** pressed while the calculation was still being loaded could show an error of the loading. It now always says "stopped by you".
- **Quick and Fine differ:** for a hexagon head with flange (13 across flats) Quick gave 306 kN and a flange of 19.3 mm, Fine 267 kN and 18.8 mm. Take Fine for figures, and Quick to see the shape.
- **Import 3D Solids** finds the solids also when the 3D view has not been opened yet, and proposes the roles of three solids by their height, not by the order in which they were drawn.
- **PARTTOFORGE, thread rolling:** the estimate was made for M10 × 1.5, whatever thread was typed. It now uses the typed thread and its blank. Torque, crest fill and root stress are no longer shown: they were not reliable.
- The card with the formulas is called "Estimates by formula" again.
- **59 aerospace and automotive materials more (109 in all):** nickel, cobalt and titanium alloys, precipitation hardening stainless steels, boron and cold heading steels, gear steels, sheet steels, aluminium. Their names are also read from drawings. The values are typical ones and marked "not confirmed": enter the certificate of your bar under *Own material* before you decide. For forging nickel and titanium hot the curves are not made.
- **Life of the carbide tools, newly calculated** in PARTTOFORGE and Auto Stages: until a crack, from the stress in every blow, and until 0.05 mm is worn off, from pressure and sliding way. **Without your own records it is a very wide band, not a promise.** Enter how long one of your tools lasted and the band becomes narrow. Not compared with real tools yet.
- The former life figures ("life of the carbide about 100 blows", "S-N cycles") are taken out: do not use them.

## v1.2.198
**Pure Native Unstructured 3D Tetrahedral FEM, 1-to-2 Edge-Split Adaptive Remeshing, CAD-Triangle BVH Die Contact & Full-Tensor PCG Springback (`tet3d-solver.js`, `tet_forming_solver.rs`).**

- **Unstructured 3D Tetrahedral Solver (`tet3d-solver.js`, `tet_forming_solver.rs`, `forming_solve_tet3d`):** Zero-external-dependency native Rust (`std::thread::scope`) and offline pure-JS 3D P1 tetrahedral solver supporting imported STEP/STL CAD solids via ray-cast voxelization plus parametric dies (`conrod`, `bevel_gear`, `l_bracket`, `cylinder`).
- **Topology-Adaptive 1-to-2 Edge-Split Remesher:** Monitors Liu–Joe normalized tetrahedral quality, performs conformal longest-edge bisection, relaxes interior vertices, and preserves volume via conservative IDW 6-component tensor and scalar state remapping.
- **Arbitrary 3D CAD-Triangle BVH Contact:** Accelerates closest-point-on-triangle die contact (`buildDieBVH` / `closestPtOnTri`) against `Upper Punch` and `Lower Die Insert` 3D CAD triangle solids from `View3D`.
- **Full 6-Component Residual Stress Tensor & PCG Elastic Springback:** Solves multi-threaded Jacobi-Preconditioned Conjugate Gradient elastic unloading equilibrium (`solveElasticSpringback`) immediately after forming, reporting unloaded `maxSpringbackMm`, `dzSpringbackMm`, residual von Mises, max principal tensile stress, and compressive peak directly in `FORMINGSTUDIO` (`Tet 3D + Residual` tab) and `View3D`.

## v1.2.197
**Pressed heads: faults since v1.2.194 repaired.**

- **More parts are pressed to the end:** hexagon and 12-point heads without a flange, nuts, sleeves, plain pins, heads with a recess, and heads with open flash. Before, the calculation refused them or stopped on the way.
  - Heads without a flange: the plan leaves a little more height, because chamfer and rounded edges leave less room than the wire brings.
  - Warm heads in closed tools: the added metal is taken from the head only, not from the shank too, which had made the cavity too small.
  - Nuts and sleeves: the bore is now taken off the room in the die, and the metal is kept on the mandrel and in the die.
  - Pins: the wire is a little thinner than the pin and is pressed in one blow in a die of the size of the pin.
  - Recess: the mesh follows the tip of the pin, and the punch stops where the metal it drives away has room.
- **Damage was wrong:** a transposed matrix made the mean stress inside the metal wrong, and fixed limits hid it. Cracks in the middle of extrusions were reported that the calculation does not give. Damage values of v1.2.194 and v1.2.195 should be calculated again.
- **Balance found more exactly:** a new mesh no longer starts inside the corners of the punch, holds the wanted metal, and the pressure in the metal is read exactly where the balance was found.
- **Invented pictures removed:** the section view showed colours and flow lines that no calculation had given. It now shows the real pressed section, or a plain outline when nothing has been pressed yet. The 3D cutaway and the exploded view are marked as sketches.
- **Flash volume** is measured on the pressed metal (before: a formula that was about 40 % too high).
- **Cooling between stations** is a real heat calculation now and agrees with the exact value within 4 °C in the tests; before, about half of the heat loss was missing.
- **Bending aside:** the check uses the usual limit for the free length (2.3 diameters in one blow, 4.5 under a cone punch), and what the die holds does not count. False warnings on extrusions and pins are gone.
- **Factor from press trials:** only the strength factor is applied (before, friction was changed as well, which counted the same difference twice); later trials do not count it again; Auto Stages has its own field for it and uses it in the calculation. The trials file keeps all columns.
- **Clearer words:** pin stress is named as a formula, the stress of the heading die as a rough value with an assumed pressure, and damage limits as typical values that your wire has to confirm. The bore of a nut is there from the start: punching it out is not calculated.
- **Load at the end:** the steps are shorter in the last quarter of the way, where the load rises steeply.
- **Estimates of v1.2.196 are named as estimates:** free-form 3D, rolling, metallurgy, cutting and tool life are worked out by formula, not by an element calculation, and have not been compared with a press. The tool life now uses the size of the real head (before, always Ø12).
- **List of 24 reference cases taken out of the page:** its loads, "measured" and "predicted", were typed in and not calculated, and they could change the factor from your own trials. If you loaded it, delete the rows that begin with [Ref].
- Not yet compared with a real press.

## v1.2.196
**Forming estimates: Free-Form 3D, Helical Rolling, 2-Way Tool Fatigue, Metallurgy, Fracture Cutoff & Multi-Threaded Rust Solver.**

- **Non-Symmetric Free-Form 3D Solver (`free3d-solver.js`):** Supports arbitrary 3D geometries (`rect`, `ellipse`, `l_bracket`, `conrod`, triangle STEP solids via `fromMesh`), volume-conserving incompressible flow, Laplacian + IDW adaptive 3D element refinement, parting-line flash overflow, and WebGL `View3D` surface export.
- **3D Helical Thread Rolling, Radial-Axial Ring Rolling & Orbital Swaging (`rolling-solver.js`):** Flat/cylindrical/planetary helical thread roll force, torque, crest fill %, root compressive residual stress, and blank oversize seam checks; radial-axial ring rolling OD growth & fishtail status; orbital/rotary swaging incremental force reduction. Integrated thread-roll readout in `PARTTOFORGE` and `FORMINGSTUDIO`.
- **2-Way Coupled Tool Stack & Coffin–Manson Fatigue (`coupled-tool-fea.js`, `forge-after.js`):** Solves elastic stiffness equilibrium across punch, WC-Co insert, H13 shrink ring, bolster, and press frame (`coupledForceKN`, `totalAxDeflectMm`, `dieBoreOpenMm`) plus Goodman-corrected Coffin–Manson / Basquin S-N cycle life (`cyclesInsert`, `cyclesPunch`).
- **Metallurgy, DRX/SRX, Quench Phases & Tabular Flow (`metallurgy.js`):** Sellars Zener–Hollomon dynamic/static recrystallization grain evolution (`ASTM G`), TTT/CCT quench phase transformation (`martensite`, `bainite`, `pearlite`, `ferrite`), surface/core HRC, warpage & quench-crack risk, plus 3D multi-temperature/rate tabular flow evaluation (`buildFlowTable` / `evalFlowTable`).
- **Fracture Element Splitting, Moving-Knife Cutoff & Fold Separation (`fracture-shear.js`):** Simulates billet wire cutoff (rollover, burnish, fracture split, burr, squareness angle, separated slug & bar stock profiles), crack node opening (`splitFracturedBody`), and free-surface self-contact lap separation (`resolveFoldContact`).
- **Native Multi-Threaded Rust Solver & 24 Literature Benchmarks (`forming_solver.rs`, `bench-pack.js`):** Added `std::thread::scope` parallel 3D forming solver command `forming_solve_native` in `webcad-desktop` plus a 24-case `BenchPack` regression suite (explicitly tagged *Published Literature Benchmark (not a shop trial)* — not a replacement for shop press trials).

## v1.2.195
**Cadora Forming Studio 3-Pane Workbench, Phase 3 Physics & Shop Calibration.**

- **3-Pane Forming Workbench (`FORMINGSTUDIO`, `style.css`):** Upgraded Forming Studio into a 3-pane docked workbench with a left **Process Tree** (model/tooling/station nodes), center dark **3D/2D Studio Viewport** (`3D Cutaway`, `Exploded Mold`, `2D Flow + Fibers`, `Force vs Stroke` with mouse orbit/zoom & live callouts), and right **Property & Engineering Inspector** with maximize (`⤢`) toggle and top quick-launch bar.
- **View3D Post-Processing UI (`part-to-forge.js`, `forming-studio.js`, `view3d.js`, `forge-tools.js`):** Added `toView3DSurface()`, `sampleSection()`, and `sectionPath()` so Cadora's built-in solver streams multi-field 3D WebGL meshes (`PEEQ`, `Temperature °C`, `Damage`, `Hardness HV`, `Radial Spread`) to `View3D` with live time-step scrubbing + Play/Pause, clip-plane slicing (`X/Y/Z`), isosurface cutoffs, interactive radial/axial path plots, and click-to-probe `View3D.probeFeaAt` floating tooltips.
- **Phase 3 Solver Upgrades (`flow-solver.js`, `fea-head.js`, `forge-tools.js`, `forge-after.js`):**
  - *Coupled elastic die deflection:* Shrink-fit radial compliance (`dieCompliance`) expands cavity/die walls dynamically during flow and reports `maxDieDeflectMm`.
  - *Crack propagation (element kill):* Elements exceeding critical Cockcroft–Latham damage (`Ccrit`) soften (`killedCount`) and display fracture flags in 2D/3D overlays.
  - *Inter-station dwell cooling & induction reheat (`coolDwell`):* Radiative + convective air cooling and Fourier conduction between consecutive forming blows, with optional reheat targets.
  - *Open-flash gutter simulation:* `open_flash` mode now models parting-line flash land + relief gutter flow, estimating `flashWidthMm` and `flashVolMm3`.
  - *50 billet alloys:* Added `C1008`, `C1015`, `C1038`, `10B38`, `15B25`, `16MnCr5`, `20MnCr5`, `42CrMo4`, `AISI5140`, `AISI52100`, `SS321`, `SS410`, `SS420`, `Inconel718`, `Al5052O`, `CuZn37` (`50` billet alloys total + AutoStage text detection).
- **Shop Trial Calibration Manager (`shop-cal.js`):** Record or import CSV shop press trials (measured load kN, flange/AF dimensions, springback, defect outcomes), inspect `Load Δ %`, back-calculate empirical `kFactor` and friction `μ`, and calibrate Forming Studio predictions.

## v1.2.194
**Cadora Forming Studio & PARTTOFORGE Phase 1 + Phase 2 Physics & Fastener Parity Upgrade.**

- **Augmented-Lagrangian pocket contact & 360° buckling:** Rockafellar outer multiplier contact updates keep closed-pocket forming within `< 3%` force scatter across 10× stiffness changes; slender free lengths (`L/D > 2.25`) report Shanley tangent-modulus column stability and lateral sensitivity.
- **Heading die & recess pin stress (`forge-after.js`, `forge-tools.js`):** Shrink-fit carbide + steel sleeve FEA now includes the held-shank heading die radial clamping pressure alongside punches and extrusion dies; recess punching runs real 3D solver penetration (`hex`, `round`, `poly`) and checks pin compression and buckling SF.
- **Hollow mandrels, nuts, sleeves, washers, plain pins & 12-point (`bihex`) heads:** `part-reader.js`, `fea-head.js`, `part-to-forge.js`, and `stage-sheet.js` plan and solve 30°-sector 12-point heads and hollow parts with internal piercing mandrels.
- **Coupled thermal + strain-rate physics, ductile damage, grain-flow fibers & Vickers hardness:** Removed the cold-only lock so warm/hot forming (`20–1150 °C`) and press `SPM` apply Johnson–Cook rate sensitivity, thermal softening, Taylor–Quinney adiabatic heating (`β = 0.9`), and tool-interface chill; recovers Cockcroft–Latham / Oyane ductile damage, Lagrangian grain-flow fiber polylines (`Strain + Fibers`, `Temperature °C`, `Ductile Damage`, `Grain Flow Emphasis` section views), and work-hardened `HV`.
- **Expanded fastener alloy library:** Added `10B33`, `AISI4037`, `SS302HQ`, `SS316Cu`, `Monel400`, `Al2024O`, and `Al5056O` (`34` billet alloys total) with AutoStage drawing-text recognition.
- **Honesty & validation:** Verified against pure-JS solver/formula checks in `webcad/tests/phase1-phase2.test.js` and existing regression suites (not yet compared with shop-floor press trials; see `docs/FEA-VALIDATION.md` and `docs/FORMING-STUDIO.md`).

## v1.2.193
**After the blows are pressed, Cadora's own solver now gives the stress in the tools, the spring back of the head and folds in the surface.**

- *Press the head* (*Auto Stages*, `PARTTOFORGE`) goes on by itself after the last blow. There is nothing to set and nothing to install.
- **Stress in the tools:** highest tension in the carbide of cone punch, finish punch and extrusion die, with its place, and the stress of the shrink ring. A picture shows the tools cut open.
- **Spring back:** how much higher and wider the head becomes outside the tools, how far the hexagon of the punch opens under the load, and how much larger the part comes out across the flats.
- **Folds:** places where the free surface closes on itself or forms a sharp notch, with the point of the stroke.
- All of it is in the report too. Each line has a state: PASS, WARN, RISK, or OPEN when it could not be worked out.
- **What it does not know:** the heading die, wear, stress left in the part, folds smaller than about 1 mm and those of a wire that bends to one side. The limits of carbide and ring are assumed values. It was compared with exact formulas and another solver, not with a press: see `docs/FEA-VALIDATION.md`. Prove tools by a trial.

## v1.2.192
**Simulation without settings: no choice of mesh and no programs from outside.**

- *Auto Stages* / `PARTTOFORGE`: the choices *Mesh* and *Solver* and *Export finishing blow .inp* are gone. *Press the head* always runs with Cadora's own solver.
- *Forming Studio*, page 6: the set-up for CalculiX and Gmsh, the mesh choices and the `.inp` files are gone, and Cadora no longer looks for these programs. The page shows the motion of the tools, the checks of a stage and a button to *Auto Stages*.
- **What is no longer possible with it:** the 2D stress picture of a single stage, springback, and pressing any solids of a drawing together. Cadora's own solver does not do these.

## v1.2.191
**From the finished part to the forging sequence: `AUTOSTAGE` reads a STEP file or a PDF drawing, draws the stages and the tools, and presses every blow by calculation.**

*Auto stages*
- **`AUTOSTAGE`** (*Auto Stages* in the *Cold Forming* panel; aliases `STAGEPLAN`, `AUTOSEQUENCE`): open the STEP file or the PDF drawing of a headed part, or select its solid. Head, flange, every diameter of the shank, undercut, recess and thread are read and shown on a card. Compare them with your drawing before you go on.
- **Three sheets are drawn:** the forging sequence with the sizes of every station, the tools in the press, and the tool drawings. They can be saved as one PDF. Drawing them again replaces them, and one `U` takes a sheet back together with its view.
- **Every blow is pressed by Cadora's own solver**, now extrusions, several cones and round or shaped heads too. No other program is needed. The loads are written on the sheets.
- **What it does not plan yet:** nuts, sleeves and other hollow parts, washers, plain pins, twelve-point heads. It then says why. A recess gets a station with a load by rule of thumb; it is not pressed by calculation.
- **These are proposals and estimates.** They were compared with formulas and among solvers, not with a press. Prove them by a trial.

*Changes in `PARTTOFORGE`*
- The size of head and shank is really read from a solid now. Before, *Import 3D Solid* only guessed them from the outer box of the part. **Please check plans that were made that way.**
- Shanks with several diameters, thread lengths, undercuts and recesses. The surplus of metal in closed dies is counted for the head alone.
- **A plain round head could not be calculated** (*the cavity is too small for the metal*). Corrected.
- **Pressure on the extrusion punch:** a wire that is held in the die rubs on all of its length. Plans that need more than about 2200 MPa are marked as a risk, so another wire can be proposed than before.
- **Load of small extrusions:** the formula for a billet in a container gave several times too much for a wire that stands free (90 kN instead of about 15). A formula for wire is used now, also in the Forming Studio when *Wire held in the die* is filled in.
- **A thread drawn as a plain cylinder** goes on the right piece of the shank, also when that is drawn at the core of the thread. The window names the piece.
- STEP export of the billet in the Forming Studio ended in an error. Corrected.

*PDF to 3D*
- **Hexagon heads of screws** become real hexagons, with chamfer and flange, from the view of the end or from the side view alone. Before, they became round or were lost.
- **Sheets that were fitted to the paper:** a scale close to a usual one (such as 2.98 : 1) was taken for it, and sizes that are not written came out up to 0.8 % wrong. Corrected.
- When the search for shapes ran out of time, a solid that fits the drawing worse could win over a better one. Corrected.
- Dimensions with large arrows, as on small parts that are plotted large.

*Words*
- *Orientation Cube*, *Navigation Wheel*, *LISP Editor* and *Feature Tree* are the new names in menus and windows. The commands stay the same.

## v1.2.190
**Drawings in inches, feet, centimetres and metres; typed feet, inches and fractions; and many faults of the last check repaired.**

*Units*
- **Every drawing has its own unit** (`UNITS`, or a click on the unit in the status bar): millimetres, centimetres, metres, inches, feet and inches, decimal feet. *New drawings begin in* sets it for new ones. Grid, snap, text height, offset, linetype scale and dimension style then suit the unit. When the unit of a drawing changes, what is drawn can keep its real size.
- **Lengths can be typed as they are written:** `5'6-1/2"`, `3/4`, `2-3/8"`, `25mm`, `1.5in`; angles as `45d30'15"` or `N30d15'E`. A length with a mark is turned into the unit of the drawing.
- **Lengths can be shown** as decimals, fractions, feet and inches, or scientific, in the command line, the properties and dimensions.
- **Real sizes stay real in every unit:** paper and plot scale (also `1/4"=1'-0"`), fasteners, threads, gears, weights, STEP, IGES and STL files, drawings that are attached, inserted or pasted from a drawing in another unit. Before, all of these took one unit for one millimetre. **Please check weights, STEP files and library parts that were made earlier in drawings in inches or metres.** Inch drawings begin with ANSI sheets.
- `PDFTO3D` still takes the numbers as they are written, and `INSERT` of a block that was made in another unit is not scaled by itself.

*Files*
- **A damaged, empty or cut off DXF or STEP file is told**, with what could be read. Before, half a drawing opened without a word. Numbers that are none (`1.#QNAN`) are left out and counted, blocks that contain themselves are opened without them, blocks nested to billions of objects no longer stop the program.
- **Save keeps the version of the file** (for example DWG 2004); before, it became the newest one. A file that is open is shown instead of opened a second time. Before Cadora writes over a file that somebody else has changed, or over another file, it asks.
- **Letters in blocks with unequal scales** shrank with every save. Corrected. 3D polylines keep linetype and lineweight, `^` in texts and free colours stay what they are.
- **DXF R12:** °, Ø and ± as this old format knows them, the nearest of its 255 colours, the current layer and the linetype scale.
- **"Exported" is only said when the file was written.** Before, it was also said after *Cancel*.
- **PDF at 1:1 was 0.0125 % too large** (1000 mm became 1000.125 mm). Corrected. Nothing is cut off at the edge of a sheet, and `PLOTSTAMP` prints.
- **`PDFTO3D`: the edge of a round body that the PDF holds in crumbs of a few hundredths of a millimetre is one edge now.** Before, such an outline could stay open, depending on where the view lay on the sheet, and holes or flats of the part were then missing or wrong.
- SVG files with special signs in font names can be opened.

*Drawing and editing*
- `FILLET` and `CHAMFER` with circles, arcs and neighbouring pieces of a polyline; `CHAMFER` with two distances, or a distance and an angle.
- `TRIM` cuts splines, and ellipses and polylines stay what they are. `EXTEND` for polylines and elliptical arcs. `BREAK` with `@`.
- `AREA` > *Object* for circles, ellipses, arcs, splines, regions and hatches, with *Add* and *Subtract*.
- `STRETCH` goes on after *Enter*. Tables turn with `ROTATE`; the lines of a hatch move and turn with it. 1.005 is shown as 1.01, not 1.00.
- `XOPEN` opens an attached drawing (it always ended in an error). The room template has all four walls.
- Layers that `GEAR`, `TRACE` and others make go away with `U`.
- *Esc* while a file is read no longer puts a senseless word into the next command.

*Windows, keyboard, touch*
- **Touch screens:** one finger draws and selects, two fingers zoom and pan, three turn the 3D view, a finger held still is the right button. Tried with simulated fingers, not on a real device.
- `F12`, `Ctrl+O`, `Ctrl+S` and `Ctrl+F` work everywhere in the desktop app. PDF, STEP and pictures can be dropped on the window. Tool Palettes can be read again (black on white).
- **`OCRTEXT` works in the desktop app.** Its program files are compared with the tested ones before they are run.
- The installer no longer links `.stl` files to Cadora, which cannot open them, and no longer adds a firewall rule that nothing needed.
- **User guide:** units, touch, new editing options, pictures and PDF to drawings, cold forming; three command names in it did not exist. The licence guide now says that every key needs the Computer ID. The privacy policy names the Computer ID and the one-time download of `OCRTEXT`; both were missing.

*Not done yet:* names, paper and orientation of layouts and object groups are not written to DWG and DXF; Cadora does not say yet which objects of a foreign file it cannot read and would lose on *Save*; colours of STEP files are not read; curved faces go to IGES in small pieces.

## v1.2.189
- **`PARTTOFORGE`, *Press the head* no longer needs another program.** Cadora now has its own solver for the cone preform and the finish blow of a hexagon or round head, with or without flange. It runs in the desktop app and in the browser, beside the window, and can be cancelled. The desktop app can still use CalculiX to compare (*Solver*).
- **How far it was checked:** plain upsetting against the formula (within 0.5 % for the middle of a step), and one flanged M10 hexagon head against CalculiX: 90 and 85 kN at half the stroke, 393 and 398 kN at its end with medium elements, 378 and 468 kN with coarse ones. Between 70 and 95 % of the stroke the own solver gives 20 to 60 % more. No trial in a press. See `docs/FEA-VALIDATION.md`.
- **What it does not do:** no springback, no heat, no stress in the tools. A finish blow in a closed pocket that is nearly full can stop before its end (in trials between 68 and 94 % of the stroke); then Cadora says NOT COMPLETE.
- **A cone punch with no more room than the metal is now told.** Its load shoots up in the last hundredths of a millimetre.
- The 2D and 3D FEA pages of the Forming Studio still need CalculiX (and Gmsh for 3D).

## v1.2.188
- ***Press the head*: new meshes no longer fold over at the inner corner between head and flange.** With a finer mesh a blow could stop there before its end. The elements now stay apart at such corners. Tried with 108 head shapes (flat and conical flanges, small and large roots): the old method had a turned over or nearly flat element in all of them, the new one in none. The loads of the heads solved again stay the same at 95 % of the stroke and differ by up to 4 % at its end. The solver can still bend elements strongly within the last step; the result says so when it happens.
- **A blow now begins where the punch first touches the head, wherever that is.** Before, only the middle of the head was looked at. The cone preforms that `PARTTOFORGE` plans touch there first, so their results do not change; it matters for preforms that already have a collar.
- **The note about the load is more careful:** a much stiffer contact gave up to a third more load, at 95 % of the stroke too. It said a quarter, for the end only.

## v1.2.187
- **Forming Studio, 2D and 3D FEA and *Press the head* on older Windows builds of CalculiX: the results were read wrongly, by Cadora, not calculated wrongly.** Those builds write positive numbers side by side without a blank, and Cadora took the first digit of the next number for a part of the exponent. This stopped *Run 2D FEA* at 1 or 2 % of the stroke and gave heights after springback of thousands of kilometres. Repeated here with the same faulty numbers, corrected, and both stages concerned now go to the end. The reason given with v1.2.186 (a solver that does not recover from a repeated step) was wrong.
- **A springback result with senseless numbers is no longer shown in green.**
- ***Press the head* with a hexagon: every new mesh took metal from the edges and gave it to the flats.** The edges and the flange were shown too empty at the edges. Corrected; loads change by a few percent. **Please run hexagon heads again that were solved with v1.2.184 to v1.2.186.**
- Hexagons with a large edge radius had dented flats in that calculation. Corrected; with the radius that the plan uses the difference was very small.

## v1.2.186
- **Forming Studio, *Run 2D FEA* stopped at 1 % of the stroke on some Windows computers although the self-test passed.** Just where the metal begins to yield one step did not converge at once and had to be repeated; some Windows builds of CalculiX do not recover from that. The job now goes in equal steps that did not have to be repeated in any of the stages tried. The loads stay the same (within 0.2 %).
- **A job that dies at the beginning is now always tried in other ways** (shorter steps, then two other equation solvers). Since v1.2.184 this was left out once the self-test had passed: my mistake.
- **Results of a solver that broke down are no longer used or shown.** Before, the new mesh was built on senseless numbers and ended in an error. The line with the result now tells the time of the run, and that a stopped run is no result.
- **`PARTTOFORGE`, *Press the head*: 3D picture and load graph.** Turn the head with the mouse, zoom with the wheel, cut it open, and go through all steps of both blows; the load graph marks the step that is shown and gives the values under the mouse. Both can be saved as pictures, the load as CSV. A head job that does not get through is asked again with other steps. For a hexagon head with flange the load at 95 % of the stroke came out 92 instead of 101 kN, at the end 170 instead of 175 kN: the size of the scatter that the page tells.

## v1.2.185
- **`PARTTOFORGE`, hexagon notes corrected:** with a wire too thick for the hexagon they still said GOOD and named a preform wider than the hexagon, although the plan above was marked RISK. Now they say that it does not fit, how thin the wire must be, and to check the shank diameter. For all other parts the notes name the same preform as the station, and the estimated corner pressure follows from it.

## v1.2.184
**PARTTOFORGE presses the head step by step, gives the tools of every station, and the solver no longer gives up at the start.**
- **Press the head** (desktop app with CalculiX): cone preform and finish blow, hexagon or round head, with or without flange, solved in 3D on one twelfth of the head with new elements after every step. Shows the sections, the load, how far the edges and the flange are filled. About half a minute with the coarse mesh, some minutes with the medium one. **The load at the end of the stroke is a rough value:** between two contact settings it differed by about a fifth. Folds, bending, heat and metal going into the shank are not seen. A blow that does not reach the end is marked and gives no result.
- **Tools of every station:** extrusion die, cone punch, finish punch and heading die, each with insert, ring and interference, and *Draw Tools in 2D* with dimensions. Radii, angles and gaps are usual start values, not calculated.
- **Cone preforms with real sizes:** wide enough to stay short, narrow enough to go into the finish punch. Before, the preform was only given as a cylinder that could be wider than the hexagon.
- **Thread:** type M8, M8x1 or 1/4-20 UNC and the shank gets the diameter to roll the thread from. **Flange cone** angle counts in the volume. **Another wire:** click its row.
- **Interference is now given on the radius and on the diameter.** Before, the page did not say that its value was on the radius: on the diameter it is twice as much. Insert and ring are now 2.4 and 4.8 times the bore, as in Forming Studio; the two gave different stresses before.
- **Corrected: *Draw Stages in 2D* drew outlines that could not be seen** (since v1.2.178), only the texts showed. Drawings saved with them show them now.
- **Solver that stops within the first percent of the stroke:** the job is asked again with another equation solver, and the one that works is kept. The self-test now has a second part with friction, because the first part alone could pass on a solver that fails in real stages. Result files with three-digit exponents are read. This was reported from a Windows computer; it could not be reproduced here, so please run the self-test again there.

## v1.2.183
- **Forming Studio Scroll, Self-Test & Windows FEA Solver Fixes (`webcad/css/style.css`, `webcad/js/forming-studio.js`, `webcad-desktop/src-tauri/src/fea.rs`):**
  - Fixed CSS Grid scrolling inside `.fs-modal .fs-shell` / `.fs-main` (`min-height: 0; grid-template-rows: minmax(0, 1fr); overflow: hidden`) and preserved `#fsMain` `scrollTop` on same-page updates, plus `user-select: none` on modal buttons to prevent accidental drag `🚫` cursors on Windows WebView2.
  - Added immediate **Self-Test result banner** directly below `Run Self-Test` and surfaced solver `log_tail` lines + urgent log box directly below the stage status banner when CalculiX stops early or errors, eliminating the need to scroll to read errors.
  - Improved Windows `ccx` / `gmsh` auto-detection in `fea.rs` to scan subfolders and versioned executables (`ccx_*.exe`, `gmsh*.exe`) inside `C:\CalculiX`, `C:\gmsh`, `Program Files`, and `Downloads`.

## v1.2.182
- **`PARTTOFORGE` Hex Corner-Filling Solutions (`webcad/js/part-to-forge.js`):**
  - Added **Head Shape** selector (`Round / Cylinder` vs `Hexagon (AF)`) preserving existing round-head defaults and test formulas.
  - Exact hex head area (`(√3/2)·AF²`, fixing the `~10.3%` underfill error of cylinder AF approximation) and exact across-corners bore (`AC = AF / cos(30°)`) for carbide die insert sizing.
  - Added `analyzeHexFill()` corner-fill analysis & shop remedies: **Button Preform (`Ø ~ 0.94·AF`)** enforcement before **Finish Hex Heading**, corner radial flow distance, corner-fill hydrostatic pressure factor (`cornerFillPressureMPa`), minimum hex corner fillet radius (`R_min`), punch air-vent diameter (`Ø`), and double shrink-ring / coating / warm-heading alerts when corner pressure is high.
  - Added Hex Corner-Filling UI card + HTML report notes and unit tests in `webcad/tests/part-to-forge.test.js` (**90/90 assertions passed**).

## v1.2.181
**Forming Studio: your own material, five more alloys, and closed 3D dies.**
- **Own material** (page *Billet & Material*): from a test curve (CSV), from a certificate, or from K and n. The formulas, both solvers and `PARTTOFORGE` use it, it is saved with the study in the drawing, and the report says where the values came from. Use it for alloys such as Monel 400, A-286 or 302HQ, for which we found no published curve.
- A certificate with yield and tensile strength only is accepted, with a warning: for stainless steel and brass the loads can really be up to 30 % higher. Enter the uniform elongation as well, or a test curve.
- **Five more materials with a published curve:** 1045 hot rolled, 4135 annealed, 2024-T4, 6061-T6 and phosphor bronze C510. 27 in all, 13 of them published.
- **3D heading dies go to the end of the stroke.** Dies with a bore and a pin stopped at 37 to 88 % before. Three of them were solved to the end with the coarse mesh: chamfered edge with 1018 and with 304 stainless, rounded edge with 1018. The loads are 6 to 10 % above the formula for an open head. Other shapes can still stop early; the page says how far it came. Such a job takes about 5 to 20 minutes.
- Damage and the Johnson–Cook curve are no longer shown for materials without such values.

## v1.2.180
**Forming Studio: the solver result can be looked at, and 3D works for open tools.** Please work out designs of `PARTTOFORGE` made with v1.2.178 or v1.2.179 again.
- **Result viewer:** click in the section for stress, strain and movement at that place; *Path* draws them along a line between two points; a slider turns everything below a limit grey; all time steps with *Play* and *Save Video*. The part can be shown and probed in the 3D view.
- **Run 3D FEA** (needs CalculiX and Gmsh, installed separately): presses the solids of the drawing together with the roles from the *Dies* page, on request with springback. The parts are moved into touch first and the page tells by how much. Checked with real solver runs for a round and a hexagonal bar. **A closed die with sharp edges may stop before the end;** the page says how far it came. The old 3D files could not be solved and are gone.
- **New mesh when needed (2D):** when the elements get too skew or the solver gives up, the formed part gets new elements and pressing goes on. The log tells how often and how good the elements are. Can be switched off.
- **Defects and tool life** on pages 5 to 7 and in the CSV, HTML and printed report: edge filling, folds, die wear, carbide insert and shrink ring, each with PASS, WARN, RISK or **OPEN** (not looked at) and with what it is based on. Wear and life use assumed values and are only good for comparing designs. The numbers of solved stages are kept with the study in the drawing, never the mesh.
- New guide `docs/FORMING-STUDIO.md`: the pages, how to install and check the solvers, how to read a result, and what it cannot do.
- Up to five stages, and a shank length that is held in the die and not upset.
- **`PARTTOFORGE` corrected:** its loads differed from Forming Studio (5 to 14 % too high, or 6 to 22 % too low) and the hand-over changed the design; now both use the same calculation. Shrink-fit stresses follow the exact formula with the working pressure, tension in the carbide is marked as a risk, die steels are no longer offered for the billet, and the result is called what it is: a proposal, not a verified design.
- Friction 0 can be solved. Cancelled and long jobs (up to 4 hours in 3D) are handled.
- 39 cases are compared with formulas by `node tools/run-fea-benchmarks.js`; results and limits in `docs/FEA-VALIDATION.md`.

## v1.2.179
Forming Studio (`FORMINGSTUDIO`): **work out studies made with v1.2.177 again if another material than 1018, 304, Ti-6Al-4V, 6061-O, brass or copper was chosen.**
- **Every material is calculated with its own values.** In v1.2.177 the list showed 26 materials, but 20 of them were calculated as 1018 steel without a word. Now the list, the formulas and the solver files use one and the same table.
- The list says which flow curves agree with a published source (8) and which are typical values that nobody has confirmed (14); the reports say it too. Values of 1006, 1100-O and 7075-O corrected to a published source. Die steels and carbide are no longer offered for the billet.
- The yield column shows the value that is used for the loads.
- The search box keeps the cursor while typing.
- **Springback works** (the program also read the solver time from the wrong column): *Run Springback* forms the part, takes the dies away and shows the height that is left. The exported file of v1.2.177 could not be solved.
- The *Thermo* file is taken out: CalculiX could not solve it, and it has no heat from plastic work. Instead the result can show the temperature worked out from the strain, when no heat is lost.
- **Checks with the real solver**: `node tools/run-fea-benchmarks.js` solves 34 cases (all materials, friction, second blow, ring, shrink fit, springback, heat) and compares them with formulas; results in `docs/FEA-VALIDATION.md`.

## v1.2.178
- **New command `PARTTOFORGE` (`AUTOFORGE`, `FORGEOPT`, `BLANKOPT`) on *Fasteners & Tools → Cold Forming*:**
  - Automatically searches standard ISO/DIN wire diameters, preform cone/upset splits, extrusion pass counts (auto-splits `> 65%` reduction into 2 passes), and `WC-Co` + `H13` **Lamé shrink-fit** interference values to return the **best verified optimal design** (never hides constraint violations).
  - Ranks top candidates with transparent engineering score (`Wire Ø`, `Blank l₀`, `Mass`, `Stations`, `Upset Ratio`, `Peak Load`, `Press %`, `Ring SF`, `Status`).
  - Imports dimensions from active 3D solids (`View3D.solidInfos()`) with automatic non-axisymmetric warning (`symmetryScore`).
  - Stage-by-stage preform strip preview canvas, **Draw Stages in 2D**, **Open in `FORMINGSTUDIO`** handoff, **Export CalculiX `.inp`**, and **Export CSV / HTML** optimization reports.
  - White-background / black-text draggable modal with clear analytical-optimizer disclaimer; zero extra DLLs or dependencies.
- Added unit tests `webcad/tests/part-to-forge.test.js` (`13/13` passed) and regenerated `help-index.json` / `help-index.js` (`544 defs, 280 aliases, 548 indexed`).

## v1.2.177
- **Cadora Forming Studio — Steps 3–8 Upgrades (merged cleanly on top of `v1.2.176` accuracy fixes):**
  - **Page 2 Material Library (`webcad/js/forming-studio.js`):** displays **all 26 alloys** from `FeaMaterials.DB` with **group filter**, **search box**, **Hollomon vs Johnson–Cook (`1/s` vs `100/s`) curve toggle**, and **custom CSV tensile-curve upload**.
  - **Page 6 (`3D Preview & FEA`):** added **Export Thermo `.inp`**, **Export Springback `.inp`**, and **Export Multi-Body `.geo`** buttons.
  - **`webcad/js/view3d.js`:** added **`probeFeaAt(clientX, clientY)`** raycast click-to-probe helper returning exact interpolated `{ point, mises, peeq, disp, safety }`.
  - **`webcad/js/fea-physics.js`:** added `mapAxisymState` (IDW state transfer for remeshing), `detectUnderfill`, `detectFolding`, and `coupledHeatRise` (adiabatic Taylor–Quinney `β=0.9`).
  - **`webcad/js/fea-deck.js`:** added `buildCoupledThermoDeck` (`CAX4T`, `*COUPLED TEMPERATURE-DISPLACEMENT`), `buildSpringbackDeck` (2-step load + `OP=NEW` unload), and `buildMultiBodyGeo` (role-named physical volumes).
  - All tests green (`fea-physics` 32/32, `fea-deck` 23/23, `forming-studio` 37/37, `forming-results` all passed, `registry-consistency` 17/17, `autocad-parity` 5/5).

## v1.2.176
Forming Studio (`FORMINGSTUDIO`): wrong results corrected. **Work out studies made with v1.2.171 to v1.2.175 again.**
- **2D FEA load was 180 times too small.** The solver prints the force of a 2 degree slice; now it is the force of the whole part. The self-test compares the solver with a force that is known exactly.
- **2D FEA with friction**: the value of the friction had no effect. The billet now lies between two rigid dies with real contact and friction, and may roll over onto them.
- **2D FEA of the stage that is chosen**, with the size and hardness the earlier stages left. Before, it always solved the first billet. Extrusion stages and height reductions over 75% are refused, because the model was not made or checked for them. A solver that stops early is reported.
- **Work hardening adds up** over the stages: the load of a second blow was too low (by about 12% for 1018 steel in the two-blow template, more for stainless steel). New: *Annealed before this stage*.
- **Extrusion keeps its metal**: the part is now a head end and a shank (for example Ø16×17 + Ø12×30.2); before, most of the volume was lost. New: *Length pushed through*. Heading after it works on the head end. The load follows the textbook formula with the friction on the container wall.
- **Buckling is checked for two and three blows too** (4.5 and 6.5 diameters). Before, any length passed with two blows.
- **Die pressure** is the peak in the centre of the die; before, it could be lower than force divided by area. At high friction the load is higher than before.
- **Material values** of 1018, Ti-6Al-4V, brass and copper: flow curve, yield and tensile strength now fit together, for annealed metal. They are typical values: use the certificate of your bar for a decision.
- **3D FEA is switched off** until its solver model is finished: it could not be solved.
- The *Ring* benchmark is a ring now (it was a solid disc), and the *Shrink* benchmark has a finer mesh.
- The 2D view says that its colours, bulge and flow lines are an illustration; damage, die wear and frame deflection are marked as a rough guide with assumed values.
- Reports and solver files are saved through the file window of the desktop app.

## v1.2.175
- **Metal-Forming Physics & Validation Expansion (Phase 1+2 foundation toward full enterprise parity):**
  - **New `webcad/js/fea-materials.js`:** expanded reference library with **26 engineering alloys** (carbon/CHQ/boron/alloy/stainless/superalloy/aluminium/titanium/copper/tool steels & WC-Co), including Elastic (`E`, `ν`), Thermal (`k`, `cp`, `α`), Hollomon (`K`, `n`), **Johnson–Cook** (`A`, `B`, `n`, `C`, `m`, `T_m`), **Cockcroft–Latham `C_crit`**, Hardness (`HV`), and custom **CSV tensile-curve importer** (`parseMaterialCSV`).
  - **New `webcad/js/fea-physics.js`:** pure, unit-tested physics & defect engine:
    - **Johnson–Cook** strain-rate & temperature flow stress (`jcFlowStress`).
    - **Cockcroft–Latham** ductile damage & crack-risk evaluator (`cockcroftLatham`).
    - **Hybrid Coulomb + Shear (`m`)** friction traction (`frictionShear`).
    - **Archard** die-wear depth (`archardWear`), **Basquin S–N** fatigue life (`basquinCycles`), and **press-frame elastic deflection** (`pressDeflection`).
    - Exact **Lamé shrink-fit die prestress** (`lameShrinkFit` — carbide insert bore compression + outer ring hoop tension).
    - **2D axisymmetric grain-flow fiber lines** (`traceFlowLines`), **quad mesh quality / remesh trigger** (`checkQuadQuality`), and **deformed 3D surface → ASCII STL** exporter (`buildSTLFromSurface`).
  - **Upgraded `webcad/js/fea-deck.js`:** added `buildGmshTaggedGeo` (OpenCASCADE `Surface In BoundingBox` auto-tagging), `buildShrinkFitDeck` (2-body interference-fit prestress), and `buildBenchmarkDeck` (`upset`, `ring`, `shrink`, `lame`).
  - **Upgraded `webcad/js/forming-studio.js`:** live **Lamé shrink-fit readout** on Page 3; **Export Tagged `.geo`**, **Benchmark decks (`Upset`/`Ring`/`Shrink`)**, and **Export Deformed STL** on Page 6.
  - Added unit tests `webcad/tests/fea-physics.test.js` (`22/22` passed).

## v1.2.174
Sixteen commands that did not do what they said now work.
- **The file arrives**: `ATTEXT`, `ATTOUT`, `DATAEXTRACTION` and `OBJOUT` said that a file was saved, but none came. `OBJOUT` also takes solids that lie in blocks.
- **Tables made with `TABLE`**: `TABLEDIT`, `MATCHCELL` and `TINSERT` now know them. Click a cell and its row and column are offered. `TINSERT` draws the block in the cell, as large as the cell allows. `TABLEEXPORT` writes every row (it wrote an empty file), with signs such as Ø as letters.
- **`MLEDIT` and `-MLEDIT`** edit multilines drawn with `MLINE`: *Close*, *Open*, *Delete*, *Cut* at any point, with or without a gap, and *Join* for two of the same width. Copies and multilines from other files are found by their shape.
- **`DIMJOGGED`** draws the jog. It asks for the place to show as centre, the dimension line and the jog; Enter lets Cadora choose the first and the last. Grips move the centre and the jog. The jog is kept in DXF files.
- **`SURFNETWORK`** makes a surface through curves in two directions, each crossing each of the other, or through curves in one direction only. Curves with sharp corners are refused with a message.
- **`PDFUNDERLAY`** places a page of a PDF to scale behind the drawing, as a picture on the layer *PDF_Underlay*. Its lines cannot be snapped to; `PDFIMPORT` makes lines and text of a page. From DXF and DWG files it comes back into Cadora; other programs see an empty frame, as with every inserted picture.
- **`SETVAR`** and **`SYSVDLG`** show and set variables again, and **`CELTSCALE`** no longer ends with an error.
- **Help list**: 68 commands that were missing are in it, among them constraints, views, visual styles, scripts and the looks of text.

## v1.2.173
- **Fixed `tauri.conf.json` double-comma JSON syntax typo** introduced in `v1.2.172`.
- **Tier 2 Nonlinear FEA (`M4 + M5`) — Full 3D Pipeline, Exterior-Mesh Parser & Post-Processing:**
  - `webcad-desktop/src-tauri/src/fea.rs`: added `build_surface_mesh` exterior-boundary triangle extractor (shared interior faces cancelled out for `C3D4`/`C3D10`/`C3D8`), `run_gmsh_and_ccx` (`Gmsh` STEP→`mesh3d.inp` + `CalculiX ccx`), and unit test `extracts_exterior_surface_for_two_tets`.
  - Registered `fea_run_3d` in `lib.rs` and `feaRun3D` in `desktop.js`.
  - `webcad/js/view3d.js`: added `setFeaMesh` / `clearFeaMesh` Three.js overlay with `vertexColors` jet heatmap (`von Mises`, `PEEQ`, `Displacement`, `Safety Factor`), deformation scaling (`0×`, `1×`, `2×`, `5×`), and real-time `X`/`Y`/`Z` section clipping plane.
  - `webcad/js/forming-studio.js` Page 6: added **Run 3D FEA (`Gmsh+ccx`)** (via existing `Step.toSTEP`), **Show/Clear in 3D**, **Clip Plane slider**, **Tier 1 Analytical vs Tier 2 CalculiX `RF` Force–Stroke comparison chart**, and compact **`Save Summary`** (`doc.formingProject.feaSummary`, no heavy mesh).
- **Fixed `OCRTEXT` edge case:** steel grades like `16X GOST 10160-75` are no longer misclassified as `quantities` in `webcad/js/ocr-text.js` (added regression test in `webcad/tests/ocr-text.test.js`).

## v1.2.172
- **Tier 2 Nonlinear FEA Foundation (`M1 + M2 + M3` — external `Gmsh + CalculiX ccx` bridge):**
  - **New pure deck generator (`webcad/js/fea-deck.js`):** builds monotonic Hollomon `*PLASTIC` tables, built-in structured **2D Axisymmetric `CAX4` `NLGEOM`** meshes (runs real nonlinear FEA with `ccx` alone, zero Gmsh needed!), **Gmsh `.geo`** 3D tetrahedral mesh scripts, **full 3D `*CONTACT PAIR` + `*FRICTION`** CalculiX `.inp` decks, `.dat` reaction-force parser, and `vonMises` stress helper.
  - **New licence-safe Rust bridge (`webcad-desktop/src-tauri/src/fea.rs`):** auto-detects user-installed `gmsh` and `ccx` (same external-process pattern as `dwg.rs` — zero GPL code bundled, zero new Rust crates/DLLs), runs solves inside isolated temp folders with explicit `Command::args`, cancel flag, timeout guard, live `fea://log` events, and fast Rust `.frd`/`.dat` parsing (`U`, `STRESS` → von Mises, `PEEQ`, `RF`).
  - **Forming Studio Page 6 (`3D Preview & FEA`):** added External Solver Setup Wizard (`CalculiX`/`Gmsh` badges, custom path pickers, 1-click Self-Test), Mesh Density selector, **Run Real FEA (`ccx`)**, Cancel, live solver log, deformed nodal **von Mises / PEEQ** heatmap canvas, and standalone `.inp` / `.geo` exporters (works even in browser mode).
  - Added unit tests `webcad/tests/fea-deck.test.js` (`23/23` passed) and Rust unit tests in `fea.rs` (`4` tests).

## v1.2.171
- **New command `FORMINGSTUDIO` (`FORMING`, `FORMCALC`, `SIMFORM`):** Cadora Forming Studio (Tier 1 analytical cold-forming engine) on *Fasteners & Tools → Cold Forming*.
  - 7-page white-background / black-text draggable modal with left Process Tree: Start & Templates, Billet & Material Library, Dies/Punch/Mold Setup, Press & Friction, 2D Forming View, 3D Preview & Video, and Report & Export.
  - Pure analytical math (`σ = K·εⁿ` Hollomon flow curves, volume constancy, friction-corrected press load, trapezoidal work energy, die radial pressure estimate, upset-ratio buckling check, and slider-crank punch velocity).
  - Connects to active 3D solids (`View3D.solidInfos()`) for mold-role assignment (`Upper Punch`, `Lower Die Insert`, `Shrink Ring`, `Ejector Pin`, `Workpiece / Billet`) and coaxial Z-fit settings, with live SVG cutaway schematic.
  - Live animated 2D axisymmetric forming canvas with jet rainbow heatmap (`Strain`, `Stress`, `Flow`), white flow arrows, Force-vs-Stroke and Hollomon charts.
  - One-click launch bridge to `ANIMATE` / `EXPLODEVIEW` for 3D WebM video export, plus offline **CSV**, standalone **HTML**, **Print**, and drawing persistence (`doc.formingProject`).
  - Clearly labeled as **Tier 1 Analytical Estimate — not full 3D nonlinear FEA**; zero extra DLLs or external dependencies.
- Added unit tests `webcad/tests/forming-studio.test.js` (`37/37` passed) and regenerated `help-index.json` / `help-index.js` (`543 defs, 277 aliases, 479 indexed`).

## v1.2.170
- **New commands `ANIMATE` (`ASSEMBLYANIM`, `ANIM`, `MOTION`) and `EXPLODEVIEW` (`EXPLODE3D`):** interactive 3D assembly animation directly on the *Visualize → Render* panel — no extra DLLs, FFmpeg or external dependencies.
  - **Exploded View:** auto-radial from assembly centroid, or ordered along the `Z` (vertical), `X` or `Y` axis (`0–250%` slider).
  - **Turntable & Playback:** `360°` camera turntable orbit, `Smooth`/`Linear`/`Ease In`/`Ease Out` easing, `Reverse`, `Loop`, `Speed` (`0.5×`, `1×`, `2×`), `Duration` (`1–60 s`), and timeline scrubber.
  - **Part Keyframes (step-by-step assembly):** per-solid `DX, DY, DZ` translation, center-compensated axis `Spin°` (`Z/X/Y`), and `Opacity (0–100%)` keyframes saved inside the drawing (`doc.animation`).
  - **Offline Video & Frame Export:** exports **`cadora-assembly.webm`** via built-in `canvas.captureStream(30)` + `MediaRecorder`, plus instant **Frame PNG** export.
  - White-background / black-text draggable floating panel; closing resets all solid transforms without mutating geometry.
- Added minimal Three.js transform/opacity animation bridge in `webcad/js/view3d.js` (`solidInfos`, `applyAnimPose`, `resetAnimPose`, `renderFrame`, `animCanvas`).
- Added unit tests `webcad/tests/assembly-anim.test.js` (16/16 passed) and regenerated `help-index.json` / `help-index.js` (`542 defs, 274 aliases, 478 indexed`).

## v1.2.169
- **The 3D makes itself while you draw**: with 4 Views on, draw the part in Top, Front and Right, and its solid appears in all views. Change a line or a size, and the solid follows after a short pause. Undo and redo take the solid along.
- **Two views are enough** for most parts, or one view and a thickness (`LIVE3D` > *Thickness*, or a line in another view as long as the part is thick). A hole is a circle in one view and its hidden lines in another. Turned parts, cones, domes, bosses, pockets, slots, slanted faces and rounded corners are read.
- **A note beside the name of the 3D view** tells how it stands: *Live*, *Draw the height*, which sizes do not agree (*Width: Top 160, Front 80*), or how many lines do not fit. A click on the note selects them. When two parts have the same views it shows *Shape 1 of 2*, and a click shows the next one.
- **New command `LIVE3D`**: on or off, thickness, next shape, and *Keep*, which makes the solid an object of its own. A solid that you change by hand is left alone from then on.
- The 3D is a help, not a check of the drawing: compare it with what you mean. Ellipses, splines and free forms are not used, all lines are read as one part, and a drawing in one plane only is left as it is.
- **With several views, a point that is typed in Front or Right** now counts in the plane of that view, as a click does: `20,10` in Front is X 20, Z 10. The view from Top and a single view stay as they were.
- **Zooming with the wheel is one step back** (`ZOOM` > *Previous*, Undo) also when the computer is held up for a moment in between; it became two steps.

## v1.2.168
- **4 Views**: Top, 3D, Front and Right together on the screen. What you draw or change in one view shows in all of them at once. A click in a view makes it the one you work in (blue frame); what you draw there lies in the plane of that view.
- **How do you want to start?** At the first start Cadora asks: **Normal** (one large drawing area) or **4 Views**. With *Always start this way* it does not ask again. You can change it at any time: the *4 Views* button in the status bar switches, a right-click on it shows more choices, and *Settings* has *Start with*.
- **Every view zooms and pans by itself.** The wheel works in the view under the pointer. A double-click on an empty place, or the button beside the name, makes a view large and brings the four back. *Keep Top, Front and Right in line* moves and zooms these three together.
- **The name of each view is shown on the screen only.** It is never in a print, PDF, SVG, picture, DXF or DWG.
- **`VPORTS`** now really shows one, two, three or four views (Single, 2H, 2V, 3, 4, Large, Fit, Keep in line). Before, it only wrote a message. New command `FOURVIEWS` switches between 4 Views and one view.
- **Fixed: a picture (PNG, JPG) saved from a 3D view** shows what is on the screen, with its texts. Before, it showed the 2D view behind it.

## v1.2.167
- **`3DTO2D` proposes geometrical tolerances (GD&T)**: the sheet now also shows datum letters, flatness, perpendicularity, run-out and the position of holes. Turned parts take the axis of their largest diameter as datum A, other parts their largest flat face that lies square to the views, and two sides (A, B, C). The sizes that locate the holes stand in a frame, because they are exact sizes there.
- **They are proposals.** The values are those of the general tolerance tables ISO 2768-H, K or L. For the position of holes that standard gives no value: there twice the linear tolerance of ISO 2768-1 is taken. The sheet says so. Check every value against the function of the part before you release the drawing.
- **New command `GDTCLASS`** (*Tools > Geometrical Tolerances of the Drawing...*): class H, K (at the start) or L, or None to leave them out. The sheet that is shown is renewed at once.
- `VIEWUPDATE` keeps the tolerances you changed or moved and does not bring back those you erased. Sheets from earlier versions stay as they are until you give `GDTCLASS`.
- No tolerances are proposed for several solids together, meshes, slots, threads and cross holes of round parts.
- **Fixed: feature control frames and datum symbols**: the text stands in the middle of its frame, the triangle of a datum stands with its base on the surface, and its letter stays upright. Symbols in existing drawings are shown this way too.
- **`PDFTO3D`, `TRACEIMAGE` and `DRAWCHECK` know these frames**: the value of a tolerance is not taken for a size of the part, a datum letter not for a view, and a framed size is read like any other.
- **Fixed: `PDFTO3D`**: a part with rounded edges was sometimes left as 2D only, when the file held tiny leftover pieces of lines at the corners. The note of a hole was sometimes taken for the distance between two views.
- The names of other companies' products were taken out of a tip and a tooltip.

## v1.2.166
- **`TRIM` cuts hatches**: click the part of a hatch that should go, up to the objects that cross it. The part is shown before the click. Holes, curves, gradients and solid fills are cut too; the hatch stays one object and keeps its pattern.
- **The outline of a hatch has grips**: click a hatch and drag a corner, a whole edge, an arc, or the radius of a round outline or hole. The menu of a grip offers *Add Vertex*, *Remove Vertex*, *Convert to Arc* and *Convert to Line*.
- **Hatches follow their boundary**: when the lines, circles or polylines around a new hatch are moved or changed, the hatch goes along, also in copies made together with the boundary. A hatch that is trimmed or whose own outline is dragged stands alone from then on. Properties shows *Follows boundary*.
- `HATCHSETBOUNDARY` takes every closed object, with its arcs, and the hatch follows it.
- **Crosshair size in 3D**: the size from the settings now counts in the 3D view too, and the crosshair has the same shapes there as in 2D. New command `CURSORSIZE` (1 to 100 percent).
- **Style and colour of the cursor**: crosshair with a box, without a box, with a centre dot, in the colours of the axes, or an arrow. Any colour, line width 1 to 3 pixels, dashed lines, and the size of the pick box. All of it is in *Drafting Settings, Units & Display* with a picture of the cursor, and in `CURSORSTYLE`, `CURSORCOLOR` and `PICKBOX`. It counts in 2D, on layouts and in 3D. A colour that would not be seen on white paper gives way to a dark one there.
- **Fixed: objects pasted into another drawing landed far away** when a block was among them whose own point lies far from what it shows (sheet frames often do). They now lie where you click. Pasted dimensions keep the look they had in the drawing they came from.
- **`PDFTO3D`, `DRAWING3D`, tracing and `AIDRAWING`** turn the view to the new 3D part at once. Before, a drawing that held something far away showed only dots.
- **Zoom All and Zoom Extents** tell when the objects lie so far apart that they look like dots, and where the few far ones are.
- **`RECTANG` takes typed sizes**: click the first corner, type the length, press Tab (or Enter), type the width, press Enter. The pointer shows to which side the rectangle goes. The sizes are shown at the pointer while you draw. Two clicks work as before.
- **Fixed: a command typed quickly after `UNION`, `SUBTRACT`, `INTERSECT` or `SLICE` could stop by itself** when the 3D result arrived. What you type meanwhile now waits for the result and then goes on. Esc drops it.

## v1.2.165
- **Check a drawing (`DRAWCHECK`)**: compares what is written with what is drawn and lists the faults in a window. It works on drawings from a PDF and on drawings with dimensions. Nothing is changed until you press a button, and every change is one step of undo.
  - *Not to scale:* sizes, circles and holes that are drawn otherwise than they are written. **Redraw** moves the lines to the written size, with their dimensions, hatching and texts; **Redraw all sizes** does all of them. Or the number is changed instead.
  - *Contradictions:* chains that do not give their total, across flats and across corners that do not fit, two views that disagree.
  - *Name and shape:* "bi-hex", "hexagon", "square" or "octagon" is written, another figure is drawn. You choose A (as drawn) or B (as written).
  - *Missing:* circles and overall lengths without a size, nominal diameters without a tolerance or fit. **Mark red** puts a note there.
- **3D from the open drawing (`DRAWING3D`)**: makes the solid again from the corrected 2D drawing.
- **`PDFTO3D`** reads more drawings by itself: holes with corners that get wider inside, an insert in a ring, views that are drawn at different scales, sizes such as `A/F 14`, `A/C 16.17 (REF)` and `Ø28 nominal`, part numbers in rings.

## v1.2.164
- **Threads (`THREAD`)**, one command for 3D and 2D: metric coarse and fine, UNC, UNF, BSW and BSF, right- and left-hand.
  - In 3D one click on a rod or a hole of a solid cuts a real thread. The size follows from the diameter or is chosen; the pointer shows the turns before the click. On a flat face it makes tapped holes and studs, in a free place threaded rods.
  - In 2D it draws the view from the end on a circle and the view from the side between two points, with simplified lines or with the teeth, and writes the size.
  - `3DTO2D`, drawing views and `FLATSHOT` show threads by thin lines and tell their size.
- **Letters on solids (`EMBOSS`, `ENGRAVE`)**: type the letters or click a text, click the place on a flat or round face, give the height or depth. Every font and language, symbols, bold and italic. `EMBOSS` in a free place makes solid letters.
- Threads and letters stay in the feature history, where length and height can be changed or the feature switched off.

## v1.2.163
**New**
- **Bold, italic, underline, overline and strikethrough** for every text: single words in the text editor (buttons, `Ctrl+B`, `Ctrl+I`, `Ctrl+U`), whole texts, leaders and dimensions with the new buttons of the *Annotate → Text* panel or in Properties, words in table cells, and text styles. The look is drawn, printed (PDF, SVG) and kept in DXF and DWG. The text editor shows words as they will look, and keeps the sizes, colours, fonts and tabs that a text already has.
- **Symbols (`SYMBOL`)**: a window with more than 500 signs in twelve kinds, to find by name or number. It writes into the text editor, the command line and fields, or places the sign in the drawing.
- **Calculator (`QUICKCALC`, `CALCULATOR`)**: normal and scientific, with memory, a list of what was calculated, and distances, angles, coordinates, lengths and areas taken from the drawing. The calculator on the command line is still there as `CAL`.

**Saving and opening DWG and DXF** — drawings that were saved with an earlier version should be compared with their original.
- **Ellipses no longer vanish** after Undo, Redo, opening or recovery. This fault was in Cadora since v1.2.70.
- 3D solids and inserted pictures come back into Cadora from DWG and DXF. Other programs still see solids as faces and such pictures as empty frames.
- Signs such as Ø ± ° and letters of all languages stay right in leaders, tables, dimensions, long texts and in the names of layers, blocks and styles, also in DWG 2000 and 2004.
- Blocks stay where they are when they have different base points, and blocks in rows and columns (MINSERT) are read whole.
- Leaders with several arms from other programs keep their arrows and their text, filled arrows no longer get more lines with every save, and tolerance boxes with two rows stay so.
- Dimensions keep their decimals and what was changed for one dimension: arrows, colours, sizes, text place and style. Dimension styles do, too.
- Layers keep Off, Frozen, No Plot, transparency and description. "No plot" of other programs is obeyed.
- Texts keep their width, and closed splines stay closed.
- **Layouts:** a drawing from another program no longer loses the view in its layout when it is saved as DWG, the sheet of a layout is no longer shown as a view, and a single layout keeps its name.
- Desktop: DXF 2004 to 2018 can be saved again; it always ended with "Save failed".
- **Damaged DWG files** no longer freeze the program. They are read on a thread of their own and given up with a message.

**Working**
- **Copy and paste between drawings** brings blocks, layers, text styles and dimension styles along.
- **Undo** goes back many more steps in big drawings and drawings with pictures.
- `Ctrl+R`, `Ctrl+Shift+R` and `F5` no longer load the program again, which closed all drawings without asking.
- After a crash: backups are deleted only after a clear yes, and a backup is also written while a command runs.
- `DCCONVERT` makes real dimensional constraints. Before, no command worked in that drawing any more.
- **PDF:** letters that the fonts of a PDF do not have (Telugu, Hindi, ₹ ⌀ ≤ ≥ Ω ½ and others) are printed as they look on the screen, not as "?". Parts of a dimension keep their own colours.

## v1.2.162
- **PDFTO3D: a flat on one side of a turned part is a flat.** When only one side of the section steps in, the part got a groove all around. Now it gets a flat on that side, in the depth and length that are written, and the command line says so. A slot or a keyway can look the same in such a view, so check it. What is too short or too deep for a flat, such as a hole in one side, is not made, and the command line says where.
- PDFTO3D: an insert with crossed hatching stays a part of its own. It could be joined to the holder around it.
- The name and the version in the **About** window, and the title of the licence window, can be read again: they were black on dark grey.

## v1.2.161
- **The bore is no longer lost.** The 3D part from a traced section could come out as a solid disc when only part of its hatching was found. Thick sections with long hatching lines are now read as sections, and the bore gets the size that is **written**, also when its line has another length. The command line then names both: *made with the number: Ø190 (the line measures Ø150)*.
- **No 3D part instead of a wrong one.** If the drawing shows a diameter or a long edge that is not in the part, no part is made, and the command line says which one is missing. The same holds for PDFTO3D and TRACEIMAGE when the part shows less than 75% of the lines of the views. The 2D drawing is made as before.
- **PDFTO3D: rings with a slanting slit** in the wall are made with the slit, in the width and angle that are written. Dashed lines that a CAD program wrote dash by dash, also very short ones and slanting centre lines, are recognised, and a bore whose dashed lines lie a little beside its circle takes the size of the circle.
- **PDFTO3D: sets of parts in one section.** The arc that carries the arrow of a radius dimension no longer counts as part of the outline. Because of it, the view from the end was not found: a hexagon hole became a round one, and an insert was not divided into its segments. A countersink now runs on into the flats of a hexagon hole, a chamfer that is missing in one half of the section is taken from the other half, and a title such as *2ND TOOL SET* is no longer listed as a size.
- TRACEIMAGE: a sheet with much hatching that lies askew by less than a degree is set straight, too. Before, the slant of the hatching hid that of the sheet.
- The offline reader of numbers: a zero with a stroke through it is read as a zero and not as Ø, and a number whose decimals could not be read is marked as doubtful instead of being taken as certain. In a test with 1,200 numbers in kinds of lettering that it was not trained on, numbers that were wrong but called certain fell from 75 to 3; 93% were read correctly. With lettering that it knows it is 99.8%. **Compare every size with the original.**
- **Saving:** edits that are made while a drawing is still being written are no longer marked as saved, a second save waits until the first has finished, and closing asks again while something is unsaved.
- **DXF:** open elliptical arcs stay elliptical arcs, on opening and on saving; before, they became polylines. BREAK, JOIN, OFFSET, TRIM and PEDIT work on them as they did, and what they leave is made of polylines or lines. The colour true black (RGB 0,0,0) is kept.

## v1.2.160
- TRACEIMAGE reads scanned production sheets far better: technical lettering with an open 4, slender arrow heads, leaders with R whose line does not point at the centre, square sections such as □18x12, figures that touch each other, small notes beside large figures.
- **Drawings that are not to scale.** On many old sheets only the numbers were changed, not the lines. Cadora now notices this and says so. The dimensions then show the **number that is written there**, as text, not the length of the line. A number that is not clear is red with a question mark, for example `244 ±1 ?`; where none could be read, the length is shown in red. No 3D part is offered, because made from lines of the wrong length it would be wrong.
- PDF pages from office scanners are read as finely as they were scanned. Such pages often hold a coarse coloured picture with a finer black layer over it; before, only the coarse one counted.
- Black and white scans (without grey) are made soft at the edges first, so that arrow heads are recognised. Scan them with 300 dpi: at 200 dpi, lying askew, many dimensions are still missed.
- Setting the lines to their numbers no longer loses a dimension. Where the lines cannot be set to a number that agrees, the written number is shown.
- Dimension lines are no longer taken for outlines when the hatching is a little finer than they are, and a long line that the scanner bent slightly is no longer taken for a piece of a huge circle.
- Still so: TRACEIMAGE reads only the numbers at dimension lines, no threads or angles (for notes and tables there is `OCRTEXT`), and a number can be read wrongly or not at all. **Compare every size with the original.**

## v1.2.159
- **New command `OCRTEXT` (`READTEXT`, `IMAGEREC`, `OCRPACK`) — optional offline full-text OCR** on the *Insert → Import* panel (**Read Text (OCR)**). Uses Tesseract.js (Apache-2.0) loaded lazily either from user-imported local files (air-gapped) or a one-time explicitly approved download (`eng+rus` default, or custom language codes), cached in IndexedDB for offline reuse.
  - Pre-processes small/low-res scans (`2×` upscale + mild contrast stretch) before reading.
  - Places editable `TEXT` entities on layer **`Text (OCR)`**; low-confidence lines (`< 60%`) are marked red (`color 1`). Never silently overwrites measured dimensions.
  - Extracts and summarizes detected engineering callouts on the command line (threads like `M3-6H`/`M2-6H`, diameters `Ø...`, radii `R...`, roughness `Ra...`, EN/RU quantities like `4 places` / `4 отв.`).
- **`AIDRAWING` high-zoom regions & wide overlapping strips:** wide sheets (aspect `>= 1.6`, such as wide multi-view drawings) now automatically send the full sheet plus three enlarged overlapping strips (left, middle, right) so small blurred callouts are easier to read without seam cuts. Added `mergeRegions()` and `wideStrips()` helpers (no double-counting instruction added to the prompt).
- **`tools/figure-net/` expanded (`FULL=1`):** added full-alphabet training support (`0–9`, `A–Z`, `a–z`, `Ø`, `±`, `+`, `-`, `.`, `/`, `:`, `°`, `%`, `(`, `)`, `=`, `*` — ~70 classes, saving `classes` metadata in `.npz`, auto-scaling `(32, 64, 192)` CNN architecture) ready for GPU / Google Colab training, while keeping the existing lightweight `figures.js` weights untouched.
- Added unit tests `webcad/tests/ocr-text.test.js` and region/strip tests in `webcad/tests/drawing-ai.test.js`. Regenerated `help-index.json` / `help-index.js` (`528 defs, 260 aliases, 463 indexed`).

## v1.2.158
- AIDRAWING says after every drawing how many tokens it used: how many were sent, how many were received, and in how many requests, also when the answer was cut off or of no use. No price is shown, because prices differ from model to model and change: look them up at your provider. A model on your own computer costs nothing.
- TRACEIMAGE: the sharpening that came with v1.2.157 is now used only for small pictures (an A4 sheet with up to about 150 dpi), where it helps. On good scans with 200 dpi and more it could break lines, and the 3D part from the views came out wrong more often.

## v1.2.157
- TRACEIMAGE: low-resolution and soft-blurred scans now get an edge-aware (coring) unsharp mask before tracing when paper grain is low (`g.s < 0.03`), sharpening blurred lines and text without amplifying flat paper noise. Heavily grainy scans stay protected.
- TRACEIMAGE: lower text-blob seed threshold (`2.2 × W` instead of `3 × W`) so blurred, thickened small digits on low-DPI scans are still grouped into text rows.
- TRACEIMAGE: reports honestly on the command line when sharpening was applied so small text and red `Check` frames can be verified carefully. Low-pixel/blurred scans cannot be traced with 100% certainty; check every size against the original drawing.
- Added regression tests for low-res blurred scans and heavy-grain noise safety in `webcad/tests/trace-picture.test.js`.

## v1.2.156
- **From a scan to 3D, inside Cadora.** After TRACEIMAGE has settled the real size, it offers to make the 3D part from the traced views. This works without internet, for turned parts and for parts with a front view and views level with it. The command line says how many of the traced lines the solid shows. When the views or numbers are not clear enough, it says why and leaves the 2D.
- The clean-up before the 3D part closes corners and roundings, joins broken dashed lines, sorts out centre lines and hatching, and leaves out scraps of letters.
- **New command AIDRAWING (AI Reads Drawing on the *Insert* tab), optional.** An AI service of your choice looks at a scan, a photo or a picture page of a PDF and describes the part; Cadora checks that description, builds the solid from it, and can make a dimensioned 2D sheet of it.
  - You need an API key of your own from a provider; the provider bills you for each use. A model on your own computer that can look at pictures works too.
  - Cadora asks **every time** before the picture is sent, and Enter means No. In company mode nothing is sent to a hosted service.
  - The result is compared with the lines and numbers that Cadora traced and read itself, and differences are listed. It is a proposal that you keep or refuse. **An AI can misread a drawing: check every size.**
- AI assistant: requests no longer contain a setting (temperature) that newer models refuse. Before, those models answered with an error.
- PDFTO3D and TRACEIMAGE put a new drawing beside what the drawing already holds. Before, it was put on top of it.
- Pressing Esc while a command waits for something slow, and starting another one: the late result no longer disturbs the new command.

## v1.2.155
- TRACEIMAGE reads the numbers at the dimension lines of a scan or a photo. This happens inside Cadora: no internet, the drawing does not leave the computer.
- **The real size comes from the numbers.** When several numbers agree with the lengths of their dimension lines, the command line says how many and pressing Enter takes that size. Before, one size always had to be given by hand. That is still possible.
- Lines, circles and hole distances whose number agrees with them are set to the number: 34.9 in the picture with 35 written at it becomes 35.
- Every measured size is compared with its number. Where the two differ, the dimension is red and shows both, for example `25.2 (30?)`, and the command line lists it. That happens when a drawing is not true to scale, or when a number was read wrongly: look at the picture and decide.
- Ø and a plain tolerance such as ±0.1 are taken over when they can be read clearly. Other tolerances, threads, angles and notes are still for you to add.
- Small or blurred numbers, and those written by hand, cannot always be read. Then the dimension stays as measured and the command line says how many were not read.

## v1.2.154
- New command TRACEIMAGE (AUTOTRACE): a scanned or photographed drawing becomes lines, arcs and circles that can be edited. It takes a picture file (PNG, JPG, WEBP, BMP), a picture that is already in the drawing, or a page of a PDF that is only a picture. Find it as **Trace Picture** on the *Insert* tab, or drop a picture on the window.
- Outlines, thin lines, hidden lines, centre lines, hatching, dimensions with their arrows and letters are sorted into layers. The picture stays under the trace, faded, on a layer of its own.
- A sheet that lay askew is turned straight, and a photo taken from the side is set straight first. Lines that are nearly level, upright or parallel are made exactly so, corners are closed, equal circles get the same size.
- One known size brings the whole drawing to its real size. Where the picture is exact enough, sizes such as 12.98 become 13; a step of your own can be given, or none.
- Once the real size is settled, the dimension lines in the picture become real dimensions that can be edited: horizontal, vertical, aligned, one behind the other, with arrows outside, and diameters at a leader. Their values are **measured between the traced lines, the numbers in the picture are not read**. Doubtful ones are red and have a ? in the list on the command line. Tolerances, threads, angles and notes are for you to add. If nobody knows the real size, no dimensions are made.
- The trace is checked against the picture: the command line says how much of the ink has a line on it, places without a line are framed in red on the layer *Check*, and doubtful lines are red.
- Other letters and numbers are drawn as lines, they are not read. No solid is made from a picture: correct the 2D and use EXTRUDE, REVOLVE or REBUILD.
- PDFTO3D and PDFIMPORT offer the trace when a page is only a scan or a photo. Before, they stopped there.
- PDFTO3D: a slow or busy computer now builds the same solid as a fast one, it only takes longer. Before, it could run out of time and leave something out.

## v1.2.153
- PDFTO3D: parts that look different from each end now come out right. The views from both ends are used together with the section: a hexagon, oval, square or flattened collar on one side and a flange on the other, each with its own holes. Before, only one of the end views was used and the other end came out round or without its holes.
- PDFTO3D reads what is written about holes: number, diameter, THRU or depth, thread and tapping drill, countersink, counterbore and bolt circle ("6x M3 x 6 DEEP, DRILL Ø2.5 x 8 DEEP ON Ø42 PCD"). Threads stay plain holes with the size of the drill.
- PDFTO3D also reads drawings with only one view from the end, and drawings on which the section stands upright. The command line says when no view shows the shape of an end or the depth of a hole and what was taken instead.
- PDFTO3D says for more parts how many of the drawn lines the solid shows, and gives each note only once. A part of which nothing is left after the cuts no longer stops the command.
- 3D view: a selection window can be drawn by click, move, click as in the 2D view, also while a command asks for objects. Before, the window disappeared when the mouse button was released. The two-click crossing window of TRIM and EXTEND in 3D works the same way.
- INSERT: a block stands exactly at a point that was typed. Before, it was moved beside a line that was close by. A point that is clicked beside a line still lines up with it.

## v1.2.152
- DXF and DWG: heights and directions are read and written for every kind of object. Drawings from other programs with raised objects, objects on the front or a side, slanting ones, rising lines, and blocks with heights inside now stand in the 3D view where they belong. Before, most of them lay flat at height 0.
- DXF, DXF R12 and DWG: what you draw in the Front or Side view, on the face of a solid or at a height lies in the same place for other programs too, dimensions, texts, hatches, wipeouts and tables included.
- An object that another program moved, raised or turned lies where that program put it when the file comes back.
- A 2D drawing that was made completely on an upright plane opens flat, as such DWG files already did.
- 2D view: TRIM, EXTEND, FILLET, CHAMFER, OFFSET, BREAK, JOIN, STRETCH, LENGTHEN, HATCH, tangent circles, dimensions, snaps and grips work on objects at different heights and on rising lines as in a flat drawing. What they make keeps the height.
- PLINE, SPLINE, MLINE, REVCLOUD, WIPEOUT, SOLID, TRACE2D, LEADER and INSERT keep the height typed for their first point.
- RECTANG and POLYGON follow the axes of a turned UCS in every way of drawing them (corners, `@x,y`, Dimensions, Area).
- ROTATE, MIRROR and SCALE on raised texts and dimensions give the same result as on flat ones.
- The height scale of a block reference is read, shown and written.
- 3DTO2D: the depth of a hole or counterbore with a chamfer counts from the face. Before, the chamfer was missing from the depth.

## v1.2.151
- CIRCLE and POLYGON: a centre with a height (x,y,z) is drawn at that height, in the 2D and the 3D view and with a UCS, and a typed radius gives the right size. Before, the height was dropped and a polygon came out too small or not at all. The preview is shown at that height too.
- RECTANG, ARC, ELLIPSE, LINE, DONUT, TEXT and POINT keep the height typed for their first point as well. These objects are flat: a later point at another height is put level with the first one, and the command line says so. For lines that rise or fall use 3DPOLY.
- CIRCLE, tangent to two or three objects: the circle lies at the height of the objects it touches.
- DXF and DWG: the height of polygons, polylines and rectangles is written so that other programs show it too, also in DXF R12.
- DXF and DWG: circles, arcs, lines and texts drawn in the Front or Side view or on the face of a solid came back in the wrong place when the file was opened again. They are now where they were, also in files saved earlier.

## v1.2.150
- PDFTO3D (new, button "PDF to 2D + 3D"): one click turns the drawing in a PDF into an editable 2D drawing in real size, sorted into layers, and a 3D solid beside it. Opening a PDF or dropping it on the window does the same. One step of undo takes all of it back.
- PDFTO3D makes the 3D of turned parts (also in section, also several parts in each other, with holes, flats and hexagons from the end view), of parts with a front view and a top or side view, of flat parts whose thickness is written, and of balls. First and third angle are recognised.
- PDFTO3D uses the written sizes, also when the drawing is not to scale, lists the sizes it did not use, and says how many lines of the views the solid shows. Scans and photos cannot be read: a message says so. Compare the solid with the drawing before you make the part.
- PDFIMPORT: circles and arcs come as circles and arcs instead of many short lines, pages that are stored turned come upright, and parts of a page that were placed or scaled as a group stand where they belong.

## v1.2.149
- 3DTO2D (new, button "3D to 2D Drawing"): one click makes a drawing sheet of the 3D solids with all their dimensions. It chooses the views, the scale and the paper size, and adds the title block, centre lines and a 3D picture. Lengths, steps, hole sizes and depths, countersinks, bolt circles, slots, roundings, chamfers, cones and hexagons are recognised in the solids and each size is given once. Select solids first to draw only those.
- 3DTO2D: a turned part with a bore is shown as a hatched section with its diameters and lengths, beside an end view. Solids that lie inside each other on one axis are drawn the same way, each with its own hatching.
- VIEWUPDATE brings such a sheet up to date after the solids were changed. Dimensions you moved or gave a tolerance stay as they are, dimensions you erased stay away, and what you added is kept.
- Select objects: type L for the object made last, P for the objects of the previous command.
- VIEWSECTION: neighbouring solids are hatched in different directions and widths.
- HATCH, BOUNDARY and REBUILD: several holes of the same size inside one area are all found. Only one of them was before.
- REBUILD: two equal outlines in one view are no longer taken for the same one.

## v1.2.148
- Undo and Redo also go back and forth through the views: zoom, pan, Top, Front, 3D views and orbit, in the order in which things were done. Zooms and pans made one after the other are one step.
- Copy and paste between views: objects copied in one view (Top, Front, Side or on a UCS) are pasted flat on the plane of the view they are pasted in, with their shape unchanged. The pasted objects are shown at the pointer first. Paste to Original Coordinates puts them where they were.
- The command history opens only with F2 or its button, and closes with F2, Esc or a click in the drawing. MASSPROP, LIST, STATUS and HELP no longer leave their lines over the drawing.
- FILLETEDGE: the edge under the pointer lights up, chosen edges stay lit and the rounded solid is shown before Enter. The radius can be typed at once or shown with the pointer. Edges that run on smoothly are taken together, Loop takes the edges round a face, and Undo leaves the last one out. Edges of several solids can be rounded at once. A radius that is too large is refused, with the largest one that fits.
- CHAMFEREDGE: the same, with one or two distances. The face of the first distance is tinted, and Flip changes the sides.
- SWEEP: the path lights up under the pointer and the result is shown before the click. The path can be a line, arc, circle, ellipse, polyline, spline, helix, 3D polyline or an edge of a solid. Corners are mitred, and the profile keeps its upright position along the path.
- SWEEP: takes regions with holes and flat faces of solids (Ctrl + click); open curves become surfaces. New options: Alignment, Base point, Scale, Twist and Rotate. A path that bends more sharply than the profile is wide is refused with the reason. EXTRUDE along a path works the same way.

## v1.2.147
- ZOOM has all its options: All, Center, Dynamic, Extents, Previous, Scale, Window and Object. Z, Enter, A, Enter shows the whole drawing together with its limits; Z, Enter, Enter starts real-time zoom (drag up to zoom in, down to zoom out, Esc to end). Scale factors can be typed as n, nx or nxp.
- ZOOM works the same way in the 3D view, on a layout sheet and inside a layout viewport. A window in a turned 3D view zooms to exactly what the rectangle shows, and Extents shows everything in perspective too.
- Zoom Previous goes back up to ten views, also to the direction of a 3D view. It is in the ribbon, the View menu and the right-click menu.
- 'Z and 'PAN work while another command is waiting; that command goes on afterwards. The zoom and pan buttons no longer stop a running command.
- REVOLVE: the axis can be a line, a straight part of a polyline or a straight edge of a solid (Object), the X, Y or Z axis, or two points. The solid is shown while the angle is given, and the angle follows the pointer round the axis. New options: Start angle and Reverse.
- REVOLVE: Ctrl + click takes a flat face of a solid. Regions keep their holes, and open curves become surfaces.
- MIRROR3D: any plane, by three points, Object (a flat face or a drawn object), Last, Z axis, View, XY, YZ or ZX. The plane and the mirrored objects are shown before the click.
- SLICE: two points are enough for a straight cut. A plane can also be given by a drawn object, a flat face, a surface, the Z axis, View, XY, YZ, ZX or three points. The cut line, the half that stays and the half that goes are shown before the click. Solids that the plane does not meet stay as they are.
- The live previews of 3D commands follow the pointer several times faster.

## v1.2.146
- SHELL: the faces to leave open are clicked, on any side of the solid and as many as needed. The face under the pointer lights up with its boundary, and chosen faces stay lit. A second click or Undo leaves a face out; Enter without a face makes a solid that is hollow and closed all round.
- SHELL: the hollowed solid is shown while the wall thickness is typed. A negative thickness puts the walls outside the solid. A wall that is too thick is refused and asked again. Inner corners are now sharp.
- EXTRUDE: Ctrl + click takes a flat face of a solid, with its holes. A new solid grows straight out of the face, also with a taper angle or along a direction.
- CYLINDER, BOX, CONE, PYRAMID, WEDGE and TORUS: when the first point is clicked on a flat face of a solid, the base lies on that face and the height goes straight out of it, also on side faces and sloping faces. The face lights up before the click. DYNAMICUCS turns this off and on.
- Relative coordinates (`@x,y`) are measured along the face while a solid is drawn on it.

## v1.2.145
- PRESSPULL: only the part of a face under the pointer is pressed or pulled when lines, circles or other objects drawn on the face divide it. Before, the whole face moved without a warning.
- PRESSPULL: the area under the pointer lights up before the click, with its whole boundary (outer edge and the edges of holes in it). It stays lit during the pull, and the result is shown live: blue where material is added, red where it is cut away.
- PRESSPULL: a click on the wall of a round hole or shaft changes its radius. A click on an open line, arc, polyline or curve makes a surface.
- PRESSPULL: the Multiple option pulls several areas by one distance. Ctrl + click on a face of a tapered block or cone keeps the slope of the neighbouring faces.
- PRESSPULL: a distance typed without a sign goes the way the pointer shows. A negative number still presses in.
- PRESSPULL: areas sketched on a plane in the air are found along the line of sight, so the area that looks to be under the pointer is taken. A distance that would leave no solid, or a broken one, is refused and the solid stays as it was.

## v1.2.144
- Dimension text moved by hand stays related to its dimension (linear, aligned, angular and arc length, in 2D and 3D). Text taken away from the dimension line is joined to it by a leader line. Text set down beside the end of the line lengthens the line to reach it, and text set down on the line breaks the line around it.
- Text moved by hand now goes along when the dimension line or a measured point is dragged, or when the measured object is moved, stretched or edited through the dimension. It used to stay behind.
- Dimension style, Fit tab: "Text moved away by hand" chooses with or without a leader line; it is read from and saved to DXF/DWG. DIMTEDIT moves only the text of a linear or angular dimension, and its Home option puts moved text back.

## v1.2.143
- Dimensions in 3D: the dimension commands (linear, aligned, radius, diameter, angular, arc length, and the smart DIM) work on the edges of solids. The edge under the pointer lights up, and the dimension lies on that edge's plane. Between two points at different heights the dimension stands upright, so heights can be measured. For a radius or diameter a click on the wall of a cylinder or hole is enough.
- Dimensions in 3D: lines and texts get a dark outline over shaded solids, so white dimensions can be read on light faces. Baseline and continued dimensions stay on the plane of the dimension they start from, and a dimension of an object drawn on another plane lies on that plane.
- 3D view: the right mouse button opens its menus again (shortcut menu, command menu, and the snap menu with Shift).
- Temporary track points (TT, or Shift + right-click) work in 3D for every command that asks for a point, a distance, an angle or a height; a height locks level with a snapped or track point.
- 3D view: no false intersection snap along the round edge of a solid standing on the ground.
- 3D view: nothing disappears any more while the view is panned, zoomed or orbited. Texts and dimensions stay visible and move with the drawing, and every line is drawn (in large drawings texts were hidden and every second line was left out until the view stopped).
- Fixed in the 3D gizmos of v1.2.142: dragging an arrow, plane or ring stopped with an error; an object dragged by an arrow now follows the pointer, in the right direction and without a jump. Intersection, perpendicular, tangent and nearest snaps on drawn objects work again.

## v1.2.142
- Interactive 3D Gizmos & AutoCAD 3D UX:
  - Added interactive **3D Gizmos** in `View3D` for `3DMOVE` (X/Y/Z arrows + XY/YZ/ZX plane squares), `3DROTATE`/`ROTATE3D` (X/Y/Z rotation rings), and `3DSCALE`/`SCALE3D` (X/Y/Z axis handles + uniform center box), with hover highlighting and constrained drag alongside typed/point input.
  - Fixed `PRESSPULL` on solid faces: pulls along the real **face normal** instead of World Z, shows live face-extrude outline preview instead of empty `[]`, and preserves negative heights in the dynamic input tooltip.
  - Fixed `BOX` live 3D ghost preview during `Length`/`Width` prompts, `SLICE` live 3D slicing-plane preview & `[Both sides]` prompt, `MIRROR3D` live ghost preview, `POLYSOLID` `Justify [Left/Center/Right]` & distance prompts for `Height`/`Width`, `SWEEP` redundant helix path removal, `SOLIDEDIT` `Body -> Imprint`, and `wrapBoolean` rejecting mixed solid+region selections (removing misleading `"surfaces"` prompt text).
- 2D commands inside 3D view:
  - Raycast picked entity's `ent.plane` directly on `entity` picks and double-clicks (`TRIM`, `EXTEND`, `FILLET`, `CHAMFER`, `OFFSET`, `DIM*`, text editing on `Front`/`Right`/elevated/tilted planes).
  - Fixed `findSnap3D` to find `int`, `per`, `tan`, and `nea` snaps on **non-XY planes** (`Front`, `Back`, `Left`, `Right`, elevated, tilted/Dynamic UCS) instead of XY only.
  - Fixed `sync3dCursor` mixing plane-local `(x, y)` with world `z` (fixes Direct Distance Entry on non-XY planes), `openTextEditor` missing `plane` (`MTEXT`/`LEADER` editor position), `windowSelect` frustum Z clipping, `syncPreview` preserving `poly3d`/`POLYSOLID` Z coords and rendering static/`_pvResult` previews even when `cursor3` is null, `keepSrcPlane` preview orientation, `TRIM`/`EXTEND` plane filtering & `EXTEND` preview plane, `FILLET`/`CHAMFER` plane preservation, and `HATCH` `Select` mode plane preservation.
  - Added `PROJECTGEOMETRY` to `View3D.SOLID_CMDS`.
- 3D Modeling workspace ribbon (AutoCAD 2027 layout parity):
  - Added `Mesh`, `Section`, `Selection` panels to 3D `Home` tab; added `Analysis` panels to `Solid` & `Surface` tabs; exposed all implemented Cadora 3D commands (`IMPRINT`, `SOLIDCHECK`, `CURVATURE`, `DRAFTANALYSIS`, `SCALE3D`, `3DPOLY`, `3DALIGN`, `ROTATE3D`, `3DARRAY`, `OBJOUT`, `STEPIN`, `FLATTEN`, `DYNAMICUCS`, `UCSICON`, `UCS:Z`, `SURFSWEEP`, `SURFPATCH`, `SURFBLEND`, `SURFNETWORK`, `SURFSCULPT`, `SURFTRIM`, `SURFUNTRIM`, `SURFEXTEND`, `SURFFILLET`, `CVHIDE`, `MESHSPLIT`, `MESHUNCREASE`, `CONVTOSURFACE`, `ZEBRA`, `VS_ZEBRA`, `3DWALK`, `3DFLY`, `DVIEW`, `VIEWCUBESETTINGS`, `STEERINGWHEEL`).

## v1.2.141
- 3D view: intersection, perpendicular, tangent, nearest and apparent intersection snaps now work on the edges of solids, and on lines and curves drawn on any plane, also between a solid and a drawn object. Round edges snap on the true circle or arc.
- 3D view: a round edge of a solid now gives quadrants (and the midpoint of an arc) instead of a false endpoint and midpoint at every small piece it is stored as.

## v1.2.140
- 3D view: object snap tracking. Rest the pointer on a snap point to acquire it, then the pointer locks to the paths through it along the working plane's axes (and the polar angles with Polar on, and Z for solid commands) and to where two paths cross, with green guides and a label as in 2D. Polar tracking shows its guide too.
- 3D view: intersection, apparent intersection, perpendicular, tangent and nearest snaps work for objects on the XY plane; every snap shows the same marker and name as in 2D. The snap marker no longer appears when no point is asked for.
- 3D view: faster pointer. Hover highlights, the selection window and line previews are drawn on the light cursor layer, so moving over a crowded drawing no longer redraws it.
- 3D view: highlights. A hovered object is thickened in its own colour, a selected one is wide blue; texts and dimension texts are highlighted too, and the highlight follows an object that was moved or edited.
- 3D view: lineweights are shown when the lineweight display is on, also together with linetypes. Dashes follow the zoom exactly as in 2D.
- 3D view: the background is the 2D background colour again (it had turned almost black in v1.2.139), and a command started while the view is still turning no longer leaves the view tilted.

## v1.2.139
- 2D → 3D visual fidelity (building on v1.2.138):
  - True Three.js r144 linear colour conversion (`convertSRGBToLinear`) and `sRGBEncoding` for embedded image textures, plus continuous dash patterns across polyline vertices (`dashPolyline`).
  - Preserved `BYBLOCK` (`62=0` / `BYBLOCK` linetype) vs `BYLAYER` inheritance in DXF import/proxy/block expansion, enabled `trueColor` (group 420) on entities and layers in 2D and 3D, imported table-level `DIMSTYLE` colours (`176`/`177`/`178`), and preserved layer `frozen` flags.
  - Added top-level verbatim DXF/DWG proxy rendering (`OLE2FRAME`, `3DFACE`, `WIPEOUT`, `MLINE`, block `MULTILEADER`, `ACAD_TABLE`, etc.) in 3D and the 3D text overlay; fixed `3DPOLY` Z-flattening, filled `SOLID`/`TRACE`/arrowhead triangles, multi-loop/island hatch triangulation, `WIPEOUT` masking without spurious frames, `pdmode=0` point dots, elevated/multi-level block fills, hidden/frozen layers inside blocks, and `syncScene` / text overlay cache keys (`attDisp`, `pdmode`, `pdsize`, `wipeoutFrame`, `ltScale`, `annoScale`).
- 3D commands & viewport fixes:
  - Fixed `View3D.setState()` crash (`syncOrthoSize is not defined`) affecting `3DWALK`/`3DFLY`, `CAMERA` restore, and `DVIEW` zoom.
  - Fixed `SCALE3D` (Z-only) destroying exact solids (`w.v`/`w.t` instead of `w.verts`/`w.edges`).
  - Added missing `Kernel.load()`/`Kernel.ok()` guards in `PLANESURF` and `VIEWUPDATE`/`VIEWPROJ`/`VIEWSECTION`/`VIEWDETAIL`, fixed `Kernel.chamferEdges()` missing `mk.Build()`/`mk.IsDone()`, fixed `SOLIDEDIT` rejecting surface entities, fixed `MESHSPLIT` world-space transform, fixed `SURFSWEEP` accepting helix paths, and improved `CONVTOSOLID` negative-volume handling.
  - Unified `SOLID_CMDS` between `view3d.js` and `app.js` (adding `POLYSOLID`, `3DFACE`, `3DALIGN`, `ROTATE3D`, `OFFSETEDGE`, `TAPER`, `SEPARATE`, `REVSURF`/`TABSURF`/`RULESURF`/`EDGESURF`, `MESHSPLIT`) so 3D clicks are no longer flattened to `z=0`.
  - Fixed Dynamic UCS locking the drawing plane on click, `3DROTATE` angle click respecting X/Y/Z axis, `REVOLVE` negative full-angle sign & clamp, `LOFT` mesh fallback top-cap triangulation, `FLATSHOT` raycast disposal, `PYRAMID` `lastHeight`, `RENDER` capturing `#cv3d`, desktop `licence::require_active` propagation on `mesh_boolean`, async boolean tab-switch guard, `pick2D` perspective/ray/xline clipping, `drawUCS` orienting to `doc.ucs`, ViewCube arrow animation, `drawCursor` height resize, `clearTransient`, and `pvRenderer` disposal.

## v1.2.138
- 3D view now shows a drawing the way the 2D view does. Colours were washed out in the Enhanced visual style (every colour was pushed towards pale tones); drawing lines, fills and images now keep their true colours.
- 3D view: linetypes (dashed, hidden, centre, dash-dot, phantom, dot) are drawn as dashes, using the layer or object linetype and the linetype scales.
- 3D view: blocks, including nested blocks, keep the colour of each part (own colour, by layer, by block); images inside blocks (logos, stamps) and fills inside blocks appear.
- 3D view: text is drawn at its true size and width with the colour of its own object (it was enlarged to a minimum size, so it overlapped, and took the block's colour).

## v1.2.137
- Security hardening (defence in depth):
  - Authoritative Rust licence gating enforced inside `lib.rs` on `save_text`, `save_dwg`, `save_binary`, `t2d_execute`, `mesh_boolean`, `ai_call`, and `ai_request`, so patching or bypassing frontend JS cannot unlock saving, exporting, 3D booleans, T2D generation, or AI calls.
  - Upgraded the trial integrity MAC from 32-bit FNV-1a to constant-time **HMAC-SHA256** bound to the Computer ID (with seamless migration of valid legacy v1 trial files), added **OS Keychain** mirroring (`keyring`) alongside app-data/app-config files, and added fail-closed clock-rollback detection (>6h backwards).
  - Added compile-time vendor `PUBLIC_KEY_B64` sync verification in `build.rs` (keeping `vendor/occ/` untouched on disk for LGPL-2.1 compliance).
  - Added desktop-only (`window.__TAURI__`) anti-inspect shortcut (`F12`, `Ctrl+Shift+I/J/C`, `Ctrl+U`) and non-canvas context-menu guards in `licence.js`.

## v1.2.136
- Angular and arc-length dimensions: the text now has its own grip and can be dragged anywhere; the dimension arc then runs whole. The position is kept when the dimension is moved, copied or saved to DXF/DWG, and read back from DXF/DWG when the text was placed by hand.
- Radius and diameter dimensions imported from DXF/DWG now learn which arc they measure. When their text sits on the far side of the circle, the line is carried round to the real arc with a thin extension arc, instead of floating beside empty space.

## v1.2.135
- Licence: one key now works on one computer only. The activation window shows this computer's Computer ID (with a Copy button); send it to the software author, who issues a key for that ID. A key issued for another computer, or an older key with no Computer ID, is refused with a clear message. Existing keys without a Computer ID stop working after this update, so request new ones.

## v1.2.134
- 3D view: hatch and gradient fills are lighter. All fills of a drawing are now drawn as a single mesh (one draw call and one material) instead of one per hatch, which also makes zoom, orbit and pan cheaper on drawings with many hatches.

## v1.2.133
- Security hardening in the desktop app: reading a recovered backup is now limited to files inside Cadora's own backup folder, so the page cannot ask the app to read any other file.

## v1.2.132
- 3D view: selecting is lighter. All selected objects are highlighted with one pair of line objects instead of two per object, hover no longer rebuilds the selection highlight, picking under the pointer skips far-away segments, and a selection window first tests each object's box so exact outlines are only built for objects on the window edge.
- 3D view: imported dimensions and blocks now look the same as in 2D when you switch to 3D. Dimensions are drawn from their original picture with their own line colours (for example red extension lines), and block contents keep their own colours instead of all taking the block's colour.

## v1.2.131
- 3D view: zooming with the mouse wheel is lighter. The grid was rebuilt, and its materials recompiled, on almost every wheel notch; it is now built a little larger than the screen and rebuilt only when the zoom changes a lot. On a large test drawing the cost of each zoom frame fell from about 96 ms to about 56 ms.

## v1.2.130
- 3D view: orbit and pan are lighter. While you drag the view, dimension and annotation texts are hidden and come back when you stop (projecting every label on every frame was the main cost), layout measurements are read once per frame, and a drawing with a very large number of lines shows every second line during the drag and all of them again afterwards. On a large test drawing the cost of each orbit or pan frame fell from about 92 ms to about 45 ms.

## v1.2.129
- 3D: Dynamic UCS now works. With DYNAMICUCS on, drawing a 2D command in the 3D view follows the plane of the solid face under the cursor instead of the fixed view plane.

## v1.2.128
- 3D view: commands are smoother too. The rubber band and ghost shapes shown while a command runs are now drawn on their own light layer, so moving the mouse no longer redraws the whole 3D scene. In our test on a 1 MB drawing the cost of each pointer move during a LINE command fell from about 97 ms to about 36 ms. The preview is no longer hidden behind solids, and its lines are slightly less smooth at the edges.
- Fixed a crash in solid fillets and in the history rebuild that came from an unfinished check of the result shape.

## v1.2.127

- Surfaces: added SURFTRIM (trim a surface with another surface), SURFUNTRIM (restore natural bounds), SURFEXTEND (extend surface bounds by distance), and SURFFILLET (fillet shared-edge surface/shell/solid edges via OCCT). These use the existing OpenCascade/replicad kernel; surface fillet depends on OCCT edge/face compatibility and may fail on some open-shell edge cases (reported honestly in command line).
- Analysis/display: added ZEBRA visual style/command (zebra-stripe shader on 3D mesh display to inspect surface continuity; mesh-based display, not exact NURBS curvature lines).
- Commands/UI: added DYNAMICUCS/DUCS toggle command and OLE/INSERTOBJ fallback command (OLE embedding not supported; existing DWG/DXF OLE pictures are still read/displayed when readable).
- Tests/docs: extended gaps.test.js for new surface commands (stubbed kernel) and updated gap analysis.

## v1.2.126
- 3D view: the mouse pointer is much smoother. Moving it with no command running used to redraw the whole 3D scene and rebuild all dimension texts on every move, which crawled on computers with slow graphics. Now only the cursor layer is redrawn, and the dimension texts are rebuilt only when the drawing or the camera changes. On a 1 MB drawing the cost per pointer move fell from about 94 ms to about 19 ms in our test.

## v1.2.125
- **DWG drawings made in an elevation (side-view) UCS now open in one piece.** When a drawing was saved with the model-space UCS tuned to a side or front view (for example, UCS X = world Y and UCS Y = world Z), the file stores points in two different orientations: circles, arcs, hatches, polylines, blocks and simple text were already in the drawing plane, while line ends, notes, leaders, tolerances and dimension points sat in a different world plane, and dimensions carried measurements computed in that plane. The built-in DWG converter now recognises that UCS from the file's header, maps those world-plane points into the drawing plane and fixes the linear dimension measurements. Hatches and fills, notes, leaders, tolerances and all dimensions now appear together at their correct places, and dimensions are imported as editable dimensions instead of pictures. Drawings with a normal plan-view UCS are untouched.

## v1.2.124
- Attaching a drawing (XATTACH) now accepts DWG files in the desktop app. Before, it stopped with a message asking you to use Open instead.

## v1.2.123
- **The licence key survives uninstalling.** The key is also kept in a small backup outside the application data folder, so ticking "Delete the application data" in the uninstaller no longer loses the licence: after a reinstall the app finds it again. Deactivate (removing the key) still deletes both copies.

## v1.2.122
- Rust core: single-line text, multi-line text and block insertions in large DXF files are now also read in Rust. Files full of notes and labels open up to about 3.5 times faster. Text with unusual properties, and block insertions that carry attributes, still use the existing reader, and both routes give identical drawings.

## v1.2.121
- Rust core: when a large DXF file is opened, lines, circles, arcs, points and lightweight polylines that carry only plain properties are now read entirely in Rust, without building text for each of their properties. A 6 MB drawing with 120 000 objects opens about twice as fast. Every other object type, and any of these with unusual properties, still goes through the existing reader, and both routes give identical drawings.

## v1.2.120
- First part of the Rust core: a new `webcad-core` crate compiled to WebAssembly (`webcad/wasm/cadora_core.wasm`, rebuilt with `webcad-core/build.sh`). Opening large DXF files now splits the file into group-code/value pairs in Rust (about twice as fast on a 1.3-million-pair file); the JavaScript path stays as the fallback, and both give identical drawings.

## v1.2.119
- **Interface polish.** A calmer, more even dark palette. Ribbon tabs scroll instead of being squeezed and the active tab joins the ribbon. Title bar, quick access, file tabs, status bar buttons and separators are aligned and sized consistently. The command line and history are a little larger and easier to read.

## v1.2.118
- **Analysis commands.** CURVATURE reports the estimated Gaussian curvature (minimum, maximum, mean and the smallest radius) of the selected solids and surfaces. DRAFTANALYSIS reports, for a pull direction, how many faces have a good draft angle, are close to zero or are undercuts, with the minimum draft angle. Both work on the display mesh, so the values are estimates.

## v1.2.117
- **Ribbon minimise cycle.** The ribbon minimise button now cycles through four states: full ribbon, panel titles only, tabs only, and hidden. The chosen state is remembered. The RIBBON command returns to the full ribbon.

## v1.2.116
- **Surface modeling commands.** SURFSWEEP sweeps a profile curve along a path curve into a surface. SURFPATCH fills a boundary of curves with one face. SURFBLEND makes a surface between two curves. SURFNETWORK builds a surface from a network of U and V curves. SURFSCULPT sews surfaces that enclose a volume into an exact 3D solid.

## v1.2.115
- Steering wheel: press and hold Rewind to see a strip of thumbnails of the earlier views (the last six). Drag onto one and release to go back to that view; a plain click still steps back one view.

## v1.2.114
- **Gap-analysis commands.** SETVAR lists, shows and sets system variables (SYSVDLG now shows the current values too). VPCLIP clips a layout viewport to a rectangle, a polygon or a closed object; the clip keeps its place when the viewport moves or is stretched and it is saved in DXF. MESHSPLIT cuts a mesh object with a plane (two picked points or the XY/YZ/ZX plane). 3DWALK walks through the model on the ground plane at a fixed eye height and 3DFLY moves freely along the view direction. SOLIDCHECK checks that the selected 3D solids are valid. New tests: `webcad/tests/gaps.test.js`; `docs/gap-analysis.md` records the command and interface coverage of this review.

## v1.2.113
- The steering wheel is now the full wheel with eight wedges: Zoom, Rewind, Pan, Orbit plus Center (release over the model to make that point the centre of the view), Walk (drag to move forward/back and turn), Look (turn the view about the eye) and Up/Down (move along Z). Walk, Look and Up/Down work in 3D views. Right-click the wheel to switch to the basic four-wedge wheel; command SWBASIC opens the basic wheel directly.

## v1.2.112
- Steering wheel (command STEERINGWHEEL, SW; button on the navigation bar): a wheel that follows the pointer with Zoom, Orbit, Pan and Rewind wedges. Drag a wedge to zoom, pan or orbit (a 2D view turns into a 3D view when you orbit); click Rewind to step back through the views the wheel changed, or drag it to scrub. Esc or the centre button closes it.

## v1.2.111
- The navigation bar shows Orbit, Constrained Orbit and Walk/Fly buttons in the 3D Modeling workspace (hidden in 2D drafting).

## v1.2.110
- ViewCube Settings (command VIEWCUBESETTINGS, also in the viewport [-] menu and the WCS button menu): show or hide the cube, put it in any corner, size (tiny to large), inactive opacity, fit to view on view change, snap to the closest view after dragging, compass and coordinate-system button on or off. The settings are remembered.

## v1.2.109
- 3D navigation cube: two roll arrows turn the view 90° about the line of sight; when you look straight at a face, four arrows beside the cube step to the neighbouring face (up, down, left, right). The cube and its buttons rest semi-transparent and become solid when the pointer is over them.

## v1.2.108
- 3D navigation cube: the face, edge or corner under the pointer lights up before you click it; a Home button returns to the home view (SE Isometric, or one you set); the WCS button under the cube opens a menu for the coordinate system, parallel/perspective projection and setting the home view.

## v1.2.107
- 3D viewport labels are full menus: the [-] menu toggles ViewCube, Navigation Bar and UCS Icon and starts the orbit modes; the View menu groups Top/Bottom/… and the four isometrics, lists saved views and offers Plan View and View Manager; the Visual Style menu groups wireframe and shaded styles and opens Visual Styles.

## v1.2.106
- 3D Modeling workspace: opens in SE Isometric; new Coordinates panel (UCS, World, Face, View) on Home and Solid; new Solid Tools panel (Polysolid, Taper, Separate, Offset Edge, 3D Face, 3D Align, Rotate 3D); Surface Tools panel (revolved, tabulated, ruled, edge surfaces); Lights and Navigate panels on Visualize (spot/distant lights, constrained and continuous orbit, walk/fly, view point, shade mode).

## v1.2.105

- **More 3D commands.** UCS can now be tilted in space: X / Y / Z rotation, 3-point, ZAxis, View, Object and Face (a flat face of a solid); the drawing commands then draw on that plane and the view turns to look straight at it. New: POLYSOLID (wall-like solid along a path or an existing line / polyline), 3DFACE, TAPER (draft the faces of a solid), SEPARATE (split a solid into its lumps), 3DALIGN (one, two or three point pairs), ROTATE3D (about any axis: two points, X, Y, Z, view, last), OFFSETEDGE (curve offset from the edge of a flat face), VPOINT, SHADEMODE, VISUALSTYLES, CONSTRAINEDORBIT, CONTINUOUSORBIT, WALKFLY (step by step), SPOTLIGHT, DISTANTLIGHT, and the mesh surfaces REVSURF, TABSURF, RULESURF and EDGESURF (density set by SURFTAB1 / SURFTAB2). SOLPROF, SOLVIEW and SOLDRAW run FLATSHOT, VIEWBASE and VIEWUPDATE. PLAN looks straight at the current UCS.

## v1.2.104

- **Five more commands.** TOOLPALETTES (TP) opens a palette of draw, modify and annotate tools plus the blocks of the drawing; a click starts the tool or inserts the block. WORKSPACE switches between Drafting and 3D Modeling. DVIEW sets the 3D viewpoint by camera angles and switches perspective, hidden lines and zoom. MVSETUP sets up a layout in one go: paper size, orientation, a viewport at a chosen scale and a border. DYNBLOCK opens the dynamic-block properties of a block reference (same as DYNPROPS).

## v1.2.103

- **Seven more familiar commands.** OOPS brings back the objects removed by the last ERASE (or the Delete key). REGEN, REGENALL, REDRAW and REDRAWALL refresh the view. QNEW opens a new drawing and CLOSE closes the current one (asking to save changes). DXFIN opens a DXF file. CLIP clips a block, xref or image to a rectangle (it picks the right one of XCLIP / IMAGECLIP for you). ANNOTATIONSCALE is a new name for the annotation scale command. QUICKPROPERTIES (QP) shows the properties of the selected objects.

## v1.2.102

- **Stitch Cadora v2 AutoCAD 2027-style UI polish, typography, Start screen & prompt-links CI:**
  - Upgraded the dark drafting palette (`#1d2228` canvas, `#22262e` title bar, `#292e37`/`#2e343d` ribbon, `#242931` status bar, `#3a414d` 1px borders, `#38bdf8`/`#0284c7` active accents, `#f59e0b` amber, `#22c55e` green) and unified typography (**Inter** across UI chrome, **Google Sans Code** tabular monospace strictly for Command Line & coordinates).
  - Updated the dark-mode command bar with pill-style clickable option links (`[Undo/Polyline/Radius/Trim/mUltiple]`), kept white-body/black-text dialog interiors with crisp dark `#262b33` title headers, and fixed Light Mode `Home`/`Start`/`Drawing1` tab contrast.
  - Redesigned the `Start` tab as a two-column workspace with `Open…` / `+ New Drawing` sidebar, **by Parandama Systems** branding, inline wireframe SVG preview cards for recent drawings (`DWG`/`DXF`/`STEP` badges), templates grid, productivity chips, and Quick CAD Tip card.
  - Wired `prompt-links.test.js` (`FILLET` updated option links check) into GitHub Actions CI.

## v1.2.101

- **Clean-room single-stroke CAD (SHX-style) vector fonts (`ISOCP`, `Romans`, `Simplex`, `Txt`).** Built original single-stroke vector glyph definitions (`webcad/js/shxfonts.js`) with thin CAD stroke thickness and SHX-calibrated character advance widths across the 2D canvas, Text Style & Dimension Style previews, PDF/SVG vector plot output, DXF export (`isocp.shx`/`romans.shx`/`simplex.shx`/`txt.shx`), and the 3D SVG dimension/text overlay, while falling back smoothly to system TTF fonts for non-Latin scripts such as Telugu.

## v1.2.100

- **A dimension's text can be placed and adjusted.** Linear and aligned dimensions read the position AutoCAD gave the text (when it was placed by hand) and keep it when the dimension is edited. A new grip on the text drags it anywhere; the dimension line stays where it is. The text place moves with the dimension and is saved in the file.

## v1.2.99

- **The Plot window is full screen, with the printer chosen on the same page.** The print preview now fills the whole window so the sheet can be checked in detail. A new Printer list at the top of the page chooses between the vector PDF (exact scale) and your computer's printer; with the printer selected, Print… becomes the main button and opens the system print window to pick the installed printer.

## v1.2.98

- **More text fonts from other CAD programs map correctly.** The Roman Complex and Italic single-line fonts (and their relatives) no longer fall back to an unknown family, and text in an Italic style is drawn slanted, as the original shows it.

## v1.2.97

- **Pictures in blocks are part of the block, and a drawing under a sheet's lettering can be selected.** (1) A picture inside a block (a company seal in a title block, for example) shows in the Block Editor, can be selected and moved there, and is saved back with the block. (2) When a block's lettering (for example a large "FAI" stamp inside a sheet block) ran over the views, a click or double click near it picked the whole block and a double click opened the Block Editor. A block now loses a close call against plain geometry; where only the block is under the cursor it is still picked.

## v1.2.96

- **Linetype scale (`LTSCALE` / `CELTSCALE`) on selected objects & DXF/Plot:** Properties > General now shows and edits per-object **Linetype scale** (`e.ltScale`, including `*VARIES*` and live preview) as well as document **Object linetype scale** (`CELTSCALE`); `CELTSCALE` command added; `dashFor`, PDF/SVG plotting, block inheritance, `MATCHPROP`, and DXF group `48` / `$CELTSCALE` all honour entity linetype scale.
- **Stop background blocks hijacking clicks/double-clicks inside the drawing:** Large background `SOLID` hatches and `solid2d`/`trace2d` fills or empty spaces inside patterned hatches inside block references (`insert`) no longer win over drawing geometry or open Block Editor (`BEDIT`) when clicking/double-clicking in the middle of the drawing or inside Paper Space viewports; `xref` and generated `VIEWBASE` views are skipped by double-click `BEDIT`.
- **3D commands, surfaces, meshes, sketch & View3D fixes:** Plane-aware `MOVE`/`COPY`/`ROTATE`/`SCALE`/`MIRROR`/`ALIGN`/`OFFSET` (`Ent.transformInPlane` + `keepSrcPlane`), `View3D` grid snap/ortho/polar, `sync3dCursor` local `(x,y)` & 3D tooltip, `orbitBy` Top/Bottom horizontal drag, `View3D.setState` camera restore, `PLANESURF`/`SURFEXTRUDE`/`CONVTOSURFACE`/`MESH`/`NURBSSURF`/`MESHEXTRUDE`/`MESHCOLLAPSE`/`SOLIDEDIT`/`INTERFERE`, `FeatureMgr` Face Sketch (`DIM` + ViewCube ignore), `cadora-ux` Smart `DIM` plane preservation, and `#dim3dOverlay` stacking under crosshair/ViewCube.

## v1.2.95

- **OCCT/replicad LGPL relinking path fixed for desktop installs.** The desktop installer now ships the OCCT/replicad WASM + JS files as separate on-disk resources (`vendor/occ/`), and the Tauri desktop app loads the on-disk `replicad_single.wasm` resource at run time (via `occ_resource_path` + asset protocol). This makes the LGPL-2.1 OCCT component replaceable without recompiling the executable, matching the bundled compliance/notice docs.

## v1.2.94

- **Layout viewport view center is read correctly.** A paper-space viewport that stored its view center in DXF codes 12/22 could be opened with the wrong view (or appear cut off) when codes 17/27 were also present. WebCAD now uses 12/22 as the view center and falls back to 17/27 only when 12/22 are missing.
- **Paper-space OLE pictures are editable and saved in place.** Pictures pasted into paper space are imported as picture objects on their layout (not left as display-only raw records), so they can be selected and moved. Saving writes them back as OLE2FRAME records in the owning layout at their current position.
- **Dimensions keep their picture after mirror/one-side scale.** An imported dimension picture is now preserved for orthogonal transforms (move/rotate/mirror/one-side scale), including when the dimension is inside a mirrored or one-side-scaled block reference. The transformed picture is saved and reopens correctly; a non-orthogonal shear still redraws the dimension from its data.
- **Text style fonts and width factors import more faithfully.** Common SHX/TTF font names (simplex/romans/isocp, arial/times/courier/arialn, etc.) map to the closest built-in font family while the original file name is kept for save. Unknown SHX fonts fall back to Arial. TEXT/MTEXT/ATTDEF width factors (including MTEXT inline `\W`) are honored when drawing and are round-tripped.


## v1.2.93

- **Pictures inside blocks (a company seal in a title block, for example) are part of the block.** They show in the Block Editor, can be selected and moved there, and are saved back with the block. Before, they were display-only and the Block Editor did not show them.

## v1.2.92

- **Points drawn as dots stay small dots when you zoom in.** Drawings from other CAD programs carry small point marks (for example the definition points of dimensions) with the "dot" point style. They grew into visible circles as you zoomed in; they are now a fixed small dot on screen.

## v1.2.91

- **Pictures from other CAD programs can be selected and moved.** Photos and seals pasted into a drawing (OLE pictures) used to be display-only. They are now picture objects: click to select, grips to move and resize, MOVE / COPY / SCALE / ERASE work. Saving writes the picture back with its new position and size, so the file still opens with it in the other program.
- **Plot preview matches the model.** The preview left out pictures (photos, seals, logos); they are shown now, exactly as they print.

## v1.2.90

- **Dimension arrowheads now show on drawings made in other CAD programs.** Filled three-corner shapes (the arrowheads those programs draw inside their dimensions, and any other filled triangle) were not drawn at all, so dimension lines ended without arrows on screen, in the plot preview and in PDF. They are drawn now.
- **Dimensions keep their original look when moved, turned or scaled evenly** — also when they sit inside a block that is inserted at another scale, position or angle. They used to be redrawn in Cadora's own style as soon as a block was scaled. A mirror or an uneven scale still redraws them.
- **Layout viewports of imported drawings are no longer empty.** A viewport that looked at a place with no drawing in it now shows the whole model, and a layout's own sheet frame is no longer mistaken for a viewport when the file has no viewport numbers.

## v1.2.89

- **Drawings made in other CAD programs now open looking like the original (photos, seals, dimensions, text positions).** Found while opening a real part drawing whose pictures were missing, whose text sat in the wrong place and whose dimensions looked different from the original:
  - **Pictures pasted into a drawing (OLE objects) now show.** Photos and company seals stored inside a DWG/DXF are read, drawn at the right place, size and angle, and also shown inside blocks that are inserted scaled or rotated. They are kept untouched when you save, so the file still opens with them in the other program.
  - **Text indents and tab stops are in drawing units.** Multi-line text that uses indents or tab stops (for example an inspection-report table) was being placed too far to the right, because the indents were treated as multiples of the text height. They are now exact, and they scale correctly when the text sits inside a block that is inserted at another scale.
  - **Imported dimensions keep the original drawing of the dimension until you edit them.** Line colours, arrow shapes, text position and tolerance stacking appear exactly as in the source file. As soon as you change a dimension, or its style, it is redrawn by Cadora as before; undo brings the original back. Saving writes the original picture back so the other program shows the same dimension.
  - **Dimension colours (line, extension line, text) are imported** for dimensions that Cadora redraws.
  - **Point style and size are read from the file**, so the small definition points of dimensions show as dots instead of large crosses.
  - **Zoom Extents includes the kept objects** (pictures and other display-only items), so the whole sheet is in view after opening.

## v1.2.88

- **PRESSPULL cuts holes and adds bosses like a real push/pull tool.** Click inside a closed shape drawn on a solid's face (or any sketch plane) and drag down: the shape is cut out of the solid underneath as an exact hole; drag up: it is added as a boss joined to the solid. Holes inside the shape are kept. Clicking a flat face of a solid directly presses or pulls that whole face. If there is no solid under the shape, a separate solid is made as before.

## v1.2.87

- **3D-only bug audit fixes (viewport, entities, commands, I/O):**
  - **Plane/Z correctness:** Added plane-aware 3D transforms (`Ent.transformInPlane`) for `MOVE/COPY/ROTATE/SCALE/MIRROR/OFFSET/STRETCH` and 3D edits, preserving `solid`/`poly3d`/`helix`/sketch-plane entities instead of flattening them to XY; fixed plane/Z handling in bounds/hit/snaps/grips for `poly3d`, `helix`, `hatch`, `region`, `xline/ray`, and wipeout clip geometry.
  - **PRESSPULL & 3D primitives:** PRESSPULL now uses active working-plane boundary detection (`ignoreViewRect` in 3D) and preserves Z offsets; `BOX/WEDGE/CYLINDER/CONE/TORUS/PYRAMID` preserve snapped working-plane depth in Front/Right/elevated views; fixed pyramid preview/negative-height base orientation and over-tapered CSG extrusion caps/winding.
  - **3D commands:** Fixed `SCALE3D` non-uniform Z BREP crash by rebuilding world mesh, preserved Z in `POLY3D`/typed DDE points, fixed `3DARRAY` helix/cancel/polar-2D handling, `SECTIONPLANE` 3D line/plane normal + solid-only filtering, `VIEWBASE/VIEWPROJ` solid-only/empty-bbox NaN guards, `PLANESURF/SURFEXTRUDE/NURBSSURF` working-plane Z/direction handling, and `MESHCOLLAPSE` crease preservation.
  - **Viewport/UI wiring:** Clear stale 3D transient state on command start, forward 3D grip hover, sync annotation factor before 3D draw, preserve DIM plane in smart DIM, fix ViewCube toggle when not ready, restore CAMERA 3D state (`setState`), and add missing `v3front`/`v3right` ribbon icons.
  - **DXF/IO:** Export real Z for plane entities, export `poly3d` as 3D POLYLINE, preserve DIM plane XDATA, and fall back oversized `*W` XDATA entities (`solid`/`helix`) to native DXF entities.

## v1.2.87

- **Audit pass 2 (3D, Feature Manager, files):**
  - Fixed: a drawing file holding a damaged solid (no triangle mesh, bad triangle numbers or a bad placement matrix) stopped the 3D view from opening. Such solids are now left out on load and counted in the message, like other damaged objects.
  - Fixed: a damaged `sketches` list in a file (wrong types, missing fields) could crash the Feature Manager or EDITSKETCH. Sketch records are now checked and repaired on use.
  - Fixed: rename and offset boxes in the Feature Manager used the browser's `prompt()`, which the desktop app may not show; they now use Cadora's own input box.
  - Fixed: switching to another drawing tab during a sketch left the sketch bar active for the wrong drawing; the sketch now ends. Editing a sketch and erasing everything in it removes the sketch record. Hidden sketches stay hidden after reopening a file.
  - Checked, no problems found: 461 commands with random input (two seeds), hostile names in sketches, bodies and materials (no script ran), secrets scan, `npm audit` (0 vulnerabilities), static lint.
- New checks for damaged solids and damaged sketch records.

## v1.2.86

- **Comprehensive 3D commands & 3D viewport reliability fixes:**
  - **3D Viewport & Input:** Fixed active `PAN` left-drag, right-click context menu & window cancel, `pointercancel`/`blur` cleanup, `NAVVCUBE` (`View3D.toggleCube`), `ZOOM` (`Zoom Extents` / `In` / `Out` / `Window` / `W`), Layout switching (`setSpace` / `inLayout` hiding `#cv3d`/`#vc3d`/`#cv3dov` when entering Paper Space or `MSPACE`), `GRIP` preview planes (`plane: null`), Dynamic Input tooltip & Direct Distance Entry (`sync3dCursor`), `double-click` Properties fallback, locked-layer checks, behind-camera & true depth `pick2D`/`pickSolid` raycasting, `webglcontextrestored` cache reset, `#dim3dOverlay` z-index, and `SOLID_CMDS` coverage across all 3D tools.
  - **3D Solids & Primitives:** Fixed TypedArray mesh serialization corruption in `Solid3D.solidEnt`, `meshOnPlane`, and `CSG3.chamfer`; added active working-plane (`Front`/`Right`/`Left`/`Back`) support for `BOX`, `WEDGE`, `CYLINDER`, `CONE`, `TORUS`, `PYRAMID`, `REVOLVE`, `SWEEP`, and `LOFT`; fixed inverted `PYRAMID` Inscribed/Circumscribed radius, `WEDGE` negative `L`/height, `TORUS` `r < R` validation, `VSCURRENT` multi-word style keywords, `3DORBIT` Esc exit (`try/finally`), `PRESSPULL` ghost preview clear, and `Kernel.halfSpaceCut` distance calculation far from origin.
  - **3D Editing, Mesh, NURBS, Parametric & Inquiry:** Fixed `SOLIDEDIT` `Shell` command cancellation & face null check, `SCALE3D`/`3DSCALE` (`ZOnly` and `UniformZ`), `OBJOUT` 3D triangle/pmesh export, `3DMOVE`/`3DROTATE`/`MIRROR3D`/`3DARRAY` for `poly3d`/`helix`/sketch-plane objects, `MESH*`/`CVEDIT`/`CVREBUILD`/`THICKEN`/`CONVTOSOLID` `e.m` transform handling, `ID`/`DIST`/`M2P` Z coordinates, `CAMERA` target/zoom restore, missing `3DPOLY`/`3DMIRROR`/`IMPRINT` registration, `keepProps` preservation (`material`, `trueColor`, `name`), and `Features`/`FeatureMgr` validation & undo consistency.

## v1.2.85

- **Sketch on a solid face** (`SKETCHFACE`, Solid tab ▸ Sketch on Face, or right-click a body in the Feature Manager): click a flat face of an exact solid in a 3D view and sketch on it. The view turns to look straight at the face, typed points are measured on the face, and Extrude pushes material outwards from it. Curved faces, meshes and empty space are refused with a message. `SKETCHMODE` also offers a Face option.
- Face sketches are fixed in space: if the solid is later changed, the sketch does not move with it.
- New real-browser test.

## v1.2.84

- **Sketch linked to features:** an Extrude or Revolve made from a sketch remembers the sketch and which profile it used. Edit the sketch (`EDITSKETCH`, or double-click it in the Feature Manager), change the shapes, **Finish Sketch**, and every solid made from it is rebuilt with the new profile and holes, keeping its height, placement, material and name. The edit and the rebuild are one undo step. If a profile no longer exists the solid keeps its old shape and a message says so.
- Fixed: a value typed in the Feature Manager could be applied again after an Undo; the tree is now always redrawn from the solid as it is.
- Updated Feature Manager (`#palFeat`), Appearance panel, and Sketch toolbar styles for high-contrast white background and black text across Dark and Light themes.
- The Feature Manager test covers the sketch link.

## v1.2.83

- **Feature Manager** (command `FEATUREMGR`, Solid tab): a docked tree of the origin planes, sketches and solid bodies. Each solid shows its features; click a feature, change a value and the solid is rebuilt (one undo step); tick a feature off and on; rename or delete bodies; double-click a plane to start a sketch.
- **Sketch mode** (`SKETCHMODE`): pick the Front, Top or Right plane (with an offset), draw with the normal 2D commands on that plane using the sketch toolbar, then **Finish Sketch**. Sketches are kept in the drawing and listed in the tree; edit, hide, rename or delete them, or Extrude / Revolve straight from the tree. `EDITSKETCH`, `FINISHSKETCH`, `DISCARDSKETCH`.
- Extruding a sketch now makes an exact solid with feature history, also on the Front and Right planes (before, solids on those planes were plain meshes). Closed shapes inside another closed shape of the same sketch become **holes**. The sketch survives the extrusion (hidden) and can be edited or reused.
- **Appearance panel** (`APPEARANCE`): a material swatch library, plus colour, metalness, roughness and opacity for the selected solids, shown live in the 3D view.
- New real-browser test for all of the above.

## v1.2.82

- **White dialog boxes with black text & full Light Mode black-text fix:**
  - Styled all dialog boxes and floating palettes (`.palette`, `.askbox`, `.about-box`, `#massReport`, plus User Guide viewer) with clean `#ffffff` white backgrounds and crisp `#000000` black text, labels, inputs, tabs, icons, and tables across both Dark and Light modes.
  - Fixed Light Mode (`html.ui-light`) so command history (`#cmdHistory`), command input/prompt, minimized command bar (`#cmdMini`), autocomplete (`#acList`), tooltips, menu/ribbon/file-tab/status-bar controls, and icons inside `#viewport` switch cleanly to black text instead of staying light/white.
  - Fixed white (`ACI 7`) dropdown color option labels (`■ White`) so they remain readable dark text on white backgrounds.

## v1.2.81

- **Heavy-drawing hover, snap, and rendering performance fixes:**
  - Lowered `STATIC_CACHE_MIN` to `8` (and immediately cache Model Space when heavy entities like `insert`, `hatch`, `spline`, `table`, or `dim` are present), plus added `paperCache` offscreen bitmap caching for Paper Space and viewports.
  - Added per-entity `WeakMap` caches (`snapCache`, `viewPrimCache`), a `32x32` spatial hash grid (`ensureSpatialGrid`/`queryIndices`) for fast O(1) region entity picking and OSNAPs, nearby primitive pre-filtering (`slice(0, 60)`) for `INT`/`APPINT`, and `childMayHit` bbox/radius culling in `Ent.hitDist`.
  - Hovering heavy blocks (`insert > 200` children) or dense hatches (`viewPrims > 200`) now renders a fast dashed bbox highlight (`drawHoverFast`) instead of re-stroking thousands of primitives per mouse movement.
- Object snap in 3D views: every corner of a solid now snaps (before, only the start point of each edge did, so some corners were missed).
- 3D views now follow the snap types you switched on or off in Drafting Settings, and a one-time override (END, MID, NONE ...) works there too.
- New 3D snap test.

## v1.2.80

- **Opt-in setting for Dimension → Object resizing (`dimDrive`):**
  - Editing annotation dimensions via double-click, `TEXTEDIT`, or Properties now leaves geometry unchanged by default (regular AutoCAD behavior; object edits still keep associated dimensions synced).
  - Enable **Dimensions drive geometry when edited** in **Drafting Settings (`DSETTINGS`) → Dynamic Input**, or turn on the status bar **`AD`** toggle, to resize linked objects directly from dimension edits.
  - Dimensions explicitly detached with `DIMDISASSOCIATE` stay non-driving even when fallback matching would otherwise apply.

## v1.2.79

- **Complete Packaged User Guide & Documentation Refresh:**
  - Added comprehensive offline-ready Cadora User Guide in [docs/USER-GUIDE.md](docs/USER-GUIDE.md) and interactive searchable HTML viewer [webcad/user-guide.html](webcad/user-guide.html) (loads all 400+ commands & aliases offline and supports printing to PDF).
  - Packaged documentation (`docs/USER-GUIDE.md`, `docs/user-guide.html`, `docs/INSTALL-LICENCE-GUIDE.md`, `docs/README.md`) directly into desktop installers via Tauri `bundle.resources` and `dist-web`, and wired `USERGUIDE` (`GUIDE`), **Help → User Guide…**, and the Start Tab button to open it inside Cadora.
  - Updated `README.md`, `webcad/README.md`, `webcad-desktop/README.md`, and `docs/INSTALL-LICENCE-GUIDE.md` to match current 2D, 3D, Parametric, Bidirectional/Auto Editable Dimensions (`AD`), LISP, and T2D capabilities.

## v1.2.78

- **Autosave & browser storage quota fix:**
  - Desktop Cadora now skips redundant WebView `localStorage` drawing writes (and clears stale `webcad.autosave.v1` entries on startup) since native disk backups handle crash recovery, preventing `"browser storage is full"` warnings.
  - Browser mode automatically spills oversized drawings (>5 MB `localStorage` limit) over to `IndexedDB` (`webcad_autosave_db`) so settings and autosave recovery keep working without errors.

## v1.2.77

- **Auto Editable Dimensions (`AD`) is now opt-in (OFF by default):**
  - Regular CAD drafting runs unchanged unless you click the status bar `AD` button to enable automatic editable dimension callouts (starts OFF on launch so prior settings never leave it stuck ON).

## v1.2.76

- **Automatic editable dimensions (`AD` toggle):**
  - Automatically displays live dimension callout badges while drawing (`LINE`, `RECTANG`, `CIRCLE`, `ARC`, `PLINE` previews) and interactive clickable callouts on newly drawn or selected objects (`L`/`∠` on lines, `Ø`/`R` on circles & arcs, `W`/`H` on rectangles, segment lengths on polylines).
  - Single-clicking any dimension callout opens an inline spinbox right on canvas to resize the geometry immediately with full undo/redo and `syncDimAssoc` cascade.
  - Added status bar `AD` toggle (default `ON`) so overlays keep DWG/DXF exports clean when toggled off.

## v1.2.75

- **Bidirectional associative dimensions (`object <-> dim`):**
  - Moving or resizing objects (`line`, `pline` rectangles/polylines, `circle`, `arc`, `pline` arc segments) automatically keeps linked `linear`, `aligned`, `rad`, `dia`, and `arcl` dimensions updated. Dimensions created via `DIM`, `DIMLINEAR`, `DIMALIGNED`, `DIMRADIUS`, `DIMDIAMETER`, `DIMARC`, and `DIMJOGGED` now auto-associate, and `DIMREASSOC` supports radial/diameter/arc-length dims.
  - Editing a numeric dimension measurement via double-click, `TEXTEDIT`, or Properties (`Measurement` / `Radius`) resizes the linked object cleanly (`p1` fixed on lines/polylines and opposite rectangle edge shifted; center fixed on circles/arcs) and cascades updates to sibling dimensions, with full undo support; non-numeric text overrides (e.g. `100 TYP`, `<>`) remain text overrides.
- **Arc & circle dimension arrow grip dragging + responsiveness fixes:**
  - Dragging arrow/leader grips on radial, diameter, and arc-length dimensions now moves freely in all directions with `_free` grip preservation, and `mouse hangover` / RAF redraw responsiveness improved.

## v1.2.74

- Audit pass: damaged or hostile files (DXF with NaN/Infinity numbers, JSON with wrong-typed fields) no longer crash the app. Bad objects are left out and the count is reported in the command line.
- A damaged object can no longer stop the whole drawing from drawing.
- Big drawings: select-all, scale and erase are fast again (50,000 objects: scale 8.9 s -> 0.25 s, erase 14.6 s -> 0.18 s).
- New tests for damaged DXF/JSON files.

## v1.2.73

- **Bug fixes & quality pass across 2D commands and T2D Rust engine:**
  - `VPLAYER` `Freeze` now stores the canonical layer name casing so viewport freezes match case-insensitively with layer visibility checks.
  - `CHSPACE` now moves objects between Model space and the active layout / viewport's owning layout instead of always targeting the first layout.
  - `ATTDISP` (`Normal`, `ON`, `OFF`) now controls live block attribute visibility in rendering.
  - `FILTER` safely handles entities whose layer definition is missing; `-LAYER` (`Rename`) also updates layout entities and viewport freeze lists; `SPELL` avoids false-positives on `"steal"` and deduplicates repeated misspellings per text object; status bar `Object Snap Settings…` opens directly on the Object Snap tab.
  - Cleaned all compiler warnings in `webcad-desktop/t2d`.

## v1.2.72

- **Complete 2D AutoCAD command & dialog parity (472 generator defs, 62 primary UI commands, 219 aliases):**
  - **Dialogs & Layer Properties Manager:** Added `VP Freeze`, `Transparency` (rendered on canvas), `Plot / No Plot` (respected during plotting/export), and `Description` columns to Layer Properties Manager. Split Drafting Settings tabs so `Dynamic Input` has real Dynamic Input options and `Units & Display` has its own tab; `DSETTINGS`, `OPTIONS` (`OP`), and `UNITS` (`UN`) open directly on their respective tabs. Added `Modify…`, `Override…`, and `Compare…` to Dimension Style Manager, and wired `VIEW` on the ribbon.
  - **2D Command Options & `-CMD` CLI variants:** Expanded `RECTANG` (`Width`, `Rotation`, `Area`), `MOVE` (`Displacement`, Enter-at-2nd-point), `COPY` (`Displacement`, `mOde`, `Array`/`Fit`, `Undo`), `OFFSET` (`Through`, `Erase`, `Layer`, `Undo`), `TRIM` (`eRase`, `Undo`), `EXTEND` (arcs + `Undo`), and `FILLET`/`CHAMFER` (`Polyline`, `Trim`/`No trim`, `mUltiple`, `Undo`). Added `-LAYER`, `-DIMSTYLE`, `-STYLE`, `-UNITS`, and 27 more `-CMD` CLI variants.
  - **Daily & Productivity 2D Commands:** Added `HIDEOBJECTS`, `ISOLATEOBJECTS`, `UNISOLATEOBJECTS` (`UNHIDE`), `ADDSELECTED`, `FILTER`, `TEXTTOFRONT`, `HATCHTOBACK`, `TEXTFIT`, `DIMOVERRIDE`, `DIMJOGLINE`, `DIMDISASSOCIATE`, `DIMREGEN`, `MLEADEREDIT`, `MLEADERALIGN`, `MLEADERCOLLECT`, `BCOUNT`, `SKETCH`, `TABLEEXPORT`, `TABLEDIT`, `MATCHCELL`, `TINSERT`, `LAYWALK`, `VPLAYER`, `LAYVPI`, `COPYTOLAYER`, `CHSPACE`, `CUTBASE`, `PASTESPEC`, `SELECT`, `ISODRAFT`, `APERTURE`, `TEXTALIGN`, `ARCTEXT`, `UPDATEFIELD`, `HATCHGENERATEBOUNDARY`, `HATCHSETBOUNDARY`, `HATCHSETORIGIN`, `MINSERT`, `ATTREDEF`, `ATTDISP`, `ATTIPEDIT`, `BATTORDER`, `RESETBLOCK`, `XOPEN`, `DCCONVERT`, `DBLIST`, `HYPERLINK`, `DETACHURL`, `GOTOURL`, `SPELL`, `MLSTYLE`, `ARRAYCLOSE`, `JPGOUT`, `COPYHIST`, `MODEL`, `TEXTSCR`, `GRAPHSCR`, `RIBBON`, `RIBBONCLOSE`, `HIDEPALETTES`, and `COMMANDLINEHIDE`.

## v1.2.71

- **Freeze column in Layer Properties Manager** and in the ribbon layer dropdown, matching AutoCAD. Freezing hides the layer and marks it frozen; thawing restores visibility. The current layer cannot be frozen.

## v1.2.70

- **AutoCAD 2027 ribbon, prompts and dialogs alignment.** UI stubs no longer shadow real command generators, so commands such as `DIMSTYLE`, `XREF`, `SPLINEDIT`, `FIELD` and `VIEW` keep their real prompts and options. Core ribbon tabs stay in AutoCAD order before Cadora tabs, with panel launch buttons.
- **AutoCAD-style prompts:** `LINE`, `PLINE`, `MOVE` and `COPY` show their options in brackets, command-line options use `/` separators, and `VPORTS` accepts its ribbon presets directly.
- **Dialog fixes:** Drafting Settings is now tabbed (Snap and Grid, Object Snap, Dynamic Input, 3D Viewport). Dimension Style Manager uses the AutoCAD tab names and button order, with a labelled preview. New test `autocad-parity.test.js` checks the wiring.

## v1.2.69

- **Angular and arc length dimensions stay by their object** too: the dimension arc is kept near the lines or the arc being measured, however far the click is.

## v1.2.68

- **Radius and diameter dimensions stay on their circle or arc.** The line is drawn on the object, and the text sits just outside it, wherever you click. A click far away no longer pulls a long line out to the mouse.

## v1.2.67

- **All installed fonts in Text Style.** The font list now shows the common fonts installed on the computer (Calibri, Segoe UI, Cambria, Consolas, Trebuchet and many more, found automatically), each previewed in its own face, plus an **All installed fonts…** button that lists every font on the computer (the browser or desktop app asks for permission once). Fonts are used by name in text and dimensions. A style keeps its font name even if that font is not installed here. Editing a text style no longer drops its other settings.

## v1.2.66

- **Tolerances tab easier to find** in the Dimension Style Manager: the tab names are shorter so all seven tabs fit on one row, and the tab has a new zero-suppression setting for the tolerance values (leading, trailing or both). Method, position, upper and lower values, height factor and precision were already there.

## v1.2.65

- **Insert and Annotate ribbon tabs filled out.** Insert: Block Editor, Search and Convert, Manage Attributes, Sync Attributes, Combine Text, a Data panel with Field. Annotate: dimension Break and Inspect, Wipeout next to Revision Cloud, and a new Annotation Scaling panel (Make Annotative, Current Scale, Scale List). All of these commands already existed; they are now one click away on the tabs. New test `ribbon-insert-annotate.test.js` checks that every button is a real command.

## v1.2.64

- **Dimension Style dialog with tabs** — Lines, Symbols and arrows, Text, Fit, Primary units, Alternate units, Tolerances, with a larger preview that shows a horizontal, a vertical, a radius and an angular dimension.
  - **Lines:** dimension line colour, extension line colour, hide either half of the dimension line, hide extension line 1 or 2, baseline spacing (used by DIMBASELINE).
  - **Symbols and arrows:** separate first and second arrowheads, centre mark or centre lines on radius and diameter dimensions, arc length symbol above, before or none.
  - **Text:** text colour, text below the line, distance from the dimension line, frame around the text, text direction (along the line, always horizontal, ISO).
  - **Primary units:** decimal, scientific, fractional, engineering and architectural formats, decimal separator, round off, zero suppression, angle format (degrees, DMS, gradians, radians) with its own precision.
  - **Alternate units:** a second value in brackets with its own multiplier, precision, prefix and suffix.
  - Saved in DXF with the standard dimension-variable codes, so the settings travel with the drawing. Older drawings keep their look.
  - New test `dim-style-tabs.test.js` (44 checks).

## v1.2.63

- **The command history stays hidden until you ask for it.** Running commands, clicking the command line or typing in it no longer pops the history lines up over the drawing. Open it with the history button or F2. Only an error message shows its own single line for a few seconds, so a refusal is not missed.

## v1.2.62

- **Dimension commands pick objects, like AutoCAD.**
  - **DIMLINEAR (DLI) and DIMALIGNED:** at "Specify first extension line origin or <select object>" press Enter, then pick a line, arc, circle (its diameter through the pick) or a polyline segment. The dimension is horizontal or vertical following the mouse (above / below the object = horizontal, left / right = vertical), and the new options **Text / Horizontal / Vertical / Rotated** fix or override it.
  - **DIMANGULAR:** "Select arc, circle, line or <specify vertex>": circles are new (the pick is the first end point, the mouse gives the second), and Enter lets you give a vertex and two end points. Polyline segments work as lines and arcs.
  - **DIMARC:** works on the arc segments of polylines.
  - **DIMBASELINE and DIMCONTINUE:** the prompt is now "Specify a second extension line origin or [Undo/Select] <Select>": Enter picks another base dimension (the chain starts at the extension line nearest your pick), and Undo takes the last dimension back.

## v1.2.61

- **Tangent circles: clear messages.** *Tan, Tan, Radius* and *Tan, Tan, Tan* now say what to do: with no line, circle, arc or polyline in the drawing they explain that you need to draw them first (instead of repeating "No object found there." at every click), and otherwise they show a hint of what to click. Note: choosing a type in a ribbon drop-down makes that type the main button until you pick another, as in AutoCAD.

## v1.2.60

- **Fixed: a second, small crosshair stuck on screen.** After using a 3D or isometric view and going back to the 2D view, the 3D view's cursor layer stayed visible and left a frozen crosshair (with a small box) at the last 3D cursor position, next to the real cursor. That layer is now hidden and cleared when 3D is switched off.

## v1.2.59

- **Privacy policy** in `docs/PRIVACY-POLICY.md` (linked from the README). It states what Cadora stores on your computer, that licence checks are offline, and exactly what the optional AI assistant sends to the provider you choose.
- **Drag select and TRIM / EXTEND fence work in every view.** In the 3D and isometric views a press-and-drag on empty space selects with a window or lasso, a click-move-click makes a window (right to left = crossing), and a crossing window now touches the real outline of lines, arcs, circles and polylines, not their bounding box. TRIM and EXTEND take the same fence / crossing drag in 3D views, and the pieces that will be removed are shown in red there too.
- **CIRCLE: all the AutoCAD ways.** New *Tan, Tan, Radius* and *Tan, Tan, Tan*, tangent to lines, circles, arcs and polyline segments; the solution nearest your picks is drawn, with a live preview for the third pick. They are in the Circle drop-down and at the first prompt (`T` for Ttr, `TTT`).
- **GEAR: eight gear types.** Spur, Helical (face and side view with the helix lines, right or left hand), Internal (ring) gear, Rack, Gear Pair (two meshing spur gears at the right centre distance with the ratio), Bevel (axial section with the pitch cone), Worm and Wheel (starts, diameter factor, lead angle) and Chain Sprocket (ISO 606 tooth form from pitch, roller diameter and teeth). All in a Gear drop-down; `GEAR` asks for the type and remembers it.

## v1.2.58

- **TRIM: trim many objects with one drag.** At "Select object to trim", press and drag on empty space to draw a fence path: every object it crosses is trimmed where it crosses (an object crossed twice is cut twice). Click on empty space, move and click again for a crossing window: the part of each object inside the window is trimmed. While dragging, the pieces that will go are shown in red dashes. `F` (Fence) and `C` (Crossing) can also be typed. Objects on locked layers are skipped, and the count is reported.
- **EXTEND** takes the same drag, fence and crossing window: every line crossed is extended to the boundary.

## v1.2.57

- **RECTANG: Chamfer and Fillet corners.** Type `C` at the first-corner prompt for chamfered corners (first and second distance; the second defaults to the first), or `F` for rounded corners (radius). The setting is remembered for the next rectangles and is shown when the command starts; one style is active at a time, and `F` `0` goes back to square corners. When the corners do not fit, the rectangle is drawn with square corners and a message says why. A fillet of half the short side gives a slot shape. Dimensions also work with the corners.
- **POLYGON: center mark.** Every polygon now gets a center mark (cross and extension lines past the corners, grouped). Type `M` at the center prompt to turn it off or on; the choice is remembered.
- **CENTERMARK** now also works on polygons and rectangles (closed polylines), as well as circles and arcs.

## v1.2.56

- **POLYGON: across flats and across corners, as in AutoCAD.** Number of sides (3 to 1024), then the center or `E` (Edge), then:
  - `I` **Inscribed (across corners)**: the corners lie on the circle; the radius is center to corner.
  - `C` **Circumscribed (across flats)**: the sides touch the circle; the radius is center to the middle of a side. For hex nuts and hex heads.
  - `S` **Size across flats / across corners**: type the full size instead of the radius, e.g. `16` for an M10 nut.
  - A typed radius or size keeps the bottom side flat (as in AutoCAD); a click turns the polygon so a corner (I) or the middle of a side (C) is at the point.
  - **Edge**: the polygon is built from the two endpoints of one side.
  - The last choice (I or C) is the default next time. After drawing, the command line shows the sizes across flats, across corners and the side length.
- Ribbon: **Polygon, Inscribed (across corners)** and **Polygon, Circumscribed (across flats)** in the Rectangle/Polygon list.
- Tests: `tests/polygon-modes.test.js` (18 checks).

## v1.2.55

- **Tolerance vertical position: Top, Middle or Bottom** (AutoCAD DIMTOLJ). In Properties (Tolerance → Vertical position) and the Dimension Style dialog (Tolerance position):
  - Symmetric `±0.05`: Bottom sits on the baseline of the measurement, Middle is centred on it, Top is level with its top.
  - Deviation `+0.05/-0.02`: Bottom puts the lower value on the baseline, Middle centres the stack, Top puts the upper value level with the top of the measurement.
- **Middle is now the default, as in AutoCAD.** Before, a symmetric tolerance always sat on the baseline. Choose Bottom to keep that look.
- Saved to DXF/DWG as AutoCAD's DIMTOLJ (code 283) on the dimension style and on single dimensions, and read from AutoCAD drawings.
- Tests: `tests/tol-position.test.js` (22 checks: text positions for every setting, DXF save and AutoCAD codes).

## v1.2.54

- **Every way of drawing an arc.** The ribbon Arc button lists all of them, and `ARC` offers them at its prompts as in AutoCAD:
  - **Start, End, Point** (new): pick the start and end points, then the arc bends through the cursor and follows it; click to fix it. From the `ARC` prompt: start point, `E` (End), end point, then a point on the arc.
  - Start, Center, End / Angle / Length.
  - Start, End, Angle / Direction (tangent at the start) / Radius (negative = the large arc), and Start, End, Center.
  - Center, Start, End / Angle / Length (chord; negative = the large arc).
  - **Continue**: a tangent arc from the end of the last line or arc. Press Enter at the first `ARC` prompt, as in AutoCAD.
  - 3-Point is unchanged. A negative included angle draws clockwise.
- Impossible input (a point on the line through the start and end points, a chord longer than the diameter, a radius smaller than half the distance) is refused with a message instead of drawing nothing.
- Tests: `tests/arc-types.test.js` (31 checks, every arc type with exact centers, radii and spans).

## v1.2.53

- **Double-clicking a drawing opens it in Cadora again, and "Open with" works.** Computers that had WebCAD (the name before 1.2.45) kept it installed next to Cadora, because Windows saw Cadora as a different program. Both use the same program file and the same DXF/DWG file types, so uninstalling WebCAD deleted Cadora's file types and its "Open with" entry. The installer now:
  - removes an old WebCAD install (quietly; settings, licence and backups are kept);
  - writes the DXF and DWG file types and the "Open with" entry for Cadora again, so installing this version also repairs computers where WebCAD was already uninstalled.
- Windows installer check in CI (`webcad-desktop/scripts/test-windows-install.ps1`): installs the real WebCAD 1.2.42, installs Cadora over it, opens a DXF by double-click and by "Open with" (both must reach Cadora's recent files), deletes the file types the way uninstalling WebCAD did and checks that reinstalling repairs them, then uninstalls.

## v1.2.52

- **Basic electrical, mechanical and civil commands.** A new **Disciplines** ribbon tab, and the same commands at the command line.
  - Electrical: `LADDER` (rails and numbered rungs), `ESYM` (11 schematic symbols with an automatic device tag such as K1, M1), `WIRE` (wire with an automatic wire number), `WIRENUM` (renumber top to bottom).
  - Mechanical: `GEAR` (involute spur gear from module, teeth and pressure angle), `SHAFT` (stepped shaft from diameter x length steps), `SURFSYM` (surface roughness), `WELDSYM` (fillet, V-groove, square, plug), `BALLOON` (numbered part balloon).
  - Civil: `GRIDLINES` (grid with numbered and lettered bubbles), `LEVELMARK`, `SLOPELABEL` (slope as % and 1:n), `COORDLABEL` (easting and northing), `NORTHARROW`, `SCALEBAR`, `CHAINAGE` (stations along a line).
  - They are drawn with ordinary objects on E-, M- and C- layers, so they edit, undo and save to DWG/DXF.
- **AI assistant is faster and uses fewer tokens, with every provider.** Only the last four questions are sent, not the whole chat. Each drawing summary is sent once, with the newest question. Claude also caches the fixed instructions. Drawing summaries list 80 objects (was 150).
- **Rename of internal modules.** `acad2027.js` and `acadplus*.js` are now `cadora-ux.js` and `cadora-plus*.js`. Visible text no longer says "AutoCAD DWG". Format names such as ACAD and AC1032 are unchanged, as the DWG and DXF formats require.
- Tests: `tests/disciplines.test.js`, `tests/ai-context.test.js`.

## v1.2.51

- **Limits tolerance is now shown the AutoCAD way: the largest size over the smallest.** A dimension of 11.91 with Limits +1.25/-0.25 now shows `13.16` above `11.66` (and a diameter `Ø13.16/11.66`), instead of `11.91 +1.25/-0.25`. The text is drawn at the tolerance height (DIMTFAC), as in AutoCAD.
- **New tolerance type "Deviation (+upper/-lower)"** in Properties, the Dimension Style dialog and DIMTOL. It shows the measurement with the stacked +upper/-lower values, the look that "Limits" had before.
- AutoCAD drawings: DIMLIM is read and written as Limits, and DIMTOL with different upper and lower values as Deviation, so AutoCAD and Cadora show the same tolerance after a DXF/DWG save.
- Note: a dimension that was set to "Limits" in an earlier version now shows max/min. To keep the old +upper/-lower look, choose "Deviation".

## v1.2.50

One release with everything since v1.2.48: it includes v1.2.49, which was not released on its own.

- Changing a dimension's tolerance in Properties shows on the drawing, also when the dimension text was typed in AutoCAD (from v1.2.49).
- A tolerance or precision set on one dimension is kept when saving to DXF/DWG (from v1.2.49).
- Source-file header of `tests/leader-import.test.js` uses the owner name Parandama.

## v1.2.49

- **Changing a dimension's tolerance in Properties now shows on the drawing, also when its text was typed in AutoCAD.** A dimension whose text was typed as `11.91±0.25` kept showing `±0.25` after its tolerance was changed (for example to +1.25/-0.25). When the tolerance type or values change, that typed tolerance is removed and the measurement follows the dimension again, so the new tolerance shows. Other typed text (`2X … TYP`) is kept.
- **A tolerance or precision set on one dimension is kept when saving to DXF/DWG.** Before, it was lost on reopening. It is now written as AutoCAD's per-dimension DSTYLE overrides, so both AutoCAD and Cadora show it after a save.
- Tests: `tests/tolerance-import.test.js`, `tests/browser/tolerance-edit.test.js`.

## v1.2.48

- **Geometric tolerances (feature control frames) in opened DWG/DXF drawings can be selected and edited.** Before, AutoCAD TOLERANCE objects (for example `H13` or `46-48HRC` next to a leader) were display-only copies: a click did not select them, and their text could not be changed. A "|" was also drawn in front of the text instead of the frame.
  - They now open as Cadora tolerances and are drawn with their frames, as in AutoCAD, including GD&T symbols, Ø and Ⓜ/Ⓛ/Ⓢ modifiers, datums and two-row frames.
  - Click to select. Double-click to edit the text, one row per line, cells separated by `|`. Properties has a *Contents* field. Move, copy, rotate, scale and undo work as for any other object.
  - An unchanged frame is saved back exactly as it was read. A changed one is saved as an AutoCAD TOLERANCE with the new text in the same cell, so AutoCAD still shows a real feature control frame. A changed frame height is kept.
- **Double-clicking a leader edits its note.** An AutoCAD LEADER has no text of its own: the note is a separate MTEXT or tolerance. A double-click on the leader now opens the editor for that note, instead of an empty editor.
- Tests: `tests/tolerance-import.test.js`, `tests/browser/tolerance-edit.test.js`.

## v1.2.47

- **Windows "Open with" now says Cadora.** The installer still registered the old name "WebCAD" for the "Open with" list of .dwg and .dxf files. It now registers "Cadora".
- Windows Firewall rules are now named "Cadora". Install replaces the old "WebCAD" rules and uninstall removes both.
- The program's Windows manifest description, the PDF "Producer" field, the SAVEAS help text and the owner-only key generator now say Cadora.

## v1.2.46

- **Leaders and multileaders in opened DWG/DXF drawings can be selected and edited.** They used to be display-only copies: a click did not select them and their text could not be changed. LEADER and text MULTILEADER objects now open as Cadora leaders with their leader lines (also several on one multileader), arrowhead, landing, text height and text. Select them with a click, edit the text with a double-click or in Properties, and move, copy, scale, stretch and undo them like any other object.
  - A leader that was not changed is saved back exactly as it was read, so AutoCAD still sees the same MULTILEADER or LEADER.
  - A changed leader is saved with its changes. AutoCAD then shows it as a block; Cadora reopens it as an editable leader.
  - Drawings saved by earlier versions (`.wcad.json`) get the same treatment when they are opened, also for leaders in blocks and layouts.
  - Multileaders whose content is a block (balloons) are still display-only.
- **Owner and trade name.** Cadora is published by Parandama, trading as Parandama Systems. The licence agreement, notices, About box and installer now use this name, and the licence agreement title says Cadora. Existing licence keys keep working.
- Tests: `tests/leader-import.test.js`.

## v1.2.45

- **New name: Cadora — by Parandama Systems** (formerly WebCAD). All visible text, window titles, the installer and the start-menu entry now say Cadora. The Windows installer is now `Cadora_<version>_x64-setup.exe`.
- **New logo.** A drafting arc that forms a "C", with a crosshair at its centre and grip squares at its ends. Used for the app button, the About box, the Start page, the browser tab and all desktop icons. A logo-plus-name lockup is in `webcad/img/cadora-wordmark.svg`.
- "by Parandama Systems" appears under the Cadora name in the About box and on the Start page.
- **Startup splash screen.** While the app opens, it shows the Cadora logo with "by Parandama Systems" below it for about 1.5 seconds, then fades out. It never blocks clicks.
- Kept for compatibility: the app identifier, licence keys, saved settings, `.wcad.json` files and the `window.WebCAD` scripting API are unchanged, so existing licences and drawings keep working.

## v1.2.44

- **Text pos vert works on angular and arc-length dimensions.** *Centered* (DIMTAD 0) puts the text on the dimension arc and breaks the arc around it, as AutoCAD does. *Above* keeps the text clear of the arc. Before, angular dimensions ignored the setting.
- Tests: `tests/browser/block-dblclick.test.js`.

## v1.2.43

- **Double-clicking a dimension shows its real text** (for example `90.00 ±0.10`) in the text editor, instead of `<>`. The same rules as in Properties apply:
  - Unchanged text keeps the dimension following its measurement.
  - Text added around it (`2X 90.00 ±0.10 TYP`) keeps the measurement, stored as `2X <> TYP`.
  - A changed value becomes the dimension text.
- Properties and the editor show an existing override with the measurement written out (`2X Ø50.00 ±0.00`, not `2X <>`).
- Tests: `tests/browser/block-dblclick.test.js`.

## v1.2.42

- **Dimension Properties: Text override holds the real dimension text** (for example `Ø50.00 ±0.00`), not a grey hint, so it can be edited directly.
  - Leaving it unchanged adds no override, and the dimension keeps following its measurement.
  - Text typed before or after it (`2X Ø50.00 ±0.00`) keeps the measurement, stored as `2X <>`.
  - A changed value becomes the dimension text.
  - Clearing the field goes back to the measured value.
- Tests: `tests/browser/block-dblclick.test.js`.

## v1.2.41

- **Editing a block inside another block now reaches the drawing.** A title block placed inside a border block could be opened from the border's Block Editor, changed and saved, and the border's editor showed the change. Saving the border block then kept its old copy of the title block, so the drawing still showed the old text. Blocks changed in a nested Block Editor are now saved with the outer block.
- **Dimension Properties: Text override shows the default text.** When a dimension has no override, the field shows the measured text in grey (for example `Ø29.82 ±0.00`), with the prefix, the suffix and the tolerance. Leave it empty to keep the measured value, or type `<>` to use the measured value inside your own text.
- Tests: `tests/browser/block-dblclick.test.js` covers both.

## v1.2.40

Block editing.

- **One double-click on a block opens the Block Editor.** The command history lines, which show over the bottom of the drawing for a few seconds after each command, took the click. A title block, whose edges lie along the edges of the window after Zoom Extents, then needed a second double-click. The history lines no longer take clicks. F2, or a click on the command line, opens the history for scrolling and copying.
- **The Block Editor opens with the whole block clear of its banner, its Save / Close buttons and the command line.** Before, the top edge of a block could sit under the buttons. A click meant for that edge then started *Save Block As*, and the change was saved under a new name instead of to the block.
- **Going back to the drawing tab with unsaved block changes asks** to save the block first. *Yes* saves it, and every reference shows the change. *No* goes back without saving, and the Block Editor tab stays open.
- Double-click and the right-click *Block Editor* open blocks whose names contain `:`, spaces at either end or lower-case letters. Typing `BEDIT:A:B` opens block `A:B`.
- Double-clicking a block with attributes still opens the attribute editor, as in AutoCAD. The editor now has a **Block Editor…** button.
- Tests: `tests/browser/block-dblclick.test.js`.

## v1.2.39

- **No more raw `^I` in imported notes.** DXF files (and DWG files, which are converted through DXF) store a Tab character in text as `^I`, a line feed as `^J` and a literal caret as `^ `. WebCAD now decodes these when opening a drawing, so numbered NOTES read `1.  MATERIAL: …` and not `1.^IMATERIAL: …`, both on screen and in the text editor. Saving to DXF writes them back the same way, so AutoCAD reads the file unchanged. Tolerance stacks written by AutoCAD as `\S+0.1^ -0.2;` are read correctly too.
- **MTEXT tabs and paragraph indents line up like AutoCAD.** A Tab moves the text to the next tab stop. The paragraph code AutoCAD uses for numbered lists (`\pxi-3,l3,t3;`: hanging indent and tab stops, in text heights) is applied. Numbers sit at the margin and the note text lines up at the tab stop. After the last stop, tabs fall every 4 text heights.
- In the text editor the **Tab** key types a tab (it used to leave the editor). Editing a numbered note keeps its indent and tab-stop code.
- Tests: `tests/browser/text-tabs.test.js`.

## v1.2.38

Saving and block editing.

- **Fixed data loss when closing the desktop app:** answering *save* to the unsaved-drawings question quit without saving anything. Every changed drawing is now saved (asking for a name where needed); if a save is cancelled or fails, WebCAD stays open.
- **SAVE, QSAVE, Ctrl+S in the Block Editor save the block**, as in AutoCAD. Before, they saved the editor contents as a separate drawing file and the block change could then be lost. SAVE AS saves the block under a new name.
- The Block Editor has **Save Block**, **Save Block As** and **Close Block Editor** buttons. Closing its tab, or the drawing that owns it, asks about unsaved block changes.
- Right-click on a block reference offers **Block Editor**, **Edit Reference In-Place** and **Edit Attributes**.
- Dynamic blocks changed in AutoCAD (`*U` blocks) can be opened in the Block Editor. Saving changes the references of that copy only.
- In the web version the recovery copy is no longer replaced by the block editor's contents.
- **Saving a drawing keeps the previous version as `.bak`** and replaces the file in one step, so an interrupted save cannot leave a half-written drawing.
- Drawings dropped on the window, or opened from the file manager while WebCAD is running, could be refused; they open now.
- **TORUS** no longer crashes when FACETRES is not divisible by 3 (the default 64) and the exact 3D kernel is not available.
- ATTIN and DIMREASSOC leave objects on locked layers unchanged.

## v1.2.37

- **DIMREASSOC**: a linear or aligned dimension can be associated with the ends of a line or polyline. It follows them when they change, and keeps its offset. Moving or grip-editing the dimension on its own removes the association. Radial, diameter, angular and ordinate dimensions are not supported. The association is kept in `.wcad.json` drawings; DXF/DWG export has not been checked to keep it.
- **ATTIN** reads the CSV written by ATTEXT and sets the attribute values. Block references are matched by block name, layer and order.
- **BINDXREF** turns external references into ordinary blocks.
- **MOCORO** (move, copy, rotate, scale), **MPEDIT** (convert lines and arcs to polylines, close, open), **EXOFFSET** (offset onto the source or current layer), **VPSYNC** (align layout viewports with a master viewport).
- **ALIASEDIT** adds your own command aliases. Built-in command names cannot be replaced.
- **PLOTSTAMP** prints the drawing name, sheet, paper and date at the bottom left of plots and PDFs.
- **3DSCALE** is accepted as a name for SCALE3D.
- Tests: `tests/dimreassoc.test.js`, `tests/attin-bindxref.test.js`, `tests/express-tools.test.js`, `tests/browser/updates-cmds.test.js`; `tests/updates.test.js` now runs in CI.

## v1.2.36

- **Tolerance text is smaller than the dimension value**, as in AutoCAD. Deviation tolerances (`+0.02/-0.00`) are drawn stacked, upper value over lower value, at the tolerance height factor (DIMTFAC) times the dimension text height. Symmetric `±` tolerances use the same smaller height. The built-in styles (Standard, ISO-25, Annotative, Architectural) now use a factor of 0.7. A stacked tolerance is centred on the dimension value, and the text is lifted so the stack clears the dimension line. The factor can be changed in Dimension Style (*Tolerance height factor*) or per dimension in Properties (*Tol height factor*). Drawings saved earlier keep the factor stored in their dimension styles (1.0 means full height). DIMINSPECT and LIST still show the plain one-line value.
- Tests: `tests/browser/tol-height.test.js`.

## v1.2.35

Tester feedback round: menu bar, command line, grips, and drawings from older AutoCAD releases.

- **Classic menu bar** above the ribbon: File, Edit, View, Insert, Format, Tools, Draw, Dimension, Modify, Parametric, Window, Help. Every entry runs a WebCAD command and shows its keyboard shortcut. Sub-menus cover 3D Views, Visual Styles, Inquiry, Layer Tools, Modeling, 3D Operations, Solid Editing and Constraints. Once a menu is open, moving along the bar switches menus; Esc or a click elsewhere closes it. The **Window** menu has Close, Close All, Next/Previous Drawing and the list of open drawings (the current one ticked). `MENUBAR` or Drafting Settings → *Show menu bar* turns it off or on, and the choice is remembered.
- **Command line minimises itself when idle.** After about two seconds with nothing typed and no command running, the command bar shrinks to a small **Command** button in the bottom-left corner, and the mouse goes through to the drawing underneath. Typing any key, starting a command, F2, or clicking the button brings it back, and the letter you typed is kept. Turn it off with `CMDAUTOHIDE` or in Drafting Settings → *Auto-minimise command line when idle*.
- **Dimension grips at both ends and the middle.** Linear and aligned dimensions now have grips at both ends of the dimension line and at its midpoint, as well as the two definition points. Angular dimensions have grips at both ends of the arc and its middle. Dragging an end grip moves the dimension line but keeps the measured value. END and MID object snaps work on these points.
- **Circle quadrant grips are rhombus (diamond) shaped.** The centre grip stays square, in 2D and in the 3D grip overlay.
- **Older AutoCAD drawings (R12 through 2018, DXF and DWG) open without losing content:**
  - Block references to blocks defined later in the file (nested title blocks, R12 `*U` blocks, tables) were dropped. They are kept now. The R12 sample file had 16 of them.
  - R12 `$MODEL_SPACE` / `$PAPER_SPACE` blocks are recognised as model/paper space, not as ordinary blocks.
  - **Title block attributes** keep the position, height, angle, alignment and visibility AutoCAD gave each one. Before, they were redrawn at the block definition's default places. Attributes the block does not define are still shown. They move, rotate and scale with the reference, and `ATTSYNC`/`BATTMAN` sync puts them back on the definition, as in AutoCAD.
  - **Every layout keeps its own tab, name and sheet.** All paper space used to be merged into one Layout1, where title blocks overlapped. Viewports of the layouts that were not current when the file was saved are read too.
  - Saving to DXF/DWG writes every layout that is in use (`*Paper_Space0…` blocks with their LAYOUT objects). A drawing that uses only its first layout is written exactly as before. Checked with ezdxf's auditor (0 errors) and a DWG 2000/2004/2010/2013 round trip.
  - Tables, multileaders, wipeouts, multilines, tolerances and classic **LEADER**s that are kept verbatim are now drawn in paper space, inside blocks, and through layout viewports, as well as in model space. They are also plotted.
  - Unresolved external references are reported when the file opens, with the xref name and path, and the path is written back on save.
- **`TRACE` opens the Trace review overlay again** (also the Start tab's *Trace Review* button). v1.2.34 had reused the name for the 2D filled-quad command, which broke the overlay and the CI browser test. That command is now `TRACE2D`. Help index: 289 commands.
- New tests: `tests/legacy-import.test.js` (46 checks), `tests/browser/legacy-open.test.js`, `tests/browser/cmd-mini.test.js`, `tests/browser/menubar.test.js`; `tests/browser/dimgrips.test.js` extended.

## v1.2.34

All-areas update — every gap area from the feature audit touched in one pass:

- **Drawing**: `3DPOLY` (3D polyline with Z), `SOLID` (2D filled quad), `TRACE` (2D filled quad) — all editable entities with grips/snaps/transforms and DXF round-trip (old-style POLYLINE flag 8 reads as 3D polyline; SOLID/TRACE stay editable instead of flattening to hatch).
- **Modify**: `SETBYLAYER` (clear colour/linetype/lineweight overrides), `MLEDIT` (multiline join/cut/delete/close/open on the persistent `mline` entity), `3DSCALE` (uniform or Z-only scaling incl. solids).
- **Blocks**: dynamic-block authoring extended — Polar, XY, Alignment, Lookup (value lists), Scale and Array actions evaluate in `dynEnts` with grips; `BPARAMETER2` creates them in the Block Editor. Existing Linear/Flip/Visibility unchanged.
- **Data**: `DATAEXTRACTION` (Current/Selection/Blocks → CSV), `ATTEXT` (attributes → CSV), `ATTOUT` (attributes → TXT).
- **Express-style**: `BREAKLINE` (break line/polyline with a gap), `FLATTEN` (selected objects to Z=0).
- **Standards**: `LAYERTRANSLATOR` (Map/Check — rename layers/entities to a standard), `STDCHECK` (non-standard layers, empty text, missing dim styles/blocks, invalid lineweights).
- **Automation/LISP**: `VL-STRING-TRIM`, `VL-STRING-TRANSLATE`, `VL-REGEXP-TEST`, `VL-CATCH-ALL-APPLY`, and safe `vlax-*`/`VL-LOAD-COM` shims; `SYSVDLG` system-variable lister.
- **Files**: `PDFUNDERLAY` entry point (desktop file dialog → reference workflow), `OBJOUT` (Wavefront OBJ mesh export for selected solids).
- Help index regenerated (288 commands). New test `tests/updates.test.js` (37 checks); all 23 Node suites + assistant (98) + t2d pass locally.

## v1.2.33

- **Productivity tools now work.** `acad2027.js` checked `window.Commands`, which does not exist (`Commands` is a script-level `const`), so the whole module had been switched off since it was added, and `app.js` never found `window.Acad2027`. Now live:
  - **DIM — Smart Dimension**: pick a line, polyline segment, circle or arc and place the dimension (linear, aligned, Ø or R), or pick two points; `[Angular/Baseline/Continue/Ordinate]` hand over to those commands. `DIM` was an alias of DIMLINEAR.
  - **QUICKMEASURE (QM)**: live gaps, lengths, angles and radii around the cursor; a click logs them. Also on the status bar.
  - **COUNTLIST**: the Count palette (blocks with counts, overlapping duplicates, select / step through instances, object totals). `COUNT` stays the command-line count, as in AutoCAD; the ribbon “Count” palette button now runs COUNTLIST (before, it ran nothing useful).
  - **ACTIVITYINSIGHTS**: timeline of commands and edits for the open drawing. Kept with the drawing in memory but not written into saved files or undo snapshots, and kept across undo.
  - **TRACE / TRACECLOSE**: translucent review overlay drawing on layer TRACE; Promote moves the markups to MARKUP.
  - **START**: Start tab with templates, recent documents and tools.
  - **SELECTIONCYCLING** and the status-bar **SC** button: when on, clicking overlapping objects lists them to choose from. Off by default (it was never active before, so clicks behave as they always have).
  - **Hover grip menu**: hovering a grip offers Stretch plus object actions (Add/Remove Vertex, Convert to Arc/Line, Lengthen, Dimension, Edit Text, Rotate, Edit Block).
  - Cursor badge next to the crosshair for common commands.
- Kept standard behaviour: `SC` stays **SCALE** (the module had remapped it to SELECTIONCYCLING), `COUNT` is not replaced, and the ViewCube Home button keeps zooming to extents in 2D (the module would have switched to a 3D view).
- Fixed: the selection-cycling list closed itself on the same click that opened it.
- New browser test `tests/browser/acad2027.test.js` (32 checks); it and `tests/acad2027.test.js` now run in CI. Help index regenerated (272 commands; SC listed under SCALE again).

## v1.2.32

Fixes from the v1.2.31 audit.

- **Licence gate now actually runs (critical).** `licence.js` declared `const WebCADLicence` (not a `window` property) and loaded after `app.js`, so `bootLicence()` found nothing and the trial/licence was never enforced in the browser or the desktop app. `licence.js` now loads before `app.js` and publishes a frozen, read-only `window.WebCADLicence`. A missing licence module or an unexpected error now keeps the app locked (fail closed).
- **Gate hardening.** While the gate is open the rest of the page is inert and keys typed outside the dialog are swallowed, so nothing reaches the command line behind it. A well-formed but forged stored key is caught at boot (not 15 s later). The continuous check keeps running while blocked and re-shows a gate hidden by hand within seconds. Gate text and days-left come from the authoritative status (Rust on desktop). Opening the gate from ABOUT on a licensed copy can be closed again.
- **Plugins.** The Plugin Manager registered `PLUGINS`, `PLUGINLOAD`, `PLUGINUNLOAD` and every plugin command into a separate `window.Commands` object the app never reads, so none of them worked; they now use the live registry. No plugin code runs unless the copy is licensed or in its trial (checked on every load), so a plugin cannot skip the gate. `PLUGINUNLOAD` no longer throws (`yield*` on an async function).
- **AI keys (desktop).** Adding a custom AI server now needs a native confirmation dialog (a page script cannot add one silently), and each built-in provider's API key is only ever sent to that provider's own host.
- **Installer.** The desktop build now ships a staged copy of `webcad/` without `tests/` (1.7 MB), `README.md` and the npm files (`src-tauri/build.rs` → `dist-web`).
- New tests: `tests/browser/licence-gate.test.js` (27 checks) and licence/unload checks in `tests/plugins.test.js`, both added to CI; Rust test for the provider-host rule. Help index regenerated (271 commands). `Cargo.lock` brought in sync with `Cargo.toml`. Browser About shows the current version.

## v1.2.31

- **Licence dialog always-visible fix**: the activation gate now forces display/visibility when shown (shared-dialog guard also re-displays it), so expired/tampered-trial users reliably see the “Activate WebCAD” dialog. Previously a hidden inline style could keep the gate invisible.
- **Version shown in About** now reads the installed app version (already wired) — check About → version to confirm you are on 1.2.31+.

## v1.2.30

- **Licence dialog fix**: the activation gate is now a single shared dialog (boot + continuous re-check can no longer race/close each other) and it re-opens until a valid key is entered. Previously the dialog could fail to appear on expired trials.
- **Key Generator one-click build**: new manual GitHub workflow “Build Key Generator (owner only)” (`Run workflow` button) produces Windows/Linux/macOS installers as artifacts — no terminal needed on the owner's PC. Double-click launchers (`tools/keygen-app/START-HERE.bat`, `start-here.sh`) included. The key generator is never bundled in customer installers.
- Plugin registry guards for browser contexts (`Commands` may be undefined).

## v1.2.29

- **Licence authority moved to the Rust backend** (`licence.rs`, bundled in the installer — no server): Ed25519 verification with `ed25519-dalek`, MAC-protected trial state in app-data/app-config files, fail-closed status. Desktop builds ask Rust first; the browser build keeps the WebCrypto fallback.
- **Plugin system**: `PLUGINS` manager (ribbon: AI & Automation → Plugins) — install plugin folders (`.zip` packs, `plugin.json` + `.js`/`.lsp`), single `.js`/`.lsp` files, enable/disable, load/unload, remove, and automatic startup loading. Plugins register commands via `api.registerCommand(...)` and use the `cad` automation API. Example plugin in `tools/plugins/hello-box/`; guide in `docs/PLUGINS.md`. Plugins are trusted code (like `.lsp` scripts) — there is no DLL plugin ABI by design.
- Help index regenerated (269 commands).

## v1.2.28

- **Licence system**: 14-day free trial with an activation gate, then a signed licence key is required (Ed25519, verified offline). Keys are issued only by the author; there is no price or payment link in the app.
- **Anti-bypass hardening**: tamper-evident trial clock (MAC + mirrored slots), fail-closed checks, licence re-verified continuously while running, and removing a key no longer restarts the trial.
- **Owner key generator app** (`tools/keygen-app`): Tauri window app with Rust signing (`ed25519-dalek`); the vendor private key is never stored in the binary. Owner only — never distribute to customers.
- **Bug fixes B1–B13** from `docs/BUG-AUDIT.md`: autosave quota reporting and flush, DXFOUT no longer clears the modified flag, help-index generator now reads `Object.assign` registrations (268 commands), undo byte budget, single serialization, `DDIM` alias fix, session-only AI keys by default, bounded `Math.max/min` spreads, background-tab close fix, import shape validation, global error handlers, and layout normalization.
- Install/licence/troubleshooting guide: `docs/INSTALL-LICENCE-GUIDE.md`.

## v1.2.27

- **Documentation: AutoCAD feature audit** — `docs/AUTOCAD-FEATURE-AUDIT.md` compares WebCAD's coverage with AutoCAD area by area (2D drawing and modify, selection and drafting aids, layers, annotation, blocks, xrefs and underlays, layouts and plotting, 3D solids, surfaces, mesh, rendering, file interchange, automation/LISP, constraints, Express Tools, cloud and vertical toolsets), with a prioritised gap list and roadmap.
- No application code changed in this release; the desktop installers are built from the same sources as v1.2.26.
- README version corrected to the current release.

## v1.2.26

- **Array Levels**: rectangular, polar and path arrays have a **Levels** option and a Levels group in the Array Creation panel (Levels, Between, Total). Levels are copies of the whole array stacked along Z (the normal of the drawing plane), shown in 3D views and included in zoom extents.
- Associative off with levels gives separate copies on every level; DXF export writes one insert per item and level with its elevation.
- DXF: insert elevation (Z) is now read and written, and inserts with an elevation are drawn at that height in 3D views.

## v1.2.25

- **ARRAY works the standard CAD way**: ARRAY asks for the type `[Rectangular/PAth/POlar]`; ARRAYRECT, ARRAYPOLAR and ARRAYPATH start one type directly. The array appears at once with default values (4 columns x 3 rows; 6 items over 360°; items along the whole path), then `Select grip to edit array or [...] <eXit>` lets you change it until Enter.
- **Array Creation panel** over the ribbon while the array is being made or edited: Columns / Rows / Items with **Between** and **Total**, Associative, Base Point, Rotate Items, Direction, Tangent Direction, Align Items, Measure / Divide and **Close Array**.
- **Options**: rectangular ASsociative / Base point / COUnt / Spacing (with Unit cell) / COLumns / Rows (with Total); polar ASsociative / Base point / Items / Angle between / Fill angle / ROWs / ROTate items; path ASsociative / Method (Divide / Measure) / Base point / Tangent direction / Items (Fill entire path) / Rows / Align items.
- **Grips while the command runs**: drag the column / row spacing, counts, the far corner, the polar angle between and fill angle, the path item spacing and count, and the row spacing of polar and path arrays.
- **New**: rows in polar arrays (rings outward) and path arrays (offset from the path); path arrays put the middle of the objects on the start of the path; Associative off makes separate copies when the array is closed.
- ARRAYEDIT (or double-click an array) uses the same options, panel and grips, plus Source.
- Typed option short keys: the capital letters of an option select it (X = eXit, COU = COUnt, ROT = ROTate items).

## v1.2.24

- **Every command option is a clickable link**: prompts that already list their options in brackets (TOLERANCE, UCS, LINE, SPLINEDIT, ARRAYEDIT ...) now show those options as blue links in place, not as plain text with the links cut off at the end.
- **Long prompts wrap**: the command line grows to a second line instead of cutting the prompt off with "…", so every option can be seen and clicked.

## v1.2.23

- **Ordinate dimension datum**: DIMORDINATE has a **Datum** option to pick the point (0,0) that ordinate dimensions measure from, and the new **DIMDATUM** command (Annotate → Dimension menu → Ordinate Datum) sets it too. The datum is saved in the drawing and can be undone. Without a datum point, ordinate dimensions measure from the UCS origin (they used to measure from the world origin even with a UCS). Each dimension's datum can still be changed in Properties (Datum X / Datum Y).

## v1.2.22

- **Undo goes back one step at a time**: each step of a command that changes the drawing is now its own undo step: every LINE segment, every COPY, every TRIM / EXTEND pick, every Match Properties pick, every -FEATURES edit. U / Ctrl+Z used to go back to before the whole command.
- **U / Ctrl+Z inside a command** that has its own Undo option (LINE, PLINE, COPY, SPLINE, HATCH ...) takes back only its last step and the command keeps running, as with the command's Undo option.
- REDO brings steps back one at a time.

## v1.2.21

- **Dimension Style Manager opens on the right style**: on the style of the selected dimensions, or else on the current style (marked ▶). It used to open on Standard, so changes were often made to a style no dimension used and nothing changed in the drawing.
- **Which dimensions follow the style**: the manager shows how many dimensions use the selected style, warns when none do, and lists dimensions that have their own settings (from Properties or Match Properties) which win over the style, with a **Make them follow the style** button (one undo step).
- **Dialogs always fit in the window**: a dialog that opens partly below the window moves up so its buttons can be reached; a dialog taller than the window scrolls inside. Dialog sizes are now measured correctly while their opening animation runs.
- **Match Properties** names the source object (and a dimension's style) in the command line, and says when the destination objects already have the same properties.

## v1.2.20

- **Fixed: Match Properties did not copy everything to dimensions and leaders**. Besides the dimension style it now copies a dimension's own settings made in Properties: text height, text style, text position, arrow type and size, extension line offset and extension, decimal places, measurement scale, prefix, suffix, tolerance and overall scale. The measured text override of the destination is kept. Leaders get the text height, landing distance and arrow; tables get the text style and text height. Checked with every object type in one crossing window.

## v1.2.19

- **Move dialogs anywhere**: every dialog and palette (Dimension Style, Text Style, Layers, Properties, Plot, Settings, Match Properties settings, Feature History, Mass Properties, AI and Fasteners panels, About …) now moves by its title bar to any part of the window: over the ribbon, over the command line, to every edge. The title bar always stays on screen, a double-click on it centres the dialog, and the dialog you move or open comes to the front. After the window is resized, moved dialogs are pulled back into view.
- **Professional 3D grid**: the working-plane grid now fills the whole viewport (it used to stop in a square), with quiet minor lines every 1, 2 or 5 × 10ⁿ units (never closer than about 16 px, also on tilted views), clearer major lines, the plane's axes in their colours (X red, Y green, Z blue) and a soft fade at its far edge (toward the horizon in perspective). Its colours are now mixed correctly for the screen, so the lines are no longer too bright.

## v1.2.18

- **Radius and diameter dimension grips**: a selected radius dimension now has three grips: the arrow point on the arc (drag it around the centre; the text keeps its distance), the text, and the centre (moves the whole dimension). A diameter dimension has a grip on both arrow points. Object snap also finds the arrow points.
- **Extension arc**: when the arrow of a radius or diameter dimension lands beyond the measured arc (for example on a fillet), a thin arc continues the arc up to the arrow, with a small gap at the arc's end. Move, rotate, mirror and scale keep it.
- **DIMRADIUS, DIMDIAMETER, DIMJOGGED and DIM on polylines**: picking an arc segment of a polyline (such as a filleted corner) measures that arc; DIM also dimensions a straight polyline segment.
- **Angular dimension grips** on both line points, and **arc length dimension grips** on both arc ends (they slide along the arc) and the centre.
- **Fixed**: JOIN stopped with an error when a selected polyline had arc segments.
- **Fixed**: the AI assistant panel (ASSISTANT) did not open; dimensions created by the AI assistant drew without a centre.
- Every command was started and cancelled in an automated check: no errors.

## v1.2.17

- **Match Properties (`MATCHPROP` / `MA`) improved**: pick or window the destination objects, each pick is applied at once (no Enter needed); Enter or Esc ends. New **Settings** option (at both prompts) with check boxes for Color, Layer, Linetype, Lineweight, Material, Text (style, height, font, bold, italic, width factor), Dimension / leader style, Hatch (pattern, scale, angle, gradient) and Annotative; the choice is remembered. Text, dimension and hatch properties are copied only between objects of the same kind. Objects on locked layers are skipped, and one `U` undoes the whole command.

- **Windows: one installer**: only the `.exe` setup installer is built now (the `.msi` is no longer made).

## v1.2.16

- **Normal 3D Modeling Grid**: Tuned `syncGrid()` in `view3d.js` to match the calm, normal 2D grid spacing and subtle minor/major contrast (`0x28303a` / `0x343e4b`, `opacity: 0.78`) without overly dense lines.

## v1.2.15

- **Polished Depth UI**: Refined `html.ui-depth` panel cards, rounded palettes/dialogs/menus, crisp antialiased typography, focus rings, primary button gradients, and slim custom scrollbars across Dark and Light themes.

## v1.2.14

- **Smaller Windows installers again** (a few MB instead of about 290 MB): the WebView2 runtime is no longer packed into the installer. Windows 10 and 11 already have it; on a PC without it the installer downloads and installs it automatically.
- **Constant High-DPI Resolution & Fixed 3D Grid**: Removed the 2× DPR cap on the 3D WebGL renderer so high-DPI displays render at full native resolution (`devicePixelRatio`), and fixed `syncGrid()` in `view3d.js` to dynamically scale grid extent with zoom (`halfH`), enable `depthTest` against solids, disable `toneMapped` washout, and dispose grid materials cleanly.

## v1.2.13

- **Parametric 3D (feature history)**: solids made with `BOX`, `CYLINDER`, `CONE`, `SPHERE`, `TORUS`, `WEDGE`, `PYRAMID`, `EXTRUDE`, `REVOLVE`, `UNION` / `SUBTRACT` / `INTERSECT` and `FILLETEDGE` / `CHAMFEREDGE` remember how they were built. **`FEATURES`** (Solid Editing → History) shows the feature tree: change a length, a hole radius, a fillet radius or a chamfer distance, switch a feature off, and press Rebuild (one undo step). Picked fillet / chamfer edges follow size changes. `-FEATURES` does the same on the command line. Moving or rotating a solid keeps its history; a solid edited by a command that does not record history says so instead of rebuilding wrongly.
- **DWG compatibility** (tested with 142 real DWG files, R13 to 2018): drawings opened from DWG can be saved back to DWG again (re-saving failed for most files). DXF objects without a handle no longer break the saved DWG. Multilines, 3D faces, wipeouts, multileaders, tables and tolerance frames that WebCAD keeps unchanged are now displayed. Files older than R13 show a clear message.
- **Large drawings** (tested with 20 000, 100 000 and 300 000 objects): saving a 100 000-object drawing as DWG takes about 4 s instead of 76 s; drawings with 300 000+ objects open (they failed before); moving the mouse over a big drawing no longer redraws every object (about 20 ms instead of 370 ms per move at 100 000 objects); zooming and panning stay smooth and redraw sharp when the view stops.
- **Code signing ready**: the installer build signs the Windows `.exe` / `.msi` (Azure Trusted Signing, SSL.com eSigner or a `.pfx`) and the macOS app (Developer ID + notarization) when the signing secrets are added to the repository, and checks every signature. See `webcad-desktop/CODE-SIGNING.md`.

## v1.2.12

- **Offline Windows installers**: the `.msi` and `.exe` installers now include the Microsoft Edge WebView2 runtime and install it silently when a PC does not have it, so WebCAD installs without an internet connection. Each Windows installer is now about 290 MB.

## v1.2.11

- **Bigger icons**: new **Icon Size** setting (Small / Medium / Large) in Drafting Settings → Appearance; **Large is the default** (40 px ribbon icons, larger small buttons, quick access, status bar and navigation bar icons). The ribbon grows to fit.
- Ribbon panel titles are no longer cut off at the bottom at the Small size.
- **3D starts in the Right view**: switching to the 3D workspace, starting orbit or perspective from the 2D plan, the navigation cube home / double-click and `-VIEW` now use the Right view (the app still opens in the 2D Top plan).
- Template names on the Start page no longer use third-party file names.

## v1.2.10

- **Enhanced 3D view is smoother**: zooming, panning and orbiting no longer rebuild every solid's material when the camera stops (no shader recompiles, no stutter on large models); only the shadows are switched back on.
- **Ground shadows are visible** in the Enhanced 3D view: the key light now follows the view (from the upper left), so shadows fall beside the objects instead of hidden behind them, and they are a little darker.
- **Light theme**: the drawing tab bar now follows the light colours too.
- Changelog cleanup (left-over merge markers removed).

## v1.2.9

- **3D Depth UI Theme & Light Mode**: Added switchable **Depth / Flat** UI style (`html.ui-depth`, default `Depth`) and **Dark / Light** color theme (`html.ui-light`) in Drafting Settings (`localStorage`), featuring layered soft shadows, subtle surface gradients, tactile hover/active button depth, 120–180 ms transitions, dialog entrance animations, and `prefers-reduced-motion` support.
- **Enhanced 3D Viewport Quality**: Added switchable **Enhanced / Standard** 3D view quality in Drafting Settings and the viewport label menu (`localStorage`), featuring physically based materials (reusing `Render3D.PRESETS` + document materials, with neutral satin fallback), studio PMREM environment lighting, ACES Filmic tone mapping, soft ground shadow catcher, smooth camera transitions for view changes and zoom extents, 60 fps orbit shadow-drop optimization, WebGL context loss/restore handling, and full GPU resource disposal.

## v1.2.8

- **`FILLETEDGE` / `CHAMFEREDGE` work on the edges you pick** (before, every edge of the solid was changed). Point at an edge in a 3D view: it lights up; click to add it (click again to remove it, `Undo` removes the last). `Radius` / `Distance` options while picking. After Enter the result is previewed in place of the solid; Enter accepts, `Radius` / `Distance` changes the value and updates the preview, Esc leaves the solid unchanged. Edges of several solids can be picked in one go. Chamfers can use two different distances (the first is on the face you click on).
- **`SOLIDEDIT`**: picked faces are outlined; clicking a picked face again removes it.
- Previews added to `ALIGN` (objects follow the cursor, then rotate to the second point) and `LIMITS` (rectangle).

## v1.2.7

- **Rendering**: `RENDER` (Draft / Medium / High quality, physically based materials, soft shadows, studio lighting, Save PNG), `MATERIALS` (steel, stainless, aluminium, brass, copper, chrome, cast iron, titanium, plastic, rubber, glass, painted, ceramic, plus your own), `LIGHT` (point, spot, distant), `RENDERENVIRONMENT` (background, shadows, exposure) and `CAMERA` (named views). New **Render** panel on the Visualize tab.
- **LISP**: a built-in LISP interpreter compatible with common AutoLISP® programs: `defun` / `c:` commands, `(command ...)`, `getpoint` and the other `get` functions, `entget` / `entmod` / `entmake`, `ssget` with filters, `getvar` / `setvar`, lists, strings and math. Type LISP at the command line (also as an answer inside a command, and `!var`), load `.lsp` files with `APPLOAD` (with a startup suite), and use the `VLISP` console.
- **NURBS surfaces**: `NURBSSURF`, `CONVTONURBS`, `CVEDIT` (drag control vertices), `CVREBUILD`, `CVSHOW` / `CVHIDE`; `THICKEN` works on NURBS surfaces.
- **Mesh face editing**: `MESHEXTRUDE`, `MESHCREASE` / `MESHUNCREASE` (sharp edges kept through smoothing), `MESHMERGE`, `MESHCOLLAPSE`.
- **`REFEDIT` / `REFCLOSE`**: edit a block reference in place and save the changes to every reference (or discard them). A drawing saved during the edit is saved as it was before it.
- **`DWGCOMPARE`**: compares two open drawings and shows unchanged, only-in-this, only-in-other and changed-properties objects on coloured layers in a new tab.
- **Plot style tables**: `PLOTSTYLE` with monochrome, grayscale and screening tables and your own `.ctb` tables (plotted colour, lineweight and screening per colour); chosen in the Plot dialog.
- Product text no longer uses third-party trademarks as names of WebCAD features or file types.

## v1.2.6

- **`SOLIDEDIT`**: face Extrude / Move / Offset (along the face normal, negative presses in) and Taper (draft angle about a neutral plane), picked by clicking faces in a 3D view; body Separate, Clean, Check and Shell. Delete face is not available in the bundled OpenCascade build and says so.
- **`INTERFERE`**: checks pairs of solids, reports interference volumes and creates red interference solids on layer `INTERFERENCE`.
- **Surfaces**: `PLANESURF`, `SURFEXTRUDE` (and `EXTRUDE` of open curves), `SURFREVOLVE`, `SURFLOFT`, `SURFOFFSET`, `THICKEN`, `CONVTOSURFACE`; surfaces draw double-sided. New **Surface** ribbon tab (3D workspace).
- **Mesh modeling**: `MESH` primitives (box, cylinder, cone, pyramid, sphere, torus), `MESHSMOOTH`, `MESHSMOOTHMORE` / `MESHSMOOTHLESS` (Catmull-Clark, up to level 4), `MESHREFINE`, `CONVTOSOLID` (sewn into an exact solid). New **Mesh** ribbon tab.
- **`MLEADERSTYLE`** (text height, arrowhead, arrow size, landing, text frame, annotative) used by `MLEADER`; **`TABLESTYLE`** (text height, title scale, cell alignment) used by `TABLE`.
- **`FIELD`**: live text for date, file name, author, sheet number / title / count, custom properties, and area / perimeter / length / radius / block name of an object; written to DXF/DWG with its current value.
- **`RECOVER`** (application menu): opens damaged DXF/JSON files (drops malformed group codes, closes truncated files) and repairs the drawing (invalid coordinates, missing layers and blocks, self-referencing blocks, duplicate ids).

## v1.2.5

- **DXF/DWG anonymous blocks**: blocks whose names start with `*` are written as AutoCAD anonymous blocks; WebCAD's `*A` associative-array blocks are renamed `*U<n>` (with references), and generated `*D` dimension blocks never reuse an imported `*D` name, so AutoCAD no longer gets invalid or duplicate block names.
- **`TRIM` with explicit cutting edges**: a cutting edge that is itself trimmed stays a cutting edge (its pieces replace it); the next pick no longer fails with an error.
- `api.get` returns `null` for objects that no longer exist instead of throwing.

## v1.2.4

- **Single-Line `TRIM` Support**: `TRIM` in Quick Mode (`<select all>`) now trims standalone single lines, arcs, circles, and non-intersecting polyline segments in addition to intersecting joints, with full red dashed hover cut previews (preserving `e.plane` in 3D views).

## v1.2.3

- **Realistic Visual Style Upgrade**: Added procedural studio IBL environment map (`PMREMGenerator`) and 3-point camera rig lighting, crisp shading without white washout, subtle front-edge definition, front-lit solid selection highlighting with muted hidden lines, and 3D triangulated rendering for solid/gradient hatches, regions, wipeouts, and raster images (`gFills`).
- **Draw & Edit in Every 3D View**: Added per-view working planes (`Front`, `Back`, `Left`, `Right`, `Bottom`, plus elevation/face planes in Isometric views), dynamic working grid alignment, 3D grip handles & live in-plane stretching, 3D planar Osnaps, accurate `Dim3DOverlay` projection for planar text/dimensions, and plane-normal `EXTRUDE` (including Direction & Taper) from any view.

## v1.2.2

- **3D Modeling Workspace Default View**: Switching to the **3D Modeling** workspace (or choosing `SE Isometric` / 3D Views) now defaults to **SE Isometric** with **Shaded with edges** visual style, matching AutoCAD; switching back to **Drafting & Annotation** restores **Top / 2D Wireframe**.

## v1.2.1

AutoCAD 2027 workflow & productivity experience upgrade:

- **AutoCAD Start Tab (`START`)**: Templates (`acadiso.dwt`, `acad.dwt`, Architectural, Aerospace/Tooling, `acad3D.dwt`), Recent Documents, and quick productivity launchpad.
- **Quick Measure (`QUICKMEASURE` / `QM`, `MEASUREGEOM -> Quick`)**: Live hover raycasting displays horizontal/vertical gap dimensions, `90°` orthogonal corner markers, line lengths/angles, and circle/arc radii & diameters.
- **Unified Smart Dimension (`DIM`)**: Auto-detects hovered lines, circles, arcs, or two points to place linear, aligned, radius, or diameter dimensions with live preview.
- **Selection Cycling (`SELECTIONCYCLING` / `SC`)**: Floating candidate menu with live hover highlight when clicking overlapping objects.
- **Multifunction Hover Grip Menu**: Pause over grips for contextual actions (Polyline add/remove vertex & arc conversion, Line lengthen, Dimension edit/flip/continue, Text edit/rotate, Block Editor).
- **Count Palette (`COUNT`)**: Interactive block & object breakdown with duplicate warnings and `◀ 1/N ▶` instance zoom cycling.
- **Activity Insights (`ACTIVITYINSIGHTS`)** & **Trace Overlay (`TRACE` / `TRACECLOSE`)**: Per-drawing searchable timeline log and translucent markup review overlay with promote-to-`MARKUP` action.
- **3D Drawing Planes & Close Prompt**: Entity 3D plane projection support (`hasPlane`, `planeTo3D`, `viewPrims`) and Yes/No/Cancel unsaved-changes quit prompt on desktop.

## v1.2.0

T2D DSL engine moved to Rust with JS fallback and parity tests.

- New pure-Rust crate `webcad-desktop/t2d` (lexer, parser, AST, geometry, builder,
  entities, errors) porting the deterministic Text-to-Drawing engine. No Tauri dependency.
- The desktop app exposes it as the `t2d_execute` Tauri command; the JS engine in
  `webcad/js/t2d-dsl.js` stays as the reference implementation and fallback.
- `buildAsync()` uses the Rust engine by default (`t2d.engine` setting, `"rust"` or `"js"`)
  and falls back to JS with a warning if the Rust command fails. Synchronous `build()`
  stays JavaScript because Tauri invoke is async.
- 175-case JS/Rust parity suite (`webcad/tests/t2d-parity/`) with a 1e-9 numeric tolerance
  and error matching by line number and kind. CI fails on any divergence.
- Engine limits in Rust: 64 KB input, 64 holes, polygon sides 3–64, 5000 output entities.
- Spec: `docs/t2d-dsl-spec.md`; known differences: `docs/t2d-parity-notes.md`.

## v1.1.25

- JOIN: mixed line/arc chains into closed polylines with bulges (1e-6 mm tolerance, arc
  direction normalized, chain sequencing, collinear line collapse, two arcs -> circle).
- PLINE Close no longer adds a zero-length segment with a spurious bulge.
- `cad.pline(pts, closed, bulges)` accepts bulge segments; AI prompts require closed
  rounded profiles as one polyline.

## v1.1.24

- Text-to-Drawing Accept inserts through the real `window.WebCAD` context
  (`recordChange`/`api`) instead of the bare window.
- Closed bulged pline area is accurate (arc endpoints kept while flattening).

## v1.1.23

- Text-to-Drawing fast-path parsing fixes (slot bulges, single quotes, dedupe) and
  hardened desktop open guards.
