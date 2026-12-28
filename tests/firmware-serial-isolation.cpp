// Compile the ACTUAL Arduino sketch twice against deterministic receive and
// UART mocks. Default firmware must receive the packet with zero USB output;
// opting into diagnostics must preserve the original per-byte hex trace.
#include <assert.h>
#include <stdint.h>
#include <string>
#include <vector>
#include <iostream>
#define LED_BUILTIN 13
#define OUTPUT 1
#define HIGH 1
#define LOW 0
#define HEX 16
#define F(s) s
static uint32_t now_ms=0;
static int led_state=-1;
static int pin_config=-1;
static uint32_t pin_writes=0;
uint32_t millis() { return now_ms; }
void pinMode(int pin,int config) { assert(pin==LED_BUILTIN); pin_config=config; }
void digitalWrite(int pin,int value) { assert(pin==LED_BUILTIN); led_state=value; ++pin_writes; }
struct FakeSerial {
  int started = 0;
  std::vector<std::string> writes;
  void begin(int baud) { started=baud; }
  void print(const char* v) { writes.push_back(v); }
  void print(char v) { writes.push_back(std::string(1,v)); }
  void print(unsigned long v) { writes.push_back(std::to_string(v)); }
  void println(const char* v) { writes.push_back(std::string(v)+"\n"); }
  void println(int v,int radix) { assert(radix==HEX); const char hex[]="0123456789ABCDEF";std::string s;do{s.insert(s.begin(),hex[v%16]);v/=16;}while(v);writes.push_back(s+"\n"); }
} Serial;
#include "../firmware/auduino_bridge/auduino_bridge.ino"
int main() {
  setup();
  assert(modem.started&&pin_config==OUTPUT&&led_state==LOW);
  // Hostile idle load: on the Uno, digitalWrite() temporarily disables
  // interrupts. Rewriting an already-low LED every loop can delay the
  // comparator ISR during sensitive tone-edge timing.
  const uint32_t initialWrites=pin_writes;
  assert(initialWrites==1);
  for(int i=0;i<5000;++i)loop();
  assert(pin_writes==initialWrites &&
    "idle receiver must not continually rewrite the unchanged LED");
#if AUDUINO_SERIAL_DIAGNOSTICS
  assert(Serial.started==115200);
  assert(Serial.writes.size()==1);
#else
  assert(Serial.started==0);
  assert(Serial.writes.empty());
#endif
  now_ms=1000;
  for(char c:std::string("HELLO"))modem.bytes.push_back(c);
  loop();
  assert(modem.bytes.empty());
  assert(led_state==LOW); // Not confirmed while trailing guard is open.
  now_ms=1025;loop();assert(led_state==LOW);
  now_ms=1026;loop();assert(led_state==HIGH);
  now_ms=1146;loop();assert(led_state==LOW);
  now_ms=1266;loop();assert(led_state==HIGH);
  now_ms=1386;loop();assert(led_state==LOW);
  now_ms=1506;loop();assert(led_state==HIGH);
  now_ms=1626;loop();assert(led_state==LOW);
  assert(pin_writes==initialWrites+6 &&
    "three flashes require exactly six state transitions");
  now_ms=3000;
  for(int i=0;i<5000;++i)loop();
  assert(pin_writes==initialWrites+6 &&
    "post-confirmation idle must not create unnecessary LED writes");
#if AUDUINO_SERIAL_DIAGNOSTICS
  // One startup line, four writes per received byte plus the receipt line.
  assert(Serial.writes.size()==1+5*4+1);
  assert(Serial.writes[1]=="RX #"&&Serial.writes[4]=="48\n");
  assert(Serial.writes.back()=="CONFIRMED: isolated HELLO received\n");
#else
  assert(Serial.writes.empty());
#endif
  std::cout << "PASS: default UART-quiet receive and guarded LED proof" <<
#if AUDUINO_SERIAL_DIAGNOSTICS
    " with opt-in USB traces\n";
#else
    " without any USB writes\n";
#endif
}
