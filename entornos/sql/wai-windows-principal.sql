begin;
-- Independent key for new Windows lines. Existing ciphertext keeps its RSA-wrapped key.
create table if not exists gestlok_chat_private.wai_windows_llaves (
 habilitacion_id uuid primary key references gestlok_chat_private.whatsapp_premium_habilitaciones(id) on delete cascade,
 clave text not null check(clave ~ '^[a-f0-9]{64}$')
);
alter table gestlok_chat_private.wai_windows_llaves enable row level security;
revoke all on gestlok_chat_private.wai_windows_llaves from public,anon,authenticated;

-- Single-owner lease. Serialize with legacy central heartbeat via its singleton row.
create or replace function public.gestlok_chat_wai_respaldo_sync(p_token text,p_instancia uuid,p_accion text default 'sincronizar')
returns jsonb language plpgsql security definer set search_path='' as $$
declare d gestlok_chat_private.wai_respaldo_dispositivos;c gestlok_chat_private.wai_servidor_central;l record;k text;kh text;line_key text;central_tiene boolean;resultado jsonb:='[]'::jsonb;
begin
 if p_token is null or p_token !~ '^[a-f0-9]{64}$' or p_instancia is null or not gestlok_chat_private.wai_respaldo_habilitado() then return null;end if;
 perform pg_advisory_xact_lock(198531297,651);
 select * into c from gestlok_chat_private.wai_servidor_central where id for update;
 select * into d from gestlok_chat_private.wai_respaldo_dispositivos where token_hash=gestlok_chat_private.wai_respaldo_hash(p_token) and revocado_at is null for update;
 if not found or (d.tipo='android' and not gestlok_chat_private.wai_respaldo_android_habilitado()) then return null;end if;
 update gestlok_chat_private.wai_respaldo_dispositivos set senal_at=clock_timestamp() where id=d.id;
 if p_accion='liberar' then
  update gestlok_chat_private.wai_sesiones w set estado='sin_senal',senal_at=null,wa_verificada_at=null,qr=null,qr_vence=null
   where exists(select 1 from gestlok_chat_private.wai_respaldo_turnos t where t.dispositivo_id=d.id and t.instancia=p_instancia and t.habilitacion_id=w.habilitacion_id and w.central_instancia=p_instancia);
  delete from gestlok_chat_private.wai_respaldo_turnos where dispositivo_id=d.id and instancia=p_instancia;
  return jsonb_build_object('ok',true);
 elsif p_accion not in ('sincronizar','sincronizar_v2') or p_accion is null then return null;end if;
 if not d.aprobado then return jsonb_build_object('ok',false,'pendiente',true);end if;
 -- Central has recovered. Keep the lease reserved until the local runner explicitly
 -- closes its sockets and acknowledges release (or its lease expires).
 if (d.tipo='android' or p_accion='sincronizar') and c.vence_at>clock_timestamp() then
  return jsonb_build_object('ok',true,'sessions','[]'::jsonb,'cede_central',exists(select 1 from gestlok_chat_private.wai_respaldo_turnos where dispositivo_id=d.id and instancia=p_instancia and vence_at>clock_timestamp()));
 end if;
 -- Android remains in standby while the authorised Windows PC is online
 -- and prepared for EVERY enabled line of its own store. If the PC returns,
 -- the phone must close ALL its sockets before releasing its reserved leases.
 if d.tipo='android' and exists(
  select 1 from gestlok_chat_private.wai_respaldo_dispositivos pc
   where pc.sucursal_id=d.sucursal_id and pc.tipo='windows' and pc.aprobado and pc.revocado_at is null
    and pc.senal_at>clock_timestamp()-interval '45 seconds'
    and not exists(select 1 from gestlok_chat_private.wai_central_lineas() a
      where a.sucursal=d.sucursal_id and not exists(select 1 from gestlok_chat_private.wai_respaldo_llaves k
        where k.habilitacion_id=a.id and k.dispositivo_id=pc.id and k.generacion=c.clave_hash))
 ) then
  return jsonb_build_object('ok',true,'sessions','[]'::jsonb,'cede_central',exists(select 1 from gestlok_chat_private.wai_respaldo_turnos where dispositivo_id=d.id and instancia=p_instancia and vence_at>clock_timestamp()),'espera_pc',true);
 end if;
 for l in select a.id,a.numero,k.sobre,w.clave as local_key from gestlok_chat_private.wai_central_lineas() a
   left join gestlok_chat_private.wai_respaldo_llaves k on k.habilitacion_id=a.id and k.dispositivo_id=d.id and k.generacion=c.clave_hash
   left join gestlok_chat_private.wai_windows_llaves w on w.habilitacion_id=a.id
   where a.sucursal=d.sucursal_id order by a.id loop
  if exists(select 1 from gestlok_chat_private.wai_respaldo_turnos t where t.habilitacion_id=l.id and t.vence_at>clock_timestamp() and (t.dispositivo_id<>d.id or t.instancia<>p_instancia)) then continue;end if;
  central_tiene:=c.vence_at>clock_timestamp() and exists(select 1 from gestlok_chat_private.wai_sesiones w where w.habilitacion_id=l.id and w.central_instancia=c.instancia);
  line_key:=l.local_key;
  if (d.tipo='android' or p_accion='sincronizar') and (line_key is not null or l.sobre is null) then continue;end if;
  if d.tipo='windows' and line_key is null and l.sobre is null then
   if central_tiene or exists(select 1 from gestlok_chat_private.wai_auth_estado a where a.habilitacion_id=l.id)
    or exists(select 1 from gestlok_chat_private.wai_sesiones w where w.habilitacion_id=l.id and w.central_instancia is null and w.senal_at>clock_timestamp()-interval '45 seconds') then continue;end if;
   insert into gestlok_chat_private.wai_windows_llaves values(l.id,encode(extensions.gen_random_bytes(32),'hex')) returning clave into line_key;
  end if;
  k=encode(extensions.hmac(convert_to('wai-local-v1:'||p_instancia::text||':'||l.id::text,'UTF8'),decode(p_token,'hex'),'sha256'),'hex');kh=gestlok_chat_private.wai_respaldo_hash(k);
  insert into gestlok_chat_private.wai_respaldo_turnos values(l.id,d.id,p_instancia,clock_timestamp()+interval '45 seconds')
  on conflict(habilitacion_id) do update set dispositivo_id=excluded.dispositivo_id,instancia=excluded.instancia,vence_at=excluded.vence_at;
  -- A reservation is not an active session. The old holder must close first.
  if central_tiene then continue;end if;
  insert into gestlok_chat_private.wai_sesiones(habilitacion_id,clave_hash,central_instancia) values(l.id,kh,p_instancia)
   on conflict(habilitacion_id) do update set clave_hash=excluded.clave_hash,central_instancia=excluded.central_instancia,
    revision=gen_random_uuid(),orden=case when wai_sesiones.orden='qr_forzado' then 'qr_forzado' else 'reconectar' end,solicitada_at=clock_timestamp(),estado='sin_senal',senal_at=null,wa_verificada_at=null,qr=null,qr_vence=null,opciones_at=null,imagenes_at=null,salsas_at=null,multi_at=null,multi_revision=null
   where wai_sesiones.clave_hash is distinct from excluded.clave_hash or wai_sesiones.central_instancia is distinct from excluded.central_instancia;
  resultado=resultado||jsonb_build_array(jsonb_build_object('id',l.id,'number',l.numero,'key',k,'envelope',l.sobre,'encryption_key',line_key));
 end loop;
 return jsonb_build_object('ok',true,'sessions',resultado,'lease_seconds',45);
