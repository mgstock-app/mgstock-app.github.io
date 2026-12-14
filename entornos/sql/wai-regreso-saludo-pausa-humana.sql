-- Un saludo nuevo puede reabrir la atención tras un envío humano aislado.
-- No expirar ni reactivar chats en lote; preservar la toma manual explícita.
alter table gestlok_chat_private.wai_atencion_hilos add column if not exists manual_explicito boolean not null default false;

create or replace function gestlok_chat_private.wai_reanudar_saludo_inactivo(p gestlok_chat_private.wai_pilotos,m uuid)
returns boolean language plpgsql set search_path='' as $f$
declare entrada gestlok_chat_private.wai_mensajes%rowtype; a gestlok_chat_private.wai_atencion_hilos%rowtype;
 humano gestlok_chat_private.wai_contactos_humanos%rowtype; h uuid; abierto boolean; fue_invitacion boolean;
begin
 -- Sólo los negocios que ya usan este asistente de saludos ("Mi Gusto").
 if gestlok_chat_private.wai_migusto_enlace(p.sucursal_id) is null
 or not coalesce((gestlok_chat_private.wai_atencion_ajustes(p.sucursal_id)->>'agente_activo')::boolean,false)
 or not coalesce(gestlok_chat_private.wai_piloto_vigente(p),false) then return false;end if;
 select * into entrada from gestlok_chat_private.wai_mensajes x where x.id=m and x.piloto_id=p.id
 and x.direccion='entrada' and x.jid is not null and x.agente_procesado_at is null
 and x.evento not like 'pedido:%' and x.evento not like 'voto:%' and x.evento not like 'agente-voto:%'
 and x.creado_at between clock_timestamp()-interval '10 minutes' and clock_timestamp()+interval '1 minute';
 if not found or gestlok_chat_private.wai_migusto_saludo_tipo(entrada.texto) is null then return false;end if;
 -- Same lock order as inbound and human takeover: pilot, human hint, thread.
 perform 1 from gestlok_chat_private.wai_pilotos x where x.id=p.id for update;
 select * into humano from gestlok_chat_private.wai_contactos_humanos x
 where x.habilitacion_id=p.habilitacion_id and x.contacto_hash=gestlok_chat_private.wai_contacto_humano_hash(p.habilitacion_id,p.tester)
 and x.ultimo_at>x.reanudado_at for update;
 if not found or humano.ultimo_at>=entrada.creado_at then return false;end if;
 -- A channel link itself is not a conversation with a person. Match only the
 -- latest recorded human send in this line, to this contact, before the greeting.
 select exists(select 1 from gestlok_chat_private.wai_mensajes x join gestlok_chat_private.wai_pilotos q on q.id=x.piloto_id
 join gestlok_chat_private.wai_canal_config cc on cc.sucursal_id=q.sucursal_id and cc.url<>''
 where q.sucursal_id=p.sucursal_id and q.habilitacion_id=p.habilitacion_id
 and gestlok_chat_private.whatsapp_exclusion_key(q.tester)=gestlok_chat_private.whatsapp_exclusion_key(p.tester)
 and x.direccion='salida' and x.estado='aceptado' and (x.origen='telefono' or x.creado_por is not null)
 and abs(extract(epoch from x.creado_at-humano.ultimo_at))<=5 and x.creado_at<entrada.creado_at
 and (x.canal_invitacion or strpos(x.texto,cc.url)>0)) into fue_invitacion;
 -- Otherwise allow a fresh greeting only after a quiet 15-minute window.
 if not fue_invitacion and entrada.creado_at-humano.ultimo_at<interval '15 minutes' then return false;end if;
 h=gestlok_chat_private.wai_hilo(p);
 select * into a from gestlok_chat_private.wai_atencion_hilos where hilo_id=h for update;
 abierto=coalesce(exists(select 1 from gestlok_chat_private.wai_ciclos ci where ci.id=a.ciclo_id and ci.cerrado_at is null),false);
 if abierto and (a.manual_explicito or a.pendiente or a.ficha is not null or a.pedido_solicitado_at is not null or coalesce(a.espera_modalidad,false)
 or exists(select 1 from gestlok_chat_private.wai_programaciones z where z.ciclo_id=a.ciclo_id and z.estado in ('ofrecido','aceptado'))
 or coalesce(gestlok_chat_private.wai_postventa_hasta(h,a.ciclo_id)>clock_timestamp(),false)) then return false;end if;
 if exists(select 1 from gestlok_chat_private.wai_pedidos o where o.hilo_id=h and
  (o.valoracion='problema' and o.resuelto_at is null or o.estado<>'entregado' and o.atencion_finalizada_at is null)) then return false;end if;
 -- Do not compete with a queued agent/operator message, or any newer inbound.
 if exists(select 1 from gestlok_chat_private.wai_mensajes x join gestlok_chat_private.wai_pilotos q on q.id=x.piloto_id
 where q.sucursal_id=p.sucursal_id and q.habilitacion_id=p.habilitacion_id
 and gestlok_chat_private.whatsapp_exclusion_key(q.tester)=gestlok_chat_private.whatsapp_exclusion_key(p.tester)
 and x.cancelada_at is null and
 ((x.direccion='salida' and gestlok_chat_private.wai_piloto_vigente(q) and (x.estado='reservado' or (x.estado='pendiente' and (x.creado_por is not null or x.origen='telefono'))))
 or (x.direccion='entrada' and x.id<>m and x.creado_at>entrada.creado_at and x.jid is not null))) then return false;end if;
 -- A fresh human send reestablishes priority after this instant. No history,
 -- channel invitation status, orders or connector credentials are changed.
 update gestlok_chat_private.wai_contactos_humanos set reanudado_at=clock_timestamp()
 where habilitacion_id=humano.habilitacion_id and contacto_hash=humano.contacto_hash and ultimo_at=humano.ultimo_at;
 if abierto and a.manual then
  update gestlok_chat_private.wai_atencion_hilos set manual=false,manual_explicito=false,actualizado_at=clock_timestamp() where hilo_id=h and ciclo_id=a.ciclo_id;
 end if;
 return true;
