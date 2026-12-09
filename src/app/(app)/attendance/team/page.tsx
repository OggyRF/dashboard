import type { Metadata } from "next";
import Link from "@/components/feedback-link";
import { requirePermission } from "@/lib/auth/current-user";
import { can, ROLE_LABELS } from "@/lib/auth/permissions";
import { STATE_LABELS } from "@/lib/attendance/compute";
import { formatMinutes, istDateKey, istTimeOfDay } from "@/lib/dates";
import { teamToday } from "@/services/attendance";
import { AttendanceRefresh } from "@/components/attendance-refresh";
import { AttendanceTabs } from "../tabs";

export const metadata: Metadata = { title: "Team attendance" };

const BADGE = {
  WORKING: "bg-success/10 text-success",
  ON_BREAK: "bg-warning/10 text-warning",
  LOGGED_OUT: "bg-background text-muted",
  NOT_STARTED: "bg-background text-muted",
} as const;

export default async function TeamAttendancePage() {
  const actor = await requirePermission("attendance.teamRead");
  const team = await teamToday(actor);
  const owner = can(actor.role, "attendance.viewAll");
  const month = istDateKey(new Date()).slice(0, 7);
  const counts = {
    off: team.filter(m=>m.summary.state==="NOT_STARTED"&&(m.holiday||m.weeklyOff)).length,
    interrupted: team.filter(m=>m.connectionInterrupted).length,
    working: team.filter((m) => m.summary.state === "WORKING" && !m.connectionInterrupted).length,
    onBreak: team.filter((m) => m.summary.state === "ON_BREAK").length,
    notIn: team.filter((m) => m.summary.state === "NOT_STARTED" && !m.onLeave && !m.holiday && !m.weeklyOff).length,
    onLeave: team.filter((m) => m.onLeave && m.summary.state==="NOT_STARTED").length,
  };

  return (
    <div className="space-y-5">
      <h1 className="page-title">Attendance</h1>
      <AttendanceTabs active="/attendance/team" owner={owner} manager />
      <AttendanceRefresh />
      <div className="flex items-center justify-between"><div><h2 className="font-semibold">Today’s overview</h2><p className="text-xs text-muted">{istDateKey(new Date())} · IST</p></div><span className="inline-flex items-center gap-2 text-xs font-medium text-success"><span className="h-2 w-2 rounded-full bg-success motion-safe:animate-pulse" />Live · refreshes every 30s</span></div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Count label="Working now" value={counts.working} />
        <Count label="On break" value={counts.onBreak} />
        <Count label="Not logged in yet" value={counts.notIn} />
        <Count label="On leave today" value={counts.onLeave} />
      </div>
      <div className="card p-3">
        <div className="flex items-center justify-between text-sm"><span className="font-medium">Team availability</span><span className="tabular-nums text-success">{team.length ? Math.round(counts.working / team.length * 100) : 0}% working</span></div>
        <div className="mt-2 flex h-2 overflow-hidden rounded-full bg-background" aria-hidden="true">
          <span className="bg-success" style={{width: (team.length ? counts.working/team.length*100 : 0)+"%"}} />
          <span className="bg-warning" style={{width: (team.length ? counts.onBreak/team.length*100 : 0)+"%"}} />
        </div>
        <div className="mt-2 text-xs text-muted">{counts.working} working · {counts.interrupted} connection interrupted · {counts.onBreak} on break · {counts.notIn} not logged in · {counts.onLeave} on leave · {counts.off} holiday / weekly off · {team.length} employees</div>
      </div>
      <div className="card overflow-x-auto p-0">
        <table className="w-full text-sm">
          <thead className="border-b border-border bg-background/60 text-left text-xs tracking-wide text-muted uppercase">
            <tr>
              <th className="px-4 py-3 font-semibold">Person</th>
              <th className="px-4 py-3 font-semibold">Status</th>
              <th className="px-4 py-3 font-semibold">Logged in</th>
              <th className="px-4 py-3 font-semibold">Breaks</th>
              <th className="px-4 py-3 font-semibold">Worked so far</th>
              <th className="px-4 py-3 font-semibold">Logged out</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody>
            {team.map((m) => (
              <tr key={m.userId} className="border-b border-border last:border-0 transition hover:bg-background/60">
                <td className="px-4 py-2">
                  <div className="flex items-center gap-3"><span aria-hidden="true" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand/10 text-xs font-semibold text-brand">{m.name.split(/\s+/).slice(0,2).map(s=>s[0]).join("").toUpperCase()}</span><div><div className="font-medium">{m.name}</div><div className="text-xs text-muted">{ROLE_LABELS[m.role as keyof typeof ROLE_LABELS]}</div></div></div>
                </td>
                <td className="px-4 py-2">
                  <span className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium ${m.connectionInterrupted ? "bg-warning/10 text-warning" : m.summary.state==="NOT_STARTED"&&(m.holiday||m.weeklyOff) ? "bg-[#faf7ef] text-red-700" : BADGE[m.summary.state]}`}>
                    {m.summary.state === "WORKING" && !m.connectionInterrupted && <span className="h-2 w-2 rounded-full bg-success motion-safe:animate-pulse" />}
                    {m.summary.state === "ON_BREAK" && <span className="h-2 w-2 rounded-full bg-warning motion-safe:animate-pulse" />}
                    {m.connectionInterrupted ? "Connection interrupted" : m.autoStopped ? "Automatically stopped" : m.summary.state==="NOT_STARTED"&&m.holiday ? m.holiday : m.summary.state==="NOT_STARTED"&&m.weeklyOff ? "Weekly off" : m.onLeave && m.summary.state === "NOT_STARTED" ? "On leave" : STATE_LABELS[m.summary.state]}
                  </span>
                  {m.summary.firstLoginAt&&(m.holiday||m.weeklyOff)&&<div className="mt-1 text-xs text-red-700">Worked on {m.holiday??"weekly off"}</div>}
                </td>
                <td className="px-4 py-2 tabular-nums">{m.summary.firstLoginAt ? istTimeOfDay(m.summary.firstLoginAt) : "–"}</td>
                <td className="px-4 py-2 tabular-nums">{m.summary.firstLoginAt ? `${formatMinutes(m.summary.breakMinutes)} (${m.summary.breakCount})` : ""}</td>
                <td className="px-4 py-2 font-medium tabular-nums">{m.summary.firstLoginAt ? formatMinutes(m.summary.workedMinutes) : ""}</td>
                <td className="px-4 py-2 tabular-nums">{m.summary.state === "LOGGED_OUT" && m.summary.lastLogoutAt ? istTimeOfDay(m.summary.lastLogoutAt) : ""}</td>
                <td className="px-4 py-2 text-right">
                  <Link href={`/attendance/people/${m.userId}?month=${month}`} className="text-brand hover:underline">Monthly calendar</Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Count({ label, value }: { label: string; value: number }) {
  return (
    <div className="card p-4">
      <div className="text-xs text-muted">{label}</div>
      <div className="mt-1 text-2xl font-semibold">{value}</div>
    </div>
  );
}
