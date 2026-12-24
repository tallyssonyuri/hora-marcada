"use server";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { z } from "zod";
import type { BookingState } from "@/app/admin/actions";
import { errorText, toIso } from "@/lib/format";
import { processQueue } from "@/lib/mail";
import { requireStaff } from "@/lib/staff-session";
import { supabaseService } from "@/lib/supabase-service";

const day = z.iso.date(), hhmm = z.string().regex(/^\d\d:\d\d$/);
const page = (d: string, erro?: string): never => redirect(`/minha-agenda?d=${d}${erro ? `&erro=${encodeURIComponent(errorText(erro))}` : ""}`);

/** O banco confere que o horário é da própria profissional. */
export async function setMyStatus(form: FormData) {
  const { db } = await requireStaff();
  const v = z.object({ id: z.guid(), status: z.enum(["confirmed", "completed", "no_show", "cancelled"]), reason: z.string().max(300).default(""), d: day })
    .parse(Object.fromEntries(form));
  const { error } = await db.rpc("staff_set_status", { p_id: v.id, p_status: v.status, p_reason: v.reason });
  if (!error && v.status === "cancelled") after(async () => { try { await processQueue(supabaseService()); } catch (e) { console.error(e); } });
  page(v.d, error?.message);
}

export async function blockMyTime(form: FormData) {
  const { db } = await requireStaff();
  const v = z.object({ d: day, from: hhmm, to: hhmm, reason: z.string().max(100) }).parse(Object.fromEntries(form));
  const { error } = await db.rpc("staff_block", { p_start: toIso(v.d, v.from), p_end: toIso(v.d, v.to), p_reason: v.reason });
  page(v.d, error?.message.includes("slot_unavailable") ? "block_conflict" : error?.message);
}

export async function bookForClient(_: BookingState, form: FormData): Promise<BookingState> {
  const { db, me } = await requireStaff("book");
  const get = (k: string) => String(form.get(k) ?? "");
  const values = { name: get("name"), phone: get("phone"), email: get("email"), notes: get("notes"), date: get("date"), time: get("time"), ids: form.getAll("ids").map(String), staff: me.id };
  const r = z.object({ date: day, time: hhmm, name: z.string().trim().min(2).max(80), phone: z.string().max(25), email: z.union([z.literal(""), z.email()]), notes: z.string().max(500), ids: z.array(z.guid()).min(1).max(8) }).safeParse(values);
  if (!r.success) return { values, error: values.ids.length === 0 ? "Escolha pelo menos um serviço." : errorText("invalid_data") };
  const v = r.data;
  const { error } = await db.rpc("admin_save_booking", {
    p: me.salon, p_id: null, ids: v.ids, p_start: toIso(v.date, v.time), p_name: v.name, p_phone: v.phone, p_email: v.email, p_notes: v.notes, p_force: false, p_staff: me.id,
  });
  if (error) return { values, error: error.message.includes("outside_hours") ? "Esse horário fica fora do seu expediente." : errorText(error.message) };
  after(async () => { try { await processQueue(supabaseService()); } catch (e) { console.error(e); } });
  redirect(`/minha-agenda?d=${v.date}`);
}

const back = (path: string, erro?: string): never => redirect(`${path}?${erro ? `erro=${encodeURIComponent(errorText(erro))}` : "ok=1"}`);

/** Só nome, descrição, preço, duração e se aparece no site. Fotos e combinações ficam com a administradora. */
export async function saveMyService(form: FormData) {
  const { db, me } = await requireStaff("services");
  const r = z.object({ id: z.union([z.guid(), z.literal("")]).default(""), name: z.string().trim().min(1).max(80), description: z.string().trim().max(500),
    price: z.coerce.number().min(0).max(100000), duration_minutes: z.coerce.number().int().min(5).max(600) }).safeParse(Object.fromEntries(form));
  if (!r.success) back("/minha-agenda/servicos", "invalid_data");
  const { id, price, ...rest } = r.data!;
  const row = { ...rest, price_cents: Math.round(price * 100), active: form.has("active") };
  const { error } = await (id ? db.from("services").update(row).eq("id", id) : db.from("services").insert({ ...row, professional_id: me.salon })).select("id").single();
  back("/minha-agenda/servicos", error?.message);
}

export async function addMyPeriod(form: FormData) {
  const { db, me } = await requireStaff("hours");
  const r = z.object({ weekday: z.coerce.number().int().min(0).max(6), starts: hhmm, ends: hhmm }).safeParse(Object.fromEntries(form));
  const { error } = r.success ? await db.from("working_hours").insert({ ...r.data, professional_id: me.salon, staff_id: me.id }) : { error: true };
  back("/minha-agenda/expediente", error ? "invalid_data" : undefined);
}

export async function addMyDayOff(form: FormData) {
  const { db, me } = await requireStaff("hours");
  const r = z.object({ start_date: day, end_date: day, reason: z.string().max(100) }).safeParse(Object.fromEntries(form));
  const { error } = r.success ? await db.from("schedule_exceptions").insert({ ...r.data, kind: "closed", professional_id: me.salon, staff_id: me.id }) : { error: true };
  back("/minha-agenda/expediente", error ? "invalid_data" : undefined);
}

export async function removeMine(form: FormData) {
  const { db } = await requireStaff("hours");
  const v = z.object({ id: z.guid(), table: z.enum(["working_hours", "schedule_exceptions"]) }).parse(Object.fromEntries(form));
  await db.from(v.table).delete().eq("id", v.id);
  back("/minha-agenda/expediente");
}
