import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import { can } from "@/lib/auth/permissions";
import { addDays, dateFromKey, formatMonth, istDateKey, isValidKey, isValidMonth, shiftMonth } from "@/lib/dates";
import { conflict, forbidden, invalid, notFound } from "@/lib/errors";
import { analyticsSuggestions, defaultDue, defaultMonth, sectionsFor, servicesOf, searchSuggestions, shortDay, SERVICES, type SearchRow, type Service, type Suggestion, type Visits } from "@/lib/poa";
import type { SessionUser } from "@/services/auth";
import { accessTo, logActivity, requireClient } from "@/services/clients";
import { AI_FILTER, ga4Reports, ORGANIC_FILTER } from "@/services/ga4";
import { activeOwnerIds, notify } from "@/services/notifications";

type Tx = Prisma.TransactionClient;
const KEEP_DELETED_DAYS = 7;
const AUTO_ACCEPT_DAYS = 3;

const editor = (u: SessionUser) => can(u.role, "poa.edit");
const link = (clientId: string, month: string) => `/poa?client=${clientId}&month=${month}`;
const longDay = (d: string) => `${shortDay(d)} ${d.slice(0, 4)}`;

async function names(): Promise<Map<string, { name: string; role: SessionUser["role"] }>> {
  const users = await db.user.findMany({ select: { id: true, name: true, role: true } });
  return new Map(users.map((u) => [u.id, u]));
}

// Old deleted tasks go for good, and date requests nobody answered in three days are accepted.
export async function poaHousekeeping(now = new Date()) {
  await db.poaTask.deleteMany({ where: { deletedAt: { lt: new Date(now.getTime() - KEEP_DELETED_DAYS * 86_400_000) } } });
  const stale = await db.poaPlan.findMany({ where: { requestDate: { not: null }, requestAt: { lte: new Date(now.getTime() - AUTO_ACCEPT_DAYS * 86_400_000) } }, include: { client: { select: { name: true } } } });
  for (const plan of stale) {
    await db.$transaction(async (tx) => {
      const done = await tx.poaPlan.updateMany({ where: { id: plan.id, requestDate: plan.requestDate }, data: { dueDate: plan.requestDate, requestDate: null, requestTo: null, requestById: null, requestAt: null, dateNote: "Accepted automatically after 3 days." } });
      if (!done.count) return;
      const asked = plan.requestTo === "BOTH" ? await activeOwnerIds(tx) : [plan.requestTo!];
      await notify(tx, [plan.requestById!, ...asked], `No answer in 3 days, so the new POA date for ${plan.client.name} is accepted: ${shortDay(plan.requestDate!)}.`, link(plan.clientId, plan.month));
      await writeAudit(tx, { actorId: null, action: "poa.date.auto_accept", entityType: "poa_plan", entityId: plan.id, after: { dueDate: plan.requestDate } });
    });
  }
}

// Work left unfinished in an earlier month moves into this month's plan.
async function carryOver(clientId: string, current: string) {
  const open = await db.poaTask.findMany({ where: { deletedAt: null, status: { in: ["NEW", "ACCEPTED"] }, plan: { clientId, month: { lt: current } } }, include: { plan: true } });
  if (!open.length) return;
  await db.$transaction(async (tx) => {
    const plan = await ensurePlan(tx, clientId, current);
    for (const t of open) {
      const moved = await tx.poaTask.updateMany({ where: { id: t.id, status: t.status }, data: { status: "MOVED", movedTo: current, requestDate: null, reply: null } });
      if (!moved.count) continue;
      await tx.poaTask.create({
        data: { planId: plan.id, section: t.section, service: t.service, name: t.name, assigneeId: t.assigneeId, fromId: t.fromId, createdById: t.createdById, dueDate: t.dueDate, status: t.status, carriedFrom: t.plan.month, suggestionKey: t.suggestionKey, addedOn: t.addedOn },
      });
    }
  });
}

