#ifndef AUDUINO_TEST_SOFTMODEM_H
#define AUDUINO_TEST_SOFTMODEM_H
#include <deque>
class SoftModem {
public:
  bool started = false;
  std::deque<int> bytes;
  void begin() { started = true; }
  int available() { return static_cast<int>(bytes.size()); }
  int read() { if(bytes.empty()) return -1; int b=bytes.front(); bytes.pop_front(); return b; }
};
#endif
