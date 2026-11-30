-- Apply once to production, after wai-edicion-local-excepcion.sql.
-- The exception is deliberately NOT issued to any other account/environment.
begin;
do $grant$
declare u uuid; s uuid; t uuid;
begin
 select a.user_id,a.sucursal_id,l.tenant_id into strict u,s,t
 from gestlok_chat_private.local_accounts a
 join gestlok_chat_private.sucursales l on l.id=a.sucursal_id
 where a.username='prueba1' and a.enabled and a.plan='wai'
  and l.slug='mi-gusto-mi-gusto-prueba' and l.nombre='Mi Gusto - Prueba';
 if exists(select 1 from gestlok_chat_private.sucursales l where l.tenant_id=t and l.id<>s) then
  raise exception 'El local de prueba comparte el catálogo de su tenant; revisar antes de conceder permisos';
 end if;
 if exists(select 1 from gestlok_chat_private.wai_edicion_local_excepciones x where x.user_id<>u or x.sucursal_id<>s) then
  raise exception 'Ya existe otra excepción de edición local';
 end if;
 insert into gestlok_chat_private.wai_edicion_local_excepciones(user_id,sucursal_id) values(u,s)
 on conflict(user_id) do nothing;
end$grant$;
commit;
