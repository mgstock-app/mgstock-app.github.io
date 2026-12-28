/* global cy,describe,it,expect */
const mock=(closed=false)=>`
window.calls=[];
window.fakeState={nombre:'Local ficticio',restante_ms:300000,listo:true,imagenes:true,manual:false,pendiente:true,retira:'Aviso ficticio',publicidad:{lista:true,version:'00000000-0000-4000-8000-000000000060',texto:'Texto ficticio',tiene_foto:true,estado:null},mensajes:[{direccion:'entrada',texto:'Hola de prueba',estado:'recibido'}]};
window.supabase={createClient(_url,_key,opts){
 window.clientOpts=opts;
 return {rpc:async(name,args)=>{
  window.calls.push({name,args});
  if(${closed})return {error:{message:'Ensayo cerrado'}};
  if(name!=='gestlok_chat_wai_operador_piloto')throw Error('RPC inesperada: '+name);
  if(args.p_accion==='estado')return {data:structuredClone(window.fakeState)};
  if(!args.p_confirmar||!args.p_evento)throw Error('Faltó confirmación');
  if(args.p_accion==='manual')window.fakeState.manual=true;
  if(args.p_accion==='asistido')window.fakeState.manual=false;
  if(args.p_accion==='atendido')window.fakeState.pendiente=false;
  if(args.p_accion==='publicidad'){window.fakeState.publicidad.lista=false;window.fakeState.publicidad.estado={estado:'pendiente'};}
  return {data:{ok:true}};
 }};
}};`;
function open(closed=false,slug='local-ficticio'){
 cy.viewport(390,844);cy.clock(Date.now(),['Date','setTimeout','clearTimeout']);
 cy.intercept({pathname:'/vendor/supabase.js'},{headers:{'content-type':'application/javascript'},body:mock(closed)});
 cy.intercept('POST','**/rest/v1/rpc/**',()=>{throw Error('Nunca debe llegar a Supabase real');});
 cy.visit('/wai/piloto-operador/?local='+encodeURIComponent(slug));
}
const calls=()=>cy.window().its('calls');
function confirm(id){
 cy.get('#'+id).click();
 cy.get('#confirmacion').should('be.visible');
 cy.get('#aceptar').click();
 cy.get('#estado').should('contain','Solicitud registrada');
 cy.get('#retira').should('be.disabled');
}
describe('WAI operador · entrada aislada, contacto ficticio',()=>{
 it('usa sólo RPC manual sin QR ni consulta automática, confirma y refleja las acciones en actualización explícita',()=>{
  open();cy.get('#retira').should('be.enabled');cy.get('#local').should('contain','Local ficticio');
  calls().should('have.length',1);
  cy.window().its('clientOpts.auth').should('include',{autoRefreshToken:false,detectSessionInUrl:false});
  cy.tick(30000);calls().should('have.length',1);
  cy.get('#retira').click();cy.get('#confirmacion-texto').should('have.text','Aviso ficticio');
  cy.get('#cancelar').click();calls().should('have.length',1);
  confirm('retira');calls().should('have.length',2).its('1.args').should('include',{p_slug:'local-ficticio',p_accion:'retira',p_confirmar:true});
  cy.get('#actualizar').click();cy.get('#publicidad').should('be.enabled');
  confirm('publicidad');calls().should('have.length',4).its('3.args').should('include',{p_accion:'publicidad',p_version:'00000000-0000-4000-8000-000000000060'});
  cy.get('#actualizar').click();cy.get('#publicidad-estado').should('contain','Publicidad en cola');cy.get('#publicidad').should('be.disabled');
  confirm('manual');cy.get('#actualizar').click();cy.get('#asistido').should('be.enabled');
  confirm('asistido');cy.get('#actualizar').click();cy.get('#atendido').should('be.enabled');
  confirm('atendido');cy.get('#actualizar').click();cy.get('#texto').should('be.enabled').type('Respuesta ficticia');
  confirm('mensaje');
  calls().then(list=>{
   expect(list.map(x=>x.args.p_accion)).to.deep.eq(['estado','retira','estado','publicidad','estado','manual','estado','asistido','estado','atendido','estado','mensaje']);
   for(const x of list){expect(x.name).to.eq('gestlok_chat_wai_operador_piloto');expect(x.args).not.to.have.property('p_piloto');expect(x.args).not.to.have.property('tester');}
   expect(list.at(-1).args.p_texto).to.eq('Respuesta ficticia');
  });
  cy.tick(300001);cy.get('#estado').should('contain','Ensayo finalizado');cy.get('#mensaje').should('be.disabled');cy.get('#mensajes').should('be.empty');calls().should('have.length',12);
 });
 it('ventana cerrada: una consulta inicial, sin reintentos ni botones disponibles',()=>{
  open(true);cy.get('#estado').should('contain','Ensayo cerrado');cy.get('#retira').should('be.disabled');cy.get('#publicidad').should('be.disabled');cy.tick(300001);calls().should('have.length',1);
 });
 it('slug inválido: ninguna consulta ni botones habilitados',()=>{
  open(false,'/no');cy.get('#estado').should('contain','Local inválido');cy.get('#retira').should('be.disabled');calls().should('have.length',0);
 });
});