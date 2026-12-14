# parts-exporter Specification

## Purpose

Exports selected `PRINT_LAYOUT` children from the Fusion Parts Exporter as 3MF, STL, and STEP, either for a servo preset or once as a servo-agnostic `all/` set.

## Requirements

### Requirement: Servo presets default on
The Servos group MUST list each preset from `servos.json` and MUST start each of those checkboxes on.

#### Scenario: Presets start checked
- **WHEN** the user opens Parts Exporter on a design whose `PRINT_LAYOUT` has children and `servos.json` has presets
- **THEN** every preset checkbox is on

### Requirement: Generic checkbox defaults off
The Servos group MUST include a checkbox labeled `generic`. It MUST start off. It MUST NOT come from `servos.json`.

#### Scenario: Generic starts unchecked
- **WHEN** the user opens Parts Exporter
- **THEN** `generic` is shown and is off

#### Scenario: Empty preset file
- **WHEN** `servos.json` has no presets
- **THEN** the dialog does not open and `generic` is not offered

### Requirement: Servo preset export
For each checked preset the exporter MUST apply that preset, then write each selected part in each checked format under `{folder}/{servo_id}/3mf`, `{folder}/{servo_id}/stl`, or `{folder}/{servo_id}/step`. It MUST write `{folder}/{servo_id}/README.md` listing that preset's parameters. An unchecked format MUST NOT be written.

#### Scenario: Checked formats and README
- **WHEN** the user exports one preset with `servo_id` `sg90`, one part, and 3MF, STL, and STEP checked
- **THEN** that part is written under `sg90/3mf`, `sg90/stl`, and `sg90/step`, and `sg90/README.md` lists that preset's parameters

#### Scenario: Unchecked format is skipped
- **WHEN** the user exports a preset with STL unchecked
- **THEN** that preset's folder has no `stl` file for the selected parts

### Requirement: Generic export
When `generic` is checked the exporter MUST write the selected parts in the checked formats under `{folder}/all/3mf`, `{folder}/all/stl`, or `{folder}/all/step` without applying a servo preset. It MUST NOT write `{folder}/all/README.md`. The geometry MUST be the open design as it was when the export started.

#### Scenario: Generic only
- **WHEN** `generic` is on, every preset is off, and the user exports at least one part and one format
- **THEN** those files are under `all/` for the checked formats, `all/README.md` is absent, and no preset from `servos.json` was applied before the write

### Requirement: Combined export order
When `generic` and one or more presets are checked, the exporter MUST write `all/` first from the design state at the start of the run, then apply and export each checked preset.

#### Scenario: Generic before presets
- **WHEN** `generic` and one preset are both checked
- **THEN** `all/` is written before that preset is applied, and that preset's `{servo_id}/` folder is also written

### Requirement: Export needs a target
The exporter MUST refuse to start when `generic` is off and every preset is off, when no part is checked, or when no format is checked. `generic` alone MUST be enough on the servo side.

#### Scenario: No servo and no generic
- **WHEN** the user confirms with `generic` off and every preset off
- **THEN** export does not write files and tells the user to select at least one servo or `generic`

#### Scenario: Generic alone is accepted
- **WHEN** `generic` is on, every preset is off, at least one part is on, and at least one format is on
- **THEN** the exporter asks for a folder and can write `all/`

### Requirement: Restore after export
After the run finishes or is cancelled, the exporter MUST restore `PRINT_LAYOUT` visibility and the design's servo parameters to the values from before the export started.

#### Scenario: Parameters return
- **WHEN** an export that applied a preset finishes or the user cancels it
- **THEN** servo parameters match the values from before the export started
