import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const source=readFileSync('public/stock/auth.js','utf8');
const session={user:{id:'synthetic-user',email:'owner@example.invalid'}};
const tick=()=>new Promise(r=>setImmediate(r));
function setup(hash='', access, {rpc,inviteToken=false}={}){
 let event,resolve,reject,calls=0;
 const requests=[], redirects=[];let pendingRequests=0;
 const pending=new Promise((a,b)=>{resolve=a;reject=b;});
 const box={hidden:false,querySelectorAll:()=>[],querySelector:()=>null};
 const message={};const logout={hidden:true};
 const document={baseURI:'https://test.invalid/',readyState:'complete',addEventListener(){},documentElement:{classList:{add(){},remove(){}}},querySelector:s=>s==='#auth'?box:s==='#au-msg'?message:s==='#logout-wrap'?logout:null};
 const sb={auth:{onAuthStateChange:f=>{event=f;},getSession:()=>pending},rpc:async(name)=>{calls++;requests.push(name);if(rpc)return rpc(name);if(access)return access;return {data:{rol:'dueno',locales:['munro'],tenant_id:'test-company'}};}};
 const window={SPM_CONFIG:{},supabase:{createClient:()=>sb},addEventListener(){},
 GestLokRegistration:{pending(){pendingRequests++;}},GestLokInvites:{hasPendingToken:()=>inviteToken,afterLogin:async()=>inviteToken}};
 vm.runInNewContext(source,{window,document,location:{origin:'https://test.invalid',pathname:'/login/',search:'',hash,replace:url=>redirects.push(url)},history:{replaceState(){}},URL,URLSearchParams,console,setTimeout,clearInterval,setInterval:()=>0,navigator:{onLine:true}});
 return {event:(...x)=>event(...x),resolve,reject,box,message,calls:()=>calls,window,requests,redirects,pendingRequests:()=>pendingRequests};
}
test('INITIAL_SESSION and getSession bootstrap only once',async()=>{
 const h=setup();h.event('INITIAL_SESSION',session);h.resolve({data:{session}});await tick();
 assert.equal(h.calls(),1);assert.equal(h.box.hidden,true);
 assert.equal((await (await h.window.claude.use('user')).me()).tenant_id,'test-company');
});
for(const kind of ['empty','error','reject'])test('late '+kind+' getSession does not reopen login',async()=>{
 const h=setup();h.event('INITIAL_SESSION',session);await tick();
 if(kind==='reject')h.reject(new Error('network'));else h.resolve({data:{session:null},error:kind==='error'?new Error('network'):null});
 await tick();assert.equal(h.box.hidden,true);assert.equal(h.calls(),1);
});
test('visitor and recovery do not load private data',async()=>{
 const visitor=setup();visitor.resolve({data:{session:null}});await tick();assert.equal(visitor.box.hidden,false);assert.equal(visitor.calls(),0);
 const recovery=setup('#type=recovery');recovery.event('PASSWORD_RECOVERY',session);recovery.resolve({data:{session}});await tick();assert.equal(recovery.calls(),0);assert.match(recovery.message.textContent,/contraseña nueva/);
});

test('sign out invalidates an in-flight permission lookup',async()=>{
 let finish;const access=new Promise(r=>{finish=r;});const h=setup('',access);
 h.event('INITIAL_SESSION',session);await tick();h.event('SIGNED_OUT',null);
 finish({data:{rol:'dueno',locales:['munro'],tenant_id:'test-company'}});await tick();
 assert.equal(h.box.hidden,false);
});
test('sign out before the bootstrap microtask does not request permissions',async()=>{
 const h=setup();h.event('INITIAL_SESSION',session);h.event('SIGNED_OUT',null);await tick();
 assert.equal(h.calls(),0);assert.equal(h.box.hidden,false);
});
test('recovery event invalidates pending permission lookup without URL hash',async()=>{
 let finish;const access=new Promise(r=>{finish=r;});const h=setup('',access);
 h.event('INITIAL_SESSION',session);await tick();h.event('PASSWORD_RECOVERY',session);
 finish({data:{rol:'dueno',locales:['munro']}});h.resolve({data:{session:null}});await tick();
 assert.equal(h.box.hidden,false);assert.match(h.message.textContent,/contraseña nueva/);
});

