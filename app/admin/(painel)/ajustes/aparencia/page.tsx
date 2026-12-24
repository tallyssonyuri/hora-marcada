import BackLink from "@/components/BackLink";
import Flash from "@/components/Flash";
import Submit from "@/components/Submit";
import { FRAMES, frameId } from "@/lib/frames";
import { siteContent } from "@/lib/site";
import { publicProfile, requireAdmin } from "@/lib/supabase-server";
import { THEMES, themeId } from "@/lib/themes";
import { saveFrame, saveTheme } from "../../../actions";

export default async function Page({ searchParams }: { searchParams: Promise<{ erro?: string; ok?: string }> }) {
  const q = await searchParams;
  const { db, pid } = await requireAdmin();
  const current = themeId((await publicProfile()).theme);
  // Sem a atualização 0016 do banco, só a parte das cores aparece.
  const [chosen, site] = await Promise.all([db.from("professionals").select("frame").eq("id", pid).single(), siteContent()]);
  const photos = [site.photo_url, ...site.gallery].filter(Boolean);
  const photo = (i: number) => (photos.length ? { backgroundImage: `url("${photos[i % photos.length]}")` } : undefined);
  return (
    <div className="max-w-xl">
      <BackLink href="/admin/ajustes" label="Ajustes" />
      <h1>Aparência do site</h1>
      <Flash {...q} />
      <h2 className="mt-8">Cores</h2>
      <form action={saveTheme} className="mt-3 space-y-3">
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
      {!chosen.error && (
        <section className="mt-10">
          <h2>Formato das fotos</h2>
          <p className="dica mt-2">Vale para as fotos da página inicial.</p>
          <form action={saveFrame} className="mt-3 space-y-3">
            {FRAMES.map((f) => (
              <label key={f.id} className="card flex cursor-pointer items-center gap-4 p-4! has-checked:border-tinta has-checked:ring-1 has-checked:ring-tinta">
                <input type="radio" name="frame" value={f.id} defaultChecked={f.id === frameId(chosen.data.frame)} className="size-5 shrink-0 accent-tinta" />
                <span className="flex-1"><span className="font-medium">{f.name}</span><span className="dica block">{f.text}</span>
                  <a className="link mt-1 inline-block text-sm" href={`/?moldura=${f.id}`} target="_blank">Ver o site assim</a></span>
                {/* Miniatura com as mesmas formas da página inicial. */}
                <span className="previa flex shrink-0 items-end gap-1" data-moldura={f.id} aria-hidden>
                  <span className="moldura h-20 w-16 rounded-t-full rounded-b-lg bg-areia bg-cover bg-center" style={photo(0)} />
                  <ul className="space-y-1">
                    <li className="moldura h-10 w-8 rounded-t-full rounded-b-md bg-areia bg-cover bg-center" style={photo(1)} />
                    <li className="moldura h-9 w-8 rounded-md bg-areia bg-cover bg-center" style={photo(2)} />
                  </ul>
                </span>
              </label>
            ))}
            <Submit>Usar este formato</Submit>
          </form>
        </section>
      )}
      <p className="dica mt-6">As prévias só aparecem para quem abre o link delas. As clientes veem o que estiver salvo.</p>
    </div>
  );
}
