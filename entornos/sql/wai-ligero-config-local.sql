-- WAI ligero como capacidad por local. No hay altas de oficio ni se toca WAI Web.
-- No abre líneas, pilotos, QR, respaldo ni motor; futuras líneas siguen los guards existentes.
begin;
create or replace function gestlok_chat_private.wai_ligero_url_valida(u text)
returns boolean language sql immutable set search_path='' as $f$
 select coalesce(length(u) between 12 and 900 and u=btrim(u)
 and u~*'^https://([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?[.])+[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?([/?#][^[:space:][:cntrl:]]*)?$'
 and position(chr(92) in u)=0
 and u!~*'^https://([0-9]+[.]){3}[0-9]+([/?#]|$)',false)
$f$;
create or replace function gestlok_chat_private.wai_ligero_plantilla_valida(t text,u text)
returns boolean language sql immutable set search_path='' as $f$
 select coalesce(length(btrim(t)) between 1 and 850
 and length(t)-length(replace(t,'{{enlace}}',''))=length('{{enlace}}')
 and t!~*'https?://' and length(replace(t,'{{enlace}}',u))<=1000,false)
$f$;
create or replace function gestlok_chat_private.wai_ligero_bienvenida_url_valida(u text,slug text)
returns boolean language sql immutable set search_path='' as $f$
 select gestlok_chat_private.wai_ligero_url_valida(u)
 and (u!~*'^https://(www[.])?gestlok[.]com[.]ar([/?#]|$)'
 or u='https://gestlok.com.ar/chat/?s='||slug)
$f$;
create table if not exists gestlok_chat_private.wai_ligero_config_local(
 sucursal_id uuid primary key references gestlok_chat_private.sucursales(id) on delete cascade,
 habilitado boolean not null default false,
 bienvenida_url text not null check(gestlok_chat_private.wai_ligero_url_valida(bienvenida_url)),
 bienvenida_plantilla text not null check(gestlok_chat_private.wai_ligero_plantilla_valida(bienvenida_plantilla,bienvenida_url)),
 actualizado_por uuid not null, actualizado_at timestamptz not null default clock_timestamp(),
 autorizado_por uuid, autorizado_at timestamptz,
 check((not habilitado and autorizado_por is null and autorizado_at is null) or
       (habilitado and autorizado_por is not null and autorizado_at is not null))
);
alter table gestlok_chat_private.wai_ligero_config_local enable row level security;
revoke all on gestlok_chat_private.wai_ligero_config_local from public,anon,authenticated;
-- The existing two Mi Gusto locals deliberately keep the previous behavior,
-- even if no new configuration exists. No implicit enrollment of their siblings.
create or replace function gestlok_chat_private.wai_ligero_legacy(s uuid)
returns boolean language sql stable set search_path='' as $f$
 select exists(select 1 from gestlok_chat_private.sucursales x where x.id=s
  and x.slug in ('mi-gusto-munro','mi-gusto-torcuato') and gestlok_chat_private.es_marca_mi_gusto(x.tenant_id))
$f$;
create or replace function gestlok_chat_private.wai_web_ligero(s uuid)
returns boolean language sql stable set search_path='' as $f$
 select case when gestlok_chat_private.wai_ligero_legacy(s) then true
  else exists(select 1 from gestlok_chat_private.wai_ligero_config_local c where c.sucursal_id=s and c.habilitado) end
$f$;
-- Keep the old Mi Gusto helper unchanged: unrelated order/franchise logic
-- still calls it. The new lightweight path resolves its own local's URL.
create or replace function gestlok_chat_private.wai_ligero_enlace_pedido(s uuid)
returns text language sql stable set search_path='' as $f$
 select case when gestlok_chat_private.wai_ligero_legacy(s) then gestlok_chat_private.wai_migusto_enlace(s)
 when gestlok_chat_private.wai_web_ligero(s) then
  (select e.url from gestlok_chat_private.wai_enlaces_pedidos e where e.sucursal_id=s and gestlok_chat_private.wai_ligero_url_valida(e.url))
 end
