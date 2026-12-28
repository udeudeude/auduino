// Auduino first-stage raw SoftModem receive test.
// Requires arms22 SoftModem library on an ATmega328P Arduino Uno.
// The built-in LED flashes three times ONLY for an isolated HELLO receive.
// USB Serial is an optional diagnostic; the confirmation works standalone.
#include <SoftModem.h>
#include "ReceiptProof.h"

SoftModem modem;
ReceiptProof proof;
unsigned long received = 0;

void setup() {
  pinMode(LED_BUILTIN, OUTPUT);
  digitalWrite(LED_BUILTIN, LOW);
  Serial.begin(115200);
  modem.begin();
  Serial.println(F("Auduino SoftModem ready; transmit HELLO"));
}

void loop() {
  while (modem.available()) {
    int value = modem.read();
    if (value < 0) break;
    ++received;
    // Drain every queued byte before considering the quiet guard complete.
    proof.consume(static_cast<uint8_t>(value), millis());
    Serial.print(F("RX #"));
    Serial.print(received);
    Serial.print(F(": 0x"));
    if (value < 16) Serial.print('0');
    Serial.println(value, HEX);
    // Echo remains disabled pending electrical verification of the mic return.
  }
  // Poll even in silence; the last byte alone cannot prove packet isolation.
  if (proof.poll(millis())) Serial.println(F("CONFIRMED: isolated HELLO received"));
  digitalWrite(LED_BUILTIN, proof.led(millis()) ? HIGH : LOW);
}
