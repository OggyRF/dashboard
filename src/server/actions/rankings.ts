"use server";

import { revalidatePath } from "next/cache";
import { requestMeta, requireUser } from "@/lib/auth/current-user";
import { actOnKeyword, clearRankingsCache, setSheets } from "@/services/rankings";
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

export async function setSheetsAction(clientId: string, tabs: { location: string; url: string }[]): Promise<ActionResult> {
  return run((user, ip) => setSheets(user, clientId, tabs, ip), tabs.some((t) => t.url.trim()) ? "Links saved" : "Sheet removed");
}

export async function syncRankingsAction(): Promise<ActionResult> {
  return run(async () => clearRankingsCache(), "Synced");
}

export async function keywordAction(clientId: string, input: { keyword: string; location: string; kind: string; note: string }): Promise<ActionResult> {
  return run((user, ip) => actOnKeyword(user, clientId, input, ip), "Sent to the client's chat group");
}
