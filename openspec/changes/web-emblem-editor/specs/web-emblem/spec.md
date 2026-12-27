# Spec Delta

## Purpose

Lets a builder pick a preset mark or upload an SVG and download a printable desk emblem that keeps the stock wings, gear, and screw holes.

## ADDED Requirements

### Requirement: Emblem editor page
The public site MUST serve the emblem editor at `/customise/emblem/`. The Customise hub MUST link to that page. The page MUST use the site visual system and MUST highlight Customise in the shared header.

#### Scenario: Open the editor
- **WHEN** a visitor opens `/customise/emblem/`
- **THEN** the page shows the emblem editor with preset marks, an SVG upload control, scale and position controls, a 3D preview, and an STL download control

#### Scenario: Hub tile
- **WHEN** a visitor opens `/customise/`
- **THEN** a tile navigates to `/customise/emblem/`

### Requirement: Local SVG stays in the browser
The editor MUST accept a user SVG file and MUST process it in the browser. The uploaded SVG MUST NOT be sent to a server. The editor MUST also offer these preset marks, each a filled SVG placed on the stock gear: Powered by Coffee, Chief Engineer, Code Commander, Tiny Industries, Bug Hunter, Tiny Rebel, Rubber Duck Division, High Voltage, Terminal Operator, Space Engineer, Git Pilot, and Clockwork. Each preset MUST store a default scale, left/right offset, and bottom/top offset. Those defaults MUST be: Powered by Coffee 100%, +1.8 mm, 0; Chief Engineer 85%, 0, 0; Code Commander 110%, 0, 0; Tiny Industries 105%, 0, 0; Bug Hunter 95%, 0, +1.0 mm; Tiny Rebel 90%, 0, −0.5 mm; Rubber Duck Division 95%, 0, −0.8 mm; High Voltage 100%, 0, 0; Terminal Operator 80%, 0, 0; Space Engineer 90%, −1.2 mm, −1.2 mm; Git Pilot 84%, +0.7 mm, −0.7 mm; Clockwork 100%, 0, 0. Choosing a preset MUST apply those defaults and MUST use the same scale, pan, clip, and printability rules as an upload. A missing, empty, or unreadable SVG MUST leave the page usable and MUST explain the failure.

#### Scenario: Valid SVG
- **WHEN** a visitor chooses a valid SVG with filled shapes
- **THEN** the editor loads that artwork without uploading it

#### Scenario: Preset mark
- **WHEN** a visitor chooses one of the preset marks
- **THEN** the editor loads that mark on the stock gear and keeps the stock wings

#### Scenario: Preset placement
- **WHEN** a visitor chooses a preset mark
- **THEN** scale, left/right, and bottom/top start at that mark's stored defaults: Powered by Coffee 100%, +1.8 mm, 0; Chief Engineer 85%, 0, 0; Code Commander 110%, 0, 0; Tiny Industries 105%, 0, 0; Bug Hunter 95%, 0, +1.0 mm; Tiny Rebel 90%, 0, −0.5 mm; Rubber Duck Division 95%, 0, −0.8 mm; High Voltage 100%, 0, 0; Terminal Operator 80%, 0, 0; Space Engineer 90%, −1.2 mm, −1.2 mm; Git Pilot 84%, +0.7 mm, −0.7 mm; Clockwork 100%, 0, 0

#### Scenario: Bad file
- **WHEN** a visitor chooses a file that is not a usable SVG
- **THEN** the editor reports the error and does not offer a custom STL download

### Requirement: Stock blank body
The editor MUST start from the published letterless blank derived from `3d_models/emblem/EmblemBlank.stl`. Wings, gear, and the two M2 holes MUST stay the stock blank geometry. The result MUST use the same print orientation as stock `AiEmblem`: back on the bed, millimetre units.

#### Scenario: Blank loads
- **WHEN** the editor page loads and the blank mesh is available
- **THEN** the preview shows the letterless emblem in print orientation, with wings and gear and without the stock AI letters

#### Scenario: Blank missing
- **WHEN** the blank mesh fails to load
- **THEN** the page reports the failure and does not offer a custom STL download

### Requirement: Default fit, scale, and pan
After a successful SVG load, the editor MUST fit the artwork by default into a 23 mm square centred on the gear. The visitor MUST be able to change scale and position. The editor MUST NOT provide SVG rotation.

