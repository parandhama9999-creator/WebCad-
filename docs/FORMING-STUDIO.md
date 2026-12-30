# Forming Studio

`FORMINGSTUDIO` estimates cold heading, upsetting and forward extrusion. It works at two levels:

1. **Formulas**, always there, in the browser too: load, energy, die pressure, press use, bending, tool life.
2. **A solver**, only in the desktop app and only when you install it yourself: CalculiX for round parts between flat dies (2D), and with Gmsh for the solids of a drawing (3D).

> **How far to trust it.** Nothing here replaces a trial. The biggest unknown is the material: the program uses typical curves, your bar has its own. What was compared with a real solver, how closely it agreed and where it failed is in [FEA-VALIDATION.md](FEA-VALIDATION.md). No result was compared with a real press.

## The seven pages

| Page | What to do there |
|---|---|
| 1 Start | Choose a template close to your part. |
| 2 Billet & Material | Wire diameter, length, and the length held in the die (it is not upset). The list says which materials have a published curve. *Own material* takes your certificate or test curve. |
| 3 Dies, Punch & Mold | Interference of the shrink ring. For 3D: *Import 3D Solids* and give every solid its role. |
| 4 Press & Friction | Up to five stages. Hardness is carried on from stage to stage; tick *Annealed before this stage* if it is taken away. |
| 5 2D Forming View | Load, strain and stress along the stroke, defects and tool life. The coloured part is an illustration. |
| 6 3D Preview & FEA | Solve a stage and look at the result. |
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
| OPEN | **Not looked at.** Mostly: run the 2D solver for this stage. |

- **Edge filled**: how far the metal stays away from the edge of a straight cylinder between flat dies. It does not say whether a closed cavity fills.
- **Folds**: free length against diameter, and sharp bends in the solved surface. Bending to one side and folds smaller than an element are not seen.
- **Die wear**: pressure times sliding way with an assumed wear factor. Ten times more or less is possible. Use it to compare two designs, not to plan tool changes.
- **Carbide insert, shrink ring**: exact formulas for thick rings, with the punch pressure in the bore as upper limit. The number of strokes uses an assumed fatigue curve.
- **Cracks inside the part are not checked.**

## Installing the solvers

Cadora does not contain CalculiX or Gmsh. They are separate programs with their own licences (GPL). Cadora starts them as programs of their own in a temporary folder. Get them only from their makers or from the package source of your system, and note the version you installed.

**Linux (Debian, Ubuntu)**: this is what we tested, with CalculiX 2.21 and Gmsh 4.12.1:

```
sudo apt install calculix-ccx gmsh
```

**Windows**: *not tested by us.* Look for Windows programs on the pages of the makers, <http://www.calculix.de> and <https://gmsh.info>. Cadora looks in the folders of `PATH`, in `C:\Program Files\CalculiX` and in `C:\Program Files\Gmsh`. Keep the DLL files next to `ccx.exe`.

**macOS**: *not tested by us.* Gmsh is on <https://gmsh.info>. For CalculiX there is a community package for Homebrew, <https://github.com/costerwi/homebrew-calculix>.

If a program is not found, choose the file yourself on page 6 (*Set ccx Path*, *Set gmsh Path*). File names with a version in them, such as `ccx_2.22`, are only found this way.

### Check the installation

1. Page 6 shows both programs with their version.
2. Press **Run Self-Test**. It presses a bar whose force is known exactly. *PASSED* means within 3 %. After *FAILED*, do not use this solver version.
3. If you have Node.js and the source of Cadora: `node tools/run-fea-benchmarks.js` solves 44 cases and compares them.

### What the computer needs

Measured on four processor cores under Linux; other computers will differ.

| Job | Time |
|---|---|
| 2D, coarse to fine mesh | 1 to 15 s |
| 2D with a new mesh on the way | 10 to 30 s |
| 3D bar between plates, coarse / medium | about 15 s / 50 s |
| 3D heading die with bore and chamfer or rounded edge, coarse mesh | 5 to 20 minutes; with a finer mesh much longer, not tried to the end by us |

