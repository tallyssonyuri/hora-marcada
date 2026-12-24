import { publicData, supabaseServer } from "@/lib/supabase-server";
import Unavailable from "@/components/Unavailable";
import type { TeamMember } from "@/lib/types";
import Booking from "./Booking";

export const dynamic = "force-dynamic";
export const metadata = { title: "Agendar horário" };

export default async function Page({ searchParams }: { searchParams: Promise<{ servicos?: string | string[] }> }) {
  const { servicos } = await searchParams;
  const { profile, services, conflicts } = await publicData();
  if (profile.status === "suspended") return <Unavailable profile={profile} />;
  const wanted = String(servicos ?? "").split(",");
  const db = await supabaseServer();
  const { data: { user } } = await db.auth.getUser();
  const contact = user ? ((await db.rpc("my_contact")).data as { name: string; phone: string; birthday?: string | null } | null) : null;
  // Sem horário anterior, vale o que foi informado ao criar a conta (o Google só traz o nome).
  const meta = user?.user_metadata ?? {};
  const account = user ? {
    email: user.email ?? "", name: contact?.name ?? meta.name ?? "",
    phone: contact?.phone ?? String(meta.phone ?? "").replace(/\D/g, ""), birthday: contact?.birthday ?? meta.birthday ?? "",
  } : null;
  const { data: team } = await db.rpc("public_team", profile.slug ? { p_slug: profile.slug } : {});
  return <Booking team={(team ?? []) as TeamMember[]} account={account} profile={profile} services={services} conflicts={conflicts} initial={services.filter((s) => wanted.includes(s.id)).map((s) => s.id)} />;
}