$f$;
create or replace function gestlok_chat_private.wai_ligero_texto_pedido(s uuid,u text)
returns text language plpgsql stable set search_path='' as $f$
declare t text;
begin
 if gestlok_chat_private.wai_ligero_legacy(s) then
  return '¡Hola! Para realizar tu pedido, ingresá a nuestra tienda online.'||chr(10)||'*'||u||'*';end if;
 if not gestlok_chat_private.wai_web_ligero(s) or not gestlok_chat_private.wai_ligero_url_valida(u) then return null;end if;
 t:=gestlok_chat_private.wai_pedido_texto_efectivo(s);
 return case when gestlok_chat_private.wai_ligero_plantilla_valida(t,u) then replace(t,'{{enlace}}',u)
 else 'Para realizar tu pedido, ingresá a: '||u end;
end$f$;
create or replace function gestlok_chat_private.wai_ligero_texto_bienvenida(s uuid)
returns text language plpgsql stable set search_path='' as $f$
declare slug text;
begin
 if gestlok_chat_private.wai_ligero_legacy(s) then
  select x.slug into slug from gestlok_chat_private.sucursales x where x.id=s and x.activa;
  return '¡Hola!  Para consultar nuestra carta, promociones y realizar tu pedido, ingresá a:'||chr(10)||'https://gestlok.com.ar/chat/?s='||slug||chr(10)||chr(10)||'Si necesitás atención de una persona, escribinos por acá.';
 end if;
 return (select replace(c.bienvenida_plantilla,'{{enlace}}',c.bienvenida_url)
  from gestlok_chat_private.sucursales x join gestlok_chat_private.wai_ligero_config_local c on c.sucursal_id=x.id and c.habilitado
  where x.id=s and x.activa and gestlok_chat_private.wai_ligero_bienvenida_url_valida(c.bienvenida_url,x.slug));
end$f$;
-- Do not use food/product names as purchase signals in a generic business.
-- Bare greetings, questions, complaints, order tracking and payment fragments
-- must not cause an unsolicited order link. Existing Mi Gusto intent is exact.
create or replace function gestlok_chat_private.wai_ligero_intencion(s uuid,t text)
returns boolean language plpgsql stable set search_path='' as $f$
declare n text:=gestlok_chat_private.wai_normalizar(t);
begin
 if gestlok_chat_private.wai_ligero_legacy(s) then
  return coalesce(gestlok_chat_private.wai_migusto_intencion(t,false),false)
   or n ~ '^(hola|buenas|buen dia|buenas tardes|buenas noches)( y)? (el |un )?(pedido|pedir)$'
   or n ~ '^(hola |buenas |buen dia |buenas tardes |buenas noches )?(quiero|quisiera|necesito|queria) (hacer |realizar )?(un |otro )?pedido$';
 end if;
 if not gestlok_chat_private.wai_web_ligero(s) or coalesce(n,'')='' or gestlok_chat_private.wai_regreso_problema(t) then return false;end if;
 if n ~ '^(hola|buenas|buen dia|buenas tardes|buenas noches)( y)? (el |un )?(pedido|pedir)$' then return true;end if;
 if n ~ '\m(persona|humano|gerente|operador|reclamo|problema|queja|cancelar|devolver|reembolso|ayuda|error|no quiero|no puedo|no funciona|no me deja|ya pague|ya pedi|ya compre|comprobante|mi pedido|el pedido|seguimiento|estado del pedido|cuando llega|cuanto tarda|cuanto cuesta|cuanto sale|cuanto valen|precio|precios|tienen|hay|aceptan|como pago|horario|ubicacion|consultar)\M' then return false;end if;
 return coalesce(n in ('pedido','pedir','otro pedido')
  or n ~ '^(hola |buenas |buen dia |buenas tardes |buenas noches )?(quiero|quisiera|necesito|queria) (hacer |realizar )?(un |otro )?pedido$'
  or n ~ '\m(hacer (un |otro )?pedido|realizar (un |otro )?pedido|te puedo pedir|puedo pedir|podria pedir|quisiera pedir|quiero pedir|queria pedir|quiero comprar|quisiera comprar|quiero encargar|quisiera encargar|me gustaria comprar|me gustaria pedir|te encargo|les encargo|te pido|les pido)\M',false);
end$f$;
revoke all on function gestlok_chat_private.wai_ligero_url_valida(text),gestlok_chat_private.wai_ligero_plantilla_valida(text,text),gestlok_chat_private.wai_ligero_bienvenida_url_valida(text,text),gestlok_chat_private.wai_ligero_legacy(uuid),gestlok_chat_private.wai_web_ligero(uuid),gestlok_chat_private.wai_ligero_enlace_pedido(uuid),gestlok_chat_private.wai_ligero_texto_pedido(uuid,text),gestlok_chat_private.wai_ligero_texto_bienvenida(uuid),gestlok_chat_private.wai_ligero_intencion(uuid,text) from public,anon,authenticated;

