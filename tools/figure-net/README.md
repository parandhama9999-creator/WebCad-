# The network that reads figures

`webcad/js/figures.js` holds two small networks of our own (about 18 500 numbers of one byte each); the reader takes the mean of what they say. These files made it:

1. `node strokes.js` writes the single-stroke letters of Cadora (`webcad/js/shxfonts.js`) to `strokes.json`.
2. `python gen.py 240000 a1.npz 11` and `HARD=1 python gen.py 300000 a2.npz 77` draw single letters in many sizes, slants and weights, blurred and compressed. Half of them come from our stroke letters, the others from fonts whose licences allow free use, also in products: Liberation, DejaVu, Carlito, Caladea, Inter and JetBrains Mono. No font is part of Cadora or of the network. No customer drawing was used.
   `TECH=0.6 python gen.py 120000 a3.npz 231` and `TECH=0.6 HARD=1 python gen.py 160000 a4.npz 277` add technical lettering, which `gen.py` draws itself: an open 4, a small crossed Ø, a square sign.
3. `python train.py 9` teaches the network (needs numpy, pillow and jax) and writes `net.npz`. Keep it under another name before you teach the next one.
4. `python export.py ../../webcad/js/figures.js first.npz second.npz` puts them into the app.

The second network in the app was made like this. The first one was taught with an earlier state of the same letters (`TECH=0.7`, 100000 letters each, seeds 131 and 177, 8 rounds), so it cannot be made again to the last digit.

The tests are `webcad/tests/figures.test.js`, `webcad/tests/traced-blank.test.js` and `webcad/tests/trace-picture.test.js`.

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
