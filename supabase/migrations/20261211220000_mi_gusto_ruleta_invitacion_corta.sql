begin;
-- La invitación sigue siendo privada y compatible con la ruleta existente.
-- Se comparte un UUID aleatorio codificado en base64url (22 caracteres, 122 bits).
-- El acceso /g/ deriva el token hexadecimal de 64 caracteres que la ruleta ya acepta.
-- La base conserva solo su hash, no el enlace. No modifica invitaciones anteriores.
create or replace function public.gestlok_ruleta_invite_short(p_local text)
returns text language plpgsql security definer set search_path='' as $$
declare short_token text;
full_token text;
begin
 if gestlok_resenas_private.authorized(p_local) is not true then
   raise exception 'Acceso denegado' using errcode='42501';
 end if;
 for attempt in 1..8 loop
   short_token:=translate(rtrim(encode(uuid_send(gen_random_uuid()),'base64'),'='),'+/','-_');
   full_token:=encode(sha256(convert_to('gestlok-ruleta-link-v1:'||short_token,'UTF8')),'hex');
   insert into gestlok_ruleta_private.invitations(token_hash,local,created_by)
   values(encode(sha256(convert_to(full_token,'UTF8')),'hex'),p_local,auth.uid())
   on conflict(token_hash) do nothing;
   if found then return short_token; end if;
 end loop;
 raise exception 'No se pudo generar la invitación';
end $$;
revoke all on function public.gestlok_ruleta_invite_short(text) from public,anon,authenticated;
grant execute on function public.gestlok_ruleta_invite_short(text) to authenticated;
commit;
