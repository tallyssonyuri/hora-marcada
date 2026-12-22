import Link from "next/link";
import Logo from "@/components/Logo";
import AdminNav from "@/components/AdminNav";
import { requireAdmin } from "@/lib/supabase-server";
import { logout } from "../actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Painel", robots: { index: false } };

export default async function Layout({ children }: { children: React.ReactNode }) {
  await requireAdmin();
  return (
    <div className="mx-auto max-w-5xl px-4 md:grid md:grid-cols-[11rem_1fr] md:gap-12 md:px-6">
      <aside className="md:sticky md:top-0 md:flex md:h-dvh md:flex-col md:py-8">
        <div className="flex min-h-14 items-center justify-between md:mb-6 md:min-h-0 md:px-3">
          <Logo name="Gabriella Marcondes" className="w-28 md:w-full" />
          <form action={logout} className="md:hidden"><button className="dica min-h-11">Sair</button></form>
        </div>
        <AdminNav />
        <div className="mt-auto hidden space-y-2 px-3 md:block">
          <Link href="/" className="dica block hover:text-tinta">Ver o site</Link>
          <form action={logout}><button className="dica hover:text-tinta">Sair</button></form>
        </div>
      </aside>
      <main className="min-w-0 pb-28 pt-3 md:py-8">{children}</main>
    </div>
  );
}
