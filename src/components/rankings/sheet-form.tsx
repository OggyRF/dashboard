"use client";

import { useState, useTransition } from "react";
import type { SheetTab } from "@/lib/rankings";
import { setSheetsAction } from "@/server/actions/rankings";

export function SheetForm({ clientId, current, locations }: { clientId: string; current: SheetTab[]; locations: string[] }) {
  const [tabs, setTabs] = useState<SheetTab[]>(() => (current.length ? current : (locations.length ? locations : [""]).map((location) => ({ location, url: "" }))));
  const [note, setNote] = useState("");
  const [busy, start] = useTransition();
  const change = (at: number, part: Partial<SheetTab>) => setTabs(tabs.map((t, i) => (i === at ? { ...t, ...part } : t)));
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          // A location with no link yet is left out.
          const result = await setSheetsAction(clientId, tabs.filter((t) => t.url.trim()));
          setNote(result?.error ?? result?.ok ?? "");
        });
      }}
      className="space-y-2"
    >
      <p className="text-sm opacity-70">In Google Sheets, open the tab for a location and paste its link here. The location name can be left blank if there is only one tab.</p>
      {tabs.map((t, i) => (
        <div key={i} className="flex flex-wrap gap-2">
          <input value={t.location} onChange={(e) => change(i, { location: e.target.value })} aria-label="Location" placeholder="Location" className="w-36 rounded-full border border-current/25 bg-transparent px-4 py-2 text-sm" />
          <input value={t.url} onChange={(e) => change(i, { url: e.target.value })} aria-label="Google Sheet tab link" placeholder="https://docs.google.com/spreadsheets/d/…#gid=…" className="min-w-52 flex-1 rounded-full border border-current/25 bg-transparent px-4 py-2 text-sm" />
          <button type="button" aria-label="Remove location" onClick={() => setTabs(tabs.filter((_, n) => n !== i))} className="rounded-full border border-current/20 px-3 text-sm">✕</button>
        </div>
      ))}
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => setTabs([...tabs, { location: "", url: "" }])} className="rounded-full border border-current/20 px-4 py-2 text-sm">+ Add location</button>
        <button disabled={busy} className="rounded-full bg-brand px-5 py-2 text-sm font-semibold text-white disabled:opacity-50">{busy ? "Saving…" : "Save links"}</button>
        {note && <p role="status" className="text-sm">{note}</p>}
      </div>
    </form>
  );
}
