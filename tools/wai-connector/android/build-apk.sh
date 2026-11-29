#!/usr/bin/env bash
set -euo pipefail
source_dir="$(cd "$(dirname "$0")" && pwd)"
out="${1:?Output directory required}"
mkdir -p "$out"
out="$(cd "$out" && pwd)"
if [[ "${WAI_ANDROID_RELEASE:-0}" != 0 ]]; then echo "La edición comercial requiere una firma permanente y aprobación después del ensayo"; exit 1; fi
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
tools="$ANDROID_HOME/build-tools/35.0.0"
android="$ANDROID_HOME/platforms/android-35/android.jar"
test -x "$tools/aapt2" && test -f "$android"
mkdir -p "$work/payload" "$work/apk/assets" "$work/apk/lib" "$work/classes" "$work/dex"
node "$source_dir/build-payload.mjs" "$work/payload"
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
"$tools/aapt2" link --manifest "$source_dir/AndroidManifest.xml" -I "$android" -o "$work/unaligned.apk"
(cd "$work/apk" && zip -q -r "$work/unaligned.apk" classes.dex assets lib)
"$tools/zipalign" -f -P 16 4 "$work/unaligned.apk" "$work/aligned.apk"
# Experimental APK uses an ephemeral, non-commercial test signature. A release
# key/verified device rehearsal is required before publishing a download to WAI.
keytool -genkeypair -keystore "$work/test.jks" -storepass changeit -keypass changeit -alias wai-test -keyalg RSA -keysize 2048 -validity 30 -dname 'CN=GESTLOK WAI Prueba, O=GESTLOK'
"$tools/apksigner" sign --ks "$work/test.jks" --ks-key-alias wai-test --ks-pass pass:changeit --key-pass pass:changeit --out "$out/GESTLOK-WAI-Android-PRUEBA.apk" "$work/aligned.apk"
"$tools/apksigner" verify --verbose "$out/GESTLOK-WAI-Android-PRUEBA.apk"
(cd "$out" && sha256sum GESTLOK-WAI-Android-PRUEBA.apk > SHA256SUMS)
cp "$work/payload"/runtime-*.json "$out/"
