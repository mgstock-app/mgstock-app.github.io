import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
const sql=process.env.WAI_PANEL_SQL||readFileSync('entornos/sql/wai-operador-piloto.sql','utf8');
// Before #859 is merged, this fixture mirrors its exact scope table/helpers; after
// merge, read those definitions directly, never stub the contact hash check.
const guardFile='entornos/sql/wai-piloto-ambito-v2.sql';
const guard=existsSync(guardFile)?readFileSync(guardFile,'utf8').split('-- Patch exact anchors')[0]+'commit;':"-- One explicitly armed pilot: no global reopening of old locations or contacts.\n-- Default OFF. No secret, phone, data deletion, or runtime activation.\nbegin;\ncreate table if not exists gestlok_chat_private.wai_piloto_ambito_v2 (\n id boolean primary key default true check(id),\n habilitacion_id uuid, instancia uuid, tester_hash text, desde timestamptz, hasta timestamptz,\n check ((habilitacion_id is null and instancia is null and tester_hash is null and desde is null and hasta is null)\n or (habilitacion_id is not null and instancia is not null and tester_hash is not null and tester_hash ~ '^[a-f0-9]{64}$'\n and desde is not null and hasta is not null and hasta>desde and hasta-desde<=interval '5 minutes'))\n);\nalter table gestlok_chat_private.wai_piloto_ambito_v2 enable row level security;\nrevoke all on gestlok_chat_private.wai_piloto_ambito_v2 from public,anon,authenticated;\ninsert into gestlok_chat_private.wai_piloto_ambito_v2(id) values(true) on conflict do nothing;\n\ncreate or replace function gestlok_chat_private.wai_piloto_ambito_linea(p_id uuid)\nreturns boolean language sql stable set search_path='' as $$\n select exists(select 1 from gestlok_chat_private.wai_piloto_ambito_v2 a where a.id\n and a.habilitacion_id=p_id and a.desde<=statement_timestamp() and a.hasta>statement_timestamp())\n$$;\ncreate or replace function gestlok_chat_private.wai_piloto_ambito_instancia(p_instancia uuid)\nreturns boolean language sql stable set search_path='' as $$\n select exists(select 1 from gestlok_chat_private.wai_piloto_ambito_v2 a where a.id\n and a.instancia=p_instancia and a.desde<=statement_timestamp() and a.hasta>statement_timestamp())\n$$;\ncreate or replace function gestlok_chat_private.wai_piloto_ambito_contacto(p_id uuid,p_tester text,p_fecha timestamptz)\nreturns boolean language sql stable set search_path='' as $$\n select exists(select 1 from gestlok_chat_private.wai_piloto_ambito_v2 a where a.id\n and a.habilitacion_id=p_id and a.desde<=statement_timestamp() and a.hasta>statement_timestamp()\n and p_fecha>=date_trunc('second',a.desde) and p_fecha<a.hasta\n and a.tester_hash=encode(sha256(convert_to(gestlok_chat_private.whatsapp_exclusion_key(p_tester),'UTF8')),'hex'))\n$$;\nrevoke all on function gestlok_chat_private.wai_piloto_ambito_linea(uuid) from public,anon,authenticated;\nrevoke all on function gestlok_chat_private.wai_piloto_ambito_instancia(uuid) from public,anon,authenticated;\nrevoke all on function gestlok_chat_private.wai_piloto_ambito_contacto(uuid,text,timestamptz) from public,anon,authenticated;\n\ncommit;";
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
test('Ensayo de operador: nunca otro local/contacto, señal y entrada nueva obligatorias, permisos, confirmaciones y cierre',async()=>{
 const db=new PGlite();
 try{
 await db.exec(`
 create role anon;create role authenticated;
 create schema auth;create schema gestlok_chat_private;set search_path=gestlok_chat_private,public;
 create function auth.uid() returns uuid language sql as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
 create table sucursales(id uuid primary key,slug text,nombre text,activa boolean default true);
 create table wai_piloto_entorno(id boolean primary key,habilitado boolean);insert into wai_piloto_entorno values(true,false);
 create table wai_piloto_consumo(id boolean primary key,habilitado boolean,desde timestamptz,hasta timestamptz);
 insert into wai_piloto_consumo values(true,false,clock_timestamp()-interval '1 minute',clock_timestamp()+interval '3 minutes');
 create table wai_pilotos(id uuid primary key,sucursal_id uuid,habilitacion_id uuid,tester text,creado_at timestamptz default now());
 create table wai_sesiones(habilitacion_id uuid,central_instancia uuid,estado text,wa_verificada_at timestamptz,solicitada_at timestamptz,senal_at timestamptz,imagenes_at timestamptz,motor_fotos text,motor_fotos_at timestamptz);
 create table wai_atencion_hilos(hilo_id uuid primary key,ciclo_id uuid,manual boolean default false,pendiente boolean default false);
 create table wai_ciclos(id uuid primary key,cerrado_at timestamptz);
 create table wai_mensajes(id uuid primary key default gen_random_uuid(),piloto_id uuid,direccion text,texto text,estado text,evento text,entregado_at timestamptz,cancelada_at timestamptz,creado_at timestamptz default clock_timestamp());
 create table wai_publicidad_config(sucursal_id uuid primary key,modo text,texto text,imagen_url text,version uuid);
 create table calls(accion text,sucursal uuid,piloto uuid,evento uuid,contenido text);
 create table lineas(id uuid,numero text,sucursal uuid);
 create function whatsapp_exclusion_key(text) returns text language sql as $$select $1$$;
 create function wai_piloto_consumo_vigente() returns boolean language sql as $$select habilitado and ahora< hasta from gestlok_chat_private.wai_piloto_consumo cross join (select clock_timestamp() as ahora) x where id$$;
 create function wai_respaldo_habilitado() returns boolean language sql as $$select false$$;
 create function wai_portal_nivel(uuid) returns text language sql as $$select case when auth.uid()='${id(99)}'::uuid then 'configurar' else null end$$;
 create function wai_central_lineas() returns table(id uuid,numero text,sucursal uuid) language sql as $$select * from gestlok_chat_private.lineas$$;
 create function wai_web_ligero(uuid) returns boolean language sql as $$select true$$;
 create function wai_hilo(wai_pilotos) returns uuid language sql as $$select $1.id$$;
 -- Deliberately permissive pilot/line transport mocks: the wrapper must still enforce exact window and hash.
 create function wai_piloto_vigente(wai_pilotos) returns boolean language sql as $$select true$$;
 create function wai_turno_vigente(uuid,uuid) returns boolean language sql as $$select true$$;
 create function wai_publicidad_imagen_valida(uuid,text) returns boolean language sql as $$select true$$;
 create function wai_publicidad_estado(uuid,uuid) returns jsonb language sql set search_path=gestlok_chat_private,public as $$select case when exists(select 1 from calls where accion='publicidad' and piloto=$2) then '{"estado":"pendiente"}'::jsonb else null end$$;
 create function public.gestlok_chat_wai_aviso_retira(uuid) returns text language sql as $$select 'Aviso local de prueba'::text$$;
 create function public.gestlok_chat_wai_bandeja(s uuid,a text,p uuid,t text,e text) returns jsonb language plpgsql set search_path=gestlok_chat_private,public as $$
 begin
  if a<>'responder' then raise exception 'Lectura de bandeja prohibida';end if;
  insert into calls values(a,s,p,e::uuid,t);return '{"ok":true}'::jsonb;
 end$$;
 create function public.gestlok_chat_wai_publicidad_enviar(s uuid,p uuid,e uuid,v uuid) returns boolean language plpgsql set search_path=gestlok_chat_private,public as $$begin insert into calls values('publicidad',s,p,e,v::text);return true;end$$;
 create function public.gestlok_chat_wai_atencion_accion(s uuid,p uuid,a text,e uuid) returns boolean language plpgsql set search_path=gestlok_chat_private,public as $$begin insert into calls values(a,s,p,e,null);return true;end$$;
 ${guard}
 ${sql}
 `);
 const q=async(s,args=[]) => (await db.query(s,args)).rows;
 const call=async(slug='mi-gusto-munro',action='estado',event=null,version=null,text=null,confirm=false)=>(await q('select public.gestlok_chat_wai_operador_piloto($1,$2,$3,$4,$5,$6) salida',[slug,action,event,version,text,confirm]))[0].salida;
 await q("select set_config('test.uid',$1,false)",[id(99)]);
 for(const [n,name] of [[2,'mi-gusto-munro'],[3,'otro-local-ficticio']]){
  await q('insert into sucursales values ($1,$2,$2,true)',[id(n),name]);await q('insert into lineas values ($1,$2,$3)',[id(n+10),'linea-ficticia',id(n)]);
 }
 await assert.rejects(call(),/cerrado/);
 await q("update wai_piloto_ambito_v2 set habilitacion_id=$1,instancia=$2,tester_hash=encode(sha256(convert_to('tester-autorizado','UTF8')),'hex'),desde=clock_timestamp()-interval '10 seconds',hasta=clock_timestamp()+interval '3 minutes' where id",[id(12),id(50)]);
 await assert.rejects(call(),/cerrado/);
 await q('update wai_piloto_entorno set habilitado=true where id');await q('update wai_piloto_consumo set habilitado=true where id');
 await q("select set_config('test.uid',$1,false)",[id(98)]);await assert.rejects(call(),/cerrado/);
 await q("select set_config('test.uid',$1,false)",[id(99)]);
 await assert.rejects(call('otro-local-ficticio'),/cerrado/);
 for(const [n,s,line,contact,old] of [[20,2,12,'tester-autorizado',false],[21,2,12,'tester-no-autorizado',false],[22,3,13,'tester-autorizado',false],[23,2,12,'tester-autorizado',true]]){
  await q("insert into wai_pilotos values($1,$2,$3,$4,case when $5 then clock_timestamp()-interval '1 hour' else clock_timestamp() end)",[id(n),id(s),id(line),contact,old]);
  await q('insert into wai_ciclos values($1,null)',[id(n+100)]);await q('insert into wai_atencion_hilos(hilo_id,ciclo_id) values($1,$2)',[id(n),id(n+100)]);
  if(n!==20)await q("insert into wai_mensajes(piloto_id,direccion,texto,estado,evento) values($1,'entrada','NO MOSTRAR','recibido','oculto')",[id(n)]);
 }
 await q("insert into wai_sesiones values($1,$2,'conectado',clock_timestamp(),clock_timestamp()-interval '5 seconds',clock_timestamp(),null,null,null)",[id(12),id(51)]);
 await q("insert into wai_publicidad_config values($1,'ambos','publicidad simulada','imagen-ficticia',$2)",[id(2),id(60)]);
 let s=await call();assert.equal(s.listo,false);assert.deepEqual(s.mensajes,[]);
 await assert.rejects(call('mi-gusto-munro','retira',id(80),null,null,true),/sin contacto/);
 await q("insert into wai_mensajes(piloto_id,direccion,texto,estado,evento,creado_at) values($1,'entrada','ANTERIOR','recibido','old',clock_timestamp()-interval '1 hour')",[id(20)]);
 await q("insert into wai_mensajes(piloto_id,direccion,texto,estado,evento) values($1,'entrada','Hola de prueba','recibido','actual')",[id(20)]);
 s=await call();assert.equal(s.listo,false);assert.equal(s.mensajes.length,1);
 await q('update wai_sesiones set central_instancia=$1 where habilitacion_id=$2',[id(50),id(12)]);
 s=await call();assert.equal(s.listo,true);assert.equal(s.imagenes,false);assert.equal(s.publicidad.lista,false);
 assert.equal(s.mensajes[0].texto,'Hola de prueba');
 assert.equal(JSON.stringify(s).includes('tester-'),false);
 await assert.rejects(call('mi-gusto-munro','publicidad',id(81),id(60),null,true),/Publicidad no habilitada/);
 await q("update wai_sesiones set imagenes_at=clock_timestamp(),motor_fotos='actual',motor_fotos_at=clock_timestamp() where habilitacion_id=$1",[id(12)]);
 s=await call();assert.equal(s.publicidad.lista,true);
 await assert.rejects(call('mi-gusto-munro','retira',id(82)),/sin confirmación/);
 await assert.rejects(call('mi-gusto-munro','publicidad',id(83),id(61),null,true),/ya enviada/);
 await assert.rejects(call('otro-local-ficticio','retira',id(84),null,null,true),/cerrado/);
 assert.deepEqual(await call('mi-gusto-munro','retira',id(85),null,null,true),{ok:true});
 assert.deepEqual(await call('mi-gusto-munro','publicidad',id(86),id(60),null,true),{ok:true});
 await assert.rejects(call('mi-gusto-munro','publicidad',id(87),id(60),null,true),/ya enviada/);
 assert.deepEqual(await call('mi-gusto-munro','manual',id(88),null,null,true),{ok:true});
 assert.deepEqual(await call('mi-gusto-munro','mensaje',id(89),null,'Respuesta de prueba',true),{ok:true});
 const calls=await q('select accion,sucursal,piloto,contenido from calls order by evento');
 assert.deepEqual(calls.map(x=>x.accion),['responder','publicidad','manual','responder']);
 assert.ok(calls.every(x=>x.sucursal===id(2)&&x.piloto===id(20)));
 assert.ok(calls[0].contenido.includes('Mi Gusto Munro'));assert.equal(calls[3].contenido,'Respuesta de prueba');
 const [priv]=await q("select has_function_privilege('anon','public.gestlok_chat_wai_operador_piloto(text,text,uuid,uuid,text,boolean)','execute') anon,has_function_privilege('authenticated','public.gestlok_chat_wai_operador_piloto(text,text,uuid,uuid,text,boolean)','execute') autorizado");
 assert.deepEqual(priv,{anon:false,autorizado:true});
 await q("update wai_piloto_ambito_v2 set desde=clock_timestamp()-interval '2 minutes',hasta=clock_timestamp()-interval '1 second' where id");
 await assert.rejects(call(),/cerrado/);await assert.rejects(call('mi-gusto-munro','mensaje',id(90),null,'Fuera de hora',true),/cerrado/);
 }finally{await db.close();}
});