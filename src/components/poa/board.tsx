"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CalendarDays, ChevronDown, ChevronUp, Pencil, Trash2 } from "lucide-react";
import { formatDayKey, formatMonth } from "@/lib/dates";
import { shortDay, TYPES, type Service, type Suggestion } from "@/lib/poa";
import { poaAction } from "@/server/actions/poa";
import type { PoaAction, PoaTaskView, PoaView } from "@/services/poa";

type Client = NonNullable<PoaView["client"]>;
type Run = (input: PoaAction, after?: () => void) => void;

const box = "rounded-3xl border border-border bg-surface p-4 sm:p-5";
const pill = "rounded-full border border-border bg-surface px-3.5 py-1.5 text-[13px] font-medium whitespace-nowrap transition hover:border-brand hover:text-brand disabled:opacity-60";
const primary = "rounded-full border border-brand bg-brand px-3.5 py-1.5 text-[13px] font-medium whitespace-nowrap text-white transition hover:brightness-95 disabled:opacity-60";
const input = "rounded-full border border-border bg-surface px-3 py-1.5 text-[13px]";
const badge = "rounded-full px-2.5 py-0.5 text-xs font-semibold";
const TONE: Record<string, string> = {
  Traffic: "bg-[#fde4de] text-[#a8321a]", Keywords: "bg-[#e4ebff] text-[#2945a8]", Opportunity: "bg-[#def4e4] text-[#1c6b36]", "AEO / GEO": "bg-[#efe4fd] text-[#6230a8]",
};
const date = (d: string) => formatDayKey(d, { day: "numeric", month: "short", year: "numeric" });
const monthName = (m: string) => formatMonth(m);

function Row({ children, end }: { children: React.ReactNode; end?: React.ReactNode }) {
  return (
    <div className="grid gap-x-4 gap-y-2 border-t border-border/60 py-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
      <div className="min-w-0 text-sm">{children}</div>
      {end && <div className="flex flex-wrap items-center gap-2 sm:justify-end">{end}</div>}
    </div>
  );
}

