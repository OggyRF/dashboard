import { describe, expect, it } from "vitest";
import { QUOTES, attendancePercent, clientActions, pingTarget, quoteFor, trend } from "@/lib/home";

const people = { strategistId: "s1", managerId: "m1" };

describe("home page rules", () => {
  it("counts a fall of 15% or more as a dip", () => {
    expect(trend(400, 550)).toBe("dip");
    expect(trend(85, 100)).toBe("dip");
    expect(trend(86, 100)).toBe("down");
    expect(trend(100, 100)).toBe("up");
    expect(trend(0, 0)).toBe("up");
  });
  it("gives actions by role and assignment", () => {
    expect(clientActions({ id: "o", role: "OWNER" }, people, false)).toEqual(["ask", "meet"]);
    expect(clientActions({ id: "s1", role: "STRATEGY" }, people, true)).toEqual(["already", "will", "meet"]);
    expect(clientActions({ id: "s2", role: "STRATEGY" }, people, true)).toEqual(["ping"]);
    expect(clientActions({ id: "s1", role: "STRATEGY" }, people, false)).toEqual([]);
    expect(clientActions({ id: "m1", role: "EXECUTION" }, people, false)).toEqual(["meet"]);
    expect(clientActions({ id: "x", role: "OFFPAGE" }, people, false)).toEqual(["ping"]);
    expect(clientActions({ id: "x", role: "OFFPAGE" }, { strategistId: "s1", managerId: null }, true)).toEqual([]);
    expect(pingTarget("OFFPAGE", people)).toBe("m1");
    expect(pingTarget("STRATEGY", people)).toBe("s1");
  });
  it("gives a different line each day and works out attendance", () => {
    expect(quoteFor("abc", "2026-12-25")).not.toBe(quoteFor("abc", "2026-12-26"));
    expect(quoteFor("abc", "2026-12-25")).not.toBe(quoteFor("abd", "2026-12-25"));
    expect(QUOTES).toHaveLength(30);
    expect(attendancePercent(20, 21)).toBe(95);
    expect(attendancePercent(0, 0)).toBe(100);
  });
});
