import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
import {pgcrypto} from '@electric-sql/pglite/contrib/pgcrypto';
const read=p=>readFileSync(p,'utf8');
const sql=read('entornos/sql/wai-respaldo-local.sql');
const windows=read('entornos/sql/wai-windows-principal.sql');
const auto=read('entornos/sql/wai-respaldo-autoaprobacion.sql');
const id=n=>'10000000-0000-4000-8000-'+String(n).padStart(12,'0');
const [A,B,S,T,H,I,U,C,L,R]=Array.from({length:10},(_,i)=>id(i+1));
const token='c'.repeat(64),other='d'.repeat(64),mobile='e'.repeat(64),mobileB='f'.repeat(64),secondPc='a'.repeat(64),pem='-----BEGIN PUBLIC KEY-----'+'A'.repeat(300),envelope='A'.repeat(344);
async function preparar(){
 const db=new PGlite({extensions:{pgcrypto}});
 await db.exec(`create role anon;create role authenticated;create schema auth;create schema extensions;create extension pgcrypto with schema extensions;
 create schema gestlok_chat_private;create schema gestlok_platform;
 create table public.docs(tenant_id uuid,col text,id text,data jsonb,primary key(tenant_id,col,id));
 create table gestlok_chat_private.empresas(tenant_id uuid primary key,nombre_publico text,habilitada boolean);
 create table gestlok_chat_private.sucursales(id uuid primary key,tenant_id uuid,local_id text,nombre text);
 create table gestlok_chat_private.whatsapp_premium_habilitaciones(id uuid primary key,tenant_id uuid,local_id text,numero text,numero_clave text,habilitada boolean,actualizada_at timestamptz default now());
 create table gestlok_chat_private.wai_sesiones(habilitacion_id uuid primary key,clave_hash text,revision uuid default gen_random_uuid(),orden text default 'reconectar',solicitada_at timestamptz default now(),estado text default 'sin_senal',senal_at timestamptz,wa_verificada_at timestamptz,qr text,qr_vence timestamptz,opciones_at timestamptz,imagenes_at timestamptz,salsas_at timestamptz,multi_at timestamptz,multi_revision uuid);
 create table gestlok_chat_private.wai_piloto_entorno(id boolean primary key,habilitado boolean);insert into gestlok_chat_private.wai_piloto_entorno values(true,true);
 create table gestlok_chat_private.wai_pilotos(id uuid primary key,habilitacion_id uuid,cancelado boolean,vence_at timestamptz);
 create table gestlok_chat_private.test_local(id uuid primary key,activo boolean);
 create function auth.uid() returns uuid language sql stable as $$select '${U}'::uuid$$;
 create function gestlok_chat_private.es_creadora_chat() returns boolean language sql as $$select current_setting('test.role',true)='admin'$$;
 create function gestlok_platform.require_admin() returns uuid language plpgsql as $$begin if current_setting('test.role',true) is distinct from 'admin' then raise exception 'Sin permiso' using errcode='42501';end if;return '${U}';end$$;
 create function gestlok_chat_private.wai_portal_nivel(s uuid) returns text language sql as $$ select case when current_setting('test.local',true)=s::text then case current_setting('test.role',true) when 'owner' then 'configurar' when 'manager' then 'gestionar' end end $$;
 create function gestlok_chat_private.wai_rubro_activo(s uuid) returns boolean language sql as $$select activo from gestlok_chat_private.test_local where id=s$$;
 create function gestlok_chat_private.exigir(s uuid,p text) returns text language sql as $$select 'gestionar'$$;
 insert into gestlok_chat_private.empresas values ('${A}','Empresa A (prueba)',true),('${B}','Empresa B (prueba)',true);
 insert into gestlok_chat_private.sucursales values ('${S}','${A}','uno','Munro'),('${T}','${B}','dos','Torcuato');
 insert into gestlok_chat_private.test_local values ('${S}',true),('${T}',true);
 insert into public.docs values ('${A}','locales','uno','{"nombre":"Munro"}'),('${B}','locales','dos','{"nombre":"Torcuato"}');
 insert into gestlok_chat_private.whatsapp_premium_habilitaciones(id,tenant_id,local_id,numero,numero_clave,habilitada) values ('${H}','${A}','uno','+5491100000001','+541100000001',true),('${I}','${B}','dos','+5491100000002','+541100000002',true);`);
 await db.exec(read('entornos/sql/wai-servidor-central.sql'));
 await db.exec(read('entornos/sql/wai-respaldo-sesion.sql'));
 await db.exec(`create function gestlok_chat_private.wai_piloto_vigente(p gestlok_chat_private.wai_pilotos) returns boolean language sql as $$select true$$;
 create function public.gestlok_chat_wai_ensayos_autorizados(p_id uuid,p_clave text,p_revision uuid,p_activo boolean default false) returns jsonb language plpgsql as $$declare w gestlok_chat_private.wai_sesiones;begin select * into w from gestlok_chat_private.wai_sesiones where habilitacion_id=p_id;
 if w.central_instancia is not null and not exists(select 1 from gestlok_chat_private.wai_servidor_central c where c.id and c.instancia=w.central_instancia and c.vence_at>now() and exists(select 1 from gestlok_chat_private.wai_central_lineas() a where a.id=p_id)) then return null;end if;
 return '{"ok":true}';end$$;`);
 const reception=read('entornos/sql/wai-recepcion-entrante.sql');
 await db.exec(reception.slice(0,reception.indexOf('create or replace function public.gestlok_chat_wai_admitir_entrada')));
 await db.exec(sql);await db.exec(windows);await db.exec(windows);await db.exec(auto);await db.exec(auto);
 const call=async(n,...args)=>(await db.query('select public.gestlok_chat_'+n+'('+args.map((_,i)=>'$'+(i+1)).join(',')+') as r',args)).rows[0].r;
 const admin=()=>db.exec("reset role;set role authenticated;set test.role='admin'");
 const owner=()=>db.exec("reset role;set role authenticated;set test.role='owner';set test.local='"+S+"'");
 const anon=()=>db.exec('reset role;set role anon');
 const raw=()=>db.exec('reset role');
 const panel=(s=null,a='listar',i=null)=>call('wai_respaldo_panel',s,a,i);
 const sync=(t,inst,a='sincronizar_v2')=>call('wai_respaldo_sync',t,inst,a);
 const auth=(k,inst,i,action,tipo=null,keys=null,changes=null)=>call('wai_auth',k,inst,i,action,tipo,keys,changes);
 const ownerOf=l=>db.exec("reset role;set role authenticated;set test.role='owner';set test.local='"+l+"'");
 return {db,call,admin,owner,ownerOf,anon,raw,panel,sync,auth};
}
test('respaldo SQL: autorización, uso único, transferencia exclusiva, revocación y aislamiento',async()=>{
 const {db,call,admin,owner,anon,raw,panel,sync,auth}=await preparar();
 try{
 await admin();assert.equal((await panel()).habilitado,false);await panel(null,'habilitar');assert.equal((await panel()).android_habilitado,false);await assert.rejects(panel(S,'codigo_android'),/Android no habilitado/);await panel(null,'habilitar_android');const central=(await call('wai_central_admin','preparar')).clave;
 await owner();await assert.rejects(panel(T,'codigo'),/Solo dueño/);await assert.rejects(panel(S,'habilitar'),/Solo administración/);
 const code=(await panel(S,'codigo')).codigo;
 await assert.rejects(panel(T,'codigo_android'),/Solo dueño/);
 const androidCode=(await panel(S,'codigo_android')).codigo;
 const additionalPcCode=(await panel(S,'codigo')).codigo;
 // Windows and Android pairing codes are independent; refreshing PC does not invalidate Android.
 await anon();assert.equal(await call('wai_respaldo_vincular',code,other,pem,'Código PC sustituido'),null);
 await owner();
 await anon();await assert.rejects(panel(S),/permission denied/);await assert.rejects(db.query('select * from gestlok_chat_private.wai_respaldo_dispositivos'),/permission denied/);
 const w=(await call('wai_respaldo_vincular',additionalPcCode,token,pem,'PC Munro'));const d=w.id;assert.equal(w.tipo,'windows');assert.equal(w.aprobado,true);
 const phone=(await call('wai_respaldo_vincular',androidCode,mobile,pem,'Android Munro'));assert.equal(phone.tipo,'android');assert.equal(phone.aprobado,true);
 await owner();await assert.rejects(panel(S,'codigo'),/Ya existe un equipo autorizado/);await anon();
 assert.equal(await call('wai_respaldo_vincular',additionalPcCode,other,pem,'Código consumido'),null);
 assert.equal(await call('wai_respaldo_vincular',code,other,pem,'otro'),null);
 assert.equal(await call('wai_central_sync',token,L,'sincronizar'),null);
 await owner();await assert.rejects(panel(S,'aprobar',d),/Solo administración/);
 assert.equal((await panel(S)).equipos.length,2);assert.ok((await panel(S)).equipos.every(x=>x.aprobado));
 // Simulate a second valid code issued before a legacy admin approval: never replace the active PC.
 await raw();const stale='8'.repeat(64);
 await db.query("insert into gestlok_chat_private.wai_respaldo_codigos(codigo_hash,sucursal_id,creado_por,vence_at,tipo) values(gestlok_chat_private.wai_respaldo_hash($1),$2,$3,clock_timestamp()+interval '1 minute','windows')",[stale,S,U]);
 await anon();assert.deepEqual(await call('wai_respaldo_vincular',stale,secondPc,pem,'PC extra'),{error:'equipo_existente'});
 await admin();const bCode=(await panel(T,'codigo_android')).codigo;await anon();const phoneB=await call('wai_respaldo_vincular',bCode,mobileB,pem,'Android Torcuato');assert.equal(phoneB.aprobado,true);
 await anon();const c=await call('wai_central_sync',central,C,'sincronizar');assert.equal(c.sessions.length,2);
 const requests=await call('wai_respaldo_provisionar',central,C,null,null,null);assert.deepEqual(requests.map(x=>x.id).sort(),[H,H,I].sort());
 assert.equal(await call('wai_respaldo_provisionar',token,L,d,I,envelope),null);
 assert.equal(await call('wai_respaldo_provisionar',central,C,d,I,envelope),null);
 assert.equal((await call('wai_respaldo_provisionar',central,C,d,H,envelope)).ok,true);
 assert.equal((await call('wai_respaldo_provisionar',central,C,phone.id,H,envelope)).ok,true);
 assert.equal((await call('wai_respaldo_provisionar',central,C,phoneB.id,I,envelope)).ok,true);
 assert.equal(await call('wai_respaldo_provisionar',central,C,phoneB.id,H,envelope),null);
 assert.equal((await sync(token,L)).sessions.length,0);
 assert.equal((await sync(mobile,id(20))).sessions.length,0);
 assert.equal((await sync(mobileB,id(21))).sessions.length,0);
 assert.equal((await auth(central,C,H,'guardar',null,null,JSON.stringify([{t:'creds',k:'qa',v:'YQ=='}]))).ok,true);
 await raw();await db.exec("update gestlok_chat_private.wai_servidor_central set vence_at=clock_timestamp()-interval '1 second' where id");
 await anon();const local=await sync(token,L);assert.deepEqual(local.sessions.map(x=>x.id),[H]);assert.equal(local.sessions[0].envelope,envelope);
 assert.equal((await auth(token,L,H,'leer','creds',['qa'])).valores.qa,'YQ==');
 assert.equal(await auth(token,L,I,'leer','creds',['qa']),null);
 assert.equal(await auth(token,R,H,'leer','creds',['qa']),null);
 assert.equal(await call('wai_senal_v2',I,local.sessions[0].key,null,null,null,null),null);
 assert.equal((await call('wai_senal_v2',H,local.sessions[0].key,null,null,null,null)).habilitada,true);
 // While the designated PC is alive, its Android cannot take its line. The
 // second store's Android is independent and does not see Munro.
 assert.equal((await sync(mobile,id(20))).espera_pc,true);
 const b=await sync(mobileB,id(21));assert.deepEqual(b.sessions.map(x=>x.id),[I]);
 assert.equal(await auth(mobileB,id(21),H,'leer','creds',['qa']),null);
 // Simulate sudden loss of power: no graceful release, both heartbeats expire.
 await raw();await db.exec("update gestlok_chat_private.wai_respaldo_dispositivos set senal_at=clock_timestamp()-interval '50 seconds' where id='"+d+"';update gestlok_chat_private.wai_respaldo_turnos set vence_at=clock_timestamp()-interval '1 second' where dispositivo_id='"+d+"'");
 await anon();const mobileLease=await sync(mobile,id(20));assert.deepEqual(mobileLease.sessions.map(x=>x.id),[H]);assert.equal((await auth(mobile,id(20),H,'leer','creds',['qa'])).valores.qa,'YQ==');
 assert.equal(await auth(mobile,id(20),I,'leer','creds',['qa']),null);assert.equal(await auth(token,L,H,'leer','creds',['qa']),null);
 // The restored PC does not steal the still-live Android sockets.
 assert.equal((await sync(token,L)).sessions.length,0);const cede=await sync(mobile,id(20));assert.equal(cede.cede_central,true);assert.equal(cede.espera_pc,true);
 assert.equal((await sync(token,L)).sessions.length,0);await sync(mobile,id(20),'liberar');
 assert.equal((await sync(token,L)).sessions[0].id,H);
 // Return Torcuato to standby before the existing central handoff test.
 await sync(mobileB,id(21),'liberar');
 const recovered=await call('wai_central_sync',central,R,'sincronizar');assert.deepEqual(recovered.sessions.map(x=>x.id),[I]);
 assert.equal(await auth(central,R,H,'leer','creds',['qa']),null);
 assert.equal((await sync(token,L)).sessions[0].id,H);
 assert.deepEqual((await call('wai_central_sync',central,R,'sincronizar')).sessions.map(x=>x.id),[I]);
 await admin();await panel(null,'revocar',d);
 await anon();assert.equal(await auth(token,L,H,'leer','creds',['qa']),null);assert.equal(await sync(token,L),null);
 assert.deepEqual((await call('wai_central_sync',central,R,'sincronizar')).sessions.map(x=>x.id),[I]);
 await raw();await db.exec("update gestlok_chat_private.wai_respaldo_turnos set vence_at=clock_timestamp()-interval '1 second'");
 await anon();assert.equal((await call('wai_central_sync',central,R,'sincronizar')).sessions.length,2);
 await admin();assert.equal((await panel()).equipos.find(x=>x.id===d).revocado,true);
 }finally{await db.close();}
});