function Fold({ title, count, open, toggle, children, accent, icon }: { title: string; count: string; open: boolean; toggle: () => void; children: React.ReactNode; accent: string; icon?: React.ReactNode }) {
  return (
    <section className={`${box} border-l-4 ${accent}`}>
      <button type="button" onClick={toggle} aria-expanded={open} className="flex w-full cursor-pointer items-center justify-between gap-3 text-left">
        <h2 className="flex items-center gap-2 font-semibold">{icon}{title}</h2>
        <span className="flex items-center gap-2">
          <span className={`${badge} bg-brand text-white`}>{count}</span>
          {open ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
        </span>
      </button>
      {open && <div className="mt-2">{children}</div>}
    </section>
  );
}

export function PoaBoard({ view }: { view: PoaView }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [toast, setToast] = useState<{ text: string; bad?: boolean; undo?: PoaAction } | null>(null);
  const [tab, setTab] = useState<"clients" | "tasks">("clients");
  const run: Run = (action, after) =>
    start(async () => {
      const res = await poaAction(action);
      if (res?.error) setToast({ text: res.error, bad: true });
      else {
        const undo = action.kind === "ignore" ? { ...action, kind: "restore" as const } : undefined;
        setToast({ text: res?.ok ?? "Saved.", undo });
        after?.();
        router.refresh();
      }
    });
  const href = (client: string | null, month = view.month) => `/poa?month=${month}${client ? `&client=${client}` : ""}`;

  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <div>
        <h1 className="text-3xl font-bold">Plan of Action</h1>
        <p className="text-sm text-muted">{monthName(view.month)} · Complete within the first week of the month</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {view.months.map((m) => (
          <Link key={m} href={href(view.client?.id ?? null, m)} className={m === view.month ? primary : pill}>{monthName(m)}</Link>
        ))}
        {!view.edit && !view.client && (
          <span className="ml-auto flex gap-2">
            <button type="button" onClick={() => setTab("clients")} className={tab === "clients" ? primary : pill}>Client POAs</button>
            <button type="button" onClick={() => setTab("tasks")} className={tab === "tasks" ? primary : pill}>My tasks</button>
          </span>
        )}
      </div>

      {view.client ? (
        <ClientPlan key={view.client.id} view={view} client={view.client} run={run} busy={busy} back={href(null)} say={(text) => setToast({ text })} />
      ) : tab === "tasks" && !view.edit ? (
        <section className={box}>
          <h2 className="font-semibold">My tasks</h2>
          {view.myTasks.length ? view.myTasks.map((t) => <Task key={t.id} task={t} view={view} run={run} busy={busy} showClient />) : <p className="mt-2 text-sm text-muted">Accept a task from a client POA and it appears here.</p>}
        </section>
      ) : view.clients.length ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {view.clients.map((c) => (
            <Link key={c.id} href={href(c.id)} className={`${box} transition hover:-translate-y-0.5 hover:shadow-lg`}>
              <span className={`${badge} ${c.status === "Ready" ? "bg-[#e4ebff] text-[#2945a8]" : c.status === "Draft" ? "bg-[#ffedcc] text-[#8a5300]" : "bg-foreground/10"}`}>{c.status === "Ready" ? "POA ready" : c.status}</span>
              <h2 className="mt-2 font-semibold">{c.name}</h2>
              <p className="text-xs text-muted">{c.services.join(" + ")} · {view.edit ? `${c.done} of ${c.total} tasks done` : `${c.total} tasks for you`}</p>
              {c.taskDateRequest && <p className="text-xs font-semibold text-[#a35a00]">Date change requested</p>}
              {c.planDateRequest && <p className="text-xs font-semibold text-[#a35a00]">POA date request</p>}
              <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-foreground/10"><div className="h-full bg-brand" style={{ width: `${c.total ? (100 * c.done) / c.total : 0}%` }} /></div>
            </Link>
          ))}
        </div>
      ) : (
        <p className={`${box} text-sm text-muted`}>{view.edit ? "No active clients yet." : "No POA is ready for you yet."}</p>
      )}

      {toast && (
        <div role="status" className={`fixed right-4 bottom-4 z-50 flex max-w-sm items-center gap-3 rounded-2xl px-4 py-3 text-sm text-white shadow-xl ${toast.bad ? "bg-[#c81e1e]" : "bg-[#111]"}`}>
          {toast.text}
          {toast.undo && <button type="button" className="cursor-pointer font-semibold underline" onClick={() => run(toast.undo!)}>Undo</button>}
          <button type="button" aria-label="Close" className="cursor-pointer" onClick={() => setToast(null)}>✕</button>
        </div>
      )}
    </div>
  );
}

