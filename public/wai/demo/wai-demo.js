(()=>{'use strict';
const prices=[4000,8500,2000],names=['Empanada clásica','Pizza individual','Bebida'],qty=[0,0,0],total=document.getElementById('total'),send=document.getElementById('send'),order=document.getElementById('order'),state=document.getElementById('state'),badge=document.getElementById('pending-count');
const money=n=>'$ '+n.toLocaleString('es-AR');
const el=(tag,cls,txt)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(txt!=null)n.textContent=txt;return n;};
const examples=()=>[
 {id:101,name:'Lucía',items:['6 × Empanada clásica'],total:24000,mode:'Retiro',payment:'Efectivo',stage:'pending',time:'Recién'},
 {id:102,name:'Mateo',items:['1 × Pizza individual','2 × Bebida'],total:12500,mode:'Delivery',payment:'Transferencia',stage:'preparation',time:'Hace 4 min'},
 {id:103,name:'Sofía',items:['3 × Empanada clásica'],total:12000,mode:'Retiro',payment:'Efectivo',stage:'ready',time:'Hace 8 min'}
];
let orders=examples(),next=104;
const groups=[['pending','Pendientes de aceptar'],['preparation','En preparación'],['ready','Listos / En camino']];
function render(){
 badge.textContent=orders.filter(o=>o.stage==='pending').length;badge.hidden=Number(badge.textContent)===0;
 order.replaceChildren(...groups.map(([stage,label])=>{
  const col=el('section','demo-column '+stage),head=el('div','demo-column-head'),matches=orders.filter(o=>o.stage===stage);
  head.append(el('h4','',label),el('span','demo-count',matches.length));col.append(head);
  const cards=el('div','demo-cards');
  if(!matches.length)cards.append(el('p','demo-empty','Sin pedidos'));
  for(const o of matches){
   const card=el('article','demo-card'),items=el('ul','demo-items');
   card.append(el('h5','', '#'+o.id+' · '+o.name),el('small','',o.time),el('span','demo-mode',o.mode));
   for(const item of o.items)items.append(el('li','',item));
   card.append(items,el('small','','Pago: '+o.payment),el('strong','demo-total',money(o.total)));
   const readyText=o.mode==='Retiro'?'Listo para retirar':'En camino';
   if(stage==='ready')card.append(el('div','demo-done','✓ '+readyText));
   else{const action=el('button','demo-action',stage==='pending'?'Recibido y en preparación':readyText);action.type='button';action.addEventListener('click',()=>{
    o.stage=stage==='pending'?'preparation':'ready';state.textContent='Pedido #'+o.id+' · '+(o.stage==='preparation'?'En preparación':readyText)+' · Aviso simulado al cliente.';render();
   });card.append(action);}
   cards.append(card);
  }
  col.append(cards);return col;
 }));
}
function update(){const count=qty.reduce((a,b)=>a+b,0);total.textContent=count+' producto(s) · '+money(qty.reduce((sum,v,i)=>sum+v*prices[i],0));send.disabled=!count;}
document.querySelectorAll('[data-add]').forEach(b=>b.addEventListener('click',()=>{qty[Number(b.dataset.add)]++;update();}));
send.addEventListener('click',()=>{
 if(!qty.some(Boolean))return;
 const id=next++;
 orders.push({id,name:'Cliente demo',items:qty.map((n,i)=>n?n+' × '+names[i]:null).filter(Boolean),total:qty.reduce((sum,v,i)=>sum+v*prices[i],0),mode:'Retiro',payment:'Efectivo',stage:'pending',time:'Recién'});
 state.textContent='Pedido #'+id+' recibido automáticamente en el listado.';qty.fill(0);update();render();
});
document.getElementById('reset').addEventListener('click',()=>{qty.fill(0);update();orders=examples();next=104;state.textContent='';render();});
update();render();
})();
