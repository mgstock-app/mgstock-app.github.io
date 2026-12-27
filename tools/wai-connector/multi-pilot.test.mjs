import test from 'node:test';
import assert from 'node:assert/strict';
import {multiPilotTransport} from './multi-pilot.mjs';
const numbers=['+5491100000011','+5491100000012'],jids=numbers.map(n=>n.slice(1)+'@s.whatsapp.net');
test('one verified line routes two consented contacts independently, revokes access and never crosses replies',async()=>{
 const t=Date.now(),received=[],sent=[],jobs=new Map(),ids=[];
 let online=true;
 const make=(i)=>({id:'p'+i,tester:numbers[i],creado_at:new Date(t-60000).toISOString(),vence_at:new Date(t+3600000).toISOString(),hora_servidor:new Date(t).toISOString()});
 let grants=numbers.map((_,i)=>make(i));
 const socket={signalRepository:{lidMapping:{getPNForLID:async l=>l==='123456@lid'?jids[1]:null,getLIDForPN:async n=>n===jids[1]?'123456@lid':null}},sendMessage:async(j,content)=>{sent.push([j,content.text]);return {key:{id:'wa'+sent.length}};}};
 const worker=multiPilotTransport({rpc:async(name,a)=>{
  if(name==='gestlok_chat_wai_ensayos_autorizados')return {ensayos:grants};
  assert.ok(a.p_piloto,'Every motor request has a specific contact');
  const p=grants.find(g=>g.id===a.p_piloto);if(!p)return null;
  if(a.p_accion==='control'){ids.push(a.p_piloto);return p;}
  if(a.p_accion==='recibir'){assert.equal(a.p_jid,p.tester.slice(1)+'@s.whatsapp.net');received.push([p.id,a.p_texto]);return {ok:true};}
  if(a.p_accion==='tomar'){const job=jobs.get(p.id);jobs.delete(p.id);return job;}
  if(a.p_accion==='resultado')return {ok:true};
  return null;
 },active:()=>online,now:()=>t,socket,initialGrants:grants});
 const msg=(j,id,text,alt)=>({key:{remoteJid:j,id,remoteJidAlt:alt,fromMe:false},message:{conversation:text},messageTimestamp:Math.floor(t/1000)});
 await worker.tick('rev');
 await worker.receive({type:'notify',messages:[msg(jids[0],'a','Carta'),msg('123456@lid','b','Reclamo',jids[1]),msg('5491100000013@s.whatsapp.net','c','No'),msg('123@g.us','d','No',jids[0])]});
 jobs.set('p0',{id:'a',jid:jids[0],texto:'Menú para A'});
 jobs.set('p1',{id:'b',jid:jids[1],texto:'Respuesta para B'});
 await worker.tick('rev');
 assert.deepEqual(received.sort(),[['p0','Carta'],['p1','Reclamo']]);
 assert.deepEqual(sent.sort(),[['123456@lid','Respuesta para B'],[jids[0],'Menú para A']].sort());
 assert.deepEqual([...new Set(ids)].sort(),['p0','p1']);
 grants=[make(1)];await worker.tick('rev');
 await worker.receive({type:'notify',messages:[msg(jids[0],'e','Cancelado'),msg(jids[1],'f','Sigo acá')]});
 await worker.tick('rev');
 assert.deepEqual(received.at(-1),['p1','Sigo acá']);
 assert.equal(received.length,3);
 online=false;worker.reset();
});
test('snapshot with duplicate phone numbers fails closed',async()=>{
 let received=0;const t=Date.now(),a={id:'a',tester:numbers[0],creado_at:new Date(t-60000).toISOString(),vence_at:new Date(t+100000).toISOString(),hora_servidor:new Date(t).toISOString()};
 const multi=multiPilotTransport({rpc:async(name)=>name==='gestlok_chat_wai_ensayos_autorizados'?{ensayos:[a,{...a,id:'b'}]}:(received++,null),socket:{},active:()=>true,now:()=>t});
 await multi.tick('r');await multi.receive({type:'notify',messages:[{key:{remoteJid:jids[0],id:'a'},message:{conversation:'Hola'},messageTimestamp:Math.floor(t/1000)}]});await multi.tick('r');assert.equal(received,0);
});
test('recepción abierta admite únicamente mensajes directos nuevos y el servidor decide exclusiones',async()=>{
 const t=Date.now(),grants=[],received=[],admitted=[],calls=[];
 let open=true;
 const multi=multiPilotTransport({active:()=>true,initialOpen:true,initialRevision:'r',now:()=>t,
  socket:{signalRepository:{lidMapping:{getPNForLID:async l=>l==='555@lid'?jids[1]:null}}},
  workerFactory:({initialGrant})=>({receive:async e=>{for(const m of e.messages)received.push([initialGrant.tester,m.key.id]);},tick:async()=>{},reset:()=>{},receipt:async()=>{},contacts:async()=>{}}),
  rpc:async(name,args)=>{
   if(name==='gestlok_chat_wai_ensayos_autorizados')return {ensayos:grants,recepcion_entrante:open};
   if(name==='gestlok_chat_wai_admitir_entrada'){
    calls.push(args.p_jid);
    if(!jids.includes(args.p_jid))return null; // excluded/unknown
    const grant={id:args.p_jid,tester:'+'+args.p_jid.split('@')[0],creado_at:new Date(t-1000).toISOString(),vence_at:new Date(t+60000).toISOString()};
    admitted.push(grant);grants.push(grant);return grant;
   }return null;
  }});
 const msg=(j,id,fromMe=false,alt)=>({key:{remoteJid:j,id,fromMe,remoteJidAlt:alt},message:{conversation:'Hola'},messageTimestamp:Math.floor(t/1000)});
 await multi.tick('r');await multi.receive({type:'notify',messages:[msg(jids[0],'A'),msg('555@lid','B'),msg('5491100000999@s.whatsapp.net','X'),msg('123@g.us','group'),msg('5491100000998@s.whatsapp.net','out',true)]});
 assert.equal(admitted.length,2);assert.deepEqual(received.sort(),[[numbers[0],'A'],[numbers[1],'B']].sort());
 assert.equal(calls.length,3);
 open=false;grants.length=0;await multi.tick('r');await multi.receive({type:'notify',messages:[msg(jids[0],'off')]});assert.equal(calls.length,3);
});

