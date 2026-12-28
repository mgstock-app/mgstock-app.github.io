-- Señal v4 para el motor nuevo de Munro: anuncia capacidad de envío manual de imagen
-- en la misma petición verificada. No descarga ningún medio ni habilita el motor.
begin;
create or replace function public.gestlok_chat_wai_senal_ligera_v4(
 p_id uuid,p_clave text,p_capacidad text,p_revision uuid default null,
 p_estado text default null,p_numero text default null,p_qr text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare r jsonb;
begin
 if not gestlok_chat_private.wai_piloto_consumo_vigente()
 or not coalesce((select habilitado from gestlok_chat_private.wai_piloto_entorno where id),false)
 or p_clave is null or p_clave !~ '^[a-f0-9]{64}$'
 or p_capacidad is distinct from 'manual_imagen_v1'
 or not exists(select 1 from gestlok_chat_private.wai_central_lineas() l
      join gestlok_chat_private.sucursales s on s.id=l.sucursal and s.slug='mi-gusto-munro' where l.id=p_id)
 then return null;end if;
 r:=public.gestlok_chat_wai_senal_ligera_v3(p_id,p_clave,p_revision,p_estado,p_numero,p_qr);
 if p_estado='conectado' and p_revision is not null and coalesce((r->>'habilitada')::boolean,false)
    and r->>'revision'=p_revision::text then
  -- v3/v2 verifican llave, turno, revisión y número real; sólo una señal recién escrita
  -- en esta misma transacción puede anunciar disponibilidad del transportador.
  update gestlok_chat_private.wai_sesiones w
   set imagenes_at=now(),motor_fotos='actual',motor_fotos_at=now()
   where w.habilitacion_id=p_id and w.revision=p_revision and w.estado='conectado'
    and w.clave_hash=encode(sha256(convert_to(p_clave,'UTF8')),'hex')
    and w.senal_at=now() and w.wa_verificada_at=now()
    and w.wa_verificada_at>=w.solicitada_at
    and (w.central_instancia is null or gestlok_chat_private.wai_turno_vigente(p_id,w.central_instancia));
 end if;
 return r;
end$$;
revoke all on function public.gestlok_chat_wai_senal_ligera_v4(uuid,text,text,uuid,text,text,text) from public,anon,authenticated;
grant execute on function public.gestlok_chat_wai_senal_ligera_v4(uuid,text,text,uuid,text,text,text) to anon;
commit;
