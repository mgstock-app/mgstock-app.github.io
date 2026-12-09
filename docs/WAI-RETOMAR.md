# GESTLOK WAI · cómo retomar sin repetir trabajo

Estado al **29/11/2026, 13:45 (hora de Argentina)**. Este documento reemplaza cualquier resumen anterior de los PR #651, #676, #677 y #678.

Reglas que se mantienen: los cambios aplican a los dos locales (Munro y Torcuato). No se conecta WhatsApp de Mi Gusto Munro ni de Don Torcuato, no se hace la prueba de 30 pedidos simultáneos, no se envían mensajes a clientes reales, no se generan gastos y no se tocan otros módulos de GESTLOK.

## Actualización posterior del 29/11 (18:20 AR)

- #651 se fusionó en main (`168b017`). Windows es **principal** por sucursal, central de respaldo. `wai-windows-principal.sql` se encuentra aplicado en Prueba y producción; Windows habilitado en ambos, Android comercial deshabilitado. No activar Railway ni comprar servicios.
- La descarga comercial `wai-local-v1/GESTLOK-WAI.exe` existe (respuesta HTTP 206, firma MZ, 34.096.568 bytes). En Prueba, una PC aprobada tuvo señal, turno exclusivo y WhatsApp verificado con central sin señal. Producción no tenía equipos Windows aprobados. No dar por certificada la recuperación física, el traspaso de central o la compatibilidad comercial hasta verificar esos pasos con línea de ensayo.
- #687: aplicar `entornos/sql/wai-exclusiones-portal.sql` después del portal WAI. Aplicado en ambos entornos. La cuenta propia de WAI no depende de un rol de Stock; la lista es la misma por sucursal. Se conservan los cinco registros existentes y se rechaza acceso cruzado. QA de lectura en producción y prueba PGlite ficticia.
- #688: la carta fuera de horario incluye también «No, gracias» tras elegir categoría. Aplicado en ambos entornos. El flujo de salida existente sigue sin crear pedidos.
- #674: listado ya implementado en main y usa la bandeja/RPC de pedidos (no crea una segunda orden). Test de 30 comandas **en memoria**, no tráfico ni carga de WhatsApp. El ensayo físico concurrente no se hizo por la regla vigente.
- #675: ya publicado y verificado por #678. #686 en pausa por decisión de arquitectura sin coste.
- Las secciones históricas de abajo conservan el procedimiento original; en caso de contradicción prevalece esta actualización.

### Vinculación QR (29/11)

- El panel consulta la conexión con WhatsApp por separado de la bandeja: sondeo cada segundo mientras Vincular está visible y cada cuatro segundos fuera del cajón. La apertura directa del QR no espera los pedidos. Se conserva la confirmación real del conector y no se solicita otra alta al local ya habilitado.
- En Chromium, con datos ficticios a 375 y 1280 px, la confirmación apareció en 0,8 s desde el estado verificado, con la bandeja pendiente y luego fallida. Un fallo de la consulta de conexión retira la confirmación y reintenta. Regresión: `qa/cypress/e2e/wai-vinculacion-qr.cy.js`. No se escanearon líneas comerciales; el tiempo del enlace real lo confirma WhatsApp. No se modificó SQL ni instaladores.

### Listado de pedidos: comanda completa (29/11)

- Se verificó que `wai_bandeja`, `wai_pedido`, `wai_pedido_guiado` y `wai_agente_tick` tienen definiciones idénticas en Prueba y producción; Munro y Torcuato tienen rubro WAI activo.
- QA SQL `qa/wai/flujo-listado-detallado.sql`: dos locales y cuentas ficticias, retiro/efectivo y delivery/transferencia, carrito con promoción, cantidades, salsas incluidas y adicional, domicilio, subtotal, envío, total y demora. Ficha idéntica en bandeja, preparación y listo/en camino (salvo el estado); se rechazó el acceso cruzado. Todo se revirtió, sin mensajes reales.
- La tarjeta del listado muestra también WhatsApp del cliente y los importes de subtotal/envío. QA Chromium con las fichas ficticias reales de la RPC y regresión Cypress `wai-order-alerts.cy.js`. Sin cambios de SQL productivo ni de los conectores.

### Autorización automática de la PC Windows (29/11)

