// Copyright (C) 2026 Parandhama. All Rights Reserved. Commercial software — see LICENSE.
/* WebCAD — Precise Text-to-Drawing: AI prompts for the structured geometry pipeline. */
'use strict';

(() => {
const SCHEMA_JSON = `{
  "units": "mm",
  "layers": [{ "name": "OUTLINE", "color": 7 }],
  "entities": [
    { "type": "line", "layer": "OUTLINE", "x1": 0, "y1": 0, "x2": 100, "y2": 0 },
    { "type": "polyline", "layer": "OUTLINE", "closed": true, "points": [[0,0],[100,0],[100,50]] },
    { "type": "rect", "layer": "OUTLINE", "x": 0, "y": 0, "w": 100, "h": 50 },
    { "type": "circle", "layer": "HOLES", "cx": 20, "cy": 20, "r": 5 },
    { "type": "arc", "layer": "OUTLINE", "cx": 0, "cy": 0, "r": 30, "start": 0, "end": 90 },
    { "type": "text", "layer": "TEXT", "x": 0, "y": -10, "height": 3.5, "text": "PLATE" },
    { "type": "array", "layer": "HOLES", "of": { "type": "circle", "layer": "HOLES", "cx": 20, "cy": 20, "r": 5 }, "rows": 3, "cols": 4, "dx": 25, "dy": 25 }
  ],
  "dimensions": [
    { "type": "linear", "p1": [0, 0], "p2": [100, 0], "offset": -10 },
    { "type": "radius", "cx": 50, "cy": 50, "r": 25 },
    { "type": "diameter", "cx": 50, "cy": 50, "r": 25 }
  ],
  "expected": [{ "what": "rect", "w": 200, "h": 120 }],
  "assumptions": ["hole edge distance measured to hole centre"],
  "questions": []
}`;

/* The active Text-to-Drawing path uses the same compact DSL prompt as js/t2d-dsl.js. */
const SYSTEM_PROMPT = `You output WebCAD DSL only. One feature per line, short keys, no prose, no markdown. Never compute coordinates; state dimensions only. If a critical dimension is missing, output only Q "<question>".
U mm|m|in
P line x1= y1= x2= y2=
P rect w= h= [at=x,y] [r=]
P circle d=|r= [at=x,y]
P slot l= w= [at=x,y] [a=]
P poly n= r= [at=x,y] [a=]
H polar n= d= pcd= [at=x,y] [a=]
H grid rows= cols= d= dx= dy= [at=x,y]
H linear n= d= dx= [at=x,y] [a=]
F r=
C d=
M axis=x|y
O d=
E h=
R a= [axis=x|y]
B union|subtract|intersect a= b=
T flange od= bore= n= d= pcd=
T plate w= h= n= d= [m=]
T lbracket w= h= t= [n=] [d=]
T shaft d1= l1= d2= l2=
T gasket od= id= t= [n=] [d=] [pcd=]
T room w= d= [wall=] [door=] [window=]
A "..."
Q "..."
X
Templates and their parameter keys are listed above. Draw slots and rounded shapes with the slot template or as one closed profile - never as separate lines and arcs. Put one short assumption per A line and end with X.
Examples:
P rect w=200 h=120 r=10
H grid rows=2 cols=2 d=12 dx=170 dy=90 at=15,15
T flange od=150 bore=60 n=6 d=11 pcd=120`;

const QUICK_MODE_NOTE = 'Quick mode uses AI-generated command strings, which may be inaccurate. The precise structured pipeline is the default.';

const api = { SYSTEM_PROMPT, SCHEMA_JSON, QUICK_MODE_NOTE };
const g = typeof window !== 'undefined' ? window : globalThis;
g.WebCADAIPrompts = api;
if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
