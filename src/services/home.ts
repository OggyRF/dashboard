// Everything the home page reads and does beyond the other services: client
// numbers, the actions on a client box, meetings and the month's attendance.
import { z } from "zod";
import { writeAudit } from "@/lib/audit";
import { db } from "@/lib/db";
import { WEEKLY_OFF_DAYS, addDays, dateFromKey, formatDayKey, istDateKey, keyFromDbDate, monthKeys, weekday } from "@/lib/dates";
import { can } from "@/lib/auth/permissions";
import { forbidden, invalid, notFound } from "@/lib/errors";
import { attendancePercent, clientActions, pingTarget, trend } from "@/lib/home";
import { istShortDateTime } from "@/lib/ist-format";
import type { SessionUser } from "@/services/auth";
import { postMessage } from "@/services/chat";
import { logActivity, visibleClients } from "@/services/clients";
import { AI_FILTER, ORGANIC_FILTER, ga4Reports } from "@/services/ga4";
import { GoogleError } from "@/lib/google/api";
import { holidaySet } from "@/services/leave";
import { notify } from "@/services/notifications";

export type Metric = { label: string; prev: number[]; last: number[]; prevTotal: number; lastTotal: number; earlierTotal: number };
export type Ranges = { prev: string; last: string };
export type ClientBox = {
  id: string;
  name: string;
  channelId: string | null;
  strategist: { id: string; name: string } | null;
  manager: { id: string; name: string } | null;
  members: { id: string; name: string }[];
  ranges: Ranges | null;
  gsc: Metric[] | null;
  hasGa: boolean;
  dip: boolean;
  status: "Take action" | "Slightly down" | "Growing" | "No data yet";
  mine: boolean;
  // Latest "already in action" or "will take action" from the last 30 days.
  action: { label: string; note: string } | null;
};

const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
const metric = (label: string, days: number[]): Metric => {
  // days holds 90 values, oldest first: earlier 30, previous 30, last 30.
  const prev = days.slice(30, 60);
  const last = days.slice(60);
  return { label, prev, last, prevTotal: sum(prev), lastTotal: sum(last), earlierTotal: sum(days.slice(0, 30)) };
};
const shortDay = (key: string) => formatDayKey(key, { day: "numeric", month: "short" });
const span = (from: string, to: string) => `${shortDay(from)} – ${shortDay(to)}`;
const rangesEnding = (end: string): Ranges => ({ prev: span(addDays(end, -59), addDays(end, -30)), last: span(addDays(end, -29), end) });
const keysEnding = (end: string) => Array.from({ length: 90 }, (_, i) => addDays(end, i - 89));

const person = { select: { id: true, name: true } } as const;

async function boxClients(user: SessionUser, id?: string) {
  if (!can(user.role, "home.clientNumbers")) throw forbidden();
  return db.client.findMany({
    where: { AND: [visibleClients(user), { status: "ACTIVE" }, id ? { id } : {}] },
    orderBy: { name: "asc" },
    include: {
      strategicOwner: { select: { id: true, name: true, role: true } },
      executionOwner: person,
      channel: { select: { id: true } },
      dataSources: { select: { id: true, kind: true } },
      assignments: { where: { user: { status: "ACTIVE" } }, select: { user: { select: { id: true, name: true, role: true } } } },
    },
  });
}

