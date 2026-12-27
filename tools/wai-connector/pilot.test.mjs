import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {pilotTransport} from './pilot.mjs';
const jid='5491100000003@s.whatsapp.net',other='5491100000004@s.whatsapp.net';
test('piloto Node descarta mensajes ajenos, históricos y duplicados de transporte; envío reservado sin reintentos',async()=>{
 let t=Date.now(),online=true,permit=true,job=null,attempts=0;
 const received=[],states=[],seen=new Set();
 const pilot=pilotTransport({now:()=>t,active:()=>online,socket:{sendMessage:async(j,m)=>{attempts++;assert.equal(j,jid);assert.equal(m.text,'Respuesta');throw Error('timeout');}},rpc:async(name,a)=>{
  assert.equal(name,'gestlok_chat_wai_piloto_motor');
  if(a.p_accion==='control')return permit?{id:'p1',tester:'+5491100000003',vence_at:new Date(t+30000).toISOString()}:null;
  if(a.p_accion==='recibir'){if(!seen.has(a.p_evento)){seen.add(a.p_evento);received.push(a.p_texto);}return {ok:true};}
  if(a.p_accion==='tomar'){const j=job;job=null;return j;}
  if(a.p_accion==='resultado'){states.push(a.p_estado);return {ok:true};}
 }});
 const message=(remoteJid,id,text,fromMe=false,stamp=t)=>({key:{remoteJid,id,fromMe},message:{conversation:text},messageTimestamp:Math.floor(stamp/1000)});
 await pilot.tick('rev');await pilot.receive({type:'append',messages:[message(jid,'hist','Historia')]});
 await pilot.receive({type:'notify',messages:[message(other,'wrong','Otro'),message(jid,'me','Propio',true),message(jid,'old','Viejo',false,t-100000),message('123@lid','lid','No identificado'),message(jid,'yes','Hola'),message(jid,'yes','Hola')]});
 job={id:'j',jid,texto:'Respuesta'};await pilot.tick('rev');await pilot.tick('rev');
 assert.deepEqual(received,['Hola']);assert.equal(attempts,1);assert.deepEqual(states,['incierto']);
 job={id:'bad',jid:other,texto:'NO'};await pilot.tick('rev');assert.equal(attempts,1);
 permit=false;await pilot.tick('rev');await pilot.receive({type:'notify',messages:[message(jid,'after','No')]});await pilot.tick('rev');
 online=false;await pilot.tick('rev');assert.deepEqual(received,['Hola']);
});

test('identidades PN y LID de WhatsApp se verifican contra el único contacto autorizado; nunca se aceptan grupos ni LID desconocidos',async()=>{
 const t=Date.now(),accepted=[],sent=[],state=[];
 let job=null,allow=true;
 const realLid='99999999999@lid',wrongLid='88888888888@lid',conflictLid='77777777777@lid';
 const socket={signalRepository:{lidMapping:{
   getPNForLID:async j=>j===conflictLid?other:j===realLid?jid:null,
   getLIDForPN:async n=>n===jid?realLid:null
 }},sendMessage:async(j,m)=>{sent.push([j,m.text]);return {key:{id:'yes'}};}};
 const engine=pilotTransport({now:()=>t,active:()=>allow,socket,rpc:async(name,a)=>{
  if(a.p_accion==='control')return allow?{id:'p2',tester:'+5491100000003',vence_at:new Date(t+60000).toISOString()}:null;
  if(a.p_accion==='recibir'){accepted.push([a.p_evento,a.p_jid]);return {ok:true};}
  if(a.p_accion==='tomar'){const j=job;job=null;return j;}
  if(a.p_accion==='resultado'){state.push(a.p_estado);return {ok:true};}
 }});
 const msg=(remoteJid,id,remoteJidAlt)=>({key:{remoteJid,id,remoteJidAlt,fromMe:false},message:{conversation:'Hola'},messageTimestamp:Math.floor(t/1000)});
 await engine.tick('rev');
 await engine.receive({type:'notify',messages:[
 msg('123@g.us','group',jid),msg('123@broadcast','broadcast',jid),msg(wrongLid,'unknown'),msg(conflictLid,'conflict',jid),msg(other,'other',jid),
 msg(jid.replace('@',':4@'),'pn'),msg(realLid,'lid-alt',jid),msg(realLid,'lid-mapping')
 ]});
 job={id:'reply',jid,texto:'Hola de vuelta'};await engine.tick('rev');
 assert.deepEqual(accepted,[['pn',jid],['lid-alt',jid],['lid-mapping',jid]]);
 assert.deepEqual(sent,[[realLid,'Hola de vuelta']]);assert.deepEqual(state,['aceptado']);
 allow=false;engine.reset();await engine.receive({type:'notify',messages:[msg(realLid,'expired',jid)]});assert.equal(accepted.length,3);
});
test('un LID sin PN solo se acepta si el proveedor confirma el LID del número autorizado',async()=>{
 const t=Date.now(),received=[],lid='1234567890123@lid';
 const engine=pilotTransport({now:()=>t,active:()=>true,socket:{signalRepository:{lidMapping:{getPNForLID:async()=>null,getLIDForPN:async n=>n===jid?lid:null}}},rpc:async(_n,a)=>{
   if(a.p_accion==='control')return {id:'p3',tester:'+5491100000003',vence_at:new Date(t+60000).toISOString()};
   if(a.p_accion==='recibir'){received.push(a.p_jid);return {ok:true};}
   return null;
 }});
 await engine.tick('rev');
 const m=j=>({key:{remoteJid:j,id:j,fromMe:false},message:{conversation:'Hola'},messageTimestamp:Math.floor(t/1000)});
 await engine.receive({type:'notify',messages:[m('333333333333@lid'),m(lid)]});await engine.tick('rev');
 assert.deepEqual(received,[jid]);
});

