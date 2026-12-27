-- Lightweight WhatsApp: combine verified signal and authorized pending grants
-- into one external RPC. Additive, does not start the pilot or touch sessions.
begin;
create or replace function public.gestlok_chat_wai_senal_ligera_v3(p_id uuid,p_clave text,p_revision uuid default null,p_estado text default null,p_numero text default null,p_qr text default null)
returns jsonb language plpgsql security definer set search_path='' as $f$
declare r jsonb; v jsonb;
begin
 -- Never expose a lightweight snapshot for a paused or ineligible line.
 if not gestlok_chat_private.wai_piloto_consumo_vigente() or not coalesce((select habilitado from gestlok_chat_private.wai_piloto_entorno where id),false) then return null;end if;
 if p_clave is null or p_clave !~ '^[a-f0-9]{64}$' or not exists(select 1 from gestlok_chat_private.wai_central_lineas() l where l.id=p_id and gestlok_chat_private.wai_web_ligero(l.sucursal)) then return null;end if;
 -- Existing RPC establishes credential/lease and correct verified number; do
 -- not use untrusted report fields to authorize work without those checks.
 r:=public.gestlok_chat_wai_senal_v2(p_id,p_clave,p_revision,p_estado,p_numero,p_qr);
 if r is null or not coalesce((r->>'habilitada')::boolean,false) then return r;end if;
 if p_estado='conectado' and p_revision is not null and r->>'revision'=p_revision::text then
  -- Existing admissions function rechecks current stored signal, verified time,
  -- reception, consent and pending outbox. It returns null on revoked control.
  v:=public.gestlok_chat_wai_ensayos_autorizados_v2(p_id,p_clave,p_revision,true);
 end if;
 return r||jsonb_build_object('piloto',v);
end$f$;
revoke all on function public.gestlok_chat_wai_senal_ligera_v3(uuid,text,uuid,text,text,text) from public,anon,authenticated;
grant execute on function public.gestlok_chat_wai_senal_ligera_v3(uuid,text,uuid,text,text,text) to anon;
commit;
