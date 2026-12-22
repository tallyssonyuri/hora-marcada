import Link from "next/link";
import { requireAdmin } from "@/lib/supabase-server";
import { logout } from "../actions";

export const dynamic = "force-dynamic";

const nav = [["/admin", "Hoje"], ["/admin/agenda", "Agenda"], ["/admin/clientes", "Clientes"], ["/admin/servicos", "Serviços"], ["/admin/horarios", "Ajustes"]];

export default async function Layout({ children }: { children: React.ReactNode }) {
  await requireAdmin();
  return (
    <div className="mx-auto max-w-3xl px-4 pb-24 pt-4">
      <form action={logout} className="text-right"><button className="text-sm underline">Sair</button></form>
      {children}
      <nav className="fixed inset-x-0 bottom-0 flex justify-around border-t border-nude bg-white py-3 text-sm font-semibold text-ameixa">
        {nav.map(([href, label]) => <Link key={href} href={href} className="px-2 py-1">{label}</Link>)}
      </nav>
    </div>
  );
}
