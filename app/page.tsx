import Link from "next/link";
import { money, whatsapp } from "@/lib/format";
import { publicData } from "@/lib/supabase-server";
import type { Service } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function Home() {
  const { profile, services } = await publicData();
  return (
    <main className="mx-auto max-w-xl px-4 pb-28 pt-8">
      <h1>{profile.name}</h1>
      <p className="mt-1 text-sm">{profile.address}</p>
      <h2 className="mt-8">Serviços</h2>
      <ul className="mt-3 space-y-3">
        {(services as Service[]).map((s) => (
          <li key={s.id} className="card flex gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {s.image_url && <img src={s.image_url} alt={s.name} loading="lazy" className="size-20 rounded-xl object-cover" />}
            <div className="flex-1">
              <h3 className="text-xl">{s.name}</h3>
              <p className="text-sm">{s.description}</p>
              <p className="mt-1 text-sm font-semibold">{money(s.price_cents)} · {s.duration_minutes} min{s.is_addon && " · adicional"}</p>
            </div>
          </li>
        ))}
      </ul>
      <p className="mt-6 flex flex-wrap gap-4 text-sm underline">
        <Link href="/meus-agendamentos">Meus agendamentos</Link>
        <a href={whatsapp(profile.phone, "Olá! Tenho uma dúvida.")}>Falar no WhatsApp</a>
        <Link href="/privacidade">Privacidade</Link>
      </p>
      <div className="fixed inset-x-0 bottom-0 border-t border-nude bg-marfim p-4">
        <Link href="/agendar" className="btn mx-auto flex w-full max-w-xl">Agendar horário</Link>
      </div>
    </main>
  );
}
