# WAI ligero por local (preparación de plataforma)

Este cambio **no habilita ningún local ni modifica WAI Web, GESTLOK Local, instaladores, sesiones, QR o respaldo**. No se insertan filas de configuración. Munro y Don Torcuato conservan exactamente el modo y los textos ligeros existentes.

## Configuración futura (administración)

Un local nuevo sólo entra en este modo con un registro privado, explícitamente autorizado. No hereda el modo ni el enlace de otro local de la franquicia.

- La RPC autenticada `gestlok_chat_wai_ligero_admin` exige la creadora/administradora de plataforma y la pareja real empresa/local. No lista todos los locales ni permite modificar los dos existentes.
- `preparar`: guarda enlace HTTPS propio para la bienvenida y plantilla con un único `{{enlace}}`; deja el modo desautorizado incluso al editar una configuración previamente autorizada.
- `autorizar`: confirma explícitamente el local preparado, requiere rubro y riesgo WAI habilitados; **sólo selecciona el modo**, no enciende el motor ni autoriza un contacto.
- `desautorizar`: requiere confirmación explícita y pausa previa de motores (no sustituye una orden de apagado).
- Las tres escrituras requieren motor, piloto y respaldo apagados. La lectura es acotada al local.
- El enlace para pedir se lee siempre de `wai_enlaces_pedidos` para ese local. La edición existente `wai_pedidos_ajustes_local` mantiene permisos y texto por tienda; no hay una segunda copia del enlace.
- Una bienvenida de WAI Web de GESTLOK, si se elige, debe apuntar al slug exacto de esa tienda. Un destino HTTPS externo requiere que la administración compruebe titularidad y recorrido antes de autorizar. El validador es sintáctico, no demuestra que un sitio exista ni que pertenezca al comercio.
- Sin enlace de pedido válido, una solicitud explícita pasa a atención humana; no se inventa otro enlace. La intención de pedido genérica exige palabras de compra claras y no supone comida/empanadas. El texto local personalizado se usa si tiene sólo un marcador y no incluye otro enlace fijo.

## Integración pendiente antes de habilitar una tienda nueva

1. Publicar y verificar en un entorno aislado la gate de un solo contacto/instancia (#859), las correcciones de atención manual (#860) y el panel piloto (#863). No reutilizar conectores ni autenticaciones antiguas.
2. La selección de líneas del motor, el endpoint de señal v4 y el piloto actual tienen restricciones expresas para Munro/Torcuato. Generalizarlas en otro cambio manteniendo autorización de línea/instancia/contacto, presupuesto, corte y exclusiones. No eliminar esas restricciones para hacer pasar una prueba.
3. Incorporar la configuración del modo a la interfaz exclusiva de administración. Los gerentes siguen editando su enlace/texto de pedido en Ajustes del local; deben pedir verificación y autorización del destino de bienvenida. No pueden habilitar el modo por sí solos.
4. Si se quiere WAI Web para ese nuevo negocio, verificar primero su recorrido web completo; actualmente el modo enlace de WAI Web tiene su propia selección de locales, que esta migración no toca. No recomendar ni anunciar un link web hasta probarlo.
5. Ensayo de nueva sucursal: contacto propio de prueba autorizado, sin clientes reales; validar permiso, aislamiento de tenants, greeting, pedido al enlace correcto, ayuda/atención manual, Aviso Retira y publicidad. Medir RPC, volumen de respuestas y descarga de medios; corte antes de QR/operación comercial si falla el presupuesto. No declarar relevo PC-central probado sin simular pérdida de PC y recuperación.

## Aplicación

Sólo después de revisión y CI, con los motores apagados, aplicar las correcciones de prioridad humana/ahorro antes de esta migración. Confirmar que existen cero filas nuevas, que las dos tiendas anteriores siguen en el modo ligero y todos los demás locales no autorizados permanecen fuera. Verificar los anclajes del handler antes de aplicar: se aborta ante versiones inesperadas; no sustituye la función de encolado ni altera políticas de los demás módulos.