test('respaldo SQL: cada local, también uno nuevo, ve su descarga y su código; sin equipo local la línea sigue en el servidor central',async()=>{
 const {db,call,admin,ownerOf,anon,raw,panel,sync,auth}=await preparar();
 try{
  const [N,K,J]=[id(31),id(32),id(33)],pcN='9'.repeat(64);
  await admin();await panel(null,'habilitar');const central=(await call('wai_central_admin','preparar')).clave;
  // Local creado DESPUÉS de habilitar el respaldo: no hay ninguna configuración por local.
  await raw();await db.exec(`insert into gestlok_chat_private.empresas values ('${K}','Empresa nueva (prueba)',true);
   insert into gestlok_chat_private.sucursales values ('${N}','${K}','tres','Local nuevo');
   insert into gestlok_chat_private.test_local values ('${N}',true);
   insert into public.docs values ('${K}','locales','tres','{"nombre":"Local nuevo"}');
   insert into gestlok_chat_private.whatsapp_premium_habilitaciones(id,tenant_id,local_id,numero,numero_clave,habilitada) values ('${J}','${K}','tres','+5491100000003','+541100000003',true);`);
  // Ningún local instaló nada: el servidor central (PC/teléfono de la administradora) atiende las tres líneas.
  await anon();assert.deepEqual((await call('wai_central_sync',central,C,'sincronizar')).sessions.map(x=>x.id).sort(),[H,I,J].sort());
  for(const local of [S,T,N]){
   await ownerOf(local);
   const p=await panel(local);assert.equal(p.habilitado,true);assert.deepEqual(p.equipos,[]);
   assert.match((await panel(local,'codigo')).codigo,/^[a-f0-9]{64}$/);
  }
  // Cada dueño solo genera códigos de su propio local.
  await ownerOf(N);await assert.rejects(panel(S,'codigo'),/Solo dueño/);
  // El local nuevo vincula su PC: queda autorizada y el central conserva la línea hasta transferirla.
  const code=(await panel(N,'codigo')).codigo;await anon();
  const pc=await call('wai_respaldo_vincular',code,pcN,pem,'PC local nuevo');assert.equal(pc.sucursal,N);assert.equal(pc.aprobado,true);
  assert.equal((await sync(pcN,id(34))).ok,true);
  assert.deepEqual((await call('wai_central_sync',central,C,'sincronizar')).sessions.map(x=>x.id).sort(),[H,I,J].sort());
  // Windows reserva la línea; el central conserva la sesión hasta confirmar el cierre.
  await anon();assert.equal((await call('wai_respaldo_provisionar',central,C,pc.id,J,envelope)).ok,true);
  assert.equal((await sync(pcN,id(34))).sessions.length,0);
  const yielding=await call('wai_central_sync',central,C,'sincronizar_v2');
  assert.deepEqual(yielding.sessions.map(x=>x.id).sort(),[H,I].sort());
  assert.deepEqual(yielding.ceder,[J]);
  assert.equal((await auth(central,C,J,'leer','creds',['creds'])).ok,true);
  assert.equal(await auth(pcN,id(34),J,'leer','creds',['creds']),null);
  assert.equal(await call('wai_central_sync',pcN,C,'ceder:'+J),null);
  assert.equal((await sync(pcN,id(34))).sessions.length,0);
  assert.equal((await call('wai_central_sync',central,C,'ceder:'+J)).ok,true);
  assert.deepEqual((await sync(pcN,id(34))).sessions.map(x=>x.id),[J]);
  assert.equal(await auth(central,C,J,'leer','creds',['creds']),null);
 }finally{await db.close();}
});

