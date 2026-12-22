import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import Logo from "./Logo";

/** Cabeçalho e largura das páginas simples da cliente. */
export default function Shell({ name, children }: { name: string; children: React.ReactNode }) {
  return (
    <>
      <header className="border-b border-linha">
        <div className="mx-auto flex min-h-16 max-w-2xl items-center justify-between gap-3 px-4">
          <Link href="/" className="btn-2 pl-3! pr-5!"><ArrowLeft className="size-4" aria-hidden />Início</Link>
          <Link href="/" className="flex min-h-11 items-center"><Logo name={name} className="w-24" /></Link>
        </div>
      </header>
      <main className="mx-auto max-w-2xl px-4 py-8 sm:py-12">{children}</main>
    </>
  );
}
