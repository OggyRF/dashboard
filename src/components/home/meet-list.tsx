"use client";

import { useState, useTransition } from "react";
import { useNowSecond } from "@/components/clock";
import { useFeedback } from "@/components/feedback";
import { istShortDateTime } from "@/lib/ist-format";
import { answerMeetAction } from "@/server/actions/home";
import type { MeetView } from "@/services/home";

const SOON = 15 * 60;

// Meetings asked for from a client box, with a reminder shortly before.
export function MeetList({ meets, userId }: { meets: MeetView[]; userId: string }) {
  const second = useNowSecond();
  if (!meets.length) return null;
  const soon = meets.filter((m) => m.accepted && second !== null && Date.parse(m.at) / 1000 - second <= SOON && Date.parse(m.at) / 1000 - second > -600);
  return (
    <section className="hd-tile hd-meets">
      {soon.map((m) => (
        <p key={m.id} role="alert" className="rounded-2xl bg-brand px-4 py-3 text-sm font-semibold text-white">
          Meeting about {m.clientName} at {istShortDateTime(new Date(m.at))}.
          {m.url && <a href={m.url} target="_blank" rel="noreferrer" className="ml-2 underline">Join</a>}
        </p>
      ))}
      <h2 className="text-[13px] font-semibold">Meetings</h2>
      {meets.map((m) => <Meet key={m.id} meet={m} userId={userId} />)}
    </section>
  );
}

function Meet({ meet, userId }: { meet: MeetView; userId: string }) {
  const notify = useFeedback();
  const [pending, start] = useTransition();
  const [form, setForm] = useState<"retime" | "link" | null>(null);
  const mine = meet.fromId === userId || meet.toId === userId;
  const send = (input: Record<string, string>) =>
    start(async () => {
      const result = await answerMeetAction({ meetId: meet.id, ...input });
      if (result?.error) return notify(result.error, true);
      setForm(null);
      notify("Sent to the client's chat group");
    });

  return (
    <div className="flex flex-col gap-2 border-t border-white/10 pt-3 text-sm">
      <div>
        <strong>{meet.clientName}</strong> · {istShortDateTime(new Date(meet.at))}
        <span className="hd-mut block">
          {meet.fromName} and {meet.toName} · {meet.accepted ? "Accepted" : `Waiting for ${meet.toId === userId ? "you" : meet.toName}`}
          {meet.url && <a href={meet.url} target="_blank" rel="noreferrer" className="ml-2 font-semibold text-brand">Join</a>}
        </span>
      </div>
      {mine && (
        <div className="flex flex-wrap gap-2">
          {!meet.accepted && meet.toId === userId && (
            <>
              <button type="button" className="hd-pill hd-red" disabled={pending} onClick={() => send({ step: "accept" })}>Accept</button>
              <button type="button" className="hd-pill" onClick={() => setForm("retime")}>New time</button>
            </>
          )}
          {meet.accepted && <button type="button" className="hd-pill" onClick={() => setForm("link")}>Send meet link in {meet.clientName} chat</button>}
        </div>
      )}
      {form && (
        <form
          className="flex flex-wrap gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const data = new FormData(e.currentTarget);
            send({ step: form, ...(Object.fromEntries(data) as Record<string, string>) });
          }}
        >
          {form === "link" ? (
            <input name="url" type="url" required placeholder="https://meet.google.com/…" className="field flex-1" aria-label="Meet link" />
          ) : (
            <>
              <input name="date" type="date" required className="field w-auto" aria-label="Date" />
              <input name="time" type="time" required className="field w-auto" aria-label="Time" />
            </>
          )}
          <button type="submit" className="hd-pill hd-red" disabled={pending}>Send</button>
        </form>
      )}
    </div>
  );
}
