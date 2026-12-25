"use client";

import { useState, useTransition } from "react";
import { setSheetAction } from "@/server/actions/rankings";

export function SheetForm({ clientId, current }: { clientId: string; current: string }) {
  const [url, setUrl] = useState(current);
  const [note, setNote] = useState("");
  const [busy, start] = useTransition();
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const result = await setSheetAction(clientId, url);
          setNote(result?.error ?? result?.ok ?? "");
        });
      }}
      className="space-y-2"
    >
      <p className="text-sm opacity-70">Open the SERP tab in Google Sheets and paste its link here.</p>
      <div className="flex flex-wrap gap-2">
        <input value={url} onChange={(e) => setUrl(e.target.value)} aria-label="Google Sheet tab link" placeholder="https://docs.google.com/spreadsheets/d/…#gid=…" className="input min-w-64 flex-1" />
        <button disabled={busy || url === current} className="rounded-full bg-brand px-5 py-2 text-sm font-semibold text-white disabled:opacity-50">
          {busy ? "Saving…" : "Save link"}
        </button>
      </div>
      {note && <p role="status" className="text-sm">{note}</p>}
    </form>
  );
}
