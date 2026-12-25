import { z } from "zod";
import { db } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import { can } from "@/lib/auth/permissions";
import { formatDayKey, istDateKey } from "@/lib/dates";
import { isPreview } from "@/lib/environment";
import { AppError, forbidden, invalid } from "@/lib/errors";
import { GoogleError, sheetTab } from "@/lib/google/api";
import { forLocation, locationsOf, movement, parseCsv, parseSerpTab, parseSheetLink, type RankingGrid } from "@/lib/rankings";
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

export async function linkedSheet(user: SessionUser, clientId: string): Promise<string> {
  if (!can(user.role, "strategy.view")) throw forbidden();
  await requireClient(user, clientId);
  return (await sheetLinks([clientId])).get(clientId) ?? "";
}

export async function setSheet(user: SessionUser, clientId: string, input: unknown, ip: string | null) {
  if (!can(user.role, "strategy.edit")) throw forbidden();
  await requireClient(user, clientId);
  const url = z.string().trim().max(500).parse(input);
  if (url && !parseSheetLink(url)) throw invalid("Open the SERP tab in Google Sheets and paste its full link, including the part that says gid.");
  const before = (await sheetLinks([clientId])).get(clientId) ?? "";
  if (before === url) return;
  await db.$transaction(async (tx) => {
    await logActivity(tx, clientId, user.id, SHEET_EVENT, url ? "Rankings sheet linked" : "Rankings sheet unlinked", url);
    await writeAudit(tx, { actorId: user.id, action: "client.serpSheet", entityType: "Client", entityId: clientId, before: { sheet: before || null }, after: { sheet: url || null }, ip });
  });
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

export type RankingsView = {
  clients: { id: string; name: string }[];
  client: { id: string; name: string; locations: string[]; channelId: string | null } | null;
  sheet: string;
  grid: RankingGrid | null;
  syncedAt: number | null;
  error: string | null;
};

export async function rankingsView(user: SessionUser, clientId: string | undefined, now = new Date()): Promise<RankingsView> {
  if (!can(user.role, "strategy.view")) throw forbidden();
  const clients = await db.client.findMany({
    where: { AND: [visibleClients(user), { status: "ACTIVE" }] },
    orderBy: { name: "asc" },
    select: { id: true, name: true, location: true, channel: { select: { id: true } } },
  });
  const links = await sheetLinks(clients.map((c) => c.id));
  // Open on the chosen client, else the first one that has a sheet.
  const chosen = clients.find((c) => c.id === clientId) ?? clients.find((c) => links.get(c.id)) ?? clients[0];
  const view: RankingsView = {
    clients: clients.map(({ id, name }) => ({ id, name })),
    client: chosen ? { id: chosen.id, name: chosen.name, locations: locationsOf(chosen.location), channelId: chosen.channel?.id ?? null } : null,
    sheet: (chosen && links.get(chosen.id)) || "",
    grid: null,
    syncedAt: null,
    error: null,
  };
  if (!chosen || !view.sheet) return view;
  try {
    const { at, grid } = await readGrid(chosen.name, view.sheet, istDateKey(now));
    return { ...view, grid, syncedAt: at };
  } catch (e) {
    return { ...view, error: problem(e) };
  }
}

// "Ask in group": the message is written from the sheet, not from the browser.
export async function askAboutKeyword(user: SessionUser, clientId: string, keyword: string, ip: string | null, now = new Date(), location = "") {
  const view = await rankingsView(user, clientId, now);
  if (view.client?.id !== clientId) throw forbidden();
  const grid = view.grid && forLocation(view.grid, location);
  const row = grid?.rows.find((r) => r.keyword === keyword);
  const last = (grid?.dates.length ?? 0) - 1;
  const moved = row ? movement(row.positions[last - 1], row.positions[last]) : null;
  if (!row || moved === null || moved >= 0) throw invalid("This keyword has not dropped on the latest SERP.");
  const channelId = view.client.channelId;
  if (!channelId) throw invalid("This client has no chat group yet.");
  const shown = (i: number) => row.positions[i] || "not ranking";
  const owner = await db.client.findUnique({ where: { id: clientId }, select: { strategicOwner: { select: { id: true, name: true, role: true } } } });
  const strategist = owner?.strategicOwner?.role === "STRATEGY" && owner.strategicOwner.id !== user.id ? owner.strategicOwner : null;
  const message = `${strategist ? `Hey ${strategist.name}` : "Hey team"}, "${row.keyword}"${row.location ? ` (${row.location})` : ""} went from ${shown(last - 1)} to ${shown(last)} on the SERP of ${formatDayKey(grid!.dates[last]!)}. What is the update on this?`;
  const posted = await postMessage(user, channelId, message, null, now);
  await db.$transaction(async (tx) => {
    await logActivity(tx, clientId, user.id, "serp.asked", message, `/chat/${channelId}`);
    await writeAudit(tx, { actorId: user.id, action: "rankings.ask", entityType: "Client", entityId: clientId, after: { messageId: posted.id }, ip });
    if (strategist) await notify(tx, [strategist.id], `${user.name} asked you about a ${view.client!.name} keyword`, `/chat/${channelId}`);
  });
}
