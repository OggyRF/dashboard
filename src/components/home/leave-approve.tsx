"use client";

import { useActionState } from "react";
import { decideLeaveAction } from "@/server/actions/leave";

export function LeaveApprove({ id }: { id: string }) {
  const [state, action, pending] = useActionState(decideLeaveAction, undefined);
  return (
    <form action={action} className="flex items-center gap-2">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="decision" value="approve" />
      {state?.error && <span role="alert" className="text-xs text-danger">{state.error}</span>}
      <button type="submit" disabled={pending} className="hd-pill hd-red">Approve</button>
    </form>
  );
}
