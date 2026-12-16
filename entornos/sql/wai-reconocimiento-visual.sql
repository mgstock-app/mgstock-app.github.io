begin;
-- Despliegue seguro: desactivado hasta verificar proveedor y línea de ensayo.
-- No cambia sesiones, QR, llaves de WhatsApp ni tablas de pagos.
create table if not exists gestlok_chat_private.wai_vision_control (
 singleton boolean primary key default true check(singleton),
 activo boolean not null default false,
 solo_sucursal uuid references gestlok_chat_private.sucursales(id),
 endpoint text check(endpoint in ('https://irqeitzbfyerxcrogkyh.supabase.co/functions/v1/gestlok-wai-vision','https://vgsepaaewbctjsjcpeta.supabase.co/functions/v1/gestlok-wai-vision')),
 secreto text not null default (replace(gen_random_uuid()::text,'-','')||replace(gen_random_uuid()::text,'-','')),
 limite_diario integer not null default 100 check(limite_diario between 1 and 5000)
);
insert into gestlok_chat_private.wai_vision_control(singleton) values(true) on conflict do nothing;
alter table gestlok_chat_private.wai_vision_control enable row level security;
revoke all on gestlok_chat_private.wai_vision_control from public,anon,authenticated;
create table if not exists gestlok_chat_private.wai_vision_trabajos (
 mensaje_id uuid primary key references gestlok_chat_private.wai_mensajes(id),
 sucursal_id uuid not null references gestlok_chat_private.sucursales(id),
 hilo_id uuid not null,
 ciclo_id uuid not null,
 evento text not null,
 creado_at timestamptz not null default clock_timestamp(),
 estado text not null default 'pendiente' check(estado in ('pendiente','analizando','terminado')),
 categoria text check(categoria in ('comprobante','reclamo','desconocida')),
 confianza numeric check(confianza between 0 and 1),
 reclamo_resuelto_at timestamptz,
 revisado_por uuid,
 tomado_at timestamptz,
 lease uuid,
 finalizado_at timestamptz,
 respuesta_encolada boolean,
 check((estado='terminado')=(categoria is not null)),
 unique(sucursal_id,hilo_id,evento)
);
create index if not exists wai_vision_trabajos_cola on gestlok_chat_private.wai_vision_trabajos(estado,creado_at);
create index if not exists wai_vision_trabajos_hilo on gestlok_chat_private.wai_vision_trabajos(hilo_id,ciclo_id);
create index if not exists wai_vision_trabajos_cupo on gestlok_chat_private.wai_vision_trabajos(sucursal_id,tomado_at);
alter table gestlok_chat_private.wai_vision_trabajos enable row level security;
revoke all on gestlok_chat_private.wai_vision_trabajos from public,anon,authenticated;

create or replace function gestlok_chat_private.wai_vision_bloquea(h uuid)
returns boolean language sql stable set search_path='' as $f$
 select exists(select 1 from gestlok_chat_private.wai_vision_trabajos j where j.hilo_id=h
 and ((j.estado<>'terminado' and exists(select 1 from gestlok_chat_private.wai_vision_control c where c.singleton and c.activo and (c.solo_sucursal is null or c.solo_sucursal=j.sucursal_id))) or (j.categoria='reclamo' and j.reclamo_resuelto_at is null)))
$f$;

-- pg_net sólo recibe un token restringido y no la imagen ni el teléfono.
create or replace function gestlok_chat_private.wai_vision_despachar()
returns void language plpgsql set search_path='' as $f$
declare c gestlok_chat_private.wai_vision_control;
begin
 select * into c from gestlok_chat_private.wai_vision_control where singleton;
 if not c.activo or c.endpoint is null or not exists(select 1 from gestlok_chat_private.wai_vision_trabajos j
   where (j.estado='pendiente' or (j.estado='analizando' and j.tomado_at<clock_timestamp()-interval '90 seconds'))
   and (c.solo_sucursal is null or j.sucursal_id=c.solo_sucursal)) then return;end if;
 perform net.http_post(url:=c.endpoint,body:='{}'::jsonb,headers:=jsonb_build_object('Content-Type','application/json','X-WAI-Vision',c.secreto),timeout_milliseconds:=30000);
end$f$;

