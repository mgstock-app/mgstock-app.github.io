# WAI v2 · Relevo central/PC por local
**BORRADOR QA SIN ACTIVACIÓN.** No aplicar el SQL, no provisionar dispositivos ni generar QR a partir de este contrato. El motor central/Windows de ensayo de los PR #857/#858 permanece separado. Este PR no cambia el piloto comercial actual, ningún instalador, WAI Web, GESTLOK Local ni las RPC anteriores.

## Hallazgos
- El instalador Windows v2 prepara archivos y dependencias. No inicia un motor, registra equipos ni autoriza sesiones.
- El piloto v2 de Munro está limitado a una central y cinco minutos. No es un motor comercial con relevo. Su motor se detiene si pierde el turno; el proceso no posee un modo de espera/re-adquisición ni un vencimiento conservador local de cada turno.
- La coordinación anterior mezclaba señal, sesiones cifradas remotas, reservas y exclusividad de PC. No debe reusarse `wai_respaldo_sync`, `wai_auth` ni el supervisor antiguo para implementar esta arquitectura.
- En el diseño nuevo, una PC instalada no implica que pueda atender. Cada equipo necesita una sesión WhatsApp vinculada por separado, protegida localmente y verificada. Nunca se copian claves entre PC/central ni se arranca un socket sólo por estar instalado.

## Contrato futuro
En cada sucursal hay un titular, una generación única y un vencimiento. Las tablas están deshabilitadas y las funciones son privadas. La autorización es por identificador de sucursal, línea, equipo, instancia y token hash privado; no existe un permiso para consultar cualquier tienda. Se admite una línea por sucursal; varios números requieren un diseño explícito posterior. La central puede estar autorizada en varias sucursales, siempre separadas.

1. Sin PC preparada/activa, la central adquiere el turno de esa sucursal.
2. Una PC preparada que despierta solicita; no toma el turno vivo de la central. La central recibe `ceder`, deja de admitir/enviar, cierra y drena su socket; únicamente después confirma el cierre mediante `liberar`. La PC puede obtener una generación nueva. Nunca reemplazar al titular por una simple señal de "PC encendida".
3. Si se corta la conexión de la PC, su guardia local deja de despachar antes del vencimiento remoto. Vencido el turno, la central puede tomar. El retorno de la PC vuelve al paso anterior.
4. Un token/instancia/generación antiguos no pueden sobrescribir, liberar ni renovar el titular nuevo. La revocación niega inmediatamente operaciones del servidor, pero no acelera el relevo hasta cierre confirmado o vencimiento remoto.
5. El guard local usa reloj monotónico **y** reloj de pared, desde el inicio (no la recepción) de la petición. Si no hay turno vigente no abre socket, no descarga y no consulta chats. Cada petición debe reevaluar permiso; cada envío físico debe disponer de margen temporal, deduplicación de evento/reserva y cierre/abortado del transporte si corresponde.
6. Las configuraciones y autorizaciones deberán modificarse con el mismo bloqueo de fila por sucursal antes de iniciar su transición. Las reservas de interés de PC no son permisos de envío.

## Pruebas offline
```
node --test tests/wai-v2-relevo-contract.test.mjs tests/wai-v2-relevo-fence.test.mjs
```
Fixtures ficticias PGlite: dos sucursales, tokens no reales, instalación sin vinculación, relevo, caída, vencimiento, rechazo de generación/instancia antigua, aislamiento y permisos. Relojes sintéticos para retrasos de red, suspensión del teléfono, cambio de reloj, doble proceso, parada antes de liberar. No leen producción. PGlite no demuestra concurrencia real de múltiples conexiones PostgreSQL: se requiere una prueba concurrente en entorno aislado.

## Consumo y puertas pendientes
Los 45 s/25 s del contrato son exclusivamente parámetros de QA, no un presupuesto de producción. No desplegar un sondeo independiente central por sucursal a escala. La RPC de central deberá agrupar renovaciones y cambios de titular en una sola llamada, devolver sólo altas/bajas/estados compactos; combinar la señal/renovación activa en la misma RPC y aplicar espera progresiva a procesos pasivos/desconectados. Al pausar WAI, los dos procesos deben detenerse y no repetir peticiones antiguas. Medir peticiones y bytes reales con PC titular, central titular, reposo, dos sucursales ficticias, caída y vuelta, además del límite global. Un fallo de conexión del propio WhatsApp en la PC cancelará su interés y no deberá reservar indefinidamente el turno.

Antes de convertir a código operativo:
- Incorporar el fence en cada entrada, señal, reserva, envío, recibo y transición existente mediante adaptadores nuevos; todos los RPC de negocio deben validar la generación dentro de la misma transacción. Añadir un supervisor nuevo con espera pasiva acotada y sin reusar arranque/actualizador anterior.
- Validar el esquema y la concurrencia con varias conexiones de una base aislada. No importar sesiones, usuarios, números ni historial reales.
- Vincular y verificar **independientemente** cada dispositivo sólo cuando administración autorice. El piloto central real es una prueba separada. El QR comercial siempre será lo último, después de aprobar las cajas sin conexión.
- Realizar el recorrido físico de relevo (PC titular, apagarla, central titular; reencender PC; central cede y PC retoma), con un contacto de prueba y sin tráfico de clientes. Verificar mensaje recibido, respuesta, entrega, unicidad y límites. La coordinación por lease no promete entrega exactamente una vez: WhatsApp es externo; ante un envío no confirmado no se debe reenviar a ciegas.
- Medir consumo sostenido con límites acordados antes de activar 24 h. Un contrato y pruebas simuladas no son prueba de funcionamiento comercial.
