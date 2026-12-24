import { whatsapp } from "@/lib/format";
import type { Profile } from "@/lib/types";
import Shell from "./Shell";

/** Salão suspenso: o site não recebe reservas, mas o contato continua. */
export default function Unavailable({ profile }: { profile: Profile }) {
  return (
    <Shell name={profile.name}>
      <h1>Agendamento indisponível</h1>
      <p className="dica mt-3">No momento, {profile.name} não está recebendo agendamentos pelo site. Quem já tem horário continua com ele.</p>
      {profile.phone && <a className="btn mt-6" target="_blank" rel="noreferrer" href={whatsapp(profile.phone, "Olá! Quero agendar um horário.")}>Falar pelo WhatsApp</a>}
    </Shell>
  );
}
