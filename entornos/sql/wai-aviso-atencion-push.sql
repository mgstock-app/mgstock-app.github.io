-- GESTLOK WAI · aviso al celular cuando un cliente pide atención humana (30/11/2026).
-- Cuando el bot deriva la conversación a una persona (o hay un reclamo), se encola un aviso
-- en public.gestlok_push_events (categoría «chat_order»: llega a quienes activaron los avisos
-- de WAI del local), también con WAI cerrado. Sin teléfono ni nombre del cliente. Idempotente
-- por minuto; un aviso nunca frena la conversación. Vale para todos los locales y empresas.
do $$ begin
 if to_regclass('public.gestlok_push_events') is null then raise notice 'Sin cola de avisos: no se instala.'; return; end if;
end $$;
create or replace function gestlok_chat_private.wai_encolar_push_atencion()
returns trigger language plpgsql security definer set search_path='' as $$
declare s record;
begin
 if not (new.pendiente and new.manual) or new.pedido_solicitado_at is not null then return new; end if;
 if tg_op='UPDATE' and old.pendiente and old.manual then return new; end if;
 if to_regclass('public.gestlok_push_events') is null then return new; end if;
 select su.tenant_id, su.local_id, su.nombre, su.slug into s
   from gestlok_chat_private.wai_pilotos p
   join gestlok_chat_private.sucursales su on su.id=p.sucursal_id and su.activa
   join gestlok_chat_private.empresas e on e.tenant_id=su.tenant_id and e.habilitada
  where p.id=new.hilo_id;
 if s.local_id is null then return new; end if;
 insert into public.gestlok_push_events(tenant_id,local_id,event_key,title,body,category,path,scheduled_at)
 values(s.tenant_id,s.local_id,'wai-humano:'||new.hilo_id::text||':'||floor(extract(epoch from now())/60)::bigint,
   left('WAI · Cliente pide atención · '||s.nombre,90),'Un cliente necesita que lo atienda una persona. Abrí WAI para responder.',
   'chat_order',s.slug,now())
 on conflict(event_key) do nothing;
 return new;
exception when others then return new;
end $$;
revoke all on function gestlok_chat_private.wai_encolar_push_atencion() from public,anon,authenticated;
do $$ begin
 if to_regclass('public.gestlok_push_events') is not null then
  drop trigger if exists wai_push_atencion_humana on gestlok_chat_private.wai_atencion_hilos;
  create trigger wai_push_atencion_humana after insert or update of pendiente, manual on gestlok_chat_private.wai_atencion_hilos
   for each row execute function gestlok_chat_private.wai_encolar_push_atencion();
 end if;
end $$;
