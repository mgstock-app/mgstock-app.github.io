-- A photographed INDI promotion and the "sumale una bebida" option are the
-- same commercial offer. Keep their price and availability aligned; the
-- separate pizza and drink products remain available independently.
create or replace function gestlok_chat_private.wai_indi_sincronizar(s uuid)
returns void language plpgsql set search_path='' as $$
declare par record; nuevas jsonb;
begin
 for par in
 select b.id base_id,b.precio base_precio,b.opciones,b.sucursal_id,p.id promo_id,p.precio promo_precio
 from gestlok_chat_private.sucursales l
 join gestlok_chat_private.wai_menu_articulos a on a.tenant_id=l.tenant_id and a.clave in ('individuales-1','individuales-2','individuales-3','individuales-4')
 join gestlok_chat_private.productos p on p.sucursal_id=l.id and gestlok_chat_private.wai_normalizar(p.nombre)=gestlok_chat_private.wai_normalizar(a.producto_nombre)
 join gestlok_chat_private.productos b on b.sucursal_id=l.id and gestlok_chat_private.wai_normalizar(b.nombre)=gestlok_chat_private.wai_normalizar(replace(a.producto_nombre,' + Bebida 354ml',''))
 where l.id=s and b.activo and p.activo
 loop
  select coalesce(jsonb_agg(case when g->>'id'='bebida_indi' then g||jsonb_build_object('valores',
    (select coalesce(jsonb_agg(v||jsonb_build_object('extra',greatest(par.promo_precio-par.base_precio,0),'promo_producto_id',par.promo_id,'promo_precio_valido',par.promo_precio>=par.base_precio) order by j),'[]')
     from jsonb_array_elements(g->'valores') with ordinality z(v,j))) else g end order by i),'[]') into nuevas
  from jsonb_array_elements(par.opciones) with ordinality q(g,i);
  update gestlok_chat_private.productos set opciones=nuevas where id=par.base_id and sucursal_id=s and opciones is distinct from nuevas;
 end loop;
end$$;
revoke all on function gestlok_chat_private.wai_indi_sincronizar(uuid) from public,anon,authenticated;

create or replace function gestlok_chat_private.wai_indi_precio_trigger()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if exists(select 1 from gestlok_chat_private.wai_menu_articulos a where a.tenant_id=new.tenant_id and a.clave in ('individuales-1','individuales-2','individuales-3','individuales-4') and (gestlok_chat_private.wai_normalizar(a.producto_nombre)=gestlok_chat_private.wai_normalizar(new.nombre) or gestlok_chat_private.wai_normalizar(replace(a.producto_nombre,' + Bebida 354ml',''))=gestlok_chat_private.wai_normalizar(new.nombre))) then
  perform gestlok_chat_private.wai_indi_sincronizar(new.sucursal_id);
 end if;
 return new;
end$$;
revoke all on function gestlok_chat_private.wai_indi_precio_trigger() from public,anon,authenticated;
drop trigger if exists wai_indi_precio_trigger on gestlok_chat_private.productos;
create trigger wai_indi_precio_trigger after insert or update of precio on gestlok_chat_private.productos for each row execute function gestlok_chat_private.wai_indi_precio_trigger();

create or replace function gestlok_chat_private.wai_menu_valor_disponible(s uuid,g jsonb,v jsonb)
returns boolean language sql stable set search_path='' as $$
 select (not (v ? 'producto_id') or exists(select 1 from gestlok_chat_private.productos p
    join gestlok_chat_private.categorias c on c.id=p.categoria_id and c.activa
    where p.sucursal_id=s and p.id::text=v->>'producto_id' and p.activo and p.disponible))
 and (not (v ? 'promo_producto_id') or ((v->>'promo_precio_valido')::boolean is true and exists(select 1 from gestlok_chat_private.productos p
    join gestlok_chat_private.categorias c on c.id=p.categoria_id and c.activa
    where p.sucursal_id=s and p.id::text=v->>'promo_producto_id' and p.activo and p.disponible)))
 and not exists(select 1 from gestlok_chat_private.opciones_stock os
    where os.sucursal_id=s and os.grupo_id=g->>'id' and os.valor_id=v->>'id' and not os.disponible)
 and not exists(select 1 from gestlok_chat_private.sucursales l join gestlok_chat_private.wai_menu_articulos a on a.tenant_id=l.tenant_id
      join gestlok_chat_private.wai_menu_categorias c on c.id=a.categoria_id and c.tenant_id=a.tenant_id
      where l.id=s and a.grupo_id=g->>'id' and a.valor_id=v->>'id' and (not a.visible or not c.visible))
$$;
revoke all on function gestlok_chat_private.wai_menu_valor_disponible(uuid,jsonb,jsonb) from public,anon,authenticated;
-- Guard a cloned promo option against inheriting the base's promotion gate.
do $$ declare d text; begin
 d=pg_get_functiondef('gestlok_chat_private.wai_menu_aplicar_precio(uuid,uuid,numeric)'::regprocedure);
 if position('v||jsonb_build_object(''extra'',0)' in d)>0 then
  execute replace(d,'v||jsonb_build_object(''extra'',0)','(v-''promo_producto_id''-''promo_precio_valido'')||jsonb_build_object(''extra'',0)');
 end if;
end$$;
do $$ declare l record; begin
 for l in select distinct s.id from gestlok_chat_private.sucursales s join gestlok_chat_private.wai_menu_articulos a on a.tenant_id=s.tenant_id and a.clave='individuales-1' loop perform gestlok_chat_private.wai_indi_sincronizar(l.id);end loop;
end$$;
