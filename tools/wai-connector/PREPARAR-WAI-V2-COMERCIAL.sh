#!/data/data/com.termux/files/usr/bin/bash
# Preparation only: versioned commercial central code, never starts WhatsApp or contacts Supabase.
set -euo pipefail
umask 077
REV="${1:-}"
MODE="${2:-}"
if [[ ! "$REV" =~ ^[0-9a-f]{40}$ ]] || [[ $# -gt 2 ]] || [[ "$MODE" != "" && "$MODE" != "--native" && "$MODE" != "--polls" ]]; then
  echo "Indicá una revisión completa de GitHub autorizada para WAI comercial." >&2
  exit 2
fi
if ! command -v curl >/dev/null || ! command -v node >/dev/null || ! command -v npm >/dev/null; then
  echo "Faltan curl, Node.js o npm. No se instaló ni se inició WAI." >&2
  exit 2
fi
node -e 'if (Number(process.versions.node.split(".")[0]) < 24) process.exit(1)' || {
  echo "Se necesita Node.js 24 o superior para esta preparación." >&2; exit 2;
}
if ! command -v flock >/dev/null || ! flock --version >/dev/null 2>&1; then
  echo "Falta el bloqueo seguro 'flock'. Instalá util-linux en Termux antes de preparar WAI." >&2; exit 2
fi
BASE="$HOME/.gestlok-wai-v2-comercial"
DEST="$BASE/$REV"
mkdir -p -- "$BASE"
if [[ -L "$BASE" ]] || [[ -e "$DEST" ]]; then
  echo "La preparación ya existe o el directorio no es válido. No se reemplaza nada." >&2
  exit 2
fi
TMP="$(mktemp -d "$BASE/.preparacion.XXXXXXXX")"
cleanup() { if [[ -n "${TMP:-}" ]] && [[ "$TMP" == "$BASE"/.preparacion.* ]]; then rm -rf -- "$TMP"; fi; }
trap cleanup EXIT
# Allowlist only, no script from a local or remote command can execute automatically.
FILES=(
 v2-actual-central-registry.mjs v2-commercial-supervisor.mjs v2-lease-fence.mjs
 v2-actual-commercial-runtime.mjs v2-device-lifecycle.mjs v2-device-state.mjs
 v2-http-client-commercial.mjs v2-wa-commercial.mjs v2-native-menu-candidate.mjs v2-commercial-poll-menu.mjs v2-derived-device-token.mjs v2-commercial-media.mjs
 v2-runtime-commercial.mjs v2-continuidad-client.mjs v2-continuidad-state.mjs v2-continuidad-budget.mjs v2-pairing-commercial.mjs v2-commercial-qr-crypto.mjs
 v2-private-root.mjs v2-auth-standalone.mjs v2-windows-commercial-retire.mjs v2-commercial-cli.mjs v2-pc-enlace.mjs v2-pc-asistente.mjs v2-commercial-release.json
 v2-qa-package.json v2-qa-package-lock.json
)
if [[ "$MODE" == "--native" || "$MODE" == "--polls" ]]; then FILES+=(v2-native-package.json v2-native-package-lock.json); fi
if [[ "$MODE" == "--polls" ]]; then FILES+=(v2-commercial-poll-menu.test.mjs v2-commercial-media-category.test.mjs); fi
for FILE in "${FILES[@]}"; do
 curl --fail --silent --show-error --location --proto '=https' --proto-redir '=https' --max-time 30 \
 "https://raw.githubusercontent.com/mgstock-app/mgstock-app.github.io/$REV/tools/wai-connector/$FILE" -o "$TMP/$FILE"
 case "$FILE" in *.mjs|*.cjs) node --check "$TMP/$FILE";; esac
done
if [[ "$MODE" == "--native" || "$MODE" == "--polls" ]]; then
 mv -- "$TMP/v2-native-package.json" "$TMP/package.json"
 mv -- "$TMP/v2-native-package-lock.json" "$TMP/package-lock.json"
else
 mv -- "$TMP/v2-qa-package.json" "$TMP/package.json"
 mv -- "$TMP/v2-qa-package-lock.json" "$TMP/package-lock.json"
fi
(cd "$TMP" && npm ci --omit=dev --ignore-scripts --no-audit --no-fund)
if [[ "$MODE" == "--polls" ]]; then
 (cd "$TMP" && WAI_POLL_BAILEYS=baileys node --test v2-commercial-poll-menu.test.mjs v2-commercial-media-category.test.mjs)
 (cd "$TMP" && node --input-type=module -e 'import{readFileSync,writeFileSync}from"node:fs";import{loadCommercialWaLibrary}from"./v2-commercial-cli.mjs";const manifest=JSON.parse(readFileSync("v2-commercial-release.json","utf8"));if(manifest.ready!==true)throw Error("Manifest no preparado");const {pollCapability}=await loadCommercialWaLibrary({...manifest,nativeButtons:true,pollMenus:true});if(!pollCapability)throw Error("Votaciones no verifican");writeFileSync("v2-commercial-release.json",JSON.stringify({...manifest,nativeButtons:true,pollMenus:true}));')
elif [[ "$MODE" == "--native" ]]; then
 (cd "$TMP" && node --input-type=module -e 'import{readFileSync,writeFileSync}from"node:fs";import{loadCommercialWaLibrary}from"./v2-commercial-cli.mjs";import{nativeMenuContent}from"./v2-native-menu-candidate.mjs";const manifest=JSON.parse(readFileSync("v2-commercial-release.json","utf8"));if(manifest.ready!==true)throw Error("Manifest no preparado");const {lib,nativeReply}=await loadCommercialWaLibrary({...manifest,nativeButtons:true});if(typeof nativeReply!=="function")throw Error("Sin compatibilidad nativa");const m=await lib.generateWAMessageContent(nativeMenuContent({tipo:"texto",texto:"Menú de prueba",consulta:"inicio",capable:true}),{upload:()=>{throw Error("No media")}});if((m.interactiveMessage??m.viewOnceMessage?.message?.interactiveMessage)?.nativeFlowMessage?.buttons?.length!==4)throw Error("Botones no verifican");writeFileSync("v2-commercial-release.json",JSON.stringify({...manifest,nativeButtons:true}));')
fi
node "$TMP/v2-commercial-cli.mjs" --estado
printf '%s\n' "$REV" > "$TMP/REVISION"
printf '%s\n' 'COMERCIAL_PREPARADO_NO_ACTIVO' > "$TMP/ESTADO"
mv -- "$TMP" "$DEST"
TMP=""
echo "WAI V2 comercial preparado. No se inició el motor, no se modificó el respaldo antiguo, no se generó QR ni se consultó Supabase."
echo "$DEST"
