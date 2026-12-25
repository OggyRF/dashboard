import { afterAll, afterEach, beforeEach, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { createClient } from "@/services/clients";
import { askAboutKeyword, clearRankingsCache, linkedSheet, rankingsView, setSheet } from "@/services/rankings";
import { asSessionUser, makeUser, resetDatabase } from "./helpers";

const NOW = new Date("2026-12-25T06:00:00Z");
const LINK = "https://docs.google.com/spreadsheets/d/abcdefghijklmnopqrstuvwxyz/edit#gid=0";

const CSV = ["Keyword,5 Dec,15 Dec", ...["a", "b", "c", "d", "e"].map((k) => `${k},3,2`), "f,2,9"].join("\n");

const person = async (role: "OWNER" | "STRATEGY" | "EXECUTION" | "OFFPAGE") => asSessionUser((await makeUser({ role, name: role.toLowerCase() })).user);

beforeEach(async () => {
  await resetDatabase();
  clearRankingsCache();
  vi.stubEnv("DASHBOARD_ENV", "preview");
  vi.stubGlobal("fetch", async () => new Response(CSV, { headers: { "content-type": "text/csv" } }));
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
afterAll(() => db.$disconnect());

it("links a tab, shows it only to people who may see the client, and asks the group about a drop", async () => {
  const owner = await person("OWNER");
  const strategy = await person("STRATEGY");
  const execution = await person("EXECUTION");
  const offpage = await person("OFFPAGE");
  const client = await createClient(owner, { name: "Acme", type: "SEO", location: "Dubai, Pune", strategicOwnerId: strategy.id }, null);

  await expect(setSheet(execution, client.id, LINK, null)).rejects.toThrow();
  await expect(setSheet(owner, client.id, "https://example.com", null)).rejects.toThrow(/gid/);
  await setSheet(owner, client.id, LINK, null);
  expect(await linkedSheet(strategy, client.id)).toBe(LINK);

  const view = await rankingsView(owner, client.id, NOW);
  expect(view.client?.locations).toEqual(["Dubai", "Pune"]);
  expect(view.grid?.rows.length).toBe(6);
  expect((await rankingsView(execution, client.id, NOW)).clients).toEqual([]);
  await expect(rankingsView(offpage, client.id, NOW)).rejects.toThrow();

  const last = view.grid!.dates.length - 1;
  const dropped = view.grid!.rows.find((r) => (r.positions[last] || 101) > (r.positions[last - 1] || 101));
  if (dropped) {
    await askAboutKeyword(owner, client.id, dropped.keyword, null, NOW);
    expect((await db.chatMessage.findFirst({ orderBy: { createdAt: "desc" } }))?.body).toContain(dropped.keyword);
  }
  await expect(askAboutKeyword(owner, client.id, "not a keyword", null, NOW)).rejects.toThrow();

  clearRankingsCache();
  await setSheet(owner, client.id, LINK, null);
  vi.stubGlobal("fetch", async () => new Response("<html>", { headers: { "content-type": "text/html" } }));
  expect((await rankingsView(owner, client.id, NOW)).error).toMatch(/Anyone with the link/);

  await setSheet(owner, client.id, "", null);
  expect((await rankingsView(owner, client.id, NOW)).grid).toBeNull();
});
