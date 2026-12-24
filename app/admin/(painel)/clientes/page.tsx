import { ChevronRight } from "lucide-react";
import PhoneField from "@/components/PhoneField";
import Link from "next/link";
import Flash from "@/components/Flash";
import Submit from "@/components/Submit";
import { phoneLabel, whatsapp, ymd } from "@/lib/format";
import { requireAdmin } from "@/lib/supabase-server";
import { addClient, importClients } from "../../actions";

export default async function Page({ searchParams }: { searchParams: Promise<{ q?: string; erro?: string; ok?: string; novas?: string }> }) {
  const { q = "", erro, ok, novas } = await searchParams;
  const { db } = await requireAdmin();
  let query = db.from("clients").select("id, name, phone, blocked").not("phone", "like", "00%").order("name").limit(100);
  const term = q.replace(/[^\p{L}\p{N} ]/gu, "").trim(), digits = q.replace(/\D/g, "");
  if (term) query = query.or(`name.ilike.%${term}%${digits ? `,phone.ilike.%${digits}%` : ""}`);
  const { data, error } = await query;
  if (error) throw new Error("Falha ao carregar as clientes");
  const month = ymd().slice(5, 7);
  const { data: dated } = await db.from("clients").select("id, name, phone, birthday, promo_optin_at").not("phone", "like", "00%").not("birthday", "is", null).limit(1000);
  const birthdays = (dated ?? []).filter((c) => c.birthday.slice(5, 7) === month).sort((a, b) => a.birthday.slice(8).localeCompare(b.birthday.slice(8)));
  return (
    <>
      <h1>Clientes</h1>
      <Flash erro={erro} ok={ok} />
      {novas !== undefined && <p role="status" className="ok mt-4">{novas === "1" ? "1 cliente importada." : `${Number(novas) || 0} clientes importadas.`}</p>}
      <form className="mt-5 flex gap-2" role="search"><input className="field" type="search" name="q" defaultValue={q} placeholder="Nome ou telefone" aria-label="Buscar cliente" /><button className="btn">Buscar</button></form>
      <details className="mt-3"><summary className="btn-2">Cadastrar cliente</summary>
        <form action={addClient} className="card mt-3 grid gap-4 sm:grid-cols-2">
          <label className="sm:col-span-2"><span className="label">Nome</span><input className="field" name="name" required minLength={2} maxLength={80} /></label>
          <label><span className="label">WhatsApp com DDD</span><PhoneField name="phone" required /></label>
          <label><span className="label">E-mail (opcional)</span><input className="field" name="email" type="email" /></label>
          <Submit className="btn sm:col-span-2">Cadastrar</Submit>
        </form></details>
      <details className="mt-3"><summary className="btn-2">Importar lista</summary>
        <form action={importClients} className="card mt-3 space-y-3">
          <label className="block"><span className="label">Uma cliente por linha</span>
            <textarea className="field" name="list" rows={6} required maxLength={60000} placeholder={"Nome; WhatsApp; aniversário (opcional)\nAna Souza; 11 98888-7777; 25/03/1995"} /></label>
          <p className="dica">Você pode colar direto da planilha. Quem já está cadastrada não é alterada. Só importe contatos que já são seus clientes.</p>
          <Submit className="btn">Importar</Submit>
        </form></details>
      {birthdays.length > 0 && !term && (
        <details className="card mt-3">
          <summary className="font-medium">Aniversariantes do mês ({birthdays.length})</summary>
          <ul className="mt-3 divide-y divide-linha">
            {birthdays.map((c) => <li key={c.id} className="flex min-h-14 items-center justify-between gap-3">
              <span><Link href={`/admin/clientes/${c.id}`} className="font-medium">{c.name}</Link><span className="dica block">{c.birthday.slice(8)}/{month}{!c.promo_optin_at && " · não pediu promoções"}</span></span>
              {c.promo_optin_at && <a className="btn-2" target="_blank" rel="noreferrer" href={whatsapp(c.phone, `Parabéns, ${c.name.split(" ")[0]}! 🎉 Temos um mimo de aniversário para você.`)}>Parabenizar</a>}
            </li>)}
          </ul>
        </details>)}
      {data.length === 0 ? <p className="dica mt-6">{term ? "Ninguém encontrado com essa busca." : "As clientes aparecem aqui depois do primeiro agendamento."}</p> : (
        <ul className="mt-6 divide-y divide-linha border-y border-linha">
          {data.map((c) => <li key={c.id}><Link href={`/admin/clientes/${c.id}`} className="flex min-h-16 items-center justify-between gap-3 hover:bg-creme/60">
            <span className="grid size-10 shrink-0 place-items-center rounded-full bg-creme font-titulo text-sm" aria-hidden>{c.name.split(" ").filter(Boolean).slice(0, 2).map((w: string) => w[0]).join("").toUpperCase()}</span>
            <span className="mr-auto"><span className="font-medium">{c.name}</span><span className="dica block tabular-nums">{phoneLabel(c.phone)}{c.blocked && " · bloqueada"}</span></span><ChevronRight className="size-4 text-taupe" aria-hidden /></Link></li>)}
        </ul>)}
      {data.length === 100 && <p className="dica mt-3">Mostrando as 100 primeiras. Use a busca para achar outras.</p>}
    </>
  );
}
