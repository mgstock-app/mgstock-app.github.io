-- Correcciones QA 30/11; no reescribe historial, precios ni configuración.
-- Mantener now() en la cola: el motor usa esa marca para escalonar mensajes.
do $qa$
declare d text; f regprocedure; a text; b text;
begin
 f:='public.gestlok_chat_wai_bandeja(uuid,text,uuid,text,text)'::regprocedure;
 d:=pg_get_functiondef(f);
 a:='order by m.creado_at,m.id)';
 b:='order by m.creado_at,(m.direccion<>''entrada''),m.reservado_at nulls last,m.id)';
 if strpos(d,b)=0 then
  if strpos(d,a)=0 then raise exception 'Revisar orden de bandeja';end if;
  execute replace(d,a,b);
 end if;
 f:='gestlok_chat_private.wai_menu_armar(gestlok_chat_private.wai_pilotos,jsonb)'::regprocedure;
 d:=pg_get_functiondef(f);
 a:='if not found then return null;end if;';
 b:='if not found or o.precio is null or o.precio<=0 then return null;end if;';
 if strpos(d,b)=0 then
  if strpos(d,a)=0 then raise exception 'Revisar validación de producto';end if;
  execute replace(d,a,b);
 end if;
 f:='gestlok_chat_private.wai_menu_invitar(gestlok_chat_private.wai_pilotos,text,text)'::regprocedure;
 d:=pg_get_functiondef(f);
 a:=' insert into gestlok_chat_private.wai_menu_accesos(piloto_id,ciclo_id,evento)';
 b:=$s$ if not exists(select 1 from gestlok_chat_private.wai_ofertas(p.sucursal_id,'menu_interactivo') o where o.precio>0) then
  return gestlok_chat_private.wai_pedido_encolar(p.id,e,'Por el momento no tenemos productos disponibles para pedir. Consultá al local más tarde.');
 end if;
$s$;
 if strpos(d,b)=0 then
  if strpos(d,a)=0 then raise exception 'Revisar invitación a carta';end if;
  execute replace(d,a,b||a);
 end if;
end$qa$;
