-- BORRADOR. Organización local del panel v2; no instala ni habilita un motor.
begin;
alter table gestlok_chat_private.wai_v2_contactos
 add column if not exists alias text check(alias is null or (length(alias) between 1 and 80 and octet_length(alias)<=320 and alias !~ '[[:cntrl:]]')),
 add column if not exists leido_at timestamptz,
 add column if not exists archivado_at timestamptz;
-- One index covers both pages; alias/read/attention edits do not change order.
create index if not exists wai_v2_contactos_organizados
 on gestlok_chat_private.wai_v2_contactos(sucursal_id,(archivado_at is not null),actualizado_at desc,clave desc);
-- Only new admitted incoming contact timestamp reopens an archived chat.
create or replace function gestlok_chat_private.wai_v2_reabrir_entrada()
returns trigger language plpgsql set search_path='' as $$
begin
 if old.archivado_at is not null and new.ultimo_contacto_at is distinct from old.ultimo_contacto_at
 and new.ultimo_contacto_at is not null and (old.ultimo_contacto_at is null or new.ultimo_contacto_at>old.ultimo_contacto_at) then
  new.archivado_at:=null;
 end if;
 return new;
end$$;
revoke all on function gestlok_chat_private.wai_v2_reabrir_entrada() from public,anon,authenticated;
drop trigger if exists wai_v2_contacto_reabre on gestlok_chat_private.wai_v2_contactos;
create trigger wai_v2_contacto_reabre before update of ultimo_contacto_at on gestlok_chat_private.wai_v2_contactos
 for each row execute function gestlok_chat_private.wai_v2_reabrir_entrada();
-- Separate RPC. Local authorization (also while WhatsApp OFF); exact persisted
-- canonical key, never a legacy pilot UUID. No sends / no changes to manual.
create or replace function public.gestlok_chat_wai_v2_contacto_organizar(p_sucursal uuid,p_clave text,p_accion text,p_alias text default null)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare c gestlok_chat_private.wai_v2_contactos%rowtype;t text;
begin
 if auth.uid() is null or coalesce(gestlok_chat_private.wai_portal_nivel(p_sucursal),'') not in ('gestionar','configurar')
 or p_clave is null or p_clave !~ '^(AR:[0-9]{10}|[+][1-9][0-9]{7,14})$'
 or coalesce(p_accion,'') not in ('alias','leer','atender','archivar','restaurar') then return null;end if;
 if p_accion='alias' then
  if p_alias is not null and (length(p_alias)>80 or octet_length(p_alias)>320 or p_alias~'[[:cntrl:]]') then return null;end if;
  t:=nullif(btrim(p_alias),'');
 elsif p_alias is not null then return null;end if;
 select * into c from gestlok_chat_private.wai_v2_contactos
  where sucursal_id=p_sucursal and clave=p_clave for update;
 if not found or gestlok_chat_private.whatsapp_exclusion_key('+'||c.telefono) is distinct from c.clave then return null;end if;
 if p_accion='alias' and c.alias is distinct from t then
  update gestlok_chat_private.wai_v2_contactos set alias=t where sucursal_id=p_sucursal and clave=p_clave returning * into c;
 elsif p_accion='leer' and c.ultimo_contacto_at is not null and (c.leido_at is null or c.leido_at<c.ultimo_contacto_at) then
  update gestlok_chat_private.wai_v2_contactos set leido_at=c.ultimo_contacto_at where sucursal_id=p_sucursal and clave=p_clave returning * into c;
 elsif p_accion='atender' and c.pendiente then
  update gestlok_chat_private.wai_v2_contactos set pendiente=false where sucursal_id=p_sucursal and clave=p_clave returning * into c;
 elsif p_accion='archivar' and c.archivado_at is null then
  update gestlok_chat_private.wai_v2_contactos set archivado_at=clock_timestamp() where sucursal_id=p_sucursal and clave=p_clave returning * into c;
 elsif p_accion='restaurar' and c.archivado_at is not null then
  update gestlok_chat_private.wai_v2_contactos set archivado_at=null where sucursal_id=p_sucursal and clave=p_clave returning * into c;
 end if;
 return jsonb_build_object('ok',true,'clave',c.clave,'alias',c.alias,'archivado',c.archivado_at is not null,
  'no_leido',c.ultimo_contacto_at is not null and (c.leido_at is null or c.ultimo_contacto_at>c.leido_at),
  'pendiente',c.pendiente,'manual',c.manual);
