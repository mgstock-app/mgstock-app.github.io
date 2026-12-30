-- DRAFT QA ONLY. QR is never stored in Supabase; the authorized local device displays it.
-- Pairing does not enable business, global WAI, or any other local.
begin;
create table if not exists gestlok_chat_private.wai_v2_pairing_qa(
 sucursal_id uuid not null,equipo_id uuid not null,instancia uuid not null,
 orden uuid not null unique,desde timestamptz not null,hasta timestamptz not null,
 estado text not null check(estado in ('pendiente','confirmado','cancelado')),
 primary key(sucursal_id,equipo_id),
 foreign key(sucursal_id,equipo_id) references gestlok_chat_private.wai_v2_relevo_equipos(sucursal_id,equipo_id)
);
alter table gestlok_chat_private.wai_v2_pairing_qa enable row level security;
revoke all on gestlok_chat_private.wai_v2_pairing_qa from public,anon,authenticated;
create or replace function public.gestlok_chat_wai_v2_qa_gateway_parear(
 p_sucursal uuid,p_linea uuid,p_equipo uuid,p_instancia uuid,p_token text,p_accion text,p_orden uuid,p_numero text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare g gestlok_chat_private.wai_v2_gateway_qa%rowtype;e gestlok_chat_private.wai_v2_relevo_equipos%rowtype;
 r gestlok_chat_private.wai_v2_pairing_qa%rowtype;expected text;now_at timestamptz:=clock_timestamp();
begin
 if p_accion is null or p_accion not in ('solicitar','confirmar','cancelar') or p_instancia is null then return null;end if;
 if not gestlok_chat_private.wai_v2_gateway_qa_reserva(p_sucursal,p_equipo,null,p_token) then return null;end if;
 select * into g from gestlok_chat_private.wai_v2_gateway_qa where id;
 if not gestlok_chat_private.wai_v2_comercial_piloto_apagado() then return null;end if;
 -- Pairing is not allowed while a commercial gate operates. Shuts off a parallel bot.
 if exists(select 1 from gestlok_chat_private.wai_v2_comercial_global where id and activo) then return null;end if;
 perform 1 from gestlok_chat_private.wai_v2_relevo_lineas where sucursal_id=p_sucursal and habilitacion_id=p_linea for update;
 if not found then return null;end if;
 select * into e from gestlok_chat_private.wai_v2_relevo_equipos where sucursal_id=p_sucursal and equipo_id=p_equipo
 and autorizado and token_hash=encode(sha256(convert_to(p_token,'UTF8')),'hex') for update;
 if not found then return null;end if;
 select numero_clave into expected from gestlok_chat_private.wai_v2_comercial_locales where sucursal_id=p_sucursal and linea_id=p_linea;
 if not found or expected is null then return null;end if;
 select * into r from gestlok_chat_private.wai_v2_pairing_qa where sucursal_id=p_sucursal and equipo_id=p_equipo for update;
 if p_accion='solicitar' then
  if p_orden is not null or p_numero is not null or e.preparado or (r.orden is not null and r.estado<>'pendiente') then return null;end if;
  if r.orden is not null then
   if r.instancia<>p_instancia or r.hasta<=now_at then return null;end if;
  else
   insert into gestlok_chat_private.wai_v2_pairing_qa values(p_sucursal,p_equipo,p_instancia,gen_random_uuid(),now_at,least(g.hasta,now_at+interval '5 minutes'),'pendiente')
   returning * into r;
  end if;
  return jsonb_build_object('estado','autorizado','orden',r.orden,'vence_ms',floor(extract(epoch from r.hasta)*1000)::bigint,'numero',expected);
 end if;
 if r.orden is null or r.orden is distinct from p_orden or r.instancia<>p_instancia or r.hasta<=now_at or r.estado<>'pendiente' then return null;end if;
 if p_accion='cancelar' then
  if p_numero is not null then return null;end if;
  update gestlok_chat_private.wai_v2_pairing_qa set estado='cancelado' where sucursal_id=p_sucursal and equipo_id=p_equipo;
  return jsonb_build_object('estado','cancelado');
 end if;
 if p_numero is distinct from expected then return null;end if;
 update gestlok_chat_private.wai_v2_relevo_equipos set preparado=true where sucursal_id=p_sucursal and equipo_id=p_equipo;
 update gestlok_chat_private.wai_v2_pairing_qa set estado='confirmado' where sucursal_id=p_sucursal and equipo_id=p_equipo;
 return jsonb_build_object('estado','confirmado');
end$$;
revoke all on function public.gestlok_chat_wai_v2_qa_gateway_parear(uuid,uuid,uuid,uuid,text,text,uuid,text) from public,anon,authenticated;
grant execute on function public.gestlok_chat_wai_v2_qa_gateway_parear(uuid,uuid,uuid,uuid,text,text,uuid,text) to service_role;
commit;
