"use server";

import { revalidatePath } from "next/cache";
import { requestMeta, requireUser } from "@/lib/auth/current-user";
import { fillSampleData } from "@/services/sample-data";
import { errorMessage, type ActionResult } from "./helpers";

export async function fillSampleDataAction(): Promise<ActionResult> {
  const user = await requireUser();
  let result;
  try {
    result = await fillSampleData(user, (await requestMeta()).ip);
  } catch (e) {
    return { error: errorMessage(e) };
  }
  revalidatePath("/", "layout");
  return { ok: result.added ? `Done. ${result.total} sample clients are ready under Clients.` : "Done. The sample numbers now run up to today." };
}
