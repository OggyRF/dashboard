import { addDays, dateFromKey, monthKeys, shiftMonth, isValidMonth } from "@/lib/dates";
import type { Totals, Point } from "@/services/gsc";
export const INTENT_PATTERN = "(?i)\\b(who|what|where|when|why|how|which|can|does|is|are|should|benefits|meaning|difference)\\b";
export const COMMERCIAL_PATTERN = "(?i)\\b(best|top|reviews?|vs|comparison|cost|price|pricing)\\b";
export const TRANSACTIONAL_PATTERN = "(?i)\\b(buy|book|hire|services?|near me|order|appointment)\\b";
export const DIMENSIONS = ["query","page","country","device"] as const;
export const OPERATORS = ["contains","notContains","equals","notEquals","includingRegex","excludingRegex"] as const;
export const INTENTS = ["all","informational","commercial","transactional","branded","nonbranded"] as const;
export type Dimension = typeof DIMENSIONS[number];
export type Operator = typeof OPERATORS[number];
export type Intent = typeof INTENTS[number];
export type Window = {start:string;end:string};
export type WorkspaceRow = Totals & {key:string;previous:Totals|null};
export type WorkspaceResult = {rows:WorkspaceRow[];previousOnly: (Totals & {key:string})[];origin:"live"|"snapshot";limit:number;limited:boolean;comparison:boolean;detail?:{totals:Totals|null;previous:Totals|null;series:Point[]}; warning?:string};
export function validDate(key:string){return /^\d{4}-\d{2}-\d{2}$/.test(key)&&Number.isFinite(dateFromKey(key).getTime())&&dateFromKey(key).toISOString().slice(0,10)===key;}
export function dayCount(a:string,b:string){return Math.round((dateFromKey(b).getTime()-dateFromKey(a).getTime())/86400000)+1;}
export function previousYear(key:string){const month=shiftMonth(key.slice(0,7),-12);return month+"-"+String(Math.min(Number(key.slice(8)),monthKeys(month).length)).padStart(2,"0");}
export function resolveWindow(input:Record<string,string>,earliest:string,latest:string,presets:Record<string,{days:number}>){
  const range=Object.hasOwn(presets,input.range)?input.range:"28d";
  const month=input.month&&isValidMonth(input.month)&&input.month>=earliest.slice(0,7)&&input.month<=latest.slice(0,7)?input.month:null;
  const custom=!!input.from&&!!input.to&&validDate(input.from)&&validDate(input.to)&&input.from<=input.to&&input.from>=earliest&&input.to<=latest&&dayCount(input.from,input.to)<=486;
  const end=custom?input.to:month?min(monthKeys(month).at(-1)!,latest):latest;
  const start=custom?input.from:max(month?month+"-01":addDays(end,-presets[range].days+1),earliest);
  const current={start,end};
  const mode=["previous","year","custom","none"].includes(input.compare)?input.compare:"previous";
  let previous:Window|null=null;
  if(mode==="year")previous={start:previousYear(start),end:previousYear(end)};
  else if(mode==="custom"&&validDate(input.prevFrom??"")&&validDate(input.prevTo??"")&&input.prevFrom<=input.prevTo)previous={start:input.prevFrom,end:input.prevTo};
  else if(mode==="previous"){
    if(month&&!custom&&start===month+"-01"){
      const prior=monthKeys(shiftMonth(month,-1));
      previous={start:prior[0],end:end===monthKeys(month).at(-1)?prior.at(-1)!:prior[Math.min(dayCount(start,end),prior.length)-1]};
    } else previous={start:addDays(start,-dayCount(start,end)),end:addDays(start,-1)};
  }
  if(previous&&(previous.start<earliest||previous.end>latest||dayCount(previous.start,previous.end)>486))previous=null;
  return {current,previous,mode,range,month:custom?null:month,custom,warning:(input.from||input.to)&&!custom?"Custom dates were outside the available history or invalid. Showing the default selection.":null};
}
function min(a:string,b:string){return a<b?a:b;}
function max(a:string,b:string){return a>b?a:b;}
export function fullMonth(w:Window){return w.start.slice(0,7)===w.end.slice(0,7)&&w.start.endsWith("-01")&&w.end===monthKeys(w.start.slice(0,7)).at(-1)?w.start.slice(0,7):null;}
export function aggregate(rows:{clicks:number;impressions:number;position:number}[]):Totals{
  let clicks=0,impressions=0,weight=0;for(const row of rows){clicks+=row.clicks;impressions+=row.impressions;weight+=row.position*row.impressions;}
  return {clicks,impressions,ctr:impressions?clicks/impressions:0,position:impressions?weight/impressions:0};
}
export function classify(query:string,brand=""){
  const q=query.toLowerCase();
  if(brand.trim()&&q.includes(brand.trim().toLowerCase()))return "Branded";
  if(/\b(who|what|where|when|why|how|which|can|does|is|are|should|benefits|meaning|difference)\b/i.test(q))return "Informational";
  if(/\b(best|top|reviews?|vs|comparison|cost|price|pricing)\b/i.test(q))return "Commercial";
  if(/\b(buy|book|hire|services?|near me|order|appointment)\b/i.test(q))return "Transactional";
  return "Unclassified";
}
export function literalMatch(value:string,operator:Operator,term:string){
  const a=value.toLowerCase(),b=term.toLowerCase();
  if(operator==="contains")return a.includes(b);
  if(operator==="notContains")return !a.includes(b);
  if(operator==="equals")return value===term;
  if(operator==="notEquals")return value!==term;
  return false; // Never execute arbitrary user regex in Node or browser.
}

export const SORT_FIELDS=["key","clicks","impressions","ctr","position","change"] as const;
export const OPPORTUNITIES=["all","quick","lowctr","growing","declining","unmatched"] as const;
export type Sort=typeof SORT_FIELDS[number];
export type Opportunity=typeof OPPORTUNITIES[number];
export function selectWorkspaceRows(response:WorkspaceResult|null,op:Opportunity,minImpr:number,sort:Sort,descending:boolean){
  const list=(response?.rows??[]).filter(r=>op==="all"||(op==="quick"&&r.position>=4&&r.position<=20&&r.impressions>=minImpr)||(op==="lowctr"&&r.impressions>=minImpr&&r.ctr<.01)||(op==="growing"&&r.previous!==null&&r.clicks>r.previous.clicks)||(op==="declining"&&r.previous!==null&&r.clicks<r.previous.clicks)||(op==="unmatched"&&r.previous===null&&response?.comparison));
  return [...list].sort((a,b)=>{
    if(sort==="key")return (descending?-1:1)*a.key.localeCompare(b.key);
    if(sort==="change"){const av=a.previous?a.clicks-a.previous.clicks:null,bv=b.previous?b.clicks-b.previous.clicks:null;if(av===null)return bv===null?0:1;if(bv===null)return -1;return (descending?-1:1)*(av-bv);}
    return (descending?-1:1)*(a[sort]-b[sort]);
  });
}
