import { addDays, toIso, ymd } from "./format";

/**
 * Qual lembrete enviar agora para um horário, ou null.
 * Entre os que já venceram, o mais próximo do atendimento; senão, o próximo que vence ainda hoje.
 */
export function dueReminder(a: { starts_at: string; created_at: string; reminded: number[] }, hours: number[], now = Date.now()) {
  const start = Date.parse(a.starts_at);
  if (start <= now) return null;
  const endOfToday = Date.parse(toIso(addDays(ymd(new Date(now)), 1), "00:00"));
  const list = hours.map((h) => ({ hours: h, at: start - h * 3_600_000 }))
    // Quem marcou depois da hora do lembrete não precisa dele.
    .filter((r) => r.at > Date.parse(a.created_at) && r.at < endOfToday)
    .sort((x, y) => x.at - y.at);
  const past = list.filter((r) => r.at <= now).at(-1);
  if (past && !a.reminded.includes(past.hours)) return past;
  return list.find((r) => r.at > now && !a.reminded.includes(r.hours)) ?? null;
}
