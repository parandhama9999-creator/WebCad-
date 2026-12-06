# Changelog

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
