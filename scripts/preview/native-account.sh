#!/usr/bin/env bash
# This smoke test targets disposable simulator installations and a local HTTPS fixture.
set -euo pipefail
umask 077
platform=$1
[[ "$platform" == android || "$platform" == ios ]]
tmp=$(mktemp -d)
app=ai.cinaseek.app.staging
project=$(node scripts/preview/cinatoken-mobile.ts --fixture | tail -1)
test -d "$project"
cleanup_device() {
  if [[ -n "${server:-}" ]]; then kill "$server" 2>/dev/null || true; fi
  if [[ -n "${device:-}" ]]; then xcrun simctl delete "$device" || true; fi
  if [[ -n "${emulator_pid:-}" ]] && kill -0 "$emulator_pid" 2>/dev/null; then
    adb emu kill || kill "$emulator_pid" || true
  fi
  rm -f "$tmp/server.key" "$tmp/root.key"
}
trap cleanup_device EXIT
await_marker() {
  for i in {1..90}; do
    test ! -f "$tmp/failed" || { echo "WebView failed at $1"; return 1; }
    if test -f "$tmp/$1"; then echo "Verified $1"; return 0; fi
    kill -0 "$server" || return 1
    sleep 1
  done
  echo "Timeout waiting for $1"
  if [[ "$platform" == android ]]; then
    adb logcat -d -t 300 | grep -Ei 'Capacitor|chromium|AndroidRuntime' | tail -25 || true
  fi
  return 1
}
cat > "$tmp/ca.conf" <<CERT
[req]
distinguished_name = dn
x509_extensions = root
prompt = no
[dn]
CN = CinaSeek Temporary Simulator CA
[root]
basicConstraints = critical,CA:TRUE
keyUsage = critical,keyCertSign,cRLSign
CERT
openssl req -new -x509 -nodes -newkey rsa:2048 -sha256 -days 1 -config "$tmp/ca.conf" -keyout "$tmp/root.key" -out "$tmp/root.pem"
openssl req -new -nodes -newkey rsa:2048 -subj '/CN=127.0.0.1' -keyout "$tmp/server.key" -out "$tmp/server.csr"
printf '%s\n' 'subjectAltName=IP:127.0.0.1' 'extendedKeyUsage=serverAuth' 'basicConstraints=critical,CA:FALSE' > "$tmp/san"
openssl x509 -req -in "$tmp/server.csr" -CA "$tmp/root.pem" -CAkey "$tmp/root.key" -CAcreateserial -days 1 -sha256 -extfile "$tmp/san" -out "$tmp/server.pem"
node scripts/preview/native-account.mjs "$project" "$tmp" "$platform" &
server=$!
await_marker ready
if [[ "$platform" == ios ]]; then
  runtime=$(xcrun simctl list runtimes -j | node -pe 'JSON.parse(require("fs").readFileSync(0)).runtimes.filter(r=>r.isAvailable && r.identifier.includes(".iOS-")).at(-1).identifier')
  device=$(xcrun simctl create CinaSeekTest com.apple.CoreSimulator.SimDeviceType.iPhone-16 "$runtime")
  xcrun simctl boot "$device"
  xcrun simctl bootstatus "$device" -b
  xcrun simctl keychain "$device" add-root-cert "$tmp/root.pem"
  xcodebuild -quiet -project "$project/ios/App/App.xcodeproj" -scheme App -configuration Debug \
    -sdk iphonesimulator -destination "id=$device" -derivedDataPath "$tmp/build" CODE_SIGNING_ALLOWED=NO build
  xcrun simctl install "$device" "$tmp/build/Build/Products/Debug-iphonesimulator/App.app"
  xcrun simctl launch "$device" "$app"
  await_marker initial
  xcrun simctl launch "$device" com.apple.Preferences
  sleep 3
  touch "$tmp/approved"
  xcrun simctl launch "$device" "$app"
else
  export PATH="$ANDROID_HOME/emulator:$ANDROID_HOME/platform-tools:$ANDROID_HOME/cmdline-tools/latest/bin:$PATH"
  export ANDROID_AVD_HOME="$tmp/avd" ANDROID_SERIAL=emulator-5554
  mkdir -p "$ANDROID_AVD_HOME"
  test -r /dev/kvm && test -w /dev/kvm || sudo setfacl -m "u:$(id -un):rw" /dev/kvm
  image='system-images;android-35;default;x86_64'
  sdkmanager --install 'platforms;android-36' 'build-tools;36.0.0' "$image"
  echo no | avdmanager create avd -n CinaSeekTest -k "$image" -d pixel_6
  (cd "$project/android" && ./gradlew --no-daemon --max-workers=2 assembleDebug)
  adb start-server
  if adb devices | grep -q "^$ANDROID_SERIAL[[:space:]]"; then echo "Emulator port already in use"; exit 1; fi
  emulator -accel-check
  emulator -avd CinaSeekTest -port 5554 -no-window -no-audio -no-boot-anim -no-snapshot -no-metrics \
    -gpu swiftshader -accel on -cores 2 -memory 2048 -partition-size 2048 -feature -Vulkan > "$tmp/emulator.log" 2>&1 &
  emulator_pid=$!
  for i in {1..120}; do
    kill -0 "$emulator_pid" 2>/dev/null || break
    if [[ "$(timeout 5 adb shell getprop sys.boot_completed 2>/dev/null | tr -d '\r' || true)" == 1 ]]; then break; fi
    sleep 2
  done
  if [[ "$(timeout 5 adb shell getprop sys.boot_completed 2>/dev/null | tr -d '\r' || true)" != 1 ]]; then
    tail -60 "$tmp/emulator.log"
    adb devices
    exit 1
  fi
  adb shell input keyevent 82
  adb reverse tcp:9443 tcp:9443
  adb install "$project/android/app/build/outputs/apk/debug/app-debug.apk"
  adb shell am start -W -n "$app/ai.cinaseek.app.MainActivity"
  await_marker initial
  adb shell input keyevent KEYCODE_HOME
  sleep 3
  touch "$tmp/approved"
  adb shell am start -W -n "$app/ai.cinaseek.app.MainActivity"
fi
await_marker complete
echo "Native account smoke passed on $platform"
