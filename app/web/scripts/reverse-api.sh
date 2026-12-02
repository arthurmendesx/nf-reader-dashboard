#!/usr/bin/env bash
# Points ports 8081 (Metro) and 3333 (API, `pnpm pipeline serve`) of every connected
# Android device at this machine, so Expo Go and the app reach them at 127.0.0.1 over USB.
# The tunnels die whenever the USB connection resets: run this again
# ("Checking for new update..." forever, or "Failed to download remote update").
#
# Never starts an adb server: under WSL a Linux adb server takes port 5037 and cannot
# see Windows USB devices, so the phone vanishes from `adb devices`. The server must be
# the Windows one (Android Studio starts it, or `adb.exe start-server` in Windows).

PORTS="8081 3333"

if ! (exec 3<>/dev/tcp/127.0.0.1/5037) 2>/dev/null; then
  echo "reverse-api: no adb server on 5037. Open Android Studio (or run adb.exe start-server on Windows) and run again."
  exit 0
fi

DEVICES=$(adb devices | awk 'NR > 1 && $2 == "device" { print $1 }')

if [ -z "$DEVICES" ]; then
  echo "reverse-api: no device connected (USB debugging on and authorized?)."
  exit 0
fi

for serial in $DEVICES; do
  for port in $PORTS; do
    adb -s "$serial" reverse "tcp:$port" "tcp:$port" >/dev/null && echo "reverse-api: $serial -> localhost:$port"
  done
done
