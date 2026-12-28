-- WAI: exact pilot authorization for the first message; explicit, indexed
-- single-contact reads instead of refreshing all histories from New chat.
-- Does not open the scope, enable a line, activate a motor or send a message.
begin;
do $migration$
declare d text; a text; n text;
begin
 d:=pg_get_functiondef('public.gestlok_chat_wai_nuevo_chat(uuid,text,text,uuid,boolean)'::regprocedure);
 if position('Nuevo chat: alcance exacto del ensayo' in d)=0 then
  a:='m uuid; antiguo record;';
  if (length(d)-length(replace(d,a,'')))/length(a)<>1 then raise exception 'WAI new chat: declaration changed';end if;
  d:=replace(d,a,a||' fin_ambito timestamptz;');
  a:=' if not gestlok_chat_private.wai_recepcion_activa(h.id) then raise exception ''Esperá una conexión activa de este local'' using errcode=''22023'';end if;';
  n:=$patch$
  -- Nuevo chat: alcance exacto del ensayo. No first message outside the
  -- administrator's one line, one verified instance and one tester window.
  select least(a.hasta,c.hasta) into fin_ambito
  from gestlok_chat_private.wai_piloto_ambito_v2 a
  join gestlok_chat_private.wai_piloto_consumo c on c.id and c.habilitado
  join gestlok_chat_private.wai_sesiones w on w.habilitacion_id=a.habilitacion_id and w.central_instancia=a.instancia
  where a.id and a.habilitacion_id=h.id
   and a.desde<=clock_timestamp() and a.hasta>clock_timestamp()
   and c.desde<=clock_timestamp() and c.hasta>clock_timestamp()
   and gestlok_chat_private.wai_piloto_ambito_linea(h.id)
   and gestlok_chat_private.wai_piloto_ambito_instancia(w.central_instancia)
   and gestlok_chat_private.wai_piloto_ambito_contacto(h.id,n,clock_timestamp())
   and gestlok_chat_private.wai_turno_vigente(h.id,w.central_instancia);
  if not found or fin_ambito is null or fin_ambito<=clock_timestamp() then
   raise exception 'Nuevo chat disponible solo para el contacto autorizado en este ensayo' using errcode='42501';
  end if;
$patch$;
  if (length(d)-length(replace(d,a,'')))/length(a)<>1 then raise exception 'WAI new chat: reception guard changed';end if;
  d:=replace(d,a,a||n);
  a:=' insert into gestlok_chat_private.wai_pilotos(habilitacion_id,sucursal_id,tester,creado_por,entrada_automatica)'||chr(10)||
       ' values(h.id,p_sucursal,n,u,true) returning * into p;';
  n:=$patch$
  if fin_ambito<=clock_timestamp() then raise exception 'Ensayo de Nuevo chat vencido' using errcode='42501';end if;
  insert into gestlok_chat_private.wai_pilotos(habilitacion_id,sucursal_id,tester,creado_por,entrada_automatica,creado_at,vence_at)
  values(h.id,p_sucursal,n,u,true,clock_timestamp(),fin_ambito) returning * into p;
$patch$;
  if (length(d)-length(replace(d,a,'')))/length(a)<>1 then raise exception 'WAI new chat: grant insert changed';end if;
  d:=replace(d,a,n); execute d;
 end if;
 d:=pg_get_functiondef('public.gestlok_chat_wai_bandeja(uuid,text,uuid,text,text)'::regprocedure);
 if position('WAI targeted inbox read' in d)=0 then
  a:='resultado jsonb;';
  if (length(d)-length(replace(d,a,'')))/length(a)<>1 then raise exception 'WAI inbox: declaration changed';end if;
  d:=replace(d,a,a||' contacto_clave text; contacto_linea uuid;');
  a:=' if p_accion=''listar'' then';
  n:=$patch$
 -- WAI targeted inbox read: exact contact or canonical thread, never a
 -- substring search, global tick or unconstrained fallback.
 if p_accion in ('contacto','hilo') then
  if auth.uid() is null or coalesce(gestlok_chat_private.wai_portal_nivel(p_sucursal),'') not in ('gestionar','configurar') then
   raise exception 'Sin permiso' using errcode='42501';end if;
  if p_accion='contacto' then
   contacto_clave:=gestlok_chat_private.whatsapp_exclusion_key(regexp_replace(btrim(coalesce(p_texto,'')),'[[:space:]()-]','','g'));
   if length(coalesce(p_texto,''))>40 or contacto_clave is null then
    raise exception 'Número internacional inválido' using errcode='22023';end if;
  else
   if p_piloto is null then raise exception 'Conversación inválida' using errcode='22023';end if;
   select x.habilitacion_id,gestlok_chat_private.whatsapp_exclusion_key(x.tester) into contacto_linea,contacto_clave
   from gestlok_chat_private.wai_pilotos x where x.id=p_piloto and x.sucursal_id=p_sucursal;
  end if;
 end if;
$patch$;
  if (length(d)-length(replace(d,a,'')))/length(a)<>1 then raise exception 'WAI inbox: listing anchor changed';end if;
  d:=replace(d,a,n||a);
  a:=' elsif p_accion is distinct from ''listar'' then raise exception ''Acción inválida'' using errcode=''22023'';end if;';
  if (length(d)-length(replace(d,a,'')))/length(a)<>1 then raise exception 'WAI inbox: action validation changed';end if;
  d:=replace(d,a,' elsif p_accion is null or p_accion not in (''listar'',''contacto'',''hilo'') then raise exception ''Acción inválida'' using errcode=''22023'';end if;');
  a:='   select x.*,gestlok_chat_private.whatsapp_exclusion_key(x.tester) as numero_clave'||chr(10)||
     '   from gestlok_chat_private.wai_pilotos x where x.sucursal_id=p_sucursal';
  n:=$patch$   select x.*,gestlok_chat_private.whatsapp_exclusion_key(x.tester) as numero_clave
   from gestlok_chat_private.wai_pilotos x where x.sucursal_id=p_sucursal and p_accion not in ('contacto','hilo')
   union all
   select x.*,gestlok_chat_private.whatsapp_exclusion_key(x.tester) as numero_clave
   from gestlok_chat_private.wai_pilotos x where p_accion='contacto' and x.sucursal_id=p_sucursal
     and gestlok_chat_private.whatsapp_exclusion_key(x.tester)=contacto_clave
   union all
   select x.*,gestlok_chat_private.whatsapp_exclusion_key(x.tester) as numero_clave
   from gestlok_chat_private.wai_pilotos x where p_accion='hilo' and x.sucursal_id=p_sucursal
     and x.habilitacion_id=contacto_linea and gestlok_chat_private.whatsapp_exclusion_key(x.tester)=contacto_clave$patch$;
  if (length(d)-length(replace(d,a,'')))/length(a)<>1 then raise exception 'WAI inbox: candidate scan changed';end if;
  d:=replace(d,a,n);
  execute d;
 end if;
end$migration$;
-- Existing expression index from wai-canal-menu-invitado.sql makes targeted
-- lookups use (local, canonical contact). No index rebuild if already present.
create index if not exists wai_pilotos_canal_contacto_idx
 on gestlok_chat_private.wai_pilotos(sucursal_id,gestlok_chat_private.whatsapp_exclusion_key(tester));
commit;