-- An explicit two-step platform-administrator change, scoped to one real local.
-- Preparing/revising config always disarms it; authorized URL ownership and
-- usability must be independently checked before confirming.
create or replace function public.gestlok_chat_wai_ligero_admin(
 p_tenant uuid,p_local text,p_accion text default 'obtener',p_url text default null,
 p_plantilla text default null,p_confirma boolean default false)
returns jsonb language plpgsql security definer set search_path='' as $f$
declare u uuid; s uuid; slug text; c gestlok_chat_private.wai_ligero_config_local; url text; t text; legado boolean;
begin
 if auth.uid() is null or not gestlok_chat_private.es_creadora_chat() then raise exception 'Solo administradora' using errcode='42501';end if;
 u:=gestlok_platform.require_admin();
 if u is null or p_accion is null or p_accion not in ('obtener','preparar','autorizar','desautorizar') then raise exception 'Acción inválida' using errcode='22023';end if;
 select x.id,x.slug into s,slug from gestlok_chat_private.sucursales x where x.tenant_id=p_tenant and x.local_id=p_local and x.activa;
 if not found then raise exception 'Local no perteneciente a empresa' using errcode='42501';end if;
 legado:=gestlok_chat_private.wai_ligero_legacy(s);
 if p_accion<>'obtener' then
  if legado then raise exception 'Los locales ligeros existentes conservan su configuración actual' using errcode='22023';end if;
  if coalesce((select habilitado from gestlok_chat_private.wai_piloto_entorno where id),false)
  or coalesce((select habilitado from gestlok_chat_private.wai_piloto_consumo where id),false)
  or gestlok_chat_private.wai_respaldo_habilitado()
  then raise exception 'Pausá los motores antes de modificar el modo del local' using errcode='42501';end if;
 end if;
 if p_accion='preparar' then
  url:=btrim(p_url);t:=btrim(coalesce(p_plantilla,'¡Hola! Para consultar nuestros productos y servicios, ingresá a:'||chr(10)||'{{enlace}}'||chr(10)||chr(10)||'Si necesitás atención de una persona, escribinos por acá.'));
  if not coalesce(gestlok_chat_private.wai_ligero_bienvenida_url_valida(url,slug),false)
  or not gestlok_chat_private.wai_ligero_plantilla_valida(t,url) then raise exception 'Enlace HTTPS y plantilla del local inválidos' using errcode='22023';end if;
  insert into gestlok_chat_private.wai_ligero_config_local(sucursal_id,bienvenida_url,bienvenida_plantilla,actualizado_por)
  values(s,url,t,u) on conflict(sucursal_id) do update set bienvenida_url=excluded.bienvenida_url,bienvenida_plantilla=excluded.bienvenida_plantilla,
  habilitado=false,autorizado_por=null,autorizado_at=null,actualizado_por=u,actualizado_at=clock_timestamp();
 elsif p_accion='autorizar' then
  if p_confirma is distinct from true or not coalesce(gestlok_chat_private.wai_rubro_activo(s),false)
  or not coalesce(gestlok_chat_private.wai_riesgo_ok(s),false) then raise exception 'Confirmación y habilitación WAI requeridas' using errcode='42501';end if;
  update gestlok_chat_private.wai_ligero_config_local set habilitado=true,autorizado_por=u,autorizado_at=clock_timestamp(),actualizado_por=u,actualizado_at=clock_timestamp()
  where sucursal_id=s and gestlok_chat_private.wai_ligero_bienvenida_url_valida(bienvenida_url,slug) and gestlok_chat_private.wai_ligero_plantilla_valida(bienvenida_plantilla,bienvenida_url);
  if not found then raise exception 'Prepará y verificá el enlace primero' using errcode='22023';end if;
 elsif p_accion='desautorizar' then
  if p_confirma is distinct from true then raise exception 'Confirmación requerida' using errcode='42501';end if;
  update gestlok_chat_private.wai_ligero_config_local set habilitado=false,autorizado_por=null,autorizado_at=null,actualizado_por=u,actualizado_at=clock_timestamp() where sucursal_id=s;
 end if;
 select * into c from gestlok_chat_private.wai_ligero_config_local where sucursal_id=s;
 select e.url into url from gestlok_chat_private.wai_enlaces_pedidos e where e.sucursal_id=s and gestlok_chat_private.wai_ligero_url_valida(e.url);
 return jsonb_build_object('sucursal_id',s,'legado',legado,'habilitado',legado or coalesce(c.habilitado,false),
  'bienvenida_url',case when legado then 'https://gestlok.com.ar/chat/?s='||slug else c.bienvenida_url end,
  'bienvenida_plantilla',c.bienvenida_plantilla,'pedido_url',url,'motor_no_modificado',true);
