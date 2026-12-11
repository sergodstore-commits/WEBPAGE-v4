#!/usr/bin/env bash
set -euo pipefail
mkdir -p android-startup-evidence
apk="$(python3 -c 'import json; print("public"+json.load(open("public/downloads/sergod-agenda.json"))["path"])')"
package="cl.sergodstore.agenda"
component="$package/com.google.androidbrowserhelper.trusted.LauncherActivity"
adb shell getprop ro.build.version.release | tee android-startup-evidence/android-version.txt
adb shell pm list packages | grep -Ei 'chrome|browser|webview' | tee android-startup-evidence/browsers.txt || true
# Exercise the actual signed update, preserving Android notification permission.
baseline="android/agenda/fixtures/sergod-agenda-1.0.0.apk"
if [[ -f "$baseline" ]]; then
  adb install -r "$baseline"
  adb shell pm grant "$package" android.permission.POST_NOTIFICATIONS
fi
adb install -r "$apk"
adb shell dumpsys package "$package" > android-startup-evidence/package-after-update.txt
if [[ -f "$baseline" ]]; then
  grep -F 'android.permission.POST_NOTIFICATIONS: granted=true' android-startup-evidence/package-after-update.txt
fi
# Skip Chrome's first-run wizard only in this disposable emulator. TLS and domain
# verification stay enabled, and no owner account or session is provided.
adb shell am set-debug-app --persistent com.android.chrome
adb shell 'echo "_ --no-first-run --no-default-browser-check --disable-fre" > /data/local/tmp/chrome-command-line'
adb logcat -c
adb shell am force-stop "$package"
adb shell am start -W -n "$component" | tee android-startup-evidence/launch.txt
# A cold emulator can take longer to paint the web UI. Verify the actual login,
# rather than accepting the transient native splash as a completed launch.
login_ready=false
for attempt in $(seq 1 12); do
  adb shell uiautomator dump /sdcard/agenda-window.xml >/dev/null 2>&1 || true
  adb pull /sdcard/agenda-window.xml android-startup-evidence/window.xml >/dev/null 2>&1 || true
  if grep -Eq 'Correo electr|Contrase' android-startup-evidence/window.xml 2>/dev/null; then
    login_ready=true
    break
  fi
  sleep 3
done
adb logcat -b crash -d | tee android-startup-evidence/crash.txt
adb logcat -d -s AndroidRuntime TWALauncherActivity TwaProviderPicker TwaLauncher > android-startup-evidence/startup-log.txt
adb shell dumpsys activity activities > android-startup-evidence/activities.txt
adb shell uiautomator dump /sdcard/agenda-window.xml || true
adb pull /sdcard/agenda-window.xml android-startup-evidence/window.xml || true
adb exec-out screencap -p > android-startup-evidence/screen.png
if grep -F "Process: $package" android-startup-evidence/crash.txt; then
  echo 'El APK sufrió un cierre nativo al abrir.' >&2
  exit 1
fi
if grep -E 'Error:|Exception' android-startup-evidence/launch.txt; then exit 1; fi
grep -E 'mResumedActivity|topResumedActivity' android-startup-evidence/activities.txt | tee android-startup-evidence/foreground.txt
grep -Eq 'com.android.chrome|org.chromium.chrome' android-startup-evidence/foreground.txt
if [[ "$login_ready" != true ]]; then
  echo 'No se llegó al acceso privado de la agenda dentro del plazo.' >&2
  exit 1
fi
echo 'La apertura del APK llegó al acceso privado de la agenda sin cierre nativo.'
