import type { TeamCell } from "@/services/team-attendance";
import { monthKeys, weekday } from "@/lib/dates";
export const HOLIDAY_SURFACE = "bg-[#faf7ef] text-red-700";
export const HOLIDAY_NUMBER = "font-bold text-red-700";
export const WEEKDAYS = ["Sun","Mon","Tue","Wed","Thu","Fri","Sat"];
const shades: Record<TeamCell["status"],string> = {
  Present:"bg-emerald-50 text-emerald-800", Working:"bg-emerald-50 text-emerald-800", "On break":"bg-amber-50 text-amber-800",
  Absent:"bg-red-50 text-red-800", Leave:"bg-violet-50 text-violet-800", "Week off":HOLIDAY_SURFACE, Holiday:HOLIDAY_SURFACE,
  "Not in":"bg-slate-100 text-slate-600", Upcoming:"bg-surface text-muted", "Not scheduled":"bg-background text-muted",
};
export function cellShade(c: TeamCell) { return c.connectionInterrupted?"bg-amber-50 text-amber-800":c.holiday||c.weeklyOff?HOLIDAY_SURFACE:shades[c.status]; }
export function cellLabel(c: TeamCell) {
  if(c.connectionInterrupted) return "Connection interrupted";
  if(c.login&&(c.holiday||c.weeklyOff)) return (c.status==="Working"?"Working":c.status==="On break"?"On break":"Worked")+" on "+(c.holiday||"weekly off");
  if(c.holiday&&c.status==="Holiday") return c.holiday;
  return c.status==="Week off"?"Weekly off":c.status;
}
export function monthGrid(month: string): (string|null)[] {
  const keys=monthKeys(month);
  const cells:(string|null)[]=[...Array<null>(weekday(keys[0])).fill(null),...keys];
  while(cells.length%7)cells.push(null);
  return cells;
}

export const CALENDAR_GRID = "grid min-w-[620px] grid-cols-7 gap-1.5";
export const CALENDAR_TILE = "flex min-w-0 flex-col items-start gap-1 rounded-lg border border-border/70 p-2 text-left hover:ring-1 hover:ring-brand";
export const LEAVE_APPROVED_SURFACE = "bg-violet-50 text-violet-800";
export const LEAVE_PENDING_SURFACE = "bg-amber-50 text-amber-800";
export function calendarDateStyle(key:string,today:string,off:boolean) {
  return off ? HOLIDAY_NUMBER : key===today ? "text-brand" : "";
}
