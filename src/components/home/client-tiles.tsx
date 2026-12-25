"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useFeedback } from "@/components/feedback";
import { clientActions, pingTarget, trend, type ActionKind } from "@/lib/home";
import type { Role } from "@/generated/prisma/enums";
import { clientActionAction, loadGaBoxAction } from "@/server/actions/home";
import type { ClientBox, GaBox, Metric, Ranges } from "@/services/home";

type Viewer = { id: string; role: Role };
type Face = "gsc" | "ga";
const FIRST = 9;

export function ClientTiles({ boxes, viewer }: { boxes: ClientBox[]; viewer: Viewer }) {
  const [all, setAll] = useState(false);
  if (!boxes.length) return null;
  const shown = all ? boxes : boxes.slice(0, FIRST);
  return (
    <>
      <div className="hd-clients">
        {shown.map((box) => <Box key={box.id} box={box} viewer={viewer} />)}
      </div>
      {boxes.length > FIRST && (
        <button type="button" className="hd-pill hd-solid self-center" onClick={() => setAll(!all)}>
          {all ? "Show fewer" : `Show all ${boxes.length} clients`}
        </button>
      )}
    </>
  );
}

function Box({ box, viewer }: { box: ClientBox; viewer: Viewer }) {
  const [face, setFace] = useState<Face>("gsc");
  const [ga, setGa] = useState<GaBox | null>(null);
  const flip = (to: Face) => {
    setFace(to);
    if (to === "ga" && !ga) void loadGaBoxAction(box.id).then(setGa, () => setGa({ error: "Analytics could not be loaded. Flip again to retry." }));
  };
  const gaDip = !!ga && !("error" in ga) && ga.dip;
  return (
    <div className="hd-flip">
      <div className={`hd-flipin ${face === "ga" ? "hd-turned" : ""}`}>
        <article className="hd-tile hd-face" inert={face === "ga"}>
          <Head box={box} status={box.status} source="Search Console">
            <button type="button" className="hd-pill hd-flipbtn" onClick={() => flip("ga")}>Analytics ⟳</button>
          </Head>
          {box.gsc && box.ranges ? <Charts metrics={box.gsc} ranges={box.ranges} /> : <p className="hd-mut text-sm">Search Console has no numbers for this client yet.</p>}
          <Actions box={box} viewer={viewer} face="gsc" dipping={box.dip} />
        </article>
        <article className="hd-tile hd-face hd-back" inert={face === "gsc"}>
          <Head box={box} status={gaDip ? "Take action" : box.status} source="Google Analytics">
            <button type="button" className="hd-pill" onClick={() => flip("gsc")}>GSC ⟳</button>
          </Head>
          {!ga ? <p className="hd-mut text-sm">Loading…</p> : "error" in ga ? <p className="hd-mut text-sm">{ga.error}</p> : <Charts metrics={ga.metrics} ranges={ga.ranges} small />}
          {ga && !("error" in ga) && <Actions box={box} viewer={viewer} face="ga" dipping={ga.dip || box.dip} />}
        </article>
      </div>
    </div>
  );
}

function Head({ box, status, source, children }: { box: ClientBox; status: string; source: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div>
        <h3 className="text-base leading-tight font-bold">{box.name}</h3>
        <span className="hd-mut text-xs">{source} · </span>
        <span className={`text-xs font-semibold ${status === "Take action" ? "text-brand" : "hd-mut"}`}>{status}</span>
      </div>
      {children}
    </div>
  );
}

// Green when a period beat the one before it, red when it fell.
const tone = (now: number, before: number) => (trend(now, before) === "up" ? "hd-up" : "hd-dn");

