begin;
-- Registro opcional durante la transición del frontend, sin alterar premios existentes.
alter table gestlok_ruleta_private.invitations
 add column customer_name text,
 add column customer_phone text,
 add column registered_at timestamptz,
 add constraint ruleta_customer_data_consistent check (
   (registered_at is null and customer_name is null and customer_phone is null)
   or (registered_at is not null and customer_name is not null and customer_phone is not null
     and char_length(customer_name) between 3 and 120
     and customer_name ~ '[[:alpha:]]'
     and customer_phone ~ '^[0-9]{10,15}$')
 );
create or replace function public.gestlok_ruleta_access(p_accion text,p_datos jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare i gestlok_ruleta_private.invitations; s gestlok_ruleta_private.spins;
 t text:=p_datos->>'token_hash'; azar numeric; prize integer;
 customer text; phone text; raw_phone text;
begin
 if p_accion is null or p_accion not in ('estado','girar','registrar') then raise exception 'Acción inválida'; end if;
 if t is null or t !~ '^[a-f0-9]{64}$' then raise exception 'Enlace inválido'; end if;
 select * into i from gestlok_ruleta_private.invitations where token_hash=t for update;
 if not found then raise exception 'Enlace inválido'; end if;
 select * into s from gestlok_ruleta_private.spins where invitation_id=i.id and code is not null;
 if p_accion='registrar' then
  if jsonb_typeof(p_datos->'nombre') is distinct from 'string' or jsonb_typeof(p_datos->'telefono') is distinct from 'string' then
   raise exception 'Datos inválidos';
  end if;
  customer:=regexp_replace(btrim(p_datos->>'nombre'),'[[:space:]]+',' ','g');
  raw_phone:=btrim(p_datos->>'telefono');
  phone:=regexp_replace(raw_phone,'[^0-9]','','g');
  if char_length(customer) not between 3 and 120 or customer !~ '[[:alpha:]]' or customer ~ '[[:cntrl:]]' or raw_phone !~ '^\+?[0-9 .()-]+$' or char_length(phone) not between 10 and 15 then
   raise exception 'Datos inválidos';
  end if;
  if i.registered_at is not null then
   if i.customer_name<>customer or i.customer_phone<>phone then raise exception 'Invitación ya registrada'; end if;
  elsif s.code is not null then
   raise exception 'Invitación ya utilizada';
  else
   update gestlok_ruleta_private.invitations set customer_name=customer,customer_phone=phone,registered_at=now()
   where id=i.id returning * into i;
  end if;
  return jsonb_build_object('sucursal',i.local,'registrado',true);
 end if;
 if s.code is not null then
  return jsonb_build_object('sucursal',i.local,'premio_id',s.prize_id,'codigo',s.code,'giro_extra',false,'usado',s.used_at is not null,'registrado',i.registered_at is not null);
 end if;
 if p_accion='estado' then return jsonb_build_object('sucursal',i.local,'registrado',i.registered_at is not null); end if;
 azar:=random()*100;
 prize:=case when azar<2.5 then 1 when azar<3.125 then 2 when azar<93.125 then 3 when azar<93.75 then 4 when azar<96.25 then 5 when azar<96.875 then 6 when azar<99.375 then 7 else 8 end;
 insert into gestlok_ruleta_private.spins(invitation_id,local,prize_id,code)
 values(i.id,i.local,prize,case when prize%2=1 then upper(replace(gen_random_uuid()::text,'-','')) end) returning * into s;
 return jsonb_build_object('sucursal',i.local,'premio_id',s.prize_id,'codigo',s.code,'giro_extra',s.code is null,'registrado',i.registered_at is not null);
end $$;
create or replace function public.gestlok_ruleta_list(p_local text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if gestlok_resenas_private.authorized(p_local) is not true then raise exception 'Acceso denegado' using errcode='42501'; end if;
 return coalesce((select jsonb_agg(jsonb_build_object('prize_id',s.prize_id,'code',s.code,'created_at',s.created_at,'used_at',s.used_at,'nombre',i.customer_name,'telefono',i.customer_phone) order by s.created_at desc)
 from gestlok_ruleta_private.spins s join gestlok_ruleta_private.invitations i on i.id=s.invitation_id and i.local=s.local where s.local=p_local and s.code is not null),'[]'::jsonb);
end $$;
revoke all on function public.gestlok_ruleta_access(text,jsonb) from public,anon,authenticated;
grant execute on function public.gestlok_ruleta_access(text,jsonb) to service_role;
commit;