function ensurePlan(tx: Tx, clientId: string, month: string) {
  return tx.poaPlan.upsert({ where: { clientId_month: { clientId, month } }, create: { clientId, month }, update: {} });
}

// Drafts stay with the strategist; carried-over work stays visible to whoever has it.
function visibleTo(user: SessionUser, t: { assigneeId: string; fromId: string | null; carriedFrom: string | null; createdById: string }, ready: boolean) {
  return editor(user) || ((t.assigneeId === user.id || t.fromId === user.id) && (ready || !!t.carriedFrom));
}

export type PoaTaskView = {
  id: string; section: string; service: string; name: string; assigneeId: string; assignee: string; from: string | null; fromMe: boolean; mine: boolean;
  dueDate: string | null; status: string; doneOn: string | null; requestDate: string | null; reply: string | null; carriedFrom: string | null; movedTo: string | null; addedOn: string;
  clientId: string; clientName: string;
};

function taskView(user: SessionUser, t: Prisma.PoaTaskGetPayload<object>, who: Map<string, { name: string }>, client: { id: string; name: string }): PoaTaskView {
  return {
    id: t.id, section: t.section, service: t.service, name: t.name, assigneeId: t.assigneeId, assignee: who.get(t.assigneeId)?.name ?? "Removed member",
    from: t.fromId ? (who.get(t.fromId)?.name ?? null) : null, fromMe: t.fromId === user.id, mine: t.assigneeId === user.id,
    dueDate: t.dueDate, status: t.status, doneOn: t.doneOn, requestDate: t.requestDate, reply: t.assigneeId === user.id ? t.reply : null,
    carriedFrom: t.carriedFrom, movedTo: t.movedTo, addedOn: t.addedOn, clientId: client.id, clientName: client.name,
  };
}

