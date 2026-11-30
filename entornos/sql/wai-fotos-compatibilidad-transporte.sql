-- Compatibility for installed motors predating the production media allowlist.
-- Public, identical Mi Gusto catalog assets ONLY; no customer data, no storage URLs,
-- no change to the canonical image recorded in the conversation. New motors use
-- the production host directly. Remove this bridge once legacy motors are gone.
begin;
alter table gestlok_chat_private.wai_sesiones add column if not exists motor_fotos text;
alter table gestlok_chat_private.wai_sesiones add column if not exists motor_fotos_at timestamptz;
create or replace function gestlok_chat_private.wai_foto_url_transporte(u text, protocolo text)
returns text language sql immutable set search_path='' as $$
 select case when protocolo is distinct from 'siguiente_v2' and u in (
  'https://gestlok.com.ar/chat/carta-wai/almuerzos.jpg',
  'https://gestlok.com.ar/chat/carta-wai/empanadas-promos.jpg',
  'https://gestlok.com.ar/chat/carta-wai/empanadas-sabores.jpg',
  'https://gestlok.com.ar/chat/carta-wai/pizzas-family.jpg',
  'https://gestlok.com.ar/chat/carta-wai/pizzas-indi-promos.jpg'
 ) then 'https://gestlok-prueba.vercel.app'||substring(u from length('https://gestlok.com.ar')+1) else u end
$$;
revoke all on function gestlok_chat_private.wai_foto_url_transporte(text,text) from public,anon,authenticated;
do $patch$
declare f regprocedure:='public.gestlok_chat_wai_piloto_motor(uuid,text,uuid,text,uuid,text,text,text,uuid,text)'::regprocedure;
 d text; antiguo text:=$x$'imagen_url',m.imagen_url$x$;
 nuevo text:=$x$'imagen_url',gestlok_chat_private.wai_foto_url_transporte(m.imagen_url,p_texto)$x$;
 toma text:=$x$elsif p_accion='tomar' then$x$;
 toma_nueva text:=$x$elsif p_accion='tomar' then
  -- Observe the actual authenticated motor, not just whether Windows is online.
  if p_estado in ('opciones_imagen_v1','opciones_imagen_v2') then
   update gestlok_chat_private.wai_sesiones set motor_fotos=case when p_texto='siguiente_v2' then 'actual' else 'anterior' end,motor_fotos_at=clock_timestamp()
   where habilitacion_id=p_id and (motor_fotos is distinct from case when p_texto='siguiente_v2' then 'actual' else 'anterior' end or motor_fotos_at is null or motor_fotos_at<clock_timestamp()-interval '30 seconds');
  end if;$x$;
 salida text:=$x$if not found then return jsonb_build_object('ok',false);end if;
  if (p_estado='aceptado' or p_estado='incierto' and m.imagen_url is not null)$x$;
 salida_nueva text:=$x$if not found then return jsonb_build_object('ok',false);end if;
  if p_estado='incierto' and m.imagen_url is not null and p_texto in ('foto_descarga_fallida','foto_transporte_incierto','foto_sesion_no_vigente') then
   update gestlok_chat_private.wai_pilotos set alerta_sync=p_texto,alerta_sync_at=clock_timestamp() where id=p.id;
  end if;
  if (p_estado='aceptado' or p_estado='incierto' and m.imagen_url is not null)$x$;
begin
 select pg_get_functiondef(f) into d;
 if strpos(d,nuevo)>0 and strpos(d,toma_nueva)>0 and strpos(d,salida_nueva)>0 then return;end if;
 if md5(d)<>'518832ed876c16e85dd0a0f5850c15ff' or strpos(d,antiguo)=0 or strpos(d,toma)=0 or strpos(d,salida)=0 then
  raise exception 'Versión del motor WAI distinta; revisar compatibilidad de fotos';end if;
 execute replace(replace(replace(d,antiguo,nuevo),toma,toma_nueva),salida,salida_nueva);
end $patch$;
commit;
