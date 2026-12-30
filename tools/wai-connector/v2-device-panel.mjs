// Draft panel component, not plugged into production.
// Backend authorization remains mandatory for every mutation; rendering is not authorization.
const UUID=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const ids=x=>['sucursal','equipo'].every(k=>typeof x?.[k]==='string'&&UUID.test(x[k]));
const states={
 activo:'Autorizado',
 revocado:'Acceso revocado · espera confirmación',
 apagado_confirmado:'Apagado informado por equipo',
 retirado_confirmado:'Desinstalación informada por equipo',
 retirado_verificado:'Desinstalación verificada'
};
export function describeDevice(device,{mayManage=false}={}){
 if(!ids(device)||!Object.hasOwn(states,device.estado))return null;
 const label=typeof device.nombre==='string'?device.nombre.slice(0,100):'Equipo WAI';
 const actions=[];
 if(mayManage===true){
  if(device.estado==='activo')actions.push('apagar','desinstalar');
  else if(['revocado','apagado_confirmado'].includes(device.estado)&&device.accion!=='desinstalar')actions.push('desinstalar');
 }
 return {sucursal:device.sucursal,equipo:device.equipo,label,estado:states[device.estado],actions,
  pending:device.estado==='revocado',verified:device.estado==='retirado_verificado'};
}
export function createDevicePanel({root,devices,mayManage=false,submit,confirmAction,createId=()=>crypto.randomUUID()}){
 if(!root?.ownerDocument||!Array.isArray(devices)||typeof submit!=='function'||typeof confirmAction!=='function')throw Error('Panel inválido');
 const doc=root.ownerDocument,busy=new Set(),errors=new Set();
 function line(tag,content){const el=doc.createElement(tag);el.textContent=content;return el;}
 function render(){
  root.replaceChildren();
  for(const device of devices){
   const d=describeDevice(device,{mayManage});if(!d)continue;
   const card=doc.createElement('section');card.append(line('h3',d.label),line('p',d.estado));
   if(errors.has(d.equipo)){const warning=line('p','No se pudo confirmar la orden. No se cambió el estado mostrado.');warning.setAttribute?.('role','status');card.append(warning);}
   for(const accion of d.actions){
    const button=line('button',accion==='apagar'?'Apagar motor':'Desinstalar WAI');button.type='button';
    button.disabled=busy.has(d.equipo);
    button.addEventListener('click',async()=>{
     if(busy.has(d.equipo))return;
     busy.add(d.equipo);errors.delete(d.equipo);button.disabled=true;
     try{
      const agreed=await confirmAction({equipo:d.equipo,label:d.label,sucursal:d.sucursal,accion,
       message:accion==='desinstalar'?'Se revoca el equipo. Se intenta desinstalar únicamente WAI; los demás equipos y Windows se conservan.':'Se revoca y detiene únicamente este motor WAI.'});
      if(agreed!==true)return;
      const orden=createId();if(!UUID.test(orden))throw Error('Orden inválida');
      const result=await submit({sucursal:d.sucursal,equipo:d.equipo,orden,accion,confirmar:true});
      // Only reflect revocation after a verified server response; no optimistic fabricated result.
      if(result?.sucursal===d.sucursal&&result?.equipo===d.equipo&&result?.orden&&UUID.test(result.orden)&&['solicitado','apagado_confirmado','retirado_confirmado'].includes(result.estado)){
       device.estado=result.estado==='solicitado'?'revocado':result.estado;
       device.accion=result.accion;
      }else errors.add(d.equipo);
     }catch{errors.add(d.equipo);}finally{busy.delete(d.equipo);render();}
    });
    card.append(button);
   }
   root.append(card);
  }
 }
 render();return {render};
}
