# WAI · franquicia Mi Gusto y auditoría obligatoria
16/12/2026 — Munro es la sucursal modelo.

- Compartidos: lógica, activación del asistente y sus interruptores, botones y menús, respuestas automáticas, carta, precios, promociones, fotos, plantilla de mensaje de pedidos. Los seguidores leen el modelo y no pueden escribir las configuraciones comunes. El mensaje compartido usa {{enlace}} para sustituir el enlace propio de cada tienda.
- Independientes: número y sesión de WhatsApp, horarios y cierres, ubicación, datos de transferencia, enlaces (pedidos, canal, reseñas y otros), publicidad (texto o foto o ambos), disponibilidad de productos, medios de pago, costo/zona de delivery, conversaciones, historial, exclusiones y permisos.
- Torcuato: horarios confirmados 11–16 y 18–00. Si hay enlace externo, ocultar listado interno de pedidos. Canal manual configurable, desactivado si no hay enlace. Publicidad configurable por gerente; marcar publicidad enviada con tilde verde para evitar repetición de la misma versión. Una publicidad vacía no se envía.
- Aplicar cualquier cambio de funcionamiento en ambos locales; no copiar datos operativos, ni alterar sesiones o enviar mensajes a clientes reales durante QA.

## Cada vez que se pida verificar WAI en una tienda
1. Estado real de conexión, última señal, equipo principal y respaldo; distinguir conexión del conector de un envío WhatsApp confirmado.
2. Verificar menú/pantalla del gerente, permisos, listado de pedidos (desactivado con enlaces externos), ajustes, botones canal/publicidad, indicador de envío y configuración local.
3. Comparar modelo y tienda: configuración efectiva, catálogo, precios, promos, fotos, botones, respuestas automáticas, diferencias de disponibilidad y configuración operativa.
4. Revisar chats con atención humana antigua, confirmación manual y reclamos pendientes; nunca borrar historial ni resolver reclamos sin atención.
5. Probar saludos variados, consultas de promo (incluido almuerzo), opciones interactivas, carta con foto, pedido con enlace propio, horarios, cierre, medios de pago, y respuesta manual. Usar línea de ensayo o prueba de la usuaria; no enviar tráfico a clientes reales.
6. Revisar errores de sincronización, pendientes, recepción y confirmación de entregas; distinguir pruebas SQL de una prueba WhatsApp real.
7. Informar todos los desvíos y pendientes, no solo la conexión. Si no se pudo hacer una prueba real, explicitarlo.

Migración: entornos/sql/wai-franquicia-atencion-compartida.sql. QA con rollback: qa/wai/flujo-franquicia-atencion-compartida.sql.
