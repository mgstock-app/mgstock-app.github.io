-- Read-only additions to the existing authorized inbox snapshot; no new data or rights.
do $patch$
declare d text; original text;
begin
 select pg_get_functiondef('public.gestlok_chat_wai_bandeja(uuid,text,uuid,text,text)'::regprocedure) into d;
 original:=d;
 if strpos(d,$new$'pedido_solicitado_at',(select wh.pedido_solicitado_at from gestlok_chat_private.wai_atencion_hilos wh where wh.hilo_id=d.id),$new$)=0 then
  if strpos(d,$old$'pedido_pendiente',exists(select 1 from gestlok_chat_private.wai_atencion_hilos wh where wh.hilo_id=d.id and wh.pedido_solicitado_at is not null),$old$)=0 then raise exception 'Unexpected wai_bandeja pending projection';end if;
  d:=replace(d,$old$'pedido_pendiente',exists(select 1 from gestlok_chat_private.wai_atencion_hilos wh where wh.hilo_id=d.id and wh.pedido_solicitado_at is not null),$old$,$new$'pedido_pendiente',exists(select 1 from gestlok_chat_private.wai_atencion_hilos wh where wh.hilo_id=d.id and wh.pedido_solicitado_at is not null),
   'pedido_solicitado_at',(select wh.pedido_solicitado_at from gestlok_chat_private.wai_atencion_hilos wh where wh.hilo_id=d.id),$new$);
 end if;
 if strpos(d,$new$'id',o.id,'ciclo_id',o.ciclo_id,'ficha',o.ficha,$new$)=0 then
  if strpos(d,$old$'id',o.id,'ficha',o.ficha,$old$)=0 then raise exception 'Unexpected wai_bandeja order projection';end if;
  d:=replace(d,$old$'id',o.id,'ficha',o.ficha,$old$,$new$'id',o.id,'ciclo_id',o.ciclo_id,'ficha',o.ficha,$new$);
 end if;
 if d is distinct from original then execute d;end if;
end $patch$;
