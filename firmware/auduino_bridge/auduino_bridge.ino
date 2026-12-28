// Auduino first-stage raw SoftModem receive test.
// Requires arms22 SoftModem library on an ATmega328P Arduino Uno.
// The built-in LED flashes three times ONLY for an isolated HELLO receive.
// Keep UART diagnostics OFF by default: each received SoftModem byte previously
// generated several Serial writes and TX interrupts while the comparator and
// Timer2 interrupts were attempting to recover a 1225-baud waveform.
// Re-enable explicit USB traces at compile time with
// -DAUDUINO_SERIAL_DIAGNOSTICS=1. This is not a measurement of edge loss.
#ifndef AUDUINO_SERIAL_DIAGNOSTICS
#define AUDUINO_SERIAL_DIAGNOSTICS 0
#endif

#include <SoftModem.h>
#include "ReceiptProof.h"

// Fail closed if a similarly named or modified modem library is installed.
// The original arms22 receive timing and pin contract are part of the wire
// protocol: a successful sketch build alone does not establish interoperability.
#if !defined(SOFT_MODEM_BAUD_RATE) || !defined(SOFT_MODEM_LOW_FREQ) || \
    !defined(SOFT_MODEM_HIGH_FREQ) || !defined(SOFT_MODEM_RX_BUF_SIZE) || \
    !defined(SOFT_MODEM_DEBUG_ENABLE) || !defined(SOFT_MODEM_MOVING_AVERAGE_ENABLE)
#error "Auduino requires the original arms22 SoftModem 1.0.0 configuration macros"
#endif
#if SOFT_MODEM_BAUD_RATE != 1225 || SOFT_MODEM_LOW_FREQ != 4900 || \
    SOFT_MODEM_HIGH_FREQ != 7350 || SOFT_MODEM_RX_BUF_SIZE != 32
#error "Auduino requires original 1225-baud 4900/7350-Hz SoftModem and 32-byte ring"
#endif
#if SOFT_MODEM_DEBUG_ENABLE != 0 || SOFT_MODEM_MOVING_AVERAGE_ENABLE != 0
#error "Auduino requires original SoftModem receive filters and debug LED disabled"
#endif

SoftModem modem;
ReceiptProof proof;
// The stock ATmega328P digitalWrite() briefly masks interrupts, even when
// asked to write the pin's existing value. Comparator tone edges are timing
// sensitive. Only touch the LED port when the three-flash proof changes it.
bool ledIsHigh=false;
// Timer0 also powers millis(). On the Uno, each millis() call briefly
// disables interrupts to read a 32-bit value atomically. The previous idle
// loop called it twice on EVERY spin, needlessly delaying comparator edges.
// TCNT0 is a free-running 8-bit hardware register: reading it does NOT mask
// interrupts. Advance receipt/LED bookkeeping about every 512 microseconds
// (128 timer ticks at 16 MHz / 64 prescaler), or immediately if bytes queue.
uint8_t lastServiceTick=0;
#if AUDUINO_SERIAL_DIAGNOSTICS
unsigned long received = 0;
#endif

void setup() {
  pinMode(LED_BUILTIN, OUTPUT);
  digitalWrite(LED_BUILTIN, LOW);
  ledIsHigh=false;
#if AUDUINO_SERIAL_DIAGNOSTICS
  Serial.begin(115200);
#endif
  modem.begin();
  lastServiceTick=TCNT0;
#if AUDUINO_SERIAL_DIAGNOSTICS
  Serial.println(F("Auduino SoftModem ready; transmit HELLO"));
#endif
}

void loop() {
  const uint8_t timerTick=TCNT0;
  if (!modem.available() &&
      static_cast<uint8_t>(timerTick-lastServiceTick)<128U) return;
  lastServiceTick=timerTick;
  // A single time snapshot covers the entire buffered batch and the LED
  // proof. Never repeatedly mask interrupts while spinning or per byte.
  const uint32_t now=millis();
  uint8_t drained=0;
  while (modem.available()) {
    int value = modem.read();
    if (value < 0) break;
    // Drain queued data before considering the trailing quiet guard complete.
    proof.consume(static_cast<uint8_t>(value), now);
    // Saturate at two: only "more than one" matters, never a byte count.
    if(drained<2)++drained;
#if AUDUINO_SERIAL_DIAGNOSTICS
    ++received;
    Serial.print(F("RX #"));
    Serial.print(received);
    Serial.print(F(": 0x"));
    if (value < 16) Serial.print('0');
    Serial.println(value, HEX);
#endif
    // Echo remains disabled pending electrical verification of the mic return.
  }
  // Backlogged bytes all received the same software timestamp. Never
  // certify their spacing as an isolated HELLO; fail closed before poll().
  if(drained>1)proof.rejectBufferedBatch(now);
  const bool confirmed = proof.poll(now);
#if AUDUINO_SERIAL_DIAGNOSTICS
  if (confirmed) Serial.println(F("CONFIRMED: isolated HELLO received"));
#else
  (void)confirmed;
#endif
  const bool nextLed=proof.led(now);
  if(nextLed!=ledIsHigh){
    digitalWrite(LED_BUILTIN, nextLed ? HIGH : LOW);
    ledIsHigh=nextLed;
  }
}
