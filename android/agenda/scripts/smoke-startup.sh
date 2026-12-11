#!/usr/bin/env bash
set -euo pipefail
mkdir -p android-startup-evidence
apk="$(python3 -c 'import json; print("public"+json.load(open("public/downloads/sergod-agenda.json"))["path"])')"
package="cl.sergodstore.agenda"
component="$package/com.google.androidbrowserhelper.trusted.LauncherActivity"
adb shell getprop ro.build.version.release | tee android-startup-evidence/android-version.txt
adb shell pm list packages | grep -Ei 'chrome|browser|webview' | tee android-startup-evidence/browsers.txt || true
adb install -r "$apk"
adb logcat -c
adb shell am force-stop "$package"
adb shell am start -W -n "$component" | tee android-startup-evidence/launch.txt
sleep 8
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
echo 'La apertura del APK entregó el control al navegador Android sin cierre nativo.'
