-- QA del Editor del bot: ÚNICAMENTE en Prueba/Testing. Todo se revierte;
-- no se usa una sesión de WhatsApp real. Las fichas devueltas son ficticias.
do $qa$
declare cfg jsonb; ver integer; fallo boolean; pregunta text; caso integer;
 key text:=repeat('b',64); rev uuid; job jsonb; photo uuid; nextpoll uuid; selected jsonb; title text; control jsonb;
 admin_id uuid; source uuid; r jsonb; s uuid; h uuid; p gestlok_chat_private.wai_pilotos;
 poll uuid; pages jsonb; jid text; opts jsonb; admin_email text; celular text;
begin
 if (select count(*) from gestlok_chat_private.sucursales s
   join gestlok_chat_private.empresas e on e.tenant_id=s.tenant_id
   where s.slug in ('mi-gusto-munro','mi-gusto-torcuato') and lower(e.nombre_publico)='mi gusto (prueba)')<>2 then
   raise exception 'Solo ejecutar en Prueba/Testing';
 end if;
 begin
 for caso in 1..1 loop
 -- Línea de Torcuato (Prueba) con un contacto ficticio; la sesión se ajusta solo dentro de esta transacción.
 s:=(select id from gestlok_chat_private.sucursales where slug='mi-gusto-torcuato');source:=(select id from gestlok_chat_private.sucursales where slug='mi-gusto-munro');
 select hb.id into strict h from gestlok_chat_private.whatsapp_premium_habilitaciones hb join gestlok_chat_private.sucursales x on x.tenant_id=hb.tenant_id and x.local_id=hb.local_id where x.id=s and hb.habilitada;
 celular:='+1202555'||lpad((floor(random()*9000)+1000)::int::text,4,'0'); jid:=substring(celular from 2)||'@s.whatsapp.net';
 select a.user_id,au.email into strict admin_id,admin_email from gestlok_platform.admins a join auth.users au on au.id=a.user_id order by au.id limit 1;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',admin_id,'email',admin_email,'role','authenticated')::text,true);
 pages:=gestlok_chat_private.wai_menu_paginas(s);
 update gestlok_chat_private.wai_sesiones set clave_hash=encode(sha256(convert_to(key,'UTF8')),'hex'),estado='conectado',senal_at=now(),imagenes_at=now(),opciones_at=now(),salsas_at=now(),multi_at=now(),solicitada_at=now()-interval '1 minute',wa_verificada_at=now() where habilitacion_id=h;
 insert into gestlok_chat_private.wai_pilotos(habilitacion_id,sucursal_id,tester,creado_por,entrada_automatica) values(h,s,celular,admin_id,false) returning * into p;
 update gestlok_chat_private.sucursales set turnos_chat='[]',acepta_retiro=true,acepta_envio=true where id=s;
 update gestlok_chat_private.wai_atencion_config set agente_activo=true,pedidos=true,bienvenida_auto=false where sucursal_id=s;
 if not gestlok_chat_private.wai_piloto_vigente(p) then raise exception 'Fixture pilot not eligible';end if;
 select revision into rev from gestlok_chat_private.wai_sesiones where habilitacion_id=h;
 control:=public.gestlok_chat_wai_piloto_motor(h,key,rev,'control',p.id,null,null,null,null,'opciones_imagen_v2');
 if control->>'siguiente_v2' is distinct from 'true' then raise exception 'Fast claim unavailable: %',control;end if;
 -- Predeterminado sin «Ver productos y precios», en el local fuente (Munro de prueba) y el nuevo.
 if gestlok_chat_private.wai_autog_menu_default(source,'continuar')->'opciones' @> '[{"id":"catalogo_texto"}]' or gestlok_chat_private.wai_autog_menu(s,'continuar')->'opciones' @> '[{"id":"catalogo_texto"}]' then raise exception 'E01 Ver productos y precios sigue por defecto';end if;
 r:=public.gestlok_chat_wai_autogestion(s,'ver');ver:=(r->>'version')::int;
 if r->'menus_default'->'continuar' is null or r->'titulos_default'->>'pago' is distinct from '¿Cómo vas a abonar?' then raise exception 'E02 El panel no recibe los predeterminados: %',r;end if;
 -- Acción no permitida: rechazada.
 fallo:=false;
 begin perform public.gestlok_chat_wai_autogestion(s,'guardar',jsonb_build_object('continuar',jsonb_build_object('opciones','[{"id":"catalogo_texto","label":"Lista"},{"id":"humano","label":"Persona"}]'::jsonb)),ver,null);
 exception when others then fallo:=true;end;
 if not fallo then raise exception 'E03 Se aceptó una acción inexistente';end if;
 -- Foto de otro origen: rechazada.
 fallo:=false;
 begin perform public.gestlok_chat_wai_autogestion(s,'guardar',jsonb_build_object('continuar',jsonb_build_object('opciones',jsonb_build_array(jsonb_build_object('id','resp_'||repeat('c',32),'label','X','respuesta','','imagen_url','https://example.com/a.jpg'),jsonb_build_object('id','humano','label','Persona')))),ver,null);
 exception when others then fallo:=true;end;
 if not fallo then raise exception 'E04 Se aceptó una foto ajena';end if;
 cfg:=jsonb_build_object(
  'continuar',jsonb_build_object('pregunta','¿Y ahora?','opciones',jsonb_build_array(
    jsonb_build_object('id','menu_mas','label','Más de la carta'),
    jsonb_build_object('id','resp_'||repeat('a',32),'label','Promo del día','respuesta','Hoy 2x1 en empanadas','imagen_url',pages->0->>'url'),
    jsonb_build_object('id','inicio','label','Volver al inicio'))),
  'regreso',jsonb_build_object('pregunta','¡Qué bueno verte!','opciones',jsonb_build_array(jsonb_build_object('id','pedido','label','Pedir de nuevo'),jsonb_build_object('id','resp_'||repeat('b',32),'label','Solo foto','respuesta','','imagen_url',pages->1->>'url'))),
  'cerrado',jsonb_build_object('pregunta','Estamos cerrados, ¿qué hacemos?','opciones','[{"id":"programar_si","label":"Dejar pedido"},{"id":"programar_no","label":"Otro día"}]'::jsonb),
  'titulos',jsonb_build_object('pago','¿Con qué pagás?','producto',''));
 r:=public.gestlok_chat_wai_autogestion(s,'guardar',cfg,ver,null);
 ver:=(r->>'version')::int;
 if gestlok_chat_private.wai_autog_menu(s,'continuar')->>'pregunta' is distinct from '¿Y ahora?' or jsonb_array_length(gestlok_chat_private.wai_autog_menu(s,'continuar')->'opciones')<>3 then raise exception 'E05 Menú después de la foto no guardado';end if;
 if gestlok_chat_private.wai_autog_menu(s,'regreso')->>'pregunta' is distinct from '¡Qué bueno verte!' or gestlok_chat_private.wai_autog_menu(s,'cerrado')->'opciones'->0->>'label' is distinct from 'Dejar pedido' then raise exception 'E06 Menús de regreso o cerrado';end if;
 if gestlok_chat_private.wai_autog_titulo(s,'pago','x') is distinct from '¿Con qué pagás?' or gestlok_chat_private.wai_autog_titulo(s,'producto','base') is distinct from 'base' then raise exception 'E07 Títulos';end if;
 -- Recorrido: Hola → carta → parte → foto → menú propio → botón con texto y foto.
 r:=public.gestlok_chat_wai_piloto_motor(h,key,rev,'recibir',p.id,jid,'qa-hola','Hola');
 select id into poll from gestlok_chat_private.wai_mensajes where piloto_id=p.id and direccion='salida' and interaccion is not null order by creado_at desc limit 1;
 update gestlok_chat_private.wai_mensajes set creado_at=clock_timestamp()-interval '5 seconds' where id=poll;
 update gestlok_chat_private.wai_mensajes set creado_at=clock_timestamp()-interval '6 seconds' where piloto_id=p.id and direccion='entrada';
 job:=public.gestlok_chat_wai_piloto_motor(h,key,rev,'tomar',p.id,null,null,'siguiente_v2',null,'opciones_imagen_v2');
 if job->>'id' is distinct from poll::text then raise exception 'E08 Bienvenida: %',job;end if;
 perform public.gestlok_chat_wai_piloto_motor(h,key,rev,'resultado',p.id,jid,'qa-m1',null,poll,'aceptado');
 r:=public.gestlok_chat_wai_piloto_motor(h,key,rev,'voto',p.id,jid,'qa-m1','catalogo');
 select id into poll from gestlok_chat_private.wai_mensajes where piloto_id=p.id and direccion='salida' and interaccion->>'pregunta'='Elegí qué parte de la carta querés ver';
 if poll is null then raise exception 'E09 Partes de la carta';end if;
 update gestlok_chat_private.wai_mensajes set creado_at=clock_timestamp()-interval '5 seconds' where id=poll;
 update gestlok_chat_private.wai_mensajes set creado_at=clock_timestamp()-interval '6 seconds' where piloto_id=p.id and direccion='entrada';
 job:=public.gestlok_chat_wai_piloto_motor(h,key,rev,'tomar',p.id,null,null,'siguiente_v2',null,'opciones_imagen_v2');
 perform public.gestlok_chat_wai_piloto_motor(h,key,rev,'resultado',p.id,jid,'qa-m2',null,poll,'aceptado');
 selected:=pages->0;
 r:=public.gestlok_chat_wai_piloto_motor(h,key,rev,'voto',p.id,jid,'qa-m2',selected->>'id');
 select id,continuar_carta into photo,opts from gestlok_chat_private.wai_mensajes where piloto_id=p.id and direccion='salida' and imagen_url=selected->>'url';
 if photo is null or opts @> '[{"id":"catalogo_texto"}]' or not opts @> jsonb_build_array(jsonb_build_object('id','resp_'||repeat('a',32))) then raise exception 'E10 Foto sin el menú propio: %',opts;end if;
 update gestlok_chat_private.wai_mensajes set creado_at=clock_timestamp()-interval '5 seconds' where id=photo;
 update gestlok_chat_private.wai_mensajes set creado_at=clock_timestamp()-interval '6 seconds' where piloto_id=p.id and direccion='entrada';
 job:=public.gestlok_chat_wai_piloto_motor(h,key,rev,'tomar',p.id,null,null,'siguiente_v2',null,'opciones_imagen_v2');
 if job->>'id' is distinct from photo::text then raise exception 'E11 Foto no tomada: %',job;end if;
 perform public.gestlok_chat_wai_piloto_motor(h,key,rev,'resultado',p.id,jid,'qa-foto',null,photo,'aceptado');
 select id,interaccion->>'pregunta' into nextpoll,title from gestlok_chat_private.wai_mensajes where piloto_id=p.id and evento='agente:continuar:'||photo;
 if nextpoll is null or title is distinct from '¿Y ahora?' then raise exception 'E12 Menú después de la foto: %',title;end if;
 update gestlok_chat_private.wai_mensajes set creado_at=clock_timestamp()-interval '5 seconds' where id=nextpoll;
 job:=public.gestlok_chat_wai_piloto_motor(h,key,rev,'tomar',p.id,null,null,'siguiente_v2',null,'opciones_imagen_v2');
 perform public.gestlok_chat_wai_piloto_motor(h,key,rev,'resultado',p.id,jid,'qa-m3',null,nextpoll,'aceptado');
 r:=public.gestlok_chat_wai_piloto_motor(h,key,rev,'voto',p.id,jid,'qa-m3','resp_'||repeat('a',32));
 if not exists(select 1 from gestlok_chat_private.wai_mensajes where piloto_id=p.id and direccion='salida' and texto='Hoy 2x1 en empanadas' and imagen_url is null)
  or not exists(select 1 from gestlok_chat_private.wai_mensajes where piloto_id=p.id and direccion='salida' and evento like '%:foto' and imagen_url=pages->0->>'url') then raise exception 'E13 El botón propio no envió texto y foto';end if;
 if (select manual from gestlok_chat_private.wai_atencion_hilos where hilo_id=gestlok_chat_private.wai_hilo(p)) then raise exception 'E14 El botón propio pasó a atención manual';end if;
 -- «Volver atrás» escrito vuelve al menú de inicio, sin pasar a una persona.
 update gestlok_chat_private.wai_mensajes set cancelada_at=clock_timestamp() where piloto_id=p.id and estado='pendiente';
 r:=public.gestlok_chat_wai_piloto_motor(h,key,rev,'recibir',p.id,jid,'qa-volver','Volver atrás');
 select interaccion->>'pregunta' into pregunta from gestlok_chat_private.wai_mensajes where piloto_id=p.id and direccion='salida' and evento like 'agente:%' and interaccion is not null order by creado_at desc limit 1;
 if pregunta is distinct from (gestlok_chat_private.wai_autog_inicio(s)->>'pregunta') or (select manual from gestlok_chat_private.wai_atencion_hilos where hilo_id=gestlok_chat_private.wai_hilo(p)) then raise exception 'E15 «Volver atrás» no mostró el inicio: %',pregunta;end if;
 -- Sin configuración propia, todo vuelve al predeterminado.
 r:=public.gestlok_chat_wai_autogestion(s,'guardar','{}'::jsonb,ver,null);
 if gestlok_chat_private.wai_autog_menu(s,'continuar')->>'pregunta' is distinct from '¿Qué te gustaría hacer ahora?' or gestlok_chat_private.wai_autog_titulo(s,'pago','¿Cómo vas a abonar?') is distinct from '¿Cómo vas a abonar?' then raise exception 'E16 Predeterminados';end if;
 end loop;
 raise exception using errcode='ZX001',message='Editor del bot probado y revertido';
 exception when sqlstate 'ZX001' then null;end;
end
$qa$;
select 'QA Editor del bot: menús propios, botón con texto y foto, títulos, «volver» al inicio y predeterminados sin «Ver productos y precios»; todo revertido' resultado;
