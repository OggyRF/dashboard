import Link from "next/link";
import { Briefcase, CalendarCheck2 } from "lucide-react";
import { AttendanceControl } from "@/components/attendance-control";
import { AttendanceRefresh } from "@/components/attendance-refresh";
import { AskButton, ClientTiles } from "@/components/home/client-tiles";
import { ClockTile } from "@/components/home/clock-tile";
import { LeaveApprove } from "@/components/home/leave-approve";
import { MeetList } from "@/components/home/meet-list";
import { Notes } from "@/components/home/notes";
import { ThemeButton, ThemeScope } from "@/components/home/prefs";
import "@/components/home/home.css";
import { requireUser } from "@/lib/auth/current-user";
import { can } from "@/lib/auth/permissions";
import { STATE_LABELS } from "@/lib/attendance/compute";
import { addDays, dateFromKey, formatDayKey, istDateKey, keyFromDbDate, weekday } from "@/lib/dates";
import { quoteFor } from "@/lib/home";
import { db } from "@/lib/db";
import { getToday, teamToday, type TeamMemberToday } from "@/services/attendance";
import { clientBoxes, myAttendanceMonth, upcomingMeets, type ClientBox } from "@/services/home";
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
  const myDips = dips.filter((b) => !b.action && (b.strategist?.id === user.id || b.manager?.id === user.id));
  const clientList = !owner && mine.length ? mine : can(user.role, "clients.viewAll") ? boxes : mine;
  const holiday = holidays[0];
  const first = user.name.split(" ")[0]!;

  return (
    <ThemeScope>
      {params.password === "changed" && <p className="hd-light rounded-2xl px-4 py-2 text-sm">Your password was changed.</p>}
      {params.denied === "1" && <p className="hd-light rounded-2xl px-4 py-2 text-sm text-danger">You do not have access to that page.</p>}
      <AttendanceRefresh />

      <section className="hd-hero">
        <div className="hd-orb" aria-hidden />
        <div className="hd-orb2" aria-hidden />
        <div className="hd-mut flex flex-wrap items-start justify-between gap-3 text-sm">
          <span>{formatDayKey(todayKey, { weekday: "long", day: "numeric", month: "long" })}</span>
          <span className="flex flex-col items-end gap-2">
            {today && (
              <span className="flex items-center gap-2">
                <span className="hd-dot" style={{ background: today.summary.state === "WORKING" ? "#3ddc84" : today.summary.state === "ON_BREAK" ? "#ffb020" : "#777" }} />
                {today.summary.state === "LOGGED_OUT" && !today.summary.firstLoginAt ? "Not logged in yet" : STATE_LABELS[today.summary.state]}
              </span>
            )}
            <ThemeButton />
          </span>
        </div>
        <div>
          <h1 className="text-4xl font-bold sm:text-5xl">Hey {first}, {greeting()}</h1>
          <p className="hd-quote mt-4 max-w-2xl border-l-[3px] border-brand pl-4 text-lg leading-normal sm:text-[23px]">{quoteFor(user.id, todayKey)}</p>
        </div>
        {today && <AttendanceControl key={today.asOf} initial={today} size="banner" />}
      </section>

      {!owner && myDips.length > 0 && (
        <section className="hd-tile !py-2">
          {myDips.map((b) => (
            <p key={b.id} className="flex items-center gap-3 py-2 text-sm">
              <span className="hd-dot bg-[#eb5634]" />
              {b.name} is taking a dip (-{drop(b)}%). It is time to take action.
            </p>
          ))}
        </section>
      )}

      <div className={`hd-widgets ${owner ? "hd-owner" : ""}`}>
        <ClockTile date={formatDayKey(todayKey)} />
        <section className="hd-tile hd-orange flex flex-col justify-between">
          <h2 className="text-[13px]">Next holiday</h2>
          {holiday ? (
            <div>
              <div className="text-3xl leading-tight font-semibold">{formatDayKey(holiday.key, { day: "numeric", month: "short" })}</div>
              <div className="text-[13px]">{holiday.name}</div>
            </div>
          ) : (
            <div className="text-[13px]">None added yet</div>
          )}
        </section>

        {today && (
          <>
            <Week monday={monday} days={week} todayKey={todayKey} todayMinutes={Math.floor(today.summary.workedSeconds / 60)} />
            <section className="hd-tile hd-two hd-tall flex flex-col gap-3">
              <h2 className="text-[13px] font-semibold">Today&apos;s timeline</h2>
              <Timeline summary={today.summary} />
              <Link href="/attendance" className="hd-mut mt-auto text-xs font-semibold underline">My attendance</Link>
            </section>
          </>
        )}

        {owner && (
          <>
            <TeamToday team={team} />
            <section className="hd-tile hd-two hd-tall flex flex-col gap-2.5">
              <h2 className="flex justify-between text-[13px] font-semibold">Needs your attention<span className="hd-mut font-normal">{dips.length + pending.length} open</span></h2>
              {!dips.length && !pending.length && <p className="hd-mut text-[13px]">Nothing right now.</p>}
              {dips.slice(0, 5).map((b) => (
                <div key={b.id} className="hd-row">
                  <span className="hd-dot bg-[#ff5a3c]" />
                  <span className="min-w-0 flex-1">
                    <b className="block font-semibold">{b.name} down {drop(b)}%</b>
                    <span className="hd-mut">{b.strategist ? `${b.strategist.name}: ${b.action ? b.action.label.toLowerCase() : "no action yet"}` : "No strategy person assigned"}</span>
                  </span>
                  {b.strategist && b.channelId && <AskButton clientId={b.id} name={b.strategist.name.split(" ")[0]!} />}
                </div>
              ))}
              {dips.length > 5 && <p className="hd-mut text-xs">{dips.length - 5} more in the client boxes below.</p>}
              {pending.map((r) => (
                <div key={r.id} className="hd-row">
                  <span className="hd-dot bg-[#ffb020]" />
                  <span className="min-w-0 flex-1">
                    <b className="block font-semibold">{r.user.name} asks for leave</b>
                    <span className="hd-mut">{formatDayKey(keyFromDbDate(r.fromDate))}{r.toDate > r.fromDate ? ` to ${formatDayKey(keyFromDbDate(r.toDate))}` : ""}, {r.type.toLowerCase().replaceAll("_", " ")} leave</span>
                  </span>
                  <LeaveApprove id={r.id} />
                </div>
              ))}
              <Link href="/attendance/leave" className="hd-mut mt-auto text-xs font-semibold underline">All leave requests</Link>
            </section>
          </>
        )}

        <section className="hd-tile hd-two hd-cl flex justify-between gap-3">
          <div className="flex flex-col justify-between gap-2">
            <h2 className="flex items-center gap-1.5 text-[13px]"><Briefcase className="h-4 w-4 text-brand" />{owner ? "All clients" : "My clients"}</h2>
            <div className="text-[34px] leading-none font-semibold">{clientList.length}</div>
            <Link href="/clients" className="hd-mut text-xs underline">Open clients</Link>
          </div>
          {!owner && clientList.length > 0 && (
            <ul className="hd-mut min-w-0 self-end text-right text-xs leading-relaxed">
              {clientList.slice(0, 5).map((b) => <li key={b.id} className="truncate">{b.name}</li>)}
              {clientList.length > 5 && <li>+{clientList.length - 5} more</li>}
            </ul>
          )}
        </section>

        {month && (
          <section className="hd-tile hd-two hd-att flex flex-col justify-between gap-2">
            <h2 className="flex items-center gap-1.5 text-[13px]"><CalendarCheck2 className="h-4 w-4 text-brand" />Attendance</h2>
            <div className="text-[34px] leading-none font-semibold">{month.percent}%</div>
            <p className="hd-mut text-xs">{month.present} of {month.working} working days<br />{month.leave} leave this month</p>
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
      <h2 className="flex justify-between text-[13px] font-semibold">This week<span>{Math.floor(total / 60)}h {total % 60}m</span></h2>
      <div className="flex flex-1 items-end gap-3" style={{ minHeight: 90 }}>
        {bars.map((b) => (
          <div key={b.key} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
            <div className={`w-3.5 rounded-full ${b.key === todayKey ? "bg-brand" : "bg-black"}`} style={{ height: `${Math.min(80, (b.minutes / 540) * 80)}px`, minHeight: 6 }} title={`${Math.floor(b.minutes / 60)}h ${b.minutes % 60}m`} />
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
    if (m.summary.state === "WORKING") return ["Logged in", "bg-[#def5e7] text-[#14733c]"];
    if (m.summary.state === "ON_BREAK") return ["On break", "bg-[#fdefc8] text-[#7a5200]"];
    if (m.summary.state === "LOGGED_OUT") return ["Logged out", "bg-[#ece7e3] text-[#3b3533]"];
    return [m.onLeave ? "On leave" : "Away", "bg-[#fde2dc] text-[#a52a14]"];
  };
  const working = team.filter((m) => m.summary.state === "WORKING" || m.summary.state === "ON_BREAK").length;
  return (
    <section className="hd-tile hd-light hd-two hd-team flex flex-col gap-2">
      <h2 className="flex justify-between text-[13px] font-semibold">Team today<span className="hd-mut font-normal">{working} working, {team.length - working} away</span></h2>
      <ul className="max-h-72 space-y-1 overflow-y-auto text-[13px]">
        {team.map((m) => {
          const [label, style] = status(m);
          return (
            <li key={m.userId} className="flex items-center justify-between gap-2">
              <Link href={`/people/${m.userId}`} className="truncate font-medium">{m.name}</Link>
              <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap ${style}`}>{label}</span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

// How far clicks fell, last 30 days against the 30 before.
function drop(box: ClientBox) {
  const clicks = box.gsc![0]!;
  return Math.round((1 - clicks.lastTotal / clicks.prevTotal) * 100);
}

function greeting() {
  const hour = Number(new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", hour12: false }).format(new Date()));
  if (hour < 12) return "good morning";
  if (hour < 17) return "good afternoon";
  return "good evening";
}
