#ifndef AUDUINO_RECEIPT_PROOF_H
#define AUDUINO_RECEIPT_PROOF_H

#include <stdint.h>

// A raw SoftModem stream has no packet boundaries or checksum. This diagnostic
// only certifies an isolated HELLO: a quiet interval before H, tightly spaced
// bytes, and a quiet interval after O. It is NOT a general message validator.
class ReceiptProof {
public:
  ReceiptProof() : matched_(0), lastByteAt_(0), haveByte_(false), pending_(false),
                   lit_(false), pulsesLeft_(0), nextEdgeAt_(0) {}

  // An isolated H starts a candidate; the other four bytes must arrive no
  // more than 25 ms apart. Matching O is provisional until the trailing
  // quiet guard expires. Never confirm while draining a queued byte: a
  // buffered suffix might have arrived before the apparent idle interval.
  void consume(uint8_t value, uint32_t now) {
    const bool separated = !haveByte_ || static_cast<uint32_t>(now - lastByteAt_) > GUARD_MS;
    if (pending_) pending_ = false; // Another byte during a drain: not an isolated HELLO.
    if (separated) matched_ = 0;
    const uint8_t expected[5] = {'H', 'E', 'L', 'L', 'O'};
    if (!matched_) {
      if (separated && value == 'H') matched_ = 1;
    } else if (value == expected[matched_]) {
      ++matched_;
    } else {
      matched_ = 0;
    }
    lastByteAt_ = now;
    haveByte_ = true;
    if (matched_ == 5) {
      matched_ = 0;
      pending_ = true;
    }
  }

  // If the firmware drains multiple bytes at once, they lack separate
  // arrival timestamps. A stalled loop could make a 100-ms-spaced HELLO
  // look like five immediately consecutive bytes. Reject the entire batch,
  // including any candidate carried over from earlier service passes.
  // Existing flashes from a previously confirmed receipt are unaffected.
  void rejectBufferedBatch(uint32_t now) {
    matched_ = 0;
    pending_ = false;
    lastByteAt_ = now;
    haveByte_ = true;
  }

  // The firmware polls only after draining the receive queue, including
  // during silence. Unsigned subtraction handles millis() counter rollover.
  bool poll(uint32_t now) {
    if (!pending_ || static_cast<uint32_t>(now - lastByteAt_) <= GUARD_MS) return false;
    pending_ = false;
    pulsesLeft_ = 3;
    lit_ = true;
    nextEdgeAt_ = now + 120U;
    return true;
  }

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
  static const uint32_t GUARD_MS = 25U;
  uint8_t matched_;
  uint32_t lastByteAt_;
  bool haveByte_;
  bool pending_;
  bool lit_;
  uint8_t pulsesLeft_;
  uint32_t nextEdgeAt_;
};

#endif