export async function poaView(user: SessionUser, input: { client?: string; month?: string } = {}, now = new Date()) {
  if (!can(user.role, "poa.view")) throw forbidden();
  await poaHousekeeping(now);
  const today = istDateKey(now);
  const current = today.slice(0, 7);
  const months = [current, shiftMonth(current, 1)];
  const month = months.includes(input.month ?? "") ? input.month! : defaultMonth(today);
  const edit = editor(user);

  const clients = await db.client.findMany({
    where: edit ? { status: { in: ["ACTIVE", "ONBOARDING"] } } : { status: { in: ["ACTIVE", "ONBOARDING"] }, assignments: { some: { userId: user.id } } },
    orderBy: { name: "asc" },
    select: { id: true, name: true, type: true, aeoGeo: true },
  });
  for (const c of await db.client.findMany({ where: { id: { in: clients.map((c) => c.id) }, poaPlans: { some: { month: { lt: current }, tasks: { some: { deletedAt: null, status: { in: ["NEW", "ACCEPTED"] } } } } } }, select: { id: true } })) {
    await carryOver(c.id, current);
  }

  const who = await names();
  const plans = await db.poaPlan.findMany({ where: { month, clientId: { in: clients.map((c) => c.id) } }, include: { tasks: { where: { deletedAt: null }, orderBy: { createdAt: "asc" } } } });
  const planOf = new Map(plans.map((p) => [p.clientId, p]));

  // Someone with only earlier work can still open the client's past months.
  const earlier = new Set(edit ? [] : (await db.poaPlan.findMany({ where: { month: { lt: current }, tasks: { some: { deletedAt: null, OR: [{ assigneeId: user.id }, { fromId: user.id }] } } }, select: { clientId: true } })).map((p) => p.clientId));
  const list = clients.flatMap((c) => {
    const plan = planOf.get(c.id);
    const tasks = (plan?.tasks ?? []).filter((t) => visibleTo(user, t, !!plan?.readyAt));
    if (!edit && !tasks.length && !earlier.has(c.id)) return [];
    return [{
      id: c.id, name: c.name, services: servicesOf(c.type, c.aeoGeo),
      status: plan?.readyAt ? ("Ready" as const) : plan?.tasks.length ? ("Draft" as const) : ("Not started" as const),
      total: tasks.length, done: tasks.filter((t) => t.status === "DONE").length,
      taskDateRequest: edit && tasks.some((t) => t.requestDate), planDateRequest: edit && !!plan?.requestDate,
    }];
  });

  const myTasks = edit ? [] : list.flatMap((c) => (planOf.get(c.id)?.tasks ?? [])
    .filter((t) => visibleTo(user, t, !!planOf.get(c.id)?.readyAt) && (t.status !== "NEW" || t.fromId === user.id))
    .map((t) => taskView(user, t, who, c)));

  const chosen = list.find((c) => c.id === input.client);
  const base = { month, months, today, me: user.id, edit, owner: can(user.role, "poa.approveDate"), clients: list, myTasks };
  if (!chosen) return { ...base, client: null };

  const plan = planOf.get(chosen.id) ?? null;
  const ready = !!plan?.readyAt;
  const tasks = (plan?.tasks ?? []).filter((t) => visibleTo(user, t, ready)).map((t) => taskView(user, t, who, chosen));
  const team = await db.clientAssignment.findMany({ where: { clientId: chosen.id, user: { status: "ACTIVE", role: { in: ["EXECUTION", "OFFPAGE"] } } }, select: { user: { select: { id: true, name: true, role: true } } } });
  const people = [...new Map(team.map((a) => [a.user.id, a.user])).values()].sort((a, b) => a.role.localeCompare(b.role) || a.name.localeCompare(b.name));
  const past = await db.poaPlan.findMany({ where: { clientId: chosen.id, month: { lt: current } }, orderBy: { month: "desc" }, include: { tasks: { where: { deletedAt: null }, orderBy: { createdAt: "asc" } } } });
  const trash = edit && plan ? await db.poaTask.findMany({ where: { planId: plan.id, deletedAt: { not: null } }, orderBy: { deletedAt: "desc" } }) : [];
  const owners = await db.user.findMany({ where: { role: "OWNER", status: "ACTIVE" }, select: { id: true, name: true }, orderBy: { name: "asc" } });
  const suggestions = edit ? await suggestionsFor(chosen.id, month, chosen.services, plan?.tasks ?? [], now) : null;

  return {
    ...base,
    client: {
      ...chosen,
      ready,
      dueDate: plan?.dueDate ?? defaultDue(month),
      dateNote: plan?.dateNote ?? null,
      request: plan?.requestDate && (edit || base.owner)
        ? { date: plan.requestDate, by: who.get(plan.requestById!)?.name ?? "A strategist", to: plan.requestTo === "BOTH" ? owners.map((o) => o.name).join(" or ") : (who.get(plan.requestTo!)?.name ?? "an owner"), mine: base.owner && (plan.requestTo === "BOTH" || plan.requestTo === user.id), autoOn: addDays(istDateKey(plan.requestAt!), AUTO_ACCEPT_DAYS) }
        : null,
      sections: sectionsFor(chosen.services),
      tasks,
      people: people.map((p) => ({ id: p.id, name: p.name, role: p.role })),
      owners,
      trash: trash.map((t) => ({ ...taskView(user, t, who, chosen), daysLeft: Math.max(1, Math.ceil((t.deletedAt!.getTime() + KEEP_DELETED_DAYS * 86_400_000 - now.getTime()) / 86_400_000)) })),
      past: past.map((p) => ({ month: p.month, tasks: p.tasks.filter((t) => editor(user) || t.assigneeId === user.id || t.fromId === user.id).map((t) => taskView(user, t, who, chosen)) })).filter((p) => p.tasks.length),
      suggestions,
    },
  };
}

export type PoaView = Awaited<ReturnType<typeof poaView>>;

// --- suggestions -----------------------------------------------------------

const cache = new Map<string, { at: number; list: Suggestion[] }>();

