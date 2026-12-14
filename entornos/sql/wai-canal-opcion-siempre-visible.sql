-- El estado de invitación evita repetir envíos desde el panel, no limita al cliente.
-- Una selección explícita de un menú nuevo puede volver a solicitar el enlace.
create or replace function gestlok_chat_private.wai_canal_opciones(p gestlok_chat_private.wai_pilotos, opts jsonb)
returns jsonb language plpgsql stable set search_path='' as $f$
begin
 if jsonb_typeof(opts) is distinct from 'array' or jsonb_array_length(opts) not between 2 and 5
 or exists(select 1 from jsonb_array_elements(opts) x where x->>'id'='canal_whatsapp' or x->>'label'='Unirme al canal de WhatsApp')
 or not exists(select 1 from gestlok_chat_private.wai_canal_config c where c.sucursal_id=p.sucursal_id and c.url<>'') then return opts;end if;
 return opts||'[{"id":"canal_whatsapp","label":"Unirme al canal de WhatsApp","humano":false}]'::jsonb;
end$f$;

create or replace function gestlok_chat_private.wai_canal_encolar(p gestlok_chat_private.wai_pilotos,e text)
returns boolean language plpgsql set search_path='' as $f$
declare mensaje text;
begin
 perform gestlok_chat_private.wai_canal_bloquear(p);
 -- Idempotencia por voto, incluso tras la entrega y ante reintentos del conector.
 if exists(select 1 from gestlok_chat_private.wai_mensajes m where m.piloto_id=p.id and m.direccion='salida' and m.evento=e and m.canal_invitacion) then return true;end if;
 -- No duplicar una invitación todavía en tránsito al mismo contacto. Una
 -- invitación anterior ya aceptada (o incierta/vencida) no bloquea un nuevo voto.
 if exists(select 1 from gestlok_chat_private.wai_pilotos q join gestlok_chat_private.wai_mensajes m on m.piloto_id=q.id
 where q.sucursal_id=p.sucursal_id and gestlok_chat_private.whatsapp_exclusion_key(q.tester)=gestlok_chat_private.whatsapp_exclusion_key(p.tester)
 and not q.cancelado and q.vence_at>now() and m.direccion='salida' and m.canal_invitacion and m.cancelada_at is null
 and (m.estado='pendiente' or (m.estado='reservado' and m.reservado_at>=now()-interval '45 seconds'))) then return true;end if;
 select replace(c.plantilla,'{{enlace}}',c.url) into mensaje from gestlok_chat_private.wai_canal_config c where c.sucursal_id=p.sucursal_id and c.url<>'' for share;
 if not found then return true;end if;
 if not gestlok_chat_private.wai_pedido_encolar(p.id,e,mensaje) then return false;end if;
 update gestlok_chat_private.wai_mensajes set canal_invitacion=true where piloto_id=p.id and direccion='salida' and evento=e;
 return true;
end$f$;

revoke all on function gestlok_chat_private.wai_canal_opciones(gestlok_chat_private.wai_pilotos,jsonb),gestlok_chat_private.wai_canal_encolar(gestlok_chat_private.wai_pilotos,text) from public,anon,authenticated;
