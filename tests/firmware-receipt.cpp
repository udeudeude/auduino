#include <assert.h>
#include <stdint.h>
#include <iostream>
#include "../firmware/auduino_bridge/ReceiptProof.h"

static void stream(ReceiptProof& p, const char* data, uint32_t start, uint32_t gap = 9) {
  for (uint32_t i = 0; data[i] != '\0'; ++i)
    p.consume(static_cast<uint8_t>(data[i]), start + i * gap);
}
static void isolated(ReceiptProof& p, uint32_t start, uint32_t gap = 9) {
  stream(p, "HELLO", start, gap);
  assert(!p.poll(start + 4 * gap + 25));        // Inclusive guard is provisional.
  assert(p.poll(start + 4 * gap + 26));         // Silence confirms receipt.
  assert(!p.poll(start + 4 * gap + 30));        // Confirmation is one-shot.
}
int main() {
  ReceiptProof p;
  assert(!p.led(0));
  isolated(p, 1000);
  assert(p.led(1062));
  assert(p.led(1181));
  assert(!p.led(1182));
  assert(!p.led(1301));
  assert(p.led(1302));
  assert(p.led(1421));
  assert(!p.led(1422));
  assert(!p.led(1541));
  assert(p.led(1542));
  assert(p.led(1661));
  assert(!p.led(1662));
  assert(!p.led(3000));

  ReceiptProof prefix, suffix, concatenated, interrupted, noise;
  stream(prefix, "XHELLO", 1000);
  assert(!prefix.poll(1100)); // Not exact: preceded by another byte.
  stream(suffix, "HELLOX", 1000);
  assert(!suffix.poll(1100)); // Not exact: followed by another byte.
  stream(concatenated, "HELLOHELLO", 1000);
  assert(!concatenated.poll(1200)); // No packet separator.
  stream(interrupted, "HELXLO", 1000);
  assert(!interrupted.poll(1200));
  stream(noise, "HELXOHELOheLLOxyzELLO", 1000);
  assert(!noise.poll(1500));

  ReceiptProof repeated;
  isolated(repeated, 1000);
  isolated(repeated, 2000);
  assert(repeated.led(2062)); // A new isolated receipt restarts the flashes.

  ReceiptProof delayed, boundary, fragmented, scattered, buffered;
  // A single software timestamp for five backlogged bytes is NOT evidence
  // that they arrived 8-9 ms apart; the actual sketch must invalidate it.
  stream(buffered, "HELLO", 1000, 0);
  buffered.rejectBufferedBatch(1000);
  assert(!buffered.poll(1100));
  isolated(buffered, 2000);
  ReceiptProof bufferedContinuation, bufferedPending;
  bufferedContinuation.consume('H', 1000);
  bufferedContinuation.consume('E', 1009);
  bufferedContinuation.rejectBufferedBatch(1009);
  stream(bufferedContinuation, "LLO", 1018);
  assert(!bufferedContinuation.poll(1100));
  stream(bufferedPending, "HELLO", 1000);
  bufferedPending.rejectBufferedBatch(1036);
  assert(!bufferedPending.poll(1100));
  isolated(boundary, 1000, 25);
  stream(fragmented, "HELLO", 1000, 26);
  assert(!fragmented.poll(1200));
  stream(scattered, "HELLO", 1000, 100);
  assert(!scattered.poll(1500));
  stream(delayed, "HELL", 100);
  delayed.consume('O', 500);
  assert(!delayed.poll(600));
  isolated(delayed, 700);

  const uint32_t wrapStart = UINT32_MAX - 20U;
  ReceiptProof rolled, rolledFragmented;
  isolated(rolled, wrapStart);
  assert(rolled.led(static_cast<uint32_t>(wrapStart + 4 * 9 + 26)));
  stream(rolledFragmented, "HELLO", wrapStart, 100);
  assert(!rolledFragmented.poll(static_cast<uint32_t>(wrapStart + 500)));

  ReceiptProof edge, next;
  stream(edge, "HELLO", 1000);
  edge.consume('X', 1000+4*9+25);
  assert(!edge.poll(1100));
  stream(next, "HELLO", 1000);
  // When serial bytes are buffered, processing timestamps cannot establish
  // whether a following byte arrived before the guard expired. Reject it.
  next.consume('X', 1000+4*9+26);
  assert(!next.poll(1100));

  std::cout << "PASS: isolated HELLO, contaminated and ambiguous batch rejection, timing, rollover, three LED flashes\n";
}
