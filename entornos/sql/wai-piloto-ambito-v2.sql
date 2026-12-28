-- One explicitly armed pilot: no global reopening of old locations or contacts.
-- Default OFF. No secret, phone, data deletion, or runtime activation.
begin;
create table if not exists gestlok_chat_private.wai_piloto_ambito_v2 (
 id boolean primary key default true check(id),
 habilitacion_id uuid, instancia uuid, tester_hash text, desde timestamptz, hasta timestamptz,
 check ((habilitacion_id is null and instancia is null and tester_hash is null and desde is null and hasta is null)
 or (habilitacion_id is not null and instancia is not null and tester_hash is not null and tester_hash ~ '^[a-f0-9]{64}$'
 and desde is not null and hasta is not null and hasta>desde and hasta-desde<=interval '5 minutes'))
);
alter table gestlok_chat_private.wai_piloto_ambito_v2 enable row level security;
revoke all on gestlok_chat_private.wai_piloto_ambito_v2 from public,anon,authenticated;
insert into gestlok_chat_private.wai_piloto_ambito_v2(id) values(true) on conflict do nothing;

create or replace function gestlok_chat_private.wai_piloto_ambito_linea(p_id uuid)
returns boolean language sql stable set search_path='' as $$
 select exists(select 1 from gestlok_chat_private.wai_piloto_ambito_v2 a where a.id
 and a.habilitacion_id=p_id and a.desde<=statement_timestamp() and a.hasta>statement_timestamp())
$$;
create or replace function gestlok_chat_private.wai_piloto_ambito_instancia(p_instancia uuid)
returns boolean language sql stable set search_path='' as $$
 select exists(select 1 from gestlok_chat_private.wai_piloto_ambito_v2 a where a.id
 and a.instancia=p_instancia and a.desde<=statement_timestamp() and a.hasta>statement_timestamp())
$$;
create or replace function gestlok_chat_private.wai_piloto_ambito_contacto(p_id uuid,p_tester text,p_fecha timestamptz)
returns boolean language sql stable set search_path='' as $$
 select exists(select 1 from gestlok_chat_private.wai_piloto_ambito_v2 a where a.id
 and a.habilitacion_id=p_id and a.desde<=statement_timestamp() and a.hasta>statement_timestamp()
 and p_fecha>=date_trunc('second',a.desde) and p_fecha<a.hasta
 and a.tester_hash=encode(sha256(convert_to(gestlok_chat_private.whatsapp_exclusion_key(p_tester),'UTF8')),'hex'))
$$;
revoke all on function gestlok_chat_private.wai_piloto_ambito_linea(uuid) from public,anon,authenticated;
revoke all on function gestlok_chat_private.wai_piloto_ambito_instancia(uuid) from public,anon,authenticated;
revoke all on function gestlok_chat_private.wai_piloto_ambito_contacto(uuid,text,timestamptz) from public,anon,authenticated;

-- Patch exact anchors without loosening any existing privacy/risk/lease checks.
do $migration$
declare d text; a text;
begin
 d:=pg_get_functiondef('gestlok_chat_private.wai_central_lineas()'::regprocedure);
 if position('wai_piloto_ambito_linea' in d)=0 then
  a:='and gestlok_chat_private.wai_piloto_consumo_vigente()';
  if position(a in d)=0 then raise exception 'WAI scope: line guard changed';end if;
  execute replace(d,a,a||' and gestlok_chat_private.wai_piloto_ambito_linea(h.id)');
 end if;
 d:=pg_get_functiondef('public.gestlok_chat_wai_central_sync(text,uuid,text)'::regprocedure);
 if position('wai_piloto_ambito_instancia' in d)=0 then
  a:='if not gestlok_chat_private.wai_piloto_consumo_vigente() then return null;end if;';
  if position(a in d)=0 then raise exception 'WAI scope: central guard changed';end if;
  execute replace(d,a,'if not gestlok_chat_private.wai_piloto_consumo_vigente() or not gestlok_chat_private.wai_piloto_ambito_instancia(p_instancia) then return null;end if;');
 end if;
 d:=pg_get_functiondef('gestlok_chat_private.wai_turno_vigente(uuid,uuid)'::regprocedure);
 if position('wai_piloto_ambito_instancia' in d)=0 then
  a:='select exists(select 1 from gestlok_chat_private.wai_central_lineas() a where a.id=p_id)';
  if position(a in d)=0 then raise exception 'WAI scope: lease guard changed';end if;
  execute replace(d,a,a||' and gestlok_chat_private.wai_piloto_ambito_instancia(p_instancia)');
 end if;
 d:=pg_get_functiondef('gestlok_chat_private.wai_piloto_vigente(gestlok_chat_private.wai_pilotos)'::regprocedure);
 if position('wai_piloto_ambito_contacto' in d)=0 then
  a:='and p.entrada_automatica';
  if position(a in d)=0 then raise exception 'WAI scope: contact guard changed';end if;
  execute replace(d,a,'and gestlok_chat_private.wai_piloto_ambito_contacto(p.habilitacion_id,p.tester,p.creado_at) and p.entrada_automatica');
 end if;
 d:=pg_get_functiondef('public.gestlok_chat_wai_admitir_entrada(uuid,text,uuid,text,text,bigint)'::regprocedure);
 if position('wai_piloto_ambito_contacto' in d)=0 then
  a:='fecha=to_timestamp(p_fecha);';
  if position(a in d)=0 or position('fecha+interval ''6 hours''' in d)=0 then raise exception 'WAI scope: admission guard changed';end if;
  d:=replace(d,a,a||' if not gestlok_chat_private.wai_piloto_ambito_contacto(p_id,''+''||split_part(p_jid,''@'',1),fecha) then return null;end if;');
  d:=replace(d,'fecha+interval ''6 hours''','least(fecha+interval ''6 hours'',(select hasta from gestlok_chat_private.wai_piloto_ambito_v2 where id))');
  execute d;
 end if;
 d:=pg_get_functiondef('public.gestlok_chat_wai_aviso_humano(uuid,text,uuid,text,text,bigint)'::regprocedure);
 if position('wai_piloto_ambito_contacto' in d)=0 then
  a:='fecha=least(to_timestamp(p_fecha),clock_timestamp());';
  if position(a in d)=0 then raise exception 'WAI scope: human alert guard changed';end if;
  execute replace(d,a,a||' if not gestlok_chat_private.wai_piloto_ambito_contacto(p_id,''+''||split_part(p_jid,''@'',1),fecha) then return null;end if;');
 end if;
end$migration$;
commit;
