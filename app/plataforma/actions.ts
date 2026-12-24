"use server";
import { randomBytes } from "node:crypto";
import { redirect } from "next/navigation";
import { z } from "zod";
import { errorText } from "@/lib/format";
import { siteUrl } from "@/lib/mail";
import { requireOwner } from "@/lib/owner";
import { supabaseService } from "@/lib/supabase-service";
import { TEMPLATES } from "@/lib/templates";

const uuid = z.guid();
const link = (token: string) => `${siteUrl()}/convite/${token}`;

function done(error: { message: string } | null): never {
  redirect(error ? `/plataforma?erro=${encodeURIComponent(errorText(error.message))}` : "/plataforma?ok=1");
}

export async function createSalon(_: unknown, form: FormData): Promise<{ link?: string; error?: string; address?: string }> {
  const db = await requireOwner();
  const v = z.object({ name: z.string().trim().min(2).max(80), slug: z.string().trim().toLowerCase().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/).max(40), template: z.string() })
    .safeParse(Object.fromEntries(form));
  if (!v.success) return { error: "Informe o nome e um endereço com letras sem acento, números e hífen." };
  const token = randomBytes(32).toString("hex");
  const { error } = await db.rpc("owner_create_salon", { p_name: v.data.name, p_slug: v.data.slug, p_services: TEMPLATES[v.data.template]?.services ?? [], p_invite: token });
  if (error) return { error: errorText(error.message) };
  return { link: link(token), address: `${siteUrl()}/${v.data.slug}` };
}

export async function ownerInvite(salon: string): Promise<{ link?: string; error?: string }> {
  const db = await requireOwner();
  const token = randomBytes(32).toString("hex");
  const { error } = await db.rpc("owner_invite", { p: uuid.parse(salon), p_token: token });
  return error ? { error: errorText(error.message) } : { link: link(token) };
}

export async function setSalonStatus(form: FormData) {
  const db = await requireOwner();
  const v = z.object({ id: uuid, status: z.enum(["active", "suspended"]) }).parse(Object.fromEntries(form));
  done((await db.rpc("owner_set_status", { p: v.id, p_status: v.status })).error);
}

export async function saveBilling(form: FormData) {
  const db = await requireOwner();
  const v = z.object({ id: uuid, monthly: z.coerce.number().min(0).max(100000), paid_until: z.union([z.literal(""), z.iso.date()]), notes: z.string().trim().max(1000) })
    .safeParse(Object.fromEntries(form));
  if (!v.success) done({ message: "invalid_data" });
  done((await db.rpc("owner_set_billing", { p: v.data.id, p_cents: Math.round(v.data.monthly * 100), p_paid_until: v.data.paid_until || null, p_notes: v.data.notes })).error);
}

export async function deleteSalon(form: FormData) {
  const db = await requireOwner();
  const v = z.object({ id: uuid, slug: z.string().max(40) }).parse(Object.fromEntries(form));
  const { error } = await db.rpc("owner_delete_salon", { p: v.id, p_slug: v.slug.trim() });
  if (!error) await removeFiles(v.id);
  done(error);
}

/** Os arquivos ficam fora do banco: apaga a pasta do salão excluído. */
async function removeFiles(salon: string) {
  const service = supabaseService();
  if (!service) return;
  for (const name of ["fotos", "inspiracoes"]) {
    const bucket = service.storage.from(name);
    for (;;) {
      const { data, error } = await bucket.list(salon, { limit: 100 });
      if (error || !data?.length) break;
      const { data: removed, error: failed } = await bucket.remove(data.map((f) => `${salon}/${f.name}`));
      if (failed || !removed?.length) { console.error("Arquivos do salão excluído ficaram no Storage:", name, salon); break; }
    }
  }
}

const page = (salon: string, error: { message: string } | null): never =>
  redirect(`/plataforma/${salon}?${error ? `erro=${encodeURIComponent(errorText(error.message))}` : "ok=1"}`);

export async function updateSalon(form: FormData) {
  const db = await requireOwner();
  const id = uuid.parse(form.get("id"));
  const get = (k: string) => String(form.get(k) ?? "").trim();
  const { error } = await db.rpc("owner_update_salon", {
    p: id, p_name: get("name"), p_slug: get("slug"), p_phone: get("phone"), p_address: get("address"),
    p_instagram: get("instagram").replace(/^.*instagram\.com\/|^@|[/?].*$/g, ""), p_notify_email: get("notify_email"),
  });
  page(id, error);
}

export async function removeAccess(form: FormData) {
  const db = await requireOwner();
  const id = uuid.parse(form.get("id"));
  const { error } = await db.rpc("owner_remove_access", { p: id, p_user: uuid.parse(form.get("user")) });
  page(id, error);
}