function ClientPlan({ view, client, run, busy, back, say }: { view: PoaView; client: Client; run: Run; busy: boolean; back: string; say: (text: string) => void }) {
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [adding, setAdding] = useState<{ section: string; from?: Suggestion } | null>(null);
  const toggle = (k: string) => setOpen((o) => ({ ...o, [k]: !o[k] }));
  const current = view.today.slice(0, 7);
  const sections = [...client.sections, ...new Set(client.tasks.map((t) => t.section).filter((s) => s !== "Other" && !client.sections.includes(s))), "Other"];
  const hasAeo = client.services.includes("AEO GEO");
  const s = client.suggestions;
  const mark = (kind: "later" | "ignore", item: Suggestion) => run({ kind, clientId: client.id, month: view.month, item });

  const copy = () => {
    const lines = client.tasks.map((t) => `• ${t.name}`).join("\n");
    navigator.clipboard.writeText(`Hello, here is our plan of action for ${client.name} for ${monthName(view.month)}:\n${lines}`).then(() => say("Client message copied."), () => say("Could not copy the message."));
  };

  const suggestion = (item: Suggestion, later: boolean) => (
    <Row
      key={item.key}
      end={
        <>
          <button type="button" disabled={busy} className={primary} onClick={() => setAdding({ section: client.sections.includes(item.section) ? item.section : "Other", from: item })}>Add to POA</button>
          {!later && <button type="button" disabled={busy} className={pill} onClick={() => mark("later", item)}>Add later</button>}
          <button type="button" disabled={busy} className="cursor-pointer px-2 text-[13px] text-muted hover:text-danger" onClick={() => mark("ignore", item)}>Ignore</button>
        </>
      }
    >
      <div className="font-medium"><span className={`${badge} mr-1.5 ${TONE[item.tag]}`}>{item.tag}</span>{item.title}</div>
      <div className="mt-1 text-xs text-muted">{item.figures} · {item.source}</div>
    </Row>
  );

  return (
    <>
      <div className="z-20 rounded-3xl bg-[#c9401f] p-4 text-white shadow-lg md:sticky md:top-[76px]">
        <div className="flex flex-wrap items-center gap-3">
          <Link href={back} className="rounded-full bg-white px-3.5 py-1.5 text-[13px] font-medium text-[#c9401f]">← All clients</Link>
          <div className="min-w-0 flex-1">
            <div className="truncate text-xl font-bold">{client.name}</div>
            <div className="text-sm">{client.services.join(" + ")}</div>
          </div>
          {view.edit && !client.ready && <button type="button" disabled={busy} className="rounded-full bg-white px-4 py-2 text-sm font-semibold text-[#c9401f]" onClick={() => run({ kind: "ready", clientId: client.id, month: view.month })}>POA ready</button>}
          {(view.edit || view.owner) && client.ready && <button type="button" className="rounded-full bg-white px-3.5 py-1.5 text-[13px] font-medium text-[#c9401f]" onClick={copy}>Copy client message</button>}
        </div>
      </div>

      {(view.edit || view.owner) && <Deadline view={view} client={client} run={run} busy={busy} />}

      {view.edit && (
        <label className={`${box} flex cursor-pointer items-center gap-3 text-sm`}>
          <input type="checkbox" className="h-4 w-4 accent-[#eb5634]" checked={hasAeo} disabled={busy} onChange={(e) => run({ kind: "aeoGeo", clientId: client.id, on: e.target.checked })} />
          <span><b>AEO GEO</b> <span className="text-muted">is part of this client&apos;s work. SEO and GMB come from the client&apos;s settings.</span></span>
        </label>
      )}

      {s && (
        <>
          <Fold title="Suggested from your data" count={`${s.open.length} suggestion${s.open.length === 1 ? "" : "s"}`} open={!!open.sug} toggle={() => toggle("sug")} accent="border-l-brand">
            <p className="text-xs text-muted">Full months compared: {s.compared}.</p>
            {s.note && <p className="text-xs font-semibold text-[#a35a00]">{s.note}</p>}
            {s.open.length ? s.open.map((x) => suggestion(x, false)) : <p className="py-2 text-sm text-muted">Nothing to suggest right now.</p>}
          </Fold>
          <Fold title="Saved for later" count={`${s.later.length} item${s.later.length === 1 ? "" : "s"}`} open={!!open.later} toggle={() => toggle("later")} accent="border-l-[#f0b357]">
            {s.later.length ? s.later.map((x) => suggestion(x, true)) : <p className="py-2 text-sm text-muted">Nothing saved.</p>}
          </Fold>
        </>
      )}

      {sections.map((section) => {
        const tasks = client.tasks.filter((t) => t.section === section);
        const canAdd = view.edit && (section === "Other" || client.sections.includes(section));
        const form = adding?.section === section;
        if (!tasks.length && !canAdd && !form) return null;
        return (
          <section key={section} className={box}>
            <div className="flex items-center justify-between gap-3 pb-1">
              <h2 className="font-semibold">{section}</h2>
              {canAdd && <button type="button" className={pill} onClick={() => setAdding({ section })}>+ Add task</button>}
            </div>
            {tasks.map((t) => <Task key={t.id} task={t} view={view} run={run} busy={busy} client={client} />)}
            {form && (
              <AddForm
                key={adding.from?.key ?? section}
                view={view} client={client} section={section} from={adding.from} busy={busy}
                close={() => setAdding(null)}
                save={(v) => run({ kind: "add", clientId: client.id, month: view.month, ...v }, () => setAdding(null))}
                mark={(kind) => { mark(kind, adding.from!); setAdding(null); }}
              />
            )}
          </section>
        );
      })}

      <Past client={client} open={open} toggle={toggle} />

      {view.edit && (
        <Fold title="Deleted tasks" count={String(client.trash.length)} open={!!open.trash} toggle={() => toggle("trash")} accent="border-l-foreground/20" icon={<Trash2 className="h-4 w-4" />}>
          <p role="alert" className="text-[13px] font-bold text-[#c81e1e]">⚠ Deleted tasks will be removed permanently after 7 days.</p>
          {client.trash.map((t) => <Trashed key={t.id} task={t} run={run} busy={busy} />)}
        </Fold>
      )}
      {view.month > current && !client.tasks.length && <p className="text-xs text-muted">Unfinished {monthName(current)} tasks move here when {monthName(view.month)} starts.</p>}
    </>
  );
}

