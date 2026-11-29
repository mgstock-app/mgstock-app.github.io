// Offline smoke test: load the actual packaged transport, crypto and HTTP APIs.
// No socket, credentials or requests to WhatsApp/Supabase.
import {randomBytes,createHash} from 'node:crypto';
import {newLocalIdentity,wrapLineKey,unwrapLineKey} from './local-backup.mjs';
import {parseAndroidCode} from './pair-android.mjs';
import {createCentral} from './central.mjs';
import makeWASocket,{initAuthCreds} from '@whiskeysockets/baileys';
import pino from 'pino';
if(Number(process.versions.node.split('.')[0])<22||typeof fetch!=='function'||typeof makeWASocket!=='function'||typeof initAuthCreds!=='function'||typeof pino!=='function'||typeof createCentral!=='function')throw Error('Runtime incompleto');
const id='00000000-0000-4000-8000-000000000001',k=randomBytes(32).toString('hex'),pair=newLocalIdentity();
if(unwrapLineKey(pair.privateKey,id,wrapLineKey(k,id,pair.publicKey)).length!==32||createHash('sha256').update('wai').digest().length!==32||parseAndroidCode('AT-'+k).entorno!=='prueba')throw Error('Cifrado no disponible');
const creds=initAuthCreds();if(!creds||!creds.noiseKey)throw Error('Transporte incompleto');
console.log('GESTLOK_ANDROID_READY');
