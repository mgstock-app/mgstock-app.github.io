-- Mi Gusto: pedir ayuda con la aplicación pausa el asistente y avisa al local.
-- No modifica sesiones, enlaces, configuración, pedidos ni conversaciones anteriores.
create or replace function gestlok_chat_private.wai_migusto_pide_ayuda(p_texto text)
returns boolean language plpgsql stable set search_path='' as $f$
declare n text:=gestlok_chat_private.wai_normalizar(p_texto);
begin
 if n='' or n ~ '\m(no necesito ayuda|no quiero ayuda|gracias por la ayuda|muchas gracias por ayudarme|no hace falta ayuda)\M' then return false;end if;
 -- Un problema con el código de registro no es un reclamo sobre la comida.
 if n ~ '\m(no (me )?(llega|llego|recibi) (el )?codigo|no recibo (el )?codigo|codigo de verificacion no funciona|no me toma el codigo)\M' then return true;end if;
 -- Los reclamos por una compra realmente recibida conservan el flujo de posventa.
 if n ~ '\m(no (me )?llego|no recibi|me falt(o|an|aron)|faltante|pedido equivocado|pedido incompleto|pedido (llego|vino) (mal|incompleto|frio|equivocado|sin)|me (llego|mandaron|trajeron) (mal|frio|equivocado|otra cosa)|devolucion|reembolso|reclamo|queja)\M' then return false;end if;
 -- Ayuda explícita, incluso cuando el cliente no menciona la app.
 if n in ('ayuda','ayudame','ayudame por favor','asistencia','asesoramiento','atencion al cliente','humano','persona','operador','gerente')
  or n ~ '\m(necesito ayuda|quiero ayuda|quisiera ayuda|queria ayuda|me pueden ayudar|me podes ayudar|me podrian ayudar|me podrias ayudar|me ayudan|me ayudas|pueden ayudarme|podes ayudarme|podrian ayudarme|me ayudan por favor|necesito asistencia|necesito asesoramiento|me pueden asesorar|me podes asesorar|hablar con (una persona|alguien|un humano|un operador|un gerente)|atencion humana|contactar con una persona)\M' then return true;end if;
 -- Problemas de registro, acceso, uso o creación del pedido (no una compra previa).
 if n ~ '\m(no puedo|no logro|no consigo|no se|no entiendo|no me deja|no me abre|no (me )?funciona|no carga|no me carga|tengo un problema|hay un problema|me da error|me sale error|error al|como hago|como puedo|como me)\M'
  and n ~ '\m(app|aplicacion|mg lovers|registrarme|registrar|registro|registro de usuario|cuenta|iniciar sesion|ingresar|entrar|acceder|usar|utilizar|pedir|hacer (un |el |mi )?pedido|realizar (un |el |mi )?pedido|realizar la compra|comprar|pagar|link|enlace|cargar el pedido|finalizar el pedido|confirmar el pedido)\M'
  then return true;end if;
 return n ~ '\m(como (me )?registr(o|arme|ar)|como iniciar sesion|como ingresar|como entrar|como usar|como utilizar|como pedir|como hacer (un |el |mi )?pedido|como realizar (un |el |mi )?pedido)\M';
end$f$;
revoke all on function gestlok_chat_private.wai_migusto_pide_ayuda(text) from public,anon,authenticated;

do $patch$
declare d text; origen text; nuevo text;
begin
 d=pg_get_functiondef('gestlok_chat_private.wai_agente_tick(gestlok_chat_private.wai_pilotos)'::regprocedure);
 if md5(d)<>'f4bbdfa0bcb9e79ec803b2eaeb67bf0a' then raise exception 'WAI ayuda: agente_tick cambió; revisar antes de aplicar';end if;
 origen=$old$  -- Antes de la bienvenida genérica, de la carta y de la creación de un pedido interno.
$old$;
 nuevo=$new$  -- La solicitud de ayuda gana prioridad sobre el enlace, la carta y el
  -- horario de cierre. Usar el aviso existente de atención humana (pendiente/manual).
  if not a.manual and gestlok_chat_private.wai_migusto_enlace(s.id) is not null
     and (m.evento like 'agente-voto:%:humano' or m.evento like 'agente-voto:%:reciente_humano'
     or (m.evento not like 'agente-voto:%' and gestlok_chat_private.wai_migusto_pide_ayuda(m.texto))) then
   if not gestlok_chat_private.wai_pedido_encolar(p.id,'agente:'||m.id,
    '¡Por supuesto! 😊 Estamos para ayudarte.'||chr(10)||
    'En breve, una persona de nuestro equipo te va a asesorar') then exit;end if;
   -- Cancelar únicamente respuestas automáticas aún sin reservar del mismo ciclo.
   -- Mantener el aviso recién creado, mensajes manuales, estados de pedido y envíos en curso.
   update gestlok_chat_private.wai_mensajes x set cancelada_at=clock_timestamp()
    where x.ciclo_id=a.ciclo_id and x.direccion='salida' and x.estado='pendiente' and x.cancelada_at is null
      and x.creado_por is null and x.evento<>'agente:'||m.id
      and (x.evento like 'agente:%' or x.evento like 'menu:auto:%' or x.evento like 'menu:respuesta:%');
   update gestlok_chat_private.wai_mensajes set agente_procesado_at=clock_timestamp()
    where piloto_id=p.id and ciclo_id=a.ciclo_id and direccion='entrada' and agente_procesado_at is null;
   update gestlok_chat_private.wai_atencion_hilos set pendiente=true,manual=true,actualizado_at=clock_timestamp(),
    pedido_solicitado_at=case when ficha is null then null else pedido_solicitado_at end,
    pedido_texto=case when ficha is null then null else pedido_texto end,
    espera_modalidad=case when ficha is null then false else espera_modalidad end
    where hilo_id=a.hilo_id;
   exit;
  end if;
$new$||origen;
 if (length(d)-length(replace(d,origen,'')))/length(origen)<>1 then raise exception 'WAI ayuda: ancla inesperada';end if;
 execute replace(d,origen,nuevo);
end$patch$;
