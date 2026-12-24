import Link from "next/link";
import Shell from "@/components/Shell";
import { salonPath } from "@/lib/salon";
import { inspirationUrl } from "@/lib/inspiration";
import { checkCharge } from "@/lib/mercadopago";
import { publicProfile, supabaseServer } from "@/lib/supabase-server";
import type { Appointment, TeamMember } from "@/lib/types";
import Manage from "./Manage";

export const dynamic = "force-dynamic";
export const metadata = { title: "Seu agendamento", robots: { index: false } };

export default async function Page({ params, searchParams }: {
  params: Promise<{ token: string }>; searchParams: Promise<{ novo?: string }>;
}) {
  const { token } = await params;
  const { novo } = await searchParams;
  const db = await supabaseServer();
  await db.rpc("expire_deposits");
  const load = () => db.rpc("get_appointment", { p_token: token });
  const [first, profile] = await Promise.all([load(), publicProfile()]);
  let { data, error } = first;
  // Primeira visita de uma reserva com sinal automático: gera o Pix e lê de novo.
  const deposit = (data as Appointment | null)?.deposit;
  if (deposit?.auto && !deposit.code) {
    try { await checkCharge(token); ({ data, error } = await load()); } catch (e) { console.error(e); }
  }
  if (error) throw new Error("Não foi possível carregar o agendamento.");
  const photo = data ? await inspirationUrl(token) : "";
  const { data: team } = data ? await db.rpc("public_team", profile.slug ? { p_slug: profile.slug } : {}) : { data: null };
  return (
    <Shell name={profile.name}>
      {data ? <Manage team={(team ?? []) as TeamMember[]} token={token} initial={data as Appointment} profile={profile} isNew={!!novo} photo={photo} /> : (<>
        <h1>Agendamento não encontrado</h1>
        <p className="dica mt-3">O link pode ter vencido ou sido trocado por um mais novo.</p>
        <Link href={`${salonPath(profile)}/meus-agendamentos`} className="btn mt-6">Recuperar meu link</Link>
      </>)}
    </Shell>
  );
}
