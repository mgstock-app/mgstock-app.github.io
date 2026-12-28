import {readFile} from 'node:fs/promises';
import {createRelevoSupervisor} from '../tools/wai-connector/v2-relevo-supervisor.mjs';
import {createRelevoMotor} from '../tools/wai-connector/v2-relevo-motor.mjs';
import {PGlite} from '@electric-sql/pglite';
import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const local=id(1),line=id(2),central=id(3),pc=id(4),ic=id(5),ip=id(6);
const local2=id(11),line2=id(12),central2=id(13),ic2=id(15);
const token=new Map([[central,'a'.repeat(64)],[pc,'b'.repeat(64)],[central2,'c'.repeat(64)]]);
const assignment=(sucursal,linea,equipo,instancia,number,tester)=>({sucursal,linea,equipo,instancia,number,tester});
const centralA=assignment(local,line,central,ic,'+12025550111','+12025550112');
const pcA=assignment(local,line,pc,ip,centralA.number,centralA.tester);
const centralB=assignment(local2,line2,central2,ic2,'+12025550121','+12025550122');
const DDL=await readFile(new URL('../tools/wai-connector/wai-v2-relevo-contract.sql',import.meta.url),'utf8');
const schema='gestlok_chat_private';
const wait=async fn=>{for(let i=0;i<200;i++){if(fn())return;await new Promise(r=>setTimeout(r,5));}assert.fail('QA state not reached');};
test('two fictitious stores, actual v2 engine and SQL contract: PC → central → PC, one titular and one batch',async()=>{
 const db=new PGlite();const supervisors=[];
 let mono=0,wall=Date.now();
 const rawSockets=[],sent=[],rpc=[],verified=[],batchLog=[],jobs=new Map(),received=new Set();
 const now=()=>wall,advance=ms=>{mono+=ms;wall+=ms;};
 const valid=async(scope)=>(await db.query('select '+schema+'.wai_v2_relevo_vigente($1,$2,$3,$4,$5) as v',[scope.sucursal,scope.linea,scope.equipo,scope.instancia,scope.generacion])).rows[0].v;
 const coordinate=async requests=>{
  batchLog.push(requests.map(r=>({...r})));
  const result=(await db.query('select '+schema+'.wai_v2_relevo_control_lote($1::jsonb) as v',[JSON.stringify(requests.map(r=>({...r,token:token.get(r.equipo)})))])).rows[0].v;
  assert.ok(result!==null,'valid batch accepted');
  assert.equal(Object.values(result).some(r=>'token' in r),false);
  return new Map(Object.entries(result));
 };
 const factory=async args=>{
  const {assignment:a,scope}=args;
  const jid=a.tester.slice(1)+'@s.whatsapp.net';
  const grant={id:'grant-'+a.sucursal,tester:a.tester,creado_at:new Date(wall-120000).toISOString(),vence_at:new Date(wall+3600000).toISOString()};
  return createRelevoMotor({...args,wall:now,closeTimeoutMs:1000,report:stage=>{if(stage==='senal_verificada')verified.push(scope.generacion);},
   authFactory:async()=>({state:{creds:{registered:true,me:{id:a.number.slice(1)+'@s.whatsapp.net'}}},saveCreds:async()=>{},flush:async()=>{},close:async()=>{}}),
   openSocket:async()=>{
    // No test connector opens a real socket.
    const ev=new EventEmitter();
    const raw={ev,scope,user:{id:a.number.slice(1)+'@s.whatsapp.net'},ws:{isOpen:true,isClosed:false},
     query:async()=>({tag:'iq',attrs:{type:'result'}}),
     end:async()=>{raw.ws.isOpen=false;raw.ws.isClosed=true;},
     sendMessage:async(j,c)=>{
      assert.equal(await valid(scope),true,'stale owner attempted physical send');
      assert.equal(j,jid);sent.push({scope,j,text:c.text});return {key:{id:'wa'+sent.length}};
     }};
    rawSockets.push(raw);return raw;
   },
   transport:{
    signal:async(sc,p)=>{
     assert.equal(await valid(sc),true,'stale signal');
     rpc.push([sc.sucursal,sc.equipo,'signal']);
     assert.equal(p.p_qr,null);
     return {habilitada:true,numero:a.number,revision:sc.generacion,
      piloto:p.p_estado==='conectado'?{ensayos:(jobs.get(a.sucursal)?.length??0)?[grant]:[],recepcion_entrante:true,hora_servidor:new Date(wall).toISOString()}:null};
    },
    business:async(sc,operation,p)=>{
     assert.equal(await valid(sc),true,'stale business call');
     rpc.push([sc.sucursal,sc.equipo,operation]);
     if(operation==='entrada')return grant;
     assert.equal(operation,'trabajo');assert.equal(p.p_piloto,grant.id);
     if(p.p_accion==='control')return {...grant,hora_servidor:new Date(wall).toISOString(),siguiente_v2:true};
     if(p.p_accion==='recibir'){
      const key=a.sucursal+'|'+p.p_evento;
      if(!received.has(key)){received.add(key);const q=jobs.get(a.sucursal)??[];q.push({id:p.p_evento,jid,texto:'Hola '+a.sucursal});jobs.set(a.sucursal,q);}
      return {ok:true};
     }
     if(p.p_accion==='tomar')return jobs.get(a.sucursal)?.shift()??null;
     if(p.p_accion==='resultado'||p.p_accion==='entrega')return {ok:true};
     return null;
    }
   }
  });
 };
 const current=(s,e)=>rawSockets.findLast(x=>x.scope.sucursal===s&&x.scope.equipo===e&&!x.ws.isClosed);
 const open=async(s,e)=>{
  const x=current(s,e);assert.ok(x);x.ev.emit('connection.update',{connection:'open'});
  await wait(()=>verified.includes(x.scope.generacion));return x;
 };
 const greet=(raw,a,key)=>raw.ev.emit('messages.upsert',{type:'notify',messages:[{key:{remoteJid:a.tester.slice(1)+'@s.whatsapp.net',id:key,fromMe:false},message:{conversation:'Hola'},messageTimestamp:Math.floor(wall/1000)}]});
 const start=(role,assignments)=>{
  const s=createRelevoSupervisor({role,assignments,coordinate,createMotor:factory,deadline:wall+300000,mono:()=>mono,wall:now});
  supervisors.push(s);return s;
 };
 try{
  await db.exec('create schema gestlok_chat_private; create role anon; create role authenticated;');await db.exec(DDL);
  await db.query('insert into '+schema+'.wai_v2_relevo_lineas values ($1,$2,true),($3,$4,true)',[local,line,local2,line2]);
  for(const a of [centralA,pcA,centralB])await db.query('insert into '+schema+".wai_v2_relevo_equipos values($1,$2,$3,encode(sha256(convert_to($4,'UTF8')),'hex'),true,true)",[a.sucursal,a.equipo,a===pcA?'pc':'central',token.get(a.equipo)]);
  const duplicate={sucursal:local,linea:line,equipo:pc,instancia:ip,token:token.get(pc),accion:'solicitar',generacion:null};
  const invalid=await db.query('select '+schema+'.wai_v2_relevo_control_lote($1::jsonb) as v',[JSON.stringify([duplicate,duplicate])]);
  assert.equal(invalid.rows[0].v,null,'duplicate branch rejected before any writes');
  assert.equal((await db.query('select count(*) as n from '+schema+'.wai_v2_relevo_turnos')).rows[0].n,0);
  const p=start('pc',[pcA]),c=start('central',[centralA,centralB]);
  await p.tick();const first=await open(local,pc);greet(first,pcA,'first');await wait(()=>sent.length===1);
  await c.tick();assert.equal(batchLog[1].length,2,'central combines both local requests');
  assert.equal(current(local,central),undefined,'standby central opens no Munro socket');
  const b=await open(local2,central2);greet(b,centralB,'other');await wait(()=>sent.length===2);
  // A physical power loss stops the old computer; no further PC heartbeats.
  first.ws.isOpen=false;first.ws.isClosed=true;
  advance(20000);await c.tick();
  advance(20000);await c.tick();
  advance(6000);
  await db.query('update '+schema+".wai_v2_relevo_turnos set vence_at=clock_timestamp()-interval '1 second' where sucursal_id=$1",[local]);
  await db.query('update '+schema+".wai_v2_relevo_interes_pc set hasta=clock_timestamp()-interval '1 second' where sucursal_id=$1",[local]);
  advance(14000);await c.tick();
  advance(5000);await c.tick();
  const fallback=await open(local,central);
  assert.equal(await valid(first.scope),false);assert.equal(await valid(fallback.scope),true);
  assert.ok(current(local2,central2));assert.notEqual(fallback.scope.generacion,first.scope.generacion);
  greet(fallback,centralA,'fallback');await wait(()=>sent.length===3);
  // PC resumes: expired local guard must not send on its old socket or erase central.
  greet(first,pcA,'expired-pc');await p.tick();assert.equal(sent.length,3);assert.equal(await valid(fallback.scope),true);
  advance(15000);await c.tick();
  advance(10000);await p.tick();assert.equal(current(local,pc),undefined,'returning PC waits while central owns');
  await c.tick();assert.equal(fallback.ws.isClosed,true,'release only after physical close');
  assert.equal(await valid(fallback.scope),false);
  advance(10000);await c.tick();
  advance(15000);await p.tick();
  const returned=await open(local,pc);assert.notEqual(returned.scope.generacion,first.scope.generacion);
  assert.equal(await valid(returned.scope),true);assert.equal(await valid(fallback.scope),false);
  assert.ok(current(local2,central2),'other store never hands over');
  greet(returned,pcA,'returned');await wait(()=>sent.length===4);
  assert.deepEqual(sent.map(x=>[x.scope.sucursal,x.scope.equipo]),[[local,pc],[local2,central2],[local,central],[local,pc]]);
  assert.equal(rpc.some(x=>/auth|respaldo|sync|qr/.test(x[2])),false);
 }finally{await Promise.all(supervisors.map(s=>s.stop()));await db.close();}
});

