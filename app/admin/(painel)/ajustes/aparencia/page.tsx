import BackLink from "@/components/BackLink";
import Flash from "@/components/Flash";
import Submit from "@/components/Submit";
import { publicProfile, requireAdmin } from "@/lib/supabase-server";
import { THEMES, themeId } from "@/lib/themes";
import { saveTheme } from "../../../actions";

export default async function Page({ searchParams }: { searchParams: Promise<{ erro?: string; ok?: string }> }) {
  const q = await searchParams;
  await requireAdmin();
  const current = themeId((await publicProfile()).theme);
  return (
    <div className="max-w-xl">
      <BackLink href="/admin/ajustes" label="Ajustes" />
      <h1>Cores do site</h1>
      <Flash {...q} />
      <form action={saveTheme} className="mt-6 space-y-3">
        {THEMES.map((t) => (
          <label key={t.id} className="card flex cursor-pointer items-center gap-4 p-4! has-checked:border-tinta has-checked:ring-1 has-checked:ring-tinta">
            <input type="radio" name="theme" value={t.id} defaultChecked={t.id === current} className="size-5 shrink-0 accent-tinta" />
            <span className="flex-1"><span className="font-medium">{t.name}</span><span className="dica block">{t.text}</span>
              <a className="link mt-1 inline-block text-sm" href={`/?tema=${t.id}`} target="_blank">Ver o site com estas cores</a></span>
            <span className="flex shrink-0 -space-x-2" aria-hidden>{t.colors.map((c) => <span key={c} className="size-7 rounded-full border border-black/10" style={{ background: c }} />)}</span>
          </label>
        ))}
        <Submit>Usar estas cores</Submit>
      </form>
      <p className="dica mt-6">A prévia só aparece para quem abre o link de prévia. As clientes veem as cores que estiverem salvas.</p>
    </div>
  );
}
