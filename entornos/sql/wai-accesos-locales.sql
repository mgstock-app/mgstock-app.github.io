-- Cuentas administradas de WAI/Chat. Las contraseñas solo se manejan en Auth.
create table if not exists gestlok_chat_private.local_accounts (
 user_id uuid primary key references auth.users(id) on delete restrict,
 username text not null unique check(username ~ '^[a-z0-9][a-z0-9._-]{2,39}$'),
 sucursal_id uuid not null unique references gestlok_chat_private.sucursales(id) on delete restrict,
 plan text not null check(plan in ('chat','wai')),
 enabled boolean not null default true,
 created_by uuid not null references auth.users(id),
 created_at timestamptz not null default now()
);
create table if not exists gestlok_chat_private.local_contact (
 sucursal_id uuid primary key references gestlok_chat_private.sucursales(id) on delete restrict,
 email text,
 phone text,
 updated_at timestamptz not null default now()
);
create table if not exists gestlok_chat_private.local_login_qr (
 id uuid primary key default gen_random_uuid(),
 secret_hash text not null,
 expires_at timestamptz not null default now()+interval '2 minutes',
 approved_by uuid references gestlok_chat_private.local_accounts(user_id),
 consumed boolean not null default false
);
alter table gestlok_chat_private.local_accounts enable row level security;
alter table gestlok_chat_private.local_contact enable row level security;
alter table gestlok_chat_private.local_login_qr enable row level security;
revoke all on gestlok_chat_private.local_accounts,gestlok_chat_private.local_contact,gestlok_chat_private.local_login_qr from public,anon,authenticated;

