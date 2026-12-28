(() => {
'use strict';
const $=id=>document.getElementById(id);
const windowId=new URLSearchParams(location.search).get('v');
const valid=x=>typeof x==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(x);
let sb=null,session=null,timer=null,active=false,started=false,running=false,etag=null,deadline=Infinity,requests=0,lastRequest=0,epoch=0;
const renderControls=()=>{$('start').disabled=started||!valid(windowId);$('stop').disabled=!active;};
const stop=message=>{active=false;epoch++;clearTimeout(timer);timer=null;sb?.auth.stopAutoRefresh?.();$('status').textContent=message;renderControls();};
function schedule(){
 clearTimeout(timer);timer=null;
 if(!active||running||document.hidden)return;
 const wait=Math.max(0,lastRequest+Number($('cadence').value)-Date.now()),remaining=deadline-Date.now();
 if(remaining<=0){stop('Ventana finalizada. No se realizaron más consultas.');return;}
 timer=setTimeout(()=>{if(Date.now()>=deadline)stop('Ventana finalizada. No se realizaron más consultas.');else void read();},Math.min(wait,remaining));
}
async function read(){
 if(!active||running||document.hidden||Date.now()>=deadline)return;
 running=true;const mine=epoch,begin=Date.now();lastRequest=begin;
 try{
  const r=await sb.rpc('gestlok_chat_wai_diagnostico_resumen',{p_ventana:windowId,p_sesion:session,p_etag:etag});
  if(mine!==epoch||!active)return;
  if(r.error||!r.data||r.data.ok!==true||r.data.senal!=='pausada_ficticia'||typeof r.data.etag!=='string')throw Error('Diagnóstico no disponible');
  const d=r.data,elapsed=Date.now()-begin;requests++;etag=d.etag;
  deadline=Date.now()+Math.max(0,Math.min(900000,Number(d.vence_en_ms)||0)-elapsed);
  $('calls').textContent=String(requests);$('rows').textContent=d.sin_cambios?'Sin cambios':String(d.filas);
  $('metadata').textContent=String(d.metadata_bytes)+' B';$('payload').textContent=String(new TextEncoder().encode(JSON.stringify(d)).length)+' B';
  $('latency').textContent=d.consulta_ms+' ms / '+elapsed+' ms';$('quota').textContent=d.restantes_sesion+' / '+d.restantes_ventana;
  if(d.restantes_sesion<=0||d.restantes_ventana<=0||Date.now()>=deadline){stop('Diagnóstico finalizado por límite de la ventana. Sin nuevas consultas.');return;}
  $('status').textContent='Medición activa · WhatsApp en pausa · '+($('cadence').value==='30000'?'pantalla activa':'reposo');
 }catch{if(mine===epoch&&active)stop('Diagnóstico no disponible o sin permiso. Se detuvo sin reintentar.');}
 finally{running=false;if(mine===epoch&&active)schedule();}
}
$('start').addEventListener('click',()=>{
 if(started||!valid(windowId)||document.hidden)return;started=true;active=true;renderControls();
 try{const C=window.GESTLOK_CHAT_CONFIG;session=crypto.randomUUID();sb=window.supabase.createClient(C.url,C.key,{auth:{persistSession:true,autoRefreshToken:false,detectSessionInUrl:false}});void read();}
 catch{stop('No se pudo iniciar el diagnóstico. No se realizaron consultas adicionales.');}
});
$('stop').addEventListener('click',()=>stop('Medición de esta pantalla detenida. WhatsApp sigue apagado.'));
$('cadence').addEventListener('change',()=>{if(active)schedule();});
document.addEventListener('visibilitychange',()=>{if(document.hidden){clearTimeout(timer);timer=null;if(active)$('status').textContent='Pestaña oculta · sin consultas automáticas';}else if(active){$('status').textContent='Medición en espera de la próxima lectura';lastRequest=Date.now();schedule();}});
window.addEventListener('pagehide',()=>{active=false;epoch++;clearTimeout(timer);sb?.auth.stopAutoRefresh?.();});
if(!valid(windowId))$('status').textContent='Falta una ventana de diagnóstico autorizada. No se hicieron consultas.';
renderControls();
})();