begin;
create schema gestlok_ruleta_private;
revoke all on schema gestlok_ruleta_private from public,anon,authenticated;
create table gestlok_ruleta_private.invitations (
 id uuid primary key default gen_random_uuid(),
 token_hash text not null unique,
 local text not null check(local in ('munro','torcuato')),
 created_at timestamptz not null default now(),
 created_by uuid not null,
 google_sub text,
 email text,
 claimed_at timestamptz
);
create table gestlok_ruleta_private.challenges (
 nonce_hash text primary key,
 invitation_id uuid not null references gestlok_ruleta_private.invitations(id),
 expires_at timestamptz not null default now()+interval '5 minutes'
);
create table gestlok_ruleta_private.sessions (
 token_hash text primary key,
 invitation_id uuid not null references gestlok_ruleta_private.invitations(id),
 expires_at timestamptz not null default now()+interval '1 hour'
);
create table gestlok_ruleta_private.spins (
 id uuid primary key default gen_random_uuid(),
 invitation_id uuid not null references gestlok_ruleta_private.invitations(id),
 local text not null check(local in ('munro','torcuato')),
 google_sub text not null,
 prize_id integer not null check(prize_id between 1 and 8),
 code text unique,
 created_at timestamptz not null default now(),
 used_at timestamptz,
 used_by uuid,
 check ((prize_id%2=0)=(code is null))
);
create unique index ruleta_one_prize_local on gestlok_ruleta_private.spins(local,google_sub) where code is not null;
alter table gestlok_ruleta_private.invitations enable row level security;
alter table gestlok_ruleta_private.challenges enable row level security;
alter table gestlok_ruleta_private.sessions enable row level security;
alter table gestlok_ruleta_private.spins enable row level security;
revoke all on all tables in schema gestlok_ruleta_private from public,anon,authenticated;

create function public.gestlok_ruleta_invite(p_local text) returns text
language plpgsql security definer set search_path='' as $$
declare t text:=replace(gen_random_uuid()::text,'-','')||replace(gen_random_uuid()::text,'-','');
begin
 if not gestlok_resenas_private.authorized(p_local) then raise exception 'Acceso denegado' using errcode='42501'; end if;
 insert into gestlok_ruleta_private.invitations(token_hash,local,created_by)
 values(encode(sha256(convert_to(t,'UTF8')),'hex'),p_local,auth.uid());
 return t;
