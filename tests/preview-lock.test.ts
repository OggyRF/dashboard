import { afterAll, afterEach, beforeEach, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { previewPin } from "@/lib/preview-pin";
import { previewProfiles } from "@/services/auth";
import { checkPreviewPin } from "@/services/preview-lock";
import { makeUser, resetDatabase } from "./helpers";

const NOW = new Date("2026-12-26T06:00:00Z");
beforeEach(resetDatabase);
afterEach(() => vi.unstubAllEnvs());
afterAll(() => db.$disconnect());

it("only applies on preview, and only then offers real people", async () => {
  await makeUser({ email: "real@example.com" });
  vi.stubEnv("PREVIEW_PIN", "482913");
  expect(previewPin()).toBeNull();
  vi.stubEnv("DASHBOARD_ENV", "preview");
  expect(previewPin()).toBe("482913");
  expect(await previewProfiles()).toHaveLength(1);
  vi.stubEnv("PREVIEW_PIN", "");
  expect(await previewProfiles()).toHaveLength(0);
});

it("stops guessing after five wrong tries", async () => {
  vi.stubEnv("DASHBOARD_ENV", "preview");
  vi.stubEnv("PREVIEW_PIN", "482913");
  await checkPreviewPin("482913", null, NOW);
  for (let i = 0; i < 5; i++) await expect(checkPreviewPin("000000", null, NOW)).rejects.toThrow(/not correct/);
  await expect(checkPreviewPin("482913", null, NOW)).rejects.toThrow(/Too many/);
  await checkPreviewPin("482913", null, new Date(NOW.getTime() + 16 * 60_000));
});
