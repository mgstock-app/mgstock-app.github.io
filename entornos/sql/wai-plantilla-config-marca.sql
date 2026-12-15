-- A linked franchise takes its explicitly saved company's default settings,
-- not the live cash-discount setting of the source shop.
-- Keep catalog/availability copying and tenant isolation unchanged.
do $patch$
declare f regprocedure := 'gestlok_chat_private.wai_aplicar_plantilla_nueva()'::regprocedure;
 d text; anchor text := '  into t.config,t.categorias,t.productos,t.paginas,t.atencion;';
 addition text := $sql$
  -- A saved root template is authoritative for the common settings of new shops.
  -- Personal settings on the source (e.g. cash discount) must not leak to affiliates.
  t.config := coalesce((select tpl.config from gestlok_chat_private.wai_plantillas_empresa tpl where tpl.tenant_id=raiz),t.config);
$sql$;
begin
 select pg_get_functiondef(f) into d;
 if strpos(d,addition)>0 then return;end if;
 if strpos(d,anchor)=0 or length(d)-length(replace(d,anchor,''))<>length(anchor) then
  raise exception 'WAI brand template inheritance changed; inspect before applying';
 end if;
 execute replace(d,anchor,anchor||addition);
end $patch$;
