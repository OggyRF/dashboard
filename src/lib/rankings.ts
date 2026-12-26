// Reads a team's SERP tab: a Keyword column, an optional search volume column
// and one column per SERP date, oldest on the left.

export type Cell = string | number | undefined;
/** A position, 0 for "not ranking" (NA or -), or null when not checked. */
export type Position = number | null;
export type RankingRow = { keyword: string; volume: number | null; positions: Position[]; location?: string } & RowDetails;
/** Optional columns a sheet may have, used as filters. */
export type RowDetails = { category?: string; intent?: string; page?: string };
/**
 * A sheet can keep one column per city and date ("Mumbai 26 Oct", "Pune 26 Oct").
 * Then `dates` are the rounds of checks, and each location has its own date for
 * each round (null where it was not checked).
 */
export type RankingGrid = { dates: string[]; rows: RankingRow[]; locations?: { name: string; dates: (string | null)[] }[] };

const FULL_MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december", "sept"];
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
// Slips seen in real headers.
const TYPOS: Record<string, string> = { dce: "dec" };
type Header = { month: number; day: number; year: number | null };

// A date cell arrives as a day count from 30 Dec 1899; typed headers arrive as
// text such as "30June", "SERP 21 may", "16th Oct", "Dec 7" or "7 Dec 2026".
export function headerDate(cell: Cell): Header | null {
  if (typeof cell === "number") {
    if (cell < 40000 || cell > 80000) return null;
    const d = new Date(Date.UTC(1899, 11, 30) + Math.floor(cell) * 86_400_000);
    return { month: d.getUTCMonth(), day: d.getUTCDate(), year: d.getUTCFullYear() };
  }
  const text = String(cell ?? "").trim().replace(/^serp\s*/i, "");
  const year = (y: string | undefined) => (y ? Number(y) : null);
  const dayFirst = /^(\d{1,2})(?!\d)\s*(?:st|nd|rd|th)?[\s\-./]*([a-z]{3,})\.?(?:[\s,'\-./]*(20\d\d)(?!\d))?/i.exec(text);
  const monthFirst = /^([a-z]{3,})\.?[\s\-./]*(\d{1,2})(?!\d)\s*(?:st|nd|rd|th)?(?:[\s,'\-./]*(20\d\d)(?!\d))?/i.exec(text);
  // Month first only for real month names, so "Market 5" is not a date.
  if (!dayFirst && !(monthFirst && FULL_MONTHS.some((m) => m.startsWith(monthFirst[1]!.toLowerCase())))) return null;
  const [day, word, typed] = dayFirst ? [dayFirst[1], dayFirst[2]!, dayFirst[3]] : [monthFirst![2], monthFirst![1]!, monthFirst![3]];
  const name = word.slice(0, 3).toLowerCase();
  const month = MONTHS.indexOf(TYPOS[name] ?? name);
  return month < 0 || Number(day) < 1 || Number(day) > 31 ? null : { month, day: Number(day), year: year(typed) };
}

const key = (year: number, h: Header) => {
  const day = Math.min(h.day, new Date(Date.UTC(year, h.month + 1, 0)).getUTCDate());
  return new Date(Date.UTC(year, h.month, day)).toISOString().slice(0, 10);
};
const daysBetween = (a: string, b: string) => (Date.parse(a) - Date.parse(b)) / 86_400_000;

// Years typed into a sheet are often wrong (a February entered with last
// year), and columns are added in order, so years are worked out from the
// newest column backwards. Small slips in order are allowed.
export function assignYears(headers: Header[], today: string): string[] {
  const out: string[] = [];
  const thisYear = Number(today.slice(0, 4));
  for (let i = headers.length - 1; i >= 0; i--) {
    const h = headers[i]!;
    const next = out[i + 1];
    const limit = next ?? today;
    const slack = next ? 45 : 31;
    // A typed year counts when it keeps the columns in order. One a whole year
    // behind its neighbour is the usual January slip, so it is worked out instead.
    const typed = h.year !== null && daysBetween(key(h.year, h), limit) <= slack && (!next || daysBetween(limit, key(h.year, h)) < 300);
    let year = typed ? h.year! : next ? Number(next.slice(0, 4)) + 1 : thisYear;
    while (daysBetween(key(year, h), limit) > slack) year--;
    out[i] = key(year, h);
  }
  return out;
}

function position(cell: Cell): Position {
  const text = String(cell ?? "").trim();
  if (!text) return null;
  const n = Number(text.replace(/,/g, ""));
  return Number.isFinite(n) && n >= 1 ? Math.round(n) : 0;
}

// "mumbai\n28 NOV" is Mumbai's column for 28 November.
function column(cell: Cell): { date: Header; location: string } | null {
  if (typeof cell === "string") {
    const m = /^([a-z][a-z .&'-]*?)\s+((?:\d{1,2}|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s*\d).*)$/i.exec(cell.replace(/\s+/g, " ").trim());
    const date = m && headerDate(m[2]!);
    if (date && m[1]!.toLowerCase() !== "serp") return { date, location: m[1]!.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase()) };
  }
  const date = headerDate(cell);
  return date ? { date, location: "" } : null;
}

type Column = { col: number; location: string; key: string };

// Columns sit side by side per round: a new round starts when a city repeats.
function byLocation(columns: Column[], names: string[], body: Cell[][], keywordCol: number, volume: (r: Cell[]) => number | null, details: (r: Cell[]) => RowDetails): RankingGrid {
  const rounds: Column[][] = [];
  for (const c of columns) {
    const round = rounds.at(-1);
    if (!round || round.some((o) => o.location === c.location)) rounds.push([c]);
    else round.push(c);
  }
  const filled = rounds.filter((round) => round.some((c) => body.some((r) => position(r[c.col]) !== null)));
  const dates = filled.map((round) => round.map((c) => c.key).sort().at(-1)!);
  const locations = names.map((name) => {
    let last = "";
    return {
      name,
      dates: filled.map((round, i) => {
        const found = round.find((c) => c.location === name);
        if (!found || !body.some((r) => position(r[found.col]) !== null)) return null;
        // A date typed again by mistake takes the date of its round.
        last = found.key > last ? found.key : dates[i]!;
        return last;
      }),
    };
  });
  const rows = body.flatMap((r) =>
    names.map((name) => ({
      keyword: String(r[keywordCol]).trim(),
      location: name,
      volume: volume(r),
      ...details(r),
      positions: filled.map((round) => position(r[round.find((c) => c.location === name)?.col ?? -1])),
    })),
  );
  return { dates, rows, locations };
}

/**
 * One grid from several tabs, one tab for each location. Checks a few days
 * apart count as the same round.
 */
export function combineTabs(tabs: { location: string; grid: RankingGrid }[]): RankingGrid {
  // A tab with its own city columns keeps them.
  const parts = tabs.flatMap(({ location, grid }) =>
    grid.locations ? grid.locations.map((l) => ({ location: l.name, grid: forLocation(grid, l.name) })) : [{ location, grid }],
  );
  const checks = parts.flatMap((p, part) => p.grid.dates.map((date, at) => ({ date, part, at }))).sort((a, b) => a.date.localeCompare(b.date));
  const rounds: (typeof checks)[] = [];
  for (const c of checks) {
    const round = rounds.at(-1);
    if (!round || daysBetween(c.date, round[0]!.date) > 5 || round.some((o) => o.part === c.part)) rounds.push([c]);
    else round.push(c);
  }
  const found = (round: (typeof checks), part: number) => round.find((c) => c.part === part);
  return {
    dates: rounds.map((r) => r.at(-1)!.date),
    locations: parts.map((p, part) => ({ name: p.location, dates: rounds.map((r) => found(r, part)?.date ?? null) })),
    rows: parts.flatMap((p, part) =>
      p.grid.rows.map((row) => ({ ...row, location: p.location, positions: rounds.map((r) => (found(r, part) ? (row.positions[found(r, part)!.at] ?? null) : null)) })),
    ),
  };
}

/** One city's own checks and dates, or the whole grid. */
export function forLocation(grid: RankingGrid, name: string): RankingGrid {
  const location = grid.locations?.find((l) => l.name === name);
  if (!location) return grid;
  const at = location.dates.flatMap((d, i) => (d ? [i] : []));
  return {
    dates: at.map((i) => location.dates[i]!),
    rows: grid.rows.filter((r) => r.location === name).map((r) => ({ ...r, positions: at.map((i) => r.positions[i]!) })),
  };
}

export function parseSerpTab(values: Cell[][], today: string): RankingGrid | null {
  const text = (c: Cell) => String(c ?? "").trim().toLowerCase();
  const headerAt = values.slice(0, 15).findIndex((r) => r.some((c) => /^keywords?$/.test(text(c))));
  if (headerAt < 0) return null;
  const header = values[headerAt]!;
  const keywordCol = header.findIndex((c) => /^keywords?$/.test(text(c)));
  const volumeCol = header.findIndex((c) => !column(c) && /volume|search/.test(text(c)) && !/intent/.test(text(c)));
  const columns = header.flatMap((c, col) => {
    const found = column(c);
    return found ? [{ col, ...found }] : [];
  });
  const keys = assignYears(columns.map((c) => c.date), today);
  const find = (name: RegExp) => header.findIndex((c) => name.test(text(c)));
  const [categoryCol, intentCol] = [find(/^categor(y|ies)$/), find(/^(search |keyword )?intent$/)];
  const pageCol = find(/^(target |landing )?page$/) >= 0 ? find(/^(target |landing )?page$/) : find(/^((target|landing|page) )?url$/);
  // A category typed once, or merged, covers the keywords under it.
  const categories = new Map<Cell[], string>();
  let category = "";
  for (const r of values.slice(headerAt + 1)) {
    category = String(r[categoryCol] ?? "").trim() || category;
    categories.set(r, category);
  }
  const details = (r: Cell[]): RowDetails => {
    const [intent, page] = [String(r[intentCol] ?? "").trim(), String(r[pageCol] ?? "").trim()];
    return { ...(categoryCol >= 0 && categories.get(r) ? { category: categories.get(r) } : {}), ...(intent ? { intent } : {}), ...(page ? { page } : {}) };
  };
  const body = values.slice(headerAt + 1).filter((r) => text(r[keywordCol]));
  const volume = (r: Cell[]) => {
    const n = volumeCol < 0 ? NaN : Number(String(r[volumeCol] ?? "").replace(/,/g, "") || NaN);
    return Number.isFinite(n) ? n : null;
  };
  const names = [...new Set(columns.map((c) => c.location).filter(Boolean))];
  if (names.length > 1) return byLocation(columns.map((c, i) => ({ col: c.col, location: c.location, key: keys[i]! })), names, body, keywordCol, volume, details);
  // Two columns can carry the same date; the later filled cell wins. Columns
  // with nothing in them yet are left out.
  const byDate = new Map<string, number[]>();
  columns.forEach((c, i) => {
    if (body.some((r) => position(r[c.col]) !== null)) byDate.set(keys[i]!, [...(byDate.get(keys[i]!) ?? []), c.col]);
  });
  const dates = [...byDate.keys()].sort();
  const rows = body.map((r) => ({
    keyword: String(r[keywordCol]).trim(),
    volume: volume(r),
    ...details(r),
    positions: dates.map((d) => byDate.get(d)!.reduce<Position>((found, col) => position(r[col]) ?? found, null)),
  }));
  return { dates, rows };
}

/** Places gained between two checks: positive is better. Null when either is unchecked. */
export function movement(before: Position | undefined, now: Position | undefined): number | null {
  if (before === null || before === undefined || now === null || now === undefined) return null;
  // Not ranking counts as just past the first 100.
  return (before || 101) - (now || 101);
}

export function summarize(grid: RankingGrid, at: number) {
  const now = grid.rows.map((r) => r.positions[at] ?? null);
  const ranked = now.filter((p): p is number => !!p);
  const moves = grid.rows.map((r) => movement(r.positions[at - 1], r.positions[at]) ?? 0);
  const between = (a: number, b: number) => ranked.filter((p) => p >= a && p <= b).length;
  return {
    total: new Set(grid.rows.map((r) => r.keyword)).size,
    top3: between(1, 3),
    top10: between(1, 10),
    improved: moves.filter((m) => m > 0).length,
    declined: moves.filter((m) => m < 0).length,
    average: ranked.length ? ranked.reduce((s, p) => s + p, 0) / ranked.length : null,
    spread: [between(1, 3), between(4, 10), between(11, 20), between(21, Infinity), now.filter((p) => p === 0).length],
  };
}

export function parseSheetLink(url: string): { id: string; gid: number } | null {
  const id = /^https:\/\/docs\.google\.com\/spreadsheets\/d\/([\w-]{20,})/.exec(url.trim())?.[1];
  const gid = /[#?&]gid=(\d+)/.exec(url)?.[1];
  return id && gid !== undefined ? { id, gid: Number(gid) } : null;
}

export type SheetTab = { location: string; url: string };

// One link is stored as it is. Several (or a named one) travel after the first
// link, so the timeline entry still opens the sheet.
export function packTabs(tabs: SheetTab[]): string {
  const [first] = tabs;
  if (!first) return "";
  return tabs.length === 1 && !first.location ? first.url : `${first.url}&tabs=${Buffer.from(JSON.stringify(tabs.map((t) => [t.location, t.url]))).toString("base64url")}`;
}

export function unpackTabs(link: string): SheetTab[] {
  if (!link) return [];
  const [url, packed] = link.split("&tabs=");
  if (!packed) return [{ location: "", url: url! }];
  return (JSON.parse(Buffer.from(packed, "base64url").toString()) as [string, string][]).map(([location, url]) => ({ location, url }));
}

export const locationsOf = (location: string | null) => (location ?? "").split(/\s*(?:,|\/|&|\||;|\band\b)\s*/i).filter(Boolean);

/** The text of a CSV export, row by row. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [[]];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') cell += text[++i];
      else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      rows.at(-1)!.push(cell);
      cell = "";
    } else if (c === "\n") {
      rows.at(-1)!.push(cell);
      cell = "";
      rows.push([]);
    } else if (c !== "\r") cell += c;
  }
  rows.at(-1)!.push(cell);
  return rows;
}

export type KeywordAction = "ask" | "working" | "poa" | "ping" | "discuss" | "pingManager" | "group";

/** What a person may do about a dropped keyword, by role and assignment. */
export function keywordActions(user: { id: string; role: "OWNER" | "STRATEGY" | "EXECUTION" | "OFFPAGE" }, strategistId: string | null, managerId: string | null): KeywordAction[] {
  switch (user.role) {
    case "OWNER":
      return strategistId ? ["ask"] : ["group"];
    case "STRATEGY":
      return !strategistId || strategistId === user.id ? ["working", "poa"] : ["ping"];
    case "EXECUTION":
      return strategistId ? ["discuss"] : ["group"];
    case "OFFPAGE":
      return managerId && managerId !== user.id ? ["pingManager"] : ["group"];
  }
}

/** A note on a keyword's drop, shown to everyone who opens that SERP. */
export type KeywordMark = { date: string; location: string; keyword: string; kind: "working" | "poa"; by: string };
