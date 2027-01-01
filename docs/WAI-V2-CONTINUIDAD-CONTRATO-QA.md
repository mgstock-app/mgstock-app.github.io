# WAI V2: contrato aislado de renovación continua

**Borrador QA; NO es migración, no está conectado a Edge, no cambia el instalador y no habilita ningún local.**

El objetivo es que una central o PC ya autorizada pueda renovar su ticket sin que Cami copie otro código cada día, mientras está conectada, manteniendo todos los límites del motor. Una caída de más de 24 horas puede requerir una nueva autorización: este contrato nunca acepta un ticket de máquina vencido ni resucita un local vencido.

## Qué contiene

- `wai-v2-continuidad-contract.sql` crea únicamente dos tablas privadas RLS, sin privilegios públicos ni de servicio, y una función privada. Permiso de continuidad hasta 30 días, exactamente uno no revocado por principal, actor de aprobación, huella del token y de una prueba separada, época global y sucursales individualmente enumeradas con época/identidades propias. Por ahora no hay emisión automática de permisos ni endpoint de administración.
- `v2-continuidad-credential.mjs` es un módulo QA no incluido en ninguna ruta o artefacto. HMAC con dominio de firma distinto del ticket operativo. Exige prueba/token, alcance y época; la expiración anterior se obtiene del ticket operativo verificado, nunca de un valor suelto aportado por el cliente. Firma un reemplazo de hasta 24 h sólo si la DB confirma la reserva y una renovación acotada.
- SQL sólo acepta global/local actualmente activos, equipo autorizado y preparado, línea habilitada y premium/tienda vigentes, asignación exacta e identidades concurrentemente bloqueadas. Ninguna ventana vencida, pausada, no seleccionada o de otra época es extendida. Ventana de renovación últimos 30 minutos de ticket/global/local. Se vuelve a comprobar reloj después de esperar bloqueos; se conserva época y flags; los leases conservan sus propias reglas.
- La reserva existente de presupuesto se invoca exactamente una vez cuando la renovación se acepta. No modifica límites ni resetea contadores ni crea un sondeo; día/minuto sólo cambian con el comportamiento original. Revocar el permiso impide emitir tickets futuros; el ticket previo conserva su fecha original. Para corte inmediato de atención usar también pausa/revocación de equipo ya existente.

## Pruebas ejecutadas (PGlite y Node, no producción)

`node --test tools/wai-connector/wai-v2-continuidad-contract.test.mjs tools/wai-connector/v2-continuidad-credential.test.mjs`

- Prueba integral SQL: central con varias sucursales, PC independiente, reserva persistente, límite agotado sin cambios, día UTC nuevo, local no concedido, local pausado, expirado, premium retirado, credencial/token inválidos, época ajena, permiso revocado/vencido, equipo revocado, global vencido/apagado/cambiado. Sin permisos anon/auth/service_role.
- 2 pruebas Node: firma, ámbito, prueba separada, ticket anterior válido y expiración, firma operativa sólo tras confirmación SQL con duración/límite autorizado. 
- **No** prueba concurrencia entre conexiones PostgreSQL reales (PGlite usa un proceso), no prueba HTTP integrado, Android ni Windows reales.

## Integración aún pendiente antes de eventual publicación

1. Portal de administrador: confirmación explícita para continuidad por central/PC y cada tienda activa; generar prueba aleatoria de 32 bytes en equipo, no transmitir secretos por chat ni logs. Asentar huellas/épocas y límite temporal desde servidor, RLS privada. Revocar permiso anterior y emitir otro ID en transacción; no usar la misma fila para reemitir una época ni cambiar sus tiendas implícitamente. Firmar capacidad en Edge después de verificar administrador actual y coincidencia de policy hash/alcance. Definir política de expiración y revocación junto al botón actual. No usar la mera activación tras QR como consentimiento para continuidad.
2. Edge existente: sólo después de verificar un ticket operativo todavía válido, capacidad firmada y prueba separada, aplicar rate limiter actual. Pasar época, fecha de expiración firmada y anteriores al contrato por un gateway seguro. El controlador debe reemplazar la única reserva que hace hoy, no sumarle otra. Si renovación rechazada y el ticket original sigue válido, omitir renovación y ejecutar control normal con su única reserva; si presupuesto agotado, conservar rechazo. No llamar al contrato desde servicio externo sin control existente. No emitir ticket si SQL no confirma de modo determinista. Reintento perdido todavía debe preservar resultado o dejar vencer ticket anterior de forma cerrada; incorporar idempotencia de la solicitud de renovación y fecha de último ticket firmado. Resolver respuesta firmada para central y PC por separado.
3. Motor: persistir capacidad, prueba y nuevo ticket de forma privada y atómica; incorporar el nuevo deadline al supervisor/control/fences sin dos motores ni reset de contadores. Disparar exclusivamente dentro de control existente. Si se pierde respuesta, no ampliar reloj local sin confirmación; reintento acotado, y cerrar al expirar. No reactivar local pausado. Probar reinicio antes/después de expiración, cambio de hora/Doze y pérdida de conexión.
4. QA real PostgreSQL multiconexión: carrera pausa premium/global/local, revocación/renovación simultánea, rotación de huellas, dos solicitudes concurrentes y expiración durante lock; validar orden global→permiso→local→línea/equipo/entitlement/asignación→presupuesto, sin deadlock, con trigger de versión del roster y controles reales. Revisar tamaño bounded de respuesta/requests, límites minuto/día y 24 h de tráfico ficticio. Revisar seguridad de funciones y actor/rol exactos, rollback y logs.
5. Sólo tras pruebas y publicación autorizada, activar continuidad individual desde panel y comprobar pantalla bloqueada, corte, presupuesto real y recuperación sin QR. Hasta entonces mantener el permiso 24 h actual.

Este contrato es una base aislada y no prueba que la renovación diaria esté resuelta en el producto.
