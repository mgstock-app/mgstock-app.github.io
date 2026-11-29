-- WAI only. Existing Chat web and legacy payment settings are unchanged.
-- A null catalog inherits the currently selected standard methods for that local.
begin;
alter table gestlok_chat_private.sucursales add column if not exists wai_medios_pago jsonb;

create or replace function gestlok_chat_private.wai_pago_catalogo(s gestlok_chat_private.sucursales, modalidad text)
returns jsonb language sql stable set search_path='' as $$
 select coalesce(s.wai_medios_pago->(case when modalidad='delivery' then 'delivery' else 'retiro' end),
  (select jsonb_agg(jsonb_build_object('id',v.id,'nombre',v.nombre,'activo',coalesce(v.id=any(case when modalidad='delivery' then coalesce(s.medios_pago_envio,s.medios_pago) else coalesce(s.medios_pago_retiro,s.medios_pago) end),false)) order by v.orden)
   from (values ('efectivo','Efectivo',1),('transferencia','Transferencia',2),('mercado_pago','Mercado Pago',3),('debito','Débito',4),('credito','Crédito',5)) v(id,nombre,orden)))
$$;
create or replace function gestlok_chat_private.wai_pagos_ids(s gestlok_chat_private.sucursales, modalidad text)
returns text[] language sql stable set search_path='' as $$
 select coalesce(array_agg(v->>'id' order by ord) filter(where (v->>'activo')::boolean),'{}'::text[]) from jsonb_array_elements(gestlok_chat_private.wai_pago_catalogo(s,modalidad)) with ordinality x(v,ord)
$$;
create or replace function gestlok_chat_private.wai_pago_nombre(s gestlok_chat_private.sucursales, modalidad text, pago text)
returns text language sql stable set search_path='' as $$
 select coalesce((select v->>'nombre' from jsonb_array_elements(gestlok_chat_private.wai_pago_catalogo(s,modalidad)) v where v->>'id'=pago),replace(pago,'_',' '))
$$;
create or replace function gestlok_chat_private.wai_pago_resolver(s gestlok_chat_private.sucursales, modalidad text, entrada text)
returns text language sql stable set search_path='' as $$
 select v->>'id' from jsonb_array_elements(gestlok_chat_private.wai_pago_catalogo(s,modalidad)) v
 where (v->>'activo')::boolean and (gestlok_chat_private.wai_normalizar(v->>'nombre')=entrada or (v->>'id' in ('efectivo','transferencia','mercado_pago','debito','credito') and replace(v->>'id','_',' ')=entrada))
 order by (gestlok_chat_private.wai_normalizar(v->>'nombre')=entrada) desc limit 1
$$;
-- Five active choices plus the existing human-attention option fit the connector's poll limit (6).
-- IDs are stable; cash/transfer keep their original semantic identity even after renaming.
create or replace function gestlok_chat_private.wai_pagos_validar(catalogo jsonb, retiro boolean, delivery boolean)
returns jsonb language plpgsql stable set search_path='' as $$
declare modalidad text; lista jsonb; n int; disponibles int; reservado text:='consultar con el comercio'; normalizado jsonb:='{}'; v jsonb;
begin
 if jsonb_typeof(catalogo) is distinct from 'object' or not (catalogo ? 'retiro' and catalogo ? 'delivery') or (catalogo-'retiro'-'delivery')<>'{}'::jsonb then raise exception 'Configurá los medios de pago de retiro y delivery' using errcode='22023';end if;
 foreach modalidad in array array['retiro','delivery'] loop
  lista:=catalogo->modalidad;
  if jsonb_typeof(lista) is distinct from 'array' then raise exception 'Lista de medios de pago inválida' using errcode='22023';end if;
  if jsonb_array_length(lista)>20 then raise exception 'Hasta 20 medios de pago por modalidad' using errcode='22023';end if;
  for v in select value from jsonb_array_elements(lista) loop
   if jsonb_typeof(v) is distinct from 'object' or jsonb_typeof(v->'id') is distinct from 'string' or jsonb_typeof(v->'nombre') is distinct from 'string' or jsonb_typeof(v->'activo') is distinct from 'boolean'
    or (v-'id'-'nombre'-'activo')<>'{}'::jsonb or v->>'id' !~ '^(efectivo|transferencia|mercado_pago|debito|credito|p_[a-f0-9]{24})$'
    or length(btrim(v->>'nombre')) not between 1 and 40 or v->>'nombre' ~ '[[:cntrl:]]' or gestlok_chat_private.wai_normalizar(v->>'nombre') in ('',reservado,'cancelar','cancelar pedido','cancelar mi pedido','carta','menu','pedido','pedir','hacer un pedido','quiero hacer un pedido','hacer otro pedido','carta interactiva','menu interactivo','pedir por chat') then raise exception 'Cada medio necesita un nombre válido de hasta 40 caracteres' using errcode='22023';end if;
  end loop;
  -- Avoid duplicates even if they differ only in capitalization or accents.
  select count(*),count(*) filter(where (x->>'activo')::boolean) into n,disponibles from jsonb_array_elements(lista) x;
  if n<>(select count(distinct x->>'id') from jsonb_array_elements(lista) x) or n<>(select count(distinct gestlok_chat_private.wai_normalizar(x->>'nombre')) from jsonb_array_elements(lista) x) then raise exception 'No repitas nombres ni identificadores en una modalidad' using errcode='22023';end if;
  if disponibles>5 then raise exception 'WhatsApp admite hasta 5 medios de pago activos por modalidad' using errcode='22023';end if;
  if disponibles=0 and ((modalidad='retiro' and retiro) or (modalidad='delivery' and delivery)) then raise exception 'Activá al menos un medio de pago en cada modalidad de entrega habilitada' using errcode='22023';end if;
  normalizado:=normalizado||jsonb_build_object(modalidad,coalesce((select jsonb_agg(jsonb_build_object('id',x->>'id','nombre',btrim(x->>'nombre'),'activo',(x->>'activo')::boolean) order by ord) from jsonb_array_elements(lista) with ordinality a(x,ord)),'[]'::jsonb));
 end loop;
 return normalizado;
