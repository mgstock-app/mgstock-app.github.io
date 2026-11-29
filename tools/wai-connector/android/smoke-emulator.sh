#!/usr/bin/env bash
set -euo pipefail
pkg="${2:-ar.com.gestlok.wai.backup}"
adb install "$1"
adb shell input keyevent KEYCODE_WAKEUP
adb shell wm dismiss-keyguard
adb shell am start -W -n "$pkg"/ar.com.gestlok.wai.backup.MainActivity
# Start-up and window transitions can cause a transient null accessibility root.
# Retry instead of treating the first UIAutomator error as failure.
dump_ui(){
  rm -f /tmp/wai-ui.xml
  adb shell rm -f /sdcard/wai-ui.xml
  adb shell uiautomator dump /sdcard/wai-ui.xml >/dev/null 2>&1 && adb pull /sdcard/wai-ui.xml /tmp/wai-ui.xml >/dev/null 2>&1 && test -s /tmp/wai-ui.xml
}
for i in $(seq 1 15); do
  if ! dump_ui; then sleep 2; continue; fi
  if grep -q 'Verificar instalación' /tmp/wai-ui.xml; then break; fi
  sleep 2
done
test -s /tmp/wai-ui.xml || { adb shell dumpsys activity activities | tail -45; exit 1; }
python3 - <<'PY'
import re, subprocess, xml.etree.ElementTree as ET
root=ET.parse('/tmp/wai-ui.xml')
n=next(x for x in root.iter('node') if x.attrib.get('text')=='Verificar instalación')
xy=list(map(int,re.findall(r'\d+',n.attrib['bounds'])))
subprocess.run(['adb','shell','input','tap',str((xy[0]+xy[2])//2),str((xy[1]+xy[3])//2)],check=True)
PY
for i in $(seq 1 24); do
  if ! dump_ui; then sleep 2; continue; fi
  if grep -q 'Instalación completa y verificada' /tmp/wai-ui.xml; then
    echo 'APK autónomo: runtime, transporte y cifrado comprobados sin vincular WhatsApp.'
    # Real emulator reboot, not an injected broadcast. No service or credentials
    # are fabricated: verify the receiver persisted the event without pairing.
    adb reboot
    timeout 120 adb wait-for-device
    for boot in $(seq 1 60); do
      if [[ "$(adb shell getprop sys.boot_completed | tr -d '\r')" == "1" ]]; then break; fi
      sleep 3
    done
    [[ "$(adb shell getprop sys.boot_completed | tr -d '\r')" == "1" ]]
    adb shell input keyevent KEYCODE_WAKEUP
    adb shell wm dismiss-keyguard
    sleep 10
    # Still unpaired: never start the background connector.
    if adb shell dumpsys activity services "$pkg" | grep -q 'ServiceRecord.*BackupService'; then
      echo 'ERROR: unpaired device started a connector'; exit 1
    fi
    adb shell am start -W -n "$pkg"/ar.com.gestlok.wai.backup.MainActivity
    for boot in $(seq 1 15); do
      if dump_ui && grep -q 'reinicio detectado' /tmp/wai-ui.xml && grep -q 'Todavía no está vinculado' /tmp/wai-ui.xml; then
        echo 'BOOT_COMPLETED real recibido y persistido; equipo sin vinculación permanece inactivo.'
        adb uninstall "$pkg"
        exit 0
      fi
      sleep 3
      adb shell am start -W -n "$pkg"/ar.com.gestlok.wai.backup.MainActivity >/dev/null
    done
    echo 'No se detectó la recepción real del reinicio.'
    cat /tmp/wai-ui.xml || true
    exit 1
  fi
  if grep -q 'No se pudo comprobar el runtime' /tmp/wai-ui.xml; then break; fi
  sleep 3
done
cat /tmp/wai-ui.xml || true
adb logcat -d -t 200
exit 1
