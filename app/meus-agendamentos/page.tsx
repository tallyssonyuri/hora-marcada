import Link from "next/link";
import { STATUS, dateLong, money, time } from "@/lib/format";
import { supabaseServer } from "@/lib/supabase-server";
import type { Appointment } from "@/lib/types";
import GoogleButton from "./GoogleButton";

export const dynamic = "force-dynamic";

export default async function Page() {
  const db = await supabaseServer();
  const { data: { user } } = await db.auth.getUser();
  const list = user ? (((await db.rpc("my_appointments")).data ?? []) as Appointment[]) : [];
  return (
    <main className="mx-auto max-w-xl px-4 py-8">
      <Link href="/" className="text-sm underline">Início</Link>
      <h1 className="mt-4">Meus agendamentos</h1>
      {!user ? (<>
        <p className="my-4 text-sm">Agendou sem entrar? Use o link recebido na confirmação ou peça um novo ao salão. Se você entrar com Google <strong>antes</strong> de agendar, o histórico aparece aqui.</p>
        <GoogleButton />
      </>) : list.length === 0 ? <p className="mt-4">Nenhum agendamento nesta conta ainda. <Link className="underline" href="/agendar">Agendar</Link></p>
        : <ul className="mt-4 space-y-3">{list.map((a) => (
            <li key={a.id} className="card">
              <p className="text-sm font-semibold text-rose">{STATUS[a.status]}</p>
              <p className="font-semibold first-letter:uppercase">{dateLong(a.starts_at)}, {time(a.starts_at)}</p>
              <p className="text-sm">{a.services.join(", ")} · {money(a.total_cents)}</p>
            </li>))}
          </ul>}
    </main>
  );
}
