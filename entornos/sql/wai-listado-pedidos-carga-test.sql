-- Ejecutar exclusivamente en Gestlok Prueba. Todos los datos se revierten y
-- la línea ficticia carece de sesión de transporte.
begin;

do $qa$
declare
 owner_id uuid:=gen_random_uuid();
 owner_email text:=('qa-wai-carga-'||left(owner_id::text,8)||'@accesos.gestlok.invalid');
 admin_id uuid; admin_email text; company uuid; branch uuid; line uuid;
 contact text; modality text; p gestlok_chat_private.wai_pilotos;
 msg uuid; action_event uuid; order_id uuid; snapshot jsonb;
 threads uuid[]:='{}'; events uuid[]:='{}';
 result integer; notices integer;
begin
 select a.user_id,u.email into strict admin_id,admin_email
 from gestlok_platform.admins a join auth.users u on u.id=a.user_id order by a.user_id limit 1;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',admin_id,'email',admin_email,'role','authenticated')::text,true);
 insert into auth.users(id,email,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,aud,role)
 values(owner_id,owner_email,now(),'{"gestlok_local_managed":true}','{}','authenticated','authenticated');
 company:=(public.gestlok_chat_wai_admin_empresas('crear','QA WAI carga '||left(owner_id::text,8),'gastronomia')->>'company_id')::uuid;
 branch:=(public.gestlok_chat_wai_admin_alta(company,owner_id,split_part(owner_email,'@',1),
  'QA WAI carga','Responsable ficticio','+12025550159','wai','gastronomia')->>'sucursal_id')::uuid;
 select h.id into strict line
 from gestlok_chat_private.sucursales s
 join gestlok_chat_private.whatsapp_premium_habilitaciones h using (tenant_id,local_id)
 where s.id=branch and h.habilitada;
 update gestlok_chat_private.sucursales set turnos_chat='[]',acepta_retiro=true,acepta_envio=true where id=branch;
 update gestlok_chat_private.wai_atencion_config set pedidos=true where sucursal_id=branch;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',owner_id,'email',owner_email,'role','authenticated')::text,true);
 perform public.gestlok_chat_wai_riesgo(branch,'aceptar');
 for i in 1..30 loop
  contact:='120255501'||lpad((i)::text,2,'0');
  modality:=case when i%2=1 then 'retiro' else 'delivery' end;
  insert into gestlok_chat_private.wai_pilotos(habilitacion_id,sucursal_id,tester,creado_por,entrada_automatica)
  values(line,branch,'+'||contact,owner_id,true) returning * into p;
  insert into gestlok_chat_private.wai_mensajes(piloto_id,direccion,texto,estado,evento,jid,origen)
  values(p.id,'entrada','Pedido de ensayo','recibido','qa-load',contact||'@s.whatsapp.net','wai') returning id into msg;
  perform gestlok_chat_private.wai_ciclo_entrada(p,msg,null);
  update gestlok_chat_private.wai_atencion_hilos
  set pedido_solicitado_at=clock_timestamp(),modalidad=modality,ficha=jsonb_build_object('estado','pendiente','modalidad',modality)
  where hilo_id=p.id;
  threads:=array_append(threads,p.id);
  events:=array_append(events,gen_random_uuid());
 end loop;

 snapshot:=public.gestlok_chat_wai_bandeja(branch);
 select count(*) into result from jsonb_array_elements(snapshot->'chats') c
 where c->>'pedido_pendiente'='true' and c->>'pedido_solicitado_at' is not null;
 if result<>30 then raise exception 'Bandeja pendiente: % de 30',result; end if;

 for i in 1..30 loop
  action_event:=events[i];
  if public.gestlok_chat_wai_pedido(branch,threads[i],'aceptar',p_evento=>action_event) is distinct from true
   or public.gestlok_chat_wai_pedido(branch,threads[i],'aceptar',p_evento=>action_event) is distinct from true then
   raise exception 'Confirmación/reintento fallido en el pedido %',i;
  end if;
  select id into strict order_id from gestlok_chat_private.wai_pedidos where hilo_id=threads[i];
  if public.gestlok_chat_wai_pedido(branch,threads[i],'listo',order_id) is distinct from true
   or public.gestlok_chat_wai_pedido(branch,threads[i],'listo',order_id) is distinct from true then
   raise exception 'Listo/reintento fallido en el pedido %',i;
  end if;
 end loop;
 snapshot:=public.gestlok_chat_wai_bandeja(branch);
 select count(*) into result from jsonb_array_elements(snapshot->'chats') c
 where c->>'pedido_pendiente'='false'
   and jsonb_array_length(c->'pedidos')=1
   and c->'pedidos'->0->>'estado'=(case c->'pedidos'->0->>'modalidad' when 'retiro' then 'listo' else 'en_camino' end);
 if result<>30 then raise exception 'Bandeja final: % de 30',result; end if;
 select count(*) into notices
 from gestlok_chat_private.wai_pedidos o
 join gestlok_chat_private.wai_mensajes m on m.piloto_id=o.piloto_id
 where o.hilo_id=any(threads) and m.direccion='salida'
   and m.evento in ('pedido:'||o.id||':preparacion','pedido:'||o.id||':'||o.estado);
 if notices<>60 then raise exception 'Avisos: % de 60',notices; end if;
end $qa$;

select 'PASS: 30 comandas, 60 avisos y reintentos sin duplicados' as resultado;
rollback;