test('Windows nuevo arranca sin central, conserva la clave de sesión en la caída y recupera su turno',async()=>{
 const {db,call,admin,ownerOf,anon,raw,panel,sync,auth}=await preparar();
 try{
  await admin();await panel(null,'habilitar');
  await ownerOf(S);const code=(await panel(S,'codigo')).codigo;
  await anon();const pc=await call('wai_respaldo_vincular',code,token,pem,'PC autónoma');
  assert.equal(pc.aprobado,true);
  assert.equal((await sync(token,L,'sincronizar')).sessions.length,0);
  const fresh=(await sync(token,L)).sessions;
  assert.deepEqual(fresh.map(x=>x.id),[H]);assert.match(fresh[0].encryption_key,/^[a-f0-9]{64}$/);
  assert.equal((await sync(token,R)).sessions.length,0);
  assert.equal(await auth(token,L,I,'leer','creds',['creds']),null);
  await assert.rejects(db.query('select clave from gestlok_chat_private.wai_windows_llaves'),/permission denied/);
  assert.equal((await auth(token,L,H,'guardar',null,null,JSON.stringify([{t:'creds',k:'session',v:'YQ=='}]))).ok,true);
  await admin();const central=(await call('wai_central_admin','preparar')).clave;
  await anon();assert.deepEqual((await call('wai_central_sync',central,C,'sincronizar_v2')).sessions.map(x=>x.id),[I]);
  await raw();await db.exec("update gestlok_chat_private.wai_respaldo_turnos set vence_at=clock_timestamp()-interval '1 second'");
  await anon();assert.deepEqual((await call('wai_central_sync',central,C,'sincronizar')).sessions.map(x=>x.id),[I]);
  const backup=(await call('wai_central_sync',central,C,'sincronizar_v2')).sessions.find(s=>s.id===H);
  assert.equal(backup.encryption_key,fresh[0].encryption_key);
  assert.equal((await auth(central,C,H,'leer','creds',['session'])).valores.session,'YQ==');
  assert.equal(await auth(token,L,H,'leer','creds',['session']),null);
  assert.equal((await sync(token,R)).sessions.length,0);
  assert.deepEqual((await call('wai_central_sync',central,C,'sincronizar_v2')).ceder,[H]);
  await call('wai_central_sync',central,C,'ceder:'+H);
  assert.equal((await sync(token,R)).sessions[0].encryption_key,fresh[0].encryption_key);
  assert.equal((await auth(token,R,H,'leer','creds',['session'])).valores.session,'YQ==');
  assert.equal(await auth(central,C,H,'leer','creds',['session']),null);
 }finally{await db.close();}
});