test('un envío lento de un contacto nuevo no bloquea la atención de otro cliente del mismo lote',async()=>{
 const t=Date.now(),grant=i=>({id:'p'+i,tester:numbers[i],creado_at:new Date(t-1000).toISOString(),vence_at:new Date(t+60000).toISOString()});
 const received=[];let release,started;
 const slow=new Promise(r=>{release=r}),began=new Promise(r=>{started=r});
 const multi=multiPilotTransport({active:()=>true,initialOpen:true,initialRevision:'r',initialGrants:[grant(0)],now:()=>t,socket:{},
  workerFactory:({initialGrant:p})=>({receive:async()=>{received.push(p.id);if(p.id==='p1'){started();await slow;}},tick:async()=>{},reset(){},receipt:async()=>{},contacts:async()=>{}}),
  rpc:async(name)=>name==='gestlok_chat_wai_admitir_entrada'?grant(1):null});
 const msg=(i)=>({key:{remoteJid:jids[i],id:'m'+i,fromMe:false},message:{conversation:'Hola'},messageTimestamp:Math.floor(t/1000)});
 const pending=multi.receive({type:'notify',messages:[msg(1),msg(0)]});
 try{await began;assert.deepEqual(received.sort(),['p0','p1']);}finally{release();await pending;}
});

