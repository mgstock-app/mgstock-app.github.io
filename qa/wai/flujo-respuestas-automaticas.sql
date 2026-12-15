-- Solo Prueba/Testing. Todos los contactos, mensajes y la empresa futura
-- son sintéticos y se revierten en el mismo bloque; no se usa ningún conector.
do $qa$
declare
 a uuid;b uuid;c uuid;tn uuid:=gen_random_uuid();admin_id uuid;admin_email text;
 r jsonb; ver integer; cfg jsonb; baseb text; actual text;
 s record; modo integer; h uuid; p gestlok_chat_private.wai_pilotos; m uuid;
 ix integer:=0; tester text; expected text; fallo boolean;
 pred text:='¡Muchas gracias por tus lindas palabras! ❤️ Nos alegra mucho saber que tuviste una buena experiencia . ¡Te esperamos pronto!';
begin
 if (select count(*) from gestlok_chat_private.sucursales ss where ss.slug in ('mi-gusto-munro','mi-gusto-torcuato') and ss.tenant_id='7e570000-0000-4000-8000-00000000000a')<>2
 then raise exception 'Solo ejecutar en Prueba/Testing';end if;
 begin
  select id into strict a from gestlok_chat_private.sucursales where slug='mi-gusto-munro';
  select id into strict b from gestlok_chat_private.sucursales where slug='mi-gusto-torcuato';
  select x.user_id,u.email into strict admin_id,admin_email from gestlok_platform.admins x join auth.users u on u.id=x.user_id order by x.user_id limit 1;
  perform set_config('request.jwt.claim.sub',admin_id::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',admin_id,'email',admin_email,'role','authenticated')::text,true);
  -- El local de prueba sin habilitación recibe una fila de ensayo solo en esta transacción.
  insert into gestlok_chat_private.whatsapp_premium_habilitaciones(tenant_id,local_id,numero,habilitada,creada_por,actualizada_por)
   select ss.tenant_id,ss.local_id,'+12025550100',true,admin_id,admin_id from gestlok_chat_private.sucursales ss where ss.id=a
   and not exists(select 1 from gestlok_chat_private.whatsapp_premium_habilitaciones hb where hb.tenant_id=ss.tenant_id and hb.local_id=ss.local_id);
  baseb:=gestlok_chat_private.wai_respuesta_texto(b,'elogio');
  r:=public.gestlok_chat_wai_autogestion(a,'ver');ver:=(r->>'version')::int;
  if (select count(*) from jsonb_object_keys(r->'respuestas_default'))<>16 or r->'respuestas_default'->'elogio'->>'texto' is distinct from pred then raise exception 'Catálogo incompleto';end if;
  cfg:=r->'config';
  fallo:=false;
  begin
   perform public.gestlok_chat_wai_autogestion(a,'guardar',cfg||'{"respuestas_automaticas":{"local_cerrado":{"habilitado":true,"texto":"Sin horario"}}}',ver,null);
  exception when sqlstate '22023' then fallo:=true;end;
  if not fallo then raise exception 'Variable obligatoria no validada';end if;
  r:=public.gestlok_chat_wai_autogestion(a,'guardar',cfg||'{"respuestas_automaticas":{"elogio":{"habilitado":true,"texto":"Gracias, Munro QA"}}}',ver,null);
  if gestlok_chat_private.wai_respuesta_texto(a,'elogio') is distinct from 'Gracias, Munro QA' or gestlok_chat_private.wai_respuesta_texto(b,'elogio') is distinct from baseb then raise exception 'Guardado cruzado';end if;
  ver:=(r->>'version')::int;
  -- Permisos: un usuario no autorizado no puede leer ni guardar el editor.
  perform set_config('request.jwt.claim.sub',gen_random_uuid()::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',gen_random_uuid(),'role','authenticated')::text,true);
  fallo:=false;
  begin perform public.gestlok_chat_wai_autogestion(a,'ver'); exception when insufficient_privilege then fallo:=true;end;
  if not fallo then raise exception 'Lectura no autorizada';end if;
  fallo:=false;
  begin perform public.gestlok_chat_wai_autogestion(a,'guardar','{}',ver,null); exception when insufficient_privilege then fallo:=true;end;
  if not fallo then raise exception 'Guardado no autorizado';end if;
  perform set_config('request.jwt.claim.sub',admin_id::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',admin_id,'email',admin_email,'role','authenticated')::text,true);
  -- Empresa nueva de otro rubro, sin ninguna plantilla o configuración heredada de Mi Gusto.
  insert into gestlok_tenancy.tenants(id,code) values(tn,'wai-qa-futura-'||left(tn::text,8));
  insert into public.docs(tenant_id,col,id,data) values(tn,'locales','qa-local','{"nombre":"QA Reparaciones"}');
  insert into gestlok_chat_private.empresas(tenant_id,nombre_publico) values(tn,'QA Reparaciones') on conflict(tenant_id) do nothing;
  insert into gestlok_chat_private.sucursales(tenant_id,local_id,slug,nombre,activa,turnos_chat,dias_apertura) values(tn,'qa-local','wai-qa-futura-'||left(tn::text,8),'QA Reparaciones',true,'[{"inicio":"00:00","fin":"23:59"}]','{1,2,3,4,5,6,7}') returning id into c;
  insert into gestlok_chat_private.wai_atencion_config(sucursal_id,pregunta,opciones,agente_activo,pedidos,bienvenida_auto) values(c,'QA','[{"id":"humano","label":"Hablar con una persona"},{"id":"horario","label":"Horario"}]',true,true,false) on conflict(sucursal_id) do update set agente_activo=true,pedidos=true,bienvenida_auto=false;
  if gestlok_chat_private.wai_respuesta_texto(c,'elogio') is distinct from pred then raise exception 'Empresa futura no recibió predeterminado';end if;
  for modo in 1..2 loop
   if modo=2 then
    r:=public.gestlok_chat_wai_autogestion(a,'guardar',cfg||'{"respuestas_automaticas":{"elogio":{"habilitado":false,"texto":"Gracias, Munro QA"}}}',ver,null);
   end if;
   for s in select * from gestlok_chat_private.sucursales where id in(a,b,c) loop
    if s.id=b and baseb is null then continue;end if;
    expected:=case when s.id=a then case when modo=1 then 'Gracias, Munro QA' else null end when s.id=b then baseb else pred end;
    select id into h from gestlok_chat_private.whatsapp_premium_habilitaciones where tenant_id=s.tenant_id and local_id=s.local_id and habilitada limit 1;
    if h is null then
     insert into gestlok_chat_private.whatsapp_premium_habilitaciones(tenant_id,local_id,numero,habilitada,creada_por,actualizada_por) values(s.tenant_id,s.local_id,'+12025550101',true,admin_id,admin_id) returning id into h;
    end if;
    update gestlok_chat_private.wai_atencion_config set agente_activo=true,pedidos=true,bienvenida_auto=false where sucursal_id=s.id;
    ix:=ix+1;tester:='+1202555'||lpad((100+ix)::text,4,'0');
    insert into gestlok_chat_private.wai_pilotos(habilitacion_id,sucursal_id,tester,vence_at,creado_por) values(h,s.id,tester,now()+interval '1 hour',admin_id) returning * into p;
    insert into gestlok_chat_private.wai_mensajes(piloto_id,direccion,texto,estado,evento,jid) values(p.id,'entrada','Excelente atención del equipo','recibido','QA-automaticas',substring(tester from 2)||'@s.whatsapp.net') returning id into m;
    perform gestlok_chat_private.wai_ciclo_entrada(p,m);
    perform gestlok_chat_private.wai_agente_tick(p);perform gestlok_chat_private.wai_agente_tick(p);
    if not exists(select 1 from gestlok_chat_private.wai_mensajes where id=m and agente_procesado_at is not null) then raise exception 'Entrada sintética no procesada';end if;
    if (select count(*) from gestlok_chat_private.wai_mensajes where piloto_id=p.id and direccion='salida')<>(case when expected is null then 0 else 1 end) then raise exception 'Respuesta desactivada, duplicada o ausente en local de prueba';end if;
    if expected is not null and not exists(select 1 from gestlok_chat_private.wai_mensajes where piloto_id=p.id and direccion='salida' and evento='agente:'||m||':elogio' and texto=expected and interaccion is null and imagen_url is null) then raise exception 'Respuesta incorrecta o menú inesperado';end if;
    if exists(select 1 from gestlok_chat_private.wai_atencion_hilos where hilo_id=gestlok_chat_private.wai_hilo(p) and (manual or pendiente or ficha is not null or modalidad is not null or pedido_solicitado_at is not null)) then raise exception 'Elogio alteró el pedido';end if;
   end loop;
  end loop;
  if gestlok_chat_private.wai_respuesta_texto(b,'elogio') is distinct from baseb or gestlok_chat_private.wai_respuesta_texto(c,'elogio') is distinct from pred then raise exception 'Desactivar afectó otra sucursal o empresa';end if;
  raise exception using errcode='ZX081',message='QA respuestas automáticas OK; revertir';
 exception when sqlstate 'ZX081' then null;end;
end$qa$;
select 'OK: catálogo, guardado versionado, variables, permisos, configuración independiente, elogios de empresa futura y desactivación sin menú. Cambios sintéticos revertidos.' resultado;
