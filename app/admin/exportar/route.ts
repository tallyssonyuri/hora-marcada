import { csv } from "@/lib/csv";
import { brDate, time, ymd } from "@/lib/format";
import { requireAdmin } from "@/lib/supabase-server";

export const dynamic = "force-dynamic";

/** Cópia dos dados do próprio salão. O RLS impede ler os de outro. Informações de saúde não entram. */
export async function GET(request: Request) {
  const { db, pid } = await requireAdmin();
  const kind = new URL(request.url).searchParams.get("tipo") === "agenda" ? "agenda" : "clientes";

  // O banco devolve no máximo 1000 linhas por vez.
  async function all<T>(page: (from: number) => PromiseLike<{ data: unknown; error: unknown }>) {
    const out: T[] = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await page(from);
      if (error) throw new Error("Falha ao exportar");
      out.push(...(data as T[]));
      if ((data as T[]).length < 1000) return out;
    }
  }

  let rows: (string | number | null)[][];
  if (kind === "clientes") {
    type C = { name: string; phone: string; email: string | null; birthday?: string | null; promo_optin_at?: string | null; internal_notes: string };
    const data = await all<C>((from) => db.from("clients").select("*").eq("professional_id", pid).not("phone", "like", "00%").order("name").order("id").range(from, from + 999));
    rows = [["Nome", "WhatsApp", "E-mail", "Aniversário", "Aceita promoções", "Observações"],
      ...data.map((c) => [c.name, c.phone, c.email, c.birthday ? brDate(c.birthday) : "", c.promo_optin_at ? "sim" : "não", c.internal_notes])];
  } else {
    type A = { starts_at: string; status: string; contact_name: string; total_cents: number; notes: string; appointment_services: { name: string }[] };
    const data = await all<A>((from) => db.from("appointments").select("starts_at, status, contact_name, total_cents, notes, appointment_services(name)")
      .eq("professional_id", pid).eq("kind", "booking").order("starts_at").order("id").range(from, from + 999));
    rows = [["Data", "Hora", "Cliente", "Serviços", "Valor (R$)", "Situação", "Observações"],
      ...data.map((a) => [brDate(ymd(new Date(a.starts_at))), time(a.starts_at), a.contact_name,
        a.appointment_services.map((s) => s.name).join(", "), (a.total_cents / 100).toFixed(2).replace(".", ","),
        ({ confirmed: "confirmado", completed: "concluído", cancelled: "cancelado", no_show: "falta" } as Record<string, string>)[a.status] ?? a.status, a.notes])];
  }
  return new Response(csv(rows), {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${kind}-${ymd()}.csv"`, "cache-control": "no-store" },
  });
}