test('código automático: caducidad, revocación, local pausado y reemplazo autorizado',async()=>{
 const {db,call,admin,ownerOf,anon,raw,panel,sync}=await preparar();
 try{
  await admin();await panel(null,'habilitar');
  await ownerOf(S);const expired=(await panel(S,'codigo')).codigo;
  await raw();await db.exec("update gestlok_chat_private.wai_respaldo_codigos set vence_at=clock_timestamp()-interval '1 second'");
  await anon();assert.equal(await call('wai_respaldo_vincular',expired,token,pem,'Expirado'),null);
  await ownerOf(S);const valid=(await panel(S,'codigo')).codigo;
  await raw();await db.query('update gestlok_chat_private.test_local set activo=false where id=$1',[S]);
  await anon();assert.equal(await call('wai_respaldo_vincular',valid,token,pem,'Pausado'),null);
  await raw();await db.query('update gestlok_chat_private.test_local set activo=true where id=$1',[S]);
  await ownerOf(S);const next=(await panel(S,'codigo')).codigo;
  await anon();const pc=await call('wai_respaldo_vincular',next,token,pem,'PC autorizada');assert.equal(pc.aprobado,true);
  await ownerOf(T);assert.deepEqual((await panel(T)).equipos,[]);await assert.rejects(panel(T,'revocar',pc.id),/Dispositivo no autorizado/);
  await ownerOf(S);await panel(S,'revocar',pc.id);const replacement=(await panel(S,'codigo')).codigo;
  await anon();assert.equal(await sync(token,L),null);assert.equal(await call('wai_respaldo_vincular',replacement,other,pem,'PC reemplazo').then(x=>x.aprobado),true);
  await ownerOf(S);assert.equal((await panel(S)).equipos.filter(x=>x.aprobado&&!x.revocado).length,1);
 }finally{await db.close();}
});

