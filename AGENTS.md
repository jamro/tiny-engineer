# CLAUDE.md

Tool-agnostic brief for coding agents working **on this repository**.

Driving the robot from an IDE or script is a separate concern — use [docs/integration.md](docs/integration.md) and [docs/api.md](docs/api.md) (`POST /anim`). This file is about changing firmware, packages, docs, CAD, and PCB.

## Project

Tiny Engineer is an open-source ESP32-C3 Wi-Fi desk robot: 3D-printed mechanics, REST-controlled animations, and Node packages that map agent hooks to poses.

| Path | Role |
| --- | --- |
| `src/`, `include/`, `lib/`, `data/` | Firmware (PlatformIO) |
| `ui/` | Web control panel (Vite, TypeScript, Preact); `pio run` builds it into one minified page and embeds it gzipped in the firmware |
| `packages/` | HTTP / hook CLIs (Claude Code, Cursor, Codex, Antigravity, …) — scope `integrations` |
| `skills/` | Agent skills shared by Claude Code, Cursor and Antigravity — scope `integrations` |
| `.claude-plugin/` | Claude Code plugin marketplace; the `tiny-engineer` plugin ships `skills/` plus inline Claude Code hooks — scope `integrations` |
| `3d_models/` | CAD and printables (CERN-OHL-S) |
| `mods/` | Optional mods; models under `mods/<name>/3d_models/` (CERN-OHL-S) |
| `hardware/` | KiCad boards (CERN-OHL-S) |
| `docs/` | Human docs; depth lives here |

Physical module: **Waveshare ESP32-C3-Zero**. PlatformIO `board = esp32-c3-devkitm-1` is the build target name.

## Commands

From the repo root (Node 18+ for packages, Node 20.19+ on 20.x or 22.12+ for `ui/` and therefore `pio run`). Host only — CI never flashes.

```bash
pio run
pio run -e expression-demo
pio test -e native
node scripts/expressions/generate.js --check
node scripts/expressions/test-assets.js
node scripts/integrations/sync-maps.js --check
npm ci --prefix scripts/docs
node scripts/docs/render-api.js --check
npm test --prefix packages/tiny-engineer-cli
npm test --prefix packages/tiny-engineer-cursor
npm test --prefix packages/tiny-engineer-antigravity
npm test --prefix packages/tiny-engineer-claude-code
npm run lint --prefix ui
npm test --prefix ui
python3 scripts/check_pcb.py
python3 scripts/assembly/test_assembly.py
python3 scripts/assembly/test_fasteners.py
python3 scripts/assembly/test_boards.py
node scripts/assembly/test_build_glb.mjs
node scripts/assembly/test_viewer.mjs
node scripts/assembly/test_clipping.mjs
```

`pio test -e native` is not `pio run -e native`. PCB checks need KiCad 10 (`python3 scripts/check_pcb.py`). The 3D assembly model needs Python 3.13 and `scripts/assembly/requirements.txt` ([docs/3d/assembly-viewer.md](docs/3d/assembly-viewer.md)). Details: [docs/testing.md](docs/testing.md).

Do **not** flash (`pio run -t upload`, `-t uploadfs`, `pio run -e ota -t upload`, `-t ota`, or `-t otafs`) unless the user asks.

## After significant changes

Significant: logic, types, APIs, headers, firmware under `src/` / `include/` / `lib/`, or `platformio.ini`.

- Run `pio run` and fix failures before considering the work done.
- Skip compile for comments-only, docs-only, or tiny formatting.

## HTTP API sync

When adding, removing, or changing method, path, or query params of any HTTP route, update in the **same** change:

1. **API reference** — REST fields/params/statuses live in [`docs/api/openapi.yaml`](docs/api/openapi.yaml); WebSocket channels/messages in [`docs/api/asyncapi.yaml`](docs/api/asyncapi.yaml); USB serial framing/ops in [`docs/api/serial/protocol.yml`](docs/api/serial/protocol.yml); CLI help in [`packages/tiny-engineer-cli/src/help/`](packages/tiny-engineer-cli/src/help/) with essays under [`docs/api/cli/`](docs/api/cli/). Fragments under [`docs/api/rest/ops/`](docs/api/rest/ops/), [`docs/api/websocket/`](docs/api/websocket/), [`docs/api/serial/`](docs/api/serial/), and [`docs/api/cli/`](docs/api/cli/) are essays only (CLI flags come from the help modules). List each documented REST `operationId` in a section of [`docs/api/rest/doc.yml`](docs/api/rest/doc.yml); rendering fails when one is missing. Operations with `x-doc: false` stay off that list. [`docs/api/rest.md`](docs/api/rest.md), [`docs/api/websocket.md`](docs/api/websocket.md), [`docs/api/serial.md`](docs/api/serial.md), [`docs/api/cli.md`](docs/api/cli.md), and the matching [`web/docs/api/`](web/docs/api/) pages are generated; run `npm ci --prefix scripts/docs` once, then `node scripts/docs/render-api.js`, and do not edit them by hand (map: [`docs/api.md`](docs/api.md); legacy serial map: [`docs/serial.md`](docs/serial.md))
2. **Summaries** — if the endpoint list, params, or boot URLs changed: [`README.md`](README.md) and [`docs/hardware/testing.md`](docs/hardware/testing.md)
3. **Route table** — add the route to `kRoutes` in [`src/http/routes.cpp`](src/http/routes.cpp) with its access rule. 404 and 405 answers come from that table

