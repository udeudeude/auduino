#!/bin/sh
# Adversarial compilation: make each incompatible "SoftModem" contract fail
# BEFORE firmware can be flashed. Uses the production sketch, not a reimplementation.
set -eu
bad() {
  setting="$1"
  out="${TMPDIR:-/tmp}/auduino-contract-rejected"
  log="${TMPDIR:-/tmp}/auduino-contract-error.log"
  if c++ -std=c++11 -Itests/fixtures "-D$setting" \
      tests/firmware-serial-isolation.cpp -o "$out" >"$log" 2>&1; then
    echo "FAIL: firmware accepted incompatible $setting" >&2
    exit 1
  fi
  if ! grep -q 'Auduino requires' "$log"; then
    echo "FAIL: unrelated compile error for $setting" >&2
    cat "$log" >&2
    exit 1
  fi
  echo "PASS: rejected incompatible $setting"
}
bad SOFT_MODEM_BAUD_RATE=1200
bad SOFT_MODEM_LOW_FREQ=4800
bad SOFT_MODEM_HIGH_FREQ=7000
bad SOFT_MODEM_RX_BUF_SIZE=16
bad SOFT_MODEM_DEBUG_ENABLE=1
bad SOFT_MODEM_MOVING_AVERAGE_ENABLE=1
echo 'PASS: all six original SoftModem interface violations fail closed'
