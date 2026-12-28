import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
import vm from 'node:vm';

const sql=readFileSync('entornos/sql/wai-invitar-canal-manual.sql','utf8');
const js=readFileSync('public/chat/wai/wai.js','utf8');
const munro='00000000-0000-4000-8000-000000000001',torcuato='00000000-0000-4000-8000-000000000002',mChat='00000000-0000-4000-8000-000000000003',tChat='00000000-0000-4000-8000-000000000004',event='00000000-0000-4000-8000-000000000005',operator='00000000-0000-4000-8000-000000000006';
const link='https://whatsapp.com/channel/TestMunro123',msg='¡Sumate!\n{{enlace}}';
test('Canal WAI: aislamiento por local, configuración, permisos y delegación a una única respuesta manual',async()=>{
 const db=new PGlite();
 try{
  await db.exec(`
   create role anon; create role authenticated;
   create schema auth; create schema gestlok_chat_private;
   create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
   create function gestlok_chat_private.wai_portal_nivel(s uuid) returns text language sql stable as $$select case when auth.uid() is not null and (current_setting('test.local',true)='all' or current_setting('test.local',true)=s::text) then 'gestionar' end$$;
   create function gestlok_chat_private.wai_configuracion_local_autorizada(s uuid) returns boolean language sql stable as $$select current_setting('test.admin',true)='1'$$;
   create table gestlok_chat_private.sucursales(id uuid primary key);
   create table chats(id uuid primary key,sucursal uuid,ready boolean);
   create table mensajes(chat uuid,event text,texto text,unique(chat,event));
   create function public.gestlok_chat_wai_bandeja(p_sucursal uuid,p_accion text,p_piloto uuid,p_texto text,p_evento text) returns jsonb language plpgsql as $$
   begin
    if p_accion<>'responder' or not exists(select 1 from public.chats where id=p_piloto and sucursal=p_sucursal and ready) then raise exception 'Conversación no disponible';end if;
    insert into public.mensajes values(p_piloto,p_evento,p_texto) on conflict do nothing;
    return '{}'::jsonb;
   end$$;
   insert into gestlok_chat_private.sucursales values('${munro}'),('${torcuato}');
   insert into chats values('${mChat}','${munro}',true),('${tChat}','${torcuato}',true);
   ${sql}
  `);
  const config=(s,accion='obtener',u=null,t=null)=>db.query('select public.gestlok_chat_wai_canal_config($1,$2,$3,$4) r',[s,accion,u,t]).then(r=>r.rows[0].r);
  const send=(s,c,e=event)=>db.query('select public.gestlok_chat_wai_canal_invitar($1,$2,$3) r',[s,c,e]).then(r=>r.rows[0].r);
  const messages=()=>db.query('select * from mensajes').then(r=>r.rows);
  await assert.rejects(()=>config(munro),/Sin permiso/);
  await db.exec(`set test.uid='${operator}';set test.local='all';set test.admin='1'`);
  assert.equal((await config(munro)).configurado,false);
  assert.equal((await config(torcuato)).configurado,false);
  await assert.rejects(()=>send(munro,mChat),/todavía no tiene/);
  for(const u of ['https://other.com/channel/123','http://whatsapp.com/channel/abc','https://chat.whatsapp.com/group','https://whatsapp.com/channel/abc/extra'])await assert.rejects(()=>config(munro,'guardar',u,msg),/enlace válido/);
  await assert.rejects(()=>config(munro,'guardar',link,'Sin enlace'),/Incluí/);
  await assert.rejects(()=>config(munro,'guardar',link,'{{enlace}} {{enlace}}'),/Incluí/);
  assert.equal((await config(munro,'guardar',link,msg)).configurado,true);
  assert.equal((await config(torcuato)).configurado,false);
  assert.deepEqual(await messages(),[]);
  await assert.rejects(()=>send(torcuato,tChat),/todavía no tiene/);
  await assert.rejects(()=>send(munro,tChat),/Conversación no disponible/);
  await db.exec(`set test.local='${torcuato}';set test.admin='0'`);
  await assert.rejects(()=>config(munro),/Sin permiso/);
  await assert.rejects(()=>send(munro,mChat),/Sin permiso/);
  await db.exec(`set test.local='${munro}'`);
  await assert.rejects(()=>config(munro,'guardar','',msg),/Sin permiso para editar/);
  assert.equal(await send(munro,mChat),true);
  assert.equal(await send(munro,mChat),true);
  assert.deepEqual(await messages(),[{chat:mChat,event,texto:'¡Sumate!\n'+link}]);
  await db.exec(`update chats set ready=false where id='${mChat}'`);
  await assert.rejects(()=>send(munro,mChat,'event2'),/Conversación no disponible/);
  await db.exec("set test.admin='1'");
  assert.equal((await config(munro,'guardar','',msg)).configurado,false);
  await assert.rejects(()=>send(munro,mChat),/todavía no tiene/);
  assert.equal((await messages()).length,1);
  const {rows}=await db.query("select has_function_privilege('anon','public.gestlok_chat_wai_canal_config(uuid,text,text,text)','execute') a,has_table_privilege('authenticated','gestlok_chat_private.wai_canal_config','select') b,has_function_privilege('anon','public.gestlok_chat_wai_canal_invitar(uuid,uuid,text)','execute') c");
  assert.deepEqual(rows[0],{a:false,b:false,c:false});
 }finally{await db.close();}
});

