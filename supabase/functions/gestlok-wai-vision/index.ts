import {createClient} from 'npm:@supabase/supabase-js@2.118.0';
import {classifyImage} from './vision.mjs';

const env=(name:string)=>Deno.env.get(name)||'';
const db=createClient(env('SUPABASE_URL'),env('SUPABASE_SERVICE_ROLE_KEY'),{auth:{persistSession:false,autoRefreshToken:false}});
const config={provider:env('GESTLOK_CHAT_IA_PROVEEDOR')||(env('GESTLOK_CHAT_IA_CLAVE')?'anthropic':''),key:env('GESTLOK_CHAT_IA_CLAVE'),model:env('GESTLOK_CHAT_IA_MODELO'),url:env('GESTLOK_CHAT_IA_URL')};
Deno.serve(async req=>{
 if(req.method!=='POST')return new Response(null,{status:405});
 const secret=req.headers.get('X-WAI-Vision')||'';
 if(!/^[a-f0-9]{64}$/.test(secret))return new Response(null,{status:401});
 // La RPC compara el token privado y reclama trabajos atómicamente.
 const {data,error}=await db.rpc('gestlok_chat_wai_vision_tomar',{p_secreto:secret});
 if(error)return new Response(null,{status:503});
 if(!Array.isArray(data))return new Response(null,{status:403});
 const results=await Promise.allSettled(data.map(async job=>{
  const result=await classifyImage({mime:job.mime,base64:job.base64,context:job.contexto,config});
  const {error,data}=await db.rpc('gestlok_chat_wai_vision_finalizar',{p_secreto:secret,p_mensaje:job.mensaje_id,p_lease:job.lease,p_categoria:result.category,p_confianza:result.confidence});
  if(error||data!==true)throw Error('finalización pendiente');
 }));
 return new Response(JSON.stringify({procesados:results.filter(r=>r.status==='fulfilled').length,proveedor_configurado:!!config.key&&['openai','anthropic','gemini'].includes(config.provider)}),{headers:{'content-type':'application/json'}});
});