#### Scenario: Default fit
- **WHEN** a visitor loads a valid SVG and does not change scale or position
- **THEN** the artwork is fitted into the 23 mm square on the gear

#### Scenario: Scale and pan
- **WHEN** a visitor changes scale or position
- **THEN** the preview updates to that scale and position

#### Scenario: No rotation control
- **WHEN** a visitor uses the editor
- **THEN** there is no control that rotates the SVG

### Requirement: Clip to the gear outline
The editor MUST discard SVG geometry that lies outside the outer edge of the gear, including the teeth. Wings MUST remain unchanged. SVG geometry MUST NOT be added onto the wings.

#### Scenario: Overflow past the gear
- **WHEN** scaled or panned artwork extends past the outer gear edge
- **THEN** the kept logo is clipped to that outer edge and the wings stay stock

#### Scenario: Artwork inside the gear
- **WHEN** the fitted artwork lies entirely inside the outer gear edge
- **THEN** the kept logo matches that artwork, including any overlap with the ring

### Requirement: Logo height
The kept SVG MUST become a solid logo 4.5 mm tall from the print bed. The gear ring is 3.0 mm tall, so the logo MUST stand 1.5 mm above the ring, matching the stock AI letters.

#### Scenario: Extruded logo
- **WHEN** a visitor builds a custom emblem from a valid SVG
- **THEN** the logo solid runs from the bed to 4.5 mm and the blank body is unchanged below the logo union

### Requirement: Printable solid
The downloadable mesh MUST be one connected solid that includes the blank and the kept logo. The minimum feature size MUST be 1 mm. When a kept logo island does not touch the gear ring, the editor MUST add bottom bridges, each 1 mm wide and 1 mm tall, connecting it to the ring or to another kept island that already connects to the ring. The island MUST get a second bridge on the opposite side when that bridge fits, so the island cannot hinge on one joint. If the result cannot meet those rules, the editor MUST refuse download and MUST say why.

#### Scenario: Island misses the ring
- **WHEN** a kept logo island does not touch the ring
- **THEN** the editor adds opposite bottom bridges 1 mm wide and 1 mm tall so that island joins the ring through the solid and cannot twist on a single joint

#### Scenario: Feature thinner than 1 mm
- **WHEN** a kept stroke or gap that must print is thinner than 1 mm and cannot be repaired
- **THEN** download stays unavailable and the page explains the 1 mm limit

#### Scenario: One piece
- **WHEN** download is offered
- **THEN** the STL is one connected solid with the stock holes still open

### Requirement: 3D preview
The editor MUST show a live 3D preview of the current emblem, including the blank and the current logo. If WebGL or mesh build fails, the page MUST stay usable and MUST show a non-crashing fallback. On open, the preview MUST auto-rotate. A pointer drag MUST stop that auto-rotation and, on release, MUST keep rotating with decaying inertia from the drag. The preview MUST NOT show a pause control. `prefers-reduced-motion: reduce` MUST start the preview still and MUST skip the inertial coast.

#### Scenario: Preview updates
- **WHEN** a visitor changes the SVG, scale, or position and a mesh can be built
- **THEN** the 3D preview shows the updated emblem

#### Scenario: Preview failure
- **WHEN** WebGL is unavailable or the preview mesh fails
- **THEN** the page still shows the error or fallback and does not crash

### Requirement: STL download
When the current emblem is a valid printable solid, the editor MUST offer a same-origin download of that mesh as `Emblem.stl`. The download MUST NOT require leaving the site. The editor MUST NOT offer a 3MF download.

#### Scenario: Download ready emblem
- **WHEN** a visitor activates download on a valid emblem
- **THEN** the browser saves `Emblem.stl` of the current solid

#### Scenario: Download blocked
- **WHEN** the current artwork cannot become a valid printable solid
- **THEN** the download control does not save a file

### Requirement: Published blank on Pages
The deployed site MUST publish the emblem blank at a same-origin URL used by `/customise/emblem/`. That file MUST NOT be required as committed bulk under `web/` in git; publish MAY copy it at Pages deploy time from `3d_models/emblem/`.

#### Scenario: Deployed blank resolves
- **WHEN** the Pages workflow has deployed successfully
- **THEN** the editor can load the blank from a same-origin URL