end $$;
create function public.gestlok_ruleta_list(p_local text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if not gestlok_resenas_private.authorized(p_local) then raise exception 'Acceso denegado' using errcode='42501'; end if;
 return coalesce((select jsonb_agg(jsonb_build_object('email',i.email,'prize_id',s.prize_id,'code',s.code,'created_at',s.created_at,'used_at',s.used_at) order by s.created_at desc)
 from gestlok_ruleta_private.spins s join gestlok_ruleta_private.invitations i on i.id=s.invitation_id where s.local=p_local and s.code is not null),'[]'::jsonb);
end $$;
create function public.gestlok_ruleta_redeem(p_local text,p_code text) returns void
language plpgsql security definer set search_path='' as $$
begin
 if not gestlok_resenas_private.authorized(p_local) then raise exception 'Acceso denegado' using errcode='42501'; end if;
 update gestlok_ruleta_private.spins set used_at=now(),used_by=auth.uid()
 where local=p_local and code=upper(trim(p_code)) and used_at is null;
 if not found then raise exception 'Código inexistente, de otra sucursal o ya utilizado'; end if;
end $$;

-- Solo la Edge Function puede crear sesiones tras verificar la identidad Google.
create function public.gestlok_ruleta_access(p_accion text,p_datos jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare i gestlok_ruleta_private.invitations; s gestlok_ruleta_private.spins;
 n text:=p_datos->>'nonce_hash'; t text:=p_datos->>'token_hash'; sub text:=p_datos->>'google_sub';
 mail text:=lower(trim(p_datos->>'email')); azar numeric; prize integer;
begin
 if p_accion='desafio' then
  if n is null or n !~ '^[a-f0-9]{64}$' or t is null or t !~ '^[a-f0-9]{64}$' then raise exception 'Enlace inválido'; end if;
  select * into i from gestlok_ruleta_private.invitations where token_hash=t;
  if not found then raise exception 'Enlace inválido'; end if;
  perform pg_advisory_xact_lock(hashtextextended('ruleta:nonce:'||i.id::text,0));
  delete from gestlok_ruleta_private.challenges where invitation_id=i.id and expires_at<=now();
  if (select count(*) from gestlok_ruleta_private.challenges where invitation_id=i.id)>=20 then raise exception 'Demasiadas solicitudes'; end if;
  insert into gestlok_ruleta_private.challenges(nonce_hash,invitation_id) values(n,i.id);
  return jsonb_build_object('sucursal',i.local);
 elsif p_accion='confirmar' then
  if n is null or n !~ '^[a-f0-9]{64}$' or t is null or t !~ '^[a-f0-9]{64}$' or sub is null or length(sub) not between 1 and 255 or mail is null or length(mail)>254 then raise exception 'Identidad inválida'; end if;
  select inv.* into i from gestlok_ruleta_private.invitations inv join gestlok_ruleta_private.challenges c on c.invitation_id=inv.id where c.nonce_hash=n and c.expires_at>now() for update of inv;
  if not found then raise exception 'Enlace o sesión inválida'; end if;
  delete from gestlok_ruleta_private.challenges where nonce_hash=n and expires_at>now();
  if not found then raise exception 'Desafío utilizado'; end if;
  if i.google_sub is not null and i.google_sub<>sub then raise exception 'Invitación ya utilizada'; end if;
  perform pg_advisory_xact_lock(hashtextextended('ruleta:'||i.local||':'||sub,0));
  if i.google_sub is null and exists(select 1 from gestlok_ruleta_private.spins where local=i.local and google_sub=sub and code is not null) then raise exception 'Ya participaste en esta sucursal'; end if;
  update gestlok_ruleta_private.invitations set google_sub=sub,email=mail,claimed_at=coalesce(claimed_at,now()) where id=i.id;
  insert into gestlok_ruleta_private.sessions(token_hash,invitation_id) values(t,i.id);
  return jsonb_build_object('sucursal',i.local);
 elsif p_accion in ('estado','girar') then
  if t is null or t !~ '^[a-f0-9]{64}$' then raise exception 'Sesión inválida'; end if;
  select inv.* into i from gestlok_ruleta_private.invitations inv join gestlok_ruleta_private.sessions ses on ses.invitation_id=inv.id where ses.token_hash=t and ses.expires_at>now();
  if not found or i.google_sub is null then raise exception 'Sesión vencida'; end if;
  perform pg_advisory_xact_lock(hashtextextended('ruleta:'||i.local||':'||i.google_sub,0));
  select * into s from gestlok_ruleta_private.spins where local=i.local and google_sub=i.google_sub and code is not null;
  if found then
   if s.invitation_id<>i.id then raise exception 'Ya participaste en esta sucursal'; end if;
   return jsonb_build_object('sucursal',i.local,'premio_id',s.prize_id,'codigo',s.code,'giro_extra',false,'usado',s.used_at is not null);
  end if;
  if p_accion='estado' then return jsonb_build_object('sucursal',i.local); end if;
  azar:=random()*100;
  prize:=case when azar<2.5 then 1 when azar<3.125 then 2 when azar<93.125 then 3 when azar<93.75 then 4 when azar<96.25 then 5 when azar<96.875 then 6 when azar<99.375 then 7 else 8 end;
  insert into gestlok_ruleta_private.spins(invitation_id,local,google_sub,prize_id,code)
  values(i.id,i.local,i.google_sub,prize,case when prize%2=1 then upper(replace(gen_random_uuid()::text,'-','')) end) returning * into s;
  return jsonb_build_object('sucursal',i.local,'premio_id',s.prize_id,'codigo',s.code,'giro_extra',s.code is null);
 end if;
 raise exception 'Acción inválida';
end $$;
revoke all on function public.gestlok_ruleta_invite(text),public.gestlok_ruleta_list(text),public.gestlok_ruleta_redeem(text,text) from public,anon,authenticated;
grant execute on function public.gestlok_ruleta_invite(text),public.gestlok_ruleta_list(text),public.gestlok_ruleta_redeem(text,text) to authenticated;
revoke all on function public.gestlok_ruleta_access(text,jsonb) from public,anon,authenticated;
grant execute on function public.gestlok_ruleta_access(text,jsonb) to service_role;
commit;
