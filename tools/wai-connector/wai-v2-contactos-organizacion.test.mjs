import test from 'node:test';import assert from 'node:assert/strict';import{readFile}from'node:fs/promises';import{PGlite}from'@electric-sql/pglite';
const S='gestlok_chat_private',id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0'),token='a'.repeat(64),hash=c=>c.repeat(64),file=n=>readFile(new URL(n,import.meta.url),'utf8');
test('organizar v2: roles, AR/E164, archivo, nueva entrada, paginación y sin motor',async()=>{const db=new PGlite();try{
 await db.exec(`create schema ${S};create schema auth;create role anon;create role authenticated;create table ${S}.sucursales(id uuid primary key,slug text,activa boolean,tenant_id uuid);create table ${S}.whatsapp_excluidos(tenant_id uuid,sucursal_id uuid,clave text);create function ${S}.wai_publicidad_imagen_valida(uuid,text) returns boolean language sql stable as $$select false$$;create table ${S}.wai_publicidad_config(sucursal_id uuid primary key,version uuid,texto text,modo text,imagen_url text);create function ${S}.whatsapp_exclusion_key(text) returns text language sql immutable as $$select case when $1 ~ '^[+]54(?:9)?[0-9]{10}$' then 'AR:'||right($1,10) when $1 ~ '^[+][1-9][0-9]{7,14}$' then $1 end$$;create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.uid',true),'')::uuid$$;create function ${S}.wai_portal_nivel(uuid) returns text language sql stable as $$select case when $1='${id(10)}' and auth.uid()='${id(19)}' then 'gestionar' when $1='${id(20)}' and auth.uid()='${id(29)}' then 'configurar' when $1='${id(30)}' and auth.uid()='${id(39)}' then 'gestionar' when $1='${id(10)}' and auth.uid()='${id(49)}' then 'ver' end$$;create function ${S}.wai_v2_config_real(uuid,text) returns jsonb language sql stable as $$select jsonb_build_object('texto','Mensaje local '||slug||' '||$2) from ${S}.sucursales where id=$1 and activa$$;`);
 for(const t of ['wai_piloto_entorno','wai_piloto_consumo','wai_respaldo_control'])await db.exec(`create table ${S}.${t}(id boolean primary key,habilitado boolean);insert into ${S}.${t} values(true,false);`);
 await db.exec(`create table ${S}.wai_piloto_ambito_v2(id boolean primary key,hasta timestamptz);insert into ${S}.wai_piloto_ambito_v2 values(true,null);`);
 for(const f of ['wai-v2-relevo-contract.sql','wai-v2-comercial-contract.sql','wai-v2-business-contract.sql','wai-v2-panel-readonly.sql','wai-v2-contactos-organizacion.sql'])await db.exec(await file('./'+f));
 const q=async(s,p=[]) =>(await db.query(s,p)).rows,val=async(s,p=[]) => (await q(s,p))[0].v;
 await q(`select ${S}.wai_v2_comercial_config_global(true,clock_timestamp()+interval '1 hour')`);
 const scopes={};for(const n of [10,20,30]){const num='12025550'+String(n).padStart(3,'0');await q(`insert into ${S}.sucursales values($1,$2,true,$3)`,[id(n),'local-'+n,id(1)]);await q(`insert into ${S}.wai_v2_relevo_lineas values($1,$2,true)`,[id(n),id(n+1)]);await q(`insert into ${S}.wai_v2_relevo_equipos values($1,$2,'central',encode(sha256(convert_to($3,'UTF8')),'hex'),true,true)`,[id(n),id(n+2),token]);await q(`select ${S}.wai_v2_comercial_config_local($1,$2,$3,true,clock_timestamp()+interval '1 hour')`,[id(n),id(n+1),num]);const req={sucursal:id(n),linea:id(n+1),equipo:id(n+2),instancia:id(n+3),token,accion:'solicitar',generacion:null};const control=x=>val(`select ${S}.wai_v2_comercial_control_lote($1::jsonb) v`,[JSON.stringify([x])]);const r=await control(req),g=r[id(n)].generacion;await control({...req,accion:'renovar',generacion:g,ping_ok:true,numero:num});scopes[n]=[id(n),id(n+1),id(n+2),id(n+3),g,token]}
 const rec=(n,event,phone,txt)=>val(`select ${S}.wai_v2_business_recibir($1,$2,$3,$4,$5,$6,$7,$8,$9,clock_timestamp()) v`,[...scopes[n],hash(event),phone,txt]);
 const a='5491100000001',same='541100000001',e164='12025550199',ak='AR:1100000001',ek='+'+e164;
 const uid=n=>q("select set_config('test.uid',$1,false)",[id(n)]);
 const act=(n,k,action,alias=null)=>val('select public.gestlok_chat_wai_v2_contacto_organizar($1,$2,$3,$4) v',[id(n),k,action,alias]);
 const thread=(n,k,before=null,cursor=null)=>val('select public.gestlok_chat_wai_v2_hilo_organizado($1,$2,$3,$4) v',[id(n),k,before,cursor]);
 const list=(n,archive=false,after=null,key=null,marker=null)=>val('select public.gestlok_chat_wai_v2_bandeja_organizada($1,$2,$3,$4,$5) v',[id(n),after,key,marker,archive]);
 const snapshot=(n,k)=>q(`select alias,manual,pendiente,ultimo_contacto_at,actualizado_at,archivado_at,leido_at,publicidad_consentimiento_at from ${S}.wai_v2_contactos where sucursal_id=$1 and clave=$2`,[id(n),k]).then(r=>r[0]);
 await rec(10,'1',a,'Necesito ayuda');await rec(10,'2',e164,'Hola');await rec(20,'1',same,'Hola');await rec(30,'1',a,'Hola');
 assert.equal(await act(10,ak,'alias','No autenticado'),null);assert.equal(await list(10),null);
 assert.equal((await val("select has_function_privilege('anon','public.gestlok_chat_wai_v2_contacto_organizar(uuid,text,text,text)','EXECUTE') v")),false);
 await uid(49);assert.equal((await list(10)).chats.length,2);assert.equal(await act(10,ak,'alias','Lector'),null);assert.equal(await list(20),null);const vthread=await thread(10,ak);assert.equal(vthread.mensajes.length,1);assert.equal(vthread.manual,true);assert.equal(await thread(20,ak),null);
 await uid(19);await db.exec('set role authenticated');try{assert.equal((await list(10)).chats.length,2);assert.equal(await list(20),null);assert.equal((await act(10,ak,'leer')).ok,true);}finally{await db.exec('reset role');}
 await rec(10,'4',a,'Necesito ayuda');const before=await snapshot(10,ak),other=await snapshot(20,ak),jobs=await val(`select count(*) v from ${S}.wai_v2_comercial_trabajos`);
 assert.equal(before.manual,true);assert.equal(before.pendiente,true);assert.equal(await act(20,ak,'alias','Intruso'),null);assert.equal(await act(10,'+'+a,'alias','No canónico'),null);
 assert.equal(await act(10,ak,'alias','X'.repeat(81)),null);assert.equal(await act(10,ak,'alias','Hola\nMundo'),null);
 const edited=await act(10,ak,'alias','Cliente prueba');assert.equal(edited.alias,'Cliente prueba');assert.equal(edited.no_leido,true);
 assert.equal((await act(10,ak,'leer')).no_leido,false);
 const attended=await act(10,ak,'atender');assert.equal(attended.manual,true);assert.equal(attended.pendiente,false);
 assert.deepEqual((await snapshot(10,ak)).actualizado_at,before.actualizado_at);
 assert.equal((await snapshot(10,ak)).publicidad_consentimiento_at,before.publicidad_consentimiento_at);
 assert.equal((await act(10,ak,'archivar')).archivado,true);const archived=await snapshot(10,ak);
 await act(10,ak,'archivar');assert.deepEqual(await snapshot(10,ak),archived);
 assert.equal((await list(10)).chats.some(x=>x.clave===ak),false);
 assert.deepEqual((await list(10,true)).chats.map(x=>x.clave),[ak]);
 assert.equal((await act(10,ak,'restaurar')).archivado,false);assert.equal((await list(10,true)).chats.length,0);
 assert.equal(await val(`select count(*) v from ${S}.wai_v2_comercial_trabajos`),jobs);
 await act(10,ak,'archivar');assert.equal((await rec(10,'4',a,'Necesito ayuda')).estado,'duplicado');assert.notEqual((await snapshot(10,ak)).archivado_at,null);await rec(10,'3',same,'Gracias');
 const reopened=await snapshot(10,ak);assert.equal(reopened.archivado_at,null);assert.equal(reopened.alias,'Cliente prueba');assert.equal(reopened.manual,true);
 const read=(await list(10)).chats.find(x=>x.clave===ak);assert.equal(read.no_leido,true);
 assert.equal(await act(10,ak,'alias',null).then(v=>v.alias),null);
 assert.deepEqual(await snapshot(20,ak),other);
 await uid(29);assert.equal((await act(20,ak,'alias','Torcuato ficticio')).alias,'Torcuato ficticio');assert.equal(await list(10),null);
 await uid(39);assert.equal((await act(30,ak,'alias','Futura prueba')).alias,'Futura prueba');
 await uid(19);assert.equal((await act(10,ek,'alias','Internacional')).alias,'Internacional');
 await q(`insert into ${S}.wai_v2_contactos(sucursal_id,clave,telefono) select $1,'+1202555'||lpad(g::text,4,'0'),'1202555'||lpad(g::text,4,'0') from generate_series(200,228) g`,[id(10)]);
 const ar2='AR:1100000002';await rec(10,'5','5491100000002','Hola');await rec(10,'6','541100000002','pedido');
 const outgoing=await thread(10,ar2);assert.equal(outgoing.mensajes.filter(x=>x.direccion==='salida').length,2);
 assert.equal(outgoing.mensajes.filter(x=>x.direccion==='entrada').length,2);assert.equal(outgoing.pausado,false);
 assert.equal(await thread(10,'+5491100000002'),null);assert.equal(await thread(20,ar2),null);
 await q(`insert into ${S}.wai_v2_entradas(sucursal_id,clave,evento,texto,creado_at) select $1,$2,lpad(to_hex(g),64,'0'),'Ficticio '||g,now()-interval '2 hours' from generate_series(1,54)g`,[id(10),ar2]);
 const beforeOffJobs=await val(`select count(*) v from ${S}.wai_v2_comercial_trabajos`);
 await q(`select ${S}.wai_v2_comercial_config_global(false,null)`);

 await db.exec('begin read only');let p1,p2;try{
  p1=await list(10);assert.equal(p1.pausado,true);assert.equal(p1.senal,false);assert.equal(p1.chats.length,25);
  const last=p1.chats.at(-1);p2=await list(10,false,last.actualizado_at,last.clave);assert.equal(p2.chats.length,7);assert.equal(new Set([...p1.chats,...p2.chats].map(x=>x.clave)).size,32);
  assert.equal((await list(10,false,null,null,p1.marca)).sin_cambios,true);
  assert.equal(await list(20),null);
  const h1=await thread(10,ar2);assert.equal(h1.pausado,true);assert.equal(h1.senal,false);assert.equal(h1.mensajes.length,50);
  assert.equal(h1.mensajes.filter(x=>x.direccion==='salida').length,2);
  const h2=await thread(10,ar2,h1.mensajes[0].creado_at,h1.mensajes[0].id);assert.equal(h2.mensajes.length,8);
  assert.equal(new Set([...h1.mensajes,...h2.mensajes].map(x=>x.id)).size,58);
  assert.deepEqual(h1.mensajes.map(x=>x.creado_at),h1.mensajes.map(x=>x.creado_at).sort());
  assert.equal(await thread(20,ak),null);assert.equal(await thread(10,ak,null,h1.mensajes[0].id),null);
 }finally{await db.exec('rollback');}
 assert.equal(await val(`select count(*) v from ${S}.wai_v2_comercial_trabajos`),beforeOffJobs);

 assert.equal((await act(10,ak,'archivar')).archivado,true);assert.equal((await list(10,true)).chats[0].clave,ak);assert.equal((await thread(10,ak)).archivado,true);await uid(49);assert.equal((await thread(10,ak)).archivado,true);assert.equal(await thread(20,ak),null);await uid(19);
 assert.equal(await act(10,ak,'leer','no válido'),null);assert.equal(await act(10,ak,null),null);
 assert.equal((await q(`select count(*)::int n from ${S}.wai_v2_entradas where sucursal_id=$1 and clave=$2`,[id(10),ak]))[0].n,3);
 }finally{await db.close()}});