test('recibe append reciente solo dentro del consentimiento y compara con la hora del servidor, incluso con reloj local atrasado',async()=>{
 const t=Date.now(),accepted=[],logs=[];
 const engine=pilotTransport({now:()=>t-1000000,active:()=>true,logger:m=>logs.push(m),socket:{signalRepository:{lidMapping:{getLIDForPN:async n=>n==='541100000003@s.whatsapp.net'?'123456@lid':null,getPNForLID:async()=>null}}},rpc:async(_name,a)=>{
   if(a.p_accion==='control')return {id:'p4',tester:'+5491100000003',creado_at:new Date(t-30000).toISOString(),vence_at:new Date(t+900000).toISOString(),hora_servidor:new Date(t).toISOString()};
   if(a.p_accion==='recibir'){accepted.push(a.p_evento);return {ok:true};}
   return null;
 }});
 const m=(remoteJid,id,stamp,message={conversation:'Hola'})=>({key:{remoteJid,id,fromMe:false},message,messageTimestamp:Math.floor(stamp/1000)});
 await engine.tick('rev');
 await engine.receive({type:'append',messages:[m(jid,'history',t-60000),m('123456@lid','queued',t-10000),m(other,'unauthorized',t-10000),m(jid,'ephemeral',t-10000,{ephemeralMessage:{message:{extendedTextMessage:{text:'Hola'}}}})]});
 await engine.tick('rev');
 assert.deepEqual(accepted,['queued','ephemeral']);
 assert.ok(logs.some(x=>x.includes('antigüedad')));
});

