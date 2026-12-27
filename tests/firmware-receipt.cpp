#include <assert.h>
#include <stdint.h>
#include <iostream>
#include "../firmware/auduino_bridge/ReceiptProof.h"

static int stream(ReceiptProof& p, const char* data, uint32_t start, uint32_t gap = 9) {
  int confirmed = 0;
  for (uint32_t i = 0; data[i] != '\0'; ++i)
    if (p.consume(static_cast<uint8_t>(data[i]), start + i * gap)) ++confirmed;
  return confirmed;
}

int main() {
  ReceiptProof p;
  assert(!p.led(0));
  assert(stream(p, "HELLO", 1000) == 1);
  assert(p.led(1036));                 // First 120ms pulse
  assert(p.led(1155));
  assert(!p.led(1156));
  assert(!p.led(1275));
  assert(p.led(1276));
  assert(p.led(1395));
  assert(!p.led(1396));
  assert(!p.led(1515));
  assert(p.led(1516));
  assert(p.led(1635));
  assert(!p.led(1636));               // Three pulses, then permanently off
  assert(!p.led(3000));

  ReceiptProof noise;
  assert(stream(noise, "HELXOHELOheLLOxyzELLO", 1000) == 0);
  assert(!noise.led(2000));
  assert(stream(noise, "HHELLO", 2000) == 1); // Restart on repeated H
  assert(stream(noise, "HELLOHELLO", 3000) == 2); // Back-to-back valid packets
  assert(noise.led(3081));            // Latest proof restarts three pulses

  ReceiptProof delayed;
  assert(stream(delayed, "HELL", 100) == 0);
  assert(!delayed.consume('O', 500));  // A stale partial frame must not pass
  assert(stream(delayed, "HELLO", 600) == 1);

  ReceiptProof rolled;
  const uint32_t wrapStart = UINT32_MAX - 20U;
  assert(stream(rolled, "HELLO", wrapStart) == 1);
  assert(rolled.led(static_cast<uint32_t>(wrapStart + 36U)));
  assert(!rolled.led(static_cast<uint32_t>(wrapStart + 156U)));
  assert(rolled.led(static_cast<uint32_t>(wrapStart + 276U)));


  // A byte takes ~8.16ms at 1225 baud (8N1). The former 250ms timeout
  // incorrectly certified "HELLO" assembled from 100ms-spaced fragments.
  // These cases exercise the actual hardware-independent receipt detector,
  // not an independent reimplementation of its matcher.
  ReceiptProof immediate, boundary, fragmented, scattered, rolledFragmented;
  assert(stream(immediate, "HELLO", 1000, 0) == 1);  // Buffered bytes drained at once
  assert(stream(boundary, "HELLO", 1000, 25) == 1); // Inclusive 25ms bound
  assert(stream(fragmented, "HELLO", 1000, 26) == 0);
  assert(stream(scattered, "HELLO", 1000, 100) == 0);
  assert(stream(rolledFragmented, "HELLO", wrapStart, 100) == 0);
  assert(stream(delayed, "HELLO", 900, 9) == 1); // Recovery after stale fragment
  std::cout << "PASS: exact receipts, noise rejection, tightened inter-byte timing, fragmented data, three pulses, clock wrap\n";
}