end$f$;
revoke all on function gestlok_chat_private.wai_reanudar_saludo_inactivo(gestlok_chat_private.wai_pilotos,uuid) from public,anon,authenticated;

do $patch$
declare d text; a text; b text;
begin
 d=pg_get_functiondef('gestlok_chat_private.wai_ciclo_entrada(gestlok_chat_private.wai_pilotos,uuid,text)'::regprocedure);
 if strpos(d,'wai_reanudar_saludo_inactivo(')=0 then
  a=$old$ h=gestlok_chat_private.wai_hilo(p);
 select a.ciclo_id into c$old$;
  b=$new$ h=gestlok_chat_private.wai_hilo(p);
 perform gestlok_chat_private.wai_reanudar_saludo_inactivo(p,m);
 select a.ciclo_id into c$new$;
  if (length(d)-length(replace(d,a,'')))/length(a)<>1 then raise exception 'Revisar ciclo de entrada WAI';end if;
  d=replace(d,a,b);
  a=$old$set ciclo_id=excluded.ciclo_id,manual=false,pendiente=false$old$;
  b=$new$set ciclo_id=excluded.ciclo_id,manual=false,manual_explicito=false,pendiente=false$new$;
  if strpos(d,a)=0 then raise exception 'Revisar ciclo nuevo WAI';end if;
  execute replace(d,a,b);
 end if;
 d=pg_get_functiondef('public.gestlok_chat_wai_atencion_accion(uuid,uuid,text,uuid)'::regprocedure);
 if strpos(d,'manual_explicito=excluded.manual_explicito')=0 then
  a=$old$insert into gestlok_chat_private.wai_atencion_hilos(hilo_id,manual) values(a.id,p_accion='manual')
  on conflict(hilo_id) do update set manual=excluded.manual,actualizado_at=now();$old$;
  b=$new$insert into gestlok_chat_private.wai_atencion_hilos(hilo_id,manual,manual_explicito) values(a.id,p_accion='manual',p_accion='manual')
  on conflict(hilo_id) do update set manual=excluded.manual,manual_explicito=excluded.manual_explicito,actualizado_at=now();$new$;
  if (length(d)-length(replace(d,a,'')))/length(a)<>1 then raise exception 'Revisar toma manual WAI';end if;
  execute replace(d,a,b);
 end if;
end$patch$;
