import test from 'node:test';import assert from 'node:assert/strict';
import {mkdtemp,realpath,writeFile,readFile,rm} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';
import {createHash,generateKeyPairSync,verify} from 'node:crypto';
import {signMeteredPcBaseline,verifyMeteredPcBaseline,importMeteredPcBaseline,meteredInitialLedgerHash} from './v2-metered-pc-baseline.mjs';
import {createMeteredPcGateway} from './v2-metered-pc-gateway.mjs';
import {issueMeteredPcTicket} from './v2-migracion-ticket.mjs';
import {issueCommercialTicket} from './v2-http-commercial.mjs';
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0'),hash=x=>createHash('sha256').update(x).digest('hex'),now=1700000000000,token='b'.repeat(64),proof='c'.repeat(64),old='d'.repeat(64),ticketKey='a'.repeat(64);
const day=new Date(now).toISOString().slice(0,10),scope={sucursal:id(1),linea:id(2),equipo:id(3),instancia:id(4),epoca:id(5),migracion:id(6),nonce:id(7)};
function fixture(){const kp=generateKeyPairSync('ed25519');const metadata={kind:'equipo',protocol:2,...scope,tokenHash:hash(token),proofHash:hash(proof),day,issued:now,expires:now+300000};const envelope=signMeteredPcBaseline({metadata,privateKey:kp.privateKey,now});return {...kp,metadata,envelope};}
test('baseline signature/import exact and private, retry does not reset ledger or overwrite old token',async()=>{
 const f=fixture(),root=await mkdtemp(join(await realpath(tmpdir()),'wai-metered-'));
 try{
  const oldPath=join(root,'autorizacion.pc.private.json');await writeFile(oldPath,JSON.stringify({token:old}),{mode:0o600});
  const args={root,envelope:f.envelope,scope,token,proof,publicKey:f.publicKey,now};
  assert(verifyMeteredPcBaseline(args));assert.equal(verifyMeteredPcBaseline({...args,scope:{...scope,epoca:id(90)}}),null);
  assert.equal(verifyMeteredPcBaseline({...args,envelope:{...f.envelope,day:'2024-01-01'}}),null);
  assert.equal(verifyMeteredPcBaseline({...args,token:old}),null);assert.equal(verifyMeteredPcBaseline({...args,now:now+300000}),null);
  const receipt=await importMeteredPcBaseline(args);assert.equal(receipt.ledgerHash,meteredInitialLedgerHash(day));assert.deepEqual(await importMeteredPcBaseline(args),receipt);
  const folder=join(root,'metered-'+scope.equipo+'-'+scope.epoca),ledger=join(folder,'budget.metered.json');
  const disk=JSON.parse(await readFile(ledger,'utf8'));disk.calls=1;await writeFile(ledger,JSON.stringify(disk));
  await assert.rejects(importMeteredPcBaseline(args));assert.equal(JSON.parse(await readFile(ledger,'utf8')).calls,1);
  await rm(ledger);await assert.rejects(importMeteredPcBaseline(args));await rm(folder,{recursive:true,force:true});await assert.rejects(importMeteredPcBaseline(args));assert.equal(JSON.parse(await readFile(oldPath,'utf8')).token,old);
  assert.equal(JSON.parse(await readFile(join(root,'metered-'+scope.equipo+'-'+scope.epoca+'.anchor.json'),'utf8')).epoch,scope.epoca);
 }finally{await rm(root,{recursive:true,force:true});}
});
test('metered transition/control/operation routes signed exact scope: one RPC, deny all legacy/QR/central paths',async()=>{
 const f=fixture(),calls=[],receipt={v:2,...scope,ledgerHash:meteredInitialLedgerHash(day)},ticket=issueMeteredPcTicket({key:ticketKey,scope,token,now,expires:now+600000}),legacy=issueCommercialTicket({key:ticketKey,kind:'equipo',scope,raw:old,now,expires:now+600000});
 const serviceClient={rpc:async(name,args)=>{calls.push({name,args});if(name.endsWith('confirmar'))return{data:true};if(name.endsWith('control'))return{data:{controles:{[scope.sucursal]:{...scope,estado:'titular',generacion:id(10),lease_ms:45000,senal:true}},calendario:{dia:day,servidor_ms:now}}};return{data:{estado:'registrado'}};}};
 const options={serviceClient,ticketKey,privateKey:f.privateKey,publicKey:f.publicKey,now:()=>now,rateGate:()=>true};
 const off=createMeteredPcGateway(options),gateway=createMeteredPcGateway({...options,enabled:true});
 const request=(path,body,t=ticket,raw=token)=>new Request('https://fixture.invalid'+path,{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+raw,'x-wai-ticket':t},body:JSON.stringify(body)});
 const rb={envelope:f.envelope,receipt,proof},ctl={scope,protocol:2,control:{accion:'solicitar'},nonce:id(8)},op={scope,protocol:2,generacion:id(10),name:'entrega',data:{trabajo_id:id(11),reserva:id(12)}};
 assert.equal((await off(request('/metered/confirmar-baseline',rb))).status,403);
 for(const p of ['/parear','/control/central','/control/equipo','/operacion','/metered/parear','/metered/retirar','/metered/arrancar','/metered/renovar'])assert.equal((await gateway(request(p,ctl))).status,403);
 assert.equal((await gateway(request('/metered/control',ctl,legacy,old))).status,403);
 assert.equal((await gateway(request('/metered/control',{...ctl,scope:{...scope,epoca:id(90)}}))).status,403);
 assert.equal((await gateway(request('/metered/confirmar-baseline',{...rb,receipt:{...receipt,ledgerHash:hash('wrong')}}))).status,403);
 assert.equal((await gateway(request('/metered/operacion',{...op,name:'tomar',data:{peticion:id(9)}}))).status,400);
 assert.equal((await gateway(request('/metered/operacion',{...op,name:'recibir',data:{evento:hash('x'),contacto:'12025550199',texto:'Hola',fecha:now}}))).status,400);
 assert.equal(calls.length,0);
 assert.equal((await gateway(request('/metered/confirmar-baseline',rb))).status,200);assert.equal(calls.length,1);assert.equal(calls[0].args.p_ledger,receipt.ledgerHash);
 const response=await gateway(request('/metered/control',ctl));assert.equal(response.status,200);const j=await response.json();const {firma,...signed}=j.calendario;
 assert(verify(null,Buffer.from('WAI_V2_METERED_CALENDARIO\0'+JSON.stringify(signed)),f.publicKey,Buffer.from(firma,'base64url')));assert.equal(calls.length,2);assert.equal(calls[1].args.p_epoca,scope.epoca);assert.equal(calls[1].args.p_solicitudes.length,1);
 const r=await gateway(request('/metered/operacion',op));assert.equal(r.status,200);assert.equal((await r.json()).estado,'registrado');assert.equal(calls.length,3);
 assert.deepEqual(calls.map(x=>x.name),['gestlok_chat_wai_v2_metered_pc_confirmar','gestlok_chat_wai_v2_metered_pc_control','gestlok_chat_wai_v2_metered_pc_operacion']);
});