async function toBoxes(user: SessionUser, clients: Awaited<ReturnType<typeof boxClients>>): Promise<ClientBox[]> {
  const sourceIds = clients.flatMap((c) => c.dataSources.filter((s) => s.kind === "GSC").map((s) => s.id));
  const latest = await db.gscDailyTotal.groupBy({ by: ["dataSourceId"], where: { dataSourceId: { in: sourceIds } }, _max: { date: true } });
  const ends = new Map(latest.map((l) => [l.dataSourceId, keyFromDbDate(l._max.date!)]));
  const oldest = [...ends.values()].sort()[0];
  const rows = oldest ? await db.gscDailyTotal.findMany({ where: { dataSourceId: { in: sourceIds }, date: { gte: dateFromKey(addDays(oldest, -89)) } } }) : [];
  const byDay = new Map(rows.map((r) => [`${r.dataSourceId}|${keyFromDbDate(r.date)}`, r]));
  const acted = await db.activityEvent.findMany({
    where: { clientId: { in: clients.map((c) => c.id) }, type: { in: ["action_started", "action_planned"] }, createdAt: { gte: new Date(Date.now() - 30 * 86_400_000) } },
    orderBy: { createdAt: "asc" },
    select: { clientId: true, type: true, summary: true },
  });
  const actions = new Map(acted.map((a) => [a.clientId, { label: a.type === "action_started" ? "Already in action" : "Will take action", note: a.summary }]));
  return clients.map((c) => {
    const gscId = c.dataSources.find((s) => s.kind === "GSC")?.id;
    const end = gscId ? ends.get(gscId) : undefined;
    let gsc: Metric[] | null = null;
    if (end) {
      const days = keysEnding(end).map((k) => byDay.get(`${gscId}|${k}`));
      gsc = [metric("Clicks", days.map((d) => d?.clicks ?? 0)), metric("Impressions", days.map((d) => d?.impressions ?? 0))];
    }
    const t = gsc ? trend(gsc[0]!.lastTotal, gsc[0]!.prevTotal) : null;
    const members = new Map(c.assignments.map((a) => [a.user.id, { id: a.user.id, name: a.user.name }]));
    // Only strategy people get asked about a client, never an owner listed as strategist.
    const strategist = [c.strategicOwner, ...c.assignments.map((a) => a.user)].find((p) => p?.role === "STRATEGY");
    return {
      id: c.id,
      name: c.name,
      channelId: c.channel?.id ?? null,
      strategist: strategist ? { id: strategist.id, name: strategist.name } : null,
      manager: c.executionOwner,
      members: [...members.values()].filter((m) => m.id !== user.id),
      ranges: end ? rangesEnding(end) : null,
      gsc,
      hasGa: c.dataSources.some((s) => s.kind === "GA4"),
      dip: t === "dip",
      status: t === "dip" ? "Take action" : t === "down" ? "Slightly down" : t === "up" ? "Growing" : "No data yet",
      mine: c.assignments.some((a) => a.user.id === user.id),
      action: actions.get(c.id) ?? null,
    };
  });
}

// Dipping clients come first.
export async function clientBoxes(user: SessionUser): Promise<ClientBox[]> {
  const boxes = await toBoxes(user, await boxClients(user));
  return boxes.sort((a, b) => Number(b.dip) - Number(a.dip) || Number(b.mine) - Number(a.mine) || a.name.localeCompare(b.name));
}

async function oneBox(user: SessionUser, clientId: string) {
  const [box] = await toBoxes(user, await boxClients(user, clientId));
  if (!box) throw notFound("Client");
  return box;
}

export type GaBox = { metrics: Metric[]; ranges: Ranges; dip: boolean } | { error: string };

const gaCache = new Map<string, { at: number; value: GaBox }>();

