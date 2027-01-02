# Forming Studio: what was checked with a real solver

> The app offers only Cadora's own solver. CalculiX and Gmsh, named below, were used by us for comparison; since v1.2.192 they are no longer an option in the app.

The numbers below were solved by CalculiX. They are written by `node tools/run-fea-benchmarks.js --long --write`, never by hand.
Run `node tools/run-fea-benchmarks.js` on your own computer after installing CalculiX: the same table must come out (the three heading dies only with `--long`, about 15 minutes). Without CalculiX the program says so and solves nothing.

<!-- results -->
CalculiX 2.21, gmsh 4.12.1 on linux, 2026-12-28.

| Case | Solver | Reference | Difference | Allowed | |
|---|---|---|---|---|---|
| 3D: head on a shank, bore with chamfer, pin; 18 to 9 mm, Carbon Steel 1018 (annealed), friction 0.10 | to the end; force there 102.9 kN, formula of an open head 93.7 kN | | | | ok |
| 3D: head on a shank, bore with chamfer, pin; 18 to 9 mm, Stainless 304 (annealed), friction 0.20 | to the end; force there 200.9 kN, formula of an open head 189.1 kN | | | | ok |
| 3D: head on a shank, bore with rounded edge, pin; 18 to 9 mm, Carbon Steel 1018 (annealed), friction 0.10 | to the end; force there 102.7 kN, formula of an open head 93.7 kN | | | | ok |
| 3D: height after springback, 10.5 mm in the dies, without friction | 10.542 mm (expected 10.525) | | | | ok |
| 3D: hexagonal bar 9 x 15 between plates, 30 % | 48.9 kN | 49.8 kN (formula for a round bar of the same area) | -1.8 % | 5 % | ok |
| 3D: round bar 10 x 15 between plates, 30 % | 54.8 kN | 55.9 kN (formula of Forming Studio) | -1.9 % | 5 % | ok |
| Heat from the strain, 50 % without friction | 327.1 J | 331.1 J (90 % of force x way) | -1.2 % | 3 % | ok |
| New mesh on the way (1x), 1018, 75 %, friction 0.30 | 377.9 kN | 379.8 kN (same stage with one mesh) | -0.5 % | 5 % | ok |
| New mesh on the way (1x), 304 stainless, 70 %, friction 0.40 | 516.2 kN | 529.9 kN (same stage with one mesh) | -2.6 % | 5 % | ok |
| Ring 18 x 9 x 6 mm, 35 %: bore at half height for friction 0.02 / 0.10 / 0.25 | 10.85 / 9.65 / 8.83 mm (was 9.00) | | | | ok |
| Self-test, 15 % without friction | 36.1 kN | 36.4 kN (exact force) | -0.7 % | 3 % | ok |
| Shrink fit, hoop stress in the bore | -802.1 MPa | -797.0 MPa (Lamé formula) | 0.6 % | 3 % | ok |
| Shrink fit, hoop stress in the ring | 549.9 MPa | 537.3 MPa (Lamé formula) | 2.3 % | 3 % | ok |
| Springback without friction | 0.0251 mm | 0.0245 mm (stress / E x height) | 2.2 % | 5 % | ok |
|   temperature in that part, from 20 °C | 93 °C | | | | ok |
| Upsetting 1018, 30 %, friction 0.10 | 55.6 kN | 55.9 kN (formula of Forming Studio) | -0.5 % | 5 % | ok |
| Upsetting 1018, 40 %, friction 0.50 | 88.7 kN | 86.9 kN (formula of Forming Studio) | 2.1 % | 5 % | ok |
| Upsetting 1018, 60 %, friction 0.12 | 131.9 kN | 132.7 kN (formula of Forming Studio) | -0.6 % | 5 % | ok |
| Upsetting 1018, 75 %, friction 0.30 | 379.8 kN | 375.6 kN (formula of Forming Studio) | 1.1 % | 5 % | ok |
| Upsetting 1018, second blow 58 % after a strain of 0.478 | 212.1 kN | 213.1 kN (formula of Forming Studio) | -0.5 % | 5 % | ok |
| Upsetting 10B21, 30 %, friction 0.10 | 57.4 kN | 57.6 kN (formula of Forming Studio) | -0.4 % | 5 % | ok |
| Upsetting A286, 30 %, friction 0.10 | 110.7 kN | 111.9 kN (formula of Forming Studio) | -1.1 % | 5 % | ok |
| Upsetting AISI4135, 30 %, friction 0.10 | 98.7 kN | 99.3 kN (formula of Forming Studio) | -0.6 % | 5 % | ok |
| Upsetting AISI4140, 30 %, friction 0.10 | 79.0 kN | 79.4 kN (formula of Forming Studio) | -0.5 % | 5 % | ok |
| Upsetting AISI4340, 30 %, friction 0.10 | 88.6 kN | 89.0 kN (formula of Forming Studio) | -0.5 % | 5 % | ok |
| Upsetting AISI8620, 30 %, friction 0.10 | 64.5 kN | 64.8 kN (formula of Forming Studio) | -0.5 % | 5 % | ok |
| Upsetting Al1100, 30 %, friction 0.10 | 17.0 kN | 17.1 kN (formula of Forming Studio) | -0.3 % | 5 % | ok |
| Upsetting Al2024T4, 30 %, friction 0.10 | 67.6 kN | 68.2 kN (formula of Forming Studio) | -0.9 % | 5 % | ok |
| Upsetting Al6061, 30 %, friction 0.10 | 19.4 kN | 19.4 kN (formula of Forming Studio) | -0.4 % | 5 % | ok |
| Upsetting Al6061T6, 30 %, friction 0.10 | 45.2 kN | 45.4 kN (formula of Forming Studio) | -0.4 % | 5 % | ok |
| Upsetting Al7075, 30 %, friction 0.10 | 38.9 kN | 39.1 kN (formula of Forming Studio) | -0.6 % | 5 % | ok |
| Upsetting BrassC260, 30 %, friction 0.10 | 62.5 kN | 63.3 kN (formula of Forming Studio) | -1.2 % | 5 % | ok |
| Upsetting BronzeC510, 30 %, friction 0.10 | 51.7 kN | 52.2 kN (formula of Forming Studio) | -1.0 % | 5 % | ok |
| Upsetting C1006, 30 %, friction 0.10 | 47.1 kN | 47.3 kN (formula of Forming Studio) | -0.4 % | 5 % | ok |
| Upsetting C1010, 30 %, friction 0.10 | 44.4 kN | 44.6 kN (formula of Forming Studio) | -0.4 % | 5 % | ok |
| Upsetting C1018, 30 %, friction 0.10 | 55.6 kN | 55.9 kN (formula of Forming Studio) | -0.4 % | 5 % | ok |
| Upsetting C1022, 30 %, friction 0.10 | 52.6 kN | 52.8 kN (formula of Forming Studio) | -0.4 % | 5 % | ok |
| Upsetting C1035, 30 %, friction 0.10 | 61.1 kN | 61.3 kN (formula of Forming Studio) | -0.4 % | 5 % | ok |
| Upsetting C1045, 30 %, friction 0.10 | 72.5 kN | 72.8 kN (formula of Forming Studio) | -0.5 % | 5 % | ok |
| Upsetting C1045HR, 30 %, friction 0.10 | 96.9 kN | 97.4 kN (formula of Forming Studio) | -0.5 % | 5 % | ok |
| Upsetting CopperC110, 30 %, friction 0.10 | 34.1 kN | 34.2 kN (formula of Forming Studio) | -0.5 % | 5 % | ok |
| Upsetting CPTi, 30 %, friction 0.10 | 62.5 kN | 62.9 kN (formula of Forming Studio) | -0.6 % | 5 % | ok |
| Upsetting SCM435, 30 %, friction 0.10 | 76.3 kN | 76.7 kN (formula of Forming Studio) | -0.5 % | 5 % | ok |
| Upsetting SS304, 30 %, friction 0.10 | 92.5 kN | 93.5 kN (formula of Forming Studio) | -1.1 % | 5 % | ok |
| Upsetting SS316L, 30 %, friction 0.10 | 88.4 kN | 89.2 kN (formula of Forming Studio) | -1.0 % | 5 % | ok |
| Upsetting SS430, 30 %, friction 0.10 | 69.5 kN | 69.9 kN (formula of Forming Studio) | -0.5 % | 5 % | ok |
| Upsetting Ti6Al4V, 30 %, friction 0.10 | 127.7 kN | 128.4 kN (formula of Forming Studio) | -0.6 % | 5 % | ok |
<!-- /results -->

