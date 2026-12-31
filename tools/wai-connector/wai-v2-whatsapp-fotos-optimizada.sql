-- WAI WhatsApp-only optimized photo. Existing carta configuration is read unchanged.
-- Apply after wai-v2-whatsapp-fotos.sql and publish the exact versioned JPG first.
begin;
create or replace function gestlok_chat_private.wai_v2_menu_fotos_media(p_sucursal uuid,p_clave text,p_caption text)
returns jsonb language plpgsql volatile set search_path='' as $$
declare u text;n int;obj text;mime text;sz text;prefix constant text:='https://vgsepaaewbctjsjcpeta.supabase.co/storage/v1/object/public/gestlok-chat-cartas/';
begin
 if not gestlok_chat_private.wai_v2_menu_fotos_habilitado(p_sucursal) or p_caption is null or length(p_caption)>2048 then return null;end if;
 select imagen_url into u from gestlok_chat_private.wai_carta_paginas where sucursal_id=p_sucursal and clave=p_clave and activa;
 if not found or u is null then return null;end if;
 -- Exact approved source, local and page only. No cross-scope storage fetch,
 -- no fallback if configuration changed, source disappeared or became private.
 if p_sucursal in ('46f2c7f2-134a-4b03-bee0-d28eb4d1a5a5'::uuid,'6c910c3a-fc10-4ef9-84ab-61c7290aca6c'::uuid) and p_clave='empanadas_sabores' and u='https://vgsepaaewbctjsjcpeta.supabase.co/storage/v1/object/public/gestlok-chat-cartas/46f2c7f2-134a-4b03-bee0-d28eb4d1a5a5/9747b652-486a-4d97-ba2b-9669a3405ca4.png' then
  if exists(select 1 from storage.objects o join storage.buckets b on b.id=o.bucket_id and b.public
    where o.bucket_id='gestlok-chat-cartas' and o.name='46f2c7f2-134a-4b03-bee0-d28eb4d1a5a5/9747b652-486a-4d97-ba2b-9669a3405ca4.png'
      and o.metadata->>'size'='1768389' and o.metadata->>'mimetype'='image/png' and o.metadata->>'eTag'='"0e7908e2a3d9fea85167c4e3ee0a8cbd"') then
   return jsonb_build_object('kind','carta','sucursal',p_sucursal,'url','https://gestlok.com.ar/chat/carta-wai/empanadas-sabores-20261231.jpg','bytes',394374,'caption',p_caption);
  end if;
 end if;
 -- Exact configured public static URL; no fallback to unconfigured photos.
 select v.bytes into n from(values
 ('https://gestlok.com.ar/chat/carta-wai/almuerzos.jpg',275482),
 ('https://gestlok.com.ar/chat/carta-wai/empanadas-promos.jpg',286209),
 ('https://gestlok.com.ar/chat/carta-wai/pizzas-family.jpg',275544),
 ('https://gestlok.com.ar/chat/carta-wai/pizzas-indi-promos.jpg',324945))v(url,bytes) where v.url=u;
 if n is null then
  if left(u,length(prefix))<>prefix then return null;end if;
  obj:=substr(u,length(prefix)+1);
  if obj!~('^'||p_sucursal::text||'/[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}[.](jpg|jpeg|png|webp)$') then return null;end if;
  select o.metadata->>'size',o.metadata->>'mimetype' into sz,mime
   from storage.objects o join storage.buckets b on b.id=o.bucket_id and b.public
   where o.bucket_id='gestlok-chat-cartas' and o.name=obj;
  if sz is null or sz!~'^[0-9]{1,9}$' or mime is null or mime not in ('image/jpeg','image/png','image/webp') then return null;end if;
  n:=sz::int;
 end if;
 if n not between 1 and 409600 then return null;end if;
 return jsonb_build_object('kind','carta','sucursal',p_sucursal,'url',u,'bytes',n,'caption',p_caption);
end$$;
revoke all on function gestlok_chat_private.wai_v2_menu_fotos_media(uuid,text,text) from public,anon,authenticated;
commit;
