# Magnetic hats

Swap the stock head cover for a magnetic mount, then snap a hat on and off. The set is a top hat, a Santa hat, and a miner helmet. Print one hat or all three — they share the same mount.

![Magnetic hats](magnetic_hats_preview.jpg)

`MagneticHat` replaces the stock `Hat`. Print it from the servo folder that matches the servos you bought (`sg90`, `fs0307`, `es9051`, or `hd1370a`) — the same choice as the rest of the robot ([which servo](../../docs/shopping.md)). The hats do not depend on the servo. They live in [`3d_models/parts/all/`](3d_models/parts/all/).

Fusion source: [`3d_models/cad/TinyEngineerMagneticHats.f3d`](3d_models/cad/TinyEngineerMagneticHats.f3d).

Close the head the same way as the stock build: [assembly §1](../../docs/3d/assembly.md#1-head--oled-and-servo) and [§2](../../docs/3d/assembly.md#2-hat).

## Parts

| Part | Role | Where |
| --- | --- | --- |
| `MagneticHat` | Head cover with two magnet pockets. Replaces stock `Hat`. | `3d_models/parts/{servo_id}/` |
| `TopHat_Base` | Top-hat crown and brim | `3d_models/parts/all/` |
| `TopHat_Strap` | Band around the crown | `3d_models/parts/all/` |
| `SantaHat_Base` | Santa hat body | `3d_models/parts/all/` |
| `SantaHat_Trim` | Brim | `3d_models/parts/all/` |
| `MinerHelmet_Base` | Helmet shell | `3d_models/parts/all/` |
| `MinerHelmet_Light` | Lamp on the brim | `3d_models/parts/all/` |

## Hats

Each hat is two prints so the accent can be a second color. Fit the accent onto the base. A drop of glue holds it if the fit is loose.

### Top hat

Crown and brim, with a band around the base of the crown.

![Top hat](magnetic_top_hat_preview.png)

`TopHat_Base` is the crown and brim. `TopHat_Strap` is the band.

### Santa hat

Cap with a separate brim.

![Santa hat](magnetic_santa_hat_preview.png)

`SantaHat_Base` is the cap. `SantaHat_Trim` is the brim.

### Miner helmet

Helmet with a lamp on the brim.

![Miner helmet](magnetic_miner_helmet_preview.png)

`MinerHelmet_Base` is the shell. `MinerHelmet_Light` is the lamp.

## Shopping list

| Item | Qty | Notes |
| --- | --- | --- |
| Neodymium disc magnet, Ø5 mm × 3 mm | 2 | Press into `MagneticHat`. One pair serves every hat |
| Steel M2 screw, pan or button head | 2 per hat | The magnet has to grab the screw. Many stainless screws will not stick |

The two screws that close the head stay the stock pair (M2×8 mm works). See [assembly §2](../../docs/3d/assembly.md#2-hat).

## Assembly

1. Print `MagneticHat` from your servo folder, and print the hat parts you want from [`3d_models/parts/all/`](3d_models/parts/all/) (`3mf` or `stl`).
2. Build the head as usual ([assembly §1](../../docs/3d/assembly.md#1-head--oled-and-servo)): servo and OLED in `Head`, cables clipped on the back.
3. Press the two magnets into the pockets on the **inside** of `MagneticHat` — the face that sits against the head. Do this before you screw the cover on. Once `MagneticHat` is fastened, the pockets are closed in. Seat the magnets flush so the hat can sit flat. The pockets are a little larger than Ø5 mm; add a drop of glue if a magnet rattles.
4. Place `MagneticHat` on `Head` instead of the stock `Hat`. Fasten with two M2 screws (M2×8 mm works). Do not overtighten. Same step as [assembly §2](../../docs/3d/assembly.md#2-hat).
5. Fit each accent onto its base: `TopHat_Strap`, `SantaHat_Trim`, or `MinerHelmet_Light`.
6. Drive a steel M2 screw into each of the two holes in the underside of the hat. The holes use the same spacing as the magnets in `MagneticHat`. Pick a length that seats in the recess and does not poke through the outside of the hat. Test-fit.
7. Set the hat on the head. The magnets pull on the screws, so the hat snaps on and lifts off. Swap hats the same way.

CAD under `3d_models/` is [CERN-OHL-S-2.0](../../3d_models/LICENSE). This file is [MIT](../../LICENSE).
