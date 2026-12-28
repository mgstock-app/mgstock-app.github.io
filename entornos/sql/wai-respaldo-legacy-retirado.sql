-- Retire the obsolete backup inventory RPC permanently.
-- Old installations receive the same tiny null response as the current pause,
-- without checking a token, touching a table, taking a lock, or returning credentials.
-- This does NOT stop the remote executable from sending HTTP requests.
-- Preserve existing function signature, ACL, data and the new motor's independent RPCs.
begin;
do $guard$
begin
 if coalesce(gestlok_chat_private.wai_respaldo_habilitado(),true)
 or coalesce((select habilitado from gestlok_chat_private.wai_piloto_entorno where id),true)
 or coalesce((select habilitado from gestlok_chat_private.wai_piloto_consumo where id),true)
 or exists(select 1 from gestlok_chat_private.wai_piloto_ambito_v2 where id and hasta>clock_timestamp())
 or exists(select 1 from gestlok_chat_private.wai_respaldo_turnos where vence_at>clock_timestamp())
 then raise exception 'Cerrá WAI y el respaldo antiguo antes de retirar la función';end if;
end$guard$;
create or replace function public.gestlok_chat_wai_respaldo_sync(
 p_token text,p_instancia uuid,p_accion text default 'sincronizar')
returns jsonb language sql immutable security invoker set search_path='' as $$
 select null::jsonb
$$;
-- Existing anonymous/authenticated callers keep a successful null, not a larger
-- error body that an old supervisor could retry faster. No data can be returned.
commit;
