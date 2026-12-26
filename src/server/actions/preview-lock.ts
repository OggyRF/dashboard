"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { requestMeta } from "@/lib/auth/current-user";
import { PIN_COOKIE, pinPass, previewPin } from "@/lib/preview-pin";
import { checkPreviewPin } from "@/services/preview-lock";
import { errorMessage, type ActionResult } from "./helpers";

export async function unlockPreviewAction(_: ActionResult, form: FormData): Promise<ActionResult> {
  try {
    await checkPreviewPin(String(form.get("pin") ?? ""), (await requestMeta()).ip);
  } catch (e) {
    return { error: errorMessage(e) };
  }
  const pin = previewPin();
  if (pin) (await cookies()).set(PIN_COOKIE, pinPass(pin), { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: 7 * 86_400 });
  redirect("/login");
}
