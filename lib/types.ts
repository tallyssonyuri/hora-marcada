export type Profile = {
  id: string; name: string; phone: string; address: string; policy_text: string; timezone: string;
  max_days_ahead: number; cancel_limit_hours: number; allow_multiple: boolean;
  tagline: string; instagram: string; photo_url: string; privacy_text: string;
  theme?: string;
  deposit_cents?: number; deposit_minutes?: number;
  slug?: string; status?: string; icon_url?: string; is_default?: boolean;
};
export type Service = {
  id: string; name: string; description: string; price_cents: number; duration_minutes: number;
  prep_minutes: number; cleanup_minutes: number; margin_minutes: number; image_url: string;
  is_addon: boolean; allowed_weekdays: number[]; active: boolean; position: number;
};
export type TeamMember = { id: string; name: string; photo_url: string; service_ids: string[] };
export type Conflict = { a: string; b: string };
export type Appointment = {
  id: string; starts_at: string; ends_at: string; status: string; name: string; notes: string;
  total_cents: number; can_change: boolean; service_ids: string[]; services: string[];
  salon?: { name: string; path: string };
  staff_id?: string; staff?: string | null; // o nome só vem quando o salão tem mais de uma profissional
  deposit?: { cents: number; due: string; claimed: boolean; pix_key: string; auto?: boolean; code?: string | null; qr?: string | null } | null;
};
