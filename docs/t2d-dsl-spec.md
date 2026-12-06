# T2D DSL specification (port contract)

Status: v1.2.0 port contract. The JavaScript engine in `webcad/js/t2d-dsl.js` is the
reference implementation; the Rust crate `webcad-desktop/t2d` must reproduce its output
exactly. Anything unclear is documented as the current JS behaviour and ported as-is.

## 1. Purpose

The model emits one short feature per line ("DSL"). The engine parses the lines and builds
every coordinate deterministically: 2D entities for the drawing, solid descriptors for 3D,
plus assumptions/questions and expected measurements used for self-checking. No AI or
browser globals are involved.

All lengths are millimetres unless `U` changes the unit label (the label is only reported;
no scaling is applied). Angles in the DSL are degrees (`a=`), except `arc` entity fields.

## 2. Exported API (JS reference)

| Export | Contract |
|---|---|
| `SYSTEM_PROMPT` | Prompt text sent to the model (not ported; the Rust crate does not generate prompts). |
| `TEMPLATES` | Map name -> `{keys, required}` for flange, plate, lbracket, shaft, gasket, room. |
| `TEMPLATE_BUILDERS` | Map name -> builder function (see §6.6). |
| `parse(text)` | `{ok, commands, errors, lines}`. Never throws. |
| `build(text, opts)` | `{ok:true, dsl, spec, measure, checks, errors, assumptions, questions, hasX}` or `{ok:false, errors, dsl}`. Never throws. |
| `measureSpec(spec)` | Measurement object (bbox, holes, bores, pcds, minEdge, minWeb, volume, profile lists, summary). |
| `checkSpec(spec, measure)` | `{ok, results, mismatches, measure}` from `spec.expected`. |
| `execute(spec, deps)` | Async: inserts the spec into the drawing through the app's cad API. Stays JavaScript in v1.2.0. |
| `profileArea(p)` | Area of a profile descriptor. |
| `profilePoints(p, segments=64)` | Outline points of a profile descriptor as coordinate pairs. |
| `entityPoints(e)` | Points of a circle/pline entity. |
| `entBBox(e)` / `bboxOf(entities)` | Bounding box (bboxOf adds `w`, `h`). |
| `summaryLines(m)` | Human-readable measurement summary strings. |
| `solidVolume(s, byId)` | Volume of one solid descriptor. |
| `parseKV(rest)` / `parseAt(v)` | Token helpers (see §5.3, §5.4). |

**Rust port scope (v1.2.0):** `parse` + `build` (the deterministic DSL engine) and the
geometry helpers they need. `measureSpec`, `checkSpec`, `execute`, prompts and the
Tauri/cad insertion stay in JavaScript; the frontend computes `measure`/`checks` from the
Rust-built spec so `buildAsync()` returns the same shape as `build()`.

## 3. Numbers and rounding

- Numbers are JSON numbers; `1e6` rounding (`r6`) is applied to every emitted coordinate,
  radius, bulge and point: `round(v * 1e6) / 1e6` (round half away from zero like JS
  `Math.round` for positive values; JS rounds half toward +Infinity, Rust must match with
  `(v * 1e6).round()` for the values used here, see parity notes).
- `isNum(v)`: finite number. `num(v)`: number or numeric string -> finite number, else `null`.
- `EPS = 1e-7` (degenerate segment threshold), `TOL = 1e-6` (dimension tolerance),
  `DEG = PI/180`, `TAU = 2*PI`.

## 4. Line syntax

The input is split on `\n` (CR removed). A line is trimmed. Empty lines, lines starting
with `;` or `#` are ignored. Every other line must match one of:

| Pattern | Meaning |
|---|---|
| `A "text"` or `A 'text'` | assumption (single or double quotes) |
| `Q "text"` / `Q 'text'` | question |
| `U mm` / `U m` / `U in` | unit label (case-insensitive) |
| `X` | self-check marker |
| `P <sub> k=v ...` | profile: `line`, `rect`, `circle`, `slot`, `poly` |
| `H <sub> k=v ...` | hole pattern: `polar`, `grid`, `linear` |
| `B union|subtract|intersect k=v ...` | boolean of solid ids (`a=`, `b=`) |
| `T <name> k=v ...` | template: flange, plate, lbracket, shaft, gasket, room |
| `F|C|M|O|E|R k=v ...` | edits/features (see §6) |

