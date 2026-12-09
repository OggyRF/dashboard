import { db } from "@/lib/db";
import { keyFromDbDate,dateFromKey } from "@/lib/dates";
import { requireClient } from "@/services/clients";
import type { SessionUser } from "@/services/auth";
import { RANGES } from "@/services/gsc";
import { googleConfigured, searchAnalytics, type GscFilter, type GscQuery, type GscApiRow, GoogleError } from "@/lib/google/api";
import { googleAccessToken } from "@/services/google";
import { aggregate, resolveWindow, validDate, dayCount, fullMonth, literalMatch, INTENT_PATTERN, COMMERCIAL_PATTERN, TRANSACTIONAL_PATTERN, DIMENSIONS, OPERATORS, INTENTS, type WorkspaceResult, type Window } from "@/lib/gsc-workspace";
import { invalid, notFound } from "@/lib/errors";
import { z } from "zod";
const MAX_ROWS=5000;
const windowSchema=z.object({start:z.string().refine(validDate),end:z.string().refine(validDate)}).refine(w=>w.start<=w.end&&dayCount(w.start,w.end)<=486);
const schema=z.object({current:windowSchema,previous:windowSchema.nullable(),dimension:z.enum(DIMENSIONS),operator:z.enum(OPERATORS).default("contains"),term:z.string().trim().max(500).default(""),intent:z.enum(INTENTS).default("all"),brand:z.string().trim().max(120).default(""),selected:z.object({dimension:z.enum(["query","page"]),key:z.string().min(1).max(4096)}).nullable().default(null)});
type Request=z.infer<typeof schema>;
async function bounds(sourceId:string){
  const [first,last]=await Promise.all([db.gscDailyTotal.findFirst({where:{dataSourceId:sourceId},orderBy:{date:"asc"},select:{date:true}}),db.gscDailyTotal.findFirst({where:{dataSourceId:sourceId},orderBy:{date:"desc"},select:{date:true}})]);
  return first&&last?{earliest:keyFromDbDate(first.date),latest:keyFromDbDate(last.date)}:null;
}
export async function workspaceOverview(actor:SessionUser,clientId:string,input:Record<string,string>){
  await requireClient(actor,clientId);
  const source=await db.clientDataSource.findUnique({where:{clientId_kind:{clientId,kind:"GSC"}}});
  if(!source)return {source:null} as const;
  const limits=await bounds(source.id);
  if(!limits)return {source,limits:null} as const;
  const selection=resolveWindow(input,limits.earliest,limits.latest,RANGES);
  const get=async(w:Window)=>db.gscDailyTotal.findMany({where:{dataSourceId:source.id,date:{gte:dateFromKey(w.start),lte:dateFromKey(w.end)}},orderBy:{date:"asc"}});
  const [current,previous]=await Promise.all([get(selection.current),selection.previous?get(selection.previous):Promise.resolve([])]);
  const bucket=dayCount(selection.current.start,selection.current.end)>100?7:1;
  const series=[];
  for(let i=0;i<current.length;i+=bucket)series.push({key:keyFromDbDate(current[i].date),...aggregate(current.slice(i,i+bucket))});
  return {source,limits,selection,totals:current.length?aggregate(current):null,previous:previous.length?aggregate(previous):null,series,bucket} as const;
}
function filters(r:Request):GscFilter[]{
  const out:GscFilter[]=[];
  if(r.selected)out.push({dimension:r.selected.dimension,operator:"equals",expression:r.selected.key});
  if(r.term)out.push({dimension:r.dimension,operator:r.operator,expression:r.term});
  if(r.dimension==="query"){
    const patterns={informational:INTENT_PATTERN,commercial:COMMERCIAL_PATTERN,transactional:TRANSACTIONAL_PATTERN};
    if(r.intent==="informational"||r.intent==="commercial"||r.intent==="transactional")out.push({dimension:"query",operator:"includingRegex",expression:patterns[r.intent]});
    if(r.intent==="branded"||r.intent==="nonbranded"){
      if(!r.brand)throw invalid("Enter a brand keyword first.");
      out.push({dimension:"query",operator:r.intent==="branded"?"contains":"notContains",expression:r.brand});
    }
  }
  return out;
}
function query(w:Window,dimensions:GscQuery["dimensions"],f:GscFilter[]):GscQuery{
  return {startDate:w.start,endDate:w.end,dimensions,...(f.length?{dimensionFilterGroups:[{groupType:"and",filters:f}]}:{})};
}
// Per warm server instance; bounded memory and 10-minute expiry. No credentials
// or promises are cached. Authorization and source lookup always precede a hit.
const cache=new Map<string,{until:number;data:WorkspaceResult}>();
export function clearWorkspaceCache(){cache.clear();}
function resultRows(rows:GscApiRow[],prior:GscApiRow[]){
  const p=new Map(prior.map(r=>[r.keys?.[0]??"",aggregate([r])]));
  return rows.filter(r=>r.keys?.[0]).map(r=>({key:r.keys![0],...aggregate([r]),previous:p.get(r.keys![0])??null}));
}
function previousOnly(rows:GscApiRow[],prior:GscApiRow[]){
  const keys=new Set(rows.map(r=>r.keys?.[0]));
  return prior.filter(r=>r.keys?.[0]&&!keys.has(r.keys[0])).map(r=>({key:r.keys![0],...aggregate([r])}));
}
export async function workspaceBreakdown(actor:SessionUser,clientId:string,input:unknown):Promise<WorkspaceResult>{
  await requireClient(actor,clientId);
  const parsed=schema.safeParse(input);if(!parsed.success)throw invalid("Invalid date range or filter.");
  const r=parsed.data;
  if(r.selected&&r.dimension!==(r.selected.dimension==="page"?"query":"page"))throw invalid("Select the opposite dimension for page/query analysis.");
  const source=await db.clientDataSource.findUnique({where:{clientId_kind:{clientId,kind:"GSC"}}});if(!source)throw notFound("Search Console property");
  const limits=await bounds(source.id);if(!limits)throw invalid("No synced history yet.");
  for(const w of [r.current,r.previous])if(w&&(w.start<limits.earliest||w.end>limits.latest))throw invalid("Dates outside synced history.");
  const f=filters(r);
  const key=JSON.stringify([source.id,source.externalId,source.lastSyncAt,r]);
  const hit=cache.get(key);if(hit&&hit.until>Date.now()&&googleConfigured())return hit.data;
  if(googleConfigured()){
    try{
      const token=await googleAccessToken();
      const pull=(w:Window,dimensions:GscQuery["dimensions"],filters:GscFilter[],limit=MAX_ROWS)=>searchAnalytics(token,source.externalId,{...query(w,dimensions,filters),rowLimit:limit,startRow:0},0);
      const selectedFilters=r.selected?[{dimension:r.selected.dimension,operator:"equals" as const,expression:r.selected.key}]:[];
      const [rows,previous,totals,priorTotals,trend]=await Promise.all([
        pull(r.current,[r.dimension],f),r.previous?pull(r.previous,[r.dimension],f):Promise.resolve([]),
        r.selected?pull(r.current,[],selectedFilters,1):Promise.resolve([]),
        r.selected&&r.previous?pull(r.previous,[],selectedFilters,1):Promise.resolve([]),
        r.selected?pull(r.current,["date"],selectedFilters,500):Promise.resolve([])
      ]);
      const data:WorkspaceResult={rows:resultRows(rows,previous),previousOnly:previousOnly(rows,previous),origin:"live",limit:MAX_ROWS,limited:rows.length>=MAX_ROWS||previous.length>=MAX_ROWS,comparison:!!r.previous,...(r.selected?{detail:{totals:totals.length?aggregate(totals):null,previous:priorTotals.length?aggregate(priorTotals):null,series:trend.filter(x=>x.keys?.[0]).map(x=>({key:x.keys![0],...aggregate([x])})).sort((a,b)=>a.key.localeCompare(b.key))}}:{})};
      if(cache.size>=64)cache.delete(cache.keys().next().value!);
      cache.set(key,{until:Date.now()+600000,data});return data;
    }catch(e){
      // Do not turn an invalid regex or an authorization error into misleading empty results.
      if(e instanceof GoogleError&&e.status===400)throw invalid("Google rejected this filter or regex. Check the expression and try again.");
      return snapshot(source.id,r,"Live Google data unavailable. ");
    }
  }
  return snapshot(source.id,r,"Google credentials are not configured in this preview. ");
}
async function snapshot(sourceId:string,r:Request,reason:string):Promise<WorkspaceResult>{
  const month=fullMonth(r.current),prevMonth=r.previous?fullMonth(r.previous):null;
  if(!month)throw invalid(reason+"Choose a completed calendar month to inspect the saved monthly snapshot. Exact custom-range breakdowns require Google.");
  if(r.term&&(r.operator==="includingRegex"||r.operator==="excludingRegex"))throw invalid(reason+"Custom regex requires live Google access.");
  const dimension=r.selected?"QUERY_PAGE":r.dimension==="query"?"QUERY":r.dimension==="page"?"PAGE":r.dimension==="country"?"COUNTRY":"DEVICE";
  const [current,previous]=await Promise.all([
    db.gscRow.findMany({where:{dataSourceId:sourceId,month,dimension},orderBy:{clicks:"desc"}}),
    prevMonth?db.gscRow.findMany({where:{dataSourceId:sourceId,month:prevMonth,dimension},orderBy:{clicks:"desc"}}):Promise.resolve([])
  ]);
  const map=(rows:typeof current):GscApiRow[]=>rows.flatMap(row=>{
    if(r.selected&&(r.selected.dimension==="query"?row.key1:row.key2)!==r.selected.key)return [];
    const key=r.selected?(r.selected.dimension==="query"?row.key2:row.key1):row.key1;
    if(r.term&&!literalMatch(key,r.operator,r.term))return [];
    if(r.dimension==="query"){
      const q=key.toLowerCase();
      if(r.intent==="branded"&&!q.includes(r.brand.toLowerCase()))return [];
      if(r.intent==="nonbranded"&&q.includes(r.brand.toLowerCase()))return [];
      const patterns={informational:/\b(who|what|where|when|why|how|which|can|does|is|are|should|benefits|meaning|difference)\b/i,commercial:/\b(best|top|reviews?|vs|comparison|cost|price|pricing)\b/i,transactional:/\b(buy|book|hire|services?|near me|order|appointment)\b/i};
      if((r.intent==="informational"||r.intent==="commercial"||r.intent==="transactional")&&!patterns[r.intent].test(key))return [];
    }
    return [{keys:[key],...aggregate([row])}];
  });
  const main=map(current),prior=map(previous);
  // The pair snapshot is truncated; totals from pairs would misrepresent the selected page/query.
  return {rows:resultRows(main,prior),previousOnly:previousOnly(main,prior),origin:"snapshot",limit:500,limited:true,comparison:!!prevMonth&&previous.length>0,warning:reason+"Saved monthly top rows only (100–500 per dimension). Missing rows are unknown, not zero. Page/query totals and daily trend need live Google access."};
}
