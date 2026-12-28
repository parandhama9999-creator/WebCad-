// Copyright (C) 2026 Parandama. All Rights Reserved. Commercial software — see LICENSE.
/* Reads a DWG file on a thread of its own: gets the bytes, answers { dxf }, { error } or { none: true } (reading is not possible on a thread here). */
'use strict';
importScripts('dwg.js');
self.onmessage = async (ev) => {
  try { self.postMessage({ dxf: await DWG.readHere(ev.data) }); }
  catch (e) { const m = String((e && e.message) || e); self.postMessage(/Built-in converter/.test(m) ? { error: m } : { none: true }); }
};
