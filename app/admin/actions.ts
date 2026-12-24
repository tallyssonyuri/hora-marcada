"use server";
import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { z } from "zod";
import { FRAMES } from "@/lib/frames";
import { PERMISSIONS } from "@/lib/permissions";
import { THEMES } from "@/lib/themes";
import { errorText, toIso, ymd } from "@/lib/format";
import { processQueue, siteUrl } from "@/lib/mail";
import { team } from "@/lib/team";
import { paymentAccount } from "@/lib/mercadopago";
import { salonPath } from "@/lib/salon";
import { seal, secretsReady } from "@/lib/secrets";
import { parseClients } from "@/lib/import";
import { publicProfile, requireAdmin, supabaseServer } from "@/lib/supabase-server";
import { supabaseService } from "@/lib/supabase-service";

const uuid = z.guid();
const day = z.iso.date();
const hhmm = z.string().regex(/^\d\d:\d\d$/);
const int = (min: number, max: number) => z.coerce.number().int().min(min).max(max);
const text = (max: number) => z.string().trim().max(max);

const sendMail = () => after(async () => {
  try { await processQueue(supabaseService()); } catch (e) { console.error(e); }
});

/** Volta para a página informada mostrando o erro. */
function back(path: string, message?: string): never {
  redirect(`${path}${path.includes("?") ? "&" : "?"}erro=${encodeURIComponent(errorText(message))}`);
}
const safePath = (v: FormDataEntryValue | null) => (typeof v === "string" && /^\/admin(?![^/?])/.test(v) ? v : "/admin");

function parse<T>(schema: z.ZodType<T>, form: FormData, path: string, extra: object = {}): T {
  const r = schema.safeParse({ ...Object.fromEntries(form), ...extra });
  if (!r.success) back(path, "invalid_data");
  return r.data;
}

export async function login(form: FormData) {
  const db = await supabaseServer();
  const { error } = await db.auth.signInWithPassword({
    email: String(form.get("email")), password: String(form.get("password")),
  });
  redirect(error ? "/admin/login?erro=credenciais" : "/admin");
}

export async function logout() {
  const base = salonPath(await publicProfile());
  await (await supabaseServer()).auth.signOut();
  redirect(base ? `${base}/admin` : "/admin/login");
}

/** Conta do Mercado Pago da profissional. Vai cifrada para o banco e nunca volta para o navegador. */
export async function savePayment(form: FormData) {
  const { pid } = await requireAdmin();
  const path = "/admin/ajustes#sinal";
  const v = parse(z.object({ token: text(300), secret: text(300) }), form, "/admin/ajustes");
  const service = supabaseService();
  if (!service || !secretsReady()) back(path, "not_configured");
  const { error } = await service.rpc("save_salon_payment", { p: pid, p_token: seal(v.token), p_secret: seal(v.secret) });
  if (error) back("/admin/ajustes", error.message);
  redirect("/admin/ajustes?ok=1");
}

export async function verifyMfa(_: unknown, form: FormData): Promise<{ error?: string }> {
  const db = await supabaseServer();
  const { data } = await db.auth.mfa.listFactors();
  const factor = data?.totp[0];
  if (!factor) redirect("/admin/login");
  const { error } = await db.auth.mfa.challengeAndVerify({ factorId: factor.id, code: String(form.get("code")).replace(/\D/g, "") });
  if (error) return { error: errorText("invalid_code") };
  redirect("/admin");
}

export async function setStatus(form: FormData) {
  const { db } = await requireAdmin();
  const path = safePath(form.get("back"));
  const v = parse(z.object({ id: uuid, status: z.enum(["completed", "no_show", "cancelled", "confirmed"]), reason: text(300).optional() }), form, path);
  const { data: row } = await db.from("appointments").select("block_group").eq("id", v.id).maybeSingle();
  const change = db.from("appointments").update({ status: v.status, ...(v.status === "cancelled" ? { cancel_reason: v.reason ?? "" } : {}) });
  const { error } = await (row?.block_group ? change.eq("block_group", row.block_group) : change.eq("id", v.id));
  if (error) back(path, error.code === "23P01" ? "slot_unavailable" : error.message);
  if (v.status === "cancelled") sendMail();
  revalidatePath("/admin", "layout");
}

