# GESTLOK WAI · cómo retomar sin repetir trabajo

Estado al **29/11/2026, 12:30 (hora de Argentina)**. Este documento reemplaza cualquier resumen anterior de los PR #651, #676, #677 y #678.

Reglas que se mantienen: los cambios aplican a los dos locales (Munro y Torcuato). No se conecta WhatsApp de Mi Gusto Munro ni de Don Torcuato, no se hace la prueba de 30 pedidos simultáneos, no se envían mensajes a clientes reales, no se generan gastos y no se tocan otros módulos de GESTLOK.

## 1. Publicado en producción (main)

| Qué | PR | Commit en main | Verificación |
|---|---|---|---|
| Fotos por categoría, opcionales y configurables por sucursal (Ajustes → Botones y respuestas) | #677 | `bf63fe4` | QA SQL `qa/wai/flujo-fotos-categoria.sql` en Prueba (ambas sucursales, con deshacer), Cypress `wai-category-photos.cy.js` 4/4 y recorrido en Chrome |
| Descarga del instalador de respaldo (arreglo de #676) | #679 | `13fd6b4` | Cypress `wai-respaldo-descarga.cy.js` 3/3, specs anteriores actualizados (`wai-menu-disponibilidad`, `wai-admin-access`), recorrido en Chrome, .exe y .apk bajados sin iniciar sesión con SHA-256 correcto |

Publish mgstock, la sincronización a Prueba/Testing y la auditoría visual de `13fd6b4` terminaron en verde. Ninguno de los dos cambios necesita SQL en producción.

Qué cambió con #679:
- En Prueba, «Windows · ensayo (.exe)» y «Android · ensayo (.apk)» descargan desde la versión previa `wai-local-ensayo`. Antes llevaban a artefactos de Actions, que piden cuenta de GitHub.
- En producción no aparece ningún instalador. Se muestra «Respaldo autónomo pendiente de publicación» hasta que exista `wai-local-v1`.
- El `.html` se llama «Acceso directo (.html)» y aclara que no es el respaldo.
- Las confirmaciones del respaldo aparecen dentro del panel, sin `confirm()`.

## 2. Terminado y en verde, sin publicar: PR #678 (menú contextual de conversaciones)

- Rama `fix/wai-conversation-menu-675`, head `72ea2f6`, ya incluye main `13fd6b4`. Assets `?v=20261129menu2`. CI: Cypress en verde, `wai-conversation-menu.cy.js` 3/3. Tests unitarios 73/73.
- Funciones: clic derecho (PC), pulsación prolongada (Android/iOS; si se desliza se cancela) y tecla Menú/Shift+F10. Permite archivar, desarchivar y eliminar, con confirmación dentro del panel. Solo oculta la conversación en la bandeja de esa sucursal; no borra mensajes ni pedidos. Un mensaje nuevo del cliente la vuelve a mostrar. Si hay un pedido abierto o un reclamo sin resolver, las opciones se bloquean. Solo pueden usarla los niveles `gestionar` y `configurar`.
- SQL `entornos/sql/wai-conversaciones-privadas.sql`: **aplicado solo en Prueba**. QA `qa/wai/flujo-conversaciones-ocultas.sql` aprobado en ambas sucursales, con deshacer.
- **Bloqueo:** el control automático de seguridad rechazó dos veces aplicar el SQL en producción (`vgsepaaewbctjsjcpeta`), porque reemplaza la función de bandeja de producción. Hace falta el OK explícito de la dueña para ese paso.
- Prechequeo de solo lectura en producción (29/11), todo correcto: la tabla nueva no existe; `wai_portal_nivel`, `wai_hilo`, `whatsapp_exclusion_key` y las columnas usadas existen; la bandeja tiene el marcador y el CTE `candidatos`. md5 de la bandeja antes del parche: `f3c602a00a1a8b27496f61f4961406d5`.
- **Pasos exactos para publicarlo:**
  1. Con el OK de la dueña, ejecutar el contenido completo de `entornos/sql/wai-conversaciones-privadas.sql` en producción. Es idempotente: si la bandeja ya tiene `wai_conversacion_visibilidad`, no la vuelve a parchear.
  2. Verificar: `select to_regclass('gestlok_chat_private.wai_conversacion_visibilidad')` no da null; `strpos(pg_get_functiondef('public.gestlok_chat_wai_bandeja(uuid,text,uuid,text,text)'::regprocedure),'wai_conversacion_visibilidad')>0`; `has_function_privilege('anon','public.gestlok_chat_wai_conversacion(uuid,uuid,text)','execute')` da false.
  3. `gh api -X POST repos/mgstock-app/mgstock-app.github.io/pulls/678/ccr/ready_for_review` y después `gh api -X PUT .../pulls/678/merge -f merge_method=squash -f sha=<sha completo de 40>`.
  4. Revisar en verde Publish mgstock y la sincronización. Abrir `gestlok.com.ar/wai/` y comprobar que la bandeja carga.
- Mientras el SQL no esté en producción, **no fusionar #678**: el menú llamaría a una RPC que no existe.

## 3. En borrador: PR #651 (instaladores Windows y Android, arranque automático, segundo plano, recuperación)

- Rama `codex/wai-respaldo-local-windows`, head `45163ce`, ya incluye main `13fd6b4`. El panel ya está en main (por #679); el PR conserva el conector (`tools/wai-connector/**`), los workflows, `entornos/sql/wai-respaldo-local.sql` (aplicado solo en Prueba, flags en false) y sus tests.
- CI de `45163ce` en verde:
  - Windows: compilación, instalación, arranque al iniciar sesión, bloqueos de supervisor y trabajador tras caída, desinstalación.
  - Android: APK arm64-v8a/x86_64, emulador Android 35, Node, transporte y cifrado, sin vincular WhatsApp.
  - Cypress completo.
  - Tests del conector y de WAI: 83/83 en local.
- Versión previa `wai-local-ensayo`, que actualiza cada push de la rama:
  - `GESTLOK-WAI-ENSAYO-Windows.exe`: SHA-256 `97a7cb6e…3a18349`, empieza con `MZ`.
  - `GESTLOK-WAI-ENSAYO-Android.apk`: SHA-256 `7dc8c690…2c70e0a2`, ZIP válido con libs arm64.
  - `SHA256SUMS-*.txt`.
  - Firma Android de **prueba efímera**; no sirve para distribución.
- **Falta, y requiere a la dueña o un equipo físico (no se puede hacer desde la nube):**
  1. Android físico ARM64: instalar el APK de ensayo, pantalla apagada, datos móviles, reinicio del teléfono, línea de WhatsApp **de ensayo**, envío y recepción de texto y multimedia.
  2. PC Windows real con línea de ensayo. Actualizar los conectores centrales (PC y teléfono) con el protocolo de turno. Ensayar corte de luz y de red, recuperación, aislamiento entre los dos locales y revocación.
  3. Firma Android persistente: crear un keystore privado y guardarlo como secreto del repo. Hacer un build de distribución que nunca incluya claves centrales.
  4. iOS Safari: agregar a inicio, iniciar sesión y ver pedidos.
  5. Recién después: aplicar `entornos/sql/wai-respaldo-local.sql` en producción, publicar `wai-local-v1` y activar los flags Windows y Android por separado.
- Mientras tanto: **no fusionar** (pide pruebas físicas).

## 4. Issue #676

La descarga quedó corregida y publicada con #679. El resto del issue (instalador final y respaldo autónomo en producción) depende del punto 3. Dejar el issue abierto.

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
