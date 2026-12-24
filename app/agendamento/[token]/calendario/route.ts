import { ics } from "@/lib/ics";
import { publicProfile, salonSlug, supabaseServer } from "@/lib/supabase-server";
import type { Appointment } from "@/lib/types";

export async function GET(_: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const db = await supabaseServer();
  const { data } = await db.rpc("get_appointment", { p_token: token });
  const a = data as Appointment | null;
  if (a?.status !== "confirmed") return new Response("Agendamento não encontrado", { status: 404 });
  const slug = await salonSlug();
  const { data: hours } = await db.rpc("public_reminders", slug ? { p_slug: slug } : {});
  return new Response(ics(a, await publicProfile(), (hours as number[] | null) ?? undefined), {
    headers: { "content-type": "text/calendar; charset=utf-8", "content-disposition": 'attachment; filename="agendamento.ics"', "cache-control": "no-store" },
  });
}
