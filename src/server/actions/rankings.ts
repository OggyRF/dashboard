"use server";

import { revalidatePath } from "next/cache";
import { requestMeta, requireUser } from "@/lib/auth/current-user";
import { askAboutKeyword, clearRankingsCache, setSheet } from "@/services/rankings";
import { errorMessage, type ActionResult } from "./helpers";

async function run(work: (user: Awaited<ReturnType<typeof requireUser>>, ip: string | null) => Promise<unknown>, ok: string): Promise<ActionResult> {
  const user = await requireUser();
  try {
    await work(user, (await requestMeta()).ip);
  } catch (e) {
    return { error: errorMessage(e) };
  }
  revalidatePath("/rankings");
  revalidatePath("/clients/[clientId]/settings", "page");
  return { ok };
}

export async function setSheetAction(clientId: string, url: string): Promise<ActionResult> {
  return run((user, ip) => setSheet(user, clientId, url, ip), url.trim() ? "Sheet linked" : "Sheet removed");
}

export async function syncRankingsAction(): Promise<ActionResult> {
  return run(async () => clearRankingsCache(), "Synced");
}

export async function askKeywordAction(clientId: string, keyword: string, location = ""): Promise<ActionResult> {
  return run((user, ip) => askAboutKeyword(user, clientId, keyword, ip, new Date(), location), "Sent to the client's chat group");
}
