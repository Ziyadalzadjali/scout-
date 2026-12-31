export const TZ = "Asia/Muscat";
const f = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23", weekday: "short" });
export function muscat(d: Date) { const p = Object.fromEntries(f.formatToParts(d).map((x) => [x.type, x.value])); return { day: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}`, weekday: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(p.weekday) }; }
export const dayOf = (d: Date) => muscat(d).day;
export const addDays = (day: string, n: number) => new Date(Date.parse(day + "T00:00:00Z") + n * 864e5).toISOString().slice(0, 10);
/** Start of a Muscat calendar day as a UTC instant (Oman is UTC+4 all year). */
export const startOfDay = (day: string) => new Date(`${day}T00:00:00+04:00`);
