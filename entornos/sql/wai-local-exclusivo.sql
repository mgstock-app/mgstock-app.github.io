begin;
create table if not exists gestlok_chat_private.wai_local_exclusivo (
 sucursal_id uuid primary key references gestlok_chat_private.sucursales(id) on delete cascade,
 activo boolean not null default false
);
alter table gestlok_chat_private.wai_local_exclusivo enable row level security;
revoke all on gestlok_chat_private.wai_local_exclusivo from public,anon,authenticated;
-- Preserve all existing branches until explicitly migrated.
do $$
declare d text; old text; replacement text;
begin
 d:=pg_get_functiondef('public.gestlok_chat_wai_central_sync(text,uuid,text)'::regprocedure);
 old:='where (w.habilitacion_id is null or p_accion=''sincronizar_v2'')';
 replacement:=old||' and not exists(select 1 from gestlok_chat_private.wai_local_exclusivo e where e.sucursal_id=a.sucursal and e.activo)';
 if position(replacement in d)=0 then
  if position(old in d)=0 then raise exception 'Central inventory changed'; end if;
  execute replace(d,old,replacement);
 end if;
 d:=pg_get_functiondef('gestlok_chat_private.wai_turno_vigente(uuid,uuid)'::regprocedure);
 old:='exists(select 1 from gestlok_chat_private.wai_servidor_central c where c.id and c.instancia=p_instancia and c.vence_at>clock_timestamp())';
 replacement:='('||old||' and not exists(select 1 from gestlok_chat_private.wai_central_lineas() a join gestlok_chat_private.wai_local_exclusivo e on e.sucursal_id=a.sucursal and e.activo where a.id=p_id))';
 if position(replacement in d)=0 then
  if position(old in d)=0 then raise exception 'Central lease validation changed'; end if;
  execute replace(d,old,replacement);
 end if;
end $$;
commit;

-- A new line without WhatsApp credentials starts locally. Existing sessions
-- migrate only after their authorised PC proves that WhatsApp is connected.
begin;
do $patch$
declare d text; anchor text;
begin
 d:=pg_get_functiondef('public.gestlok_chat_wai_respaldo_vincular(text,text,text,text)'::regprocedure);
 anchor:=' -- Consume all sibling codes, not codes for another device type or location.';
 if position('wai_local_exclusivo' in d)=0 then
  if position(anchor in d)=0 then raise exception 'Enrollment implementation changed';end if;
  execute replace(d,anchor,$insert$
 if plataforma='windows' then
  perform pg_advisory_xact_lock(198531297,651);
  if not exists(select 1 from gestlok_chat_private.wai_central_lineas() a
   join gestlok_chat_private.wai_auth_estado w on w.habilitacion_id=a.id where a.sucursal=s)
   and not exists(select 1 from gestlok_chat_private.wai_central_lineas() a
   join gestlok_chat_private.wai_sesiones w on w.habilitacion_id=a.id
   where a.sucursal=s and w.senal_at>clock_timestamp()-interval '90 seconds') then
   insert into gestlok_chat_private.wai_local_exclusivo(sucursal_id,activo) values(s,true)
   on conflict(sucursal_id) do nothing;
  end if;
 end if;
$insert$||anchor);
 end if;
 d:=pg_get_functiondef('public.gestlok_chat_wai_respaldo_sync(text,uuid,text)'::regprocedure);
 anchor:='  resultado=resultado||jsonb_build_array';
 if position('wai_local_exclusivo' in d)=0 then
  if position(anchor in d)=0 then raise exception 'Local inventory implementation changed';end if;
  execute replace(d,anchor,$insert$
  if d.tipo='windows' and p_accion='sincronizar_v2' and exists(
   select 1 from gestlok_chat_private.wai_sesiones w where w.habilitacion_id=l.id
   and w.central_instancia=p_instancia and w.estado='conectado'
   and w.senal_at>clock_timestamp()-interval '30 seconds'
   and w.wa_verificada_at>clock_timestamp()-interval '35 seconds') then
   insert into gestlok_chat_private.wai_local_exclusivo(sucursal_id,activo) values(d.sucursal_id,true)
   on conflict(sucursal_id) do update set activo=true;
  end if;
$insert$||anchor);
 end if;
end$patch$;
commit;

begin;
do $patch$
declare d text; anchor text;
begin
 d:=pg_get_functiondef('public.gestlok_chat_wai_respaldo_sync(text,uuid,text)'::regprocedure);
 anchor:=' if not d.aprobado then return';
 if position('PC exclusiva: Android no toma el turno' in d)=0 then
  if position(anchor in d)=0 then raise exception 'Local approval guard changed';end if;
  execute replace(d,anchor,$insert$
 -- PC exclusiva: Android no toma el turno ni siquiera con la PC apagada.
 if d.tipo<>'windows' and exists(select 1 from gestlok_chat_private.wai_local_exclusivo e where e.sucursal_id=d.sucursal_id and e.activo) then
  return jsonb_build_object('ok',true,'sessions','[]'::jsonb,'cede_central',true);
 end if;
$insert$||anchor);
 end if;
 d:=pg_get_functiondef('gestlok_chat_private.wai_turno_vigente(uuid,uuid)'::regprocedure);
 anchor:='(d.tipo=''windows'' or gestlok_chat_private.wai_respaldo_android_habilitado())';
 if position(anchor in d)>0 then
  execute replace(d,anchor,'(d.tipo=''windows'' or (gestlok_chat_private.wai_respaldo_android_habilitado() and not exists(select 1 from gestlok_chat_private.wai_local_exclusivo e where e.sucursal_id=d.sucursal_id and e.activo)))');
 end if;
end$patch$;
commit;
