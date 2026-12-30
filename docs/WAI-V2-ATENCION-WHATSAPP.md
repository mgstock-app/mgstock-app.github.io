# WAI v2 — Atención dentro de WhatsApp

Fase 1 (borrador, OFF por defecto): saludo con opciones numeradas escritas, carta por categoría, precios y promociones disponibles de la sucursal. Un mensaje de pedido sigue enviando el enlace directo de su tienda hasta implementar y validar el pedido íntegro en chat. Atención humana, exclusiones, deduplicación y permisos vigentes se conservan. No son botones nativos aún: no presentar las opciones de texto como tales.

## Consumo y seguridad

- No se agrega ninguna RPC al recorrido recepción → reserva → resultado/entrega. El catálogo sólo se consulta al solicitar carta/promociones/categoría; cache privada por sucursal de 60 segundos, hasta 200 filas y 64 KiB, sin sondeo ni descarga de catálogo al arrancar. La reserva vuelve a verificar texto y estado manual; si cambió, cancela el pendiente en lugar de enviar información desactualizada.
- Sin IA, sin antiguos RPC ni motor previo. Cada local mantiene su propio precio y disponibilidad. Configuración explícita por local, OFF inicial; habilitar solamente tras QA y autorización. El menú no registra ni confirma un pedido, no altera stock ni crea comandas.
- Imágenes ya autorizadas: LRU de un máximo de 2 MiB en memoria, TTL 15 minutos, sin precarga, aislamiento por sucursal/URL/tamaño, transferencias concurrentes idénticas compartidas. No se habilita todavía envío de fotos de carta. No usar una URL de un cliente ni extender permisos Storage.
- Próxima fase: adaptar las páginas de carta y fotos existentes con lista permitida, validación de versión y cache del motor; probar con datos ficticios. Botones nativos requieren prueba de render y respuesta en WhatsApp con cliente compatible; mantener opción textual equivalente. No usar polls como sustituto sin aprobación. Tras QA y medición de consultas/bytes, después abordar pedido interno con carrito y confirmación explícita.

## Publicación

No aplicar el SQL de este borrador ni activar bandera global/config por sucursal antes de aprobar la prueba aislada. Si el menú está apagado, el comportamiento actual permanece. Verificar contratos, Cypress y el motor con un local ficticio, no realizar envíos ni usar números reales. La migración `wai-v2-whatsapp-menu.sql` es incremental sobre el contrato comercial publicado; mantenerla separada del viejo motor. Antes de habilitar `waiComercialMenuWhatsapp` en el frontend, instalar la migración y validar permisos de lectura/edición y alcance exacto de sucursal.
