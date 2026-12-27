-- WAI Web shares the existing per-shop settings; no new polling, WhatsApp
-- authorization, orders, customer data, or changes to existing rows.
begin;
create or replace function gestlok_chat_private.wai_web_config(s gestlok_chat_private.sucursales)
returns jsonb language sql stable set search_path='' as $f$
 select case when s.slug in ('mi-gusto-munro','mi-gusto-torcuato')
  and gestlok_chat_private.es_marca_mi_gusto(s.tenant_id) then
  jsonb_build_object('modo_pedido','enlace',
   'atencion',gestlok_chat_private.wai_autog_horario(s),
   'inicio_web',gestlok_chat_private.wai_autog_inicio(s.id),
   'fotos_web',gestlok_chat_private.wai_menu_paginas(s.id),
   'respuestas_web',(select jsonb_object_agg(k,jsonb_build_object('texto',v->>'texto','habilitado',coalesce((v->>'habilitado')::boolean,true))) from
    jsonb_each(gestlok_chat_private.wai_respuestas_default() || gestlok_chat_private.wai_respuestas_base_local(s.id) || gestlok_chat_private.wai_respuestas_override_local(s.id)) x(k,v)
    where k in ('elogio','ayuda','derivar','consulta','local_cerrado','consulta_abierto','consulta_cerrado','consulta_sin_horario','imagen_reclamo','imagen_comprobante','imagen_desconocida')),
   'pedido_externo',(select jsonb_build_object('url',e.url,'texto',gestlok_chat_private.wai_mensaje_pedido_render(s.id,e.url))
    from gestlok_chat_private.wai_enlaces_pedidos e where e.sucursal_id=s.id
     and gestlok_chat_private.wai_link_pedido_activo(s.id) and e.url ~* '^https://[^/@[:space:]?#]+([/?#][^[:space:]]*)?$'),
   'canal_url',(select c.url from gestlok_chat_private.wai_canal_config c where c.sucursal_id=s.id and c.url ~ '^https://whatsapp[.]com/channel/[a-zA-Z0-9_-]+$'),
   'resena_url',gestlok_chat_private.wai_link_resena_activo(s.id),
   'wai_medios_pago',jsonb_build_object(
    'retiro',coalesce((select jsonb_agg(jsonb_build_object('nombre',x->>'nombre','activo',true)) from jsonb_array_elements(gestlok_chat_private.wai_pago_catalogo(s,'retiro')) x where x->>'activo'='true'),'[]'::jsonb),
    'delivery',coalesce((select jsonb_agg(jsonb_build_object('nombre',x->>'nombre','activo',true)) from jsonb_array_elements(gestlok_chat_private.wai_pago_catalogo(s,'delivery')) x where x->>'activo'='true'),'[]'::jsonb)))
 else '{}'::jsonb end
$f$;
revoke all on function gestlok_chat_private.wai_web_config(gestlok_chat_private.sucursales) from public,anon,authenticated;
do $patch$
declare d text; anchor text:='''carta_visual_revision'', s.carta_visual_revision)'; 
begin
 d:=pg_get_functiondef('gestlok_chat_private.sucursal_publica(gestlok_chat_private.sucursales)'::regprocedure);
 if position('wai_web_config(s)' in d)=0 then
  if position(anchor in d)=0 then raise exception 'Versión de sucursal_publica inesperada';end if;
  execute replace(d,anchor,anchor||' || gestlok_chat_private.wai_web_config(s)');
 end if;
end$patch$;
commit;
