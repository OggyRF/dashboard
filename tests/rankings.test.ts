import { describe, expect, it } from "vitest";
import { forLocation, locationsOf, movement, parseCsv, parseSerpTab, passes, parseSheetLink, summarize } from "@/lib/rankings";

const serial = (day: string) => (Date.parse(day) - Date.UTC(1899, 11, 30)) / 86_400_000;

describe("reading a SERP tab", () => {
  it("reads irregular and typed dates, fixes wrong years and ignores the repeated keyword column", () => {
    const grid = parseSerpTab(
      [
        [],
        // The February column was typed with last year's date.
        ["Category", "Keyword", "Seach Volume", "SERP 21 Dec", serial("2026-01-01"), serial("2025-02-10"), "31 - April", "30 Septemberr", "Keyword", "Avg. monthly searches"],
        ["A", "silver ring", "1,300", "4", 3, "NA", 8, 2, "silver ring", 390],
        ["", "", "", "", "", "", "", "", "", ""],
        ["A", "toe ring", 40, "-", 5, 6, "", 9, "toe ring", 10],
      ],
      "2026-10-20",
    )!;
    expect(grid.dates).toEqual(["2025-12-21", "2026-01-01", "2026-02-10", "2026-04-30", "2026-09-30"]);
    expect(grid.rows).toEqual([
      { keyword: "silver ring", volume: 1300, positions: [4, 3, 0, 8, 2] },
      { keyword: "toe ring", volume: 40, positions: [0, 5, 6, null, 9] },
    ]);
    expect(summarize(grid, 2)).toMatchObject({ total: 2, declined: 2, average: 6, spread: [0, 1, 0, 0, 1] });
  });

  it("leaves out columns not filled yet and refuses a tab with no Keyword column", () => {
    const grid = parseSerpTab([["Keyword", "1 June", "10 June"], ["a", 2, ""]], "2026-06-12")!;
    expect(grid.dates).toEqual(["2026-06-01"]);
    expect(parseSerpTab([["Name", "1 June"]], "2026-06-12")).toBeNull();
  });

  it("scores movement, reads tab links and splits locations", () => {
    expect(movement(4, 2)).toBe(2);
    expect(movement(4, 0)).toBe(-97);
    expect(movement(null, 3)).toBeNull();
    expect(parseSheetLink("https://docs.google.com/spreadsheets/d/abcdefghijklmnopqrstuvwxyz/edit?gid=12#gid=12")).toEqual({ id: "abcdefghijklmnopqrstuvwxyz", gid: 12 });
    expect(parseSheetLink("https://docs.google.com/spreadsheets/d/abcdefghijklmnopqrstuvwxyz/edit")).toBeNull();
    expect(locationsOf("Dubai, Abu Dhabi and London")).toEqual(["Dubai", "Abu Dhabi", "London"]);
  });
});

describe("a sheet with a column per city", () => {
  const values = parseCsv(
    'Keyword,Searches/mo,mumbai 26 Oct,pune 26 Oct,"mumbai\n28 NOV",pune 30 Nov,"mumbai\n7 Dce",pune 7 dec,mumbai 18 Dce,pune 7 dec\r\n"care, at home","1,900",NA,4,7,22,5,24,3,20',
  );
  const grid = parseSerpTab(values, "2026-12-25")!;

  it("keeps each city's own dates and fixes a repeated one", () => {
    expect(grid.locations!.map((l) => l.name)).toEqual(["Mumbai", "Pune"]);
    expect(forLocation(grid, "Mumbai").dates).toEqual(["2026-10-26", "2026-11-28", "2026-12-07", "2026-12-18"]);
    expect(forLocation(grid, "Pune")).toEqual({
      dates: ["2026-10-26", "2026-11-30", "2026-12-07", "2026-12-18"],
      rows: [{ keyword: "care, at home", location: "Pune", volume: 1900, positions: [4, 22, 24, 20] }],
    });
  });

  it("counts a keyword once across cities", () => {
    expect(summarize(grid, 3)).toMatchObject({ total: 1, improved: 2, top3: 1 });
  });
});

describe("sheet columns used as filters", () => {
  it("reads category and intent, carries a category down, and reads month-first dates", () => {
    const grid = parseSerpTab(
      [["CITY"], ["Category", "Keyword", "Keyword Classification", "Oct 31", "7 Dec"], ["Rings", "toe ring", "Buying", "4", "NA"], ["", "nose ring", "", "NA", "6"]],
      "2026-12-25",
    )!;
    expect(grid.dates).toEqual(["2026-10-31", "2026-12-07"]);
    expect(grid.rows.map((r) => r.tags)).toEqual([{ Category: "Rings", Intent: "Buying" }, { Category: "Rings", Intent: "" }]);
    expect(grid.rows.map((r) => [passes("Lost", ...(r.positions as [number, number])), passes("New", ...(r.positions as [number, number]))])).toEqual([[true, false], [false, true]]);
  });
});