export async function confirmDeposit(form: FormData) {
  const { db } = await requireAdmin();
  const path = safePath(form.get("back"));
  const v = parse(z.object({ id: uuid }), form, path);
  const { error } = await db.rpc("admin_confirm_deposit", { p_id: v.id });
  if (error) back(path, error.message);
  sendMail();
  revalidatePath("/admin", "layout");
}

export type BookingValues = { name: string; phone: string; email: string; notes: string; date: string; time: string; ids: string[]; staff?: string };
export type BookingState = { error?: string; outside?: boolean; values: BookingValues };

export async function saveBooking(_: BookingState, form: FormData): Promise<BookingState> {
  const { db, pid } = await requireAdmin();
  const get = (k: string) => String(form.get(k) ?? "");
  const values = { name: get("name"), phone: get("phone"), email: get("email"), notes: get("notes"), date: get("date"), time: get("time"), ids: form.getAll("ids").map(String), staff: get("staff") };
  const r = z.object({ date: day, time: hhmm, name: text(80).min(2), phone: text(25), email: z.union([z.literal(""), z.email()]), notes: text(500), ids: z.array(uuid).min(1).max(8) }).safeParse(values);
  if (!r.success) return { values, error: values.ids.length === 0 ? "Escolha pelo menos um serviço." : errorText("invalid_data") };
  const v = r.data;
  const { error } = await db.rpc("admin_save_booking", {
    p: pid, p_id: get("id") || null, ids: v.ids, p_start: toIso(v.date, v.time), p_name: v.name, p_phone: v.phone,
    p_email: v.email, p_notes: v.notes, p_force: form.has("force"), ...(get("staff") ? { p_staff: uuid.parse(get("staff")) } : {}),
  });
  if (error) return { values, error: errorText(error.message), outside: error.message.includes("outside_hours") };
  sendMail();
  redirect(`/admin/agenda?d=${v.date}`);
}

export async function saveStaff(form: FormData) {
  const { db, pid } = await requireAdmin();
  const path = "/admin/ajustes/equipe";
  const v = parse(z.object({ id: z.union([uuid, z.literal("")]).default(""), name: text(80).min(2), photo_url: image, position: int(0, 999), services: z.array(uuid).max(200) }),
    form, path, { services: form.getAll("services") });
  const { error } = await db.rpc("admin_save_staff", { p: pid, p_id: v.id || null, p_name: v.name, p_photo: v.photo_url,
    p_active: form.has("active"), p_position: v.position, p_services: v.services });
  if (error) back(path, error.message);
  redirect(`${path}?ok=1`);
}

export async function createBlock(form: FormData) {
  const { db, pid } = await requireAdmin();
  const v = parse(z.object({ date: day, from: hhmm, to: hhmm, reason: text(100), staff: z.union([uuid, z.literal("")]).default("") }), form, "/admin/agenda");
  const { error } = await db.rpc("admin_block", {
    p: pid, p_start: toIso(v.date, v.from), p_end: toIso(v.date, v.to), p_reason: v.reason, ...(v.staff ? { p_staff: v.staff } : {}),
  });
  if (error) back(`/admin/agenda?d=${v.date}`, error.message.includes("slot_unavailable") ? "block_conflict" : error.message);
  redirect(`/admin/agenda?d=${v.date}`);
}

/** Bloqueia só os espaços livres do resto do dia: as clientes já marcadas continuam na agenda. */
export async function blockRest() {
  const { db, pid } = await requireAdmin();
  const today = ymd(), end = new Date(toIso(today, "23:59")).getTime();
  const staff = (await team(db, pid)).filter((s) => s.active);
  const { data, error } = await db.from("appointments").select("staff_id, busy").eq("professional_id", pid).neq("status", "cancelled")
    .gte("ends_at", new Date().toISOString()).lt("starts_at", new Date(end).toISOString()).order("starts_at");
  if (error) back("/admin", error.message);
  for (const person of staff) {
    let from = Math.ceil(Date.now() / 60_000) * 60_000;
    const gaps: [number, number][] = [];
    for (const { busy } of data!.filter((x) => x.staff_id === person.id)) {
      const [a, b] = (busy as string).slice(1, -1).split(",").map((x) => new Date(x.replaceAll('"', "").replace(" ", "T").replace(/([+-]\d\d)$/, "$1:00")).getTime());
      if (a > from) gaps.push([from, a]);
      from = Math.max(from, b);
    }
    if (from < end) gaps.push([from, end]);
    for (const [a, b] of gaps) {
      const { error } = await db.rpc("admin_block", { p: pid, p_start: new Date(a).toISOString(), p_end: new Date(b).toISOString(), p_reason: "Resto do dia", p_staff: person.id });
      if (error) back("/admin", error.message);
    }
  }
  redirect("/admin?ok=bloqueado");
}

