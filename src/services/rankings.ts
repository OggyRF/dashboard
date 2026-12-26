import { z } from "zod";
import { db } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import { can } from "@/lib/auth/permissions";
import { formatDayKey, istDateKey } from "@/lib/dates";
import { isPreview } from "@/lib/environment";
import { AppError, forbidden, invalid } from "@/lib/errors";
import { GoogleError, sheetTab } from "@/lib/google/api";
import { combineTabs, forLocation, keywordActions, locationsOf, movement, packTabs, parseCsv, parseSerpTab, parseSheetLink, unpackTabs, type KeywordAction, type KeywordMark, type RankingGrid, type SheetTab } from "@/lib/rankings";
import { sampleSerpTab } from "@/lib/sample-google";
import type { SessionUser } from "@/services/auth";
import { postMessage } from "@/services/chat";
import { logActivity, requireClient, visibleClients } from "@/services/clients";
import { googleAccessToken } from "@/services/google";
import { notify } from "@/services/notifications";

// A sheet shared as "Anyone with the link" is read through its CSV export,
// which needs no Google sign-in. Null when it is not shared that way.
async function sharedTab(id: string, gid: number) {
  try {
    const res = await fetch(`https://docs.google.com/spreadsheets/d/${id}/export?format=csv&gid=${gid}`, { signal: AbortSignal.timeout(15_000), cache: "no-store" });
    return res.ok && res.headers.get("content-type")?.includes("text/csv") ? parseCsv(await res.text()) : null;
  } catch {
    return null;
  }
}

async function sheetValues(clientName: string, url: string, today: string): Promise<(string | number)[][]> {
  const link = parseSheetLink(url);
  if (isPreview() && (!link || url.includes("/d/sample-sheet-"))) return sampleSerpTab(clientName, today);
  if (!link) throw invalid("Paste the SERP tab's link again.");
  const shared = await sharedTab(link.id, link.gid);
  if (shared) return shared;
  // Preview holds no Google keys, so a private sheet stops here.
  if (isPreview()) throw invalid('Share this sheet as "Anyone with the link can view" and check the tab link.');
  const tab = await sheetTab(await googleAccessToken(), link.id, link.gid);
  if (!tab) throw invalid("That tab is no longer in the sheet. Paste the tab's link again.");
  return tab.values;
}

// Keyword positions come from the Google Sheet the team already keeps for each
// client. Nothing is copied into the database: the tab is read when the page is
// opened and kept in memory for a few minutes. The linked tab is the latest
// "serp.sheet" entry on the client's timeline (an empty link means unlinked).
export const SHEET_EVENT = "serp.sheet";

const CACHE_MS = 5 * 60_000;
const cache = new Map<string, { at: number; grid: RankingGrid }>();

async function sheetLinks(clientIds: string[]) {
  const events = await db.activityEvent.findMany({
    where: { type: SHEET_EVENT, clientId: { in: clientIds } },
    orderBy: { createdAt: "desc" },
    select: { clientId: true, link: true },
  });
  const links = new Map<string, string>();
  for (const e of events) if (e.clientId && !links.has(e.clientId)) links.set(e.clientId, e.link ?? "");
  return links;
}

export async function linkedSheets(user: SessionUser, clientId: string): Promise<SheetTab[]> {
  if (!can(user.role, "strategy.view")) throw forbidden();
  await requireClient(user, clientId);
  return unpackTabs((await sheetLinks([clientId])).get(clientId) ?? "");
}

const tabsSchema = z.array(z.object({ location: z.string().trim().max(60), url: z.string().trim().max(500) })).max(12);

export async function setSheets(user: SessionUser, clientId: string, input: unknown, ip: string | null) {
  if (!can(user.role, "strategy.edit")) throw forbidden();
  await requireClient(user, clientId);
  const tabs = tabsSchema.parse(input).filter((t) => t.location || t.url);
  for (const t of tabs) {
    if (!parseSheetLink(t.url)) throw invalid("Open the SERP tab in Google Sheets and paste its full link, including the part that says gid.");
    if (tabs.length > 1 && !t.location) throw invalid("Give each tab link a location name.");
  }
  if (new Set(tabs.map((t) => t.location.toLowerCase())).size < tabs.length) throw invalid("Each location can have only one tab link.");
  const url = packTabs(tabs);
  const before = (await sheetLinks([clientId])).get(clientId) ?? "";
  if (before === url) return;
  await db.$transaction(async (tx) => {
    await logActivity(tx, clientId, user.id, SHEET_EVENT, url ? "Rankings sheet linked" : "Rankings sheet unlinked", url);
    await writeAudit(tx, { actorId: user.id, action: "client.serpSheet", entityType: "Client", entityId: clientId, before: { sheet: unpackTabs(before) }, after: { sheet: tabs }, ip });
  });
}