end$$;
revoke all on function public.gestlok_chat_wai_v2_contacto_organizar(uuid,text,text,text) from public,anon,authenticated;
grant execute on function public.gestlok_chat_wai_v2_contacto_organizar(uuid,text,text,text) to authenticated;

-- Replacement candidate for panel list: scoped full data when off as well;
-- no signal if gate expired. Nothing reads archived page unless requested.
create or replace function public.gestlok_chat_wai_v2_bandeja_organizada(p_sucursal uuid,p_antes timestamptz default null,p_clave text default null,p_marca text default null,p_archivadas boolean default false)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare filas jsonb;marca text;senal boolean:=false;pausado boolean;eg uuid;el uuid;
begin
 if auth.uid() is null or coalesce(gestlok_chat_private.wai_portal_nivel(p_sucursal),'') not in ('ver','gestionar','configurar')
 or p_archivadas is null or (p_antes is null)<>(p_clave is null)
 or (p_clave is not null and p_clave !~ '^(AR:[0-9]{10}|[+][1-9][0-9]{7,14})$')
 or (p_marca is not null and p_marca!~'^[a-f0-9]{64}$') then return null;end if;
 eg:=gestlok_chat_private.wai_v2_comercial_epoca_lectura();
 if eg is not null then
  select epoca into el from gestlok_chat_private.wai_v2_comercial_locales l where l.sucursal_id=p_sucursal and l.activo and l.desde<=now() and l.hasta>now();
 end if;
 pausado:=eg is null or el is null;
 if not pausado then
  select exists(select 1 from gestlok_chat_private.wai_v2_comercial_senales z where z.sucursal_id=p_sucursal and z.epoca_global=eg and z.epoca_local=el and z.verificada_hasta>now()) into senal;
 end if;
 select coalesce(jsonb_agg(to_jsonb(q) order by q.actualizado_at desc,q.clave desc),'[]'::jsonb) into filas from(
  select c.clave,c.telefono,c.alias,c.manual,c.pendiente,c.actualizado_at,
   c.archivado_at is not null as archivado,
   c.ultimo_contacto_at is not null and (c.leido_at is null or c.ultimo_contacto_at>c.leido_at) as no_leido
  from gestlok_chat_private.wai_v2_contactos c
  where c.sucursal_id=p_sucursal and (c.archivado_at is not null)=p_archivadas
   and (p_antes is null or (c.actualizado_at,c.clave)<(p_antes,p_clave))
  order by c.actualizado_at desc,c.clave desc limit 25) q;
 marca:=encode(sha256(convert_to(jsonb_build_object('chats',filas,'senal',senal,'pausado',pausado,'archivo',p_archivadas)::text,'UTF8')),'hex');
 if marca=p_marca then return jsonb_build_object('pausado',pausado,'sin_cambios',true,'marca',marca,'senal',senal,'archivo',p_archivadas);end if;
 return jsonb_build_object('pausado',pausado,'chats',filas,'marca',marca,'senal',senal,'archivo',p_archivadas);
