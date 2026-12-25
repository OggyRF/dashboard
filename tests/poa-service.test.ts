import { afterAll, beforeEach, expect, it } from "vitest";
import { db } from "@/lib/db";
import { searchSuggestions, sectionsFor, servicesOf, type SearchRow } from "@/lib/poa";
import { createClient } from "@/services/clients";
import { actOnPoa, clearPoaCache, poaView } from "@/services/poa";
import { asSessionUser, makeUser, resetDatabase } from "./helpers";

const NOW = new Date("2026-12-26T06:00:00Z");
const later = (days: number) => new Date(NOW.getTime() + days * 86_400_000);
const person = async (role: "OWNER" | "STRATEGY" | "EXECUTION" | "OFFPAGE") => asSessionUser((await makeUser({ role, name: role.toLowerCase() })).user);

beforeEach(async () => {
  await resetDatabase();
  clearPoaCache();
});
afterAll(() => db.$disconnect());

async function setup() {
  const [owner, owner2, strategy, pm, off, stranger] = [await person("OWNER"), await person("OWNER"), await person("STRATEGY"), await person("EXECUTION"), await person("OFFPAGE"), await person("EXECUTION")];
  const client = await createClient(owner, { name: "Acme", type: "SEO", strategicOwnerId: strategy.id, executionOwnerId: pm.id, offpageOwnerId: off.id }, null);
  return { owner, owner2, strategy, pm, off, stranger, client };
}

it("works out services and sections", () => {
  expect(servicesOf("GMB", false)).toEqual(["GMB"]);
  expect(sectionsFor(servicesOf("GMB", false))).toEqual(["Off-page", "Listing optimisation", "Posting", "Reviews"]);
  expect(sectionsFor(servicesOf("SEO", true))).toEqual(["On-page", "Content", "Off-page", "Technical"]);
});

it("suggests from search data", () => {
  const row = (month: string, key1: string, clicks: number, impressions: number, position: number): SearchRow => ({ month, dimension: "QUERY", key1, key2: "", clicks, impressions, position });
  const rows = [row("2026-11", "braces cost", 1, 300, 13), row("2026-10", "braces cost", 2, 300, 9), row("2026-09", "braces cost", 3, 300, 7), row("2026-11", "how long do implants last", 0, 90, 30)];
  const keys = searchSuggestions(rows, ["2026-11", "2026-10", "2026-09"], { impressions: 50, before: 100 }).map((s) => s.key);
  expect(keys).toEqual(["site:impressions", "falling:braces cost", "question:how long do implants last"]);
});

it("runs a plan from draft to done with the right people seeing it", async () => {
  const { owner, strategy, pm, off, stranger, client } = await setup();
  const base = { clientId: client.id, month: "2026-12" };
  const add = (assigneeId: string, name: string, dueDate = "") => actOnPoa(strategy, { kind: "add", ...base, section: "Content", service: "SEO", name, assigneeId, dueDate }, null, NOW);
  await expect(add(stranger.id, "x")).rejects.toThrow(/assigned/);
  await expect(actOnPoa(pm, { kind: "add", ...base, section: "Content", service: "SEO", name: "x", assigneeId: pm.id, dueDate: "" }, null, NOW)).rejects.toThrow();
  await add(pm.id, "Blog", "2026-12-12");
  const task = (await db.poaTask.findFirstOrThrow()).id;

  // A draft stays with the strategist.
  expect((await poaView(pm, { month: "2026-12" }, NOW)).clients).toEqual([]);
  await expect(actOnPoa(pm, { kind: "accept", taskId: task }, null, NOW)).rejects.toThrow(/not found/);
  await actOnPoa(strategy, { kind: "ready", ...base }, null, NOW);
  expect((await db.notification.findFirst({ where: { userId: owner.id } }))?.title).toBe("POA for Acme is ready, check it out.");
  expect((await poaView(pm, { client: client.id, month: "2026-12" }, NOW)).client?.tasks.length).toBe(1);
  expect((await poaView(off, { month: "2026-12" }, NOW)).clients).toEqual([]);

  // A date request holds Accept until answered.
  await actOnPoa(pm, { kind: "requestDate", taskId: task, dueDate: "2026-12-20" }, null, NOW);
  await expect(actOnPoa(pm, { kind: "accept", taskId: task }, null, NOW)).rejects.toThrow(/date request/);
  await expect(actOnPoa(pm, { kind: "answerDate", taskId: task, accept: true }, null, NOW)).rejects.toThrow();
  await actOnPoa(strategy, { kind: "answerDate", taskId: task, accept: true }, null, NOW);
  await actOnPoa(pm, { kind: "accept", taskId: task }, null, NOW);
  expect((await poaView(pm, { month: "2026-12" }, NOW)).myTasks).toMatchObject([{ name: "Blog", dueDate: "2026-12-20", status: "ACCEPTED" }]);

  // The project manager passes it on and still sees it.
  await actOnPoa(pm, { kind: "assign", taskId: task, assigneeId: off.id }, null, NOW);
  expect((await poaView(pm, { month: "2026-12" }, NOW)).myTasks).toMatchObject([{ fromMe: true, assigneeId: off.id }]);
  await actOnPoa(off, { kind: "accept", taskId: task }, null, NOW);
  await actOnPoa(off, { kind: "done", taskId: task }, null, NOW);
  await actOnPoa(off, { kind: "reopen", taskId: task }, null, NOW);

  // Delete, recover, and removal after seven days.
  await actOnPoa(strategy, { kind: "delete", taskId: task }, null, NOW);
  expect((await poaView(strategy, { client: client.id, month: "2026-12" }, NOW)).client?.trash).toMatchObject([{ daysLeft: 7 }]);
  await actOnPoa(strategy, { kind: "recover", taskId: task }, null, NOW);
  await actOnPoa(strategy, { kind: "delete", taskId: task }, null, NOW);
  await poaView(strategy, {}, later(8));
  expect(await db.poaTask.count({ where: { id: task } })).toBe(0);
});

