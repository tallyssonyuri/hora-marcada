"use server";
import { createHash } from "node:crypto";
import { after } from "next/server";
import { headers } from "next/headers";
import { z } from "zod";
import { errorCode, ymd } from "@/lib/format";
import { processQueue } from "@/lib/mail";
import { checkCharge } from "@/lib/mercadopago";
import { supabaseServer } from "@/lib/supabase-server";
import { supabaseService } from "@/lib/supabase-service";

type Result = { error?: string };
const TOKEN = z.string().regex(/^[0-9a-f]{64}$/);
const sendMail = () => after(async () => {
  try { await processQueue(supabaseService()); } catch (e) { console.error(e); }
});

async function clientIp() {
  return (await headers()).get("x-forwarded-for")?.split(",")[0].trim() ?? "";
}
const source = (ip: string) => (ip ? createHash("sha256").update(`${process.env.SUPABASE_SECRET_KEY}${ip}`).digest("hex") : "");

/** Cloudflare Turnstile. Sem a chave configurada, valem só os limites por telefone e por origem. */
async function human(token: string, ip: string) {
  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (!secret) return true;
  try {
    const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST", body: new URLSearchParams({ secret, response: token, remoteip: ip }), signal: AbortSignal.timeout(8000),
    });
    return ((await res.json()) as { success: boolean }).success === true;
  } catch { return false; }
}

const Booking = z.object({
  p: z.guid(), ids: z.array(z.guid()).min(1).max(8), start: z.iso.datetime({ offset: true }),
  name: z.string().trim().min(2).max(80), phone: z.string().max(25), email: z.union([z.literal(""), z.email().max(200)]),
  notes: z.string().max(500), token: TOKEN, accept: z.literal(true), captcha: z.string().max(4000), website: z.literal(""),
  birthday: z.iso.date().refine((d) => d >= "1900-01-01" && d < ymd()), promos: z.boolean(), staff: z.guid().optional(),
});

export async function book(input: z.input<typeof Booking>): Promise<Result> {
  const r = Booking.safeParse(input);
  if (!r.success) return { error: "invalid_data" };
  const v = r.data;
  const service = supabaseService();
  if (!service) return { error: "not_configured" };
  const ip = await clientIp();
  if (!(await human(v.captcha, ip))) return { error: "robot_check" };
  const { data: { user } } = await (await supabaseServer()).auth.getUser();
  await service.rpc("expire_deposits");
  const { error } = await service.rpc("book_appointment", {
    p: v.p, ids: v.ids, p_start: v.start, p_name: v.name, p_phone: v.phone, p_email: v.email, p_notes: v.notes,
    p_token: v.token, p_accept: v.accept, p_user: user?.id ?? null, p_source: source(ip), ...(v.staff ? { p_staff: v.staff } : {}),
  });
  if (error) {
    const code = errorCode(error.message);
    if (code === "unknown") console.error("Falha ao reservar:", error.message);
    return { error: code };
  }
  // O horário já está reservado: uma falha aqui não pode desfazer nem esconder isso.
  const { error: extra } = await service.rpc("save_client_marketing", { p_token: v.token, p_birthday: v.birthday, p_optin: v.promos });
  if (extra) console.error("Falha ao guardar o aniversário:", extra.message);
  sendMail();
  return {};
}

/** Foto de inspiração. O caminho vem do banco a partir do link secreto, nunca do navegador. */
export async function saveInspiration(token: string, form: FormData): Promise<Result> {
  const service = supabaseService(), p_token = TOKEN.parse(token);
  if (!service) return { error: "not_configured" };
  const photo = form.get("photo");
  const { data: path, error } = await service.rpc("inspiration_slot", { p_token });
  if (error || !path) return { error: "not_allowed" };
  const bucket = service.storage.from("inspiracoes");
  if (photo === null) {
    const { error: failed } = await service.rpc("set_inspiration", { p_token, p_has: false });
    if (failed) return { error: "not_allowed" };
    await bucket.remove([path as string]);
    return {};
  }
  if (!(photo instanceof Blob) || photo.size > 900_000) return { error: "invalid_data" };
  // Confere o começo do arquivo: precisa ser mesmo um JPEG.
  const head = new Uint8Array(await photo.slice(0, 3).arrayBuffer());
  if (head[0] !== 0xff || head[1] !== 0xd8 || head[2] !== 0xff) return { error: "invalid_data" };
  const { error: upload } = await bucket.upload(path as string, photo, { contentType: "image/jpeg", upsert: true });
  if (upload) { console.error("Falha ao guardar a foto:", upload.message); return { error: "unknown" }; }
  const { error: failed } = await service.rpc("set_inspiration", { p_token, p_has: true });
  return failed ? { error: "not_allowed" } : {};
}

/** A cliente avisa que pagou o sinal: o prazo para de contar até a profissional conferir. */
export async function claimDeposit(token: string): Promise<Result> {
  const { error } = await (await supabaseServer()).rpc("claim_deposit", { p_token: TOKEN.parse(token) });
  return error ? { error: errorCode(error.message) } : {};
}

/** A página pergunta enquanto a cliente paga: cobre o caso de o aviso automático atrasar. */
export async function checkPayment(token: string): Promise<{ paid: boolean }> {
  try {
    const result = await checkCharge(TOKEN.parse(token));
    if (result === "confirmed") sendMail();
    return { paid: result === "confirmed" || result === "already" || result === "none" };
  } catch (e) {
    console.error(e);
    return { paid: false };
  }
}

export async function cancel(token: string, reason: string): Promise<Result> {
  const { error } = await (await supabaseServer()).rpc("cancel_appointment", { p_token: TOKEN.parse(token), p_reason: String(reason).slice(0, 300) });
  if (error) return { error: errorCode(error.message) };
  sendMail();
  return {};
}

export async function reschedule(token: string, start: string, staff?: string): Promise<Result> {
  const { error } = await (await supabaseServer()).rpc("reschedule_appointment",
    { p_token: TOKEN.parse(token), p_start: start, ...(staff ? { p_staff: z.guid().parse(staff) } : {}) });
  if (error) return { error: errorCode(error.message) };
  sendMail();
  return {};
}

/** A resposta é a mesma exista ou não o e-mail, para não revelar quem é cliente. */
export async function recover(_: unknown, form: FormData): Promise<{ done?: boolean; error?: string }> {
  const email = z.email().max(200).safeParse(String(form.get("email") ?? "").trim());
  if (!email.success) return { error: "Informe um e-mail válido." };
  const service = supabaseService();
  if (service) {
    const { error } = await service.rpc("recover_links", { p_email: email.data, p_source: source(await clientIp()) });
    if (error && !error.message.includes("rate_limited")) console.error("Falha ao recuperar links:", error.message);
    sendMail();
  }
  return { done: true };
}
