-- Sólo Prueba/Testing. Se revierte por completo; no se usa un teléfono o conector real.
do $qa$
declare
 s gestlok_chat_private.sucursales; u uuid; email text; hab uuid;
 inst uuid:=gen_random_uuid(); rev uuid:=gen_random_uuid(); k text:=repeat('c',64);
 ev uuid:=gen_random_uuid(); r jsonb; hilo uuid; msg uuid; job jsonb; aviso text; enlace text;
begin
 select ss.* into strict s from gestlok_chat_private.sucursales ss
 join gestlok_chat_private.empresas e on e.tenant_id=ss.tenant_id
 where ss.slug='mi-gusto-torcuato' and lower(e.nombre_publico)='mi gusto (prueba)';
 select a.user_id,au.email into strict u,email from gestlok_platform.admins a
 join auth.users au on au.id=a.user_id where au.email_confirmed_at is not null order by a.user_id limit 1;
 if exists(select 1 from gestlok_chat_private.whatsapp_premium_habilitaciones h
 join gestlok_chat_private.wai_sesiones w on w.habilitacion_id=h.id
 where h.tenant_id=s.tenant_id and h.local_id=s.local_id and w.estado='conectado') then
  raise exception 'Prueba requiere Torcuato de ensayo desconectado';
 end if;
 begin
  perform set_config('request.jwt.claim.sub',u::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',u,'email',email,'role','authenticated')::text,true);
  select h.id into hab from gestlok_chat_private.whatsapp_premium_habilitaciones h where h.tenant_id=s.tenant_id and h.local_id=s.local_id;
  if hab is null then
   insert into gestlok_chat_private.whatsapp_premium_habilitaciones(tenant_id,local_id,numero,habilitada,creada_por,actualizada_por)
    values(s.tenant_id,s.local_id,'+12025550100',true,u,u) returning id into hab;
  else
   update gestlok_chat_private.whatsapp_premium_habilitaciones set numero='+12025550100',habilitada=true where id=hab;
  end if;
  insert into gestlok_chat_private.wai_recepcion_prueba(habilitacion_id,activo,actualizado_por) values(hab,true,u)
   on conflict (habilitacion_id) do update set activo=true;
  insert into gestlok_chat_private.wai_servidor_central(id,clave_hash,creado_por,instancia,senal_at,vence_at)
   values(true,encode(sha256(convert_to(k,'UTF8')),'hex'),u,inst,now(),now()+interval '5 minutes')
   on conflict (id) do update set instancia=excluded.instancia,senal_at=excluded.senal_at,vence_at=excluded.vence_at;
  insert into gestlok_chat_private.wai_sesiones(habilitacion_id,clave_hash,revision,estado,senal_at,wa_verificada_at,central_instancia)
   values(hab,encode(sha256(convert_to(k,'UTF8')),'hex'),rev,'conectado',now(),now(),inst)
   on conflict (habilitacion_id) do update set clave_hash=excluded.clave_hash,revision=excluded.revision,estado=excluded.estado,senal_at=excluded.senal_at,wa_verificada_at=excluded.wa_verificada_at,central_instancia=excluded.central_instancia;
  begin perform public.gestlok_chat_wai_nuevo_chat(s.id,'+12025550123','QA',ev,false);raise exception 'Aceptó sin consentimiento';exception when invalid_parameter_value then null;end;
  begin perform public.gestlok_chat_wai_nuevo_chat(s.id,'+12025550100','QA',ev,true);raise exception 'Aceptó número propio';exception when invalid_parameter_value then null;end;
  r=public.gestlok_chat_wai_nuevo_chat(s.id,'+12025550123','QA',ev,true);
  hilo=(r->>'hilo')::uuid; msg=(r->>'mensaje')::uuid;
  if r is distinct from public.gestlok_chat_wai_nuevo_chat(s.id,'+12025550123','QA',ev,true) then raise exception 'Reintento no idempotente';end if;
  if (select p.sucursal_id from gestlok_chat_private.wai_pilotos p where p.id=hilo) is distinct from s.id
   or exists(select 1 from gestlok_chat_private.wai_mensajes m where m.piloto_id=hilo and m.direccion='entrada') then raise exception 'Local equivocado o entrada falsa';end if;
  job=public.gestlok_chat_wai_piloto_motor(hab,k,rev,'tomar',hilo,null,null,'siguiente_v2',null,'opciones_imagen_v2');
  if job->>'id' is distinct from msg::text or job->>'jid' is distinct from '12025550123@s.whatsapp.net' then raise exception 'Reserva incorrecta';end if;
  if public.gestlok_chat_wai_piloto_motor(hab,k,rev,'tomar',hilo,null,null,'siguiente_v2',null,'opciones_imagen_v2') is not null then raise exception 'Doble reserva';end if;
  enlace=gestlok_chat_private.wai_link_resena_activo(s.id);
  aviso=public.gestlok_chat_wai_aviso_retira(s.id);
  if enlace is null or strpos(aviso,enlace)=0 or strpos(aviso,'Don Torcuato')=0 then raise exception 'Aviso con enlace equivocado';end if;
  update gestlok_chat_private.sucursales set mensajes=mensajes-'resena_url' where id=s.id;
  if strpos(public.gestlok_chat_wai_aviso_retira(s.id),'https://')>0 then raise exception 'Aviso expuso enlace sin activar';end if;
  perform set_config('request.jwt.claim.sub',gen_random_uuid()::text,true);
  perform set_config('request.jwt.claims','{}',true);
  begin perform public.gestlok_chat_wai_aviso_retira(s.id);raise exception 'Permitió aviso a usuario ajeno';exception when insufficient_privilege then null;end;
  begin perform public.gestlok_chat_wai_nuevo_chat(s.id,'+12025550125','QA',gen_random_uuid(),true);raise exception 'Permitió chat a usuario ajeno';exception when insufficient_privilege then null;end;
  raise exception using errcode='ZX027',message='QA aprobado; revertir';
 exception when sqlstate 'ZX027' then null;end;
end$qa$;
select 'OK: Torcuato, autorización y consentimiento, deduplicación, reserva única, reseña propia opcional y aislamiento. Todo revertido.' resultado;
