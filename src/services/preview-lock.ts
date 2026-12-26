import { db } from "@/lib/db";
import { AppError, invalid } from "@/lib/errors";
import { previewPin } from "@/lib/preview-pin";

// A short PIN can be guessed by trying them all, so wrong tries are limited for
// everyone together: 5 in 15 minutes and 30 in a day.
const KEY = "preview-pin";

export async function checkPreviewPin(entered: string, ip: string | null, now = new Date()) {
  const pin = previewPin();
  if (!pin) return;
  const since = (ms: number) => db.loginAttempt.count({ where: { email: KEY, success: false, createdAt: { gt: new Date(now.getTime() - ms) } } });
  if ((await since(15 * 60_000)) >= 5 || (await since(24 * 3_600_000)) >= 30) throw new AppError("FORBIDDEN", "Too many wrong tries. Please wait and try again later.");
  const success = entered.trim() === pin;
  await db.loginAttempt.create({ data: { email: KEY, ip, success, createdAt: now } });
  if (!success) throw invalid("That PIN is not correct.");
}
