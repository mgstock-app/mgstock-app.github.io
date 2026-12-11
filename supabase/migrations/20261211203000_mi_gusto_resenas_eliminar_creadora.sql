begin;
-- Eliminación lógica, auditada. Los códigos y las invitaciones siguen reservados.
alter table gestlok_resenas_private.coupons
  add column deleted_at timestamptz, add column deleted_by uuid;
alter table gestlok_ruleta_private.spins
  add column deleted_at timestamptz, add column deleted_by uuid;

-- Solo la creadora verificada de la plataforma puede eliminar un cupón de Mi Gusto.
create or replace function public.gestlok_resenas_delete(p_local text,p_source text,p_code text)
returns void language plpgsql security definer set search_path='' as $$
begin
 if gestlok_platform.creator_write_active() is not true
    or gestlok_resenas_private.authorized(p_local) is not true then
   raise exception 'Acceso denegado' using errcode='42501';
 end if;
 if p_source='manual' then
   update gestlok_resenas_private.coupons set deleted_at=now(),deleted_by=auth.uid()
    where local=p_local and code=p_code and deleted_at is null;
 elsif p_source='wheel' then
   update gestlok_ruleta_private.spins set deleted_at=now(),deleted_by=auth.uid()
    where local=p_local and code=p_code and deleted_at is null;
 else
   raise exception 'Origen inválido' using errcode='22023';
 end if;
 if not found then raise exception 'Código inexistente, eliminado o de otra sucursal' using errcode='22023'; end if;
end $$;
revoke all on function public.gestlok_resenas_delete(text,text,text) from public,anon,authenticated;
grant execute on function public.gestlok_resenas_delete(text,text,text) to authenticated;