export async function clientGaBox(user: SessionUser, clientId: string, now = new Date()): Promise<GaBox> {
  await oneBox(user, clientId);
  const source = await db.clientDataSource.findUnique({ where: { clientId_kind: { clientId, kind: "GA4" } } });
  if (!source) return { error: "Google Analytics is not linked for this client." };
  const end = addDays(istDateKey(now), -1);
  const key = `${source.externalId}|${end}`;
  const hit = gaCache.get(key);
  if (hit && now.getTime() - hit.at < 30 * 60_000) return hit.value;
  const dateRanges = [{ startDate: addDays(end, -89), endDate: end }];
  const dimensions = [{ name: "date" }];
  try {
    const [reports] = await ga4Reports(source.externalId, [
      [
        { dateRanges, dimensions, metrics: [{ name: "activeUsers" }], limit: 100 },
        { dateRanges, dimensions, metrics: [{ name: "activeUsers" }, { name: "sessions" }], dimensionFilter: ORGANIC_FILTER, limit: 100 },
        { dateRanges, dimensions, metrics: [{ name: "sessions" }], dimensionFilter: AI_FILTER, limit: 100 },
      ],
    ]);
    const days = keysEnding(end).map((k) => k.replaceAll("-", ""));
    const column = (report: number, index: number) => {
      const found = new Map((reports[report]?.rows ?? []).map((r) => [r.dimensionValues?.[0]?.value, Number(r.metricValues?.[index]?.value ?? 0)]));
      return days.map((d) => found.get(d) ?? 0);
    };
    const metrics = [metric("Total users", column(0, 0)), metric("Organic users", column(1, 0)), metric("Organic sessions", column(1, 1)), metric("AI sessions", column(2, 0))];
    const value: GaBox = { metrics, ranges: rangesEnding(end), dip: trend(metrics[1]!.lastTotal, metrics[1]!.prevTotal) === "dip" };
    gaCache.set(key, { at: now.getTime(), value });
    if (gaCache.size > 500) gaCache.delete(gaCache.keys().next().value!);
    return value;
  } catch (e) {
    if (!(e instanceof GoogleError)) throw e;
    return { error: e.message };
  }
}

// The numbers as they stood, written into the chat message as plain text.
function card(face: "gsc" | "ga", metrics: Metric[], ranges: Ranges) {
  const n = (v: number) => v.toLocaleString("en-IN");
  return [
    face === "gsc" ? "Search Console" : "Google Analytics",
    `Previous 30 days: ${ranges.prev}`,
    `Last 30 days: ${ranges.last}`,
    ...metrics.map((m) => `${m.label}: ${n(m.prevTotal)} → ${n(m.lastTotal)}`),
  ].join("\n");
}

async function numbersFor(user: SessionUser, box: ClientBox, face: "gsc" | "ga") {
  if (face === "ga") {
    const ga = await clientGaBox(user, box.id);
    if ("error" in ga) throw invalid(ga.error);
    return { text: card("ga", ga.metrics, ga.ranges), dip: ga.dip || box.dip };
  }
  return { text: box.gsc && box.ranges ? card("gsc", box.gsc, box.ranges) : "No Search Console numbers yet.", dip: box.dip };
}

export const actionSchema = z.object({
  clientId: z.string().min(1),
  kind: z.enum(["already", "will", "meet", "ping", "ask"]),
  face: z.enum(["gsc", "ga"]).default("gsc"),
  note: z.string().trim().max(500).default(""),
  date: z.string().default(""),
  time: z.string().default(""),
  withId: z.string().default(""),
});

// An India date and time typed into the form.
function istInstant(date: string, time: string, now: Date) {
  const at = new Date(`${date}T${time}:00+05:30`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time) || Number.isNaN(at.getTime())) throw invalid("Pick a date and time.");
  if (at.getTime() < now.getTime()) throw invalid("Pick a time that is still to come.");
  return at;
}

type Meet = { id: string; step: "request" | "accept" | "retime" | "link"; from: string; to: string; at: string; url?: string };

const meetLink = (channelId: string, meet: Meet) => `/chat/${channelId}#meet=${Buffer.from(JSON.stringify(meet)).toString("base64url")}`;

// Posts in the client's chat group, then records who did it and tells people.
async function announce(user: SessionUser, box: ClientBox, message: string, entry: { type: string; summary: string; link?: string }, tell: { ids: string[]; title: string }, ip: string | null, now: Date) {
  const channelId = box.channelId;
  if (!channelId) throw invalid("This client has no chat group yet.");
  const posted = await postMessage(user, channelId, message.slice(0, 4000), null, now);
  await db.$transaction(async (tx) => {
    await logActivity(tx, box.id, user.id, entry.type, entry.summary, entry.link ?? `/chat/${channelId}`);
    await writeAudit(tx, { actorId: user.id, action: `home.${entry.type}`, entityType: "Client", entityId: box.id, after: { summary: entry.summary, messageId: posted.id }, ip });
    await notify(tx, tell.ids.filter((id) => id !== user.id), tell.title, `/chat/${channelId}`);
  });
}