## Commits

Format: `type(scope): summary` (imperative, lowercase type, no trailing period; PR title same).

Scopes: `firmware`, `http`, `settings`, `anim`, `servos`, `wifi`, `integrations`, `cad`, `mods`, `pcb`, `docs`, `scripts`, `ci`.  
`integrations` = anything under `packages/`, `skills/` or `.claude-plugin/`. Do not add a new scope per package.  
`mods` = anything under `mods/`. Name the mod in the summary. Do not add a new scope per mod.

Breaking rules, SemVer mapping, and examples: [CONTRIBUTING.md](CONTRIBUTING.md).

## By change type (short)

- **Firmware** — `pio run`; also `pio test -e native` when touching settings validation. Pin changes update `include/pins.h` **and** `docs/hardware/` together.
- **Settings** — layer checklist in [docs/settings.md](docs/settings.md). Never log raw `access_token`.
- **HTTP routes** — add the route to `kRoutes` in `src/http/routes.cpp` with its `Access` level; `Refusal::check` enforces it. Routes with fields read a JSON body through `readJsonBody`; only `POST /anim` (`name`) and `/play` take other input, because the agent packages depend on them.
- **Web UI** — Preact + TypeScript in `ui/src`, plain `preact` / `preact/hooks` imports (no compat). One component per file; shared components in `ui/src/components`, helpers in `ui/src/lib`. `npm run lint --prefix ui` runs `tsc` and type-checked ESLint, which forbids `.then` / `.catch` chains (use try/catch). Keep markup and class names when refactoring: the CSS styles them by class and id.
- **Integrations** — add/extend package tests; prefer short timeouts and ignore network errors so a missing robot does not stall the agent.
- **CAD** — edit `.f3d` **and** export affected `3mf`. Save the `.f3d` at the SG90 preset: CI checks the assembly model against `parts/sg90/` ([docs/3d/assembly-viewer.md](docs/3d/assembly-viewer.md)). CERN-OHL-S. Do not swap `AiEmblem.3mf` as branding. New parts: [docs/3d/adding-parts.md](docs/3d/adding-parts.md).
- **Mods** — optional add-ons under `mods/<mod_name>/`. Models live in `3d_models/{cad,parts}/`. Commit `type(mods)` and name the mod in the summary. `feat(mods)` / `fix(mods)` do not version stock CAD. See [mods/README.md](mods/README.md).
- **PCB** — [docs/pcb.md](docs/pcb.md) checklist + KiCad review rules below. Run `python3 scripts/check_pcb.py` (KiCad 10). New board paths need `REUSE.toml`. CERN-OHL-S.
- **Motion** — poses −1..1 mapped to saved min/max; see [docs/robot-movement.md](docs/robot-movement.md). Do not widen NVS servo clamps without testing on a real robot.
- **OLED eye styles** — add/register under [`src/display/eyes/styles/`](src/display/eyes/styles/README.md). Keep `draw` cheap so I2S audio does not underrun (slow/gappy speech, clipped welcome); see **Keep audio fed** in that README.
- **Secrets** — no `.env`, tokens, or Wi-Fi passwords in logs or screenshots.
- **Code quality** — maintainability over speed; do not weaken quality gates. Rules: [docs/code-quality.md](docs/code-quality.md).

## KiCad / PCB review

Truth order (do not skip ahead for connectivity claims):

1. `kicad-cli` netlist export
2. ERC / DRC
3. board `expected-nets.yml` (compare to netlist)
4. [`docs/hardware/pinout.md`](docs/hardware/pinout.md) / [`include/pins.h`](include/pins.h)
5. board `README.md`

**Forbidden:** infer nets from `.kicad_sch` / `.kicad_pcb` X/Y, geometry, or coordinate heuristics.

**Required:** netlist ↔ `expected-nets.yml` comparison for connectivity. No `kicad-cli` → say so and **skip** connectivity claims (layout/docs review only).

Contribute/review process: [docs/pcb.md](docs/pcb.md). `expected-nets.yml`: [docs/pcb.md#expected-netsyml](docs/pcb.md#expected-netsyml).

## Bench safety

- Supply **5 V / ≥ 2 A**. Never power servos from the ESP32 3.3 V LDO.
- PCA9685 **VCC** = 3.3 V logic; **V+** = 5 V servo rail. Do not short them.
- Leave the C3-Zero ceramic antenna clear of metal and dense plastic.

## Read next

| Topic | Doc |
| --- | --- |
| API (REST, WebSocket, serial, CLI) | [docs/api.md](docs/api.md) |
| Drive robot from any IDE | [docs/integration.md](docs/integration.md) |
| Settings layers | [docs/settings.md](docs/settings.md) |
| Servo axes / ranges | [docs/robot-movement.md](docs/robot-movement.md) |
| OLED eye styles / audio underrun | [src/display/eyes/styles/README.md](src/display/eyes/styles/README.md#keep-audio-fed-i2s-underrun) |
| Tests | [docs/testing.md](docs/testing.md) |
| Code quality / technical debt | [docs/code-quality.md](docs/code-quality.md) |
| PCB / KiCad | [docs/pcb.md](docs/pcb.md) |
| Humans contributing | [CONTRIBUTING.md](CONTRIBUTING.md) |
| Docs index | [docs/README.md](docs/README.md) |