## What this proves, and what it does not

- The solver and the formulas use the same flow curve. That they agree shows that the **calculation** is right, not that the **material** is. The material decides more than anything else: use the certificate of your bar.
- Heading and upsetting are for open, flat dies. Filling a closed cavity needs more load.
- Not checked: forward extrusion with a solver (only against a textbook example), warm and hot forming, real presses, and the solver on Windows and macOS.
- **3D FEA was checked with open tools and with closed heading dies**: a round and a hexagonal bar between plates, springback, and a head on a shank in a die with bore and pin: chamfered edge with 1018 and with 304 stainless, and rounded edge with 1018. Up to v1.2.180 such a die stopped at 37 to 88 % of the stroke, because the solver gave up when a few nodes at the die edge kept jumping between two faces. Now the worst single node may be off by up to 20 % of the mean nodal force after the ninth try. The force on the punch did not change by more than 0.4 % when this limit was 5 or 20 %, and the volume stayed within 0.2 %. A punch with a recess that shapes the top of the head was solved to the end once as well (1018, 10 mm stroke, 133 kN); there is no formula to hold it against.
- **Another die can still stop early.** The page then says how far it came, and the result is not the finished part. A closed die takes about 5 to 20 minutes with the coarse mesh; medium and fine meshes of closed dies were not solved to the end by us. `--long` runs the closed dies.
- The force of the closed dies is 6 to 10 % above the formula, which knows only an open head. The formula is not made for closed dies: where both differ, plan with the higher load.
- The tools of the 3D model are rigid. The stresses in them are not worked out.
- **New mesh on the way (2D)**: strain is carried over, stress is not. The new mesh therefore starts from an earlier step and its first part is thrown away. Forced on two stages that also run with one mesh, the peak load changed by less than 3 %. With a friction of 0.4 or more and over 70 % reduction the solver gives up to about 20 % more load than the formula, with or without a new mesh, and the elements at the rim stay skew: do not trust the last part of such a stroke.
- The solver's pressure inside the metal can jump from element to element. Force, shape, strain and von Mises stress are used; the pressure is not shown.
- CalculiX has no heat from plastic work. The temperature in the program is worked out from the strain for the case that no heat is lost, so it is an upper limit for a slow press.
- Damage, die wear, press deflection and die life use assumed constants. They are a rough guide and were not compared with tests.

