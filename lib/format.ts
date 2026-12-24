export const TZ = "America/Sao_Paulo";
/** "R$ 150"; os centavos só aparecem quando existem: "R$ 49,90". */
export const money = (c: number) => {
  const casas = c % 100 ? 2 : 0;
  return "R$\u00a0" + (c / 100).toLocaleString("pt-BR", { minimumFractionDigits: casas, maximumFractionDigits: casas });
};
export const time = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { timeZone: TZ, hour: "2-digit", minute: "2-digit" });
export const dateLong = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { timeZone: TZ, weekday: "long", day: "2-digit", month: "long" });
export const duration = (min: number) => {
  const h = Math.floor(min / 60), m = min % 60;
  return h === 0 ? `${m} min` : m === 0 ? `${h}h` : `${h}h${String(m).padStart(2, "0")}`;
};
/** AAAA-MM-DD no fuso do salão. */
export const ymd = (d: Date = new Date()) => d.toLocaleDateString("en-CA", { timeZone: TZ });
export const addDays = (day: string, n: number) => {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
export const weekday = (day: string) => new Date(`${day}T12:00:00Z`).getUTCDay();
export const monthStart = (day: string) => `${day.slice(0, 7)}-01`;
export const nextMonth = (day: string) => monthStart(addDays(monthStart(day), 32));
// O Brasil não usa horário de verão desde 2019, então o deslocamento de São Paulo é fixo.
export const toIso = (day: string, hhmm: string) => `${day}T${hhmm}:00-03:00`;
const noon = (day: string) => new Date(`${day}T12:00:00-03:00`);
export const dayLabel = (day: string) => noon(day).toLocaleDateString("pt-BR", { timeZone: TZ, weekday: "short", day: "2-digit", month: "2-digit" });
export const dayFull = (day: string) => noon(day).toLocaleDateString("pt-BR", { timeZone: TZ, weekday: "long", day: "numeric", month: "long" });
export const monthLabel = (day: string) => noon(day).toLocaleDateString("pt-BR", { timeZone: TZ, month: "long", year: "numeric" });

export const phoneLabel = (p: string) => {
  const m = p.replace(/^55(?=\d{10,11}$)/, "").match(/^(\d\d)(\d{4,5})(\d{4})$/);
  return m ? `(${m[1]}) ${m[2]}-${m[3]}` : p;
};
export const whatsapp = (phone: string, text: string) =>
  `https://wa.me/${phone.length <= 11 ? "55" + phone : phone}?text=${encodeURIComponent(text)}`;
export const mapsUrl = (address: string) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;
export const STATUS: Record<string, string> = { confirmed: "Confirmado", completed: "Concluído", no_show: "Falta", cancelled: "Cancelado", pending: "Aguardando sinal" };

const ERRORS: Record<string, string> = {
  salon_unavailable: "Este salão não está recebendo agendamentos pelo site. Fale pelo WhatsApp.",
  slug_taken: "Esse endereço já é de outro salão. Escolha outro.",
  default_salon: "O salão principal não pode ser suspenso nem excluído.",
  confirm_delete: "Para excluir, suspenda o salão e digite o endereço dele exatamente.",
  invite_invalid: "Este convite venceu ou já foi usado. Peça um novo.",
  already_admin: "Esta conta já tem acesso a um painel. Use outro e-mail, ou abra o link em uma janela anônima.",
  slot_unavailable: "Esse horário acabou de ser reservado ou não está mais disponível. Escolha outro.",
  block_conflict: "Há horários marcados nesse intervalo. Confira a lista do dia e remarque ou cancele antes de bloquear.",
  staff_unavailable: "Essa profissional não faz todos os serviços escolhidos.",
  last_staff: "O salão precisa de pelo menos uma profissional atendendo.",
  too_many: "Você já tem o número máximo de agendamentos em aberto. Fale com o salão para marcar outro.",
  too_late: "O prazo para alterar pelo site acabou. Fale com o salão.",
  invalid_services: "Essa combinação de serviços não pode ser agendada.",
  invalid_data: "Confira os dados preenchidos (telefone com DDD).",
  policy_required: "É preciso aceitar a política para confirmar.",
  outside_hours: "Este horário fica fora do expediente. Marque a confirmação de encaixe para salvar mesmo assim.",
  has_future: "Esta cliente ainda tem horários futuros. Cancele-os antes de excluir os dados.",
  duplicate_phone: "Já existe uma cliente com esse telefone.",
  rate_limited: "Muitas tentativas em pouco tempo. Aguarde um pouco ou fale com o salão.",
  robot_check: "Não foi possível confirmar que você não é um robô. Tente novamente.",
  not_configured: "O agendamento online está temporariamente indisponível. Fale com o salão pelo WhatsApp.",
  invalid_code: "Código incorreto ou vencido. Tente o próximo que aparecer no aplicativo.",
  deposit_expired: "O prazo do sinal acabou e o horário foi liberado. Escolha outro ou fale com o salão.",
  not_allowed: "Não foi possível concluir. Fale com o salão.",
};
export const errorCode = (message?: string) => Object.keys(ERRORS).find((k) => message?.includes(k)) ?? "unknown";
export const errorText = (message?: string) => ERRORS[errorCode(message)] ?? "Algo deu errado. Tente novamente.";

/** "1995-12-28" -> "28/12/1995". */
export const brDate = (iso: string) => iso.split("-").reverse().join("/");
/** Coloca as barras enquanto a pessoa digita. */
export const maskDate = (text: string) => {
  const d = text.replace(/\D/g, "").slice(0, 8);
  return [d.slice(0, 2), d.slice(2, 4), d.slice(4)].filter(Boolean).join("/");
};
/** "28/12/1995" -> "1995-12-28"; vazio se a data não existe, é anterior a 1900 ou não passou. */
export const birthdayIso = (text: string, today = ymd()) => {
  const m = text.match(/^(\d\d)\/(\d\d)\/(\d{4})$/);
  if (!m) return "";
  const iso = `${m[3]}-${m[2]}-${m[1]}`, d = new Date(`${iso}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === iso && iso >= "1900-01-01" && iso < today ? iso : "";
};

/** Só números, já formatados como "(11) 98888-7777". Descarta o 55 que o preenchimento automático põe. */
export const maskPhone = (text: string) => {
  let d = text.replace(/\D/g, "");
  if (d.length > 11 && d.startsWith("55")) d = d.slice(2);
  d = d.slice(0, 11);
  if (d.length <= 2) return d && `(${d}`;
  const rest = d.slice(2), cut = rest.length - 4;
  return `(${d.slice(0, 2)}) ${cut > 0 ? `${rest.slice(0, cut)}-${rest.slice(cut)}` : rest}`;
};
