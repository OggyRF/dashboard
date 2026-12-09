// India-time labels built by hand, so the server and every browser print
// exactly the same text (built-in date formatting differs between them).
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function ist(date: Date | string) {
  return new Date(new Date(date).getTime() + IST_OFFSET_MS);
}

// "4:05 PM" (optional seconds for the live clock)
export function istClock(date: Date | string, seconds = false) {
  const d = ist(date);
  const h = d.getUTCHours();
  const hour = h % 12 || 12;
  return `${hour}:${String(d.getUTCMinutes()).padStart(2, "0")}${seconds?":"+String(d.getUTCSeconds()).padStart(2,"0"):""} ${h < 12 ? "AM" : "PM"}`;
}

// "Tuesday, 6 Oct"
export function istDayLabel(date: Date | string) {
  const d = ist(date);
  return `${WEEKDAYS[d.getUTCDay()]}, ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
}

// "6 Oct, 4:05 PM"
export function istShortDateTime(date: Date | string) {
  const d = ist(date);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}, ${istClock(date)}`;
}

// Convert the visible 12-hour correction controls to the server's unchanged HH:mm contract.
export function to24Hour(hour:string,minute:string,period:"AM"|"PM"):string {
  const h=Number(hour),m=Number(minute);
  if(!/^\d{1,2}$/.test(hour)||!/^\d{1,2}$/.test(minute)||h<1||h>12||m<0||m>59)return "";
  return String(h%12+(period==="PM"?12:0)).padStart(2,"0")+":"+String(m).padStart(2,"0");
}
