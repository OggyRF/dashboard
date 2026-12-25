import Link from "next/link";
import { AttendanceControl } from "@/components/attendance-control";
import { AttendanceRefresh } from "@/components/attendance-refresh";
import { ClientTiles } from "@/components/home/client-tiles";
import { ClockTile } from "@/components/home/clock-tile";
import { LeaveApprove } from "@/components/home/leave-approve";
import { MeetList } from "@/components/home/meet-list";
import { Notes } from "@/components/home/notes";
import { ThemeButton, ThemeScope } from "@/components/home/prefs";
import "@/components/home/home.css";
import { requireUser } from "@/lib/auth/current-user";
import { ROLE_LABELS, can } from "@/lib/auth/permissions";
import { STATE_LABELS } from "@/lib/attendance/compute";
import { addDays, dateFromKey, formatDayKey, istDateKey, keyFromDbDate, weekday } from "@/lib/dates";
import { quoteFor } from "@/lib/home";
import { db } from "@/lib/db";
import { getToday, teamToday, type TeamMemberToday } from "@/services/attendance";
import { clientBoxes, myAttendanceMonth, upcomingMeets } from "@/services/home";
import { listHolidays, pendingLeave } from "@/services/leave";

export default async function HomePage({ searchParams }: PageProps<"/">) {
  const user = await requireUser();
  const params = await searchParams;
  const owner = can(user.role, "attendance.viewAll");
  const tracks = can(user.role, "attendance.own");
  const todayKey = istDateKey(new Date());
  const monday = addDays(todayKey, -((weekday(todayKey) + 6) % 7));

  const [today, month, week, team, pending, boxes, meets, holidays] = await Promise.all([
    tracks ? getToday(user) : null,
    tracks ? myAttendanceMonth(user) : null,
    tracks ? db.attendanceDay.findMany({ where: { userId: user.id, date: { gte: dateFromKey(monday), lt: dateFromKey(todayKey) } }, select: { date: true, workedMinutes: true } }) : [],
    owner ? teamToday(user) : [],
    can(user.role, "leave.approve") ? pendingLeave(user) : [],
    clientBoxes(user),
    upcomingMeets(user),
    listHolidays(todayKey),
  ]);

  const mine = boxes.filter((b) => b.mine);
  const dips = boxes.filter((b) => b.dip);
  const holiday = holidays[0];
  const first = user.name.split(" ")[0]!;

  return (
    <ThemeScope>
      {params.password === "changed" && <p className="hd-light rounded-2xl px-4 py-2 text-sm">Your password was changed.</p>}
      {params.denied === "1" && <p className="hd-light rounded-2xl px-4 py-2 text-sm text-danger">You do not have access to that page.</p>}
      <AttendanceRefresh />

      <section className="hd-hero">
        <div className="hd-orb" aria-hidden />
        <div className="hd-mut flex flex-wrap items-start justify-between gap-3 text-sm">
          <span>{formatDayKey(todayKey)}</span>
          <span className="flex flex-col items-end gap-2">
            {today && <span>{STATE_LABELS[today.summary.state]}</span>}
            <ThemeButton />
          </span>
        </div>
        <div>
          <h1 className="text-4xl font-bold sm:text-5xl">Hey {first}, {greeting()}</h1>
          <p className="hd-mut mt-3 max-w-2xl text-lg">{quoteFor(user.id, todayKey)}</p>
        </div>
        {today && <AttendanceControl key={today.asOf} initial={today} size="banner" />}
      </section>

      <div className={`hd-widgets ${owner ? "hd-owner" : ""}`}>
        <ClockTile date={formatDayKey(todayKey)} />
        <section className="hd-tile hd-orange flex flex-col justify-between">
          <h2 className="text-sm font-semibold">Next holiday</h2>
          {holiday ? (
            <div>
              <div className="text-xl leading-tight font-bold">{holiday.name}</div>
              <div className="text-sm">{formatDayKey(holiday.key)}</div>
            </div>
          ) : (
            <div className="text-sm">None added yet</div>
          )}
        </section>

        {today && (
          <>
            <Week monday={monday} days={week} todayKey={todayKey} todayMinutes={Math.floor(today.summary.workedSeconds / 60)} />
            <section className="hd-tile hd-two hd-tall flex flex-col gap-3">
              <h2 className="text-lg font-bold">Today&apos;s timeline</h2>
              <Timeline summary={today.summary} />
              <Link href="/attendance" className="hd-mut mt-auto text-xs font-semibold underline">My attendance</Link>
            </section>
          </>
        )}

        {owner && (
          <>
            <TeamToday team={team} />
            <section className="hd-tile hd-two hd-tall flex flex-col gap-3">
              <h2 className="text-lg font-bold">Needs your attention</h2>
              {!dips.length && !pending.length && <p className="hd-mut text-sm">Nothing right now.</p>}
              {dips.slice(0, 6).map((b) => (
                <div key={b.id} className="flex items-center justify-between gap-2 text-sm">
                  <span><strong>{b.name}</strong><span className="hd-mut block text-xs">Clicks are down{b.strategist ? ` · ${b.strategist.name}` : ""}</span></span>
                  {b.channelId && <Link href={`/chat/${b.channelId}`} className="hd-pill">Group chat</Link>}
                </div>
              ))}
              {dips.length > 6 && <p className="hd-mut text-xs">{dips.length - 6} more in the client boxes below.</p>}
              {pending.map((r) => (
                <div key={r.id} className="flex items-center justify-between gap-2 text-sm">
                  <span><strong>{r.user.name}</strong><span className="hd-mut block text-xs">Leave {formatDayKey(keyFromDbDate(r.fromDate))} to {formatDayKey(keyFromDbDate(r.toDate))}</span></span>
                  <LeaveApprove id={r.id} />
                </div>
              ))}
              <Link href="/attendance/leave" className="hd-mut mt-auto text-xs font-semibold underline">All leave requests</Link>
            </section>
          </>
        )}

        <section className="hd-tile hd-two hd-cl flex flex-col gap-2">
          <h2 className="flex items-baseline justify-between text-lg font-bold">
            {boxes.length && (owner || can(user.role, "clients.viewAll")) && !mine.length ? "All clients" : "My clients"}
            <span className="text-4xl">{mine.length || (can(user.role, "clients.viewAll") ? boxes.length : 0)}</span>
          </h2>
          <p className="hd-mut text-sm">{(mine.length ? mine : boxes).slice(0, 4).map((b) => b.name).join(", ") || `No clients assigned to you as ${ROLE_LABELS[user.role]} yet.`}</p>
          <Link href="/clients" className="hd-mut mt-auto text-xs font-semibold underline">Open clients</Link>
        </section>

        {month && (
          <section className="hd-tile hd-light hd-two hd-att flex flex-col justify-between gap-2">
            <h2 className="text-sm font-semibold">Attendance this month</h2>
            <div className="text-4xl font-bold">{month.percent}%</div>
            <div className="h-2 overflow-hidden rounded-full bg-black/10"><div className="h-full bg-brand" style={{ width: `${month.percent}%` }} /></div>
            <p className="hd-mut text-xs">{month.present} of {month.working} working days · {month.leave} leave this month</p>
          </section>
        )}
      </div>

      <MeetList meets={meets} userId={user.id} />
      <ClientTiles boxes={boxes} viewer={{ id: user.id, role: user.role }} />
      <Notes userId={user.id} />
    </ThemeScope>
  );
}

