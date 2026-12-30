-- DRAFT SYNTHETIC QA ONLY. No live contact data. No grant or migration.
-- Before commercial use replace fixture sources with verified existing settings/permission sources.
begin;
create table if not exists gestlok_chat_private.wai_v2_policy_qa_local(
 sucursal_id uuid primary key references gestlok_chat_private.wai_v2_comercial_locales(sucursal_id),
 tester text not null check(tester ~ '^[1-9][0-9]{7,14}$'),
 autoriza_entrada boolean not null default false,
 bienvenida text not null check(length(bienvenida) between 1 and 1000),
 pedido text not null check(length(pedido) between 1 and 1000),
 aviso_retira text not null check(length(aviso_retira) between 1 and 2048),
 publicidad text not null check(length(publicidad) between 1 and 2048)
);
create table if not exists gestlok_chat_private.wai_v2_policy_qa_contacto(
 sucursal_id uuid primary key references gestlok_chat_private.wai_v2_policy_qa_local(sucursal_id),
 excluido boolean not null default false,
 humano boolean not null default false,
 consentimiento_publicidad boolean not null default false,
 bienvenida_at timestamptz,
 pedido_at timestamptz
);
alter table gestlok_chat_private.wai_v2_policy_qa_contacto add column if not exists pedido_at timestamptz;
create table if not exists gestlok_chat_private.wai_v2_policy_qa_manual(
 sucursal_id uuid not null references gestlok_chat_private.wai_v2_policy_qa_local(sucursal_id),
 actor uuid not null,
 primary key(sucursal_id,actor)
);
alter table gestlok_chat_private.wai_v2_policy_qa_local enable row level security;
alter table gestlok_chat_private.wai_v2_policy_qa_contacto enable row level security;
alter table gestlok_chat_private.wai_v2_policy_qa_manual enable row level security;
revoke all on gestlok_chat_private.wai_v2_policy_qa_local,gestlok_chat_private.wai_v2_policy_qa_contacto,gestlok_chat_private.wai_v2_policy_qa_manual from public,anon,authenticated;
-- Trusted producer writes through one private invocation under the same verified transport fence.
-- Accepts only a normalized incoming event from the explicit synthetic tester; classify server-side.
-- No incoming text history retained in this isolated ledger; real panel integration still pending.
create or replace function gestlok_chat_private.wai_v2_producer_qa_recibir(
 p_sucursal uuid,p_linea uuid,p_equipo uuid,p_instancia uuid,p_generacion uuid,p_token text,
 p_evento text,p_contacto text,p_texto text,p_fecha timestamptz)
returns jsonb language plpgsql volatile set search_path='' as $$
declare cfg gestlok_chat_private.wai_v2_policy_qa_local%rowtype;c gestlok_chat_private.wai_v2_policy_qa_contacto%rowtype;
 eg uuid;el uuid;t text;tipo text;respuesta text;n int;ahora timestamptz:=clock_timestamp();
