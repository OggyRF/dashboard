import { afterAll, afterEach, beforeEach, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { previewLogin, previewProfiles, validateSessionToken } from "@/services/auth";
import { makeUser, resetDatabase } from "./helpers";

const meta = { ip: null, userAgent: "vitest" };

beforeEach(resetDatabase);
afterEach(() => vi.unstubAllEnvs());
afterAll(() => db.$disconnect());

it("never signs anyone in without a password outside preview", async () => {
  const { user } = await makeUser({ email: "owner@example.invalid", role: "OWNER" });
  for (const value of ["", "production"]) {
    vi.stubEnv("DASHBOARD_ENV", value);
    expect(await previewProfiles()).toEqual([]);
    await expect(previewLogin(user.id, meta)).rejects.toThrow();
  }
  expect(await db.session.count()).toBe(0);
});

it("signs in to active test profiles only on preview", async () => {
  vi.stubEnv("DASHBOARD_ENV", "preview");
  const { user: staff } = await makeUser({ name: "Staff", email: "staff@example.invalid", role: "OFFPAGE", mustChangePassword: true });
  const { user: owner } = await makeUser({ name: "Owner", email: "owner@example.invalid", role: "OWNER" });
  const { user: real } = await makeUser({ email: "someone@gmail.com", role: "OWNER" });
  const { user: disabled } = await makeUser({ email: "gone@example.invalid" });
  await db.user.update({ where: { id: disabled.id }, data: { status: "DISABLED" } });

  expect((await previewProfiles()).map((p) => p.id)).toEqual([owner.id, staff.id]);
  const { token } = await previewLogin(staff.id, meta);
  expect(await validateSessionToken(token)).toMatchObject({ id: staff.id, mustChangePassword: false });
  for (const id of [real.id, disabled.id, "nope"]) await expect(previewLogin(id, meta)).rejects.toThrow();
});
