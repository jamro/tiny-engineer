# Tasks

## 1. Dialog and validation

- [x] 1.1 Add `export_generic` (`BoolValueCommandInput`, label `generic`, default off) as the first control in the Servos group in `parts_exporter.py`, and leave each `servos.json` preset checkbox default on. Verify the input is not appended to `servo_checks`, the default argument is false, and preset defaults stay true.
- [x] 1.2 Accept a run when `generic` is on and every preset is off, and refuse a run when `generic` is off and every preset is off, with a message that asks for at least one servo or `generic`. Keep the existing part and format refusals, and keep the dialog closed when `servos.json` is empty. Verify by reading the guards in `_export_parts` and `CommandCreatedHandler`.

## 2. Generic export pass

- [x] 2.1 Before the preset loop, and only when `generic` is checked, export selected parts with no `_apply_servo` through `_export_dirs` using folder name `all`, and do not call `_write_servo_readme` for that pass. Keep the single parameter snapshot and the `finally` restore. Verify the generic part loop appears before `_apply_servo`, and that a preset whose sanitized `servo_id` is `all` is skipped with an error instead of sharing that folder.
- [x] 2.2 Count the generic pass in the progress total, and prefix generic progress and errors with `all`. Verify `total_steps` adds one part-set when `generic` is on, and preset exports still write `{servo_id}/README.md`.
- [x] 2.3 Update the Parts Exporter section of `docs/3d/parametric-design.md` so it states `generic` defaults off, presets stay default on, `all/3mf|stl|step` is written from the open design with no README, and a combined run writes `all/` before each preset folder. Verify the section no longer says every checkbox starts on, and that `docs/3d/adding-parts.md` is unchanged.

## 3. Manual check

- [x] 3.1 Reload TinyEngineer Tools in Fusion and run three exports of one part: `generic` only (files under `all/`, no `all/README.md`, parameters unchanged), one preset only (`{servo_id}/` plus README), and both (`all/` written first, then the preset folder). Verify cancel still restores visibility and parameters. If Fusion is not available, record that and leave this task open.