test('envío, recibo de entrega real y edición/eliminación requieren la clave del mensaje propio',async()=>{
 const t=Date.now(),calls=[],sent=[];
 let job={id:'s1',jid,texto:'Hola'},action=null,sentKeys=[],counter=0,engine;
 const socket={sendMessage:async(target,content,options)=>{
   sent.push([target,content]);const id=options.messageId;
   // Receipt may arrive BEFORE sendMessage resolves.
   await engine.receipt([{key:{remoteJid:target,id,fromMe:true},update:{status:3}}]);
   return {key:{id,remoteJid:target,fromMe:true}};
 }};
 engine=pilotTransport({now:()=>t,active:()=>true,newMessageId:()=>('WA'+(++counter)),socket,rpc:async(_name,a)=>{
  calls.push(a);
  if(a.p_accion==='control')return {id:'p5',tester:'+5491100000003',vence_at:new Date(t+60000).toISOString(),salientes:sentKeys};
  if(a.p_accion==='tomar'){const next=job;job=null;return next;}
  if(a.p_accion==='resultado'){sentKeys=[{wa_id:a.p_evento,ruta:a.p_jid}];return {ok:true};}
  if(a.p_accion==='tomar_accion'){const next=action;action=null;return next;}
  if(a.p_accion==='resultado_accion'){sentKeys[0].accion_id=a.p_evento;return {ok:true};}
  if(a.p_accion==='entrega')return {ok:true};
 }});
 await engine.tick('rev');
 assert.equal(calls.find(a=>a.p_accion==='resultado').p_evento,'WA1');
 await engine.receipt([{key:{id:'unrelated',remoteJid:jid,fromMe:true},update:{status:3}},{key:{id:'WA1',remoteJid:other,fromMe:true},update:{status:3}},{key:{id:'WA1',remoteJid:jid,fromMe:false},update:{status:3}}]);
 action={id:'s1',wa_id:'WA1',ruta:jid,tipo:'editar',texto:'Corregido'};await engine.tick('rev');
 assert.deepEqual(sent[1],[jid,{text:'Corregido',edit:{remoteJid:jid,id:'WA1',fromMe:true}}]);
 assert.deepEqual(calls.filter(a=>a.p_accion==='entrega').map(a=>a.p_evento),['WA1']);
 action={id:'s1',wa_id:'WA1',ruta:jid,tipo:'eliminar'};await engine.tick('rev');
 assert.deepEqual(sent[2],[jid,{delete:{remoteJid:jid,id:'WA1',fromMe:true}}]);
 action={id:'not-own',wa_id:'BAD',ruta:other,tipo:'eliminar'};await engine.tick('rev');assert.equal(sent.length,3);assert.equal(calls.at(-1).p_estado,'incierto');
});

test('agenda de WhatsApp solo sincroniza nombre guardado del contacto autorizado, no perfil ni libreta ajena',async()=>{
 const t=Date.now(),calls=[],targetLid='123456@lid';
 const socket={signalRepository:{lidMapping:{getLIDForPN:async n=>n===jid?targetLid:null}},resyncAppState:async(collections,initial)=>{assert.deepEqual(collections,['critical_unblock_low']);assert.equal(initial,false);}};
 const engine=pilotTransport({now:()=>t,active:()=>true,socket,rpc:async(_name,a)=>{
   if(a.p_accion==='control')return {id:'p6',tester:'+5491100000003',vence_at:new Date(t+60000).toISOString()};
   if(a.p_accion==='agenda'){calls.push(a);return {ok:true};}
 }});
 await engine.contacts([{id:jid,name:'Antes de consentir'}]);await engine.tick('rev');assert.equal(calls.length,0);
 await engine.contacts([{id:other,name:'No autorizado'},{id:jid,notify:'Nombre de perfil'},{id:jid,name:'Usuario',username:'Usuario'},{id:'999@g.us',phoneNumber:jid,name:'Grupo'},{id:other,phoneNumber:jid,name:'Contradictorio'},{id:targetLid,name:'Guardado en agenda'}]);
 await engine.tick('rev');assert.equal(calls.length,1);assert.equal(calls[0].p_jid,jid);assert.equal(calls[0].p_texto,'Guardado en agenda');
 await engine.contacts([{id:jid,name:'Guardado en agenda'}]);await engine.tick('rev');assert.equal(calls.length,1);
 await engine.contacts([{id:jid,name:'Nuevo nombre'}]);await engine.tick('rev');assert.equal(calls.length,2);assert.equal(calls[1].p_texto,'Nuevo nombre');
});

