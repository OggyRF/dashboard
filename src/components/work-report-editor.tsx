"use client";

import { useEffect, useState, useTransition } from "react";
import { useFeedback, FeedbackButton } from "@/components/feedback";
import { useRouter } from "next/navigation";
import { formatDayKey, formatMinutes } from "@/lib/dates";
import type { TodayView } from "@/services/attendance";
import { saveReportDraftAction, saveWorkNoteAction, suggestedReportAction, waiveReportAction } from "@/server/actions/attendance";

function Editor({ dayKey, initial, previous, worked }: { dayKey: string; initial: string; previous: boolean; worked: number }) {
  const router = useRouter();
  const notify=useFeedback();
  const [note,setNote] = useState(initial);
  const [lastSaved,setLastSaved] = useState(initial);
  const [message,setMessage] = useState("");
  const [busy,startTransition] = useTransition();
  useEffect(() => {
    if (note === lastSaved || busy) return;
    let cancelled=false;
    const timer=window.setTimeout(async () => {
      try {
        const result=await saveReportDraftAction(dayKey,note);
        if (!cancelled) { if(result.error) setMessage(result.error); else { setLastSaved(note); setMessage("Draft saved"); } }
      } catch { if (!cancelled) setMessage("Draft not saved. Reconnect and try again."); }
    }, 900);
    return () => {cancelled=true;window.clearTimeout(timer);};
  },[dayKey,note,lastSaved,busy]);
  return <div className="rounded-xl border border-border bg-surface p-4 space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold">{formatDayKey(dayKey)}</h3><span className="text-xs text-muted">{formatMinutes(worked)} recorded</span></div>
    <textarea className="field min-h-28 w-full" aria-label={"Work report for "+dayKey} value={note} maxLength={3000} onChange={e=>setNote(e.target.value)} placeholder="Client, tasks completed, pending work and blockers" />
    <div className="flex flex-wrap gap-2">
      <FeedbackButton className="btn-secondary" type="button" busy={busy} disabled={busy} onClick={()=>startTransition(async()=>{const r=await suggestedReportAction(dayKey);if(r.error)setMessage(r.error);else if(!r.text)setMessage("No completed Daily Tasks found for this date.");else {const imported=r.text;setNote(n=>(n.trim()?n+"\n\n":"")+imported.slice(0,Math.max(0,3000-n.length-2)));setMessage("Review the imported tasks before submitting.");}})}>Import completed tasks</FeedbackButton>
      <FeedbackButton className="btn-secondary" type="button" disabled={busy} onClick={()=>startTransition(async()=>{const r=await saveReportDraftAction(dayKey,note);setMessage(r.error??"Draft saved");notify(r.error??"Draft saved",!!r.error);if(!r.error)setLastSaved(note);})}>Save draft</FeedbackButton>
      <FeedbackButton className="btn-primary" type="button" busy={busy} disabled={busy||note.trim().length<10} onClick={()=>startTransition(async()=>{const r=await saveWorkNoteAction(dayKey,note);setMessage(r.error??"Report submitted");notify(r.error??"Work report submitted",!!r.error);if(!r.error){setLastSaved(note);router.refresh();}})}>{previous?"Submit pending report":"Submit work report"}</FeedbackButton>
    </div>
    <p role="status" className="text-xs text-muted">{message || (note!==lastSaved?"Unsaved draft":"Drafts are not submitted reports.")}</p>
  </div>;
}

export function WorkReportEditor({ today }: { today: TodayView }) {
  return <section id="work-reports" className="scroll-mt-36 space-y-3">
    <h2 className="text-lg font-semibold">Work reports</h2>
    {today.pendingReports.length>0 && <div className="rounded-xl border border-warning/30 bg-warning/10 p-4"><h3 className="font-semibold text-warning">Pending reports: {today.pendingReports.length}</h3><p className="text-sm">Complete these before your first attendance login today. If a report cannot be completed, ask an owner for an exception.</p></div>}
    {today.pendingReports.map(r=><Editor key={r.key} dayKey={r.key} initial={r.draft??""} previous worked={r.workedMinutes}/>)}
    {today.summary.firstLoginAt && <Editor key={today.dayKey} dayKey={today.dayKey} initial={today.workNoteDraft??today.workNote??""} previous={false} worked={today.summary.workedMinutes}/>}
    {!today.summary.firstLoginAt && !today.pendingReports.length && <p className="text-sm text-muted">Start attendance to draft your work report throughout the day.</p>}
  </section>;
}

export function WaiveReportButton({ dayId }: { dayId: string }) {
  const router=useRouter();
  const notify=useFeedback();
  const [open,setOpen]=useState(false);
  const [reason,setReason]=useState("");
  const [message,setMessage]=useState("");
  const [busy,startTransition]=useTransition();
  return open?<div className="space-y-2 rounded-lg border border-border p-3"><label className="block text-xs">Reason for owner exception</label><input aria-label="Reason" className="field w-full" value={reason} maxLength={300} onChange={e=>setReason(e.target.value)}/><div className="flex gap-2"><FeedbackButton type="button" className="btn-secondary" disabled={busy||reason.trim().length<5} onClick={()=>startTransition(async()=>{const r=await waiveReportAction(dayId,reason);if(r.error){setMessage(r.error);notify(r.error,true);}else{notify("Report exception saved");setOpen(false);router.refresh();}})}>Confirm waiver</FeedbackButton><FeedbackButton type="button" className="btn-secondary" onClick={()=>setOpen(false)}>Cancel</FeedbackButton></div>{message&&<p className="text-xs text-danger">{message}</p>}</div>:<FeedbackButton type="button" className="text-xs font-medium text-brand" onClick={()=>setOpen(true)}>Waive report</FeedbackButton>;
}