function Deadline({ view, client, run, busy }: { view: PoaView; client: Client; run: Run; busy: boolean }) {
  const [changing, setChanging] = useState(false);
  const [to, setTo] = useState("BOTH");
  const [value, setValue] = useState("");
  const r = client.request;
  const base = { clientId: client.id, month: view.month };
  return (
    <div className={`${box} flex flex-wrap items-center justify-between gap-3`}>
      <div className="text-sm">
        <b>{client.ready ? "POA is ready" : `POA due date: ${shortDay(client.dueDate)}`}</b>
        {!client.ready && view.today > client.dueDate && <span className={`${badge} ml-2 bg-[#fdecec] text-[#c81e1e]`}>Overdue</span>}
        {r ? (
          <>
            <div className="font-semibold text-[#a35a00]">{r.by} asked to move it to {shortDay(r.date)}. {r.mine ? "" : `Waiting for ${r.to}.`}</div>
            <div className="text-xs text-muted">No answer by {shortDay(r.autoOn)} means it is accepted automatically.</div>
          </>
        ) : client.dateNote && !client.ready ? <div className="font-semibold text-[#1c6b36]">{client.dateNote}</div> : null}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {r?.mine && (
          <>
            <button type="button" disabled={busy} className={primary} onClick={() => run({ kind: "answerDue", ...base, accept: true })}>Accept new date</button>
            <button type="button" disabled={busy} className={pill} onClick={() => run({ kind: "answerDue", ...base, accept: false })}>Keep {shortDay(client.dueDate)}</button>
          </>
        )}
        {!r && !client.ready && (changing ? (
          <>
            <input type="date" aria-label="New due date" className={input} value={value} onChange={(e) => setValue(e.target.value)} />
            {!view.owner && (
              <label className="text-xs text-muted">Send to{" "}
                <select className={input} value={to} onChange={(e) => setTo(e.target.value)}>
                  {client.owners.length > 1 && <option value="BOTH">{client.owners.length === 2 ? "Both" : "All owners"}</option>}
                  {client.owners.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
                </select>
              </label>
            )}
            <button type="button" disabled={busy || !value} className={primary} onClick={() => run({ kind: "changeDue", ...base, date: value, to: client.owners.length > 1 ? to : client.owners[0]?.id }, () => setChanging(false))}>{view.owner ? "Save date" : "Send request"}</button>
            <button type="button" className={pill} onClick={() => setChanging(false)}>Cancel</button>
          </>
        ) : <button type="button" className={pill} onClick={() => setChanging(true)}>Change due date</button>)}
      </div>
    </div>
  );
}

function AddForm({ view, client, section, from, busy, close, save, mark }: {
  view: PoaView; client: Client; section: string; from?: Suggestion; busy: boolean; close: () => void;
  save: (v: { section: string; service: Service; name: string; assigneeId: string; dueDate: string; suggestionKey?: string }) => void;
  mark: (kind: "later" | "ignore") => void;
}) {
  const services = client.services.filter((v) => section === "Other" || TYPES[v].includes(section));
  const [name, setName] = useState(from?.task ?? "");
  const [service, setService] = useState<Service>(from && services.includes(from.service) ? from.service : services[0]);
  const [type, setType] = useState("Other");
  const [who, setWho] = useState("");
  const [due, setDue] = useState("");
  const types = TYPES[service] ?? [];
  return (
    <form
      className="mt-2 space-y-2 rounded-2xl border border-dashed border-border bg-foreground/5 p-3"
      onSubmit={(e) => {
        e.preventDefault();
        save({ section: section === "Other" ? type : section, service, name, assigneeId: who, dueDate: due, suggestionKey: from?.key });
      }}
    >
      <div className="flex flex-wrap items-center gap-2">
        <input autoFocus className={`${input} min-w-48 flex-1`} aria-label="Task" placeholder="What needs to be done?" value={name} maxLength={300} onChange={(e) => setName(e.target.value)} />
        <select className={input} aria-label="Service" value={service} onChange={(e) => { setService(e.target.value as Service); setType("Other"); }}>
          {services.map((v) => <option key={v}>{v}</option>)}
        </select>
        {section === "Other" && (
          <select className={input} aria-label="Type of work" value={type} onChange={(e) => setType(e.target.value)}>
            {[...types, "Other"].map((v) => <option key={v}>{v}</option>)}
          </select>
        )}
        <select className={input} aria-label="Assign to" value={who} onChange={(e) => setWho(e.target.value)}>
          <option value="">Choose person</option>
          {client.people.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.role === "OFFPAGE" ? "Off-page" : "Project manager"})</option>)}
          <option value={view.me}>Me (Self assign)</option>
        </select>
        <input type="date" className={input} aria-label="Due date" value={due} onChange={(e) => setDue(e.target.value)} />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button type="submit" disabled={busy} className={primary}>Save</button>
        {from ? (
          <>
            <button type="button" className={pill} onClick={() => mark("later")}>Add later</button>
            <button type="button" className={pill} onClick={() => mark("ignore")}>Ignore</button>
          </>
        ) : null}
        <button type="button" className={pill} onClick={close}>Cancel</button>
        <span className="text-xs text-muted">Leave the date empty and the assignee will set it.{!client.people.length && " Add the project manager and off-page person on the client's Settings tab to assign them."}</span>
      </div>
    </form>
  );
}