test('la señal rápida de trabajo manual despierta solo el contacto autorizado, incluso con 30 clientes',async()=>{
 const t=Date.now(),grants=Array.from({length:30},(_,i)=>({id:'p'+i,tester:'+1202555'+String(1000+i),creado_at:new Date(t-60000).toISOString(),vence_at:new Date(t+60000).toISOString()}));
 let online=true,ids=['p17','ajeno','p17'],calls=0;const wakes=[];
 const m=multiPilotTransport({active:()=>online,initialOpen:true,initialRevision:'rev',initialGrants:grants,now:()=>t,socket:{},
  rpc:async(name,args)=>{if(name==='gestlok_chat_wai_trabajo_pendiente'){assert.equal(args.p_revision,'rev');calls++;return ids;}return {ensayos:grants,recepcion_entrante:true};},
  workerFactory:({initialGrant:g})=>({wakeIfIdle:()=>wakes.push(g.id),tick:async()=>{},reset(){},idle:()=>true})});
 await m.checkPending();assert.deepEqual(wakes,['p17']);assert.equal(calls,1);
 ids=Array(31).fill('p0');await m.checkPending();assert.deepEqual(wakes,['p17']);
 online=false;await m.checkPending();assert.equal(calls,2);
 online=true;m.reset();await m.checkPending();assert.equal(calls,2);
});

test('prioriza salida humana antes de admitir respuesta de un contacto nuevo; solo metadata, sin importar chat',async()=>{
 const t=Date.now(),seen=[],g={id:'p0',tester:numbers[0],creado_at:new Date(t-1000).toISOString(),vence_at:new Date(t+60000).toISOString()};
 let allow=true,release,started;const blocked=new Promise(r=>{release=r}),begin=new Promise(r=>{started=r});
 const m=multiPilotTransport({active:()=>allow,initialOpen:true,initialRevision:'r',now:()=>t,socket:{},
  workerFactory:()=>({receive:async()=>seen.push('receive'),tick:async()=>{},reset(){},knowsMessage:id=>id==='OWN',idle:()=>true}),
  rpc:async(name,args)=>{
   if(name==='gestlok_chat_wai_aviso_humano'){assert.deepEqual(Object.keys(args).sort(),['p_evento','p_fecha','p_jid','p_revision']);seen.push('human');started();await blocked;return {ok:true};}
   if(name==='gestlok_chat_wai_admitir_entrada'){seen.push('admit');return g;}
  }});
 const msg=(fromMe,id,j=jids[0],timestamp=t)=>({key:{remoteJid:j,fromMe,id},messageTimestamp:Math.floor(timestamp/1000),message:{conversation:'Texto ficticio'}});
 const out=m.receive({type:'notify',messages:[msg(true,'manual')]});await begin;
 const incoming=m.receive({type:'notify',messages:[msg(false,'answer')]});
 await new Promise(r=>setImmediate(r));assert.deepEqual(seen,['human']);release();await Promise.all([out,incoming]);
 assert.deepEqual(seen,['human','admit','receive']);
 await m.receive({type:'notify',messages:[msg(true,'OWN'),msg(true,'group','123@g.us'),msg(true,'stale',jids[0],t-120000)]});
 assert.deepEqual(seen.filter(v=>v!=='receive'),['human','admit']);allow=false;m.reset();
});

test('49 contactos autorizados no vacían el inventario; la concurrencia permanece limitada a ocho',async()=>{
 const t=Date.now(),grants=Array.from({length:49},(_,i)=>({id:'p'+i,tester:'+54911'+String(10000000+i),creado_at:new Date(t-1000).toISOString(),vence_at:new Date(t+60000).toISOString()}));
 const seen=[];let running=0,max=0;
 const engine=multiPilotTransport({active:()=>true,initialOpen:true,now:()=>t,
  rpc:async()=>({ensayos:grants,recepcion_entrante:true}),
  workerFactory:({initialGrant:g})=>({
   tick:async()=>{running++;max=Math.max(max,running);await new Promise(resolve=>setImmediate(resolve));seen.push(g.id);running--;},
   reset(){},idle:()=>true
  })
 });
 await engine.tick('rev');
 assert.equal(new Set(seen).size,49);
 assert.ok(max<=8);
 assert.ok(seen.includes('p48'));
 assert.equal(engine.idle(),true);
});