async function exclusive(db){
 for(let i=0;i<2;i++){
  await db.exec(read('entornos/sql/wai-local-exclusivo.sql'));
  await db.exec(read('entornos/sql/wai-local-recepcion.sql'));
 }
}
test('local exclusivo: alta sin central, caída sin toma central y recuperación sin perder sesión',async()=>{
 const {db,call,admin,ownerOf,anon,raw,panel,sync,auth}=await preparar();
 try{
  await exclusive(db);await admin();await panel(null,'habilitar');
  await ownerOf(S);const code=(await panel(S,'codigo')).codigo;
  await anon();await call('wai_respaldo_vincular',code,token,pem,'PC autónoma');
  const fresh=(await sync(token,L)).sessions;assert.deepEqual(fresh.map(x=>x.id),[H]);
  await auth(token,L,H,'guardar',null,null,JSON.stringify([{t:'creds',k:'session',v:'YQ=='}]));
  await admin();const central=(await call('wai_central_admin','preparar')).clave;
  await raw();await db.exec("update gestlok_chat_private.wai_respaldo_turnos set vence_at=clock_timestamp()-interval '1 second'");
  await anon();assert.deepEqual((await call('wai_central_sync',central,C,'sincronizar_v2')).sessions.map(x=>x.id),[I]);
  assert.equal(await auth(central,C,H,'leer','creds',['session']),null);
  const resumed=(await sync(token,R)).sessions;
  assert.equal(resumed[0].encryption_key,fresh[0].encryption_key);
  assert.equal((await auth(token,R,H,'leer','creds',['session'])).valores.session,'YQ==');
  assert.equal(await auth(token,R,I,'leer','creds',['session']),null);
 }finally{await db.close();}
});
test('local exclusivo: migración conserva credenciales existentes y espera confirmación local',async()=>{
 const {db,call,admin,ownerOf,anon,raw,panel,sync,auth}=await preparar();
 try{
  await admin();await panel(null,'habilitar');const central=(await call('wai_central_admin','preparar')).clave;
  await anon();await call('wai_central_sync',central,C,'sincronizar_v2');
  await auth(central,C,H,'guardar',null,null,JSON.stringify([{t:'creds',k:'session',v:'YQ=='}]));
  await raw();await exclusive(db);
  await ownerOf(S);const code=(await panel(S,'codigo')).codigo;
  await anon();const pc=await call('wai_respaldo_vincular',code,token,pem,'PC existente');
  await raw();assert.equal((await db.query('select * from gestlok_chat_private.wai_local_exclusivo')).rows.length,0);
  await anon();await call('wai_respaldo_provisionar',central,C,pc.id,H,envelope);
  assert.equal((await sync(token,L)).sessions.length,0);
  assert.equal((await auth(central,C,H,'leer','creds',['session'])).valores.session,'YQ==');
  await call('wai_central_sync',central,C,'sincronizar_v2');await call('wai_central_sync',central,C,'ceder:'+H);
  await sync(token,L);
  await raw();assert.equal((await db.query('select * from gestlok_chat_private.wai_local_exclusivo')).rows.length,0);
  await db.query("update gestlok_chat_private.wai_sesiones set estado='conectado',senal_at=clock_timestamp(),wa_verificada_at=clock_timestamp() where habilitacion_id=$1",[H]);
  await anon();await sync(token,L);
  assert.equal((await auth(token,L,H,'leer','creds',['session'])).valores.session,'YQ==');
  await raw();assert.deepEqual((await db.query('select sucursal_id,activo from gestlok_chat_private.wai_local_exclusivo')).rows,[{sucursal_id:S,activo:true}]);
 }finally{await db.close();}
});

