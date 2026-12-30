#!/data/data/com.termux/files/usr/bin/bash
# Preparation only: isolated LOCAL lab code, never starts WhatsApp or contacts Supabase.
set -euo pipefail
umask 077
REV="${1:-}"
if [[ ! "$REV" =~ ^[0-9a-f]{40}$ ]] || [[ $# -ne 1 ]]; then
  echo "Indicá una revisión completa de GitHub autorizada para QA." >&2
  exit 2
fi
if ! command -v curl >/dev/null || ! command -v node >/dev/null || ! command -v npm >/dev/null; then
  echo "Faltan curl, Node.js o npm. No se instaló ni se inició WAI." >&2
  exit 2
fi
node -e 'if (Number(process.versions.node.split(".")[0]) < 24) process.exit(1)' || {
  echo "Se necesita Node.js 24 o superior para esta preparación." >&2; exit 2;
}
BASE="$HOME/.gestlok-wai-v2-lab-preparado"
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
 v2-central-registry.mjs v2-relevo-supervisor.mjs v2-lease-fence.mjs
 v2-comercial-transport.mjs v2-device-lifecycle.mjs v2-device-state.mjs
 v2-http-client-qa.mjs v2-wa-transport.mjs v2-light-policy.mjs
 v2-central-ready.mjs v2-runtime-qa.mjs v2-pairing-qa.mjs v2-private-root.mjs
 v2-auth-standalone.mjs v2-windows-retire-adapter.mjs v2-qr.cjs v2-qr-LICENSE
 v2-local-lab.mjs v2-http-qa.mjs
 wai-v2-relevo-contract.sql wai-v2-comercial-contract.sql wai-v2-device-lifecycle-contract.sql
 wai-v2-central-registry-contract.sql wai-v2-producer-qa-contract.sql wai-v2-gateway-qa.sql wai-v2-pairing-qa.sql
 v2-lab-package.json v2-lab-package-lock.json
)
for FILE in "${FILES[@]}"; do
 curl --fail --silent --show-error --location --proto '=https' --proto-redir '=https' --max-time 30 \
 "https://raw.githubusercontent.com/mgstock-app/mgstock-app.github.io/$REV/tools/wai-connector/$FILE" -o "$TMP/$FILE"
 case "$FILE" in *.mjs|*.cjs) node --check "$TMP/$FILE";; esac
done
mv -- "$TMP/v2-lab-package.json" "$TMP/package.json"
mv -- "$TMP/v2-lab-package-lock.json" "$TMP/package-lock.json"
(cd "$TMP" && npm ci --omit=dev --ignore-scripts --no-audit --no-fund)
node "$TMP/v2-local-lab.mjs" --estado
printf '%s\n' "$REV" > "$TMP/REVISION"
printf '%s\n' 'LABORATORIO_PREPARADO_NO_ACTIVO' > "$TMP/ESTADO"
mv -- "$TMP" "$DEST"
TMP=""
echo "LABORATORIO WAI V2 PREPARADO. No se inició el motor, no se modificó el respaldo antiguo, no se generó QR ni se consultó Supabase."
echo "$DEST"
