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
