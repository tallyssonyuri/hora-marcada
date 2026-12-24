import type { SupabaseClient } from "@supabase/supabase-js";
import { cache } from "react";

export type Staff = { id: string; name: string; photo_url: string; active: boolean; position: number; staff_services: { service_id: string }[] };

/** Equipe do salão, para o painel. */
export const team = cache(async (db: SupabaseClient, pid: string): Promise<Staff[]> => {
  const { data, error } = await db.from("staff").select("id, name, photo_url, active, position, staff_services(service_id)")
    .eq("professional_id", pid).order("position").order("created_at");
  if (error) throw new Error("Falha ao carregar a equipe");
  return data as Staff[];
});