test('failed close never releases; malformed scope cannot start socket; inactive window never calls coordinator',async()=>{
 const grant=id(101),a=centralA;
 let mono=0,wall=100000,closed=0,created=0,batches=[];
 let mode='wrong';
 const s=createRelevoSupervisor({role:'central',assignments:[a],mono:()=>mono,wall:()=>wall,deadline:wall+300000,
  coordinate:async requests=>{batches.push(requests);return new Map([[a.sucursal,{...requests[0],linea:mode==='wrong'?line2:line,estado:mode==='cede'?'ceder':'titular',generacion:grant,lease_ms:45000,retry_ms:25000}]]);},
  createMotor:async()=>{created++;return {tick:async()=>{},stopped:()=>false,stop:async()=>{closed++;return false;}};}
 });
 await s.tick();assert.equal(created,0,'wrong scope refused');
 mono+=25000;wall+=25000;mode='grant';await s.tick();assert.equal(created,1);
 mono+=20000;wall+=20000;mode='cede';await s.tick();assert.equal(closed,1);
 assert.equal(batches.some(b=>b.some(r=>r.accion==='liberar')),false,'never release without verified close');
 assert.equal(s.state()[0].blocked,true);
 const n=batches.length;mono+=300000;wall+=300000;await s.tick();assert.equal(batches.length,n);
 await s.stop();
});

