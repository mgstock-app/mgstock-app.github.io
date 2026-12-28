import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
const sql=process.env.WAI_RESUMEN_SQL||readFileSync('entornos/sql/wai-bandeja-resumen.sql','utf8');
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const hilo=n=>id(1000+2*n);
test('Bandeja resumida WAI: prioridad global, paginación sin huecos, permiso, búsqueda, no leídos y menor payload',async()=>{
 const db=new PGlite();
 try{
 await db.exec(`
 create role anon;create role authenticated;create schema auth;create schema gestlok_chat_private;set search_path=gestlok_chat_private,public;
 create function auth.uid() returns uuid language sql as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
 create function wai_portal_nivel(uuid) returns text language sql as $$select case when $1='${id(1)}'::uuid then case auth.uid() when '${id(99)}'::uuid then 'configurar' when '${id(98)}'::uuid then 'ver' end end$$;
 create function whatsapp_exclusion_key(text) returns text language sql as $$select regexp_replace($1,'[^0-9]','','g')$$;
 create function wai_web_ligero(uuid) returns boolean language sql as $$select true$$;
 create function wai_pedidos_internos(uuid) returns boolean language sql as $$select false$$;
 create table wai_piloto_entorno(id boolean primary key,habilitado boolean);insert into wai_piloto_entorno values(true,true);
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
 const get=async({local=id(1),vista='activas',busqueda='',texto=false,limite=10,snapshot=null,cursor=null,rev=null,etag=null,hiloActivo=null,soloSenal=false}={})=>(await q('select public.gestlok_chat_wai_bandeja_resumen($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) r',[local,vista,busqueda,texto,limite,snapshot,cursor?JSON.stringify(cursor):null,rev,etag,hiloActivo,soloSenal]))[0].r;
 const start=performance.now(),first=await get(),firstMs=performance.now()-start;
 assert.equal(first.conexion.length,1);assert.equal(first.conexion[0].id,id(10));assert.equal(first.conexion[0].estado,'conectado');assert.ok(first.conexion[0].valida_hasta);assert.ok(first.conexion[0].vigencia_ms>0&&first.conexion[0].vigencia_ms<=30000);
 assert.ok(!JSON.stringify(first).includes('QR-SECRETO'));assert.ok(!('numero' in first.conexion[0]));assert.ok(!('qr' in first.conexion[0]));
 const only=await get({soloSenal:true});assert.equal(only.solo_senal,true);assert.ok(!('chats' in only));assert.equal(only.conexion.length,1);
 assert.equal(first.chats.length,10);assert.equal(first.total_vista,58);assert.equal(first.archivadas,1);
 assert.deepEqual(first.urgencias,{reclamos:2,pedidos:1,humanos:1});
 assert.equal(first.incidencias.total,1);assert.equal(first.incidencias.ultima.hilo,hilo(55));
 assert.deepEqual(first.chats.slice(0,4).map(c=>c.prioridad),[4,4,2,1]);
 assert.ok(first.chats.every(c=>c.ultimo.texto.length<=240&&!('mensajes' in c)&&!('pedidos' in c)));
 assert.ok(!JSON.stringify(first).includes('foto-privada'));assert.ok(!JSON.stringify(first).includes('OTRA SUCURSAL'));
 const expectedIds=new Set(Array.from({length:60},(_,i)=>i+1).filter(i=>i!==5&&i!==6).map(hilo));
 let all=[...first.chats],page=first;
 while(page.siguiente){page=await get({snapshot:first.snapshot,cursor:page.siguiente,rev:first.revision_orden});assert.equal(page.reiniciar,undefined);all.push(...page.chats);}
 assert.equal(all.length,58);assert.equal(new Set(all.map(c=>c.id)).size,58);assert.deepEqual(new Set(all.map(c=>c.id)),expectedIds);
 // Order is global, not just pagewise. On tied timestamps/canonical IDs, keyset remains deterministic.
 for(let i=1;i<all.length;i++){
  const a=all[i-1],b=all[i];
  assert.ok(a.prioridad>b.prioridad||a.prioridad===b.prioridad&&(Date.parse(a.fecha)>Date.parse(b.fecha)||Date.parse(a.fecha)===Date.parse(b.fecha)&&a.id<b.id));
 }
 const unchangedStart=performance.now(),unchanged=await get({etag:first.etag}),unchangedMs=performance.now()-unchangedStart;
 assert.equal(unchanged.sin_cambios,true);assert.equal(unchanged.conexion.length,1);assert.equal('chats' in unchanged,false);assert.equal(unchanged.revision_orden,first.revision_orden);
 assert.equal((await get({busqueda:'aguila'})).chats[0].id,hilo(30));assert.equal((await get({busqueda:'nombre unico'})).chats[0].id,hilo(31));
 assert.equal((await get({busqueda:'(11) 00-0030'})).chats[0].id,hilo(30));
 assert.equal((await get({busqueda:'Frase especial'})).chats.length,0);
 assert.equal((await get({busqueda:'Frase especial',texto:true})).chats[0].id,hilo(50));
 await assert.rejects(get({busqueda:'Frase especial',texto:true,etag:first.etag}),/Consulta inválida/);
 assert.equal((await get({vista:'archivadas'})).chats[0].id,hilo(5));
 assert.equal((await get({vista:'urgentes'})).total_vista,4);
 const selected=await get({hiloActivo:hilo(30)});assert.equal(selected.seleccion.hilo,hilo(30));assert.ok(!selected.chats.some(x=>x.id===hilo(30)));assert.ok(!('mensajes' in selected.seleccion));assert.equal((await get({hiloActivo:id(9000)})).seleccion,null);
 await q('update wai_mensajes set entregado_at=clock_timestamp() where id=$1',[selected.seleccion.ultima_salida_id]);const markerChanged=await get({hiloActivo:hilo(30),etag:selected.etag});assert.equal(markerChanged.sin_cambios,false);assert.ok(markerChanged.seleccion.ultima_salida_entregada_at);
 await q("update wai_sesiones set wa_verificada_at=now()-interval '40 seconds' where habilitacion_id=$1",[id(10)]);
 const staleSignal=await get({etag:first.etag});assert.equal(staleSignal.conexion[0].estado,'verificando');assert.equal(staleSignal.sin_cambios,true);
 await q("select set_config('test.enabled','off',false)");const stopped=await get();assert.equal(stopped.piloto_pausado,true);assert.ok(!('chats' in stopped));assert.deepEqual(stopped.conexion,[]);
 await q("select set_config('test.enabled','on',false)");
 await q('delete from test_lineas where id=$1',[id(10)]);const noLine=await get();assert.equal(noLine.piloto_pausado,true);assert.ok(!('chats' in noLine));await q('insert into test_lineas values($1,$2,$3)',[id(10),'+5491100000000',id(1)]);
 const noUnread=await get({busqueda:'0009'});assert.equal(noUnread.chats.find(c=>c.id===hilo(9)).sin_leer,0);
 assert.ok(!(await get({vista:'sin_leer',busqueda:'0009'})).chats.some(c=>c.id===hilo(9)));
 await q("select set_config('test.uid',$1,false)",[id(98)]);
 assert.equal((await get({busqueda:'0009'})).chats.find(c=>c.id===hilo(9)).sin_leer,60);
 const highUnread=(await get({busqueda:'0010'})).chats.find(c=>c.id===hilo(10));assert.equal(highUnread.sin_leer,100);assert.equal(highUnread.sin_leer_mas,true);
 await q("select set_config('test.uid',$1,false)",[id(97)]);await assert.rejects(get(),/Sin permiso/);
 await q("select set_config('test.uid',$1,false)",[id(99)]);await assert.rejects(get({local:id(2)}),/Sin permiso/);
 await assert.rejects(get({cursor:{}}),/Cursor inválido/);
 assert.equal((await get({snapshot:new Date(Date.now()-16*60*1000).toISOString()})).reiniciar,true);
 assert.equal((await q('select count(*)::integer n from wai_mensajes'))[0].n,totalBefore);
 // Changes while paging must invalidate the cursor, not silently move a thread.
 await q("insert into wai_atencion_hilos(hilo_id,pendiente) values($1,true)",[hilo(40)]);
 const changedPage=await get({snapshot:first.snapshot,cursor:first.siguiente,rev:first.revision_orden});assert.equal(changedPage.reiniciar,true);assert.equal('chats' in changedPage,false);
 // An inbound message after archive shows up on a fresh first page/query.
 await q("insert into wai_mensajes(piloto_id,direccion,texto,creado_at,estado) values($1,'entrada','Volvió el contacto',clock_timestamp(),'recibido')",[hilo(5)]);
 const reopened=await get({busqueda:'0005'});assert.equal(reopened.chats.find(c=>c.id===hilo(5)).visibilidad,null);
 assert.equal(reopened.archivadas,0);
 const [priv]=await q("select has_function_privilege('anon','public.gestlok_chat_wai_bandeja_resumen(uuid,text,text,boolean,integer,timestamptz,jsonb,text,text,uuid,boolean)','execute') anon,has_function_privilege('authenticated','public.gestlok_chat_wai_bandeja_resumen(uuid,text,text,boolean,integer,timestamptz,jsonb,text,text,uuid,boolean)','execute') authd");
 assert.deepEqual(priv,{anon:false,authd:true});
 const [full]=await q("select octet_length(jsonb_agg(jsonb_build_object('id',m.id,'texto',m.texto,'foto',m.imagen_url,'estado',m.estado))::text) bytes from wai_mensajes m join wai_pilotos p on p.id=m.piloto_id where p.sucursal_id=$1",[id(1)]);
 const pageBytes=Buffer.byteLength(JSON.stringify(first)),unchangedBytes=Buffer.byteLength(JSON.stringify(unchanged));
 assert.ok(pageBytes<full.bytes/20);assert.ok(unchangedBytes<pageBytes/10);
 console.log('Fixture PGlite: '+totalBefore+' mensajes, JSON referencia texto/foto '+full.bytes+' bytes, página '+pageBytes+' bytes, sin cambios '+unchangedBytes+' bytes. Lectura local '+firstMs.toFixed(1)+' ms, sin cambios '+unchangedMs.toFixed(1)+' ms; no es consumo real de Supabase.');
 }finally{await db.close();}
});