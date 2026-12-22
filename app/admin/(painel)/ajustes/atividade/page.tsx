import BackLink from "@/components/BackLink";
import { TZ } from "@/lib/format";
import { requireAdmin } from "@/lib/supabase-server";

const when = (iso: string) => new Date(iso).toLocaleString("pt-BR", { timeZone: TZ, day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const MAIL: Record<string, string> = { confirmed: "Confirmação", changed: "Remarcação", cancelled: "Cancelamento", link: "Link novo", daily_agenda: "Agenda do dia" };
const MAIL_STATUS: Record<string, string> = { pending: "Na fila", sending: "Enviando", sent: "Enviado", failed: "Não enviado", expired: "Descartado" };
const ENTITY: Record<string, string> = { services: "Serviço", professionals: "Dados e regras do salão", working_hours: "Expediente", schedule_exceptions: "Folga ou data especial" };
const ACTION: Record<string, string> = { INSERT: "incluído", UPDATE: "alterado", DELETE: "removido" };
type Log = { id: number; entity: string; action: string; actor: string | null; at: string; before: Record<string, string> | null; after: Record<string, string> | null };

function describe(l: Log) {
  const x = l.after ?? l.before;
  if (l.entity !== "appointments") return `${ENTITY[l.entity] ?? l.entity}${l.entity === "services" && x ? ` ${x.name}` : ""}: ${ACTION[l.action]}`;
  if (!x) return "Horário de cliente removida";
  const who = x.kind === "block" ? "Bloqueio" : x.contact_name;
  if (l.action === "INSERT") return `${who}: marcado para ${when(x.starts_at)}`;
  if (l.before?.status !== x.status) return `${who}: ${({ cancelled: "cancelado", completed: "concluído", no_show: "marcado como falta", confirmed: "reaberto" } as Record<string, string>)[x.status]}`;
  return l.before?.starts_at !== x.starts_at ? `${who}: de ${when(l.before!.starts_at)} para ${when(x.starts_at)}` : `${who}: dados alterados`;
}

export default async function Page() {
  const { db, user } = await requireAdmin();
  const [mails, logs] = await Promise.all([
    db.from("notifications").select("id, type, audience, status, last_error, created_at").order("created_at", { ascending: false }).limit(30),
    db.from("audit_log").select("id, entity, action, actor, at, before, after").order("at", { ascending: false }).limit(50),
  ]);
  if (mails.error || logs.error) throw new Error("Falha ao carregar a atividade");
  const configured = !!(process.env.RESEND_API_KEY && process.env.MAIL_FROM && process.env.SUPABASE_SECRET_KEY);
  return (
    <>
      <BackLink href="/admin/ajustes" label="Ajustes" />
      <h1>Atividade</h1>
      <h2 className="mt-8">E-mails</h2>
      {!configured && <p className="erro mt-3">O envio de e-mails ainda não está configurado. As reservas funcionam, mas ninguém recebe aviso.</p>}
      {mails.data.length === 0 ? <p className="dica mt-2">Nenhum e-mail ainda.</p> : (
        <ul className="mt-3 divide-y divide-linha border-y border-linha text-sm">{mails.data.map((m) => (
          <li key={m.id} className="flex justify-between gap-4 py-2.5"><span>{MAIL[m.type]} para {m.audience === "client" ? "a cliente" : "você"}<span className="dica block">{when(m.created_at)}</span></span>
            <span className={m.status === "failed" ? "text-perigo" : m.status === "sent" ? "text-sucesso" : "text-taupe"}>{MAIL_STATUS[m.status]}</span></li>))}</ul>)}
      <h2 className="mt-10">Alterações</h2>
      <ul className="mt-3 divide-y divide-linha border-y border-linha text-sm">{(logs.data as Log[]).map((l) => (
        <li key={l.id} className="py-2.5">{describe(l)}<span className="dica block">{when(l.at)} · {l.actor === user.id ? "você" : "pelo site"}</span></li>))}</ul>
    </>
  );
}
