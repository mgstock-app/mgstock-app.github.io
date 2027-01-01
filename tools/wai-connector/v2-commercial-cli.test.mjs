import test from'node:test';import assert from'node:assert/strict';import{mkdtemp,readFile,rm,lstat}from'node:fs/promises';import{tmpdir}from'node:os';import{join}from'node:path';import{prepareCommercialCentral,prepareCommercialPc,createVersionedWaSocket,recoverCentralControl,loadCommercialWaLibrary,privateMotorConsole}from'./v2-commercial-cli.mjs';import{validateCommercialConfig}from'./v2-runtime-commercial.mjs';import{generateKeyPairSync,createHash}from'node:crypto';
test('central preparation is local, stable public hash, secret not returned or replaced; only pinned release configuration accepted',async()=>{const dir=await mkdtemp(join(tmpdir(),'wai-commercial-'));try{const a=await prepareCommercialCentral(dir),b=await prepareCommercialCentral(dir);assert.deepEqual(a,b);assert.equal(a.centralToken,undefined);const s=JSON.parse(await readFile(join(dir,'central.private.json'),'utf8'));assert.equal(createHash('sha256').update(s.centralToken).digest('hex'),a.hash);if(process.platform!=='win32')assert.equal((await lstat(join(dir,'central.private.json'))).mode&0o077,0);const {publicKey}=generateKeyPairSync('ed25519'),pinnedKeyHash=createHash('sha256').update(publicKey.export({type:'spki',format:'der'})).digest('hex');const now=Date.now(),c={version:2,authorized:true,role:'central',base:'https://vgsepaaewbctjsjcpeta.supabase.co/functions/v1/gestlok-wai-v2/',central:a.central,centralToken:s.centralToken,centralTicket:'only-internal-test',deadline:now+1000,publicKey:publicKey.export({type:'spki',format:'pem'}).toString()};assert.equal(validateCommercialConfig(c,{now,pinnedKeyHash}).central,a.central);assert.throws(()=>validateCommercialConfig(c,{now,pinnedKeyHash:'b'.repeat(64)}));assert.throws(()=>validateCommercialConfig({...c,authorized:false},{now,pinnedKeyHash}));assert.throws(()=>validateCommercialConfig({...c,base:'https://evil.example.com/'},{now,pinnedKeyHash}));}finally{await rm(dir,{recursive:true,force:true})}});

test('separate PC preparation never returns secret and is idempotent',async()=>{const d=await mkdtemp(join(tmpdir(),'wai-pc-commercial-'));try{const a=await prepareCommercialPc(d),b=await prepareCommercialPc(d);assert.deepEqual(a,b);assert.equal(a.token,undefined);const state=JSON.parse(await readFile(join(d,'pc.private.json'),'utf8'));assert.equal(createHash('sha256').update(state.token).digest('hex'),a.hash);assert.equal(state.equipo,a.equipo);}finally{await rm(d,{recursive:true,force:true})}});

test('version WhatsApp is resolved lazily, shared, cached and refreshed after 405 without old-version fallback',async()=>{
 const {EventEmitter}=await import('node:events');let now=0,fetches=0,calls=[],messages=[],result={isLatest:true,version:[2,3000,1056000000]};
 const lib={fetchLatestWaWebVersion:async()=>{fetches++;return result},default:o=>{calls.push(o);return {ev:new EventEmitter()}},Browsers:{appropriate:()=>['test','Chrome','1']}};
 const make=createVersionedWaSocket({lib,pino:()=>null,now:()=>now,log:x=>messages.push(x)});
 assert.equal(fetches,0);
 const [a]=await Promise.all([make({}),make({})]);
 assert.equal(fetches,1);assert.equal(calls.length,2);assert.deepEqual(calls[0].version,result.version);
 a.ev.emit('connection.update',{connection:'close',lastDisconnect:{error:{output:{statusCode:405}}}});
 await assert.rejects(make({}));assert.equal(fetches,1);assert.equal(calls.length,2);
 now=60001;result={isLatest:false,version:[2,3000,1040000000]};await assert.rejects(make({}));assert.equal(fetches,2);assert.equal(calls.length,2);
 now=120002;result={isLatest:true,version:[2,3000,1060000000]};await make({});assert.equal(fetches,3);assert.deepEqual(calls[2].version,result.version);
 assert.ok(messages.includes('WhatsApp desconectado (405)'));
});