async function fromSearch(clientId: string, months: [string, string, string]) {
  const source = await db.clientDataSource.findUnique({ where: { clientId_kind: { clientId, kind: "GSC" } } });
  if (!source) return [];
  const rows = await db.gscRow.findMany({ where: { dataSourceId: source.id, month: { in: months }, dimension: { in: ["QUERY", "PAGE", "QUERY_PAGE"] } } });
  const total = async (m: string) => (await db.gscDailyTotal.aggregate({ where: { dataSourceId: source.id, date: { gte: dateFromKey(`${m}-01`), lt: dateFromKey(`${shiftMonth(m, 1)}-01`) } }, _sum: { impressions: true } }))._sum.impressions ?? 0;
  return searchSuggestions(rows as SearchRow[], months, { impressions: await total(months[0]), before: await total(months[1]) });
}

async function fromAnalytics(clientId: string, months: [string, string, string]) {
  const source = await db.clientDataSource.findUnique({ where: { clientId_kind: { clientId, kind: "GA4" } } });
  if (!source) return [];
  const range = (m: string, name: string) => ({ startDate: `${m}-01`, endDate: addDays(`${shiftMonth(m, 1)}-01`, -1), name });
  const landing = { dimensions: [{ name: "landingPage" }], metrics: [{ name: "sessions" }], orderBys: [{ metric: { metricName: "sessions" }, desc: true }], limit: 100 };
  const [[organic, ai]] = await ga4Reports(source.externalId, [[
    { dateRanges: [range(months[0], "now"), range(months[1], "before")], dimensionFilter: ORGANIC_FILTER, ...landing },
    { dateRanges: [range(months[0], "now")], dimensionFilter: AI_FILTER, ...landing },
  ]]);
  const visits: { now: Visits; before: Visits } = { now: new Map(), before: new Map() };
  for (const r of organic?.rows ?? []) {
    const dims = (r.dimensionValues ?? []).map((d) => d.value ?? "");
    const which = dims.includes("before") ? visits.before : visits.now;
    which.set(dims.find((d) => d !== "now" && d !== "before") ?? "", Number(r.metricValues?.[0]?.value ?? 0));
  }
  const fromAi: Visits = new Map((ai?.rows ?? []).map((r) => [(r.dimensionValues ?? []).map((d) => d.value ?? "").find((d) => d !== "now") ?? "", Number(r.metricValues?.[0]?.value ?? 0)]));
  return analyticsSuggestions(visits, fromAi, months[0]);
}

async function suggestionsFor(clientId: string, month: string, services: Service[], tasks: { suggestionKey: string | null }[], now: Date) {
  const last = shiftMonth(istDateKey(now).slice(0, 7), -1);
  const months: [string, string, string] = [last, shiftMonth(last, -1), shiftMonth(last, -2)];
  let note: string | null = null;
  const key = `${clientId}|${last}`;
  let found = cache.get(key);
  if (!found || now.getTime() - found.at > 30 * 60_000) {
    const search = await fromSearch(clientId, months);
    let visits: Suggestion[] = [];
    try {
      visits = await fromAnalytics(clientId, months);
    } catch (e) {
      console.error("POA analytics suggestions failed", e);
      note = "Analytics suggestions could not be loaded just now.";
    }
    found = { at: now.getTime(), list: [...search, ...visits] };
    if (!note) cache.set(key, found);
  }
  const fromRankings = await rankingMarks(clientId, now);
  const states = await db.poaSuggestion.findMany({ where: { clientId } });
  const state = new Map(states.map((s) => [s.key, s]));
  const used = new Set(tasks.map((t) => t.suggestionKey));
  const open = [...fromRankings, ...found.list].filter((s) => {
    const mark = state.get(s.key);
    if (!services.includes(s.service) || used.has(s.key)) return false;
    // Ignored and added ones come back next month if the data still shows them.
    return !mark || (mark.state !== "LATER" && mark.month !== month);
  });
  const later = states.filter((s) => s.state === "LATER" && !used.has(s.key)).map((s) => s.item as unknown as Suggestion).filter((s) => services.includes(s.service));
  return { open, later, note, compared: `${formatMonth(months[0])} with ${formatMonth(months[1])}` };
}

