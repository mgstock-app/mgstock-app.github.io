-- WAI V2: each distinct greeting gets a response; existing event dedup, manual handoff and order guard unchanged.
create or replace function gestlok_chat_private.wai_v2_business_intent(p_texto text)
returns text language sql immutable set search_path='' as $$
 with n as(select btrim(regexp_replace(lower(translate(p_texto,'áéíóúÁÉÍÓÚ','aeiouaeiou')),'[^a-z0-9]+',' ','g')) t)
 select case when t~'\m(humano|persona|gerente|operador|reclamo|problema|queja|ayuda|error|cancelar|devolver|reembolso|no puedo|no funciona|no me deja|ya pague|ya pedi|ya compre|mi pedido|seguimiento|comprobante|cuando llega|cuanto tarda)\M' then 'humano'
 when t~'^(?:(?:hola|buenas|buen dia|buenas tardes|buenas noches)(?: y)? )?(?:el |un |otro )?(pedido|pedir)$'
 or t~'\m((quiero|quisiera|necesito|queria|me gustaria|puedo|podria) (hacer |realizar )?(un |otro )?(pedido|pedir|comprar|encargar)|te pido|les pido|te encargo|les encargo|hacer un pedido|realizar un pedido)\M'
 or(t!~'\m(cuanto (sale|salen|cuesta|cuestan)|que precio|precio de|tienen|hay stock|esta abierto|horario)\M' and(t~'\m([1-9][0-9]?|un|una|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|doce|media docena|una docena|docena) (de )?(empanadas?|pizzas?|carne|pollo|jamon|queso|verdura|humita|caprese|latas?|bebidas?|gaseosas?|salsas?|combos?|packs?)\M' or t~'\m(quiero|quisiera|queria|necesito|encargar) (un |una |unas |unos )?(empanadas?|pizzas?|combos?|packs?)\M')) then 'pedido'
 when t~'^(?:(?:ho+l+a+|holi+s?|buenas+|buen dia|buenos dias|buenas tardes|buenas noches)(?: (?:buenas+|buen dia|buenos dias|buenas tardes|buenas noches|como estas|como estan|como andas|como andan|como va|como te va|que tal|todo bien))?|como estas|como estan|como andas|como andan|como va|como te va|que tal)$' then 'enlace_web'
 when t~'^(gracias|muchas gracias|ok|dale|perfecto|listo|genial)$' then 'silencio' else 'humano' end from n
$$;

create or replace function gestlok_chat_private.wai_v2_business_recibir(
 p_sucursal uuid,p_linea uuid,p_equipo uuid,p_instancia uuid,p_generacion uuid,p_token text,
 p_evento text,p_contacto text,p_texto text,p_fecha timestamptz)
returns jsonb language plpgsql volatile set search_path='' as $$
declare k text;c gestlok_chat_private.wai_v2_contactos%rowtype;tipo text;consulta text;conf jsonb;eg uuid;el uuid;n int;ahora timestamptz:=clock_timestamp();
begin
 if p_evento is null or p_evento!~'^[a-f0-9]{64}$' or p_contacto is null or p_contacto!~'^[1-9][0-9]{7,14}$' or p_texto is null or octet_length(p_texto) not between 1 and 4096 or p_fecha is null or p_fecha<ahora-interval '120 seconds' or p_fecha>ahora+interval '10 seconds' then return null;end if;
 if not gestlok_chat_private.wai_v2_comercial_autorizar(p_sucursal,p_linea,p_equipo,p_instancia,p_generacion,p_token) then return null;end if;
 if gestlok_chat_private.wai_v2_excluido(p_sucursal,p_contacto) then return jsonb_build_object('estado','excluido');end if;
 k:=gestlok_chat_private.whatsapp_exclusion_key('+'||p_contacto);
 insert into gestlok_chat_private.wai_v2_comercial_eventos(sucursal_id,tipo,evento,generacion) values(p_sucursal,'entrada',p_evento,p_generacion) on conflict do nothing;
 get diagnostics n=row_count;if n<>1 then return jsonb_build_object('estado','duplicado');end if;
 insert into gestlok_chat_private.wai_v2_contactos(sucursal_id,clave,telefono,ultimo_contacto_at) values(p_sucursal,k,p_contacto,ahora)
 on conflict(sucursal_id,clave) do update set telefono=excluded.telefono,ultimo_contacto_at=excluded.ultimo_contacto_at,actualizado_at=ahora returning * into c;
 insert into gestlok_chat_private.wai_v2_entradas values(p_sucursal,k,p_evento,p_texto,p_fecha);
 tipo:=gestlok_chat_private.wai_v2_business_intent(p_texto);
 if c.manual then
  if tipo<>'silencio' then update gestlok_chat_private.wai_v2_contactos set pendiente=true where sucursal_id=p_sucursal and clave=k;end if;
  return jsonb_build_object('estado','humano');
 end if;
 if tipo='silencio' or(tipo='pedido' and c.pedido_at>ahora-interval '30 seconds') then return jsonb_build_object('estado','sin_respuesta');end if;
 consulta:=gestlok_chat_private.wai_v2_menu_consulta(p_texto,tipo);
 if consulta is not null and gestlok_chat_private.wai_v2_menu_habilitado(p_sucursal) then
  conf:=gestlok_chat_private.wai_v2_menu_responder(p_sucursal,consulta);tipo:='texto';
 else
  consulta:=null;if tipo in ('pedido','enlace_web') then conf:=gestlok_chat_private.wai_v2_config_real(p_sucursal,tipo);end if;
 end if;
 if conf is null then update gestlok_chat_private.wai_v2_contactos set manual=true,pendiente=true where sucursal_id=p_sucursal and clave=k;return jsonb_build_object('estado','humano');end if;
 select epoca into eg from gestlok_chat_private.wai_v2_comercial_global where id;
 select epoca into el from gestlok_chat_private.wai_v2_comercial_locales where sucursal_id=p_sucursal;
 insert into gestlok_chat_private.wai_v2_comercial_trabajos(sucursal_id,evento,tipo,destino,texto,epoca_global,epoca_local,vence_at,menu_consulta) values(p_sucursal,p_evento,tipo,p_contacto,conf->>'texto',eg,el,ahora+interval '5 minutes',consulta) on conflict do nothing;
 update gestlok_chat_private.wai_v2_contactos set bienvenida_at=ahora,pedido_at=case when tipo='pedido' then ahora else pedido_at end where sucursal_id=p_sucursal and clave=k;
 return jsonb_build_object('estado','admitido','tipo',tipo);
end$$;
