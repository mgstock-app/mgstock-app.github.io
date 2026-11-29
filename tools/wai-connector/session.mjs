// Connection management; optional bounded test transport runs only after a verified heartbeat.
export const phoneKey = n => /^\+[1-9]\d{7,14}$/.test(n||'') ? n.replace(/^\+549(?=\d{10}$)/,'+54') : null;
export function createSession({id,number,exchange,transport,now=Date.now,logger=()=>{},immediate=false}){
  let revision=null, socket=null,state='sin_senal',actual=null,qr=null,qrAt=0,retryAt=0,attempt=0,busy=false,closed=false,epoch=0,connecting=null;
  let paused=false,ending=null,publishPending=false,publishScheduled=false,pilotWork=null;
  const wanted=phoneKey(number);
  if(!wanted)throw Error('Número inválido');
  const mark=(s)=>{state=s;actual=null;qr=null;qrAt=0;};
  // QR and real open events should not wait an entire heartbeat to reach the panel.
  function publishSoon(){
    if(!immediate||closed||paused)return;
    publishPending=true;
    if(busy||publishScheduled)return;
    publishScheduled=true;
    queueMicrotask(()=>{publishScheduled=false;if(!closed&&publishPending)void tick();});
  }
  async function end(){
    epoch++;
    const previous=socket;
    socket=null;
    if(previous)ending=Promise.resolve().then(()=>previous.close());
    return ending;
  }
  async function connect(reset=false){
    if(closed)return;
    const current=++epoch;
    mark('reconectando');
    const start=(async()=>{try{
      const nextSocket=await transport({reset,revision,onEvent:event=>{
        if(closed||current!==epoch)return;
        if(event.type==='qr'){
          if(typeof event.qr==='string'&&event.qr.length>=16&&event.qr.length<=2048){mark('qr');qr=event.qr;qrAt=now();publishSoon();}
          else mark('desconectado');
        }else if(event.type==='open'){
          const key=phoneKey(event.number);
          if(key!==wanted){mark('desconectado');retryAt=Infinity;void end().catch(()=>{});return;}
          mark('conectado');actual=event.number;attempt=0;retryAt=0;publishSoon();
        }else if(event.type==='close'){
          mark('desconectado');
          // Auth revoked / account mismatch / replacement: never silently force a new QR.
          retryAt=event.retryable?now()+Math.min(60000,2000*2**Math.min(attempt++,5)):Infinity;
          void end().catch(()=>{});
        }
      }});
      if(closed||current!==epoch){await nextSocket?.close();return;}
      socket=nextSocket;
    }catch{if(current===epoch){mark('desconectado');retryAt=now()+Math.min(60000,2000*2**Math.min(attempt++,5));}}})();
    connecting=start;try{await start;}finally{if(connecting===start)connecting=null;}
  }
  async function tick(){
    if(closed||paused||busy)return;
    busy=true;publishPending=false;
    try{
      // A control heartbeat is not proof of a live WhatsApp connection.
      if(state==='conectado'&&typeof socket?.verify==='function'){
        const current=epoch;
        const ok=await socket.verify().catch(()=>false);
        if(closed)return;
        if(current===epoch&&state==='conectado'&&!ok){
          mark('desconectado');retryAt=now()+2000;await end();
          logger('WhatsApp no confirmó la señal; intentando recuperar la conexión.');
        }
      }
      const report={p_id:id,p_revision:revision,p_estado:state==='sin_senal'?null:state,p_numero:actual,p_qr:qr&&now()-qrAt<40000?qr:null};
      if(report.p_estado==='qr'&&!report.p_qr){report.p_estado='desconectado';}
      const result=await exchange(report);
      if(closed)return;
      if(!result||result.habilitada!==true||phoneKey(result.numero)!==wanted){
        mark('sin_senal');await end();revision=null;return;
      }
      if(typeof result.revision!=='string')throw Error('Respuesta de control inválida');
      if(result.revision!==revision){
        const forced=result.orden==='qr_forzado';
        const reset=forced||(result.orden==='qr'&&revision!==null&&state!=='conectado');
        revision=result.revision;
        if(forced||state!=='conectado'){await end();await connect(reset);}
      }else if(state==='desconectado'&&now()>=retryAt){
        await end();await connect(false);
      }
      if(state==='conectado'&&report.p_estado==='conectado'&&report.p_revision===revision){
        // The per-line transport serializes its own jobs. A slow send must not
        // block the verified heartbeat or discovery of a different line.
        const current=socket,rev=revision;
        if(current&&pilotWork?.socket!==current){
          const task={socket:current};pilotWork=task;
          void Promise.resolve().then(()=>{if(!closed&&socket===current&&revision===rev&&state==='conectado')return current.pilotTick?.(rev);}).catch(()=>{}).finally(()=>{if(pilotWork===task)pilotWork=null;});
        }
      }
    }catch{
      // If control cannot be reached, close the transport rather than leave an unmanaged account.
      mark('sin_senal');revision=null;await end().catch(()=>{});logger('Sin acceso al control remoto; sesión pausada hasta nueva comprobación.');
    }finally{busy=false;if(publishPending)publishSoon();}
  }
  async function close(){closed=true;mark('sin_senal');await end();await connecting;}
  const idle=()=>!busy&&!connecting&&!pilotWork&&!publishPending&&!publishScheduled&&state!=='qr'&&(!socket||socket.idle?.()===true);
  function pauseForUpdate(){paused=true;socket?.pauseForUpdate?.();}
  return {tick,close,state:()=>state,idle,pauseForUpdate};
}