end$f$;
revoke all on function public.gestlok_chat_wai_ligero_admin(uuid,text,text,text,text,boolean) from public,anon,authenticated;
grant execute on function public.gestlok_chat_wai_ligero_admin(uuid,text,text,text,text,boolean) to authenticated;

-- Do not replace the full inbound handler (other fixes, human handoff and
-- dedup must survive). Only substitute the four hardcoded business decisions.
do $p$
declare d text; a text; b text; f regprocedure:='gestlok_chat_private.wai_web_ligero_entrada(gestlok_chat_private.wai_pilotos,uuid)'::regprocedure;
begin
 d:=pg_get_functiondef(f);
 a:=$old$pedido:=coalesce(gestlok_chat_private.wai_migusto_intencion(m.texto,false),false)
   or n ~ '^(hola|buenas|buen dia|buenas tardes|buenas noches)( y)? (el |un )?(pedido|pedir)$'
   or n ~ '^(hola |buenas |buen dia |buenas tardes |buenas noches )?(quiero|quisiera|necesito|queria) (hacer |realizar )?(un |otro )?pedido$';$old$;
 b:='pedido:=gestlok_chat_private.wai_ligero_intencion(p.sucursal_id,m.texto);';
 if position(b in d)=0 then
  if (length(d)-length(replace(d,a,'')))/length(a)<>1 then raise exception 'Revisar intención ligera';end if;
  d:=replace(d,a,b);
 end if;
 a:='url:=gestlok_chat_private.wai_migusto_enlace(s.id);';b:='url:=gestlok_chat_private.wai_ligero_enlace_pedido(s.id);';
 if position(b in d)=0 then
  if (length(d)-length(replace(d,a,'')))/length(a)<>1 then raise exception 'Revisar enlace ligero';end if;
  d:=replace(d,a,b);
 end if;
 a:=$old$texto:='¡Hola! Para realizar tu pedido, ingresá a nuestra tienda online.'||chr(10)||'*'||url||'*';$old$;
 b:='texto:=gestlok_chat_private.wai_ligero_texto_pedido(s.id,url);';
 if position(b in d)=0 then
  if (length(d)-length(replace(d,a,'')))/length(a)<>1 then raise exception 'Revisar texto de pedido ligero';end if;
  d:=replace(d,a,b);
 end if;
 a:=$old$texto:='¡Hola!  Para consultar nuestra carta, promociones y realizar tu pedido, ingresá a:'||chr(10)||'https://gestlok.com.ar/chat/?s='||s.slug||chr(10)||chr(10)||'Si necesitás atención de una persona, escribinos por acá.';$old$;
 b:='texto:=gestlok_chat_private.wai_ligero_texto_bienvenida(s.id);';
 if position(b in d)=0 then
  if (length(d)-length(replace(d,a,'')))/length(a)<>1 then raise exception 'Revisar bienvenida ligera';end if;
  d:=replace(d,a,b);
 end if;
 -- A concurrent change or stale/incompatible URL must not enqueue an empty
 -- reply. Human attention rather than a fallback to a different business.
 a:=' if gestlok_chat_private.wai_pedido_encolar(p.id,ev,texto) then';
 b:=' if texto is null then'||chr(10)||'  perform gestlok_chat_private.wai_priorizar_humano(p);'||chr(10)||'  update gestlok_chat_private.wai_atencion_hilos set pendiente=true where hilo_id=h;return;'||chr(10)||' end if;'||chr(10)||a;
 if position(b in d)=0 then
  if (length(d)-length(replace(d,a,'')))/length(a)<>1 then raise exception 'Revisar encolado ligero';end if;
  d:=replace(d,a,b);
 end if;
 execute d;
end$p$;
commit;