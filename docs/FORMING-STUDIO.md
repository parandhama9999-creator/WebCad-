# Forming Studio

`FORMINGSTUDIO` estimates cold heading, upsetting and forward extrusion. It works at two levels:

1. **Formulas**: load, energy, die pressure, press use, bending, tool life.
2. **Cadora's own solver**: it presses every blow of a headed part, see *The head from PARTTOFORGE*. No other program is needed, and there is no mesh to set.

> **How far to trust it.** Nothing here replaces a trial. The biggest unknown is the material: the program uses typical curves, your bar has its own. What was compared with a real solver, how closely it agreed and where it failed is in [FEA-VALIDATION.md](FEA-VALIDATION.md). No result was compared with a real press.

## The seven pages

| Page | What to do there |
|---|---|
| 1 Start | Choose a template close to your part. |
| 2 Billet & Material | Wire diameter, length, and the length held in the die (it is not upset). The list says which materials have a published curve. *Own material* takes your certificate or test curve. |
| 3 Dies, Punch & Mold | Interference of the shrink ring. For 3D: *Import 3D Solids* and give every solid its role. |
| 4 Press & Friction | Up to five stages. Hardness is carried on from stage to stage; tick *Annealed before this stage* if it is taken away. |
| 5 2D Forming View | Load, strain and stress along the stroke, defects and tool life. The coloured part is an illustration. |
| 6 3D Preview & Simulation | Motion and exploded view of the tools, the checks of a stage, and the way to *Auto Stages*. |
| 7 Report & Export | Table, CSV, HTML, print. *Save to Drawing* keeps the study in the drawing. |

## Own material

Use this for every alloy that is not in the list, and for every decision: open *Own material* on page 2.

| From | What you need | How good |
|---|---|---|
| test curve (CSV) | Two columns, strain and stress in MPa. Tick *force / first area* for a normal tensile test. | Best. The page says how far the curve is off at most. |
| certificate | Tensile strength Rm **and** uniform elongation Ag (at the largest force, not the elongation after fracture A) | Good up to that strain. |
| certificate | Only Rm and yield strength Rp0.2 | Stainless steel and brass can really need up to 30 % more load. |
| K and n | From a data sheet or your laboratory | As good as its source. |

*Kind* sets stiffness, density and heat values. The formulas, both solvers and `PARTTOFORGE` then use this material, it is saved with the study in the drawing, and the report says where K and n came from. Damage and the Johnson–Cook curve are not shown for it, because nothing is known about them.

## Weak places, and how to make the tools last longer

After the pressing in `PARTTOFORGE` or Auto Stages the window shows *Weak places, the first to fail on top*:

1. **The picture of the tools** is coloured by tension. The red circle is the highest tension, the black numbers are the places of the list.
2. **The graph** shows how the stress of every tool grows over its stroke, in percent of the limit taken for it. A line above 100 is a tool that is overloaded.
3. **The list** says for every place: which tool, diameter and depth, what happens (crack, overloaded pin, wear, crack in the part), from where in the stroke it grows, and what helps. For punches and extrusion dies Cadora calculates the tool again with an earlier stop, a corner radius 1.5 times as large and a fit 1.25 times as tight, and tells which of them gives a longer life and which is of no use.

The limits (1000 MPa tension in the carbide, 2400 MPa pressure on the pin, 1200 MPa in the ring) are assumed values. The gains are rough, because the pressure of the metal is kept the same. The recess pin is worked out by formula. Change one thing at a time, press again, and prove it with a trial.

## Life of the tools, set to your shop

After `Press the head` in `PARTTOFORGE` or Auto Stages the list *Stress and life of the tools* says for every carbide tool how many blows it may last until a crack, and until 0.05 mm is worn off. Without your own records this is a very wide band and not a promise.

1. Take a part you already make, with the tools you really use, and press it in Cadora.
2. Under *Your own tool* choose the tool. Type after how many parts it cracked, or how much it wore (mm) after how many parts. `Keep`.
3. From then on every part is calculated with your records, and the band is narrow. More records make it better. They stay on this computer; `Delete records` takes them away.

The records hold for the same carbide, surface, coating and lubricant. A crack at a stress that carbide bears for ever is refused: it has another cause (sharp edge, spark eroded surface, setting).

## Defects and tool life

| Sign | Meaning |
|---|---|
| PASS | Looked at, within the limit named in the line. |
| WARN | Close to a limit. |
| RISK | Beyond a limit. |
| OPEN | **Not looked at.** This page does not calculate it. |

