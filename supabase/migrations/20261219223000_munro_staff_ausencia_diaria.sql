-- Private notes stay within the existing Munro editor role. No shift records are changed.
create or replace function rm_test_private.munro_horarios_sin_nota_ausencia(p_datos jsonb)
returns jsonb language sql immutable set search_path='' as $f$
 select coalesce(jsonb_object_agg(k,case when jsonb_typeof(v)='object' then v-'ausencia_observacion' else v end),'{}'::jsonb)
 from jsonb_each(coalesce(p_datos,'{}'::jsonb)) as d(k,v);
$f$;
revoke all on function rm_test_private.munro_horarios_sin_nota_ausencia(jsonb) from public,anon,authenticated;

do $patch$
declare p record; d text; previo text; nuevo text;
begin
 for p in select * from (values
  ('public.rm_munro_horarios_guardar(integer,date,text,text,jsonb,integer)','54b9305c91a96b778e6b46e489dbf340','validar'),
  ('public.rm_munro_horarios_corregir_cierre(integer,date,jsonb,integer,text)','93fa11eb3377b67b2849c28cfa857122','validar'),
  ('rm_test_private.munro_horarios_archivar(date,uuid)','3cb53fc8bdeec4317f46cd38673051c3','cierre'),
  ('rm_test_private.munro_horarios_semana_completa(date)','e8875deff4fe2897d9ba9c3b1e442bc8','cierre'),
  ('rm_test_private.munro_horarios_validar_archivo_completo()','af322f515137d562ca4087b944cde5cc','cierre'),
  ('public.rm_munro_horarios_obtener(date)','72124d0d12c91a045c12e77aa7e1416e','ver'),
  ('public.rm_munro_horarios_mi_resumen()','20877fc2d4f3a77ce9e00dd064169beb','personal')
 ) v(firma,huella,tipo) loop
   d:=pg_get_functiondef(p.firma::regprocedure);
   if position('munro_ausente_v1' in d)>0 then continue;end if;
   if md5(d)<>p.huella then raise exception 'Revisar versión de %',p.firma;end if;
   if p.tipo='validar' then
     d:=replace(d,$q$'observaciones','descanso','tm_no_trabaja'$q$,$q$'observaciones','descanso','ausencia_observacion','tm_no_trabaja'$q$);
     d:=replace(d,$q$v_hora not in ('','off','medio_off')$q$,$q$v_hora not in ('','off','medio_off','ausente')$q$);
     d:=replace(d,$q$Descanso válido: OFF o Medio OFF$q$,$q$Descanso válido: OFF, Medio OFF o Ausente$q$);
     previo:=$q$      elsif v_campo='inactivo_desde' then$q$;
     nuevo:=$q$      elsif v_campo='ausencia_observacion' then
        if jsonb_typeof(v_celda->v_campo) is distinct from 'string'
           or char_length(v_hora)>300
           or coalesce(v_celda->>'descanso','')<>'ausente' then
          raise exception 'Revisá la observación de la ausencia' using errcode='22023';
        end if;
      elsif v_campo='inactivo_desde' then$q$;
     d:=replace(d,previo,nuevo);
     previo:=$q$    if coalesce(v_celda->>'descanso','')='off' and$q$;
     nuevo:=$q$    -- munro_ausente_v1
    if coalesce(v_celda->>'descanso','')='ausente' and
       (nullif(v_celda->>'tm_e','') is not null or nullif(v_celda->>'tm_s','') is not null
        or nullif(v_celda->>'tt_e','') is not null or nullif(v_celda->>'tt_s','') is not null
        or coalesce(v_celda->>'vacaciones_dia','false')='true') then
      raise exception 'Ausente no admite horarios ni vacaciones' using errcode='22023';
    end if;
    if coalesce(v_celda->>'descanso','')='off' and$q$;
     d:=replace(d,previo,nuevo);
   elsif p.tipo='cierre' then
     d:=replace(d,$q$coalesce(x.d->>'descanso','')<>'off'$q$,$q$coalesce(x.d->>'descanso','') not in ('off','ausente') /* munro_ausente_v1 */$q$);
   elsif p.tipo='ver' then
     previo:=$q$ return jsonb_build_object('semana',v_semana,'personas'$q$;
     nuevo:=$q$ -- munro_ausente_v1
 if not rm_test_private.horarios_puede_archivar('munro') then
   select coalesce(jsonb_agg(jsonb_set(v,'{datos}',rm_test_private.munro_horarios_sin_nota_ausencia(v->'datos')) order by ord),'[]'::jsonb)
     into v_planillas from jsonb_array_elements(v_planillas) with ordinality t(v,ord);
   select coalesce(jsonb_agg(jsonb_set(v,'{datos}',rm_test_private.munro_horarios_sin_nota_ausencia(v->'datos')) order by ord),'[]'::jsonb)
     into v_historial from jsonb_array_elements(v_historial) with ordinality t(v,ord);
 end if;
 return jsonb_build_object('semana',v_semana,'personas'$q$;
     d:=replace(d,previo,nuevo);
   else
     d:=replace(d,$q$'datos',x.datos,$q$,$q$'datos',rm_test_private.munro_horarios_sin_nota_ausencia(x.datos), /* munro_ausente_v1 */$q$);
   end if;
   if position('munro_ausente_v1' in d)=0 then raise exception 'No se pudo actualizar %',p.firma;end if;
   execute d;
 end loop;
end$patch$;

