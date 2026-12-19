-- Only Prueba/Testing, synthetic US reserved 555-01xx numbers and rolled-back session.
do $qa$
declare s gestlok_chat_private.sucursales; other_id uuid; u uuid; email text; hab uuid; inst uuid:=gen_random_uuid(); rev uuid:=gen_random_uuid(); k text:=repeat('a',64); ev uuid:=gen_random_uuid(); response jsonb; duplicate jsonb; job jsonb; pilot uuid; msg uuid; x int;
begin
 select ss.* into strict s from gestlok_chat_private.sucursales ss join gestlok_chat_private.empresas e on e.tenant_id=ss.tenant_id where ss.slug='mi-gusto-munro' and lower(e.nombre_publico)='mi gusto (prueba)';
 select ss.id into strict other_id from gestlok_chat_private.sucursales ss where ss.tenant_id=s.tenant_id and ss.slug='mi-gusto-torcuato';
 select a.user_id,au.email into strict u,email from gestlok_platform.admins a join auth.users au on au.id=a.user_id where au.email_confirmed_at is not null limit 1;
 if exists(select 1 from gestlok_chat_private.whatsapp_premium_habilitaciones where tenant_id=s.tenant_id and local_id=s.local_id and habilitada) then raise exception 'QA: la línea debe estar desconectada y sin habilitación activa';end if;
 begin
  perform set_config('request.jwt.claim.sub',u::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',u,'email',email,'role','authenticated')::text,true);
  if gestlok_chat_private.wai_portal_nivel(s.id) is not null then raise exception 'QA requiere línea ficticia';end if;
  insert into gestlok_chat_private.whatsapp_premium_habilitaciones(tenant_id,local_id,numero,habilitada,creada_por,actualizada_por)
   values(s.tenant_id,s.local_id,'+12025550100',true,u,u) returning id into hab;
  insert into gestlok_chat_private.wai_recepcion_prueba(habilitacion_id,activo,actualizado_por) values(hab,true,u);
  insert into gestlok_chat_private.wai_servidor_central(id,clave_hash,creado_por,instancia,senal_at,vence_at) values(true,encode(sha256(convert_to(k,'UTF8')),'hex'),u,inst,now(),now()+interval '5 minutes')
   on conflict(id) do update set instancia=excluded.instancia,senal_at=excluded.senal_at,vence_at=excluded.vence_at;
  insert into gestlok_chat_private.wai_sesiones(habilitacion_id,clave_hash,revision,estado,senal_at,wa_verificada_at,central_instancia)
   values(hab,encode(sha256(convert_to(k,'UTF8')),'hex'),rev,'conectado',now(),now(),inst);
  if not gestlok_chat_private.wai_recepcion_activa(hab) then raise exception 'QA: línea ficticia inactiva';end if;
  if gestlok_chat_private.wai_portal_nivel(s.id) is null then raise exception 'QA: operador no autorizado';end if;
  begin perform public.gestlok_chat_wai_nuevo_chat(s.id,'+12025550123','QA',ev,false);raise exception 'Aceptó sin consentimiento';exception when invalid_parameter_value then null;end;
  begin perform public.gestlok_chat_wai_nuevo_chat(s.id,'123','QA',ev,true);raise exception 'Aceptó número inválido';exception when invalid_parameter_value then null;end;
  begin perform public.gestlok_chat_wai_nuevo_chat(s.id,'+12025550100','QA',ev,true);raise exception 'Aceptó número propio';exception when invalid_parameter_value then null;end;
  begin perform public.gestlok_chat_wai_nuevo_chat(other_id,'+12025550123','QA',ev,true);raise exception 'Aceptó otra sucursal';exception when invalid_parameter_value then null;end;
  insert into gestlok_chat_private.whatsapp_excluidos(tenant_id,sucursal_id,numero,clave,creado_por) values(s.tenant_id,s.id,'+12025550126',gestlok_chat_private.whatsapp_exclusion_key('+12025550126'),u);
  begin perform public.gestlok_chat_wai_nuevo_chat(s.id,'+12025550126','QA',gen_random_uuid(),true);raise exception 'Aceptó número excluido';exception when invalid_parameter_value then null;end;
  response=public.gestlok_chat_wai_nuevo_chat(s.id,'+12025550123','QA - pedido autorizado',ev,true);
  pilot=(response->>'hilo')::uuid;msg=(response->>'mensaje')::uuid;
  duplicate=public.gestlok_chat_wai_nuevo_chat(s.id,'+12025550123','QA - pedido autorizado',ev,true);
  if duplicate<>response then raise exception 'No idempotente';end if;
  begin perform public.gestlok_chat_wai_nuevo_chat(s.id,'+12025550123','Otro texto',gen_random_uuid(),true);raise exception 'Aceptó conversación duplicada';exception when invalid_parameter_value then null;end;
  if exists(select 1 from gestlok_chat_private.wai_mensajes where piloto_id=pilot and direccion='entrada') then raise exception 'Entrada falsa';end if;
  begin perform public.gestlok_chat_wai_bandeja(s.id,'responder',pilot,'No debe salir',gen_random_uuid()::text);raise exception 'Respondió sin entrada';exception when invalid_parameter_value then null;end;
  job=public.gestlok_chat_wai_piloto_motor(hab,k,rev,'tomar',pilot,null,null,'siguiente_v2',null,'opciones_imagen_v2');
  if job->>'id' is distinct from msg::text or job->>'jid' is distinct from '12025550123@s.whatsapp.net' or job->>'texto' is distinct from 'QA - pedido autorizado' then raise exception 'No se reservó la ruta exacta';end if;
  if public.gestlok_chat_wai_piloto_motor(hab,k,rev,'tomar',pilot,null,null,'siguiente_v2',null,'opciones_imagen_v2') is not null then raise exception 'Doble reserva';end if;
  response=public.gestlok_chat_wai_nuevo_chat(s.id,'+12025550124','QA - vencido',gen_random_uuid(),true);
  update gestlok_chat_private.wai_inicio_manual set consentimiento_at=now()-interval '16 minutes' where mensaje_id=(response->>'mensaje')::uuid;
  if public.gestlok_chat_wai_piloto_motor(hab,k,rev,'tomar',(response->>'hilo')::uuid,null,null,'siguiente_v2',null,'opciones_imagen_v2') is not null then raise exception 'Envió fuera de plazo';end if;
  if not exists(select 1 from gestlok_chat_private.wai_mensajes where id=(response->>'mensaje')::uuid and cancelada_at is not null) then raise exception 'No canceló envío vencido';end if;
  for x in 27..29 loop
   perform public.gestlok_chat_wai_nuevo_chat(s.id,'+120255501'||x::text,'QA - límite',gen_random_uuid(),true);
  end loop;
  begin perform public.gestlok_chat_wai_nuevo_chat(s.id,'+12025550130','QA - límite',gen_random_uuid(),true);raise exception 'Superó el límite horario';exception when invalid_parameter_value then null;end;
  perform set_config('request.jwt.claim.sub',gen_random_uuid()::text,true);
  perform set_config('request.jwt.claims','{}',true);
  begin perform public.gestlok_chat_wai_nuevo_chat(s.id,'+12025550125','QA',gen_random_uuid(),true);raise exception 'Aceptó usuario ajeno';exception when insufficient_privilege then null;end;
  raise exception using errcode='ZX027',message='QA OK, revertir';
 exception when sqlstate 'ZX027' then null;end;
end$qa$;
select 'OK: autorización, local, teléfono, consentimiento, idempotencia, dirección de salida, sin entrada falsa, reserva única, vencimiento, número excluido, límite horario y usuario ajeno. Todo revertido.' resultado;
