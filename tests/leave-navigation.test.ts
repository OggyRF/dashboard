import { describe,expect,it } from "vitest";
import { NAV_ITEMS,canSee,navItem } from "@/lib/nav";
describe("consolidated leave navigation",()=>{
  it("shows attendance to all existing roles and preserves the owner leave badge",()=>{
    expect(NAV_ITEMS.some(item=>item.href==="/leave")).toBe(false);
    const attendance=navItem("/attendance");
    expect(attendance.badge).toBe("leave");
    for(const role of ["OWNER","STRATEGY","EXECUTION","OFFPAGE"] as const)expect(canSee(role,attendance)).toBe(true);
  });
});
