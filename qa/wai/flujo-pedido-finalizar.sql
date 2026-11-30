-- QA del cierre del pedido WAI: ÚNICAMENTE en Prueba/Testing. Todo se revierte.
-- Aceptado → Listo (aviso + reseña, cierra la atención del cliente) → Finalizar (sin aviso) → posventa 4 h.
do $qa$
declare key text:=repeat('b',64); rev uuid; job jsonb; admin_id uuid; admin_email text; s uuid; h uuid; p gestlok_chat_private.wai_pilotos; o gestlok_chat_private.wai_pedidos; o2 gestlok_chat_private.wai_pedidos;
 jid text; celular text; msg uuid; n_antes int; fallo boolean; preg text;
begin
 if (select count(*) from gestlok_chat_private.sucursales x join gestlok_chat_private.empresas e on e.tenant_id=x.tenant_id where x.slug in ('mi-gusto-munro','mi-gusto-torcuato') and lower(e.nombre_publico)='mi gusto (prueba)')<>2 then raise exception 'Solo ejecutar en Prueba/Testing';end if;
 begin
 s:=(select id from gestlok_chat_private.sucursales where slug='mi-gusto-torcuato');
 select hb.id into strict h from gestlok_chat_private.whatsapp_premium_habilitaciones hb join gestlok_chat_private.sucursales x on x.tenant_id=hb.tenant_id and x.local_id=hb.local_id where x.id=s and hb.habilitada;
 celular:='+1202555'||lpad((floor(random()*9000)+1000)::int::text,4,'0'); jid:=substring(celular from 2)||'@s.whatsapp.net';
 select a.user_id,au.email into strict admin_id,admin_email from gestlok_platform.admins a join auth.users au on au.id=a.user_id order by au.id limit 1;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',admin_id,'email',admin_email,'role','authenticated')::text,true);
 update gestlok_chat_private.wai_sesiones set clave_hash=encode(sha256(convert_to(key,'UTF8')),'hex'),estado='conectado',senal_at=now(),imagenes_at=now(),opciones_at=now(),salsas_at=now(),multi_at=now(),solicitada_at=now()-interval '1 minute',wa_verificada_at=now() where habilitacion_id=h;
 insert into gestlok_chat_private.wai_pilotos(habilitacion_id,sucursal_id,tester,creado_por,entrada_automatica) values(h,s,celular,admin_id,false) returning * into p;
 update gestlok_chat_private.sucursales set turnos_chat='[]',acepta_retiro=true,acepta_envio=true where id=s;
 update gestlok_chat_private.wai_atencion_config set agente_activo=true,pedidos=true,bienvenida_auto=false where sucursal_id=s;
 select revision into rev from gestlok_chat_private.wai_sesiones where habilitacion_id=h;
 perform public.gestlok_chat_wai_piloto_motor(h,key,rev,'control',p.id,null,null,null,null,'opciones_imagen_v2');
 perform public.gestlok_chat_wai_piloto_motor(h,key,rev,'recibir',p.id,jid,'qa-hola','Hola');
 insert into gestlok_chat_private.wai_pedidos(hilo_id,piloto_id,modalidad,demora_min,revision_evento,ciclo_id,ficha,resena_enlace)
  values(gestlok_chat_private.wai_hilo(p),p.id,'retiro',20,gen_random_uuid(),(select ciclo_id from gestlok_chat_private.wai_atencion_hilos where hilo_id=gestlok_chat_private.wai_hilo(p)),'{"estado":"confirmado"}','https://g.page/r/CZKKTkNsZpoiEBM/review') returning * into o;
 if o.estado<>'preparacion' then raise exception 'F00 estado inicial %',o.estado;end if;
 fallo:=false;begin perform public.gestlok_chat_wai_pedido(s,p.id,'entregar',o.id,null,2,gen_random_uuid());exception when others then fallo:=true;end;
 if not fallo then raise exception 'F01 Se finalizó sin avisar listo';end if;
 if public.gestlok_chat_wai_pedido(s,p.id,'listo',o.id,null,2,gen_random_uuid()) is not true then raise exception 'F02 listo';end if;
 select id into msg from gestlok_chat_private.wai_mensajes where piloto_id=p.id and evento='pedido:'||o.id||':listo';
 if msg is null then raise exception 'F03 sin aviso de listo';end if;
 update gestlok_chat_private.wai_mensajes set cancelada_at=clock_timestamp() where piloto_id=p.id and estado='pendiente' and id<>msg;
 update gestlok_chat_private.wai_mensajes set creado_at=clock_timestamp()-interval '6 seconds' where piloto_id=p.id;
 job:=public.gestlok_chat_wai_piloto_motor(h,key,rev,'tomar',p.id,null,null,'siguiente_v2',null,'opciones_imagen_v2');
 if job->>'id' is distinct from msg::text then raise exception 'F04 tomar listo: %',job;end if;
 perform public.gestlok_chat_wai_piloto_motor(h,key,rev,'resultado',p.id,jid,'qa-listo',null,msg,'aceptado');
 select id into msg from gestlok_chat_private.wai_mensajes where piloto_id=p.id and evento='pedido:'||o.id||':resena';
 if msg is null then raise exception 'F05 sin invitación a reseña tras listo';end if;
 if (select atencion_finalizada_at from gestlok_chat_private.wai_pedidos where id=o.id) is not null then raise exception 'F06 cerró antes de enviar la reseña';end if;
 update gestlok_chat_private.wai_mensajes set creado_at=clock_timestamp()-interval '6 seconds' where id=msg;
 job:=public.gestlok_chat_wai_piloto_motor(h,key,rev,'tomar',p.id,null,null,'siguiente_v2',null,'opciones_imagen_v2');
 if job->>'id' is distinct from msg::text then raise exception 'F07 tomar reseña: %',job;end if;
 perform public.gestlok_chat_wai_piloto_motor(h,key,rev,'resultado',p.id,jid,'qa-resena',null,msg,'aceptado');
 select * into o2 from gestlok_chat_private.wai_pedidos where id=o.id;
 if o2.atencion_finalizada_at is null or o2.estado<>'listo' then raise exception 'F08 tras la reseña: estado % fin %',o2.estado,o2.atencion_finalizada_at;end if;
 select count(*) into n_antes from gestlok_chat_private.wai_mensajes where piloto_id=p.id and direccion='salida';
 if public.gestlok_chat_wai_pedido(s,p.id,'entregar',o.id,null,2,gen_random_uuid()) is not true then raise exception 'F09 entregar';end if;
 if (select estado from gestlok_chat_private.wai_pedidos where id=o.id)<>'entregado' then raise exception 'F10 no quedó entregado';end if;
 if (select count(*) from gestlok_chat_private.wai_mensajes where piloto_id=p.id and direccion='salida')<>n_antes then raise exception 'F11 Finalizar envió un mensaje';end if;
 if public.gestlok_chat_wai_pedido(s,p.id,'entregar',o.id,null,2,gen_random_uuid()) is not true then raise exception 'F12 no idempotente';end if;
 update gestlok_chat_private.wai_mensajes set cancelada_at=clock_timestamp() where piloto_id=p.id and estado='pendiente';
 perform public.gestlok_chat_wai_piloto_motor(h,key,rev,'recibir',p.id,jid,'qa-hola-2','Hola');
 select interaccion->>'pregunta' into preg from gestlok_chat_private.wai_mensajes where piloto_id=p.id and direccion='salida' and interaccion is not null order by creado_at desc limit 1;
 if preg is distinct from (gestlok_chat_private.wai_autog_menu(s,'regreso')->>'pregunta') then raise exception 'F13 posventa: %',preg;end if;
 raise exception using errcode='ZX001',message='ok';
 exception when sqlstate 'ZX001' then null;end;
end $qa$;
select 'QA cierre del pedido: listo con reseña, finalizar sin aviso y posventa de 4 h; todo revertido' resultado;
