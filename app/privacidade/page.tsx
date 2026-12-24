import Shell from "@/components/Shell";
import { phoneLabel, whatsapp } from "@/lib/format";
import { publicProfile } from "@/lib/supabase-server";

export const dynamic = "force-dynamic";
export const metadata = { title: "Privacidade" };

const DEFAULT: [string, string][] = [
  ["O que coletamos", "Nome, WhatsApp, data de aniversário, os serviços e horários escolhidos e, se você informar, e-mail, observações e uma foto de inspiração. Se você criar uma conta, também o e-mail e a senha, que é guardada de forma protegida. Para evitar abusos, guardamos por até um dia um código derivado do seu endereço de internet."],
  ["Para que usamos", "Para reservar e organizar o seu atendimento, enviar avisos sobre ele e manter o histórico. Se você marcar que quer receber, usamos o WhatsApp e o aniversário para enviar promoções do salão; é só pedir para parar. Não vendemos seus dados."],
  ["Informações de saúde", "Alergias e condições de saúde só são registradas com a sua autorização específica. Você pode retirá-la quando quiser, e o registro é apagado."],
  ["Quem tem acesso", "A profissional que atende você e os serviços de hospedagem, banco de dados, e-mail e pagamento (Mercado Pago, quando há sinal) que fazem o site funcionar. Eles podem armazenar dados fora do Brasil."],
  ["Seus direitos", "Você pode pedir acesso, correção ou exclusão dos seus dados pelo WhatsApp do salão. Na exclusão, ficam apenas números sem identificação, como valor e data."],
];

export default async function Page() {
  const p = await publicProfile();
  return (
    <Shell name={p.name}>
      <h1>Privacidade</h1>
      {p.privacy_text ? <p className="mt-6 whitespace-pre-line">{p.privacy_text}</p> : (
        <div className="mt-8 space-y-7">
          <section><h2 className="text-lg!">Quem é responsável</h2><p className="mt-2">{[p.name, p.address, p.phone && `WhatsApp ${phoneLabel(p.phone)}`].filter(Boolean).join(" · ")}</p></section>
          {DEFAULT.map(([t, b]) => <section key={t}><h2 className="text-lg!">{t}</h2><p className="mt-2">{b}</p></section>)}</div>
      )}
      <a className="btn-2 mt-8" target="_blank" rel="noreferrer" href={whatsapp(p.phone, "Olá! Tenho um pedido sobre os meus dados pessoais.")}>Falar sobre meus dados</a>
    </Shell>
  );
}
