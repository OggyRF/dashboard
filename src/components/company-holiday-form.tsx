"use client";
import { useState } from "react";
import { useFeedbackActionState, FeedbackButton } from "@/components/feedback";
import { addHolidayRangeAction } from "@/server/actions/leave";
export function CompanyHolidayForm({initial}:{initial:string}){
  const [from,setFrom]=useState(initial);
  const [to,setTo]=useState(initial);
  const [state,action,pending]=useFeedbackActionState(addHolidayRangeAction,undefined);
  return <form action={action} className="card space-y-3"><h2 className="font-semibold">Add company holiday</h2><p className="text-xs text-muted">Add one day or a range. Existing holidays in the range are not overwritten.</p><label className="label">Holiday name<input name="name" className="field mt-1" required maxLength={80} placeholder="e.g. Christmas break"/></label><div className="grid grid-cols-2 gap-2"><label className="label">From<input name="from" type="date" className="field mt-1" required value={from} onChange={e=>{setFrom(e.target.value);if(e.target.value>to)setTo(e.target.value);}}/></label><label className="label">To<input name="to" type="date" min={from} className="field mt-1" required value={to} onChange={e=>setTo(e.target.value)}/></label></div><FeedbackButton className="btn-primary" disabled={pending} type="submit">{pending?"Saving…":"Add holiday"}</FeedbackButton>{state?.error&&<p role="alert" className="text-sm text-danger">{state.error}</p>}{state?.ok&&<p role="status" className="text-sm text-success">{state.ok}</p>}</form>;
}
