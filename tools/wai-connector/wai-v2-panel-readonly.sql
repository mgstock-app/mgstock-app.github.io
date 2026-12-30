-- Fix PostgREST 25006 / HTTP405 when STABLE panel RPC invoked in read-only transaction.
begin;
-- Panel-only read gate. Do not weaken the write-side motor lock or authorization.
create or replace function gestlok_chat_private.wai_v2_comercial_epoca_lectura()
returns uuid language plpgsql stable set search_path='' as $$
declare e uuid;entorno boolean;consumo boolean;respaldo boolean;ambito boolean;
begin
 if to_regclass('gestlok_chat_private.wai_piloto_entorno') is null
 or to_regclass('gestlok_chat_private.wai_piloto_consumo') is null
 or to_regclass('gestlok_chat_private.wai_respaldo_control') is null
 or to_regclass('gestlok_chat_private.wai_piloto_ambito_v2') is null then return null;end if;
 select epoca into e from gestlok_chat_private.wai_v2_comercial_global where id and activo and desde<=now() and hasta>now();
 if e is null then return null;end if;
 select habilitado into entorno from gestlok_chat_private.wai_piloto_entorno where id;
 select habilitado into consumo from gestlok_chat_private.wai_piloto_consumo where id;
 select habilitado into respaldo from gestlok_chat_private.wai_respaldo_control where id;
 select hasta is null or hasta<=now() into ambito from gestlok_chat_private.wai_piloto_ambito_v2 where id;
 if entorno is false and consumo is false and respaldo is false and ambito is true then return e;end if;
 return null;
end$$;
revoke all on function gestlok_chat_private.wai_v2_comercial_epoca_lectura() from public,anon,authenticated;

CREATE OR REPLACE FUNCTION public.gestlok_chat_wai_v2_bandeja(p_sucursal uuid, p_antes timestamp with time zone DEFAULT NULL::timestamp with time zone, p_clave text DEFAULT NULL::text, p_marca text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare filas jsonb;marca text;senal boolean;eg uuid;el uuid;
begin
 if auth.uid() is null or coalesce(gestlok_chat_private.wai_portal_nivel(p_sucursal),'') not in ('ver','gestionar','configurar') then return null;end if;
 eg:=gestlok_chat_private.wai_v2_comercial_epoca_lectura();
 select epoca into el from gestlok_chat_private.wai_v2_comercial_locales l where l.sucursal_id=p_sucursal and l.activo and l.desde<=now() and l.hasta>now();
 if eg is null or el is null then return jsonb_build_object('pausado',true,'chats','[]'::jsonb);end if;
 if (p_antes is null)<>(p_clave is null) or (p_marca is not null and p_marca!~'^[a-f0-9]{64}$') then return null;end if;
 select coalesce(jsonb_agg(to_jsonb(q) order by q.actualizado_at desc,q.clave desc),'[]'::jsonb) into filas from (
 select c.clave,c.telefono,c.manual,c.pendiente,c.actualizado_at from gestlok_chat_private.wai_v2_contactos c where c.sucursal_id=p_sucursal and(p_antes is null or (c.actualizado_at,c.clave)<(p_antes,p_clave)) order by c.actualizado_at desc,c.clave desc limit 25) q;
 select exists(select 1 from gestlok_chat_private.wai_v2_comercial_senales z where z.sucursal_id=p_sucursal and z.epoca_global=eg and z.epoca_local=el and z.verificada_hasta>now()) into senal;
 marca:=encode(sha256(convert_to(jsonb_build_object('chats',filas,'senal',senal)::text,'UTF8')),'hex');
 if marca=p_marca then return jsonb_build_object('pausado',false,'sin_cambios',true,'marca',marca,'senal',senal);end if;
 return jsonb_build_object('pausado',false,'chats',filas,'marca',marca,'senal',senal);
end$function$
;
CREATE OR REPLACE FUNCTION public.gestlok_chat_wai_v2_hilo(p_sucursal uuid, p_clave text, p_antes timestamp with time zone DEFAULT NULL::timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare c gestlok_chat_private.wai_v2_contactos%rowtype;filas jsonb;promo uuid;
begin
 if auth.uid() is null or coalesce(gestlok_chat_private.wai_portal_nivel(p_sucursal),'') not in ('ver','gestionar','configurar') then return null;end if;
 if gestlok_chat_private.wai_v2_comercial_epoca_lectura() is null or not exists(select 1 from gestlok_chat_private.wai_v2_comercial_locales where sucursal_id=p_sucursal and activo and desde<=now() and hasta>now()) then return jsonb_build_object('pausado',true,'mensajes','[]'::jsonb);end if;
 select * into c from gestlok_chat_private.wai_v2_contactos where sucursal_id=p_sucursal and clave=p_clave;if not found then return null;end if;
 select coalesce(jsonb_agg(to_jsonb(x) order by x.creado_at,x.id),'[]'::jsonb) into filas from(
 select * from ((select e.evento id,'entrada' direccion,e.texto,e.creado_at,'recibido' estado from gestlok_chat_private.wai_v2_entradas e where e.sucursal_id=p_sucursal and e.clave=p_clave and(p_antes is null or e.creado_at<p_antes) order by e.creado_at desc,e.evento desc limit 50)
 union all(select j.trabajo_id::text id,'salida' direccion,j.texto,j.creado_at,j.estado from gestlok_chat_private.wai_v2_comercial_trabajos j where j.sucursal_id=p_sucursal and j.destino=c.telefono and(p_antes is null or j.creado_at<p_antes) order by j.creado_at desc,j.trabajo_id desc limit 50)) q order by q.creado_at desc,q.id desc limit 50)x;
 select a.version into promo from gestlok_chat_private.wai_publicidad_config a where a.sucursal_id=p_sucursal and a.modo in ('publicidad','ambos') and(btrim(a.texto)<>'' or a.imagen_url<>'');
 return jsonb_build_object('mensajes',filas,'manual',c.manual,'pendiente',c.pendiente,'publicidad_consentida',c.publicidad_consentimiento_at is not null,'publicidad_version',promo);
end$function$
;
revoke all on function public.gestlok_chat_wai_v2_bandeja(uuid,timestamptz,text,text),public.gestlok_chat_wai_v2_hilo(uuid,text,timestamptz) from public,anon;
grant execute on function public.gestlok_chat_wai_v2_bandeja(uuid,timestamptz,text,text),public.gestlok_chat_wai_v2_hilo(uuid,text,timestamptz) to authenticated;
commit;