## Head in shaped tools (one twelfth, `fea-head.js`)

Solved with CalculiX 2.21 (cylinder) and 2.24 (hexagon), contact face to face, material 10B21 (typical values), friction 0.1.

| Case | Result | Compared with |
|---|---|---|
| Cylinder Ø10 × 15, 30 % between flat dies | 55.9 kN | 57.4 kN from the round 2D model: -3 % |
| Hexagon 16 with flange, wire Ø14: cone preform, coarse and medium mesh | 69 and 70 kN | each other: 1 % |
| the same, finish blow at 95 % of the stroke | 273 kN coarse, 268 kN medium | each other: 2 % |
| the same, end of the stroke | 481 kN coarse, 448 kN medium | each other: 7 % |
| the same, coarse, with a contact 2.5 times as stiff | 315 kN at 95 %, 563 kN at the end | 15 % and 17 % more |
| the same, coarse, with a contact 17 times as stiff | 367 kN at 95 %, 603 kN at the end | 34 % and 25 % more |
| the same, flange on the flats and at the edge | Ø22.7 and 21.7 coarse, Ø23.4 and 21.6 medium | each other: 0.7 mm |

- These rows are of v1.2.188. The load depends on the stiffness of the contact, which is a setting of the calculation and not a measured value: take it as a range, not as a number.
- **Up to v1.2.186 every new mesh gave each plane through the axis the same amount of metal.** In a hexagon there is more towards an edge, so metal was taken from the edges and given to the flats: up to 16 % of an edge plane in one test shape. Edges and flange came out too empty at the edge and too wide over the flats. For a hexagon 10 with flange the flange is now Ø14.8 over the flats and 13.0 at the edge, before 15.8 and 12.8; the load at 95 % of the stroke 87 kN, before 92.
- The metal keeps its volume within 0.3 % in the new meshes. The solver itself loses up to 0.8 % in the last step, where the metal is pressed a little into the walls or against them. Gaps in the last corners of that size cannot be told from a full cavity.
- Up to v1.2.187 new meshes could hold turned over elements at the inner corner between head and flange. Since v1.2.188 the smallest angle in the new meshes of 108 tried head shapes is 17 degrees. After the last step of the solver itself it was 19 to 29 degrees in the heads above, but only 6 with a flat flange, so the end load stays a rough value.
- An older round model of our own gave 103 kN for a comparable round head. Its load broke down in the very small last steps, so it is not used as proof.
- No case was compared with a press trial.

## Cadora's own solver for the head (`flow-solver.js`, since v1.2.189)

Rigid-plastic flow in bricks with eight nodes and one mean volume change each. The displacements of a step make plastic work, volume penalty, contact penalty and friction together smallest. A step counts only when the forces on punch and die agree within 5 %.

| Case | Own solver | Compared with |
|---|---|---|
| Upsetting Ø10 x 10 to 9, no friction | 31.2 kN | 31.2 kN, formula for the middle of the step (33.0 kN at its end) |
| The same, friction 0.1 | load x 1.032 | x 1.039, slab formula |
| Flanged M10 hexagon (invented), finish blow at 30 / 50 / 70 / 90 / 95 / 100 % of the stroke, medium elements | 69 / 90 / 132 / 230 / 278 / 393 kN | CalculiX: 67 / 85 / 110 / 143 / 211 / 398 kN |
| The same, coarse elements | 69 / 90 / 132 / 223 / 276 / 378 kN | CalculiX: 67 / 85 / 111 / 151 / 225 / 468 kN |
| Cone preform of the same part, at half the stroke / at the end | 43 / 111 kN (101 medium) | CalculiX: 37 / 59 kN |
| Extrusion of a wire held in the die, C1018, friction 0.1, highest load: Ø8.5 x 47.6 to 6 / Ø10 x 35.6 to 7 / Ø11 x 28.4 to 8.12 / Ø10 x 41.6 to 8 | 174 (206 medium) / 138 / 99 / 91 (86 medium) kN | formula (slab method): 204 / 138 / 96 / 83 kN. No comparison with another solver |
| Extrusion of a free wire, 10B21, friction 0.1, Ø10 x 25 to 8.96 | 16 to 21 kN | the same formula without a held length: 16 kN |

