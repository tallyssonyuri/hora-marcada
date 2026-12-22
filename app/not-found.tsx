import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto grid min-h-dvh max-w-md place-content-center gap-4 px-6 text-center">
      <h1>Página não encontrada</h1>
      <p className="dica">O endereço pode ter mudado.</p>
      <Link href="/" className="btn mx-auto">Ir para o início</Link>
    </main>
  );
}
