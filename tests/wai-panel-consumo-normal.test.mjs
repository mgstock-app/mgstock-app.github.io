import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const src=readFileSync('public/chat/wai/wai.js','utf8');
const segment=(a,b)=>src.slice(src.indexOf(a),src.indexOf(b,src.indexOf(a)+1));
const ctx={};vm.createContext(ctx);
vm.runInContext(segment('function isExplicitPanelPause(', 'let diagnosticCursor=null,'),ctx);
const disconnected=[{habilitada:true,estado:'desconectado'}],connected=[{habilitada:true,estado:'conectado'}];
function count5min(rows,known,paused,visible=true,alerts=false){
 const count={connection:0,inbox:0};let lastC=0,lastI=0;
 for(let t=500;t<=300000;t+=500){
   const plan=ctx.operatorPollPlan(t,visible,alerts,'',rows,known,paused,t<30000?3000:15000,false);
   if(plan.connection!==null&&t-lastC>=plan.connection){count.connection++;lastC=t;}
   if(plan.inbox!==null&&t-lastI>=plan.inbox){count.inbox++;lastI=t;}
 }
 return count;
}
test('normal panel: zero polling when explicitly paused or hidden without alerts',()=>{
 assert.equal(ctx.isExplicitPanelPause({piloto_disponible:false},false,[]),true);
 for(const row of [{habilitada:false},{habilitada:true,estado:'pausado'},{piloto_pausado:true}])assert.equal(ctx.isExplicitPanelPause({},true,[row]),true);
 assert.equal(ctx.isExplicitPanelPause({},true,disconnected),false);
 assert.deepEqual(count5min(disconnected,true,true),{connection:0,inbox:0});
 assert.deepEqual(count5min(connected,true,false,false,false),{connection:0,inbox:0});
});
test('normal panel: 10 connection checks, 5 inbox reads in five idle minutes disconnected, active connection retains original fast flow',()=>{
 assert.deepEqual(count5min(disconnected,true,false),{connection:10,inbox:5});
 assert.deepEqual(count5min(connected,true,false),{connection:20,inbox:27});
 assert.equal(ctx.operatorPollPlan(100,true,false,'conexion',disconnected,true,false,3000,false).connection,1000);
 assert.equal(ctx.operatorPollPlan(100,true,false,'',[{habilitada:true,estado:'qr'}],true,false,3000,false).connection,1000);
 assert.equal(ctx.operatorPollPlan(100,true,false,'',disconnected,true,false,1500,true).inbox,1500);
 assert.doesNotMatch(src,/refreshConnection\(\)\.then\(autoEnrollLocalPC\)/);
 assert.match(src,/if\(pilotActive\(\)\|\|panelHardPaused\(\)\)return;/);
 assert.match(src,/localEnrollmentAttempted===generation/);
});
test('normal panel: lazy private image on click, concurrent requests deduped and cache reused',async()=>{
 let resolve,viewers=0;const calls=[];
 const el=(type,attrs,...children)=>({type,attrs,children,isConnected:true,replaceChildren(...c){this.children=c;},append(...c){this.children.push(...c);}});
 const env={node:el,button:(label,fn)=>({label,fn}),photoThumbnail:()=>el('thumbnail'),generation:1,sessionLocal:{id:'munro'},photoUrls:new Map(),photoRequests:new Map(),showPhotoViewer:()=>viewers++,rpc:(name,args)=>{calls.push({name,args});return new Promise(r=>resolve=r);},atob:()=>'',Uint8Array,Blob,URL:{createObjectURL:()=> 'blob:fake'}};
 vm.createContext(env);vm.runInContext(segment('function privatePhoto(', 'function visionStatus('),env);
 const a=env.privatePhoto({id:'img1'}),b=env.privatePhoto({id:'img1'});
 assert.equal(calls.length,0);a.children[0].fn();b.children[0].fn();assert.equal(calls.length,1);
 resolve({mime:'image/png',base64:'fake'});for(let i=0;i<12;i++)await Promise.resolve();
 assert.ok(viewers>0);assert.equal(env.photoUrls.size,1);assert.equal(env.photoRequests.size,0);
 const c=env.privatePhoto({id:'img1'});assert.equal(c.children[0].type,'thumbnail');assert.equal(calls.length,1);
});
test('diagnostic gate cannot activate motor and only explicitly scoped Munro reads',()=>{
 assert.match(src,/if\(globalPause&&!panelDiagnostic&&/);
 assert.match(src,/const panelDiagnostic=.*waiPanelLecturaMunro===true&&!pilot&&slug==='mi-gusto-munro'&&requestedDiagnostic/);
 assert.match(src,/if\(requestedDiagnostic&&!panelDiagnostic\)\{access/);
 assert.match(src,/diagnosticExpiryTimer=setTimeout\(endPanelDiagnostic,Math.max\(0,diagnosticEnd-Date.now\(\)\)\);\s+if\(!settingsDiagnostic\)void refreshDiagnosticHistory\(\);return;/);
 assert.match(src,/if\(readState\)diagnosticStateAttempted=true;\s+else if\(!readHistory&&!readSettings\)throw Error\('Diagnóstico sin sincronización: función no autorizada'\)/);
 assert.match(src,/const state=await rpc\(settingsDiagnostic\?'wai_panel_ajustes_estado':'wai_panel_lectura_estado'\)/);
 assert.match(src,/diagnosticEnd=started\+remaining/);
 assert.match(src,/if\(mine!==generation\|\|destroyed\)return false;\s+if\(panelHardPaused\(\)\)\{showPausedPanel\(\);return false;\}\s+const b=await rpc\('wai_bandeja'/);
});

test('normal-shell diagnosis expiry checks server duration and closes locally; closes without backend requests',()=>{
 const now=1000000,env={diagnosticEnd:0};vm.createContext(env);
 vm.runInContext(segment('function diagnosticWindowActive(', 'const panelDiagnostic='),env);
 assert.equal(env.diagnosticWindowActive(now),false);env.diagnosticEnd=now+600000;assert.equal(env.diagnosticWindowActive(now),true);assert.equal(env.diagnosticWindowActive(now+600000),false);
 env.diagnosticEnd=now+900001;assert.equal(env.diagnosticWindowActive(now),false);
 const calls=[],close={panelDiagnostic:true,destroyed:false,diagnosticExpiryTimer:1,sb:{auth:{stopAutoRefresh(){calls.push('stop-auth');}}},clearTimeout(){calls.push('stop-timer');},clearPrivate(){close.destroyed=true;calls.push('clear');},access(){calls.push('closed');},node(){}};
 vm.createContext(close);vm.runInContext(segment('function endPanelDiagnostic(', 'async function refreshDiagnosticHistory('),close);
 close.endPanelDiagnostic();assert.deepEqual(calls,['stop-timer','stop-auth','clear','closed']);
});

test('settings read only on choosing chat, never on idle inbox refresh',()=>{
 assert.match(src,/if\(id&&!panelDiagnostic&&!panelHardPaused\(\)\)\{loadCanal\(\);loadPublicidad\(\);\}/);
 const refresh=segment('function refresh(withConnection=true)','function openDrawer(');
 assert.doesNotMatch(refresh,/loadCanal\(|loadPublicidad\(/);
 assert.doesNotMatch(src,/publicidadConfig=result;renderCanalState\(\);renderList\(\);void refresh\(false\)/);
});
