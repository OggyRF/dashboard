import { getCurrentUser } from "@/lib/auth/current-user";
import { workspaceBreakdown } from "@/services/gsc-workspace";
import { AppError } from "@/lib/errors";
export const maxDuration=60;
export async function POST(request:Request,{params}:{params:Promise<{clientId:string}>}){
  const user=await getCurrentUser();if(!user)return Response.json({error:"Sign in again."},{status:401});
  try{
    const raw=await request.text();if(raw.length>16000)return Response.json({error:"Filter too long."},{status:400});
    let input:unknown;try{input=JSON.parse(raw);}catch{return Response.json({error:"Invalid request."},{status:400});}
    const data=await workspaceBreakdown(user,(await params).clientId,input);
    return Response.json(data,{headers:{"Cache-Control":"private, no-store"}});
  }catch(e){
    if(e instanceof AppError)return Response.json({error:e.message},{status:e.code==="VALIDATION"?400:e.code==="NOT_FOUND"?404:403});
    console.error("GSC workspace failed",e instanceof Error?e.name:"Unknown");
    return Response.json({error:"Could not load Search Console data. Please retry."},{status:500});
  }
}
