/* Real browser UI helper; fictitious data and no RPC/backend. */
describe('WAI organization controls on mobile',()=>{
 it('old labels, alias form and explicit action controls fit 375px',()=>{
  cy.viewport(375,800);
  cy.intercept('/__wai-org-qa.html',{headers:{'content-type':'text/html'},body:'<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/chat/wai/wai.css"><link rel="stylesheet" href="/chat/wai/comercial/organizacion.css"></head><body><main id="qa" style="padding:12px"><div id="inbox"></div><div id="actions"></div><div id="form"></div><div id="history"></div></main><script type="module" src="/__wai-org-qa.mjs"></script></body></html>'});
  cy.intercept('/__wai-org-qa.mjs',{headers:{'content-type':'application/javascript'},body:`
   import{organizationInboxControls,organizationContactControls,organizationAliasForm,organizationHistoryControls}from'/chat/wai/comercial/organizacion.mjs';
   const el=(tag,attrs={},...children)=>{const e=document.createElement(tag);for(const[k,v]of Object.entries(attrs))if(v!=null)e.setAttribute(k,v);for(const c of children)if(c!=null)e.append(c instanceof Node?c:document.createTextNode(String(c)));return e;};
   const btn=(label,fn,disabled=false)=>{const e=el('button',{type:'button',class:'btn'},label);e.disabled=!!disabled;e.addEventListener('click',fn);return e;};
   window.orgCalls=[];const panel={state:()=>({archivo:false,hasMore:true,hasOlder:true}),showArchived:async v=>window.orgCalls.push(['archivo',v]),loadMore:async()=>window.orgCalls.push(['mas']),loadOlderMessages:async()=>window.orgCalls.push(['historial']),organize:async(...a)=>{window.orgCalls.push(a);return true;}};
   const contact={clave:'AR:1100000000',telefono:'5491100000000',alias:null,no_leido:true,pendiente:true,archivado:false};
   document.getElementById('inbox').append(organizationInboxControls({el,actionBtn:btn,panel}));
   const form=document.getElementById('form');
   document.getElementById('actions').append(organizationContactControls({el,actionBtn:btn,panel,contact,mayManage:true,confirm:()=>true,editAlias:c=>form.replaceChildren(organizationAliasForm({el,actionBtn:btn,panel,contact:c,onClose:()=>form.replaceChildren()}))}));
   document.getElementById('history').append(organizationHistoryControls({el,actionBtn:btn,panel}));
  `});
  cy.visit('/__wai-org-qa.html');cy.contains('button','Archivadas').click();cy.contains('button','Ver más conversaciones').click();cy.contains('button','Asignar alias').click();
  cy.get('[aria-label="Alias del contacto"]').type('Cliente de ensayo');cy.contains('button','Guardar alias').click();cy.get('#form').should('be.empty');
  cy.contains('button','Marcar atendido').click();cy.contains('button','Marcar como leído').click();cy.contains('button','Archivar conversación').click();cy.contains('button','Ver mensajes anteriores').click();
  cy.window().then(w=>{expect(w.document.documentElement.scrollWidth).to.be.at.most(w.innerWidth);expect(w.orgCalls).to.deep.equal([['archivo',true],['mas'],['AR:1100000000','alias','Cliente de ensayo'],['AR:1100000000','atender'],['AR:1100000000','leer'],['AR:1100000000','archivar'],['historial']]);});
 });
});
