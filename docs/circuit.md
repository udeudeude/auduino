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
3. Open `web/index.html` from a secure hosted origin on the iPad, or serve it locally through an appropriate app. The page now generates 8N1 SoftModem-compatible bytes using 4900/7350 Hz tones, a default 250 ms HIGH carrier startup guard before the 8N1 payload for Arduino reception, an explicit **WebJack browser** option using 350 ms of alternating four-bit LOW/HIGH wake-up bursts ending LOW followed by the original 49-bit/40 ms HIGH acquisition carrier (a long HIGH carrier is rejected by upstream WebJack). This specifically avoids false preambles: the old continuous LOW wake failed after 300 ms of startup loss because a shortened LOW run fell inside WebJack's 12..69-bit acquisition window. The new wake's individual runs stay shorter than 12 bits even after its beginning is clipped. Arduino mode retains its 7-bit HIGH trailer. **WebJack browser** mode instead uses a 1-bit HIGH trailer and a 1-bit LOW terminator so its original decoder can flush the last byte; electrical reception is **not yet verified**.
4. For an initial Arduino connection, select **Arduino SoftModem** and press **Arduino signal check**. This plays three separate unmodified `HELLO` packets at **each** of **22%, 45%, 68%** (nine packets), with 750 milliseconds after the first try, 910 milliseconds after the second, and two seconds of silence after each level. Each try gets a fresh 250 ms carrier to reduce false failures from intermittent lost comparator edges; the ordinary command transmitter never automatically repeats packets. Observe at which level the Arduino gives its three-flash response. These are *digital* amplitudes, not measured headphone voltages; vary the device's hardware volume carefully if none succeeds. Alternatively press **Play packet** to transmit `HELLO`; the Uno's built-in LED should flash **three times only after the complete exact five bytes** `48 45 4C 4C 4F` (`HELLO`) are received. A single flicker on noise is no longer considered success. The independent software test is `node tests/independent-fsk-decode.cjs`.
5. Repeat the test at different headphone volumes and with the cable in its final configuration. If the indicator never flashes, check AIN1 bias and cable continuity before assuming a protocol bug. For the original 5 V SoftModem shield the vendor's calibration calls for measuring **AIN1 at approximately 2.7 V** (or 1.95 V at 3.3 V); this is a hardware measurement, not a setting that software can certify. Start with the phone muted while attaching the circuit, then increase playback volume while connected. The original vendor recommends maximum iPhone playback volume for reliable detection. Do not audition the modem tones through headphones. Record the iPad model, operating system, audio volume and cable.
6. The Uno firmware now runs **without UART logging by default**, reducing unnecessary USART transmit interrupts while the original SoftModem comparator and Timer2 interrupts decode incoming edges. The three-flash LED is also written **only when its state changes**, rather than continuously on every idle loop: Arduino Uno `digitalWrite()` briefly masks interrupts even when rewriting the same value. This removes another avoidable source of comparator-edge latency; it does **not** establish a measured reduction in physical bit errors. The firmware also avoids the more frequent AVR `millis()` critical section: the Arduino core briefly masks interrupts to read its 32-bit millisecond counter, and previous firmware called it **twice on every idle loop** plus once for every buffered byte. On the Uno, the repaired loop reads the free-running 8-bit Timer0 hardware count without disabling interrupts and services its receipt/LED state only after 128 Timer0 ticks (approximately **0.512 ms** at 16 MHz) or as soon as SoftModem has a byte queued. It takes **one `millis()` snapshot per serviced batch**, rather than repeated snapshots per byte and per idle spin. This does not alter Timer0 settings, SoftModem Timer2 operation, wire framing, or any audio signal. Host tests check high-frequency idle polling, multi-byte receive, LED deadlines, and 8-bit Timer0 rollover. The actual effect on missed analog comparator edges remains unmeasured. The built-in LED still provides the isolated-HELLO proof. For optional USB byte tracing, compile with `-DAUDUINO_SERIAL_DIAGNOSTICS=1`, use Serial Monitor at 115200 baud, and compare received hex bytes with `48 45 4C 4C 4F`. Recompile without that flag when evaluating marginal reception; the three-flash indicator is **not a measured byte-error rate**.

**Safety:** Never wire a headphone conductor directly to a 5 V digital output. Never connect the Arduino's 5 V output directly to the headset microphone input. Verify common ground and the actual headset standard before connecting devices.

## Comparator threshold and level-selection test

