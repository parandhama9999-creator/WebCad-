# Forming Studio: what was checked with a real solver

The numbers below were solved by CalculiX. They are written by `node tools/run-fea-benchmarks.js --write`, never by hand.
Run `node tools/run-fea-benchmarks.js` on your own computer after installing CalculiX: the same table must come out. Without CalculiX the program says so and solves nothing.

<!-- results -->
CalculiX 2.21, gmsh 4.12.1 on linux, 2026-12-28.

| Case | Solver | Reference | Difference | Allowed | |
|---|---|---|---|---|---|
| 3D: height after springback, 10.5 mm in the dies, without friction | 10.542 mm (expected 10.525) | | | | ok |
| 3D: hexagonal bar 9 x 15 between plates, 30 % | 48.9 kN | 49.8 kN (formula for a round bar of the same area) | -1.8 % | 5 % | ok |
| 3D: round bar 10 x 15 between plates, 30 % | 54.8 kN | 55.9 kN (formula of Forming Studio) | -1.9 % | 5 % | ok |
| Heat from the strain, 50 % without friction | 327.1 J | 331.1 J (90 % of force x way) | -1.2 % | 3 % | ok |
| New mesh on the way (1x), 304 stainless, 70 %, friction 0.40 | 516.2 kN | 529.9 kN (same stage with one mesh) | -2.6 % | 5 % | ok |
| New mesh on the way (2x), 1018, 75 %, friction 0.30 | 371.6 kN | 379.8 kN (same stage with one mesh) | -2.1 % | 5 % | ok |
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
| Upsetting AISI4140, 30 %, friction 0.10 | 79.0 kN | 79.4 kN (formula of Forming Studio) | -0.5 % | 5 % | ok |
| Upsetting AISI4340, 30 %, friction 0.10 | 88.6 kN | 89.0 kN (formula of Forming Studio) | -0.5 % | 5 % | ok |
| Upsetting AISI8620, 30 %, friction 0.10 | 64.5 kN | 64.8 kN (formula of Forming Studio) | -0.5 % | 5 % | ok |
| Upsetting Al1100, 30 %, friction 0.10 | 17.0 kN | 17.1 kN (formula of Forming Studio) | -0.3 % | 5 % | ok |
| Upsetting Al6061, 30 %, friction 0.10 | 19.4 kN | 19.4 kN (formula of Forming Studio) | -0.4 % | 5 % | ok |
| Upsetting Al7075, 30 %, friction 0.10 | 38.9 kN | 39.1 kN (formula of Forming Studio) | -0.6 % | 5 % | ok |
| Upsetting BrassC260, 30 %, friction 0.10 | 62.5 kN | 63.3 kN (formula of Forming Studio) | -1.2 % | 5 % | ok |
| Upsetting C1006, 30 %, friction 0.10 | 47.1 kN | 47.3 kN (formula of Forming Studio) | -0.4 % | 5 % | ok |
| Upsetting C1010, 30 %, friction 0.10 | 44.4 kN | 44.6 kN (formula of Forming Studio) | -0.4 % | 5 % | ok |
| Upsetting C1018, 30 %, friction 0.10 | 55.6 kN | 55.9 kN (formula of Forming Studio) | -0.4 % | 5 % | ok |
| Upsetting C1022, 30 %, friction 0.10 | 52.6 kN | 52.8 kN (formula of Forming Studio) | -0.4 % | 5 % | ok |
| Upsetting C1035, 30 %, friction 0.10 | 61.1 kN | 61.3 kN (formula of Forming Studio) | -0.4 % | 5 % | ok |
| Upsetting C1045, 30 %, friction 0.10 | 72.5 kN | 72.8 kN (formula of Forming Studio) | -0.5 % | 5 % | ok |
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
- **3D FEA was checked with open tools**: a round and a hexagonal bar between plates, and springback. **A closed die with sharp edges may stop before the end of the stroke**: a heading die with bore, chamfer and pin came to 37 to 88 % of the stroke, depending on mesh and contact settings. The page then says how far it came; the result is not the finished part. Such a job can take from ten minutes to more than an hour. `--long` runs this case.
- The tools of the 3D model are rigid. The stresses in them are not worked out.
- **New mesh on the way (2D)**: strain is carried over, stress is not. The new mesh therefore starts from an earlier step and its first part is thrown away. Forced on two stages that also run with one mesh, the peak load changed by less than 3 %. With a friction of 0.4 or more and over 70 % reduction the solver gives up to about 20 % more load than the formula, with or without a new mesh, and the elements at the rim stay skew: do not trust the last part of such a stroke.
- The solver's pressure inside the metal can jump from element to element. Force, shape, strain and von Mises stress are used; the pressure is not shown.
- CalculiX has no heat from plastic work. The temperature in the program is worked out from the strain for the case that no heat is lost, so it is an upper limit for a slow press.
- Damage, die wear, press deflection and die life use assumed constants. They are a rough guide and were not compared with tests.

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
