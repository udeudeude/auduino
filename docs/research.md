# Research and compatibility audit

## Questions that must be answered before adopting code

| Project | Why relevant | Verification needed |
| --- | --- | --- |
| Public Lab WebJack | Browser audio communication | Current source, dependencies, browser audio permissions, offline operation, mobile Safari compatibility, protocol interoperability |
| arms22 SoftModem | Uno-side modulation/demodulation | Actual circuit schematic, voltage bias/protection, timer and pin use, supported baud rate, license, Uno compatibility |
| HiJack | Bidirectional headset link and energy harvesting | Actual achievable power and signal characteristics; not a prerequisite for the first prototype |
| NXP Quick-Jack | Practical accessory precedent | Schematics, required active circuitry, device compatibility |

## Physical connector distinctions

- **TRS (3 contacts)**: stereo headphone left, right, ground. Primarily phone/tablet -> Arduino.
- **TRRS (4 contacts)**: stereo headphone plus microphone. Potential two-way link, subject to CTIA/OMTP pinout and headset detection.
- The microphone conductor is **not** an ordinary logic input; it may be biased by the phone and have strict voltage/impedance requirements.
- Do not assume that a passive stereo male-to-male cable provides the microphone return channel.
- Old iOS browsers may lack required Web Audio, microphone access, or motion-sensor permission behavior.

## First experiments

1. Identify the exact iPad model and operating system for the first host.
2. Inspect original SoftModem schematics and identify required components from available stock.
3. Verify electrical limits before wiring; use a conservative input interface.
4. Produce a known audio test signal on the iPad; observe whether the Uno reliably decodes it.
5. Test simple command packets with checksum and acknowledgments when the return channel is ready.
6. Test offline operation and background/audio interruption behavior.

## Acceptance criteria

- A physically reproducible schematic and bill of materials.
- Documented signal levels and safe connections.
- Repeated successful packets with measured error rate.
- A standalone iPad/Arduino demonstration requiring no Mac.
- Compatibility table with **tested** devices, not assumed support.


## Verified upstream findings (2026-12-26)

### SoftModem and WebJack: actual implementation

- SoftModem's upstream README identifies ATmega328P Uno support; TX **D3**, RX **D6**, comparator **AIN1/D7**, and **Timer2**. PWM on D3 and D11 is unavailable while the modem uses Timer2.
- Its scheme is Bell 202-like frequency shift keying at **1225 bits/s** (not 1225 bytes/s).
- WebJack's documented SoftModem profile uses **4900 Hz** and **7350 Hz**; its low-frequency profile uses **2450 Hz** and **4900 Hz** and requires corresponding Arduino compile-time definitions.
- WebJack explicitly recommends the original circuit rather than simply connecting raw wires. It supports browser transmit and receive through the audio interface, subject to browser permissions and hardware compatibility.
- The original circuit is an upstream **image**, not a textual netlist. Its individual resistor/capacitor values have **not** been verified here. Do not invent values or treat a conceptual diagram as a build-ready schematic.
- Source schematic: https://github.com/arms22/SoftModem/blob/master/extras/schematic.png
- WebJack wiring guide: https://github.com/publiclab/webjack/blob/main/README.md#hardware
- WebJack original circuit diagram: https://github.com/publiclab/webjack/blob/main/arduino-diagram.png
- SoftModem library: https://github.com/arms22/SoftModem (BSD-3-Clause).
- WebJack: https://github.com/publiclab/webjack (GPL-3.0; review license compatibility before incorporating code).

### Teenage Engineering Pocket Operator

- Official sync modes SY0 through SY5 multiplex **left-channel sync** and **right-channel audio** on ordinary stereo cables.
- Official guide specifies maximum **5 V peak-to-peak** for external triggering on several models; this is a Pocket Operator limit, **not** an Arduino or iPad input specification.
- PO-32 additionally supports importing sound-patch data through line input, a precedent for encoded configuration transfers.
- References: https://teenage.engineering/guides/po-faq/en and https://teenage.engineering/guides/po-32/en

### Apple iPod shuffle

- Second- and third-generation iPod shuffle reuse their headphone jack for **USB data and charging**; the third-generation model additionally uses headphone remote controls.
- This is **electrical interface multiplexing**, not audio-frequency USB modulation. Do not infer that an ordinary iPad headset jack exposes USB.
- Reference: https://support.apple.com/en-us/103823

## Auduino architecture decision

Rather than treating every audio-jack use as a modem, support separately selectable, compatible **modes**:

1. **Pulse/clock**: simple robust timing and triggering, optionally Pocket Operator-style left-sync/right-audio interoperability.
2. **Command/data**: SoftModem/WebJack-compatible frequency-shift-keyed digital packets.
3. **Configuration playback**: recorded or generated audio files deliver commands or presets without live software.
4. **Bidirectional headset**: Arduino return data through a properly designed microphone interface, not through a plain TRS stereo cable.

Potential later work: device detection and negotiation, independent stereo-channel functions, sensor streaming, and signal/power characterization. These are design ideas, not verified capabilities.

## Hardware gate before a breadboard build

Read the actual source schematic and confirm every component and its orientation, the precise headset plug standard, output/input voltage levels, bias and protection, and ground. A safe reproducible bill of materials cannot be claimed from the README alone. First hardware test: Uno receives one command from a headphone-output channel, with a current-limited and biased interface.