export async function clientAction(user: SessionUser, input: unknown, ip: string | null, now = new Date()) {
  const data = actionSchema.parse(input);
  const box = await oneBox(user, data.clientId);
  const numbers = await numbersFor(user, box, data.face);
  const people = { strategistId: box.strategist?.id ?? null, managerId: box.manager?.id ?? null };
  if (!clientActions(user, people, numbers.dip).includes(data.kind)) throw forbidden();
  const withCard = (text: string) => `${text}\n\n${numbers.text}`;
  const say = (type: string, message: string, ids: string[], title: string, link?: string) => announce(user, box, withCard(message), { type, summary: message, link }, { ids, title }, ip, now);
  const strategistIds = people.strategistId ? [people.strategistId] : [];

  if (data.kind === "already") {
    if (data.note.length < 3) throw invalid("Write a short note on what is being done.");
    return say("action_started", `Already in action on ${box.name}: ${data.note}`, [], "");
  }
  if (data.kind === "will") {
    const when = istInstant(data.date, data.time, now);
    return say("action_planned", `Will take action on ${box.name} by ${istShortDateTime(when)}.${data.note ? ` ${data.note}` : ""}`, [], "");
  }
  if (data.kind === "ask") {
    const target = box.strategist;
    if (!target) return say("asked", "Hey team, what is the update on this?", [], "");
    return say("asked", `Hey ${target.name}, what is the update on this?`, strategistIds, `${user.name} asked you for an update on ${box.name}`);
  }
  if (data.kind === "ping") {
    const id = pingTarget(user.role, people)!;
    const target = [box.strategist, box.manager].find((p) => p?.id === id)!;
    return say("pinged", `${user.name} pinged ${target.name} about ${box.name}.${data.note ? ` ${data.note}` : ""}`, [id], `${user.name} pinged you about ${box.name}`);
  }
  // meet
  const other = box.members.find((m) => m.id === data.withId);
  if (!other) throw invalid("Choose who to meet.");
  const at = istInstant(data.date, data.time, now);
  const meet: Meet = { id: `${now.getTime().toString(36)}${user.id.slice(-4)}`, step: "request", from: user.id, to: other.id, at: at.toISOString() };
  return say("meet", `${user.name} asked ${other.name} to meet about ${box.name} on ${istShortDateTime(at)}.`, [other.id], `${user.name} asked you to meet about ${box.name}, ${istShortDateTime(at)}`, meetLink(box.channelId ?? "", meet));
}

export type MeetView = { id: string; clientId: string; clientName: string; fromId: string; fromName: string; toId: string; toName: string; at: string; accepted: boolean; url: string | null };

// Meetings that are still ahead (or started in the last hour) and involve this
// person. Owners see all of them.
export async function upcomingMeets(user: SessionUser, now = new Date()): Promise<MeetView[]> {
  const events = await db.activityEvent.findMany({
    where: { type: "meet", client: { AND: [visibleClients(user), { status: "ACTIVE" }] }, createdAt: { gte: new Date(now.getTime() - 45 * 86_400_000) } },
    orderBy: { createdAt: "asc" },
    include: { client: { select: { id: true, name: true } } },
  });
  const meets = new Map<string, Meet & { clientId: string; clientName: string; accepted: boolean }>();
  for (const e of events) {
    const raw = e.link?.split("#meet=")[1];
    if (!raw) continue;
    const step = JSON.parse(Buffer.from(raw, "base64url").toString()) as Meet;
    const old = meets.get(step.id);
    meets.set(step.id, { ...old, ...step, clientId: e.client.id, clientName: e.client.name, accepted: step.step === "accept" || step.step === "link" || (step.step !== "retime" && !!old?.accepted) });
  }
  const live = [...meets.values()].filter((m) => Date.parse(m.at) > now.getTime() - 3_600_000 && (can(user.role, "attendance.viewAll") || m.from === user.id || m.to === user.id));
  const names = new Map((await db.user.findMany({ where: { id: { in: live.flatMap((m) => [m.from, m.to]) } }, select: { id: true, name: true } })).map((u) => [u.id, u.name]));
  return live
    .sort((a, b) => a.at.localeCompare(b.at))
    .map((m) => ({ id: m.id, clientId: m.clientId, clientName: m.clientName, fromId: m.from, fromName: names.get(m.from) ?? "", toId: m.to, toName: names.get(m.to) ?? "", at: m.at, accepted: m.accepted, url: m.url ?? null }));
}

