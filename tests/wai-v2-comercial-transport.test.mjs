import {readFile} from 'node:fs/promises';
import {createCommercialQa} from '../tools/wai-connector/v2-comercial-transport.mjs';
const LEASE_SQL=await readFile(new URL('../tools/wai-connector/wai-v2-relevo-contract.sql',import.meta.url),'utf8');
const COMMERCIAL_SQL=await readFile(new URL('../tools/wai-connector/wai-v2-comercial-contract.sql',import.meta.url),'utf8');
import test from 'node:test';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
const S='gestlok_chat_private';
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const hash=c=>c.repeat(64);
const A={sucursal:id(1),linea:id(2),equipo:id(3),instancia:id(4),number:'+12025550111',tester:'+12025550199'};
const P={...A,equipo:id(5),instancia:id(6)};
const B={sucursal:id(11),linea:id(12),equipo:id(13),instancia:id(14),number:'+12025550121',tester:'+12025550198'};
const keys=new Map([[A.equipo,hash('a')],[P.equipo,hash('b')],[B.equipo,hash('c')]]);
test('OFF is zero calls, no timers, no transport and no setup',async()=>{
 let calls=0;
 const controller=createCommercialQa({enabled:false,authority:{control:()=>calls++,operation:()=>calls++},openTransport:()=>calls++,
  setIntervalFn:()=>calls++,clearIntervalFn:()=>calls++});
 assert.equal(controller.start(),false);await controller.tick();await controller.stop();assert.equal(await controller.admit(A.sucursal,hash('1')),null);
 assert.deepEqual(controller.stats(),{calls:0,control:0,business:0});assert.equal(calls,0);
 assert.throws(()=>createCommercialQa({enabled:true,qaOnly:false}),/cerrado/);
});
test('SQL batch+signal and synthetic motor, two locals, uncertain send never re-emitted on PC takeover; local/global OFF quiet',async()=>{
 const db=new PGlite();const controllers=[];
 let mono=0,wall=Date.now(),seq=400;
 const network=[],sockets=[],emitted=[],probes=[];
 const advance=ms=>{mono+=ms;wall+=ms;};
 const op=async(scope,name,data)=>(await db.query('select '+S+'.wai_v2_comercial_operacion($1,$2,$3,$4,$5,$6,$7,$8::jsonb) as v',
 [scope.sucursal,scope.linea,scope.equipo,scope.instancia,scope.generacion,keys.get(scope.equipo),name,JSON.stringify(data)])).rows[0].v;
 const isAuthorized=async(scope)=>(await db.query('select '+S+'.wai_v2_comercial_autorizar($1,$2,$3,$4,$5,$6) as v',
 [scope.sucursal,scope.linea,scope.equipo,scope.instancia,scope.generacion,keys.get(scope.equipo)])).rows[0].v;
 const authority={
  control:async requests=>{
   network.push({kind:'control',requests:requests.map(r=>({...r}))});
   const value=(await db.query('select '+S+'.wai_v2_comercial_control_lote($1::jsonb) as v',
    [JSON.stringify(requests.map(r=>({...r,token:keys.get(r.equipo)})))])).rows[0].v;
   return value===null?null:new Map(Object.entries(value));
  },
  operation:async(scope,name,data)=>{
   network.push({kind:name,scope,data});
   // Simulate an ambiguous WA send already accepted but its DB result lost, exactly once.
   if(name==='resultado'&&data.trabajo_id===id(103))throw Error('synthetic lost acknowledgement');
   return op(scope,name,data);
  }
 };
 const start=(role,assignments)=>{
  const c=createCommercialQa({enabled:true,qaOnly:true,role,assignments,authority,deadline:wall+300000,mono:()=>mono,wall:()=>wall,
   timeoutMs:1000,randomId:()=>id(seq++),authReady:async()=>true,
   openTransport:async({assignment:a,scope})=>{
    let closed=false;
    const socket={scope,registered:true,isClosed:()=>closed,probe:async()=>{
      probes.push(scope);return {ok:!closed,numero:a.number};
     },send:async payload=>{
      assert.equal(closed,false);assert.equal(await isAuthorized(scope),true,'physical send without valid server fence');
      assert.equal(payload.destino,a.tester.slice(1));assert.ok(!emitted.some(x=>x.trabajo_id===payload.trabajo_id),'duplicate physical emit');
      emitted.push({scope,trabajo_id:payload.trabajo_id});return {accepted:true};
     },close:async()=>{closed=true;}};
    sockets.push(socket);return socket;
   }
  });controllers.push(c);return c;
 };
 const global=async enabled=>(await db.query('select '+S+".wai_v2_comercial_config_global($1,case when $1 then clock_timestamp()+interval '1 hour' else null end) as v",[enabled])).rows[0].v;
 const local=async(a,enabled)=>(await db.query('select '+S+".wai_v2_comercial_config_local($1,$2,$3,$4,case when $4 then clock_timestamp()+interval '1 hour' else null end) as v",[a.sucursal,a.linea,a.number.slice(1),enabled])).rows[0].v;
 const enqueue=async(a,job,event)=>db.query('insert into '+S+'.wai_v2_comercial_trabajos(sucursal_id,trabajo_id,evento,tipo,destino,texto,epoca_global,epoca_local,vence_at) select l.sucursal_id,$2,$3,$4,$5,$6,g.epoca,l.epoca,clock_timestamp()+interval \'5 minutes\' from '+S+'.wai_v2_comercial_locales l cross join '+S+'.wai_v2_comercial_global g where l.sucursal_id=$1 and g.id',[a.sucursal,job,event,'pedido',a.tester.slice(1),'FICCIÓN '+job]);
 try{
  await db.exec('create schema gestlok_chat_private; create role anon; create role authenticated;');
  for(const t of ['wai_piloto_entorno','wai_piloto_consumo','wai_respaldo_control'])await db.exec('create table '+S+'.'+t+'(id boolean primary key,habilitado boolean); insert into '+S+'.'+t+' values(true,false);');
  await db.exec('create table '+S+'.wai_piloto_ambito_v2(id boolean primary key,hasta timestamptz); insert into '+S+'.wai_piloto_ambito_v2 values(true,null);');
  await db.exec(LEASE_SQL);await db.exec(COMMERCIAL_SQL);
  await db.query('insert into '+S+'.wai_v2_relevo_lineas values ($1,$2,true),($3,$4,true)',[A.sucursal,A.linea,B.sucursal,B.linea]);
  for(const a of [A,P,B])await db.query('insert into '+S+".wai_v2_relevo_equipos values($1,$2,$3,encode(sha256(convert_to($4,'UTF8')),'hex'),true,true)",[a.sucursal,a.equipo,a===P?'pc':'central',keys.get(a.equipo)]);
  assert.equal(await local(A,true),true);assert.equal(await local(B,true),true);assert.equal(await global(true),true);
  await enqueue(A,id(101),hash('1'));await enqueue(B,id(102),hash('1'));
  const central=start('central',[A,B]);await central.tick();
  assert.equal(network.length,1);assert.equal(network[0].requests.length,2);assert.equal(emitted.length,0,'only lease, no premature send');
  assert.equal(sockets.length,2);assert.equal(await central.admit(A.sucursal,hash('a')),null,'initial socket not yet verified');
  assert.equal(network.length,1);
  advance(20000);await central.tick();
  assert.equal(network.filter(c=>c.kind==='control').length,2,'one combined signal/renewal call');
  assert.equal(probes.length,2);assert.equal(emitted.length,2);
  assert.deepEqual(central.stats(),{calls:6,control:2,business:4});
  assert.equal((await central.admit(A.sucursal,hash('4'))).estado,'admitido');
  assert.equal((await central.admit(A.sucursal,hash('4'))).estado,'duplicado');
  await enqueue(A,id(103),hash('2'));
  advance(20000);await central.tick();
  assert.equal(emitted.length,3);assert.equal(emitted[2].scope.equipo,A.equipo);
  assert.equal(sockets.find(x=>x.scope.equipo===A.equipo).isClosed(),true,'uncertain send closes and releases');
  assert.equal(network.filter(x=>x.kind==='tomar'&&x.scope?.sucursal===B.sucursal).length,1,'empty B queue not polled');
  const p=start('pc',[P]);await p.tick();
  assert.equal(emitted.length,3,'new holder acquisition is not send permission');
  await enqueue(A,id(104),hash('3'));
  advance(20000);await central.tick();await p.tick();
  assert.equal(emitted.length,4);assert.equal(emitted[3].trabajo_id,id(104));assert.equal(emitted[3].scope.equipo,P.equipo);
  assert.equal((await db.query('select estado from '+S+'.wai_v2_comercial_trabajos where sucursal_id=$1 and trabajo_id=$2',[A.sucursal,id(103)])).rows[0].estado,'incierto');
  assert.equal((await p.admit(A.sucursal,hash('4'))).estado,'duplicado','stable input dedup across owners');
  // Turn off one local: first denied renewal stops it, no continued queries for that local.
  assert.equal(await local(A,false),true);
  advance(20000);await p.tick();await central.tick();
  assert.equal(p.state()[0].blocked,true);assert.equal(sockets.find(x=>x.scope.equipo===P.equipo).isClosed(),true);
  const pcCalls=p.stats().calls;advance(1000);await p.tick();assert.equal(p.stats().calls,pcCalls);
  assert.equal(central.state().find(x=>x.sucursal===B.sucursal).titular,true,'other local stays on');
  assert.equal(await global(false),true);
  advance(19000);await central.tick();assert.equal(central.stopped(),true);
  const n=network.length;advance(60000);await p.tick();await central.tick();await central.stop();await p.stop();
  assert.equal(network.length,n,'no queries after explicit global/local OFF');
  assert.equal(network.some(x=>/auth|respaldo|sync|qr/.test(x.kind)),false);
  assert.equal(network.filter(x=>x.kind==='control'&&x.requests.length===2).length>=2,true);
  assert.deepEqual(emitted.map(x=>[x.scope.equipo,x.trabajo_id]),[[A.equipo,id(101)],[B.equipo,id(102)],[A.equipo,id(103)],[P.equipo,id(104)]]);
 }finally{await Promise.all(controllers.map(c=>c.stop()));await db.close();}
});
test('QA call budget stops before another request; unlinked transport never opens work',async()=>{
 let m=0,w=100000,calls=0,closed=false,opens=0;
 const c=createCommercialQa({enabled:true,qaOnly:true,role:'pc',assignments:[P],deadline:w+300000,mono:()=>m,wall:()=>w,maxCalls:1,timeoutMs:1000,authReady:async()=>true,
  authority:{control:async requests=>{calls++;return new Map([[P.sucursal,{...requests[0],estado:'titular',generacion:id(999),senal:false,lease_ms:45000,retry_ms:25000}]]);},operation:async()=>{calls++;throw Error('unexpected operation');}},
  openTransport:async()=>{opens++;return {registered:true,isClosed:()=>closed,probe:async()=>({ok:true,numero:P.number}),send:async()=>{throw Error('unexpected send')},close:async()=>{closed=true}};}
 });
 await c.tick();assert.equal(opens,1);m+=20000;w+=20000;await c.tick();
 assert.equal(c.stopped(),true);await c.stop();assert.equal(closed,true);assert.equal(calls,1);
 const bad=createCommercialQa({enabled:true,qaOnly:true,role:'pc',assignments:[P],deadline:w+300000,mono:()=>m,wall:()=>w,timeoutMs:1000,authReady:async()=>false,
  authority:{control:async requests=>new Map([[P.sucursal,{...requests[0],estado:requests[0].accion==='liberar'?'liberado':'titular',generacion:id(998),senal:false,lease_ms:45000,retry_ms:25000}]]),operation:async()=>{throw Error('unexpected work');}},
  openTransport:async()=>{throw Error('unlinked auth tried to open socket');}
 });
 await bad.tick();assert.equal(bad.state()[0].blocked,true);await bad.stop();
});

