"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { formatDayKey, formatMonth } from "@/lib/dates";
import { TAG_NAMES, forLocation, movement, passes, summarize, type KeywordAction, type Position } from "@/lib/rankings";
import { keywordAction, syncRankingsAction } from "@/server/actions/rankings";
import type { RankingsView } from "@/services/rankings";
import { SheetForm } from "./sheet-form";

const card = "rounded-3xl bg-[#141414] p-4 text-white sm:p-5";
const chip = (on: boolean) => `rounded-full border px-4 py-2 text-sm ${on ? "border-brand bg-brand text-white" : "border-white/15"}`;
const SPREAD = [["1–3", "#1f8f52"], ["4–10", "#3ddc84"], ["11–20", "#f0a53a"], ["21+", "#8a8a8a"], ["Not ranking", "#ff5a3c"]] as const;
const show = (p: Position | undefined) => (p === null || p === undefined ? "—" : p === 0 ? "NA" : p);
// "05 Dec" from the full date.
const short = (day: string) => formatDayKey(day, { day: "numeric", month: "short" });

function Change({ by, from, to }: { by: number | null; from?: Position; to?: Position }) {
  if (!by) return <span className="opacity-50">—</span>;
  if (to === 0) return <span className="text-[#ff5a3c]">↓ Lost</span>;
  if (from === 0) return <span className="text-[#3ddc84]">↑ New</span>;
  return <span className={by > 0 ? "text-[#3ddc84]" : "text-[#ff5a3c]"}>{by > 0 ? `↑ ${by}` : `↓ ${-by}`}</span>;
}

function Trend({ points }: { points: { date: string; value: number }[] }) {
  const max = Math.max(...points.map((p) => p.value)) + 2;
  const x = (i: number) => (points.length > 1 ? 50 + (i * 560) / (points.length - 1) : 330);
  const y = (v: number) => 10 + ((v - 1) / (max - 1)) * 135;
  return (
    <svg viewBox="0 0 640 180" width="100%" role="img" aria-label="Average position over the last SERP dates">
      {[1, Math.round((max + 1) / 2), Math.round(max)].map((v, i) => (
        <g key={i}>
          <line x1="40" x2="620" y1={y(v)} y2={y(v)} stroke="#8884" strokeDasharray="4 4" />
          <text x="8" y={y(v) + 4} fill="#a3a3a3" fontSize="11">{v}</text>
        </g>
      ))}
      <polyline fill="none" stroke="#eb5634" strokeWidth="3" points={points.map((p, i) => `${x(i)},${y(p.value)}`).join(" ")} />
      {points.map((p, i) => (
        <g key={p.date}>
          <circle cx={x(i)} cy={y(p.value)} r="4" fill="#eb5634" />
          <text x={x(i)} y="170" textAnchor="middle" fill="#a3a3a3" fontSize="11">{short(p.date)}</text>
        </g>
      ))}
    </svg>
  );
}

