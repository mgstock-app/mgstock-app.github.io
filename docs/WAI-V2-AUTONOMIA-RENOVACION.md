# WAI V2: continuidad con autorización y presupuesto
Estado: propuesta de arquitectura, no habilitada en producción.

## Lo disponible
- La sesión WhatsApp queda cifrada y separada por tienda/equipo. El código de arranque se puede volver a ejecutar; la sesión no necesita otro QR mientras sigue vinculada.
- Renovación de titularidad cada 45 segundos con margen de cierre: autoridad única, generación, cierre confirmado antes de liberar. El registro central agrupa sucursales en un lote. No se confunde renovación de titularidad con renovación de autorización comercial de 24 horas.
- El gateway puede reemitir tickets de los equipos derivados de una central cuando devuelve su registro autorizado. No reemite el ticket de la central ni el de una PC independiente sin la autorización del administrador/panel.
- El motor, la validación CLI, el supervisor, tickets y ventanas comerciales global/local tienen vencimientos de como máximo 24 h. Cambiar solamente el reloj del proceso o el servidor podría dejar dos autoridades, evadir una revocación o superar el límite diario. Los límites de consumo no se eliminan.
- Una orden firmada de retiro invalida el equipo en el servidor inmediatamente. Si no hay proceso conectado, esto no acredita desinstalación física. El asistente Windows en espera no consulta el servidor; la interfaz debe mostrar retiro pendiente hasta confirmación, no retirado.
- Termux wake lock reduce las suspensiones por pantalla apagada, no garantiza ejecución en Android con ahorro de batería, Doze, sin red o reinicio. Prueba física necesaria.

## Diseño de renovación automática (revisión de seguridad y QA aislado requeridos)
1. Consentimiento explícito del administrador para continuidad de cada central/equipo y de cada local autorizado, revocable e independiente. Política privada con época/revisión, actor y vencimiento máximo inicial de 30 días; nunca extender un permiso revocado, una tienda pausada o una habilitación premium retirada.
2. Credencial de renovación separada, firmada y de alcance exacto, almacenada privadamente. No basta conocer un identificador o el hash del equipo. Verificación criptográfica antes de cualquier consulta, control de caducidad y rotación; petición de renovación sólo antes del vencimiento de 24 horas o en inicio explícito de equipo todavía autorizado (y nunca rehabilitando una tienda).
3. Preferir una respuesta de renovación incorporada al control que ya se hace. Una renovación transaccional controla la época, el permiso vigente, el límite global, la línea y el equipo; no cambia titularidad, no reactiva otras tiendas y no inicia WhatsApp por sí sola. Si el sistema está apagado, no se emiten nuevas ventanas de atención.
4. Persistir nueva autorización de modo atómico, actualizar/reiniciar de forma coordinada antes de expirar, sin dos motores a la vez. Si falta confirmación, continuar sólo dentro del plazo original; al vencer detener y conservar la sesión cifrada. Sin bucle de reintentos ni sondeos adicionales en reposo.
5. Presupuesto diario persistente en servidor y tope por minuto, no reiniciado por renovar ni reiniciar. Un reinicio del cliente no repone llamadas. Medición real de bytes, operaciones y tiempo de respuesta.
6. Pruebas: transición a nuevo día, expiración sin control, equipo robado y revocado, tienda pausada mientras se renueva, límite agotado, reloj adelantado/atrasado, doble renovación simultánea, caída durante persistencia, reinicio con credencial válida/expirada, central y PC sin doble titular, tres sucursales y 24 h de carga ficticia. Después comprobación física controlada, con pantalla bloqueada y reconexión.

El cierre de 24 horas existente permanece activo hasta que todo lo anterior esté implementado, revisado y medido. No significa que la vinculación WhatsApp desaparece cada día; significa que el motor deja de atender al vencer su permiso.
