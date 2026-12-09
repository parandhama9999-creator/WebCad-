// Copyright (C) 2026 Parandhama. All Rights Reserved. Commercial software — see LICENSE.
// Example WebCAD plugin. Install: type PLUGINS -> Install... -> pick this folder's files
// (plugin.json + plugin.js together), then type HELLOBOX at the command line.
api.registerCommand('HELLOBOX', 'Example plugin: draw a box with 4 holes', function* () {
  api.log('Hello Box plugin running…');
  if (api.cad) {
    api.cad.layer('BOX', 3);
    api.cad.rect(0, 0, 100, 60);
    api.cad.circle(20, 20, 5);
    api.cad.circle(80, 20, 5);
    api.cad.circle(20, 40, 5);
    api.cad.circle(80, 40, 5);
    api.cad.zoom();
  }
});
api.onUnload(() => { api.log('Hello Box plugin unloaded.'); });
