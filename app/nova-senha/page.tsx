import Link from "next/link";
import Shell from "@/components/Shell";
import { publicProfile, supabaseServer } from "@/lib/supabase-server";
import NewPassword from "./NewPassword";

export const dynamic = "force-dynamic";
export const metadata = { title: "Nova senha", robots: { index: false } };

export default async function Page() {
  const [{ data: { user } }, profile] = await Promise.all([(await supabaseServer()).auth.getUser(), publicProfile()]);
  return (
    <Shell name={profile.name}>
      <h1>Nova senha</h1>
      {user ? <NewPassword /> : (<>
        <p className="dica mt-3">O link venceu ou foi aberto em outro navegador. Peça um novo em "Esqueci a senha".</p>
        <Link href="/meus-agendamentos" className="btn mt-6">Pedir link novo</Link>
      </>)}
    </Shell>
  );
}
