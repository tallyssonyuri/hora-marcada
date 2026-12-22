import { requireAdmin } from "@/lib/supabase-server";

/** Fotos de inspiração dos horários mostrados. Sem a atualização 0010 no banco, apenas não aparecem. */
export async function inspirations(ids: string[]) {
  const urls = new Map<string, string>();
  if (!ids.length) return urls;
  const { db } = await requireAdmin();
  const { data } = await db.from("appointments").select("id, inspiration").in("id", ids).neq("inspiration", "");
  if (!data?.length) return urls;
  const signed = await db.storage.from("inspiracoes").createSignedUrls(data.map((a) => a.inspiration), 3600);
  for (const a of data) {
    const url = signed.data?.find((s) => s.path === a.inspiration)?.signedUrl;
    if (url) urls.set(a.id, url);
  }
  return urls;
}
