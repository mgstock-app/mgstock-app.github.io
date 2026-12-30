#!/data/data/com.termux/files/usr/bin/bash
# Candidate compatibility ONLY. No live WAI paths, credentials, sockets or Supabase.
set -euo pipefail
umask 077
REV="${1:-}"
[[ $# -eq 1 && "$REV" =~ ^[0-9a-f]{40}$ ]] || { echo "Revisión completa requerida"; exit 2; }
command -v node >/dev/null && command -v npm >/dev/null && command -v curl >/dev/null || { echo "Faltan Node, npm o curl"; exit 2; }
node -e 'if(Number(process.versions.node.split(".")[0])<24)process.exit(1)'
BASE="$HOME/.gestlok-wai-v2-lab-botones"
[[ ! -L "$BASE" ]] || exit 2
mkdir -p "$BASE"
DEST="$BASE/$REV"
[[ ! -e "$DEST" ]] || { echo "La preparación ya existe"; exit 2; }
TMP="$(mktemp -d "$BASE/.preparar.XXXXXXXX")"
cleanup(){ [[ -n "${TMP:-}" && "$TMP" == "$BASE"/.preparar.* ]] && rm -rf -- "$TMP" || true; }
trap cleanup EXIT
for FILE in v2-native-menu-candidate.mjs v2-native-menu-candidate.test.mjs v2-native-menu-candidate-library-qa.mjs v2-auth-standalone.mjs v2-private-root.mjs; do
 curl --fail --silent --show-error --location --proto '=https' --proto-redir '=https' --max-time 30 "https://raw.githubusercontent.com/mgstock-app/mgstock-app.github.io/$REV/tools/wai-connector/$FILE" -o "$TMP/$FILE"
 node --check "$TMP/$FILE"
done
(cd "$TMP" && npm install --ignore-scripts --no-audit --no-fund --save-exact baileys@7.3.1 @whiskeysockets/baileys@7.0.0-rc14)
node --test "$TMP/v2-native-menu-candidate.test.mjs"
WAI_NATIVE_CANDIDATE_ROOT="$TMP" node "$TMP/v2-native-menu-candidate-library-qa.mjs"
printf '%s\n' "$REV" > "$TMP/REVISION"
mv "$TMP" "$DEST"; TMP=""
echo "BOTONES NATIVOS: COMPATIBILIDAD LOCAL VERIFICADA. No se abrió WhatsApp ni se modificó la central."
