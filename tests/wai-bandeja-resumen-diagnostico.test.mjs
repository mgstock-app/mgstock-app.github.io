import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
const sql=process.env.WAI_RESUMEN_SQL||readFileSync('entornos/sql/wai-bandeja-resumen.sql','utf8');
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const hilo=n=>id(1000+2*n);
test('Diagnóstico de WAI apagado: tres roles, 3 sesiones, límites y datos privados',async()=>{
 const db=new PGlite();
 try{
 await db.exec(`
 create role anon;create role authenticated;create schema auth;create schema gestlok_chat_private;set search_path=gestlok_chat_private,public;
 create function auth.uid() returns uuid language sql as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
 create function wai_portal_nivel(uuid) returns text language sql as $$select case when $1='${id(1)}'::uuid then case auth.uid() when '${id(99)}'::uuid then 'configurar' when '${id(98)}'::uuid then 'ver' when '${id(96)}'::uuid then 'configurar' when '${id(95)}'::uuid then 'gestionar' end end$$;
 create function whatsapp_exclusion_key(text) returns text language sql as $$select regexp_replace($1,'[^0-9]','','g')$$;
 create function wai_web_ligero(uuid) returns boolean language sql as $$select true$$;
 create function wai_pedidos_internos(uuid) returns boolean language sql as $$select false$$;
 create table wai_piloto_entorno(id boolean primary key,habilitado boolean);insert into wai_piloto_entorno values(true,true);
 create table sucursales(id uuid primary key);insert into sucursales values('${id(1)}'),('${id(2)}');
 create table wai_piloto_ambito_v2(id boolean primary key,desde timestamptz,hasta timestamptz);insert into wai_piloto_ambito_v2 values(true,null,null);
 create function wai_respaldo_habilitado() returns boolean language sql as $$select coalesce(current_setting('test.backup',true),'')='on'$$;
 create table test_lineas(id uuid primary key,numero text,sucursal uuid);
 create table wai_sesiones(habilitacion_id uuid primary key,estado text,senal_at timestamptz,wa_verificada_at timestamptz,qr text);
 create function wai_central_lineas() returns table(id uuid,numero text,sucursal uuid) language sql as $$select * from gestlok_chat_private.test_lineas$$;
 create function wai_piloto_consumo_vigente() returns boolean language sql as $$select coalesce(current_setting('test.enabled',true),'')<>'off'$$;
 create function wai_recepcion_activa(uuid) returns boolean language sql as $$select exists(select 1 from gestlok_chat_private.wai_sesiones where habilitacion_id=$1 and estado='conectado' and senal_at>now()-interval '30 seconds' and wa_verificada_at>now()-interval '35 seconds')$$;
 create table wai_pilotos(id uuid primary key,sucursal_id uuid,habilitacion_id uuid,tester text,creado_at timestamptz,vence_at timestamptz,cancelado boolean default false,alerta_sync text,alerta_sync_at timestamptz);
 create index wai_pilotos_canal_contacto_idx on wai_pilotos(sucursal_id,whatsapp_exclusion_key(tester));
 create function wai_piloto_vigente(wai_pilotos) returns boolean language sql as $$select $1.vence_at>statement_timestamp() and not $1.cancelado$$;
 create table wai_mensajes(id uuid primary key default gen_random_uuid(),piloto_id uuid,direccion text,texto text,creado_at timestamptz,estado text,eliminado_at timestamptz,cancelada_at timestamptz,editado_at timestamptz,reservado_at timestamptz,entregado_at timestamptz,imagen_url text);
 create index wai_mensajes_piloto_idx on wai_mensajes(piloto_id,creado_at);
 create table wai_atencion_hilos(hilo_id uuid primary key,ciclo_id uuid,manual boolean default false,pendiente boolean default false,pedido_solicitado_at timestamptz,ficha jsonb);
 create table wai_ciclos(id uuid primary key,cerrado_at timestamptz);
 create table wai_pedidos(hilo_id uuid,estado text,valoracion text,resuelto_at timestamptz);
 create index wai_pedidos_hilo_idx on wai_pedidos(hilo_id);
 create table wai_vision_trabajos(sucursal_id uuid,hilo_id uuid,categoria text,reclamo_resuelto_at timestamptz);
 create index wai_vision_trabajos_hilo on wai_vision_trabajos(hilo_id);
 create table wai_programaciones(ciclo_id uuid,estado text);
 create table wai_alias_contactos(sucursal_id uuid,numero_clave text,alias text,primary key(sucursal_id,numero_clave));
 create table wai_nombres_agenda(habilitacion_id uuid,numero_clave text,nombre text,primary key(habilitacion_id,numero_clave));
 create table wai_conversacion_visibilidad(sucursal_id uuid,hilo_id uuid primary key,estado text,hasta timestamptz);
 create table wai_lecturas(usuario_id uuid,mensaje_id uuid,primary key(usuario_id,mensaje_id));
 create function wai_canal_estado(uuid,text) returns text language sql as $$select null::text$$;
 create function wai_publicidad_estado(uuid,uuid) returns jsonb language sql as $$select null::jsonb$$;
 ${sql}
 `);
 const q=async(s,args=[]) => (await db.query(s,args)).rows;
 await q("select set_config('test.uid',$1,false)",[id(99)]);
 // Two unrelated local lines; a QR payload must never be returned by metadata.
 await db.exec(`insert into test_lineas values('${id(10)}','+5491100000000','${id(1)}'),('${id(11)}','+5491100000011','${id(2)}');
 insert into wai_sesiones values('${id(10)}','conectado',now(),now(),'QR-SECRETO-FICTICIO'),('${id(11)}','conectado',now(),now(),'QR-OTRA-SUCURSAL');`);
 // 60 distinct canonical threads, 2 pilots each, 120 history rows each.
 await db.exec(`
 insert into wai_pilotos(id,sucursal_id,habilitacion_id,tester,creado_at,vence_at)
 select ('00000000-0000-4000-8000-'||lpad((1000+2*i+g)::text,12,'0'))::uuid,
 '${id(1)}','${id(10)}','+5491100'||lpad(i::text,4,'0'),now()-interval '3 hours'+g*interval '1 minute',case when g=0 then now()-interval '1 hour' else now()+interval '10 minutes' end
 from generate_series(1,60) i cross join generate_series(0,1) g;
 insert into wai_mensajes(piloto_id,direccion,texto,creado_at,estado,imagen_url)
 select p.id,case when j%2=0 then 'entrada' else 'salida' end,repeat('Mensaje ficticio con muchos caracteres. ',16)||j,
 now()-interval '2 hours'+(right(p.tester,4)::integer/2)*interval '1 minute'+j*interval '1 second',
 case when j%2=0 then 'recibido' else 'aceptado' end,'https://example.test/foto-privada.jpg'
 from wai_pilotos p cross join generate_series(1,60) j;
 insert into wai_pilotos(id,sucursal_id,habilitacion_id,tester,creado_at,vence_at) values('${id(9000)}','${id(2)}','${id(11)}','+5491100000001',now()-interval '3 hours',now()+interval '1 hour');
 insert into wai_mensajes(piloto_id,direccion,texto,creado_at,estado) values('${id(9000)}','entrada','OTRA SUCURSAL',now()-interval '1 hour','recibido');
 insert into wai_pedidos values('${hilo(1)}','entregado','problema',null);
 insert into wai_atencion_hilos(hilo_id,ciclo_id,pedido_solicitado_at,ficha) values('${hilo(2)}','${id(2002)}',now()-interval '3 minutes','{}');
 insert into wai_atencion_hilos(hilo_id,ciclo_id,pendiente) values('${hilo(3)}','${id(2003)}',true);
 insert into wai_vision_trabajos values('${id(1)}','${hilo(4)}','reclamo',null);
 insert into wai_conversacion_visibilidad values('${id(1)}','${hilo(5)}','archivada',now()),('${id(1)}','${hilo(6)}','eliminada',now()),('${id(1)}','${hilo(7)}','archivada',now()-interval '3 hours');
 insert into wai_alias_contactos values('${id(1)}','54911000030','Águila');
 insert into wai_nombres_agenda values('${id(10)}','54911000031','Nombre Único');
 insert into wai_lecturas select '${id(99)}',m.id from wai_pilotos p join wai_mensajes m on m.piloto_id=p.id where p.tester='+54911000009' and m.direccion='entrada' and p.sucursal_id='${id(1)}';
 insert into wai_mensajes(piloto_id,direccion,texto,creado_at,estado)
 select '${hilo(10)}','entrada','Otro mensaje de prueba',now()-interval '1 hour'+i*interval '1 second','recibido' from generate_series(1,120) i;
 insert into wai_mensajes(piloto_id,direccion,texto,creado_at,estado) values('${hilo(50)}','entrada','Frase especial de búsqueda histórica',now()-interval '3 hours','recibido');
 update wai_pilotos set alerta_sync='voto_incierto',alerta_sync_at=now()-interval '1 minute' where id='${hilo(55)}';
 `);
 const totalBefore=(await q('select count(*)::integer n from wai_mensajes'))[0].n;

 const diag=process.env.WAI_DIAG_SQL||readFileSync('entornos/sql/wai-bandeja-resumen-diagnostico.sql','utf8');
 await db.exec(diag);
 const win=id(777),other=id(778),expired=id(779);
 await db.exec(`
 insert into wai_diag_resumen_ventanas(id,sucursal_id,desde,hasta,max_lecturas)
 values('${win}','${id(1)}',now()-interval '1 minute',now()+interval '9 minutes',96),
 ('${other}','${id(2)}',now()-interval '1 minute',now()+interval '9 minutes',96),
 ('${expired}','${id(1)}',now()-interval '10 minutes',now()-interval '5 minutes',96);
 insert into wai_diag_resumen_autorizados values('${win}','${id(99)}'),('${win}','${id(96)}'),('${win}','${id(95)}'),('${win}','${id(98)}'),('${other}','${id(99)}'),('${expired}','${id(99)}');
 `);
 const login=uid=>q("select set_config('test.uid',$1,false)",[uid]);
 const get=async(session,etag=null,window=win)=>(await q('select public.gestlok_chat_wai_diagnostico_resumen($1,$2,$3) r',[window,session,etag]))[0].r;
 await assert.rejects(get(id(201)),/no autorizado/); // pilot on
 await q("select set_config('test.enabled','off',false)");
 await assert.rejects(get(id(201)),/no autorizado/); // global environment still enabled
 await q('update wai_piloto_entorno set habilitado=false');
 await q("select set_config('test.backup','on',false)");await assert.rejects(get(id(201)),/no autorizado/);await q("select set_config('test.backup','off',false)");
 await q("update wai_piloto_ambito_v2 set desde=now()-interval '1 minute',hasta=now()+interval '4 minutes'");await assert.rejects(get(id(201)),/no autorizado/);
 await q("update wai_piloto_ambito_v2 set desde=now()+interval '1 minute',hasta=now()+interval '4 minutes'");await assert.rejects(get(id(201)),/no autorizado/); // armed, not yet active
 await q("update wai_piloto_ambito_v2 set desde=null,hasta=null");
 const a=await get(id(201));assert.equal(a.senal,'pausada_ficticia');assert.equal(a.filas,25);assert.ok(a.metadata_bytes>1000);assert.equal(a.restantes_ventana,95);assert.equal(a.restantes_sesion,31);assert.ok(a.vence_en_ms>0&&a.vence_en_ms<=900000);
 assert.ok(!('chats' in a));assert.ok(!('conexion' in a));assert.ok(!JSON.stringify(a).includes('foto-privada'));assert.ok(!JSON.stringify(a).includes('QR-SECRETO'));assert.ok(!JSON.stringify(a).includes('+549'));
 await assert.rejects(get(id(201)),/Límite/); // no repeated queries
 await login(id(96));const b=await get(id(202));assert.equal(b.restantes_ventana,94);
 await login(id(95));const c=await get(id(203));assert.equal(c.restantes_ventana,93);
 // Three known users (creator/owner/manager), fourth tab and session impersonation denied.
 await assert.rejects(get(id(204)),/Límite/);
 await q("update wai_diag_resumen_sesiones set ultimo_at=now()-interval '25 seconds' where ventana_id=$1",[win]);
 await assert.rejects(get(id(201)),/Límite/);
 await login(id(98));await assert.rejects(get(id(204)),/no autorizado/); // even explicit grant cannot give a viewer operator access
 await login(id(97));await assert.rejects(get(id(204)),/no autorizado/);
 await q("select set_config('test.uid','',false)");await assert.rejects(get(id(204)),/no autorizado/);
 await login(id(99));await assert.rejects(get(id(204),null,other),/no autorizado/);await assert.rejects(get(id(204),null,expired),/no autorizado/);
 const unchanged=await get(id(201),a.etag);assert.equal(unchanged.sin_cambios,true);assert.equal(unchanged.filas,0);assert.ok(unchanged.metadata_bytes<a.metadata_bytes/10);
 const [counts]=await q("select (select lecturas from wai_diag_resumen_ventanas where id=$1) n,(select count(*)::integer from wai_diag_resumen_sesiones where ventana_id=$1) sesiones",[win]);assert.deepEqual(counts,{n:4,sesiones:3});
 await q("update wai_diag_resumen_sesiones set lecturas=32,ultimo_at=now()-interval '25 seconds' where ventana_id=$1 and sesion=$2",[win,id(201)]);
 await assert.rejects(get(id(201)),/Límite/);
 await q("update wai_diag_resumen_ventanas set lecturas=max_lecturas where id=$1",[win]);
 await login(id(96));await assert.rejects(get(id(202)),/finalizado/);
 const [priv]=await q("select has_function_privilege('anon','public.gestlok_chat_wai_diagnostico_resumen(uuid,uuid,text)','execute') anon,has_function_privilege('authenticated','public.gestlok_chat_wai_diagnostico_resumen(uuid,uuid,text)','execute') authd,has_function_privilege('authenticated','gestlok_chat_private.wai_bandeja_resumen_diag_core(uuid,text,text,boolean,integer,timestamptz,jsonb,text,text,uuid,boolean)','execute') core,has_table_privilege('authenticated','gestlok_chat_private.wai_diag_resumen_ventanas','update') tabla");
 assert.deepEqual(priv,{anon:false,authd:true,core:false,tabla:false});
 // A failure inside the read core is sanitized and charges the QA quota, not the business records.
 await login(id(99));const ewin=id(780);
 await q("insert into wai_diag_resumen_ventanas(id,sucursal_id,desde,hasta) values($1,$2,now()-interval '1 minute',now()+interval '4 minutes')",[ewin,id(1)]);
 await q("insert into wai_diag_resumen_autorizados values($1,$2)",[ewin,id(99)]);
 await db.exec(`do $a$ declare d text; begin d:=pg_get_functiondef('gestlok_chat_private.wai_bandeja_resumen_diag_core(uuid,text,text,boolean,integer,timestamptz,jsonb,text,text,uuid,boolean)'::regprocedure);execute replace(d,'conexion:=jsonb_build_array','raise exception ''SECRETO FICTICIO''; conexion:=jsonb_build_array');end $a$;`);
 const bad=await get(id(206),null,ewin);assert.deepEqual(bad,{ok:false,detenido:true,mensaje:'Diagnóstico no disponible'});assert.ok(!JSON.stringify(bad).includes('SECRETO'));
 assert.equal((await q('select lecturas from wai_diag_resumen_ventanas where id=$1',[ewin]))[0].lecturas,1);
 assert.equal((await q('select count(*)::integer n from wai_mensajes'))[0].n,totalBefore);
 console.log('Diagnóstico tres usuarios ficticios: agregado '+a.metadata_bytes+' bytes, sin cambios '+unchanged.metadata_bytes+' bytes; '+a.consulta_ms+' ms de lectura local. Sólo cuota QA modificada.');
 }finally{await db.close();}
});