// A tab that cannot be read is reported and the others still show.
async function readTabs(clientName: string, tabs: SheetTab[], today: string): Promise<{ grid: RankingGrid | null; syncedAt: number | null; error: string | null }> {
  const read = await Promise.all(
    tabs.map(async (t) => {
      try {
        return { location: t.location, ...(await readGrid(clientName, t.url, today)) };
      } catch (e) {
        return { location: t.location, error: tabs.length > 1 ? `${t.location}: ${problem(e)}` : problem(e) };
      }
    }),
  );
  const good = read.flatMap((r) => ("grid" in r ? [r] : []));
  return {
    grid: good.length === 0 ? null : tabs.length === 1 && !good[0]!.location ? good[0]!.grid : combineTabs(good),
    syncedAt: good.length ? Math.min(...good.map((r) => r.at)) : null,
    error: read.flatMap((r) => ("error" in r ? [r.error] : [])).join(" ") || null,
  };
}

async function readGrid(clientName: string, url: string, today: string): Promise<{ at: number; grid: RankingGrid }> {
  const held = cache.get(url);
  if (held && Date.now() - held.at < CACHE_MS) return held;
  const values = await sheetValues(clientName, url, today);
  const grid = parseSerpTab(values, today);
  if (!grid || !grid.dates.length) throw invalid('No SERP data was found on that tab. It needs a "Keyword" column and dated columns.');
  const entry = { at: Date.now(), grid };
  cache.set(url, entry);
  return entry;
}

export function clearRankingsCache() {
  cache.clear();
}

function problem(e: unknown): string {
  if (e instanceof GoogleError) {
    if (e.status === 403) return "Google did not allow this sheet to be read. Reconnect Google in Settings > Google (allow Sheets), and share the sheet with that Google account.";
    if (e.status === 404) return "That sheet could not be found. Check the link.";
    return e.message;
  }
  if (e instanceof AppError) return e.message;
  console.error("rankings sheet", e);
  return "The sheet could not be read. Try Sync again in a minute.";
}

const MARK_EVENTS = { working: "serp.working", poa: "serp.poa" } as const;

// The keyword, date and city travel in the timeline entry's link.
const markLink = (channelId: string, m: { date: string; location: string; keyword: string }) =>
  `/chat/${channelId}#serp=${Buffer.from(JSON.stringify([m.date, m.location, m.keyword])).toString("base64url")}`;

async function marksOf(clientId: string): Promise<KeywordMark[]> {
  const events = await db.activityEvent.findMany({
    where: { clientId, type: { in: Object.values(MARK_EVENTS) } },
    orderBy: { createdAt: "asc" },
    select: { type: true, link: true, actor: { select: { name: true } } },
  });
  return events.flatMap((e) => {
    const raw = e.link?.split("#serp=")[1];
    if (!raw) return [];
    const [date, location, keyword] = JSON.parse(Buffer.from(raw, "base64url").toString()) as [string, string, string];
    return [{ date, location, keyword, kind: e.type === MARK_EVENTS.poa ? ("poa" as const) : ("working" as const), by: e.actor?.name ?? "" }];
  });
}

// Only an assigned, active strategy member or project manager is addressed.
async function peopleOf(clientId: string) {
  const person = { select: { id: true, name: true, role: true, status: true } } as const;
  const c = await db.client.findUnique({ where: { id: clientId }, select: { strategicOwner: person, executionOwner: person, assignments: { select: { user: person } } } });
  // Same as Home: the listed strategist, else any assigned strategy member.
  const strategist = [c?.strategicOwner, ...(c?.assignments.map((a) => a.user) ?? [])].find((p) => p?.role === "STRATEGY" && p.status === "ACTIVE");
  const only = (p: { id: string; name: string; role: string; status: string } | null | undefined, role: string) =>
    p && p.role === role && p.status === "ACTIVE" ? { id: p.id, name: p.name.split(" ")[0]! } : null;
  return { strategist: only(strategist, "STRATEGY"), manager: only(c?.executionOwner, "EXECUTION") };
}

export type RankingsView = {
  clients: { id: string; name: string }[];
  client: { id: string; name: string; locations: string[]; channelId: string | null } | null;
  actions: KeywordAction[];
  strategist: string | null;
  manager: string | null;
  marks: KeywordMark[];
  /** Whether a sheet is linked. */
  linked: boolean;
  /** The tab links, for editors only. */
  tabs: SheetTab[];
  grid: RankingGrid | null;
  syncedAt: number | null;
  error: string | null;
};

