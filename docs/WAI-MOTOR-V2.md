# WAI WhatsApp v2 · reconstrucción de la conexión
Estado: **borrador experimental, no desplegado y producción bloqueada**.

El último ensayo de Munro tuvo señal y recibió un aviso manual, pero no admitió
entradas. Consumió 100 RPC del motor (87 de autenticación). El nuevo conector
no reutiliza el controlador central, la máquina de sesión ni el almacén remoto
de claves anterior. Conserva exclusivamente el adaptador de atención ligera
y las reglas autorizadas del servidor (exclusiones, pausa humana, reservas
atómicas, enlaces por sucursal y confirmaciones).

## Aislamiento
- Un único número y una única línea autorizada por proceso. No inventario de
  otros locales, respaldo simultáneo, autoarranque ni actualización automática.
- Nueva carpeta privada `.gestlok-wai-v2-prueba`; no se lee, modifica ni
  importa ninguna sesión anterior. Los datos de WhatsApp se escriben localmente
  con AES-256-GCM y guardado atómico. Clave y archivo cifrado se protegen con
  permisos del usuario; no protege ante un atacante con acceso a ambos.
- Bloqueo exclusivo: si queda `engine.lock` después de una caída, confirmar
  que el proceso ya no exista antes de retirar **solo ese bloqueo**. No borrar
  claves, chats ni datos de Gestlok.
- La señal se verifica con un ping real del socket y control autorizado.
  Las entradas se reciben por evento; el búfer inicial de Baileys se libera
  tras la autorización de recepción. No importar historial. No enviar a grupos.
- Ciclo único de control cada 25 s, más eventos de QR/apertura. No hay RPC de
  autenticación, respaldo, votos, carta antigua ni descarga automática de imágenes.
  Los envíos manuales permitidos conservan las autorizaciones del backend.
- Límite local de 60 RPC y 1 MiB de respuestas durante 1–5 min; no es la medición
  de egress facturado por Supabase. Ante revocación, señal inválida, error de
  almacenamiento o vencimiento se cierra el motor; el turno remoto vence solo.
- El CLI rechaza todas las configuraciones de producción, incluso si el
  supervisor antiguo estuviera activo. No hay cambios a lanzadores, paneles,
  instaladores, Supabase, WAI Web ni GESTLOK Local.

## QA sin datos reales
```
npm --prefix tools/wai-connector ci
node --test tools/wai-connector/v2-engine.test.mjs
node --test tools/wai-connector/*.test.mjs tools/wai-connector/windows/*.test.mjs
```
8 pruebas nuevas, incluyen el búfer real de la versión fijada de Baileys,
socket y servidor simulados, recuperación cifrada, verificación de número y
turno, dos enlaces correctos, duplicados, aviso manual, recibo, límite temporal,
rechazo de producción. En el recorrido de 250 s con salud, saludo, pedido y
aviso manual se observaron **41 RPC simuladas por local, 0 de autenticación
remota**. Es un resultado funcional simulado, no tráfico real ni prueba de
entrega con WhatsApp.

## Siguiente puerta (requiere línea de ensayo y autorización)
El conector experimental tiene una entrada separada:
```
node tools/wai-connector/v2-run.mjs --ensayo CONFIG_PRIVADA LINE_ID NUMERO 5
```
NO ejecutarlo sobre números comerciales, ni usar configuración real de producción.
El ensayo exige que Gestlok Prueba esté accesible, que tenga la RPC
`gestlok_chat_wai_senal_ligera_v3` compatible, control por instancia, recepción
y una sola línea de prueba habilitada. Primero verificar esos contratos sin
cargar datos personales. El 28/12 el chequeo de metadatos de Prueba devolvió
"Database is possibly not accessible at the moment"; no pudo verificarse el
backend real. En consecuencia **no se debe publicar, instalar ni vincular
todavía**.

Cuando ese entorno esté listo: QR nuevo en línea de ensayo, confirmar señal,
enviar un texto desde otro número autorizado y observar registro de entrada,
respuesta, recibo y contadores. Medir intervalo de reposo, reconexión y corte.
Después de aprobarlo, preparar migración del conector comercial en un PR aparte
sin revocar las sesiones antiguas hasta que la administradora elija el momento.
Munro primero; Torcuato permanece apagado. El respaldo antiguo de Torcuato puede
seguir intentando llamadas rechazadas: detenerlo en su PC antes de cualquier
reactivación. No depender de dos motores a la vez ni volver a habilitar el código
anterior.
