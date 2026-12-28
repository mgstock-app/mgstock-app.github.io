-- Diagnóstico de consumo. Sólo para ventanas explícitamente aprobadas; no habilita WAI,
-- no devuelve datos de clientes/trazabilidad individual ni toca pedidos/sesiones de WhatsApp.
-- Depende del RPC final de wai-bandeja-resumen.sql (11 args). La copia privada falla cerrada si cambia el contrato.
begin;
create table if not exists gestlok_chat_private.wai_diag_resumen_ventanas(
 id uuid primary key default gen_random_uuid(),sucursal_id uuid not null references gestlok_chat_private.sucursales(id),
 desde timestamptz not null,hasta timestamptz not null,revocada boolean not null default false,
 max_lecturas integer not null default 96 check(max_lecturas between 1 and 96),
 lecturas integer not null default 0 check(lecturas between 0 and 96),
 check(hasta>desde and hasta<=desde+interval '15 minutes')
);
create table if not exists gestlok_chat_private.wai_diag_resumen_autorizados(
 ventana_id uuid not null references gestlok_chat_private.wai_diag_resumen_ventanas(id) on delete cascade,
 usuario_id uuid not null, primary key(ventana_id,usuario_id)
);
create table if not exists gestlok_chat_private.wai_diag_resumen_sesiones(
 ventana_id uuid not null references gestlok_chat_private.wai_diag_resumen_ventanas(id) on delete cascade,
 sesion uuid not null,usuario_id uuid not null,lecturas integer not null check(lecturas between 1 and 32),
 ultimo_at timestamptz not null,primary key(ventana_id,sesion)
);
alter table gestlok_chat_private.wai_diag_resumen_ventanas enable row level security;
alter table gestlok_chat_private.wai_diag_resumen_autorizados enable row level security;
alter table gestlok_chat_private.wai_diag_resumen_sesiones enable row level security;
revoke all on gestlok_chat_private.wai_diag_resumen_ventanas,gestlok_chat_private.wai_diag_resumen_autorizados,gestlok_chat_private.wai_diag_resumen_sesiones from public,anon,authenticated;
-- No admin-facing RPC to grant, extend or enable a window. Grant/revoke only as a
-- separately approved administrative operation, with the exact authenticated user IDs.
do $clone$
declare d text; a integer; b integer; oldname constant text:='public.gestlok_chat_wai_bandeja_resumen(';
begin
 d:=pg_get_functiondef('public.gestlok_chat_wai_bandeja_resumen(uuid,text,text,boolean,integer,timestamptz,jsonb,text,text,uuid,boolean)'::regprocedure);
 a:=strpos(d,' -- The same real-turn check as incoming WhatsApp, not mere Node process signal.');
 b:=strpos(d,' if p_solo_senal is null or p_vista is null');
 if strpos(d,oldname)=0 or a=0 or b<=a or strpos(d,'-- During the guarded pilot a local without an eligible line')=0
  or strpos(d,'wai_recepcion_activa(a.id)')=0 or strpos(d,'p_hilo_activo')=0
 then raise exception 'Contrato de diagnóstico incompatible; no se instaló';end if;
 -- Private copy of the exact read core. Never call signal/session/QR functions.
 d:=left(d,a-1)||$mock$
 -- Only invoked by the quota-guarded diagnostic wrapper while WAI is off.
 conexion:=jsonb_build_array(jsonb_build_object('id','ficticia','habilitada',false,
  'recepcion_prueba',false,'estado','pausado','senal_at',null,'wa_verificada_at',null,'vigencia_ms',0));
 $mock$||substring(d from b);
 d:=replace(d,oldname,'gestlok_chat_private.wai_bandeja_resumen_diag_core(');
 execute d;
end$clone$;
revoke all on function gestlok_chat_private.wai_bandeja_resumen_diag_core(uuid,text,text,boolean,integer,timestamptz,jsonb,text,text,uuid,boolean) from public,anon,authenticated;
create or replace function public.gestlok_chat_wai_diagnostico_resumen(
 p_ventana uuid,p_sesion uuid,p_etag text default null)
returns jsonb language plpgsql security definer set search_path='' as $f$
declare u uuid:=auth.uid(); t timestamptz:=clock_timestamp(); w gestlok_chat_private.wai_diag_resumen_ventanas%rowtype;
 v gestlok_chat_private.wai_diag_resumen_sesiones%rowtype; r jsonb; comienzo timestamptz; ms numeric; existe_sesion boolean;