// Keywords the strategist marked "Add to POA" on the Rankings page.
async function rankingMarks(clientId: string, now: Date): Promise<Suggestion[]> {
  const events = await db.activityEvent.findMany({ where: { clientId, type: "serp.poa", createdAt: { gte: new Date(now.getTime() - 60 * 86_400_000) } }, orderBy: { createdAt: "desc" }, select: { link: true } });
  const found = new Map<string, Suggestion>();
  for (const e of events) {
    const raw = e.link?.split("#serp=")[1];
    if (!raw) continue;
    const [day, location, keyword] = JSON.parse(Buffer.from(raw, "base64url").toString()) as [string, string, string];
    const name = location ? `${keyword} (${location})` : keyword;
    const key = `rankings:${name}`;
    if (!found.has(key)) found.set(key, { key, tag: "Keywords", title: `Added from Rankings: ${name}`, figures: isValidKey(day) ? `Marked on the ${shortDay(day)} SERP` : "Marked on the latest SERP", section: "On-page", service: "SEO", task: `Recover '${name}'`, source: "Rankings" });
  }
  return [...found.values()];
}

export function clearPoaCache() {
  cache.clear();
}

// --- changes ---------------------------------------------------------------

const day = z.string().refine(isValidKey, "Pick a date.");
const id = z.string().min(1).max(64);
const text = z.string().trim().min(1, "Write the task first.").max(300);
const item = z.object({ key: z.string().max(600), tag: z.enum(["Traffic", "Keywords", "Opportunity", "AEO / GEO"]), title: z.string().max(400), figures: z.string().max(400), section: z.string().max(40), service: z.enum(SERVICES), task: z.string().max(400), source: z.enum(["Search Console", "Analytics", "Rankings"]) });
const month = z.string().refine(isValidMonth);

export const poaActionSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("add"), clientId: id, month, section: z.string().max(40), service: z.enum(SERVICES), name: text, assigneeId: z.string().min(1, "Choose who will do it.").max(64), dueDate: day.or(z.literal("")), suggestionKey: z.string().max(600).optional() }),
  z.object({ kind: z.literal("edit"), taskId: id, name: text, dueDate: day.or(z.literal("")) }),
  z.object({ kind: z.enum(["delete", "recover", "purge", "accept", "done", "reopen"]), taskId: id }),
  z.object({ kind: z.literal("assign"), taskId: id, assigneeId: id }),
  z.object({ kind: z.literal("setDate"), taskId: id, dueDate: day }),
  z.object({ kind: z.literal("requestDate"), taskId: id, dueDate: day }),
  z.object({ kind: z.literal("answerDate"), taskId: id, accept: z.boolean() }),
  z.object({ kind: z.literal("ready"), clientId: id, month }),
  z.object({ kind: z.literal("changeDue"), clientId: id, month, date: day, to: z.string().max(64).default("BOTH") }),
  z.object({ kind: z.literal("answerDue"), clientId: id, month, accept: z.boolean() }),
  z.object({ kind: z.enum(["later", "ignore", "restore"]), clientId: id, month, item }),
  z.object({ kind: z.literal("aeoGeo"), clientId: id, on: z.boolean() }),
]);
export type PoaAction = z.input<typeof poaActionSchema>;

