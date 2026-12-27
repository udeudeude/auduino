// Auduino first-stage SoftModem receive/transmit bridge.
// Requires arms22 SoftModem library on an ATmega328P Arduino Uno.
// USB Serial is for bench diagnostics only; the final system needs no computer.
#include <SoftModem.h>
SoftModem modem;
unsigned long received = 0;
void setup() {
  pinMode(LED_BUILTIN, OUTPUT);
  Serial.begin(115200);
  modem.begin();
  Serial.println(F("Auduino SoftModem ready"));
}
void loop() {
  while (modem.available()) {
    int value = modem.read();
    if (value < 0) break;
    ++received;
    digitalWrite(LED_BUILTIN, !digitalRead(LED_BUILTIN));
    Serial.print(F("RX #"));
    Serial.print(received);
    Serial.print(F(": 0x"));
    if (value < 16) Serial.print('0');
    Serial.println(value, HEX);
    // Echo only once a bidirectional TRRS interface has been verified.
    // modem.write((uint8_t)value);
  }
}
