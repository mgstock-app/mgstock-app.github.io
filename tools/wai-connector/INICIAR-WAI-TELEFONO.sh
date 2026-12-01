#!/data/data/com.termux/files/usr/bin/bash
# GESTLOK WAI · servidor privado de la administradora.
# Supervisa Node mientras Android permite ejecutar Termux. El arranque tras
# encender Android requiere Termux:Boot y ACTIVAR-AUTOARRANQUE-WAI-TELEFONO.sh.
set -u
umask 077
cd -- "$(dirname -- "$0")" || exit 1
if ! command -v flock >/dev/null 2>&1; then
  echo "Falta el bloqueo de ejecución. En Termux ejecutá pkg install util-linux."
  exit 1
fi
exec 9>"$HOME/.gestlok-wai-telefono.lock" || exit 1
if ! flock -n 9; then
  echo "GESTLOK WAI ya tiene un proceso iniciado en este teléfono."
  exit 0
fi
trap 'exit 0' INT TERM
termux-wake-lock 2>/dev/null || true
# Las instalaciones nuevas incluyen el supervisor. Las antiguas que solo
# actualizaron este iniciador conservan el conector original hasta que se
# actualicen los archivos del programa, sin tocar configuraciones privadas.
motor=connector.mjs
if [ -f engine-service.mjs ] && [ -f engine-supervisor.mjs ] && [ -f engine-worker.mjs ] && [ -f auto-update.mjs ]; then
  motor=engine-service.mjs
else
  echo "Motor anterior: actualizá los archivos de WAI para recibir correcciones automáticas."
fi
while true; do
  node "$motor" produccion
  echo "El conector se detuvo. Reintenta en 10 segundos (Ctrl+C para salir)."
  sleep 10
done
