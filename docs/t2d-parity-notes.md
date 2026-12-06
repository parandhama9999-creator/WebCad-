# T2D parity notes (JS reference vs Rust engine)

The Rust engine (`webcad-desktop/t2d`) is checked against the JS engine
(`webcad/js/t2d-dsl.js`) by `webcad/tests/t2d-parity/run.js` over the cases in
`webcad/tests/t2d-parity/cases.js` (175 cases, numeric tolerance 1e-9, errors compared
by line number and kind).

## Known, intentional divergences

These are documented instead of hidden. The parity suite only contains cases where both
engines are expected to agree.

1. **Engine limits (Rust only).** The Rust engine rejects input larger than 64 KB, more
   than 64 holes, polygon sides above 64 and more than 5000 output entities. The JS engine
   has no such limits, so such inputs intentionally diverge (Rust errors, JS builds).
   The parity cases stay inside the limits.

## Known representation differences (same geometry, different metadata)

2. **`F`/`C` on a slot.** The JS engine merges the profile descriptor with
   `Object.assign`, so a filleted slot keeps its old `l`/`w` keys next to `type:"poly"`.
   The Rust `Profile` enum only keeps the fields a poly has, so those leftovers are
   dropped. The produced entities are identical; only `spec.features[].profile` differs.

3. **`M` on a poly profile with only `pts`** (e.g. the lbracket or shaft outline). The JS
   mirror sets `cy = -undefined`, which serializes as `null`. Rust keeps the field absent.
   Entities are identical.

## Known text differences

4. **Non-ASCII error snippets.** `unknown feature "<40 chars>"` and
   `unexpected token near "<16 chars>"` slice by UTF-16 units in JS and by characters in
   Rust. ASCII input is identical.

5. **Number formatting in assumptions.** Rust's `f64` display never uses exponent
   notation; JS switches to it for very large/small values (>= 1e21 or < 1e-6, e.g.
   `1e-7`). Dimensions in the parity suite avoid that range.

6. **Rounding of negative halves.** `r6` uses JS `Math.round` (half toward +Infinity) in
   the reference and `f64::round` (half away from zero) in Rust. They differ only for
   values exactly at `-x.5` after the 1e6 scaling - not produced by the parity cases.

## How to fix a real mismatch

1. Run `node webcad/tests/t2d-parity/run.js` (after
   `cargo build --manifest-path webcad-desktop/t2d/Cargo.toml`).
2. Take the first `FAIL` line: it prints the case name, the DSL and the differing path
   with the JS and Rust values.
3. Decide whether it is a Rust bug (fix the Rust engine) or one of the documented
   differences above (record it here and adjust the case if needed).
4. CI fails on any mismatch, so a divergence cannot be merged silently.