Unknown lines are errors: `unknown feature "<first 40 chars>"`.

### 4.1 Key/value pairs (`parseKV`)

- Whitespace-separated `key=value`, key `[A-Za-z][A-Za-z0-9_]*`, lower-cased.
- Value is `"..."`, `'...'` (quotes stripped) or a run without whitespace.
- A token without `=` is an error: `unexpected token near "<next 16 chars>"`.
- Later duplicates overwrite earlier ones.

### 4.2 `at=x,y` (`parseAt`)

`at=` is optional (default `(0,0)`). Accepts decimal and exponent forms, signed. Anything
else: `at= must be x,y (got "<v>")`.

### 4.3 Allowed keys

| Op | Keys |
|---|---|
| `P line` | x1, y1, x2, y2 |
| `P rect` | w, h, at, r |
| `P circle` | d, r, at |
| `P slot` | l, w, at, a |
| `P poly` | n, r, at, a |
| `H polar` | n, d, pcd, at, a |
| `H grid` | rows, cols, d, dx, dy, at |
| `H linear` | n, d, dx, at, a |
| `F` | r |
| `C` | d |
| `M` | axis |
| `O` | d |
| `E` | h |
| `R` | a, axis |
| `B` | a, b |
| `T flange` | od, bore, n, d, pcd |
| `T plate` | w, h, n, d, m |
| `T lbracket` | w, h, t, n, d |
| `T shaft` | d1, l1, d2, l2 |
| `T gasket` | od, id, t, n, d, pcd |
| `T room` | w, d, wall, door, window |

Unknown key: `<ctx>: unknown key "<k>"`.

### 4.4 Required / optional numeric parameters

- `reqNum(kv, key, what, positive)`: missing -> `<what>: missing <key>=`;
  not a number -> `<what>: <key>= must be a number (got "<raw>")`;
  `positive` and `v <= 0` -> `<what>: <key>= must be greater than 0 (got <v>)`.
- `optNum`: missing -> `null`; present but not numeric -> same "must be a number" error.

## 5. Error format

- Parse errors: `line <n>: <message>` (n is 1-based), collected; parsing continues with
  the next line. `parse.ok` is true only if no errors.
- Empty input (no commands, no errors): `the reply contained no DSL features`.
- Build errors stop at the first failing command: `line <n>: <message>` returned as
  `{ok:false, errors:[...]}`. A command that produces no features at all:
  `the DSL produced no geometry`.

## 6. Features

Entity shapes (§7) and layers: `OUTLINE` (colour 7), `HOLES` (1), `BORE` (5), `WALLS` (8),
`DOORS` (3), `WINDOWS` (4), `PROFILE` (6), `SOLID` (7). Layer names are sanitized:
`[<>/\\":;?*|=,]` -> `_`, trimmed, max 60 chars, empty -> `0`.

### 6.1 Profiles `P`

All profiles set `lastProfile` (the feature that later edits such as `F`, `C`, `M`, `O`,
`E`, `R` modify).

- `P line x1 y1 x2 y2` -> one `line` entity on OUTLINE.
- `P rect w h [at] [r]`: `w,h > 0`; `r >= 0`; `r <= min(w,h)/2 + TOL` else
  `P rect: r= (<r>) is larger than half the smaller side`.
  - `r > EPS`: rounded rectangle: 8 vertices, bulge `tan(PI/8)` on the four corner arcs,
    degenerate segments removed by `dedupeClosed`; profile `{type:'rect',x,y,w,h,r}`.
  - else 4-vertex closed pline; profile `{type:'rect',x,y,w,h,r:0}`.
  - `expected += {what:'partRect', w, h}`.
- `P circle d=|r= [at]`: `d` wins over `r`; missing both -> `P circle: missing d= or r=`;
  `r <= 0` -> `P circle: d=/r= must be greater than 0`. Emits a `circle` entity;
  expected `{what:'partCircle', d: 2r}`.
- `P slot l w [at] [a]`: `l,w > 0`; `l < w` -> `P slot: l= must be at least w=`.
  `l <= w + EPS` -> circle of `w/2`. Else 4-vertex closed pline with bulges
  `[0,1,0,1]`; expected `{what:'partSlot', l, w}`.
