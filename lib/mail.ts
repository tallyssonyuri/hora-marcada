import type { SupabaseClient } from "@supabase/supabase-js";
import { dateLong, mapsUrl, money, phoneLabel, time, whatsapp, ymd } from "./format";
import type { Appointment } from "./types";

type MailAppointment = Appointment & { phone: string | null; cancel_reason?: string };
export type Notification = {
  id: string; type: "confirmed" | "changed" | "cancelled" | "link" | "daily_agenda"; audience: "client" | "professional";
  recipient: string; token: string | null;
  salon: { name: string; phone: string; address: string; policy_text: string; reply_to: string };
  appointment: MailAppointment | null; agenda: MailAppointment[] | null;
};

// O endereço vem da configuração, nunca do pedido: assim ninguém falsifica o link do e-mail.
export const siteUrl = () => (process.env.NEXT_PUBLIC_SITE_URL
  || (process.env.VERCEL_PROJECT_PRODUCTION_URL && `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`)
  || "http://localhost:3000").replace(/\/$/, "");

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const oneLine = (s: string) => s.replace(/[\r\n]+/g, " ").trim();
const button = (href: string, label: string) =>
  `<a href="${esc(href)}" style="display:inline-block;margin:0 8px 8px 0;padding:12px 22px;border-radius:999px;background:#1c1814;color:#ffffff;text-decoration:none;font-weight:600;font-size:14px">${esc(label)}</a>`;
const row = (label: string, value: string) =>
  `<tr><td style="padding:6px 16px 6px 0;color:#75624a;font-size:13px;vertical-align:top">${esc(label)}</td><td style="padding:6px 0;font-size:15px">${esc(value)}</td></tr>`;

const TITLES = {
  client: { confirmed: "Horário confirmado", changed: "Seu horário mudou", cancelled: "Horário cancelado", link: "Seu link de agendamento" },
  professional: { confirmed: "Novo agendamento", changed: "Agendamento remarcado", cancelled: "Agendamento cancelado", link: "" },
};

