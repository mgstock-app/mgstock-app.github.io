-- Atención WAI: cuatro segundos de pausa automática. La reserva sigue siendo atómica.
-- Los conectores antiguos reciben null mientras espera; el nuevo puede pedir el
-- tiempo restante (sin identificador ni contenido de mensaje) y despertar a tiempo.
do $migration$
declare
 motor regprocedure := 'public.gestlok_chat_wai_piloto_motor(uuid,text,uuid,text,uuid,text,text,text,uuid,text)'::regprocedure;
 def text := pg_get_functiondef(motor);
 marker constant text := '  update gestlok_chat_private.wai_mensajes set estado=''reservado'',reservado_at=now() where id=m.id;';
 anterior constant text := '  if m.origen=''wai'' and m.creado_at>clock_timestamp()-interval ''5 seconds'' then return null;end if;';
 guard constant text := $guard$  if m.origen='wai' and m.creado_at>clock_timestamp()-interval '4 seconds' then
   if p_texto='espera_v1' then
    return jsonb_build_object('espera_ms',least(4000,greatest(1,ceil(extract(epoch from (m.creado_at+interval '4 seconds'-clock_timestamp()))*1000)::integer)));
   end if;
   return null;
  end if;$guard$;
begin
 if strpos(def,guard)>0 then return;end if;
 if (length(def)-length(replace(def,marker,'')))/length(marker)<>1
   or strpos(def,'elsif p_accion=''tomar'' then')=0 then
  raise exception 'Motor WAI diferente: revisar la reserva antes de aplicar la pausa';
 end if;
 if strpos(def,anterior)>0 then
  if (length(def)-length(replace(def,anterior,'')))/length(anterior)<>1 then raise exception 'Pausa anterior ambigua';end if;
  execute replace(def,anterior,guard);
 else
  execute replace(def,marker,guard||chr(10)||marker);
 end if;
end
$migration$;
