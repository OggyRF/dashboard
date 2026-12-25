import { createHmac } from "node:crypto";
import { isPreview } from "@/lib/environment";

// A short PIN in front of the whole preview site, so it can hold a copy of real
// data. Set PREVIEW_PIN (4 to 6 digits) in the preview app's settings. It never
// applies to the live site.
export const PIN_COOKIE = "preview_pin";

export function previewPin(): string | null {
  const pin = process.env.PREVIEW_PIN?.trim() ?? "";
  return isPreview() && /^\d{4,6}$/.test(pin) ? pin : null;
}

// Keyed with a server secret, so the cookie cannot be worked out from a guess
// at the PIN.
export function pinPass(pin: string): string {
  return createHmac("sha256", process.env.DATABASE_URL ?? "").update(`preview-pin:${pin}`).digest("base64url");
}