begin
 if u is null or p_ventana is null or p_sesion is null or (p_etag is not null and p_etag!~'^[0-9a-f]{32}$')
 then raise exception 'Diagnóstico no autorizado' using errcode='42501';end if;
 -- While any real WAI pilot or its global environment is on, diagnostic is closed.
 if coalesce(gestlok_chat_private.wai_piloto_consumo_vigente(),true)
  or coalesce((select e.habilitado from gestlok_chat_private.wai_piloto_entorno e where e.id),true)
  or coalesce(gestlok_chat_private.wai_respaldo_habilitado(),true)
  or exists(select 1 from gestlok_chat_private.wai_piloto_ambito_v2 p where p.id and p.hasta>clock_timestamp())
 then raise exception 'Diagnóstico no autorizado' using errcode='42501';end if;
 select x.* into w from gestlok_chat_private.wai_diag_resumen_ventanas x
 where x.id=p_ventana and not x.revocada and x.desde<=t and x.hasta>t
  and exists(select 1 from gestlok_chat_private.wai_diag_resumen_autorizados z where z.ventana_id=x.id and z.usuario_id=u)
 for update;
 if not found or not coalesce(gestlok_chat_private.wai_portal_nivel(w.sucursal_id) in ('gestionar','configurar'),false)
 then raise exception 'Diagnóstico no autorizado' using errcode='42501';end if;
 -- Recheck after acquiring the window lock so the fourth concurrent browser cannot enter.
 t:=clock_timestamp();
 if coalesce(gestlok_chat_private.wai_piloto_consumo_vigente(),true) or coalesce((select e.habilitado from gestlok_chat_private.wai_piloto_entorno e where e.id),true)
  or coalesce(gestlok_chat_private.wai_respaldo_habilitado(),true)
  or exists(select 1 from gestlok_chat_private.wai_piloto_ambito_v2 p where p.id and p.hasta>clock_timestamp()) then raise exception 'Diagnóstico no autorizado' using errcode='42501';end if;
 if w.hasta<=t or w.lecturas>=w.max_lecturas then raise exception 'Diagnóstico finalizado' using errcode='42501';end if;
 select x.* into v from gestlok_chat_private.wai_diag_resumen_sesiones x where x.ventana_id=w.id and x.sesion=p_sesion;
 existe_sesion:=found;
 if existe_sesion then
  if v.usuario_id<>u or v.lecturas>=32 or v.ultimo_at>t-interval '20 seconds' then raise exception 'Límite de diagnóstico' using errcode='42501';end if;
 else
  if (select count(*) from gestlok_chat_private.wai_diag_resumen_sesiones x where x.ventana_id=w.id)>=3
  then raise exception 'Límite de diagnóstico' using errcode='42501';end if;
 end if;
 -- Only the separate QA quota ledger is modified. No business or message records are written.
 update gestlok_chat_private.wai_diag_resumen_ventanas set lecturas=lecturas+1 where id=w.id;
 insert into gestlok_chat_private.wai_diag_resumen_sesiones(ventana_id,sesion,usuario_id,lecturas,ultimo_at)
 values(w.id,p_sesion,u,1,t) on conflict(ventana_id,sesion) do update set lecturas=gestlok_chat_private.wai_diag_resumen_sesiones.lecturas+1,ultimo_at=excluded.ultimo_at;
 comienzo:=clock_timestamp();
 begin
  r:=gestlok_chat_private.wai_bandeja_resumen_diag_core(w.sucursal_id,'activas','',false,25,null,null,null,p_etag,null,false);
 exception when others then
  -- Do not pass underlying SQL error/detail to browser; quota remains charged.
  return jsonb_build_object('ok',false,'detenido',true,'mensaje','Diagnóstico no disponible');
 end;
 ms:=round(extract(epoch from (clock_timestamp()-comienzo))*1000,2);
 -- No actual conversation JSON, line ID, phone, aliases, messages, photo links or auth material.
 return jsonb_build_object('ok',true,'senal','pausada_ficticia','sin_cambios',coalesce((r->>'sin_cambios')::boolean,false),
 'etag',r->>'etag','filas',coalesce(jsonb_array_length(r->'chats'),0),'metadata_bytes',octet_length(r::text),
 'consulta_ms',ms,'restantes_ventana',w.max_lecturas-w.lecturas-1,'restantes_sesion',32-coalesce(v.lecturas,0)-1,'vence_at',w.hasta,'vence_en_ms',greatest(0,floor(extract(epoch from (w.hasta-clock_timestamp()))*1000))::integer);
end$f$;
revoke all on function public.gestlok_chat_wai_diagnostico_resumen(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.gestlok_chat_wai_diagnostico_resumen(uuid,uuid,text) to authenticated;
commit;