it("carries unfinished work into the new month and keeps the old month", async () => {
  const { strategy, pm, client } = await setup();
  await actOnPoa(strategy, { kind: "add", clientId: client.id, month: "2026-12", section: "Content", service: "SEO", name: "Blog", assigneeId: pm.id, dueDate: "" }, null, NOW);
  const jan = new Date("2027-01-02T06:00:00Z");
  const view = await poaView(pm, { client: client.id }, jan);
  expect(view.month).toBe("2027-01");
  expect(view.client?.tasks).toMatchObject([{ name: "Blog", carriedFrom: "2026-12" }]);
  expect(view.client?.past).toMatchObject([{ month: "2026-12", tasks: [{ status: "MOVED", movedTo: "2027-01" }] }]);
  // Looking again moves nothing twice.
  await poaView(strategy, {}, jan);
  expect(await db.poaTask.count()).toBe(2);
});

it("lets owners answer a new POA date, and accepts it after three days", async () => {
  const { owner, owner2, strategy, client } = await setup();
  const base = { clientId: client.id, month: "2026-12" };
  await actOnPoa(strategy, { kind: "changeDue", ...base, date: "2026-12-30", to: owner2.id }, null, NOW);
  await expect(actOnPoa(owner, { kind: "answerDue", ...base, accept: true }, null, NOW)).rejects.toThrow();
  await actOnPoa(owner2, { kind: "answerDue", ...base, accept: false }, null, NOW);
  await actOnPoa(strategy, { kind: "changeDue", ...base, date: "2026-12-31", to: "BOTH" }, null, NOW);
  expect((await poaView(owner, { client: client.id, month: "2026-12" }, later(2))).client?.request?.mine).toBe(true);
  const view = await poaView(strategy, { client: client.id, month: "2026-12" }, later(3));
  expect([view.client?.request, view.client?.dueDate]).toEqual([null, "2026-12-31"]);
});

it("remembers saved and ignored suggestions", async () => {
  const { strategy, client } = await setup();
  const item = { key: "k", tag: "Traffic" as const, title: "t", figures: "f", section: "Content", service: "SEO" as const, task: "do", source: "Search Console" as const };
  const base = { clientId: client.id, month: "2026-12", item };
  await actOnPoa(strategy, { kind: "later", ...base }, null, NOW);
  expect((await poaView(strategy, { client: client.id, month: "2026-12" }, NOW)).client?.suggestions?.later).toMatchObject([{ key: "k" }]);
  await actOnPoa(strategy, { kind: "ignore", ...base }, null, NOW);
  expect((await poaView(strategy, { client: client.id, month: "2026-12" }, NOW)).client?.suggestions?.later).toEqual([]);
});