test('modo inmediato reduce consultas inactivas y conserva señal, trabajo y revisión',async()=>{
 let t=Date.now(), pending=[], fail=false, busy=false, revision='r', tickCalls=0,pendingCalls=0,wakeCalls=0;
 const grant={id:'p0',tester:numbers[0],creado_at:new Date(t-1000).toISOString(),vence_at:new Date(t+600000).toISOString()};
 const m=multiPilotTransport({active:()=>true,immediate:true,initialOpen:true,initialRevision:revision,initialGrants:[grant],now:()=>t,socket:{},
  workerFactory:()=>({tick:async()=>{tickCalls++;},wakeIfIdle:()=>wakeCalls++,idle:()=>!busy,reset(){}}),
  rpc:async(name)=>{if(name==='gestlok_chat_wai_trabajo_pendiente'){pendingCalls++;if(fail)throw Error('temporary failure');return pending;}return {ensayos:[grant],recepcion_entrante:true};}});
 await m.tick(revision);assert.equal(tickCalls,1);
 await m.checkPending();assert.equal(pendingCalls,1);
 t+=4000;await m.checkPending();await m.tick(revision);assert.equal(pendingCalls,1);assert.equal(tickCalls,1);
 t+=1000;pending=['p0'];await m.checkPending();assert.equal(pendingCalls,2);assert.equal(wakeCalls,1);
 busy=true;await m.tick(revision);assert.equal(tickCalls,2);
 busy=false;t+=4000;await m.tick('new');assert.equal(tickCalls,3,'A revision change requires fresh validation');
 pending=[];await m.checkPending();t+=25000;await m.checkPending();t+=5000;await m.tick('new');assert.equal(tickCalls,4,'Periodic full scan also handles delayed work');
 t+=5000;fail=true;await m.checkPending();await m.tick('new');assert.equal(tickCalls,5,'No idle optimization when the signal fails');
});

test('idle fan-out stays bounded across 30 contacts with periodic revalidation',async()=>{
 let t=Date.now(),workerTicks=0,pendingCalls=0,inventoryCalls=0;
 const grants=Array.from({length:30},(_,i)=>({id:'g'+i,tester:'+54911'+String(12340000+i),creado_at:new Date(t-1000).toISOString(),vence_at:new Date(t+3600000).toISOString()}));
 const engine=multiPilotTransport({active:()=>true,now:()=>t,immediate:true,initialOpen:true,initialRevision:'r',initialGrants:grants,
   rpc:async(name)=>{if(name==='gestlok_chat_wai_trabajo_pendiente'){pendingCalls++;return [];}inventoryCalls++;return {ensayos:grants,recepcion_entrante:true};},
   workerFactory:()=>({tick:async()=>{workerTicks++;},reset(){},idle:()=>true})});
 await engine.tick('r');await engine.checkPending();
 for(let second=1;second<=60;second++){
   t+=1000;await engine.checkPending();
   if(second%4===0)await engine.tick('r');
 }
 assert.equal(inventoryCalls,16,'inventory is revalidated normally');
 assert.equal(pendingCalls,13,'pending signal once per five seconds');
 assert.equal(workerTicks,60,'30 workers only on initial and periodic sweep; not 480 ticks');
});

