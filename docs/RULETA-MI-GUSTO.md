# Ruleta de Mi Gusto (independiente de reseñas)
Gestlok > Reseñas > Abrir ruleta. El equipo autorizado genera una invitación privada y comparte su enlace. Cada enlace queda asociado a la primera cuenta Google que se autentica en él; esa persona puede regresar para consultar su código. No se pide opinión ni reseña.
El premio es único por cuenta Google y sucursal. Los giros extra no cuentan como un premio. La probabilidad de 10% OFF es 90% por giro; otros tres premios 2,5% cada uno y cuatro giros extra de 0,625% cada uno. La base de datos decide y registra los resultados. Canje único en la sucursal emisora. No se modifica el calendario ni los cupones existentes del módulo Reseñas. Los cupones de ruleta no tienen vencimiento automático.
## Puesta en marcha
1. Aplicar la migración 20261210050000_mi_gusto_ruleta_invitaciones.sql a Stock, tras verificar las pruebas.
2. Desplegar ruleta-invitacion con verify_jwt=false: el propio endpoint valida ID tokens Google y sesiones de invitación. Las RPC privadas solo se autorizan al service_role.
3. En el cliente OAuth de la ruleta (no el del ingreso de Gestlok), registrar https://gestlok.com.ar como origen JavaScript autorizado. Confirmar que su audiencia permita clientes externos.
4. Publicar el código, crear una invitación por local y verificar con una cuenta real antes de compartir masivamente.
Las pruebas de gestlok-pruebas y sus datos no se migran a producción.