CREATE OR REPLACE FUNCTION public.gestlok_resenas_list(p_local text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if not gestlok_resenas_private.authorized(p_local) then raise exception 'Acceso denegado' using errcode='42501'; end if;
 return coalesce((select jsonb_agg(gestlok_resenas_private.payload(c) order by c.created_at desc,c.id)
   from gestlok_resenas_private.coupons c where c.local=p_local and c.deleted_at is null),'[]'::jsonb);
end $function$;

CREATE OR REPLACE FUNCTION public.gestlok_resenas_update(p_local text, p_id uuid, p_name text, p_phone text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare c gestlok_resenas_private.coupons; p text; d date:=gestlok_resenas_private.today_ar();
begin
 if not gestlok_resenas_private.authorized(p_local) then raise exception 'Acceso denegado' using errcode='42501'; end if;
 p:=gestlok_resenas_private.phone(p_phone);
 if p_name is null or length(btrim(p_name)) not between 2 and 100 then raise exception 'Nombre inválido' using errcode='22023'; end if;
 begin
  update gestlok_resenas_private.coupons set customer_name=btrim(p_name),phone=p
  where id=p_id and local=p_local and deleted_at is null and used_at is null and d<period+12 returning * into c;
 exception when unique_violation then
  raise exception 'El cliente ya tiene cupón para este período en esta sucursal' using errcode='23505';
 end;
 if not found then raise exception 'Solo se modifican cupones pendientes de esta sucursal (utilizado, vencido o inexistente)' using errcode='22023'; end if;
 insert into gestlok_resenas_private.events(coupon_id,action,actor) values(c.id,'updated',auth.uid());
 return gestlok_resenas_private.payload(c);
end $function$;

CREATE OR REPLACE FUNCTION public.gestlok_resenas_redeem(p_local text, p_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare c gestlok_resenas_private.coupons; d date:=gestlok_resenas_private.today_ar();
begin
 if not gestlok_resenas_private.authorized(p_local) then raise exception 'Acceso denegado' using errcode='42501'; end if;
 update gestlok_resenas_private.coupons set used_at=now(),used_by=auth.uid()
 where id=p_id and local=p_local and deleted_at is null and used_at is null and d>=period and d<period+12 returning * into c;
 if not found then
  select * into c from gestlok_resenas_private.coupons where id=p_id and local=p_local and deleted_at is null;
  if found and c.used_at is null and d<c.period then
   raise exception 'Todavía no está vigente: se usa del 1 al 12 de %', to_char(c.period,'MM/YYYY') using errcode='22023'; end if;
  raise exception 'Cupón utilizado, vencido, de otra sucursal o inexistente' using errcode='22023';
 end if;
 insert into gestlok_resenas_private.events(coupon_id,action,actor) values(c.id,'used',auth.uid());
 return gestlok_resenas_private.payload(c);
end $function$;

CREATE OR REPLACE FUNCTION public.gestlok_resenas_manual_use(p_local text, p_id uuid, p_reason text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  c gestlok_resenas_private.coupons;
  d date := gestlok_resenas_private.today_ar();
  justification text := btrim(coalesce(p_reason,''));
begin
  if not gestlok_resenas_private.authorized(p_local) then
    raise exception 'Acceso denegado' using errcode = '42501';
  end if;
  if length(justification) not between 8 and 300 then
    raise exception 'Explicá el motivo del cambio (entre 8 y 300 caracteres)' using errcode = '22023';
  end if;

  -- Solo corrección manual EXCEPCIONAL. Si está dentro de vigencia, usar
  -- el RPC de canje ordinario con el mismo control de único uso.
  update gestlok_resenas_private.coupons
     set used_at=now(),used_by=auth.uid()
   where id=p_id and local=p_local and deleted_at is null and used_at is null
     and (d<period or d>=period+12)
   returning * into c;
  if not found then
    raise exception 'El cupón ya fue utilizado, pertenece a otra sucursal o corresponde al canje normal del 1 al 12'
    using errcode = '22023';
  end if;

  insert into gestlok_resenas_private.events(coupon_id,action,actor,reason)
  values(c.id,'manual_used',auth.uid(),justification);
  return gestlok_resenas_private.payload(c);
end $function$;

CREATE OR REPLACE FUNCTION public.gestlok_ruleta_list(p_local text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if gestlok_resenas_private.authorized(p_local) is not true then raise exception 'Acceso denegado' using errcode='42501'; end if;
 return coalesce((select jsonb_agg(jsonb_build_object('prize_id',s.prize_id,'code',s.code,'created_at',s.created_at,'used_at',s.used_at,'nombre',i.customer_name,'telefono',i.customer_phone) order by s.created_at desc)
 from gestlok_ruleta_private.spins s join gestlok_ruleta_private.invitations i on i.id=s.invitation_id and i.local=s.local where s.local=p_local and s.code is not null and s.deleted_at is null),'[]'::jsonb);
end $function$;

CREATE OR REPLACE FUNCTION public.gestlok_ruleta_redeem(p_local text, p_code text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if not gestlok_resenas_private.authorized(p_local) then raise exception 'Acceso denegado' using errcode='42501'; end if;
 update gestlok_ruleta_private.spins set used_at=now(),used_by=auth.uid()
 where local=p_local and code=upper(trim(p_code)) and used_at is null and deleted_at is null;
 if not found then raise exception 'Código inexistente, de otra sucursal o ya utilizado'; end if;
end $function$;

CREATE OR REPLACE FUNCTION public.gestlok_ruleta_access(p_accion text, p_datos jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare i gestlok_ruleta_private.invitations; s gestlok_ruleta_private.spins;
 t text:=p_datos->>'token_hash'; azar numeric; prize integer;
 customer text; phone text; raw_phone text;
begin
 if p_accion is null or p_accion not in ('estado','girar','registrar') then raise exception 'Acción inválida'; end if;
 if t is null or t !~ '^[a-f0-9]{64}$' then raise exception 'Enlace inválido'; end if;
 select * into i from gestlok_ruleta_private.invitations where token_hash=t for update;
 if not found then raise exception 'Enlace inválido'; end if;
 select * into s from gestlok_ruleta_private.spins where invitation_id=i.id and code is not null for update;
 if s.deleted_at is not null then raise exception 'Invitación ya utilizada'; end if;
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
 if i.registered_at is null then raise exception 'Completá tus datos antes de girar'; end if;
 azar:=random()*100;
 prize:=case when azar<2.5 then 1 when azar<3.125 then 2 when azar<93.125 then 3 when azar<93.75 then 4 when azar<96.25 then 5 when azar<96.875 then 6 when azar<99.375 then 7 else 8 end;
 insert into gestlok_ruleta_private.spins(invitation_id,local,prize_id,code)
 values(i.id,i.local,prize,case when prize%2=1 then gestlok_resenas_private.new_code() end) returning * into s;
 return jsonb_build_object('sucursal',i.local,'premio_id',s.prize_id,'codigo',s.code,'giro_extra',s.code is null,'registrado',i.registered_at is not null);
end $function$;

commit;
