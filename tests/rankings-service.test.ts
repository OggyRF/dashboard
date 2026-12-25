import { afterAll, afterEach, beforeEach, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { createClient } from "@/services/clients";
import { actOnKeyword, clearRankingsCache, linkedSheet, rankingsView, setSheet } from "@/services/rankings";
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
  expect((await rankingsView(offpage, client.id, NOW)).clients).toEqual([]);

  const act = (who: typeof owner, kind: string, note = "") => actOnKeyword(who, client.id, { keyword: "f", kind, note }, null, NOW);
  await act(owner, "ask");
  expect((await db.chatMessage.findFirst({ orderBy: { createdAt: "desc" } }))?.body).toMatch(/^Hey strategy, "f" went from 2 to 9/);
  // The strategist acts rather than asks, and others cannot act as them.
  expect((await rankingsView(strategy, client.id, NOW)).actions).toEqual(["working", "poa"]);
  await expect(act(strategy, "ask")).rejects.toThrow();
  await expect(act(owner, "poa")).rejects.toThrow();
  await expect(act(strategy, "working")).rejects.toThrow(/note/);
  await act(strategy, "poa");
  expect((await rankingsView(owner, client.id, NOW)).marks).toMatchObject([{ keyword: "f", kind: "poa", by: "strategy" }]);
  await db.clientAssignment.createMany({ data: [execution, offpage].map((u) => ({ clientId: client.id, userId: u.id, responsibility: u === offpage ? ("OFFPAGE" as const) : ("EXECUTION" as const) })), skipDuplicates: true });
  await db.client.update({ where: { id: client.id }, data: { executionOwnerId: execution.id } });
  expect((await rankingsView(execution, client.id, NOW)).actions).toEqual(["discuss"]);
  const seen = await rankingsView(offpage, client.id, NOW);
  expect([seen.actions, seen.sheet]).toEqual([["pingManager"], "linked"]);
  await act(offpage, "pingManager", "please check");
  expect((await db.notification.findFirst({ where: { userId: execution.id } }))?.title).toBe("offpage pinged you about a Acme keyword");

  clearRankingsCache();
  await setSheet(owner, client.id, LINK, null);
  vi.stubGlobal("fetch", async () => new Response("<html>", { headers: { "content-type": "text/html" } }));
  expect((await rankingsView(owner, client.id, NOW)).error).toMatch(/Anyone with the link/);

  await setSheet(owner, client.id, "", null);
  expect((await rankingsView(owner, client.id, NOW)).grid).toBeNull();
});