end$$;
revoke all on function public.gestlok_chat_wai_v2_bandeja_organizada(uuid,timestamptz,text,text,boolean) from public,anon,authenticated;
grant execute on function public.gestlok_chat_wai_v2_bandeja_organizada(uuid,timestamptz,text,text,boolean) to authenticated;
-- Replacement for hilo, same chronological bounded text page, independent of
-- motor activation. Use both canonical Argentinian transport numbers via
-- two indexed lookups: changing 54/549 does not hide previous sent messages.
create or replace function public.gestlok_chat_wai_v2_hilo_organizado(p_sucursal uuid,p_clave text,p_antes timestamptz default null,p_antes_id text default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare c gestlok_chat_private.wai_v2_contactos%rowtype;filas jsonb;promo uuid;eg uuid;el uuid;pausado boolean;senal boolean:=false;
begin
 if auth.uid() is null or coalesce(gestlok_chat_private.wai_portal_nivel(p_sucursal),'') not in ('ver','gestionar','configurar')
 or p_clave is null or p_clave!~'^(AR:[0-9]{10}|[+][1-9][0-9]{7,14})$' or (p_antes_id is not null and (p_antes is null or p_antes_id!~'^([a-f0-9]{64}|[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})$')) then return null;end if;
 select * into c from gestlok_chat_private.wai_v2_contactos where sucursal_id=p_sucursal and clave=p_clave;
 if not found or gestlok_chat_private.whatsapp_exclusion_key('+'||c.telefono) is distinct from c.clave then return null;end if;
 eg:=gestlok_chat_private.wai_v2_comercial_epoca_lectura();
 if eg is not null then
  select epoca into el from gestlok_chat_private.wai_v2_comercial_locales l where l.sucursal_id=p_sucursal and l.activo and l.desde<=now() and l.hasta>now();
 end if;
 pausado:=eg is null or el is null;
 if not pausado then
  select exists(select 1 from gestlok_chat_private.wai_v2_comercial_senales z where z.sucursal_id=p_sucursal and z.epoca_global=eg and z.epoca_local=el and z.verificada_hasta>now()) into senal;
 end if;
 select coalesce(jsonb_agg(to_jsonb(x) order by x.creado_at,x.id),'[]'::jsonb) into filas from(
  select * from (
   (select e.evento id,'entrada' direccion,e.texto,e.creado_at,'recibido' estado
    from gestlok_chat_private.wai_v2_entradas e where e.sucursal_id=p_sucursal and e.clave=p_clave and(p_antes is null or e.creado_at<p_antes or (p_antes_id is not null and e.creado_at=p_antes and e.evento<p_antes_id))
    order by e.creado_at desc,e.evento desc limit 50)
   union all
   (select z.* from (
      values(case when p_clave like 'AR:%' then '54'||right(p_clave,10) else substring(p_clave,2) end),
       (case when p_clave like 'AR:%' then '549'||right(p_clave,10) else null end)
    ) v(numero) cross join lateral(
     select j.trabajo_id::text id,'salida' direccion,j.texto,j.creado_at,j.estado
     from gestlok_chat_private.wai_v2_comercial_trabajos j
     where v.numero is not null and j.sucursal_id=p_sucursal and j.destino=v.numero and(p_antes is null or j.creado_at<p_antes or (p_antes_id is not null and j.creado_at=p_antes and j.trabajo_id::text<p_antes_id))
     order by j.creado_at desc,j.trabajo_id desc limit 50) z)
  ) q order by q.creado_at desc,q.id desc limit 50)x;
 select a.version into promo from gestlok_chat_private.wai_publicidad_config a where a.sucursal_id=p_sucursal and a.modo in ('publicidad','ambos') and(btrim(a.texto)<>'' or a.imagen_url<>'');
 return jsonb_build_object('mensajes',filas,'clave',c.clave,'alias',c.alias,'manual',c.manual,'pendiente',c.pendiente,
  'archivado',c.archivado_at is not null,'no_leido',c.ultimo_contacto_at is not null and (c.leido_at is null or c.ultimo_contacto_at>c.leido_at),
  'pausado',pausado,'senal',senal,'publicidad_consentida',c.publicidad_consentimiento_at is not null,'publicidad_version',promo);
end$$;
revoke all on function public.gestlok_chat_wai_v2_hilo_organizado(uuid,text,timestamptz,text) from public,anon,authenticated;
grant execute on function public.gestlok_chat_wai_v2_hilo_organizado(uuid,text,timestamptz,text) to authenticated;
commit;
