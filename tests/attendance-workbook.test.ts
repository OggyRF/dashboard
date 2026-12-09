import { describe,it,expect } from "vitest";
import { attendanceWorkbook } from "@/lib/attendance/workbook";
import { crc32 } from "node:zlib";
describe("attendance workbook",()=>{
  it("contains valid stored zip entries with escaped literal spreadsheet text",()=>{
    const zip=attendanceWorkbook([["Metric","Value"],["Worked",480]],[["Employee","Note"],["A & B","=1+1 <done>"]]);
    let offset=0;const files=new Map<string,string>();
    while(zip.readUInt32LE(offset)===0x04034b50){
      const crc=zip.readUInt32LE(offset+14),size=zip.readUInt32LE(offset+18),nameLength=zip.readUInt16LE(offset+26),extra=zip.readUInt16LE(offset+28);
      const name=zip.subarray(offset+30,offset+30+nameLength).toString();const start=offset+30+nameLength+extra;const data=zip.subarray(start,start+size);
      expect(crc32(data)).toBe(crc);files.set(name,data.toString());offset=start+size;
    }
    expect(zip.readUInt32LE(offset)).toBe(0x02014b50);
    expect(files.get("xl/worksheets/sheet2.xml")).toContain("A &amp; B");
    expect(files.get("xl/worksheets/sheet2.xml")).toContain("=1+1 &lt;done&gt;");
    expect(files.get("xl/worksheets/sheet2.xml")).not.toContain("<f>");
    expect(files.get("xl/worksheets/sheet1.xml")).toContain("<v>480</v>");
  });
});
