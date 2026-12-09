"use client";

import { useRef, useState } from "react";
import { useFeedbackActionState, FeedbackButton } from "@/components/feedback";
import { applyForLeaveAction, cancelLeaveAction, decideLeaveAction } from "@/server/actions/leave";
import { Check, X } from "lucide-react";
import { LeaveCalendar } from "./leave-calendar";

type CalendarProps = Omit<Parameters<typeof LeaveCalendar>[0], "onPick" | "picked">;

export function ApplyForLeave({ calendar }: { calendar: CalendarProps }) {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [state, action, pending] = useFeedbackActionState(applyForLeaveAction, undefined);
  const single = from !== "" && from === to;

  return (
    <div className="space-y-4">
      <LeaveCalendar {...calendar} picked={from ? { from, to: to || from } : undefined} onPick={(f, t) => { setFrom(f); setTo(t); }} />
      <form id="apply-leave" action={action} className="card scroll-mt-24 space-y-4">
        <h2 className="text-lg font-bold">Apply for leave</h2>
        <p className="text-sm text-muted">Choose Select leave dates on the calendar, click a day to view its details, or type the dates below.</p>
        <div className="grid gap-4 sm:grid-cols-4">
          <div>
            <label htmlFor="fromDate" className="label">From</label>
            <input id="fromDate" name="fromDate" type="date" required value={from} onChange={(e) => { setFrom(e.target.value); if (!to || e.target.value > to) setTo(e.target.value); }} className="field" />
          </div>
          <div>
            <label htmlFor="toDate" className="label">To</label>
            <input id="toDate" name="toDate" type="date" required value={to} min={from} onChange={(e) => setTo(e.target.value)} className="field" />
          </div>
          <div>
            <label htmlFor="type" className="label">Type</label>
            <select id="type" name="type" className="field" defaultValue="CASUAL">
              <option value="CASUAL">Casual</option>
              <option value="SICK">Sick</option>
              <option value="UNPAID">Unpaid</option>
              <option value="OTHER">Other</option>
            </select>
          </div>
          <label className={`flex items-end gap-2 pb-2 text-sm ${single ? "" : "opacity-50"}`}>
            <input type="checkbox" name="halfDay" disabled={!single} /> Half day
          </label>
          <div className="sm:col-span-4">
            <label htmlFor="reason" className="label">Reason</label>
            <textarea id="reason" name="reason" required rows={2} className="field" />
          </div>
        </div>
        {state?.error && <p role="alert" className="text-sm text-danger">{state.error}</p>}
        {state?.ok && <p className="text-sm text-success">{state.ok}</p>}
        <FeedbackButton type="submit" disabled={pending} className="btn-primary">{pending ? "Sending…" : "Request leave"}</FeedbackButton>
      </form>
    </div>
  );
}

export function CancelLeave({ id }: { id: string }) {
  const [state, action, pending] = useFeedbackActionState(cancelLeaveAction, undefined);
  return (
    <form
      action={action}
      className="inline"
      onSubmit={(e) => {
        if (!window.confirm("Cancel this leave? The owners will be told.")) e.preventDefault();
      }}
    >
      <input type="hidden" name="id" value={id} />
      <FeedbackButton type="submit" disabled={pending} className="btn-secondary px-2.5 py-1 text-xs text-danger">
        {pending ? "Cancelling…" : "Cancel leave"}
      </FeedbackButton>
      {state?.error && <span className="ml-2 text-xs text-danger">{state.error}</span>}
    </form>
  );
}

export function DecideLeave({ id }: { id: string }) {
  const [state, action, pending] = useFeedbackActionState(decideLeaveAction, undefined);
  const [note,setNote]=useState("");
  const [error,setError]=useState("");
  const [decision,setDecision]=useState<"approve"|"reject"|null>(null);
  const noteRef=useRef<HTMLTextAreaElement>(null);
  if (state?.ok) return <p role="status" className="text-sm text-success">{state.ok}</p>;
  return (
    <form action={action} className="space-y-3 border-t border-border pt-4" onSubmit={e=>{
      const submitter=(e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement|null;
      const choice=submitter?.value;
      if(pending|| (choice!=="approve"&&choice!=="reject")){e.preventDefault();return;}
      if(choice==="reject"&&note.trim().length<3){e.preventDefault();setError("Please enter a reason for rejection (at least 3 characters).");noteRef.current?.focus();return;}
      setError("");setDecision(choice);
    }}>
      <input type="hidden" name="id" value={id} />
      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end">
        <div>
          <label htmlFor={"decision-note-"+id} className="label">Decision note <span className="font-normal text-muted">· Optional for approval, required for rejection</span></label>
          <textarea ref={noteRef} id={"decision-note-"+id} name="note" value={note} maxLength={500} rows={2} onChange={e=>{setNote(e.target.value);setError("");}} aria-invalid={!!error} aria-describedby={"decision-help-"+id} placeholder="Add a message for the employee…" className="field mt-1 w-full resize-y" />
          <div id={"decision-help-"+id} className="mt-1 flex justify-between gap-2 text-xs text-muted"><span>Visible to the employee.</span><span>{note.length}/500</span></div>
        </div>
        <div className="flex flex-wrap gap-2 lg:pb-5">
          <FeedbackButton type="submit" name="decision" value="approve" disabled={pending} className="btn-primary min-w-28 justify-center"><Check className="h-4 w-4"/>{pending&&decision==="approve"?"Approving…":"Approve"}</FeedbackButton>
          <FeedbackButton type="submit" name="decision" value="reject" disabled={pending} className="btn-danger min-w-28 justify-center"><X className="h-4 w-4"/>{pending&&decision==="reject"?"Rejecting…":"Reject"}</FeedbackButton>
        </div>
      </div>
      {(error||state?.error)&&<p role="alert" className="text-sm text-danger">{error||state?.error}</p>}
    </form>
  );
}