export async function saveService(form: FormData) {
  const { db, pid } = await requireAdmin();
  const v = parse(z.object({
    name: text(80).min(1), description: text(500),
    price: z.coerce.number().min(0).max(100000),
    duration_minutes: int(5, 600), prep_minutes: int(0, 120), cleanup_minutes: int(0, 120), margin_minutes: int(0, 120),
    image_url: z.union([z.literal(""), z.url({ protocol: /^https$/ })]), position: int(0, 999),
    days: z.array(int(0, 6)).min(1),
  }), form, "/admin/servicos", { days: form.getAll("days") });
  const { price, days, ...rest } = v;
  const row = {
    ...rest, professional_id: pid, price_cents: Math.round(price * 100), allowed_weekdays: days,
    is_addon: form.has("is_addon"), active: form.has("active"),
  };
  const id = String(form.get("id") ?? "");
  const { data, error } = await (id ? db.from("services").update(row).eq("id", id) : db.from("services").insert(row)).select("id").single();
  if (error) back("/admin/servicos", error.message);
  const conflicts = z.array(uuid).safeParse(form.getAll("conflicts"));
  const saved = await db.rpc("admin_set_conflicts", { p_service: data.id, ids: conflicts.success ? conflicts.data : [] });
  if (saved.error) back("/admin/servicos", saved.error.message);
  redirect("/admin/servicos?ok=1");
}

/** Arquiva em vez de apagar, para preservar o histórico. */
export async function archiveService(form: FormData) {
  const { db } = await requireAdmin();
  const v = parse(z.object({ id: uuid }), form, "/admin/servicos");
  const { error } = await db.from("services").update({ archived_at: new Date().toISOString(), active: false }).eq("id", v.id);
  if (error) back("/admin/servicos", error.message);
  redirect("/admin/servicos");
}

export async function saveTheme(form: FormData) {
  const { db, pid } = await requireAdmin();
  const v = parse(z.object({ theme: z.enum(THEMES.map((t) => t.id)) }), form, "/admin/ajustes/aparencia");
  const { error } = await db.from("professionals").update({ theme: v.theme }).eq("id", pid);
  if (error) back("/admin/ajustes/aparencia", error.message);
  redirect("/admin/ajustes/aparencia?ok=1");
}

export async function saveFrame(form: FormData) {
  const { db, pid } = await requireAdmin();
  const path = "/admin/ajustes/aparencia";
  const v = parse(z.object({ frame: z.enum(FRAMES.map((f) => f.id)) }), form, path);
  const { error } = await db.from("professionals").update({ frame: v.frame }).eq("id", pid);
  if (error) back(path, error.message);
  redirect(`${path}?ok=1`);
}

export async function addPeriod(form: FormData) {
  const { db, pid } = await requireAdmin();
  const v = parse(z.object({ weekday: int(0, 6), starts: hhmm, ends: hhmm, staff_id: uuid.optional() }), form, "/admin/ajustes");
  const { error } = await db.from("working_hours").insert({ ...v, professional_id: pid });
  if (error) back("/admin/ajustes", "invalid_data");
  revalidatePath("/admin/ajustes", "layout");
}

export async function addException(form: FormData) {
  const { db, pid } = await requireAdmin();
  const v = parse(z.object({
    start_date: day, end_date: day, kind: z.enum(["closed", "special"]),
    starts: z.union([hhmm, z.literal("")]), ends: z.union([hhmm, z.literal("")]), reason: text(100), staff_id: z.union([uuid, z.literal("")]).optional(),
  }), form, "/admin/ajustes");
  const { error } = await db.from("schedule_exceptions")
    .insert({ ...v, staff_id: v.staff_id || null, starts: v.starts || null, ends: v.ends || null, professional_id: pid });
  if (error) back("/admin/ajustes", "invalid_data");
  revalidatePath("/admin/ajustes");
}

export async function remove(form: FormData) {
  const { db } = await requireAdmin();
  const v = parse(z.object({ id: uuid, table: z.enum(["working_hours", "schedule_exceptions"]) }), form, "/admin/ajustes");
  await db.from(v.table).delete().eq("id", v.id);
  revalidatePath("/admin/ajustes", "layout");
}