test('v2 adapter rejects unlinked auth and will not certify a socket that never reaches CLOSED',async()=>{
 const scope={sucursal:local,linea:line,equipo:pc,instancia:ip,generacion:id(911)};
 let socketOpens=0,ends=0,authCloses=0;
 const clock=Date.now();const fence={check:()=>true,canSend:()=>true,remainingMs:()=>30000};
 const opts={assignment:pcA,scope,fence,allowed:()=>true,wall:()=>clock,deadline:clock+250000,closeTimeoutMs:40,
  authFactory:async()=>({state:{creds:{registered:false}},close:async()=>{authCloses++;},flush:async()=>{},saveCreds:async()=>{}}),
  openSocket:async()=>{socketOpens++;return {ev:new EventEmitter(),ws:{isOpen:true,isClosed:false},user:{id:pcA.number.slice(1)+'@s.whatsapp.net'},
   query:async()=>({tag:'iq',attrs:{type:'result'}}),sendMessage:async()=>({key:{id:'fake'}}),end:async()=>{ends++;}};},
  transport:{signal:async()=>({habilitada:true,numero:pcA.number,revision:scope.generacion}),business:async()=>null}
 };
 await assert.rejects(createRelevoMotor(opts),/Vinculación previa requerida/);
 assert.equal(authCloses,1);assert.equal(socketOpens,0);
 const motor=await createRelevoMotor({...opts,authFactory:async()=>({state:{creds:{registered:true}},close:async()=>{authCloses++;},flush:async()=>{},saveCreds:async()=>{}})});
 await motor.tick();assert.equal(socketOpens,1);
 assert.equal(await motor.stop(),false,'a resolved end() alone is not physical close');
 assert.equal(ends,1);assert.ok(motor.stopped());
});

test('explicit driver checks expiry locally even with a hung batch, then stops without network after cutoff',async()=>{
 const a=centralA;let mono=0,wall=100000,closed=0,calls=0,resolve,driver,cleared=0;
 const s=createRelevoSupervisor({role:'central',assignments:[a],deadline:wall+300000,mono:()=>mono,wall:()=>wall,
  coordinate:async requests=>{
   calls++;
   if(calls===1)return new Map([[a.sucursal,{...requests[0],estado:'titular',generacion:id(919),lease_ms:45000,retry_ms:25000}]]);
   return new Promise(r=>resolve=()=>r(new Map([[a.sucursal,{...requests[0],estado:'titular',generacion:id(919),lease_ms:45000,retry_ms:25000}]])));
  },createMotor:async()=>({tick:async()=>{},stop:async()=>{closed++;return true;},stopped:()=>false}),
  setIntervalFn:fn=>{driver=fn;return 1;},clearIntervalFn:()=>{cleared++;}
 });
 assert.equal(calls,0,'construction no automatic start/poll');
 assert.equal(s.start(),true);assert.equal(s.start(),false);await s.tick();
 driver();await s.tick();assert.equal(calls,1,'1s local timer does not make a network request before due');
 mono+=20000;wall+=20000;driver();const pending=s.tick();await Promise.resolve();assert.equal(calls,2);
 mono+=11000;wall+=11000;driver();await Promise.resolve();await Promise.resolve();
 assert.equal(closed,1,'watchdog stopped old motor while renewal hung');
 assert.equal(s.state()[0].titular,false);assert.equal(calls,2,'no extra call while hung');
 resolve();await pending;
 mono+=300000;wall+=300000;driver();await s.stop();
 assert.equal(calls,2,'no release or new request after cutoff');assert.equal(cleared,1);
});