test('en reconexión sincroniza envíos del teléfono y pendientes posteriores al consentimiento, no ecos ni contactos ajenos',async()=>{
 const t=Date.now(),calls=[],grant={id:'p7',tester:'+5491100000003',creado_at:new Date(t-600000).toISOString(),vence_at:new Date(t+600000).toISOString(),hora_servidor:new Date(t).toISOString()};
 let queued=null,engine;
 const sock={sendMessage:async(_target,_content,options)=>({key:{id:options.messageId}})};
 engine=pilotTransport({initialGrant:grant,now:()=>t,active:()=>true,socket:sock,newMessageId:()=> 'WAI-SENT',rpc:async(_name,a)=>{
  if(a.p_accion==='control')return grant;
  if(a.p_accion==='tomar'){const j=queued;queued=null;return j;}
  if(a.p_accion==='recibir'||a.p_accion==='recibir_salida'){calls.push(a);return {ok:true};}
  return null;
 }});
 const msg=(id,to,fromMe,stamp=t)=>({key:{id,remoteJid:to,fromMe},message:{conversation:id},messageTimestamp:Math.floor(stamp/1000)});
 // Preflight grant permits the active contact's pending events before first control tick.
 await engine.receive({type:'append',messages:[msg('PHONE-ONE',jid,true,t-300000),msg('IN-PENDING',jid,false,t-300000),msg('PRE-CONSENT',jid,true,t-700000),msg('WRONG',other,true),msg('GROUP','123@g.us',true)]});
 await engine.tick('rev');assert.deepEqual(calls.map(a=>a.p_evento),['PHONE-ONE','IN-PENDING']);
 await engine.receive({type:'notify',messages:[msg('PHONE-ONE',jid,true)]});await engine.tick('rev');assert.equal(calls.length,2);
 queued={id:'pending',jid,texto:'Envío WAI'};await engine.tick('rev');
 await engine.receive({type:'append',messages:[msg('WAI-SENT',jid,true)]});await engine.tick('rev');assert.equal(calls.length,2);
});

test('un evento del contacto despierta el motor sin esperar el próximo heartbeat y drena la respuesta siguiente',async()=>{
 const t=Date.now(),jobs=[],sent=[],calls=[];
 let resolved;const completed=new Promise(r=>{resolved=r});
 const engine=pilotTransport({immediate:true,now:()=>t,active:()=>true,socket:{sendMessage:async(j,m)=>{sent.push(m.text);return {key:{id:'WA'+sent.length}};}},
  rpc:async(name,a)=>{
   calls.push(a.p_accion);
   if(a.p_accion==='control')return {id:'quick',tester:'+5491100000003',creado_at:new Date(t-5000).toISOString(),vence_at:new Date(t+60000).toISOString()};
   if(a.p_accion==='recibir'){jobs.push({id:'one',jid,texto:'Primera respuesta'});return {ok:true};}
   if(a.p_accion==='tomar')return jobs.shift()||null;
   if(a.p_accion==='resultado'){if(a.p_mensaje==='one')jobs.push({id:'two',jid,texto:'Segunda respuesta'});else resolved();return {ok:true};}
  }});
 await engine.tick('revision');
 await engine.receive({type:'notify',messages:[{key:{remoteJid:jid,id:'quick-message',fromMe:false},message:{conversation:'Hola'},messageTimestamp:Math.floor(t/1000)}]});
 // No external tick after receive; bounded wait detects regression rather than polling every 5s.
 await Promise.race([completed,new Promise((_,reject)=>setTimeout(()=>reject(Error('La respuesta quedó esperando el heartbeat')),500))]);
 assert.deepEqual(sent,['Primera respuesta','Segunda respuesta']);
 assert.ok(calls.includes('recibir'));
});

test('solo imagen ordinaria del contacto autorizado se descarga y guarda; duplicados y fallos son explícitos',async()=>{
 const t=Date.now(),downloads=[],uploads=[];
 const p=pilotTransport({active:()=>true,now:()=>t,socket:{},receiveImage:async(m)=>{downloads.push(m.key.id);if(m.key.id==='broken')throw Error('expired');return {mime:'image/png',base64:'AA=='}},rpc:async(name,a)=>{
  if(name==='gestlok_chat_wai_recibir_imagen'){uploads.push(a);return {ok:true}}
  if(a.p_accion==='control')return {id:'img',tester:'+5491100000003',creado_at:new Date(t-1000).toISOString(),vence_at:new Date(t+60000).toISOString()};
  return null;
 }});
 const m=(remoteJid,id,message,fromMe=false)=>({key:{remoteJid,id,fromMe},message,messageTimestamp:Math.floor(t/1000)});
 const ordinary={imageMessage:{mimetype:'image/png',caption:'Comprobante'}};
 await p.tick('rev');
 await p.receive({type:'notify',messages:[m(other,'wrong',ordinary),m(jid,'me',ordinary,true),m(jid,'view-once',{viewOnceMessage:{message:ordinary}}),m(jid,'ok',ordinary),m(jid,'ok',ordinary),m(jid,'broken',ordinary)]});
 await p.tick('rev');
 assert.deepEqual(downloads,['ok','broken']);assert.equal(uploads.length,2);
 assert.equal(uploads[0].p_texto,'Comprobante');assert.equal(uploads[0].p_base64,'AA==');
 assert.equal(uploads[1].p_base64,null);assert.equal(uploads[1].p_evento,'broken');
});

