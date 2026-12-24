import { afterAll, afterEach, beforeEach, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { istDateTime } from "@/lib/dates";
import { clearAnalyticsCache, clientAnalytics } from "@/services/ga4";
import { clientSearchConsole } from "@/services/gsc";
import { clearInsightCaches, clientInsights } from "@/services/insights";
import { fillSampleData } from "@/services/sample-data";
import { listClients } from "@/services/clients";
import { asSessionUser, makeUser, resetDatabase } from "./helpers";

const NOW = istDateTime("2026-12-25", "11:00");
const person = async (role: "OWNER" | "STRATEGY" | "EXECUTION" | "OFFPAGE") => asSessionUser((await makeUser({ role })).user);

beforeEach(async () => {
  await resetDatabase();
  clearAnalyticsCache();
  clearInsightCaches();
  vi.stubGlobal("fetch", vi.fn(() => Promise.reject(new Error("no network on preview"))));
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
afterAll(() => db.$disconnect());

it("refuses to run outside preview, and for anyone but an owner", async () => {
  await expect(fillSampleData(await person("OWNER"), null, NOW)).rejects.toThrow(/preview/);
  vi.stubEnv("DASHBOARD_ENV", "preview");
  await expect(fillSampleData(await person("STRATEGY"), null, NOW)).rejects.toThrow();
  expect(await db.client.count()).toBe(0);
});

it("fills every Google tab without calling Google, and can be run again", async () => {
  vi.stubEnv("DASHBOARD_ENV", "preview");
  const owner = await person("OWNER");
  await person("STRATEGY");
  const execution = await person("EXECUTION");
  await person("OFFPAGE");
  expect(await fillSampleData(owner, null, NOW)).toEqual({ added: 3, total: 3 });
  const rows = await db.gscRow.count();
  expect(await fillSampleData(owner, null, NOW)).toEqual({ added: 0, total: 3 });
  expect(await db.gscRow.count()).toBe(rows);
  expect(await db.client.count()).toBe(3);
  expect(await db.task.count()).toBe(2);

  const client = await db.client.findFirstOrThrow({ where: { name: "Sample Print Shop" } });
  const gsc = await clientSearchConsole(execution, client.id, { range: "28d" });
  expect(gsc).toMatchObject({ latest: "2026-12-23" });
  expect("totals" in gsc && gsc.totals!.clicks > 0 && gsc.previous!.clicks > 0).toBe(true);

  for (const input of [{ range: "28d" }, { range: "12m" }, { month: "2026-11" }]) {
    const { view, error } = await clientAnalytics(execution, client.id, input, NOW);
    expect(error).toBeNull();
    expect(view!.organic.sessions).toBeGreaterThan(0);
    expect(view!.organic.ai).toBeGreaterThan(0);
    expect(view!.organicBefore!.sessions).toBeGreaterThan(0);
    // The chart adds up to the box above it, apart from rounding.
    const charted = view!.series.reduce((n, p) => n + p.now.sessions, 0);
    expect(Math.abs(charted - view!.organic.sessions)).toBeLessThan(5);
    expect(view!.organicPages.length).toBe(5);
    expect(view!.aiSources.length).toBe(4);
  }

  const insights = await clientInsights(owner, client.id, NOW);
  expect(insights.ga4Error).toBeNull();
  expect(insights.rows).toHaveLength(12);
  expect(insights.rows.every((r) => r.organicUsers! > 0 && r.aiSessions! > 0 && r.clicks! > 0 && r.da! > 0)).toBe(true);
  expect(fetch).not.toHaveBeenCalled();

  // The project manager sees only the two clients they work on.
  expect(await listClients(execution)).toHaveLength(2);
});
