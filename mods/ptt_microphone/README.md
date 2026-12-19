# PTT microphone

Desk microphone with a push-to-talk button. Hold the button and the robot streams speech to the host. The speaker stays quiet for that hold.


![PTT microphone](ptt_microphone_preview.png)

The shell fits the [ptt-mic-board](../../hardware/boards/ptt-mic-board/README.md). That board has no microphone of its own. Audio needs a [DFRobot I2S Microphone Module](https://www.dfrobot.com/product-1954.html) (SEN0327) on the two 3-pin sockets. The switch on the board is the 6×6×5 mm tactile marked **PUSH-TO-TALK** (TS665CJ). The 6-pin edge socket cables to the **EXTENSIONS** header on the main control board. Its footprint is [`ptt_mic.pretty`](../../hardware/boards/ptt-mic-board/libraries/footprints/ptt_mic.pretty) (`PinSocket_1x06_P2.54mm_Horizontal_Edge`), shortened so the body sits flush with the board edge.

Sockets on the mic board are not numbered. Match the words printed beside the pins.

Fusion source: [`3d_models/cad/TinyEngineerMic.f3d`](3d_models/cad/TinyEngineerMic.f3d). Printables: [`3d_models/parts/all/`](3d_models/parts/all/).

| Part | Role |
| --- | --- |
| `Base` | Housing |
| `TopCover` | Top deck, round opening for the grille |
| `MicFront` | Grille, front |
| `MicBack` | Grille, back |
| `Ring` | Ring under the grille |
| `Button` | Cap over the push-to-talk switch |
| `Clamp` | Corner foot |

Open the Fusion file for how the pieces stack and how many `Clamp` feet to print.

## Shopping list

| Item | Qty | Notes |
| --- | --- | --- |
| [ptt-mic-board](../../hardware/boards/ptt-mic-board/README.md) | 1 | Two 3-pin sockets, one 6-pin edge socket, push-to-talk switch. 3.3 V only. No 5 V, no USB, no mic on the PCB |
| [DFRobot SEN0327](https://www.dfrobot.com/product-1954.html) | 1 | Plugs into both 3-pin sockets. Without it the board captures nothing |
| 6-wire lead, 2.54 mm | 1 | Edge socket to the main-board **EXTENSIONS** header. Not a 1:1 12-pin ribbon |

## Assembly

1. Print every part under [`3d_models/parts/all/`](3d_models/parts/all/) (`3mf` or `stl`).
2. Fit the printed parts the way [`TinyEngineerMic.f3d`](3d_models/cad/TinyEngineerMic.f3d) shows. Seat the board in `Base`. `Button` is the cap on the switch marked **PUSH-TO-TALK**. `MicFront` and `MicBack` form the grille; `Ring` sits under it. `Clamp` feet go on the corners. `TopCover` closes the housing. Route the edge-socket lead out the way the file shows.
3. Plug SEN0327 into **both** 3-pin sockets. One socket is printed `GND`, `VDD`, `SD`. The other is printed `L/R`, `WS`, `SCK`. Seat each module pad on the same word. The module pad **VCC** meets **VDD** on the board (3.3 V; the module accepts 1.8–3.3 V).

   | Board print | DFRobot pad |
   | --- | --- |
   | `GND` | GND |
   | `VDD` | VCC |
   | `SD` | SD |
   | `WS` | WS |
   | `SCK` | SCK |
   | `L/R` | L/R |

   The pin printed `L/R` is tied to GND on this board, so the plugged-in module already selects the left channel. Leave that pin as it sits in the socket.
4. Wire the 6-pin edge socket to the main control board header marked **EXTENSIONS**. That header is printed with signal names. Use the header under **EXTENSIONS**, not the one marked **I2C (EXT)**. Match name to name.

   | Mic board print | EXTENSIONS print |
   | --- | --- |
   | `3.3V` | `+3.3V` |
   | `GND` | `GND` |
   | `PTT` | `GP7` (default button) |
   | `SD` | `GP6` (default mic data) |
   | `BCLK` | `BCLK` |
   | `LRC` | `LRC` |

   Leave the servo **5 V** pin unconnected, and leave `GP8`, `GP9`, `GP20`, and `GP21` unconnected for this cable. The switch shorts `PTT` to `GND` while held. Firmware uses the internal pull-up. Header list: [pinout](../../docs/hardware/pinout.md#j4--12-pin-extension-conn_02x06_odd_even).
5. Open the Tiny Engineer web UI, go to **Extensions**, turn **Microphone** on, and save. Leave **Data pin** on **GP6** and **Button pin** on **GP7**. Those match the table above. Allowed pins are only 6, 7, 20, and 21, and the two values must differ. A different pair means moving the `SD` and `PTT` wires.

   The same save from the CLI, with the defaults already on the robot:

   ```bash
   npx -y tiny-engineer settings set --mic=true
   ```

## Use

Hold `Button`. The robot publishes `mic.down`, streams PCM, then publishes `mic.up` on release. There is no click, double-click, or long-click. The speaker takes no samples during the hold, and a clip cut off by the press does not resume.

PCM is not an HTTP route and not an event. It is `ws://<host>:81/mic` (22050 Hz, mono, signed 16-bit). Edges are `ws://<host>:81/events` with `source` `mic`. Save a WAV with:

```bash
npx -y tiny-engineer record take.wav
```

`--once` stops after the first `mic.up`. `-` writes raw samples to stdout.

CAD under `3d_models/` is [CERN-OHL-S-2.0](../../3d_models/LICENSE). This file is [MIT](../../LICENSE).
