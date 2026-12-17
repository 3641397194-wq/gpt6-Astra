#!/usr/bin/env bash
# Copyright (C) 2026 ColdCoffee contributors.
# SPDX-License-Identifier: GPL-3.0-only

set -o pipefail

for attempt in 1 2; do
  echo "::group::Android instrumentation attempt ${attempt}/2"
  if bash mobile/android/gradlew -p mobile/android --no-daemon :app:connectedDebugAndroidTest; then
    echo "::endgroup::"
    exit 0
  else
    status=$?
  fi
  echo "::endgroup::"

  if [ "$attempt" -eq 2 ]; then
    exit "$status"
  fi

  echo "Instrumentation attempt ${attempt} failed; resetting the synthetic debug app before retry."
  timeout 15 adb shell am force-stop com.coldcoffee.mobile.debug || true
  timeout 15 adb shell pm clear com.coldcoffee.mobile.debug || true
  timeout 15 adb logcat -d -t 200 > "$RUNNER_TEMP/android-log-attempt-${attempt}.txt" || true
  if ! timeout 15 adb get-state 2>/dev/null | grep -qx "device"; then
    echo "::error::Android emulator is offline after attempt ${attempt}; aborting retry instead of hanging."
    find /tmp/android-runner/emu-crash* -maxdepth 3 -ls 2>/dev/null || true
    ps aux | grep -iE 'qemu|emulator' | grep -v grep || true
    exit "$status"
  fi
  sleep 8
done