create or replace function gestlok_chat_private.wai_vision_recibir(m uuid,p gestlok_chat_private.wai_pilotos)
returns void language plpgsql set search_path='' as $f$
declare c uuid; e text; h uuid:=gestlok_chat_private.wai_hilo(p);
begin
 if not exists(select 1 from gestlok_chat_private.wai_vision_control where singleton and activo
  and (solo_sucursal is null or solo_sucursal=p.sucursal_id)) then return;end if;
 select x.ciclo_id,x.evento into c,e from gestlok_chat_private.wai_mensajes x where x.id=m and x.piloto_id=p.id and x.direccion='entrada' and x.adjunto_estado is not null;
 if c is null or e is null then return;end if;
 insert into gestlok_chat_private.wai_vision_trabajos(mensaje_id,sucursal_id,hilo_id,ciclo_id,evento)
 values(m,p.sucursal_id,h,c,e) on conflict do nothing;
 if not found then return;end if;
 -- No se cancela una reserva ya enviada, sólo publicidad automática todavía pendiente.
 update gestlok_chat_private.wai_mensajes x set cancelada_at=clock_timestamp()
 where x.ciclo_id=c and x.direccion='salida' and x.estado='pendiente' and x.cancelada_at is null and x.creado_por is null
 and (x.evento like 'agente:%' or x.evento like 'menu:auto:%' or x.evento like 'menu:respuesta:%');
 -- Si falla la solicitud HTTP, el trabajo sigue en la cola para el cron.
 begin perform gestlok_chat_private.wai_vision_despachar(); exception when others then null;end;
end$f$;

-- RPC exclusiva del microservicio. Claim atómico, límite por local y recuperación
-- de análisis inciertos sin hacer otra solicitud facturable.
create or replace function public.gestlok_chat_wai_vision_tomar(p_secreto text)
returns jsonb language plpgsql security definer set search_path='' as $f$
declare c gestlok_chat_private.wai_vision_control; j gestlok_chat_private.wai_vision_trabajos; r jsonb:='[]'; l uuid; cupo boolean; vencido boolean;
begin
 select * into c from gestlok_chat_private.wai_vision_control where singleton for update;
 if p_secreto is distinct from c.secreto then return null;end if;
 if not c.activo then return '[]'::jsonb;end if;
 for j in select x.* from gestlok_chat_private.wai_vision_trabajos x
   where (x.estado='pendiente' or (x.estado='analizando' and x.tomado_at<clock_timestamp()-interval '90 seconds'))
     and (c.solo_sucursal is null or x.sucursal_id=c.solo_sucursal)
   order by x.creado_at for update skip locked limit 4 loop
  vencido=j.estado='analizando';
  cupo=not vencido and (select count(*) from gestlok_chat_private.wai_vision_trabajos x where x.sucursal_id=j.sucursal_id
     and x.tomado_at>=date_trunc('day',clock_timestamp() at time zone 'America/Argentina/Buenos_Aires') at time zone 'America/Argentina/Buenos_Aires')<c.limite_diario;
  l=gen_random_uuid();
  update gestlok_chat_private.wai_vision_trabajos set estado='analizando',tomado_at=clock_timestamp(),lease=l where mensaje_id=j.mensaje_id;
  r=r||jsonb_build_array(jsonb_build_object('mensaje_id',j.mensaje_id,'lease',l,
    'mime',case when cupo then (select a.mime from gestlok_chat_private.wai_adjuntos_imagen a where a.mensaje_id=j.mensaje_id) end,
    'base64',case when cupo then (select replace(encode(a.contenido,'base64'),chr(10),'') from gestlok_chat_private.wai_adjuntos_imagen a where a.mensaje_id=j.mensaje_id) end,
    'contexto',case when cupo then coalesce((select jsonb_agg(t.texto order by t.creado_at) from
       (select left(case when m.direccion='entrada' then 'Cliente: ' else 'Comercio: ' end||m.texto,300) texto,m.creado_at from gestlok_chat_private.wai_mensajes m
         join gestlok_chat_private.wai_pilotos p on p.id=m.piloto_id
         where p.sucursal_id=j.sucursal_id and gestlok_chat_private.wai_hilo(p)=j.hilo_id
           and (m.direccion='entrada' or m.estado='aceptado') and m.creado_at>=j.creado_at-interval '4 hours'
           and m.creado_at<=(select x.creado_at from gestlok_chat_private.wai_mensajes x where x.id=j.mensaje_id)
         order by m.creado_at desc,m.id desc limit 6) t),'[]'::jsonb) else '[]'::jsonb end));
 end loop;
 return r;
end$f$;