test('wrong account closes before business; even a repeated reservation response cannot cause a second send',async()=>{
 let m=0,w=100000,operations=0,probes=0,sends=0,closed=false;
 const generation=id(900),job={estado:'reservado',trabajo_id:id(901),reserva:id(902),tipo:'pedido',destino:P.tester.slice(1),texto:'ficticio'};
 const authority={control:async requests=>{
  return new Map([[P.sucursal,{...requests[0],generacion:generation,estado:requests[0].accion==='liberar'?'liberado':
   requests[0].accion==='renovar'&&requests[0].ping_ok!==true?'cerrar':'titular',
   senal:requests[0].accion==='renovar'&&requests[0].ping_ok===true,pendiente:true,lease_ms:45000,retry_ms:25000}]]);
 },operation:async(_,name)=>{operations++;return name==='tomar'?job:{estado:'registrado'};}};
 const build=wrong=>createCommercialQa({enabled:true,qaOnly:true,role:'pc',assignments:[P],deadline:w+300000,mono:()=>m,wall:()=>w,timeoutMs:1000,
  authority,authReady:async()=>true,openTransport:async()=>({registered:true,isClosed:()=>closed,close:async()=>{closed=true;},
   probe:async()=>{probes++;return {ok:true,numero:wrong?B.number:P.number};},send:async()=>{sends++;return {accepted:true};}})});
 const wrong=build(true);await wrong.tick();m+=20000;w+=20000;await wrong.tick();
 assert.equal(wrong.state()[0].blocked,true);assert.equal(closed,true);assert.equal(operations,0);assert.equal(sends,0);await wrong.stop();
 closed=false;const repeated=build(false);await repeated.tick();
 m+=20000;w+=20000;await repeated.tick();assert.equal(sends,1);
 m+=20000;w+=20000;await repeated.tick();assert.equal(sends,1,'duplicate returned reservation guarded on device');
 assert.equal(operations,3,'two claims but one physical result');await repeated.stop();
});
