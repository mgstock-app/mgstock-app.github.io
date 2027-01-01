-- DRAFT one-time baseline metadata for a frozen central; no signature route,
-- no receipt/active authority, no release. Requires central freeze contract.
begin;
create table gestlok_chat_private.wai_v2_migracion_central_baseline(
 migracion uuid primary key references gestlok_chat_private.wai_v2_migracion_central(migracion),
 nonce uuid not null unique,dia date not null,emitido timestamptz not null,vence timestamptz not null,
 roster_hash text not null check(roster_hash~'^[a-f0-9]{64}$'),
 check(vence>emitido and vence-emitido<=interval '5 minutes')
);
alter table gestlok_chat_private.wai_v2_migracion_central_baseline enable row level security;
revoke all on gestlok_chat_private.wai_v2_migracion_central_baseline from public,anon,authenticated,service_role;
-- Both baseline kinds share the same nonce namespace while the global
-- gateway lock serializes issuance. Retry uses the existing exact row.
create or replace function gestlok_chat_private.wai_v2_migracion_nonce_reservado(p_nonce uuid)
returns boolean language sql stable set search_path='' as $$
 select exists(select 1 from gestlok_chat_private.wai_v2_migracion_pc where nonce=p_nonce)
 or exists(select 1 from gestlok_chat_private.wai_v2_migracion_central_baseline where nonce=p_nonce);
$$;
revoke all on function gestlok_chat_private.wai_v2_migracion_nonce_reservado(uuid) from public,anon,authenticated,service_role;
create or replace function gestlok_chat_private.wai_v2_migracion_central_baseline_emitir(p_migracion uuid,p_epoca uuid,p_nonce uuid,p_prueba text)
returns jsonb language plpgsql volatile set search_path='' as $$
declare a uuid:=auth.uid();m gestlok_chat_private.wai_v2_migracion_central%rowtype;c gestlok_chat_private.wai_v2_centrales%rowtype;
 b gestlok_chat_private.wai_v2_migracion_central_baseline%rowtype;r record;t timestamptz;d date;scope jsonb;fingerprint text;n int:=0;
begin
 if a is null or gestlok_chat_private.wai_v2_admin_ok() is distinct from true or p_nonce is null or p_prueba is null or p_prueba!~'^[a-f0-9]{64}$' then return null;end if;
 perform 1 from gestlok_chat_private.wai_v2_comercial_global where id for update;if not found then return null;end if;
 perform 1 from gestlok_chat_private.wai_v2_gateway_comercial_control where id for update;if not found then return null;end if;
 perform 1 from gestlok_chat_private.wai_v2_migracion_control where id and habilitada for share;if not found then return null;end if;
 select * into m from gestlok_chat_private.wai_v2_migracion_central where migracion=p_migracion and epoca=p_epoca and actor=a and prueba_hash=p_prueba for update;
 if not found or m.version_congelada is null then return null;end if;
 if not gestlok_chat_private.wai_v2_migracion_central_prelock(m.central) then return null;end if;
 select * into c from gestlok_chat_private.wai_v2_centrales where central_id=m.central for update;
 if not found or c.activa or c.token_hash<>m.tumba or c.version<>m.version_congelada then return null;end if;
 if (select count(*) from gestlok_chat_private.wai_v2_comercial_central_locales where central_id=m.central)<>(select count(*) from gestlok_chat_private.wai_v2_migracion_central_slot where migracion=m.migracion) then return null;end if;
 for r in select x.*,l.habilitada l_habilitada,l.revision l_revision,l.bootstrap_pendiente,e.token_hash,e.autorizado e_autorizado,e.tipo
 from gestlok_chat_private.wai_v2_migracion_central_slot x
 join gestlok_chat_private.wai_v2_comercial_central_locales l on l.central_id=m.central and l.sucursal_id=x.sucursal and l.equipo_id=x.equipo and l.linea_id=x.linea and l.instancia=x.instancia
 join gestlok_chat_private.wai_v2_relevo_equipos e on e.sucursal_id=x.sucursal and e.equipo_id=x.equipo
 where x.migracion=m.migracion order by x.sucursal for update of l,e loop
  n:=n+1;
  if r.tipo<>'central' or r.e_autorizado or (r.autorizado and (not gestlok_chat_private.wai_v2_migracion_central_slot_scope(r.sucursal,r.linea) or r.l_habilitada or r.l_revision<>r.revision+1 or r.bootstrap_pendiente or r.token_hash<>r.tumba))
  or(not r.autorizado and (r.l_habilitada<>r.habilitado or r.l_revision<>r.revision or r.token_hash<>r.token_anterior))
  or exists(select 1 from gestlok_chat_private.wai_v2_relevo_turnos where sucursal_id=r.sucursal and equipo_id=r.equipo and vence_at>clock_timestamp()) then return null;end if;
 end loop;
 if n<>(select count(*) from gestlok_chat_private.wai_v2_migracion_central_slot where migracion=m.migracion) then return null;end if;
 t:=clock_timestamp();d:=(t at time zone 'UTC')::date;
 -- Check the root and only its exact historical derived principals (even if a
 -- disabled slot had earlier activity). No other PC/local budget is touched.
 if exists(select 1 from gestlok_chat_private.wai_v2_gateway_comercial_presupuesto p where
 ((p.clase='central' and p.identidad=m.central) or (p.clase='equipo' and exists(select 1 from gestlok_chat_private.wai_v2_migracion_central_slot x where x.migracion=m.migracion and x.equipo=p.identidad)))
 and (p.dia>d or p.dia=d and p.n_dia>0)) then return null;end if;
 select coalesce(jsonb_agg(jsonb_build_object('sucursal',x.sucursal,'equipo',x.equipo,'linea',x.linea,'instancia',x.instancia,'autorizadoAnterior',x.autorizado,'tokenHash',x.token_nuevo) order by x.sucursal),'[]'::jsonb)
 into scope from gestlok_chat_private.wai_v2_migracion_central_slot x where x.migracion=m.migracion;
 fingerprint:=encode(sha256(convert_to(scope::text,'UTF8')),'hex');
 select * into b from gestlok_chat_private.wai_v2_migracion_central_baseline where migracion=m.migracion for update;
 if not found then
  if gestlok_chat_private.wai_v2_migracion_nonce_reservado(p_nonce) then return null;end if;
  insert into gestlok_chat_private.wai_v2_migracion_central_baseline values(m.migracion,p_nonce,d,t,t+interval '5 minutes',fingerprint) returning * into b;
 elsif b.nonce<>p_nonce or b.dia<>d or b.vence<=t or b.roster_hash<>fingerprint then return null;end if;
 return jsonb_build_object('kind','central','central',m.central,'migracion',m.migracion,'epoca',m.epoca,'protocol',2,'version',m.version_congelada,'nonce',b.nonce,'tokenHash',m.token_nuevo,'proofHash',m.prueba_hash,'slots',scope,'scopeHash',fingerprint,'day',b.dia::text,'issued',floor(extract(epoch from b.emitido)*1000)::bigint,'expires',floor(extract(epoch from b.vence)*1000)::bigint);
end$$;
revoke all on function gestlok_chat_private.wai_v2_migracion_central_baseline_emitir(uuid,uuid,uuid,text) from public,anon,authenticated,service_role;
commit;
