import { getCurrentUser } from "@/lib/auth/current-user";
import { workspaceBreakdown } from "@/services/gsc-workspace";
import { AppError } from "@/lib/errors";
import { attendanceWorkbook } from "@/lib/attendance/workbook";
import { selectWorkspaceRows,OPPORTUNITIES,SORT_FIELDS,aggregate,classify } from "@/lib/gsc-workspace";
import { z } from "zod";
const exportSchema=z.object({export:z.literal("xlsx"),op:z.enum(OPPORTUNITIES).default("all"),sort:z.enum(SORT_FIELDS).default("clicks"),descending:z.boolean().default(true),minImpr:z.number().min(0).max(1e10).default(100),brand:z.string().max(120).default(""),dimension:z.enum(["query","page","country","device"]),current:z.object({start:z.string(),end:z.string()})});
export const maxDuration=60;
export async function POST(request:Request,{params}:{params:Promise<{clientId:string}>}){
  const user=await getCurrentUser();if(!user)return Response.json({error:"Sign in again."},{status:401});
  try{
    const raw=await request.text();if(raw.length>16000)return Response.json({error:"Filter too long."},{status:400});
    let input:unknown;try{input=JSON.parse(raw);}catch{return Response.json({error:"Invalid request."},{status:400});}
    const data=await workspaceBreakdown(user,(await params).clientId,input);
    const x=exportSchema.safeParse(input);
    if(x.success){
      const p=x.data,rows=selectWorkspaceRows(data,p.op,p.minImpr,p.sort,p.descending),totals=aggregate(rows);
      const summary=[["Metric","Value"],["Start",p.current.start],["End",p.current.end],["Dimension",p.dimension],["Source",data.origin],["Rows",rows.length],["Returned clicks",totals.clicks],["Returned impressions",totals.impressions],["Opportunity",p.op],["Coverage","Returned rows only; missing comparison rows are unknown."]];
      const details:(string|number)[][]=[["Key","Intent","Clicks","Impressions","CTR %","Position","Previous clicks","Click change"],...rows.map(r=>[r.key,p.dimension==="query"?classify(r.key,p.brand):"",r.clicks,r.impressions,r.ctr*100,r.position,r.previous?.clicks??"",r.previous?r.clicks-r.previous.clicks:""])];
      const body=attendanceWorkbook(summary,details,"Search Console");
      return new Response(new Uint8Array(body),{headers:{"Content-Type":"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet","Content-Disposition":`attachment; filename="gsc-${p.dimension}-${p.current.start}-${p.current.end}.xlsx"`,"Cache-Control":"private, no-store"}});
    }
    return Response.json(data,{headers:{"Cache-Control":"private, no-store"}});
  }catch(e){
    if(e instanceof AppError)return Response.json({error:e.message},{status:e.code==="VALIDATION"?400:e.code==="NOT_FOUND"?404:403});
    console.error("GSC workspace failed",e instanceof Error?e.name:"Unknown");
    return Response.json({error:"Could not load Search Console data. Please retry."},{status:500});
  }
}
