-- El código privado vigente del dueño o administración es la autorización.
-- Mantener un único equipo por sucursal y tipo; nunca quitar otro equipo al vincular.
begin;
create or replace function public.gestlok_chat_wai_respaldo_vincular(p_codigo text,p_token text,p_publica text,p_nombre text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare c gestlok_chat_private.wai_respaldo_codigos; i uuid; s uuid; plataforma text;
begin
 if not gestlok_chat_private.wai_respaldo_habilitado() or p_codigo is null or p_codigo !~ '^[a-f0-9]{64}$' or p_token is null or p_token !~ '^[a-f0-9]{64}$' or coalesce(length(p_publica),0) not between 200 and 1600 or p_publica not like '-----BEGIN PUBLIC KEY-----%' or coalesce(length(trim(p_nombre)),0) not between 1 and 80 then return null;end if;
 select sucursal_id,tipo into s,plataforma from gestlok_chat_private.wai_respaldo_codigos where codigo_hash=gestlok_chat_private.wai_respaldo_hash(p_codigo) and vence_at>clock_timestamp();
 if not found then return null;end if;
 -- Serialize redemption and generation, including codes issued by different owners.
 perform pg_advisory_xact_lock(hashtextextended('wai-local-enroll:'||s::text||':'||plataforma,0));
 select * into c from gestlok_chat_private.wai_respaldo_codigos where codigo_hash=gestlok_chat_private.wai_respaldo_hash(p_codigo) and sucursal_id=s and tipo=plataforma and vence_at>clock_timestamp() for update;
 if not found or not gestlok_chat_private.wai_respaldo_habilitado() or (c.tipo='android' and not gestlok_chat_private.wai_respaldo_android_habilitado()) or not exists(select 1 from gestlok_chat_private.wai_central_lineas() where sucursal=c.sucursal_id) then return null;end if;
 if exists(select 1 from gestlok_chat_private.wai_respaldo_dispositivos x where x.sucursal_id=s and x.tipo=plataforma and x.aprobado and x.revocado_at is null) then return jsonb_build_object('error','equipo_existente');end if;
 insert into gestlok_chat_private.wai_respaldo_dispositivos(sucursal_id,creado_por,nombre,token_hash,publica,tipo,aprobado)
 values(c.sucursal_id,c.creado_por,trim(p_nombre),gestlok_chat_private.wai_respaldo_hash(p_token),p_publica,c.tipo,true)
 on conflict do nothing returning id into i;
 if i is null then
  if exists(select 1 from gestlok_chat_private.wai_respaldo_dispositivos x where x.sucursal_id=s and x.tipo=plataforma and x.aprobado and x.revocado_at is null) then return jsonb_build_object('error','equipo_existente');end if;
  return null;
 end if;
 -- Consume all sibling codes, not codes for another device type or location.
 delete from gestlok_chat_private.wai_respaldo_codigos where sucursal_id=s and tipo=plataforma;
 return jsonb_build_object('id',i,'sucursal',c.sucursal_id,'tipo',c.tipo,'aprobado',true);
end$$;
revoke all on function public.gestlok_chat_wai_respaldo_vincular(text,text,text,text) from public,anon,authenticated;
grant execute on function public.gestlok_chat_wai_respaldo_vincular(text,text,text,text) to anon,authenticated;
-- Preserve the existing panel, including Windows-principal key/turn status.
do $patch$
declare d text; anchor text:=$anchor$  perform pg_advisory_xact_lock(hashtextextended('wai-local-code:'||p_sucursal::text||':'||u::text||':'||plataforma,0));$anchor$;
begin
 select pg_get_functiondef('public.gestlok_chat_wai_respaldo_panel(uuid,text,uuid)'::regprocedure) into d;
 if strpos(d,'wai-local-enroll:')=0 then
  if strpos(d,anchor)=0 then raise exception 'Expected WAI enrollment panel not found';end if;
  d:=replace(d,anchor,$prefix$  perform pg_advisory_xact_lock(hashtextextended('wai-local-enroll:'||p_sucursal::text||':'||plataforma,0));
  if exists(select 1 from gestlok_chat_private.wai_respaldo_dispositivos x where x.sucursal_id=p_sucursal and x.tipo=plataforma and x.aprobado and x.revocado_at is null) then
   raise exception 'Ya existe un equipo autorizado de este tipo. Revocá el anterior primero.';
  end if;
$prefix$||anchor);
  execute d;
 end if;
end$patch$;
commit;
