import "server-only";
import { supabaseService } from "./supabase-service";

/** Endereço temporário da foto para quem tem o link do horário. Nunca impede a página de abrir. */
export async function inspirationUrl(token: string) {
  const service = supabaseService();
  if (!service) return "";
  const { data: path } = await service.rpc("inspiration_of", { p_token: token });
  if (!path) return "";
  const { data } = await service.storage.from("inspiracoes").createSignedUrl(path as string, 3600);
  return data?.signedUrl ?? "";
}
