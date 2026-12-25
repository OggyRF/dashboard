"use client";

import { useNowSecond } from "@/components/clock";

const format = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit", hour12: true });

export function ClockTile({ date }: { date: string }) {
  const second = useNowSecond();
  const parts = second === null ? [] : format.formatToParts(new Date(second * 1000));
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return (
    <section className="hd-tile hd-round">
      <div className="text-4xl leading-none font-semibold whitespace-nowrap tabular-nums">
        {second === null ? "–" : `${get("hour")}:${get("minute")}`}
        <span className="ml-1 text-sm text-brand">{get("dayPeriod").toUpperCase()}</span>
      </div>
      <div className="hd-mut mt-1.5 text-[13px]">{date}</div>
    </section>
  );
}
