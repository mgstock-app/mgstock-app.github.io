-- Ejecutar exclusivamente en el entorno de ensayo de Mi Gusto. No genera mensajes.
begin;
do $qa$
declare m uuid; t uuid; u uuid; a jsonb; b jsonb; 
begin
 select id into m from gestlok_chat_private.sucursales where local_id='munro' and nombre='Munro';
 select id into t from gestlok_chat_private.sucursales where local_id='torcuato' and nombre='Don Torcuato';
 select id into u from auth.users limit 1;
 if m is null or t is null or u is null then raise exception 'Faltan datos de prueba';end if;
 update gestlok_chat_private.wai_atencion_config set agente_activo=false,seguimiento_min=19 where sucursal_id=t;
 update gestlok_chat_private.wai_atencion_config set agente_activo=true,seguimiento_min=7 where sucursal_id=m;
 a=gestlok_chat_private.wai_atencion_ajustes(m);b=gestlok_chat_private.wai_atencion_ajustes(t);
 if a is distinct from b or a->>'seguimiento_min' is distinct from '7' or a->>'agente_activo' is distinct from 'true' then raise exception 'Atención no compartida';end if;
 if not exists(select 1 from gestlok_chat_private.wai_atencion_config where sucursal_id=t and seguimiento_min=19 and not agente_activo) then raise exception 'Cambió fila local';end if;
 insert into gestlok_chat_private.wai_mensajes_pedido_config(sucursal_id,plantilla,actualizado_por) values(m,'QA modelo {{enlace}}',u),(t,'QA local {{enlace}}',u) on conflict(sucursal_id) do update set plantilla=excluded.plantilla,actualizado_por=excluded.actualizado_por;
 if gestlok_chat_private.wai_mensaje_pedido_render(m,'https://example.com/m') is distinct from 'QA modelo https://example.com/m' or gestlok_chat_private.wai_mensaje_pedido_render(t,'https://example.com/t') is distinct from 'QA modelo https://example.com/t' then raise exception 'Plantilla compartida o enlace local incorrecto';end if;
 if not exists(select 1 from gestlok_chat_private.wai_mensajes_pedido_config where sucursal_id=t and plantilla='QA local {{enlace}}') then raise exception 'Se sobrescribió plantilla local';end if;
 begin
 perform gestlok_chat_private.wai_franquicia_editar(t);
 raise exception 'Se permitió editar al seguidor';
 exception when insufficient_privilege then null;
 end;
 perform gestlok_chat_private.wai_franquicia_editar(m);
end $qa$;
rollback;
select 'OK: asistente compartido, plantilla compartida, enlace propio, edición bloqueada, filas independientes, rollback' resultado;
