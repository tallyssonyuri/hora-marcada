"use client";
import { useEffect } from "react";

export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => console.error(error), [error]);
  return (
    <main className="mx-auto grid min-h-dvh max-w-md place-content-center gap-4 px-6 text-center">
      <h1>Algo não carregou</h1>
      <p className="dica">Pode ser uma instabilidade passageira. Se você estava agendando, nada foi cobrado nem perdido.</p>
      <button className="btn mx-auto" onClick={() => retry()}>Tentar de novo</button>
    </main>
  );
}
