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
3. Open `web/index.html` from a secure hosted origin on the iPad, or serve it locally through an appropriate app. The page now generates 8N1 SoftModem-compatible bytes using 4900/7350 Hz tones, a 49-bit mark preamble, and a 7-bit mark trailer; electrical reception is **not yet verified**.
4. Press **Play packet** to transmit `HELLO`; the Uno's built-in LED should toggle on every received byte. The independent software test is `node tests/independent-fsk-decode.cjs`.
5. Measure repeated successful bytes and note the iPad model, operating system, audio volume and cable.

**Safety:** Never wire a headphone conductor directly to a 5 V digital output. Never connect the Arduino's 5 V output directly to the headset microphone input. Verify common ground and the actual headset standard before connecting devices.
