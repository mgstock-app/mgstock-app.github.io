#!/data/data/com.termux/files/usr/bin/bash
# Configura el arranque de la instalación EXISTENTE, sin volver a importar el
# JSON central, crear claves ni tocar sesiones. Solo para la administradora.
set -eu
umask 077
# --actualizar permite que la administradora ejecute esta copia desde HOME
# y prepare su instalación anterior sin detenerla ni volver a importar el JSON.
if [ "${1:-}" = "--actualizar" ]; then
  cd -- "$HOME/gestlok-wai/wai-connector" || { echo "No se encontró la instalación de WAI." >&2; exit 1; }
  if [ ! -f connector.mjs ] || [ ! -f "$HOME/.gestlok-wai-produccion/config.private.json" ]; then
    echo "No se encontró WAI y su configuración privada. No se modificó nada." >&2
    exit 1
  fi
  if ! command -v flock >/dev/null 2>&1; then
    pkg install -y util-linux
  fi
  command -v flock >/dev/null 2>&1 || { echo "No se pudo instalar el bloqueo de ejecución." >&2; exit 1; }
  nuevo="$(mktemp .iniciar-wai-actualizado.XXXXXX)"
  trap 'rm -f -- "$nuevo"' EXIT
  # Revisión fija y verificación antes de reemplazar, nunca descargar credenciales.
  curl -fsSL https://raw.githubusercontent.com/mgstock-app/mgstock-app.github.io/6783365d179798f9c261353031b5c65779239499/tools/wai-connector/INICIAR-WAI-TELEFONO.sh -o "$nuevo"
  printf '%s  %s\n' "3a294f02fcd658f989a71a585a5af6f5649d015cfb3c26b0f838f4de9f1726a3" "$nuevo" | sha256sum -c - >/dev/null
  bash -n "$nuevo"
  chmod 700 "$nuevo"
  mv -f -- "$nuevo" INICIAR-WAI-TELEFONO.sh
else
  cd -- "$(dirname -- "$0")"
fi
launcher="$(pwd -P)/INICIAR-WAI-TELEFONO.sh"
if [ ! -f "$launcher" ]; then
  echo "No se encontró el iniciador de GESTLOK WAI." >&2
  exit 1
fi
boot_dir="$HOME/.termux/boot"
mkdir -p "$boot_dir"
tmp="$(mktemp "$HOME/.termux/.gestlok-wai-boot.XXXXXX")"
trap 'rm -f -- "$tmp"' EXIT
# Usar el bash de la instalación actual; %q protege rutas con espacios.
printf '#!%s\nexport HOME=%q\nexport PATH="${PATH:-}":%q\nexec %q %q\n' "$BASH" "$HOME" "$(dirname -- "$BASH")" "$BASH" "$launcher" > "$tmp"
chmod 700 "$tmp"
mv -f -- "$tmp" "$boot_dir/gestlok-wai"
echo "Inicio automático preparado (sin modificar configuración ni sesiones)."
if [[ "${TERMUX_VERSION:-}" == googleplay.* || "${TERMUX_APK_RELEASE:-}" == GOOGLE_PLAY_STORE ]]; then
  echo "Termux de Google Play detectado: no necesitás otro complemento ni migrar datos."
  echo "Permití el funcionamiento en segundo plano y las notificaciones en Ajustes de Android."
else
  echo "Para que Android lo ejecute, requiere Termux:Boot del mismo origen de Termux, abierto una vez."
  echo "Si Play Protect bloquea el complemento, no desactives la protección ni desinstales Termux."
  echo "Primero respaldá la instalación; Google Play incorpora el autoarranque en su propia versión."
fi
echo "Comprobá la señal del servidor tras reiniciar y desbloquear el teléfono. No abras Termux manualmente para la prueba."
