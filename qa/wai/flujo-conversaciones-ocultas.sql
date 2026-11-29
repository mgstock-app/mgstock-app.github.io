-- ONLY against the isolated Prueba/Testing database.
-- Archivar/eliminar conversaciones de la bandeja (#675): permisos, aislamiento entre sucursales,
-- protección de pedidos/reclamos, conservación del historial y reaparición ante un mensaje nuevo.
-- Datos ficticios; todo se revierte antes de terminar. No se encola ni envía nada a WhatsApp.
do $test$
declare
 s gestlok_chat_private.sucursales%rowtype; otra uuid; p gestlok_chat_private.wai_pilotos%rowtype;
 u uuid; h uuid; ci uuid; o uuid; v jsonb; msgs int; peds int; tester text;
 function_ok boolean;
begin
 if not exists(select 1 from gestlok_chat_private.wai_piloto_entorno where id and habilitado) then raise exception 'Solo entorno de ensayo';end if;
 select a.user_id into u from gestlok_platform.admins a order by a.user_id limit 1;
 if u is null then raise exception 'No hay administradora de ensayo';end if;
 if (select count(*) from gestlok_chat_private.sucursales where slug in ('mi-gusto-munro','mi-gusto-torcuato'))<>2 then raise exception 'Faltan las dos sucursales';end if;
 for s in select * from gestlok_chat_private.sucursales where slug in ('mi-gusto-munro','mi-gusto-torcuato') order by slug loop
 begin
  perform set_config('request.jwt.claim.sub',u::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',u,'email',(select email from auth.users where id=u),'role','authenticated')::text,true);
  select id into otra from gestlok_chat_private.sucursales where slug in ('mi-gusto-munro','mi-gusto-torcuato') and id<>s.id;
  tester=case s.slug when 'mi-gusto-munro' then '+5491100000081' else '+5491100000082' end;
  select id into h from gestlok_chat_private.whatsapp_premium_habilitaciones where tenant_id=s.tenant_id and local_id=s.local_id order by creada_at limit 1;
  if h is null then
   insert into gestlok_chat_private.whatsapp_premium_habilitaciones(tenant_id,local_id,numero,creada_por,actualizada_por)
   values(s.tenant_id,s.local_id,case s.slug when 'mi-gusto-munro' then '+5491100000083' else '+5491100000084' end,u,u) returning id into h;
  end if;
  insert into gestlok_chat_private.wai_pilotos(habilitacion_id,sucursal_id,tester,creado_por,vence_at)
  values(h,s.id,tester,u,now()+interval '20 minutes') returning * into p;
  insert into gestlok_chat_private.wai_ciclos(hilo_id) values(p.id) returning id into ci;
  insert into gestlok_chat_private.wai_atencion_hilos(hilo_id,ciclo_id) values(p.id,ci);
  insert into gestlok_chat_private.wai_mensajes(piloto_id,direccion,texto,estado,evento,ciclo_id,creado_at)
  values(p.id,'entrada','Hola (QA ficticio)','recibido','qa-ocultar-1',ci,now()-interval '1 minute');
  insert into gestlok_chat_private.wai_pedidos(hilo_id,piloto_id,modalidad,estado,demora_min,revision_evento,ciclo_id)
  values(p.id,p.id,'retiro','preparacion',15,gen_random_uuid(),ci) returning id into o;
  select count(*) into msgs from gestlok_chat_private.wai_mensajes where piloto_id=p.id;
  select count(*) into peds from gestlok_chat_private.wai_pedidos where hilo_id=p.id;

  -- 1) Pedido activo: no se puede ocultar.
  begin perform public.gestlok_chat_wai_conversacion(s.id,p.id,'archivar');raise exception using errcode='ZX003',message='Ocultó un pedido activo';
  exception when raise_exception then if sqlerrm not like 'Finalizá%' then raise;end if;end;
  -- 2) Aislamiento: la otra sucursal no ve ni modifica esta conversación.
  -- (sin permiso en la otra sucursal o conversación inexistente allí: ambos son rechazos válidos)
  begin perform public.gestlok_chat_wai_conversacion(otra,p.id,'eliminar');raise exception using errcode='ZX003',message='Cruzó sucursales';
  exception when raise_exception then if sqlerrm not like 'Conversación no disponible%' then raise;end if;
   when insufficient_privilege then null;end;
  -- 3) Reclamo sin resolver: tampoco.
  update gestlok_chat_private.wai_pedidos set estado='entregado',valoracion='problema' where id=o;
  begin perform public.gestlok_chat_wai_conversacion(s.id,p.id,'eliminar');raise exception using errcode='ZX003',message='Ocultó un reclamo';
  exception when raise_exception then if sqlerrm not like 'Finalizá%' then raise;end if;end;
  update gestlok_chat_private.wai_pedidos set resuelto_at=now() where id=o;
  -- 4) Archivar, desarchivar y eliminar con historial intacto.
  if public.gestlok_chat_wai_conversacion(s.id,p.id,'archivar') is not true then raise exception 'No archivó';end if;
  select c into v from jsonb_array_elements(public.gestlok_chat_wai_bandeja(s.id)->'chats') c where c->>'id'=p.id::text;
  if v->>'visibilidad' is distinct from 'archivada' then raise exception 'La bandeja no marca archivada: %',v->>'visibilidad';end if;
  if public.gestlok_chat_wai_conversacion(s.id,p.id,'restaurar') is not true then raise exception 'No restauró';end if;
  select c into v from jsonb_array_elements(public.gestlok_chat_wai_bandeja(s.id)->'chats') c where c->>'id'=p.id::text;
  if v->>'visibilidad' is not null then raise exception 'Sigue oculta después de restaurar';end if;
  if public.gestlok_chat_wai_conversacion(s.id,p.id,'eliminar') is not true then raise exception 'No eliminó';end if;
  select c into v from jsonb_array_elements(public.gestlok_chat_wai_bandeja(s.id)->'chats') c where c->>'id'=p.id::text;
  if v->>'visibilidad' is distinct from 'eliminada' then raise exception 'La bandeja no marca eliminada';end if;
  if (select count(*) from gestlok_chat_private.wai_mensajes where piloto_id=p.id)<>msgs
   or (select count(*) from gestlok_chat_private.wai_pedidos where hilo_id=p.id)<>peds then raise exception 'Se perdió historial o pedidos';end if;
  if jsonb_array_length(v->'pedidos')<>1 or jsonb_array_length(v->'mensajes')<msgs then raise exception 'La bandeja no conserva el historial';end if;
  -- 5) La otra sucursal no recibe la conversación en su bandeja.
  begin
   if exists(select 1 from jsonb_array_elements(public.gestlok_chat_wai_bandeja(otra)->'chats') c where c->>'id'=p.id::text) then raise exception 'Fuga entre sucursales';end if;
  exception when insufficient_privilege then null;end;
  -- 6) Un mensaje nuevo del cliente vuelve a mostrarla.
  insert into gestlok_chat_private.wai_mensajes(piloto_id,direccion,texto,estado,evento,ciclo_id,creado_at)
  values(p.id,'entrada','Hola de nuevo (QA ficticio)','recibido','qa-ocultar-2',ci,clock_timestamp()+interval '1 second');
  select c into v from jsonb_array_elements(public.gestlok_chat_wai_bandeja(s.id)->'chats') c where c->>'id'=p.id::text;
  if v->>'visibilidad' is not null then raise exception 'No reapareció ante el mensaje nuevo';end if;
  -- 7) Sin sesión o sin permiso sobre la sucursal: rechazado.
  perform set_config('request.jwt.claim.sub',gen_random_uuid()::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',gen_random_uuid(),'role','authenticated')::text,true);
  begin perform public.gestlok_chat_wai_conversacion(s.id,p.id,'archivar');raise exception using errcode='ZX003',message='Usuario ajeno ocultó';
  exception when insufficient_privilege then null;end;
  raise exception using errcode='ZX001',message='Rollback de fixture exitoso';
 exception when sqlstate 'ZX001' then raise notice '%: ocultar, restaurar, aislamiento, protección y reaparición OK (revertido)',s.slug;end;
 end loop;
end
$test$;
select 'Conversaciones ocultas: flujo ficticio completado y revertido en ambas sucursales' as resultado;
