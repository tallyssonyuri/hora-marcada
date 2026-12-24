import Link from "next/link";
import Shell from "@/components/Shell";
import StatusBadge from "@/components/StatusBadge";
import { salonPath } from "@/lib/salon";
import { dateLong, money, time, whatsapp } from "@/lib/format";
import { publicProfile, supabaseServer } from "@/lib/supabase-server";
import type { Appointment } from "@/lib/types";
import Account, { SignOut } from "@/components/Account";
import Recover from "./Recover";

export const dynamic = "force-dynamic";
export const metadata = { title: "Meus agendamentos" };

export default async function Page() {
  const db = await supabaseServer();
  const [{ data: { user } }, profile] = await Promise.all([db.auth.getUser(), publicProfile()]);
  const base = salonPath(profile);
  const list = user ? (((await db.rpc("my_appointments", profile.slug ? { p_slug: profile.slug } : {})).data ?? []) as Appointment[]) : [];
  return (
    <Shell name={profile.name}>
      <h1>Meus agendamentos</h1>
      {list.length > 0 && (
        <ul className="mt-6 space-y-3">{list.map((a) => (
          <li key={a.id} className="card">
            <StatusBadge status={a.deposit ? "pending" : a.status} />
            <p className="mt-2 font-medium first-letter:uppercase">{dateLong(a.starts_at)}, {time(a.starts_at)}</p>
            <p className="dica">{a.services.join(", ")} · {money(a.total_cents)}</p>
            <Link className="link mt-2 inline-block text-sm" href={`${base}/agendar?servicos=${a.service_ids.join(",")}`}>Agendar de novo</Link>
          </li>))}
        </ul>
      )}
      <section className="card mt-6">
        <h2 className="text-lg!">Perdeu o link?</h2>
        <p className="dica mt-2">Informe o e-mail usado no agendamento para receber um link novo.</p>
        <Recover />
        <p className="dica mt-4">Agendou sem e-mail? <a className="link" target="_blank" rel="noreferrer" href={whatsapp(profile.phone, "Olá! Perdi o link do meu agendamento. Pode me enviar um novo?")}>Peça pelo WhatsApp</a>.</p>
      </section>
      {user ? (
        <section className="card mt-4">
          <h2 className="text-lg!">Sua conta</h2>
          <p className="dica mt-2 break-words">{user.email}. {list.length === 0 && "Os horários que você marcar com a conta aberta aparecem aqui."}</p>
          <SignOut />
        </section>
      ) : (
        <section className="card mt-4">
          <h2 className="text-lg!">Crie sua conta (opcional)</h2>
          <p className="dica mt-2">Entre antes de agendar e seus horários ficam guardados aqui.</p>
          <Account base={base} />
        </section>
      )}
    </Shell>
  );
}