function Task({ task: t, view, run, busy, client, showClient }: { task: PoaTaskView; view: PoaView; run: Run; busy: boolean; client?: Client; showClient?: boolean }) {
  const [editing, setEditing] = useState(false);
  const [asking, setAsking] = useState(false);
  const [name, setName] = useState(t.name);
  const [due, setDue] = useState(t.dueDate ?? "");
  const [next, setNext] = useState("");
  const past = view.month < view.today.slice(0, 7);
  const done = t.status === "DONE";
  const overdue = !done && !!t.dueDate && t.dueDate < view.today;
  // The strategist manages; everyone else acts on their own task.
  const assignee = t.mine && !view.edit;
  const passing = !!client && !view.edit && t.mine && !done && client.people.some((p) => p.id === view.me && p.role === "EXECUTION");
  const choices = client && !past && !done && (view.edit || passing) ? client.people.filter((p) => view.edit || p.role === "OFFPAGE" || p.id === view.me) : null;

  if (editing) {
    return (
      <Row end={<><button type="button" disabled={busy} className={primary} onClick={() => run({ kind: "edit", taskId: t.id, name, dueDate: due }, () => setEditing(false))}>Save changes</button><button type="button" className={pill} onClick={() => setEditing(false)}>Cancel</button></>}>
        <div className="flex flex-wrap gap-2">
          <input autoFocus aria-label="Task" className={`${input} min-w-48 flex-1`} value={name} maxLength={300} onChange={(e) => setName(e.target.value)} />
          <input type="date" aria-label="Due date" className={input} value={due} onChange={(e) => setDue(e.target.value)} />
        </div>
      </Row>
    );
  }

  return (
    <>
      <Row
        end={
          <>
            {t.dueDate ? <span className={`text-xs ${overdue ? "font-semibold text-[#c81e1e]" : "text-muted"}`}>Due {shortDay(t.dueDate)}{overdue ? " · Overdue" : ""}</span>
              : t.mine ? <label className="text-xs text-muted">Set date <input type="date" className={input} onChange={(e) => e.target.value && run({ kind: "setDate", taskId: t.id, dueDate: e.target.value })} /></label>
                : <span className="text-xs text-muted">Date: waiting for {t.assignee}</span>}
            <span className={`${badge} ${done ? "bg-[#def4e4] text-[#1c6b36]" : t.status === "ACCEPTED" ? "bg-[#e4ebff] text-[#2945a8]" : "bg-[#ffedcc] text-[#8a5300]"}`}>
              {done ? `Done ${t.doneOn ? shortDay(t.doneOn) : ""}` : t.status === "ACCEPTED" ? "Accepted" : "Not accepted yet"}
            </span>
            {t.requestDate && view.edit && (
              <>
                <button type="button" disabled={busy} className={primary} onClick={() => run({ kind: "answerDate", taskId: t.id, accept: true })}>Accept new date</button>
                <button type="button" disabled={busy} className={pill} onClick={() => run({ kind: "answerDate", taskId: t.id, accept: false })}>Keep {shortDay(t.dueDate!)}</button>
              </>
            )}
            {t.mine && t.status === "NEW" && !t.requestDate && <button type="button" disabled={busy} className={primary} onClick={() => run({ kind: "accept", taskId: t.id })}>Accept</button>}
            {t.mine && t.status === "ACCEPTED" && !t.requestDate && <button type="button" disabled={busy} className={pill} onClick={() => run({ kind: "done", taskId: t.id })}>Mark done</button>}
            {done && (t.mine || view.edit) && <button type="button" disabled={busy} className={pill} onClick={() => run({ kind: "reopen", taskId: t.id })}>Reopen</button>}
            {assignee && t.dueDate && !done && !t.requestDate && <button type="button" className={pill} onClick={() => setAsking(true)}>Request new date</button>}
            {view.edit && !showClient && (
              <>
                <button type="button" title="Edit task" aria-label="Edit task" className={pill} onClick={() => setEditing(true)}><Pencil className="h-4 w-4" /></button>
                <button type="button" title="Delete task" aria-label="Delete task" disabled={busy} className={pill} onClick={() => run({ kind: "delete", taskId: t.id })}><Trash2 className="h-4 w-4" /></button>
              </>
            )}
          </>
        }
      >
        <div className="font-medium">
          {t.name}
          {client && client.services.length > 1 && <span className={`${badge} ml-2 bg-foreground/10`}>{t.service}</span>}
          {t.carriedFrom && <span className={`${badge} ml-2 bg-[#ffedcc] text-[#8a5300]`}>Carried over from {monthName(t.carriedFrom)}</span>}
        </div>
        <div className="mt-1 text-xs text-muted">
          {showClient ? `${t.clientName} · ${t.section}` : null}
          {t.fromMe && !t.mine ? ` You passed this to ${t.assignee}` : showClient ? null : choices ? (
            <label>Assigned to{" "}
              <select className={input} disabled={busy} value={t.assigneeId} onChange={(e) => run({ kind: "assign", taskId: t.id, assigneeId: e.target.value })}>
                {!choices.some((p) => p.id === t.assigneeId) && t.assigneeId !== view.me && <option value={t.assigneeId}>{t.assignee}</option>}
                {choices.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.role === "OFFPAGE" ? "Off-page" : "Project manager"})</option>)}
                {(view.edit || t.assigneeId === view.me) && !choices.some((p) => p.id === view.me) && <option value={view.me}>Me (Self assign)</option>}
              </select>
            </label>
          ) : `Assigned to ${t.mine ? "you" : t.assignee}`}
        </div>
        {t.requestDate && <div className="mt-1 text-xs font-semibold text-[#a35a00]">{t.mine ? "You" : t.assignee} asked to move the date to {date(t.requestDate)}{t.mine ? ". Waiting for the strategist." : ""}</div>}
        {t.reply && <div className="mt-1 text-xs font-semibold text-[#1c6b36]">{t.reply}</div>}
        <div className="mt-1 text-xs text-muted">Added on {date(t.addedOn)}</div>
      </Row>
      {asking && !t.requestDate && (
        <div className="flex flex-wrap items-center gap-2 pb-3">
          <label className="text-xs text-muted">New date <input type="date" className={input} value={next} onChange={(e) => setNext(e.target.value)} /></label>
          <button type="button" disabled={busy || !next} className={primary} onClick={() => run({ kind: "requestDate", taskId: t.id, dueDate: next }, () => setAsking(false))}>Send request</button>
          <button type="button" className={pill} onClick={() => setAsking(false)}>Cancel</button>
        </div>
      )}
    </>
  );
}

