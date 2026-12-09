"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { ROLE_LABELS } from "@/lib/auth/permissions";
import { formatMinutes, formatDayKey } from "@/lib/dates";
import type { TeamCell, TeamRow } from "@/services/team-attendance";

const shades: Record<TeamCell["status"],string> = {
  Present:"bg-emerald-50 text-emerald-800", Working:"bg-emerald-50 text-emerald-800", "On break":"bg-amber-50 text-amber-800",
  Absent:"bg-red-50 text-red-800", Leave:"bg-violet-50 text-violet-800", "Week off":"bg-slate-100 text-slate-600",
  Holiday:"bg-blue-50 text-blue-800", "Not in":"bg-slate-100 text-slate-600", Upcoming:"bg-background text-muted", "Not scheduled":"bg-background text-muted",
};

function issue(c: TeamCell, today: string) {
  return c.status === "Absent" || c.connectionInterrupted || c.autoStopped || (c.hasNote === false && !c.noteWaived && (c.key < today || c.status === "Present"));
}
const summaryHead = ["WD","Leave","Half days","Off","Holiday","Breaks","Auto-stop"];

export function TeamAttendanceSheet({ rows, calendar, today, month, owner }: {
  rows: TeamRow[]; calendar: { key: string; weeklyOff: boolean; holiday: string | null }[]; today: string; month: string; owner: boolean;
}) {
  const [query,setQuery] = useState("");
  const [compact,setCompact] = useState(false);
  const [exceptions,setExceptions] = useState(false);
  const [expanded,setExpanded] = useState(false);
  const [selected,setSelected] = useState<{ id: string; key: string } | null>(null);
  const visible = rows.filter(r => (r.name+" "+ROLE_LABELS[r.role]).toLowerCase().includes(query.toLowerCase()) && (!exceptions || r.cells.some(c=>issue(c,today))));
  const selectedRow = rows.find(r=>r.id===selected?.id);
  const cell = selectedRow?.cells.find(c=>c.key===selected?.key);
  useEffect(() => {
    const handle = (e: KeyboardEvent) => { if(e.key==="Escape"){ if(selected) setSelected(null); else setExpanded(false); } };
    window.addEventListener("keydown", handle);
    return () => window.removeEventListener("keydown", handle);
  },[selected]);
  function download() {
    const quote = (v: unknown) => { const s=String(v??""); return '"'+(/^[=+@-]/.test(s) ? "'"+s : s).replaceAll('"','""')+'"'; };
    const lines = [["Employee","Role","Date","Status","Login IST","Logout IST","Break minutes","Worked minutes","Approved leave","Half day","Auto-stop","Note status"], ...visible.flatMap(r=>r.cells.map(c=>[r.name,ROLE_LABELS[r.role],c.key,c.connectionInterrupted?"Connection interrupted":c.status,c.login,c.logout,c.breaks,c.worked,c.approvedLeave,c.halfDay,c.autoStopped,c.hasNote===null?"":c.hasNote?"Submitted":c.noteWaived?"Waived":"Missing"]))];
    const url=URL.createObjectURL(new Blob([lines.map(l=>l.map(quote).join(",")).join("\r\n")],{type:"text/csv;charset=utf-8"}));
    const a=document.createElement("a"); a.href=url; a.download="team-attendance-"+month+".csv"; a.click(); window.setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  return <section className={expanded?"fixed inset-0 z-50 flex flex-col gap-3 bg-background p-4":"space-y-3"}>
    <div className="flex flex-wrap items-center gap-2">
      <input className="field w-full sm:w-56" aria-label="Search employees" placeholder="Search employees" value={query} onChange={e=>setQuery(e.target.value)} />
      <button type="button" aria-pressed={!compact} className={!compact?"btn-primary":"btn-secondary"} onClick={()=>setCompact(false)}>Detailed</button>
      <button type="button" aria-pressed={compact} className={compact?"btn-primary":"btn-secondary"} onClick={()=>setCompact(true)}>Compact</button>
      <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={exceptions} onChange={e=>setExceptions(e.target.checked)} />Exceptions only</label>
      <div className="flex-1" />
      {owner && <button type="button" className="btn-secondary" onClick={download}>Download CSV</button>}
      <button type="button" className="btn-secondary" onClick={()=>setExpanded(!expanded)}>{expanded?"Exit full screen":"Full screen"}</button>
    </div>
    <div className={"card overflow-auto p-0 "+(expanded?"min-h-0 flex-1":"max-h-[70vh]")}>
      <table className="w-max min-w-full border-separate border-spacing-0 text-xs">
        <thead className="sticky top-0 z-20 text-muted">
          <tr>
            <th scope="col" className="sticky left-0 z-30 min-w-40 border-b border-r border-border bg-surface px-3 py-3 text-left">Employee</th>
            {calendar.map(d=><th scope="col" key={d.key} className={"min-w-20 border-b border-border bg-surface px-2 py-2 "+(d.key===today?"text-brand":"")}>{formatDayKey(d.key,{day:"numeric",month:"short"})}<div className="font-normal">{d.holiday??formatDayKey(d.key,{weekday:"short"})}</div></th>)}
            {summaryHead.map(h=><th scope="col" key={h} className="whitespace-nowrap border-b border-l border-border bg-surface px-3 py-2">{h}</th>)}
            {owner && <th scope="col" className="border-b border-border bg-surface px-3 py-2">Missing notes</th>}
            <th scope="col" className="sticky right-[152px] z-30 w-[64px] min-w-[64px] border-b border-l border-border bg-surface px-2 py-2">Present</th>
            <th scope="col" className="sticky right-[88px] z-30 w-[64px] min-w-[64px] border-b border-l border-border bg-surface px-2 py-2">Absent</th>
            <th scope="col" className="sticky right-0 z-30 w-[88px] min-w-[88px] border-b border-l border-border bg-surface px-2 py-2">Total hours</th>
          </tr>
        </thead>
        <tbody>
          {visible.map(r=><tr key={r.id}>
            <th scope="row" className="sticky left-0 z-10 border-b border-r border-border bg-surface p-3 text-left font-medium"><div>{r.name}</div><div className="mt-1 font-normal text-muted">{ROLE_LABELS[r.role]}</div></th>
            {r.cells.map(c=><td key={c.key} className="border-b border-border p-1 align-middle">
              {c.status==="Upcoming" || c.status==="Not scheduled" ? <span className="block text-center text-muted">—</span> : <button type="button" onClick={()=>setSelected({id:r.id,key:c.key})} className={"w-full rounded-md p-2 text-left hover:ring-1 hover:ring-brand focus-visible:ring-2 focus-visible:ring-brand "+(c.connectionInterrupted?"bg-amber-50 text-amber-800":shades[c.status])+(compact?" min-w-20":" min-w-28")} aria-label={r.name+" "+c.key+" "+c.status}>
                <div className="flex items-center gap-1 font-semibold">{((c.status==="Working"&&!c.connectionInterrupted)||c.status==="On break")&&<span className={"h-1.5 w-1.5 rounded-full motion-safe:animate-pulse "+(c.status==="Working"?"bg-emerald-600":"bg-amber-600")} />}{c.connectionInterrupted?"Connection interrupted":c.status}</div>
                {c.login && <>{!compact && <div className="mt-1 space-y-0.5 tabular-nums"><div>In {c.login}</div><div>Out {c.logout??"—"}</div><div>Break {formatMinutes(c.breaks)}</div></div>}<div className="mt-1 font-semibold tabular-nums">{formatMinutes(c.worked)}</div></>}
                {c.halfDay && <div className="mt-1">½ day leave</div>}
                {c.autoStopped && <div className="mt-1 text-amber-800">Auto-stop</div>}
                {c.hasNote===false && !c.noteWaived && (c.key<today||c.status==="Present") && <div className="mt-1 text-amber-800">Note pending</div>}
              </button>}
            </td>)}
            {[r.totals.scheduled,r.totals.leave,r.totals.halfDays,r.totals.off,r.totals.holiday,formatMinutes(r.totals.breaks),r.totals.autoStopped,...(owner?[r.totals.missingNotes]:[])].map((v,i)=><td key={i} className="whitespace-nowrap border-b border-l border-border px-3 py-2 text-center tabular-nums">{v}</td>)}
            <td className="sticky right-[152px] z-10 w-[64px] min-w-[64px] border-b border-l border-border bg-surface px-2 py-2 text-center tabular-nums text-success">{r.totals.present}</td>
            <td className="sticky right-[88px] z-10 w-[64px] min-w-[64px] border-b border-l border-border bg-surface px-2 py-2 text-center tabular-nums text-danger">{r.totals.absent}</td>
            <td className="sticky right-0 z-10 w-[88px] min-w-[88px] whitespace-nowrap border-b border-l border-border bg-surface px-2 py-2 text-center font-semibold tabular-nums">{formatMinutes(r.totals.worked)}</td>
          </tr>)}
          {!visible.length && <tr><td className="p-4 text-muted" colSpan={calendar.length+summaryHead.length+(owner?5:4)}>No matching employees.</td></tr>}
        </tbody>
      </table>
    </div>
    <p className="text-xs text-muted">Showing {visible.length} of {rows.length} · Daily status and approved leave are separate; attendance days count any recorded login. Current-day hours are provisional. Totals exclude future dates.</p>
    {cell && selectedRow && <div className="fixed inset-0 z-[60] flex justify-end bg-black/30" onClick={()=>setSelected(null)}>
      <aside role="dialog" aria-modal="true" aria-label="Attendance details" className="h-full w-full max-w-md overflow-y-auto bg-surface p-5 shadow-xl" onClick={e=>e.stopPropagation()}>
        <div className="flex items-center justify-between"><h2 className="text-lg font-semibold">{selectedRow.name}</h2><button type="button" className="btn-secondary" onClick={()=>setSelected(null)}>Close</button></div>
        <p className="mt-1 text-sm text-muted">{formatDayKey(cell.key)} · {cell.connectionInterrupted?"Connection interrupted":cell.status}</p>
        <dl className="my-5 grid grid-cols-2 gap-3">{[["Login",cell.login??"—"],["Logout",cell.logout??"—"],["Break",formatMinutes(cell.breaks)],["Worked",formatMinutes(cell.worked)],["Break count",cell.breakCount],["Auto-stopped",cell.autoStopped?"Yes":"No"]].map(([k,v])=><div key={k} className="rounded-lg bg-background p-3"><dt className="text-xs text-muted">{k}</dt><dd className="font-semibold tabular-nums">{v}</dd></div>)}</dl>
        {cell.approvedLeave && <p className="text-sm">Approved {cell.halfDay?"half-day":"full-day"} leave</p>}
        {cell.corrected && <p className="text-sm text-muted">Corrected by owner</p>}
        {owner && <><h3 className="mt-4 font-semibold">Work note</h3><p className="my-2 whitespace-pre-wrap text-sm">{cell.note??"No note submitted."}</p>{cell.dayId && <Link className="btn-secondary" href={"/attendance/days/"+cell.dayId}>Open event history / corrections</Link>}</>}
      </aside>
    </div>}
  </section>;
}
