import type { Metadata } from "next";
import { formatDateTime } from "@/lib/time";
import { CalendarDays, Clock3 } from "lucide-react";
import { AttendanceTabs } from "../tabs";
import { AttendanceRefresh } from "@/components/attendance-refresh";
import { MonthNav } from "@/components/month-nav";
import { requirePermission } from "@/lib/auth/current-user";
import { can } from "@/lib/auth/permissions";
import { WEEKLY_OFF_DAYS, formatDayKey, istDateKey, isValidMonth, keyFromDbDate } from "@/lib/dates";
import { LEAVE_TYPE_LABELS, canCancelLeave, leaveCalendar, myLeave, pendingLeave, recentDecisions } from "@/services/leave";
import { ApplyForLeave, CancelLeave, DecideLeave } from "../../leave/leave-forms";

export const metadata: Metadata = { title: "Apply Leave" };

const STATUS_STYLE = {
  PENDING: "bg-warning/10 text-warning",
  APPROVED: "bg-success/10 text-success",
  REJECTED: "bg-danger/10 text-danger",
  CANCELLED: "bg-background text-muted",
} as const;

function range(r: { fromDate: Date; toDate: Date; halfDay: boolean }) {
  const from = keyFromDbDate(r.fromDate);
  const to = keyFromDbDate(r.toDate);
  const format = (key:string) => formatDayKey(key,{day:"numeric",month:"short",year:"numeric"});
  return from === to ? `${format(from)}${r.halfDay ? " (half day)" : ""}` : `${format(from)} – ${format(to)}`;
}

export default async function LeavePage({ searchParams }: PageProps<"/attendance/leave">) {
  const user = await requirePermission("leave.apply");
  const todayKey = istDateKey(new Date());
  const requested = String((await searchParams).month ?? "");
  const month = isValidMonth(requested) ? requested : todayKey.slice(0, 7);
  const owner = can(user.role, "leave.approve");
  const teamAccess = can(user.role, "leave.teamRead");

  const [calendar, mine, pending, decided] = await Promise.all([
    leaveCalendar(user, month),
    myLeave(user),
    owner ? pendingLeave(user) : Promise.resolve([]),
    owner ? recentDecisions(user) : Promise.resolve([]),
  ]);
  const calendarProps = { month, todayKey, entries: calendar.entries, holidays: calendar.holidays, weeklyOff: WEEKLY_OFF_DAYS, teamAccess };

  return (
    <div className="space-y-5">
      {teamAccess && <AttendanceRefresh />}
      <h1 className="page-title">Attendance</h1>
      <AttendanceTabs active="/attendance/leave" owner={owner} manager={teamAccess} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h2 className="text-xl font-semibold">Leave Management</h2><p className="text-sm text-muted">Leave requests, team availability and company holidays.</p></div>
        <MonthNav month={month} />
      </div>

      {owner && (
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className="font-semibold text-lg">Waiting for approval <span className="ml-1 text-sm text-muted">({pending.length})</span></h2><p className="text-xs text-muted">Review each request before making a decision.</p></div><span className="text-xs text-muted">Shared owner approval queue</span></div>
          {pending.length === 0 ? (
            <p className="card p-4 text-sm text-muted">You’re all caught up. No requests waiting.</p>
          ) : (
            <ul className="space-y-3">
              {pending.map((r) => (
                <li key={r.id} className="card space-y-4 p-4 sm:p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3"><div className="flex min-w-0 items-center gap-3"><span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-brand/10 font-semibold text-brand" aria-hidden="true">{r.user.name.split(/\s+/).slice(0,2).map(s=>s[0]).join("").toUpperCase()}</span><div><h3 className="font-semibold">{r.user.name}</h3><p className="text-xs text-muted">{LEAVE_TYPE_LABELS[r.type]} leave · Requested {formatDateTime(r.createdAt)}</p></div></div><span className="rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-800">Pending approval</span></div>
                  <div className="grid gap-3 rounded-xl border border-border bg-background/50 p-3 sm:grid-cols-[2fr_1fr]"><div className="flex items-start gap-2"><CalendarDays className="mt-0.5 h-4 w-4 shrink-0 text-muted"/><div><p className="text-xs text-muted">Leave dates</p><p className="mt-1 text-sm font-semibold">{range(r)}</p></div></div><div className="flex items-start gap-2"><Clock3 className="mt-0.5 h-4 w-4 shrink-0 text-muted"/><div><p className="text-xs text-muted">Duration</p><p className="mt-1 text-sm font-semibold">{Number(r.days)} working day{Number(r.days)===1?"":"s"}</p></div></div></div>
                  <div><h4 className="mb-2 text-xs font-semibold text-muted">Reason for leave</h4><div className="max-w-4xl whitespace-pre-wrap break-words rounded-lg bg-background/60 px-4 py-3 text-sm leading-relaxed">{r.reason}</div></div>
                  {r.userId === user.id ? <p className="text-xs text-muted">Your own request: the other owner decides it.</p> : <DecideLeave id={r.id} />}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {teamAccess && <p className="text-sm text-muted">{owner ? "Review requests and plan team availability. Both owners see the same approval queue." : "See your team’s approved and pending leave for planning. Only owners can make approval decisions."}</p>}
      <ApplyForLeave key={month} calendar={calendarProps} />

      <section className="card p-0">
        <h2 className="border-b border-border px-4 py-3 font-semibold">My requests</h2>
        <RequestTable rows={mine} cancelFrom={todayKey} />
        <p className="border-t border-border px-4 py-2 text-xs text-muted">Plans changed? You can cancel a request while it waits, or approved leave up to the day it starts.</p>
      </section>

      {owner && decided.length > 0 && (
        <section className="card p-0">
          <h2 className="border-b border-border px-4 py-3 font-semibold">Recently decided</h2>
          <RequestTable rows={decided} showName />
        </section>
      )}
    </div>
  );
}

type Row = Awaited<ReturnType<typeof myLeave>>[number];

function RequestTable({ rows, cancelFrom, showName }: { rows: Row[]; cancelFrom?: string; showName?: boolean }) {
  if (!rows.length) return <p className="px-4 py-4 text-sm text-muted">No requests yet.</p>;
  return (
    <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="border-b border-border text-left text-xs text-muted">{showName&&<th className="px-4 py-2">Employee</th>}<th className="px-4 py-2">Dates</th><th className="px-4 py-2">Type</th><th className="px-4 py-2">Days</th><th className="px-4 py-2">Status / decision</th><th className="px-4 py-2">Action</th></tr></thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.id} className="border-b border-border last:border-0 transition hover:bg-background/60">
            {showName && <td className="px-4 py-2 font-medium">{r.user.name}</td>}
            <td className="px-4 py-2">{range(r)}</td>
            <td className="px-4 py-2">{LEAVE_TYPE_LABELS[r.type]}</td>
            <td className="px-4 py-2 tabular-nums">{Number(r.days)} d</td>
            <td className="px-4 py-2">
              <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_STYLE[r.status]}`}>{r.status.charAt(0) + r.status.slice(1).toLowerCase()}</span>
              {r.decidedBy && <span className="ml-2 text-xs text-muted">by {r.decidedBy.name}{r.decidedAt ? ` · ${formatDateTime(r.decidedAt)}` : ""}{r.decisionNote ? `: “${r.decisionNote}”` : ""}</span>}
            </td>
            <td className="px-4 py-2 text-right">{cancelFrom && canCancelLeave(r, cancelFrom) && <CancelLeave id={r.id} />}</td>
          </tr>
        ))}
      </tbody>
    </table></div>
  );
}
