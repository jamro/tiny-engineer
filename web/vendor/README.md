# Vendored browser libraries

Pinned copies served by GitHub Pages (no CDN).

| Package | Version | Path |
| --- | --- | --- |
| three | 0.186.0 | `three/` (`build/three.module.js` + `three.core.js` + used addons) |
| esp-web-tools | 10.4.0 | `esp-web-tools/` |
| manifold-3d | 4.0.0 | `manifold/` (`manifold.js` + `manifold.wasm`) |

Regenerate from the repo root:

```bash
./scripts/web/vendor-libs.sh
```

Override pins with `THREE_VER` / `EWT_VER` / `MANIFOLD_VER` if needed, then update HTML import maps only when the three major/API changes.
