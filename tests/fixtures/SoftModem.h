#ifndef AUDUINO_TEST_SOFTMODEM_H
#define AUDUINO_TEST_SOFTMODEM_H
#include <deque>
// Mirror the ORIGINAL upstream public configuration, and leave -D overrides
// intact so the negative-compile tests can attack each compatibility invariant.
#ifndef SOFT_MODEM_BAUD_RATE
#define SOFT_MODEM_BAUD_RATE 1225
#endif
#ifndef SOFT_MODEM_LOW_FREQ
#define SOFT_MODEM_LOW_FREQ 4900
#endif
#ifndef SOFT_MODEM_HIGH_FREQ
#define SOFT_MODEM_HIGH_FREQ 7350
#endif
#ifndef SOFT_MODEM_RX_BUF_SIZE
#define SOFT_MODEM_RX_BUF_SIZE 32
#endif
#ifndef SOFT_MODEM_DEBUG_ENABLE
#define SOFT_MODEM_DEBUG_ENABLE 0
#endif
#ifndef SOFT_MODEM_MOVING_AVERAGE_ENABLE
#define SOFT_MODEM_MOVING_AVERAGE_ENABLE 0
#endif
class SoftModem {
public:
  bool started = false;
  std::deque<int> bytes;
  void begin() { started = true; }
  int available() { return static_cast<int>(bytes.size()); }
  int read() { if(bytes.empty()) return -1; int b=bytes.front(); bytes.pop_front(); return b; }
};
#endif