function Week({ monday, days, todayKey, todayMinutes }: { monday: string; days: { date: Date; workedMinutes: number }[]; todayKey: string; todayMinutes: number }) {
  const worked = new Map(days.map((d) => [keyFromDbDate(d.date), d.workedMinutes]));
  worked.set(todayKey, todayMinutes);
  const bars = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((label, i) => ({ label, key: addDays(monday, i) })).map((d) => ({ ...d, minutes: worked.get(d.key) ?? 0 }));
  const total = [...worked.values()].reduce((a, b) => a + b, 0);
  return (
    <section className="hd-tile hd-dots hd-two flex flex-col gap-2">
      <h2 className="flex justify-between text-sm font-semibold">This week<span>{Math.floor(total / 60)}h {total % 60}m</span></h2>
      <div className="flex flex-1 items-end gap-3" style={{ minHeight: 90 }}>
        {bars.map((b) => (
          <div key={b.key} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
            <div className={`w-full rounded-full ${b.key === todayKey ? "bg-brand" : "bg-black"}`} style={{ height: `${Math.min(80, (b.minutes / 540) * 80)}px`, minHeight: 4 }} title={`${Math.floor(b.minutes / 60)}h ${b.minutes % 60}m`} />
            <span className="hd-mut text-[11px]">{b.label}</span>
          </div>
        ))}
      </div>
    </section>
  );
}

const clock = (d: Date | string) => new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit", hour12: true }).format(new Date(d));

function Timeline({ summary }: { summary: TeamMemberToday["summary"] }) {
  const rows = [
    ...(summary.firstLoginAt ? [{ at: summary.firstLoginAt, label: "Logged in" }] : []),
    ...summary.breaks.flatMap((b) => [{ at: b.start, label: "Break started" }, ...(b.end ? [{ at: b.end, label: "Back to work" }] : [])]),
    ...(summary.state === "LOGGED_OUT" && summary.lastLogoutAt ? [{ at: summary.lastLogoutAt, label: "Logged out" }] : []),
  ].sort((a, b) => Date.parse(String(a.at)) - Date.parse(String(b.at)));
  if (!rows.length) return <p className="hd-mut text-sm">Nothing yet. Log in to start your day.</p>;
  return (
    <ol className="space-y-3 text-sm">
      {rows.map((r, i) => (
        <li key={i} className="flex items-center gap-3">
          <span className="h-2.5 w-2.5 rounded-full bg-brand" />
          <span className="font-semibold tabular-nums">{clock(r.at)}</span>
          <span className="hd-mut">{r.label}</span>
        </li>
      ))}
    </ol>
  );
}

function TeamToday({ team }: { team: TeamMemberToday[] }) {
  const status = (m: TeamMemberToday) => {
    if (m.summary.state === "WORKING") return ["Logged in", "bg-success/15 text-success"];
    if (m.summary.state === "ON_BREAK") return ["On break", "bg-warning/15 text-warning"];
    if (m.summary.state === "LOGGED_OUT") return ["Logged out", "bg-black/10"];
    return [m.onLeave ? "On leave" : "Away", "bg-brand/10 text-brand"];
  };
  return (
    <section className="hd-tile hd-light hd-two hd-team flex flex-col gap-2">
      <h2 className="text-lg font-bold">Team today</h2>
      <ul className="max-h-64 space-y-1.5 overflow-y-auto text-sm">
        {team.map((m) => {
          const [label, style] = status(m);
          return (
            <li key={m.userId} className="flex items-center justify-between gap-2">
              <Link href={`/people/${m.userId}`} className="truncate font-medium">{m.name}</Link>
              <span className={`chip ${style}`}>{label}</span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function greeting() {
  const hour = Number(new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", hour12: false }).format(new Date()));
  if (hour < 12) return "good morning";
  if (hour < 17) return "good afternoon";
  return "good evening";
}
