import type { Metadata } from "next";
import { requirePermission } from "@/lib/auth/current-user";
import { isValidMonth, istDateKey, monthKeys, WEEKLY_OFF_DAYS, weekday, formatDayKey } from "@/lib/dates";
import { listHolidays } from "@/services/leave";
import { MonthNav } from "@/components/month-nav";
import { AttendanceTabs } from "../tabs";
import { HolidayRow } from "../../settings/holidays/holiday-forms";
import { CompanyHolidayForm } from "@/components/company-holiday-form";
import { monthGrid, WEEKDAYS, HOLIDAY_NUMBER, HOLIDAY_SURFACE } from "@/lib/attendance/calendar-style";
export const metadata: Metadata = {title:"Company Calendar"};
export default async function CompanyCalendarPage({searchParams}:PageProps<"/attendance/calendar">){
  await requirePermission("settings.manage");
  const today=istDateKey(new Date());
  const requested=String((await searchParams).month??"");
  const month=isValidMonth(requested)?requested:today.slice(0,7);
  const holidays=(await listHolidays(month+"-01")).filter(h=>h.key.startsWith(month));
  const map=new Map(holidays.map(h=>[h.key,h]));
  const keys=monthKeys(month);
  const off=keys.filter(k=>WEEKLY_OFF_DAYS.includes(weekday(k))||map.has(k)).length;
  return <div className="space-y-5">
    <h1 className="page-title">Attendance</h1>
    <AttendanceTabs active="/attendance/calendar" owner/>
    <div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className="text-xl font-semibold">Company Calendar</h2><p className="text-sm text-muted">Manage the holidays shared by attendance and leave.</p></div><MonthNav month={month}/></div>
    <div className="grid grid-cols-3 gap-3">{[["Calendar days",keys.length],["Working days",keys.length-off],["Sundays / holidays",off]].map(([label,value])=><div key={label} className="card p-3"><div className="text-xs text-muted">{label}</div><div className="text-2xl font-semibold">{value}</div></div>)}</div>
    <div className="grid gap-4 xl:grid-cols-[1.4fr_1fr]">
      <section className="card overflow-x-auto p-3"><div className="grid min-w-[460px] grid-cols-7 gap-1">
        {WEEKDAYS.map(w=><div key={w} className={"text-center text-xs py-2 "+(w==="Sun"?HOLIDAY_NUMBER:"text-muted")}>{w}</div>)}
        {monthGrid(month).map((key,i)=>{if(!key)return <div key={"blank"+i} className="min-h-20 rounded bg-background"/>;const holiday=map.get(key);const weekly=WEEKLY_OFF_DAYS.includes(weekday(key));return <div key={key} className={"min-h-20 rounded-lg border border-border/70 p-2 "+(holiday||weekly?HOLIDAY_SURFACE:"bg-surface")}><div className={"text-lg font-semibold "+(holiday||weekly?HOLIDAY_NUMBER:key===today?"text-brand":"")}>{Number(key.slice(8))}</div><div className="text-xs break-words">{holiday?.name??(weekly?"Weekly off":"Working day")}</div></div>;})}
      </div></section>
      <CompanyHolidayForm key={month} initial={month===today.slice(0,7)?today:month+"-01"}/>
    </div>
    <section className="card p-0"><div className="border-b border-border p-4"><h2 className="font-semibold">Holidays this month</h2><p className="text-xs text-muted">Edit the name or date, or remove a holiday. Existing recorded work is preserved.</p></div>{holidays.length?<ul className="divide-y divide-border">{holidays.map(h=><HolidayRow key={h.id} holiday={h}/>)}</ul>:<p className="p-4 text-sm text-muted">No company holidays configured for {formatDayKey(month+"-01",{month:"long"})}.</p>}</section>
    <section className="card p-4"><h2 className="font-semibold">Weekly off policy</h2><p className="mt-1 text-sm text-muted">Sunday is the regular weekly off. Monday–Saturday are working days unless declared a holiday. Future leave durations are recalculated; past or already-started requests are preserved for owner review.</p></section>
  </div>;
}
