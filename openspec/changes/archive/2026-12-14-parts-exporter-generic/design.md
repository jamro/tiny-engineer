# Design

## Context

`3d_models/fusion/TinyEngineerTools/parts_exporter.py` builds the Servos group by walking `servo._load_servos()`. `_export_parts` requires at least one checked preset, snapshots user parameters, then for each preset calls `servo._apply_servo`, `_export_dirs(folder, servo_id, ...)`, and `_write_servo_readme`. Visibility is prepared once. Parameters and visibility are restored in `finally`.

See proposal.md for why. Behavior contract: `specs/parts-exporter/spec.md`.

## Goals / Non-Goals

**Goals:**

- One extra checkbox and one extra pass in the existing export loop.
- Reuse `_export_dirs`, format writers, visibility prep, and the parameter snapshot.

**Non-Goals:**

- A second Fusion command, a `servos.json` entry, or changes to `servo.py`.
- A neutral parameter set. Generic uses the open design.
- Automated tests. The add-in runs inside Fusion.

## Decisions

### 1. Checkbox, not a preset

Add `export_generic` as a `BoolValueCommandInput` labeled `generic` at the top of the Servos group, default `False`. Keep it out of `servo_checks`.

A fake `servos.json` row would need `servo_id` and would go through `_apply_servo`. Generic has no parameters to apply.

Alternative: a separate Formats-style group. Rejected. The user asked for it on the servo list.

### 2. Folder name `all`, no README

Pass `all` through the existing `_export_dirs`. Do not call `_write_servo_readme` on that pass. Subfolders stay `3mf/`, `stl/`, `step/`.

`all` is reserved. If a checked preset's sanitized `servo_id` is `all`, skip that preset and record an error instead of writing into the generic tree. None of `fs0307`, `sg90`, `hd1370a`, or `es9051` collide today.

### 3. Generic pass before any apply

Take the parameter snapshot once, as today. If `generic` is checked, run the part loop immediately, with no `_apply_servo`. Then run the existing preset loop. Restore once in `finally`.

That order is what makes `all/` match the design at the start of the run. Restoring before the generic pass is unnecessary because generic does not write parameters.

Progress steps are `(generic ? 1 : 0) + checked presets`, times selected parts. Progress and error prefixes use `all`.

### 4. Validation

Replace "at least one servo" with "at least one preset or `generic`". Part and format checks stay. Opening the dialog still requires `PRINT_LAYOUT` children and a non-empty `servos.json`.

### 5. Docs

Update only the Parts Exporter section of `docs/3d/parametric-design.md`: checkbox default, `all/` paths, no README, combined order. Leave `docs/3d/adding-parts.md` on the stock "export every servo" workflow.

## Risks / Trade-offs

- [Generic captures whatever preset is already applied in the open design] → Document that. Do not reset parameters.
- [A future `servo_id` of `all` shares the generic folder] → Skip that preset with an error.
- [No Fusion test harness] → Manual check in the add-in after reload. `pio run` does not apply; this is not firmware.

## Migration Plan

Reload the add-in in Fusion (Shift+S, stop, run). No file migration. Rollback is reverting `parts_exporter.py` and the doc section.
