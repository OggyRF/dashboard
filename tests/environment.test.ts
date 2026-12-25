import { expect, it } from "vitest";
import { checkEnvironment } from "../src/lib/environment";

const host = "preview.team.hidigital.co.in";
const env = { DASHBOARD_ENV: "preview", APP_DOMAIN: host, APP_URL: "https://" + host };
const safe = "postgresql://hidigital_preview_app@ep-test.neon.tech/neondb?sslmode=require";

it("keeps local and existing production settings unchanged", () => {
  expect(() => checkEnvironment({}, "postgresql://localhost/test")).not.toThrow();
  expect(() => checkEnvironment({APP_DOMAIN: "team.hidigital.co.in"}, "postgresql://localhost/app")).not.toThrow();
});
it("requires the dedicated preview role, domain and TLS", () => {
  expect(() => checkEnvironment(env, safe)).not.toThrow();
  for (const url of [safe.replace("hidigital_preview_app", "owner"), safe.replace("require", "disable"), safe.replace("neon.tech", "example.org")]) {
    expect(() => checkEnvironment(env, url)).toThrow();
  }
  expect(() => checkEnvironment({}, safe)).toThrow();
  expect(() => checkEnvironment({...env, APP_DOMAIN: "team.hidigital.co.in"}, safe)).toThrow();
});
it("rejects production integrations on preview", () => {
  for (const key of ["GOOGLE_CLIENT_SECRET", "CRON_SECRET", "TOKEN_ENCRYPTION_KEY", "MOZ_API_TOKEN"]) {
    expect(() => checkEnvironment({...env, [key]: "test"}, safe)).toThrow();
  }
});
