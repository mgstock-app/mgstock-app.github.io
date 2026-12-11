begin;
-- Reutilizar el alfabeto de seis caracteres del cupón original.
-- El bloqueo por candidato y la comprobación de ambas tablas evitan colisiones
-- incluso con una versión antigua de la interfaz que todavía emita cupones.
create or replace function gestlok_resenas_private.new_code() returns text
language plpgsql volatile set search_path='' as $$
declare a constant text:='ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; b bytea; c text;
begin
 for attempt in 1..64 loop
  b:=uuid_send(gen_random_uuid()); c:='';
  for i in 0..5 loop c:=c||substr(a,(get_byte(b,i)%32)+1,1); end loop;
  perform pg_advisory_xact_lock(hashtextextended('gestlok:coupon:'||c,0));
  if not exists(select 1 from gestlok_resenas_private.coupons where code=c)
     and not exists(select 1 from gestlok_ruleta_private.spins where code=c) then return c; end if;
 end loop;
 raise exception 'No se pudo generar código único; reintentar';
end $$;
revoke all on function gestlok_resenas_private.new_code() from public,anon,authenticated;
-- No cambiar los códigos ya emitidos ni modificar las probabilidades.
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
 if i.registered_at is null then raise exception 'Completá tus datos antes de girar'; end if;
 azar:=random()*100;
 prize:=case when azar<2.5 then 1 when azar<3.125 then 2 when azar<93.125 then 3 when azar<93.75 then 4 when azar<96.25 then 5 when azar<96.875 then 6 when azar<99.375 then 7 else 8 end;
 insert into gestlok_ruleta_private.spins(invitation_id,local,prize_id,code)
 values(i.id,i.local,prize,case when prize%2=1 then gestlok_resenas_private.new_code() end) returning * into s;
 return jsonb_build_object('sucursal',i.local,'premio_id',s.prize_id,'codigo',s.code,'giro_extra',s.code is null,'registrado',i.registered_at is not null);
end $$;
commit;
