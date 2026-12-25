"use server";

import { revalidatePath } from "next/cache";
import { requestMeta, requireUser } from "@/lib/auth/current-user";
import { answerMeet, clientAction, clientGaBox, type GaBox } from "@/services/home";
import { errorMessage, type ActionResult } from "./helpers";

export async function loadGaBoxAction(clientId: string): Promise<GaBox> {
  const user = await requireUser();
  try {
    return await clientGaBox(user, clientId);
  } catch (e) {
    return { error: errorMessage(e) };
  }
}

async function run(work: (user: Awaited<ReturnType<typeof requireUser>>, ip: string | null) => Promise<unknown>, ok: string): Promise<ActionResult> {
  const user = await requireUser();
  try {
    await work(user, (await requestMeta()).ip);
  } catch (e) {
    return { error: errorMessage(e) };
  }
  revalidatePath("/", "layout");
  return { ok };
}

export async function clientActionAction(input: Record<string, string>): Promise<ActionResult> {
  return run((user, ip) => clientAction(user, input, ip), "Sent to the client's chat group");
}

export async function answerMeetAction(input: Record<string, string>): Promise<ActionResult> {
  return run((user, ip) => answerMeet(user, input, ip), "Done");
}
