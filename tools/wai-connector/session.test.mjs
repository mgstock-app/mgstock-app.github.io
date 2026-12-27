import test from 'node:test';
import assert from 'node:assert/strict';
import {createSession,createPairingVersion} from './session.mjs';
function fixture(number='+5491100000001',id='a'){
 let rev='initial',order='reconectar',enabled=true,t=1000,handler,fail=false;
 const reports=[],actions=[];
 const s=createSession({id,number,now:()=>t,exchange:async p=>{
   reports.push(p);if(fail)throw Error('offline');
   return {habilitada:enabled,revision:rev,orden:order,numero:number};
 },transport:async({reset,onEvent})=>{
   actions.push(['start',reset]);handler=onEvent;
   return {close:async()=>actions.push(['close'])};
 }});
 return {s,reports,actions,event:e=>handler(e),advance:x=>t+=x,command:(r,o)=>{rev=r;order=o;},disable:()=>enabled=false,net:v=>fail=v};
}
test('cada sesión recupera cortes sin pedir QR al usuario; otro comercio sigue en línea',async()=>{
 const a=fixture(),b=fixture('+5491100000002','b');
 await Promise.all([a.s.tick(),b.s.tick()]);
 a.event({type:'open',number:'+541100000001'});b.event({type:'open',number:'+5491100000002'});
 await Promise.all([a.s.tick(),b.s.tick()]);
 assert.equal(a.reports.at(-1).p_estado,'conectado');
 assert.equal(b.reports.at(-1).p_estado,'conectado');
 a.event({type:'close',retryable:true});
 await a.s.tick();assert.deepEqual(a.actions,[['start',false],['close']]);
 a.advance(2000);await a.s.tick();
 assert.deepEqual(a.actions,[['start',false],['close'],['start',false]]);
 assert.equal(b.s.state(),'conectado');
 a.event({type:'open',number:'+5491100000001'});await a.s.tick();
 assert.equal(a.reports.at(-1).p_estado,'conectado');
});
test('QR real de transporte temporal, rotación dirigida, nunca aceptar teléfono distinto',async()=>{
 const a=fixture();
 await a.s.tick();a.event({type:'qr',qr:'fake-transport-qr-1234567890'});await a.s.tick();
 assert.match(a.reports.at(-1).p_qr,/fake-transport/);
 a.advance(41000);await a.s.tick();assert.equal(a.reports.at(-1).p_qr,null);assert.equal(a.reports.at(-1).p_estado,'desconectado');
 a.command('new','qr');await a.s.tick();assert.deepEqual(a.actions.at(-1),['start',true]);
 a.event({type:'open',number:'+5491100000002'});await a.s.tick();
 assert.equal(a.s.state(),'desconectado');assert.equal(a.reports.at(-1).p_numero,null);
});
test('deshabilitar, perder control o revocar autenticación no deja sesión activa',async()=>{
 const a=fixture();await a.s.tick();a.event({type:'open',number:'+5491100000001'});
 a.net(true);await a.s.tick();assert.equal(a.s.state(),'sin_senal');assert.deepEqual(a.actions.at(-1),['close']);
 a.net(false);await a.s.tick();a.event({type:'close',retryable:false,loggedOut:true});a.advance(600000);await a.s.tick();assert.equal(a.s.state(),'desconectado');
 a.command('recover','reconectar');await a.s.tick();a.event({type:'open',number:'+5491100000001'});
 a.disable();await a.s.tick();assert.equal(a.s.state(),'sin_senal');assert.deepEqual(a.actions.at(-1),['close']);
});
test('reiniciar el proceso no descarta credenciales aunque haya una orden QR anterior',async()=>{
 const a=fixture();a.command('old','qr');await a.s.tick();assert.deepEqual(a.actions,[['start',false]]);
});
test('revinculación explícita reemplaza únicamente la sesión solicitada aunque figure conectada',async()=>{
 const a=fixture(),b=fixture('+5491100000002','b');
 await a.s.tick();await b.s.tick();a.event({type:'open',number:'+5491100000001'});b.event({type:'open',number:'+5491100000002'});
 a.command('forced','qr_forzado');await a.s.tick();
 assert.deepEqual(a.actions,[['start',false],['close'],['start',true]]);
 assert.equal(b.s.state(),'conectado');
 const restarted=fixture();restarted.command('forced','qr_forzado');await restarted.s.tick();assert.deepEqual(restarted.actions,[['start',true]]);
});
test('una señal local no mantiene el estado conectado si el transporte no responde',async()=>{
 let handler,healthy=true;
 const reports=[];
 const s=createSession({id:'probe',number:'+5491100000001',transport:async({onEvent})=>{handler=onEvent;return {verify:async()=>healthy,close:async()=>{}}},exchange:async r=>{reports.push(r);return {habilitada:true,revision:'r',orden:'reconectar',numero:'+5491100000001'}}});
 await s.tick();handler({type:'open',number:'+5491100000001'});await s.tick();assert.equal(reports.at(-1).p_estado,'conectado');
 healthy=false;await s.tick();assert.equal(reports.at(-1).p_estado,'desconectado');assert.equal(s.state(),'conectado');
 healthy=true;await s.tick();assert.equal(reports.at(-1).p_estado,'conectado');
 healthy=false;await s.tick();await s.tick();assert.equal(reports.at(-1).p_estado,'desconectado');assert.equal(s.state(),'desconectado');
});

