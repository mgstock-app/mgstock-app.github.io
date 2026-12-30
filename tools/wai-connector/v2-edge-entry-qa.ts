// Deployment source for a future isolated QA function ONLY, deliberately outside
// supabase/functions. Do not deploy from this draft; no production credentials.
import {createClient} from 'npm:@supabase/supabase-js@2.118.0';
import {createSupabaseQaGateway} from './v2-supabase-gateway-qa.mjs';
const env=(k:string)=>Deno.env.get(k)||'';
let handler:((req:Request)=>Promise<Response>)|null=null;
try{
 const url=env('SUPABASE_URL'),service=env('SUPABASE_SERVICE_ROLE_KEY'),anon=env('SUPABASE_ANON_KEY');
 const host=new URL(url).hostname;
 if(env('WAI_V2_QA_GATEWAY')==='enabled'&&host===env('WAI_V2_QA_EXPECTED_HOST')&&
   host!=='vgsepaaewbctjsjcpeta.supabase.co'&&service&&anon){
  const serviceClient=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}});
  handler=createSupabaseQaGateway({serviceClient,privateKey:env('WAI_V2_QA_SIGNING_PRIVATE_PEM'),
   machineEntries:JSON.parse(env('WAI_V2_QA_MACHINE_DIGESTS')),
   createUserClient:(jwt:string)=>createClient(url,anon,{global:{headers:{Authorization:'Bearer '+jwt}},auth:{persistSession:false,autoRefreshToken:false}})});
 }
}catch{/* fail closed: never log secrets or configuration */}
Deno.serve(req=>handler?handler(req):new Response('{"error":"QA cerrado"}',{status:503,headers:{'content-type':'application/json','cache-control':'no-store'}}));