- `P poly n r [at] [a]`: `n` integer >= 3 (`P poly: n= must be an integer of at least 3`),
  `r > 0`. Regular n-gon; expected `{what:'partPoly', n}`.

### 6.2 Patterns `H`

`d` is the hole diameter (`> 0`), holes are `circle` entities on HOLES.

- `H polar n d pcd [at] [a]`: `n` positive integer; centres at `pcd/2` around `at`,
  angles `a + i*360/n`. Expected `{what:'holes', count:n, d, min:true}` and
  `{what:'pcd', value:pcd}`.
- `H grid rows cols d dx dy [at]`: positive integers, `dx, dy > 0` (note: the JS error
  branch for `dx<=0` is unreachable because `reqNum(...,true)` already rejects them).
  Expected `{what:'holes', count: rows*cols, d, min:true}`.
- `H linear n d dx [at] [a]`: positive integer `n`, spacing `dx` along `a` degrees.
  Expected `{what:'holes', count:n, d, min:true}`.

### 6.3 Edits

- `F r`: fillet the previous closed profile (must be closed pline). For each vertex of
  the CCW loop: interior angle `theta`; skip (<1e-6 or ~PI) keeps the vertex; else two
  points at distance `t = min(r/tan(theta/2), min(|a-p|,|p-b|)/2)` with bulge
  `tan((PI-theta)/4)` on the first and 0 on the second. Profile type slot -> poly.
- `C d`: chamfer the previous closed profile the same way with distance `min(d, ...)`.
- `M axis=x|y`: mirror the previous profile entities and profile descriptor.
- `O d`: offset the previous profile outward by `d` (circle: `r+d` must stay > 0;
  pline: closed, CCW-normalized, edges offset, intersections computed).
- `E h`: extrude the previous closed profile: solid `{kind:'extrude', profile,
  profileMeta, h, holes:[], layer:'SOLID'}`.
- `R a axis=x|y`: revolve (angle <= 360).
- `B union|subtract|intersect a= b=`: boolean of existing solid ids.

### 6.4 Solids

Each solid gets `sid` (1-based) in creation order. `expected` gets a recomputed
`{what:'volume', value, tol:0.01}`. Volume:
- extrude: `max(0, profileArea - sum(pi*h.r^2)) * |h|`
- revolve: `2*pi*radius*(angle/360)*profileArea`, radius = |centroid| perpendicular to axis
- boolean: union a+b, subtract max(0,a-b), intersect min(a,b)
Referenced solids are excluded from the total.

### 6.5 Templates `T`

Required keys are enforced (`T <name>: missing <k>=`). Every provided value must be a
number, and > 0 except `plate m` and `lbracket n`/`d`.

| Template | Geometry |
|---|---|
| flange | Outline circle od/2, bore circle id, `n` holes of `d` on `pcd`. Expected bbox od x od, holes, pcd; assumptions `"<n> × Ø<d> holes on a Ø<pcd> pitch circle"`, `"bore Ø<bore>"`. |
| plate | Rect w x h, `n` holes in a near-square grid, `m` (default 15) from the edges. Assumption `"<n> × Ø<d> holes, <m> from the edges"`. |
| lbracket | L outline `(0,0)-(w,0)-(w,t)-(t,t)-(t,h)-(0,h)`; `t < min(w,h)`; optional holes split between the horizontal and vertical legs. Assumption `"L profile <w> × <h>, leg thickness <t>"`. |
| shaft | Stepped profile `(0,0)-(0,d1/2)-(l1,d1/2)-(l1,d2/2)-(l1+l2,d2/2)-(l1+l2,0)` on PROFILE + revolve solid; expected length, max diameter, volume. |
| gasket | Circle od/2 outline, id/2 bore, optional `n` holes of `d` on `pcd`, extrude with holes; expected bbox, holes, pcd, volume. |
| room | Walls (rect parts on WALLS) with a door gap in the bottom wall and a window gap in the top wall, door leaf + swing arc (DOORS), window lines (WINDOWS). Defaults wall=100, door=900, window=1200. Constraints: `2*wall < min(w,d)`, door and window fit the wall. |

### 6.6 Assumptions and questions

