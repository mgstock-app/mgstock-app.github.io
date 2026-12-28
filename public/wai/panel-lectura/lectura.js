/* Diagnóstico independiente, sólo texto y acciones manuales. No habilita WhatsApp. */
(() => {
 'use strict';
 const root=document.getElementById('lectura');
 const C=window.GESTLOK_CHAT_CONFIG;
 const slug='mi-gusto-munro';
 const desde=Date.parse(C?.waiPanelLecturaMunroDesde),hasta=Date.parse(C?.waiPanelLecturaMunroHasta);
 const vigente=()=>Number.isFinite(desde)&&Number.isFinite(hasta)&&hasta>desde&&hasta-desde<=900000&&Date.now()>=desde&&Date.now()<hasta;
 if(C?.waiPanelLecturaMunro!==true||!vigente()||new URLSearchParams(location.search).get('local')!==slug){
   root.textContent='Panel de diagnóstico deshabilitado.';return;
 }
 const safe=(tag,text)=>{const element=document.createElement(tag);element.textContent=text;return element;};
 const status=safe('p','Comprobando acceso…');
 root.replaceChildren(safe('h1','WAI Munro · historial de solo lectura'),safe('p','WhatsApp suspendido. Actualización exclusivamente manual. Sin imágenes.'),status);
 let sb,local=null,busy=false,cursor=null,closed=false,expiryTimer=null;
 function close(){if(closed)return;closed=true;local=null;cursor=null;if(expiryTimer!==null)clearTimeout(expiryTimer);sb?.auth?.stopAutoRefresh?.();root.replaceChildren(safe('p','Diagnóstico cerrado. WhatsApp continúa suspendido.'));}
 expiryTimer=setTimeout(close,Math.max(0,hasta-Date.now()));
 const rows=document.createElement('ul');
 const reload=safe('button','Actualizar historial');const more=safe('button','Ver 25 mensajes anteriores');
 reload.disabled=true;more.disabled=true;
 root.append(reload,more,rows);
 async function page(append=false){
   if(closed||!vigente()){close();return;}
   if(!local||busy||(append&&!cursor))return;
   busy=true;reload.disabled=true;more.disabled=true;status.textContent='Consultando historial…';
   try{
     const c=append?cursor:null;
     const r=await sb.rpc('gestlok_chat_wai_historial_munro_lectura',{p_sucursal:local,p_antes:c?.fecha??null,p_antes_id:c?.id??null,p_limite:25});
     if(closed||!vigente()){close();return;}
     if(r.error?.code==='42501'){close();return;}
     if(r.error||!Array.isArray(r.data))throw Error('Lectura no disponible');
     const messages=r.data;
     if(!append)rows.replaceChildren();
     for(const m of messages)rows.append(safe('li',m.fecha+' · '+m.cliente+' · '+m.direccion+': '+m.texto));
     cursor=messages.length===25?messages.at(-1):null;status.textContent=messages.length?'Historial cargado.':'No hay más mensajes.';
   }catch{status.textContent='No se pudo leer el historial; no se reintenta automáticamente.';}
   finally{busy=false;if(!closed){reload.disabled=false;more.disabled=!cursor;}}
 }
 reload.addEventListener('click',()=>void page(false));more.addEventListener('click',()=>void page(true));
 async function init(){
   try{
     sb=window.supabase.createClient(C.url,C.key,{auth:{autoRefreshToken:false,persistSession:true,detectSessionInUrl:false}});
     const {data,error}=await sb.auth.getUser();
     if(closed||!vigente()){close();return;}
     if(error||!data?.user)throw Error('Sin sesión');
     const result=await sb.rpc('gestlok_chat_wai_portal_inicio',{p_slug:slug});
     if(closed||!vigente()){close();return;}
     const allowed=(result.data?.locales||[]).filter(s=>s.slug===slug&&['gestionar','configurar'].includes(s.nivel));
     if(result.error||allowed.length!==1)throw Error('Sin permiso');
     local=allowed[0].id;await page();
   }catch{status.textContent='Sin acceso al historial. Ingresá desde GESTLOK y volvé a intentar.';}
 }
 void init();
})();
