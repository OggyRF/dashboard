import type { Metadata } from "next";
import Link from "next/link";
import { WaiveReportButton } from "@/components/work-report-editor";
import { Avatar } from "@/components/avatar";
import { requirePermission } from "@/lib/auth/current-user";
import { ROLE_LABELS } from "@/lib/auth/permissions";
import { addDays, formatDayKey, formatMinutes, istDateKey, isValidKey } from "@/lib/dates";
import { workNotes } from "@/services/attendance";
import { AttendanceTabs } from "../tabs";

export const metadata: Metadata = { title: "Work notes" };

// What each person wrote about their work on a day, written at Log out.
export default async function WorkNotesPage({ searchParams }: PageProps<"/attendance/notes">) {
  const actor = await requirePermission("attendance.viewAll");
  const sp = await searchParams;
  const today = istDateKey(new Date());
  const date = typeof sp.date === "string" && isValidKey(sp.date) && sp.date <= today ? sp.date : today;
  const rows = await workNotes(actor, date);
  const present = rows.filter((r) => r.present || r.note);
  const submitted = present.filter(r=>r.complete).length;
  const waived = present.filter(r=>!r.complete&&r.waived).length;
  const pending = present.filter(r=>!r.complete&&!r.waived&&(date<today||r.logoutType!=="Open")).length;
  const inProgress = present.length-submitted-waived-pending;

  return (
    <div className="max-w-5xl space-y-6">
      <h1 className="page-title">Attendance</h1>
      <AttendanceTabs active="/attendance/notes" owner />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="font-semibold">{formatDayKey(date, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</p>
        <div className="flex items-center gap-2">
          <Link href={`?date=${addDays(date, -1)}`} className="btn-secondary px-3 py-1" aria-label="Previous day">‹</Link>
          {date !== today && <Link href="/attendance/notes" className="btn-secondary py-1">Today</Link>}
          {date < today && <Link href={`?date=${addDays(date, 1)}`} className="btn-secondary px-3 py-1" aria-label="Next day">›</Link>}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">{[["Expected",present.length],["Submitted",submitted],["Pending",pending],["In progress",inProgress],["Waived",waived]].map(([label,value])=><div key={label} className="card p-4"><div className="text-xs text-muted">{label}</div><div className="text-2xl font-semibold">{value}</div></div>)}</div>
      {present.length === 0 ? (
        <div className="card text-sm text-muted">Nobody worked on this day.</div>
      ) : (
        <ul className="space-y-3">
          {present.map((r) => (
            <li key={r.person.id} className="card">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="flex items-center gap-2 font-semibold">
                  <Avatar person={r.person} size="sm" />
                  {r.person.name}
                  <span className="text-xs font-normal text-muted">{ROLE_LABELS[r.person.role]}</span>
                </span>
                <span className="flex items-center gap-3 text-xs text-muted">
                  {r.present && <span>Worked {formatMinutes(r.workedMinutes)}</span>}
                  <span>{r.logoutType}</span>
                  <span className={r.complete?"text-success":r.waived?"text-muted":"text-warning"}>{r.complete?"Submitted":r.waived?"Waived":date===today&&r.logoutType==="Open"?"In progress":"Pending"}</span>
                  {r.dayId && <Link href={`/attendance/days/${r.dayId}`} className="font-semibold text-brand hover:underline">Day details</Link>}
                </span>
              </div>
              <p className={`mt-2 text-sm whitespace-pre-wrap ${r.note ? "" : "text-warning"}`}>{r.note ?? "No note submitted."}</p>
              {r.waived && <p className="mt-2 text-xs text-muted">Owner exception: {r.waiverReason}</p>}
              {!r.complete&&!r.waived&&r.dayId&&date<today&&<WaiveReportButton dayId={r.dayId}/>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