A 3D job may run for up to four hours, then it is stopped. *Cancel* stops it at any time.

## Reading a solver result

- **Click in the section**: stress, plastic strain and movement at that place. **Path**: two clicks, and the values along the line.
- **Hide below**: turns everything below the limit grey.
- **Time steps** with *Play*; *Save Video* writes a WebM file.
- **Show in 3D** and **Probe in 3D** put the part into the 3D view.
- **New mesh when needed**: elements that have become too skew are replaced on the way. The log says how often. If it says that some elements are still too skew, do not trust the last part of the stroke.
- **"22% apart"**: solver and formula differ by more than 10 %, mostly with much friction and a flat head. Plan with the higher load.
- **"Stopped at 82 % of the stroke"**: the solver gave up. What you see is the part at 82 %, not the finished one.
- **Safety factor**: yield of the soft bar against the stress. In metal that is being formed it is below 1; that is not a fault.
- **Temperature**: worked out from the strain as if no heat were lost, so an upper limit.

## What it cannot do

- Filling of closed cavities with flash; recesses, sockets and threads.
- The formula for a billet in a container: it was only compared with one textbook example. For cold wire fill in *Wire held in the die*: 0 when the wire stands free (up to about 25 % reduction), otherwise the length that is held. That formula was compared with Cadora's own solver (cone of 15°, short land), not with a press.
- Warm and hot forming: the effect of temperature is a rough estimate.
- Stress in the tools from the 3D job: the tools are rigid there.
- Cracks and damage as a forecast.

## The head from PARTTOFORGE

*Press the head* solves every blow of a cold headed part: extrusions of the shank and round cone preforms as turned bodies, the finish blow in 3D, with a hexagon or round head, with or without flange. `AUTOSTAGE` starts it by itself after the drawings. It runs with Cadora's own solver, in the desktop app and in the browser; nothing else has to be installed (one to four minutes). The metal is taken as rigid until it flows, so there is no springback. With the desktop app and CalculiX you can choose CalculiX under *Solver* to compare.

- Only one twelfth is solved (30 degrees, from the middle of a flat to an edge); the loads are given for the whole head. After every short step the head gets new, even elements.
- The tools are stiff. The shank is held and takes no part. Folds, bending to one side, heat, springback and metal that flows into the shank are not seen.
- **Read the load as a range.** It rises steeply in the last few hundredths of a millimetre, when the cavity closes. The page gives it at 95 % of the stroke and at its end. The end value depends on the mesh, on the contact stiffness and above all on how much metal there really is.
- **Extrusions:** the load rises while the wire fills the die and the metal flows into the land, then falls as less wire rubs on the wall. The page gives the usual load on the way and the highest one. With coarse elements single steps jump by some ten percent. The wire that goes on to the next station is taken with an even hardness that is worked out from its reduction.
- **A long wire that is held in the die needs far more load,** because it rubs on all of its length. The plan estimates that pressure (slab method, compared with the highest load of the solver in `webcad/tests/part-to-forge.test.js`: within 20 %) and marks a wire that would need more than about 2200 MPa on the punch.
- Warm forging, a recess and open flash are not in the model; the page says so. A recess station has a load by rule of thumb only.
- The 3D picture shows the calculated twelfth put together to the whole head; the grey shank is only drawn. Drag to turn, wheel to zoom, *cut open* for the inside, *Step* for all steps of both blows. The load graph shows the raw loads: the dips come from the new meshes. *Load as CSV* gives them as a table.
- If a blow stops early, the page says how far it came. Do not use that load.

## If CalculiX stops at the very beginning

Every build of CalculiX brings its own equation solver. If a job ends within the first percent of the stroke, Cadora asks again with shorter steps, then with SPOOLES and then with the iterative solver, and keeps the one that works. Run the self-test on page 6 first: its second part has friction and shows such a fault.
