"use server";

import { revalidatePath } from "next/cache";
import { requestMeta, requireUser } from "@/lib/auth/current-user";
import { actOnPoa, type PoaAction } from "@/services/poa";
import { errorMessage, type ActionResult } from "./helpers";

export async function poaAction(input: PoaAction): Promise<ActionResult> {
  const user = await requireUser();
  let ok: string;
  try {
    ok = await actOnPoa(user, input, (await requestMeta()).ip);
  } catch (e) {
    return { error: errorMessage(e) };
  }
  revalidatePath("/poa");
  return { ok };
}