export async function markReminder(form: FormData) {
  const { db } = await requireAdmin();
  const v = parse(z.object({ id: uuid, hours: int(1, 720) }), form, "/admin");
  const { error } = await db.rpc("admin_mark_reminder", { p_id: v.id, p_hours: v.hours });
  if (error) back("/admin", error.message);
  redirect("/admin");
}

// Fotos enviadas pelo painel (https) ou as que já vêm com o site (/marca).
const image = z.union([z.literal(""), z.url({ protocol: /^https$/ }), z.string().regex(/^\/marca\/[\w-]+\.(jpg|png)$/)]);

export async function savePage(form: FormData) {
  const { db, pid } = await requireAdmin();
  const path = "/admin/ajustes/pagina";
  const v = parse(z.object({
    logo_url: image, headline: text(60), tagline: text(160), photo_url: image, hero_detail_url: image,
    about_title: text(60), about_text: text(600), about_url: image, space_url: image, footer_text: text(80),
    icon_url: image.optional(),
  }), form, path);
  const gallery = z.array(image.refine(Boolean)).max(8).safeParse(form.getAll("gallery"));
  if (!gallery.success) back(path, "invalid_data");
  const { error } = await db.from("professionals").update({ ...v, gallery: gallery.data }).eq("id", pid);
  if (error) back(path, error.message);
  redirect(`${path}?ok=1`);
}

export async function saveSettings(form: FormData) {
  const { db, pid } = await requireAdmin();
  const v = parse(z.object({
    name: text(80).min(1), phone: z.string().transform((s) => s.replace(/\D/g, "")).pipe(z.string().regex(/^\d{10,13}$/)), address: text(200), policy_text: text(2000),
    slot_step_minutes: int(5, 120), min_notice_hours: int(0, 720), max_days_ahead: int(1, 365),
    min_gap_minutes: int(0, 240), cancel_limit_hours: int(0, 720), max_open_per_phone: int(1, 50),
    instagram: text(60).transform((s) => s.replace(/^.*instagram\.com\/|^@|[/?].*$/g, "")).pipe(z.string().regex(/^[\w.]*$/)),
    notify_email: z.union([z.literal(""), z.email()]), privacy_text: text(8000),
    pix_key: text(100), deposit: z.coerce.number().min(0).max(1000), deposit_minutes: int(10, 1440),
  }), form, "/admin/ajustes");
  const { deposit, ...rest } = v;
  const { error } = await db.from("professionals").update({ ...rest, deposit_cents: Math.round(deposit * 100), deposit_auto: form.has("deposit_auto") && !!(await paymentAccount(pid)), allow_multiple: form.has("allow_multiple"),
    // Em branco não conta; repetidos viram um só.
    ...(form.has("reminder") ? { reminder_hours: [...new Set(form.getAll("reminder").map(Number).filter((h) => Number.isInteger(h) && h >= 1 && h <= 720))].sort((a, b) => b - a) } : {}) }).eq("id", pid);
  if (error) back("/admin/ajustes", error.message);
  redirect("/admin/ajustes?ok=1");
}

const clientFields = z.object({
  name: text(80).min(2), email: z.union([z.literal(""), z.email()]),
  phone: z.string().transform((s) => s.replace(/\D/g, "").replace(/^55(?=\d{10,11}$)/, "")).pipe(z.string().regex(/^[1-9]\d{9,10}$/)),
});
const clientError = (e: { code: string; message: string }) => (e.code === "23505" ? "duplicate_phone" : e.message);

export async function addClient(form: FormData) {
  const { db, pid } = await requireAdmin();
  const v = parse(clientFields, form, "/admin/clientes");
  const { data, error } = await db.from("clients").insert({ ...v, email: v.email || null, professional_id: pid }).select("id").single();
  if (error) back("/admin/clientes", clientError(error));
  redirect(`/admin/clientes/${data.id}`);
}

/** Cadastra uma lista colada pela profissional. Telefones já cadastrados ficam como estão. */
export async function importClients(form: FormData) {
  const { db, pid } = await requireAdmin();
  const rows = parseClients(String(form.get("list") ?? "").slice(0, 60000));
  if (!rows.length) back("/admin/clientes", "invalid_data");
  const { data, error } = await db.from("clients")
    .upsert(rows.map((r) => ({ ...r, professional_id: pid })), { onConflict: "professional_id,phone", ignoreDuplicates: true }).select("id");
  if (error) back("/admin/clientes", error.message);
  redirect(`/admin/clientes?novas=${data.length}`);
}