test('un envío demorado se informa sin repetir el mensaje ni cambiar su estado',async()=>{
 let t=Date.now(),job={id:'j',jid,texto:'Respuesta'},count=0;
 const logs=[],states=[];
 const p=pilotTransport({now:()=>t,active:()=>true,logger:m=>logs.push(m),socket:{sendMessage:async()=>{count++;t+=31000;return {key:{id:'wa1'}};}},rpc:async(_name,a)=>{
  if(a.p_accion==='control')return {id:'p1',tester:'+5491100000003',vence_at:new Date(t+120000).toISOString()};
  if(a.p_accion==='tomar'){const j=job;job=null;return j;}
  if(a.p_accion==='resultado'){states.push(a.p_estado);return {ok:true};}
  return null;
 }});
 await p.tick('rev');await p.tick('rev');
 assert.equal(count,1);assert.deepEqual(states,['aceptado']);assert.ok(logs.some(m=>m.includes('31 s')));
});

test('la espera no reservada despierta a los 4 segundos sin heartbeat ni reintento ambiguo',async()=>{
 let t=Date.now(),until=t+4000,timer=null,claims=0,sends=0,done;
 const completed=new Promise(r=>{done=r;});
 const engine=pilotTransport({immediate:true,now:()=>t,active:()=>true,
  setTimer:(fn,ms)=>{timer={fn,ms};return timer;},clearTimer:h=>{if(timer===h)timer=null;},
  socket:{sendMessage:async()=>{sends++;return {key:{id:'wa4'}};}},
  rpc:async(_name,a)=>{
   if(a.p_accion==='control')return {id:'p',tester:'+5491100000003',creado_at:new Date(t-5000).toISOString(),vence_at:new Date(t+60000).toISOString()};
   if(a.p_accion==='tomar'){
    assert.equal(a.p_texto,'espera_v1');
    if(claims)return null;
    if(t<until)return {espera_ms:until-t};
    claims++;return {id:'j',jid,texto:'Respuesta'};
   }
   if(a.p_accion==='resultado'){done();return {ok:true};}
   return null;
  }});
 await engine.tick('rev');
 assert.equal(sends,0);assert.equal(claims,0);assert.equal(timer.ms,4025);
 t=until;const cb=timer.fn;timer=null;cb();
 await Promise.race([completed,new Promise((_,reject)=>setTimeout(()=>reject(Error('No despertó al vencimiento')),500))]);
 assert.equal(claims,1);assert.equal(sends,1);
 await new Promise(r=>setImmediate(r));engine.reset();assert.equal(timer,null);
});
test('desvincular cancela el aviso de espera sin enviar',async()=>{
 const t=Date.now();let timer=null,cleared=false;
 const engine=pilotTransport({immediate:true,now:()=>t,active:()=>true,socket:{sendMessage:async()=>{throw Error('No debe enviar');}},
  setTimer:fn=>{timer=fn;return fn;},clearTimer:()=>{cleared=true;timer=null;},
  rpc:async(_name,a)=>a.p_accion==='control'?{id:'p',tester:'+5491100000003',creado_at:new Date(t-5000).toISOString(),vence_at:new Date(t+60000).toISOString()}:a.p_accion==='tomar'?{espera_ms:1000}:null});
 await engine.tick('rev');assert.equal(typeof timer,'function');engine.reset();assert.equal(timer,null);assert.equal(cleared,true);
});

