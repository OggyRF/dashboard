import type { Metadata } from "next";
import Link from "@/components/feedback-link";
import { IndividualAttendanceCalendar } from "@/components/individual-attendance-calendar";
import { MonthNav } from "@/components/month-nav";
import { requirePermission } from "@/lib/auth/current-user";
import { can, ROLE_LABELS } from "@/lib/auth/permissions";
import { istDateKey, isValidMonth } from "@/lib/dates";
import { personMonthCalendar } from "@/services/team-attendance";
import { AttendanceTabs } from "../../tabs";
export const metadata: Metadata = { title: "Monthly attendance calendar" };
export default async function PersonSheetPage({ params, searchParams }: PageProps<"/attendance/people/[userId]">) {
  const actor = await requirePermission("attendance.teamRead");
  const { userId } = await params;
  const requested = String((await searchParams).month ?? "");
  const month = isValidMonth(requested) ? requested : istDateKey(new Date()).slice(0, 7);
  const sheet = await personMonthCalendar(actor,userId,month);
  const owner=can(actor.role,"attendance.correct");
  return <div className="space-y-5">
    <h1 className="page-title print:hidden">Attendance</h1>
    <div className="print:hidden"><AttendanceTabs active="/attendance/team" owner={owner} manager /></div>
    <Link href="/attendance/team" className="text-xs text-muted hover:underline print:hidden">← Team Live</Link>
    <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
      <div className="flex items-center gap-3"><span className="flex h-12 w-12 items-center justify-center rounded-full bg-brand/10 font-semibold text-brand">{sheet.row.name.split(/\s+/).slice(0,2).map(s=>s[0]).join("").toUpperCase()}</span><div><h2 className="text-xl font-semibold">{sheet.row.name}</h2><p className="text-xs text-muted">{ROLE_LABELS[sheet.row.role]} · Individual attendance</p></div></div>
      <MonthNav month={month} />
    </div>
    <IndividualAttendanceCalendar key={month} row={sheet.row} month={month} today={sheet.today} workingDays={sheet.workingDays} owner={owner} showNotes={sheet.showNotes}/>
  </div>;
}
