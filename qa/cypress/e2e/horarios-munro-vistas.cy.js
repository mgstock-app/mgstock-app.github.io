/* global Cypress, describe, it, cy, expect */
const key="sb-vgsepaaewbctjsjcpeta-auth-token";
const user={id:"00000000-0000-4000-8000-000000000001",email:"manager@example.invalid",aud:"authenticated",role:"authenticated",app_metadata:{},user_metadata:{},created_at:"2026-01-01T00:00:00Z"};
const token="eyJhbGciOiJIUzI1NiJ9."+btoa(JSON.stringify({sub:user.id,exp:Math.floor(Date.now()/1000)+3600}))+".synthetic";
const SEMANA="2026-11-09";
const personas=()=>Array.from({length:8},(_,i)=>({id:i+1,nombre:"",modalidad:i<3?"turno":"hora",estado:"activo"}));
const tabla=(value)=>({values:[["Colaborador","Lunes"],["Persona ficticia",value]],backgrounds:[["#1e2f52","#1e2f52"],["#ffffff","#ffffff"]],colors:[["#ffffff","#ffffff"],["#222222","#222222"]],headerRows:1,merges:[]});
function iniciar({editable=true,precargados=[],diasFeriados=[],antesDeGuardar=()=>null,demoraGuardado=0,mensual=false}={}){
 let empleados=personas().map(p=>{const origen=precargados.find(r=>r.id===p.id);return {...p,nombre:origen?.nombre||"",estado:origen?.estado||p.estado,inactivo_desde:origen?.inactivo_desde||null};});
 let registros=[...precargados],ultimo=null,feriados=[...diasFeriados],feriadosVersion=feriados.length?1:0;
 let cierres=[],archivo=[],cierreEnviado=null;
 cy.intercept("**/*.supabase.co/**",req=>{
  const path=req.url;
  if(path.includes("/auth/v1/user"))return req.reply(user);
  if(path.includes("/rpc/rm_app_me"))return req.reply({...user,user_id:user.id,display_name:"Gerente ficticio",status:"approved",role:null,gestlok_gerente:{local_ids:["munro"]}});
  if(path.includes("/rpc/rm_app_branch_schedule_links"))return req.reply([]);
  if(path.includes("/rpc/rm_munro_mensual_planilla_anterior"))return req.reply(tabla("4:00"));
  if(path.includes("/rpc/rm_munro_resumen_mensual")){
   if(!mensual)return req.reply({body:null,statusCode:200});
   if(!req.body?.p_mes)return req.reply({meses:["2026-12-01","2026-11-01"]});
   return req.reply({mes:req.body.p_mes,hoy:"2026-12-01",filas:[{id:1,nombre:"Persona ficticia mensual",semana:"2026-11-30",cerrada:true,feriados:["2026-12-01"],feriados_habilitados:null,dias:{"2026-11-30":{tm_e:"09:00",tm_s:"12:00",tt_no_trabaja:true},"2026-12-01":{tm_e:"09:00",tm_s:"13:00",tt_no_trabaja:true}}},{id:2,nombre:"Persona ficticia por turno",modalidad:"turno",semana:"2026-11-30",cerrada:true,feriados:["2026-12-01"],dias:{"2026-12-01":{tm_e:"09:00",tm_s:"13:00",tt_e:"19:00",tt_s:"23:00"}}}]});
  }
  if(path.includes("/rpc/rm_munro_horarios_obtener")){
   const actual=req.body?.p_semana||SEMANA;
   return req.reply({
     semana:actual,
     personas:cierres.length&&actual>cierres[0]?empleados.filter(p=>p.estado!=="inactivo"):empleados,
     planillas:cierres.includes(actual)?archivo:actual===SEMANA?registros:[],
     historial:archivo,puede_editar:editable,semana_cerrada:cierres.includes(actual),cierres,
     feriados,feriados_version:feriadosVersion,feriados_historial:{}
   });
  }
  if(path.includes("/rpc/rm_munro_horarios_finalizar_semana")){
    cierreEnviado=req.body;
    if(cierres.includes(req.body.p_semana))return req.reply({message:"Semana ya cerrada"},400);
    cierres=[req.body.p_semana];
    archivo=[...registros];
    const siguiente=new Date(req.body.p_semana+"T12:00:00Z");
    siguiente.setUTCDate(siguiente.getUTCDate()+7);
    return req.reply({ok:true,archivado:true,siguiente_semana:siguiente.toISOString().slice(0,10)});
  }
  if(path.includes("/rpc/rm_munro_horarios_corregir_cierre")){
    ultimo=req.body;
    const i=archivo.findIndex(x=>x.id===req.body.p_persona);
    if(i<0)return req.reply({message:"Colaborador fuera del cierre"},400);
    if(archivo[i].version!==req.body.p_version)return req.reply({message:"Versión desactualizada"},409);
    archivo[i]={...archivo[i],datos:req.body.p_datos,version:archivo[i].version+1};
    return req.reply({ok:true,id:req.body.p_persona,version:archivo[i].version,corregido:true});
   }
   if(path.includes("/rpc/rm_munro_horarios_feriados_guardar")){
    feriados=req.body.p_dias;feriadosVersion+=1;
    return req.reply({ok:true,version:feriadosVersion,dias:feriados});
   }
   if(path.includes("/rpc/rm_munro_horarios_guardar")){
   ultimo=req.body;
   const fallo=antesDeGuardar(req.body);
   if(fallo)return req.reply({statusCode:503,body:{message:fallo}});
   const i=empleados.findIndex(x=>x.id===req.body.p_persona);
   empleados[i]={...empleados[i],nombre:req.body.p_nombre,estado:req.body.p_estado,
     inactivo_desde:req.body.p_estado==="inactivo"?req.body.p_datos?.[SEMANA]?.inactivo_desde:null};
   const registro={id:req.body.p_persona,semana:req.body.p_semana,datos:req.body.p_datos,nombre:req.body.p_nombre,
     modalidad:empleados[i].modalidad,version:(registros.find(x=>x.id===req.body.p_persona)?.version||0)+1};
   registros=[...registros.filter(x=>x.id!==registro.id),registro];
   return req.reply({delay:demoraGuardado,body:{ok:true,version:registro.version,id:registro.id}});
  }
  if(path.includes("/rpc/rm_munro_horarios_agregar")){
   const nuevo={id:empleados.length+1,nombre:req.body.p_nombre,modalidad:"hora",estado:"activo"};
   empleados.push(nuevo);return req.reply(nuevo);
  }
  if(path.includes("/rpc/rm_horarios_locales"))return req.reply([{local_id:"munro",local_name:"Munro",conectado:true,ultimo_envio_at:"2026-11-02T15:19:00Z",puede_administrar:false,puede_archivar:true}]);
  if(path.includes("/rpc/rm_horarios_historial"))return req.reply([{desde:"2026-10-19",hasta:"2026-10-25",archivo_id:"00000000-0000-4000-8000-000000000002",filas:[{colaborador:"Persona ficticia",total:"40"}],recibido_at:"2026-11-02T10:00:00Z",actualizaciones:1,pagos:{}}]);
  if(path.includes("/rpc/rm_horarios_tabla"))return req.reply({tabla:tabla("40:00"),filas:[{colaborador:"Persona ficticia",total:"40"}],tiene_pdf:true});
  return req.reply([]);
 });
 cy.visit("/empleados/",{onBeforeLoad(w){w.localStorage.setItem(key,JSON.stringify({access_token:token,refresh_token:"synthetic",token_type:"bearer",expires_at:Math.floor(Date.now()/1000)+3600,expires_in:3600,user}));}});
 let reloj;
 cy.clock(new Date("2026-11-12T15:00:00Z").getTime(),["Date","setInterval","clearInterval"]).then(v=>{reloj=v;});
 cy.get(".gl-gerente__sidebar").contains("button","Horarios",{timeout:15000}).click();
 return Object.assign(()=>ultimo,{ultimoCierre:()=>cierreEnviado,cierres:()=>cierres,archivo:()=>archivo,
  cambiarFecha:fecha=>cy.then(()=>reloj.setSystemTime(new Date(fecha).getTime())).then(()=>cy.tick(30000))});
}
describe("Mi Gusto Munro · Horarios nativos de colaboradores",()=>{
 Cypress.on("uncaught:exception",e=>e.message.includes("Minified React error #418")?false:undefined);
 it("OK por franja oculta solo esa pareja y permite recuperarla sin alterar otros días ni personas",()=>{
  cy.viewport(1320,900);
  const ultimo=iniciar({precargados:[
   {id:1,nombre:"Gerente ficticia",modalidad:"turno",version:1,semana:SEMANA,datos:{
    [SEMANA]:{tm_no_trabaja:true,tt_e:"19:00",tt_s:"23:30"},
    "2026-11-10":{tm_no_trabaja:true,tt_no_trabaja:true}}},
   {id:4,nombre:"Colaborador ficticio",modalidad:"hora",version:1,semana:SEMANA,datos:{
    [SEMANA]:{tt_no_trabaja:true,tm_e:"11:00",tm_s:"14:00"}}}
  ]});
  const celda=(id,fecha=SEMANA)=>cy.get(".mhs-tabla #mhs-celda-"+id+"-"+fecha);
  const ok=(turno)=>'button[aria-label^="'+turno+' · No trabaja"]';
  celda(1).find('input[type="time"]').should("have.length",2);
  celda(1).find('input[aria-label^="Entrada TM"]').should("not.exist");
  celda(1).find('input[aria-label^="Entrada TT"]').should("have.value","19:00");
  celda(1).find(ok("Mañana")).should("have.attr","aria-pressed","true").click();
  celda(1).find('input[type="time"]').should("have.length",4);
  celda(1).find('input[aria-label^="Entrada TM"]').should("be.visible").and("have.value","");
  celda(1).find(ok("Mañana")).should("have.attr","aria-pressed","false").click();
  celda(1).find('input[type="time"]').should("have.length",2);
  celda(4).find('input[type="time"]').should("have.length",2);
  celda(4).find('input[aria-label^="Entrada TM"]').should("have.value","11:00");
  celda(4).find('input[aria-label^="Entrada TT"]').should("not.exist");
  celda(1,"2026-11-10").find('input[type="time"]').should("have.length",0);
  celda(1,"2026-11-10").find(ok("Noche")).click();
  celda(1,"2026-11-10").find('input[type="time"]').should("have.length",2);
  celda(1,"2026-11-10").find('input[aria-label^="Entrada TT"]').should("be.visible");
  cy.get(".mhs-guardar").click();
  cy.wrap(null).should(()=>{
   expect(ultimo().p_persona).to.eq(1);
   expect(ultimo().p_datos[SEMANA]).to.include({tm_no_trabaja:true,tt_e:"19:00",tt_s:"23:30"});
   expect(ultimo().p_datos["2026-11-10"]).to.include({tm_no_trabaja:true,tt_no_trabaja:false});
  });
 });
 it("móvil: no ocupa espacio de los turnos confirmados y el OK sigue accesible",()=>{
  // Entrar desde la barra lateral de escritorio, como los demás ensayos del módulo;
  // el menú lateral no es accionable a 390px. Evaluar todos los turnos en el viewport móvil.
  cy.viewport(1320,900);
  iniciar({precargados:[{id:1,nombre:"Persona ficticia",modalidad:"turno",version:1,semana:SEMANA,
   datos:{[SEMANA]:{tm_no_trabaja:true,tt_no_trabaja:true}}}]});
  cy.viewport(390,844);
  const tarjeta=()=>cy.get('.mhs-movil-lista [data-mhs-persona="1"]');
  tarjeta().find(".mhs-card-expandir").click();
  tarjeta().find('input[type="time"]').should("not.exist");
  tarjeta().find(".mhs-hora-oculta").should("not.be.visible");
  tarjeta().find('button[aria-label^="Noche · No trabaja"]').should("have.attr","aria-pressed","true").click();
  tarjeta().find('input[type="time"]').should("have.length",2);
  tarjeta().find('input[aria-label^="Entrada TT"]').should("be.visible");
  tarjeta().find('button[aria-label^="Noche · No trabaja"]').click();
  tarjeta().find('input[type="time"]').should("not.exist");
 });
 it("semana abierta: edición directa y Guardar manual para todo el personal",()=>{
  cy.viewport(1320,900);const ultimo=iniciar({precargados:[
   {id:1,nombre:"Lucía",modalidad:"turno",version:1,semana:SEMANA,datos:{}},
   {id:4,nombre:"Julieta",modalidad:"hora",version:1,semana:SEMANA,datos:{}}
  ]});
  cy.contains("button","Modificar").should("not.exist");
  cy.get(".mhs-guardar").should("be.visible").and("be.enabled");
  cy.get(".mhs-tabla tbody tr").eq(0).find('input[type="time"]').first().should("be.enabled").type("09:00");
  cy.get(".mhs-tabla tbody tr").eq(3).find('input[type="time"]').first().should("be.enabled");
  cy.get(".mhs-guardado-flotante",{timeout:15000}).should("contain.text","Guardado automáticamente");
  cy.wrap(null).should(()=>expect(ultimo().p_persona).to.eq(1));
  cy.get(".mhs-tabla tbody tr").eq(0).find('input[type="time"]').first().should("be.enabled");
 });
 it("Guardar confirma el servidor y conserva los horarios al volver a abrir la semana",()=>{
  cy.viewport(1320,900);
  const ultimo=iniciar({precargados:[{id:1,nombre:"Lucía",modalidad:"turno",version:1,semana:SEMANA,datos:{}}]});
  cy.get(".mhs-tabla tbody tr").first().find('input[type="time"]').first().type("09:00");
  cy.get(".mhs-guardar").click();
  cy.get(".mhs-guardado-flotante").should("contain.text","Guardado exitoso");
  cy.wrap(null).should(()=>expect(ultimo().p_datos[SEMANA].tm_e).to.eq("09:00"));
  cy.get('button[aria-label="Semana anterior"]').click();
  cy.get(".mhs-semana").should("contain.text","02/11 al 08/11");
  cy.get('button[aria-label="Semana siguiente"]').click();
  cy.get(".mhs-tabla tbody tr").first().find('input[type="time"]').first().should("have.value","09:00");
 });
 it("Guardar confirma una semana ya sincronizada en un aviso visible junto al botón",()=>{
  cy.viewport(1320,900);
  const ultimo=iniciar({precargados:[{id:4,nombre:"Julieta",modalidad:"hora",version:1,semana:SEMANA,
   datos:{[SEMANA]:{descanso:"off"},"2026-11-10":{tt_e:"18:45",tt_s:"23:30"}}}]});
  cy.get(".mhs-guardar").click();
  cy.get(".mhs-toolbar .mhs-guardado-en-linea").should("be.visible").and("contain.text","Se guardó con éxito");
  cy.wrap(null).should(()=>expect(ultimo()).to.eq(null));
  // El OFF se muestra y se suma en la semana, no altera las horas trabajadas.
  cy.get(".mhs-tabla tbody tr").eq(3).find(".mhs-horas-dia").first().should("contain.text","4:30 h · OFF");
  cy.get(".mhs-tabla tbody tr").eq(3).find(".mhs-total-nombre").should("contain.text","9:15 h");
  cy.get(".mhs-pestanas").contains("button","Resumen semanal").click();
  cy.get(".mhs-resumen-semanas .mhs-semana-item").first().click();
  cy.get(".mhs-resumen > .mhs-colab").contains("summary","Julieta").click();
  cy.get('input[aria-label="OFF de Julieta"]').should("have.value","4:30");
  cy.get(".mhs-liquidacion").should("contain.text","4:45");
 });
 it("Guardar no informa éxito si el servidor falla y permite reintentar sin perder datos",()=>{
  cy.viewport(1320,900);
  let fallo=true;
  const ultimo=iniciar({precargados:[{id:1,nombre:"Lucía",modalidad:"turno",version:1,semana:SEMANA,datos:{}}],
    antesDeGuardar:()=>fallo?"Conexión interrumpida":null});
  cy.get(".mhs-tabla tbody tr").first().find('input[type="time"]').first().type("09:00");
  cy.get(".mhs-guardar").click();
  cy.get(".mhs-guardado-flotante--error").should("contain.text","Cambios sin guardar").and("not.contain.text","Guardado exitoso");
  cy.get(".mhs-tabla tbody tr").first().find('input[type="time"]').first().should("have.value","09:00");
  cy.then(()=>{fallo=false;});
  cy.get(".mhs-guardar").click();
  cy.get(".mhs-guardado-flotante").should("contain.text","Guardado exitoso");
  cy.wrap(null).should(()=>expect(ultimo().p_datos[SEMANA].tm_e).to.eq("09:00"));
 });
 it("una edición posterior de otro colaborador no se pierde durante el guardado",()=>{
  cy.viewport(1320,900);
  const ultimo=iniciar({precargados:[
   {id:1,nombre:"Lucía",modalidad:"turno",version:1,semana:SEMANA,datos:{}},
   {id:2,nombre:"Julia",modalidad:"turno",version:1,semana:SEMANA,datos:{}}
  ],demoraGuardado:2000});
  cy.get(".mhs-tabla tbody tr").eq(0).find('input[type="time"]').first().type("09:00");
  cy.get(".mhs-tabla tbody tr").eq(1).find('input[type="time"]').first().type("10:00");
  cy.get(".mhs-guardar").click();
  cy.get(".mhs-guardar").should("be.disabled");
  cy.get(".mhs-tabla tbody tr").eq(1).find('input[type="time"]').eq(1).type("14:00");
  cy.get(".mhs-guardado-flotante",{timeout:15000}).should("contain.text","Guardado exitoso");
  cy.wrap(null).should(()=>{
   expect(ultimo().p_persona).to.eq(2);
   expect(ultimo().p_datos[SEMANA].tm_e).to.eq("10:00");
   expect(ultimo().p_datos[SEMANA].tm_s).to.eq("14:00");
  });
 });
 it("resumen de la semana abierta: OFF editable sin Modificar",()=>{
  cy.viewport(1320,900);const ultimo=iniciar({precargados:[
   {id:1,nombre:"Lucía",modalidad:"turno",version:1,semana:SEMANA,datos:{}},
   {id:4,nombre:"Julieta",modalidad:"hora",version:1,semana:SEMANA,datos:{}}
  ]});
  cy.get(".mhs-pestanas").contains("button","Resumen semanal").click();
  cy.get(".mhs-resumen-semanas .mhs-semana-item").first().click();
  cy.get(".mhs-resumen > .mhs-colab").should("have.length",2);
  cy.get(".mhs-resumen > .mhs-colab").each($el=>cy.wrap($el).find("summary").click());
  cy.get(".mhs-resumen .mhs-editar-persona").should("not.exist");
  cy.get('input[aria-label="OFF de Lucía"]').should("be.enabled").clear().type("2");
  cy.get('input[aria-label="OFF de Julieta"]').should("be.enabled");
  cy.get(".mhs-guardado-flotante",{timeout:15000}).should("contain.text","Guardado automáticamente");
  cy.wrap(null).should(()=>expect(ultimo().p_datos[SEMANA].off).to.eq("2"));
 });
 it("autoguardado no quita el foco ni provoca saltos al sincronizar",()=>{
  cy.viewport(1320,900);iniciar({precargados:[
   {id:1,nombre:"Lucía",modalidad:"turno",version:1,semana:SEMANA,datos:{}}
  ]});
  cy.get(".mhs-tabla tbody tr").first().find('input[type="time"]').first().as("hora");
  cy.get("@hora").type("09:00").should("have.value","09:00");
  cy.get(".mhs-guardado-flotante",{timeout:15000}).should("contain.text","Guardado automáticamente");
  cy.get("@hora").should("have.focus");
  cy.window().then(win=>{
   const antes=win.scrollY;
   cy.tick(16000);
   cy.get("@hora").should("have.value","09:00").should("have.focus");
   cy.window().should(w=>expect(Math.abs(w.scrollY-antes)).to.be.lessThan(4));
  });
 });
 it("muestra 3 turnos, 5 por hora y permite completar nombre, estado y entrada sin salida",()=>{
  cy.viewport(1320,900);const ultimo=iniciar();
  cy.get(".mhs-tabla tbody tr",{timeout:15000}).should("have.length",8);
  cy.get(".mhs-tabla tbody tr").eq(0).should("contain.text","Por turno");
  cy.get(".mhs-tabla tbody tr").eq(2).should("contain.text","Por turno");
  cy.get(".mhs-tabla tbody tr").eq(3).should("contain.text","Por hora");
  cy.contains("a","Abrir planilla").should("not.exist");
  cy.contains("button","Modificar").should("not.exist");
  cy.get('.mhs-tabla tbody tr').first().find('input[aria-label^="Nombre del colaborador"]').type("Lucía");
  cy.get(".mhs-tabla tbody tr").first().find('select[aria-label^="Estado de"]').select("refuerzo",{scrollBehavior:"center"});
  cy.get(".mhs-tabla tbody tr").first().find('input[type="time"]').first().type("09:00");
  cy.get(".mhs-guardado-flotante--error").should("not.exist");
  cy.get(".mhs-guardado-flotante",{timeout:15000}).should("contain.text","Guardado automáticamente");
  cy.wrap(null).should(()=>{const x=ultimo();expect(x.p_nombre).to.eq("Lucía");expect(x.p_estado).to.eq("refuerzo");});
  cy.contains("button","Agregar colaborador por hora").click();
  cy.get(".mhs-agregar input").type("Nuevo colaborador");
  cy.get(".mhs-agregar").contains("button","Agregar").click();
  cy.get(".mhs-tabla tbody tr").should("have.length",9);
  cy.get(".mhs-tabla tbody tr").last().should("contain.text","Por hora");
 });
 it("conserva el archivo antiguo de Sheets y los detalles sin mostrar el panel En vivo",()=>{
  cy.viewport(1320,900);iniciar();
  cy.get(".mhs-pestanas").contains("button","Resumen semanal").click();
  cy.get(".mhs-resumen-semanas .mhs-semana-item").first().click();
  cy.get(".mhs-archivo-anterior > summary").click();
  cy.get('[aria-label="Elegir vista de horarios de Munro"]').should("not.exist");
  cy.get('section[aria-label="Hoja Resumen archivada"]',{timeout:15000}).should("be.visible");
  cy.get('section[aria-label="Hoja Semana archivada"]').should("be.visible");
  cy.get('section[aria-label="Resumen en vivo"]').should("not.exist");
  cy.get('section[aria-label="Semana en vivo"]').should("not.exist");
 });
  it("feriado individual, doble solo en el día marcado, y OFF editable",()=>{
   cy.viewport(1320,900);
   const registro={id:1,nombre:"Lucía",modalidad:"turno",version:1,semana:SEMANA,
     datos:{"2026-11-12":{tm_e:"09:00",tm_s:"13:00",tt_e:"19:00",tt_s:"23:00"}}};
   const ultimo=iniciar({precargados:[registro]});
   cy.get(".mhs-tabla tbody tr").first().find('.mhs-dia-extra').should("not.exist");
   cy.contains("button","Modificar").should("not.exist");
   cy.get('.mhs-tabla tbody tr').first().find('input[aria-label^="Habilitar feriado"]').check();
   // El jueves debe quedar a la vista sin esconderse bajo la columna fija de colaboradores.
   cy.get(".mhs-tabla thead th").last().should("be.visible");
   cy.get('.mhs-tabla tbody tr').first().find('input[aria-label="Feriado · Lucía · 12/11"]').check();
   cy.get('.mhs-tabla tbody tr').first().find('td.mhs-celda-feriado').should("have.length",1)
     .find('.mhs-dia-extra--marcado').should("contain.text","MARCADO");
   // Si marcó el día equivocado, la misma casilla se destilda sin borrar horarios.
   cy.get('.mhs-tabla tbody tr').first().find('input[aria-label="Feriado · Lucía · 12/11"]').uncheck();
   cy.get('.mhs-tabla tbody tr').first().find('td.mhs-celda-feriado').should("not.exist");
   cy.get('.mhs-tabla tbody tr').first().find('input[aria-label="Entrada TM · Lucía · 12/11"]').should("have.value","09:00");
   cy.get('.mhs-tabla tbody tr').first().find('input[aria-label="Feriado · Lucía · 12/11"]').check();
   cy.get('.mhs-tabla tbody tr').first().find('td.mhs-celda-feriado').should("have.length",1);
   cy.get('.mhs-tabla tbody tr').eq(1).find('.mhs-dia-extra').should("not.exist");
   cy.get(".mhs-pestanas").contains("button","Resumen semanal").click();
   // Solo las fechas aparecen inicialmente, no el detalle de todo el personal.
   cy.get(".mhs-resumen-semanas .mhs-semana-item").should("contain.text","09/11 al 15/11");
   cy.get(".mhs-resumen > .mhs-colab").should("not.exist");
   cy.get(".mhs-resumen-semanas .mhs-semana-item").first().click();
   cy.get(".mhs-resumen > .mhs-colab").first().should("not.have.attr","open");
   cy.get(".mhs-resumen > .mhs-colab").first().find("summary").click();
   cy.get(".mhs-resumen > .mhs-colab").first().should("contain.text","Lucía").find(".mhs-dias tbody tr").should("have.length",7);
   cy.get(".mhs-resumen > .mhs-colab").first().find(".mhs-dias tbody").contains("tr","Jue 12/11").should("contain.text","2 t.").and("contain.text","Feriado");
   cy.get(".mhs-resumen > .mhs-colab").first().find(".mhs-total-liquidacion").should("contain.text","5 turnos");
   cy.get(".mhs-resumen > .mhs-colab").first().should("contain.text","Feriado: 12/11");
   // Feriado aparece solo en quien tiene la casilla marcada; la fila de OFF se llama OFF.
   cy.get(".mhs-resumen > .mhs-colab").first().find(".mhs-liquidacion dt").contains(/^Feriado$/).should("exist");
   cy.get(".mhs-resumen > .mhs-colab").first().find(".mhs-liquidacion dt").contains(/^OFF$/).should("exist");
   cy.get(".mhs-resumen").should("not.contain.text","OFF pagos");
   cy.get('input[aria-label="OFF de Lucía"]').clear().type("0");
   cy.get(".mhs-resumen > .mhs-colab").first().find(".mhs-total-liquidacion").should("contain.text","4 turnos");
   cy.get(".mhs-guardado-flotante",{timeout:15000}).should("contain.text","Guardado automáticamente");
   cy.wrap(null).should(()=>{
     expect(ultimo().p_datos[SEMANA].feriados_habilitados).to.eq(true);
     expect(ultimo().p_datos["2026-11-12"].feriado).to.eq(true);
     expect(ultimo().p_datos[SEMANA].off).to.eq("0");
   });
  });
  it("feriado resaltado también en celular sin abrir la tarjeta",()=>{
    // Iniciar en escritorio: Horarios está en la barra lateral; luego simular teléfono.
    cy.viewport(1320,900);
    iniciar({precargados:[{
      id:1,nombre:"Lucía",modalidad:"turno",version:1,semana:SEMANA,
      datos:{[SEMANA]:{feriados_habilitados:true},"2026-11-12":{feriado:true,tm_e:"09:00",tm_s:"13:00"}}
    }]});
    cy.get('.mhs-tabla').should('exist');
    cy.viewport(390,844);
    cy.get('.mhs-movil-dias button').contains("Jue").click();
    cy.get('.mhs-movil-lista .mhs-card').first().should("have.class","mhs-card--feriado")
      .find('.mhs-card-feriado').should("contain.text","FERIADO");
    cy.get('.mhs-movil-lista .mhs-card').eq(1).should("not.have.class","mhs-card--feriado");
    cy.get('.mhs-movil-lista .mhs-card').first().find('.mhs-card-expandir').click();
    cy.get('.mhs-movil-lista .mhs-card').first().find('.mhs-dia-extra--marcado').should("contain.text","MARCADO");
  });
  it("vacaciones solo aparece al habilitar por colaborador",()=>{
   cy.viewport(1320,900);iniciar();
   cy.get('.mhs-tabla tbody tr').first().find('input[aria-label^="Vacaciones ·"]').should("not.exist");
   cy.contains("button","Modificar").should("not.exist");
   cy.get('.mhs-tabla tbody tr').first().find('input[aria-label^="Habilitar vacaciones"]').check();
   cy.get('.mhs-tabla tbody tr').first().find('input[aria-label^="Vacaciones ·"]').should("have.length",7);
   cy.get('.mhs-tabla tbody tr').eq(1).find('input[aria-label^="Vacaciones ·"]').should("not.exist");
   cy.get('.mhs-tabla tbody tr').first().find('input[aria-label^="Vacaciones ·"]').first().check();
   cy.get('.mhs-tabla tbody tr').first().find('input[aria-label^="Habilitar vacaciones"]').uncheck();
   cy.get('.mhs-tabla tbody tr').first().find('input[aria-label^="Vacaciones ·"]').should("not.exist");
  });
  it("semáforo por estado y fecha inactivo desde editable",()=>{
   cy.viewport(1320,900);
   const ultimo=iniciar({precargados:[{id:1,nombre:"Lucía",modalidad:"turno",version:1,semana:SEMANA,datos:{}}]});
   cy.get('.mhs-tabla tbody tr').first().find('.mhs-estado-activo .mhs-luz-estado').should("be.visible");
   cy.contains("button","Modificar").should("not.exist");
   cy.get('.mhs-tabla tbody tr').first().find('select[aria-label^="Estado de"]').select("inactivo",{scrollBehavior:"center"});
   cy.get('.mhs-tabla tbody tr').first().find('input[aria-label^="Inactivo desde"]').should("be.visible")
     .clear().type("2026-11-10");
   cy.get(".mhs-guardado-flotante",{timeout:15000}).should("contain.text","Guardado automáticamente");
   cy.wrap(null).should(()=>{
     expect(ultimo().p_estado).to.eq("inactivo");
     expect(ultimo().p_datos[SEMANA].inactivo_desde).to.eq("2026-11-10");
   });
   cy.get('.mhs-tabla tbody tr').first().find('input[aria-label^="Inactivo desde"]').should("have.value","2026-11-10");
  });
 it("guarda sucesivas ediciones sin tocar Guardar y actualiza la versión del colaborador",()=>{
  cy.viewport(1320,900);
  const ultimo=iniciar({precargados:[{id:1,nombre:"Lucía",modalidad:"turno",version:2,semana:SEMANA,datos:{}}]});
  cy.contains("button","Modificar").should("not.exist");
  cy.get(".mhs-tabla tbody tr").first().find('input[type="time"]').first().type("09:00");
  cy.get(".mhs-guardado-flotante",{timeout:15000}).should("contain.text","Guardado automáticamente");
  cy.wrap(null).should(()=>expect(ultimo().p_datos[SEMANA].tm_e).to.eq("09:00"));
  cy.get(".mhs-tabla tbody tr").first().find('input[type="time"]').eq(1).type("13:00");
  cy.get(".mhs-guardado-flotante",{timeout:15000}).should("contain.text","Guardado automáticamente");
  cy.wrap(null).should(()=>expect(ultimo().p_datos[SEMANA].tm_s).to.eq("13:00"));
  cy.get(".mhs-tabla tbody tr").first().find('input[type="time"]').first().should("have.value","09:00");
 });
 it("muestra total semanal bajo el nombre, horas diarias solo por hora y estado único",()=>{
  cy.viewport(1366,900);
  const precargados=[
    {id:1,nombre:"Turnista",modalidad:"turno",semana:SEMANA,version:1,
      datos:{"2026-11-09":{tm_e:"09:00",tm_s:"13:00",tt_e:"17:00",tt_s:"21:00"}}},
    {id:4,nombre:"Julieta",modalidad:"hora",semana:SEMANA,version:1,
      datos:{"2026-11-09":{tm_e:"09:00",tm_s:"13:00",tt_e:"17:00",tt_s:"21:00"}}}
  ];
  iniciar({precargados});
  cy.get(".mhs-tabla tbody tr").eq(3).find(".mhs-total-nombre")
    .should("contain.text","8:00 h");
  cy.get(".mhs-tabla tbody tr").eq(3).find("td").first().find(".mhs-horas-dia")
    .should("contain.text","8:00 h");
  cy.get(".mhs-tabla tbody tr").eq(3).find("td").eq(1).find(".mhs-horas-dia")
    .should("contain.text","—");
  cy.get(".mhs-tabla tbody tr").first().find(".mhs-total-nombre").should("contain.text","2 turnos");
  cy.get(".mhs-tabla tbody tr").first().find(".mhs-horas-dia").should("not.exist");
  cy.get(".mhs-tabla tbody tr").eq(3).find(".mhs-estado")
    .find("select").should("have.value","activo");
  cy.contains("button","Modificar").should("not.exist");
  cy.get(".mhs-tabla tbody tr").eq(3).find('select[aria-label^="Estado de"]').select("refuerzo",{scrollBehavior:"center"});
  cy.get(".mhs-tabla tbody tr").eq(3).find(".mhs-estado")
    .should("have.class","mhs-estado-refuerzo").find("select").should("have.value","refuerzo");
  cy.get(".mhs-guardado-flotante",{timeout:15000}).should("contain.text","Guardado automáticamente");
  cy.contains("button","Finalizar edición").should("not.exist");
  cy.get(".mhs-tabla tbody tr").eq(3).find(".mhs-estado")
    .find("select").should("have.value","refuerzo");
 });
 it("guarda OFF y Medio OFF por día, sin borrar horarios ni duplicar el OFF de liquidación",()=>{
  cy.viewport(1320,900);
  const getUltimo=iniciar({precargados:[{id:4,nombre:"Julieta",modalidad:"hora",version:1,
    semana:SEMANA,datos:{}}]});
  cy.contains("button","Modificar").should("not.exist");
  const lun=()=>cy.get(".mhs-tabla tbody tr").eq(3).find("td").first();
  // Un único selector por día, sin catorce botones repetidos por colaborador.
  lun().find('select[aria-label^="Descanso ·"]').should("have.length",1).select("off");
  lun().find(".mhs-descanso-boton").should("not.exist");
  lun().find(".mhs-horas-dia").should("contain.text","4:30 h · OFF");
  cy.get(".mhs-tabla tbody tr").eq(3).find(".mhs-total-nombre").should("contain.text","4:30 h");
  lun().find('input[type="time"]').first().should("be.disabled");
  cy.get(".mhs-guardado-flotante",{timeout:15000}).should("contain.text","Guardado automáticamente");
  cy.wrap(null).should(()=>expect(getUltimo().p_datos["2026-11-09"].descanso).to.eq("off"));
  lun().find('select[aria-label^="Descanso ·"]').select("");
  lun().find('select[aria-label^="Descanso ·"]').select("medio_off");
  lun().find('input[type="time"]').eq(0).type("09:00");
  lun().find('input[type="time"]').eq(1).type("13:00");
  lun().find('input[type="time"]').eq(2).should("be.disabled");
  lun().find(".mhs-horas-dia").should("contain.text","4:00 h");
  // Intentar OFF sobre un horario cargado muestra error y conserva las dos horas.
  lun().find('select[aria-label^="Descanso ·"]').select("off");
  cy.get(".mhs-guardado-flotante--error").should("contain.text","Borrá las entradas y salidas");
  lun().find('select[aria-label^="Descanso ·"]').should("have.value","medio_off");
  lun().find('input[type="time"]').eq(0).should("have.value","09:00");
  lun().find('input[type="time"]').eq(1).should("have.value","13:00");
  cy.get(".mhs-tabla tbody tr").eq(3).find(".mhs-total-nombre").should("contain.text","4:00 h");
  cy.get(".mhs-guardado-flotante",{timeout:15000}).should("contain.text","Guardado automáticamente");
  cy.wrap(null).should(()=>{
    const data=getUltimo().p_datos;
    expect(data["2026-11-09"].descanso).to.eq("medio_off");
    expect(data["2026-11-09"].tm_e).to.eq("09:00");
    expect(data["2026-11-09"].tm_s).to.eq("13:00");
  });
  cy.get(".mhs-pestanas").contains("button","Resumen semanal").click();
  cy.get(".mhs-resumen-semanas .mhs-semana-item").first().click();
  cy.get(".mhs-resumen > .mhs-colab").contains("summary","Julieta").click();
  cy.get('input[aria-label="OFF de Julieta"]').should("have.value","4:30");
 });
 it("muestra lunes a domingo en la misma pantalla y mantiene fijos los encabezados al bajar",()=>{
  cy.viewport(1366,900);iniciar();
  cy.get(".mhs-tabla thead th").should("have.length",8).first().should("contain.text","Colaborador");
  cy.get(".mhs-tabla thead th").last().should("contain.text","Dom");
  cy.get(".mhs-tabla-wrap").should($el=>{
    const el=$el[0];
    expect(el.scrollWidth,"sin scroll horizontal de la semana").to.be.at.most(el.clientWidth+2);
  });
  cy.get(".mhs-tabla thead th").last().should("be.visible");
  // El scroll es de la página, no de la tabla: evita saltos mientras se editan horarios.
  cy.get(".mhs-tabla-wrap").should($el=>{
    const css=getComputedStyle($el[0]);
    expect(css.maxHeight).to.eq("none");
    expect(css.overflowY).to.eq("visible");
  });
  cy.get(".mhs-tabla thead th").first().should("have.css","position","sticky");
  cy.get(".mhs-tabla tbody tr").last().find("th").should("have.css","position","static");
  cy.scrollTo("bottom",{duration:0});
  cy.get(".mhs-tabla tbody tr").last().find("th").should("exist");
 });
 it("en una notebook de 1024px también se ven los siete días",()=>{
  cy.viewport(1024,768);iniciar();
  cy.get(".mhs-tabla thead th").should("have.length",8);
  cy.get(".mhs-tabla-wrap").should($el=>{
    const el=$el[0];
    expect(el.scrollWidth,"los siete días caben").to.be.at.most(el.clientWidth+2);
  });
  cy.get(".mhs-tabla thead th").last().should("be.visible");
 });
 it("impide finalizar durante la semana vigente",()=>{
  cy.viewport(1366,900);
  const ultimo=iniciar({precargados:[{id:1,nombre:"Julia",modalidad:"turno",semana:SEMANA,version:1,datos:{}}]});
  cy.contains("button","Semana finalizada").should("be.disabled");
  cy.contains("El cierre se habilita el lunes 16/11").should("be.visible");
  cy.then(()=>expect(ultimo.ultimoCierre()).to.eq(null));
 });
 it("Semana finalizada archiva una vez y abre la próxima sin horarios y sin colaboradores inactivos",()=>{
  cy.viewport(1366,900);
  const precargados=[
   {id:1,nombre:"Julia",modalidad:"turno",semana:SEMANA,version:1,datos:{"2026-11-09":{tm_e:"09:00",tm_s:"13:00"}}},
   {id:4,nombre:"Martín",modalidad:"hora",estado:"inactivo",inactivo_desde:"2026-11-02",semana:SEMANA,version:1,datos:{}}
  ];
  const ultimo=iniciar({precargados});
  cy.contains("button","Semana finalizada",{timeout:15000}).should("be.disabled");
  ultimo.cambiarFecha("2026-11-16T15:00:00Z");
  cy.contains("button","Semana finalizada",{timeout:15000}).should("be.enabled");
  cy.on("window:confirm",()=>true);
  cy.contains("button","Semana finalizada").click();
  cy.get(".mhs-guardado-flotante").should("contain.text","Semana finalizada y enviada a Historial");
  cy.get(".mhs-semana").should("contain.text","16/11 al 22/11");
  cy.get(".mhs-tabla tbody tr").first().find('input[aria-label^="Nombre del colaborador"]').should("have.value","Julia");
  cy.get(".mhs-tabla tbody tr").should("have.length",7);
  cy.get('.mhs-tabla tbody tr input[aria-label^="Nombre del colaborador"]').should($inputs=>{
    expect([...$inputs].map(x=>x.value)).not.to.include("Martín");
  });
  cy.get(".mhs-tabla tbody tr").first().find("input[type=time]").each($input=>expect($input.val()).to.eq(""));
  cy.wrap(null).should(()=>{expect(ultimo.ultimoCierre()).to.deep.eq({p_semana:SEMANA});expect(ultimo.cierres()).to.deep.eq([SEMANA]);});
  cy.get(".mhs-pestanas").contains("button","Resumen semanal").click();
  cy.get(".mhs-resumen-semanas .mhs-semana-item").should("have.length",2); // Fecha simulada: semana actual 16/11.
  cy.get(".mhs-resumen-semanas .mhs-semana-item").contains("09/11 al 15/11").click();
  cy.get(".mhs-resumen > .mhs-colab").contains("summary","Julia").click();
  cy.get(".mhs-resumen > .mhs-colab[open] tbody tr").should("have.length",7);
  cy.get(".mhs-resumen > .mhs-colab[open] tbody").contains("Lun 09/11").should("be.visible");
  cy.contains("button","Volver a semanas").click();
  cy.get(".mhs-resumen > .mhs-colab").should("not.exist");
  cy.get(".mhs-resumen-totales").should("not.exist");
 });
 it("permite corregir un colaborador archivado y recalcula su resumen",()=>{
   cy.viewport(1366,900);
   const ultimo=iniciar({precargados:[
    {id:1,nombre:"Julia",modalidad:"turno",semana:SEMANA,version:1,datos:{"2026-11-09":{tm_e:"09:00",tm_s:"13:00"}}}
   ]});
   ultimo.cambiarFecha("2026-11-16T15:00:00Z");
   cy.on("window:confirm",()=>true);
   cy.contains("button","Semana finalizada").click();
   cy.get(".mhs-semana").should("contain.text","16/11 al 22/11");
   cy.get(".mhs-pestanas").contains("button","Resumen semanal").click();
   cy.get(".mhs-resumen-semanas .mhs-semana-item").contains("09/11 al 15/11").click();
   cy.get(".mhs-resumen > .mhs-colab").contains("summary","Julia").click();
   cy.get(".mhs-resumen > .mhs-colab[open]").find(".mhs-editar-persona").contains("Modificar").click();
   cy.get('input[aria-label="OFF de Julia"]').should("not.be.disabled").clear().type("2");
   cy.wrap(null).should(()=>{
    expect(ultimo().p_persona).to.eq(1);
    expect(ultimo().p_semana).to.eq(SEMANA);
    expect(ultimo().p_datos[SEMANA].off).to.eq("2");
    expect(ultimo().p_motivo).to.match(/Corrección de carga/);
    expect(ultimo.archivo().find(x=>x.id===1).version).to.eq(2);
   });
   cy.get(".mhs-resumen > .mhs-colab[open]").find(".mhs-total-liquidacion").should("contain.text","3 turnos");
  });
  it("restringe las acciones cuando el permiso de escritura es falso",()=>{
  cy.viewport(1320,900);iniciar({editable:false});
  cy.contains("button","Modificar").should("not.exist");
  cy.contains("button","Agregar colaborador por hora").should("not.exist");
  cy.get(".mhs-guardar").should("not.exist");
  cy.get(".mhs-tabla input[type=time]").first().should("be.disabled");
 });
 it("mantiene siete días visibles con diseño compacto y sin scroll vertical anidado",()=>{
  cy.viewport(1366,900);iniciar();
  cy.get(".mhs-tabla thead th",{timeout:15000}).should("have.length",8);
  cy.get(".mhs-tabla-wrap").should(($wrap)=>{
   const s=getComputedStyle($wrap[0]);
   expect(s.maxHeight).to.eq("none");
   expect(s.overflowY).to.eq("visible");
  });
  cy.get(".mhs-tabla tbody tr").first().find(".mhs-total-nombre")
    .should("contain.text","Total semanal");
  cy.get(".mhs-tabla tbody tr").first().find("input[type=time]")
    .should("have.length",28);
 });

 it("presenta cuatro filas de horario alineadas con los siete días y sin perder los campos reales",()=>{
  cy.viewport(1366,900);iniciar();
  cy.get(".horarios-hub h1").should("contain.text","Staff · Munro");
  cy.get(".mhs-tabla thead th").should("have.length",8);
  cy.get(".mhs-tabla tbody tr").first().within(()=>{
    cy.get(".mhs-matriz-etiquetas span").should("have.length",4)
      .then($labels=>expect([...$labels].map(x=>x.textContent)).to.deep.eq([
        "Entrada TM","Salida TM","Entrada TT","Salida TT"
      ]));
    cy.get("td").should("have.length",7);
    cy.get("td").each($dia=>cy.wrap($dia).find('input[type="time"]').should("have.length",4));
  });
  cy.contains("button","Modificar").should("not.exist");
  cy.get(".mhs-tabla tbody tr").first().then($fila=>{
    const estado=$fila.find(".mhs-estado select")[0];
    const etiquetas=$fila.find(".mhs-matriz-etiquetas")[0];
    const e=estado.getBoundingClientRect(),l=etiquetas.getBoundingClientRect();
    expect(e.right,"estado dentro del espacio del colaborador").to.be.at.most(l.left+2);
  });
  cy.get(".mhs-tabla tbody tr").first().then($fila=>{
    const nombres=$fila.find(".mhs-matriz-etiquetas span");
    const horarios=$fila.find("td").first().find('input[type="time"]');
    for(let k=0;k<4;k++){
      const a=nombres[k].getBoundingClientRect();
      const b=horarios[k].getBoundingClientRect();
      expect(Math.abs((a.top+a.height/2)-(b.top+b.height/2)),
        "fila "+k+" alineada").to.be.lessThan(4);
    }
  });
 });
 it("en celular deja la fila de siete días fija mientras se recorren los colaboradores",()=>{
  cy.viewport(1320,900);iniciar();
  cy.viewport(390,844);
  cy.get(".mhs-tabla-wrap").should("not.be.visible");
  cy.get(".mhs-movil-lista .mhs-card").should("have.length",8);
  cy.get(".mhs-movil-dias button").should("have.length",7);
  cy.get(".mhs-card--cerrada").should("have.length",8);
  cy.get(".mhs-card-expandir").first().click();
  cy.get(".mhs-movil-lista .mhs-card").first().within(()=>{
    cy.get('input[type="time"]').should("have.length",4);
    cy.contains("span","Entrada TM").should("be.visible");
    cy.contains("span","Salida TT").should("be.visible");
  });
  cy.get(".mhs-card-expandir").first().click();
  cy.get(".mhs-movil-lista .mhs-card").last().scrollIntoView();
  cy.get(".mhs-movil-dias").should($bar=>{
    const el=$bar[0];
    const rect=el.getBoundingClientRect();
    const appWindow=el.ownerDocument.defaultView;
    const headerBottom=el.ownerDocument.querySelector(".gestlok-module-bar")?.getBoundingClientRect().bottom??0;
    expect(appWindow?.getComputedStyle(el).position).to.equal("sticky");
    expect(rect.top,"los días no quedan tapados por la barra de GESTLOK").to.be.at.least(headerBottom-2);
    expect(rect.top,"los días no desaparecen").to.be.lessThan(180);
    expect(rect.bottom).to.be.at.most(appWindow?.innerHeight??844);
  });
  cy.get(".mhs-movil-dias button").eq(3).click();
  cy.get(".mhs-movil-dias button").eq(3).should("have.attr","aria-pressed","true");
 });
 it("en móvil filtra colaboradores y edita su horario sin Modificar",()=>{
  cy.viewport(1320,900);iniciar({precargados:[
    {id:1,nombre:"Juli",modalidad:"turno",version:1,semana:SEMANA,datos:{}},
    {id:4,nombre:"Mari",modalidad:"hora",version:1,semana:SEMANA,datos:{}}
  ]});
  cy.viewport(390,844);
  cy.get("#mhs-buscar-colaborador").type("mari");
  cy.get(".mhs-movil-lista .mhs-card").should("have.length",1).should("contain.text","Mari");
  cy.get(".mhs-movil-lista .mhs-card").find('input[type="time"]').should("have.length",0);
  cy.get(".mhs-card-expandir").click();
  cy.get(".mhs-movil-lista .mhs-card").find('input[type="time"]').should("have.length",4);
  cy.get(".mhs-movil-lista .mhs-card").contains("button","Modificar").should("not.exist");
  cy.get(".mhs-movil-lista .mhs-card").find('input[type="time"]').first().should("be.enabled");
 });
 
});


