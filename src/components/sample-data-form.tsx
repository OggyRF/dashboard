"use client";

import { useActionState } from "react";
import { fillSampleDataAction } from "@/server/actions/sample-data";

export function SampleDataForm() {
  const [state, action, pending] = useActionState(fillSampleDataAction, undefined);
  return (
    <form action={action} className="card space-y-3">
      <div>
        <div className="font-medium">Sample data</div>
        <div className="text-sm text-muted">Adds three made-up clients with Search Console, Analytics and website numbers. Press it again any time to bring the numbers up to today. Only on this preview site.</div>
      </div>
      <button type="submit" disabled={pending} className="btn-primary">{pending ? "Filling…" : "Fill sample data"}</button>
      {state?.error && <p role="alert" className="text-sm text-danger">{state.error}</p>}
      {state?.ok && <p role="status" className="text-sm text-success">{state.ok}</p>}
    </form>
  );
}
