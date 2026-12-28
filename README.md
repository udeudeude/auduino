# auduino

**Turn an old phone or tablet into the brains and sensors of an Arduino, using its headphone jack.**

No laptop in the finished system. No Wi-Fi or Bluetooth required on the Arduino.

## Design goals

1. A compact, self-contained phone/tablet + Arduino system.
2. Bidirectional communication where the phone's headset microphone input is available.
3. Reuse ordinary 3.5 mm audio cables and inexpensive passive components where practical.
4. Run offline, including on older iPads and iPhones.
5. Reuse and credit proven designs rather than inventing a modem prematurely.
6. Support arbitrary sensor readings, commands, and actuator control, not just tone-triggered LEDs.

## Existing projects to evaluate

- [Public Lab WebJack](https://github.com/publiclab/webjack): browser-to-microcontroller audio communication.
- [arms22 SoftModem](https://github.com/arms22/SoftModem): Arduino software modem and hardware reference.
- [HiJack](https://web.eecs.umich.edu/~prabal/pubs/papers/kuo10hijack.pdf): smartphone headset data and power research.
- [NXP Quick-Jack](https://www.nxp.com/docs/en/user-guide/UM10815.pdf): headset-accessory implementation.

These are research leads, **not yet validated** for the user's specific iPads or Arduino boards. See [research and compatibility notes](docs/research.md).

## First milestone

Verify a documented audio-output-to-Arduino receive circuit on a breadboard, with a known test signal. Then verify an end-to-end command, and only then pursue the headset microphone return channel.

**Electrical warning:** headphone output is AC-coupled and bipolar; an Arduino analog or digital input must not be connected to it without a suitable bias, current limiting, and protection circuit. The microphone input can supply plug-in bias and must not be driven directly from an Arduino output.

## Status

A software transmitter and independent regression test are implemented. Run `node tests/independent-fsk-decode.cjs` and `node tests/receiver-sync.cjs` from the repository root. The Arduino sketch now gives **three non-blocking LED flashes only after an isolated `HELLO` receipt**; incidental or corrupted bytes no longer falsely look like a successful first connection. `tests/firmware-receipt.cpp` verifies the receipt detector and flash timing. GitHub Actions also compiles the sketch for Arduino Uno. The browser now defaults to a **250 ms HIGH-carrier startup guard** for original Arduino SoftModem, to withstand simulated initial playback loss. **This long carrier is NOT compatible with the WebJack browser decoder**, which only accepts acquisition runs of 12 to 69 bits (its 49-bit reference preamble plus 20). Select **WebJack browser** in the receiver selector for the original 49-bit, approximately 40 ms HIGH carrier. That mode now precedes the short carrier with a **350 ms alternating short-tone wake-up sequence** (four LOW bits, four HIGH bits, repeated, ending LOW), protecting the WebJack carrier against clipped mobile playback startup **without** exceeding its 69-bit upper acquisition limit. The original WebJack detector treats **any** 12-to-69-symbol tone run as an acquisition candidate, regardless of polarity: the previous continuous 350 ms LOW wake failed after about 300 ms of startup clipping, when its shortened tail impersonated a valid preamble. The alternating wake keeps every wake run shorter than 12 bits regardless of how much of its beginning is clipped, preserving the original 49-bit HIGH acquisition carrier. This is software-simulated protection, not measured iOS startup loss. The original WebJack streaming decoder also needs a final mark-to-space transition to flush its last received byte: browser mode now uses one HIGH trailing bit followed by one LOW terminator, while Arduino mode retains its seven HIGH trailing bits and no LOW terminator. Both modes preserve the same 8N1 bytes and 4900/7350 Hz tones. `tests/upstream-webjack-decode.cjs` checks actual browser-generated WAV against the pinned, unmodified upstream decoder in GitHub Actions. Run `node tests/mobile-startup.cjs` to test clipped browser-generated WAV samples, and `node tests/webjack-interop.cjs` to verify both selectable real browser waveforms and the upstream WebJack acquisition limit. Actual Arduino hardware communication and mobile-browser playback have **not** yet been verified.

## Offline browser operation

The transmitter includes an installable offline application shell. Host the **whole
`web/` directory** together over HTTPS, open `index.html` once while online,
and wait for the page to report **Offline ready**. Safari's **Add to Home Screen**
provides a convenient launcher. **Open the new Home Screen app once while
online and wait for its own Offline ready status before disconnecting.**
On some iOS versions its storage is separate from the Safari tab; caching
in Safari alone is not sufficient. Later, both packet creation and WAV playback
work without network access. Loading `file://` directly cannot install
a service worker.

**Offline readiness is now verified against Cache Storage, not merely a registered worker.** An old active service worker can satisfy `serviceWorker.ready` while a new installation has failed; the page checks that every asset in the current versioned cache is present before reporting **Offline ready**, retrying briefly while a newer worker finishes installing. If installation stalls, it reports **Offline setup pending** rather than indefinitely saying **checking**. `node tests/offline-readiness.cjs` reproduces stale, incomplete, failed, and hanging installations without hardware.

**Active-worker release verification (shell v23):** A complete new Cache Storage
entry can exist while an older service worker is still active and serving
obsolete files. The previous readiness check could falsely say **Offline ready**
in that interval. The page now queries the actual
`ServiceWorkerRegistration.active` worker with correlated client messages and
requires its reported release to equal the fully cached release. It avoids
transferred `MessageChannel` ports because early iOS 11.3 WebKit had known
inter-worker port-transfer defects. It retries during
activation and reports **Offline not ready** if the old worker never responds
or a matching worker never activates. First-time installs do not require
`navigator.serviceWorker.controller`, which can legitimately be null until
the new worker claims the page. The tests cover stale, silent and transitioning
workers as well as a complete cache. This verifies which software will serve
the next offline navigation; it does not verify headphone output.

The device/browser can eventually evict stored website data; offline readiness
is not a promise of permanent retention. A full app-shell update requires a
new `CACHE_NAME` in `web/sw.js`. Test simulated offline operation using
`node tests/offline-shell.cjs`; actual older-iPad offline playback is still
unverified.

**Cache isolation:** A service worker must fetch offline assets from its **own
current-version cache**, not a global lookup across the origin's caches.
The previous global lookup could serve an obsolete `fsk.js` from another
cache even after the current installation was confirmed complete. The new
worker isolates lookups; if a current-version asset is missing while offline,
it fails instead of silently loading a mismatched old asset.
`tests/offline-shell.cjs` reproduces both failures with a deliberately
poisoned foreign cache. This is simulated browser testing, not older-iPad
hardware verification.

The change affects web delivery, **not** the SoftModem byte protocol.

**Receiver switching now interrupts any active transmission**, rather than leaving a long Arduino waveform playing while the interface reports WebJack mode. Playback completion events from an aborted packet are ignored. Test with `node tests/browser-interaction.cjs`.

## Firmware receive timing and optional USB diagnostics

Original arms22 SoftModem uses analog-comparator falling-edge interrupts and
Timer2 to decode the 1225-baud signal. Auduino's first-stage sketch previously
printed several serial fragments for every received byte at 115200 baud, creating
avoidable UART transmission interrupts and receive-loop work while the modem
was decoding. On a timing-sensitive Uno this is a compatibility risk, not a
physically measured failure.

**Default firmware is now UART-quiet.** The built-in LED still flashes three
times on a guarded, isolated HELLO, and no Serial connection is required.
For a deliberate USB byte trace, compile the sketch with the flag
-DAUDUINO_SERIAL_DIAGNOSTICS=1 and open Serial Monitor at 115200 baud.
Disable tracing again when evaluating marginal reception. Both configurations
compile for Arduino Uno in continuous integration and are exercised through
the real sketch in tests/firmware-serial-isolation.cpp. This removes one
possible source of software timing interference; it does not repair lost
comparator edges caused by weak voltage, bad wiring or analogue noise, and
does not replace hardware reception measurements.

## Electrical level check (no extra gear)

The original SoftModem instructions give a comparator threshold **0.20 V above midpoint for the 5 V example**, but **0.30 V above midpoint for the 3.3 V example**; their generic formula and 5 V number disagree. Auduino previously defaulted to 22% digital level, which can be below this threshold even when every digital protocol test passes. **Play packet** now starts at 45%. **Check signal levels** now sends three separate, unchanged `HELLO` packets at **each** of 22%, 45%, and 68% (nine total) with a fresh startup carrier per attempt, 750 ms then 910 ms of silence between attempts, and two seconds between levels. The brief repeat is deliberate: one missing comparator edge or short playback dropout need not make an entire level appear dead. Watch for the firmware's three LED flashes, and gradually adjust physical headphone volume if required. **Play packet never repeats commands**, because repeating arbitrary commands can cause dangerous duplicate actions. This is a probabilistic diagnostic improvement, not error correction or proof of hardware reception. Slider percentages are **not** measured volts. A damaged or incorrectly wired input will not be fixed by increasing the digital level. See [circuit and calibration](docs/circuit.md) and the new independent `tests/comparator-calibration.cjs` regression. No physical reception has yet been verified.

`node tests/softmodem-comparator.cjs` goes beyond frequency-correlation decoding: it independently models the original SoftModem analog comparator's falling edges and 4-microsecond Timer2 receive decisions from the actual generated waveform. It demonstrates both successful byte recovery and plausible analog failures, including conditions where even the highest calibration level cannot decode. **All voltages and channel effects in this test are hypothetical**, not bench measurements. See [the electrical analysis](docs/circuit.md#Adversarial-analog-comparator-receive-model).


## iOS 9.3 transmitter syntax boundary

The browser transmitter previously used arrow functions, block-scoped declarations,
default parameters, and concise object properties. **Safari on iOS 9.3
cannot parse arrow functions**, so both the audio encoder and controller
failed before playback could begin. The shipped `web/fsk.js` and the two
inline scripts now use conservative older-JavaScript syntax, preserving
the same 1225-baud waveforms, default parameters, WebJack framing,
and user-initiated playback controls. `node tests/legacy-ios9-syntax.cjs`
guards the served scripts against this parse-time regression.

This is **source compatibility**, not verified physical playback on iOS 9.
Older WebKit versions may still refuse WAV playback from a Blob URL;
a browser reporting a media-decoder error is different from an electrical
SoftModem receiver failure. Do not treat passing Node tests as proof of
iOS 9 media playback. **iOS 9 cannot install this service-worker offline
shell**; reliable app restart offline requires iOS 11.3 or later and actual
device validation. Once the page is loaded, waveform generation uses no network.
Relevant references: [WebKit's iOS 9 feature announcement](https://webkit.org/blog/4054/es6-in-webkit/),
[Safari arrow-function support](https://caniuse.com/arrow-functions), and
[WebKit's historical Blob-audio report](https://bugs.webkit.org/show_bug.cgi?id=198015).

## Older Safari parsing and offline boundary

Earlier browser control code used modern asynchronous function syntax; Safari
on iOS 10 cannot parse that syntax, so the controls **appeared but did
nothing**, even though the sound encoder used older language features. The controller now
uses ordinary functions and Promise handlers; it also accepts older media
players whose `play()` returns no Promise. A rejected or synchronously failed
play attempt unloads and revokes the unusable WAV instead of leaving a stale
signal behind, while a late failure from an aborted source cannot overwrite a
new receiver selection. `tests/legacy-ios-playback.cjs` protects these cases
against regression.

**Offline persistence has a distinct browser floor:** iOS Safari first
supports service workers in **iOS 11.3**. An iOS 10 device can transmit while
the web page remains loaded, but cannot install this service-worker offline
shell for reliable reopening without a network. iOS 11.3+ may cache the app
over HTTPS, subject to storage eviction and device-specific playback behavior.
Syntax and simulated media tests are not physical iPad testing.

**Late audio failure on older Safari:** On some older media implementations,
`audio.play()` returns no Promise, and a WAV decode failure is reported later
through `HTMLMediaElement.onerror` rather than through a thrown exception.
The transmitter now reports the actual media error (load, decode, or unsupported
format), immediately unloads the failed waveform, and permits a fresh Play.
This distinguishes a browser that never emitted sound from an Arduino cable
or comparator that failed to receive sound. `node tests/media-error-recovery.cjs`
checks the real controller's delayed-error, recovery, and stale-event paths.
An `audio.play()` success or lack of media errors still does **not** verify
physical sound output or receipt.

## Long-message WebJack compatibility

The pinned original WebJack streaming decoder sometimes silently misreads long
uninterrupted packets: a 60-character uppercase message can lose alignment near
byte 43 even in a clean software-generated recording. Auduino now uses **32-byte
WebJack frames** with a short **64-bit alternating wake-up** between frames, each
followed by the original 49-bit HIGH preamble. The receiver gets the same raw
bytes in order without any new envelope or command syntax; all frames are
concatenated into one playback and one saved WAV. **Arduino SoftModem mode and
its 250 ms startup guard are unchanged.** The upstream decoder is tested at
4096- and 8192-sample callback sizes, including simulated initial audio loss,
and with long binary payloads. This avoids a demonstrated software failure,
but is not evidence of physical microphone or Arduino reception.

## Isolated receipt proof and its limits

The Uno used to flash as soon as it saw the five bytes `HELLO`, including
inside `XHELLO`, `HELLOX`, and `HELLOHELLO`. That is not evidence that an
*entire* diagnostic transmission arrived intact. The receipt matcher now
requires a preceding 25 ms quiet gap, five consecutive bytes no more than
25 ms apart, and **more than 25 ms of trailing quiet** before its three-flash
confirmation. The firmware drains queued bytes before checking the trailing
gap. A second byte arriving within that window cancels the provisional receipt.
It now also **disqualifies any batch of two or more queued bytes**: those
bytes share one software timestamp, which cannot establish the actual
inter-byte spacing. Even a complete buffered `HELLO` must not trigger the
LED; separately polled, correctly spaced bytes still do.

The diagnostic waveform still sends the original raw SoftModem bytes with
no added framing; the browser and WebJack signals are unchanged. This is
an intentionally conservative *isolation heuristic*, not an authenticated
packet boundary or checksum. Buffered bytes have no actual arrival timestamps,
so ambiguity is rejected rather than certifying a possibly contaminated
receipt. Confirmation now begins at least 26 ms after the final O, well within
the 750 ms between calibration retries. Run `tests/firmware-receipt.cpp` to
exercise suffix/prefix contamination, recovery, timer rollover and LED timing.

## Safari WAV MIME recovery

The first playback attempt retains the ordinary `audio.src = blob:` behavior. Some older
WebKit media pipelines cannot infer the format of a Blob object URL and report
`MEDIA_ERR_DECODE` or `MEDIA_ERR_SRC_NOT_SUPPORTED`, even when the WAV itself is valid.
After one of those errors, the **next explicit Play packet / Arduino signal check**
uses a nested `<source type="audio/wav">` element to give the media parser an
unambiguous format hint. There is **no automatic retry**, which would lose
mobile Safari's required user activation. Stop, changing receiver, and media
completion unload either path and revoke its object URL. Test with
`node tests/typed-wav-recovery.cjs`; this software simulation does not show
that an actual iPad played the recording. See [WebKit bug 198015, comment 3](https://bugs.webkit.org/show_bug.cgi?id=198015#c3).

## Reproducible upstream modem dependency

The firmware now fails compilation if an installed SoftModem header has an
incompatible baud rate, tone frequencies, buffer size, moving-average filter,
or debug LED setting. GitHub Actions installs **arms22 SoftModem 1.0.0** and
**Arduino AVR core 1.8.8** explicitly, rather than whichever version happens
to be latest. Six negative-compile regressions use the **actual sketch** and
reject mismatched configurations. See [the hardware compatibility contract](docs/circuit.md#compile-time-softmodem-compatibility-contract).

### Older Safari offline restart

Safari on iOS 9 through 11.2 has no service workers, so the main app cannot guarantee an offline restart. Visit [`web/legacy.html`](web/legacy.html) **while online**, allow its historical Safari Application Cache to finish installing, then reopen that same URL offline. Its `legacy.appcache` lists both the page and original `fsk.js` encoder, uses an explicit version marker, and never changes SoftModem/WebJack audio. Current browsers should continue using `web/index.html` and its versioned service worker. A real older iPad and the deployed site's `text/cache-manifest` response still require verification; storage retention and physical audio playback are not guaranteed. GameCast/podcast remain deferred.


The legacy Application Cache manifest is generated from the contents of the cached page and original encoder, not merely a manually incremented release number. Run `node scripts/build-legacy.cjs` after changing either file; the build check rejects stale manifest bytes. This fingerprint detects accidental release drift, not malicious tampering. Physical iPad offline tests and verification that the deployment serves `legacy.appcache` as `text/cache-manifest` are still required.
