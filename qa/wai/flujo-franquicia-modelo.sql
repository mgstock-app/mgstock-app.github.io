-- Ejecutar exclusivamente en Prueba/Testing, todo cambio de datos se revierte.
do $qa$
declare a gestlok_chat_private.sucursales; b gestlok_chat_private.sucursales; c uuid; other uuid; tn uuid:=gen_random_uuid(); affiliate uuid:=gen_random_uuid();
 p uuid; cp uuid; n text; precio0 numeric; stock boolean; r jsonb; v integer; d jsonb; mensaje text;
 admin_id uuid; admin_email text; antes text; fallo boolean; h uuid;
begin
 select * into strict a from gestlok_chat_private.sucursales where slug='mi-gusto-munro' and tenant_id='7e570000-0000-4000-8000-00000000000a';
 select * into strict b from gestlok_chat_private.sucursales where slug='mi-gusto-torcuato' and tenant_id=a.tenant_id;
 if gestlok_chat_private.wai_franquicia_fuente(a.id) is distinct from a.id or gestlok_chat_private.wai_franquicia_fuente(b.id) is distinct from a.id then raise exception 'Modelo no configurado';end if;
 begin
  select md5(jsonb_build_object('horario',s.horario,'dias',s.dias_apertura,'turnos',s.turnos_chat,'direccion',s.direccion,'wa',s.whatsapp_local,'reseña',s.mensajes->'resena_url','pedido',(select e.url from gestlok_chat_private.wai_enlaces_pedidos e where e.sucursal_id=s.id),'canal',(select e.url from gestlok_chat_private.wai_canal_config e where e.sucursal_id=s.id))::text) into antes from gestlok_chat_private.sucursales s where s.id=b.id;
  select x.id,x.nombre,x.precio into strict p,n,precio0 from gestlok_chat_private.productos x where x.sucursal_id=a.id and x.activo order by x.id limit 1;
  select x.id,x.disponible into strict cp,stock from gestlok_chat_private.productos x where x.sucursal_id=b.id and x.nombre=n;
  update gestlok_chat_private.productos set disponible=not stock where id=cp;
  update gestlok_chat_private.productos set precio=precio0+1 where id=p;
  perform gestlok_chat_private.wai_franquicia_sync(a.id);
  if not exists(select 1 from gestlok_chat_private.productos x where x.id=cp and x.precio=precio0+1 and x.disponible=not stock) then raise exception 'Precio o disponibilidad incorrectos';end if;
  if exists(select 1 from gestlok_chat_private.wai_carta_paginas x join gestlok_chat_private.wai_carta_paginas y on y.clave=x.clave and y.sucursal_id=b.id where x.sucursal_id=a.id and (x.titulo,x.imagen_url,x.orden,x.productos_nombres,x.activa) is distinct from (y.titulo,y.imagen_url,y.orden,y.productos_nombres,y.activa)) then raise exception 'Cartas diferentes';end if;
  if exists(select 1 from gestlok_chat_private.wai_carta_paginas x where x.sucursal_id=a.id and x.activa and x.imagen_url<>'' and not gestlok_chat_private.wai_imagen_permitida(b.id,x.imagen_url)) then raise exception 'Foto del modelo no autorizada en franquicia';end if;
  select user_id,u.email into strict admin_id,admin_email from gestlok_platform.admins ad join auth.users u on u.id=ad.user_id order by user_id limit 1;
  perform set_config('request.jwt.claim.sub',admin_id::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',admin_id,'email',admin_email,'role','authenticated')::text,true);
  insert into gestlok_chat_private.whatsapp_premium_habilitaciones(tenant_id,local_id,numero,habilitada,creada_por,actualizada_por)
   select a.tenant_id,a.local_id,'+12025550100',true,admin_id,admin_id where not exists(select 1 from gestlok_chat_private.whatsapp_premium_habilitaciones e where e.tenant_id=a.tenant_id and e.local_id=a.local_id);
  r:=public.gestlok_chat_wai_autogestion(a.id,'ver');v:=(r->>'version')::int;d:=r->'config';
  r:=public.gestlok_chat_wai_autogestion(a.id,'guardar',d||'{"respuestas_automaticas":{"elogio":{"habilitado":true,"texto":"Gracias QA franquicia"}}}',v,null);
  if gestlok_chat_private.wai_respuesta_texto(b.id,'elogio') is distinct from 'Gracias QA franquicia' then raise exception 'Respuesta no heredada';end if;
  r:=public.gestlok_chat_wai_autogestion(b.id,'ver');v:=(r->>'version')::int;d:=r->'config';
  fallo=false;begin perform public.gestlok_chat_wai_autogestion(b.id,'guardar',d||'{"respuestas_automaticas":{}}',v,null);exception when insufficient_privilege then fallo=true;end;
  if not fallo then raise exception 'Local no modelo editó mensajes';end if;
  r:=public.gestlok_chat_wai_autogestion(b.id,'guardar',d||'{"cierres":["2027-01-01"]}',v,null);
  if gestlok_chat_private.wai_autog_config(b.id)->'cierres' is distinct from '["2027-01-01"]'::jsonb or gestlok_chat_private.wai_autog_config(a.id)->'cierres'='["2027-01-01"]'::jsonb then raise exception 'Cierres no locales';end if;
  fallo=false;begin perform public.gestlok_chat_wai_precios(a.id,'preparar',jsonb_build_object('tipo','producto','id',p,'precio',precio0+2,'alcance','local'));exception when insufficient_privilege then fallo=true;end;
  if not fallo then raise exception 'Precio individual permitido';end if;
  fallo=false;begin perform public.gestlok_chat_wai_carta_editor(b.id,'{}');exception when insufficient_privilege then fallo=true;end;
  if not fallo then raise exception 'Carta editable fuera del modelo';end if;
  if antes is distinct from (select md5(jsonb_build_object('horario',s.horario,'dias',s.dias_apertura,'turnos',s.turnos_chat,'direccion',s.direccion,'wa',s.whatsapp_local,'reseña',s.mensajes->'resena_url','pedido',(select e.url from gestlok_chat_private.wai_enlaces_pedidos e where e.sucursal_id=s.id),'canal',(select e.url from gestlok_chat_private.wai_canal_config e where e.sucursal_id=s.id))::text) from gestlok_chat_private.sucursales s where s.id=b.id) then raise exception 'Identidad local alterada';end if;
  insert into public.docs(tenant_id,col,id,data) values(a.tenant_id,'locales','wai-franquicia-qa-futuro','{"nombre":"QA futura"}');
  insert into gestlok_chat_private.sucursales(tenant_id,local_id,slug,nombre,horario,turnos_chat,dias_apertura) values(a.tenant_id,'wai-franquicia-qa-futuro','wai-franquicia-qa-futuro','QA futura','Horario QA','[{"inicio":"10:00","fin":"12:00"}]','{1}') returning id into c;
  if gestlok_chat_private.wai_franquicia_fuente(c) is distinct from a.id or gestlok_chat_private.wai_respuesta_texto(c,'elogio') is distinct from 'Gracias QA franquicia' or not exists(select 1 from gestlok_chat_private.productos x where x.sucursal_id=c and x.nombre=n and x.precio=precio0+1) or not exists(select 1 from gestlok_chat_private.sucursales x where x.id=c and x.horario='Horario QA' and x.dias_apertura='{1}') then raise exception 'Nueva sucursal no heredó o perdió horario';end if;
  insert into gestlok_tenancy.tenants(id,code) values(tn,'qa-franquicia-otra-'||left(tn::text,8));
  insert into gestlok_chat_private.empresas(tenant_id,nombre_publico) values(tn,'QA otra empresa');
  insert into public.docs(tenant_id,col,id,data) values(tn,'locales','qa-otra-local','{"nombre":"QA otra"}');
  insert into gestlok_chat_private.sucursales(tenant_id,local_id,slug,nombre) values(tn,'qa-otra-local','qa-franquicia-otra-'||left(tn::text,8),'QA otra') returning id into other;
  if gestlok_chat_private.wai_franquicia_fuente(other) is not null or gestlok_chat_private.wai_respuesta_texto(other,'elogio')='Gracias QA franquicia' or exists(select 1 from gestlok_chat_private.productos where sucursal_id=other) then raise exception 'Fuga multiempresa';end if;
  raise exception using errcode='ZX082',message='QA OK; revertir';
 exception when sqlstate 'ZX082' then null;end;
end$qa$;
select 'OK: catálogo y precio común, foto compartida, stock local, respuestas de modelo, cierre local, identidad intacta, permisos, nueva sucursal e aislamiento de otra empresa. Todo revertido.' resultado;