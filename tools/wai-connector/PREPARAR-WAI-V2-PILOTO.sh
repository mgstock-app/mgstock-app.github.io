#!/data/data/com.termux/files/usr/bin/bash
# Prepare an isolated WAI v2 payload. No Supabase/WhatsApp requests and no autostart.
set -euo pipefail
umask 077
rev="${1:-}"
[[ "$rev" =~ ^[a-f0-9]{40}$ ]] || { echo "Falta la revisión aprobada."; exit 1; }
old="$HOME/gestlok-wai/wai-connector"
deps="$old/node_modules"
conf="$HOME/.gestlok-wai-produccion/config.private.json"
[[ -f "$conf" && -f "$deps/@whiskeysockets/baileys/package.json" ]] || { echo "Falta la instalación anterior o su configuración privada; no se modificó nada."; exit 1; }
command -v flock >/dev/null || { echo "Falta flock; no se inició nada."; exit 1; }
node -e 'if(process.versions.node.split(".")[0]<22)process.exit(1); const p=require(process.argv[1]); if(p.version!=="7.0.0-rc14")process.exit(1)' "$deps/@whiskeysockets/baileys/package.json"
base="$HOME/.gestlok-wai-v2-ensayo"
mkdir -p "$base"
[[ ! -L "$base" ]] || exit 1
dest="$base/$rev"
tmp="$(mktemp -d "$base/.preparar.XXXXXX")"
trap 'rm -rf -- "$tmp"' EXIT
while read -r hash file; do
 curl --fail --silent --show-error --location --max-time 20 "https://raw.githubusercontent.com/mgstock-app/mgstock-app.github.io/$rev/tools/wai-connector/$file" -o "$tmp/$file"
 printf '%s  %s\n' "$hash" "$tmp/$file" | sha256sum -c >/dev/null
done <<'CHECKSUMS'
60989d1215c9617ab5782bdfc9c72ce4e3cc14a8990c105dc4f59dc2b2b537be v2-auth.mjs
08c5ffe82d00b6c7f47d8c459d695d67bbd28e1cff40b5cd09aeab20fab8d027 v2-engine.mjs
44571b5172e87d624ca39be0d261e85020b625e106d6f7ac8334ca2c0bfcdead v2-munro-pilot.mjs
60e936e58303bef1e29e03864eec9c605417dd44b0071d77d42739ec05189fd1 v2-qr.cjs
3a850fa5f08101db6f40676c2786e10bd2cd5fff7b12ffdf1e0c434d4e49d90c v2-qr-LICENSE
bd2aa19e7a9e2724614cd0de0d0d5ce641c5174d14e59e94145a64928e1c6113 config.mjs
7957e703a41b4f703d1a8a5085527b02306903f92419f9aafbc8500db724e9ae session.mjs
a2276866908222b4eaa9970a59f81533c314d982addb15135d9104fecba0adda multi-pilot.mjs
b17a41eb1f14d1e7a46f6d8d4ef3a3edbc37622960bd192f94a0a13411bf0566 pilot.mjs
c577f24edecbbade4cbc8fe63c75690b3cb9f25152d55e8f522eed2953aaa21f menu-media.mjs
d5abd3b8847851b2babbdc7a9d06c6cbcdca540df959fb2207dac7cbac7c12a5 poll-store.mjs
7cd99b12d4e8cb1cf10cf65902ce64e344dbb107e9c3c1a3f1c6fb636906e323 package.json
CHECKSUMS
ln -s "$deps" "$tmp/node_modules"
node --check "$tmp/v2-munro-pilot.mjs"
node -e 'const target=process.argv[1]; process.argv[1]=""; import(require("node:url").pathToFileURL(target)).then(()=>console.log("Código verificado.")).catch(()=>process.exit(1))' "$tmp/v2-munro-pilot.mjs"
if [[ -e "$dest" ]]; then echo "Ya existe este ensayo; no se sobrescribió. Avisá a Dot."; exit 1; fi
mv -- "$tmp" "$dest"
trap - EXIT
echo "WAI V2 PREPARADO. NO ESTÁ ACTIVO. Avisá a Dot."