begin
 if p_evento is null or p_evento !~ '^[a-f0-9]{64}$' or p_contacto is null or p_contacto !~ '^[1-9][0-9]{7,14}$'
 or p_texto is null or octet_length(p_texto)>4096 or p_fecha is null or p_fecha<ahora-interval '120 seconds' or p_fecha>ahora+interval '10 seconds' then return null;end if;
 if not gestlok_chat_private.wai_v2_comercial_autorizar(p_sucursal,p_linea,p_equipo,p_instancia,p_generacion,p_token) then return null;end if;
 select * into cfg from gestlok_chat_private.wai_v2_policy_qa_local where sucursal_id=p_sucursal and tester=p_contacto and autoriza_entrada for share;
 if not found then return null;end if;
 select * into c from gestlok_chat_private.wai_v2_policy_qa_contacto where sucursal_id=p_sucursal for update;
 if not found or c.excluido then return jsonb_build_object('estado','excluido');end if;
 insert into gestlok_chat_private.wai_v2_comercial_eventos(sucursal_id,tipo,evento,generacion)
 values(p_sucursal,'entrada',p_evento,p_generacion) on conflict do nothing;
 get diagnostics n=row_count;
 if n<>1 then return jsonb_build_object('estado','duplicado');end if;
 if c.humano then return jsonb_build_object('estado','humano');end if;
 t:=btrim(regexp_replace(lower(translate(p_texto,'áéíóúÁÉÍÓÚ','aeiouaeiou')),'[^a-z0-9]+',' ','g'));
 if t ~ '\m(humano|persona|gerente|reclamo|problema|ayuda|error|cancelar|devolver|no puedo|no funciona|no me deja|ya pague|ya pedi|mi pedido|seguimiento|comprobante)\M' then
  update gestlok_chat_private.wai_v2_policy_qa_contacto set humano=true where sucursal_id=p_sucursal;
  return jsonb_build_object('estado','humano');
 elsif t ~ '^(?:(?:hola|buenas|buen dia|buenas tardes|buenas noches)(?: y)? )?(?:el |un |otro )?(pedido|pedir)$'
 or t ~ '\m((quiero|quisiera|necesito|queria|me gustaria|puedo|podria) (hacer |realizar )?(un |otro )?(pedido|pedir|comprar|encargar)|te pido|les pido|te encargo|les encargo|hacer un pedido|realizar un pedido)\M'
 or (t !~ '\m(cuanto (sale|salen|cuesta|cuestan)|que precio|precio de|tienen|hay stock|esta abierto|horario)\M' and (
 t ~ '\m([1-9][0-9]?|un|una|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|doce|media docena|una docena|docena) (de )?(empanadas?|pizzas?|carne|pollo|jamon|queso|verdura|humita|caprese|latas?|bebidas?|gaseosas?|salsas?|combos?|packs?)\M'
 or t ~ '\m(quiero|quisiera|queria|necesito|encargar) (un |una |unas |unos )?(empanadas?|pizzas?|combos?|packs?)\M')) then
  if c.pedido_at is not null and c.pedido_at>ahora-interval '30 seconds' then return jsonb_build_object('estado','sin_respuesta');end if;
  tipo:='pedido';respuesta:=cfg.pedido;
  update gestlok_chat_private.wai_v2_policy_qa_contacto set pedido_at=ahora,bienvenida_at=ahora where sucursal_id=p_sucursal;
 elsif t ~ '^(hola|buenas|buen dia|buenas tardes|buenas noches|hola como estas|hola buenas)$' then
  if c.bienvenida_at is not null and c.bienvenida_at>ahora-interval '24 hours' then return jsonb_build_object('estado','sin_respuesta');end if;
  tipo:='enlace_web';respuesta:=cfg.bienvenida;
  update gestlok_chat_private.wai_v2_policy_qa_contacto set bienvenida_at=ahora where sucursal_id=p_sucursal;
 else
  update gestlok_chat_private.wai_v2_policy_qa_contacto set humano=true where sucursal_id=p_sucursal;
  return jsonb_build_object('estado','humano');
 end if;
 select epoca into eg from gestlok_chat_private.wai_v2_comercial_global where id;
 select epoca into el from gestlok_chat_private.wai_v2_comercial_locales where sucursal_id=p_sucursal;
 insert into gestlok_chat_private.wai_v2_comercial_trabajos(sucursal_id,evento,tipo,destino,texto,epoca_global,epoca_local,vence_at)
 values(p_sucursal,p_evento,tipo,p_contacto,respuesta,eg,el,ahora+interval '5 minutes') on conflict do nothing;
 return jsonb_build_object('estado','admitido','tipo',tipo);
end$$;
revoke all on function gestlok_chat_private.wai_v2_producer_qa_recibir(uuid,uuid,uuid,uuid,uuid,text,text,text,text,timestamptz) from public,anon,authenticated;
-- Only trusted authenticated actor, confirmed scope + specific tester. No campaign automatic.
create or replace function gestlok_chat_private.wai_v2_producer_qa_manual(
 p_sucursal uuid,p_actor uuid,p_evento text,p_contacto text,p_tipo text)