test('no consulta autenticación ni admisión de eventos antiguos; deduplica rechazos y conserva uno nuevo',async()=>{
 const t=Date.now(),calls=[],grant={id:'nuevo',tester:numbers[0],creado_at:new Date(t-1000).toISOString(),vence_at:new Date(t+60000).toISOString()};let identities=0,delivered=0;
 const m=multiPilotTransport({active:()=>true,initialOpen:true,initialRevision:'r',now:()=>t,
  socket:{signalRepository:{lidMapping:{getPNForLID:async()=>{identities++;return jids[0];}}}},
  workerFactory:()=>({receive:async()=>delivered++,tick:async()=>{},reset(){},idle:()=>true}),rpc:async(name,args)=>{if(name==='gestlok_chat_wai_admitir_entrada'){calls.push(args.p_evento);return args.p_evento==='fresh'?grant:null;}return null;}});
 const msg=(id,ts,fromMe=false)=>({key:{remoteJid:'1234@lid',id,fromMe},message:{conversation:'Hola'},messageTimestamp:Math.floor(ts/1000)});
 await m.receive({type:'append',messages:Array.from({length:400},(_,i)=>msg('old'+i,t-120000))});assert.equal(identities,0);assert.equal(calls.length,0);
 await m.receive({type:'notify',messages:Array.from({length:30},()=>msg('denied',t))});assert.deepEqual(calls,['denied']);
 await m.receive({type:'notify',messages:[msg('fresh',t)]});assert.deepEqual(calls,['denied','fresh']);assert.equal(delivered,1);
 assert.ok(identities<=5,'resolve LID in bounded flight, not for each duplicate');
});

test('WAI ligero no consulta por cliente inactivo; solo trabaja la bandeja autorizada',async()=>{
 let t=Date.now(),ticks=[],inventory=0,extra=0,open=true,pending=[];
 const grants=numbers.map((tester,i)=>({id:'lite'+i,tester,creado_at:new Date(t-1000).toISOString(),vence_at:new Date(t+600000).toISOString()}));
 const engine=multiPilotTransport({active:()=>true,lightweight:true,initialOpen:true,initialRevision:'r',initialGrants:grants,now:()=>t,socket:{},
   rpc:async(name)=>{if(name==='gestlok_chat_wai_ensayos_autorizados'){inventory++;return {ensayos:pending,recepcion_entrante:open};}extra++;return null;},
   workerFactory:({initialGrant})=>({tick:async()=>ticks.push(initialGrant.id),reset(){},idle:()=>true,receive:async()=>{}})});
 for(let i=0;i<4;i++){await engine.tick('r');await engine.checkPending();t+=15000;}
 assert.equal(inventory,4);assert.equal(extra,0);assert.deepEqual(ticks,[]);
 pending=[grants[1]];await engine.tick('r');assert.deepEqual(ticks,['lite1']);
 open=false;pending=[];await engine.tick('r');assert.equal(engine.idle(),true);
});

