import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AttendanceControl } from "@/components/attendance-control";
import { WorkReportEditor } from "@/components/work-report-editor";
import { IndividualAttendanceCalendar } from "@/components/individual-attendance-calendar";
import { personMonthCalendar } from "@/services/team-attendance";
import { MonthNav } from "@/components/month-nav";
import { requirePermission, requireUser } from "@/lib/auth/current-user";
import { can } from "@/lib/auth/permissions";
import { istDateKey, isValidMonth } from "@/lib/dates";
import { getToday } from "@/services/attendance";
import { AttendanceTabs } from "./tabs";

export const metadata: Metadata = { title: "Attendance" };

export default async function AttendancePage({ searchParams }: PageProps<"/attendance">) {
  if (can((await requireUser()).role, "attendance.viewAll")) redirect("/attendance/team");
  const user = await requirePermission("attendance.own");
  const todayKey = istDateKey(new Date());
  const requested = String((await searchParams).month ?? "");
  const month = isValidMonth(requested) ? requested : todayKey.slice(0, 7);
  const [today, sheet] = await Promise.all([getToday(user), personMonthCalendar(user, user.id, month)]);

  return (
    <div className="space-y-6">
      <h1 className="page-title">Attendance</h1>
      <AttendanceTabs active="/attendance" owner={false} manager={can(user.role, "attendance.teamRead")} />
      <section className="card">
        <h2 className="mb-4 font-semibold">Today</h2>
        <AttendanceControl key={today.asOf} initial={today} size="large" />
      </section>
      <WorkReportEditor today={today} />
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-bold">My record</h2>
          <MonthNav month={month} />
        </div>
        <p className="text-sm text-muted">Your record is read-only. If something is wrong, message the owners.</p>
        <IndividualAttendanceCalendar key={month} row={sheet.row} month={month} today={sheet.today} workingDays={sheet.workingDays} owner={false} showNotes />
      </section>
    </div>
  );
}