describe("Staff Munro · ausencia diaria",()=>{
 it("guarda ausencia con nota opcional para una persona y fecha, sin tocar otros turnos",()=>{
  cy.viewport(1320,900);
  const ultimo=iniciar({precargados:[
   {id:1,nombre:"Persona QA ausente",modalidad:"turno",version:1,semana:SEMANA,datos:{}},
   {id:2,nombre:"Persona QA con horario",modalidad:"turno",version:1,semana:SEMANA,datos:{[SEMANA]:{tm_e:"09:00",tm_s:"13:00"}}}
  ]});
  const celda=id=>cy.get(".mhs-tabla #mhs-celda-"+id+"-"+SEMANA);
  celda(2).contains("button","Ausente").click();
  cy.contains("Quitá las entradas y salidas").should("be.visible");
  celda(2).find('input[type="time"]').first().should("have.value","09:00");
  celda(1).contains("button","Ausente").click().should("have.attr","aria-pressed","true");
  celda(1).find('input[type="time"]').should("not.exist");
  celda(1).find("textarea").type("Avisó antes de su turno");
  cy.wrap(null).should(()=>{const q=ultimo();expect(q.p_persona).to.eq(1);expect(q.p_datos[SEMANA]).to.include({descanso:"ausente",ausencia_observacion:"Avisó antes de su turno"});});
  cy.reload();
  cy.get(".gl-gerente__sidebar").contains("button","Horarios",{timeout:15000}).click();
  celda(1).find("textarea").should("have.value","Avisó antes de su turno");
  celda(2).find('input[type="time"]').first().should("have.value","09:00");
  cy.on("window:confirm",()=>true);
  celda(1).contains("button","Ausente").click().should("have.attr","aria-pressed","false");
  celda(1).find('input[type="time"]').should("have.length",4);
 });
});

