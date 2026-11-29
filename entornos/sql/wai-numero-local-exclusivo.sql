-- Un solo WhatsApp por local habilitado; quitar/reemplazar conserva cuenta e historial.
-- La misma operación se usa en Mi cuenta y en administración. No modifica datos existentes.
CREATE OR REPLACE FUNCTION gestlok_chat_private.local_set_contact(p_sucursal uuid, p_accion text, p_email text, p_numero text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare s gestlok_chat_private.sucursales; h gestlok_chat_private.whatsapp_premium_habilitaciones; tel text; mail text; u uuid:=auth.uid();
begin
 select * into s from gestlok_chat_private.sucursales where id=p_sucursal;
 if s.id is null or u is null then raise exception 'Local inexistente' using errcode='42501';end if;
 if p_accion='email' then
   mail:=lower(btrim(coalesce(p_email,'')));
   if mail<>'' and (length(mail)>254 or mail !~ '^[a-z0-9._%+\-]+@[a-z0-9\-]+(\.[a-z0-9\-]+)+$') then raise exception 'Email inválido' using errcode='22023';end if;
   insert into gestlok_chat_private.local_contact(sucursal_id,email) values(s.id,nullif(mail,''))
   on conflict(sucursal_id) do update set email=excluded.email,updated_at=now();
 elsif p_accion='numero' then
   tel:=regexp_replace(btrim(coalesce(p_numero,'')),'[ ()-]','','g');
   if tel<>'' and (tel !~ '^\+[1-9][0-9]{7,14}$' or (tel like '+54%' and tel !~ '^\+54(9)?[0-9]{10}$')) then raise exception 'Ingresá el número internacional completo' using errcode='22023';end if;
   perform pg_advisory_xact_lock(hashtextextended(s.tenant_id::text||':'||s.local_id,0));
   insert into gestlok_chat_private.local_contact(sucursal_id,phone) values(s.id,nullif(tel,''))
   on conflict(sucursal_id) do update set phone=excluded.phone,updated_at=now();
   if gestlok_chat_private.wai_rubro_activo(s.id) then
   if tel<>'' then
     select * into h from gestlok_chat_private.whatsapp_premium_habilitaciones x
       where gestlok_chat_private.whatsapp_exclusion_key(x.numero)=gestlok_chat_private.whatsapp_exclusion_key(tel) for update;
     if h.id is not null and (h.tenant_id<>s.tenant_id or h.local_id<>s.local_id) then raise exception 'Ese número ya pertenece a otro local' using errcode='23505';end if;
   end if;
   -- Invalidar el QR y cualquier sesión previa de las líneas que se quitan.
   update gestlok_chat_private.wai_sesiones w set revision=gen_random_uuid(),orden='qr_forzado',solicitada_at=now(),estado='sin_senal',senal_at=null,wa_verificada_at=null,qr=null,qr_vence=null,opciones_at=null,imagenes_at=null,salsas_at=null,multi_at=null,multi_revision=null
     from gestlok_chat_private.whatsapp_premium_habilitaciones x join gestlok_chat_private.wai_recepcion_prueba r on r.habilitacion_id=x.id and r.activo
     where w.habilitacion_id=x.id and x.tenant_id=s.tenant_id and x.local_id=s.local_id and (h.id is null or x.id<>h.id);
   -- Pausar solo los números anteriores de ESTE local; no se borra su historial ni se migra su sesión.
   update gestlok_chat_private.wai_recepcion_prueba r set activo=false,desde=now(),actualizado_por=u
     from gestlok_chat_private.whatsapp_premium_habilitaciones x
     where r.habilitacion_id=x.id and x.tenant_id=s.tenant_id and x.local_id=s.local_id and r.activo
       and (h.id is null or r.habilitacion_id<>h.id);
   update gestlok_chat_private.wai_pilotos p set cancelado=true from gestlok_chat_private.whatsapp_premium_habilitaciones x
     where p.habilitacion_id=x.id and x.tenant_id=s.tenant_id and x.local_id=s.local_id and not p.cancelado and (h.id is null or x.id<>h.id);
   if tel<>'' then
     if h.id is null then
       insert into gestlok_chat_private.whatsapp_premium_habilitaciones(tenant_id,local_id,numero,creada_por,actualizada_por)
         values(s.tenant_id,s.local_id,tel,u,u) returning * into h;
     elsif not h.habilitada then
       update gestlok_chat_private.whatsapp_premium_habilitaciones set habilitada=true,actualizada_at=now(),actualizada_por=u where id=h.id;
     end if;
     -- Reutilizar un número anteriormente quitado exige un QR nuevo.
     update gestlok_chat_private.wai_sesiones w set revision=gen_random_uuid(),orden='qr_forzado',solicitada_at=now(),estado='sin_senal',senal_at=null,wa_verificada_at=null,qr=null,qr_vence=null,opciones_at=null,imagenes_at=null,salsas_at=null,multi_at=null,multi_revision=null
       where w.habilitacion_id=h.id and not exists(select 1 from gestlok_chat_private.wai_recepcion_prueba r where r.habilitacion_id=h.id and r.activo);
     insert into gestlok_chat_private.wai_recepcion_prueba(habilitacion_id,activo,actualizado_por) values(h.id,true,u)
     on conflict(habilitacion_id) do update set activo=true,desde=now(),actualizado_por=u where not wai_recepcion_prueba.activo;
   end if;
   end if;
 elsif p_accion<>'leer' then raise exception 'Acción inválida' using errcode='22023';end if;
 return jsonb_build_object('email',(select c.email from gestlok_chat_private.local_contact c where c.sucursal_id=s.id),
   'numero',coalesce((select x.numero from gestlok_chat_private.whatsapp_premium_habilitaciones x
      join gestlok_chat_private.wai_recepcion_prueba r on r.habilitacion_id=x.id and r.activo
      where x.tenant_id=s.tenant_id and x.local_id=s.local_id and x.habilitada and gestlok_chat_private.wai_rubro_activo(s.id) order by x.actualizada_at desc limit 1),(select c.phone from gestlok_chat_private.local_contact c where c.sucursal_id=s.id)),
   'wai',gestlok_chat_private.wai_rubro_activo(s.id));
end$function$;

CREATE OR REPLACE FUNCTION public.gestlok_chat_wai_admin_comercial(p_accion text DEFAULT 'listar'::text, p_tenant uuid DEFAULT NULL::uuid, p_local text DEFAULT NULL::text, p_numero text DEFAULT NULL::text, p_id uuid DEFAULT NULL::uuid, p_activo boolean DEFAULT NULL::boolean, p_rubro text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
#variable_conflict use_column
declare u uuid; s gestlok_chat_private.sucursales; e gestlok_chat_private.empresas; h gestlok_chat_private.whatsapp_premium_habilitaciones; tel text; nom text;
begin
 if auth.uid() is null or not gestlok_chat_private.es_creadora_chat() then raise exception 'Solo administradora' using errcode='42501';end if;
 u=gestlok_platform.require_admin();
 if p_accion in ('local','registrar','numero') then
  if p_activo is null then raise exception 'Estado inválido';end if;
  select coalesce(nullif(btrim(d.data->>'nombre'),''),d.id) into nom from public.docs d where d.tenant_id=p_tenant and d.col='locales' and d.id=p_local;
  if not found then raise exception 'Local inexistente';end if;
  select * into s from gestlok_chat_private.sucursales x where x.tenant_id=p_tenant and x.local_id=p_local;
  if p_accion='local' and p_activo and s.id is null then
   select * into e from gestlok_chat_private.empresas where tenant_id=p_tenant;
   if e.tenant_id is not null and not e.habilitada then raise exception 'Esta empresa tiene deshabilitada la configuración compartida de Chat';end if;
   -- Only create missing configuration. The new public web chat remains closed.
   perform public.gestlok_chat_admin_habilitar(p_tenant,coalesce(nullif(btrim(e.nombre_publico),''),(select left(coalesce(nullif(btrim(p.name),''),t.code),80) from gestlok_tenancy.tenants t left join gestlok_platform.companies p on p.tenant_id=t.id where t.id=p_tenant)),jsonb_build_array(jsonb_build_object('local_id',p_local,'nombre',nom)));
   select * into s from gestlok_chat_private.sucursales x where x.tenant_id=p_tenant and x.local_id=p_local;
  end if;
  if s.id is null then raise exception 'Primero activá el local en WAI';end if;
  if p_accion='local' then
   if p_rubro is null or p_rubro not in ('gastronomia','cafeteria','almacen','perfumeria','ferreteria','mascotas','servicios','otro') then raise exception 'Rubro inválido';end if;
   if p_activo and not exists(select 1 from gestlok_chat_private.empresas x where x.tenant_id=p_tenant and x.habilitada) then raise exception 'Configuración compartida de la empresa no disponible';end if;
   insert into gestlok_chat_private.wai_comercios(sucursal_id,rubro,activo,actualizado_por) values(s.id,p_rubro,p_activo,u)
   on conflict(sucursal_id) do update set activo=excluded.activo,actualizado_at=clock_timestamp(),actualizado_por=u;
   if p_activo then
    -- New WAI activation enables the incoming assistant; settings remain editable.
    insert into gestlok_chat_private.wai_atencion_config(sucursal_id,pregunta,opciones,agente_activo)
    values(s.id,'¿En qué podemos ayudarte?','[{"id":"op1","label":"Consultar productos y precios","respuesta":"","humano":true},{"id":"op2","label":"Hablar con una persona","respuesta":"","humano":true}]',true) on conflict(sucursal_id) do nothing;
   else
    update gestlok_chat_private.wai_pilotos set cancelado=true where sucursal_id=s.id and not cancelado and vence_at>now();
   end if;
  elsif p_accion='registrar' then
   if not p_activo or not gestlok_chat_private.wai_rubro_activo(s.id) then raise exception 'Activá el local primero';end if;
   tel=regexp_replace(btrim(coalesce(p_numero,'')),'[ ()-]','','g');
   if tel !~ '^\+[1-9][0-9]{7,14}$' or (tel like '+54%' and tel !~ '^\+54(9)?[0-9]{10}$') then raise exception 'Ingresá el número internacional completo';end if;
   perform gestlok_chat_private.local_set_contact(s.id,'numero',null,tel);
  elsif p_accion='numero' then
   perform pg_advisory_xact_lock(hashtextextended(s.tenant_id::text||':'||s.local_id,0));
   select * into h from gestlok_chat_private.whatsapp_premium_habilitaciones where id=p_id and tenant_id=p_tenant and local_id=p_local for update;
   if h.id is null then raise exception 'Número no asignado a este local';end if;
   if not exists(select 1 from gestlok_chat_private.wai_recepcion_prueba where habilitacion_id=h.id) then raise exception 'Número no registrado en WAI';end if;
   if p_activo then
    if not gestlok_chat_private.wai_rubro_activo(s.id) then raise exception 'Activá el local primero';end if;
    perform gestlok_chat_private.local_set_contact(s.id,'numero',null,h.numero);
   else
    if exists(select 1 from gestlok_chat_private.wai_recepcion_prueba where habilitacion_id=h.id and activo) then
     update gestlok_chat_private.wai_sesiones w set revision=gen_random_uuid(),orden='qr_forzado',solicitada_at=now(),estado='sin_senal',senal_at=null,wa_verificada_at=null,qr=null,qr_vence=null,opciones_at=null,imagenes_at=null,salsas_at=null,multi_at=null,multi_revision=null where w.habilitacion_id=h.id;
     update gestlok_chat_private.wai_recepcion_prueba set activo=false,desde=clock_timestamp(),actualizado_por=u where habilitacion_id=h.id and activo;
     update gestlok_chat_private.local_contact set phone=null,updated_at=now() where sucursal_id=s.id and gestlok_chat_private.whatsapp_exclusion_key(phone)=gestlok_chat_private.whatsapp_exclusion_key(h.numero);
    end if;
    update gestlok_chat_private.wai_pilotos set cancelado=true where habilitacion_id=h.id and not cancelado and vence_at>now();
   end if;
  end if;
 elsif p_accion is distinct from 'listar' then raise exception 'Acción inválida';end if;
 return coalesce((select jsonb_agg(jsonb_build_object('tenant',d.tenant_id,'local_id',d.id,'id',s.id,'slug',s.slug,'empresa',coalesce(nullif(nullif(btrim(e.nombre_publico),''),t.code),(select nullif(btrim(p.name),'') from gestlok_platform.companies p where p.tenant_id=t.id),t.code),'nombre',coalesce(s.nombre,nullif(btrim(d.data->>'nombre'),''),d.id),
  'rubro',c.rubro,'activo',coalesce(c.activo,false) and coalesce(e.habilitada,false),
  'numeros',coalesce((select jsonb_agg(jsonb_build_object('id',h.id,'numero',h.numero,'registrado',r.habilitacion_id is not null,'activo',coalesce(r.activo,false) and h.habilitada,'global_activo',h.habilitada,
    'estado',case when r.habilitacion_id is null then 'no_registrado' when not r.activo or not h.habilitada or not coalesce(c.activo,false) then 'pausado'
     when w.habilitacion_id is null then 'sin_conector'
     when w.senal_at is null or w.senal_at< h.actualizada_at or w.senal_at<=now()-interval '90 seconds' then 'sin_senal'
     when w.estado='conectado' and (w.wa_verificada_at is null or w.wa_verificada_at<=now()-interval '35 seconds') then 'verificando'
     when w.estado='qr' and coalesce(w.qr_vence<=now(),true) then 'qr_vencido' else w.estado end)
    order by h.numero) from gestlok_chat_private.whatsapp_premium_habilitaciones h left join gestlok_chat_private.wai_recepcion_prueba r on r.habilitacion_id=h.id left join gestlok_chat_private.wai_sesiones w on w.habilitacion_id=h.id
    where h.tenant_id=d.tenant_id and h.local_id=d.id),'[]'::jsonb))
  order by coalesce(nullif(nullif(btrim(e.nombre_publico),''),t.code),(select nullif(btrim(p.name),'') from gestlok_platform.companies p where p.tenant_id=t.id),t.code),d.data->>'nombre') from public.docs d join gestlok_tenancy.tenants t on t.id=d.tenant_id
  left join gestlok_chat_private.empresas e on e.tenant_id=d.tenant_id left join gestlok_chat_private.sucursales s on s.tenant_id=d.tenant_id and s.local_id=d.id
  left join gestlok_chat_private.wai_comercios c on c.sucursal_id=s.id where d.col='locales'),'[]'::jsonb);
end$function$;

CREATE OR REPLACE FUNCTION public.gestlok_chat_wai_central_sync(p_clave text, p_instancia uuid, p_accion text DEFAULT 'sincronizar'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare c gestlok_chat_private.wai_servidor_central; l record; k text; k_hash text; resultado jsonb:='[]'::jsonb;
begin
 if p_clave is null or p_clave !~ '^[a-f0-9]{64}$' or p_instancia is null
 or not coalesce((select habilitado from gestlok_chat_private.wai_piloto_entorno where id),false) then return null;end if;
 select * into c from gestlok_chat_private.wai_servidor_central where id and clave_hash=encode(sha256(convert_to(p_clave,'UTF8')),'hex') for update;
 if not found then return null;end if;
 if c.instancia is distinct from p_instancia and c.vence_at>clock_timestamp() then return jsonb_build_object('ok',false,'ocupado',true);end if;
 if p_accion='liberar' then
  if c.instancia=p_instancia then
   update gestlok_chat_private.wai_servidor_central set instancia=null,vence_at=null where id;
   update gestlok_chat_private.wai_sesiones set estado='sin_senal',senal_at=null,wa_verificada_at=null,qr=null,qr_vence=null,opciones_at=null,multi_at=null
   where central_instancia=p_instancia;
  end if;
  return jsonb_build_object('ok',true);
 elsif p_accion is distinct from 'sincronizar' then return null;end if;
 update gestlok_chat_private.wai_servidor_central set instancia=p_instancia,senal_at=clock_timestamp(),vence_at=clock_timestamp()+interval '45 seconds' where id;
 -- Paused / removed lines stop receiving and no longer have a live signal.
 update gestlok_chat_private.wai_sesiones w set estado='sin_senal',senal_at=null,wa_verificada_at=null,qr=null,qr_vence=null,opciones_at=null,multi_at=null
 where w.central_instancia is not null and not exists(select 1 from gestlok_chat_private.wai_central_lineas() a where a.id=w.habilitacion_id) and w.senal_at is not null;
 for l in select * from gestlok_chat_private.wai_central_lineas() order by id loop
  k=encode(extensions.hmac(convert_to('wai-central-v1:'||p_instancia::text||':'||l.id::text,'UTF8'),decode(p_clave,'hex'),'sha256'),'hex');
  k_hash=encode(sha256(convert_to(k,'UTF8')),'hex');
  -- First enrollment transfers control from the manually configured connector.
  -- Same line ID keeps the private WhatsApp credentials on the same machine.
  insert into gestlok_chat_private.wai_sesiones(habilitacion_id,clave_hash,central_instancia)
  values(l.id,k_hash,p_instancia)
  on conflict(habilitacion_id) do update set clave_hash=excluded.clave_hash,central_instancia=excluded.central_instancia,
  revision=gen_random_uuid(),orden=case when wai_sesiones.orden='qr_forzado' then 'qr_forzado' else 'reconectar' end,solicitada_at=clock_timestamp(),estado='sin_senal',senal_at=null,wa_verificada_at=null,
  qr=null,qr_vence=null,opciones_at=null,imagenes_at=null,salsas_at=null,multi_at=null,multi_revision=null
  where wai_sesiones.clave_hash is distinct from excluded.clave_hash or wai_sesiones.central_instancia is distinct from excluded.central_instancia;
  resultado=resultado||jsonb_build_array(jsonb_build_object('id',l.id,'number',l.numero,'key',k));
 end loop;
 return jsonb_build_object('ok',true,'sessions',resultado,'lease_seconds',45);
end$function$;
