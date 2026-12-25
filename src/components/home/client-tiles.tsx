"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useFeedback } from "@/components/feedback";
import { clientActions, pingTarget, trend, type ActionKind } from "@/lib/home";
import type { Role } from "@/generated/prisma/enums";
import { GaLogo, GscLogo } from "./logos";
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
        <button type="button" className="hd-act hd-solid self-center" onClick={() => setAll(!all)}>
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
  const gaData = ga && !("error" in ga) ? ga : null;
  return (
    <div className="hd-flip">
      <div className={`hd-flipin ${face === "ga" ? "hd-turned" : ""}`}>
        <article className={`hd-tile hd-face ${box.dip ? "hd-alert" : ""}`} inert={face === "ga"}>
          <GaLogo className="hd-ghost" />
          <Head name={box.name} source="Search Console" logo={<GscLogo />}>
            <button type="button" className="hd-flipbtn" aria-label={`Analytics for ${box.name}`} onClick={() => flip("ga")}>
              <GaLogo size={20} />Analytics <span aria-hidden>⟳</span>
            </button>
          </Head>
          <Status status={box.status} action={box.dip ? box.action : null} />
          {box.gsc && box.ranges ? <Charts metrics={box.gsc} ranges={box.ranges} /> : <p className="hd-mut text-[13px]">Search Console has no numbers for this client yet.</p>}
          {box.dip && box.action && <p className="border-l-[3px] border-brand pl-2.5 text-[13px]">{box.action.note}</p>}
          <Actions box={box} viewer={viewer} face="gsc" dipping={box.dip} />
        </article>
        <article className="hd-tile hd-face hd-back" inert={face === "gsc"}>
          <GscLogo className="hd-ghost" />
          <Head name={box.name} source="Google Analytics" logo={<GaLogo size={30} />}>
            <button type="button" className="hd-flipbtn" aria-label={`Search Console for ${box.name}`} onClick={() => flip("gsc")}>
              <GscLogo size={20} />GSC <span aria-hidden>⟳</span>
            </button>
          </Head>
          <Status status={gaDip ? "Take action" : box.status} action={null} />
          {!ga ? <p className="hd-mut text-[13px]">Loading…</p> : "error" in ga ? <p className="hd-mut text-[13px]">{ga.error}</p> : null}
          {gaData && <Compact metrics={gaData.metrics} ranges={gaData.ranges} />}
          {gaData && <Actions box={box} viewer={viewer} face="ga" dipping={gaData.dip || box.dip} />}
        </article>
      </div>
    </div>
  );
}

function Head({ name, source, logo, children }: { name: string; source: string; logo: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="flex min-w-0 items-center gap-2">
        {logo}
        <span className="min-w-0">
          <h3 className="text-base leading-tight font-semibold break-words">{name}</h3>
          <span className="hd-mut block text-[13px]">{source}</span>
        </span>
      </span>
      {children}
    </div>
  );
}

function Status({ status, action }: { status: string; action: ClientBox["action"] }) {
  const label = action?.label ?? status;
  const dot = action ? "#ffb020" : status === "Take action" ? "#ff5a3c" : status === "Growing" ? "#3ddc84" : "#aaa";
  return (
    <div className="flex items-center gap-1.5 text-[13px]">
      <span className="h-[9px] w-[9px] rounded-full" style={{ background: dot }} />
      {label}
    </div>
  );
}

// Green when a period beat the one before it, red when it fell.
const tone = (now: number, before: number) => (trend(now, before) === "up" ? "hd-up" : "hd-dn");
const n = (v: number) => v.toLocaleString("en-IN");

function Charts({ metrics, ranges }: { metrics: Metric[]; ranges: Ranges }) {
  return (
    <>
      {metrics.map((m) => (
        <div key={m.label} className="flex flex-col gap-1.5">
          <b className="text-[13px] font-semibold">{m.label}</b>
          <Line metric={m} />
          <dl className="grid grid-cols-2 gap-3">
            <div>
              <dt className="hd-mut text-[13px] leading-snug">Previous 30 days<br />{ranges.prev}</dt>
              <dd className={`text-[22px] font-semibold ${tone(m.prevTotal, m.earlierTotal)}`}>{n(m.prevTotal)}</dd>
            </div>
            <div>
              <dt className="hd-mut text-[13px] leading-snug">Last 30 days<br />{ranges.last}</dt>
              <dd className={`text-[22px] font-semibold ${tone(m.lastTotal, m.prevTotal)}`}>{n(m.lastTotal)}</dd>
            </div>
          </dl>
        </div>
      ))}
    </>
  );
}

