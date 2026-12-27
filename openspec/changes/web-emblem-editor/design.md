# Design

## Context

See proposal.md for why. Behavior contract: `specs/web-emblem/spec.md`.

The public site is static HTML under `web/`, published by GitHub Pages from that folder only. Print and mod meshes are copied into `web/` at deploy; they are gitignored. Three.js 0.186 is already vendored. Laptop screens already keep a user file in the browser.

`3d_models/emblem/EmblemBlank.stl` is the letterless body in assembled pose: thickness along X, about 84.2–87.2 mm. Stock `AiEmblem.stl` is in `PRINT_LAYOUT` pose, back on Z=0. The Fusion occurrence `PRINT_LAYOUT/AiEmblem` maps that assembled frame onto the stock print pose. `EmblemBlank` is not a `PRINT_LAYOUT` child. Gear outer span is about 26 mm; the open window is about 20 mm; wings are 1.5 mm; the ring is 3.0 mm; stock letters run 0–4.5 mm.

`REUSE.toml` currently defaults `3d_models/emblem/**` to MIT. Pages does not watch that path.

## Goals / Non-Goals

**Goals:**

- One client-side pipeline: SVG → clip → extrude → bridge → union → preview → STL.
- Committed blank stays the Fusion export. Print pose is applied in the editor.
- Vendored geometry code, no CDN.

**Non-Goals:**

- Rewriting `EmblemBlank.stl` into print pose in git.
- A server, account, or stored user SVG.
- Matching every SVG editor feature (stroke outlines, filters, text that is not converted to paths).

## Decisions

### 1. Print pose from the stock AiEmblem matrix

On load, transform blank vertices by the `PRINT_LAYOUT/AiEmblem` matrix from `TinyEngineer.f3d`:

```
[[  0.0000, -0.3018,  0.9534,  67.1690],
 [  0.0000, -0.9534, -0.3018, -21.4149],
 [  1.0000,  0.0000,  0.0000, -84.2000],
 [  0.0000,  0.0000,  0.0000,   1.0000]]
```

That puts the back on Z=0. `PRINT_LAYOUT` also parks the stock part with its wings about 72° off the bed X axis, so a further XY rotation levels the wings and keeps the face-up side on +Y. SVG placement then follows that leveled frame. After the transform the blank is 3.0 mm tall. Bake the matrix into the editor; do not parse the `.f3d` in the browser.

Alternative: re-export the blank from `PRINT_LAYOUT`. Rejected for this change because the committed file is already the Fusion export, and the stock matrix is known. Alternative: overwrite the STL in git. Rejected so the repo file stays the CAD export.

### 2. Clip mask is the gear outer outline

Build a 2D mask from the transformed blank: the outer gear silhouette, including teeth, not the 23 mm fit square and not the inner window. Intersect the scaled and panned SVG with that mask. Union the result with the blank so logo that overlaps the ring becomes one solid. Geometry outside the mask is dropped, including anything that would land on a wing.

Default fit: uniform scale so the SVG viewBox or tight bounds sit in the 23 mm square centred on the gear, then the visitor may scale and pan. No rotation.

Alternative: clip to the 23 mm square. Rejected because the user asked to clip to the outer gear edge. Alternative: clip to the inner window only. Rejected because stock AI and a 23 mm fit both overlap the ring.

### 3. Client CSG with a vendored manifold library

Parse SVG fills in the browser, including holes. Extrude 0–4.5 mm. Boolean-union with the oriented blank. Export binary STL as `Emblem.stl`.

Use a vendored WASM/JS solid library that can union meshes on GitHub Pages (Manifold or equivalent). Pin it under `web/vendor/` like Three.js. three-bvh-csg alone is a weaker fallback if Manifold cannot load; prefer one path.

Unsupported SVG: no filled path data, only strokes, or embedded rasters. Show an error. Do not trace photos.

Alternative: OpenSCAD or a server boolean. Rejected: Pages is static, and the SVG must stay local.

### 4. Bridges and 1 mm checks in 2D before extrude

Work in the clipped 2D logo:

- Treat disconnected fill islands separately.
- An island touches the ring when it overlaps the ring band of the blank.
- Otherwise add bottom bridges, 1 mm wide and 1 mm tall, from that island to the ring or to an island that already reaches the ring. Place a second bridge on the opposite side when it fits, so one joint cannot hinge. Keep bridges inside the gear mask. The logo stays 4.5 mm tall; the bridges do not.
- Reject remaining features thinner than 1 mm: stroke width, gap, or bridge.

Then extrude and union. Download stays off until the solid is one piece and the checks pass.

Alternative: validate only, no bridges. Rejected by the explore decision. Alternative: always draw a full back plate in the window. Rejected because the stock gear is an open window.

### 5. Page, preview, and deploy copy

`/customise/emblem/` follows Customise page chrome: header `data-page="emblem"`, import map for Three.js, preview canvas, preset marks, scale and pan controls, file input, status text, download button. Scale and pan need keyboard-operable controls, not drag alone. Preview auto-rotates on open. A drag stops that spin; release keeps the drag inertia and lets it decay. No pause button. Reduced motion starts the preview still.

Pages copies `3d_models/emblem/EmblemBlank.stl` to a gitignored path such as `web/customise/emblem/EmblemBlank.stl`. Watch `3d_models/emblem/**` in the Pages workflow. Add a Customise tile and sitemap loc.

Alternative: commit the blank under `web/`. Rejected so the CAD export stays canonical under `3d_models/`.

### 6. License the blank as hardware

Add `3d_models/emblem/**` to `REUSE.toml`, `LICENSING.md`, and `3d_models/NOTICE` as CERN-OHL-S-2.0. The editor code stays MIT.

## Risks / Trade-offs

- [SVG with live text or strokes] → Reject and tell the visitor to convert to filled paths.
- [Manifold WASM weight] → Load it only on this page, after the shell paints.
- [Bridge changes the look] → Keep bridges on the bed, 1 mm wide and 1 mm tall, inside the gear; say so in the UI when a bridge was added.
- [Blank pose drifts if CAD moves the emblem] → Store the matrix next to a short comment that it matches `PRINT_LAYOUT/AiEmblem`; re-check Z, leveled wing angle, and wing span against stock `AiEmblem.stl` if the blank export changes.
- [Boolean cracks on coarse STL] → Prefer Manifold; fail closed with no download if the union is not one solid.
- [23 mm square corners sit outside the 26 mm gear] → Clip removes those corners; default fit still uses the square.

## Migration Plan

Ship the page behind the new Customise tile. Stock Print and assembly keep `AiEmblem`. Rollback is removing the tile and page; the blank can stay in `3d_models/emblem/`.

## Open Questions

- None that change the spec. Download name `Emblem.stl` is the recorded assumption.
