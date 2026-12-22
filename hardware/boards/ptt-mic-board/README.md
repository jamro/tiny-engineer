# ptt-mic-board

PTT button and I2S mic breakout for the Tiny Engineer desk robot.

- **Status:** in review
- **KiCad:** 10
- **Interfaces:** J1 and J2, 1x03 sockets (external I2S mic). J3, 1x06 socket (cable to main-control-board **J4**). SWe1 pushbutton. Signal nets `/PTT`, `/LRC`, `/BCLK`, `/SD`. Power `+3.3V` and `GND`.
- **Assumptions:** 3.3 V logic only. Net classes match main-control-board values for this board: `Default` (signals), `GND`, `Power3V3` (`+3.3V`). No 5 V or USB on this board. No MEMS mic on the PCB — this board alone does not capture audio.
- **Required module:** [DFRobot I2S Microphone Module](https://www.dfrobot.com/product-1954.html) (SEN0327) plugged into J1+J2. Without that module there is no microphone.
- **Built:** not manufactured
- **Tested:** not tested (KiCad ERC/DRC/`expected-nets` only; no physical board yet)

## Pin map — J3 ↔ main-control-board J4

J3 is a 1×06 female socket; the cable uses a male 1×06 plug. Main board **J4** is 12-pin; wire only the nets below (not a 1:1 ribbon). Firmware defaults: `mic_data_pin` = **GP6**, `mic_ptt_pin` = **GP7** ([pinout.md](../../../docs/hardware/pinout.md)).

| J3 | Net | → J4 | J4 net |
| --- | --- | --- | --- |
| 1 | `+3.3V` | 7 | `+3.3V` |
| 2 | `GND` | 3 or 5 | `GND` |
| 3 | `/PTT` | 10 | `GP7` (default PTT) |
| 4 | `/SD` | 12 | `GP6` (default mic data) |
| 5 | `/BCLK` | 9 | `I2S BCLK` |
| 6 | `/LRC` | 11 | `I2S LRC` |

Do not wire J4 pins 1 (`SERVO_5V`), 2, 4, 6, or 8 for this board. PTT is active-low to `GND` via SWe1. It works only after [`mic`](../../../docs/api/rest.md#get-settings) is enabled (default **false**); the firmware then enables the internal pull-up on `mic_ptt_pin`.

## Pin map — DFRobot I2S mic on J1 / J2

Audio needs the [DFRobot I2S Microphone Module](https://www.dfrobot.com/product-1954.html) (SEN0327) on **both** sockets (clocks on J1, power + data on J2). VCC on the module is 1.8–3.3 V — use board `+3.3V`.

| Connector | Pin | Net | DFRobot pad |
| --- | --- | --- | --- |
| J1 | 1 | `GND` | L/R |
| J1 | 2 | `/LRC` | WS |
| J1 | 3 | `/BCLK` | SCK |
| J2 | 1 | `GND` | GND |
| J2 | 2 | `+3.3V` | VCC |
| J2 | 3 | `/SD` | SD |

J1 pin 1 ties the module **L/R** pad to GND, so the left channel is already selected. Leave that pad on the socket. Connecting it to 3.3 V shorts the supply to ground. The firmware captures the left channel. Other 3.3 V I2S MEMS breakouts with the same pad names may fit, but SEN0327 is the supported module.