export function RankingsBoard({ view, canLink }: { view: RankingsView; canLink: boolean }) {
  const router = useRouter();
  const [picked, setMonth] = useState("");
  const [filter, setFilter] = useState("All");
  const [search, setSearch] = useState("");
  const [note, setNote] = useState("");
  const [sent, setSent] = useState<string[]>([]);
  // The keyword and action waiting for a note.
  const [asking, setAsking] = useState<{ key: string; kind: KeywordAction } | null>(null);
  const [words, setWords] = useState("");
  const [busy, start] = useTransition();
  const [place, setPlace] = useState("");
  const [advanced, setAdvanced] = useState(false);
  // Chosen values of the sheet's own columns, kept per client.
  const [chosen, setChosen] = useState<Record<string, string>>({});
  const { client } = view;
  if (!client) return <p className="card text-sm text-muted">No active clients to show yet.</p>;

  const places = view.grid?.locations?.map((l) => l.name) ?? [];
  const location = places.includes(place) ? place : "";
  const whole = view.grid && forLocation(view.grid, location);
  const choices = TAG_NAMES.map((name) => ({ name, key: `${client.id}:${name}`, values: [...new Set((whole?.rows ?? []).map((r) => r.tags?.[name]).filter((v): v is string => !!v))].sort() })).filter((c) => c.values.length > 0);
  const active = choices.filter((c) => c.values.includes(chosen[c.key] ?? ""));
  // These narrow the whole page; the quick buttons only narrow the table.
  const grid = whole && { ...whole, rows: whole.rows.filter((r) => active.every((c) => r.tags?.[c.name] === chosen[c.key])) };
  // "All locations" lists each keyword once per city.
  const everywhere = places.length > 0 && !location;

  const dates = grid?.dates ?? [];
  const months = [...new Set(dates.map((d) => d.slice(0, 7)))].reverse();
  const month = months.includes(picked) ? picked : (months[0] ?? "");
  const cols = dates.map((d, i) => (d.startsWith(month) ? i : -1)).filter((i) => i >= 0);
  const at = cols.at(-1) ?? 0;
  const s = grid && summarize(grid, at);
  const rows = grid?.rows ?? [];
  const change = (i: number) => movement(rows[i]!.positions[at - 1], rows[i]!.positions[at]);
  const shown = rows.filter((r) => `${r.keyword} ${r.location ?? ""}`.toLowerCase().includes(search.toLowerCase()) && passes(filter, r.positions[at - 1], r.positions[at]));
  const dropped = rows.map((r, i) => ({ r, by: change(i) ?? 0 })).filter((d) => d.by < 0).sort((a, b) => a.by - b.by);
  const trend = grid
    ? dates.slice(Math.max(0, at - 5), at + 1).flatMap((date, i) => {
        const value = summarize(grid, Math.max(0, at - 5) + i).average;
        return value === null ? [] : [{ date, value }];
      })
    : [];

  const labels: Record<KeywordAction, string> = {
    ask: `Ask ${view.strategist}`,
    working: "Working on it",
    poa: "Add to POA",
    ping: `Ping ${view.strategist}`,
    discuss: `Discuss with ${view.strategist}`,
    pingManager: `Ping ${view.manager}`,
    group: "Ask in group",
  };
  const send = (key: string, keyword: string, place: string, kind: KeywordAction, note = "") =>
    start(async () => {
      const result = await keywordAction(client.id, { keyword, location: place, kind, note });
      if (result?.error) return setNote(result.error);
      setSent((list) => [...list, `${key}:${kind}`]);
      setAsking(null);
      setWords("");
    });

  const copy = () => {
    const quote = (v: string | number) => `"${String(v).replace(/"/g, '""').replace(/^[=+\-@]/, "'$&")}"`;
    const lines = [["Keyword", ...(everywhere ? ["Location"] : []), "Search volume", ...cols.map((i) => dates[i]!)], ...shown.map((r) => [r.keyword, ...(everywhere ? [r.location ?? ""] : []), r.volume ?? "", ...cols.map((i) => (r.positions[i] === 0 ? "NA" : (r.positions[i] ?? "")))])];
    navigator.clipboard.writeText(lines.map((l) => l.map(quote).join(",")).join("\n")).then(
      () => setNote("CSV copied."),
      () => setNote("Your browser did not allow copying."),
    );
  };

  return (
    <div className="space-y-3">
      <section className={card}>
        <div className="flex flex-wrap items-end gap-4">
          <label className="min-w-56 flex-1 text-xs text-white/60">
            Select client
            <select value={client.id} onChange={(e) => router.push(`/rankings?client=${e.target.value}`)} className="mt-1 block w-full rounded-full border border-white/15 bg-[#141414] px-4 py-2 text-sm text-white">
              {view.clients.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </label>
          <div className="text-xs text-white/60">Search engine<div className="text-sm text-white">Google</div></div>
        </div>
        {places.length > 0 ? (
          <div className="mt-3 text-xs text-white/60">
            Location
            <div className="mt-1 flex flex-wrap gap-2">
              {["", ...places].map((l) => (
                <button key={l} type="button" aria-pressed={location === l} onClick={() => setPlace(l)} className={chip(location === l)}>
                  {l || "All locations"}
                </button>
              ))}
            </div>
          </div>
        ) : client.locations.length > 0 && (
          <div className="mt-3 text-xs text-white/60">
            Location
            <div className="mt-1 flex flex-wrap gap-2">
              {client.locations.map((l) => (
                <span key={l} className={chip(true)}>{l}</span>
              ))}
            </div>
          </div>
        )}
        {months.length > 0 && (
          <label className="mt-3 block text-xs text-white/60">
            SERP month
            <select value={month} onChange={(e) => setMonth(e.target.value)} className="mt-1 block rounded-full border border-white/15 bg-[#141414] px-4 py-2 text-sm text-white">
              {months.map((m) => (
                <option key={m} value={m}>{formatMonth(m)}</option>
              ))}
            </select>
          </label>
        )}
        {choices.length > 0 && (
          <div className="mt-3">
            <button type="button" aria-expanded={advanced} onClick={() => setAdvanced(!advanced)} className={chip(active.length > 0)}>
              Advanced filters{active.length > 0 && ` (${active.length})`} {advanced ? "▴" : "▾"}
            </button>
            {advanced && (
              <div className="mt-3 flex flex-wrap items-end gap-3">
                {choices.map((c) => (
                  <label key={c.key} className="min-w-44 text-xs text-white/60">
                    {c.name}
                    <select value={chosen[c.key] ?? ""} onChange={(e) => setChosen({ ...chosen, [c.key]: e.target.value })} className="mt-1 block w-full max-w-xs rounded-full border border-white/15 bg-[#141414] px-4 py-2 text-sm text-white">
                      <option value="">All</option>
                      {c.values.map((v) => (
                        <option key={v} value={v}>{v}</option>
                      ))}
                    </select>
                  </label>
                ))}
                {active.length > 0 && (
                  <button type="button" onClick={() => setChosen({})} className={chip(false)}>Clear</button>
                )}
              </div>
            )}
          </div>
        )}
        {view.syncedAt && (
          <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-white/60">
            <span>Connected to Google Sheet · Last synced {new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }).format(view.syncedAt)}</span>
            <button type="button" disabled={busy} onClick={() => start(async () => void (await syncRankingsAction()))} className={chip(true)}>
              {busy ? "Syncing…" : "⟳ Sync Google Sheet"}
            </button>
          </div>
        )}
      </section>

      {view.error && <p role="alert" className="card text-sm text-danger">{view.error}</p>}
      {(!view.sheet || view.error) && (
        <section className={card}>
          <h2 className="font-semibold">{view.sheet ? "Change the sheet link" : "No Google Sheet linked for this client"}</h2>
          {canLink ? <div className="mt-2"><SheetForm key={client.id} clientId={client.id} current={view.sheet} /></div> : <p className="mt-1 text-sm text-white/60">Ask an owner or strategist to link it.</p>}
        </section>
      )}

      {grid && s && (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {([["Total keywords", s.total, ""], ["Top 3", s.top3, ""], ["Top 10", s.top10, ""], ["Improved", s.improved, "text-[#3ddc84]"], ["Declined", s.declined, "text-[#ff5a3c]"], ["Average position", s.average?.toFixed(1) ?? "—", ""]] as const).map(([label, value, tone]) => (
              <div key={label} className={label === "Top 3" ? `${card} !bg-brand` : card}>
                <div className="text-xs opacity-70">{label}</div>
                <div className={`mt-2 text-4xl font-bold ${tone}`}>{value}</div>
              </div>
            ))}
          </div>

          <section className={card}>
            <h2 className="font-semibold">Ranking distribution</h2>
            <p className="text-xs text-white/60">Keywords by Google position on {formatDayKey(dates[at]!)}</p>
            <div className="mt-3 flex h-5 overflow-hidden rounded-full bg-white/10">
              {SPREAD.map(([label, color], i) => (
                <div key={label} style={{ flex: s.spread[i], background: color }} />
              ))}
            </div>
            <div className="mt-2 flex flex-wrap gap-x-4 text-xs text-white/60">
              {SPREAD.map(([label, color], i) => (
                <span key={label}><span className="mr-1 inline-block size-2 rounded-full" style={{ background: color }} />{label} · {s.spread[i]}</span>
              ))}
            </div>
            {trend.length > 0 && (
              <>
                <h2 className="mt-5 font-semibold">Average position trend</h2>
                <p className="text-xs text-white/60">Last {trend.length} SERP dates · higher on the chart is better</p>
                <Trend points={trend} />
              </>
            )}
          </section>

          <section className={card}>
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="font-semibold">Keyword rankings</h2>
                <p className="text-xs text-white/60">{s.total} keywords · {location || (everywhere ? "All locations" : "Google")} · {formatMonth(month)}</p>
              </div>
              <button type="button" onClick={copy} className={chip(false)}>Copy CSV</button>
            </div>
            <input value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search keywords" placeholder="Search keywords…" className="mt-3 w-full rounded-full border border-white/15 bg-transparent px-4 py-2 text-sm" />
            <div className="mt-2 flex flex-wrap gap-2">
              {["All", "Improved", "Top 3", "Declined", "Lost", "New"].map((f) => (
                <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)} className={chip(filter === f)}>{f}</button>
              ))}
            </div>
            <div className="mt-2 overflow-x-auto">
              <table className="w-full text-right text-sm [&_td]:border-b [&_td]:border-white/10 [&_td]:px-2 [&_td]:py-3 [&_th]:px-2 [&_th]:py-2 [&_th]:text-xs [&_th]:font-medium [&_th]:text-white/50">
                <thead>
                  <tr>
                    <th className="text-left">Keyword</th>
                    {everywhere && <th className="text-left">Location</th>}
                    <th>Search volume</th>
                    {cols.map((i) => <th key={dates[i]} className="whitespace-nowrap">{short(dates[i]!)}</th>)}
                    <th>Change</th>
                    <th>Best</th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((r) => {
                    const ranked = cols.map((i) => r.positions[i]).filter((p): p is number => !!p);
                    return (
                      <tr key={rows.indexOf(r)}>
                        <td className="min-w-40 text-left">{r.keyword}</td>
                        {everywhere && <td className="text-left text-white/60">{r.location}</td>}
                        <td className="text-white/60">{r.volume?.toLocaleString("en-IN") ?? "—"}</td>
                        {cols.map((i) => <td key={i} className={i === at ? "font-semibold" : "text-white/60"}>{show(r.positions[i])}</td>)}
                        <td className="whitespace-nowrap"><Change by={change(rows.indexOf(r))} from={r.positions[at - 1]} to={r.positions[at]} /></td>
                        <td>{ranked.length ? Math.min(...ranked) : "—"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p role="status" className="mt-2 text-xs text-white/60">{note || "Change compares the latest SERP of the month with the one before it. Best is the best position in the month."}</p>
          </section>

          <section className={card}>
            <h2 className="font-semibold">⚠ Needs attention</h2>
            {dropped.length === 0 && <p className="mt-1 text-sm text-white/60">No keywords dropped on this SERP.</p>}
            {note && <p role="status" className="mt-1 text-sm text-[#ff5a3c]">{note}</p>}
            {dropped.map(({ r, by }) => {
              const key = `${client.id}:${r.location ?? ""}:${r.keyword}`;
              const place = r.location ?? "";
              const marks = view.marks.filter((m) => m.date === (location ? dates[at] : (view.grid!.locations?.find((l) => l.name === place)?.dates[at] ?? dates[at])) && m.location === place && m.keyword === r.keyword);
              return (
                <div key={rows.indexOf(r)} className="mt-3 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    {r.keyword}{everywhere && ` · ${place}`}
                    <div className="text-xs text-white/60">Position {show(r.positions[at - 1])} → {show(r.positions[at])}</div>
                    {marks.map((m, i) => (
                      <div key={i} className="text-xs text-[#3ddc84]">{m.kind === "poa" ? "Added to POA" : "Being worked on"} · {m.by}</div>
                    ))}
                  </div>
                  <Change by={by} from={r.positions[at - 1]} to={r.positions[at]} />
                  {/* Actions are only for the newest SERP. */}
                  {at === dates.length - 1 && client.channelId && (
                    <div className="flex flex-wrap gap-2">
                      {view.actions.map((kind) => (
                        <button
                          key={kind}
                          type="button"
                          disabled={busy || sent.includes(`${key}:${kind}`)}
                          onClick={() => (kind === "ask" || kind === "group" || kind === "poa" ? send(key, r.keyword, place, kind) : setAsking({ key, kind }))}
                          className={`${chip(kind !== "poa")} disabled:opacity-60`}
                        >
                          {sent.includes(`${key}:${kind}`) ? `${labels[kind]} ✓` : labels[kind]}
                        </button>
                      ))}
                    </div>
                  )}
                  {asking?.key === key && (
                    <form
                      className="flex w-full flex-wrap gap-2"
                      onSubmit={(e) => {
                        e.preventDefault();
                        send(key, r.keyword, place, asking.kind, words);
                      }}
                    >
                      <input value={words} onChange={(e) => setWords(e.target.value)} autoFocus aria-label="Note" placeholder={asking.kind === "working" ? "What are you doing about it?" : "Add a note (optional)"} className="min-w-52 flex-1 rounded-full border border-white/15 bg-transparent px-4 py-2 text-sm" />
                      <button type="submit" disabled={busy} className={chip(true)}>Send to group</button>
                      <button type="button" onClick={() => setAsking(null)} className={chip(false)}>Cancel</button>
                    </form>
                  )}
                </div>
              );
            })}
          </section>
        </>
      )}
    </div>
  );
}