- The curves differ most between 70 and 95 % of the stroke. CalculiX dips after every new mesh there, which is not real; which of the two is nearer to a press is not known.
- At the end of the cone preform the room in the punch (2265 mm3) is as large as the metal: the tool is closed and full, the load has no upper limit, and the figures depend on hundredths of a millimetre and on the stiffness of the contact (88 kN with 60000, 135 kN with 200000 N/mm3, twelve steps).
- Up to 90 % of the cone's stroke, 12 or 24 steps and coarse or medium elements changed the load by less than 4 %.
- The load of a step belongs to the shape in its middle; it is written at its end.
- Not in it: elasticity, heat, speed, bending of the tools while the metal flows. Finish blows in a completely closed pocket stopped at 88 to 93 % of the stroke in two trials, and after a hexagon preform with collar, in a pocket with 1 to 2 % free room, at 68 to 94 % in three trials. CalculiX reached the end in those three.

## Stress in the tools, spring back and folds

Cadora's own elastic solver (`elastic-solver.js`, `forge-after.js`). The exact cases are run by `webcad/tests/elastic-solver.test.js` and `forge-after.test.js`.

| Case | Own solver | Compared with |
|---|---|---|
| Thick tube, 1000 MPa inside: hoop stress at the bore / in the middle | 1272 / 499.6 MPa | 1250 / 500.0 MPa, exact |
| The same: the bore opens by | 0.0364 mm | 0.0364 mm, exact |
| Shrunk ring: pressure in the joint with 12 / 24 / 48 elements | 13.1 / 6.6 / 3.3 % too low | exact; the error halves with half the size |
| Shrunk ring: hoop stress in the ring | 349 MPa | 346 MPa, exact |
| Bar pressed evenly without friction, spring back of the height | 0.0204 mm | 0.0201 mm, stress / E x height |
| Punch with hexagon and flange (invented part), highest tension / von Mises | 1779 / 2094 MPa | CalculiX, same mesh and element: 1779 / 2094; its better bending element: 1691 / 2373 MPa |
| Spring back of the head of that part, largest movement 0.044 mm | | CalculiX, same element: differs by at most 0.0005 mm; better bending element: 0.0023 mm |
| Billet with a groove 2 wide, 2 deep, upset by half | fold | closes |
| Billet with a groove 5 wide, 0.6 deep; plain billet | no fold | opens out |

- **The highest tension depends on the mesh and on the corner radius.** With three meshes the same punch gave 1626, 1779 and 1847 MPa. Read it to about 15 %, without the uncertainty of the load.
- CalculiX was given the same forces. The comparison proves the elastic solver, not the pressure of the metal on the tool.
- The forces on the tool come from the skin of the metal and are scaled to the load of the blow. That scale was 0.90 to 0.99 in the parts tried; outside 0.5 to 2 no stress is given.
- **The thickness round a socket** is pure geometry. `webcad/tests/recess-wall.test.js` compares it with distances worked out by hand for a cylinder head and a 45° cone. The limit of 0.12 of the shank diameter is a rule of thumb and was not compared with broken heads.
- **Shrink rings:** the stress of one ring is calculated and held against an assumed 1200 MPa. Two rings are not calculated by the app. For high loads the app will show RISK for a single ring, whatever its outer diameter.
- **Nothing here was compared with a broken tool, a measured spring back or a cut part with a fold.**

## Self-test with friction

The billet of the self-test with friction 0.1 gives 37.18 kN with CalculiX 2.21 and 2.24, each with its own solver, with SPOOLES and with the iterative solver (Linux builds). The Windows build 2.24 of conda-forge, run under Wine, gives the same as the Linux build for a stage of Ø9.7 × 21.1 mm (377.9 kN).

**Numbers without a blank between them.** Older Windows builds of CalculiX write exponents with three digits, and then two positive numbers stand side by side in the picture file: `1.00000E-0012.50000E+000`. Up to v1.2.186 Cadora read the first digit of the second number as part of the exponent. Displacements became senseless, the new mesh was built on them, and the stage ended at 1 or 2 % of the stroke, although the solver had worked. A report from the computer in question shows twelve jobs solved to the end with the same loads as here. With a stand-in that writes its numbers this way, the old reader gave the same faulty numbers as on that computer, and the corrected one gives 66.2 kN (Ø10 × 36, 1018, 38 %) and 377.9 kN (Ø9.7 × 21.1, 316L), both to the end. The explanation given with v1.2.186, a solver that does not recover from a repeated step, was wrong.

**Steps.** The 2D job takes equal steps of 2 % of the stroke. In seven stages (three alloys, friction 0.05 to 0.2, all three meshes, 15 to 68 % reduction) no step had to be repeated, and the largest load changed by at most 0.2 % against finer steps.

