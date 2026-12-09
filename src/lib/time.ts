// All timestamps are stored in UTC and shown in India time.
import { istClock } from "@/lib/ist-format";
export const APP_TIME_ZONE = "Asia/Kolkata";
export function formatDateTime(date: Date | string): string {
  const day=new Intl.DateTimeFormat("en-IN",{timeZone:APP_TIME_ZONE,day:"numeric",month:"short",year:"numeric"}).format(new Date(date));
  return day+" · "+istClock(date);
}
