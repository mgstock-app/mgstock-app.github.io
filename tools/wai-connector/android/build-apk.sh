#!/usr/bin/env bash
# APK autónomo de GESTLOK WAI (Node, dependencias y certificados incluidos).
#   WAI_EDICION=ensayo    (por defecto) paquete ar.com.gestlok.wai.backup.ensayo, solo Prueba,
#                         firma de prueba efímera. Para la prueba física.
#   WAI_EDICION=comercial paquete ar.com.gestlok.wai.backup, Producción y Prueba, firma
#                         permanente (ANDROID_KEYSTORE_B64 / ANDROID_KEYSTORE_PASS). Sin esos
#                         secretos se compila igual para verificarla, pero queda marcada
#                         SIN-FIRMA-PERMANENTE y la publicación la rechaza.
set -euo pipefail
source_dir="$(cd "$(dirname "$0")" && pwd)"
out="${1:?Output directory required}"
mkdir -p "$out"
out="$(cd "$out" && pwd)"
edicion="${WAI_EDICION:-ensayo}"
code="${WAI_VERSION_CODE:-1}"
[[ "$edicion" == ensayo || "$edicion" == comercial ]] || { echo "Edición inválida"; exit 1; }
[[ "$code" =~ ^[0-9]{1,9}$ ]] || { echo "Versión inválida"; exit 1; }
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
tools="$ANDROID_HOME/build-tools/35.0.0"
android="$ANDROID_HOME/platforms/android-35/android.jar"
test -x "$tools/aapt2" && test -f "$android"
mkdir -p "$work/payload" "$work/apk/assets" "$work/apk/lib" "$work/classes" "$work/dex"
WAI_EDICION="$edicion" node "$source_dir/build-payload.mjs" "$work/payload"
# Optional native image codecs are not compatible with Android; Baileys handles
# the absence of optional codecs. Actual media sends are part of the physical trial.
(cd "$work/payload" && npm ci --omit=optional --ignore-scripts --no-audit --no-fund && rm -rf node_modules/.bin)
if find "$work/payload/node_modules" -type f -name '*.node' | grep -q .; then
  echo 'Unexpected host-native addon in Android payload'; exit 1
fi
for abi in arm64-v8a x86_64; do
  python3 "$source_dir/android-runtime.py" "$abi" "$work/apk/lib/$abi" "$work/payload"
done
# Assets include all JS dependencies, CA bundle and provenance. No runtime install.
(cd "$work/payload" && zip -q -r "$work/apk/assets/connector.zip" .)
javac -source 8 -target 8 -classpath "$android" -d "$work/classes" $(find "$source_dir/src" -name '*.java')
"$tools/d8" --lib "$android" --min-api 26 --output "$work/dex" $(find "$work/classes" -name '*.class')
cp "$work/dex/classes.dex" "$work/apk/"
if [[ "$edicion" == comercial ]]; then
  label='GESTLOK WAI Respaldo'; name="1.0.$code"; apk=GESTLOK-WAI-Android.apk; rename=()
else
  label='GESTLOK WAI Respaldo · ENSAYO'; name="1.0.$code-ensayo"; apk=GESTLOK-WAI-ENSAYO-Android.apk
  # Distinct application id: the trial can never replace or be confused with the commercial app.
  rename=(--rename-manifest-package ar.com.gestlok.wai.backup.ensayo)
fi
sed -e "s/@VERSION_CODE@/$code/" -e "s/@VERSION_NAME@/$name/" -e "s/@LABEL@/$label/" "$source_dir/AndroidManifest.xml" > "$work/AndroidManifest.xml"
if grep -q '@[A-Z_]*@' "$work/AndroidManifest.xml"; then echo 'Manifest incompleto'; exit 1; fi
"$tools/aapt2" link --manifest "$work/AndroidManifest.xml" -I "$android" "${rename[@]}" -o "$work/unaligned.apk"
(cd "$work/apk" && zip -q -r "$work/unaligned.apk" classes.dex assets lib)
"$tools/zipalign" -f -P 16 4 "$work/unaligned.apk" "$work/aligned.apk"
firma=ensayo
if [[ "$edicion" == comercial ]]; then firma=SIN-FIRMA-PERMANENTE; fi
if [[ "$edicion" == comercial && -n "${ANDROID_KEYSTORE_B64:-}" && -n "${ANDROID_KEYSTORE_PASS:-}" ]]; then
  # Permanent key: decoded only inside the temporary work directory.
  # Pasted secrets may carry spaces or line breaks; neither appears in base64 or in the key's password.
  umask 077
  printf '%s' "$ANDROID_KEYSTORE_B64" | tr -d '[:space:]' | base64 -d > "$work/release.p12"
  ks_pass="$(printf '%s' "$ANDROID_KEYSTORE_PASS" | tr -d '[:space:]')"
  # Non-secret diagnostics: keystore file digest and password length only.
  echo "Clave permanente: archivo $(sha256sum "$work/release.p12" | cut -c1-12)…, contraseña de ${#ks_pass} caracteres"
  if KS_PASS="$ks_pass" "$tools/apksigner" sign --ks "$work/release.p12" --ks-type PKCS12 --ks-key-alias gestlok-wai --ks-pass env:KS_PASS --key-pass env:KS_PASS --out "$out/$apk" "$work/aligned.apk" 2>/dev/null; then
    firma=permanente
  else
    # A wrong secret blocks only the commercial publication, never the trial build.
    echo "::warning::La clave permanente no abrió: revisá ANDROID_KEYSTORE_PASS. El APK comercial queda SIN-FIRMA-PERMANENTE y no se puede publicar."
  fi
fi
if [[ "$firma" != permanente ]]; then
  # Ephemeral, non-commercial signature: each build must be reinstalled.
  keytool -genkeypair -keystore "$work/test.jks" -storepass changeit -keypass changeit -alias wai-test -keyalg RSA -keysize 2048 -validity 30 -dname 'CN=GESTLOK WAI Prueba, O=GESTLOK' >/dev/null 2>&1
  "$tools/apksigner" sign --ks "$work/test.jks" --ks-key-alias wai-test --ks-pass pass:changeit --key-pass pass:changeit --out "$out/$apk" "$work/aligned.apk"
fi
"$tools/apksigner" verify --verbose "$out/$apk" >/dev/null
cert=$("$tools/apksigner" verify --print-certs "$out/$apk" | sed -n 's/^Signer #1 certificate SHA-256 digest: //p')
expected=$(tr -d '[:space:]' < "$source_dir/release-cert.sha256")
if [[ "$firma" == permanente && "$cert" != "$expected" ]]; then echo "La firma no coincide con la clave permanente registrada"; exit 1; fi
printf '{"edicion":"%s","firma":"%s","paquete":"%s","version":"%s","certificado":"%s"}\n' "$edicion" "$firma" "$([[ "$edicion" == comercial ]] && echo ar.com.gestlok.wai.backup || echo ar.com.gestlok.wai.backup.ensayo)" "$name" "$cert" > "$out/firma.json"
(cd "$out" && sha256sum "$apk" > SHA256SUMS-Android.txt)
cp "$work/payload"/runtime-*.json "$out/"
cat "$out/firma.json"
