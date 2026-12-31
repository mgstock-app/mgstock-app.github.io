import test from 'node:test';import assert from 'node:assert/strict';import{createOrganizedPanel,organizationInboxControls,organizationContactControls,organizationAliasForm,contactPresentation}from'../../public/chat/wai/comercial/organizacion.mjs';
const id='00000000-0000-4000-8000-000000000001',H='a'.repeat(64),key=n=>'AR:'+String(1100000000+n);
function harness({enabled=true,mayRead=true,mayManage=true,initialPaused=false,history=false}={}){
 let paused=initialPaused,visible=true,seq=0;const calls=[],timers=new Map(),updates=[],errors=[];
 const contacts=Array.from({length:27},(_,i)=>({clave:key(i),telefono:'549'+key(i).slice(3),alias:null,manual:false,pendiente:i===0,no_leido:i===0,archivado:i===26,actualizado_at:new Date(1800000000000-i*1000).toISOString()}));
 const rpc=async(name,args)=>{calls.push({name,args});assert.equal(args.p_sucursal,id);
  if(name.endsWith('bandeja_organizada')){
   let list=contacts.filter(x=>x.archivado===args.p_archivadas);
   if(args.p_clave)list=list.slice(list.findIndex(x=>x.clave===args.p_clave)+1);
   return {marca:H,senal:!paused,pausado:paused,archivo:args.p_archivadas,chats:list.slice(0,25).map(c=>({...c}))};
  }
  if(name.endsWith('hilo_organizado'))return{pausado:paused,senal:!paused,mensajes:history?Array.from({length:args.p_antes?2:50},(_,i)=>({id:(args.p_antes?'old':'new')+i,creado_at:new Date((args.p_antes?1700000000000:1800000000000)+i*1000).toISOString(),texto:'Mensaje ficticio'})):[{texto:'Mensaje ficticio'}]};
  if(name.endsWith('contacto_organizar')){
   const c=contacts.find(x=>x.clave===args.p_clave);if(!c)return null;
   if(args.p_accion==='alias')c.alias=args.p_alias;if(args.p_accion==='leer')c.no_leido=false;if(args.p_accion==='atender')c.pendiente=false;if(args.p_accion==='archivar')c.archivado=true;if(args.p_accion==='restaurar')c.archivado=false;
   return{ok:true,clave:c.clave,alias:c.alias,no_leido:c.no_leido,pendiente:c.pendiente,manual:c.manual,archivado:c.archivado};
  }
  return{ok:true};
 };
 const p=createOrganizedPanel({sucursal:id,rpc,enabled,mayRead,mayManage,visible:()=>visible,setTimer:(fn,ms)=>{timers.set(++seq,{fn,ms});return seq;},clearTimer:i=>timers.delete(i),onUpdate:r=>updates.push(r),onError:(t,d)=>errors.push(d),confirm:async()=>true,eventId:()=>H});
 return{p,calls,contacts,timers,updates,errors,setVisible:v=>{visible=v;p.visibilityChanged();},setPaused:v=>paused=v};
}
test('one organized list, paging/archives explicit, no old RPC or timer for archive/paged/selected',async()=>{
 const {p,calls,timers}=harness();assert.equal(await p.start(),true);assert.equal(calls.length,1);assert.equal(p.state().chats.length,25);assert.equal(timers.size,1);
 assert.equal(await p.loadMore(),true);assert.equal(calls.length,2);assert.equal(calls[1].args.p_clave,key(24));assert.equal(p.state().chats.length,26);assert.equal(timers.size,0);
 assert.equal(await p.showArchived(true),true);assert.equal(calls.length,3);assert.equal(calls[2].args.p_archivadas,true);assert.equal(p.state().chats[0].clave,key(26));assert.equal(timers.size,0);
 assert.equal(await p.showArchived(false),true);assert.equal(calls.length,4);assert.equal(p.state().chats.length,25);assert.ok(calls.every(x=>x.name==='gestlok_chat_wai_v2_bandeja_organizada'));p.stop();
});
test('read mark only after unread successful thread; alias/attend/archive each one RPC and local patch',async()=>{
 const {p,calls,timers,contacts,updates}=harness();await p.start();await p.openContact(key(0));assert.deepEqual(calls.map(x=>x.name),['gestlok_chat_wai_v2_bandeja_organizada','gestlok_chat_wai_v2_hilo_organizado','gestlok_chat_wai_v2_contacto_organizar']);assert.equal(calls[2].args.p_accion,'leer');assert.equal(p.state().chats[0].no_leido,false);assert.equal(timers.size,0);
 let n=calls.length;await p.refresh();assert.equal(calls.length,n+1);assert.equal(calls.at(-1).name,'gestlok_chat_wai_v2_hilo_organizado');
 n=calls.length;assert.equal(await p.organize(key(0),'leer'),true);assert.equal(calls.length,n);
 assert.equal(await p.organize(key(0),'alias',' Cliente de prueba '),true);assert.equal(calls.length,n+1);assert.equal(p.state().chats[0].alias,'Cliente de prueba');
 assert.equal(await p.organize(key(0),'atender'),true);assert.equal(calls.length,n+2);assert.equal(p.state().chats[0].pendiente,false);
 assert.equal(await p.organize(key(0),'archivar'),true);assert.equal(calls.length,n+3);assert.equal(p.state().chats.some(x=>x.clave===key(0)),false);assert.ok(updates.at(-1).closedContact);
 await p.showArchived(true);assert.ok(p.state().chats.some(x=>x.clave===key(0)));
 contacts[0].archivado=false;contacts[0].no_leido=true; // server #894 trigger restores new incoming.
 await p.showArchived(false);assert.ok(p.state().chats.some(x=>x.clave===key(0)&&x.no_leido));
 await p.showArchived(true);n=calls.length;assert.equal(await p.organize(key(26),'restaurar'),true);assert.equal(calls.length,n+1);assert.equal(p.state().chats.length,0);p.stop();
});
test('OFF history explicitly read with zero timers; role ver and hidden cannot mutate or send',async()=>{
 const {p,calls,timers,setVisible}=harness({enabled:false,initialPaused:true,mayManage:false});
 await p.start();assert.equal(calls.length,1);assert.equal(p.state().pausado,true);assert.equal(p.state().senal,false);assert.equal(timers.size,0);
 await p.openContact(key(0));assert.equal(calls.length,2);assert.equal(calls[1].name,'gestlok_chat_wai_v2_hilo_organizado');assert.equal(await p.organize(key(0),'alias','Nunca'),false);assert.equal(await p.action('publicidad'),false);assert.equal(calls.length,2);
 setVisible(false);assert.equal(await p.refresh(),false);assert.equal(calls.length,2);assert.equal(timers.size,0);p.stop();
 const off=harness({enabled:false,mayRead:false});assert.equal(await off.p.start(),false);assert.equal(off.calls.length,0);
});
test('controls retain WAI mobile vocabulary and are absent for view-only; alias form explicit',async()=>{
 const el=(tag,attrs,...children)=>({tag,attrs,children,addEventListener(){}}),calls=[];
 const actionBtn=(label,fn)=>({label,fn}),panel={showArchived:v=>calls.push(v),loadMore:()=>calls.push('more'),organize:(...x)=>{calls.push(x);return Promise.resolve(true);},state:()=>({archivo:false,hasMore:true})};
 const controls=organizationInboxControls({el,actionBtn,panel});assert.deepEqual(controls.children.map(x=>x.label),['Archivadas','Ver más conversaciones']);controls.children[0].fn();assert.deepEqual(calls,[true]);
 const c={clave:key(0),telefono:'5491100000000',alias:null,no_leido:true,pendiente:true,archivado:false};
 assert.equal(organizationContactControls({el,actionBtn,panel,contact:c,mayManage:false}),null);
 const actions=organizationContactControls({el,actionBtn,panel,contact:c,mayManage:true});assert.deepEqual(actions.children.map(x=>x.label),['Asignar alias','Marcar atendido','Marcar como leído','Archivar conversación']);
 const f=organizationAliasForm({el,actionBtn,panel,contact:c});assert.equal(f.children[0].children[0],'Alias del contacto');assert.ok(f.children.at(-1).children.some(x=>x?.label==='Guardar alias'));
 assert.equal(contactPresentation({...c,archivado:true}).history,'Archivada · vuelve con un mensaje nuevo');
});

test('older history loads only under explicit action, one scoped hilo with oldest timestamp',async()=>{
 const {p,calls,timers}=harness({enabled:false,initialPaused:true,mayManage:false,history:true});
 await p.start();await p.openContact(key(0));assert.equal(calls.length,2);assert.equal(p.state().hasOlder,true);assert.equal(timers.size,0);
 assert.equal(await p.loadOlderMessages(),true);assert.equal(calls.length,3);assert.equal(calls[2].name,'gestlok_chat_wai_v2_hilo_organizado');assert.equal(calls[2].args.p_antes,new Date(1800000000000).toISOString());assert.equal(calls[2].args.p_antes_id,'new0');assert.equal(p.state().hasOlder,false);
 assert.equal(await p.loadOlderMessages(),false);assert.equal(calls.length,3);p.stop();
});
