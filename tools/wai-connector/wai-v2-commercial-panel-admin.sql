-- DRAFT: bounded portal directory and manual actions. No old queue, no real messages.
begin;
create or replace function public.gestlok_chat_wai_v2_locales(p_slug text default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare filas jsonb;begin
 if auth.uid() is null or(p_slug is not null and(p_slug!~'^[a-z0-9]+(-[a-z0-9]+)*$' or length(p_slug)>60))then return null;end if;
 select coalesce(jsonb_agg(to_jsonb(q) order by q.slug),'[]'::jsonb) into filas from(
 select s.id,s.slug,s.nombre,gestlok_chat_private.wai_portal_nivel(s.id) nivel,l.central_id central,l.equipo_id equipo,l.instancia,e.preparado,
 coalesce(b.activo and b.hasta>now(),false) activo,coalesce(e.autorizado,false) autorizado,pc.equipo_id pc_equipo,pc.instancia pc_instancia,pe.preparado pc_preparado
 from gestlok_chat_private.sucursales s join gestlok_chat_private.whatsapp_premium_habilitaciones h on h.tenant_id=s.tenant_id and h.local_id=s.local_id and h.habilitada
 left join gestlok_chat_private.wai_v2_comercial_central_locales l on l.sucursal_id=s.id left join gestlok_chat_private.wai_v2_comercial_locales b on b.sucursal_id=s.id left join gestlok_chat_private.wai_v2_relevo_equipos e on e.sucursal_id=s.id and e.equipo_id=l.equipo_id
 left join gestlok_chat_private.wai_v2_comercial_pc pc on pc.sucursal_id=s.id left join gestlok_chat_private.wai_v2_relevo_equipos pe on pe.sucursal_id=s.id and pe.equipo_id=pc.equipo_id
 where s.activa and (select count(*) from gestlok_chat_private.whatsapp_premium_habilitaciones hx where hx.tenant_id=s.tenant_id and hx.local_id=s.local_id and hx.habilitada)=1 and(p_slug is null or s.slug=p_slug) and gestlok_chat_private.wai_portal_nivel(s.id) in ('gestionar','configurar') order by s.slug limit 30)q;
 return jsonb_build_object('locales',filas,'administradora',gestlok_chat_private.wai_v2_admin_ok());
end$$;
-- New private ledger only; preserve all existing conversation tables.
alter table gestlok_chat_private.wai_v2_contactos add column if not exists inicio_manual_at timestamptz;
alter table gestlok_chat_private.wai_v2_contactos add column if not exists inicio_actor uuid;
alter table gestlok_chat_private.wai_v2_comercial_trabajos add column if not exists actor uuid;
alter table gestlok_chat_private.wai_v2_comercial_trabajos drop constraint if exists wai_v2_comercial_trabajos_tipo_check;
alter table gestlok_chat_private.wai_v2_comercial_trabajos add constraint wai_v2_comercial_trabajos_tipo_check check(tipo in('enlace_web','pedido','aviso_retira','publicidad','texto','nuevo_chat'));
create index if not exists wai_v2_inicio_manual_local on gestlok_chat_private.wai_v2_contactos(sucursal_id,inicio_manual_at) where inicio_manual_at is not null;
create or replace function public.gestlok_chat_wai_v2_enviar_texto(p_sucursal uuid,p_clave text,p_numero text,p_texto text,p_evento text,p_confirma boolean,p_consentimiento boolean default false)
returns jsonb language plpgsql security definer set search_path='' as $$
declare k text;n text;c gestlok_chat_private.wai_v2_contactos%rowtype;eg uuid;el uuid;tipo text;ahora timestamptz:=clock_timestamp();u uuid:=auth.uid();viejo record;
begin
 if u is null or coalesce(gestlok_chat_private.wai_portal_nivel(p_sucursal),'') not in ('gestionar','configurar') or p_evento is null or p_evento!~'^[a-f0-9]{64}$' or length(btrim(coalesce(p_texto,''))) not between 1 and 1000 or p_confirma is distinct from true or (p_clave is null)=(p_numero is null) then return null;end if;
 eg:=gestlok_chat_private.wai_v2_comercial_epoca();if eg is null then return null;end if;
 -- Branch write lock serializes new-chat cap; no scanning other stores.
 select epoca into el from gestlok_chat_private.wai_v2_comercial_locales where sucursal_id=p_sucursal and activo and hasta>ahora for update;if not found then return null;end if;
 if p_numero is not null then
  if p_consentimiento is distinct from true or p_numero!~'^\+?[1-9][0-9]{7,14}$' then return null;end if;
  n:=regexp_replace(p_numero,'[^0-9]','','g');k:=gestlok_chat_private.whatsapp_exclusion_key('+'||n);tipo:='nuevo_chat';
 else k:=p_clave;tipo:='texto';select telefono into n from gestlok_chat_private.wai_v2_contactos where sucursal_id=p_sucursal and clave=k;if not found then return null;end if;end if;
 if k is null or gestlok_chat_private.wai_v2_excluido(p_sucursal,n) then return null;end if;
 select j.destino,j.tipo,j.texto,j.actor into viejo from gestlok_chat_private.wai_v2_comercial_trabajos j where j.sucursal_id=p_sucursal and j.evento=p_evento;
 if found then return case when viejo.destino=n and viejo.tipo=tipo and viejo.texto=btrim(p_texto) and viejo.actor=u then jsonb_build_object('ok',true,'duplicado',true,'clave',k) end;end if;
 select * into c from gestlok_chat_private.wai_v2_contactos where sucursal_id=p_sucursal and clave=k for update;
 if tipo='nuevo_chat' then
  if found or(select count(*) from gestlok_chat_private.wai_v2_contactos where sucursal_id=p_sucursal and inicio_manual_at>ahora-interval '1 hour')>=5 or(select count(*) from gestlok_chat_private.wai_v2_contactos where sucursal_id=p_sucursal and inicio_manual_at>ahora-interval '1 day')>=20 then return null;end if;
  insert into gestlok_chat_private.wai_v2_contactos(sucursal_id,clave,telefono,manual,pendiente,inicio_manual_at,inicio_actor) values(p_sucursal,k,n,true,false,ahora,u);
 elsif not found then return null;end if;
 insert into gestlok_chat_private.wai_v2_comercial_trabajos(sucursal_id,evento,tipo,destino,texto,epoca_global,epoca_local,vence_at,actor) values(p_sucursal,p_evento,tipo,n,btrim(p_texto),eg,el,ahora+interval '5 minutes',u);
 update gestlok_chat_private.wai_v2_contactos set manual=true,pendiente=false,actualizado_at=ahora where sucursal_id=p_sucursal and clave=k;
 return jsonb_build_object('ok',true,'clave',k);
end$$;
revoke all on function public.gestlok_chat_wai_v2_locales(text),public.gestlok_chat_wai_v2_enviar_texto(uuid,text,text,text,text,boolean,boolean) from public,anon;
grant execute on function public.gestlok_chat_wai_v2_locales(text),public.gestlok_chat_wai_v2_enviar_texto(uuid,text,text,text,text,boolean,boolean) to authenticated;
commit;