test('a stale getSession result cannot restore a signed-out session',async()=>{
 const h=setup();h.event('SIGNED_OUT',null);h.resolve({data:{session}});await tick();
 assert.equal(h.calls(),0);assert.equal(h.box.hidden,false);
});

const employee={user_id:session.user.id,role:'employee',status:'approved',local_id:'munro',organization_id:'test-org'};
const employeeRpc = account => async name => name==='rm_app_me' ? {data:account} : {data:null};
for (const local of ['munro','torcuato']) test('approved employee opens personal portal from main login: '+local,async()=>{
 const h=setup('',undefined,{rpc:employeeRpc({...employee,local_id:local})});
 h.event('INITIAL_SESSION',session);h.resolve({data:{session}});await tick();
 assert.deepEqual(h.redirects,['https://test.invalid/empleados/']);
 assert.equal(h.pendingRequests(),0);
 assert.deepEqual(h.requests,['mi_acceso','mi_rol','rm_app_me']);
 assert.equal(h.box.hidden,false,'No abre la aplicación de stock');
});
for (const [label,data] of [
 ['pending',{...employee,status:'pending'}],['rejected',{...employee,status:'rejected'}],
 ['unassigned',{...employee,local_id:null}],['no organization',{...employee,organization_id:null}],
 ['other identity',{...employee,user_id:'other-user'}],['different role',{...employee,role:'owner'}]
]) test('employee route denies '+label,async()=>{
 const h=setup('',undefined,{rpc:employeeRpc(data)});
 h.event('INITIAL_SESSION',session);await tick();
 assert.deepEqual(h.redirects,[]);assert.equal(h.pendingRequests(),1);
});
test('managed WAI account is routed only through its existing local-account RPC',async()=>{
 const h=setup('',undefined,{rpc:async name=>({data:name==='gestlok_chat_local_account_me'?{enabled:true,plan:'wai'}:employee})});
 h.event('INITIAL_SESSION',{user:{...session.user,app_metadata:{gestlok_local_managed:true}}});await tick();
 assert.deepEqual(h.redirects,['/wai/']);
 assert.deepEqual(h.requests,['gestlok_chat_local_account_me']);
});
test('existing stock role takes precedence over employee directory',async()=>{
 const h=setup('',undefined,{rpc:async name=>({data:name==='mi_acceso'?{rol:'gerente',locales:['munro']}:employee})});
 h.event('INITIAL_SESSION',session);await tick();
 assert.equal(h.box.hidden,true);assert.deepEqual(h.redirects,[]);assert.deepEqual(h.requests,['mi_acceso']);
});
test('explicit invitation keeps its existing flow',async()=>{
 const h=setup('',undefined,{inviteToken:true,rpc:employeeRpc(employee)});
 h.event('INITIAL_SESSION',session);await tick();
 assert.deepEqual(h.redirects,[]);assert.deepEqual(h.requests,['mi_acceso','mi_rol']);
});
test('failed employee RPC does not grant access',async()=>{
 const h=setup('',undefined,{rpc:async name=>name==='rm_app_me'?{error:{code:'42501'},data:employee}:{data:null}});
 h.event('INITIAL_SESSION',session);await tick();
 assert.deepEqual(h.redirects,[]);assert.equal(h.pendingRequests(),1);
});
test('sign-out invalidates pending employee lookup',async()=>{
 let finish;const waiting=new Promise(r=>{finish=r;});
 const h=setup('',undefined,{rpc:async name=>name==='rm_app_me'?waiting:{data:null}});
 h.event('INITIAL_SESSION',session);await tick();h.event('SIGNED_OUT',null);
 finish({data:employee});await tick();
 assert.deepEqual(h.redirects,[]);
});
