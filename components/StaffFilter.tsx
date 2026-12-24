import Link from "next/link";

/** Filtro por profissional. Com uma só, não aparece. */
export default function StaffFilter({ team, current, href }: { team: { id: string; name: string }[]; current: string; href: (id: string) => string }) {
  if (team.length < 2) return null;
  return (
    <nav aria-label="Profissional" className="mt-4 flex flex-wrap gap-2">
      {[{ id: "", name: "Todas" }, ...team].map((s) => (
        <Link key={s.id} href={href(s.id)} aria-current={s.id === current ? "true" : undefined}
          className={`flex min-h-11 items-center rounded-full border px-4 text-sm ${s.id === current ? "border-tinta bg-tinta font-medium text-white" : "border-areia bg-white hover:border-tinta"}`}>{s.name}</Link>
      ))}
    </nav>
  );
}
