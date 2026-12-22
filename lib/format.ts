export const TZ = "America/Sao_Paulo";
export const money = (c: number) => (c / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
export const time = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { timeZone: TZ, hour: "2-digit", minute: "2-digit" });
export const dateLong = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { timeZone: TZ, weekday: "long", day: "2-digit", month: "long" });
/** AAAA-MM-DD no fuso do salão. */
export const ymd = (d: Date = new Date()) => d.toLocaleDateString("en-CA", { timeZone: TZ });
export const addDays = (day: string, n: number) => {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
// O Brasil não usa horário de verão desde 2019, então o deslocamento de São Paulo é fixo.
export const toIso = (day: string, hhmm: string) => `${day}T${hhmm}:00-03:00`;
export const dayLabel = (day: string) =>
  new Date(`${day}T12:00:00-03:00`).toLocaleDateString("pt-BR", { timeZone: TZ, weekday: "short", day: "2-digit", month: "2-digit" });
export const whatsapp = (phone: string, text: string) =>
  `https://wa.me/${phone.length <= 11 ? "55" + phone : phone}?text=${encodeURIComponent(text)}`;
export const STATUS: Record<string, string> = { confirmed: "Confirmado", completed: "Concluído", no_show: "Falta", cancelled: "Cancelado" };

const ERRORS: Record<string, string> = {
  slot_unavailable: "Esse horário não está mais disponível. Escolha outro.",
  too_many: "Você já tem o número máximo de agendamentos em aberto.",
  too_late: "O prazo para alterar pelo site acabou. Fale com o salão.",
  invalid_services: "Essa combinação de serviços não pode ser agendada.",
  invalid_data: "Confira os dados preenchidos (telefone com DDD).",
  policy_required: "É preciso aceitar a política para confirmar.",
  not_allowed: "Não foi possível concluir. Fale com o salão.",
};
export const errorText = (message?: string) =>
  Object.entries(ERRORS).find(([k]) => message?.includes(k))?.[1] ?? "Algo deu errado. Tente novamente.";