export function render(n: Notification): { subject: string; html: string; text: string } {
  const { salon } = n;
  let title: string, body: string, subject: string;

  if (n.type === "daily_agenda") {
    const list = n.agenda ?? [];
    title = "Agenda de hoje";
    subject = `Agenda de hoje: ${list.length} ${list.length === 1 ? "atendimento" : "atendimentos"}`;
    body = list.length === 0 ? "<p>Nenhum atendimento marcado para hoje.</p>" : `<table role="presentation">${list.map((a) =>
      row(`${time(a.starts_at)} às ${time(a.ends_at)}`, `${a.name} · ${phoneLabel(a.phone ?? "")} · ${a.services.join(", ")}`)).join("")}</table>`;
    body += `<p>Guarde este e-mail: ele serve de cópia se o painel ficar fora do ar.</p><p>${button(`${siteUrl()}/admin`, "Abrir o painel")}</p>`;
  } else {
    const a = n.appointment!;
    const when = `${dateLong(a.starts_at)}, às ${time(a.starts_at)}`;
    const client = n.audience === "client";
    const deposit = a.status === "confirmed" ? a.deposit : null;
    title = deposit ? (client ? "Falta o sinal para confirmar" : "Novo agendamento aguardando sinal") : TITLES[n.audience][n.type];
    subject = client ? `${title}: ${when}` : `${title}: ${a.name}, ${when}`;
    const cancelled = n.type === "cancelled";
    const links = client
      ? [n.token && !cancelled && button(`${siteUrl()}/agendamento/${n.token}`, "Ver, remarcar ou cancelar"),
         !cancelled && salon.address && button(mapsUrl(salon.address), "Como chegar"),
         cancelled && button(`${siteUrl()}${a.salon?.path ?? ""}/agendar`, "Escolher outro horário"),
         button(whatsapp(salon.phone, `Olá! Sobre meu horário de ${when}.`), "WhatsApp")]
      : [button(`${siteUrl()}/admin/agenda?d=${ymd(new Date(a.starts_at))}`, "Abrir a agenda")];
    body = (client ? `<p>Olá, ${esc(a.name)}!</p>` : "") + `<table role="presentation">`
      + row("Quando", when) + (client ? "" : row("Cliente", `${a.name} · ${phoneLabel(a.phone ?? "")}`))
      + row("Serviços", a.services.join(", ")) + (a.staff ? row("Profissional", a.staff) : "") + row("Valor", money(a.total_cents))
      + (deposit && client ? row("Sinal", `${money(deposit.cents)} por Pix até ${time(deposit.due)}`) + (deposit.pix_key ? row("Chave Pix", deposit.pix_key) : "") : "")
      + (client && salon.address ? row("Onde", salon.address) : "") + (a.notes && !client ? row("Observações", a.notes) : "")
      + (cancelled && a.cancel_reason ? row("Motivo", a.cancel_reason) : "") + `</table><p>${links.filter(Boolean).join("")}</p>`
      + (client && !cancelled && salon.policy_text ? `<p style="color:#75624a;font-size:13px">${esc(salon.policy_text)}</p>` : "");
  }

  const html = `<!doctype html><html lang="pt-BR"><body style="margin:0;background:#f0ede8;padding:24px;font-family:Roboto,Arial,sans-serif;color:#1c1814;line-height:1.5">
<div style="max-width:520px;margin:0 auto;background:#ffffff;border-radius:16px;padding:32px">
<p style="margin:0 0 20px;font-family:Cinzel,Georgia,serif;letter-spacing:2px;font-size:14px;color:#75624a">${esc(salon.name)}</p>
<h1 style="margin:0 0 16px;font-family:Cinzel,Georgia,serif;font-weight:500;font-size:24px">${esc(title)}</h1>${body}</div></body></html>`;
  const text = html.replace(/<h1/g, "\n<h1").replace(/<a href="([^"]*)"[^>]*>([^<]*)<\/a>/g, "\n$2: $1\n").replace(/<\/(p|tr|h1)>/g, "\n").replace(/<\/td>/g, " ")
    .replace(/<[^>]+>/g, "").replace(/&#(\d+);/g, (_, c) => String.fromCharCode(+c)).replace(/\n{3,}/g, "\n\n").trim();
  return { subject: oneLine(subject), html, text };
}

/** Envia o que está na fila. Sem Resend configurado, nada é retirado dela. */
export async function processQueue(db: SupabaseClient | null) {
  const key = process.env.RESEND_API_KEY, from = process.env.MAIL_FROM;
  if (!db || !key || !from) return { sent: 0, failed: 0, configured: false };
  const { data, error } = await db.rpc("claim_notifications", { p_limit: 20 });
  if (error) throw new Error(`Falha ao ler a fila de e-mails: ${error.message}`);
  let sent = 0, failed = 0;
  for (const n of data as Notification[]) {
    let problem = "";
    try {
      const mail = render(n);
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST", signal: AbortSignal.timeout(10_000),
        // A chave de idempotência evita e-mail repetido se a resposta se perder.
        headers: { authorization: `Bearer ${key}`, "content-type": "application/json", "idempotency-key": n.id },
        body: JSON.stringify({ from: `"${oneLine(n.salon.name).replace(/["\\<>]/g, "")}" <${from}>`, to: [n.recipient],
          ...(n.audience === "client" && n.salon.reply_to ? { reply_to: n.salon.reply_to } : {}), ...mail }),
      });
      if (!res.ok) problem = `HTTP ${res.status}`;
    } catch (e) {
      problem = e instanceof Error ? e.name : "erro";
    }
    if (problem) { failed++; console.error(`E-mail ${n.id} (${n.type}) não enviado: ${problem}`); } else sent++;
    await db.rpc("finish_notification", { p_id: n.id, p_ok: !problem, p_error: problem });
  }
  return { sent, failed, configured: true };
}
