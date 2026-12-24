import type { Appointment, Profile } from "./types";

const stamp = (iso: string) => new Date(iso).toISOString().replace(/[-:]|\.\d{3}/g, "");
const esc = (s: string) => s.replace(/[\\;,]/g, "\\$&").replace(/\r?\n/g, "\\n");
/** O formato limita cada linha a 75 bytes; a continuação começa com um espaço. */
function fold(line: string) {
  const out: string[] = [];
  let cur = "";
  for (const ch of line) {
    if (Buffer.byteLength(cur + ch) > 74) { out.push(cur); cur = " "; }
    cur += ch;
  }
  return [...out, cur].join("\r\n");
}

export const ics = (a: Appointment, p: Profile, reminders: number[] = [24]) => [
  "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Hora Marcada//PT-BR", "BEGIN:VEVENT",
  `UID:${a.id}@hora-marcada`, `DTSTAMP:${stamp(new Date().toISOString())}`, `DTSTART:${stamp(a.starts_at)}`, `DTEND:${stamp(a.ends_at)}`,
  `SUMMARY:${esc(`${p.name}: ${a.services.join(", ")}${a.staff ? ` (com ${a.staff})` : ""}`)}`, `LOCATION:${esc(p.address)}`,
  ...reminders.flatMap((h) => ["BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:Lembrete", `TRIGGER:-PT${h}H`, "END:VALARM"]),
  "END:VEVENT", "END:VCALENDAR", "",
].map(fold).join("\r\n");
