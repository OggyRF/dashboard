"use client";

import { useNowSecond } from "@/components/clock";

const format = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit", hour12: true });

export function ClockTile({ date }: { date: string }) {
  const second = useNowSecond();
  const parts = second === null ? [] : format.formatToParts(new Date(second * 1000));
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return (
    <section className="hd-tile hd-round">
      <div className="text-3xl font-bold tabular-nums">{second === null ? "–" : `${get("hour")}:${get("minute")}`}</div>
      <div className="text-sm font-semibold">{get("dayPeriod").toUpperCase()}</div>
      <div className="hd-mut text-xs">{date}</div>
    </section>
  );
}
