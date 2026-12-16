# WAI · Enviar canal y Publicidad

Regla de Cami (16/12/2026), general para todas las empresas y sucursales:

- Dos botones independientes y siempre visibles en cada chat: **Enviar canal** y **Publicidad**. En Ajustes → Publicidad, el gerente/operador autorizado de esa tienda puede activar o desactivar el envío manual del canal sin perder su enlace ni texto; en la subsección Canal de WhatsApp puede editarlos.
- Cada tienda prepara su propia publicidad en Ajustes → Publicidad (por ejemplo, «Buen día, estamos abiertos», menú del día, promoción). Texto e imagen opcionales: enviar solo imagen, solo texto o los dos mediante un único clic; si ambos están vacíos, no se puede enviar.
- Después de enviar se muestra **✓ Publicidad enviada** en verde en ese chat y en su fila de la bandeja, solo si el motor confirma todos los mensajes. Si están en cola o sin confirmación, se informa el estado y no se permite reenviar.
- No repetir la misma publicidad al mismo contacto, aunque se cierre/reabra el chat o pase otro día. Guardar un cambio real de imagen o texto crea una nueva versión que se puede enviar; guardar sin cambios o alternar el interruptor del canal no reinicia el registro.
- Mantener independencia de tienda, historial, sesiones, cartas, pedidos y bot automático. No enviar a clientes reales durante las pruebas. La publicidad es una acción manual y solo se usa con clientes que aceptaron recibir comunicaciones.

Implementación: `entornos/sql/wai-publicidad-manual.sql` y luego `entornos/sql/wai-publicidad-estado.sql`; pruebas reversibles en `qa/wai/flujo-publicidad-manual.sql`, UI en `tests/wai-publicidad-manual.test.mjs`. No requiere reinstalar el motor vigente. La imagen y el texto se transmiten como dos mensajes consecutivos.