test('QA Torcuato: señal combinada no repite inventario ni bloquea un pedido a minuto cuatro',async()=>{
 const start=Date.now();let t=start;const calls=[],sent=[],jobs=new Map();const grant={id:'contacto-qa',tester:numbers[0],creado_at:new Date(start-60000).toISOString(),vence_at:new Date(start+3600000).toISOString(),hora_servidor:new Date(start).toISOString()};
 const engine=multiPilotTransport({active:()=>true,lightweight:true,initialOpen:false,initialRevision:'r',now:()=>t,socket:{sendMessage:async(jid,content)=>{sent.push([jid,content.text]);return {key:{id:'wa'+sent.length}};}},
 rpc:async(name,args)=>{
  calls.push([name,args.p_accion]);
  if(name==='gestlok_chat_wai_admitir_entrada')return {...grant,hora_servidor:new Date(t).toISOString()};
  if(name!=='gestlok_chat_wai_piloto_motor')throw Error('RPC anterior no permitido: '+name);
  if(args.p_accion==='control')return {...grant,hora_servidor:new Date(t).toISOString(),siguiente_v2:true};
  if(args.p_accion==='recibir'){jobs.set(grant.id,{id:args.p_evento,jid:jids[0],texto:args.p_texto==='Hola'?'https://gestlok.com.ar/chat/?s=mi-gusto-torcuato':'https://tepido.com.ar/pedir?a=Mi-Gusto-Don-Torcuato&qr=X'});return {ok:true};}
  if(args.p_accion==='tomar'){const job=jobs.get(grant.id);jobs.delete(grant.id);return job;}
  if(args.p_accion==='resultado')return {ok:true};
  return null;
 }});
 const snapshot={ensayos:[],recepcion_entrante:true};
 for(let i=0;i<10;i++){t=start+i*25000;assert.equal(await engine.tick('r',snapshot),true);await engine.checkPending();}
 assert.deepEqual(calls,[],'idle sin ninguna RPC de admisión o cliente adicional');
 t=start+240000;
 const msg=(id,text)=>({key:{remoteJid:jids[0],id,fromMe:false},message:{conversation:text},messageTimestamp:Math.floor(t/1000)});
 await engine.receive({type:'notify',messages:[msg('hola','Hola')]});
 assert.equal(sent[0][1],'https://gestlok.com.ar/chat/?s=mi-gusto-torcuato');
 await engine.receive({type:'notify',messages:[msg('pedido','Quiero hacer un pedido')]});
 t+=1000;await engine.tick('r',{ensayos:[grant],recepcion_entrante:true});
 assert.equal(sent[1][1],'https://tepido.com.ar/pedir?a=Mi-Gusto-Don-Torcuato&qr=X');
 assert.equal(calls.filter(([name])=>name==='gestlok_chat_wai_ensayos_autorizados').length,0);
 assert.equal(calls.filter(([,accion])=>accion==='tomar_accion').length,0);
 assert.equal(await engine.tick('r',null),false,'revocación cierra la línea sin consultar por otra ruta');
 const before=calls.length;await engine.receive({type:'notify',messages:[msg('off','Hola')]});assert.equal(calls.length,before);
});

test('lightweight intake uses verified server clock, logs filtered causes and refuses identity conflicts',async()=>{
 const server=Date.now(),local=server+90000,stages=[],calls=[];
 const grant={id:'p',tester:numbers[0],creado_at:new Date(server-500).toISOString(),vence_at:new Date(server+600000).toISOString(),hora_servidor:new Date(server).toISOString()};
 const m=multiPilotTransport({active:()=>true,lightweight:true,now:()=>local,diagnostic:(stage,n)=>stages.push([stage,n]),socket:{},workerFactory:()=>({receive:async()=>calls.push('received'),tick:async()=>{},reset(){},idle:()=>true}),rpc:async(name)=>{calls.push(name);return grant;}});
 await m.tick('r',{ensayos:[],recepcion_entrante:true,hora_servidor:new Date(server).toISOString()});
 const msg=(id,ts=server,alt)=>({key:{remoteJid:jids[0],remoteJidAlt:alt,fromMe:false,id},messageTimestamp:Math.floor(ts/1000),message:{conversation:'Hola'}});
 await m.receive({type:'notify',messages:[msg('fresh')]});
 assert.deepEqual(calls,['gestlok_chat_wai_admitir_entrada','received']);
 await m.receive({type:'notify',messages:[msg('old',server-120000),msg('wrong',server,jids[1])]});
 assert.equal(calls.filter(c=>c==='gestlok_chat_wai_admitir_entrada').length,1);
 assert.ok(stages.some(([s])=>s==='intake_stale'));assert.ok(stages.some(([s])=>s==='intake_timestamp_old'));assert.ok(stages.some(([s])=>s==='identity_conflict'));
 await m.receive({type:'notify',messages:[msg('future',server+30000),{...msg('invalid'),messageTimestamp:'invalid'}]});
 assert.ok(stages.some(([s])=>s==='intake_timestamp_future'));assert.ok(stages.some(([s])=>s==='intake_timestamp_invalid'));assert.equal(calls.filter(c=>c==='gestlok_chat_wai_admitir_entrada').length,1);
 // Excessive offset is fail-closed, not a larger replay window.
 assert.equal(await m.tick('r',{ensayos:[],recepcion_entrante:true,hora_servidor:new Date(server-1000000).toISOString()}),false);
});