create or replace function public.gestlok_chat_wai_vision_finalizar(p_secreto text,p_mensaje uuid,p_lease uuid,p_categoria text,p_confianza numeric)
returns boolean language plpgsql security definer set search_path='' as $f$
declare j gestlok_chat_private.wai_vision_trabajos; p gestlok_chat_private.wai_pilotos; clave text; ok boolean:=false;
begin
 if not exists(select 1 from gestlok_chat_private.wai_vision_control c where c.singleton and c.activo and c.secreto=p_secreto) then return false;end if;
 select * into j from gestlok_chat_private.wai_vision_trabajos where mensaje_id=p_mensaje for update;
 if not found or j.estado<>'analizando' or j.lease is distinct from p_lease then return false;end if;
 if p_categoria is null or p_categoria not in ('comprobante','reclamo') or p_confianza is null or not (p_confianza between 0.85 and 1) then
  p_categoria='desconocida';p_confianza=0;
 end if;
 select q.* into p from gestlok_chat_private.wai_pilotos q join gestlok_chat_private.wai_mensajes m on m.piloto_id=q.id
 where m.id=j.mensaje_id and q.sucursal_id=j.sucursal_id for update of q;
 if not found then return false;end if;
 if p_categoria='reclamo' then
  perform gestlok_chat_private.wai_priorizar_humano(p);
  update gestlok_chat_private.wai_atencion_hilos set manual=true,pendiente=true,actualizado_at=clock_timestamp()
   where hilo_id=j.hilo_id and ciclo_id=j.ciclo_id;
  -- Existing attention push covers fresh handoffs. Send a specific complaint alert
  -- if it did not (already manual, an active order, or missing generic alert).
  begin
   insert into public.gestlok_push_events(tenant_id,local_id,event_key,title,body,category,path,scheduled_at)
   select s.tenant_id,s.local_id,'wai-vision-reclamo:'||j.mensaje_id,
    left('WAI · Reclamo pendiente · '||s.nombre,90),'Recibimos una imagen de un posible reclamo. Abrí WAI para revisarla.',
    'chat_order',s.slug,clock_timestamp()
   from gestlok_chat_private.sucursales s join gestlok_chat_private.empresas e on e.tenant_id=s.tenant_id
   where s.id=j.sucursal_id and s.activa and e.habilitada and not exists(
     select 1 from public.gestlok_push_events n where n.event_key='wai-humano:'||j.hilo_id::text||':'||floor(extract(epoch from now())/60)::bigint)
   on conflict(event_key) do nothing;
  exception when others then null; end;
 end if;
 clave=case p_categoria when 'comprobante' then 'imagen_comprobante' when 'reclamo' then 'imagen_reclamo' else 'imagen_desconocida' end;
 if gestlok_chat_private.wai_piloto_vigente(p) and exists(select 1 from gestlok_chat_private.wai_atencion_hilos a join gestlok_chat_private.wai_ciclos ci on ci.id=a.ciclo_id where a.hilo_id=j.hilo_id and ci.id=j.ciclo_id and ci.cerrado_at is null) then
   ok=gestlok_chat_private.wai_encolar_respuesta_automatica(p,'vision:'||j.mensaje_id,clave);
 end if;
 update gestlok_chat_private.wai_vision_trabajos set estado='terminado',categoria=p_categoria,confianza=p_confianza,finalizado_at=clock_timestamp(),respuesta_encolada=ok
 where mensaje_id=j.mensaje_id;
 return true;
end$f$;

create or replace function public.gestlok_chat_wai_vision_revisar(p_sucursal uuid,p_mensaje uuid)
returns boolean language plpgsql security definer set search_path='' as $f$
begin
 if auth.uid() is null or not coalesce(gestlok_chat_private.wai_portal_nivel(p_sucursal) in ('gestionar','configurar'),false) then
  raise exception 'Sin permiso' using errcode='42501';
 end if;
 update gestlok_chat_private.wai_vision_trabajos set reclamo_resuelto_at=clock_timestamp(),revisado_por=auth.uid()
 where mensaje_id=p_mensaje and sucursal_id=p_sucursal and estado='terminado' and categoria in ('comprobante','reclamo') and reclamo_resuelto_at is null;
 -- Marcar revisado NO acredita dinero ni confirma un pedido ni reactiva el asistente.
 return found;
end$f$;
revoke all on function public.gestlok_chat_wai_vision_tomar(text),public.gestlok_chat_wai_vision_finalizar(text,uuid,uuid,text,numeric) from public,anon,authenticated;
grant execute on function public.gestlok_chat_wai_vision_tomar(text),public.gestlok_chat_wai_vision_finalizar(text,uuid,uuid,text,numeric) to service_role;
revoke all on function public.gestlok_chat_wai_vision_revisar(uuid,uuid) from public,anon,authenticated;
grant execute on function public.gestlok_chat_wai_vision_revisar(uuid,uuid) to authenticated;
revoke all on function gestlok_chat_private.wai_vision_bloquea(uuid),gestlok_chat_private.wai_vision_despachar(),gestlok_chat_private.wai_vision_recibir(uuid,gestlok_chat_private.wai_pilotos) from public,anon,authenticated;

-- Parches conservadores, se aborta si la versión instalada no tiene las anclas.
create or replace function pg_temp.vision_patch(f regprocedure, a text,b text)
returns void language plpgsql as $f$
declare d text:=pg_get_functiondef(f);
begin
 if position(b in d)>0 then return;end if;
 if (length(d)-length(replace(d,a,'')))/length(a)<>1 then raise exception 'Ancla WAI visión no única: %',f;end if;
 execute replace(d,a,b);
