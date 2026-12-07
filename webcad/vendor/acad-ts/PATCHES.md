# Local changes to acad-ts.min.js

acad-ts is MIT-licensed (see LICENSE). WebCAD ships the minified build with this change:

- `_writeBlockHeader`: the owned-entity and insert-handle lists were de-duplicated with
  `Array.includes` / `Array.find` inside loops (quadratic). They now use a `Set` / `Map`.
  Output is unchanged; saving a 100 000-object drawing as DWG went from ~70 s to ~1.5 s.