test('carga simulada: diez sesiones, 60 ciclos, caída parcial y reconexión aislada',async()=>{
 const sessions=Array.from({length:10},(_,i)=>({number:'+54911000000'+String(i+10),...fixture('+54911000000'+String(i+10),'sesion-'+i)}));
 const tick=()=>Promise.all(sessions.map(v=>v.s.tick()));
 await tick();
 sessions.forEach(v=>v.event({type:'open',number:v.number}));
 await tick();
 for(let i=0;i<60;i++){
  if(i===10){
   sessions[1].event({type:'close',retryable:true});
   sessions[3].net(true);
   sessions[5].event({type:'close',retryable:false,loggedOut:true});
  }
  if(i===12){sessions[3].net(false);}
  sessions.forEach(v=>v.advance(1000));
  await tick();
  if(i===12){sessions[1].event({type:'open',number:sessions[1].number});sessions[3].event({type:'open',number:sessions[3].number});}
  for(const j of [0,2,4,6,7,8,9]){
   assert.equal(sessions[j].s.state(),'conectado');
   assert.equal(sessions[j].actions.length,1);
   assert.equal(sessions[j].reports.at(-1).p_id,'sesion-'+j);
   assert.equal(sessions[j].reports.at(-1).p_numero,sessions[j].number);
  }
 }
 assert.equal(sessions[1].s.state(),'conectado');
 assert.equal(sessions[3].s.state(),'conectado');
 assert.equal(sessions[5].s.state(),'desconectado');
 assert.equal(sessions[5].actions.filter(v=>v[0]==='start').length,1);
 await Promise.all(sessions.map(v=>v.s.close()));
});

test('QR y apertura confirmada se publican por evento, aunque no llegue otro heartbeat',async()=>{
 const reports=[];let onEvent,verificaciones=0,resolve;
 const s=createSession({id:'quick-qr',number:'+5491100000001',immediate:true,exchange:async p=>{
  reports.push(p);resolve?.();return {habilitada:true,numero:'+5491100000001',revision:'r',orden:'reconectar'};
 },transport:async opts=>{onEvent=opts.onEvent;return {verify:async()=>{verificaciones++;return true;},close:async()=>{}};}});
 await s.tick();
 const qr=new Promise(r=>{resolve=r;});onEvent({type:'qr',qr:'fake-transport-qr-1234567890'});await qr;await new Promise(r=>setImmediate(r));
 assert.equal(reports.at(-1).p_estado,'qr');assert.match(reports.at(-1).p_qr,/fake-transport/);
 const opened=new Promise(r=>{resolve=r;});onEvent({type:'open',number:'+5491100000001'});await opened;await new Promise(r=>setImmediate(r));
 assert.equal(reports.at(-1).p_estado,'conectado');assert.equal(verificaciones,1);await s.close();
});
test('un envío lento no bloquea la señal verificada de la línea',async()=>{
 let event,finish,pilots=0;const reports=[];
 const slow=new Promise(r=>{finish=r});
 const s=createSession({id:'slow-send',number:'+5491100000001',exchange:async p=>{reports.push(p);return {habilitada:true,numero:'+5491100000001',revision:'r',orden:'reconectar'};},transport:async o=>{event=o.onEvent;return {verify:async()=>true,close:async()=>{},pilotTick:async()=>{pilots++;await slow;}};}});
 await s.tick();event({type:'open',number:'+5491100000001'});await s.tick();await s.tick();
 assert.equal(reports.length,3);assert.equal(reports.at(-1).p_estado,'conectado');assert.equal(pilots,1);finish();await s.close();
});

