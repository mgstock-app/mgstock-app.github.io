-- WAI: crear el acceso sin asignar todavía un número. Se conserva la validación para números informados.
create or replace function public.gestlok_chat_wai_admin_alta(p_empresa uuid,p_user uuid,p_username text,p_nombre_local text,p_dueno text,p_numero text,p_plan text,p_rubro text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare borrador gestlok_chat_private.wai_empresas_nuevas; raiz uuid; nombre text; rubro text; resultado jsonb; t uuid; loc text; equipo text; alias text:=lower(btrim(coalesce(p_username,'')));
begin
 if auth.uid() is null or not gestlok_chat_private.es_creadora_chat() then raise exception 'Solo administradora' using errcode='42501';end if;
 perform gestlok_platform.require_admin();
 if p_empresa is null or length(btrim(coalesce(p_dueno,''))) not between 2 and 100
  or length(btrim(coalesce(p_nombre_local,''))) not between 2 and 80
  or (nullif(btrim(p_numero),'') is not null and btrim(p_numero) !~ '^\+[1-9][0-9]{7,14}$')
  or p_plan is null or p_plan not in ('wai','chat') then raise exception 'Revisá los datos del local' using errcode='22023';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_empresa::text,0));
 select * into borrador from gestlok_chat_private.wai_empresas_nuevas where id=p_empresa for update;
 if found then
  raiz:=borrador.raiz;nombre:=borrador.nombre;rubro:=borrador.rubro;
 else
  select coalesce(m.root_tenant,l.tenant_id),coalesce(m.brand_name,e.nombre_publico,c.name,'Empresa') into raiz,nombre
   from public.docs l left join gestlok_platform.brand_memberships m on m.tenant_id=l.tenant_id
   left join gestlok_chat_private.empresas e on e.tenant_id=l.tenant_id
   left join gestlok_platform.companies c on c.tenant_id=l.tenant_id
   where l.col='locales' and coalesce(m.root_tenant,l.tenant_id)=p_empresa limit 1;
  if raiz is null then raise exception 'Empresa inexistente' using errcode='22023';end if;
  select gestlok_chat_private.wai_rubro_declarado(l.tenant_id,l.id) into rubro from public.docs l
   left join gestlok_platform.brand_memberships m on m.tenant_id=l.tenant_id
   where l.col='locales' and coalesce(m.root_tenant,l.tenant_id)=raiz and gestlok_chat_private.wai_rubro_declarado(l.tenant_id,l.id) is not null
   order by (l.tenant_id=raiz) desc,l.id limit 1;
 end if;
 rubro:=coalesce(rubro,p_rubro);
 if rubro is null or rubro not in ('gastronomia','cafeteria','almacen','perfumeria','ferreteria','mascotas','servicios','otro') then raise exception 'Elegí rubro' using errcode='22023';end if;
 if raiz is not null then
  perform pg_advisory_xact_lock(hashtextextended(raiz::text,0));
  if exists(select 1 from public.docs l left join gestlok_platform.brand_memberships m on m.tenant_id=l.tenant_id
   where l.col='locales' and coalesce(m.root_tenant,l.tenant_id)=raiz and lower(btrim(l.data->>'nombre'))=lower(btrim(p_nombre_local))) then
   raise exception 'Ya existe un local con ese nombre en la empresa' using errcode='23505';end if;
 end if;
 -- Prohibir que un alias anterior se use para reasignar un dueño histórico.
 if exists(select 1 from public.docs d where d.col='equipo' and lower(d.data->>'email')=alias||'@accesos.gestlok.invalid') then
  raise exception 'El usuario ya está asignado' using errcode='23505';end if;
 resultado:=public.gestlok_chat_local_account_admin('crear',p_user,alias,raiz,null,nombre,btrim(p_nombre_local),p_plan,rubro,null,nullif(btrim(p_numero),''));
 t:=(resultado->>'tenant_id')::uuid;loc:=resultado->>'local_id';
 if borrador.id is not null and borrador.raiz is null then
  update gestlok_chat_private.wai_empresas_nuevas set raiz=t where id=borrador.id;
  raiz:=t;
 end if;
 update public.docs d set data=d.data||jsonb_build_object('nombre',btrim(p_dueno))
  where d.tenant_id=t and d.col='equipo' and lower(d.data->>'email')=alias||'@accesos.gestlok.invalid' and d.data->>'rol'='dueno'
    and d.data->'locales' ? loc returning d.id into equipo;
 if equipo is null then raise exception 'No se pudo asignar el dueño del nuevo local';end if;
 insert into gestlok_chat_private.wai_responsables(tenant_id,local_id,equipo_id) values(t,loc,equipo);
 return resultado||jsonb_build_object('company_id',raiz,'owner_name',btrim(p_dueno));
end$$;
revoke all on function public.gestlok_chat_wai_admin_alta(uuid,uuid,text,text,text,text,text,text) from public,anon,authenticated;
grant execute on function public.gestlok_chat_wai_admin_alta(uuid,uuid,text,text,text,text,text,text) to authenticated;
