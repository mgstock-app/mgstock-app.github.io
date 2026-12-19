-- Solo Prueba/Testing; cuentas ficticias y rollback externo.
do $qa$
declare m uuid; t uuid; a uuid; u uuid:=gen_random_uuid(); v uuid:=gen_random_uuid();
 correo text:='qa-'||u||'@accesos.gestlok.invalid';
 otro text:='qa-'||v||'@accesos.gestlok.invalid';
 r jsonb; texto_base text; m_base text; inicio jsonb;
begin
 select s.id into strict m from gestlok_chat_private.sucursales s join gestlok_chat_private.empresas e on e.tenant_id=s.tenant_id
  where s.slug='mi-gusto-munro' and lower(e.nombre_publico)='mi gusto (prueba)';
 select s.id into strict t from gestlok_chat_private.sucursales s join gestlok_chat_private.empresas e on e.tenant_id=s.tenant_id
  where s.slug='mi-gusto-torcuato' and lower(e.nombre_publico)='mi gusto (prueba)';
 select user_id into strict a from gestlok_platform.admins order by user_id limit 1;
 begin
  insert into auth.users(id,email,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,aud,role)
   values(u,correo,now(),'{"gestlok_local_managed":true}','{}','authenticated','authenticated'),
         (v,otro,now(),'{"gestlok_local_managed":true}','{}','authenticated','authenticated');
  insert into gestlok_chat_private.local_accounts(user_id,username,sucursal_id,plan,enabled,created_by)
   values(u,'qa-'||left(u::text,12),m,'wai',true,a),(v,'qa-'||left(v::text,12),t,'wai',true,a);
  perform set_config('request.jwt.claim.sub',u::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',u,'email',correo,'role','authenticated')::text,true);
  r=public.gestlok_chat_wai_respuestas_locales(m);
  inicio=gestlok_chat_private.wai_autog_config(m);
  m_base=gestlok_chat_private.wai_respuesta_texto(m,'elogio');
  texto_base=gestlok_chat_private.wai_respuesta_texto(t,'elogio');
  begin perform public.gestlok_chat_wai_respuestas_locales(t); raise exception 'Lectura ajena'; exception when insufficient_privilege then null;end;
  begin perform public.gestlok_chat_wai_respuestas_locales(t,'{"elogio":null}',r->>'version'); raise exception 'Escritura ajena'; exception when insufficient_privilege then null;end;
  begin perform public.gestlok_chat_wai_respuestas_locales(m,'{"local_cerrado":{"texto":"Cerrado","habilitado":true}}',r->>'version'); raise exception 'Aceptó mensaje sin variable'; exception when invalid_parameter_value then null;end;
  r=public.gestlok_chat_wai_respuestas_locales(m,'{"elogio":{"texto":"Prueba de Munro","habilitado":true}}',r->>'version');
  if gestlok_chat_private.wai_respuesta_texto(m,'elogio') is distinct from 'Prueba de Munro'
   or gestlok_chat_private.wai_respuesta_texto(t,'elogio') is distinct from texto_base
   or gestlok_chat_private.wai_autog_config(m) is distinct from inicio then raise exception 'No aisló la edición del modelo';end if;
  begin perform public.gestlok_chat_wai_respuestas_locales(m,'{"elogio":null}','obsoleto'); raise exception 'Aceptó versión obsoleta'; exception when serialization_failure then null;end;
  perform set_config('request.jwt.claim.sub',v::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',v,'email',otro,'role','authenticated')::text,true);
  r=public.gestlok_chat_wai_respuestas_locales(t);
  r=public.gestlok_chat_wai_respuestas_locales(t,'{"elogio":{"texto":"Prueba de Torcuato","habilitado":false}}',r->>'version');
  if gestlok_chat_private.wai_respuesta_texto(t,'elogio') is not null or gestlok_chat_private.wai_respuesta_texto(m,'elogio') is distinct from 'Prueba de Munro' then raise exception 'No aisló la desactivación';end if;
  r=public.gestlok_chat_wai_respuestas_locales(t,'{"elogio":null}',r->>'version');
  if gestlok_chat_private.wai_respuesta_texto(t,'elogio') is distinct from texto_base then raise exception 'No volvió a la base';end if;
  update gestlok_chat_private.local_accounts set enabled=false where user_id=v;
  begin perform public.gestlok_chat_wai_respuestas_locales(t); raise exception 'Acceso revocado persistió'; exception when insufficient_privilege then null;end;
  if has_function_privilege('anon','public.gestlok_chat_wai_respuestas_locales(uuid,jsonb,text)','execute') then raise exception 'Acceso anónimo';end if;
  raise exception using errcode='ZX033',message='Éxito, revertir ensayo';
 exception when sqlstate 'ZX033' then null;end;
end$qa$;
select 'OK: dos cuentas ficticias, aislamiento mutuo, variables, restauración, concurrencia y revocación. Todo revertido.' resultado;
