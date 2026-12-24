import BookingForm from "@/app/admin/(painel)/novo/BookingForm";
import { ymd } from "@/lib/format";
import { requireStaff } from "@/lib/staff-session";
import { publicProfile } from "@/lib/supabase-server";
import { bookForClient } from "../actions";

export default async function Page() {
  const { db, me } = await requireStaff("book");
  const { slug } = await publicProfile();
  const [services, team] = await Promise.all([
    db.from("services").select("id, name, duration_minutes, price_cents").eq("professional_id", me.salon).eq("active", true).is("archived_at", null).order("position").order("name"),
    db.rpc("public_team", slug ? { p_slug: slug } : {}),
  ]);
  // Só os serviços que ela faz.
  const mine = (team.data as { id: string; service_ids: string[] }[] | null)?.find((s) => s.id === me.id)?.service_ids ?? [];
  return (
    <>
      <h1>Marcar horário</h1>
      <BookingForm save={bookForClient} team={[]} services={(services.data ?? []).filter((s) => mine.includes(s.id))}
        initial={{ name: "", phone: "", email: "", notes: "", date: ymd(), time: "", ids: [], staff: me.id }} />
    </>
  );
}