// 05/12/2026: el central atiende siempre; la PC del local es respaldo y nunca bloquea la línea.
async function central24(db){for(let i=0;i<2;i++)await db.exec(read('entornos/sql/wai-central-principal-24h.sql'));}
const conectar=(db,line)=>db.query("update gestlok_chat_private.wai_sesiones set estado='conectado',senal_at=clock_timestamp(),wa_verificada_at=clock_timestamp() where habilitacion_id=$1",[line]);
const exclusivas=async db=>(await db.query('select 1 from gestlok_chat_private.wai_local_exclusivo where activo')).rows.length;
test('central principal 24 h: Munro apagada vuelve al central sin QR y la PC queda de respaldo',async()=>{
 const {db,call,admin,ownerOf,anon,raw,panel,sync,auth}=await preparar();
 try{
  await admin();await panel(null,'habilitar');const central=(await call('wai_central_admin','preparar')).clave;
  await anon();await call('wai_central_sync',central,C,'sincronizar_v2');
  await auth(central,C,H,'guardar',null,null,JSON.stringify([{t:'creds',k:'session',v:'YQ=='}]));
  await raw();await exclusive(db);
  // Estado de producción del 05/12: la PC de Munro tomó la línea y la dejó exclusiva.
  await ownerOf(S);const code=(await panel(S,'codigo')).codigo;
  await anon();const pc=await call('wai_respaldo_vincular',code,token,pem,'PC MUNRO');
  await call('wai_respaldo_provisionar',central,C,pc.id,H,envelope);
  await sync(token,L);await call('wai_central_sync',central,C,'sincronizar_v2');await call('wai_central_sync',central,C,'ceder:'+H);
  await sync(token,L);await raw();await conectar(db,H);await anon();await sync(token,L);
  await raw();assert.equal(await exclusivas(db),1);
  // La PC se apaga sin avisar: con la marca exclusiva el central no podía tomar Munro.
  await db.exec("update gestlok_chat_private.wai_respaldo_turnos set vence_at=clock_timestamp()-interval '1 second'");
  await anon();assert.deepEqual((await call('wai_central_sync',central,C,'sincronizar_v2')).sessions.map(x=>x.id),[I]);
  // Arreglo: el central toma Munro con la sesión guardada, sin QR nuevo.
  await raw();await central24(db);assert.equal(await exclusivas(db),0);
  await anon();assert.deepEqual((await call('wai_central_sync',central,C,'sincronizar_v2')).sessions.map(x=>x.id).sort(),[H,I].sort());
  assert.equal((await auth(central,C,H,'leer','creds',['session'])).valores.session,'YQ==');
  // La PC vuelve a prender: queda de respaldo y no le saca la línea al central.
  const back=await sync(token,R);assert.equal(back.sessions.length,0);assert.equal(back.cede_central,false);
  const keep=await call('wai_central_sync',central,C,'sincronizar_v2');
  assert.deepEqual(keep.sessions.map(x=>x.id).sort(),[H,I].sort());assert.deepEqual(keep.ceder,[]);
  assert.equal(await auth(token,R,H,'leer','creds',['session']),null);
  // Se corta el central: la PC toma solo su línea con la misma sesión y no vuelve a quedar exclusiva.
  await raw();await db.exec("update gestlok_chat_private.wai_servidor_central set vence_at=clock_timestamp()-interval '1 second' where id");
  await anon();assert.deepEqual((await sync(token,R)).sessions.map(x=>x.id),[H]);
  assert.equal((await auth(token,R,H,'leer','creds',['session'])).valores.session,'YQ==');
  assert.equal(await auth(token,R,I,'leer','creds',['session']),null);
  await raw();await conectar(db,H);await anon();await sync(token,R);
  await raw();assert.equal(await exclusivas(db),0);
  // Vuelve el central: no pisa a la PC; la PC cierra, libera y el central retoma Munro.
  await anon();assert.deepEqual((await call('wai_central_sync',central,C,'sincronizar_v2')).sessions.map(x=>x.id),[I]);
  const yieldBack=await sync(token,R);assert.equal(yieldBack.sessions.length,0);assert.equal(yieldBack.cede_central,true);
  await sync(token,R,'liberar');
  assert.deepEqual((await call('wai_central_sync',central,C,'sincronizar_v2')).sessions.map(x=>x.id).sort(),[H,I].sort());
  assert.equal((await auth(central,C,H,'leer','creds',['session'])).valores.session,'YQ==');
 }finally{await db.close();}
});
test('central principal 24 h: una PC nueva no queda exclusiva y entrega su línea al central',async()=>{
 const {db,call,admin,ownerOf,anon,raw,panel,sync,auth}=await preparar();
 try{
  await exclusive(db);await central24(db);await admin();await panel(null,'habilitar');
  await ownerOf(S);const code=(await panel(S,'codigo')).codigo;
  await anon();await call('wai_respaldo_vincular',code,token,pem,'PC nueva');
  await raw();assert.equal(await exclusivas(db),0);
  // Sin central, la PC arranca sola su línea nueva.
  await anon();const fresh=(await sync(token,L)).sessions;assert.deepEqual(fresh.map(x=>x.id),[H]);
  await auth(token,L,H,'guardar',null,null,JSON.stringify([{t:'creds',k:'session',v:'YQ=='}]));
  await raw();await conectar(db,H);await anon();await sync(token,L);
  await raw();assert.equal(await exclusivas(db),0);
  // Aparece el central: la PC entrega la línea y el central la atiende con la misma sesión.
  await admin();const central=(await call('wai_central_admin','preparar')).clave;
  await anon();assert.deepEqual((await call('wai_central_sync',central,C,'sincronizar_v2')).sessions.map(x=>x.id),[I]);
  const handoff=await sync(token,L);assert.equal(handoff.sessions.length,0);assert.equal(handoff.cede_central,true);
  await sync(token,L,'liberar');
  const taken=(await call('wai_central_sync',central,C,'sincronizar_v2')).sessions.find(s=>s.id===H);
  assert.equal(taken.encryption_key,fresh[0].encryption_key);
  assert.equal((await auth(central,C,H,'leer','creds',['session'])).valores.session,'YQ==');
 }finally{await db.close();}
});