test('la cesión espera el cierre iniciado por WhatsApp y el guardado de sesión',async()=>{
 const number='+5491100000001';
 let notify;
 let closed=0;
 const saved=Promise.withResolvers();
 const session=createSession({
  id:'handoff',number,
  exchange:async()=>({habilitada:true,numero:number,revision:'r',orden:'reconectar'}),
  transport:async({onEvent})=>{
   notify=onEvent;
   return {close:async()=>{closed++;await saved.promise;}};
  }
 });
 await session.tick();
 notify({type:'close',retryable:true});
 const released=session.close().then(()=>true);
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(closed,1);
 assert.equal(await Promise.race([released,Promise.resolve(false)]),false);
 saved.resolve();
 assert.equal(await released,true);
});

test('la cesión espera un transporte que todavía se está abriendo',async()=>{
 const number='+5491100000001';
 const opening=Promise.withResolvers();
 const started=Promise.withResolvers();
 let closed=0;
 const session=createSession({
  id:'opening',number,immediate:true,
  exchange:async()=>({habilitada:true,numero:number,revision:'r',orden:'reconectar'}),
  transport:async()=>{started.resolve();return opening.promise;}
 });
 const tick=session.tick();
 await started.promise;
 const released=session.close().then(()=>closed);
 opening.resolve({close:async()=>{closed++;}});
 assert.equal(await released,1);
 await tick;
});

test('la actualización espera QR y operaciones en curso, pausa nuevas consultas y conserva el cierre normal',async()=>{
 let event,busy=false,paused=false,closed=false,calls=0;
 const number='+5491100000001';
 const s=createSession({id:'updater',number,exchange:async()=>{calls++;return {habilitada:true,numero:number,revision:'r',orden:'reconectar'};},transport:async o=>{event=o.onEvent;return {idle:()=>!busy,pauseForUpdate:()=>{paused=true;},close:async()=>{closed=true;}};}});
 await s.tick();event({type:'qr',qr:'fake-transport-qr-1234567890'});assert.equal(s.idle(),false);
 event({type:'open',number});busy=true;assert.equal(s.idle(),false);
 busy=false;assert.equal(s.idle(),true);s.pauseForUpdate();await s.tick();
 assert.equal(paused,true);assert.equal(calls,1);
 await s.close();assert.equal(closed,true);
});

test('después del QR y restartRequired abre otro socket con credenciales guardadas y confirma sin otra orden',async()=>{
 const reports=[],starts=[];
 let event,finishSave;
 const saved=new Promise(resolve=>{finishSave=resolve;});
 const number='+5491100000001';
 const s=createSession({id:'qr-pair',number,immediate:true,exchange:async p=>{reports.push(p);return {habilitada:true,numero:number,revision:'r',orden:'reconectar'};},transport:async({reset,onEvent})=>{
  const first=starts.length===0;starts.push(reset);event=onEvent;
  return {close:async()=>{if(first)await saved;},verify:async()=>true};
 }});
 await s.tick();
 event({type:'qr',qr:'fake-transport-qr-1234567890'});
 await new Promise(resolve=>setImmediate(resolve));
 event({type:'close',retryable:true,restartRequired:true});
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(s.state(),'reconectando');assert.equal(reports.at(-1).p_estado,'reconectando');
 assert.deepEqual(starts,[false],'esperar persistencia antes de abrir otro socket');
 finishSave();
 await new Promise(resolve=>setImmediate(resolve));
 assert.deepEqual(starts,[false,false],'reabre sin forzar nuevo QR ni resetear credenciales');
 event({type:'open',number});await new Promise(resolve=>setImmediate(resolve));
 assert.equal(reports.at(-1).p_estado,'conectado');
 assert.equal(reports.at(-1).p_numero,number);
 await s.close();
});

