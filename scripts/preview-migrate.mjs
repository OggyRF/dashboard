// The preview host only runs "npm run build", so new tables are applied to the
// preview database here. Anywhere else this does nothing: production
// migrations stay a separate, approved step.
import { execSync } from "node:child_process";

if (process.env.DASHBOARD_ENV === "preview") {
  const url = new URL(process.env.DATABASE_URL ?? "");
  // Same rule as src/lib/environment.ts: only the dedicated preview role.
  if (url.username !== "hidigital_preview_app") throw new Error("Preview migrations need the preview database role");
  // Migrations need a direct connection, not Neon's pooler.
  url.hostname = url.hostname.replace("-pooler.", ".");
  execSync("npx prisma migrate deploy", { stdio: "inherit", env: { ...process.env, DATABASE_URL: url.toString() } });
}