There is an **arithmetic inconsistency in the [original shield instructions](https://trac.switch-science.com/wiki/ARMS22-SOFTMODEM-HOWTO)**: the text calls for `AIN1 = (VCC / 2) + 300 mV`, while its numerical examples are **2.70 V at 5 V VCC** and **1.95 V at 3.3 V VCC**. The first example is **200 mV** above the 2.50 V midpoint; the second is **300 mV** above the 1.65 V midpoint. Do not silently equate these examples. Measure the actual comparator reference rather than treating any one as guaranteed.

The source audio enters the comparator's AIN0 input through AC coupling near the midpoint. For the *5 V, 2.70 V reference example*, positive peaks must exceed roughly **0.20 V above the 2.50 V midpoint** to trigger comparator edges. For the *3.3 V, 1.95 V example*, the margin is **0.30 V**. These are first-order threshold approximations, not complete models of loading, coupling capacitors, output impedance, distortion, and noise.

The browser's previous 22% digital amplitude could leave insufficient margin. For illustration, **if** a phone produced **0.8 V peak at full digital scale** and the circuit passed it unchanged, then 22% would reach only 0.176 V above midpoint, **below the 5 V example's 0.20 V threshold**. The ordinary **Play packet** button now defaults to 45%; the repeatable **Check signal levels** ladder tests **22%, 45%, 68%**, using three independent fresh 250 ms carriers and unchanged raw HELLO bytes per level, 750 ms then 910 ms of silence between attempts (both longer than the complete 600 ms LED proof), and two seconds of silence after each level. The extra diagnostic attempts improve detection of intermittent edge loss but cannot fix a persistent voltage or wiring error.

Digital percentages are **not measured headphone volts**. If all stages fail, **measure AIN0's waveform and AIN1's threshold** rather than indiscriminately increasing volume. Bad cabling, headset detection, incorrect plug type, or inadequate peak voltage can all cause failure. The ladder is diagnostic, not a physical measurement or proof of successful reception. Repeat using the intended device and cable, recording the lowest consistently successful setting. The `tests/comparator-calibration.cjs` regression independently decodes the ladder and checks explicit *hypothetical* comparator margins.

## Adversarial analog-comparator receive model

Run `node tests/softmodem-comparator.cjs`. This test uses the **actual Auduino PCM waveform** and a separate approximation of the original [arms22 SoftModem.cpp](https://github.com/arms22/SoftModem/blob/master/SoftModem.cpp) receive path: comparator **falling-edge** detection, Arduino Uno Timer2 timing quantized to 4 microseconds, its low/high-period decision windows, 8N1 reception, and the byte accumulator. It does **not** use Auduino's spectral decoder, making it a distinct check of interoperability.

With the purely hypothetical phone output of 0.8 V peak at full digital scale and a 0.20 V comparator offset, the former 22% PCM amplitude yields **zero comparator events**, despite valid digital audio. The current 45% default recovers `HELLO` through the modeled comparator. The model also shows that 45% can fail at a lower output level, while 68% recovers, and that a 0.30 V threshold can defeat even 68% on a weak device. These are **test cases, not measurements or success probabilities**. The test also checks binary payloads, small deterministic noise, low-pass smoothing, and clipping.

The approximation does not simulate the exact coupling-capacitor network, output impedance, nonlinear analog comparator propagation delay, cable cross-talk, interrupt contention, or physical connector wiring. A passing software model is **not** proof of actual Arduino reception. If all three levels fail on the bench, verify physical voltages at AIN0 and AIN1 and cable continuity; do not interpret the digital calibration ladder as a voltmeter.


## Digital amplitude controls during playback

The displayed **signal amplitude percentage** is the peak digital PCM scaling,
not a measurement of headphone output voltage or comparator input voltage.
The WAV's amplitude is fixed when Play packet or Arduino signal check starts;
moving a browser slider cannot attenuate an already-generated audio file.
Auduino therefore **stops playback immediately** when that slider changes,
including during the three-stage calibration. Press **Play packet** again to
transmit at the newly displayed percentage. The device's physical headphone
volume is a separate control and must still be set cautiously. This behavior
prevents a false safety impression that lowering the on-screen slider lowers
an already-playing modem tone.

## Isolated diagnostic receipt (25 millisecond guards)

The original LED proof accepted the substring `HELLO` even in the corrupted
or longer stream `XHELLO` or `HELLOX`. It now waits for an idle gap of more
than 25 ms **before H**, then allows up to 25 ms between the five decoded
characters, and waits for more than 25 ms **after O** before flashing. A
suffix within that last window cancels confirmation; it never relies on the
last received byte alone. After every modem-buffer drain, the Uno polls the
candidate without blocking. The three flashes therefore begin at least
26 ms after the final O, still fitting within the shortest 750 ms calibration retry
spacing. Boundary, noise, buffered receive, fragmented messages, repeated
isolated receipts and 32-bit clock rollover are covered by the firmware test.

This is a conservative stream-isolation heuristic, not an actual packet
boundary detector. SoftModem does not timestamp bytes as they arrive in its
buffer. **The firmware now rejects the entire receive batch whenever it
drains more than one queued byte in one pass**, rather than treating their
shared `millis()` timestamp as proof that they arrived within 25 ms.
A previously started partial match is also cancelled. Normal sequential
8N1 bytes (~8.16 ms per byte) are polled individually at least every
512 microseconds. A receiver delayed enough to accumulate multiple bytes
will deliberately miss a positive diagnostic rather than flash falsely.
See `tests/firmware-serial-isolation.cpp` for the attack and recovery tests. It does not
establish cable integrity, a measured error rate or message authentication.

## Preventing stale native audio replay

The visible browser audio player has its own Play control. Previously, stopping
a packet, changing receiver, or moving the digital-amplitude slider merely
paused that player; **its old WAV stayed loaded**. Pressing the player's native
Play button could retransmit an Arduino packet in WebJack mode, or replay a
higher-amplitude signal after the displayed setting was reduced. Changing the
message could similarly leave the old bytes available.

The application now **pauses, removes the media src, calls load(), and revokes
the old object URL** whenever the message, receiver, or amplitude changes;
it also clears the source on Stop and on natural completion. A fresh
**Play packet** or **Arduino signal check** press generates and plays new audio.
The regression test is `node tests/native-replay-safety.cjs`.
The media reset follows the HTMLMediaElement load behavior, which is widely
supported but has not been physically exercised on an older iPad. This is a
browser state-safety repair, not evidence of successful physical decoding.

## Older-Safari WAV source fallback

If an older iPad reports a WAV decoding or unsupported-format error on first
playback, **press Play packet again**. The next user-initiated attempt gives
WebKit an explicit `<source type="audio/wav">` rather than relying on the
Blob URL's implicit format. This is a targeted parser-compatibility fallback,
not proof that the headphone jack emitted sound. If both attempts fail, check
browser media support before diagnosing the comparator or cable.

## HTTP cache and offline release integrity

A **new Cache Storage name is not sufficient to guarantee new file contents**. A still-fresh browser HTTP cache can supply a previous `fsk.js` or HTML response to a service worker's `cache.addAll()`, leaving an apparently current offline release with obsolete transmitter bytes. Starting with shell **v20**, the install phase uses `Request(..., {cache: 'reload'})` for all four shell assets, fetching from the network rather than the browser HTTP cache before saving them to the named offline cache. Installation must finish successfully before `skipWaiting()`; an unsuccessful update must not erase the preceding working release. The exact regression is `node tests/offline-cache-refresh.cjs`, which simulates an obsolete but fresh HTTP cache.

This fix affects offline **installation/upgrades**, not the actual 1225-baud signal, original WebJack framing, or analogue circuit. Offline reopens still require a compatible browser (Safari on iOS 11.3 or newer) and retained storage. A current cache containing four files does not prove a particular iPad has played any sound.

## Compile-time SoftModem compatibility contract

Auduino assumes the **original arms22 SoftModem 1.0.0** receive path, not merely
any installed Arduino library named SoftModem. The library supplies a
1225-bit/s FSK demodulator at **4900/7350 Hz**, a **32-byte** receive ring,
falling-edge analogue comparator reception, and Timer2 timing. The upstream
version's wiring is **D6/AIN0, D7/AIN1, D3/TX**, and the board under test is an
Arduino Uno using **arduino:avr 1.8.8**. The diagnostic LED must not inherit
upstream SoftModem's optional debug LED toggling or moving-average filter.

Previously, continuous integration installed whatever version Library Manager
reported as newest; an upstream change could therefore compile successfully
while invalidating the project's independent, original-protocol simulations.
The build now pins SoftModem@1.0.0 and arduino:avr@1.8.8. The **production
sketch** also refuses to compile if the header advertises different baud,
tones, receive-ring size, debug LED or moving-average settings. Run
sh tests/softmodem-contract.sh to verify it actively rejects all six
incompatible configurations. A differently wired implementation with forged
macros is not detectable through header guards; version pinning and inspection
of the original upstream source protect against that separate risk.

This is source/configuration compatibility protection, **not** a claim of
measured comparator timing, headset output voltage, or successful reception.
