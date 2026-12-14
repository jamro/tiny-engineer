# Proposal

## Why

Some `PRINT_LAYOUT` children do not depend on servo dimensions. The Parts Exporter always applies a servo preset and writes under `{servo_id}/`, so a servo-agnostic part is exported once per preset or not at all. A generic pass should write the open design once, without changing servo parameters.

## What Changes

- Add a `generic` checkbox to the Parts Exporter **Servos** group. It is off by default. Existing servo presets stay on by default.
- When `generic` is checked, export the selected parts from the open design without applying a servo preset. Write them under `all/3mf`, `all/stl`, and `all/step` for the formats that are checked. Do not write `all/README.md`.
- `generic` may be used alone or together with servo presets. Together, export `all/` first from the design as opened, then each checked servo as today (apply preset, write `{servo_id}/` files, write that servo's README).
- A run with only `generic` checked is valid. A run still needs at least one part and at least one format.
- Update the Parts Exporter section of `docs/3d/parametric-design.md` so it describes the checkbox, the `all/` layout, and the missing README.

No change to `servos.json`, the Servo Configurator, or the shipped `3d_models/parts/{servo_id}/` tree.

## Capabilities

### New Capabilities

- `parts-exporter`: Fusion Parts Exporter dialog and export layout for `PRINT_LAYOUT` children, including servo presets and the generic `all/` pass.

### Modified Capabilities

- None. `assembly-viewer` consumes the published SG90 model and does not define exporter behavior.

## Impact

- `3d_models/fusion/TinyEngineerTools/parts_exporter.py` — dialog checkbox, validation, and export loop.
- `docs/3d/parametric-design.md` — Parts Exporter section.
- Out of scope: resetting parameters to a neutral preset, a README under `all/`, renaming existing servo folders, and changing `docs/3d/adding-parts.md` (stock parts still export for every supported servo).
