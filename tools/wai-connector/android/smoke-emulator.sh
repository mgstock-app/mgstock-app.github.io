#!/usr/bin/env bash
set -euo pipefail
adb install "$1"
adb shell am start -n ar.com.gestlok.wai.backup/.MainActivity
for i in $(seq 1 15); do
  adb shell uiautomator dump /sdcard/wai-ui.xml >/dev/null
  adb pull /sdcard/wai-ui.xml /tmp/wai-ui.xml >/dev/null
  if grep -q 'Verificar instalación' /tmp/wai-ui.xml; then break; fi
  sleep 2
done
python3 - <<'PY'
import re, subprocess, xml.etree.ElementTree as ET
root=ET.parse('/tmp/wai-ui.xml')
n=next(x for x in root.iter('node') if x.attrib.get('text')=='Verificar instalación')
xy=list(map(int,re.findall(r'\d+',n.attrib['bounds'])))
subprocess.run(['adb','shell','input','tap',str((xy[0]+xy[2])//2),str((xy[1]+xy[3])//2)],check=True)
PY
for i in $(seq 1 24); do
  adb shell uiautomator dump /sdcard/wai-ui.xml >/dev/null
  adb pull /sdcard/wai-ui.xml /tmp/wai-ui.xml >/dev/null
  if grep -q 'Instalación completa y verificada' /tmp/wai-ui.xml; then
    echo 'APK autónomo: runtime, transporte y cifrado comprobados sin vincular WhatsApp.'
    adb uninstall ar.com.gestlok.wai.backup
    exit 0
  fi
  if grep -q 'No se pudo comprobar el runtime' /tmp/wai-ui.xml; then break; fi
  sleep 3
done
cat /tmp/wai-ui.xml
adb logcat -d -t 200
exit 1