export async function saveClient(form: FormData) {
  const { db } = await requireAdmin();
  const id = parse(z.object({ id: uuid }), form, "/admin/clientes").id;
  const path = `/admin/clientes/${id}`;
  const v = parse(clientFields.extend({ internal_notes: text(2000), birthday: z.union([z.literal(""), z.iso.date()]) }), form, path);
  const { error } = await db.from("clients").update({ ...v, email: v.email || null, birthday: v.birthday || null, blocked: form.has("blocked"),
    ...(form.has("promos") ? (form.has("had_promos") ? {} : { promo_optin_at: new Date().toISOString() }) : { promo_optin_at: null }) }).eq("id", id);
  if (error) back(path, clientError(error));
  redirect(`${path}?ok=1`);
}

export async function saveHealth(form: FormData) {
  const { db } = await requireAdmin();
  const v = parse(z.object({ id: uuid, notes: text(2000) }), form, "/admin/clientes");
  const { error } = await db.rpc("admin_save_health", { p_client: v.id, p_consent: form.has("consent"), p_notes: v.notes });
  if (error) back(`/admin/clientes/${v.id}`, error.message);
  redirect(`/admin/clientes/${v.id}?ok=1`);
}

export async function eraseClient(form: FormData) {
  const { db } = await requireAdmin();
  const v = parse(z.object({ id: uuid }), form, "/admin/clientes");
  // Guarda os caminhos antes: depois da exclusão eles somem do banco.
  const { data: photos } = await db.from("appointments").select("inspiration").eq("client_id", v.id).neq("inspiration", "");
  const { error } = await db.rpc("admin_erase_client", { p_client: v.id });
  if (error) back(`/admin/clientes/${v.id}`, error.message);
  if (photos?.length) await db.storage.from("inspiracoes").remove(photos.map((a) => a.inspiration));
  redirect("/admin/clientes?ok=1");
}

/** Convite para outra pessoa entrar no painel deste salão. O link só aparece na tela. */
export async function inviteMember(): Promise<{ link?: string; error?: string }> {
  const { db, pid } = await requireAdmin();
  const token = randomBytes(32).toString("hex");
  const { error } = await db.rpc("admin_invite", { p: pid, p_token: token });
  return error ? { error: errorText(error.message) } : { link: `${siteUrl()}/convite/${token}` };
}

/** Acesso limitado: a profissional convidada vê só a própria agenda. */
export async function inviteStaff(staff: string): Promise<{ link?: string; error?: string }> {
  const { db, pid } = await requireAdmin();
  const token = randomBytes(32).toString("hex");
  const { error } = await db.rpc("admin_invite_staff", { p: pid, p_staff: uuid.parse(staff), p_token: token });
  return error ? { error: errorText(error.message) } : { link: `${siteUrl()}/convite/${token}` };
}

export async function saveStaffPermissions(form: FormData) {
  const { db, pid } = await requireAdmin();
  const path = "/admin/ajustes/equipe";
  const v = parse(z.object({ id: uuid, permissions: z.array(z.enum(PERMISSIONS.map((p) => p.id))) }), form, path, { permissions: form.getAll("permissions") });
  const { error } = await db.rpc("admin_set_permissions", { p: pid, p_staff: v.id, p_permissions: v.permissions });
  if (error) back(path, error.message);
  redirect(`${path}?ok=1`);
}

export async function revokeStaff(form: FormData) {
  const { db, pid } = await requireAdmin();
  const v = parse(z.object({ id: uuid }), form, "/admin/ajustes/equipe");
  const { error } = await db.rpc("admin_revoke_staff", { p: pid, p_staff: v.id });
  if (error) back("/admin/ajustes/equipe", error.message);
  redirect("/admin/ajustes/equipe?ok=1");
}

export async function removeMember(form: FormData) {
  const { db, pid } = await requireAdmin();
  const v = parse(z.object({ user: uuid }), form, "/admin/ajustes/acessos");
  const { error } = await db.rpc("admin_remove_member", { p: pid, p_user: v.user });
  if (error) back("/admin/ajustes/acessos", error.message);
  redirect("/admin/ajustes/acessos?ok=1");
}

export async function newLink(id: string): Promise<string | null> {
  const { db } = await requireAdmin();
  const { data, error } = await db.rpc("admin_new_link", { p_id: uuid.parse(id) });
  return error ? null : (data as string);
}