describe("Staff Munro · resumen mensual privado",()=>{
 it("muestra carpetas y no cuenta el día del mes anterior",()=>{
  cy.viewport(1320,900);
  iniciar({mensual:true});
  cy.viewport(390,850);
  cy.contains("button","Resumen mensual").click();
  cy.contains("button","diciembre de 2026").click();
  cy.contains("button","Persona ficticia mensual").click();
  cy.get(".mhs-mensual-totales dd").then(els=>expect([...els].map(e=>e.textContent)).to.deep.equal(["4:00 h","18:00 h","4:00 h","26:00 h"]));
  cy.get(".mhs-mensual-dias time").should("have.length",1).and("have.attr","datetime","2026-12-01");
  cy.contains("button","Volver a colaboradores").click();
  cy.contains("button","Persona ficticia por turno").click();
  cy.get(".mhs-mensual-totales dd").then(els=>expect([...els].map(e=>e.textContent)).to.deep.equal(["2 turnos","4 turnos","2 turnos","8 turnos"]));
  cy.contains("button","Volver a colaboradores").click();
  cy.contains("button","Volver a meses").click();
  cy.contains("button","noviembre de 2026").click();
  cy.contains("El total mensual de noviembre no incluye esta planilla anterior.").should("be.visible");
  cy.contains("button","Ver planilla del 2 al 8 de noviembre").click();
  cy.get('[aria-label="Planilla archivada del 2 al 8 de noviembre"]').should("contain","4:00");
  cy.contains("button","Ocultar planilla del 2 al 8 de noviembre").click();
  cy.get('[aria-label="Planilla archivada del 2 al 8 de noviembre"]').should("not.exist");
 });
 it("no presenta la vista a una cuenta que solo tiene permiso semanal",()=>{
  cy.viewport(1320,900);
  iniciar();
  cy.get(".mhs-pestanas").contains("button","Semana actual").should("be.visible");
  cy.get(".mhs-pestanas").contains("button","Resumen mensual").should("not.exist");
 });
});