## Material curves (K and n)

"Published" means that K and n agree with a source that can be looked up. All others are typical values that nobody has confirmed; the program says so next to them and in the report.

| Material | K, n | Source |
|---|---|---|
| 1006 | 530, 0.26 | low-carbon annealed steel, [strain hardening table](https://en.wikipedia.org/wiki/Strain_hardening_exponent) |
| 304 | 1275, 0.45 | same table |
| 1100-O | 180, 0.20 | same table |
| 6061-O | 205, 0.20 | same table |
| 7075-O | 400, 0.17 | same table |
| Brass C260 | 900, 0.49 | same table |
| Copper C110 | 400, 0.30 | fitted to the annealed copper curve; tensile strength from [annealed OFHC copper](https://fde.uwaterloo.ca/Fde/Materials/Other/nachtigall-CopperAnnealed.html) |
| Ti-6Al-4V | 1160, 0.05 | fitted to the curve in [arXiv 2209.04197](https://arxiv.org/pdf/2209.04197) |
| 1045 hot rolled | 965, 0.14 | textbook table, [Kalpakjian and Schmid, table 2.3](https://sedyono.wordpress.com/wp-content/uploads/2016/06/ch02-mech-behavior.pdf) |
| 4135 annealed | 1015, 0.17 | same textbook table |
| 2024-T4 | 690, 0.16 | same textbook table |
| 6061-T6 | 410, 0.05 | same textbook table |
| Phosphor bronze C510, annealed | 720, 0.46 | same textbook table |

Every published pair is also held against the tensile strength of a data sheet: a curve K, n has the tensile strength K (n/e)ⁿ. Differences up to 20 % are accepted, because K and n come from other bars than the data sheet. For the five published handbook curves it is +13 % (1045), +15 % (4135, against 4137), -7 % (2024-T4), +8 % (6061-T6) and -6 % (C510). **Left out from `published` for that reason:** 5052-O (the table's 210 and 0.13 give 141 MPa, data sheets say 190 MPa). Typical unconfirmed cold-heading alloys **10B33, AISI 4037, SS 302HQ, SS 316Cu, Monel 400, A-286, 2024-O, and 5056-O** are included in the library with representative Johnson–Cook, `Tm`, `Ccrit`, and `hv` defaults and are marked clearly in reports as typical unconfirmed curves; for production sign-off enter mill certificate values under *Own material*.

### Solver upgrades and shop calibration (v1.2.194 – v1.2.199)

- **Any shape pressed in 3D (`solid-press.js`, since v1.2.199):** the whole workpiece without symmetry, 8-node bricks, rigid-plastic flow with one mean volume change per brick, contact with the triangles of the drawn tools (also at edges and corners of a tool that lie between the nodes), Coulomb friction limited by the shear strength, heat from the pressing, and an elastic calculation after the tools are taken away. Held against theory in `solid-press.test.js` and `solid-press-shapes.test.js` (invented sizes, quick calculation with 384 bricks). A billet that just fits into the bore is let down to the bottom of it:

  | Case | Cadora | Expected |
  | --- | --- | --- |
  | Ø10 × 10 to 9 mm without friction, load | 30.3 kN | 30.8 kN, flow stress × area |
  | the same, spring back of the height | 0.0157 mm | 0.0155 mm, stress / E × height |
  | the same, stress that stays | 0.07 MPa | 0 |
  | Ø12 × 12 to 8 mm, friction 0.08, load | 86.4 kN | 86.1 kN, slab formula |
  | Ø10 × 12 into a cone cavity, at 2.42 mm | 38.7 kN | 38.8 kN, Cadora's calculation for round heads |
  | block under a wedge punch, turned by 30° | 51.8 kN | 52.0 kN, not turned |
  | drawn plates instead of ideal plates | 49.04 kN | 49.04 kN |

  With 1188 bricks the load of Ø10 × 12 to 8 mm stays 59.8 kN. In all cases less than 0.05 % of the metal is lost. **Limits:** stiff tools; the bricks are not made new on the way, so it stops, and says so, at very large changes of shape, thin flash and tool details finer than a brick; the workpiece must be full, with flat ends; beside a sharp tool edge the largest stress and strain depend on the size of the bricks. No comparison with a press yet.
- **Tet 3D (`tet-press.js`, `tet-fill.js`, `sparse-ldl.js`, since v1.2.200):** any closed solid, also with holes and undercuts. Four-node tetrahedra with an inner bubble and a pressure at every node (the "MINI" element of Arnold, Brezzi and Fortin, 1984), so that the metal keeps its volume without false stiffness. The division is Cadora's own, after the published method of Labelle and Shewchuk (2007); so is the solver of the equations. The body is divided anew on the way, strain, temperature and damage are carried over. Tests: `tet-press.test.js`, `tet-press-shapes.test.js`, `tet-press-ui.test.js` (invented sizes, quick calculation):

  | Case | Tet 3D | Expected |
  | --- | --- | --- |
  | Ø10 × 10 to 9 mm without friction, load | 30.3 kN | 30.8 kN, flow stress × area |
  | the same, spring back of the height | 0.0160 mm | 0.0155 mm, stress / E × height |
  | ring Ø14 / Ø6 × 8 to 6.4 mm without friction, load | 66.0 kN | 66.9 kN, flow stress × area |
  | the same, bore and outer radius | 3.32 and 7.82 mm | 3.35 and 7.83 mm |
  | Ø12 × 12 to 8 mm, friction 0.08, load | 86.5 kN | 88.0 kN, slab formula |
  | cone cavity | 39.3 kN | 39.5 kN, bricks |
  | bar with a groove in the side | 56.1 kN | 55.6 kN, bricks |
  | Ø7 punch, 0.3 mm deep, billet in a snug bore | 57.2 kN | 54.0 kN, bricks fine |
  | hexagon head with flange, 13 across flats, Tet 3D quick | 248 kN, flange 19.3 × 19.4 mm | 267 kN, 18.8 mm, bricks fine |
  | the same, Tet 3D fine | 254 kN, flange 19.4 × 18.6 mm | 267 kN, 18.8 mm, bricks fine |

  The last two were run once each and are not in the tests (3 and 11 minutes). The metal lost there is 0.01 %. **Limits:** where the punch goes deep (a cup was pressed as a trial: 17 times divided anew) the load jumps up and down, by up to a quarter from step to step: read the middle of the curve, not the last point. At the last filling of a die the load differs from the bricks by about 5 to 7 %, and which one is nearer to a press is not known. A round flange can come out some tenths of a millimetre out of round. Flash thinner than the pieces and very fine details stop it. Stiff tools, no heat into the tools. No comparison with a press yet.
- **Stress in drawn tools (`tool-stress.js`, since v1.2.201):** the drawn punch and die as elastic carbide (E 540 000 MPa, Poisson 0.22), tetrahedra with ten nodes, loaded with the pressure and the rubbing of the step with the highest load, scaled so that their sum is that load (by more than 1.7 or less than 0.6 it gives no answer). The ring is thick round pipe (Lamé) that holds the outside like a spring, without rubbing between the two. The most loaded places and up to ten small inner radii are cut out and calculated again with pieces 3.3 times smaller, the worst one with pieces 10 times smaller. Tests: `tool-stress.test.js`, `solid-press-ui.test.js` (invented sizes): Corrected in v1.2.202: the movement for the cut-out pieces is taken from the bent (10-node) pieces; with straight shares a false tension could appear beside round walls.

  | Case | Calculated | Expected |
  | --- | --- | --- |
  | pipe Ø10 / Ø24, 100 MPa inside, hoop tension at the bore | 139.9 MPa | 142.0 MPa, Lamé |
  | the same in a shrink ring Ø48, no load | -867.6 MPa | -870.2 MPa, Lamé |
  | the same in the ring, with load | -743.7 MPa | -744.5 MPa, Lamé |
  | small round hollow in a block in tension, highest tension | 199.5 MPa | 204.5 MPa, theory |
  | hexagon punch, radius 0.7 mm, no ring | 2521 MPa | 2511 MPa, calculation of Auto Stages |
  | hexagon punch, radius 0.6 mm, in a ring | 1510 MPa | 1310 to 1770 MPa, the same with coarse and finer division |

  The last one was run by hand and is not in the tests; the ring of Auto Stages is glued to the insert, here it slides. With twice as many pieces the highest tension of a trial punch moved by 8 %. Take the figure as good to about a fifth, and remember that a tenth more stress is about ten times less life. **Limits:** the pressure comes from the pressing, so it is as rough as that; one way only, the bent tool does not change the metal; a tool of steel is not covered; at a sharp drawn inner corner there is no right value.
- **A tool on a spring (since v1.2.204):**
  - *Tet 3D:* the place of the sliding tool is one more unknown of every step, solved together with the metal, between its stops. `tet-slide.test.js`: a cone punch with a strong spring needs the load of the same tool in one piece plus the spring (17.72 kN against 14.71 + 2.74); with a weak spring the sleeve opens and the metal pushes as hard as the spring (0.18 and 0.18 kN); a floating die comes down until both are equal (0.82 and 0.82 kN). When a sleeve opens suddenly at the end of the stroke, its opening is only a rough figure.
  - *Auto stages:* the sleeve is calculated as held on the die. The force that its spring needs is the pressure of the metal on the cone, without the rubbing that would help, plus 20 %. Whether it opens with another spring is not calculated there.
  - Not measured on a press. Stress in the sliding tool: in Auto stages yes, in Tet 3D no.
- **Shape of the extrusion die (since v1.2.204):** with a large reduction the calculated load changed by 4 % between 8 and 12 elements over the radius of the wire, but the highest tension in the carbide by up to about 30 %, because it stands in a small place. So small changes of radius or land cannot be ranked by that tension; only large differences mean something.
- **Open and trap extrusion (since v1.2.204):** the limit of 25 % is a rule, not a calculation: the solver does not show a free wire that thickens in front of the die. A second trapped extrusion is calculated as if the whole thin wire had a wall; in the die a part of it has none. Pressure and bending of the extrusion punch come from formulas with the calculated load (`trap-extrusion.test.js`).
- **Check of the limits (since v1.2.205):** five pressed cases, the plan and four corners (hard wire with high friction and soft wire with low friction, each with most and least metal). Corners show the worst case when the answer changes steadily within the range; they are no statistics, and the two other pairs (hard with low friction, soft with high friction) are not pressed. The limits are those of the tool stress pages. Width over corners: 1.106 times the width across flats; flange: at least 0.88 of its largest diameter; round heads: the tolerance given, or the general one of ISO 2768-m. Not compared with a press.
- **Search for a plan (`plan-search.js`, since v1.2.206):** rules of toolmaking choose the next change, the same pressing and the same limits as in the check decide whether it holds. So a plan that was found is exactly as good as that check, no better. It is not the best or the cheapest plan, only one that holds, and "none found" does not prove that there is none. `plan-search.test.js` presses a round head of its own with real calculations until all five cases hold.
  - *Split insert:* ring insert and steel ring are calculated with the hole going through; the pin that closes the cavity is checked by its mean pressure only. Fins in the joint and the fit of the pin are not calculated.
  - *Pocket for round heads:* a small gap of at most 0.12 mm is left between punch and die. With more metal than the pocket takes, a thin flash runs into it; its width is a rough figure.
  - *Free wire in front of an open extrusion die:* column formula with 1.5 times the load, elastic modulus well below the flow stress, tangent modulus near it, never more than 10 diameters.
- **Tool life (`tool-life.js`, since v1.2.199), PARTTOFORGE and Auto Stages:** for the carbide of punch and die.
  - *Crack:* at every place of the insert the highest tension under the load of the blow and the stress in the same direction with the shrink fit only, from the elastic calculation of the tool. Both become one number, √(highest tension × half the range), and go into a straight line in logarithms through the bending strength at one blow and the strength at 10 million blows. Bending strength 2600 MPa and 1300 MPa at 10 million are typical of carbide with 15 % cobalt. Sources, read as abstracts and search extracts only, not as full papers: [carbides for cold forming tools, 10 to 22 % cobalt](https://dx.doi.org/10.2497/jjspm.54.260) (fatigue limit 45 to 55 % of the bending strength), [thesis with a table of endurance limits](https://digikogu.taltech.ee/en/Download/74b5b843-536d-4c5b-9fc0-9ac5a8c8f4c6/FatiguePerformanceandMechanicalReliabilityof.pdf) (about 1300 MPa for 15 % cobalt, stress ratio not stated there). The straight line itself is an assumption.
  - *Wear:* pressure × sliding way, added up over all steps of the blow at every place of the tool, divided by the hardness (1200 HV), times a factor of one in a million. A [study of hexagon flange nut tools](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC5455396/) uses the same factor and says that the true one cannot be predicted for cold forging. Limit 0.05 mm, no coating.
  - **Without a record of your own tools the answer is a band that is a hundred to many thousand times wide.** The line of carbide is so flat that a tenth more stress means about ten times less life. With one tool of yours (parts until the crack, or wear after so many parts) the band becomes about ten times (crack) or four times (wear) wide; these two widths are assumed. The record holds for the same carbide, surface and lubricant.
  - `tool-life.test.js` checks the arithmetic by hand cases. **No tool was followed in a press.** The life figures of v1.2.194 to v1.2.198 ("life of the carbide about … blows") came from a formula with constants of unknown origin: do not use them.
- **59 aerospace and automotive alloys more (v1.2.199):** nickel, cobalt and titanium alloys, precipitation hardening and other stainless steels, cold heading steels of EN 10263, gear steels, sheet steels, aluminium. Yield, tensile strength and n are typical values of the soft state and **not confirmed by a source each**; K follows from the tensile strength, K = Rm (e/n)ⁿ, so that every curve has the tensile strength of its row. Damage limits are guesses of the kind of alloy. The app marks all of them "not confirmed". Every one was pressed by 4 % in the solver: load equal to flow stress × area within 0.1 %. That shows that the calculation takes the row rightly, not that the row is your bar. Soft austenitic alloys with a high n start lower than their real yield strength on such a curve. Rate and heat constants are those of a similar alloy: hot forging of nickel and titanium is not covered.
- **Taken out in v1.2.199:** the "Tet 3D + Residual" calculation of v1.2.198 (`tet3d-solver.js`, `tet_forming_solver.rs`). It was not an element calculation of the pressing: the movement was spread by a fixed formula, and stress, spring back and load were made from fixed factors. **Do not use its figures.**

All pure-JS solver checks are tested continuously in `webcad/tests/phase1-phase2.test.js`, `webcad/tests/phase3-calibration.test.js`, and `webcad/tests/phase4-forming.test.js` (no physical press trials have been run yet; real trials can be logged via `ShopCal`). The 24 cases of `bench-pack.js` hold typed numbers for load, not results of Cadora and not figures looked up in the named books: pressing two of them with Cadora's own solver gave 58 kN where the list says 186.5 kN, and 147 kN where it says 196.2 kN. They prove nothing and are no longer offered in the app:

- **Free 3D Asymmetric, Rolling, 2-Way Tool Fatigue, Metallurgy & Fracture Shear (`free3d-solver.js`, `rolling-solver.js`, `coupled-tool-fea.js`, `metallurgy.js`, `fracture-shear.js`, `forming_solver.rs`):** Estimates by formula, not element calculations: a grid of a non-symmetric block that is spread evenly, with the load from the slab formula, adaptive IDW smoothing and volume-conserving flash land, helical thread/ring/orbital rolling, 2-way coupled punch+die+bolster+frame compliance with Coffin–Manson S-N cycles, DRX/SRX + TTT/CCT quench HRC/warpage, moving-knife billet cutoff shear, and `std::thread::scope` native parallel 3D solver (`forming_solve_native`).

- **Augmented-Lagrangian Contact & Coupled Die Compliance (`flow-solver.js`):** Rockafellar outer multiplier update (`c.lam[k]`) keeps closed-pocket upsetting within `< 3%` force variation across a 10× contact stiffness span (`5e4` to `5e5 MPa/mm`), while radial shrink-fit compliance (`dieCompliance`) models elastic die growth (`maxDieDeflectMm`) during cavity filling.
- **Coupled Thermal, Strain-Rate & Inter-Station Dwell (`fea-materials.js`, `flow-solver.js`):** Johnson–Cook rate sensitivity (`edot`) and homologous thermal softening (`tempC` to `Tm`), adiabatic plastic heat rise (`β = 0.9`), tool-interface Newton cooling, and `coolDwell()` convective/radiative cooling + optional induction reheat across transfer stations. Verified quasistatic room-temperature parity (`factor === 1.0`) against existing CalculiX/Hollomon benchmarks.
- **Ductile Damage, Element-Kill & Grain-Flow Fibers (`flow-solver.js`, `fea-head.js`):** Mean stress from the volume penalty of each element (in v1.2.194 and v1.2.195 a transposed matrix made it wrong; even upsetting now gives minus a third of the flow stress within 6 % of the flow stress) gives normalized Cockcroft–Latham (`D / Ccrit`) with element-kill fracture softening (`killedCount`), Oyane triaxiality damage, and Lagrangian velocity-tracked grain-flow fiber polylines + Vickers hardness (`HV`).
- **Heading Die, Recess Pin FEA, Hollow Mandrels, 12-Point, Open Flash & 50 Billet Alloys (`forge-tools.js`, `forge-after.js`, `part-reader.js`, `shop-cal.js`):** Direct 30°-sector solving for 12-point (`bihex`) heads, open-flash land/gutter profiles, through-bore mandrel sleeves/nuts/washers, recess pin penetration & buckling/compressive stress, heading die shrink-fit bore stress, the usual free-length rule against bending aside, 50 billet alloys, and empirical shop-trial calibration (`kFactor`, `recommendedMu`).

**Checked in v1.2.197** (`forge-parts.test.js`, `forge-physics.test.js`, `forge-flash.test.js`, `forge-flange.test.js`, invented sizes): a 12-point head with a flange (no node starts inside the punch, no tension above the strength of the metal), hexagon and 12-point heads without a flange, nut, sleeve, washer, two pins, hexagon and round recess and an open-flash head arrive at the end of the stroke and lose less than 0.5 % of their metal; the flash volume agrees with metal less cavity within 8 %; cooling in air agrees with the exact balance within 4 °C; a strength factor of 1.2 raises the load by 1.2. These are checks of the calculation against itself and against theory. **No load, shape or crack has been compared with a real press yet.**

The 16 alloys added in v1.2.195 (C1008, C1015, C1038, 10B38, 15B25, 16MnCr5, 20MnCr5, 42CrMo4, AISI 5140, AISI 52100, SS 321, SS 410, SS 420, Inconel 718, 5052-O, CuZn37) have typical values without a source: use the certificate of your mill.

### Own material

- **Test curve** (best): straight line through log stress over log plastic strain from 2 % on. The page says how far the curve is off at most and up to which strain it was measured. Beyond that it is only continued, and cold heading goes far beyond a tensile test. A compression test reaches larger strains.
- **Certificate with tensile strength and uniform elongation Ag**: n = ln(1 + Ag), and K follows from the tensile strength. Ag is the elongation at the largest force, not the elongation after fracture that most certificates give.
- **Yield and tensile strength only**: tried on the eight published materials, the stress at a strain of 1 came out between 30 % too low (brass, 304) and 9 % too high. The page and the report warn about it.