-- Un usuario administrado nunca cae en las reglas de acceso heredadas.
-- Los usuarios anteriores conservan exactamente su funcionamiento.
do $$
declare f text;
begin
 select pg_get_functiondef('gestlok_chat_private.nivel(uuid)'::regprocedure) into f;
 if position('local_accounts' in f)=0 then
   f:=replace(f,'if auth.uid() is null or p_sucursal is null then return null; end if;',
'if auth.uid() is null or p_sucursal is null then return null; end if;
 if exists(select 1 from gestlok_chat_private.local_accounts a where a.user_id=auth.uid()) then
   if exists(select 1 from gestlok_chat_private.local_accounts a
     join gestlok_chat_private.sucursales s on s.id=a.sucursal_id
     join gestlok_chat_private.empresas e on e.tenant_id=s.tenant_id and e.habilitada
     join public.docs d on d.tenant_id=s.tenant_id and d.id=s.local_id and d.col=''locales''
     where a.user_id=auth.uid() and a.enabled and a.sucursal_id=p_sucursal)
     then return ''configurar''; end if;
   return null;
 end if;');
   if position('local_accounts' in f)=0 then raise exception 'nivel incompatible';end if;
   execute f;
 end if;
 select pg_get_functiondef('gestlok_chat_private.wai_portal_nivel(uuid)'::regprocedure) into f;
 if position('local_accounts' in f)=0 then
   f:=replace(f,' if not exists(select 1 from gestlok_chat_private.sucursales s',
' if exists(select 1 from gestlok_chat_private.local_accounts a where a.user_id=auth.uid()) then
   if exists(select 1 from gestlok_chat_private.local_accounts a
       where a.user_id=auth.uid() and a.enabled and a.plan=''wai'' and a.sucursal_id=p_sucursal)
       and gestlok_chat_private.wai_rubro_activo(p_sucursal)
       then return gestlok_chat_private.nivel(p_sucursal); end if;
   return null;
 end if;
 if not exists(select 1 from gestlok_chat_private.sucursales s');
   if position('local_accounts' in f)=0 then raise exception 'portal incompatible';end if;
   execute f;
 end if;
 select pg_get_functiondef('public.gestlok_chat_panel_inicio()'::regprocedure) into f;
 if position('local_accounts' in f)=0 then
   f:=replace(f,'  select * into e from gestlok_chat_private.empresas where tenant_id = v_t and habilitada;',
'  if exists(select 1 from gestlok_chat_private.local_accounts a where a.user_id=auth.uid()) then
    select s.tenant_id into v_t from gestlok_chat_private.local_accounts a
      join gestlok_chat_private.sucursales s on s.id=a.sucursal_id
      where a.user_id=auth.uid() and a.enabled and a.plan=''chat'';
    if v_t is null then return jsonb_build_object(''habilitado'', false); end if;
  end if;
  select * into e from gestlok_chat_private.empresas where tenant_id = v_t and habilitada;');
   if position('local_accounts' in f)=0 then raise exception 'panel incompatible';end if;
   execute f;
 end if;
end $$;

-- Un único WhatsApp operativo por local. Los registros anteriores se conservan.
create or replace function gestlok_chat_private.local_one_line()
returns trigger language plpgsql security definer set search_path='' as $$
declare h gestlok_chat_private.whatsapp_premium_habilitaciones;
begin
 if tg_table_name='wai_recepcion_prueba' then
   if not new.activo then return new;end if;
   if tg_op='UPDATE' and old.activo then return new;end if;
   select * into h from gestlok_chat_private.whatsapp_premium_habilitaciones where id=new.habilitacion_id;
 else
   if not new.habilitada or (tg_op='UPDATE' and old.habilitada) then return new;end if;
   if not exists(select 1 from gestlok_chat_private.wai_recepcion_prueba r where r.habilitacion_id=new.id and r.activo) then return new;end if;
   h:=new;
 end if;
 if h.id is null or not h.habilitada then return new;end if;
 perform pg_advisory_xact_lock(hashtextextended(h.tenant_id::text||':'||h.local_id,0));
 if exists(select 1 from gestlok_chat_private.whatsapp_premium_habilitaciones x
     join gestlok_chat_private.wai_recepcion_prueba r on r.habilitacion_id=x.id and r.activo
     where x.tenant_id=h.tenant_id and x.local_id=h.local_id and x.id<>h.id and x.habilitada)
 then raise exception 'Solo puede haber un WhatsApp activo por local. Pausá el anterior primero.' using errcode='23505';end if;
 return new;
end$$;
revoke all on function gestlok_chat_private.local_one_line() from public,anon,authenticated;
drop trigger if exists local_one_line_recepcion on gestlok_chat_private.wai_recepcion_prueba;
create trigger local_one_line_recepcion before insert or update of activo on gestlok_chat_private.wai_recepcion_prueba
 for each row execute function gestlok_chat_private.local_one_line();
drop trigger if exists local_one_line_habilitacion on gestlok_chat_private.whatsapp_premium_habilitaciones;
create trigger local_one_line_habilitacion before update of habilitada on gestlok_chat_private.whatsapp_premium_habilitaciones
 for each row execute function gestlok_chat_private.local_one_line();

create or replace function gestlok_chat_private.local_set_contact(p_sucursal uuid,p_accion text,p_email text,p_numero text)
returns jsonb language plpgsql security definer set search_path='' as $$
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
   insert into gestlok_chat_private.local_contact(sucursal_id,phone) values(s.id,nullif(tel,''))
   on conflict(sucursal_id) do update set phone=excluded.phone,updated_at=now();
   if gestlok_chat_private.wai_rubro_activo(s.id) then
   perform pg_advisory_xact_lock(hashtextextended(s.tenant_id::text||':'||s.local_id,0));
   if tel<>'' then
     select * into h from gestlok_chat_private.whatsapp_premium_habilitaciones x
       where gestlok_chat_private.whatsapp_exclusion_key(x.numero)=gestlok_chat_private.whatsapp_exclusion_key(tel) for update;
     if h.id is not null and (h.tenant_id<>s.tenant_id or h.local_id<>s.local_id) then raise exception 'Ese número ya pertenece a otro local' using errcode='23505';end if;
   end if;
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
end$$;
revoke all on function gestlok_chat_private.local_set_contact(uuid,text,text,text) from public,anon,authenticated;

create or replace function public.gestlok_chat_local_contact(p_sucursal uuid,p_accion text default 'leer',p_email text default null,p_numero text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or not (gestlok_chat_private.es_creadora_chat() or coalesce(gestlok_chat_private.nivel(p_sucursal) in ('configurar','gestionar'),false) or coalesce(gestlok_chat_private.wai_portal_nivel(p_sucursal) in ('configurar','gestionar'),false)) then raise exception 'Sin permiso' using errcode='42501';end if;
 if p_accion='numero' and gestlok_chat_private.wai_rubro_activo(p_sucursal) and not (gestlok_chat_private.es_creadora_chat() or coalesce(gestlok_chat_private.wai_portal_nivel(p_sucursal) in ('configurar','gestionar'),false)) then raise exception 'Sin permiso WAI' using errcode='42501';end if;
 return gestlok_chat_private.local_set_contact(p_sucursal,p_accion,p_email,p_numero);
end$$;
revoke all on function public.gestlok_chat_local_contact(uuid,text,text,text) from public,anon,authenticated;
grant execute on function public.gestlok_chat_local_contact(uuid,text,text,text) to authenticated;

-- Alta/edición de plan transaccional. Únicamente el Edge Function crea/resetea Auth.
create or replace function public.gestlok_chat_local_account_admin(p_accion text default 'listar',
 p_user uuid default null,p_username text default null,p_tenant uuid default null,p_local text default null,
 p_empresa text default null,p_nombre_local text default null,p_plan text default null,p_rubro text default 'gastronomia',
 p_email text default null,p_numero text default null,p_enabled boolean default null)
returns jsonb language plpgsql security definer set search_path='' as $$
#variable_conflict use_column
declare u uuid; s gestlok_chat_private.sucursales; a gestlok_chat_private.local_accounts; v_info jsonb; t uuid:=p_tenant; loc text:=p_local; empresa text; alias text; rubro text;
begin
 if auth.uid() is null or not gestlok_chat_private.es_creadora_chat() then raise exception 'Acceso exclusivo de la creadora' using errcode='42501';end if;
 u:=gestlok_platform.require_admin();
 if p_accion='listar' then
  return coalesce((select jsonb_agg(jsonb_build_object('user_id',a.user_id,'username',a.username,'tenant_id',s.tenant_id,'local_id',s.local_id,'sucursal_id',s.id,'plan',a.plan,'enabled',a.enabled,'email',c.email,'numero',coalesce((select x.numero from gestlok_chat_private.whatsapp_premium_habilitaciones x join gestlok_chat_private.wai_recepcion_prueba r on r.habilitacion_id=x.id and r.activo where x.tenant_id=s.tenant_id and x.local_id=s.local_id and x.habilitada and gestlok_chat_private.wai_rubro_activo(s.id) limit 1),c.phone)) order by a.username)
     from gestlok_chat_private.local_accounts a join gestlok_chat_private.sucursales s on s.id=a.sucursal_id
     left join gestlok_chat_private.local_contact c on c.sucursal_id=s.id),'[]'::jsonb);
 end if;
 if p_accion='crear' then
   alias:=lower(btrim(coalesce(p_username,'')));
   if alias !~ '^[a-z0-9][a-z0-9._-]{2,39}$' or not exists(select 1 from auth.users x
     where x.id=p_user and x.email=alias||'@accesos.gestlok.invalid' and x.email_confirmed_at is not null
       and x.raw_app_meta_data->>'gestlok_local_managed'='true') then raise exception 'Cuenta de acceso inválida' using errcode='22023';end if;
   if p_plan not in ('wai','chat') or p_plan is null then raise exception 'Elegí GESTLOK WAI o Chat';end if;
   if t is null then
     v_info:=public.gestlok_creator_prepare_company(p_empresa,alias||'@accesos.gestlok.invalid','fisica',p_nombre_local);
     t:=(v_info->>'tenant_id')::uuid;loc:=v_info->>'local_id';
   elsif loc is null then
     v_info:=public.gestlok_creator_add_brand_local(t,p_nombre_local,alias||'@accesos.gestlok.invalid');
     t:=(v_info->>'tenant_id')::uuid;loc:=v_info->>'local_id';
   end if;
   select coalesce(e.nombre_publico,v_info->>'empresa',nullif(btrim(p_empresa),''),left(tn.code,80)) into empresa from gestlok_tenancy.tenants tn
     left join gestlok_chat_private.empresas e on e.tenant_id=tn.id where tn.id=t;
   if empresa is null or not exists(select 1 from public.docs d where d.tenant_id=t and d.col='locales' and d.id=loc) then raise exception 'Local inexistente' using errcode='22023';end if;
   perform public.gestlok_chat_admin_habilitar(t,left(empresa,80),jsonb_build_array(jsonb_build_object('local_id',loc)));
   select * into s from gestlok_chat_private.sucursales where tenant_id=t and local_id=loc;
   insert into gestlok_chat_private.local_accounts(user_id,username,sucursal_id,plan,created_by)
     values(p_user,alias,s.id,p_plan,u) returning * into a;
 elsif p_accion in ('editar','reset_password') then
   select * into a from gestlok_chat_private.local_accounts x where x.user_id=p_user for update;
   if a.user_id is null then raise exception 'Cuenta administrada inexistente' using errcode='22023';end if;
   select * into s from gestlok_chat_private.sucursales where id=a.sucursal_id;
   if p_accion='reset_password' then return jsonb_build_object('ok',true,'user_id',a.user_id);end if;
   if p_plan is not null and p_plan not in ('wai','chat') then raise exception 'Plan inválido';end if;
   update gestlok_chat_private.local_accounts set plan=coalesce(p_plan,a.plan),enabled=coalesce(p_enabled,a.enabled)
     where user_id=a.user_id returning * into a;
 else raise exception 'Acción inválida' using errcode='22023';end if;
 if a.enabled and a.plan='wai' then
   if p_rubro not in ('gastronomia','cafeteria','almacen','perfumeria','ferreteria','mascotas','servicios','otro') then raise exception 'Rubro inválido';end if;
   insert into gestlok_chat_private.wai_comercios(sucursal_id,rubro,activo,actualizado_por)
     values(s.id,p_rubro,true,u) on conflict(sucursal_id) do update set activo=true,actualizado_at=now(),actualizado_por=u;
   insert into gestlok_chat_private.wai_atencion_config(sucursal_id,pregunta,opciones,agente_activo)
     values(s.id,'¿En qué podemos ayudarte?','[{"id":"op1","label":"Consultar productos y precios","respuesta":"","humano":true},{"id":"op2","label":"Hablar con una persona","respuesta":"","humano":true}]',true) on conflict(sucursal_id) do nothing;
 elsif a.plan='chat' or not a.enabled then
   update gestlok_chat_private.wai_comercios set activo=false,actualizado_at=now(),actualizado_por=u where sucursal_id=s.id;
   update gestlok_chat_private.wai_pilotos set cancelado=true where sucursal_id=s.id and not cancelado;
 end if;
 if p_email is not null then perform gestlok_chat_private.local_set_contact(s.id,'email',p_email,null);end if;
 if p_numero is not null and a.enabled then perform gestlok_chat_private.local_set_contact(s.id,'numero',null,p_numero);end if;
 return jsonb_build_object('ok',true,'user_id',a.user_id,'username',a.username,'tenant_id',s.tenant_id,'local_id',s.local_id,'sucursal_id',s.id,'slug',s.slug,'plan',a.plan,'enabled',a.enabled);
end$$;
revoke all on function public.gestlok_chat_local_account_admin(text,uuid,text,uuid,text,text,text,text,text,text,text,boolean) from public,anon,authenticated;
grant execute on function public.gestlok_chat_local_account_admin(text,uuid,text,uuid,text,text,text,text,text,text,text,boolean) to authenticated;

-- Estado de la cuenta propia; la identidad Google se consulta en Auth, no en metadatos editables.
create or replace function public.gestlok_chat_local_account_me()
returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('username',a.username,'plan',a.plan,'enabled',a.enabled and e.habilitada and
   case when a.plan='wai' then gestlok_chat_private.wai_rubro_activo(s.id) else true end,
   'local',s.nombre,'empresa',e.nombre_publico,'slug',s.slug,
   'google',exists(select 1 from auth.identities i where i.user_id=a.user_id and i.provider='google' and coalesce(i.identity_data->>'email_verified','false')='true'))
 from gestlok_chat_private.local_accounts a join gestlok_chat_private.sucursales s on s.id=a.sucursal_id
 join gestlok_chat_private.empresas e on e.tenant_id=s.tenant_id where a.user_id=auth.uid()
$$;
revoke all on function public.gestlok_chat_local_account_me() from public,anon,authenticated;
grant execute on function public.gestlok_chat_local_account_me() to authenticated;

-- QR de doble secreto: el QR contiene solo el identificador público; el navegador que lo generó
-- conserva un secreto aleatorio. Aprobación desde otra sesión local, caducidad y consumo único.
create or replace function public.gestlok_chat_local_qr_start()
returns jsonb language plpgsql security definer set search_path='' as $$
declare secret text:=encode(extensions.gen_random_bytes(32),'hex'); q uuid;
begin
 delete from gestlok_chat_private.local_login_qr where expires_at<now();
 if (select count(*) from gestlok_chat_private.local_login_qr where not consumed)>=500 then raise exception 'Demasiadas solicitudes; reintentá en dos minutos';end if;
 insert into gestlok_chat_private.local_login_qr(secret_hash) values(encode(sha256(convert_to(secret,'UTF8')),'hex')) returning id into q;
 return jsonb_build_object('id',q,'secret',secret);
end$$;
revoke all on function public.gestlok_chat_local_qr_start() from public,anon,authenticated;
grant execute on function public.gestlok_chat_local_qr_start() to service_role;

create or replace function public.gestlok_chat_local_qr_approve(p_id uuid)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 if not coalesce((public.gestlok_chat_local_account_me()->>'enabled')::boolean,false) then raise exception 'Ingresá desde un teléfono con una cuenta de local habilitada' using errcode='42501';end if;
 update gestlok_chat_private.local_login_qr set approved_by=auth.uid()
 where id=p_id and expires_at>now() and approved_by is null and not consumed;
 if not found then raise exception 'El QR venció o ya fue utilizado' using errcode='22023';end if;
 return true;
end$$;
revoke all on function public.gestlok_chat_local_qr_approve(uuid) from public,anon,authenticated;
grant execute on function public.gestlok_chat_local_qr_approve(uuid) to authenticated;

create or replace function public.gestlok_chat_local_qr_claim(p_id uuid,p_secret text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare q gestlok_chat_private.local_login_qr; a gestlok_chat_private.local_accounts; mail text;
begin
 if p_secret is null or p_secret !~ '^[a-f0-9]{64}$' then return jsonb_build_object('state','invalid');end if;
 select * into q from gestlok_chat_private.local_login_qr where id=p_id and not consumed and expires_at>now()
   and secret_hash=encode(sha256(convert_to(p_secret,'UTF8')),'hex') for update;
 if q.id is null then return jsonb_build_object('state','invalid');end if;
 if q.approved_by is null then return jsonb_build_object('state','pending');end if;
 select * into a from gestlok_chat_private.local_accounts where user_id=q.approved_by and enabled for update;
 if a.user_id is null or not exists(select 1 from gestlok_chat_private.sucursales s join gestlok_chat_private.empresas e on e.tenant_id=s.tenant_id and e.habilitada where s.id=a.sucursal_id and (a.plan='chat' or gestlok_chat_private.wai_rubro_activo(s.id))) then return jsonb_build_object('state','invalid');end if;
 select email into mail from auth.users where id=a.user_id and email_confirmed_at is not null;
 if mail is null then return jsonb_build_object('state','invalid');end if;
 update gestlok_chat_private.local_login_qr set consumed=true where id=q.id;
 return jsonb_build_object('state','approved','email',mail,'user_id',a.user_id,'plan',a.plan);
end$$;
revoke all on function public.gestlok_chat_local_qr_claim(uuid,text) from public,anon,authenticated;
grant execute on function public.gestlok_chat_local_qr_claim(uuid,text) to service_role;
