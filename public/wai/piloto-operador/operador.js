/* WAI: single explicitly authorized trial contact. Never the commercial inbox. */
(()=>{
'use strict';
const $=id=>document.getElementById(id), slug=new URLSearchParams(location.search).get('local');
const names=['retira','publicidad','manual','asistido','atendido','mensaje'];
let sb,state=null,deadline=0,timer=null,busy=false,mustRefresh=false,choice=null;
const status=text=>$('estado').textContent=text;
const valid=typeof slug==='string'&&slug.length>=3&&slug.length<=60&&/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug);
function hideDialog(){choice=null;if($('confirmacion').open)$('confirmacion').close();}
function controls(){
 const ready=!!state&&Date.now()<deadline&&state.listo===true&&!busy&&!mustRefresh;
 $('actualizar').disabled=busy||!valid||!sb;
 $('retira').disabled=!ready||typeof state?.retira!=='string'||!state.retira.trim();
 $('publicidad').disabled=!ready||state?.publicidad?.lista!==true||typeof state.publicidad.version!=='string';
 $('manual').disabled=!ready||state?.manual===true;
 $('asistido').disabled=!ready||state?.manual!==true;
 $('atendido').disabled=!ready||state?.pendiente!==true;
 $('texto').disabled=!ready;
 $('mensaje').disabled=!ready||!$('texto').value.trim();
}
function expire(){
 clearTimeout(timer);timer=null;state=null;deadline=0;hideDialog();mustRefresh=true;
 $('mensajes').replaceChildren();$('local').textContent='Contacto de prueba';$('publicidad-estado').textContent='';$('texto').value='';$('confirmacion-texto').textContent='';
 status('Ensayo finalizado o sin autorización. No se hacen más consultas automáticas.');controls();
}
function paint(){
 $('local').textContent=state.nombre+' · contacto autorizado';
 const p=state.publicidad||{};
 const label={enviada:'Publicidad enviada',pendiente:'Publicidad en cola',incierta:'Publicidad sin confirmar'}[p.estado?.estado];
 $('publicidad-estado').textContent=label||(!state.listo?'Esperá un mensaje de prueba y señal comprobada.':p.lista?(p.tiene_foto?'Publicidad configurada · foto guardada; no se descarga aquí.':'Publicidad de texto configurada.'):'Publicidad no disponible. Verificá configuración o capacidad de imágenes.');
 const nodes=(Array.isArray(state.mensajes)?state.mensajes.slice(-12):[]).map(m=>{
  const item=document.createElement('p');item.className='bubble'+(m.direccion==='salida'?' out':'');
  const t=document.createElement('span');t.textContent=String(m.texto||'').slice(0,1000);
  const meta=document.createElement('small');meta.className='message-meta';meta.textContent=' · '+({recibido:'Recibido',pendiente:'En cola',reservado:'Enviando',aceptado:m.entregado?'Entregado':'Enviado',incierto:'Sin confirmar'}[m.estado]||'No confirmado');
  item.append(t,meta);return item;
 });
 $('mensajes').replaceChildren(...nodes);
 status(!state.listo?'Esperando una conexión verificada y un mensaje del contacto de prueba.':state.manual?'Atención manual'+(state.pendiente?' · pendiente':''):'Asistente activo en el contacto de prueba.');
 controls();
}
async function rpc(accion,extra={}){
 const r=await sb.rpc('gestlok_chat_wai_operador_piloto',{p_slug:slug,p_accion:accion,...extra});
 if(r.error)throw Error(r.error.message||'Solicitud no confirmada');return r.data;
}
async function refresh(){
 if(!valid||!sb||busy)return;hideDialog();busy=true;controls();
 const started=Date.now();
 try{
  const data=await rpc('estado');
  if(!Number.isInteger(data?.restante_ms)||data.restante_ms<=0||data.restante_ms>300000||typeof data.nombre!=='string'){expire();return;}
  deadline=started+data.restante_ms;
  if(Date.now()>=deadline){expire();return;}
  clearTimeout(timer);state=data;mustRefresh=false;timer=setTimeout(expire,Math.max(0,deadline-Date.now()));
  paint();
 }catch{expire();status('Ensayo cerrado o sesión no válida. Ingresá a GESTLOK y actualizá esta página sólo cuando la administración lo autorice.');}
 finally{busy=false;controls();}
}
function ask(action){
 if($(''+action).disabled||!state||Date.now()>=deadline||!$('confirmacion').showModal)return;
 const p=state.publicidad||{};
 const messages={retira:state.retira,publicidad:'Sólo el contacto de prueba autorizado recibirá '+(p.tiene_foto?'la foto guardada y, si existe, el texto. ':'el texto guardado. ')+'Confirmá su autorización. '+(p.texto||''),manual:'Pausar las respuestas automáticas de este contacto de prueba.',asistido:'Reactivar las respuestas automáticas de este contacto de prueba.',atendido:'Marcar atendida la solicitud del contacto de prueba.',mensaje:$('texto').value.trim()};
 choice={action,text:action==='mensaje'?messages.mensaje:null,version:action==='publicidad'?p.version:null};
 $('confirmacion-texto').textContent=messages[action];$('confirmacion').showModal();$('cancelar').focus();
}
async function perform(){
 if(!choice||busy||mustRefresh||!state||!state.listo||Date.now()>=deadline){hideDialog();return;}
 const action=choice;hideDialog();busy=true;mustRefresh=true;controls();status('Registrando la solicitud…');
 try{
  const extra={p_evento:crypto.randomUUID(),p_confirmar:true,...(action.text!==null?{p_texto:action.text}:{}),...(action.version!==null?{p_version:action.version}:{})};
  const data=await rpc(action.action,extra);
  if(!state||Date.now()>=deadline)return;
  if(data?.ok!==true)throw Error('Solicitud no confirmada');
  if(action.action==='mensaje')$('texto').value='';
  status('Solicitud registrada. Tocá Actualizar prueba para verificar el resultado; todavía no confirma entrega.');
 }catch{if(state&&Date.now()<deadline)status('No se confirmó la solicitud. No la repitas; tocá Actualizar prueba para revisar.');}
 finally{busy=false;controls();}
}
 $('actualizar').onclick=()=>void refresh();
 for(const name of names)$(name).onclick=()=>ask(name);
 $('texto').oninput=controls;$('aceptar').onclick=()=>void perform();$('cancelar').onclick=hideDialog;
 $('confirmacion').addEventListener('cancel',()=>{choice=null;});
 if(!valid){status('Local inválido.');controls();return;}
 try{const c=window.GESTLOK_CHAT_CONFIG;sb=window.supabase.createClient(c.url,c.key,{auth:{persistSession:true,autoRefreshToken:false,detectSessionInUrl:false}});}
 catch{status('No se pudo iniciar el ensayo.');controls();return;}
 void refresh();
})();