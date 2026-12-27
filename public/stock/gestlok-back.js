/* GESTLOK mobile: a single history guard for the existing local workspace.
   No URL, auth, database or stock data is changed by this adapter. */
(()=>{
'use strict';
function create({win,doc,context,back,leave,canArm,enabled}){
 const history=win.history,token='gl-'+Date.now()+'-'+Math.random().toString(36).slice(2);
 let armed=false,handling=false,previous=[];
 const current=()=>history?.state||{};
 const overlay=s=>s.glOwnerPanel||s.glPilot||s.glMisProductos||s.glTiendaNube||s.glCajaApp;
 const available=()=>enabled()&&canArm()&&history&&typeof history.pushState==='function';
 function pushGuard(){history.pushState({...current(),glAppBackBase:null,glAppBackGuard:token},'');armed=true;}
 function arm(){
  if(!available()||handling||armed||overlay(current()))return;
  try{history.replaceState({...current(),glAppBackBase:token,glAppBackGuard:null},'');pushGuard();}catch{/* history can be disabled in embedded browsers */}
 }
 function record(from,to,local){
  if(!available()||handling||!local||from===to)return;
  const last=previous.at(-1);if(!last||last.view!==from||last.local!==local)previous.push({view:from,local});
  if(previous.length>30)previous.shift();
 }
 function reset(){previous=[];}
 function pop(event){
  if(!armed||event.state?.glAppBackBase!==token||!available())return;
  armed=false;handling=true;
  try{
   const c=context(),candidate=previous.at(-1);
   const prior=c.local&&candidate?.local===c.local?candidate.view:null;
   const outcome=back(prior);
   if(outcome==='exit'){reset();leave();return;}
   if(outcome==='view'&&prior)previous.pop();
   if(outcome==='hub')reset();
  }finally{handling=false;}
  try{pushGuard();}catch{/* normal browser navigation remains available */}
 }
 // A direct user gesture makes the guard a normal history entry, rather than
 // a synthetic redirect added during an unauthenticated page load.
 doc.addEventListener('click',arm,true);win.addEventListener('popstate',pop);
 return {record,reset,arm};
}
window.GestLokBack=Object.freeze({create});
})();
