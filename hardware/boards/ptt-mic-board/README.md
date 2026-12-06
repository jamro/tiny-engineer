# ptt-mic-board

PTT button and I2S mic breakout for the Tiny Engineer desk robot.

- **Status:** in review
- **KiCad:** 10
- **Interfaces:** J1 and J2, 1x03 sockets (external I2S mic). J3, 1x06 socket (cable to main-control-board **J4**). SWe1 pushbutton. Signal nets `/PTT`, `/LRC`, `/BCLK`, `/SD`. Power `+3.3V` and `GND`.
- **Assumptions:** 3.3 V logic only. Net classes match main-control-board values for this board: `Default` (signals), `GND`, `Power3V3` (`+3.3V`). No 5 V or USB on this board. No MEMS mic on the PCB — plug a 3.3 V I2S mic module into J1+J2.
- **Built:** not manufactured
- **Tested:** not tested (KiCad ERC/DRC/`expected-nets` only; no physical board yet)

## Pin map — J3 ↔ main-control-board J4

J3 is a 1×06 header. Main board **J4** is 12-pin; wire only the nets below (not a 1:1 ribbon). Firmware defaults: `mic_data_pin` = **GP6**, `mic_ptt_pin` = **GP7** ([pinout.md](../../../docs/hardware/pinout.md)).

| J3 | Net | → J4 | J4 net |
| --- | --- | --- | --- |
| 1 | `+3.3V` | 7 | `+3.3V` |
| 2 | `GND` | 3 or 5 | `GND` |
| 3 | `/PTT` | 10 | `GP7` (default PTT) |
| 4 | `/SD` | 12 | `GP6` (default mic data) |
| 5 | `/BCLK` | 9 | `I2S BCLK` |
| 6 | `/LRC` | 11 | `I2S LRC` |

Do not wire J4 pins 1 (`SERVO_5V`), 2, 4, 6, or 8 for this board. PTT is active-low to `GND` via SWe1; firmware uses internal pull-up.

## Pin map — external I2S mic on J1 / J2

Mic module needs both sockets (clocks on J1, power + data on J2).

| Connector | Pin | Net | Typical mic pad |
| --- | --- | --- | --- |
| J1 | 1 | `GND` | GND |
| J1 | 2 | `/LRC` | WS / LRCLK / L/R |
| J1 | 3 | `/BCLK` | SCK / BCLK |
| J2 | 1 | `GND` | GND |
| J2 | 2 | `+3.3V` | VDD / 3V3 |
| J2 | 3 | `/SD` | SD / DOUT / DATA |

Select a 3.3 V I2S MEMS mic (e.g. INMP441-class). Leave SEL/L-R as the module datasheet requires for mono.
