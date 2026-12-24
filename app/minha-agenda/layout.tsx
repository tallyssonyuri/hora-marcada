import Link from "next/link";
import { logout } from "@/app/admin/actions";
import Logo from "@/components/Logo";
import { requireStaff } from "@/lib/staff-session";
import { publicProfile } from "@/lib/supabase-server";
import ModeToggle from "@/components/ModeToggle";

export const metadata = { title: "Minha agenda", robots: { index: false } };

export default async function Layout({ children }: { children: React.ReactNode }) {
  const { me } = await requireStaff();
  const { name } = await publicProfile();
  const can = (...p: string[]) => p.some((x) => (me.permissions as string[]).includes(x));
  const links = [
    ["/minha-agenda", "Agenda", true],
    ["/minha-agenda/marcar", "Marcar", can("book")],
    ["/minha-agenda/faturamento", "Faturamento", can("own_revenue", "salon_revenue")],
    ["/minha-agenda/servicos", "Serviços", can("services")],
    ["/minha-agenda/expediente", "Expediente", can("hours")],
  ].filter((l) => l[2]) as [string, string, boolean][];
  return (
    <div className="mx-auto max-w-2xl px-4 pb-16">
      <header className="flex min-h-16 items-center justify-between">
        <Logo name={name} className="w-28" />
        <div className="flex items-center gap-1"><ModeToggle /><form action={logout}><button className="dica min-h-11">Sair</button></form></div>
      </header>
      {links.length > 1 && (
        <nav className="mb-5 flex flex-wrap gap-2">{links.map(([href, label]) => <Link key={href} href={href} className="btn-2">{label}</Link>)}</nav>
      )}
      <main><p className="dica">{me.name}</p>{children}</main>
    </div>
  );
}
