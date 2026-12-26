import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const src=readFileSync('public/chat/wai/wai.js','utf8');
test('QA: ante empate se ve primero el mensaje entrante y se conserva el orden de las respuestas',()=>{
 const env={};vm.createContext(env);
 vm.runInContext(src.slice(src.indexOf('function orderedMessages('),src.indexOf('function renderThread(')),env);
 const m=[{id:'a',fecha:'1',direccion:'salida'},{id:'b',fecha:'1',direccion:'entrada'},{id:'c',fecha:'1',direccion:'salida'},{id:'d',fecha:'2',direccion:'entrada'}];
 assert.equal(Array.from(env.orderedMessages(m),x=>x.id).join(','),'b,a,c,d');
 assert.equal(m[0].id,'a');
});
test('QA: avisos bloqueados no indican ON, incluso con preferencia guardada',()=>{
 let enabled=true;
 const btn={textContent:'',setAttribute(k,v){this[k]=v;}};
 const env={orderAlertButton:btn,orderAlertsEnabled:()=>enabled,Notification:{permission:'denied'}};
 vm.createContext(env);vm.runInContext(src.slice(src.indexOf('function updateOrderAlertButton('),src.indexOf('async function toggleOrderAlerts(')),env);
 env.updateOrderAlertButton();assert.match(btn.textContent,/bloqueados/);assert.equal(btn['aria-pressed'],'false');
 env.Notification.permission='granted';env.updateOrderAlertButton();assert.match(btn.textContent,/Avisos ON/);assert.equal(btn['aria-pressed'],'true');
 enabled=false;env.updateOrderAlertButton();assert.match(btn.textContent,/Activar avisos/);
});

test('QA: la bandeja reduce la frecuencia inactiva y acelera ante cambios o respuestas inciertas',()=>{
 const pendingUnknown=new Map();
 const env={lastInboxChange:1000,pendingUnknown};
 vm.createContext(env);
 vm.runInContext(src.slice(src.indexOf('function inboxPollDelay('),src.indexOf('function refresh(withConnection')),env);
 assert.equal(env.inboxPollDelay(30999,true),3000);
 assert.equal(env.inboxPollDelay(31000,true),15000);
 pendingUnknown.set('hilo','evento');
 assert.equal(env.inboxPollDelay(31000,true),1500);
 assert.equal(env.inboxPollDelay(31000,false),30000);
});
