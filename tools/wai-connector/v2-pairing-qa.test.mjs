import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {pairOnceQa} from './v2-pairing-qa.mjs';
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0'),now=1700000000000;
const scope={sucursal:id(1),linea:id(2),equipo:id(3),instancia:id(4)},assignment={number:'12025550111'};
function fixtures({allow=true,wrong=false}={}){
 let calls=[],sockets=0,qr=[],provisioned=0,closed=0;const auth={state:{creds:{registered:false}},saveCreds:async()=>{},flush:async()=>{},close:async()=>{closed++;}};
 const options={assignment,scope,auth,deadline:now+300000,now:()=>now,timeoutMs:100,
 authority:{pair:async(_,action,data)=>{calls.push(action);if(action==='solicitar')return allow?{estado:'autorizado',orden:id(9),vence_ms:now+120000,numero:assignment.number}:null;if(action==='confirmar'){assert.equal(data.numero,assignment.number);return {estado:'confirmado'};}return {estado:'cancelado'};},stop:()=>{}},
 openSocket:async()=>{
  sockets++;const ev=new EventEmitter(),ws={isOpen:true};
  const socket={ev,ws,user:{id:(wrong?'12025550222':assignment.number)+'@s.whatsapp.net'},query:async()=>({tag:'iq',attrs:{type:'result'}}),end:()=>{ws.isOpen=false;}};
  setImmediate(()=>{ev.emit('connection.update',{qr:'SYNTHETIC_QR_NOT_REAL'});auth.state.creds.registered=true;ev.emit('creds.update',{});ev.emit('connection.update',{connection:'open'});});
  return socket;
 },onQr:x=>qr.push(x),provision:async()=>{provisioned++;}};
 return {options,stats:()=>({calls,sockets,qr,provisioned,closed})};
}
test('no grant means no socket/QR, exact pairing local only two server requests and no business handler',async()=>{
 const denied=fixtures({allow:false});assert.equal((await pairOnceQa(denied.options)).estado,'denegado');
 assert.deepEqual(denied.stats().calls,['solicitar']);assert.equal(denied.stats().sockets,0);
 const f=fixtures();assert.equal((await pairOnceQa(f.options)).estado,'vinculado_no_activo');
 assert.deepEqual(f.stats().calls,['solicitar','confirmar']);assert.equal(f.stats().qr.length,1);assert.equal(f.stats().provisioned,1);assert.equal(f.stats().closed,1);
});
test('wrong account closes and cancels without provisioning',async()=>{
 const f=fixtures({wrong:true});assert.equal((await pairOnceQa(f.options)).estado,'número_incorrecto');
 assert.deepEqual(f.stats().calls,['solicitar','cancelar']);assert.equal(f.stats().provisioned,0);assert.equal(f.stats().closed,1);
});
