import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,generateKeyPairSync} from 'node:crypto';
import {createSupabaseQaGateway} from './v2-supabase-gateway-qa.mjs';
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0'),secret='a'.repeat(64),wrong='b'.repeat(64);
const {privateKey}=generateKeyPairSync('ed25519');
const scope={sucursal:id(1),linea:id(2),equipo:id(3),instancia:id(4)};
test('Edge path adapter rejects random machine tokens before any DB call; admin uses own user JWT, never service key',async()=>{
 let service=[],user=[];
 const gateway=createSupabaseQaGateway({privateKey,machineEntries:[{kind:'equipo',sucursal:scope.sucursal,equipo:scope.equipo,hash:createHash('sha256').update(secret).digest('hex')}],
 serviceClient:{rpc:async(name,params)=>{service.push(name);return {data:{[scope.sucursal]:{...scope,estado:'deshabilitado'}},error:null};}},
 createUserClient:jwt=>({auth:{getUser:async()=>({data:{user:{id:id(99)}},error:null})},rpc:async(name,p)=>{user.push({name,jwt});return {data:name.endsWith('permiso')?true:{orden:p.p_orden,secuencia:1,estado:'solicitado',accion:p.p_accion},error:null};}})});
 const request=(path,token,body)=>gateway(new Request('https://qa.invalid/functions/v1/gestlok-wai-v2-qa'+path,{method:'POST',headers:{authorization:'Bearer '+token,'content-type':'application/json'},body:JSON.stringify(body)}));
 const body=t=>({solicitudes:[{...scope,accion:'solicitar',generacion:null,token:t}]});
 assert.equal((await request('/control/equipo',wrong,body(wrong))).status,403);assert.equal(service.length,0);
 assert.equal((await request('/control/equipo',secret,{solicitudes:[{...body(secret).solicitudes[0],equipo:id(22)}]})).status,403);assert.equal(service.length,0);
 assert.equal((await request('/control/equipo',secret,body(secret))).status,200);assert.deepEqual(service,['gestlok_chat_wai_v2_qa_gateway_equipo']);
 const order={sucursal:scope.sucursal,equipo:scope.equipo,orden:id(20),accion:'desinstalar',confirmar:true};
 const r=await request('/admin/retirar','test-user-jwt',order);assert.equal(r.status,200);
 assert.equal(service.length,1);assert.deepEqual(user.map(x=>x.name),['gestlok_chat_wai_v2_qa_admin_permiso','gestlok_chat_wai_v2_qa_admin_retirar']);
 assert.ok(user.every(x=>x.jwt==='test-user-jwt'));
});
