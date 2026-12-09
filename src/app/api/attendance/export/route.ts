import { type NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/auth/current-user";
import { can } from "@/lib/auth/permissions";
import { isValidMonth, formatMinutes } from "@/lib/dates";
import { AppError } from "@/lib/errors";
import { personMonthCalendar } from "@/services/team-attendance";
import { attendanceWorkbook } from "@/lib/attendance/workbook";
import { cellLabel } from "@/lib/attendance/calendar-style";
function csvCell(value: string | number) {
  const s=String(value);
  return '"'+(/^[=+\-@\t\r]/.test(s)?"'"+s:s).replaceAll('"','""')+'"';
}
export async function GET(request: NextRequest) {
  const user=await getCurrentUser();
  if(!user||!can(user.role,"attendance.viewAll"))return new Response("Not allowed",{status:403});
  const userId=request.nextUrl.searchParams.get("userId")??"";
  const month=request.nextUrl.searchParams.get("month")??"";
  if(!isValidMonth(month))return new Response("Bad month",{status:400});
  try {
    const s=await personMonthCalendar(user,userId,month);
    const includeNotes=request.nextUrl.searchParams.get("notes")==="1";
    const lines:(string|number)[][]=[
      ["Employee","Date","Status","Holiday","Login IST","Logout IST","Break minutes","Break count","Worked minutes","Worked","Approved leave","Half day","Auto-stop","Corrected",...(includeNotes?["Work report"]:[])],
      ...s.row.cells.map(c=>[s.row.name,c.key,cellLabel(c),c.holiday??(c.weeklyOff?"Weekly off":""),c.login??"",c.logout??"",c.breaks,c.breakCount,c.worked,formatMinutes(c.worked),c.approvedLeave?"Yes":"",c.halfDay?"Yes":"",c.autoStopped?"Yes":"",c.corrected?"Yes":"",...(includeNotes?[c.note??""]:[])])
    ];
    const filename="attendance-"+s.row.name.replace(/[^a-z0-9]+/gi,"-").toLowerCase()+"-"+month;
    if(request.nextUrl.searchParams.get("format")==="excel"){
      const summary=[["Metric","Value"],["Employee",s.row.name],["Month",month],["Scheduled working days",s.workingDays],["Present",s.row.totals.present],["Absent",s.row.totals.absent],["Approved leave days",s.row.totals.leave],["Worked",formatMinutes(s.row.totals.worked)],["Breaks",formatMinutes(s.row.totals.breaks)]];
      const body=attendanceWorkbook(summary,lines);
      return new Response(new Uint8Array(body),{headers:{"Content-Type":"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet","Content-Disposition":'attachment; filename="'+filename+'.xlsx"',"Cache-Control":"private, no-store"}});
    }
    return new Response("\uFEFF"+lines.map(r=>r.map(csvCell).join(",")).join("\r\n"),{headers:{"Content-Type":"text/csv; charset=utf-8","Content-Disposition":'attachment; filename="'+filename+'.csv"',"Cache-Control":"private, no-store"}});
  }catch(e){if(e instanceof AppError)return new Response(e.message,{status:e.code==="FORBIDDEN"?403:404});throw e;}
}
