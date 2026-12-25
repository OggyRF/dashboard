"use client";

import { useState, useSyncExternalStore } from "react";

const never = () => () => {};

// A private notepad. The text stays in this browser and is never sent anywhere.
export function Notes({ userId }: { userId: string }) {
  const key = `hd-notes-${userId}`;
  const stored = useSyncExternalStore(never, () => {
    try {
      return localStorage.getItem(key) ?? "";
    } catch {
      return "";
    }
  }, () => "");
  const [typed, setTyped] = useState<string | null>(null);
  return (
    <section className="hd-tile hd-pad">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-[13px] font-semibold">My notes</h2>
        <span className="hd-mut text-xs">Only on this laptop. Only you see this.</span>
      </div>
      <textarea
        aria-label="My notes"
        maxLength={5000}
        value={typed ?? stored}
        placeholder="Write anything: reminders, numbers, ideas…"
        onChange={(e) => {
          setTyped(e.target.value);
          try {
            localStorage.setItem(key, e.target.value);
          } catch {}
        }}
      />
    </section>
  );
}
