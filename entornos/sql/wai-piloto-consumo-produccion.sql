-- Solo producción. Instalar en pausa; nunca activa WAI, push o respaldos.
-- Activación posterior requiere una ventana explícita (máximo 24 h), una
-- versión v3 del conector y el presupuesto revisado por administración.
begin;
create table if not exists gestlok_chat_private.wai_piloto_consumo (
 id boolean primary key default true check (id),
 habilitado boolean not null default false,
 desde timestamptz,
 hasta timestamptz,
 check (not habilitado or (desde is not null and hasta is not null and hasta>desde and hasta<=desde+interval '24 hours'))
);
alter table gestlok_chat_private.wai_piloto_consumo enable row level security;
revoke all on gestlok_chat_private.wai_piloto_consumo from public,anon,authenticated;
insert into gestlok_chat_private.wai_piloto_consumo(id) values(true) on conflict do nothing;
create or replace function gestlok_chat_private.wai_piloto_consumo_vigente()
returns boolean language sql stable set search_path to '' as $$
 select exists(select 1 from gestlok_chat_private.wai_piloto_consumo where id and habilitado
  and desde<=statement_timestamp() and hasta>statement_timestamp())
$$;
revoke all on function gestlok_chat_private.wai_piloto_consumo_vigente() from public,anon,authenticated;
-- Keep the existing authorization predicates intact. Slugs are the existing
-- production routes, validated against the same company before activation.
do $migration$
declare d text; anchor text;
begin
 d:=pg_get_functiondef('gestlok_chat_private.wai_central_lineas()'::regprocedure);
 anchor:='where h.habilitada and gestlok_chat_private.wai_rubro_activo(s.id) and gestlok_chat_private.wai_riesgo_ok(s.id)';
 if position('wai_piloto_consumo_vigente' in d)=0 then
  if position(anchor in d)=0 then raise exception 'Central authorization changed';end if;
  execute replace(d,anchor,anchor||' and gestlok_chat_private.wai_piloto_consumo_vigente() and s.slug in (''mi-gusto-munro'',''mi-gusto-torcuato'')');
 end if;
 d:=pg_get_functiondef('public.gestlok_chat_wai_central_sync(text,uuid,text)'::regprocedure);
 anchor:=' perform pg_advisory_xact_lock(198531297,651);';
 if position('sincronizar_v3' in d)=0 then
  if position(anchor in d)=0 then raise exception 'Central sync changed';end if;
  execute replace(d,anchor,$new$
 -- Reject old connector sync requests even when the global WAI flag is true.
 if not gestlok_chat_private.wai_piloto_consumo_vigente() then return null;end if;
 if p_accion not in ('sincronizar_v3','liberar') or p_accion is null then return null;end if;
 if p_accion='sincronizar_v3' then p_accion:='sincronizar_v2';end if;
$new$||anchor);
 end if;
 -- Reuse the existing connection status request to stop open WAI panels.
 d:=pg_get_functiondef('public.gestlok_chat_wai_conexiones(uuid,text,uuid)'::regprocedure);
 anchor:=' if p_accion<>''listar'' then';
 if position('piloto_pausado' in d)=0 then
  if position(anchor in d)=0 then raise exception 'Connection authorization changed';end if;
  execute replace(d,anchor,$new$
 if not gestlok_chat_private.wai_piloto_consumo_vigente() then
  if p_accion='listar' then return jsonb_build_array(jsonb_build_object('piloto_pausado',true));end if;
  raise exception 'Piloto WAI en pausa' using errcode='42501';
 end if;
$new$||anchor);
 end if;
end$migration$;
commit;