function Trashed({ task: t, run, busy }: { task: Client["trash"][number]; run: Run; busy: boolean }) {
  const [sure, setSure] = useState(false);
  return (
    <Row
      end={
        <>
          <button type="button" disabled={busy} className={pill} onClick={() => run({ kind: "recover", taskId: t.id })}>Recover task</button>
          <button type="button" disabled={busy} className={sure ? primary : pill} onClick={() => (sure ? run({ kind: "purge", taskId: t.id }) : setSure(true))}>{sure ? "Confirm: delete forever" : "Delete now"}</button>
        </>
      }
    >
      <div className="font-medium">{t.name}</div>
      <div className="text-xs text-muted">{t.section} · {t.assignee} · removed in {t.daysLeft} day{t.daysLeft === 1 ? "" : "s"}</div>
    </Row>
  );
}

function Past({ client, open, toggle }: { client: Client; open: Record<string, boolean>; toggle: (k: string) => void }) {
  const years = [...new Set(client.past.map((p) => p.month.slice(0, 4)))];
  const [picked, setYear] = useState("");
  const year = years.includes(picked) ? picked : years[0];
  const n = client.past.length;
  return (
    <Fold title="Past POAs" count={`${n} month${n === 1 ? "" : "s"}`} open={!!open.past} toggle={() => toggle("past")} accent="border-l-foreground" icon={<CalendarDays className="h-4 w-4" />}>
      {!n ? <p className="py-2 text-sm text-muted">No past POAs yet.</p> : (
        <>
          <p className="text-xs text-muted">Saved for good. View only.{" "}
            <label>Year <select className={input} value={year} onChange={(e) => setYear(e.target.value)}>{years.map((y) => <option key={y}>{y}</option>)}</select></label>
          </p>
          {client.past.filter((p) => p.month.startsWith(year)).map((p) => {
            const key = `m${p.month}`;
            const ok = p.tasks.filter((t) => t.status === "DONE").length;
            return (
              <div key={p.month} className="mt-2 border-t border-border/60">
                <button type="button" onClick={() => toggle(key)} aria-expanded={!!open[key]} className="flex w-full cursor-pointer items-center justify-between py-3 text-sm">
                  <b>{monthName(p.month)}</b>
                  <span className="text-muted">{ok} of {p.tasks.length} done {open[key] ? "▴" : "▾"}</span>
                </button>
                {open[key] && p.tasks.map((t) => (
                  <Row key={t.id} end={<span className={`${badge} ${t.status === "DONE" ? "bg-[#def4e4] text-[#1c6b36]" : "bg-[#ffedcc] text-[#8a5300]"}`}>{t.status === "DONE" ? `Done on ${date(t.doneOn!)}` : t.status === "MOVED" ? `Not done, moved to ${monthName(t.movedTo!)}` : "Not done"}</span>}>
                    <div className="font-medium">{t.name}</div>
                    <div className="text-xs text-muted">{t.section} · {t.assignee} · Added on {date(t.addedOn)}</div>
                  </Row>
                ))}
              </div>
            );
          })}
        </>
      )}
    </Fold>
  );
}
