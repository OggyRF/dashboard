"use client";
import { useEffect, useState } from "react";
import { CALENDAR_GRID, CALENDAR_TILE, calendarDateStyle, HOLIDAY_NUMBER, HOLIDAY_SURFACE, LEAVE_APPROVED_SURFACE, LEAVE_PENDING_SURFACE, monthGrid, WEEKDAYS } from "@/lib/attendance/calendar-style";
import { formatDayKey, formatMonth, weekday } from "@/lib/dates";
import type { CalendarEntry } from "@/services/leave";
type Holiday = { key: string; name: string };
export function LeaveCalendar({month,todayKey,entries,holidays,weeklyOff,teamAccess=false,onPick,picked}:{
  month:string;todayKey:string;entries:CalendarEntry[];holidays:Holiday[];weeklyOff:number[];teamAccess?:boolean;
  onPick?:(from:string,to:string)=>void;picked?:{from:string;to:string};
}){
  const [scope,setScope]=useState<"team"|"mine">(teamAccess?"team":"mine");
  const [compact,setCompact]=useState(false);
  const [selected,setSelected]=useState<string|null>(null);
  const [anchor,setAnchor]=useState<string|null>(null);
  const [picking,setPicking]=useState(false);
  const [filter,setFilter]=useState<"all"|"APPROVED"|"PENDING">("all");
  const visible=entries.filter(e=>(scope==="team"||e.mine)&&(filter==="all"||e.status===filter));
  const scoped=entries.filter(e=>scope==="team"||e.mine);
  const holidayMap=new Map(holidays.map(h=>[h.key,h.name]));
  const byDay=new Map<string,CalendarEntry[]>();
  for(const e of visible)byDay.set(e.key,[...(byDay.get(e.key)??[]),e]);
  const count=(status:CalendarEntry["status"])=>new Set(scoped.filter(e=>e.status===status).map(e=>e.requestId)).size;
  const offDays=monthGrid(month).filter(k=>k&&(weeklyOff.includes(weekday(k))||holidayMap.has(k))).length;
  const upcoming=scoped.filter(e=>e.key>=todayKey&&e.status==="APPROVED");
  const detail=selected?byDay.get(selected)??[]:[];
  useEffect(()=>{const close=(e:KeyboardEvent)=>{if(e.key==="Escape")setSelected(null);};window.addEventListener("keydown",close);return()=>window.removeEventListener("keydown",close);},[]);
  function click(key:string){
    if(!picking||!onPick){setSelected(key);return;}
    if(weeklyOff.includes(weekday(key))||holidayMap.has(key)){setSelected(key);return;}
    if(!anchor){setAnchor(key);onPick(key,key);}
    else{onPick(anchor<key?anchor:key,anchor<key?key:anchor);setAnchor(null);setPicking(false);}
  }
  return <section className="space-y-4">
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {([["Approved requests",count("APPROVED")],["Pending requests",count("PENDING")],["Upcoming approved leave days",upcoming.reduce((n,e)=>n+(e.halfDay ? 0.5 : 1),0)],["Sundays / holidays",offDays]] as const).map(([label,value])=><div className="card p-3" key={label}><div className="text-xs text-muted">{label}</div><div className="mt-1 text-xl font-semibold tabular-nums">{value}</div></div>)}
    </div>
    <div className="flex flex-wrap items-center gap-2">
      <div className="flex-1"><h2 className="text-lg font-semibold">{formatMonth(month)}</h2><p className="text-xs text-muted">{scope==="team"?"Team leave schedule":"Your leave schedule"} · click any date for details</p></div>
      {teamAccess&&<div className="flex gap-1" aria-label="Calendar scope"><button type="button" aria-pressed={scope==="team"} className={scope==="team"?"btn-primary":"btn-secondary"} onClick={()=>setScope("team")}>Team</button><button type="button" aria-pressed={scope==="mine"} className={scope==="mine"?"btn-primary":"btn-secondary"} onClick={()=>setScope("mine")}>My leave</button></div>}
      <button type="button" aria-pressed={!compact} className={!compact?"btn-primary":"btn-secondary"} onClick={()=>setCompact(false)}>Detailed</button>
      <button type="button" aria-pressed={compact} className={compact?"btn-primary":"btn-secondary"} onClick={()=>setCompact(true)}>Compact</button>
      <select className="field w-auto" aria-label="Leave status" value={filter} onChange={e=>setFilter(e.target.value as typeof filter)}><option value="all">All statuses</option><option value="APPROVED">Approved</option><option value="PENDING">Pending</option></select>
      {onPick&&<button type="button" className={picking?"btn-primary":"btn-secondary"} aria-pressed={picking} onClick={()=>{setPicking(!picking);setAnchor(null);}}>{picking?"Cancel selection":"Select leave dates"}</button>}
    </div>
    {picking&&<p role="status" className="rounded-lg bg-brand/5 p-2 text-sm text-brand">{anchor?"Select the last working day of your leave.":"Select the first working day of your leave."}</p>}
    <div className="card overflow-x-auto p-2">
      <div className={CALENDAR_GRID}>
        {WEEKDAYS.map((day,i)=><div key={day} className={"p-2 text-center text-xs font-semibold "+(i===0?HOLIDAY_NUMBER:"text-muted")}>{day}</div>)}
        {monthGrid(month).map((key,i)=>{
          if(!key)return <div key={"blank-"+i} className="rounded-md bg-background min-h-14"/>;
          const holiday=holidayMap.get(key), off=weeklyOff.includes(weekday(key)), people=byDay.get(key)??[];
          const inPick=!!picked&&key>=picked.from&&key<=picked.to;
          const approved=people.filter(e=>e.status==="APPROVED").length;
          const pending=people.length-approved;
          const shade=holiday||off?HOLIDAY_SURFACE:approved?LEAVE_APPROVED_SURFACE:pending?LEAVE_PENDING_SURFACE:"bg-surface";
          return <button key={key} type="button" onClick={()=>click(key)} aria-label={formatDayKey(key)+(holiday?" "+holiday:off?" Weekly off":"")+", "+approved+" approved, "+pending+" pending"} className={CALENDAR_TILE+" "+shade+(compact?" min-h-[72px]":" min-h-[126px]")+(inPick||selected===key?" ring-2 ring-brand":"")}>
            <span className={"text-lg font-semibold "+calendarDateStyle(key,todayKey,!!holiday||off)}>{Number(key.slice(8))}</span>
            {(holiday||off)&&<span className="text-xs font-semibold text-red-700 break-words">{holiday??"Weekly off"}</span>}
            {!compact&&people.slice(0,3).map(e=><span key={e.requestId} className={"w-full truncate rounded px-1 py-0.5 text-[11px] "+(e.status==="APPROVED"?LEAVE_APPROVED_SURFACE:LEAVE_PENDING_SURFACE)}>{e.mine?"You":e.name}{e.halfDay?" · ½":""} · {e.status==="APPROVED"?"Approved":"Pending"}</span>)}
            {!compact&&people.length>3&&<span className="text-[11px] font-medium">+{people.length-3} more</span>}
            {compact&&approved>0&&<span className="text-xs font-semibold">{approved} approved</span>}
            {compact&&pending>0&&<span className="text-xs font-semibold text-amber-800">{pending} pending</span>}
            {!people.length&&!holiday&&!off&&<span className="text-xs text-muted">{key<todayKey?"—":"No leave"}</span>}
          </button>;
        })}
      </div>
    </div>
    <div className="flex flex-wrap gap-4 text-xs text-muted"><span><span className="mr-1 inline-block h-3 w-3 rounded bg-violet-200"/>Approved leave</span><span><span className="mr-1 inline-block h-3 w-3 rounded bg-amber-200"/>Pending request</span><span><span className="mr-1 inline-block h-3 w-3 rounded border border-border bg-[#faf7ef]"/>Sunday / company holiday</span></div>
    {selected&&<div className="fixed inset-0 z-50 flex justify-end bg-black/30" onClick={()=>setSelected(null)}><aside role="dialog" aria-modal="true" aria-label="Leave details" className="feedback-drawer h-full w-full max-w-md overflow-y-auto bg-surface p-5 shadow-xl" onClick={e=>e.stopPropagation()}>
      <div className="flex items-center justify-between gap-2"><h2 className="text-lg font-semibold">{formatDayKey(selected,{weekday:"long",day:"numeric",month:"long"})}</h2><button type="button" className="btn-secondary" onClick={()=>setSelected(null)}>Close</button></div>
      {(holidayMap.has(selected)||weeklyOff.includes(weekday(selected)))&&<p className={"mt-3 rounded-lg p-3 text-sm font-medium "+HOLIDAY_SURFACE}>{holidayMap.get(selected)??"Weekly off"} · No personal leave required</p>}
      <h3 className="mt-4 font-semibold">{scope==="team"?"Team leave":"Your leave"}</h3>
      {detail.length?<ul className="mt-2 divide-y divide-border">{detail.map(e=><li key={e.requestId} className="flex flex-wrap items-center gap-2 py-3 text-sm"><span className="flex-1 font-medium">{e.mine?"You":e.name}</span><span className="text-xs text-muted">{e.halfDay?"Half day":"Full day"}</span><span className={"rounded px-2 py-1 text-xs font-medium "+(e.status==="APPROVED"?LEAVE_APPROVED_SURFACE:LEAVE_PENDING_SURFACE)}>{e.status==="APPROVED"?"Approved":"Pending"}</span></li>)}</ul>:<p className="mt-2 text-sm text-muted">No matching leave requests on this date.</p>}
      {onPick&&!holidayMap.has(selected)&&!weeklyOff.includes(weekday(selected))&&<button type="button" className="btn-primary mt-4" onClick={()=>{onPick(selected,selected);setSelected(null);setPicking(false);setAnchor(null);document.getElementById("apply-leave")?.scrollIntoView({behavior:"auto"});}}>Apply for leave on this date</button>}
    </aside></div>}
  </section>;
}
