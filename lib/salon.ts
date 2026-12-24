import type { Profile } from "./types";

/** Endereços que são do próprio site e nunca viram nome de salão. O banco repete a mesma lista. */
export const RESERVED = ["admin", "agendar", "agendamento", "meus-agendamentos", "privacidade", "nova-senha", "auth", "api",
  "marca", "plataforma", "convite", "termos", "icone", "entrar", "ajuda", "minha-agenda"];

/** Prefixo dos links do salão: vazio para o principal, "/nome" para os demais. */
export const salonPath = (p: Pick<Profile, "slug" | "is_default">) => (p.slug && p.is_default === false ? `/${p.slug}` : "");
