#!/data/data/com.termux/files/usr/bin/bash
# Configura el arranque de la instalación EXISTENTE, sin volver a importar el
# JSON central, crear claves ni tocar sesiones. Solo para la administradora.
set -eu
umask 077
cd -- "$(dirname -- "$0")"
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
printf '#!%s\nexec %q %q\n' "$BASH" "$BASH" "$launcher" > "$tmp"
chmod 700 "$tmp"
mv -f -- "$tmp" "$boot_dir/gestlok-wai"
echo "Inicio automático preparado (sin modificar configuración ni sesiones)."
if [ "${TERMUX_APK_RELEASE:-}" = "GOOGLE_PLAY_STORE" ]; then
  echo "Termux de Google Play incorpora el autoarranque. Permití su funcionamiento en segundo plano."
else
  echo "Para que Android lo ejecute, requiere Termux:Boot del mismo origen de Termux, abierto una vez."
  echo "Si Play Protect bloquea el complemento, no desactives la protección ni desinstales Termux."
  echo "Primero respaldá la instalación; Google Play incorpora el autoarranque en su propia versión."
fi
echo "Comprobá la señal del servidor tras reiniciar y desbloquear el teléfono."
