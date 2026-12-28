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
// Fake the Uno's free-running Timer0 count independently of wall-clock time.
static volatile uint8_t TCNT0=0;
static uint32_t millis_reads=0;
static int led_state=-1;
static int pin_config=-1;
static uint32_t pin_writes=0;
uint32_t millis() { ++millis_reads; return now_ms; }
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
// Each explicit step advances the free-running hardware timer at least half a
// wrap so that deferred receipt/LED service is due even across millis gaps.
static void advance(uint32_t t) {
  now_ms=t;
  TCNT0=static_cast<uint8_t>(TCNT0+128U);
  loop();
}
int main() {
  setup();
  assert(modem.started&&pin_config==OUTPUT&&led_state==LOW);
  // Hostile idle load: on the Uno, digitalWrite() temporarily disables
  // interrupts. Rewriting an already-low LED every loop can delay the
  // comparator ISR during sensitive tone-edge timing.
  const uint32_t initialWrites=pin_writes;
  const uint32_t initialMillisReads=millis_reads;
  assert(initialWrites==1);
  for(int i=0;i<5000;++i)loop();
  assert(pin_writes==initialWrites &&
    "idle receiver must not continually rewrite the unchanged LED");
  // millis() on AVR briefly disables interrupts to atomically read Timer0.
  // Busy-looping two reads on every idle iteration can delay the original
  // SoftModem analog-comparator ISR much more often than the former LED bug.
  assert(millis_reads==initialMillisReads &&
    "idle receiver must not mask comparator interrupts by repeatedly calling millis");
#if AUDUINO_SERIAL_DIAGNOSTICS
  assert(Serial.started==115200);
  assert(Serial.writes.size()==1);
#else
  assert(Serial.started==0);
  assert(Serial.writes.empty());
#endif
  // Attack: modem ISR has collected five bytes while the foreground loop
  // was delayed. Their real spacing is unknowable from the shared snapshot.
  // In the old firmware this false "isolated HELLO" flashed after 26 ms.
  const std::string hello="HELLO";
  now_ms=1000;
  for(char c:hello)modem.bytes.push_back(c);
  loop();
  assert(modem.bytes.empty());
  assert(millis_reads==initialMillisReads+1 &&
    "the whole buffered receive must still use one millis snapshot");
  assert(led_state==LOW);
  advance(1030);
  assert(led_state==LOW &&
    "backlogged HELLO must not masquerade as a timed, isolated receipt");

  // Ordinary sequential on-wire delivery still confirms. A five-byte
  // SoftModem message at 1225 baud arrives about 8 ms per character.
  for(size_t i=0;i<hello.size();++i){
    now_ms=2000+static_cast<uint32_t>(i)*9;
    modem.bytes.push_back(hello[i]);
    loop();
    assert(modem.bytes.empty());
  }
  assert(millis_reads==initialMillisReads+7 &&
    "one buffered batch, one quiet poll and five individual bytes");
  assert(led_state==LOW);
  advance(2061);assert(led_state==LOW);
  advance(2062);assert(led_state==HIGH);
  advance(2182);assert(led_state==LOW);
  advance(2302);assert(led_state==HIGH);
  advance(2422);assert(led_state==LOW);
  advance(2542);assert(led_state==HIGH);
  advance(2662);assert(led_state==LOW);
  assert(pin_writes==initialWrites+6 &&
    "three flashes require exactly six state transitions");
  advance(3000);
  const uint32_t finalMillisReads=millis_reads;
  for(int i=0;i<5000;++i)loop();
  assert(millis_reads==finalMillisReads &&
    "post-receipt idle must not continuously mask comparator interrupts");
  assert(pin_writes==initialWrites+6 &&
    "post-confirmation idle must not create unnecessary LED writes");
  // A half-wrap timer gate must behave across the actual 8-bit counter
  // rollover (250 -> 121 = 127 ticks, 250 -> 122 = 128 ticks).
  // First establish a last serviced Timer0 count near rollover through the
  // public loop, without depending on the firmware's internal state name.
  // Reestablish a serviced count half a wrap away. The new burst-rejection
  // fixture changed the number of previous service calls; the rollover test
  // must not depend on that incidental count.
  TCNT0=static_cast<uint8_t>(TCNT0+128U);
  loop();
  TCNT0=250;
  loop();
  const uint32_t beforeWrap=millis_reads;
  TCNT0=121;
  loop();
  assert(millis_reads==beforeWrap &&
    "Timer0 gate must not fire at 127 elapsed ticks across rollover");
  TCNT0=122;
  loop();
  assert(millis_reads==beforeWrap+1 &&
    "Timer0 gate must fire at 128 elapsed ticks across rollover");
#if AUDUINO_SERIAL_DIAGNOSTICS
  // One startup line, four writes per byte across rejected and valid batches,
  // and exactly one successful receipt line.
  assert(Serial.writes.size()==1+10*4+1);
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
