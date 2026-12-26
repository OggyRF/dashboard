"use client";

import { useActionState } from "react";
import { unlockPreviewAction } from "@/server/actions/preview-lock";

export function PinForm() {
  const [result, action, busy] = useActionState(unlockPreviewAction, undefined);
  return (
    <form action={action} className="mt-6 space-y-3">
      <input name="pin" type="password" inputMode="numeric" autoComplete="off" autoFocus required minLength={4} maxLength={6} aria-label="PIN" className="w-full rounded-2xl border border-white/20 bg-white/10 px-4 py-3 text-center text-2xl tracking-[0.5em]" />
      <button disabled={busy} className="w-full rounded-full bg-brand py-3 font-semibold disabled:opacity-60">
        {busy ? "Checking…" : "Unlock"}
      </button>
      {result?.error && <p role="alert" className="text-sm text-[#ff5a3c]">{result.error}</p>}
    </form>
  );
}