test('explicit central recovery checks exact server ticket and local paired identity without a socket or business activation',async()=>{
 const {createDeviceStateStore}=await import('./v2-device-state.mjs'),{localEncryptedAuth}=await import('./v2-auth-standalone.mjs');
 const root=await mkdtemp(join(tmpdir(),'wai-recovery-test-')),id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
 const a={sucursal:id(11),equipo:id(12),linea:id(13),instancia:id(14),number:'12025550111',autorizada:false,revocada:false,revision:1,deviceTicket:'fixture'};
 const config={role:'central',central:id(19),base:'https://vgsepaaewbctjsjcpeta.supabase.co/functions/v1/gestlok-wai-v2/',centralToken:'a'.repeat(64),centralTicket:'fixture'};
 const deps={initAuthCreds:()=>({registered:true,me:{id:a.number+':2@s.whatsapp.net'}}),BufferJSON:{replacer:(_,v)=>v,reviver:(_,v)=>v}};
 const store=createDeviceStateStore({directory:root,sucursal:a.sucursal,equipo:a.equipo});let calls=0,revocada=true;
 const fetchFn=async url=>{calls++;assert(url.pathname.endsWith('/control/central'));return new Response(JSON.stringify({registro:{central:config.central,version:1,locales:[{...a,revocada}]},controles:{}}),{status:200})};
 try{
  await store.provision();await store.save({estado:'apagado',secuencia:0,orden:null});
  const auth=await localEncryptedAuth({directory:join(root,'sesion-'+a.sucursal+'-'+a.equipo),context:'wai-v2-commercial:'+a.sucursal+':'+a.equipo,deps});await auth.close();
  await assert.rejects(recoverCentralControl({root,config,sucursal:a.sucursal,equipo:a.equipo,deps,fetchFn}));assert.equal((await store.load()).estado,'apagado');
  revocada=false;assert.equal(await recoverCentralControl({root,config,sucursal:a.sucursal,equipo:a.equipo,deps,fetchFn}),true);assert.equal((await store.load()).estado,'activo');assert.equal(calls,2);
 }finally{await rm(root,{recursive:true,force:true});}
});

test('native library selection is explicit and fails closed without capability, stable release unchanged',async()=>{
 const fn=()=>{},base={default:fn,initAuthCreds:fn,fetchLatestWaWebVersion:fn,Browsers:{appropriate:fn},BufferJSON:{},proto:{}};
 const calls=[],loader=async n=>{calls.push(n);return n==='baileys'?{...base,getInteractiveResponse:fn}:base};
 assert.equal((await loadCommercialWaLibrary({},loader)).nativeReply,null);
 assert.equal((await loadCommercialWaLibrary({nativeButtons:true},loader)).nativeReply,fn);
 assert.deepEqual(calls,['@whiskeysockets/baileys','baileys']);
 await assert.rejects(()=>loadCommercialWaLibrary({nativeButtons:true},async()=>base));
});

test('private motor console suppresses dependency session objects and retains controlled status',()=>{
 const seen=[],fake={log:(...x)=>seen.push(x),error:(...x)=>seen.push(x),warn:(...x)=>seen.push(x)};
 const {status,failure}=privateMotorConsole(fake);
 fake.log('Closing session',{privateKey:'synthetic fixture'});fake.warn({secret:'fixture'});fake.error('raw dependency error');
 status('[WAI]','motor_cerrado');failure('No se inició');
 assert.deepEqual(seen,[['[WAI]','motor_cerrado'],['No se inició']]);
});

test('continuity-enabled upgrade refuses new QR, link intent, unmetered recovery and auto-claim before network',async()=>{
 const {assertContinuityUpgradeAction}=await import('./v2-commercial-cli.mjs');
 for(const flag of ['--asistente-pc','--conectar-pc','--enlace-pc','--vincular-pc','--reanudar-pc','--recuperar-central']){
  assert.throws(()=>assertContinuityUpgradeAction({continuityEnabled:true},flag));assert.equal(assertContinuityUpgradeAction({},flag),true);
 }
 for(const flag of ['--ejecutar-central','--ejecutar-pc','--desactivar-inicio-pc'])assert.equal(assertContinuityUpgradeAction({continuityEnabled:true},flag),true);
});
