import type { Metadata } from "next";
import { requirePermission } from "@/lib/auth/current-user";
import { istDateKey, isValidMonth } from "@/lib/dates";
import { MonthNav } from "@/components/month-nav";
import { AttendanceRefresh } from "@/components/attendance-refresh";
import { TeamAttendanceSheet } from "@/components/team-attendance-sheet";
import { teamMonthSheet } from "@/services/team-attendance";
import { AttendanceTabs } from "../tabs";

export const metadata: Metadata = { title: "Monthly attendance" };

export default async function MonthlyAttendancePage({ searchParams }: PageProps<"/attendance/monthly">) {
  const actor = await requirePermission("attendance.teamRead");
  const requested = String((await searchParams).month ?? "");
  const month = isValidMonth(requested) ? requested : istDateKey(new Date()).slice(0, 7);
  const sheet = await teamMonthSheet(actor, month);
  return <div className="space-y-5">
    <h1 className="page-title">Attendance</h1>
    <AttendanceTabs active="/attendance/monthly" owner={sheet.owner} manager />
    {month === sheet.today.slice(0, 7) && <AttendanceRefresh />}
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><h2 className="text-lg font-semibold">Monthly attendance sheet</h2><p className="text-xs text-muted">All employees · IST · Totals through {sheet.today < month+"-31" ? sheet.today : month}</p></div>
      <MonthNav month={month} />
    </div>
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {[["Employees",sheet.rows.length],["Scheduled workdays in month",sheet.workingDays],["Weekly offs / holidays",sheet.calendar.length-sheet.workingDays],["Recorded attendance days",sheet.rows.reduce((n,r)=>n+r.totals.present,0)]].map(([label,value])=><div key={label} className="card p-3"><div className="text-xs text-muted">{label}</div><div className="mt-1 text-xl font-semibold tabular-nums">{value}</div></div>)}
    </div>
    <TeamAttendanceSheet key={month} rows={sheet.rows} calendar={sheet.calendar} today={sheet.today} month={month} owner={sheet.owner} />
  </div>;
}