test('consulta de versión de emparejamiento es única, valida la respuesta y usa caché',async()=>{
 let calls=0,t=0;const get=createPairingVersion({lookup:async()=>{calls++;return {isLatest:true,version:[2,3000,1054953954]};},now:()=>t,ttl:1000});
 const [a,b]=await Promise.all([get(),get()]);assert.deepEqual(a,[2,3000,1054953954]);assert.deepEqual(a,b);assert.equal(calls,1);
 t=999;await get();assert.equal(calls,1);t=1000;await get();assert.equal(calls,2);
});
test('si la versión no se puede verificar usa el valor incluido de Baileys, no inventa versiones',async()=>{
 for(const result of [null,{isLatest:false,version:[2,3000,1054953954]},{isLatest:true,version:[2,3000,-1]},{isLatest:true,version:[3,1,1054953954]}]){
  const get=createPairingVersion({lookup:async()=>result});assert.equal(await get(),null);
 }
 let aborted=false;const get=createPairingVersion({timeout:5,lookup:({signal})=>new Promise(()=>{signal.addEventListener('abort',()=>{aborted=true;});})});
 assert.equal(await get(),null);assert.equal(aborted,true);
});

test('la consulta de compatibilidad solo se solicita al pedir explícitamente QR',async()=>{
 let revision='initial',orden='reconectar';const requests=[];
 const s=createSession({id:'a',number:'+5491100000001',exchange:async()=>({habilitada:true,revision,orden,numero:'+5491100000001'}),transport:async({pairingRequested})=>{requests.push(pairingRequested);return{close:async()=>{}};}});
 await s.tick();assert.deepEqual(requests,[false]);
 revision='new';orden='qr';await s.tick();assert.deepEqual(requests,[false,true]);
 revision='force';orden='qr_forzado';await s.tick();assert.deepEqual(requests,[false,true,true]);
});

test('un cierre no transitorio (reemplazo, sesión dañada, código desconocido) se reintenta solo, sin QR ni botón',async()=>{
 const a=fixture(),b=fixture('+5491100000002','b');
 await Promise.all([a.s.tick(),b.s.tick()]);
 a.event({type:'open',number:'+5491100000001'});b.event({type:'open',number:'+5491100000002'});
 await Promise.all([a.s.tick(),b.s.tick()]);
 // Incidente del 05/12: los dos locales quedaron «desconectado» hasta tocar «reconectar».
 a.event({type:'close',retryable:false});b.event({type:'close',retryable:false});
 await Promise.all([a.s.tick(),b.s.tick()]);assert.equal(a.s.state(),'desconectado');
 a.advance(29000);b.advance(29000);await Promise.all([a.s.tick(),b.s.tick()]);
 assert.deepEqual(a.actions,[['start',false],['close']]);
 a.advance(1000);b.advance(1000);await Promise.all([a.s.tick(),b.s.tick()]);
 assert.deepEqual(a.actions,[['start',false],['close'],['start',false]]);assert.deepEqual(b.actions.at(-1),['start',false]);
 a.event({type:'open',number:'+5491100000001'});await a.s.tick();assert.equal(a.reports.at(-1).p_estado,'conectado');
 // Si vuelve a fallar sin abrir, espera más (1 min) y sigue sin pedir QR.
 b.event({type:'close',retryable:false});await b.s.tick();
 b.advance(59000);await b.s.tick();assert.equal(b.actions.filter(x=>x[0]==='start').length,2);
 b.advance(1000);await b.s.tick();assert.deepEqual(b.actions.at(-1),['start',false]);
 // Autenticación revocada en el teléfono: no reintenta ni genera QR por su cuenta.
 const c=fixture('+5491100000003','c');await c.s.tick();c.event({type:'open',number:'+5491100000003'});await c.s.tick();
 c.event({type:'close',retryable:false,loggedOut:true});c.advance(3600000);await c.s.tick();
 assert.equal(c.s.state(),'desconectado');assert.equal(c.actions.filter(x=>x[0]==='start').length,1);
});

test('aperturas fugaces no reinician el contador de reconexión ni piden QR',async()=>{
 const a=fixture();await a.s.tick();a.event({type:'open',number:'+5491100000001'});await a.s.tick();
 a.event({type:'close',retryable:true});a.advance(2000);await a.s.tick();assert.equal(a.actions.filter(x=>x[0]==='start').length,2);
 a.event({type:'open',number:'+5491100000001'});await a.s.tick();a.event({type:'close',retryable:true});a.advance(2000);await a.s.tick();assert.equal(a.actions.filter(x=>x[0]==='start').length,2);
 a.advance(2000);await a.s.tick();assert.equal(a.actions.filter(x=>x[0]==='start').length,3);assert.ok(a.actions.filter(x=>x[0]==='start').every(x=>x[1]===false));
});
