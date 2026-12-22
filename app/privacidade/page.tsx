import Link from "next/link";

export default function Page() {
  return (
    <main className="mx-auto max-w-xl space-y-3 px-4 py-8 text-sm">
      <Link href="/" className="underline">Início</Link>
      <h1>Privacidade</h1>
      <p><strong>Rascunho: revise antes de publicar.</strong></p>
      <p>Coletamos nome, telefone, observações e o histórico de agendamentos (e a conta Google, se você escolher entrar) apenas para organizar o seu atendimento.</p>
      <p>Não vendemos nem compartilhamos seus dados para publicidade. Eles ficam em provedores de hospedagem e banco de dados contratados pelo salão.</p>
      <p>Você pode pedir acesso, correção ou exclusão dos dados pelo WhatsApp do salão.</p>
    </main>
  );
}
