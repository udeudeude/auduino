#ifndef AUDUINO_RECEIPT_PROOF_H
#define AUDUINO_RECEIPT_PROOF_H

#include <stdint.h>

// Hardware-independent confirmation for the FIRST raw SoftModem test.
// No envelope or checksum is added to the wire: only the exact bytes HELLO
// trigger an unmistakable LED indication. Other bytes remain raw serial data.
class ReceiptProof {
public:
  ReceiptProof() : matched_(0), lastByteAt_(0), lit_(false), pulsesLeft_(0), nextEdgeAt_(0) {}

  // Returns true for five closely spaced HELLO bytes. Raw SoftModem has no
  // packet boundaries or checksum: this is only a first-link diagnostic.
  bool consume(uint8_t value, uint32_t now) {
    const uint8_t expected[5] = {'H', 'E', 'L', 'L', 'O'};
    // One 1225-baud 8N1 byte is ~8.16ms. The previous 250ms limit could
    // concatenate unrelated 100ms-spaced fragments into a false receipt.
    // Three byte times is a conservative window for continuously received
    // data; millis() subtraction remains correct across 32-bit rollover.
    if (matched_ && static_cast<uint32_t>(now - lastByteAt_) > 25U) matched_ = 0;
    lastByteAt_ = now;
    if (value == expected[matched_]) ++matched_;
    else matched_ = (value == 'H') ? 1 : 0;
    if (matched_ != 5) return false;
    matched_ = 0;
    // Non-blocking three-pulse signature; new confirmations restart it.
    pulsesLeft_ = 3;
    lit_ = true;
    nextEdgeAt_ = now + 120U;
    return true;
  }

  // Call each loop; never delay() and never prevent SoftModem from draining.
  bool led(uint32_t now) {
    if (!pulsesLeft_) return false;
    if (static_cast<int32_t>(now - nextEdgeAt_) >= 0) {
      if (lit_) {
        lit_ = false;
        --pulsesLeft_;
        nextEdgeAt_ = now + 120U;
      } else {
        lit_ = true;
        nextEdgeAt_ = now + 120U;
      }
    }
    return lit_;
  }

private:
  uint8_t matched_;
  uint32_t lastByteAt_;
  bool lit_;
  uint8_t pulsesLeft_;
  uint32_t nextEdgeAt_;
};

#endif