test('un voto directo de carta no espera un mapeo remoto LID; el fallback aún funciona',async()=>{
 const t=Date.now(),lid='123456@lid',votes=[];let lookups=0,fallback=false;
 const options=[{id:'menu_mas',label:'Ver otras promociones / carta'},{id:'pedido',label:'Hacer un pedido'}];
 const hash=createHash('sha256').update(options[0].label).digest();
 const engine=pilotTransport({now:()=>t,active:()=>true,
  socket:{signalRepository:{lidMapping:{getLIDForPN:async()=>{lookups++;return lid;}}}},
  ownJids:()=>['12025550190@s.whatsapp.net'],pollStore:{get:async()=>({opciones:options,secret:Buffer.alloc(32).toString('base64')})},
  decryptVote:(_vote,{voterJid})=>{if(voterJid!==(fallback?lid:jid))throw Error('different route');return {selectedOptions:[hash]};},
  rpc:async(_name,a)=>{
   if(a.p_accion==='control')return {id:'p1',tester:'+5491100000003',creado_at:new Date(t-60000).toISOString(),vence_at:new Date(t+60000).toISOString()};
   if(a.p_accion==='voto'){votes.push(a.p_texto);return {ok:true};}
  }});
 const vote=id=>({type:'notify',messages:[{key:{remoteJid:jid,id,fromMe:false},messageTimestamp:Math.floor(t/1000),message:{pollUpdateMessage:{pollCreationMessageKey:{id:'poll1'},vote:{}}}}]});
 await engine.tick('rev');await engine.receive(vote('vote1'));await engine.tick('rev');assert.equal(lookups,0);assert.deepEqual(votes,['menu_mas']);
 fallback=true;await engine.receive(vote('vote2'));await engine.tick('rev');assert.ok(lookups>0);assert.deepEqual(votes,['menu_mas','menu_mas']);
});

test('refleja un mensaje del teléfono y la confirmación de entrega sin esperar otro heartbeat',async()=>{
 const t=Date.now(),seen=[];let pendingJob=null,phoneReceived,receiptReceived;
 const phoneDone=new Promise(r=>{phoneReceived=r}),receiptDone=new Promise(r=>{receiptReceived=r});
 const engine=pilotTransport({immediate:true,now:()=>t,active:()=>true,socket:{sendMessage:async()=>({key:{id:'WA-FAST'}})},rpc:async(_name,a)=>{
  if(a.p_accion==='control')return {id:'p',tester:'+5491100000003',creado_at:new Date(t-60000).toISOString(),vence_at:new Date(t+60000).toISOString()};
  if(a.p_accion==='recibir_salida'){seen.push(a.p_evento);phoneReceived();return {ok:true};}
  if(a.p_accion==='tomar'){const j=pendingJob;pendingJob=null;return j;}
  if(a.p_accion==='resultado')return {ok:true};
  if(a.p_accion==='entrega'){seen.push(a.p_evento);receiptReceived();return {ok:true};}
 }});
 await engine.tick('rev');
 await engine.receive({type:'notify',messages:[{key:{remoteJid:jid,id:'PHONE-FAST',fromMe:true},message:{conversation:'Texto desde el teléfono'},messageTimestamp:Math.floor(t/1000)}]});
 await Promise.race([phoneDone,new Promise((_,rej)=>setTimeout(()=>rej(Error('El teléfono esperó el heartbeat')),500))]);
 while(!engine.idle())await new Promise(r=>setImmediate(r));
 pendingJob={id:'m',jid,texto:'Manual'};await engine.tick('rev');
 while(!engine.idle())await new Promise(r=>setImmediate(r));
 await engine.receipt([{key:{id:'WA-FAST',remoteJid:jid,fromMe:true},update:{status:3}}]);
 await Promise.race([receiptDone,new Promise((_,rej)=>setTimeout(()=>rej(Error('La confirmación esperó el heartbeat')),500))]);
 assert.deepEqual(seen,['PHONE-FAST','WA-FAST']);
});

