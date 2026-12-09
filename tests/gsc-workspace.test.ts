import { describe,it,expect } from "vitest";
import { resolveWindow,aggregate,classify,fullMonth,validDate,literalMatch } from "@/lib/gsc-workspace";
import { RANGES } from "@/services/gsc";
describe("GSC workspace",()=>{
  const earliest="2025-07-01",latest="2026-12-06";
  it("compares presets by equal duration",()=>{
    const x=resolveWindow({range:"28d"},earliest,latest,RANGES);
    expect(x.current).toEqual({start:"2026-11-09",end:"2026-12-06"});
    expect(x.previous).toEqual({start:"2026-10-12",end:"2026-11-08"});
  });
  it("compares partial calendar months to matching elapsed days",()=>{
    expect(resolveWindow({month:"2026-12"},earliest,latest,RANGES).previous).toEqual({start:"2026-11-01",end:"2026-11-06"});
    expect(resolveWindow({month:"2026-11"},earliest,latest,RANGES).previous).toEqual({start:"2026-10-01",end:"2026-10-31"});
  });
  it("supports custom and year-over-year ranges without inventing historical data",()=>{
    const x=resolveWindow({from:"2026-11-10",to:"2026-11-20",compare:"year"},earliest,latest,RANGES);
    expect(x.previous).toEqual({start:"2025-11-10",end:"2025-11-20"});
    expect(resolveWindow({range:"16m",compare:"year"},earliest,latest,RANGES).previous).toBeNull();
    expect(validDate("2026-02-30")).toBe(false);
    expect(fullMonth(x.current)).toBeNull();
  });
  it("weights positions by impressions and does not execute custom regex locally",()=>{
    expect(aggregate([{clicks:1,impressions:10,position:1},{clicks:9,impressions:90,position:11}])).toEqual({clicks:10,impressions:100,ctr:.1,position:10});
    expect(classify("what is nursing")).toBe("Informational");
    expect(literalMatch("nursing","includingRegex","(a+)+$")).toBe(false);
  });
});
