# Tasks

## 1. Blank publish and license

- [x] 1.1 Add `3d_models/emblem/**` to `REUSE.toml`, `LICENSING.md`, and `3d_models/NOTICE` as CERN-OHL-S-2.0. Verify `reuse lint` or the repo REUSE check accepts the new path, and the license tables name `3d_models/emblem/`.
- [x] 1.2 Add a Pages sync that copies `3d_models/emblem/EmblemBlank.stl` to a gitignored `web/customise/emblem/` path, watch `3d_models/emblem/**` in `.github/workflows/pages.yml`, and fail the deploy if the copied STL is missing. Verify the sync script writes a non-empty file and `.gitignore` covers the generated copy.
- [x] 1.3 Document the blank path and CERN coverage in `3d_models/README.md` or the emblem editor note used by the site. Verify the doc names `EmblemBlank.stl` and does not list it as a stock Print part.

## 2. Geometry pipeline

- [x] 2.1 Vendor the chosen solid library under `web/vendor/` with a pin in `web/vendor/VERSIONS.txt` and `web/vendor/README.md`. Verify the page can import it with no CDN URL.
- [x] 2.2 Implement blank load plus the baked `PRINT_LAYOUT/AiEmblem` transform from design.md, then level the wings on the bed. Verify a Node or browser check that transformed blank Z is 0–3 mm, wings are horizontal, and wing span matches stock `AiEmblem.stl` within 0.2 mm.
- [x] 2.3 Parse filled SVG paths, default-fit into the 23 mm gear square, apply scale and pan, and clip to the outer gear outline including teeth. Verify fixtures: default fit stays in the 23 mm square before clip; overflow past the gear is removed; wings receive no logo.
- [x] 2.4 Add island bridges 1 mm wide and 1 mm tall at the bottom, with a second opposite bridge when it fits, and reject unrepaired features thinner than 1 mm. Verify a disconnected-island fixture gains that opposite pair to the ring, and a hairline fixture blocks download.
- [x] 2.5 Extrude the kept logo 0–4.5 mm, union with the blank, and export binary `Emblem.stl`. Verify the result is one solid, holes stay open, and logo Z max is 4.5 mm.

## 3. Editor page

- [x] 3.1 Add `web/customise/emblem/index.html` and editor JS/CSS: upload, scale, pan, status, 3D preview, STL download, no rotation control, no 3MF control. Verify the HTML has one `h1`, import maps, and the controls named in the spec.
- [x] 3.2 Keep the SVG in the browser, show errors for bad files and a missing blank, and keep download off until the solid is valid. Verify a bad file and a failed blank load leave the page usable and do not download.
- [x] 3.3 Meet web a11y on this page: labelled controls, keyboard scale and pan, reduced-motion starts the preview still, status text for errors. Verify keyboard can change scale and pan. Preview auto-rotates until a drag, then coasts with decaying inertia and has no pause control.
- [x] 3.4 Add the Customise hub tile, `data-page="emblem"` in `web/js/site-header.js`, and `/customise/emblem/` in `web/sitemap.xml`. Verify `node scripts/web/check-sitemap.js` exits 0 and the hub tile links to the editor.
- [x] 3.5 Update `web/privacy/index.html` only if the editor adds a host, cookie, or storage key. Verify the notice still matches the page if unchanged, or the `Updated` line if it changed.

## 4. Integration checks

- [x] 4.1 Serve `web/` locally after running the blank sync. In a browser, desktop and a narrow viewport: load a filled SVG, confirm default fit, clip, 4.5 mm preview, bridge on a split mark, blocked download on a thin mark, and `Emblem.stl` download. Verify the Network panel shows no SVG upload.
- [x] 4.2 Confirm stock Print still lists `AiEmblem` and `/build/print/` is unchanged. Verify `web/build/print/parts.json` still contains `AiEmblem` and the print page still offers the stock files.