test('un envío sin respuesta libera la cola y nunca se reintenta ni cambia por una respuesta tardía',async()=>{
 const t=Date.now(),jobs=[{id:'stuck',jid,texto:'Primero'},{id:'next',jid,texto:'Segundo'}];
 const sends=[],states=[],signals=[];let late;
 const p=pilotTransport({active:()=>true,sendTimeoutMs:20,monitor:m=>signals.push(m),
  socket:{sendMessage:async(_target,content)=>{
   sends.push(content.text);
   if(content.text==='Primero')return new Promise(resolve=>{late=resolve;});
   return {key:{id:'wa-next'}};
  }},
  rpc:async(_name,a)=>{
   if(a.p_accion==='control')return {id:'p',tester:'+5491100000003',vence_at:new Date(t+60000).toISOString()};
   if(a.p_accion==='tomar')return jobs.shift()??null;
   if(a.p_accion==='resultado'){states.push([a.p_mensaje,a.p_estado,a.p_evento??null]);return {ok:true};}
   return null;
  }
 });
 await p.tick('rev');
 assert.deepEqual(states,[['stuck','incierto',null]]);
 assert.equal(p.idle(),true);
 await p.tick('rev');
 assert.deepEqual(states,[['stuck','incierto',null],['next','aceptado','wa-next']]);
 late({key:{id:'wa-late'}});
 await new Promise(resolve=>setImmediate(resolve));
 await p.tick('rev');
 assert.deepEqual(sends,['Primero','Segundo']);
 assert.equal(states.length,2);
 assert.ok(signals.includes('whatsapp_send_slow'));
});


test('una invitación registra su clave antes de enviar y una respuesta tardía confirma sin reenvío',async()=>{
 const t=Date.now(),calls=[],sends=[];let pending={id:'invite',jid,texto:'Invitación ficticia',canal_invitacion:true},late;
 const engine=pilotTransport({active:()=>true,newMessageId:()=>'WA-PREPARED',sendTimeoutMs:10,
  socket:{sendMessage:async(target,content,options)=>{sends.push([target,content.text,options.messageId]);assert.ok(calls.some(x=>x.p_accion==='preparar_invitacion'));return new Promise(resolve=>{late=resolve;});}},
  rpc:async(_n,a)=>{calls.push(a);if(a.p_accion==='control')return {id:'p',tester:'+5491100000003',vence_at:new Date(t+60000).toISOString(),confirmaciones_invitacion_v1:true};
   if(a.p_accion==='tomar'){const j=pending;pending=null;return j;}
   if(['preparar_invitacion','resultado','confirmar_invitacion','entrega'].includes(a.p_accion))return {ok:true};
   return null;
  }});
 await engine.tick('rev');
 assert.equal(calls.find(x=>x.p_accion==='resultado').p_estado,'incierto');
 late({key:{id:'WA-PREPARED'}});await new Promise(r=>setImmediate(r));
 await engine.tick('rev');
 const result=calls.find(x=>x.p_accion==='confirmar_invitacion');
 assert.deepEqual([result.p_mensaje,result.p_evento,result.p_jid],['invite','WA-PREPARED',jid]);
 assert.equal(sends.length,1);
 await engine.receipt([{key:{id:'WA-PREPARED',remoteJid:jid,fromMe:true},update:{status:3}}]);
 await engine.tick('rev');assert.ok(calls.some(x=>x.p_accion==='entrega'&&x.p_evento==='WA-PREPARED'));
});

test('la confirmación tras reconexión exige ID registrado y recibo del mismo contacto',async()=>{
 const t=Date.now(),calls=[];
 const engine=pilotTransport({active:()=>true,socket:{sendMessage:async()=>assert.fail('No se reenvía')},
  rpc:async(_n,a)=>{calls.push(a);if(a.p_accion==='control')return {id:'p',tester:'+5491100000003',vence_at:new Date(t+60000).toISOString(),salientes:[{wa_id:'WA-DURABLE',ruta:jid,invitacion_prevista:true}]};
   if(a.p_accion==='entrega')return {ok:true};return null;}});
 await engine.tick('rev');
 await engine.receipt([{key:{id:'WA-DURABLE',remoteJid:other,fromMe:true},update:{status:3}},{key:{id:'WA-UNKNOWN',remoteJid:jid,fromMe:true},update:{status:3}},{key:{id:'WA-DURABLE',remoteJid:jid,fromMe:true},update:{status:2}}]);
 await engine.tick('rev');assert.equal(calls.filter(a=>a.p_accion==='entrega').length,0);
 await engine.receive({type:'notify',messages:[{key:{id:'WA-DURABLE',remoteJid:jid,fromMe:true},status:3,message:{conversation:'Invitación ficticia'},messageTimestamp:Math.floor(t/1000)}]});
 await engine.tick('rev');
 assert.deepEqual(calls.filter(a=>a.p_accion==='entrega').map(a=>a.p_evento),['WA-DURABLE']);
 assert.equal(calls.filter(a=>a.p_accion==='recibir_salida').length,0);
});

