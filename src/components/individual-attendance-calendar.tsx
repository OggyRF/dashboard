"use client";
import Link from "@/components/feedback-link";
import { useEffect, useState } from "react";
import { cellLabel, cellShade, HOLIDAY_NUMBER, monthGrid, WEEKDAYS } from "@/lib/attendance/calendar-style";
import { formatDayKey, formatMinutes, formatMonth } from "@/lib/dates";
import { ROLE_LABELS } from "@/lib/auth/permissions";
import type { TeamRow } from "@/services/team-attendance";
import { openDayAction } from "@/server/actions/attendance";

export function IndividualAttendanceCalendar({row,month,today,workingDays,owner,showNotes}:{row:TeamRow;month:string;today:string;workingDays:number;owner:boolean;showNotes:boolean}) {
  const [compact,setCompact]=useState(false);
  const [selected,setSelected]=useState<string|null>(null);
  const [includeNotes,setIncludeNotes]=useState(false);
  const byKey=new Map(row.cells.map(c=>[c.key,c]));
  const cell=selected?byKey.get(selected):undefined;
  const totals=row.totals;
  const exportUrl="/api/attendance/export?"+new URLSearchParams({userId:row.id,month,notes:includeNotes?"1":"0"}).toString();
  useEffect(()=>{const close=(e:KeyboardEvent)=>{if(e.key==="Escape")setSelected(null);};window.addEventListener("keydown",close);return()=>window.removeEventListener("keydown",close);},[]);
  return <section className={"space-y-4 attendance-print-root "+(compact?"attendance-print-compact":"")}>
    <div className="hidden print:block"><h1 className="text-2xl font-bold text-brand">HiDigital · Attendance report</h1><p>{row.name} · {ROLE_LABELS[row.role]} · {formatMonth(month)}</p><p className="text-xs text-muted">As of {today} · IST · current-day data provisional</p></div>
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6">
      {([["Company working days",workingDays],["Present to date",totals.present],["Absent to date",totals.absent],["Approved leave days",totals.leave],["Sundays / holidays",row.cells.filter(c=>c.holiday||c.weeklyOff).length],["Hours worked",formatMinutes(totals.worked)]] as const).map(([label,value])=><div key={label} className="card p-3"><div className="text-xs text-muted">{label}</div><div className="mt-1 text-xl font-semibold tabular-nums">{value}</div></div>)}
    </div>
    <div className="flex flex-wrap items-center gap-2 print:hidden">
      <div className="flex-1"><h3 className="text-lg font-semibold">{formatMonth(month)}</h3><p className="text-xs text-muted">Breaks: {formatMinutes(totals.breaks)} · select any day for details</p></div>
      <button type="button" className={!compact?"btn-primary":"btn-secondary"} aria-pressed={!compact} onClick={()=>setCompact(false)}>Detailed</button>
      <button type="button" className={compact?"btn-primary":"btn-secondary"} aria-pressed={compact} onClick={()=>setCompact(true)}>Compact</button>
      {owner&&<><a href={exportUrl+"&format=excel"} className="btn-secondary" download>Excel</a><a href={exportUrl} className="btn-secondary" download>CSV</a></>}
      {showNotes&&<label className="flex items-center gap-1 text-xs"><input type="checkbox" checked={includeNotes} onChange={e=>setIncludeNotes(e.target.checked)}/>Include work notes</label>}
      <button type="button" className="btn-secondary" onClick={()=>window.print()}>Print / Save PDF</button>
    </div>
    <div className="card overflow-x-auto p-2 attendance-calendar-print">
      <div className="grid min-w-[620px] grid-cols-7 gap-1.5 print:min-w-0">
        {WEEKDAYS.map((day,i)=><div key={day} className={"p-2 text-center text-xs font-semibold "+(i===0?HOLIDAY_NUMBER:"text-muted")}>{day}</div>)}
        {monthGrid(month).map((key,i)=>{
          const c=key?byKey.get(key):undefined;
          if(!key||!c)return <div key={"empty-"+i} className="rounded-md bg-background min-h-14"/>;
          return <button type="button" key={key} onClick={()=>setSelected(key)} aria-label={formatDayKey(key)+" "+cellLabel(c)} className={"flex flex-col items-start gap-1 rounded-lg border border-border/70 p-2 text-left hover:ring-1 hover:ring-brand "+cellShade(c)+(compact?" min-h-[72px]":" min-h-[126px]")+(selected===key?" ring-2 ring-brand":"")}>
            <div className="flex w-full items-center justify-between"><span className={"text-lg font-semibold "+(c.holiday||c.weeklyOff?HOLIDAY_NUMBER:key===today?"text-brand":"")}>{Number(key.slice(8))}</span>{(c.status==="Working"&&!c.connectionInterrupted||c.status==="On break")&&<span className={"h-2 w-2 rounded-full motion-safe:animate-pulse "+(c.status==="Working"?"bg-success":"bg-warning")}/>}</div>
            <span className="text-xs font-semibold break-words">{cellLabel(c)}</span>
            {c.login&&<>{!compact&&<span className="text-[11px] tabular-nums"><span className="block">In {c.login}</span><span className="block">Out {c.logout??"—"}</span><span className="block">Break {formatMinutes(c.breaks)}</span></span>}<span className="mt-auto text-sm font-semibold tabular-nums">{formatMinutes(c.worked)}</span></>}
            {c.halfDay&&<span className="text-[11px]">½ day leave</span>}
            {!compact&&c.autoStopped&&<span className="text-[11px] text-amber-800">Auto-stop</span>}
            {!compact&&c.hasNote===false&&!c.noteWaived&&(c.status==="Present"||key<today)&&<span className="text-[11px] text-amber-800">Note pending</span>}
          </button>;
        })}
      </div>
    </div>
    <div className="flex flex-wrap gap-3 text-xs text-muted">{[["Present","bg-emerald-100"],["Absent","bg-red-100"],["Approved leave","bg-violet-100"],["Holiday / Sunday","bg-[#faf7ef]"],["Upcoming","bg-slate-100"]].map(([label,color])=><span key={label} className="flex items-center gap-1"><span className={"h-3 w-3 rounded border border-border "+color}/>{label}</span>)}</div>
    {!compact&&<div className="hidden print:block"><h2 className="font-semibold">Daily attendance</h2><table className="w-full text-xs"><thead><tr>{["Date","Status","In","Out","Break","Worked"].map(h=><th key={h} className="text-left border-b p-1">{h}</th>)}</tr></thead><tbody>{row.cells.filter(c=>c.key<=today||c.holiday||c.weeklyOff).map(c=><tr key={c.key}><td className="p-1 border-b">{formatDayKey(c.key)}</td><td>{cellLabel(c)}</td><td>{c.login??"—"}</td><td>{c.logout??"—"}</td><td>{c.login?formatMinutes(c.breaks):"—"}</td><td>{c.login?formatMinutes(c.worked):"—"}</td></tr>)}</tbody></table></div>}
    {showNotes&&includeNotes&&<div className="hidden print:block"><h2 className="font-semibold">Work reports</h2>{row.cells.filter(c=>c.note).map(c=><div key={c.key} className="my-2 break-inside-avoid"><h3 className="font-medium text-xs">{formatDayKey(c.key)}</h3><p className="whitespace-pre-wrap text-xs">{c.note}</p></div>)}</div>}
    <p className="text-xs text-muted">Working-day total covers the whole month; attendance totals are through today. Recorded holiday work is retained. Present counts recorded login days, including holiday work; leave is shown separately.</p>
    {cell&&<div className="fixed inset-0 z-50 flex justify-end bg-black/30 print:hidden" onClick={()=>setSelected(null)}><aside className="feedback-drawer h-full w-full max-w-md overflow-y-auto bg-surface p-5 shadow-xl" role="dialog" aria-modal="true" aria-label="Daily attendance" onClick={e=>e.stopPropagation()}>
      <div className="flex items-center justify-between"><h2 className="text-lg font-semibold">{formatDayKey(cell.key,{weekday:"long",day:"numeric",month:"long"})}</h2><button type="button" className="btn-secondary" onClick={()=>setSelected(null)}>Close</button></div>
      <p className={"mt-2 rounded-lg p-2 text-sm font-medium "+cellShade(cell)}>{cellLabel(cell)}</p>
      <dl className="my-4 grid grid-cols-2 gap-2">{[["First login",cell.login??"—"],["Last logout",cell.logout??"—"],["Break duration",formatMinutes(cell.breaks)],["Net worked",formatMinutes(cell.worked)],["Break count",cell.breakCount],["Auto-stop",cell.autoStopped?"Yes":"No"]].map(([k,v])=><div key={k} className="rounded-lg bg-background p-3"><dt className="text-xs text-muted">{k}</dt><dd className="font-semibold tabular-nums">{v}</dd></div>)}</dl>
      {cell.approvedLeave&&<p className="text-sm text-violet-700">Approved {cell.halfDay?"half-day":"full-day"} leave</p>}
      {cell.corrected&&<p className="text-sm text-muted">Corrected by owner</p>}
      <h3 className="mt-4 font-semibold">Attendance events</h3>
      {cell.entries.length?<ul className="my-2 divide-y divide-border text-sm">{cell.entries.map((e,i)=><li key={i} className="flex gap-2 py-2"><span className="tabular-nums">{e.time}</span><span>{e.label}</span><span className="ml-auto text-xs text-muted">{e.source==="SYSTEM"?"Automatic":e.source==="OWNER"?"Owner":"Manual"}</span></li>)}</ul>:<p className="my-2 text-sm text-muted">No attendance entries.</p>}
      {showNotes&&<><h3 className="mt-4 font-semibold">Work report</h3><p className="my-2 whitespace-pre-wrap text-sm">{cell.note??(cell.noteWaived?"Waived by owner":"No report submitted.")}</p></>}
      {showNotes&&cell.dayId&&<Link className="btn-secondary" href={"/attendance/days/"+cell.dayId}>Full details{owner?" / corrections":""}</Link>}
      {owner&&!cell.dayId&&cell.key<=today&&<form action={openDayAction}><input type="hidden" name="userId" value={row.id}/><input type="hidden" name="key" value={cell.key}/><button type="submit" className="btn-secondary">Add attendance entries</button></form>}
    </aside></div>}
  </section>;
}