test('WAI muestra el botón aun sin canal y sólo permite invitar manualmente con conversación válida',async()=>{
 const scoped=[];const c={id:mChat,puede_responder:true,linea:'line',vence_at:new Date(Date.now()+60000).toISOString(),pedidos:[]};
 const context={
  orderHost:{replaceChildren(...items){this.items=items;}},orderSignature:'',orderMenuOpen:false,
  orderBusy:false,claimed:false,pendingUnknown:new Map(),canalPending:new Map(),
  rows:[{id:'line',estado:'conectado'}],canalConfig:null,sessionLocal:{id:munro},selected:c.id,generation:1,
  chats:[c],boardOpen:false,orderStatus:{},confirmInPanel:async()=>false,crypto:{randomUUID:()=>event},
  node:(type,attrs,...children)=>({type,attrs,children,append(...els){this.children.push(...els);}}),
  button:(label,fn,cls,attrs)=>({label,fn,cls,attrs}),refresh:async()=>{assert.fail('bandeja completa');},refreshScopedChat:async(a,v)=>{scoped.push([a,v]);return [];},rpc:async()=>{throw Error('No debe enviarse sin confirmación');},orderLabels:{},
 };
 vm.createContext(context);
 vm.runInContext(js.slice(js.indexOf('const canalReady='),js.indexOf('const readBusy=')) + js.slice(js.indexOf('const canalLabel='),js.indexOf('function unreadIds(')) + js.slice(js.indexOf('function orderReady('),js.indexOf('async function orderAction(')) + js.slice(js.indexOf('function renderOrder(c)'),js.indexOf('// Historical rows')),context);
 const getButton=()=>context.orderHost.items[0].children.find(x=>x?.cls?.includes('wai-canal-direct'));
 context.renderOrder(c);
 assert.equal(getButton().attrs.disabled,true);
 context.canalConfig={sucursal_id:torcuato,configurado:true};context.renderOrder(c);
 assert.equal(getButton().attrs.disabled,true);
 context.canalConfig={sucursal_id:munro,configurado:true};context.renderOrder(c);
 assert.equal(getButton().attrs.disabled,false);
 await context.inviteCanal(c);
 let sends=0;
 context.confirmInPanel=async()=>true;context.rpc=async(name,p)=>{assert.equal(name,'wai_canal_invitar');assert.equal(p.p_sucursal,munro);assert.equal(p.p_piloto,mChat);sends++;return true;};
 await context.inviteCanal(c);assert.equal(sends,1);assert.deepEqual(scoped,[['hilo',mChat]]);
 assert.equal(getButton().label,'Invitación en cola');assert.equal(getButton().attrs.disabled,true);
 c.canal_invitacion_estado='enviada';context.renderOrder(c);assert.equal(getButton().label,'✓ Invitación enviada');
 context.rows[0].estado='sin_senal';context.renderOrder(c);
 assert.equal(getButton().attrs.disabled,true);
 await context.inviteCanal(c);assert.equal(sends,1);
 assert.equal((js.match(/rpc\('wai_canal_invitar'/g)||[]).length,1);
 assert.match(js,/\['Canal de WhatsApp',h=>void renderCanalSettings\(h\)\]/);
});
