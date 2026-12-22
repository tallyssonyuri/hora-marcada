import { ArrowLeft } from "lucide-react";
import Link from "next/link";

/** Botão de voltar para um destino fixo, igual no painel e nas páginas da cliente. */
export default function BackLink({ href, label }: { href: string; label: string }) {
  return (
    <Link href={href} className="btn-2 mb-4 pl-3! pr-5!">
      <ArrowLeft className="size-4" aria-hidden />
      <span><span className="sr-only">Voltar para </span>{label}</span>
    </Link>
  );
}
