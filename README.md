# WebCAD

A free, AutoCAD-style 2D/3D CAD program. Runs in the browser (`webcad/index.html`) or as a desktop app (`webcad-desktop`, Rust + Tauri).

- DWG (R14–2018) and DXF open/save, PDF import/export, STEP import/export
- 2D drafting and annotation: dimensions (editable from AutoCAD files), annotative scaling, dynamic blocks, associative arrays, constraints
- Exact 3D solids (OpenCascade): extrude, revolve, sweep, loft, booleans, fillet, shell, sections
- Drawing views from 3D: base, projected, section and detail views
- Layouts, viewports, Sheet Set Manager, plotting

## Download

Installers for Windows, macOS and Linux are on the **Releases** page.

## AI assistant

The AI Assistant, Text to Drawing and Markup Assist need a model connection (a hosted
API key or a local Ollama / LM Studio server). See [AI-SETUP.md](AI-SETUP.md).

## Third-party components

LibreDWG (GPL-3.0), acad-ts (MIT), OpenCascade (LGPL-2.1) via replicad (MIT), pdf.js (Apache-2.0). Their licences are in `webcad/vendor/`.
