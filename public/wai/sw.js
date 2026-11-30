/* GESTLOK WAI · app instalable. Sin caché de datos: todo pasa por la red
 * (conversaciones y pedidos siempre al día). Sin conexión muestra un aviso. */
const OFFLINE='<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>GESTLOK WAI · Sin conexión</title><body style="font:16px system-ui;margin:0;display:grid;place-items:center;min-height:100vh;background:#f4f7fb;color:#142d44"><main style="max-width:420px;padding:24px;text-align:center"><h1 style="font-size:22px">Sin conexión</h1><p>GESTLOK WAI necesita internet para mostrar tus conversaciones. Revisá la conexión y volvé a intentar.</p><p><a href="/wai/" style="color:#142d44;font-weight:700">Reintentar</a></p></main></body></html>';
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
self.addEventListener('fetch',e=>{
  if(e.request.mode!=='navigate')return;
  e.respondWith(fetch(e.request).catch(()=>new Response(OFFLINE,{headers:{'content-type':'text/html; charset=utf-8'}})));
});

/* Avisos de pedidos con WAI cerrado (servidor gestlok-push). Sin datos del cliente. */
self.addEventListener('push',e=>{
 let d={};try{d=e.data?e.data.json():{};}catch{}
 const slug=typeof d.view==='string'&&(/^[a-z0-9]+(-[a-z0-9]+)*$/).test(d.view)&&d.view.length<=60?d.view:null;
 const title=String(d.title||'GESTLOK WAI · Pedido para confirmar').slice(0,90),body=String(d.body||'Abrí WAI para revisarlo.').slice(0,180);
 e.waitUntil(self.registration.showNotification(title,{body,tag:String(d.tag||'gestlok-wai-pedido').slice(0,80),icon:'/chat/gestlok-monograma.svg',badge:'/icons/gestlok-favicon-v2-32.png',renotify:true,requireInteraction:true,data:{local:slug}}));
});

self.addEventListener('notificationclick',e=>{
 e.notification.close();
 const local=e.notification.data?.local;
 const ok=typeof local==='string'&&(/^[a-z0-9]+(-[a-z0-9]+)*$/).test(local)&&local.length<=60;
 const href=new URL(ok?'/wai/?local='+encodeURIComponent(local):'/wai/',self.location.origin).href;
 e.waitUntil(self.clients.matchAll({type:'window',includeUncontrolled:true}).then(async clients=>{
  const existing=clients.find(c=>c.url===href);
  if(existing)return existing.focus();
  return self.clients.openWindow(href);
 }));
});