`A "..."` lines are appended to `spec.assumptions`; `Q "..."` to `spec.questions`.
Templates append their own assumptions. `Q` lines do not create geometry, so a reply
with only questions fails with `the DSL produced no geometry` (unless a feature exists).
`X` sets `spec.check = true`.

## 7. Entity output shapes

```json
{"type":"line","layer":"OUTLINE","x1":0,"y1":0,"x2":10,"y2":0}
{"type":"circle","layer":"HOLES","cx":5,"cy":5,"r":2}
{"type":"arc","layer":"DOORS","cx":0,"cy":0,"r":900,"a1":0,"a2":1.5707963267948966}
{"type":"pline","layer":"OUTLINE","closed":true,"pts":[{"x":0,"y":0},...],"bulges":[0,1,0,1]}
```

- `pline.pts` is an array of `{x,y}` in order; `closed:true` means the last segment goes
  back to `pts[0]`.
- `bulges` is omitted when all bulges are zero. Length equals `pts.length` when closed
  (one bulge per segment, including the closing one) and `pts.length - 1` when open.
- All emitted numbers are rounded with `r6`.

### 7.1 Bulge convention

`bulge = tan(theta/4)` where `theta` is the signed included angle from the segment start
to its end; positive = counter-clockwise (left turn). A semicircle is `1` (CCW) or `-1`
(CW). Arc midpoint/center is derived as in `bulgeArc`: chord `c = |b-a|`, radius
`r = c / (2 sin |theta|/2)`, centre offset perpendicular from the chord midpoint by
`(c/2)/tan(theta/2)`.

### 7.2 Closed-polyline behaviour

- Profiles are always emitted closed.
- `P slot l<=w+EPS` becomes a full circle instead of a degenerate 4-point polyline.
- `P rect` with `r = min(w,h)/2` produces zero-length corner segments; `dedupeClosed`
  removes them and carries their bulge forward, so no vertex repeats.
- `mirrorEntity` reverses pline points and negates bulges (both axes).
- `flattenPline` samples bulged segments at 16 steps per PI of sweep for measurement.

## 8. Spec object produced by `build`

```json
{
  "units":"mm", "layers":[{"name":"OUTLINE","color":7}], "entities":[...],
  "dimensions":[], "expected":[...], "assumptions":[...], "questions":[...],
  "solids":[...], "t2d":true, "check":false,
  "features":[{"kind":"outline","profile":{...},"layer":"OUTLINE"}]
}
```
`measure` and `checks` are computed from this spec. `checks.ok = mismatches.length === 0`;
mismatch strings are `<what>: expected <json> but measured <json>`.

## 9. Limits (Rust engine, v1.2.0)

The Rust entry point enforces, in addition to the JS rules:
- input `<= 64 KB` -> error `the DSL is larger than 64 KB`
- holes per drawing `<= 64` (`H`/`T` patterns and template holes) -> error
  `too many holes (max 64)`
- polygon sides `3..=64` -> error `P poly: n= must be between 3 and 64`
- non-finite or non-positive dimensions are rejected by the same rules as JS
- output entities `<= 5000` -> error `too many entities (max 5000)`

These limits do not exist in the JS engine, so inputs beyond them intentionally diverge
(Rust rejects, JS builds). The parity suite only uses inputs within the limits; this is
recorded in `docs/t2d-parity-notes.md`.

## 10. Tauri command

```rust
#[tauri::command]
fn t2d_execute(dsl: String) -> Result<T2dResult, String>
```
`T2dResult` (serde) includes `entities`, `assumptions`, `questions`, `warnings` and the
additional `ok`, `units`, `layers`, `expected`, `solids`, `features`, `check` fields used
to rebuild the spec. Errors are returned as `String` containing the JS-style
`line <n>: <message>` text; the JS fallback is used when the command rejects or is
unavailable.

## 11. Frontend switch

- `t2d.engine` setting: `"rust"` (default) or `"js"`, stored as `S.t2dEngine`.
- `buildAsync(text, opts)` uses the Rust command when running in the desktop app with the
  rust engine selected, and falls back to the JS `build()` on any error, logging a
  warning. `build()` itself stays synchronous and JavaScript-only (Tauri invoke is
  async, so existing synchronous callers cannot be switched).