end$$;
revoke all on function public.gestlok_chat_wai_respaldo_sync(text,uuid,text) from public,anon,authenticated;
grant execute on function public.gestlok_chat_wai_respaldo_sync(text,uuid,text) to anon,authenticated;
-- Validate a line's holder against BOTH scopes. Revocation/pausing rejects immediately.
create or replace function gestlok_chat_private.wai_turno_vigente(p_id uuid,p_instancia uuid)
returns boolean language sql stable set search_path='' as $$
 select exists(select 1 from gestlok_chat_private.wai_central_lineas() a where a.id=p_id)
 and (exists(select 1 from gestlok_chat_private.wai_servidor_central c where c.id and c.instancia=p_instancia and c.vence_at>clock_timestamp())
  or (gestlok_chat_private.wai_respaldo_habilitado() and exists(
   select 1 from gestlok_chat_private.wai_respaldo_turnos t
   join gestlok_chat_private.wai_respaldo_dispositivos d on d.id=t.dispositivo_id and d.aprobado and d.revocado_at is null and (d.tipo='windows' or gestlok_chat_private.wai_respaldo_android_habilitado())
   join gestlok_chat_private.wai_central_lineas() a on a.id=t.habilitacion_id and a.sucursal=d.sucursal_id
   where t.habilitacion_id=p_id and t.instancia=p_instancia and t.vence_at>clock_timestamp()
    and ((d.tipo='windows' and exists(select 1 from gestlok_chat_private.wai_windows_llaves w where w.habilitacion_id=p_id))
     or exists(select 1 from gestlok_chat_private.wai_respaldo_llaves k
       join gestlok_chat_private.wai_servidor_central c on c.id and c.clave_hash=k.generacion
       where k.dispositivo_id=d.id and k.habilitacion_id=p_id)))))
