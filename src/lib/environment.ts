// Keep the test deployment isolated even if someone pastes a live URL by mistake.
export function checkEnvironment(env: Record<string, string | undefined>, connection: string) {
  const host = "preview.team.hidigital.co.in";
  const preview = env.DASHBOARD_ENV === "preview";
  if (!preview && env.APP_DOMAIN !== host && env.APP_URL !== "https://" + host &&
      !connection.includes("hidigital_preview_app")) return;
  const db = new URL(connection);
  if (!preview || env.APP_DOMAIN !== host || env.APP_URL !== "https://" + host ||
      db.username !== "hidigital_preview_app" || !db.hostname.endsWith(".neon.tech") ||
      db.pathname !== "/neondb" || !["require", "verify-full"].includes(db.searchParams.get("sslmode") ?? "")) {
    throw new Error("Preview requires its dedicated database role, TLS and preview domain");
  }
  if (["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "TOKEN_ENCRYPTION_KEY", "CRON_SECRET",
    "MOZ_API_TOKEN", "PAGESPEED_API_KEY", "BING_WEBMASTER_API_KEY", "DATABASE_URL_UNPOOLED"].some(k => env[k])) {
    throw new Error("Remove integration and production credentials from preview");
  }
}

export function isPreview() {
  return process.env.DASHBOARD_ENV === "preview";
}
