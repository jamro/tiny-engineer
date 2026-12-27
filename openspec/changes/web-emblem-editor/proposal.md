# Proposal

## Why

The desk emblem is the one printed part builders already replace with a custom mark, but the repo only ships the stock `AiEmblem` with the reserved AI letters. Making a printable substitute today means Fusion or mesh surgery. A browser editor can take an SVG, keep the stock wings and gear, and download a part that still screws to the desk.

## What Changes

- Add `/customise/emblem/`: pick a preset mark or upload an SVG, scale and pan it, preview the result in 3D, and download a printable STL. The uploaded file stays in the browser.
- Start from the letterless blank `3d_models/emblem/EmblemBlank.stl`. Wings, gear, and M2 holes stay stock. The editor orients that blank to print pose, back on the bed, with the wings level.
- Fit the SVG by default into a 23 mm square on the gear. Clip everything outside the outer edge of the gear. Do not rotate the SVG. Do not change the wings.
- Extrude the kept SVG 4.5 mm from the bed so it stands 1.5 mm above the 3.0 mm ring, matching the stock AI letters.
- Validate printability against a 1 mm minimum feature size. When a kept island does not touch the ring, add opposite bottom bridges 1 mm wide and 1 mm tall so the part stays one piece and cannot hinge.
- Publish the blank onto GitHub Pages at deploy time. Add a Customise tile, sitemap entry, CERN/REUSE coverage for `3d_models/emblem/**`, and a privacy note only if a new storage key or host appears.

Out of scope: replacing stock `AiEmblem` in Print or assembly, per-servo blanks, 3MF download, raster or photo tracing, SVG rotation, firmware, and assembly-viewer geometry.

## Capabilities

### New Capabilities

- `web-emblem`: Browser editor that turns a user SVG into a printable desk emblem on the stock blank, including clip, 4.5 mm logo height, printability checks, bottom bridges, 3D preview, and STL download.

### Modified Capabilities

- None. `web-print` still lists the stock `AiEmblem`. `web-build-guide` stages stay unchanged. No existing spec covers a custom emblem.

## Impact

- `web/customise/emblem/` — editor page and same-origin blank after Pages sync.
- `web/customise/index.html`, `web/js/site-header.js`, `web/sitemap.xml` — Customise tile, nav highlight, public URL.
- `web/js/` and `web/css/base.css` — editor UI on the existing visual system; Three.js already vendored.
- `3d_models/emblem/EmblemBlank.stl` — canonical blank. Source CAD remains `3d_models/cad/TinyEngineer.f3d`.
- `scripts/web/`, `.github/workflows/pages.yml`, `.gitignore` — copy the blank into `web/` at deploy; watch the new CAD path.
- `LICENSING.md`, `3d_models/NOTICE`, `REUSE.toml` — CERN-OHL-S for the blank.
- Assumption: download filename `Emblem.stl`. No new third-party host. SVG processing is local, same privacy shape as the laptop-screen image path.
