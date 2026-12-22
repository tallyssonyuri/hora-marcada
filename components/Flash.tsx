/** Resultado da última ação do painel. */
export default function Flash({ erro, ok }: { erro?: string; ok?: string }) {
  if (erro) return <p role="alert" className="erro mt-4">{erro}</p>;
  if (ok) return <p role="status" className="ok mt-4">{ok === "bloqueado" ? "O restante do dia foi bloqueado. Quem já estava marcada continua na agenda." : "Alterações salvas."}</p>;
  return null;
}
