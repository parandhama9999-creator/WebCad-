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

- Filling of open flash gutters and full helical rolled threads inside 3D FEA (thread rolling diameter is computed analytically).
- Inter-station induction/furnace transfer dwell simulation over long conveyor delays (blow-to-blow adiabatic work heat and die-contact conduction/chilling are coupled during each stroke).
- Pressing of arbitrary unrelated non-fastener brackets/plates together. Up to v1.2.191 external external-CLI assembly jobs were offered; that option was removed for license isolation.

## The head & parts from PARTTOFORGE

*Press the head* solves every blow of cold or warm headed parts: extrusions of the shank, cone preforms, 3D hexagon/12-point (`bihex`)/round/flange heads, hollow bores/nuts/sleeves/washers with internal mandrels, plain pins, and recess punch penetration (`hex`/`round`/`poly`). `AUTOSTAGE` plans and triggers all stations in sequence (`Cadora`'s built-in pure-JS solver, zero external installers). Stress in punches, extrusion dies, heading dies, and recess pins, spring back, surface folds, Cockcroft–Latham / Oyane damage, 360° Shanley tangent-modulus buckling, Vickers hardness HV, and velocity-tracked grain-flow fibers follow automatically.

- **Contact & Symmetry:** 30° 1/12th sector exact symmetry for hex, 12-point (`bihex`), and round/flanged heads with Rockafellar Augmented-Lagrangian (`lam`) contact for closed pockets and reduced penalty-stiffness scatter (`< 3%` over a 10× stiffness span).
- **Coupled Thermal, Rate & Microstructure:** Temperature (`20–1150 °C`) and press speed (`SPM`) couple via Johnson–Cook rate & thermal softening, Taylor–Quinney adiabatic plastic heat (`β=0.9`), and tool-interface chilling; local hardness (`HV`) and grain-flow fiber polylines are tracked across remeshes.
- **Read the load as a range.** It rises steeply in the last few hundredths of a millimetre when a closed cavity fills completely. The page reports both 95% stroke load and final peak load.
- **Extrusions:** load rises as the wire fills the cone/land, then falls as held container wall friction shortens. Work hardening (`eps0`) carries forward to subsequent stations unless annealed.
- **Ductile Fracture & Buckling:** Normalized Cockcroft–Latham (`Ccrit`) and Oyane triaxiality damage track barrel/rim/chevron risk; slender free-length columns (`L/D > 2.25`) report Shanley tangent-modulus stability SF and lateral sensitivity.
- The 3D view rotates/cuts open the 12-sector assembly, while 2D sections toggle between **Strain + Fibers**, **Temperature °C**, **Ductile Damage**, and **Grain Flow Emphasis**.

### Stress in the tools, spring back, folds

After the last blow completes, Cadora solves elastic tool stresses and post-forming defects:

- **Tools analyzed:** Extrusion dies, Finish punches, **Heading dies** (held-shank radial pressure + under-head clamping in shrunk carbide/H13 steel ring), and **Recess pins** (peak compressive + root stress + pin buckling SF).
- **Assumed limits:** 1000 MPa tension for WC-Co carbide under fatigue, 1200 MPa Von Mises for H13 shrink rings, 2400 MPa compression for recess HSS/carbide pins. Verify with your carbide/steel supplier.
- **Spring back & Folds:** Elastic unloading of the metal combined with die cavity opening estimates final AF/OD growth. Surface folding tracks self-intersection and sharp notch turn angles (`> 60°` WARN, `> 100°` RISK).
