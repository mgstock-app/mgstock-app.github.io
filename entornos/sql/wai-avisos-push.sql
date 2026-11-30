-- GESTLOK WAI · aviso al celular cuando un cliente confirma un pedido (también con WAI cerrado).
-- Usa la cola existente public.gestlok_push_events y el despachador gestlok-push (categoría «chat_order»:
-- llega a dueños y gerentes del local con avisos de pedidos activos). No modifica pedidos ni mensajes.
-- El aviso no muestra teléfono, nombre ni dirección del cliente. Idempotente. Solo donde existe la cola.
do $$ begin
 if to_regclass('public.gestlok_push_events') is null then
  raise notice 'Sin cola de avisos en esta base: no se instala el aviso de WAI.'; return;
 end if;
end $$;

create or replace function gestlok_chat_private.wai_encolar_push_pedido()
returns trigger language plpgsql security definer set search_path='' as $$
declare s record; f jsonb; primero text; total numeric; prog boolean;
begin
 if new.pedido_solicitado_at is null then return new; end if;
 if tg_op='UPDATE' then if new.pedido_solicitado_at is not distinct from old.pedido_solicitado_at then return new; end if; end if;
 if to_regclass('public.gestlok_push_events') is null then return new; end if;
 select su.tenant_id, su.local_id, su.nombre, su.slug into s
   from gestlok_chat_private.wai_pilotos p
   join gestlok_chat_private.sucursales su on su.id=p.sucursal_id and su.activa
   join gestlok_chat_private.empresas e on e.tenant_id=su.tenant_id and e.habilitada
  where p.id=new.hilo_id;
 if s.local_id is null then return new; end if;
 f:=coalesce(new.ficha,'{}'::jsonb);
 select left(coalesce(x->>'producto',x->>'nombre',''),50) into primero from jsonb_array_elements(case when jsonb_typeof(f->'carrito')='array' then f->'carrito' else '[]'::jsonb end) x limit 1;
 total:=case when (f->>'total')~'^[0-9]+(\.[0-9]+)?$' then (f->>'total')::numeric end;
 prog:=coalesce(f->>'programado_para','')<>'';
 insert into public.gestlok_push_events(tenant_id,local_id,event_key,title,body,category,path,scheduled_at)
 values(s.tenant_id,s.local_id,
   'wai-order:'||new.hilo_id::text||':'||floor(extract(epoch from new.pedido_solicitado_at))::bigint,
   left((case when prog then 'WAI · Pedido programado · ' else 'WAI · Pedido para confirmar · ' end)||s.nombre,90),
   left(concat_ws(' · ',case when f->>'modalidad'='delivery' then 'Delivery' else 'Retiro' end,
     case when total is not null then '$ '||replace(trim(to_char(total,'FM999,999,990')),',','.') end,nullif(primero,'')),180),
   'chat_order',s.slug,now())
 on conflict(event_key) do nothing;
 return new;
exception when others then return new; -- un aviso nunca frena el pedido
end $$;
revoke all on function gestlok_chat_private.wai_encolar_push_pedido() from public,anon,authenticated;

do $$ begin
 if to_regclass('public.gestlok_push_events') is not null then
  drop trigger if exists wai_push_pedido_solicitado on gestlok_chat_private.wai_atencion_hilos;
  create trigger wai_push_pedido_solicitado after insert or update of pedido_solicitado_at on gestlok_chat_private.wai_atencion_hilos
   for each row execute function gestlok_chat_private.wai_encolar_push_pedido();
 end if;
end $$;