$$;
revoke all on function gestlok_chat_private.wai_turno_vigente(uuid,uuid) from public,anon,authenticated;

do $$
declare d text;f regprocedure;old text;new text;legacy_loop text;
begin
 f:='public.gestlok_chat_wai_central_sync(text,uuid,text)'::regprocedure;d:=pg_get_functiondef(f);
 if position('sincronizar_v2' in d)=0 then
  old:='select * into c from gestlok_chat_private.wai_servidor_central';
  if position(old in d)=0 then raise exception 'WAI central lock changed';end if;
  d:=replace(d,old,'perform pg_advisory_xact_lock(198531297,651);'||chr(10)||' '||old);
  old:='elsif p_accion is distinct from ''sincronizar'' then return null;end if;';
  new:=$v2$elsif p_accion ~ '^ceder:[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$' then
  if c.instancia is distinct from p_instancia or not coalesce(c.vence_at>clock_timestamp(),false) then return null;end if;
  update gestlok_chat_private.wai_sesiones w set central_instancia=null,estado='sin_senal',senal_at=null,wa_verificada_at=null,qr=null,qr_vence=null
   where w.central_instancia=p_instancia and w.habilitacion_id=substring(p_accion from 7)::uuid
    and exists(select 1 from gestlok_chat_private.wai_respaldo_turnos t join gestlok_chat_private.wai_respaldo_dispositivos a on a.id=t.dispositivo_id
      where t.habilitacion_id=w.habilitacion_id and t.vence_at>clock_timestamp() and a.tipo='windows' and a.aprobado and a.revocado_at is null);
  return jsonb_build_object('ok',true);
 elsif p_accion not in ('sincronizar','sincronizar_v2') or p_accion is null then return null;end if;$v2$;
  if position(old in d)=0 then raise exception 'WAI central actions changed';end if;
  d:=replace(d,old,new);
  legacy_loop:='for l in select a.* from gestlok_chat_private.wai_central_lineas() a where not exists(select 1 from gestlok_chat_private.wai_respaldo_turnos t where t.habilitacion_id=a.id and t.vence_at>clock_timestamp()) order by a.id loop';
  old:=case when position(legacy_loop in d)>0 then legacy_loop else 'for l in select * from gestlok_chat_private.wai_central_lineas() order by id loop' end;
  new:=$v2$for l in select a.*, w.clave as local_key from gestlok_chat_private.wai_central_lineas() a
   left join gestlok_chat_private.wai_windows_llaves w on w.habilitacion_id=a.id
   where (w.habilitacion_id is null or p_accion='sincronizar_v2')
    and not exists(select 1 from gestlok_chat_private.wai_respaldo_turnos t where t.habilitacion_id=a.id and t.vence_at>clock_timestamp())
   order by a.id loop$v2$;
  if position(old in d)=0 then raise exception 'WAI central inventory changed';end if;
  d:=replace(d,old,new);
  old:='''number'',l.numero,''key'',k';
  if position(old in d)=0 then raise exception 'WAI central projections changed';end if;
  d:=replace(d,old,old||',''encryption_key'',l.local_key');
  old:='''lease_seconds'',45);';
  new:=$v2$'lease_seconds',45,'ceder',case when p_accion='sincronizar_v2' then coalesce((
   select jsonb_agg(w.habilitacion_id) from gestlok_chat_private.wai_sesiones w
   join gestlok_chat_private.wai_respaldo_turnos t on t.habilitacion_id=w.habilitacion_id
   join gestlok_chat_private.wai_respaldo_dispositivos a on a.id=t.dispositivo_id
   where w.central_instancia=p_instancia and t.vence_at>clock_timestamp() and a.tipo='windows' and a.aprobado and a.revocado_at is null
  ),'[]'::jsonb) else '[]'::jsonb end);$v2$;
  if position(old in d)=0 then raise exception 'WAI central lease projection changed';end if;
  execute replace(d,old,new);
 end if;
 f:='public.gestlok_chat_wai_respaldo_panel(uuid,text,uuid)'::regprocedure;
 d:=pg_get_functiondef(f);
 if position('wai_windows_llaves' in d)=0 then
  old:=$pattern$'preparado',exists(select 1$pattern$;
  new:=$pattern$'preparado',exists(select 1 from gestlok_chat_private.wai_central_lineas() a
   where a.sucursal=x.sucursal_id and x.tipo='windows' and (
    exists(select 1 from gestlok_chat_private.wai_windows_llaves k where k.habilitacion_id=a.id)
    or not exists(select 1 from gestlok_chat_private.wai_auth_estado z where z.habilitacion_id=a.id)))
   or exists(select 1$pattern$;
  if position(old in d)=0 then raise exception 'WAI device panel changed';end if;
  execute replace(d,old,new);
 end if;
 f:='public.gestlok_chat_wai_respaldo_provisionar(text,uuid,uuid,uuid,text)'::regprocedure;
 d:=pg_get_functiondef(f);
 if position('wai_windows_llaves' in d)=0 then
  old:='and not exists(select 1 from gestlok_chat_private.wai_respaldo_llaves k where k.dispositivo_id=d.id';
  if position(old in d)=0 then raise exception 'WAI provisioning inventory changed';end if;
  d:=replace(d,old,'and not exists(select 1 from gestlok_chat_private.wai_windows_llaves w where w.habilitacion_id=a.id) '||old);
  old:='if coalesce(length(p_sobre),0) not between';
  if position(old in d)=0 then raise exception 'WAI provisioning action changed';end if;
  execute replace(d,old,'if exists(select 1 from gestlok_chat_private.wai_windows_llaves w where w.habilitacion_id=p_id) or coalesce(length(p_sobre),0) not between');
 end if;
 f:='public.gestlok_chat_wai_auth(text,uuid,uuid,text,text,text[],jsonb)'::regprocedure;
 d:=pg_get_functiondef(f);
 if position('pg_advisory_xact_lock_shared(198531297,651)' in d)=0 then
  old:='perform 1 from gestlok_chat_private.wai_servidor_central where id for share;';
  if position(old in d)=0 then raise exception 'WAI auth lock changed';end if;
  execute replace(d,old,'perform pg_advisory_xact_lock_shared(198531297,651);'||chr(10)||' '||old);
 end if;
end$$;
commit;
