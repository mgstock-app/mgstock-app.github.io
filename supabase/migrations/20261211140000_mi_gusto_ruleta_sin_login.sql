begin;
-- Keep the previous migration and historical data; new invitations require no identity.
alter table gestlok_ruleta_private.spins alter column google_sub drop not null;
create unique index ruleta_one_prize_invitation on gestlok_ruleta_private.spins(invitation_id) where code is not null;
create or replace function public.gestlok_ruleta_access(p_accion text,p_datos jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare i gestlok_ruleta_private.invitations; s gestlok_ruleta_private.spins;
 t text:=p_datos->>'token_hash'; azar numeric; prize integer;
begin
 if p_accion is null or p_accion not in ('estado','girar') then raise exception 'Acción inválida'; end if;
 if t is null or t !~ '^[a-f0-9]{64}$' then raise exception 'Enlace inválido'; end if;
 select * into i from gestlok_ruleta_private.invitations where token_hash=t for update;
 if not found then raise exception 'Enlace inválido'; end if;
 select * into s from gestlok_ruleta_private.spins where invitation_id=i.id and code is not null;
 if found then
  return jsonb_build_object('sucursal',i.local,'premio_id',s.prize_id,'codigo',s.code,'giro_extra',false,'usado',s.used_at is not null);
 end if;
 if p_accion='estado' then return jsonb_build_object('sucursal',i.local); end if;
 azar:=random()*100;
 prize:=case when azar<2.5 then 1 when azar<3.125 then 2 when azar<93.125 then 3 when azar<93.75 then 4 when azar<96.25 then 5 when azar<96.875 then 6 when azar<99.375 then 7 else 8 end;
 insert into gestlok_ruleta_private.spins(invitation_id,local,prize_id,code)
 values(i.id,i.local,prize,case when prize%2=1 then upper(replace(gen_random_uuid()::text,'-','')) end) returning * into s;
 return jsonb_build_object('sucursal',i.local,'premio_id',s.prize_id,'codigo',s.code,'giro_extra',s.code is null);
end $$;
create or replace function public.gestlok_ruleta_list(p_local text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if not gestlok_resenas_private.authorized(p_local) then raise exception 'Acceso denegado' using errcode='42501'; end if;
 return coalesce((select jsonb_agg(jsonb_build_object('prize_id',s.prize_id,'code',s.code,'created_at',s.created_at,'used_at',s.used_at) order by s.created_at desc)
 from gestlok_ruleta_private.spins s where s.local=p_local and s.code is not null),'[]'::jsonb);
end $$;
revoke all on function public.gestlok_ruleta_access(text,jsonb) from public,anon,authenticated;
grant execute on function public.gestlok_ruleta_access(text,jsonb) to service_role;
commit;
