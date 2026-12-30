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

## What it cannot do

- Filling of closed cavities with flash; recesses, sockets and threads.
- The formula for a billet in a container: it was only compared with one textbook example. For cold wire fill in *Wire held in the die*: 0 when the wire stands free (up to about 25 % reduction), otherwise the length that is held. That formula was compared with Cadora's own solver (cone of 15°, short land), not with a press.
- Warm and hot forming: the effect of temperature is a rough estimate.
- Pressing of any solids of a drawing together. Up to v1.2.191 this was possible with programs that had to be installed separately; that option was taken out.
- Cracks and damage as a forecast.

## The head from PARTTOFORGE

*Press the head* solves every blow of a cold headed part: extrusions of the shank and round cone preforms as turned bodies, the finish blow in 3D, with a hexagon or round head, with or without flange. `AUTOSTAGE` starts it by itself after the drawings. It runs with Cadora's own solver, in the desktop app and in the browser; nothing else has to be installed (one to four minutes). The metal is taken as rigid until it flows. Stress in the tools, spring back and folds are worked out afterwards, see below.

- Only one twelfth is solved (30 degrees, from the middle of a flat to an edge); the loads are given for the whole head. After every short step the head gets new, even elements.
- The tools are stiff while the metal flows. The shank is held and takes no part. Bending to one side, heat and metal that flows into the shank are not seen.
- **Read the load as a range.** It rises steeply in the last few hundredths of a millimetre, when the cavity closes. The page gives it at 95 % of the stroke and at its end. The end value depends on the mesh, on the contact stiffness and above all on how much metal there really is.
- **Extrusions:** the load rises while the wire fills the die and the metal flows into the land, then falls as less wire rubs on the wall. The page gives the usual load on the way and the highest one. With coarse elements single steps jump by some ten percent. The wire that goes on to the next station is taken with an even hardness that is worked out from its reduction.
- **A long wire that is held in the die needs far more load,** because it rubs on all of its length. The plan estimates that pressure (slab method, compared with the highest load of the solver in `webcad/tests/part-to-forge.test.js`: within 20 %) and marks a wire that would need more than about 2200 MPa on the punch.
- Warm forging, a recess and open flash are not in the model; the page says so. A recess station has a load by rule of thumb only.
- The 3D picture shows the calculated twelfth put together to the whole head; the grey shank is only drawn. Drag to turn, wheel to zoom, *cut open* for the inside, *Step* for all steps of both blows. The load graph shows the raw loads: the dips come from the new meshes. *Load as CSV* gives them as a table.
- If a blow stops early, the page says how far it came. Do not use that load.

### Stress in the tools, spring back, folds

After the last blow the page goes on by itself, about ten seconds more, and shows a picture of the tools and a list with a state for each line.

- **Stress in the tools:** the calculated pressure and rubbing of the metal are put on the punch or the extrusion die, a carbide insert shrunk into its steel ring. The page gives the highest tension in the carbide and its place, at the highest load and at 95 % of the stroke, and the stress of the ring. Carbide breaks by tension, not by pressure.
- **The limits are assumed:** 1000 MPa tension for carbide under many blows, 1200 MPa for the ring. Ask your carbide supplier for the value of your grade.
- **Inner corners** of the cavity are taken with a radius (3 % of the width across flats, at least 0.3 mm; the page names it). In a sharp corner the tension has no upper limit. A larger radius on the real tool gives less, a smaller one more.
- **Spring back:** how much the head grows when the tools leave it, and how far the hexagon of the punch opens under the load. The sum is what the part comes out larger than the cavity across the flats. A first value for the correction of the punch, to be measured on a trial part.
- **Folds:** the free surface is followed in every step. RISK: it closes on itself, or a notch sharper than 100 degrees of turn forms. WARN: more than 60 degrees. Folds smaller than an element (about 1 mm), and those of a wire that bends to one side, are not seen, so PASS is no proof.
- **Not in it:** the heading die (the pressure of the held shank is not calculated), wear, stress left in the part, plastic flow of the ring. The bent tool does not change the flow of the metal. All of it rests on the load at the end of the blow, which is only a rough value.
