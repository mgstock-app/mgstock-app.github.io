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
