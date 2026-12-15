/* global Cypress, cy, describe, it */
import { abrirLocal } from '../helpers/abrir-local';

describe('Gestlok Local · acceso a WAI en pestaña separada',()=>{
 Cypress.on('uncaught:exception',e=>{if(e.message.includes('Minified React error #418'))return false;});
 function login(email,allowed){
  cy.viewport(1366,900);
  cy.task('mockSupabase').then(body=>cy.intercept('GET','**/vendor/supabase.js',{statusCode:200,headers:{'content-type':'application/javascript'},body}).as('mockSupabase'));
  cy.intercept('**/*.supabase.co/**',{forceNetworkError:true});
  cy.visit('/login/');cy.wait('@mockSupabase');
  cy.get('.gl-intro',{timeout:15000}).should('not.be.visible');
  cy.window().should(w=>{
   expect(w.__rows).to.be.an('array');
   expect(w.GestLokNavContext).to.be.a('function');
   expect(w.GestLokSupabase.rpc).to.be.a('function');
  }).then(w=>{
   for(const local of ['munro','torcuato']){
    const col=local+'/hojas';
    if(!w.__rows.some(r=>r.col===col&&/^stock cajas$/i.test(r.data?.nombre||''))){
     w.__rows.push({col,id:'h-qa-wai-cajas',data:{nombre:'Stock Cajas',tipo:'lista',orden:3,oculta:false}});
    }
   }
   const base=w.GestLokSupabase.rpc.bind(w.GestLokSupabase);
   w.__waiMenuCalls=[];
   w.GestLokSupabase.rpc=(name,args)=>{
    if(name!=='gestlok_chat_wai_portal_inicio')return base(name,args);
    w.__waiMenuCalls.push(args.p_slug);
    const local=args.p_slug==='mi-gusto-munro'?'munro':'torcuato';
    return Promise.resolve({data:{locales:allowed.includes(local)?[{local_id:local,slug:args.p_slug,nivel:'configurar'}]:[]},error:null});
   };
   cy.stub(w,'open').as('openWai');
  });
  cy.get('#au-email').clear().type(email);
  cy.get('#au-pass').type('secreto1',{log:false});
  cy.get('#au-in button[type="submit"]').click();
 }
 function check(local){
  const slug='mi-gusto-'+local;
  cy.get('#snav > [data-wai-shortcut]',{timeout:15000}).should('be.visible').and('have.length',1)
   .prev().find('.nl').should('have.text','Stock Cajas');
  cy.location('href').then(before=>{
   cy.get('#snav > [data-wai-shortcut]').click();
   cy.get('@openWai').then(stub=>{expect(stub.callCount).to.eq(1);expect(stub.firstCall.args).to.deep.eq(['/wai/?local='+slug,'_blank','noopener,noreferrer']);});
   cy.location('href').should('eq',before);
  });
 }
 for(const local of ['munro','torcuato']){
  it('dueña: WAI '+local+' debajo de Stock Cajas',()=>{
   login('dueno@example.com',['munro','torcuato']);abrirLocal(local);check(local);
  });
  it('gerente: abre exclusivamente WAI '+local,()=>{
   login('gerente.'+local+'@example.com',[local]);check(local);
  });
 }
 it('no muestra WAI si el servidor no habilita la sucursal',()=>{
  login('gerente.munro@example.com',[]);
  cy.window().should(w=>expect(w.__waiMenuCalls).to.include('mi-gusto-munro'));
  cy.get('#snav > [data-wai-shortcut]').should('not.exist');
 });
});