end$$;
revoke all on function gestlok_chat_private.wai_pago_catalogo(gestlok_chat_private.sucursales,text),gestlok_chat_private.wai_pagos_ids(gestlok_chat_private.sucursales,text),gestlok_chat_private.wai_pago_nombre(gestlok_chat_private.sucursales,text,text),gestlok_chat_private.wai_pago_resolver(gestlok_chat_private.sucursales,text,text),gestlok_chat_private.wai_pagos_validar(jsonb,boolean,boolean) from public,anon,authenticated;

-- Patch only known fragments of the LIVE functions. Preserve prior fixes, permissions and version checks.
do $patch$
declare d text; f regprocedure; a text; b text; n text; 
begin
 f:='public.gestlok_chat_panel_config(uuid)'::regprocedure;d:=pg_get_functiondef(f);
 if strpos(d,'wai_medios_pago')=0 then
  a:=$s$'ia_activa', s.ia_activa, 'ia_nombre'$s$;
  b:=$s$'wai_medios_pago', jsonb_build_object('retiro',gestlok_chat_private.wai_pago_catalogo(s,'retiro'),'delivery',gestlok_chat_private.wai_pago_catalogo(s,'delivery')),
    'ia_activa', s.ia_activa, 'ia_nombre'$s$;
  if strpos(d,a)=0 then raise exception 'WAI payment config read changed';end if;execute replace(d,a,b);
 end if;

 f:='public.gestlok_chat_panel_config_guardar(uuid,jsonb,integer)'::regprocedure;d:=pg_get_functiondef(f);
 if strpos(d,'wai_medios_pago')=0 then
  a:='v_envio text[];';if strpos(d,a)=0 then raise exception 'WAI payment config declaration changed';end if;d:=replace(d,a,a||' v_wai jsonb;');
  a:='  -- Validar el cambio global antes del UPDATE para informar un error útil.';
  b:=$s$  if p_config ? 'wai_medios_pago' then
    if v_nivel is distinct from 'configurar' or gestlok_chat_private.wai_portal_nivel(p_sucursal) is distinct from 'configurar' then raise exception 'Solo usuarios autorizados de WAI pueden cambiar los medios de pago' using errcode='42501';end if;
    select * into s from gestlok_chat_private.sucursales where id=p_sucursal;
    v_wai:=gestlok_chat_private.wai_pagos_validar(p_config->'wai_medios_pago',coalesce((p_config->>'acepta_retiro')::boolean,s.acepta_retiro),coalesce((p_config->>'acepta_envio')::boolean,s.acepta_envio));
  end if;
