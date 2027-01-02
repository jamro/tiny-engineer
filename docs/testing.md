# Tests

Host checks. These commands do not flash the board. GitHub Actions on `main` and PRs runs these same commands (firmware, packages, and PCB). On-device hardware: [hardware/testing.md](hardware/testing.md).

## Firmware

Unity on the host. Compiles `src/settings/validate.cpp` plus header-only helpers such as [`include/servos.h`](../include/servos.h).

```bash
pio test -e native
python3 scripts/test_audio_pack.py
```

`pio run` builds firmware. Native tests are **`pio test -e native`**, not `pio run -e native`. `scripts/test_audio_pack.py` checks the stock WAV copy and mod overlay (no PlatformIO, no hardware). On GitHub Actions the firmware job also runs `pio run -t buildfs` and uploads `bootloader.bin`, `partitions.bin`, `firmware.bin`, and `littlefs.bin` as the `firmware-<sha>` artifact.

## OLED expressions

The optional [expression library](../lib/TinyEngineerExpressions/README.md) has deterministic asset checks and native renderer tests. These checks require Node 18+ and PlatformIO; they do not access hardware. On the robot, enable those faces with Config / `eyes_style=kaomoji` (default remains `classic`).

Adding a procedural `eyes_style` (not only kaomoji assets): keep the OLED `draw` cheap so welcome/attention audio does not underrun — [Keep audio fed](../src/display/eyes/styles/README.md#keep-audio-fed-i2s-underrun).

```bash
node scripts/expressions/generate.js --check
node scripts/expressions/test-assets.js
pio test -e native
pio run -e expression-demo
pio run -e pcba-test
python3 scripts/test_pcba_test.py
node scripts/test_pcba_web.mjs
```

The `expression-demo` environment builds a separate OLED-only application without changing the default robot build. `pcba-test` builds the PCBA session the same way. Bench steps: [hardware/pcba-test.md](hardware/pcba-test.md). For a later expression-demo bench test, follow the [wiring and upload notes](../lib/TinyEngineerExpressions/README.md#standalone-oled-demo), leave the separate servo supply off, and observe all 16 faces through a complete 48-second cycle. Report physical display results separately from host tests and compilation.

## Web UI

The control panel in [`ui/`](../ui/) (TypeScript and Preact) is type-checked with `tsc` and linted with ESLint, [Stylelint](https://stylelint.io/) (`stylelint-config-standard`) and Prettier. Node 20.19+ on 20.x, or 22.12+.

```bash
npm ci --prefix ui
npm run lint --prefix ui
npm test --prefix ui
npm run format --prefix ui   # apply Prettier
```

`npm test` runs [Vitest](https://vitest.dev/) in jsdom: each test renders the app with [Testing Library](https://testing-library.com/docs/preact-testing-library/intro/) and drives it against a fake robot that stubs `fetch` and records requests ([`ui/test/robot.tsx`](../ui/test/robot.tsx)). The tests cover the auth gate, config saving and access-token handling, the staged WiFi network list, the servo page range hint, and the setup wizard (servos hub, skip/assembly/guided calibration, what each step saves, LED order validation).

## Public site

`web/community/builds.json` stays in step with the homepage hero, the `noindex` tag on `web/gallery/community/index.html`, and `COMMUNITY_PUBLISHED` in `web/js/site-header.js`. Builds stay sorted by `publishedAt`, newest first. Placeholder entries must keep sample copy and SVG images. After editing `builds.json`, write the card WebP and regenerate the static list in `web/gallery/community/index.html`. Each cover card uses a WebP at most 960 px wide. A wider JPEG stays in `srcset`. The check fails when the WebP or the HTML is stale. CI runs the check only. The homepage carousel uses the same WebP. `/community/` redirects to `/gallery/community/` and is `noindex`.

The shop list visitors read is `web/build/shop/index.html`. `web/build/shop/cart.json` is the structured copy. The check fails when a label, quantity, or servo option in the HTML drifts from that JSON. CI runs the check only.

`web/sitemap.xml` lists each content page: an `index.html` without a meta refresh and without `noindex`. `web/robots.txt` allows every path and points at that sitemap. A redirect stub keeps its URL and carries `noindex`. `web/404.html` is the missing-page document: `noindex`, no canonical, and absent from the sitemap. The check fails when a page is missing, a stub is listed, a stub lacks `noindex`, the 404 page drifts from that, or `Disallow` appears.

Canonical, Open Graph, and Twitter tags on those content pages are generated from the page `<title>` and `meta name="description"`. After editing either, regenerate the block. The check fails when it is stale. CI runs the check only.

The FAQ JSON-LD in `web/docs/faq/index.html` is generated from the visible questions, answers, and `<time datetime>`. After editing any of those, regenerate the block. The check fails when it is stale, a question has no `id`, or two questions share an `id`. CI runs the check only.

The site footer markup is generated into each `<footer class="site-footer">`. `web/js/site-footer.js` only marks the current Privacy link. After a footer wording change, regenerate. The check fails when a footer is stale or the script replaces the markup.

```bash
node scripts/web/make-card-images.js
node scripts/web/render-community-page.js
node scripts/web/check-community-builds.js
node scripts/web/check-shop-cart.js
node scripts/web/render-gallery-page.js
node scripts/web/check-gallery.js
node scripts/web/check-sitemap.js
node scripts/web/render-social-meta.js
node scripts/web/check-social-meta.js
node scripts/web/render-faq-schema.js
node scripts/web/check-faq-schema.js
node scripts/web/render-site-footer.js
node scripts/web/check-site-footer.js
```

`web/gallery/photos.json` lists originals under `web/media/gallery/` and a JPEG thumb under `web/media/gallery-thumbs/`. Each `src` is a jpeg, png, or webp in that folder. `width` and `height`, when set, match the original. `thumb`, `thumbWidth`, and `thumbHeight` are required and match the thumb, which is 5:4 and no larger than 1200×960 or the original. The grid in `web/gallery/index.html` is generated from that JSON. Each card also has a WebP at most 960 px wide, written by `node scripts/web/make-card-images.js`. The grid `src` is that WebP. A wider JPEG stays in `srcset`. After editing the JSON, regenerate the WebP and the page. The check fails when either is stale. CI runs the check only. The lightbox serves the original as stored.

## API docs

The REST, WebSocket, serial, and CLI references are generated. `scripts/docs` needs `marked` and `yaml`. Install once, then regenerate or check that the committed pages match the sources. CI runs the check only.

```bash
npm ci --prefix scripts/docs
node scripts/docs/render-api.js
node scripts/docs/render-api.js --check
node --test scripts/docs/cli-doc.test.js scripts/docs/rest-doc.test.js
```

## Packages

Node 18+. No robot.

```bash
node scripts/integrations/sync-maps.js --check
npm test --prefix packages/tiny-engineer-cli
npm test --prefix packages/tiny-engineer-cursor
npm test --prefix packages/tiny-engineer-antigravity
npm test --prefix packages/tiny-engineer-claude-code
```

Hook maps are edited under `packages/tiny-engineer-cli/src/integrations/<id>/map.js`. `sync-maps.js` copies them into the deprecated standalone packages. `--check` fails when a copy was edited by hand or the source changed without a sync.

## 3D assembly model

Python 3.13 with [`scripts/assembly/requirements.txt`](../scripts/assembly/requirements.txt), and Node 18+. Reads the Fusion design, checks every part's placement against its exported STL, and packs the SG90 GLB. Then checks the viewer's build steps on the meshes: no part may pass through another while it moves in, and no two parts may sit inside each other when assembled. CI job `assembly`. Details: [3d/assembly-viewer.md](3d/assembly-viewer.md#clipping-check).

```bash
python3 scripts/assembly/test_assembly.py
node scripts/assembly/test_build_glb.mjs
node scripts/assembly/test_viewer.mjs
node scripts/assembly/test_clipping.mjs
python3 scripts/assembly/test_fasteners.py
python3 scripts/assembly/test_boards.py
python3 scripts/assembly/extract.py --preset sg90 --out artifacts/assembly/sg90
python3 scripts/assembly/fasteners.py artifacts/assembly/sg90/assembly.json
node scripts/assembly/build_glb.mjs artifacts/assembly/sg90/assembly.json artifacts/assembly/sg90.glb
node scripts/assembly/check_clipping.mjs artifacts/assembly/sg90/assembly.json web/build/assembly/steps.json
```

`scripts/assembly/build.sh` runs the extraction, places the M2 screws and nuts (`fasteners.py`, which fails when a line of `fasteners.json` finds another count), the step and clipping checks, and the SG90 GLB build.

## PCB

KiCad 10 (`kicad-cli`). Stdlib Python only — no pip packages. ERC (errors), DRC (errors + schematic parity), and `expected-nets.yml` for every board under `hardware/boards/`.

```bash
python3 scripts/check_pcb.py
```

Optional: `python3 scripts/check_pcb.py main-control-board --report-dir artifacts/pcb`. Details: [pcb.md](pcb.md). On-device hardware: [hardware/testing.md](hardware/testing.md).