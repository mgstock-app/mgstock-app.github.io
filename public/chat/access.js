/* Acceso administrado por sucursal. Credenciales y sesiones las valida Supabase. */
(() => {
'use strict';
const SUFFIX='@accesos.gestlok.invalid';
const ALIAS=/^[a-z0-9][a-z0-9._-]{2,39}$/;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const el=(tag,attrs={},...kids)=>{
 const e=document.createElement(tag);
 for(const [k,v] of Object.entries(attrs)){if(v==null||v===false)continue;if(k==='class')e.className=v;else if(k.startsWith('on'))e.addEventListener(k.slice(2),v);else e.setAttribute(k,v===true?'':String(v));}
 for(const x of kids)if(x!=null)e.append(x instanceof Node?x:document.createTextNode(String(x)));return e;
};
const btn=(label,fn,css='btn')=>el('button',{type:'button',class:css,onclick:fn},label);
const label=(name,input)=>el('label',{},name,input);
const emailFor=v=>{const id=String(v||'').trim().toLowerCase();return ALIAS.test(id)?id+SUFFIX:id;};
const portal=plan=>plan==='wai'?'/wai/':'/chat/panel/';
async function rpc(sb,name,args={}){
 const r=await sb.rpc('gestlok_chat_'+name,args);if(r.error)throw new Error(r.error.message||'No se pudo completar');return r.data;
}
async function invoke(sb,body){
 const r=await sb.functions.invoke('gestlok-local-access',{body});
 if(r.error){
   let message='No se pudo completar. Revisá la conexión y los permisos.';
   try{const data=await r.error.context?.json();if(typeof data?.error==='string')message=data.error;}catch{}
   throw Error(message);
 }
 if(r.data?.error)throw Error(r.data.error);
 return r.data;
}
async function me(sb){try{return await rpc(sb,'local_account_me');}catch{return null;}}
async function redirectManaged(sb,plan){
 const account=await me(sb);
 if(account?.enabled&&account.plan!==plan){location.replace(portal(account.plan));return true;}
 return false;
}
function loginForm(sb,{plan='wai',redirect=location.origin+location.pathname,onSignedIn=()=>location.reload(),trial=false}={}){
 const host=el('div',{class:'gl-local-access-form'}),status=el('p',{role:'status',class:'hint nota'});
 const user=el('input',{type:'text',autocomplete:'username',autocapitalize:'none',spellcheck:'false',required:true,maxlength:254});
 const password=el('input',{type:'password',autocomplete:'current-password',required:true});
 const submit=el('button',{type:'submit',class:'btn primary'},'Ingresar');
 const form=el('form',{onsubmit:async e=>{
   e.preventDefault();submit.disabled=true;status.textContent='Ingresando…';
   try{
     const r=await sb.auth.signInWithPassword({email:emailFor(user.value),password:password.value});
     if(r.error)throw Error('Usuario o contraseña incorrectos.');
     password.value='';await onSignedIn();
   }catch(e){status.textContent=e.message||'No se pudo ingresar.';}finally{password.value='';submit.disabled=false;}
 }},label('Usuario',user),label('Contraseña',password),submit);
 let qrTimer=null,qrGeneration=0;
 const stop=()=>{clearTimeout(qrTimer);qrGeneration++;};
 const qrHost=el('div',{class:'gl-login-qr',hidden:true});
 async function startQr(){
   stop();const gen=qrGeneration;qrHost.hidden=false;qrHost.textContent='Generando QR…';qr.disabled=true;
   try{
     const q=await invoke(sb,{action:'qr_start'});
     if(!UUID.test(q?.id)||!(/^[a-f0-9]{64}$/.test(q?.secret)))throw Error('QR inválido');
     if(gen!==qrGeneration)return;
     const code=window.qrcode(0,'M');
     const url=location.origin+'/wai/?aprobar_qr='+encodeURIComponent(q.id);
     code.addData(url);code.make();
     qrHost.replaceChildren(el('img',{src:code.createDataURL(5,4),width:220,height:220,alt:'QR de ingreso de GESTLOK, válido por dos minutos'}),
       el('p',{},'Escanealo con tu teléfono que ya tiene sesión iniciada. Confirmá solo si reconocés esta computadora.'),
       btn('Cancelar QR',()=>{stop();qrHost.hidden=true;qr.disabled=false;}));
     const until=Date.now()+120000;
     async function poll(){
       if(gen!==qrGeneration||!host.isConnected)return;
       if(Date.now()>=until){qrHost.textContent='El código venció. Generá otro.';qr.disabled=false;return;}
       try{
         const r=await invoke(sb,{action:'qr_claim',id:q.id,secret:q.secret});
         if(gen!==qrGeneration)return;
         if(r?.state==='approved'&&typeof r.token_hash==='string'){
           stop();const auth=await sb.auth.verifyOtp({type:'magiclink',token_hash:r.token_hash});
           if(auth.error)throw Error('No se pudo completar el ingreso. Generá otro QR.');
           qrHost.textContent='Ingreso aprobado.';await onSignedIn();return;
         }
         if(r?.state==='invalid'){qrHost.textContent='El código ya no es válido. Generá otro.';qr.disabled=false;return;}
       }catch(e){status.textContent=e.message||'No se pudo comprobar el QR.';qr.disabled=false;return;}
       qrTimer=setTimeout(poll,2500);
     }
     qrTimer=setTimeout(poll,1500);
   }catch(e){if(gen===qrGeneration){qrHost.textContent=e.message||'No se pudo generar el QR.';qr.disabled=false;}}
 }
 const qr=btn('Ingresar con QR',()=>void startQr());
 const google=btn('Ingresar con Google',async()=>{
   stop();status.textContent='Abriendo Google…';
   try{const r=await sb.auth.signInWithOAuth({provider:'google',options:{redirectTo:redirect}});if(r.error)throw r.error;}
   catch{status.textContent='No se pudo ingresar con Google. Usá tu usuario y contraseña.';}
 });
 host.append(form,qr,google,el('p',{class:'hint nota'},'Google funciona con una identidad vinculada y verificada desde tu cuenta. Si todavía no tenés un usuario, solicitáselo a la administración.'),qrHost,status);
 if(trial)qr.hidden=true;else if(new URLSearchParams(location.search).get('qr')==='1')queueMicrotask(()=>void startQr());
 return host;
}
// Retorna true cuando el teléfono abrió el enlace QR. No permite iniciar una cuenta nueva desde ese enlace.
async function approveRequested(sb,host,{onDone=()=>location.replace('/wai/')}={}){
 const id=new URLSearchParams(location.search).get('aprobar_qr');if(!id)return false;
 const card=el('section',{class:'access bloque'},el('h1',{},'Autorizar ingreso con QR'));
 host.replaceChildren(card);
 if(!UUID.test(id)){card.append(el('p',{},'Código inválido.'));return true;}
 const account=await me(sb);
 if(!account?.enabled){card.append(el('p',{},'Este teléfono debe tener una sesión de local habilitada. Abrí tu panel habitual e ingresá con tus credenciales, después generá un QR nuevo.'),el('a',{href:'/wai/'},'Ir a mi acceso'));return true;}
 const status=el('p',{role:'status'});
 const confirm=btn('Autorizar esta computadora',async()=>{
   confirm.disabled=true;
   try{const r=await rpc(sb,'local_qr_approve',{p_id:id});if(r!==true)throw Error('No se pudo autorizar.');
     card.replaceChildren(el('h1',{},'Ingreso autorizado'),el('p',{},'La computadora puede entrar a '+account.local+'.'),btn('Volver a mi panel',()=>location.replace(portal(account.plan))));}
   catch(e){status.textContent=e.message;confirm.disabled=false;}
 },'btn primary');
 card.append(el('p',{},account.empresa+' · '+account.local),el('p',{},'¿Generaste este QR en una computadora que reconocés? Solo autorizá dispositivos de confianza.'),confirm,btn('Cancelar',onDone),status);
 return true;
}
async function renderContact(host,sb,sucursal,{redirect=location.origin+location.pathname+location.search,onConnect=null,soloVinculacion=false,puedeCambiarClave=false,askConfirmation=message=>window.confirm(message)}={}){
 host.replaceChildren(el('h2',{},soloVinculacion?'WhatsApp del local':'Mi cuenta y contacto'),el('p',{role:'status'},'Consultando…'));
 try{
   const [contact,account]=await Promise.all([rpc(sb,'local_contact',{p_sucursal:sucursal,p_accion:'leer'}),soloVinculacion?Promise.resolve(null):me(sb)]);
   if(!host.isConnected)return;
   const status=el('p',{role:'status',class:'hint nota'});
   const mail=el('input',{type:'email',autocomplete:'email',maxlength:254});mail.value=contact?.email||'';
   const phone=el('input',{type:'tel',autocomplete:'tel',maxlength:25,placeholder:'+54 9 11 …'});phone.value=contact?.numero||'';
   const connect=typeof onConnect==='function'&&contact?.wai?btn('Vincular WhatsApp por QR',onConnect,'btn'):null;
   let savedNumber=phone.value;
   if(connect)connect.hidden=!savedNumber;
   async function save(action,b,more){
     if(b.disabled)return;
     b.disabled=true;if(action==='numero'){savePhone.disabled=true;if(removePhone)removePhone.disabled=true;if(connect)connect.disabled=true;}status.textContent='Guardando…';
     try{const data=await rpc(sb,'local_contact',{p_sucursal:sucursal,p_accion:action,...more});mail.value=data.email||'';phone.value=data.numero||'';savedNumber=phone.value;if(connect)connect.hidden=!savedNumber;if(removePhone)removePhone.hidden=!savedNumber;status.textContent=action==='numero'&&data.wai?(savedNumber?'Número guardado. Abrí Vincular WhatsApp por QR.':'Número desvinculado. El local sigue habilitado; podés guardar otro y vincularlo por QR.'):'Guardado para este local.';}
     catch(e){status.textContent=e.message||'No se pudo guardar.';}finally{b.disabled=false;if(action==='numero'){savePhone.disabled=false;if(removePhone)removePhone.disabled=false;if(connect)connect.disabled=false;}}
   }
   const saveMail=btn('Guardar email',()=>void save('email',saveMail,{p_email:mail.value}),'btn primary');
   const savePhone=btn('Guardar número',async()=>{
     if(contact?.wai&&savedNumber&&phone.value.trim()!==savedNumber&&!await askConfirmation('¿Cambiar el WhatsApp del local? Se desvinculará el anterior, pero el historial y la habilitación del local se conservan. Podés vincular el nuevo número por QR sin pedir autorización.'))return;
     if(!host.isConnected)return;
     void save('numero',savePhone,{p_numero:phone.value});
   },'btn primary');
   const removePhone=contact?.wai?btn('Quitar número de WhatsApp',async()=>{
     if(!savedNumber||!await askConfirmation('¿Desvincular este WhatsApp? Dejará de atender mensajes. Tu usuario, el historial y la habilitación del local se conservan. Podés guardar otro número y vincularlo por QR.'))return;
     if(!host.isConnected)return;
     void save('numero',removePhone,{p_numero:''});
   },'btn'):null;
   if(removePhone)removePhone.hidden=!savedNumber;
   const googleStatus=el('p',{},account?.google?'Google verificado y vinculado.':'Google todavía no vinculado.');
   const google=btn('Verificar y vincular Google',async()=>{
     google.disabled=true;
     try{const r=await sb.auth.linkIdentity({provider:'google',options:{redirectTo:redirect}});if(r.error)throw r.error;}
     catch{status.textContent='No se pudo vincular Google. El acceso por usuario y contraseña sigue funcionando. Si esa cuenta ya pertenece a otro usuario, no se cambia su titular.';google.disabled=false;}
   });
   if(soloVinculacion){
     host.replaceChildren(el('h2',{},'WhatsApp del local'),label('Número de WhatsApp',phone),savePhone,removePhone,connect,
       el('p',{class:'hint nota'},'El local sigue habilitado si cambiás el número. Vinculá el nuevo WhatsApp por QR.'),status);
     return;
   }
   let session=null;try{session=(await sb.auth.getUser())?.data?.user||null;}catch{session=null;}
   if(!host.isConnected)return;
   const pass=el('input',{type:'password',minlength:10,maxlength:72,autocomplete:'new-password','aria-label':'Nueva contraseña'});
   const pass2=el('input',{type:'password',minlength:10,maxlength:72,autocomplete:'new-password','aria-label':'Repetir nueva contraseña'});
   const eye=btn('Ver',()=>{const show=pass.type==='password';pass.type=pass2.type=show?'text':'password';eye.textContent=show?'Ocultar':'Ver';eye.setAttribute('aria-pressed',String(show));},'btn');
   eye.setAttribute('aria-pressed','false');eye.setAttribute('aria-label','Mostrar u ocultar la contraseña');
   const passStatus=el('p',{role:'status',class:'hint nota'});
   const changePass=btn('Cambiar contraseña',async()=>{
     if(changePass.disabled)return;
     if(pass.value.length<10){passStatus.textContent='Usá al menos 10 caracteres.';return;}
     if(pass.value!==pass2.value){passStatus.textContent='Las dos contraseñas no coinciden.';return;}
     changePass.disabled=true;passStatus.textContent='Guardando…';
     try{const r=await sb.auth.updateUser({password:pass.value});if(r.error)throw r.error;pass.value=pass2.value='';pass.type=pass2.type='password';eye.textContent='Ver';passStatus.textContent='Contraseña cambiada. Usala la próxima vez que ingreses.';}
     catch(e){passStatus.textContent=/reauth|recent|nonce/i.test(e?.message||'')?'Por seguridad, cerrá sesión, volvé a ingresar y cambiala enseguida.':'No se pudo cambiar la contraseña. Probá con otra distinta a la anterior.';}
     finally{changePass.disabled=false;}
   },'btn primary');
   const who=account?.username||session?.email||'';
   host.replaceChildren(el('h2',{},'Mi cuenta'),
     el('div',{class:'wai-account-summary'},
       el('p',{},el('strong',{},'Usuario: '),who||'Sin usuario asignado'),
       account?el('p',{},el('strong',{},'Local: '),account.local):null,
       el('p',{},el('strong',{},'WhatsApp vinculado a WAI: '),contact?.numero||'Sin número vinculado'),
       el('p',{},el('strong',{},'Contraseña: '),puedeCambiarClave?'•••••••• (por seguridad no se puede ver; podés cambiarla abajo)':'•••••••• (por seguridad no se puede ver)')),
     ...(puedeCambiarClave?[el('h3',{},'Cambiar mi contraseña'),label('Nueva contraseña (mínimo 10 caracteres)',pass),label('Repetir nueva contraseña',pass2),el('div',{class:'actions'},eye,changePass),passStatus]
       :[el('p',{class:'hint nota'},'El usuario y la contraseña los asigna la administradora. Si necesitás cambiarlos, pedíselo a ella.')]),
     el('h3',{},'Contacto y WhatsApp'),
     el('p',{class:'hint nota'},'El número y email son opcionales. No cambian tu usuario ni tus permisos.'),
     label('Email de contacto (opcional)',mail),saveMail,
     label('WhatsApp (opcional · un número)',phone),savePhone,removePhone,connect,
     el('p',{class:'hint nota'},contact?.wai?'WAI está habilitado para el local, no para un número. Podés quitarlo o reemplazarlo cuando quieras, con un solo WhatsApp activo. Guardá el nuevo número y vinculalo por QR desde Conexión, sin solicitar otra alta.':'El número se guarda como contacto. No activa WAI.'),
     account?googleStatus:null,account&&!account.google?google:null,status);
 }catch(e){if(host.isConnected)host.replaceChildren(el('p',{role:'alert'},e.message||'No se pudo consultar la cuenta.'));}
}
// Shared administrator editor: keep the existing company/local identity; never
// create another branch when assigning credentials to an existing one.
function renderAdminAccount(host,sb,local,account,{onSaved=()=>{},askConfirmation=message=>window.confirm(message)}={}){
 const status=el('p',{role:'status',class:'hint'});
 const field=(name,attrs,value='')=>{const input=el('input',attrs);input.value=value;return {input,view:label(name,input)};};
 const plan=el('select',{required:true},el('option',{value:'wai'},'GESTLOK WAI'),el('option',{value:'chat'},'GESTLOK Chat'));
 plan.value=account?.plan||(local.activo?'wai':'chat');
 const rubro=el('select',{required:true},...Object.entries({gastronomia:'Gastronomía',cafeteria:'Cafetería / panadería',almacen:'Almacén / kiosco',perfumeria:'Perfumería',ferreteria:'Ferretería',mascotas:'Mascotas',servicios:'Servicios',otro:'Otro'}).map(([value,name])=>el('option',{value},name)));
 rubro.value=local.rubro||'gastronomia';
 const user=field('Usuario',{required:true,minlength:3,maxlength:40,autocomplete:'off',pattern:'[a-zA-Z0-9][a-zA-Z0-9._\\-]{2,39}'},account?.username||'');
 const password=field(account?'Nueva contraseña':'Contraseña',{type:'password',required:true,minlength:10,maxlength:72,autocomplete:'new-password'});
 const eye=document.createElementNS('http://www.w3.org/2000/svg','svg');
 for(const [k,v] of Object.entries({viewBox:'0 0 24 24',width:'22',height:'22',fill:'none',stroke:'currentColor','stroke-width':'2','stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true'}))eye.setAttribute(k,v);
 const shape=document.createElementNS(eye.namespaceURI,'path');shape.setAttribute('d','M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z');eye.append(shape);
 const pupil=document.createElementNS(eye.namespaceURI,'circle');pupil.setAttribute('cx','12');pupil.setAttribute('cy','12');pupil.setAttribute('r','3');eye.append(pupil);
 const slash=document.createElementNS(eye.namespaceURI,'path');slash.setAttribute('d','M3 3l18 18');eye.append(slash);
 const toggle=btn(eye,()=>setPasswordVisible(password.input.type==='password'),'wa-admin-password-toggle');
 function setPasswordVisible(visible){
  password.input.type=visible?'text':'password';toggle.setAttribute('aria-label',visible?'Ocultar contraseña':'Mostrar contraseña');toggle.setAttribute('aria-pressed',String(visible));slash.setAttribute('visibility',visible?'visible':'hidden');
 }
 setPasswordVisible(false);
 password.view=el('div',{class:'wa-admin-password'},password.view,toggle);
 const mail=field('Email de contacto (opcional)',{type:'email',maxlength:254,autocomplete:'off'},account?.email||'');
 const phone=field('WhatsApp (opcional · un número)',{type:'tel',maxlength:25,placeholder:'+54 9 11 …',autocomplete:'off'},account?.numero||'');
 const enabled=el('input',{type:'checkbox',checked:account?.enabled===true});
 const save=el('button',{class:'btn primary',type:'submit'},account?'Guardar acceso':'Crear usuario y contraseña');
 let busy=false;
 const form=el('form',{class:'wai-settings wa-admin-access-form',onsubmit:async e=>{
  e.preventDefault();if(busy||!form.reportValidity())return;
  if(!account&&!ALIAS.test(user.input.value.trim().toLowerCase())){status.textContent='Usá entre 3 y 40 caracteres: letras, números, puntos, guiones o guión bajo.';return;}
  if(!await askConfirmation(account?'¿Guardar el acceso de '+local.nombre+'? Si cambiás el número, se pausa la vinculación anterior.':'¿Crear la cuenta para '+local.nombre+'? No se creará otro local.'))return;
  if(busy||!host.isConnected)return;
  busy=true;save.disabled=true;status.textContent='Guardando…';
  try{
   const result=account?await rpc(sb,'local_account_admin',{p_accion:'editar',p_user:account.user_id,p_plan:plan.value,p_enabled:enabled.checked,
      ...(mail.input.value.trim()!==(account.email||'')?{p_email:mail.input.value.trim()}:{}),
      ...(phone.input.value.trim()!==(account.numero||'')?{p_numero:phone.input.value.trim()}: {})}):
     await invoke(sb,{action:'create',tenant:local.tenant,local_id:local.local_id,company:local.empresa,username:user.input.value.trim(),password:password.input.value,plan:plan.value,rubro:rubro.value,email:mail.input.value.trim()||null,phone:phone.input.value.trim()||null});
   if(!result?.ok)throw Error('No se confirmó el acceso.');
   password.input.value='';setPasswordVisible(false);status.textContent='Acceso guardado.';await onSaved(result);
  }catch(e){status.textContent=e.message||'No se pudo guardar el acceso.';}
  finally{busy=false;save.disabled=false;}
 }},
 account?el('p',{},'Usuario: ',el('strong',{},account.username)):user.view,
 account?null:password.view,label('Plan',plan),account?label('Cuenta habilitada',enabled):label('Rubro',rubro),
 mail.view,phone.view,!account?el('p',{class:'hint'},'Si dejás el número vacío, se conserva la vinculación existente. Podés asignarlo después.'):null,
 save,status);
 const resetStatus=el('p',{role:'status',class:'hint'});
 const resetButton=el('button',{type:'submit',class:'btn primary'},'Cambiar contraseña');
 const confirmation=el('div',{class:'wa-admin-reset-confirm',hidden:true});
 const resetConfirm=btn('Confirmar cambio',async()=>{
  if(busy||confirmation.hidden||!reset.reportValidity())return;
  busy=true;resetConfirm.disabled=resetCancel.disabled=resetButton.disabled=password.input.disabled=toggle.disabled=true;resetStatus.textContent='Guardando…';
  try{const r=await invoke(sb,{action:'reset_password',user_id:account.user_id,password:password.input.value});if(!r?.ok)throw Error('No se confirmó el cambio.');resetStatus.textContent='Contraseña actualizada. Usá la nueva al ingresar.';}
  catch(e){resetStatus.textContent=e.message||'No se pudo cambiar la contraseña.';}
  finally{password.input.value='';setPasswordVisible(false);confirmation.hidden=true;busy=false;resetConfirm.disabled=resetCancel.disabled=resetButton.disabled=password.input.disabled=toggle.disabled=false;}
 },'btn primary');
 const resetCancel=btn('Cancelar',()=>{
  if(busy)return;confirmation.hidden=true;password.input.value='';setPasswordVisible(false);resetStatus.textContent='Cambio cancelado.';resetButton.disabled=false;
 });
 if(account)confirmation.append(el('p',{},'¿Confirmás el cambio de contraseña de '+account.username+' · '+local.nombre+'? La contraseña anterior dejará de servir para ingresar. No modifica la vinculación de WhatsApp.'),el('div',{class:'actions'},resetCancel,resetConfirm));
 const reset=account?el('form',{class:'wai-settings wa-admin-access-form wa-admin-password-reset',onsubmit:e=>{
  e.preventDefault();if(busy||!reset.reportValidity())return;
  setPasswordVisible(false);confirmation.hidden=false;resetButton.disabled=true;resetStatus.textContent='';
 }},el('h3',{},'Restablecer contraseña'),el('p',{class:'hint'},'La contraseña actual no se puede ver. Escribí una nueva de al menos 10 caracteres. Tocá el ojo para revisarla y guardala en un gestor de contraseñas antes de confirmar.'),password.view,resetButton,confirmation,resetStatus):null;
 if(account)password.input.addEventListener('input',()=>{if(!busy){confirmation.hidden=true;resetButton.disabled=false;resetStatus.textContent='';}});
 host.replaceChildren(...[reset,form,el('p',{class:'hint'},'La contraseña no se muestra después de guardarla. El local solo puede ingresar con su acceso asignado.')].filter(Boolean));
}
window.GestlokLocalAccess=Object.freeze({emailFor,portal,loginForm,approveRequested,renderContact,renderAdminAccount,redirectManaged,me,invoke});
})();