- El código de vinculación privado generado por un dueño/administradora autorizados concede acceso automáticamente a **una sola sucursal** y tipo de equipo. Dura diez minutos, se consume al vincular, invalida otros códigos del mismo tipo/local y no permite sustituir una PC autorizada sin revocarla primero.
- Migración `entornos/sql/wai-respaldo-autoaprobacion.sql` aplicada en Prueba y producción. QA PGlite y SQL `qa/wai/flujo-autoaprobacion-pc.sql` (solo Prueba, reversión completa) verifican la autorización inmediata, uso único, aislamiento, revocación y prevención de duplicados. Android comercial permanece deshabilitado.
- La PC MUNRO ya instalada (registro de la usuaria) quedó autorizada sin reinstalación; verificada con señal reciente y sin pendientes. La autorización de la PC no equivale a una sesión WhatsApp verificada. No se escanearon números comerciales ni se modificaron sus sesiones. El instalador nuevo y el panel ya no solicitan aprobación administrativa.

### Medios de pago personalizados (aplicación WAI general)

- `entornos/sql/wai-medios-pago-personalizados.sql` aplicado en Prueba y producción. El nuevo catálogo privado por sucursal y modalidad (retiro/delivery) permite alta, renombre, desactivación y baja de opciones. Los medios estándar vigentes se heredan sin modificar las selecciones previas ni las del Chat web. Límite: 5 activos y opción humana por encuesta, hasta 20 guardados por modalidad.
- Identificadores estables: efectivo y transferencia conservan su identidad, el bot usa la etiqueta elegida y `pago_nombre` guarda la etiqueta histórica de la comanda. El nombre no altera los importes ni da por confirmado un pago. QA `qa/wai/flujo-medios-pago-personalizados.sql`: dos comercios ficticios, voto/texto, opciones dadas de baja o desactivadas, aislamiento, transferencia y persistencia al renombrar; todo revertido. Chromium móvil y PC: edición, alta, baja, guardado y reapertura sin tráfico real. El checksum de los medios preexistentes en producción no cambió.
- Pendiente de revisión separado: el campo descuento por efectivo ya es configurable, pero el cotizador WAI calcula subtotal + envío sin consultarlo; no se modificó el algoritmo de cobro en este cambio. Validar condiciones y promociones antes de activar ese cálculo. Se mantienen las restricciones de prueba física y conexión comercial.

### Entrega de fotos de carta: compatibilidad con motores instalados (29/11, 23:03 AR)

- Incidente Munro a las 22:50: la foto `almuerzos.jpg` tenía `estado=incierto`, sin ID WhatsApp ni confirmación de entrega; transcurrieron solo 0,19 s entre la reserva y la continuación, que sí llegó y tuvo recibo. La PC local estaba en señal, pero no tenía llave de la línea ni turno; atendía el central. La nueva métrica privada `motor_fotos` confirmó en producción que el central todavía usa el protocolo anterior (`espera_v1`), cuyo cargador rechaza URLs de producción antes de llamar a WhatsApp.
- `wai-fotos-compatibilidad-transporte.sql`, aplicado en Prueba y producción: solo al motor anterior se entregan internamente las cinco URLs estáticas públicas compatibles de Mi Gusto; comprobadas las cinco imágenes byte a byte entre gestlok.com.ar y el host público histórico. La URL canónica del mensaje, la sucursal, su autorización y la imagen nativa no cambian. El motor actual (`siguiente_v2`) conserva exclusivamente la URL de producción. No se remapean URLs de Storage, clientes ni archivos arbitrarios; no se envían links al cliente. El puente es transitorio hasta que el central anterior adopte la edición autoactualizable. Si se actualizan los cinco archivos estáticos, volver a verificar su igualdad en ambos hosts antes de mantener el puente. No usar Prueba para datos privados de producción.
- Diagnóstico del motor actualizado: distinguir descarga fallida (sin envío), sesión no vigente y transporte incierto (sin reintentar). El panel presenta la causa; el recibo real de WhatsApp sigue siendo la única prueba de entrega. No se reenvió ninguna foto histórica. QA SQL con dos nuevas sucursales ficticias y deshacer completo: motor anterior/actual, imagen canónica, URL privada no remapeada, continuación, ausencia de duplicados y autorización. Las 5 imágenes públicas reales se cargaron correctamente; las pruebas del conector usan sockets simulados. Validar la nueva solicitud en línea autorizada, no afirmar entrega real hasta observar ID y recibo.
- La edición del conector anterior a la actualización automática no puede instalar un supervisor a distancia. Actualizar una vez **solo el central administrado** a la edición vigente, conservando configuración y sesión; los usuarios Windows que ya tienen supervisor reciben mejoras por sí solos. No revocar, no reinstalar en los locales ni escanear otro QR a causa de esta reparación. Don Torcuato estaba desconectado; no se vincula por nuestra cuenta.

## 1. Publicado en producción (main)

