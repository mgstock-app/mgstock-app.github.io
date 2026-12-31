// Local UI cues derived exclusively from an already-returned first page.
// No RPC, polling, desktop notification, push, persistence or private preview.
const validKey=k=>typeof k==='string'&&/^(?:AR:[0-9]{10}|[+][1-9][0-9]{7,14}|[0-9]{8,18})$/.test(k);
export function inboxCueSummary(rows=[]){
 const visible=Array.isArray(rows)?rows.filter(r=>r&&validKey(r.clave)&&r.archivado!==true):[];
 const unread=visible.filter(r=>r.no_leido===true).length,attention=visible.filter(r=>r.pendiente===true).length;
 return {unread,attention,unreadLabel:unread?unread+' '+(unread===1?'conversación':'conversaciones')+' sin leer en esta página':'',attentionLabel:attention?attention+' requiere'+(attention===1?'':'n')+' atención humana en esta página':''};
}
export function contactCue(row={}){
 const unread=row.no_leido===true, attention=row.pendiente===true;
 return {className:'chat-row'+(unread?' unread':'')+(attention?' needs-human':''),unread,attention,unreadLabel:unread?'Sin leer':'',attentionLabel:attention?'Solicita atención humana':''};
}
// Browser-generated brief non-musical tone; starts solely from a dedicated opt-in click.
export function createBrowserCueTone({Audio=globalThis.AudioContext||globalThis.webkitAudioContext}={}){
 let context=null;
 return {
  async enable(){try{if(!Audio)return false;context=context||new Audio();await context.resume();return context.state==='running';}catch{return false;}},
  async play(){if(!context||context.state!=='running')return false;try{const oscillator=context.createOscillator(),gain=context.createGain(),at=context.currentTime;oscillator.type='sine';oscillator.frequency.setValueAtTime(660,at);gain.gain.setValueAtTime(.0001,at);gain.gain.exponentialRampToValueAtTime(.07,at+.015);gain.gain.exponentialRampToValueAtTime(.0001,at+.16);oscillator.connect(gain);gain.connect(context.destination);oscillator.start(at);oscillator.stop(at+.17);return true;}catch{return false;}},
  close(){const c=context;context=null;if(c)void c.close().catch(()=>{});}
 };
}
// Event source must be a fresh first-page response (not local patches, pagination,
// selected-hilo, archive, initial load, or sin_cambios). Coarse unread transition
// is conservative when backend exposes only booleans rather than incoming IDs.
export function createInboxCues({visible=()=>!globalThis.document?.hidden,tone=createBrowserCueTone(),onCue=()=>{},onState=()=>{}}={}){
 let sound=false,closed=false,baseline=null,lastAlertKey=null,epoch=0;
 const state=()=>({enabled:sound,label:sound?'Desactivar sonido':'Activar sonido'});
 async function enable(){if(closed||!visible())return false;const mine=++epoch;const ok=await tone.enable();if(closed||mine!==epoch||!visible())return false;sound=ok===true;onState(state());return sound;}
 function disable(){epoch++;sound=false;onState(state());}
 function reset(){baseline=null;lastAlertKey=null;}
 function visibilityChanged(){if(!visible())reset();}
 function observe(rows,{fresh=false,firstPage=false,archived=false,paused=true,selected=false}={}){
  if(closed||!visible()||paused||archived||selected||!firstPage){reset();return false;}
  if(!fresh||!Array.isArray(rows))return false;
  const next=new Map(rows.slice(0,25).filter(r=>validKey(r?.clave)&&r.archivado!==true).map(r=>[r.clave,{unread:r.no_leido===true,attention:r.pendiente===true}]));
  const before=baseline;baseline=next;if(!before)return false;
  // Existing contact gained unread/attention. A newly visible page row may be a
  // shifted older conversation, so never infer a new arrival from position alone.
  const transitions=[...next].filter(([key,c])=>{const p=before.get(key);return p&&((!p.unread&&c.unread)||(!p.attention&&c.attention));});
  if(!transitions.length){lastAlertKey=null;return false;}
  const key=transitions.map(([k,c])=>k+':'+Number(c.unread)+Number(c.attention)).sort().join('|');
  if(key===lastAlertKey)return false;lastAlertKey=key;
  onCue({text:'Hay conversaciones nuevas sin leer o que requieren atención.',count:transitions.length});
  if(sound&&visible())void Promise.resolve(tone.play()).catch(()=>{});
  return true;
 }
 function close(){closed=true;disable();reset();tone.close?.();}
 return {state,enable,disable,observe,visibilityChanged,reset,close};
}
export function inboxCueControls({el,actionBtn,cues,rows=[]}){
 const data=inboxCueSummary(rows);
 return el('div',{class:'wai-cue-controls'},el('div',{class:'wai-cue-summary','aria-live':'polite'},data.unreadLabel?el('span',{class:'unread-summary'},data.unreadLabel):null,data.attentionLabel?el('span',{class:'human-label'},data.attentionLabel):null),
 actionBtn(cues.state().label,()=>{if(cues.state().enabled)cues.disable();else void cues.enable();}));
}
