// Reads a team's SERP tab: a Keyword column, an optional search volume column
// and one column per SERP date, oldest on the left.

export type Cell = string | number | undefined;
/** A position, 0 for "not ranking" (NA or -), or null when not checked. */
export type Position = number | null;
export type RankingRow = { keyword: string; volume: number | null; positions: Position[] };
export type RankingGrid = { dates: string[]; rows: RankingRow[] };

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
type Header = { month: number; day: number; year: number | null };

// A date cell arrives as a day count from 30 Dec 1899; typed headers arrive as
// text such as "30June", "SERP 21 may" or "16th Oct".
export function headerDate(cell: Cell): Header | null {
  if (typeof cell === "number") {
    if (cell < 40000 || cell > 80000) return null;
    const d = new Date(Date.UTC(1899, 11, 30) + Math.floor(cell) * 86_400_000);
    return { month: d.getUTCMonth(), day: d.getUTCDate(), year: d.getUTCFullYear() };
  }
  const m = /^(?:serp\s*)?(\d{1,2})\s*(?:st|nd|rd|th)?[\s\-./]*([a-z]{3,})/i.exec(String(cell ?? "").trim());
  const month = m ? MONTHS.indexOf(m[2]!.slice(0, 3).toLowerCase()) : -1;
  const day = Number(m?.[1]);
  return month < 0 || day < 1 || day > 31 ? null : { month, day, year: null };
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
    let year = next ? Number(next.slice(0, 4)) + 1 : h.year !== null && daysBetween(key(h.year, h), today) <= 31 ? h.year : thisYear;
    const limit = next ?? today;
    while (daysBetween(key(year, h), limit) > (next ? 45 : 31)) year--;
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

export function parseSerpTab(values: Cell[][], today: string): RankingGrid | null {
  const text = (c: Cell) => String(c ?? "").trim().toLowerCase();
  const headerAt = values.slice(0, 15).findIndex((r) => r.some((c) => /^keywords?$/.test(text(c))));
  if (headerAt < 0) return null;
  const header = values[headerAt]!;
  const keywordCol = header.findIndex((c) => /^keywords?$/.test(text(c)));
  const volumeCol = header.findIndex((c) => !headerDate(c) && /volume|search/.test(text(c)));
  const columns = header.flatMap((c, col) => {
    const date = headerDate(c);
    return date ? [{ col, date }] : [];
  });
  const keys = assignYears(columns.map((c) => c.date), today);
  const body = values.slice(headerAt + 1).filter((r) => text(r[keywordCol]));
  // Two columns can carry the same date; the later filled cell wins. Columns
  // with nothing in them yet are left out.
  const byDate = new Map<string, number[]>();
  columns.forEach((c, i) => {
    if (body.some((r) => position(r[c.col]) !== null)) byDate.set(keys[i]!, [...(byDate.get(keys[i]!) ?? []), c.col]);
  });
  const dates = [...byDate.keys()].sort();
  const rows = body.map((r) => {
    const volume = volumeCol < 0 ? NaN : Number(String(r[volumeCol] ?? "").replace(/,/g, "") || NaN);
    return {
      keyword: String(r[keywordCol]).trim(),
      volume: Number.isFinite(volume) ? volume : null,
      positions: dates.map((d) => byDate.get(d)!.reduce<Position>((found, col) => position(r[col]) ?? found, null)),
    };
  });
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
    total: grid.rows.length,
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

export const locationsOf = (location: string | null) => (location ?? "").split(/\s*(?:,|\/|&|\||;|\band\b)\s*/i).filter(Boolean);
