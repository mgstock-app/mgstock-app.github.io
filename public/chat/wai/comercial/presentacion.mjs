// Visual-only state labels. No network, storage, polling or inferred delivery.
export function contactStatus(row={}){
 if(row.pendiente===true)return 'Solicita atención humana';
 if(row.manual===true)return 'Atención humana activa';
 if(row.manual===false)return 'Atención automática';
 return 'Conversación';
}
export function activityLabel(v){
 if(typeof v!=='string')return '';
 const d=new Date(v);if(!Number.isFinite(d.getTime()))return '';
 return 'Última actividad: '+new Intl.DateTimeFormat('es-AR',{timeZone:'America/Argentina/Buenos_Aires',day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}).format(d);
}
export function messageStatus(m={}){
 if(m.direccion==='entrada')return m.estado==='recibido'?'Recibido':'Estado sin confirmar';
 return ({pendiente:'Pendiente de envío',reservado:'En preparación para enviar',enviado:'Enviado · entrega sin confirmar',entregado:'Entregado',incierto:'Envío sin confirmar',cancelado:'Cancelado'})[m.estado]||'Estado sin confirmar';
}
