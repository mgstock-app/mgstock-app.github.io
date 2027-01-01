// DRAFT source for isolated deployment review. The machine route has no JWT user
// credentials and never exposes/accepts requests without a signed device ticket.
import {createClient} from 'npm:@supabase/supabase-js@2.118.0';
import {createSupabaseCommercialGateway} from './v2-supabase-commercial-gateway.mjs';
const env=(k:string)=>Deno.env.get(k)||'';
let handler:((req:Request)=>Promise<Response>)|null=null;
try{
 const url=env('SUPABASE_URL'),service=env('SUPABASE_SERVICE_ROLE_KEY'),host=new URL(url).hostname;
 if(env('WAI_V2_COMERCIAL_GATEWAY')==='enabled'&&host===env('WAI_V2_COMERCIAL_EXPECTED_HOST')&&service&&env('WAI_V2_COMERCIAL_TICKET_KEY')&&env('WAI_V2_COMERCIAL_SIGNING_PRIVATE_PEM')){
  const serviceClient=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}});
  handler=createSupabaseCommercialGateway({serviceClient,enabled:true,continuityEnabled:env('WAI_V2_CONTINUIDAD')==='enabled',privateKey:env('WAI_V2_COMERCIAL_SIGNING_PRIVATE_PEM'),ticketKey:env('WAI_V2_COMERCIAL_TICKET_KEY')});
 }
}catch{/* fail closed, no keys or customer data in logs */}
Deno.serve(req=>handler?handler(req):new Response('{"error":"pausado"}',{status:403,headers:{'content-type':'application/json','cache-control':'no-store'}}));