export async function rankingsView(user: SessionUser, clientId: string | undefined, now = new Date()): Promise<RankingsView> {
  if (!can(user.role, "rankings.view")) throw forbidden();
  const clients = await db.client.findMany({
    where: { AND: [visibleClients(user), { status: "ACTIVE" }] },
    orderBy: { name: "asc" },
    select: { id: true, name: true, location: true, channel: { select: { id: true } } },
  });
  const links = await sheetLinks(clients.map((c) => c.id));
  // Open on the chosen client, else the first one that has a sheet.
  const chosen = clients.find((c) => c.id === clientId) ?? clients.find((c) => links.get(c.id)) ?? clients[0];
  const { strategist, manager } = chosen ? await peopleOf(chosen.id) : { strategist: null, manager: null };
  const tabs = unpackTabs((chosen && links.get(chosen.id)) || "");
  const view: RankingsView = {
    clients: clients.map(({ id, name }) => ({ id, name })),
    client: chosen ? { id: chosen.id, name: chosen.name, locations: locationsOf(chosen.location), channelId: chosen.channel?.id ?? null } : null,
    linked: tabs.length > 0,
    // Sheets may be open to anyone with the link, so only editors get them.
    tabs: can(user.role, "strategy.edit") ? tabs : [],
    actions: keywordActions(user, strategist?.id ?? null, manager?.id ?? null),
    strategist: strategist?.name ?? null,
    manager: manager?.name ?? null,
    marks: chosen ? await marksOf(chosen.id) : [],
    grid: null,
    syncedAt: null,
    error: null,
  };
  if (!chosen || !tabs.length) return view;
  return { ...view, ...(await readTabs(chosen.name, tabs, istDateKey(now))) };
}

const actionSchema = z.object({
  keyword: z.string().min(1).max(300),
  location: z.string().max(100).default(""),
  kind: z.enum(["ask", "working", "poa", "ping", "discuss", "pingManager", "group"]),
  note: z.string().trim().max(500).default(""),
});

// Every action posts to the client's chat group. The message is written from
// the sheet, not from the browser.
export async function actOnKeyword(user: SessionUser, clientId: string, input: unknown, ip: string | null, now = new Date()) {
  const data = actionSchema.parse(input);
  const view = await rankingsView(user, clientId, now);
  if (view.client?.id !== clientId || !view.actions.includes(data.kind)) throw forbidden();
  const grid = view.grid && forLocation(view.grid, data.location);
  const row = grid?.rows.find((r) => r.keyword === data.keyword);
  const last = (grid?.dates.length ?? 0) - 1;
  const moved = row ? movement(row.positions[last - 1], row.positions[last]) : null;
  if (!row || moved === null || moved >= 0) throw invalid("This keyword has not dropped on the latest SERP.");
  const channelId = view.client.channelId;
  if (!channelId) throw invalid("This client has no chat group yet.");
  if (data.kind === "working" && data.note.length < 3) throw invalid("Write a short note on what is being done.");

  const shown = (i: number) => row.positions[i] || "not ranking";
  const what = `"${row.keyword}"${row.location ? ` (${row.location})` : ""} went from ${shown(last - 1)} to ${shown(last)} on the SERP of ${formatDayKey(grid!.dates[last]!)}`;
  const { strategist, manager } = await peopleOf(clientId);
  const note = data.note ? ` ${data.note}` : "";
  const me = user.name.split(" ")[0]!;
  const client = view.client.name;
  // Who is notified, and the message everyone in the group reads.
  const [to, message, title] = {
    ask: [strategist, `Hey ${strategist?.name}, ${what}. What is the update on this?`, `${me} asked you about a ${client} keyword`],
    ping: [strategist, `${me} pinged ${strategist?.name}: ${what}.${note}`, `${me} pinged you about a ${client} keyword`],
    discuss: [strategist, `Hey ${strategist?.name}, ${what}. Can we discuss this?${note}`, `${me} wants to discuss a ${client} keyword with you`],
    pingManager: [manager, `${me} pinged ${manager?.name}: ${what}.${note}`, `${me} pinged you about a ${client} keyword`],
    group: [null, `Hey team, ${what}. What is the update on this?${note}`, ""],
    working: [null, `Working on it: ${what}. ${data.note}`, ""],
    poa: [null, `Added to POA: ${what}.${note}`, ""],
  }[data.kind] as [{ id: string } | null, string, string];

  const posted = await postMessage(user, channelId, message, null, now);
  const mark = data.kind === "working" || data.kind === "poa" ? MARK_EVENTS[data.kind] : null;
  const where = { date: grid!.dates[last]!, location: row.location ?? "", keyword: row.keyword };
  await db.$transaction(async (tx) => {
    await logActivity(tx, clientId, user.id, mark ?? "serp.asked", message, mark ? markLink(channelId, where) : `/chat/${channelId}`);
    await writeAudit(tx, { actorId: user.id, action: `rankings.${data.kind}`, entityType: "Client", entityId: clientId, after: { messageId: posted.id }, ip });
    if (to) await notify(tx, [to.id], title, `/chat/${channelId}`);
  });
}
