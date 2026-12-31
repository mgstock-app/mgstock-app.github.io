import test from 'node:test';import assert from 'node:assert/strict';import{readFile}from'node:fs/promises';import{PGlite}from'@electric-sql/pglite';
const S='gestlok_chat_private',id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0'),token='a'.repeat(64),hash=c=>c.repeat(64),file=n=>readFile(new URL(n,import.meta.url),'utf8');
test('native WhatsApp text menu uses scoped cached live catalog, no links, dedup, preserves old behavior and handoff',async()=>{const db=new PGlite();try{
 await db.exec(`create schema ${S};create schema auth;create role anon;create role authenticated;create table ${S}.sucursales(id uuid primary key,slug text,activa boolean,tenant_id uuid);create table ${S}.whatsapp_excluidos(tenant_id uuid,sucursal_id uuid,clave text);create function ${S}.wai_publicidad_imagen_valida(uuid,text) returns boolean language sql stable as $$select false$$;create table ${S}.wai_publicidad_config(sucursal_id uuid primary key,version uuid,texto text,modo text,imagen_url text);create function ${S}.whatsapp_exclusion_key(text) returns text language sql immutable as $$select regexp_replace($1,'[^0-9]','','g')$$;create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.uid',true),'')::uuid$$;create function ${S}.wai_portal_nivel(uuid) returns text language sql stable as $$select case when $1='${id(10)}' and auth.uid()='${id(19)}' then 'configurar' when $1='${id(10)}' and auth.uid()='${id(18)}' then 'gestionar' end$$;create function ${S}.wai_v2_config_real(uuid,text) returns jsonb language sql stable as $$select jsonb_build_object('texto','Mensaje local '||slug||' '||$2) from ${S}.sucursales where id=$1 and activa$$;`);
 for(const t of ['wai_piloto_entorno','wai_piloto_consumo','wai_respaldo_control'])await db.exec(`create table ${S}.${t}(id boolean primary key,habilitado boolean);insert into ${S}.${t} values(true,false);`);
 await db.exec(`create table ${S}.wai_piloto_ambito_v2(id boolean primary key,hasta timestamptz);insert into ${S}.wai_piloto_ambito_v2 values(true,null);`);
 await db.exec(`create table ${S}.wai_atencion_config(sucursal_id uuid primary key,agente_activo boolean);create table ${S}.categorias(id uuid primary key,sucursal_id uuid,nombre text,orden int,activa boolean);create table ${S}.productos(id uuid primary key,sucursal_id uuid,categoria_id uuid,nombre text,orden int,precio numeric,disponible boolean,activo boolean,reglas jsonb);create table ${S}.fixture_carta(sucursal_id uuid,categoria text,categoria_orden int,orden int,nombre text,precio numeric,disponible boolean,producto_id uuid,publicable boolean,visible boolean);create function ${S}.wai_menu_gestionado(uuid) returns boolean language sql stable as $$select true$$;create function ${S}.wai_autog_promo_visible(uuid,jsonb) returns boolean language sql stable as $$select coalesce(($2->>'visible')::boolean,true)$$;create function ${S}.wai_menu_filas(uuid) returns table(categoria text,categoria_orden int,orden int,nombre text,precio numeric,disponible boolean,producto_id uuid,publicable boolean,visible boolean) language sql stable as $$select categoria,categoria_orden,orden,nombre,precio,disponible,producto_id,publicable,visible from ${S}.fixture_carta where sucursal_id=$1$$;`);
 for(const f of ['wai-v2-relevo-contract.sql','wai-v2-comercial-contract.sql','wai-v2-business-contract.sql'])await db.exec(await file('./'+f));
 // Match the already deployed commercial schema's operator message types.
 await db.exec(`alter table ${S}.wai_v2_comercial_trabajos drop constraint wai_v2_comercial_trabajos_tipo_check;alter table ${S}.wai_v2_comercial_trabajos add constraint wai_v2_comercial_trabajos_tipo_check check(tipo in ('enlace_web','pedido','aviso_retira','publicidad','texto','nuevo_chat'));`);
 await db.exec(await file('./wai-v2-whatsapp-menu.sql'));
 await db.exec(await file('./wai-v2-native-buttons-candidate.sql'));
 await db.exec(await file('./wai-v2-greeting-response.sql'));
 const q=async(s,p=[]) =>(await db.query(s,p)).rows,val=async(s,p=[]) => (await q(s,p))[0].v;
 await q(`select ${S}.wai_v2_comercial_config_global(true,clock_timestamp()+interval '1 hour')`);
 const scopes={};for(const n of [10,20]){const num='12025550'+String(n).padStart(3,'0');await q(`insert into ${S}.sucursales values($1,$2,true,$3)`,[id(n),'local-'+n,id(1)]);await q(`insert into ${S}.wai_v2_relevo_lineas values($1,$2,true)`,[id(n),id(n+1)]);await q(`insert into ${S}.wai_v2_relevo_equipos values($1,$2,'central',encode(sha256(convert_to($3,'UTF8')),'hex'),true,true)`,[id(n),id(n+2),token]);await q(`select ${S}.wai_v2_comercial_config_local($1,$2,$3,true,clock_timestamp()+interval '1 hour')`,[id(n),id(n+1),num]);const req={sucursal:id(n),linea:id(n+1),equipo:id(n+2),instancia:id(n+3),token,accion:'solicitar',generacion:null};const control=x=>val(`select ${S}.wai_v2_comercial_control_lote($1::jsonb) v`,[JSON.stringify([x])]);const r=await control(req),g=r[id(n)].generacion;await control({...req,accion:'renovar',generacion:g,ping_ok:true,numero:num});scopes[n]=[id(n),id(n+1),id(n+2),id(n+3),g,token]}

 for(const n of [10,20]){await q(`insert into ${S}.wai_atencion_config values($1,true)`,[id(n)]);await q(`insert into ${S}.fixture_carta values($1,'Empanadas',1,1,'Carne',$2,true,null,false,true),($1,'Promos Individuales',2,1,'Combo',$3,true,null,false,true),($1,'Bebidas',3,1,'Agua',400,false,null,false,true),($1,'Oculta',4,1,'Secreto',100,true,null,false,false)`,[id(n),n*100,n*200]);}
 const rec=(n,event,phone,txt)=>val(`select ${S}.wai_v2_business_recibir($1,$2,$3,$4,$5,$6,$7,$8,$9,clock_timestamp()) v`,[...scopes[n],hash(event),phone,txt]);
 const a='12025559010',b='12025559011';
 const get=(n,c)=>val(`select ${S}.wai_v2_menu_responder($1,$2) v`,[id(n),c]);
 assert.equal(await get(10,'inicio'),null);assert.equal((await rec(20,'1',a,'Hola')).tipo,'enlace_web');
 await q(`insert into ${S}.wai_v2_menu_whatsapp_config(sucursal_id,activa) values($1,true),($2,true)`,[id(10),id(20)]);
 assert.equal((await rec(10,'2',a,'Hola')).tipo,'texto');assert.equal((await rec(10,'3',a,'Carta')).tipo,'texto');
 assert.equal((await rec(10,'3',a,'Carta')).estado,'duplicado');
 assert.equal((await rec(10,'4',a,'Empanadas')).tipo,'texto');
 assert.equal((await rec(10,'5',a,'Promos')).tipo,'texto');
 assert.equal((await rec(10,'6',a,'quiero hacer un pedido')).tipo,'pedido');
 const menu=await get(10,'carta');assert(menu.texto.includes('Empanadas'));assert(!menu.texto.includes('Oculta'));assert(!menu.texto.includes('https'));
 const price=await get(10,'categoria empanadas');assert(price.texto.includes('$1000'));assert((await get(20,'categoria empanadas')).texto.includes('$2000'));
 assert((await get(10,'categoria bebidas')).texto.includes('Sin stock'));assert((await get(10,'promos')).texto.includes('Combo'));
 await q(`update ${S}.fixture_carta set precio=1111 where sucursal_id=$1 and nombre='Carne'`,[id(10)]);
 assert((await get(10,'categoria empanadas')).texto.includes('$1000'));await q(`update ${S}.wai_v2_menu_whatsapp_cache set vence_at=clock_timestamp()-interval '1 second' where sucursal_id=$1`,[id(10)]);
 assert((await get(10,'categoria empanadas')).texto.includes('$1111'));assert((await get(20,'categoria empanadas')).texto.includes('$2000'));
 assert.equal((await rec(10,'7',b,'Problema con mi pedido')).estado,'humano');assert.equal((await rec(10,'8',b,'carta')).estado,'humano');
 const results=await q(`select texto,tipo from ${S}.wai_v2_comercial_trabajos where sucursal_id=$1 and tipo='texto'`,[id(10)]);assert.equal(results.length,4);assert(results.every(x=>!x.texto.includes('https')&&!x.texto.includes('Secreto')));
 const claimed=await val(`select ${S}.wai_v2_business_operacion($1,$2,$3,$4,$5,$6,'tomar',$7::jsonb) v`,[...scopes[10],JSON.stringify({peticion:id(85)})]);assert.equal(claimed.estado,'reservado');assert.equal(claimed.tipo,'texto');assert(!claimed.texto.includes('https'));assert.equal(claimed.interaccion,undefined);
 assert.equal(await val(`select public.gestlok_chat_wai_v2_menu_whatsapp_config($1,true) v`,[id(10)]),null);
 await q(`select set_config('test.uid',$1,false)`,[id(18)]);assert.equal(await val(`select public.gestlok_chat_wai_v2_menu_whatsapp_config($1,true) v`,[id(10)]),null);
 await q(`select set_config('test.uid',$1,false)`,[id(19)]);assert.equal(await val(`select public.gestlok_chat_wai_v2_menu_whatsapp_config($1,null) v`,[id(20)]),null);
 assert.deepEqual(await val(`select public.gestlok_chat_wai_v2_menu_whatsapp_config($1,false) v`,[id(10)]),{activa:false});
 assert.equal(await get(10,'carta'),null);assert((await get(20,'carta')).texto.includes('Empanadas'));
 assert.deepEqual(await val(`select public.gestlok_chat_wai_v2_menu_whatsapp_config($1,true) v`,[id(10)]),{activa:true});
 assert.deepEqual(await val(`select public.gestlok_chat_wai_v2_botones_config($1,null) v`,[id(10)]),{activa:false});
 assert.equal(await val(`select public.gestlok_chat_wai_v2_botones_config($1,true) v`,[id(20)]),null);
 assert.deepEqual(await val(`select public.gestlok_chat_wai_v2_botones_config($1,true) v`,[id(10)]),{activa:true});
 assert.equal(await val(`select ${S}.wai_v2_menu_interaccion($1,'inicio') v`,[id(20)]),null);
 assert.equal(await val(`select ${S}.wai_v2_menu_interaccion($1,'pedido') v`,[id(10)]),null);
 const meta=await val(`select ${S}.wai_v2_menu_interaccion($1,'carta') v`,[id(10)]);assert.deepEqual(meta.interaccion.categorias,['Empanadas','Promos Individuales','Bebidas']);const customer='12025559012';assert.equal((await rec(10,'9',customer,'Carta')).tipo,'texto');assert.equal((await rec(10,'a',customer,'Persona')).estado,'humano');
 // A queued automated response must never be sent after human handoff.
 await q(`update ${S}.wai_v2_comercial_trabajos set creado_at=clock_timestamp()-interval '1 minute' where sucursal_id=$1 and evento=$2`,[id(10),hash('9')]);
 const noSend=await val(`select ${S}.wai_v2_business_operacion($1,$2,$3,$4,$5,$6,'tomar',$7::jsonb) v`,[...scopes[10],JSON.stringify({peticion:id(86)})]);
 assert.equal(noSend.estado,'sin_trabajo');assert.equal(await val(`select estado v from ${S}.wai_v2_comercial_trabajos where sucursal_id=$1 and evento=$2`,[id(10),hash('9')]),'cancelado');
 const nativeClaim=await val(`select ${S}.wai_v2_business_operacion($1,$2,$3,$4,$5,$6,'tomar',$7::jsonb) v`,[...scopes[10],JSON.stringify({peticion:id(87)})]);assert.equal(nativeClaim.estado,'reservado');assert.equal(nativeClaim.interaccion.consulta,'carta');
 const manualMenu=(n,k,confirm)=>val(`select public.gestlok_chat_wai_v2_enviar_menu($1,$2,$3,$4) v`,[id(n),k,hash('b'),confirm]);
 assert.equal(await manualMenu(20,customer,true),null);assert.equal(await manualMenu(10,customer,false),null);
 assert.deepEqual(await manualMenu(10,customer,true),{ok:true,duplicado:false});assert.deepEqual(await manualMenu(10,customer,true),{ok:true,duplicado:true});
 assert.equal((await rec(10,'c',customer,'Empanadas')).tipo,'texto');
 assert.equal(await val(`select count(*)::int v from ${S}.wai_v2_comercial_trabajos where sucursal_id=$1 and evento=$2 and menu_consulta='inicio'`,[id(10),hash('b')]),1);
 await q(`insert into ${S}.fixture_carta select $1,'Grande',1,g,repeat('x',90)||g,100,true,null,false,true from generate_series(1,190) g`,[id(10)]);
 await q(`delete from ${S}.wai_v2_menu_whatsapp_cache where sucursal_id=$1`,[id(10)]);
 assert((await get(10,'categoria grande')).texto.length<=2048);
 await q(`insert into ${S}.fixture_carta select $1,'Grande',1,g,'Extra '||g,100,true,null,false,true from generate_series(1,20) g`,[id(10)]);
 await q(`delete from ${S}.wai_v2_menu_whatsapp_cache where sucursal_id=$1`,[id(10)]);assert.equal(await get(10,'carta'),null);
 // New messages from the same customer always receive the greeting menu, even after an earlier reply.
 const greet='12025559013';
 for(const [event,message] of [['d','Hola'],['e','Hola, ¿cómo estás?'],['f','Holaaaa'],['0','¿Cómo estás?']]){
  assert.deepEqual(await rec(10,event,greet,message),{estado:'admitido',tipo:'texto'});
  assert.equal((await rec(10,event,greet,message)).estado,'duplicado');
 }
 assert.equal(await val(`select count(*)::int v from ${S}.wai_v2_comercial_trabajos where sucursal_id=$1 and destino=$2 and menu_consulta='inicio'`,[id(10),greet]),4);
 for(const t of ['Hola buenas noches','Buenos días','¿Qué tal?','Hola cómo va','Hola todo bien','Holiii','Hola, buenas tardes']){
  const actual=await val(`select ${S}.wai_v2_business_intent($1) v`,[t]);
  assert.equal(actual,'enlace_web',t);
 }
 for(const t of ['Hola, quiero hacer un pedido','Hola, 6 empanadas'])assert.equal(await val(`select ${S}.wai_v2_business_intent($1) v`,[t]),'pedido');
 for(const t of ['Hola, necesito ayuda','Hola, mi pedido'])assert.equal(await val(`select ${S}.wai_v2_business_intent($1) v`,[t]),'humano');
 await q(`select ${S}.wai_v2_comercial_config_global(false,null)`);assert.equal(await get(10,'carta'),null);
 }finally{await db.close()}});
