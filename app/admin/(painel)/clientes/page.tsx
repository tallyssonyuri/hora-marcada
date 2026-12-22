import Link from "next/link";
import { requireAdmin } from "@/lib/supabase-server";

export default async function Page({ searchParams }: { searchParams: Promise<{ q?: string; erro?: string }> }) {
  const { q = "", erro } = await searchParams;
  const { db } = await requireAdmin();
  let query = db.from("clients").select("id, name, phone, blocked").order("name").limit(100);
  const term = q.replace(/[^\p{L}\p{N} ]/gu, "").trim();
  if (term) query = query.or(`name.ilike.%${term}%,phone.ilike.%${term}%`);
  const { data } = await query;
  return (
    <main>
      <h1>Clientes</h1>
      {erro && <p role="alert" className="erro mt-3">{erro}</p>}
      <form className="mt-3 flex gap-2"><input className="field" name="q" defaultValue={q} placeholder="Nome ou telefone" /><button className="btn">Buscar</button></form>
      <ul className="mt-4 space-y-2">
        {data?.map((c) => <li key={c.id}><Link href={`/admin/clientes/${c.id}`} className="card block"><strong>{c.name}</strong> · {c.phone}{c.blocked && " · bloqueada"}</Link></li>)}
      </ul>
    </main>
  );
}
