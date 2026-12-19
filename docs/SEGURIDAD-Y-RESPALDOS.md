# Seguridad y respaldos de GESTLOK

La documentación operativa de respaldo y restauración se conserva en el repositorio privado de respaldos, bajo acceso de la administración. La revisión del 30/11/2026 es histórica; no constituye una certificación de seguridad vigente.

## Reglas de publicación
- Nunca incorporar al repositorio público contraseñas, tokens, claves de servicio, credenciales de respaldo ni detalles de acceso operativo.
- Antes de una migración grande, verificar un respaldo cifrado vigente y el procedimiento privado de restauración.
- No ejecutar respaldos ni restauraciones sobre producción como prueba de desarrollo.
- Verificar aislamiento por empresa y sucursal, privilegios mínimos, auditoría y controles de acceso antes de publicar.
- Revisar periódicamente la configuración y los avisos de seguridad. Cuando una función se retira, revisar también su despliegue y permisos.

La guía detallada y el SQL operativo histórico se conservaron en el repositorio privado el 19/12/2026, sin ejecutar el SQL ni cambiar permisos.
