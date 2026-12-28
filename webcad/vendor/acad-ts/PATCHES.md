# acad-ts in Cadora

`acad-ts.min.js` is our own build of the MIT-licensed library `@node-projects/acad-ts` **3.11.0**
(https://github.com/node-projects/acad-ts, see `LICENSE`) with the changes listed below.
`cadora.patch` holds the same changes as a readable diff against the published `dist` folder.

## Changes

1. `Blocks/Block.js`: every block has its own base point. All blocks shared one point object, so after
   reading a file they all had the base point of the last block and moved when the drawing was saved.
2. `DxfStreamReader/DxfStreamReaderBase.js`
   - 16-bit numbers are read signed: a layer that is off (negative colour number) stays off.
   - Caret notation (`^J`, `^M`, `^I`, `^ `) and `\U+XXXX` are decoded once, for every text value. Some
     values kept the raw `^J`, others were decoded twice.
3. `DxfStreamReader/DxfSectionReaderBase.js` and `DxfStreamWriter/DxfSectionWriterBase.js`:
   MULTILEADER is read and written with all of its data (text, landing, branches, breaks, colours, block
   content, attributes, styles). Before, its text and its places were lost.
4. `DwgStreamWriters/DwgObjectWriter.js`
   - Closed splines stay closed (`_writeSpline`).
   - Sets and maps instead of list searches in the block header (`_writeBlockHeader`): a drawing with
     100 000 objects is written in seconds instead of more than a minute.
5. `TextEncoding.js` and `DwgStreamReaders/DwgStreamReaderBase.js`: files up to release 2004 hold one byte for
   each letter, and letters outside the code page as `\U+XXXX`. The writer did that already; the reader left the
   codes in the texts and names and now gives the letters back.
6. Damaged DWG files end with an error and no longer loop for ever or take all memory
   - `DwgStreamReaders/DwgStreamReaderBase.js`: reading far beyond the end of the data, or before its start, stops.
   - `DwgReader.js`: the length of a section name (release 2007) is checked.
   - `DwgStreamReaders/DwgLZ77AC21Decompressor.js`: a copy longer than the target stops.

## Building it again

In the folder of the npm package 3.11.0, with a `tsconfig.json` that holds
`{"compilerOptions":{"strict":true}}` beside `package.json`:

    patch -p1 < cadora.patch
    esbuild ./dist/index.js --format=esm --minify --keep-names --platform=neutral --bundle --outfile=acad-ts.min.js

With esbuild 0.28.2 and without the patch this gives exactly the `dist/index-min.js` that the authors publish.
