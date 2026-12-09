"use client";
import { useEffect,useMemo,useState,useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "@/components/feedback-link";
import { FeedbackButton } from "@/components/feedback";
import { TrendChart } from "@/components/trend-chart";
import { formatCount,formatCtr,formatPosition,countryName,deviceName } from "@/lib/gsc-labels";
import { formatMonth,shiftMonth } from "@/lib/dates";
import { classify,aggregate,selectWorkspaceRows,type Sort,type Opportunity,type Dimension,type Operator,type Intent,type Window,type WorkspaceResult,type WorkspaceRow } from "@/lib/gsc-workspace";
import { ArrowUpDown,ExternalLink,Download,Search } from "lucide-react";

type Selection={current:Window;previous:Window|null;mode:string;range:string;month:string|null;custom:boolean};
export function GscDateControls({base,presets,limits,selection,input}:{base:string;presets:Record<string,{label:string;days:number}>;limits:{earliest:string;latest:string};selection:Selection;input:Record<string,string>}){
  const router=useRouter();const [pending,startTransition]=useTransition();
  const [mode,setMode]=useState(selection.custom?"custom":selection.month?"month":selection.range);
  const [month,setMonth]=useState(selection.month??limits.latest.slice(0,7));
  const [from,setFrom]=useState(selection.current.start),[to,setTo]=useState(selection.current.end);
  const [compare,setCompare]=useState(selection.mode);
  const [prevFrom,setPrevFrom]=useState(input.prevFrom??selection.previous?.start??limits.earliest),[prevTo,setPrevTo]=useState(input.prevTo??selection.previous?.end??limits.earliest);
  const months:string[]=[];for(let m=limits.latest.slice(0,7);m>=limits.earliest.slice(0,7)&&months.length<36;m=shiftMonth(m,-1))months.push(m);
  function apply(nextMode=mode){
    const q=new URLSearchParams({compare});
    if(nextMode==="month")q.set("month",month);
    else if(nextMode==="custom"){q.set("from",from);q.set("to",to);}
    else q.set("range",nextMode);
    if(compare==="custom"){q.set("prevFrom",prevFrom);q.set("prevTo",prevTo);}
    startTransition(()=>router.push(base+"?"+q.toString()));
  }
  return <form className="card space-y-3" onSubmit={e=>{e.preventDefault();apply();}}>
    <div className="flex flex-wrap gap-1.5">
      {Object.entries(presets).map(([k,v])=><button key={k} type="button" aria-pressed={mode===k} onClick={()=>{setMode(k);if(compare!=="custom")apply(k);}} disabled={pending} className={"rounded-full border px-3 py-1 text-sm "+(mode===k?"border-brand bg-brand text-white":"border-border bg-surface hover:border-brand")}>{v.label}</button>)}
      {["month","custom"].map(k=><button key={k} type="button" aria-pressed={mode===k} onClick={()=>setMode(k)} className={"rounded-full border px-3 py-1 text-sm "+(mode===k?"border-brand bg-brand text-white":"border-border bg-surface hover:border-brand")}>{k==="month"?"Pick a month":"Custom dates"}</button>)}
    </div>
    <div className="flex flex-wrap items-end gap-3">
      {mode==="month"&&<label className="text-xs text-muted">Month<select className="field mt-1" value={month} onChange={e=>setMonth(e.target.value)}>{months.map(m=><option key={m} value={m}>{formatMonth(m)}</option>)}</select></label>}
      {mode==="custom"&&<><label className="text-xs text-muted">From<input className="field mt-1" required type="date" min={limits.earliest} max={to} value={from} onChange={e=>setFrom(e.target.value)}/></label><label className="text-xs text-muted">To<input className="field mt-1" required type="date" min={from} max={limits.latest} value={to} onChange={e=>setTo(e.target.value)}/></label></>}
      <label className="text-xs text-muted">Compare with<select className="field mt-1" value={compare} onChange={e=>setCompare(e.target.value)}><option value="previous">Previous period / month</option><option value="year">Same dates last year</option><option value="custom">Custom comparison</option><option value="none">No comparison</option></select></label>
      {compare==="custom"&&<><label className="text-xs text-muted">Comparison from<input className="field mt-1" type="date" required min={limits.earliest} max={prevTo} value={prevFrom} onChange={e=>setPrevFrom(e.target.value)}/></label><label className="text-xs text-muted">Comparison to<input className="field mt-1" type="date" required min={prevFrom} max={limits.latest} value={prevTo} onChange={e=>setPrevTo(e.target.value)}/></label></>}
      <FeedbackButton busy={pending} className="btn-primary" type="submit">{pending?"Applying…":"Apply dates"}</FeedbackButton>
    </div><p className="text-xs text-muted">Latest finalized date in the database: {limits.latest}. A partial month compares with the same elapsed days of the previous month.</p>
  </form>;
}
const tabs:[Dimension,string][]=[["query","Queries"],["page","Pages"],["country","Countries"],["device","Devices"]];
const intents:[Intent,string][]=[["all","All queries"],["informational","Informational"],["commercial","Commercial"],["transactional","Transactional"],["branded","Branded"],["nonbranded","Non-branded"]];
const operators:[Operator,string][]=[["contains","Contains"],["notContains","Does not contain"],["equals","Exact match"],["notEquals","Not exact match"],["includingRegex","Matches regex"],["excludingRegex","Does not match regex"]];
type Filters={operator:Operator;term:string;intent:Intent;brand:string};
type Selected={dimension:"query"|"page";key:string};
const defaults=(brand:string):Filters=>({operator:"contains",term:"",intent:"all",brand});
const fmtRange=(w:Window)=>w.start+" – "+w.end;
export function GscWorkspace({clientId,userId,current,previous,brandDefault,base,snapshotMonth,configured}:{clientId:string;userId:string;current:Window;previous:Window|null;brandDefault:string;base:string;snapshotMonth:string;configured:boolean}){
  const [tab,setTab]=useState<Dimension>("query");
  const [selected,setSelected]=useState<Selected|null>(null);
  const [draft,setDraft]=useState<Filters>(defaults(brandDefault));
  const [applied,setApplied]=useState<Filters>(defaults(brandDefault));
  const [revision,setRevision]=useState(0);
  const [savedMessage,setSavedMessage]=useState("");
  const dim=selected?(selected.dimension==="page"?"query":"page"):tab;
  const storageKey="gsc-filter-v1:"+userId+":"+clientId+":"+dim;
  const request={current,previous,dimension:dim,...applied,selected};
  function reset(){const f=defaults(draft.brand);setDraft(f);setApplied(f);}
  function open(row:WorkspaceRow){if(dim==="page"||dim==="query"){setSelected({dimension:dim,key:row.key});reset();}}
  function save(){try{localStorage.setItem(storageKey,JSON.stringify(applied));setSavedMessage("Filter saved on this browser.");}catch{setSavedMessage("Browser storage unavailable.");}}
  function restore(){try{const raw=localStorage.getItem(storageKey);if(!raw){setSavedMessage("No saved filter for this tab.");return;}const f=JSON.parse(raw) as Filters;if(!operators.some(o=>o[0]===f.operator)||!intents.some(o=>o[0]===f.intent)||typeof f.term!=="string"||typeof f.brand!=="string")throw Error();setDraft(f);setApplied(f);setSavedMessage("Saved filter applied.");}catch{setSavedMessage("Could not restore the saved filter.");}}
  return <section className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className="text-lg font-bold">SEO Analysis Workspace</h2><p className="text-xs text-muted">{fmtRange(current)} · {previous?"Compare "+fmtRange(previous):"No comparison"}</p></div><button type="button" className="btn-secondary" onClick={()=>setRevision(n=>n+1)}>Reload results</button></div>
    {!configured&&<div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">Google live credentials are unavailable in this preview. Explore a saved completed month instead. <Link className="font-semibold underline" href={base+"?month="+snapshotMonth}>Open {formatMonth(snapshotMonth)}</Link></div>}
    <div className="card space-y-3">
      <div className="flex flex-wrap gap-1 border-b border-border">
        {tabs.map(([k,label])=><button key={k} type="button" onClick={()=>{setTab(k);setSelected(null);reset();}} aria-pressed={!selected&&tab===k} className={"border-b-2 px-4 py-2 text-sm "+(!selected&&tab===k?"border-brand font-semibold text-brand":"border-transparent text-muted hover:text-brand")}>{label}</button>)}
      </div>
      {selected&&<div className="rounded-lg bg-background p-3"><button type="button" className="text-xs text-brand" onClick={()=>{setSelected(null);reset();}}>← Back to {tab==="query"?"queries":"pages"}</button><h3 className="mt-2 break-all font-semibold">{selected.key}</h3><p className="text-xs text-muted">{selected.dimension==="page"?"Page analysis · Queries this page appears for":"Query analysis · Pages appearing for this query"}</p>{selected.dimension==="page"&&/^https?:\/\//i.test(selected.key)&&<a className="mt-1 inline-flex items-center gap-1 text-xs text-brand" href={selected.key} target="_blank" rel="noreferrer">Open actual page <ExternalLink className="h-3 w-3"/></a>}</div>}
      {dim==="query"&&<div className="flex flex-wrap gap-1.5">{intents.map(([k,label])=><button type="button" key={k} aria-pressed={applied.intent===k} className={"rounded-lg border px-3 py-1.5 text-xs "+(applied.intent===k?"bg-brand text-white border-brand":"border-border hover:border-brand")} onClick={()=>{const f={...draft,intent:k};setDraft(f);setApplied(f);}}>{label}</button>)}</div>}
      <form className="flex flex-wrap items-end gap-2" onSubmit={e=>{e.preventDefault();setApplied({...draft});}}>
        <label className="text-xs text-muted">Match<select className="field mt-1" value={draft.operator} onChange={e=>setDraft({...draft,operator:e.target.value as Operator})}>{operators.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>
        <label className="min-w-40 flex-1 text-xs text-muted">{dim==="query"?"Keyword":dim==="page"?"Page URL":"Value"}<input className="field mt-1" value={draft.term} maxLength={500} onChange={e=>setDraft({...draft,term:e.target.value})} placeholder={dim==="query"?"e.g. nursing":dim==="page"?"/service/":"Enter filter"}/></label>
        {dim==="query"&&<label className="text-xs text-muted">Brand keyword<input className="field mt-1" value={draft.brand} maxLength={120} onChange={e=>setDraft({...draft,brand:e.target.value})}/></label>}
        <button type="submit" className="btn-primary"><Search className="h-4 w-4"/>Apply filter</button><button type="button" className="btn-secondary" onClick={reset}>Clear</button>
      </form>
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted"><button type="button" className="text-brand underline" onClick={save}>Save current filter</button><button type="button" className="text-brand underline" onClick={restore}>Load saved filter</button>{savedMessage&&<span role="status">{savedMessage}</span>}</div>
      <p className="text-xs text-muted">Intent filters use overlapping keyword patterns, not definitive search intent. Table filters do not change the website-level overview above.</p>
    </div>
    <Results key={JSON.stringify([request,revision])} clientId={clientId} request={request} dim={dim} brand={applied.brand} open={open}/>
  </section>;
}
type RequestData={current:Window;previous:Window|null;dimension:Dimension;selected:Selected|null}&Filters;
function Results({clientId,request,dim,brand,open}:{clientId:string;request:RequestData;dim:Dimension;brand:string;open:(row:WorkspaceRow)=>void}){
  const [response,setResponse]=useState<WorkspaceResult|null>(null),[error,setError]=useState("");
  const [sort,setSort]=useState<Sort>("clicks"),[descending,setDescending]=useState(true),[page,setPage]=useState(0),[pageSize,setPageSize]=useState(25);
  const [op,setOp]=useState<Opportunity>("all"),[minImpr,setMinImpr]=useState(100);
  const encoded=JSON.stringify(request);
  useEffect(()=>{const controller=new AbortController();void(async()=>{
    try{const res=await fetch("/api/clients/"+encodeURIComponent(clientId)+"/gsc-workspace",{method:"POST",headers:{"Content-Type":"application/json"},body:encoded,signal:controller.signal});const json=await res.json();if(!res.ok)throw Error(json.error??"Could not load results.");if(!controller.signal.aborted)setResponse(json as WorkspaceResult);}
    catch(e){if(!controller.signal.aborted)setError(e instanceof Error?e.message:"Could not load results.");}
  })();return()=>controller.abort();},[clientId,encoded]);
  const rows=useMemo(()=>selectWorkspaceRows(response,op,minImpr,sort,descending),[response,op,minImpr,sort,descending]);
  const [exporting,setExporting]=useState(false),[exportError,setExportError]=useState("");
  if(error)return <div role="alert" className="card space-y-2"><h3 className="font-semibold text-warning">Breakdown unavailable</h3><p className="text-sm text-muted">{error}</p></div>;
  if(!response)return <div role="status" className="card space-y-3"><p className="flex items-center gap-2 text-sm text-muted"><span className="feedback-spinner text-brand"/>Loading selected Search Console data…</p>{Array.from({length:5},(_,i)=><div key={i} className="feedback-skeleton h-8 rounded-lg"/>)}</div>;
  const totals=aggregate(rows),size=Math.max(1,Math.ceil(rows.length/pageSize)),visible=rows.slice(page*pageSize,(page+1)*pageSize);
  const change=(r:WorkspaceRow)=>r.previous?r.clicks-r.previous.clicks:null;
  function sortBy(s:Sort){setPage(0);if(sort===s)setDescending(!descending);else{setSort(s);setDescending(s!=="key"&&s!=="position");}}
  async function downloadExcel(){
    if(exporting)return;setExporting(true);setExportError("");
    try{const res=await fetch("/api/clients/"+encodeURIComponent(clientId)+"/gsc-workspace",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({...request,export:"xlsx",op,minImpr,sort,descending})});if(!res.ok||!res.headers.get("Content-Type")?.includes("spreadsheetml"))throw Error("Could not generate Excel. Please try again.");const url=URL.createObjectURL(await res.blob());const a=document.createElement("a");a.href=url;a.download="gsc-"+dim+"-"+request.current.start+"-"+request.current.end+".xlsx";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}catch(e){setExportError(e instanceof Error?e.message:"Excel export failed.");}finally{setExporting(false);}
  }
  function download(){
    const escape=(v:string|number)=>{const s=String(v);return '"'+(/^[=+\-@\t\r]/.test(s)?"'"+s:s).replaceAll('"','""')+'"';};
    const header=["Dimension","Key","Intent","Clicks","Impressions","CTR","Position","Previous clicks","Click change","From","To","Source"];
    const data=rows.map(r=>[dim,r.key,dim==="query"?classify(r.key,brand):"",r.clicks,r.impressions,formatCtr(r.ctr),r.position,r.previous?.clicks??"",change(r)??"",request.current.start,request.current.end,response!.origin]);
    const url=URL.createObjectURL(new Blob(["\uFEFF"+[header,...data].map(r=>r.map(escape).join(",")).join("\r\n")],{type:"text/csv;charset=utf-8"}));
    const a=document.createElement("a");a.href=url;a.download="gsc-"+dim+"-"+request.current.start+"-"+request.current.end+".csv";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  return <div className="space-y-3">
    {response.warning&&<p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">{response.warning}</p>}
    {response.detail&&<><div className="grid grid-cols-2 gap-2 lg:grid-cols-4">{(["clicks","impressions","ctr","position"] as const).map(k=>{const fmt=k==="ctr"?formatCtr:k==="position"?formatPosition:formatCount;return <div key={k} className="card p-3"><div className="text-xs text-muted capitalize">{k==="position"?"Average position":k}</div><div className="text-xl font-bold">{response.detail!.totals?fmt(response.detail!.totals[k]):"—"}</div><p className="text-xs text-muted">{response.detail!.previous?"Before: "+fmt(response.detail!.previous[k]):"No comparison data"}</p></div>;})}</div><div className="card"><TrendChart points={response.detail.series}/></div></>}
    <div className="grid grid-cols-3 gap-2">{[["Matching rows",formatCount(rows.length)],["Returned clicks",formatCount(totals.clicks)],["Returned impressions",formatCount(totals.impressions)]].map(([k,v])=><div key={k} className="card p-3"><div className="text-xs text-muted">{k}</div><div className="text-xl font-semibold tabular-nums">{v}</div></div>)}</div>
    <div className="flex flex-wrap items-end gap-2"><label className="text-xs text-muted">Opportunities<select className="field mt-1" value={op} onChange={e=>{setOp(e.target.value as Opportunity);setPage(0);}}><option value="all">All returned rows</option><option value="quick">Quick wins · position 4–20</option><option value="lowctr">Low CTR · below 1%</option>{response.comparison&&<><option value="growing">Growing clicks</option><option value="declining">Declining clicks</option><option value="unmatched">Not returned in comparison</option></>}</select></label>{(op==="quick"||op==="lowctr")&&<label className="text-xs text-muted">Minimum impressions<input className="field mt-1 w-28" type="number" min={0} value={minImpr} onChange={e=>{setMinImpr(Math.max(0,Number(e.target.value)||0));setPage(0);}}/></label>}<span className="flex-1"/><button type="button" className="btn-secondary" onClick={download}><Download className="h-4 w-4"/>CSV</button><FeedbackButton type="button" className="btn-secondary" busy={exporting} onClick={downloadExcel}><Download className="h-4 w-4"/>Excel</FeedbackButton></div>
    {exportError&&<p role="alert" className="text-sm text-danger">{exportError}</p>}
    {request.selected?.dimension==="query"&&response.rows.length>1&&<p className="rounded-lg bg-amber-50 p-3 text-xs text-amber-800">Multiple returned URLs for this query. Review potential keyword overlap; this alone does not establish cannibalisation.</p>}
    <div className="card overflow-x-auto p-0"><table className="w-full min-w-[680px] text-sm"><thead className="bg-background text-xs text-muted"><tr>{([["key",dim==="query"?"Query":dim==="page"?"Page":dim],["clicks","Clicks"],["impressions","Impressions"],["ctr","CTR"],["position","Position"],...(response.comparison?[["change","Click change"]]:[])] as [Sort,string][]).map(([k,label])=><th key={k} aria-sort={sort===k?(descending?"descending":"ascending"):"none"} className={"p-3 "+(k==="key"?"text-left":"text-right")}><button type="button" onClick={()=>sortBy(k)} className={"inline-flex items-center gap-1 "+(sort===k?"text-brand":"")}>{label} {sort===k?(descending?"↓":"↑"):<ArrowUpDown className="h-3 w-3"/>}</button></th>)}</tr></thead><tbody className="divide-y divide-border">{visible.map((r,i)=><tr key={r.key+"-"+i} className="hover:bg-background/70"><td className="p-3 max-w-[480px] break-words">{dim==="page"||dim==="query"?<button type="button" className="text-left font-medium text-brand hover:underline" onClick={()=>open(r)}>{dim==="page"?r.key.replace(/^https?:\/\/[^/]+/,"")||"/":r.key}</button>:<span>{dim==="country"?countryName(r.key):deviceName(r.key)}</span>}{dim==="query"&&<div className="mt-1 text-xs text-muted">{classify(r.key,brand)}</div>}</td><td className="p-3 text-right font-semibold tabular-nums">{formatCount(r.clicks)}</td><td className="p-3 text-right tabular-nums">{formatCount(r.impressions)}</td><td className="p-3 text-right tabular-nums">{formatCtr(r.ctr)}</td><td className="p-3 text-right tabular-nums">{formatPosition(r.position)}</td>{response.comparison&&<td className={"p-3 text-right tabular-nums "+(change(r)===null?"text-muted":change(r)!>0?"text-success":change(r)!<0?"text-danger":"text-muted")}>{change(r)===null?"—":(change(r)!>0?"+":"")+formatCount(change(r)!)}</td>}</tr>)}</tbody></table>{!rows.length&&<p className="p-6 text-center text-sm text-muted">No matching returned rows.</p>}</div>
    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted"><span>{rows.length?Math.min(page*pageSize+1,rows.length):0}–{Math.min((page+1)*pageSize,rows.length)} of {formatCount(rows.length)} rows</span><div className="flex items-center gap-2"><select aria-label="Rows per page" className="field w-auto" value={pageSize} onChange={e=>{setPageSize(Number(e.target.value));setPage(0);}}>{[25,50,100].map(n=><option key={n}>{n}</option>)}</select><button type="button" className="btn-secondary" disabled={page===0} onClick={()=>setPage(n=>n-1)}>Previous</button><span>{page+1} / {size}</span><button type="button" className="btn-secondary" disabled={page+1>=size} onClick={()=>setPage(n=>n+1)}>Next</button></div></div>
    {response.comparison&&response.previousOnly.length>0&&<details className="card"><summary className="cursor-pointer font-medium">Previously returned, not returned now ({formatCount(response.previousOnly.length)})</summary><p className="mt-2 text-xs text-muted">These rows appeared in the comparison period but were not returned for the selected period. They are not confirmed lost rankings; Google limits and privacy may affect visibility. Showing up to 25.</p><div className="mt-3 overflow-x-auto"><table className="w-full text-sm"><thead><tr className="text-xs text-muted"><th className="p-2 text-left">Key</th><th className="p-2 text-right">Previous clicks</th><th className="p-2 text-right">Previous impressions</th></tr></thead><tbody className="divide-y divide-border">{response.previousOnly.slice(0,25).map((r,i)=><tr key={r.key+"-"+i}><td className="p-2 break-all">{r.key}</td><td className="p-2 text-right">{formatCount(r.clicks)}</td><td className="p-2 text-right">{formatCount(r.impressions)}</td></tr>)}</tbody></table></div></details>}
    <p className="text-xs text-muted">{response.origin==="live"?"Google Search Console · finalized web-search data · up to "+response.limit.toLocaleString()+" rows per period.":"Saved monthly snapshot · limited top rows."} {response.limited?"Results are capped or incomplete. ":""}Google hides some queries; row totals may differ from website totals. Missing comparison rows are unknown, not zero.</p>
  </div>;
}