returns jsonb language plpgsql volatile set search_path='' as $$
declare cfg gestlok_chat_private.wai_v2_policy_qa_local%rowtype;c gestlok_chat_private.wai_v2_policy_qa_contacto%rowtype;eg uuid;el uuid;n int;
begin
 if p_evento is null or p_evento !~ '^[a-f0-9]{64}$' or p_actor is null or p_tipo not in ('aviso_retira','publicidad') then return null;end if;
 if not exists(select 1 from gestlok_chat_private.wai_v2_policy_qa_manual where sucursal_id=p_sucursal and actor=p_actor) then return null;end if;
 eg:=gestlok_chat_private.wai_v2_comercial_epoca();if eg is null then return null;end if;
 select epoca into el from gestlok_chat_private.wai_v2_comercial_locales where sucursal_id=p_sucursal and activo and hasta>clock_timestamp() for share;
 if not found then return null;end if;
 select * into cfg from gestlok_chat_private.wai_v2_policy_qa_local where sucursal_id=p_sucursal and tester=p_contacto for share;
 if not found then return null;end if;
 select * into c from gestlok_chat_private.wai_v2_policy_qa_contacto where sucursal_id=p_sucursal for update;
 if not found or c.excluido or (p_tipo='publicidad' and not c.consentimiento_publicidad) then return null;end if;
 insert into gestlok_chat_private.wai_v2_comercial_trabajos(sucursal_id,evento,tipo,destino,texto,epoca_global,epoca_local,vence_at)
 values(p_sucursal,p_evento,p_tipo,p_contacto,case when p_tipo='publicidad' then cfg.publicidad else cfg.aviso_retira end,eg,el,clock_timestamp()+interval '5 minutes')
 on conflict do nothing;
 get diagnostics n=row_count;
 return jsonb_build_object('estado',case when n=1 then 'encolado' else 'duplicado' end);
end$$;
revoke all on function gestlok_chat_private.wai_v2_producer_qa_manual(uuid,uuid,text,text,text) from public,anon,authenticated;

-- Re-check the contact's current policy inside the claim transaction, not only when
-- creating a job. Canceled work is never delivered, never counted as sent.
create or replace function gestlok_chat_private.wai_v2_producer_qa_operacion(
 p_sucursal uuid,p_linea uuid,p_equipo uuid,p_instancia uuid,p_generacion uuid,p_token text,p_operacion text,p_datos jsonb)
returns jsonb language plpgsql volatile set search_path='' as $$
declare c gestlok_chat_private.wai_v2_policy_qa_contacto%rowtype;tester text;
begin
 if p_operacion='tomar' then
  if coalesce(p_datos->>'peticion','') !~ '^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$'
   or p_datos<>jsonb_build_object('peticion',p_datos->>'peticion') then return null;end if;
  if not gestlok_chat_private.wai_v2_comercial_autorizar(p_sucursal,p_linea,p_equipo,p_instancia,p_generacion,p_token) then return null;end if;
  select l.tester into tester from gestlok_chat_private.wai_v2_policy_qa_local l where l.sucursal_id=p_sucursal for share;
  if not found then return null;end if;
  select * into c from gestlok_chat_private.wai_v2_policy_qa_contacto where sucursal_id=p_sucursal for update;
  if not found then return null;end if;
  update gestlok_chat_private.wai_v2_comercial_trabajos j set estado='cancelado',equipo_id=p_equipo,instancia=p_instancia,
   generacion=p_generacion,reserva=gen_random_uuid(),peticion=gen_random_uuid(),resultado_at=clock_timestamp()
  where j.sucursal_id=p_sucursal and j.estado='pendiente' and
   (j.destino<>tester or c.excluido or (c.humano and j.tipo in ('enlace_web','pedido'))
   or (j.tipo='publicidad' and not c.consentimiento_publicidad));
 end if;
 return gestlok_chat_private.wai_v2_comercial_operacion(p_sucursal,p_linea,p_equipo,p_instancia,p_generacion,p_token,p_operacion,p_datos);
end$$;
revoke all on function gestlok_chat_private.wai_v2_producer_qa_operacion(uuid,uuid,uuid,uuid,uuid,text,text,jsonb) from public,anon,authenticated;
commit;
