import { describe, expect, it } from "vitest";
import { locationsOf, movement, parseSerpTab, parseSheetLink, summarize } from "@/lib/rankings";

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