$s$;
  if strpos(d,a)=0 then raise exception 'WAI payment config validator changed';end if;d:=replace(d,a,b||a);
  a:='    medios_pago = coalesce(v_medios, medios_pago),';
  if strpos(d,a)=0 then raise exception 'WAI payment config update changed';end if;d:=replace(d,a,a||chr(10)||'    wai_medios_pago=coalesce(v_wai,wai_medios_pago),');
  execute d;
 end if;

 -- Every availability/revalidation check uses the same local-specific IDs.
 foreach n in array array['gestlok_chat_private.wai_pedido_guiado(gestlok_chat_private.wai_pilotos,gestlok_chat_private.wai_mensajes)','gestlok_chat_private.wai_menu_recibir(gestlok_chat_private.wai_pilotos,gestlok_chat_private.wai_mensajes)','public.gestlok_chat_wai_pedido(uuid,uuid,text,uuid,text,integer,uuid)'] loop
  f:=n::regprocedure;d:=pg_get_functiondef(f);
  if strpos(d,'wai_pagos_ids(')=0 then
   a:=$s$case f->>'modalidad' when 'delivery' then s.medios_pago_envio else s.medios_pago_retiro end$s$;
   b:=$s$gestlok_chat_private.wai_pagos_ids(s,f->>'modalidad')$s$;
   if strpos(d,a)=0 then raise exception 'WAI payment validation changed in %',n;end if;d:=replace(d,a,b);
   if n like '%wai_pedido_guiado%' then
    a:=$s$pago=case when voto like 'pay_%' then substr(voto,5) else replace(n,' ','_') end;$s$;
    b:=$s$pago=case when left(voto,4)='pay_' then substr(voto,5) else gestlok_chat_private.wai_pago_resolver(s,f->>'modalidad',n) end;$s$;
    if strpos(d,a)=0 then raise exception 'WAI payment selection changed';end if;d:=replace(d,a,b);
    a:=$s$'estado','cotizacion','pago',pago,'subtotal'$s$;
    b:=$s$'estado','cotizacion','pago',pago,'pago_nombre',gestlok_chat_private.wai_pago_nombre(s,f->>'modalidad',pago),'subtotal'$s$;
    if strpos(d,a)=0 then raise exception 'WAI payment snapshot changed';end if;d:=replace(d,a,b);
    a:=$s$select coalesce(jsonb_agg(jsonb_build_object('id','pay_'||z,'label',case z when 'debito' then 'Débito' when 'credito' then 'Crédito' when 'mercado_pago' then 'Mercado Pago' else initcap(z) end)),'[]'::jsonb) into opts from unnest(pagos) z;$s$;
    b:=$s$select coalesce(jsonb_agg(jsonb_build_object('id','pay_'||z,'label',gestlok_chat_private.wai_pago_nombre(s,f->>'modalidad',z)) order by ord),'[]'::jsonb) into opts from unnest(pagos) with ordinality a_pago(z,ord);$s$;
    if strpos(d,a)=0 then raise exception 'WAI payment options changed';end if;d:=replace(d,a,b);
   end if;
   execute d;
  end if;
 end loop;

 f:='gestlok_chat_private.wai_carrito_mostrar(gestlok_chat_private.wai_pilotos,text,jsonb,boolean)'::regprocedure;d:=pg_get_functiondef(f);
 if strpos(d,'pago_nombre')=0 then
  a:=$s$replace(f->>'pago','_',' ')$s$;b:=$s$coalesce(f->>'pago_nombre',replace(f->>'pago','_',' '))$s$;
  if strpos(d,a)=0 then raise exception 'WAI payment summary changed';end if;execute replace(d,a,b);
 end if;
 f:='public.gestlok_chat_wai_menu(uuid)'::regprocedure;d:=pg_get_functiondef(f);
 if strpos(d,'wai_pagos_ids(')=0 then
  a:=$s$'pagos_retiro',s.medios_pago_retiro,$s$;
  if strpos(d,a)=0 then raise exception 'WAI menu payments changed';end if;d:=replace(d,a,$s$'pagos_retiro',gestlok_chat_private.wai_pagos_ids(s,'retiro'),$s$);
  a:=$s$'pagos_envio',s.medios_pago_envio,$s$;
  if strpos(d,a)=0 then raise exception 'WAI menu delivery payments changed';end if;d:=replace(d,a,$s$'pagos_envio',gestlok_chat_private.wai_pagos_ids(s,'delivery'),$s$);
  execute d;
 end if;

 -- New locals may inherit the enterprise template, but afterward edit their own copy.
 foreach n in array array['gestlok_chat_private.wai_capturar_plantilla(uuid,uuid)','gestlok_chat_private.wai_aplicar_plantilla_nueva()'] loop
  f:=n::regprocedure;d:=pg_get_functiondef(f);
  if strpos(d,'wai_medios_pago')=0 then
   a:=$s$'medios_pago_envio',s.medios_pago_envio,$s$;
   if strpos(d,a)=0 then raise exception 'WAI payment template changed';end if;d:=replace(d,a,a||$s$'wai_medios_pago',s.wai_medios_pago,$s$);
   if n like '%wai_aplicar_plantilla_nueva%' then
    a:='medios_pago_envio=c.medios_pago_envio,';
    if strpos(d,a)=0 then raise exception 'WAI payment template apply changed';end if;d:=replace(d,a,a||'wai_medios_pago=c.wai_medios_pago,');
   end if;
   execute d;
  end if;
 end loop;
end$patch$;
commit;
