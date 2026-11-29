#!/data/data/com.termux/files/usr/bin/bash
# Solo administración: copia CIFRADA local del HOME completo de Termux.
# No instala ni desinstala apps Android, no cambia claves, no detiene procesos y
# no copia el prefijo de paquetes binarios (incompatible entre distribuciones).
set -euo pipefail
umask 077
if [ ! -f "$HOME/.gestlok-wai-produccion/config.private.json" ]; then
  echo "No se encontró la configuración privada de WAI. No migrar todavía." >&2
  exit 1
fi
dest="$HOME/storage/downloads"
if [ ! -d "$dest" ] || [ ! -w "$dest" ]; then
  echo "No hay acceso a Descargas. Ejecutá termux-setup-storage y concedé acceso." >&2
  exit 1
fi
# Termux puede tener las bibliotecas de OpenSSL sin su ejecutable de consola.
# Instalar solo el paquete oficial mínimo, sin actualizar toda la distribución.
if ! command -v openssl >/dev/null 2>&1 && command -v pkg >/dev/null 2>&1; then
  echo "Preparando la herramienta de cifrado (openssl-tool)…"
  if ! pkg install -y openssl-tool; then
    echo "No se pudo instalar la herramienta de cifrado. No se creó un respaldo; no desinstales Termux." >&2
    exit 1
  fi
  hash -r
fi
for cmd in tar openssl mktemp; do
  command -v "$cmd" >/dev/null || { echo "Falta $cmd. No se creó un respaldo." >&2; exit 1; }
done
echo "Se guardará el HOME de Termux (WAI, Renata y demás datos privados), cifrado, en Descargas."
echo "No se guardan cachés ni el acceso a carpetas compartidas. No se desinstala nada."
echo "Cerrá otras tareas que estén escribiendo archivos antes de hacer el respaldo definitivo."
read -r -s -p "Elegí una contraseña de respaldo de al menos 12 caracteres (no se muestra): " secret
echo
read -r -s -p "Repetí la contraseña: " confirm
echo
if [ "${#secret}" -lt 12 ] || [ "$secret" != "$confirm" ]; then
  echo "La contraseña es corta o no coincide. No se creó un respaldo." >&2; exit 1
fi
unset confirm
stamp="$(date +%Y%m%d-%H%M%S)"
name="gestlok-termux-respaldo-$stamp.tar.gz.enc"
final="$dest/$name"
if [ -e "$final" ]; then echo "Ya existe un respaldo con ese nombre; no se sobrescribe." >&2; exit 1; fi
tmp="$(mktemp "$dest/.gestlok-termux-cifrado.XXXXXX")"
meta="$(mktemp -d)"
trap 'unset secret; rm -f -- "$tmp"; rm -rf -- "$meta"' EXIT
metadata=".gestlok-migracion-paquetes-$stamp.txt"
if [ -e "$HOME/$metadata" ]; then echo "Existe un archivo de metadatos con ese nombre; se canceló." >&2; exit 1; fi
{
  printf 'Origen: %s\n' "${TERMUX_APK_RELEASE:-desconocido}"
  if command -v apt-mark >/dev/null; then apt-mark showmanual || true; fi
} > "$meta/$metadata"
# Nunca crear un tar con texto plano en almacenamiento compartido. La clave
# pasa a OpenSSL por un descriptor, no por variables exportadas ni argumentos.
echo "Creando respaldo cifrado. Puede tardar unos minutos…"
tar --exclude='./storage' --exclude='./.cache' -C "$HOME" -czf - . -C "$meta" "$metadata" |
  openssl enc -aes-256-cbc -pbkdf2 -iter 200000 -md sha256 -salt -pass fd:3 -out "$tmp" 3< <(printf '%s\n' "$secret")
echo "Validando que la copia se descifra y el archivo de WAI está incluido…"
# Leer todo el tar para detectar daños antes de autorizar una migración.
openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -md sha256 -pass fd:3 -in "$tmp" 3< <(printf '%s\n' "$secret") |
  tar -tzf - > "$meta/indice"
grep -Fxq './.gestlok-wai-produccion/config.private.json' "$meta/indice"
grep -Fxq './gestlok-wai/wai-connector/connector.mjs' "$meta/indice"
unset secret
# Evitar sobrescribir una copia anterior incluso ante dos ejecuciones.
mv -n -- "$tmp" "$final"
if [ -e "$tmp" ]; then echo "Otra copia ya existe. Se canceló sin sobrescribir." >&2; exit 1; fi
echo "RESPALDO CIFRADO Y VERIFICADO: $name"
echo "Tamaño: $(wc -c < "$final") bytes."
echo "Guardá tu contraseña, no la compartas ni borres Termux. Este paso no modifica la instalación."