function Compact({ metrics, ranges }: { metrics: Metric[]; ranges: Ranges }) {
  return (
    <>
      <p className="hd-mut text-[13px]">Previous 30 days: {ranges.prev}<br />Last 30 days: {ranges.last}</p>
      <div className="grid grid-cols-2 gap-x-4 gap-y-4">
        {metrics.map((m) => (
          <div key={m.label} className="flex min-w-0 flex-col gap-1.5">
            <b className="text-[13px] font-semibold">{m.label}</b>
            <Line metric={m} />
            <dl className="flex justify-between gap-2">
              <div><dt className="hd-mut text-[13px]">Previous</dt><dd className={`text-lg font-semibold ${tone(m.prevTotal, m.earlierTotal)}`}>{n(m.prevTotal)}</dd></div>
              <div><dt className="hd-mut text-[13px]">Last</dt><dd className={`text-lg font-semibold ${tone(m.lastTotal, m.prevTotal)}`}>{n(m.lastTotal)}</dd></div>
            </dl>
          </div>
        ))}
      </div>
    </>
  );
}

function Line({ metric }: { metric: Metric }) {
  const values = [...metric.prev, ...metric.last];
  const max = Math.max(1, ...values);
  const points = values.map((v, i) => `${((i / (values.length - 1)) * 300).toFixed(1)},${(80 - (v / max) * 70).toFixed(1)}`);
  const stroke = { fill: "none", stroke: "currentColor", strokeWidth: 2.2, strokeLinejoin: "round" as const, vectorEffect: "non-scaling-stroke" as const };
  return (
    <svg viewBox="0 0 300 90" preserveAspectRatio="none" role="img" aria-label={`${metric.label}, previous 30 days then last 30 days`} className="h-[46px] w-full flex-none">
      <line x1="150" y1="0" x2="150" y2="90" stroke="currentColor" strokeOpacity=".2" strokeDasharray="3 4" />
      <polyline points={points.slice(0, 31).join(" ")} className={tone(metric.prevTotal, metric.earlierTotal)} {...stroke} />
      <polyline points={points.slice(30).join(" ")} className={tone(metric.lastTotal, metric.prevTotal)} {...stroke} />
    </svg>
  );
}

// Owners' one-tap "what is the update?" from the attention box.
export function AskButton({ clientId, name }: { clientId: string; name?: string }) {
  const notify = useFeedback();
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      className="hd-mbtn"
      disabled={pending}
      onClick={() => start(async () => {
        const result = await clientActionAction({ clientId, face: "gsc", kind: "ask" });
        notify(result?.error ?? "Sent to the client's chat group", !!result?.error);
      })}
    >
      {name ? `Ask ${name}` : "Ask in group"}
    </button>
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
    ping: `Ping ${target?.name.split(" ")[0] ?? ""}`,
    ask: box.strategist ? `Ask ${box.strategist.name.split(" ")[0]}` : "Ask in group",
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
        {box.channelId && <Link href={`/chat/${box.channelId}`} className="hd-act">Open group chat</Link>}
        {kinds.map((k) => (
          <button key={k} type="button" className={`hd-act ${k === "already" || k === "ask" || k === "ping" ? "hd-red" : ""}`} disabled={pending} onClick={() => (k === "ask" ? send({ kind: k }) : setOpen(open === k ? null : k))}>
            {label[k]}
          </button>
        ))}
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
            <button type="button" className="hd-act" onClick={() => setOpen(null)}>Cancel</button>
            <button type="submit" className="hd-act hd-red" disabled={pending}>Send</button>
          </div>
        </form>
      )}
    </div>
  );
}
