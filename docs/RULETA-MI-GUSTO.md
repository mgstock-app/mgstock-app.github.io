# Ruleta de Mi Gusto
Gestlok > Reseñas > Abrir ruleta. El equipo autorizado genera una invitación privada por cliente y comparte el enlace. No se pide correo, inicio de sesión, opinión ni reseña. Un premio final por enlace; volver a abrir el mismo enlace recupera el resultado. Como no se identifica a la persona, dos invitaciones distintas permiten dos premios.
La probabilidad de 10% OFF es 90% por giro; otros tres premios 2,5% cada uno y cuatro giros extra de 0,625% cada uno. La base de datos decide y registra los resultados. Canje único en la sucursal emisora. No se modifica el calendario ni los cupones existentes del módulo Reseñas. Los cupones de ruleta no tienen vencimiento automático.
## Puesta en marcha
1. Aplicar las migraciones 20261210050000 y 20261211140000 en orden. La segunda conserva los datos históricos y reemplaza el acceso con Google por el token de invitación.
2. Desplegar ruleta-invitacion con verify_jwt=false: el endpoint recibe únicamente invitación y acción, y la RPC privada valida el hash de la invitación. Solo service_role puede acceder a esa RPC.
3. Publicar el código y probar una invitación por sucursal antes de compartir masivamente. No requiere autorización OAuth.
4. En VS Code, abrir la página con Live Server. Para probar con un premio real se precisa un enlace de invitación generado en Gestlok y su fragmento #invite=...; cambiar solo el origen por http://127.0.0.1:5500/index.html. No sirve seleccionar el local con ?local=... .
