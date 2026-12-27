# Architecture decision 0001: interoperability before new protocols

Status: **Accepted for first milestone** (2026-12-26).

## Options considered

1. Fork WebJack wholesale: fast reuse, but older browser dependencies, licensing and mobile compatibility risks.
2. Implement the existing SoftModem wire format independently: small offline transmitter, existing Arduino receiver, measurable interoperability. **Chosen.**
3. Design new packet modulation: unconstrained, but isolates us from existing tools. Deferred.
4. Use Pocket Operator-style sync pulses: useful for timing, but not general serial data. Separate later mode.
5. USB: useful alternative transport but not the compact audio-jack objective. Deferred.

## Compatibility contract

- ATmega328P Uno with arms22 SoftModem library.
- 1225 symbols/second, 4900 Hz low/zero, 7350 Hz high/one.
- Asynchronous serial 8N1: idle high, low start, eight least-significant-first data bits, high stop.
- A carrier/preamble before payload and high postamble after.
- Auduino must transmit **unmodified bytes** accepted by the original library; no Auduino-only packet envelope in baseline mode.
- A future application-layer framing/checksum must be opt-in and preserve raw mode.
- Test against WebJack and original SoftModem, not just an Auduino encoder/decoder pair.

## Immediate release gates

1. Verify the precise SoftModem schematic against a physically wired prototype, including plug pinout, headset detection, microphone bias and signal conditioning.
2. Check generated waveforms and byte framing in an independently implemented decoder.
3. Test iPad headphone playback to Uno receiver with real hardware, log repeated byte success/error rates.
4. Test reverse channel only with a proper four-contact headset interface.
5. Confirm older iOS playback and offline use on specific devices; do not assume browser support.

## Scope boundaries

- No GameCast integration or podcast-specific encoding in milestone one.
- No mandatory network, Bluetooth, laptop or external server during operation.
- A computer is allowed only to flash initial Arduino firmware.
- Avoid changing the physical modem until baseline interoperability is proven.
- Keep Pocket Operator sync, audio-recorded programming, and podcast delivery as potential independent modes.

## Known unresolved issues

- The browser transmitter is committed but its end-to-end electrical interoperability has **not** been tested.
- The previous encoder regression page is committed but not yet executed in a browser.
- The hardware circuit documentation needs a verified connection-by-connection check before use.
- The existing web page is source code, not yet a verified hosted mobile application.