test('una invitación sin registro previo exitoso no se envía',async()=>{
 const t=Date.now();let job={id:'invite',jid,texto:'Ficticio',canal_invitacion:true};
 const engine=pilotTransport({active:()=>true,newMessageId:()=>'WA-NOT-REGISTERED',socket:{sendMessage:async()=>assert.fail('Sin registro no se envía')},
  rpc:async(_n,a)=>{if(a.p_accion==='control')return {id:'p',tester:'+5491100000003',vence_at:new Date(t+60000).toISOString(),confirmaciones_invitacion_v1:true};
   if(a.p_accion==='tomar'){const j=job;job=null;return j;}
   if(a.p_accion==='preparar_invitacion')return {ok:false};
   if(a.p_accion==='resultado'){assert.equal(a.p_estado,'incierto');return {ok:true};}return null;}});
 await engine.tick('rev');assert.equal(job,null);
});

test('el recibo exacto sobrevive si WhatsApp entrega pero la llamada de envío falla',async()=>{
 const t=Date.now(),calls=[];let job={id:'invite',jid,texto:'Ficticio',canal_invitacion:true},engine;
 engine=pilotTransport({active:()=>true,newMessageId:()=>'WA-RECEIPT-FIRST',socket:{sendMessage:async()=>{await engine.receipt([{key:{id:'WA-RECEIPT-FIRST',remoteJid:jid,fromMe:true},update:{status:3}}]);return null;}},
 rpc:async(_n,a)=>{calls.push(a);if(a.p_accion==='control')return {id:'p',tester:'+5491100000003',vence_at:new Date(t+60000).toISOString(),confirmaciones_invitacion_v1:true};
 if(a.p_accion==='tomar'){const j=job;job=null;return j;}if(['preparar_invitacion','resultado','entrega'].includes(a.p_accion))return {ok:true};return null;}});
 await engine.tick('rev');assert.equal(calls.find(a=>a.p_accion==='resultado').p_estado,'incierto');
 await engine.tick('rev');assert.ok(calls.some(a=>a.p_accion==='entrega'&&a.p_evento==='WA-RECEIPT-FIRST'));
});

test('WAI ligero no descarga adjuntos, no registra encuestas y conserva aviso humano',async()=>{
 const t=Date.now(),calls=[],inputs=[];let downloads=0;
 const p=pilotTransport({lightweight:true,active:()=>true,now:()=>t,socket:{},receiveImage:async()=>{downloads++;throw Error('No debe descargar');},rpc:async(name,a)=>{
   calls.push(name+':'+a.p_accion);
   if(a.p_accion==='control')return {id:'lite',tester:'+5491100000003',creado_at:new Date(t-1000).toISOString(),vence_at:new Date(t+60000).toISOString()};
   if(a.p_accion==='recibir'){inputs.push(a.p_texto);return {ok:true};}
   return null;
 }});
 await p.tick('rev');
 const m=(id,message)=>({key:{remoteJid:jid,id,fromMe:false},message,messageTimestamp:Math.floor(t/1000)});
 await p.receive({type:'notify',messages:[m('l-img',{imageMessage:{caption:'Comprobante'}}),m('l-audio',{audioMessage:{}}),m('l-text',{conversation:'Hola'})]});
 await p.tick('rev');
 assert.equal(downloads,0);
 assert.deepEqual(inputs,['[Adjunto recibido en WhatsApp] Comprobante','[Adjunto recibido en WhatsApp]','Hola']);
 assert.ok(!calls.some(c=>c.includes('recibir_imagen')||c.endsWith(':voto')||c.endsWith(':agenda')));
});
