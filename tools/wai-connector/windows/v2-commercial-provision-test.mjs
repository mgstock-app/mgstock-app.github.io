// Windows CI fixture only: synthetic signed command, no credentials or network.
import {generateKeyPairSync,sign} from 'node:crypto';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
const app=join(process.env.LOCALAPPDATA,'GESTLOK-WAI-V2-COMERCIAL');
const directory=join(process.env.LOCALAPPDATA,'GESTLOK-WAI-V2-COMERCIAL-State');
const {createDeviceStateStore}=await import(pathToFileURL(join(app,'v2-device-state.mjs')).href);
const {createDeviceLifecycle,lifecycleSigningBytes}=await import(pathToFileURL(join(app,'v2-device-lifecycle.mjs')).href);
const scope={sucursal:'00000000-0000-4000-8000-000000000001',equipo:'00000000-0000-4000-8000-000000000002',instancia:'00000000-0000-4000-8000-000000000003'};
const store=createDeviceStateStore({directory,sucursal:scope.sucursal,equipo:scope.equipo});
await store.provision();
const {privateKey,publicKey}=generateKeyPairSync('ed25519'),now=Date.now();
const device=createDeviceLifecycle({scope,publicKey,load:store.load,save:store.save,stopMotor:async()=>true,localUninstall:async()=>false});
if(!await device.initialize())throw Error('fixture no preparado');
const x={version:1,...scope,orden:'00000000-0000-4000-8000-000000000004',secuencia:1,accion:'desinstalar',emitida:now,vence:now+120000};
const r=await device.apply({...x,firma:sign(null,lifecycleSigningBytes(x),privateKey).toString('base64url')});
if(r.estado!=='retiro_pendiente'||device.canStart())throw Error('No se persistió retiro pendiente');
