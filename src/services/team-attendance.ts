import { db } from "@/lib/db";
import { can } from "@/lib/auth/permissions";
import { effectiveEvents, summarizeDay, EVENT_LABELS } from "@/lib/attendance/compute";
import { CONNECTION_WARNING_MINUTES, IDLE_STOP_NOTE } from "@/lib/attendance/presence";
import { dateFromKey, istDateKey, isValidMonth, istTimeOfDay, keyFromDbDate, monthKeys, weekday, WEEKLY_OFF_DAYS } from "@/lib/dates";
import { forbidden, invalid, notFound } from "@/lib/errors";
import type { SessionUser } from "@/services/auth";
import { reportComplete, reportWaived, sweepIdle } from "@/services/attendance";

export type CellStatus = "Present" | "Working" | "On break" | "Absent" | "Leave" | "Week off" | "Holiday" | "Not in" | "Upcoming" | "Not scheduled";
export type TeamCell = {
  key: string; status: CellStatus; connectionInterrupted: boolean; dayId: string | null;
  login: string | null; logout: string | null; worked: number; breaks: number; breakCount: number;
  halfDay: boolean; approvedLeave: boolean; holiday: string | null; weeklyOff: boolean;
  autoStopped: boolean; corrected: boolean; hasNote: boolean | null; noteWaived: boolean; note: string | null;
  entries: { time: string; label: string; source: string }[];
};
export type TeamRow = {
  id: string; name: string; role: SessionUser["role"]; cells: TeamCell[];
  totals: { scheduled: number; present: number; absent: number; leave: number; halfDays: number; off: number; holiday: number; worked: number; breaks: number; autoStopped: number; missingNotes: number };
};

