# Verified SoftModem circuit inspection

Source: [arms22 schematic](https://github.com/arms22/SoftModem/blob/master/extras/schematic.png), visually inspected 2026-12-26.

## Original component values

| Designator | Value | Function |
| --- | --- | --- |
| R1 | 100 kilohms | Lower resistor of input midpoint bias divider |
| R2 | 100 kilohms | Upper resistor of input midpoint bias divider |
| R3 | 10 kilohms | Output series resistor |
| R4 | 4.7 kilohms | Output shunt resistor |
| R5 | 10 kilohms | Headset microphone-side resistor to ground |
| R6 | 10 kilohms potentiometer | Adjustable comparator threshold |
| C1 | 0.47 microfarads | Input coupling capacitor |
| C2 | 0.47 microfarads | Output coupling capacitor |
| C3 | 47 picofarads | Input divider bypass/filter capacitor |
| SJ1 | solder jumper | Selectable connection in original circuit |
| U$1 | MJ-2135 | Four-contact audio socket |

Original schematic signal labels: **FSKIN** -> Arduino digital 6; **AIN1** -> Arduino digital 7; **FSKOUT** <- Arduino digital 3. VCC = Arduino 5 V. The comparator threshold potentiometer spans 5 V and ground. The input is AC-coupled into the midpoint bias divider. Output is AC-coupled through a resistive network.

**Do not treat the schematic as a ready-to-wire TRS breakout.** The socket's numbered contacts are specific to MJ-2135, and the solder jumper controls its routing. Trace the connector contacts before wiring. In particular, a **three-contact stereo plug cannot carry the separate headset microphone return path**. The original schematic is designed for a headset-style connector; the actual plug and host detection behavior must be verified.

## Hardware procurement status

The user's ELEGOO starter kit inventory includes breadboards, resistors and jumpers; a 10 kilohm potentiometer is listed. It does **not** confirm that the precise 0.47 microfarad and 47 picofarad capacitors, a suitable TRRS breakout, or all needed resistor values are present. Check actual parts before assembling.

## First test sequence

1. On a computer, install the [SoftModem Arduino library](https://github.com/arms22/SoftModem) and upload `firmware/auduino_bridge/auduino_bridge.ino`. This computer is needed only for firmware flashing.
2. Construct the verified circuit, checking plug contact continuity and polarity before connecting an iPad.
3. Open `web/index.html` from a secure hosted origin on the iPad, or serve it locally through an appropriate app. The page now generates 8N1 SoftModem-compatible bytes using 4900/7350 Hz tones, a 250 ms HIGH carrier startup guard before the 8N1 payload (while the library's reference generator still defaults to NeoCat's 49-bit/40 ms preamble), and a 7-bit mark trailer; electrical reception is **not yet verified**.
4. Press **Play packet** to transmit `HELLO`; the Uno's built-in LED should flash **three times only after the complete exact five bytes** `48 45 4C 4C 4F` (`HELLO`) are received. A single flicker on noise is no longer considered success. The independent software test is `node tests/independent-fsk-decode.cjs`.
5. Repeat the test at different headphone volumes and with the cable in its final configuration. If the indicator never flashes, check AIN1 bias and cable continuity before assuming a protocol bug. For the original 5 V SoftModem shield the vendor's calibration calls for measuring **AIN1 at approximately 2.7 V** (or 1.95 V at 3.3 V); this is a hardware measurement, not a setting that software can certify. Start with the phone muted while attaching the circuit, then increase playback volume while connected. The original vendor recommends maximum iPhone playback volume for reliable detection. Do not audition the modem tones through headphones. Record the iPad model, operating system, audio volume and cable.
6. If USB diagnostics are available, compare received serial hex bytes with `48 45 4C 4C 4F`; the three-flash indicator confirms the exact short test string but is **not a measured byte-error rate**.

**Safety:** Never wire a headphone conductor directly to a 5 V digital output. Never connect the Arduino's 5 V output directly to the headset microphone input. Verify common ground and the actual headset standard before connecting devices.
