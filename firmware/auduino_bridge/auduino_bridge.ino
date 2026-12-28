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

SoftModem modem;
ReceiptProof proof;
#if AUDUINO_SERIAL_DIAGNOSTICS
unsigned long received = 0;
#endif

void setup() {
  pinMode(LED_BUILTIN, OUTPUT);
  digitalWrite(LED_BUILTIN, LOW);
#if AUDUINO_SERIAL_DIAGNOSTICS
  Serial.begin(115200);
#endif
  modem.begin();
#if AUDUINO_SERIAL_DIAGNOSTICS
  Serial.println(F("Auduino SoftModem ready; transmit HELLO"));
#endif
}

void loop() {
  while (modem.available()) {
    int value = modem.read();
    if (value < 0) break;
    // Drain queued data before considering the trailing quiet guard complete.
    proof.consume(static_cast<uint8_t>(value), millis());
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
  const bool confirmed = proof.poll(millis());
#if AUDUINO_SERIAL_DIAGNOSTICS
  if (confirmed) Serial.println(F("CONFIRMED: isolated HELLO received"));
#else
  (void)confirmed;
#endif
  digitalWrite(LED_BUILTIN, proof.led(millis()) ? HIGH : LOW);
}
