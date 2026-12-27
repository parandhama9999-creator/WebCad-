# The network that reads figures

`webcad/js/figures.js` holds a small network of our own (about 18 500 numbers of one byte). These files made it:

1. `node strokes.js` writes the single-stroke letters of Cadora (`webcad/js/shxfonts.js`) to `strokes.json`.
2. `python gen.py 240000 a1.npz 11` and `HARD=1 python gen.py 300000 a2.npz 77` draw single letters in many sizes, slants and weights, blurred and compressed. Half of them come from our stroke letters, the others from fonts whose licences allow free use, also in products: Liberation, DejaVu, Carlito, Caladea, Inter and JetBrains Mono. No font is part of Cadora or of the network. No customer drawing was used.
3. `python train.py 9` teaches the network (needs numpy, pillow and jax).
4. `python export.py ../../webcad/js/figures.js` puts it into the app.

The tests are `webcad/tests/figures.test.js` and `webcad/tests/trace-picture.test.js`.

## Full-alphabet training (`FULL=1`, ~72 classes — run on GPU / Google Colab)

To extend recognition beyond digits and CAD signs to full `A–Z`, `a–z`, punctuation (`.`, `-`, `/`, `:`, `°`, `%`, `(`, `)`, `=`):

```bash
cd tools/figure-net
node strokes.js
FULL=1 python gen.py 600000 a1.npz 11
FULL=1 HARD=1 python gen.py 600000 a2.npz 77
python train.py 16      # auto-selects (32, 64, 192) architecture when K > 20
python export.py ../../webcad/js/figures.js
```

Note: keep the existing `figures.js` weights for lightweight dimension-number reading unless you also update the `figures.js` parser/tests for the expanded class table. For full multi-language notes, title blocks, and Cyrillic/English text offline, use **`OCRTEXT`** (`webcad/js/ocr-text.js`).
