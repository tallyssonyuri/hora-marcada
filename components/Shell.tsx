import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { salonPath } from "@/lib/salon";
import { publicProfile } from "@/lib/supabase-server";
import Logo from "./Logo";
import ModeToggle from "@/components/ModeToggle";

/** Cabeçalho e largura das páginas simples da cliente. */
export default async function Shell({ name, children }: { name: string; children: React.ReactNode }) {
  const home = salonPath(await publicProfile()) || "/";
  return (
    <>
      <header className="border-b border-linha">
        <div className="mx-auto flex min-h-16 max-w-2xl items-center justify-between gap-3 px-4">
          <Link href={home} className="btn-2 pl-3! pr-5!"><ArrowLeft className="size-4" aria-hidden />Início</Link>
          <div className="flex items-center gap-2"><ModeToggle />
            <Link href={home} className="flex min-h-11 items-center"><Logo name={name} className="w-24" /></Link></div>
        </div>
      </header>
      <main className="mx-auto max-w-2xl px-4 py-8 sm:py-12">{children}</main>
    </>
  );
}