function Charts({ metrics, ranges, small = false }: { metrics: Metric[]; ranges: Ranges; small?: boolean }) {
  const n = (v: number) => v.toLocaleString("en-IN");
  return (
    <div className={small ? "grid grid-cols-2 gap-3" : "flex flex-col gap-3"}>
      {metrics.map((m) => (
        <div key={m.label}>
          <div className="text-sm font-semibold">{m.label}</div>
          <Line values={[...m.prev, ...m.last]} rising={m.lastTotal >= m.prevTotal} label={`${m.label}, last 60 days`} />
          <dl className="text-xs">
            <div className="flex justify-between gap-2"><dt className="hd-mut" title={ranges.prev}>Previous 30 days{small ? "" : ` (${ranges.prev})`}</dt><dd className={`font-bold ${tone(m.prevTotal, m.earlierTotal)}`}>{n(m.prevTotal)}</dd></div>
            <div className="flex justify-between gap-2"><dt className="hd-mut" title={ranges.last}>Last 30 days{small ? "" : ` (${ranges.last})`}</dt><dd className={`font-bold ${tone(m.lastTotal, m.prevTotal)}`}>{n(m.lastTotal)}</dd></div>
          </dl>
        </div>
      ))}
    </div>
  );
}

function Line({ values, rising, label }: { values: number[]; rising: boolean; label: string }) {
  const max = Math.max(1, ...values);
  const points = values.map((v, i) => `${((i / (values.length - 1)) * 200).toFixed(1)},${(38 - (v / max) * 34).toFixed(1)}`);
  return (
    <svg viewBox="0 0 200 40" preserveAspectRatio="none" role="img" aria-label={label} className="h-10 w-full">
      <polyline points={points.slice(0, 31).join(" ")} fill="none" stroke="currentColor" strokeOpacity=".4" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
      <polyline points={points.slice(30).join(" ")} fill="none" className={rising ? "hd-up" : "hd-dn"} stroke="currentColor" strokeWidth="2" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

function Actions({ box, viewer, face, dipping }: { box: ClientBox; viewer: Viewer; face: Face; dipping: boolean }) {
  const notify = useFeedback();
  const [pending, start] = useTransition();
  const [open, setOpen] = useState<ActionKind | null>(null);
  const people = { strategistId: box.strategist?.id ?? null, managerId: box.manager?.id ?? null };
  const kinds = clientActions(viewer, people, dipping);
  const target = [box.strategist, box.manager].find((p) => p?.id === pingTarget(viewer.role, people));
  const label: Record<ActionKind, string> = {
    already: "Already in action",
    will: "Will take action",
    meet: "Fix a meet",
    ping: `Ping ${target?.name ?? ""}`,
    ask: `Ask ${box.strategist?.name ?? ""}`,
  };
  const send = (input: Record<string, string>) =>
    start(async () => {
      const result = await clientActionAction({ clientId: box.id, face, ...input });
      if (result?.error) return notify(result.error, true);
      setOpen(null);
      notify("Sent to the client's chat group");
    });

  return (
    <div className="mt-auto flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        {kinds.map((k) => (
          <button key={k} type="button" className="hd-pill" disabled={pending} onClick={() => (k === "ask" ? send({ kind: k }) : setOpen(open === k ? null : k))}>
            {label[k]}
          </button>
        ))}
        {box.channelId && <Link href={`/chat/${box.channelId}`} className="hd-pill">Open group chat</Link>}
      </div>
      {open && (
        <form
          className="flex flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            send({ kind: open, ...(Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>) });
          }}
        >
          {open === "meet" && (
            <select name="withId" required className="field" aria-label="Meet with">
              <option value="">Meet with…</option>
              {box.members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>
          )}
          {(open === "meet" || open === "will") && (
            <div className="flex gap-2">
              <input name="date" type="date" required className="field" aria-label="Date" />
              <input name="time" type="time" required className="field" aria-label="Time" />
            </div>
          )}
          {open !== "meet" && <input name="note" maxLength={500} required={open === "already"} className="field" placeholder={open === "already" ? "What is being done?" : "Note (optional)"} aria-label="Note" />}
          <div className="flex justify-end gap-2">
            <button type="button" className="hd-pill" onClick={() => setOpen(null)}>Cancel</button>
            <button type="submit" className="hd-pill hd-red" disabled={pending}>Send</button>
          </div>
        </form>
      )}
    </div>
  );
}