export async function actOnPoa(user: SessionUser, input: unknown, ip: string | null, now = new Date()): Promise<string> {
  if (!can(user.role, "poa.view")) throw forbidden();
  const a = poaActionSchema.parse(input);
  const today = istDateKey(now);
  const current = today.slice(0, 7);
  const audit = (tx: Tx, entityType: string, entityId: string, after?: Prisma.InputJsonValue) => writeAudit(tx, { actorId: user.id, action: `poa.${a.kind}`, entityType, entityId, after, ip });
  const openMonth = (m: string) => {
    if (m !== current && m !== shiftMonth(current, 1)) throw invalid("Past months are view only.");
  };
  const mustEdit = () => {
    if (!editor(user)) throw forbidden();
  };
  // Only people assigned to the client (or the strategist) can be given work.
  const checkPerson = async (tx: Tx, clientId: string, assigneeId: string, roles: ("EXECUTION" | "OFFPAGE")[] = ["EXECUTION", "OFFPAGE"]) => {
    if (assigneeId === user.id && editor(user)) return;
    const found = await tx.clientAssignment.findFirst({ where: { clientId, userId: assigneeId, user: { status: "ACTIVE", role: { in: roles } } } });
    if (!found) throw invalid("Choose someone assigned to this client.");
  };

  if ("taskId" in a) {
    return db.$transaction(async (tx) => {
      const t = await tx.poaTask.findUnique({ where: { id: a.taskId }, include: { plan: { include: { client: { select: { name: true } } } } } });
      if (!t) throw notFound("Task");
      const { plan } = t;
      // Same rule as the page: hidden tasks look missing.
      if (!editor(user) && (!visibleTo(user, t, !!plan.readyAt) || !(await accessTo(user, plan.clientId, tx)))) throw notFound("Task");
      openMonth(plan.month);
      if (t.status === "MOVED") throw conflict("This task has moved to a later month.");
      if (t.deletedAt && a.kind !== "recover" && a.kind !== "purge") throw conflict("This task was deleted.");
      const mine = t.assigneeId === user.id;
      const href = link(plan.clientId, plan.month);
      const save = async (data: Prisma.PoaTaskUncheckedUpdateInput) => {
        await tx.poaTask.update({ where: { id: t.id }, data });
        await audit(tx, "poa_task", t.id, JSON.parse(JSON.stringify(data)));
      };
      const tell = (to: string, message: string) => (to === user.id ? undefined : notify(tx, [to], message, href));
      const of = `"${t.name}" (${plan.client.name})`;

      switch (a.kind) {
        case "edit":
          mustEdit();
          await save({ name: a.name, dueDate: a.dueDate || null, requestDate: null, reply: null });
          if (plan.readyAt) await tell(t.assigneeId, `${user.name} changed the POA task ${of}`);
          return "Changes saved.";
        case "delete":
          mustEdit();
          await save({ deletedAt: now, requestDate: null });
          return "Moved to Deleted tasks. You can recover it for 7 days.";
        case "recover":
          mustEdit();
          await save({ deletedAt: null });
          return "Task recovered.";
        case "purge":
          mustEdit();
          if (!t.deletedAt) throw conflict("Delete the task first.");
          await audit(tx, "poa_task", t.id, { name: t.name });
          await tx.poaTask.delete({ where: { id: t.id } });
          return "Deleted for good.";
        case "accept":
          if (!mine) throw forbidden();
          if (t.status !== "NEW") return "Already accepted.";
          if (t.requestDate) throw conflict("Wait for the answer to your date request first.");
          await save({ status: "ACCEPTED", reply: null });
          return "Added to your tasks.";
        case "done":
          if (!mine) throw forbidden();
          if (t.status !== "ACCEPTED") throw conflict("Accept the task first.");
          await save({ status: "DONE", doneOn: today, reply: null, requestDate: null });
          await tell(t.createdById, `${user.name} finished ${of}`);
          return "Done. The strategist is notified.";
        case "reopen":
          if (!mine && !editor(user)) throw forbidden();
          if (t.status !== "DONE") return "Already open.";
          await save({ status: "ACCEPTED", doneOn: null });
          return "Task reopened.";
        case "assign": {
          // A project manager may pass their own task to the client's off-page person.
          const passing = !editor(user) && mine && user.role === "EXECUTION";
          if (!editor(user) && !passing) throw forbidden();
          if (t.status === "DONE") throw conflict("Reopen the task first.");
          await checkPerson(tx, plan.clientId, a.assigneeId, passing ? ["OFFPAGE"] : undefined);
          const self = a.assigneeId === user.id;
          await save({ assigneeId: a.assigneeId, fromId: passing ? user.id : null, status: self ? "ACCEPTED" : "NEW", requestDate: null, reply: null });
          if (self) return "Assigned to you.";
          const to = await tx.user.findUniqueOrThrow({ where: { id: a.assigneeId }, select: { name: true } });
          if (!plan.readyAt) return `${to.name} will see it once you mark the POA ready.`;
          await tell(a.assigneeId, `New POA task for you: ${of}`);
          return `${to.name} is notified about this task.`;
        }
        case "setDate":
          if (!mine) throw forbidden();
          if (t.dueDate) throw conflict("A date is already set. Ask for a new one instead.");
          await save({ dueDate: a.dueDate });
          await tell(t.createdById, `${user.name} set ${shortDay(a.dueDate)} for ${of}`);
          return "Date saved. The strategist can see it.";
        case "requestDate":
          if (!mine || editor(user)) throw forbidden();
          if (!t.dueDate || t.status === "DONE") throw conflict("There is no date to change.");
          if (a.dueDate === t.dueDate) throw invalid("That is already the due date.");
          await save({ requestDate: a.dueDate, reply: null });
          await tell(t.createdById, `${user.name} asks to move the date of ${of} to ${longDay(a.dueDate)}`);
          return "Request sent to the strategist.";
        case "answerDate": {
          mustEdit();
          if (!t.requestDate) return "Already answered.";
          const due = a.accept ? t.requestDate : t.dueDate!;
          const reply = a.accept ? `${user.name} accepted your new date: ${longDay(due)}.` : `${user.name} kept the date: ${longDay(due)}.`;
          await save({ dueDate: due, requestDate: null, reply: t.status === "NEW" ? `${reply} Accept the task to start.` : reply });
          await tell(t.assigneeId, `${reply} Task: ${of}`);
          return "They are notified.";
        }
      }
    });
  }

  if (a.kind === "aeoGeo") {
    mustEdit();
    await requireClient(user, a.clientId);
    await db.$transaction(async (tx) => {
      await tx.client.update({ where: { id: a.clientId }, data: { aeoGeo: a.on } });
      await audit(tx, "client", a.clientId, { aeoGeo: a.on });
    });
    return a.on ? "AEO GEO added for this client." : "AEO GEO removed for this client.";
  }

  openMonth(a.month);
  const client = await db.client.findUnique({ where: { id: a.clientId } });
  if (!client) throw notFound("Client");
  const href = link(client.id, a.month);

  return db.$transaction(async (tx) => {
    const plan = await ensurePlan(tx, client.id, a.month);
    const due = plan.dueDate ?? defaultDue(a.month);
    switch (a.kind) {
      case "add": {
        mustEdit();
        const services = servicesOf(client.type, client.aeoGeo);
        if (!services.includes(a.service)) throw invalid("This client does not have that service.");
        await checkPerson(tx, client.id, a.assigneeId);
        const self = a.assigneeId === user.id;
        const task = await tx.poaTask.create({ data: { planId: plan.id, section: a.section, service: a.service, name: a.name, assigneeId: a.assigneeId, createdById: user.id, dueDate: a.dueDate || null, status: self ? "ACCEPTED" : "NEW", suggestionKey: a.suggestionKey ?? null, addedOn: today } });
        if (a.suggestionKey) await tx.poaSuggestion.updateMany({ where: { clientId: client.id, key: a.suggestionKey }, data: { state: "ADDED", month: a.month } });
        await audit(tx, "poa_task", task.id, { name: a.name, assigneeId: a.assigneeId });
        if (!self && plan.readyAt) await notify(tx, [a.assigneeId], `New POA task for you: "${a.name}" (${client.name})`, href);
        return self ? "Added and assigned to you." : plan.readyAt ? "Added. They are notified." : "Added. They will see it once you mark the POA ready.";
      }
      case "ready": {
        mustEdit();
        const tasks = await tx.poaTask.findMany({ where: { planId: plan.id, deletedAt: null }, select: { assigneeId: true } });
        if (!tasks.length) throw invalid("Add at least one task first.");
        if (plan.readyAt) return "Already marked ready.";
        await tx.poaPlan.update({ where: { id: plan.id }, data: { readyAt: now, requestDate: null, requestTo: null, requestById: null, requestAt: null } });
        await audit(tx, "poa_plan", plan.id);
        await logActivity(tx, client.id, user.id, "poa.ready", `POA for ${formatMonth(a.month)} is ready`, href);
        await notify(tx, [...(await activeOwnerIds(tx)), ...tasks.map((t) => t.assigneeId)].filter((u) => u !== user.id), `POA for ${client.name} is ready, check it out.`, href);
        return "Owners and everyone with a task are notified.";
      }
      case "changeDue": {
        mustEdit();
        if (a.date === due) throw invalid("That is already the date.");
        const owners = await activeOwnerIds(tx);
        // An owner just changes it; a strategist has to ask.
        if (can(user.role, "poa.approveDate")) {
          await tx.poaPlan.update({ where: { id: plan.id }, data: { dueDate: a.date, requestDate: null, requestTo: null, requestById: null, requestAt: null, dateNote: null } });
          await audit(tx, "poa_plan", plan.id, { dueDate: a.date });
          return "Due date changed.";
        }
        if (plan.readyAt) throw conflict("This POA is already ready.");
        if (a.to !== "BOTH" && !owners.includes(a.to)) throw invalid("Choose who to send it to.");
        await tx.poaPlan.update({ where: { id: plan.id }, data: { requestDate: a.date, requestTo: a.to, requestById: user.id, requestAt: now, dateNote: null } });
        await audit(tx, "poa_plan", plan.id, { requestDate: a.date, to: a.to });
        await notify(tx, a.to === "BOTH" ? owners : [a.to], `${user.name} asks to move the POA date for ${client.name} to ${longDay(a.date)}.`, href);
        return "Request sent. It is accepted automatically if nobody answers in 3 days.";
      }
      case "answerDue": {
        if (!can(user.role, "poa.approveDate")) throw forbidden();
        if (!plan.requestDate) return "Already answered.";
        if (plan.requestTo !== "BOTH" && plan.requestTo !== user.id) throw forbidden();
        const date = a.accept ? plan.requestDate : due;
        const note = a.accept ? `${user.name} accepted the new date.` : `${user.name} kept the date.`;
        await tx.poaPlan.update({ where: { id: plan.id }, data: { dueDate: date, requestDate: null, requestTo: null, requestById: null, requestAt: null, dateNote: note } });
        await audit(tx, "poa_plan", plan.id, { dueDate: date, accepted: a.accept });
        await notify(tx, [plan.requestById!], a.accept ? `${user.name} accepted: POA for ${client.name} is now due ${longDay(date)}.` : `${user.name} kept ${longDay(date)} for the ${client.name} POA.`, href);
        return "The strategist is notified.";
      }
      case "later":
      case "ignore": {
        mustEdit();
        const data = { state: a.kind === "later" ? "LATER" : "IGNORED", month: a.month, item: a.item };
        await tx.poaSuggestion.upsert({ where: { clientId_key: { clientId: client.id, key: a.item.key } }, create: { clientId: client.id, key: a.item.key, ...data }, update: data });
        await audit(tx, "client", client.id, { suggestion: a.item.key });
        return a.kind === "later" ? "Moved to Saved for later." : "Suggestion ignored.";
      }
      case "restore":
        mustEdit();
        await tx.poaSuggestion.deleteMany({ where: { clientId: client.id, key: a.item.key } });
        await audit(tx, "client", client.id, { suggestion: a.item.key });
        return "Suggestion restored.";
    }
  });
}
