"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { errorText, toIso } from "@/lib/format";
import { requireAdmin, supabaseServer } from "@/lib/supabase-server";

const uuid = z.uuid();
const day = z.iso.date();
const hhmm = z.string().regex(/^\d\d:\d\d$/);
const int = (min: number, max: number) => z.coerce.number().int().min(min).max(max);
const text = (max: number) => z.string().trim().max(max);

/** Volta para a página informada mostrando o erro. */
function back(path: string, message?: string): never {
  redirect(`${path}${path.includes("?") ? "&" : "?"}erro=${encodeURIComponent(errorText(message))}`);
}
const safePath = (v: FormDataEntryValue | null) => (typeof v === "string" && v.startsWith("/admin") ? v : "/admin");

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
  await (await supabaseServer()).auth.signOut();
  redirect("/admin/login");
}

export async function setStatus(form: FormData) {
  const { db } = await requireAdmin();
  const path = safePath(form.get("back"));
  const v = parse(z.object({ id: uuid, status: z.enum(["completed", "no_show", "cancelled", "confirmed"]) }), form, path);
  const { error } = await db.from("appointments").update({ status: v.status }).eq("id", v.id);
  if (error) back(path, error.message);
  revalidatePath("/admin", "layout");
}

export async function saveBooking(form: FormData) {
  const { db, pid } = await requireAdmin();
  const id = form.get("id") ? String(form.get("id")) : null;
  const path = id ? `/admin/novo?id=${encodeURIComponent(id)}` : "/admin/novo";
  const v = parse(z.object({ date: day, time: hhmm, name: text(80).min(2), phone: text(20), notes: text(500), ids: z.array(uuid).min(1) }),
    form, path, { ids: form.getAll("ids") });
  const { error } = await db.rpc("admin_save_booking", {
    p: pid, p_id: id, ids: v.ids, p_start: toIso(v.date, v.time), p_name: v.name, p_phone: v.phone, p_notes: v.notes,
  });
  if (error) back(path, error.message);
  redirect(`/admin/agenda?d=${v.date}`);
}

export async function createBlock(form: FormData) {
  const { db, pid } = await requireAdmin();
  const v = parse(z.object({ date: day, from: hhmm, to: hhmm, reason: text(100) }), form, "/admin/agenda");
  const { error } = await db.rpc("admin_block", {
    p: pid, p_start: toIso(v.date, v.from), p_end: toIso(v.date, v.to), p_reason: v.reason,
  });
  if (error) back(`/admin/agenda?d=${v.date}`, error.message);
  redirect(`/admin/agenda?d=${v.date}`);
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
  const { error } = id ? await db.from("services").update(row).eq("id", id) : await db.from("services").insert(row);
  if (error) back("/admin/servicos", error.message);
  redirect("/admin/servicos");
}

/** Arquiva em vez de apagar, para preservar o histórico. */
export async function archiveService(form: FormData) {
  const { db } = await requireAdmin();
  const v = parse(z.object({ id: uuid }), form, "/admin/servicos");
  const { error } = await db.from("services").update({ archived_at: new Date().toISOString(), active: false }).eq("id", v.id);
  if (error) back("/admin/servicos", error.message);
  redirect("/admin/servicos");
}

export async function addPeriod(form: FormData) {
  const { db, pid } = await requireAdmin();
  const v = parse(z.object({ weekday: int(0, 6), starts: hhmm, ends: hhmm }), form, "/admin/horarios");
  const { error } = await db.from("working_hours").insert({ ...v, professional_id: pid });
  if (error) back("/admin/horarios", "invalid_data");
  revalidatePath("/admin/horarios");
}

export async function addException(form: FormData) {
  const { db, pid } = await requireAdmin();
  const v = parse(z.object({
    start_date: day, end_date: day, kind: z.enum(["closed", "special"]),
    starts: z.union([hhmm, z.literal("")]), ends: z.union([hhmm, z.literal("")]), reason: text(100),
  }), form, "/admin/horarios");
  const { error } = await db.from("schedule_exceptions")
    .insert({ ...v, starts: v.starts || null, ends: v.ends || null, professional_id: pid });
  if (error) back("/admin/horarios", "invalid_data");
  revalidatePath("/admin/horarios");
}

export async function remove(form: FormData) {
  const { db } = await requireAdmin();
  const v = parse(z.object({ id: uuid, table: z.enum(["working_hours", "schedule_exceptions"]) }), form, "/admin/horarios");
  await db.from(v.table).delete().eq("id", v.id);
  revalidatePath("/admin/horarios");
}

export async function saveSettings(form: FormData) {
  const { db, pid } = await requireAdmin();
  const v = parse(z.object({
    name: text(80).min(1), phone: z.string().regex(/^\d{10,13}$/), address: text(200), policy_text: text(2000),
    slot_step_minutes: int(5, 120), min_notice_hours: int(0, 720), max_days_ahead: int(1, 365),
    min_gap_minutes: int(0, 240), cancel_limit_hours: int(0, 720), max_open_per_phone: int(1, 50),
  }), form, "/admin/horarios");
  const { error } = await db.from("professionals").update({ ...v, allow_multiple: form.has("allow_multiple") }).eq("id", pid);
  if (error) back("/admin/horarios", error.message);
  redirect("/admin/horarios?ok=1");
}

export async function saveClient(form: FormData) {
  const { db } = await requireAdmin();
  const v = parse(z.object({ id: uuid, name: text(80).min(2), internal_notes: text(2000) }), form, "/admin/clientes");
  const { error } = await db.from("clients")
    .update({ name: v.name, internal_notes: v.internal_notes, blocked: form.has("blocked") }).eq("id", v.id);
  if (error) back(`/admin/clientes/${v.id}`, error.message);
  revalidatePath(`/admin/clientes/${v.id}`);
}

export async function newLink(id: string): Promise<string | null> {
  const { db } = await requireAdmin();
  const { data, error } = await db.rpc("admin_new_link", { p_id: uuid.parse(id) });
  return error ? null : (data as string);
}
