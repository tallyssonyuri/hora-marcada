import "server-only";
import { cache } from "react";
import { salonSlug, supabaseServer } from "./supabase-server";

export type Site = {
  logo_url: string; headline: string; tagline: string; photo_url: string; hero_detail_url: string; gallery: string[];
  about_title: string; about_text: string; about_url: string; space_url: string; footer_text: string; frame?: string;
};
const EMPTY: Site = { logo_url: "", headline: "", tagline: "", photo_url: "", hero_detail_url: "", gallery: [], about_title: "", about_text: "", about_url: "", space_url: "", footer_text: "" };

/** Conteúdo visual do salão. Sem a atualização 0011 no banco, o site abre só com os textos neutros. */
export const siteContent = cache(async () => {
  const slug = await salonSlug();
  const { data } = await (await supabaseServer()).rpc("public_site", slug ? { p_slug: slug } : {});
  return { ...EMPTY, ...(data as Partial<Site> | null) };
});
