# WAI · Reconocimiento visual (preparado en rama de ensayo)

## Despliegue y seguridad
- El SQL parte desactivado, con cola privada, catálogo editable de respuestas y revisión humana sin registrar pagos. No modifica claves, sesiones ni conectores.
- El Worker Edge usa exclusivamente el proveedor y la clave de IA ya previstos en GESTLOK Chat. Si falta configuración, la URL no coincide con el proveedor conocido, falla el modelo o la confianza es inferior a 0,85, devuelve desconocida. No se contrata ni activa ningún servicio nuevo.
- El proveedor recibe la imagen original por HTTPS y contexto reciente acotado, con enlaces, correos y números largos en el texto enmascarados. La imagen misma puede contener datos sensibles. Confirmar condiciones de tratamiento, retención y costo del proveedor antes de habilitar tráfico real. No hay imágenes ni claves en logs ni enlaces públicos.
- Dedupe por sucursal, conversación y evento WA; claim atómico con lease y límite diario conservador de 100 análisis por sucursal (configurable mediante control privado). Las reservas inciertas vencidas se resuelven como desconocidas, sin volver a facturar una imagen. El cron recupera trabajos, y la recepción intenta despachar de inmediato. Las imágenes se guardan en los adjuntos privados ya existentes.
- El reclamo bloquea el flujo del asistente hasta resolverlo, activa atención humana y se notifica mediante la cola de push existente. El personal con avisos habilitados recibe la alerta; la bandeja marca el reclamo. El pago nunca se acredita automáticamente.
- Aplicar primero en Testing, desplegar la Edge Function gestlok-wai-vision con verify_jwt=false (autenticación propia por token privado, claims y finalización sólo por service_role), comprobar configuración del proveedor y hacer pruebas visuales reales con imágenes ficticias. Establecer endpoint del entorno y solo_sucursal con el UUID de una línea de ensayo activa autorizada; recién entonces activar. No usar fotos privadas de producción en Testing.
- Para producción se requiere aprobación del ensayo físico con línea Mi Gusto Prueba: comprobante sin pie, reclamo con contexto, desconocida, duplicado, historial, concurrencia, entrega por WA y navegador. Revisar costos y verificar recepción de push. En producción, solo_sucursal=NULL hace extensiva la regla a futuras sucursales activas. Se puede publicar el código y la infraestructura DESACTIVADA si lo solicita la administradora; no activar el análisis hasta aprobar el ensayo de punta a punta.
- Desactivación de emergencia: actualizar activo=false en wai_vision_control (sin tocar sesiones o imágenes); los reclamos ya identificados permanecen en revisión hasta que el personal los resuelva. La cola pendiente no bloquea la atención si el control está desactivado.

## Pruebas efectuadas
- Node: 6/6 pruebas locales del cliente multimodal con respuestas simuladas; bytes de PNG, transporte OpenAI/Anthropic, baja confianza, error de API, formato inválido, contexto y URL no permitida.
- SQL: ensayos sintéticos en el proyecto Testing, rollback de migración y datos; dos sucursales aisladas, imagen sin texto, reclamo, desconocida, reapertura, claim idempotente, texto exacto, atención humana y revisión. No se enviaron mensajes reales.
- Falta prueba visual con IA real, entrega física WhatsApp, UI de navegador y push del dispositivo. No declarar operativa la funcionalidad ni activar el análisis en producción hasta aprobar.

## Estado de Testing (16/12/2026)
- SQL aplicado y control verificado `activo=false`, endpoint no configurado, cola vacía.
- Edge Function `gestlok-wai-vision` v2 activa en Testing (no procesa imágenes mientras el control está apagado).
- Sondeo interno autenticado HTTP 200: `procesados=0`, `proveedor_configurado=false`. Token incorrecto HTTP 403. No se transmitieron imágenes ni se invocó ningún modelo.
- Mi Gusto Prueba sin sesión y local inactivo; no hubo ensayo físico. Munro y Don Torcuato en producción con señal reciente y soporte de imagen, pero esta función no está desplegada allí.

- La administradora solicitó publicar #792; el despliegue se hace con control apagado, sin proveedor ni tráfico de IA. La activación requiere el ensayo pendiente.