- **Edge filled**: how far the metal stays away from the edge of a straight cylinder between flat dies. It does not say whether a closed cavity fills.
- **Folds**: free length against diameter, and sharp bends in the solved surface. Bending to one side and folds smaller than an element are not seen.
- **Die wear**: pressure times sliding way with an assumed wear factor. Ten times more or less is possible. Use it to compare two designs, not to plan tool changes.
- **Carbide insert, shrink ring**: exact formulas for thick rings, with the punch pressure in the bore as upper limit. The number of strokes uses an assumed fatigue curve.
- **Cracks inside the part are not checked.**

## What it cannot yet do

- Full helical rolled threads inside 3D FEA (thread rolling diameter is computed analytically).
- Microstructure grain-size recrystallization / phase-transformation modeling (DRX/SRX).
- Pressing of arbitrary unrelated non-fastener brackets/plates together. Up to v1.2.191 external-CLI assembly jobs were offered; that option was removed for license isolation.

## The head & parts from PARTTOFORGE

*Press the head* solves every blow of cold or warm headed parts: extrusions of the shank, cone preforms, 3D hexagon/12-point (`bihex`)/round/flange heads, **open-flash gutter** parts, hollow bores/nuts/sleeves/washers with internal mandrels, plain pins, and recess punch penetration (`hex`/`round`/`poly`). `AUTOSTAGE` plans and triggers all stations in sequence (`Cadora`'s built-in pure-JS solver, zero external installers). Stress in punches, extrusion dies, heading dies, and recess pins, spring back, surface folds, Cockcroft–Latham / Oyane damage with element-kill fracture softening, coupled elastic die expansion, inter-station cooling/reheat, a rule of thumb for bending aside, Vickers hardness HV, and velocity-tracked grain-flow fibers follow automatically.

- **3-pane window:** `FORMINGSTUDIO` features a left **Process Tree**, permanent dark **3D/2D Studio Viewport** (`3D Cutaway`, `Exploded Mold`, `2D Section`, `Force vs Stroke`), and right **Property & Shop Trial Calibration Inspector**.
- **Pictures:** `2D Section` shows the pressed metal of the last *Press the head*, or a plain outline. `3D Cutaway` and `Exploded Mold` are sketches from the sizes of the stages.
- **Not calculated:** how the bore of a nut or sleeve is made (the calculation starts with a ring that has its bore), the hexagon around a recess (the recess is pressed in a round die), grippers between the stations.
- **Contact & Symmetry:** 30° 1/12th sector exact symmetry for hex, 12-point (`bihex`), and round/flanged heads with Rockafellar Augmented-Lagrangian (`lam`) contact for closed pockets and coupled elastic die radial compliance during flow.
- **Coupled Thermal, Rate, Inter-Station Dwell & Microstructure:** Temperature (`20–1150 °C`), press speed (`SPM`), and inter-station transfer cooling/induction reheat couple via Johnson–Cook rate & thermal softening, Taylor–Quinney adiabatic plastic heat (`β=0.9`), and tool-interface chilling; local hardness (`HV`) and grain-flow fiber polylines are tracked across remeshes.
- **Read the load as a range.** It rises steeply in the last few hundredths of a millimetre when a closed cavity fills completely. The page reports both 95% stroke load and final peak load.
- **Socket heads:** the head is held in a die insert at the preform and at the socket. The pin stops before the head is completely full, so the upper edge of the socket opens a little; look at the cut of the last step for the depth at which the full width begins. The smallest thickness between socket and outside is measured before the blows; `Thin head` and `The recess does not fit` come from there.
- **Extrusions:** load rises as the wire fills the cone/land, then falls as held container wall friction shortens. Work hardening (`eps0`) carries forward to subsequent stations unless annealed.
- **Ductile Fracture & Buckling:** Normalized Cockcroft–Latham (`Ccrit`) with element-kill crack softening (`cl/Ccrit >= 1.0`) and Oyane triaxiality damage track barrel/rim/chevron risk; the free length of the piece is held against the usual limits, 2.3 diameters in one blow and 4.5 under a cone punch. This is a rule of thumb: the calculation itself keeps the piece straight. The damage limits are typical values, not from your wire.
- **View3D Post-Processing:** Interactive time-step scrubber + Play/Pause, `View3D` WebGL multi-field heatmaps (`PEEQ`, `Temp °C`, `Damage`, `HV`), `Probe in 3D` tooltips, `X/Y/Z` slice planes, isosurface cutoff, and radial/axial section path plots.
- **Estimates by formula (not element calculations; not compared with a press or another program) (`free3d-solver.js`, `rolling-solver.js`, `coupled-tool-fea.js`, `metallurgy.js`, `fracture-shear.js`):**
  - *Free 3D Asymmetric & Adaptive Refinement:* Non-symmetric blocks, con-rods, L-brackets, and triangle solids (`fromMesh`) with adaptive 3D IDW transfer and open-die flash.
  - *Rotary & Helical Processes:* Thread rolling (`flat`, `cylindrical`, `planetary`), radial-axial ring rolling, and orbital/rotary swaging.
  - *2-Way Coupled Tool Stack & S-N Fatigue:* Combined punch, WC-Co insert, H13 ring, bolster, and press frame compliance with Coffin–Manson / Basquin cycle estimation.
  - *Metallurgy & Cutoff Shear:* DRX/SRX grain size (`ASTM G`), TTT/CCT quench phase/HRC/warpage, multi-temperature/rate tabular flow curves, and moving-knife wire cutoff shearing with separated slug/stock profiles.
- **Press any shape in 3D (page `3D Preview`):** Cadora's own element calculation for parts and tools without symmetry.
  1. Draw or import the workpiece, the punch and the die as solids, over each other along Z. They may stand apart: the tools are first moved along Z until they touch.
  2. Page `Dies`: `Import 3D Solids`, then check the roles `Upper Punch`, `Workpiece / Billet`, `Lower Die Insert`. One solid for each role. A missing punch or die becomes a flat plate.
  3. Page `3D Preview`: choose the stage (material, temperature, friction), type the stroke, press `Press it`. Quick takes about a minute, Fine many minutes; `Stop` ends it.
  4. Read the load curve, strain, temperature, damage, spring back and the stress that stays; `Show in 3D` colours the pressed part.
  5. **Stress and life of the drawn tools** stand below the load curve. Draw only the carbide insert, not the ring. Under `Stress in the drawn tools` choose with or without a steel ring; empty fields mean a ring of twice the diameter, made 0.45 % of the diameter too small. Give every inner corner of the tools a radius with FILLETEDGE first: in a sharp one the tension has no upper limit, and Cadora then says so and gives no crack life. This takes about one more minute for each tool. The page is for carbide tools.
  - Without solids choose a round, oval or square billet between flat plates.
  - It stops and says why when a change of shape is too large, or a tool detail is finer than the bricks. The bricks refuse a workpiece with a hole.
  - Under `Calculation` choose `Tet 3D` for a ring, a cup or any other closed solid, and for large changes of shape: the body is divided anew on the way. Quick takes one to several minutes, fine 10 minutes and more. When a punch goes deep the load curve jumps: read its middle.

### A sliding punch or a floating die on a spring

One drawn tool may slide along Z on a spring while the rest moves as usual. It needs `Tet 3D`.

  1. Draw the workpiece, the pin (the punch), the die and, as a solid of its own, the sleeve round the pin. Leave 0.02 to 0.05 mm clearance between pin and sleeve. Draw the sleeve open, its face some millimetres above the die.
  2. Page `Dies`: give the sleeve the role `Sliding Tool (spring)`.
  3. Page `3D Preview`: choose how it is pushed.
     - *Sleeve: the spring pushes it down, it goes with the punch* (sliding punch). The sleeve meets the die first, then the pin drives the metal into it.
     - *Floating die: the spring holds it up from below.* It comes down with the metal and needs its travel.
  4. Type the preload in N and the spring rate in N/mm (0 for a gas spring), and the travel in mm if it is limited. Press `Press it`.
  5. Read the lines below the load: whether the sleeve stays on the die, by how much it opens, how hard the metal pushes it and what spring holds it with 20 % reserve. A sleeve that opens lets metal out as flash: take the stronger spring and press again.

  The load curve of a sliding punch holds the force of the spring, because the press has to give it too. Only one tool can slide. The stress in the sliding tool is not calculated.

### Stress in the tools, spring back, folds

After the last blow completes, Cadora solves elastic tool stresses and post-forming defects:

- **Tools analyzed:** Extrusion dies, Finish punches, **Heading dies** (rough: the pressure of the shank on the bore is assumed), and **Recess pins** (by formula from the calculated load, not an element calculation).
- **Assumed limits:** 1000 MPa tension for WC-Co carbide under fatigue, 1200 MPa Von Mises for H13 shrink rings, 2400 MPa compression for recess HSS/carbide pins. Verify with your carbide/steel supplier.
- **Spring back & Folds:** Elastic unloading of the metal combined with die cavity opening estimates final AF/OD growth. Surface folding tracks self-intersection and sharp notch turn angles (`> 60°` WARN, `> 100°` RISK).
