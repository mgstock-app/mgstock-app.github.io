# Enlace de pedidos en Ajustes del local · 02/12/2026

El campo fue incorporado en `eb72c00b` (PR #731), dentro de las tarjetas del panel general de administradora. La revisión de `c02054cf` (#732) y `9dfafd52` (#733), y del JavaScript servido en producción antes de esta corrección, confirma que ninguno lo eliminó: `orderLinkForm` y su llamada en `localCard` seguían presentes. No hay evidencia de un commit que haya borrado el campo. Faltaba en el recorrido Ajustes → Bot → Asistente y pedidos.

Se reutiliza el mismo formulario desde ese recorrido y las tarjetas originales. Ambos consultan y guardan mediante `wai_admin_enlace_pedidos`, con el mismo par empresa/local y la tabla privada existente. Solo la administradora accede al editor. Una consulta fallida no produce un formulario vacío; ofrece reintentar. Las respuestas tardías al cambiar de local se descartan.

Sin migraciones, tablas, RPC ni configuraciones nuevas. Sin cambios de motor, conexiones o sesiones de WhatsApp. Los enlaces comerciales quedan únicamente en Supabase.

Regresión: `tests/wai-order-link-settings.test.mjs` prueba el render real de Asistente y pedidos, lectura y guardado independiente de tres sucursales, permisos, errores y cambio de local. `qa/cypress/e2e/wai-enlace-pedidos.cy.js` mantiene las pruebas de tarjetas y agrega el recorrido de Ajustes a 375 y 1280 px, persistencia al reabrir y aislamiento.