end$f$;
select pg_temp.vision_patch('public.gestlok_chat_wai_recibir_imagen(uuid,text,uuid,uuid,text,text,text,text,text)'::regprocedure,
 $a$return jsonb_build_object('ok',true,'adjunto_estado',estado_foto);$a$,
 $b$perform gestlok_chat_private.wai_vision_recibir(entrada,p);
 return jsonb_build_object('ok',true,'adjunto_estado',estado_foto);$b$);
select pg_temp.vision_patch('gestlok_chat_private.wai_agente_tick(gestlok_chat_private.wai_pilotos)'::regprocedure,
 $a$c=gestlok_chat_private.wai_atencion_ajustes(p.sucursal_id);$a$,
 $b$if gestlok_chat_private.wai_vision_bloquea(gestlok_chat_private.wai_hilo(p)) then return;end if;
 c=gestlok_chat_private.wai_atencion_ajustes(p.sucursal_id);$b$);
select pg_temp.vision_patch('gestlok_chat_private.wai_atencion_tick(gestlok_chat_private.wai_pilotos)'::regprocedure,
 $a$h=gestlok_chat_private.wai_hilo(p);$a$,
 $b$h=gestlok_chat_private.wai_hilo(p);
 if gestlok_chat_private.wai_vision_bloquea(h) then return;end if;$b$);
select pg_temp.vision_patch('gestlok_chat_private.wai_cerrar_hilo(uuid,text)'::regprocedure,
 $a$select * into a from gestlok_chat_private.wai_atencion_hilos where hilo_id=h for update;$a$,
 $b$select * into a from gestlok_chat_private.wai_atencion_hilos where hilo_id=h for update;
 if gestlok_chat_private.wai_vision_bloquea(h) then return false;end if;$b$);
select pg_temp.vision_patch('public.gestlok_chat_wai_bandeja(uuid,text,uuid,text,text)'::regprocedure,
 $a$'adjunto_estado',m.adjunto_estado,$a$,
 $b$'adjunto_estado',m.adjunto_estado,'vision',(select jsonb_build_object('estado',v.estado,'categoria',v.categoria,'revisado',v.reclamo_resuelto_at is not null) from gestlok_chat_private.wai_vision_trabajos v where v.mensaje_id=m.id and v.sucursal_id=p_sucursal),$b$);
select pg_temp.vision_patch('public.gestlok_chat_wai_bandeja(uuid,text,uuid,text,text)'::regprocedure,
 $a$'reclamo_pendiente',exists(select 1 from gestlok_chat_private.wai_pedidos o where o.hilo_id=d.id and o.valoracion='problema' and o.resuelto_at is null),$a$,
 $b$'reclamo_pendiente',(exists(select 1 from gestlok_chat_private.wai_vision_trabajos v where v.hilo_id=d.id and v.sucursal_id=p_sucursal and v.categoria='reclamo' and v.reclamo_resuelto_at is null) or exists(select 1 from gestlok_chat_private.wai_pedidos o where o.hilo_id=d.id and o.valoracion='problema' and o.resuelto_at is null)),$b$);
-- El editor existente obtiene dinámicamente los nuevos defaults desde el servidor.
select pg_temp.vision_patch('gestlok_chat_private.wai_respuestas_default()'::regprocedure,
 $a$$catalog$::jsonb$a$,
 $b$$catalog$::jsonb || '{"imagen_comprobante":{"grupo":"Imágenes recibidas","titulo":"Comprobante de pago","detalle":"Acuse de recibo solamente. No acredita el dinero.","texto":"¡Muchas gracias! Recibimos tu comprobante de pago correctamente. 😊","habilitado":true,"variables":[],"requeridas":[]},"imagen_reclamo":{"grupo":"Imágenes recibidas","titulo":"Reclamo con imagen","detalle":"Deriva al equipo; el reclamo sigue pendiente hasta revisión humana.","texto":"Lamentamos lo sucedido. Recibimos tu imagen y nuestro equipo revisará tu caso para brindarte una solución a la brevedad.","habilitado":true,"variables":[],"requeridas":[]},"imagen_desconocida":{"grupo":"Imágenes recibidas","titulo":"Imagen no identificada","detalle":"Pide más contexto si la imagen es ambigua o no se pudo analizar.","texto":"¡Recibimos tu imagen! ¿Podrías contarnos un poquito más para que podamos ayudarte?","habilitado":true,"variables":[],"requeridas":[]}}'::jsonb$b$);
-- Recuperación sin reanalizar una imagen cuyo consumo es incierto.
select cron.schedule('gestlok-wai-vision','* * * * *','select gestlok_chat_private.wai_vision_despachar()');
commit;