| Qué | PR | Commit en main | Verificación |
|---|---|---|---|
| Fotos por categoría, opcionales y configurables por sucursal (Ajustes → Botones y respuestas) | #677 | `bf63fe4` | QA SQL `qa/wai/flujo-fotos-categoria.sql` en Prueba (ambas sucursales, con deshacer), Cypress `wai-category-photos.cy.js` 4/4 y recorrido en Chrome |
| Menú contextual de conversaciones (archivar / desarchivar / eliminar) | #678 | `cac6a2c` | QA SQL en Prueba en ambas sucursales con deshacer, Cypress `wai-conversation-menu.cy.js` 3/3, SQL aplicado en producción con el OK de la dueña (29/11 12:22) y prueba con deshacer en producción para Munro y Torcuato |
| Descarga del instalador de respaldo (arreglo de #676) | #679 | `13fd6b4` | Cypress `wai-respaldo-descarga.cy.js` 3/3, specs anteriores actualizados (`wai-menu-disponibilidad`, `wai-admin-access`), recorrido en Chrome, .exe y .apk bajados sin iniciar sesión con SHA-256 correcto |

Publish mgstock y la sincronización a Prueba/Testing de `cac6a2c` terminaron en verde (despliegue de GitHub Pages en gestlok.com.ar: success). #677 y #679 no necesitan SQL en producción; el de #678 ya está aplicado.

Qué cambió con #679:
- En Prueba, «Windows · ensayo (.exe)» y «Android · ensayo (.apk)» descargan desde la versión previa `wai-local-ensayo`. Antes llevaban a artefactos de Actions, que piden cuenta de GitHub.
- En producción no aparece ningún instalador. Se muestra «Respaldo autónomo pendiente de publicación» hasta que exista `wai-local-v1`.
- El `.html` se llama «Acceso directo (.html)» y aclara que no es el respaldo.
- Las confirmaciones del respaldo aparecen dentro del panel, sin `confirm()`.

## 2. PR #678 (menú contextual de conversaciones): PUBLICADO

- SQL `entornos/sql/wai-conversaciones-privadas.sql` aplicado en producción (`vgsepaaewbctjsjcpeta`) el 29/11 a las 12:22, con autorización de la dueña. md5 de la bandeja antes del parche: `f3c602a00a1a8b27496f61f4961406d5`.
- Verificado:
  - La tabla `wai_conversacion_visibilidad` existe, tiene RLS y no tiene acceso directo para `authenticated`.
  - La RPC no se puede ejecutar como `anon`.
  - La bandeja quedó parcheada.
- Prueba en producción que se deshace sola (`raise ZX009`), con la cuenta WAI de cada local:
  - Munro y Torcuato ven su propia bandeja.
  - Un hilo inexistente da «Conversación no disponible».
  - La otra sucursal da 42501 (sin permiso), tanto para la bandeja como para ocultar.
  - Sin sesión da 42501.
  - Producción tenía 0 conversaciones ocultas.
- Fusionado en main `cac6a2c` (squash). Publish y sincronización en verde.
- Funciones: clic derecho (PC), pulsación prolongada (Android/iOS; si se desliza se cancela) y tecla Menú/Shift+F10. Permite archivar, desarchivar y eliminar, con confirmación dentro del panel. Solo oculta la conversación en la bandeja de esa sucursal; no borra mensajes ni pedidos. Un mensaje nuevo del cliente la vuelve a mostrar. Si hay un pedido abierto o un reclamo sin resolver, las opciones se bloquean. Solo pueden usarla los niveles `gestionar` y `configurar`.

## 3. PR #651: instaladores listos para la prueba física (borrador hasta aprobarla)

Un **instalador general** por plataforma. Cada local, el actual y los que se sumen, lo descarga desde **su** WAI → Ajustes → Sincronización y descarga. El código que genera ese local (vence a los 10 minutos y sirve una vez) hace que el equipo sincronice **solo esa sucursal**. El interruptor del respaldo es general (`wai_respaldo_control`), así que al habilitarlo aparece para todos los locales, también los nuevos, sin tocar nada por local.

**Windows:** `GESTLOK-WAI.exe` (comercial) y `GESTLOK-WAI-ENSAYO-Windows.exe` (ensayo).
- Incluye Node, dependencias y el lanzador `GESTLOK-WAI-Respaldo.exe` (C#/.NET Framework 4, viene con Windows 10/11).
- No hay que instalar nada más ni usar comandos.
- Al terminar la instalación se abre la ventana «Vincular esta PC»: se pega el código y se pone el nombre de la PC.
- El código viaja por stdin, nunca por la línea de comandos.
- Accesos en el menú Inicio: «Vincular esta PC», «Estado del respaldo» (iniciar ahora, abrir panel, desvincular) y «Abrir panel WAI».
- Inicio automático oculto al entrar a Windows desde la carpeta Inicio, sin VBScript ni consola.
- Supervisor más conector con bloqueos del sistema: no se duplican y se recuperan solos tras una caída.
- La edición de ensayo solo acepta códigos de Prueba (`T-`) y tiene AppId y carpeta propios.

**Android:** `GESTLOK-WAI-Android.apk` (comercial, paquete `ar.com.gestlok.wai.backup`) y `GESTLOK-WAI-ENSAYO-Android.apk` (paquete `ar.com.gestlok.wai.backup.ensayo`, solo Prueba, firma efímera).
- Node y las dependencias van dentro del APK; no se usa Termux.
- Servicio visible con inicio al encender (BOOT_COMPLETED) y reintento cada 10 s.
- Pide permitir el uso de batería en segundo plano.
- La edición comercial se firma con la **clave permanente**. Su huella pública está en `tools/wai-connector/android/release-cert.sha256` (`216ab7f0…cd3667`); si la firma no coincide, la compilación falla.
- Secretos del repositorio: `ANDROID_KEYSTORE_B64` y `ANDROID_KEYSTORE_PASS`. Los carga la dueña; esta sesión no puede escribir secretos. La dueña tiene una copia de la clave.

**CI (`wai-local-windows.yml` y `wai-local-android.yml`), las dos ediciones en cada push:**
- Windows:
  - Instala en silencio y revisa los archivos y los entornos: el ensayo solo tiene `prueba`; el comercial, `produccion` y `prueba`.
  - Busca credenciales privadas en el paquete (`scan-secrets.mjs`: JWT que no sean anon, `sb_secret_`, llaves PEM).
  - Verifica el acceso de inicio y que un equipo sin vincular no arranque nada.
  - Con un perfil de Prueba falso (el servidor lo rechaza): inicio oculto, sin duplicados, el conector vuelve solo tras matarlo, detención, desinstalación limpia.
- Android:
  - Entornos, ausencia de credenciales y firma.
  - Emulador Android 35 con verificación del runtime y reinicio real.
- El ensayo se publica en la versión previa `wai-local-ensayo`. Incluye:
  - `GESTLOK-WAI-ENSAYO-Windows.exe`.
  - `GESTLOK-WAI-ENSAYO-Android.apk`.
  - `GESTLOK-WAI-Conector-central-ENSAYO.zip`: el conector central con el reparto de claves por línea; hace falta en la PC o el teléfono central de la administradora.
  - Los archivos `SHA256SUMS-*`.

**Prueba física (la hace la dueña, con una línea de WhatsApp de ENSAYO, nunca Munro ni Torcuato):**
1. Conector central de **Prueba**: reemplazar los archivos de la carpeta del conector por los de `GESTLOK-WAI-Conector-central-ENSAYO.zip`, sin borrar `node_modules` ni las sesiones, y abrir `INICIAR-WAI.cmd`.
2. Portal de Prueba (administración): «Habilitar respaldo local» y, si corresponde, «Habilitar respaldo Android».
3. En la sucursal de ensayo, Ajustes → Sincronización y descarga:
   - **PC:** «Windows · ensayo (.exe)» → instalar → «Vincular esta PC» con el «Código para PC Windows».
   - **Celular:** «Android · ensayo (.apk)» → instalar → «Vincular teléfono» con el «Código para Android», permitir notificaciones y batería sin restricciones.
4. Aprobar cada equipo en el portal y comprobar en WAI que figure «En espera».
5. Ensayos:
   - Cerrar el conector central: la PC del local debe pasar a «Atendiendo» en menos de un minuto.
   - Apagar la PC del local: atiende el Android.
   - Volver a encender: retoma el central o la PC.
   - Android con pantalla apagada y con datos móviles.
   - Reiniciar el teléfono y la PC: vuelven solos.
   - Cortar el wifi y volver a conectarlo.
   - Mensajes de texto e imagen.
   - Revocar un equipo: deja de atender.
   - Otra sucursal de ensayo no ve ni atiende líneas ajenas.
   - iPhone: Safari → Agregar a inicio → iniciar sesión y ver pedidos.

**Publicación comercial (solo si la prueba física se aprueba), en este orden:**
1. Marcar #651 como listo y fusionarlo (squash) después de su CI en verde.
2. Aplicar `entornos/sql/wai-respaldo-local.sql` en producción, con el OK de la dueña. Es idempotente y deja los flags en false. Verificar que `wai_piloto_entorno.habilitado` sea true en producción.
3. Actions → «WAI · instalador Windows por sucursal» y «WAI · instalador Android por sucursal» → Run workflow en `main` con `publicar` y `confirmacion = prueba-fisica-aprobada`. Eso crea `wai-local-v1/GESTLOK-WAI.exe` y `wai-local-android-v1/GESTLOK-WAI-Android.apk`, las URLs que ya usa el panel de producción. Android se niega a publicar sin firma permanente.
4. Actualizar el conector central de producción (PC y teléfono) con el código de main.
5. Portal de producción: «Habilitar respaldo local»; después, por separado, «Habilitar respaldo Android». Desde ese momento cada local ve sus descargas y sus códigos.

## 4. Issue #676

La descarga quedó corregida y publicada con #679. Los instaladores autónomos están en el punto 3: listos y verificados en CI, pendientes de la prueba física. Cerrar el issue cuando se publique `wai-local-v1`.

## 5. Verificaciones hechas (29/11)

- **Persistencia:** prueba integral en Prueba aprobada (retiro con efectivo y delivery con transferencia). Ninguna función borra historial de WAI, ni en Prueba ni en producción. Restricciones únicas aseguran idempotencia. 0 registros huérfanos. Archivar o eliminar conversaciones (#678) no borra mensajes ni pedidos.
- **Seguridad y aislamiento:**
  - Test `wai-accesos-locales` aprobado.
  - Tablas WAI de producción con RLS y sin grants directos.
  - RPC anónimas solo con token.
  - Una sucursal no puede ver ni ocultar conversaciones de otra («Conversación no disponible» / 42501).
  - El nivel `ver` no puede ocultar.
  - Advisors de Supabase: solo WARN/INFO.
- **Pruebas:** Cypress en CI para #677, #678, #679 y #651, y tests unitarios `node --test tests/wai-*.test.mjs`. Cypress no corre en local (download.cypress.io bloqueado); para validar en local se usa Playwright con Chrome en `http://localhost:3999` (hace falta origen seguro por `crypto.randomUUID`), interceptando `/vendor/supabase.js` con el mock del spec.

## 6. Datos técnicos para no tropezar

- `gh` sin GraphQL: usar REST (`gh api`). El merge exige el sha completo de 40 caracteres.
- `git fetch origin rama` puede dejar viejo el ref de seguimiento. Usar `git fetch origin "+refs/heads/X:refs/remotes/origin/X"` antes de `reset`/`merge`.
- Cada cambio en `wai.js`/`wai.css` obliga a subir `?v=` en `public/wai/index.html`, `public/chat/wai/index.html` y `public/chat/wai/prueba/index.html`.
- El SQL de WAI se aplica a mano: primero Prueba (`irqeitzbfyerxcrogkyh`), con QA que termina en `raise exception` para deshacer; producción (`vgsepaaewbctjsjcpeta`) solo con el OK de la dueña.

### Carta nativa y tiempo de respuesta (29/11, incidente Munro)

- Diagnóstico de producción: las fotos de las dos categorías elegidas quedaron con estado incierto y sin WA ID/recibo. El cargador Node aceptaba exclusivamente URLs de Prueba, mientras que producción tenía las cinco imágenes correctas en gestlok.com.ar. No era una foto mal configurada. Las cinco descargan como JPEG con el cargador corregido.
- `menu-media.mjs` selecciona los orígenes públicos permitidos por la configuración del conector (producción o Prueba), sin aceptar redirecciones, otros hosts, rutas arbitrarias ni archivos mayores a 2 MB. Se mantiene el envío nativo y el mismo permiso por línea/contacto.
- `wai-fotos-nativas-continuacion.sql`: en ambas bases, aunque una foto resulte incierta se ofrecen opciones para seguir viendo promociones/carta, consultar productos/precios, pedir o hablar con alguien (según configuración). No se repite una foto incierta. Si el cliente avanzó o el hilo se cerró, no se encola una continuación obsoleta. Un conector sin fotos ofrece texto, no enlaces externos; también cuando está cerrado. Escribir «Carta»/«Menú» muestra las categorías nativas cuando existen. El enlace del menú interactivo solicitado explícitamente para hacer pedidos se conserva.
- Optimización: motor `siguiente_v2` combina toma de corrección manual y mensaje en una consulta autenticada sin cambiar prioridad ni pausa original de cuatro segundos del servidor (objetivo de cinco segundos en el chat); el conector evita consultar mapeos remotos de LID cuando el voto se descifra directamente y despierta la siguiente pregunta ante una foto incierta. Mantiene compatibilidad con conectores anteriores. En Prueba se detectó una versión antigua del motor sin soporte completo de encuestas/fotos; quedó alineado con producción.
- Panel: foto ampliada dentro del chat, cierre con botón/Escape, ninguna pestaña adicional. QA SQL real `qa/wai/flujo-fotos-nativas-continuacion.sql` prueba saludo, carta por texto, categorías, voto, pausa, envío aceptado e incierto, continuación, regreso a las categorías y aislamiento de credenciales con dos comercios ficticios (todo revertido). Pruebas del conector con transportes simulados; sin QR, reenvíos históricos ni WhatsApp real.
- Actualizar el conector instalado en la PC central y las PCs locales: la corrección del cargador requiere sustituir los archivos del motor. La actualización de la versión Windows existente se publica tras pasar los ensayos de CI; no implica una nueva certificación física. Mantener configuración privada, códigos y sesiones; no revocar ni escanear QR por este cambio. El tiempo y la entrega final en el teléfono requieren ensayo de una línea autorizada; no se efectuó con clientes.

## Sincronización ágil (30/11)
- Los mensajes manuales (autor autenticado) ya no pasan por la pausa automática de 4 s. Se mantiene esa pausa para el bot, la reserva única, el consentimiento y la exclusión por local.
- Motor actualizado: consulta ligera de trabajo manual pendiente cada 1,25 s por línea activa (solo IDs internos y con clave/revisión/turno válidos); despierta solo los contactos con trabajo. Si el servidor no admite la consulta, conserva el heartbeat. Confirmaciones de entrega y mensajes del teléfono despiertan el motor por evento.
- Bandeja visible cada 1,5 s, en segundo plano cada 4 s si están activados los avisos. El control de conexión permanece separado, sin solicitudes superpuestas.
- SQL: `entornos/sql/wai-sincronizacion-agil.sql`; QA de dos locales ficticios, con rollback en `qa/wai/flujo-fotos-nativas-continuacion.sql`. La reducción real depende de internet y del motor instalado; no confundir simulación con entrega en WhatsApp.

## Prioridad de atención humana
- Si la persona del local escribe en WAI o desde su WhatsApp, el asistente deja de responder en ese hilo. La pausa es por conversación y conserva pedidos, avisos operativos y las sesiones. Se puede reactivar el asistente explícitamente y cerrar el hilo con los controles existentes.
- Antes de abrir un hilo por primera vez, los motores actualizados notifican únicamente metadatos de salidas humanas directas y recientes. No ingresan contactos ni importan historial por esas salidas; se registra una huella por línea para evitar que la primera respuesta del cliente active el saludo. Un aviso de otra sucursal no pausa este hilo.
- Un acuse simple (p. ej. «Ok. Gracias») fuera de un pedido guiado no genera saludo ni menú, incluso en un motor anterior. Las consultas reales mantienen el flujo normal.
- SQL: `entornos/sql/wai-prioridad-humana.sql`. QA real en Prueba: `qa/wai/flujo-prioridad-humana.sql`, con dos sucursales sintéticas y rollback; regresión de fotos y pedidos aprobada. Los tests del motor simulan eventos entrantes y salientes; no envían WhatsApp reales. Las salidas de un teléfono para contactos todavía desconocidos requieren motor actualizado y conectado. 

## Enlace de pedidos por sucursal y WAI gratuito (01/12/2026)
- Administradora → Empresas y locales → empresa → responsable → tarjeta del local: «Enlace para realizar pedidos», URL y «Guardar enlace». Vacío restaura el comportamiento anterior.
- Migración final `entornos/sql/wai-enlace-pedidos-gratuito.sql`: tabla privada con RLS, RPC exclusiva de administradora que valida empresa/local y HTTP(S), y `wai_menu_invitar` conserva vigencia, atención manual, deduplicación y URL de fallback del entorno. No se heredan enlaces a otras sucursales.
- Se retiran cuotas del panel y ambos triggers de bloqueo WAI. La RPC anterior rechaza modificaciones incluso desde páginas cacheadas. Se conserva el historial y no se modifican suscripciones de otros productos, accesos habilitados ni sesiones WhatsApp.
- QA real reversible en Prueba: `qa/wai/flujo-enlace-pedidos-gratuito.sql`; el error intencional ZX009 / QA_OK certifica éxito y deshace todos los datos sintéticos.

## Vinculación local automática · PR #732 (02/12/2026)
- El panel detecta el instalador en loopback (producción 17483, ensayo 17484), comprueba el ID y sucursal contra el registro autorizado y entrega el código privado automáticamente. No sustituye otra PC ni fuerza QR al ingresar. El navegador puede solicitar permiso de acceso a red local. Una versión anterior del instalador necesita la actualización inicial para incorporar el puente; actualizar solo la página no instala programas.
- El instalador inicia el puente al ingresar a Windows y abre WAI al finalizar. Se mantiene el supervisor del motor, los bloqueos contra duplicados y la recuperación automática.
- SQL en orden: `wai-local-exclusivo.sql`, `wai-local-recepcion.sql`. Nuevas líneas sin credenciales/señal empiezan locales; las sesiones anteriores solo pasan a exclusivas tras señal y WhatsApp verificados desde la PC autorizada. No se borran credenciales ni se cambia la clave de cifrado. Una sucursal exclusiva no vuelve al central ni Android al apagar la PC. Supabase sigue almacenando configuración y estado.
- QA: tests de puente, alta, aislamiento y regresiones WAI; `qa/wai/flujo-local-exclusivo.sql` en Prueba, con reversión completa. La confirmación física en Windows y el escaneo de una línea de ensayo deben distinguirse de las pruebas automatizadas: no se escanearon Munro/Torcuato ni se enviaron mensajes reales.

## Central principal 24 h · incidente Munro (05/12/2026)
- **Incidente:** Munro figuraba «Sin señal» desde el 04/12 23:58 aunque la central estaba activa. Desde #732 la PC del local tomaba su línea y la base la marcaba «exclusiva» (`wai_local_exclusivo.activo=true`). Con esa marca el servidor central no podía volver a tomarla: cuando la PC de Munro se apagaba o perdía internet, nadie atendía la línea y «Vincular / revisar QR» desde la central no hacía nada. Torcuato no tenía la marca y lo atiende la central sin cortes.
- **Regla vigente (acordada con la dueña el 29/11 y confirmada el 05/12):** el servidor central atiende todas las líneas, las 24 h. La PC de cada local (y el Android, si está habilitado) queda de respaldo: toma **solo su propia línea** cuando el central deja de dar señal por más de 45 s. Cuando el central vuelve, la PC cierra, libera el turno y el central retoma la línea con la misma sesión, sin QR.
- **SQL:** `entornos/sql/wai-central-principal-24h.sql`, idempotente, aplicado en Prueba y en producción el 05/12 con el OK de la dueña. Hace tres cosas:
  - En `gestlok_chat_wai_respaldo_sync`, la PC Windows espera mientras el central tiene señal, igual que Android.
  - Ni la sincronización ni `gestlok_chat_wai_respaldo_vincular` vuelven a activar `wai_local_exclusivo`.
  - Pone todas las marcas en `false`.
  - No borra credenciales, sesiones, historial ni equipos.
- **Pruebas:** dos casos nuevos en `tests/wai-respaldo-local.test.mjs` (Munro apagada → central sin QR → PC en espera → central caído → PC → central de vuelta; PC nueva sin exclusividad). QA real con deshacer en Prueba: `qa/wai/flujo-central-principal-24h.sql` (reemplaza a `flujo-local-exclusivo.sql`).
- **No volver a activar** la exclusividad por PC sin pedido explícito de la dueña: deja al local sin atención cuando su PC se apaga.
- **PC de Munro:** su programa no da señal desde el 04/12 23:58, aunque la PC esté prendida. El inicio automático depende de que alguien inicie sesión en Windows. Para que vuelva a quedar de respaldo: Inicio → GESTLOK WAI → «Estado del respaldo» → «Iniciar ahora».
- **Segunda causa de las caídas (05/12, 13:11):** Munro y Torcuato quedaron «desconectado» a la vez en la central, con la central dando señal. Al pedir «reconectar» volvieron en 20 s y sin QR. El motor marcaba como definitivo cualquier cierre de WhatsApp que no fuera transitorio (sesión reemplazada, sesión dañada, código desconocido) y no volvía a intentar hasta que alguien tocaba el botón. Ahora `session.mjs` reintenta solo, con la misma sesión, a los 30 s, 1 min, 2 min y después cada 4 min. Solo se detiene si WhatsApp revocó la vinculación (`loggedOut`, código 401) o si el número no coincide. La central y las PC lo reciben por la actualización automática del motor al publicarse en main.

## Pedido por enlace externo: cierre y cliente que vuelve (05/12/2026)
- **Pedido de la dueña:** en Munro y Torcuato, «Hacer un pedido» envía el enlace de Te Pido (`wai_enlaces_pedidos`). Después de ese mensaje la atención tiene que terminar sola, sin avisar al cliente. Si el cliente vuelve a escribir dentro de las 4 h, el bot lo reconoce y le muestra: Ver carta / Hacer un pedido / Tuve un problema con mi pedido / Hablar con una persona. Con «Tuve un problema» pide disculpas, le pide que cuente qué pasó y avisa que pronto se comunican.
- **SQL:** `entornos/sql/wai-enlace-pedido-cierre-regreso.sql`, con guardas md5. Se aplicó en Prueba y en producción el 05/12.
  - `wai_ciclos.motivo` admite `pedido_enlace`.
  - `wai_cierre_tick`: cuando el enlace lleva 2 min entregado y no hubo nada nuevo, cierra la atención con `pedido_enlace`, sin enviar mensajes.
  - `wai_agente_tick`: si la atención nueva empieza dentro de las 4 h de ese cierre (`wai_regreso_enlace`), el primer mensaje recibe el menú «regreso». «Tuve un problema», tocado o escrito (`wai_regreso_problema`), envía la disculpa y pasa la conversación a una persona (`manual` + `pendiente`, que dispara el aviso de atención humana).
  - Menú «regreso» predeterminado (`wai_autog_menu_default`) con esas 4 opciones. Se puede editar por local en «Editor del bot».
  - Después de las 4 h vuelve la bienvenida normal.
- **QA:** `qa/wai/flujo-enlace-pedido-regreso.sql` en Prueba, revertido. También se corrió una prueba equivalente en producción con un cliente ficticio y deshacer, sobre la configuración real de Munro y Torcuato.

## Reconocimiento de pedidos escritos y bienvenida con aplicación (09/12/2026)

- Mi Gusto Munro, Don Torcuato y Mi Gusto Prueba: si hay enlace externo guardado, WAI identifica solicitudes escritas (también saludos con cantidades, sabores, domicilio y pago), sin exigir pulsar «Hacer un pedido». Envía la bienvenida aprobada, el enlace de la sucursal y el ofrecimiento de ayuda para registrarse o usar la aplicación. Fuera de horario incluye aviso de cierre sin prometer que el pedido está confirmado.
- Los fragmentos de una misma solicitud recibidos durante los 2 minutos siguientes no duplican el enlace. No crean una comanda interna; el cierre silencioso y la posventa se mantienen. Una consulta de precio, carta, ayuda, un reclamo o un pedido interno activo no se redirigen automáticamente. No se modificó ninguna sesión, configuración ni enlace existente.
- SQL: `entornos/sql/wai-intencion-pedidos-migusto.sql` aplicado en Testing y producción. QA `qa/wai/flujo-intencion-pedidos-migusto.sql` y `qa/wai/flujo-enlace-pedido-regreso.sql` pasaron en Testing y revirtieron todos los datos ficticios. En producción se verificó, sin enviar mensajes, que los enlaces y la detección están activos para los tres locales y las nuevas funciones privadas no son ejecutables por anon ni authenticated.

## Ayuda con la aplicación y atención humana (09/12/2026)

- Mi Gusto Munro, Don Torcuato y Mi Gusto Prueba: WAI reconoce solicitudes explícitas de ayuda, asesoramiento, registro, acceso y dificultades para hacer pedidos; también los botones de atención humana. Responde exactamente «¡Por supuesto! 😊 Estamos para ayudarte.\nEn breve, una persona de nuestro equipo te va a asesorar» y marca atención al cliente pendiente/manual. El asistente no vuelve a responder mientras esté en manual. Los reclamos de una compra previa conservan su flujo; los pedidos normales mantienen su enlace. No modifica conexiones ni envía mensajes de ensayo reales.
- SQL: `entornos/sql/wai-ayuda-app-migusto.sql` aplicado en Testing y producción. QA `qa/wai/flujo-ayuda-app-migusto.sql` y regresiones de intención y regreso verificadas en Testing con reversión de todos los datos ficticios. Producción verificada sin envíos.

## Retorno al día siguiente de una atención pendiente (09/12/2026)

- Causa: `wai_agente_tick` no responde en manual y `wai_cerrar_hilo` impide cerrar mientras sigue pendiente. Un cliente que volvía otro día podía quedar sin respuesta indefinidamente.
- `entornos/sql/wai-pendientes-regreso-dia.sql`, aplicado en Testing y producción: cuando llega un nuevo texto otro día (fecha de Buenos Aires) a un pendiente de Mi Gusto sin comanda interna, cierra silenciosamente el ciclo anterior y abre uno nuevo, con su historial intacto. No envía nada por el mero cambio de fecha. Conserva el modo manual si hubo actividad humana reciente, una ficha, pedido/reclamo activo, programación o envío reservado; no modifica sesiones ni enlaces.
- QA `qa/wai/flujo-pendientes-regreso-dia.sql` en Testing: ambas sucursales, mismo día, humano reciente, ficha, envío reservado, programación, reapertura al día siguiente, enlace único e historial intacto. También pasaron las regresiones de ayuda, intención y regreso. Datos ficticios revertidos, sin envíos reales. Producción: función privada, verificada tras aplicar.
