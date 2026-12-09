"use client";

import { useState } from "react";
import { HOLIDAY_NUMBER, HOLIDAY_SURFACE, monthGrid, WEEKDAYS } from "@/lib/attendance/calendar-style";

type Entry = { key: string; name: string; status: "PENDING" | "APPROVED"; halfDay: boolean; mine: boolean };
type Holiday = { key: string; name: string };



// Month grid. Click a start day and an end day to pick the leave dates; the
// choice fills the request form below it.
export function LeaveCalendar({
  month,
  todayKey,
  entries,
  holidays,
  weeklyOff,
  onPick,
  picked,
}: {
  month: string;
  todayKey: string;
  entries: Entry[];
  holidays: Holiday[];
  weeklyOff: number[];
  onPick?: (from: string, to: string) => void;
  picked?: { from: string; to: string };
}) {
  const [anchor, setAnchor] = useState<string | null>(null);
  const cells = monthGrid(month);

  const holidayName = new Map(holidays.map((h) => [h.key, h.name]));
  const byDay = new Map<string, Entry[]>();
  for (const e of entries) byDay.set(e.key, [...(byDay.get(e.key) ?? []), e]);

  function click(key: string) {
    if (!onPick) return;
    if (!anchor) {
      setAnchor(key);
      onPick(key, key);
    } else {
      const [from, to] = anchor <= key ? [anchor, key] : [key, anchor];
      setAnchor(null);
      onPick(from, to);
    }
  }

  return (
    <div>
      <div className="grid grid-cols-7 gap-px overflow-hidden rounded-xl border border-border bg-border text-xs">
        {WEEKDAYS.map((w) => (
          <div key={w} className={"bg-background px-2 py-1 text-center font-medium "+(w==="Sun"?HOLIDAY_NUMBER:"text-muted")}>{w}</div>
        ))}
        {cells.map((key, i) => {
          if (!key) return <div key={i} className="min-h-20 bg-background/60" />;
          const weekdayIndex = new Date(`${key}T00:00:00Z`).getUTCDay();
          const off = weeklyOff.includes(weekdayIndex);
          const holiday = holidayName.get(key);
          const inPick = picked && key >= picked.from && key <= picked.to;
          return (
            <button
              key={key}
              type="button"
              onClick={() => click(key)}
              disabled={!onPick}
              className={`min-h-20 bg-surface p-1.5 text-left align-top ${off || holiday ? HOLIDAY_SURFACE : ""} ${inPick ? "ring-2 ring-inset ring-brand" : ""} ${onPick ? "hover:bg-brand/5" : "cursor-default"}`}
            >
              <div className={`font-medium ${off || holiday ? HOLIDAY_NUMBER : key === todayKey ? "inline-block rounded bg-brand px-1 text-brand-ink" : ""}`}>
                {Number(key.slice(8))}
              </div>
              {holiday && <div className="mt-0.5 break-words text-[11px] font-medium text-red-700">{holiday}</div>}
              {(byDay.get(key) ?? []).map((e, j) => (
                <div
                  key={j}
                  className={`mt-0.5 truncate rounded px-1 text-[11px] ${e.status === "APPROVED" ? "bg-violet-50 text-violet-800" : "bg-warning/10 text-warning"}`}
                  title={`${e.name}: ${e.status === "APPROVED" ? "approved" : "pending"}${e.halfDay ? ", half day" : ""}`}
                >
                  {e.mine ? "You" : e.name}{e.halfDay ? " ½" : ""}
                </div>
              ))}
            </button>
          );
        })}
      </div>
      <div className="mt-2 flex flex-wrap gap-4 text-xs text-muted">
        <span><span className="mr-1 inline-block h-2 w-2 rounded bg-violet-300" />Approved</span>
        <span><span className="mr-1 inline-block h-2 w-2 rounded bg-warning" />Pending</span>
        <span>Red dates are weekly offs or company holidays</span>
      </div>
    </div>
  );
}