export const meetSchema = z.object({ meetId: z.string(), step: z.enum(["accept", "retime", "link"]), date: z.string().default(""), time: z.string().default(""), url: z.string().trim().max(500).default("") });

export async function answerMeet(user: SessionUser, input: unknown, ip: string | null, now = new Date()) {
  const data = meetSchema.parse(input);
  const meet = (await upcomingMeets(user, now)).find((m) => m.id === data.meetId);
  if (!meet || (meet.fromId !== user.id && meet.toId !== user.id)) throw notFound("Meeting");
  const box = await oneBox(user, meet.clientId);
  const otherId = meet.fromId === user.id ? meet.toId : meet.fromId;
  const otherName = meet.fromId === user.id ? meet.toName : meet.fromName;
  const base: Meet = { id: meet.id, step: data.step, from: meet.fromId, to: meet.toId, at: meet.at, ...(meet.url ? { url: meet.url } : {}) };
  const send = (message: string, title: string, next: Meet) => announce(user, box, message, { type: "meet", summary: message, link: meetLink(box.channelId ?? "", next) }, { ids: [otherId], title }, ip, now);
  const when = istShortDateTime(new Date(meet.at));

  if (data.step === "link") {
    if (!meet.accepted) throw invalid("The meeting has not been accepted yet.");
    if (!/^https:\/\/\S+$/.test(data.url)) throw invalid("Paste the full meet link, starting with https://");
    return send(`Meet link for ${box.name}, ${when}: ${data.url}`, `${user.name} sent you the meet link for ${box.name}`, { ...base, url: data.url });
  }
  if (meet.toId !== user.id) throw invalid(`Waiting for ${otherName} to answer.`);
  if (data.step === "accept") return send(`${user.name} accepted the meeting about ${box.name} on ${when}.`, `${user.name} accepted your meeting about ${box.name}`, base);
  const at = istInstant(data.date, data.time, now);
  // A new time goes back to the other person to accept.
  return send(`${user.name} suggested a new time for ${box.name}: ${istShortDateTime(at)}.`, `${user.name} suggested a new time to you for ${box.name}`, { ...base, from: user.id, to: otherId, at: at.toISOString() });
}

export type MonthAttendance = { present: number; working: number; leave: number; percent: number };

export async function myAttendanceMonth(user: SessionUser, now = new Date()): Promise<MonthAttendance> {
  const today = istDateKey(now);
  const month = today.slice(0, 7);
  const keys = monthKeys(month).filter((k) => k <= today);
  const [holidays, days, leaves] = await Promise.all([
    holidaySet(keys[0]!, today),
    db.attendanceDay.findMany({ where: { userId: user.id, date: { gte: dateFromKey(keys[0]!), lte: dateFromKey(today) }, events: { some: {} } }, select: { date: true } }),
    db.leaveRequest.findMany({ where: { userId: user.id, status: "APPROVED", toDate: { gte: dateFromKey(keys[0]!) }, fromDate: { lte: dateFromKey(today) } } }),
  ]);
  const came = new Set(days.map((d) => keyFromDbDate(d.date)));
  // Today only counts once the person has logged in, so the morning is not an absence.
  const working = keys.filter((k) => !WEEKLY_OFF_DAYS.includes(weekday(k)) && !holidays.has(k) && (k !== today || came.has(k)));
  const present = working.filter((k) => came.has(k)).length;
  const leave = working.filter((k) => leaves.some((l) => keyFromDbDate(l.fromDate) <= k && k <= keyFromDbDate(l.toDate))).length;
  return { present, working: working.length, leave, percent: attendancePercent(present, working.length) };
}
