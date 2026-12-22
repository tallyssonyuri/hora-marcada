import Link from "next/link";
import { publicData, supabaseServer } from "@/lib/supabase-server";
import type { Appointment } from "@/lib/types";
import Manage from "./Manage";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false } };

export default async function Page({ params, searchParams }: {
  params: Promise<{ token: string }>; searchParams: Promise<{ novo?: string }>;
}) {
  const { token } = await params;
  const { novo } = await searchParams;
  const db = await supabaseServer();
  const [{ data }, { profile }] = await Promise.all([db.rpc("get_appointment", { p_token: token }), publicData()]);
  return (
    <main className="mx-auto max-w-xl px-4 py-8">
      <Link href="/" className="text-sm underline">{profile.name}</Link>
      {!data ? <p className="erro mt-4">Agendamento não encontrado. O link pode ter sido substituído.</p>
        : <Manage token={token} initial={data as Appointment} profile={profile} isNew={!!novo} />}
    </main>
  );
}