export async function teamMonthSheet(actor: SessionUser, month: string, now = new Date(), personId?: string) {
  if (!can(actor.role, "attendance.teamRead") && !(personId === actor.id && can(actor.role, "attendance.own"))) throw forbidden();
  if (!isValidMonth(month)) throw invalid("Pick a valid month.");
  const owner = can(actor.role, "attendance.viewAll");
  await sweepIdle(now, personId);
  const keys = monthKeys(month);
  const today = istDateKey(now);
  const range = { gte: dateFromKey(keys[0]), lte: dateFromKey(keys.at(-1)!) };
  const [users, days, leaves, holidays] = await Promise.all([
    db.user.findMany({ where: { role: { not: "OWNER" }, ...(personId ? { id: personId } : { OR: [{ status: "ACTIVE" }, { attendanceDays: { some: { date: range } } }] }) }, orderBy: { name: "asc" }, select: { id: true, name: true, role: true, status: true, createdAt: true, deletedAt: true } }),
    db.attendanceDay.findMany({ where: { date: range, ...(personId ? { userId: personId } : {}) }, include: { events: true, corrections: true } }),
    db.leaveRequest.findMany({ where: { status: "APPROVED", ...(personId ? { userId: personId } : {}), fromDate: { lte: range.lte }, toDate: { gte: range.gte } }, select: { userId: true, fromDate: true, toDate: true, halfDay: true } }),
    db.holiday.findMany({ where: { date: range }, select: { date: true, name: true } }),
  ]);
  const byDay = new Map(days.map(d => [d.userId + ":" + keyFromDbDate(d.date), d]));
  const byHoliday = new Map(holidays.map(h => [keyFromDbDate(h.date), h.name]));
  const calendar = keys.map(key => ({ key, weeklyOff: WEEKLY_OFF_DAYS.includes(weekday(key)), holiday: byHoliday.get(key) ?? null }));
  const rows: TeamRow[] = users.map(user => {
    const showNotes = owner || actor.id === user.id;
    const ownDays = days.filter(d => d.userId === user.id);
    const firstRecorded = ownDays.map(d => keyFromDbDate(d.date)).sort()[0];
    const created = istDateKey(user.createdAt);
    const starts = firstRecorded && firstRecorded < created ? firstRecorded : created;
    const ownLeaves = leaves.filter(l => l.userId === user.id);
    const cells: TeamCell[] = calendar.map(({ key, weeklyOff, holiday }) => {
      const d = byDay.get(user.id + ":" + key);
      const effective = d ? effectiveEvents(d.events, d.corrections) : [];
      const dayEnd = new Date(key+"T23:59:59+05:30");
      const s = d ? summarizeDay(effective, now > dayEnd ? dayEnd : now) : null;
      const hasLogin = !!s?.firstLoginAt && key <= today;
      const autoStopped = !!d && (d.autoClosed || effective.some(event => d.events.some(e => e.id === event.id && e.note === IDLE_STOP_NOTE)));
      const matching = ownLeaves.filter(l => key >= keyFromDbDate(l.fromDate) && key <= keyFromDbDate(l.toDate));
      const approvedLeave = !weeklyOff && !holiday && matching.length > 0;
      const halfDay = approvedLeave && matching.every(l => l.halfDay);
      const scheduled = key >= starts && (!user.deletedAt || key <= istDateKey(user.deletedAt)) && (user.status === "ACTIVE" || !!d);
      const status: CellStatus = hasLogin ? s!.state === "WORKING" ? "Working" : s!.state === "ON_BREAK" ? "On break" : "Present" : !scheduled ? "Not scheduled" : holiday ? "Holiday" : weeklyOff ? "Week off" : approvedLeave && !halfDay ? "Leave" : key > today ? "Upcoming" : key === today ? "Not in" : "Absent";
      const connectionInterrupted = key === today && status === "Working" && (!d?.lastSeenAt || now.getTime() - d.lastSeenAt.getTime() > CONNECTION_WARNING_MINUTES * 60_000);
      return { key, status, connectionInterrupted, dayId: d?.id ?? null, login: hasLogin && s?.firstLoginAt ? istTimeOfDay(s.firstLoginAt) : null, logout: hasLogin && s?.state === "LOGGED_OUT" && s.lastLogoutAt ? istTimeOfDay(s.lastLogoutAt) : null, worked: hasLogin ? s!.workedMinutes : 0, breaks: hasLogin ? s!.breakMinutes : 0, breakCount: hasLogin ? s!.breakCount : 0, halfDay, approvedLeave, holiday, weeklyOff, autoStopped: hasLogin && autoStopped, corrected: hasLogin && !!d?.corrected, hasNote: showNotes && hasLogin && d ? reportComplete(d) : null, noteWaived: showNotes && hasLogin && !!d && reportWaived(d), note: showNotes && hasLogin ? d?.workNote ?? null : null, entries: effective.map(e=>({ time: istTimeOfDay(e.at), label: EVENT_LABELS[e.type], source: d?.events.find(raw=>raw.id===e.id)?.source ?? "USER" })) };
    });
    const past = cells.filter(c => c.key <= today && c.status !== "Not scheduled");
    return { id: user.id, name: user.name, role: user.role, cells, totals: {
      scheduled: past.filter(c => !c.weeklyOff && !c.holiday).length,
      present: past.filter(c => !!c.login).length, absent: past.filter(c => c.status === "Absent").reduce((n,c) => n + (c.halfDay ? 0.5 : 1),0),
      leave: past.filter(c => c.approvedLeave).reduce((n,c) => n + (c.halfDay ? 0.5 : 1),0), halfDays: past.filter(c => c.halfDay).length,
      off: past.filter(c => c.weeklyOff).length, holiday: past.filter(c => !!c.holiday && !c.weeklyOff).length,
      worked: past.reduce((n,c) => n+c.worked,0), breaks: past.reduce((n,c) => n+c.breaks,0),
      autoStopped: past.filter(c => c.autoStopped).length, missingNotes: past.filter(c => c.hasNote === false && !c.noteWaived && (c.key < today || c.status === "Present")).length,
    } };
  });
  return { rows, calendar, today, owner, workingDays: calendar.filter(d => !d.weeklyOff && !d.holiday).length };
}

export async function personMonthCalendar(actor: SessionUser, userId: string, month: string, now = new Date()) {
  const result = await teamMonthSheet(actor,month,now,userId);
  const row=result.rows[0];
  if (!row) throw notFound("Team member");
  return { row, today:result.today, workingDays:result.workingDays, calendar:result.calendar, owner:result.owner, showNotes:result.owner||actor.id===userId };
}
